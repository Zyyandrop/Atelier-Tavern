import { useUiLanguage } from "./UiLanguage";
import { useState } from "react";
import type { ChatAppearance } from "../types/models";
import { ChatDialog } from "./ChatDialog";

const supportedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);

export function ChatBackgroundDialog({ appearance, save, onClose, onPreview }: {
  appearance?: ChatAppearance;
  save: (change: Partial<Omit<ChatAppearance, "sessionId">>) => Promise<void>;
  onClose: () => void;
  onPreview: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { t } = useUiLanguage();
  async function update(change: Partial<Omit<ChatAppearance, "sessionId">>) {
    setError("");
    try {
      await save(change);
    } catch {
      setError(t("无法保存聊天背景设置", "Could not save chat background settings"));
    }
  }
  async function chooseImage(file: File) {
    setError("");
    if (!supportedTypes.has(file.type) || file.size > 12 * 1024 * 1024) {
      setError(t("请选择 12 MB 以内的 JPG、PNG、WebP、GIF 或 AVIF 图片", "Choose a JPG, PNG, WebP, GIF or AVIF image up to 12 MB."));
      return;
    }
    const url = URL.createObjectURL(file);
    setBusy(true);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      await update({ image: file, enabled: true });
    } catch {
      setError(t("无法读取这张图片", "Could not read the image."));
    } finally {
      URL.revokeObjectURL(url);
      setBusy(false);
    }
  }

  return (
    <ChatDialog title={t("聊天背景", "Chat background")} onClose={onClose}>
      <div className="space-y-3 text-xs">
        <p>{t("这些设置只用于当前聊天。", "These settings apply to this chat.")}</p>
        <div className="flex flex-wrap gap-2">
          <label className="atelier-btn cursor-pointer px-3 py-2">
            {busy ? t("正在读取图片…", "Reading image\u2026") : t("选择本地图片", "Choose image")}
            <input
              type="file"
              className="sr-only"
              accept={[...supportedTypes].join(",")}
              disabled={busy}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void chooseImage(file);
              }}
            />
          </label>
          {appearance?.image && (
            <button type="button" className="atelier-btn px-3 py-2" disabled={busy}
              onClick={() => void update({ image: undefined })}>
              {t("恢复角色卡背景", "Use character background")}
            </button>
          )}
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={appearance?.enabled ?? true}
            onChange={(event) => void update({ enabled: event.currentTarget.checked })} />
          {t("在聊天中显示背景", "Show background in chat")}
        </label>
        <label className="flex items-center justify-between gap-3">
          {t("背景强度", "Background intensity")}
          <select className="atelier-input px-2 py-1" value={appearance?.opacity ?? 35}
            onChange={(event) => void update({ opacity: Number(event.currentTarget.value) })}>
            <option value={15}>{t("淡", "Light")}</option>
            <option value={35}>{t("适中", "Medium")}</option>
            <option value={60}>{t("清晰", "Strong")}</option>
            <option value={100}>{t("原图", "Original")}</option>
          </select>
        </label>
        <label className="flex items-center justify-between gap-3">
          {t("图片显示", "Image fit")}
          <select className="atelier-input px-2 py-1" value={appearance?.fit ?? "cover"}
            onChange={(event) => void update({ fit: event.currentTarget.value === "contain" ? "contain" : "cover" })}>
            <option value="cover">{t("填满屏幕", "Fill screen")}</option>
            <option value="contain">{t("显示完整图片", "Show entire image")}</option>
          </select>
        </label>
        {error && <p role="alert" style={{ color: "var(--danger)" }}>{error}</p>}
        <button type="button" className="atelier-btn atelier-btn-primary px-3 py-2" onClick={onPreview}>
          {t("暂时隐藏界面", "Hide interface temporarily")}
        </button>
      </div>
    </ChatDialog>
  );
}
