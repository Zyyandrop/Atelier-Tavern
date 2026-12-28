import type { AutopilotMove, AutopilotPreferences } from "../types/models";
import { extractTrailingActionChoices } from "./regex-pipeline";

export const DEFAULT_AUTOPILOT: AutopilotPreferences = {
  move: "write",
  maxRounds: 5,
  delaySeconds: 4,
  maxCostUsd: 0,
};

/** Rounds a run may be set to. A run without an end would spend without an end. */
export const AUTOPILOT_ROUND_LIMIT = 50;

export function readAutopilot(saved?: Partial<AutopilotPreferences>): AutopilotPreferences {
  const merged = { ...DEFAULT_AUTOPILOT, ...saved };
  const clamp = (n: number, min: number, max: number, fallback: number) =>
    Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  return {
    move: (["write", "choose", "continue"] as const).includes(merged.move)
      ? merged.move
      : DEFAULT_AUTOPILOT.move,
    maxRounds: Math.round(clamp(merged.maxRounds, 1, AUTOPILOT_ROUND_LIMIT, 5)),
    delaySeconds: Math.round(clamp(merged.delaySeconds, 0, 60, 4)),
    maxCostUsd: clamp(merged.maxCostUsd, 0, 1000, 0),
  };
}

export type AutopilotStopReason =
  | "rounds"
  | "cost"
  | "error"
  | "empty"
  | "background"
  | "typing"
  | "player";

export type AutopilotStep =
  | { kind: "stop"; reason: AutopilotStopReason }
  | { kind: "choose"; text: string }
  | { kind: "write" }
  | { kind: "continue" };

export interface AutopilotSituation {
  prefs: AutopilotPreferences;
  /** Rounds this run has finished */
  roundsDone: number;
  spentUsd: number;
  lastReply: string;
  choices: readonly string[];
  failed?: boolean;
  /** The player has text in the input box */
  typing?: boolean;
  /** The app is not on screen */
  hidden?: boolean;
}

/** Decides what follows a finished reply. `random` is 0 ≤ n < 1. */
export function nextAutopilotStep(
  now: AutopilotSituation,
  random: () => number = Math.random
): AutopilotStep {
  const { prefs } = now;
  if (now.failed) return { kind: "stop", reason: "error" };
  if (!now.lastReply.trim()) return { kind: "stop", reason: "empty" };
  if (now.typing) return { kind: "stop", reason: "typing" };
  if (now.hidden) return { kind: "stop", reason: "background" };
  if (now.roundsDone >= prefs.maxRounds) return { kind: "stop", reason: "rounds" };
  if (prefs.maxCostUsd > 0 && now.spentUsd >= prefs.maxCostUsd) {
    return { kind: "stop", reason: "cost" };
  }
  if (prefs.move === "choose" && now.choices.length > 0) {
    const pick = now.choices[Math.floor(random() * now.choices.length)];
    return { kind: "choose", text: pick };
  }
  // No choices were offered: write the line instead of standing still.
  return { kind: prefs.move === "continue" ? "continue" : "write" };
}

export interface DraftPromptInput {
  userName: string;
  charName: string;
  /** What the player has typed so far. The draft builds on it. */
  outline?: string;
  /** Where the player wants the story to go next. */
  storyDirection?: string;
}

/** Asks for the player's next line. Wording after SillyTavern's impersonation prompt. */
export function buildDraftPrompt({ userName, charName, outline, storyDirection }: DraftPromptInput): string {
  const lines = [
    `[代写：以 ${userName} 的视角写出 ${userName} 的下一条消息。`,
    `参照此前 ${userName} 说话的语气、人称、篇幅与格式；如果没有先例，写 1–3 句。`,
    `只写 ${userName} 的言行，不替 ${charName} 或其他角色说话、行动，也不推进到对方回应之后。`,
    `直接输出这条消息本身：不加姓名前缀、解释、思考过程、状态栏或选项列表。]`,
  ];
  if (storyDirection?.trim()) {
    lines.push(
      `[接下来的剧情走向参考：请在撰写 ${userName} 的言行与决定时，自然贴合并尽量往这个方向推动——${storyDirection.trim()}]`
    );
  }
  if (outline?.trim()) {
    lines.push(`[${userName} 想表达的大意，请据此扩写成一条消息：${outline.trim()}]`);
  }
  return lines.join("\n");
}

/** Asks for the story to go on without a line of the player. */
export function buildAdvancePrompt({
  userName,
  storyDirection,
}: Pick<DraftPromptInput, "userName" | "storyDirection">): string {
  const lines = [
    `[继续剧情：${userName} 这一轮没有新的言行。请从上一条的结尾自然往下写，让场景和其他角色推动故事。`,
    `不要替 ${userName} 说话、做决定或描写其内心，不要复述已写过的内容。]`,
  ];
  if (storyDirection?.trim()) {
    lines.push(`[接下来的剧情走向参考：请尽量让剧情自然往这个方向发展——${storyDirection.trim()}]`);
  }
  return lines.join("\n");
}

/** Builds a tiny prompt asking the model which numbered option best fits the desired story direction. */
export function buildPickChoicePrompt(choices: readonly string[], storyDirection: string): string {
  const list = choices.map((c, i) => `${i + 1}. ${c}`).join("\n");
  return [
    "你是互动小说导演助手。请根据玩家希望的「接下来的剧情走向」，从下面的可选行动里选出最贴合、最能推动该走向的那一项。",
    "只输出对应的数字编号（例如 2），不要输出任何解释或多余文字。",
    "",
    `【希望的剧情走向】\n${storyDirection.trim()}`,
    "",
    `【可选行动】\n${list}`,
  ].join("\n");
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Reduces a drafted line to what the player would have typed. */
export function cleanDraft(raw: string, userName: string): string {
  const text = raw
    .replace(/<(think|thinking|reasoning)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<(think|thinking|reasoning)\b[^>]*>[\s\S]*$/gi, "")
    .replace(/<!--[\s\S]*?(-->|$)/g, "")
    .replace(/<(hidden_state|state_data|status_panel|hud|memory|ooc|system_note)\b[^>]*>[\s\S]*?(<\/\1>|$)/gi, "")
    .trim()
    .replace(new RegExp(`^(?:\\*\\*)?${escapeRegExp(userName)}(?:\\*\\*)?\\s*[:：]\\s*`), "");
  // A trailing list of choices belongs to a reply, not to a line of the player.
  return extractTrailingActionChoices(text).body
    .replace(/\n+(?:\s*(?:\d+[.、)]|[-•])\s+[^\n]+(?:\n|$)){2,}\s*$/, "")
    .trim();
}

export const AUTOPILOT_MOVES: readonly AutopilotMove[] = ["write", "choose", "continue"];
