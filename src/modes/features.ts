import type { UiMode } from "../types/models";
import { selectSettings, selectApiPreset, selectSession } from "../state/selectors";
import { derive, getState, useStore } from "../state/store";
import { getLanguage, tr } from "../ui/language";

/**
 * Every part of the app that not everyone sees, with the lowest mode that shows
 * it. A mode only hides things: data, replies and costs are the same in all three.
 */
export const FEATURES = {
  // Chat
  "chat.continue": "full",
  "chat.branch": "full",
  "chat.checkpoints": "full",
  "chat.exclude": "full",
  "chat.search": "full",
  "chat.export": "full",
  "chat.background": "full",
  "picture.paint": "full",
  "chat.direction": "full",
  "chat.costs": "full",
  "chat.autopilotOptions": "full",
  "chat.webAndTools": "full",
  "chat.rating": "full",
  "chat.reasoning": "full",
  "chat.groupSpeaker": "simple",
  "chat.floor": "dev",
  "chat.rawBlocks": "dev",
  "chat.routing": "dev",
  "chat.request": "dev",
  // Library
  "library.export": "full",
  "library.filters": "full",
  "library.details": "full",
  // Models
  "model.reasoning": "full",
  "model.routing": "full",
  "model.memorySteps": "full",
  "model.choices": "full",
  "model.pacing": "full",
  "model.sampling": "dev",
  "model.hiddenBlocks": "dev",
  "model.cache": "dev",
  "model.tools": "dev",
  "model.nodeLock": "dev",
  // Workbench
  "bench.card": "full",
  "bench.memoryEdit": "full",
  "bench.lorebook": "full",
  "bench.regex": "full",
  "bench.preset": "full",
  "bench.rating": "full",
  "bench.regexEditor": "dev",
  "bench.promptOrder": "dev",
  "bench.context": "dev",
  "bench.rawJson": "dev",
  // Studio
  "studio.edit": "full",
  "studio.polish": "full",
  "studio.publish": "full",
  "studio.series": "full",
  "studio.protocol": "dev",
  "studio.blueprint": "dev",
  // Workshop
  "discover.filters": "full",
  "discover.url": "full",
  "discover.checks": "full",
  "discover.raw": "dev",
  // Settings
  "settings.story": "full",
  "settings.costs": "full",
  "settings.filter": "full",
  "settings.smallModel": "full",
  "settings.prices": "dev",
  "settings.customEndpoint": "dev",
} as const satisfies Record<string, UiMode>;

export type Feature = keyof typeof FEATURES;

const RANK: Record<UiMode, number> = { simple: 0, full: 1, dev: 2 };

export const isShown = (feature: Feature, mode: UiMode): boolean => RANK[mode] >= RANK[FEATURES[feature]];

export const useMode = (): UiMode => useStore((s) => selectSettings(s).uiMode);

export function useFeature(feature: Feature): boolean {
  return isShown(feature, useMode());
}

/** For code outside of components. */
export const hasFeature = (feature: Feature): boolean => isShown(feature, selectSettings(getState()).uiMode);

export const MODES: ReadonlyArray<{ id: UiMode; name: () => string; about: () => string }> = [
  {
    id: "simple",
    name: () => tr("简洁", "Simple"),
    about: () => tr("选角色，开始聊。只留玩故事要用的东西。", "Pick a character and play. Only what a story needs."),
  },
  {
    id: "full",
    name: () => tr("完整", "Full"),
    about: () => tr("加上分支、存档、世界书、文风和费用。", "Adds branches, saves, lorebooks, writing style and costs."),
  },
  {
    id: "dev",
    name: () => tr("开发者", "Developer"),
    about: () => tr("再加上正则编辑、提示词编排、请求内容和全部参数。", "Adds the regex editor, prompt order, requests and every parameter."),
  },
];

/** Settings that are on although the mode hides their switch, by name. */
export const selectHiddenActive = derive(
  [selectSettings, selectApiPreset, selectSession, (s) => s.regexScripts, getLanguage],
  (set, preset, session, scripts, _language): string[] => {
    const active: Array<[Feature, boolean, string]> = [
      ["model.routing", set.smartRoutingEnabled, tr("智能分流", "Smart routing")],
      ["chat.direction", Boolean(session?.storyDirection), tr("剧情方向", "Story direction")],
      ["bench.rating", set.useCustomRatingDirective, tr("自定义分级规则", "Custom rating rule")],
      ["bench.regex", scripts.some((r) => !r.cardId && !r.presetId && !r.disabled), tr("全局正则", "Global scripts")],
      ["model.tools", set.toolCallingEnabled || Boolean(preset?.enableToolCalling), tr("工具调用", "Tools")],
      ["model.nodeLock", Boolean(preset?.openRouterPureLock), tr("节点锁", "Provider lock")],
      ["model.hiddenBlocks", set.hiddenBlockMode !== "smart", tr("隐藏块协议", "Hidden block protocol")],
    ];
    return active.flatMap(([feature, on, name]) => (on && !isShown(feature, set.uiMode) ? [name] : []));
  }
);
