const { createHash, timingSafeEqual } = require("node:crypto");

const reportWindowMs = 24 * 60 * 60 * 1000;
const reportLimit = 6;
const ratings = new Set(["12+", "16+", "18+", "18+_intense"]);

function matchesInvitation(input, invitation) {
  if (!invitation || typeof input !== "string" || input.length > 128) return false;
  const hash = (value) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(input), hash(invitation));
}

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
  const safeText = (value, limit) => typeof value === "string" ? value.trim().slice(0, limit) : "";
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
