import React, { useEffect, useMemo, useRef, useState } from "react";
import { useUiLanguage } from "./UiLanguage";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Brain,
  Check,
  Code2,
  Download,
  ExternalLink,
  Eye,
  FileJson,
  GripVertical,
  Image as ImageIcon,
  Languages,
  ListOrdered,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Shield,
  ShieldCheck,
  Lightbulb,
  Square,
  Trash2,
  User,
  PenLine,
  X,
} from "lucide-react";
import type {
  ApiPreset,
  AssembledPromptPreview,
  CharacterCard,
  ChatMessage,
  ChatSession,
  ContentRating,
  ContextPreviewEditTarget,
  CurrencyRates,
  DisplayCurrency,
  EditableCardFieldKey,
  LorebookEntry,
  ModelPriceEntry,
  Persona,
  PromptBlock,
  PromptPreset,
  RegexScript,
  SessionMemoryState,
  SmallModelHelperConfig,
  TokenUsage,
} from "../types/models";
import { makeId } from "../db/database";
import {
  DEFAULT_CURRENCY_RATES,
  DEFAULT_MODEL_PRICE_TABLE,
  formatUsageBriefText,
  mergeTokenUsages,
} from "../engine/billing";
import {
  parseSillyTavernPresetJson,
  parseSillyTavernRegexJson,
} from "../engine/st-preset-import";
import { fetchPublicText, fileInputAccept, saveFileOnDevice } from "../engine/platform-http";
import {
  rewriteContextSnippetWithAi,
  translateTextToLiteraryChineseWithUsage,
} from "../engine/llm-client";
import { estimateTokensRough } from "../engine/prompt-assembler";
import { isSealedCard } from "../engine/card-crypto";
import { presetNeedsApiKey } from "../engine/provider-catalog";
import { AiUsageBadge } from "./AiUsageBadge";
import { PersonaAiHelper } from "./PersonaAiHelper";
import { MemoryPanel } from "./MemoryPanel";

const CARD_FIELD_OPTIONS: Array<{
  key: EditableCardFieldKey;
  label: string;
  short: string;
}> = [
  { key: "description", label: "角色设定 (Description)", short: "设定" },
  { key: "personality", label: "性格特征 (Personality)", short: "性格" },
  { key: "scenario", label: "场景世界观 (Scenario)", short: "场景" },
  { key: "responseFormat", label: "回复格式与状态栏 (ResponseFormat)", short: "回复格式" },
  { key: "freeModeRules", label: "自由模式规则 (FreeMode)", short: "自由模式" },
  { key: "systemPrompt", label: "系统指令 (SystemPrompt)", short: "系统指令" },
  { key: "postHistoryInstructions", label: "卡面后置指令 (PostHistory)", short: "后置指令" },
  { key: "firstMes", label: "主开场白 (FirstMes)", short: "开场白" },
  { key: "mesExample", label: "对话示例 (MesExample)", short: "对话例" },
];

const PREVIEW_AI_QUICK_CHIPS: string[] = [
  "精简啰嗦重复，保留核心设定与标签",
  "增强兽人毛色、耳尾小动作与感官细节",
  "增强画面感和张力，让中文更自然",
  "强化人设反差感与说话口吻特征",
];

export type InspectorTab =
  | "card"
  | "memory"
  | "lorebook"
  | "regex"
  | "prompt"
  | "persona"
  | "debug";

interface InspectorDrawerProps {
  card: CharacterCard | null;
  allCards?: CharacterCard[];
  session?: ChatSession | null;
  messages?: ChatMessage[];
  requestedTab?: InspectorTab | null;
  onUpdateSessionMemory?: (next: SessionMemoryState) => void;
  lorebooks: LorebookEntry[];
  regexScripts: RegexScript[];
  personas: Persona[];
  activePersonaId: string;
  promptPreset: PromptPreset | null;
  promptPresets?: PromptPreset[];
  onSelectPromptPreset?: (presetId: string) => void;
  onCreatePromptPreset?: (preset: PromptPreset) => void;
  onDeletePromptPreset?: (presetId: string) => void;
  activeApiPreset: ApiPreset | null;
  smallModelConfig?: SmallModelHelperConfig | null;
  contentRating: ContentRating;
  displayCurrency?: DisplayCurrency;
  currencyRates?: CurrencyRates;
  modelPriceTable?: ModelPriceEntry[];
  onChangeContentRating: (rating: ContentRating) => void;
  useCustomRatingDirective?: boolean;
  customRatingDirective?: string;
  onUpdateCustomRatingRule?: (patch: {
    useCustomRatingDirective?: boolean;
    customRatingDirective?: string;
  }) => void;
  blockMinorObfuscationRegex?: boolean;
  onToggleBlockMinorRegex?: (enabled: boolean) => void;
  contextPreview: AssembledPromptPreview | null;
  onClose: () => void;
  onUpdateCard: (updated: CharacterCard) => void;
  onSaveLorebook: (entry: LorebookEntry) => void;
  onDeleteLorebook: (id: string) => void;
  onSaveRegex: (script: RegexScript) => void;
  onDeleteRegex: (id: string) => void;
  onUpdatePromptPreset: (preset: PromptPreset) => void;
  onSavePersona: (persona: Persona) => void;
  onDeletePersona: (id: string) => void;
  onSelectPersona: (id: string) => void;
  onEditMessage?: (messageId: string, newText: string) => void;
  onExportPng: (cardId: string) => void;
  onExportJson: (cardId: string) => void;
  onAddGreetingToSession: (greetingText: string) => void;
  onNotify: (msg: string) => void;
}

