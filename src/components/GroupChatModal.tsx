import React, { useState } from "react";
import { Check, Globe2, Sparkles, Users, X } from "lucide-react";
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
      className="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-semibold shrink-0"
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-xs anim-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[620px] max-h-[86vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden anim-modal-pop"
        style={{ background: "var(--surface)", borderColor: "var(--border)" }}
      >
        <div
          className="px-5 py-4 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4" style={{ color: "var(--accent)" }} />
            <div>
              <h2 className="text-sm font-semibold">发起微信式 Furry 情景群聊</h2>
              <p className="text-[11px]" style={{ color: "var(--muted)" }}>
                纯本地运行 · 无需服务器 · 可自由勾选多位兽人角色与 1～N 个大世界底座同群互动
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer"
            style={{ color: "var(--text-2)" }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <label className="block space-y-1">
            <span className="text-xs font-medium" style={{ color: "var(--text-2)" }}>
              群聊房间名称（留空自动生成）
            </span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：雾港雨夜调查组 / 大理寺跨界联动群"
              className="atelier-input w-full px-3 py-2 text-xs"
            />
          </label>

          {/* Grand World Cards */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <Globe2 className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                <span>选择大世界底座 / 旁白 GM（可多选，合并全部世界书）</span>
              </span>
              <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                已选 {selectedWorlds.length}
              </span>
            </div>
            {worldCards.length === 0 ? (
              <div
                className="p-3 rounded-xl border text-xs"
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
                        <div className="text-xs font-semibold truncate">{w.name}</div>
                        <div className="text-[10.5px] truncate" style={{ color: "var(--muted)" }}>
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
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                <span>拉入群聊的 Furry 角色成员</span>
              </span>
              <span className="text-[11px]" style={{ color: "var(--muted)" }}>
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
                      <div className="text-xs font-semibold truncate">{c.name}</div>
                      <div className="text-[10.5px] truncate" style={{ color: "var(--muted)" }}>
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
          className="px-5 py-3.5 border-t flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: "var(--border)" }}
        >
          <span className="text-[11px]" style={{ color: "var(--muted)" }}>
            至少选择 2 个成员（如 2 位角色，或 1 位角色 + 1 个大世界）
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="atelier-btn px-3.5 py-2 text-xs">
              取消
            </button>
            <button
              type="button"
              disabled={!canCreate}
              onClick={handleCreate}
              className="atelier-btn atelier-btn-primary px-4 py-2 text-xs"
            >
              建群开聊 ({selectedMembers.length + selectedWorlds.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
