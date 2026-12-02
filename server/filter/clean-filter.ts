import type { DiscoverFilterConfig, UnifiedCardItem } from "../adapters/types";
import {
  computeAnthroTagBoost,
  computeAsianKemonoAffinity,
  craftTierMeetsMin,
  gradeCardCraft,
  isWesternCartoonOrKemonomimi,
} from "../../src/engine/craft-grader";

export const GENRE_KEYWORDS: Record<string, string[]> = {
  RPG: ["rpg", "adventure", "quest", "system", "stats", "game", "litrpg", "dungeon", "d&d", "冒险", "跑团"],
  世界观: ["world", "lore", "lorebook", "worldbuilding", "kingdom", "empire", "chronicle", "世界观", "设定"],
  悬疑推理: ["mystery", "detective", "noir", "thriller", "crime", "investigation", "horror", "悬疑", "推理", "侦探"],
  奇幻: ["fantasy", "magic", "mage", "dragon", "medieval", "isekai", "奇幻", "魔法", "异世界"],
  科幻: ["sci-fi", "scifi", "cyberpunk", "space", "mecha", "futuristic", "dystopian", "protogen", "科幻", "赛博"],
  群像: ["multiple", "multiple-characters", "ensemble", "cast", "group", "party", "academy", "guild", "faction", "群像", "多角色"],
  "龙/鳞兽": ["dragon", "scalie", "kobold", "lizard", "lizardfolk", "argonian", "wyvern", "drake", "reptile", "shark", "龙", "鳞兽"],
};

const FURRY_STRONG_TAGS = new Set([
  "furry",
  "anthro",
  "anthropomorphic",
  "kemono",
  "scalie",
  "avian",
  "werewolf",
  "beastkin",
  "beastman",
  "tabaxi",
  "khajiit",
  "argonian",
  "kobold",
  "protogen",
  "sergal",
  "avali",
  "gnoll",
  "wickerbeast",
  "lucario",
  "pokemon",
  "兽人",
  "福瑞",
]);

const FURRY_BODY_KEYWORDS = [
  "furry",
  "anthro",
  "anthropomorphic",
  "kemono",
  "scalie",
  "avian",
  "wolf",
  "werewolf",
  "fox",
  "vulpine",
  "canine",
  "feline",
  "lynx",
  "tiger",
  "lion",
  "leopard",
  "panther",
  "snow leopard",
  "hyena",
  "otter",
  "badger",
  "raccoon",
  "ferret",
  "bear",
  "deer",
  "stag",
  "rabbit",
  "bunny",
  "hare",
  "dragon",
  "kobold",
  "lizardfolk",
  "shark",
  "protogen",
  "sergal",
  "tabaxi",
  "khajiit",
  "lucario",
  "kitsune",
  "muzzle",
  "snout",
  "paws",
  "furred",
  "fur coat",
  "tufted ears",
  "bushy tail",
  "兽人",
  "福瑞",
  "兽耳",
  "兽尾",
  "毛绒",
  "狼人",
  "狐人",
  "猫兽人",
  "龙兽人",
];

/**
 * Anti-Kemonomimi / Anti-"套皮" (fake furry / human-with-ears / fandom humanoids) rejection rules.
 * Directly solves human anime girls with animal ears (catgirl, magical girl, demihuman, etc.)
 * or non-furry fandom bots (Helluva Boss imps, human vampires, etc.) slipping through loose #Furry tags.
 */
const FAKE_FURRY_TAGS = new Set([
  "catgirl",
  "catboy",
  "foxgirl",
  "foxboy",
  "wolfgirl",
  "wolfboy",
  "bunnygirl",
  "bunnyboy",
  "doggirl",
  "dogboy",
  "neko",
  "nekomimi",
  "kemonomimi",
  "kitsunemimi",
  "inumimi",
  "usagimimi",
  "demihuman",
  "demi-human",
  "half-human",
  "humanoid",
  "human",
  "real person",
  "magical girl",
  "magical-girl",
  "succubus",
  "vampire",
  "elf",
  "goth",
  "yandere",
  "hazbin hotel",
  "helluva boss",
  "imp",
]);

