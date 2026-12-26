import assert from "node:assert/strict";
import {
  buildDraftPrompt,
  cleanDraft,
  nextAutopilotStep,
  readAutopilot,
  type AutopilotSituation,
} from "../src/engine/autopilot";
import { extractRisuCustomScripts } from "../src/engine/charx-codec";
import { splitHtmlBlocks, transformMessageForDisplay } from "../src/engine/regex-pipeline";
import {
  getRegexedString,
  isMinorObfuscationRegex,
  readStRegexScript,
  regexFromString,
  REGEX_PLACEMENT,
  runRegexScript,
  selectActiveScripts,
  toStRegexScript,
  traceRegexScripts,
  upgradeRegexScript,
  withLegacyFields,
} from "../src/engine/st-regex";
import { parseSillyTavernRegexJson } from "../src/engine/st-preset-import";
import { upgradeToV4 } from "../src/db/upgrade-v4";
import type { AppSettings, RegexScript } from "../src/types/models";

const { USER_INPUT, AI_OUTPUT, WORLD_INFO, REASONING, SLASH_COMMAND } = REGEX_PLACEMENT;

function script(over: Partial<RegexScript> = {}): RegexScript {
  return {
    id: over.scriptName ?? "s",
    cardId: null,
    presetId: null,
    order: 0,
    scriptName: "s",
    findRegex: "/a/g",
    replaceString: "b",
    trimStrings: [],
    placement: [AI_OUTPUT],
    disabled: false,
    markdownOnly: false,
    promptOnly: false,
    runOnEdit: true,
    substituteRegex: 0,
    minDepth: null,
    maxDepth: null,
    ...over,
  };
}

const macros = (text: string) =>
  text.replaceAll("{{user}}", "Mei").replaceAll("{{char}}", "A.B").replaceAll("{{empty}}", "");

