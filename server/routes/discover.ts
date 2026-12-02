import { Hono } from "hono";
import { ADAPTERS, downloadFromDirectUrl, getAdapter } from "../adapters";
import type { DiscoverSearchParams, UnifiedCardItem } from "../adapters/types";
import { readFilterConfig, writeFilterConfig } from "../cache/store";
import { runCleanFilterPipeline } from "../filter/clean-filter";

export const discoverRoute = new Hono();

interface CompactedPoolEntry {
  createdAt: number;
  items: UnifiedCardItem[];
  filteredOutCount: number;
  sources: Array<{
    source: string;
    label: string;
    ok: boolean;
    count: number;
    cached?: boolean;
    error?: string;
  }>;
}

const compactedPoolCache = new Map<string, CompactedPoolEntry>();
const POOL_TTL_MS = 3 * 60 * 1000;

discoverRoute.get("/filter-config", (c) => {
  return c.json(readFilterConfig());
});

discoverRoute.put("/filter-config", async (c) => {
  const body = await c.req.json();
  const saved = writeFilterConfig(body);
  compactedPoolCache.clear();
  return c.json(saved);
});

discoverRoute.post("/verify-chub", async (c) => {
  let body: { apiKey?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    // ignore
  }
  const key = String(body.apiKey || "").trim();
  if (!key) {
    return c.json({ ok: false, unlockedNsfwCount: 0, totalReturned: 0, message: "请先粘贴 Chub.ai API Key（CH-...）" });
  }
  try {
    const url = "https://api.chub.ai/search?topics=Furry&nsfw=true&nsfl=false&first=12&page=1&namespace=characters&sort=star_count";
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        Referer: "https://chub.ai/",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        "CH-API-KEY": key,
        Authorization: `Bearer ${key}`,
      },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) {
      return c.json({ ok: false, unlockedNsfwCount: 0, totalReturned: 0, message: `Chub 返回 HTTP ${res.status}，请核对 Key 是否正确` });
    }
    const j = (await res.json()) as { data?: { nodes?: Array<Record<string, unknown>> }; nodes?: Array<Record<string, unknown>> };
    const nodes = j.data?.nodes || j.nodes || [];
    const nsfwCount = nodes.filter((n) => {
      const topics = Array.isArray(n.topics) ? n.topics.map(String) : [];
      return Boolean(n.nsfw) || topics.some((t) => /^(?:nsfw|smut|erotica|lewd|bdsm|bara|explicit|18\+)$/i.test(t.trim()));
    }).length;
    return c.json({
      ok: true,
      unlockedNsfwCount: nsfwCount,
      totalReturned: nodes.length,
      message:
        nsfwCount > 0
          ? `已成功解锁 Chub 18+ 成人兽人库！（实测首批 12 张命中 ${nsfwCount} 张 18+ 卡）`
          : `已连通 Chub 接口（返回 ${nodes.length} 张），请确认你的 Chub 网页账号设置中已开启「Show NSFW」开关。`,
    });
  } catch (err: unknown) {
    return c.json({
      ok: false,
      unlockedNsfwCount: 0,
      totalReturned: 0,
      message: `连接 Chub 失败：${err instanceof Error ? err.message : String(err)}`,
    });
  }
});

