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

const RISU_BASE = "https://realm.risuai.net";

interface RisuCardRaw {
  id: string;
  name?: string;
  authorname?: string;
  desc?: string;
  tags?: string[];
  hasLore?: boolean;
  hasEmotion?: boolean;
  download?: string;
  img?: string;
  nsfw?: boolean;
  date?: number;
}

function buildBrowserHeaders(siteKey: string, origin: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9,zh-CN;q=0.8",
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Referer: `${origin}/`,
    Origin: origin,
  };
  // Persistent local Playwright session cookie hook (server/data/sessions/<siteKey>.json)
  const cookie = loadPlaywrightCookieHeader(siteKey);
  if (cookie) headers.Cookie = cookie;
  return headers;
}

function mapRisuCard(c: RisuCardRaw): UnifiedCardItem {
  const tags = Array.isArray(c.tags) ? c.tags.map(String) : [];
  const desc = String(c.desc || "");
  const coverRaw = c.img
    ? c.img.startsWith("http")
      ? c.img
      : `${RISU_BASE}/api/v1/assets/${c.img}`
    : "";
  return {
    source: "risurealm",
    remoteId: String(c.id),
    name: String(c.name || c.id),
    author: String(c.authorname || "RisuRealm Creator"),
    tagline: desc.slice(0, 140),
    description: desc,
    firstMesPreview: desc.slice(0, 400),
    tags,
    tokenCount: Math.max(1600, Math.ceil(desc.length * 1.2)),
    hasLorebook: Boolean(c.hasLore),
    lorebookCount: c.hasLore ? 1 : 0,
    firstMesLength: Math.max(220, desc.length),
    coverUrl: coverRaw ? `/api/media?url=${encodeURIComponent(coverRaw)}` : "",
    downloadFormat: "charx",
    likes: Number(c.download) || 0,
    updatedAt: c.date ? new Date(c.date * 1000).toISOString() : undefined,
    nsfw: Boolean(c.nsfw),
  };
}

/**
 * Protected-site adapter for RisuRealm (with persistent Playwright Cookie/Session support
 * via `server/data/sessions/risurealm.json` and local JSON index cache).
 */
export class RisuRealmAdapter implements CardSourceAdapter {
  readonly id = "risurealm";
  readonly label = "RisuRealm (.charx)";

  async search(params: DiscoverSearchParams): Promise<{
    items: UnifiedCardItem[];
    cached?: boolean;
  }> {
    const baseQ = (params.query || "").trim();
    const q =
      params.requireFurryOnly && !/furry|anthro|kemono/i.test(baseQ)
        ? `${baseQ} furry`.trim()
        : baseQ;
    const cacheKey = `risurealm:${q.toLowerCase()}:${params.sort}:${params.page}`;
    if (!params.refresh) {
      const cached = getCachedSourceItems(cacheKey);
      if (cached) return { items: cached, cached: true };
    }

    const url = new URL(`${RISU_BASE}/api/v1/cards`);
    url.searchParams.set("page", String(Math.max(1, params.page)));
    url.searchParams.set(
      "sort",
      params.sort === "latest" ? "latest" : params.sort === "popular" ? "download" : "recommended"
    );
    if (q) url.searchParams.set("search", q);

    const res = await fetch(url.toString(), {
      headers: buildBrowserHeaders("risurealm", RISU_BASE),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      throw new Error(
        `RisuRealm 暂不可达或受 Cloudflare 保护 (HTTP ${res.status})，可放入本地会话 server/data/sessions/risurealm.json 后刷新`
      );
    }

    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("application/json")) {
      throw new Error("RisuRealm 返回非 JSON 页面（可能受防护拦截），已自动降级");
    }

    const json = (await res.json()) as { cards?: RisuCardRaw[] };
    const items = (json.cards || []).map(mapRisuCard);
    setCachedSourceItems(cacheKey, items);
    return { items, cached: false };
  }

  async getDetail(remoteId: string): Promise<UnifiedCardItem> {
    const res = await fetch(`${RISU_BASE}/api/v1/card/${encodeURIComponent(remoteId)}`, {
      headers: buildBrowserHeaders("risurealm", RISU_BASE),
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) throw new Error(`RisuRealm detail HTTP ${res.status}`);
    const json = (await res.json()) as RisuCardRaw;
    return mapRisuCard(json);
  }

  async downloadBinary(remoteId: string): Promise<DownloadedCardBinary> {
    const url = `${RISU_BASE}/api/v1/download/charx-v3/${encodeURIComponent(remoteId)}?non_commercial=true`;
    const res = await fetch(url, {
      headers: buildBrowserHeaders("risurealm", RISU_BASE),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`RisuRealm .charx download HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    return {
      bytes,
      filename: `${remoteId.replace(/[\\/:*?"<>|]/g, "_")}.charx`,
      contentType: "application/zip",
    };
  }
}
