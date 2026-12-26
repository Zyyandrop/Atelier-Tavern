import type { ContentRating, PromptBlock, PromptBlockKind } from "../../../types/models";
import { getLanguage, tr } from "../../../ui";

/** The parts whose text is written in the preset itself. The others are filled from elsewhere. */
export const hasOwnText = (kind: PromptBlockKind): boolean =>
  kind === "system" || kind === "style_preset" || kind === "authors_note";

const KIND: Record<PromptBlockKind, { name: () => string; about: () => string }> = {
  system: { name: () => tr("系统指令", "System instructions"), about: () => tr("自己写的指令", "Your own instructions") },
  style_preset: { name: () => tr("文风", "Writing style"), about: () => tr("自己写的文风", "Your own style") },
  lorebook_before: { name: () => tr("世界书，角色设定前", "Lorebook, before the character"), about: () => tr("放在这里的世界书条目", "Entries that belong here") },
  character: { name: () => tr("角色设定", "Character"), about: () => tr("来自角色卡和故事线", "From the card and its storyline") },
  lorebook_after: { name: () => tr("世界书，角色设定后", "Lorebook, after the character"), about: () => tr("放在这里的世界书条目", "Entries that belong here") },
  persona: { name: () => tr("玩家身份", "Your persona"), about: () => tr("来自「身份」页", "From the Persona tab") },
  history: { name: () => tr("聊天记录", "The chat"), about: () => tr("连同分级、记忆和插入的条目", "With rating, memory and inserted entries") },
  authors_note: { name: () => tr("作者笔记", "Author's note"), about: () => tr("插在最近的消息之间", "Goes among the last messages") },
};

export const kindAbout = (kind: PromptBlockKind): string => KIND[kind].about();

/** Imported parts keep their names. Those the app made have Chinese ones only. */
export const blockName = (block: Pick<PromptBlock, "id" | "kind" | "label">): string =>
  !hasOwnText(block.kind) || !block.label.trim() || (!getLanguage().startsWith("zh") && block.id.startsWith("blk_"))
    ? KIND[block.kind].name()
    : block.label.replace(/（默认留空）|，默认留空|（System）/g, "");

export const RATINGS: ReadonlyArray<{ value: ContentRating; label: () => string; help: () => string }> = [
  { value: "12+", label: () => "12+", help: () => tr("没有性暗示，只有剧情、冒险和日常。", "Nothing sexual: story, adventure, daily life.") },
  { value: "16+", label: () => "16+", help: () => tr("可以有含蓄的浪漫，不直接描写。", "Restrained romance, nothing explicit.") },
  { value: "18+", label: () => "18+", help: () => tr("成年人之间的亲密内容，工坊仍过滤血腥和重口。", "Intimacy between adults. The workshop still filters gore and extreme content.") },
  { value: "18+_intense", label: () => tr("18+ 慎选", "18+ intense"), help: () => tr("成年人之间不加收敛，工坊也不过滤。", "No restraint between adults, no filter in the workshop.") },
];
