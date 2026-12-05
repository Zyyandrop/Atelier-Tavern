import { useUiLanguage } from "./UiLanguage";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRightLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  HardDrive,
  Loader2,
  Play,
  FileText,
  Square,
  PenLine,
  X,
} from "lucide-react";
import type {
  ApiPreset,
  CharacterCard,
  CurrencyRates,
  DisplayCurrency,
  LorebookEntry,
  ModelPriceEntry,
} from "../types/models";
import { makeId } from "../db/database";
import {
  DEFAULT_CURRENCY_RATES,
  DEFAULT_MODEL_PRICE_TABLE,
  formatUsageBriefText,
} from "../engine/billing";
import {
  buildCardAndLorebooksFromMigration,
  migrateFurryBarWithAi,
  parseFurryBarRawOffline,
  type FbMigrationDraft,
} from "../engine/fb-migrator";
import {
  getAdaptiveModelsForPreset,
  LOCAL_OPEN_SOURCE_MODELS,
  PROVIDER_TEMPLATES,
} from "../engine/provider-catalog";
import { AiUsageBadge } from "./AiUsageBadge";

interface FbMigrateModalProps {
  open: boolean;
  apiPresets: ApiPreset[];
  activePresetId: string;
  workshopTag: string;
  displayCurrency?: DisplayCurrency;
  currencyRates?: CurrencyRates;
  modelPriceTable?: ModelPriceEntry[];
  onClose: () => void;
  onSaveApiPreset: (preset: ApiPreset) => void;
  onImportMigratedCard: (
    card: CharacterCard,
    lorebooks: LorebookEntry[],
    playNow: boolean
  ) => void;
  onNotify: (msg: string) => void;
}

