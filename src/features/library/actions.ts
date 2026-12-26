import { createCard, deleteCard, patchSession } from "../../state/data";
import { openSection, openStudio } from "../../state/navigation";
import { selectCardMap } from "../../state/selectors";
import { deleteSession, startGroup, startSession } from "../../state/sessions";
import { errorText, getState, notify } from "../../state/store";
import { hasFeature } from "../../modes/features";
import type { CharacterCard, ChatSession, StorylineItem } from "../../types/models";
import { confirmDelete, promptText, tr } from "../../ui";
import { setList } from "./view";

let busy = false;

/** Two quick taps must not start two chats. */
async function once(work: () => Promise<unknown>): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    await work();
  } catch (err) {
    notify(errorText(err));
  } finally {
    busy = false;
  }
}

export const closeWindows = (): void => setList({ cardId: undefined, series: undefined, exportId: undefined });

export const begin = (card: CharacterCard, storyline?: StorylineItem): Promise<void> =>
  once(() => {
    closeWindows();
    return startSession(card, storyline);
  });

/** The same people from the beginning. This chat stays as it is. */
export const beginAgain = (chat: ChatSession): Promise<void> =>
  once(async () => {
    const card = selectCardMap(getState()).get(chat.cardId);
    if (chat.isGroup) {
      await startGroup({
        title: chat.title,
        memberCardIds: chat.memberCardIds ?? [],
        worldCardIds: chat.worldCardIds ?? [],
      });
    } else if (card) {
      await startSession(card, card.storylines?.find((sl) => sl.id === chat.activeStorylineId));
    }
  });

export async function renameChat(chat: ChatSession): Promise<void> {
  const title = await promptText({
    title: tr("给这段对话起个名字", "Name this chat"),
    confirm: tr("保存", "Save"),
    input: { value: chat.title },
  });
  if (title?.trim()) await patchSession(chat.id, { title: title.trim().slice(0, 80) });
}

export async function removeChat(chat: ChatSession): Promise<void> {
  const sure = await confirmDelete(
    tr(`删除「${chat.title}」？`, `Delete “${chat.title}”?`),
    tr("里面的消息和存档会一起删掉，找不回来。角色还在。", "Its messages and saves go too, and can't be brought back. The character stays.")
  );
  if (sure) await deleteSession(chat.id);
}

export async function removeCard(card: CharacterCard): Promise<void> {
  const chats = getState().sessions.filter((s) => !s.isGroup && s.cardId === card.id).length;
  const sure = await confirmDelete(
    tr(`删除「${card.name}」？`, `Delete “${card.name}”?`),
    chats
      ? tr(
          `图片、世界书和正则会一起删掉。和它的 ${chats} 段对话还能翻看，但不能再往下聊。`,
          `Its pictures, lorebook and scripts go too. You can still read your ${chats === 1 ? "chat" : `${chats} chats`} with it, but not go on.`
        )
      : tr("图片、世界书和正则会一起删掉，找不回来。", "Its pictures, lorebook and scripts go too, and can't be brought back.")
  );
  if (!sure) return;
  setList({ cardId: undefined });
  await deleteCard(card.id);
}

/** A new card. Who has no editor in their mode finds the simple way in the studio. */
export async function writeCard(): Promise<void> {
  if (!hasFeature("studio.edit")) return openSection("studio");
  await once(async () => openStudio((await createCard("character")).id));
}
