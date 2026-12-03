import { useUiLanguage } from "./UiLanguage";
import React, { useMemo, useRef, useState } from "react";
import {
  ArrowRightLeft,
  BookOpen,
  Check,
  Copy,
  FileJson,
  GitBranch,
  Globe2,
  Image as ImageIcon,
  Loader2,
  Lock,
  Menu,
  PanelLeftOpen,
  Play,
  Plus,
  RotateCcw,
  Share2,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Unlock,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import type {
  ApiPreset,
  CardExportProtectionOptions,
  CharacterCard,
  ContentRating,
  CurrencyRates,
  DisplayCurrency,
  LorebookEntry,
  ModelPriceEntry,
  StorylineItem,
  TokenUsage,
} from "../types/models";
import { db, makeId } from "../db/database";
import {
  DEFAULT_CURRENCY_RATES,
  DEFAULT_MODEL_PRICE_TABLE,
  formatUsageBriefText,
} from "../engine/billing";
import { isSealedCard } from "../engine/card-crypto";
import { exportCardAsJsonBlob } from "../engine/card-io";
import { isCloudWorkshopConfigured, publishWorkshopCard } from "../engine/platform-http";
import { AiUsageBadge } from "./AiUsageBadge";
import { estimateTokensRough } from "../engine/prompt-assembler";
import { parseBulkLorebookText } from "../engine/lorebook-import";
import { CONTENT_RATING_OPTIONS } from "../engine/content-rating";
import {
  getAdaptiveModelsForPreset,
  presetNeedsApiKey,
} from "../engine/provider-catalog";
import {
  ATELIER_WORKSHOP_MARKER_TAG,
  buildWorkshopExportTags,
} from "../engine/workshop-tags";
import {
  buildOfflineMasterBlueprintScaffold,
  DEFAULT_CARD_POLISH_OPTIONS,
  polishCardWithAi,
  type CardPolishOptions,
  type CardPolishResult,
} from "../engine/card-polisher";
import {
  convertSeedsToLorebookEntries,
  FURRYBAR_MASTER_BLUEPRINT_PROMPT,
} from "../engine/furrybar-blueprint";
import { useAssetUrl } from "../hooks/useAssetUrl";

interface CreatorStudioViewProps {
  cards: CharacterCard[];
  lorebooks: LorebookEntry[];
  workshopTag: string;
  activeApiPreset: ApiPreset | null;
  contentRating: ContentRating;
  displayCurrency?: DisplayCurrency;
  currencyRates?: CurrencyRates;
  modelPriceTable?: ModelPriceEntry[];
  onChangeContentRating: (rating: ContentRating) => void;
  leftCollapsed: boolean;
  onExpandLeft: () => void;
  onOpenMobileSidebar: () => void;
  onSaveCard: (card: CharacterCard) => void;
  onCreateCard: (kind: "character" | "world") => Promise<CharacterCard>;
  onSaveLorebook: (entry: LorebookEntry) => void;
  onBulkAddLorebooks: (entries: LorebookEntry[]) => void;
  onClearCardLorebooks: (cardId: string) => void;
  onDeleteLorebook: (id: string) => void;
  onPlayCard: (card: CharacterCard, storyline?: StorylineItem) => void;
  onExportPng: (
    cardId: string,
    workshopTag?: string,
    protection?: CardExportProtectionOptions
  ) => void;
  onExportJson: (
    cardId: string,
    workshopTag?: string,
    protection?: CardExportProtectionOptions
  ) => void;
  onOpenFbMigrate: () => void;
  onNotify: (msg: string) => void;
}

const HIDDEN_COMMENT_TEMPLATE = `<!--
📚 Lorebook Index（每回合原样抄）：条目1, 条目2
📍 Current：[{{user}} | 回合X | 当前章节 · Step X | 自由模式]
📖 Plot Basis：[对照剧情表或自由探索当前进度]
🎲 Event_Pool（每回合现算）：
- 候选日常/剧情互动 1（45%）
- 候选日常/剧情互动 2（35%）
- 环境与暗线微变动（20%）
-->`;

const HIDDEN_STATE_TEMPLATE = `<hidden_state>
<div class="stat-panel">
  <div class="stat-head"><span>当前地点</span><span>时间 · 天气</span></div>
  <div class="stat-grid">
    <div><label>角色关系</label><strong>初识 · 审慎</strong></div>
    <div><label>耳尾与神态</label><strong>耳朵微动 · 尾尖轻摆</strong></div>
    <div><label>当前线索</label><strong>待探索</strong></div>
    <div><label>暗线状态</label><strong>平静</strong></div>
  </div>
</div>
<style>
  .stat-panel { font-size: 12px; }
  .stat-head { display:flex; justify-content:space-between; font-weight:600; opacity:.8; margin-bottom:8px; padding-bottom:6px; border-bottom:1px solid rgba(128,128,160,.25); }
  .stat-grid { display:grid; grid-template-columns:repeat(2,1fr); gap:8px 12px; }
  .stat-grid label { display:block; font-size:11px; opacity:.62; }
</style>
</hidden_state>`;

const FOUR_PART_FORMAT_TEMPLATE = `每条回复严格按四部分输出：①隐藏推演块 → ②剧情演绎 → ③行动选项 → ④状态栏。
① 写在 <!-- ... --> 里（玩家不可见，自动折叠），记录 Lorebook Index / Current / Plot Basis / Event_Pool；
② 正文细腻推进 Furry 兽人剧情，融入毛发质感、耳尾神态与知情边界，绝不代写 {{user}} 的台词与决定；
③ 正文末尾给出 2-3 条编号行动选项（1. / 2. / 3.），支持玩家一键点击；
④ 末尾输出 <hidden_state>...</hidden_state> 状态面板。`;

const CardThumb: React.FC<{ assetId?: string; name: string }> = ({ assetId, name }) => {
  const url = useAssetUrl(assetId);
  return url ? (
    <img
      src={url}
      alt={name}
      className="w-10 h-10 rounded-xl object-cover shrink-0 border"
      style={{ borderColor: "var(--border)" }}
    />
  ) : (
    <div
      className="w-10 h-10 rounded-xl flex items-center justify-center text-xs font-semibold shrink-0"
      style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
    >
      {name.slice(0, 1)}
    </div>
  );
};

export const CreatorStudioView: React.FC<CreatorStudioViewProps> = ({
  cards,
  lorebooks,
  workshopTag,
  activeApiPreset,
  contentRating,
  displayCurrency = "CNY",
  currencyRates = DEFAULT_CURRENCY_RATES,
  modelPriceTable = DEFAULT_MODEL_PRICE_TABLE,
  onChangeContentRating,
  leftCollapsed,
  onExpandLeft,
  onOpenMobileSidebar,
  onSaveCard,
  onCreateCard,
  onSaveLorebook,
  onBulkAddLorebooks,
  onClearCardLorebooks,
  onDeleteLorebook,
  onPlayCard,
  onExportPng,
  onExportJson,
  onOpenFbMigrate,
  onNotify,
}) => {
  const [selectedCardId, setSelectedCardId] = useState<string>(cards[0]?.id || "");
  const { t } = useUiLanguage();
  const [subTab, setSubTab] = useState<"base" | "script" | "storylines" | "lorebook">("base");
  const [partitionFilter, setPartitionFilter] = useState<string>("全部");
  const [editingSlId, setEditingSlId] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [publishOpen, setPublishOpen] = useState(false);
  const [workshopRating, setWorkshopRating] = useState<ContentRating>("12+");
  const [workshopAvatarUploading, setWorkshopAvatarUploading] = useState(false);
  const [workshopPosting, setWorkshopPosting] = useState(false);
  const [publishPrivacyConfirmed, setPublishPrivacyConfirmed] = useState(false);
  const [publishPrivacyChecked, setPublishPrivacyChecked] = useState(false);
  const [exportProtectionLevel, setExportProtectionLevel] = useState<"open" | "sealed">("open");
  const [keepFirstMesPublic, setKeepFirstMesPublic] = useState(true);
  const [antiLeakGuard, setAntiLeakGuard] = useState(true);
  const [allowPlayerStyleTweak, setAllowPlayerStyleTweak] = useState(true);
  const [polishOpen, setPolishOpen] = useState(false);
  const [polishModel, setPolishModel] = useState<string>(
    activeApiPreset?.model || "anthropic/claude-sonnet-5.5"
  );
  const [polishMaxTokens, setPolishMaxTokens] = useState<number>(16384);
  const [polishOptions, setPolishOptions] = useState<CardPolishOptions>({
    ...DEFAULT_CARD_POLISH_OPTIONS,
  });
  const [polishing, setPolishing] = useState(false);
  const [polishChars, setPolishChars] = useState(0);
  const [polishStatus, setPolishStatus] = useState<string>("");
  const [polishError, setPolishError] = useState<string | null>(null);
  const [polishPreview, setPolishPreview] = useState<CardPolishResult | null>(null);
  const [lastPolishUsage, setLastPolishUsage] = useState<{
    usage: TokenUsage;
    passes?: number;
  } | null>(null);
  const [applySuggestedLorebooks, setApplySuggestedLorebooks] = useState(true);
  const [showBlueprintInspector, setShowBlueprintInspector] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<CharacterCard | null>(null);
  const polishAbortRef = useRef<AbortController | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);

  const card = useMemo(
    () => cards.find((c) => c.id === selectedCardId) || cards[0] || null,
    [cards, selectedCardId]
  );

  const cardLorebooks = useMemo(
    () =>
      lorebooks
        .filter((e) => e.cardId === card?.id)
        .sort((a, b) => b.order - a.order),
    [lorebooks, card?.id]
  );

  const stats = useMemo(() => {
    if (!card) return { chars: 0, tokens: 0 };
    const allText = [
      card.description,
      card.personality,
      card.scenario,
      card.systemPrompt,
      card.freeModeRules,
      card.responseFormat,
      card.firstMes,
      ...card.alternateGreetings,
      ...cardLorebooks.map((l) => l.content),
    ].join("\n");
    return {
      chars: allText.length,
      tokens: estimateTokensRough(allText),
    };
  }, [card, cardLorebooks]);

  const partitions = useMemo(() => {
    const set = new Set<string>(["全部"]);
    for (const sl of card?.storylines || []) {
      set.add(sl.partition || "默认分区");
    }
    return Array.from(set);
  }, [card?.storylines]);

  const handleImageUpload = async (file: File, kind: "icon" | "background") => {
    if (!card) return;
    const current = await db.cards.get(card.id);
    if (!current) return;
    const assetId = makeId("asset");
    const ext = file.name.split(".").pop()?.toLowerCase() || "png";
    const uri = `embedded://assets/${kind}/${assetId}.${ext}`;
    await db.assets.put({
      id: assetId,
      cardId: card.id,
      name: file.name,
      uri,
      kind,
      mimeType: file.type || "image/png",
      blob: file,
      createdAt: Date.now(),
    });
    const nextAssets = [
      ...current.assets.filter((a) => a.type !== kind),
      { assetId, type: kind, name: file.name, uri, ext, mimeType: file.type || "image/png" },
    ];
    onSaveCard({
      ...current,
      assets: nextAssets,
      ...(kind === "icon" ? { avatarAssetId: assetId } : { backgroundAssetId: assetId }),
      updatedAt: Date.now(),
    });
    onNotify(kind === "icon" ? "已更新角色头像。" : "已更新 9:16 沉浸聊天背景。");
  };

  const handleAddStoryline = () => {
    if (!card) return;
    const now = Date.now();
    const nextOrder = (card.storylines?.length || 0) + 1;
    const newSl: StorylineItem = {
      id: makeId("sl"),
      title: `SL-${nextOrder} · 新故事线`,
      partition: partitionFilter === "全部" ? "默认分区" : partitionFilter,
      sortOrder: nextOrder,
      gender: "any",
      summary: "填写此故事线的时间节点、开局局势与看点。",
      freeModeRules: card.freeModeRules || "",
      firstMes: card.firstMes || "",
      responseFormat: card.responseFormat || "",
      createdAt: now,
      updatedAt: now,
    };
    onSaveCard({
      ...card,
      storylines: [...(card.storylines || []), newSl],
      updatedAt: now,
    });
    setEditingSlId(newSl.id);
  };

  const updateStoryline = (slId: string, patch: Partial<StorylineItem>) => {
    if (!card) return;
    const next = (card.storylines || []).map((sl) =>
      sl.id === slId ? { ...sl, ...patch, updatedAt: Date.now() } : sl
    );
    onSaveCard({ ...card, storylines: next, updatedAt: Date.now() });
  };

  const deleteStoryline = (slId: string) => {
    if (!card) return;
    onSaveCard({
      ...card,
      storylines: (card.storylines || []).filter((sl) => sl.id !== slId),
      updatedAt: Date.now(),
    });
    if (editingSlId === slId) setEditingSlId(null);
  };

  const editingSl = (card?.storylines || []).find((s) => s.id === editingSlId) || null;
  const avatarUrl = useAssetUrl(card?.avatarAssetId);
  const workshopConfigured = isCloudWorkshopConfigured();
  const cleanWorkshopTag = (workshopTag || "atelier-furry").replace(/^#/, "").trim();

  const adaptiveModels = useMemo(
    () => getAdaptiveModelsForPreset(activeApiPreset),
    [activeApiPreset]
  );

  const handleRunAiPolish = async () => {
    if (!card) return;
    if (!activeApiPreset || (presetNeedsApiKey(activeApiPreset) && !activeApiPreset.apiKey.trim())) {
      setPolishError(
        "请先在「设置 → API 与计费」填入 API Key（本地 Ollama 可留空）；或直接点下方「离线套用大师骨架」零消耗生成四段式架构！"
      );
      return;
    }
    const ctrl = new AbortController();
    polishAbortRef.current = ctrl;
    setPolishing(true);
    setPolishChars(0);
    setPolishStatus("正在将内置 FurryBar 大师架构规范注入模型…");
    setPolishError(null);
    setPolishPreview(null);
    try {
      const res = await polishCardWithAi({
        apiPreset: activeApiPreset,
        overrideModelId: polishModel || activeApiPreset.model,
        overrideMaxTokens: polishMaxTokens,
        card,
        options: polishOptions,
        contentRating,
        priceTable: modelPriceTable,
        onProgress: (n) => setPolishChars(n),
        onStatus: (s) => setPolishStatus(s),
        signal: ctrl.signal,
      });
      setPolishPreview(res);
      if (res.usage) {
        setLastPolishUsage({ usage: res.usage, passes: res.passes });
      }
      setApplySuggestedLorebooks(Boolean(res.suggestedLorebooks?.length));
      const brief = formatUsageBriefText(res.usage, displayCurrency, currencyRates);
      onNotify(
        `AI 大师架构润色完成${brief ? `（${brief}）` : ""}，请预览后一键应用！`
      );
    } catch (err: unknown) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setPolishError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      polishAbortRef.current = null;
      setPolishing(false);
      setPolishStatus("");
    }
  };

  const handleOfflineMasterScaffold = () => {
    if (!card) return;
    const scaffold = buildOfflineMasterBlueprintScaffold(card, polishOptions);
    setPolishError(null);
    setPolishPreview(scaffold);
    setApplySuggestedLorebooks(Boolean(scaffold.suggestedLorebooks?.length));
    onNotify("已离线生成四段式大师架构骨架与世界书种子，点「一键应用」即可微调！");
  };

  const handleApplyPolish = () => {
    if (!card || !polishPreview) return;
    setUndoSnapshot(card);
    onSaveCard({
      ...card,
      species: polishPreview.species ?? card.species,
      tagline: polishPreview.tagline ?? card.tagline,
      creatorNotes: polishPreview.tagline ?? card.creatorNotes,
      description: polishPreview.description ?? card.description,
      personality: polishPreview.personality ?? card.personality,
      scenario: polishPreview.scenario ?? card.scenario,
      firstMes: polishPreview.firstMes ?? card.firstMes,
      responseFormat: polishPreview.responseFormat ?? card.responseFormat,
      freeModeRules: polishPreview.freeModeRules ?? card.freeModeRules,
      postHistoryInstructions:
        polishPreview.postHistoryInstructions ?? card.postHistoryInstructions,
      updatedAt: Date.now(),
    });
    let addedLoreCount = 0;
    if (applySuggestedLorebooks && polishPreview.suggestedLorebooks?.length) {
      const newEntries = convertSeedsToLorebookEntries(
        card.id,
        polishPreview.suggestedLorebooks
      );
      onBulkAddLorebooks(newEntries);
      addedLoreCount = newEntries.length;
    }
    setPolishPreview(null);
    setPolishOpen(false);
    setSubTab("script");
    onNotify(
      addedLoreCount > 0
        ? `已应用大师级四段式架构 + 写入 ${addedLoreCount} 条模块化世界书（顶部随时可撤销）！`
        : "已将 AI 润色与大师级四段式架构应用到角色卡（顶部随时可撤销）！"
    );
  };

  return (
    <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
      {/* Header */}
      <header className="glass-bar border-b px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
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
          <Sparkles className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} />
          <div>
            <h1 className="text-sm font-semibold">长篇剧本与 Furry 创作站</h1>
            <div className="text-[11px]" style={{ color: "var(--muted)" }}>
              彻底取消 32,000 字上限 · 当前总长{" "}
              <strong style={{ color: "var(--accent)" }}>{stats.chars.toLocaleString()}</strong> 字（约{" "}
              {stats.tokens.toLocaleString()} Tokens）· 自动保存草稿
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-open-fb-migrate-btn="true"
            onClick={onOpenFbMigrate}
            className="atelier-btn px-2.5 py-1.5 text-xs"
            style={{
              background: "var(--accent-soft)",
              borderColor: "var(--accent-border)",
              color: "var(--accent)",
            }}
            title="把 FurryBar 原卡内容一股脑粘贴进来，由 AI 或本地开源模型一键无损拆分成标准角色卡与世界书"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" /> FB → TA 迁移
          </button>
          <button
            type="button"
            onClick={async () => {
              const created = await onCreateCard("character");
              setSelectedCardId(created.id);
              setSubTab("base");
            }}
            className="atelier-btn px-2.5 py-1.5 text-xs"
          >
            <Plus className="w-3.5 h-3.5" /> 新建兽人角色
          </button>
          <button
            type="button"
            onClick={async () => {
              const created = await onCreateCard("world");
              setSelectedCardId(created.id);
              setSubTab("base");
            }}
            className="atelier-btn px-2.5 py-1.5 text-xs"
          >
            <Globe2 className="w-3.5 h-3.5" /> 新建大世界卡
          </button>
          {card && (
            <>
              {!isSealedCard(card) && (
                <>
                  <button
                    type="button"
                    data-ai-polish-open="true"
                    onClick={() => {
                      setPolishModel(activeApiPreset?.model || "anthropic/claude-sonnet-5.5");
                      setPolishOpen((v) => !v);
                    }}
                    className="atelier-btn px-2.5 py-1.5 text-xs"
                    style={{
                      background: polishOpen ? "var(--accent)" : "var(--accent-soft)",
                      borderColor: "var(--accent-border)",
                      color: polishOpen ? "#ffffff" : "var(--accent)",
                    }}
                  >
                    <Wand2 className="w-3.5 h-3.5" /> AI 润色/生态适配
                  </button>
                  {undoSnapshot && undoSnapshot.id === card.id && (
                    <button
                      type="button"
                      onClick={() => {
                        onSaveCard({ ...undoSnapshot, updatedAt: Date.now() });
                        setUndoSnapshot(null);
                        onNotify("已撤销上次 AI 润色，恢复原角色卡设定。");
                      }}
                      className="atelier-btn px-2.5 py-1.5 text-xs"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> 撤销润色
                    </button>
                  )}
                  <button
                    type="button"
                    data-open-publish-btn="true"
                    onClick={() => {
                      setPublishPrivacyConfirmed(false);
                      setPublishPrivacyChecked(false);
                      setPublishOpen(true);
                    }}
                    className="atelier-btn px-2.5 py-1.5 text-xs"
                  >
                    <Share2 className="w-3.5 h-3.5" /> {t("发布与导出", "Publish & export")}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => onPlayCard(card)}
                className="atelier-btn atelier-btn-primary px-3 py-1.5 text-xs"
              >
                <Play className="w-3.5 h-3.5 fill-current" /> 立即开玩
              </button>
            </>
          )}
        </div>
      </header>

      {/* Body: Left Card Picker + Right Editor */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        {/* Card Selector Strip / List */}
        <div
          className="md:w-[236px] shrink-0 border-b md:border-b-0 md:border-r p-2.5 flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto"
          style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
        >
          {cards.map((c) => {
            const active = c.id === card?.id;
            const cSealed = isSealedCard(c);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSelectedCardId(c.id);
                  setEditingSlId(null);
                  if (cSealed) setPolishOpen(false);
                }}
                className="flex items-center gap-2.5 p-2 rounded-xl border text-left shrink-0 md:shrink w-52 md:w-full cursor-pointer transition-colors"
                style={{
                  background: active ? "var(--surface)" : "transparent",
                  borderColor: active ? "var(--accent-border)" : "transparent",
                  boxShadow: active ? "var(--shadow-sm)" : "none",
                }}
              >
                <CardThumb assetId={c.avatarAssetId} name={c.name} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="text-xs font-semibold truncate">{c.name}</span>
                    {cSealed && (
                      <Lock
                        className="w-3 h-3 shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                    )}
                  </div>
                  <div className="flex items-center gap-1 mt-0.5 text-[10px]" style={{ color: "var(--muted)" }}>
                    <span>
                      {cSealed
                        ? "🔒 Lv.1 保护卡"
                        : c.cardKind === "world"
                        ? "大世界卡"
                        : c.species || "角色卡"}
                    </span>
                    {!cSealed && (c.storylines?.length || 0) > 0 && (
                      <span>· {c.storylines.length} 故事线</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Main Studio Canvas */}
        {card && isSealedCard(card) ? (
          <div
            data-studio-sealed-lock="true"
            className="flex-1 min-w-0 flex items-center justify-center p-6 overflow-y-auto"
          >
            <div
              className="w-full max-w-[520px] rounded-2xl border p-6 space-y-4 shadow-sm"
              style={{ background: "var(--surface)", borderColor: "var(--border)" }}
            >
              <div className="flex items-center gap-3.5">
                <CardThumb assetId={card.avatarAssetId} name={card.name} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold truncate">{card.name}</h2>
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold"
                      style={{
                        background: "var(--accent-soft)",
                        color: "var(--accent)",
                        border: "1px solid var(--accent-border)",
                      }}
                    >
                      <Lock className="w-3 h-3" /> Lv.1 作者保护卡
                    </span>
                  </div>
                  <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                    {card.tagline || "仅限本地游玩 · 核心设定与世界书已加密"}
                  </p>
                </div>
              </div>

              <div
                className="p-3.5 rounded-xl border text-xs leading-relaxed space-y-2"
                style={{
                  background: "var(--surface-2)",
                  borderColor: "var(--border)",
                  color: "var(--text-2)",
                }}
              >
                <div className="font-semibold flex items-center gap-1.5" style={{ color: "var(--text)" }}>
                  <ShieldCheck className="w-4 h-4" style={{ color: "var(--accent)" }} />
                  <span>原作者已开启 Lv.1 防看源码与防二改锁</span>
                </div>
                <p>
                  本卡的核心人设、导演规则、回复格式、全部世界书（
                  <strong>{card.protection?.sealedLorebookCount || 0} 条</strong>）与正则（
                  <strong>{card.protection?.sealedRegexCount || 0} 条</strong>
                  ，总计约 <strong>~{card.protection?.estimatedSealedTokens || 0} tokens</strong>
                  ）均以 AES-256-GCM 密文形态保存在本地，仅在对话发送时于内存瞬时拼装。
                </p>
                <ul className="list-disc pl-4 space-y-1 text-[11.5px]">
                  <li>禁止在创作站查看源码、修改设定或使用 AI 润色魔改</li>
                  <li>禁止明文导出 PNG / V3 JSON</li>
                  <li>对话界面「上下文预览」将自动脱敏隐藏作者设定段</li>
                </ul>
              </div>

              {card.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {card.tags.map((t) => (
                    <span
                      key={t}
                      className="px-2 py-0.5 rounded-full text-[10.5px]"
                      style={{ background: "var(--surface-2)", color: "var(--text-2)" }}
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onPlayCard(card)}
                  className="atelier-btn atelier-btn-primary px-4 py-2 text-xs"
                >
                  <Play className="w-3.5 h-3.5 fill-current" /> 立即进入对话游玩
                </button>
              </div>
            </div>
          </div>
        ) : card ? (
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            {/* Collapsible AI Polish & FurryBar Ecosystem Format Adapter */}
            {polishOpen && (
              <div
                data-ai-polish-panel="true"
                className="border-b px-4 sm:px-6 py-3.5 space-y-3 shrink-0 overflow-y-auto max-h-[62vh]"
                style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold flex items-center gap-1.5">
                      <Wand2 className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                      <span>AI 角色卡润色与 FurryBar 大师架构适配（当前卡：{card.name}）</span>
                    </div>
                    <div className="text-[11px] mt-0.5" style={{ color: "var(--muted)" }}>
                      已内置「四段式标杆架构」（隐藏导演推演+Body Check防人化+分镜+记忆归档 → &lt;small&gt;进度条状态栏 → 剧情演绎 → 六维选项），失败时自动学习并修复，生成后只需微调细节
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPolishOpen(false)}
                    className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
                    style={{ color: "var(--muted)" }}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Mode Switch: Master Blueprint vs Light Polish */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    className="inline-flex p-0.5 rounded-xl border text-[11px]"
                    style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setPolishOptions((prev) => ({ ...prev, mode: "master_blueprint" }))
                      }
                      className="px-2.5 py-1 rounded-lg font-medium cursor-pointer transition-colors"
                      style={{
                        background:
                          polishOptions.mode === "master_blueprint"
                            ? "var(--accent)"
                            : "transparent",
                        color:
                          polishOptions.mode === "master_blueprint" ? "#fff" : "var(--text-2)",
                      }}
                    >
                      大师级四段式重塑（内置标杆范本）
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPolishOptions((prev) => ({ ...prev, mode: "light_polish" }))
                      }
                      className="px-2.5 py-1 rounded-lg font-medium cursor-pointer transition-colors"
                      style={{
                        background:
                          polishOptions.mode === "light_polish" ? "var(--accent)" : "transparent",
                        color: polishOptions.mode === "light_polish" ? "#fff" : "var(--text-2)",
                      }}
                    >
                      轻量文笔润色
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowBlueprintInspector((v) => !v)}
                    className="text-[11px] font-medium hover:underline cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    {showBlueprintInspector
                      ? "收起内置范本与额外参考例"
                      : "查看内置大师规范 / 粘贴额外参考例 ▾"}
                  </button>
                </div>

                {showBlueprintInspector && (
                  <div
                    className="p-3 rounded-xl border space-y-2.5 text-[11px]"
                    style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                  >
                    <div>
                      <div className="font-semibold mb-1" style={{ color: "var(--text)" }}>
                        软件内置学习规范（自动传给 AI + 失败自愈兜底）：
                      </div>
                      <pre
                        className="p-2 rounded-lg border max-h-36 overflow-y-auto whitespace-pre-wrap font-sans leading-relaxed"
                        style={{
                          background: "var(--surface-2)",
                          borderColor: "var(--border)",
                          color: "var(--text-2)",
                        }}
                      >
                        {FURRYBAR_MASTER_BLUEPRINT_PROMPT}
                      </pre>
                    </div>
                    <div className="space-y-1">
                      <label className="font-semibold block" style={{ color: "var(--text)" }}>
                        额外参考范例（可选，若你还想让 AI 参考另一份自定义写法可贴在这里）：
                      </label>
                      <textarea
                        rows={3}
                        value={polishOptions.extraReferenceExample}
                        onChange={(e) =>
                          setPolishOptions((prev) => ({
                            ...prev,
                            extraReferenceExample: e.target.value,
                          }))
                        }
                        placeholder="可留空（默认已内置你的四段式大师范本规范）…"
                        className="atelier-input w-full p-2 text-[11px]"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium" style={{ color: "var(--text-2)" }}>
                      选择润色与格式适配模型（复用当前 API Key）
                    </span>
                    <select
                      value={polishModel}
                      onChange={(e) => setPolishModel(e.target.value)}
                      className="atelier-input w-full px-2.5 py-1.5 text-xs"
                    >
                      {adaptiveModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.shortLabel}（{m.tag} · {m.id}）
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] font-medium" style={{ color: "var(--text-2)" }}>
                      单次输出上限 (Max Tokens)
                    </span>
                    <select
                      value={polishMaxTokens}
                      onChange={(e) => setPolishMaxTokens(Number(e.target.value) || 16384)}
                      className="atelier-input w-full px-2.5 py-1.5 text-xs"
                    >
                      <option value={8192}>8,192（标准润色）</option>
                      <option value={16384}>16,384（推荐 · 防截断）</option>
                      <option value={32768}>32,768（超长卡 + 全套世界书）</option>
                    </select>
                  </label>

                  <div className="space-y-1">
                    <span className="text-[11px] font-medium block" style={{ color: "var(--text-2)" }}>
                      内容分级档位（同步广场与对话回复）
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {CONTENT_RATING_OPTIONS.map((opt) => {
                        const active = contentRating === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onChangeContentRating(opt.id)}
                            title={opt.desc}
                            className="px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer"
                            style={{
                              background: active
                                ? opt.caution
                                  ? "rgba(225,29,72,0.12)"
                                  : "var(--accent-soft)"
                                : "var(--surface)",
                              borderColor: active
                                ? opt.caution
                                  ? "rgba(225,29,72,0.4)"
                                  : "var(--accent-border)"
                                : "var(--border-strong)",
                              color: active
                                ? opt.caution
                                  ? "var(--danger)"
                                  : "var(--accent)"
                                : "var(--text-2)",
                            }}
                          >
                            {opt.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
                  {(
                    [
                      ["injectDirectorComment", "注入 <!-- --> 隐藏导演引擎（分镜/Body Check/记忆/知情边界）"],
                      ["injectFurryBarHiddenState", "注入 <small> 视觉进度条状态栏（体力/好感/风险灯）"],
                      ["injectChoicesAndFreeMode", "注入六维行动选项与自由模式防抢戏规则"],
                      ["polishChineseLore", "深度中文润色与兽人细节补全"],
                      ["polishFirstMes", "润色开场白"],
                      ["generateInteractiveOpening", "开场白附编号互动菜单与 OC 登记表"],
                      ["generateLorebookSeeds", "同步生成模块化世界书条目（规则/设定/知情边界）"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={polishOptions[key]}
                        onChange={(e) =>
                          setPolishOptions((prev) => ({ ...prev, [key]: e.target.checked }))
                        }
                        className="accent-[var(--accent)]"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={polishOptions.customInstruction}
                    onChange={(e) =>
                      setPolishOptions((prev) => ({
                        ...prev,
                        customInstruction: e.target.value,
                      }))
                    }
                    placeholder="可选微调方向：如「偏古风悬疑」「增加药量与兽性槽位」「加强傲娇反差」…"
                    className="atelier-input flex-1 min-w-[200px] px-3 py-1.5 text-xs"
                  />
                  {polishing ? (
                    <button
                      type="button"
                      onClick={() => polishAbortRef.current?.abort()}
                      className="atelier-btn px-3 py-1.5 text-xs shrink-0"
                      style={{
                        background: "rgba(225,29,72,0.12)",
                        borderColor: "rgba(225,29,72,0.3)",
                        color: "var(--danger)",
                      }}
                    >
                      <Square className="w-3.5 h-3.5 fill-current" /> 停止（已收 {polishChars} 字）
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        data-offline-scaffold-btn="true"
                        onClick={handleOfflineMasterScaffold}
                        className="atelier-btn px-3 py-1.5 text-xs shrink-0"
                        style={{ borderColor: "var(--accent-border)", color: "var(--accent)" }}
                        title="零消耗离线直接生成四段式大师架构骨架与核心世界书种子，方便你直接微调"
                      >
                        <Sparkles className="w-3.5 h-3.5" /> 离线套用大师骨架
                      </button>
                      <button
                        type="button"
                        onClick={handleRunAiPolish}
                        className="atelier-btn atelier-btn-primary px-3.5 py-1.5 text-xs shrink-0"
                      >
                        <Wand2 className="w-3.5 h-3.5" /> AI 按大师架构重塑
                      </button>
                    </>
                  )}
                </div>

                {polishing && (
                  <div className="flex items-center gap-2 text-xs" style={{ color: "var(--accent)" }}>
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>
                      {polishStatus || `正在调用 ${polishModel} 重塑角色卡`}（已生成 {polishChars} 字）…
                    </span>
                  </div>
                )}

                {polishError && (
                  <div
                    className="p-2.5 rounded-xl border text-xs"
                    style={{
                      background: "rgba(225,29,72,0.08)",
                      borderColor: "rgba(225,29,72,0.3)",
                      color: "var(--danger)",
                    }}
                  >
                    {polishError}
                  </div>
                )}

                {!polishPreview && lastPolishUsage && (
                  <AiUsageBadge
                    usage={lastPolishUsage.usage}
                    passes={lastPolishUsage.passes}
                    currency={displayCurrency}
                    rates={currencyRates}
                    label="上次 AI 架构润色消耗"
                  />
                )}

                {polishPreview && (
                  <div
                    data-polish-preview-box="true"
                    className="p-3 rounded-xl border space-y-2.5"
                    style={{ background: "var(--surface)", borderColor: "var(--accent-border)" }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold" style={{ color: "var(--success)" }}>
                        <Check className="w-3.5 h-3.5 inline mr-1" />
                        就绪：{polishPreview.summaryNote}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPolishPreview(null)}
                          className="atelier-btn px-2.5 py-1 text-xs"
                        >
                          放弃
                        </button>
                        <button
                          type="button"
                          data-apply-polish-btn="true"
                          onClick={handleApplyPolish}
                          className="atelier-btn atelier-btn-primary px-3 py-1 text-xs"
                        >
                          一键应用到当前角色卡
                        </button>
                      </div>
                    </div>

                    {polishPreview.usage && (
                      <AiUsageBadge
                        usage={polishPreview.usage}
                        passes={polishPreview.passes}
                        currency={displayCurrency}
                        rates={currencyRates}
                        label="本次 AI 架构润色消耗"
                      />
                    )}

                    {polishPreview.suggestedLorebooks && polishPreview.suggestedLorebooks.length > 0 && (
                      <label
                        className="flex flex-wrap items-center gap-2 p-2 rounded-lg border text-[11px] cursor-pointer"
                        style={{ background: "var(--accent-soft)", borderColor: "var(--accent-border)" }}
                      >
                        <input
                          type="checkbox"
                          checked={applySuggestedLorebooks}
                          onChange={(e) => setApplySuggestedLorebooks(e.target.checked)}
                          className="accent-[var(--accent)]"
                        />
                        <span className="font-semibold" style={{ color: "var(--accent)" }}>
                          同步写入 {polishPreview.suggestedLorebooks.length} 条配套模块化世界书：
                        </span>
                        <span style={{ color: "var(--text-2)" }}>
                          {polishPreview.suggestedLorebooks.map((x) => x.title).join(" / ")}
                        </span>
                      </label>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]" style={{ color: "var(--text-2)" }}>
                      {polishPreview.responseFormat && (
                        <div className="p-2 rounded-lg border max-h-32 overflow-y-auto" style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}>
                          <div className="font-semibold mb-1">四段式回复格式（隐藏引擎 + 状态栏 + 六维选项）：</div>
                          <div className="whitespace-pre-wrap">{polishPreview.responseFormat.slice(0, 420)}…</div>
                        </div>
                      )}
                      {polishPreview.firstMes && (
                        <div className="p-2 rounded-lg border max-h-32 overflow-y-auto" style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}>
                          <div className="font-semibold mb-1">开场白预览：</div>
                          <div className="whitespace-pre-wrap">{polishPreview.firstMes.slice(0, 420)}…</div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Sub-tabs */}
            <div
              className="px-4 sm:px-6 pt-2.5 border-b flex items-center gap-5 text-xs font-medium shrink-0 overflow-x-auto"
              style={{ borderColor: "var(--border)", background: "var(--surface)" }}
            >
              {[
                { id: "base", label: "基础与人设" },
                { id: "script", label: "剧本 · 隐藏块 · 回复格式" },
                { id: "storylines", label: `故事线 (${card.storylines?.length || 0})` },
                { id: "lorebook", label: `世界书 (${cardLorebooks.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id as typeof subTab)}
                  className="pb-2.5 border-b-2 whitespace-nowrap cursor-pointer"
                  style={{
                    borderColor: subTab === t.id ? "var(--accent)" : "transparent",
                    color: subTab === t.id ? "var(--accent)" : "var(--muted)",
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="max-w-[820px] mx-auto space-y-5 pb-12">
                {/* 1. BASE TAB */}
                {subTab === "base" && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <label className="space-y-1">
                        <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                          角色 / 大世界名称
                        </span>
                        <input
                          value={card.name}
                          onChange={(e) =>
                            onSaveCard({ ...card, name: e.target.value, updatedAt: Date.now() })
                          }
                          className="atelier-input w-full px-3 py-2 text-xs font-medium"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                          卡片类型（决定在微信式群聊中的角色）
                        </span>
                        <select
                          value={card.cardKind || "character"}
                          onChange={(e) =>
                            onSaveCard({
                              ...card,
                              cardKind: e.target.value as "character" | "world",
                              updatedAt: Date.now(),
                            })
                          }
                          className="atelier-input w-full px-3 py-2 text-xs"
                        >
                          <option value="character">普通 Furry 角色卡（作为成员发言）</option>
                          <option value="world">大世界 / 规则引擎卡（作为共享底座与旁白 GM）</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                          兽人种族（如 狐族 / 犬科 / 猫科 / 龙鳞兽）
                        </span>
                        <input
                          value={card.species || ""}
                          onChange={(e) =>
                            onSaveCard({ ...card, species: e.target.value, updatedAt: Date.now() })
                          }
                          placeholder="例如：银狐兽人 / 灰狼 / 雪豹 / 东方龙"
                          className="atelier-input w-full px-3 py-2 text-xs"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                          标签（逗号分隔，自动带工坊标 #{cleanWorkshopTag}）
                        </span>
                        <input
                          value={card.tags.join(", ")}
                          onChange={(e) =>
                            onSaveCard({
                              ...card,
                              tags: e.target.value
                                .split(/[,，]/)
                                .map((s) => s.trim())
                                .filter(Boolean),
                              updatedAt: Date.now(),
                            })
                          }
                          className="atelier-input w-full px-3 py-2 text-xs"
                        />
                      </label>
                    </div>

                    {/* Avatar & 9:16 Background Upload */}
                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        ref={avatarInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleImageUpload(f, "icon");
                          e.target.value = "";
                        }}
                      />
                      <input
                        ref={bgInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleImageUpload(f, "background");
                          e.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        className="atelier-btn px-3 py-1.5 text-xs"
                      >
                        <ImageIcon className="w-3.5 h-3.5" /> {t("更换头像", "Change avatar")}
                      </button>
                      <button
                        type="button"
                        onClick={() => bgInputRef.current?.click()}
                        className="atelier-btn px-3 py-1.5 text-xs"
                      >
                        <Upload className="w-3.5 h-3.5" /> {t("设置 9:16 聊天背景", "Set chat background")}
                      </button>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                        一句话简介 (Tagline)
                      </span>
                      <input
                        value={card.tagline}
                        onChange={(e) =>
                          onSaveCard({ ...card, tagline: e.target.value, updatedAt: Date.now() })
                        }
                        className="atelier-input w-full px-3 py-2 text-xs"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                        详细设定 / 世界观（无字数上限 · 已写 {card.description.length} 字）
                      </span>
                      <textarea
                        rows={7}
                        value={card.description}
                        onChange={(e) =>
                          onSaveCard({ ...card, description: e.target.value, updatedAt: Date.now() })
                        }
                        className="atelier-input w-full p-3 text-xs leading-relaxed"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                        当前场景 (Scenario)
                      </span>
                      <textarea
                        rows={4}
                        value={card.scenario}
                        onChange={(e) =>
                          onSaveCard({ ...card, scenario: e.target.value, updatedAt: Date.now() })
                        }
                        className="atelier-input w-full p-3 text-xs leading-relaxed"
                      />
                    </label>
                  </>
                )}

                {/* 2. SCRIPT / HIDDEN BLOCKS / RESPONSE FORMAT TAB */}
                {subTab === "script" && (
                  <>
                    <div
                      className="p-3.5 rounded-2xl border space-y-2"
                      style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                    >
                      <div className="text-xs font-semibold">
                        原生隐藏块与 RPG 四段式模板（一键插入）
                      </div>
                      <p className="text-[11px]" style={{ color: "var(--text-2)" }}>
                        本酒馆原生识别 <code className="font-mono">&lt;!-- ... --&gt;</code> 后台推演块（如 Lorebook Index / Plot Basis / Event_Pool）、
                        <code className="font-mono">&lt;hidden_state&gt;</code> 状态栏以及编号行动选项，渲染时自动折叠隔离，不污染正文与聊天列表预览。
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            onSaveCard({
                              ...card,
                              firstMes: `${HIDDEN_COMMENT_TEMPLATE}\n${card.firstMes}`,
                              updatedAt: Date.now(),
                            })
                          }
                          className="atelier-btn px-2.5 py-1 text-[11px]"
                        >
                          ＋ 开场白插入 &lt;!-- 推演块 --&gt;
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSaveCard({
                              ...card,
                              firstMes: `${card.firstMes}\n\n${HIDDEN_STATE_TEMPLATE}`,
                              updatedAt: Date.now(),
                            })
                          }
                          className="atelier-btn px-2.5 py-1 text-[11px]"
                        >
                          ＋ 开场白插入 &lt;hidden_state&gt; 状态栏
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSaveCard({
                              ...card,
                              responseFormat: FOUR_PART_FORMAT_TEMPLATE,
                              updatedAt: Date.now(),
                            })
                          }
                          className="atelier-btn px-2.5 py-1 text-[11px]"
                        >
                          ＋ 套用四段式回复格式规范
                        </button>
                      </div>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                        自由模式与沙盒规则 (Free Mode Rules)
                      </span>
                      <textarea
                        rows={5}
                        value={card.freeModeRules || ""}
                        onChange={(e) =>
                          onSaveCard({
                            ...card,
                            freeModeRules: e.target.value,
                            updatedAt: Date.now(),
                          })
                        }
                        placeholder="例如：自由模式下，user 可在各场景自由行动，NPC 严守知情边界…"
                        className="atelier-input w-full p-3 text-xs leading-relaxed"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                        回复格式与隐藏块指令 (Response Format)
                      </span>
                      <textarea
                        rows={7}
                        value={card.responseFormat || ""}
                        onChange={(e) =>
                          onSaveCard({
                            ...card,
                            responseFormat: e.target.value,
                            updatedAt: Date.now(),
                          })
                        }
                        placeholder="定义 <!-- --> 后台推演块、状态栏、正文与行动选项的输出协议…"
                        className="atelier-input w-full p-3 text-xs leading-relaxed font-mono"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                        主开场白 (First Message · {card.firstMes.length} 字)
                      </span>
                      <textarea
                        rows={10}
                        value={card.firstMes}
                        onChange={(e) =>
                          onSaveCard({ ...card, firstMes: e.target.value, updatedAt: Date.now() })
                        }
                        className="atelier-input w-full p-3 text-xs leading-relaxed"
                      />
                    </label>
                  </>
                )}

                {/* 3. STORYLINES & PARTITIONS TAB */}
                {subTab === "storylines" && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {partitions.map((part) => (
                          <button
                            key={part}
                            type="button"
                            onClick={() => setPartitionFilter(part)}
                            className="px-3 py-1 rounded-full text-xs font-medium border cursor-pointer"
                            style={{
                              background:
                                partitionFilter === part ? "var(--accent)" : "var(--surface)",
                              borderColor:
                                partitionFilter === part ? "transparent" : "var(--border-strong)",
                              color: partitionFilter === part ? "#fff" : "var(--text-2)",
                            }}
                          >
                            {part}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={handleAddStoryline}
                        className="atelier-btn atelier-btn-primary px-3 py-1.5 text-xs"
                      >
                        <Plus className="w-3.5 h-3.5" /> 创建故事线
                      </button>
                    </div>

                    {/* Storyline Cards Grid (SL-1 / SL-2) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(card.storylines || [])
                        .filter(
                          (sl) =>
                            partitionFilter === "全部" ||
                            (sl.partition || "默认分区") === partitionFilter
                        )
                        .sort((a, b) => b.sortOrder - a.sortOrder)
                        .map((sl) => (
                          <div
                            key={sl.id}
                            className="p-4 rounded-2xl border flex flex-col justify-between gap-3"
                            style={{
                              background:
                                editingSlId === sl.id ? "var(--accent-soft)" : "var(--surface)",
                              borderColor:
                                editingSlId === sl.id ? "var(--accent-border)" : "var(--border)",
                            }}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className="text-[10.5px] px-2 py-0.5 rounded-full font-semibold"
                                  style={{ background: "var(--accent)", color: "#fff" }}
                                >
                                  SL-{sl.sortOrder} · {sl.partition || "默认分区"}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => deleteStoryline(sl.id)}
                                  className="p-1 cursor-pointer"
                                  style={{ color: "var(--danger)" }}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div className="text-sm font-semibold mt-2">{sl.title}</div>
                              <p
                                className="text-xs mt-1 line-clamp-3 leading-relaxed"
                                style={{ color: "var(--text-2)" }}
                              >
                                {sl.summary}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingSlId(editingSlId === sl.id ? null : sl.id)
                                }
                                className="flex-1 atelier-btn py-1.5 text-xs"
                              >
                                {editingSlId === sl.id ? "收起编辑" : "编辑故事线"}
                              </button>
                              <button
                                type="button"
                                onClick={() => onPlayCard(card, sl)}
                                className="flex-1 atelier-btn atelier-btn-primary py-1.5 text-xs"
                              >
                                <GitBranch className="w-3.5 h-3.5" /> 从此线开玩
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>

                    {/* Inline Storyline Editor */}
                    {editingSl && (
                      <div
                        className="p-4 rounded-2xl border space-y-3"
                        style={{ background: "var(--surface)", borderColor: "var(--accent-border)" }}
                      >
                        <div className="text-xs font-semibold">
                          正在编辑：{editingSl.title}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                          <label className="space-y-1 sm:col-span-2">
                            <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                              故事线标题
                            </span>
                            <input
                              value={editingSl.title}
                              onChange={(e) =>
                                updateStoryline(editingSl.id, { title: e.target.value })
                              }
                              className="atelier-input w-full px-2.5 py-1.5 text-xs"
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                              排序权重（大值靠前）
                            </span>
                            <input
                              type="number"
                              value={editingSl.sortOrder}
                              onChange={(e) =>
                                updateStoryline(editingSl.id, {
                                  sortOrder: Number(e.target.value) || 1,
                                })
                              }
                              className="atelier-input w-full px-2.5 py-1.5 text-xs"
                            />
                          </label>
                          <label className="space-y-1 sm:col-span-3">
                            <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                              所属分区（例如：大理寺日志 / 雾港主线 / IF 番外）
                            </span>
                            <input
                              value={editingSl.partition}
                              onChange={(e) =>
                                updateStoryline(editingSl.id, { partition: e.target.value })
                              }
                              className="atelier-input w-full px-2.5 py-1.5 text-xs"
                            />
                          </label>
                        </div>
                        <label className="block space-y-1">
                          <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                            故事线简介
                          </span>
                          <textarea
                            rows={3}
                            value={editingSl.summary}
                            onChange={(e) =>
                              updateStoryline(editingSl.id, { summary: e.target.value })
                            }
                            className="atelier-input w-full p-2.5 text-xs"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px]" style={{ color: "var(--muted)" }}>
                            本故事线专属开场白
                          </span>
                          <textarea
                            rows={6}
                            value={editingSl.firstMes}
                            onChange={(e) =>
                              updateStoryline(editingSl.id, { firstMes: e.target.value })
                            }
                            className="atelier-input w-full p-2.5 text-xs leading-relaxed"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                )}

                {/* 4. CARD-STYLE LOREBOOK MANAGER + BULK IMPORT */}
                {subTab === "lorebook" && (
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs" style={{ color: "var(--text-2)" }}>
                        共 <strong>{cardLorebooks.length}</strong> 条绑定世界书（蓝灯常驻 / 绿灯关键词触发）
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setBulkOpen(true)}
                          className="atelier-btn px-2.5 py-1.5 text-xs"
                        >
                          <Upload className="w-3.5 h-3.5" /> 批量粘贴导入
                        </button>
                        {cardLorebooks.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm("确定清空该卡的全部世界书条目吗？")) {
                                onClearCardLorebooks(card.id);
                              }
                            }}
                            className="atelier-btn px-2.5 py-1.5 text-xs"
                            style={{ color: "var(--danger)" }}
                          >
                            清空
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onSaveLorebook({
                              id: makeId("lb"),
                              cardId: card.id,
                              title: `条目 ${cardLorebooks.length + 1}`,
                              content: "",
                              mode: "keyword",
                              keys: ["关键词"],
                              useRegex: false,
                              caseSensitive: false,
                              scanDepth: 4,
                              order: 100 - cardLorebooks.length,
                              position: "before_char",
                              depth: 2,
                              role: "system",
                              sticky: 0,
                              cooldown: 0,
                              enabled: true,
                              updatedAt: Date.now(),
                            })
                          }
                          className="atelier-btn atelier-btn-primary px-3 py-1.5 text-xs"
                        >
                          <Plus className="w-3.5 h-3.5" /> 新增条目
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {cardLorebooks.map((lb) => (
                        <div
                          key={lb.id}
                          className="p-3.5 rounded-2xl border space-y-2"
                          style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              <button
                                type="button"
                                onClick={() =>
                                  onSaveLorebook({
                                    ...lb,
                                    mode: lb.mode === "constant" ? "keyword" : "constant",
                                    updatedAt: Date.now(),
                                  })
                                }
                                className="w-3.5 h-3.5 rounded-full shrink-0 cursor-pointer"
                                style={{
                                  background: lb.mode === "constant" ? "#3b82f6" : "#10b981",
                                }}
                                title={
                                  lb.mode === "constant"
                                    ? "蓝灯常驻（点击切绿灯关键词）"
                                    : "绿灯关键词（点击切蓝灯常驻）"
                                }
                              />
                              <input
                                value={lb.title}
                                onChange={(e) =>
                                  onSaveLorebook({ ...lb, title: e.target.value, updatedAt: Date.now() })
                                }
                                className="bg-transparent text-xs font-semibold outline-none flex-1"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => onDeleteLorebook(lb.id)}
                              className="p-1 cursor-pointer"
                              style={{ color: "var(--danger)" }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {lb.mode === "keyword" && (
                            <input
                              value={lb.keys.join(", ")}
                              onChange={(e) =>
                                onSaveLorebook({
                                  ...lb,
                                  keys: e.target.value
                                    .split(/[,，]/)
                                    .map((k) => k.trim())
                                    .filter(Boolean),
                                  updatedAt: Date.now(),
                                })
                              }
                              placeholder="触发词（逗号分隔）"
                              className="atelier-input w-full px-2.5 py-1 text-xs"
                            />
                          )}

                          <textarea
                            rows={3}
                            value={lb.content}
                            onChange={(e) =>
                              onSaveLorebook({ ...lb, content: e.target.value, updatedAt: Date.now() })
                            }
                            placeholder="词条释义与详细背景…"
                            className="atelier-input w-full p-2.5 text-xs leading-relaxed"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Bulk Lorebook Import Modal */}
      {bulkOpen && card && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35"
          onClick={() => setBulkOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[540px] rounded-2xl border p-5 space-y-3 shadow-2xl"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold flex items-center gap-1.5">
                <BookOpen className="w-4 h-4" style={{ color: "var(--accent)" }} />
                <span>批量粘贴导入世界书（兼容 FurryBar 格式）</span>
              </div>
              <button type="button" onClick={() => setBulkOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px]" style={{ color: "var(--muted)" }}>
              支持 3 种写法直接粘贴：① <code className="font-mono">关键词1,关键词2 &gt; 词条释义</code>；② <code className="font-mono">条目1 / ## 标题</code> 分段文本；③ V3 / SillyTavern JSON。
            </p>
            <textarea
              rows={9}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={"示例：\n李饼的药,陶罐 > 太平公主配制的红色药液，用于维持神志清醒。\n鱼形药瓶 > 第一章陈拾送的药瓶，一直带在身上。"}
              className="atelier-input w-full p-3 text-xs font-mono leading-relaxed"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBulkOpen(false)} className="atelier-btn px-3 py-1.5 text-xs">
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  const parsed = parseBulkLorebookText(bulkText, card.id);
                  if (!parsed.length) {
                    onNotify("未解析出有效世界书条目，请检查格式。");
                    return;
                  }
                  onBulkAddLorebooks(parsed);
                  setBulkText("");
                  setBulkOpen(false);
                  onNotify(`已成功批量导入 ${parsed.length} 条世界书！`);
                }}
                className="atelier-btn atelier-btn-primary px-4 py-1.5 text-xs"
              >
                解析并导入
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2-Step Publish to Furry Workshop Modal with Lv.0 / Lv.1 Protection Selector */}
      {publishOpen && card && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm anim-fade-in"
          onClick={() => { if (!workshopPosting) setPublishOpen(false); }}
        >
          <div
            data-publish-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[540px] max-h-[88vh] overflow-y-auto rounded-2xl border p-5 space-y-3.5 shadow-2xl anim-modal-pop"
            style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
          >
            {!publishPrivacyConfirmed ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div
                    className="text-sm font-semibold flex items-center gap-1.5"
                    style={{
                      color: exportProtectionLevel === "sealed" ? "var(--accent)" : "var(--warn)",
                    }}
                  >
                    {exportProtectionLevel === "sealed" ? (
                      <Lock className="w-4 h-4" />
                    ) : (
                      <Share2 className="w-4 h-4" />
                    )}
                    <span>公开发布前保护级别与须知</span>
                  </div>
                  <button type="button" disabled={workshopPosting} onClick={() => setPublishOpen(false)} className="cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Protection Level Selector: Lv.0 Open vs Lv.1 Sealed */}
                <div data-protection-level-selector="true" className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-protection-open="true"
                    onClick={() => {
                      setExportProtectionLevel("open");
                      setPublishPrivacyChecked(false);
                    }}
                    className="p-3 rounded-xl border text-left space-y-1 cursor-pointer transition-colors"
                    style={{
                      background:
                        exportProtectionLevel === "open" ? "var(--accent-soft)" : "var(--surface-2)",
                      borderColor:
                        exportProtectionLevel === "open" ? "var(--accent-border)" : "var(--border)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                      <span className="flex items-center gap-1.5">
                        <Unlock className="w-3.5 h-3.5" style={{ color: "var(--warn)" }} />
                        Lv.0 · 完全公开
                      </span>
                      {exportProtectionLevel === "open" && (
                        <Check className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                      )}
                    </div>
                    <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-2)" }}>
                      标准明文 V3 卡，兼容 SillyTavern、RisuAI 等支持 V3 的酒馆，下载者可看源码并自由二改。
                    </p>
                  </button>

                  <button
                    type="button"
                    data-protection-sealed="true"
                    onClick={() => {
                      setExportProtectionLevel("sealed");
                      setPublishPrivacyChecked(false);
                    }}
                    className="p-3 rounded-xl border text-left space-y-1 cursor-pointer transition-colors"
                    style={{
                      background:
                        exportProtectionLevel === "sealed" ? "var(--accent-soft)" : "var(--surface-2)",
                      borderColor:
                        exportProtectionLevel === "sealed" ? "var(--accent-border)" : "var(--border)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                      <span className="flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                        Lv.1 · 防看源码保护卡
                      </span>
                      {exportProtectionLevel === "sealed" && (
                        <Check className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                      )}
                    </div>
                    <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-2)" }}>
                      AES-256-GCM 加密核心设定、规则、世界书与正则。导入本 App 后锁死只读，禁看源码、禁二改、禁明文导出！
                    </p>
                  </button>
                </div>

                {/* Fine-grained options when Lv.1 Sealed is selected */}
                {exportProtectionLevel === "sealed" && (
                  <div
                    data-sealed-options-box="true"
                    className="p-3 rounded-xl border space-y-2 text-[11.5px]"
                    style={{ background: "var(--surface-2)", borderColor: "var(--accent-border)" }}
                  >
                    <div className="font-semibold text-xs flex items-center gap-1.5" style={{ color: "var(--accent)" }}>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Lv.1 保护细项勾选（本机原稿不受影响，仍可自由编辑）</span>
                    </div>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        data-opt-keep-firstmes="true"
                        checked={keepFirstMesPublic}
                        onChange={(e) => setKeepFirstMesPublic(e.target.checked)}
                        className="mt-0.5 accent-[var(--accent)] shrink-0"
                      />
                      <span style={{ color: "var(--text)" }}>
                        保留主开场白明文用于卡面预览
                        <span className="block text-[10.5px]" style={{ color: "var(--muted)" }}>
                          勾选后导出的角色卡会保留公开的开场白。取消勾选会一并加密，导入本 App 后可见。
                        </span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        data-opt-anti-leak="true"
                        checked={antiLeakGuard}
                        onChange={(e) => setAntiLeakGuard(e.target.checked)}
                        className="mt-0.5 accent-[var(--accent)] shrink-0"
                      />
                      <span style={{ color: "var(--text)" }}>
                        自动注入防套话保密指令
                        <span className="block text-[10.5px]" style={{ color: "var(--muted)" }}>
                          提示词末尾自动附加保密约束，阻止玩家在聊天中套取系统提示词或世界书原文
                        </span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        data-opt-player-tweak="true"
                        checked={allowPlayerStyleTweak}
                        onChange={(e) => setAllowPlayerStyleTweak(e.target.checked)}
                        className="mt-0.5 accent-[var(--accent)] shrink-0"
                      />
                      <span style={{ color: "var(--text)" }}>
                        允许玩家微调游玩偏好（如英卡中出开关）
                        <span className="block text-[10.5px]" style={{ color: "var(--muted)" }}>
                          玩家始终无法查看或改写你的任何核心设定、世界书与导演规则
                        </span>
                      </span>
                    </label>
                  </div>
                )}

                {exportProtectionLevel === "open" ? (
                  <div
                    data-publish-privacy-warning="true"
                    className="p-3.5 rounded-xl border text-xs space-y-2 leading-relaxed"
                    style={{
                      background: "rgba(217,119,6,0.08)",
                      borderColor: "rgba(217,119,6,0.35)",
                      color: "var(--text)",
                    }}
                  >
                    <div className="font-semibold" style={{ color: "var(--warn)" }}>
                      Lv.0 开源须知：与 FurryBar 闭源托管完全不同，导出前请知悉
                    </div>
                    <ul className="list-disc pl-4 space-y-1.5 text-[11.5px]" style={{ color: "var(--text-2)" }}>
                      <li>
                        <strong>全内容明文可读</strong>：任何下载该卡的玩家都可以完整查看你的角色设定、开场白、回复格式（含 <code className="font-mono">&lt;!-- --&gt;</code> 隐藏推演规范）、自由模式与全部世界书正文。
                      </li>
                      <li>
                        <strong>他人可在本地二次修改</strong>：玩家导入后可使用创作站编辑器或「AI 润色 / 格式适配」自由改动（仅改对方本机，不会改动你原卡，但技术上对方也能再导出修改版）。
                      </li>
                      <li>
                        <strong>隐私提醒</strong>：请勿在设定或世界书内写入真实隐私、联系方式或 API Key；若不想公开源码，请切换到上方 <strong>Lv.1 防看源码保护卡</strong>。
                      </li>
                    </ul>
                  </div>
                ) : (
                  <div
                    data-publish-privacy-warning="true"
                    className="p-3.5 rounded-xl border text-xs space-y-2 leading-relaxed"
                    style={{
                      background: "var(--accent-soft)",
                      borderColor: "var(--accent-border)",
                      color: "var(--text)",
                    }}
                  >
                    <div className="font-semibold" style={{ color: "var(--accent)" }}>
                      Lv.1 保护边界透明说明（纯本地零服务器架构）
                    </div>
                    <ul className="list-disc pl-4 space-y-1.5 text-[11.5px]" style={{ color: "var(--text-2)" }}>
                      <li>
                        <strong>✅ 有效防护</strong>：核心设定、导演规则、回复格式、故事线、全部世界书与正则均以 AES-256-GCM 密文封包；他人导入后无法看源码、无法在创作站编辑或 AI 魔改、无法明文导出，上下文预览自动脱敏。
                      </li>
                      <li>
                        <strong>⚠️ 技术边界</strong>：由于采用玩家自有 API Key 直连模式，发对话时仍需在玩家手机内存瞬时解密，因此无法绝对阻止专业抓包或逆向。请依然勿在卡内写入个人隐私或 API Key。
                      </li>
                      <li>
                        <strong>💡 原稿安全</strong>：加密只作用于本次导出的分享文件，你本地卡库里的原稿始终保持未加密可编辑。
                      </li>
                    </ul>
                  </div>
                )}

                <label className="flex items-start gap-2 text-xs cursor-pointer p-2.5 rounded-xl border" style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}>
                  <input
                    type="checkbox"
                    data-publish-privacy-checkbox="true"
                    checked={publishPrivacyChecked}
                    onChange={(e) => setPublishPrivacyChecked(e.target.checked)}
                    className="mt-0.5 accent-[var(--accent)] shrink-0"
                  />
                  <span style={{ color: "var(--text)" }}>
                    {exportProtectionLevel === "sealed"
                      ? `我已了解 Lv.1 本地加密保护的生效范围与纯本地架构边界，确认以「防看源码保护卡」分享「${card.name}」。`
                      : `我已充分了解上述差异：公开后本卡的全部设定、回复格式与世界书将对下载者完全可见，且他人可在本地自由修改和深度自定义。确认继续分享「${card.name}」。`}
                  </span>
                </label>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setPublishOpen(false)}
                    className="atelier-btn px-3.5 py-2 text-xs"
                  >
                    返回
                  </button>
                  <button
                    type="button"
                    data-publish-confirm-proceed-btn="true"
                    disabled={!publishPrivacyChecked}
                    onClick={() => setPublishPrivacyConfirmed(true)}
                    className="atelier-btn atelier-btn-primary px-4 py-2 text-xs"
                  >
                    <Check className="w-3.5 h-3.5" /> 我已知晓，继续
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold flex items-center gap-1.5">
                    {exportProtectionLevel === "sealed" ? (
                      <Lock className="w-4 h-4" style={{ color: "var(--accent)" }} />
                    ) : (
                      <Share2 className="w-4 h-4" style={{ color: "var(--accent)" }} />
                    )}
                    <span>{t("发布与导出", "Publish & export")}</span>
                  </div>
                  <button type="button" disabled={workshopPosting} onClick={() => setPublishOpen(false)} className="cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Active protection mode banner */}
                <div
                  className="px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs"
                  style={{
                    background:
                      exportProtectionLevel === "sealed" ? "var(--accent-soft)" : "var(--surface-2)",
                    borderColor:
                      exportProtectionLevel === "sealed" ? "var(--accent-border)" : "var(--border)",
                  }}
                >
                  <span className="font-medium">
                    当前打包模式：
                    <strong>
                      {exportProtectionLevel === "sealed"
                        ? "🔒 Lv.1 防看源码保护卡"
                        : "🔓 Lv.0 完全公开明文卡"}
                    </strong>
                  </span>
                  <button
                    type="button"
                    disabled={workshopPosting}
                    onClick={() => setPublishPrivacyConfirmed(false)}
                    className="text-[11px] underline cursor-pointer shrink-0"
                    style={{ color: "var(--accent)" }}
                  >
                    修改保护级别
                  </button>
                </div>

                {workshopConfigured ? (
                  <form
                    className="p-3.5 rounded-xl border text-xs space-y-2.5"
                    style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                    onSubmit={async (event) => {
                      event.preventDefault();
                      if (workshopPosting || workshopAvatarUploading) return;
                      setWorkshopPosting(true);
                      try {
                        const { blob } = await exportCardAsJsonBlob(card.id, {
                          workshopTag: cleanWorkshopTag,
                          workshopRating,
                          includeWorkshopAvatar: Boolean(card.avatarAssetId),
                          protection: exportProtectionLevel === "sealed"
                            ? { level: "sealed", keepFirstMesPublic, antiLeakGuard, allowPlayerStyleTweak }
                            : { level: "open" },
                        });
                        await publishWorkshopCard(await blob.text());
                        setPublishOpen(false);
                        onNotify(t("已发布到社区工坊，可按卡名搜索", "Published to the workshop. Search for the card by name."));
                      } catch (error) {
                        onNotify(error instanceof Error ? error.message : "社区工坊投稿失败");
                      } finally {
                        setWorkshopPosting(false);
                      }
                    }}
                  >
                    <div className="block font-semibold">{t("发布到社区工坊", "Publish to Community Workshop")}</div>
                    <p>{t("发布后，其他用户可在社区工坊搜索并导入这张卡。", "After publishing, others can find and import the card in the workshop.")}</p>
                    <div className="flex items-center gap-2">
                      {avatarUrl && <img src={avatarUrl} alt={t("投稿头像", "Submission avatar")} className="h-10 w-10 rounded-full object-cover" />}
                      <label className="atelier-btn cursor-pointer py-1.5 px-2">
                        <ImageIcon className="w-3.5 h-3.5" />
                        {card.avatarAssetId ? t("更换投稿头像", "Change avatar") : t("添加投稿头像", "Add avatar")}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                          className="sr-only"
                          disabled={workshopPosting || workshopAvatarUploading}
                          onChange={async (event) => {
                            const file = event.currentTarget.files?.[0];
                            event.currentTarget.value = "";
                            if (!file) return;
                            setWorkshopAvatarUploading(true);
                            try {
                              await handleImageUpload(file, "icon");
                            } catch {
                              onNotify("角色头像保存失败");
                            } finally {
                              setWorkshopAvatarUploading(false);
                            }
                          }}
                        />
                      </label>
                      {card.avatarAssetId && <span>{t("头像随角色卡发布", "Avatar is included with the card")}</span>}
                    </div>
                    <label className="flex items-center justify-between gap-2">
                      {t("卡片内容分级", "Card content rating")}
                      <select className="atelier-input px-2 py-1" value={workshopRating} disabled={workshopPosting}
                        onChange={(event) => {
                          const match = CONTENT_RATING_OPTIONS.find((option) => option.id === event.currentTarget.value);
                          if (match) setWorkshopRating(match.id);
                        }}>
                        {CONTENT_RATING_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.id}</option>)}
                      </select>
                    </label>
                    <button className="atelier-btn atelier-btn-primary" disabled={workshopPosting || workshopAvatarUploading}>
                      {workshopPosting ? t("正在投稿…", "Publishing\u2026") : t("投稿到社区工坊", "Publish to workshop")}
                    </button>
                  </form>
                ) : (
                  <div
                    className="p-3.5 rounded-xl border text-xs space-y-1"
                    style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                  >
                    <div className="font-semibold">{t("发布到社区工坊", "Publish to Community Workshop")}</div>
                    <p>此版本尚未连接社区工坊服务，暂时无法在线投稿。可先导出本地角色卡。</p>
                  </div>
                )}

                {/* Tagged local export */}
                <div
                  className="p-3.5 rounded-xl border text-xs space-y-2.5"
                  style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                >
                  <div className="font-semibold">导出带标签的角色卡</div>
                  <p className="text-[11px]" style={{ color: "var(--text-2)" }}>
                      自动添加{" "}
                      <code className="font-mono font-semibold" style={{ color: "var(--accent)" }}>
                        #{ATELIER_WORKSHOP_MARKER_TAG}
                      </code>
                      、{" "}
                      <code className="font-mono font-semibold" style={{ color: "var(--accent)" }}>
                        #{cleanWorkshopTag}
                      </code>{" "}
                      与 <code className="font-mono">Furry</code> 标签，并保存为本地文件。
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-export-workshop-png="true"
                      onClick={() => {
                        const prot: CardExportProtectionOptions =
                          exportProtectionLevel === "sealed"
                            ? {
                                level: "sealed",
                                keepFirstMesPublic,
                                antiLeakGuard,
                                allowPlayerStyleTweak,
                              }
                            : { level: "open" };
                        onExportPng(card.id, cleanWorkshopTag, prot);
                        onNotify(
                          exportProtectionLevel === "sealed"
                            ? `已打上工坊标签并导出 🔒 Lv.1 加密 PNG 卡！`
                            : `已自动打上 #${ATELIER_WORKSHOP_MARKER_TAG} & #${cleanWorkshopTag} 并导出 PNG 卡！`
                        );
                      }}
                      className="atelier-btn atelier-btn-primary py-2 text-xs"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />{" "}
                      {exportProtectionLevel === "sealed" ? "导出加密 PNG 卡" : "导出带标签 PNG 卡"}
                    </button>
                    <button
                      type="button"
                      data-export-workshop-json="true"
                      onClick={() => {
                        const prot: CardExportProtectionOptions =
                          exportProtectionLevel === "sealed"
                            ? {
                                level: "sealed",
                                keepFirstMesPublic,
                                antiLeakGuard,
                                allowPlayerStyleTweak,
                              }
                            : { level: "open" };
                        onExportJson(card.id, cleanWorkshopTag, prot);
                        onNotify(
                          exportProtectionLevel === "sealed"
                            ? `已打上工坊标签并导出 🔒 Lv.1 加密 JSON 卡！`
                            : `已自动打上 #${ATELIER_WORKSHOP_MARKER_TAG} & #${cleanWorkshopTag} 并导出 V3 JSON！`
                        );
                      }}
                      className="atelier-btn py-2 text-xs"
                    >
                      <FileJson className="w-3.5 h-3.5" /> 导出带标签 JSON
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const tagList = buildWorkshopExportTags(card.tags, cleanWorkshopTag).join(", ");
                        await navigator.clipboard?.writeText(
                          `标题：${card.name}\n简介：${card.tagline}\n标签：${tagList}`
                        );
                        onNotify("已复制标题、简介与专属工坊标签到剪贴板！");
                      }}
                      className="flex-1 atelier-btn py-1.5 text-xs"
                    >
                      <Copy className="w-3.5 h-3.5" /> 复制标题/简介/标签
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]" style={{ color: "var(--muted)" }}>
                  <span>仅导出本地文件（不附加额外工坊标签）：</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-export-local-png="true"
                      onClick={() => {
                        const prot: CardExportProtectionOptions =
                          exportProtectionLevel === "sealed"
                            ? {
                                level: "sealed",
                                keepFirstMesPublic,
                                antiLeakGuard,
                                allowPlayerStyleTweak,
                              }
                            : { level: "open" };
                        onExportPng(card.id, undefined, prot);
                      }}
                      className="atelier-btn px-2.5 py-1 text-[11px]"
                    >
                      PNG
                    </button>
                    <button
                      type="button"
                      data-export-local-json="true"
                      onClick={() => {
                        const prot: CardExportProtectionOptions =
                          exportProtectionLevel === "sealed"
                            ? {
                                level: "sealed",
                                keepFirstMesPublic,
                                antiLeakGuard,
                                allowPlayerStyleTweak,
                              }
                            : { level: "open" };
                        onExportJson(card.id, undefined, prot);
                      }}
                      className="atelier-btn px-2.5 py-1 text-[11px]"
                    >
                      JSON
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
