import type {
  ApiPreset,
  CardAiAuditEntry,
  DiscoverCardItem,
  SmallModelHelperConfig,
} from "../types/models";
import {
  postSmallModelChatJson,
  translateBatchFreeEnToZh,
} from "./platform-http";
import { isWesternCartoonOrKemonomimi } from "./craft-grader";

export const DEFAULT_SMALL_MODEL_CONFIG: SmallModelHelperConfig = {
  mode: "auto",
  autoTranslateZh:
    typeof navigator !== "undefined"
      ? /^zh/i.test(navigator.language || "zh-CN")
      : true,
  strictAntiFakeFurry: true,
  styleStandard: "asian_kemono",
  minCraftTier: "A",
  localBaseUrl: "http://127.0.0.1:11434/v1",
  localModel: "qwen2.5:1.5b",
  openRouterSmallModel: "google/gemini-2.5-flash-lite",
};

const CACHE_KEY = "atelier_card_ai_audit_cache_v2";

// Instant 0ms Chinese tag dictionary for common Furry & Tavern tags
const TAG_ZH_DICT: Record<string, string> = {
  furry: "福瑞",
  anthro: "兽人",
  anthropomorphic: "拟人兽",
  kemono: "日系兽人",
  scalie: "鳞兽",
  avian: "羽兽",
  wolf: "狼",
  werewolf: "狼人",
  fox: "狐",
  kitsune: "九尾狐",
  dragon: "龙",
  cat: "猫",
  feline: "猫科",
  canine: "犬科",
  tiger: "虎",
  lion: "狮",
  bear: "熊",
  shark: "鲨",
  otter: "水獭",
  rabbit: "兔",
  bunny: "兔",
  deer: "鹿",
  hyena: "鬣狗",
  kobold: "狗头人",
  protogen: "电子兽",
  sergal: "鲨头兽",
  khajiit: "虎人",
  tabaxi: "猫人",
  argonian: "蜥蜴人",
  lucario: "路卡利欧",
  renamon: "妖狐兽",
  pokemon: "宝可梦",
  "non-human": "非人",
  monster: "魔物",
  anypov: "全视角",
  malepov: "男主视角",
  femalepov: "女主视角",
  male: "男",
  female: "女",
  nonbinary: "无性别",
  third: "第三人称",
  first: "第一人称",
  original: "原创",
  oc: "原创OC",
  fantasy: "奇幻",
  "sci-fi": "科幻",
  scifi: "科幻",
  modern: "现代",
  medieval: "中世纪",
  steampunk: "蒸汽朋克",
  cyberpunk: "赛博朋克",
  isekai: "异世界",
  rpg: "跑团RPG",
  adventure: "冒险",
  action: "动作",
  mystery: "悬疑",
  detective: "侦探",
  horror: "惊悚",
  romance: "恋爱",
  drama: "剧情",
  comedy: "喜剧",
  "slice-of-life": "日常",
  fluff: "温馨甜宠",
  angst: "虐心",
  "slow-burn": "慢热",
  "slow burn": "慢热",
  supernatural: "超自然",
  magic: "魔法",
  lorebook: "世界书",
  world: "世界观",
  worldbuilding: "大世界",
  multiple: "群像",
  "multiple-characters": "多角色",
  english: "英文",
  chinese: "中文",
  sfw: "全年龄",
  friendly: "友善",
  shy: "害羞",
  tsundere: "傲娇",
  dandere: "内向",
  deredere: "热情",
  wholesome: "治愈",
  mentor: "导师",
  guard: "守卫",
  knight: "骑士",
  mercenary: "佣兵",
  pirate: "海盗",
  captain: "船长",
  artist: "画师",
  student: "学生",
  barista: "咖啡师",
  boss: "上司",
  roommate: "室友",
  "best_friend": "挚友",
  "game character": "游戏角色",
  "video-game": "游戏",
  anime: "二次元",
};

export function translateTagToZh(tag: string, enabled: boolean): string {
  if (!enabled) return tag;
  const clean = tag.trim();
  const hit = TAG_ZH_DICT[clean.toLowerCase()];
  return hit ? hit : clean;
}

export function isMostlyChinese(text: string): boolean {
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  return cjk >= 3 && cjk / Math.max(1, cjk + latin) >= 0.3;
}

/**
 * Local Chinese Tokenizer & Search Expander for Furry roleplay queries:
 * Segments compound Chinese search input into English species/genre tokens + negative filters.
 * Example: "高冷白狼佣兵 不要猫耳" -> query: "white wolf mercenary stoic", excludes: ["catgirl"]
 */
