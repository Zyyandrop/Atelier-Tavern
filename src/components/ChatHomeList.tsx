import { groupCardsBySeries, groupChatSessions } from "../engine/chat-session-groups";
import { useUiLanguage } from "./UiLanguage";
import React, { useMemo, useRef, useState } from "react";
import {
  ArrowRightLeft,
  Compass,
  ChevronDown,
  Globe2,
  Layers,
  Lock,
  Menu,
  MessageSquarePlus,
  PenTool,
  Plus,
  Search,
  Settings,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import type { CharacterCard, ChatSession } from "../types/models";
import { useAssetUrl } from "../hooks/useAssetUrl";
import { stripHiddenForPreview } from "../engine/regex-pipeline";
import { isSealedCard } from "../engine/card-crypto";

function SeriesRow({ name, subtitle, onOpen, children, expanded }: {
  name: string;
  subtitle: string;
  onOpen: () => void;
  children: React.ReactNode;
  expanded?: boolean;
}) {
  const { t } = useUiLanguage();
  return (
    <section data-series-row="true" className="rounded-2xl border px-3" style={{ borderColor: "var(--border)" }}>
      <button type="button" className="flex w-full items-center gap-3 py-3 text-left" onClick={onOpen}>
        <Layers className="h-5 w-5 shrink-0" style={{ color: "var(--accent)" }} />
        <span className="min-w-0 flex-1">
          <span className="block truncate t-card-title">{name}</span>
          <span className="block truncate t-note" style={{ color: "var(--muted)" }}>{subtitle}</span>
        </span>
        <span className="shrink-0 t-note" style={{ color: "var(--accent)" }}>{t("打开系列", "Open series")}</span>
      </button>
      <details className="border-t py-2" style={{ borderColor: "var(--border)" }} open={expanded ? true : undefined}>
        <summary className="cursor-pointer t-body" style={{ color: "var(--muted)" }}>
          {t("展开选择", "Choose another")}
        </summary>
        <div className="space-y-2 pt-2">{children}</div>
      </details>
    </section>
  );
}

export function ChatEmptyState({ searching = false, onGoDiscover, onOpenFbMigrate, onImport, onGoStudio }: {
  searching?: boolean;
  onGoDiscover?: () => void;
  onOpenFbMigrate?: () => void;
  onImport: () => void;
  onGoStudio?: () => void;
}) {
  const { t } = useUiLanguage();
  const entries = [
    { id: "discover", icon: Compass, label: t("去 Furry 广场", "Browse Furry Discover"),
      description: t("挑一张别人写好的卡", "Pick a character card"), go: onGoDiscover },
    { id: "migrate", icon: ArrowRightLeft, label: t("迁移 FurryBar 卡", "Migrate from FurryBar"),
      description: t("把已有设定带过来", "Bring your existing characters"), go: onOpenFbMigrate },
    { id: "import", icon: Upload, label: t("导入本地卡", "Import a local card"),
      description: t("选择 PNG、JSON 或 .charx", "Choose PNG, JSON or .charx"), go: onImport },
    { id: "write", icon: PenTool, label: t("写一个新角色", "Write a new character"),
      description: t("在创作站从零开始", "Start from scratch in the studio"), go: onGoStudio },
  ];

  return (
    <section className="mx-auto w-full max-w-[520px] px-4 pt-[clamp(2rem,9vh,6rem)] pb-8">
      <div className="space-y-3 text-center">
        <h1 className="t-display">
          {searching ? t("没有找到匹配的对话", "No matching chats") : t("还没有开始的故事", "A story yet to begin")}
        </h1>
        <p className="text-[15px] leading-relaxed text-[var(--text-2)]">
          {t("从广场挑一张卡，从 FurryBar 迁移过来，导入本地卡，或者从零写一个新角色。",
            "Pick a card from Discover, bring one from FurryBar, import a local card, or write your own character.")}
        </p>
      </div>
      <hr className="mx-auto my-6 w-16 border-[var(--border-strong)]" />
      <div className="grid gap-1 sm:grid-cols-2 sm:gap-3">
        {entries.map(({ id, icon: Icon, label, description, go }) => (
          <button
            key={id}
            type="button"
            onClick={go}
            className="flex min-h-12 min-w-0 items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-[var(--surface-2)] sm:border sm:border-[var(--border)] sm:bg-[var(--surface)] cursor-pointer"
            style={{ color: id === "discover" ? "var(--accent)" : "var(--text)" }}
          >
            <Icon className="size-5 shrink-0" />
            <span className="min-w-0">
              <span className="block text-[15px] leading-snug">{label}</span>
              <span className="block t-note text-[var(--muted)]">{description}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

interface ChatHomeListProps {
  cards: CharacterCard[];
  sessions: ChatSession[];
  activeSessionId: string | null;
  onOpenSession: (sessionId: string) => void;
  onStartNewSession: (cardId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onOpenGroupModal: () => void;
  onOpenFbMigrate: () => void;
  onGoDiscover: () => void;
  onGoStudio: () => void;
  onOpenSettings: () => void;
  onOpenMobileSidebar: () => void;
  onImportFiles: (files: FileList) => void;
}

function formatRelativeTimeZh(ts: number): string {
  if (!ts) return "";
  const now = new Date();
  const d = new Date(ts);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400_000;
  const startOfWeek = startOfToday - 6 * 86400_000;

  if (ts >= startOfToday) {
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  if (ts >= startOfYesterday) return "昨天";
  if (ts >= startOfWeek) {
    const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
    return weekdays[d.getDay()];
  }
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

const CircleAvatar: React.FC<{
  assetId?: string;
  name: string;
  isGroup?: boolean;
  isWorld?: boolean;
}> = ({ assetId, name, isGroup, isWorld }) => {
  const url = useAssetUrl(assetId);
  if (isGroup) {
    return (
      <div
        className="w-12 h-12 rounded-full flex items-center justify-center shrink-0 border"
        style={{
          background: "var(--accent-soft)",
          borderColor: "var(--accent-border)",
          color: "var(--accent)",
        }}
      >
        <Users className="w-5 h-5" />
      </div>
    );
  }
  if (url) {
    return (
      <img
        src={url}
        alt={name}
        className="w-12 h-12 rounded-full object-cover shrink-0 border"
        style={{ borderColor: "var(--border-strong)" }}
      />
    );
  }
  return (
    <div
      className="w-12 h-12 rounded-full flex items-center justify-center text-base font-bold shrink-0 border"
      style={{
        background: "var(--accent-soft)",
        borderColor: "var(--accent-border)",
        color: "var(--accent)",
      }}
    >
      {isWorld ? <Globe2 className="w-5 h-5" /> : (name || "?").slice(0, 1)}
    </div>
  );
};

export const ChatHomeList: React.FC<ChatHomeListProps> = ({
  cards,
  sessions,
  activeSessionId,
  onOpenSession,
  onStartNewSession,
  onDeleteSession,
  onOpenGroupModal,
  onOpenFbMigrate,
  onGoDiscover,
  onGoStudio,
  onOpenSettings,
  onOpenMobileSidebar,
  onImportFiles,
}) => {
  const { t } = useUiLanguage();
  const [homeTab, setHomeTab] = useState<"chats" | "cards">("chats");
  const [search, setSearch] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cardMap = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const filteredSessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = sessions.slice().sort((a, b) => b.updatedAt - a.updatedAt);
    if (!q) return list;
    return list.filter((s) => {
      const c = cardMap.get(s.cardId);
      return (
        s.title.toLowerCase().includes(q) ||
        (s.lastMessagePreview || "").toLowerCase().includes(q) ||
        (c?.name || "").toLowerCase().includes(q) ||
        (c?.seriesName || "").toLowerCase().includes(q)
      );
    });
  }, [sessions, search, cardMap]);

  const groups = groupChatSessions(filteredSessions, cardMap);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = cards.slice().sort((a, b) => b.updatedAt - a.updatedAt);
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.seriesName || "").toLowerCase().includes(q) ||
        (c.species || "").toLowerCase().includes(q) ||
        (c.tagline || "").toLowerCase().includes(q)
    );
  }, [cards, search]);

  const latestSessionByCard = new Map<string, ChatSession>();
  const latestSessionBySeries = new Map<string, ChatSession>();
  for (const session of sessions) {
    if (session.isGroup) continue;
    const recent = latestSessionByCard.get(session.cardId);
    if (!recent || session.updatedAt > recent.updatedAt) latestSessionByCard.set(session.cardId, session);
    const series = cardMap.get(session.cardId)?.seriesName?.toLowerCase();
    if (!series) continue;
    const lastInSeries = latestSessionBySeries.get(series);
    if (!lastInSeries || session.updatedAt > lastInSeries.updatedAt) latestSessionBySeries.set(series, session);
  }
  const matchingCardGroups = groupCardsBySeries(filteredCards);
  const seriesWithMatches = new Set(groups.filter(([key]) => key.startsWith("series:")).map(([key]) => key));
  const otherSeriesCards = matchingCardGroups.filter(([first]) =>
    first.seriesName && !seriesWithMatches.has(`series:${first.seriesName.toLowerCase()}`));

  function openSeries(first: CharacterCard) {
    const latest = latestSessionBySeries.get(first.seriesName?.toLowerCase() ?? "");
    if (latest) onOpenSession(latest.id);
    else onStartNewSession(first.id);
  }

  function seriesCardButton(character: CharacterCard) {
    return (
      <button key={character.id} type="button" className="atelier-btn w-full justify-start px-2 py-1.5 t-body"
        onClick={() => {
          const chat = latestSessionByCard.get(character.id);
          if (chat) onOpenSession(chat.id);
          else onStartNewSession(character.id);
        }}>
        <CircleAvatar assetId={character.avatarAssetId} name={character.name} />
        <span className="truncate">{character.name}</span>
      </button>
    );
  }

  function seriesCardGroup(entries: CharacterCard[]) {
    const first = entries[0];
    const name = first.seriesName;
    if (!name) return null;
    const active = latestSessionBySeries.get(name.toLowerCase());
    const activeName = active ? cardMap.get(active.cardId)?.name ?? active.title : "";
    return (
      <SeriesRow key={`series:${name}`} name={name}
        subtitle={activeName ? t(`最近玩：${activeName}`, `Last played: ${activeName}`)
          : t(`${entries.length} 张角色卡`, `${entries.length} cards`)}
        onOpen={() => openSeries(first)} expanded={Boolean(search.trim())}>
        {entries.map(seriesCardButton)}
      </SeriesRow>
    );
  }

  return (
    <div
      data-chat-home-list="true"
      className="flex-1 min-w-0 h-full flex flex-col relative overflow-hidden anim-tab-in"
      style={{ background: "var(--bg)" }}
    >
      <header className="glass-bar border-b px-3 sm:px-6 py-2 shrink-0 z-10 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <div className="flex items-center gap-2 sm:gap-4 min-w-0">
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              className="lg:hidden grid size-10 -ml-1 place-items-center rounded-lg hover:bg-[var(--surface-2)] cursor-pointer shrink-0"
              style={{ color: "var(--text-2)" }}
              title={t("打开侧边菜单", "Open sidebar")}
            >
              <Menu className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setHomeTab("chats")}
              aria-pressed={homeTab === "chats"}
              className={`shell-tab min-h-10 cursor-pointer ${homeTab === "chats" ? "t-card-title" : "t-body"}`}
            >
              {t("AI 聊天", "AI chats")}
            </button>

            <button
              type="button"
              onClick={() => setHomeTab("cards")}
              aria-pressed={homeTab === "cards"}
              className={`shell-tab min-h-10 cursor-pointer ${homeTab === "cards" ? "t-card-title" : "t-body"}`}
            >
              {t("本地卡库", "Local library")}{cards.length > 0 ? ` (${cards.length})` : ""}
            </button>
          </div>

          {/* Right Quick Actions */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onOpenFbMigrate}
              className="grid size-10 place-items-center rounded-lg hover:bg-[var(--surface-2)] cursor-pointer anim-press"
              style={{ color: "var(--accent)" }}
              title={t("FB → TA 快速迁移角色卡", "Migrate a FurryBar card")}
            >
              <ArrowRightLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenGroupModal}
              className="grid size-10 place-items-center rounded-lg hover:bg-[var(--surface-2)] cursor-pointer anim-press"
              style={{ color: "var(--text-2)" }}
              title={t("发起多角色群聊", "Start a group chat")}
            >
              <Users className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="grid size-10 place-items-center rounded-lg hover:bg-[var(--surface-2)] cursor-pointer anim-press"
              style={{ color: "var(--text-2)" }}
              title={t("API 与全局设置", "API and settings")}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Input when there are multiple items */}
        {(sessions.length > 2 || cards.length > 2) && (
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: "var(--muted)" }}
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                homeTab === "chats"
                  ? t("搜索对话标题或最近剧情…", "Search chats\u2026")
                  : t("搜索本地角色卡名称、种族或简介…", "Search local characters\u2026")
              }
              className="atelier-input w-full pl-8 pr-3 py-1.5 t-body"
            />
          </div>
        )}
      </header>

      {/* Main Scrollable List */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-3 pb-6">
        <div className="max-w-[760px] mx-auto space-y-2.5">
          {homeTab === "chats" ? (
            filteredSessions.length === 0 && otherSeriesCards.length === 0 ? (
              <ChatEmptyState
                searching={Boolean(search.trim())}
                onGoDiscover={onGoDiscover}
                onOpenFbMigrate={onOpenFbMigrate}
                onImport={() => fileInputRef.current?.click()}
                onGoStudio={onGoStudio}
              />
            ) : (
              /* FurryBar-Style Conversation Row Cards */
              <>
              {groups.map(([key, entries]) => {
                const rows = entries.map((sess) => {
                const card = cardMap.get(sess.cardId);
                const isActive = sess.id === activeSessionId;
                const cleanPreview =
                  stripHiddenForPreview(sess.lastMessagePreview || "") ||
                  card?.tagline ||
                  t("点击继续剧情…", "Resume chat…");
                const isConfirmDel = confirmDeleteId === sess.id;

                return (
                  <div
                    key={sess.id}
                    data-chat-list-item="true"
                    aria-current={isActive ? "true" : undefined}
                    onClick={() => {
                      if (isConfirmDel) return;
                      onOpenSession(sess.id);
                    }}
                    className="session-row group relative flex items-center gap-3 px-3.5 py-3 cursor-pointer transition-colors"
                  >
                    {entries.length === 1 && !key.startsWith("series:") && <CircleAvatar
                      assetId={card?.avatarAssetId}
                      name={sess.title || card?.name || "AI"}
                      isGroup={sess.isGroup}
                      isWorld={card?.cardKind === "world"}
                    />}

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="t-meta shrink-0 text-[var(--muted)]"
                          >
                            {sess.isGroup ? t("群聊", "Group chat") : "AI"}
                          </span>
                          <span className="t-session-title truncate">
                            {sess.title}
                          </span>
                          {key.startsWith("series:") && card && sess.title !== card.name && (
                            <span className="truncate t-meta">{card.name}</span>
                          )}
                          {sess.branchLabel && <span className="t-meta truncate">{sess.branchLabel}</span>}
                        </div>
                        <span
                          className="t-meta-detail tabular-nums shrink-0"
                          style={{ color: "var(--muted)" }}
                        >
                          {formatRelativeTimeZh(sess.updatedAt)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <p
                          className="t-note truncate flex-1"
                          style={{ color: "var(--muted)" }}
                        >
                          {cleanPreview}
                        </p>
                        {(sess.checkpoints?.length || 0) > 0 && (
                          <span
                            className="t-meta px-1.5 py-0.5 rounded-full shrink-0"
                            style={{
                              background: "var(--surface-2)",
                              color: "var(--text-2)",
                            }}
                          >
                            {sess.checkpoints?.length} 存档
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Discrete Delete Action */}
                    <div
                      className="shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isConfirmDel ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDeleteSession(sess.id);
                            }}
                            className="px-2 py-1 rounded-lg t-body font-semibold cursor-pointer"
                            style={{ background: "var(--danger)", color: "#fff" }}
                          >
                            删
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-1 rounded-lg t-body cursor-pointer"
                            style={{ background: "var(--surface-2)", color: "var(--text-2)" }}
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(sess.id)}
                          className="danger-hover grid size-10 place-items-center rounded-lg lg:opacity-60 lg:group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer transition-opacity"
                          style={{ color: "var(--muted)" }}
                          title={t("删除该对话", "Delete chat")}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
                });
                const latest = entries[0];
                const card = cardMap.get(latest.cardId);
                if (key.startsWith("series:") && card?.seriesName) {
                  const active = latestSessionBySeries.get(card.seriesName.toLowerCase()) ?? latest;
                  const activeCardName = cardMap.get(active.cardId)?.name ?? active.title;
                  return (
                    <SeriesRow key={key} name={card.seriesName}
                      subtitle={t(`最近玩：${activeCardName}`, `Last played: ${activeCardName}`)}
                      onOpen={() => onOpenSession(active.id)} expanded={Boolean(search.trim())}>
                      {rows}
                      {filteredCards.filter((member) => member.seriesName === card.seriesName &&
                        !entries.some((entry) => entry.cardId === member.id)).map(seriesCardButton)}
                    </SeriesRow>
                  );
                }
                if (entries.length === 1) return rows;
                const name = card?.name || latest.title;
                return (
                  <details key={key} data-chat-card-group="true" open={search.trim() ? true : undefined}
                    className="group/card rounded-2xl border px-3" style={{ borderColor: "var(--border)" }}>
                    <summary className="flex items-center gap-3 py-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                      <CircleAvatar assetId={card?.avatarAssetId} name={name} isWorld={card?.cardKind === "world"} />
                      <div className="flex-1 min-w-0">
                        <p className="truncate t-card-title">{name}</p>
                        <p className="t-note" style={{ color: "var(--muted)" }}>
                          {t(`${entries.length} 个对话`, `${entries.length} chats`)}
                        </p>
                      </div>
                      <ChevronDown className="h-4 w-4 group-open/card:rotate-180" />
                    </summary>
                    <div className="pb-3 space-y-2">{rows}</div>
                  </details>
                );
              })}
              {otherSeriesCards.map(seriesCardGroup)}
              </>
            )
          ) : (
            /* Local Cards Tab (1-Tap Start New Chat) */
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1">
                <span className="t-note" style={{ color: "var(--muted)" }}>
                  {t("点击任意角色卡即可新开一局 AI 聊天", "Choose a character to start a new chat.")}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="atelier-btn px-2.5 py-1 t-body"
                  >
                    <Upload className="w-3 h-3" /> 导入卡
                  </button>
                  <button
                    type="button"
                    onClick={onGoStudio}
                    className="atelier-btn atelier-btn-primary px-2.5 py-1 t-body"
                  >
                    <Plus className="w-3 h-3" /> 新建卡
                  </button>
                </div>
              </div>

              {filteredCards.length === 0 ? (
                <div
                  className="py-10 px-4 text-center rounded-2xl border t-note space-y-2"
                  style={{ background: "var(--surface)", borderColor: "var(--border)", color: "var(--muted)" }}
                >
                  <div>{t("本地卡库还是空的，去 Furry 广场挑卡或从 FB 快速迁移吧！", "Your card library is empty. Find a character in Discover or import a card.")}</div>
                </div>
              ) : (
                matchingCardGroups.map((entries, idx) => {
                  const first = entries[0];
                  if (first.seriesName) return seriesCardGroup(entries);
                  const c = first;
                  return (
                  <div
                    key={c.id}
                    onClick={() => onStartNewSession(c.id)}
                    className="flex items-center gap-3 px-3.5 py-3 rounded-2xl border cursor-pointer anim-card-enter"
                    style={{
                      background: "var(--surface)",
                      borderColor: "var(--border)",
                      animationDelay: `${Math.min(idx * 20, 200)}ms`,
                    }}
                  >
                    <CircleAvatar
                      assetId={c.avatarAssetId}
                      name={c.name}
                      isWorld={c.cardKind === "world"}
                    />
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="t-card-title truncate">{c.name}</span>
                        {isSealedCard(c) && (
                          <span
                            className="inline-flex items-center gap-0.5 t-meta px-1.5 py-0.5 rounded-full shrink-0"
                            style={{
                              background: "var(--accent-soft)",
                              color: "var(--accent)",
                              border: "1px solid var(--accent-border)",
                            }}
                          >
                            <Lock className="w-2.5 h-2.5" /> 保护卡
                          </span>
                        )}
                        {c.species && (
                          <span
                            className="t-meta px-1.5 py-0.5 rounded-full shrink-0"
                            style={{ background: "var(--surface-2)", color: "var(--text-2)" }}
                          >
                            {c.species}
                          </span>
                        )}
                      </div>
                      <p className="t-note truncate" style={{ color: "var(--muted)" }}>
                        {c.tagline ||
                          (isSealedCard(c)
                            ? "🔒 Lv.1 作者保护卡（点击直接开启对话）"
                            : c.description) ||
                          "点击开启新对话…"}
                      </p>
                    </div>
                    <span
                      className="atelier-btn px-2.5 py-1 t-body shrink-0"
                      style={{ borderColor: "var(--accent-border)", color: "var(--accent)" }}
                    >
                      <MessageSquarePlus className="w-3 h-3" /> {t("开聊", "Chat")}
                    </span>
                  </div>
                  );
                })
              )}
            </>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".png,.json,.charx"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            onImportFiles(e.target.files);
            e.target.value = "";
          }
        }}
      />
    </div>
  );
};
