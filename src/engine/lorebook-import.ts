import { makeId } from "../db/database";
import type { LorebookEntry } from "../types/models";

/**
 * Smart Bulk Lorebook Parser:
 * Supports importing FurryBar-style entries (`词条名 > 释义` or `条目1\n内容`),
 * Markdown heading blocks (`## 标题\n内容`), or SillyTavern/V3 JSON arrays
 * so authors can migrate 20+ Lorebook entries in one paste with zero friction.
 */
export function parseBulkLorebookText(
  rawText: string,
  cardId: string | null
): LorebookEntry[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];
  const now = Date.now();

  // 1. Try JSON array / SillyTavern character_book JSON
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray((parsed as { entries?: unknown[] })?.entries)
        ? (parsed as { entries: unknown[] }).entries
        : Object.values((parsed as { entries?: Record<string, unknown> })?.entries || {});

      if (list.length > 0) {
        return list
          .map((item, idx) => {
            const e = item as Record<string, unknown>;
            const content = String(e.content || e.entry || "").trim();
            if (!content) return null;
            const keys = Array.isArray(e.keys || e.key)
              ? ((e.keys || e.key) as unknown[]).map((k) => String(k).trim()).filter(Boolean)
              : [];
            return {
              id: makeId("lb"),
              cardId,
              title: String(e.name || e.comment || e.title || keys[0] || `条目 ${idx + 1}`),
              content,
              mode: (e.constant || keys.length === 0 ? "constant" : "keyword") as
                | "constant"
                | "keyword",
              keys,
              useRegex: Boolean(e.use_regex),
              caseSensitive: Boolean(e.case_sensitive),
              scanDepth: Number(e.scan_depth) || 4,
              order: Number(e.insertion_order ?? e.order ?? 100 - idx) || 100,
              position: "before_char" as const,
              depth: 2,
              role: "system" as const,
              sticky: 0,
              cooldown: 0,
              enabled: e.enabled !== false,
              updatedAt: now,
            };
          })
          .filter(Boolean) as LorebookEntry[];
      }
    } catch {
      // fall through to plain text parser
    }
  }

  // 2. FurryBar line syntax: `关键词1,关键词2 > 词条释义`
  const arrowLines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.includes(">") && !l.startsWith(">"));
  if (arrowLines.length >= 1 && arrowLines.length >= trimmed.split(/\r?\n/).filter(Boolean).length * 0.5) {
    return arrowLines.map((line, idx) => {
      const sep = line.indexOf(">");
      const rawKeys = line.slice(0, sep).trim();
      const content = line.slice(sep + 1).trim();
      const keys = rawKeys
        .split(/[,，、]/)
        .map((k) => k.trim())
        .filter(Boolean);
      return {
        id: makeId("lb"),
        cardId,
        title: keys[0] || `条目 ${idx + 1}`,
        content,
        mode: keys.length ? "keyword" : "constant",
        keys,
        useRegex: false,
        caseSensitive: false,
        scanDepth: 4,
        order: 100 - idx,
        position: "before_char",
        depth: 2,
        role: "system",
        sticky: 0,
        cooldown: 0,
        enabled: true,
        updatedAt: now,
      };
    });
  }

  // 3. Section-based syntax: `## 标题` or `条目1` blocks
  const blocks = trimmed
    .split(/(?=^(?:##+\s+|条目\s*\d+))/m)
    .map((b) => b.trim())
    .filter(Boolean);

  return blocks.map((block, idx) => {
    const lines = block.split(/\r?\n/);
    const firstLine = lines[0].replace(/^#+\s*/, "").trim();
    const rest = lines.slice(1).join("\n").trim() || firstLine;
    const keyMatch = firstLine.match(/^(.+?)[：:]\s*(.+)$/);
    const title = keyMatch ? keyMatch[1].trim() : firstLine || `条目 ${idx + 1}`;
    const keys = keyMatch
      ? keyMatch[2]
          .split(/[,，、\s]+/)
          .map((k) => k.trim())
          .filter(Boolean)
      : [title];
    return {
      id: makeId("lb"),
      cardId,
      title,
      content: rest,
      mode: "keyword",
      keys,
      useRegex: false,
      caseSensitive: false,
      scanDepth: 4,
      order: 100 - idx,
      position: "before_char",
      depth: 2,
      role: "system",
      sticky: 0,
      cooldown: 0,
      enabled: true,
      updatedAt: now,
    };
  });
}
