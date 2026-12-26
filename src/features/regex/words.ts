/** The words of SillyTavern's regex extension, in its own Chinese where it has some. */
import { REGEX_PLACEMENT, regexFromString, type RegexPlacement } from "../../engine/st-regex";
import type { RegexScript } from "../../types/models";
import { tr } from "../../ui";
import type { ScriptGroup, ScriptProblem } from "./model";

export const groupTitle = (type: ScriptGroup["type"]): string =>
  type === "global"
    ? tr("全局正则", "Global Scripts")
    : type === "preset"
      ? tr("预设正则", "Preset Scripts")
      : tr("局部正则", "Scoped Scripts");

/** Says which group exactly, where several cards take part. */
export const groupName = (group: ScriptGroup, all: readonly ScriptGroup[]): string =>
  group.type === "scoped" && all.filter((g) => g.type === "scoped").length > 1
    ? `${groupTitle("scoped")} · ${group.owner}`
    : groupTitle(group.type);

export const groupAbout = ({ type, owner }: Pick<ScriptGroup, "type" | "owner">): string =>
  type === "global"
    ? tr("所有角色都能用，保存在本机设置里。", "Available for all characters. Saved to local settings.")
    : type === "preset"
      ? tr(`只对预设「${owner}」有效，保存在预设里。`, `Only available for the preset “${owner}”. Saved to the preset data.`)
      : tr(`只对「${owner}」有效，保存在角色卡里。`, `Only available for ${owner}. Saved to the card data.`);

export const PLACEMENTS: ReadonlyArray<{ id: RegexPlacement; name: () => string; about: () => string }> = [
  {
    id: REGEX_PLACEMENT.USER_INPUT,
    name: () => tr("用户输入", "User Input"),
    about: () => tr("你发送的消息", "Messages sent by the user"),
  },
  {
    id: REGEX_PLACEMENT.AI_OUTPUT,
    name: () => tr("AI输出", "AI Output"),
    about: () => tr("模型的回复", "Messages received from the model"),
  },
  {
    id: REGEX_PLACEMENT.SLASH_COMMAND,
    name: () => tr("快捷命令", "Slash Commands"),
    about: () => tr("只在酒馆里有用，这里会保留", "Used by SillyTavern only, kept here"),
  },
  {
    id: REGEX_PLACEMENT.WORLD_INFO,
    name: () => tr("世界书", "World Info"),
    about: () => tr("条目内容，须同时勾选「仅格式提示词」", "Entry contents. Requires “Alter Outgoing Prompt”"),
  },
  {
    id: REGEX_PLACEMENT.REASONING,
    name: () => tr("推理", "Reasoning"),
    about: () => tr("思考过程的内容", "Contents of the reasoning block"),
  },
];

export const placementNames = (script: Pick<RegexScript, "placement">): string =>
  PLACEMENTS.filter((p) => script.placement.includes(p.id)).map((p) => p.name()).join(tr("、", ", "));

const effect = (script: RegexScript): string =>
  script.markdownOnly && script.promptOnly
    ? tr("改显示和提示词", "display and prompt")
    : script.markdownOnly
      ? tr("仅格式显示", "display")
      : script.promptOnly
        ? tr("仅格式提示词", "prompt")
        : tr("改写聊天记录", "rewrites the chat");

export const summary = (script: RegexScript): string => `${placementNames(script)} · ${effect(script)}`;

export const problemText = (problem: ScriptProblem): string =>
  ({
    guard: tr("把未成年词改写成成年词，不会运行", "Disguises minors as adults: never runs"),
    empty: tr("没有查找正则表达式", "No find regex"),
    invalid: tr("表达式无效，不会运行", "Invalid regex: never runs"),
    nowhere: tr("没有勾选作用范围，不会运行", "Affects nothing: never runs"),
    depth: tr("最大深度小于最小深度，不会运行", "Max depth is below min depth: never runs"),
  })[problem];

/** The line under Find Regex: what the flags mean, or that the pattern can't be read. */
export function patternInfo(findRegex: string, macros: boolean): { text: string; tone: "plain" | "danger" } {
  if (!findRegex) return { text: tr("查找正则表达式为空", "Find Regex is empty"), tone: "plain" };
  const regex = regexFromString(findRegex);
  if (!regex) {
    return macros
      ? { text: tr("填入宏之后才知道是否有效", "Valid or not is known once the macros are filled in"), tone: "plain" }
      : { text: tr("无效的查找正则表达式", "Invalid Find Regex"), tone: "danger" };
  }
  return {
    text: [
      regex.flags.includes("g") ? tr("应用于所有匹配", "Applies to all matches") : tr("只应用于第一个匹配", "Applies to the first match"),
      regex.flags.includes("i") ? tr("不区分大小写", "Case insensitive") : tr("区分大小写", "Case sensitive"),
    ].join(tr("，", ". ")),
    tone: "plain",
  };
}

export const depthText = ({ minDepth, maxDepth }: Pick<RegexScript, "minDepth" | "maxDepth">): string | null => {
  const min = minDepth !== null && minDepth > 0 ? minDepth : null;
  const max = maxDepth !== null && maxDepth >= 0 ? maxDepth : null;
  if (min === null && max === null) return null;
  if (min === null) return tr(`只改最近 ${max! + 1} 条消息`, `Only the latest ${max! + 1} messages`);
  if (max === null) return tr(`不改最近 ${min} 条消息`, `Not the latest ${min} messages`);
  return tr(`只改倒数第 ${min + 1} 到第 ${max + 1} 条消息`, `Only messages ${min + 1} to ${max + 1}, counted from the last`);
};

export const DOCS = "https://docs.sillytavern.app/extensions/regex/";
