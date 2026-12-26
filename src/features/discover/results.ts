import {
  computeAnthroTagBoost,
  computeAsianKemonoAffinity,
  craftTierMeetsMin,
  gradeCardCraft,
  isWesternCartoonOrKemonomimi,
  type CraftGradeResult,
} from "../../engine/craft-grader";
import { COMMUNITY_WORKSHOP_SOURCE } from "../../engine/community-workshop";
import { ratingAllowsNsfwDiscover } from "../../engine/content-rating";
import { runHeuristicFurryAudit } from "../../engine/small-model-helper";
import type { CardAiAuditEntry, DiscoverCardItem, SmallModelHelperConfig } from "../../types/models";
import type { SearchRequest } from "./request";

export const keyOf = (item: Pick<DiscoverCardItem, "source" | "remoteId">): string =>
  `${item.source}:${item.remoteId}`;

export interface Page {
  number: number;
  items: DiscoverCardItem[];
}

export type Verdict = Pick<CardAiAuditEntry, "verdict" | "score" | "reasonZh">;

export interface Sorted {
  shown: DiscoverCardItem[];
  /** Not beast people, or not in the style asked for */
  refused: Array<{ item: DiscoverCardItem; verdict: Verdict }>;
  /** Shorter than asked for */
  tooSlight: number;
}

/**
 * What is known about a card. The built-in rules answer at once and follow the
 * style in use; a model has the last word when one is set up.
 */
export function verdictOf(
  item: DiscoverCardItem,
  audit: CardAiAuditEntry | undefined,
  style: SmallModelHelperConfig["styleStandard"],
  modelAnswers: boolean
): Verdict | null {
  if (audit && audit.engine !== "free_builtin") return audit;
  return modelAnswers && !audit ? null : runHeuristicFurryAudit(item, style);
}

export function sortOut(
  pages: readonly Page[],
  request: SearchRequest,
  { audits, config, blocked, modelAnswers }: {
    audits: Readonly<Record<string, CardAiAuditEntry>>;
    config: SmallModelHelperConfig;
    blocked: readonly string[];
    modelAnswers: boolean;
  }
): Sorted {
  const { params, excluded } = request;
  const style = params.styleStandard ?? "asian_kemono";
  // The search lets shorter cards through for adults, so they must not be dropped here again.
  const least =
    params.minCraftTier === "A" && ratingAllowsNsfwDiscover(params.contentRating)
      ? "B"
      : params.minCraftTier ?? "A";
  const result: Sorted = { shown: [], refused: [], tooSlight: 0 };

  for (const page of pages) {
    const ranked: Array<{ item: DiscoverCardItem; craft: CraftGradeResult }> = [];
    for (const item of page.items) {
      if (blocked.includes(item.author.toLowerCase())) continue;
      if (params.communityWorkshopOnly && item.source !== COMMUNITY_WORKSHOP_SOURCE) continue;
      if (excluded.length) {
        const text = `${item.name} ${item.tags.join(" ")} ${item.tagline} ${item.description}`.toLowerCase();
        if (excluded.some((word) => word && text.includes(word))) continue;
      }
      if (params.requireFurryOnly) {
        const verdict = verdictOf(item, audits[keyOf(item)], style, modelAnswers);
        if (style === "asian_kemono" && isWesternCartoonOrKemonomimi(item)) {
          result.refused.push({
            item,
            verdict: verdict && verdict.verdict !== "true_furry"
              ? verdict
              : { verdict: "non_furry", score: 24, reasonZh: "画风拦截：美式低龄卡通/日漫兽耳娘向" },
          });
          continue;
        }
        if (config.strictAntiFakeFurry && verdict && (verdict.verdict !== "true_furry" || verdict.score < 55)) {
          result.refused.push({ item, verdict });
          continue;
        }
      }
      const craft = gradeCardCraft(item);
      if (!craftTierMeetsMin(craft.tier, least)) {
        result.tooSlight += 1;
        continue;
      }
      ranked.push({ item, craft });
    }
    if (params.sort === "depth") {
      const affinity = style === "asian_kemono" ? computeAsianKemonoAffinity : computeAnthroTagBoost;
      const rank = new Map(ranked.map(({ item, craft }) => [item, craft.score + affinity(item)]));
      ranked.sort((a, b) => rank.get(b.item)! - rank.get(a.item)!);
    } else if (params.sort === "popular") {
      const rank = (item: DiscoverCardItem) => (item.likes || 0) + computeAnthroTagBoost(item) * 4;
      ranked.sort((a, b) => rank(b.item) - rank(a.item));
    }
    result.shown.push(...ranked.map(({ item }) => item));
  }
  return result;
}
