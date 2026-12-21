import { matchModelPrice } from "../engine/billing";
import React, { useState } from "react";
import {
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  X,
  Zap,
} from "lucide-react";
import type { ApiPreset, ContentRating, HiddenBlockMode, IntimacyPacing, ModelPriceEntry, SmartRoutingBudget, SmartRoutingJudge } from "../types/models";
import {
  detectProviderTemplate,
  getAdaptiveModelsForPreset,
  presetNeedsApiKey,
  presetSupportsGeminiFlex,
  type ProviderModelItem,
} from "../engine/provider-catalog";
import { fetchOpenRouterModels, fetchProviderModels } from "../engine/platform-http";
import { getTrailingActionChoiceSlots } from "../engine/memory-utils";
import { INTIMACY_PACING_OPTIONS } from "../engine/content-rating";
import { useUiLanguage } from "./UiLanguage";

interface ModelPickerSheetProps {
  open: boolean;
  presets: ApiPreset[];
  activePresetId: string;
  modelPriceTable: ModelPriceEntry[];
  hiddenBlockMode: HiddenBlockMode;
  memoryAutoArchiveSteps: number;
  enableTrailingActionChoices: boolean;
  trailingActionChoicesCount: number;
  contentRating: ContentRating;
  intimacyPacing: IntimacyPacing;
  onChangeIntimacyPacing: (pacing: IntimacyPacing) => void;
  onChangeTrailingActionChoices: (enabled: boolean, count: number) => void;
  onChangeHiddenBlockMode: (mode: HiddenBlockMode) => void;
  onChangeMemoryAutoArchiveSteps: (steps: number) => void;
  onClose: () => void;
  onSelectPreset: (id: string) => void;
  onQuickSwitchModel: (modelId: string, shortLabel: string) => void;
  onPatchActivePreset: (patch: Partial<ApiPreset>) => void;
  onOpenApiSettings: () => void;
  smartRoutingEnabled?: boolean;
  smartRoutingBudget?: SmartRoutingBudget;
  smartRoutingJudge?: SmartRoutingJudge;
  toolCallingEnabled?: boolean;
  onChangeSmartRouting?: (patch: {
    enabled?: boolean;
    budget?: SmartRoutingBudget;
    judge?: SmartRoutingJudge;
    toolCalling?: boolean;
  }) => void;
}

function formatScore(score: number): string {
  const n = Math.max(1, Math.min(5, Math.round(score)));
  return n + " / 5";
}

const THINKING_OPTIONS: Array<{
  id: ApiPreset["thinkingEffort"];
  label: string;
  sub: string;
}> = [
  { id: "off", label: "关闭", sub: "最快" },
  { id: "low", label: "低", sub: "轻推演" },
  { id: "medium", label: "中", sub: "均衡" },
  { id: "high", label: "高", sub: "深推理" },
];

const REPLY_STYLE_OPTIONS: Array<{
  id: "safe" | "standard" | "bold";
  label: string;
  temperature: number;
  topP: number;
}> = [
  { id: "safe", label: "安全 / 稳重", temperature: 0.65, topP: 0.9 },
  { id: "standard", label: "标准", temperature: 0.85, topP: 0.95 },
  { id: "bold", label: "激进 / 高文采", temperature: 1.0, topP: 0.98 },
];

const REPLY_LENGTH_OPTIONS: Array<{
  id: string;
  label: string;
  tokens: number;
}> = [
  { id: "short", label: "简短", tokens: 2048 },
  { id: "medium", label: "适中", tokens: 4096 },
  { id: "long", label: "长篇", tokens: 8192 },
  { id: "ultra", label: "超长", tokens: 16384 },
];

const MEMORY_ARCHIVE_STEP_OPTIONS: Array<{ steps: number; label: string }> = [
  { steps: 0, label: "手动" },
  { steps: 6, label: "每 6 步" },
  { steps: 10, label: "每 10 步" },
  { steps: 15, label: "每 15 步" },
  { steps: 20, label: "每 20 步" },
];

