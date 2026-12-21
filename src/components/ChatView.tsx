import { useUiLanguage } from "./UiLanguage";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Bookmark,
  BookmarkPlus,
  Brain,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  BookOpen,
  Download,
  Eye,
  EyeOff,
  GitBranch,
  Globe2,
  Image as ImageIcon,
  Languages,
  Loader2,
  Lock,
  LogOut,
  Menu,
  MoreHorizontal,
  MessageSquarePlus,
  PanelLeftOpen,
  PanelRight,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Scissors,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Trash2,
  User,
  Users,
  Wallet,
  PenLine,
  X,
  Zap,
} from "lucide-react";
import type {
  ApiPreset,
  CharacterCard,
  ChatMessage,
  ChatSession,
  ContentRating,
  CurrencyRates,
  DisplayCurrency,
  ModelPriceEntry,
  Persona,
  RegexScript,
  TokenUsage,
  ToolActivityRecord,
  WebCitation,
} from "../types/models";
import { makeId } from "../db/database";
import { CONTENT_RATING_OPTIONS } from "../engine/content-rating";
import { isSealedCard } from "../engine/card-crypto";
import { getArchiveCandidateMessages, normalizeSessionMemory } from "../engine/memory-utils";
import { useChatAppearance } from "../hooks/useChatAppearance";
import { useLongPress } from "../hooks/useLongPress";
import { useComposerViewport } from "../hooks/useComposerViewport";
import { ChatBackgroundDialog } from "./ChatBackgroundDialog";
import { ChatEmptyState } from "./ChatHomeList";
import { ChatDialog } from "./ChatDialog";
import { useAssetUrl } from "../hooks/useAssetUrl";
import {
  transformMessageForDisplay,
  type ExtractedHiddenNote,
} from "../engine/regex-pipeline";
import {
  computeSessionBillingSummary,
  formatMoney,
  formatTokenCount,
  isOpenRouterPreset,
  normalizeTokenUsage,
  resolveProviderBillingInfo,
  shortProviderName,
} from "../engine/billing";
import { fileInputAccept, saveFileOnDevice, type OpenRouterCreditsInfo } from "../engine/platform-http";
import { ShadowStatePanel } from "./ShadowStatePanel";
import { PersonaAiHelper } from "./PersonaAiHelper";

interface ChatViewProps {
  card: CharacterCard | null;
  allCards: CharacterCard[];
  session: ChatSession | null;
  messages: ChatMessage[];
  personas: Persona[];
  activePersona: Persona | null;
  activeApiPreset: ApiPreset | null;
  regexScripts: RegexScript[];
  displayCurrency: DisplayCurrency;
  currencyRates: CurrencyRates;
  showMessageCostBar: boolean;
  modelPriceTable: ModelPriceEntry[];
  openRouterCredits: OpenRouterCreditsInfo | null;
  creditsLoading: boolean;
  isStreaming: boolean;
  streamingStartedAt?: number | null;
  streamingSpeakerName?: string;
  streamingThinking: string;
  streamingText: string;
  webSearchEnabled?: boolean;
  onToggleWebSearch?: () => void;
  toolCallingEnabled?: boolean;
  streamingToolActivities?: ToolActivityRecord[];
  lastGenError?: { message: string; model: string; time: string } | null;
  onDismissGenError?: () => void;
  onRetryLastTurn?: () => void;
  onDisablePureLockAndRetry?: () => void;
  leftCollapsed: boolean;
  rightOpen: boolean;
  onExpandLeft: () => void;
  onToggleRight: () => void;
  onOpenMobileSidebar: () => void;
  onBackToChatList?: () => void;
  onSendMessage: (text: string, preferredSpeakerId?: string) => void;
  onTriggerGroupSpeaker: (speakerCardId: string) => void;
  onAbortStream: () => void;
  onSwipe: (messageId: string, delta: number) => void;
  onRegenerateMessage: (messageId: string) => void;
  onContinueMessage?: (messageId: string) => void;
  onToggleExcludeMessage?: (messageId: string) => void;
  onEditMessage: (messageId: string, newText: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onTruncateAfter: (messageId: string) => void;
  onForkFromMessage: (messageId: string) => Promise<void>;
  onSaveStoryDirection: (text: string, continueStory: boolean) => Promise<void>;
  onSelectPersona: (personaId: string) => void;
  onSavePersona: (persona: Persona) => void;
  onDeletePersona: (personaId: string) => void;
  contentRating: ContentRating;
  onChangeContentRating: (rating: ContentRating) => void;
  onSaveCheckpoint: (customName?: string, upToMessageId?: string) => void;
  onLoadCheckpoint: (checkpointId: string) => void;
  onBranchFromCheckpoint: (checkpointId: string) => void;
  onDeleteCheckpoint: (checkpointId: string) => void;
  onNewChat: () => void;
  onEndChat: () => void;
  onToggleLosslessCn: () => void;
  onOpenMemoryPanel?: () => void;
  onOpenModelPicker: () => void;
  onOpenReadingSettings: () => void;
  onOpenBillingSettings: () => void;
  onRefreshCredits: () => void;
  onGoDiscover?: () => void;
  onGoStudio?: () => void;
  onOpenFbMigrate?: () => void;
  onImportFiles?: (files: FileList) => void;
}

const SmallAvatar: React.FC<{ assetId?: string; name: string; isWorld?: boolean; size?: "message" }> = ({
  assetId,
  name,
  isWorld,
  size,
}) => {
  const url = useAssetUrl(assetId);
  const dimensions = size === "message" ? "size-7" : "size-6";
  if (url) {
    return (
      <img
        src={url}
        alt={name}
        className={dimensions + " rounded-full object-cover shrink-0 border"}
        style={{ borderColor: "var(--border)" }}
      />
    );
  }
  return (
    <div
      className={dimensions + " rounded-full flex items-center justify-center t-meta font-semibold shrink-0"}
      style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
    >
      {isWorld ? <Globe2 className="w-3 h-3" /> : name.slice(0, 1)}
    </div>
  );
};

function renderNovelParagraphs(text: string): React.ReactNode {
  const sceneBreak = /^[ \t]*(?:\*(?:[ \t]*\*){2,}|-(?:[ \t]*-){2,})[ \t]*$/;
  const blocks = text.replace(/\r\n/g, "\n")
    .split(/(^[ \t]*(?:\*(?:[ \t]*\*){2,}|-(?:[ \t]*-){2,})[ \t]*$)|\n\n+/m)
    .filter(block => block?.trim());
  return blocks.map((block, idx) => {
    const trimmed = block.trim();
    if (sceneBreak.test(trimmed)) {
      return <div key={idx} className="scene-break" role="separator">· · ·</div>;
    }
    if (trimmed.startsWith("> ")) {
      return <blockquote key={idx}>{trimmed.replace(/^>\s?/gm, "")}</blockquote>;
    }
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/);
    if (imgMatch) {
      const [, alt, rawUrl] = imgMatch;
      return (
        <figure key={idx} className="my-3">
          <img
            src={`/api/media?url=${encodeURIComponent(rawUrl)}`}
            alt={alt || "scene"}
            loading="lazy"
            className="max-w-full max-h-[420px] rounded-xl border object-contain"
            style={{ borderColor: "var(--border)" }}
          />
          {alt && (
            <figcaption className="t-note mt-1" style={{ color: "var(--muted)" }}>
              {alt}
            </figcaption>
          )}
        </figure>
      );
    }
    const parts = trimmed.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g);
    return (
      <p key={idx}>
        {parts.map((part, pIdx) => {
          if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            return <strong key={pIdx}>{part.slice(2, -2)}</strong>;
          }
          if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
            return <em key={pIdx}>{part.slice(1, -1)}</em>;
          }
          if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
            return (
              <code
                key={pIdx}
                className="px-1.5 py-0.5 rounded t-note"
                style={{ background: "var(--surface-2)" }}
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          return part.split("\n").map((line, lIdx, arr) => (
            <React.Fragment key={`${pIdx}_${lIdx}`}>
              {line}
              {lIdx < arr.length - 1 && <br />}
            </React.Fragment>
          ));
        })}
      </p>
    );
  });
}

const ThinkingBlock: React.FC<{ thinking: string; live?: boolean }> = ({ thinking, live = false }) => {
  const { t } = useUiLanguage();
  if (!thinking.trim()) return null;

  return (
    <details className="reading-disclosure">
      <summary className="reading-disclosure-trigger">
        <ChevronRight className="size-3" />
        {live ? t("思考中", "Thinking") : t("思考过程", "Reasoning")}
      </summary>
      <div className="reading-disclosure-body whitespace-pre-wrap max-h-60 overflow-y-auto">{thinking}</div>
    </details>
  );
};

const HiddenNotesBlock: React.FC<{ notes: ExtractedHiddenNote[] }> = ({ notes }) => {
  const { t } = useUiLanguage();
  if (!notes.length) return null;

  return (
    <details className="reading-disclosure">
      <summary className="reading-disclosure-trigger">
        <ChevronRight className="size-3" />
        {t("隐藏笔记", "Hidden notes")} · {notes.length}
      </summary>
      <div className="reading-disclosure-body max-h-64 overflow-y-auto space-y-3">
        {notes.map((note, i) => <p key={i} className="whitespace-pre-wrap">{note.content}</p>)}
      </div>
    </details>
  );
};

function citationHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url.replace(/^https?:\/\//, "").split("/")[0] || url;
  }
}

const ToolActivityStrip: React.FC<{ activities?: ToolActivityRecord[] }> = ({ activities }) => {
  if (!activities?.length) return null;
  return (
    <div
      data-tool-activity-strip="true"
      className="mt-1 mb-2 pb-2 border-b space-y-0.5"
      style={{ borderColor: "var(--border)" }}
    >
      {activities.map((activity, idx) => (
        <div
          key={`${activity.name}-${idx}`}
          className="t-meta flex flex-wrap items-baseline gap-x-1.5"
          style={{ color: "var(--muted)" }}
        >
          <span className="font-medium" style={{ color: "var(--text-2)" }}>{activity.label}</span>
          {activity.summary && <span className="wrap-anywhere">{activity.summary}</span>}
          {activity.status === "error" && (
            <span style={{ color: "var(--danger)" }}>失败</span>
          )}
        </div>
      ))}
    </div>
  );
};

