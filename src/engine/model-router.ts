import type {
  ApiPreset,
  ContentRating,
  IntimacyPacing,
  SmartRoutingBudget,
} from "../types/models";

/** 智能分流纯逻辑模块：只做场景判定与预算池内选模，不发起任何网络请求。 */

export type RouteScene = "daily" | "highlight" | "adult";

export interface RouteInput {
  userText: string;
  recentAssistantText?: string;
  contentRating?: ContentRating;
  intimacyPacing?: IntimacyPacing;
}

export interface RouteDecision {
  scene: RouteScene;
  modelId: string | null;
  reasonZh: string;
  source: "off" | "local_rules" | "small_model" | "budget_pick";
}

/** 三档预算可选模型池（OpenRouter 节点下全池可用，非直连节点再与已缓存模型求交）。 */
export const BUDGET_MODEL_POOLS: Record<SmartRoutingBudget, string[]> = {
  low: [
    "deepseek/deepseek-v4.1-flash-1017",
    "google/gemini-4-hydrogen",
    "deepseek/deepseek-v4-pro-0813",
  ],
  mid: [
    "google/gemini-4-hydrogen",
    "google/gemini-4-neon",
    "deepseek/deepseek-v4-pro-0813",
    "anthropic/claude-sonnet-5.5",
    "x-ai/grok-4.6",
  ],
  high: [
    "anthropic/claude-sonnet-5.5",
    "google/gemini-4-neon",
    "anthropic/claude-fable-5.2",
    "anthropic/claude-opus-5.5",
    "x-ai/grok-4.7",
  ],
};

const ADULT_DIRECT_SIGNALS: string[] = [
  "性交",
  "做爱",
  "插入",
  "口交",
  "高潮",
  "射精",
  "肛交",
  "潮吹",
  "进入她",
  "进入他",
];

const HIGHLIGHT_SIGNALS: string[] = [
  "表白",
  "告白",
  "崩溃",
  "诀别",
  "生死",
  "打斗",
  "战斗",
  "爆炸",
  "逃亡",
  "追逐",
  "真相",
  "揭秘",
  "转折",
  "哭了",
  "嘶吼",
  "告别",
];

/** 日常优先速度与便宜；高光优先文笔；成人优先宽松（后者只列头部优先项，其余按允许列表顺序兜底）。 */
const DAILY_PRIORITY: string[] = [
  "deepseek/deepseek-v4.1-flash-1017",
  "google/gemini-4-hydrogen",
  "deepseek/deepseek-v4-pro-0813",
  "google/gemini-4-neon",
  "anthropic/claude-sonnet-5.5",
  "x-ai/grok-4.6",
  "x-ai/grok-4.7",
  "anthropic/claude-fable-5.2",
  "anthropic/claude-opus-5.5",
];

const HIGHLIGHT_PRIORITY: string[] = [
  "anthropic/claude-fable-5.2",
  "anthropic/claude-opus-5.5",
  "anthropic/claude-sonnet-5.5",
  "google/gemini-4-neon",
  "deepseek/deepseek-v4-pro-0813",
  "google/gemini-4-hydrogen",
  "x-ai/grok-4.7",
  "x-ai/grok-4.6",
  "deepseek/deepseek-v4.1-flash-1017",
];

const ADULT_PRIORITY: string[] = [
  "x-ai/grok-4.7",
  "x-ai/grok-4.6",
  "deepseek/deepseek-v4-pro-0813",
  "anthropic/claude-sonnet-5.5",
  "anthropic/claude-fable-5.2",
];

const SCENE_LABEL_ZH: Record<RouteScene, string> = {
  daily: "日常",
  highlight: "高光",
  adult: "成人亲密",
};

/** 纯本地规则判定：成人须分级放行且正文有直写信号，高光命中任一信号词即可，其余为日常。 */
export function classifyByRules(input: RouteInput): {
  scene: RouteScene;
  confidence: number;
  reasonZh: string;
  signals: string[];
} {
  const combinedText = [input.userText || "", input.recentAssistantText || ""].join("\n");
  const adultSignals = ADULT_DIRECT_SIGNALS.filter((word) => combinedText.includes(word));
  const highlightSignals = HIGHLIGHT_SIGNALS.filter((word) => combinedText.includes(word));
  const allowsAdult = input.contentRating === "18+" || input.contentRating === "18+_intense";

  if (allowsAdult && adultSignals.length > 0) {
    return {
      scene: "adult",
      confidence: Math.min(0.97, 0.88 + (adultSignals.length - 1) * 0.03),
      reasonZh: `命中亲密直写信号（${adultSignals.join("、")}），按成人亲密场景处理`,
      signals: adultSignals,
    };
  }

  if (highlightSignals.length > 0) {
    return {
      scene: "highlight",
      confidence: Math.min(0.95, 0.8 + (highlightSignals.length - 1) * 0.04),
      reasonZh: `命中高光信号（${highlightSignals.join("、")}），按高光场景处理`,
      signals: highlightSignals,
    };
  }

  if (adultSignals.length > 0) {
    return {
      scene: "daily",
      confidence: 0.62,
      reasonZh: `命中亲密相关词（${adultSignals.join("、")}），但当前分级未放行成人场景，按日常场景处理`,
      signals: [],
    };
  }

  return {
    scene: "daily",
    confidence: 0.75,
    reasonZh: "未命中亲密直写或高光信号，按日常场景处理",
    signals: [],
  };
}

