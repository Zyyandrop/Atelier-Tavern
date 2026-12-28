import type { ApiPreset, ApiProtocol } from "../types/models";
import { OPENROUTER_RP_MODELS, type CuratedOpenRouterModel } from "./billing";

export interface ProviderModelItem {
  id: string;
  shortLabel: string;
  tag: string;
  desc: string;
  logic: number;
  speed: number;
  freedom: number;
  prose: number;
  costHint: string;
  supportsClaudeLock?: boolean;
}

export interface ProviderTemplate {
  id: string;
  name: string;
  shortName: string;
  region: "global" | "cn" | "local";
  badge: string;
  protocol: ApiProtocol;
  baseUrl: string;
  /** Optional alternate Coding Plan endpoint URL for 1-click switching */
  codingPlanUrl?: string;
  standardUrl?: string;
  billingUrl: string;
  keyHint: string;
  requiresKey: boolean;
  defaultModel: string;
  defaultShortLabel: string;
  desc: string;
  models: ProviderModelItem[];
}

export interface LocalOpenSourceModelDownload {
  id: string;
  name: string;
  sizeHint: string;
  vramHint: string;
  desc: string;
  ollamaCommand: string;
  ggufUrl: string;
  recommended?: boolean;
}

export const LOCAL_OPEN_SOURCE_MODELS: LocalOpenSourceModelDownload[] = [
  {
    id: "qwen3:8b",
    name: "Qwen3 8B（中文叙事/拆卡主力）",
    sizeHint: "约 5.2 GB",
    vramHint: "8GB 显存 / 12GB 手机内存",
    desc: "支持中文和 JSON 输出，可用于 FurryBar → AT 迁移和创建身份。",
    ollamaCommand: "ollama pull qwen3:8b",
    ggufUrl: "https://huggingface.co/Qwen/Qwen3-8B-GGUF",
    recommended: true,
  },
  {
    id: "qwen2.5:7b",
    name: "Qwen2.5 7B Instruct（经典稳健）",
    sizeHint: "约 4.7 GB",
    vramHint: "6-8GB 显存 / 8GB+ 内存",
    desc: "中文指令遵循极稳，适合快速格式拆解、角色卡中文润色与世界书抽取。",
    ollamaCommand: "ollama pull qwen2.5:7b",
    ggufUrl: "https://huggingface.co/Qwen/Qwen2.5-7B-Instruct-GGUF",
  },
  {
    id: "qwen3:4b",
    name: "Qwen3 4B（手机端离线首选）",
    sizeHint: "约 2.6 GB",
    vramHint: "4GB 显存 / 6GB 手机内存",
    desc: "体积极小、速度快，非常适合安卓手机通过 PocketPal / ChatterUI / Termux 本地离线运行。",
    ollamaCommand: "ollama pull qwen3:4b",
    ggufUrl: "https://huggingface.co/Qwen/Qwen3-4B-GGUF",
    recommended: true,
  },
  {
    id: "gemma3:12b",
    name: "Gemma 3 12B（高文笔长篇）",
    sizeHint: "约 8.1 GB",
    vramHint: "12GB 显存",
    desc: "文笔自然、角色扮演感强，适合中高端显卡本地跑长篇 Furry 剧情与格式适配。",
    ollamaCommand: "ollama pull gemma3:12b",
    ggufUrl: "https://huggingface.co/bartowski/google_gemma-3-12b-it-GGUF",
  },
  {
    id: "deepseek-r1:8b",
    name: "DeepSeek R1 Distill 8B（强推理）",
    sizeHint: "约 4.9 GB",
    vramHint: "8GB 显存",
    desc: "带完整思维链推理，适合梳理复杂世界观、剧情表与知情边界。",
    ollamaCommand: "ollama pull deepseek-r1:8b",
    ggufUrl: "https://huggingface.co/bartowski/DeepSeek-R1-Distill-Qwen-7B-GGUF",
  },
];

