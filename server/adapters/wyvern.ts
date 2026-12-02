import type {
  CardSourceAdapter,
  DiscoverSearchParams,
  DownloadedCardBinary,
  UnifiedCardItem,
} from "./types";
import { getCachedSourceItems, setCachedSourceItems } from "../cache/store";

const WYVERN_BASE = "https://api.wyvern.chat";

interface WyvernLoreEntry {
  entry_id?: string | number;
  keys?: string[];
  regex_patterns?: string[];
  content?: string;
  enabled?: boolean;
  constant?: boolean;
  insertion_order?: number;
  position?: string;
  name?: string;
  comment?: string;
  depth?: number;
  scan_depth?: number;
}

interface WyvernLorebook {
  id?: string;
  name?: string;
  scan_depth?: number;
  entries?: WyvernLoreEntry[];
}

interface WyvernCharacter {
  id: string;
  name?: string;
  creator?: { displayName?: string; vanityUrl?: string };
  tagline?: string;
  description?: string;
  personality?: string;
  scenario?: string;
  first_mes?: string;
  alternate_greetings?: string[];
  mes_example?: string;
  creator_notes?: string;
  pre_history_instructions?: string;
  post_history_instructions?: string;
  tags?: string[];
  community_tags?: string[];
  rating?: string;
  token_count?: number;
  lorebooks?: WyvernLorebook[];
  regex_scripts?: Array<Record<string, unknown>>;
  avatar?: string;
  likes?: number;
  updated_at?: string;
}

function countLoreEntries(lorebooks?: WyvernLorebook[]): number {
  if (!Array.isArray(lorebooks)) return 0;
  let total = 0;
  for (const lb of lorebooks) {
    if (Array.isArray(lb.entries)) total += lb.entries.length;
    else total += 1;
  }
  return total;
}

function estimateTokens(c: WyvernCharacter): number {
  if (typeof c.token_count === "number" && c.token_count > 0) return c.token_count;
  const all = [
    c.description || "",
    c.personality || "",
    c.scenario || "",
    c.first_mes || "",
    c.mes_example || "",
  ].join("\n");
  return Math.ceil(all.length / 4);
}

function mapWyvernCard(c: WyvernCharacter): UnifiedCardItem {
  const tags = Array.from(
    new Set([...(c.tags || []), ...(c.community_tags || [])].map((t) => String(t).trim()).filter(Boolean))
  );
  const lbCount = countLoreEntries(c.lorebooks);
  const firstMes = String(c.first_mes || "");
  const rating = String(c.rating || "none").toLowerCase();
  const isNsfw = rating !== "none" && rating !== "sfw" && rating !== "everyone" && rating !== "";

  return {
    source: "wyvern",
    remoteId: String(c.id),
    name: String(c.name || "Untitled"),
    author: String(c.creator?.displayName || c.creator?.vanityUrl || "Wyvern Creator"),
    tagline: String(c.tagline || "").trim() || String(c.description || "").slice(0, 140),
    description: String(c.description || ""),
    firstMesPreview: firstMes.slice(0, 600),
    tags,
    tokenCount: estimateTokens(c),
    hasLorebook: Array.isArray(c.lorebooks) && c.lorebooks.length > 0,
    lorebookCount: lbCount,
    firstMesLength: firstMes.length,
    coverUrl: c.avatar ? `/api/media?url=${encodeURIComponent(c.avatar)}` : "",
    downloadFormat: "json",
    likes: typeof c.likes === "number" ? c.likes : 0,
    updatedAt: c.updated_at,
    nsfw: isNsfw,
  };
}

