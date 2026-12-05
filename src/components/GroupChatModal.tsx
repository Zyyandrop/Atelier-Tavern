import { useUiLanguage } from "./UiLanguage";
import React, { useState } from "react";
import { Check, Globe2, Users, X } from "lucide-react";
import type { CharacterCard } from "../types/models";
import { useAssetUrl } from "../hooks/useAssetUrl";

interface GroupChatModalProps {
  open: boolean;
  cards: CharacterCard[];
  onClose: () => void;
  onCreateGroup: (options: {
    title: string;
    memberCardIds: string[];
    worldCardIds: string[];
  }) => void;
}

const MiniAvatar: React.FC<{ assetId?: string; name: string }> = ({ assetId, name }) => {
  const url = useAssetUrl(assetId);
  return url ? (
    <img
      src={url}
      alt={name}
      className="w-9 h-9 rounded-xl object-cover shrink-0 border"
      style={{ borderColor: "var(--border)" }}
    />
  ) : (
    <div
      className="w-9 h-9 rounded-xl flex items-center justify-center t-note font-semibold shrink-0"
      style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
    >
      {name.slice(0, 1)}
    </div>
  );
};

export const GroupChatModal: React.FC<GroupChatModalProps> = ({
  open,
  cards,
  onClose,
  onCreateGroup,
}) => {
  const { t } = useUiLanguage();
  const [title, setTitle] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [selectedWorlds, setSelectedWorlds] = useState<string[]>([]);

  if (!open) return null;

  const worldCards = cards.filter((c) => c.cardKind === "world");
  const charCards = cards.filter((c) => c.cardKind !== "world");

  const toggleId = (list: string[], setList: (v: string[]) => void, id: string) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const canCreate = selectedMembers.length + selectedWorlds.length >= 2;

  const handleCreate = () => {
    if (!canCreate) return;
    const pickedNames = [...selectedMembers, ...selectedWorlds]
      .map((id) => cards.find((c) => c.id === id)?.name)
      .filter(Boolean)
      .slice(0, 3)
      .join(" · ");
    onCreateGroup({
      title: title.trim() || `群聊：${pickedNames}`,
      memberCardIds: selectedMembers,
      worldCardIds: selectedWorlds,
    });
    setTitle("");
    setSelectedMembers([]);
    setSelectedWorlds([]);
    onClose();
  };

  return (
    <div
      className="modal-overlay fixed inset-0 z-50 flex items-center justify-center p-4 anim-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="modal-surface editor-form w-full max-w-[620px] max-h-[86vh] flex flex-col border overflow-hidden anim-modal-pop"
        style={{ background: "var(--surface)", borderColor: "var(--border)" }}
      >
        <div
          className="px-5 py-4 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4" style={{ color: "var(--accent)" }} />
            <div>
              <h2 className="t-title">{t("创建群聊", "Create group chat")}</h2>
              <p className="t-note" style={{ color: "var(--muted)" }}>
                {t("选择角色和世界卡，群聊保存在本机。", "Choose characters and world cards. The chat is stored on this device.")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="modal-close" aria-label={t("关闭", "Close")}
            style={{ color: "var(--text-2)" }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <label className="block space-y-1">
            <span className="t-note font-medium" style={{ color: "var(--text-2)" }}>
              {t("群聊名称（选填）", "Group name (optional)")}
            </span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("例如：雾港调查组", "Example: Fog Harbor Mystery")}
              className="atelier-input w-full px-3 py-2 t-body"
            />
          </label>

          {/* Grand World Cards */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="t-note font-semibold flex items-center gap-1.5">
                <Globe2 className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                <span>选择大世界底座 / 旁白 GM（可多选，合并全部世界书）</span>
              </span>
              <span className="t-note" style={{ color: "var(--muted)" }}>
                已选 {selectedWorlds.length}
              </span>
            </div>
            {worldCards.length === 0 ? (
              <div
                className="p-3 rounded-xl border t-note"
                style={{
                  background: "var(--surface-2)",
                  borderColor: "var(--border)",
                  color: "var(--muted)",
                }}
              >
                暂无大世界卡（可在「创作站」将任意角色卡类型切换为「大世界卡」）
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {worldCards.map((w) => {
                  const checked = selectedWorlds.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => toggleId(selectedWorlds, setSelectedWorlds, w.id)}
                      className="p-2.5 rounded-xl border text-left flex items-center gap-2.5 cursor-pointer transition-colors"
                      style={{
                        background: checked ? "var(--accent-soft)" : "var(--surface-2)",
                        borderColor: checked ? "var(--accent-border)" : "var(--border)",
                      }}
                    >
                      <MiniAvatar assetId={w.avatarAssetId} name={w.name} />
                      <div className="flex-1 min-w-0">
                        <div className="t-note font-semibold truncate">{w.name}</div>
                        <div className="t-meta truncate" style={{ color: "var(--muted)" }}>
                          大世界规则底座
                        </div>
                      </div>
                      <div
                        className="w-5 h-5 rounded-full flex items-center justify-center border shrink-0"
                        style={{
                          background: checked ? "var(--accent)" : "transparent",
                          borderColor: checked ? "transparent" : "var(--border-strong)",
                          color: "#fff",
                        }}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Character Cards */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="t-note font-semibold flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                <span>拉入群聊的 Furry 角色成员</span>
              </span>
              <span className="t-note" style={{ color: "var(--muted)" }}>
                已选 {selectedMembers.length}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {charCards.map((c) => {
                const checked = selectedMembers.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleId(selectedMembers, setSelectedMembers, c.id)}
                    className="p-2.5 rounded-xl border text-left flex items-center gap-2.5 cursor-pointer transition-colors"
                    style={{
                      background: checked ? "var(--accent-soft)" : "var(--surface-2)",
                      borderColor: checked ? "var(--accent-border)" : "var(--border)",
                    }}
                  >
                    <MiniAvatar assetId={c.avatarAssetId} name={c.name} />
                    <div className="flex-1 min-w-0">
                      <div className="t-note font-semibold truncate">{c.name}</div>
                      <div className="t-meta truncate" style={{ color: "var(--muted)" }}>
                        {c.species || "Furry 角色"} · {c.tagline || c.description.slice(0, 36)}
                      </div>
                    </div>
                    <div
                      className="w-5 h-5 rounded-full flex items-center justify-center border shrink-0"
                      style={{
                        background: checked ? "var(--accent)" : "transparent",
                        borderColor: checked ? "transparent" : "var(--border-strong)",
                        color: "#fff",
                      }}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div
          className="px-5 py-3.5 border-t flex flex-col items-start justify-between gap-2 shrink-0 sm:flex-row sm:items-center"
          style={{ borderColor: "var(--border)" }}
        >
          <span className="t-note" style={{ color: "var(--muted)" }}>
            {t("至少选两张角色卡或世界卡。", "Choose at least two character or world cards.")}
          </span>
          <div className="flex shrink-0 items-center gap-2 self-end whitespace-nowrap">
            <button type="button" onClick={onClose} className="atelier-btn px-3.5 py-2 t-body">
              {t("取消", "Cancel")}
            </button>
            <button
              type="button"
              disabled={!canCreate}
              onClick={handleCreate}
              className="atelier-btn atelier-btn-primary px-4 py-2 t-body"
            >
              {t("创建群聊", "Create group")} ({selectedMembers.length + selectedWorlds.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
