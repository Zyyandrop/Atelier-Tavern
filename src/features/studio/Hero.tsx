import { ImagePlus } from "lucide-react";
import { useState } from "react";
import { useAssetUrl } from "../../hooks/useAssetUrl";
import { useStore } from "../../state/store";
import type { CharacterCard } from "../../types/models";
import { Button, cx, TextArea, useUiLanguage, widthOf } from "../../ui";
import { CardPictureSheet } from "./CardPicture";
import { useCardText } from "./edits";
import { exampleFor } from "./examples";
import { setPicture } from "./picture";
import { isUnfinished } from "./text";

/** The picture of the card. It opens the ways to change it, and takes a file dropped on it. */
export function Picture({ card, size }: { card: CharacterCard; size?: "small" }) {
  const { t } = useUiLanguage();
  const url = useAssetUrl(card.avatarAssetId);
  const [over, setOver] = useState(false);
  const [open, setOpen] = useState(false);
  const label = card.avatarAssetId ? t("换图片", "Change picture") : t("加一张图片", "Add a picture");
  return (
    <div
      className={cx("studio-picture", over && "is-over", size && "is-small")}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const file = e.dataTransfer.files[0];
        if (file) void setPicture(card.id, "icon", file);
      }}
    >
      <Button className={cx("studio-picture-button", !card.avatarAssetId && "is-empty")} aria-label={label} title={label} onClick={() => setOpen(true)}>
        {url && <img src={url} alt="" />}
        <span className="studio-picture-label"><ImagePlus aria-hidden />{!card.avatarAssetId && <span>{label}</span>}</span>
      </Button>
      <CardPictureSheet card={card} open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

/** Picture, name and the short line: what everyone sees of a card first. Written like the head of a page. */
export function Hero({ card }: { card: CharacterCard }) {
  const { t } = useUiLanguage();
  const name = useCardText(card, "name");
  const line = useCardText(card, "tagline");
  const example = exampleFor(card);
  const wide = widthOf(name.value);
  const oneLine = (e: React.KeyboardEvent) => void (e.key === "Enter" && !e.nativeEvent.isComposing && e.preventDefault());
  const number = useStore((s) => s.cards.filter((other) => other.createdAt <= card.createdAt && other.id <= card.id).length);
  return (
    <div className="studio-hero">
      <p className="studio-file only-1999" aria-hidden>
        <span>PERSONNEL</span><span>No. {String(number).padStart(3, "0")}</span>
      </p>
      <p className="studio-stamp only-1999" aria-hidden>
        {isUnfinished(card) ? <>草稿<span>DRAFT</span></> : <>在册<span>ON FILE</span></>}
      </p>
      <Picture card={card} />
      <div className="studio-hero-text">
        <TextArea {...name} onChange={(text) => name.onChange(text.replace(/\s*\n\s*/g, " "))} className="studio-name" data-long={wide > 16 ? "very" : wide > 8 ? "" : undefined}
          rows={1} maxRows={4} aria-label={t("名字", "Name")} placeholder={example.name} maxLength={80} onKeyDown={oneLine} />
        <TextArea {...line} className="studio-line" rows={1} maxRows={5} aria-label={t("一句话介绍", "One line about the card")} placeholder={example.tagline}
          onKeyDown={oneLine} />
        {!line.value && <p className="field-help">{t("一句话介绍。挑卡的人先看到它。", "One line about the card. People see it first when they pick one.")}</p>}
      </div>
    </div>
  );
}
