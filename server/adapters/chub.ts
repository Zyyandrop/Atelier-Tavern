import type {
  CardSourceAdapter,
  DiscoverSearchParams,
  DownloadedCardBinary,
  UnifiedCardItem,
} from "./types";
import {
  getCachedSourceItems,
  loadPlaywrightCookieHeader,
  setCachedSourceItems,
} from "../cache/store";
import { chubDetailUrl, chubNodeToCard, type ChubCardNode } from "../../src/engine/chub-card";

const CHUB_API_BASE = "https://api.chub.ai";

interface ChubNode {
  id?: number;
  fullPath?: string;
  name?: string;
  tagline?: string;
  description?: string;
  topics?: string[];
  nTokens?: number;
  starCount?: number;
  lastActivityAt?: string;
  avatar_url?: string;
  max_res_url?: string;
  nsfw?: boolean;
  definition?: {
    first_mes?: string;
    description?: string;
    character_book?: { entries?: unknown[] };
  };
  related_lorebooks?: unknown[];
}

function mapChubNode(node: ChubNode): UnifiedCardItem {
  const fullPath = String(node.fullPath || node.id || "");
  const author = fullPath.includes("/") ? fullPath.split("/")[0] : "Chub Creator";
  const firstMes = String(node.definition?.first_mes || "");
  const lbEntries = Array.isArray(node.definition?.character_book?.entries)
    ? node.definition?.character_book?.entries.length || 0
    : Array.isArray(node.related_lorebooks)
    ? node.related_lorebooks.length
    : 0;
  const rawCover =
    node.avatar_url ||
    node.max_res_url ||
    (fullPath ? `https://avatars.charhub.io/avatars/${fullPath}/chara_card_v2.png` : "");
  const topics = Array.isArray(node.topics) ? node.topics.map(String) : [];
  const isExplicitSfw = /\(\s*sfw\s*\)|\bsfw\s+only\b/i.test(`${node.name || ""} ${node.tagline || ""}`);
  const isNsfw =
    !isExplicitSfw &&
    (Boolean(node.nsfw) ||
      topics.some((t) =>
        /^(?:nsfw|nsfl|smut|erotica|lewd|bdsm|fetish|bara|explicit|18\+|hentai|erp|breeding|knotting|non-?con|dub-?con)$/i.test(
          t.trim()
        )
      ) ||
      /\b(?:nsfw|smut|erotica|lewd|bdsm|fetish|bara|hentai|knotting)\b/i.test(
        `${node.name || ""} ${node.tagline || ""}`
      ));

  return {
    source: "chub",
    remoteId: fullPath,
    name: String(node.name || fullPath),
    author,
    tagline: String(node.tagline || "").trim() || String(node.description || "").slice(0, 140),
    description: String(node.description || node.definition?.description || ""),
    firstMesPreview: firstMes.slice(0, 600),
    tags: topics,
    tokenCount: Number(node.nTokens) || 0,
    hasLorebook: lbEntries > 0 || topics.some((t) => /lorebook/i.test(t)),
    lorebookCount: lbEntries,
    firstMesLength:
      firstMes.length ||
      Math.max(80, String(node.description || node.tagline || "").length),
    coverUrl: rawCover ? `/api/media?url=${encodeURIComponent(rawCover)}` : "",
    downloadFormat: "png",
    likes: Number(node.starCount) || 0,
    updatedAt: node.lastActivityAt,
    nsfw: isNsfw,
  };
}

function buildChubHeaders(chubApiKey?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Referer: "https://chub.ai/",
  };
  const key = (chubApiKey || "").trim();
  if (key) {
    headers["CH-API-KEY"] = key;
    headers.Authorization = `Bearer ${key}`;
  }
  const cookie = loadPlaywrightCookieHeader("chub");
  if (cookie) headers.Cookie = cookie;
  return headers;
}

const ZH_TO_EN_CHUB: Array<[RegExp, string]> = [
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
];

function translateChubQuery(raw: string): string {
  let out = raw.trim();
  for (const [re, en] of ZH_TO_EN_CHUB) {
    out = out.replace(re, en);
  }
  return out.replace(/\s+/g, " ").trim();
}

const chubTotalCache = new Map<string, number>();
/** Where Chub says the file of a card lies. A card that was renamed or moved keeps it under the old name. */
const chubFileUrls = new Map<string, string>();

export class ChubAdapter implements CardSourceAdapter {
  readonly id = "chub";
  readonly label = "Chub.ai";