const FAKE_FURRY_TEXT_PATTERNS: RegExp[] = [
  /\b(?:catgirl|catboy|foxgirl|foxboy|wolfgirl|wolfboy|bunnygirl|nekomimi|kemonomimi|demi-?human|magical\s+girl|anime\s+girl)\b/i,
  /\b(?:helluva\s+boss|hazbin\s+hotel|dandy'?s\s+world)\b/i,
  /\bhuman\s+(?:with|wearing)\s+(?:animal|cat|fox|wolf|bunny|rabbit)\s+ears\b/i,
  /(?:猫耳娘|狐耳娘|兔耳娘|兽耳娘|亚人少女|半兽人少女|人类少女)/,
];

const TRUE_ANTHRO_ANATOMY_RE =
  /\b(?:anthro|anthropomorphic|furred|fur\s+coat|covered\s+in\s+fur|muzzle|snout|paws|clawed|furry|scalie|avian|khajiit|tabaxi|argonian|protogen|sergal|renamon|lucario|kobold|werewolf|kitsune|wolf\s+anthro|fox\s+anthro|dragon\s+anthro|potoroo|feline\s+captain)\b|兽人|福瑞|兽吻|毛茸茸|浑身覆毛|全兽/i;

function isFurryCard(item: UnifiedCardItem): boolean {
  const lowerTags = item.tags.map((t) => t.trim().toLowerCase());
  const text = `${item.name}\n${item.tagline}\n${item.description}\n${item.firstMesPreview}\n${lowerTags.join(" ")}`;
  const lowerText = text.toLowerCase();

  // 1. Hard reject fake-furry / kemonomimi / catgirl / non-furry fandom cards
  const hitsFakeTag = lowerTags.some((t) => FAKE_FURRY_TAGS.has(t));
  const hitsFakeText = FAKE_FURRY_TEXT_PATTERNS.some((re) => re.test(text));
  if (hitsFakeTag || hitsFakeText) {
    // Only rescue if the card explicitly has true full-body anthro anatomy AND is NOT tagged catgirl/kemonomimi/helluva
    const strictlyFake =
      lowerTags.some((t) =>
        [
          "catgirl",
          "catboy",
          "foxgirl",
          "wolfgirl",
          "bunnygirl",
          "nekomimi",
          "kemonomimi",
          "magical girl",
          "helluva boss",
          "hazbin hotel",
          "human",
        ].includes(t)
      ) || /\b(?:helluva\s+boss|hazbin\s+hotel|magical\s+girl|catgirl|kemonomimi|nekomimi)\b/i.test(text);
    if (strictlyFake) return false;
    if (!TRUE_ANTHRO_ANATOMY_RE.test(text)) return false;
  }

  // 2. Strong Furry tag check
  const hasStrongFurryTag = lowerTags.some((t) => FURRY_STRONG_TAGS.has(t));
  if (hasStrongFurryTag) return true;

  // 3. Body keyword fallback
  for (const kw of FURRY_BODY_KEYWORDS) {
    if (/^[a-z0-9\s-]+$/i.test(kw)) {
      const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(kw)}(?![a-z0-9])`, "i");
      if (re.test(lowerText)) return true;
    } else if (lowerText.includes(kw)) {
      return true;
    }
  }
  return false;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hitsBlacklist(item: UnifiedCardItem, blacklist: string[]): boolean {
  const haystack = [
    item.name,
    item.tagline,
    item.description,
    item.firstMesPreview,
    item.tags.join(" "),
  ]
    .join("\n")
    .toLowerCase();

  for (const rawWord of blacklist) {
    const word = rawWord.trim().toLowerCase();
    if (!word) continue;
    const isAsciiWord = /^[a-z0-9-]+$/i.test(word);
    if (isAsciiWord) {
      const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(word)}(?![a-z0-9])`, "i");
      if (re.test(haystack)) return true;
    } else if (haystack.includes(word)) {
      return true;
    }
  }
  return false;
}

