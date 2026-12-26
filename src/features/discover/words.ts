import type { CraftTier } from "../../engine/craft-grader";
import { COMMUNITY_WORKSHOP_SOURCE } from "../../engine/community-workshop";
import type { ContentRating, DiscoverCardItem, SmallModelHelperConfig } from "../../types/models";
import { getLanguage, tr, type Option } from "../../ui";
import { ANY, type Filters, type ShelfId, type Sort } from "./request";

type Tier = NonNullable<SmallModelHelperConfig["minCraftTier"]>;

/** The value is what the search understands; the name is what one reads. */
const option = <T extends string>(value: T, zh: string, en: string): { value: T; label: string } => ({
  value,
  label: tr(zh, en),
});

export const genres = () => [
  option(ANY, "全部", "All"),
  option("奇幻", "奇幻", "Fantasy"),
  option("RPG", "跑团", "RPG"),
  option("世界观", "大世界", "Worlds"),
  option("悬疑推理", "悬疑推理", "Mystery"),
  option("科幻", "科幻", "Sci-fi"),
  option("群像", "群像", "Ensemble"),
  option("龙/鳞兽", "龙与鳞兽", "Dragons"),
];

export const speciesList = () => [
  option(ANY, "全部", "All"),
  option("犬科", "犬科", "Canines"),
  option("猫科", "猫科", "Felines"),
  option("狐族", "狐族", "Foxes"),
  option("龙/鳞兽", "龙与鳞兽", "Dragons"),
  option("熊科", "熊科", "Bears"),
  option("兔/鹿/其他", "兔、鹿和其他", "Rabbits, deer, others"),
];

export const genders = (): Option<Filters["gender"]>[] => [
  option("all", "不限", "Any"),
  option("male", "男", "Male"),
  option("female", "女", "Female"),
];

export const languages = (): Option<Filters["language"]>[] => [
  option("all", "不限", "Any"),
  option("zh", "中文", "Chinese"),
  option("en", "英文", "English"),
];

export const sorts = () => [
  option<Sort>("depth", "剧情深度", "Deepest stories"),
  option<Sort>("popular", "热门", "Most popular"),
  option<Sort>("latest", "最新", "Newest"),
  option<Sort>("random", "随机", "Random"),
];

export const tiers = () => [
  option<Tier>("all", "长短都看", "Any length"),
  option<Tier>("B", "B 级以上：设定完整", "Tier B and up: complete"),
  option<Tier>("A", "A 级以上：有深度剧情", "Tier A and up: deep stories"),
  option<Tier>("S", "S 级：八千字以上的长篇", "Tier S: the longest"),
];

/** One step less strict. */
export const looser: Record<Tier, Tier> = { S: "A", A: "B", B: "all", all: "all" };

export const styles = () => [
  option("asian_kemono", "东亚画风", "East Asian"),
  option("all_furry", "所有兽人", "All furry"),
];

export const ratings = (): Array<{ value: ContentRating; label: string; help: string }> => [
  {
    ...option<ContentRating>("12+", "12+ 全年龄", "12+ for everyone"),
    help: tr("没有性暗示和擦边内容。", "No sexual hints of any kind."),
  },
  {
    ...option<ContentRating>("16+", "16+ 轻恋爱", "16+ light romance"),
    help: tr("可以有含蓄的情感和暧昧。", "Feelings and tension, never explicit."),
  },
  {
    ...option<ContentRating>("18+", "18+ 成人", "18+ adult"),
    help: tr("放行成人卡，仍挡下血腥、猎奇等雷点。", "Adult cards. Gore and extreme themes stay out."),
  },
  {
    ...option<ContentRating>("18+_intense", "18+ 慎选", "18+ unfiltered"),
    help: tr("成人卡，连雷点清单也不再挡。", "Adult cards, and the avoid list is off."),
  },
];

