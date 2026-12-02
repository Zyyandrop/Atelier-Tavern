import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Wand2,
  X,
} from "lucide-react";
import type {
  ApiPreset,
  CharacterCard,
  ContentRating,
  CurrencyRates,
  DisplayCurrency,
  ModelPriceEntry,
  Persona,
} from "../types/models";
import { makeId } from "../db/database";
import {
  DEFAULT_CURRENCY_RATES,
  DEFAULT_MODEL_PRICE_TABLE,
  formatUsageBriefText,
  mergeTokenUsages,
} from "../engine/billing";
import {
  getAdaptiveModelsForPreset,
  presetNeedsApiKey,
} from "../engine/provider-catalog";
import {
  DEFAULT_PERSONA_GEN_CONFIG,
  defaultNsfwTierForRating,
  extractPersonaFromGeneratedText,
  PERSONA_NSFW_TIERS,
  PERSONA_WORLD_MODES,
  streamPersonaAssistantTurn,
  type PersonaChatTurn,
  type PersonaGenConfig,
} from "../engine/persona-generator";
import { AiUsageBadge } from "./AiUsageBadge";

interface PersonaAiHelperProps {
  activeApiPreset: ApiPreset | null;
  activePersona: Persona | null;
  currentCard?: CharacterCard | null;
  contentRating: ContentRating;
  displayCurrency?: DisplayCurrency;
  currencyRates?: CurrencyRates;
  modelPriceTable?: ModelPriceEntry[];
  onChangeContentRating: (rating: ContentRating) => void;
  onSavePersona: (persona: Persona) => void;
  onSelectPersona: (personaId: string) => void;
  onClose?: () => void;
  onNotify?: (msg: string) => void;
}

