import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { DiscoverFilterConfig, UnifiedCardItem } from "../adapters/types";

export function getDataDir(): string {
  return process.env.ATELIER_DATA_DIR
    ? path.resolve(process.env.ATELIER_DATA_DIR)
    : path.resolve(process.cwd(), "server", "data");
}

function getMediaCacheDir(): string {
  return path.join(getDataDir(), "media-cache");
}

function getSessionsDir(): string {
  return path.join(getDataDir(), "sessions");
}

function getIndexCacheFile(): string {
  return path.join(getDataDir(), "index-cache.json");
}

function getFilterConfigFile(): string {
  return path.join(getDataDir(), "filter-config.json");
}

export const DATA_DIR = getDataDir();
export const MEDIA_CACHE_DIR = getMediaCacheDir();
export const SESSIONS_DIR = getSessionsDir();

export const DEFAULT_BLACKLIST: string[] = [
  "nsfw",
  "nsfl",
  "smut",
  "erp",
  "lewd",
  "horny",
  "hentai",
  "porn",
  "fetish",
  "bdsm",
  "ntr",
  "netorare",
  "harem",
  "slave",
  "breeding",
  "succubus",
  "non-con",
  "dub-con",
  "step-mom",
  "step-sis",
  "肉文",
  "色情",
  "涩涩",
  "瑟瑟",
  "调教",
  "催眠",
  "后宫",
  "魅魔",
  "榨干",
  "恶堕",
  "肉便器",
  "发情",
  "产卵",
  "双修",
  "奴隶",
];

export const DEFAULT_NSFW_AVOID_LIST: string[] = [
  "nsfl",
  "gore",
  "guro",
  "scat",
  "watersports",
  "vore",
  "snuff",
  "non-con",
  "ryona",
  "mindbreak",
  "ntr",
  "netorare",
  "inflation",
  "血腥",
  "猎奇",
  "排泄",
  "吞食",
  "肉便器",
  "恶堕",
  "产卵",
];

export const DEFAULT_FILTER_CONFIG: DiscoverFilterConfig = {
  minTokens: 400,
  minFirstMesLength: 60,
  requireLorebookDefault: false,
  requireFurryOnly: true,
  blockNsfw: true,
  blacklist: DEFAULT_BLACKLIST,
  nsfwAvoidList: DEFAULT_NSFW_AVOID_LIST,
};

function ensureDirs(): void {
  fs.mkdirSync(getDataDir(), { recursive: true });
  fs.mkdirSync(getMediaCacheDir(), { recursive: true });
  fs.mkdirSync(getSessionsDir(), { recursive: true });
}

interface CacheBucket {
  ts: number;
  items: UnifiedCardItem[];
}

const CACHE_TTL_MS = 1000 * 60 * 15; // 15 min local index cache

export function readFilterConfig(): DiscoverFilterConfig {
  ensureDirs();
  try {
    const filterFile = getFilterConfigFile();
    if (fs.existsSync(filterFile)) {
      const parsed = JSON.parse(fs.readFileSync(filterFile, "utf-8")) as Partial<DiscoverFilterConfig>;
      return {
        minTokens:
          typeof parsed.minTokens === "number" && parsed.minTokens >= 0
            ? parsed.minTokens
            : DEFAULT_FILTER_CONFIG.minTokens,
        minFirstMesLength:
          typeof parsed.minFirstMesLength === "number" && parsed.minFirstMesLength >= 0
            ? parsed.minFirstMesLength
            : DEFAULT_FILTER_CONFIG.minFirstMesLength,
        requireLorebookDefault:
          typeof parsed.requireLorebookDefault === "boolean"
            ? parsed.requireLorebookDefault
            : DEFAULT_FILTER_CONFIG.requireLorebookDefault,
        requireFurryOnly:
          typeof parsed.requireFurryOnly === "boolean"
            ? parsed.requireFurryOnly
            : DEFAULT_FILTER_CONFIG.requireFurryOnly,
        blockNsfw:
          typeof parsed.blockNsfw === "boolean"
            ? parsed.blockNsfw
            : DEFAULT_FILTER_CONFIG.blockNsfw,
        blacklist: Array.isArray(parsed.blacklist)
          ? parsed.blacklist.map((w) => String(w).trim()).filter(Boolean)
          : DEFAULT_BLACKLIST,
        nsfwAvoidList: Array.isArray(parsed.nsfwAvoidList)
          ? parsed.nsfwAvoidList.map((w) => String(w).trim()).filter(Boolean)
          : [...DEFAULT_NSFW_AVOID_LIST],
        chubApiKey:
          typeof parsed.chubApiKey === "string" ? parsed.chubApiKey.trim() : "",
      };
    }
  } catch {
    // fallback to default
  }
  return {
    ...DEFAULT_FILTER_CONFIG,
    blacklist: [...DEFAULT_BLACKLIST],
    nsfwAvoidList: [...DEFAULT_NSFW_AVOID_LIST],
  };
}

