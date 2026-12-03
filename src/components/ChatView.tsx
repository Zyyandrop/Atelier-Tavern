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
  EyeOff,
  GitBranch,
  Globe2,
  Image as ImageIcon,
  Languages,
  Loader2,
  Lock,
  LogOut,
  Menu,
  MessageSquarePlus,
  PanelLeftOpen,
  PanelRight,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Scissors,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  User,
  Users,
  Wallet,
  Wand2,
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
  ThemeMode,
  TokenUsage,
} from "../types/models";
import { makeId } from "../db/database";
import { CONTENT_RATING_OPTIONS } from "../engine/content-rating";
import { isSealedCard } from "../engine/card-crypto";
import { getArchiveCandidateMessages, normalizeSessionMemory } from "../engine/memory-utils";
import { useChatAppearance } from "../hooks/useChatAppearance";
import { useLongPress } from "../hooks/useLongPress";
import { ChatBackgroundDialog } from "./ChatBackgroundDialog";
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
import type { OpenRouterCreditsInfo } from "../engine/platform-http";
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
  theme: ThemeMode;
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
  onOpenBillingSettings: () => void;
  onRefreshCredits: () => void;
  onGoDiscover?: () => void;
  onGoStudio?: () => void;
  onOpenFbMigrate?: () => void;
  onImportFiles?: (files: FileList) => void;
}

const SmallAvatar: React.FC<{ assetId?: string; name: string; isWorld?: boolean }> = ({
  assetId,
  name,
  isWorld,
}) => {
  const url = useAssetUrl(assetId);
  if (url) {
    return (
      <img
        src={url}
        alt={name}
        className="w-6 h-6 rounded-full object-cover shrink-0 border"
        style={{ borderColor: "var(--border)" }}
      />
    );
  }
  return (
    <div
      className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold shrink-0"
      style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
    >
      {isWorld ? <Globe2 className="w-3 h-3" /> : name.slice(0, 1)}
    </div>
  );
};