discoverRoute.get("/search", async (c) => {
  const config = readFilterConfig();
  const query = (c.req.query("q") || c.req.query("query") || "").trim();
  const genre = (c.req.query("genre") || "").trim() || undefined;
  const species = (c.req.query("species") || "").trim() || undefined;
  const gender = (c.req.query("gender") || "").trim() || undefined;
  const language = (c.req.query("language") || "").trim() || undefined;
  const workshopTag = (c.req.query("workshopTag") || "").trim() || undefined;
  const styleRaw = (c.req.query("styleStandard") || "").trim();
  const styleStandard: "asian_kemono" | "all_furry" =
    styleRaw === "asian_kemono" ? "asian_kemono" : "all_furry";
  const tierRaw = (c.req.query("minCraftTier") || "").trim();
  const minCraftTier: "all" | "S" | "A" | "B" =
    tierRaw === "S" || tierRaw === "A" || tierRaw === "B" ? tierRaw : "all";
  const ratingRaw = (c.req.query("contentRating") || "12+").trim();
  const allowNsfw =
    ratingRaw === "18+" || ratingRaw === "18+_intense" || !config.blockNsfw;
  const allowNsfl = ratingRaw === "18+_intense";
  const onlyNsfw =
    allowNsfw && (c.req.query("onlyNsfw") === "1" || c.req.query("onlyNsfw") === "true");
  const sortRaw = (c.req.query("sort") || "depth").trim();
  const sort: DiscoverSearchParams["sort"] =
    sortRaw === "popular" || sortRaw === "latest" || sortRaw === "random"
      ? sortRaw
      : "depth";
  const page = Math.max(1, Number(c.req.query("page")) || 1);
  const limit = Math.min(40, Math.max(6, Number(c.req.query("limit")) || 24));
  const requireLorebookParam = c.req.query("requireLorebook");
  const requireLorebook =
    requireLorebookParam !== undefined
      ? requireLorebookParam !== "false" && requireLorebookParam !== "0"
      : config.requireLorebookDefault;
  const requireFurryParam = c.req.query("requireFurryOnly");
  const requireFurryOnly =
    requireFurryParam !== undefined
      ? requireFurryParam !== "false" && requireFurryParam !== "0"
      : config.requireFurryOnly;
  const refresh = c.req.query("refresh") === "1" || c.req.query("refresh") === "true";
  const sourceFilter = (c.req.query("source") || "").trim();

  const poolKey = JSON.stringify({
    query: query.toLowerCase(),
    genre,
    species,
    gender,
    language,
    workshopTag,
    styleStandard,
    minCraftTier,
    ratingRaw,
    allowNsfw,
    allowNsfl,
    onlyNsfw,
    avoidHash: (config.nsfwAvoidList || []).join(","),
    minTokens: config.minTokens,
    hasChubKey: Boolean(config.chubApiKey),
    sort,
    requireLorebook,
    requireFurryOnly,
    sourceFilter,
  });

  const cachedPool = !refresh ? compactedPoolCache.get(poolKey) : undefined;
  if (cachedPool && Date.now() - cachedPool.createdAt < POOL_TTL_MS && sort !== "random") {
    const total = cachedPool.items.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;
    return c.json({
      items: cachedPool.items.slice(start, start + limit),
      total,
      totalPages,
      currentPage: safePage,
      filteredOutCount: cachedPool.filteredOutCount,
      sources: cachedPool.sources,
      filterConfig: config,
    });
  }

  const activeAdapters = sourceFilter
    ? ADAPTERS.filter((a) => a.id === sourceFilter)
    : ADAPTERS;

  const params: DiscoverSearchParams = {
    query,
    genre,
    species,
    gender,
    language,
    workshopTag,
    styleStandard,
    minCraftTier,
    allowNsfw,
    allowNsfl,
    chubApiKey: config.chubApiKey,
    sort,
    page: 1,
    limit,
    requireLorebook,
    requireFurryOnly,
    refresh,
  };

  const results = await Promise.allSettled(
    activeAdapters.map(async (adapter) => {
      const r = await adapter.search(params);
      return {
        adapter,
        items: r.items,
        cached: r.cached,
      };
    })
  );

  const rawCombined: UnifiedCardItem[] = [];
  const sources: CompactedPoolEntry["sources"] = [];

  results.forEach((res, idx) => {
    const adapter = activeAdapters[idx];
    if (res.status === "fulfilled") {
      rawCombined.push(...res.value.items);
      sources.push({
        source: adapter.id,
        label: adapter.label,
        ok: true,
        count: res.value.items.length,
        cached: res.value.cached,
      });
    } else {
      const errMsg =
        res.reason instanceof Error ? res.reason.message : String(res.reason);
      sources.push({
        source: adapter.id,
        label: adapter.label,
        ok: false,
        count: 0,
        error: errMsg,
      });
    }
  });

  // Compact & filter ENTIRE aggregated pool BEFORE paginating -> zero empty pages!
  const effectiveMinTokens = workshopTag
    ? Math.min(config.minTokens, 200)
    : allowNsfw
    ? Math.min(config.minTokens, 350)
    : config.minTokens;
  const effectiveFilterConfig = allowNsfw
    ? {
        ...config,
        minTokens: effectiveMinTokens,
        blockNsfw: false,
        blacklist: allowNsfl ? [] : config.nsfwAvoidList || ["nsfl", "gore"],
      }
    : { ...config, minTokens: effectiveMinTokens };
  // In 18+ mode, relax default A-tier gate to B-tier so popular 600-1400 token adult Furry cards are kept
  const effectiveCraftTier =
    workshopTag
      ? "all"
      : allowNsfw && minCraftTier === "A"
      ? "B"
      : minCraftTier;
  const cleaned = runCleanFilterPipeline(
    rawCombined,
    effectiveFilterConfig,
    {
      requireLorebook: workshopTag ? false : requireLorebook,
      requireFurryOnly,
      styleStandard,
      minCraftTier: effectiveCraftTier,
      preferNsfw: allowNsfw,
      onlyNsfw,
      genre,
      species,
      gender,
      language,
      sort,
    }
  );

  if (compactedPoolCache.size > 40) {
    const oldestKey = compactedPoolCache.keys().next().value;
    if (oldestKey) compactedPoolCache.delete(oldestKey);
  }
  compactedPoolCache.set(poolKey, {
    createdAt: Date.now(),
    items: cleaned.items,
    filteredOutCount: cleaned.filteredOutCount,
    sources,
  });

  const total = cleaned.items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  return c.json({
    items: cleaned.items.slice(start, start + limit),
    total,
    totalPages,
    currentPage: safePage,
    filteredOutCount: cleaned.filteredOutCount,
    sources,
    filterConfig: config,
  });
});

