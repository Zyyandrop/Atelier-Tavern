// The list of chats and characters, used as a person would, in the three modes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { offline, openAtelier } from "./kit.mjs";

async function open(options) {
  const kit = await openAtelier(options);
  await offline(kit.page);
  const { page } = kit;
  const top = () => page.locator("dialog[open]").last();
  const press = async (name, within = page) => {
    const target = within.getByRole("button", { name }).or(within.getByRole("menuitem", { name })).or(within.getByRole("tab", { name }));
    await target.filter({ visible: true }).first().click();
  };
  const tile = (name) => page.locator(".card-tile", { hasText: name }).filter({ visible: true }).first();
  const row = (name) => page.locator(".chat-row", { hasText: name }).first();
  const shut = async () => {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
  };
  const saved = async (act) => {
    const [file] = await Promise.all([page.waitForEvent("download"), act()]);
    return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
  };
  return { ...kit, top, press, tile, row, shut, saved };
}

async function everything(mode) {
  const { page, state, until, errors, close, top, press, tile, row, shut, saved } = await open({ size: "laptop", mode });
  try {
    // Rename, export, start over, delete with a question
    const bear = "钟表铺的熊";
    await row(bear).click({ button: "right" });
    await press("改名");
    await top().locator("input").fill("三点十七分");
    await page.keyboard.press("Enter");
    await until("s.sessions.some(x => x.title === '三点十七分')");
    await row("三点十七分").locator(".chat-more").click();
    const text = await saved(() => press("导出成文档"));
    assert.match(text.bytes.toString("utf8"), /它停在三点十七分/);
    const before = await state("s.sessions.length");
    await row("三点十七分").locator(".chat-more").click();
    await press("从头再来一局");
    await until(`s.sessions.length === ${before + 1}`);
    await page.waitForTimeout(400);
    await page.locator(".chat-unfold").first().click();
    await row("三点十七分").locator(".chat-more").click();
    await press("删除");
    await page.waitForTimeout(300);
    assert.equal(await state("s.sessions.length"), before + 1, "deleting asks first");
    await press("删", top());
    await until(`s.sessions.length === ${before}`);

    // The arrows move in the list. The closing window gives the focus back first
    await page.waitForTimeout(500);
    await page.locator(".library-panel [data-stop]").first().focus();
    await page.keyboard.press("ArrowDown");
    assert.ok(await page.evaluate(() => document.activeElement !== document.querySelector(".library-panel [data-stop]") && document.activeElement.matches("[data-stop]")));

    // Search finds a card by its series; a chip narrows it
    await press("搜索");
    await page.keyboard.type("水獭");
    await tile("水獭领航员").waitFor();
    assert.equal(await page.locator(".card-tile").count(), 1);
    await shut();

    // A card: its files, open and sealed
    await press("角色");
    await tile("狐狸邮差").click();
    await press("导出", top());
    for (const [format, start] of [["PNG", "\x89PNG"], ["JSON", "{"], ["CHARX", "PK"]]) {
      await top().getByText(format, { exact: true }).click();
      const file = await saved(() => press("导出", top().locator(".sheet-foot")));
      assert.ok(file.bytes.toString("latin1").startsWith(start), `${format}: ${file.name}`);
      await page.waitForTimeout(400);
      if (!(await page.locator(".export-sheet[open]").count())) await press("导出", top());
    }
    await top().getByText("JSON", { exact: true }).click();
    await top().getByText("保护", { exact: true }).click();
    const sealed = await saved(() => press("导出", top().locator(".sheet-foot")));
    const card = await state("(() => { const c = s.cards.find(x => x.id === 'c-fox'); return c.description; })()");
    assert.ok(card.length > 4 && !sealed.bytes.toString("utf8").includes(card.slice(0, 12)), "a sealed file does not show the description");
    while (await page.locator("dialog[open]").count()) await shut();

    // A storyline begins a new chat
    const chats = await state("s.sessions.length");
    await tile("狐狸邮差").click();
    await page.locator(".card-story", { hasText: "末班船" }).locator("button").first().click();
    await until(`s.sessions.length === ${chats + 1}`);

    // A group needs two
    await page.waitForTimeout(500);
    await press("添加");
    await press("群聊");
    const go = top().locator(".sheet-foot .btn-primary, .sheet-foot button").last();
    await top().getByRole("checkbox", { name: "狐狸邮差" }).click();
    assert.ok(await go.isDisabled());
    await top().getByRole("checkbox", { name: "水獭领航员" }).click();
    await top().locator(".field input").fill("夜班");
    await go.click();
    await until("s.sessions.some(x => x.title === '夜班')");

    // A file dropped anywhere
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      const data = new DataTransfer();
      const card = { spec: "chara_card_v2", spec_version: "2.0", data: { name: "拖进来的鹿", description: "一头鹿。", first_mes: "你好。" } };
      data.items.add(new File([JSON.stringify(card)], "deer.json", { type: "application/json" }));
      for (const type of ["dragenter", "dragover", "drop"]) {
        document.body.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }));
      }
    });
    await until("s.cards.some(c => c.name === '拖进来的鹿')");

    // FurryBar, on this device, then with the model
    await page.waitForTimeout(500);
    while (await page.locator("dialog[open]").count()) await shut();
    await press("添加");
    await press("从 FurryBar");
    await top().locator("textarea").fill("角色名称：灰獾\n简介：住在磨坊里的老獾。\n开场白：磨坊的门开着。\n世界书：磨坊：河边的旧磨坊。");
    await top().getByText("让 AI 整理", { exact: true }).click();
    await press("开始整理", top());
    await page.locator(".migrate-result").waitFor({ timeout: 40_000 });
    await press("回去改原文", top());
    await top().getByText("就在本机拆开", { exact: true }).click();
    await press("开始整理", top());
    await press("放进来，开始聊", top());
    await until("s.cards.some(c => c.name === '灰獾') && s.sessions.some(x => x.cardId === s.cards.find(c => c.name === '灰獾').id)");

    // Hundreds stay quick
    await page.waitForTimeout(500);
    const ms = await page.evaluate(async () => {
      const store = await import("/src/state/store.ts");
      const [chat] = store.getState().sessions;
      const [card] = store.getState().cards;
      const more = (from, make) => Array.from({ length: 500 }, (_, i) => ({ ...from, ...make(i) }));
      const start = performance.now();
      store.setState({
        cards: [...store.getState().cards, ...more(card, (i) => ({ id: `many-${i}`, name: `第 ${i} 位`, series: undefined }))],
        sessions: [...store.getState().sessions, ...more(chat, (i) => ({ id: `chat-${i}`, title: `第 ${i} 段`, cardId: `many-${i}` }))],
      });
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return performance.now() - start;
    });
    console.log(`${mode}: 500 chats and cards more, on screen after ${Math.round(ms)} ms`);
    assert.ok(ms < 2500);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
}