export const FbMigrateModal: React.FC<FbMigrateModalProps> = ({
  open,
  apiPresets,
  activePresetId,
  workshopTag,
  displayCurrency = "CNY",
  currencyRates = DEFAULT_CURRENCY_RATES,
  modelPriceTable = DEFAULT_MODEL_PRICE_TABLE,
  onClose,
  onSaveApiPreset,
  onImportMigratedCard,
  onNotify,
}) => {
  const { t } = useUiLanguage();
  const [rawText, setRawText] = useState("");
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    activePresetId || apiPresets[0]?.id || ""
  );
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [showLocalGuide, setShowLocalGuide] = useState(false);
  const [running, setRunning] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [streamChars, setStreamChars] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [draft, setDraft] = useState<FbMigrationDraft | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const startedAtRef = useRef<number>(0);

  useEffect(() => {
    if (!open) return;
    if (!apiPresets.some((p) => p.id === selectedPresetId)) {
      setSelectedPresetId(activePresetId || apiPresets[0]?.id || "");
    }
  }, [open, activePresetId, apiPresets, selectedPresetId]);

  const chosenPreset = useMemo(
    () => apiPresets.find((p) => p.id === selectedPresetId) || apiPresets[0] || null,
    [apiPresets, selectedPresetId]
  );

  const adaptiveModels = useMemo(
    () => getAdaptiveModelsForPreset(chosenPreset),
    [chosenPreset]
  );

  useEffect(() => {
    if (chosenPreset) {
      setSelectedModel(chosenPreset.model || adaptiveModels[0]?.id || "");
    }
  }, [chosenPreset?.id]);

  useEffect(() => {
    if (!running) {
      setElapsedSec(0);
      return;
    }
    startedAtRef.current = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec((Date.now() - startedAtRef.current) / 1000);
    }, 100);
    return () => window.clearInterval(id);
  }, [running]);

  if (!open) return null;

  const handleAddLocalOllamaPreset = () => {
    const existing = apiPresets.find(
      (p) => p.providerId === "ollama_local" || p.baseUrl.includes("11434")
    );
    if (existing) {
      setSelectedPresetId(existing.id);
      setSelectedModel(existing.model || "qwen3:8b");
      onNotify(t("已切换到本地 Ollama。", "Switched to local Ollama."));
      return;
    }
    const tpl = PROVIDER_TEMPLATES.find((t) => t.id === "ollama_local")!;
    const created: ApiPreset = {
      id: makeId("api_ollama"),
      name: tpl.name,
      shortLabel: tpl.defaultShortLabel,
      note: tpl.desc,
      providerId: tpl.id,
      protocol: tpl.protocol,
      baseUrl: tpl.baseUrl,
      billingUrl: tpl.billingUrl,
      apiKey: "",
      model: tpl.defaultModel,
      temperature: 0.75,
      topP: 0.9,
      maxTokens: 8192,
      openRouterPureLock: false,
      openRouterProviders: [],
      enablePromptCaching: false,
      cacheTtl: "5m",
      thinkingEffort: "off",
      allowEnglishThinking: false,
      updatedAt: Date.now(),
    };
    onSaveApiPreset(created);
    setSelectedPresetId(created.id);
    setSelectedModel(created.model);
    onNotify(t("已添加本地 Ollama（127.0.0.1:11434）。", "Added local Ollama (127.0.0.1:11434)."));
  };

  const handleRunAiMigrate = async () => {
    if (!rawText.trim()) {
      setErrorMsg("请先将 FurryBar 角色卡内容粘贴到上方大文本框中。");
      return;
    }
    if (!chosenPreset) {
      setErrorMsg("未找到可用的 API 节点，请先在设置中配置或点「纯离线规则拆解」。");
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRunning(true);
    setErrorMsg(null);
    setStreamChars(0);
    setDraft(null);
    setStatusText(t("正在用 " + (selectedModel || chosenPreset.model) + " 转换 FurryBar 角色卡…", "Converting the FurryBar card with " + (selectedModel || chosenPreset.model) + "…"));

    try {
      const res = await migrateFurryBarWithAi({
        rawText,
        apiPreset: chosenPreset,
        overrideModelId: selectedModel || chosenPreset.model,
        overrideMaxTokens: 16384,
        priceTable: modelPriceTable,
        onProgress: (n) => setStreamChars(n),
        onStatus: (s) => setStatusText(s),
        signal: ctrl.signal,
      });
      setDraft(res);
      const brief = formatUsageBriefText(res.usage, displayCurrency, currencyRates);
      onNotify(brief ? `${res.summaryNote}（${brief}）` : res.summaryNote);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    } finally {
      abortRef.current = null;
      setRunning(false);
      setStatusText("");
    }
  };

  const handleOfflineMigrate = () => {
    if (!rawText.trim()) {
      setErrorMsg("请先粘贴 FurryBar 角色卡文本。");
      return;
    }
    setErrorMsg(null);
    const res = parseFurryBarRawOffline(rawText);
    setDraft(res);
    onNotify(res.summaryNote);
  };

  const handleCommitImport = (playNow: boolean) => {
    if (!draft) return;
    const { card, lorebooks } = buildCardAndLorebooksFromMigration(draft, workshopTag);
    onImportMigratedCard(card, lorebooks, playNow);
    setDraft(null);
    setRawText("");
    onClose();
  };

  return (
    <div
      className="modal-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 anim-fade-in"
      onClick={onClose}
    >
      <div
        data-fb-migrate-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="modal-surface editor-form w-full sm:max-w-[680px] max-h-[90vh] flex flex-col border overflow-hidden anim-sheet-up sm:anim-modal-pop"
        style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}
      >
        {/* Header */}
        <div
          className="px-4 sm:px-5 py-3.5 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <ArrowRightLeft className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} />
            <div className="min-w-0">
              <h3 className="t-title truncate">
                {t("从 FurryBar 迁移角色卡", "Import a card from FurryBar")}
              </h3>
              <p className="t-note truncate" style={{ color: "var(--muted)" }}>
                {t("粘贴原卡内容，转换成 AT 角色卡和世界书。", "Paste the original to create an AT card and lorebook.")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="modal-close" aria-label={t("关闭", "Close")}
            style={{ color: "var(--muted)" }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 t-note">
          {/* Step 1: One-shot Dump Textarea */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">
                1. 粘贴 FurryBar 原卡全部内容（支持混贴，无需手工分段）
              </span>
              <span className="t-meta" style={{ color: "var(--muted)" }}>
                已粘贴 {rawText.length.toLocaleString()} 字
              </span>
            </div>
            <textarea
              data-fb-raw-textarea="true"
              rows={7}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={t("粘贴 FurryBar 角色卡内容，包括开场白、回复格式和世界书。", "Paste the FurryBar card, including its opening, reply format, and lorebook.")}
              className="atelier-input w-full p-3 t-body"
            />
          </div>

          {/* Step 2: Engine / API / Local Open-Source Model Picker */}
          <div
            className="p-3 rounded-xl border space-y-2.5"
            style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                2. 选择适配引擎（支持已接入的任意 API 或本地开源模型）
              </span>
              <button
                type="button"
                data-toggle-local-models-btn="true"
                onClick={() => setShowLocalGuide((v) => !v)}
                className="inline-flex items-center gap-1 t-body font-medium cursor-pointer hover:underline"
                style={{ color: "var(--accent)" }}
              >
                <Download className="w-3 h-3" />
                {showLocalGuide ? "收起本地开源模型下载" : "下载本地开源模型（免费离线）▾"}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="t-meta" style={{ color: "var(--muted)" }}>
                  选择 API 节点（OpenRouter / 国内 Coding Plan / DeepSeek / 本地 Ollama）
                </span>
                <select
                  data-fb-preset-select="true"
                  value={selectedPresetId}
                  onChange={(e) => setSelectedPresetId(e.target.value)}
                  className="atelier-input w-full px-2.5 py-1.5 t-body"
                >
                  {apiPresets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}（{p.shortLabel || p.model}）
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="t-meta" style={{ color: "var(--muted)" }}>
                  选择该节点提供的模型
                </span>
                <select
                  data-fb-model-select="true"
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="atelier-input w-full px-2.5 py-1.5 t-body"
                >
                  {adaptiveModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.shortLabel}（{m.tag} · {m.id}）
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Downloadable Local Open-Source Models Panel */}
            {showLocalGuide && (
              <div
                data-local-models-drawer="true"
                className="p-3 rounded-xl border space-y-2.5 anim-tab-in"
                style={{ background: "var(--surface)", borderColor: "var(--accent-border)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                    <span>本地开源模型下载与接入指南（零 API 费 · 完全离线）</span>
                  </div>
                  <button
                    type="button"
                    data-add-ollama-btn="true"
                    onClick={handleAddLocalOllamaPreset}
                    className="atelier-btn px-2.5 py-1 t-body"
                    style={{ borderColor: "var(--accent-border)", color: "var(--accent)" }}
                  >
                    {t("添加 Ollama", "Add Ollama")}
                  </button>
                </div>

                <div className="flex flex-wrap gap-2 t-note">
                  <a
                    href="https://ollama.com/download"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="atelier-btn px-2.5 py-1 t-body"
                  >
                    <Download className="w-3 h-3" /> 下载 Ollama（Win/Mac/Linux）
                    <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                  </a>
                  <a
                    href="https://lmstudio.ai/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="atelier-btn px-2.5 py-1 t-body"
                  >
                    <Download className="w-3 h-3" />
 {t("下载 LM Studio", "Download LM Studio")}
                    <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                  </a>
                </div>

                <div className="space-y-1.5">
                  {LOCAL_OPEN_SOURCE_MODELS.map((m) => (
                    <div
                      key={m.id}
                      className="p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold t-note">{m.name}</span>
                          {m.recommended && (
                            <span
                              className="t-meta px-1.5 py-0.2 rounded-full"
                              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                            >
                              推荐
                            </span>
                          )}
                          <span className="t-meta" style={{ color: "var(--muted)" }}>
                            {m.sizeHint} · {m.vramHint}
                          </span>
                        </div>
                        <div className="t-meta" style={{ color: "var(--text-2)" }}>
                          {m.desc}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(m.ollamaCommand).catch(() => {});
                            setCopiedCmd(m.id);
                            setTimeout(() => setCopiedCmd(null), 1800);
                            onNotify(`已复制拉取命令：${m.ollamaCommand}`);
                          }}
                          className="atelier-btn px-2 py-1 t-body"
                        >
                          {copiedCmd === m.id ? (
                            <>
                              <Check className="w-3 h-3" /> 已复制
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" /> {m.ollamaCommand}
                            </>
                          )}
                        </button>
                        <a
                          href={m.ggufUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="atelier-btn px-2 py-1 t-body"
                          style={{ color: "var(--accent)", borderColor: "var(--accent-border)" }}
                          title="下载 GGUF 开源权重（支持手机端 PocketPal / ChatterUI / Termux llama.cpp）"
                        >
                          GGUF <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="t-meta" style={{ color: "var(--muted)" }}>
                  提示：电脑运行 Ollama 后（若手机局域网连电脑，可在设置里把 Base URL 改为 `http://电脑局域网IP:11434/v1`），即可零费用离线拆卡与聊天。
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {running ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="atelier-btn px-3.5 py-2 t-body"
                  style={{
                    background: "rgba(225,29,72,0.12)",
                    borderColor: "rgba(225,29,72,0.3)",
                    color: "var(--danger)",
                  }}
                >
                  <Square className="w-3.5 h-3.5 fill-current" /> 停止（{elapsedSec.toFixed(1)}s · {streamChars} 字）
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    data-fb-ai-migrate-btn="true"
                    disabled={!rawText.trim()}
                    onClick={handleRunAiMigrate}
                    className="atelier-btn atelier-btn-primary px-4 py-2 t-body"
                  >
                    <PenLine className="w-3.5 h-3.5" />
 {t("AI 润色与适配", "AI polish and adaptation")}
                  </button>
                  <button
                    type="button"
                    data-fb-offline-migrate-btn="true"
                    disabled={!rawText.trim()}
                    onClick={handleOfflineMigrate}
                    className="atelier-btn px-3.5 py-2 t-body"
                    style={{ borderColor: "var(--accent-border)", color: "var(--accent)" }}
                  >
                    <FileText className="w-3.5 h-3.5" />
 {t("离线转换", "Convert offline")}
                  </button>
                </>
              )}
            </div>

            {running && (
              <div className="flex items-center gap-2 t-note" style={{ color: "var(--accent)" }}>
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>
                  {statusText}（耗时 {elapsedSec.toFixed(1)}s · 已接收 {streamChars} 字）
                </span>
              </div>
            )}
          </div>

          {errorMsg && (
            <div
              className="p-2.5 rounded-xl border flex items-start gap-2 t-note"
              style={{
                background: "rgba(225,29,72,0.08)",
                borderColor: "rgba(225,29,72,0.3)",
                color: "var(--danger)",
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Step 3: Migration Preview */}
          {draft && (
            <div
              data-fb-draft-preview="true"
              className="p-3.5 rounded-2xl border space-y-3 anim-tab-in"
              style={{ background: "var(--surface-2)", borderColor: "var(--accent-border)" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold flex items-center gap-1.5" style={{ color: "var(--success)" }}>
                  <Check className="w-4 h-4" />
                  <span>适配就绪：{draft.name}</span>
                  <span
                    className="t-meta px-1.5 py-0.5 rounded-full font-normal"
                    style={{ background: "var(--surface)", color: "var(--text-2)" }}
                  >
                    {draft.species}
                  </span>
                </div>
                <span className="t-meta" style={{ color: "var(--muted)" }}>
                  {draft.method === "ai" ? "AI 智能适配" : "本地规则拆解"}
                </span>
              </div>

              <div className="t-note" style={{ color: "var(--text-2)" }}>
                {draft.summaryNote}
              </div>

              {draft.usage && (
                <AiUsageBadge
                  usage={draft.usage}
                  currency={displayCurrency}
                  rates={currencyRates}
                  label="本次 FB 迁移 AI 消耗"
                />
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center t-meta-detail">
                <div className="p-2 rounded-xl border" style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
                  <div className="font-bold">{draft.firstMes.length}</div>
                  <div className="t-meta" style={{ color: "var(--muted)" }}>开场白字数</div>
                </div>
                <div className="p-2 rounded-xl border" style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
                  <div className="font-bold">{draft.responseFormat.length}</div>
                  <div className="t-meta" style={{ color: "var(--muted)" }}>回复格式字数</div>
                </div>
                <div className="p-2 rounded-xl border" style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
                  <div className="font-bold">{draft.freeModeRules.length}</div>
                  <div className="t-meta" style={{ color: "var(--muted)" }}>自由模式字数</div>
                </div>
                <div className="p-2 rounded-xl border" style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
                  <div className="font-bold" style={{ color: "var(--accent)" }}>
                    {draft.lorebooks.length} 条
                  </div>
                  <div className="t-meta" style={{ color: "var(--muted)" }}>拆分世界书</div>
                </div>
              </div>

              {draft.lorebooks.length > 0 && (
                <div className="flex flex-wrap gap-1 t-meta">
                  {draft.lorebooks.slice(0, 12).map((lb, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded-full border"
                      style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                    >
                      {lb.title}
                    </span>
                  ))}
                  {draft.lorebooks.length > 12 && (
                    <span className="px-2 py-0.5 t-meta" style={{ color: "var(--muted)" }}>
                      +{draft.lorebooks.length - 12} 条…
                    </span>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  data-fb-import-edit-btn="true"
                  onClick={() => handleCommitImport(false)}
                  className="atelier-btn px-3.5 py-2 t-body"
                >
                  导入并去创作站微调
                </button>
                <button
                  type="button"
                  data-fb-import-play-btn="true"
                  onClick={() => handleCommitImport(true)}
                  className="atelier-btn atelier-btn-primary px-4 py-2 t-body"
                >
                  <Play className="w-3.5 h-3.5 fill-current" /> 导入并立即开玩
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
