// Writing a card, in all three modes: as a person would, by names that are on the screen.
import assert from "node:assert/strict";
import { offline, openAtelier } from "./kit.mjs";

const only = process.argv[2];
const scene = async (name, options, run) => {
  if (only && !name.includes(only)) return;
  const app = await openAtelier(options);
  const { page, state, until } = app;
  page.setDefaultTimeout(8000);
  await offline(page);
  const button = (label, exact = true) => page.getByRole("button", { name: label, exact }).filter({ visible: true }).first();
  const field = (label) => page.getByLabel(label, { exact: true }).filter({ visible: true }).first();
  try {
    await run({
      ...app, button, field,
      card: (id, read) => state(`(c => ${read})(s.cards.find(c => c.id === ${JSON.stringify(id)}))`),
      saved: (id, test) => until(`(c => ${test})(s.cards.find(c => c.id === ${JSON.stringify(id)}) || {})`, 6000),
    });
    assert.deepEqual([...new Set(app.errors)], []);
    console.log(`ok ${name}`);
  } catch (err) {
    if (process.env.ATELIER_FAIL_SHOT) await page.screenshot({ path: `${process.env.ATELIER_FAIL_SHOT}/fail-${name}.png` });
    throw new Error(`${name}: ${err.message}`, { cause: err });
  } finally {
    await app.close();
  }
};

await scene("simple", { mode: "simple", size: "phone" }, async ({ page, state, until, button, field, card, saved }) => {
  await button("创作").click();
  await button("新角色").click();
  await page.getByRole("dialog").getByRole("textbox").fill("雪豹向导");
  await button("开始写").click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await field("是谁").fill("住在雪线上的向导。");
  await field("故事的第一段").fill("风停了。");
  const id = await state("s.studioCardId");
  // Leaves at once: nothing that was typed may be lost.
  await button("返回").click();
  await saved(id, "c.firstMes === '风停了。' && c.description === '住在雪线上的向导。'");
  assert.equal(await card(id, "c.name"), "雪豹向导");
  await button("雪豹向导", false).click();
  assert.equal(await page.getByText("故事线", { exact: true }).count(), 0, "simple shows no storylines");
  await button("开始玩").click();
  await until("s.section === 'chat' && s.messages[0]?.swipes[0].content === '风停了。'");
});

await scene("full", { mode: "full", size: "laptop" }, async ({ page, state, until, call, button, field, card, saved }) => {
  const part = (name) => page.getByRole("navigation", { name: "这张卡的各部分" }).getByRole("button", { name }).click();
  await call("navigation", "openStudio", "c-bear");

  await part("开场");
  await button("加一个").click();
  await field("第一段").fill("钟停在三点十七分。");
  await part("故事线");
  await button("加一条故事线").click();
  await field("名字").fill("停住的表");
  await field("分组").fill("主线");
  await field("这条线的第一段").fill("门铃响了。");
  await part("世界书");
  await button("加一条").click();
  await field("名字").fill("石桥");
  await field("触发词").fill("石桥，桥头，");
  await field("内容").fill("桥上有一道旧刻痕。");
  await part("标签和备注");
  await field("写给玩家的话").fill("慢慢玩。");
  await part("人物");
  await saved("c-bear", "c.creatorNotes === '慢慢玩。' && c.alternateGreetings.at(-1) === '钟停在三点十七分。'");
  assert.deepEqual(await card("c-bear", "c.storylines.map(x => [x.title, x.partition, x.firstMes])"), [["停住的表", "主线", "门铃响了。"]]);
  assert.deepEqual(await state("s.lorebooks.filter(e => e.cardId === 'c-bear').map(e => [e.title, e.keys, e.content])"),
    [["石桥", ["石桥", "桥头"], "桥上有一道旧刻痕。"]]);

  // Polish: an error, a stop, then a result of which one part is refused, and the way back.
  let answer = "error";
  await page.route("**/api/proxy", async (route) => {
    if (answer === "error") return route.fulfill({ status: 429, body: '{"error":{"message":"慢一点"}}' });
    if (answer === "never") return new Promise(() => {});
    const content = JSON.stringify({ description: "新的设定", firstMes: "新的开头", tagline: "新的一句", responseFormat: "" });
    return route.fulfill({ contentType: "text/event-stream", body: `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n` });
  });
  const before = await card("c-bear", "[c.description, c.firstMes, c.tagline, c.creatorNotes]");
  await button("润色").click();
  await button("开始").click();
  await page.getByText("没有写成", { exact: false }).waitFor();
  answer = "never";
  await button("再试一次").click();
  await button("停下").click();
  await page.getByText("已经停下，卡片没有变。").waitFor();
  answer = "good";
  await button("开始").click();
  await page.getByText("改前和改后").waitFor();
  assert.deepEqual(await card("c-bear", "[c.description, c.firstMes, c.tagline, c.creatorNotes]"), before, "nothing changes before it is accepted");
  await page.getByRole("checkbox", { name: "一句话介绍" }).uncheck();
  await page.waitForTimeout(500);
  const foot = await button("用上这 2 处").boundingBox();
  assert.ok(foot.y + foot.height <= page.viewportSize().height, "the foot of the comparison is on the screen");
  await button("用上这 2 处").click();
  await saved("c-bear", "c.description === '新的设定' && c.firstMes === '新的开头'");
  assert.deepEqual(await card("c-bear", "[c.tagline, c.creatorNotes]"), before.slice(2), "a refused part and the notes stay");
  await button("更多").click();
  await page.getByRole("menuitem", { name: "撤销润色" }).click();
  await button("撤销").click();
  await saved("c-bear", `c.description === ${JSON.stringify(before[0])} && c.firstMes === ${JSON.stringify(before[1])}`);

  // A file with the content closed, and what the studio shows of it
  await part("发布和导出");
  await page.getByRole("radio", { name: "保护" }).check();
  const [file] = await Promise.all([page.waitForEvent("download"), button("JSON").click()]);
  const path = await file.path();
  const { readFile } = await import("node:fs/promises");
  const text = await readFile(path, "utf8");
  assert.ok(!text.includes(before[0]), "the character is not readable in a protected file");
  await page.locator("input[type=file]:not([accept='image/*'])").first().setInputFiles({ name: "closed.json", mimeType: "application/json", buffer: Buffer.from(text) });
  await until("s.cards.find(c => c.id === s.studioCardId)?.protection?.level === 'sealed'");
  await page.getByText("为什么看不到更多").waitFor();
  assert.equal(await page.getByText(before[0].split("\n")[1]).count(), 0);

  const id = await state("s.studioCardId");
  await button("更多").click();
  await page.getByRole("menuitem", { name: "删除这张卡" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "删除" }).click();
  await until(`!s.cards.some(c => c.id === ${JSON.stringify(id)})`);
});

