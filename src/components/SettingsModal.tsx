import { AlignLeft } from "lucide-react";
import { useUiLanguage } from "./UiLanguage";
import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Database,
  Download,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import type {
  ApiPreset,
  ReadingPreferences,
  ApiProtocol,
  CacheTtl,
  ContentRating,
  CurrencyRates,
  DiscoverFilterConfig,
  DisplayCurrency,
  ModelPriceEntry,
  SmallModelHelperConfig,
  SmallModelMode,
  ThinkingEffort,
} from "../types/models";
import { makeId } from "../db/database";
import { APP_VERSION } from "../version";
import { AtelierSelect } from "./AtelierSelect";
import { exportFullBackup, importFullBackup, type FullBackupPayload } from "../db/backup";
import {
  fetchFilterConfig,
  fetchOpenRouterCredits,
  fetchOpenRouterModels,
  fetchProviderModels,
  fileInputAccept,
  saveFileOnDevice,
  saveFilterConfig,
  verifyChubApiKey,
  type OpenRouterCreditsInfo,
  type RemoteOpenRouterModel,
} from "../engine/platform-http";
import {
  DEFAULT_LOCAL_NSFW_AVOID_LIST,
  formatFilterTagWithZh,
} from "../engine/content-rating";
import {
  detectProviderTemplate,
  getAdaptiveModelsForPreset,
  presetNeedsApiKey,
  presetSupportsGeminiFlex,
  PROVIDER_TEMPLATES,
  type ProviderTemplate,
} from "../engine/provider-catalog";
import {
  DEFAULT_CURRENCY_RATES,
  DEFAULT_MODEL_PRICE_TABLE,
  formatMoney,
  isOpenRouterPreset,
  OPENROUTER_RP_MODELS,
  resolveProviderBillingInfo,
} from "../engine/billing";