discoverRoute.get("/detail/:source/:remoteId{.+}", async (c) => {
  const source = c.req.param("source");
  const remoteId = c.req.param("remoteId");
  const adapter = getAdapter(source);
  if (!adapter) return c.json({ error: `Unknown source: ${source}` }, 404);

  try {
    const item = await adapter.getDetail(remoteId);
    const config = readFilterConfig();
    const checked = runCleanFilterPipeline([item], config, {
      requireLorebook: false,
      sort: "depth",
    });
    if (!checked.items.length) {
      return c.json(
        { error: "该卡片未通过后端净网或质量门槛检查，已被自动拦截。" },
        403
      );
    }
    return c.json(checked.items[0]);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: msg }, 502);
  }
});

discoverRoute.get("/download/:source/:remoteId{.+}", async (c) => {
  const source = c.req.param("source");
  const remoteId = c.req.param("remoteId");
  const adapter = getAdapter(source);
  if (!adapter) return c.json({ error: `Unknown source: ${source}` }, 404);

  try {
    const dl = await adapter.downloadBinary(remoteId);
    const headers: Record<string, string> = {
      "Content-Type": dl.contentType,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(dl.filename)}`,
      "X-Atelier-Filename": encodeURIComponent(dl.filename),
    };
    if (dl.coverUrl) headers["X-Atelier-Cover-Url"] = dl.coverUrl;
    return new Response(Buffer.from(dl.bytes), { status: 200, headers });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: msg }, 502);
  }
});

discoverRoute.post("/import-url", async (c) => {
  let body: { url?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }
  const url = String(body.url || "").trim();
  if (!url) return c.json({ error: "请提供卡片链接" }, 400);

  try {
    const dl = await downloadFromDirectUrl(url);
    const headers: Record<string, string> = {
      "Content-Type": dl.contentType,
      "X-Atelier-Filename": encodeURIComponent(dl.filename),
    };
    if (dl.coverUrl) headers["X-Atelier-Cover-Url"] = dl.coverUrl;
    return new Response(Buffer.from(dl.bytes), { status: 200, headers });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: msg }, 502);
  }
});
