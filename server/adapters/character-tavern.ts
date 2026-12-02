import type {
  CardSourceAdapter,
  DiscoverSearchParams,
  DownloadedCardBinary,
  UnifiedCardItem,
} from "./types";
import { getCachedSourceItems, setCachedSourceItems } from "../cache/store";

const CT_BASE = "https://character-tavern.com";

interface CtHit {
  id?: string;
  path?: string;
  name?: string;
  author?: string;
  tagline?: string;
  contentWarnings?: string[];
  permanentTokens?: number;
  tags?: string[];
  hasLorebook?: boolean;
  isNSFW?: boolean;
  downloads?: number;
  likes?: number;
}

function decodeSvelteDevalue(arr: unknown[], rootIdx = 0): unknown {
  const seen = new Map<number, unknown>();
  const walk = (i: unknown): unknown => {
    if (typeof i !== "number") return i;
    if (i < 0 || i >= arr.length) return null;
    if (seen.has(i)) return seen.get(i);
    const v = arr[i];
    if (v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) {
      const out: unknown[] = [];
      seen.set(i, out);
      for (const x of v) out.push(walk(x));
      return out;
    }
    const out: Record<string, unknown> = {};
    seen.set(i, out);
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      out[k] = walk(val);
    }
    return out;
  };
  return walk(rootIdx);
}

function mapCtHit(c: CtHit, hintTag?: string): UnifiedCardItem {
  const path = String(c.path || c.id || "");
  const author =
    String(c.author || "").trim() ||
    (path.includes("/") ? path.split("/")[0] : "CT Creator");
  const tagline = String(c.tagline || "").trim();
  const coverUrl = path ? `https://cards.character-tavern.com/${path}.png` : "";
  const warnings = Array.isArray(c.contentWarnings) ? c.contentWarnings.map(String) : [];
  const rawTags = Array.isArray(c.tags) ? c.tags.map(String) : [];
  const tags = Array.from(new Set([...rawTags, ...(hintTag ? [hintTag] : [])])).filter(Boolean);
  const tokens = Number(c.permanentTokens) || 800;
  const isNsfw =
    Boolean(c.isNSFW) ||
    warnings.some((w) => /nsfw|sexual|explicit|gore|rape|non-?con/i.test(w));

  return {
    source: "charactertavern",
    remoteId: path,
    name: String(c.name || path || "Untitled"),
    author,
    tagline,
    description: tagline,
    firstMesPreview: tagline,
    tags,
    tokenCount: tokens,
    hasLorebook: Boolean(c.hasLorebook),
    lorebookCount: c.hasLorebook ? 1 : 0,
    firstMesLength: tokens >= 1500 ? 320 : 120,
    coverUrl: coverUrl ? `/api/media?url=${encodeURIComponent(coverUrl)}` : "",
    downloadFormat: "png",
    likes: Number(c.likes) || Number(c.downloads) || 0,
    nsfw: isNsfw,
  };
}

export class CharacterTavernAdapter implements CardSourceAdapter {
  readonly id = "charactertavern";
  readonly label = "CharacterTavern";

