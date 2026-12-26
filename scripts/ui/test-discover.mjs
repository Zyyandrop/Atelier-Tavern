// The workshop as a person uses it, with made-up cards: node scripts/ui/test-discover.mjs
import assert from "node:assert/strict";
import { offline, openAtelier } from "./kit.mjs";
import { serveWorkshop } from "./workshop.mjs";

async function visit(options, shopOptions, run) {
  const app = await openAtelier(options);
  const { page } = app;
  page.setDefaultTimeout(8000);
  try {
    await offline(page);
    const shop = await serveWorkshop(page, shopOptions);
    const go = (section) => app.call("navigation", "openSection", section);
    await go("discover");
    const main = page.locator(".discover");
    await run({
      ...app, shop, main, go,
      tiles: page.locator(".discover-shelf:not(.discover-waiting) .discover-tile"),
      tile: (name) => page.getByRole("button", { name, exact: true }),
      sheet: page.locator("dialog[open]"),
      search: async (text) => {
        await page.getByRole("textbox", { name: /搜索工坊|Search the workshop/ }).fill(text);
        await page.keyboard.press("Enter");
      },
      settled: () => page.waitForFunction(() => !document.querySelector(".discover-waiting, .discover-shelf.is-stale")),
    });
    assert.deepEqual(app.errors, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing wider than the screen");
  } catch (err) {
    if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/test-failed.png` });
    throw err;
  } finally {
    await app.close();
  }
}

const step = async (name, run) => {
  await run();
  console.log(`ok  ${name}`);
};

await step("phone, full: search, filters, more pages, place kept", () => visit({ size: "phone" }, {}, async (p) => {
  await p.tiles.first().waitFor();
  assert.equal(p.shop.asked[0].contentRating, "12+");
  assert.equal(p.shop.asked[0].onlyNsfw, undefined);
  assert.equal(await p.page.getByText("便利店的狼", { exact: true }).count(), 0, "too slight for the default");
  assert.equal(await p.page.getByText("午夜酒吧", { exact: true }).count(), 0, "adult cards need the rating");
  const teasers = await p.page.evaluate(async () => {
    const { cardTeaser } = await import("/src/engine/card-text.ts");
    return [
      { tagline: "末班渡轮：船铃响了三下" },
      { tagline: "<world_info> # World Setting", description: "<world_info>\n# World Setting\nA harbour where the fog walks **backwards**.\n</world_info>" },
      { tagline: "", description: '[Character("Rook")\n{\nAge("34")\nPersonality("Kind" + "Slow to anger" + "Patient")\n}]' },
      { tagline: "# Character :\n- Name: Rook\n- Age: 34", opening: "*The door opens.* “Late again, {{user}}.”\n\nHe waits." },
      { tagline: '<div style="color:red"><!-- made with', opening: "", tags: ["Furry", "Wolf"] },
    ].map((card) => cardTeaser({ name: "Rook", ...card }, "you"));
  });
  assert.deepEqual(teasers, [
    "末班渡轮：船铃响了三下", "A harbour where the fog walks backwards.", "Kind, Slow to anger, Patient",
    "The door opens. “Late again, you.”", "Furry · Wolf",
  ], "a teaser is made of words, not of source");

  const before = await p.tiles.count();
  await p.main.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await p.page.waitForFunction((n) => document.querySelectorAll(".discover-tile").length > n, before);
  await p.settled();
  assert.equal(p.shop.asked.at(-1).page, "2");
  const asked = p.shop.asked.length;
  await p.main.evaluate((el) => el.scrollTo(0, 1500));
  await p.page.waitForTimeout(100);
  await p.go("settings");
  await p.until("s.section === 'settings'");
  await p.go("discover");
  await p.tiles.first().waitFor();
  assert.ok(Math.abs(await p.main.evaluate((el) => el.scrollTop) - 1500) < 3, "scrolled as before");
  assert.equal(p.shop.asked.length, asked, "nothing asked again");

  await p.page.getByRole("button", { name: /^筛选/ }).click();
  await p.sheet.getByRole("radio", { name: "犬科" }).click();
  await p.sheet.getByRole("button", { name: /^看/ }).click();
  await p.page.getByRole("button", { name: "去掉筛选：犬科" }).waitFor();
  await p.settled();
  assert.equal(p.shop.asked.at(-1).species, "犬科");
  await p.page.getByRole("button", { name: "去掉筛选：犬科" }).click();
  await p.search("没有这种卡");
  await p.page.getByText("没有找到「没有这种卡」").waitFor();
  await p.page.getByRole("button", { name: "清空搜索" }).click();
  await p.tiles.first().waitFor();
}));

await step("phone, full: import a card, a series with progress, a failure", () => visit({ size: "phone" }, {}, async (p) => {
  await p.tile("海雾邮局").click();
  await p.sheet.getByRole("heading", { name: "开场" }).waitFor();
  p.shop.failDownload = "card-0";
  await p.sheet.getByRole("button", { name: "加入卡库" }).click();
  await p.sheet.getByRole("alert").waitFor();
  p.shop.failDownload = null;
  await p.sheet.getByRole("button", { name: "加入卡库" }).click();
  await p.sheet.getByText("在卡库里").waitFor();
  assert.equal(await p.state("s.cards.filter((c) => c.remoteId === 'made-up/card-0').length"), 1);
  await p.sheet.getByRole("button", { name: "关闭" }).click();

  p.shop.downloadDelay = 1000;
  await p.tile("海雾镇三部曲").click();
  await p.sheet.getByRole("button", { name: "整套导入并开玩" }).click();
  await p.sheet.getByText("正在导入 1/3").first().waitFor();
  await p.until("s.section === 'chat'");
  assert.deepEqual(await p.state("s.cards.filter((c) => c.seriesName === '海雾镇三部曲').map((c) => c.seriesOrder).sort()"), [0, 1, 2]);
}));

await step("phone, simple: shelves instead of filters, blurred covers", () => visit({ size: "small", mode: "simple" }, {}, async (p) => {
  await p.tiles.first().waitFor();
  assert.equal(await p.page.getByRole("button", { name: /^筛选/ }).count(), 0);
  await p.page.getByRole("tab", { name: "新到" }).click();
  await p.settled();
  assert.equal(p.shop.asked.at(-1).sort, "latest");
  await p.call("data", "updateSettings", { discoverBlurCovers: true });
  const covers = p.page.locator(".discover-reveal");
  await covers.first().waitFor();
  const blurred = await covers.count();
  await covers.first().click();
  await p.page.waitForFunction((n) => document.querySelectorAll(".discover-reveal").length === n - 1, blurred);
  assert.equal(await p.sheet.count(), 0, "showing a cover does not open the card");
}));

await step("desktop, dev: rating, silent sites, failures, blocked author, links", () => visit({ size: "desktop", mode: "dev" }, { silent: ["chub"] }, async (p) => {
  await p.page.getByText(/Chub\.ai 没有回应/).waitFor();
  await p.tiles.first().waitFor();
  p.shop.silent = [];
  await p.call("data", "changeContentRating", "18+");
  await p.tile("午夜酒吧").waitFor();
  await p.page.getByText("只看 18+").click();
  await p.settled();
  assert.equal(p.shop.asked.at(-1).onlyNsfw, "1");
  p.shop.delay = 700;
  await p.call("data", "changeContentRating", "12+");
  await p.page.waitForTimeout(150);
  assert.equal(await p.tile("午夜酒吧").count(), 0, "gone at once, before the new cards are there");
  await p.tiles.first().waitFor();
  assert.equal(p.shop.asked.at(-1).onlyNsfw, undefined);
  p.shop.delay = 0;

  await p.tile("海雾邮局").click();
  await p.sheet.getByRole("button", { name: "更多" }).click();
  await p.page.getByRole("menuitem", { name: /屏蔽这位作者/ }).click();
  await p.tile("海雾邮局").waitFor({ state: "detached" });
  // A closing window gives the focus back.
  await p.sheet.waitFor({ state: "detached" });

  p.shop.fail = 502;
  await p.search("灯塔");
  await p.page.getByText("工坊打不开").waitFor();
  p.shop.fail = null;
  await p.page.getByRole("button", { name: "再试一次" }).click();
  await p.page.getByText("工坊打不开").waitFor({ state: "detached" });

  await p.page.getByRole("radio", { name: "玩家投稿" }).click();
  await p.page.getByText("这个版本没有连接社区工坊").waitFor();

  await p.page.getByRole("textbox", { name: "卡片链接" }).fill("https://example.org/nothing");
  await p.page.getByRole("button", { name: "导入", exact: true }).click();
  await p.until("s.toast && s.toast.text.includes('没有角色卡')");
  await p.page.getByRole("textbox", { name: "卡片链接" }).fill("https://example.org/made-up/1");
  await p.page.getByRole("button", { name: "导入", exact: true }).click();
  await p.until("s.section === 'chat'");
}));

console.log("discover: all passed");