export function writeFilterConfig(next: Partial<DiscoverFilterConfig>): DiscoverFilterConfig {
  ensureDirs();
  const current = readFilterConfig();
  const merged: DiscoverFilterConfig = {
    minTokens:
      typeof next.minTokens === "number" && Number.isFinite(next.minTokens)
        ? Math.max(0, Math.round(next.minTokens))
        : current.minTokens,
    minFirstMesLength:
      typeof next.minFirstMesLength === "number" && Number.isFinite(next.minFirstMesLength)
        ? Math.max(0, Math.round(next.minFirstMesLength))
        : current.minFirstMesLength,
    requireLorebookDefault:
      typeof next.requireLorebookDefault === "boolean"
        ? next.requireLorebookDefault
        : current.requireLorebookDefault,
    requireFurryOnly:
      typeof next.requireFurryOnly === "boolean"
        ? next.requireFurryOnly
        : current.requireFurryOnly,
    blockNsfw:
      typeof next.blockNsfw === "boolean" ? next.blockNsfw : current.blockNsfw,
    blacklist: Array.isArray(next.blacklist)
      ? Array.from(new Set(next.blacklist.map((w) => String(w).trim()).filter(Boolean)))
      : current.blacklist,
    nsfwAvoidList: Array.isArray(next.nsfwAvoidList)
      ? Array.from(new Set(next.nsfwAvoidList.map((w) => String(w).trim()).filter(Boolean)))
      : current.nsfwAvoidList || [...DEFAULT_NSFW_AVOID_LIST],
    chubApiKey:
      typeof next.chubApiKey === "string"
        ? next.chubApiKey.trim()
        : current.chubApiKey || "",
  };
  fs.writeFileSync(getFilterConfigFile(), JSON.stringify(merged, null, 2), "utf-8");
  return merged;
}

function loadIndexCache(): Record<string, CacheBucket> {
  ensureDirs();
  try {
    const cacheFile = getIndexCacheFile();
    if (fs.existsSync(cacheFile)) {
      return JSON.parse(fs.readFileSync(cacheFile, "utf-8")) as Record<string, CacheBucket>;
    }
  } catch {
    // ignore corrupt cache
  }
  return {};
}

function saveIndexCache(map: Record<string, CacheBucket>): void {
  ensureDirs();
  // Keep at most 40 recent search buckets
  const entries = Object.entries(map)
    .sort((a, b) => b[1].ts - a[1].ts)
    .slice(0, 40);
  fs.writeFileSync(
    getIndexCacheFile(),
    JSON.stringify(Object.fromEntries(entries), null, 2),
    "utf-8"
  );
}

export function getCachedSourceItems(cacheKey: string): UnifiedCardItem[] | null {
  const map = loadIndexCache();
  const bucket = map[cacheKey];
  if (!bucket) return null;
  if (Date.now() - bucket.ts > CACHE_TTL_MS) return null;
  return bucket.items;
}

export function setCachedSourceItems(cacheKey: string, items: UnifiedCardItem[]): void {
  const map = loadIndexCache();
  map[cacheKey] = { ts: Date.now(), items };
  saveIndexCache(map);
}

export function mediaCachePath(url: string): { metaPath: string; binPath: string } {
  ensureDirs();
  const hash = crypto.createHash("sha256").update(url).digest("hex").slice(0, 32);
  const mediaDir = getMediaCacheDir();
  return {
    metaPath: path.join(mediaDir, `${hash}.json`),
    binPath: path.join(mediaDir, `${hash}.bin`),
  };
}

export function loadPlaywrightCookieHeader(siteName: string): string | null {
  ensureDirs();
  const sessionFile = path.join(getSessionsDir(), `${siteName}.json`);
  if (!fs.existsSync(sessionFile)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(sessionFile, "utf-8")) as {
      cookies?: Array<{ name: string; value: string }>;
    };
    if (!Array.isArray(raw.cookies) || !raw.cookies.length) return null;
    return raw.cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  } catch {
    return null;
  }
}
