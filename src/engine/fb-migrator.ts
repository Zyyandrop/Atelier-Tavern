import type {
  ApiPreset,
  CharacterCard,
  LorebookEntry,
  ModelPriceEntry,
  TokenUsage,
} from "../types/models";
import { makeId } from "../db/database";
import { resolveToolUsageWithReconcile, streamChatCompletion } from "./llm-client";
import { presetNeedsApiKey } from "./provider-catalog";
import { parseBulkLorebookText } from "./lorebook-import";
import { ATELIER_WORKSHOP_MARKER_TAG } from "./workshop-tags";

export interface FbMigratedLorebookSeed {
  title: string;
  keys: string[];
  content: string;
  constant: boolean;
}

export interface FbMigrationDraft {
  name: string;
  cardKind: "character" | "world";
  species: string;
  tagline: string;
  description: string;
  personality: string;
  scenario: string;
  firstMes: string;
  freeModeRules: string;
  responseFormat: string;
  postHistoryInstructions: string;
  tags: string[];
  lorebooks: FbMigratedLorebookSeed[];
  summaryNote: string;
  method: "ai" | "offline_rules";
  usage?: TokenUsage;
}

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

/**
 * Pure offline 0-token rule-based FurryBar dump splitter.
 * Recognizes common FurryBar sections (故事线标题/角色名称/故事线简介/自由模式/开场白/回复格式/世界书/条目1...)
 * so even without any LLM or API key, users can migrate a pasted FB card cleanly in 0.1s.
 */
