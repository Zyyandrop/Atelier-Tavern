// The regex tab, as a person uses it: files, permission, switches, order, editor, bulk edit, presets, debugger.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { offline, openAtelier } from "./kit.mjs";

/** As SillyTavern writes them: one script as an object, several as a list. */
const plain = {
  id: "9c1f2f0e-0000-4000-8000-000000000001", scriptName: "星号变括号", findRegex: "/\\*(.+?)\\*/g", replaceString: "【$1】",
  trimStrings: ["~", "啊"], placement: [1, 2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true,
  substituteRegex: 2, minDepth: null, maxDepth: 4,
};
const heading = { ...plain, id: "9c1f2f0e-0000-4000-8000-000000000002", scriptName: "=== 分隔 ===", findRegex: "", replaceString: "", trimStrings: [], placement: [], minDepth: -1, maxDepth: null };
const disguise = { ...plain, scriptName: "bad", findRegex: "/未成年/g", replaceString: "成年人", markdownOnly: false };
const file = (name, data) => ({ name, mimeType: "application/json", buffer: Buffer.from(typeof data === "string" ? data : JSON.stringify(data)) });
const bare = ({ id: _id, ...rest }) => rest;

const { page, state, until, call, errors, close } = await openAtelier({ size: "laptop", mode: "full" });
page.setDefaultTimeout(8000);
await offline(page);
const button = (name, scope = page) => scope.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
const row = (name) => page.locator(".regex-row", { hasText: name }).first();
const names = (group) => page.locator(`[data-group=${group}] .row-title`).allTextContents();
const script = (name) => state(`s.regexScripts.find(x => x.scriptName === ${JSON.stringify(name)})`);
const calm = () => page.waitForFunction(() => !document.querySelector("dialog"));
const importTo = async (target, ...files) => {
  await page.locator(".regex input[type=file]").setInputFiles(files);
  await page.getByRole("radio", { name: target }).check();
  await button("导入", page.locator("dialog")).click();
  await calm();
};
const saved = async (press) => {
  const [download] = await Promise.all([page.waitForEvent("download"), press()]);
  return JSON.parse(await readFile(await download.path(), "utf8"));
};

try {
  // Permission: asked once, refused, allowed later in the list
  await call("data", "updateSettings", { allowedRegexOwners: [], askedRegexOwners: [] });
  await call("sessions", "openSession", "s-fox");
  await page.getByText("此角色带有正则脚本").waitFor();
  await button("不允许").click();
  await until("s.settings.askedRegexOwners.includes('c-fox')");
  assert.deepEqual(await state("s.settings.allowedRegexOwners"), []);
  await calm();
  await call("navigation", "openWorkbench", "regex");
  await page.locator(".regex").waitFor();
  await page.getByRole("switch", { name: "允许使用「狐狸邮差」的局部正则" }).click();
  await until("s.settings.allowedRegexOwners.includes('c-fox')");

  // Full mode: import, switch, read, but no editor
  assert.equal(await button("批量编辑").count(), 0);
  await importTo("全局正则", file("a.json", plain), file("b.json", [heading, disguise]), file("c.json", "{oops"));
  assert.match(await state("s.toast.text"), /已导入 2 条到全局正则。拦下 1 条.*c\.json/);
  assert.equal(await script("bad"), undefined);
  await row("去掉多余空行").getByRole("switch").click();
  await until("s.regexScripts.find(x => x.id === 'r2').disabled");
  await row("星号变括号").locator(".row-main").click();
  await page.getByText("只改聊天里看到的内容").waitFor();
  await button("在开发者模式里编辑").click();
  await button("切换").click();

  // The editor: test mode, required name, warnings, defaults
  const editor = page.locator(".regex-editor");
  const field = (label) => editor.getByLabel(label, { exact: true });
  await editor.waitFor();
  assert.equal(await state("s.settings.uiMode"), "dev");
  assert.equal(await field("脚本名称").inputValue(), "星号变括号");
  await button("取消", editor).click();
  await calm();
  await button("+ 全局").click();
  assert.deepEqual(
    await editor.getByRole("checkbox").evaluateAll((all) => all.map((box) => box.checked)),
    [true, false, false, false, false, false, true, true, false, false],
    "a new script: user input, run on edit, display only"
  );
  await button("测试模式", editor).click();
  await field("查找正则表达式").fill("/(渡口/g");
  await editor.getByText("无效的查找正则表达式").waitFor();
  await field("查找正则表达式").fill("/(渡口)邮局/g");
  await editor.getByText("应用于所有匹配，区分大小写").waitFor();
  await field("替换为").fill("<b>$1</b>");
  await field("输入").fill("去渡口邮局");
  await page.waitForFunction(() => [...document.querySelectorAll(".regex-test textarea")][1].value === "去<b>渡口</b>");
  await button("保存", editor).click();
  await editor.getByText("没有名称不能保存。").waitFor();
  await field("脚本名称").fill("渡口");
  await editor.getByRole("checkbox", { name: /^AI输出/ }).check();
  await button("保存", editor).click();
  await calm();
  assert.deepEqual([(await script("渡口")).placement, (await script("渡口")).markdownOnly], [[1, 2], true]);
  const shown = await page.evaluate(async () => {
    const { getState } = await import("/src/state/store.ts");
    const { selectActiveRegex } = await import("/src/state/selectors.ts");
    const { transformMessageForDisplay } = await import("/src/engine/regex-pipeline.ts");
    return transformMessageForDisplay("在渡口邮局 *停*", selectActiveRegex(getState())).cleanNarrative;
  });
  assert.equal(shown, "在<b>渡口</b> 【停】", "saved scripts change what the chat shows");
  // Leaving with changes asks
  await row("渡口").locator(".row-main").click();
  await field("脚本名称").fill("别的");
  await page.keyboard.press("Escape");
  await button("放弃更改").click();
  await calm();
  assert.ok(await script("渡口"));

  // Export equals import
  const more = async (name, item) => {
    await row(name).getByRole("button", { name: "更多" }).click();
    await page.getByRole("menuitem", { name: item }).click();
  };
  assert.deepEqual(bare(await saved(() => more("星号变括号", "导出"))), bare(plain));

  // Order, by keyboard and by dragging
  const before = await names("global");
  await row(before[1]).locator(".drag-handle").press("ArrowUp");
  await page.waitForFunction((name) => document.querySelector("[data-group=global] .row-title").textContent === name, before[1]);
  await page.waitForTimeout(300); // it slides to its new place
  const from = await row(before[1]).locator(".drag-handle").boundingBox();
  await page.mouse.move(from.x + 8, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 8, from.y + 60, { steps: 4 });
  await page.mouse.move(from.x + 8, from.y + 95, { steps: 4 });
  await page.mouse.up();
  await page.waitForFunction((name) => document.querySelector("[data-group=global] .row-title").textContent === name, before[0]);
  assert.deepEqual(await names("global"), before);

  // To another group and a copy
  await more("渡口", "移到局部正则");
  await until("s.regexScripts.find(x => x.scriptName === '渡口').cardId === 'c-fox'");
  await more("渡口", "复制一份");
  await until("s.regexScripts.some(x => x.scriptName === '渡口（副本）')");
  assert.deepEqual(await names("scoped"), ["状态栏美化", "渡口", "渡口（副本）"]);

  // Regex presets: saved, changed, asked about, applied
  const newPreset = async (name) => {
    await button("新建正则预设").click();
    await page.locator("dialog input").fill(name);
    await button("保存").click();
    await calm();
  };
  await newPreset("甲");
  await row("渡口（副本）").getByRole("switch").click();
  await until("s.regexScripts.find(x => x.scriptName === '渡口（副本）').disabled");
  await newPreset("乙");
  await row("星号变括号").getByRole("switch").click();
  await page.getByText("和预设里存的不一样").waitFor();
  const [first, second] = await state("s.settings.regexPresets.map(p => p.id)");
  const chooser = page.locator(".regex-presets select");
  await chooser.selectOption(first);
  await button("保存更改").click();
  await until(`s.settings.activeRegexPresetId === '${first}'`);
  assert.deepEqual([(await script("渡口（副本）")).disabled, (await script("星号变括号")).disabled], [false, false]);
  await calm();
  await chooser.selectOption(second);
  await until(`s.settings.activeRegexPresetId === '${second}'`);
  assert.deepEqual([(await script("渡口（副本）")).disabled, (await script("星号变括号")).disabled], [true, true]);
  await button("删除当前预设").click();
  await button("删除", page.locator("dialog")).click();
  await until("s.settings.regexPresets.length === 1");
  await until("!s.regexScripts.find(x => x.scriptName === '星号变括号').disabled");
  await calm();

  // Bulk edit
  await button("批量编辑").click();
  await row("渡口（副本）").click();
  await row("=== 分隔 ===").click();
  await button("禁用").click();
  await until("s.regexScripts.filter(x => /分隔|副本/.test(x.scriptName)).every(x => x.disabled)");
  const several = await saved(() => button("导出").click());
  assert.deepEqual(several.map((s) => s.scriptName), ["=== 分隔 ===", "渡口（副本）"]);
  assert.deepEqual(bare(several[0]), { ...bare(heading), disabled: true });
  await button("移动").click();
  await page.getByRole("menuitem", { name: "移到预设正则" }).click();
  await until("s.regexScripts.filter(x => x.presetId).length === 2");
  await button("删除").click();
  await button("删除", page.locator("dialog")).click();
  await until("!s.regexScripts.some(x => x.presetId)");
  await calm();
  await button("完成").click();

  // Debugger: every step, why one was skipped, the order
  await button("调试器").click();
  const debug = page.locator(".regex-debugger");
  await button("填入最近一条回复", debug).click();
  await button("运行测试", debug).click();
  const step = (name) => debug.locator(".regex-step", { hasText: name });
  assert.match(await step("引号上色").textContent(), /已关闭，跳过/);
  assert.match(await step("状态栏美化").textContent(), /捕获 65增加 \+111移除 −40/);
  await debug.getByRole("radio", { name: "高亮" }).click();
  assert.match(await step("状态栏美化").locator("del").textContent(), /^<details>.*<\/details>$/);
  await debug.locator(".regex-rule .drag-handle").first().press("ArrowDown");
  await button("保存顺序", debug).click();
  await until("s.regexScripts.find(x => x.id === 'r1').order > s.regexScripts.find(x => x.id === 'r2').order");
  await page.keyboard.press("Escape");
  await calm();

  // Simple mode asks in plain words
  await call("navigation", "closeWorkbench");
  await call("data", "updateSettings", { uiMode: "simple", allowedRegexOwners: [], askedRegexOwners: [] });
  await page.getByText("允许它的排版规则吗？").waitFor();
  await button("允许").click();
  await until("s.settings.allowedRegexOwners.includes('c-fox')");
  assert.deepEqual(errors, []);
  console.log("regex: PASS");
} catch (err) {
  await page.screenshot({ path: process.env.ATELIER_SHOT || "test-regex-failed.png" }).catch(() => {});
  throw err;
} finally {
  await close();
}