await scene("dev", { mode: "dev", size: "small", language: "en" }, async ({ page, call, button, saved }) => {
  await call("navigation", "openStudio", "c-otter");
  await button("Reply rules", false).click();
  await button("Four-part format").click();
  await saved("c-otter", "c.responseFormat.includes('hidden_state')");
  await page.getByText("Blueprint check").waitFor();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(wide <= 0, "nothing is wider than a small phone");
  // Back leads to the overview of the card, not out of it.
  await page.evaluate(() => window.dispatchEvent(new Event("atelier-android-back")));
  await button("Tags and notes", false).waitFor();
});

// The workshop, with an address of its own that answers here.
await scene("publish", { mode: "full", size: "laptop" }, async ({ page, call, button, field }) => {
  await page.route("**/src/engine/appwrite-workshop.ts*", async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace("import.meta.env = {", 'import.meta.env = {"VITE_ATELIER_WORKSHOP_APPWRITE_PROJECT":"test",');
    await route.fulfill({ response: res, body });
  });
  const sent = [];
  await page.route("https://sgp.cloud.appwrite.io/**", (route) => {
    const asks = route.request().method() === "POST";
    if (asks) sent.push(route.request().postData() ?? "");
    const refused = sent.length === 1;
    return route.fulfill({
      status: 201, contentType: "application/json", headers: { "access-control-allow-origin": new URL(page.url()).origin, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type, x-appwrite-project, x-fallback-cookies" },
      body: JSON.stringify({ responseStatusCode: refused ? 429 : 201, responseBody: JSON.stringify(refused ? { error: "48 小时内已经发过" } : { data: { id: "w1" } }) }),
    });
  });
  await page.reload();
  await page.waitForFunction(async () => (await import("/src/state/store.ts")).getState().ready);
  await call("navigation", "openStudio", "c-wolf");
  await page.getByRole("navigation", { name: "这张卡的各部分" }).getByRole("button", { name: "发布和导出" }).click();
  assert.ok(await button("发布").isDisabled(), "not without a rating and consent");
  await field("适合谁看").selectOption("12+");
  await page.getByRole("checkbox", { name: "我知道", exact: false }).check();
  await button("发布").click();
  await page.getByText("没有发出去", { exact: false }).waitFor();
  await button("发布").click();
  await page.locator(".note-good").waitFor();
  assert.ok(sent.at(-1).includes("守灯的老狼"));
});
