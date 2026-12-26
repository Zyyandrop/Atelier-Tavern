import { estimateTokensRough } from "../../../engine/prompt-assembler";
import type { AssembledPromptPreview, PromptPreset } from "../../../types/models";
import { getLanguage, tr } from "../../../ui";
import { blockName } from "../prompt/words";

export type SentMessage = AssembledPromptPreview["messages"][number];

export interface SentPart {
  key: string;
  name: string;
  tokens: number;
  messages: SentMessage[];
  locked: boolean;
}

/** The engine names its parts in Chinese. */
const NAMES: ReadonlyArray<[RegExp, string]> = [
  [/^人称与隐藏/, "Keep you and others apart"], [/^防套话/, "Keep the card secret"], [/^英文角色卡/, "English card, Chinese replies"],
  [/^自定义规则/, "Your own rule"], [/^内容分级/, "Rating"], [/^动态世界书/, "Lorebook, by keyword"], [/^常驻世界书/, "Lorebook, always on"],
  [/^本轮发言/, "Who speaks now"], [/导演/, "Direction and hidden notes"], [/行动选项/, "Choices at the end"], [/^剧情控制/, "Story direction"],
];

function nameOf(message: SentMessage, preset: PromptPreset | null): string {
  const target = message.editTarget;
  const label = message.sourceLabel ?? "";
  if (target?.kind === "history_message" || /^历史 #/.test(label)) return tr("聊天记录", "The chat");
  if (target?.kind === "memory_chapters") return tr("记忆的章节", "Chapters from memory");
  if (target?.kind === "memory_anchors") return tr("记住的细节", "Details from memory");
  if (target?.kind === "persona") return tr("玩家身份", "Your persona");
  if (target?.kind === "card_profile") return tr("角色设定", "Character");
  const block = target?.kind === "prompt_block" && preset?.blocks.find((b) => b.id === target.blockId);
  if (block) return blockName(block);
  if (getLanguage().startsWith("zh")) return label.replace(/\((.*?)\)/, "").replace(/^剧情控制.*/, "剧情方向") || message.role;
  return NAMES.find(([test]) => test.test(label))?.[1] ?? (label || message.role);
}

/** What is sent, in its order. Messages of the chat that follow each other are one part. */
export function sentParts(preview: AssembledPromptPreview, preset: PromptPreset | null): SentPart[] {
  const parts: SentPart[] = [];
  preview.messages.forEach((message, i) => {
    const isChat = message.editTarget?.kind === "history_message";
    const tokens = estimateTokensRough(message.content);
    const last = parts.at(-1);
    if (isChat && last?.messages[0].editTarget?.kind === "history_message") {
      last.messages.push(message);
      last.tokens += tokens;
      return;
    }
    parts.push({ key: `${i}`, name: nameOf(message, preset), tokens, messages: [message], locked: message.editTarget?.kind === "sealed_locked" });
  });
  return parts;
}
