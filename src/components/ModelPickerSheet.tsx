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
import type { ApiPreset, ContentRating, HiddenBlockMode, IntimacyPacing } from "../types/models";
import {
  detectProviderTemplate,
  getAdaptiveModelsForPreset,
  presetNeedsApiKey,
} from "../engine/provider-catalog";
import { fetchOpenRouterModels, fetchProviderModels } from "../engine/platform-http";
import { getTrailingActionChoiceSlots } from "../engine/memory-utils";
import { INTIMACY_PACING_OPTIONS } from "../engine/content-rating";

interface ModelPickerSheetProps {
  open: boolean;
  presets: ApiPreset[];
  activePresetId: string;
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
}

function renderStars(score: number): string {
  const n = Math.max(1, Math.min(5, Math.round(score)));
  return "★".repeat(n) + "☆".repeat(5 - n);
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

const HIDDEN_BLOCK_MODES: Array<{
  id: HiddenBlockMode;
  label: string;
  sub: string;
  desc: string;
}> = [
  {
    id: "smart",
    label: "🤖 智能模式",
    sub: "推荐 · 零冲突",
    desc: "自带导演引擎的精品大卡完整保留原格式并叠加细节锚点抓取；普通卡自动套用 TA 黄金电影导演隐藏块。",
  },
  {
    id: "slim",
    label: "⚡ 黄金瘦身",
    sub: "省 45%+ 输出",
    desc: "保留角色心理、三镜头、防剧透秘密墙与防复读 5 大灵魂，跳过复读世界书目录/自设/旧记忆（由 TA 静态缓存接管）。",
  },
  {
    id: "raw",
    label: "📜 纯原卡",
    sub: "原汁原味",
    desc: "完全关闭 TA 隐藏块指令注入，100% 按角色卡自身设定运行。",
  },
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
}) => {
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
          setFetchMsg(`已拉取 OpenRouter 全站 ${list.length} 个实时可用模型！`);
          return;
        }
      }
      const res = await fetchProviderModels(active);
      if (res.ok && res.models.length > 0) {
        onPatchActivePreset({ cachedModels: res.models });
        setFetchMsg(`已从当前节点拉取 ${res.models.length} 个实时可用模型！`);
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

  const handleApplyCustomModel = () => {
    const clean = customModelInput.trim();
    if (!clean) return;
    const tail = clean.split("/").pop() || clean;
    onQuickSwitchModel(clean, tail.length > 16 ? `${tail.slice(0, 15)}…` : tail);
    setCustomModelInput("");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-xs p-0 sm:p-4 anim-fade-in"
      onClick={onClose}
    >
      <div
        data-model-picker-sheet="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[560px] max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border shadow-2xl overflow-hidden anim-sheet-up sm:anim-modal-pop"
        style={{ background: "var(--surface)", borderColor: "var(--border)" }}
      >
        {/* Header */}
        <div
          className="px-4 sm:px-5 py-3.5 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold truncate">
                模型与回复参数
              </h3>
              <span
                className="text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0"
                style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
              >
                {providerTpl?.shortName || active?.name || "自定义节点"}
              </span>
            </div>
            <p className="text-[11px] truncate" style={{ color: "var(--muted)" }}>
              自动适配当前 API 节点的专属模型列表 · 支持一键切节点/拉取实时模型
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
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
              <div className="text-[11px] font-medium" style={{ color: "var(--muted)" }}>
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
                      className="px-2.5 py-1 rounded-full border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer anim-press"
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
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium" style={{ color: "var(--muted)" }}>
                  {providerTpl
                    ? `${providerTpl.shortName} 可用模型（点一下立即切换）`
                    : "当前节点可用模型"}
                </span>
                <button
                  type="button"
                  disabled={fetchingModels}
                  onClick={handleFetchLiveModels}
                  className="inline-flex items-center gap-1 text-[10.5px] font-medium cursor-pointer hover:underline disabled:opacity-50"
                  style={{ color: "var(--accent)" }}
                >
                  {fetchingModels ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3" />
                  )}
                  <span>拉取接口实时模型</span>
                </button>
              </div>

              <div
                className="grid grid-cols-3 gap-1.5"
                data-model-pill-grid="true"
              >
                {primaryNineModels.map((m) => {
                  const isSelected = active.model === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onQuickSwitchModel(m.id, m.shortLabel)}
                      title={`${m.id} — ${m.desc}`}
                      className="px-2.5 py-2 rounded-full border text-left cursor-pointer anim-press flex items-center gap-1.5 min-w-0"
                      style={{
                        background: isSelected ? "var(--accent-soft)" : "var(--surface-2)",
                        borderColor: isSelected ? "var(--accent)" : "var(--border)",
                        color: isSelected ? "var(--accent)" : "var(--text)",
                      }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ background: hasKey ? "var(--success)" : "var(--warn)" }}
                      />
                      <span className="text-[11.5px] font-semibold truncate">{m.shortLabel}</span>
                    </button>
                  );
                })}
              </div>

              {/* Expand More Models Button (works for OpenRouter + ALL connected APIs!) */}
              <button
                type="button"
                data-expand-more-models-btn="true"
                onClick={handleToggleMoreModels}
                className="w-full py-1.5 px-3 rounded-xl border text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer anim-press"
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
                      className="atelier-input w-full pl-8 pr-2.5 py-1.5 text-[11px]"
                    />
                  </div>

                  {filteredExtraModels.length === 0 ? (
                    <div className="text-[11px] text-center py-3" style={{ color: "var(--muted)" }}>
                      {fetchingModels
                        ? "正在拉取模型列表…"
                        : moreModelSearch.trim()
                        ? "没有匹配的模型，可直接在下方手填模型 ID"
                        : "当前节点暂无超出前 9 个的额外模型，可点右上角刷新或下方手填模型 ID"}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto pr-0.5">
                      {filteredExtraModels.slice(0, 120).map((m) => {
                        const isSelected = active.model === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => onQuickSwitchModel(m.id, m.shortLabel)}
                            title={m.id}
                            className="px-2 py-1.5 rounded-lg border text-left cursor-pointer anim-press min-w-0"
                            style={{
                              background: isSelected ? "var(--accent-soft)" : "var(--surface)",
                              borderColor: isSelected ? "var(--accent)" : "var(--border)",
                              color: isSelected ? "var(--accent)" : "var(--text)",
                            }}
                          >
                            <div className="text-[11px] font-semibold truncate">{m.shortLabel}</div>
                            <div className="text-[9.5px] font-mono truncate" style={{ color: "var(--muted)" }}>
                              {m.id}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {fetchMsg && (
                <div className="text-[10.5px] leading-snug" style={{ color: "var(--accent)" }}>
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
                  className="atelier-input flex-1 px-2.5 py-1.5 text-[11px] font-mono"
                />
                <button
                  type="button"
                  disabled={!customModelInput.trim()}
                  onClick={handleApplyCustomModel}
                  className="atelier-btn px-2.5 py-1.5 text-[11px] shrink-0"
                >
                  使用
                </button>
              </div>
            </div>
          )}

          {/* Model Introduction & 5-Star Specs Card */}
          {active && (
            <div
              className="p-3.5 rounded-2xl border space-y-2.5 text-xs"
              style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold flex items-center gap-1.5">
                    <span className="truncate">模型介绍 · {active.shortLabel || active.name}</span>
                    {curated && (
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded-full font-medium shrink-0"
                        style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                      >
                        {curated.tag}
                      </span>
                    )}
                  </div>
                  <div className="text-[10.5px] font-mono truncate mt-0.5" style={{ color: "var(--muted)" }}>
                    {active.model}
                  </div>
                </div>
                <span
                  className="text-[10px] px-2 py-0.5 rounded-full shrink-0"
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
                  <p className="text-[11.5px] leading-relaxed" style={{ color: "var(--text-2)" }}>
                    {curated.desc}
                  </p>
                  <div
                    className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1.5 border-t text-[11px] font-mono"
                    style={{ borderColor: "var(--border)", color: "var(--text-2)" }}
                  >
                    <div>
                      逻辑智力：<span style={{ color: "var(--accent)" }}>{renderStars(curated.logic)}</span>
                    </div>
                    <div>
                      回复速度：<span style={{ color: "var(--accent)" }}>{renderStars(curated.speed)}</span>
                    </div>
                    <div>
                      宽松程度：<span style={{ color: "var(--accent)" }}>{renderStars(curated.freedom)}</span>
                    </div>
                    <div>
                      文笔风格：<span style={{ color: "var(--accent)" }}>{renderStars(curated.prose)}</span>
                    </div>
                  </div>
                </>
              )}

              {/* Coding Plan vs Standard Endpoint 1-Tap Switcher (for Zhipu / Aliyun / Volc) */}
              {providerTpl?.codingPlanUrl && providerTpl?.standardUrl && (
                <div
                  className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t text-[11px]"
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

              <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10.5px]">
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
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold flex items-center gap-1.5">
                  <Brain className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                  <span>思考程度（Reasoning / Thinking）</span>
                </span>
                <span className="text-[10.5px]" style={{ color: "var(--muted)" }}>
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
                      <div className="text-xs font-semibold">{opt.label}</div>
                      <div className="text-[10px]" style={{ color: "var(--muted)" }}>
                        {opt.sub}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick-Tune 2: Reply Style (Temperature / Top-P) */}
          {active && (
            <div className="space-y-1.5" data-picker-reply-style="true">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">回复设置（文风张力）</span>
                <span className="text-[10.5px] font-mono" style={{ color: "var(--muted)" }}>
                  T={active.temperature} · P={active.topP}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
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
                      className="py-2 px-2 rounded-xl border text-xs font-medium cursor-pointer anim-press"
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
          )}

          {/* Quick-Tune 3: Reply Length (Max Tokens) */}
          {active && (
            <div className="space-y-1.5" data-picker-reply-length="true">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">回复长度（Max Tokens）</span>
                <span className="text-[10.5px] font-mono" style={{ color: "var(--muted)" }}>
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
                      <div className="text-xs font-semibold">{opt.label}</div>
                      <div className="text-[10px] font-mono" style={{ color: "var(--muted)" }}>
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
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">隐藏块导演协议（防吞细节 & 省输出费）</span>
              <span className="text-[10.5px]" style={{ color: "var(--muted)" }}>
                {HIDDEN_BLOCK_MODES.find((m) => m.id === hiddenBlockMode)?.label || "🤖 智能模式"}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {HIDDEN_BLOCK_MODES.map((opt) => {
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
                    <div className="text-[11.5px] font-semibold">{opt.label}</div>
                    <div className="text-[10px]" style={{ color: "var(--muted)" }}>
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-[10.5px] leading-relaxed" style={{ color: "var(--muted)" }}>
              {HIDDEN_BLOCK_MODES.find((m) => m.id === hiddenBlockMode)?.desc}
            </p>
          </div>

          {/* Quick-Tune 5: Short-Term -> Long-Term Memory Archive Step Cadence */}
          <div className="space-y-1.5" data-picker-memory-steps="true">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">长期记忆自动归档频率（每步自动记 1 条短记）</span>
              <span className="text-[10.5px]" style={{ color: "var(--muted)" }}>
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
                    className="py-1.5 px-1 rounded-xl border text-[11px] font-medium cursor-pointer anim-press"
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
            <p className="text-[10.5px] leading-relaxed" style={{ color: "var(--muted)" }}>
              每步回复后 0 消耗自动捕获「本步短记」与「📌 细节锚点」；满设定步数时优先用轻量小模型增量追加 1 条长期章节，老章节永不覆写。
            </p>
          </div>
          {/* Quick-Tune 6: Trailing Action Choices (Toggle + 2-6 Count Selector) */}
          <div className="space-y-1.5" data-picker-trailing-choices="true">
            <div className="flex items-center justify-between gap-2 text-xs">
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
                className="px-2.5 py-0.5 rounded-full border text-[10.5px] font-semibold cursor-pointer anim-press shrink-0"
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
                        className="py-1.5 px-1 rounded-xl border text-[11px] font-medium cursor-pointer anim-press"
                        style={{
                          background: sel ? "var(--accent-soft)" : "var(--surface-2)",
                          borderColor: sel ? "var(--accent)" : "var(--border)",
                          color: sel ? "var(--accent)" : "var(--text)",
                        }}
                      >
                        {cnt} 个{cnt === 5 ? " ★" : ""}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10.5px] leading-relaxed" style={{ color: "var(--muted)" }}>
                  差异化梯度：
                  {getTrailingActionChoiceSlots(
                    trailingActionChoicesCount,
                    contentRating === "12+" || contentRating === "16+" ? "slow_burn" : intimacyPacing
                  )
                    .map((s) => `${s.idx}.${s.tag}`)
                    .join(" · ")}
                  （自动解析为底部一键点选按钮，也可自由输入）。
                </p>
              </>
            ) : (
              <p className="text-[10.5px] leading-relaxed" style={{ color: "var(--muted)" }}>
                已关闭内置尾部选项指令；仅在角色卡自身要求时输出选项。
              </p>
            )}
          </div>

          {/* Quick-Tune 7: 18+ Intimacy Progression Pacing */}
          <div className="space-y-1.5" data-picker-intimacy-pacing="true">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold">亲密推进节奏（18+ 破冰防拉灯）</span>
              <span className="text-[10.5px]" style={{ color: contentRating === "18+" || contentRating === "18+_intense" ? "var(--accent)" : "var(--muted)" }}>
                {contentRating === "18+" || contentRating === "18+_intense"
                  ? INTIMACY_PACING_OPTIONS.find((x) => x.id === intimacyPacing)?.label || "🔥 直球破冰"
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
                    <div className="text-[11.5px] font-semibold">{opt.label}</div>
                    <div className="text-[9.5px]" style={{ color: "var(--muted)" }}>
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-[10.5px] leading-relaxed" style={{ color: "var(--muted)" }}>
              {INTIMACY_PACING_OPTIONS.find((x) => x.id === intimacyPacing)?.desc}
              <br />
              模型提示：亲密推进最顺滑的是 DeepSeek / xAI Grok / OpenRouter Claude / Google Gemini 原生（已解锁 BLOCK_NONE）；OpenAI 直连原生红线较紧。
            </p>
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
            className="atelier-btn px-3 py-2.5 text-xs shrink-0"
          >
            <Settings className="w-3.5 h-3.5" /> 接入 API / 设置
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 atelier-btn atelier-btn-primary py-2.5 text-xs justify-center font-semibold"
          >
            <Check className="w-3.5 h-3.5" /> 确认
          </button>
        </div>
      </div>
    </div>
  );
};