/** 成人场景是否可用该模型：id 含 gpt 系的一律不可用，其余可用（大小写不敏感）。 */
export function isAdultFriendlyModel(modelId: string): boolean {
  return !(modelId || "").toLowerCase().includes("gpt");
}

/** 预算池过滤：OpenRouter 全池可用；其他协议与「已缓存模型 ∪ 当前模型」求交，空交集则只保留当前模型。 */
export function allowedRouteModels(preset: ApiPreset, budget: SmartRoutingBudget): string[] {
  const pool = BUDGET_MODEL_POOLS[budget] || [];
  if (preset.protocol === "openrouter") return [...pool];

  const available = new Set<string>([...(preset.cachedModels || []), preset.model]);
  const intersection = pool.filter((modelId) => available.has(modelId));
  return intersection.length > 0 ? intersection : [preset.model];
}

/** 按场景优先级在允许列表里挑第一个模型；成人场景必须宽松，无候选返回 null。 */
export function pickModelByScene(
  scene: RouteScene,
  budget: SmartRoutingBudget,
  preset: ApiPreset,
): string | null {
  const allowed = allowedRouteModels(preset, budget);
  const allowedSet = new Set(allowed);
  const priority =
    scene === "daily"
      ? DAILY_PRIORITY
      : scene === "highlight"
        ? HIGHLIGHT_PRIORITY
        : ADULT_PRIORITY;

  for (const modelId of priority) {
    if (!allowedSet.has(modelId)) continue;
    if (scene === "adult" && !isAdultFriendlyModel(modelId)) continue;
    return modelId;
  }

  if (scene === "adult") {
    // 优先表之外的允许模型按池顺序兜底，但仍必须是宽松模型。
    return allowed.find((modelId) => isAdultFriendlyModel(modelId)) ?? null;
  }

  // 允许列表里只有优先级表之外的自定义模型时（如直连节点当前模型），兜底用它本身。
  return allowed[0] ?? null;
}

function isRouteScene(value: unknown): value is RouteScene {
  return value === "daily" || value === "highlight" || value === "adult";
}

function toJudgeResult(value: unknown): {
  scene: RouteScene;
  modelId: string | null;
  reasonZh: string;
} | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (!isRouteScene(record.scene)) return null;

  let modelId: string | null = null;
  if (typeof record.modelId === "string" && record.modelId.trim()) {
    const trimmed = record.modelId.trim();
    modelId = trimmed.toLowerCase() === "null" || trimmed.toLowerCase() === "none" ? null : trimmed;
  }

  return {
    scene: record.scene,
    modelId,
    reasonZh: typeof record.reasonZh === "string" ? record.reasonZh.trim() : "",
  };
}

/** 扫描文本中的平衡花括号对象片段，供杂质文本里抠 JSON 用。 */
function findBalancedJsonObjects(text: string): string[] {
  const objects: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === "}") {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start >= 0) {
          objects.push(text.slice(start, i + 1));
          start = -1;
        }
      }
    }
  }
  return objects;
}

/** 从小模型回文（含代码块或杂质）里抽判定 JSON；无合法 scene 时返回 null，永不抛错。 */
export function parseJudgeOutput(text: string): {
  scene: RouteScene | null;
  modelId: string | null;
  reasonZh: string;
} | null {
  if (!text || typeof text !== "string") return null;

  const candidates: string[] = [];
  const trimmed = text.trim();
  if (trimmed) candidates.push(trimmed);

  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(text.slice(firstBrace, lastBrace + 1));
  }
  candidates.push(...findBalancedJsonObjects(text));

  for (const candidate of candidates) {
    try {
      const parsed = toJudgeResult(JSON.parse(candidate));
      if (parsed) return parsed;
    } catch {
      // 继续试下一个候选片段
    }
  }
  return null;
}

