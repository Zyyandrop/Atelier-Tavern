import { isShown, type Feature } from "../../modes/features";
import type { CharacterCard, LorebookEntry, UiMode } from "../../types/models";
import { tr } from "../../ui";
import { box } from "./edits";
import { firstLine } from "./text";

export type Part = "who" | "opening" | "stories" | "lore" | "rules" | "notes" | "publish";

interface PartInfo {
  id: Part;
  feature: Feature;
  name: (card: CharacterCard) => string;
  /** A line under the title of its page */
  about?: () => string;
  count?: (card: CharacterCard, entries: LorebookEntry[]) => number;
  /** What is in it, in a few words. Empty: nothing yet */
  text: (card: CharacterCard, entries: LorebookEntry[]) => string;
}

const names = (list: string[]) => list.filter(Boolean).slice(0, 4).join(tr("、", ", "));

export const PARTS: readonly PartInfo[] = [
  {
    id: "who", feature: "studio.edit",
    name: (card) => (card.cardKind === "world" ? tr("世界", "The world") : tr("人物", "Character")),
    text: (card) => firstLine(card.description),
  },
  {
    id: "opening", feature: "studio.edit",
    name: () => tr("开场", "Opening"),
    count: (card) => (card.alternateGreetings.length ? card.alternateGreetings.length + 1 : 0),
    text: (card) => firstLine(card.firstMes),
  },
  {
    id: "stories", feature: "studio.edit",
    name: () => tr("故事线", "Storylines"),
    about: () => tr("同一个角色的几段故事，各有各的开头。", "Several stories with the same character, each with its own beginning."),
    count: (card) => card.storylines.length,
    text: (card) => names([...card.storylines].sort((a, b) => a.sortOrder - b.sortOrder).map((s) => s.title)),
  },
  {
    id: "lore", feature: "studio.edit",
    name: () => tr("世界书", "Lorebook"),
    about: () => tr("人名、地名、旧事。对话提到时模型才读到。", "Names, places, old stories. The model reads them when the chat mentions them."),
    count: (_card, entries) => entries.length,
    text: (_card, entries) => names(entries.map((e) => e.title)),
  },
  {
    id: "rules", feature: "studio.edit",
    name: () => tr("回复规则", "Reply rules"),
    about: () => tr("模型该怎么写。不写也能玩。", "How the model should write. The card works without them."),
    text: (card) => firstLine(card.responseFormat || card.freeModeRules || card.systemPrompt),
  },
  {
    id: "notes", feature: "studio.edit",
    name: () => tr("标签和备注", "Tags and notes"),
    about: () => tr("给找卡的人和拿到卡的人看，不进故事。", "For those who look for the card and those who get it. Not part of the story."),
    text: (card) => names(card.tags),
  },
  {
    id: "publish", feature: "studio.publish",
    name: () => tr("发布和导出", "Publish and export"),
    text: () => "",
  },
];

export const partsIn = (mode: UiMode): PartInfo[] => PARTS.filter((part) => isShown(part.feature, mode));

/** Where someone was in a card, so that coming back to it goes on there. */
export const places = box<Record<string, Part | null>>({});
export const goTo = (cardId: string, part: Part | null): void => places.set({ ...places.get(), [cardId]: part });