async function simple() {
  const { page, state, until, errors, close, top, press, tile } = await open({ size: "phone", mode: "simple" });
  try {
    await page.locator(".go-on").waitFor();
    await press("角色");
    await tile("钟表铺的熊").click();
    assert.equal(await top().getByRole("button", { name: /导出|去创作里打开/ }).count(), 0);
    await press("删除", top());
    await page.waitForTimeout(400);
    assert.ok(await state("s.cards.some(c => c.id === 'c-bear')"), "deleting asks first");
    await press("删", top());
    await until("!s.cards.some(c => c.id === 'c-bear')");
    await page.waitForTimeout(500);
    await page.getByRole("tab", { name: "对话" }).click();
    await page.locator(".go-on-main").click();
    await until("s.activeSessionId === 's-fox' && s.messages.length > 0");
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
}

async function firstTime() {
  const { page, call, errors, close, press, top } = await open({ size: "small", mode: "simple", seed: false });
  try {
    await call("data", "updateSettings", { welcomeDone: true });
    await page.locator(".first-use").waitFor();
    await press("从 FurryBar");
    await top().locator("textarea").fill("角色名称：灰獾\n开场白：磨坊的门开着。");
    // Without a key it says so, and offers the other way
    await top().getByText("让 AI 整理", { exact: true }).click();
    await press("开始整理", top());
    await top().getByRole("button", { name: "去填 Key" }).waitFor();
    await press("改在本机拆开", top());
    await page.locator(".migrate-result", { hasText: "灰獾" }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
}

for (const [name, run] of [["simple", simple], ["first time", firstTime], ["full", () => everything("full")], ["dev", () => everything("dev")]]) {
  if (process.env.ONLY && process.env.ONLY !== name) continue;
  await run();
  console.log(`library, ${name}: ok`);
}
