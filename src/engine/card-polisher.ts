import type {
  ApiPreset,
  CharacterCard,
  ContentRating,
  ModelPriceEntry,
  SmallModelHelperConfig,
  TokenUsage,
} from "../types/models";
import { mergeTokenUsages } from "./billing";
import { buildContentRatingDirective } from "./content-rating";
import {
  buildMasterFreeModeSkeleton,
  buildMasterLorebookSeeds,
  buildMasterResponseFormatSkeleton,
  FURRYBAR_MASTER_BLUEPRINT_PROMPT,
  type SuggestedLorebookSeed,
} from "./furrybar-blueprint";
import { resolveToolUsageWithReconcile, streamChatCompletion } from "./llm-client";
import { resolveArchiveApiPreset } from "./memory-engine";
import { presetNeedsApiKey } from "./provider-catalog";

export type CardPolishMode = "master_blueprint" | "light_polish" | "quick_translate";

export interface CardPolishOptions {
  mode: CardPolishMode;
  polishChineseLore: boolean;
  injectFurryBarHiddenState: boolean;
  injectDirectorComment: boolean;
  injectChoicesAndFreeMode: boolean;
  polishFirstMes: boolean;
  generateInteractiveOpening: boolean;
  generateLorebookSeeds: boolean;
  customInstruction: string;
  extraReferenceExample: string;
}

export interface CardPolishResult {
  species?: string;
  tagline?: string;
  description?: string;
  personality?: string;
  scenario?: string;
  firstMes?: string;
  responseFormat?: string;
  freeModeRules?: string;
  postHistoryInstructions?: string;
  suggestedLorebooks?: SuggestedLorebookSeed[];
  repairedAutomatically?: boolean;
  summaryNote: string;
  usage?: TokenUsage;
  passes?: number;
}

export const DEFAULT_CARD_POLISH_OPTIONS: CardPolishOptions = {
  mode: "master_blueprint",
  polishChineseLore: true,
  injectFurryBarHiddenState: true,
  injectDirectorComment: true,
  injectChoicesAndFreeMode: true,
  polishFirstMes: true,
  generateInteractiveOpening: true,
  generateLorebookSeeds: true,
  customInstruction: "",
  extraReferenceExample: "",
};

/** Escapes raw literal newlines/tabs/CRs inside JSON string literals and strips invalid control chars. */
function repairJsonControlChars(input: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const code = ch.charCodeAt(0);
    if (escaped) {
      out += ch;
      escaped = false;
      continue;
    }
    if (inString) {
      if (ch === "\\") {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === "\n") {
        out += "\\n";
      } else if (ch === "\r") {
        out += "\\r";
      } else if (ch === "\t") {
        out += "\\t";
      } else if (code < 0x20) {
        // Strip remaining raw control characters inside strings
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') inString = true;
      if (code >= 0x20 || ch === "\n" || ch === "\r" || ch === "\t") {
        out += ch;
      }
    }
  }
  return out;
}

/** Salvages completed (or trailing truncated) top-level string fields from an incomplete/broken JSON reply. */
function extractPartialJsonFields(raw: string): Record<string, unknown> | null {
  const keys = [
    "species",
    "tagline",
    "description",
    "personality",
    "scenario",
    "firstMes",
    "responseFormat",
    "freeModeRules",
    "postHistoryInstructions",
    "summaryNote",
  ];
  const result: Record<string, unknown> = {};
  let found = 0;
  for (const key of keys) {
    const keyRe = new RegExp(`"${key}"\\s*:\\s*"`);
    const m = keyRe.exec(raw);
    if (!m) continue;
    let i = m.index + m[0].length;
    let val = "";
    let escaped = false;
    while (i < raw.length) {
      const ch = raw[i++];
      if (escaped) {
        if (ch === "n") val += "\n";
        else if (ch === "r") val += "\r";
        else if (ch === "t") val += "\t";
        else if (ch === '"') val += '"';
        else if (ch === "\\") val += "\\";
        else if (ch === "/") val += "/";
        else if (ch === "u" && i + 4 <= raw.length) {
          const hex = raw.slice(i, i + 4);
          if (/^[0-9a-fA-F]{4}$/.test(hex)) {
            val += String.fromCharCode(parseInt(hex, 16));
            i += 4;
          } else {
            val += ch;
          }
        } else {
          val += ch;
        }
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        escaped = true;
        continue;
      }
      if (ch === '"') break;
      val += ch;
    }
    const trimmed = val.trim();
    if (trimmed) {
      result[key] = trimmed;
      found++;
    }
  }
  return found > 0 ? result : null;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenceMatch ? fenceMatch[1] : raw)
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start !== -1 && end > start) {
    const slice = candidate.slice(start, end + 1);
    const attempts = [
      slice,
      repairJsonControlChars(slice),
      // Also strip trailing commas before } or ]
      repairJsonControlChars(slice).replace(/,\s*([}\]])/g, "$1"),
    ];
    for (const attempt of attempts) {
      try {
        const parsed = JSON.parse(attempt);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // try next repair pass
      }
    }
  }
  // Fallback: salvage any completed/truncated string fields so 10,000+ chars are never wasted
  return start !== -1 ? extractPartialJsonFields(candidate.slice(start)) : null;
}

