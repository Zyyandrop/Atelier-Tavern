import { useState } from "react";
import { CircleUserRound, Eye, ImagePlus, Paintbrush } from "lucide-react";
import { db } from "../../../db/database";
import type { useChatAppearance } from "../../../hooks/useChatAppearance";
import { useFeature } from "../../../modes/features";
import type { CharacterCard } from "../../../types/models";
import { PaintSheet } from "../../paint";
import { Button, FileButton, Field, Segmented, Sheet, Switch, useUiLanguage } from "../../../ui";

const TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);
const LIMIT = 12 * 1024 * 1024;

export type Appearance = ReturnType<typeof useChatAppearance>;

/** The picture behind the story, for this chat only. */
export function PictureSheet({ open, onClose, card, url, appearance, save, onView }: {
  open: boolean;
  onClose: () => void;
  card?: CharacterCard;
  /** What is shown now: the player's own picture or the card's */
  url?: string;
  appearance: Appearance["appearance"];
  save: Appearance["save"];
  /** Shows the picture alone */
  onView: () => void;
}) {
  const { t } = useUiLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [painting, setPainting] = useState(false);
  const paints = useFeature("picture.paint");
  const change = async (patch: Parameters<typeof save>[0]) => {
    setError("");
    try {
      await save(patch);
    } catch {
      setError(t("没能保存。设备的空间可能不够了。", "Could not save it. The device may be out of space."));
    }
  };
  const pick = async ([file]: File[]) => {
    if (!TYPES.has(file.type) || file.size > LIMIT) {
      return setError(t("请选 12 MB 以内的 JPG、PNG、WebP、GIF 或 AVIF。", "Choose a JPG, PNG, WebP, GIF or AVIF of up to 12 MB."));
    }
    setBusy(true);
    const test = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = test;
      await image.decode();
    } catch {
      return setError(t("读不出这张图片。", "This picture can't be read."));
    } finally {
      URL.revokeObjectURL(test);
      setBusy(false);
    }
    await change({ image: file, enabled: true });
  };
  const shown = appearance?.enabled ?? true;
  return (
    <Sheet open={open} onClose={onClose} title={t("这段对话的背景图", "Background of this chat")}>
      {url && (
        <button type="button" className="picture-view" onClick={onView} aria-label={t("看整张图", "View the picture")}>
          <img src={url} alt="" /><span className="picture-eye"><Eye aria-hidden />{t("看整张", "View")}</span>
        </button>
      )}
      <div className="picture-pick">
        <FileButton image icon={<ImagePlus />} busy={busy} onFiles={(files) => void pick(files)}>
          {url ? t("换一张", "Another picture") : t("选一张图片", "Choose a picture")}
        </FileButton>
        {card && paints && <Button icon={<Paintbrush />} onClick={() => setPainting(true)}>{t("让 AI 画", "Paint with AI")}</Button>}
        {card?.avatarAssetId && (
          <Button icon={<CircleUserRound />} onClick={async () => {
            const face = await db.assets.get(card.avatarAssetId!);
            if (face?.blob) await change({ image: face.blob, enabled: true });
          }}>{t("用角色图片", "The card's face")}</Button>
        )}
        {appearance?.image && (
          <Button onClick={() => void change({ image: undefined })}>{t("用回卡里的图", "Back to the card's picture")}</Button>
        )}
      </div>
      {card && painting && (
        <PaintSheet open onClose={() => setPainting(false)} card={card} kind="background" current={appearance?.image} onTake={(image) => change({ image, enabled: true })} />
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
      {url && (
        <div className="sheet-fields">
          <Switch label={t("显示在文字后面", "Show it behind the text")} checked={shown} onChange={(enabled) => void change({ enabled })} />
          {shown && (
            <>
              <Field label={t("浓淡", "Strength")}>
                <Segmented
                  label={t("浓淡", "Strength")} value={appearance?.opacity ?? 35}
                  options={[
                    { value: 15, label: t("淡", "Faint") }, { value: 35, label: t("适中", "Medium") },
                    { value: 60, label: t("清楚", "Clear") }, { value: 100, label: t("原图", "Full") },
                  ]}
                  onChange={(opacity) => void change({ opacity })}
                />
              </Field>
              <Field label={t("大小", "Fit")}>
                <Segmented
                  label={t("大小", "Fit")} value={appearance?.fit ?? "cover"}
                  options={[{ value: "cover", label: t("铺满", "Fill") }, { value: "contain", label: t("完整显示", "Whole picture") }]}
                  onChange={(fit) => void change({ fit })}
                />
              </Field>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
