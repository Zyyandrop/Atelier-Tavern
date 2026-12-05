// 运行：node --test cloudbase/functions/atelier-workshop-pilot/workshop.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const { createWorkshopHandler } = require("./workshop");

const card = (name, extra = {}) => JSON.stringify({
  spec: "chara_card_v3",
  atelier_workshop_rating: "16+",
  data: { name, creator: "作者", description: `${name}的介绍`, first_mes: `${name}的开场`, tags: ["Furry"], ...extra },
});

function memoryStore({ withSeries = true } = {}) {
  const rows = new Map();
  let nextAllowedAt = 0;
  const submitMany = async (cards) => {
    if (cards.some((c) => rows.has(c.id))) {
      return cards.every((c) => rows.get(c.id)?.uid === c.uid && rows.get(c.id)?.visible);
    }
    if (nextAllowedAt > cards[0].createdAt) return { retryAt: nextAllowedAt };
    nextAllowedAt = cards[0].createdAt + 48 * 60 * 60 * 1000;
    cards.forEach((c) => rows.set(c.id, c));
    return true;
  };
  const store = {
    rows,
    list: async () => [...rows.values()].filter((c) => c.visible).map((c) => c.metadata),
    get: async (id) => rows.get(id),
    submit: (c) => submitMany([c]),
    updateReport: async () => ({ error: "unused" }),
  };
  if (withSeries) store.submitSeries = submitMany;
  return store;
}

const run = (store, event, uid = "u1", now = () => 1_000_000) =>
  createWorkshopHandler(store, { openPosting: true, now })(event, uid);

test("整个系列：每张卡都带上系列标记和顺序，只占一次名额", async () => {
  const store = memoryStore();
  const reply = await run(store, {
    action: "publishSeries", seriesName: "  大理寺系列  ",
    cardJsons: [card("第一至三章"), card("第四章"), card("第五章")],
  });
  assert.equal(reply.data.ids.length, 3);
  assert.match(reply.data.id, /^[0-9a-f]{64}$/);

  const listed = (await run(store, { action: "list" })).data.cards;
  assert.equal(listed.length, 3);
  listed.forEach((meta, index) => {
    assert.deepEqual(meta.series, { id: reply.data.id, name: "大理寺系列", index, count: 3 });
  });
  assert.deepEqual(listed.map((meta) => meta.name), ["第一至三章", "第四章", "第五章"]);

  // 名额已用掉：48 小时内再发单卡或再发系列都要被拒绝
  const again = await run(store, { action: "publish", cardJson: card("另一张") });
  assert.match(again.error, /48 小时/);
  const againSeries = await run(store, {
    action: "publishSeries", seriesName: "别的系列", cardJsons: [card("甲"), card("乙")],
  });
  assert.match(againSeries.error, /48 小时/);
});

test("系列需要 2 到 12 张卡和一个名称", async () => {
  const store = memoryStore();
  assert.match((await run(store, { action: "publishSeries", seriesName: "x", cardJsons: [card("a")] })).error, /2 到 12/);
  const thirteen = Array.from({ length: 13 }, (_, i) => card(`卡${i}`));
  assert.match((await run(store, { action: "publishSeries", seriesName: "x", cardJsons: thirteen })).error, /2 到 12/);
  assert.match((await run(store, { action: "publishSeries", seriesName: "  ", cardJsons: [card("a"), card("b")] })).error, /系列名称/);
  assert.equal(store.rows.size, 0);
});

test("系列里有坏卡或超大卡时整批拒绝，并指出是第几张", async () => {
  const store = memoryStore();
  const huge = card("太大", { description: "字".repeat(60_000) });
  const reply = await run(store, { action: "publishSeries", seriesName: "x", cardJsons: [card("a"), huge, card("c")] });
  assert.match(reply.error, /第 2 张/);
  const bad = await run(store, { action: "publishSeries", seriesName: "x", cardJsons: [card("a"), "{不是json"] });
  assert.match(bad.error, /第 2 张/);
  assert.equal(store.rows.size, 0);
});

test("系列里内容完全相同的两张卡会被拒绝", async () => {
  const store = memoryStore();
  const same = card("同一张");
  const reply = await run(store, { action: "publishSeries", seriesName: "x", cardJsons: [same, same] });
  assert.match(reply.error, /完全相同/);
});

test("同一批卡重复提交（网络重试）算成功，且不会重复写入", async () => {
  const store = memoryStore();
  const event = { action: "publishSeries", seriesName: "x", cardJsons: [card("a"), card("b")] };
  assert.ok((await run(store, event)).data);
  assert.ok((await run(store, event)).data);
  assert.equal(store.rows.size, 2);
  // 别的身份提交同一批卡，要被拒绝
  assert.match((await run(store, event, "u2")).error, /已提交/);
});

test("旧版云端存储没有 submitSeries 时给出明确提示", async () => {
  const store = memoryStore({ withSeries: false });
  const reply = await run(store, { action: "publishSeries", seriesName: "x", cardJsons: [card("a"), card("b")] });
  assert.match(reply.error, /暂不支持整系列/);
});

test("单卡发布不受影响，且不带系列标记", async () => {
  const store = memoryStore();
  const reply = await run(store, { action: "publish", cardJson: card("单卡") });
  assert.match(reply.data.id, /^[0-9a-f]{64}$/);
  assert.equal((await run(store, { action: "list" })).data.cards[0].series, undefined);
});
