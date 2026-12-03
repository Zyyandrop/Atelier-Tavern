import { groupChatSessions } from "../engine/chat-session-groups";
import React, { useRef, useState } from "react";
import {
  BookOpen,
  Compass,
  Download,
  FileJson,
  Globe2,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PenTool,
  Plus,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import type { CharacterCard, ChatSession, ThemeMode } from "../types/models";
import { useAssetUrl } from "../hooks/useAssetUrl";
import { isSealedCard } from "../engine/card-crypto";
import { APP_VERSION } from "../version";

export type MainSection = "chat" | "studio" | "discover";
export type SidebarTab = "sessions" | "cards";

interface SidebarProps {
  cards: CharacterCard[];
  sessions: ChatSession[];
  lorebookCounts: Record<string, number>;
  activeSection: MainSection;
  activeSessionId: string | null;
  theme: ThemeMode;
  onSelectSection: (section: MainSection) => void;
  onSelectSession: (sessionId: string) => void;
  onStartNewSession: (cardId: string) => void;
  onOpenGroupModal: () => void;
  onDeleteSession: (sessionId: string) => void;
  onDeleteCard: (cardId: string) => void;
  onImportFiles: (files: FileList | File[]) => void;
  onExportCardPng: (cardId: string) => void;
  onExportCardJson: (cardId: string) => void;
  onCreateBlankCard: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onCloseMobile?: () => void;
  onCollapseDesktop?: () => void;
}

const CardAvatar: React.FC<{
  assetId?: string;
  name: string;
  size?: "sm" | "md";
  isGroup?: boolean;
}> = ({ assetId, name, size = "md", isGroup }) => {
  const url = useAssetUrl(assetId);
  const dim = size === "sm" ? "w-9 h-9 rounded-xl" : "w-11 h-11 rounded-xl";
  if (isGroup) {
    return (
      <div
        className={`${dim} shrink-0 flex items-center justify-center border`}
        style={{
          background: "var(--accent-soft)",
          color: "var(--accent)",
          borderColor: "var(--accent-border)",
        }}
      >
        <Users className="w-4 h-4" />
      </div>
    );
  }
  return url ? (
    <img
      src={url}
      alt={name}
      className={`${dim} object-cover shrink-0 border`}
      style={{ borderColor: "var(--border)" }}
    />
  ) : (
    <div
      className={`${dim} shrink-0 flex items-center justify-center text-xs font-semibold border`}
      style={{
        background: "var(--accent-soft)",
        color: "var(--accent)",
        borderColor: "var(--accent-border)",
      }}
    >
      {(name || "?").slice(0, 1).toUpperCase()}
    </div>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({
  cards,
  sessions,
  lorebookCounts,
  activeSection,
  activeSessionId,
  theme,
  onSelectSection,
  onSelectSession,
  onStartNewSession,
  onOpenGroupModal,
  onDeleteSession,
  onDeleteCard,
  onImportFiles,
  onExportCardPng,
  onExportCardJson,
  onCreateBlankCard,
  onToggleTheme,
  onOpenSettings,
  onCloseMobile,
  onCollapseDesktop,
}) => {
  const [tab, setTab] = useState<SidebarTab>("sessions");
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cardMap = new Map(cards.map((c) => [c.id, c]));

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      onImportFiles(e.dataTransfer.files);
    }
  };

  return (
    <aside
      className="h-full flex flex-col border-r select-none"
      style={{
        background: "var(--surface)",
        borderColor: "var(--border)",
      }}
    >
      {/* Top brand bar */}
      <div
        className="px-4 py-3.5 flex items-center justify-between border-b shrink-0"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "var(--accent)", color: "#fff" }}
          >
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold tracking-tight truncate">
              Atelier Tavern
            </div>
            <div className="text-[11px] truncate" style={{ color: "var(--muted)" }}>
              Furry 本地长篇叙事酒馆
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleTheme}
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            style={{ color: "var(--text-2)" }}
            title={theme === "light" ? "切换深色主题" : "切换浅色主题"}
          >
            {theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            style={{ color: "var(--text-2)" }}
            title="全局设置与 API 节点"
          >
            <Settings className="w-4 h-4" />
          </button>
          {onCollapseDesktop && (
            <button
              type="button"
              onClick={onCollapseDesktop}
              className="hidden lg:inline-flex p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              style={{ color: "var(--text-2)" }}
              title="收起左侧栏"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Primary 3-mode nav pills */}
      <div className="px-3 pt-3 pb-2 shrink-0 space-y-2">
        <div
          className="grid grid-cols-3 p-1 rounded-xl gap-1"
          style={{ background: "var(--surface-2)" }}
        >
          {[
            { id: "chat" as const, label: "对话", icon: <MessageSquare className="w-3.5 h-3.5" /> },
            { id: "studio" as const, label: "创作站", icon: <PenTool className="w-3.5 h-3.5" /> },
            { id: "discover" as const, label: "工坊", icon: <Compass className="w-3.5 h-3.5" /> },
          ].map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => {
                onSelectSection(nav.id);
                onCloseMobile?.();
              }}
              className="flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer"
              style={{
                background: activeSection === nav.id ? "var(--surface)" : "transparent",
                color: activeSection === nav.id ? "var(--accent)" : "var(--text-2)",
                boxShadow: activeSection === nav.id ? "var(--shadow-sm)" : "none",
              }}
            >
              {nav.icon}
              <span>{nav.label}</span>
            </button>
          ))}
        </div>

        {/* Drag & drop import zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className="rounded-xl border border-dashed px-3 py-2 text-center cursor-pointer transition-colors"
          style={{
            borderColor: dragging ? "var(--accent)" : "var(--border-strong)",
            background: dragging ? "var(--accent-soft)" : "var(--surface-2)",
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".png,.json,.charx,image/png,application/json"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                onImportFiles(e.target.files);
                e.target.value = "";
              }
            }}
          />
          <div className="flex items-center justify-center gap-1.5 text-xs font-medium">
            <Upload className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
            <span>拖拽导入 PNG · JSON · .charx</span>
          </div>
        </div>

        {/* Sub-tabs: Sessions (+ WeChat Group Chat!) / Card Library */}
        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-3 text-xs font-medium">
            <button
              type="button"
              onClick={() => setTab("sessions")}
              className="pb-1 border-b-2 transition-colors cursor-pointer"
              style={{
                borderColor: tab === "sessions" ? "var(--accent)" : "transparent",
                color: tab === "sessions" ? "var(--text)" : "var(--muted)",
              }}
            >
              会话 ({sessions.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("cards")}
              className="pb-1 border-b-2 transition-colors cursor-pointer"
              style={{
                borderColor: tab === "cards" ? "var(--accent)" : "transparent",
                color: tab === "cards" ? "var(--text)" : "var(--muted)",
              }}
            >
              角色/大世界 ({cards.length})
            </button>
          </div>
          {tab === "sessions" ? (
            <button
              type="button"
              onClick={() => {
                onOpenGroupModal();
                onCloseMobile?.();
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg cursor-pointer"
              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
              title="勾选多位角色与大世界卡，发起本地多角色群聊"
            >
              <Users className="w-3 h-3" /> 拉群聊
            </button>
          ) : (
            <button
              type="button"
              onClick={onCreateBlankCard}
              className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-lg cursor-pointer"
              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
            >
              <Plus className="w-3 h-3" /> 新建卡
            </button>
          )}
        </div>
      </div>

      {/* Scrollable list */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-1">
        {tab === "sessions" ? (
          sessions.length === 0 ? (
            <div className="text-xs text-center py-8" style={{ color: "var(--muted)" }}>
              暂无会话，请从卡库、拉群或工坊开玩
            </div>
          ) : (
            groupChatSessions(sessions).map(([key, entries]) => {
              const rows = entries.map((sess) => {
              const card = cardMap.get(sess.cardId);
              const isActive = activeSection === "chat" && sess.id === activeSessionId;
              return (
                <div
                  key={sess.id}
                  onClick={() => {
                    onSelectSession(sess.id);
                    onSelectSection("chat");
                    onCloseMobile?.();
                  }}
                  className="group flex items-center gap-2.5 p-2 rounded-xl cursor-pointer transition-colors border"
                  style={{
                    background: isActive ? "var(--accent-soft)" : "transparent",
                    borderColor: isActive ? "var(--accent-border)" : "transparent",
                  }}
                >
                  {entries.length === 1 && <CardAvatar
                    assetId={card?.avatarAssetId}
                    name={card?.name || sess.title}
                    size="sm"
                    isGroup={sess.isGroup}
                  />}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium truncate">{sess.title}</span>
                      {sess.branchLabel && (
                        <span
                          className="text-[10px] px-1.5 py-0.2 rounded-full shrink-0"
                          style={{
                            background: "var(--surface-2)",
                            color: "var(--muted)",
                          }}
                        >
                          {sess.branchLabel}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] truncate mt-0.5" style={{ color: "var(--muted)" }}>
                      {sess.lastMessagePreview || card?.name || "点击继续剧情"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(sess.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md hover:bg-rose-500/10 cursor-pointer transition-opacity"
                    style={{ color: "var(--danger)" }}
                    title="删除会话"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
              });
              if (entries.length === 1) return rows;
              const latest = entries[0];
              const card = cardMap.get(latest.cardId);
              const name = card?.name || latest.title;
              return (
                <details key={key} className="rounded-xl border px-2" style={{ borderColor: "var(--border)" }}>
                  <summary className="cursor-pointer py-2 text-xs">
                    <span className="ml-1">{name} · {entries.length}</span>
                  </summary>
                  <div className="pb-1">{rows}</div>
                </details>
              );
            })
          )
        ) : (
          cards.map((card) => {
            const lbCount = lorebookCounts[card.id] || 0;
            const sealed = isSealedCard(card);
            return (
              <div
                key={card.id}
                className="p-2.5 rounded-xl border transition-colors"
                style={{
                  background: "var(--surface-2)",
                  borderColor: "var(--border)",
                }}
              >
                <div className="flex items-start gap-2.5">
                  <CardAvatar assetId={card.avatarAssetId} name={card.name} size="md" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold truncate">{card.name}</span>
                      {sealed && (
                        <span
                          className="inline-flex items-center gap-0.5 text-[9.5px] px-1.5 py-0.5 rounded-full shrink-0"
                          style={{
                            background: "var(--accent-soft)",
                            color: "var(--accent)",
                            border: "1px solid var(--accent-border)",
                          }}
                          title="Lv.1 作者保护卡（防看源码 · 仅游玩）"
                        >
                          <Lock className="w-2.5 h-2.5" /> 保护卡
                        </span>
                      )}
                      {card.cardKind === "world" && (
                        <span
                          className="inline-flex items-center gap-0.5 text-[9.5px] px-1.5 py-0.5 rounded-full shrink-0"
                          style={{ background: "var(--accent)", color: "#fff" }}
                        >
                          <Globe2 className="w-2.5 h-2.5" /> 大世界
                        </span>
                      )}
                    </div>
                    <div
                      className="text-[11px] line-clamp-2 mt-0.5 leading-snug"
                      style={{ color: "var(--text-2)" }}
                    >
                      {card.tagline ||
                        (sealed
                          ? "🔒 Lv.1 作者保护卡（核心设定与世界书已加密，仅限本地游玩）"
                          : card.description.slice(0, 80)) ||
                        "暂无简介"}
                    </div>
                    <div className="flex flex-wrap items-center gap-1 mt-1.5">
                      {lbCount > 0 && (
                        <span
                          className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-md"
                          style={{
                            background: "var(--accent-soft)",
                            color: "var(--accent)",
                          }}
                        >
                          <BookOpen className="w-2.5 h-2.5" /> {lbCount} 条世界书
                        </span>
                      )}
                      {(card.storylines?.length || 0) > 0 && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded-md"
                          style={{ background: "var(--surface)", color: "var(--text-2)" }}
                        >
                          {card.storylines.length} 故事线
                        </span>
                      )}
                      {card.englishLosslessCn && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded-md"
                          style={{
                            background: "rgba(16,185,129,0.12)",
                            color: "var(--success)",
                          }}
                        >
                          英卡中出
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div
                  className="flex items-center gap-1.5 mt-2.5 pt-2 border-t"
                  style={{ borderColor: "var(--border)" }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onStartNewSession(card.id);
                      onSelectSection("chat");
                      onCloseMobile?.();
                    }}
                    className="flex-1 atelier-btn atelier-btn-primary py-1 px-2 text-[11px]"
                  >
                    开新对话
                  </button>
                  {!sealed && (
                    <>
                      <button
                        type="button"
                        onClick={() => onExportCardPng(card.id)}
                        className="atelier-btn py-1 px-2 text-[11px]"
                        title="导出标准 PNG 原卡"
                      >
                        <ImageIcon className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onExportCardJson(card.id)}
                        className="atelier-btn py-1 px-2 text-[11px]"
                        title="导出 V3 JSON"
                      >
                        <FileJson className="w-3 h-3" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteCard(card.id)}
                    className="atelier-btn py-1 px-2 text-[11px]"
                    style={{ color: "var(--danger)" }}
                    title="删除角色卡"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer status */}
      <div
        className="px-3.5 py-2.5 border-t flex items-center justify-between text-[11px] shrink-0"
        style={{ borderColor: "var(--border)", color: "var(--muted)" }}
      >
        <span>v{APP_VERSION} · 本地 IndexedDB</span>
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1 hover:underline cursor-pointer"
          style={{ color: "var(--text-2)" }}
        >
          <Download className="w-3 h-3" /> 备份 / 节点
        </button>
      </div>
    </aside>
  );
};
