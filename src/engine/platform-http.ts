import { readWorkshopAvatar } from "./workshop-avatar";
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type {
  DiscoverCardItem,
  DiscoverFilterConfig,
  DiscoverSearchResponse,
} from "../types/models";
import {
  computeAnthroTagBoost,
  computeAsianKemonoAffinity,
  craftTierMeetsMin,
  gradeCardCraft,
  isWesternCartoonOrKemonomimi,
} from "./craft-grader";
import { DEFAULT_LOCAL_NSFW_AVOID_LIST } from "./content-rating";
import { chubDetailUrl, chubNodeToCard, type ChubCardNode } from "./chub-card";
import { appwriteWorkshopProject, callAppwriteWorkshop } from "./appwrite-workshop";
import {
  COMMUNITY_WORKSHOP_SOURCE,
  getWorkshopIndexUrl,
  readWorkshopItems,
  resolveWorkshopCardUrl,
} from "./community-workshop";

export interface AtelierHttpPlugin {
  requestText(options: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    /** How long to wait for an answer, 30 s if not given */
    timeoutMs?: number;
  }): Promise<{ status: number; body: string; contentType: string }>;
  requestBase64(options: {
    url: string;
    headers?: Record<string, string>;
  }): Promise<{ status: number; base64: string; contentType: string }>;
  startStream(options: {
    streamId: string;
    url: string;
    headers?: Record<string, string>;
    body: string;
  }): Promise<{ status: number; errorBody?: string }>;
  abortStream(options: { streamId: string }): Promise<void>;
  saveFile(options: {
    filename: string;
    base64: string;
    mimeType?: string;
  }): Promise<{ savedPath: string; uri: string; bytes: number }>;
  setSystemBars(options: {
    isDark: boolean;
    statusColor?: string;
    navigationColor?: string;
  }): Promise<void>;
  exitApp(): Promise<void>;
  addListener(
    eventName: "streamChunk",
    listenerFunc: (data: { streamId: string; chunk: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: "streamEnd",
    listenerFunc: (data: { streamId: string; error?: string }) => void
  ): Promise<PluginListenerHandle>;
}

const AtelierHttp = registerPlugin<AtelierHttpPlugin>("AtelierHttp");

export function isCloudWorkshopConfigured(): boolean {
  if (appwriteWorkshopProject()) return true;
  return /^[a-z0-9][a-z0-9-]{0,62}$/.test(import.meta.env?.VITE_ATELIER_WORKSHOP_CLOUD_ENV || "");
}

let workshopSession: { token: string; expiresAt: number } | undefined;
let workshopLogin: Promise<{ token: string; expiresAt: number }> | undefined;

async function postWorkshopCloudJson(path: string, data: object, extraHeaders?: Record<string, string>) {
  if (!isCloudWorkshopConfigured()) throw new Error("社区工坊测试环境尚未配置");
  const url = `https://${import.meta.env.VITE_ATELIER_WORKSHOP_CLOUD_ENV}.api.tcloudbasegateway.com${path}`;
  const headers = { "Content-Type": "application/json", Accept: "application/json", ...extraHeaders };
  const body = JSON.stringify(data);
  if (isNativeAndroid()) {
    const reply = await AtelierHttp.requestText({ url, method: "POST", headers, body });
    if (reply.status < 200 || reply.status >= 300) throw new Error(`工坊云端请求失败 HTTP ${reply.status}`);
    return JSON.parse(reply.body);
  }
  const reply = await fetch(url, { method: "POST", headers, body, credentials: "omit", redirect: "error" });
  if (!reply.ok) throw new Error(`工坊云端请求失败 HTTP ${reply.status}`);
  return reply.json();
}

async function signInWorkshop() {
  const key = "atelier_workshop_device";
  let deviceId = localStorage.getItem(key);
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    localStorage.setItem(key, deviceId);
  }
  const login = await postWorkshopCloudJson("/auth/v1/signin/anonymously", {}, { "x-device-id": deviceId });
  if (typeof login?.access_token !== "string") throw new Error("工坊匿名登录未返回令牌");
  return {
    token: login.access_token,
    expiresAt: Date.now() + Math.max(0, (Number(login.expires_in) || 0) - 60) * 1000,
  };
}

async function callWorkshopCloud<T>(request: object): Promise<T> {
  const appwriteProject = appwriteWorkshopProject();
  if (appwriteProject) return callAppwriteWorkshop<T>(appwriteProject, request);
  if (!workshopSession || workshopSession.expiresAt <= Date.now()) {
    workshopLogin ??= signInWorkshop().finally(() => { workshopLogin = undefined; });
    workshopSession = await workshopLogin;
  }
  const { token } = workshopSession;
  const response = await postWorkshopCloudJson("/v1/functions/atelier-workshop-pilot", request, {
    Authorization: `Bearer ${token}`,
  });
  const result = response?.Response?.Result ?? response?.Result ?? response?.result ?? response;
  const decoded = typeof result === "string" ? JSON.parse(result) : result;
  if (typeof decoded?.error === "string") throw new Error(decoded.error);
  if (decoded?.data === undefined) throw new Error("工坊返回了无法识别的结果");
  return decoded.data as T;
}

export async function publishWorkshopCard(cardJson: string, invitation?: string): Promise<void> {
  await callWorkshopCloud({ action: "publish", cardJson, invitation });
}

/** 一次发布整个系列（2–12 张，按阅读顺序），只占一次发布名额。 */
export async function publishWorkshopSeries(
  seriesName: string,
  cardJsons: string[],
  invitation?: string,
): Promise<void> {
  try {
    await callWorkshopCloud({ action: "publishSeries", seriesName, cardJsons, invitation });
  } catch (error) {
    if (error instanceof Error && /未知的工坊操作/.test(error.message)) {
      throw new Error("云端工坊还没有升级到支持整系列发布的版本，请稍后再试，或先逐张发布。");
    }
    throw error;
  }
}

export function reportWorkshopCard(id: string): Promise<{ hidden: boolean; duplicate: boolean }> {
  return callWorkshopCloud({ action: "report", id });
}

/** 举报整个系列：对每张成员卡各举报一次。 */
export async function reportWorkshopCards(ids: string[]): Promise<{ hidden: boolean; duplicate: boolean }> {
  let hidden = false;
  let duplicate = true;
  for (const id of ids) {
    const result = await reportWorkshopCard(id);
    hidden ||= result.hidden;
    duplicate &&= result.duplicate;
  }
  return { hidden, duplicate };
}

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * On native mobile (Android Capacitor WebView / iOS Files), strict `accept` filters
 * such as `.json`, `.charx`, or `application/json` cause BridgeWebChromeClient to pass
 * `EXTRA_MIME_TYPES`, hiding valid files (e.g. WeChat/QQ downloads or ColorOS `最近`
 * entries tagged `application/octet-stream`) so the picker shows "无任何文件".
 * Omitting `accept` on native platforms lets users pick any openable file cleanly.
 */
