// The workbench as a player uses it, in each of the three modes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { offline, openAtelier } from "./kit.mjs";

const failures = [];
async function visit(options, steps) {
  const h = await openAtelier(options);
  const { page, call, state, errors } = h;
  page.setDefaultTimeout(6000);
  await offline(page);
  const bench = page.locator(".bench-body");
  const tools = {
    ...h, bench,
    tab: (name) => page.getByRole("tab", { name, exact: true }).click(),
    tap: (name, where = bench) => where.getByRole("button", { name }).first().click(),
    says: (text, where = bench) => where.getByText(text).first().waitFor(),
    dialog: page.locator("dialog[open]").last(),
    fits: async (what) => assert.ok(await page.evaluate(() => {
      const body = document.querySelector(".bench-body");
      const strip = document.querySelector(".bench-tabs .tabs");
      // English words at 320 px keep their room and are pulled sideways instead.
      const pulled = document.documentElement.lang === "en" && innerWidth < 350;
      return body.scrollWidth <= body.clientWidth && (pulled || strip.scrollWidth <= strip.clientWidth + 1);
    }), `${what} is wider than the workbench`),
    session: (id, path) => state(`s.sessions.find(x => x.id === '${id}').${path}`),
  };
  try {
    await call("navigation", "openWorkbench", "card");
    await page.locator(".bench").waitFor();
    await steps(tools);
    assert.deepEqual(errors, []);
  } catch (err) {
    failures.push(`${options.mode} ${options.size} ${options.language ?? ""}: ${err.message}\n${String(err.stack).split("\n").filter((l) => l.includes("test-workbench")).join("\n")}`);

  } finally {
    await h.close();
  }
}

// Simple, on a phone: two tabs to read, and the persona
await visit({ mode: "simple", size: "phone" }, async ({ page, bench, tab, tap, says, state, until, fits, dialog }) => {
  assert.equal(await page.getByRole("tab").count(), 2);
  await says("雨夜进门");
  await says("蓝色邮戳只剩一条波浪线");
  assert.equal(await bench.getByRole("textbox").count(), 0, "the story is only to read");
  await tab("我");
  await tap("编辑");
  await bench.getByRole("textbox", { name: "关于你", exact: true }).fill("银灰色的狼，走路没有声音。");
  await tap("回到身份");
  await until("s.personas.some(p => p.description.includes('银灰色'))");
  await says("银灰色的狼");
  await tap("让 AI 帮我写");
  await dialog.getByRole("textbox", { name: "想当谁" }).fill("一只黑龙");
  await dialog.getByRole("button", { name: "发送" }).click();
  await dialog.locator(".persona-choices").waitFor({ timeout: 20000 });
  const before = await state("s.personas.length");
  await dialog.locator(".persona-choices").getByRole("button", { name: /用作新身份|就用这段/ }).click();
  await until(`s.personas.length === ${before + 1}`);
  await fits("the persona");
  await page.getByRole("button", { name: "回到对话" }).click();
  await until("!s.workbenchOpen");
});

