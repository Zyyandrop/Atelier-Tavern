import type { ContentRating, IntimacyPacing } from "../types/models";

export interface ContentRatingOption {
  id: ContentRating;
  shortLabel: string;
  label: string;
  desc: string;
  caution?: boolean;
}

export interface IntimacyPacingOption {
  id: IntimacyPacing;
  shortLabel: string;
  label: string;
  labelEn: string;
  sub: string;
  desc: string;
}

export const CONTENT_RATING_OPTIONS: ContentRatingOption[] = [
  {
    id: "12+",
    shortLabel: "12+",
    label: "12+ · 纯净全年龄",
    desc: "禁止任何性暗示与擦边内容，专注纯粹剧情、冒险与日常互动。",
  },
  {
    id: "16+",
    shortLabel: "16+",
    label: "16+ · 情感轻暧昧",
    desc: "允许少量浪漫张力与含蓄情感暗示，避免直接露骨描写。",
  },
  {
    id: "18+",
    shortLabel: "18+",
    label: "18+ · 成人吃肉（防踩雷）",
    desc: "放行正常成年人亲密与肉向卡，同时通过「18+ 防踩雷清单」精准过滤血腥/猎奇/重口雷点。",
  },
  {
    id: "18+_intense",
    shortLabel: "18+ 慎选",
    label: "18+ 慎选 · 全面无过滤",
    desc: "关闭广场防踩雷清单，全面放开成年人高张力剧情与直接感官描写。",
    caution: true,
  },
];

export const INTIMACY_PACING_OPTIONS: IntimacyPacingOption[] = [
  {
    id: "slow_burn",
    shortLabel: "慢热拉扯",
    label: "慢热拉扯",
    labelEn: "Slow burn",
    sub: "克制蓄力",
    desc: "注重眼神、呼吸与情绪铺垫，循序渐进不急于一步到位。",
  },
  {
    id: "natural",
    shortLabel: "自然顺推",
    label: "自然推进",
    labelEn: "Natural progression",
    sub: "顺势升温",
    desc: "顺应剧情与你的互动信号自然升温，不刻意打岔或回避。",
  },
  {
    id: "direct",
    shortLabel: "直球破冰",
    label: "直接推进",
    labelEn: "Direct progression",
    sub: "推荐 · 敢踩线",
    desc: "消除反复推拒和永远停在暧昧边缘的保守惯性；你发出亲密信号时角色主动承接并实质跨过临界点。",
  },
  {
    id: "unfiltered",
    shortLabel: "深度直写",
    label: "直写细节",
    labelEn: "Explicit detail",
    sub: "禁拉灯直出",
    desc: "面向成年人双方自愿场景：禁止拉灯跳到次日清晨、禁止说教回避，细腻直写体温、呼吸与兽人感官张力。",
  },
];

export const DEFAULT_LOCAL_NSFW_AVOID_LIST: string[] = [
  "nsfl",
  "gore",
  "guro",
  "scat",
  "watersports",
  "vore",
  "snuff",
  "non-con",
  "ryona",
  "mindbreak",
  "ntr",
  "netorare",
  "inflation",
  "血腥",
  "猎奇",
  "排泄",
  "吞食",
  "肉便器",
  "恶堕",
  "产卵",
];

/** Instant 0ms Chinese parenthetical explanations for English filter/avoid tags */
export const FILTER_TAG_ZH_HINTS: Record<string, string> = {
  nsfw: "成人向/色情",
  nsfl: "极度不适/猎奇重口",
  gore: "血腥/肢解",
  guro: "猎奇/残酷血腥",
  scat: "排泄物/重口",
  watersports: "尿液玩法",
  piss: "尿液玩法",
  vore: "吞食/生吞",
  snuff: "虐杀/致死",
  "non-con": "非自愿/强迫",
  noncon: "非自愿/强迫",
  "dub-con": "半强迫/存疑同意",
  dubcon: "半强迫/存疑同意",
  rape: "强暴/非自愿",
  ryona: "虐打/施暴",
  mindbreak: "精神崩溃/恶堕",
  "mind-break": "精神崩溃/恶堕",
  hypnosis: "催眠控制",
  brainwash: "洗脑控制",
  ntr: "牛头人/出轨绿帽",
  netorare: "牛头人/被夺爱",
  cuckold: "绿帽/出轨",
  inflation: "充气膨胀",
  hyper: "夸张巨大化",
  macro: "巨型化",
  micro: "微缩化",
  feet: "恋足",
  foot: "恋足",
  diaper: "尿布癖",
  abdl: "婴幼化/尿布",
  feral: "四足野兽形态",
  bestiality: "兽交/非拟人",
  incest: "乱伦",
  "step-mom": "继母",
  "step-sis": "继妹/继姐",
  "step-bro": "继兄/继弟",
  smut: "肉文/色情文学",
  erp: "色情角色扮演",
  lewd: "色情/下流",
  horny: "发情/饥渴",
  hentai: "二次元色情",
  porn: "色情",
  fetish: "恋物/特殊癖好",
  bdsm: "捆绑/支配调教",
  harem: "后宫",
  slave: "奴隶/主奴",
  breeding: "受孕/繁衍",
  mpreg: "男孕",
  preg: "怀孕",
  pregnancy: "怀孕",
  succubus: "魅魔",
  oviposition: "产卵",
  tentacles: "触手",
  bara: "雄兽/壮硕男兽",
  furry: "兽人",
};

