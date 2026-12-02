import type { DiscoverCardItem } from "../types/models";

export type CraftTier = "S" | "A" | "B" | "C";
export type FurryStyleStandard = "asian_kemono" | "all_furry";

export interface CraftGradeResult {
  tier: CraftTier;
  score: number;
  estChineseChars: number;
  tierLabel: string;
  charLabel: string;
  reasons: string[];
}

export function formatEstChars(chars: number): string {
  if (chars >= 10000) return `约 ${(chars / 10000).toFixed(1)} 万字`;
  if (chars >= 1000) return `约 ${(chars / 1000).toFixed(1)}k 字`;
  return `约 ${chars} 字`;
}

const DEPTH_PLOT_RE =
  /\b(?:worldbuilding|lorebook|kingdom|empire|faction|guild|chronicle|mystery|investigation|rpg|stats|system|quest|dungeon|campaign|storyline|arc|ancient|guardian|curse|prophecy|war|rebellion|academy|clan|tribe|dynasty|cultivation|martial|jianghu|steampunk|cyberpunk|multiple\s+characters)\b|世界观|大世界|主线|剧情|悬疑|阵营|王国|修仙|江湖|跑团|状态栏|规则/i;

const SHALLOW_SMALL_BOT_RE =
  /\b(?:quick\s+bot|chatter|one-?liner|looking\s+for\s+a\s+roommate|your\s+roommate|plists|ali:chat|just\s+for\s+fun|test\s+bot)\b/i;

/**
 * Quantitative Craft & Story Depth Grader ("精致度分级器")
 * Distinguishes 8,000+ char FurryBar-grade epic RPG/long-form cards (S / A)
 * from shallow 500-token casual small bots (C).
 */
export function gradeCardCraft(item: DiscoverCardItem): CraftGradeResult {
  const tokens = Math.max(0, Number(item.tokenCount) || 0);
  const estChineseChars = Math.round(tokens * 1.5);
  const firstMesLen = Math.max(0, Number(item.firstMesLength) || item.firstMesPreview?.length || 0);
  const fullText = `${item.name}\n${item.tagline}\n${item.description}\n${item.firstMesPreview}\n${(item.tags || []).join(" ")}`;

  let score = 0;
  const reasons: string[] = [];

  // 1. Setting Volume (up to 56 pts) — search APIs (Chub / CharacterTavern / Pygmalion)
  //    often omit full first_mes & lorebook metadata in list views, so volume must accurately
  //    separate 3,000~10,000+ Chinese-char epic cards from shallow <1,100-token small bots.
  if (tokens >= 5000) {
    score += 56;
    reasons.push("超长篇设定（≥7500字级）");
  } else if (tokens >= 3200) {
    score += 48;
    reasons.push("长篇设定（约5000字级）");
  } else if (tokens >= 2000) {
    score += 40;
    reasons.push("深度设定（≥3000字级）");
  } else if (tokens >= 1200) {
    score += 24;
    reasons.push("中等设定体量");
  } else {
    score += 8;
    reasons.push("体量偏轻");
  }

  // 2. Lorebook Thickness (up to 22 pts)
  if (item.hasLorebook) {
    score += 13;
    if ((item.lorebookCount || 0) >= 5) {
      score += 9;
      reasons.push(`厚世界书（${item.lorebookCount}条）`);
    } else {
      reasons.push("含世界书");
    }
  }

  // 3. Opening Narrative Density (up to 18 pts)
  if (firstMesLen >= 1200) {
    score += 18;
    reasons.push("长开场白铺陈");
  } else if (firstMesLen >= 500) {
    score += 12;
  } else if (firstMesLen >= 200) {
    score += 8;
  } else if (tokens >= 2000) {
    // Search-list summary omitted first_mes; grant neutral baseline proportional to volume
    score += 8;
  }

  // 4. Plot / World / RPG Structure Keywords (up to 16 pts)
  const plotMatches = fullText.match(new RegExp(DEPTH_PLOT_RE.source, "gi")) || [];
  const uniquePlotHits = new Set(plotMatches.map((m) => m.toLowerCase())).size;
  if (uniquePlotHits >= 4) {
    score += 16;
    reasons.push("强剧情/世界观结构");
  } else if (uniquePlotHits >= 2) {
    score += 11;
    reasons.push("具备剧情主线");
  } else if (uniquePlotHits >= 1) {
    score += 6;
  }

  // 5. Shallow casual bot penalty
  if (SHALLOW_SMALL_BOT_RE.test(fullText) && tokens < 2400 && !item.hasLorebook) {
    score -= 18;
    reasons.push("偏轻量闲聊向");
  }

  score = Math.max(5, Math.min(100, Math.round(score)));

  let tier: CraftTier = "C";
  let tierLabel = "C 级 · 轻量小卡";
  if (score >= 74 || (tokens >= 5000 && score >= 62)) {
    tier = "S";
    tierLabel = "S 级 · 典藏长篇";
  } else if (score >= 52 || (tokens >= 2100 && score >= 48)) {
    tier = "A";
    tierLabel = "A 级 · 深度剧情";
  } else if (score >= 34 || (tokens >= 1200 && score >= 30)) {
    tier = "B";
    tierLabel = "B 级 · 标准互动";
  }

  return {
    tier,
    score,
    estChineseChars,
    tierLabel,
    charLabel: formatEstChars(estChineseChars),
    reasons: reasons.slice(0, 3),
  };
}

