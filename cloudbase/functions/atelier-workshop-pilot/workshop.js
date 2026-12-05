const { createHash, timingSafeEqual } = require("node:crypto");

const reportWindowMs = 24 * 60 * 60 * 1000;
const reportLimit = 6;
const ratings = new Set(["12+", "16+", "18+", "18+_intense"]);

function matchesInvitation(input, invitation) {
  if (!invitation || typeof input !== "string" || input.length > 128) return false;
  const hash = (value) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(input), hash(invitation));
}

const maxSeriesCards = 12;
const safeText = (value, limit) => typeof value === "string" ? value.trim().slice(0, limit) : "";

function prepareSubmission(cardJson, uid, now) {
  if (typeof cardJson !== "string" || Buffer.byteLength(cardJson) > 128_000) {
    return null;
  }
  let card;
  try {
    card = JSON.parse(cardJson);
  } catch {
    return null;
  }
  const data = card?.data;
  if (card?.spec !== "chara_card_v3" || typeof data?.name !== "string" || !data.name.trim()) {
    return null;
  }
  const tags = Array.isArray(data.tags)
    ? data.tags.filter((tag) => typeof tag === "string").slice(0, 24).map((tag) => tag.slice(0, 60))
    : [];
  const id = createHash("sha256").update(cardJson).digest("hex");
  return {
    id,
    uid,
    cardJson,
    visible: true,
    reports: [],
    createdAt: now,
    metadata: {
      id,
      origin: "player_upload",
      format: "json",
      rating: ratings.has(card.atelier_workshop_rating) ? card.atelier_workshop_rating : "12+",
      name: safeText(data.name, 120),
      author: safeText(data.creator, 100) || "匿名作者",
      tags,
      description: safeText(data.description, 420),
      firstMesPreview: safeText(data.first_mes, 280),
      lorebookCount: Array.isArray(data.character_book?.entries) ? data.character_book.entries.length : 0,
      updatedAt: new Date(now).toISOString(),
    },
  };
}

// 一个系列 = 2 到 12 张卡，每张仍是独立的一行记录（各自 128 KB 以内），
// 但共用同一个 series 标记，并且只占用一次 48 小时发布名额。
function prepareSeries(cardJsons, seriesName, uid, now) {
  const name = safeText(seriesName, 80);
  if (!name) return { error: "请填写系列名称" };
  if (!Array.isArray(cardJsons) || cardJsons.length < 2 || cardJsons.length > maxSeriesCards) {
    return { error: `一个系列需要包含 2 到 ${maxSeriesCards} 张卡` };
  }
  const cards = [];
  for (const [index, cardJson] of cardJsons.entries()) {
    const card = prepareSubmission(cardJson, uid, now);
    if (!card) return { error: `系列里的第 ${index + 1} 张不是 128 KB 以内的 V3 JSON 角色卡` };
    cards.push(card);
  }
  if (new Set(cards.map((card) => card.id)).size !== cards.length) {
    return { error: "系列里有内容完全相同的卡片" };
  }
  const id = createHash("sha256")
    .update([uid, name, ...cards.map((card) => card.id)].join("\n")).digest("hex");
  cards.forEach((card, index) => {
    card.metadata.series = { id, name, index, count: cards.length };
  });
  return { id, cards };
}

function createWorkshopHandler(store, { invitation, openPosting = false, now = Date.now }) {
  return async function handle(event, uid) {
    if (!uid) return { error: "需要有效的匿名身份" };
    if (event?.action === "list") {
      return { data: { version: 1, cards: await store.list() } };
    }

    if (event?.action === "publish") {
      if (!openPosting && !matchesInvitation(event.invitation, invitation)) return { error: "工坊邀请码无效或投稿已暂停" };
      const card = prepareSubmission(event.cardJson, uid, now());
      if (!card) return { error: "请使用 128 KB 以内的 V3 JSON 角色卡" };
      const accepted = await store.submit(card);
      if (accepted?.retryAt) {
        const retryAt = new Date(accepted.retryAt).toISOString();
        return {
          error: `每个工坊身份每 48 小时只能发布一张新卡。下次可投稿时间：${retryAt.replace("T", " ").slice(0, 16)} UTC`,
          retryAt,
        };
      }
      return accepted
        ? { data: { id: card.id } }
        : { error: "这张卡已提交或已下架" };
    }

    if (event?.action === "publishSeries") {
      if (!openPosting && !matchesInvitation(event.invitation, invitation)) return { error: "工坊邀请码无效或投稿已暂停" };
      if (typeof store.submitSeries !== "function") return { error: "云端工坊暂不支持整系列发布" };
      const series = prepareSeries(event.cardJsons, event.seriesName, uid, now());
      if (series.error) return { error: series.error };
      const accepted = await store.submitSeries(series.cards);
      if (accepted?.retryAt) {
        const retryAt = new Date(accepted.retryAt).toISOString();
        return {
          error: `每个工坊身份每 48 小时只能发布一张新卡或一个系列。下次可投稿时间：${retryAt.replace("T", " ").slice(0, 16)} UTC`,
          retryAt,
        };
      }
      return accepted
        ? { data: { id: series.id, ids: series.cards.map((card) => card.id) } }
        : { error: "系列中有卡片已提交或已下架" };
    }

    const id = event?.id;
    if (typeof id !== "string" || !/^[0-9a-f]{64}$/.test(id)) {
      return { error: "无效的工坊卡片编号" };
    }
    if (event.action === "download") {
      const card = await store.get(id);
      return card?.visible ? { data: { cardJson: card.cardJson } } : { error: "工坊卡片已下架或不存在" };
    }

    if (event.action === "report") {
      return store.updateReport(id, (card) => {
        if (!card?.visible) return { error: "工坊卡片已下架或不存在" };
        if (card.uid === uid) return { error: "作者无法举报自己的卡片" };
        const time = now();
        const reports = card.reports.filter((report) => report.time > time - reportWindowMs);
        if (reports.some((report) => report.uid === uid)) {
          return { data: { hidden: false, duplicate: true } };
        }
        reports.push({ uid, time });
        const hidden = reports.length >= reportLimit;
        return { data: { hidden, duplicate: false }, update: { reports, visible: !hidden } };
      });
    }

    return { error: "未知的工坊操作" };
  };
}

module.exports = { createWorkshopHandler };