export const shelves = (): Array<{ id: ShelfId; label: string; about: string }> => [
  { id: "best", label: tr("推荐", "Our pick"), about: tr("有头有尾的长故事", "Long, complete stories") },
  { id: "popular", label: tr("热门", "Popular"), about: tr("大家正在玩的", "What others play") },
  { id: "latest", label: tr("新到", "New"), about: tr("刚刚发布", "Just published") },
  { id: "random", label: tr("随便翻翻", "Surprise me"), about: tr("每次都不一样", "Different every time") },
  { id: "community", label: tr("玩家投稿", "From players"), about: tr("在这里写成的卡", "Made in this app") },
  { id: "fantasy", label: tr("奇幻", "Fantasy"), about: tr("魔法、旅途和古老的约定", "Magic, roads and old promises") },
  { id: "mystery", label: tr("悬疑", "Mystery"), about: tr("总有人没说实话", "Someone isn't telling the truth") },
  { id: "scifi", label: tr("科幻", "Sci-fi"), about: tr("星舰、机械和霓虹", "Starships, machines and neon") },
  { id: "world", label: tr("大世界", "Worlds"), about: tr("先有地图，再有故事", "First the map, then the story") },
  { id: "dragon", label: tr("龙与鳞兽", "Dragons"), about: tr("鳞片、翅膀和火", "Scales, wings and fire") },
];

const number = (n: number): string => n.toLocaleString(getLanguage());

/** Two figures are enough for a length: 4,800 and not 4,812. */
function roughly(n: number): number {
  const unit = 10 ** Math.max(1, Math.floor(Math.log10(Math.max(1, n))) - 1);
  return Math.round(n / unit) * unit;
}

/** How much there is to read in so many tokens, as one counts it in the language of the interface. */
export function amount(tokens: number): string {
  if (getLanguage() === "en") return `${number(roughly(tokens * 0.75))} words`;
  const chars = roughly(tokens * 1.5);
  return chars >= 10_000 ? `${number(chars / 10_000)} 万字` : `${number(chars)} 字`;
}

export const openingLength = (item: DiscoverCardItem): string =>
  tr(`${number(roughly(item.firstMesLength))} 字`, `${number(roughly(item.firstMesLength / 5.5))} words`);

export const lorebook = (item: DiscoverCardItem): string =>
  item.lorebookCount
    ? tr(`${number(item.lorebookCount)} 条`, item.lorebookCount === 1 ? "1 entry" : `${number(item.lorebookCount)} entries`)
    : item.hasLorebook ? tr("有", "Yes") : tr("没有", "None");

export const cardCount = (n: number): string => tr(`${number(n)} 张卡`, n === 1 ? "1 card" : `${number(n)} cards`);

export const tierName = (tier: CraftTier): string =>
  ({
    S: tr("S 级，典藏长篇", "Tier S, a long epic"),
    A: tr("A 级，深度剧情", "Tier A, a deep story"),
    B: tr("B 级，标准互动", "Tier B, a complete card"),
    C: tr("C 级，轻量小卡", "Tier C, a light card"),
  })[tier];

const SITES: Record<string, string> = {
  chub: "Chub.ai",
  wyvern: "WyvernChat",
  pygmalion: "Pygmalion",
  charactertavern: "CharacterTavern",
  risurealm: "RisuRealm",
};

export const sourceName = (source: string): string =>
  source === COMMUNITY_WORKSHOP_SOURCE ? tr("社区工坊", "Community workshop") : SITES[source] ?? source;

/** Why a search failed, in words. The engine speaks of addresses and status codes. */
export function whyItFailed(err: unknown): string {
  if (!navigator.onLine) return tr("现在没有网络。连上以后会自动再试。", "You are offline. This tries again once you are back.");
  const text = err instanceof Error ? err.message : String(err);
  const status = /HTTP (\d+)/.exec(text)?.[1];
  if (status) return tr(`工坊没有正常回应（HTTP ${status}）。过一会儿再试。`, `The workshop did not answer properly (HTTP ${status}). Try again in a while.`);
  if (err instanceof TypeError || /fetch|network/i.test(text)) {
    return tr("连不上工坊。可能是网络断了，或者本机服务没有运行。", "Can't reach the workshop. The network may be down, or the local server is not running.");
  }
  return text;
}
