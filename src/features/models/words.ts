import type { ProviderModelItem } from "../../engine/provider-catalog";
import type {
  ApiPreset,
  HiddenBlockMode,
  IntimacyPacing,
  SmartRoutingBudget,
  SmartRoutingJudge,
  ThinkingEffort,
} from "../../types/models";
import { tr, type Option } from "../../ui";

/** What a model is good at, from the marks of the catalogue. The best two. */
export function strengths({ prose, speed, freedom, logic, tag }: ProviderModelItem): string[] {
  // Models that came from the service itself have no marks.
  if (/实时拉取|已配置/.test(tag)) return [];
  return [
    prose >= 5 && tr("文笔细腻", "fine prose"),
    speed >= 5 && tr("快", "fast"),
    speed <= 3 && tr("慢一些", "slower"),
    freedom >= 5 && tr("很少拒绝", "rarely refuses"),
    logic >= 5 && tr("逻辑强", "good logic"),
  ].filter((word): word is string => Boolean(word)).slice(0, 2);
}

/** Tokens a reply may take. It is a limit, not an aim. */
export const LENGTHS: ReadonlyArray<{ tokens: number; label: () => string }> = [
  { tokens: 2048, label: () => tr("短", "Short") },
  { tokens: 4096, label: () => tr("中", "Medium") },
  { tokens: 8192, label: () => tr("长", "Long") },
  { tokens: 16384, label: () => tr("很长", "Longest") },
];

/** The word for a limit that may have been typed as a number. */
export const lengthOf = (tokens: number) =>
  LENGTHS.find((l) => tokens <= l.tokens * 1.22) ?? LENGTHS[LENGTHS.length - 1];

export const STYLES: ReadonlyArray<{ id: string; label: () => string; temperature: number; topP: number }> = [
  { id: "calm", label: () => tr("稳重", "Steady"), temperature: 0.65, topP: 0.9 },
  { id: "normal", label: () => tr("标准", "Standard"), temperature: 0.85, topP: 0.95 },
  { id: "bold", label: () => tr("奔放", "Bold"), temperature: 1, topP: 0.98 },
];

export const styleOf = ({ temperature }: Pick<ApiPreset, "temperature">) =>
  STYLES[temperature <= 0.72 ? 0 : temperature >= 0.95 ? 2 : 1];

export const thinkingOptions = (): Array<Option<ThinkingEffort>> => [
  { value: "off", label: tr("关", "Off") },
  { value: "low", label: tr("少", "Low") },
  { value: "medium", label: tr("中", "Mid") },
  { value: "high", label: tr("多", "High") },
  { value: "max", label: tr("最多", "Max") },
];

export const pacingOptions = (): Array<Option<IntimacyPacing>> => [
  {
    value: "slow_burn",
    label: tr("慢热", "Slow burn"),
    help: tr("先写眼神、呼吸和情绪，不急着到位。", "Glances, breath and mood first, in no hurry."),
  },
  {
    value: "natural",
    label: tr("自然", "Natural"),
    help: tr("跟着剧情和你的回应慢慢升温。", "Warms up with the story and with what you do."),
  },
  {
    value: "direct",
    label: tr("直接", "Direct"),
    help: tr("你有表示，角色就接住，不反复推拒。", "When you make a move the character answers it, without going in circles."),
  },
  {
    value: "unfiltered",
    label: tr("直写", "Explicit"),
    help: tr("成年人之间的场面写到底，不跳到第二天早上。", "Scenes between adults are written out, not skipped to the next morning."),
  },
];

export const budgetOptions = (): Array<Option<SmartRoutingBudget>> => [
  { value: "low", label: tr("省", "Low") },
  { value: "mid", label: tr("适中", "Medium") },
  { value: "high", label: tr("不省", "High") },
];

export const judgeOptions = (): Array<Option<SmartRoutingJudge>> => [
  { value: "small_model", label: tr("小模型来看", "A small model") },
  { value: "local_rules", label: tr("本机规则", "Rules on this device") },
];

export const hiddenBlockOptions = (): Array<Option<HiddenBlockMode>> => [
  {
    value: "smart",
    label: tr("智能", "Smart"),
    help: tr("按角色卡选择导演指令，并记录细节锚点。", "Picks the director instructions to fit the card and notes details."),
  },
  {
    value: "slim",
    label: tr("精简", "Compact"),
    help: tr("只留核心导演指令，少花输出费用。", "Only the core instructions. Costs less output."),
  },
  {
    value: "raw",
    label: tr("只用原卡", "Card only"),
    help: tr("不加任何指令，只用角色卡自己的。", "Adds nothing to the card's own instructions."),
  },
];

export const MEMORY_STEPS = [0, 6, 10, 15, 20] as const;

export const memoryLabel = (steps: number): string =>
  steps > 0 ? tr(`每 ${steps} 步归档`, `every ${steps} turns`) : tr("手动归档", "by hand");

const CHOICE_WORDS: Record<string, string> = {
  常规选项: "expected",
  意外选项: "surprising",
  颠覆选项: "upending",
  "暗线选项": "a hidden thread",
  亲密选项: "closeness",
  亲密破冰: "closeness",
  高热直推: "closeness",
};

/** The kind of an action choice. The engine names them in Chinese. */
export const choiceWord = (tag: string): string => tr(tag.replace("选项", ""), CHOICE_WORDS[tag] ?? tag);