export const ModelPickerSheet: React.FC<ModelPickerSheetProps> = ({
  open,
  presets,
  activePresetId,
  modelPriceTable,
  hiddenBlockMode,
  memoryAutoArchiveSteps,
  enableTrailingActionChoices,
  trailingActionChoicesCount,
  contentRating,
  intimacyPacing,
  onChangeIntimacyPacing,
  onChangeTrailingActionChoices,
  onChangeHiddenBlockMode,
  onChangeMemoryAutoArchiveSteps,
  onClose,
  onSelectPreset,
  onQuickSwitchModel,
  onPatchActivePreset,
  onOpenApiSettings,
  smartRoutingEnabled = false,
  smartRoutingBudget = "mid",
  smartRoutingJudge = "small_model",
  toolCallingEnabled = false,
  onChangeSmartRouting,
}) => {
  const { t } = useUiLanguage();
  const hiddenBlockModes: Array<{
    id: HiddenBlockMode;
    label: string;
    sub: string;
    desc: string;
  }> = [
    {
      id: "smart",
      label: t("智能模式", "Smart mode"),
      sub: t("推荐", "Recommended"),
      desc: t("按角色卡内容选择导演指令，并记录细节锚点。", "Choose director instructions based on the card and capture detail anchors."),
    },
    {
      id: "slim",
      label: t("精简模式", "Compact mode"),
      sub: t("减少重复", "Reduce repetition"),
      desc: t("保留核心导演指令，减少重复输出。", "Keep the core director instructions and reduce repeated output."),
    },
    {
      id: "raw",
      label: t("原卡模式", "Card-only mode"),
      sub: t("保留原卡", "Keep original"),
      desc: t("只使用角色卡自身的指令。", "Use the instructions in the character card."),
    },
  ];

  const [fetchingModels, setFetchingModels] = useState(false);
  const [fetchMsg, setFetchMsg] = useState<string | null>(null);
  const [showMoreModels, setShowMoreModels] = useState(false);
  const [moreModelSearch, setMoreModelSearch] = useState("");
  const [customModelInput, setCustomModelInput] = useState("");

  if (!open) return null;

  const active = presets.find((p) => p.id === activePresetId) || presets[0];
  const providerTpl = detectProviderTemplate(active);
  const adaptiveModels = getAdaptiveModelsForPreset(active);
  const needsKey = presetNeedsApiKey(active);
  const hasKey = !needsKey || Boolean(active?.apiKey?.trim());
  const curated = adaptiveModels.find((m) => m.id === active?.model);

  const currentStyleId: "safe" | "standard" | "bold" = !active
    ? "standard"
    : active.temperature <= 0.72
    ? "safe"
    : active.temperature >= 0.95
    ? "bold"
    : "standard";

  const currentLengthTokens = active?.maxTokens || 8192;
  const activeLengthId =
    currentLengthTokens <= 2500
      ? "short"
      : currentLengthTokens <= 5000
      ? "medium"
      : currentLengthTokens <= 10000
      ? "long"
      : "ultra";

  const handleFetchLiveModels = async () => {
    if (!active) return;
    setFetchingModels(true);
    setFetchMsg(null);
    try {
      if (active.protocol === "openrouter" || active.baseUrl.toLowerCase().includes("openrouter.ai")) {
        const list = await fetchOpenRouterModels();
        if (list.length > 0) {
          onPatchActivePreset({ cachedModels: list.map((x) => x.id) });
          setFetchMsg(t("已加载 " + (list.length) + " 个 OpenRouter 模型。", "Loaded " + (list.length) + " OpenRouter models."));
          return;
        }
      }
      const res = await fetchProviderModels(active);
      if (res.ok && res.models.length > 0) {
        onPatchActivePreset({ cachedModels: res.models });
        setFetchMsg(t("已加载接口的 " + (res.models.length) + " 个模型。", "Loaded " + (res.models.length) + " models from this endpoint."));
      } else {
        setFetchMsg(res.error || "未能拉取到更多模型列表，可直接选预设或手动输入模型 ID。");
      }
    } finally {
      setFetchingModels(false);
    }
  };

  const handleToggleMoreModels = async () => {
    const next = !showMoreModels;
    setShowMoreModels(next);
    if (next && (!active?.cachedModels || active.cachedModels.length === 0)) {
      await handleFetchLiveModels();
    }
  };

  const primaryNineModels = adaptiveModels.slice(0, 9);
  const extraModelsPool = adaptiveModels.slice(9);
  const filteredExtraModels = moreModelSearch.trim()
    ? adaptiveModels.filter((m) =>
        `${m.id} ${m.shortLabel} ${m.tag}`
          .toLowerCase()
          .includes(moreModelSearch.trim().toLowerCase())
      )
    : extraModelsPool;

  function estimatedPrice(modelId: string): string {
    if (providerTpl?.id === "ollama_local") return t("本地运行", "Runs locally");
    const price = matchModelPrice(modelId, modelPriceTable);
    const pattern = price.pattern.trim().toLowerCase();
    if (!pattern || !modelId.toLowerCase().includes(pattern)) {
      return t("价格以接口为准", "Pricing set by provider");
    }
    return t(
      "估算 $" + price.inputPerM + " 输入 / $" + price.outputPerM + " 输出，每百万 token",
      "Est. $" + price.inputPerM + " in / $" + price.outputPerM + " out per 1M tokens"
    );
  }

  function renderModelOption(model: ProviderModelItem) {
    return (
      <button
        key={model.id}
        type="button"
        onClick={() => onQuickSwitchModel(model.id, model.shortLabel)}
        title={model.id}
        className="model-option"
        aria-pressed={active?.model === model.id}
      >
        <span className="t-session-title model-option-name">{model.shortLabel}</span>
        <span className="t-meta-detail model-option-note">{model.desc || model.id}</span>
        <span className="t-meta-detail model-option-note">{estimatedPrice(model.id)}</span>
      </button>
    );
  }

  const pacingOption = INTIMACY_PACING_OPTIONS.find((option) => option.id === intimacyPacing);

  const handleApplyCustomModel = () => {
    const clean = customModelInput.trim();
    if (!clean) return;
    const tail = clean.split("/").pop() || clean;
    onQuickSwitchModel(clean, tail.length > 16 ? `${tail.slice(0, 15)}…` : tail);
    setCustomModelInput("");
  };

  return (
    <div
      className="modal-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 anim-fade-in"
      onClick={onClose}
    >
      <div
        data-model-picker-sheet="true"
        onClick={(e) => e.stopPropagation()}
        className="modal-surface w-full sm:max-w-[560px] max-h-[88dvh] flex flex-col border overflow-hidden anim-sheet-up sm:anim-modal-pop"
        style={{ background: "var(--surface)", borderColor: "var(--border)" }}
      >
        {/* Header */}
        <div
          className="px-4 sm:px-5 py-3.5 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="t-title">
                模型与回复参数
              </h3>
              <span
                className="t-meta px-2 py-0.5 rounded-full font-medium min-w-0 wrap-anywhere"
                style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
              >
                {providerTpl?.shortName || active?.name || "自定义节点"}
              </span>
            </div>
            <p className="t-note" style={{ color: "var(--muted)" }}>
              {t("可切换节点或刷新模型列表。", "Switch endpoints or refresh the model list.")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="modal-close" aria-label={t("关闭", "Close")}
            style={{ color: "var(--text-2)" }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* Multi-Provider Node Switcher Strip */}
          {presets.length > 1 && (
            <div className="space-y-1.5">
              <div className="t-note font-medium" style={{ color: "var(--muted)" }}>
                切换已接入的 API 节点（自动切换对应模型界面）
              </div>
              <div className="flex flex-wrap gap-1.5" data-picker-node-strip="true">
                {presets.map((p) => {
                  const isSel = p.id === activePresetId;
                  const ready = !presetNeedsApiKey(p) || Boolean(p.apiKey?.trim());
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setFetchMsg(null);
                        onSelectPreset(p.id);
                      }}
                      className="px-2.5 py-1 rounded-full border t-body font-medium inline-flex items-center gap-1.5 cursor-pointer anim-press"
                      style={{
                        background: isSel ? "var(--accent-soft)" : "var(--surface-2)",
                        borderColor: isSel ? "var(--accent)" : "var(--border)",
                        color: isSel ? "var(--accent)" : "var(--text)",
                      }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ background: ready ? "var(--success)" : "var(--warn)" }}
                      />
                      <span>{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Adaptive 3-Column Pill Grid for THIS Provider */}
          {active && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="t-note font-medium" style={{ color: "var(--muted)" }}>
                  {t("可用模型", "Available models")}
                </span>
                <button
                  type="button"
                  disabled={fetchingModels}
                  onClick={handleFetchLiveModels}
                  className="inline-flex items-center gap-1 t-body font-medium cursor-pointer hover:underline disabled:opacity-50"
                  style={{ color: "var(--accent)" }}
                >
                  {fetchingModels ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3" />
                  )}
                  <span>{t("刷新模型", "Refresh models")}</span>
                </button>
              </div>

              <div
                className="divide-y divide-[var(--border)]"
                data-model-pill-grid="true"
              >
                {primaryNineModels.map(renderModelOption)}
              </div>

              {/* Expand More Models Button (works for OpenRouter + ALL connected APIs!) */}
              <button
                type="button"
                data-expand-more-models-btn="true"
                onClick={handleToggleMoreModels}
                className="w-full py-1.5 px-3 rounded-xl border t-body font-medium flex items-center justify-center gap-1.5 cursor-pointer anim-press"
                style={{
                  background: showMoreModels ? "var(--accent-soft)" : "var(--surface-2)",
                  borderColor: showMoreModels ? "var(--accent-border)" : "var(--border)",
                  color: showMoreModels ? "var(--accent)" : "var(--text-2)",
                }}
              >
                {fetchingModels ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>正在拉取当前 API 的全部可用模型…</span>
                  </>
                ) : showMoreModels ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>收起更多模型（共 {adaptiveModels.length} 个）</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>
                      {extraModelsPool.length > 0
                        ? `展开更多模型（还有 ${extraModelsPool.length} 个可用，共用此 API Key）`
                        : "展开更多模型（实时拉取此 API 提供的全部模型）"}
                    </span>
                  </>
                )}
              </button>

              {showMoreModels && (
                <div
                  data-more-models-drawer="true"
                  className="p-2.5 rounded-xl border space-y-2 anim-tab-in"
                  style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                >
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ color: "var(--muted)" }}
                    />
                    <input
                      data-more-models-search="true"
                      value={moreModelSearch}
                      onChange={(e) => setMoreModelSearch(e.target.value)}
                      placeholder="按关键词筛选此 API 的全部模型（如 claude / deepseek / qwen / grok / mistral）…"
                      className="atelier-input w-full pl-8 pr-2.5 py-1.5 t-body"
                    />
                  </div>

                  {filteredExtraModels.length === 0 ? (
                    <div className="t-note text-center py-3" style={{ color: "var(--muted)" }}>
                      {fetchingModels
                        ? "正在拉取模型列表…"
                        : moreModelSearch.trim()
                        ? "没有匹配的模型，可直接在下方手填模型 ID"
                        : "当前节点暂无超出前 9 个的额外模型，可点右上角刷新或下方手填模型 ID"}
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--border)] max-h-48 overflow-y-auto">
                      {filteredExtraModels.slice(0, 120).map(renderModelOption)}
                    </div>
                  )}
                </div>
              )}

              {fetchMsg && (
                <div className="t-meta" style={{ color: "var(--accent)" }}>
                  {fetchMsg}
                </div>
              )}

              {/* Quick Custom Model ID / Ark Endpoint Input */}
              <div className="flex items-center gap-1.5">
                <input
                  value={customModelInput}
                  onChange={(e) => setCustomModelInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleApplyCustomModel();
                    }
                  }}
                  placeholder="手填任意模型 ID 或接入点（如 ep-2025... / qwen3:14b）"
                  className="atelier-input flex-1 px-2.5 py-1.5 t-body font-mono"
                />
                <button
                  type="button"
                  disabled={!customModelInput.trim()}
                  onClick={handleApplyCustomModel}
                  className="atelier-btn px-2.5 py-1.5 t-body shrink-0"
                >
                  使用
                </button>
              </div>
            </div>
          )}

          {/* Model Introduction & 5-Star Specs Card */}
          {active && (
            <div
              className="p-3.5 rounded-2xl border space-y-2.5 t-note"
              style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 basis-48">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="t-title wrap-anywhere">{t("模型介绍", "About this model")}</span>
                    {curated && (
                      <span
                        className="t-meta px-1.5 py-0.5 rounded-full font-medium shrink-0"
                        style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                      >
                        {curated.tag}
                      </span>
                    )}
                  </div>
                  <div className="t-meta font-mono wrap-anywhere mt-0.5" style={{ color: "var(--muted)" }}>
                    {active.model}
                  </div>
                </div>
                <span
                  className="t-meta px-2 py-0.5 rounded-full shrink-0 self-start"
                  style={{
                    background: hasKey ? "rgba(16,185,129,0.12)" : "rgba(217,119,6,0.14)",
                    color: hasKey ? "var(--success)" : "var(--warn)",
                  }}
                >
                  {!needsKey ? "本地免 Key" : hasKey ? "Key 就绪" : "未填 Key"}
                </span>
              </div>

              {curated && (
                <>
                  <p className="t-note" style={{ color: "var(--text-2)" }}>
                    {curated.desc}
                  </p>
                  <div
                    className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1.5 border-t t-meta-detail"
                    style={{ borderColor: "var(--border)", color: "var(--text-2)" }}
                  >
                    <div>
                      逻辑智力：<span style={{ color: "var(--accent)" }}>{formatScore(curated.logic)}</span>
                    </div>
                    <div>
                      回复速度：<span style={{ color: "var(--accent)" }}>{formatScore(curated.speed)}</span>
                    </div>
                    <div>
                      宽松程度：<span style={{ color: "var(--accent)" }}>{formatScore(curated.freedom)}</span>
                    </div>
                    <div>
                      文笔风格：<span style={{ color: "var(--accent)" }}>{formatScore(curated.prose)}</span>
                    </div>
                  </div>
                </>
              )}

              {/* Coding Plan vs Standard Endpoint 1-Tap Switcher (for Zhipu / Aliyun / Volc) */}
              {providerTpl?.codingPlanUrl && providerTpl?.standardUrl && (
                <div
                  className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t t-meta-detail"
                  style={{ borderColor: "var(--border)" }}
                >
                  <span style={{ color: "var(--muted)" }}>接口线路：</span>
                  <div className="inline-flex p-0.5 rounded-lg border" style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
                    <button
                      type="button"
                      onClick={() => onPatchActivePreset({ baseUrl: providerTpl.codingPlanUrl })}
                      className="px-2 py-0.5 rounded-md font-medium cursor-pointer"
                      style={{
                        background:
                          active.baseUrl === providerTpl.codingPlanUrl
                            ? "var(--accent)"
                            : "transparent",
                        color:
                          active.baseUrl === providerTpl.codingPlanUrl
                            ? "#fff"
                            : "var(--text-2)",
                      }}
                    >
                      Coding Plan 套餐
                    </button>
                    <button
                      type="button"
                      onClick={() => onPatchActivePreset({ baseUrl: providerTpl.standardUrl })}
                      className="px-2 py-0.5 rounded-md font-medium cursor-pointer"
                      style={{
                        background:
                          active.baseUrl === providerTpl.standardUrl
                            ? "var(--accent)"
                            : "transparent",
                        color:
                          active.baseUrl === providerTpl.standardUrl ? "#fff" : "var(--text-2)",
                      }}
                    >
                      标准按量 API
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-1.5 pt-0.5 t-meta">
                {active.protocol === "openrouter" && active.openRouterPureLock && (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full"
                    style={{ background: "rgba(16,185,129,0.12)", color: "var(--success)" }}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    纯净锁定
                  </span>
                )}
                {active.enablePromptCaching && (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full"
                    style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                  >
                    <Zap className="w-3 h-3" />
                    缓存省钱 · {active.cacheTtl}
                  </span>
                )}
                {curated && (
                  <span
                    className="px-2 py-0.5 rounded-full"
                    style={{ background: "var(--surface)", color: "var(--muted)" }}
                  >
                    费用定位：{curated.costHint}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Quick-Tune 1: Thinking Effort */}
          {active && (
            <div className="space-y-1.5" data-picker-thinking="true">
              <div className="flex items-center justify-between t-note">
                <span className="font-semibold flex items-center gap-1.5">
                  <Brain className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                  <span>思考程度（Reasoning / Thinking）</span>
                </span>
                <span className="t-meta" style={{ color: "var(--muted)" }}>
                  {active.thinkingEffort === "off"
                    ? "关闭更快省钱"
                    : `当前：${active.thinkingEffort.toUpperCase()}`}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {THINKING_OPTIONS.map((opt) => {
                  const sel = (active.thinkingEffort || "off") === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onPatchActivePreset({ thinkingEffort: opt.id })}
                      className="py-2 px-2 rounded-xl border text-center cursor-pointer anim-press"
                      style={{
                        background: sel ? "var(--accent-soft)" : "var(--surface-2)",
                        borderColor: sel ? "var(--accent)" : "var(--border)",
                        color: sel ? "var(--accent)" : "var(--text)",
                      }}
                    >
                      <div className="t-body font-semibold">{opt.label}</div>
                      <div className="t-meta" style={{ color: "var(--muted)" }}>
                        {opt.sub}
                      </div>
                    </button>
                  );
                })}
              </div>
              {(() => {
                const flexCapable = presetSupportsGeminiFlex(active);
                const flexOn = flexCapable && Boolean(active.enableGeminiFlex);
                return (
                  <button
                    type="button"
                    disabled={!flexCapable}
                    onClick={() => {
                      if (flexCapable) onPatchActivePreset({ enableGeminiFlex: !active.enableGeminiFlex });
                    }}
                    className="w-full flex items-center justify-between gap-2 py-2 px-3 rounded-xl border anim-press text-left"
                    style={{
                      background: flexOn ? "var(--accent-soft)" : "var(--surface-2)",
                      borderColor: flexOn ? "var(--accent)" : "var(--border)",
                      color: flexOn ? "var(--accent)" : "var(--text)",
                      opacity: flexCapable ? 1 : 0.55,
                      cursor: flexCapable ? "pointer" : "not-allowed",
                    }}
                    title="Google Flex 档位：官方约五折，响应可能被排队变慢"
                  >
                    <span className="min-w-0">
                      <span className="t-body font-semibold block">Flex 档位</span>
                      <span className="t-meta block" style={{ color: "var(--muted)" }}>
                        {flexCapable ? "更便宜 · 响应可能变慢" : "切换到支持 Flex 的谷歌模型后可用"}
                      </span>
                    </span>
                    <span
                      className="inline-flex items-center gap-1 shrink-0"
                      style={{ color: flexOn ? "var(--accent)" : "var(--muted)" }}
                    >
                      {flexOn ? <Check className="w-4 h-4" /> : null}
                      <span className="t-meta font-medium">
                        {flexCapable ? (flexOn ? "已开启" : "未开启") : "不可用"}
                      </span>
                    </span>
                  </button>
                );
              })()}
            </div>
          )}

          {/* Quick-Tune 2: Reply Style (Temperature / Top-P) */}
          {active && (
            <div className="space-y-1.5" data-picker-reply-style="true">
              <div className="flex items-center justify-between t-note">
                <span className="font-semibold">回复设置（文风张力）</span>
                <span className="t-meta font-mono" style={{ color: "var(--muted)" }}>
                  T={active.temperature} · P={active.topP}
                </span>
              </div>
              <div className="divide-y divide-[var(--border)]">
                {REPLY_STYLE_OPTIONS.map((opt) => {
                  const sel = currentStyleId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onPatchActivePreset({
                          temperature: opt.temperature,
                          topP: opt.topP,
                        })
                      }
                      className="py-2 px-2 rounded-xl border t-body font-medium cursor-pointer anim-press"
                      style={{
                        background: sel ? "var(--accent-soft)" : "var(--surface-2)",
                        borderColor: sel ? "var(--accent)" : "var(--border)",
                        color: sel ? "var(--accent)" : "var(--text)",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <div className="pt-1.5 space-y-1">
                <div className="flex items-center justify-between t-meta" style={{ color: "var(--muted)" }}>
                  <span>温度（Temperature）微调</span>
                  <span className="font-mono tabular-nums" style={{ color: "var(--text-2)" }}>
                    {active.temperature.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  data-picker-temperature-slider="true"
                  aria-label="温度 Temperature"
                  min={0}
                  max={2}
                  step={0.05}
                  value={Math.min(2, Math.max(0, active.temperature))}
                  onChange={(e) =>
                    onPatchActivePreset({
                      temperature: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
              </div>
            </div>
          )}

          {/* Quick-Tune 3: Reply Length (Max Tokens) */}
          {active && (
            <div className="space-y-1.5" data-picker-reply-length="true">
              <div className="flex items-center justify-between t-note">
                <span className="font-semibold">回复长度（Max Tokens）</span>
                <span className="t-meta" style={{ color: "var(--muted)" }}>
                  上限 {currentLengthTokens.toLocaleString()}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {REPLY_LENGTH_OPTIONS.map((opt) => {
                  const sel = activeLengthId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onPatchActivePreset({ maxTokens: opt.tokens })}
                      className="py-2 px-1.5 rounded-xl border text-center cursor-pointer anim-press"
                      style={{
                        background: sel ? "var(--accent-soft)" : "var(--surface-2)",
                        borderColor: sel ? "var(--accent)" : "var(--border)",
                        color: sel ? "var(--accent)" : "var(--text)",
                      }}
                    >
                      <div className="t-body font-semibold">{opt.label}</div>
                      <div className="t-meta font-mono" style={{ color: "var(--muted)" }}>
                        {opt.tokens >= 1000 ? `${Math.round(opt.tokens / 1024)}K` : opt.tokens}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick-Tune 4: TA Golden Director Hidden-Block Mode */}
          <div className="space-y-1.5" data-picker-hidden-block="true">
            <div className="flex items-center justify-between t-note">
              <span className="font-semibold">隐藏块导演协议（防吞细节 & 省输出费）</span>
              <span className="t-meta" style={{ color: "var(--muted)" }}>
                {hiddenBlockModes.find((m) => m.id === hiddenBlockMode)?.label || t("智能模式", "Smart mode")}
              </span>
            </div>
            <div className="divide-y divide-[var(--border)]">
              {hiddenBlockModes.map((opt) => {
                const sel = hiddenBlockMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-hidden-mode-opt={opt.id}
                    onClick={() => onChangeHiddenBlockMode(opt.id)}
                    className="py-2 px-1.5 rounded-xl border text-center cursor-pointer anim-press"
                    style={{
                      background: sel ? "var(--accent-soft)" : "var(--surface-2)",
                      borderColor: sel ? "var(--accent)" : "var(--border)",
                      color: sel ? "var(--accent)" : "var(--text)",
                    }}
                  >
                    <div className="t-body font-semibold">{opt.label}</div>
                    <div className="t-meta" style={{ color: "var(--muted)" }}>
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="t-meta" style={{ color: "var(--muted)" }}>
              {hiddenBlockModes.find((m) => m.id === hiddenBlockMode)?.desc}
            </p>
          </div>

          {/* Quick-Tune 5: Short-Term -> Long-Term Memory Archive Step Cadence */}
          <div className="space-y-1.5" data-picker-memory-steps="true">
            <div className="flex items-center justify-between t-note">
              <span className="font-semibold">长期记忆自动归档频率（每步自动记 1 条短记）</span>
              <span className="t-meta" style={{ color: "var(--muted)" }}>
                {memoryAutoArchiveSteps > 0 ? `每 ${memoryAutoArchiveSteps} 步增量 1 章` : "仅手动归档"}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {MEMORY_ARCHIVE_STEP_OPTIONS.map((opt) => {
                const sel = memoryAutoArchiveSteps === opt.steps;
                return (
                  <button
                    key={opt.steps}
                    type="button"
                    data-memory-step-opt={opt.steps}
                    onClick={() => onChangeMemoryAutoArchiveSteps(opt.steps)}
                    className="py-1.5 px-1 rounded-xl border t-body font-medium cursor-pointer anim-press"
                    style={{
                      background: sel ? "var(--accent-soft)" : "var(--surface-2)",
                      borderColor: sel ? "var(--accent)" : "var(--border)",
                      color: sel ? "var(--accent)" : "var(--text)",
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="t-meta" style={{ color: "var(--muted)" }}>
              {t("每步记录短记和细节锚点，达到设定步数后归档为长期记忆。", "Each turn saves a short note and anchors, then archives a chapter after the selected interval.")}
            </p>
          </div>
          {/* Quick-Tune 6: Trailing Action Choices (Toggle + 2-6 Count Selector) */}
          <div className="space-y-1.5" data-picker-trailing-choices="true">
            <div className="flex items-center justify-between gap-2 t-note">
              <span className="font-semibold">回复尾部行动选项（下一步点选分支）</span>
              <button
                type="button"
                data-trailing-choices-toggle="true"
                onClick={() =>
                  onChangeTrailingActionChoices(
                    !enableTrailingActionChoices,
                    trailingActionChoicesCount
                  )
                }
                className="px-2.5 py-0.5 rounded-full border t-body font-semibold cursor-pointer anim-press shrink-0"
                style={{
                  background: enableTrailingActionChoices
                    ? "var(--accent)"
                    : "var(--surface-2)",
                  borderColor: enableTrailingActionChoices
                    ? "transparent"
                    : "var(--border-strong)",
                  color: enableTrailingActionChoices ? "#ffffff" : "var(--muted)",
                }}
              >
                {enableTrailingActionChoices
                  ? `已开启 · ${trailingActionChoicesCount} 个选项`
                  : "已关闭"}
              </button>
            </div>
            {enableTrailingActionChoices ? (
              <>
                <div className="grid grid-cols-5 gap-1">
                  {[2, 3, 4, 5, 6].map((cnt) => {
                    const sel = trailingActionChoicesCount === cnt;
                    return (
                      <button
                        key={cnt}
                        type="button"
                        data-trailing-choices-count={cnt}
                        onClick={() => onChangeTrailingActionChoices(true, cnt)}
                        className="py-1.5 px-1 rounded-xl border t-body font-medium cursor-pointer anim-press"
                        style={{
                          background: sel ? "var(--accent-soft)" : "var(--surface-2)",
                          borderColor: sel ? "var(--accent)" : "var(--border)",
                          color: sel ? "var(--accent)" : "var(--text)",
                        }}
                      >
                        {t(cnt + " 个", cnt + " choices")}
                      </button>
                    );
                  })}
                </div>
                <p className="t-meta" style={{ color: "var(--muted)" }}>
                  差异化梯度：
                  {getTrailingActionChoiceSlots(
                    trailingActionChoicesCount,
                    contentRating === "12+" || contentRating === "16+" ? "slow_burn" : intimacyPacing
                  )
                    .map((s) => `${s.idx}.${s.tag}`)
                    .join(" · ")}
                  {t("可点选，也可自行输入。", "Choose an action or type your own.")}
                </p>
              </>
            ) : (
              <p className="t-meta" style={{ color: "var(--muted)" }}>
                已关闭内置尾部选项指令；仅在角色卡自身要求时输出选项。
              </p>
            )}
          </div>

          {/* Quick-Tune 7: 18+ Intimacy Progression Pacing */}
          <div className="space-y-1.5" data-picker-intimacy-pacing="true">
            <div className="flex items-center justify-between gap-2 t-note">
              <span className="font-semibold">亲密推进节奏（18+ 破冰防拉灯）</span>
              <span className="t-meta" style={{ color: contentRating === "18+" || contentRating === "18+_intense" ? "var(--accent)" : "var(--muted)" }}>
                {contentRating === "18+" || contentRating === "18+_intense"
                  ? (pacingOption ? t(pacingOption.label, pacingOption.labelEn) : t("直接推进", "Direct progression"))
                  : `当前 ${contentRating}（切 18+ 后生效）`}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {INTIMACY_PACING_OPTIONS.map((opt) => {
                const sel = intimacyPacing === opt.id;
                const isAdult = contentRating === "18+" || contentRating === "18+_intense";
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-intimacy-pacing-opt={opt.id}
                    onClick={() => onChangeIntimacyPacing(opt.id)}
                    className="py-2 px-1.5 rounded-xl border text-center cursor-pointer anim-press"
                    style={{
                      opacity: isAdult ? 1 : 0.6,
                      background: sel
                        ? opt.id === "unfiltered"
                          ? "rgba(225,29,72,0.12)"
                          : "var(--accent-soft)"
                        : "var(--surface-2)",
                      borderColor: sel
                        ? opt.id === "unfiltered"
                          ? "rgba(225,29,72,0.38)"
                          : "var(--accent)"
                        : "var(--border)",
                      color: sel
                        ? opt.id === "unfiltered"
                          ? "var(--danger)"
                          : "var(--accent)"
                        : "var(--text)",
                    }}
                  >
                    <div className="t-body font-semibold">{t(opt.label, opt.labelEn)}</div>
                    <div className="t-meta" style={{ color: "var(--muted)" }}>
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="t-meta" style={{ color: "var(--muted)" }}>
              {pacingOption?.desc}
              <br />
              模型提示：亲密推进最顺滑的是 DeepSeek / xAI Grok / OpenRouter Claude / Google Gemini 原生（已解锁 BLOCK_NONE）；OpenAI 直连原生红线较紧。
            </p>
          </div>

          {/* Quick-Tune 8: Smart Routing (budget band + judge) and Tool Calling */}
          <div className="space-y-1.5" data-picker-smart-routing="true">
            <div className="flex items-start justify-between gap-2 t-note">
              <span className="min-w-0">
                <span className="font-semibold">智能分流</span>
                <span className="t-meta block" style={{ color: "var(--muted)" }}>
                  按剧情在预算内自动换模型
                </span>
              </span>
              <button
                type="button"
                data-smart-routing-toggle="true"
                disabled={!onChangeSmartRouting}
                aria-pressed={smartRoutingEnabled}
                onClick={() => onChangeSmartRouting?.({ enabled: !smartRoutingEnabled })}
                className="px-2.5 py-0.5 rounded-full border t-body font-semibold cursor-pointer anim-press shrink-0 disabled:opacity-50"
                style={{
                  background: smartRoutingEnabled ? "var(--accent)" : "var(--surface-2)",
                  borderColor: smartRoutingEnabled ? "transparent" : "var(--border-strong)",
                  color: smartRoutingEnabled ? "#ffffff" : "var(--muted)",
                }}
              >
                {smartRoutingEnabled ? "已开启" : "已关闭"}
              </button>
            </div>
            {smartRoutingEnabled && (
              <div className="space-y-2 anim-tab-in">
                <div>
                  <div className="t-meta mb-1" style={{ color: "var(--muted)" }}>
                    预算
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: "low", label: "低预算" },
                        { id: "mid", label: "中预算" },
                        { id: "high", label: "高预算" },
                      ] as Array<{ id: SmartRoutingBudget; label: string }>
                    ).map((opt) => {
                      const sel = smartRoutingBudget === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-smart-routing-budget={opt.id}
                          disabled={!onChangeSmartRouting}
                          aria-pressed={sel}
                          onClick={() => onChangeSmartRouting?.({ budget: opt.id })}
                          className="py-1.5 px-1 rounded-xl border t-body font-medium cursor-pointer anim-press disabled:opacity-50"
                          style={{
                            background: sel ? "var(--accent-soft)" : "var(--surface-2)",
                            borderColor: sel ? "var(--accent)" : "var(--border)",
                            color: sel ? "var(--accent)" : "var(--text)",
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <div className="t-meta mb-1" style={{ color: "var(--muted)" }}>
                    判定方式
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        { id: "small_model", label: "超便宜小模型判定" },
                        { id: "local_rules", label: "纯本地规则" },
                      ] as Array<{ id: SmartRoutingJudge; label: string }>
                    ).map((opt) => {
                      const sel = smartRoutingJudge === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-smart-routing-judge={opt.id}
                          disabled={!onChangeSmartRouting}
                          aria-pressed={sel}
                          onClick={() => onChangeSmartRouting?.({ judge: opt.id })}
                          className="py-1.5 px-1 rounded-xl border t-body font-medium cursor-pointer anim-press disabled:opacity-50"
                          style={{
                            background: sel ? "var(--accent-soft)" : "var(--surface-2)",
                            borderColor: sel ? "var(--accent)" : "var(--border)",
                            color: sel ? "var(--accent)" : "var(--text)",
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
            <div
              className="flex items-start justify-between gap-2 t-note pt-2.5 border-t"
              style={{ borderColor: "var(--border)" }}
            >
              <span className="min-w-0">
                <span className="font-semibold">工具调用</span>
                <span className="t-meta block" style={{ color: "var(--muted)" }}>
                  仅 OpenAI 兼容节点（OpenRouter/OpenAI/中转）多轮调用工具；Claude 与 Gemini 走官方联网搜索
                </span>
              </span>
              <button
                type="button"
                data-tool-calling-toggle="true"
                disabled={!onChangeSmartRouting}
                aria-pressed={toolCallingEnabled}
                onClick={() => onChangeSmartRouting?.({ toolCalling: !toolCallingEnabled })}
                className="px-2.5 py-0.5 rounded-full border t-body font-semibold cursor-pointer anim-press shrink-0 disabled:opacity-50"
                style={{
                  background: toolCallingEnabled ? "var(--accent)" : "var(--surface-2)",
                  borderColor: toolCallingEnabled ? "transparent" : "var(--border-strong)",
                  color: toolCallingEnabled ? "#ffffff" : "var(--muted)",
                }}
              >
                {toolCallingEnabled ? "已开启" : "已关闭"}
              </button>
            </div>
          </div>
        </div>

        {/* Sticky Bottom Confirm Bar */}
        <div
          className="px-4 sm:px-5 py-3 border-t flex items-center gap-2 shrink-0"
          style={{ borderColor: "var(--border)", background: "var(--surface)" }}
        >
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenApiSettings();
            }}
            className="atelier-btn px-3 py-2.5 t-body shrink-0"
          >
            <Settings className="w-3.5 h-3.5" /> 接入 API / 设置
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 atelier-btn atelier-btn-primary py-2.5 t-body justify-center font-semibold"
          >
            <Check className="w-3.5 h-3.5" /> 确认
          </button>
        </div>
      </div>
    </div>
  );
};
