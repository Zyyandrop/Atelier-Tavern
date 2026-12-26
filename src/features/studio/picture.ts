import { db, makeId } from "../../db/database";
import { saveCard } from "../../state/data";
import { notify } from "../../state/store";
import type { CharacterCard } from "../../types/models";
import { tr } from "../../ui";
import { enqueue, findCard } from "./edits";

type Kind = "icon" | "background";
const FIELD = { icon: "avatarAssetId", background: "backgroundAssetId" } as const;

/** Gives a card another picture or background, or none. The one before is removed from the device. */
export async function setPicture(cardId: string, kind: Kind, file: File | null): Promise<void> {
  if (file) {
    try {
      (await createImageBitmap(file)).close();
    } catch {
      notify(tr(`「${file.name}」不是能打开的图片，换一张试试。`, `“${file.name}” is not a picture this device can open. Try another one.`));
      return;
    }
  }
  await enqueue(async () => {
    const card = findCard(cardId);
    if (!card) return;
    const field = FIELD[kind];
    const before = card[field];
    const next: CharacterCard = { ...card, assets: card.assets.filter((a) => a.assetId !== before), [field]: undefined, updatedAt: Date.now() };
    if (file) {
      const id = makeId("asset");
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const mimeType = file.type || "image/png";
      const uri = `embedded://assets/${kind}/${id}.${ext}`;
      await db.assets.put({ id, cardId, name: file.name, uri, kind, mimeType, blob: file, createdAt: Date.now() });
      next[field] = id;
      next.assets = [...next.assets, { assetId: id, type: kind, name: file.name, uri, ext, mimeType }];
    }
    await saveCard(next);
    // A storyline may show the same picture behind its chat.
    if (before && !card.storylines.some((s) => s.backgroundAssetId === before)) await db.assets.delete(before);
  });
}
