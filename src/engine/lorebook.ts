import type {
  LorebookEntry,
  LorebookRuntimeState,
  TriggeredLorebookHit,
} from "../types/models";

export interface LorebookEvalInput {
  entries: LorebookEntry[];
  historyTexts: string[];
  prevState: LorebookRuntimeState;
}

export interface LorebookEvalOutput {
  hits: TriggeredLorebookHit[];
  beforeChar: TriggeredLorebookHit[];
  afterChar: TriggeredLorebookHit[];
  atDepth: TriggeredLorebookHit[];
  nextState: LorebookRuntimeState;
}

function matchEntryKeys(entry: LorebookEntry, haystack: string): string | null {
  if (!entry.keys.length || !haystack) return null;
  for (const rawKey of entry.keys) {
    const key = rawKey.trim();
    if (!key) continue;
    if (entry.useRegex || (key.startsWith("/") && key.lastIndexOf("/") > 0)) {
      try {
        let pattern = key;
        let flags = entry.caseSensitive ? "" : "i";
        const slash = key.match(/^\/(.+)\/([gimsuy]*)$/);
        if (slash) {
          pattern = slash[1];
          flags = slash[2] || flags;
        }
        const re = new RegExp(pattern, flags);
        if (re.test(haystack)) return key;
      } catch {
        // Invalid regex falls back to literal check
        if (
          entry.caseSensitive
            ? haystack.includes(key)
            : haystack.toLowerCase().includes(key.toLowerCase())
        ) {
          return key;
        }
      }
    } else {
      const matched = entry.caseSensitive
        ? haystack.includes(key)
        : haystack.toLowerCase().includes(key.toLowerCase());
      if (matched) return key;
    }
  }
  return null;
}

/**
 * Evaluates Global + Card-Bound Lorebooks with full support for:
 * - Constant (Blue light)
 * - Keyword / Regex (Green light) with per-entry scanDepth
 * - Insertion Order (higher order first or sorted ascending consistently — we sort descending by priority/order)
 * - Position: before_char, after_char, at_depth (@D)
 * - Sticky & Cooldown turn counters
 */
export function evaluateLorebooks(input: LorebookEvalInput): LorebookEvalOutput {
  const { entries, historyTexts, prevState } = input;
  const nextSticky: Record<string, number> = {};
  const nextCooldown: Record<string, number> = {};

  // Decrement existing cooldowns from previous turn
  for (const [id, cd] of Object.entries(prevState.cooldownRemaining || {})) {
    if (cd > 1) nextCooldown[id] = cd - 1;
  }

  const hitIds = new Set<string>();
  const hits: TriggeredLorebookHit[] = [];
  const enabledEntries = entries
    .filter((e) => e.enabled && e.content.trim().length > 0)
    .sort((a, b) => b.order - a.order);

  for (const entry of enabledEntries) {
    if (entry.mode === "constant") {
      hits.push({ entry, reason: "constant" });
      hitIds.add(entry.id);
      continue;
    }

    const activeSticky = prevState.stickyRemaining?.[entry.id] || 0;
    const activeCooldown = prevState.cooldownRemaining?.[entry.id] || 0;

    if (activeSticky > 0) {
      hits.push({ entry, reason: "sticky" });
      hitIds.add(entry.id);
      if (activeSticky > 1) {
        nextSticky[entry.id] = activeSticky - 1;
      } else if (entry.cooldown > 0) {
        nextCooldown[entry.id] = entry.cooldown;
      }
      continue;
    }

    if (activeCooldown > 0) {
      continue;
    }

    const depth = Math.max(1, entry.scanDepth || 4);
    const windowText = historyTexts.slice(-depth).join("\n");
    const matchedKey = matchEntryKeys(entry, windowText);
    if (matchedKey) {
      hits.push({ entry, reason: "keyword", matchedKey });
      hitIds.add(entry.id);
      if (entry.sticky > 0) {
        nextSticky[entry.id] = entry.sticky;
      } else if (entry.cooldown > 0) {
        nextCooldown[entry.id] = entry.cooldown;
      }
    }
  }

  // Bounded recursive scanning (up to 2 extra passes):
  // keywords mentioned inside newly triggered keyword/sticky entries can activate linked entries.
  const MAX_RECURSION_PASSES = 2;
  let frontierTexts = hits.filter((h) => h.reason !== "constant").map((h) => h.entry.content);
  for (let pass = 0; pass < MAX_RECURSION_PASSES && frontierTexts.length > 0; pass++) {
    const recursionHaystack = frontierTexts.join("\n");
    const nextFrontier: string[] = [];
    for (const entry of enabledEntries) {
      if (entry.mode === "constant" || hitIds.has(entry.id)) continue;
      if ((prevState.cooldownRemaining?.[entry.id] || 0) > 0) continue;
      const matchedKey = matchEntryKeys(entry, recursionHaystack);
      if (matchedKey) {
        hits.push({ entry, reason: "keyword", matchedKey });
        hitIds.add(entry.id);
        nextFrontier.push(entry.content);
        if (entry.sticky > 0) {
          nextSticky[entry.id] = entry.sticky;
        } else if (entry.cooldown > 0) {
          nextCooldown[entry.id] = entry.cooldown;
        }
      }
    }
    frontierTexts = nextFrontier;
  }

  return {
    hits,
    beforeChar: hits.filter((h) => h.entry.position === "before_char"),
    afterChar: hits.filter((h) => h.entry.position === "after_char"),
    atDepth: hits.filter((h) => h.entry.position === "at_depth"),
    nextState: {
      stickyRemaining: nextSticky,
      cooldownRemaining: nextCooldown,
    },
  };
}
