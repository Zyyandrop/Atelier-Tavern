import { isSealedCard } from "../../../engine/card-crypto";
import { editMessage } from "../../../state/messages";
import { openWorkbench } from "../../../state/navigation";
import { activeText, selectCardMap, selectPromptPreset, selectSessionCardIds } from "../../../state/selectors";
import { getState } from "../../../state/store";
import type { CharacterCard, ContextPreviewEditTarget } from "../../../types/models";
import { tr } from "../../../ui";
import { changePreset, patchCard, patchEntry, patchPersona } from "../parts/save";
import type { EditableText, TextSheetSpec } from "../parts/TextSheet";
import { blockName } from "../prompt/words";

const FIELDS = [
  ["description", () => tr("设定", "Description")], ["personality", () => tr("性格", "Personality")],
  ["scenario", () => tr("场景", "Scenario")], ["systemPrompt", () => tr("给模型的指令", "Instructions for the model")],
  ["responseFormat", () => tr("回复格式", "Reply format")], ["freeModeRules", () => tr("自由模式规则", "Free mode rules")],
  ["mesExample", () => tr("对话示例", "Example talk")], ["postHistoryInstructions", () => tr("放在最后的指令", "Instructions at the end")],
] as const satisfies ReadonlyArray<readonly [keyof CharacterCard, () => string]>;

function cardTexts(): EditableText[] {
  const now = getState();
  const cards = [...selectSessionCardIds(now)].flatMap((id) => selectCardMap(now).get(id) ?? []).filter((card) => !isSealedCard(card));
  return cards.flatMap((card) => FIELDS.map(([field, name]) => ({
    id: `${card.id}:${field}`,
    label: cards.length > 1 ? `${card.name} · ${name()}` : name(),
    about: `角色卡「${card.name}」· ${name()}`,
    text: card[field] ?? "",
    save: (text: string) => patchCard(card.id, { [field]: text }),
  })));
}

/** The texts behind a part of the request, where they live. Memory has a tab of its own. */
export function editTarget(target: ContextPreviewEditTarget | undefined, title: string, edit: (spec: TextSheetSpec) => void): (() => void) | null {
  const now = getState();
  switch (target?.kind) {
    case "memory_chapters":
    case "memory_anchors":
      return () => openWorkbench("memory");
    case "card_field":
    case "card_profile":
      return () => edit({ title, texts: cardTexts(), first: `${target.cardId}:${target.kind === "card_field" ? target.field : "description"}` });
    case "persona": {
      const persona = now.personas.find((p) => p.id === target.personaId);
      return persona ? () => edit({ title, texts: [{
        id: persona.id, label: title, about: `玩家身份 · ${persona.name}`, text: persona.description,
        save: (description) => patchPersona(persona.id, { description }),
      }] }) : null;
    }
    case "lorebook":
    case "lorebook_group": {
      const ids = target.kind === "lorebook" ? [target.lorebookId] : target.lorebookIds;
      const texts = now.lorebooks.filter((e) => ids.includes(e.id)).map((entry) => ({
        id: entry.id, label: entry.title, about: `世界书条目「${entry.title}」`, text: entry.content,
        save: (content: string) => patchEntry(entry.id, { content }),
      }));
      return texts.length ? () => edit({ title, texts }) : null;
    }
    case "prompt_block": {
      const preset = selectPromptPreset(now);
      const block = preset?.blocks.find((b) => b.id === target.blockId);
      return preset && block ? () => edit({ title, texts: [{
        id: block.id, label: blockName(block), about: `提示词预设 · ${blockName(block)}`, text: block.content ?? "",
        save: (content) => changePreset(preset.id, ({ blocks }) => ({ blocks: blocks.map((b) => (b.id === block.id ? { ...b, content } : b)) })),
      }] }) : null;
    }
    case "history_message": {
      const message = now.messages.find((m) => m.id === target.messageId);
      return message ? () => edit({ title: tr(`第 ${message.seq + 1} 条消息`, `Message ${message.seq + 1}`), texts: [{
        id: message.id, label: title, about: "聊天记录里的一条消息", text: activeText(message), save: (text) => editMessage(message.id, text),
      }] }) : null;
    }
    default:
      return null;
  }
}
