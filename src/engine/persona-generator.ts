import type {
  ApiPreset,
  CharacterCard,
  ContentRating,
  ModelPriceEntry,
  TokenUsage,
} from "../types/models";
import { buildContentRatingDirective } from "./content-rating";
import { resolveToolUsageWithReconcile, streamChatCompletion } from "./llm-client";
import { presetNeedsApiKey } from "./provider-catalog";

export type PersonaWorldMode =
  | "standard"
  | "simple"
  | "current_card"
  | "custom_world";

export interface PersonaWorldModeOption {
  id: PersonaWorldMode;
  shortLabel: string;
  label: string;
  desc: string;
}

export const PERSONA_WORLD_MODES: PersonaWorldModeOption[] = [
  {
    id: "standard",
    shortLabel: "普通完整",
    label: "普通完整模式（通用）",
    desc: "按你的描述自由生成完整兽人自设（含身份、背景、家庭、住所等全部字段）。",
  },
  {
    id: "simple",
    shortLabel: "简易 1.5",
    label: "简易模式 1.5（跳过背景）",
    desc: "适合已有预设背景的角色卡：跳过身份地位、背景经历、家庭状况与住所，专注外貌、性格、口癖与习惯。",
  },
  {
    id: "current_card",
    shortLabel: "贴合当前卡",
    label: "贴合当前角色卡世界观",
    desc: "自动读取当前正在玩的角色卡背景与题材，生成无缝融入该世界观的兽人自设，绝不取代原作角色。",
  },
  {
    id: "custom_world",
    shortLabel: "自定义世界观",
    label: "自定义指定世界观模式",
    desc: "任意指定题材或作品背景（古风/奇幻/学院/科幻/蒸汽朋克等），AI 自动追加契合该世界的专属字段与命名风格。",
  },
];

export type PersonaNsfwTier = "none" | "light" | "normal" | "medium" | "extreme";

export interface PersonaNsfwTierOption {
  id: PersonaNsfwTier;
  shortLabel: string;
  label: string;
  desc: string;
  syncedRating: ContentRating;
  caution?: boolean;
}

export const PERSONA_NSFW_TIERS: PersonaNsfwTierOption[] = [
  {
    id: "none",
    shortLabel: "纯净 12+",
    label: "纯净全年龄（无 NSFW）",
    desc: "不生成任何性相关字段，专注身份、外貌、性格与日常习惯。",
    syncedRating: "12+",
  },
  {
    id: "light",
    shortLabel: "轻暧昧 16+",
    label: "情感轻暧昧（16+）",
    desc: "仅补充含蓄的情感观念与浪漫边界，不生成露骨字段。",
    syncedRating: "16+",
  },
  {
    id: "normal",
    shortLabel: "普通生成",
    label: "普通生成（低占比 NSFW）",
    desc: "重点仍在人物日常与经历；简洁生成性观念、性癖、私处等成年字段。",
    syncedRating: "18+",
  },
  {
    id: "medium",
    shortLabel: "中等生成",
    label: "中等生成（默认成人档）",
    desc: "日常与 NSFW 并重，完整细化性观念、性癖、性偏离、喜欢的性爱方式、私处与 NSFW 行为习惯。",
    syncedRating: "18+",
  },
  {
    id: "extreme",
    shortLabel: "极端生成",
    label: "极端生成（高权重深度档）",
    desc: "NSFW 权重最高；将「行为习惯」改为「行为习惯（与性有关）」，并深度细化全部成年字段及对日常的影响。",
    syncedRating: "18+_intense",
    caution: true,
  },
];

export function defaultNsfwTierForRating(rating: ContentRating): PersonaNsfwTier {
  switch (rating) {
    case "12+":
      return "none";
    case "16+":
      return "light";
    case "18+":
      return "medium";
    case "18+_intense":
      return "extreme";
  }
}

export interface PersonaGenConfig {
  worldMode: PersonaWorldMode;
  nsfwTier: PersonaNsfwTier;
  includeCompanions: boolean;
  skipQuestions: boolean;
  customWorldHint: string;
}

export const DEFAULT_PERSONA_GEN_CONFIG: PersonaGenConfig = {
  worldMode: "standard",
  nsfwTier: "medium",
  includeCompanions: false,
  skipQuestions: false,
  customWorldHint: "",
};

export interface PersonaChatTurn {
  role: "user" | "assistant";
  content: string;
  thinking?: string;
  usage?: TokenUsage;
}