const WebCitationsList: React.FC<{ citations?: WebCitation[] }> = ({ citations }) => {
  if (!citations?.length) return null;
  return (
    <div
      data-web-citations="true"
      className="mt-3 pt-2 border-t"
      style={{ borderColor: "var(--border)" }}
    >
      <p className="t-meta" style={{ color: "var(--muted)" }}>引用来源</p>
      <ol className="mt-1 space-y-0.5">
        {citations.map((citation, idx) => (
          <li key={`${citation.url}-${idx}`} className="t-meta flex flex-wrap items-baseline gap-x-1.5">
            <a
              href={citation.url}
              target="_blank"
              rel="noreferrer"
              className="action-choice wrap-anywhere"
              style={{ color: "var(--text-2)" }}
            >
              {citation.title || citation.url}
            </a>
            <span style={{ color: "var(--muted)" }}>{citationHost(citation.url)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
};

const MessageCostBar: React.FC<{
  rawUsage: TokenUsage;
  displayCurrency: DisplayCurrency;
  currencyRates: CurrencyRates;
  modelPriceTable: ModelPriceEntry[];
}> = ({ rawUsage, displayCurrency, currencyRates, modelPriceTable }) => {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pinned) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPinned(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("click", onDocClick);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("click", onDocClick);
    };
  }, [pinned]);

  const u = useMemo(
    () => normalizeTokenUsage(rawUsage, { priceTable: modelPriceTable }),
    [rawUsage, modelPriceTable]
  );

  const open = pinned || hovered;
  const providerShort = shortProviderName(u.providerName);
  const formattedLocal = formatMoney(u.costUsd, displayCurrency, currencyRates, {
    estimated: u.isEstimatedCost,
  });
  const formattedUsd = formatMoney(u.costUsd, "USD", currencyRates, {
    estimated: u.isEstimatedCost,
  });
  const savedPct = u.estimatedSavedPct || 0;

  return (
    <div
      ref={containerRef}
      className="relative mt-3 pt-2 border-t"
      style={{ borderColor: "var(--border)" }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        onClick={() => setPinned((v) => !v)}
        data-cost-bar="true"
        aria-expanded={open}
        className="message-cost-line w-full text-left t-meta tabular-nums truncate cursor-pointer"
        style={{ color: "var(--muted)" }}
        title="悬停或点击查看本轮 Token、路由节点与账单拆解"
      >
        {providerShort && (
          <>
            <span className="font-medium" style={{ color: "var(--text-2)" }}>
              {providerShort}
            </span>
            <span>·</span>
          </>
        )}
        <span>
          输入 {formatTokenCount(u.promptTokens)}
          {u.cachedTokens > 0 && (
            <span style={{ color: "var(--success)" }}>
              {" "}
              (缓存命中 {formatTokenCount(u.cachedTokens)})
            </span>
          )}
        </span>
        <span>·</span>
        <span>输出 {formatTokenCount(u.completionTokens)}</span>
        {u.costUsd !== undefined && (
          <>
            <span>·</span>
            <span>
              本轮{" "}
              <span className="font-medium" style={{ color: "var(--text-2)" }}>
                {formattedLocal}
              </span>
              {savedPct > 0 && (
                <span style={{ color: "var(--success)" }}> (省 {savedPct}%)</span>
              )}
            </span>
          </>
        )}
      </button>

      {open && (
        <div
          data-cost-popover="true"
          className="absolute bottom-full left-0 mb-2 z-30 w-72 max-w-[88vw] rounded-2xl border p-3 shadow-xl t-note space-y-2"
          style={{
            background: "var(--glass-strong)",
            borderColor: "var(--border-strong)",
            backdropFilter: "blur(20px)",
            WebkitBackdropFilter: "blur(20px)",
            color: "var(--text)",
          }}
        >
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b" style={{ borderColor: "var(--border)" }}>
            <span className="font-semibold t-note">本轮计费与路由拆解</span>
            <span
              className="t-meta px-1.5 py-0.5 rounded-full font-medium"
              style={{
                background: u.isEstimatedCost
                  ? "rgba(217,119,6,0.12)"
                  : "rgba(16,185,129,0.12)",
                color: u.isEstimatedCost ? "var(--warn)" : "var(--success)",
              }}
            >
              {u.isEstimatedCost ? "单价估算 (~)" : "真实账单"}
            </span>
          </div>

          <div className="space-y-1 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: "var(--muted)" }}>实际路由节点</span>
              <span className="inline-flex items-center gap-1 font-medium truncate">
                {u.providerName && (
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: "var(--success)" }}
                  />
                )}
                {u.providerName || "未返回 / 直连"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: "var(--muted)" }}>输入 Tokens</span>
              <span>{u.promptTokens.toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: "var(--muted)" }}>缓存命中读取</span>
              <span style={{ color: u.cachedTokens > 0 ? "var(--success)" : "var(--muted)" }}>
                {u.cachedTokens.toLocaleString()}
              </span>
            </div>
            {u.cacheWriteTokens > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--muted)" }}>缓存写入</span>
                <span style={{ color: "var(--warn)" }}>
                  {u.cacheWriteTokens.toLocaleString()}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: "var(--muted)" }}>输出 Tokens</span>
              <span>{u.completionTokens.toLocaleString()}</span>
            </div>
          </div>

          <div className="pt-1.5 border-t space-y-1 tabular-nums" style={{ borderColor: "var(--border)" }}>
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: "var(--muted)" }}>原始美元花费</span>
              <span>{formattedUsd}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: "var(--muted)" }}>换算金额 ({displayCurrency})</span>
              <span className="font-semibold">{formattedLocal}</span>
            </div>
            {savedPct > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: "var(--muted)" }}>缓存省钱估算</span>
                <span style={{ color: "var(--success)" }}>输入约省 {savedPct}%</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const ChatView: React.FC<ChatViewProps> = ({
  card,
  allCards,
  session,
  messages,
  personas,
  activePersona,
  activeApiPreset,
  regexScripts,
  displayCurrency,
  currencyRates,
  showMessageCostBar,
  modelPriceTable,
  openRouterCredits,
  creditsLoading,
  isStreaming,
  streamingStartedAt,
  streamingSpeakerName,
  streamingThinking,
  streamingText,
  webSearchEnabled = false,
  onToggleWebSearch,
  toolCallingEnabled = false,
  streamingToolActivities = [],
  lastGenError,
  onDismissGenError,
  onRetryLastTurn,
  onDisablePureLockAndRetry,
  leftCollapsed,
  rightOpen,
  onExpandLeft,
  onToggleRight,
  onOpenMobileSidebar,
  onBackToChatList,
  onSendMessage,
  onTriggerGroupSpeaker,
  onAbortStream,
  onSwipe,
  onRegenerateMessage,
  onContinueMessage,
  onToggleExcludeMessage,
  onEditMessage,
  onDeleteMessage,
  onTruncateAfter,
  onForkFromMessage,
  onSaveStoryDirection,
  onSelectPersona,
  onSavePersona,
  onDeletePersona,
  contentRating,
  onChangeContentRating,
  onSaveCheckpoint,
  onLoadCheckpoint,
  onBranchFromCheckpoint,
  onDeleteCheckpoint,
  onNewChat,
  onEndChat,
  onToggleLosslessCn,
  onOpenMemoryPanel,
  onOpenModelPicker,
  onOpenReadingSettings,
  onOpenBillingSettings,
  onRefreshCredits,
  onGoDiscover,
  onGoStudio,
  onOpenFbMigrate,
  onImportFiles,
}) => {
  const [draft, setDraft] = useState("");
  const { t } = useUiLanguage();
  const [chatDialog, setChatDialog] = useState<"background" | "preview" | "message" | "choice" | "story" | null>(null);
  const [messageInfo, setMessageInfo] = useState<{ id: string; name: string; assetId?: string }>();
  const [choiceDraft, setChoiceDraft] = useState("");
  const [directionDraft, setDirectionDraft] = useState("");
  const [dialogError, setDialogError] = useState("");
  const [dialogBusy, setDialogBusy] = useState(false);
  const messagePress = useLongPress();
  const choicePress = useLongPress();
  const infoAvatarUrl = useAssetUrl(messageInfo?.assetId);
  const { appearance, customUrl, save: saveAppearance } = useChatAppearance(session?.id);
  const [headerToolsOpen, setHeaderToolsOpen] = useState(false);
  const [sessionCostOpen, setSessionCostOpen] = useState(false);
  const [messageToolsFor, setMessageToolsFor] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const followChat = useRef(true);
  const composerRef = useComposerViewport();
  useEffect(() => {
    setChatDialog(null);
    setMessageInfo(undefined);
    setHeaderToolsOpen(false);
    setSessionCostOpen(false);
    setMessageToolsFor(null);
    setChatSearchOpen(false);
    setChatSearchQuery("");
    followChat.current = true;
  }, [session?.id]);
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState("");
  const [chatSearchCursor, setChatSearchCursor] = useState(0);
  const emptyImportInputRef = useRef<HTMLInputElement | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editBuffer, setEditBuffer] = useState("");
  const [preferredSpeakerId, setPreferredSpeakerId] = useState<string>("");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [personaModalOpen, setPersonaModalOpen] = useState(false);
  const [personaAiMode, setPersonaAiMode] = useState(false);
  const [editingPersona, setEditingPersona] = useState<Persona | null>(null);
  const [checkpointModalOpen, setCheckpointModalOpen] = useState(false);
  const [cpNameInput, setCpNameInput] = useState("");
  const [confirmLoadCpId, setConfirmLoadCpId] = useState<string | null>(null);
  const [confirmEndChat, setConfirmEndChat] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);
  const headerMoreRef = useRef<HTMLButtonElement | null>(null);
  const sessionCostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!messageToolsFor) return;
    const closeOutside = (event: PointerEvent) => {
      const message = (event.target as Element).closest("[data-message-id]");
      if (message?.getAttribute("data-message-id") !== messageToolsFor) setMessageToolsFor(null);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [messageToolsFor]);

  useEffect(() => {
    if (!isStreaming) {
      setElapsedSec(0);
      return;
    }
    const start = streamingStartedAt || Date.now();
    const update = () => setElapsedSec(Math.max(0, (Date.now() - start) / 1000));
    update();
    const timer = window.setInterval(update, 100);
    return () => window.clearInterval(timer);
  }, [isStreaming, streamingStartedAt]);

  const billingInfo = useMemo(
    () => resolveProviderBillingInfo(activeApiPreset),
    [activeApiPreset]
  );
  const activeIsOpenRouter = useMemo(
    () => isOpenRouterPreset(activeApiPreset),
    [activeApiPreset]
  );
  const isLowBalance =
    openRouterCredits !== null && openRouterCredits.remainingUsd < 1;

  useEffect(() => {
    if (!sessionCostOpen && !headerToolsOpen) return;
    const handleOutsidePress = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!sessionCostRef.current?.contains(target)) {
        setSessionCostOpen(false);
      }
      if (!headerRef.current?.contains(target)) {
        setHeaderToolsOpen(false);
      }
    };
    document.addEventListener("pointerdown", handleOutsidePress);
    return () => document.removeEventListener("pointerdown", handleOutsidePress);
  }, [sessionCostOpen, headerToolsOpen]);

  const sessionBilling = useMemo(
    () => computeSessionBillingSummary(messages, modelPriceTable),
    [messages, modelPriceTable]
  );

  const cardMap = useMemo(() => new Map(allCards.map((c) => [c.id, c])), [allCards]);
  const avatarUrl = useAssetUrl(card?.avatarAssetId);
  const defaultBgUrl = useAssetUrl(card?.backgroundAssetId);
  const bgUrl = customUrl || defaultBgUrl;
  const hasBackground = Boolean(bgUrl && (appearance?.enabled ?? true));
  const details = messages.find((message) => message.id === messageInfo?.id);
  const detailSwipe = details?.swipes[details.activeSwipeIndex] ?? details?.swipes[0];

  const groupParticipants = useMemo(() => {
    if (!session?.isGroup) return [];
    const ids = [
      ...(session.memberCardIds || []),
      ...(session.worldCardIds || []),
    ];
    return Array.from(new Set(ids))
      .map((id) => cardMap.get(id))
      .filter(Boolean) as CharacterCard[];
  }, [session, cardMap]);

  const sortedMessages = useMemo(
    () => messages.slice().sort((a, b) => a.seq - b.seq),
    [messages]
  );

  const searchMatches = useMemo(() => {
    const q = chatSearchQuery.trim().toLowerCase();
    if (!q) return [] as string[];
    return sortedMessages
      .filter((m) => {
        const sw = m.swipes[m.activeSwipeIndex] || m.swipes[0];
        return (sw?.content || "").toLowerCase().includes(q);
      })
      .map((m) => m.id);
  }, [sortedMessages, chatSearchQuery]);

  const jumpToSearchMatch = (idx: number) => {
    if (!searchMatches.length) return;
    const wrapped = ((idx % searchMatches.length) + searchMatches.length) % searchMatches.length;
    setChatSearchCursor(wrapped);
    const id = searchMatches[wrapped];
    const el = chatScrollRef.current?.querySelector(`[data-message-id="${id}"]`);
    if (el) {
      followChat.current = false;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const handleExportChatMarkdown = async () => {
    if (!session || !card) return;
    const lines: string[] = [
      `# ${session.title || card.name}`,
      "",
      ...sortedMessages.map((m) => {
        const sw = m.swipes[m.activeSwipeIndex] || m.swipes[0];
        const author =
          m.role === "user"
            ? activePersona?.name || "我"
            : m.speakerName || card.name;
        const flag = m.excludedFromContext ? "（已忽略上下文）" : "";
        return `### #${m.seq + 1} ${author}${flag}\n\n${sw?.content || ""}\n`;
      }),
    ];
    const md = lines.join("\n");
    const safeTitle = (session.title || card.name || "chat").replace(/[\\/:*?"<>|\r\n]+/g, "_").slice(0, 48);
    await saveFileOnDevice(
      new Blob([md], { type: "text/markdown;charset=utf-8" }),
      `${safeTitle}.md`
    );
  };

  useEffect(() => {
    const scroll = chatScrollRef.current;
    if (scroll && followChat.current) scroll.scrollTop = scroll.scrollHeight;
  }, [session?.id, sortedMessages.length, isStreaming, streamingText, streamingThinking, lastGenError]);

  const handleSubmit = (overrideText?: string) => {
    const trimmed = (overrideText ?? draft).trim();
    if (!trimmed || isStreaming) return;
    followChat.current = true;
    if (!overrideText) setDraft("");
    onSendMessage(trimmed, preferredSpeakerId || undefined);
  };

  if (!card || !session) {
    return (
      <div className="flex-1 flex flex-col h-full relative overflow-hidden">
        {/* Clean Mobile/Desktop Header even when empty */}
        <header className="glass-bar border-b px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              className="lg:hidden p-1.5 rounded-lg hover:bg-black/5 cursor-pointer"
              style={{ color: "var(--text-2)" }}
            >
              <Menu className="w-4 h-4" />
            </button>
            {leftCollapsed && (
              <button
                type="button"
                onClick={onExpandLeft}
                className="hidden lg:inline-flex p-1.5 rounded-lg hover:bg-black/5 cursor-pointer"
                style={{ color: "var(--text-2)" }}
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            )}
            <span className="t-session-title">Atelier Tavern</span>
          </div>
          <button
            type="button"
            onClick={onOpenBillingSettings}
            className="atelier-btn px-2.5 py-1.5 t-body"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{t("API 设置", "API settings")}</span>
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-3 py-3">
          <ChatEmptyState
            onGoDiscover={onGoDiscover}
            onOpenFbMigrate={onOpenFbMigrate}
            onImport={() => emptyImportInputRef.current?.click()}
            onGoStudio={onGoStudio}
          />
          <input
            ref={emptyImportInputRef}
            type="file"
            accept={fileInputAccept(".png,.json,.charx")}
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length && onImportFiles) {
                onImportFiles(e.target.files);
                e.target.value = "";
              }
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-w-0 h-full flex flex-col relative overflow-hidden">
      {bgUrl && hasBackground && (
        <img
          src={bgUrl}
          alt=""
          className="pointer-events-none absolute inset-0 h-full w-full"
          style={{ objectFit: appearance?.fit ?? "cover", opacity: (appearance?.opacity ?? 35) / 100 }}
        />
      )}

      {chatDialog === "background" && (
        <ChatBackgroundDialog appearance={appearance} save={saveAppearance}
          onClose={() => setChatDialog(null)} onPreview={() => setChatDialog("preview")} />
      )}
      {chatDialog === "preview" && (
        <ChatDialog title={t("沉浸预览", "Background preview")} fullScreen onClose={() => setChatDialog(null)}>
          {bgUrl && <img src={bgUrl} alt={t("聊天背景", "Chat background")} className="h-full w-full"
            style={{ objectFit: appearance?.fit ?? "cover" }} />}
          <button type="button" className="atelier-btn absolute bottom-5 right-4 px-3 py-2"
            onClick={() => setChatDialog(null)}>{t("恢复界面", "Show interface")}</button>
        </ChatDialog>
      )}
      {chatDialog === "message" && messageInfo && details && (
        <ChatDialog title={t("消息详情", "Message details")} onClose={() => setChatDialog(null)}>
          <div className="flex items-start gap-3">
            {infoAvatarUrl ? (
              <img src={infoAvatarUrl} alt={`${messageInfo.name} 的头像`}
                className="h-28 w-28 rounded-xl object-contain" />
            ) : <SmallAvatar name={messageInfo.name} />}
            <div className="space-y-1 t-note min-w-0">
              <p className="t-card-title wrap-break-word">{messageInfo.name}</p>
              <p>{details.role === "user" ? t("玩家", "Player") : details.role === "system" ? t("系统消息", "System") : t("角色", "Character")}</p>
              <time dateTime={new Date(details.createdAt).toISOString()}>
                {new Date(details.createdAt).toLocaleString()}
              </time>
              <p>{t(`第 ${details.seq + 1} 条 · 回复版本 ${details.activeSwipeIndex + 1}/${details.swipes.length}`,
              `Message ${details.seq + 1} · Version ${details.activeSwipeIndex + 1}/${details.swipes.length}`)}</p>
              {!infoAvatarUrl && <p>{t("暂无图片头像", "No profile image")}</p>}
            </div>
          </div>
          <button type="button" disabled={isStreaming || dialogBusy} className="atelier-btn mt-3 px-3 py-2 t-body"
            onClick={async () => {
              setDialogBusy(true);
              setDialogError("");
              try {
                await onForkFromMessage(details.id);
                setChatDialog(null);
              } catch {
                setDialogError(t("未能创建剧情分支", "Could not create the branch."));
              } finally {
                setDialogBusy(false);
              }
            }}>
            <GitBranch className="h-4 w-4" /> {t("从此处新开分支", "Branch from here")}
          </button>
          {dialogError && <p role="alert" className="mt-2 t-note">{dialogError}</p>}
          {detailSwipe && <p className="mt-4 whitespace-pre-wrap break-words t-body">
            {details.role === "user" ? detailSwipe.content : transformMessageForDisplay(detailSwipe.content, regexScripts).cleanNarrative}
          </p>}
        </ChatDialog>
      )}
      {chatDialog === "choice" && (
        <ChatDialog title={t("自定义行动", "Customize action")} onClose={() => setChatDialog(null)}>
          <form className="space-y-3" onSubmit={(event) => {
            event.preventDefault();
            if (!choiceDraft.trim() || isStreaming) return;
            handleSubmit(choiceDraft);
            setChatDialog(null);
          }}>
            <textarea autoFocus aria-label={t("行动内容", "Action text")} value={choiceDraft} rows={6}
              onChange={(event) => setChoiceDraft(event.currentTarget.value)}
              className="atelier-input w-full resize-y px-3 py-2 t-body" />
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="atelier-btn px-3 py-2 t-body" onClick={() => setChatDialog(null)}>
                {t("取消", "Cancel")}
              </button>
              <button type="submit" className="atelier-btn atelier-btn-primary px-3 py-2 t-body"
                disabled={!choiceDraft.trim() || isStreaming}>{t("发送自定义行动", "Send custom action")}</button>
            </div>
          </form>
        </ChatDialog>
      )}

      {chatDialog === "story" && (
        <ChatDialog title={t("剧情控制", "Story direction")} onClose={() => setChatDialog(null)}>
          <div className="space-y-3">
            <p className="t-note">{t(
              "写下你希望剧情怎么发展。AI 会结合已有剧情继续写。这条要求只作用于当前对话，清空并保存即可取消。",
              "Describe how the story should develop. The AI will use the existing story as context. This applies to this chat until you clear it."
            )}</p>
            <textarea autoFocus aria-label={t("续写要求", "Writing guidance")} value={directionDraft} rows={5}
              maxLength={4000} onChange={(event) => setDirectionDraft(event.currentTarget.value)}
              placeholder={t("例如：先让两人找到线索，暂时保留幕后人物的身份。", "For example: Have them discover a clue, but keep the culprit's identity hidden.")}
              className="atelier-input w-full resize-y px-3 py-2 t-body" />
            {dialogError && <p role="alert" className="t-note" style={{ color: "var(--danger)" }}>{dialogError}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              {[false, true].map((continueStory) => (
                <button key={String(continueStory)} type="button" className={`atelier-btn px-3 py-2 t-body ${continueStory ? "atelier-btn-primary" : ""}`}
                  disabled={dialogBusy || isStreaming || (continueStory && !directionDraft.trim())}
                  onClick={async () => {
                    setDialogBusy(true);
                    setDialogError("");
                    try {
                      await onSaveStoryDirection(directionDraft, continueStory);
                      setChatDialog(null);
                    } catch {
                      setDialogError(t("保存剧情控制失败", "Could not save story direction."));
                    } finally {
                      setDialogBusy(false);
                    }
                  }}>
                  {continueStory ? t("保存并续写", "Save and continue") : t("保存", "Save")}
                </button>
              ))}
            </div>
          </div>
        </ChatDialog>
      )}

      <header
        ref={headerRef}
        className="chat-shell glass-bar relative z-20 shrink-0 border-b px-3 sm:px-5 py-2 flex items-center justify-between gap-2"
        onKeyDown={(event) => {
          if (event.key !== "Escape" || (!headerToolsOpen && !sessionCostOpen)) return;
          event.stopPropagation();
          setHeaderToolsOpen(false);
          setSessionCostOpen(false);
          headerMoreRef.current?.focus();
        }}
      >
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
          {onBackToChatList ? (
            <button
              type="button"
              data-back-chat-list-btn="true"
              onClick={onBackToChatList}
              className="grid size-10 -ml-1 place-items-center rounded-lg hover:bg-[var(--surface-2)] cursor-pointer shrink-0"
              style={{ color: "var(--text-2)" }}
              title={t("返回 AI 聊天列表", "Back to chats")}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              className="lg:hidden grid size-10 place-items-center rounded-lg hover:bg-[var(--surface-2)] cursor-pointer shrink-0"
              style={{ color: "var(--text-2)" }}
              title={t("打开侧边菜单", "Open sidebar")}
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
          {leftCollapsed && (
            <button
              type="button"
              onClick={onExpandLeft}
              className="hidden lg:inline-flex p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer shrink-0"
              style={{ color: "var(--text-2)" }}
              title="展开左侧栏"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}
          {session.isGroup ? (
            <div
              className="chat-header-avatar hidden w-9 h-9 rounded-xl items-center justify-center shrink-0 border"
              style={{
                background: "var(--accent-soft)",
                color: "var(--accent)",
                borderColor: "var(--accent-border)",
              }}
            >
              <Users className="w-4 h-4" />
            </div>
          ) : avatarUrl ? (
            <img
              src={avatarUrl}
              alt={card.name}
              className="chat-header-avatar hidden w-9 h-9 rounded-xl object-cover shrink-0 border"
              style={{ borderColor: "var(--border)" }}
            />
          ) : (
            <div
              className="chat-header-avatar hidden w-9 h-9 rounded-xl items-center justify-center t-body font-semibold shrink-0"
              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
            >
              {card.name.slice(0, 1)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="t-card-title min-w-[min(8em,100%)] truncate" title={session.isGroup ? session.title : card.name}>
                {session.isGroup ? session.title : card.name}
              </h1>
              {!session.isGroup && isSealedCard(card) && (
                <span
                  data-chat-sealed-badge="true"
                  className="inline-flex items-center gap-0.5 t-meta px-1.5 py-0.5 rounded-full shrink-0"
                  style={{
                    background: "var(--accent-soft)",
                    color: "var(--accent)",
                    border: "1px solid var(--accent-border)",
                  }}
                  title="Lv.1 作者保护卡（核心设定与世界书已加密，仅限本地游玩）"
                >
                  <Lock className="size-3" /> <span className="hidden md:inline">{t("保护卡", "Protected")}</span>
                </span>
              )}
              {session.branchLabel && (
                <span
                  className="chat-header-branch hidden items-center gap-0.5 t-meta px-1.5 py-0.5 rounded-full min-w-0"
                  style={{ background: "var(--surface-2)", color: "var(--muted)" }}
                >
                  <GitBranch className="size-2.5 shrink-0" /> <span className="truncate">{session.branchLabel}</span>
                </span>
              )}
            </div>
            {session.isGroup && (
              <p className="t-meta truncate text-[var(--muted)]">
                {t(`${session.memberCardIds?.length ?? 0} 个角色 · ${session.worldCardIds?.length ?? 0} 个世界`,
                  `${session.memberCardIds?.length ?? 0} characters · ${session.worldCardIds?.length ?? 0} worlds`)}
              </p>
            )}
          </div>
        </div>

        <button
          ref={headerMoreRef}
          type="button"
          aria-expanded={headerToolsOpen}
          aria-controls="chat-header-tools"
          aria-label={t("更多聊天工具", "More chat tools")}
          title={t("更多聊天工具", "More chat tools")}
          onClick={() => {
            setHeaderToolsOpen(!headerToolsOpen);
            if (headerToolsOpen) setSessionCostOpen(false);
          }}
          className="chat-header-more size-10 shrink-0 items-center justify-center rounded-lg hover:bg-[var(--surface-2)] cursor-pointer"
        >
          <MoreHorizontal className="size-5" />
        </button>
        <div
          id="chat-header-tools"
          role="group"
          aria-label={t("聊天工具", "Chat tools")}
          data-open={headerToolsOpen}
          className="chat-toolbar flex items-center gap-1.5 shrink-0"
        >
          <span className="chat-toolbar-title t-meta">{t("聊天工具", "Chat tools")}</span>
          <button
            type="button"
            data-persona-trigger="true"
            onClick={() => {
              setHeaderToolsOpen(false);
              setEditingPersona(null);
              setPersonaAiMode(false);
              setPersonaModalOpen(true);
            }}
            className="atelier-btn px-2 py-1.5"
            title={t("管理玩家自设", "Manage persona")}
          >
            <User className="size-3.5 shrink-0" />
            <span className="chat-toolbar-label truncate">{t("扮演身份", "Persona")} · {activePersona?.name || t("旅人", "Traveler")}</span>
          </button>
          {/* Session Cumulative Cost Minimalist Pill */}
          <div ref={sessionCostRef} className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !sessionCostOpen;
                setSessionCostOpen(next);
                if (next && activeIsOpenRouter && activeApiPreset?.apiKey.trim()) {
                  onRefreshCredits();
                }
              }}
              data-session-cost-pill="true"
              aria-expanded={sessionCostOpen}
              className="chat-cost-trigger inline-flex items-center gap-1 px-2 py-1.5 rounded-lg t-body tabular-nums border cursor-pointer transition-colors"
              style={{
                background: sessionCostOpen ? "var(--accent-soft)" : "var(--surface)",
                borderColor: sessionCostOpen ? "var(--accent-border)" : "var(--border)",
                color: sessionBilling.turns > 0 ? "var(--text-2)" : "var(--muted)",
              }}
              title={t("点击查看本场对话累计 Token、缓存命中率与账号余额", "Show chat tokens, cache hit rate and balance")}
            >
              <span>{t("费用", "Cost")}</span>
              <span className="ml-auto font-mono font-medium">
                {formatMoney(
                  sessionBilling.totalCostUsd,
                  displayCurrency,
                  currencyRates,
                  {
                    estimated: sessionBilling.hasEstimated,
                    compact: true,
                  }
                )}
              </span>
            </button>

            {sessionCostOpen && (
              <div
                data-session-cost-popover="true"
                className="chat-cost-popover z-40 rounded-xl border p-3.5 shadow-lg t-note space-y-2.5 anim-popover-drop"
                style={{
                  background: "var(--surface)",
                  borderColor: "var(--border-strong)",
                  color: "var(--text)",
                }}
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: "var(--border)" }}>
                  <span className="font-semibold">本场对话累计统计</span>
                  <span className="t-meta-detail" style={{ color: "var(--muted)" }}>
                    {sessionBilling.turns} 轮计费
                  </span>
                </div>

                <div className="flex items-baseline justify-between">
                  <div className="font-mono text-lg font-bold tabular-nums">
                    {formatMoney(
                      sessionBilling.totalCostUsd,
                      displayCurrency,
                      currencyRates,
                      {
                        estimated: sessionBilling.hasEstimated,
                        compact: true,
                      }
                    )}
                  </div>
                  <div className="font-mono t-meta-detail tabular-nums" style={{ color: "var(--muted)" }}>
                    {formatMoney(sessionBilling.totalCostUsd, "USD", currencyRates, {
                      estimated: sessionBilling.hasEstimated,
                    })}{" "}
                    USD
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 t-meta-detail tabular-nums">
                  <div
                    className="p-2 rounded-xl border"
                    style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                  >
                    <div className="t-meta" style={{ color: "var(--muted)" }}>
                      总输入 / 缓存命中
                    </div>
                    <div className="font-semibold mt-0.5">
                      {formatTokenCount(sessionBilling.totalPromptTokens)}
                      <span className="ml-1" style={{ color: "var(--success)" }}>
                        / {formatTokenCount(sessionBilling.totalCachedTokens)}
                      </span>
                    </div>
                  </div>
                  <div
                    className="p-2 rounded-xl border"
                    style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                  >
                    <div className="t-meta" style={{ color: "var(--muted)" }}>
                      总命中率 / 总输出
                    </div>
                    <div className="font-semibold mt-0.5">
                      <span style={{ color: "var(--success)" }}>
                        {sessionBilling.cacheHitRatePct}%
                      </span>
                      <span className="ml-1" style={{ color: "var(--text-2)" }}>
                        / {formatTokenCount(sessionBilling.totalCompletionTokens)}
                      </span>
                    </div>
                  </div>
                </div>

                {sessionBilling.estimatedSavedPct > 0 && (
                  <div className="flex items-center justify-between t-meta-detail">
                    <span style={{ color: "var(--muted)" }}>综合缓存省钱估算</span>
                    <span style={{ color: "var(--success)" }}>
                      输入约省 {sessionBilling.estimatedSavedPct}%
                    </span>
                  </div>
                )}

                {Object.keys(sessionBilling.providerCounts).length > 0 && (
                  <div className="space-y-1 pt-1.5 border-t" style={{ borderColor: "var(--border)" }}>
                    <div className="t-meta" style={{ color: "var(--muted)" }}>
                      实际路由节点分布
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(sessionBilling.providerCounts).map(([prov, count]) => (
                        <span
                          key={prov}
                          className="inline-flex items-center gap-1 t-meta px-2 py-0.5 rounded-full border"
                          style={{
                            background: "var(--surface-2)",
                            borderColor: "var(--border)",
                          }}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ background: "var(--success)" }}
                          />
                          {prov} × {count}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Account Balance & One-Click Top-Up Strip */}
                {(billingInfo || activeIsOpenRouter) && (
                  <div
                    data-popover-balance-strip="true"
                    className="p-2.5 rounded-xl border flex items-center justify-between gap-2"
                    style={{
                      background: isLowBalance
                        ? "rgba(224, 90, 62, 0.08)"
                        : "var(--surface-2)",
                      borderColor: isLowBalance
                        ? "rgba(224, 90, 62, 0.35)"
                        : "var(--border)",
                    }}
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <Wallet
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: isLowBalance ? "#e05a3e" : "var(--muted)" }}
                      />
                      {activeIsOpenRouter ? (
                        openRouterCredits !== null ? (
                          <div className="flex items-center gap-1.5 min-w-0 t-meta-detail tabular-nums">
                            <span style={{ color: "var(--muted)" }}>余额</span>
                            <span
                              data-balance-amount="true"
                              className="font-semibold"
                              style={{ color: isLowBalance ? "#e05a3e" : "var(--text)" }}
                            >
                              {formatMoney(
                                openRouterCredits.remainingUsd,
                                displayCurrency,
                                currencyRates,
                                { compact: true }
                              )}
                            </span>
                            {isLowBalance && (
                              <span
                                className="t-meta px-1 py-0.2 rounded-full"
                                style={{
                                  background: "rgba(224, 90, 62, 0.14)",
                                  color: "#e05a3e",
                                }}
                              >
                                偏低
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={onRefreshCredits}
                              disabled={creditsLoading}
                              className="p-0.5 rounded hover:bg-black/5 cursor-pointer disabled:opacity-40"
                              style={{ color: "var(--muted)" }}
                              title="刷新 OpenRouter 余额"
                            >
                              <RefreshCw
                                className={`w-2.5 h-2.5 ${creditsLoading ? "animate-spin" : ""}`}
                              />
                            </button>
                          </div>
                        ) : (
                          <span className="t-note truncate" style={{ color: "var(--muted)" }}>
                            {creditsLoading
                              ? "余额查询中…"
                              : activeApiPreset?.apiKey.trim()
                              ? "OpenRouter 账户"
                              : "填 Key 可查余额"}
                          </span>
                        )
                      ) : (
                        <span className="t-note truncate" style={{ color: "var(--text-2)" }}>
                          {billingInfo?.providerLabel} 计费
                        </span>
                      )}
                    </div>

                    {billingInfo && (
                      <a
                        href={billingInfo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-popover-topup="true"
                        className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg t-body font-medium shrink-0 transition-colors hover:opacity-90"
                        style={{
                          background: isLowBalance ? "#e05a3e" : "var(--surface)",
                          color: isLowBalance ? "#ffffff" : "var(--accent)",
                          border: isLowBalance ? "none" : "1px solid var(--border-strong)",
                        }}
                      >
                        <span>去充值</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}

                <div className="pt-1.5 border-t flex items-center justify-between" style={{ borderColor: "var(--border)" }}>
                  <span className="t-meta" style={{ color: "var(--muted)" }}>
                    {sessionBilling.hasEstimated ? "含本地单价估算 (~)" : "OpenRouter 真实账单"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderToolsOpen(false);
                      setSessionCostOpen(false);
                      onOpenBillingSettings();
                    }}
                    className="t-body font-medium cursor-pointer hover:underline"
                    style={{ color: "var(--accent)" }}
                  >
                    币种与单价 →
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Minimalist Header Balance & Quick Top-Up Pill (auto-hidden if custom relay has no billingUrl) */}
          {billingInfo && (
            <a
              href={billingInfo.url}
              target="_blank"
              rel="noopener noreferrer"
              data-header-topup-pill="true"
              onClick={() => setHeaderToolsOpen(false)}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg t-body tabular-nums border transition-colors hover:border-[var(--accent)]"
              style={{
                background: isLowBalance
                  ? "rgba(224, 90, 62, 0.08)"
                  : "var(--surface)",
                borderColor: isLowBalance
                  ? "rgba(224, 90, 62, 0.35)"
                  : "var(--border)",
                color: isLowBalance ? "#e05a3e" : "var(--text-2)",
              }}
              title={`前往 ${billingInfo.providerLabel} 官方账单/充值页（新标签页打开）`}
            >
              {activeIsOpenRouter && openRouterCredits !== null && (
                <>
                  <span style={{ color: isLowBalance ? "#e05a3e" : "var(--muted)" }}>
                    余额
                  </span>
                  <span className="font-semibold">
                    {formatMoney(
                      openRouterCredits.remainingUsd,
                      displayCurrency,
                      currencyRates,
                      { compact: true }
                    )}
                  </span>
                  <span className="opacity-40">·</span>
                </>
              )}
              <span
                className="font-sans font-medium inline-flex items-center gap-0.5"
                style={{ color: isLowBalance ? "#e05a3e" : "var(--accent)" }}
              >
                {t("去充值", "Top up")}
                <ArrowUpRight className="w-3 h-3" />
              </span>
            </a>
          )}

          {/* Quick 3-Column Model Picker Pill (FurryBar-style instant switcher) */}
          {activeApiPreset && (
            <button
              type="button"
              onClick={() => {
                setHeaderToolsOpen(false);
                onOpenModelPicker();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg t-body font-medium border cursor-pointer transition-colors max-w-36"
              style={{
                background: "var(--surface-2)",
                borderColor: "var(--border-strong)",
                color: "var(--text)",
              }}
              title={t("点此打开模型、思考程度与回复长度快捷切换面板", "Choose a model and reply settings")}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  background: activeApiPreset.apiKey ? "var(--success)" : "var(--warn)",
                }}
              />
              {activeApiPreset.protocol === "openrouter" &&
                activeApiPreset.openRouterPureLock && (
                  <ShieldCheck className="w-3 h-3 shrink-0" style={{ color: "var(--success)" }} />
                )}
              {activeApiPreset.enablePromptCaching && (
                <Zap className="w-3 h-3 shrink-0" style={{ color: "var(--accent)" }} />
              )}
              <span className="chat-toolbar-label shrink-0">{t("模型", "Model")}</span>
              <span className="truncate">
                {activeApiPreset.shortLabel || activeApiPreset.model}
              </span>
              <ChevronDown className="w-3 h-3 shrink-0 opacity-60" />
            </button>
          )}

          {/* Anti-Detail-Loss Memory Vault Trigger */}
          {onOpenMemoryPanel && (() => {
            const mem = normalizeSessionMemory(session.memory);
            const activeAnchorCount = mem.anchors.filter((a) => !a.resolved).length;
            const pendingOld = getArchiveCandidateMessages(messages, mem).length;
            const hasMemoryData = mem.chapters.length > 0 || activeAnchorCount > 0;
            const needsArchiveDot = pendingOld >= mem.batchSize;
            return (
              <button
                type="button"
                data-memory-trigger="true"
                onClick={() => {
                  setHeaderToolsOpen(false);
                  onOpenMemoryPanel();
                }}
                className="relative inline-flex items-center gap-1 px-1.5 sm:px-2 py-1.5 rounded-lg t-body font-medium border cursor-pointer transition-colors"
                style={{
                  background: hasMemoryData ? "var(--accent-soft)" : "var(--surface)",
                  borderColor: hasMemoryData ? "var(--accent-border)" : "var(--border-strong)",
                  color: hasMemoryData ? "var(--accent)" : "var(--text-2)",
                }}
                title="防吞细节记忆库（增量章节 + 细节钉子户保险库）"
              >
                <Brain className="w-3.5 h-3.5" />
                <span className="chat-toolbar-command">{t("记忆", "Memory")}</span>
                {activeAnchorCount > 0 && (
                  <span
                    className="t-meta px-1 py-0.5 rounded-full"
                    style={{ background: "var(--accent)", color: "#fff" }}
                  >
                    {activeAnchorCount}
                  </span>
                )}
                {needsArchiveDot && (
                  <span
                    className="w-1.5 h-1.5 rounded-full absolute -top-0.5 -right-0.5"
                    style={{ background: "var(--warn)" }}
                    title={`有 ${pendingOld} 条早期消息可增量归档`}
                  />
                )}
              </button>
            );
          })()}

          {/* Save / Load Checkpoints & New / End Chat Button */}
          <button
            type="button"
            data-checkpoint-trigger="true"
            onClick={() => {
              setHeaderToolsOpen(false);
              setConfirmLoadCpId(null);
              setConfirmEndChat(false);
              setCheckpointModalOpen(true);
            }}
            className="relative inline-flex items-center gap-1 px-1.5 sm:px-2 py-1.5 rounded-lg t-body font-medium border cursor-pointer transition-colors"
            style={{
              background:
                (session.checkpoints?.length || 0) > 0 ? "var(--accent-soft)" : "var(--surface)",
              borderColor:
                (session.checkpoints?.length || 0) > 0
                  ? "var(--accent-border)"
                  : "var(--border-strong)",
              color:
                (session.checkpoints?.length || 0) > 0 ? "var(--accent)" : "var(--text-2)",
            }}
            title="剧情存档 / 读档 / 新开一局 / 结束当前对话"
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span className="chat-toolbar-command">{t("存档", "Checkpoints")}</span>
            {(session.checkpoints?.length || 0) > 0 && (
              <span
                className="t-meta px-1 py-0.5 rounded-full"
                style={{ background: "var(--accent)", color: "#fff" }}
              >
                {session.checkpoints?.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setHeaderToolsOpen(false);
              onToggleLosslessCn();
            }}
            aria-pressed={Boolean(card.englishLosslessCn)}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg t-body font-medium border cursor-pointer transition-colors"
            style={{
              background: card.englishLosslessCn ? "var(--accent-soft)" : "var(--surface)",
              borderColor: card.englishLosslessCn ? "var(--accent-border)" : "var(--border-strong)",
              color: card.englishLosslessCn ? "var(--accent)" : "var(--text-2)",
            }}
            title={t("英文角色卡，简体中文回复", "English card with Simplified Chinese replies")}
          >
            <Languages className="w-3.5 h-3.5" />
            <span className="chat-toolbar-command">
              {card.englishLosslessCn ? t("英卡中出 · 开", "Chinese output · On") : t("英卡中出", "Chinese output")}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setHeaderToolsOpen(false);
              onToggleRight();
            }}
            className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg t-body font-medium border cursor-pointer"
            style={{
              background: rightOpen ? "var(--accent-soft)" : "var(--surface)",
              borderColor: rightOpen ? "var(--accent-border)" : "var(--border-strong)",
              color: rightOpen ? "var(--accent)" : "var(--text-2)",
            }}
            title="展开/收起设定、世界书与上下文调试抽屉"
          >
            <PanelRight className="w-3.5 h-3.5" />
            <span className="chat-toolbar-command">{t("工作台", "Workspace")}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setHeaderToolsOpen(false);
              setChatSearchOpen((prev) => !prev);
            }}
            className="atelier-btn shrink-0 p-1.5"
            aria-label={t("搜索对话", "Search chat")}
            title={t("搜索对话", "Search chat")}
          >
            <Search className="h-4 w-4" />
            <span className="chat-toolbar-label">{t("搜索对话", "Search chat")}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setHeaderToolsOpen(false);
              void handleExportChatMarkdown();
            }}
            className="atelier-btn shrink-0 p-1.5"
            aria-label={t("导出记录", "Export chat")}
            title={t("导出 Markdown 对话记录", "Export chat as Markdown")}
          >
            <Download className="h-4 w-4" />
            <span className="chat-toolbar-label">{t("导出记录", "Export chat")}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setHeaderToolsOpen(false);
              setChatDialog("background");
            }}
            className="atelier-btn shrink-0 p-1.5"
            aria-label={t("聊天背景", "Chat background")}
            title={t("聊天背景", "Chat background")}
          >
            <ImageIcon className="h-4 w-4" />
            <span className="chat-toolbar-label">{t("聊天背景", "Chat background")}</span>
          </button>
        </div>
      </header>

      {chatSearchOpen && (
        <div
          data-chat-search-bar="true"
          className="shrink-0 z-20 flex items-center gap-1.5 px-3 sm:px-6 py-2 border-b"
          style={{ background: "var(--surface)", borderColor: "var(--border)" }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--muted)" }} />
          <input
            type="search"
            autoFocus
            value={chatSearchQuery}
            onChange={(e) => {
              setChatSearchQuery(e.target.value);
              setChatSearchCursor(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                jumpToSearchMatch(chatSearchCursor + (e.shiftKey ? -1 : 1));
              } else if (e.key === "Escape") {
                setChatSearchOpen(false);
                setChatSearchQuery("");
              }
            }}
            placeholder={t("搜索楼层关键词…", "Search messages…")}
            className="atelier-input flex-1 min-w-0 px-2 py-1 t-body"
          />
          {chatSearchQuery.trim() && (
            <span className="t-meta tabular-nums shrink-0" style={{ color: "var(--muted)" }}>
              {searchMatches.length > 0 ? `${(chatSearchCursor % searchMatches.length) + 1}/${searchMatches.length}` : "0/0"}
            </span>
          )}
          <button
            type="button"
            disabled={!searchMatches.length}
            onClick={() => jumpToSearchMatch(chatSearchCursor - 1)}
            className="atelier-btn p-1 disabled:opacity-35"
            aria-label={t("上一处", "Previous match")}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!searchMatches.length}
            onClick={() => jumpToSearchMatch(chatSearchCursor + 1)}
            className="atelier-btn p-1 disabled:opacity-35"
            aria-label={t("下一处", "Next match")}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setChatSearchOpen(false);
              setChatSearchQuery("");
            }}
            className="atelier-btn p-1"
            aria-label={t("关闭搜索", "Close search")}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Long-Form Reading Stream */}
      <div
        ref={chatScrollRef}
        onScroll={event => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          followChat.current = scrollHeight - scrollTop - clientHeight < 80;
        }}
        className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 py-6 relative z-[1]"
      >
        <div className="chat-reading-column chat-reader mx-auto pb-2" data-chat-background={hasBackground}>
          {sortedMessages.map((msg, msgIdx) => {
            const activeSwipe = msg.swipes[msg.activeSwipeIndex] || msg.swipes[0];
            if (!activeSwipe) return null;
            const isUser = msg.role === "user";
            const isEditing = editingMsgId === msg.id;
            const isLastMessage = msgIdx === sortedMessages.length - 1;
            const speakerCard = msg.speakerCardId ? cardMap.get(msg.speakerCardId) : card;
            const previous = sortedMessages[msgIdx - 1];
            const showSpeakerAvatar = !previous || previous.role !== msg.role ||
              (previous.speakerCardId || card.id) !== (msg.speakerCardId || card.id) ||
              previous.speakerName !== msg.speakerName;
            const displayName = isUser
              ? msg.speakerName || activePersona?.name || "旅人"
              : msg.speakerName || speakerCard?.name || card.name;
            const showMessage = () => {
              setDialogError("");
              setMessageInfo({ id: msg.id, name: displayName, assetId: isUser ? undefined : speakerCard?.avatarAssetId });
              setChatDialog("message");
            };

            const transformed = isUser
              ? {
                  cleanNarrative: activeSwipe.content,
                  hiddenNotes: [],
                  stateBlocks: [],
                  actionChoices: [],
                }
              : transformMessageForDisplay(activeSwipe.content, regexScripts);

            return (
              <article
                key={msg.id}
                {...messagePress.bind<HTMLElement>(showMessage, true)}
                data-message-id={msg.id}
                data-tools-open={messageToolsFor === msg.id}
                data-message-role={msg.role}
                data-excluded-context={msg.excludedFromContext ? "true" : undefined}
                className={`${isUser ? "chat-message player-message anim-msg-enter" : "chat-message anim-msg-enter"}${msg.excludedFromContext ? " opacity-55" : ""}`}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && messageToolsFor === msg.id) {
                    setMessageToolsFor(null);
                    event.currentTarget.querySelector<HTMLButtonElement>(".message-more")?.focus();
                  }
                }}
              >
                <div className="message-heading flex flex-wrap items-center justify-between gap-x-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={showMessage}
                      className={isUser ? "message-author player-author" : "message-author"}
                      aria-label={t("查看 " + displayName + " 的消息与头像", "View message and avatar for " + displayName)}
                    >
                      {!isUser && showSpeakerAvatar && (
                        <SmallAvatar assetId={speakerCard?.avatarAssetId} name={displayName}
                          isWorld={speakerCard?.cardKind === "world"} size="message" />
                      )}
                      <span className="wrap-anywhere">{displayName}</span>
                    </button>
                    {!isUser && speakerCard?.cardKind === "world" && (
                      <span className="t-meta text-[var(--muted)]">{t("旁白", "Narrator")}</span>
                    )}
                    <span className="t-meta shrink-0 text-[var(--muted)]">#{msg.seq + 1}</span>
                    {msg.excludedFromContext && (
                      <span
                        className="t-meta shrink-0 px-1.5 py-0.5 rounded-full"
                        style={{ background: "var(--surface-2)", color: "var(--muted)" }}
                      >
                        {t("已忽略", "Hidden")}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="message-more message-action"
                    aria-label={t("更多消息操作", "More message actions")}
                    aria-expanded={messageToolsFor === msg.id}
                    aria-controls={"message-tools-" + msg.id}
                    onClick={() => setMessageToolsFor(current => current === msg.id ? null : msg.id)}
                  >
                    <MoreHorizontal className="size-4" />
                  </button>
                  <div
                    id={"message-tools-" + msg.id}
                    role="group"
                    aria-label={t("消息操作", "Message actions")}
                    className="message-tools"
                    onClick={event => {
                      if ((event.target as Element).closest("button")) setMessageToolsFor(null);
                    }}
                  >
                    {!isUser && msg.seq > 0 && (
                      <button
                        type="button"
                        disabled={isStreaming}
                        onClick={() => onRegenerateMessage(msg.id)}
                        className="message-action"
                        style={{ color: "var(--text-2)" }}
                        title={t("重写", "Regenerate")}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{t("重写", "Regenerate")}</span>
                      </button>
                    )}

                    {!isUser && onContinueMessage && (
                      <button
                        type="button"
                        disabled={isStreaming}
                        onClick={() => onContinueMessage(msg.id)}
                        className="message-action"
                        style={{ color: "var(--text-2)" }}
                        title={t("紧接末尾续写", "Continue reply")}
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{t("续写", "Continue")}</span>
                      </button>
                    )}

                    {onToggleExcludeMessage && (
                      <button
                        type="button"
                        onClick={() => onToggleExcludeMessage(msg.id)}
                        className="message-action"
                        style={{ color: msg.excludedFromContext ? "var(--accent)" : "var(--text-2)" }}
                        title={msg.excludedFromContext ? t("恢复发给模型", "Include in context") : t("不发给模型", "Exclude from context")}
                      >
                        {msg.excludedFromContext ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        <span>{msg.excludedFromContext ? t("恢复", "Show") : t("忽略", "Ignore")}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(activeSwipe.content).catch(() => {});
                      }}
                      className="message-action"
                      style={{ color: "var(--text-2)" }}
                      title={t("复制全文", "Copy message")}
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{t("复制", "Copy")}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingMsgId(msg.id);
                        setEditBuffer(activeSwipe.content);
                      }}
                      className="message-action"
                      style={{ color: "var(--text-2)" }}
                      title={t("编辑", "Edit")}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{t("编辑", "Edit")}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSaveCheckpoint(undefined, msg.id)}
                      className="message-action"
                      style={{ color: "var(--accent)" }}
                      title={t("存档到此处", "Save checkpoint here")}
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      <span>{t("存档", "Checkpoint")}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={showMessage}
                      className="message-action"
                      style={{ color: "var(--text-2)" }}
                      title={t("从此处新开分支", "Branch from here")}
                    >
                      <GitBranch className="w-3.5 h-3.5" />
                      <span>{t("分支", "Branch")}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onTruncateAfter(msg.id)}
                      className="message-action"
                      style={{ color: "var(--text-2)" }}
                      title={t("剪切后续消息", "Trim following messages")}
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      <span>{t("剪切", "Trim")}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteMessage(msg.id)}
                      className="message-action danger-hover"
                      style={{ color: "var(--danger)" }}
                      title={t("删除消息", "Delete message")}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t("删除", "Delete")}</span>
                    </button>
                  </div>
                </div>

                {!isUser && <ToolActivityStrip activities={activeSwipe.toolActivities} />}

                {/* Collapsible Thinking Trace */}
                {!isUser && activeSwipe.thinking && (
                  <ThinkingBlock thinking={activeSwipe.thinking} />
                )}

                {/* Collapsible <!-- ... --> Hidden Reasoning Block */}
                {!isUser && transformed.hiddenNotes.length > 0 && (
                  <HiddenNotesBlock notes={transformed.hiddenNotes} />
                )}

                {/* Content or Inline Editor */}
                {isEditing ? (
                  <div className="space-y-2">
                    <textarea
                      value={editBuffer}
                      onChange={(e) => setEditBuffer(e.target.value)}
                      rows={8}
                      className="atelier-input w-full p-3 t-body"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingMsgId(null)}
                        className="atelier-btn px-3 py-1.5 t-body"
                      >
                        <X className="w-3.5 h-3.5" /> {t("取消", "Cancel")}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onEditMessage(msg.id, editBuffer);
                          setEditingMsgId(null);
                        }}
                        className="atelier-btn atelier-btn-primary px-3 py-1.5 t-body"
                      >
                        <Check className="w-3.5 h-3.5" /> {t("保存修改", "Save changes")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className={isUser ? "novel-prose player-prose" : "novel-prose"}>
                      {renderNovelParagraphs(transformed.cleanNarrative)}
                    </div>

                    {!isUser && <WebCitationsList citations={activeSwipe.webCitations} />}

                    {/* One-Tap Action Choices (extracted from numbered RPG options) */}
                    {!isUser && isLastMessage && !isStreaming && transformed.actionChoices.length > 0 && (
                      <div className="mt-4">
                        <p className="t-meta text-[var(--muted)]">
                          {t("快捷行动 · 轻点发送，长按编辑", "Quick actions · Tap to send, hold to edit")}
                        </p>
                        <ol className="mt-1">
                          {transformed.actionChoices.map((choice, cIdx) => {
                            const editChoice = () => {
                              setChoiceDraft(choice);
                              setChatDialog("choice");
                            };
                            return (
                              <li key={cIdx} className="flex items-start gap-1">
                                <button
                                  type="button"
                                  {...choicePress.bind<HTMLButtonElement>(editChoice)}
                                  onClick={(event) => {
                                    if (!choicePress.consumeClick(event)) handleSubmit(choice);
                                  }}
                                  className="action-choice min-w-0 flex-1 select-none text-left py-2 min-h-10 t-body cursor-pointer"
                                >
                                  <span aria-hidden="true" className="mr-2">—</span>{choice}
                                </button>
                                <button type="button" className="message-action shrink-0" onClick={editChoice}
                                  aria-label={t(`编辑行动 ${cIdx + 1}`, `Edit action ${cIdx + 1}`)}>
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    )}

                    {/* Shadow DOM Isolated Collapsible State Panel */}
                    {!isUser && transformed.stateBlocks.length > 0 && (
                      <ShadowStatePanel blocks={transformed.stateBlocks} />
                    )}
                  </>
                )}

                {!isUser && msg.swipes.length > 1 && (
                  <div
                    className="message-swipes flex items-center justify-end gap-1 t-meta tabular-nums text-[var(--muted)]"
                  >
                    <button
                      type="button"
                      onClick={() => onSwipe(msg.id, -1)}
                      className="message-action"
                      title={t("上一个版本", "Previous version")}
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-1 tabular-nums">
                      {msg.activeSwipeIndex + 1} / {msg.swipes.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSwipe(msg.id, 1)}
                      className="message-action"
                      title={t("下一个版本", "Next version")}
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Per-message usage and cost */}
                {!isUser && showMessageCostBar && activeSwipe.usage && (
                  <MessageCostBar
                    rawUsage={activeSwipe.usage}
                    displayCurrency={displayCurrency}
                    currencyRates={currencyRates}
                    modelPriceTable={modelPriceTable}
                  />
                )}

                {!isUser && activeSwipe.routedModel && (
                  <p
                    data-routed-model="true"
                    className="t-meta mt-2 wrap-anywhere"
                    style={{ color: "var(--muted)" }}
                  >
                    智能分流 · {activeSwipe.routedModel}
                    {activeSwipe.routedReason && <span>（{activeSwipe.routedReason}）</span>}
                  </p>
                )}
              </article>
            );
          })}

          {/* Live narrative */}
          {isStreaming && (
            <article
              data-live-streaming-card="true"
              className="chat-message anim-msg-enter"
            >
              <div className="message-heading flex flex-wrap items-center justify-between gap-2">
                <span className="message-author">
                  <span>{streamingSpeakerName || card.name}</span>
                </span>
                <span className="t-meta tabular-nums text-[var(--muted)]">
                  {streamingText.length > 0
                    ? `流式输出中 · ${elapsedSec.toFixed(1)}s · ${streamingText.length} 字`
                    : streamingThinking.length > 0
                    ? `模型思考中 · ${elapsedSec.toFixed(1)}s · ${streamingThinking.length} 字`
                    : `正在连接并等待首字 · ${elapsedSec.toFixed(1)}s`}
                </span>
              </div>

              <ToolActivityStrip activities={streamingToolActivities} />

              {streamingThinking && <ThinkingBlock thinking={streamingThinking} live />}

              {streamingText ? (
                (() => {
                  const liveTrans = transformMessageForDisplay(streamingText, regexScripts);
                  return (
                    <>
                      {liveTrans.hiddenNotes.length > 0 && (
                        <HiddenNotesBlock notes={liveTrans.hiddenNotes} />
                      )}
                      {liveTrans.cleanNarrative.trim() && (
                        <div className="novel-prose" data-live="true">
                          {renderNovelParagraphs(liveTrans.cleanNarrative)}
                        </div>
                      )}
                      {liveTrans.stateBlocks.length > 0 && <ShadowStatePanel blocks={liveTrans.stateBlocks} />}
                    </>
                  );
                })()
              ) : (
                <div className="space-y-2 py-1" aria-label="模型正在响应">
                  <div className="h-3 rounded-full anim-shimmer w-4/5" />
                  <div className="h-3 rounded-full anim-shimmer w-3/5" />
                  <div className="t-note pt-1" style={{ color: "var(--muted)" }}>
                    {elapsedSec >= 12
                      ? "响应时间稍长（大模型首字或思考阶段较慢），可继续等待或点右下角「停止」中止。"
                      : "请求已发出，正在等待模型返回首字…"}
                  </div>
                </div>
              )}
            </article>
          )}

          {/* Persistent Inline Error Card (never disappears silently!) */}
          {!isStreaming && lastGenError && (
            <div
              data-gen-error-card="true"
              className="rounded-2xl border p-4 space-y-2.5"
              style={{
                background: "rgba(225,29,72,0.06)",
                borderColor: "rgba(225,29,72,0.3)",
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 t-note font-semibold" style={{ color: "var(--danger)" }}>
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>本次 AI 请求未成功（{lastGenError.time}）</span>
                </div>
                {onDismissGenError && (
                  <button
                    type="button"
                    onClick={onDismissGenError}
                    className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
                    style={{ color: "var(--muted)" }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="t-meta-detail" style={{ color: "var(--muted)" }}>
                调用模型：{lastGenError.model}
                {activeApiPreset?.openRouterPureLock ? " · 当前开启了纯净节点锁" : ""}
              </div>
              <div
                className="t-note break-words whitespace-pre-wrap"
                style={{ color: "var(--text)" }}
              >
                {lastGenError.message}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {onRetryLastTurn && (
                  <button
                    type="button"
                    onClick={onRetryLastTurn}
                    className="atelier-btn atelier-btn-primary px-3 py-1.5 t-body"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> 重新生成
                  </button>
                )}
                {activeApiPreset?.openRouterPureLock && onDisablePureLockAndRetry && (
                  <button
                    type="button"
                    onClick={onDisablePureLockAndRetry}
                    className="atelier-btn px-3 py-1.5 t-body"
                    style={{ borderColor: "var(--accent-border)", color: "var(--accent)" }}
                  >
                    关闭纯净节点锁并重试
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenBillingSettings}
                  className="atelier-btn px-3 py-1.5 t-body"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" /> 检查 API 设置
                </button>
              </div>
            </div>
          )}

          {/* One-Tap Recovery Pill when last message is an unanswered user message */}
          {!isStreaming &&
            !lastGenError &&
            sortedMessages.length > 0 &&
            sortedMessages[sortedMessages.length - 1].role === "user" &&
            onRetryLastTurn && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={onRetryLastTurn}
                  className="atelier-btn px-3.5 py-1.5 t-body"
                  style={{ borderColor: "var(--accent-border)", color: "var(--accent)" }}
                >
                  <RefreshCw className="w-3.5 h-3.5" /> 角色尚未回复，点此立即生成
                </button>
              </div>
            )}

        </div>
      </div>

      {/* Composer */}
      <div className="chat-composer glass-bar border-t px-3 sm:px-6 py-2 shrink-0 z-10" data-chat-composer="true">
        <div className="chat-reading-column mx-auto space-y-1">
          {/* Group Chat Speaker Selector Bar */}
          {session.isGroup && groupParticipants.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="t-note shrink-0" style={{ color: "var(--muted)" }}>
                点名接话：
              </span>
              {groupParticipants.map((member) => {
                const picked = preferredSpeakerId === member.id;
                return (
                  <div
                    key={member.id}
                    className="inline-flex items-center rounded-full border shrink-0 overflow-hidden"
                    style={{
                      background: picked ? "var(--accent-soft)" : "var(--surface)",
                      borderColor: picked ? "var(--accent-border)" : "var(--border-strong)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setPreferredSpeakerId(picked ? "" : member.id)
                      }
                      className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 t-body font-medium cursor-pointer"
                      style={{ color: picked ? "var(--accent)" : "var(--text)" }}
                      title="选中后你发消息时优先由该角色回复"
                    >
                      <SmallAvatar
                        assetId={member.avatarAssetId}
                        name={member.name}
                        isWorld={member.cardKind === "world"}
                      />
                      <span className="max-w-[105px] truncate">{member.name}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() => onTriggerGroupSpeaker(member.id)}
                      className="px-2 py-1 t-body border-l cursor-pointer hover:bg-black/5 disabled:opacity-40"
                      style={{ borderColor: "var(--border)", color: "var(--accent)" }}
                      title={`直接让「${member.name}」立即接话`}
                    >
                      发言
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="chat-input-box" data-tool-calling-enabled={toolCallingEnabled ? "true" : "false"}>
            <textarea
              ref={composerRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              rows={2}
              aria-label={t("你的下一步", "Your next move")}
              placeholder={t("写下你的下一步……", "What do you do next?")}
              className="chat-editor"
            />
            <div className="flex items-end justify-between gap-1">
              <div className="flex flex-wrap items-center min-w-0">
                <button type="button" className="composer-tool"
                  title={t("剧情控制", "Story direction")}
                  aria-label={t("剧情控制", "Story direction")}
                  onClick={() => {
                    setDirectionDraft(session.storyDirection ?? "");
                    setDialogError("");
                    setChatDialog("story");
                  }}>
                  <SlidersHorizontal className="size-[18px] shrink-0" />
                  <span className="hidden min-[380px]:inline">{t("剧情控制", "Story direction")}</span>
                  {session.storyDirection && <span className="size-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />}
                </button>
                <button type="button" className="composer-tool" title={t("模型", "Model")}
                  aria-label={t("模型", "Model")} onClick={onOpenModelPicker}>
                  <SlidersHorizontal className="size-[18px] rotate-90" />
                </button>
                {onOpenMemoryPanel && (
                  <button type="button" className="composer-tool" title={t("记忆", "Memory")}
                    aria-label={t("记忆", "Memory")} onClick={onOpenMemoryPanel}>
                    <Brain className="size-[18px]" />
                  </button>
                )}
                <button type="button" className="composer-tool" title={t("阅读设置", "Reading settings")}
                  aria-label={t("阅读设置", "Reading settings")} onClick={onOpenReadingSettings}>
                  <BookOpen className="size-[18px]" />
                </button>
                <button type="button" className="composer-tool" title={t("上下文预览", "Context preview")}
                  aria-label={t("上下文预览", "Context preview")} onClick={onToggleRight}>
                  <PanelRight className="size-[18px]" />
                </button>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  data-web-search-toggle="true"
                  disabled={!onToggleWebSearch}
                  aria-pressed={webSearchEnabled}
                  aria-label="联网"
                  title="真实联网：模型可能自行搜索真实地点与信息，再点关闭"
                  onClick={onToggleWebSearch}
                  className="composer-tool t-meta shrink-0 anim-press border disabled:opacity-50"
                  style={{
                    color: webSearchEnabled ? "var(--accent)" : "var(--muted)",
                    background: webSearchEnabled ? "var(--accent-soft)" : "transparent",
                    borderColor: webSearchEnabled ? "var(--accent-border)" : "var(--border)",
                  }}
                >
                  {webSearchEnabled && (
                    <span
                      aria-hidden="true"
                      className="size-1.5 shrink-0 rounded-full"
                      style={{ background: "var(--accent)" }}
                    />
                  )}
                  <span>联网</span>
                </button>
                {isStreaming ? (
                  <button
                    type="button"
                    onClick={onAbortStream}
                    className="composer-send composer-stop"
                    aria-label={t("停止生成", "Stop generating")}
                    title={t("停止生成", "Stop generating")}
                  >
                    <Square className="size-4 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!draft.trim()}
                    onClick={() => handleSubmit()}
                    className="composer-send"
                    aria-label={t("发送", "Send")}
                    title={t("发送", "Send")}
                  >
                    <Send className="size-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 t-meta text-[var(--muted)]">
            <div data-chat-rating-bar="true" className="flex flex-wrap items-center gap-1"
              role="group" aria-label={t("内容分级", "Content rating")}>
              {CONTENT_RATING_OPTIONS.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeContentRating(opt.id)}
                  aria-pressed={contentRating === opt.id}
                  className="composer-rating"
                  data-caution={opt.caution || undefined}
                  title={opt.desc}
                >
                  {opt.caution ? t("18+ 慎选", "18+ Caution") : opt.shortLabel}
                </button>
              ))}
            </div>
            <span className="hidden sm:inline truncate">
              {activeApiPreset?.apiKey
                ? t("节点", "Endpoint") + " · " + activeApiPreset.name
                : t("未填 API Key", "No API key")}
            </span>
          </div>
        </div>
      </div>

      {/* Modal 1: Player Self-Persona Manager ("我的扮演身份 / 玩家自设") */}
      {personaModalOpen && (
        <div
          className="modal-overlay fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 anim-fade-in"
          onClick={() => {
            setPersonaModalOpen(false);
            setEditingPersona(null);
          }}
        >
          <div
            data-persona-modal="true"
            className="modal-surface w-full max-w-md max-h-[85vh] border flex flex-col overflow-hidden anim-modal-pop"
            style={{
              background: "var(--surface)",
              borderColor: "var(--border-strong)",
              color: "var(--text)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
              style={{ borderColor: "var(--border)" }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <User className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} />
                <div className="min-w-0">
                  <div className="t-card-title truncate">
                    我的扮演身份（玩家自设 · Persona）
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPersonaModalOpen(false);
                  setEditingPersona(null);
                }}
                className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer"
                style={{ color: "var(--muted)" }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              <div
                className="p-3 rounded-xl border t-note"
                style={{
                  background: "var(--accent-soft)",
                  borderColor: "var(--accent-border)",
                  color: "var(--text)",
                }}
              >
                这里设置的是<strong>「你在故事里扮演的自己」</strong>（对应角色卡中的{" "}
                <code className="font-mono">{"{{user}}"}</code>
                ）。默认叫「旅人」，你可以随时改名、写上你的兽人种族、体型毛色或背景故事，AI 角色会据此称呼你并推进互动。
              </div>

              {personaAiMode ? (
                <PersonaAiHelper
                  activeApiPreset={activeApiPreset}
                  activePersona={activePersona}
                  currentCard={card}
                  contentRating={contentRating}
                  displayCurrency={displayCurrency}
                  currencyRates={currencyRates}
                  modelPriceTable={modelPriceTable}
                  onChangeContentRating={onChangeContentRating}
                  onSavePersona={onSavePersona}
                  onSelectPersona={onSelectPersona}
                  onClose={() => setPersonaAiMode(false)}
                />
              ) : editingPersona ? (
                <div
                  className="p-3.5 rounded-xl border space-y-3"
                  style={{
                    background: "var(--surface-2)",
                    borderColor: "var(--border-strong)",
                  }}
                >
                  <div className="t-note font-semibold">
                    {personas.some((p) => p.id === editingPersona.id)
                      ? "编辑我的自设身份"
                      : "新建我的自设身份"}
                  </div>
                  <div className="space-y-1">
                    <label className="t-note font-medium" style={{ color: "var(--text-2)" }}>
                      你的名字（AI 对你的称呼）
                    </label>
                    <input
                      value={editingPersona.name}
                      onChange={(e) =>
                        setEditingPersona({ ...editingPersona, name: e.target.value })
                      }
                      placeholder="例如：阿泽 / 旅人 / 白狼巡林官"
                      className="atelier-input w-full px-3 py-2 t-body"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="t-note font-medium" style={{ color: "var(--text-2)" }}>
                      你的种族 / 外观特征（可选）
                    </label>
                    <input
                      value={editingPersona.species || ""}
                      onChange={(e) =>
                        setEditingPersona({ ...editingPersona, species: e.target.value })
                      }
                      placeholder="例如：雪豹兽人，身高 182cm，银灰短毛，披深蓝斗篷"
                      className="atelier-input w-full px-3 py-2 t-body"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="t-note font-medium" style={{ color: "var(--text-2)" }}>
                      你的性格与背景设定（可选，注入给 AI 参考）
                    </label>
                    <textarea
                      rows={4}
                      value={editingPersona.description}
                      onChange={(e) =>
                        setEditingPersona({ ...editingPersona, description: e.target.value })
                      }
                      placeholder="例如：独自在边境行商的年轻药师，性格沉稳温和，随身背着装满草药的皮囊…"
                      className="atelier-input w-full px-3 py-2 t-body"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setEditingPersona(null)}
                      className="atelier-btn px-3 py-1.5 t-body"
                    >
                      {t("取消", "Cancel")}
                    </button>
                    <button
                      type="button"
                      disabled={!editingPersona.name.trim()}
                      onClick={() => {
                        const saved: Persona = {
                          ...editingPersona,
                          name: editingPersona.name.trim(),
                          species: (editingPersona.species || "").trim(),
                          description: editingPersona.description.trim(),
                          updatedAt: Date.now(),
                        };
                        onSavePersona(saved);
                        onSelectPersona(saved.id);
                        setEditingPersona(null);
                      }}
                      className="atelier-btn atelier-btn-primary px-3 py-1.5 t-body"
                    >
                      <Check className="w-3.5 h-3.5" /> 保存并使用此身份
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    {personas.map((p) => {
                      const isActive = p.id === activePersona?.id;
                      return (
                        <div
                          key={p.id}
                          className="p-3 rounded-xl border transition-colors"
                          style={{
                            background: isActive ? "var(--accent-soft)" : "var(--surface-2)",
                            borderColor: isActive ? "var(--accent-border)" : "var(--border)",
                          }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectPersona(p.id);
                                setPersonaModalOpen(false);
                              }}
                              className="flex-1 text-left min-w-0 cursor-pointer"
                            >
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="t-note font-semibold">{p.name}</span>
                                {isActive && (
                                  <span
                                    className="t-meta px-1.5 py-0.5 rounded-full font-medium"
                                    style={{ background: "var(--accent)", color: "#fff" }}
                                  >
                                    当前使用中
                                  </span>
                                )}
                                {p.species && (
                                  <span
                                    className="t-meta px-1.5 py-0.5 rounded-full"
                                    style={{
                                      background: "var(--surface)",
                                      color: "var(--text-2)",
                                    }}
                                  >
                                    {p.species}
                                  </span>
                                )}
                              </div>
                              <div
                                className="t-note mt-1 line-clamp-2"
                                style={{ color: "var(--muted)" }}
                              >
                                {p.description || "暂无额外自设描述（点击右侧编辑可补充你的外观与背景）"}
                              </div>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => setEditingPersona({ ...p })}
                                className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer"
                                style={{ color: "var(--text-2)" }}
                                title="编辑此自设"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {!p.isDefault && personas.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => onDeletePersona(p.id)}
                                  className="p-1.5 rounded-lg danger-hover cursor-pointer"
                                  style={{ color: "var(--danger)" }}
                                  title="删除此自设"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-chat-persona-ai-btn="true"
                      onClick={() => setPersonaAiMode(true)}
                      className="atelier-btn atelier-btn-primary py-2.5 t-body justify-center"
                    >
                      <PenLine className="w-3.5 h-3.5" /> AI 辅助生成自设
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingPersona({
                          id: makeId("persona"),
                          name: "",
                          species: "",
                          description: "",
                          updatedAt: Date.now(),
                        })
                      }
                      className="atelier-btn py-2.5 t-body justify-center"
                      style={{ borderColor: "var(--accent-border)", color: "var(--accent)" }}
                    >
                      <Plus className="w-3.5 h-3.5" /> 手动新建自设
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Story Checkpoints (Save / Load / Branch) + New Chat + End Chat */}
      {checkpointModalOpen && (
        <div
          className="modal-overlay fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 anim-fade-in"
          onClick={() => setCheckpointModalOpen(false)}
        >
          <div
            data-checkpoint-modal="true"
            className="modal-surface w-full max-w-md max-h-[85vh] border flex flex-col overflow-hidden anim-modal-pop"
            style={{
              background: "var(--surface)",
              borderColor: "var(--border-strong)",
              color: "var(--text)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
              style={{ borderColor: "var(--border)" }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Bookmark className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} />
                <span className="t-card-title truncate">
                  剧情存档与对话管理
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCheckpointModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer"
                style={{ color: "var(--muted)" }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Quick Chat Lifecycle Controls */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-new-chat-btn="true"
                  onClick={() => {
                    setCheckpointModalOpen(false);
                    onNewChat();
                  }}
                  className="atelier-btn atelier-btn-primary py-2.5 px-3 t-body justify-center"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" /> 新开一局对话
                </button>
                {confirmEndChat ? (
                  <button
                    type="button"
                    data-confirm-end-chat-btn="true"
                    onClick={() => {
                      setConfirmEndChat(false);
                      setCheckpointModalOpen(false);
                      onEndChat();
                    }}
                    className="atelier-btn py-2.5 px-3 t-body justify-center font-semibold"
                    style={{
                      background: "var(--danger)",
                      borderColor: "var(--danger)",
                      color: "#ffffff",
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" /> 确认结束并关闭
                  </button>
                ) : (
                  <button
                    type="button"
                    data-end-chat-btn="true"
                    onClick={() => setConfirmEndChat(true)}
                    className="atelier-btn py-2.5 px-3 t-body justify-center"
                    style={{
                      borderColor: "rgba(225,29,72,0.35)",
                      color: "var(--danger)",
                    }}
                  >
                    <LogOut className="w-3.5 h-3.5" /> 结束当前对话
                  </button>
                )}
              </div>

              {/* Save Current Progress Checkpoint */}
              <div
                className="p-3 rounded-xl border space-y-2"
                style={{
                  background: "var(--surface-2)",
                  borderColor: "var(--border)",
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="t-note font-semibold">保存当前进度为存档点</span>
                  <span className="t-meta-detail" style={{ color: "var(--muted)" }}>
                    当前共 {sortedMessages.length} 楼
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    value={cpNameInput}
                    onChange={(e) => setCpNameInput(e.target.value)}
                    placeholder="可选名称，如：山谷抉择前 / 表白前夕"
                    className="atelier-input flex-1 px-2.5 py-1.5 t-body"
                  />
                  <button
                    type="button"
                    data-save-checkpoint-btn="true"
                    disabled={sortedMessages.length === 0}
                    onClick={() => {
                      onSaveCheckpoint(cpNameInput.trim() || undefined);
                      setCpNameInput("");
                    }}
                    className="atelier-btn atelier-btn-primary px-3 py-1.5 t-body shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" /> 存档
                  </button>
                </div>
                <div className="t-meta" style={{ color: "var(--muted)" }}>
                  提示：你也可以直接点击任意一条消息右上角的书签图标，将该楼之前的进度存为存档点。
                </div>
              </div>

              {/* Saved Checkpoints List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="t-note font-semibold">
                    本场已保存存档（{session.checkpoints?.length || 0}）
                  </span>
                </div>

                {!(session.checkpoints && session.checkpoints.length > 0) ? (
                  <div
                    className="p-4 rounded-xl border text-center t-note"
                    style={{
                      background: "var(--surface-2)",
                      borderColor: "var(--border)",
                      color: "var(--muted)",
                    }}
                  >
                    {t("还没有存档。存档后可返回该节点或新开分支。", "No saves yet. Save a point to return to it or start a branch.")}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {session.checkpoints
                      .slice()
                      .sort((a, b) => b.createdAt - a.createdAt)
                      .map((cp) => {
                        const isConfirming = confirmLoadCpId === cp.id;
                        return (
                          <div
                            key={cp.id}
                            className="p-3 rounded-xl border space-y-2"
                            style={{
                              background: "var(--surface-2)",
                              borderColor: "var(--border)",
                            }}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="t-note font-semibold truncate">{cp.name}</div>
                                <div
                                  className="t-meta mt-0.5"
                                  style={{ color: "var(--muted)" }}
                                >
                                  共 {cp.messageCount} 楼 ·{" "}
                                  {new Date(cp.createdAt).toLocaleString()}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => onDeleteCheckpoint(cp.id)}
                                className="p-1 rounded-lg danger-hover cursor-pointer shrink-0"
                                style={{ color: "var(--danger)" }}
                                title="删除此存档"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            {cp.previewText && (
                              <div
                                className="t-note line-clamp-2"
                                style={{ color: "var(--text-2)" }}
                              >
                                {cp.previewText}
                              </div>
                            )}
                            <div className="flex items-center gap-2 pt-0.5">
                              {isConfirming ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmLoadCpId(null);
                                    setCheckpointModalOpen(false);
                                    onLoadCheckpoint(cp.id);
                                  }}
                                  className="atelier-btn atelier-btn-primary px-2.5 py-1 t-body"
                                >
                                  <RotateCcw className="w-3 h-3" /> 确认覆盖当前进度并读档
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmLoadCpId(cp.id)}
                                  className="atelier-btn px-2.5 py-1 t-body"
                                  style={{
                                    borderColor: "var(--accent-border)",
                                    color: "var(--accent)",
                                  }}
                                >
                                  <RotateCcw className="w-3 h-3" /> 读档回此处
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setCheckpointModalOpen(false);
                                  onBranchFromCheckpoint(cp.id);
                                }}
                                className="atelier-btn px-2.5 py-1 t-body"
                              >
                                <GitBranch className="w-3 h-3" /> 从存档开分支
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