function wyvernToV3CardJson(c: WyvernCharacter): Record<string, unknown> {
  const mergedEntries: Array<Record<string, unknown>> = [];
  if (Array.isArray(c.lorebooks)) {
    for (const lb of c.lorebooks) {
      const scanDepth = lb.scan_depth || 4;
      for (const e of lb.entries || []) {
        if (!e.content || !String(e.content).trim()) continue;
        const keys = Array.isArray(e.keys) ? e.keys.filter(Boolean) : [];
        mergedEntries.push({
          id: mergedEntries.length + 1,
          keys,
          content: e.content,
          enabled: e.enabled !== false,
          insertion_order: e.insertion_order ?? 100 - mergedEntries.length,
          constant: Boolean(e.constant) || keys.length === 0,
          use_regex: Array.isArray(e.regex_patterns) && e.regex_patterns.length > 0,
          name: e.name || e.comment || keys[0] || `Lore #${mergedEntries.length + 1}`,
          position: e.position || "before_char",
          extensions: {
            scan_depth: e.scan_depth || scanDepth,
            depth: e.depth ?? 2,
          },
        });
      }
    }
  }

  return {
    spec: "chara_card_v3",
    spec_version: "3.0",
    data: {
      name: c.name || "Untitled",
      description: c.description || "",
      personality: c.personality || "",
      scenario: c.scenario || "",
      first_mes: c.first_mes || "",
      alternate_greetings: Array.isArray(c.alternate_greetings) ? c.alternate_greetings : [],
      mes_example: c.mes_example || "",
      system_prompt: c.pre_history_instructions || "",
      post_history_instructions: c.post_history_instructions || "",
      creator_notes: c.creator_notes || c.tagline || "",
      tags: Array.isArray(c.tags) ? c.tags : [],
      creator: c.creator?.displayName || c.creator?.vanityUrl || "Wyvern",
      character_version: "1.0",
      character_book: mergedEntries.length
        ? {
            name: `${c.name || "Character"} Lorebook`,
            entries: mergedEntries,
          }
        : undefined,
      extensions: {
        regex_scripts: Array.isArray(c.regex_scripts) ? c.regex_scripts : [],
        wyvern_id: c.id,
      },
    },
  };
}

const ZH_TO_EN_FURRY_QUERY: Array<[RegExp, string]> = [
  [/^(?:福瑞|兽人|毛绒|furry|anthro)$/i, ""],
  [/狼人|灰狼|白狼|狼/g, "wolf"],
  [/银狐|白狐|狐狸|九尾狐|狐/g, "fox"],
  [/巨龙|龙人|鳞兽|龙/g, "dragon"],
  [/老虎|白虎|虎/g, "tiger"],
  [/狮子|狮/g, "lion"],
  [/雪豹|黑豹|豹/g, "leopard"],
  [/猫咪|猫/g, "cat"],
  [/熊猫/g, "panda"],
  [/棕熊|黑熊|北极熊|熊/g, "bear"],
  [/兔子|兔/g, "rabbit"],
  [/小鹿|鹿/g, "deer"],
  [/水獭/g, "otter"],
  [/鲨鱼|鲨/g, "shark"],
  [/犬科|小狗|狗|犬/g, "dog"],
  [/鬣狗/g, "hyena"],
  [/狮鹫/g, "griffin"],
];

function translateWyvernQuery(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  let out = trimmed;
  for (const [re, en] of ZH_TO_EN_FURRY_QUERY) {
    out = out.replace(re, en);
  }
  return out.replace(/\s+/g, " ").trim();
}

const wyvernTotalCache = new Map<string, number>();

export class WyvernAdapter implements CardSourceAdapter {
  readonly id = "wyvern";
  readonly label = "WyvernChat";

