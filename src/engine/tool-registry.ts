/**
 * 客户端只读工具注册表（免密钥，全部使用公开接口）。
 *
 * 供主循环以 OpenAI function calling 形式调用：工具定义通过
 * TOOL_DEFINITIONS / getEnabledToolDefinitions 暴露给模型，模型返回的
 * 调用由 executeToolCall 执行，结果以中文文本回填给模型。
 *
 * 所有工具均为只读：查地点、规划路线、查天气、报时间、掷骰子、
 * 查本地设定与记忆、兜底联网搜索，不会写入或修改任何数据。
 */

export interface ToolCallLike {
  id: string;
  name: string;
  arguments: string;
}

export interface ToolExecutionContext {
  loreEntries?: Array<{ title: string; keys: string[]; content: string }>;
  memoryAnchors?: Array<{ fact: string; category?: string; resolved?: boolean }>;
  signal?: AbortSignal;
}

export interface ToolExecutionResult {
  ok: boolean;
  text: string;
  summaryZh: string;
  label: string;
}

export const TOOL_DEFINITIONS: Array<{
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}> = [
  {
    type: "function",
    function: {
      name: "place_search",
      description:
        "查询真实世界地点的名称、分类、完整地址与经纬度，并给出可在谷歌地图打开的链接。当用户问某个真实地点在哪里、地址是什么、坐标是多少，或需要确认一个真实地点是否存在时使用。不要用于虚构地点。",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "地点名称或搜索关键词，建议加上城市以便定位，例如“天坛 北京”" },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "route_plan",
      description:
        "规划两个真实地点之间的驾车、步行或骑行路线，返回距离与所需时长。当用户问怎么去、路线多远、开车或走路要多久时使用。地点会先自动定位到真实坐标。",
      parameters: {
        type: "object",
        properties: {
          from: { type: "string", description: "起点地点名称或地址，建议加上城市" },
          to: { type: "string", description: "终点地点名称或地址，建议加上城市" },
          mode: {
            type: "string",
            enum: ["driving", "walking", "cycling"],
            description: "出行方式：driving 驾车、walking 步行、cycling 骑行，缺省为 driving",
          },
        },
        required: ["from", "to"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "weather_now",
      description:
        "查询指定真实地点的当前天气、气温、体感温度、风速，以及明日天气概览。当用户问现在天气怎么样、冷不冷、要不要带伞或明天如何时使用。地点必须是真实地名。",
      parameters: {
        type: "object",
        properties: {
          place: { type: "string", description: "要查询天气的真实地点名称，建议加上城市，例如“上海”" },
        },
        required: ["place"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "current_datetime",
      description:
        "获取当前本地日期、星期与时间，同时返回 UTC 时间。只要回答涉及现在几点、今天星期几、当前日期，或需要以实时时间为准时就先用这个工具，不要凭训练数据猜测年份或日期。",
      parameters: {
        type: "object",
        properties: {},
        required: [],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "dice_roll",
      description:
        "掷骰子并返回每颗骰子的点数与总和。当用户要求掷骰、抽签、随机判定成败或需要一个随机数时使用，不要自己编造点数。",
      parameters: {
        type: "object",
        properties: {
          sides: { type: "integer", description: "骰子面数，缺省 100，范围 2 到 1000" },
          count: { type: "integer", description: "掷几颗，缺省 1，范围 1 到 20" },
          bonus: { type: "integer", description: "额外加值，缺省 0，范围 -1000 到 1000" },
        },
        required: [],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "lore_search",
      description:
        "在本地世界观设定条目与记忆锚点中检索相关内容。当问题涉及已有设定、人物或地点背景、之前确认过的事实与记忆时使用；先查本地资料，不要凭空编造设定。",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "要检索的关键词或短语" },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "免密钥兜底联网搜索，返回简短摘要与来源链接。当用户需要最新信息、实时事件、公开资料，或本地设定中没有的内容时使用。这是兜底搜索，不是官方联网搜索通道，结果需要核实并在回答中注明来源；没有结果时应换一个关键词再试。",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "搜索关键词" },
          max_results: { type: "integer", description: "最多返回几条结果，缺省 5，范围 1 到 10" },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
];

/** 按工具名过滤工具定义；不传 names 时返回全量定义。 */
export function getEnabledToolDefinitions(
  names?: string[]
): Array<{
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}> {
  if (!names) return TOOL_DEFINITIONS.slice();
  const wanted = new Set(names);
  return TOOL_DEFINITIONS.filter((def) => wanted.has(def.function.name));
}

const REQUEST_TIMEOUT_MS = 12000;

const TOOL_LABELS: Record<string, string> = {
  place_search: "查真实地点",
  route_plan: "路线规划",
  weather_now: "查天气",
  current_datetime: "当前时间",
  dice_roll: "掷骰子",
  lore_search: "查设定与记忆",
  web_search: "联网搜索（兜底）",
};

function labelForTool(name: string): string {
  return TOOL_LABELS[name] || "工具调用";
}

function okResult(text: string, summaryZh: string, label: string): ToolExecutionResult {
  return { ok: true, text, summaryZh, label };
}

function failResult(text: string, label: string, summaryZh?: string): ToolExecutionResult {
  return { ok: false, text, summaryZh: summaryZh ?? truncateZh(text, 80), label };
}

function truncateZh(text: string, maxLen: number): string {
  const flat = String(text || "").replace(/\s+/g, " ").trim();
  if (flat.length <= maxLen) return flat;
  return `${flat.slice(0, Math.max(0, maxLen - 1))}…`;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function reqString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function toText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function numValue(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim()) return Number(value);
  return NaN;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = numValue(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function describeError(error: unknown): string {
  const name =
    typeof error === "object" && error !== null && "name" in error
      ? String((error as { name: unknown }).name)
      : "";
  if (name === "AbortError" || name === "TimeoutError") {
    return "请求超时或已取消，请稍后重试";
  }
  if (error instanceof Error) return error.message || "未知错误";
  const text = String(error || "").trim();
  return text || "未知错误";
}

/**
 * 合并外部 signal 与 12 秒超时。
 * 优先用 AbortSignal.timeout（配合 AbortSignal.any 合并外部 signal），
 * 不可用时用 AbortController + setTimeout 兜底。
 */
function createRequestSignal(external?: AbortSignal): AbortSignal {
  try {
    const ctor = AbortSignal as unknown as {
      timeout?: (ms: number) => AbortSignal;
      any?: (signals: AbortSignal[]) => AbortSignal;
    };
    if (typeof ctor.timeout === "function") {
      const timeoutSignal = ctor.timeout(REQUEST_TIMEOUT_MS);
      if (!external) return timeoutSignal;
      if (typeof ctor.any === "function") {
        return ctor.any([external, timeoutSignal]);
      }
      const controller = new AbortController();
      if (external.aborted) {
        controller.abort();
      } else {
        external.addEventListener("abort", () => controller.abort(), { once: true });
      }
      timeoutSignal.addEventListener("abort", () => controller.abort(), { once: true });
      return controller.signal;
    }
  } catch {
    // AbortSignal.timeout 不可用时走下面的兜底实现
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    try {
      controller.abort();
    } catch {
      // 已中止时忽略
    }
  }, REQUEST_TIMEOUT_MS);
  const maybeTimer = timer as unknown as { unref?: () => void };
  if (maybeTimer && typeof maybeTimer.unref === "function") {
    try {
      maybeTimer.unref();
    } catch {
      // 忽略
    }
  }
  if (external) {
    if (external.aborted) {
      controller.abort();
    } else {
      external.addEventListener("abort", () => controller.abort(), { once: true });
    }
  }
  return controller.signal;
}

async function fetchJson(
  url: string,
  signal?: AbortSignal,
  headers?: Record<string, string>
): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: "application/json", ...(headers || {}) },
    signal: createRequestSignal(signal),
  });
  if (!response.ok) throw new Error(`请求失败（HTTP ${response.status}）`);
  return response.json();
}

/** WMO 天气代码转中文说明。 */
export function weatherCodeZh(code: number): string {
  switch (Math.round(code)) {
    case 0:
      return "晴";
    case 1:
      return "晴间多云";
    case 2:
      return "多云";
    case 3:
      return "阴";
    case 45:
    case 48:
      return "雾";
    case 51:
    case 53:
    case 55:
      return "毛毛雨";
    case 56:
    case 57:
      return "冻毛毛雨";
    case 61:
      return "小雨";
    case 63:
      return "中雨";
    case 65:
      return "大雨";
    case 66:
    case 67:
      return "冻雨";
    case 71:
      return "小雪";
    case 73:
      return "中雪";
    case 75:
      return "大雪";
    case 77:
      return "雪粒";
    case 80:
      return "阵雨";
    case 81:
      return "较强阵雨";
    case 82:
      return "暴雨";
    case 85:
    case 86:
      return "阵雪";
    case 95:
      return "雷暴";
    case 96:
    case 99:
      return "雷暴伴冰雹";
    default:
      return Number.isFinite(code) ? `未知天气（代码 ${code}）` : "未知天气";
  }
}

/** 把 Nominatim 地点结果列表格式化成给模型看的中文文本（纯函数）。 */
export function formatPlaceResults(
  list: Array<{
    display_name?: string;
    name?: string;
    type?: string;
    class?: string;
    lat?: string | number;
    lon?: string | number;
  }>
): string {
  if (!Array.isArray(list) || !list.length) {
    return "没有找到匹配的地点，请换个更具体的名称或加上城市再试。";
  }
  return list
    .map((item, index) => {
      const display = toText(item?.display_name);
      const name =
        toText(item?.name) || (display ? display.split(",")[0].trim() : "") || "未知地点";
      const address = display || name;
      const categoryParts = [toText(item?.class), toText(item?.type)].filter(
        (part, i, arr) => part && arr.indexOf(part) === i
      );
      const lat = toText(item?.lat);
      const lon = toText(item?.lon);
      const lines: string[] = [
        `${index + 1}. ${name}${categoryParts.length ? `（分类：${categoryParts.join(" / ")}）` : ""}`,
      ];
      if (display) lines.push(`完整地址：${address}`);
      if (lat || lon) {
        lines.push(
          `经纬度：${lat && lon ? `纬度 ${lat}，经度 ${lon}` : lat ? `纬度 ${lat}` : `经度 ${lon}`}`
        );
      }
      lines.push(
        `谷歌地图打开：https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}`
      );
      return lines.join("\n");
    })
    .join("\n\n");
}

function modeLabelZh(mode: string): string {
  switch (String(mode || "").trim().toLowerCase()) {
    case "driving":
    case "car":
      return "驾车";
    case "walking":
    case "foot":
      return "步行";
    case "cycling":
    case "bike":
    case "bicycle":
      return "骑行";
    default:
      return String(mode || "").trim() || "路线";
  }
}

function formatDurationZh(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "时长未知";
  if (totalSeconds < 60) {
    const seconds = Math.round(totalSeconds);
    return seconds > 0 ? `${seconds} 秒` : "不足 1 分钟";
  }
  const totalMinutes = Math.round(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} 分钟`;
  const hours = Math.floor(totalMinutes / 60);
  const restMinutes = totalMinutes % 60;
  return restMinutes ? `${hours} 小时 ${restMinutes} 分钟` : `${hours} 小时`;
}

function formatDistanceZh(meters: number): string {
  const km = meters / 1000;
  if (km >= 1) return `${km.toFixed(1)} 公里`;
  if (km > 0) return `${km.toFixed(2)} 公里`;
  return "0 公里";
}

function extractRoute(
  data: unknown
): { distanceMeters: number; durationSeconds: number } | null {
  const root = asRecord(data);
  const routes = Array.isArray(root.routes) ? root.routes : [];
  if (!routes.length) return null;
  const first = asRecord(routes[0]);
  const distanceMeters = numValue(first.distance);
  const durationSeconds = numValue(first.duration);
  if (
    !Number.isFinite(distanceMeters) ||
    !Number.isFinite(durationSeconds) ||
    distanceMeters < 0 ||
    durationSeconds < 0
  ) {
    return null;
  }
  return { distanceMeters, durationSeconds };
}

/** 把 OSRM 路线结果格式化成中文文本（纯函数）；解析不出路线时如实说明。 */
export function formatRouteResult(
  data: unknown,
  fromLabel: string,
  toLabel: string,
  mode: string
): string {
  const label = modeLabelZh(mode);
  const from = String(fromLabel || "").trim() || "起点";
  const to = String(toLabel || "").trim() || "终点";
  const route = extractRoute(data);
  if (!route) {
    return `未能规划从「${from}」到「${to}」的${label}路线，可能是地点无法定位或该出行方式没有可达路线，请换用更准确的地点名称再试。`;
  }
  return `已规划从「${from}」到「${to}」的${label}路线：约 ${formatDistanceZh(
    route.distanceMeters
  )}，约 ${formatDurationZh(route.durationSeconds)}。`;
}

type NominatimPlace = {
  display_name?: string;
  name?: string;
  type?: string;
  class?: string;
  lat?: string | number;
  lon?: string | number;
};

async function nominatimSearch(
  query: string,
  signal?: AbortSignal,
  limit = 5
): Promise<NominatimPlace[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=${limit}&q=${encodeURIComponent(
    query
  )}`;
  const data = await fetchJson(url, signal, { "Accept-Language": "zh-CN" });
  if (!Array.isArray(data)) throw new Error("地点查询返回了无法识别的结果");
  return data.map((item) => {
    const rec = asRecord(item);
    const place: NominatimPlace = {};
    if (typeof rec.display_name === "string") place.display_name = rec.display_name;
    if (typeof rec.name === "string") place.name = rec.name;
    if (typeof rec.type === "string") place.type = rec.type;
    if (typeof rec.class === "string") place.class = rec.class;
    if (typeof rec.lat === "string" || typeof rec.lat === "number") place.lat = rec.lat;
    if (typeof rec.lon === "string" || typeof rec.lon === "number") place.lon = rec.lon;
    return place;
  });
}

function placeShortLabel(place: NominatimPlace): string {
  const name = toText(place.name);
  if (name) return name;
  const display = toText(place.display_name);
  return display ? display.split(",")[0].trim() : "";
}

async function geocodeFirst(
  query: string,
  signal?: AbortSignal
): Promise<{ lat: number; lon: number; label: string }> {
  const places = await nominatimSearch(query, signal, 1);
  const first = places[0];
  if (!first) {
    throw new Error(
      `找不到地点「${truncateZh(query, 40)}」，请换用更准确的名称并加上城市再试`
    );
  }
  const lat = numValue(first.lat);
  const lon = numValue(first.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error(`地点「${truncateZh(query, 40)}」的坐标无法识别，请换个更具体的名称再试`);
  }
  return { lat, lon, label: placeShortLabel(first) || query };
}

async function handlePlaceSearch(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<ToolExecutionResult> {
  const label = labelForTool("place_search");
  const query = reqString(args.query);
  if (!query) {
    return failResult("缺少参数 query：请提供要查询的地点名称。", label, "查地点失败：缺少地点名称");
  }
  const places = await nominatimSearch(query, ctx.signal, 5);
  if (!places.length) {
    return failResult(
      `没有找到与「${query}」匹配的真实地点，请换个名称或加上城市再试，例如“天坛 北京”。`,
      label,
      `未找到地点：${truncateZh(query, 30)}`
    );
  }
  return okResult(
    formatPlaceResults(places),
    `已找到 ${places.length} 个与「${truncateZh(query, 24)}」匹配的地点`,
    label
  );
}

type RouteMode = "driving" | "walking" | "cycling";

function normalizeRouteMode(value: unknown): RouteMode | null {
  const mode = reqString(value).toLowerCase();
  if (!mode || mode === "driving" || mode === "car" || mode === "驾车") return "driving";
  if (mode === "walking" || mode === "foot" || mode === "步行") return "walking";
  if (
    mode === "cycling" ||
    mode === "bike" ||
    mode === "bicycle" ||
    mode === "骑行"
  ) {
    return "cycling";
  }
  return null;
}

async function handleRoutePlan(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<ToolExecutionResult> {
  const label = labelForTool("route_plan");
  const from = reqString(args.from);
  const to = reqString(args.to);
  if (!from || !to) {
    return failResult(
      "缺少参数：请同时提供起点 from 和终点 to。",
      label,
      "路线规划失败：缺少起点或终点"
    );
  }
  const modeText = reqString(args.mode);
  const mode = normalizeRouteMode(args.mode);
  if (!mode) {
    return failResult(
      `不支持的出行方式「${modeText}」，请使用 driving（驾车）、walking（步行）或 cycling（骑行）。`,
      label,
      `路线规划失败：不支持的出行方式「${truncateZh(modeText, 20)}」`
    );
  }
  const fromPoint = await geocodeFirst(from, ctx.signal);
  const toPoint = await geocodeFirst(to, ctx.signal);
  const coords = `${fromPoint.lon},${fromPoint.lat};${toPoint.lon},${toPoint.lat}`;
  const base =
    mode === "driving"
      ? "https://router.project-osrm.org/route/v1/driving/"
      : mode === "walking"
        ? "https://routing.openstreetmap.de/routed-foot/route/v1/driving/"
        : "https://routing.openstreetmap.de/routed-bike/route/v1/driving/";
  const data = await fetchJson(`${base}${coords}?overview=false`, ctx.signal);
  const route = extractRoute(data);
  if (!route) {
    return failResult(
      formatRouteResult(data, fromPoint.label, toPoint.label, mode),
      label,
      `未能规划${modeLabelZh(mode)}路线`
    );
  }
  return okResult(
    formatRouteResult(data, fromPoint.label, toPoint.label, mode),
    `已规划${modeLabelZh(mode)}路线：约 ${formatDistanceZh(
      route.distanceMeters
    )}，约 ${formatDurationZh(route.durationSeconds)}`,
    label
  );
}

function formatNumberZh(value: unknown, unit = ""): string {
  const n = numValue(value);
  if (!Number.isFinite(n)) return "暂无数据";
  const text = Number.isInteger(n) ? String(n) : n.toFixed(1);
  return `${text}${unit}`;
}

async function handleWeatherNow(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<ToolExecutionResult> {
  const label = labelForTool("weather_now");
  const place = reqString(args.place);
  if (!place) {
    return failResult("缺少参数 place：请提供要查询天气的地点名称。", label, "查天气失败：缺少地点名称");
  }
  const point = await geocodeFirst(place, ctx.signal);
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${point.lat}&longitude=${point.lon}` +
    `&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability&timezone=auto`;
  const data = await fetchJson(url, ctx.signal);
  const root = asRecord(data);
  const current = asRecord(root.current);
  const temp = numValue(current.temperature_2m);
  if (!Number.isFinite(temp)) {
    throw new Error("天气查询返回了无法识别的结果，请稍后重试");
  }
  const code = numValue(current.weather_code);
  const weatherText = Number.isFinite(code) ? weatherCodeZh(code) : "未知天气";
  const lines: string[] = [
    `「${point.label}」当前天气：${weatherText}，气温 ${formatNumberZh(
      current.temperature_2m,
      "°C"
    )}，体感 ${formatNumberZh(current.apparent_temperature, "°C")}，风速 ${formatNumberZh(
      current.wind_speed_10m,
      " km/h"
    )}。`,
  ];

  const daily = asRecord(root.daily);
  const dailyAt = (key: string, index: number): unknown => {
    const arr = daily[key];
    return Array.isArray(arr) ? arr[index] : undefined;
  };
  const tomorrowCode = numValue(dailyAt("weather_code", 1));
  const tomorrowMax = numValue(dailyAt("temperature_2m_max", 1));
  const tomorrowMin = numValue(dailyAt("temperature_2m_min", 1));
  if (Number.isFinite(tomorrowCode) && Number.isFinite(tomorrowMax) && Number.isFinite(tomorrowMin)) {
    const tomorrowDate = reqString(dailyAt("time", 1));
    const precip = numValue(dailyAt("precipitation_probability", 1));
    const precipText = Number.isFinite(precip) ? `，降雨概率 ${Math.round(precip)}%` : "";
    lines.push(
      `明日概览${tomorrowDate ? `（${tomorrowDate}）` : ""}：${weatherCodeZh(
        tomorrowCode
      )}，最低 ${formatNumberZh(tomorrowMin, "°C")}，最高 ${formatNumberZh(
        tomorrowMax,
        "°C"
      )}${precipText}。`
    );
  } else {
    lines.push("明日概览暂无数据。");
  }

  return okResult(
    lines.join("\n"),
    `「${truncateZh(point.label, 20)}」当前天气：${weatherText}，气温 ${formatNumberZh(
      temp,
      "°C"
    )}`,
    label
  );
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatUtcOffsetZh(date: Date): string {
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const minutes = abs % 60;
  return minutes ? `UTC${sign}${hours}:${pad2(minutes)}` : `UTC${sign}${hours}`;
}

function handleCurrentDatetime(): ToolExecutionResult {
  const label = labelForTool("current_datetime");
  const now = new Date();
  const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  const weekday = weekdays[now.getDay()] || "";
  const dateText = `${now.getFullYear()}年${pad2(now.getMonth() + 1)}月${pad2(
    now.getDate()
  )}日 ${weekday}`;
  const timeText = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
  const text = [
    `当前本地时间：${dateText} ${timeText}（${formatUtcOffsetZh(now)}）。`,
    `UTC 时间：${now.toISOString()}。`,
    "请以以上时间为准，不要凭训练数据猜测当前年份或日期。",
  ].join("\n");
  return okResult(text, `当前时间：${dateText} ${timeText}`, label);
}

function handleDiceRoll(args: Record<string, unknown>): ToolExecutionResult {
  const label = labelForTool("dice_roll");
  const sides = clampInt(args.sides, 2, 1000, 100);
  const count = clampInt(args.count, 1, 20, 1);
  const bonus = clampInt(args.bonus, -1000, 1000, 0);
  const rolls: number[] = [];
  for (let i = 0; i < count; i += 1) {
    rolls.push(1 + Math.floor(Math.random() * sides));
  }
  const sum = rolls.reduce((acc, value) => acc + value, 0);
  const total = sum + bonus;
  const bonusText = bonus ? `，加值 ${bonus > 0 ? `+${bonus}` : bonus}` : "";
  const text = `掷 ${count} 颗 ${sides} 面骰子：点数 [${rolls.join("、")}]，点数之和 ${sum}${bonusText}，总和 ${total}。`;
  const summary = `掷骰结果：总和 ${total}（${count} 颗 ${sides} 面骰子${bonusText}）`;
  return okResult(text, summary, label);
}

function tokenizeQuery(query: string): string[] {
  const parts = query
    .toLowerCase()
    .split(/[\s,，、;；:：.。!！?？'"“”‘’()（）[\]【】{}<>《》/\\|]+/);
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const part of parts) {
    const token = part.trim();
    if (token && !seen.has(token)) {
      seen.add(token);
      tokens.push(token);
    }
  }
  if (!tokens.length) {
    const whole = query.trim().toLowerCase();
    if (whole) tokens.push(whole);
  }
  return tokens;
}

function countOccurrences(haystackLower: string, needleLower: string): number {
  if (!needleLower) return 0;
  let count = 0;
  let index = 0;
  for (;;) {
    const found = haystackLower.indexOf(needleLower, index);
    if (found < 0) return count;
    count += 1;
    index = found + Math.max(1, needleLower.length);
  }
}

function makeSnippet(content: string, needles: string[]): string {
  const normalized = String(content || "").replace(/\s+/g, " ").trim();
  if (!normalized) return "";
  const lower = normalized.toLowerCase();
  for (const rawNeedle of needles) {
    const needle = String(rawNeedle || "").trim().toLowerCase();
    if (!needle) continue;
    const idx = lower.indexOf(needle);
    if (idx >= 0) {
      const start = Math.max(0, idx - 50);
      const end = Math.min(normalized.length, idx + 150);
      const slice = normalized.slice(start, end);
      return `${start > 0 ? "…" : ""}${slice}${end < normalized.length ? "…" : ""}`;
    }
  }
  return `${normalized.slice(0, 200)}${normalized.length > 200 ? "…" : ""}`;
}

function handleLoreSearch(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext
): ToolExecutionResult {
  const label = labelForTool("lore_search");
  const query = reqString(args.query);
  if (!query) {
    return failResult("缺少参数 query：请提供要检索的关键词。", label, "查设定失败：缺少关键词");
  }
  const entries = Array.isArray(ctx.loreEntries) ? ctx.loreEntries : [];
  const anchors = Array.isArray(ctx.memoryAnchors) ? ctx.memoryAnchors : [];
  const q = query.toLowerCase();
  const tokens = tokenizeQuery(query);

  const candidates: Array<{ score: number; order: number; text: string }> = [];

  entries.forEach((entry, entryIndex) => {
    const title = typeof entry?.title === "string" ? entry.title : "";
    const keys = Array.isArray(entry?.keys)
      ? entry.keys.filter((key) => typeof key === "string")
      : [];
    const content = typeof entry?.content === "string" ? entry.content : "";
    const titleLower = title.toLowerCase();
    const contentLower = content.toLowerCase();
    let score = 0;
    const matchedKeys: string[] = [];

    if (q && titleLower.includes(q)) score += 20;
    for (const token of tokens) {
      if (token !== q && titleLower.includes(token)) score += 8;
    }

    for (const rawKey of keys) {
      const key = rawKey.trim();
      const keyLower = key.toLowerCase();
      if (!keyLower) continue;
      let keyScore = 0;
      if (q && keyLower === q) keyScore = 20;
      else if (q && q.includes(keyLower)) keyScore = 12;
      else if (tokens.some((token) => token.includes(keyLower) || keyLower.includes(token))) {
        keyScore = 6;
      }
      if (keyScore > 0) {
        score += keyScore;
        matchedKeys.push(key);
      }
    }

    let contentScore = 0;
    if (q) contentScore += Math.min(15, countOccurrences(contentLower, q) * 5);
    for (const token of tokens) {
      if (token !== q) contentScore += Math.min(6, countOccurrences(contentLower, token) * 2);
    }
    score += Math.min(20, contentScore);

    if (score <= 0) return;
    const snippet = makeSnippet(content, [query, ...matchedKeys, ...tokens]);
    candidates.push({
      score,
      order: entryIndex,
      text: `【设定】${title.trim() || "未命名设定"}${snippet ? `\n片段：${snippet}` : ""}`,
    });
  });

  anchors.forEach((anchor, anchorIndex) => {
    const fact = typeof anchor?.fact === "string" ? anchor.fact : "";
    if (!fact.trim()) return;
    const category = typeof anchor?.category === "string" ? anchor.category.trim() : "";
    const factLower = fact.toLowerCase();
    let score = 0;
    if (q && factLower.includes(q)) score += 15;
    for (const token of tokens) {
      if (token === q) continue;
      const hits = countOccurrences(factLower, token);
      if (hits > 0) score += Math.min(6, hits * 3);
    }
    if (category && tokens.some((token) => category.toLowerCase().includes(token))) {
      score += 3;
    }
    if (score <= 0) return;
    const snippet = makeSnippet(fact, [query, ...tokens]);
    const header = `【记忆锚点】分类：${category || "未分类"}${anchor?.resolved ? "（已解决）" : ""}`;
    candidates.push({
      score,
      order: entries.length + anchorIndex,
      text: `${header}${snippet ? `\n片段：${snippet}` : ""}`,
    });
  });

  if (!candidates.length) {
    if (!entries.length && !anchors.length) {
      return okResult(
        `本地暂无可检索的设定或记忆，无法找到与「${query}」匹配的内容。`,
        "本地暂无可检索的设定与记忆",
        label
      );
    }
    return okResult(
      `没有找到与「${query}」匹配的设定或记忆锚点，可以换个关键词再试，或直接询问用户确认。`,
      `未检索到与「${truncateZh(query, 24)}」相关的设定`,
      label
    );
  }

  candidates.sort((a, b) => b.score - a.score || a.order - b.order);
  const top = candidates.slice(0, 6);
  const text = [
    `在本地设定与记忆中找到 ${top.length} 条与「${query}」相关的记录（最多显示 6 条）：`,
    ...top.map((candidate, index) => `${index + 1}. ${candidate.text}`),
  ].join("\n\n");
  return okResult(text, `检索到 ${top.length} 条相关设定与记忆`, label);
}

function stripHtmlTags(text: string): string {
  return String(text || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function collectRelatedTopics(
  value: unknown,
  out: Array<{ text: string; url: string }>
): void {
  if (!Array.isArray(value)) return;
  for (const item of value) {
    const rec = asRecord(item);
    if (Array.isArray(rec.Topics)) {
      collectRelatedTopics(rec.Topics, out);
      continue;
    }
    const text = stripHtmlTags(reqString(rec.Text));
    const url = reqString(rec.FirstURL);
    if (text) out.push({ text, url });
  }
}

async function handleWebSearch(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<ToolExecutionResult> {
  const label = labelForTool("web_search");
  const query = reqString(args.query);
  if (!query) {
    return failResult("缺少参数 query：请提供要搜索的关键词。", label, "联网搜索失败：缺少关键词");
  }
  const maxResults = clampInt(args.max_results ?? args.maxResults, 1, 10, 5);
  const url = `https://api.duckduckgo.com/?format=json&no_html=1&skip_disambig=1&q=${encodeURIComponent(
    query
  )}`;
  const data = await fetchJson(url, ctx.signal);
  const root = asRecord(data);

  const items: Array<{ text: string; url: string }> = [];
  const seen = new Set<string>();
  const pushItem = (text: string, itemUrl: string) => {
    const cleanText = stripHtmlTags(text);
    if (!cleanText) return;
    const dedupeKey = `${cleanText}|${itemUrl}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    items.push({ text: cleanText, url: itemUrl });
  };

  const abstractText = reqString(root.AbstractText);
  if (abstractText) pushItem(abstractText, reqString(root.AbstractURL));

  const related: Array<{ text: string; url: string }> = [];
  collectRelatedTopics(root.RelatedTopics, related);
  for (const topic of related) pushItem(topic.text, topic.url);

  const top = items.slice(0, maxResults);
  if (!top.length) {
    return failResult(
      `兜底联网搜索没有找到与「${query}」相关的结果，请换个关键词再试，例如加上年份、城市名或更具体的专有名词。`,
      label,
      `联网搜索无结果：${truncateZh(query, 30)}`
    );
  }

  const lines: string[] = [
    "兜底联网搜索结果（这是兜底搜索，不是官方联网搜索通道，回答时请核实并注明来源）：",
  ];
  top.forEach((item, index) => {
    lines.push(`${index + 1}. ${truncateZh(item.text, 500)}`);
    if (item.url) lines.push(`来源：${item.url}`);
  });
  return okResult(lines.join("\n"), `联网搜索找到 ${top.length} 条结果`, label);
}

/**
 * 执行一次工具调用。永不抛错：参数错误、未知工具、网络失败等
 * 一律返回 ok:false 与中文说明。
 */
export async function executeToolCall(
  call: ToolCallLike,
  ctx: ToolExecutionContext
): Promise<ToolExecutionResult> {
  const name = typeof call?.name === "string" ? call.name.trim() : "";
  const label = labelForTool(name);
  try {
    if (!name) {
      return failResult("缺少工具名称，无法执行工具调用。", label, "工具调用失败：缺少工具名称");
    }

    let args: Record<string, unknown> = {};
    const rawArgs = typeof call?.arguments === "string" ? call.arguments : "";
    if (rawArgs.trim()) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawArgs);
      } catch {
        return failResult(
          "参数不是合法JSON：无法解析工具参数，请重新按工具定义填写参数。",
          label,
          "工具参数不是合法 JSON"
        );
      }
      if (parsed === null) {
        args = {};
      } else if (typeof parsed === "object" && !Array.isArray(parsed)) {
        args = parsed as Record<string, unknown>;
      } else {
        return failResult(
          "参数不是合法JSON：工具参数应为一个 JSON 对象。",
          label,
          "工具参数不是合法 JSON"
        );
      }
    }

    const safeCtx: ToolExecutionContext = ctx ?? {};
    switch (name) {
      case "place_search":
        return await handlePlaceSearch(args, safeCtx);
      case "route_plan":
        return await handleRoutePlan(args, safeCtx);
      case "weather_now":
        return await handleWeatherNow(args, safeCtx);
      case "current_datetime":
        return handleCurrentDatetime();
      case "dice_roll":
        return handleDiceRoll(args);
      case "lore_search":
        return handleLoreSearch(args, safeCtx);
      case "web_search":
        return await handleWebSearch(args, safeCtx);
      default:
        return failResult(
          `未知工具「${name}」，请改用上面提供的工具重新调用。`,
          label,
          `未知工具：${truncateZh(name, 30)}`
        );
    }
  } catch (error) {
    const message = describeError(error);
    return failResult(`${label}失败：${message}`, label, `${label}失败：${truncateZh(message, 50)}`);
  }
}
