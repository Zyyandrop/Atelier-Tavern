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
    desc: "2025-2026 中文理解与 JSON 格式拆解最稳的轻量开源模型，FB→TA 迁移与自设生成表现极佳。",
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
    defaultModel: "gpt-4.1",
    defaultShortLabel: "GPT-4.1",
    desc: "直连 OpenAI 官方接口，自动适配 GPT-5 / o3 / o4 的 max_completion_tokens 与 GPT-4.1 / 4o 长篇叙事。",
    models: [
      {
        id: "gpt-5.2",
        shortLabel: "GPT-5.2",
        tag: "最新旗舰",
        desc: "OpenAI 最新旗舰模型，长篇上下文逻辑与指令遵循极强（自动适配 max_completion_tokens）。",
        logic: 5,
        speed: 4,
        freedom: 3,
        prose: 5,
        costHint: "中高",
      },
      {
        id: "gpt-5",
        shortLabel: "GPT-5",
        tag: "综合主力",
        desc: "GPT-5 均衡旗舰，长线剧情与世界书细节追踪稳定。",
        logic: 5,
        speed: 4,
        freedom: 3,
        prose: 4,
        costHint: "中档",
      },
      {
        id: "gpt-4.1",
        shortLabel: "GPT-4.1",
        tag: "长篇推荐",
        desc: "100 万超长上下文，指令遵循细腻且文笔稳定，非常适合长篇角色扮演与复杂世界书。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "中档",
      },
      {
        id: "gpt-4o",
        shortLabel: "GPT-4o",
        tag: "经典流畅",
        desc: "经典高口碑对话模型，响应快、文风自然流畅。",
        logic: 4,
        speed: 5,
        freedom: 3,
        prose: 4,
        costHint: "中档",
      },
      {
        id: "o4-mini",
        shortLabel: "o4-mini",
        tag: "快速推理",
        desc: "OpenAI 轻量推理模型，适合复杂悬疑推理与角色卡结构拆解。",
        logic: 5,
        speed: 4,
        freedom: 3,
        prose: 3,
        costHint: "实惠",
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
    keyHint: "AIzaSy...（Google AI Studio 免费/付费 Key）",
    requiresKey: true,
    defaultModel: "gemini-2.5-pro",
    defaultShortLabel: "Gemini 2.5 Pro",
    desc: "原生 Gemini 协议直连 AI Studio，自动开启全项 BLOCK_NONE 安全阈值防误杀，支持百万上下文与原生思维链。",
    models: [
      {
        id: "gemini-2.5-pro",
        shortLabel: "Gemini 2.5 Pro",
        tag: "百万长篇旗舰",
        desc: "100 万超长上下文 + 原生深度思考，长篇大世界与多线剧情记忆力极强。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "免费额度/实惠",
      },
      {
        id: "gemini-2.5-flash",
        shortLabel: "Gemini 2.5 Flash",
        tag: "高速主力",
        desc: "极速响应、性价比极高，日常长聊与群聊顺滑不卡顿。",
        logic: 4,
        speed: 5,
        freedom: 4,
        prose: 4,
        costHint: "免费额度/白菜价",
      },
      {
        id: "gemini-2.5-flash-lite",
        shortLabel: "Gemini 2.5 Lite",
        tag: "极省轻量",
        desc: "超低单价极速模型，适合高速对话、翻译与记忆后台归档。",
        logic: 3,
        speed: 5,
        freedom: 4,
        prose: 4,
        costHint: "白菜价",
      },
      {
        id: "gemini-3-pro-preview",
        shortLabel: "Gemini 3 Pro",
        tag: "前沿预览",
        desc: "Google 新一代 Gemini 3 Pro 预览版（可点下方「拉取模型」查看账号最新可用模型）。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "中档",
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
    defaultModel: "grok-4",
    defaultShortLabel: "Grok 4",
    desc: "xAI 官方接口，审查极宽松、角色张力与成年人剧情放得开，完全兼容 OpenAI 协议。",
    models: [
      {
        id: "grok-4",
        shortLabel: "Grok 4",
        tag: "旗舰低审查",
        desc: "xAI 最新主力旗舰，推理强、尺度极宽松，适合高张力成年人向长篇剧情。",
        logic: 5,
        speed: 4,
        freedom: 5,
        prose: 5,
        costHint: "中档",
      },
      {
        id: "grok-3",
        shortLabel: "Grok 3",
        tag: "均衡主力",
        desc: "文风鲜活直白、角色感强且极少拒答。",
        logic: 4,
        speed: 4,
        freedom: 5,
        prose: 4,
        costHint: "中档",
      },
      {
        id: "grok-3-mini",
        shortLabel: "Grok 3 Mini",
        tag: "极速实惠",
        desc: "响应极快、价格亲民的低审查轻量模型。",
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
    defaultModel: "gpt-4.1",
    defaultShortLabel: "自定义模型",
    desc: "适配任意第三方 OpenAI 兼容中转站（OneAPI / NewAPI / 公益站），填入 Base URL 与 Key 后可一键拉取该站全部模型。",
    models: [
      {
        id: "gpt-4.1",
        shortLabel: "GPT-4.1",
        tag: "通用示例",
        desc: "填入中转站地址后，建议点击下方「刷新并拉取模型」自动列出该中转站实际支持的全部模型。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "按站计费",
      },
      {
        id: "claude-sonnet-4-5",
        shortLabel: "Sonnet 4.5",
        tag: "中转常见",
        desc: "中转站常见 Claude 模型 ID（实际 ID 以拉取结果为准）。",
        logic: 5,
        speed: 4,
        freedom: 4,
        prose: 5,
        costHint: "按站计费",
      },
      {
        id: "gemini-2.5-pro",
        shortLabel: "Gemini 2.5 Pro",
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
      shortLabel: m.id.replace(":", " ").toUpperCase(),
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
    result.push({
      id: clean,
      shortLabel: tail.length > 18 ? `${tail.slice(0, 17)}…` : tail,
      tag: "接口实时拉取",
      desc: `由当前 API 节点 /models 接口实时返回的可用模型：${clean}`,
      logic: 4,
      speed: 4,
      freedom: 4,
      prose: 4,
      costHint: "按节点计费",
    });
  }

  if (preset?.model && !seen.has(preset.model.toLowerCase())) {
    const tail = preset.model.split("/").pop() || preset.model;
    result.unshift({
      id: preset.model,
      shortLabel: preset.shortLabel || (tail.length > 18 ? `${tail.slice(0, 17)}…` : tail),
      tag: "当前已配置",
      desc: `当前节点自定义填写的模型 ID：${preset.model}`,
      logic: 4,
      speed: 4,
      freedom: 4,
      prose: 4,
      costHint: "按节点计费",
    });
  }

  return result;
}