  async search(params: DiscoverSearchParams): Promise<{
    items: UnifiedCardItem[];
    cached?: boolean;
    upstreamTotal?: number;
  }> {
    const q = translateWyvernQuery(params.query || "");
    const tagToUse = params.workshopTag
      ? params.workshopTag.replace(/^#/, "").trim()
      : params.requireFurryOnly
      ? "Furry"
      : "";
    const cacheKey = `wyvern:pool:v2:${q.toLowerCase()}:tag=${tagToUse}:nsfw=${Boolean(params.allowNsfw)}:${params.sort}`;
    if (!params.refresh) {
      const cached = getCachedSourceItems(cacheKey);
      if (cached) {
        return {
          items: cached,
          cached: true,
          upstreamTotal: wyvernTotalCache.get(cacheKey) ?? cached.length,
        };
      }
    }

    const sortParam = params.sort === "latest" ? "created_at" : "likes";
    const specs: Array<{ tag: string; q: string; page: number; limit: number }> = [];
    if (params.workshopTag) {
      specs.push({ tag: tagToUse, q: "", page: 1, limit: 48 });
    } else if (q) {
      specs.push(
        { tag: tagToUse, q, page: 1, limit: 48 },
        { tag: "", q, page: 1, limit: 40 }
      );
    } else if (params.requireFurryOnly) {
      specs.push(
        { tag: "Furry", q: "", page: 1, limit: 48 },
        { tag: "Furry", q: "", page: 2, limit: 48 },
        { tag: "Anthro", q: "", page: 1, limit: 40 },
        { tag: "Dragon", q: "", page: 1, limit: 36 },
        { tag: "Werewolf", q: "", page: 1, limit: 36 },
        { tag: "", q: "kemono", page: 1, limit: 32 },
        { tag: "", q: "bara", page: 1, limit: 32 }
      );
    } else {
      specs.push(
        { tag: "", q: "", page: 1, limit: 48 },
        { tag: "", q: "", page: 2, limit: 48 }
      );
    }

    const fetchSpec = async (spec: { tag: string; q: string; page: number; limit: number }) => {
      const url = new URL(`${WYVERN_BASE}/exploreSearch/characters`);
      url.searchParams.set("page", String(spec.page));
      url.searchParams.set("limit", String(spec.limit));
      if (!params.allowNsfw) url.searchParams.set("rating", "none");
      url.searchParams.set("order", "DESC");
      url.searchParams.set("sort", sortParam);
      if (spec.tag) url.searchParams.set("tags", spec.tag);
      if (spec.q) url.searchParams.set("q", spec.q);

      const res = await fetch(url.toString(), {
        headers: {
          Accept: "application/json",
          "User-Agent": "AtelierTavern/1.0 (+local-reader)",
        },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`WyvernChat HTTP ${res.status}`);
      const payload = (await res.json()) as { results?: WyvernCharacter[] };
      return (payload.results || []).map(mapWyvernCard);
    };

    const settled = await Promise.allSettled(specs.map(fetchSpec));
    const merged = new Map<string, UnifiedCardItem>();
    let anyOk = false;
    let firstErr: unknown = null;
    for (const r of settled) {
      if (r.status === "fulfilled") {
        anyOk = true;
        for (const item of r.value) {
          if (!merged.has(item.remoteId)) merged.set(item.remoteId, item);
        }
      } else if (!firstErr) {
        firstErr = r.reason;
      }
    }
    if (!anyOk && firstErr) {
      throw firstErr instanceof Error ? firstErr : new Error(String(firstErr));
    }

    const items = Array.from(merged.values());
    wyvernTotalCache.set(cacheKey, items.length);
    setCachedSourceItems(cacheKey, items);
    return { items, cached: false, upstreamTotal: items.length };
  }

  async getDetail(remoteId: string): Promise<UnifiedCardItem> {
    const res = await fetch(`${WYVERN_BASE}/characters/${encodeURIComponent(remoteId)}`, {
      headers: {
        Accept: "application/json",
        "User-Agent": "AtelierTavern/1.0 (+local-reader)",
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`WyvernChat detail HTTP ${res.status}`);
    const c = (await res.json()) as WyvernCharacter;
    return mapWyvernCard(c);
  }

  async downloadBinary(remoteId: string): Promise<DownloadedCardBinary> {
    const res = await fetch(`${WYVERN_BASE}/characters/${encodeURIComponent(remoteId)}`, {
      headers: {
        Accept: "application/json",
        "User-Agent": "AtelierTavern/1.0 (+local-reader)",
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`WyvernChat download HTTP ${res.status}`);
    const c = (await res.json()) as WyvernCharacter;
    const v3 = wyvernToV3CardJson(c);
    const bytes = new TextEncoder().encode(JSON.stringify(v3, null, 2));
    const safe = String(c.name || remoteId).replace(/[\\/:*?"<>|]/g, "_");
    return {
      bytes,
      filename: `${safe}.v3.json`,
      contentType: "application/json; charset=utf-8",
      coverUrl: c.avatar ? `/api/media?url=${encodeURIComponent(c.avatar)}` : undefined,
    };
  }
}