  async search(params: DiscoverSearchParams): Promise<{
    items: UnifiedCardItem[];
    cached?: boolean;
    upstreamTotal?: number;
  }> {
    const q = (params.query || "").trim();
    const minTokens =
      params.workshopTag
        ? 0
        : params.minCraftTier === "S"
        ? 3000
        : params.minCraftTier === "A"
        ? 1500
        : params.minCraftTier === "B"
        ? 900
        : 0;

    const specs: Array<{ query: string; page: number; hintTag?: string }> = params.workshopTag
      ? [{ query: params.workshopTag.replace(/^#/, "").trim(), page: 1 }]
      : q
      ? [
          { query: q, page: 1 },
          { query: `${q} anthro`, page: 1, hintTag: "Anthro" },
        ]
      : params.requireFurryOnly
      ? [
          { query: "anthro", page: 1, hintTag: "Anthro" },
          { query: "anthro", page: 2, hintTag: "Anthro" },
          { query: "furry", page: 1, hintTag: "Furry" },
          { query: "furry", page: 2, hintTag: "Furry" },
          { query: "kemono", page: 1, hintTag: "Kemono" },
          { query: "bara", page: 1, hintTag: "Bara" },
          { query: "dragon anthro", page: 1, hintTag: "Dragon" },
          { query: "werewolf", page: 1, hintTag: "Werewolf" },
        ]
      : [
          { query: "", page: 1 },
          { query: "", page: 2 },
        ];

    const cacheKey = `ct:v3:${q.toLowerCase()}:furry=${params.requireFurryOnly}:tier=${params.minCraftTier || "all"}`;
    if (!params.refresh) {
      const cached = getCachedSourceItems(cacheKey);
      if (cached) return { items: cached, cached: true, upstreamTotal: cached.length };
    }

    const fetchSpec = async (sp: {
      query: string;
      page: number;
      hintTag?: string;
    }): Promise<UnifiedCardItem[]> => {
      const url = new URL(`${CT_BASE}/search/cards/__data.json`);
      if (sp.query) url.searchParams.set("query", sp.query);
      if (minTokens > 0) url.searchParams.set("minimum_tokens", String(minTokens));
      url.searchParams.set("page", String(sp.page));

      const res = await fetch(url.toString(), {
        headers: {
          Accept: "application/json",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`CharacterTavern HTTP ${res.status}`);
      const rawText = await res.text();
      const firstLine = rawText.split("\n")[0]?.trim();
      if (!firstLine) return [];
      const json = JSON.parse(firstLine) as {
        nodes?: Array<{ data?: unknown[] }>;
      };
      const nodeData = json.nodes?.[2]?.data;
      if (!Array.isArray(nodeData)) return [];
      const decoded = decodeSvelteDevalue(nodeData, 0) as {
        searchResults?: { hits?: CtHit[] };
      };
      const hits = decoded?.searchResults?.hits;
      if (!Array.isArray(hits)) return [];
      return hits.map((h) => mapCtHit(h, sp.hintTag));
    };

    const settled = await Promise.allSettled(specs.map(fetchSpec));
    const merged = new Map<string, UnifiedCardItem>();
    let anyOk = false;
    let firstErr: unknown = null;
    for (const r of settled) {
      if (r.status === "fulfilled") {
        anyOk = true;
        for (const item of r.value) {
          if (item.remoteId && !merged.has(item.remoteId)) merged.set(item.remoteId, item);
        }
      } else if (!firstErr) {
        firstErr = r.reason;
      }
    }
    if (!anyOk && firstErr) {
      throw firstErr instanceof Error ? firstErr : new Error(String(firstErr));
    }
    const items = Array.from(merged.values());
    setCachedSourceItems(cacheKey, items);
    return { items, cached: false, upstreamTotal: items.length };
  }

  async getDetail(remoteId: string): Promise<UnifiedCardItem> {
    return {
      source: "charactertavern",
      remoteId,
      name: remoteId.split("/").pop() || remoteId,
      author: remoteId.includes("/") ? remoteId.split("/")[0] : "CT Creator",
      tagline: "",
      description: "",
      firstMesPreview: "",
      tags: ["Furry"],
      tokenCount: 1500,
      hasLorebook: false,
      lorebookCount: 0,
      firstMesLength: 200,
      coverUrl: `/api/media?url=${encodeURIComponent(`https://cards.character-tavern.com/${remoteId}.png`)}`,
      downloadFormat: "png",
    };
  }

  async downloadBinary(remoteId: string): Promise<DownloadedCardBinary> {
    const pngUrl = `https://cards.character-tavern.com/${encodeURI(remoteId)}.png`;
    const res = await fetch(pngUrl, {
      headers: { "User-Agent": "Mozilla/5.0 Chrome/131.0.0.0" },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`CharacterTavern download HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const safe = remoteId.replace(/[\\/:*?"<>|]/g, "_");
    return {
      bytes,
      filename: `${safe}.png`,
      contentType: "image/png",
      coverUrl: `/api/media?url=${encodeURIComponent(pngUrl)}`,
    };
  }
}