export const PROVIDER_TEMPLATES: ProviderTemplate[] = [
  {
    id: "openrouter",
    name: "OpenRouter",
    shortName: "OpenRouter",
    region: "global",
    badge: "国际聚合",
    protocol: "openrouter",
    baseUrl: "https://openrouter.ai/api/v1",
    billingUrl: "https://openrouter.ai/settings/credits",
    keyHint: "sk-or-v1-...",
    requiresKey: true,
    defaultModel: "anthropic/claude-sonnet-5.5",
    defaultShortLabel: "Sonnet 5.5",
    desc: "一个 Key 畅用 Claude 5 / Opus / DeepSeek V4 / Gemini 4，支持 5m 缓存省钱与真实账单。",
    models: OPENROUTER_RP_MODELS.map((m: CuratedOpenRouterModel) => ({ ...m })),
  },
  {
    id: "venice",
    name: "Venice.ai",
    shortName: "Venice.ai",
    region: "global",
    badge: "零数据留存",
    protocol: "openai",
    baseUrl: "https://api.venice.ai/api/v1",
    billingUrl: "https://venice.ai/settings/api",
    keyHint: "venice-...",
    requiresKey: true,
    defaultModel: "llama-3.3-70b",
    defaultShortLabel: "Venice Llama",
    desc: "主打隐私保护与零数据留存（ZDR），兼容 OpenAI 格式的文本与生图 API（如 FLUX 系）。",
    models: [
      {
        id: "llama-3.3-70b",
        shortLabel: "Llama 3.3 70B",
        tag: "默认主力",
        desc: "Venice 托管开源大模型，适合角色扮演与长对话。",
        logic: 4,
        speed: 4,
        freedom: 5,
        prose: 4,
        costHint: "按量计费",
      },
      {
        id: "mistral-31-24b",
        shortLabel: "Mistral 24B",
        tag: "轻量快速",
        desc: "响应快、开销低，适合日常推进与轻剧情。",
        logic: 3,
        speed: 5,
        freedom: 4,
        prose: 3,
        costHint: "低价",
      },
    ],
  },
  {
    id: "openai_official",
    name: "OpenAI 官方 API",
    shortName: "OpenAI 官方",
    region: "global",
    badge: "官方直连",
    protocol: "openai",
    baseUrl: "https://api.openai.com/v1",
    billingUrl: "https://platform.openai.com/settings/organization/billing/overview",
    keyHint: "sk-proj-... 或 sk-...",
    requiresKey: true,
    defaultModel: "gpt-6.2-astra",
    defaultShortLabel: "GPT-6.2 Astra",
    desc: "直连 OpenAI 官方接口（2026-12 最新 GPT-6.2 / 6.1 系列），自动适配 max_completion_tokens，连上 Key 后点拉取即可同步账号最新模型。",
    models: [
      {
        id: "gpt-6.2-astra",
        shortLabel: "GPT-6.2 Astra",
        tag: "最新主力旗舰",
        desc: "2026-11 OpenAI 最新主力模型，长篇上下文连贯度、叙事细节与指令遵循极强。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "中档",
      },
      {
        id: "gpt-6.2-astra-pro",
        shortLabel: "GPT-6.2 Pro",
        tag: "顶配旗舰",
        desc: "GPT-6.2 Astra Pro 顶配版，适合超复杂多线大世界、推理与长线伏笔掌控。",
        logic: 5,
        speed: 3,
        freedom: 4,
        prose: 5,
        costHint: "旗舰",
      },
      {
        id: "gpt-6.2-sol",
        shortLabel: "GPT-6.2 Sol",
        tag: "高速均衡",
        desc: "GPT-6.2 Sol，响应迅速且文笔自然流畅，适合高频日常长聊。",
        logic: 5,
        speed: 5,
        freedom: 4,
        prose: 5,
        costHint: "实惠",
      },
      {
        id: "gpt-6.2-sol-pro",
        shortLabel: "GPT-6.2 Sol Pro",
        tag: "高质感推理",
        desc: "GPT-6.2 Sol Pro，兼顾深度推理与细腻文风。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "中高",
      },
      {
        id: "gpt-6.1-terra",
        shortLabel: "GPT-6.1 Terra",
        tag: "经典稳健",
        desc: "GPT-6.1 Terra，稳定均衡的上一代长文主力。",
        logic: 4,
        speed: 4,
        freedom: 4,
        prose: 4,
        costHint: "实惠",
      },
    ],
  },
  {
    id: "anthropic_official",
    name: "Anthropic 官方 API",
    shortName: "Anthropic",
    region: "global",
    badge: "原生 Claude",
    protocol: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    billingUrl: "https://console.anthropic.com/settings/billing",
    keyHint: "sk-ant-api03-...（官方 Console API Key，需境外网络）",
    requiresKey: true,
    defaultModel: "claude-fable-5.2",
    defaultShortLabel: "Fable 5.2",
    desc: "直连 Anthropic /v1/messages 原生协议，支持原生 Prompt Caching（5m/1h）与深度思考；国内用户若担心官方风控，建议改用 OpenRouter。",
    models: [
      {
        id: "claude-fable-5.2",
        shortLabel: "Fable 5.2",
        tag: "最新长篇叙事",
        desc: "2026-11 最新 Claude 叙事专精旗舰，长篇文学张力与人物细腻度拉满。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "中高",
      },
      {
        id: "claude-opus-5.5",
        shortLabel: "Opus 5.5",
        tag: "顶配旗舰",
        desc: "Claude Opus 5.5 顶级逻辑与长线伏笔掌控，适合大世界群像剧本。",
        logic: 5,
        speed: 3,
        freedom: 4,
        prose: 5,
        costHint: "旗舰",
      },
      {
        id: "claude-sonnet-5.5",
        shortLabel: "Sonnet 5.5",
        tag: "高性价比主力",
        desc: "Claude Sonnet 5.5，速度快、文笔稳、日常长聊主力。",
        logic: 4,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "亲民",
      },
      {
        id: "claude-haiku-5.5",
        shortLabel: "Haiku 5.5",
        tag: "极速轻量",
        desc: "Claude Haiku 5.5，极低延迟与成本，适合快节奏对话与记忆归档。",
        logic: 3,
        speed: 5,
        freedom: 4,
        prose: 4,
        costHint: "白菜价",
      },
      {
        id: "claude-opus-5",
        shortLabel: "Opus 5",
        tag: "经典旗舰",
        desc: "Claude Opus 5，稳定细腻的电影感长篇叙事。",
        logic: 5,
        speed: 3,
        freedom: 4,
        prose: 5,
        costHint: "旗舰",
      },
    ],
  },
  {
    id: "google_gemini",
    name: "Google Gemini 官方（AI Studio）",
    shortName: "Google Gemini",
    region: "global",
    badge: "原生防误杀",
    protocol: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    billingUrl: "https://aistudio.google.com/app/plan_information",
    keyHint: "AIzaSy...（Google AI Studio Key，含免费测试额度）",
    requiresKey: true,
    defaultModel: "gemini-4-neon",
    defaultShortLabel: "Gemini 4 Neon",
    desc: "原生 Gemini 协议直连 AI Studio（2026-12 最新 Gemini 4 系列），自动开启全 5 项 BLOCK_NONE 防误杀与原生思维链，支持一键拉取账号全部最新模型。",
    models: [
      {
        id: "gemini-4-neon",
        shortLabel: "Gemini 4 Neon",
        tag: "最新旗舰",
        desc: "2026-11 Google Gemini 4 Neon 旗舰，超大上下文大世界、群像与细节记忆力极强。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "中档",
      },
      {
        id: "gemini-4-hydrogen",
        shortLabel: "Gemini 4 H",
        tag: "高速高性价比",
        desc: "Gemini 4 Hydrogen，速度快、单价低、长上下文日常长聊主力。",
        logic: 4,
        speed: 5,
        freedom: 4,
        prose: 4,
        costHint: "实惠",
      },
      {
        id: "gemini-4-carbon",
        shortLabel: "Gemini 4 C",
        tag: "均衡主力",
        desc: "Gemini 4 Carbon，兼顾逻辑推理与叙事连贯性。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "中档",
      },
      {
        id: "gemini-3.8-flash",
        shortLabel: "Gemini 3.8 F",
        tag: "极省轻量",
        desc: "极低成本高速模型，适合高频互动、实时翻译与记忆后台归档。",
        logic: 4,
        speed: 5,
        freedom: 4,
        prose: 4,
        costHint: "白菜价",
      },
    ],
  },
  {
    id: "xai_grok",
    name: "xAI Grok 官方 API",
    shortName: "xAI Grok",
    region: "global",
    badge: "低审查直连",
    protocol: "openai",
    baseUrl: "https://api.x.ai/v1",
    billingUrl: "https://console.x.ai/",
    keyHint: "xai-...",
    requiresKey: true,
    defaultModel: "grok-4.7",
    defaultShortLabel: "Grok 4.7",
    desc: "xAI 官方接口（最新 Grok 4.7 / 4.6 系列），审查极宽松、角色张力与成年人剧情放得开。",
    models: [
      {
        id: "grok-4.7",
        shortLabel: "Grok 4.7",
        tag: "最新低审查旗舰",
        desc: "xAI 最新 Grok 4.7 主力旗舰，推理强、尺度极宽松，适合高张力成年人向长篇剧情。",
        logic: 5,
        speed: 4,
        freedom: 5,
        prose: 5,
        costHint: "中档",
      },
      {
        id: "grok-4.6",
        shortLabel: "Grok 4.6",
        tag: "均衡主力",
        desc: "Grok 4.6，文风鲜活直白、角色感强且极少拒答。",
        logic: 5,
        speed: 4,
        freedom: 5,
        prose: 5,
        costHint: "中档",
      },
      {
        id: "grok-4.5",
        shortLabel: "Grok 4.5",
        tag: "高性价比",
        desc: "响应快、价格更亲民的低审查主力模型。",
        logic: 4,
        speed: 5,
        freedom: 5,
        prose: 4,
        costHint: "实惠",
      },
    ],
  },
  {
    id: "deepseek",
    name: "DeepSeek 官方 API",
    shortName: "DeepSeek",
    region: "cn",
    badge: "国内直连",
    protocol: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    billingUrl: "https://platform.deepseek.com/top_up",
    keyHint: "sk-...",
    requiresKey: true,
    defaultModel: "deepseek-chat",
    defaultShortLabel: "DS Chat",
    desc: "国内直连免梯子，中文文笔极佳、审查宽松、价格实惠且自带自动上下文缓存。",
    models: [
      {
        id: "deepseek-chat",
        shortLabel: "DS Chat",
        tag: "主力对话",
        desc: "DeepSeek 官方最新非思考主力模型（V3/V4 系列），文笔自然、速度快、性价比高。",
        logic: 4,
        speed: 5,
        freedom: 5,
        prose: 5,
        costHint: "超实惠",
      },
      {
        id: "deepseek-reasoner",
        shortLabel: "DS Reasoner",
        tag: "深度思考",
        desc: "DeepSeek 官方推理模型（R1 系列），自带完整思考过程，适合复杂悬疑与角色卡重构。",
        logic: 5,
        speed: 3,
        freedom: 5,
        prose: 5,
        costHint: "实惠",
      },
    ],
  },
  {
    id: "zhipu_coding",
    name: "智谱 BigModel / Coding Plan",
    shortName: "智谱 GLM",
    region: "cn",
    badge: "Coder Plan",
    protocol: "openai",
    baseUrl: "https://open.bigmodel.cn/api/coding/paas/v4",
    codingPlanUrl: "https://open.bigmodel.cn/api/coding/paas/v4",
    standardUrl: "https://open.bigmodel.cn/api/paas/v4",
    billingUrl: "https://open.bigmodel.cn/finance/overview",
    keyHint: "智谱 API Key（含 Coding Plan 专属 Key）",
    requiresKey: true,
    defaultModel: "glm-4.7",
    defaultShortLabel: "GLM 4.7",
    desc: "支持智谱 GLM Coding Plan 包月套餐与标准按量接口，一键切换端点，国内高速直连。",
    models: [
      {
        id: "glm-4.7",
        shortLabel: "GLM 4.7",
        tag: "Coding 主力",
        desc: "智谱最新旗舰 GLM-4.7，长上下文指令遵循极稳，Coding Plan 包月直接可用。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 4,
        costHint: "包月/实惠",
      },
      {
        id: "glm-4.5",
        shortLabel: "GLM 4.5",
        tag: "均衡主力",
        desc: "智谱 GLM-4.5，逻辑清晰、回复流畅，适合长篇角色扮演与格式适配。",
        logic: 4,
        speed: 4,
        freedom: 4,
        prose: 4,
        costHint: "包月/亲民",
      },
      {
        id: "glm-4.5-air",
        shortLabel: "GLM 4.5 Air",
        tag: "极速轻量",
        desc: "响应极快、额度消耗低，适合高频日常对话与快速拆卡。",
        logic: 3,
        speed: 5,
        freedom: 4,
        prose: 4,
        costHint: "超省",
      },
      {
        id: "glm-4-plus",
        shortLabel: "GLM 4 Plus",
        tag: "标准旗舰",
        desc: "智谱标准接口旗舰，中文文笔细腻稳定。",
        logic: 4,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "亲民",
      },
    ],
  },
  {
    id: "aliyun_coding",
    name: "阿里云百炼 / 通义 Coding Plan",
    shortName: "阿里百炼",
    region: "cn",
    badge: "Coder Plan",
    protocol: "openai",
    baseUrl: "https://coding.dashscope.aliyuncs.com/v1",
    codingPlanUrl: "https://coding.dashscope.aliyuncs.com/v1",
    standardUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    billingUrl: "https://bailian.console.aliyun.com/",
    keyHint: "sk-sp-...（Coding Plan）或 sk-...（标准百炼）",
    requiresKey: true,
    defaultModel: "qwen3-coder-plus",
    defaultShortLabel: "Qwen3 Coder+",
    desc: "支持阿里云百炼 Coding Plan 包月（sk-sp- Key）及标准百炼（通义千问/DeepSeek/GLM/Kimi）。",
    models: [
      {
        id: "qwen3-coder-plus",
        shortLabel: "Qwen3 Coder+",
        tag: "Coding 主力",
        desc: "通义 Coding Plan 核心模型，结构化格式与长篇世界书规则遵循极强。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 4,
        costHint: "包月",
      },
      {
        id: "qwen3.5-plus",
        shortLabel: "Qwen 3.5+",
        tag: "通用旗舰",
        desc: "通义最新通用旗舰，中文古风与现代长篇文笔兼顾。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "包月/实惠",
      },
      {
        id: "qwen-max",
        shortLabel: "Qwen Max",
        tag: "标准旗舰",
        desc: "百炼标准端点顶级中文模型，擅长长篇文学与细腻人设。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "中档",
      },
      {
        id: "qwen-plus",
        shortLabel: "Qwen Plus",
        tag: "高性价比",
        desc: "速度快、上下文长、单价亲民的日常主力。",
        logic: 4,
        speed: 5,
        freedom: 4,
        prose: 4,
        costHint: "实惠",
      },
      {
        id: "deepseek-v3",
        shortLabel: "百炼 DS V3",
        tag: "国内满血",
        desc: "阿里云百炼托管满血 DeepSeek V3，高并发稳定不卡顿。",
        logic: 4,
        speed: 4,
        freedom: 5,
        prose: 5,
        costHint: "实惠",
      },
      {
        id: "kimi-k2.5",
        shortLabel: "百炼 Kimi",
        tag: "长文文笔",
        desc: "百炼 Coding Plan 可选 Kimi K2.5，中文长文连贯度高。",
        logic: 4,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "包月",
      },
    ],
  },
  {
    id: "volc_coding",
    name: "火山方舟 / 豆包 Coding Plan",
    shortName: "火山方舟",
    region: "cn",
    badge: "Coder Plan",
    protocol: "openai",
    baseUrl: "https://ark.cn-beijing.volces.com/api/coding/v3",
    codingPlanUrl: "https://ark.cn-beijing.volces.com/api/coding/v3",
    standardUrl: "https://ark.cn-beijing.volces.com/api/v3",
    billingUrl: "https://console.volcengine.com/ark",
    keyHint: "火山方舟 API Key",
    requiresKey: true,
    defaultModel: "ark-code-latest",
    defaultShortLabel: "Ark Auto",
    desc: "支持火山方舟 Coding Plan（自动路由或指定模型）及标准推理接入点（ep-xxx）。",
    models: [
      {
        id: "ark-code-latest",
        shortLabel: "Ark Auto",
        tag: "Coding 自动",
        desc: "火山 Coding Plan 官方推荐自动路由模型，包月稳跑不操心。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 4,
        costHint: "包月",
      },
      {
        id: "doubao-seed-code",
        shortLabel: "Doubao Code",
        tag: "豆包旗舰",
        desc: "字节豆包 Seed 系列，中文口语与现代互动感极自然。",
        logic: 4,
        speed: 5,
        freedom: 4,
        prose: 5,
        costHint: "包月/超省",
      },
      {
        id: "deepseek-v3-250324",
        shortLabel: "方舟 DS V3",
        tag: "满血直连",
        desc: "火山方舟高速满血 DeepSeek V3，稳定不掉线。",
        logic: 4,
        speed: 5,
        freedom: 5,
        prose: 5,
        costHint: "实惠",
      },
      {
        id: "glm-4.7",
        shortLabel: "方舟 GLM4.7",
        tag: "Coding 可选",
        desc: "火山 Coding Plan 可选 GLM-4.7 节点。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 4,
        costHint: "包月",
      },
    ],
  },
  {
    id: "siliconflow",
    name: "硅基流动 SiliconFlow",
    shortName: "硅基流动",
    region: "cn",
    badge: "国内聚合",
    protocol: "openai",
    baseUrl: "https://api.siliconflow.cn/v1",
    billingUrl: "https://cloud.siliconflow.cn/account/ak",
    keyHint: "sk-...",
    requiresKey: true,
    defaultModel: "deepseek-ai/DeepSeek-V3",
    defaultShortLabel: "硅基 DS V3",
    desc: "国内主流开源模型聚合平台，支持 DeepSeek V3/R1、Qwen3、GLM 等，直连稳定。",
    models: [
      {
        id: "deepseek-ai/DeepSeek-V3",
        shortLabel: "硅基 DS V3",
        tag: "高文笔主力",
        desc: "硅基流动满血 DeepSeek V3，中文角色扮演口碑极佳。",
        logic: 4,
        speed: 5,
        freedom: 5,
        prose: 5,
        costHint: "超实惠",
      },
      {
        id: "deepseek-ai/DeepSeek-R1",
        shortLabel: "硅基 DS R1",
        tag: "深度思考",
        desc: "完整推理思维链，适合复杂悬疑剧情与角色卡深度润色。",
        logic: 5,
        speed: 3,
        freedom: 5,
        prose: 5,
        costHint: "实惠",
      },
      {
        id: "Qwen/Qwen3-235B-A22B",
        shortLabel: "Qwen3 235B",
        tag: "开源旗舰",
        desc: "通义千问 235B MoE 开源旗舰，结构化长文本极其稳健。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "实惠",
      },
      {
        id: "THUDM/GLM-4-32B-0414",
        shortLabel: "GLM4 32B",
        tag: "轻量快速",
        desc: "高速轻量模型，适合快速测试与低成本日常聊天。",
        logic: 3,
        speed: 5,
        freedom: 4,
        prose: 4,
        costHint: "白菜价",
      },
    ],
  },
  {
    id: "kimi",
    name: "Moonshot / Kimi 官方",
    shortName: "Kimi",
    region: "cn",
    badge: "国内直连",
    protocol: "openai",
    baseUrl: "https://api.moonshot.cn/v1",
    billingUrl: "https://platform.moonshot.cn/console/pay",
    keyHint: "sk-...",
    requiresKey: true,
    defaultModel: "kimi-k2-0905-preview",
    defaultShortLabel: "Kimi K2",
    desc: "月之暗面官方 API，超长上下文与中文对话文风自然流畅。",
    models: [
      {
        id: "kimi-k2-0905-preview",
        shortLabel: "Kimi K2",
        tag: "长文旗舰",
        desc: "Kimi K2 系列，中文文学感、情绪张力与长篇记忆出色。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "亲民",
      },
      {
        id: "kimi-k2-turbo-preview",
        shortLabel: "Kimi Turbo",
        tag: "高速版",
        desc: "Kimi K2 极速版，回复迅速流畅。",
        logic: 4,
        speed: 5,
        freedom: 4,
        prose: 5,
        costHint: "亲民",
      },
      {
        id: "moonshot-v1-128k",
        shortLabel: "Kimi 128K",
        tag: "经典超长",
        desc: "经典 128K 超长上下文版本，适合超多世界书大世界卡。",
        logic: 4,
        speed: 4,
        freedom: 4,
        prose: 4,
        costHint: "实惠",
      },
    ],
  },
  {
    id: "minimax",
    name: "MiniMax 开放平台",
    shortName: "MiniMax",
    region: "cn",
    badge: "国内直连",
    protocol: "openai",
    baseUrl: "https://api.minimaxi.com/v1",
    billingUrl: "https://platform.minimaxi.com/user-center/payment/balance",
    keyHint: "MiniMax API Key",
    requiresKey: true,
    defaultModel: "MiniMax-M1",
    defaultShortLabel: "MiniMax M1",
    desc: "国内角色扮演老牌强厂，拟人语气自然、情绪饱满，支持百万级上下文。",
    models: [
      {
        id: "MiniMax-M1",
        shortLabel: "MiniMax M1",
        tag: "旗舰推理",
        desc: "MiniMax M1 超长上下文主力，剧情连贯与情绪演出优秀。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "实惠",
      },
      {
        id: "MiniMax-Text-01",
        shortLabel: "MM Text-01",
        tag: "百万上下文",
        desc: "400 万超长上下文窗口，再长的小说历史也不丢记忆。",
        logic: 4,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "实惠",
      },
    ],
  },
  {
    id: "custom_openai_relay",
    name: "自定义 OpenAI 兼容中转站",
    shortName: "自定义中转",
    region: "global",
    badge: "OneAPI / 兼容",
    protocol: "openai",
    baseUrl: "https://api.openai.com/v1",
    billingUrl: "",
    keyHint: "sk-...（任意 OneAPI / NewAPI / 第三方中转站 Key）",
    requiresKey: true,
    defaultModel: "gpt-6.2-astra",
    defaultShortLabel: "自定义模型",
    desc: "适配任意第三方 OpenAI 兼容中转站（OneAPI / NewAPI / 公益站），填入 Base URL 与 Key 后可一键拉取该站全部模型。",
    models: [
      {
        id: "gpt-6.2-astra",
        shortLabel: "GPT-6.2 Astra",
        tag: "通用示例",
        desc: "填入中转站地址后，建议点击下方「保存并验证连接」或「拉取模型」自动列出该站实际支持的全部模型。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "按站计费",
      },
      {
        id: "claude-sonnet-5.5",
        shortLabel: "Sonnet 5.5",
        tag: "中转常见",
        desc: "中转站常见 Claude 模型 ID（实际 ID 以拉取结果为准）。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "按站计费",
      },
      {
        id: "gemini-4-neon",
        shortLabel: "Gemini 4 Neon",
        tag: "中转常见",
        desc: "中转站常见 Gemini 模型 ID（实际 ID 以拉取结果为准）。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "按站计费",
      },
    ],
  },
  {
    id: "ollama_local",
    name: "本地开源模型（Ollama / LM Studio）",
    shortName: "本地开源",
    region: "local",
    badge: "零费用离线",
    protocol: "openai",
    baseUrl: "http://127.0.0.1:11434/v1",
    billingUrl: "https://ollama.com/download",
    keyHint: "本地模型无需填写 Key（留空即可）",
    requiresKey: false,
    defaultModel: "qwen3:8b",
    defaultShortLabel: "Qwen3 8B",
    desc: "直连本机或局域网电脑运行的 Ollama / LM Studio / llama.cpp 开源模型，零 API 费用、完全私密离线。",
    models: LOCAL_OPEN_SOURCE_MODELS.map((m) => ({
      id: m.id,
      shortLabel: m.name.split("（")[0],
      tag: m.sizeHint,
      desc: `${m.desc}（需求：${m.vramHint}）`,
      logic: m.id.includes("12b") || m.id.includes("r1") ? 4 : 3,
      speed: m.id.includes("4b") ? 5 : 4,
      freedom: 5,
      prose: 4,
      costHint: "免费本地",
    })),
  },
];

