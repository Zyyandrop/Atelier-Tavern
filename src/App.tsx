import { useUiLanguage } from "./components/UiLanguage";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  MessageSquare,
  PenTool,
  Settings,
  Users,
} from "lucide-react";
import { db, makeId } from "./db/database";
import { ensureSeedData } from "./db/seed";
import type {
  ApiPreset,
  AppSettings,
  ReadingPreferences,
  AssembledPromptPreview,
  CardExportProtectionOptions,
  CharacterCard,
  ChatCheckpoint,
  ChatMessage,
  ChatSession,
  ContentRating,
  DiscoverCardItem,
  LorebookEntry,
  Persona,
  PromptPreset,
  RegexScript,
  SessionMemoryState,
  StorylineItem,
  TokenUsage,
  ToolActivityRecord,
} from "./types/models";
import { CONTENT_RATING_OPTIONS } from "./engine/content-rating";
import {
  exportCardAsJsonBlob,
  exportCardAsPngBlob,
  importCardFile,
  importCardFromBinary,
} from "./engine/card-io";
import {
  detectSillyTavernJsonKind,
  parseSillyTavernLorebookJson,
  parseSillyTavernPresetJson,
  parseSillyTavernRegexJson,
} from "./engine/st-preset-import";
import {
  isSealedCard,
  resolveRuntimeCardBundle,
  resolveRuntimeCardsPool,
} from "./engine/card-crypto";
import { assemblePrompt, type GroupAssembleContext } from "./engine/prompt-assembler";
import {
  reconcileOpenRouterGeneration,
  streamChatCompletion,
  streamChatCompletionWithTools,
} from "./engine/llm-client";
import {
  DEFAULT_CURRENCY_RATES,
  DEFAULT_MODEL_PRICE_TABLE,
  isOpenRouterPreset,
} from "./engine/billing";
import { DEFAULT_SMALL_MODEL_CONFIG } from "./engine/small-model-helper";
import { evaluateMacros } from "./engine/macros";
import { stripHiddenForPreview } from "./engine/regex-pipeline";
import {
  downloadCardFromDirectUrl,
  downloadDiscoverCardBinary,
  exitNativeApp,
  fetchOpenRouterCredits,
  saveFileOnDevice,
  syncNativeSystemBars,
  type OpenRouterCreditsInfo,
} from "./engine/platform-http";
import {
  extractMemoryDeltasFromReply,
  getArchiveCandidateMessages,
  mergeReplyMemoryDeltas,
  normalizeSessionMemory,
  resolveArchiveApiPreset,
  runIncrementalMemoryArchive,
} from "./engine/memory-engine";
import {
  allowedRouteModels,
  buildJudgePrompt,
  resolveRouteDecision,
} from "./engine/model-router";
import { executeToolCall, getEnabledToolDefinitions } from "./engine/tool-registry";
import { Sidebar, type MainSection } from "./components/Sidebar";
import { ChatView } from "./components/ChatView";
import { ChatHomeList } from "./components/ChatHomeList";
import { InspectorDrawer, type InspectorTab } from "./components/InspectorDrawer";
import { DiscoverView } from "./components/DiscoverView";
import { CreatorStudioView } from "./components/CreatorStudioView";
import { GroupChatModal } from "./components/GroupChatModal";
import { ModelPickerSheet } from "./components/ModelPickerSheet";
import { SettingsModal, type SettingsTab } from "./components/SettingsModal";
import { FbMigrateModal } from "./components/FbMigrateModal";
import { buildWorkshopExportTags } from "./engine/workshop-tags";

