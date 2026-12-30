// The first start, the way to a connection, and every group of the settings.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { offline, openAtelier } from "./kit.mjs";

const RULES = { minTokens: 300, minFirstMesLength: 100, requireLorebookDefault: false, requireFurryOnly: true, blockNsfw: true, blacklist: ["gore"] };

/** The filter rules lie on a server that others use too, and balances are far away. */
async function fence(page) {
  await offline(page);
  const kept = { rules: RULES };
  await page.route("**/api/discover/filter-config", (r) => {
    if (r.request().method() === "PUT") kept.rules = r.request().postDataJSON();
    return r.fulfill({ json: kept.rules });
  });
  await page.route("**/api/openrouter/**", (r) => r.fulfill({ json: { remainingUsd: 7.4, totalCreditsUsd: 20, totalUsageUsd: 12.6, models: [] } }));
  return kept;
}
const tools = ({ page }) => ({
  button: (name) => page.getByRole("button", { name }).filter({ visible: true }).first().click(),
  radio: (name) => page.getByRole("radio", { name }).filter({ visible: true }).first().click(),
  toggle: (name) => page.getByRole("switch", { name }).click(),
  see: (text) => page.getByText(text).filter({ visible: true }).first().waitFor({ timeout: 8000 }),
});

// Simple, on a phone: from the first start to a connection that works
{
  const app = await openAtelier({ size: "phone", mode: "simple", seed: false });
  const { page, state, until, errors, close } = app;
  const { button, radio, see } = tools(app);
  try {
    await fence(page);
    await see("欢迎来到酒馆");
    await radio("English");
    await see("Welcome to the tavern");
    await radio("简体中文");
    assert.equal(await page.getByRole("radio", { name: /^(1999|2077)$/ }).count(), 0, "a new installation offers finished looks only");
    await radio("原版");
    await radio("深色");
    await until("s.settings.theme === 'dark'");
    await button("开始");
    await until("s.settings.welcomeDone && s.section === 'chat'");

    await button("设置");
    await see("还没有密钥");
    assert.equal(await page.locator(".settings-group").count(), 5, "simple shows five groups");
    await button(/^连接/);
    await see("故事由一家 AI 服务来写");
    await page.getByRole("radio", { name: /^DeepSeek/ }).click();
    await until("s.apiPresets.find(p => p.id === s.settings.activePresetId).providerId === 'deepseek'");
    await button("别的服务");
    await button(/别的服务或中转站/);
    await until("s.apiPresets.find(p => p.id === s.settings.activePresetId).baseUrl === ''");
    assert.equal(await state("s.apiPresets.length"), 1, "a connection without a key is changed, not doubled");
    // What lies under a window that is still closing takes no typing
    await page.locator("dialog").waitFor({ state: "detached" });
    await page.getByRole("textbox", { name: "地址" }).fill("http://127.0.0.1:3899/v1");
    const key = page.getByLabel("密钥", { exact: true });
    assert.equal(await key.getAttribute("type"), "password", "a key is hidden");
    await key.fill(" sk-fake\n");
    await until("s.apiPresets[0].apiKey === 'sk-fake' && s.apiPresets[0].baseUrl.endsWith('3899/v1')");
    await button("显示");
    assert.equal(await key.getAttribute("type"), "text");

    // It fails with a reason, then it works
    await page.route("**/api/proxy", (r) => r.fulfill({ status: 401, json: { error: { message: "bad key" } } }));
    await button("测试连接");
    await see("密钥不对，或已经失效。");
    await page.unroute("**/api/proxy");
    await button("再测一次");
    await see("连上了");
    await button("去聊天");
    await until("s.section === 'chat'");
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
}

// Full, on a phone: the groups that simple hides
{
  const app = await openAtelier({ size: "phone", mode: "full" });
  const { page, state, until, call, errors, close } = app;
  const { button, radio, toggle, see } = tools(app);
  const back = () => button("返回");
  try {
    const kept = await fence(page);
    await button("设置");
    assert.equal(await page.locator(".settings-group").count(), 8);

    await button(/^外观和模式/);
    await call("data", "updateSettings", { toolCallingEnabled: true });
    await see("看不见，但仍然开着：");

    // The experimental mode brings two looks, and takes them away again
    const looks = () => page.locator(".look-name").allInnerTexts();
    const worn = () => page.evaluate(() => [document.documentElement.dataset.look, localStorage.getItem("atelier-look").split(" ")[1]]);
    const again = async () => {
      await page.reload();
      await until("s.ready");
      await button("设置");
      await button(/^外观和模式/);
      await page.locator(".look-name").first().waitFor();
    };
    const wears = (look) => page.waitForFunction((id) => document.documentElement.dataset.look === id, look);
    assert.deepEqual(await looks(), ["原版", "典藏版"]);
    await toggle(/^实验模式/);
    // With it comes what the looks ask of a device, in the version for the one it runs on
    assert.equal(await page.locator(".needs tbody tr").count(), 4);
    assert.deepEqual(await page.evaluate(async () => {
      const { machine } = await import("/src/modes/needs.ts");
      const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15";
      return [machine("android", "", 5), machine("ios", "", 5), machine("web", "Mozilla/5.0 (Linux; Android 15; Pixel 9)", 5),
        machine("web", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5), machine("web", mac, 5), machine("web", mac, 0),
        machine("web", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Electron/33.0", 10)];
    }), ["android", "ios", "android", "ios", "ios", "computer", "computer"]);
    await page.locator(".look-option").nth(3).waitFor();
    assert.deepEqual([await looks(), await worn()], [["原版", "典藏版", "1999", "2077"], ["standard", "standard"]]);
    await radio("1999");
    await wears("1999");
    // The look is on already when the question about a coffee comes, and it can be worn without paying
    const note = page.locator("dialog.support-note[open]");
    await note.getByRole("button", { name: "支持作者" }).click();
    await note.getByText("支持入口还在准备").waitFor();
    await note.getByRole("button", { name: "好", exact: true }).click();
    await note.waitFor({ state: "detached" });
    assert.deepEqual(await worn(), ["1999", "1999"]);
    await again();
    assert.deepEqual([(await looks()).length, await worn()], [4, ["1999", "1999"]]);
    await toggle(/^实验模式/);
    await wears("standard");
    assert.deepEqual(await looks(), ["原版", "典藏版"]);
    await again();
    assert.deepEqual([await looks(), await worn()], [["原版", "典藏版"], ["standard", "standard"]]);
    await toggle(/^实验模式/);
    await page.locator(".look-again").waitFor();
    assert.deepEqual(await worn(), ["standard", "standard"], "it is offered again, not put on");
    await button("换回上次的 1999");
    await wears("1999");
    await note.getByRole("button", { name: "以后不再问" }).click();
    await note.waitFor({ state: "detached" });
    assert.equal(await state("s.settings.supportNoteOff"), true);
    // Who wore one before there was a switch keeps it, and keeps the others when choosing 原版
    await call("data", "updateSettings", { experimentalLooks: undefined });
    await again();
    assert.deepEqual([(await looks()).length, await worn()], [4, ["1999", "1999"]]);
    await radio("原版");
    await wears("standard");
    assert.equal((await looks()).length, 4);
    // To save energy nothing is rendered behind these looks, also after a new start
    const scenes = () => page.locator(".stage, .backdrop canvas").count();
    for (const look of ["1999", "2077"]) {
      await radio(look);
      await wears(look);
      await toggle(/^节能模式/);
      await page.waitForFunction(() => document.documentElement.hasAttribute("data-saving"));
      await back();
      assert.equal(await scenes(), 0, `${look}: a still picture instead of the scene`);
      await again();
      assert.equal(await page.getByRole("switch", { name: /^节能模式/ }).isChecked(), true);
      await toggle(/^节能模式/);
      await page.waitForFunction(() => !document.documentElement.hasAttribute("data-saving"));
      await back();
      await page.locator(".stage").waitFor();
      await button(/^外观和模式/);
    }
    await radio("原版");
    await wears("standard");
    // Saved data from elsewhere, with a look that is not offered or not known here
    await call("data", "updateSettings", { uiStyle: "2077", experimentalLooks: false });
    await again();
    assert.deepEqual(await worn(), ["standard", "standard"]);
    await call("data", "updateSettings", { uiStyle: "standard" });
    await back();

    await button(/^阅读/);
    await radio("楷体");
    await radio("特大");
    await until("s.settings.readingFont === 'wenkai' && s.settings.readingSize === 20");
    await back();

    await button(/^故事/);
    await page.getByRole("radio", { name: /18\+ 成人/ }).check();
    await until("s.settings.contentRating === '18+'");
    for (const end = Date.now() + 4000; kept.rules.blockNsfw && Date.now() < end; ) await page.waitForTimeout(50);
    assert.equal(kept.rules.blockNsfw, false, "the workshop follows the rating");
    await back();

    await button(/^费用/);
    await see("一共");
    await radio(/人民币/);
    await until("s.settings.displayCurrency === 'CNY'");
    await page.getByLabel("汇率").fill("7.5");
    await page.keyboard.press("Enter");
    await until("s.settings.currencyRates.CNY === 7.5");
    await toggle("每条回复下面显示费用");
    await until("s.settings.showMessageCostBar === false");
    await back();

    await button(/^工坊过滤/);
    await page.getByLabel("设定至少").fill("800");
    await page.keyboard.press("Enter");
    await button(/屏蔽的作者/);
    await page.getByRole("textbox", { name: "加上: 屏蔽的作者" }).fill("甲、乙");
    await page.keyboard.press("Enter");
    await until("s.settings.blockedAuthors.join() === '甲,乙'");
    await button("去掉「甲」");
    await until("s.settings.blockedAuthors.join() === '乙'");
    assert.equal(kept.rules.minTokens, 800);
    await page.getByRole("radio", { name: /只用内置规则/ }).check();
    await until("s.settings.smallModelConfig.mode === 'free_builtin'");
    await back();

    // Save without keys, lose something, bring it back
    await button(/^备份/);
    await toggle(/把密钥也存进去/);
    const [file] = await Promise.all([page.waitForEvent("download"), button("保存备份")]);
    const path = await file.path();
    const saved = JSON.parse(await readFile(path, "utf8"));
    assert.ok(saved.apiPresets.every((p) => p.apiKey === ""), "no key in the file");
    await call("data", "deleteCard", "c-bear");
    await page.locator("input[type=file]").setInputFiles({ name: "notes.json", mimeType: "application/json", buffer: Buffer.from("{}") });
    await see(/这不是 Atelier Tavern 的备份/);
    await page.locator("input[type=file]").setInputFiles(path);
    await see("备份里");
    await button("替换");
    await button("全部替换");
    await until("s.cards.some(c => c.id === 'c-bear')");
    assert.equal(await state("s.apiPresets[0].apiKey"), "sk-fake", "the keys of this device stay");
    assert.equal(await state("s.settings.welcomeDone"), true);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
}

// Developer, on a wide screen: several connections, every value, the prices
{
  const app = await openAtelier({ size: "laptop", mode: "dev" });
  const { page, state, until, errors, close } = app;
  const { button, see } = tools(app);
  const active = "s.apiPresets.find(p => p.id === s.settings.activePresetId)";
  try {
    await fence(page);
    await button("设置");
    await button(/^连接/);
    const tests = () => page.locator(".connection-test-actions .btn").first().getAttribute("class");
    await page.locator(".connection-test").waitFor();
    assert.match(await tests(), /primary/, "an untested connection asks to be tested");
    await button("测试连接");
    await see("连上了");
    await button(/^阅读/);
    await button(/^连接/);
    await page.locator(".connection-test").waitFor();
    assert.match(await tests(), /quiet/, "one that has answered does not");
    const first = await state("s.settings.activePresetId ?? s.apiPresets[0].id");
    const count = await state("s.apiPresets.length");
    await button("再加一个连接");
    await button(/^Google Gemini/);
    await until(`s.apiPresets.length === ${count + 1} && ${active}.protocol === 'gemini'`);
    await page.getByLabel("协议").selectOption("anthropic");
    await until(`${active}.baseUrl === 'https://api.anthropic.com/v1' && ${active}.enablePromptCaching`);
    await button("「Google Gemini」的更多操作");
    await page.getByRole("menuitem", { name: "复制一份" }).click();
    await until(`s.apiPresets.length === ${count + 2}`);
    await button("「Google Gemini 副本」的更多操作");
    // The menu before it may still be closing.
    await page.getByRole("menu", { name: "「Google Gemini 副本」的更多操作" }).getByRole("menuitem", { name: "删除" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "删除" }).click();
    await until(`s.apiPresets.length === ${count + 1}`);
    await page.locator(".connection .row-main").first().click();
    await until(`s.settings.activePresetId === '${first}'`);

    await button(/^费用/);
    await button("加一个价格");
    await page.getByLabel("模型 ID 里包含").fill("fake-large");
    await page.getByLabel("输出", { exact: true }).fill("12");
    await button("保存");
    await until("s.settings.modelPriceTable[0].pattern === 'fake-large' && s.settings.modelPriceTable[0].outputPerM === 12");
    await button(/^关于/);
    await see("自由软件，AGPL-3.0。你可以用、改、分享；改过再分享时，也要公开源代码。");
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
}
console.log("settings: ok");
