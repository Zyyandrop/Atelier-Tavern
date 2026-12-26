import type { MemoryAnchorCategory } from "../../../types/models";
import { tr } from "../../../ui";

/** The kinds of facts, in the words of the player. */
export const KINDS: ReadonlyArray<{ id: MemoryAnchorCategory; name: () => string; hint: () => string }> = [
  {
    id: "item_clue",
    name: () => tr("东西和线索", "Things and clues"),
    hint: () => tr("左袖里藏着鱼形药瓶", "A fish-shaped vial in the left sleeve"),
  },
  {
    id: "promise_hook",
    name: () => tr("约定和伏笔", "Promises and loose ends"),
    hint: () => tr("答应天亮前回到渡口", "Promised to be back at the pier by dawn"),
  },
  {
    id: "trait_bond",
    name: () => tr("习惯和关系", "Habits and bonds"),
    hint: () => tr("紧张时尾巴会先卷起来", "The tail curls up first when nervous"),
  },
  {
    id: "world_state",
    name: () => tr("时间和局势", "Time and place"),
    hint: () => tr("雾季第三天，港口封着", "Third day of the fog, the port is closed"),
  },
];

export const kindName = (id: MemoryAnchorCategory): string => KINDS.find((k) => k.id === id)?.name() ?? id;

/** "第 1–10 条": messages are counted from one. */
export const spanText = (from: number, to: number): string =>
  tr(`第 ${from + 1}–${to + 1} 条`, `Messages ${from + 1}–${to + 1}`);