export function craftTierMeetsMin(tier: CraftTier, minTier: "all" | CraftTier): boolean {
  if (minTier === "all") return true;
  const rank: Record<CraftTier, number> = { S: 4, A: 3, B: 2, C: 1 };
  return rank[tier] >= rank[minTier];
}

/**
 * Western cartoon / kids fandom / anime kemonomimi girl filter for "东亚/壮硕兽人优先" mode
 * (matches Kemono / Asian Bara / Eastern Dragon / Wolf / Tiger / FurryBar taste).
 */
const WESTERN_CARTOON_OR_FAKE_RE =
  /\b(?:senko|helpful\s+fox|animal\s+crossing|fnaf|glamrock|freddy|chica|sonic\s+the|tails\s+miles|blaze\s+the\s+cat|deltarune|undertale|helluva\s+boss|hazbin\s+hotel|my\s+little\s+pony|mlp|zootopia|crash\s+bandicoot|potoroo|spyro|ripto|dandy'?s\s+world|angel\s+hare|paw\s+patrol|bluey|catgirl|catboy|foxgirl|wolfgirl|bunnygirl|nekomimi|kemonomimi|magical\s+girl|tomboy\s+tigress|himedere|tsundere\s+girl|yandere\s+girl|high\s+school\s+girl)\b/i;

const FAKE_AUTHORS = new Set(["zootopiabest"]);

export function isWesternCartoonOrKemonomimi(item: DiscoverCardItem): boolean {
  if (FAKE_AUTHORS.has((item.author || "").trim().toLowerCase())) return true;
  const text = `${item.name}\n${item.tagline}\n${item.description}\n${(item.tags || []).join(" ")}`;
  return WESTERN_CARTOON_OR_FAKE_RE.test(text);
}

const ANTHRO_PRIORITY_TAGS = new Set([
  "anthro",
  "anthropomorphic",
  "kemono",
  "scalie",
  "bara",
  "beastman",
  "beastkin",
  "werewolf",
  "兽人",
  "福瑞",
  "拟人兽",
]);

/**
 * Checks whether a card explicitly carries Anthro / Kemono / Bara / Scalie tags
 * and returns a strong priority ranking boost so true Anthro cards appear first.
 */
export function hasAnthroPriorityTag(item: DiscoverCardItem): boolean {
  const tagsL = (item.tags || []).map((t) => t.trim().toLowerCase());
  return tagsL.some((t) => ANTHRO_PRIORITY_TAGS.has(t) || t.includes("anthro"));
}

export function computeAnthroTagBoost(item: DiscoverCardItem): number {
  const tagsL = (item.tags || []).map((t) => t.trim().toLowerCase());
  let boost = 0;
  if (tagsL.some((t) => t === "anthro" || t === "anthropomorphic" || t.includes("anthro"))) {
    boost += 48;
  } else if (tagsL.some((t) => ANTHRO_PRIORITY_TAGS.has(t))) {
    boost += 30;
  } else if (/\b(?:anthro|anthropomorphic|kemono|bara)\b|兽人/i.test(`${item.name} ${item.tagline}`)) {
    boost += 18;
  }
  return boost;
}

/**
 * Computes style affinity score for East-Asian / Kemono / Bara / Male Beastman / Epic Furry taste
 * (e.g., Eastern dragon, wolf, tiger, lion, bear, muscular/bara male anthro, serious fantasy/mystery).
 */
export function computeAsianKemonoAffinity(item: DiscoverCardItem): number {
  const tagsL = (item.tags || []).map((t) => t.toLowerCase());
  const text = `${item.name}\n${item.tagline}\n${item.description}\n${tagsL.join(" ")}`.toLowerCase();
  let bonus = computeAnthroTagBoost(item);

  if (/[\u4e00-\u9fff]/.test(text)) bonus += 35; // Chinese native Furry cards get top boost
  if (/\b(?:kemono|bara|muscular|buff|dilf|himbo|eastern\s+dragon|lung|beastman|beastkin|demon\s+wolf|werewolf)\b/.test(text)) {
    bonus += 30;
  }
  if (tagsL.includes("male") && !tagsL.includes("female")) {
    bonus += 18;
  }
  if (/\b(?:dragon|wolf|tiger|lion|bear|leopard|panther|shark|fox|kitsune|hyena|canine|bull|boar)\b/.test(text)) {
    bonus += 14;
  }
  if (/\b(?:fantasy|mystery|adventure|rpg|world|guardian|warrior|general|knight|emperor|martial|ancient)\b/.test(text)) {
    bonus += 12;
  }
  // Light penalty for cute/slice-of-life western female mascot cards in asian_kemono mode
  if (tagsL.includes("female") && !tagsL.includes("male") && /\b(?:cute|roommate|barista|tomboy|chatter)\b/.test(text)) {
    bonus -= 20;
  }
  return bonus;
}
