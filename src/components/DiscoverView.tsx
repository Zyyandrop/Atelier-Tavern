import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Ban,
  BookOpen,
  CheckCircle2,
  Compass,
  Download,
  Eye,
  EyeOff,
  Hash,
  Languages,
  Link2,
  Loader2,
  Menu,
  PanelLeftOpen,
  PenTool,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import type {
  ApiPreset,
  CardAiAuditEntry,
  ContentRating,
  DiscoverCardItem,
  DiscoverSearchResponse,
  SmallModelHelperConfig,
} from "../types/models";
import { CONTENT_RATING_OPTIONS } from "../engine/content-rating";
import { translateTextToLiteraryChinese } from "../engine/llm-client";
import { searchDiscoverUnified } from "../engine/platform-http";
import {
  loadAiAuditCache,
  processCardsWithSmallModel,
  tokenizeChineseFurryQuery,
  translateTagToZh,
} from "../engine/small-model-helper";
import {
  computeAnthroTagBoost,
  computeAsianKemonoAffinity,
  craftTierMeetsMin,
  gradeCardCraft,
  hasAnthroPriorityTag,
  isWesternCartoonOrKemonomimi,
  type CraftGradeResult,
  type CraftTier,
} from "../engine/craft-grader";
import {
  ATELIER_WORKSHOP_MARKER_TAG,
  cardMatchesWorkshopTagStrict,
} from "../engine/workshop-tags";

function getCraftBadgeStyle(tier: CraftTier): { background: string; color: string; border: string } {
  switch (tier) {
    case "S":
      return {
        background: "rgba(245, 158, 11, 0.14)",
        color: "#b45309",
        border: "rgba(245, 158, 11, 0.35)",
      };
    case "A":
      return {
        background: "var(--accent-soft)",
        color: "var(--accent)",
        border: "var(--accent-border)",
      };
    case "B":
      return {
        background: "rgba(16, 185, 129, 0.10)",
        color: "var(--success)",
        border: "rgba(16, 185, 129, 0.25)",
      };
    default:
      return {
        background: "var(--surface-2)",
        color: "var(--muted)",
        border: "var(--border)",
      };
  }
}