export type SettingsTab = "api" | "filter" | "backup" | "reading";

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  reading: ReadingPreferences;
  onUpdateReading: (patch: Partial<ReadingPreferences>) => void;
  apiPresets: ApiPreset[];
  activePresetId: string;
  allowEnglishThinkingGlobal: boolean;
  displayCurrency: DisplayCurrency;
  currencyRates: CurrencyRates;
  showMessageCostBar: boolean;
  modelPriceTable: ModelPriceEntry[];
  smallModelConfig: SmallModelHelperConfig;
  contentRating?: ContentRating;
  onChangeContentRating?: (rating: ContentRating) => void;
  openRouterCredits: OpenRouterCreditsInfo | null;
  onSyncActiveCredits?: (credits: OpenRouterCreditsInfo | null) => void;
  onUpdateSmallModelConfig: (patch: Partial<SmallModelHelperConfig>) => void;
  onClose: () => void;
  onSaveApiPreset: (preset: ApiPreset) => void;
  onDeleteApiPreset: (id: string) => void;
  onSelectApiPreset: (id: string) => void;
  onToggleGlobalEnglishThinking: (val: boolean) => void;
  onUpdateBillingSettings: (patch: {
    displayCurrency?: DisplayCurrency;
    currencyRates?: CurrencyRates;
    showMessageCostBar?: boolean;
    modelPriceTable?: ModelPriceEntry[];
  }) => void;
  onBackupImported: () => void;
  onNotify: (msg: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = "api",
  reading,
  onUpdateReading,
  apiPresets,
  activePresetId,
  allowEnglishThinkingGlobal,
  displayCurrency,
  currencyRates,
  showMessageCostBar,
  modelPriceTable,
  smallModelConfig,
  contentRating = "12+",
  onChangeContentRating,
  openRouterCredits,
  onSyncActiveCredits,
  onUpdateSmallModelConfig,
  onClose,
  onSaveApiPreset,
  onDeleteApiPreset,
  onSelectApiPreset,
  onToggleGlobalEnglishThinking,
  onUpdateBillingSettings,
  onBackupImported,
  onNotify,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const { t, language, setLanguage } = useUiLanguage();
  const [editingId, setEditingId] = useState<string>(activePresetId);
  const [newProvider, setNewProvider] = useState("");
  const [showPriceTable, setShowPriceTable] = useState(false);
  const [presetCredits, setPresetCredits] = useState<OpenRouterCreditsInfo | null>(
    openRouterCredits
  );
  const [checkingCredits, setCheckingCredits] = useState(false);
  const [remoteModels, setRemoteModels] = useState<RemoteOpenRouterModel[]>([]);
  const [loadingRemoteModels, setLoadingRemoteModels] = useState(false);
  const [fetchingCustomModels, setFetchingCustomModels] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [showRemoteCatalog, setShowRemoteCatalog] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<{
    kind: "ok" | "warn" | "idle";
    text: string;
  }>({ kind: "idle", text: "" });
  const [submittingApi, setSubmittingApi] = useState(false);
  const [filterCfg, setFilterCfg] = useState<DiscoverFilterConfig | null>(null);
  const [newBanWord, setNewBanWord] = useState("");
  const [newAvoidWord, setNewAvoidWord] = useState("");
  const [verifyingChub, setVerifyingChub] = useState(false);
  const [chubVerifyMsg, setChubVerifyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingFilter, setSavingFilter] = useState(false);
  const savedNsfwLock = useRef<boolean | undefined>(undefined);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setEditingId(activePresetId || apiPresets[0]?.id || "");
      fetchFilterConfig()
        .then((cfg) => {
          savedNsfwLock.current = cfg.blockNsfw;
          setFilterCfg(cfg);
        })
        .catch(() => {});
    }
  }, [open, initialTab, activePresetId, apiPresets]);

  const currentPreset =
    apiPresets.find((p) => p.id === editingId) || apiPresets[0] || null;
  const currentPresetIsOR = isOpenRouterPreset(currentPreset);
  const currentBillingInfo = resolveProviderBillingInfo(currentPreset);

  const loadPresetCredits = async (preset: ApiPreset | null) => {
    if (!preset || !isOpenRouterPreset(preset) || !preset.apiKey.trim()) {
      setPresetCredits(null);
      return;
    }
    setCheckingCredits(true);
    try {
      const info = await fetchOpenRouterCredits(preset.apiKey);
      setPresetCredits(info);
      if (preset.id === activePresetId && onSyncActiveCredits) {
        onSyncActiveCredits(info);
      }
    } finally {
      setCheckingCredits(false);
    }
  };

  useEffect(() => {
    if (!open || tab !== "api") return;
    if (currentPreset && currentPreset.id === activePresetId && openRouterCredits) {
      setPresetCredits(openRouterCredits);
    }
    if (currentPreset && isOpenRouterPreset(currentPreset) && currentPreset.apiKey.trim()) {
      loadPresetCredits(currentPreset);
    } else {
      setPresetCredits(null);
    }
  }, [open, tab, currentPreset?.id, currentPreset?.apiKey, currentPreset?.protocol, currentPreset?.baseUrl]);

  if (!open) return null;

  const handleSubmitAndVerifyApi = async () => {
    if (!currentPreset) return;
    setSubmittingApi(true);
    setSubmitStatus({ kind: "idle", text: "" });
    try {
      const cleanedKey = currentPreset.apiKey.trim();
      const updated: ApiPreset = {
        ...currentPreset,
        apiKey: cleanedKey,
        baseUrl: currentPreset.baseUrl.trim(),
        model: currentPreset.model.trim() || "anthropic/claude-opus-4.6",
        updatedAt: Date.now(),
      };
      onSaveApiPreset(updated);
      onSelectApiPreset(updated.id);

      if (!cleanedKey && presetNeedsApiKey(updated)) {
        const tpl = detectProviderTemplate(updated);
        setSubmitStatus({
          kind: "warn",
          text: `配置已保存，但尚未填写 API Key（${tpl?.keyHint || "请粘贴对应平台 Key"}）`,
        });
        onNotify(`配置已保存，请记得填入 ${tpl?.shortName || updated.name} 的 API Key。`);
        return;
      }

      if (isOpenRouterPreset(updated)) {
        const info = await fetchOpenRouterCredits(cleanedKey);
        if (info) {
          setPresetCredits(info);
          onSyncActiveCredits?.(info);
          const balStr = formatMoney(info.remainingUsd, displayCurrency, currencyRates, {
            compact: true,
          });
          setSubmitStatus({
            kind: "ok",
            text: `已保存并验证通过 · 当前余额 ${balStr} · 调用模型：${updated.shortLabel || updated.model}`,
          });
          onNotify(t("已连接 OpenRouter，余额 " + (balStr) + "。", "Connected to OpenRouter. Balance: " + (balStr) + "."));
        } else {
          setSubmitStatus({
            kind: "warn",
            text: "已保存到本地，但余额校验未返回结果（请核对 Key 是否正确或网络是否可达 OpenRouter）",
          });
          onNotify("已保存到本地（未能读取 OpenRouter 余额，请核对 Key 或网络）。");
        }
      } else {
        const probe = await fetchProviderModels(updated);
        if (probe.ok && probe.models.length > 0) {
          onSaveApiPreset({
            ...updated,
            cachedModels: probe.models,
            updatedAt: Date.now(),
          });
          setSubmitStatus({
            kind: "ok",
            text: `已连接验证通过（实时发现 ${probe.models.length} 个可用模型）· 当前调用：${updated.model}`,
          });
          onNotify(t("已验证 " + (updated.name) + "，加载 " + (probe.models.length) + " 个模型。", "Verified " + (updated.name) + " and loaded " + (probe.models.length) + " models."));
        } else {
          setSubmitStatus({
            kind: "ok",
            text: `已保存并启用「${updated.name}」· 当前调用模型：${updated.model}`,
          });
          onNotify(`已保存并启用节点：${updated.name}`);
        }
      }
    } finally {
      setSubmittingApi(false);
    }
  };

  const handleLoadRemoteCatalog = async () => {
    setShowRemoteCatalog(true);
    if (remoteModels.length > 0) return;
    setLoadingRemoteModels(true);
    try {
      const list = await fetchOpenRouterModels();
      setRemoteModels(list);
    } finally {
      setLoadingRemoteModels(false);
    }
  };

  const filteredRemoteModels = modelSearch.trim()
    ? remoteModels
        .filter((m) =>
          `${m.id} ${m.name}`.toLowerCase().includes(modelSearch.trim().toLowerCase())
        )
        .slice(0, 30)
    : remoteModels.slice(0, 20);

  const handleQuickAddProvider = (tpl: ProviderTemplate) => {
    const existing = apiPresets.find((p) => {
      if (p.providerId === tpl.id) return true;
      if (tpl.id === "openrouter") return false;
      try {
        return p.baseUrl.toLowerCase().includes(new URL(tpl.baseUrl).hostname.toLowerCase());
      } catch {
        return false;
      }
    });
    if (existing) {
      setEditingId(existing.id);
      onSelectApiPreset(existing.id);
      onNotify(`已切换到已配置的「${existing.name}」节点`);
      return;
    }
    const created: ApiPreset = {
      id: makeId(`api_${tpl.id}`),
      name: tpl.name,
      shortLabel: tpl.defaultShortLabel,
      note: tpl.desc,
      providerId: tpl.id,
      protocol: tpl.protocol,
      baseUrl: tpl.baseUrl,
      billingUrl: tpl.billingUrl,
      apiKey: "",
      model: tpl.defaultModel,
      temperature: 0.85,
      topP: 0.95,
      maxTokens: 8192,
      openRouterPureLock: false,
      openRouterProviders: tpl.id === "openrouter" ? ["Google", "Amazon Bedrock", "Anthropic"] : [],
      enablePromptCaching: tpl.id === "openrouter" || tpl.id === "anthropic_official",
      cacheTtl: "5m",
      thinkingEffort: "off",
      allowEnglishThinking: false,
      enableWebSearch: false,
      enableToolCalling: false,
      enableGeminiFlex: false,
      updatedAt: Date.now(),
    };
    onSaveApiPreset(created);
    onSelectApiPreset(created.id);
    setEditingId(created.id);
    onNotify(
      tpl.requiresKey
        ? t("已添加「" + (tpl.name) + "」，请填入 API 密钥。", "Added “" + (tpl.name) + "”. Enter your API key to connect.")
        : t("已添加本地接口「" + (tpl.name) + "」。", "Added local endpoint “" + (tpl.name) + "”.")
    );
  };

  const handleFetchProviderModels = async () => {
    if (!currentPreset) return;
    setFetchingCustomModels(true);
    try {
      const res = await fetchProviderModels(currentPreset);
      if (res.ok && res.models.length > 0) {
        onSaveApiPreset({
          ...currentPreset,
          cachedModels: res.models,
          updatedAt: Date.now(),
        });
        onNotify(t("已加载 " + (res.models.length) + " 个模型。", "Loaded " + (res.models.length) + " models."));
      } else {
        onNotify(res.error || "该接口暂未返回模型列表，可直接点选下方预设或手填模型 ID。");
      }
    } finally {
      setFetchingCustomModels(false);
    }
  };

  const handleCreatePreset = () => {
    const next: ApiPreset = {
      id: makeId("api"),
      name: "新 API 节点预设",
      protocol: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
      apiKey: "",
      model: "anthropic/claude-sonnet-4",
      temperature: 0.85,
      topP: 0.95,
      maxTokens: 8192,
      openRouterPureLock: true,
      openRouterProviders: ["Amazon Bedrock", "Google Vertex"],
      enablePromptCaching: true,
      cacheTtl: "5m",
      thinkingEffort: "medium",
      allowEnglishThinking: true,
      enableWebSearch: false,
      enableToolCalling: false,
      enableGeminiFlex: false,
      updatedAt: Date.now(),
    };
    onSaveApiPreset(next);
    setEditingId(next.id);
    onSelectApiPreset(next.id);
  };

  const handleSaveFilter = async (next: DiscoverFilterConfig) => {
    setFilterCfg(next);
    setSavingFilter(true);
    try {
      const saved = await saveFilterConfig(next);
      const lockChanged = savedNsfwLock.current !== undefined && savedNsfwLock.current !== saved.blockNsfw;
      savedNsfwLock.current = saved.blockNsfw;
      setFilterCfg(saved);
      // Saving a source key or another filter must preserve the selected rating.
      if (lockChanged && onChangeContentRating) {
        if (!saved.blockNsfw && (contentRating === "12+" || contentRating === "16+")) {
          onChangeContentRating("18+");
        } else if (saved.blockNsfw && (contentRating === "18+" || contentRating === "18+_intense")) {
          onChangeContentRating("12+");
        }
      }
      onNotify(
        !lockChanged
          ? "广场筛选已保存，缓存已刷新。"
          : saved.blockNsfw
          ? "净网与 Furry 过滤规则已保存（已锁定全年龄，缓存已刷新）。"
          : t("已开启 18+ 卡片并刷新广场。", "Enabled 18+ cards and refreshed Discover.")
      );
    } finally {
      setSavingFilter(false);
    }
  };

  const handleExportBackup = async () => {
    try {
      const payload = await exportFullBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const filename = `atelier-tavern-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const saved = await saveFileOnDevice(blob, filename);
      onNotify(
        saved.native
          ? `已保存完整备份包至手机「${saved.savedPath}」（含角色卡、图片、对话树与配置）。`
          : "已导出完整本地 JSON 备份包（含角色卡、内嵌图片、对话树与配置）。"
      );
    } catch (err: unknown) {
      onNotify(`备份导出失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as FullBackupPayload;
      const stats = await importFullBackup(parsed);
      onBackupImported();
      onNotify(
        `备份恢复成功：${stats.cards} 张角色卡、${stats.sessions} 个会话、${stats.messages} 条消息。`
      );
    } catch (err: unknown) {
      onNotify(`备份恢复失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <div
      className="modal-overlay fixed inset-0 z-50 flex items-center justify-center p-4 anim-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="modal-surface w-full max-w-[780px] max-h-[88dvh] flex flex-col border overflow-hidden anim-modal-pop"
        style={{ background: "var(--surface)", borderColor: "var(--border)" }}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: "var(--border)" }}
        >
          <div>
            <h2 className="t-title flex items-center gap-2">
              <span>{t("设置", "Settings")}</span>
              <span
                className="t-meta px-1.5 py-0.5 rounded-md border"
                style={{
                  background: "var(--surface-2)",
                  borderColor: "var(--border)",
                  color: "var(--muted)",
                }}
              >
                v{APP_VERSION}
              </span>
            </h2>
            <p className="t-note" style={{ color: "var(--muted)" }}>
              {t("所有配置仅保存在本地浏览器 IndexedDB 与本机后端配置文件中", "Settings are stored locally on this device.")}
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

        <label className="flex items-center justify-between gap-3 px-5 py-2 border-b t-note shrink-0"
          style={{ borderColor: "var(--border)" }}>
          {t("界面语言", "Interface language")}
          <select className="atelier-input px-2 py-1" value={language}
            onChange={(event) => setLanguage(event.currentTarget.value === "en" ? "en" : "zh-CN")}>
            <option value="zh-CN">简体中文</option>
            <option value="en">English</option>
          </select>
        </label>

        <div className="flex min-h-0 flex-1 flex-col sm:grid sm:grid-cols-[10rem_minmax(0,1fr)]">
          <nav aria-label={t("设置分组", "Settings sections")} className="grid shrink-0 grid-cols-4 whitespace-nowrap border-b border-[var(--border)] px-1 sm:flex sm:flex-col sm:border-b-0 sm:border-r sm:px-2 sm:py-3">
            {([
              ["api", t("API 与计费", "API & billing"), Sliders],
              ["reading", t("阅读", "Reading"), AlignLeft],
              ["filter", t("筛选与翻译", "Filtering & translation"), ShieldCheck],
              ["backup", t("备份与局域网", "Backups & LAN"), Database],
            ] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" className="settings-choice" aria-pressed={tab === id}
                onClick={() => setTab(id)}>
                <Icon className="hidden h-4 w-4 shrink-0 sm:block" /> {label}
              </button>
            ))}
          </nav>
          <div className="settings-content min-h-0 flex-1 overflow-y-auto p-4 sm:p-5" data-settings-section={tab}>
            <header className="mb-4 border-b border-[var(--border)] pb-3">
              <h3 className="t-title">{{
                api: t("API 与计费", "API & billing"), reading: t("阅读", "Reading"),
                filter: t("筛选与翻译", "Filtering & translation"), backup: t("备份与局域网", "Backups & LAN"),
              }[tab]}</h3>
              <p className="t-note text-[var(--muted)]">{{
                api: t("管理模型接口、密钥和余额。", "Manage model endpoints, keys, and balances."),
                reading: t("调整聊天正文的字体、字号和行宽。", "Set the font, text size, and line width for chats."),
                filter: t("设置广场过滤和自动翻译。", "Choose Discover filters and automatic translation."),
                backup: t("备份本机资料，或从同一局域网访问。", "Back up local data or connect over your local network."),
              }[tab]}</p>
            </header>
          {tab === "reading" && (
            <section aria-label={t("阅读设置", "Reading settings")} className="space-y-4">
              <h3 className="t-title">{t("聊天正文", "Chat text")}</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="flex min-w-0 flex-col gap-1">
                  <span>{t("正文字体", "Font")}</span>
                  <select className="atelier-input min-h-10 px-2 py-1.5" value={reading.readingFont}
                    onChange={event => onUpdateReading({ readingFont: event.currentTarget.value as ReadingPreferences["readingFont"] })}>
                    <option value="serif">{t("宋体", "Serif")}</option>
                    <option value="wenkai">{t("文楷", "WenKai")}</option>
                    <option value="sans">{t("黑体", "Sans serif")}</option>
                  </select>
                </label>
                <label className="flex min-w-0 flex-col gap-1">
                  <span>{t("正文字号", "Text size")}</span>
                  <select className="atelier-input min-h-10 px-2 py-1.5" value={reading.readingSize}
                    onChange={event => onUpdateReading({ readingSize: Number(event.currentTarget.value) as ReadingPreferences["readingSize"] })}>
                    <option value={16}>{t("小 · 16", "Small · 16")}</option>
                    <option value={17}>{t("中 · 17", "Medium · 17")}</option>
                    <option value={18.5}>{t("大 · 18.5", "Large · 18.5")}</option>
                    <option value={20}>{t("特大 · 20", "Extra large · 20")}</option>
                  </select>
                </label>
                <label className="flex min-w-0 flex-col gap-1">
                  <span>{t("正文行宽", "Line width")}</span>
                  <select className="atelier-input min-h-10 px-2 py-1.5" value={reading.readingWidth}
                    onChange={event => onUpdateReading({ readingWidth: Number(event.currentTarget.value) as ReadingPreferences["readingWidth"] })}>
                    <option value={34}>{t("窄 · 34em", "Narrow · 34em")}</option>
                    <option value={38}>{t("中 · 38em", "Medium · 38em")}</option>
                    <option value={46}>{t("宽 · 46em", "Wide · 46em")}</option>
                  </select>
                </label>
              </div>
              <div className="px-4 py-4 rounded-lg bg-[var(--surface-2)]">
                <p className="t-meta mb-2 text-[var(--muted)]">{t("预览", "Preview")}</p>
                <div className="chat-reading-column novel-prose mx-auto">
                  <p>{t("雨停了。邮差推开窗，听见末班渡船的铃声越过了堤岸。",
                    "The rain had stopped. The postman opened the window and heard the last ferry’s bell carry over the seawall.")}</p>
                </div>
              </div>
            </section>
          )}
          {/* API TAB */}
          {tab === "api" && (
            <div className="space-y-4">
              {/* One-Tap Quick Connect Bar for Domestic Coding Plans / DeepSeek / Local Ollama */}
              <div
                data-quick-provider-grid="true"
                className="p-3 rounded-2xl border space-y-2"
                style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="t-title">
                    {t("快速接入", "Quick setup")}
                  </span>
                  <span className="t-meta" style={{ color: "var(--muted)" }}>
                    内置仅为快捷模型 ID 菜单（需填对应平台 API Key 或连本地 Ollama 才能调用）；填完点「保存并验证连接」可实时拉取账号最新全部模型
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {PROVIDER_TEMPLATES.map((tpl) => {
                    const activeTpl = detectProviderTemplate(currentPreset)?.id === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        data-quick-provider={tpl.id}
                        onClick={() => handleQuickAddProvider(tpl)}
                        className="px-2.5 py-2 rounded-xl border text-left cursor-pointer anim-press flex flex-col items-start gap-1 min-w-0"
                        style={{
                          background: activeTpl ? "var(--accent-soft)" : "var(--surface)",
                          borderColor: activeTpl ? "var(--accent)" : "var(--border)",
                          color: activeTpl ? "var(--accent)" : "var(--text)",
                        }}
                        title={tpl.desc}
                      >
                        <span className="t-meta font-semibold w-full truncate">
                          {tpl.shortName}
                        </span>
                        <span
                          className="t-meta px-1.5 py-0.5 rounded-full"
                          style={{
                            background:
                              tpl.region === "local"
                                ? "rgba(16,185,129,0.12)"
                                : "var(--surface-2)",
                            color:
                              tpl.region === "local" ? "var(--success)" : "var(--muted)",
                          }}
                        >
                          {tpl.badge}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Preset List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="t-title">节点预设</span>
                  <button
                    type="button"
                    onClick={handleCreatePreset}
                    className="inline-flex items-center gap-1 t-body cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    <Plus className="w-3 h-3" /> 新增
                  </button>
                </div>
                {apiPresets.map((p) => {
                  const isEditing = p.id === currentPreset?.id;
                  const isActive = p.id === activePresetId;
                  return (
                    <div
                      key={p.id}
                      onClick={() => setEditingId(p.id)}
                      className="p-2.5 rounded-xl border cursor-pointer space-y-1"
                      style={{
                        background: isEditing ? "var(--accent-soft)" : "var(--surface-2)",
                        borderColor: isEditing ? "var(--accent-border)" : "var(--border)",
                      }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="t-note font-medium truncate">{p.name}</span>
                        {isActive && (
                          <span
                            className="t-meta px-1.5 py-0.5 rounded-full shrink-0"
                            style={{ background: "var(--accent)", color: "#fff" }}
                          >
                            当前
                          </span>
                        )}
                      </div>
                      <div className="t-meta truncate" style={{ color: "var(--muted)" }}>
                        {p.protocol.toUpperCase()} · {p.model}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Preset Editor */}
              {currentPreset && (
                <div className="md:col-span-2 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      value={currentPreset.name}
                      onChange={(e) =>
                        onSaveApiPreset({
                          ...currentPreset,
                          name: e.target.value,
                          updatedAt: Date.now(),
                        })
                      }
                      className="atelier-input flex-1 px-3 py-1.5 t-body font-semibold"
                    />
                    {currentPreset.id !== activePresetId && (
                      <button
                        type="button"
                        onClick={() => onSelectApiPreset(currentPreset.id)}
                        className="atelier-btn atelier-btn-primary px-3 py-1.5 t-body"
                      >
                        <Check className="w-3.5 h-3.5" /> 启用此节点
                      </button>
                    )}
                    {apiPresets.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteApiPreset(currentPreset.id)}
                        className="atelier-btn px-2 py-1.5"
                        style={{ color: "var(--danger)" }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 t-note">
                    <label className="space-y-1">
                      <span className="t-note" style={{ color: "var(--muted)" }}>
                        接口协议
                      </span>
                      <AtelierSelect<ApiProtocol>
                        title="选择接口协议"
                        dataTestId="protocol"
                        value={currentPreset.protocol}
                        onChange={(proto) => {
                          const defaultUrl =
                            proto === "openrouter"
                              ? "https://openrouter.ai/api/v1"
                              : proto === "anthropic"
                              ? "https://api.anthropic.com/v1"
                              : proto === "gemini"
                              ? "https://generativelanguage.googleapis.com/v1beta"
                              : "https://api.openai.com/v1";
                          const defaultModel =
                            proto === "gemini"
                              ? "gemini-4-neon"
                              : proto === "anthropic"
                              ? "claude-fable-5.2"
                              : proto === "openrouter"
                              ? "anthropic/claude-sonnet-5.5"
                              : currentPreset.model;
                          onSaveApiPreset({
                            ...currentPreset,
                            protocol: proto,
                            baseUrl: defaultUrl,
                            model: defaultModel,
                            enablePromptCaching: proto === "openrouter" || proto === "anthropic",
                            updatedAt: Date.now(),
                          });
                        }}
                        options={[
                          {
                            value: "openrouter",
                            label: "OpenRouter（国际聚合）",
                            badge: "推荐",
                            desc: "支持纯净节点锁、5m/1h 缓存省钱与真实账单余额回溯",
                          },
                          {
                            value: "openai",
                            label: "OpenAI 兼容接口",
                            badge: "通用",
                            desc: "适配 OpenAI GPT-6.2 / DeepSeek / Grok / 国内 Coding Plan / OneAPI 中转 / Ollama",
                          },
                          {
                            value: "anthropic",
                            label: "Anthropic 原生接口（/v1/messages）",
                            badge: "Claude",
                            desc: "直连 Anthropic 官方 API，支持原生 Prompt Caching 与深度思考",
                          },
                          {
                            value: "gemini",
                            label: "Google Gemini 原生（AI Studio）",
                            badge: "防误杀",
                            desc: "原生 v1beta 协议，自动开启全 5 项 BLOCK_NONE 安全阈值与思维链",
                          },
                        ]}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="t-note" style={{ color: "var(--muted)" }}>
                        模型 ID
                      </span>
                      <input
                        value={currentPreset.model}
                        onChange={(e) =>
                          onSaveApiPreset({
                            ...currentPreset,
                            model: e.target.value,
                            updatedAt: Date.now(),
                          })
                        }
                        className="atelier-input w-full px-2.5 py-1.5 t-body"
                      />
                    </label>
                    <label className="space-y-1 sm:col-span-2">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="t-note" style={{ color: "var(--muted)" }}>
                          Base URL（经由本地 /api/proxy 或原生直连转发，无 CORS 问题）
                        </span>
                        {(() => {
                          const tpl = detectProviderTemplate(currentPreset);
                          if (!tpl?.codingPlanUrl || !tpl?.standardUrl) return null;
                          return (
                            <span className="inline-flex items-center gap-1 t-meta">
                              <button
                                type="button"
                                onClick={() =>
                                  onSaveApiPreset({
                                    ...currentPreset,
                                    baseUrl: tpl.codingPlanUrl!,
                                    updatedAt: Date.now(),
                                  })
                                }
                                className="px-2 py-0.5 rounded-full border cursor-pointer"
                                style={{
                                  background:
                                    currentPreset.baseUrl === tpl.codingPlanUrl
                                      ? "var(--accent)"
                                      : "var(--surface)",
                                  borderColor: "var(--border-strong)",
                                  color:
                                    currentPreset.baseUrl === tpl.codingPlanUrl
                                      ? "#fff"
                                      : "var(--text-2)",
                                }}
                              >
                                Coding Plan 端点
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onSaveApiPreset({
                                    ...currentPreset,
                                    baseUrl: tpl.standardUrl!,
                                    updatedAt: Date.now(),
                                  })
                                }
                                className="px-2 py-0.5 rounded-full border cursor-pointer"
                                style={{
                                  background:
                                    currentPreset.baseUrl === tpl.standardUrl
                                      ? "var(--accent)"
                                      : "var(--surface)",
                                  borderColor: "var(--border-strong)",
                                  color:
                                    currentPreset.baseUrl === tpl.standardUrl
                                      ? "#fff"
                                      : "var(--text-2)",
                                }}
                              >
                                标准 API 端点
                              </button>
                            </span>
                          );
                        })()}
                      </div>
                      <input
                        value={currentPreset.baseUrl}
                        onChange={(e) =>
                          onSaveApiPreset({
                            ...currentPreset,
                            baseUrl: e.target.value,
                            updatedAt: Date.now(),
                          })
                        }
                        className="atelier-input w-full px-2.5 py-1.5 t-body "
                      />
                    </label>
                    <label className="space-y-1 sm:col-span-2">
                      <span className="t-note" style={{ color: "var(--muted)" }}>
                        API Key（仅存本机{!presetNeedsApiKey(currentPreset) ? " · 本地 Ollama 可留空" : ""}）
                      </span>
                      <input
                        type="password"
                        value={currentPreset.apiKey}
                        onChange={(e) =>
                          onSaveApiPreset({
                            ...currentPreset,
                            apiKey: e.target.value,
                            updatedAt: Date.now(),
                          })
                        }
                        placeholder={
                          detectProviderTemplate(currentPreset)?.keyHint || "sk-..."
                        }
                        className="atelier-input w-full px-2.5 py-1.5 t-body font-mono"
                      />
                    </label>
                    <label className="space-y-1 sm:col-span-2">
                      <span className="t-note" style={{ color: "var(--muted)" }}>
                        自定义充值链接（Billing URL，选填）
                      </span>
                      <input
                        type="url"
                        value={currentPreset.billingUrl || ""}
                        onChange={(e) =>
                          onSaveApiPreset({
                            ...currentPreset,
                            billingUrl: e.target.value,
                            updatedAt: Date.now(),
                          })
                        }
                        placeholder={
                          currentBillingInfo && !currentBillingInfo.isCustom
                            ? `留空自动匹配 ${currentBillingInfo.providerLabel}：${currentBillingInfo.url}`
                            : "自定义中转站充值地址（留空则自动隐藏充值按钮）"
                        }
                        className="atelier-input w-full px-2.5 py-1.5 t-body "
                      />
                    </label>
                  </div>

                  {/* Adaptive One-Click Model Picker for Non-OpenRouter Providers (DeepSeek / Coding Plan / Ollama / Relay) */}
                  {!currentPresetIsOR && (
                    <div
                      className="p-3.5 rounded-xl border space-y-2.5"
                      style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="t-title">
                            {detectProviderTemplate(currentPreset)?.shortName || "当前接口"} 专属模型快捷选择
                          </div>
                          <div className="t-note" style={{ color: "var(--muted)" }}>
                            不同 API 自动展示对应的模型列表，也支持拉取接口 `/models`
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={fetchingCustomModels}
                          onClick={handleFetchProviderModels}
                          className="t-body font-medium cursor-pointer hover:underline disabled:opacity-50"
                          style={{ color: "var(--accent)" }}
                        >
                          {fetchingCustomModels ? "拉取中…" : "拉取接口实时模型列表 ↻"}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto">
                        {getAdaptiveModelsForPreset(currentPreset).map((m) => {
                          const picked = currentPreset.model === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() =>
                                onSaveApiPreset({
                                  ...currentPreset,
                                  model: m.id,
                                  shortLabel: m.shortLabel,
                                  updatedAt: Date.now(),
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg border text-left cursor-pointer transition-colors"
                              style={{
                                background: picked ? "var(--accent-soft)" : "var(--surface)",
                                borderColor: picked ? "var(--accent)" : "var(--border)",
                                color: picked ? "var(--accent)" : "var(--text)",
                              }}
                              title={m.desc}
                            >
                              <div className="t-note font-semibold truncate">
                                {m.shortLabel}
                              </div>
                              <div className="t-meta truncate" style={{ color: "var(--muted)" }}>
                                {m.tag}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Curated One-Click OpenRouter Model Picker + Live Catalog Search */}
                  {currentPresetIsOR && (
                    <div
                      className="p-3.5 rounded-xl border space-y-2.5"
                      style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="t-title">
                            快捷选择调用模型（共用同一个 OpenRouter Key）
                          </div>
                          <div className="t-note" style={{ color: "var(--muted)" }}>
                            点一下即可切换要调用的模型，不用重复填 Key
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleLoadRemoteCatalog}
                          className="t-body font-medium cursor-pointer hover:underline"
                          style={{ color: "var(--accent)" }}
                        >
                          {loadingRemoteModels ? "拉取中…" : "搜 OpenRouter 全站模型 ↓"}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {OPENROUTER_RP_MODELS.map((m) => {
                          const picked = currentPreset.model === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() =>
                                onSaveApiPreset({
                                  ...currentPreset,
                                  model: m.id,
                                  shortLabel: m.shortLabel,
                                  updatedAt: Date.now(),
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg border text-left cursor-pointer transition-colors"
                              style={{
                                background: picked ? "var(--accent-soft)" : "var(--surface)",
                                borderColor: picked ? "var(--accent)" : "var(--border)",
                                color: picked ? "var(--accent)" : "var(--text)",
                              }}
                              title={m.desc}
                            >
                              <div className="t-note font-semibold truncate">
                                {m.shortLabel}
                              </div>
                              <div className="t-meta truncate" style={{ color: "var(--muted)" }}>
                                {m.tag}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {showRemoteCatalog && (
                        <div className="pt-2 border-t space-y-1.5" style={{ borderColor: "var(--border)" }}>
                          <input
                            value={modelSearch}
                            onChange={(e) => setModelSearch(e.target.value)}
                            placeholder="搜索 OpenRouter 任意模型（如 opus / sonnet / deepseek / gemini / qwen）…"
                            className="atelier-input w-full px-2.5 py-1.5 t-body"
                          />
                          <div className="max-h-36 overflow-y-auto space-y-1">
                            {loadingRemoteModels ? (
                              <div className="t-note py-2 text-center" style={{ color: "var(--muted)" }}>
                                正在从 OpenRouter 拉取实时模型列表…
                              </div>
                            ) : filteredRemoteModels.length === 0 ? (
                              <div className="t-note py-2 text-center" style={{ color: "var(--muted)" }}>
                                未找到匹配模型
                              </div>
                            ) : (
                              filteredRemoteModels.map((rm) => (
                                <button
                                  key={rm.id}
                                  type="button"
                                  onClick={() => {
                                    onSaveApiPreset({
                                      ...currentPreset,
                                      model: rm.id,
                                      shortLabel: rm.id.split("/").pop()?.slice(0, 16) || rm.name,
                                      updatedAt: Date.now(),
                                    });
                                    setShowRemoteCatalog(false);
                                    onNotify(`已选择模型：${rm.id}`);
                                  }}
                                  className="w-full text-left px-2.5 py-1.5 rounded-lg border t-body flex items-center justify-between gap-2 cursor-pointer hover:border-[var(--accent)]"
                                  style={{
                                    background: "var(--surface)",
                                    borderColor: "var(--border)",
                                  }}
                                >
                                  <span className="font-mono truncate">{rm.id}</span>
                                  {rm.contextLength > 0 && (
                                    <span className="t-meta shrink-0" style={{ color: "var(--muted)" }}>
                                      {Math.round(rm.contextLength / 1000)}k
                                    </span>
                                  )}
                                </button>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Sampling with Plain-Chinese Explanations & One-Tap Presets */}
                  <div
                    className="p-3.5 rounded-xl border space-y-2.5"
                    style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="t-title">生成参数（新手保持默认即可）</div>
                      <div className="flex items-center gap-1 t-meta">
                        {[
                          { label: "自然均衡", t: 0.85, p: 0.95, m: 8192 },
                          { label: "长篇细腻", t: 0.75, p: 0.9, m: 12288 },
                          { label: "脑洞大开", t: 1.0, p: 0.95, m: 8192 },
                        ].map((sp) => (
                          <button
                            key={sp.label}
                            type="button"
                            onClick={() =>
                              onSaveApiPreset({
                                ...currentPreset,
                                temperature: sp.t,
                                topP: sp.p,
                                maxTokens: sp.m,
                                updatedAt: Date.now(),
                              })
                            }
                            className="px-2 py-0.5 rounded-full border cursor-pointer hover:border-[var(--accent)]"
                            style={{
                              background: "var(--surface)",
                              borderColor: "var(--border-strong)",
                              color: "var(--text-2)",
                            }}
                          >
                            {sp.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 t-note">
                      <label className="space-y-1">
                        <span className="t-note font-medium" style={{ color: "var(--text-2)" }}>
                          Temperature（创意度）
                        </span>
                        <input
                          type="number"
                          step={0.05}
                          min={0}
                          max={2}
                          value={currentPreset.temperature}
                          onChange={(e) =>
                            onSaveApiPreset({
                              ...currentPreset,
                              temperature: Number(e.target.value),
                              updatedAt: Date.now(),
                            })
                          }
                          className="atelier-input w-full px-2.5 py-1.5 t-body"
                        />
                        <div className="t-meta" style={{ color: "var(--muted)" }}>
                          越低越稳重，越高越有文采（推荐 0.75~0.9）
                        </div>
                      </label>
                      <label className="space-y-1">
                        <span className="t-note font-medium" style={{ color: "var(--text-2)" }}>
                          Top-P（选词范围）
                        </span>
                        <input
                          type="number"
                          step={0.01}
                          min={0}
                          max={1}
                          value={currentPreset.topP}
                          onChange={(e) =>
                            onSaveApiPreset({
                              ...currentPreset,
                              topP: Number(e.target.value),
                              updatedAt: Date.now(),
                            })
                          }
                          className="atelier-input w-full px-2.5 py-1.5 t-body"
                        />
                        <div className="t-meta" style={{ color: "var(--muted)" }}>
                          限制只从最合理的词里挑，0.95 最自然，一般不用改
                        </div>
                      </label>
                      <label className="space-y-1">
                        <span className="t-note font-medium" style={{ color: "var(--text-2)" }}>
                          Max Tokens（回复长度上限）
                        </span>
                        <input
                          type="number"
                          step={256}
                          min={256}
                          max={65536}
                          value={currentPreset.maxTokens}
                          onChange={(e) =>
                            onSaveApiPreset({
                              ...currentPreset,
                              maxTokens: Number(e.target.value) || 8192,
                              updatedAt: Date.now(),
                            })
                          }
                          className="atelier-input w-full px-2.5 py-1.5 t-body"
                        />
                        <div className="t-meta" style={{ color: "var(--muted)" }}>
                          单次最多写多长，默认 8192（约 5000 汉字），长篇四段式防截断
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Web Search & Tool Calling Defaults for New Sessions */}
                  <div
                    className="p-3.5 rounded-xl border space-y-2.5"
                    style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                  >
                    <div className="t-body font-semibold">联网与工具</div>
                    <label className="flex items-start justify-between gap-2 cursor-pointer">
                      <span className="min-w-0">
                        <span className="t-body font-medium block">新会话默认联网搜索</span>
                        <span className="t-note block" style={{ color: "var(--muted)" }}>
                          输入框的联网开关可覆盖本会话
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(currentPreset.enableWebSearch)}
                        onChange={(e) =>
                          onSaveApiPreset({
                            ...currentPreset,
                            enableWebSearch: e.target.checked,
                            updatedAt: Date.now(),
                          })
                        }
                        className="mt-1 w-4 h-4 shrink-0 accent-[var(--accent)] cursor-pointer"
                      />
                    </label>
                    <label
                      className="flex items-start justify-between gap-2 pt-2.5 border-t cursor-pointer"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <span className="min-w-0">
                        <span className="t-body font-medium block">新会话默认启用工具调用</span>
                        <span className="t-note block" style={{ color: "var(--muted)" }}>
                          仅 OpenAI 兼容节点；地点、天气、路线、骰子、检索、搜索
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(currentPreset.enableToolCalling)}
                        onChange={(e) =>
                          onSaveApiPreset({
                            ...currentPreset,
                            enableToolCalling: e.target.checked,
                            updatedAt: Date.now(),
                          })
                        }
                        className="mt-1 w-4 h-4 shrink-0 accent-[var(--accent)] cursor-pointer"
                      />
                    </label>
                    {presetSupportsGeminiFlex(currentPreset) && (
                      <label
                        className="flex items-start justify-between gap-2 pt-2.5 border-t cursor-pointer"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <span className="min-w-0">
                          <span className="t-body font-medium block">Flex 档位（更便宜）</span>
                          <span className="t-note block" style={{ color: "var(--muted)" }}>
                            Google 官方约五折，响应可能被排队变慢；仅支持 Flex 的 Gemini 模型
                          </span>
                        </span>
                        <input
                          type="checkbox"
                          checked={Boolean(currentPreset.enableGeminiFlex)}
                          onChange={(e) =>
                            onSaveApiPreset({
                              ...currentPreset,
                              enableGeminiFlex: e.target.checked,
                              updatedAt: Date.now(),
                            })
                          }
                          className="mt-1 w-4 h-4 shrink-0 accent-[var(--accent)] cursor-pointer"
                        />
                      </label>
                    )}
                  </div>

                  {/* OpenRouter Pure Enterprise Provider Lock */}
                  {currentPreset.protocol === "openrouter" && (
                    <div
                      className="p-3.5 rounded-xl border space-y-2.5"
                      style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="t-body font-semibold flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5" style={{ color: "var(--success)" }} />
                            <span>OpenRouter 纯净企业云节点锁定</span>
                          </div>
                          <p className="t-note mt-0.5" style={{ color: "var(--muted)" }}>
                            自动注入{" "}
                            <code className="font-mono">
                              provider: &#123; only: [...], allow_fallbacks: false &#125;
                            </code>
                            ，杜绝低质或逆向节点混入
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={currentPreset.openRouterPureLock}
                          onChange={(e) =>
                            onSaveApiPreset({
                              ...currentPreset,
                              openRouterPureLock: e.target.checked,
                              updatedAt: Date.now(),
                            })
                          }
                          className="mt-1 w-4 h-4 accent-[var(--accent)] cursor-pointer"
                        />
                      </div>

                      {currentPreset.openRouterPureLock && (
                        <div className="space-y-2">
                          <div className="flex flex-wrap gap-1.5">
                            {currentPreset.openRouterProviders.map((prov) => (
                              <span
                                key={prov}
                                className="inline-flex items-center gap-1 t-meta-detail px-2.5 py-1 rounded-full border"
                                style={{
                                  background: "var(--surface)",
                                  borderColor: "var(--border-strong)",
                                }}
                              >
                                {prov}
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSaveApiPreset({
                                      ...currentPreset,
                                      openRouterProviders:
                                        currentPreset.openRouterProviders.filter((x) => x !== prov),
                                      updatedAt: Date.now(),
                                    })
                                  }
                                  className="hover:text-[var(--danger)] cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              value={newProvider}
                              onChange={(e) => setNewProvider(e.target.value)}
                              placeholder="添加供应商名称，例如 Anthropic / Azure"
                              className="atelier-input flex-1 px-2.5 py-1 t-body"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const w = newProvider.trim();
                                if (!w) return;
                                if (!currentPreset.openRouterProviders.includes(w)) {
                                  onSaveApiPreset({
                                    ...currentPreset,
                                    openRouterProviders: [...currentPreset.openRouterProviders, w],
                                    updatedAt: Date.now(),
                                  });
                                }
                                setNewProvider("");
                              }}
                              className="atelier-btn px-2.5 py-1 t-body"
                            >
                              添加
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Anthropic Prompt Caching & Thinking Effort */}
                  <div
                    className="p-3.5 rounded-xl border space-y-3"
                    style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                  >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="t-body font-semibold flex items-center gap-1.5">
                            <Zap className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                            <span>Prompt Caching 断点与防漂移</span>
                          </div>
                          <div className="t-note" style={{ color: "var(--muted)" }}>
                            自动注入顶层 <code className="font-mono">cache_control</code>、粘性{" "}
                            <code className="font-mono">session_id</code> 与{" "}
                            <code className="font-mono">usage.include</code>，静态前缀防破坏
                          </div>
                        </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="w-28">
                          <AtelierSelect<CacheTtl>
                            title="Prompt Caching 缓存时长"
                            disabled={!currentPreset.enablePromptCaching}
                            value={currentPreset.cacheTtl}
                            onChange={(val) =>
                              onSaveApiPreset({
                                ...currentPreset,
                                cacheTtl: val,
                                updatedAt: Date.now(),
                              })
                            }
                            options={[
                              { value: "5m", label: "TTL 5 分钟", badge: "推荐", desc: "最省钱且兼容所有路由节点" },
                              { value: "1h", label: "TTL 1 小时", desc: "适合长间隙慢聊，仅 Anthropic/部分节点支持" },
                            ]}
                          />
                        </div>
                        <input
                          type="checkbox"
                          checked={currentPreset.enablePromptCaching}
                          onChange={(e) =>
                            onSaveApiPreset({
                              ...currentPreset,
                              enablePromptCaching: e.target.checked,
                              updatedAt: Date.now(),
                            })
                          }
                          className="w-4 h-4 accent-[var(--accent)] cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
                      <div className="min-w-0 flex-1">
                        <div className="t-body font-semibold">思考深度（Thinking Effort）</div>
                        <div className="t-note" style={{ color: "var(--muted)" }}>
                          模型返回的 thinking / reasoning_content 自动折叠在回复顶部
                        </div>
                      </div>
                      <div className="w-32 shrink-0">
                        <AtelierSelect<ThinkingEffort>
                          title="思考深度（Thinking Effort）"
                          value={currentPreset.thinkingEffort}
                          onChange={(val) =>
                            onSaveApiPreset({
                              ...currentPreset,
                              thinkingEffort: val,
                              updatedAt: Date.now(),
                            })
                          }
                          options={[
                            { value: "off", label: t("关闭", "Close"), desc: "直出正文，响应最快、输出费最低" },
                            { value: "low", label: "Low (1024)", desc: "轻量推演，适合日常流畅剧情" },
                            { value: "medium", label: "Medium (4096)", badge: "推荐", desc: "长篇剧情与伏笔逻辑均衡" },
                            { value: "high", label: "High (10240)", desc: "深度悬疑推演与复杂大世界" },
                            { value: "max", label: "Max (20480)", desc: "极限推理预算，耗时与开销较高" },
                          ]}
                        />
                      </div>
                    </div>

                    <label className="flex items-center justify-between gap-2 pt-2 border-t cursor-pointer" style={{ borderColor: "var(--border)" }}>
                      <span className="t-note">
                        允许 Claude 的 <code className="font-mono">&lt;thinking&gt;</code> 推理保持英文（仅强制最终正文输出简体中文）
                      </span>
                      <input
                        type="checkbox"
                        checked={allowEnglishThinkingGlobal}
                        onChange={(e) => onToggleGlobalEnglishThinking(e.target.checked)}
                        className="w-4 h-4 accent-[var(--accent)]"
                      />
                    </label>
                  </div>

                  {/* Billing Display Currency, Balance & Quick Top-Up, FX Rates & Local Price Table */}
                  <div
                    className="p-3.5 rounded-xl border space-y-3"
                    style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                  >
                    {/* Provider Balance & One-Click Top-Up Strip */}
                    {(() => {
                      const lowBal =
                        presetCredits !== null && presetCredits.remainingUsd < 1;
                      return (
                        <div
                          data-settings-balance-strip="true"
                          className="p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2"
                          style={{
                            background: lowBal
                              ? "rgba(224, 90, 62, 0.08)"
                              : "var(--surface)",
                            borderColor: lowBal
                              ? "rgba(224, 90, 62, 0.35)"
                              : "var(--border)",
                          }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Wallet
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: lowBal ? "#e05a3e" : "var(--accent)" }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 t-body font-semibold">
                                <span>{t("余额与充值", "Balance and top-up")}</span>
                                {currentBillingInfo && (
                                  <span
                                    className="t-meta px-1.5 py-0.5 rounded-full font-normal"
                                    style={{
                                      background: "var(--surface-2)",
                                      color: "var(--muted)",
                                    }}
                                  >
                                    {currentBillingInfo.providerLabel}
                                  </span>
                                )}
                              </div>
                              <div className="t-meta-detail tabular-nums mt-0.5 flex items-center gap-1.5">
                                {currentPresetIsOR ? (
                                  presetCredits !== null ? (
                                    <>
                                      <span style={{ color: "var(--muted)" }}>剩余余额</span>
                                      <span
                                        data-settings-balance-amount="true"
                                        className="font-semibold"
                                        style={{ color: lowBal ? "#e05a3e" : "var(--text)" }}
                                      >
                                        {formatMoney(
                                          presetCredits.remainingUsd,
                                          displayCurrency,
                                          currencyRates,
                                          { compact: true }
                                        )}
                                      </span>
                                      <span className="t-meta" style={{ color: "var(--muted)" }}>
                                        (${presetCredits.remainingUsd.toFixed(2)})
                                      </span>
                                      {lowBal && (
                                        <span
                                          className="t-meta px-1.5 py-0.5 rounded-full font-sans"
                                          style={{
                                            background: "rgba(224, 90, 62, 0.14)",
                                            color: "#e05a3e",
                                          }}
                                        >
                                          低于 $1
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => loadPresetCredits(currentPreset)}
                                        disabled={checkingCredits}
                                        className="p-0.5 rounded hover:bg-black/5 cursor-pointer disabled:opacity-40"
                                        style={{ color: "var(--muted)" }}
                                        title="刷新 OpenRouter 实时余额"
                                      >
                                        <RefreshCw
                                          className={`w-3 h-3 ${checkingCredits ? "animate-spin" : ""}`}
                                        />
                                      </button>
                                    </>
                                  ) : (
                                    <span className="font-sans" style={{ color: "var(--muted)" }}>
                                      {checkingCredits
                                        ? "正在查询 OpenRouter 剩余额度…"
                                        : currentPreset.apiKey.trim()
                                        ? "暂未获取到额度，可点右侧直达账单页"
                                        : "填入 OpenRouter Key 后自动查询剩余余额"}
                                    </span>
                                  )
                                ) : currentBillingInfo ? (
                                  <span className="font-sans" style={{ color: "var(--muted)" }}>
                                    已自动识别 {currentBillingInfo.providerLabel} 官方账单入口
                                  </span>
                                ) : (
                                  <span className="font-sans" style={{ color: "var(--muted)" }}>
                                    自定义节点未填 Billing URL（已自动隐藏充值入口）
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {currentBillingInfo && (
                            <a
                              href={currentBillingInfo.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-settings-topup="true"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg t-body font-medium shrink-0 transition-colors hover:opacity-90"
                              style={{
                                background: lowBal ? "#e05a3e" : "var(--accent-soft)",
                                color: lowBal ? "#ffffff" : "var(--accent)",
                                border: lowBal ? "none" : "1px solid var(--accent-border)",
                              }}
                            >
                              <span>去充值</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      );
                    })()}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="t-title">费用显示与货币汇率</div>
                        <div className="t-note" style={{ color: "var(--muted)" }}>
                          OpenRouter 自动读取真实账单，其他节点按本地单价表估算（带 ~ 标识）
                        </div>
                      </div>
                      <div
                        className="inline-flex p-0.5 rounded-lg border t-meta-detail font-medium"
                        style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                      >
                        {(
                          [
                            { id: "EUR", label: "EUR €" },
                            { id: "USD", label: "USD $" },
                            { id: "CNY", label: "CNY ¥" },
                          ] as Array<{ id: DisplayCurrency; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              onUpdateBillingSettings({ displayCurrency: opt.id })
                            }
                            className="px-2.5 py-1 rounded-md cursor-pointer transition-colors"
                            style={{
                              background:
                                displayCurrency === opt.id ? "var(--accent)" : "transparent",
                              color: displayCurrency === opt.id ? "#fff" : "var(--text-2)",
                            }}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 t-note">
                      <label className="space-y-1">
                        <span className="t-note" style={{ color: "var(--muted)" }}>
                          汇率：1 USD = ? EUR (€)
                        </span>
                        <input
                          type="number"
                          step={0.01}
                          min={0.01}
                          value={currencyRates.EUR}
                          onChange={(e) =>
                            onUpdateBillingSettings({
                              currencyRates: {
                                ...currencyRates,
                                EUR: Math.max(0.01, Number(e.target.value) || DEFAULT_CURRENCY_RATES.EUR),
                              },
                            })
                          }
                          className="atelier-input w-full px-2.5 py-1.5 t-body "
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="t-note" style={{ color: "var(--muted)" }}>
                          汇率：1 USD = ? CNY (¥)
                        </span>
                        <input
                          type="number"
                          step={0.01}
                          min={0.01}
                          value={currencyRates.CNY}
                          onChange={(e) =>
                            onUpdateBillingSettings({
                              currencyRates: {
                                ...currencyRates,
                                CNY: Math.max(0.01, Number(e.target.value) || DEFAULT_CURRENCY_RATES.CNY),
                              },
                            })
                          }
                          className="atelier-input w-full px-2.5 py-1.5 t-body "
                        />
                      </label>
                    </div>

                    <label
                      className="flex items-center justify-between gap-2 pt-2 border-t cursor-pointer"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <span className="t-note">
                        在每条 AI 回复底部显示费用与缓存命中统计条
                      </span>
                      <input
                        type="checkbox"
                        checked={showMessageCostBar}
                        onChange={(e) =>
                          onUpdateBillingSettings({ showMessageCostBar: e.target.checked })
                        }
                        className="w-4 h-4 accent-[var(--accent)]"
                      />
                    </label>

                    <div className="pt-2 border-t space-y-2" style={{ borderColor: "var(--border)" }}>
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setShowPriceTable((v) => !v)}
                          className="t-body font-medium cursor-pointer hover:underline"
                          style={{ color: "var(--accent)" }}
                        >
                          {showPriceTable
                            ? "收起本地估算单价表 ▲"
                            : `编辑本地模型单价表（${modelPriceTable.length} 条，非 OpenRouter 回退估算） ▼`}
                        </button>
                        {showPriceTable && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateBillingSettings({
                                  modelPriceTable: [
                                    ...modelPriceTable,
                                    {
                                      id: makeId("price"),
                                      pattern: "custom-model",
                                      label: "自定义模型",
                                      inputPerM: 3,
                                      cacheReadPerM: 0.3,
                                      cacheWritePerM: 3.75,
                                      outputPerM: 15,
                                    },
                                  ],
                                })
                              }
                              className="t-body cursor-pointer"
                              style={{ color: "var(--accent)" }}
                            >
                              + 添加
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateBillingSettings({
                                  modelPriceTable: DEFAULT_MODEL_PRICE_TABLE,
                                });
                                onNotify("已恢复默认模型单价表。");
                              }}
                              className="t-body cursor-pointer"
                              style={{ color: "var(--muted)" }}
                            >
                              重置默认
                            </button>
                          </div>
                        )}
                      </div>

                      {showPriceTable && (
                        <div className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5">
                          <div
                            className="grid grid-cols-12 gap-1 t-meta px-1"
                            style={{ color: "var(--muted)" }}
                          >
                            <span className="col-span-4">模型关键字</span>
                            <span className="col-span-2">输入/M</span>
                            <span className="col-span-2">缓存读</span>
                            <span className="col-span-2">输出/M</span>
                            <span className="col-span-2 text-right">操作</span>
                          </div>
                          {modelPriceTable.map((row) => (
                            <div
                              key={row.id}
                              className="grid grid-cols-12 gap-1 items-center t-meta-detail"
                            >
                              <input
                                value={row.pattern}
                                onChange={(e) =>
                                  onUpdateBillingSettings({
                                    modelPriceTable: modelPriceTable.map((r) =>
                                      r.id === row.id ? { ...r, pattern: e.target.value } : r
                                    ),
                                  })
                                }
                                className="atelier-input col-span-4 px-1.5 py-1 t-body"
                                title={row.label}
                              />
                              <input
                                type="number"
                                step={0.1}
                                min={0}
                                value={row.inputPerM}
                                onChange={(e) =>
                                  onUpdateBillingSettings({
                                    modelPriceTable: modelPriceTable.map((r) =>
                                      r.id === row.id
                                        ? { ...r, inputPerM: Number(e.target.value) || 0 }
                                        : r
                                    ),
                                  })
                                }
                                className="atelier-input col-span-2 px-1.5 py-1 t-body"
                              />
                              <input
                                type="number"
                                step={0.05}
                                min={0}
                                value={row.cacheReadPerM}
                                onChange={(e) =>
                                  onUpdateBillingSettings({
                                    modelPriceTable: modelPriceTable.map((r) =>
                                      r.id === row.id
                                        ? { ...r, cacheReadPerM: Number(e.target.value) || 0 }
                                        : r
                                    ),
                                  })
                                }
                                className="atelier-input col-span-2 px-1.5 py-1 t-body"
                              />
                              <input
                                type="number"
                                step={0.1}
                                min={0}
                                value={row.outputPerM}
                                onChange={(e) =>
                                  onUpdateBillingSettings({
                                    modelPriceTable: modelPriceTable.map((r) =>
                                      r.id === row.id
                                        ? { ...r, outputPerM: Number(e.target.value) || 0 }
                                        : r
                                    ),
                                  })
                                }
                                className="atelier-input col-span-2 px-1.5 py-1 t-body"
                              />
                              <div className="col-span-2 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateBillingSettings({
                                      modelPriceTable: modelPriceTable.filter(
                                        (r) => r.id !== row.id
                                      ),
                                    })
                                  }
                                  className="p-1 rounded danger-hover cursor-pointer"
                                  style={{ color: "var(--danger)" }}
                                  title="删除此单价项"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
            </div>
          )}

          {/* FILTER & SMALL MODEL TAB */}
          {tab === "filter" && filterCfg && (
            <div className="space-y-4">
              {/* Small Model Translator + Anti-Fake-Furry Semantic Auditor Card */}
              <div
                className="p-3.5 rounded-xl border space-y-3 overflow-x-hidden"
                style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
              >
                <div className="space-y-2 min-w-0">
                  <div>
                    <div className="t-title">
                      自动中文翻译层 · 防套皮鉴兽小模型 & 分词器
                    </div>
                    <div className="t-note" style={{ color: "var(--muted)" }}>
                      自动将英文卡翻译为简体中文，并语义识别拦截人类猫耳/魔法少女等套皮卡
                    </div>
                  </div>
                  <AtelierSelect<SmallModelMode>
                    title="选择鉴兽与翻译小模型引擎"
                    value={smallModelConfig.mode}
                    onChange={(val) => onUpdateSmallModelConfig({ mode: val })}
                    options={[
                      {
                        value: "auto",
                        label: "智能自动（有 Key 用轻模型，无 Key 免费兜底）",
                        badge: "推荐",
                        desc: "优先调用已配轻模型，未配 Key 时自动走零费用内置翻译与规则",
                      },
                      {
                        value: "openrouter_small",
                        label: "OpenRouter 超便宜小模型（Qwen 7B / Flash Lite）",
                        desc: "单次批处理约 $0.0001，翻译和语义鉴兽最准确",
                      },
                      {
                        value: "local_ollama",
                        label: "本机 Ollama 轻量小模型（完全免费离线）",
                        desc: "零费用调用本地 Ollama 模型执行翻译、鉴兽与长期记忆归档",
                      },
                      {
                        value: "free_builtin",
                        label: "零 Key 内置反套皮规则 + 免费翻译",
                        desc: "完全不消耗任何 API 额度",
                      },
                    ]}
                  />
                </div>

                <div className="flex flex-wrap gap-3.5 t-note">
                  <label className="inline-flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={smallModelConfig.autoTranslateZh}
                      onChange={(e) =>
                        onUpdateSmallModelConfig({ autoTranslateZh: e.target.checked })
                      }
                      className="mt-0.5 accent-[var(--accent)] shrink-0"
                    />
                    <span>系统为中文时自动翻译所有英文卡标题、简介与标签</span>
                  </label>
                  <label className="inline-flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={smallModelConfig.strictAntiFakeFurry}
                      onChange={(e) =>
                        onUpdateSmallModelConfig({ strictAntiFakeFurry: e.target.checked })
                      }
                      className="mt-0.5 accent-[var(--accent)] shrink-0"
                    />
                    <span>严格防套皮鉴兽（拦截猫耳娘 / 兽耳人类 / 非纯兽同人）</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 t-note pt-2 border-t" style={{ borderColor: "var(--border)" }}>
                  <div className="space-y-1 min-w-0">
                    <span className="t-note font-medium block" style={{ color: "var(--text-2)" }}>
                      广场画风审美标准
                    </span>
                    <AtelierSelect<"asian_kemono" | "all_furry">
                      title="广场画风审美标准"
                      value={smallModelConfig.styleStandard || "asian_kemono"}
                      onChange={(val) => onUpdateSmallModelConfig({ styleStandard: val })}
                      options={[
                        {
                          value: "asian_kemono",
                          label: "东亚/雄兽深剧优先（Kemono / Bara）",
                          badge: "推荐",
                          desc: "优先推东亚画风、雄兽、东方龙与深度剧情，屏蔽美式卡通与兽耳娘",
                        },
                        {
                          value: "all_furry",
                          label: "全部纯兽风格（不限欧美/日系）",
                          desc: "仅拦截套皮兽耳娘，展示欧美与日系全部纯兽人卡",
                        },
                      ]}
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <span className="t-note font-medium block" style={{ color: "var(--text-2)" }}>
                      默认精致度门槛（防轻量无剧情小卡）
                    </span>
                    <AtelierSelect<"all" | "S" | "A" | "B">
                      title="默认精致度门槛"
                      value={smallModelConfig.minCraftTier || "A"}
                      onChange={(val) => onUpdateSmallModelConfig({ minCraftTier: val })}
                      options={[
                        { value: "S", label: "仅 S 级 · 典藏长篇", desc: "约 8,000~10,000+ 字级超厚设定" },
                        { value: "A", label: "A 级以上 · 深度剧情", badge: "推荐", desc: "过滤轻量闲聊小卡，18+ 模式下自动放宽" },
                        { value: "B", label: "B 级以上 · 标准互动", desc: "保留中体量高人气角色卡与成人兽人卡" },
                        { value: "all", label: "全部体量（含 C 级轻量小卡）", desc: "不做字数门槛拦截，展示全部命中卡片" },
                      ]}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 t-note pt-1 border-t" style={{ borderColor: "var(--border)" }}>
                  <label className="space-y-1 min-w-0">
                    <span className="t-note block" style={{ color: "var(--muted)" }}>
                      OpenRouter 轻量小模型 ID（约 $0.0001 / 批）
                    </span>
                    <input
                      value={smallModelConfig.openRouterSmallModel}
                      onChange={(e) =>
                        onUpdateSmallModelConfig({ openRouterSmallModel: e.target.value })
                      }
                      placeholder="google/gemini-3.8-flash"
                      className="atelier-input w-full min-w-0 px-2.5 py-1.5 t-body "
                    />
                  </label>
                  <div className="space-y-1 min-w-0">
                    <span className="t-note block" style={{ color: "var(--muted)" }}>
                      本机 Ollama 小模型（如 qwen3:4b · 可先运行 ollama pull）
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 min-w-0">
                      <input
                        value={smallModelConfig.localModel}
                        onChange={(e) =>
                          onUpdateSmallModelConfig({ localModel: e.target.value })
                        }
                        placeholder="qwen3:4b"
                        className="atelier-input w-full min-w-0 px-2.5 py-1.5 t-body "
                      />
                      <input
                        value={smallModelConfig.localBaseUrl}
                        onChange={(e) =>
                          onUpdateSmallModelConfig({ localBaseUrl: e.target.value })
                        }
                        placeholder="http://127.0.0.1:11434/v1"
                        className="atelier-input w-full min-w-0 px-2.5 py-1.5 t-body "
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 t-note">
                <label className="space-y-1">
                  <span className="t-note" style={{ color: "var(--muted)" }}>
                    最低 Token 门槛（低于此值在后端静默剔除）
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={filterCfg.minTokens}
                    onChange={(e) =>
                      setFilterCfg({
                        ...filterCfg,
                        minTokens: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="atelier-input w-full px-3 py-1.5 t-body"
                  />
                </label>
                <label className="space-y-1">
                  <span className="t-note" style={{ color: "var(--muted)" }}>
                    最低开场白字数门槛
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={filterCfg.minFirstMesLength}
                    onChange={(e) =>
                      setFilterCfg({
                        ...filterCfg,
                        minFirstMesLength: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="atelier-input w-full px-3 py-1.5 t-body"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-4 t-note">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filterCfg.blockNsfw}
                    onChange={(e) =>
                      setFilterCfg({ ...filterCfg, blockNsfw: e.target.checked })
                    }
                    className="accent-[var(--accent)]"
                  />
                  <span>
                    锁死上游全年龄（取消勾选并保存后自动解锁 18+ 成人兽人卡池）
                  </span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filterCfg.requireFurryOnly}
                    onChange={(e) =>
                      setFilterCfg({
                        ...filterCfg,
                        requireFurryOnly: e.target.checked,
                      })
                    }
                    className="accent-[var(--accent)]"
                  />
                  <span>仅保留 Furry / 兽人角色卡（后端自动屏蔽纯人类卡）</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filterCfg.requireLorebookDefault}
                    onChange={(e) =>
                      setFilterCfg({
                        ...filterCfg,
                        requireLorebookDefault: e.target.checked,
                      })
                    }
                    className="accent-[var(--accent)]"
                  />
                  <span>默认仅看带世界书（Has Lorebook）</span>
                </label>
              </div>

              {/* Optional Chub.ai Personal API Key to unlock gated 18+/NSFL catalog */}
              <div
                className="p-3 rounded-xl border space-y-2 t-note"
                style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-semibold">
                    Chub.ai 18+ 解锁 Key（选填 · 仅存本机）
                  </span>
                  <div className="flex items-center gap-2">
                    <a
                      href="https://chub.ai/login"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 t-body font-medium hover:underline"
                      style={{ color: "var(--accent)" }}
                    >
                      <span>去 Chub 登录取 Key</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </a>
                    <span className="t-meta" style={{ color: "var(--muted)" }}>
                      · 当前：{contentRating === "18+_intense" ? "18+ 慎选" : contentRating}
                    </span>
                  </div>
                </div>
                <p className="t-note" style={{ color: "var(--muted)" }}>
                  Chub.ai 与 WyvernChat 对匿名访客会默认隐藏部分显式 18+ 卡；不填也能用 Pygmalion 成人池与 Bara 检索，填入免费 Chub 账号的 Key（CH-xxx）后可解锁 Chub 完整 18+ 成人兽人库。
                </p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="password"
                    value={filterCfg.chubApiKey || ""}
                    onChange={(e) => {
                      setChubVerifyMsg(null);
                      setFilterCfg({ ...filterCfg, chubApiKey: e.target.value });
                    }}
                    placeholder="可选：粘贴 Chub.ai 账号 API Key（CH-...），留空则走匿名模式"
                    className="atelier-input flex-1 min-w-0 px-3 py-1.5 t-body font-mono"
                  />
                  <button
                    type="button"
                    disabled={verifyingChub}
                    onClick={async () => {
                      setVerifyingChub(true);
                      setChubVerifyMsg(null);
                      try {
                        const res = await verifyChubApiKey(filterCfg.chubApiKey || "");
                        setChubVerifyMsg({ ok: res.ok && res.unlockedNsfwCount > 0, text: res.message });
                        if (res.ok) {
                          await handleSaveFilter(filterCfg);
                        }
                      } finally {
                        setVerifyingChub(false);
                      }
                    }}
                    className="atelier-btn px-3 py-1.5 t-body shrink-0"
                  >
                    {verifyingChub ? "正在验证…" : "测试并保存 Key"}
                  </button>
                </div>
                {chubVerifyMsg && (
                  <div
                    className="t-note"
                    style={{ color: chubVerifyMsg.ok ? "var(--success)" : "var(--warn)" }}
                  >
                    {chubVerifyMsg.text}
                  </div>
                )}
              </div>

              {/* 18+ Anti-Gross / Extreme-Kink Avoid List (applied in 18+ mode only) */}
              {(() => {
                const avoidList = filterCfg.nsfwAvoidList ?? DEFAULT_LOCAL_NSFW_AVOID_LIST;
                return (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="t-title">
                        18+ 防踩雷（避雷重口）清单（{avoidList.length} 个词条 · 18+ 生效，放行正常肉卡）
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setFilterCfg({
                            ...filterCfg,
                            nsfwAvoidList: [...DEFAULT_LOCAL_NSFW_AVOID_LIST],
                          })
                        }
                        className="t-body cursor-pointer hover:underline"
                        style={{ color: "var(--accent)" }}
                      >
                        恢复默认避雷词
                      </button>
                    </div>
                    <p className="t-note" style={{ color: "var(--muted)" }}>
                      切到 18+ 时放行所有正常亲密/肉向卡，仅屏蔽下方重口雷点；英文词条已自动附中文括号注释，觉得可以接受的直接点 × 去掉即可（切到 18+ 慎选则全放开）。
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        value={newAvoidWord}
                        onChange={(e) => setNewAvoidWord(e.target.value)}
                        placeholder="添加 18+ 避雷词（中文或英文，如 vore / 产卵）…"
                        className="atelier-input flex-1 min-w-0 px-3 py-1.5 t-body"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const w = newAvoidWord.trim();
                          if (!w) return;
                          if (!avoidList.includes(w)) {
                            setFilterCfg({
                              ...filterCfg,
                              nsfwAvoidList: [...avoidList, w],
                            });
                          }
                          setNewAvoidWord("");
                        }}
                        className="atelier-btn px-3 py-1.5 t-body shrink-0"
                      >
                        添加避雷词
                      </button>
                    </div>
                    <div
                      className="p-3 rounded-xl border flex flex-wrap gap-1.5 max-h-48 overflow-y-auto"
                      style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                    >
                      {avoidList.map((w) => (
                        <span
                          key={w}
                          className="inline-flex items-center gap-1 t-meta-detail px-2 py-0.5 rounded-full border"
                          style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                        >
                          {formatFilterTagWithZh(w)}
                          <button
                            type="button"
                            onClick={() =>
                              setFilterCfg({
                                ...filterCfg,
                                nsfwAvoidList: avoidList.filter((x) => x !== w),
                              })
                            }
                            className="hover:text-[var(--danger)] cursor-pointer"
                            title={`移除避雷词：${w}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}

              <div className="space-y-2">
                <div className="t-title">
                  12+/16+ 净网模式黑名单（{filterCfg.blacklist.length} 个词条 · 仅全年龄档生效，英文词已附中文解释）
                </div>
                <div className="flex items-center gap-2">
                  <input
                    value={newBanWord}
                    onChange={(e) => setNewBanWord(e.target.value)}
                    placeholder="添加屏蔽词（中文或英文）…"
                    className="atelier-input flex-1 min-w-0 px-3 py-1.5 t-body"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const w = newBanWord.trim();
                      if (!w) return;
                      if (!filterCfg.blacklist.includes(w)) {
                        setFilterCfg({
                          ...filterCfg,
                          blacklist: [...filterCfg.blacklist, w],
                        });
                      }
                      setNewBanWord("");
                    }}
                    className="atelier-btn px-3 py-1.5 t-body shrink-0"
                  >
                    添加词条
                  </button>
                </div>
                <div
                  className="p-3 rounded-xl border flex flex-wrap gap-1.5 max-h-48 overflow-y-auto"
                  style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
                >
                  {filterCfg.blacklist.map((w) => (
                    <span
                      key={w}
                      className="inline-flex items-center gap-1 t-meta-detail px-2 py-0.5 rounded-full border"
                      style={{ background: "var(--surface)", borderColor: "var(--border)" }}
                    >
                      {formatFilterTagWithZh(w)}
                      <button
                        type="button"
                        onClick={() =>
                          setFilterCfg({
                            ...filterCfg,
                            blacklist: filterCfg.blacklist.filter((x) => x !== w),
                          })
                        }
                        className="hover:text-[var(--danger)] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingFilter}
                  onClick={() => handleSaveFilter(filterCfg)}
                  className="atelier-btn atelier-btn-primary px-4 py-2 t-body"
                >
                  <Check className="w-3.5 h-3.5" /> 保存到后端配置
                </button>
              </div>
            </div>
          )}

          {/* BACKUP TAB */}
          {tab === "backup" && (
            <div className="space-y-4">
              <div
                className="p-4 rounded-2xl border space-y-3"
                style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
              >
                <div className="t-title">{t("本机备份", "Local backup")}</div>
                <p className="t-note" style={{ color: "var(--text-2)" }}>
                  {t("导出本机卡库、图片、对话和设置，以便在其他设备恢复。", "Export cards, images, chats, and settings to restore on another device.")}
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    className="atelier-btn atelier-btn-primary px-4 py-2 t-body"
                  >
                    <Download className="w-3.5 h-3.5" /> 导出完整 JSON 备份包
                  </button>
                  <button
                    type="button"
                    onClick={() => backupInputRef.current?.click()}
                    className="atelier-btn px-4 py-2 t-body"
                  >
                    <Upload className="w-3.5 h-3.5" />
 {t("恢复备份", "Restore backup")}
                  </button>
                  <input
                    ref={backupInputRef}
                    type="file"
                    accept={fileInputAccept(".json,application/json")}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleImportBackup(f);
                      e.target.value = "";
                    }}
                  />
                </div>
              </div>

              <div
                className="p-4 rounded-2xl border space-y-1.5 t-note"
                style={{ background: "var(--surface-2)", borderColor: "var(--border)" }}
              >
                <div className="font-semibold">{t("局域网访问", "Local network access")}</div>
                <p style={{ color: "var(--text-2)" }}>
                  服务默认绑定 <code className="font-mono">0.0.0.0</code>（前端 <code className="font-mono">5173</code> / 代理后端 <code className="font-mono">3847</code>）。{t("同一 Wi-Fi 下，在手机浏览器打开启动时显示的局域网地址。", "On the same Wi-Fi network, open the local address shown at startup.")}
                </p>
              </div>
            </div>
          )}
          </div>
        </div>

        {/* Sticky Footer Submit Bar on API Tab */}
        {tab === "api" && currentPreset && (
          <div
            className="px-4 sm:px-5 py-3 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0"
            style={{ background: "var(--surface)", borderColor: "var(--border)" }}
          >
            <div className="t-note min-w-0 sm:flex-1">
              {submitStatus.kind === "ok" ? (
                <span style={{ color: "var(--success)" }}>{submitStatus.text}</span>
              ) : submitStatus.kind === "warn" ? (
                <span style={{ color: "var(--warn)" }}>{submitStatus.text}</span>
              ) : (
                <span style={{ color: "var(--muted)" }}>
                  填完 Key 后点击「保存并验证连接」即可自动校验{" "}
                  {detectProviderTemplate(currentPreset)?.shortName || currentPreset.name} 并拉取可用模型
                </span>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="atelier-btn px-3 py-2 t-body"
              >
                {t("关闭", "Close")}
              </button>
              <button
                type="button"
                disabled={submittingApi}
                onClick={handleSubmitAndVerifyApi}
                data-submit-api-btn="true"
                className="atelier-btn atelier-btn-primary px-4 py-2 t-body"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{submittingApi ? "正在验证连接…" : t("保存并验证", "Save and verify")}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
