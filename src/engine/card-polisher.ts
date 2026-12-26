import type {
  ApiPreset,
  CharacterCard,
  ContentRating,
  ModelPriceEntry,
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
import { presetNeedsApiKey } from "./provider-catalog";

export type CardPolishMode = "master_blueprint" | "light_polish";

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

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  const slice = cleaned.slice(start, end + 1);
  try {
    const parsed = JSON.parse(slice);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    // Try mild repair for unescaped raw newlines inside JSON strings
    try {
      const sanitized = slice.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
      const parsed2 = JSON.parse(sanitized);
      return parsed2 && typeof parsed2 === "object" && !Array.isArray(parsed2)
        ? (parsed2 as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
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

export async function polishCardWithAi(params: {
  apiPreset: ApiPreset;
  overrideModelId?: string;
  overrideMaxTokens?: number;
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
        overrideMaxTokens || Math.max(isMasterMode ? 16384 : 8192, apiPreset.maxTokens || 8192)
      )
    ),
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
  const res1 = await streamChatCompletion(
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

  const usage1 = await resolveToolUsageWithReconcile(
    runPreset,
    res1,
    priceTable,
    `${sysPrompt}\n${userPrompt}`
  );
  const usageSnapshots: Array<TokenUsage | undefined> = [usage1];
  let passes = 1;

  const rawText1 = (res1.content || acc1).trim();
  let parsed = extractJsonObject(rawText1);
  let repairedAutomatically = false;

  const needsMasterCheck =
    isMasterMode && (options.injectFurryBarHiddenState || options.injectDirectorComment);
  const pass1ResponseFormat =
    parsed && typeof parsed.responseFormat === "string" ? parsed.responseFormat : undefined;

  // Guided Self-Repair Pass: if Pass 1 failed JSON OR missed Master Blueprint structural pillars,
  // feed the Master Blueprint skeleton back to the AI to learn & auto-repair!
  if (!parsed || (needsMasterCheck && !isMasterResponseFormatComplete(pass1ResponseFormat))) {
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
    summaryNote: repairedAutomatically
      ? `${baseNote}（已触发内置范本自动对齐修复）`
      : baseNote,
  };
}