function parseLorebookSeeds(raw: unknown): SuggestedLorebookSeed[] {
  if (!Array.isArray(raw)) return [];
  const out: SuggestedLorebookSeed[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const title = typeof obj.title === "string" ? obj.title.trim() : "";
    const content = typeof obj.content === "string" ? obj.content.trim() : "";
    if (!title || !content) continue;
    const keys = Array.isArray(obj.keys)
      ? obj.keys.map((k) => String(k).trim()).filter(Boolean)
      : [title];
    out.push({
      title,
      keys: keys.length ? keys : [title],
      content,
      constant: typeof obj.constant === "boolean" ? obj.constant : true,
    });
  }
  return out;
}

/** Which parts of the four-part protocol a reply format has. */
export function checkResponseFormat(fmt = "") {
  return {
    longEnough: fmt.length >= 300,
    comment: fmt.includes("<!--") && fmt.includes("-->"),
    status: fmt.includes("<small>") || fmt.includes("<hidden_state>"),
    selfCheck: /Body Check|兽形|Shots|分镜|Knowledge Check|知情边界/i.test(fmt),
    choices: /选项\s*1|可选行动|行动选项/.test(fmt),
  };
}

const isMasterResponseFormatComplete = (fmt?: string): boolean =>
  Object.values(checkResponseFormat(fmt)).every(Boolean);

/**
 * Offline 0-token Master FurryBar Blueprint scaffolding:
 * Applies the exact 4-part Master Architecture skeleton directly to a card so the author
 * can start fine-tuning immediately even without spending API tokens.
 */
export function buildOfflineMasterBlueprintScaffold(
  card: CharacterCard,
  options: CardPolishOptions
): CardPolishResult {
  const responseFormat = buildMasterResponseFormatSkeleton(card);
  const freeModeRules = buildMasterFreeModeSkeleton(card);
  const suggestedLorebooks = options.generateLorebookSeeds
    ? buildMasterLorebookSeeds(card)
    : [];
  const postHistoryInstructions =
    "严格按回复格式四段顺序输出：①<!-- -->隐藏推演（含三格分镜、Body Check 兽人自检、知情边界与记忆更新）→ ②<small>视觉进度条状态栏 → ③## [ 剧情演绎 ]（绝不代写{{user}}台词/动作/心理，收尾停在动作钩子上）→ ④## [ 行动选项 ]（含当前情境与六维可选行动）。";
  return {
    responseFormat,
    freeModeRules,
    postHistoryInstructions,
    suggestedLorebooks,
    summaryNote:
      "已离线一键套用「大师级四段式 FurryBar 架构骨架」（含 <!-- --> 导演推演引擎、<small> 进度条状态栏、六维行动选项、自由模式防抢戏规则与 4 条模块化世界书种子），你可以直接微调细节！",
  };
}

const CHEAP_OPENROUTER_TRANSLATION_MODEL = "deepseek/deepseek-v4.1-flash-1214";

