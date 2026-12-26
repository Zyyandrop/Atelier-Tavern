import { createCard, deleteCard } from "../../state/data";
import { importFiles } from "../../state/library";
import { closeDetail, isWide, openStudio } from "../../state/navigation";
import { startSession } from "../../state/sessions";
import { setState } from "../../state/store";
import type { CharacterCard, StorylineItem } from "../../types/models";
import { confirmDelete, promptText, tr } from "../../ui";
import { finishTyping, findCard } from "./edits";
import { exampleFor } from "./examples";

export async function startCard(kind: CharacterCard["cardKind"], name: string): Promise<void> {
  const card = await createCard(kind, name);
  await openStudio(card.id);
}

export async function askForCard(kind: CharacterCard["cardKind"]): Promise<void> {
  const name = await promptText({
    title: kind === "world" ? tr("新世界叫什么？", "What is the new world called?") : tr("新角色叫什么？", "What is the new character called?"),
    text: tr("以后随时能改。", "You can change it at any time."),
    confirm: tr("开始写", "Start writing"),
    input: { placeholder: exampleFor({ cardKind: kind }).name },
  });
  if (name !== null) await startCard(kind, name);
}

/** From the studio, an imported card is opened to be read and changed, not played. */
export const importCards = (files: File[]): Promise<void> => importFiles(files, (card) => openStudio(card.id));

export async function play(cardId: string, storyline?: StorylineItem): Promise<void> {
  if (!(await finishTyping())) return;
  const card = findCard(cardId);
  if (card) await startSession(card, storyline && card.storylines.find((s) => s.id === storyline.id));
}

export async function askToDelete(card: CharacterCard): Promise<void> {
  const yes = await confirmDelete(
    tr(`删除「${card.name}」？`, `Delete “${card.name}”?`),
    tr("连同图片、世界书和它自带的正则一起删掉，找不回来。已有的对话会留下。", "Its pictures, lorebook and scripts go with it, for good. Chats you already have stay.")
  );
  if (!yes) return;
  if (!isWide()) closeDetail();
  setState({ studioCardId: null });
  await deleteCard(card.id);
}