export function testRegexEngine() {
  console.log("1b) Testing the SillyTavern regex engine port...");

  // Patterns
  assert.equal(String(regexFromString("/a.c/gi")), "/a.c/gi");
  assert.equal(String(regexFromString("abc")), "/abc/", "没有斜杠就没有 g，只换第一处");
  assert.equal(regexFromString("/(/g"), undefined);
  assert.equal(runRegexScript(script({ findRegex: "a" }), "aaa"), "baa");
  assert.equal(runRegexScript(script(), "aaa"), "bbb");

  // Replacements
  assert.equal(
    runRegexScript(script({ findRegex: "/(\\w+) (?<last>\\w+)/", replaceString: "$2|$<last>|$1|{{match}}|$9" }), "Ada Lovelace"),
    "Lovelace|Lovelace|Ada|Ada Lovelace|"
  );
  assert.equal(
    runRegexScript(script({ findRegex: "/\\*(.+?)\\*/g", replaceString: "[{{match}}]", trimStrings: ["*"] }), "*hi* *yo*"),
    "[hi] [yo]"
  );
  assert.equal(runRegexScript(script({ replaceString: "{{user}}" }), "a", macros), "Mei");

  // Macros in the pattern
  assert.equal(runRegexScript(script({ findRegex: "/{{char}}/g" }), "A.B AxB", macros), "A.B AxB");
  assert.equal(runRegexScript(script({ findRegex: "/{{char}}/g", substituteRegex: 1 }), "A.B AxB", macros), "b b");
  assert.equal(runRegexScript(script({ findRegex: "/{{char}}/g", substituteRegex: 2 }), "A.B AxB", macros), "b AxB");

  // Where a script applies
  const run = (s: RegexScript, params: Parameters<typeof getRegexedString>[4], place = AI_OUTPUT) =>
    getRegexedString("a", place as 2, [s], undefined, params) === "b";
  const stored = script();
  const shown = script({ markdownOnly: true });
  const sent = script({ promptOnly: true });
  const both = script({ markdownOnly: true, promptOnly: true });
  assert.deepEqual([stored, shown, sent, both].map((s) => run(s, {})), [true, false, false, false]);
  assert.deepEqual([stored, shown, sent, both].map((s) => run(s, { isMarkdown: true })), [false, true, false, true]);
  assert.deepEqual([stored, shown, sent, both].map((s) => run(s, { isPrompt: true })), [false, false, true, true]);
  assert.equal(run(script({ runOnEdit: false }), { isEdit: true }), false);
  assert.equal(run(stored, { isEdit: true }), true);
  assert.equal(run(stored, {}, USER_INPUT as 2), false);
  assert.equal(run(script({ disabled: true }), {}), false);
  const deep = script({ markdownOnly: true, minDepth: 1, maxDepth: 3 });
  assert.deepEqual([0, 1, 3, 4].map((depth) => run(deep, { isMarkdown: true, depth })), [false, true, true, false]);
  assert.equal(run(deep, { isMarkdown: true }), true, "没有深度时不按深度筛");

  // Order: global, preset, scoped; owners need permission
  const all = [
    script({ scriptName: "card", cardId: "c1" }),
    script({ scriptName: "preset", presetId: "p1" }),
    script({ scriptName: "global2", order: 20 }),
    script({ scriptName: "global1", order: 10 }),
    script({ scriptName: "other", cardId: "c2" }),
  ];
  const active = (allowed: string[]) =>
    selectActiveScripts(all, { cardIds: new Set(["c1"]), presetId: "p1", allowed: new Set(allowed) }).map((s) => s.scriptName);
  assert.deepEqual(active(["c1", "p1", "c2"]), ["global1", "global2", "preset", "card"]);
  assert.deepEqual(active([]), ["global1", "global2"]);

  // Old files
  const old = readStRegexScript({ script_name: "x", find_regex: "a", replace_string: "b", placement: [0], min_depth: "" }, "n");
  assert.deepEqual(old.placement, [USER_INPUT, AI_OUTPUT, SLASH_COMMAND, WORLD_INFO, REASONING]);
  assert.ok(old.markdownOnly && old.promptOnly && old.minDepth === null);
  assert.deepEqual(readStRegexScript({ placement: [4] }, "n").placement, [SLASH_COMMAND]);
  const { id: _id, ...plain } = toStRegexScript(deep);
  assert.deepEqual(readStRegexScript({ ...plain }, "n"), plain, "导出再导入不得改变字段");

  // Guard: also for scripts that rewrite the stored text. Showing is exempt.
  const bad = { findRegex: "/未成年|loli/gi", replaceString: "成年人" };
  assert.equal(isMinorObfuscationRegex(script(bad)), true);
  assert.equal(isMinorObfuscationRegex(script({ ...bad, promptOnly: true })), true);
  assert.equal(isMinorObfuscationRegex(script({ ...bad, markdownOnly: true, promptOnly: true })), true);
  assert.equal(isMinorObfuscationRegex(script({ ...bad, markdownOnly: true })), false);
  assert.equal(runRegexScript(script(bad), "loli"), "loli");
  assert.equal(isMinorObfuscationRegex(script({ findRegex: "/未成年/g", replaceString: "【未成年】" })), false);

  // Version 3 scripts keep doing what they did
  const v3 = upgradeRegexScript({
    id: "x", cardId: "c1", name: "HUD", pattern: "a/b(\\d)", flags: "gi", replacement: "<b>$1</b>$&",
    scope: "display", enabled: true, order: 3, extractAsStatePanel: true,
  });
  assert.deepEqual([v3.markdownOnly, v3.promptOnly, v3.placement], [true, false, [AI_OUTPUT]]);
  assert.equal(runRegexScript(v3, "A/B7"), "<b>7</b>A/B7");
  assert.equal(upgradeRegexScript(v3), v3);
  const legacy = withLegacyFields(v3);
  assert.deepEqual([legacy.name, legacy.flags, legacy.scope, legacy.enabled, legacy.replacement], ["HUD", "gi", "display", true, "<b>$1</b>$&"]);
  assert.equal(new RegExp(String(legacy.pattern), String(legacy.flags)).test("a/b1"), true);

  const up = upgradeToV4({
    settings: [{ id: "singleton", theme: "dark" } as AppSettings],
    regexScripts: [v3],
    cards: [],
  });
  assert.equal(up.settings[0].uiMode, "full", "老用户升级后不能少看到东西");
  assert.deepEqual(up.settings[0].allowedRegexOwners, ["c1"], "原来在跑的卡片正则要继续跑");

  // Cards: SillyTavern's own field is read, and ours is not counted twice
  const stCard = { extensions: { regex_scripts: [plain], risuai: { customScripts: [{ comment: "r", in: "x", out: "y" }] } } };
  assert.equal(extractRisuCustomScripts(stCard).length, 2);
  assert.equal(
    extractRisuCustomScripts({ extensions: { ...stCard.extensions, atelier_tavern: { regexFormat: "st" } } }).length,
    1
  );

  // Showing: in place, or lifted into the panel
  const hud = { findRegex: "/<hp>(\\d+)<\\/hp>/g", replaceString: "<div class='hp'>$1</div>", markdownOnly: true };
  const inPlace = transformMessageForDisplay("前\n<hp>9</hp>\n后", [script(hud)]);
  assert.deepEqual(splitHtmlBlocks(inPlace.cleanNarrative).map((p) => p.kind), ["prose", "html", "prose"]);
  const lifted = transformMessageForDisplay("前\n<hp>9</hp>\n后", [script({ ...hud, extractAsStatePanel: true })]);
  assert.equal(lifted.stateBlocks[0].html, "<div class='hp'>9</div>");
  assert.doesNotMatch(lifted.cleanNarrative, /hp/);
  const dash = script({ findRegex: "/--/g", replaceString: "——", markdownOnly: true });
  const noted = transformMessageForDisplay("<!-- 秘密 -->雨--停", [dash]);
  assert.deepEqual([noted.cleanNarrative, noted.hiddenNotes[0].content], ["雨——停", "秘密"]);
  const drop = script({ findRegex: "/<!--[\\s\\S]*?-->/g", replaceString: "", markdownOnly: true });
  assert.equal(transformMessageForDisplay("<!-- 秘密 -->雨", [drop]).hiddenNotes.length, 0);
  assert.equal(splitHtmlBlocks("<div><div>a</div>b</div>c")[0].text, "<div><div>a</div>b</div>");
  assert.deepEqual(splitHtmlBlocks("1 < 2 and <b>bold</b>").map((p) => p.kind), ["prose"]);

  // Debugger
  const trace = traceRegexScripts("a", AI_OUTPUT, [
    script({ scriptName: "1" }),
    script({ scriptName: "2", disabled: true }),
    script({ scriptName: "3", placement: [USER_INPUT] }),
    script({ scriptName: "4", findRegex: "/(/" }),
    script({ scriptName: "5", findRegex: "/b/", replaceString: "c" }),
  ]);
  assert.deepEqual(trace.map((t) => t.skipped ?? t.after), ["b", "disabled", "placement", "invalid", "c"]);
  const [seen] = traceRegexScripts("a *b* c", AI_OUTPUT, [
    script({ findRegex: "/\\*(.+?)\\*/", replaceString: "[$1|{{user}}]" }),
  ], macros);
  assert.deepEqual(seen.replaced, [{ at: 2, match: "*b*", result: "[b|Mei]", kept: ["b"] }]);

  // Files: a script without a pattern is a heading in SillyTavern, a broken one can be repaired
  const file = JSON.stringify([
    { scriptName: "=== 美化 ===", findRegex: "" },
    { scriptName: "坏的", findRegex: "/(/g" },
    { ...toStRegexScript(script({ scriptName: "栏", extractAsStatePanel: true })) },
    {},
  ]);
  const read = parseSillyTavernRegexJson(file, { cardId: "c1" });
  assert.deepEqual(read.scripts.map((s) => s.scriptName), ["=== 美化 ===", "坏的", "栏"]);
  assert.deepEqual([read.skipped, read.scripts[2].extractAsStatePanel, read.scripts[0].extractAsStatePanel], [1, true, undefined]);

  console.log("   PASS regex engine, scopes, upgrade from 3.x, guard & debugger verified.");
}