export function App() {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const savedFont = settings?.readingFont;
  const savedSize = settings?.readingSize;
  const savedWidth = settings?.readingWidth;
  const readingFont = savedFont === "wenkai" || savedFont === "sans" ? savedFont : "serif";
  const readingSize = savedSize === 16 || savedSize === 18.5 || savedSize === 20 ? savedSize : 17;
  const readingWidth = savedWidth === 34 || savedWidth === 46 ? savedWidth : 38;
  const reading: ReadingPreferences = { readingFont, readingSize, readingWidth };
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.proseFont = readingFont;
    root.style.setProperty("--prose-size", readingSize + "px");
    root.style.setProperty("--prose-measure", readingWidth + "em");
  }, [readingFont, readingSize, readingWidth]);
  const [cards, setCards] = useState<CharacterCard[]>([]);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [lorebooks, setLorebooks] = useState<LorebookEntry[]>([]);
  const [regexScripts, setRegexScripts] = useState<RegexScript[]>([]);
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [promptPresets, setPromptPresets] = useState<PromptPreset[]>([]);
  const [apiPresets, setApiPresets] = useState<ApiPreset[]>([]);

  const [activeSection, setActiveSection] = useState<MainSection>("chat");
  const { t } = useUiLanguage();
  const [chatViewMode, setChatViewMode] = useState<"list" | "room">("list");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("api");
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [fbMigrateOpen, setFbMigrateOpen] = useState(false);

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingStartedAt, setStreamingStartedAt] = useState<number | null>(null);
  const [streamingSpeakerName, setStreamingSpeakerName] = useState<string>("");
  const [streamingText, setStreamingText] = useState("");
  const [streamingThinking, setStreamingThinking] = useState("");
  const [streamingToolActivities, setStreamingToolActivities] = useState<ToolActivityRecord[]>([]);
  const [lastGenError, setLastGenError] = useState<{
    message: string;
    model: string;
    time: string;
  } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [openRouterCredits, setOpenRouterCredits] =
    useState<OpenRouterCreditsInfo | null>(null);
  const [creditsLoading, setCreditsLoading] = useState(false);

  const [inspectorRequestedTab, setInspectorRequestedTab] =
    useState<InspectorTab | null>(null);
  const autoArchivingRef = useRef<Set<string>>(new Set());
  const lastBackPressRef = useRef<number>(0);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const openInspectorOnTab = useCallback((tab: InspectorTab) => {
    setInspectorRequestedTab(tab);
    if (window.innerWidth < 1024) {
      setMobileRightOpen(true);
    } else {
      setRightOpen(true);
    }
  }, []);

  // Intercept Android system back button / predictive gesture in visual stack order
  useEffect(() => {
    const onAndroidBack = () => {
      if (settingsOpen) {
        setSettingsOpen(false);
        return;
      }
      if (modelPickerOpen) {
        setModelPickerOpen(false);
        return;
      }
      if (groupModalOpen) {
        setGroupModalOpen(false);
        return;
      }
      if (fbMigrateOpen) {
        setFbMigrateOpen(false);
        return;
      }
      if (mobileRightOpen) {
        setMobileRightOpen(false);
        return;
      }
      if (mobileLeftOpen) {
        setMobileLeftOpen(false);
        return;
      }
      if (activeSection !== "chat") {
        setActiveSection("chat");
        return;
      }
      if (chatViewMode === "room") {
        setChatViewMode("list");
        return;
      }
      const now = Date.now();
      if (now - lastBackPressRef.current < 2200) {
        exitNativeApp();
      } else {
        lastBackPressRef.current = now;
        notify("再滑一次返回桌面");
      }
    };
    window.addEventListener("atelier-android-back", onAndroidBack);
    return () => window.removeEventListener("atelier-android-back", onAndroidBack);
  }, [
    settingsOpen,
    modelPickerOpen,
    groupModalOpen,
    fbMigrateOpen,
    mobileRightOpen,
    mobileLeftOpen,
    activeSection,
    chatViewMode,
    notify,
  ]);

  const reloadAll = useCallback(
    async (preferredSessionId?: string) => {
      const [
        s,
        allCards,
        allSessions,
        allLorebooks,
        allRegex,
        allPersonas,
        allPromptPresets,
        allApiPresets,
      ] = await Promise.all([
        db.settings.get("singleton"),
        db.cards.orderBy("updatedAt").reverse().toArray(),
        db.sessions.orderBy("updatedAt").reverse().toArray(),
        db.lorebooks.toArray(),
        db.regexScripts.toArray(),
        db.personas.toArray(),
        db.promptPresets.toArray(),
        db.apiPresets.toArray(),
      ]);

      if (s) {
        setSettings(s);
        document.documentElement.dataset.theme = s.theme;
        void syncNativeSystemBars(s.theme);
      }
      setCards(allCards);
      setSessions(allSessions);
      setLorebooks(allLorebooks);
      setRegexScripts(allRegex);
      setPersonas(allPersonas);
      setPromptPresets(allPromptPresets);
      setApiPresets(allApiPresets);

      const nextSessId =
        preferredSessionId ||
        (allSessions.some((x) => x.id === activeSessionId)
          ? activeSessionId
          : allSessions[0]?.id || null);
      setActiveSessionId(nextSessId);

      if (nextSessId) {
        const msgs = await db.messages.where("sessionId").equals(nextSessId).sortBy("seq");
        setMessages(msgs);
      } else {
        setMessages([]);
      }
    },
    [activeSessionId]
  );

  useEffect(() => {
    (async () => {
      await ensureSeedData();
      await reloadAll();
      if (window.innerWidth < 1200) setRightOpen(false);
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!activeSessionId) {
      setMessages([]);
      return;
    }
    db.messages.where("sessionId").equals(activeSessionId).sortBy("seq").then(setMessages);
  }, [activeSessionId]);

  const cardMap = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || null,
    [sessions, activeSessionId]
  );

  const activeCard = useMemo(
    () => (activeSession ? cardMap.get(activeSession.cardId) || null : null),
    [cardMap, activeSession]
  );

  const activeStoryline = useMemo(() => {
    if (!activeCard || !activeSession?.activeStorylineId) return null;
    return (
      (activeCard.storylines || []).find((sl) => sl.id === activeSession.activeStorylineId) ||
      null
    );
  }, [activeCard, activeSession?.activeStorylineId]);

  const activePersona = useMemo(() => {
    const pid = activeSession?.personaId || settings?.activePersonaId;
    return personas.find((p) => p.id === pid) || personas[0] || null;
  }, [personas, activeSession?.personaId, settings?.activePersonaId]);

  const activePromptPreset = useMemo(() => {
    return (
      promptPresets.find((p) => p.id === settings?.activePromptPresetId) ||
      promptPresets[0] ||
      null
    );
  }, [promptPresets, settings?.activePromptPresetId]);

  const activeApiPreset = useMemo(() => {
    return (
      apiPresets.find((p) => p.id === settings?.activePresetId) ||
      apiPresets[0] ||
      null
    );
  }, [apiPresets, settings?.activePresetId]);

  const refreshOpenRouterCredits = useCallback(async (preset?: ApiPreset | null) => {
    const target = preset ?? activeApiPreset;
    if (!target || !isOpenRouterPreset(target) || !target.apiKey.trim()) {
      setOpenRouterCredits(null);
      return;
    }
    setCreditsLoading(true);
    try {
      const info = await fetchOpenRouterCredits(target.apiKey);
      if (info) setOpenRouterCredits(info);
    } finally {
      setCreditsLoading(false);
    }
  }, [activeApiPreset]);

  useEffect(() => {
    if (activeApiPreset && isOpenRouterPreset(activeApiPreset) && activeApiPreset.apiKey.trim()) {
      refreshOpenRouterCredits(activeApiPreset);
    } else {
      setOpenRouterCredits(null);
    }
  }, [activeApiPreset?.id, activeApiPreset?.apiKey, activeApiPreset?.protocol, activeApiPreset?.baseUrl]);

  // Collect all relevant card IDs for Lorebooks & Regex (for Group Chats, merge ALL world + member cards!)
  const activeRelevantCardIds = useMemo(() => {
    const set = new Set<string>();
    if (activeCard) set.add(activeCard.id);
    if (activeSession?.isGroup) {
      for (const id of activeSession.memberCardIds || []) set.add(id);
      for (const id of activeSession.worldCardIds || []) set.add(id);
    }
    return set;
  }, [activeCard, activeSession]);

  const scopedLorebooks = useMemo(() => {
    return lorebooks.filter((e) => e.cardId === null || activeRelevantCardIds.has(e.cardId));
  }, [lorebooks, activeRelevantCardIds]);

  const scopedRegex = useMemo(() => {
    return regexScripts.filter((r) => r.cardId === null || activeRelevantCardIds.has(r.cardId));
  }, [regexScripts, activeRelevantCardIds]);

  const lorebookCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const lb of lorebooks) {
      if (lb.cardId) counts[lb.cardId] = (counts[lb.cardId] || 0) + 1;
    }
    for (const c of cards) {
      if (isSealedCard(c) && c.protection) {
        counts[c.id] = c.protection.sealedLorebookCount;
      }
    }
    return counts;
  }, [lorebooks, cards]);

  const buildGroupContext = useCallback(
    (sess: ChatSession, preferredSpeakerId?: string): GroupAssembleContext | null => {
      if (!sess.isGroup) return null;
      const memberCards = (sess.memberCardIds || [])
        .map((id) => cardMap.get(id))
        .filter(Boolean) as CharacterCard[];
      const worldCards = (sess.worldCardIds || [])
        .map((id) => cardMap.get(id))
        .filter(Boolean) as CharacterCard[];
      const allPool = [...memberCards, ...worldCards];
      if (!allPool.length) return null;

      let speaker: CharacterCard | undefined = preferredSpeakerId
        ? allPool.find((c) => c.id === preferredSpeakerId)
        : undefined;

      if (!speaker) {
        // Auto rotate to next character who didn't speak last
        const lastAi = [...messages]
          .sort((a, b) => b.seq - a.seq)
          .find((m) => m.role === "assistant" && m.speakerCardId);
        const candidates = memberCards.length ? memberCards : allPool;
        const idx = lastAi ? candidates.findIndex((c) => c.id === lastAi.speakerCardId) : -1;
        speaker = candidates[(idx + 1) % candidates.length];
      }
      return { speakerCard: speaker, memberCards, worldCards };
    },
    [cardMap, messages]
  );

  const activeSessionHasSealed = useMemo(() => {
    if (!activeCard) return false;
    if (isSealedCard(activeCard)) return true;
    if (activeSession?.isGroup) {
      for (const id of activeSession.memberCardIds || []) {
        if (isSealedCard(cardMap.get(id))) return true;
      }
      for (const id of activeSession.worldCardIds || []) {
        if (isSealedCard(cardMap.get(id))) return true;
      }
    }
    return false;
  }, [activeCard, activeSession, cardMap]);

  const [sealedContextPreview, setSealedContextPreview] =
    useState<AssembledPromptPreview | null>(null);
  const [sealedDisplayRegex, setSealedDisplayRegex] = useState<RegexScript[]>([]);

  useEffect(() => {
    let cancelled = false;
    if (
      !activeSessionHasSealed ||
      !activeCard ||
      !activeSession ||
      !activePersona ||
      !activePromptPreset ||
      !activeApiPreset
    ) {
      setSealedContextPreview(null);
      setSealedDisplayRegex([]);
      return;
    }

    const groupCtx = buildGroupContext(activeSession);
    const involved: CharacterCard[] = [activeCard];
    if (groupCtx) {
      for (const m of groupCtx.memberCards) {
        if (!involved.some((x) => x.id === m.id)) involved.push(m);
      }
      for (const w of groupCtx.worldCards) {
        if (!involved.some((x) => x.id === w.id)) involved.push(w);
      }
    }

    resolveRuntimeCardsPool(involved, scopedLorebooks, scopedRegex)
      .then((pool) => {
        if (cancelled) return;
        const runtimeCard = pool.resolvedCards.get(activeCard.id) || activeCard;
        const runtimeGroupCtx: GroupAssembleContext | null = groupCtx
          ? {
              speakerCard:
                pool.resolvedCards.get(groupCtx.speakerCard.id) || groupCtx.speakerCard,
              memberCards: groupCtx.memberCards.map(
                (m) => pool.resolvedCards.get(m.id) || m
              ),
              worldCards: groupCtx.worldCards.map(
                (w) => pool.resolvedCards.get(w.id) || w
              ),
            }
          : null;
        const runtimeSl = activeSession.activeStorylineId
          ? (runtimeCard.storylines || []).find(
              (s) => s.id === activeSession.activeStorylineId
            ) || activeStoryline
          : activeStoryline;

        const redactedPreview = assemblePrompt({
          sessionId: activeSession.id,
          card: runtimeCard,
          activeStoryline: runtimeSl,
          groupContext: runtimeGroupCtx,
          persona: activePersona,
          promptPreset: activePromptPreset,
          apiPreset: activeApiPreset,
          messages,
          lorebooks: pool.lorebooks,
          regexScripts: pool.regexScripts,
          variables: activeSession.variables || {},
          lorebookState: activeSession.lorebookState || {
            stickyRemaining: {},
            cooldownRemaining: {},
          },
          allowEnglishThinkingGlobal: settings?.allowEnglishThinkingGlobal ?? true,
          contentRating: settings?.contentRating || "12+",
          useCustomRatingDirective: settings?.useCustomRatingDirective ?? false,
          customRatingDirective: settings?.customRatingDirective,
          blockMinorObfuscationRegex: settings?.blockMinorObfuscationRegex ?? true,
          antiLeakGuard: pool.antiLeakGuard,
          redactSealedCardIds: pool.sealedCardIds,
          sessionMemory: activeSession.memory,
          storyDirection: activeSession.storyDirection,
          hiddenBlockMode: settings?.hiddenBlockMode || "smart",
          enableTrailingActionChoices: settings?.enableTrailingActionChoices ?? true,
          trailingActionChoicesCount: settings?.trailingActionChoicesCount ?? 5,
          intimacyPacing: settings?.intimacyPacing || "direct",
        });

        setSealedContextPreview(redactedPreview);
        setSealedDisplayRegex(
          pool.regexScripts.filter((r) => r.cardId && pool.sealedCardIds.has(r.cardId))
        );
      })
      .catch(() => {
        if (!cancelled) {
          setSealedContextPreview(null);
          setSealedDisplayRegex([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeSessionHasSealed,
    activeCard,
    activeSession,
    activeStoryline,
    buildGroupContext,
    activePersona,
    activePromptPreset,
    activeApiPreset,
    messages,
    scopedLorebooks,
    scopedRegex,
    settings?.allowEnglishThinkingGlobal,
    settings?.contentRating,
    settings?.useCustomRatingDirective,
    settings?.customRatingDirective,
    settings?.blockMinorObfuscationRegex,
    settings?.hiddenBlockMode,
    settings?.enableTrailingActionChoices,
    settings?.trailingActionChoicesCount,
    settings?.intimacyPacing,
  ]);

  const openContextPreview = useMemo(() => {
    if (
      activeSessionHasSealed ||
      !activeCard ||
      !activeSession ||
      !activePersona ||
      !activePromptPreset ||
      !activeApiPreset
    ) {
      return null;
    }
    const groupCtx = buildGroupContext(activeSession);
    return assemblePrompt({
      sessionId: activeSession.id,
      card: activeCard,
      activeStoryline,
      groupContext: groupCtx,
      persona: activePersona,
      promptPreset: activePromptPreset,
      apiPreset: activeApiPreset,
      messages,
      lorebooks: scopedLorebooks,
      regexScripts: scopedRegex,
      variables: activeSession.variables || {},
      lorebookState: activeSession.lorebookState || {
        stickyRemaining: {},
        cooldownRemaining: {},
      },
      allowEnglishThinkingGlobal: settings?.allowEnglishThinkingGlobal ?? true,
      contentRating: settings?.contentRating || "12+",
      useCustomRatingDirective: settings?.useCustomRatingDirective ?? false,
      customRatingDirective: settings?.customRatingDirective,
      blockMinorObfuscationRegex: settings?.blockMinorObfuscationRegex ?? true,
      sessionMemory: activeSession.memory,
      storyDirection: activeSession.storyDirection,
      hiddenBlockMode: settings?.hiddenBlockMode || "smart",
      enableTrailingActionChoices: settings?.enableTrailingActionChoices ?? true,
      trailingActionChoicesCount: settings?.trailingActionChoicesCount ?? 5,
      intimacyPacing: settings?.intimacyPacing || "direct",
    });
  }, [
    activeSessionHasSealed,
    activeCard,
    activeSession,
    activeStoryline,
    buildGroupContext,
    activePersona,
    activePromptPreset,
    activeApiPreset,
    messages,
    scopedLorebooks,
    scopedRegex,
    settings?.allowEnglishThinkingGlobal,
    settings?.contentRating,
    settings?.useCustomRatingDirective,
    settings?.customRatingDirective,
    settings?.blockMinorObfuscationRegex,
    settings?.hiddenBlockMode,
    settings?.enableTrailingActionChoices,
    settings?.trailingActionChoicesCount,
    settings?.intimacyPacing,
  ]);

  const contextPreview = activeSessionHasSealed ? sealedContextPreview : openContextPreview;
  const chatDisplayRegex = useMemo(
    () => (activeSessionHasSealed ? [...scopedRegex, ...sealedDisplayRegex] : scopedRegex),
    [activeSessionHasSealed, scopedRegex, sealedDisplayRegex]
  );

  const updateSettings = async (patch: Partial<AppSettings>) => {
    if (!settings) return;
    await db.transaction("rw", db.settings, async () => {
      if (!(await db.settings.update("singleton", patch))) {
        await db.settings.put({ ...settings, ...patch });
      }
    });
    setSettings(current => current && { ...current, ...patch });
    if (patch.theme) {
      document.documentElement.dataset.theme = patch.theme;
      void syncNativeSystemBars(patch.theme);
    }
  };

  const createSessionForCard = async (
    card: CharacterCard,
    storyline?: StorylineItem
  ) => {
    const now = Date.now();
    const persona = activePersona || personas[0];
    let runtimeCard = card;
    if (isSealedCard(card)) {
      try {
        const bundle = await resolveRuntimeCardBundle(card, [], []);
        runtimeCard = bundle.card;
      } catch (err: unknown) {
        notify(err instanceof Error ? err.message : "加密保护卡读取失败");
        return;
      }
    }
    const openingRaw = storyline?.firstMes || runtimeCard.firstMes;
    const greetings = storyline
      ? [openingRaw]
      : [runtimeCard.firstMes, ...runtimeCard.alternateGreetings].filter(
          (g) => g && g.trim().length > 0
        );

    const renderedGreetings = greetings.map((g) =>
      evaluateMacros(g, {
        userName: persona?.name || "旅人",
        charName: card.name,
        variables: {},
      }).text
    );

    const sess: ChatSession = {
      id: makeId("sess"),
      cardId: card.id,
      activeStorylineId: storyline?.id,
      personaId: persona?.id || "",
      title: storyline ? `${card.name} · ${storyline.title}` : card.name,
      branchLabel: storyline ? `SL-${storyline.sortOrder}` : "主线",
      lastMessagePreview: stripHiddenForPreview(renderedGreetings[0] || card.tagline),
      variables: {},
      lorebookState: { stickyRemaining: {}, cooldownRemaining: {} },
      createdAt: now,
      updatedAt: now,
    };

    const firstMsg: ChatMessage | null = renderedGreetings.length
      ? {
          id: makeId("msg"),
          sessionId: sess.id,
          role: "assistant",
          speakerCardId: card.id,
          speakerName: card.name,
          seq: 0,
          activeSwipeIndex: 0,
          createdAt: now,
          swipes: renderedGreetings.map((txt, i) => ({
            id: makeId(`sw${i}`),
            content: txt,
            createdAt: now,
          })),
        }
      : null;

    await db.transaction("rw", [db.sessions, db.messages], async () => {
      await db.sessions.put(sess);
      if (firstMsg) await db.messages.put(firstMsg);
    });

    await reloadAll(sess.id);
    setActiveSection("chat");
    setChatViewMode("room");
  };

  const handleCreateGroupSession = async (opts: {
    title: string;
    memberCardIds: string[];
    worldCardIds: string[];
  }) => {
    const now = Date.now();
    const persona = activePersona || personas[0];
    const leadId = opts.worldCardIds[0] || opts.memberCardIds[0];
    const leadCard = cardMap.get(leadId);
    if (!leadCard) return;

    const firstSpeakerId = opts.worldCardIds[0] || opts.memberCardIds[0];
    let firstSpeaker = cardMap.get(firstSpeakerId) || leadCard;
    if (isSealedCard(firstSpeaker)) {
      try {
        const bundle = await resolveRuntimeCardBundle(firstSpeaker, [], []);
        firstSpeaker = bundle.card;
      } catch {
        // fallback to generic group intro
      }
    }
    const introText = evaluateMacros(
      firstSpeaker.firstMes ||
        `群聊「${opts.title}」已建立。各位角色已就位，随时可点名发言或自由推进剧情。`,
      {
        userName: persona?.name || "旅人",
        charName: firstSpeaker.name,
        variables: {},
      }
    ).text;

    const sess: ChatSession = {
      id: makeId("grp"),
      cardId: leadCard.id,
      isGroup: true,
      memberCardIds: opts.memberCardIds,
      worldCardIds: opts.worldCardIds,
      personaId: persona?.id || "",
      title: opts.title,
      branchLabel: "群像情景",
      lastMessagePreview: stripHiddenForPreview(introText),
      variables: {},
      lorebookState: { stickyRemaining: {}, cooldownRemaining: {} },
      createdAt: now,
      updatedAt: now,
    };

    const msg0: ChatMessage = {
      id: makeId("msg"),
      sessionId: sess.id,
      role: "assistant",
      speakerCardId: firstSpeaker.id,
      speakerName: firstSpeaker.name,
      seq: 0,
      activeSwipeIndex: 0,
      createdAt: now,
      swipes: [{ id: makeId("sw"), content: introText, createdAt: now }],
    };

    await db.transaction("rw", [db.sessions, db.messages], async () => {
      await db.sessions.put(sess);
      await db.messages.put(msg0);
    });

    await reloadAll(sess.id);
    setActiveSection("chat");
    setChatViewMode("room");
    notify(
      `已创建本地群聊「${opts.title}」（${opts.memberCardIds.length} 角色 + ${opts.worldCardIds.length} 大世界）`
    );
  };

  const runAssistantGeneration = async (
    sess: ChatSession,
    card: CharacterCard,
    historyForPrompt: ChatMessage[],
    options?: {
      appendToMessageId?: string;
      continueFromMessageId?: string;
      preferredSpeakerId?: string;
      overridePreset?: ApiPreset;
    }
  ) => {
    const basePreset = options?.overridePreset || activeApiPreset;
    // 输入框「联网」是会话级开关，节点默认只作新会话兜底
    const presetWithWeb: ApiPreset | null = basePreset
      ? { ...basePreset, enableWebSearch: sess.webSearchEnabled ?? basePreset.enableWebSearch ?? false }
      : null;
    let effectivePreset: ApiPreset | null = presetWithWeb;
    let routedInfo: { model: string; reason: string } | null = null;
    if (!activePersona || !activePromptPreset || !effectivePreset) {
      const msg = "缺少有效人设或 API 预设，请先在设置中检查。";
      setLastGenError({
        message: msg,
        model: effectivePreset?.model || "未配置",
        time: new Date().toLocaleTimeString(),
      });
      notify(msg);
      return;
    }

    // 智能分流：手动覆盖（纯净锁重试等）优先；小模型判定失败自动退回本地规则
    if (!options?.overridePreset && settings?.smartRoutingEnabled) {
      try {
        const budget = settings.smartRoutingBudget || "mid";
        const lastUserMsg = [...historyForPrompt].reverse().find((m) => m.role === "user");
        const lastAssistantMsg = [...historyForPrompt].reverse().find((m) => m.role === "assistant");
        const swipeText = (m?: ChatMessage) =>
          m ? m.swipes[m.activeSwipeIndex]?.content || m.swipes[0]?.content || "" : "";
        const routeInput = {
          userText: swipeText(lastUserMsg),
          recentAssistantText: swipeText(lastAssistantMsg).slice(0, 600),
          contentRating: settings.contentRating,
          intimacyPacing: settings.intimacyPacing,
        };
        let judgeText: string | null = null;
        if ((settings.smartRoutingJudge || "small_model") === "small_model") {
          try {
            const judgeBase = resolveArchiveApiPreset(
              effectivePreset,
              settings.smallModelConfig || DEFAULT_SMALL_MODEL_CONFIG
            );
            const judgePreset: ApiPreset = {
              ...judgeBase,
              thinkingEffort: "off",
              enablePromptCaching: false,
              enableWebSearch: false,
              enableToolCalling: false,
              maxTokens: 160,
            };
            const prompt = buildJudgePrompt({
              ...routeInput,
              budget,
              allowedModels: allowedRouteModels(effectivePreset, budget),
            });
            const judgeCtrl = new AbortController();
            const judgeTimer = setTimeout(() => judgeCtrl.abort(), 6000);
            try {
              let acc = "";
              const jr = await streamChatCompletion(
                judgePreset,
                [{ role: "user", content: prompt }],
                {
                  onDelta: (d) => {
                    acc += d;
                  },
                  onThinkingDelta: () => {},
                },
                judgeCtrl.signal,
                {
                  sessionId: sess.id,
                  priceTable: settings.modelPriceTable || DEFAULT_MODEL_PRICE_TABLE,
                }
              );
              judgeText = jr.content || acc;
            } finally {
              clearTimeout(judgeTimer);
            }
          } catch {
            judgeText = null;
          }
        }
        const routed = resolveRouteDecision({
          preset: effectivePreset,
          budget,
          input: routeInput,
          judgeText,
        });
        effectivePreset = routed.preset;
        if (routed.decision.modelId) {
          routedInfo = { model: routed.decision.modelId, reason: routed.decision.reasonZh };
        }
      } catch {
        // 分流任何异常都不阻断生成，保持当前节点继续
      }
    }

    const groupCtx = buildGroupContext(sess, options?.preferredSpeakerId);
    const speakerCard = groupCtx?.speakerCard || card;

    const relevantIds = new Set<string>([card.id]);
    const involvedCards: CharacterCard[] = [card];
    if (sess.isGroup && groupCtx) {
      for (const m of groupCtx.memberCards) {
        relevantIds.add(m.id);
        if (!involvedCards.some((x) => x.id === m.id)) involvedCards.push(m);
      }
      for (const w of groupCtx.worldCards) {
        relevantIds.add(w.id);
        if (!involvedCards.some((x) => x.id === w.id)) involvedCards.push(w);
      }
    }

    const scopedDbLore = lorebooks.filter((e) => e.cardId === null || relevantIds.has(e.cardId));
    const scopedDbRegex = regexScripts.filter((r) => r.cardId === null || relevantIds.has(r.cardId));

    let runtimeCard = card;
    let runtimeGroupCtx = groupCtx;
    let runtimeLorebooks = scopedDbLore;
    let runtimeRegex = scopedDbRegex;
    let antiLeakGuard = false;

    if (involvedCards.some((c) => isSealedCard(c))) {
      try {
        const pool = await resolveRuntimeCardsPool(involvedCards, scopedDbLore, scopedDbRegex);
        runtimeCard = pool.resolvedCards.get(card.id) || card;
        if (groupCtx) {
          runtimeGroupCtx = {
            speakerCard: pool.resolvedCards.get(groupCtx.speakerCard.id) || groupCtx.speakerCard,
            memberCards: groupCtx.memberCards.map((m) => pool.resolvedCards.get(m.id) || m),
            worldCards: groupCtx.worldCards.map((w) => pool.resolvedCards.get(w.id) || w),
          };
        }
        runtimeLorebooks = pool.lorebooks;
        runtimeRegex = pool.regexScripts;
        antiLeakGuard = pool.antiLeakGuard;
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : "加密保护卡读取失败";
        setLastGenError({
          message: errMsg,
          model: effectivePreset.model,
          time: new Date().toLocaleTimeString(),
        });
        notify(errMsg);
        return;
      }
    }

    const sl = sess.activeStorylineId
      ? (runtimeCard.storylines || []).find((x) => x.id === sess.activeStorylineId) || null
      : null;

    const assembled = assemblePrompt({
      sessionId: sess.id,
      card: runtimeCard,
      activeStoryline: sl,
      groupContext: runtimeGroupCtx,
      persona: activePersona,
      promptPreset: activePromptPreset,
      apiPreset: effectivePreset,
      messages: historyForPrompt,
      lorebooks: runtimeLorebooks,
      regexScripts: runtimeRegex,
      variables: sess.variables || {},
      lorebookState: sess.lorebookState || { stickyRemaining: {}, cooldownRemaining: {} },
      allowEnglishThinkingGlobal: settings?.allowEnglishThinkingGlobal ?? true,
      contentRating: settings?.contentRating || "12+",
      useCustomRatingDirective: settings?.useCustomRatingDirective ?? false,
      customRatingDirective: settings?.customRatingDirective,
      blockMinorObfuscationRegex: settings?.blockMinorObfuscationRegex ?? true,
      antiLeakGuard,
      sessionMemory: sess.memory,
      storyDirection: sess.storyDirection,
      hiddenBlockMode: settings?.hiddenBlockMode || "smart",
      enableTrailingActionChoices: settings?.enableTrailingActionChoices ?? true,
      trailingActionChoicesCount: settings?.trailingActionChoicesCount ?? 5,
      intimacyPacing: settings?.intimacyPacing || "direct",
    });

    const controller = new AbortController();
    abortRef.current = controller;
    setLastGenError(null);
    setIsStreaming(true);
    setStreamingStartedAt(Date.now());
    setStreamingSpeakerName(speakerCard.name);
    setStreamingText("");
    setStreamingThinking("");
    setStreamingToolActivities([]);

    let accText = "";
    let accThinking = "";
    let latestUsage: TokenUsage | undefined;
    const priceTable = settings?.modelPriceTable || DEFAULT_MODEL_PRICE_TABLE;

    try {
      const toolActivitiesAcc: ToolActivityRecord[] = [];
      // 工具调用：会话开关 > 节点默认 > 全局默认；仅 OpenAI 兼容协议走多轮循环
      const toolCallingOn =
        (sess.toolCallingEnabled ??
          effectivePreset.enableToolCalling ??
          settings?.toolCallingEnabled ??
          false) &&
        (effectivePreset.protocol === "openrouter" || effectivePreset.protocol === "openai");
      const streamCallbacks = {
        onDelta: (d: string) => {
          accText += d;
          setStreamingText(accText);
        },
        onThinkingDelta: (t: string) => {
          accThinking += t;
          setStreamingThinking(accThinking);
        },
        onUsage: (u: TokenUsage) => {
          latestUsage = u;
        },
      };
      let result: Awaited<ReturnType<typeof streamChatCompletion>> & {
        toolActivities?: ToolActivityRecord[];
      };
      if (toolCallingOn) {
        result = await streamChatCompletionWithTools(effectivePreset, assembled.messages, streamCallbacks, controller.signal, {
          sessionId: sess.id,
          priceTable,
          clientTools: getEnabledToolDefinitions(),
          executeTool: async (call) => {
            const r = await executeToolCall(call, {
              loreEntries: runtimeLorebooks.map((e) => ({
                title: e.title,
                keys: e.keys,
                content: e.content,
              })),
              memoryAnchors: (sess.memory?.anchors || []).map((a) => ({
                fact: a.fact,
                category: a.category,
                resolved: a.resolved,
              })),
              signal: controller.signal,
            });
            return { text: r.text, summaryZh: r.summaryZh, ok: r.ok };
          },
          maxRounds: 3,
          onToolActivity: (a) => {
            toolActivitiesAcc.push(a);
            setStreamingToolActivities([...toolActivitiesAcc]);
          },
        });
      } else {
        result = await streamChatCompletion(
          effectivePreset,
          assembled.messages,
          streamCallbacks,
          controller.signal,
          {
            sessionId: sess.id,
            priceTable,
          }
        );
      }

      const finalText = result.content || accText;
      const finalThinking = result.thinking || accThinking;
      const finalUsage = result.usage || latestUsage;
      const finalToolActivities =
        result.toolActivities && result.toolActivities.length > 0
          ? result.toolActivities
          : toolActivitiesAcc;
      const finalCitations = result.citations && result.citations.length > 0 ? result.citations : undefined;
      const now = Date.now();

      if (finalText.trim()) {
        let savedMsgId = "";
        const savedSwipeId = makeId("sw");

        let savedSeq =
          historyForPrompt.length > 0
            ? Math.max(...historyForPrompt.map((m) => m.seq)) + 1
            : 0;
        if (options?.continueFromMessageId) {
          const target = await db.messages.get(options.continueFromMessageId);
          if (target) {
            savedMsgId = target.id;
            savedSeq = target.seq;
            const curIdx = target.activeSwipeIndex;
            const nextSwipes = target.swipes.map((sw, idx) => {
              if (idx !== curIdx) return sw;
              const joined = `${sw.content}${sw.content.endsWith("\n") || finalText.startsWith("\n") ? "" : "\n\n"}${finalText.trimStart()}`;
              return {
                ...sw,
                content: joined,
                thinking: [sw.thinking, finalThinking].filter(Boolean).join("\n\n---\n\n") || undefined,
                usage: finalUsage || sw.usage,
                toolActivities: [...(sw.toolActivities || []), ...finalToolActivities].length > 0
                  ? [...(sw.toolActivities || []), ...finalToolActivities]
                  : undefined,
                webCitations: finalCitations?.length ? finalCitations : sw.webCitations,
              };
            });
            await db.messages.put({
              ...target,
              swipes: nextSwipes,
            });
          }
        } else if (options?.appendToMessageId) {
          const target = await db.messages.get(options.appendToMessageId);
          if (target) {
            savedMsgId = target.id;
            savedSeq = target.seq;
            const newSwipe = {
              id: savedSwipeId,
              content: finalText,
              thinking: finalThinking || undefined,
              usage: finalUsage,
              toolActivities: finalToolActivities.length > 0 ? finalToolActivities : undefined,
              webCitations: finalCitations,
              routedModel: routedInfo?.model,
              routedReason: routedInfo?.reason,
              createdAt: now,
            };
            await db.messages.put({
              ...target,
              swipes: [...target.swipes, newSwipe],
              activeSwipeIndex: target.swipes.length,
            });
          }
        } else {
          savedMsgId = makeId("msg");
          await db.messages.put({
            id: savedMsgId,
            sessionId: sess.id,
            role: "assistant",
            speakerCardId: speakerCard.id,
            speakerName: speakerCard.name,
            seq: savedSeq,
            activeSwipeIndex: 0,
            createdAt: now,
            swipes: [
              {
                id: savedSwipeId,
                content: finalText,
                thinking: finalThinking || undefined,
                usage: finalUsage,
                toolActivities: finalToolActivities.length > 0 ? finalToolActivities : undefined,
                webCitations: finalCitations,
                routedModel: routedInfo?.model,
                routedReason: routedInfo?.reason,
                createdAt: now,
              },
            ],
          });
        }

        // 0-Token local capture: extract 1-step short-term beat & +ANCHOR / -ANCHOR from hidden block!
        const defaultAutoSteps = settings?.memoryAutoArchiveSteps ?? 10;
        let nextMemoryState = normalizeSessionMemory(sess.memory, defaultAutoSteps);
        const replyDeltas = extractMemoryDeltasFromReply(finalText, savedSeq);
        const mergedDeltas = mergeReplyMemoryDeltas(
          nextMemoryState,
          replyDeltas,
          savedSeq,
          () => makeId("anc")
        );
        if (
          mergedDeltas.addedStepBeat ||
          mergedDeltas.addedAnchorCount > 0 ||
          mergedDeltas.resolvedCount > 0
        ) {
          nextMemoryState = mergedDeltas.next;
        }

        await db.sessions.update(sess.id, {
          memory: nextMemoryState,
          lastMessagePreview: stripHiddenForPreview(finalText),
          variables: assembled.updatedVariables,
          lorebookState: assembled.nextLorebookState,
          updatedAt: now,
        });
        await reloadAll(sess.id);

        if (mergedDeltas.addedAnchorCount > 0) {
          notify(t("已自动记录 " + (mergedDeltas.addedAnchorCount) + " 条细节锚点。", "Saved " + (mergedDeltas.addedAnchorCount) + " detail anchors."));
        }

        // Silent background incremental auto-archive when enabled & threshold reached
        const effectiveAutoEnabled =
          nextMemoryState.enabled &&
          (nextMemoryState.autoArchive || defaultAutoSteps > 0);
        const effectiveBatchSize =
          nextMemoryState.autoArchive
            ? nextMemoryState.batchSize
            : defaultAutoSteps > 0
            ? defaultAutoSteps
            : nextMemoryState.batchSize;

        if (effectiveAutoEnabled && !autoArchivingRef.current.has(sess.id)) {
          const latestMsgs = await db.messages
            .where("sessionId")
            .equals(sess.id)
            .sortBy("seq");
          const cands = getArchiveCandidateMessages(latestMsgs, nextMemoryState);
          if (cands.length >= effectiveBatchSize) {
            autoArchivingRef.current.add(sess.id);
            const batch = cands.slice(0, effectiveBatchSize);
            const sessIdSnap = sess.id;
            const cardNameSnap = card.name;
            const personaNameSnap = activePersona.name;
            const archivePreset = resolveArchiveApiPreset(
              effectivePreset,
              settings?.smallModelConfig
            );
            runIncrementalMemoryArchive({
              apiPreset: archivePreset,
              cardName: cardNameSnap,
              personaName: personaNameSnap,
              batchMessages: batch,
              existingAnchors: nextMemoryState.anchors,
              shortTermSteps: nextMemoryState.shortTermSteps,
            })
              .then(async (archRes) => {
                const freshSess = await db.sessions.get(sessIdSnap);
                if (!freshSess) return;
                const curMem = normalizeSessionMemory(freshSess.memory, defaultAutoSteps);
                const resolvedSet = new Set(archRes.resolvedAnchorIds);
                const updatedAnchors = curMem.anchors.map((a) =>
                  resolvedSet.has(a.id) ? { ...a, resolved: true } : a
                );
                const nextMem: SessionMemoryState = {
                  ...curMem,
                  archivedUpToSeq: Math.max(curMem.archivedUpToSeq, archRes.chapter.toSeq),
                  chapters: [...curMem.chapters, archRes.chapter].sort(
                    (a, b) => a.fromSeq - b.fromSeq
                  ),
                  anchors: [...archRes.newAnchors, ...updatedAnchors],
                  updatedAt: Date.now(),
                };
                const patchedSess = { ...freshSess, memory: nextMem };
                await db.sessions.put(patchedSess);
                setSessions((prev) =>
                  prev.map((s) => (s.id === sessIdSnap ? patchedSess : s))
                );
                notify(
                  t("已归档第 " + (archRes.chapter.fromSeq + 1) + " 至 " + (archRes.chapter.toSeq + 1) + " 条消息，提取 " + (archRes.newAnchors.length) + " 条锚点。", "Archived messages " + (archRes.chapter.fromSeq + 1) + "–" + (archRes.chapter.toSeq + 1) + " and extracted " + (archRes.newAnchors.length) + " anchors.")
                );
              })
              .catch(() => {
                // Silent failure — user can still archive manually anytime
              })
              .finally(() => {
                autoArchivingRef.current.delete(sessIdSnap);
              });
          }
        }

        if (isOpenRouterPreset(effectivePreset) && effectivePreset.apiKey.trim()) {
          window.setTimeout(() => {
            refreshOpenRouterCredits(effectivePreset).catch(() => {});
          }, 1200);
        }

        // Silent background billing & routed-node reconciliation via /api/openrouter/generation/:id (~1s delay)
        const genId = result.generationId || finalUsage?.generationId;
        const needsReconcile =
          effectivePreset.protocol === "openrouter" &&
          Boolean(genId) &&
          (!finalUsage ||
            finalUsage.costUsd === undefined ||
            finalUsage.isEstimatedCost ||
            !finalUsage.providerName);

        if (needsReconcile && genId && savedMsgId) {
          const apiKeySnapshot = effectivePreset.apiKey;
          const modelSnapshot = effectivePreset.model;
          window.setTimeout(async () => {
            try {
              const reconciled = await reconcileOpenRouterGeneration(
                genId,
                apiKeySnapshot,
                finalUsage,
                modelSnapshot,
                priceTable
              );
              if (!reconciled) return;
              const freshMsg = await db.messages.get(savedMsgId);
              if (!freshMsg) return;
              const patchedSwipes = freshMsg.swipes.map((sw) =>
                sw.id === savedSwipeId ? { ...sw, usage: reconciled } : sw
              );
              await db.messages.put({ ...freshMsg, swipes: patchedSwipes });
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === savedMsgId ? { ...m, swipes: patchedSwipes } : m
                )
              );
            } catch {
              // Silent fallback: keep SSE usage / local estimate intact
            }
          }, 1000);
        }
      } else {
        const emptyReason = finalThinking.trim()
          ? `模型仅输出了思考过程（${finalThinking.length} 字）但正文为空，可能是 Max Tokens 偏小导致截断，建议调大 Max Tokens 后重试。`
          : "上游接口已连接但返回了空回复（未收到有效正文，可能触发模型内容审查、网络提前断开或所选节点异常），请点下方「重新生成」重试或切换模型。";
        setLastGenError({
          message: emptyReason,
          model: effectivePreset.model,
          time: new Date().toLocaleTimeString(),
        });
        notify(emptyReason);
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "AbortError") {
        if (accText.trim() && !options?.appendToMessageId) {
          const now = Date.now();
          const nextSeq =
            historyForPrompt.length > 0
              ? Math.max(...historyForPrompt.map((m) => m.seq)) + 1
              : 0;
          await db.messages.put({
            id: makeId("msg"),
            sessionId: sess.id,
            role: "assistant",
            speakerCardId: speakerCard.id,
            speakerName: speakerCard.name,
            seq: nextSeq,
            activeSwipeIndex: 0,
            createdAt: now,
            swipes: [
              {
                id: makeId("sw"),
                content: accText,
                thinking: accThinking || undefined,
                createdAt: now,
              },
            ],
          });
          await reloadAll(sess.id);
        }
        notify("已中止本次生成。");
      } else {
        const errMsg = err instanceof Error ? err.message : String(err);
        setLastGenError({
          message: errMsg,
          model: effectivePreset.model,
          time: new Date().toLocaleTimeString(),
        });
        notify(errMsg);
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
      setStreamingStartedAt(null);
      setStreamingSpeakerName("");
      setStreamingText("");
      setStreamingThinking("");
      setStreamingToolActivities([]);
    }
  };

  const handleSendMessage = async (text: string, preferredSpeakerId?: string) => {
    if (!activeSession || !activeCard) return;
    const now = Date.now();
    const nextSeq = messages.length > 0 ? Math.max(...messages.map((m) => m.seq)) + 1 : 0;
    const userMsg: ChatMessage = {
      id: makeId("msg"),
      sessionId: activeSession.id,
      role: "user",
      speakerName: activePersona?.name,
      seq: nextSeq,
      activeSwipeIndex: 0,
      createdAt: now,
      swipes: [{ id: makeId("sw"), content: text, createdAt: now }],
    };
    await db.messages.put(userMsg);
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    await db.sessions.update(activeSession.id, {
      updatedAt: now,
      lastMessagePreview: stripHiddenForPreview(text),
    });

    await runAssistantGeneration(activeSession, activeCard, updatedMessages, {
      preferredSpeakerId,
    });
  };

  const handleTriggerGroupSpeaker = async (speakerCardId: string) => {
    if (!activeSession || !activeCard || isStreaming) return;
    await runAssistantGeneration(activeSession, activeCard, messages, {
      preferredSpeakerId: speakerCardId,
    });
  };

  const handleRegenerateMessage = async (messageId: string) => {
    if (!activeSession || !activeCard || isStreaming) return;
    const target = messages.find((m) => m.id === messageId);
    if (!target) return;
    const prefix = messages.filter((m) => m.seq < target.seq);
    await runAssistantGeneration(activeSession, activeCard, prefix, {
      appendToMessageId: messageId,
      preferredSpeakerId: target.speakerCardId,
    });
  };

  const handleContinueMessage = async (messageId: string) => {
    if (!activeSession || !activeCard || isStreaming) return;
    const target = messages.find((m) => m.id === messageId);
    if (!target || target.role !== "assistant") return;
    const prefix = messages.filter((m) => m.seq <= target.seq);
    const continueDirective: ChatMessage = {
      id: makeId("tmp_cont"),
      sessionId: activeSession.id,
      role: "user",
      swipes: [
        {
          id: makeId("sw"),
          content: "【续写指令】请直接紧接着上一条角色回复的末尾自然续写后续段落，保持相同的语气、人称与文风；不要重复前文，也不要输出额外说明。",
          createdAt: Date.now(),
        },
      ],
      activeSwipeIndex: 0,
      seq: target.seq + 0.5,
      createdAt: Date.now(),
    };
    await runAssistantGeneration(activeSession, activeCard, [...prefix, continueDirective], {
      continueFromMessageId: messageId,
      preferredSpeakerId: target.speakerCardId,
    });
  };

  const handleToggleExcludeMessage = async (messageId: string) => {
    const target = messages.find((m) => m.id === messageId);
    if (!target) return;
    const nextVal = !target.excludedFromContext;
    await db.messages.update(messageId, { excludedFromContext: nextVal });
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, excludedFromContext: nextVal } : m))
    );
    notify(nextVal ? "已设为「不发给模型」（仍保留在聊天记录）" : "已恢复发给模型");
  };

  const handleSwipe = async (messageId: string, delta: number) => {
    const target = messages.find((m) => m.id === messageId);
    if (!target || target.swipes.length <= 1) return;
    const nextIdx =
      (target.activeSwipeIndex + delta + target.swipes.length) % target.swipes.length;
    await db.messages.update(messageId, { activeSwipeIndex: nextIdx });
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, activeSwipeIndex: nextIdx } : m))
    );
  };

  const handleEditMessage = async (messageId: string, newText: string) => {
    const target = messages.find((m) => m.id === messageId);
    if (!target) return;
    const nextSwipes = target.swipes.map((s, idx) =>
      idx === target.activeSwipeIndex ? { ...s, content: newText } : s
    );
    await db.messages.update(messageId, { swipes: nextSwipes });
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, swipes: nextSwipes } : m))
    );
  };

  const handleDeleteMessage = async (messageId: string) => {
    await db.messages.delete(messageId);
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
  };

  const handleTruncateAfter = async (messageId: string) => {
    const target = messages.find((m) => m.id === messageId);
    if (!target) return;
    const toDelete = messages.filter((m) => m.seq > target.seq).map((m) => m.id);
    if (toDelete.length) {
      await db.messages.bulkDelete(toDelete);
      setMessages((prev) => prev.filter((m) => m.seq <= target.seq));
      notify(`已截断该楼之后的 ${toDelete.length} 条消息。`);
    }
  };

  const handleStoryDirection = async (direction: string, continueStory: boolean) => {
    if (!activeSession || !activeCard || isStreaming || abortRef.current) return;
    const storyDirection = direction.trim().slice(0, 4000) || undefined;
    const updated = await db.sessions.update(activeSession.id, { storyDirection });
    if (!updated) throw new Error(t("对话已关闭", "This chat has been closed."));
    const updatedSession = { ...activeSession, storyDirection };
    setSessions((prev) => prev.map((session) => session.id === updatedSession.id
      ? { ...session, storyDirection }
      : session));
    if (continueStory && storyDirection) {
      void runAssistantGeneration(updatedSession, activeCard, messages);
    }
  };

  const handleForkFromMessage = async (messageId: string) => {
    if (!activeSession || isStreaming || abortRef.current) return;
    const target = messages.find((m) => m.id === messageId);
    if (!target) return;
    const now = Date.now();
    const isEarlier = messages.some((message) => message.seq > target.seq);
    const checkpoint = isEarlier
      ? activeSession.checkpoints?.find((entry) => entry.lastSeq === target.seq)
      : undefined;
    const memory = activeSession.memory;
    const chapters = memory?.chapters.filter((chapter) => chapter.toSeq <= target.seq) ?? [];
    const forkSess: ChatSession = {
      ...activeSession,
      id: makeId("sess"),
      branchLabel: t(`分支 #${target.seq + 1}`, `Branch #${target.seq + 1}`),
      forkedFromSessionId: activeSession.id,
      lastMessagePreview: stripHiddenForPreview(
        (target.swipes[target.activeSwipeIndex] ?? target.swipes[0])?.content ?? ""
      ),
      checkpoints: [],
      ...(isEarlier ? {
        variables: checkpoint?.variablesSnapshot ?? {},
        lorebookState: checkpoint?.lorebookStateSnapshot ?? { stickyRemaining: {}, cooldownRemaining: {} },
        memory: memory && {
          ...memory,
          chapters,
          archivedUpToSeq: chapters.reduce((seq, chapter) => Math.max(seq, chapter.toSeq), -1),
          shortTermSteps: memory.shortTermSteps?.filter((step) => step.seq <= target.seq),
          anchors: memory.anchors.filter((anchor) => anchor.sourceSeq !== undefined && anchor.sourceSeq <= target.seq),
        },
      } : {}),
      createdAt: now,
      updatedAt: now,
    };
    const copied = messages
      .filter((m) => m.seq <= target.seq)
      .map((m) => ({ ...m, id: makeId("msg"), sessionId: forkSess.id }));
    await db.transaction("rw", [db.sessions, db.messages, db.chatAppearances], async () => {
      await db.sessions.put(forkSess);
      await db.messages.bulkPut(copied);
      const appearance = await db.chatAppearances.get(activeSession.id);
      if (appearance) await db.chatAppearances.put({ ...appearance, sessionId: forkSess.id });
    });
    setLastGenError(null);
    await reloadAll(forkSess.id);
    notify(t(`已从第 ${target.seq + 1} 条消息创建新分支。`, `Created a branch from message ${target.seq + 1}.`));
  };

  const handleChangeContentRating = async (rating: ContentRating) => {
    await updateSettings({ contentRating: rating });
    const meta = CONTENT_RATING_OPTIONS.find((x) => x.id === rating);
    notify(
      `全站分级已切换为「${meta?.label || rating}」（已同步对话 / AI 润色 / Furry 广场）`
    );
  };

  const handleSaveCheckpoint = async (customName?: string, upToMessageId?: string) => {
    if (!activeSession) return;
    const sorted = messages.slice().sort((a, b) => a.seq - b.seq);
    let snapshotMsgs = sorted;
    if (upToMessageId) {
      const target = sorted.find((m) => m.id === upToMessageId);
      if (target) {
        snapshotMsgs = sorted.filter((m) => m.seq <= target.seq);
      }
    }
    if (snapshotMsgs.length === 0) {
      notify("当前还没有可存档的消息。");
      return;
    }
    const lastMsg = snapshotMsgs[snapshotMsgs.length - 1];
    const lastSwipe = lastMsg.swipes[lastMsg.activeSwipeIndex] || lastMsg.swipes[0];
    const now = Date.now();
    const existing = activeSession.checkpoints || [];
    const cp: ChatCheckpoint = {
      id: makeId("cp"),
      name:
        customName?.trim() ||
        `存档 #${existing.length + 1}（截至第 ${lastMsg.seq + 1} 楼）`,
      createdAt: now,
      messageCount: snapshotMsgs.length,
      lastSeq: lastMsg.seq,
      previewText: stripHiddenForPreview(lastSwipe?.content || "").slice(0, 120),
      messagesSnapshot: JSON.parse(JSON.stringify(snapshotMsgs)),
      variablesSnapshot: JSON.parse(JSON.stringify(activeSession.variables || {})),
      lorebookStateSnapshot: JSON.parse(
        JSON.stringify(
          activeSession.lorebookState || { stickyRemaining: {}, cooldownRemaining: {} }
        )
      ),
    };
    const nextCheckpoints = [cp, ...existing].slice(0, 30);
    const updatedSession: ChatSession = {
      ...activeSession,
      checkpoints: nextCheckpoints,
      updatedAt: now,
    };
    await db.sessions.put(updatedSession);
    setSessions((prev) =>
      prev.map((s) => (s.id === updatedSession.id ? updatedSession : s))
    );
    notify(`已保存存档「${cp.name}」（共 ${cp.messageCount} 楼）`);
  };

  const handleLoadCheckpoint = async (checkpointId: string) => {
    if (!activeSession || isStreaming) return;
    const cp = (activeSession.checkpoints || []).find((x) => x.id === checkpointId);
    if (!cp) return;
    const now = Date.now();
    const restoredMsgs: ChatMessage[] = cp.messagesSnapshot.map((m) => ({
      ...m,
      sessionId: activeSession.id,
    }));
    const updatedSession: ChatSession = {
      ...activeSession,
      variables: JSON.parse(JSON.stringify(cp.variablesSnapshot || {})),
      lorebookState: JSON.parse(
        JSON.stringify(
          cp.lorebookStateSnapshot || { stickyRemaining: {}, cooldownRemaining: {} }
        )
      ),
      lastMessagePreview: cp.previewText || activeSession.lastMessagePreview,
      updatedAt: now,
    };
    await db.transaction("rw", [db.sessions, db.messages], async () => {
      await db.messages.where("sessionId").equals(activeSession.id).delete();
      if (restoredMsgs.length) await db.messages.bulkPut(restoredMsgs);
      await db.sessions.put(updatedSession);
    });
    setLastGenError(null);
    await reloadAll(activeSession.id);
    notify(`已读档恢复至「${cp.name}」（共 ${restoredMsgs.length} 楼）`);
  };

  const handleBranchFromCheckpoint = async (checkpointId: string) => {
    if (!activeSession) return;
    const cp = (activeSession.checkpoints || []).find((x) => x.id === checkpointId);
    if (!cp) return;
    const now = Date.now();
    const branchSess: ChatSession = {
      ...activeSession,
      id: makeId("sess"),
      branchLabel: `读档分支 · ${cp.name.slice(0, 12)}`,
      forkedFromSessionId: activeSession.id,
      variables: JSON.parse(JSON.stringify(cp.variablesSnapshot || {})),
      lorebookState: JSON.parse(
        JSON.stringify(
          cp.lorebookStateSnapshot || { stickyRemaining: {}, cooldownRemaining: {} }
        )
      ),
      lastMessagePreview: cp.previewText || activeSession.lastMessagePreview,
      checkpoints: [],
      createdAt: now,
      updatedAt: now,
    };
    const copiedMsgs: ChatMessage[] = cp.messagesSnapshot.map((m) => ({
      ...m,
      id: makeId("msg"),
      sessionId: branchSess.id,
    }));
    await db.transaction("rw", [db.sessions, db.messages], async () => {
      await db.sessions.put(branchSess);
      if (copiedMsgs.length) await db.messages.bulkPut(copiedMsgs);
    });
    setLastGenError(null);
    await reloadAll(branchSess.id);
    notify(`已从存档「${cp.name}」开启新剧情分支（原进度已保留）`);
  };

  const handleDeleteCheckpoint = async (checkpointId: string) => {
    if (!activeSession) return;
    const nextCheckpoints = (activeSession.checkpoints || []).filter(
      (x) => x.id !== checkpointId
    );
    const updatedSession: ChatSession = {
      ...activeSession,
      checkpoints: nextCheckpoints,
    };
    await db.sessions.put(updatedSession);
    setSessions((prev) =>
      prev.map((s) => (s.id === updatedSession.id ? updatedSession : s))
    );
    notify("已删除该存档点。");
  };

  const handleNewChat = async () => {
    if (!activeSession) return;
    if (isStreaming) abortRef.current?.abort();
    setLastGenError(null);
    if (activeSession.isGroup) {
      await handleCreateGroupSession({
        title: `${activeSession.title}（新局）`,
        memberCardIds: activeSession.memberCardIds || [],
        worldCardIds: activeSession.worldCardIds || [],
      });
    } else if (activeCard) {
      const sl = activeSession.activeStorylineId
        ? (activeCard.storylines || []).find((x) => x.id === activeSession.activeStorylineId)
        : undefined;
      await createSessionForCard(activeCard, sl);
      notify(`已为「${activeCard.name}」新开一局对话（旧对话保留在左侧列表）`);
    }
  };

  const handleEndChat = async () => {
    if (!activeSession) return;
    if (isStreaming) abortRef.current?.abort();
    const closingId = activeSession.id;
    const closingTitle = activeSession.title;
    setLastGenError(null);
    await db.transaction("rw", [db.sessions, db.messages, db.chatAppearances], async () => {
      await db.sessions.delete(closingId);
      await db.chatAppearances.delete(closingId);
      await db.messages.where("sessionId").equals(closingId).delete();
    });
    await reloadAll();
    setChatViewMode("list");
    notify(`已结束并关闭对话「${closingTitle}」`);
  };

  const handleSavePersona = async (persona: Persona) => {
    await db.personas.put(persona);
    setPersonas((prev) => {
      const exists = prev.some((p) => p.id === persona.id);
      return exists ? prev.map((p) => (p.id === persona.id ? persona : p)) : [...prev, persona];
    });
    notify(`已保存我的自设身份「${persona.name}」`);
  };

  const handleDeletePersona = async (id: string) => {
    await db.personas.delete(id);
    const remaining = personas.filter((p) => p.id !== id);
    setPersonas(remaining);
    if (activePersona?.id === id && remaining[0]) {
      if (activeSession) {
        await db.sessions.update(activeSession.id, { personaId: remaining[0].id });
        setSessions((prev) =>
          prev.map((s) =>
            s.id === activeSession.id ? { ...s, personaId: remaining[0].id } : s
          )
        );
      }
      await updateSettings({ activePersonaId: remaining[0].id });
    }
    notify("已删除该自设身份。");
  };

  const setCardSeries = async (cardId: string, input: string) => {
    const name = input.trim().replace(/\s+/g, " ").slice(0, 60);
    const existing = cards.find((card) => card.seriesName?.toLowerCase() === name.toLowerCase());
    const seriesName = existing?.seriesName ?? (name || undefined);
    const updated = await db.cards.update(cardId, { seriesName });
    if (!updated) throw new Error(t("角色卡不存在", "Character card not found."));
    setCards((prev) => prev.map((card) => card.id === cardId ? { ...card, seriesName } : card));
  };

  const handleSafeUpdateCard = async (updated: CharacterCard) => {
    const existing = cardMap.get(updated.id);
    if (existing && isSealedCard(existing)) {
      if (existing.protection?.allowPlayerStyleTweak === false) {
        notify("该角色卡已开启作者保护锁（Lv.1），禁止修改设定与偏好。");
        return;
      }
      // Sealed cards only permit toggling englishLosslessCn; all other fields stay untouched
      const safePatch: CharacterCard = {
        ...existing,
        englishLosslessCn: updated.englishLosslessCn,
        updatedAt: Date.now(),
      };
      await db.cards.put(safePatch);
      setCards((prev) => prev.map((c) => (c.id === safePatch.id ? safePatch : c)));
      return;
    }
    await db.cards.put(updated);
    setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const handleImportFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    let lastCard: CharacterCard | null = null;
    let importedNonCard = false;
    for (const f of files) {
      try {
        const lowerName = f.name.toLowerCase();
        const isBinaryCardFile =
          lowerName.endsWith(".png") ||
          lowerName.endsWith(".charx") ||
          lowerName.endsWith(".zip") ||
          f.type.startsWith("image/");
        if (!isBinaryCardFile && f.size <= 15 * 1024 * 1024) {
          const text = await f.text();
          const trimmed = text.trimStart();
          if (lowerName.endsWith(".json") || trimmed.startsWith("{") || trimmed.startsWith("[")) {
            const kind = detectSillyTavernJsonKind(text);
            if (kind === "preset") {
              const blockMinor = settings?.blockMinorObfuscationRegex ?? true;
              const res = parseSillyTavernPresetJson(text, f.name, { blockMinorObfuscation: blockMinor });
              await db.promptPresets.put(res.preset);
              setPromptPresets((prev) => [...prev.filter((p) => p.id !== res.preset.id), res.preset]);
              await updateSettings({ activePromptPresetId: res.preset.id });
              let bundledRxCount = 0;
              if (res.bundledRegexScripts?.length) {
                for (const rx of res.bundledRegexScripts) {
                  await db.regexScripts.put(rx);
                }
                bundledRxCount = res.bundledRegexScripts.length;
              }
              importedNonCard = true;
              notify(
                `已自动识别并导入 ST 预设「${res.preset.name}」：${res.enabledBlocks}/${res.preset.blocks.length} 模块启用${bundledRxCount ? ` · 附带正则 ${bundledRxCount} 条` : ""}${res.blockedRegexCount ? ` · 已拦截 ${res.blockedRegexCount} 条疑似未成年词伪装正则` : ""}`
              );
              continue;
            }
            if (kind === "regex") {
              const blockMinor = settings?.blockMinorObfuscationRegex ?? true;
              const { scripts, skipped, blockedCount } = parseSillyTavernRegexJson(
                text,
                null,
                regexScripts.length * 10,
                { blockMinorObfuscation: blockMinor }
              );
              for (const s of scripts) {
                await db.regexScripts.put(s);
              }
              importedNonCard = true;
              notify(
                `已自动识别并导入 ${scripts.length} 条全局正则脚本${blockedCount > 0 ? `（已拦截 ${blockedCount} 条疑似未成年词伪装正则）` : ""}${skipped > 0 ? `（跳过 ${skipped} 条无效项）` : ""}`
              );
              continue;
            }
            if (kind === "lorebook") {
              const { entries, skipped } = parseSillyTavernLorebookJson(text, null);
              for (const entry of entries) {
                await db.lorebooks.put(entry);
              }
              importedNonCard = true;
              notify(
                `已自动识别并导入 ${entries.length} 条全局世界书词条${skipped > 0 ? `（跳过 ${skipped} 条空词条）` : ""}`
              );
              continue;
            }
          }
        }
        const res = await importCardFile(f);
        lastCard = res.card;
        notify(
          res.isSealed
            ? t("已导入作者保护卡「" + (res.card.name) + "」，含 " + (res.lorebookCount) + " 条世界书和 " + (res.regexCount) + " 条正则，仅限本地游玩。", "Imported protected card “" + (res.card.name) + "” for local play with " + (res.lorebookCount) + " lorebook entries and " + (res.regexCount) + " regex rules.")
            : `已导入「${res.card.name}」（世界书 ${res.lorebookCount} 条 · 正则 ${res.regexCount} 条 · 资源 ${res.assetCount} 项）`
        );
      } catch (err: unknown) {
        notify(`导入 ${f.name} 失败：${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (lastCard) {
      await reloadAll();
      await createSessionForCard(lastCard);
    } else if (importedNonCard) {
      await reloadAll();
    }
  };

  // 工坊里的整个系列：逐张下载（已在卡库里的直接沿用，不重复导入），
  // 统一归入同名系列并记住顺序；「开玩」时从第一张开始。
  const importWorkshopSeries = async (
    item: DiscoverCardItem,
    members: DiscoverCardItem[],
    openImmediately: boolean
  ) => {
    const wanted = (item.series?.name ?? item.name).trim().replace(/\s+/g, " ").slice(0, 60);
    const seriesName =
      cards.find((card) => card.seriesName?.toLowerCase() === wanted.toLowerCase())?.seriesName ?? wanted;
    const ready: CharacterCard[] = [];
    let failure: string | null = null;
    for (const [position, member] of members.entries()) {
      try {
        let card = cards.find((c) => c.source === member.source && c.remoteId === member.remoteId);
        if (!card) {
          const { bytes, filename, coverBlob } = await downloadDiscoverCardBinary(member);
          card = (await importCardFromBinary(bytes, filename, {
            source: member.source,
            remoteId: member.remoteId,
            coverBlob,
            autoEnableLosslessCn: true,
          })).card;
        }
        const seriesOrder = member.series?.index ?? position;
        await db.cards.update(card.id, { seriesName, seriesOrder });
        ready.push({ ...card, seriesName, seriesOrder });
      } catch (err: unknown) {
        failure = `「${member.name}」：${err instanceof Error ? err.message : String(err)}`;
        break;
      }
    }
    await reloadAll();
    if (failure) {
      notify(
        t(
          `系列「${seriesName}」只导入了 ${ready.length}/${members.length} 张，第 ${ready.length + 1} 张失败：${failure}`,
          `Series “${seriesName}”: imported ${ready.length}/${members.length} cards; card ${ready.length + 1} failed: ${failure}`
        )
      );
      return;
    }
    if (openImmediately && ready[0]) await createSessionForCard(ready[0]);
    notify(
      openImmediately
        ? t(
            `系列「${seriesName}」共 ${ready.length} 张已入库，已从第一张「${ready[0]?.name}」开始对话。`,
            `Series “${seriesName}” (${ready.length} cards) is in your library; chat opened on the first card “${ready[0]?.name}”.`
          )
        : t(
            `系列「${seriesName}」共 ${ready.length} 张已加入卡库。`,
            `Series “${seriesName}” (${ready.length} cards) was added to your library.`
          )
    );
  };

  const handleImportFromDiscover = async (
    item: DiscoverCardItem,
    openImmediately: boolean
  ) => {
    if (item.seriesMembers && item.seriesMembers.length > 1) {
      await importWorkshopSeries(item, item.seriesMembers, openImmediately);
      return;
    }
    try {
      const { bytes, filename, coverBlob } = await downloadDiscoverCardBinary(item);
      const imported = await importCardFromBinary(bytes, filename, {
        source: item.source,
        remoteId: item.remoteId,
        coverBlob,
        autoEnableLosslessCn: true,
      });
      await reloadAll();
      if (openImmediately) {
        await createSessionForCard(imported.card);
        notify(
          t(
            `${imported.isSealed ? "作者保护卡 " : ""}「${imported.card.name}」已入库并开始对话。${imported.card.englishLosslessCn ? "已开启简体中文回复。" : ""}`,
            `Added ${imported.isSealed ? "protected card " : ""}“${imported.card.name}” to your library and opened it in chat.${imported.card.englishLosslessCn ? " Simplified Chinese replies are enabled." : ""}`
          )
        );
      } else {
        notify(
          t(
            `${imported.isSealed ? "作者保护卡 " : ""}「${imported.card.name}」已加入卡库，含 ${imported.lorebookCount} 条世界书。`,
            `Added ${imported.isSealed ? "protected card " : ""}“${imported.card.name}” to your library with ${imported.lorebookCount} lorebook entries.`
          )
        );
      }
    } catch (err: unknown) {
      notify(`拉取卡片失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleImportFromUrl = async (url: string) => {
    try {
      const { bytes, filename, coverBlob } = await downloadCardFromDirectUrl(url);
      const imported = await importCardFromBinary(bytes, filename, {
        source: "url",
        coverBlob,
        autoEnableLosslessCn: true,
      });
      await reloadAll();
      await createSessionForCard(imported.card);
      notify(
        t(
          `${imported.isSealed ? "作者保护卡 " : ""}「${imported.card.name}」已从链接导入并开始对话。`,
          `Imported ${imported.isSealed ? "protected card " : ""}“${imported.card.name}” from the link and opened it in chat.`
        )
      );
    } catch (err: unknown) {
      notify(`URL 直拉失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleUpdateSessionMemory = async (nextMemory: SessionMemoryState) => {
    if (!activeSession) return;
    const updated: ChatSession = {
      ...activeSession,
      memory: nextMemory,
      updatedAt: Date.now(),
    };
    await db.sessions.put(updated);
    setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const ensureWorkshopTagAndExport = async (
    cardId: string,
    format: "png" | "json",
    tagToInject?: string,
    protection?: CardExportProtectionOptions
  ) => {
    try {
      const c = await db.cards.get(cardId);
      if (!c) {
        notify("角色卡不存在。");
        return;
      }
      if (isSealedCard(c)) {
        notify("该角色卡已开启作者保护锁（Lv.1），禁止导出明文或二次打包。");
        return;
      }
      if (tagToInject) {
        const nextTags = buildWorkshopExportTags(c.tags, tagToInject);
        const updated = { ...c, tags: nextTags, updatedAt: Date.now() };
        await db.cards.put(updated);
        setCards((prev) => prev.map((x) => (x.id === cardId ? updated : x)));
      }
      const res =
        format === "png"
          ? await exportCardAsPngBlob(cardId, { protection })
          : await exportCardAsJsonBlob(cardId, { protection });
      const saved = await saveFileOnDevice(res.blob, res.filename);
      if (saved.native) {
        notify(
          res.isSealed
            ? t("已保存保护卡到「" + (saved.savedPath) + "」。本机原稿仍可编辑。", "Saved the protected card to “" + (saved.savedPath) + "”. The local original is still editable.")
            : `已保存至手机「${saved.savedPath}」`
        );
      } else if (!tagToInject) {
        notify(
          res.isSealed
            ? t("已导出保护卡 " + (res.filename) + "。本机原稿仍可编辑。", "Exported protected card " + (res.filename) + ". The local original is still editable.")
            : `已导出 ${format === "png" ? "PNG 原卡" : "V3 JSON"}：${res.filename}`
        );
      }
    } catch (err: unknown) {
      notify(`导出失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleCreateCard = async (kind: "character" | "world"): Promise<CharacterCard> => {
    const now = Date.now();
    const blank: CharacterCard = {
      id: makeId("card"),
      name: kind === "world" ? "新建 Furry 大世界底座" : "新建原创兽人角色",
      cardKind: kind,
      species: kind === "world" ? "全兽人世界观" : "狐族 / 犬科",
      gender: "any",
      tagline:
        kind === "world"
          ? "可拉入多角色群聊的共享大世界规则卡"
          : "自定义长篇 Furry 叙事角色卡（无字数上限）",
      description:
        kind === "world"
          ? "在此编写大世界地理、阵营、种族规则与时间线背景（无字数上限）。"
          : "在此编写兽人角色的毛色、耳尾特征、性格与背景故事（无字数上限）。",
      personality: "",
      scenario: "",
      firstMes: "雨声渐歇，灯火微亮，新的故事由此展开。",
      alternateGreetings: [],
      mesExample: "",
      systemPrompt: "本世界为纯 Furry 兽人世界观，严禁出现普通人类。",
      postHistoryInstructions: "",
      responseFormat: "",
      freeModeRules: "",
      storylines: [],
      creatorNotes: "",
      tags: ["Furry", settings?.workshopTag || "atelier-furry"],
      creator: "Local",
      characterVersion: "1.0",
      spec: "chara_card_v3",
      assets: [],
      englishLosslessCn: false,
      createdAt: now,
      updatedAt: now,
    };
    await db.cards.put(blank);
    setCards((prev) => [blank, ...prev]);
    return blank;
  };

  if (!ready) {
    return (
      <div
        className="h-full flex items-center justify-center t-body"
        style={{ color: "var(--muted)" }}
      >
        正在初始化本地数据库…
      </div>
    );
  }

  return (
    <div className="app-shell h-full w-full flex flex-col lg:flex-row overflow-hidden relative atelier-bg">
      {/* Desktop Left Sidebar */}
      {!leftCollapsed && (
        <div className="hidden lg:block w-[285px] shrink-0 h-full">
          <Sidebar
            cards={cards}
            sessions={sessions}
            lorebookCounts={lorebookCounts}
            activeSection={activeSection}
            activeSessionId={activeSessionId}
            theme={settings?.theme || "light"}
            onSelectSection={setActiveSection}
            onSelectSession={(sid) => {
              setActiveSessionId(sid);
              setActiveSection("chat");
              setChatViewMode("room");
            }}
            onStartNewSession={(cardId) => {
              const c = cards.find((x) => x.id === cardId);
              if (c) createSessionForCard(c);
            }}
            onOpenGroupModal={() => setGroupModalOpen(true)}
            onDeleteSession={async (id) => {
              await db.transaction("rw", [db.sessions, db.messages, db.chatAppearances], async () => {
                await db.sessions.delete(id);
                await db.chatAppearances.delete(id);
                await db.messages.where("sessionId").equals(id).delete();
              });
              await reloadAll();
            }}
            onDeleteCard={async (id) => {
              await db.transaction(
                "rw",
                [db.cards, db.assets, db.lorebooks, db.regexScripts],
                async () => {
                  await db.cards.delete(id);
                  await db.assets.where("cardId").equals(id).delete();
                  await db.lorebooks.where("cardId").equals(id).delete();
                  await db.regexScripts.where("cardId").equals(id).delete();
                }
              );
              await reloadAll();
              notify("已删除该角色卡及其绑定资源。");
            }}
            onImportFiles={handleImportFiles}
            onExportCardPng={(id) => ensureWorkshopTagAndExport(id, "png")}
            onExportCardJson={(id) => ensureWorkshopTagAndExport(id, "json")}
            onCreateBlankCard={async () => {
              await handleCreateCard("character");
              setActiveSection("studio");
            }}
            onToggleTheme={() =>
              updateSettings({ theme: settings?.theme === "dark" ? "light" : "dark" })
            }
            onOpenSettings={() => {
              setSettingsTab("api");
              setSettingsOpen(true);
            }}
            onCollapseDesktop={() => setLeftCollapsed(true)}
          />
        </div>
      )}

      {/* Mobile Left Drawer Overlay */}
      {mobileLeftOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex bg-black/35 anim-fade-in"
          onClick={() => setMobileLeftOpen(false)}
        >
          <div className="w-[285px] max-w-[84vw] h-full anim-drawer-left" onClick={(e) => e.stopPropagation()}>
            <Sidebar
              cards={cards}
              sessions={sessions}
              lorebookCounts={lorebookCounts}
              activeSection={activeSection}
              activeSessionId={activeSessionId}
              theme={settings?.theme || "light"}
              onSelectSection={setActiveSection}
              onSelectSession={(sid) => {
              setActiveSessionId(sid);
              setActiveSection("chat");
              setChatViewMode("room");
            }}
              onStartNewSession={(cardId) => {
                const c = cards.find((x) => x.id === cardId);
                if (c) createSessionForCard(c);
              }}
              onOpenGroupModal={() => setGroupModalOpen(true)}
              onDeleteSession={async (id) => {
                await db.transaction("rw", [db.sessions, db.messages, db.chatAppearances], async () => {
                  await db.sessions.delete(id);
                  await db.chatAppearances.delete(id);
                  await db.messages.where("sessionId").equals(id).delete();
                });
                await reloadAll();
              }}
              onDeleteCard={async (id) => {
                await db.cards.delete(id);
                await reloadAll();
              }}
              onImportFiles={handleImportFiles}
              onExportCardPng={(id) => ensureWorkshopTagAndExport(id, "png")}
              onExportCardJson={(id) => ensureWorkshopTagAndExport(id, "json")}
              onCreateBlankCard={async () => {
                await handleCreateCard("character");
                setActiveSection("studio");
                setMobileLeftOpen(false);
              }}
              onToggleTheme={() =>
                updateSettings({ theme: settings?.theme === "dark" ? "light" : "dark" })
              }
              onOpenSettings={() => {
                setMobileLeftOpen(false);
                setSettingsTab("api");
                setSettingsOpen(true);
              }}
              onCloseMobile={() => setMobileLeftOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Center Stage: AI Chat Home List / Chat Room / Creator Studio / Furry Plaza & Workshop */}
      <main className="min-h-0 min-w-0 flex flex-1">{activeSection === "chat" && chatViewMode === "list" ? (
        <ChatHomeList
          cards={cards}
          sessions={sessions}
          activeSessionId={activeSessionId}
          onOpenSession={(sid) => {
            setActiveSessionId(sid);
            setChatViewMode("room");
          }}
          onStartNewSession={(cardId) => {
            const c = cards.find((x) => x.id === cardId);
            if (c) createSessionForCard(c);
          }}
          onDeleteSession={async (id) => {
            await db.transaction("rw", [db.sessions, db.messages, db.chatAppearances], async () => {
              await db.sessions.delete(id);
              await db.chatAppearances.delete(id);
              await db.messages.where("sessionId").equals(id).delete();
            });
            await reloadAll();
            notify("已删除该对话。");
          }}
          onOpenGroupModal={() => setGroupModalOpen(true)}
          onOpenFbMigrate={() => setFbMigrateOpen(true)}
          onGoDiscover={() => setActiveSection("discover")}
          onGoStudio={() => setActiveSection("studio")}
          onOpenSettings={() => {
            setSettingsTab("api");
            setSettingsOpen(true);
          }}
          onOpenMobileSidebar={() => setMobileLeftOpen(true)}
          onImportFiles={handleImportFiles}
        />
      ) : activeSection === "chat" ? (
        <ChatView
          card={activeCard}
          allCards={cards}
          session={activeSession}
          messages={messages}
          personas={personas}
          activePersona={activePersona}
          activeApiPreset={activeApiPreset}
          regexScripts={chatDisplayRegex}
          displayCurrency={settings?.displayCurrency || "EUR"}
          currencyRates={settings?.currencyRates || DEFAULT_CURRENCY_RATES}
          showMessageCostBar={settings?.showMessageCostBar ?? true}
          modelPriceTable={settings?.modelPriceTable || DEFAULT_MODEL_PRICE_TABLE}
          openRouterCredits={openRouterCredits}
          creditsLoading={creditsLoading}
          isStreaming={isStreaming}
          streamingStartedAt={streamingStartedAt}
          streamingSpeakerName={streamingSpeakerName}
          streamingThinking={streamingThinking}
          streamingText={streamingText}
          streamingToolActivities={streamingToolActivities}
          webSearchEnabled={
            activeSession?.webSearchEnabled ?? activeApiPreset?.enableWebSearch ?? false
          }
          toolCallingEnabled={
            activeSession?.toolCallingEnabled ??
            settings?.toolCallingEnabled ??
            activeApiPreset?.enableToolCalling ??
            false
          }
          onToggleWebSearch={async () => {
            if (!activeSession) return;
            const next = !(
              activeSession.webSearchEnabled ?? activeApiPreset?.enableWebSearch ?? false
            );
            await db.sessions.update(activeSession.id, { webSearchEnabled: next });
            setSessions((prev) =>
              prev.map((s) => (s.id === activeSession.id ? { ...s, webSearchEnabled: next } : s))
            );
            notify(
              next
                ? "本会话联网已开：模型可自行搜索真实信息与地点。"
                : "本会话联网已关。"
            );
          }}
          lastGenError={lastGenError}
          onDismissGenError={() => setLastGenError(null)}
          onRetryLastTurn={() => {
            if (!activeSession || !activeCard || isStreaming) return;
            runAssistantGeneration(activeSession, activeCard, messages);
          }}
          onDisablePureLockAndRetry={async () => {
            if (!activeSession || !activeCard || !activeApiPreset || isStreaming) return;
            const unlocked: ApiPreset = {
              ...activeApiPreset,
              openRouterPureLock: false,
              openRouterProviders: ["Google", "Amazon Bedrock", "Anthropic"],
              updatedAt: Date.now(),
            };
            await db.apiPresets.put(unlocked);
            setApiPresets((prev) => prev.map((p) => (p.id === unlocked.id ? unlocked : p)));
            notify("已关闭纯净节点锁，正在自动重试…");
            await runAssistantGeneration(activeSession, activeCard, messages, {
              overridePreset: unlocked,
            });
          }}
          leftCollapsed={leftCollapsed}
          rightOpen={rightOpen}
          onExpandLeft={() => setLeftCollapsed(false)}
          onToggleRight={() => {
            if (window.innerWidth < 1024) setMobileRightOpen((v) => !v);
            else setRightOpen((v) => !v);
          }}
          onOpenMobileSidebar={() => setMobileLeftOpen(true)}
          onBackToChatList={() => setChatViewMode("list")}
          onSendMessage={handleSendMessage}
          onTriggerGroupSpeaker={handleTriggerGroupSpeaker}
          onAbortStream={() => abortRef.current?.abort()}
          onSwipe={handleSwipe}
          onRegenerateMessage={handleRegenerateMessage}
          onContinueMessage={handleContinueMessage}
          onToggleExcludeMessage={handleToggleExcludeMessage}
          onEditMessage={handleEditMessage}
          onDeleteMessage={handleDeleteMessage}
          onTruncateAfter={handleTruncateAfter}
          onForkFromMessage={handleForkFromMessage}
          onSaveStoryDirection={handleStoryDirection}
          onSelectPersona={async (pid) => {
            if (activeSession) {
              await db.sessions.update(activeSession.id, { personaId: pid });
              setSessions((prev) =>
                prev.map((s) => (s.id === activeSession.id ? { ...s, personaId: pid } : s))
              );
            }
            await updateSettings({ activePersonaId: pid });
          }}
          onSavePersona={handleSavePersona}
          onDeletePersona={handleDeletePersona}
          contentRating={settings?.contentRating || "12+"}
          onChangeContentRating={handleChangeContentRating}
          onSaveCheckpoint={handleSaveCheckpoint}
          onLoadCheckpoint={handleLoadCheckpoint}
          onBranchFromCheckpoint={handleBranchFromCheckpoint}
          onDeleteCheckpoint={handleDeleteCheckpoint}
          onNewChat={handleNewChat}
          onEndChat={handleEndChat}
          onToggleLosslessCn={async () => {
            if (!activeCard) return;
            if (isSealedCard(activeCard) && activeCard.protection?.allowPlayerStyleTweak === false) {
              notify("作者已锁定该保护卡的格式偏好设置。");
              return;
            }
            const next = {
              ...activeCard,
              englishLosslessCn: !activeCard.englishLosslessCn,
              updatedAt: Date.now(),
            };
            await db.cards.put(next);
            setCards((prev) => prev.map((c) => (c.id === next.id ? next : c)));
            notify(
              next.englishLosslessCn
                ? t("已开启英文角色卡、简体中文回复。", "Enabled English card input with Simplified Chinese replies.")
                : "已关闭「英卡中出」模式"
            );
          }}
          onOpenMemoryPanel={() => openInspectorOnTab("memory")}
          onOpenModelPicker={() => setModelPickerOpen(true)}
          onOpenReadingSettings={() => {
            setSettingsTab("reading");
            setSettingsOpen(true);
          }}
          onOpenBillingSettings={() => {
            setSettingsTab("api");
            setSettingsOpen(true);
          }}
          onRefreshCredits={() => refreshOpenRouterCredits(activeApiPreset)}
          onGoDiscover={() => setActiveSection("discover")}
          onGoStudio={() => setActiveSection("studio")}
          onOpenFbMigrate={() => setFbMigrateOpen(true)}
          onImportFiles={handleImportFiles}
        />
      ) : activeSection === "studio" ? (
        <CreatorStudioView
          cards={cards}
          lorebooks={lorebooks}
          workshopTag={settings?.workshopTag || "atelier-furry"}
          activeApiPreset={activeApiPreset}
          contentRating={settings?.contentRating || "12+"}
          displayCurrency={settings?.displayCurrency || "EUR"}
          currencyRates={settings?.currencyRates || DEFAULT_CURRENCY_RATES}
          modelPriceTable={settings?.modelPriceTable || DEFAULT_MODEL_PRICE_TABLE}
          onChangeContentRating={handleChangeContentRating}
          leftCollapsed={leftCollapsed}
          onExpandLeft={() => setLeftCollapsed(false)}
          onOpenMobileSidebar={() => setMobileLeftOpen(true)}
          onSaveCard={handleSafeUpdateCard}
          onSetCardSeries={setCardSeries}
          onCreateCard={handleCreateCard}
          onSaveLorebook={async (entry) => {
            if (entry.cardId && isSealedCard(cardMap.get(entry.cardId))) {
              notify("作者保护卡（Lv.1）禁止编辑世界书。");
              return;
            }
            await db.lorebooks.put(entry);
            setLorebooks((prev) => {
              const exists = prev.some((x) => x.id === entry.id);
              return exists
                ? prev.map((x) => (x.id === entry.id ? entry : x))
                : [...prev, entry];
            });
          }}
          onBulkAddLorebooks={async (entries) => {
            const safeEntries = entries.filter(
              (e) => !e.cardId || !isSealedCard(cardMap.get(e.cardId))
            );
            if (!safeEntries.length) return;
            await db.lorebooks.bulkPut(safeEntries);
            setLorebooks((prev) => [...prev, ...safeEntries]);
          }}
          onClearCardLorebooks={async (cardId) => {
            if (isSealedCard(cardMap.get(cardId))) {
              notify("作者保护卡（Lv.1）禁止清空世界书。");
              return;
            }
            await db.lorebooks.where("cardId").equals(cardId).delete();
            setLorebooks((prev) => prev.filter((x) => x.cardId !== cardId));
            notify("已清空该卡绑定世界书。");
          }}
          onDeleteLorebook={async (id) => {
            await db.lorebooks.delete(id);
            setLorebooks((prev) => prev.filter((x) => x.id !== id));
          }}
          onPlayCard={(card) => void createSessionForCard(card)}
          onExportPng={(id, tag, protection) =>
            ensureWorkshopTagAndExport(id, "png", tag, protection)
          }
          onExportJson={(id, tag, protection) =>
            ensureWorkshopTagAndExport(id, "json", tag, protection)
          }
          onOpenFbMigrate={() => setFbMigrateOpen(true)}
          onNotify={notify}
        />
      ) : (
        <DiscoverView
          blurCovers={settings?.discoverBlurCovers ?? false}
          blockedAuthors={settings?.blockedAuthors || []}
          activeApiPreset={activeApiPreset}
          smallModelConfig={settings?.smallModelConfig || DEFAULT_SMALL_MODEL_CONFIG}
          contentRating={settings?.contentRating || "12+"}
          onChangeContentRating={handleChangeContentRating}
          leftCollapsed={leftCollapsed}
          onExpandLeft={() => setLeftCollapsed(false)}
          onOpenMobileSidebar={() => setMobileLeftOpen(true)}
          onToggleBlurCovers={() =>
            updateSettings({ discoverBlurCovers: !(settings?.discoverBlurCovers ?? false) })
          }
          onUpdateSmallModelConfig={(patch) =>
            updateSettings({
              smallModelConfig: {
                ...(settings?.smallModelConfig || DEFAULT_SMALL_MODEL_CONFIG),
                ...patch,
              },
            })
          }
          onBlockAuthor={(author) => {
            const lower = author.toLowerCase();
            const cur = settings?.blockedAuthors || [];
            if (!cur.includes(lower)) {
              updateSettings({ blockedAuthors: [...cur, lower] });
              notify(`已本地屏蔽作者「${author}」`);
            }
          }}
          onOpenFilterSettings={() => {
            setSettingsTab("filter");
            setSettingsOpen(true);
          }}
          onImportFromDiscover={handleImportFromDiscover}
          onImportFromUrl={handleImportFromUrl}
          onNotify={notify}
        />
      )}</main>

      {/* Desktop Right Inspector Drawer */}
      {activeSection === "chat" && rightOpen && (
        <div className="hidden lg:block w-[372px] shrink-0 h-full">
          <InspectorDrawer
            card={activeCard}
            allCards={cards}
            session={activeSession}
            messages={messages}
            requestedTab={inspectorRequestedTab}
            onUpdateSessionMemory={handleUpdateSessionMemory}
            lorebooks={lorebooks}
            regexScripts={regexScripts}
            personas={personas}
            activePersonaId={activePersona?.id || ""}
            promptPreset={activePromptPreset}
            promptPresets={promptPresets}
            onSelectPromptPreset={async (presetId) => {
              await updateSettings({ activePromptPresetId: presetId });
            }}
            onCreatePromptPreset={async (preset) => {
              await db.promptPresets.put(preset);
              setPromptPresets((prev) => [...prev.filter((p) => p.id !== preset.id), preset]);
              await updateSettings({ activePromptPresetId: preset.id });
            }}
            onDeletePromptPreset={async (presetId) => {
              if (promptPresets.length <= 1) {
                notify("至少保留一个提示词预设。");
                return;
              }
              await db.promptPresets.delete(presetId);
              const next = promptPresets.filter((p) => p.id !== presetId);
              setPromptPresets(next);
              if (settings?.activePromptPresetId === presetId && next[0]) {
                await updateSettings({ activePromptPresetId: next[0].id });
              }
            }}
            activeApiPreset={activeApiPreset}
            smallModelConfig={settings?.smallModelConfig}
            contentRating={settings?.contentRating || "12+"}
            displayCurrency={settings?.displayCurrency || "EUR"}
            currencyRates={settings?.currencyRates || DEFAULT_CURRENCY_RATES}
            modelPriceTable={settings?.modelPriceTable || DEFAULT_MODEL_PRICE_TABLE}
            onChangeContentRating={handleChangeContentRating}
            useCustomRatingDirective={settings?.useCustomRatingDirective ?? false}
            customRatingDirective={settings?.customRatingDirective || ""}
            onUpdateCustomRatingRule={(patch) => void updateSettings(patch)}
            blockMinorObfuscationRegex={settings?.blockMinorObfuscationRegex ?? true}
            onToggleBlockMinorRegex={(val) => void updateSettings({ blockMinorObfuscationRegex: val })}
            contextPreview={contextPreview}
            onClose={() => setRightOpen(false)}
            onUpdateCard={handleSafeUpdateCard}
            onEditMessage={handleEditMessage}
            onSaveLorebook={async (entry) => {
              if (entry.cardId && isSealedCard(cardMap.get(entry.cardId))) {
                notify("作者保护卡（Lv.1）禁止编辑角色世界书。");
                return;
              }
              await db.lorebooks.put(entry);
              setLorebooks((prev) => {
                const exists = prev.some((x) => x.id === entry.id);
                return exists
                  ? prev.map((x) => (x.id === entry.id ? entry : x))
                  : [...prev, entry];
              });
            }}
            onDeleteLorebook={async (id) => {
              await db.lorebooks.delete(id);
              setLorebooks((prev) => prev.filter((x) => x.id !== id));
            }}
            onSaveRegex={async (script) => {
              if (script.cardId && isSealedCard(cardMap.get(script.cardId))) {
                notify("作者保护卡（Lv.1）禁止编辑角色正则。");
                return;
              }
              await db.regexScripts.put(script);
              setRegexScripts((prev) => {
                const exists = prev.some((x) => x.id === script.id);
                return exists
                  ? prev.map((x) => (x.id === script.id ? script : x))
                  : [...prev, script];
              });
            }}
            onDeleteRegex={async (id) => {
              await db.regexScripts.delete(id);
              setRegexScripts((prev) => prev.filter((x) => x.id !== id));
            }}
            onUpdatePromptPreset={async (preset) => {
              await db.promptPresets.put(preset);
              setPromptPresets((prev) => prev.map((p) => (p.id === preset.id ? preset : p)));
            }}
            onSavePersona={async (persona) => {
              await db.personas.put(persona);
              setPersonas((prev) => {
                const exists = prev.some((p) => p.id === persona.id);
                return exists
                  ? prev.map((p) => (p.id === persona.id ? persona : p))
                  : [...prev, persona];
              });
            }}
            onDeletePersona={async (id) => {
              await db.personas.delete(id);
              setPersonas((prev) => prev.filter((p) => p.id !== id));
            }}
            onSelectPersona={async (pid) => {
              if (activeSession) {
                await db.sessions.update(activeSession.id, { personaId: pid });
                setSessions((prev) =>
                  prev.map((s) => (s.id === activeSession.id ? { ...s, personaId: pid } : s))
                );
              }
              await updateSettings({ activePersonaId: pid });
            }}
            onExportPng={(id) => ensureWorkshopTagAndExport(id, "png")}
            onExportJson={(id) => ensureWorkshopTagAndExport(id, "json")}
            onAddGreetingToSession={async (greetingText) => {
              const first = messages.find((m) => m.seq === 0 && m.role === "assistant");
              if (!first) return;
              const newSwipe = {
                id: makeId("sw"),
                content: evaluateMacros(greetingText, {
                  userName: activePersona?.name || "旅人",
                  charName: activeCard?.name || "角色",
                  variables: {},
                }).text,
                createdAt: Date.now(),
              };
              const nextSwipes = [...first.swipes, newSwipe];
              await db.messages.update(first.id, {
                swipes: nextSwipes,
                activeSwipeIndex: nextSwipes.length - 1,
              });
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === first.id
                    ? { ...m, swipes: nextSwipes, activeSwipeIndex: nextSwipes.length - 1 }
                    : m
                )
              );
            }}
            onNotify={notify}
          />
        </div>
      )}

      {/* Mobile Right Inspector Slide-Over */}
      {activeSection === "chat" && mobileRightOpen && (
        <div
          className="modal-overlay fixed inset-0 z-40 lg:hidden flex justify-end anim-fade-in"
          onClick={() => setMobileRightOpen(false)}
        >
          <div className="modal-surface w-[340px] max-w-[90vw] h-full overflow-hidden anim-drawer-right" onClick={(e) => e.stopPropagation()}>
            <InspectorDrawer
              card={activeCard}
              allCards={cards}
              session={activeSession}
              messages={messages}
              requestedTab={inspectorRequestedTab}
              onUpdateSessionMemory={handleUpdateSessionMemory}
              lorebooks={lorebooks}
              regexScripts={regexScripts}
              personas={personas}
              activePersonaId={activePersona?.id || ""}
              promptPreset={activePromptPreset}
              promptPresets={promptPresets}
              onSelectPromptPreset={async (presetId) => {
                await updateSettings({ activePromptPresetId: presetId });
              }}
              onCreatePromptPreset={async (preset) => {
                await db.promptPresets.put(preset);
                setPromptPresets((prev) => [...prev.filter((p) => p.id !== preset.id), preset]);
                await updateSettings({ activePromptPresetId: preset.id });
              }}
              onDeletePromptPreset={async (presetId) => {
                if (promptPresets.length <= 1) {
                  notify("至少保留一个提示词预设。");
                  return;
                }
                await db.promptPresets.delete(presetId);
                const next = promptPresets.filter((p) => p.id !== presetId);
                setPromptPresets(next);
                if (settings?.activePromptPresetId === presetId && next[0]) {
                  await updateSettings({ activePromptPresetId: next[0].id });
                }
              }}
              activeApiPreset={activeApiPreset}
              smallModelConfig={settings?.smallModelConfig}
              contentRating={settings?.contentRating || "12+"}
              displayCurrency={settings?.displayCurrency || "EUR"}
              currencyRates={settings?.currencyRates || DEFAULT_CURRENCY_RATES}
              modelPriceTable={settings?.modelPriceTable || DEFAULT_MODEL_PRICE_TABLE}
              onChangeContentRating={handleChangeContentRating}
              useCustomRatingDirective={settings?.useCustomRatingDirective ?? false}
              customRatingDirective={settings?.customRatingDirective || ""}
              onUpdateCustomRatingRule={(patch) => void updateSettings(patch)}
              blockMinorObfuscationRegex={settings?.blockMinorObfuscationRegex ?? true}
              onToggleBlockMinorRegex={(val) => void updateSettings({ blockMinorObfuscationRegex: val })}
              contextPreview={contextPreview}
              onClose={() => setMobileRightOpen(false)}
              onUpdateCard={handleSafeUpdateCard}
              onEditMessage={handleEditMessage}
              onSaveLorebook={async (entry) => {
                if (entry.cardId && isSealedCard(cardMap.get(entry.cardId))) {
                  notify("作者保护卡（Lv.1）禁止编辑角色世界书。");
                  return;
                }
                await db.lorebooks.put(entry);
                setLorebooks((prev) => {
                  const exists = prev.some((x) => x.id === entry.id);
                  return exists
                    ? prev.map((x) => (x.id === entry.id ? entry : x))
                    : [...prev, entry];
                });
              }}
              onDeleteLorebook={async (id) => {
                await db.lorebooks.delete(id);
                setLorebooks((prev) => prev.filter((x) => x.id !== id));
              }}
              onSaveRegex={async (script) => {
                if (script.cardId && isSealedCard(cardMap.get(script.cardId))) {
                  notify("作者保护卡（Lv.1）禁止编辑角色正则。");
                  return;
                }
                await db.regexScripts.put(script);
                setRegexScripts((prev) => {
                  const exists = prev.some((x) => x.id === script.id);
                  return exists
                    ? prev.map((x) => (x.id === script.id ? script : x))
                    : [...prev, script];
                });
              }}
              onDeleteRegex={async (id) => {
                await db.regexScripts.delete(id);
                setRegexScripts((prev) => prev.filter((x) => x.id !== id));
              }}
              onUpdatePromptPreset={async (preset) => {
                await db.promptPresets.put(preset);
                setPromptPresets((prev) => prev.map((p) => (p.id === preset.id ? preset : p)));
              }}
              onSavePersona={async (persona) => {
                await db.personas.put(persona);
                setPersonas((prev) => {
                  const exists = prev.some((p) => p.id === persona.id);
                  return exists
                    ? prev.map((p) => (p.id === persona.id ? persona : p))
                    : [...prev, persona];
                });
              }}
              onDeletePersona={async (id) => {
                await db.personas.delete(id);
                setPersonas((prev) => prev.filter((p) => p.id !== id));
              }}
              onSelectPersona={async (pid) => {
                if (activeSession) {
                  await db.sessions.update(activeSession.id, { personaId: pid });
                  setSessions((prev) =>
                    prev.map((s) => (s.id === activeSession.id ? { ...s, personaId: pid } : s))
                  );
                }
                await updateSettings({ activePersonaId: pid });
              }}
              onExportPng={(id) => ensureWorkshopTagAndExport(id, "png")}
              onExportJson={(id) => ensureWorkshopTagAndExport(id, "json")}
              onAddGreetingToSession={() => {}}
              onNotify={notify}
            />
          </div>
        </div>
      )}

      {/* Keep the mobile navigation in layout so every view ends above it. */}
      <nav
        aria-label={t("主导航", "Main navigation")}
        className="mobile-nav lg:hidden grid grid-cols-5 shrink-0 z-30 border-t"
      >
        {[
          {
            id: "chat",
            label: t("对话", "Chats"),
            icon: <MessageSquare className="size-[22px]" />,
            active: activeSection === "chat",
            onClick: () => {
              if (activeSection === "chat") {
                setChatViewMode("list");
              } else {
                setActiveSection("chat");
              }
            },
          },
          {
            id: "group",
            label: t("拉群", "Group"),
            icon: <Users className="size-[22px]" />,
            active: false,
            onClick: () => setGroupModalOpen(true),
          },
          {
            id: "studio",
            label: t("创作", "Studio"),
            icon: <PenTool className="size-[22px]" />,
            active: activeSection === "studio",
            onClick: () => setActiveSection("studio"),
          },
          {
            id: "discover",
            label: t("工坊", "Workshop"),
            icon: <Compass className="size-[22px]" />,
            active: activeSection === "discover",
            onClick: () => setActiveSection("discover"),
          },
          {
            id: "settings",
            label: t("设置", "Settings"),
            icon: <Settings className="size-[22px]" />,
            active: settingsOpen,
            onClick: () => {
              setSettingsTab("api");
              setSettingsOpen(true);
            },
          },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            aria-label={item.label}
            aria-current={item.active ? "true" : undefined}
            onClick={item.onClick}
            className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 t-meta font-medium cursor-pointer anim-press"
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Modals & Sheets */}
      <GroupChatModal
        open={groupModalOpen}
        cards={cards}
        onClose={() => setGroupModalOpen(false)}
        onCreateGroup={handleCreateGroupSession}
      />

      <ModelPickerSheet
        modelPriceTable={settings?.modelPriceTable || DEFAULT_MODEL_PRICE_TABLE}
        open={modelPickerOpen}
        presets={apiPresets}
        activePresetId={settings?.activePresetId || ""}
        hiddenBlockMode={settings?.hiddenBlockMode || "smart"}
        memoryAutoArchiveSteps={settings?.memoryAutoArchiveSteps ?? 10}
        enableTrailingActionChoices={settings?.enableTrailingActionChoices ?? true}
        trailingActionChoicesCount={settings?.trailingActionChoicesCount ?? 5}
        contentRating={settings?.contentRating || "12+"}
        intimacyPacing={settings?.intimacyPacing || "direct"}
        smartRoutingEnabled={settings?.smartRoutingEnabled ?? false}
        smartRoutingBudget={settings?.smartRoutingBudget || "mid"}
        smartRoutingJudge={settings?.smartRoutingJudge || "small_model"}
        toolCallingEnabled={settings?.toolCallingEnabled ?? false}
        onChangeSmartRouting={(patch) => {
          const upd: Partial<AppSettings> = {};
          if (patch.enabled !== undefined) upd.smartRoutingEnabled = patch.enabled;
          if (patch.budget) upd.smartRoutingBudget = patch.budget;
          if (patch.judge) upd.smartRoutingJudge = patch.judge;
          if (patch.toolCalling !== undefined) upd.toolCallingEnabled = patch.toolCalling;
          updateSettings(upd);
          if (patch.enabled !== undefined) {
            notify(
              patch.enabled
                ? "智能分流已开：每轮按剧情在预算内自动换模型。"
                : "智能分流已关：固定使用当前模型。"
            );
          } else if (patch.budget) {
            notify(
              patch.budget === "low"
                ? "分流预算已切为低预算。"
                : patch.budget === "high"
                ? "分流预算已切为高预算。"
                : "分流预算已切为中预算。"
            );
          } else if (patch.judge) {
            notify(patch.judge === "small_model" ? "分流判定已切为小模型判定。" : "分流判定已切为本地规则。");
          } else if (patch.toolCalling !== undefined) {
            notify(
              patch.toolCalling
                ? "工具调用已开：仅 OpenAI 兼容节点生效。"
                : "工具调用已关。"
            );
          }
        }}
        onChangeIntimacyPacing={(pacing) => {
          updateSettings({ intimacyPacing: pacing });
          const labelMap: Record<string, string> = {
            slow_burn: t("慢热拉扯", "Slow burn"),
            natural: t("自然推进", "Natural progression"),
            direct: t("直接推进", "Direct progression"),
            unfiltered: t("直写细节", "Explicit detail"),
          };
          notify(`18+ 亲密推进节奏已切为：${labelMap[pacing] || pacing}`);
        }}
        onChangeTrailingActionChoices={(enabled, count) => {
          updateSettings({
            enableTrailingActionChoices: enabled,
            trailingActionChoicesCount: count,
          });
          notify(
            enabled
              ? t("已开启行动选项，每回合最多显示 " + (count) + " 项。", "Enabled up to " + (count) + " action choices per turn.")
              : "已关闭回复尾部行动选项（仅输出纯正文与状态栏）"
          );
        }}
        onChangeHiddenBlockMode={(mode) => {
          updateSettings({ hiddenBlockMode: mode });
          const label =
            mode === "slim"
              ? t("精简模式", "Compact mode")
              : mode === "raw"
              ? t("原卡模式", "Card-only mode")
              : t("智能模式", "Smart mode");
          notify(`隐藏块协议已切换为：${label}`);
        }}
        onChangeMemoryAutoArchiveSteps={async (steps) => {
          await updateSettings({ memoryAutoArchiveSteps: steps });
          if (activeSession) {
            const cur = normalizeSessionMemory(activeSession.memory, steps);
            await handleUpdateSessionMemory({
              ...cur,
              autoArchive: steps > 0,
              batchSize: steps > 0 ? steps : cur.batchSize,
            });
          }
          notify(
            steps > 0
              ? `长期记忆已设为「每 ${steps} 步自动增量归档」（每步仍自动捕获 1 条短记与细节锚点）`
              : "长期记忆已改为「手动归档」（每步仍 0 消耗自动捕获细节锚点）"
          );
        }}
        onClose={() => setModelPickerOpen(false)}
        onSelectPreset={(id) => {
          updateSettings({ activePresetId: id });
          const chosen = apiPresets.find((p) => p.id === id);
          if (chosen) notify(`已切换节点：${chosen.shortLabel || chosen.name}`);
        }}
        onQuickSwitchModel={async (modelId, shortLabel) => {
          const targetId = settings?.activePresetId || activeApiPreset?.id;
          if (!targetId) return;
          const patch = { model: modelId, shortLabel, updatedAt: Date.now() };
          setApiPresets((prev) =>
            prev.map((p) => (p.id === targetId ? { ...p, ...patch } : p))
          );
          await db.apiPresets.update(targetId, patch);
          notify(`已切换调用模型：${shortLabel} (${modelId})`);
        }}
        onPatchActivePreset={async (patch) => {
          const targetId = settings?.activePresetId || activeApiPreset?.id;
          if (!targetId) return;
          const fullPatch = { ...patch, updatedAt: Date.now() };
          setApiPresets((prev) =>
            prev.map((p) => (p.id === targetId ? { ...p, ...fullPatch } : p))
          );
          await db.apiPresets.update(targetId, fullPatch);
        }}
        onOpenApiSettings={() => {
          setSettingsTab("api");
          setSettingsOpen(true);
        }}
      />

      <FbMigrateModal
        open={fbMigrateOpen}
        apiPresets={apiPresets}
        activePresetId={settings?.activePresetId || ""}
        workshopTag={settings?.workshopTag || "atelier-furry"}
        displayCurrency={settings?.displayCurrency || "EUR"}
        currencyRates={settings?.currencyRates || DEFAULT_CURRENCY_RATES}
        modelPriceTable={settings?.modelPriceTable || DEFAULT_MODEL_PRICE_TABLE}
        onClose={() => setFbMigrateOpen(false)}
        onSaveApiPreset={async (preset) => {
          await db.apiPresets.put(preset);
          setApiPresets((prev) => {
            const exists = prev.some((p) => p.id === preset.id);
            return exists
              ? prev.map((p) => (p.id === preset.id ? preset : p))
              : [...prev, preset];
          });
        }}
        onImportMigratedCard={async (card, newLorebooks, playNow) => {
          await db.transaction("rw", [db.cards, db.lorebooks], async () => {
            await db.cards.put(card);
            if (newLorebooks.length) await db.lorebooks.bulkPut(newLorebooks);
          });
          setCards((prev) => [card, ...prev]);
          if (newLorebooks.length) {
            setLorebooks((prev) => [...prev, ...newLorebooks]);
          }
          if (playNow) {
            await createSessionForCard(card);
            notify(
              t("FurryBar → AT：「" + (card.name) + "」已入库并开始对话，含 " + (newLorebooks.length) + " 条世界书。", "FurryBar → AT: “" + (card.name) + "” was imported with " + (newLorebooks.length) + " lorebook entries and opened in chat.")
            );
          } else {
            setActiveSection("studio");
            notify(
              t("FurryBar → AT：「" + (card.name) + "」已入库，含 " + (newLorebooks.length) + " 条世界书。", "FurryBar → AT: Imported “" + (card.name) + "” with " + (newLorebooks.length) + " lorebook entries.")
            );
          }
        }}
        onNotify={notify}
      />

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        reading={reading}
        onUpdateReading={updateSettings}
        apiPresets={apiPresets}
        activePresetId={settings?.activePresetId || ""}
        allowEnglishThinkingGlobal={settings?.allowEnglishThinkingGlobal ?? true}
        displayCurrency={settings?.displayCurrency || "EUR"}
        currencyRates={settings?.currencyRates || DEFAULT_CURRENCY_RATES}
        showMessageCostBar={settings?.showMessageCostBar ?? true}
        modelPriceTable={settings?.modelPriceTable || DEFAULT_MODEL_PRICE_TABLE}
        smallModelConfig={settings?.smallModelConfig || DEFAULT_SMALL_MODEL_CONFIG}
        contentRating={settings?.contentRating || "12+"}
        onChangeContentRating={handleChangeContentRating}
        openRouterCredits={openRouterCredits}
        onSyncActiveCredits={(info) => setOpenRouterCredits(info)}
        onUpdateSmallModelConfig={(patch) =>
          updateSettings({
            smallModelConfig: {
              ...(settings?.smallModelConfig || DEFAULT_SMALL_MODEL_CONFIG),
              ...patch,
            },
          })
        }
        onClose={() => setSettingsOpen(false)}
        onSaveApiPreset={async (preset) => {
          await db.apiPresets.put(preset);
          setApiPresets((prev) => {
            const exists = prev.some((p) => p.id === preset.id);
            return exists
              ? prev.map((p) => (p.id === preset.id ? preset : p))
              : [...prev, preset];
          });
        }}
        onDeleteApiPreset={async (id) => {
          await db.apiPresets.delete(id);
          const remaining = apiPresets.filter((p) => p.id !== id);
          setApiPresets(remaining);
          if (settings?.activePresetId === id && remaining[0]) {
            await updateSettings({ activePresetId: remaining[0].id });
          }
        }}
        onSelectApiPreset={(id) => updateSettings({ activePresetId: id })}
        onToggleGlobalEnglishThinking={(val) =>
          updateSettings({ allowEnglishThinkingGlobal: val })
        }
        onUpdateBillingSettings={(patch) => updateSettings(patch)}
        onBackupImported={() => reloadAll()}
        onNotify={notify}
      />

      {toast && (
        <div
          key={toast}
          role="status"
          className="shell-toast fixed top-[calc(1rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg t-note border w-max max-w-[90vw] wrap-anywhere pointer-events-none anim-toast-drop"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