/** Picks the cheapest capable small model for translating card text into natural Simplified Chinese. */
export function resolveCheapTranslationPreset(
  apiPreset: ApiPreset,
  smallModelConfig?: SmallModelHelperConfig | null,
  overrideModelId?: string
): ApiPreset {
  if (overrideModelId?.trim()) {
    return {
      ...apiPreset,
      model: overrideModelId.trim(),
      thinkingEffort: "off",
      enablePromptCaching: false,
      maxTokens: Math.max(4096, Math.min(16384, apiPreset.maxTokens || 8192)),
    };
  }
  const helper = resolveArchiveApiPreset(apiPreset, smallModelConfig);
  if (helper.model !== apiPreset.model || helper.baseUrl !== apiPreset.baseUrl) {
    return { ...helper, maxTokens: Math.max(4096, Math.min(16384, helper.maxTokens || 8192)) };
  }
  if (apiPreset.protocol === "openrouter" || /openrouter\.ai/i.test(apiPreset.baseUrl || "")) {
    return {
      ...apiPreset,
      model: CHEAP_OPENROUTER_TRANSLATION_MODEL,
      thinkingEffort: "off",
      enablePromptCaching: false,
      maxTokens: 8192,
    };
  }
  if (apiPreset.protocol === "anthropic") {
    return { ...apiPreset, model: "claude-haiku-5.5", thinkingEffort: "off", enablePromptCaching: false, maxTokens: 8192 };
  }
  if (apiPreset.protocol === "gemini") {
    return { ...apiPreset, model: "gemini-4-hydrogen", thinkingEffort: "off", enablePromptCaching: false, maxTokens: 8192 };
  }
  return { ...apiPreset, thinkingEffort: "off", enablePromptCaching: false, maxTokens: 8192 };
}

/** True when text contains enough English words to be worth translating to Simplified Chinese. */
const needsZhTranslation = (text: string): boolean => {
  const cleaned = text.replace(/\{\{[^}]*\}\}|<[^>]*>/g, " ").trim();
  if (!cleaned) return false;
  const latinLetters = (cleaned.match(/[a-zA-Z]/g) || []).length;
  const zhChars = (cleaned.match(/[\u4e00-\u9fff]/g) || []).length;
  return latinLetters >= 3 && (zhChars === 0 || latinLetters > zhChars * 0.5);
};

/**
 * Cheap & fast field-by-field card translation into natural Simplified Chinese.
 * Translates each English field independently so nothing breaks JSON parsing and every macro/tag stays intact.
 */