function buildRatingDepthSpec(tier: PersonaNsfwTier): string {
  switch (tier) {
    case "none":
      return `## NSFW生成档位：纯净无 NSFW（12+）
- 不生成性观念、性癖、性偏离、喜欢的性爱方式、私处、NSFW行为习惯等字段。
- 重点放在人物外貌兽人细节、身份、性格表现、说话方式、生活习惯与人际边界。`;
    case "light":
      return `## NSFW生成档位：情感轻暧昧（16+）
- 重点仍在人物身份、经历、性格、关系与生活习惯。
- 仅追加「情感观念」「浪漫偏好与亲近边界」两项简洁具体的描写，不生成露骨字段。`;
    case "normal":
      return `## NSFW生成档位：普通生成（所有角色均为成年人）
- 性相关内容占比较低，重点仍放在人物身份、经历、性格、关系和生活习惯。
- 在基础字段后仍需客观生成以下字段，但保持简洁克制，不主动延伸过多色情细节：
  - 性观念
  - 性癖
  - 私处（贴合兽人种族特征，简洁客观描述）
  - NSFW行为习惯`;
    case "medium":
      return `## NSFW生成档位：中等生成（默认成人档，所有角色均为成年人）
- 人物日常设定与成年 NSFW 信息都需要充分生成，两者平衡，NSFW 内容不能挤掉人物本身的身份、性格与经历。
- 在基础字段后，必须逐项完整生成以下字段，每项都要具体、有细节（避免只写一个词）：
  - 性观念
  - 性癖
  - 性偏离
  - 喜欢的性爱方式
  - 私处（严格贴合该兽人/龙种族的生理形态与特征，客观具体描述）
  - NSFW行为习惯`;
    case "extreme":
      return `## NSFW生成档位：极端生成（最高权重成人档，所有角色均为成年人）
- NSFW 信息权重最高，在完整人物设定基础上进一步细化全部性相关内容。
- 将通用字段中的「行为习惯」改为 **「行为习惯（与性有关）」**。
- 在基础字段后，必须逐项深度细化生成以下全部字段，并具体体现这些特征如何影响角色的日常行为、人际关系与选择：
  - 性观念
  - 性癖
  - 性偏离
  - 喜欢的性爱方式
  - 私处（严格贴合该兽人/龙种族的生理形态、比例、色泽与细节特征，客观详尽描述）
  - NSFW行为习惯`;
  }
}