const ZH_TOKEN_MAP: Array<[string, string]> = [
  ["银狐", "silver fox"],
  ["白狐", "white fox"],
  ["九尾狐", "kitsune"],
  ["狐狸", "fox"],
  ["白狼", "white wolf"],
  ["灰狼", "gray wolf"],
  ["黑狼", "black wolf"],
  ["狼人", "werewolf"],
  ["巨龙", "dragon"],
  ["鳞兽", "scalie"],
  ["雪豹", "snow leopard"],
  ["黑豹", "panther"],
  ["白虎", "white tiger"],
  ["老虎", "tiger"],
  ["狮子", "lion"],
  ["北极熊", "polar bear"],
  ["棕熊", "bear"],
  ["熊猫", "panda"],
  ["水獭", "otter"],
  ["鲨鱼", "shark"],
  ["鬣狗", "hyena"],
  ["狮鹫", "griffin"],
  ["兔子", "rabbit"],
  ["小鹿", "deer"],
  ["电子兽", "protogen"],
  ["狗头人", "kobold"],
  ["蒸汽朋克", "steampunk"],
  ["赛博朋克", "cyberpunk"],
  ["异世界", "isekai"],
  ["中世纪", "medieval"],
  ["世界观", "world"],
  ["大世界", "world"],
  ["悬疑", "mystery"],
  ["推理", "detective"],
  ["侦探", "detective"],
  ["奇幻", "fantasy"],
  ["魔法", "magic"],
  ["科幻", "sci-fi"],
  ["佣兵", "mercenary"],
  ["骑士", "knight"],
  ["船长", "captain"],
  ["海盗", "pirate"],
  ["警官", "officer"],
  ["医生", "doctor"],
  ["教授", "professor"],
  ["学院", "academy"],
  ["高冷", "stoic"],
  ["温柔", "gentle"],
  ["傲娇", "tsundere"],
  ["强壮", "muscular"],
  ["害羞", "shy"],
  ["日常", "slice of life"],
  ["冒险", "adventure"],
  ["群像", "multiple"],
  ["猫耳", "catgirl"],
  ["兽耳", "kemonomimi"],
  ["狼", "wolf"],
  ["狐", "fox"],
  ["龙", "dragon"],
  ["虎", "tiger"],
  ["狮", "lion"],
  ["豹", "leopard"],
  ["猫", "cat"],
  ["熊", "bear"],
  ["犬", "canine"],
  ["狗", "dog"],
  ["兔", "rabbit"],
  ["鹿", "deer"],
  ["鲨", "shark"],
  ["兽人", ""],
  ["福瑞", ""],
];

export interface TokenizedQueryResult {
  englishQuery: string;
  tokens: string[];
  excludeTerms: string[];
}

export function tokenizeChineseFurryQuery(rawQuery: string): TokenizedQueryResult {
  const raw = rawQuery.trim();
  if (!raw) return { englishQuery: "", tokens: [], excludeTerms: [] };

  // Extract negative phrases like "不要xxx" / "排除xxx" / "-xxx"
  const excludeTerms: string[] = [];
  let positivePart = raw.replace(/(?:不要|排除|过滤|非(?!常))\s*([^\s,，。]+)/g, (_m, term: string) => {
    const mapped = mapSegmentToEn(term);
    if (mapped) excludeTerms.push(mapped);
    excludeTerms.push(term.toLowerCase());
    return " ";
  });
  positivePart = positivePart.replace(/-([a-zA-Z0-9_-]+)/g, (_m, term: string) => {
    excludeTerms.push(term.toLowerCase());
    return " ";
  });

  const tokens: string[] = [];
  let remaining = positivePart;

  // Greedy longest-match Chinese tokenization
  for (const [zh, en] of ZH_TOKEN_MAP) {
    if (remaining.includes(zh)) {
      if (en && !tokens.includes(en)) tokens.push(en);
      remaining = remaining.split(zh).join(" ");
    }
  }

  // Keep any original English words
  const asciiWords = remaining.match(/[a-zA-Z0-9_-]{2,}/g) || [];
  for (const w of asciiWords) {
    if (!tokens.includes(w.toLowerCase())) tokens.push(w.toLowerCase());
  }

  return {
    englishQuery: tokens.join(" ").trim(),
    tokens,
    excludeTerms: Array.from(new Set(excludeTerms)),
  };
}