export function fileInputAccept(desktopAccept: string): string | undefined {
  return isNativeAndroid() ? undefined : desktopAccept;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

/**
 * Cross-platform file export:
 * - On Android Capacitor APK: writes directly to system Download/AtelierTavern/ via MediaStore
 * - On Web browser: triggers standard <a download> blob download
 */
export async function saveFileOnDevice(
  blob: Blob,
  filename: string
): Promise<{ native: boolean; savedPath: string }> {
  if (isNativeAndroid()) {
    const buf = await blob.arrayBuffer();
    const base64 = uint8ToBase64(new Uint8Array(buf));
    const res = await AtelierHttp.saveFile({
      filename,
      base64,
      mimeType: blob.type || "application/octet-stream",
    });
    return { native: true, savedPath: res.savedPath || `Download/AtelierTavern/${filename}` };
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { native: false, savedPath: filename };
}

export async function syncNativeSystemBars(
  theme: "light" | "dark",
  colors: { status?: string; navigation?: string } = {}
): Promise<void> {
  const isDark = theme === "dark";
  // Android reads only #RRGGBB.
  const hex = (value: string | undefined, fallback: string) =>
    value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  const statusColor = hex(colors.status, isDark ? "#1F1D1A" : "#F4F1EA");
  const navigationColor = hex(colors.navigation, isDark ? "#282521" : "#FBF9F4");
  if (typeof document !== "undefined") {
    let meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    meta.content = statusColor;
  }
  if (!isNativeAndroid()) return;
  try {
    await AtelierHttp.setSystemBars({ isDark, statusColor, navigationColor });
  } catch {
    // ignore on older APK builds without setSystemBars
  }
}

export async function fetchPublicText(url: string): Promise<string> {
  if (isNativeAndroid()) {
    const resp = await AtelierHttp.requestText({
      url,
      method: "GET",
      headers: { Accept: "application/json,text/plain,*/*" },
    });
    if (resp.status >= 400) {
      throw new Error(`下载失败（HTTP ${resp.status}）`);
    }
    return resp.body;
  }
  const resp = await fetch(url, { method: "GET" });
  if (!resp.ok) {
    throw new Error(`下载失败（HTTP ${resp.status}）`);
  }
  return resp.text();
}

export async function exitNativeApp(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await AtelierHttp.exitApp();
  } catch {
    // ignore
  }
}

const DEFAULT_LOCAL_BLACKLIST = [
  "nsfw", "nsfl", "smut", "erp", "lewd", "horny", "hentai", "porn", "fetish",
  "bdsm", "ntr", "netorare", "harem", "slave", "breeding", "succubus", "non-con",
  "dub-con", "step-mom", "step-sis", "肉文", "色情", "涩涩", "瑟瑟", "调教",
  "催眠", "后宫", "魅魔", "榨干", "恶堕", "肉便器", "发情", "产卵", "双修", "奴隶",
];

const NATIVE_FILTER_STORAGE_KEY = "atelier_native_filter_config_v2";

interface NativePoolCacheEntry {
  createdAt: number;
  items: DiscoverCardItem[];
  filteredOutCount: number;
  sources: DiscoverSearchResponse["sources"];
}
const nativePoolCache = new Map<string, NativePoolCacheEntry>();
const NATIVE_POOL_TTL_MS = 3 * 60 * 1000;

export function clearNativeDiscoverCache(): void {
  nativePoolCache.clear();
}

export function readLocalNativeFilterConfig(): DiscoverFilterConfig {
  try {
    const raw = localStorage.getItem(NATIVE_FILTER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DiscoverFilterConfig;
      return {
        ...parsed,
        nsfwAvoidList: Array.isArray(parsed.nsfwAvoidList)
          ? parsed.nsfwAvoidList
          : [...DEFAULT_LOCAL_NSFW_AVOID_LIST],
      };
    }
  } catch {
    // ignore
  }
  return {
    minTokens: 400,
    minFirstMesLength: 60,
    requireLorebookDefault: false,
    requireFurryOnly: true,
    blockNsfw: true,
    blacklist: DEFAULT_LOCAL_BLACKLIST,
    nsfwAvoidList: [...DEFAULT_LOCAL_NSFW_AVOID_LIST],
    chubApiKey: "",
  };
}

export function writeLocalNativeFilterConfig(cfg: DiscoverFilterConfig): DiscoverFilterConfig {
  try {
    localStorage.setItem(NATIVE_FILTER_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
  nativePoolCache.clear();
  return cfg;
}

export async function fetchFilterConfig(): Promise<DiscoverFilterConfig> {
  if (isNativeAndroid()) return readLocalNativeFilterConfig();
  const res = await fetch("/api/discover/filter-config");
  if (!res.ok) return readLocalNativeFilterConfig();
  return (await res.json()) as DiscoverFilterConfig;
}

export async function saveFilterConfig(
  cfg: DiscoverFilterConfig
): Promise<DiscoverFilterConfig> {
  if (isNativeAndroid()) return writeLocalNativeFilterConfig(cfg);
  const res = await fetch("/api/discover/filter-config", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cfg),
  });
  if (!res.ok) throw new Error(`保存过滤配置失败 HTTP ${res.status}`);
  return (await res.json()) as DiscoverFilterConfig;
}

export async function verifyChubApiKey(apiKey: string): Promise<{
  ok: boolean;
  unlockedNsfwCount: number;
  totalReturned: number;
  message: string;
}> {
  const cleanKey = (apiKey || "").trim();
  if (!cleanKey) {
    return {
      ok: false,
      unlockedNsfwCount: 0,
      totalReturned: 0,
      message: "请先粘贴 Chub.ai API Key（CH-...）",
    };
  }
  if (!isNativeAndroid()) {
    try {
      const res = await fetch("/api/discover/verify-chub", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: cleanKey }),
      });
      return (await res.json()) as {
        ok: boolean;
        unlockedNsfwCount: number;
        totalReturned: number;
        message: string;
      };
    } catch (err: unknown) {
      return {
        ok: false,
        unlockedNsfwCount: 0,
        totalReturned: 0,
        message: `验证失败：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
  try {
    const resp = await AtelierHttp.requestText({
      url: "https://api.chub.ai/search?topics=Furry&nsfw=true&nsfl=false&first=12&page=1&namespace=characters&sort=star_count",
      method: "GET",
      headers: {
        Accept: "application/json",
        Referer: "https://chub.ai/",
        "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
        "CH-API-KEY": cleanKey,
        Authorization: `Bearer ${cleanKey}`,
      },
    });
    if (resp.status >= 400) {
      return {
        ok: false,
        unlockedNsfwCount: 0,
        totalReturned: 0,
        message: `Chub 返回 HTTP ${resp.status}，请核对 Key 是否正确`,
      };
    }
    const j = JSON.parse(resp.body) as {
      data?: { nodes?: Array<Record<string, unknown>> };
      nodes?: Array<Record<string, unknown>>;
    };
    const nodes = j.data?.nodes || j.nodes || [];
    const nsfwCount = nodes.filter((n) => {
      const topics = Array.isArray(n.topics) ? n.topics.map(String) : [];
      return (
        Boolean(n.nsfw) ||
        topics.some((t) =>
          /^(?:nsfw|smut|erotica|lewd|bdsm|bara|explicit|18\+)$/i.test(t.trim())
        )
      );
    }).length;
    return {
      ok: true,
      unlockedNsfwCount: nsfwCount,
      totalReturned: nodes.length,
      message:
        nsfwCount > 0
          ? `已成功解锁 Chub 18+ 成人兽人库！（实测首批 12 张命中 ${nsfwCount} 张 18+ 卡）`
          : `已连通 Chub 接口（返回 ${nodes.length} 张），请确认你的 Chub 网页账号设置中已开启「Show NSFW」开关。`,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      unlockedNsfwCount: 0,
      totalReturned: 0,
      message: `连接 Chub 失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export interface ProxyStreamMeta {
  sessionId?: string;
  enablePromptCaching?: boolean;
  cacheTtl?: "5m" | "1h";
}

function formatUpstreamApiError(status: number, rawBody?: string): string {
  let detail = "";
  if (rawBody && rawBody.trim()) {
    try {
      const parsed = JSON.parse(rawBody) as {
        error?: { message?: string; metadata?: { raw?: string } } | string;
        message?: string;
      };
      if (typeof parsed.error === "string") {
        detail = parsed.error;
      } else if (parsed.error && typeof parsed.error === "object") {
        detail = String(parsed.error.message || "");
        const rawMeta = parsed.error.metadata?.raw;
        if (rawMeta && !detail.includes(rawMeta)) {
          detail = detail ? `${detail} (${rawMeta})` : String(rawMeta);
        }
      } else if (parsed.message) {
        detail = String(parsed.message);
      }
    } catch {
      detail = rawBody.trim();
    }
  }
  const hint =
    status === 401
      ? "（请检查 API Key 是否填错或已失效）"
      : status === 402
      ? "（账户余额不足，请点顶部/设置页「去充值」）"
      : status === 404
      ? "（当前模型或锁定节点不可用，建议在设置中关闭「纯净企业云节点锁定」或切换模型）"
      : status === 400
      ? "（请求参数与当前模型不兼容，可尝试切换模型或关闭思考/缓存选项）"
      : status === 429
      ? "（请求频率受限，请稍候几秒再试）"
      : "";
  const shortDetail = detail ? `: ${detail.slice(0, 260)}` : "";
  return `API 请求失败 (HTTP ${status})${hint}${shortDetail}`;
}

/**
 * Dual-platform SSE streaming POST:
 * - On Web: streams through `/api/proxy` with Fetch ReadableStream + AbortSignal
 * - On Native Android APK: streams directly through `AtelierHttp.startStream` (zero CORS, zero PC!)
 */
export async function streamPostSSE(
  targetUrl: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
  onTextChunk: (chunk: string) => void,
  signal?: AbortSignal,
  meta?: ProxyStreamMeta
): Promise<void> {
  if (!isNativeAndroid()) {
    const response = await fetch("/api/proxy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetUrl, headers, body, meta }),
      signal,
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(formatUpstreamApiError(response.status, errText));
    }
    if (!response.body) throw new Error("上游未返回可读流。");
    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        const tail = decoder.decode();
        if (tail) onTextChunk(tail);
        break;
      }
      onTextChunk(decoder.decode(value, { stream: true }));
    }
    return;
  }

  // Native Android Kotlin OkHttp/HttpURLConnection SSE bridge
  const streamId = `st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  let chunkHandle: PluginListenerHandle | null = null;
  let endHandle: PluginListenerHandle | null = null;

  await new Promise<void>(async (resolve, reject) => {
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      chunkHandle?.remove().catch(() => {});
      endHandle?.remove().catch(() => {});
      if (err) reject(err);
      else resolve();
    };

    const onAbort = () => {
      AtelierHttp.abortStream({ streamId }).catch(() => {});
      const err = new Error("Aborted");
      err.name = "AbortError";
      finish(err);
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }

    try {
      chunkHandle = await AtelierHttp.addListener("streamChunk", (evt) => {
        if (evt.streamId === streamId && evt.chunk) {
          onTextChunk(evt.chunk);
        }
      });
      endHandle = await AtelierHttp.addListener("streamEnd", (evt) => {
        if (evt.streamId !== streamId) return;
        signal?.removeEventListener("abort", onAbort);
        if (evt.error) finish(new Error(evt.error));
        else finish();
      });

      const started = await AtelierHttp.startStream({
        streamId,
        url: targetUrl,
        headers,
        body: JSON.stringify(body),
      });
      if (started.status >= 400) {
        finish(new Error(formatUpstreamApiError(started.status, started.errorBody)));
      }
    } catch (e: unknown) {
      signal?.removeEventListener("abort", onAbort);
      finish(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

const NATIVE_ZH_TO_EN_QUERY: Array<[RegExp, string]> = [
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

function translateNativeQuery(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  let out = trimmed;
  for (const [re, en] of NATIVE_ZH_TO_EN_QUERY) {
    out = out.replace(re, en);
  }
  return out.replace(/\s+/g, " ").trim();
}

// On-device Furry/Workshop Discover Search for Standalone Android APK
function filterNativeItems(
  items: DiscoverCardItem[],
  cfg: DiscoverFilterConfig,
  opts: {
    requireLorebook: boolean;
    requireFurryOnly: boolean;
    styleStandard?: "asian_kemono" | "all_furry";
    minCraftTier?: "all" | "S" | "A" | "B";
    preferNsfw?: boolean;
    onlyNsfw?: boolean;
    genre?: string;
    species?: string;
    gender?: string;
    language?: string;
    sort: string;
    workshopMode?: boolean;
  }
): { items: DiscoverCardItem[]; filteredOutCount: number } {
  const minTok = opts.workshopMode
    ? Math.min(cfg.minTokens, 150)
    : opts.preferNsfw
    ? Math.min(cfg.minTokens, 350)
    : cfg.minTokens;
  const styleStandard = opts.styleStandard || "all_furry";
  const minCraftTier = opts.workshopMode ? "all" : opts.minCraftTier || "all";
  let filteredOut = 0;
  const dedup = new Map<string, DiscoverCardItem>();
  for (const it of items) {
    const k = `${it.source}:${it.remoteId}`;
    if (!dedup.has(k)) dedup.set(k, it);
  }
  const out: DiscoverCardItem[] = [];
  const furryStrongTags = new Set([
    "furry", "anthro", "anthropomorphic", "kemono", "scalie", "avian", "werewolf",
    "beastkin", "beastman", "tabaxi", "khajiit", "argonian", "kobold", "protogen",
    "sergal", "avali", "gnoll", "lucario", "pokemon", "kitsune", "兽人", "福瑞",
  ]);
  const furryStrong = [
    "furry", "anthro", "kemono", "scalie", "avian", "wolf", "fox", "dragon", "tiger",
    "lion", "cat", "bear", "lucario", "renamon", "kitsune", "canine", "feline",
    "vulpine", "hyena", "otter", "deer", "rabbit", "bunny", "shark", "protogen",
    "kobold", "griffin", "兽人", "福瑞",
  ];
  // Strict Anti-Kemonomimi / Anti-套皮 rejection
  const fakeFurryTags = new Set([
    "catgirl", "catboy", "foxgirl", "foxboy", "wolfgirl", "wolfboy", "bunnygirl",
    "bunnyboy", "doggirl", "neko", "nekomimi", "kemonomimi", "kitsunemimi", "inumimi",
    "usagimimi", "demihuman", "demi-human", "half-human", "humanoid", "human",
    "magical girl", "magical-girl", "helluva boss", "hazbin hotel", "imp", "succubus",
    "vampire", "elf", "goth", "yandere",
  ]);
  const strictFakeRe =
    /\b(?:catgirl|catboy|foxgirl|foxboy|wolfgirl|wolfboy|bunnygirl|nekomimi|kemonomimi|demi-?human|magical\s+girl|anime\s+girl|helluva\s+boss|hazbin\s+hotel|dandy'?s\s+world)\b|(?:猫耳娘|狐耳娘|兔耳娘|兽耳娘|亚人少女|人类少女)/i;
  const trueAnthroRe =
    /\b(?:anthro|anthropomorphic|furred|fur\s+coat|covered\s+in\s+fur|muzzle|snout|paws|clawed|furry|scalie|avian|khajiit|tabaxi|argonian|protogen|sergal|renamon|lucario|kobold|werewolf|kitsune|potoroo)\b|兽人|福瑞|兽吻|全兽/i;

  for (const item of dedup.values()) {
    const full = `${item.name} ${item.tags.join(" ")} ${item.tagline} ${item.description} ${item.firstMesPreview}`.toLowerCase();
    if (cfg.blockNsfw && item.safetyReport?.nsfwFlag) {
      filteredOut++;
      continue;
    }
    if (opts.requireFurryOnly) {
      if (styleStandard === "asian_kemono" && isWesternCartoonOrKemonomimi(item)) {
        filteredOut++;
        continue;
      }
      const tagsL = item.tags.map((t) => t.trim().toLowerCase());
      const hitsFakeTag = tagsL.some((t) => fakeFurryTags.has(t));
      if (hitsFakeTag || strictFakeRe.test(full)) {
        const hardFake =
          tagsL.some((t) =>
            ["catgirl", "catboy", "foxgirl", "wolfgirl", "bunnygirl", "nekomimi", "kemonomimi", "magical girl", "helluva boss", "hazbin hotel", "human"].includes(t)
          ) || strictFakeRe.test(full);
        if (hardFake || !trueAnthroRe.test(full)) {
          filteredOut++;
          continue;
        }
      }
      const hasStrongTag = tagsL.some((t) => furryStrongTags.has(t));
      const isFurry = hasStrongTag || furryStrong.some((k) => full.includes(k));
      if (!isFurry) {
        filteredOut++;
        continue;
      }
    }
    if (item.tokenCount < minTok || item.firstMesLength < cfg.minFirstMesLength) {
      filteredOut++;
      continue;
    }
    if (!opts.workshopMode && opts.requireLorebook && !item.hasLorebook) {
      filteredOut++;
      continue;
    }
    if (cfg.blacklist.some((w) => w.trim() && full.includes(w.trim().toLowerCase()))) {
      filteredOut++;
      continue;
    }
    if (minCraftTier !== "all") {
      const grade = gradeCardCraft(item);
      if (!craftTierMeetsMin(grade.tier, minCraftTier)) {
        filteredOut++;
        continue;
      }
    }
    if (opts.species && opts.species !== "全部") {
      const spMap: Record<string, string[]> = {
        犬科: ["wolf", "canine", "dog", "husky", "lucario", "狼", "犬"],
        猫科: ["cat", "feline", "tiger", "lion", "leopard", "lynx", "猫", "虎", "狮", "豹"],
        狐族: ["fox", "vulpine", "kitsune", "狐"],
        "龙/鳞兽": ["dragon", "scalie", "kobold", "lizard", "shark", "龙", "鳞"],
        熊科: ["bear", "panda", "熊"],
        "兔/鹿/其他": ["rabbit", "bunny", "deer", "otter", "hyena", "griffin", "protogen", "兔", "鹿", "水獭"],
      };
      if (spMap[opts.species] && !spMap[opts.species].some((k) => full.includes(k))) continue;
    }
    if (opts.gender && opts.gender !== "all") {
      const tl = item.tags.map((t) => t.toLowerCase());
      if (opts.gender === "male" && !tl.includes("male") && !tl.includes("男")) continue;
      if (opts.gender === "female" && !tl.includes("female") && !tl.includes("女")) continue;
    }
    const cjk = (full.match(/[\u4e00-\u9fff]/g) || []).length;
    const latin = (full.match(/[a-z]/g) || []).length;
    const isEn = latin >= 40 && cjk / Math.max(1, cjk + latin) < 0.12;
    if (opts.language === "zh" && isEn) continue;
    if (opts.language === "en" && !isEn) continue;

    const isExplicitSfw = /\(\s*sfw\s*\)|\bsfw\s+only\b/i.test(`${item.name} ${item.tagline}`);
    const adultSignal =
      !isExplicitSfw &&
      (Boolean(item.safetyReport?.nsfwFlag) ||
        item.tags.some((t) =>
          /^(?:nsfw|nsfl|smut|erotica|explicit|lewd|bdsm|fetish|bara|18\+|hentai|erp|breeding|knotting|non-?con|dub-?con)$/i.test(
            t.trim()
          )
        ) ||
        /\b(?:nsfw|smut|erotica|lewd|bdsm|fetish|bara|hentai|knotting)\b|(?:肉文|调教|发情|涩涩|重口|成人向)/i.test(
          `${item.name} ${item.tagline}`
        ));

    if (cfg.blockNsfw && adultSignal) {
      filteredOut++;
      continue;
    }
    if (opts.onlyNsfw && !adultSignal) {
      filteredOut++;
      continue;
    }

    out.push({
      ...item,
      isEnglishLikely: isEn,
      safetyReport: { nsfwFlag: adultSignal, passedBlacklist: true, passedQualityGate: true },
    });
  }

  if (opts.sort === "random") {
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
  } else {
    const nsfwBoost = (item: DiscoverCardItem): number => {
      if (!opts.preferNsfw) return 0;
      return item.safetyReport?.nsfwFlag ? 48 : 0;
    };
    out.sort((a, b) => {
      if (opts.sort === "popular") {
        return (
          (b.likes || 0) +
          computeAnthroTagBoost(b) * 4 +
          nsfwBoost(b) * 20 -
          ((a.likes || 0) + computeAnthroTagBoost(a) * 4 + nsfwBoost(a) * 20)
        );
      }
      if (opts.sort === "latest") {
        const tb = b.updatedAt ? Date.parse(b.updatedAt) : 0;
        const ta = a.updatedAt ? Date.parse(a.updatedAt) : 0;
        return tb - ta || b.tokenCount - a.tokenCount;
      }
      const gA = gradeCardCraft(a);
      const gB = gradeCardCraft(b);
      const affA =
        (styleStandard === "asian_kemono"
          ? computeAsianKemonoAffinity(a)
          : computeAnthroTagBoost(a)) + nsfwBoost(a);
      const affB =
        (styleStandard === "asian_kemono"
          ? computeAsianKemonoAffinity(b)
          : computeAnthroTagBoost(b)) + nsfwBoost(b);
      return gB.score + affB - (gA.score + affA) || b.tokenCount - a.tokenCount;
    });
  }
  return { items: out, filteredOutCount: filteredOut };
}

export async function searchDiscoverUnified(params: {
  q?: string;
  genre?: string;
  species?: string;
  gender?: string;
  language?: string;
  workshopTag?: string;
  communityWorkshopOnly?: boolean;
  styleStandard?: "asian_kemono" | "all_furry";
  minCraftTier?: "all" | "S" | "A" | "B";
  contentRating?: "12+" | "16+" | "18+" | "18+_intense";
  onlyNsfw?: boolean;
  sort: "depth" | "popular" | "latest" | "random";
  page: number;
  limit: number;
  requireLorebook: boolean;
  requireFurryOnly: boolean;
  refresh?: boolean;
}): Promise<DiscoverSearchResponse> {
  if (params.communityWorkshopOnly) {
    const indexUrl = getWorkshopIndexUrl();
    const useCloud = isCloudWorkshopConfigured();
    if (!useCloud && !indexUrl) throw new Error("此版本尚未连接社区工坊服务，暂时无法读取线上卡片。");

    let catalog: unknown;
    if (useCloud) {
      catalog = await callWorkshopCloud({ action: "list" });
    } else if (indexUrl) {
      if (isNativeAndroid()) {
        const response = await AtelierHttp.requestText({
          url: indexUrl.href,
          headers: params.refresh ? { "Cache-Control": "no-cache" } : undefined,
        });
        if (response.status < 200 || response.status >= 300) {
          throw new Error(`社区工坊目录读取失败 HTTP ${response.status}`);
        }
        catalog = JSON.parse(response.body);
      } else {
        const response = await fetch(indexUrl, {
          cache: params.refresh ? "reload" : "default",
          credentials: "omit",
          redirect: "error",
        });
        if (!response.ok) throw new Error(`社区工坊目录读取失败 HTTP ${response.status}`);
        catalog = await response.json();
      }
    }

    const contentRating = params.contentRating || "12+";
    const allowNsfw = contentRating === "18+" || contentRating === "18+_intense";
    const cfg = await fetchFilterConfig().catch(readLocalNativeFilterConfig);
    const listedCards = readWorkshopItems(catalog, useCloud ? null : indexUrl, contentRating, params.q || "");
    const genre = params.genre;
    const matchingGenre = !genre || genre === "全部"
      ? listedCards
      : listedCards.filter((item) => item.tags.includes(genre));
    const filtered = filterNativeItems(matchingGenre, {
      ...cfg,
      minTokens: 0,
      minFirstMesLength: 0,
      blockNsfw: !allowNsfw,
      blacklist: contentRating === "18+_intense"
        ? []
        : allowNsfw
          ? cfg.nsfwAvoidList || [...DEFAULT_LOCAL_NSFW_AVOID_LIST]
          : cfg.blacklist,
    }, { ...params, preferNsfw: allowNsfw, onlyNsfw: allowNsfw && params.onlyNsfw });
    const total = filtered.items.length;
    const totalPages = Math.max(1, Math.ceil(total / params.limit));
    const currentPage = Math.min(Math.max(1, params.page), totalPages);
    const start = (currentPage - 1) * params.limit;
    return {
      items: filtered.items.slice(start, start + params.limit),
      total,
      totalPages,
      currentPage,
      filteredOutCount: filtered.filteredOutCount,
      sources: [{ source: COMMUNITY_WORKSHOP_SOURCE, label: "社区工坊", ok: true, count: total }],
      filterConfig: cfg,
    };
  }

  if (!isNativeAndroid()) {
    const url = new URL("/api/discover/search", window.location.origin);
    if (params.q?.trim()) url.searchParams.set("q", params.q.trim());
    if (params.genre && params.genre !== "全部") url.searchParams.set("genre", params.genre);
    if (params.species && params.species !== "全部") url.searchParams.set("species", params.species);
    if (params.gender && params.gender !== "all") url.searchParams.set("gender", params.gender);
    if (params.language && params.language !== "all") url.searchParams.set("language", params.language);
    if (params.workshopTag?.trim()) url.searchParams.set("workshopTag", params.workshopTag.trim());
    if (params.styleStandard) url.searchParams.set("styleStandard", params.styleStandard);
    if (params.minCraftTier) url.searchParams.set("minCraftTier", params.minCraftTier);
    if (params.contentRating) url.searchParams.set("contentRating", params.contentRating);
    if (params.onlyNsfw) url.searchParams.set("onlyNsfw", "1");
    url.searchParams.set("sort", params.sort);
    url.searchParams.set("page", String(params.page));
    url.searchParams.set("limit", String(params.limit));
    url.searchParams.set("requireLorebook", String(params.requireLorebook));
    url.searchParams.set("requireFurryOnly", String(params.requireFurryOnly));
    if (params.refresh) url.searchParams.set("refresh", "1");

    const res = await fetch(url.toString());
    if (!res.ok) throw new Error(`卡广场请求失败 HTTP ${res.status}`);
    return (await res.json()) as DiscoverSearchResponse;
  }

  // Standalone Android APK: compacted multi-channel pool across Wyvern + Chub + Pygmalion + CharacterTavern
  const cfg = readLocalNativeFilterConfig();
  const translatedQ = translateNativeQuery(params.q || "");
  const styleStandard = params.styleStandard || "asian_kemono";
  const minCraftTier = params.workshopTag ? "all" : params.minCraftTier || "A";
  const contentRating = params.contentRating || "12+";
  const allowNsfw =
    contentRating === "18+" || contentRating === "18+_intense" || !cfg.blockNsfw;
  const allowNsfl = contentRating === "18+_intense";
  const onlyNsfw = Boolean(allowNsfw && params.onlyNsfw);

  const poolKey = JSON.stringify({
    q: translatedQ.toLowerCase(),
    genre: params.genre,
    species: params.species,
    gender: params.gender,
    language: params.language,
    workshopTag: params.workshopTag,
    styleStandard,
    minCraftTier,
    contentRating,
    allowNsfw,
    allowNsfl,
    onlyNsfw,
    minTokens: cfg.minTokens,
    minFirstMesLength: cfg.minFirstMesLength,
    blacklistHash: cfg.blacklist.join(","),
    avoidHash: (cfg.nsfwAvoidList || []).join(","),
    hasChubKey: Boolean(cfg.chubApiKey),
    sort: params.sort,
    requireLorebook: params.requireLorebook,
    requireFurryOnly: params.requireFurryOnly,
  });

  const cachedPool = !params.refresh ? nativePoolCache.get(poolKey) : undefined;
  if (cachedPool && Date.now() - cachedPool.createdAt < NATIVE_POOL_TTL_MS && params.sort !== "random") {
    const total = cachedPool.items.length;
    const totalPages = Math.max(1, Math.ceil(total / params.limit));
    const safePage = Math.min(Math.max(1, params.page), totalPages);
    const start = (safePage - 1) * params.limit;
    return {
      items: cachedPool.items.slice(start, start + params.limit),
      total,
      totalPages,
      currentPage: safePage,
      filteredOutCount: cachedPool.filteredOutCount,
      sources: cachedPool.sources,
      filterConfig: cfg,
    };
  }

  const ua = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36";
  const minTokensParam =
    params.workshopTag
      ? 0
      : minCraftTier === "S"
      ? 2800
      : minCraftTier === "A"
      ? allowNsfw
        ? 500
        : 1500
      : minCraftTier === "B"
      ? allowNsfw
        ? 300
        : 800
      : 0;

  const fetchWyvernNative = async (): Promise<{ items: DiscoverCardItem[]; total: number }> => {
    const tag = params.workshopTag
      ? params.workshopTag.replace(/^#/, "").trim()
      : params.requireFurryOnly
      ? "Furry"
      : "";
    const specs: Array<{ tag: string; q: string; page: number; limit: number }> = params.workshopTag
      ? [{ tag, q: "", page: 1, limit: 48 }]
      : translatedQ
      ? [
          { tag, q: translatedQ, page: 1, limit: 48 },
          { tag: "", q: translatedQ, page: 1, limit: 36 },
        ]
      : params.requireFurryOnly
      ? [
          { tag: "Furry", q: "", page: 1, limit: 48 },
          { tag: "Furry", q: "", page: 2, limit: 48 },
          { tag: "Anthro", q: "", page: 1, limit: 40 },
          { tag: "Dragon", q: "", page: 1, limit: 36 },
          { tag: "Werewolf", q: "", page: 1, limit: 36 },
          { tag: "", q: "kemono", page: 1, limit: 32 },
          { tag: "", q: "bara", page: 1, limit: 32 },
        ]
      : [
          { tag: "", q: "", page: 1, limit: 48 },
          { tag: "", q: "", page: 2, limit: 48 },
        ];

    const runSpec = async (sp: { tag: string; q: string; page: number; limit: number }) => {
      const wUrl = new URL("https://api.wyvern.chat/exploreSearch/characters");
      wUrl.searchParams.set("page", String(sp.page));
      wUrl.searchParams.set("limit", String(sp.limit));
      if (!allowNsfw) wUrl.searchParams.set("rating", "none");
      wUrl.searchParams.set("order", "DESC");
      wUrl.searchParams.set("sort", params.sort === "latest" ? "created_at" : "likes");
      if (sp.tag) wUrl.searchParams.set("tags", sp.tag);
      if (sp.q) wUrl.searchParams.set("q", sp.q);

      const resp = await AtelierHttp.requestText({
        url: wUrl.toString(),
        method: "GET",
        headers: { Accept: "application/json", "User-Agent": ua },
      });
      if (resp.status >= 400) throw new Error(`WyvernChat HTTP ${resp.status}`);
      const parsed = JSON.parse(resp.body) as { results?: Array<Record<string, unknown>> };
      return (parsed.results || []).map((c): DiscoverCardItem => {
        const tags = Array.isArray(c.tags) ? c.tags.map(String) : [];
        const lbs = Array.isArray(c.lorebooks) ? c.lorebooks : [];
        const fm = String(c.first_mes || "");
        const rating = String(c.rating || "none").toLowerCase();
        const creator = c.creator as Record<string, unknown> | undefined;
        return {
          source: "wyvern",
          remoteId: String(c.id || ""),
          name: String(c.name || "Untitled"),
          author: String(creator?.displayName || creator?.vanityUrl || "Creator"),
          tagline: String(c.tagline || "").trim() || String(c.description || "").slice(0, 140),
          description: String(c.description || ""),
          firstMesPreview: fm.slice(0, 600),
          tags,
          tokenCount: Number(c.token_count) || Math.ceil(String(c.description || "").length / 4),
          hasLorebook: lbs.length > 0,
          lorebookCount: lbs.length,
          firstMesLength: fm.length,
          coverUrl: String(c.avatar || ""),
          downloadFormat: "json",
          likes: Number(c.likes) || 0,
          updatedAt: typeof c.updated_at === "string" ? c.updated_at : undefined,
          safetyReport: {
            nsfwFlag: rating !== "none" && rating !== "sfw" && rating !== "",
            passedBlacklist: true,
            passedQualityGate: true,
          },
        };
      });
    };

    const res = await Promise.allSettled(specs.map(runSpec));
    const merged = new Map<string, DiscoverCardItem>();
    let ok = false;
    let firstErr: unknown = null;
    for (const r of res) {
      if (r.status === "fulfilled") {
        ok = true;
        for (const it of r.value) if (it.remoteId && !merged.has(it.remoteId)) merged.set(it.remoteId, it);
      } else if (!firstErr) firstErr = r.reason;
    }
    if (!ok && firstErr) throw firstErr instanceof Error ? firstErr : new Error(String(firstErr));
    const items = Array.from(merged.values());
    return { items, total: items.length };
  };

  const fetchChubNative = async (): Promise<{ items: DiscoverCardItem[]; total: number }> => {
    interface CSpec {
      search: string;
      topic: string;
      page: number;
      minTokens: number;
    }
    const specs: CSpec[] = [];
    if (params.workshopTag) {
      specs.push({ search: "", topic: params.workshopTag.replace(/^#/, "").trim(), page: 1, minTokens: 0 });
    } else if (translatedQ) {
      if (params.requireFurryOnly) {
        specs.push(
          { search: translatedQ, topic: "Anthro", page: 1, minTokens: minTokensParam },
          { search: translatedQ, topic: "Furry", page: 1, minTokens: minTokensParam },
          { search: `${translatedQ} anthro`, topic: "", page: 1, minTokens: minTokensParam },
          { search: translatedQ, topic: "Furry", page: 2, minTokens: minTokensParam }
        );
      } else {
        specs.push(
          { search: translatedQ, topic: "", page: 1, minTokens: minTokensParam },
          { search: translatedQ, topic: "", page: 2, minTokens: minTokensParam }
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
      if (allowNsfw) {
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

    const fetchSpec = async (sp: CSpec): Promise<DiscoverCardItem[]> => {
      const cUrl = new URL("https://api.chub.ai/search");
      if (sp.search) cUrl.searchParams.set("search", sp.search);
      if (sp.topic) cUrl.searchParams.set("topics", sp.topic);
      if (sp.minTokens > 0) cUrl.searchParams.set("min_tokens", String(sp.minTokens));
      cUrl.searchParams.set("first", "40");
      cUrl.searchParams.set("page", String(sp.page));
      cUrl.searchParams.set("namespace", "characters");
      cUrl.searchParams.set("nsfw", allowNsfw ? "true" : "false");
      cUrl.searchParams.set("nsfl", allowNsfl ? "true" : "false");
      cUrl.searchParams.set("include_forks", "false");
      cUrl.searchParams.set(
        "sort",
        params.sort === "latest"
          ? "last_activity_at"
          : params.sort === "popular" || allowNsfw
          ? "star_count"
          : "n_tokens"
      );

      const chubHeaders: Record<string, string> = {
        Accept: "application/json",
        "User-Agent": ua,
        Referer: "https://chub.ai/",
      };
      const chubKey = (cfg.chubApiKey || "").trim();
      if (chubKey) {
        chubHeaders["CH-API-KEY"] = chubKey;
        chubHeaders.Authorization = `Bearer ${chubKey}`;
      }

      const resp = await AtelierHttp.requestText({
        url: cUrl.toString(),
        method: "GET",
        headers: chubHeaders,
      });
      if (resp.status >= 400) throw new Error(`Chub HTTP ${resp.status}`);
      const parsed = JSON.parse(resp.body) as {
        data?: { nodes?: Array<Record<string, unknown>> };
        nodes?: Array<Record<string, unknown>>;
      };
      const nodes = parsed.data?.nodes || parsed.nodes || [];
      return nodes.map((n): DiscoverCardItem => {
        const fullPath = String(n.fullPath || n.id || "");
        const nodeTopics = Array.isArray(n.topics) ? n.topics.map(String) : [];
        const desc = String(n.description || "");
        const cover = String(
          n.avatar_url ||
            n.max_res_url ||
            (fullPath ? `https://avatars.charhub.io/avatars/${fullPath}/chara_card_v2.png` : "")
        );
        return {
          source: "chub",
          remoteId: fullPath,
          name: String(n.name || fullPath),
          author: fullPath.includes("/") ? fullPath.split("/")[0] : "Chub Creator",
          tagline: String(n.tagline || "").trim() || desc.slice(0, 140),
          description: desc,
          firstMesPreview: desc.slice(0, 400),
          tags: nodeTopics,
          tokenCount: Number(n.nTokens) || Math.max(450, Math.ceil(desc.length / 4)),
          hasLorebook: nodeTopics.some((t) => /lorebook/i.test(t)),
          lorebookCount: 0,
          firstMesLength: Math.max(80, desc.length),
          coverUrl: cover,
          cardFileUrl: typeof n.max_res_url === "string" ? n.max_res_url : undefined,
          downloadFormat: "png",
          likes: Number(n.starCount) || 0,
          updatedAt: typeof n.lastActivityAt === "string" ? n.lastActivityAt : undefined,
          safetyReport: {
            nsfwFlag: Boolean(n.nsfw) || nodeTopics.some((t) => /^(nsfw|nsfl)$/i.test(t)),
            passedBlacklist: true,
            passedQualityGate: true,
          },
        };
      });
    };

    const settledSpecs = await Promise.allSettled(specs.map(fetchSpec));
    const merged = new Map<string, DiscoverCardItem>();
    let okAny = false;
    let firstErr: unknown = null;
    for (const r of settledSpecs) {
      if (r.status === "fulfilled") {
        okAny = true;
        for (const it of r.value) {
          if (it.remoteId && !merged.has(it.remoteId)) merged.set(it.remoteId, it);
        }
      } else if (!firstErr) {
        firstErr = r.reason;
      }
    }
    if (!okAny && firstErr) throw firstErr instanceof Error ? firstErr : new Error(String(firstErr));
    const items = Array.from(merged.values());
    return { items, total: items.length };
  };

  const fetchPygmalionNative = async (): Promise<{ items: DiscoverCardItem[]; total: number }> => {
    const baseQ = params.workshopTag
      ? params.workshopTag.replace(/^#/, "").trim()
      : translatedQ
      ? params.requireFurryOnly && !/furry|anthro/i.test(translatedQ)
        ? `${translatedQ} furry`
        : translatedQ
      : params.requireFurryOnly
      ? "furry"
      : "";
    const pairs: Array<[string, number, boolean]> =
      !translatedQ && !params.workshopTag && params.requireFurryOnly
        ? [
            ["furry", 1, false],
            ["furry", 2, false],
            ["anthro", 1, false],
            ["dragon", 1, false],
            ["werewolf", 1, false],
            ["kemono", 1, false],
            ...(allowNsfw
              ? ([
                  ["furry", 1, true],
                  ["anthro", 1, true],
                  ["wolf", 1, true],
                  ["bara", 1, true],
                ] as Array<[string, number, boolean]>)
              : []),
          ]
        : [
            [baseQ, 1, false],
            [baseQ, 2, false],
            ...(allowNsfw
              ? ([[baseQ || "furry", 1, true]] as Array<[string, number, boolean]>)
              : []),
          ];

    const runPair = async (q: string, pNum: number, onlySensitive = false) => {
      const resp = await AtelierHttp.requestText({
        url: "https://server.pygmalion.chat/galatea.v1.PublicCharacterService/CharacterSearch",
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": ua },
        body: JSON.stringify({
          query: q,
          page: pNum,
          pageSize: 32,
          includeSensitive: allowNsfw,
          ...(onlySensitive ? { onlySensitive: true } : {}),
          orderBy: params.sort === "latest" ? "CHARACTER_ORDER_BY_NEWEST" : "CHARACTER_ORDER_BY_DOWNLOADS",
        }),
      });
      if (resp.status >= 400) throw new Error(`Pygmalion HTTP ${resp.status}`);
      const parsed = JSON.parse(resp.body) as { characters?: Array<Record<string, unknown>> };
      return (parsed.characters || []).map((c): DiscoverCardItem => {
        const tags = Array.isArray(c.tags) ? c.tags.map(String) : [];
        const desc = String(c.description || "");
        const owner = c.owner as Record<string, unknown> | undefined;
        return {
          source: "pygmalion",
          remoteId: String(c.id || ""),
          name: String(c.displayName || "Untitled"),
          author: String(owner?.displayName || owner?.username || "Pygmalion"),
          tagline: desc.slice(0, 140),
          description: desc,
          firstMesPreview: desc.slice(0, 400),
          tags,
          tokenCount: Number(c.personalityTokenCount) || Math.max(450, Math.ceil(desc.length / 4)),
          hasLorebook: false,
          lorebookCount: 0,
          firstMesLength: Math.max(80, desc.length),
          coverUrl: String(c.avatarUrl || ""),
          downloadFormat: "json",
          likes: Number(c.downloads) || Number(c.views) || 0,
          updatedAt: typeof c.updatedAt === "string" ? c.updatedAt : undefined,
          safetyReport: {
            nsfwFlag:
              onlySensitive ||
              Boolean(c.isSensitive) ||
              tags.some((t) => /^(nsfw|nsfl|18\+|smut|bara)$/i.test(t)),
            passedBlacklist: true,
            passedQualityGate: true,
          },
        };
      });
    };

    const settledPairs = await Promise.allSettled(
      pairs.map(([q, p, sens]) => runPair(q, p, sens))
    );
    const merged = new Map<string, DiscoverCardItem>();
    let ok = false;
    let firstErr: unknown = null;
    for (const r of settledPairs) {
      if (r.status === "fulfilled") {
        ok = true;
        for (const it of r.value) if (it.remoteId && !merged.has(it.remoteId)) merged.set(it.remoteId, it);
      } else if (!firstErr) firstErr = r.reason;
    }
    if (!ok && firstErr) throw firstErr instanceof Error ? firstErr : new Error(String(firstErr));
    const items = Array.from(merged.values());
    return { items, total: items.length };
  };

  const fetchCharacterTavernNative = async (): Promise<{ items: DiscoverCardItem[]; total: number }> => {
    const decodeDevalue = (arr: unknown[], rootIdx = 0): unknown => {
      const seen = new Map<number, unknown>();
      const walk = (i: unknown): unknown => {
        if (typeof i !== "number" || i < 0 || i >= arr.length) return typeof i === "number" ? null : i;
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
        for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = walk(val);
        return out;
      };
      return walk(rootIdx);
    };

    const specs: Array<{ query: string; page: number; hintTag?: string }> = params.workshopTag
      ? [{ query: params.workshopTag.replace(/^#/, "").trim(), page: 1 }]
      : translatedQ
      ? [
          { query: translatedQ, page: 1 },
          { query: `${translatedQ} anthro`, page: 1, hintTag: "Anthro" },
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

    const runSpec = async (sp: { query: string; page: number; hintTag?: string }) => {
      const u = new URL("https://character-tavern.com/search/cards/__data.json");
      if (sp.query) u.searchParams.set("query", sp.query);
      if (minTokensParam > 0) u.searchParams.set("minimum_tokens", String(minTokensParam));
      u.searchParams.set("page", String(sp.page));
      const resp = await AtelierHttp.requestText({
        url: u.toString(),
        method: "GET",
        headers: { Accept: "application/json", "User-Agent": ua },
      });
      if (resp.status >= 400) throw new Error(`CharacterTavern HTTP ${resp.status}`);
      const firstLine = (resp.body || "").split("\n")[0]?.trim();
      if (!firstLine) return [];
      const parsed = JSON.parse(firstLine) as { nodes?: Array<{ data?: unknown[] }> };
      const nodeData = parsed.nodes?.[2]?.data;
      if (!Array.isArray(nodeData)) return [];
      const decoded = decodeDevalue(nodeData, 0) as {
        searchResults?: { hits?: Array<Record<string, unknown>> };
      };
      const hits = decoded?.searchResults?.hits || [];
      return hits.map((c): DiscoverCardItem => {
        const path = String(c.path || c.id || "");
        const tagline = String(c.tagline || "").trim();
        const warnings = Array.isArray(c.contentWarnings) ? c.contentWarnings.map(String) : [];
        const rawTags = Array.isArray(c.tags) ? c.tags.map(String) : [];
        const tags = Array.from(new Set([...rawTags, ...(sp.hintTag ? [sp.hintTag] : [])])).filter(Boolean);
        const tokens = Number(c.permanentTokens) || 800;
        return {
          source: "charactertavern",
          remoteId: path,
          name: String(c.name || path || "Untitled"),
          author: String(c.author || (path.includes("/") ? path.split("/")[0] : "CT Creator")),
          tagline,
          description: tagline,
          firstMesPreview: tagline,
          tags,
          tokenCount: tokens,
          hasLorebook: Boolean(c.hasLorebook),
          lorebookCount: c.hasLorebook ? 1 : 0,
          firstMesLength: tokens >= 1500 ? 320 : 120,
          coverUrl: path ? `https://cards.character-tavern.com/${path}.png` : "",
          downloadFormat: "png",
          likes: Number(c.likes) || Number(c.downloads) || 0,
          safetyReport: {
            nsfwFlag: Boolean(c.isNSFW) || warnings.some((w) => /nsfw|sexual|explicit|gore/i.test(w)),
            passedBlacklist: true,
            passedQualityGate: true,
          },
        };
      });
    };
    const res = await Promise.allSettled(specs.map(runSpec));
    const merged = new Map<string, DiscoverCardItem>();
    let ok = false;
    let firstErr: unknown = null;
    for (const r of res) {
      if (r.status === "fulfilled") {
        ok = true;
        for (const it of r.value) if (it.remoteId && !merged.has(it.remoteId)) merged.set(it.remoteId, it);
      } else if (!firstErr) firstErr = r.reason;
    }
    if (!ok && firstErr) throw firstErr instanceof Error ? firstErr : new Error(String(firstErr));
    const items = Array.from(merged.values());
    return { items, total: items.length };
  };

  const settled = await Promise.allSettled([
    fetchWyvernNative(),
    fetchChubNative(),
    fetchPygmalionNative(),
    fetchCharacterTavernNative(),
  ]);

  const rawItems: DiscoverCardItem[] = [];
  const sources: DiscoverSearchResponse["sources"] = [];
  const metaList: Array<{ id: string; label: string }> = [
    { id: "wyvern", label: "WyvernChat" },
    { id: "chub", label: "Chub.ai" },
    { id: "pygmalion", label: "Pygmalion" },
    { id: "charactertavern", label: "CharacterTavern" },
  ];

  settled.forEach((r, i) => {
    const m = metaList[i];
    if (r.status === "fulfilled") {
      rawItems.push(...r.value.items);
      sources.push({ source: m.id, label: m.label, ok: true, count: r.value.items.length });
    } else {
      sources.push({
        source: m.id,
        label: m.label,
        ok: false,
        count: 0,
        error: r.reason instanceof Error ? r.reason.message : String(r.reason),
      });
    }
  });

  const effectiveNativeCfg: DiscoverFilterConfig = allowNsfw
    ? {
        ...cfg,
        blockNsfw: false,
        blacklist: allowNsfl
          ? []
          : cfg.nsfwAvoidList || [...DEFAULT_LOCAL_NSFW_AVOID_LIST],
      }
    : cfg;

  const effectiveCraftTier =
    params.workshopTag
      ? "all"
      : allowNsfw && minCraftTier === "A"
      ? "B"
      : minCraftTier;

  const filtered = filterNativeItems(rawItems, effectiveNativeCfg, {
    requireLorebook: params.requireLorebook,
    requireFurryOnly: params.requireFurryOnly,
    styleStandard,
    minCraftTier: effectiveCraftTier,
    preferNsfw: allowNsfw,
    onlyNsfw,
    genre: params.genre,
    species: params.species,
    gender: params.gender,
    language: params.language,
    sort: params.sort,
    workshopMode: Boolean(params.workshopTag),
  });

  if (nativePoolCache.size > 20) {
    const oldest = nativePoolCache.keys().next().value;
    if (oldest) nativePoolCache.delete(oldest);
  }
  nativePoolCache.set(poolKey, {
    createdAt: Date.now(),
    items: filtered.items,
    filteredOutCount: filtered.filteredOutCount,
    sources,
  });

  const total = filtered.items.length;
  const totalPages = Math.max(1, Math.ceil(total / params.limit));
  const safePage = Math.min(Math.max(1, params.page), totalPages);
  const start = (safePage - 1) * params.limit;

  return {
    items: filtered.items.slice(start, start + params.limit),
    total,
    totalPages,
    currentPage: safePage,
    filteredOutCount: filtered.filteredOutCount,
    sources,
    filterConfig: cfg,
  };
}

export async function downloadDiscoverCardBinary(item: DiscoverCardItem): Promise<{
  bytes: Uint8Array;
  filename: string;
  coverBlob: Blob | null;
}> {
  if (item.source === COMMUNITY_WORKSHOP_SOURCE) {
    if (isCloudWorkshopConfigured()) {
      const { cardJson } = await callWorkshopCloud<{ cardJson: string }>({
        action: "download",
        id: item.remoteId,
      });
      if (typeof cardJson !== "string") throw new Error("云端角色卡格式无效");
      return {
        bytes: new TextEncoder().encode(cardJson),
        filename: `${item.remoteId}.json`,
        coverBlob: readWorkshopAvatar(JSON.parse(cardJson)),
      };
    }
    const indexUrl = getWorkshopIndexUrl();
    if (!indexUrl) throw new Error("社区工坊目录尚未配置");
    const url = resolveWorkshopCardUrl(indexUrl, item.remoteId, item.downloadFormat);
    const filename = `${item.remoteId}.${item.downloadFormat}`;
    let bytes: Uint8Array;
    if (isNativeAndroid()) {
      const response = await AtelierHttp.requestBase64({ url: url.href });
      if (response.status < 200 || response.status >= 300 || !response.base64) {
        throw new Error(`社区工坊卡片下载失败 HTTP ${response.status}`);
      }
      bytes = Uint8Array.from(atob(response.base64), (char) => char.charCodeAt(0));
    } else {
      const response = await fetch(url, { credentials: "omit", redirect: "error" });
      if (!response.ok) throw new Error(`社区工坊卡片下载失败 HTTP ${response.status}`);
      bytes = new Uint8Array(await response.arrayBuffer());
    }
    return { bytes, filename, coverBlob: null };
  }

  if (!isNativeAndroid()) {
    const dlUrl = `/api/discover/download/${encodeURIComponent(item.source)}/${encodeURIComponent(
      item.remoteId
    )}`;
    const res = await fetch(dlUrl);
    if (!res.ok) throw new Error(`下载原卡失败 HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const rawFilename = res.headers.get("X-Atelier-Filename");
    const filename = rawFilename
      ? decodeURIComponent(rawFilename)
      : `${item.name}.${item.downloadFormat}`;
    let coverBlob: Blob | null = null;
    const coverUrl = res.headers.get("X-Atelier-Cover-Url") || item.coverUrl;
    if (coverUrl) {
      try {
        const imgRes = await fetch(coverUrl);
        if (imgRes.ok) coverBlob = await imgRes.blob();
      } catch {
        // optional
      }
    }
    return { bytes, filename, coverBlob };
  }

  // Standalone Android APK download via native bridge (supports WyvernChat, Chub.ai PNG, Pygmalion V2 JSON)
  if (item.source === "charactertavern") {
    const pngUrl = `https://cards.character-tavern.com/${encodeURI(item.remoteId)}.png`;
    const b64Res = await AtelierHttp.requestBase64({ url: pngUrl });
    if (b64Res.status < 400 && b64Res.base64) {
      const bin = atob(b64Res.base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const coverBlob = new Blob([bytes], { type: b64Res.contentType || "image/png" });
      return { bytes, filename: `${item.name.replace(/[\\/:*?"<>|]/g, "_")}.png`, coverBlob };
    }
    throw new Error(`下载 CharacterTavern 原卡失败 HTTP ${b64Res.status}`);
  }

  if (item.source === "chub") {
    const picture = async (url: string) => {
      const b64Res = await AtelierHttp.requestBase64({ url });
      if (b64Res.status >= 400 || !b64Res.base64) return { status: b64Res.status };
      const bytes = Uint8Array.from(atob(b64Res.base64), (char) => char.charCodeAt(0));
      return { status: b64Res.status, bytes, blob: new Blob([bytes], { type: b64Res.contentType || "image/png" }) };
    };
    const safeName = item.name.replace(/[\\/:*?"<>|]/g, "_");
    // A card that was renamed or moved keeps its file under the old name: Chub tells where it lies
    const pngUrl = `https://avatars.charhub.io/avatars/${encodeURI(item.remoteId)}/chara_card_v2.png`;
    let status = 0;
    for (const url of new Set([pngUrl, item.cardFileUrl])) {
      if (!url) continue;
      const png = await picture(url);
      if (png.bytes) return { bytes: png.bytes, filename: `${safeName}.png`, coverBlob: png.blob };
      status = png.status;
    }
    // The picture is gone: the text of the card is still there
    const chubKey = (readLocalNativeFilterConfig().chubApiKey || "").trim();
    const detail = await AtelierHttp.requestText({
      url: chubDetailUrl(item.remoteId),
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
        Referer: "https://chub.ai/",
        ...(chubKey ? { "CH-API-KEY": chubKey, Authorization: `Bearer ${chubKey}` } : {}),
      },
    });
    if (detail.status >= 400) throw new Error(`下载 Chub 原卡失败 HTTP ${status}，备用接口 HTTP ${detail.status}`);
    const { node } = JSON.parse(detail.body) as { node?: ChubCardNode };
    const card = chubNodeToCard(node, item.remoteId);
    if (!card) throw new Error("下载 Chub 原卡失败：作者没有公开这张卡的内容");
    let coverBlob: Blob | null = null;
    for (const url of new Set([node?.max_res_url, item.coverUrl])) {
      if (coverBlob || !url?.startsWith("http")) continue;
      coverBlob = await picture(url).then((found) => found.blob ?? null, () => null);
    }
    return { bytes: new TextEncoder().encode(JSON.stringify(card, null, 2)), filename: `${safeName}.v2.json`, coverBlob };
  }

  if (item.source === "pygmalion") {
    const pRes = await AtelierHttp.requestText({
      url: `https://server.pygmalion.chat/api/export/character/${encodeURIComponent(item.remoteId)}/v2`,
      method: "GET",
      headers: { Accept: "application/json", "User-Agent": "AtelierTavern-Android/1.0" },
    });
    if (pRes.status >= 400) throw new Error(`下载 Pygmalion 原卡失败 HTTP ${pRes.status}`);
    const j = JSON.parse(pRes.body) as {
      character?: { data?: Record<string, unknown> };
      data?: Record<string, unknown>;
    };
    const cardObj = j.character?.data ? j.character : { spec: "chara_card_v2", spec_version: "2.0", data: j.data || {} };
    const bytes = new TextEncoder().encode(JSON.stringify(cardObj, null, 2));
    let coverBlob: Blob | null = null;
    const av = String(cardObj.data?.avatar || item.coverUrl || "");
    if (av.startsWith("http")) {
      try {
        const b64 = await AtelierHttp.requestBase64({ url: av });
        if (b64.status < 400 && b64.base64) {
          const bin = atob(b64.base64);
          const u8 = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          coverBlob = new Blob([u8], { type: b64.contentType || "image/png" });
        }
      } catch {
        // optional
      }
    }
    return { bytes, filename: `${item.name.replace(/[\\/:*?"<>|]/g, "_")}.v2.json`, coverBlob };
  }

  const resp = await AtelierHttp.requestText({
    url: `https://api.wyvern.chat/characters/${encodeURIComponent(item.remoteId)}`,
    method: "GET",
    headers: { Accept: "application/json", "User-Agent": "AtelierTavern-Android/1.0" },
  });
  if (resp.status >= 400) throw new Error(`拉取角色详情失败 HTTP ${resp.status}`);
  const c = JSON.parse(resp.body) as Record<string, unknown>;
  const rawLbs = Array.isArray(c.lorebooks) ? (c.lorebooks as Array<Record<string, unknown>>) : [];
  const mergedEntries: Array<Record<string, unknown>> = [];
  for (const lb of rawLbs) {
    const entries = Array.isArray(lb.entries) ? (lb.entries as Array<Record<string, unknown>>) : [];
    for (const e of entries) {
      if (!String(e.content || "").trim()) continue;
      mergedEntries.push({
        id: mergedEntries.length + 1,
        keys: Array.isArray(e.keys) ? e.keys : [],
        content: e.content,
        enabled: e.enabled !== false,
        insertion_order: Number(e.insertion_order) || 100 - mergedEntries.length,
        constant: Boolean(e.constant) || !(Array.isArray(e.keys) && e.keys.length),
        name: String(e.name || e.comment || `Lore #${mergedEntries.length + 1}`),
        position: String(e.position || "before_char"),
      });
    }
  }
  const v3 = {
    spec: "chara_card_v3",
    spec_version: "3.0",
    data: {
      name: c.name || item.name,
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
      character_book: mergedEntries.length ? { entries: mergedEntries } : undefined,
    },
  };
  const bytes = new TextEncoder().encode(JSON.stringify(v3, null, 2));

  let coverBlob: Blob | null = null;
  const avatarUrl = String(c.avatar || item.coverUrl || "");
  if (avatarUrl.startsWith("http")) {
    try {
      const b64Res = await AtelierHttp.requestBase64({ url: avatarUrl });
      if (b64Res.status < 400 && b64Res.base64) {
        const bin = atob(b64Res.base64);
        const u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        coverBlob = new Blob([u8], { type: b64Res.contentType || "image/png" });
      }
    } catch {
      // optional cover
    }
  }
  return { bytes, filename: `${item.name}.v3.json`, coverBlob };
}

export async function downloadCardFromDirectUrl(url: string): Promise<{
  bytes: Uint8Array;
  filename: string;
  coverBlob: Blob | null;
}> {
  if (!isNativeAndroid()) {
    const res = await fetch("/api/discover/import-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error((j as { error?: string }).error || `HTTP ${res.status}`);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    const rawFilename = res.headers.get("X-Atelier-Filename");
    const filename = rawFilename ? decodeURIComponent(rawFilename) : "imported-card.json";
    let coverBlob: Blob | null = null;
    const coverUrl = res.headers.get("X-Atelier-Cover-Url");
    if (coverUrl) {
      try {
        const imgRes = await fetch(coverUrl);
        if (imgRes.ok) coverBlob = await imgRes.blob();
      } catch {
        // ignore
      }
    }
    return { bytes, filename, coverBlob };
  }

  // Native Android direct URL fetch
  const wyvernMatch = url.match(/wyvern\.chat\/characters\/([^/?#]+)/i);
  if (wyvernMatch) {
    return downloadDiscoverCardBinary({
      source: "wyvern",
      remoteId: wyvernMatch[1],
      name: wyvernMatch[1],
      author: "",
      tagline: "",
      description: "",
      firstMesPreview: "",
      tags: [],
      tokenCount: 0,
      hasLorebook: false,
      lorebookCount: 0,
      firstMesLength: 0,
      coverUrl: "",
      downloadFormat: "json",
    });
  }
  const b64Res = await AtelierHttp.requestBase64({ url });
  if (b64Res.status >= 400) throw new Error(`直拉链接失败 HTTP ${b64Res.status}`);
  const bin = atob(b64Res.base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const pathLast = url.split("/").pop()?.split("?")[0] || "card.json";
  return { bytes, filename: pathLast, coverBlob: null };
}

export interface OpenRouterGenerationInfo {
  id: string;
  totalCostUsd?: number;
  nativeTokensPrompt?: number;
  nativeTokensCompletion?: number;
  nativeTokensCached?: number;
  nativeTokensCacheWrite?: number;
  providerName?: string;
  model?: string;
}

function finiteOrUndefined(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

/**
 * Queries OpenRouter's exact generation billing endpoint:
 * - Web: GET /api/openrouter/generation/:id
 * - Android APK: direct native GET https://openrouter.ai/api/v1/generation?id=...
 */
export async function fetchOpenRouterGeneration(
  generationId: string,
  apiKey: string
): Promise<OpenRouterGenerationInfo | null> {
  const cleanId = generationId.trim();
  const cleanKey = apiKey.trim();
  if (!cleanId || !cleanKey) return null;

  try {
    if (!isNativeAndroid()) {
      const res = await fetch(
        `/api/openrouter/generation/${encodeURIComponent(cleanId)}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${cleanKey}`,
            Accept: "application/json",
          },
        }
      );
      if (!res.ok) return null;
      const d = (await res.json()) as Record<string, unknown>;
      return {
        id: String(d.id || cleanId),
        totalCostUsd: finiteOrUndefined(d.totalCostUsd ?? d.total_cost),
        nativeTokensPrompt: finiteOrUndefined(
          d.nativeTokensPrompt ?? d.native_tokens_prompt
        ),
        nativeTokensCompletion: finiteOrUndefined(
          d.nativeTokensCompletion ?? d.native_tokens_completion
        ),
        nativeTokensCached: finiteOrUndefined(
          d.nativeTokensCached ?? d.native_tokens_cached
        ),
        nativeTokensCacheWrite: finiteOrUndefined(
          d.nativeTokensCacheWrite ?? d.native_tokens_cache_write
        ),
        providerName:
          typeof (d.providerName ?? d.provider_name) === "string"
            ? String(d.providerName ?? d.provider_name)
            : undefined,
        model: typeof d.model === "string" ? d.model : undefined,
      };
    }

    const resp = await AtelierHttp.requestText({
      url: `https://openrouter.ai/api/v1/generation?id=${encodeURIComponent(cleanId)}`,
      method: "GET",
      headers: {
        Authorization: `Bearer ${cleanKey}`,
        Accept: "application/json",
      },
    });
    if (resp.status >= 400 || !resp.body) return null;
    const raw = JSON.parse(resp.body) as { data?: Record<string, unknown> } & Record<
      string,
      unknown
    >;
    const d = (raw.data && typeof raw.data === "object" ? raw.data : raw) as Record<
      string,
      unknown
    >;
    return {
      id: String(d.id || cleanId),
      totalCostUsd: finiteOrUndefined(d.total_cost),
      nativeTokensPrompt: finiteOrUndefined(d.native_tokens_prompt ?? d.tokens_prompt),
      nativeTokensCompletion: finiteOrUndefined(
        d.native_tokens_completion ?? d.tokens_completion
      ),
      nativeTokensCached: finiteOrUndefined(d.native_tokens_cached ?? d.tokens_cached),
      nativeTokensCacheWrite: finiteOrUndefined(
        d.native_tokens_cache_write ?? d.cache_write_tokens
      ),
      providerName:
        typeof d.provider_name === "string" && d.provider_name.trim()
          ? d.provider_name.trim()
          : undefined,
      model: typeof d.model === "string" ? d.model : undefined,
    };
  } catch {
    return null;
  }
}

export interface OpenRouterCreditsInfo {
  totalCreditsUsd: number;
  totalUsageUsd: number;
  remainingUsd: number;
}

/**
 * Queries OpenRouter remaining credits (`total_credits - total_usage`):
 * - Web: GET /api/openrouter/credits
 * - Android APK: direct native GET https://openrouter.ai/api/v1/credits
 */
export async function fetchOpenRouterCredits(
  apiKey: string
): Promise<OpenRouterCreditsInfo | null> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) return null;

  try {
    if (!isNativeAndroid()) {
      const res = await fetch("/api/openrouter/credits", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${cleanKey}`,
          Accept: "application/json",
        },
      });
      if (!res.ok) return null;
      const d = (await res.json()) as Record<string, unknown>;
      const totalCreditsUsd = finiteOrUndefined(d.totalCreditsUsd ?? d.total_credits) ?? 0;
      const totalUsageUsd = finiteOrUndefined(d.totalUsageUsd ?? d.total_usage) ?? 0;
      const remainingUsd =
        finiteOrUndefined(d.remainingUsd ?? d.remaining) ??
        Math.max(0, totalCreditsUsd - totalUsageUsd);
      return { totalCreditsUsd, totalUsageUsd, remainingUsd };
    }

    const resp = await AtelierHttp.requestText({
      url: "https://openrouter.ai/api/v1/credits",
      method: "GET",
      headers: {
        Authorization: `Bearer ${cleanKey}`,
        Accept: "application/json",
      },
    });
    if (resp.status >= 400 || !resp.body) return null;
    const raw = JSON.parse(resp.body) as { data?: Record<string, unknown> } & Record<
      string,
      unknown
    >;
    const d = (raw.data && typeof raw.data === "object" ? raw.data : raw) as Record<
      string,
      unknown
    >;
    const totalCreditsUsd = finiteOrUndefined(d.total_credits) ?? 0;
    const totalUsageUsd = finiteOrUndefined(d.total_usage) ?? 0;
    const remainingUsd = Math.max(0, totalCreditsUsd - totalUsageUsd);
    return { totalCreditsUsd, totalUsageUsd, remainingUsd };
  } catch {
    return null;
  }
}

const OPENROUTER_IMAGES = "https://openrouter.ai/api/v1/images";

/** The models that can paint. Needs no key. */
export async function fetchOpenRouterImageModels(): Promise<unknown> {
  if (isNativeAndroid()) {
    const reply = await AtelierHttp.requestText({ url: `${OPENROUTER_IMAGES}/models`, method: "GET", headers: { Accept: "application/json" } });
    if (reply.status >= 400) throw new Error(formatUpstreamApiError(reply.status, reply.body));
    return JSON.parse(reply.body);
  }
  const reply = await fetch("/api/openrouter/images/models", { headers: { Accept: "application/json" } });
  if (!reply.ok) throw new Error(formatUpstreamApiError(reply.status, await reply.text().catch(() => "")));
  return reply.json();
}

/** Orders a picture. It can take a minute or two. */
export async function requestOpenRouterImage(apiKey: string, order: object, signal?: AbortSignal): Promise<unknown> {
  const headers = { Authorization: `Bearer ${apiKey.trim()}`, "Content-Type": "application/json", Accept: "application/json" };
  const body = JSON.stringify(order);
  if (isNativeAndroid()) {
    const answer = AtelierHttp.requestText({ url: OPENROUTER_IMAGES, method: "POST", headers, body, timeoutMs: 180_000 });
    const called = new Promise<never>((_, reject) =>
      signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true })
    );
    const reply = await Promise.race([answer, called]);
    if (reply.status >= 400) throw new Error(formatUpstreamApiError(reply.status, reply.body));
    return JSON.parse(reply.body);
  }
  const reply = await fetch("/api/openrouter/images", { method: "POST", headers, body, signal });
  if (!reply.ok) throw new Error(formatUpstreamApiError(reply.status, await reply.text().catch(() => "")));
  return reply.json();
}

/** Dual-platform image generation POST for Venice.ai or OpenAI-compatible `/images/generations` endpoints. */
export async function requestImageGenerationJson(
  endpoint: string,
  apiKey: string,
  order: object,
  signal?: AbortSignal
): Promise<unknown> {
  const headers = {
    Authorization: `Bearer ${apiKey.trim()}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  const body = JSON.stringify(order);
  if (isNativeAndroid()) {
    const answer = AtelierHttp.requestText({ url: endpoint, method: "POST", headers, body, timeoutMs: 180_000 });
    const called = new Promise<never>((_, reject) =>
      signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true })
    );
    const reply = await Promise.race([answer, called]);
    if (reply.status >= 400) throw new Error(formatUpstreamApiError(reply.status, reply.body));
    return JSON.parse(reply.body);
  }
  const reply = await fetch("/api/proxy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ targetUrl: endpoint, headers, body: order }),
    signal,
  });
  if (!reply.ok) throw new Error(formatUpstreamApiError(reply.status, await reply.text().catch(() => "")));
  return reply.json();
}

/** Dual-platform binary image download when an image API responds with a URL instead of b64_json. */
export async function fetchImageBlobByUrl(url: string, signal?: AbortSignal): Promise<Blob> {
  if (isNativeAndroid()) {
    const reply = await AtelierHttp.requestBase64({ url });
    if (reply.status >= 400) throw new Error(formatUpstreamApiError(reply.status, ""));
    const bytes = Uint8Array.from(atob(reply.base64), (c) => c.charCodeAt(0));
    return new Blob([bytes], { type: reply.contentType || "image/png" });
  }
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(formatUpstreamApiError(res.status, ""));
  return res.blob();
}

function extractGoogleTranslateClientText(parsed: unknown): string {
  if (typeof parsed === "string") return parsed.trim();
  if (Array.isArray(parsed)) {
    if (typeof parsed[0] === "string") return parsed[0].trim();
    if (Array.isArray(parsed[0])) {
      if (typeof parsed[0][0] === "string") return parsed[0][0].trim();
      const parts: string[] = [];
      for (const seg of parsed[0]) {
        if (Array.isArray(seg) && typeof seg[0] === "string") parts.push(seg[0]);
      }
      if (parts.length) return parts.join("").trim();
    }
  }
  return "";
}

/**
 * Dual-platform free zero-key EN -> ZH-CN batch translation helper:
 * - Web: POST /api/ai-helper/translate
 * - Android APK: direct native Google Clients5 (primary) + MyMemory (fallback), 4x parallel
 */
export async function translateBatchFreeEnToZh(
  items: Array<{ id: string; text: string }>
): Promise<Record<string, string>> {
  if (!items.length) return {};
  if (!isNativeAndroid()) {
    try {
      const res = await fetch("/api/ai-helper/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      if (!res.ok) return {};
      const j = (await res.json()) as { translations?: Record<string, string> };
      return j.translations || {};
    } catch {
      return {};
    }
  }

  const out: Record<string, string> = {};
  const batch = items.slice(0, 48);
  const ua = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36";

  const translateOne = async (item: { id: string; text: string }) => {
    const clean = item.text.trim().slice(0, 400);
    if (!clean) return;
    // Primary: Google Clients5 zero-key
    try {
      const gResp = await AtelierHttp.requestText({
        url: `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=zh-CN&q=${encodeURIComponent(clean)}`,
        method: "GET",
        headers: { Accept: "application/json", "User-Agent": ua },
      });
      if (gResp.status < 400 && gResp.body) {
        const t = extractGoogleTranslateClientText(JSON.parse(gResp.body));
        if (t && t !== clean) {
          out[item.id] = t;
          return;
        }
      }
    } catch {
      // fall through
    }
    // Backup: MyMemory
    try {
      const resp = await AtelierHttp.requestText({
        url: `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=en|zh-CN`,
        method: "GET",
        headers: { Accept: "application/json" },
      });
      if (resp.status < 400 && resp.body) {
        const j = JSON.parse(resp.body) as { responseData?: { translatedText?: string } };
        const t = String(j.responseData?.translatedText || "").trim();
        if (t && !/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(t)) {
          out[item.id] = t;
        }
      }
    } catch {
      // ignore
    }
  };

  let cursor = 0;
  const workers = Array.from({ length: Math.min(4, batch.length) }, async () => {
    while (cursor < batch.length) {
      const cur = batch[cursor++];
      if (cur) await translateOne(cur);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Dual-platform non-streaming JSON POST for small helper models (OpenRouter / Local Ollama).
 */
export async function postSmallModelChatJson(
  targetUrl: string,
  headers: Record<string, string>,
  body: Record<string, unknown>
): Promise<string | null> {
  try {
    if (!isNativeAndroid()) {
      const res = await fetch("/api/proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUrl, headers, body }),
      });
      if (!res.ok) return null;
      const j = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return j.choices?.[0]?.message?.content || null;
    }

    const resp = await AtelierHttp.requestText({
      url: targetUrl,
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    if (resp.status >= 400 || !resp.body) return null;
    const j = JSON.parse(resp.body) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return j.choices?.[0]?.message?.content || null;
  } catch {
    return null;
  }
}

export interface RemoteOpenRouterModel {
  id: string;
  name: string;
  contextLength: number;
}

/**
 * Fetches live OpenRouter model catalog (dual-platform Web & Native Android).
 */
export async function fetchOpenRouterModels(): Promise<RemoteOpenRouterModel[]> {
  try {
    if (!isNativeAndroid()) {
      const res = await fetch("/api/openrouter/models");
      if (!res.ok) return [];
      const j = (await res.json()) as { models?: RemoteOpenRouterModel[] };
      return j.models || [];
    }
    const resp = await AtelierHttp.requestText({
      url: "https://openrouter.ai/api/v1/models",
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (resp.status >= 400 || !resp.body) return [];
    const j = JSON.parse(resp.body) as {
      data?: Array<{ id?: string; name?: string; context_length?: number; created?: number }>;
    };
    return (j.data || [])
      .filter((m) => m.id && !String(m.id).endsWith(":batch"))
      .sort((a, b) => (Number(b.created) || 0) - (Number(a.created) || 0))
      .map((m) => ({
        id: String(m.id),
        name: String(m.name || m.id),
        contextLength: Number(m.context_length) || 0,
      }));
  } catch {
    return [];
  }
}

/**
 * Fetches live available model IDs from ANY OpenAI-compatible provider or local Ollama/LM Studio
 * (`GET ${baseUrl}/models` or Ollama `/api/tags` fallback) on both Web and Native Android.
 */
export async function fetchProviderModels(preset: {
  baseUrl: string;
  apiKey?: string;
  protocol?: string;
}): Promise<{ ok: boolean; models: string[]; error?: string }> {
  const cleanBase = (preset.baseUrl || "").trim().replace(/\/+$/, "");
  if (!cleanBase) return { ok: false, models: [], error: "请先填写 API Base URL" };

  const isGeminiNative =
    preset.protocol === "gemini" ||
    (cleanBase.includes("generativelanguage.googleapis.com") && !cleanBase.includes("/openai"));

  const modelsUrl = isGeminiNative
    ? `${cleanBase.replace(/\/models\/?$/, "")}/models?pageSize=100`
    : cleanBase.endsWith("/models")
    ? cleanBase
    : cleanBase.endsWith("/chat/completions")
    ? cleanBase.replace(/\/chat\/completions$/, "/models")
    : `${cleanBase}/models`;

  const cleanKey = (preset.apiKey || "").replace(/[\r\n]+/g, "").trim();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (cleanKey) {
    if (isGeminiNative) {
      headers["x-goog-api-key"] = cleanKey;
    } else if (preset.protocol === "anthropic") {
      headers["x-api-key"] = cleanKey;
      headers["anthropic-version"] = "2023-06-01";
    } else {
      headers.Authorization = `Bearer ${cleanKey}`;
    }
  }

  const parseModelList = (rawText: string): string[] => {
    try {
      const j = JSON.parse(rawText) as {
        data?: Array<{ id?: string; name?: string }>;
        models?: Array<{
          id?: string;
          name?: string;
          model?: string;
          supportedGenerationMethods?: string[];
        }>;
      };
      if (isGeminiNative && Array.isArray(j.models)) {
        const gem = j.models
          .filter((x) => {
            const methods = x.supportedGenerationMethods;
            if (Array.isArray(methods) && !methods.includes("generateContent")) return false;
            const n = String(x.name || "").replace(/^models\//i, "");
            return /^gemini/i.test(n) && !/embedding|imagen|veo|tts|audio/i.test(n);
          })
          .map((x) => String(x.name || "").replace(/^models\//i, "").trim())
          .filter(Boolean);
        return Array.from(new Set(gem)).slice(0, 200);
      }
      const arr = Array.isArray(j.data)
        ? j.data.map((x) => String(x?.id || x?.name || "").trim())
        : Array.isArray(j.models)
        ? j.models.map((x) => String(x?.id || x?.name || x?.model || "").trim())
        : [];
      return Array.from(new Set(arr.filter((id) => id && !id.endsWith(":batch")))).slice(0, 400);
    } catch {
      return [];
    }
  };

  try {
    let status = 0;
    let bodyText = "";
    if (isNativeAndroid()) {
      const resp = await AtelierHttp.requestText({
        url: modelsUrl,
        method: "GET",
        headers,
      });
      status = resp.status;
      bodyText = resp.body || "";
    } else {
      const res = await fetch("/api/proxy/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUrl: modelsUrl, headers }),
      });
      status = res.status;
      bodyText = await res.text();
    }

    if (status >= 200 && status < 300) {
      const models = parseModelList(bodyText);
      if (models.length > 0) return { ok: true, models };
    }

    // Fallback for Ollama native /api/tags when /v1/models fails or returns empty
    if (cleanBase.includes("11434")) {
      const tagsUrl = cleanBase.replace(/\/v1$/, "") + "/api/tags";
      let tStatus = 0;
      let tBody = "";
      if (isNativeAndroid()) {
        const resp = await AtelierHttp.requestText({ url: tagsUrl, method: "GET" });
        tStatus = resp.status;
        tBody = resp.body || "";
      } else {
        const res = await fetch("/api/proxy/models", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetUrl: tagsUrl, headers: {} }),
        });
        tStatus = res.status;
        tBody = await res.text();
      }
      if (tStatus >= 200 && tStatus < 300) {
        const models = parseModelList(tBody);
        if (models.length > 0) return { ok: true, models };
      }
    }

    return {
      ok: false,
      models: [],
      error: `HTTP ${status || "网络错误"}（部分国内 Coding Plan 不开放 /models 列表，可直接使用下方预设模型或手动输入模型名）`,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      models: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