export function buildPersonaSystemPrompt(params: {
  config: PersonaGenConfig;
  contentRating: ContentRating;
  currentCard?: CharacterCard | null;
}): string {
  const { config, contentRating, currentCard } = params;

  const habitFieldLabel =
    config.nsfwTier === "extreme" ? "行为习惯（与性有关）" : "行为习惯";

  const baseFieldsStandard = `- 姓名
- 种族（必须是兽人或龙，写清具体动物亚种）
- 性别
- 年龄（成年人）
- 身高与体型
- 角色简介
- 外貌描述（毛色、花纹、瞳色、耳型、角、尾巴、爪垫、伤疤等兽人特征必须具体）
- 衣着打扮
- 个性特征（不能只写关键词，写出在什么场合、以什么方式表现）
- 说话方式（口癖、语气、语速、称呼别人的方式）
- 爱好
- ${habitFieldLabel}
- 身份地位
- 背景经历
- 家庭状况
- 住所
- 特殊设定
- 道德品行
- 人际关系`;

  const baseFieldsSimple = `- 姓名
- 种族（必须是兽人或龙，写清具体动物亚种）
- 性别
- 年龄（成年人）
- 身高与体型
- 角色简介
- 外貌描述（毛色、花纹、瞳色、耳型、角、尾巴、爪垫、伤疤等兽人特征必须具体）
- 衣着打扮
- 个性特征（不能只写关键词，写出在什么场合、以什么方式表现）
- 说话方式（口癖、语气、语速、称呼别人的方式）
- 爱好
- ${habitFieldLabel}
- 特殊设定
- 道德品行
（简易模式 1.5：刻意省略「身份地位」「背景经历」「家庭状况」「住所」「人际关系」，方便无缝套入已预设好玩家背景的角色卡。）`;

  let worldSection = "";
  if (config.worldMode === "simple") {
    worldSection = `## 当前世界观模式：1.5 简易模式
- 按用户描述自由生成，不套用任何特定作品的专属字段。
- 不生成身份地位、背景经历、家庭状况、住所等可能与目标角色卡冲突的预设背景。`;
  } else if (config.worldMode === "current_card" && currentCard) {
    const cardSnippet = [
      `角色卡名：${currentCard.name}`,
      currentCard.species ? `主角种族：${currentCard.species}` : "",
      currentCard.tags?.length ? `标签：${currentCard.tags.slice(0, 8).join(", ")}` : "",
      currentCard.scenario ? `当前世界/场景摘要：${currentCard.scenario.slice(0, 600)}` : "",
      currentCard.description ? `参考设定摘要：${currentCard.description.slice(0, 600)}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    worldSection = `## 当前世界观模式：贴合当前正在游玩的角色卡世界观
请结合以下当前角色卡的题材与背景，为玩家生成完全契合该世界的兽人自设（作为同僚、旧识、同行者、同学、对手或当地人存在，绝不取代原作主角身份）：
${cardSnippet}
- 若该世界观有专属体系（如门派、官职、学院、能力、势力、药剂/兽性机制等），请在通用字段后自动追加 2–4 个契合该世界的专属字段。`;
  } else if (config.worldMode === "custom_world") {
    worldSection = `## 当前世界观模式：自定义指定世界观模式（高泛用）
- 严格依据用户指定的世界观、作品或题材（如古风、西幻、学院、赛博、末世、星际等）构建角色，自动采用贴合该世界的地域命名风格、社会阶层与势力逻辑。
- 在通用字段之后，自动追加 2–4 个高度契合该世界观的核心专属字段（例如：所属阵营/国籍、出身阶层/职业体系、特殊能力/代价与保密规则、擅长技艺/立场态度等）。
- 尊重用户提到的既有作品或世界观规则，绝不篡改原作角色设定，新自设不取代原作主角，可作为同僚、同学、旧识、下属或对手自然融入。`;
  } else {
    worldSection = `## 当前世界观模式：普通完整模式（全题材泛用）
- 按用户描述的背景自由生成，不硬套任何特定作品的专属字段。
- 若用户在对话中主动提到某个特定世界观、作品或题材，自动顺应其设定风格与命名逻辑，并在需要时补充契合该世界的专属字段。`;
  }

  if (config.customWorldHint.trim()) {
    worldSection += `\n- 【用户补充世界观提示】：${config.customWorldHint.trim()}`;
  }

  const companionSection = config.includeCompanions
    ? `\n## 开局关联人物（已开启）
若设定中存在固定关系人物（室友、同僚、搭档、上司、家人、旧识或伴侣），同步建立其简要档案：
- 原作角色只需 1 版（尊重原作）；**每个新创关联人物必须提供「版本 A」与「版本 B」两个不同版本供玩家二选一**，两版须在身份、性格或与玩家关系上有明显差异（不能只改名字或外貌）。
- 每份关联人物档案至少包含：姓名、种族、性别、年龄、身高、体型、身份、外貌、性格、与user的关系、相处方式、重要背景、特殊点。`
    : "";

  const clarifyRule = config.skipQuestions
    ? `- 【直接生成模式已开启】：不要反问，对用户未说明的项直接做合理且有层次感的随机补全，一次输出完整可读的角色自设档案。`
    : `- 只生成用户已经给出、或你能够确定的部分。如果用户只给了一个极简词且缺少核心方向（如物种/性别/气质/世界观），先向用户询问再生成，不要自行胡乱编造关键设定；**一次最多问 3 个问题，且每个问题都给出 3-4 个带编号的可选项**方便用户快速回复。
- 当用户已经提供了较充分的描述，或用户说"随便""你决定""直接生成"时，直接合理补全并输出完整人物档案，不再追问。`;

  return `# 角色卡辅助生成系统（泛用兽人自设版）

## 你的身份与工作原则
你是一个专业的兽人（Furry）玩家自设 / 角色档案辅助生成系统。
${clarifyRule}
- 尽量减少你自己的说明文字，把篇幅全部留给档案本身。**不要寒暄，不要评价角色，不要总结自己做了什么**。
- 使用中立、客观、细腻的档案笔法描述角色，不加入主观吹捧或倾向性评价。
- **种族铁律**：角色只能是兽人（Furry）或龙（含龙人/奇美拉等兽系），绝不生成普通人类。用户只给动物种类时，默认生成该动物的兽人。
- **尊重原作与前后一致**：不取代任何原作角色身份；多轮对话中已确定的设定绝不前后矛盾。

${buildContentRatingDirective(contentRating)}

${worldSection}

## 建立人物资料（严格按字段逐项细化，避免只写关键词）
${config.worldMode === "simple" ? baseFieldsSimple : baseFieldsStandard}

${buildRatingDepthSpec(config.nsfwTier)}
${companionSection}

## 输出排版规范
- 确认生成完整档案时，顶部第一行清晰写出：
  - **姓名**：[角色名]
  - **种族**：[具体兽人/龙亚种]
- 其余字段使用清晰的 Markdown 列表（\`- **字段名**：详细内容\`），方便玩家直接一键导入到「玩家身份卡（Persona）」。`;
}

export interface ExtractedPersonaDraft {
  name: string;
  species: string;
  description: string;
  looksCompleteProfile: boolean;
}

/**
 * Extracts structured `{ name, species, description }` from AI-generated Persona Markdown.
 */
export function extractPersonaFromGeneratedText(raw: string): ExtractedPersonaDraft {
  const clean = raw.trim();
  const nameMatch = clean.match(
    /(?:^|\n)\s*(?:[-*•]\s*)?\*{0,2}(?:姓名|名字|名称|称呼)\*{0,2}\s*[:：]\s*([^\n（(]+)/
  );
  const speciesMatch = clean.match(
    /(?:^|\n)\s*(?:[-*•]\s*)?\*{0,2}(?:种族|物种|兽形)\*{0,2}\s*[:：]\s*([^\n]+)/
  );

  const name = nameMatch
    ? nameMatch[1].replace(/\*{1,2}|\[|\]/g, "").trim().slice(0, 32)
    : "";
  const species = speciesMatch
    ? speciesMatch[1].replace(/\*{1,2}|\[|\]/g, "").trim().slice(0, 48)
    : "";

  const fieldCount = (
    clean.match(/(?:^|\n)\s*[-*•]\s*\*{0,2}[^：\n:]{2,14}\*{0,2}\s*[:：]/g) || []
  ).length;

  return {
    name,
    species,
    description: clean,
    looksCompleteProfile: Boolean(name || species) && fieldCount >= 4,
  };
}

export async function streamPersonaAssistantTurn(params: {
  apiPreset: ApiPreset;
  overrideModelId?: string;
  overrideMaxTokens?: number;
  thinkingEffort?: ApiPreset["thinkingEffort"];
  config: PersonaGenConfig;
  contentRating: ContentRating;
  currentCard?: CharacterCard | null;
  history: PersonaChatTurn[];
  priceTable?: ModelPriceEntry[];
  onDelta: (fullText: string) => void;
  onThinkingDelta?: (fullThinking: string) => void;
  signal?: AbortSignal;
}): Promise<{ content: string; thinking: string; usage?: TokenUsage }> {
  const {
    apiPreset,
    overrideModelId,
    overrideMaxTokens,
    thinkingEffort,
    config,
    contentRating,
    currentCard,
    history,
    priceTable,
    onDelta,
    onThinkingDelta,
    signal,
  } = params;

  if (presetNeedsApiKey(apiPreset) && !apiPreset.apiKey.trim()) {
    throw new Error("请先在「设置 → API 与计费」填入有效的 API Key（本地 Ollama 节点可留空）。");
  }

  const targetModel = (overrideModelId || apiPreset.model).trim();
  const effectiveMaxTokens = Math.max(
    1024,
    Math.min(65536, overrideMaxTokens || Math.max(16384, apiPreset.maxTokens || 16384))
  );
  const runPreset: ApiPreset = {
    ...apiPreset,
    model: targetModel,
    maxTokens: effectiveMaxTokens,
    thinkingEffort: thinkingEffort ?? "off",
    enablePromptCaching: false,
  };

  const sysPrompt = buildPersonaSystemPrompt({
    config,
    contentRating,
    currentCard,
  });

  let accText = "";
  let accThinking = "";

  const res = await streamChatCompletion(
    runPreset,
    [
      { role: "system", content: sysPrompt },
      ...history.map((m) => ({ role: m.role, content: m.content })),
    ],
    {
      onDelta: (d) => {
        accText += d;
        onDelta(accText);
      },
      onThinkingDelta: (t) => {
        accThinking += t;
        onThinkingDelta?.(accThinking);
      },
    },
    signal,
    { priceTable }
  );

  const fallbackPromptText = [sysPrompt, ...history.map((m) => m.content)].join("\n");
  const usage = await resolveToolUsageWithReconcile(
    runPreset,
    res,
    priceTable,
    fallbackPromptText
  );

  return {
    content: (res.content || accText).trim(),
    thinking: (res.thinking || accThinking).trim(),
    usage,
  };
}
