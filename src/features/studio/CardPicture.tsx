import { ImageOff, ImagePlus, Images, Paintbrush } from "lucide-react";
import { useEffect, useState } from "react";
import { db } from "../../db/database";
import { useAssetUrl } from "../../hooks/useAssetUrl";
import { useFeature } from "../../modes/features";
import { notify } from "../../state/store";
import type { CharacterCard } from "../../types/models";
import { Button, FileButton, Sheet, useUiLanguage } from "../../ui";
import { PaintSheet } from "../paint";
import { setPicture } from "./picture";

type Kind = "icon" | "background";
const read = async (id?: string) => (id ? (await db.assets.get(id))?.blob : undefined);

/** The button that has a picture painted, with its window. */
export function PaintButton({ card, kind, onTaken }: { card: CharacterCard; kind: Kind; onTaken?: () => void }) {
  const { t } = useUiLanguage();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<Blob>();
  const assetId = kind === "icon" ? card.avatarAssetId : card.backgroundAssetId;
  useEffect(() => {
    let here = true;
    setCurrent(undefined);
    void read(assetId).then((blob) => here && setCurrent(blob));
    return () => void (here = false);
  }, [assetId]);
  if (!useFeature("picture.paint")) return null;
  return (
    <>
      <Button icon={<Paintbrush />} onClick={() => setOpen(true)}>{t("让 AI 画", "Paint with AI")}</Button>
      {open && (
        <PaintSheet
          open onClose={() => setOpen(false)} card={card} kind={kind} current={current}
          onTake={async (picture, both) => {
            await setPicture(card.id, kind, picture);
            if (both) await setPicture(card.id, "background", picture);
            onTaken?.();
          }}
        />
      )}
    </>
  );
}

/** The picture of a card, large, and all that can be done with it. */
export function CardPictureSheet({ card, open, onClose }: { card: CharacterCard; open: boolean; onClose: () => void }) {
  const { t } = useUiLanguage();
  const url = useAssetUrl(card.avatarAssetId);
  return (
    <Sheet open={open} onClose={onClose} title={t("角色图片", "Picture of the card")} size="small">
      {url && <img className="studio-picture-large" src={url} alt={card.name} />}
      <div className="studio-picture-ways">
        <FileButton image icon={<ImagePlus />} onFiles={([file]) => void setPicture(card.id, "icon", file).then(onClose)}>
          {url ? t("换一张", "Another picture") : t("选一张图片", "Choose a picture")}
        </FileButton>
        <PaintButton card={card} kind="icon" onTaken={onClose} />
        {url && (
          <Button icon={<Images />} onClick={async () => {
            const blob = await read(card.avatarAssetId);
            if (!blob) return;
            await setPicture(card.id, "background", new File([blob], "background", { type: blob.type }));
            notify(t("这张卡的对话会用它作背景。", "Chats with this card have it as their background."));
          }}>{t("用作聊天背景", "Use as chat background")}</Button>
        )}
        {url && <Button kind="plain" icon={<ImageOff />} onClick={() => void setPicture(card.id, "icon", null)}>{t("不要图片", "Remove")}</Button>}
      </div>
    </Sheet>
  );
}
