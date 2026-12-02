import type {
  CardSourceAdapter,
  DiscoverSearchParams,
  DownloadedCardBinary,
  UnifiedCardItem,
} from "./types";
import { getCachedSourceItems, setCachedSourceItems } from "../cache/store";

const PYGMALION_API = "https://server.pygmalion.chat";

interface PygmalionCharacter {
  id: string;
  displayName?: string;
  avatarUrl?: string;
  description?: string;
  source?: string;
  views?: number;
  downloads?: number;
  isPublic?: boolean;
  isSensitive?: boolean;
  tags?: string[];
  createdAt?: string;
  updatedAt?: string;
  owner?: { displayName?: string; username?: string };
  chatCount?: number;
  personalityTokenCount?: number;
}

const ZH_TO_EN_PYG: Array<[RegExp, string]> = [
  [/^(?:福瑞|兽人|毛绒)$/i, "furry"],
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

function translatePygQuery(raw: string): string {
  let out = raw.trim();
  for (const [re, en] of ZH_TO_EN_PYG) {
    out = out.replace(re, en);
  }
  return out.replace(/\s+/g, " ").trim();
}

function mapPygCharacter(c: PygmalionCharacter): UnifiedCardItem {
  const tags = Array.isArray(c.tags)
    ? c.tags.map((t) => String(t).trim()).filter(Boolean)
    : [];
  const desc = String(c.description || "");
  const tokens =
    typeof c.personalityTokenCount === "number" && c.personalityTokenCount > 0
      ? c.personalityTokenCount
      : Math.max(450, Math.ceil(desc.length / 3.5));

  return {
    source: "pygmalion",
    remoteId: String(c.id),
    name: String(c.displayName || "Untitled"),
    author: String(c.owner?.displayName || c.owner?.username || "Pygmalion Creator"),
    tagline: desc.slice(0, 160),
    description: desc,
    firstMesPreview: desc.slice(0, 400),
    tags,
    tokenCount: tokens,
    hasLorebook: false,
    lorebookCount: 0,
    firstMesLength: Math.max(80, desc.length),
    coverUrl: c.avatarUrl ? `/api/media?url=${encodeURIComponent(c.avatarUrl)}` : "",
    downloadFormat: "json",
    likes: Number(c.downloads) || Number(c.views) || 0,
    updatedAt: c.updatedAt || c.createdAt,
    nsfw: Boolean(c.isSensitive) || tags.some((t) => /^(nsfw|nsfl|18\+)$/i.test(t)),
  };
}

const pygTotalCache = new Map<string, number>();

export class PygmalionAdapter implements CardSourceAdapter {
  readonly id = "pygmalion";
  readonly label = "Pygmalion.chat";

  async search(params: DiscoverSearchParams): Promise<{
    items: UnifiedCardItem[];
    cached?: boolean;
    upstreamTotal?: number;
  }> {
    const baseQ = translatePygQuery(params.query || "");
    const effectiveQuery = params.workshopTag
      ? params.workshopTag.replace(/^#/, "").trim()
      : baseQ
      ? params.requireFurryOnly && !/furry|anthro/i.test(baseQ)
        ? `${baseQ} furry`
        : baseQ
      : params.requireFurryOnly
      ? "furry"
      : "";

    const cacheKey = `pygmalion:pool:v2:${effectiveQuery.toLowerCase()}:nsfw=${Boolean(params.allowNsfw)}:${params.sort}`;
    if (!params.refresh) {
      const cached = getCachedSourceItems(cacheKey);
      if (cached) {
        return {
          items: cached,
          cached: true,
          upstreamTotal: pygTotalCache.get(cacheKey) ?? cached.length,
        };
      }
    }

    const orderBy =
      params.sort === "latest"
        ? "CHARACTER_ORDER_BY_NEWEST"
        : "CHARACTER_ORDER_BY_DOWNLOADS";

    const queryBatch = async (
      q: string,
      pageNum: number,
      onlySensitive = false
    ): Promise<{ characters: PygmalionCharacter[]; totalItems: number; onlySensitive: boolean }> => {
      const res = await fetch(
        `${PYGMALION_API}/galatea.v1.PublicCharacterService/CharacterSearch`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "User-Agent": "AtelierTavern/1.0",
          },
          body: JSON.stringify({
            query: q,
            page: pageNum,
            pageSize: 32,
            includeSensitive: Boolean(params.allowNsfw),
            ...(onlySensitive ? { onlySensitive: true } : {}),
            orderBy,
          }),
          signal: AbortSignal.timeout(10000),
        }
      );
      if (!res.ok) throw new Error(`Pygmalion HTTP ${res.status}`);
      const json = (await res.json()) as {
        characters?: PygmalionCharacter[];
        totalItems?: string | number;
      };
      const chars = Array.isArray(json.characters) ? json.characters : [];
      return {
        characters: chars,
        totalItems: Number(json.totalItems) || chars.length,
        onlySensitive,
      };
    };

    const queryPairs: Array<[string, number, boolean]> =
      !baseQ && !params.workshopTag && params.requireFurryOnly
        ? [
            ["furry", 1, false],
            ["furry", 2, false],
            ["anthro", 1, false],
            ["dragon", 1, false],
            ["werewolf", 1, false],
            ["kemono", 1, false],
            ...(params.allowNsfw
              ? ([
                  ["furry", 1, true],
                  ["anthro", 1, true],
                  ["wolf", 1, true],
                  ["bara", 1, true],
                ] as Array<[string, number, boolean]>)
              : []),
          ]
        : [
            [effectiveQuery, 1, false],
            [effectiveQuery, 2, false],
            ...(params.allowNsfw
              ? ([[effectiveQuery || "furry", 1, true]] as Array<[string, number, boolean]>)
              : []),
          ];

    const settled = await Promise.allSettled(
      queryPairs.map(([q, p, sens]) => queryBatch(q, p, sens))
    );
    const merged = new Map<string, UnifiedCardItem>();
    let anyOk = false;
    let firstErr: unknown = null;

    for (const r of settled) {
      if (r.status === "fulfilled") {
        anyOk = true;
        for (const c of r.value.characters) {
          if (!c?.id) continue;
          if (!merged.has(c.id)) {
            const mapped = mapPygCharacter(c);
            if (r.value.onlySensitive) mapped.nsfw = true;
            merged.set(c.id, mapped);
          }
        }
      } else if (!firstErr) {
        firstErr = r.reason;
      }
    }

    if (!anyOk && firstErr) {
      throw firstErr instanceof Error ? firstErr : new Error(String(firstErr));
    }

    const items = Array.from(merged.values());
    pygTotalCache.set(cacheKey, items.length);
    setCachedSourceItems(cacheKey, items);
    return { items, cached: false, upstreamTotal: items.length };
  }

  async getDetail(remoteId: string): Promise<UnifiedCardItem> {
    const res = await fetch(
      `${PYGMALION_API}/api/export/character/${encodeURIComponent(remoteId)}/v2`,
      {
        headers: { Accept: "application/json", "User-Agent": "AtelierTavern/1.0" },
        signal: AbortSignal.timeout(12000),
      }
    );
    if (!res.ok) throw new Error(`Pygmalion detail HTTP ${res.status}`);
    const j = (await res.json()) as {
      character?: { data?: Record<string, unknown> };
      data?: Record<string, unknown>;
    };
    const d = j.character?.data || j.data || {};
    const firstMes = String(d.first_mes || "");
    const desc = String(d.description || "");
    const avatar = String(d.avatar || "");
    return {
      source: "pygmalion",
      remoteId,
      name: String(d.name || "Untitled"),
      author: String(d.creator || "Pygmalion Creator"),
      tagline: desc.slice(0, 160),
      description: desc,
      firstMesPreview: firstMes.slice(0, 600),
      tags: Array.isArray(d.tags) ? d.tags.map(String) : [],
      tokenCount: Math.ceil((desc.length + firstMes.length) / 3.8),
      hasLorebook: Boolean(d.character_book),
      lorebookCount: 0,
      firstMesLength: firstMes.length,
      coverUrl: avatar ? `/api/media?url=${encodeURIComponent(avatar)}` : "",
      downloadFormat: "json",
      nsfw: false,
    };
  }

  async downloadBinary(remoteId: string): Promise<DownloadedCardBinary> {
    const res = await fetch(
      `${PYGMALION_API}/api/export/character/${encodeURIComponent(remoteId)}/v2`,
      {
        headers: { Accept: "application/json", "User-Agent": "AtelierTavern/1.0" },
        signal: AbortSignal.timeout(15000),
      }
    );
    if (!res.ok) throw new Error(`Pygmalion export HTTP ${res.status}`);
    const j = (await res.json()) as {
      character?: { spec?: string; spec_version?: string; data?: Record<string, unknown> };
      data?: Record<string, unknown>;
    };
    const cardObj = j.character?.data
      ? j.character
      : { spec: "chara_card_v2", spec_version: "2.0", data: j.data || {} };
    const name = String(cardObj.data?.name || remoteId);
    const avatar = String(cardObj.data?.avatar || "");
    const bytes = new TextEncoder().encode(JSON.stringify(cardObj, null, 2));
    const safe = name.replace(/[\\/:*?"<>|]/g, "_");
    return {
      bytes,
      filename: `${safe}.v2.json`,
      contentType: "application/json; charset=utf-8",
      coverUrl: avatar ? `/api/media?url=${encodeURIComponent(avatar)}` : undefined,
    };
  }
}