function mapSegmentToEn(seg: string): string {
  for (const [zh, en] of ZH_TOKEN_MAP) {
    if (seg.includes(zh) && en) return en;
  }
  return seg.toLowerCase();
}

export function loadAiAuditCache(): Record<string, CardAiAuditEntry> {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, CardAiAuditEntry>;
  } catch {
    return {};
  }
}

export function saveAiAuditCache(map: Record<string, CardAiAuditEntry>): void {
  try {
    const entries = Object.entries(map);
    const trimmed =
      entries.length > 500
        ? Object.fromEntries(
            entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt).slice(0, 450)
          )
        : map;
    localStorage.setItem(CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore quota errors
  }
}

/**
 * Local deterministic Anti-Fake-Furry (anti-kemonomimi / anti-套皮) heuristic auditor
 * used immediately or when no small LLM is configured.
 */
export function runHeuristicFurryAudit(
  item: DiscoverCardItem,
  styleStandard: "asian_kemono" | "all_furry" = "asian_kemono"
): {
  verdict: CardAiAuditEntry["verdict"];
  score: number;
  reasonZh: string;
} {
  const tagsL = item.tags.map((t) => t.trim().toLowerCase());
  const text = `${item.name}\n${item.tagline}\n${item.description}\n${item.firstMesPreview}\n${tagsL.join(" ")}`;

  const kemonomimiRe =
    /\b(?:catgirl|catboy|foxgirl|foxboy|wolfgirl|wolfboy|bunnygirl|doggirl|nekomimi|kemonomimi|demi-?human|magical\s+girl|anime\s+girl|human\s+(?:with|wearing)\s+\w+\s+ears)\b|(?:猫耳娘|狐耳娘|兔耳娘|兽耳娘|亚人少女)/i;
  const nonFurryFandomRe =
    /\b(?:helluva\s+boss|hazbin\s+hotel|dandy'?s\s+world|vampire\s+girl|human\s+princess|elf\s+girl)\b/i;
  const fullAnthroRe =
    /\b(?:anthro|anthropomorphic|furred|fur\s+coat|covered\s+in\s+fur|muzzle|snout|paws|clawed|scalie|avian|khajiit|tabaxi|argonian|protogen|sergal|renamon|lucario|kobold|werewolf|kitsune|potoroo|wolf|fox|dragon|tiger|lion|bear|otter|hyena|shark|griffin|feline|canine)\b|兽人|福瑞|兽吻|毛茸茸|全兽/i;

  if (
    tagsL.some((t) =>
      ["catgirl", "catboy", "foxgirl", "wolfgirl", "bunnygirl", "nekomimi", "kemonomimi", "magical girl", "demihuman", "demi-human"].includes(t)
    ) ||
    kemonomimiRe.test(text)
  ) {
    return {
      verdict: "fake_kemonomimi",
      score: 18,
      reasonZh: "套皮拦截：人类兽耳/亚人向（非纯兽人）",
    };
  }

  if (
    tagsL.some((t) => ["helluva boss", "hazbin hotel", "human", "real person"].includes(t)) ||
    nonFurryFandomRe.test(text)
  ) {
    return {
      verdict: "non_furry",
      score: 12,
      reasonZh: "非纯兽拦截：人类/非兽人同人设定",
    };
  }

  if (styleStandard === "asian_kemono" && isWesternCartoonOrKemonomimi(item)) {
    return {
      verdict: "non_furry",
      score: 26,
      reasonZh: "画风拦截：美式低龄卡通/日漫兽耳娘向",
    };
  }

  const hasAnthroTag = tagsL.some((t) =>
    ["furry", "anthro", "anthropomorphic", "scalie", "avian", "kemono", "protogen", "khajiit", "tabaxi"].includes(t)
  );
  const hasAnatomy = fullAnthroRe.test(text);

  if (hasAnthroTag && hasAnatomy) {
    return {
      verdict: "true_furry",
      score: 92,
      reasonZh: "纯正 Furry 兽人设定",
    };
  }
  if (hasAnatomy) {
    return {
      verdict: "true_furry",
      score: 80,
      reasonZh: "兽人/动物拟人设定通过",
    };
  }
  return {
    verdict: "non_furry",
    score: 35,
    reasonZh: "未检测到明确兽人形态描述",
  };
}

interface SmallModelBatchOutputItem {
  id: string;
  verdict?: string;
  score?: number;
  reasonZh?: string;
  nameZh?: string;
  taglineZh?: string;
}

function extractJsonArrayFromLlm(raw: string): SmallModelBatchOutputItem[] | null {
  const cleaned = raw
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return Array.isArray(parsed) ? (parsed as SmallModelBatchOutputItem[]) : null;
  } catch {
    return null;
  }
}

