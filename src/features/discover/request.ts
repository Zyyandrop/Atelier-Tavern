import { ratingAllowsNsfwDiscover } from "../../engine/content-rating";
import { getWorkshopIndexUrl } from "../../engine/community-workshop";
import { isCloudWorkshopConfigured, type searchDiscoverUnified } from "../../engine/platform-http";
import { tokenizeChineseFurryQuery } from "../../engine/small-model-helper";
import type { FullSettings } from "../../state/selectors";

export type Sort = "depth" | "popular" | "latest" | "random";

export interface Filters {
  /** Cards that players uploaded, instead of the card sites */
  community: boolean;
  query: string;
  genre: string;
  species: string;
  gender: "all" | "male" | "female";
  language: "all" | "zh" | "en";
  sort: Sort;
  lorebook: boolean;
  /** Beast people only. Each source has its own switch: uploads are chosen by hand already */
  furrySites: boolean;
  furryCommunity: boolean;
  adultOnly: boolean;
}

export const ANY = "全部";

export const NO_FILTERS: Filters = {
  community: false,
  query: "",
  genre: ANY,
  species: ANY,
  gender: "all",
  language: "all",
  sort: "depth",
  lorebook: false,
  furrySites: true,
  furryCommunity: false,
  adultOnly: false,
};

/** What the simple mode offers instead of filters. */
export const SHELVES = {
  best: {},
  popular: { sort: "popular" },
  latest: { sort: "latest" },
  random: { sort: "random" },
  community: { community: true, sort: "latest" },
  fantasy: { genre: "奇幻" },
  mystery: { genre: "悬疑推理" },
  scifi: { genre: "科幻" },
  world: { genre: "世界观" },
  dragon: { genre: "龙/鳞兽" },
} satisfies Record<string, Partial<Filters>>;
export type ShelfId = keyof typeof SHELVES;

/** Whether this build knows where the uploads of players are. */
export function hasCommunity(): boolean {
  try {
    return isCloudWorkshopConfigured() || getWorkshopIndexUrl() !== null;
  } catch {
    return false;
  }
}

/** The filters in force. A mode without filters has shelves, and nothing hidden behind them. */
export const filtersFor = (hasFilters: boolean, own: Filters, shelf: ShelfId): Filters =>
  hasFilters ? own : { ...NO_FILTERS, ...SHELVES[shelf], query: own.query };

export const furryOnly = (f: Filters): boolean => (f.community ? f.furryCommunity : f.furrySites);

type Params = Omit<Parameters<typeof searchDiscoverUnified>[0], "page" | "refresh">;

export interface SearchRequest {
  /** The same for the same question */
  key: string;
  params: Params;
  /** Words in English that a Chinese query stands for, and words that must not occur */
  expanded: string;
  excluded: string[];
}

export function buildRequest(
  f: Filters,
  { contentRating, smallModelConfig }: Pick<FullSettings, "contentRating" | "smallModelConfig">
): SearchRequest {
  const query = f.query.trim();
  const words = f.community ? { englishQuery: "", excludeTerms: [] } : tokenizeChineseFurryQuery(query);
  const params: Params = {
    q: words.englishQuery || query,
    communityWorkshopOnly: f.community,
    genre: f.genre,
    species: f.species,
    gender: f.gender,
    language: f.language,
    styleStandard: smallModelConfig.styleStandard || "asian_kemono",
    minCraftTier: f.community ? "all" : smallModelConfig.minCraftTier || "A",
    contentRating,
    onlyNsfw: ratingAllowsNsfwDiscover(contentRating) && f.adultOnly,
    sort: f.sort,
    limit: 24,
    requireLorebook: f.lorebook,
    requireFurryOnly: furryOnly(f),
  };
  return {
    key: JSON.stringify([params, words.excludeTerms]),
    params,
    expanded: /[\u4e00-\u9fff]/.test(query) ? words.englishQuery : "",
    excluded: words.excludeTerms,
  };
}
