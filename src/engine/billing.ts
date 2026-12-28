import type {
  ApiPreset,
  ChatMessage,
  CurrencyRates,
  DisplayCurrency,
  ModelPriceEntry,
  TokenUsage,
} from "../types/models";

export interface CuratedOpenRouterModel {
  id: string;
  shortLabel: string;
  tag: string;
  desc: string;
  supportsClaudeLock: boolean;
  logic: number;
  speed: number;
  freedom: number;
  prose: number;
  costHint: string;
}

/** Live-verified latest OpenRouter RP / long-form narrative models (share 1 OpenRouter API Key) */
export const OPENROUTER_RP_MODELS: CuratedOpenRouterModel[] = [
  {
    id: "anthropic/claude-opus-5.6",
    shortLabel: "Opus 5.6",
    tag: "Claude 最新旗舰",
    desc: "Anthropic 最新顶配 Opus 5.6（$4/$20/M，1M 上下文），逻辑、伏笔掌控与长篇文笔均为顶级。",
    supportsClaudeLock: true,
    logic: 5,
    speed: 4,
    freedom: 4,
    prose: 5,
    costHint: "旗舰",
  },
  {
    id: "anthropic/claude-sonnet-5.6",
    shortLabel: "Sonnet 5.6",
    tag: "Claude 最新主力",
    desc: "Anthropic 最新主力 Sonnet 5.6（$2/$10/M，1M 上下文），速度快、文笔细腻稳健，日常长聊首选。",
    supportsClaudeLock: true,
    logic: 5,
    speed: 4,
    freedom: 4,
    prose: 5,
    costHint: "亲民",
  },
  {
    id: "anthropic/claude-fable-5.2",
    shortLabel: "Fable 5.2",
    tag: "Claude 叙事专精",
    desc: "Claude Fable 5.2（$8/$40/M，1M 上下文），专攻长篇文学与角色张力，支持纯净节点锁。",
    supportsClaudeLock: true,
    logic: 5,
    speed: 4,
    freedom: 4,
    prose: 5,
    costHint: "中高",
  },
  {
    id: "anthropic/claude-opus-5.5",
    shortLabel: "Opus 5.5",
    tag: "Claude 经典旗舰",
    desc: "Claude Opus 5.5（$4/$20/M，1M 上下文），长线多角色群像极稳，润色长卡质量高。",
    supportsClaudeLock: true,
    logic: 5,
    speed: 3,
    freedom: 4,
    prose: 5,
    costHint: "旗舰",
  },
  {
    id: "anthropic/claude-sonnet-5.5",
    shortLabel: "Sonnet 5.5",
    tag: "高性价比主力",
    desc: "Claude Sonnet 5.5（$2/$10/M，1M 上下文），文笔自然、性价比高，适合日常对话与润色。",
    supportsClaudeLock: true,
    logic: 4,
    speed: 4,
    freedom: 4,
    prose: 5,
    costHint: "亲民",
  },
  {
    id: "anthropic/claude-haiku-5.5",
    shortLabel: "Haiku 5.5",
    tag: "极速轻量",
    desc: "Claude Haiku 5.5（$0.1/$0.5/M，1M 上下文），极低延迟与成本，适合摘要、归档与快聊。",
    supportsClaudeLock: true,
    logic: 3,
    speed: 5,
    freedom: 4,
    prose: 4,
    costHint: "白菜价",
  },
  {
    id: "openai/gpt-6.3-astra",
    shortLabel: "GPT-6.3 Astra",
    tag: "GPT 最新旗舰",
    desc: "OpenAI 最新 GPT-6.3 Astra（$8/$40/M，1.05M 上下文），指令遵循极强、长篇结构稳定。",
    supportsClaudeLock: false,
    logic: 5,
    speed: 4,
    freedom: 4,
    prose: 5,
    costHint: "旗舰",
  },
  {
    id: "openai/gpt-6.2-astra",
    shortLabel: "GPT-6.2 Astra",
    tag: "GPT 主力旗舰",
    desc: "OpenAI GPT-6.2 Astra（$8/$40/M，1.05M 上下文），适合复杂世界观拆解与大卡润色。",
    supportsClaudeLock: false,
    logic: 5,
    speed: 4,
    freedom: 4,
    prose: 5,
    costHint: "旗舰",
  },
  {
    id: "openai/gpt-6.2-sol",
    shortLabel: "GPT-6.2 Sol",
    tag: "GPT 高速均衡",
    desc: "OpenAI GPT-6.2 Sol（$2/$10/M，1.05M 上下文），响应快、输出稳，长聊与润色性价比高。",
    supportsClaudeLock: false,
    logic: 5,
    speed: 5,
    freedom: 4,
    prose: 4,
    costHint: "亲民",
  },
  {
    id: "openai/gpt-6.2-sol-pro",
    shortLabel: "GPT-6.2 Sol Pro",
    tag: "GPT 推理均衡",
    desc: "OpenAI GPT-6.2 Sol Pro（$2/$10/M，1.05M 上下文），推理更深，适合复杂剧情逻辑。",
    supportsClaudeLock: false,
    logic: 5,
    speed: 4,
    freedom: 4,
    prose: 5,
    costHint: "中档",
  },
  {
    id: "openai/gpt-6.1-terra",
    shortLabel: "GPT-6.1 Terra",
    tag: "GPT 经济长文",
    desc: "OpenAI GPT-6.1 Terra（$1/$5/M，1.05M 上下文），便宜稳健，适合日常长篇连载。",
    supportsClaudeLock: false,
    logic: 4,
    speed: 4,
    freedom: 4,
    prose: 4,
    costHint: "实惠",
  },
  {
    id: "google/gemini-4-neon",
    shortLabel: "Gemini 4 Neon",
    tag: "Google 全能旗舰",
    desc: "Google Gemini 4 Neon（$3/$15/M，1M 上下文），超长上下文记忆稳、群像推进流畅。",
    supportsClaudeLock: false,
    logic: 5,
    speed: 4,
    freedom: 4,
    prose: 4,
    costHint: "中档",
  },
  {
    id: "google/gemini-4-carbon",
    shortLabel: "Gemini 4 Carbon",
    tag: "Google 深度旗舰",
    desc: "Google Gemini 4 Carbon（$4/$20/M，1M 上下文），强逻辑推理与世界观架构梳理。",
    supportsClaudeLock: false,
    logic: 5,
    speed: 3,
    freedom: 4,
    prose: 4,
    costHint: "中高",
  },
  {
    id: "google/gemini-4-hydrogen",
    shortLabel: "Gemini 4 Hydrogen",
    tag: "Google 高性价比",
    desc: "Google Gemini 4 Hydrogen（$1.5/$7.5/M，1M 上下文），速度快、长文成本低。",
    supportsClaudeLock: false,
    logic: 4,
    speed: 5,
    freedom: 4,
    prose: 4,
    costHint: "实惠",
  },
  {
    id: "x-ai/grok-4.7",
    shortLabel: "Grok 4.7",
    tag: "低审查最新旗舰",
    desc: "xAI 最新 Grok 4.7（$2/$6/M，500k 上下文），极少拒答、文风鲜活放得开。",
    supportsClaudeLock: false,
    logic: 5,
    speed: 4,
    freedom: 5,
    prose: 5,
    costHint: "性价比",
  },
  {
    id: "x-ai/grok-4.6",
    shortLabel: "Grok 4.6",
    tag: "低审查主力",
    desc: "xAI Grok 4.6（$2/$6/M，500k 上下文），角色性格鲜明、日常长聊稳定。",
    supportsClaudeLock: false,
    logic: 5,
    speed: 4,
    freedom: 5,
    prose: 5,
    costHint: "性价比",
  },
  {
    id: "deepseek/deepseek-v4-pro-0813",
    shortLabel: "DeepSeek V4 Pro",
    tag: "国模·高文笔",
    desc: "DeepSeek V4 Pro（$1.32/$3.96/M，1M 上下文），中文文笔极佳、审查宽松，极适合中文润色。",
    supportsClaudeLock: false,
    logic: 4,
    speed: 4,
    freedom: 5,
    prose: 5,
    costHint: "实惠",
  },
  {
    id: "deepseek/deepseek-v4.1-flash-1214",
    shortLabel: "DS V4.1 Flash",
    tag: "国模·极速白菜价",
    desc: "DeepSeek V4.1 Flash 1214（$0.02/$0.1/M，1M 上下文），超低价高速，畅聊与草稿利器。",
    supportsClaudeLock: false,
    logic: 3,
    speed: 5,
    freedom: 5,
    prose: 4,
    costHint: "白菜价",
  },
  {
    id: "qwen/qwen4-max",
    shortLabel: "Qwen4 Max",
    tag: "国模·通义旗舰",
    desc: "阿里通义千问 Qwen4 Max（$1.43/$4.28/M，1M 上下文），中文理解细腻、结构化输出稳。",
    supportsClaudeLock: false,
    logic: 5,
    speed: 4,
    freedom: 4,
    prose: 5,
    costHint: "实惠",
  },
  {
    id: "qwen/qwen4-35b-a3b",
    shortLabel: "Qwen4 35B-A3B",
    tag: "国模·轻量 MoE",
    desc: "通义千问 Qwen4 轻量激活版（$0.02/$0.15/M，1M 上下文），几乎白嫖价，响应极快。",
    supportsClaudeLock: false,
    logic: 3,
    speed: 5,
    freedom: 4,
    prose: 4,
    costHint: "白菜价",
  },
  {
    id: "z-ai/glm-5.4",
    shortLabel: "GLM 5.4",
    tag: "国模·智谱旗舰",
    desc: "智谱 GLM 5.4（$1.4/$4.4/M，1M 上下文），中文长文连贯度高、适合角色卡拆解与对话。",
    supportsClaudeLock: false,
    logic: 4,
    speed: 4,
    freedom: 4,
    prose: 4,
    costHint: "实惠",
  },
  {
    id: "moonshotai/kimi-k3.1-pro",
    shortLabel: "Kimi K3.1 Pro",
    tag: "国模·长文旗舰",
    desc: "月之暗面 Kimi K3.1 Pro（$0.3/$8/M，1M 上下文），超长记忆与叙事细节表现优秀。",
    supportsClaudeLock: false,
    logic: 4,
    speed: 4,
    freedom: 4,
    prose: 5,
    costHint: "实惠",
  },
  {
    id: "moonshotai/kimi-k3.2-flash",
    shortLabel: "Kimi K3.2 Flash",
    tag: "国模·高速长文",
    desc: "月之暗面 Kimi K3.2 Flash（$0.3/$1.2/M，1M 上下文），速度快、中文自然流畅。",
    supportsClaudeLock: false,
    logic: 4,
    speed: 5,
    freedom: 4,
    prose: 4,
    costHint: "便宜",
  },
  {
    id: "minimax/minimax-m4",
    shortLabel: "MiniMax M4",
    tag: "国模·情感对话",
    desc: "MiniMax M4（$0.8/$3.1/M，1M 上下文），角色语气自然、情绪张力饱满。",
    supportsClaudeLock: false,
    logic: 4,
    speed: 4,
    freedom: 4,
    prose: 5,
    costHint: "实惠",
  },
  {
    id: "minimax/minimax-m3.1-flash",
    shortLabel: "MiniMax M3.1 F",
    tag: "国模·轻量对话",
    desc: "MiniMax M3.1 Flash（$0.15/$0.6/M，1M 上下文），轻快便宜、日常互动顺滑。",
    supportsClaudeLock: false,
    logic: 3,
    speed: 5,
    freedom: 4,
    prose: 4,
    costHint: "便宜",
  },
];