/** Whether a model checks the cards. Otherwise the built-in rules do. */
export function usesSmallModel(config: SmallModelHelperConfig, preset: ApiPreset | null): boolean {
  if (config.mode === "local_ollama") return true;
  return (
    config.mode !== "free_builtin" &&
    Boolean(preset?.apiKey.trim()) &&
    (preset?.protocol === "openrouter" || (preset?.baseUrl || "").toLowerCase().includes("openrouter.ai"))
  );
}

/** Cards whose translation was asked for since the start: a name that stays the same is not asked for again. */
const translationTried = new Set<string>();

/**
 * Unified Small-Model Pipeline:
 * Runs Semantic Anti-Fake-Furry Audit + Automatic EN->ZH Translation on a page of cards.
 * Uses:
 *   1. Local Ollama small model (if mode === "local_ollama" or reachable in "auto" on PC)
 *   2. Ultra-cheap fast small model via OpenRouter (if OpenRouter key exists)
 *   3. Zero-key fallback: strict heuristic Anti-Kemonomimi auditor + free EN->ZH batch translator
 */
export async function processCardsWithSmallModel(
  cards: DiscoverCardItem[],
  config: SmallModelHelperConfig,
  activeApiPreset: ApiPreset | null
): Promise<Record<string, CardAiAuditEntry>> {
  const cache = loadAiAuditCache();
  const result: Record<string, CardAiAuditEntry> = {};
  const missing: DiscoverCardItem[] = [];

  const useSmallModel = usesSmallModel(config, activeApiPreset);

  for (const c of cards) {
    const key = `${c.source}:${c.remoteId}`;
    const hit = cache[key];
    // Re-run if we previously only ran free_builtin and now an AI small model is available
    const canUpgradeToAi = hit?.engine === "free_builtin" && useSmallModel;
    // Seen while translation was off, or while the translator did not answer
    const untranslated =
      config.autoTranslateZh &&
      hit?.engine === "free_builtin" &&
      hit.nameZh === c.name &&
      !isMostlyChinese(c.name) &&
      !translationTried.has(key);
    if (hit && !canUpgradeToAi && !untranslated) {
      result[key] = hit;
    } else {
      missing.push(c);
    }
  }

  if (missing.length === 0) return result;

  // Determine active small model endpoint
  const useLocalOllama = config.mode === "local_ollama";

  if (useSmallModel) {
    const targetUrl = useLocalOllama
      ? `${config.localBaseUrl.replace(/\/+$/, "")}/chat/completions`
      : "https://openrouter.ai/api/v1/chat/completions";
    const headers: Record<string, string> = useLocalOllama
      ? { "Content-Type": "application/json" }
      : {
          "Content-Type": "application/json",
          Authorization: `Bearer ${activeApiPreset!.apiKey.trim()}`,
          "HTTP-Referer": "http://localhost:5173",
          "X-Title": "Atelier Tavern Small Auditor",
        };
    const modelId = useLocalOllama
      ? config.localModel.trim() || "qwen2.5:1.5b"
      : config.openRouterSmallModel.trim() || "qwen/qwen-2.5-7b-instruct";

    const compactPayload = missing.slice(0, 14).map((c) => ({
      id: `${c.source}:${c.remoteId}`,
      name: c.name,
      tags: c.tags.slice(0, 12),
      tagline: c.tagline.slice(0, 180),
      desc: c.description.slice(0, 260),
    }));

    const styleRule =
      (config.styleStandard || "asian_kemono") === "asian_kemono"
        ? `\n   - 审美标准（东亚/雄兽/Kemono 优先）：若卡片是美式低龄卡通同人（FNAF、Sonic、动物森友会、疯狂动物城、Undertale/Deltarune）或日漫萌系兽耳娘（如仙狐小姐 Senko、女仆猫娘、假小子老虎室友），一律判为 "non_furry" 或 "fake_kemonomimi" 并打分 ≤35！`
        : "";
    const sysPrompt = `你是严格的 Furry（兽人/福瑞）角色卡审核员与中文化译者。
逐条审查输入的英文/多语角色卡 JSON，按以下严苛标准输出 JSON 数组（不要输出任何 Markdown 或解释文字）：
1. verdict 只能是三者之一：
   - "true_furry"：真正的全身拟人化动物/兽人（Anthro/Furry/Kemono/Bara/Scalie/东方龙/狼/虎/狮/熊等有完整兽吻/毛发/鳞片/爪子的纯兽人）。
   - "fake_kemonomimi"：套皮人类！本质是人类长相仅长了猫耳/狐耳/兔耳/尾巴（如 catgirl、Senko、magical girl、demihuman、兽耳娘）。
   - "non_furry"：普通人类、人类恶魔/同人（如 Helluva Boss）、美式卡通低龄向或擦边低质。${styleRule}
2. score：0-100 的纯正兽人度打分（套皮/不符画风≤35，纯正东亚/雄兽/深剧情兽人≥80）。
3. reasonZh：8-16字简体中文审核结论（例如「纯正东方龙/狼兽人」「套皮拦截：仅戴狐耳的人类少女」）。
4. nameZh：自然地道的简体中文角色名（若原文已是中文则保留）。
5. taglineZh：自然流畅的简体中文一句话简介（20-55字，去翻译腔）。
输出格式严格为：[{"id":"...","verdict":"true_furry","score":92,"reasonZh":"...","nameZh":"...","taglineZh":"..."}]`;

    const rawReply = await postSmallModelChatJson(targetUrl, headers, {
      model: modelId,
      temperature: 0.1,
      max_tokens: 2200,
      stream: false,
      messages: [
        { role: "system", content: sysPrompt },
        { role: "user", content: JSON.stringify(compactPayload) },
      ],
    });

    const parsedArr = rawReply ? extractJsonArrayFromLlm(rawReply) : null;
    if (parsedArr && parsedArr.length > 0) {
      const now = Date.now();
      const engineTag = useLocalOllama ? "ollama" : "openrouter_small";
      for (const row of parsedArr) {
        if (!row?.id) continue;
        const orig = missing.find((m) => `${m.source}:${m.remoteId}` === row.id);
        if (!orig) continue;
        const v: CardAiAuditEntry["verdict"] =
          row.verdict === "fake_kemonomimi"
            ? "fake_kemonomimi"
            : row.verdict === "non_furry"
            ? "non_furry"
            : "true_furry";
        const entry: CardAiAuditEntry = {
          nameZh: String(row.nameZh || orig.name).trim(),
          taglineZh: String(row.taglineZh || orig.tagline).trim(),
          verdict: v,
          score: typeof row.score === "number" ? Math.max(0, Math.min(100, Math.round(row.score))) : v === "true_furry" ? 88 : 20,
          reasonZh: String(row.reasonZh || (v === "true_furry" ? "AI 鉴兽通过" : "AI 识别为非纯兽/套皮")).trim(),
          engine: engineTag,
          updatedAt: now,
        };
        result[row.id] = entry;
        cache[row.id] = entry;
      }
      saveAiAuditCache(cache);
      // Fill any leftover cards not returned by LLM via free fallback
      const stillMissing = missing.filter((m) => !result[`${m.source}:${m.remoteId}`]);
      if (stillMissing.length === 0) return result;
      missing.length = 0;
      missing.push(...stillMissing);
    }
  }

  // Zero-Key Built-in Fallback: Strict Anti-Kemonomimi Heuristic + Free Batch EN->ZH Translator
  const toTranslate: Array<{ id: string; text: string }> = [];
  for (const c of missing) {
    const key = `${c.source}:${c.remoteId}`;
    if (config.autoTranslateZh) {
      translationTried.add(key);
      if (!isMostlyChinese(c.name)) {
        toTranslate.push({ id: `${key}::name`, text: c.name });
      }
      if (c.tagline && !isMostlyChinese(c.tagline)) {
        toTranslate.push({ id: `${key}::tag`, text: c.tagline.slice(0, 220) });
      }
    }
  }

  const translatedMap =
    config.autoTranslateZh && toTranslate.length > 0
      ? await translateBatchFreeEnToZh(toTranslate)
      : {};

  const now = Date.now();
  const activeStyle = config.styleStandard || "asian_kemono";
  for (const c of missing) {
    const key = `${c.source}:${c.remoteId}`;
    const heur = runHeuristicFurryAudit(c, activeStyle);
    const entry: CardAiAuditEntry = {
      nameZh: translatedMap[`${key}::name`] || c.name,
      taglineZh: translatedMap[`${key}::tag`] || c.tagline,
      verdict: heur.verdict,
      score: heur.score,
      reasonZh: heur.reasonZh,
      engine: "free_builtin",
      updatedAt: now,
    };
    result[key] = entry;
    cache[key] = entry;
  }

  saveAiAuditCache(cache);
  return result;
}
