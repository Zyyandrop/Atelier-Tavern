/// <reference types="vite/client" />

import type { ContentRating, DiscoverCardItem } from "../types/models";

export const COMMUNITY_WORKSHOP_SOURCE = "atelier-workshop";

const ratings: readonly ContentRating[] = ["12+", "16+", "18+", "18+_intense"];
const cardIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
const seriesIdPattern = /^[0-9a-f]{64}$/;

export function getWorkshopIndexUrl(): URL | null {
  const configured = import.meta.env?.VITE_ATELIER_WORKSHOP_INDEX_URL?.trim();
  if (!configured) return null;
  const url = new URL(configured);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("社区工坊目录需要使用 HTTPS 公共地址");
  }
  return url;
}

export function resolveWorkshopCardUrl(indexUrl: URL, id: string, format: string): URL {
  if (!cardIdPattern.test(id) || (format !== "json" && format !== "png")) {
    throw new Error("社区工坊卡片地址无效");
  }
  return new URL(`cards/${id}.${format}`, indexUrl);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readSeries(value: unknown): DiscoverCardItem["series"] {
  if (!isRecord(value)) return undefined;
  const { id, name, index, count } = value;
  if (
    typeof id !== "string" || !seriesIdPattern.test(id) ||
    typeof name !== "string" || !name.trim() ||
    typeof index !== "number" || !Number.isInteger(index) ||
    typeof count !== "number" || !Number.isInteger(count) ||
    count < 2 || count > 12 || index < 0 || index >= count
  ) return undefined;
  return { id, name: name.trim().slice(0, 80), index, count };
}

/**
 * 把同一个系列的卡合成列表里的一项：以第一张卡为底，名称换成系列名，
 * 世界书和字数累加，并带上全部成员（按阅读顺序）供「整个系列加入/开玩」使用。
 */
function groupSeries(members: DiscoverCardItem[]): DiscoverCardItem {
  const sorted = [...members].sort((a, b) => (a.series?.index ?? 0) - (b.series?.index ?? 0));
  const first = sorted[0];
  const lorebookCount = sorted.reduce((sum, item) => sum + item.lorebookCount, 0);
  return {
    ...first,
    name: first.series?.name ?? first.name,
    tags: [...new Set(sorted.flatMap((item) => item.tags))].slice(0, 24),
    tokenCount: sorted.reduce((sum, item) => sum + item.tokenCount, 0),
    hasLorebook: lorebookCount > 0,
    lorebookCount,
    seriesMembers: sorted,
    safetyReport: {
      nsfwFlag: sorted.some((item) => item.safetyReport?.nsfwFlag),
      passedBlacklist: true,
      passedQualityGate: true,
    },
  };
}

export function readWorkshopItems(
  input: unknown,
  indexUrl: URL | null,
  maxRating: ContentRating,
  query: string,
): DiscoverCardItem[] {
  if (!isRecord(input) || input.version !== 1 || !Array.isArray(input.cards)) {
    throw new Error("社区工坊目录格式无效");
  }

  const maxTier = ratings.indexOf(maxRating);
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const parsed = new Map<string, { item: DiscoverCardItem; tier: number }>();

  for (const row of input.cards) {
    if (!isRecord(row) || row.origin !== "player_upload") continue;
    const { id, name, author, format, rating, tags } = row;
    if (
      typeof id !== "string" || !cardIdPattern.test(id) || parsed.has(id) ||
      typeof name !== "string" || !name.trim() ||
      typeof author !== "string" || !author.trim() ||
      (format !== "json" && format !== "png") ||
      !Array.isArray(tags) || !tags.every((tag) => typeof tag === "string")
    ) continue;

    const tier = ratings.indexOf(rating as ContentRating);
    if (tier < 0) continue;

    const tagline = typeof row.tagline === "string" ? row.tagline : "";
    const description = typeof row.description === "string" ? row.description : "";
    const opening = typeof row.firstMesPreview === "string" ? row.firstMesPreview : "";
    const lorebookCount = typeof row.lorebookCount === "number" && row.lorebookCount > 0
      ? Math.floor(row.lorebookCount)
      : 0;
    parsed.set(id, {
      tier,
      item: {
        source: COMMUNITY_WORKSHOP_SOURCE,
        remoteId: id,
        name: name.trim(),
        author: author.trim(),
        tagline,
        description,
        firstMesPreview: opening,
        tags,
        tokenCount: typeof row.tokenCount === "number" && row.tokenCount > 0
          ? Math.floor(row.tokenCount)
          : 0,
        hasLorebook: lorebookCount > 0,
        lorebookCount,
        firstMesLength: opening.length,
        coverUrl: indexUrl && row.hasCover === true ? new URL(`covers/${id}.png`, indexUrl).href : "",
        downloadFormat: format,
        series: readSeries(row.series),
        updatedAt: typeof row.updatedAt === "string" && Number.isFinite(Date.parse(row.updatedAt))
          ? row.updatedAt
          : undefined,
        safetyReport: { nsfwFlag: tier >= 2, passedBlacklist: true, passedQualityGate: true },
      },
    });
  }

  // 一个系列按它里面最高的分级整体显示或整体隐藏，避免低分级用户只看到半个系列。
  const seriesTier = new Map<string, number>();
  for (const { item, tier } of parsed.values()) {
    if (item.series) seriesTier.set(item.series.id, Math.max(seriesTier.get(item.series.id) ?? 0, tier));
  }

  const matches = (items: DiscoverCardItem[], extra: string[] = []) => {
    const haystack = [
      ...extra,
      ...items.flatMap((item) => [item.name, item.author, item.tagline, item.description, ...item.tags]),
    ].join(" ").toLowerCase();
    return terms.every((term) => haystack.includes(term));
  };

  const result: DiscoverCardItem[] = [];
  const groups = new Map<string, DiscoverCardItem[]>();
  for (const { item, tier } of parsed.values()) {
    const series = item.series;
    if (!series) {
      if (tier <= maxTier && matches([item])) result.push(item);
      continue;
    }
    if ((seriesTier.get(series.id) ?? 0) > maxTier) continue;
    const members = groups.get(series.id);
    if (members) {
      members.push(item);
    } else {
      groups.set(series.id, [item]);
      result.push(item); // 占位：下面按系列原位替换，保持目录里的先后顺序
    }
  }

  return result.flatMap((item) => {
    if (!item.series) return [item];
    const members = groups.get(item.series.id)!;
    if (!matches(members, [item.series.name])) return [];
    // 只剩一张可用（其余被下架）时按普通卡显示，仍保留系列标记。
    return [members.length > 1 ? groupSeries(members) : item];
  });
}