export function isLocalEndpoint(baseUrl?: string): boolean {
  if (!baseUrl) return false;
  return /^https?:\/\/(?:127\.0\.0\.1|localhost|0\.0\.0\.0|192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/i.test(
    baseUrl.trim()
  );
}

/** 该模型在 Google 官方与 OpenRouter 目录中是否提供 Flex 档位（gemini-2.5 起的 Gemini 家族） */
export function isGeminiFlexCapableModel(modelId?: string | null): boolean {
  if (!modelId) return false;
  return /gemini-(2\.5|3|4)(?:[.\-]|$)/i.test(modelId.trim());
}

/** 当前节点+模型是否允许展示 Flex 勾选项（原生 Gemini 或 OpenRouter 的 google/* 模型） */
export function presetSupportsGeminiFlex(preset?: ApiPreset | null): boolean {
  if (!preset || !isGeminiFlexCapableModel(preset.model)) return false;
  if (preset.protocol === "gemini" || preset.protocol === "openai") return true;
  return preset.protocol === "openrouter" && /^google\//i.test(preset.model.trim());
}

export function presetNeedsApiKey(preset?: ApiPreset | null): boolean {
  if (!preset) return true;
  if (preset.providerId === "ollama_local" || isLocalEndpoint(preset.baseUrl)) return false;
  return true;
}

export function detectProviderTemplate(preset?: ApiPreset | null): ProviderTemplate | null {
  if (!preset) return null;
  if (preset.providerId) {
    const exact = PROVIDER_TEMPLATES.find((t) => t.id === preset.providerId);
    if (exact) return exact;
  }
  const url = (preset.baseUrl || "").toLowerCase();
  if (preset.protocol === "openrouter" || url.includes("openrouter.ai")) {
    return PROVIDER_TEMPLATES.find((t) => t.id === "openrouter") || null;
  }
  if (preset.protocol === "anthropic" || url.includes("api.anthropic.com")) {
    return PROVIDER_TEMPLATES.find((t) => t.id === "anthropic_official") || null;
  }
  if (preset.protocol === "gemini" || url.includes("generativelanguage.googleapis.com")) {
    return PROVIDER_TEMPLATES.find((t) => t.id === "google_gemini") || null;
  }
  if (url.includes("api.openai.com")) {
    return PROVIDER_TEMPLATES.find((t) => t.id === "openai_official") || null;
  }
  if (url.includes("api.x.ai")) {
    return PROVIDER_TEMPLATES.find((t) => t.id === "xai_grok") || null;
  }
  if (url.includes("api.deepseek.com")) {
    return PROVIDER_TEMPLATES.find((t) => t.id === "deepseek") || null;
  }
  if (url.includes("bigmodel.cn")) {
    return PROVIDER_TEMPLATES.find((t) => t.id === "zhipu_coding") || null;
  }
  if (url.includes("dashscope.aliyuncs.com")) {
    return PROVIDER_TEMPLATES.find((t) => t.id === "aliyun_coding") || null;
  }
  if (url.includes("volces.com")) {
    return PROVIDER_TEMPLATES.find((t) => t.id === "volc_coding") || null;
  }
  if (url.includes("siliconflow.cn")) {
    return PROVIDER_TEMPLATES.find((t) => t.id === "siliconflow") || null;
  }
  if (url.includes("moonshot.cn")) {
    return PROVIDER_TEMPLATES.find((t) => t.id === "kimi") || null;
  }
  if (url.includes("minimaxi.com") || url.includes("minimax.chat")) {
    return PROVIDER_TEMPLATES.find((t) => t.id === "minimax") || null;
  }
  if (isLocalEndpoint(url)) {
    return PROVIDER_TEMPLATES.find((t) => t.id === "ollama_local") || null;
  }
  return null;
}

/** Infers a concise Chinese tag & description for live-fetched models from major vendors (GPT / Claude / Gemini / Grok / Chinese models). */
export function describeKnownModel(modelId: string): { tag: string; desc: string } | null {
  const id = modelId.toLowerCase();
  if (/gpt-6\.3/.test(id)) return { tag: "GPT-6.3 最新旗舰", desc: "OpenAI GPT-6.3 系列最新旗舰，超强指令遵循、长篇架构与复杂推理表现。" };
  if (/gpt-6\.2.*astra-pro/.test(id)) return { tag: "GPT-6.2 顶配", desc: "OpenAI GPT-6.2 Astra Pro 顶配版，适合超复杂大世界设定与深度润色。" };
  if (/gpt-6\.2.*astra/.test(id)) return { tag: "GPT-6.2 旗舰", desc: "OpenAI GPT-6.2 Astra 主力旗舰，长篇上下文连贯度与结构化输出稳定。" };
  if (/gpt-6\.2.*sol-pro/.test(id)) return { tag: "GPT-6.2 推理均衡", desc: "OpenAI GPT-6.2 Sol Pro，兼顾深度推理与流畅文风。" };
  if (/gpt-6\.2.*sol/.test(id)) return { tag: "GPT-6.2 高速均衡", desc: "OpenAI GPT-6.2 Sol，响应快、文风自然，适合日常长聊与角色卡润色。" };
  if (/gpt-6\.1/.test(id)) return { tag: "GPT-6.1 经济长文", desc: "OpenAI GPT-6.1 系列，成本更低、稳健适合长篇连载与日常互动。" };
  if (/gpt-6/.test(id)) return { tag: "GPT-6 系列", desc: "OpenAI GPT-6 家族模型，综合逻辑与格式遵循表现稳定。" };
  if (/gpt-5/.test(id)) return { tag: "GPT-5 经典", desc: "OpenAI GPT-5 系列，成熟稳定的通用长文模型。" };
  if (/claude-opus-5\.6/.test(id)) return { tag: "Claude 最新旗舰", desc: "Anthropic Claude Opus 5.6，逻辑、伏笔掌控与长篇文笔均为顶级。" };
  if (/claude-sonnet-5\.6/.test(id)) return { tag: "Claude 最新主力", desc: "Anthropic Claude Sonnet 5.6，速度快、文笔稳、日常长聊主力。" };
  if (/claude-fable/.test(id)) return { tag: "Claude 叙事专精", desc: "Anthropic Claude Fable 叙事专精系列，文学张力与人物细节突出。" };
  if (/claude-opus/.test(id)) return { tag: "Claude Opus 旗舰", desc: "Anthropic Claude Opus 系列，擅长大世界多线剧情与长篇细腻描写。" };
  if (/claude-sonnet/.test(id)) return { tag: "Claude Sonnet 主力", desc: "Anthropic Claude Sonnet 系列，兼顾速度、文笔与性价比。" };
  if (/claude-haiku/.test(id)) return { tag: "Claude Haiku 轻量", desc: "Anthropic Claude Haiku 系列，极低延迟与成本，适合摘要与快聊。" };
  if (/gemini-4.*neon/.test(id)) return { tag: "Gemini 4 全能旗舰", desc: "Google Gemini 4 Neon，超大上下文记忆稳健，适合多角色群像。" };
  if (/gemini-4.*carbon/.test(id)) return { tag: "Gemini 4 深度旗舰", desc: "Google Gemini 4 Carbon，强推理与世界观架构梳理。" };
  if (/gemini-4.*argon/.test(id)) return { tag: "Gemini 4 均衡旗舰", desc: "Google Gemini 4 Argon，均衡长文叙事与逻辑能力。" };
  if (/gemini-4.*hydrogen/.test(id)) return { tag: "Gemini 4 高性价比", desc: "Google Gemini 4 Hydrogen，速度极快、长文成本亲民。" };
  if (/gemini-4|gemini-3|gemini-2\.5/.test(id)) return { tag: "Google Gemini", desc: "Google Gemini 系列，长上下文容量大，适合群像与长篇记忆。" };
  if (/grok-4/.test(id)) return { tag: "xAI 低审查旗舰", desc: "xAI Grok 4 系列，极少拒答、文风鲜活直白，角色个性鲜明。" };
  if (/deepseek-v4.*pro/.test(id)) return { tag: "国模·DS 高文笔", desc: "DeepSeek V4 Pro，中文文笔极佳、审查宽松，适合长篇中文润色。" };
  if (/deepseek-v4.*flash/.test(id)) return { tag: "国模·DS 极速", desc: "DeepSeek V4 Flash 系列，超低单价、响应极快，日常畅聊利器。" };
  if (/deepseek/.test(id)) return { tag: "国模·DeepSeek", desc: "DeepSeek 系列，中文表达优秀、性价比高。" };
  if (/qwen4.*max|qwen3.*max/.test(id)) return { tag: "国模·通义旗舰", desc: "阿里通义千问旗舰版，中文理解细腻、JSON 与长文结构稳定。" };
  if (/qwen/.test(id)) return { tag: "国模·通义千问", desc: "阿里通义千问系列，中文自然、性价比出色。" };
  if (/glm-5|glm-4/.test(id)) return { tag: "国模·智谱 GLM", desc: "智谱 GLM 系列，中文长文连贯度高、指令遵循稳。" };
  if (/kimi-k3/.test(id)) return { tag: "国模·Kimi 长文", desc: "月之暗面 Kimi K3 系列，超长上下文记忆与叙事细节优秀。" };
  if (/minimax-m/.test(id)) return { tag: "国模·MiniMax", desc: "MiniMax 系列，角色对话自然、情绪张力饱满。" };
  return null;
}

/**
 * Returns the adaptive model list for any given ApiPreset:
 * 1) The detected provider's curated models (with star ratings & tags)
 * 2) Plus any live-fetched `preset.cachedModels` from GET /models (deduplicated)
 * 3) Plus the preset's currently configured model if custom
 */
export function getAdaptiveModelsForPreset(preset?: ApiPreset | null): ProviderModelItem[] {
  const tpl = detectProviderTemplate(preset);
  const result: ProviderModelItem[] = [];
  const seen = new Set<string>();

  if (tpl) {
    for (const m of tpl.models) {
      seen.add(m.id.toLowerCase());
      result.push(m);
    }
  }

  for (const mid of preset?.cachedModels || []) {
    const clean = String(mid || "").trim();
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    const tail = clean.split("/").pop() || clean;
    const known = describeKnownModel(clean);
    result.push({
      id: clean,
      shortLabel: tail.length > 18 ? `${tail.slice(0, 17)}…` : tail,
      tag: known?.tag ?? "接口实时拉取",
      desc: known?.desc ?? `由当前 API 节点 /models 接口实时返回的可用模型：${clean}`,
      logic: 4,
      speed: 4,
      freedom: 4,
      prose: 4,
      costHint: "按节点计费",
    });
  }

  if (preset?.model && !seen.has(preset.model.toLowerCase())) {
    const tail = preset.model.split("/").pop() || preset.model;
    const known = describeKnownModel(preset.model);
    result.unshift({
      id: preset.model,
      shortLabel: preset.shortLabel || (tail.length > 18 ? `${tail.slice(0, 17)}…` : tail),
      tag: known?.tag ?? "当前已配置",
      desc: known?.desc ?? `当前节点自定义填写的模型 ID：${preset.model}`,
      logic: 4,
      speed: 4,
      freedom: 4,
      prose: 4,
      costHint: "按节点计费",
    });
  }

  return result;
}