export const InspectorDrawer: React.FC<InspectorDrawerProps> = ({
  card,
  allCards = [],
  session,
  messages = [],
  requestedTab,
  onUpdateSessionMemory,
  lorebooks,
  regexScripts,
  personas,
  activePersonaId,
  promptPreset,
  promptPresets = [],
  onSelectPromptPreset,
  onCreatePromptPreset,
  onDeletePromptPreset,
  activeApiPreset,
  smallModelConfig,
  contentRating,
  displayCurrency = "CNY",
  currencyRates = DEFAULT_CURRENCY_RATES,
  modelPriceTable = DEFAULT_MODEL_PRICE_TABLE,
  onChangeContentRating,
  useCustomRatingDirective = false,
  customRatingDirective = "",
  onUpdateCustomRatingRule,
  blockMinorObfuscationRegex = true,
  onToggleBlockMinorRegex,
  contextPreview,
  onClose,
  onUpdateCard,
  onSaveLorebook,
  onDeleteLorebook,
  onSaveRegex,
  onDeleteRegex,
  onUpdatePromptPreset,
  onSavePersona,
  onDeletePersona,
  onSelectPersona,
  onEditMessage,
  onExportPng,
  onExportJson,
  onAddGreetingToSession,
  onNotify,
}) => {
  const { t } = useUiLanguage();
  const [tab, setTab] = useState<InspectorTab>(requestedTab || "card");
  useEffect(() => {
    if (requestedTab) setTab(requestedTab);
  }, [requestedTab]);
  const [personaAiOpen, setPersonaAiOpen] = useState(false);
  const [loreScope, setLoreScope] = useState<"card" | "global">("card");
  const [regexScope, setRegexScope] = useState<"card" | "global">("card");
  const stPresetInputRef = useRef<HTMLInputElement | null>(null);
  const stRegexInputRef = useRef<HTMLInputElement | null>(null);
  const customRuleInputRef = useRef<HTMLInputElement | null>(null);
  const [fetchingRemotePreset, setFetchingRemotePreset] = useState(false);
  const [translatingIdx, setTranslatingIdx] = useState<number | null>(null);
  const [lastGreetingTranslateUsage, setLastGreetingTranslateUsage] =
    useState<TokenUsage | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [showRawPayload, setShowRawPayload] = useState(false);

  // Interactive Context Preview inline edit & AI rewrite state
  const [previewEditKey, setPreviewEditKey] = useState<string | null>(null);
  const [previewEditTarget, setPreviewEditTarget] =
    useState<ContextPreviewEditTarget | null>(null);
  const [subCardId, setSubCardId] = useState<string>("");
  const [subCardField, setSubCardField] = useState<EditableCardFieldKey>("description");
  const [subLorebookId, setSubLorebookId] = useState<string>("");
  const [subMemoryId, setSubMemoryId] = useState<string>("");
  const [draftTitle, setDraftTitle] = useState<string>("");
  const [draftText, setDraftText] = useState<string>("");
  const [originalText, setOriginalText] = useState<string>("");
  const [preAiText, setPreAiText] = useState<string | null>(null);
  const [aiInstruction, setAiInstruction] = useState<string>("");
  const [aiRewriting, setAiRewriting] = useState<boolean>(false);
  const [aiRewriteError, setAiRewriteError] = useState<string | null>(null);
  const [lastRewriteUsage, setLastRewriteUsage] = useState<TokenUsage | null>(null);
  const [rewriteUsageHistory, setRewriteUsageHistory] = useState<TokenUsage[]>([]);
  const rewriteAbortRef = useRef<AbortController | null>(null);
  const aiInputRef = useRef<HTMLInputElement | null>(null);

  const cardSealed = isSealedCard(card);

  const visibleLorebooks = useMemo(() => {
    return lorebooks
      .filter((e) => (loreScope === "global" ? e.cardId === null : e.cardId === card?.id))
      .sort((a, b) => b.order - a.order);
  }, [lorebooks, loreScope, card?.id]);

  const visibleRegex = useMemo(() => {
    return regexScripts
      .filter((r) => (regexScope === "global" ? r.cardId === null : r.cardId === card?.id))
      .sort((a, b) => a.order - b.order);
  }, [regexScripts, regexScope, card?.id]);

  const handleTranslateGreeting = async (sourceText: string, indexMarker: number) => {
    if (!card) return;
    if (!activeApiPreset || (presetNeedsApiKey(activeApiPreset) && !activeApiPreset.apiKey.trim())) {
      onNotify("请先在「设置 → API 节点」中配置 API Key 后再使用 AI 润色翻译。");
      return;
    }
    setTranslatingIdx(indexMarker);
    try {
      const { content: translated, usage } =
        await translateTextToLiteraryChineseWithUsage(
          activeApiPreset,
          sourceText,
          "greeting",
          undefined,
          modelPriceTable
        );
      if (!translated) throw new Error("译文为空");
      if (usage) setLastGreetingTranslateUsage(usage);
      const nextAlts = [...card.alternateGreetings, translated];
      onUpdateCard({
        ...card,
        alternateGreetings: nextAlts,
        updatedAt: Date.now(),
      });
      onAddGreetingToSession(translated);
      const brief = formatUsageBriefText(usage, displayCurrency, currencyRates);
      onNotify(
        t("已将中文开场白存为新分支" + (brief ? `（${brief}）` : "") + "。", "Saved the Chinese opening as a branch" + (brief ? `（${brief}）` : "") + ".")
      );
    } catch (err: unknown) {
      onNotify(`翻译失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTranslatingIdx(null);
    }
  };

  const movePromptBlock = (fromIdx: number, toIdx: number) => {
    if (!promptPreset) return;
    if (toIdx < 0 || toIdx >= promptPreset.blocks.length || fromIdx === toIdx) return;
    const nextBlocks = [...promptPreset.blocks];
    const [moved] = nextBlocks.splice(fromIdx, 1);
    nextBlocks.splice(toIdx, 0, moved);
    onUpdatePromptPreset({ ...promptPreset, blocks: nextBlocks, updatedAt: Date.now() });
  };

  const updatePromptBlock = (id: string, patch: Partial<PromptBlock>) => {
    if (!promptPreset) return;
    const nextBlocks = promptPreset.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b));
    onUpdatePromptPreset({ ...promptPreset, blocks: nextBlocks, updatedAt: Date.now() });
  };

  const tabs: Array<{ id: InspectorTab; label: string; icon: React.ReactNode }> = [
    { id: "card", label: "角色", icon: <User className="w-3.5 h-3.5" /> },
    { id: "memory", label: "记忆", icon: <Brain className="w-3.5 h-3.5" /> },
    { id: "lorebook", label: "书库", icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: "regex", label: "正则", icon: <Code2 className="w-3.5 h-3.5" /> },
    { id: "prompt", label: "编排", icon: <ListOrdered className="w-3.5 h-3.5" /> },
    { id: "persona", label: "身份", icon: <User className="w-3.5 h-3.5" /> },
    { id: "debug", label: "预览", icon: <Eye className="w-3.5 h-3.5" /> },
  ];

  const activePersonaObj = useMemo(
    () => personas.find((p) => p.id === activePersonaId) || personas[0] || null,
    [personas, activePersonaId]
  );

  const cardLookup = useMemo(() => {
    const list = allCards.length > 0 ? allCards : card ? [card] : [];
    return new Map(list.map((c) => [c.id, c]));
  }, [allCards, card]);

  const groupParticipatingCards = useMemo(() => {
    if (!session?.isGroup) return card ? [card] : [];
    const ids = Array.from(
      new Set([
        ...(session.worldCardIds || []),
        ...(session.memberCardIds || []),
        session.cardId,
      ])
    );
    return ids
      .map((id) => cardLookup.get(id))
      .filter((c): c is CharacterCard => Boolean(c) && !isSealedCard(c));
  }, [session, card, cardLookup]);

  const cumulativePreviewRewriteUsage = useMemo(
    () => mergeTokenUsages(rewriteUsageHistory, modelPriceTable),
    [rewriteUsageHistory, modelPriceTable]
  );

  const resolveCardById = (cid?: string): CharacterCard | null => {
    if (cid && cardLookup.has(cid)) return cardLookup.get(cid) || null;
    return card;
  };

  const loadDraftFromSubSelection = (
    target: ContextPreviewEditTarget,
    nextCardId: string,
    nextField: EditableCardFieldKey,
    nextLbId: string,
    nextMemId: string
  ) => {
    setPreAiText(null);
    setAiRewriteError(null);
    if (target.kind === "card_profile" || target.kind === "card_field") {
      const c = resolveCardById(nextCardId);
      const val = String(c?.[nextField] || "");
      setDraftTitle(c?.name || "");
      setDraftText(val);
      setOriginalText(val);
    } else if (target.kind === "lorebook" || target.kind === "lorebook_group") {
      const lb = lorebooks.find((x) => x.id === nextLbId);
      setDraftTitle(lb?.title || "");
      setDraftText(lb?.content || "");
      setOriginalText(lb?.content || "");
    } else if (target.kind === "persona") {
      const p = personas.find((x) => x.id === target.personaId) || activePersonaObj;
      setDraftTitle(p?.name || "");
      setDraftText(p?.description || "");
      setOriginalText(p?.description || "");
    } else if (target.kind === "prompt_block") {
      const b = promptPreset?.blocks.find((x) => x.id === target.blockId);
      setDraftTitle(b?.label || "");
      setDraftText(b?.content || "");
      setOriginalText(b?.content || "");
    } else if (target.kind === "history_message") {
      const msg = messages.find((x) => x.id === target.messageId);
      const sw = msg?.swipes[msg.activeSwipeIndex] || msg?.swipes[0];
      const val = sw?.content || "";
      setDraftTitle(`#${(msg?.seq ?? 0) + 1}`);
      setDraftText(val);
      setOriginalText(val);
    } else if (target.kind === "memory_chapters") {
      const ch = (session?.memory?.chapters || []).find((x) => x.id === nextMemId);
      setDraftTitle(ch?.title || "");
      setDraftText(ch?.summary || "");
      setOriginalText(ch?.summary || "");
    } else if (target.kind === "memory_anchors") {
      const anc = (session?.memory?.anchors || []).find((x) => x.id === nextMemId);
      setDraftTitle("");
      setDraftText(anc?.fact || "");
      setOriginalText(anc?.fact || "");
    }
  };

  const handleOpenPreviewEdit = (
    key: string,
    target: ContextPreviewEditTarget | undefined,
    focusAi = false
  ) => {
    if (!target) return;
    if (target.kind === "sealed_locked") {
      onNotify(t("此段落受作者加密保护。", "This section is encrypted by the author."));
      return;
    }
    if (previewEditKey === key && !focusAi) {
      setPreviewEditKey(null);
      setPreviewEditTarget(null);
      return;
    }
    setPreviewEditKey(key);
    setPreviewEditTarget(target);
    setLastRewriteUsage(null);

    let initCardId = card?.id || "";
    let initField: EditableCardFieldKey = "description";
    let initLbId = "";
    let initMemId = "";

    if (target.kind === "card_profile") {
      const c =
        resolveCardById(target.cardId) ||
        groupParticipatingCards[0] ||
        card;
      initCardId = c?.id || target.cardId;
      const firstPopulated =
        CARD_FIELD_OPTIONS.find((f) => String(c?.[f.key] || "").trim().length > 0)?.key ||
        "description";
      initField = firstPopulated;
    } else if (target.kind === "card_field") {
      initCardId = target.cardId;
      initField = target.field;
    } else if (target.kind === "lorebook") {
      initLbId = target.lorebookId;
    } else if (target.kind === "lorebook_group") {
      initLbId = target.lorebookIds[0] || "";
    } else if (target.kind === "memory_chapters") {
      initMemId = session?.memory?.chapters?.[0]?.id || "";
    } else if (target.kind === "memory_anchors") {
      const activeAncs = (session?.memory?.anchors || []).filter((a) => !a.resolved);
      initMemId = activeAncs[0]?.id || "";
    }

    setSubCardId(initCardId);
    setSubCardField(initField);
    setSubLorebookId(initLbId);
    setSubMemoryId(initMemId);
    loadDraftFromSubSelection(target, initCardId, initField, initLbId, initMemId);

    if (focusAi) {
      window.setTimeout(() => {
        aiInputRef.current?.focus();
      }, 60);
    }
  };

  const getActiveSectionLabel = (): string => {
    if (!previewEditTarget) return "上下文片段";
    if (
      previewEditTarget.kind === "card_profile" ||
      previewEditTarget.kind === "card_field"
    ) {
      const c = resolveCardById(subCardId);
      const fMeta = CARD_FIELD_OPTIONS.find((f) => f.key === subCardField);
      return `${c?.name || "角色卡"} · ${fMeta?.label || subCardField}`;
    }
    if (
      previewEditTarget.kind === "lorebook" ||
      previewEditTarget.kind === "lorebook_group"
    ) {
      const lb = lorebooks.find((x) => x.id === subLorebookId);
      return `世界书 · ${lb?.title || "条目"}`;
    }
    if (previewEditTarget.kind === "persona") {
      return `玩家身份卡 · ${draftTitle || activePersonaObj?.name || "自设"}`;
    }
    if (previewEditTarget.kind === "prompt_block") {
      return `提示词编排 · ${draftTitle || "模块"}`;
    }
    if (previewEditTarget.kind === "history_message") {
      return `聊天记录 ${draftTitle}`;
    }
    if (previewEditTarget.kind === "memory_chapters") {
      return `长期记忆章节 · ${draftTitle || "章节"}`;
    }
    if (previewEditTarget.kind === "memory_anchors") {
      return "细节钉子户锚点";
    }
    return "上下文条目";
  };

  const handleSavePreviewEdit = () => {
    if (!previewEditTarget) return;
    const now = Date.now();

    if (
      previewEditTarget.kind === "card_profile" ||
      previewEditTarget.kind === "card_field"
    ) {
      const targetCard = resolveCardById(subCardId);
      if (!targetCard) return;
      onUpdateCard({
        ...targetCard,
        [subCardField]: draftText,
        updatedAt: now,
      });
      setOriginalText(draftText);
      setPreAiText(null);
      const fMeta = CARD_FIELD_OPTIONS.find((f) => f.key === subCardField);
      onNotify(t("已保存「" + (targetCard.name) + " · " + (fMeta?.short || subCardField) + "」。", "Saved “" + (targetCard.name) + " · " + (fMeta?.short || subCardField) + "”."));
      return;
    }

    if (
      previewEditTarget.kind === "lorebook" ||
      previewEditTarget.kind === "lorebook_group"
    ) {
      const lb = lorebooks.find((x) => x.id === subLorebookId);
      if (!lb) return;
      onSaveLorebook({
        ...lb,
        title: draftTitle.trim() || lb.title,
        content: draftText,
        updatedAt: now,
      });
      setOriginalText(draftText);
      setPreAiText(null);
      onNotify(t("已保存世界书条目「" + (draftTitle.trim() || lb.title) + "」。", "Saved lorebook entry “" + (draftTitle.trim() || lb.title) + "”."));
      return;
    }

    if (previewEditTarget.kind === "persona") {
      const p =
        personas.find((x) => x.id === previewEditTarget.personaId) ||
        activePersonaObj;
      if (!p) return;
      onSavePersona({
        ...p,
        name: draftTitle.trim() || p.name,
        description: draftText,
        updatedAt: now,
      });
      setOriginalText(draftText);
      setPreAiText(null);
      onNotify(t("已保存玩家身份「" + (draftTitle.trim() || p.name) + "」。", "Saved persona “" + (draftTitle.trim() || p.name) + "”."));
      return;
    }

    if (previewEditTarget.kind === "prompt_block") {
      updatePromptBlock(previewEditTarget.blockId, { content: draftText });
      setOriginalText(draftText);
      setPreAiText(null);
      onNotify(t("已更新提示词模块「" + (draftTitle) + "」。", "Updated prompt section “" + (draftTitle) + "”."));
      return;
    }

    if (previewEditTarget.kind === "history_message") {
      if (!onEditMessage) {
        onNotify("当前视图暂不支持直接改写历史消息。");
        return;
      }
      onEditMessage(previewEditTarget.messageId, draftText);
      setOriginalText(draftText);
      setPreAiText(null);
      onNotify(t("已保存对话记录 " + (draftTitle) + "。", "Saved chat entry " + (draftTitle) + "."));
      return;
    }

    if (previewEditTarget.kind === "memory_chapters") {
      if (!session?.memory || !onUpdateSessionMemory) return;
      const nextChapters = session.memory.chapters.map((c) =>
        c.id === subMemoryId
          ? { ...c, title: draftTitle.trim() || c.title, summary: draftText }
          : c
      );
      onUpdateSessionMemory({
        ...session.memory,
        chapters: nextChapters,
        updatedAt: now,
      });
      setOriginalText(draftText);
      setPreAiText(null);
      onNotify(t("已保存长期记忆。", "Saved long-term memory."));
      return;
    }

    if (previewEditTarget.kind === "memory_anchors") {
      if (!session?.memory || !onUpdateSessionMemory) return;
      const nextAnchors = session.memory.anchors.map((a) =>
        a.id === subMemoryId ? { ...a, fact: draftText.trim() || a.fact } : a
      );
      onUpdateSessionMemory({
        ...session.memory,
        anchors: nextAnchors,
        updatedAt: now,
      });
      setOriginalText(draftText);
      setPreAiText(null);
      onNotify(t("已保存细节锚点。", "Saved the detail anchor."));
      return;
    }
  };

  const handleRunPreviewAiRewrite = async (overrideInstruction?: string) => {
    const instruction = (overrideInstruction ?? aiInstruction).trim();
    if (!instruction) {
      setAiRewriteError("请先输入或点选想让 AI 帮你怎么改（如：精简描写 / 增加兽人细节 / 修改语气）。");
      return;
    }
    if (
      !activeApiPreset ||
      (presetNeedsApiKey(activeApiPreset) && !activeApiPreset.apiKey.trim())
    ) {
      setAiRewriteError(
        "请先在「设置 → API 与计费」填入有效的 API Key（本地 Ollama 节点可免 Key），再使用 AI 帮改。"
      );
      return;
    }
    if (aiRewriting) return;

    const snapshotBeforeAi = draftText;
    setPreAiText(snapshotBeforeAi);
    setAiRewriteError(null);
    setAiRewriting(true);
    if (overrideInstruction) setAiInstruction(overrideInstruction);

    const ctrl = new AbortController();
    rewriteAbortRef.current = ctrl;

    try {
      const sectionLabel = getActiveSectionLabel();
      const res = await rewriteContextSnippetWithAi({
        apiPreset: activeApiPreset,
        sectionLabel,
        originalText: snapshotBeforeAi,
        instruction,
        priceTable: modelPriceTable,
        onDelta: (live) => setDraftText(live),
        signal: ctrl.signal,
      });
      if (res.content) {
        setDraftText(res.content);
      }
      if (res.usage) {
        setLastRewriteUsage(res.usage);
        setRewriteUsageHistory((prev) => [...prev, res.usage!]);
      }
      const brief = formatUsageBriefText(res.usage, displayCurrency, currencyRates);
      onNotify(
        t(`AI 已改写「${sectionLabel}」${brief ? `（${brief}）` : ""}。确认后点「保存修改」。`,
          `AI rewrote “${sectionLabel}”${brief ? ` (${brief})` : ""}. Review and select Save changes.`)
      );
    } catch (err: unknown) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setAiRewriteError(err instanceof Error ? err.message : String(err));
        setDraftText(snapshotBeforeAi);
      }
    } finally {
      rewriteAbortRef.current = null;
      setAiRewriting(false);
    }
  };

  const getJumpTabForTarget = (
    target: ContextPreviewEditTarget | null
  ): InspectorTab | null => {
    if (!target) return null;
    switch (target.kind) {
      case "card_profile":
      case "card_field":
        return "card";
      case "lorebook":
      case "lorebook_group":
        return "lorebook";
      case "persona":
        return "persona";
      case "prompt_block":
        return "prompt";
      case "memory_chapters":
      case "memory_anchors":
        return "memory";
      default:
        return null;
    }
  };

  const renderInlinePreviewEditor = () => {
    if (!previewEditTarget) return null;
    const jumpTab = getJumpTabForTarget(previewEditTarget);
    const isDirty = draftText !== originalText;
    const activeCardForEdit = resolveCardById(subCardId);

    const groupLbEntries =
      previewEditTarget.kind === "lorebook_group"
        ? previewEditTarget.lorebookIds
            .map((id) => lorebooks.find((l) => l.id === id))
            .filter((l): l is LorebookEntry => Boolean(l))
        : [];

    const activeChapters = session?.memory?.chapters || [];
    const activeAnchors = (session?.memory?.anchors || []).filter((a) => !a.resolved);

    return (
      <div
        data-preview-inline-editor="true"
        onClick={(e) => e.stopPropagation()}
        className="mt-2.5 pt-2.5 border-t space-y-2.5 t-note anim-tab-in"
        style={{ borderColor: "var(--accent-border)" }}
      >
        {/* Editor Header */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Pencil className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--accent)" }} />
            <span className="font-semibold truncate" style={{ color: "var(--text)" }}>
              正在精修：{getActiveSectionLabel()}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {jumpTab && (
              <button
                type="button"
                onClick={() => setTab(jumpTab)}
                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md t-body cursor-pointer"
                style={{ background: "var(--surface)", color: "var(--text-2)" }}
                title="切换到对应完整标签页编辑"
              >
                <span>完整页</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setPreviewEditKey(null);
                setPreviewEditTarget(null);
              }}
              className="px-2 py-0.5 rounded-md t-body cursor-pointer"
              style={{ background: "var(--surface)", color: "var(--muted)" }}
            >
              收起
            </button>
          </div>
        </div>

        {/* Sub-Selector 1: Group Chat Card Picker (when multiple cards are in group room) */}
        {previewEditTarget.kind === "card_profile" &&
          groupParticipatingCards.length > 1 && (
            <div className="space-y-1">
              <div className="t-meta" style={{ color: "var(--muted)" }}>
                选择要修改的群聊角色 / 世界卡：
              </div>
              <div className="flex flex-wrap gap-1">
                {groupParticipatingCards.map((gc) => {
                  const active = gc.id === activeCardForEdit?.id;
                  return (
                    <button
                      key={gc.id}
                      type="button"
                      onClick={() => {
                        setSubCardId(gc.id);
                        loadDraftFromSubSelection(
                          previewEditTarget,
                          gc.id,
                          subCardField,
                          subLorebookId,
                          subMemoryId
                        );
                      }}
                      className="px-2 py-0.5 rounded-lg border t-body font-medium cursor-pointer"
                      style={{
                        background: active ? "var(--accent)" : "var(--surface)",
                        borderColor: active ? "transparent" : "var(--border)",
                        color: active ? "#fff" : "var(--text-2)",
                      }}
                    >
                      {gc.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

        {/* Sub-Selector 2: Card Field Pills (Description / Personality / Scenario / ResponseFormat / FreeMode / etc.) */}
        {(previewEditTarget.kind === "card_profile" ||
          previewEditTarget.kind === "card_field") &&
          activeCardForEdit && (
            <div className="space-y-1">
              <div className="t-meta" style={{ color: "var(--muted)" }}>
                点选要修改的角色卡具体栏目：
              </div>
              <div className="flex flex-wrap gap-1" data-preview-card-field-pills="true">
                {CARD_FIELD_OPTIONS.map((f) => {
                  const active = subCardField === f.key;
                  const len = String(activeCardForEdit[f.key] || "").length;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      data-preview-field-pill={f.key}
                      onClick={() => {
                        setSubCardField(f.key);
                        loadDraftFromSubSelection(
                          previewEditTarget,
                          activeCardForEdit.id,
                          f.key,
                          subLorebookId,
                          subMemoryId
                        );
                      }}
                      className="px-2 py-0.5 rounded-lg border t-body font-medium cursor-pointer transition-colors"
                      style={{
                        background: active ? "var(--accent)" : "var(--surface)",
                        borderColor: active ? "transparent" : "var(--border)",
                        color: active ? "#fff" : len > 0 ? "var(--text)" : "var(--muted)",
                      }}
                    >
                      {f.short}
                      {len > 0 ? ` (${len})` : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

        {/* Sub-Selector 3: Lorebook Group Entry Pills */}
        {previewEditTarget.kind === "lorebook_group" && groupLbEntries.length > 1 && (
          <div className="space-y-1">
            <div className="t-meta" style={{ color: "var(--muted)" }}>
              该段合并了 {groupLbEntries.length} 条世界书，点选要修改的具体词条：
            </div>
            <div className="flex flex-wrap gap-1" data-preview-lorebook-group-pills="true">
              {groupLbEntries.map((lb) => {
                const active = lb.id === subLorebookId;
                return (
                  <button
                    key={lb.id}
                    type="button"
                    onClick={() => {
                      setSubLorebookId(lb.id);
                      loadDraftFromSubSelection(
                        previewEditTarget,
                        subCardId,
                        subCardField,
                        lb.id,
                        subMemoryId
                      );
                    }}
                    className="px-2 py-0.5 rounded-lg border t-body font-medium cursor-pointer"
                    style={{
                      background: active ? "var(--accent)" : "var(--surface)",
                      borderColor: active ? "transparent" : "var(--border)",
                      color: active ? "#fff" : "var(--text-2)",
                    }}
                  >
                    {lb.title}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Sub-Selector 4: Memory Chapters Pills */}
        {previewEditTarget.kind === "memory_chapters" && activeChapters.length > 1 && (
          <div className="flex flex-wrap gap-1">
            {activeChapters.map((ch) => {
              const active = ch.id === subMemoryId;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setSubMemoryId(ch.id);
                    loadDraftFromSubSelection(
                      previewEditTarget,
                      subCardId,
                      subCardField,
                      subLorebookId,
                      ch.id
                    );
                  }}
                  className="px-2 py-0.5 rounded-lg border t-body font-medium cursor-pointer"
                  style={{
                    background: active ? "var(--accent)" : "var(--surface)",
                    borderColor: active ? "transparent" : "var(--border)",
                    color: active ? "#fff" : "var(--text-2)",
                  }}
                >
                  #{ch.fromSeq + 1}-#{ch.toSeq + 1} {ch.title}
                </button>
              );
            })}
          </div>
        )}

        {/* Sub-Selector 5: Memory Anchors Pills */}
        {previewEditTarget.kind === "memory_anchors" && activeAnchors.length > 1 && (
          <div className="flex flex-wrap gap-1">
            {activeAnchors.map((anc, i) => {
              const active = anc.id === subMemoryId;
              return (
                <button
                  key={anc.id}
                  type="button"
                  onClick={() => {
                    setSubMemoryId(anc.id);
                    loadDraftFromSubSelection(
                      previewEditTarget,
                      subCardId,
                      subCardField,
                      subLorebookId,
                      anc.id
                    );
                  }}
                  className="px-2 py-0.5 rounded-lg border t-body font-medium cursor-pointer max-w-[160px] truncate"
                  style={{
                    background: active ? "var(--accent)" : "var(--surface)",
                    borderColor: active ? "transparent" : "var(--border)",
                    color: active ? "#fff" : "var(--text-2)",
                  }}
                >
                  锚点 #{i + 1}: {anc.fact.slice(0, 14)}
                </button>
              );
            })}
          </div>
        )}

        {/* Optional Title Input for Lorebook / Persona / Memory Chapter */}
        {(previewEditTarget.kind === "lorebook" ||
          previewEditTarget.kind === "lorebook_group" ||
          previewEditTarget.kind === "persona" ||
          previewEditTarget.kind === "memory_chapters") && (
          <input
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            placeholder="标题 / 名称"
            className="atelier-input w-full px-2.5 py-1 t-body font-semibold"
          />
        )}

        {/* 1. Direct Manual Edit Textarea */}
        <div className="space-y-1">
          <div className="flex items-center justify-between t-meta">
            <span className="font-medium" style={{ color: "var(--text-2)" }}>
              ① 直接手动修改（或下方让 AI 帮你改）：
            </span>
            <span className="font-mono tabular-nums" style={{ color: "var(--muted)" }}>
              {draftText.length} 字 · ~{estimateTokensRough(draftText)} tok
            </span>
          </div>
          <textarea
            data-preview-edit-textarea="true"
            rows={6}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder="在此直接编辑该段内容…"
            className="atelier-input w-full p-2.5 t-body"
          />
        </div>

        {/* 2. AI Partial Rewrite Section */}
        <div
          className="p-2.5 rounded-xl border space-y-2"
          style={{ background: "var(--surface)", borderColor: "var(--border)" }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="t-note font-semibold flex items-center gap-1" style={{ color: "var(--accent)" }}>
              <PenLine className="w-3.5 h-3.5" />
              <span>② 让 AI 帮你改不满意的地方</span>
            </span>
            {preAiText !== null && !aiRewriting && (
              <button
                type="button"
                onClick={() => {
                  setDraftText(preAiText);
                  setPreAiText(null);
                  onNotify("已撤销刚才的 AI 改写，恢复改写前文本。");
                }}
                className="inline-flex items-center gap-1 t-body cursor-pointer hover:underline"
                style={{ color: "var(--warn)" }}
              >
                <RotateCcw className="w-3 h-3" /> 撤销 AI 改写
              </button>
            )}
          </div>

          {/* Quick Instruction Chips */}
          <div className="flex flex-wrap gap-1">
            {PREVIEW_AI_QUICK_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={aiRewriting}
                onClick={() => handleRunPreviewAiRewrite(chip)}
                className="px-2 py-0.5 rounded-lg border t-body cursor-pointer hover:border-[var(--accent)] transition-colors disabled:opacity-45"
                style={{
                  background: "var(--surface-2)",
                  borderColor: "var(--border)",
                  color: "var(--text-2)",
                }}
              >
                <Lightbulb className="w-2.5 h-2.5 inline mr-0.5" style={{ color: "var(--accent)" }} />
                {chip}
              </button>
            ))}
          </div>

          {/* Custom AI Rewrite Instruction Input */}
          <div className="flex items-center gap-1.5">
            <input
              ref={aiInputRef}
              data-preview-ai-instruction-input="true"
              value={aiInstruction}
              onChange={(e) => setAiInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleRunPreviewAiRewrite();
                }
              }}
              placeholder="输入哪里不满意、想怎么改（如：把性格改得更傲娇 / 加一条护短习惯）…"
              className="atelier-input flex-1 px-2.5 py-1.5 t-body"
            />
            {aiRewriting ? (
              <button
                type="button"
                onClick={() => rewriteAbortRef.current?.abort()}
                className="atelier-btn px-2.5 py-1.5 t-body shrink-0"
                style={{
                  background: "rgba(225,29,72,0.12)",
                  borderColor: "rgba(225,29,72,0.3)",
                  color: "var(--danger)",
                }}
              >
                <Square className="w-3 h-3 fill-current" /> 停止
              </button>
            ) : (
              <button
                type="button"
                data-preview-ai-run-btn="true"
                disabled={!aiInstruction.trim()}
                onClick={() => handleRunPreviewAiRewrite()}
                className="atelier-btn atelier-btn-primary px-3 py-1.5 t-body shrink-0 disabled:opacity-45"
              >
                <PenLine className="w-3 h-3" /> AI 帮改
              </button>
            )}
          </div>

          {aiRewriting && (
            <div className="flex items-center gap-1.5 t-meta" style={{ color: "var(--accent)" }}>
              <Loader2 className="w-3 h-3 animate-spin shrink-0" />
              <span>AI 正在按你的要求局部改写（实时更新上方文本框）…</span>
            </div>
          )}

          {aiRewriteError && (
            <div className="t-note" style={{ color: "var(--danger)" }}>
              {aiRewriteError}
            </div>
          )}

          {lastRewriteUsage && (
            <AiUsageBadge
              usage={lastRewriteUsage}
              currency={displayCurrency}
              rates={currencyRates}
              label="本次 AI 帮改消耗"
            />
          )}
        </div>

        {/* Save / Revert Footer */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            disabled={!isDirty || aiRewriting}
            onClick={() => {
              setDraftText(originalText);
              setPreAiText(null);
            }}
            className="atelier-btn px-2.5 py-1.5 t-body disabled:opacity-40"
          >
            <RotateCcw className="w-3 h-3" /> 恢复原内容
          </button>
          <button
            type="button"
            data-preview-save-btn="true"
            disabled={aiRewriting}
            onClick={handleSavePreviewEdit}
            className="atelier-btn atelier-btn-primary px-3.5 py-1.5 t-body"
          >
            <Save className="w-3.5 h-3.5" /> 保存修改并刷新预览
          </button>
        </div>
      </div>
    );
  };

  return (
    <aside
      className="editor-form inspector-form h-full flex flex-col border-l"
      style={{
        background: "var(--surface)",
        borderColor: "var(--border)",
      }}
    >
      {/* Header */}
      <div
        className="px-3.5 py-3 border-b flex items-center justify-between shrink-0"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="t-title tracking-wide">{t("设定与引擎工作台", "Settings and engine workbench")}</div>
        <button
          type="button"
          onClick={onClose}
          className="modal-close" aria-label={t("关闭", "Close")}
          style={{ color: "var(--text-2)" }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs */}
      <div
        className="px-1.5 pt-2 pb-1.5 border-b grid grid-cols-7 gap-0.5 shrink-0"
        style={{ borderColor: "var(--border)" }}
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            data-inspector-tab={t.id}
            onClick={() => setTab(t.id)}
            className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg t-body font-medium cursor-pointer transition-colors"
            style={{
              background: tab === t.id ? "var(--accent-soft)" : "transparent",
              color: tab === t.id ? "var(--accent)" : "var(--text-2)",
            }}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
        {/* MEMORY TAB (Anti-Detail-Loss 3-Layer Memory Engine) */}
        {tab === "memory" && (
          <MemoryPanel
            session={session || null}
            card={card}
            persona={activePersonaObj}
            messages={messages}
            activeApiPreset={activeApiPreset}
            smallModelConfig={smallModelConfig}
            displayCurrency={displayCurrency}
            currencyRates={currencyRates}
            modelPriceTable={modelPriceTable}
            onUpdateMemory={(next) => onUpdateSessionMemory?.(next)}
            onNotify={onNotify}
          />
        )}

        {/* 1. CARD TAB */}
        {tab === "card" &&
          (card ? (
            <div className="space-y-3.5">
              {/* Lossless CN mode toggle (respects author's allowPlayerStyleTweak on sealed cards) */}
              {(!cardSealed || card.protection?.allowPlayerStyleTweak !== false) && (
                <div
                  className="p-3 rounded-xl border flex items-start justify-between gap-2"
                  style={{
                    background: card.englishLosslessCn ? "var(--accent-soft)" : "var(--surface-2)",
                    borderColor: card.englishLosslessCn ? "var(--accent-border)" : "var(--border)",
                  }}
                >
                  <div className="min-w-0">
                    <div className="t-title flex items-center gap-1.5">
                      <Languages className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                      <span>英文底卡 + 简体中文输出</span>
                    </div>
                    <p className="t-note mt-1" style={{ color: "var(--text-2)" }}>
                      完整保留英文设定、世界书与状态标签协议，仅强制正文输出地道简体中文（去翻译腔、去总结腔）。
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={card.englishLosslessCn}
                    onChange={(e) =>
                      onUpdateCard({
                        ...card,
                        englishLosslessCn: e.target.checked,
                        updatedAt: Date.now(),
                      })
                    }
                    className="mt-1 w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
                  />
                </div>
              )}

              {cardSealed ? (
                <div
                  data-inspector-sealed-card="true"
                  className="p-3.5 rounded-xl border space-y-2.5 t-note"
                  style={{
                    background: "var(--surface-2)",
                    borderColor: "var(--accent-border)",
                  }}
                >
                  <div className="flex items-center gap-1.5 font-semibold" style={{ color: "var(--accent)" }}>
                    <Lock className="w-4 h-4" />
                    <span>Lv.1 作者保护卡 · 仅限本地游玩</span>
                  </div>
                  <div className="t-card-title">{card.name}</div>
                  {card.tagline && (
                    <p className="t-note" style={{ color: "var(--text-2)" }}>
                      {card.tagline}
                    </p>
                  )}
                  <div
                    className="p-2.5 rounded-lg t-note space-y-1"
                    style={{ background: "var(--surface)", color: "var(--text-2)" }}
                  >
                    <div>
                      本卡的核心设定、回复格式、导演规则与世界书（
                      <strong>{card.protection?.sealedLorebookCount || 0} 条</strong>
                      ）均已由原作者 AES-256-GCM 加密封包（约{" "}
                      <strong>~{card.protection?.estimatedSealedTokens || 0} tokens</strong>）。
                    </div>
                    <div>• 禁止查看原文、编辑设定与明文导出</div>
                    <div>• 游玩时可在上方正常切换模型、自设身份与回复长度</div>
                  </div>
                  {card.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {card.tags.map((t) => (
                        <span
                          key={t}
                          className="px-2 py-0.5 rounded-full t-meta"
                          style={{ background: "var(--surface)", color: "var(--muted)" }}
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {/* Export buttons */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onExportPng(card.id)}
                      className="flex-1 atelier-btn py-1.5 t-body"
                    >
                      <ImageIcon className="w-3.5 h-3.5" /> 导出 PNG 原卡
                    </button>
                    <button
                      type="button"
                      onClick={() => onExportJson(card.id)}
                      className="flex-1 atelier-btn py-1.5 t-body"
                    >
                      <FileJson className="w-3.5 h-3.5" /> 导出 V3 JSON
                    </button>
                  </div>

              <label className="block space-y-1">
                <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
                  角色名称
                </span>
                <input
                  value={card.name}
                  onChange={(e) =>
                    onUpdateCard({ ...card, name: e.target.value, updatedAt: Date.now() })
                  }
                  className="atelier-input w-full px-3 py-1.5 t-body"
                />
              </label>

              <label className="block space-y-1">
                <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
                  角色设定 (Description)
                </span>
                <textarea
                  rows={5}
                  value={card.description}
                  onChange={(e) =>
                    onUpdateCard({ ...card, description: e.target.value, updatedAt: Date.now() })
                  }
                  className="atelier-input w-full p-2.5 t-body"
                />
              </label>

              <label className="block space-y-1">
                <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
                  场景与世界观 (Scenario)
                </span>
                <textarea
                  rows={3}
                  value={card.scenario}
                  onChange={(e) =>
                    onUpdateCard({ ...card, scenario: e.target.value, updatedAt: Date.now() })
                  }
                  className="atelier-input w-full p-2.5 t-body"
                />
              </label>

              <label className="block space-y-1">
                <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
                  卡片系统指令 (System Prompt)
                </span>
                <textarea
                  rows={3}
                  value={card.systemPrompt}
                  onChange={(e) =>
                    onUpdateCard({ ...card, systemPrompt: e.target.value, updatedAt: Date.now() })
                  }
                  className="atelier-input w-full p-2.5 t-body"
                />
              </label>

              {/* First Message + AI Chinese Translation */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
                    主开场白 (First Message)
                  </span>
                  <button
                    type="button"
                    disabled={translatingIdx !== null || !card.firstMes.trim()}
                    onClick={() => handleTranslateGreeting(card.firstMes, -1)}
                    className="inline-flex items-center gap-1 t-body px-2 py-0.5 rounded-md cursor-pointer disabled:opacity-45"
                    style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                  >
                    {translatingIdx === -1 ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Languages className="w-3 h-3" />
                    )}
                    <span>AI 译为中文并存为新分支</span>
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={card.firstMes}
                  onChange={(e) =>
                    onUpdateCard({ ...card, firstMes: e.target.value, updatedAt: Date.now() })
                  }
                  className="atelier-input w-full p-2.5 t-body"
                />
                {lastGreetingTranslateUsage && (
                  <AiUsageBadge
                    usage={lastGreetingTranslateUsage}
                    currency={displayCurrency}
                    rates={currencyRates}
                    label="开场白 AI 润色译文消耗"
                  />
                )}
              </div>

              {/* Alternate Greetings */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
                    备选开场白 ({card.alternateGreetings.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCard({
                        ...card,
                        alternateGreetings: [...card.alternateGreetings, ""],
                        updatedAt: Date.now(),
                      })
                    }
                    className="inline-flex items-center gap-1 t-body cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    <Plus className="w-3 h-3" /> 新增分支
                  </button>
                </div>
                {card.alternateGreetings.map((g, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl border space-y-1.5"
                    style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                  >
                    <div className="flex items-center justify-between t-note">
                      <span style={{ color: "var(--muted)" }}>分支 #{idx + 1}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={translatingIdx !== null || !g.trim()}
                          onClick={() => handleTranslateGreeting(g, idx)}
                          className="inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                          style={{ color: "var(--accent)" }}
                        >
                          {translatingIdx === idx ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Languages className="w-3 h-3" />
                          )}
                          <span>AI 译中文</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const next = card.alternateGreetings.filter((_, i) => i !== idx);
                            onUpdateCard({
                              ...card,
                              alternateGreetings: next,
                              updatedAt: Date.now(),
                            });
                          }}
                          className="cursor-pointer"
                          style={{ color: "var(--danger)" }}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      value={g}
                      onChange={(e) => {
                        const next = [...card.alternateGreetings];
                        next[idx] = e.target.value;
                        onUpdateCard({
                          ...card,
                          alternateGreetings: next,
                          updatedAt: Date.now(),
                        });
                      }}
                      className="atelier-input w-full p-2 t-body"
                    />
                  </div>
                ))}
              </div>

                  {card.assets.length > 0 && (
                    <div className="space-y-1">
                      <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
                        内嵌资源清单 ({card.assets.length})
                      </span>
                      <div className="space-y-1">
                        {card.assets.map((a) => (
                          <div
                            key={a.assetId}
                            className="t-note px-2.5 py-1.5 rounded-lg flex items-center justify-between"
                            style={{ background: "var(--surface-2)", color: "var(--text-2)" }}
                          >
                            <span className="truncate font-mono">{a.uri}</span>
                            <span className="t-meta uppercase shrink-0 ml-2" style={{ color: "var(--muted)" }}>
                              {a.type}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="t-note text-center py-8" style={{ color: "var(--muted)" }}>
              当前未打开角色卡
            </div>
          ))}

        {/* 2. LOREBOOK TAB */}
        {tab === "lorebook" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div
                className="inline-flex p-0.5 rounded-lg t-meta-detail"
                style={{ background: "var(--surface-2)" }}
              >
                <button
                  type="button"
                  onClick={() => setLoreScope("card")}
                  className="px-2.5 py-1 rounded-md font-medium cursor-pointer"
                  style={{
                    background: loreScope === "card" ? "var(--surface)" : "transparent",
                    color: loreScope === "card" ? "var(--text)" : "var(--muted)",
                  }}
                >
                  角色世界书
                </button>
                <button
                  type="button"
                  onClick={() => setLoreScope("global")}
                  className="px-2.5 py-1 rounded-md font-medium cursor-pointer"
                  style={{
                    background: loreScope === "global" ? "var(--surface)" : "transparent",
                    color: loreScope === "global" ? "var(--text)" : "var(--muted)",
                  }}
                >
                  全局世界书
                </button>
              </div>
              {!(loreScope === "card" && cardSealed) && (
                <button
                  type="button"
                  onClick={() =>
                    onSaveLorebook({
                      id: makeId("lb"),
                      cardId: loreScope === "global" ? null : card?.id || null,
                      title: "新世界书条目",
                      content: "",
                      mode: "keyword",
                      keys: ["关键词"],
                      useRegex: false,
                      caseSensitive: false,
                      scanDepth: 4,
                      order: 100,
                      position: "before_char",
                      depth: 2,
                      role: "system",
                      sticky: 0,
                      cooldown: 0,
                      enabled: true,
                      updatedAt: Date.now(),
                    })
                  }
                  className="atelier-btn atelier-btn-primary px-2.5 py-1 t-body"
                >
                  <Plus className="w-3.5 h-3.5" /> 新增条目
                </button>
              )}
            </div>

            {loreScope === "card" && cardSealed ? (
              <div
                data-inspector-sealed-lorebook="true"
                className="p-3.5 rounded-xl border t-note space-y-2"
                style={{ background: "var(--surface-2)", borderColor: "var(--accent-border)" }}
              >
                <div className="font-semibold flex items-center gap-1.5" style={{ color: "var(--accent)" }}>
                  <Lock className="w-3.5 h-3.5" />
                  <span>角色世界书已加密保护（共 {card?.protection?.sealedLorebookCount || 0} 条）</span>
                </div>
                <p className="t-note" style={{ color: "var(--text-2)" }}>
                  本卡绑定的世界书词条均已由作者加密封包，游玩时会自动按蓝灯/绿灯关键词触发，无法查看或修改正文。你仍可切换到上方「全局世界书」管理自己的通用词条。
                </p>
              </div>
            ) : visibleLorebooks.length === 0 ? (
              <div className="t-note text-center py-8" style={{ color: "var(--muted)" }}>
                暂无条目，点击右上角新增
              </div>
            ) : (
              visibleLorebooks.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-xl border space-y-2.5"
                  style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          onSaveLorebook({
                            ...entry,
                            mode: entry.mode === "constant" ? "keyword" : "constant",
                            updatedAt: Date.now(),
                          })
                        }
                        className="w-3 h-3 rounded-full shrink-0 cursor-pointer"
                        style={{
                          background: entry.mode === "constant" ? "#3b82f6" : "#10b981",
                        }}
                        title={
                          entry.mode === "constant"
                            ? "蓝灯：常驻激活（点此切换为绿灯关键词触发）"
                            : "绿灯：关键词/正则触发（点此切换为蓝灯常驻）"
                        }
                      />
                      <input
                        value={entry.title}
                        onChange={(e) =>
                          onSaveLorebook({ ...entry, title: e.target.value, updatedAt: Date.now() })
                        }
                        className="bg-transparent t-body font-semibold outline-none flex-1 min-w-0"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="checkbox"
                        checked={entry.enabled}
                        onChange={(e) =>
                          onSaveLorebook({
                            ...entry,
                            enabled: e.target.checked,
                            updatedAt: Date.now(),
                          })
                        }
                        className="accent-[var(--accent)] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => onDeleteLorebook(entry.id)}
                        className="p-1 cursor-pointer"
                        style={{ color: "var(--danger)" }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {entry.mode === "keyword" && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between t-meta" style={{ color: "var(--muted)" }}>
                        <span>触发词（逗号分隔）</span>
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={entry.useRegex}
                            onChange={(e) =>
                              onSaveLorebook({
                                ...entry,
                                useRegex: e.target.checked,
                                updatedAt: Date.now(),
                              })
                            }
                          />
                          正则
                        </label>
                      </div>
                      <input
                        value={entry.keys.join(", ")}
                        onChange={(e) =>
                          onSaveLorebook({
                            ...entry,
                            keys: e.target.value
                              .split(/[,，]/)
                              .map((s) => s.trim())
                              .filter(Boolean),
                            updatedAt: Date.now(),
                          })
                        }
                        className="atelier-input w-full px-2.5 py-1 t-body"
                      />
                    </div>
                  )}

                  <textarea
                    rows={3}
                    value={entry.content}
                    onChange={(e) =>
                      onSaveLorebook({ ...entry, content: e.target.value, updatedAt: Date.now() })
                    }
                    placeholder="世界书设定正文…"
                    className="atelier-input w-full p-2 t-body"
                  />

                  <div className="grid grid-cols-2 gap-2 t-note">
                    <label className="space-y-0.5">
                      <span style={{ color: "var(--muted)" }}>插入位置</span>
                      <select
                        value={entry.position}
                        onChange={(e) =>
                          onSaveLorebook({
                            ...entry,
                            position: e.target.value as LorebookEntry["position"],
                            updatedAt: Date.now(),
                          })
                        }
                        className="atelier-input w-full px-2 py-1 t-body"
                      >
                        <option value="before_char">角色设定前</option>
                        <option value="after_char">角色设定后</option>
                        <option value="at_depth">历史深度 @D</option>
                      </select>
                    </label>
                    <label className="space-y-0.5">
                      <span style={{ color: "var(--muted)" }}>优先级 (Order)</span>
                      <input
                        type="number"
                        value={entry.order}
                        onChange={(e) =>
                          onSaveLorebook({
                            ...entry,
                            order: Number(e.target.value) || 0,
                            updatedAt: Date.now(),
                          })
                        }
                        className="atelier-input w-full px-2 py-1 t-body"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span style={{ color: "var(--muted)" }}>扫描深度 (Scan)</span>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={entry.scanDepth}
                        onChange={(e) =>
                          onSaveLorebook({
                            ...entry,
                            scanDepth: Math.max(1, Number(e.target.value) || 1),
                            updatedAt: Date.now(),
                          })
                        }
                        className="atelier-input w-full px-2 py-1 t-body"
                      />
                    </label>
                    {entry.position === "at_depth" ? (
                      <label className="space-y-0.5">
                        <span style={{ color: "var(--muted)" }}>注入深度 @D</span>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={entry.depth}
                          onChange={(e) =>
                            onSaveLorebook({
                              ...entry,
                              depth: Math.max(0, Number(e.target.value) || 0),
                              updatedAt: Date.now(),
                            })
                          }
                          className="atelier-input w-full px-2 py-1 t-body"
                        />
                      </label>
                    ) : (
                      <div className="grid grid-cols-2 gap-1">
                        <label className="space-y-0.5">
                          <span style={{ color: "var(--muted)" }}>粘性</span>
                          <input
                            type="number"
                            min={0}
                            value={entry.sticky}
                            onChange={(e) =>
                              onSaveLorebook({
                                ...entry,
                                sticky: Math.max(0, Number(e.target.value) || 0),
                                updatedAt: Date.now(),
                              })
                            }
                            className="atelier-input w-full px-1.5 py-1 t-body"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span style={{ color: "var(--muted)" }}>冷却</span>
                          <input
                            type="number"
                            min={0}
                            value={entry.cooldown}
                            onChange={(e) =>
                              onSaveLorebook({
                                ...entry,
                                cooldown: Math.max(0, Number(e.target.value) || 0),
                                updatedAt: Date.now(),
                              })
                            }
                            className="atelier-input w-full px-1.5 py-1 t-body"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* 3. REGEX TAB */}
        {tab === "regex" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className="inline-flex p-0.5 rounded-lg t-meta-detail"
                style={{ background: "var(--surface-2)" }}
              >
                <button
                  type="button"
                  onClick={() => setRegexScope("card")}
                  className="px-2.5 py-1 rounded-md font-medium cursor-pointer"
                  style={{
                    background: regexScope === "card" ? "var(--surface)" : "transparent",
                    color: regexScope === "card" ? "var(--text)" : "var(--muted)",
                  }}
                >
                  卡片局部正则
                </button>
                <button
                  type="button"
                  onClick={() => setRegexScope("global")}
                  className="px-2.5 py-1 rounded-md font-medium cursor-pointer"
                  style={{
                    background: regexScope === "global" ? "var(--surface)" : "transparent",
                    color: regexScope === "global" ? "var(--text)" : "var(--muted)",
                  }}
                >
                  全局正则
                </button>
              </div>
              {!(regexScope === "card" && cardSealed) && (
                <div className="flex items-center gap-1.5">
                  <input
                    ref={stRegexInputRef}
                    type="file"
                    accept={fileInputAccept(".json,application/json")}
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      try {
                        const text = await file.text();
                        const targetCardId = regexScope === "global" ? null : card?.id || null;
                        const { scripts, skipped, blockedCount } = parseSillyTavernRegexJson(
                          text,
                          targetCardId,
                          visibleRegex.length * 10,
                          { blockMinorObfuscation: blockMinorObfuscationRegex }
                        );
                        for (const s of scripts) {
                          onSaveRegex(s);
                        }
                        onNotify(
                          `已导入 ${scripts.length} 条 ST 正则脚本${blockedCount > 0 ? `（已拦截 ${blockedCount} 条疑似未成年词伪装正则）` : ""}${skipped > 0 ? `（跳过 ${skipped} 条无效项）` : ""}`
                        );
                      } catch (err: unknown) {
                        onNotify(err instanceof Error ? err.message : "导入 ST 正则失败");
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => stRegexInputRef.current?.click()}
                    data-import-st-regex="true"
                    className="atelier-btn px-2 py-1 t-body"
                    title="兼容 SillyTavern Regex JSON（如 DEM V5 - Regex.json）"
                  >
                    <FileJson className="w-3.5 h-3.5" /> 导入 ST 正则
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveRegex({
                        id: makeId("rx"),
                        cardId: regexScope === "global" ? null : card?.id || null,
                        name: "新正则脚本",
                        pattern: "",
                        flags: "g",
                        replacement: "",
                        scope: "display",
                        extractAsStatePanel: false,
                        enabled: true,
                        order: visibleRegex.length * 10,
                      })
                    }
                    className="atelier-btn atelier-btn-primary px-2.5 py-1 t-body"
                  >
                    <Plus className="w-3.5 h-3.5" /> 新增正则
                  </button>
                </div>
              )}
            </div>

            {onToggleBlockMinorRegex && (
              <label
                data-minor-regex-guard="true"
                className="flex items-start gap-2 px-3 py-2 rounded-xl border t-note cursor-pointer"
                style={{
                  background: blockMinorObfuscationRegex ? "rgba(16,185,129,0.08)" : "var(--surface-2)",
                  borderColor: blockMinorObfuscationRegex ? "rgba(16,185,129,0.3)" : "var(--border)",
                }}
              >
                <input
                  type="checkbox"
                  checked={blockMinorObfuscationRegex}
                  onChange={(e) => onToggleBlockMinorRegex(e.target.checked)}
                  className="mt-0.5 accent-[var(--accent)] cursor-pointer shrink-0"
                />
                <span style={{ color: "var(--text-2)" }}>
                  <strong>拦截未成年词伪装正则</strong>（导入外部预设/正则时，自动丢弃把未成年相关词偷偷替换为「成年人」的发包规则）
                </span>
              </label>
            )}

            {regexScope === "card" && cardSealed ? (
              <div
                data-inspector-sealed-regex="true"
                className="p-3.5 rounded-xl border t-note space-y-2"
                style={{ background: "var(--surface-2)", borderColor: "var(--accent-border)" }}
              >
                <div className="font-semibold flex items-center gap-1.5" style={{ color: "var(--accent)" }}>
                  <Lock className="w-3.5 h-3.5" />
                  <span>卡片局部正则已加密保护（共 {card?.protection?.sealedRegexCount || 0} 条）</span>
                </div>
                <p className="t-note" style={{ color: "var(--text-2)" }}>
                  本卡附带的显示与渲染正则会在游玩时于内存自动生效，无法查看或修改源码。你仍可切换到上方「全局正则」管理自己的通用脚本。
                </p>
              </div>
            ) : visibleRegex.length === 0 ? (
              <div className="t-note text-center py-8" style={{ color: "var(--muted)" }}>
                暂无正则脚本（导入 .charx 时 Risu customScripts 会自动映射至此）
              </div>
            ) : (
              visibleRegex.map((script) => (
                <div
                  key={script.id}
                  className="p-3 rounded-xl border space-y-2"
                  style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      value={script.name}
                      onChange={(e) => onSaveRegex({ ...script, name: e.target.value })}
                      className="bg-transparent t-body font-semibold outline-none flex-1 min-w-0"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={script.enabled}
                        onChange={(e) => onSaveRegex({ ...script, enabled: e.target.checked })}
                        className="accent-[var(--accent)] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => onDeleteRegex(script.id)}
                        className="cursor-pointer"
                        style={{ color: "var(--danger)" }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <input
                      value={script.pattern}
                      onChange={(e) => onSaveRegex({ ...script, pattern: e.target.value })}
                      placeholder="匹配正则"
                      className="atelier-input col-span-3 px-2 py-1 t-body font-mono"
                    />
                    <input
                      value={script.flags}
                      onChange={(e) => onSaveRegex({ ...script, flags: e.target.value })}
                      placeholder="flags"
                      className="atelier-input px-2 py-1 t-body font-mono"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={script.replacement}
                    onChange={(e) => onSaveRegex({ ...script, replacement: e.target.value })}
                    placeholder="替换为…"
                    className="atelier-input w-full p-2 t-body"
                  />
                  <div className="flex items-center justify-between gap-2 t-note">
                    <select
                      value={script.scope}
                      onChange={(e) =>
                        onSaveRegex({
                          ...script,
                          scope: e.target.value as RegexScript["scope"],
                        })
                      }
                      className="atelier-input px-2 py-1 t-body"
                    >
                      <option value="display">仅前端展示</option>
                      <option value="prompt">仅发往模型 Prompt</option>
                      <option value="both">双向生效</option>
                    </select>
                    <label
                      className="inline-flex items-center gap-1 cursor-pointer"
                      style={{ color: "var(--text-2)" }}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(script.extractAsStatePanel)}
                        onChange={(e) =>
                          onSaveRegex({
                            ...script,
                            extractAsStatePanel: e.target.checked,
                          })
                        }
                      />
                      渲染至 Shadow 状态栏
                    </label>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* 4. PROMPT COMPOSER TAB */}
        {tab === "prompt" && promptPreset && (
          <div className="space-y-3">
            {/* Compact Multi-Preset Slot Bar */}
            {promptPresets.length > 0 && onSelectPromptPreset && (
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="选择提示词预设"
                  value={promptPreset.id}
                  onChange={(e) => onSelectPromptPreset(e.target.value)}
                  className="atelier-input flex-1 min-w-0 px-2 py-1.5 t-body"
                >
                  {promptPresets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {onCreatePromptPreset && (
                  <button
                    type="button"
                    title="新建预设槽位"
                    onClick={() =>
                      onCreatePromptPreset({
                        id: makeId("preset"),
                        name: `自定义预设 ${promptPresets.length + 1}`,
                        blocks: promptPreset.blocks.map((b) => ({ ...b, id: makeId("pb") })),
                        enforcePersonaAndStateBoundary: true,
                        updatedAt: Date.now(),
                      })
                    }
                    className="atelier-btn px-2 py-1.5 t-body shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  title="重命名当前预设"
                  onClick={() => {
                    const nextName = window.prompt("重命名预设", promptPreset.name)?.trim();
                    if (nextName && nextName !== promptPreset.name) {
                      onUpdatePromptPreset({
                        ...promptPreset,
                        name: nextName,
                        updatedAt: Date.now(),
                      });
                    }
                  }}
                  className="atelier-btn px-2 py-1.5 t-body shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="导出当前预设 JSON"
                  onClick={async () => {
                    const json = JSON.stringify(promptPreset, null, 2);
                    const safe = promptPreset.name.replace(/[\\/:*?"<>|\r\n]+/g, "_").slice(0, 48) || "preset";
                    await saveFileOnDevice(new Blob([json], { type: "application/json" }), `${safe}.json`);
                    onNotify(`已导出预设「${promptPreset.name}」`);
                  }}
                  className="atelier-btn px-2 py-1.5 t-body shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                {onDeletePromptPreset && promptPresets.length > 1 && (
                  <button
                    type="button"
                    title="删除当前预设"
                    onClick={() => onDeletePromptPreset(promptPreset.id)}
                    className="atelier-btn px-2 py-1.5 t-body shrink-0"
                    style={{ color: "var(--danger)" }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Raw Passthrough Switch (for imported ST presets) */}
            <div
              className="p-3 rounded-xl border flex items-start justify-between gap-2"
              style={{
                background: promptPreset.rawPassthrough
                  ? "rgba(217,119,6,0.08)"
                  : "var(--surface-2)",
                borderColor: promptPreset.rawPassthrough
                  ? "rgba(217,119,6,0.3)"
                  : "var(--border)",
              }}
            >
              <div>
                <div className="t-title flex items-center gap-1.5">
                  <FileJson className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                  <span>原样直通模式</span>
                </div>
                <p className="t-note mt-1" style={{ color: "var(--text-2)" }}>
                  开启后不叠加内置分级块、额外边界前缀与默认导演块，尽量按导入预设的原文与顺序直发（底线拦截独立保留）。
                </p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(promptPreset.rawPassthrough)}
                onChange={(e) =>
                  onUpdatePromptPreset({
                    ...promptPreset,
                    rawPassthrough: e.target.checked,
                    ...(e.target.checked ? { enforcePersonaAndStateBoundary: false } : {}),
                    updatedAt: Date.now(),
                  })
                }
                className="mt-1 w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
              />
            </div>

            {/* Hard Boundary Guard Switch */}
            <div
              className="p-3 rounded-xl border flex items-start justify-between gap-2"
              style={{
                background: promptPreset.enforcePersonaAndStateBoundary && !promptPreset.rawPassthrough
                  ? "rgba(16,185,129,0.08)"
                  : "var(--surface-2)",
                borderColor: promptPreset.enforcePersonaAndStateBoundary && !promptPreset.rawPassthrough
                  ? "rgba(16,185,129,0.3)"
                  : "var(--border)",
                opacity: promptPreset.rawPassthrough ? 0.6 : 1,
              }}
            >
              <div>
                <div className="t-title flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5" style={{ color: "var(--success)" }} />
                  <span>隐藏设定与人称边界隔离</span>
                </div>
                <p className="t-note mt-1" style={{ color: "var(--text-2)" }}>
                  硬约束模型：严禁在正文泄漏隐藏状态区块内容，严禁将玩家身份卡（Persona）设定套用到随机 NPC 身上。
                </p>
              </div>
              <input
                type="checkbox"
                checked={promptPreset.enforcePersonaAndStateBoundary && !promptPreset.rawPassthrough}
                disabled={Boolean(promptPreset.rawPassthrough)}
                onChange={(e) =>
                  onUpdatePromptPreset({
                    ...promptPreset,
                    enforcePersonaAndStateBoundary: e.target.checked,
                    updatedAt: Date.now(),
                  })
                }
                className="mt-1 w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="t-note" style={{ color: "var(--muted)" }}>
                支持拖拽或点击箭头调整发往模型的提示词顺序：
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  ref={stPresetInputRef}
                  type="file"
                  accept={fileInputAccept(".json,application/json")}
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    try {
                      const text = await file.text();
                      const res = parseSillyTavernPresetJson(text, file.name, {
                        blockMinorObfuscation: blockMinorObfuscationRegex,
                      });
                      if (onCreatePromptPreset) {
                        onCreatePromptPreset(res.preset);
                      } else {
                        onUpdatePromptPreset({
                          ...res.preset,
                          id: promptPreset.id,
                          updatedAt: Date.now(),
                        });
                      }
                      let bundledRxCount = 0;
                      if (res.bundledRegexScripts?.length) {
                        for (const rx of res.bundledRegexScripts) {
                          onSaveRegex(rx);
                        }
                        bundledRxCount = res.bundledRegexScripts.length;
                      }
                      const rxNote = bundledRxCount ? ` · 附带正则 ${bundledRxCount} 条` : "";
                      const blockNote = res.blockedRegexCount ? ` · 已拦截 ${res.blockedRegexCount} 条疑似未成年词伪装正则` : "";
                      const samplerNote = res.recommendedSampler
                        ? `（建议参数：temp=${res.recommendedSampler.temperature ?? "-"}, top_p=${res.recommendedSampler.topP ?? "-"}）`
                        : "";
                      const warnNote = res.warnings.length > 0 ? `；${res.warnings[0]}` : "";
                      onNotify(
                        `已原样导入为新预设「${res.preset.name}」：${res.enabledBlocks}/${res.preset.blocks.length} 模块启用${rxNote}${blockNote}${samplerNote}${warnNote}`
                      );
                    } catch (err: unknown) {
                      onNotify(err instanceof Error ? err.message : "导入 ST 预设失败");
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => stPresetInputRef.current?.click()}
                  data-import-st-preset="true"
                  className="atelier-btn px-2 py-1 t-body"
                  title="支持 SillyTavern Chat Completion 预设（含 Marinara / Celia / DEM V5 等）"
                >
                  <FileJson className="w-3.5 h-3.5" /> 导入 ST 预设
                </button>
              </div>
            </div>

            {/* Quiet collapsed directory for recommended community ST presets (no bundled copyrighted text) */}
            <details
              className="rounded-xl border px-3 py-2 t-note"
              style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
            >
              <summary className="cursor-pointer font-medium select-none" style={{ color: "var(--text-2)" }}>
                推荐精简预设（Marinara / Celia / DEM V5）
              </summary>
              <div className="mt-2 space-y-2" style={{ color: "var(--text-2)" }}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium truncate">Marinara’s Spaghetti Recipe</div>
                    <div className="t-meta" style={{ color: "var(--muted)" }}>通用精简 · 省 Token</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={fetchingRemotePreset}
                      onClick={async () => {
                        setFetchingRemotePreset(true);
                        try {
                          const raw = await fetchPublicText(
                            "https://raw.githubusercontent.com/SpicyMarinara/SillyTavern-Settings/main/Chat%20Completion/Marinara's%20Spaghetti%20Recipe%20(Universal%20Preset).json"
                          );
                          const res = parseSillyTavernPresetJson(raw, "Marinara Universal", {
                            blockMinorObfuscation: blockMinorObfuscationRegex,
                          });
                          if (onCreatePromptPreset) {
                            onCreatePromptPreset(res.preset);
                          } else {
                            onUpdatePromptPreset({ ...res.preset, id: promptPreset.id, updatedAt: Date.now() });
                          }
                          if (res.bundledRegexScripts?.length) {
                            for (const rx of res.bundledRegexScripts) {
                              onSaveRegex(rx);
                            }
                          }
                          onNotify(
                            `已拉取并原样导入「${res.preset.name}」：${res.enabledBlocks}/${res.preset.blocks.length} 模块启用${res.bundledRegexScripts?.length ? ` · 附带正则 ${res.bundledRegexScripts.length} 条` : ""}`
                          );
                        } catch (err: unknown) {
                          onNotify(err instanceof Error ? err.message : "从官方源拉取 Marinara 失败，可点击官网手动下载后导入。");
                        } finally {
                          setFetchingRemotePreset(false);
                        }
                      }}
                      className="atelier-btn atelier-btn-primary px-2 py-1 t-meta disabled:opacity-50"
                    >
                      {fetchingRemotePreset ? <Loader2 className="w-3 h-3 animate-spin" /> : "一键导入"}
                    </button>
                    <a
                      href="https://spicymarinara.github.io/"
                      target="_blank"
                      rel="noreferrer"
                      className="atelier-btn p-1"
                      title="打开官网"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium truncate">Celia（Leafcanfly）</div>
                    <div className="t-meta" style={{ color: "var(--muted)" }}>均衡 · 适合 Claude / Gemini（官网下载后导入）</div>
                  </div>
                  <a
                    href="https://leafcanfly.neocities.org/"
                    target="_blank"
                    rel="noreferrer"
                    className="atelier-btn px-2 py-1 t-meta shrink-0"
                  >
                    去下载 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium truncate">DEM V5（Deus Ex Machina）</div>
                    <div className="t-meta" style={{ color: "var(--muted)" }}>强模块化 · 剧情追踪/伏笔/大纲（下载后导入）</div>
                  </div>
                  <a
                    href="https://lsennn.github.io/deus-ex-machina/"
                    target="_blank"
                    rel="noreferrer"
                    className="atelier-btn px-2 py-1 t-meta shrink-0"
                  >
                    去下载 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t" style={{ borderColor: "var(--border)" }}>
                  <div className="min-w-0">
                    <div className="font-medium truncate">类脑ΟΔΥΣΣΕΙΑ · 预设论坛</div>
                    <div className="t-meta" style={{ color: "var(--muted)" }}>中文 Discord 社区（需已加入服务器，下载 JSON 后用「导入」即可）</div>
                  </div>
                  <a
                    href="https://discord.com/channels/1134557553011998840/1134822069222264874"
                    target="_blank"
                    rel="noreferrer"
                    className="atelier-btn px-2 py-1 t-meta shrink-0"
                  >
                    打开频道 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium truncate">Reddit · r/SillyTavernAI</div>
                    <div className="t-meta" style={{ color: "var(--muted)" }}>开放社区 · 无需答题/免进群</div>
                  </div>
                  <a
                    href="https://www.reddit.com/r/SillyTavernAI/"
                    target="_blank"
                    rel="noreferrer"
                    className="atelier-btn px-2 py-1 t-meta shrink-0"
                  >
                    去逛逛 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium truncate">GitHub · sillytavern-preset</div>
                    <div className="t-meta" style={{ color: "var(--muted)" }}>公开开源预设合集 · 免登录直下 JSON</div>
                  </div>
                  <a
                    href="https://github.com/topics/sillytavern-preset"
                    target="_blank"
                    rel="noreferrer"
                    className="atelier-btn px-2 py-1 t-meta shrink-0"
                  >
                    去下载 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium truncate">Hugging Face · Marinara 镜像</div>
                    <div className="t-meta" style={{ color: "var(--muted)" }}>免进群直链 · GitHub 慢时备用</div>
                  </div>
                  <a
                    href="https://huggingface.co/MarinaraSpaghetti/SillyTavern-Settings/tree/main"
                    target="_blank"
                    rel="noreferrer"
                    className="atelier-btn px-2 py-1 t-meta shrink-0"
                  >
                    去下载 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium truncate">Hugging Face · Sphiratrioth</div>
                    <div className="t-meta" style={{ color: "var(--muted)" }}>整理规整的开放预设库 · 免登录</div>
                  </div>
                  <a
                    href="https://huggingface.co/sphiratrioth666/SillyTavern-Presets-Sphiratrioth"
                    target="_blank"
                    rel="noreferrer"
                    className="atelier-btn px-2 py-1 t-meta shrink-0"
                  >
                    去下载 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </details>

            {/* User-controlled custom rule override (replaces built-in 12+/16+/18+ prompt strictly with user input) */}
            {onUpdateCustomRatingRule && (
              <details
                open={useCustomRatingDirective || undefined}
                data-custom-rating-rule="true"
                className="rounded-xl border px-3 py-2 t-note space-y-2"
                style={{
                  background: useCustomRatingDirective ? "var(--accent-soft)" : "var(--surface-2)",
                  borderColor: useCustomRatingDirective ? "var(--accent-border)" : "var(--border)",
                }}
              >
                <summary className="cursor-pointer font-medium select-none flex items-center justify-between gap-2">
                  <span>自定义内则（{useCustomRatingDirective ? "已启用 · 覆盖内置分级词" : "默认关闭"}）</span>
                </summary>
                <div className="space-y-2 pt-1">
                  <label className="flex items-start gap-2 cursor-pointer" style={{ color: "var(--text-2)" }}>
                    <input
                      type="checkbox"
                      checked={useCustomRatingDirective}
                      onChange={(e) =>
                        onUpdateCustomRatingRule({ useCustomRatingDirective: e.target.checked })
                      }
                      className="mt-0.5 accent-[var(--accent)] cursor-pointer shrink-0"
                    />
                    <span>开启后，发往模型时<strong>仅读取下方内容</strong>，不再注入内置 12+ / 16+ / 18+ 分级提示词（留空则不注入任何分级块）。</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      ref={customRuleInputRef}
                      type="file"
                      accept={fileInputAccept(".txt,.md,.json,text/plain")}
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        try {
                          const text = (await file.text()).trim();
                          onUpdateCustomRatingRule({
                            useCustomRatingDirective: true,
                            customRatingDirective: text,
                          });
                          onNotify(`已快捷填入自定义内则（${text.length} 字）并启用`);
                        } catch {
                          onNotify("读取自定义内则文件失败");
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => customRuleInputRef.current?.click()}
                      className="atelier-btn px-2 py-1 t-meta"
                    >
                      <FileJson className="w-3 h-3" /> 导入 .txt / .md 快捷填入
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const clip = (await navigator.clipboard.readText()).trim();
                          if (!clip) {
                            onNotify("剪贴板为空");
                            return;
                          }
                          onUpdateCustomRatingRule({
                            useCustomRatingDirective: true,
                            customRatingDirective: clip,
                          });
                          onNotify(`已从剪贴板填入并启用（${clip.length} 字）`);
                        } catch {
                          onNotify("无法读取剪贴板，请直接粘贴到下方文本框");
                        }
                      }}
                      className="atelier-btn px-2 py-1 t-meta"
                    >
                      粘贴并启用
                    </button>
                    {customRatingDirective.trim() && (
                      <button
                        type="button"
                        onClick={() => onUpdateCustomRatingRule({ customRatingDirective: "" })}
                        className="atelier-btn px-2 py-1 t-meta ml-auto"
                        style={{ color: "var(--danger)" }}
                      >
                        清空
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={4}
                    value={customRatingDirective}
                    onChange={(e) =>
                      onUpdateCustomRatingRule({ customRatingDirective: e.target.value })
                    }
                    placeholder="在此粘贴或编辑你自己的叙事内则；仅在勾选上方开关时生效…"
                    className="atelier-input w-full p-2 t-body"
                  />
                </div>
              </details>
            )}

            <div className="space-y-2">
              {promptPreset.blocks.map((block, idx) => (
                <div
                  key={block.id}
                  draggable
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIndex !== null) movePromptBlock(dragIndex, idx);
                    setDragIndex(null);
                  }}
                  className="p-2.5 rounded-xl border space-y-2"
                  style={{
                    background: "var(--surface-2)",
                    borderColor: dragIndex === idx ? "var(--accent)" : "var(--border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <GripVertical className="w-3.5 h-3.5 cursor-grab shrink-0" style={{ color: "var(--muted)" }} />
                      <input
                        type="checkbox"
                        checked={block.enabled}
                        onChange={(e) =>
                          updatePromptBlock(block.id, { enabled: e.target.checked })
                        }
                        className="accent-[var(--accent)] cursor-pointer"
                      />
                      <span className="t-note font-medium truncate">{block.label}</span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => movePromptBlock(idx, idx - 1)}
                        className="p-1 rounded hover:bg-black/5 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === promptPreset.blocks.length - 1}
                        onClick={() => movePromptBlock(idx, idx + 1)}
                        className="p-1 rounded hover:bg-black/5 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {(block.kind === "system" ||
                    block.kind === "style_preset" ||
                    block.kind === "authors_note") && (
                    <div className="space-y-1.5">
                      {block.kind === "authors_note" && (
                        <div className="flex items-center gap-2 t-note">
                          <span style={{ color: "var(--muted)" }}>深度 @D</span>
                          <input
                            type="number"
                            min={0}
                            max={15}
                            value={block.depth ?? 1}
                            onChange={(e) =>
                              updatePromptBlock(block.id, {
                                depth: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="atelier-input w-16 px-2 py-0.5 t-body"
                          />
                        </div>
                      )}
                      <textarea
                        rows={3}
                        value={block.content || ""}
                        onChange={(e) =>
                          updatePromptBlock(block.id, { content: e.target.value })
                        }
                        className="atelier-input w-full p-2 t-body"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5. PERSONA TAB */}
        {tab === "persona" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="t-note font-medium" style={{ color: "var(--text-2)" }}>
                玩家身份卡（Persona）
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-inspector-persona-ai-btn="true"
                  onClick={() => setPersonaAiOpen((v) => !v)}
                  className="atelier-btn px-2.5 py-1 t-body"
                  style={{
                    background: personaAiOpen ? "var(--accent)" : "var(--accent-soft)",
                    borderColor: "var(--accent-border)",
                    color: personaAiOpen ? "#ffffff" : "var(--accent)",
                  }}
                >
                  <PenLine className="w-3.5 h-3.5" /> AI 辅助生成
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next: Persona = {
                      id: makeId("persona"),
                      name: "新身份卡",
                      species: "",
                      description: "在此描述你的角色身份、外貌与随身物品。",
                      updatedAt: Date.now(),
                    };
                    onSavePersona(next);
                    onSelectPersona(next.id);
                  }}
                  className="atelier-btn atelier-btn-primary px-2.5 py-1 t-body"
                >
                  <Plus className="w-3.5 h-3.5" /> 新建身份
                </button>
              </div>
            </div>

            {personaAiOpen && (
              <PersonaAiHelper
                activeApiPreset={activeApiPreset}
                activePersona={personas.find((p) => p.id === activePersonaId) || personas[0] || null}
                currentCard={card}
                contentRating={contentRating}
                displayCurrency={displayCurrency}
                currencyRates={currencyRates}
                modelPriceTable={modelPriceTable}
                onChangeContentRating={onChangeContentRating}
                onSavePersona={onSavePersona}
                onSelectPersona={onSelectPersona}
                onClose={() => setPersonaAiOpen(false)}
                onNotify={onNotify}
              />
            )}

            {personas.map((p) => {
              const active = p.id === activePersonaId;
              return (
                <div
                  key={p.id}
                  className="p-3 rounded-xl border space-y-2"
                  style={{
                    background: active ? "var(--accent-soft)" : "var(--surface-2)",
                    borderColor: active ? "var(--accent-border)" : "var(--border)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      value={p.name}
                      onChange={(e) =>
                        onSavePersona({ ...p, name: e.target.value, updatedAt: Date.now() })
                      }
                      className="bg-transparent t-body font-semibold outline-none flex-1 min-w-0"
                    />
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!active && (
                        <button
                          type="button"
                          onClick={() => onSelectPersona(p.id)}
                          className="t-body px-2 py-0.5 rounded-md cursor-pointer"
                          style={{ background: "var(--surface)", color: "var(--accent)" }}
                        >
                          设为当前
                        </button>
                      )}
                      {active && (
                        <span
                          className="t-meta px-1.5 py-0.5 rounded-full font-medium"
                          style={{ background: "var(--accent)", color: "#fff" }}
                        >
                          使用中
                        </span>
                      )}
                      {personas.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeletePersona(p.id)}
                          className="cursor-pointer"
                          style={{ color: "var(--danger)" }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    value={p.species || ""}
                    onChange={(e) =>
                      onSavePersona({ ...p, species: e.target.value, updatedAt: Date.now() })
                    }
                    placeholder="兽人种族 / 外观简述（可选，如 银灰狼兽人）"
                    className="atelier-input w-full px-2 py-1 t-body"
                  />
                  <textarea
                    rows={4}
                    value={p.description}
                    onChange={(e) =>
                      onSavePersona({ ...p, description: e.target.value, updatedAt: Date.now() })
                    }
                    placeholder="填写你的自设外貌、性格、口癖与背景，或点上方「AI 辅助生成」自动创建…"
                    className="atelier-input w-full p-2 t-body"
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* 6. CONTEXT DEBUG PREVIEW TAB */}
        {tab === "debug" &&
          (contextPreview ? (
            <div className="space-y-3.5">
              {cardSealed && (
                <div
                  data-inspector-sealed-preview-banner="true"
                  className="p-2.5 rounded-xl border t-note flex items-center gap-2"
                  style={{
                    background: "var(--accent-soft)",
                    borderColor: "var(--accent-border)",
                    color: "var(--accent)",
                  }}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    已启用 <strong>Lv.1 脱敏预览</strong>：作者加密设定与世界书正文均已隐藏，仅保留真实 Token 估算与你的聊天历史。
                  </span>
                </div>
              )}
              <div
                className="p-3 rounded-xl border flex items-center justify-between t-note"
                style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
              >
                <div>
                  <div className="font-semibold">本轮上下文估算</div>
                  <div className="t-note" style={{ color: "var(--muted)" }}>
                    共 {contextPreview.messages.length} 段消息 · 命中{" "}
                    {contextPreview.triggeredLorebook.length} 条世界书
                  </div>
                </div>
                <div className="text-right">
                  <div className="t-body font-bold tabular-nums" style={{ color: "var(--accent)" }}>
                    ~{contextPreview.estimatedTokens}
                  </div>
                  <div className="t-meta" style={{ color: "var(--muted)" }}>
                    Tokens
                  </div>
                </div>
              </div>

              {/* Interactive Click-to-Edit & AI Rewrite Banner */}
              <div
                data-preview-edit-guide="true"
                className="p-2.5 rounded-xl border t-note flex items-start gap-2"
                style={{
                  background: "var(--accent-soft)",
                  borderColor: "var(--accent-border)",
                  color: "var(--text)",
                }}
              >
                <PenLine className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: "var(--accent)" }} />
                <span>
                  <strong>{t("编辑上下文", "Edit context")}</strong>{" · "}{t("展开条目后可手动编辑或使用 AI 改写。", "Open an entry to edit it or rewrite it with AI.")}
                </span>
              </div>

              {cumulativePreviewRewriteUsage && (
                <AiUsageBadge
                  usage={cumulativePreviewRewriteUsage}
                  passes={rewriteUsageHistory.length}
                  currency={displayCurrency}
                  rates={currencyRates}
                  label="预览局部 AI 改写累计消耗"
                />
              )}

              {/* Triggered Lorebook Hits */}
              <div className="space-y-1.5">
                <div className="t-note font-semibold" style={{ color: "var(--text-2)" }}>
                  本轮命中的世界书条目 ({contextPreview.triggeredLorebook.length})
                </div>
                {contextPreview.triggeredLorebook.length === 0 ? (
                  <div className="t-note py-2" style={{ color: "var(--muted)" }}>
                    本轮未命中任何世界书条目
                  </div>
                ) : (
                  contextPreview.triggeredLorebook.map((hit, i) => {
                    const hitKey = `hit_lb_${hit.entry.id}_${i}`;
                    const hitLocked = Boolean(hit.entry.cardId && cardSealed);
                    const hitTarget: ContextPreviewEditTarget = hitLocked
                      ? { kind: "sealed_locked" }
                      : { kind: "lorebook", lorebookId: hit.entry.id };
                    const isEditingHit = previewEditKey === hitKey;
                    return (
                      <div
                        key={hitKey}
                        data-preview-lorebook-hit={hit.entry.id}
                        onClick={() => {
                          if (!isEditingHit) {
                            handleOpenPreviewEdit(hitKey, hitTarget, false);
                          }
                        }}
                        className="px-2.5 py-2 rounded-lg border t-note transition-colors cursor-pointer"
                        style={{
                          background: "var(--surface-2)",
                          borderColor: isEditingHit ? "var(--accent)" : "var(--border)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-medium truncate">{hit.entry.title}</div>
                            <div className="t-meta" style={{ color: "var(--muted)" }}>
                              位置：{hit.entry.position}
                              {hit.entry.position === "at_depth" ? ` @D${hit.entry.depth}` : ""} · Order{" "}
                              {hit.entry.order}
                              {hit.matchedKey ? ` · 命中「${hit.matchedKey}」` : ""}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {!hitLocked && (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenPreviewEdit(hitKey, hitTarget, false);
                                  }}
                                  className="px-1.5 py-0.5 rounded t-body font-medium cursor-pointer"
                                  style={{ background: "var(--surface)", color: "var(--text-2)" }}
                                >
                                  自己改
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenPreviewEdit(hitKey, hitTarget, true);
                                  }}
                                  className="px-1.5 py-0.5 rounded t-body font-medium cursor-pointer"
                                  style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                                >
                                  AI 帮改
                                </button>
                              </>
                            )}
                            <span
                              className="t-meta px-1.5 py-0.5 rounded-full shrink-0"
                              style={{
                                background:
                                  hit.reason === "constant"
                                    ? "rgba(59,130,246,0.14)"
                                    : hit.reason === "sticky"
                                    ? "rgba(217,119,6,0.14)"
                                    : "rgba(16,185,129,0.14)",
                                color:
                                  hit.reason === "constant"
                                    ? "#3b82f6"
                                    : hit.reason === "sticky"
                                    ? "var(--warn)"
                                    : "var(--success)",
                              }}
                            >
                              {hit.reason === "constant"
                                ? "蓝灯常驻"
                                : hit.reason === "sticky"
                                ? "粘性维持"
                                : "绿灯触发"}
                            </span>
                          </div>
                        </div>
                        {isEditingHit && renderInlinePreviewEditor()}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Final Prompt Sequence */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="t-note font-semibold" style={{ color: "var(--text-2)" }}>
                    最终拼装 Prompt 序列（点击任意段落即可修改）
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowRawPayload((v) => !v)}
                    className="t-body cursor-pointer hover:underline"
                    style={{ color: "var(--accent)" }}
                  >
                    {showRawPayload ? "查看分段视图" : "查看原始 API JSON"}
                  </button>
                </div>

                {showRawPayload ? (
                  <pre
                    className="p-2.5 rounded-xl border t-meta font-mono overflow-x-auto max-h-96 whitespace-pre-wrap break-all"
                    style={{
                      background: "var(--surface-2)",
                      borderColor: "var(--border)",
                      color: "var(--text-2)",
                    }}
                  >
                    {JSON.stringify(contextPreview.providerPayloadPreview, null, 2)}
                  </pre>
                ) : (
                  <div className="space-y-2">
                    {contextPreview.messages.map((m, idx) => {
                      const msgKey = `msg_${idx}`;
                      const isEditingMsg = previewEditKey === msgKey;
                      const canEdit =
                        Boolean(m.editTarget) && m.editTarget?.kind !== "sealed_locked";
                      const isLocked = m.editTarget?.kind === "sealed_locked";
                      return (
                        <div
                          key={idx}
                          data-preview-message-item={idx}
                          data-preview-target-kind={m.editTarget?.kind || "builtin"}
                          onClick={() => {
                            if (canEdit && !isEditingMsg) {
                              handleOpenPreviewEdit(msgKey, m.editTarget, false);
                            } else if (isLocked) {
                              onNotify(t("此段落受作者加密保护。", "This section is encrypted by the author."));
                            }
                          }}
                          className={`p-2.5 rounded-xl border space-y-1 transition-colors ${
                            canEdit ? "cursor-pointer hover:border-[var(--accent)]" : ""
                          }`}
                          style={{
                            background: "var(--surface-2)",
                            borderColor: isEditingMsg
                              ? "var(--accent)"
                              : m.cacheBreakpoint
                              ? "var(--accent-border)"
                              : "var(--border)",
                          }}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1 t-meta">
                            <span className="font-semibold uppercase" style={{ color: "var(--accent)" }}>
                              {m.role} · {m.sourceLabel || `#${idx + 1}`}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {canEdit && (
                                <>
                                  <button
                                    type="button"
                                    data-preview-manual-edit-btn={idx}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenPreviewEdit(msgKey, m.editTarget, false);
                                    }}
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded t-body font-medium cursor-pointer"
                                    style={{
                                      background: isEditingMsg ? "var(--accent)" : "var(--surface)",
                                      color: isEditingMsg ? "#fff" : "var(--text-2)",
                                    }}
                                  >
                                    <Pencil className="w-2.5 h-2.5" />
                                    <span>{isEditingMsg ? "编辑中" : "自己改"}</span>
                                  </button>
                                  <button
                                    type="button"
                                    data-preview-ai-edit-btn={idx}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenPreviewEdit(msgKey, m.editTarget, true);
                                    }}
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded t-body font-medium cursor-pointer"
                                    style={{
                                      background: "var(--accent-soft)",
                                      color: "var(--accent)",
                                    }}
                                  >
                                    <PenLine className="w-2.5 h-2.5" />
                                    <span>AI 帮改</span>
                                  </button>
                                </>
                              )}
                              {isLocked && (
                                <span
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded t-meta"
                                  style={{ background: "var(--surface)", color: "var(--muted)" }}
                                >
                                  <Lock className="w-2.5 h-2.5" /> 加密锁定
                                </span>
                              )}
                              {m.cacheBreakpoint && (
                                <span
                                  className="px-1.5 py-0.5 rounded-full t-meta font-semibold"
                                  style={{ background: "var(--accent)", color: "#fff" }}
                                >
                                  {m.cacheBreakpoint === "static"
                                    ? "CACHE STATIC"
                                    : "CACHE HISTORY"}
                                </span>
                              )}
                            </div>
                          </div>
                          <div
                            className="t-note whitespace-pre-wrap break-words max-h-32 overflow-y-auto"
                            style={{ color: "var(--text-2)" }}
                          >
                            {m.content}
                          </div>
                          {isEditingMsg && renderInlinePreviewEditor()}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="t-note text-center py-8" style={{ color: "var(--muted)" }}>
              请先选择一个对话以预览实时上下文
            </div>
          ))}
      </div>
    </aside>
  );
};