export const DEFAULT_CURRENCY_RATES: CurrencyRates = {
  USD: 1,
  EUR: 0.92,
  CNY: 7.25,
};

export const DEFAULT_MODEL_PRICE_TABLE: ModelPriceEntry[] = [
  {
    id: "price_claude_opus_46",
    pattern: "claude-opus-4.6",
    label: "Claude Opus 4.6 / 4.5",
    inputPerM: 5,
    cacheReadPerM: 0.5,
    cacheWritePerM: 6.25,
    outputPerM: 25,
  },
  {
    id: "price_claude_opus_4",
    pattern: "claude-opus-4",
    label: "Claude Opus 4",
    inputPerM: 15,
    cacheReadPerM: 1.5,
    cacheWritePerM: 18.75,
    outputPerM: 75,
  },
  {
    id: "price_claude_sonnet_4",
    pattern: "claude-sonnet",
    label: "Claude Sonnet 4 / 3.7",
    inputPerM: 3,
    cacheReadPerM: 0.3,
    cacheWritePerM: 3.75,
    outputPerM: 15,
  },
  {
    id: "price_claude_haiku",
    pattern: "claude-haiku",
    label: "Claude Haiku 5.5 / 4.5",
    inputPerM: 1.0,
    cacheReadPerM: 0.1,
    cacheWritePerM: 1.25,
    outputPerM: 5,
  },
  {
    id: "price_grok_47",
    pattern: "grok-4.7",
    label: "xAI Grok 4.7",
    inputPerM: 2.0,
    cacheReadPerM: 0.5,
    cacheWritePerM: 2.0,
    outputPerM: 6.0,
  },
  {
    id: "price_grok_46",
    pattern: "grok-4.6",
    label: "xAI Grok 4.6",
    inputPerM: 2.0,
    cacheReadPerM: 0.5,
    cacheWritePerM: 2.0,
    outputPerM: 6.0,
  },
  {
    id: "price_deepseek_reasoner",
    pattern: "deepseek-reasoner",
    label: "DeepSeek Reasoner (R1)",
    inputPerM: 0.55,
    cacheReadPerM: 0.14,
    cacheWritePerM: 0.55,
    outputPerM: 2.19,
  },
  {
    id: "price_deepseek_chat",
    pattern: "deepseek",
    label: "DeepSeek Chat (V3)",
    inputPerM: 0.27,
    cacheReadPerM: 0.07,
    cacheWritePerM: 0.27,
    outputPerM: 1.1,
  },
  {
    id: "price_gpt6",
    pattern: "gpt-6",
    label: "OpenAI GPT-6.x",
    inputPerM: 2.0,
    cacheReadPerM: 0.2,
    cacheWritePerM: 2.0,
    outputPerM: 12,
  },
  {
    id: "price_gpt5",
    pattern: "gpt-5",
    label: "OpenAI GPT-5",
    inputPerM: 1.25,
    cacheReadPerM: 0.125,
    cacheWritePerM: 1.25,
    outputPerM: 10,
  },
  {
    id: "price_gpt41",
    pattern: "gpt-4.1",
    label: "OpenAI GPT-4.1",
    inputPerM: 2.0,
    cacheReadPerM: 0.5,
    cacheWritePerM: 2.0,
    outputPerM: 8,
  },
  {
    id: "price_gpt4o",
    pattern: "gpt-4o",
    label: "OpenAI GPT-4o",
    inputPerM: 2.5,
    cacheReadPerM: 1.25,
    cacheWritePerM: 2.5,
    outputPerM: 10,
  },
  {
    id: "price_gemini4_neon",
    pattern: "gemini-4-neon",
    label: "Google Gemini 4 Neon",
    inputPerM: 1.5,
    cacheReadPerM: 0.35,
    cacheWritePerM: 1.5,
    outputPerM: 10,
  },
  {
    id: "price_gemini4_hydrogen",
    pattern: "gemini-4-hydrogen",
    label: "Google Gemini 4 Hydrogen",
    inputPerM: 0.35,
    cacheReadPerM: 0.08,
    cacheWritePerM: 0.35,
    outputPerM: 2.5,
  },
  {
    id: "price_gemini_pro",
    pattern: "gemini-2.5-pro",
    label: "Google Gemini 2.5 Pro",
    inputPerM: 1.25,
    cacheReadPerM: 0.31,
    cacheWritePerM: 1.25,
    outputPerM: 10,
  },
  {
    id: "price_gemini_flash",
    pattern: "gemini-2.5-flash",
    label: "Google Gemini 2.5 Flash",
    inputPerM: 0.3,
    cacheReadPerM: 0.075,
    cacheWritePerM: 0.3,
    outputPerM: 2.5,
  },
  {
    id: "price_grok",
    pattern: "grok",
    label: "xAI Grok",
    inputPerM: 3.0,
    cacheReadPerM: 0.75,
    cacheWritePerM: 3.0,
    outputPerM: 15,
  },
];

