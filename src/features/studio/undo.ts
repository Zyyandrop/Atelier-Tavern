import { deleteLorebook, saveCard } from "../../state/data";
import { notify } from "../../state/store";
import type { CharacterCard } from "../../types/models";
import { confirm, tr } from "../../ui";
import { box, enqueue, findCard } from "./edits";

export interface Undo {
  before: Partial<CharacterCard>;
  entryIds: string[];
  about: string;
}

/** By card: how it was before the last polish. Kept until the app closes. */
export const undoable = box<Record<string, Undo | undefined>>({});

export async function undoPolish(cardId: string): Promise<void> {
  const undo = undoable.get()[cardId];
  if (!undo) return;
  const yes = await confirm({
    title: tr("撤销润色？", "Undo the polish?"),
    text: tr(`${undo.about}会回到润色之前，之后手改的部分也一起回去。`, `${undo.about} go back to how they were before, with what you changed there since.`),
    confirm: tr("撤销", "Undo"),
  });
  if (!yes) return;
  await enqueue(async () => {
    const card = findCard(cardId);
    if (card) await saveCard({ ...card, ...undo.before, updatedAt: Date.now() });
    for (const id of undo.entryIds) await deleteLorebook(id);
  });
  undoable.set({ ...undoable.get(), [cardId]: undefined });
  notify(tr("已经回到润色之前。", "Back to how it was before the polish."));
}