export async function translateCardWithSmallModel(params: {
  apiPreset: ApiPreset;
  smallModelConfig?: SmallModelHelperConfig | null;
  overrideModelId?: string;
  overrideGeminiFlex?: boolean;
  card: CharacterCard;
  options: CardPolishOptions;
  priceTable?: ModelPriceEntry[];
  onProgress?: (chars: number) => void;
  onStatus?: (statusText: string) => void;
  signal?: AbortSignal;
}): Promise<CardPolishResult> {
  const {
    apiPreset,
    smallModelConfig,
    overrideModelId,
    overrideGeminiFlex,
    card,
    options,
    priceTable,
    onProgress,
    onStatus,
    signal,
  } = params;

  const basePreset = resolveCheapTranslationPreset(apiPreset, smallModelConfig, overrideModelId);
  if (presetNeedsApiKey(basePreset) && !basePreset.apiKey.trim()) {
    throw new Error("请先在「设置 → 连接」中填入有效的 API Key（本地 Ollama 节点可留空）。");
  }
  const runPreset: ApiPreset = {
    ...basePreset,
    enableGeminiFlex: overrideGeminiFlex ?? apiPreset.enableGeminiFlex,
  };

  type TransField = {
    key: "species" | "tagline" | "description" | "personality" | "scenario" | "firstMes";
    label: string;
    roleHint: string;
    text: string;
    maxTokens: number;
  };

  const candidates: TransField[] = [];
  if (options.polishChineseLore) {
    if (card.species?.trim()) candidates.push({ key: "species", label: "种族", roleHint: "简短的兽人/奇幻种族中文名，只输出译名", text: card.species.trim(), maxTokens: 128 });
    if (card.tagline?.trim()) candidates.push({ key: "tagline", label: "一句话简介", roleHint: "角色卡一句话中文简介，自然有画面感，只输出译文", text: card.tagline.trim(), maxTokens: 256 });
    if (card.description?.trim()) candidates.push({ key: "description", label: "角色设定", roleHint: "完整角色与世界设定，保留原有段落结构与专有名词一致性，只输出译文正文", text: card.description.trim(), maxTokens: 8192 });
    if (card.personality?.trim()) candidates.push({ key: "personality", label: "性格与习惯", roleHint: "角色性格与行为习惯，自然流畅无翻译腔，只输出译文正文", text: card.personality.trim(), maxTokens: 4096 });
    if (card.scenario?.trim()) candidates.push({ key: "scenario", label: "初始场景", roleHint: "初始场景与背景局势，有画面感且忠实原意，只输出译文正文", text: card.scenario.trim(), maxTokens: 4096 });
  }
  if (options.polishFirstMes && card.firstMes?.trim()) {
    candidates.push({ key: "firstMes", label: "开场白", roleHint: "互动小说开场白，翻译为地道流畅、有画面感与情绪张力的简体中文小说，保留所有 XML/HTML 标签和宏变量", text: card.firstMes.trim(), maxTokens: 8192 });
  }

  const todo = candidates.filter((c) => needsZhTranslation(c.text));
  if (!todo.length) {
    return {
      summaryNote: `未检测到需要汉化的英文内容（已跳过纯中文或空字段）。当前使用模型：${runPreset.model}`,
    };
  }

  const out: Partial<Record<TransField["key"], string>> = {};
  const usages: Array<TokenUsage | undefined> = [];
  let totalChars = 0;

  for (let i = 0; i < todo.length; i++) {
    const item = todo[i];
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    onStatus?.(`正在用 ${runPreset.model} 翻译：${item.label}（${i + 1}/${todo.length}）…`);

    const sysPrompt = `你是专业中文互动小说与角色卡本地化译者。将下面这段角色卡「${item.label}」翻译为自然地道的简体中文。
要求：
1. ${item.roleHint}
2. 严格保留所有宏变量（如 {{user}}、{{char}}）、XML/HTML 标签（如 <small>、<hidden_state>、<!-- -->）、Markdown 格式和数字编号；
3. 严禁欧式翻译腔或生硬直译；
4. 只输出译文正文，不要加任何说明、标题前缀或代码围栏。`;

    let fieldAcc = "";
    const fieldPreset: ApiPreset = {
      ...runPreset,
      maxTokens: Math.max(256, Math.min(16384, item.maxTokens)),
    };
    const res = await streamChatCompletion(
      fieldPreset,
      [
        { role: "system", content: sysPrompt },
        { role: "user", content: item.text },
      ],
      {
        onDelta: (d) => {
          fieldAcc += d;
          onProgress?.(totalChars + fieldAcc.length);
        },
        onThinkingDelta: () => {},
      },
      signal,
      { priceTable }
    );
    const translated = (res.content || fieldAcc).trim();
    if (translated) {
      out[item.key] = translated;
      totalChars += translated.length;
    }
    const usage = await resolveToolUsageWithReconcile(
      fieldPreset,
      res,
      priceTable,
      `${sysPrompt}\n${item.text}`
    );
    usages.push(usage);
  }

  return {
    species: out.species,
    tagline: out.tagline,
    description: out.description,
    personality: out.personality,
    scenario: out.scenario,
    firstMes: out.firstMes,
    usage: mergeTokenUsages(usages, priceTable),
    passes: todo.length,
    summaryNote: `已使用轻量模型 ${runPreset.model} 将 ${Object.keys(out).length} 项英文内容（含开场白与设定）翻译为简体中文，保留了所有标签与宏变量。`,
  };
}