export function parseFurryBarRawOffline(rawText: string): FbMigrationDraft {
  const text = rawText.replace(/\r\n/g, "\n").trim();

  // Split by common FurryBar section markers if present
  const sectionMarkers = [
    { key: "title", re: /(?:^|\n)\s*[#*\s]*(?:故事线标题|角色名称|角色名|卡名)[：:\s]*\n?/i },
    { key: "tagline", re: /(?:^|\n)\s*[#*\s]*(?:故事线简介|角色简介|简介)[：:\s]*\n?/i },
    { key: "freeMode", re: /(?:^|\n)\s*[#*\s]*(?:自由模式|自由模式规则)[：:\s]*\n?/i },
    { key: "firstMes", re: /(?:^|\n)\s*[#*\s]*(?:开场白|首轮开场白)[：:\s]*\n?/i },
    {
      key: "responseFormat",
      re: /(?:^|\n)\s*[#*\s]*(?:回复格式|输出格式|每条回复按四部分输出)[：:\s]*/i,
    },
    { key: "lorebook", re: /(?:^|\n)\s*[#*\s]*(?:世界书|词条|世界书条目)[：:\s]*\n?/i },
  ];

  interface Hit {
    key: string;
    index: number;
    end: number;
    matched: string;
  }
  const hits: Hit[] = [];
  for (const m of sectionMarkers) {
    const match = m.re.exec(text);
    if (match && match.index !== undefined) {
      hits.push({
        key: m.key,
        index: match.index,
        end: match.index + match[0].length,
        matched: match[0],
      });
    }
  }
  hits.sort((a, b) => a.index - b.index);

  const buckets: Record<string, string> = {};
  for (let i = 0; i < hits.length; i++) {
    const cur = hits[i];
    const nextStart = i + 1 < hits.length ? hits[i + 1].index : text.length;
    const includeHeading = cur.key === "responseFormat" && cur.matched.includes("每条回复");
    const slice = text.slice(includeHeading ? cur.index : cur.end, nextStart).trim();
    if (slice) {
      buckets[cur.key] = buckets[cur.key] ? `${buckets[cur.key]}\n\n${slice}` : slice;
    }
  }

  // Fallback extraction of <!-- ... --> + <small>...</small> responseFormat if user didn't label "回复格式"
  let responseFormat = buckets.responseFormat || "";
  if (!responseFormat) {
    const fmtIdx = text.search(/每条回复按|<!--\s*\n?\s*📚/);
    if (fmtIdx >= 0) {
      responseFormat = text.slice(fmtIdx).trim();
    }
  }

  // Extract name from title or first heading
  let name = "";
  if (buckets.title) {
    name = buckets.title.split("\n")[0].replace(/^#+\s*/, "").trim().slice(0, 40);
  }
  if (!name) {
    const h1 = text.match(/^#\s+([^\n]+)/m);
    if (h1) name = h1[1].trim().slice(0, 40);
  }
  if (!name) name = "FB 迁移角色卡";

  // Parse lorebooks from lorebook bucket or from 条目1 / 条目2 anywhere in text
  const loreRawSource = buckets.lorebook || (/^\s*条目\s*1\b/m.test(text) ? text : "");
  const parsedLbs = loreRawSource ? parseBulkLorebookText(loreRawSource, "tmp") : [];
  const lorebooks: FbMigratedLorebookSeed[] = parsedLbs.map((lb) => ({
    title: lb.title,
    keys: lb.keys.length ? lb.keys : [lb.title],
    content: lb.content,
    constant: lb.mode === "constant",
  }));

  let firstMes = buckets.firstMes || "";
  let description = "";
  if (!firstMes && !buckets.tagline && !buckets.freeMode) {
    // User pasted an unstructured blob; put narrative in firstMes or description smartly
    const withoutFmt = responseFormat ? text.replace(responseFormat, "").trim() : text;
    if (withoutFmt.includes("「") || withoutFmt.includes("## 一、") || withoutFmt.includes("怎么回")) {
      firstMes = withoutFmt;
      description = buckets.tagline || `从 FurryBar 迁移的长篇互动角色卡「${name}」。`;
    } else {
      description = withoutFmt;
    }
  } else {
    description = [buckets.tagline, !firstMes ? "" : ""].filter(Boolean).join("\n\n").trim();
    if (!description) {
      description = `从 FurryBar 迁移的角色卡「${name}」。`;
    }
  }

  const tagline = (buckets.tagline || description || firstMes)
    .replace(/[#*>`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);

  return {
    name,
    cardKind: "character",
    species: "兽人",
    tagline,
    description,
    personality: "",
    scenario: buckets.tagline || "",
    firstMes,
    freeModeRules: buckets.freeMode || "",
    responseFormat,
    postHistoryInstructions: responseFormat
      ? "严格按照回复格式输出所有模块（含隐藏推演块、状态栏、剧情演绎与行动选项），绝不代写 {{user}} 的台词与行动。"
      : "",
    tags: ["Furry", "FB迁移"],
    lorebooks,
    summaryNote: `已离线规则拆解「${name}」（识别开场白 ${firstMes.length} 字 · 回复格式 ${responseFormat.length} 字 · 世界书 ${lorebooks.length} 条）。`,
    method: "offline_rules",
  };
}

/**
 * AI-powered FurryBar -> Atelier Tavern migrator.
 * Accepts ANY raw dump pasted from FurryBar and converts it losslessly into
 * Atelier Tavern V3 card fields + modular Lorebook entries using the user's chosen API or local model.
 */
export async function migrateFurryBarWithAi(params: {
  rawText: string;
  apiPreset: ApiPreset;
  overrideModelId?: string;
  overrideMaxTokens?: number;
  priceTable?: ModelPriceEntry[];
  onProgress?: (chars: number) => void;
  onStatus?: (status: string) => void;
  signal?: AbortSignal;
}): Promise<FbMigrationDraft> {
  const {
    rawText,
    apiPreset,
    overrideModelId,
    overrideMaxTokens,
    priceTable,
    onProgress,
    onStatus,
    signal,
  } = params;

  const cleanRaw = rawText.trim();
  if (!cleanRaw) {
    throw new Error("请先将 FurryBar 角色卡的内容粘贴到输入框中。");
  }
  if (presetNeedsApiKey(apiPreset) && !apiPreset.apiKey.trim()) {
    throw new Error(
      "当前所选 API 节点尚未填写 API Key（可在「设置 → API 与计费」填入，或切换本地 Ollama / 使用「纯离线规则拆解」）。"
    );
  }

  const offlineBaseline = parseFurryBarRawOffline(cleanRaw);
  const targetModel = (overrideModelId || apiPreset.model).trim();
  const runPreset: ApiPreset = {
    ...apiPreset,
    model: targetModel,
    maxTokens: Math.max(
      4096,
      Math.min(65536, overrideMaxTokens || Math.max(16384, apiPreset.maxTokens || 16384))
    ),
    thinkingEffort: "off",
    enablePromptCaching: false,
  };

  const sysPrompt = `你是 FurryBar → Atelier Tavern（V3 角色卡格式）无损迁移与格式适配专家。
用户把从 FurryBar（福瑞吧）复制出来的整段或零散角色卡内容一股脑贴给了你（可能包含：故事线标题、简介、角色设定、自由模式、开场白、回复格式 <!-- --> / <small> / 行动选项、以及世界书条目1/2/3...）。

核心铁律（极其重要）：
1. **无损保留**：绝对不要大幅删减、概括或篡改原作者的开场白、世界书正文、回复格式模板（如 <!-- --> 隐藏导演块、<small> 状态栏、六维行动选项、Body Check 等）！忠实整理归位到对应字段。
2. **精准归位**：
   - 把角色名提取到 name，中文兽人种族提取到 species，30-60字简介提取到 tagline。
   - 把主角设定/背景归入 description，性格归入 personality，初始情境归入 scenario。
   - 把开场白（含互动编号开局菜单与自创登记表）完整保留到 firstMes。
   - 把自由模式与防抢戏规则完整保留到 freeModeRules。
   - 把回复格式（①隐藏块 <!-- --> → ②状态栏 <small>/<hidden_state> → ③剧情演绎 → ④行动选项）完整保留到 responseFormat。
   - 如果原文包含多条世界书内容（如 条目1、条目2、世界观规则、知情边界、角色档案、地点表、剧情表等），全部拆成独立的 lorebooks 数组项，保留原文内容！
3. **只输出一个合法 JSON 对象**（不要输出 JSON 以外的解释文字，换行转义为 \\n）：
{
  "name": "角色卡名称",
  "cardKind": "character 或 world",
  "species": "中文兽人种族（如 白猫兽人 / 银灰狼兽人）",
  "tagline": "30-60字简介",
  "description": "完整核心角色/世界观设定",
  "personality": "性格特征",
  "scenario": "当前场景与初始局势",
  "firstMes": "完整保留的开场白",
  "freeModeRules": "完整保留的自由模式与扮演边界规则",
  "responseFormat": "完整保留的回复格式与隐藏块/状态栏规范",
  "postHistoryInstructions": "精炼的每轮尾部防遗忘强化提示",
  "tags": ["Furry", "FB迁移", "其他相关中文标签"],
  "lorebooks": [
    {
      "title": "条目名称",
      "keys": ["触发词1", "触发词2"],
      "constant": true,
      "content": "完整保留的世界书条目正文"
    }
  ],
  "summaryNote": "1-2句总结本次 FurryBar → AT 迁移拆分了哪些内容"
}`;

  // For ultra-long cards (> 32k chars), preserve offline-split lorebooks separately if present
  // and send up to 120k chars without silently dropping content at 36k!
  const loreSectionStart = cleanRaw.search(/(?:^|\n)\s*[#*\s]*(?:世界书|词条|世界书条目)[：:\s]*\n/i);
  const splitLoreOffload =
    cleanRaw.length > 32000 &&
    loreSectionStart > 1000 &&
    offlineBaseline.lorebooks.length > 0;
  const aiInputText = splitLoreOffload
    ? cleanRaw.slice(0, loreSectionStart).trim()
    : cleanRaw.slice(0, 120000);

  onStatus?.(
    splitLoreOffload
      ? `检测到超长卡（${cleanRaw.length.toLocaleString()} 字），已分离 ${offlineBaseline.lorebooks.length} 条世界书并调用 ${targetModel} 适配核心设定…`
      : `正在调用 ${targetModel} 执行 FurryBar → AT 拆解与格式适配…`
  );

  let acc = "";
  const res = await streamChatCompletion(
    runPreset,
    [
      { role: "system", content: sysPrompt },
      {
        role: "user",
        content: `请将以下从 FurryBar 复制的原始内容无损拆解并适配为 Atelier Tavern 标准 JSON 格式：\n\n${aiInputText}`,
      },
    ],
    {
      onDelta: (d) => {
        acc += d;
        onProgress?.(acc.length);
      },
      onThinkingDelta: () => {},
    },
    signal,
    { priceTable }
  );

  const usage = await resolveToolUsageWithReconcile(
    runPreset,
    res,
    priceTable,
    `${sysPrompt}\n${aiInputText}`
  );

  const parsed = extractJsonObject((res.content || acc).trim());
  if (!parsed) {
    return {
      ...offlineBaseline,
      usage,
      summaryNote:
        "所选模型未返回标准 JSON，已自动切换本地离线规则引擎完成无损拆解，你可以直接预览入库并微调！",
    };
  }

  const str = (k: string, fallback = ""): string =>
    typeof parsed[k] === "string" && (parsed[k] as string).trim()
      ? (parsed[k] as string).trim()
      : fallback;

  const rawLorebooks = Array.isArray(parsed.lorebooks)
    ? (parsed.lorebooks as Array<Record<string, unknown>>)
        .map((x) => {
          const title = typeof x?.title === "string" ? x.title.trim() : "";
          const content = typeof x?.content === "string" ? x.content.trim() : "";
          if (!title || !content) return null;
          const keys = Array.isArray(x.keys)
            ? x.keys.map((k) => String(k).trim()).filter(Boolean)
            : [title];
          return {
            title,
            keys: keys.length ? keys : [title],
            content,
            constant: typeof x.constant === "boolean" ? x.constant : true,
          };
        })
        .filter(Boolean) as FbMigratedLorebookSeed[]
    : [];

  const tags = Array.isArray(parsed.tags)
    ? Array.from(
        new Set(
          ["Furry", "FB迁移", ...parsed.tags.map((t) => String(t).trim()).filter(Boolean)]
        )
      )
    : offlineBaseline.tags;

  // Anti-shrinkage lossless guard: never let an AI silently summarize away a long verbatim field!
  const pickLossless = (k: string, offlineVal: string): string => {
    const aiVal = str(k, "");
    if (!aiVal) return offlineVal;
    if (offlineVal.length >= 200 && aiVal.length < offlineVal.length * 0.65) {
      return offlineVal;
    }
    return aiVal;
  };

  // Merge lorebooks without losing any offline-parsed entries on ultra-long cards
  let mergedLorebooks = rawLorebooks;
  if (splitLoreOffload || offlineBaseline.lorebooks.length > rawLorebooks.length) {
    const seenTitles = new Set(rawLorebooks.map((l) => l.title.trim().toLowerCase()));
    mergedLorebooks = [
      ...rawLorebooks,
      ...offlineBaseline.lorebooks.filter(
        (l) => !seenTitles.has(l.title.trim().toLowerCase())
      ),
    ];
  }

  return {
    name: str("name", offlineBaseline.name),
    cardKind: parsed.cardKind === "world" ? "world" : "character",
    species: str("species", offlineBaseline.species),
    tagline: str("tagline", offlineBaseline.tagline),
    description: pickLossless("description", offlineBaseline.description),
    personality: str("personality", offlineBaseline.personality),
    scenario: str("scenario", offlineBaseline.scenario),
    firstMes: pickLossless("firstMes", offlineBaseline.firstMes),
    freeModeRules: pickLossless("freeModeRules", offlineBaseline.freeModeRules),
    responseFormat: pickLossless("responseFormat", offlineBaseline.responseFormat),
    postHistoryInstructions: str(
      "postHistoryInstructions",
      offlineBaseline.postHistoryInstructions
    ),
    tags,
    lorebooks: mergedLorebooks,
    summaryNote: str(
      "summaryNote",
      `已通过 ${targetModel} 完成 FurryBar → AT 格式适配（保留 ${mergedLorebooks.length} 条世界书）。`
    ),
    method: "ai",
    usage,
  };
}

export function buildCardAndLorebooksFromMigration(
  draft: FbMigrationDraft,
  workshopTag?: string
): { card: CharacterCard; lorebooks: LorebookEntry[] } {
  const now = Date.now();
  const cardId = makeId("card");
  const cleanWorkshopTag = (workshopTag || "atelier-furry").replace(/^#/, "").trim();
  const mergedTags = Array.from(
    new Set([
      "Furry",
      "FB迁移",
      ...(draft.tags || []),
      ...(cleanWorkshopTag ? [cleanWorkshopTag] : []),
    ])
  ).filter((t) => t !== ATELIER_WORKSHOP_MARKER_TAG);

  const card: CharacterCard = {
    id: cardId,
    name: draft.name.trim() || "FB 迁移角色卡",
    cardKind: draft.cardKind || "character",
    species: draft.species || "兽人",
    gender: "any",
    tagline: draft.tagline || "",
    description: draft.description || "",
    personality: draft.personality || "",
    scenario: draft.scenario || "",
    firstMes: draft.firstMes || "",
    alternateGreetings: [],
    mesExample: "",
    systemPrompt: "",
    postHistoryInstructions: draft.postHistoryInstructions || "",
    responseFormat: draft.responseFormat || "",
    freeModeRules: draft.freeModeRules || "",
    storylines: [],
    creatorNotes: draft.tagline || "由 FurryBar 快速迁移适配",
    tags: mergedTags,
    creator: "FB-Migrated",
    characterVersion: "1.0",
    spec: "chara_card_v3",
    assets: [],
    englishLosslessCn: false,
    createdAt: now,
    updatedAt: now,
  };

  const lorebooks: LorebookEntry[] = (draft.lorebooks || []).map((lb, idx) => ({
    id: makeId("lb"),
    cardId,
    title: lb.title,
    content: lb.content,
    mode: lb.constant ? "constant" : "keyword",
    keys: lb.keys.length ? lb.keys : [lb.title],
    useRegex: false,
    caseSensitive: false,
    scanDepth: 4,
    order: 100 - idx,
    position: "before_char",
    depth: 2,
    role: "system",
    sticky: 0,
    cooldown: 0,
    enabled: true,
    updatedAt: now,
  }));

  return { card, lorebooks };
}
