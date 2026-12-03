/// <reference types="vite/client" />

import type { ContentRating, DiscoverCardItem } from "../types/models";

export const COMMUNITY_WORKSHOP_SOURCE = "atelier-workshop";

const ratings: readonly ContentRating[] = ["12+", "16+", "18+", "18+_intense"];
const cardIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;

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
  const cards = new Map<string, DiscoverCardItem>();

  for (const row of input.cards) {
    if (!isRecord(row) || row.origin !== "player_upload") continue;
    const { id, name, author, format, rating, tags } = row;
    if (
      typeof id !== "string" || !cardIdPattern.test(id) || cards.has(id) ||
      typeof name !== "string" || !name.trim() ||
      typeof author !== "string" || !author.trim() ||
      (format !== "json" && format !== "png") ||
      !Array.isArray(tags) || !tags.every((tag) => typeof tag === "string")
    ) continue;

    const tier = ratings.indexOf(rating as ContentRating);
    if (tier < 0 || tier > maxTier) continue;

    const tagline = typeof row.tagline === "string" ? row.tagline : "";
    const description = typeof row.description === "string" ? row.description : "";
    const opening = typeof row.firstMesPreview === "string" ? row.firstMesPreview : "";
    const haystack = [name, author, tagline, description, ...tags].join(" ").toLowerCase();
    if (!terms.every((term) => haystack.includes(term))) continue;

    const lorebookCount = typeof row.lorebookCount === "number" && row.lorebookCount > 0
      ? Math.floor(row.lorebookCount)
      : 0;
    cards.set(id, {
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
      updatedAt: typeof row.updatedAt === "string" && Number.isFinite(Date.parse(row.updatedAt))
        ? row.updatedAt
        : undefined,
      safetyReport: { nsfwFlag: tier >= 2, passedBlacklist: true, passedQualityGate: true },
    });
  }
  return [...cards.values()];
}
