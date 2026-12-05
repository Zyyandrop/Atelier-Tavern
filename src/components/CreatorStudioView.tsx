import { ChatDialog } from "./ChatDialog";
import { useUiLanguage } from "./UiLanguage";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRightLeft,
  BookOpen,
  Layers,
  Check,
  Copy,
  FileJson,
  Feather,
  GitBranch,
  Globe2,
  Image as ImageIcon,
  Loader2,
  Lock,
  Menu,
  MoreHorizontal,
  PanelLeftOpen,
  PenLine,
  Play,
  Plus,
  RotateCcw,
  Share2,
  ShieldCheck,
  Square,
  Trash2,
  Unlock,
  Upload,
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
import { isCloudWorkshopConfigured, publishWorkshopCard, publishWorkshopSeries } from "../engine/platform-http";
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
  onPlayCard: (card: CharacterCard) => void;
  onSetCardSeries: (cardId: string, name: string) => Promise<void>;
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
  .stat-panel { font-size: 13px; }
  .stat-head { display:flex; justify-content:space-between; font-weight:600; opacity:.8; margin-bottom:8px; padding-bottom:6px; border-bottom:1px solid rgba(128,128,160,.25); }
  .stat-grid { display:grid; grid-template-columns:repeat(2,1fr); gap:8px 12px; }
  .stat-grid label { display:block; font-size:12.5px; opacity:.62; }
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
      className="w-10 h-10 rounded-xl flex items-center justify-center t-note font-semibold shrink-0"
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
  onSetCardSeries,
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
  const studioMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      const menu = studioMenu.current;
      if (menu?.open && !menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);
  const [selectedCardId, setSelectedCardId] = useState<string>(cards[0]?.id || "");
  const { t } = useUiLanguage();
  const [subTab, setSubTab] = useState<"base" | "script" | "lorebook">("base");
  const [seriesDialog, setSeriesDialog] = useState<{ cardId: string; name: string } | null>(null);
  const [seriesSaving, setSeriesSaving] = useState(false);
  const seriesNames = [...new Set(cards.flatMap((card) => card.seriesName ? [card.seriesName] : []))]
    .sort((a, b) => a.localeCompare(b));
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishWholeSeries, setPublishWholeSeries] = useState(false);
  const [seriesOrderIds, setSeriesOrderIds] = useState<string[]>([]);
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

  const avatarUrl = useAssetUrl(card?.avatarAssetId);
  const workshopConfigured = isCloudWorkshopConfigured();
  const cleanWorkshopTag = (workshopTag || "atelier-furry").replace(/^#/, "").trim();

  // 同系列的卡（不分大小写），默认按已记下的顺序、再按创建时间；弹窗里可用 ↑↓ 调整。
  const seriesMembers = useMemo(() => {
    const key = card?.seriesName?.trim().toLowerCase();
    if (!key) return [] as CharacterCard[];
    const rank = (member: CharacterCard) => {
      const manual = seriesOrderIds.indexOf(member.id);
      return manual >= 0 ? manual : seriesOrderIds.length + 1;
    };
    return cards
      .filter((member) => member.seriesName?.trim().toLowerCase() === key)
      .sort((a, b) =>
        rank(a) - rank(b) ||
        (a.seriesOrder ?? Number.MAX_SAFE_INTEGER) - (b.seriesOrder ?? Number.MAX_SAFE_INTEGER) ||
        a.createdAt - b.createdAt);
  }, [cards, card?.seriesName, seriesOrderIds]);
  const seriesPublishable = seriesMembers.length >= 2 && seriesMembers.length <= 12 &&
    seriesMembers.every((member) => member.protection?.level !== "sealed");
  const moveSeriesMember = (index: number, delta: number) => {
    const ids = seriesMembers.map((member) => member.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setSeriesOrderIds(ids);
  };

  const adaptiveModels = useMemo(
    () => getAdaptiveModelsForPreset(activeApiPreset),
    [activeApiPreset]
  );

  const handleRunAiPolish = async () => {
    if (!card) return;
    if (!activeApiPreset || (presetNeedsApiKey(activeApiPreset) && !activeApiPreset.apiKey.trim())) {
      setPolishError(
        t("请配置 API 密钥，或使用本地 Ollama 和离线模板。", "Set an API key, or use local Ollama or the offline template.")
      );
      return;
    }
    const ctrl = new AbortController();
    polishAbortRef.current = ctrl;
    setPolishing(true);
    setPolishChars(0);
    setPolishStatus(t("正在准备润色请求…", "Preparing the polish request…"));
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
        t("润色完成" + (brief ? `（${brief}）` : "") + "，可预览后应用。", "Polish complete" + (brief ? `（${brief}）` : "") + ". Preview the changes before applying.")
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
    onNotify(t("已离线生成模板和世界书草稿。", "Created a template and lorebook draft offline."));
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
        ? t("已应用模板并添加 " + (addedLoreCount) + " 条世界书，可撤销。", "Applied the template and added " + (addedLoreCount) + " lorebook entries. You can undo it.")
        : t("已应用润色和模板，可撤销。", "Applied the polish and template. You can undo it.")
    );
  };

  return (
    <div className="flex-1 min-w-0 h-full flex flex-col overflow-y-auto md:overflow-hidden">
      {seriesDialog && (
        <ChatDialog title={t("角色卡系列", "Card series")} onClose={() => { if (!seriesSaving) setSeriesDialog(null); }}>
          <form className="space-y-3" onSubmit={async (event) => {
            event.preventDefault();
            if (seriesSaving) return;
            setSeriesSaving(true);
            try {
              await onSetCardSeries(seriesDialog.cardId, seriesDialog.name);
              setSeriesDialog(null);
            } catch {
              onNotify(t("保存系列失败", "Could not save the series."));
            } finally {
              setSeriesSaving(false);
            }
          }}>
            <label className="block t-note">
              {t("加入已有系列", "Choose an existing series")}
              <select className="atelier-input mt-1 w-full px-3 py-2" value={seriesNames.includes(seriesDialog.name) ? seriesDialog.name : ""}
                onChange={(event) => setSeriesDialog({ ...seriesDialog, name: event.currentTarget.value })}>
                <option value="">{t("选择系列", "Select a series")}</option>
                {seriesNames.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </label>
            <label className="block t-note">
              {t("系列名称", "Series name")}
              <input className="atelier-input mt-1 w-full px-3 py-2" maxLength={60}
                value={seriesDialog.name} onChange={(event) => setSeriesDialog({ ...seriesDialog, name: event.currentTarget.value })}
                placeholder={t("输入新名称可创建系列", "Enter a new name to create a series")} />
            </label>
            <div className="flex items-center justify-between gap-2">
              <button type="button" className="atelier-btn px-3 py-2 t-body" disabled={seriesSaving || !seriesDialog.name}
                onClick={() => setSeriesDialog({ ...seriesDialog, name: "" })}>{t("移出系列", "Remove from series")}</button>
              <button type="submit" className="atelier-btn atelier-btn-primary px-3 py-2 t-body" disabled={seriesSaving}>
                {t("保存", "Save")}
              </button>
            </div>
          </form>
        </ChatDialog>
      )}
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
          <Feather className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} />
          <div>
            <h1 className="t-display">{t("长篇剧本与 Furry 创作站", "Furry Writing Studio")}</h1>
            <p className="t-meta-detail text-[var(--muted)]">
              {t(
                "不限字数 · 已写 " + stats.chars.toLocaleString() + " 字（约 " + stats.tokens.toLocaleString() + " tokens）· 自动保存",
                "No length limit · " + stats.chars.toLocaleString() + " characters (about " + stats.tokens.toLocaleString() + " tokens) · Autosaved",
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              const created = await onCreateCard("character");
              setSelectedCardId(created.id);
              setSubTab("base");
            }}
            className="atelier-btn min-h-10 px-3 t-body"
            title={t("新建角色卡", "Create a character card")}
          >
            <Plus className="size-4" /> {t("新建", "New")}
          </button>
          {card && (
            <button type="button" onClick={() => onPlayCard(card)} className="atelier-btn atelier-btn-primary min-h-10 px-3 t-body">
              <Play className="size-4" /> {t("立即开玩", "Play")}
            </button>
          )}
          <details
            ref={studioMenu}
            className="relative"
            onKeyDown={(event) => {
              if (event.key === "Escape" && event.currentTarget.open) {
                event.stopPropagation();
                event.currentTarget.open = false;
                event.currentTarget.querySelector("summary")?.focus();
              }
            }}
          >
            <summary data-studio-more="true" className="atelier-btn min-h-10 list-none px-3 t-body">
              <MoreHorizontal className="size-4" /> {t("更多", "More")}
            </summary>
            <div
              className="modal-surface absolute right-0 z-30 mt-1 grid w-56 gap-1 border p-1.5"
              onClick={(event) => {
                if ((event.target as Element).closest("button") && studioMenu.current) studioMenu.current.open = false;
              }}
            >
              <button type="button" data-open-fb-migrate-btn="true" onClick={onOpenFbMigrate}
                className="studio-menu-action" title={t("粘贴 FurryBar 原卡，由 AI 或本地模型整理为 AT 角色卡和世界书。", "Paste the original FurryBar card to organize it and its lorebook using AI or a local model.")}>
                <ArrowRightLeft className="size-4" /> {t("FurryBar → AT", "FurryBar → AT")}
              </button>
              <button type="button" className="studio-menu-action" onClick={async () => {
                const created = await onCreateCard("world");
                setSelectedCardId(created.id);
                setSubTab("base");
              }}>
                <Globe2 className="size-4" /> {t("新建世界卡", "New world card")}
              </button>
              {card && (
                <>
                  {!isSealedCard(card) && (
                    <>
                      <button type="button" data-ai-polish-open="true" className="studio-menu-action"
                        aria-expanded={polishOpen} onClick={() => {
                          setPolishModel(activeApiPreset?.model || "anthropic/claude-sonnet-5.5");
                          setPolishOpen(v => !v);
                        }}>
                        <PenLine className="size-4" /> {t("AI 润色与适配", "AI polish and adaptation")}
                      </button>
                      {undoSnapshot && undoSnapshot.id === card.id && (
                        <button type="button" className="studio-menu-action" onClick={() => {
                          onSaveCard({ ...undoSnapshot, updatedAt: Date.now() });
                          setUndoSnapshot(null);
                          onNotify(t("已恢复润色前的设定。", "Restored the card before polishing."));
                        }}>
                          <RotateCcw className="size-4" /> {t("撤销润色", "Undo polish")}
                        </button>
                      )}
                      <button type="button" data-open-publish-btn="true" className="studio-menu-action" onClick={() => {
                        setPublishPrivacyConfirmed(false);
                        setPublishPrivacyChecked(false);
                        setPublishOpen(true);
                      }}>
                        <Share2 className="size-4" /> {t("发布与导出", "Publish & export")}
                      </button>
                    </>
                  )}
                  <button type="button" className="studio-menu-action"
                    title={card.seriesName}
                    onClick={() => setSeriesDialog({ cardId: card.id, name: card.seriesName ?? "" })}>
                    <Layers className="size-4" /> {t("角色卡系列", "Card series")}
                  </button>
                </>
              )}
            </div>
          </details>
        </div>
      </header>

      {/* Body: Left Card Picker + Right Editor */}
      <div className="flex-none min-h-0 flex flex-col md:flex-1 md:flex-row md:overflow-hidden">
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
                    <span className="t-card-title truncate">{c.name}</span>
                    {cSealed && (
                      <Lock
                        className="w-3 h-3 shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                    )}
                  </div>
                  <div className="flex items-center gap-1 mt-0.5 t-meta" style={{ color: "var(--muted)" }}>
                    <span>
                      {cSealed
                        ? t("一级保护卡", "Level 1 protected card")
                        : c.cardKind === "world"
                        ? "大世界卡"
                        : c.species || "角色卡"}
                    </span>
                    {c.seriesName && <span>· {c.seriesName}</span>}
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
                    <h2 className="t-card-title truncate">{card.name}</h2>
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full t-meta-detail font-semibold"
                      style={{
                        background: "var(--accent-soft)",
                        color: "var(--accent)",
                        border: "1px solid var(--accent-border)",
                      }}
                    >
                      <Lock className="w-3 h-3" /> Lv.1 作者保护卡
                    </span>
                  </div>
                  <p className="t-note mt-1" style={{ color: "var(--muted)" }}>
                    {card.tagline || "仅限本地游玩 · 核心设定与世界书已加密"}
                  </p>
                </div>
              </div>

              <div
                className="p-3.5 rounded-xl border t-note space-y-2"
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
                <ul className="list-disc pl-4 space-y-1 t-note">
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
                      className="px-2 py-0.5 rounded-full t-meta"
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
                  className="atelier-btn atelier-btn-primary px-4 py-2 t-body"
                >
                  <Play className="w-3.5 h-3.5 fill-current" /> 立即进入对话游玩
                </button>
              </div>
            </div>
          </div>
        ) : card ? (
          <div className="flex-1 min-w-0 min-h-0 flex flex-col md:overflow-hidden">
            {/* Collapsible AI Polish & FurryBar Ecosystem Format Adapter */}
            {polishOpen && (
              <div
                data-ai-polish-panel="true"
                className="editor-form border-b px-4 sm:px-6 py-3.5 space-y-3 md:min-h-0 md:max-h-[62vh] md:shrink md:overflow-y-auto"
                style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="t-title flex items-center gap-1.5">
                      <PenLine className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                      <span>{t("润色与适配", "Polish and adapt")} · {card.name}</span>
                    </div>
                    <div className="t-note mt-0.5" style={{ color: "var(--muted)" }}>
                      {t("可按内置四段式模板重写，也可只润色文字。", "Rewrite with the four-part template or polish the prose.")}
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
                    className="inline-flex p-0.5 rounded-xl border t-meta-detail"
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
                      {t("四段式重塑", "Four-part rewrite")}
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
                      {t("轻量润色", "Light polish")}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowBlueprintInspector((v) => !v)}
                    className="t-body font-medium hover:underline cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    {showBlueprintInspector
                      ? t("收起参考", "Hide references")
                      : t("查看参考", "Show references")}
                  </button>
                </div>

                {showBlueprintInspector && (
                  <div
                    className="p-3 rounded-xl border space-y-2.5 t-note"
                    style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                  >
                    <div>
                      <div className="font-semibold mb-1" style={{ color: "var(--text)" }}>
                        {t("内置模板", "Built-in template")}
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
                        {t("其他参考（选填）", "Additional reference (optional)")}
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
                        placeholder={t("粘贴你想参考的写法", "Paste a writing sample")}
                        className="atelier-input w-full p-2 t-body"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 t-note">
                  <label className="space-y-1">
                    <span className="t-note font-medium" style={{ color: "var(--text-2)" }}>
                      选择润色与格式适配模型（复用当前 API Key）
                    </span>
                    <select
                      value={polishModel}
                      onChange={(e) => setPolishModel(e.target.value)}
                      className="atelier-input w-full px-2.5 py-1.5 t-body"
                    >
                      {adaptiveModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.shortLabel}（{m.tag} · {m.id}）
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="t-note font-medium" style={{ color: "var(--text-2)" }}>
                      单次输出上限 (Max Tokens)
                    </span>
                    <select
                      value={polishMaxTokens}
                      onChange={(e) => setPolishMaxTokens(Number(e.target.value) || 16384)}
                      className="atelier-input w-full px-2.5 py-1.5 t-body"
                    >
                      <option value={8192}>8,192（标准润色）</option>
                      <option value={16384}>16,384（推荐 · 防截断）</option>
                      <option value={32768}>32,768（超长卡 + 全套世界书）</option>
                    </select>
                  </label>

                  <div className="space-y-1">
                    <span className="t-note font-medium block" style={{ color: "var(--text-2)" }}>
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
                            className="px-2 py-1 rounded-lg border t-body font-medium cursor-pointer"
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

                <div className="flex flex-wrap gap-x-4 gap-y-2 t-body">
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
                    className="atelier-input flex-1 min-w-[200px] px-3 py-1.5 t-body"
                  />
                  {polishing ? (
                    <button
                      type="button"
                      onClick={() => polishAbortRef.current?.abort()}
                      className="atelier-btn px-3 py-1.5 t-body shrink-0"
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
                        className="atelier-btn px-3 py-1.5 t-body shrink-0"
                        style={{ borderColor: "var(--accent-border)", color: "var(--accent)" }}
                        title={t("离线生成四段式模板与世界书草稿。", "Create a four-part template and lorebook draft offline.")}
                      >
                        <BookOpen className="w-3.5 h-3.5" />
 {t("离线套用", "Apply offline")}
                      </button>
                      <button
                        type="button"
                        onClick={handleRunAiPolish}
                        className="atelier-btn atelier-btn-primary px-3.5 py-1.5 t-body shrink-0"
                      >
                        <PenLine className="w-3.5 h-3.5" />
 {t("开始适配", "Start adapting")}
                      </button>
                    </>
                  )}
                </div>

                {polishing && (
                  <div className="flex items-center gap-2 t-note" style={{ color: "var(--accent)" }}>
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>
                      {polishStatus || `正在调用 ${polishModel} 重塑角色卡`}（已生成 {polishChars} 字）…
                    </span>
                  </div>
                )}

                {polishError && (
                  <div
                    className="p-2.5 rounded-xl border t-note"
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
                      <span className="t-note font-semibold" style={{ color: "var(--success)" }}>
                        <Check className="w-3.5 h-3.5 inline mr-1" />
                        就绪：{polishPreview.summaryNote}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPolishPreview(null)}
                          className="atelier-btn px-2.5 py-1 t-body"
                        >
                          放弃
                        </button>
                        <button
                          type="button"
                          data-apply-polish-btn="true"
                          onClick={handleApplyPolish}
                          className="atelier-btn atelier-btn-primary px-3 py-1 t-body"
                        >
                          {t("应用到角色卡", "Apply to card")}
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
                        className="flex flex-wrap items-center gap-2 p-2 rounded-lg border t-body cursor-pointer"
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

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 t-note" style={{ color: "var(--text-2)" }}>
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
              className="px-4 sm:px-6 pt-2.5 border-b flex items-center gap-5 t-body font-medium shrink-0 overflow-x-auto"
              style={{ borderColor: "var(--border)", background: "var(--surface)" }}
            >
              {[
                { id: "base", label: "基础与人设" },
                { id: "script", label: "剧本 · 隐藏块 · 回复格式" },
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

            <div className="flex-1 p-4 sm:p-6 md:overflow-y-auto">
              <div className="editor-form max-w-[820px] mx-auto space-y-5 pb-12">
                {/* 1. BASE TAB */}
                {subTab === "base" && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <label className="space-y-1">
                        <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
                          角色 / 大世界名称
                        </span>
                        <input
                          value={card.name}
                          onChange={(e) =>
                            onSaveCard({ ...card, name: e.target.value, updatedAt: Date.now() })
                          }
                          className="atelier-input w-full px-3 py-2 t-body font-medium"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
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
                          className="atelier-input w-full px-3 py-2 t-body"
                        >
                          <option value="character">普通 Furry 角色卡（作为成员发言）</option>
                          <option value="world">大世界 / 规则引擎卡（作为共享底座与旁白 GM）</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
                          兽人种族（如 狐族 / 犬科 / 猫科 / 龙鳞兽）
                        </span>
                        <input
                          value={card.species || ""}
                          onChange={(e) =>
                            onSaveCard({ ...card, species: e.target.value, updatedAt: Date.now() })
                          }
                          placeholder="例如：银狐兽人 / 灰狼 / 雪豹 / 东方龙"
                          className="atelier-input w-full px-3 py-2 t-body"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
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
                          className="atelier-input w-full px-3 py-2 t-body"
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
                        className="atelier-btn px-3 py-1.5 t-body"
                      >
                        <ImageIcon className="w-3.5 h-3.5" /> {t("更换头像", "Change avatar")}
                      </button>
                      <button
                        type="button"
                        onClick={() => bgInputRef.current?.click()}
                        className="atelier-btn px-3 py-1.5 t-body"
                      >
                        <Upload className="w-3.5 h-3.5" /> {t("设置 9:16 聊天背景", "Set chat background")}
                      </button>
                    </div>

                    <label className="block space-y-1">
                      <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
                        一句话简介 (Tagline)
                      </span>
                      <input
                        value={card.tagline}
                        onChange={(e) =>
                          onSaveCard({ ...card, tagline: e.target.value, updatedAt: Date.now() })
                        }
                        className="atelier-input w-full px-3 py-2 t-body"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
                        详细设定 / 世界观（无字数上限 · 已写 {card.description.length} 字）
                      </span>
                      <textarea
                        rows={7}
                        value={card.description}
                        onChange={(e) =>
                          onSaveCard({ ...card, description: e.target.value, updatedAt: Date.now() })
                        }
                        className="atelier-input w-full p-3 t-body"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
                        当前场景 (Scenario)
                      </span>
                      <textarea
                        rows={4}
                        value={card.scenario}
                        onChange={(e) =>
                          onSaveCard({ ...card, scenario: e.target.value, updatedAt: Date.now() })
                        }
                        className="atelier-input w-full p-3 t-body"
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
                      <div className="t-note font-semibold">
                        {t("隐藏块与 RPG 模板", "Hidden-block and RPG templates")}
                      </div>
                      <p className="t-note" style={{ color: "var(--text-2)" }}>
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
                          className="atelier-btn px-2.5 py-1 t-body"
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
                          className="atelier-btn px-2.5 py-1 t-body"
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
                          className="atelier-btn px-2.5 py-1 t-body"
                        >
                          ＋ 套用四段式回复格式规范
                        </button>
                      </div>
                    </div>

                    <label className="block space-y-1">
                      <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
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
                        className="atelier-input w-full p-3 t-body"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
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
                        className="atelier-input w-full p-3 t-body"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
                        主开场白 (First Message · {card.firstMes.length} 字)
                      </span>
                      <textarea
                        rows={10}
                        value={card.firstMes}
                        onChange={(e) =>
                          onSaveCard({ ...card, firstMes: e.target.value, updatedAt: Date.now() })
                        }
                        className="atelier-input w-full p-3 t-body"
                      />
                    </label>
                  </>
                )}

                {/* 3. STORYLINES & PARTITIONS TAB */}
                {/* 4. CARD-STYLE LOREBOOK MANAGER + BULK IMPORT */}
                {subTab === "lorebook" && (
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="t-note" style={{ color: "var(--text-2)" }}>
                        共 <strong>{cardLorebooks.length}</strong> 条绑定世界书（蓝灯常驻 / 绿灯关键词触发）
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setBulkOpen(true)}
                          className="atelier-btn px-2.5 py-1.5 t-body"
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
                            className="atelier-btn px-2.5 py-1.5 t-body"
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
                          className="atelier-btn atelier-btn-primary px-3 py-1.5 t-body"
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
                                className="bg-transparent t-body font-semibold outline-none flex-1"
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
                              className="atelier-input w-full px-2.5 py-1 t-body"
                            />
                          )}

                          <textarea
                            rows={3}
                            value={lb.content}
                            onChange={(e) =>
                              onSaveLorebook({ ...lb, content: e.target.value, updatedAt: Date.now() })
                            }
                            placeholder="词条释义与详细背景…"
                            className="atelier-input w-full p-2.5 t-body"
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
          className="modal-overlay fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={() => setBulkOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="modal-surface editor-form w-full max-w-[540px] border p-5 space-y-3"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}
          >
            <div className="flex items-center justify-between">
              <div className="t-title flex items-center gap-1.5">
                <BookOpen className="w-4 h-4" style={{ color: "var(--accent)" }} />
                <span>{t("批量导入世界书", "Import lorebook entries")}</span>
              </div>
              <button type="button" onClick={() => setBulkOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="t-note" style={{ color: "var(--muted)" }}>
              支持 3 种写法直接粘贴：① <code className="font-mono">关键词1,关键词2 &gt; 词条释义</code>；② <code className="font-mono">条目1 / ## 标题</code> 分段文本；③ V3 / SillyTavern JSON。
            </p>
            <textarea
              rows={9}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={"示例：\n李饼的药,陶罐 > 太平公主配制的红色药液，用于维持神志清醒。\n鱼形药瓶 > 第一章陈拾送的药瓶，一直带在身上。"}
              className="atelier-input w-full p-3 t-body"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBulkOpen(false)} className="atelier-btn px-3 py-1.5 t-body">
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
                  onNotify(t("已导入 " + (parsed.length) + " 条世界书。", "Imported " + (parsed.length) + " lorebook entries."));
                }}
                className="atelier-btn atelier-btn-primary px-4 py-1.5 t-body"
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
          className="modal-overlay fixed inset-0 z-50 flex items-center justify-center p-4 anim-fade-in"
          onClick={() => { if (!workshopPosting) setPublishOpen(false); }}
        >
          <div
            data-publish-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="modal-surface w-full max-w-[540px] max-h-[88vh] overflow-y-auto border p-5 space-y-3.5 anim-modal-pop"
            style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
          >
            {!publishPrivacyConfirmed ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div
                    className="t-title flex items-center gap-1.5"
                    style={{
                      color: exportProtectionLevel === "sealed" ? "var(--accent)" : "var(--warn)",
                    }}
                  >
                    {exportProtectionLevel === "sealed" ? (
                      <Lock className="w-4 h-4" />
                    ) : (
                      <Share2 className="w-4 h-4" />
                    )}
                    <span>{t("发布保护选项", "Publishing protection")}</span>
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
                    <div className="flex items-center justify-between gap-1 t-note font-semibold">
                      <span className="flex items-center gap-1.5">
                        <Unlock className="w-3.5 h-3.5" style={{ color: "var(--warn)" }} />
                        Lv.0 · 完全公开
                      </span>
                      {exportProtectionLevel === "open" && (
                        <Check className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                      )}
                    </div>
                    <p className="t-note" style={{ color: "var(--text-2)" }}>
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
                    <div className="flex items-center justify-between gap-1 t-note font-semibold">
                      <span className="flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                        Lv.1 · 防看源码保护卡
                      </span>
                      {exportProtectionLevel === "sealed" && (
                        <Check className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                      )}
                    </div>
                    <p className="t-note" style={{ color: "var(--text-2)" }}>
                      {t("使用 AES-256-GCM 加密设定、规则、世界书和正则，导入后只读。", "AES-256-GCM encrypts the settings, rules, lorebook, and regex. Imported cards are read-only.")}
                    </p>
                  </button>
                </div>

                {/* Fine-grained options when Lv.1 Sealed is selected */}
                {exportProtectionLevel === "sealed" && (
                  <div
                    data-sealed-options-box="true"
                    className="p-3 rounded-xl border space-y-2 t-note"
                    style={{ background: "var(--surface-2)", borderColor: "var(--accent-border)" }}
                  >
                    <div className="font-semibold t-note flex items-center gap-1.5" style={{ color: "var(--accent)" }}>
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
                        <span className="block t-meta" style={{ color: "var(--muted)" }}>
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
                        <span className="block t-meta" style={{ color: "var(--muted)" }}>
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
                        <span className="block t-meta" style={{ color: "var(--muted)" }}>
                          玩家始终无法查看或改写你的任何核心设定、世界书与导演规则
                        </span>
                      </span>
                    </label>
                  </div>
                )}

                {exportProtectionLevel === "open" ? (
                  <div
                    data-publish-privacy-warning="true"
                    className="p-3.5 rounded-xl border t-note space-y-2"
                    style={{
                      background: "rgba(217,119,6,0.08)",
                      borderColor: "rgba(217,119,6,0.35)",
                      color: "var(--text)",
                    }}
                  >
                    <div className="font-semibold" style={{ color: "var(--warn)" }}>
                      Lv.0 开源须知：与 FurryBar 闭源托管完全不同，导出前请知悉
                    </div>
                    <ul className="list-disc pl-4 space-y-1.5 t-note" style={{ color: "var(--text-2)" }}>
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
                    className="p-3.5 rounded-xl border t-note space-y-2"
                    style={{
                      background: "var(--accent-soft)",
                      borderColor: "var(--accent-border)",
                      color: "var(--text)",
                    }}
                  >
                    <div className="font-semibold" style={{ color: "var(--accent)" }}>
                      Lv.1 保护边界透明说明（纯本地零服务器架构）
                    </div>
                    <ul className="list-disc pl-4 space-y-1.5 t-note" style={{ color: "var(--text-2)" }}>
                      <li>
                        <strong>{t("保护范围", "Protection")}</strong>：核心设定、导演规则、回复格式、故事线、全部世界书与正则均以 AES-256-GCM 密文封包；他人导入后无法看源码、无法在创作站编辑或 AI 魔改、无法明文导出，上下文预览自动脱敏。
                      </li>
                      <li>
                        <strong>{t("使用限制", "Limits")}</strong>：由于采用玩家自有 API Key 直连模式，发对话时仍需在玩家手机内存瞬时解密，因此无法绝对阻止专业抓包或逆向。请依然勿在卡内写入个人隐私或 API Key。
                      </li>
                      <li>
                        <strong>{t("本机原稿", "Local original")}</strong>：加密只作用于本次导出的分享文件，你本地卡库里的原稿始终保持未加密可编辑。
                      </li>
                    </ul>
                  </div>
                )}

                <label className="flex items-start gap-2 t-body cursor-pointer p-2.5 rounded-xl border" style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}>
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
                    className="atelier-btn px-3.5 py-2 t-body"
                  >
                    返回
                  </button>
                  <button
                    type="button"
                    data-publish-confirm-proceed-btn="true"
                    disabled={!publishPrivacyChecked}
                    onClick={() => setPublishPrivacyConfirmed(true)}
                    className="atelier-btn atelier-btn-primary px-4 py-2 t-body"
                  >
                    <Check className="w-3.5 h-3.5" /> 我已知晓，继续
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <div className="t-title flex items-center gap-1.5">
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
                  className="px-3 py-2 rounded-xl border flex items-center justify-between gap-2 t-note"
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
                        ? t("一级保护卡", "Level 1 protected card")
                        : t("公开卡", "Public card")}
                    </strong>
                  </span>
                  <button
                    type="button"
                    disabled={workshopPosting}
                    onClick={() => setPublishPrivacyConfirmed(false)}
                    className="t-body underline cursor-pointer shrink-0"
                    style={{ color: "var(--accent)" }}
                  >
                    修改保护级别
                  </button>
                </div>

                {workshopConfigured ? (
                  <form
                    className="p-3.5 rounded-xl border t-note space-y-2.5"
                    style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                    onSubmit={async (event) => {
                      event.preventDefault();
                      if (workshopPosting || workshopAvatarUploading) return;
                      setWorkshopPosting(true);
                      try {
                        const exportOne = async (target: CharacterCard) => {
                          const { blob } = await exportCardAsJsonBlob(target.id, {
                            workshopTag: cleanWorkshopTag,
                            workshopRating,
                            includeWorkshopAvatar: Boolean(target.avatarAssetId),
                            protection: exportProtectionLevel === "sealed"
                              ? { level: "sealed", keepFirstMesPublic, antiLeakGuard, allowPlayerStyleTweak }
                              : { level: "open" },
                          });
                          return blob.text();
                        };
                        if (publishWholeSeries && seriesPublishable && card.seriesName) {
                          const jsons: string[] = [];
                          for (const member of seriesMembers) {
                            const text = await exportOne(member);
                            if (new Blob([text]).size > 128_000) {
                              throw new Error(`「${member.name}」超过 128 KB，无法发布；请精简后再发整个系列`);
                            }
                            jsons.push(text);
                          }
                          await publishWorkshopSeries(card.seriesName, jsons);
                          // 记下这次确认的阅读顺序，之后本地系列也按它排。
                          await Promise.all(seriesMembers.map((member, index) => db.cards.update(member.id, { seriesOrder: index })));
                          setPublishOpen(false);
                          onNotify(t(`已把系列「${card.seriesName}」共 ${jsons.length} 张发布到社区工坊`, `Published the series "${card.seriesName}" (${jsons.length} cards).`));
                        } else {
                          await publishWorkshopCard(await exportOne(card));
                          setPublishOpen(false);
                          onNotify(t("已发布到社区工坊，可按卡名搜索", "Published to the workshop. Search for the card by name."));
                        }
                      } catch (error) {
                        onNotify(error instanceof Error ? error.message : "社区工坊投稿失败");
                      } finally {
                        setWorkshopPosting(false);
                      }
                    }}
                  >
                    <div className="block font-semibold">{t("发布到社区工坊", "Publish to Community Workshop")}</div>
                    <p>{t("发布后，其他用户可在社区工坊搜索并导入这张卡。每个工坊身份每 48 小时可发布一张新卡或一个系列（整个系列只占一次名额）。", "Others can find and import the published card. Each workshop account can post one new card or one series every 48 hours.")}</p>
                    {seriesMembers.length > 1 && card.seriesName && (
                      <div className="space-y-2 p-2.5 rounded-lg border" style={{ borderColor: "var(--border)" }}>
                        {seriesPublishable ? (
                          <>
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input type="checkbox" checked={publishWholeSeries} disabled={workshopPosting}
                                onChange={(event) => setPublishWholeSeries(event.currentTarget.checked)} />
                              <span className="font-medium">
                                {t(`发布整个系列「${card.seriesName}」（${seriesMembers.length} 张）`, `Publish the whole series "${card.seriesName}" (${seriesMembers.length} cards)`)}
                              </span>
                            </label>
                            {publishWholeSeries ? (
                              <>
                                <p style={{ color: "var(--text-2)" }}>{t("玩家在工坊里会看到一个系列，一键整套加入或开玩。下面是阅读顺序，可调整：", "Players see one series entry and can add or play all at once. Reading order:")}</p>
                                <ol className="space-y-1">
                                  {seriesMembers.map((member, index) => (
                                    <li key={member.id} className="flex items-center gap-2">
                                      <span className="w-5 text-right">{index + 1}.</span>
                                      <span className="flex-1 truncate">{member.name}</span>
                                      <button type="button" className="atelier-btn px-1.5 py-0.5" disabled={workshopPosting || index === 0}
                                        aria-label={t("上移", "Move up")} onClick={() => moveSeriesMember(index, -1)}>↑</button>
                                      <button type="button" className="atelier-btn px-1.5 py-0.5" disabled={workshopPosting || index === seriesMembers.length - 1}
                                        aria-label={t("下移", "Move down")} onClick={() => moveSeriesMember(index, 1)}>↓</button>
                                    </li>
                                  ))}
                                </ol>
                              </>
                            ) : (
                              <p style={{ color: "var(--text-2)" }}>{t("不勾选则只发布当前这一张。", "Unchecked: only this card is published.")}</p>
                            )}
                          </>
                        ) : (
                          <p style={{ color: "var(--text-2)" }}>
                            {seriesMembers.length > 12
                              ? t("这个系列超过 12 张，暂时只能一张一张发布。", "This series has more than 12 cards, so cards must be published one by one.")
                              : t("系列里有导入的受保护卡，无法整套发布；只能发布这一张。", "This series contains imported protected cards; only this card can be published.")}
                          </p>
                        )}
                      </div>
                    )}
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
                    className="p-3.5 rounded-xl border t-note space-y-1"
                    style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                  >
                    <div className="font-semibold">{t("发布到社区工坊", "Publish to Community Workshop")}</div>
                    <p>此版本尚未连接社区工坊服务，暂时无法在线投稿。可先导出本地角色卡。</p>
                  </div>
                )}

                {/* Tagged local export */}
                <div
                  className="p-3.5 rounded-xl border t-note space-y-2.5"
                  style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                >
                  <div className="font-semibold">导出带标签的角色卡</div>
                  <p className="t-note" style={{ color: "var(--text-2)" }}>
                      自动添加{" "}
                      <span className="font-semibold" style={{ color: "var(--accent)" }}>
                        #{ATELIER_WORKSHOP_MARKER_TAG}
                      </span>
                      、{" "}
                      <span className="font-semibold" style={{ color: "var(--accent)" }}>
                        #{cleanWorkshopTag}
                      </span>{" "}
                      与 Furry 标签，并保存为本地文件。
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
                            ? t("已添加工坊标签并导出加密 PNG。", "Exported an encrypted PNG with workshop tags.")
                            : t("已导出 PNG，附标签 #" + (ATELIER_WORKSHOP_MARKER_TAG) + " 和 #" + (cleanWorkshopTag) + "。", "Exported a PNG with tags #" + (ATELIER_WORKSHOP_MARKER_TAG) + " and #" + (cleanWorkshopTag) + ".")
                        );
                      }}
                      className="atelier-btn atelier-btn-primary py-2 t-body"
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
                            ? t("已添加工坊标签并导出加密 JSON。", "Exported encrypted JSON with workshop tags.")
                            : t("已导出 V3 JSON，附标签 #" + (ATELIER_WORKSHOP_MARKER_TAG) + " 和 #" + (cleanWorkshopTag) + "。", "Exported V3 JSON with tags #" + (ATELIER_WORKSHOP_MARKER_TAG) + " and #" + (cleanWorkshopTag) + ".")
                        );
                      }}
                      className="atelier-btn py-2 t-body"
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
                        onNotify(t("已复制标题、简介和工坊标签。", "Copied the title, summary, and workshop tags."));
                      }}
                      className="flex-1 atelier-btn py-1.5 t-body"
                    >
                      <Copy className="w-3.5 h-3.5" /> 复制标题/简介/标签
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5 t-note" style={{ color: "var(--muted)" }}>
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
                      className="atelier-btn px-2.5 py-1 t-body"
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
                      className="atelier-btn px-2.5 py-1 t-body"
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