export async function polishCardWithAi(params: {
  apiPreset: ApiPreset;
  overrideModelId?: string;
  overrideMaxTokens?: number;
  overrideGeminiFlex?: boolean;
  card: CharacterCard;
  options: CardPolishOptions;
  contentRating: ContentRating;
  priceTable?: ModelPriceEntry[];
  onProgress?: (chars: number) => void;
  onStatus?: (statusText: string) => void;
  signal?: AbortSignal;
}): Promise<CardPolishResult> {
  const {
    apiPreset,
    overrideModelId,
    overrideMaxTokens,
    overrideGeminiFlex,
    card,
    options,
    contentRating,
    priceTable,
    onProgress,
    onStatus,
    signal,
  } = params;
  if (presetNeedsApiKey(apiPreset) && !apiPreset.apiKey.trim()) {
    throw new Error("请先在「设置 → API 与计费」中填入有效的 API Key（本地 Ollama 节点可留空）。");
  }

  const targetModel = (overrideModelId || apiPreset.model).trim();
  const isMasterMode = options.mode === "master_blueprint";
  const runPreset: ApiPreset = {
    ...apiPreset,
    model: targetModel,
    maxTokens: Math.max(
      1024,
      Math.min(
        65536,
        overrideMaxTokens || Math.max(isMasterMode ? 24576 : 12288, apiPreset.maxTokens || 8192)
      )
    ),
    enableGeminiFlex: overrideGeminiFlex ?? apiPreset.enableGeminiFlex,
    thinkingEffort: "off",
    enablePromptCaching: false,
  };

  const masterSkeleton = buildMasterResponseFormatSkeleton(card);
  const tasks: string[] = [];

  if (options.polishChineseLore) {
    tasks.push(
      "- 【深度中文润色与兽人细节补全】：完整保留原角色的姓名、核心种族、性格底色与世界观绝不 OOC，把英文或简陋设定重塑为质感细腻的简体中文长篇角色卡（涵盖毛色/鳞甲/耳尾/体型细节、气质小动作、说话口吻、内心反差与人际习惯），并补齐 species（中文兽人种族）与 tagline（30-60字高质感简介）。"
    );
  }
  if (isMasterMode && (options.injectFurryBarHiddenState || options.injectDirectorComment)) {
    tasks.push(
      `- 【大师级四段式回复引擎（responseFormat）】：严格参照内置大师范本与骨架，针对「${card.name}」的世界观量身定制四段式输出协议：\n  ① <!-- ... --> 隐藏导演推演块（包含 Lorebook Index、Current、Plot Basis、Event_Pool 伪随机日常池、Player Card、Beast Forms 兽形防漂移、Environment、NPC + Initiative 主动性、Shots 三格分镜、🐾 Body Check 兽人解剖自检禁用人类词、Inner Tension/Shadow、Threads 伏笔账本、Secrets、Elsewhere、No Repeat 防复读、Writing Suggestion 停在动作钩子不写总结句、🔒 Knowledge Check 知情边界、🧠 Memory LTM/STM 归档、Key Characters、Key Info）\n  ② <small>...</small> 视觉进度条状态栏（基础信息+风险灯🟢🟡🟠🔴、玩家与主角的 [██████░░░░] 进度条、专属机制槽位如药量/兽性/魔力/理智等、当前互动对象好感与信任）\n  ③ ## [ 剧情演绎 ]（（ ）动作 + 「 」台词，约700-900字，绝不替 {{user}} 演戏或读心）\n  ④ ## [ 行动选项 ]（当前情境 + 固定六维选项：选项1常规 / 选项2探索查案 / 选项3意外 / 选项4颠覆 / 选项5日常 / 选项6跳时）。`
    );
  } else {
    if (options.injectFurryBarHiddenState) {
      tasks.push(
        "- 【精细状态栏】：在 responseFormat 中编写清晰的 <small> 或 <hidden_state> 状态面板规范（含时间地点、角色状态进度条、好感/信任与当前目标）。"
      );
    }
    if (options.injectDirectorComment) {
      tasks.push(
        "- 【导演隐藏推演块 <!-- ... -->】：在 responseFormat 中要求每轮开头先输出 <!-- ... --> 推演场景焦点、兽人 Body Check、知情边界与伏笔。"
      );
    }
  }
  if (options.injectChoicesAndFreeMode) {
    tasks.push(
      "- 【自由模式与防抢戏边界（freeModeRules & postHistoryInstructions）】：明确自由探索地理与剧情锚点边界、自创角色 OC 建档与专属槽位显隐规则，以及严禁代写 {{user}} 台词/动作/心理的硬性铁律。"
    );
  }
  if (options.polishFirstMes) {
    if (isMasterMode && options.generateInteractiveOpening) {
      tasks.push(
        "- 【电影感开篇 + 互动式编号开局菜单（firstMes）】：先写一段极具画面感与人物张力的中文开篇（环境光线、主角毛耳尾动作与一句定调台词），随后无缝衔接清晰的编号开局设定菜单（一、你的身份定位；二、预设身份或自创OC；三、模式：故事模式/自由模式；四、文风选择；五、情感/特殊设定开关；六、世界观设定），附简洁「📜 自创角色登记表」与「✍️ 编号速回示例（如 1-A-1-1-0）」，且全部贴合本卡世界观量身编写！"
      );
    } else {
      tasks.push(
        "- 【开场白润色（firstMes）】：将开场白改写为有电影镜头感、五感细节与代入感的简体中文小说开局，并在末尾附上首轮状态栏与行动选项示范。"
      );
    }
  }
  if (options.generateLorebookSeeds) {
    tasks.push(
      "- 【配套模块化世界书（suggestedLorebooks）】：产出 4–6 条可直接入库的高质量模块化世界书条目（参考：条目1 后台运行规则与扮演边界、条目2 开局运行规则、条目3 核心主角深度档案与兽形细节、条目4 世界核心机制/关键物品/势力、条目5 知情边界与初始暗线伏笔），让作者只需微调局部细节。"
    );
  }
  if (options.customInstruction.trim()) {
    tasks.push(`- 【作者补充微调方向】：${options.customInstruction.trim()}`);
  }

  const extraRefBlock = options.extraReferenceExample.trim()
    ? `\n【作者额外提供的参考范例（请学习其行文节奏、栏位设计与互动质感，但内容必须完全改为当前角色卡的原创世界观）】\n${options.extraReferenceExample.trim().slice(0, 6000)}\n`
    : "";

  const sysPrompt = `你是顶级的 Furry / 兽人长篇互动叙事角色卡架构师与 FurryBar 生态专家。
你的核心目标：让作者在生成后**不需要在大方向和架构上推倒重来，只需在局部细节上做轻微微调**。
严禁照搬范本里其他作品（如大理寺日志/李饼）的专有名词到当前角色卡里，必须 100% 忠实于当前角色卡原本的人物、世界观和题材，只复用范本的「顶级交互结构与防崩坏机制」！

${buildContentRatingDirective(contentRating)}

${isMasterMode ? FURRYBAR_MASTER_BLUEPRINT_PROMPT : ""}
${extraRefBlock}
本次需要执行的升级项：
${tasks.join("\n")}

输出格式要求（极其严格）：
必须只输出一个合法 JSON 对象（不要在 JSON 前后输出任何 Markdown 说明文字，字符串中的换行必须转义为 \\n）：
{
  "species": "中文兽人种族（如 雪豹兽人 / 东方黑龙）",
  "tagline": "30-60字高质感中文一句话简介",
  "description": "润色后的完整角色/世界设定",
  "personality": "润色后的性格与行为特征（含人前/私下反差）",
  "scenario": "润色后的当前场景与初始局势",
  "firstMes": "润色后的开场白（若未勾开场白则可省略）",
  "responseFormat": "量身定制的完整四段式回复格式（①<!-- -->隐藏引擎 → ②<small>状态栏 → ③剧情演绎 → ④六维行动选项）",
  "freeModeRules": "自由模式探索边界、OC建档与防抢戏规则",
  "postHistoryInstructions": "每轮尾部精炼强化指令（提醒维持四段格式、Body Check、知情边界与不抢戏）",
  "suggestedLorebooks": [
    {
      "title": "条目1 · 后台运行规则",
      "keys": ["规则", "角色名"],
      "constant": true,
      "content": "完整可直接使用的世界书条目正文"
    }
  ],
  "summaryNote": "用1-2句简体中文总结本次架构重塑的亮点与建议作者微调的1-2个细节"
}`;

  const sourcePayload = {
    name: card.name,
    cardKind: card.cardKind,
    species: card.species || "",
    tagline: card.tagline || card.creatorNotes || "",
    tags: card.tags || [],
    description: card.description.slice(0, 9000),
    personality: card.personality.slice(0, 3000),
    scenario: card.scenario.slice(0, 3000),
    firstMes: card.firstMes.slice(0, 5000),
    responseFormat: card.responseFormat || "",
    freeModeRules: card.freeModeRules || "",
    postHistoryInstructions: card.postHistoryInstructions || "",
  };

  const userPrompt = isMasterMode
    ? `请先学习以下「针对本卡定制的四段式回复架构骨架」，然后对源角色卡执行完整润色与生态重塑（你可以把骨架中的专属槽位、地名、种族词、禁用词和世界书索引改成 100% 契合「${card.name}」的专属版本）：

【参考架构骨架】
${masterSkeleton}

【源角色卡数据】
${JSON.stringify(sourcePayload, null, 2)}`
    : `请对以下角色卡执行润色与生态格式适配：\n${JSON.stringify(sourcePayload, null, 2)}`;

  onStatus?.(`正在调用 ${targetModel} 按大师架构重塑角色卡…`);

  let acc1 = "";
  let res1: Awaited<ReturnType<typeof streamChatCompletion>> | null = null;
  let pass1ErrorMsg = "";
  try {
    res1 = await streamChatCompletion(
      runPreset,
      [
        { role: "system", content: sysPrompt },
        { role: "user", content: userPrompt },
      ],
      {
        onDelta: (d) => {
          acc1 += d;
          onProgress?.(acc1.length);
        },
        onThinkingDelta: () => {},
      },
      signal,
      { priceTable }
    );
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError" || signal?.aborted) throw err;
    pass1ErrorMsg = err instanceof Error ? err.message : String(err);
    // If the stream dropped after already writing substantial content, try salvaging it instead of discarding!
    if (acc1.trim().length < 200) throw err;
  }

  const usage1 = res1
    ? await resolveToolUsageWithReconcile(
        runPreset,
        res1,
        priceTable,
        `${sysPrompt}\n${userPrompt}`
      )
    : undefined;
  const usageSnapshots: Array<TokenUsage | undefined> = [usage1];
  let passes = 1;

  const rawText1 = ((res1?.content || acc1) || "").trim();
  const wasTruncated = res1?.finishReason === "length" || Boolean(pass1ErrorMsg);
  let parsed = extractJsonObject(rawText1);
  let repairedAutomatically = Boolean(pass1ErrorMsg || wasTruncated);

  // If Pass 1 was interrupted mid-stream with 10,000+ chars and we already recovered prose fields, don't throw it away.
  if (pass1ErrorMsg && !parsed) {
    throw new Error(`流式生成中途断开（已接收 ${acc1.length} 字，但未能解析出可用字段）：${pass1ErrorMsg}`);
  }

  const needsMasterCheck =
    isMasterMode && (options.injectFurryBarHiddenState || options.injectDirectorComment);
  const pass1ResponseFormat =
    parsed && typeof parsed.responseFormat === "string" ? parsed.responseFormat : undefined;

  // Guided Self-Repair Pass: if Pass 1 failed JSON OR missed Master Blueprint structural pillars,
  // feed the Master Blueprint skeleton back to the AI to learn & auto-repair!
  // Skip Pass 2 if Pass 1 already died with a network error and we successfully salvaged prose fields.
  const hasSalvagedProse = Boolean(
    parsed && (parsed.description || parsed.firstMes || parsed.personality || parsed.scenario)
  );
  const shouldRepair =
    !pass1ErrorMsg &&
    (!parsed || (needsMasterCheck && !isMasterResponseFormatComplete(pass1ResponseFormat)));

  if (shouldRepair) {
    onStatus?.(
      !parsed
        ? "首轮 JSON 格式不完整，正在将大师范本重新喂给 AI 自动修复…"
        : "检测到首轮遗漏了部分大师架构模块，正在自动执行第 2 轮对齐修复…"
    );
    repairedAutomatically = true;
    let acc2 = "";
    const repairPrompt = `你上一轮的输出存在问题：${
      !parsed
        ? "未能解析为合法 JSON 对象。"
        : "responseFormat 遗漏了大师范本的核心模块（必须同时包含 <!-- --> 隐藏导演推演含 Body Check/Shots/Knowledge Check、<small> 视觉进度条状态栏、## [ 剧情演绎 ] 与 ## [ 行动选项 ] 六维选项）。"
    }

请严格对照以下大师架构骨架修正并只输出一个完整合法的 JSON 对象（不要加任何多余解释）：

【必须对齐的四段式骨架】
${masterSkeleton}

【你上一轮的草稿（请保留其中已写好的高质量中文角色设定与开场白，仅修补 JSON 和架构缺漏）】
${rawText1.slice(0, 12000)}`;

    try {
      const res2 = await streamChatCompletion(
        runPreset,
        [
          { role: "system", content: sysPrompt },
          { role: "user", content: repairPrompt },
        ],
        {
          onDelta: (d) => {
            acc2 += d;
            onProgress?.(acc2.length);
          },
          onThinkingDelta: () => {},
        },
        signal,
        { priceTable }
      );
      passes = 2;
      const usage2 = await resolveToolUsageWithReconcile(
        runPreset,
        res2,
        priceTable,
        `${sysPrompt}\n${repairPrompt}`
      );
      usageSnapshots.push(usage2);
      const parsed2 = extractJsonObject((res2.content || acc2).trim());
      if (parsed2) {
        parsed = parsed ? { ...parsed, ...parsed2 } : parsed2;
      }
    } catch (repairErr) {
      if ((repairErr as { name?: string })?.name === "AbortError") throw repairErr;
      // Fall through to graceful structural fallback below
    }
  }

  const totalUsage = mergeTokenUsages(usageSnapshots, priceTable);

  // Graceful Structural Fallback: even if a weak model fails JSON twice, never waste the user's click!
  if (!parsed) {
    const fallback = buildOfflineMasterBlueprintScaffold(card, options);
    return {
      ...fallback,
      repairedAutomatically: true,
      usage: totalUsage,
      passes,
      summaryNote:
        "所选模型连续两轮未返回标准 JSON，已自动兜底注入定制好的「大师级四段式 FurryBar 架构骨架 + 自由模式 + 世界书种子」（建议换 Claude Sonnet 5.5 / Opus 5.5 / DeepSeek V4 Pro 获得最佳文笔润色）。",
    };
  }

  const pickStr = (k: string): string | undefined =>
    typeof parsed![k] === "string" && (parsed![k] as string).trim()
      ? (parsed![k] as string).trim()
      : undefined;

  let finalResponseFormat =
    options.injectFurryBarHiddenState || options.injectDirectorComment
      ? pickStr("responseFormat")
      : undefined;

  if (needsMasterCheck && !isMasterResponseFormatComplete(finalResponseFormat)) {
    finalResponseFormat = masterSkeleton;
    repairedAutomatically = true;
  }

  let finalFreeMode = options.injectChoicesAndFreeMode
    ? pickStr("freeModeRules") || (isMasterMode ? buildMasterFreeModeSkeleton(card) : undefined)
    : undefined;

  let finalLorebooks = options.generateLorebookSeeds
    ? parseLorebookSeeds(parsed.suggestedLorebooks)
    : [];
  if (isMasterMode && options.generateLorebookSeeds && finalLorebooks.length === 0) {
    finalLorebooks = buildMasterLorebookSeeds(card);
  }

  const baseNote =
    pickStr("summaryNote") || "已按大师级 FurryBar 四段式架构完成角色卡重塑，仅需微调局部细节。";

  const statusTags: string[] = [];
  if (pass1ErrorMsg && hasSalvagedProse) {
    statusTags.push(`流式中断后已抢救回已写内容（${pass1ErrorMsg}）`);
  } else if (wasTruncated) {
    statusTags.push("输出触及长度上限，已自动修复并保留已生成字段");
  } else if (repairedAutomatically) {
    statusTags.push("已触发内置范本自动对齐修复");
  }

  return {
    species: pickStr("species"),
    tagline: pickStr("tagline"),
    description: options.polishChineseLore ? pickStr("description") : undefined,
    personality: options.polishChineseLore ? pickStr("personality") : undefined,
    scenario: options.polishChineseLore ? pickStr("scenario") : undefined,
    firstMes: options.polishFirstMes ? pickStr("firstMes") : undefined,
    responseFormat: finalResponseFormat,
    freeModeRules: finalFreeMode,
    postHistoryInstructions:
      options.injectFurryBarHiddenState || options.injectChoicesAndFreeMode
        ? pickStr("postHistoryInstructions") ||
          "严格按四段式输出：①<!-- -->隐藏推演（含Body Check/Shots/知情边界）→ ②<small>状态栏 → ③## [ 剧情演绎 ]（不抢{{user}}戏）→ ④## [ 行动选项 ]（六维可选行动）。"
        : undefined,
    suggestedLorebooks: finalLorebooks.length ? finalLorebooks : undefined,
    repairedAutomatically,
    usage: totalUsage,
    passes,
    summaryNote: statusTags.length ? `${baseNote}（${statusTags.join("；")}）` : baseNote,
  };
}