  async search(params: DiscoverSearchParams): Promise<{
    items: UnifiedCardItem[];
    cached?: boolean;
    upstreamTotal?: number;
  }> {
    const q = translateChubQuery(params.query || "");
    const minTokensParam =
      params.workshopTag
        ? 0
        : params.minCraftTier === "S"
        ? 2800
        : params.minCraftTier === "A"
        ? params.allowNsfw
          ? 500
          : 1500
        : params.minCraftTier === "B"
        ? params.allowNsfw
          ? 300
          : 800
        : 0;

    // Build rich multi-channel specs so deep Furry/Anthro/Kemono/Bara/Dragon/Werewolf cards flood the pool
    interface ChubSpec {
      search: string;
      topic: string;
      page: number;
      minTokens: number;
    }
    const specs: ChubSpec[] = [];
    if (params.workshopTag) {
      specs.push({
        search: "",
        topic: params.workshopTag.replace(/^#/, "").trim(),
        page: 1,
        minTokens: 0,
      });
    } else if (q) {
      if (params.requireFurryOnly) {
        specs.push(
          { search: q, topic: "Anthro", page: 1, minTokens: minTokensParam },
          { search: q, topic: "Furry", page: 1, minTokens: minTokensParam },
          { search: `${q} anthro`, topic: "", page: 1, minTokens: minTokensParam },
          { search: q, topic: "Furry", page: 2, minTokens: minTokensParam }
        );
      } else {
        specs.push(
          { search: q, topic: "", page: 1, minTokens: minTokensParam },
          { search: q, topic: "", page: 2, minTokens: minTokensParam }
        );
      }
    } else if (params.requireFurryOnly) {
      specs.push(
        { search: "", topic: "Anthro", page: 1, minTokens: minTokensParam },
        { search: "", topic: "Furry", page: 1, minTokens: minTokensParam },
        { search: "", topic: "Furry", page: 2, minTokens: minTokensParam },
        { search: "anthro", topic: "", page: 1, minTokens: minTokensParam },
        { search: "anthro", topic: "", page: 2, minTokens: minTokensParam },
        { search: "kemono", topic: "", page: 1, minTokens: Math.min(minTokensParam, 1200) },
        { search: "bara", topic: "", page: 1, minTokens: Math.min(minTokensParam, 1200) },
        { search: "", topic: "Werewolf", page: 1, minTokens: minTokensParam },
        { search: "", topic: "Dragon", page: 1, minTokens: minTokensParam },
        { search: "", topic: "Monster", page: 1, minTokens: Math.max(minTokensParam, 1800) },
        { search: "", topic: "Non-human", page: 1, minTokens: Math.max(minTokensParam, 2000) },
        { search: "", topic: "Non-human", page: 2, minTokens: Math.max(minTokensParam, 2000) }
      );
      if (params.allowNsfw) {
        specs.push(
          { search: "", topic: "Bara", page: 1, minTokens: 0 },
          { search: "", topic: "Bara", page: 2, minTokens: 0 },
          { search: "furry nsfw", topic: "", page: 1, minTokens: 0 },
          { search: "anthro bara", topic: "", page: 1, minTokens: 0 },
          { search: "werewolf dominant", topic: "", page: 1, minTokens: 0 },
          { search: "furry smut", topic: "", page: 1, minTokens: 0 }
        );
      }
    } else {
      specs.push(
        { search: "", topic: "", page: 1, minTokens: minTokensParam },
        { search: "", topic: "", page: 2, minTokens: minTokensParam }
      );
    }

    const cacheKey = `chub:pool:v3:${q.toLowerCase()}:furry=${params.requireFurryOnly}:tag=${params.workshopTag || ""}:tier=${params.minCraftTier || "all"}:nsfw=${Boolean(params.allowNsfw)}:nsfl=${Boolean(params.allowNsfl)}:key=${Boolean(params.chubApiKey)}:${params.sort}`;
    if (!params.refresh) {
      const cached = getCachedSourceItems(cacheKey);
      if (cached) {
        return {
          items: cached,
          cached: true,
          upstreamTotal: chubTotalCache.get(cacheKey) ?? cached.length,
        };
      }
    }

    const fetchSpec = async (
      spec: ChubSpec
    ): Promise<{ items: UnifiedCardItem[]; count: number }> => {
      const url = new URL(`${CHUB_API_BASE}/search`);
      if (spec.search) url.searchParams.set("search", spec.search);
      if (spec.topic) url.searchParams.set("topics", spec.topic);
      if (spec.minTokens > 0) url.searchParams.set("min_tokens", String(spec.minTokens));
      url.searchParams.set("first", "40");
      url.searchParams.set("page", String(spec.page));
      url.searchParams.set("namespace", "characters");
      url.searchParams.set("nsfw", params.allowNsfw ? "true" : "false");
      url.searchParams.set("nsfl", params.allowNsfl ? "true" : "false");
      url.searchParams.set("include_forks", "false");
      url.searchParams.set(
        "sort",
        params.sort === "latest"
          ? "last_activity_at"
          : params.sort === "popular" || params.allowNsfw
          ? "star_count"
          : "n_tokens"
      );

      const res = await fetch(url.toString(), {
        headers: buildChubHeaders(params.chubApiKey),
        signal: AbortSignal.timeout(9500),
      });

      if (!res.ok) {
        const snippet = (await res.text().catch(() => "")).slice(0, 120);
        if (res.status === 403) {
          throw new Error("Chub.ai 当前网络地区受限或触发防护 (HTTP 403)，已自动降级");
        }
        throw new Error(`Chub.ai HTTP ${res.status}: ${snippet}`);
      }

      const json = (await res.json()) as {
        data?: { nodes?: ChubNode[]; count?: number };
        nodes?: ChubNode[];
        count?: number;
      };
      const nodes = json.data?.nodes || json.nodes || [];
      const count = Number(json.data?.count ?? json.count) || nodes.length;
      for (const node of nodes) if (node.fullPath && node.max_res_url) chubFileUrls.set(node.fullPath, node.max_res_url);
      return { items: nodes.map(mapChubNode), count };
    };

    const settled = await Promise.allSettled(specs.map(fetchSpec));
    const merged = new Map<string, UnifiedCardItem>();
    let anyOk = false;
    let firstErr: unknown = null;
    for (const r of settled) {
      if (r.status === "fulfilled") {
        anyOk = true;
        for (const item of r.value.items) {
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
    chubTotalCache.set(cacheKey, items.length);
    setCachedSourceItems(cacheKey, items);
    return { items, cached: false, upstreamTotal: items.length };
  }

  async getDetail(remoteId: string): Promise<UnifiedCardItem> {
    const res = await fetch(
      `${CHUB_API_BASE}/api/characters/${encodeURI(remoteId)}?full=true`,
      {
        headers: buildChubHeaders(),
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!res.ok) throw new Error(`Chub.ai detail HTTP ${res.status}`);
    const json = (await res.json()) as { node?: ChubNode };
    return mapChubNode(json.node || (json as unknown as ChubNode));
  }

  async downloadBinary(remoteId: string): Promise<DownloadedCardBinary> {
    // 1. Prefer V2/V3 PNG card from Charhub avatar CDN
    const ownUrl = `https://avatars.charhub.io/avatars/${encodeURI(remoteId)}/chara_card_v2.png`;
    for (const pngUrl of new Set([ownUrl, chubFileUrls.get(remoteId)])) {
      if (!pngUrl) continue;
      try {
        const pngRes = await fetch(pngUrl, {
          headers: buildChubHeaders(),
          signal: AbortSignal.timeout(12000),
        });
        if (pngRes.ok) {
          const bytes = new Uint8Array(await pngRes.arrayBuffer());
          const safe = remoteId.replace(/[\\/:*?"<>|]/g, "_");
          return {
            bytes,
            filename: `${safe}.png`,
            contentType: "image/png",
            coverUrl: `/api/media?url=${encodeURIComponent(pngUrl)}`,
          };
        }
      } catch {
        // Fallback to JSON API
      }
    }

    // 2. The picture is gone: the text of the card is still there
    const res = await fetch(chubDetailUrl(remoteId), {
      headers: buildChubHeaders(),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`Chub.ai download HTTP ${res.status}`);
    const { node } = (await res.json()) as { node?: ChubCardNode };
    const card = chubNodeToCard(node, remoteId);
    if (!card) throw new Error("Chub.ai: 作者没有公开这张卡的内容");
    const bytes = new TextEncoder().encode(JSON.stringify(card, null, 2));
    const safe = remoteId.replace(/[\\/:*?"<>|]/g, "_");
    return {
      bytes,
      filename: `${safe}.v2.json`,
      contentType: "application/json; charset=utf-8",
      coverUrl: node?.max_res_url ? `/api/media?url=${encodeURIComponent(node.max_res_url)}` : undefined,
    };
  }
}