export const PersonaAiHelper: React.FC<PersonaAiHelperProps> = ({
  activeApiPreset,
  activePersona,
  currentCard,
  contentRating,
  displayCurrency = "CNY",
  currencyRates = DEFAULT_CURRENCY_RATES,
  modelPriceTable = DEFAULT_MODEL_PRICE_TABLE,
  onChangeContentRating,
  onSavePersona,
  onSelectPersona,
  onClose,
  onNotify,
}) => {
  const [selectedModel, setSelectedModel] = useState<string>(
    activeApiPreset?.model || "anthropic/claude-sonnet-5.5"
  );
  const [maxTokens, setMaxTokens] = useState<number>(
    Math.max(16384, activeApiPreset?.maxTokens || 16384)
  );
  const [thinkingEffort, setThinkingEffort] = useState<ApiPreset["thinkingEffort"]>("off");
  const [config, setConfig] = useState<PersonaGenConfig>(() => ({
    ...DEFAULT_PERSONA_GEN_CONFIG,
    worldMode: currentCard ? "current_card" : "standard",
    nsfwTier: defaultNsfwTierForRating(contentRating),
  }));
  const [turns, setTurns] = useState<PersonaChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [liveText, setLiveText] = useState("");
  const [liveThinking, setLiveThinking] = useState("");
  const [showLiveThinking, setShowLiveThinking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const streamEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isGenerating) {
      setElapsedSec(0);
      return;
    }
    const base = startedAt || Date.now();
    const tick = () => setElapsedSec(Math.max(0, (Date.now() - base) / 1000));
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [isGenerating, startedAt]);

  useEffect(() => {
    streamEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length, liveText.length, liveThinking.length, isGenerating]);

  const activeModeMeta =
    PERSONA_WORLD_MODES.find((m) => m.id === config.worldMode) || PERSONA_WORLD_MODES[0];
  const activeTierMeta =
    PERSONA_NSFW_TIERS.find((t) => t.id === config.nsfwTier) || PERSONA_NSFW_TIERS[3];

  const adaptiveModels = getAdaptiveModelsForPreset(activeApiPreset);

  const handleSend = async (overridePrompt?: string) => {
    const promptText = (overridePrompt ?? input).trim();
    if (!promptText || isGenerating) return;
    if (!activeApiPreset || (presetNeedsApiKey(activeApiPreset) && !activeApiPreset.apiKey.trim())) {
      setErrorMsg("请先在「设置 → API 与计费」填入你的 API Key（本地 Ollama 节点可免 Key），再来使用 AI 生成玩家自设。");
      return;
    }

    const nextHistory: PersonaChatTurn[] = [
      ...turns,
      { role: "user", content: promptText },
    ];
    setTurns(nextHistory);
    if (!overridePrompt) setInput("");
    setErrorMsg(null);
    setLiveText("");
    setLiveThinking("");
    setIsGenerating(true);
    setStartedAt(Date.now());

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const res = await streamPersonaAssistantTurn({
        apiPreset: activeApiPreset,
        overrideModelId: selectedModel || activeApiPreset.model,
        overrideMaxTokens: maxTokens,
        thinkingEffort,
        config,
        contentRating: activeTierMeta.syncedRating,
        currentCard,
        history: nextHistory,
        priceTable: modelPriceTable,
        onDelta: (full) => setLiveText(full),
        onThinkingDelta: (fullT) => setLiveThinking(fullT),
        signal: ctrl.signal,
      });

      const finalText = res.content || liveText;
      if (finalText.trim()) {
        setTurns([
          ...nextHistory,
          {
            role: "assistant",
            content: finalText.trim(),
            thinking: res.thinking || undefined,
            usage: res.usage,
          },
        ]);
      } else {
        setErrorMsg("模型返回了空内容，请换一个模型或点击重试。");
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "AbortError") {
        if (liveText.trim()) {
          setTurns([
            ...nextHistory,
            {
              role: "assistant",
              content: liveText.trim(),
              thinking: liveThinking || undefined,
            },
          ]);
        }
      } else {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
      setStartedAt(null);
      setLiveText("");
      setLiveThinking("");
    }
  };

  const assistantTurns = turns.filter((t) => t.role === "assistant");
  const cumulativeUsage = mergeTokenUsages(
    assistantTurns.map((t) => t.usage),
    modelPriceTable
  );

  const applyDraftToPersona = (rawContent: string, mode: "overwrite" | "create") => {
    const extracted = extractPersonaFromGeneratedText(rawContent);
    const now = Date.now();
    const costHint = cumulativeUsage
      ? `（消耗：${formatUsageBriefText(cumulativeUsage, displayCurrency, currencyRates)}）`
      : "";
    if (mode === "overwrite" && activePersona) {
      const updated: Persona = {
        ...activePersona,
        name: extracted.name || activePersona.name || "新自设",
        species: extracted.species || activePersona.species || "",
        description: extracted.description,
        updatedAt: now,
      };
      onSavePersona(updated);
      onSelectPersona(updated.id);
      onNotify?.(`已将 AI 生成档案写入当前身份「${updated.name}」！${costHint}`);
      onClose?.();
    } else {
      const created: Persona = {
        id: makeId("persona"),
        name: extracted.name || "新兽人自设",
        species: extracted.species || "",
        description: extracted.description,
        updatedAt: now,
      };
      onSavePersona(created);
      onSelectPersona(created.id);
      onNotify?.(`已新建并启用自设身份「${created.name}」！${costHint}`);
      onClose?.();
    }
  };

  return (
    <div
      data-persona-ai-helper="true"
      className="rounded-xl border p-3 space-y-2.5 text-xs anim-tab-in"
      style={{
        background: "var(--surface)",
        borderColor: "var(--accent-border)",
      }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold flex items-center gap-1.5">
            <Wand2 className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--accent)" }} />
            <span>AI 兽人自设 / 身份卡辅助生成</span>
          </div>
          <div className="text-[10.5px] mt-0.5 leading-relaxed" style={{ color: "var(--muted)" }}>
            内置泛用兽人建档规范：信息不足时最多问 3 个带选项的问题，说「随便」自动补全，实时流式展示生成过程。
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {turns.length > 0 && !isGenerating && (
            <button
              type="button"
              onClick={() => {
                setTurns([]);
                setErrorMsg(null);
              }}
              className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
              style={{ color: "var(--muted)" }}
              title="清空对话重新构思"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
              style={{ color: "var(--muted)" }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Model Picker + Max Tokens + Thinking Mode */}
      <div className="grid grid-cols-1 gap-2">
        <div className="space-y-1">
          <label className="text-[10.5px] font-medium block" style={{ color: "var(--text-2)" }}>
            选择生成模型（复用当前 API Key）
          </label>
          <select
            data-persona-ai-model="true"
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="atelier-input w-full px-2.5 py-1.5 text-[11px]"
          >
            {adaptiveModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.shortLabel}（{m.tag}）
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <label className="space-y-1">
            <span className="text-[10.5px] font-medium block" style={{ color: "var(--text-2)" }}>
              单次输出上限 (Max Tokens)
            </span>
            <select
              data-persona-max-tokens="true"
              value={maxTokens}
              onChange={(e) => setMaxTokens(Number(e.target.value) || 16384)}
              className="atelier-input w-full px-2 py-1.5 text-[11px]"
            >
              <option value={4096}>4,096（简短）</option>
              <option value={8192}>8,192（标准）</option>
              <option value={16384}>16,384（推荐 · 防截断）</option>
              <option value={32768}>32,768（超长 + 双版本关联）</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10.5px] font-medium block" style={{ color: "var(--text-2)" }}>
              模型思考模式
            </span>
            <select
              value={thinkingEffort}
              onChange={(e) =>
                setThinkingEffort(e.target.value as ApiPreset["thinkingEffort"])
              }
              className="atelier-input w-full px-2 py-1.5 text-[11px]"
            >
              <option value="off">关闭（快且不占输出额度）</option>
              <option value="low">轻度思考</option>
              <option value="medium">深度构思</option>
            </select>
          </label>
        </div>
      </div>

      {/* Worldview Mode Pills */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] font-medium" style={{ color: "var(--text-2)" }}>
            世界观模式
          </span>
          <span className="text-[10px] truncate" style={{ color: "var(--muted)" }}>
            {activeModeMeta.label}
          </span>
        </div>
        <div className="flex flex-wrap gap-1" data-persona-world-modes="true">
          {PERSONA_WORLD_MODES.map((m) => {
            const active = config.worldMode === m.id;
            const disabled = m.id === "current_card" && !currentCard;
            return (
              <button
                key={m.id}
                type="button"
                disabled={disabled}
                onClick={() => setConfig((prev) => ({ ...prev, worldMode: m.id }))}
                title={disabled ? "当前未打开角色卡" : m.desc}
                className="px-2 py-1 rounded-lg border text-[10.5px] font-medium cursor-pointer disabled:opacity-40 transition-colors"
                style={{
                  background: active ? "var(--accent)" : "var(--surface-2)",
                  borderColor: active ? "transparent" : "var(--border)",
                  color: active ? "#ffffff" : "var(--text-2)",
                }}
              >
                {m.shortLabel}
              </button>
            );
          })}
        </div>
        <div className="text-[10px] leading-relaxed" style={{ color: "var(--muted)" }}>
          {activeModeMeta.desc}
        </div>
        {config.worldMode === "custom_world" && (
          <input
            value={config.customWorldHint}
            onChange={(e) =>
              setConfig((prev) => ({ ...prev, customWorldHint: e.target.value }))
            }
            placeholder="指定任意世界观或题材（如：古风探案 / 奇幻魔法学院 / 赛博都市 / 星际佣兵）…"
            className="atelier-input w-full px-2.5 py-1.5 text-[11px]"
          />
        )}
      </div>

      {/* NSFW Generation Depth Tier Selector (纯净 / 轻暧昧 / 普通生成 / 中等生成 / 极端生成) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10.5px] font-medium" style={{ color: "var(--text-2)" }}>
            生成档位（字段深度）
          </span>
          <span className="text-[10px] truncate" style={{ color: "var(--muted)" }}>
            {activeTierMeta.label}
          </span>
        </div>
        <div className="flex flex-wrap gap-1" data-persona-nsfw-tiers="true">
          {PERSONA_NSFW_TIERS.map((tier) => {
            const active = config.nsfwTier === tier.id;
            return (
              <button
                key={tier.id}
                type="button"
                onClick={() => {
                  setConfig((prev) => ({ ...prev, nsfwTier: tier.id }));
                  if (tier.syncedRating !== contentRating) {
                    onChangeContentRating(tier.syncedRating);
                  }
                }}
                title={tier.desc}
                className="px-2 py-1 rounded-lg border text-[10.5px] font-medium cursor-pointer transition-colors"
                style={{
                  background: active
                    ? tier.caution
                      ? "#e11d48"
                      : tier.id === "medium" || tier.id === "normal"
                      ? "#d97706"
                      : "var(--accent)"
                    : "var(--surface-2)",
                  borderColor: active ? "transparent" : "var(--border)",
                  color: active ? "#ffffff" : "var(--text-2)",
                }}
              >
                {tier.shortLabel}
              </button>
            );
          })}
        </div>
        <div className="text-[10px] leading-relaxed" style={{ color: "var(--muted)" }}>
          {activeTierMeta.desc}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[10.5px] pt-0.5">
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={config.includeCompanions}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, includeCompanions: e.target.checked }))
              }
              className="accent-[var(--accent)]"
            />
            <span>含双版本关联人物</span>
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={config.skipQuestions}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, skipQuestions: e.target.checked }))
              }
              className="accent-[var(--accent)]"
            />
            <span>跳过追问直出</span>
          </label>
        </div>
      </div>

      {/* Quick Starter Chips (when empty) */}
      {turns.length === 0 && !isGenerating && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {[
            "银灰狼兽人，沉稳药师，外冷内热",
            "黑龙兽人，古风江湖游侠，其余你决定",
            "帮我随机生成一个有反差感的兽人自设",
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => handleSend(preset)}
              className="px-2 py-1 rounded-lg border text-[10.5px] cursor-pointer hover:border-[var(--accent)] transition-colors text-left"
              style={{
                background: "var(--surface-2)",
                borderColor: "var(--border)",
                color: "var(--text-2)",
              }}
            >
              <Sparkles className="w-2.5 h-2.5 inline mr-1" style={{ color: "var(--accent)" }} />
              {preset}
            </button>
          ))}
        </div>
      )}

      {/* Conversation & Live Streaming Output Window */}
      {(turns.length > 0 || isGenerating) && (
        <div
          data-persona-ai-stream="true"
          className="rounded-xl border p-2.5 space-y-2.5 max-h-[340px] overflow-y-auto"
          style={{
            background: "var(--surface-2)",
            borderColor: "var(--border)",
          }}
        >
          {turns.map((t, idx) => {
            const isUser = t.role === "user";
            const extracted = !isUser ? extractPersonaFromGeneratedText(t.content) : null;
            return (
              <div
                key={idx}
                className={`rounded-xl p-2.5 border space-y-2 ${
                  isUser ? "ml-5" : ""
                }`}
                style={{
                  background: isUser ? "var(--accent-soft)" : "var(--surface)",
                  borderColor: isUser ? "var(--accent-border)" : "var(--border)",
                }}
              >
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <span
                    className="font-semibold"
                    style={{ color: isUser ? "var(--accent)" : "var(--text)" }}
                  >
                    {isUser ? "你的需求" : "AI 自设生成助手"}
                  </span>
                  {!isUser && extracted?.name && (
                    <span
                      className="px-1.5 py-0.5 rounded-full font-mono text-[10px]"
                      style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                    >
                      已识别：{extracted.name}
                      {extracted.species ? ` · ${extracted.species}` : ""}
                    </span>
                  )}
                </div>

                <div
                  className="text-[11.5px] leading-relaxed whitespace-pre-wrap break-words"
                  style={{ color: "var(--text)" }}
                >
                  {t.content}
                </div>

                {!isUser && t.usage && (
                  <div>
                    <AiUsageBadge
                      usage={t.usage}
                      currency={displayCurrency}
                      rates={currencyRates}
                      compact
                    />
                  </div>
                )}

                {!isUser && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t" style={{ borderColor: "var(--border)" }}>
                    {activePersona && (
                      <button
                        type="button"
                        onClick={() => applyDraftToPersona(t.content, "overwrite")}
                        className="atelier-btn atelier-btn-primary px-2.5 py-1 text-[10.5px]"
                      >
                        <Check className="w-3 h-3" /> 写入当前身份（{activePersona.name}）
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => applyDraftToPersona(t.content, "create")}
                      className="atelier-btn px-2.5 py-1 text-[10.5px]"
                      style={{ borderColor: "var(--accent-border)", color: "var(--accent)" }}
                    >
                      <Plus className="w-3 h-3" /> 新建为独立自设
                    </button>
                    {idx === turns.length - 1 && (
                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() =>
                          handleSend("请从刚才中断或结尾处无缝继续补全剩余字段，不要重复已写好的前文。")
                        }
                        className="atelier-btn px-2 py-1 text-[10.5px]"
                        title="若感觉未写完，点此无缝续写剩余字段"
                      >
                        继续补全
                      </button>
                    )}
                    {turns.filter((x) => x.role === "assistant").length >= 2 &&
                      idx === turns.length - 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const merged = turns
                              .filter((x) => x.role === "assistant")
                              .map((x) => x.content)
                              .join("\n\n");
                            applyDraftToPersona(merged, activePersona ? "overwrite" : "create");
                          }}
                          className="atelier-btn px-2 py-1 text-[10.5px]"
                          style={{ borderColor: "var(--accent-border)", color: "var(--accent)" }}
                          title="将分段生成的多条 AI 回复合并为一整份完整档案并写入"
                        >
                          合并分段写入
                        </button>
                      )}
                    {!extracted?.looksCompleteProfile && (
                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() => handleSend("其余未定项都随便，由你决定，请直接生成完整人物档案。")}
                        className="atelier-btn px-2 py-1 text-[10.5px]"
                      >
                        随便，直接生成完整版
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Live Streaming Generation Progress & Process View */}
          {isGenerating && (
            <div
              data-persona-ai-live="true"
              className="rounded-xl p-2.5 border space-y-2 anim-msg-enter anim-streaming-glow"
              style={{
                background: "var(--surface)",
                borderColor: "var(--accent)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10.5px]">
                <span className="font-semibold inline-flex items-center gap-1.5">
                  <Loader2 className="w-3 h-3 animate-spin" style={{ color: "var(--accent)" }} />
                  <span>正在生成自设</span>
                  <span
                    className="font-mono text-[10px] px-1.5 py-0.5 rounded"
                    style={{ background: "var(--surface-2)", color: "var(--muted)" }}
                  >
                    {selectedModel.split("/").pop()}
                  </span>
                </span>
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono tabular-nums"
                  style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full animate-pulse"
                    style={{ background: "var(--accent)" }}
                  />
                  {liveText.length > 0
                    ? `流式输出中 · ${elapsedSec.toFixed(1)}s · ${liveText.length} 字`
                    : liveThinking.length > 0
                    ? `模型思考中 · ${elapsedSec.toFixed(1)}s · ${liveThinking.length} 字`
                    : `连接模型等待首字 · ${elapsedSec.toFixed(1)}s`}
                </span>
              </div>

              {liveThinking && (
                <div
                  className="rounded-lg border p-2 text-[10.5px]"
                  style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                >
                  <button
                    type="button"
                    onClick={() => setShowLiveThinking((v) => !v)}
                    className="w-full flex items-center justify-between cursor-pointer font-medium"
                    style={{ color: "var(--muted)" }}
                  >
                    <span className="inline-flex items-center gap-1">
                      <Brain className="w-3 h-3" style={{ color: "var(--accent)" }} />
                      实时思考过程（{liveThinking.length} 字）
                    </span>
                    {showLiveThinking ? (
                      <ChevronDown className="w-3 h-3" />
                    ) : (
                      <ChevronRight className="w-3 h-3" />
                    )}
                  </button>
                  {showLiveThinking && (
                    <div
                      className="mt-1.5 whitespace-pre-wrap max-h-28 overflow-y-auto leading-relaxed"
                      style={{ color: "var(--text-2)" }}
                    >
                      {liveThinking}
                    </div>
                  )}
                </div>
              )}

              {liveText ? (
                <div
                  className="text-[11.5px] leading-relaxed whitespace-pre-wrap break-words"
                  style={{ color: "var(--text)" }}
                >
                  {liveText}
                </div>
              ) : (
                <div className="space-y-1.5 py-1">
                  <div className="h-2.5 rounded-full anim-shimmer w-4/5" />
                  <div className="h-2.5 rounded-full anim-shimmer w-3/5" />
                </div>
              )}
            </div>
          )}

          <div ref={streamEndRef} />
        </div>
      )}

      {cumulativeUsage && (
        <AiUsageBadge
          usage={cumulativeUsage}
          passes={assistantTurns.length}
          currency={displayCurrency}
          rates={currencyRates}
          label="AI 自设生成累计消耗"
        />
      )}

      {errorMsg && (
        <div
          className="p-2 rounded-lg border text-[11px] flex items-start gap-1.5"
          style={{
            background: "rgba(225,29,72,0.08)",
            borderColor: "rgba(225,29,72,0.3)",
            color: "var(--danger)",
          }}
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span className="break-words">{errorMsg}</span>
        </div>
      )}

      {/* Input Composer */}
      <div className="flex items-end gap-1.5">
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder={
            turns.length === 0
              ? "说说想扮演什么兽人（如：黑豹/雪狼/龙人，性格、职业），或写「随便」…"
              : "回答 AI 的选项（如 1A 2随便 3B），或提出微调意见…"
          }
          className="atelier-input flex-1 px-2.5 py-1.5 text-[11.5px] leading-relaxed resize-none"
        />
        {isGenerating ? (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="atelier-btn px-2.5 py-2 text-[11px] shrink-0 tabular-nums"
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
            disabled={!input.trim()}
            onClick={() => handleSend()}
            className="atelier-btn atelier-btn-primary px-3 py-2 text-[11px] shrink-0"
          >
            <Send className="w-3 h-3" /> 发送
          </button>
        )}
      </div>
    </div>
  );
};