export function testAutopilot() {
  console.log("1c) Testing the autopilot...");
  const prefs = readAutopilot({ maxRounds: 3 });
  const base: AutopilotSituation = { prefs, roundsDone: 0, spentUsd: 0, lastReply: "雨停了。", choices: [] };
  const step = (over: Partial<AutopilotSituation>) => nextAutopilotStep({ ...base, ...over }, () => 0.99);

  assert.deepEqual(step({}), { kind: "write" });
  assert.deepEqual(step({ prefs: { ...prefs, move: "continue" } }), { kind: "continue" });
  assert.deepEqual(step({ prefs: { ...prefs, move: "choose" }, choices: ["走", "留"] }), { kind: "choose", text: "留" });
  assert.deepEqual(step({ prefs: { ...prefs, move: "choose" } }), { kind: "write" }, "没有选项时不能卡住");
  for (const [over, reason] of [
    [{ roundsDone: 3 }, "rounds"],
    [{ failed: true }, "error"],
    [{ lastReply: " " }, "empty"],
    [{ typing: true }, "typing"],
    [{ hidden: true }, "background"],
    [{ prefs: { ...prefs, maxCostUsd: 0.1 }, spentUsd: 0.1 }, "cost"],
  ] as const) {
    assert.deepEqual(step(over), { kind: "stop", reason });
  }

  assert.equal(readAutopilot({ maxRounds: Infinity }).maxRounds, 5, "不能没有尽头");
  assert.equal(readAutopilot({ maxRounds: 999 }).maxRounds, 50);
  assert.equal(readAutopilot({ move: "x" as never }).move, "write");

  assert.match(buildDraftPrompt({ userName: "小梅", charName: "伊莱", outline: "拒绝他" }), /小梅[\s\S]*拒绝他/);
  assert.equal(
    cleanDraft("<think>嗯</think>**小梅**：“走吧。”\n\n1. 去码头\n2. 回家\n", "小梅"),
    "“走吧。”"
  );
  assert.equal(cleanDraft("我数了数：\n1. 苹果\n然后笑了。", "小梅"), "我数了数：\n1. 苹果\n然后笑了。");
  console.log("   PASS autopilot steps, stops & drafts verified.");
}