/** 拼给便宜小模型的判定提示词：只回 JSON，并把成人硬规则写死。 */
export function buildJudgePrompt(
  input: RouteInput & { budget: SmartRoutingBudget; allowedModels: string[] },
): string {
  const userText = (input.userText || "").slice(0, 600);
  const recentAssistantText = (input.recentAssistantText || "").slice(0, 300);
  const budgetLabel =
    input.budget === "low" ? "low（低价带）" : input.budget === "mid" ? "mid（中价带）" : "high（高价带）";
  const allowedList =
    input.allowedModels && input.allowedModels.length > 0
      ? input.allowedModels.map((modelId) => `- ${modelId}`).join("\n")
      : "（无）";

  return `你是智能分流判定器，只判断本轮回复该用哪种场景、哪个模型，不要续写剧情。
场景定义：
- daily（日常）：普通对话与日常推进。
- highlight（高光）：表白、告白、崩溃、诀别、生死、打斗、战斗、爆炸、逃亡、追逐、真相、揭秘、转折等情绪或剧情强度明显抬升的回合。
- adult（成人亲密）：仅当内容分级为 18+ 或 18+_intense，且正文正在直写成人亲密时才选。
硬规则：
1. 只输出一个 JSON 对象，不要解释，不要加代码块或多余文字。
2. modelId 只能填下方允许列表里的 id，或填 null；不得编造列表外的模型。
3. 非 18+ / 18+_intense 不得选 adult；gpt 系模型（id 含 gpt，如 gpt-6、gpt-4o、openai/gpt）不得选为 adult 场景的 modelId。
4. reasonZh 用一句中文说明理由。
输出格式：{"scene":"daily|highlight|adult","modelId":"允许列表里的id或null","reasonZh":"一句话理由"}

预算档：${budgetLabel}
允许模型列表：
${allowedList}

内容分级：${input.contentRating || "未指定（按非成人处理）"}
亲密节奏：${input.intimacyPacing || "未指定"}

用户原话（截断至600字）：
${userText}

AI上一段回复（截断至300字）：
${recentAssistantText || "（无）"}`;
}

function stripTrailingSentenceEnd(text: string): string {
  return text.trim().replace(/。+$/, "");
}

/** 综合小模型判定与本地兜底选出本轮模型；小模型不可用时自动退回价格带，再退回本地规则。 */
export function resolveRouteDecision(args: {
  preset: ApiPreset;
  budget: SmartRoutingBudget;
  input: RouteInput;
  judgeText?: string | null;
}): { preset: ApiPreset; decision: RouteDecision } {
  const { preset, budget, input } = args;
  const allowed = allowedRouteModels(preset, budget);
  const parsed = args.judgeText ? parseJudgeOutput(args.judgeText) : null;

  let scene: RouteScene;
  let source: RouteDecision["source"];
  let pickedModelId: string | null;
  let detailZh = "";

  if (
    parsed &&
    parsed.scene &&
    parsed.modelId &&
    allowed.includes(parsed.modelId) &&
    (parsed.scene !== "adult" || isAdultFriendlyModel(parsed.modelId))
  ) {
    scene = parsed.scene;
    source = "small_model";
    pickedModelId = parsed.modelId;
    detailZh = stripTrailingSentenceEnd(parsed.reasonZh || "");
  } else if (parsed && parsed.scene) {
    scene = parsed.scene;
    source = "budget_pick";
    pickedModelId = pickModelByScene(scene, budget, preset);
    detailZh = stripTrailingSentenceEnd(parsed.reasonZh || "");
  } else {
    const ruled = classifyByRules(input);
    scene = ruled.scene;
    source = "local_rules";
    pickedModelId = pickModelByScene(scene, budget, preset);
    detailZh = stripTrailingSentenceEnd(ruled.reasonZh);
  }

  const sceneLabel = SCENE_LABEL_ZH[scene];
  const sourceLabel =
    source === "small_model" ? "小模型判定" : source === "budget_pick" ? "价格带兜底" : "本地规则";
  const isNoCandidate = pickedModelId === null;
  const finalModelId = pickedModelId ?? preset.model;

  let reasonZh: string;
  if (isNoCandidate) {
    reasonZh = `${sceneLabel}场景（${sourceLabel}）：本节点无宽松候选，保持当前模型${detailZh ? `（${detailZh}）` : ""}。`;
  } else if (source === "budget_pick") {
    reasonZh = `${sceneLabel}场景（${sourceLabel}）：${detailZh ? `${detailZh}，` : ""}按预算档选用 ${finalModelId}。`;
  } else {
    reasonZh = `${sceneLabel}场景（${sourceLabel}）：${detailZh ? `${detailZh}，` : ""}选用 ${finalModelId}。`;
  }

  if (isNoCandidate || finalModelId === preset.model) {
    return {
      preset,
      decision: { scene, modelId: preset.model, reasonZh, source },
    };
  }

  return {
    preset: { ...preset, model: finalModelId },
    decision: { scene, modelId: finalModelId, reasonZh, source },
  };
}