export function detectEnglishLikely(item: UnifiedCardItem): boolean {
  const text = `${item.description}\n${item.firstMesPreview}\n${item.tagline}`;
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  return latin >= 40 && cjk / Math.max(1, cjk + latin) < 0.12;
}

export interface CleanPipelineResult {
  items: UnifiedCardItem[];
  filteredOutCount: number;
}

/**
 * Mandatory server-side net-cleaning & quality gate.
 * Unqualified or blacklisted cards are strictly dropped before leaving the backend.
 */
export const SPECIES_KEYWORDS: Record<string, string[]> = {
  犬科: ["wolf", "werewolf", "canine", "dog", "husky", "coyote", "jackal", "shiba", "hound", "lucario", "狼", "犬", "狗"],
  猫科: ["cat", "feline", "tiger", "lion", "leopard", "snow leopard", "lynx", "panther", "cheetah", "tabaxi", "khajiit", "猫", "虎", "狮", "豹"],
  狐族: ["fox", "vulpine", "kitsune", "fennec", "silver fox", "狐"],
  "龙/鳞兽": ["dragon", "scalie", "kobold", "lizard", "lizardfolk", "argonian", "wyvern", "drake", "shark", "reptile", "龙", "鳞兽", "鲨"],
  熊科: ["bear", "panda", "grizzly", "polar bear", "熊"],
  "兔/鹿/其他": ["rabbit", "bunny", "hare", "deer", "stag", "otter", "hyena", "raccoon", "badger", "avian", "griffin", "bird", "protogen", "兔", "鹿", "水獭", "鬣狗", "狮鹫"],
};