function renderNovelParagraphs(text: string): React.ReactNode {
  const blocks = text.split(/\n\n+/).filter((b) => b.trim().length > 0);
  return blocks.map((block, idx) => {
    const trimmed = block.trim();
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
            <figcaption className="text-[11px] mt-1" style={{ color: "var(--muted)" }}>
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
                className="px-1.5 py-0.5 rounded text-[13px]"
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

const ThinkingBlock: React.FC<{ thinking: string; live?: boolean }> = ({
  thinking,
  live = false,
}) => {
  const [open, setOpen] = useState(live);
  if (!thinking.trim()) return null;
  return (
    <div
      className="mb-2.5 rounded-xl border text-xs"
      style={{
        background: "var(--surface-2)",
        borderColor: "var(--border)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-1.5 cursor-pointer select-none"
        style={{ color: "var(--muted)" }}
      >
        <span className="inline-flex items-center gap-1.5">
          <Brain className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
          <span>{live ? "正在深度思考…" : `思考过程（${thinking.length} 字）`}</span>
        </span>
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>
      {open && (
        <div
          className="px-3 pb-2.5 pt-1.5 border-t whitespace-pre-wrap leading-relaxed font-mono text-[11.5px] max-h-60 overflow-y-auto"
          style={{ borderColor: "var(--border)", color: "var(--text-2)" }}
        >
          {thinking}
        </div>
      )}
    </div>
  );
};

const HiddenNotesBlock: React.FC<{ notes: ExtractedHiddenNote[] }> = ({ notes }) => {
  const [open, setOpen] = useState(false);
  if (!notes.length) return null;
  return (
    <div
      className="mb-2.5 rounded-xl border text-xs"
      style={{
        background: "var(--surface-2)",
        borderColor: "var(--border)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-1.5 cursor-pointer select-none"
        style={{ color: "var(--muted)" }}
      >
        <span className="inline-flex items-center gap-1.5">
          <EyeOff className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
          <span>
            {notes.length === 1 ? notes[0].label : `隐藏后台推演（${notes.length} 块）`}
          </span>
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full"
            style={{ background: "var(--surface)", color: "var(--muted)" }}
          >
            已隐藏
          </span>
        </span>
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
      </button>
      {open && (
        <div
          className="px-3 pb-2.5 pt-2 border-t space-y-2 max-h-64 overflow-y-auto"
          style={{ borderColor: "var(--border)" }}
        >
          {notes.map((n, i) => (
            <pre
              key={i}
              className="m-0 whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed"
              style={{ color: "var(--text-2)" }}
            >
              {n.content}
            </pre>
          ))}
        </div>
      )}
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
        className="w-full text-left font-mono text-[10.5px] leading-relaxed tabular-nums tracking-tight cursor-pointer transition-opacity hover:opacity-100 opacity-85 flex flex-wrap items-center gap-x-1.5 gap-y-0.5"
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
          className="absolute bottom-full left-0 mb-2 z-30 w-72 max-w-[88vw] rounded-2xl border p-3 shadow-xl text-[11px] space-y-2"
          style={{
            background: "var(--glass-strong)",
            borderColor: "var(--border-strong)",
            backdropFilter: "blur(20px)",
            WebkitBackdropFilter: "blur(20px)",
            color: "var(--text)",
          }}
        >
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b" style={{ borderColor: "var(--border)" }}>
            <span className="font-semibold text-[11.5px]">本轮计费与路由拆解</span>
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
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

          <div className="space-y-1 font-mono tabular-nums">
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

          <div className="pt-1.5 border-t space-y-1 font-mono tabular-nums" style={{ borderColor: "var(--border)" }}>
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
  theme,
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
  useEffect(() => {
    setChatDialog(null);
    setMessageInfo(undefined);
  }, [session?.id]);
  const emptyImportInputRef = useRef<HTMLInputElement | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editBuffer, setEditBuffer] = useState("");
  const [preferredSpeakerId, setPreferredSpeakerId] = useState<string>("");
  const [sessionCostOpen, setSessionCostOpen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [personaModalOpen, setPersonaModalOpen] = useState(false);
  const [personaAiMode, setPersonaAiMode] = useState(false);
  const [editingPersona, setEditingPersona] = useState<Persona | null>(null);
  const [checkpointModalOpen, setCheckpointModalOpen] = useState(false);
  const [cpNameInput, setCpNameInput] = useState("");
  const [confirmLoadCpId, setConfirmLoadCpId] = useState<string | null>(null);
  const [confirmEndChat, setConfirmEndChat] = useState(false);
  const sessionCostRef = useRef<HTMLDivElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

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
    if (!sessionCostOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (sessionCostRef.current && !sessionCostRef.current.contains(e.target as Node)) {
        setSessionCostOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [sessionCostOpen]);

  const sessionBilling = useMemo(
    () => computeSessionBillingSummary(messages, modelPriceTable),
    [messages, modelPriceTable]
  );

  const cardMap = useMemo(() => new Map(allCards.map((c) => [c.id, c])), [allCards]);
  const avatarUrl = useAssetUrl(card?.avatarAssetId);
  const defaultBgUrl = useAssetUrl(card?.backgroundAssetId);
  const bgUrl = customUrl || defaultBgUrl;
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

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [sortedMessages.length, isStreaming, Boolean(lastGenError)]);

  const handleSubmit = (overrideText?: string) => {
    const trimmed = (overrideText ?? draft).trim();
    if (!trimmed || isStreaming) return;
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
            <span className="text-sm font-semibold">Atelier Tavern · 纯净空白</span>
          </div>
          <button
            type="button"
            onClick={onOpenBillingSettings}
            className="atelier-btn px-2.5 py-1.5 text-xs"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>OpenRouter 设置</span>
          </button>
        </header>

        <div className="flex-1 flex flex-col items-center justify-center p-6 pb-24 text-center">
          <div className="max-w-md w-full space-y-5">
            <div className="space-y-1.5">
              <div className="text-base font-semibold">当前暂无角色卡与会话</div>
              <p className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
                零内置预设 · 数据仅存本机。去 Furry 广场挑卡、导入你的本地卡，或从零创作新角色。
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={onGoDiscover}
                className="atelier-btn atelier-btn-primary py-2.5 px-3 text-xs justify-center"
              >
                <Sparkles className="w-3.5 h-3.5" /> 去 Furry 广场
              </button>
              <button
                type="button"
                onClick={onOpenFbMigrate}
                className="atelier-btn py-2.5 px-3 text-xs justify-center"
                style={{ borderColor: "var(--accent-border)", color: "var(--accent)" }}
              >
                FB → TA 迁移
              </button>
              <button
                type="button"
                onClick={() => emptyImportInputRef.current?.click()}
                className="atelier-btn py-2.5 px-3 text-xs justify-center"
              >
                导入本地卡
              </button>
              <button
                type="button"
                onClick={onGoStudio}
                className="atelier-btn py-2.5 px-3 text-xs justify-center"
              >
                从零创作卡
              </button>
            </div>

            <input
              ref={emptyImportInputRef}
              type="file"
              accept=".png,.json,.charx"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length && onImportFiles) {
                  onImportFiles(e.target.files);
                  e.target.value = "";
                }
              }}
            />

            <button
              type="button"
              onClick={onOpenBillingSettings}
              className="text-xs hover:underline cursor-pointer"
              style={{ color: "var(--accent)" }}
            >
              前往「设置 → API 与计费」填入你的 OpenRouter Key →
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-w-0 h-full flex flex-col relative overflow-hidden">
      {bgUrl && (appearance?.enabled ?? true) && (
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
            <div className="space-y-1 text-xs min-w-0">
              <p className="font-semibold break-words">{messageInfo.name}</p>
              <p>{details.role === "user" ? t("玩家", "Player") : details.role === "system" ? t("系统消息", "System") : t("角色", "Character")}</p>
              <time dateTime={new Date(details.createdAt).toISOString()}>
                {new Date(details.createdAt).toLocaleString()}
              </time>
              <p>{t(`第 ${details.seq + 1} 条 · 回复版本 ${details.activeSwipeIndex + 1}/${details.swipes.length}`,
              `Message ${details.seq + 1} · Version ${details.activeSwipeIndex + 1}/${details.swipes.length}`)}</p>
              {!infoAvatarUrl && <p>{t("暂无图片头像", "No profile image")}</p>}
            </div>
          </div>
          <button type="button" disabled={isStreaming || dialogBusy} className="atelier-btn mt-3 px-3 py-2 text-xs"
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
          {dialogError && <p role="alert" className="mt-2 text-xs">{dialogError}</p>}
          {detailSwipe && <p className="mt-4 whitespace-pre-wrap break-words text-sm">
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
              className="atelier-input w-full resize-y px-3 py-2 text-sm" />
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="atelier-btn px-3 py-2 text-xs" onClick={() => setChatDialog(null)}>
                {t("取消", "Cancel")}
              </button>
              <button type="submit" className="atelier-btn atelier-btn-primary px-3 py-2 text-xs"
                disabled={!choiceDraft.trim() || isStreaming}>{t("发送自定义行动", "Send custom action")}</button>
            </div>
          </form>
        </ChatDialog>
      )}

      {chatDialog === "story" && (
        <ChatDialog title={t("剧情控制", "Story direction")} onClose={() => setChatDialog(null)}>
          <div className="space-y-3">
            <p className="text-xs">{t(
              "写下你希望剧情怎么发展。AI 会结合已有剧情继续写。这条要求只作用于当前对话，清空并保存即可取消。",
              "Describe how the story should develop. The AI will use the existing story as context. This applies to this chat until you clear it."
            )}</p>
            <textarea autoFocus aria-label={t("续写要求", "Writing guidance")} value={directionDraft} rows={5}
              maxLength={4000} onChange={(event) => setDirectionDraft(event.currentTarget.value)}
              placeholder={t("例如：先让两人找到线索，暂时保留幕后人物的身份。", "For example: Have them discover a clue, but keep the culprit's identity hidden.")}
              className="atelier-input w-full resize-y px-3 py-2 text-sm" />
            {dialogError && <p role="alert" className="text-xs" style={{ color: "var(--danger)" }}>{dialogError}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              {[false, true].map((continueStory) => (
                <button key={String(continueStory)} type="button" className={`atelier-btn px-3 py-2 text-xs ${continueStory ? "atelier-btn-primary" : ""}`}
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

      {/* Top Glass Header */}
      <header className="glass-bar border-b px-2.5 sm:px-5 py-2.5 flex items-center justify-between gap-1.5 sm:gap-2 z-20 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
          {onBackToChatList ? (
            <button
              type="button"
              data-back-chat-list-btn="true"
              onClick={onBackToChatList}
              className="p-1.5 -ml-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer shrink-0"
              style={{ color: "var(--text-2)" }}
              title="返回 AI 聊天列表"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenMobileSidebar}
              className="lg:hidden p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer shrink-0"
              style={{ color: "var(--text-2)" }}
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
              className="hidden sm:flex w-9 h-9 rounded-xl items-center justify-center shrink-0 border"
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
              className="hidden sm:block w-9 h-9 rounded-xl object-cover shrink-0 border"
              style={{ borderColor: "var(--border)" }}
            />
          ) : (
            <div
              className="hidden sm:flex w-9 h-9 rounded-xl items-center justify-center text-sm font-semibold shrink-0"
              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
            >
              {card.name.slice(0, 1)}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-semibold truncate">
                {session.isGroup ? session.title : card.name}
              </h1>
              {!session.isGroup && isSealedCard(card) && (
                <span
                  data-chat-sealed-badge="true"
                  className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                  style={{
                    background: "var(--accent-soft)",
                    color: "var(--accent)",
                    border: "1px solid var(--accent-border)",
                  }}
                  title="Lv.1 作者保护卡（核心设定与世界书已加密，仅限本地游玩）"
                >
                  <Lock className="w-2.5 h-2.5" /> 保护卡
                </span>
              )}
              {session.branchLabel && (
                <span
                  className="hidden sm:inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                  style={{ background: "var(--surface-2)", color: "var(--muted)" }}
                >
                  <GitBranch className="w-2.5 h-2.5" /> {session.branchLabel}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--muted)" }}>
              <button
                type="button"
                data-persona-trigger="true"
                onClick={() => {
                  setEditingPersona(null);
                  setPersonaAiMode(false);
                  setPersonaModalOpen(true);
                }}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 -ml-1.5 rounded-md hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer transition-colors max-w-full"
                style={{ color: "var(--text-2)" }}
                title="点击管理「我在故事里扮演的身份」（玩家自设 / Persona）"
              >
                <User className="w-3 h-3 shrink-0" style={{ color: "var(--accent)" }} />
                <span className="truncate font-medium">
                  我：{activePersona?.name || "旅人"}
                </span>
                <ChevronDown className="w-2.5 h-2.5 shrink-0 opacity-60" />
              </button>
              {session.isGroup && (
                <span className="hidden sm:inline truncate">
                  · {(session.memberCardIds || []).length} 角色 +{" "}
                  {(session.worldCardIds || []).length} 大世界
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right Quick Controls: Session Cost Pill + Quick Top-Up + Model Pill + Bookmark + CN Lossless + Workbench */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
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
              className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-1.5 rounded-full text-[11px] font-mono tabular-nums border cursor-pointer transition-colors"
              style={{
                background: sessionCostOpen ? "var(--accent-soft)" : "var(--surface)",
                borderColor: sessionCostOpen ? "var(--accent-border)" : "var(--border)",
                color: sessionBilling.turns > 0 ? "var(--text-2)" : "var(--muted)",
              }}
              title="点击查看本场对话累计 Token、缓存命中率与账号余额"
            >
              <span className="hidden sm:inline">本场</span>
              <span className="font-medium">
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
                className="fixed left-3 right-3 top-14 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 z-40 sm:w-72 rounded-2xl border p-3.5 shadow-xl text-xs space-y-2.5 anim-popover-drop"
                style={{
                  background: "var(--glass-strong)",
                  borderColor: "var(--border-strong)",
                  backdropFilter: "blur(20px)",
                  WebkitBackdropFilter: "blur(20px)",
                  color: "var(--text)",
                }}
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: "var(--border)" }}>
                  <span className="font-semibold">本场对话累计统计</span>
                  <span className="text-[11px] font-mono" style={{ color: "var(--muted)" }}>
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
                  <div className="font-mono text-[11px] tabular-nums" style={{ color: "var(--muted)" }}>
                    {formatMoney(sessionBilling.totalCostUsd, "USD", currencyRates, {
                      estimated: sessionBilling.hasEstimated,
                    })}{" "}
                    USD
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
                  <div
                    className="p-2 rounded-xl border"
                    style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                  >
                    <div className="text-[10px]" style={{ color: "var(--muted)" }}>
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
                    <div className="text-[10px]" style={{ color: "var(--muted)" }}>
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
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span style={{ color: "var(--muted)" }}>综合缓存省钱估算</span>
                    <span style={{ color: "var(--success)" }}>
                      输入约省 {sessionBilling.estimatedSavedPct}%
                    </span>
                  </div>
                )}

                {Object.keys(sessionBilling.providerCounts).length > 0 && (
                  <div className="space-y-1 pt-1.5 border-t" style={{ borderColor: "var(--border)" }}>
                    <div className="text-[10.5px]" style={{ color: "var(--muted)" }}>
                      实际路由节点分布
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(sessionBilling.providerCounts).map(([prov, count]) => (
                        <span
                          key={prov}
                          className="inline-flex items-center gap-1 text-[10.5px] font-mono px-2 py-0.5 rounded-full border"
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
                          <div className="flex items-center gap-1.5 min-w-0 font-mono text-[11px] tabular-nums">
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
                                className="text-[9.5px] px-1 py-0.2 rounded-full"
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
                          <span className="text-[11px] truncate" style={{ color: "var(--muted)" }}>
                            {creditsLoading
                              ? "余额查询中…"
                              : activeApiPreset?.apiKey.trim()
                              ? "OpenRouter 账户"
                              : "填 Key 可查余额"}
                          </span>
                        )
                      ) : (
                        <span className="text-[11px] truncate" style={{ color: "var(--text-2)" }}>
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
                        className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg text-[11px] font-medium shrink-0 transition-colors hover:opacity-90"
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
                  <span className="text-[10px]" style={{ color: "var(--muted)" }}>
                    {sessionBilling.hasEstimated ? "含本地单价估算 (~)" : "OpenRouter 真实账单"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSessionCostOpen(false);
                      onOpenBillingSettings();
                    }}
                    className="text-[11px] font-medium cursor-pointer hover:underline"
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
              className="hidden md:inline-flex items-center gap-1 px-2 py-1.5 rounded-full text-[11px] font-mono tabular-nums border transition-colors hover:border-[var(--accent)]"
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
                去充值
                <ArrowUpRight className="w-3 h-3" />
              </span>
            </a>
          )}

          {/* Quick 3-Column Model Picker Pill (FurryBar-style instant switcher) */}
          {activeApiPreset && (
            <button
              type="button"
              onClick={onOpenModelPicker}
              className="inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-1.5 rounded-full text-[11px] sm:text-xs font-medium border cursor-pointer transition-colors max-w-[82px] sm:max-w-[190px]"
              style={{
                background: "var(--surface-2)",
                borderColor: "var(--border-strong)",
                color: "var(--text)",
              }}
              title="点此打开模型、思考程度与回复长度快捷切换面板"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  background: activeApiPreset.apiKey ? "var(--success)" : "var(--warn)",
                }}
              />
              {activeApiPreset.protocol === "openrouter" &&
                activeApiPreset.openRouterPureLock && (
                  <ShieldCheck className="hidden sm:inline w-3 h-3 shrink-0" style={{ color: "var(--success)" }} />
                )}
              {activeApiPreset.enablePromptCaching && (
                <Zap className="hidden sm:inline w-3 h-3 shrink-0" style={{ color: "var(--accent)" }} />
              )}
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
                onClick={onOpenMemoryPanel}
                className="relative inline-flex items-center gap-1 px-1.5 sm:px-2 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors"
                style={{
                  background: hasMemoryData ? "var(--accent-soft)" : "var(--surface)",
                  borderColor: hasMemoryData ? "var(--accent-border)" : "var(--border-strong)",
                  color: hasMemoryData ? "var(--accent)" : "var(--text-2)",
                }}
                title="防吞细节记忆库（增量章节 + 细节钉子户保险库）"
              >
                <Brain className="w-3.5 h-3.5" />
                <span className="hidden md:inline">记忆</span>
                {activeAnchorCount > 0 && (
                  <span
                    className="text-[10px] font-mono leading-none px-1 py-0.5 rounded-full"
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
              setConfirmLoadCpId(null);
              setConfirmEndChat(false);
              setCheckpointModalOpen(true);
            }}
            className="relative inline-flex items-center gap-1 px-1.5 sm:px-2 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors"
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
            <span className="hidden md:inline">存档</span>
            {(session.checkpoints?.length || 0) > 0 && (
              <span
                className="text-[10px] font-mono leading-none px-1 py-0.5 rounded-full"
                style={{ background: "var(--accent)", color: "#fff" }}
              >
                {session.checkpoints?.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleLosslessCn}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors"
            style={{
              background: card.englishLosslessCn ? "var(--accent-soft)" : "var(--surface)",
              borderColor: card.englishLosslessCn ? "var(--accent-border)" : "var(--border-strong)",
              color: card.englishLosslessCn ? "var(--accent)" : "var(--text-2)",
            }}
            title="英文底卡 + 简体中文无损输出模式"
          >
            <Languages className="w-3.5 h-3.5" />
            <span className="hidden md:inline">
              {card.englishLosslessCn ? "英卡中出 · 开" : "英卡中出"}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleRight}
            className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium border cursor-pointer"
            style={{
              background: rightOpen ? "var(--accent-soft)" : "var(--surface)",
              borderColor: rightOpen ? "var(--accent-border)" : "var(--border-strong)",
              color: rightOpen ? "var(--accent)" : "var(--text-2)",
            }}
            title="展开/收起设定、世界书与上下文调试抽屉"
          >
            <PanelRight className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{t("工作台", "Workspace")}</span>
          </button>
          <button
            type="button"
            onClick={() => setChatDialog("background")}
            className="atelier-btn shrink-0 p-1.5"
            aria-label={t("聊天背景", "Chat background")}
            title={t("聊天背景", "Chat background")}
          >
            <ImageIcon className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Long-Form Reading Stream */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-6 relative z-[1]">
        <div className="max-w-[760px] mx-auto space-y-5 pb-8">
          {sortedMessages.map((msg, msgIdx) => {
            const activeSwipe = msg.swipes[msg.activeSwipeIndex] || msg.swipes[0];
            if (!activeSwipe) return null;
            const isUser = msg.role === "user";
            const isEditing = editingMsgId === msg.id;
            const isLastMessage = msgIdx === sortedMessages.length - 1;
            const speakerCard = msg.speakerCardId ? cardMap.get(msg.speakerCardId) : card;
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
                className={`group rounded-2xl border px-4 sm:px-6 py-4 sm:py-5 transition-colors anim-msg-enter ${
                  isUser ? "ml-6 sm:ml-14" : ""
                }`}
                style={{
                  background: isUser ? "var(--surface-2)" : "var(--surface)",
                  borderColor: "var(--border)",
                  boxShadow: isUser ? "none" : "var(--shadow-sm)",
                }}
              >
                {/* Author + Action Bar */}
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <button type="button" onClick={showMessage} aria-label={t(`查看 ${displayName} 的消息与头像`, `View message and avatar for ${displayName}`)}>
                      <SmallAvatar
                        assetId={isUser ? undefined : speakerCard?.avatarAssetId}
                        name={displayName}
                        isWorld={!isUser && speakerCard?.cardKind === "world"}
                      />
                    </button>
                    <span
                      className="text-xs font-semibold tracking-tight truncate"
                      style={{ color: isUser ? "var(--accent)" : "var(--text)" }}
                    >
                      {displayName}
                    </span>
                    {!isUser && speakerCard?.cardKind === "world" && (
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                        style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                      >
                        {t("大世界旁白", "Narrator")}
                      </span>
                    )}
                    <span className="text-[11px] shrink-0" style={{ color: "var(--muted)" }}>
                      #{msg.seq + 1}
                    </span>
                  </div>

                  {/* Conversation Tree Controls */}
                  <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                    {!isUser && msg.swipes.length > 1 && (
                      <div
                        className="inline-flex items-center gap-0.5 mr-1 px-1 py-0.5 rounded-lg text-[11px]"
                        style={{ background: "var(--surface-2)", color: "var(--text-2)" }}
                      >
                        <button
                          type="button"
                          onClick={() => onSwipe(msg.id, -1)}
                          className="p-0.5 hover:text-[var(--accent)] cursor-pointer"
                          title={t("上一个版本", "Previous version")}
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-1 tabular-nums">
                          {msg.activeSwipeIndex + 1}/{msg.swipes.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => onSwipe(msg.id, 1)}
                          className="p-0.5 hover:text-[var(--accent)] cursor-pointer"
                          title={t("下一个版本", "Next version")}
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {!isUser && msg.seq > 0 && (
                      <button
                        type="button"
                        disabled={isStreaming}
                        onClick={() => onRegenerateMessage(msg.id)}
                        className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer disabled:opacity-40"
                        style={{ color: "var(--text-2)" }}
                        title="重 Roll 新版本 (Swipe)"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setEditingMsgId(msg.id);
                        setEditBuffer(activeSwipe.content);
                      }}
                      className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                      style={{ color: "var(--text-2)" }}
                      title="原地编辑"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onSaveCheckpoint(undefined, msg.id)}
                      className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                      style={{ color: "var(--accent)" }}
                      title="将截至此楼的剧情存为存档点（随时可读档回到这里）"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={showMessage}
                      className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                      style={{ color: "var(--text-2)" }}
                      title={t("从此处新开分支", "Branch from here")}
                    >
                      <GitBranch className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onTruncateAfter(msg.id)}
                      className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                      style={{ color: "var(--text-2)" }}
                      title="截断此楼之后的后续楼层"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteMessage(msg.id)}
                      className="p-1.5 rounded-lg hover:bg-rose-500/10 cursor-pointer"
                      style={{ color: "var(--danger)" }}
                      title="删除此单楼"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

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
                      className="atelier-input w-full p-3 text-sm leading-relaxed font-mono"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingMsgId(null)}
                        className="atelier-btn px-3 py-1.5 text-xs"
                      >
                        <X className="w-3.5 h-3.5" /> {t("取消", "Cancel")}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onEditMessage(msg.id, editBuffer);
                          setEditingMsgId(null);
                        }}
                        className="atelier-btn atelier-btn-primary px-3 py-1.5 text-xs"
                      >
                        <Check className="w-3.5 h-3.5" /> {t("保存修改", "Save changes")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="novel-prose">
                      {renderNovelParagraphs(transformed.cleanNarrative)}
                    </div>

                    {/* One-Tap Action Choices (extracted from numbered RPG options) */}
                    {!isUser && isLastMessage && !isStreaming && transformed.actionChoices.length > 0 && (
                      <div className="mt-3.5 pt-3 border-t space-y-1.5" style={{ borderColor: "var(--border)" }}>
                        <div className="text-[11px] font-medium flex items-center gap-1" style={{ color: "var(--muted)" }}>
                          <Sparkles className="w-3 h-3" style={{ color: "var(--accent)" }} />
                          <span>{t("快捷行动 · 轻点发送，长按编辑", "Quick actions \u00b7 Tap to send, hold to edit")}</span>
                        </div>
                        <div className="flex flex-col gap-1.5">
                          {transformed.actionChoices.map((choice, cIdx) => {
                            const editChoice = () => {
                              setChoiceDraft(choice);
                              setChatDialog("choice");
                            };
                            return (
                              <div key={cIdx} className="flex gap-1">
                                <button
                                  type="button"
                                  {...choicePress.bind<HTMLButtonElement>(editChoice)}
                                  onClick={(event) => {
                                    if (!choicePress.consumeClick(event)) handleSubmit(choice);
                                  }}
                                  className="min-w-0 flex-1 select-none text-left px-3 py-2 rounded-xl border text-xs leading-relaxed cursor-pointer"
                                  style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                                >
                                  <span className="font-semibold mr-1.5" style={{ color: "var(--accent)" }}>
                                    {cIdx + 1}.
                                  </span>
                                  {choice}
                                </button>
                                <button type="button" className="atelier-btn shrink-0 px-2" onClick={editChoice}
                                  aria-label={t(`编辑行动 ${cIdx + 1}`, `Edit action ${cIdx + 1}`)}>
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Shadow DOM Isolated Collapsible State Panel */}
                    {!isUser && transformed.stateBlocks.length > 0 && (
                      <ShadowStatePanel
                        blocks={transformed.stateBlocks}
                        theme={theme}
                        defaultOpen={msg.seq === 0}
                      />
                    )}
                  </>
                )}

                {/* Minimalist Real Cost & Cache Savings Line */}
                {!isUser && showMessageCostBar && activeSwipe.usage && (
                  <MessageCostBar
                    rawUsage={activeSwipe.usage}
                    displayCurrency={displayCurrency}
                    currencyRates={currencyRates}
                    modelPriceTable={modelPriceTable}
                  />
                )}
              </article>
            );
          })}

          {/* Live Streaming Assistant Bubble with Real-Time Timer & Phase Indicator */}
          {isStreaming && (
            <article
              data-live-streaming-card="true"
              className="rounded-2xl border px-4 sm:px-6 py-4 sm:py-5 anim-msg-enter anim-streaming-glow"
              style={{
                background: "var(--surface)",
                borderColor: "var(--accent)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="text-xs font-semibold flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: "var(--accent)" }} />
                  <span>{streamingSpeakerName || card.name}</span>
                  <span
                    className="text-[10px] font-mono px-1.5 py-0.5 rounded-md"
                    style={{ background: "var(--surface-2)", color: "var(--muted)" }}
                  >
                    {activeApiPreset?.shortLabel || activeApiPreset?.model || "AI"}
                  </span>
                </span>
                <span
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full tabular-nums"
                  style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full animate-pulse"
                    style={{ background: "var(--accent)" }}
                  />
                  {streamingText.length > 0
                    ? `流式输出中 · ${elapsedSec.toFixed(1)}s · ${streamingText.length} 字`
                    : streamingThinking.length > 0
                    ? `模型思考中 · ${elapsedSec.toFixed(1)}s · ${streamingThinking.length} 字`
                    : `正在连接并等待首字 · ${elapsedSec.toFixed(1)}s`}
                </span>
              </div>

              {streamingThinking && <ThinkingBlock thinking={streamingThinking} live />}

              {streamingText ? (
                (() => {
                  const liveTrans = transformMessageForDisplay(streamingText, regexScripts);
                  return (
                    <>
                      {liveTrans.hiddenNotes.length > 0 && (
                        <HiddenNotesBlock notes={liveTrans.hiddenNotes} />
                      )}
                      <div className="novel-prose">
                        {renderNovelParagraphs(liveTrans.cleanNarrative || streamingText)}
                      </div>
                    </>
                  );
                })()
              ) : (
                <div className="space-y-2 py-1" aria-label="模型正在响应">
                  <div className="h-3 rounded-full anim-shimmer w-4/5" />
                  <div className="h-3 rounded-full anim-shimmer w-3/5" />
                  <div className="text-[11px] pt-1" style={{ color: "var(--muted)" }}>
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
                <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: "var(--danger)" }}>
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
              <div className="text-[11px] font-mono" style={{ color: "var(--muted)" }}>
                调用模型：{lastGenError.model}
                {activeApiPreset?.openRouterPureLock ? " · 当前开启了纯净节点锁" : ""}
              </div>
              <div
                className="text-xs leading-relaxed break-words whitespace-pre-wrap"
                style={{ color: "var(--text)" }}
              >
                {lastGenError.message}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {onRetryLastTurn && (
                  <button
                    type="button"
                    onClick={onRetryLastTurn}
                    className="atelier-btn atelier-btn-primary px-3 py-1.5 text-xs"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> 重新生成
                  </button>
                )}
                {activeApiPreset?.openRouterPureLock && onDisablePureLockAndRetry && (
                  <button
                    type="button"
                    onClick={onDisablePureLockAndRetry}
                    className="atelier-btn px-3 py-1.5 text-xs"
                    style={{ borderColor: "var(--accent-border)", color: "var(--accent)" }}
                  >
                    关闭纯净节点锁并重试
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenBillingSettings}
                  className="atelier-btn px-3 py-1.5 text-xs"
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
                  className="atelier-btn px-3.5 py-1.5 text-xs"
                  style={{ borderColor: "var(--accent-border)", color: "var(--accent)" }}
                >
                  <RefreshCw className="w-3.5 h-3.5" /> 角色尚未回复，点此立即生成
                </button>
              </div>
            )}

          <div ref={scrollEndRef} />
        </div>
      </div>

      {/* Bottom Floating Glass Composer + WeChat-Style Group Member Speak Bar */}
      <div className="glass-bar border-t px-3 sm:px-6 py-2.5 pb-16 lg:pb-3 shrink-0 z-10">
        <div className="max-w-[760px] mx-auto space-y-2">
          {/* Group Chat Speaker Selector Bar */}
          {session.isGroup && groupParticipants.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="text-[11px] shrink-0" style={{ color: "var(--muted)" }}>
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
                      className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 text-[11px] font-medium cursor-pointer"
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
                      className="px-2 py-1 text-[10.5px] border-l cursor-pointer hover:bg-black/5 disabled:opacity-40"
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

          <button type="button" className="atelier-btn px-2.5 py-1 text-xs"
            aria-label={t("剧情控制", "Story direction")}
            onClick={() => {
              setDirectionDraft(session.storyDirection ?? "");
              setDialogError("");
              setChatDialog("story");
            }}>
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {t("剧情控制", "Story direction")}
            {session.storyDirection && <span className="text-[10px]" style={{ color: "var(--accent)" }}>
              {t("已启用", "On")}
            </span>}
          </button>
          <div
            className="flex items-end gap-2 rounded-2xl border px-3 py-2 transition-shadow focus-within:ring-2"
            style={{
              background: "var(--surface)",
              borderColor: "var(--border-strong)",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              rows={2}
              placeholder={
                isStreaming
                  ? `模型运行中（已耗时 ${elapsedSec.toFixed(1)}s），点右侧「停止」可中止…`
                  : `以「${activePersona?.name || "旅人"}」的身份继续推进剧情…（Enter 发送，Shift+Enter 换行）`
              }
              className="flex-1 bg-transparent resize-none outline-none text-sm leading-relaxed max-h-40 py-1"
              style={{ color: "var(--text)" }}
            />
            {isStreaming ? (
              <button
                type="button"
                onClick={onAbortStream}
                className="atelier-btn px-3.5 py-2 text-xs shrink-0 tabular-nums"
                style={{
                  background: "rgba(225,29,72,0.12)",
                  borderColor: "rgba(225,29,72,0.3)",
                  color: "var(--danger)",
                }}
              >
                <Square className="w-3.5 h-3.5 fill-current" /> {t("停止", "Stop")} {elapsedSec.toFixed(0)}s
              </button>
            ) : (
              <button
                type="button"
                disabled={!draft.trim()}
                onClick={() => handleSubmit()}
                className="atelier-btn atelier-btn-primary px-3.5 py-2 text-xs shrink-0"
              >
                <Send className="w-3.5 h-3.5" /> {t("发送", "Send")}
              </button>
            )}
          </div>

          <div
            className="px-1 flex flex-wrap items-center justify-between gap-y-1.5 gap-x-2 text-[11px]"
            style={{ color: "var(--muted)" }}
          >
            {/* 4-Tier Content Rating Selector synced across Chat / Studio / Plaza */}
            <div
              data-chat-rating-bar="true"
              className="inline-flex items-center gap-1 rounded-full p-0.5 border max-w-full overflow-x-auto"
              style={{
                background: "var(--surface)",
                borderColor: "var(--border)",
              }}
              title="切换全站内容尺度分级（同步影响对话回复、Furry 广场与 AI 润色）"
            >
              {CONTENT_RATING_OPTIONS.map((opt) => {
                const active = contentRating === opt.id;
                const activeBg =
                  opt.caution
                    ? "#e11d48"
                    : opt.id === "18+"
                    ? "#d97706"
                    : "var(--accent)";
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeContentRating(opt.id)}
                    className="px-2 py-0.5 rounded-full text-[10.5px] font-medium cursor-pointer transition-colors shrink-0"
                    style={{
                      background: active ? activeBg : "transparent",
                      color: active ? "#ffffff" : "var(--text-2)",
                    }}
                    title={opt.desc}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2.5 ml-auto min-w-0">
              <span className="truncate hidden sm:inline max-w-[190px]">
                {activeApiPreset?.apiKey
                  ? `直连：${activeApiPreset.name}`
                  : "未填 API Key"}
              </span>
              <button
                type="button"
                onClick={onToggleRight}
                className="inline-flex items-center gap-1 hover:underline cursor-pointer shrink-0"
              >
                <SlidersHorizontal className="w-3 h-3" /> 上下文预览
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal 1: Player Self-Persona Manager ("我的扮演身份 / 玩家自设") */}
      {personaModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/45 backdrop-blur-sm anim-fade-in"
          onClick={() => {
            setPersonaModalOpen(false);
            setEditingPersona(null);
          }}
        >
          <div
            data-persona-modal="true"
            className="w-full max-w-md max-h-[85vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden anim-modal-pop"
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
                  <div className="text-sm font-semibold truncate">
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
                className="p-3 rounded-xl border text-xs leading-relaxed"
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
                  <div className="text-xs font-semibold">
                    {personas.some((p) => p.id === editingPersona.id)
                      ? "编辑我的自设身份"
                      : "新建我的自设身份"}
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium" style={{ color: "var(--text-2)" }}>
                      你的名字（AI 对你的称呼）
                    </label>
                    <input
                      value={editingPersona.name}
                      onChange={(e) =>
                        setEditingPersona({ ...editingPersona, name: e.target.value })
                      }
                      placeholder="例如：阿泽 / 旅人 / 白狼巡林官"
                      className="atelier-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium" style={{ color: "var(--text-2)" }}>
                      你的种族 / 外观特征（可选）
                    </label>
                    <input
                      value={editingPersona.species || ""}
                      onChange={(e) =>
                        setEditingPersona({ ...editingPersona, species: e.target.value })
                      }
                      placeholder="例如：雪豹兽人，身高 182cm，银灰短毛，披深蓝斗篷"
                      className="atelier-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium" style={{ color: "var(--text-2)" }}>
                      你的性格与背景设定（可选，注入给 AI 参考）
                    </label>
                    <textarea
                      rows={4}
                      value={editingPersona.description}
                      onChange={(e) =>
                        setEditingPersona({ ...editingPersona, description: e.target.value })
                      }
                      placeholder="例如：独自在边境行商的年轻药师，性格沉稳温和，随身背着装满草药的皮囊…"
                      className="atelier-input w-full px-3 py-2 text-xs leading-relaxed"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setEditingPersona(null)}
                      className="atelier-btn px-3 py-1.5 text-xs"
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
                      className="atelier-btn atelier-btn-primary px-3 py-1.5 text-xs"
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
                                <span className="text-xs font-semibold">{p.name}</span>
                                {isActive && (
                                  <span
                                    className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
                                    style={{ background: "var(--accent)", color: "#fff" }}
                                  >
                                    当前使用中
                                  </span>
                                )}
                                {p.species && (
                                  <span
                                    className="text-[10px] px-1.5 py-0.5 rounded-full"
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
                                className="text-[11px] mt-1 line-clamp-2 leading-relaxed"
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
                                  className="p-1.5 rounded-lg hover:bg-rose-500/10 cursor-pointer"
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
                      className="atelier-btn atelier-btn-primary py-2.5 text-xs justify-center"
                    >
                      <Wand2 className="w-3.5 h-3.5" /> AI 辅助生成自设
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
                      className="atelier-btn py-2.5 text-xs justify-center"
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
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/45 backdrop-blur-sm anim-fade-in"
          onClick={() => setCheckpointModalOpen(false)}
        >
          <div
            data-checkpoint-modal="true"
            className="w-full max-w-md max-h-[85vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden anim-modal-pop"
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
                <span className="text-sm font-semibold truncate">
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
                  className="atelier-btn atelier-btn-primary py-2.5 px-3 text-xs justify-center"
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
                    className="atelier-btn py-2.5 px-3 text-xs justify-center font-semibold"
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
                    className="atelier-btn py-2.5 px-3 text-xs justify-center"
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
                  <span className="text-xs font-semibold">保存当前进度为存档点</span>
                  <span className="text-[11px] font-mono" style={{ color: "var(--muted)" }}>
                    当前共 {sortedMessages.length} 楼
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    value={cpNameInput}
                    onChange={(e) => setCpNameInput(e.target.value)}
                    placeholder="可选名称，如：山谷抉择前 / 表白前夕"
                    className="atelier-input flex-1 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    data-save-checkpoint-btn="true"
                    disabled={sortedMessages.length === 0}
                    onClick={() => {
                      onSaveCheckpoint(cpNameInput.trim() || undefined);
                      setCpNameInput("");
                    }}
                    className="atelier-btn atelier-btn-primary px-3 py-1.5 text-xs shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" /> 存档
                  </button>
                </div>
                <div className="text-[10.5px]" style={{ color: "var(--muted)" }}>
                  提示：你也可以直接点击任意一条消息右上角的书签图标，将该楼之前的进度存为存档点。
                </div>
              </div>

              {/* Saved Checkpoints List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    本场已保存存档（{session.checkpoints?.length || 0}）
                  </span>
                </div>

                {!(session.checkpoints && session.checkpoints.length > 0) ? (
                  <div
                    className="p-4 rounded-xl border text-center text-xs"
                    style={{
                      background: "var(--surface-2)",
                      borderColor: "var(--border)",
                      color: "var(--muted)",
                    }}
                  >
                    还没有存档点。在关键剧情前点上方「存档」，之后随时可以一键读档回溯或开新分支。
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
                                <div className="text-xs font-semibold truncate">{cp.name}</div>
                                <div
                                  className="text-[10.5px] font-mono mt-0.5"
                                  style={{ color: "var(--muted)" }}
                                >
                                  共 {cp.messageCount} 楼 ·{" "}
                                  {new Date(cp.createdAt).toLocaleString()}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => onDeleteCheckpoint(cp.id)}
                                className="p-1 rounded-lg hover:bg-rose-500/10 cursor-pointer shrink-0"
                                style={{ color: "var(--danger)" }}
                                title="删除此存档"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            {cp.previewText && (
                              <div
                                className="text-[11px] line-clamp-2 leading-relaxed"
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
                                  className="atelier-btn atelier-btn-primary px-2.5 py-1 text-[11px]"
                                >
                                  <RotateCcw className="w-3 h-3" /> 确认覆盖当前进度并读档
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmLoadCpId(cp.id)}
                                  className="atelier-btn px-2.5 py-1 text-[11px]"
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
                                className="atelier-btn px-2.5 py-1 text-[11px]"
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
