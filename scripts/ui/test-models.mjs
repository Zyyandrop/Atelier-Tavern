// The window for the model and the replies, in all three modes.
import assert from "node:assert/strict";
import { offline, openAtelier } from "./kit.mjs";

const { page, state, until, call, errors, close } = await openAtelier({ size: "phone", mode: "simple" });
await offline(page);
const radio = (group, name) => page.getByRole("radiogroup", { name: group }).getByRole("radio", { name, exact: true }).click();
const tab = (name) => page.getByRole("tab", { name }).click();
const preset = "s.apiPresets.find(p => p.id === s.settings.activePresetId)";
const session = "s.sessions.find(x => x.id === s.activeSessionId)";
try {
  await call("sessions", "openSession", "s-fox");
  await call("navigation", "openDialog", "models");
  await page.getByRole("heading", { name: "模型" }).waitFor();
  assert.equal(await page.getByRole("tab").count(), 0, "simple has no tabs");
  assert.match(await page.locator(".models-connection").innerText(), /^连接：/, "a name alone does not say what it names");
  await radio("回复长度", "短");
  await until(`${preset}.maxTokens === 2048`);
  await page.getByRole("button", { name: "全部模型" }).click();
  await page.getByRole("searchbox").fill("fake-small");
  await page.getByRole("radio", { name: /fake-small/ }).click();
  await until(`${preset}.model === 'fake-small'`);
  await page.getByRole("searchbox").fill("my-own/model");
  await page.getByRole("button", { name: "用「my-own/model」" }).click();
  await until(`${preset}.model === 'my-own/model'`);
  await page.getByRole("button", { name: "完成" }).click();
  await until("s.dialog === null");

  // What was chosen is still there after a restart
  await page.reload();
  await until("s.ready");
  assert.equal(await state(`${preset}.maxTokens`), 2048);

  await call("data", "updateSettings", { uiMode: "full" });
  await call("sessions", "openSession", "s-fox");
  await call("navigation", "openDialog", "models");
  await page.getByRole("switch", { name: /智能分流/ }).click();
  await radio("预算", "省");
  await until("s.settings.smartRoutingEnabled && s.settings.smartRoutingBudget === 'low'");
  await tab("回复");
  await radio("文风", "奔放");
  await until(`${preset}.temperature === 1`);
  await radio("先想再写", "最多");
  await until(`${preset}.thinkingEffort === 'max'`);
  await page.getByRole("switch", { name: "联网" }).click();
  await until(`${session}.webSearchEnabled === true`);
  await tab("故事");
  const when = await state(`${session}.updatedAt`);
  await radio("每几步归档一次记忆", "15");
  await until(`s.settings.memoryAutoArchiveSteps === 15 && ${session}.memory.batchSize === 15 && ${session}.memory.autoArchive`);
  assert.equal(await state(`${session}.updatedAt`), when, "the chat keeps its place in the list");
  await radio("给几个", "3");
  await until("s.settings.trailingActionChoicesCount === 3");
  await page.getByText("这一项只在 18+ 起作用。").waitFor();

  await call("data", "updateSettings", { uiMode: "dev", contentRating: "18+" });
  await page.getByRole("radio", { name: /慢热/ }).check();
  await until("s.settings.intimacyPacing === 'slow_burn'");
  await tab("参数");
  await page.getByLabel("Max tokens", { exact: true }).fill("3000");
  await page.keyboard.press("Enter");
  await until(`${preset}.maxTokens === 3000`);
  await page.getByRole("switch", { name: /工具调用/ }).click();
  await until(`${session}.toolCallingEnabled === true`);
  await page.getByRole("radio", { name: /精简/ }).check();
  await until("s.settings.hiddenBlockMode === 'slim'");
  await page.getByRole("button", { name: "连接设置" }).click();
  await until("s.section === 'settings' && s.settingsTab === 'api' && s.dialog === null");
  assert.deepEqual(errors, []);
  console.log("models: ok");
} finally {
  await close();
}