interface DiscoverViewProps {
  blurCovers: boolean;
  workshopTag: string;
  blockedAuthors: string[];
  activeApiPreset: ApiPreset | null;
  smallModelConfig: SmallModelHelperConfig;
  contentRating: ContentRating;
  onChangeContentRating: (rating: ContentRating) => void;
  leftCollapsed: boolean;
  onExpandLeft: () => void;
  onOpenMobileSidebar: () => void;
  onToggleBlurCovers: () => void;
  onUpdateSmallModelConfig: (patch: Partial<SmallModelHelperConfig>) => void;
  onChangeWorkshopTag: (tag: string) => void;
  onBlockAuthor: (author: string) => void;
  onOpenFilterSettings: () => void;
  onOpenCreatorStudio: () => void;
  onImportFromDiscover: (item: DiscoverCardItem, openImmediately: boolean) => Promise<void>;
  onImportFromUrl: (url: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const GENRES = ["全部", "奇幻", "RPG", "世界观", "悬疑推理", "科幻", "群像", "龙/鳞兽"];
const SPECIES_OPTIONS = ["全部", "犬科", "猫科", "狐族", "龙/鳞兽", "熊科", "兔/鹿/其他"];

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  blurCovers,
  workshopTag,
  blockedAuthors,
  activeApiPreset,
  smallModelConfig,
  contentRating,
  onChangeContentRating,
  leftCollapsed,
  onExpandLeft,
  onOpenMobileSidebar,
  onToggleBlurCovers,
  onUpdateSmallModelConfig,
  onChangeWorkshopTag,
  onBlockAuthor,
  onOpenFilterSettings,
  onOpenCreatorStudio,
  onImportFromDiscover,
  onImportFromUrl,
  onNotify,
}) => {
  const [plazaMode, setPlazaMode] = useState<"plaza" | "workshop">("plaza");
  const [onlyWorkshopPublished, setOnlyWorkshopPublished] = useState(false);
  const [strictWorkshopTag, setStrictWorkshopTag] = useState(true);
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState("全部");
  const [species, setSpecies] = useState("全部");
  const [gender, setGender] = useState("all");
  const [language, setLanguage] = useState("all");
  const [sort, setSort] = useState<"depth" | "popular" | "latest" | "random">("depth");
  const [requireLorebook, setRequireLorebook] = useState(false);
  const [requireFurryOnly, setRequireFurryOnly] = useState(true);
  const [onlyNsfw, setOnlyNsfw] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [tagInput, setTagInput] = useState(workshopTag || "atelier-furry");
  const [page, setPage] = useState(1);
  const [jumpPageInput, setJumpPageInput] = useState("");
  const listScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [page]);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<DiscoverSearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [revealedCovers, setRevealedCovers] = useState<Record<string, boolean>>({});
  const [selectedCard, setSelectedCard] = useState<DiscoverCardItem | null>(null);
  const [detailSummaryZh, setDetailSummaryZh] = useState<Record<string, string>>({});
  const [translatingKey, setTranslatingKey] = useState<string | null>(null);
  const [importingKey, setImportingKey] = useState<string | null>(null);

  const [directUrl, setDirectUrl] = useState("");
  const [pullingUrl, setPullingUrl] = useState(false);

  // Small-model semantic Furry auditor + EN->ZH translation cache state
  const [auditMap, setAuditMap] = useState<Record<string, CardAiAuditEntry>>(() =>
    loadAiAuditCache()
  );
  const [auditingAi, setAuditingAi] = useState(false);
  const [showRejectedFakes, setShowRejectedFakes] = useState(false);
  const [lastTokenized, setLastTokenized] = useState<{
    englishQuery: string;
    excludeTerms: string[];
  }>({ englishQuery: "", excludeTerms: [] });

  const fetchCards = useCallback(
    async (opts?: { refresh?: boolean; targetPage?: number }) => {
      setLoading(true);
      setError(null);
      try {
        const p = opts?.targetPage ?? page;
        const tok = tokenizeChineseFurryQuery(query);
        setLastTokenized({
          englishQuery: tok.englishQuery,
          excludeTerms: tok.excludeTerms,
        });
        const effectiveQ =
          plazaMode === "workshop" ? "" : tok.englishQuery || query.trim();
        const useWorkshopFilter = plazaMode === "workshop" || onlyWorkshopPublished;
        const json = await searchDiscoverUnified({
          q: effectiveQ,
          genre,
          species,
          gender,
          language,
          workshopTag: useWorkshopFilter ? (workshopTag || ATELIER_WORKSHOP_MARKER_TAG) : undefined,
          styleStandard: smallModelConfig.styleStandard || "asian_kemono",
          minCraftTier: useWorkshopFilter ? "all" : smallModelConfig.minCraftTier || "A",
          contentRating,
          onlyNsfw: (contentRating === "18+" || contentRating === "18+_intense") && onlyNsfw,
          sort,
          page: p,
          limit: 24,
          requireLorebook: useWorkshopFilter ? false : requireLorebook,
          requireFurryOnly,
          refresh: opts?.refresh,
        });
        setData(json);
        if (json.currentPage && json.currentPage !== p) {
          setPage(json.currentPage);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [
      plazaMode,
      onlyWorkshopPublished,
      query,
      genre,
      species,
      gender,
      language,
      workshopTag,
      smallModelConfig.styleStandard,
      smallModelConfig.minCraftTier,
      contentRating,
      onlyNsfw,
      sort,
      page,
      requireLorebook,
      requireFurryOnly,
    ]
  );

  // Automatically run Small-Model Translation + Semantic Anti-Fake-Furry Audit on fetched cards
  useEffect(() => {
    const items = data?.items || [];
    if (!items.length) return;
    if (!smallModelConfig.autoTranslateZh && !smallModelConfig.strictAntiFakeFurry) return;

    let cancelled = false;
    setAuditingAi(true);
    processCardsWithSmallModel(items, smallModelConfig, activeApiPreset)
      .then((res) => {
        if (!cancelled) {
          setAuditMap((prev) => ({ ...prev, ...res }));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setAuditingAi(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    data?.items,
    smallModelConfig.mode,
    smallModelConfig.autoTranslateZh,
    smallModelConfig.strictAntiFakeFurry,
    smallModelConfig.styleStandard,
    smallModelConfig.localBaseUrl,
    smallModelConfig.localModel,
    smallModelConfig.openRouterSmallModel,
    activeApiPreset?.apiKey,
  ]);

  useEffect(() => {
    fetchCards();
  }, [
    plazaMode,
    genre,
    species,
    gender,
    language,
    workshopTag,
    smallModelConfig.styleStandard,
    smallModelConfig.minCraftTier,
    contentRating,
    sort,
    requireLorebook,
    requireFurryOnly,
    page,
  ]);

  const handleDirectUrlPull = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directUrl.trim() || pullingUrl) return;
    setPullingUrl(true);
    try {
      await onImportFromUrl(directUrl.trim());
      setDirectUrl("");
    } finally {
      setPullingUrl(false);
    }
  };

  const handleTranslateSummary = async (item: DiscoverCardItem) => {
    const key = `${item.source}:${item.remoteId}`;
    if (!activeApiPreset?.apiKey) {
      onNotify("请先在「设置 → API 节点」中填入 API Key 后再使用 AI 简译。");
      return;
    }
    setTranslatingKey(key);
    try {
      const sourceText = `Title: ${item.name}\nTags: ${item.tags.join(", ")}\nTagline: ${item.tagline}\nDescription:\n${item.description.slice(0, 2200)}\nOpening:\n${item.firstMesPreview.slice(0, 600)}`;
      const zh = await translateTextToLiteraryChinese(activeApiPreset, sourceText, "summary");
      setDetailSummaryZh((prev) => ({ ...prev, [key]: zh }));
    } catch (err: unknown) {
      onNotify(`简译失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTranslatingKey(null);
    }
  };

  const handleImportClick = async (item: DiscoverCardItem, openImmediately: boolean) => {
    const key = `${item.source}:${item.remoteId}:${openImmediately ? "play" : "add"}`;
    setImportingKey(key);
    try {
      await onImportFromDiscover(item, openImmediately);
      if (openImmediately) setSelectedCard(null);
    } finally {
      setImportingKey(null);
    }
  };

  const styleStandard = smallModelConfig.styleStandard || "asian_kemono";
  const minCraftTier = smallModelConfig.minCraftTier || "A";

  const baseItems = (data?.items || []).filter((item) => {
    if (blockedAuthors.includes(item.author.toLowerCase())) return false;
    if (plazaMode === "workshop" && strictWorkshopTag) {
      if (!cardMatchesWorkshopTagStrict(item, workshopTag)) return false;
    } else if (plazaMode === "plaza" && onlyWorkshopPublished) {
      if (!cardMatchesWorkshopTagStrict(item, workshopTag)) return false;
    }
    if (lastTokenized.excludeTerms.length > 0) {
      const hay = `${item.name} ${item.tags.join(" ")} ${item.tagline} ${item.description}`.toLowerCase();
      if (lastTokenized.excludeTerms.some((ex) => ex && hay.includes(ex))) {
        return false;
      }
    }
    return true;
  });

  const aiRejectedItems: Array<{ item: DiscoverCardItem; audit: CardAiAuditEntry }> = [];
  let craftFilteredCount = 0;
  let styleFilteredCount = 0;

  const scoredItems: Array<{ item: DiscoverCardItem; craft: CraftGradeResult; rankScore: number }> = [];

  for (const item of baseItems) {
    const key = `${item.source}:${item.remoteId}`;
    const audit = auditMap[key];
    // 1. Style standard check (instant zero-flicker filter for Western cartoon / Senko / Nala / FNAF)
    if (requireFurryOnly && styleStandard === "asian_kemono" && isWesternCartoonOrKemonomimi(item)) {
      styleFilteredCount++;
      aiRejectedItems.push({
        item,
        audit: audit || {
          nameZh: item.name,
          taglineZh: item.tagline,
          verdict: "non_furry",
          score: 24,
          reasonZh: "画风拦截：美式低龄卡通/日漫兽耳娘向",
          engine: "free_builtin",
          updatedAt: Date.now(),
        },
      });
      continue;
    }
    // 2. Semantic Anti-Fake-Furry check
    if (requireFurryOnly && smallModelConfig.strictAntiFakeFurry) {
      if (audit && (audit.verdict !== "true_furry" || audit.score < 55)) {
        aiRejectedItems.push({ item, audit });
        continue;
      }
    }
    // 3. Craft & Story Depth Grader check
    const craft = gradeCardCraft(item);
    if (plazaMode !== "workshop" && !craftTierMeetsMin(craft.tier, minCraftTier)) {
      craftFilteredCount++;
      continue;
    }
    const affinity =
      styleStandard === "asian_kemono"
        ? computeAsianKemonoAffinity(item)
        : computeAnthroTagBoost(item);
    scoredItems.push({
      item,
      craft,
      rankScore: craft.score + affinity,
    });
  }

  if (sort === "depth") {
    scoredItems.sort((a, b) => b.rankScore - a.rankScore);
  } else if (sort === "popular") {
    scoredItems.sort(
      (a, b) =>
        (b.item.likes || 0) +
        computeAnthroTagBoost(b.item) * 4 -
        ((a.item.likes || 0) + computeAnthroTagBoost(a.item) * 4)
    );
  }

  const visibleItems = scoredItems.map((x) => x.item);
  const craftMap = new Map<string, CraftGradeResult>(
    scoredItems.map((x) => [`${x.item.source}:${x.item.remoteId}`, x.craft])
  );
  const totalPages = Math.max(page, data?.totalPages || (data?.total ? Math.ceil(data.total / 24) : 1));
  const totalCount = data?.total || visibleItems.length;

  return (
    <div className="flex-1 min-w-0 h-full flex flex-col relative overflow-hidden">
      {/* Top Bar */}
      <header className="glass-bar border-b px-4 sm:px-6 py-3 shrink-0 space-y-2.5 z-10">
        <div className="flex flex-wrap items-center justify-between gap-2">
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

            {/* Mode Switch: Global Furry Plaza vs Dedicated-Tag Workshop */}
            <div
              className="inline-flex p-0.5 rounded-xl"
              style={{ background: "var(--surface-2)" }}
            >
              <button
                type="button"
                onClick={() => {
                  setPage(1);
                  setPlazaMode("plaza");
                }}
                className="px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                style={{
                  background: plazaMode === "plaza" ? "var(--surface)" : "transparent",
                  color: plazaMode === "plaza" ? "var(--accent)" : "var(--text-2)",
                  boxShadow: plazaMode === "plaza" ? "var(--shadow-sm)" : "none",
                }}
              >
                <Compass className="w-3.5 h-3.5" /> Furry 净网广场
              </button>
              <button
                type="button"
                onClick={() => {
                  setPage(1);
                  setPlazaMode("workshop");
                }}
                className="px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                style={{
                  background: plazaMode === "workshop" ? "var(--surface)" : "transparent",
                  color: plazaMode === "workshop" ? "var(--accent)" : "var(--text-2)",
                  boxShadow: plazaMode === "workshop" ? "var(--shadow-sm)" : "none",
                }}
              >
                <Hash className="w-3.5 h-3.5" /> 专属标签工坊
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenFilterSettings}
              className="hidden sm:inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full cursor-pointer"
              style={{ background: "rgba(16,185,129,0.12)", color: "var(--success)" }}
            >
              <ShieldCheck className="w-3 h-3" />
              <span>Furry 专属 · ≥{data?.filterConfig.minTokens ?? 400} Tokens</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onUpdateSmallModelConfig({
                  autoTranslateZh: !smallModelConfig.autoTranslateZh,
                })
              }
              data-auto-translate-btn="true"
              className="atelier-btn px-2 py-1.5 text-xs"
              style={{
                background: smallModelConfig.autoTranslateZh
                  ? "var(--accent-soft)"
                  : "var(--surface)",
                borderColor: smallModelConfig.autoTranslateZh
                  ? "var(--accent-border)"
                  : "var(--border-strong)",
                color: smallModelConfig.autoTranslateZh ? "var(--accent)" : "var(--text-2)",
              }}
              title="系统语言为中文时自动翻译英文卡片标题、简介与标签"
            >
              <Languages className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {smallModelConfig.autoTranslateZh ? "自动译中 · 开" : "自动译中 · 关"}
              </span>
            </button>
            <button
              type="button"
              onClick={onToggleBlurCovers}
              className="atelier-btn px-2 py-1.5 text-xs"
              style={{
                background: blurCovers ? "var(--accent-soft)" : "var(--surface)",
                borderColor: blurCovers ? "var(--accent-border)" : "var(--border-strong)",
                color: blurCovers ? "var(--accent)" : "var(--text-2)",
              }}
              title="切换封面高斯模糊"
            >
              {blurCovers ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {blurCovers ? "封面模糊 · 开" : "封面模糊 · 关"}
              </span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => fetchCards({ refresh: true })}
              className="atelier-btn px-2.5 py-1.5 text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">刷新</span>
            </button>
          </div>
        </div>

        {/* Mode-specific Controls */}
        {plazaMode === "workshop" ? (
          <div
            className="p-3 rounded-xl border space-y-2"
            style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = tagInput.replace(/^#/, "").trim();
                if (clean) onChangeWorkshopTag(clean);
              }}
              className="flex items-center gap-1.5 flex-1 min-w-0"
            >
              <span className="text-xs font-medium shrink-0 whitespace-nowrap" style={{ color: "var(--text-2)" }}>
                工坊标签：
              </span>
              <input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                placeholder="例如 atelier-furry"
                className="atelier-input flex-1 min-w-0 px-2.5 py-1 text-xs font-mono"
              />
              <button
                type="submit"
                className="atelier-btn atelier-btn-primary px-2.5 py-1 text-xs shrink-0 whitespace-nowrap"
              >
                切换标签
              </button>
            </form>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer" style={{ color: "var(--text-2)" }}>
                <input
                  type="checkbox"
                  data-strict-workshop-toggle="true"
                  checked={strictWorkshopTag}
                  onChange={(e) => setStrictWorkshopTag(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>
                  严格仅显示本工坊发布卡（含{" "}
                  <code className="font-mono">#{ATELIER_WORKSHOP_MARKER_TAG}</code> 或{" "}
                  <code className="font-mono">#{workshopTag || "atelier-furry"}</code>）
                </span>
              </label>
              <button
                type="button"
                onClick={onOpenCreatorStudio}
                className="atelier-btn px-3 py-1 text-xs shrink-0"
                style={{ color: "var(--accent)", borderColor: "var(--accent-border)" }}
              >
                <PenTool className="w-3.5 h-3.5" /> 去创作站一键打标签发布作品
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {/* Primary Search Row (always visible, compact on mobile) */}
            <div className="flex items-center gap-1.5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setPage(1);
                  fetchCards({ targetPage: 1 });
                }}
                className="flex-1 min-w-0 flex items-center gap-1.5"
              >
                <div className="relative flex-1 min-w-0">
                  <Search
                    className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: "var(--muted)" }}
                  />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜 Furry 关键词（狼/狐/龙/wolf/fox，留空看热门）…"
                    className="atelier-input w-full pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="atelier-btn atelier-btn-primary px-3 py-1.5 text-xs shrink-0"
                >
                  检索
                </button>
              </form>

              <button
                type="button"
                onClick={() => setMobileFiltersOpen((v) => !v)}
                className="sm:hidden atelier-btn px-2.5 py-1.5 text-xs shrink-0"
                style={{
                  background: mobileFiltersOpen ? "var(--accent-soft)" : "var(--surface)",
                  borderColor: mobileFiltersOpen ? "var(--accent-border)" : "var(--border-strong)",
                  color: mobileFiltersOpen ? "var(--accent)" : "var(--text-2)",
                }}
                title="展开/收起种族与筛选条件"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>筛选</span>
              </button>
            </div>

            {/* Always-visible 1-tap Aesthetic Standard, Rating & Craft Depth Bar (single horizontal rail on mobile) */}
            <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap text-[11px] pb-0.5">
              <div
                className="inline-flex p-0.5 rounded-lg border shrink-0"
                style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                title="切换画风偏好：东亚/雄兽深剧优先会屏蔽美式低龄卡通及兽耳娘"
              >
                <button
                  type="button"
                  data-style-pill="asian_kemono"
                  onClick={() => {
                    setPage(1);
                    onUpdateSmallModelConfig({ styleStandard: "asian_kemono" });
                  }}
                  className="px-2 py-0.5 rounded-md font-medium cursor-pointer transition-colors"
                  style={{
                    background: styleStandard === "asian_kemono" ? "var(--surface)" : "transparent",
                    color: styleStandard === "asian_kemono" ? "var(--accent)" : "var(--muted)",
                    boxShadow: styleStandard === "asian_kemono" ? "var(--shadow-sm)" : "none",
                  }}
                >
                  东亚/雄兽深剧
                </button>
                <button
                  type="button"
                  data-style-pill="all_furry"
                  onClick={() => {
                    setPage(1);
                    onUpdateSmallModelConfig({ styleStandard: "all_furry" });
                  }}
                  className="px-2 py-0.5 rounded-md font-medium cursor-pointer transition-colors"
                  style={{
                    background: styleStandard === "all_furry" ? "var(--surface)" : "transparent",
                    color: styleStandard === "all_furry" ? "var(--accent)" : "var(--muted)",
                    boxShadow: styleStandard === "all_furry" ? "var(--shadow-sm)" : "none",
                  }}
                >
                  全纯兽
                </button>
              </div>

              <span className="hidden sm:inline" style={{ color: "var(--border-strong)" }}>|</span>

              {/* 4-Tier Content Rating Selector (12+ / 16+ / 18+ / 18+ 慎选) */}
              <div
                className="inline-flex items-center p-0.5 rounded-lg border shrink-0"
                style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                data-rating-selector="true"
                title="切换工坊与回复生成的内容分级档位"
              >
                {CONTENT_RATING_OPTIONS.map((opt) => {
                  const active = contentRating === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-rating-pill={opt.id}
                      onClick={() => {
                        setPage(1);
                        onChangeContentRating(opt.id);
                      }}
                      title={opt.desc}
                      className="px-2 py-0.5 rounded-md font-medium cursor-pointer transition-colors shrink-0"
                      style={{
                        background: active
                          ? opt.caution
                            ? "rgba(225,29,72,0.14)"
                            : "var(--surface)"
                          : "transparent",
                        color: active
                          ? opt.caution
                            ? "var(--danger)"
                            : "var(--accent)"
                          : "var(--muted)",
                        boxShadow: active ? "var(--shadow-sm)" : "none",
                      }}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>

              {(contentRating === "18+" || contentRating === "18+_intense") && (
                <button
                  type="button"
                  data-only-nsfw-pill="true"
                  onClick={() => {
                    setPage(1);
                    setOnlyNsfw((v) => !v);
                  }}
                  className="px-2 py-0.5 rounded-full border font-semibold cursor-pointer transition-colors shrink-0 anim-press"
                  style={{
                    background: onlyNsfw ? "rgba(225,29,72,0.14)" : "var(--surface)",
                    borderColor: onlyNsfw ? "rgba(225,29,72,0.42)" : "var(--border-strong)",
                    color: onlyNsfw ? "var(--danger)" : "var(--text-2)",
                  }}
                  title="仅展示带 18+ / 亲密成人标记的兽人角色卡（隐藏清水卡）"
                >
                  🔥 仅看 18+
                </button>
              )}

              <span className="hidden sm:inline" style={{ color: "var(--border-strong)" }}>|</span>

              {/* Quick external links to upstream card sites (Chub.ai & WyvernChat) */}
              <div className="inline-flex items-center gap-1 shrink-0" data-upstream-links="true">
                <a
                  href="https://chub.ai/search"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full border font-medium transition-colors shrink-0 hover:border-[var(--accent)]"
                  style={{
                    background: "var(--surface)",
                    borderColor: "var(--border-strong)",
                    color: "var(--text-2)",
                  }}
                  title="打开 Chub.ai 原站逛卡/登录取 Key（复制单卡链接可贴到下方直拉）"
                >
                  <span>Chub.ai</span>
                  <ArrowUpRight className="w-3 h-3 opacity-75" />
                </a>
                <a
                  href="https://app.wyvern.chat/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full border font-medium transition-colors shrink-0 hover:border-[var(--accent)]"
                  style={{
                    background: "var(--surface)",
                    borderColor: "var(--border-strong)",
                    color: "var(--text-2)",
                  }}
                  title="打开 WyvernChat 原站逛卡（复制单卡链接可贴到下方直拉）"
                >
                  <span>WyvernChat</span>
                  <ArrowUpRight className="w-3 h-3 opacity-75" />
                </a>
              </div>

              <span className="hidden sm:inline" style={{ color: "var(--border-strong)" }}>|</span>

              <div className="inline-flex items-center gap-1 shrink-0" data-craft-filter="true">
                {(
                  [
                    { id: "S", label: "S 级 · ≥8千字" },
                    { id: "A", label: "A 级+ · 深剧" },
                    { id: "B", label: "B 级+" },
                    { id: "all", label: "全部体量" },
                  ] as const
                ).map((opt) => {
                  const active = minCraftTier === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-craft-tier={opt.id}
                      onClick={() => {
                        setPage(1);
                        onUpdateSmallModelConfig({ minCraftTier: opt.id });
                      }}
                      className="px-2 py-0.5 rounded-full border font-medium cursor-pointer transition-colors shrink-0"
                      style={{
                        background: active ? "var(--accent)" : "var(--surface)",
                        borderColor: active ? "transparent" : "var(--border-strong)",
                        color: active ? "#ffffff" : "var(--text-2)",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  data-only-workshop-pill="true"
                  onClick={() => {
                    setOnlyWorkshopPublished((v) => !v);
                    setPage(1);
                  }}
                  title={`开启后仅展示带 #${ATELIER_WORKSHOP_MARKER_TAG} 或 #${workshopTag || "atelier-furry"} 特殊标签的本工坊发布卡`}
                  className="px-2 py-0.5 rounded-full border font-medium cursor-pointer transition-colors shrink-0"
                  style={{
                    background: onlyWorkshopPublished ? "var(--accent)" : "var(--surface)",
                    borderColor: onlyWorkshopPublished ? "transparent" : "var(--accent-border)",
                    color: onlyWorkshopPublished ? "#ffffff" : "var(--accent)",
                  }}
                >
                  仅工坊卡
                </button>
              </div>
            </div>

            {/* Secondary Filters: always visible on sm+, collapsible on phone so cards get full height */}
            <div
              className={`${
                mobileFiltersOpen ? "flex" : "hidden sm:flex"
              } flex-wrap items-center gap-2`}
            >
            {/* FurryBar-inspired Multi-dimensional Filters */}
            <select
              value={species}
              onChange={(e) => {
                setPage(1);
                setSpecies(e.target.value);
              }}
              className="atelier-input px-2 py-1.5 text-xs"
              title="按兽人种族筛选"
            >
              {SPECIES_OPTIONS.map((sp) => (
                <option key={sp} value={sp}>
                  种族：{sp}
                </option>
              ))}
            </select>

            <select
              value={gender}
              onChange={(e) => {
                setPage(1);
                setGender(e.target.value);
              }}
              className="atelier-input px-2 py-1.5 text-xs"
            >
              <option value="all">性别：不限</option>
              <option value="male">性别：男</option>
              <option value="female">性别：女</option>
            </select>

            <select
              value={language}
              onChange={(e) => {
                setPage(1);
                setLanguage(e.target.value);
              }}
              className="atelier-input px-2 py-1.5 text-xs"
            >
              <option value="all">语言：全部</option>
              <option value="zh">语言：中文</option>
              <option value="en">语言：英文（自动英卡中出）</option>
            </select>

            <select
              value={sort}
              onChange={(e) => {
                setPage(1);
                setSort(e.target.value as "depth" | "popular" | "latest" | "random");
              }}
              className="atelier-input px-2 py-1.5 text-xs"
            >
              <option value="popular">排序：热门排行</option>
              <option value="depth">排序：剧情深度</option>
              <option value="latest">排序：最新发布</option>
              <option value="random">排序：随机探索</option>
            </select>

            <label
              className="inline-flex items-center gap-1.5 text-xs px-2 py-1.5 rounded-lg border cursor-pointer select-none"
              style={{
                background: requireFurryOnly ? "var(--accent-soft)" : "var(--surface)",
                borderColor: requireFurryOnly ? "var(--accent-border)" : "var(--border-strong)",
                color: requireFurryOnly ? "var(--accent)" : "var(--text-2)",
              }}
            >
              <input
                type="checkbox"
                checked={requireFurryOnly}
                onChange={(e) => {
                  setPage(1);
                  setRequireFurryOnly(e.target.checked);
                }}
                className="accent-[var(--accent)]"
              />
              <span>仅 Furry</span>
            </label>

            <label
              className="inline-flex items-center gap-1.5 text-xs px-2 py-1.5 rounded-lg border cursor-pointer select-none"
              style={{
                background: requireLorebook ? "var(--accent-soft)" : "var(--surface)",
                borderColor: requireLorebook ? "var(--accent-border)" : "var(--border-strong)",
                color: requireLorebook ? "var(--accent)" : "var(--text-2)",
              }}
            >
              <input
                type="checkbox"
                checked={requireLorebook}
                onChange={(e) => {
                  setPage(1);
                  setRequireLorebook(e.target.checked);
                }}
                className="accent-[var(--accent)]"
              />
              <span>带世界书</span>
            </label>

            {/* Compact Direct URL Pull */}
            <form onSubmit={handleDirectUrlPull} className="flex items-center gap-1 min-w-[180px]">
              <div className="relative flex-1">
                <Link2
                  className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: "var(--muted)" }}
                />
                <input
                  value={directUrl}
                  onChange={(e) => setDirectUrl(e.target.value)}
                  placeholder="粘贴链接直拉…"
                  className="atelier-input w-full pl-8 pr-2 py-1.5 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={pullingUrl || !directUrl.trim()}
                className="atelier-btn px-2.5 py-1.5 text-xs shrink-0"
              >
                {pullingUrl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "直拉"}
              </button>
            </form>
            </div>
          </div>
        )}

        {/* Genre Chips + Source Health (collapsible on mobile) */}
        <div
          className={`${
            mobileFiltersOpen ? "flex" : "hidden sm:flex"
          } flex-wrap items-center justify-between gap-2`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {GENRES.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => {
                  setPage(1);
                  setGenre(g);
                }}
                className="px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer transition-colors border"
                style={{
                  background: genre === g ? "var(--accent)" : "var(--surface)",
                  borderColor: genre === g ? "transparent" : "var(--border-strong)",
                  color: genre === g ? "#ffffff" : "var(--text-2)",
                }}
              >
                {g}
              </button>
            ))}
          </div>

          {data && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {data.sources.map((src) => (
                <span
                  key={src.source}
                  title={src.error || `${src.label}: ${src.count} 条原始结果`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border"
                  style={{
                    background: "var(--surface)",
                    borderColor: "var(--border)",
                    color: src.ok ? "var(--text-2)" : "var(--muted)",
                  }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ background: src.ok ? "var(--success)" : "var(--warn)" }}
                  />
                  <span>{src.label}</span>
                  {src.ok ? (
                    <span className="opacity-70">{src.cached ? "缓存" : `${src.count}`}</span>
                  ) : (
                    <span className="opacity-70">已降级</span>
                  )}
                </span>
              ))}
              {data.filteredOutCount > 0 && (
                <span style={{ color: "var(--muted)" }}>
                  · 已拦截 {data.filteredOutCount} 张非 Furry/低质/擦边卡
                </span>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Main Text-First Feed */}
      <div
        ref={listScrollRef}
        className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 pb-20 lg:pb-6"
      >
        <div className="max-w-[980px] mx-auto space-y-3">
          {error && (
            <div
              className="p-4 rounded-2xl border flex items-center gap-2.5 text-xs"
              style={{
                background: "rgba(225,29,72,0.08)",
                borderColor: "rgba(225,29,72,0.24)",
                color: "var(--danger)",
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {auditingAi && (
            <div
              className="px-3 py-2 rounded-xl border text-[11px] flex items-center gap-2"
              style={{ background: "var(--surface)", borderColor: "var(--border)", color: "var(--muted)" }}
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" style={{ color: "var(--accent)" }} />
              <span>
                轻量小模型正在后台执行「中文自动翻译 + 防套皮语义鉴兽」…
              </span>
            </div>
          )}

          {lastTokenized.englishQuery && /[\u4e00-\u9fff]/.test(query) && (
            <div
              className="px-3 py-1.5 rounded-xl border text-[11px] flex flex-wrap items-center gap-2"
              style={{ background: "var(--surface)", borderColor: "var(--border)", color: "var(--muted)" }}
            >
              <span>
                中文分词扩搜 → <code className="font-mono" style={{ color: "var(--accent)" }}>{lastTokenized.englishQuery}</code>
              </span>
              {lastTokenized.excludeTerms.length > 0 && (
                <span>
                  · 已排除：<code className="font-mono">{lastTokenized.excludeTerms.join(", ")}</code>
                </span>
              )}
            </div>
          )}

          {(aiRejectedItems.length > 0 || craftFilteredCount > 0) && (
            <div
              className="px-3 py-2 rounded-xl border text-[11px] space-y-2"
              style={{ background: "var(--surface)", borderColor: "var(--border)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span style={{ color: "var(--muted)" }}>
                  <ShieldCheck className="w-3.5 h-3.5 inline mr-1" style={{ color: "var(--success)" }} />
                  {aiRejectedItems.length > 0 && (
                    <>
                      已屏蔽{" "}
                      <strong style={{ color: "var(--text)" }}>{aiRejectedItems.length}</strong>{" "}
                      张套皮/美式卡通卡
                      {craftFilteredCount > 0 ? " · " : ""}
                    </>
                  )}
                  {craftFilteredCount > 0 && (
                    <>
                      精致度分级器已滤除{" "}
                      <strong style={{ color: "var(--text)" }}>{craftFilteredCount}</strong>{" "}
                      张轻量无剧情小卡
                    </>
                  )}
                </span>
                {aiRejectedItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowRejectedFakes((v) => !v)}
                    className="cursor-pointer hover:underline"
                    style={{ color: "var(--accent)" }}
                  >
                    {showRejectedFakes ? "收起名单" : "查看拦截理由"}
                  </button>
                )}
              </div>
              {showRejectedFakes && aiRejectedItems.length > 0 && (
                <div className="space-y-1 pt-1 border-t" style={{ borderColor: "var(--border)" }}>
                  {aiRejectedItems.map(({ item, audit }) => (
                    <div
                      key={`${item.source}:${item.remoteId}`}
                      className="flex items-center justify-between gap-2 text-[10.5px]"
                    >
                      <span className="truncate font-medium">
                        {smallModelConfig.autoTranslateZh ? audit.nameZh : item.name}
                      </span>
                      <span className="shrink-0" style={{ color: "var(--danger)" }}>
                        {audit.reasonZh}（{audit.score}分）
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {loading && !data ? (
            <div className="space-y-3">
              <div className="py-2 flex items-center justify-center gap-2 text-xs" style={{ color: "var(--muted)" }}>
                <Loader2 className="w-4 h-4 animate-spin" style={{ color: "var(--accent)" }} />
                <span>正在聚合多站卡源并执行 Furry 净网过滤…</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-2xl border flex gap-3.5"
                    style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                  >
                    <div className="w-16 h-20 rounded-xl anim-shimmer shrink-0" />
                    <div className="flex-1 space-y-2 py-0.5">
                      <div className="h-4 w-2/3 rounded-full anim-shimmer" />
                      <div className="h-3 w-1/3 rounded-full anim-shimmer" />
                      <div className="h-3 w-full rounded-full anim-shimmer" />
                      <div className="flex gap-1.5 pt-1">
                        <div className="h-4 w-16 rounded-full anim-shimmer" />
                        <div className="h-4 w-14 rounded-full anim-shimmer" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : visibleItems.length === 0 ? (
            <div
              className="py-14 px-6 text-center rounded-2xl border space-y-2.5"
              style={{ background: "var(--surface)", borderColor: "var(--border)" }}
            >
              <div className="text-sm font-medium">
                {plazaMode === "workshop"
                  ? `专属标签 #${workshopTag || "atelier-furry"} 下暂未发现已发布卡片`
                  : craftFilteredCount > 0 || styleFilteredCount > 0
                  ? `本页卡片均未达到「${minCraftTier === "all" ? "全部" : `${minCraftTier} 级+`}」精致度或画风标准（已滤除 ${craftFilteredCount + styleFilteredCount} 张）`
                  : "当前筛选条件下暂无通过 Furry 净网审核的卡片"}
              </div>
              <p className="text-xs max-w-md mx-auto" style={{ color: "var(--muted)" }}>
                {plazaMode === "workshop"
                  ? "去「创作站」点「发布到工坊」导出带专属标签的原创 Furry 卡并上传至 WyvernChat，即可零服务器自动入驻本工坊！"
                  : "你可以一键放宽精致度等级，或翻到下一页继续探索长篇深剧情卡。"}
              </p>
              {plazaMode === "workshop" ? (
                <button
                  type="button"
                  onClick={onOpenCreatorStudio}
                  className="atelier-btn atelier-btn-primary px-4 py-2 text-xs mt-1"
                >
                  <PenTool className="w-3.5 h-3.5" /> 成为首位工坊创作者
                </button>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {minCraftTier !== "all" && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSmallModelConfig({
                          minCraftTier: minCraftTier === "S" ? "A" : minCraftTier === "A" ? "B" : "all",
                        })
                      }
                      className="atelier-btn atelier-btn-primary px-3.5 py-1.5 text-xs"
                    >
                      放宽至 {minCraftTier === "S" ? "A 级+" : minCraftTier === "A" ? "B 级+" : "全部体量"}
                    </button>
                  )}
                  {page < totalPages && (
                    <button
                      type="button"
                      onClick={() => setPage((p) => p + 1)}
                      className="atelier-btn px-3.5 py-1.5 text-xs"
                    >
                      看下一页（第 {page + 1} / {totalPages} 页）
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {visibleItems.map((item, cardIdx) => {
                const key = `${item.source}:${item.remoteId}`;
                const isBlurred = blurCovers && !revealedCovers[key];
                const audit = auditMap[key];
                const craft = craftMap.get(key) || gradeCardCraft(item);
                const badgeStyle = getCraftBadgeStyle(craft.tier);
                const displayTitle =
                  smallModelConfig.autoTranslateZh && audit?.nameZh
                    ? audit.nameZh
                    : item.name;
                const displayTagline =
                  smallModelConfig.autoTranslateZh && audit?.taglineZh
                    ? audit.taglineZh
                    : item.tagline || item.description;
                const showOrigSub =
                  smallModelConfig.autoTranslateZh &&
                  audit?.nameZh &&
                  audit.nameZh !== item.name;
                return (
                  <article
                    key={key}
                    onClick={() => setSelectedCard(item)}
                    className="group p-4 rounded-2xl border cursor-pointer flex gap-3.5 anim-card-enter"
                    style={{
                      background: "var(--surface)",
                      borderColor:
                        selectedCard?.remoteId === item.remoteId
                          ? "var(--accent-border)"
                          : "var(--border)",
                      animationDelay: `${Math.min(cardIdx * 24, 240)}ms`,
                    }}
                  >
                    <div
                      onClick={(e) => {
                        if (isBlurred) {
                          e.stopPropagation();
                          setRevealedCovers((prev) => ({ ...prev, [key]: true }));
                        }
                      }}
                      className="w-16 h-20 rounded-xl overflow-hidden shrink-0 border relative"
                      style={{
                        background: "var(--surface-2)",
                        borderColor: "var(--border)",
                      }}
                      title={isBlurred ? "点击单张封面临时取消模糊" : displayTitle}
                    >
                      {item.coverUrl ? (
                        <img
                          src={item.coverUrl}
                          alt={displayTitle}
                          loading="lazy"
                          className={`w-full h-full object-cover transition-all duration-300 ${
                            isBlurred ? "blur-md scale-110 opacity-75" : ""
                          }`}
                        />
                      ) : (
                        <div
                          className="w-full h-full flex items-center justify-center text-sm font-semibold"
                          style={{ color: "var(--muted)" }}
                        >
                          {displayTitle.slice(0, 1)}
                        </div>
                      )}
                      {isBlurred && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/15">
                          <EyeOff className="w-3.5 h-3.5 text-white drop-shadow" />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="text-sm font-semibold leading-snug line-clamp-1">
                            {displayTitle}
                          </h2>
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded-md uppercase shrink-0 font-medium"
                            style={{ background: "var(--surface-2)", color: "var(--muted)" }}
                          >
                            {item.source}
                          </span>
                        </div>
                        <div className="text-[11px] mt-0.5 truncate" style={{ color: "var(--muted)" }}>
                          {showOrigSub ? `${item.name} · ` : ""}by {item.author}
                        </div>
                        <p
                          className="text-xs mt-1.5 line-clamp-2 leading-relaxed"
                          style={{ color: "var(--text-2)" }}
                        >
                          {displayTagline}
                        </p>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {item.safetyReport?.nsfwFlag && (
                          <span
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded-full border"
                            style={{
                              background: "rgba(225,29,72,0.12)",
                              color: "var(--danger)",
                              borderColor: "rgba(225,29,72,0.3)",
                            }}
                          >
                            18+
                          </span>
                        )}
                        <span
                          data-craft-badge={craft.tier}
                          className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full border tabular-nums"
                          style={{
                            background: badgeStyle.background,
                            color: badgeStyle.color,
                            borderColor: badgeStyle.border,
                          }}
                          title={`精致度 ${craft.score} 分：${craft.reasons.join(" · ")}`}
                        >
                          {craft.tierLabel} · {craft.charLabel}
                        </span>
                        <span
                          className="text-[10px] font-medium px-1.5 py-0.5 rounded-full tabular-nums"
                          style={{ background: "var(--surface-2)", color: "var(--text-2)" }}
                        >
                          {item.tokenCount} tok
                        </span>
                        {hasAnthroPriorityTag(item) && (
                          <span
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
                            style={{
                              background: "rgba(99,102,241,0.12)",
                              color: "var(--accent)",
                            }}
                            title="含 Anthro / Kemono / 兽人 核心标签，已自动加权优先推荐"
                          >
                            Anthro 优先
                          </span>
                        )}
                        {audit && audit.verdict === "true_furry" && (
                          <span
                            className="text-[10px] font-medium px-1.5 py-0.5 rounded-full"
                            style={{
                              background: "rgba(16,185,129,0.12)",
                              color: "var(--success)",
                            }}
                            title={audit.reasonZh}
                          >
                            纯兽 {audit.score}%
                          </span>
                        )}
                        {item.hasLorebook && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[10.5px] font-medium px-2 py-0.5 rounded-full"
                            style={{
                              background: "rgba(16,185,129,0.12)",
                              color: "var(--success)",
                            }}
                          >
                            <BookOpen className="w-2.5 h-2.5" /> 世界书{" "}
                            {item.lorebookCount > 0 ? `(${item.lorebookCount})` : ""}
                          </span>
                        )}
                        {item.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="text-[10px] px-1.5 py-0.5 rounded-md truncate max-w-[90px]"
                            style={{ background: "var(--surface-2)", color: "var(--muted)" }}
                          >
                            #{translateTagToZh(tag, smallModelConfig.autoTranslateZh)}
                          </span>
                        ))}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {(visibleItems.length > 0 || page > 1) && (
            <div
              className="pt-3 flex flex-wrap items-center justify-center gap-2.5"
              data-pagination-bar="true"
            >
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="atelier-btn px-3 py-1.5 text-xs"
              >
                上一页
              </button>
              <span
                className="text-xs tabular-nums font-medium"
                style={{ color: "var(--text-2)" }}
                data-page-indicator="true"
              >
                第 {page} / {totalPages} 页
                <span className="ml-1 text-[11px]" style={{ color: "var(--muted)" }}>
                  （共 {totalCount} 张达标卡）
                </span>
              </span>
              <button
                type="button"
                disabled={loading || page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="atelier-btn px-3 py-1.5 text-xs"
              >
                下一页
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const target = Math.max(1, Math.min(totalPages, Number(jumpPageInput) || 1));
                  setPage(target);
                  setJumpPageInput("");
                }}
                className="inline-flex items-center gap-1"
              >
                <input
                  type="number"
                  min={1}
                  max={totalPages}
                  value={jumpPageInput}
                  onChange={(e) => setJumpPageInput(e.target.value)}
                  placeholder="页码"
                  className="atelier-input w-14 px-2 py-1 text-xs text-center tabular-nums"
                />
                <button
                  type="submit"
                  disabled={loading || !jumpPageInput.trim()}
                  className="atelier-btn px-2 py-1 text-xs"
                >
                  跳转
                </button>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Native Slide-Over Detail Drawer */}
      {selectedCard && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/25 backdrop-blur-[2px] anim-fade-in"
          onClick={() => setSelectedCard(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] h-full flex flex-col border-l shadow-2xl anim-drawer-right"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}
          >
            <div
              className="px-5 py-4 border-b flex items-center justify-between gap-2 shrink-0"
              style={{ borderColor: "var(--border)" }}
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{selectedCard.name}</div>
                <div className="text-[11px] flex items-center gap-2" style={{ color: "var(--muted)" }}>
                  <span>
                    来源：{selectedCard.source} · 作者：{selectedCard.author}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onBlockAuthor(selectedCard.author);
                      setSelectedCard(null);
                    }}
                    className="inline-flex items-center gap-0.5 hover:underline cursor-pointer"
                    style={{ color: "var(--danger)" }}
                    title="将该作者加入本地屏蔽列表"
                  >
                    <Ban className="w-3 h-3" /> 屏蔽作者
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCard(null)}
                className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer"
                style={{ color: "var(--text-2)" }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div
                className="p-3.5 rounded-2xl border space-y-2"
                style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
              >
                <div className="text-xs font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" style={{ color: "var(--success)" }} />
                  <span>净网与质量体检通过</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center pt-1">
                  <div className="p-2 rounded-xl" style={{ background: "var(--surface)" }}>
                    <div className="text-sm font-bold tabular-nums" style={{ color: "var(--accent)" }}>
                      {selectedCard.tokenCount}
                    </div>
                    <div className="text-[10.5px]" style={{ color: "var(--muted)" }}>
                      总 Tokens
                    </div>
                  </div>
                  <div className="p-2 rounded-xl" style={{ background: "var(--surface)" }}>
                    <div className="text-sm font-bold tabular-nums" style={{ color: "var(--success)" }}>
                      {selectedCard.hasLorebook ? selectedCard.lorebookCount || "有" : "无"}
                    </div>
                    <div className="text-[10.5px]" style={{ color: "var(--muted)" }}>
                      世界书条目
                    </div>
                  </div>
                  <div className="p-2 rounded-xl" style={{ background: "var(--surface)" }}>
                    <div className="text-sm font-bold tabular-nums">
                      {selectedCard.firstMesLength}
                    </div>
                    <div className="text-[10.5px]" style={{ color: "var(--muted)" }}>
                      开场白字数
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] pt-1" style={{ color: "var(--text-2)" }}>
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" style={{ color: "var(--success)" }} />
                    非 NSFW / NSFL
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" style={{ color: "var(--success)" }} />
                    未命中中英文屏蔽词库
                  </span>
                  {requireFurryOnly && (
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" style={{ color: "var(--success)" }} />
                      Furry / 兽人主题（非人类）
                    </span>
                  )}
                  {selectedCard.isEnglishLikely && (
                    <span className="inline-flex items-center gap-1" style={{ color: "var(--accent)" }}>
                      <Sparkles className="w-3.5 h-3.5" />
                      开玩将自动开启「英卡中出」
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">中文简介导览</span>
                  <button
                    type="button"
                    disabled={
                      translatingKey === `${selectedCard.source}:${selectedCard.remoteId}`
                    }
                    onClick={() => handleTranslateSummary(selectedCard)}
                    className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg cursor-pointer"
                    style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                  >
                    {translatingKey === `${selectedCard.source}:${selectedCard.remoteId}` ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Languages className="w-3 h-3" />
                    )}
                    <span>AI 简译中文简介</span>
                  </button>
                </div>
                {detailSummaryZh[`${selectedCard.source}:${selectedCard.remoteId}`] && (
                  <div
                    className="p-3 rounded-xl border text-xs leading-relaxed"
                    style={{
                      background: "var(--accent-soft)",
                      borderColor: "var(--accent-border)",
                    }}
                  >
                    {detailSummaryZh[`${selectedCard.source}:${selectedCard.remoteId}`]}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold">完整简介</div>
                <div
                  className="p-3 rounded-xl border text-xs leading-relaxed whitespace-pre-wrap max-h-56 overflow-y-auto"
                  style={{
                    background: "var(--surface-2)",
                    borderColor: "var(--border)",
                    color: "var(--text-2)",
                  }}
                >
                  {selectedCard.description || selectedCard.tagline || "无详细描述"}
                </div>
              </div>

              {selectedCard.firstMesPreview && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold">开场白节选</div>
                  <div
                    className="p-3 rounded-xl border text-xs leading-relaxed whitespace-pre-wrap max-h-48 overflow-y-auto"
                    style={{
                      background: "var(--surface-2)",
                      borderColor: "var(--border)",
                      color: "var(--text-2)",
                    }}
                  >
                    {selectedCard.firstMesPreview}
                  </div>
                </div>
              )}

              {selectedCard.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedCard.tags.map((t) => (
                    <span
                      key={t}
                      className="text-[11px] px-2 py-0.5 rounded-md"
                      style={{ background: "var(--surface-2)", color: "var(--text-2)" }}
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div
              className="p-4 border-t flex items-center gap-2.5 shrink-0"
              style={{ borderColor: "var(--border)" }}
            >
              <button
                type="button"
                disabled={Boolean(importingKey)}
                onClick={() => handleImportClick(selectedCard, false)}
                className="flex-1 atelier-btn py-2.5 text-xs"
              >
                {importingKey === `${selectedCard.source}:${selectedCard.remoteId}:add` ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>加入卡库</span>
              </button>
              <button
                type="button"
                disabled={Boolean(importingKey)}
                onClick={() => handleImportClick(selectedCard, true)}
                className="flex-1 atelier-btn atelier-btn-primary py-2.5 text-xs"
              >
                {importingKey === `${selectedCard.source}:${selectedCard.remoteId}:play` ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                <span>直接开玩</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
