import type { DiscoverCardItem } from "../types/models";

/**
 * Canonical marker tag automatically embedded into every card published/exported
 * via Atelier Tavern's Creator Studio Workshop flow.
 */
export const ATELIER_WORKSHOP_MARKER_TAG = "atelier-tavern-workshop";

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasExactHashtag(text: string, tag: string): boolean {
  if (!text || !tag) return false;
  const re = new RegExp(
    `(?:^|[\\s,，;；/、\\[\\](（])#${escapeRegExp(tag)}(?=$|[\\s,，;；/、\\]\\)）.!！?？])`,
    "i"
  );
  return re.test(text);
}

export function normalizeWorkshopTag(raw?: string): string {
  return (raw || "atelier-furry")
    .trim()
    .replace(/^#+/, "")
    .toLowerCase();
}

export function buildWorkshopExportTags(existingTags: string[], workshopTag?: string): string[] {
  const cleanTag = normalizeWorkshopTag(workshopTag);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of ["Furry", ATELIER_WORKSHOP_MARKER_TAG, cleanTag, ...(existingTags || [])]) {
    const trimmed = String(t || "").trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(trimmed);
  }
  return out;
}

/**
 * Strictly checks whether a Discover card carries the Atelier Workshop marker tag
 * or the user's configured workshop tag using exact tag equality or exact hashtag boundary
 * (so `#atelier-furry-fans` NEVER falsely matches `#atelier-furry`).
 */
export function cardMatchesWorkshopTagStrict(
  item: DiscoverCardItem,
  workshopTag?: string
): boolean {
  const targetTag = normalizeWorkshopTag(workshopTag);
  const lowerTags = (item.tags || []).map((t) =>
    String(t || "").trim().replace(/^#+/, "").toLowerCase()
  );
  if (lowerTags.includes(ATELIER_WORKSHOP_MARKER_TAG)) return true;
  if (targetTag && lowerTags.includes(targetTag)) return true;

  const hay = `${item.tagline || ""}\n${item.description || ""}`;
  if (hasExactHashtag(hay, ATELIER_WORKSHOP_MARKER_TAG)) return true;
  if (targetTag && hasExactHashtag(hay, targetTag)) return true;
  return false;
}