export function currencySymbol(currency: DisplayCurrency): string {
  switch (currency) {
    case "EUR":
      return "€";
    case "CNY":
      return "¥";
    default:
      return "$";
  }
}

export function formatTokenCount(tokens: number): string {
  const n = Math.max(0, Math.round(tokens || 0));
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}k`;
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

export function shortProviderName(providerName?: string): string {
  if (!providerName) return "";
  const raw = providerName.trim();
  if (/google\s*vertex/i.test(raw)) return "Vertex";
  if (/amazon\s*bedrock/i.test(raw)) return "Bedrock";
  if (/anthropic/i.test(raw)) return "Anthropic";
  if (/azure/i.test(raw)) return "Azure";
  if (/deepseek/i.test(raw)) return "DeepSeek";
  if (/openai/i.test(raw)) return "OpenAI";
  return raw.length > 14 ? raw.slice(0, 14) : raw;
}

export function computeEstimatedSavedPct(
  promptTokens: number,
  cachedTokens: number,
  cacheWriteTokens = 0
): number {
  if (!promptTokens || promptTokens <= 0 || !cachedTokens || cachedTokens <= 0) return 0;
  // Standard Anthropic/Vertex cache read is 0.1x (90% off), cache write is 1.25x (+25% surcharge)
  const effectiveCached = Math.min(promptTokens, Math.max(0, cachedTokens));
  const effectiveWrite = Math.min(
    Math.max(0, promptTokens - effectiveCached),
    Math.max(0, cacheWriteTokens)
  );
  const netSavedRatio = (effectiveCached * 0.9 - effectiveWrite * 0.25) / promptTokens;
  return Math.max(0, Math.min(90, Math.round(netSavedRatio * 100)));
}

export function matchModelPrice(
  model: string | undefined,
  priceTable: ModelPriceEntry[] = DEFAULT_MODEL_PRICE_TABLE
): ModelPriceEntry {
  const m = (model || "").toLowerCase();
  const table = priceTable.length ? priceTable : DEFAULT_MODEL_PRICE_TABLE;
  // Prefer more specific (longer) pattern match first
  const sorted = [...table].sort((a, b) => b.pattern.length - a.pattern.length);
  for (const row of sorted) {
    const p = row.pattern.trim().toLowerCase();
    if (p && m.includes(p)) return row;
  }
  // Fallback to Sonnet-class baseline
  return (
    table.find((r) => r.pattern.toLowerCase().includes("sonnet")) || {
      id: "fallback",
      pattern: "*",
      label: "默认估算单价",
      inputPerM: 3,
      cacheReadPerM: 0.3,
      cacheWritePerM: 3.75,
      outputPerM: 15,
    }
  );
}

export function estimateCostUsd(
  tokens: {
    promptTokens: number;
    cachedTokens: number;
    cacheWriteTokens: number;
    completionTokens: number;
  },
  model?: string,
  priceTable?: ModelPriceEntry[]
): number {
  const row = matchModelPrice(model, priceTable);
  const prompt = Math.max(0, tokens.promptTokens || 0);
  const cached = Math.min(prompt, Math.max(0, tokens.cachedTokens || 0));
  const cacheWrite = Math.min(Math.max(0, prompt - cached), Math.max(0, tokens.cacheWriteTokens || 0));
  const uncached = Math.max(0, prompt - cached - cacheWrite);
  const completion = Math.max(0, tokens.completionTokens || 0);

  const usd =
    (uncached * row.inputPerM +
      cached * row.cacheReadPerM +
      cacheWrite * row.cacheWritePerM +
      completion * row.outputPerM) /
    1_000_000;
  return Math.max(0, usd);
}

/**
 * Normalizes legacy or partial TokenUsage into a complete canonical TokenUsage object
 * with both canonical fields (promptTokens/cachedTokens/...) and legacy aliases in sync.
 */
export function normalizeTokenUsage(
  raw: Partial<TokenUsage>,
  opts?: {
    model?: string;
    priceTable?: ModelPriceEntry[];
  }
): TokenUsage {
  const cachedTokens = Math.max(0, Math.round(raw.cachedTokens ?? raw.cacheReadTokens ?? 0));
  const cacheWriteTokens = Math.max(
    0,
    Math.round(raw.cacheWriteTokens ?? raw.cacheCreationTokens ?? 0)
  );
  const rawPrompt = Math.max(0, Math.round(raw.promptTokens ?? raw.inputTokens ?? 0));
  const promptTokens = Math.max(rawPrompt, cachedTokens);
  const completionTokens = Math.max(
    0,
    Math.round(raw.completionTokens ?? raw.outputTokens ?? 0)
  );
  const model = raw.model || opts?.model;

  let costUsd = typeof raw.costUsd === "number" && Number.isFinite(raw.costUsd)
    ? Math.max(0, raw.costUsd)
    : undefined;
  let isEstimatedCost = Boolean(raw.isEstimatedCost);

  if (costUsd === undefined && (promptTokens > 0 || completionTokens > 0)) {
    costUsd = estimateCostUsd(
      { promptTokens, cachedTokens, cacheWriteTokens, completionTokens },
      model,
      opts?.priceTable
    );
    isEstimatedCost = true;
  }

  const estimatedSavedPct =
    typeof raw.estimatedSavedPct === "number"
      ? raw.estimatedSavedPct
      : computeEstimatedSavedPct(promptTokens, cachedTokens, cacheWriteTokens);

  return {
    promptTokens,
    cachedTokens,
    cacheWriteTokens,
    completionTokens,
    costUsd,
    isEstimatedCost,
    providerName: raw.providerName,
    generationId: raw.generationId,
    estimatedSavedPct,
    model,
    // Keep legacy aliases synchronized
    inputTokens: promptTokens,
    cacheReadTokens: cachedTokens,
    cacheCreationTokens: cacheWriteTokens,
    outputTokens: completionTokens,
  };
}

export function convertUsd(
  usd: number,
  currency: DisplayCurrency,
  rates: CurrencyRates = DEFAULT_CURRENCY_RATES
): number {
  const rate =
    currency === "EUR"
      ? Number(rates.EUR) || DEFAULT_CURRENCY_RATES.EUR
      : currency === "CNY"
      ? Number(rates.CNY) || DEFAULT_CURRENCY_RATES.CNY
      : 1;
  return Math.max(0, usd) * rate;
}

export function formatMoney(
  usd: number | undefined,
  currency: DisplayCurrency,
  rates: CurrencyRates = DEFAULT_CURRENCY_RATES,
  opts?: { estimated?: boolean; compact?: boolean }
): string {
  const sym = currencySymbol(currency);
  const prefix = opts?.estimated ? "~" : "";
  const val = convertUsd(usd || 0, currency, rates);
  if (val === 0) return `${prefix}${sym}0.00`;
  if (opts?.compact) {
    if (val < 0.01) return `${prefix}${sym}${val.toFixed(4)}`;
    return `${prefix}${sym}${val.toFixed(2)}`;
  }
  if (val < 0.001) return `${prefix}${sym}${val.toFixed(5)}`;
  if (val < 0.1) return `${prefix}${sym}${val.toFixed(4)}`;
  return `${prefix}${sym}${val.toFixed(2)}`;
}

export interface SessionBillingSummary {
  turns: number;
  totalPromptTokens: number;
  totalCachedTokens: number;
  totalCacheWriteTokens: number;
  totalCompletionTokens: number;
  totalCostUsd: number;
  hasEstimated: boolean;
  allEstimated: boolean;
  cacheHitRatePct: number;
  estimatedSavedPct: number;
  providerCounts: Record<string, number>;
}

export function computeSessionBillingSummary(
  messages: ChatMessage[],
  priceTable?: ModelPriceEntry[]
): SessionBillingSummary {
  let turns = 0;
  let totalPromptTokens = 0;
  let totalCachedTokens = 0;
  let totalCacheWriteTokens = 0;
  let totalCompletionTokens = 0;
  let totalCostUsd = 0;
  let estimatedTurns = 0;
  const providerCounts: Record<string, number> = {};

  for (const msg of messages) {
    if (msg.role !== "assistant") continue;
    const swipe = msg.swipes[msg.activeSwipeIndex] || msg.swipes[0];
    if (!swipe?.usage) continue;
    const u = normalizeTokenUsage(swipe.usage, { priceTable });
    turns++;
    totalPromptTokens += u.promptTokens;
    totalCachedTokens += u.cachedTokens;
    totalCacheWriteTokens += u.cacheWriteTokens;
    totalCompletionTokens += u.completionTokens;
    totalCostUsd += u.costUsd || 0;
    if (u.isEstimatedCost) estimatedTurns++;
    if (u.providerName) {
      providerCounts[u.providerName] = (providerCounts[u.providerName] || 0) + 1;
    }
  }

  const cacheHitRatePct =
    totalPromptTokens > 0
      ? Math.min(100, Math.round((totalCachedTokens / totalPromptTokens) * 100))
      : 0;

  return {
    turns,
    totalPromptTokens,
    totalCachedTokens,
    totalCacheWriteTokens,
    totalCompletionTokens,
    totalCostUsd,
    hasEstimated: estimatedTurns > 0,
    allEstimated: turns > 0 && estimatedTurns === turns,
    cacheHitRatePct,
    estimatedSavedPct: computeEstimatedSavedPct(
      totalPromptTokens,
      totalCachedTokens,
      totalCacheWriteTokens
    ),
    providerCounts,
  };
}

export interface ProviderBillingInfo {
  providerLabel: string;
  url: string;
  isCustom: boolean;
  isOpenRouter: boolean;
}

export function isOpenRouterPreset(preset: ApiPreset | null | undefined): boolean {
  if (!preset) return false;
  const base = (preset.baseUrl || "").toLowerCase();
  return preset.protocol === "openrouter" || base.includes("openrouter.ai");
}

/**
 * Automatically maps the active API preset's provider / Base URL to its official
 * billing & top-up URL, or uses the user's optional custom `billingUrl`.
 * Returns `null` for unknown third-party relays without a custom `billingUrl`
 * so the UI hides the top-up button cleanly.
 */
export function resolveProviderBillingInfo(
  preset: ApiPreset | null | undefined
): ProviderBillingInfo | null {
  if (!preset) return null;

  const isOR = isOpenRouterPreset(preset);
  const custom = (preset.billingUrl || "").trim();
  if (custom && /^https?:\/\//i.test(custom)) {
    return {
      providerLabel: isOR ? "OpenRouter" : "自定义节点",
      url: custom,
      isCustom: true,
      isOpenRouter: isOR,
    };
  }

  const base = (preset.baseUrl || "").toLowerCase();

  if (base.includes("openrouter.ai")) {
    return {
      providerLabel: "OpenRouter",
      url: "https://openrouter.ai/settings/credits",
      isCustom: false,
      isOpenRouter: true,
    };
  }
  if (base.includes("anthropic.com")) {
    return {
      providerLabel: "Anthropic",
      url: "https://console.anthropic.com/settings/billing",
      isCustom: false,
      isOpenRouter: false,
    };
  }
  if (base.includes("deepseek.com")) {
    return {
      providerLabel: "DeepSeek",
      url: "https://platform.deepseek.com/top_up",
      isCustom: false,
      isOpenRouter: false,
    };
  }
  if (base.includes("openai.com")) {
    return {
      providerLabel: "OpenAI",
      url: "https://platform.openai.com/settings/organization/billing/overview",
      isCustom: false,
      isOpenRouter: false,
    };
  }
  if (base.includes("generativelanguage.googleapis.com") || preset.protocol === "gemini") {
    return {
      providerLabel: "Google AI Studio",
      url: "https://aistudio.google.com/app/plan_information",
      isCustom: false,
      isOpenRouter: false,
    };
  }
  if (base.includes("api.x.ai")) {
    return {
      providerLabel: "xAI Grok",
      url: "https://console.x.ai/",
      isCustom: false,
      isOpenRouter: false,
    };
  }

  // Fallback by explicit official protocol ONLY when baseUrl is empty
  if (!base.trim()) {
    if (preset.protocol === "openrouter") {
      return {
        providerLabel: "OpenRouter",
        url: "https://openrouter.ai/settings/credits",
        isCustom: false,
        isOpenRouter: true,
      };
    }
    if (preset.protocol === "anthropic") {
      return {
        providerLabel: "Anthropic",
        url: "https://console.anthropic.com/settings/billing",
        isCustom: false,
        isOpenRouter: false,
      };
    }
  }

  // Unknown third-party relay without custom billingUrl -> hide top-up button
  return null;
}

/**
 * Sums multiple TokenUsage snapshots (e.g. multi-pass AI polish or multi-turn AI persona builder).
 */
export function mergeTokenUsages(
  list: Array<TokenUsage | undefined | null>,
  priceTable?: ModelPriceEntry[]
): TokenUsage | undefined {
  const valid = list.filter((u): u is TokenUsage => Boolean(u));
  if (valid.length === 0) return undefined;

  let promptTokens = 0;
  let cachedTokens = 0;
  let cacheWriteTokens = 0;
  let completionTokens = 0;
  let costUsd = 0;
  let anyEstimated = false;
  let lastModel = "";
  let lastProvider = "";

  for (const raw of valid) {
    const u = normalizeTokenUsage(raw, { model: raw.model, priceTable });
    promptTokens += u.promptTokens;
    cachedTokens += u.cachedTokens;
    cacheWriteTokens += u.cacheWriteTokens;
    completionTokens += u.completionTokens;
    costUsd += u.costUsd || 0;
    if (u.isEstimatedCost) anyEstimated = true;
    if (u.model) lastModel = u.model;
    if (u.providerName) lastProvider = u.providerName;
  }

  return normalizeTokenUsage(
    {
      promptTokens,
      cachedTokens,
      cacheWriteTokens,
      completionTokens,
      costUsd,
      isEstimatedCost: anyEstimated,
      model: lastModel || undefined,
      providerName: lastProvider || undefined,
    },
    { model: lastModel || undefined, priceTable }
  );
}

/**
 * Concise single-line usage & cost summary for toast notifications.
 */
export function formatUsageBriefText(
  usage?: TokenUsage | null,
  currency: DisplayCurrency = "CNY",
  rates: CurrencyRates = DEFAULT_CURRENCY_RATES
): string {
  if (!usage) return "";
  const p = usage.promptTokens || usage.inputTokens || 0;
  const c = usage.completionTokens || usage.outputTokens || 0;
  if (p + c <= 0 && !usage.costUsd) return "";
  const isFree =
    !usage.costUsd && /ollama|lmstudio|local/i.test(usage.providerName || usage.model || "");
  const cost = isFree
    ? "本地免费"
    : formatMoney(usage.costUsd || 0, currency, rates, {
        estimated: usage.isEstimatedCost,
      });
  return `输入 ${p.toLocaleString()} / 输出 ${c.toLocaleString()} tokens · ${cost}`;
}