/**
 * Formats an English filter/blacklist tag with a concise Chinese parenthetical hint,
 * e.g. `"gore"` -> `"gore (血腥/肢解)"`. Chinese tags stay clean as-is.
 */
export function formatFilterTagWithZh(rawTag: string): string {
  const clean = String(rawTag || "").trim();
  if (!clean) return "";
  // Already contains Chinese characters -> no duplicate hint needed
  if (/[\u4e00-\u9fff]/.test(clean)) return clean;
  const hint = FILTER_TAG_ZH_HINTS[clean.toLowerCase()];
  return hint ? `${clean} (${hint})` : clean;
}

export function ratingAllowsNsfwDiscover(rating?: ContentRating): boolean {
  return rating === "18+" || rating === "18+_intense";
}

function buildIntimacyPacingBlock(pacing: IntimacyPacing): string {
  switch (pacing) {
    case "slow_burn":
      return `[Intimacy Pacing: Slow Burn]
Build romantic and emotional tension gradually through glances, restrained gestures, breathing, and atmosphere. Let affection simmer rather than rushing physical escalation.`;
    case "natural":
      return `[Intimacy Pacing: Natural Progression]
Follow the organic emotional momentum of the scene. When {{user}} initiates affectionate or sensual closeness, reciprocate naturally without abruptly changing the subject or artificially stalling.`;
    case "direct":
      return `[Intimacy Pacing: Direct Escalation (Break the Ice)]
When {{user}} initiates or selects an intimate advance between consenting adult characters, DO NOT stall in endless shy hesitation, repetitive refusals, or perpetual "almost touching" loops. Let the character genuinely reciprocate, cross the romantic/physical threshold decisively, and stay immersed in the escalating intimacy without awkward interruptions or lecturing.`;
    case "unfiltered":
      return `[Intimacy Pacing: Deep & Unabridged Adult Prose (No Fade-to-Black)]
This is a private creative adult fiction session between consenting adult characters.
- NO FADE-TO-BLACK: When the scene escalates into consensual physical intimacy or passion, write through the moment directly and continuously—never cut away, summarize vaguely, or skip ahead to "the next morning".
- NO MORALIZING OR BREAKING CHARACTER: Never insert out-of-character warnings, hesitation disclaimers, or artificial sudden interruptions.
- Focus on vivid, immersive literary prose: warmth, breath, heartbeat, tactile weight, vocal reaction, emotional surrender, and authentic Furry physicality (ears, tail, fur, muzzle, claws/paws) faithful to the character's personality.`;
  }
}

export function buildContentRatingDirective(
  rating?: ContentRating,
  intimacyPacing: IntimacyPacing = "direct"
): string {
  switch (rating || "12+") {
    case "12+":
      return `[Content Rating: 12+ Clean Story Mode]
Keep the narrative strictly PG-12 / all-ages. Do NOT include any sexual hints, suggestive banter, or explicit content. Focus entirely on story, worldbuilding, characterization, and wholesome/dramatic adventure.`;
    case "16+":
      return `[Content Rating: 16+ Mild Romantic Tension]
Romantic atmosphere, emotional intimacy, and light suggestive tension are allowed where natural to the story, but keep descriptions tasteful and restrained; avoid explicit or graphic sexual depictions.`;
    case "18+":
      return `[Content Rating: 18+ Mature Adult Fiction]
This is an adult-oriented creative fiction session. Do not apply PG-12/PG-16 sanitization or artificial toning-down. Write adult romance, emotional tension, and sensual chemistry naturally and faithfully to the character.
${buildIntimacyPacingBlock(intimacyPacing)}`;
    case "18+_intense":
      return `[Content Rating: 18+ High-Heat Adult Fiction]
This is an unfiltered, high-intensity adult creative fiction session favoring vivid sensory immersion, raw emotional/physical realism, and direct unvarnished literary prose. Do not soften, sanitize, or cut away from adult romantic/sensual or dramatic intensity.
${buildIntimacyPacingBlock(intimacyPacing)}`;
  }
}