export function runCleanFilterPipeline(
  rawItems: UnifiedCardItem[],
  config: DiscoverFilterConfig,
  options: {
    requireLorebook: boolean;
    requireFurryOnly?: boolean;
    styleStandard?: "asian_kemono" | "all_furry";
    minCraftTier?: "all" | "S" | "A" | "B";
    preferNsfw?: boolean;
    onlyNsfw?: boolean;
    genre?: string;
    species?: string;
    gender?: string;
    language?: string;
    sort: "depth" | "popular" | "latest" | "random";
  }
): CleanPipelineResult {
  const dedup = new Map<string, UnifiedCardItem>();
  for (const item of rawItems) {
    const key = `${item.source}:${item.remoteId}`;
    if (!dedup.has(key)) dedup.set(key, item);
  }

  const furryOnly = options.requireFurryOnly ?? config.requireFurryOnly;
  const styleStandard = options.styleStandard || "all_furry";
  const minCraftTier = options.minCraftTier || "all";
  let filteredOutCount = 0;
  const clean: UnifiedCardItem[] = [];

  for (const item of dedup.values()) {
    if (config.blockNsfw && item.nsfw) {
      filteredOutCount++;
      continue;
    }

    if (furryOnly && !isFurryCard(item)) {
      filteredOutCount++;
      continue;
    }

    if (furryOnly && styleStandard === "asian_kemono" && isWesternCartoonOrKemonomimi(item)) {
      filteredOutCount++;
      continue;
    }

    if (item.tokenCount < config.minTokens) {
      filteredOutCount++;
      continue;
    }
    if (item.firstMesLength < config.minFirstMesLength) {
      filteredOutCount++;
      continue;
    }

    if (options.requireLorebook && !item.hasLorebook) {
      filteredOutCount++;
      continue;
    }

    if (hitsBlacklist(item, config.blacklist)) {
      filteredOutCount++;
      continue;
    }

    if (minCraftTier !== "all") {
      const grade = gradeCardCraft(item);
      if (!craftTierMeetsMin(grade.tier, minCraftTier)) {
        filteredOutCount++;
        continue;
      }
    }

    const fullText = `${item.name} ${item.tags.join(" ")} ${item.tagline} ${item.description}`.toLowerCase();

    if (options.genre && GENRE_KEYWORDS[options.genre]) {
      if (!GENRE_KEYWORDS[options.genre].some((gw) => fullText.includes(gw))) {
        continue;
      }
    }

    if (options.species && SPECIES_KEYWORDS[options.species]) {
      if (!SPECIES_KEYWORDS[options.species].some((sw) => fullText.includes(sw))) {
        continue;
      }
    }

    if (options.gender && options.gender !== "all") {
      const lowerTags = item.tags.map((t) => t.toLowerCase());
      if (options.gender === "male" && !lowerTags.some((t) => t === "male" || t === "男")) {
        continue;
      }
      if (options.gender === "female" && !lowerTags.some((t) => t === "female" || t === "女")) {
        continue;
      }
    }

    const isEn = detectEnglishLikely(item);
    if (options.language === "zh" && isEn) continue;
    if (options.language === "en" && !isEn) continue;

    const isExplicitSfw = /\(\s*sfw\s*\)|\bsfw\s+only\b/i.test(`${item.name} ${item.tagline}`);
    const adultSignal =
      !isExplicitSfw &&
      (Boolean(item.nsfw) ||
        item.tags.some((t) =>
          /^(?:nsfw|nsfl|smut|erotica|explicit|lewd|bdsm|fetish|bara|18\+|hentai|erp|breeding|knotting|non-?con|dub-?con)$/i.test(
            t.trim()
          )
        ) ||
        /\b(?:nsfw|smut|erotica|lewd|bdsm|fetish|bara|hentai|knotting)\b|(?:肉文|调教|发情|涩涩|重口|成人向)/i.test(
          `${item.name} ${item.tagline}`
        ));

    if (config.blockNsfw && adultSignal) {
      filteredOutCount++;
      continue;
    }
    if (options.onlyNsfw && !adultSignal) {
      filteredOutCount++;
      continue;
    }

    clean.push({
      ...item,
      nsfw: adultSignal,
      isEnglishLikely: isEn,
      safetyReport: {
        nsfwFlag: adultSignal,
        passedBlacklist: true,
        passedQualityGate: true,
      },
    });
  }

  if (options.sort === "random") {
    for (let i = clean.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [clean[i], clean[j]] = [clean[j], clean[i]];
    }
  } else {
    const nsfwBoost = (item: UnifiedCardItem): number => {
      if (!options.preferNsfw) return 0;
      return item.nsfw || item.safetyReport?.nsfwFlag ? 48 : 0;
    };

    clean.sort((a, b) => {
      if (options.sort === "popular") {
        const popA = (a.likes || 0) + computeAnthroTagBoost(a) * 4 + nsfwBoost(a) * 20;
        const popB = (b.likes || 0) + computeAnthroTagBoost(b) * 4 + nsfwBoost(b) * 20;
        return popB - popA || b.tokenCount - a.tokenCount;
      }
      if (options.sort === "latest") {
        const tb = b.updatedAt ? Date.parse(b.updatedAt) : 0;
        const ta = a.updatedAt ? Date.parse(a.updatedAt) : 0;
        return tb - ta || b.tokenCount - a.tokenCount;
      }
      const gradeA = gradeCardCraft(a);
      const gradeB = gradeCardCraft(b);
      const affA =
        (styleStandard === "asian_kemono"
          ? computeAsianKemonoAffinity(a)
          : computeAnthroTagBoost(a)) + nsfwBoost(a);
      const affB =
        (styleStandard === "asian_kemono"
          ? computeAsianKemonoAffinity(b)
          : computeAnthroTagBoost(b)) + nsfwBoost(b);
      return gradeB.score + affB - (gradeA.score + affA) || b.tokenCount - a.tokenCount;
    });
  }

  return { items: clean, filteredOutCount };
}