// Full, beside the chat
await visit({ mode: "full", size: "laptop" }, async ({ page, bench, tab, tap, says, state, until, call, fits, session, dialog }) => {
  assert.equal(await page.getByRole("tab").count(), 6);
  await bench.getByRole("radio", { name: /末班船/ }).click();
  await until("s.sessions.find(x => x.id === 's-fox').activeStorylineId === 'sl-2'");
  await tap("编辑");
  await bench.getByRole("textbox", { name: "性格", exact: true }).fill("嘴硬心软。");
  await tap("回到角色");
  await until("s.cards.find(c => c.id === 'c-fox').personality === '嘴硬心软。'");

  await tab("记忆");
  await tap("记一条");
  await bench.getByRole("textbox", { name: "要记住什么", exact: true }).fill("灯塔的钥匙在茶罐里");
  await tap("记住");
  await until("s.sessions.find(x => x.id === 's-fox').memory.anchors.length === 3");
  await tap("灯塔的钥匙在茶罐里");
  await tap("已了结");
  await until("s.sessions.find(x => x.id === 's-fox').memory.anchors.some(a => a.resolved)");
  await tap(/雨夜进门/);
  await bench.getByRole("textbox", { name: "标题", exact: true }).fill("雨夜的邮局");
  await bench.getByRole("textbox", { name: "标题", exact: true }).blur();
  await until("s.sessions.find(x => x.id === 's-fox').memory.chapters[0].title === '雨夜的邮局'");

  await call("sessions", "openSession", "s-bear");
  await says("还没有要记的事");
  assert.equal(await bench.locator(".section").count(), 0, "parts of the memory come once they hold something");
  await call("sessions", "openSession", "s-fox");

  await tab("世界书");
  await says("下一条消息会带上 2 条");
  await tap("给「狐狸邮差」加一条");
  await bench.getByRole("textbox", { name: "名字", exact: true }).fill("铜铃");
  await bench.getByRole("textbox", { name: "触发词", exact: true }).fill("铃声，船铃，");
  await bench.getByRole("textbox", { name: "内容", exact: true }).fill("缺了一个口的铜铃。");
  await tap("回到世界书");
  await until("s.lorebooks.some(e => e.title === '铜铃' && e.keys.join() === '铃声,船铃' && e.content && e.cardId === 'c-fox')");
  await bench.getByRole("switch", { name: "启用「雾灯号」" }).click();
  await until("!s.lorebooks.find(e => e.id === 'l1').enabled");
  const download = page.waitForEvent("download");
  await tap("「狐狸邮差」的世界书");
  await page.getByRole("menuitem", { name: "导出" }).click();
  const file = await (await download).path();
  assert.equal(Object.keys(JSON.parse(await readFile(file, "utf8")).entries).length, 3);
  const chooser = page.waitForEvent("filechooser");
  await tap("「所有对话」的世界书");
  await page.getByRole("menuitem", { name: /导入/ }).click();
  await (await chooser).setFiles({ name: "lore.json", mimeType: "application/json", buffer: await readFile(file) });
  await until("s.lorebooks.filter(e => e.cardId === null).length === 4");

  await tab("提示词");
  await bench.getByRole("radio", { name: /16\+/ }).click();
  await until("s.settings.contentRating === '16+'");
  await tap("预设的操作");
  await page.getByRole("menuitem", { name: "另存一份" }).click();
  await dialog.getByRole("button", { name: "新建" }).click();
  await until("s.promptPresets.find(p => p.id === s.settings.activePromptPresetId).name.endsWith('副本')");
  assert.equal(await bench.locator(".prompt-block").count(), 0, "the order is for developers");

  // An opening is added to a chat that began with one
  await call("sessions", "startSession", await state("s.cards.find(c => c.id === 'c-bear')"));
  const id = await state("s.messages[0].id");
  await call("messages", "editMessage", id, "改过的开场。");
  await tab("角色");
  await tap(/^备选 1/);
  assert.equal(await bench.getByRole("button", { name: "加进对话" }).count(), 0, "it is in the chat already");
  await tap(/^开场白/);
  await tap("加进对话");
  await until("s.messages[0].swipes.length === 3");
  await fits("the card");
  assert.equal(await session("s-fox", "activeStorylineId"), "sl-2");
});

// Developer, at the narrowest and in English
await visit({ mode: "dev", size: "small", language: "en" }, async ({ page, bench, call, tab, tap, says, until, fits, dialog }) => {
  assert.equal(await page.getByRole("tab").count(), 7);
  await fits("the strip of tabs");
  // The chosen tab comes into sight, whoever chose it
  await call("navigation", "openWorkbench", "context");
  await page.waitForFunction(() => {
    const [strip, one] = [".tabs", ".tab[aria-selected=true]"].map((s) => document.querySelector(`.bench-tabs ${s}`).getBoundingClientRect());
    return one.left >= strip.left && one.right <= strip.right;
  });
  await tab("Prompt");
  await bench.getByRole("switch", { name: "Send Your persona" }).click();
  await until("!s.promptPresets[0].blocks.find(b => b.kind === 'persona').enabled");
  await bench.locator(".drag-handle").nth(1).press("ArrowUp");
  await until("s.promptPresets[0].blocks[0].kind === 'style_preset'");
  await tap(/^Writing style/);
  await dialog.getByRole("textbox", { name: "Content", exact: true }).fill("Short sentences.");
  await dialog.getByRole("button", { name: "Save" }).click();
  await until("s.promptPresets[0].blocks[0].content === 'Short sentences.'");
  await fits("the prompt");
  await tab("Context");
  await bench.locator(".ctx-part").first().waitFor();
  await tap(/^Writing style/);
  await says("Short sentences.");
  await fits("the context");
  await tap(/^Request/);
  const json = await dialog.locator(".bench-json").textContent();
  assert.ok(json.includes("Short sentences.") && !json.includes("sk-fake"), "the request, without the key");
  await dialog.getByRole("button", { name: "Close" }).click();
  for (const name of ["Card", "Memory", "Persona", "Lore"]) {
    await tab(name);
    await fits(name);
  }
});
if (failures.length) {
  console.log(failures.join("\n\n"));
  process.exit(1);
}
