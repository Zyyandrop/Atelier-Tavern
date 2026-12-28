import type { ApiPreset, CharacterCard, SmallModelHelperConfig } from "../types/models";
import { resolveCheapTranslationPreset } from "./card-polisher";
import { streamChatCompletion } from "./llm-client";
import { fetchImageBlobByUrl, requestImageGenerationJson, requestOpenRouterImage } from "./platform-http";
import { presetNeedsApiKey } from "./provider-catalog";

export type PictureKind = "icon" | "background";
export type ImageApiFormat = "openrouter" | "venice" | "openai_compatible";

export interface ImageModel {
  id: string;
  name: string;
  /** Can start from a picture */
  redraws: boolean;
  /** Can't start without one */
  onlyRedraws: boolean;
  shapes: boolean;
  /** Exact supported aspect ratios reported by upstream (if known) */
  aspectRatios?: string[];
  /** Exact supported resolutions reported by upstream (e.g. 1K, 2K, 4K) */
  resolutions?: string[];
  /** Exact supported quality levels reported by upstream (e.g. low, medium, high, auto) */
  qualities?: string[];
  /** Exact supported output formats (e.g. png, jpeg, webp) */
  outputFormats?: string[];
  /** Exact supported background modes (e.g. auto, transparent, opaque) */
  backgrounds?: string[];
  /** Max batch count (`n`) supported by upstream */
  maxBatch?: number;
  /** True when the upstream model explicitly accepts a numeric `seed` parameter */
  supportsSeed?: boolean;
  /** Short Chinese family/capability label for UI display */
  note?: string;
  /** True when the model generally follows English prompts noticeably better than Chinese */
  prefersEnglish?: boolean;
  /** Sort priority for featuring mainstream families first */
  priority?: number;
}

/** Chat-only providers that do NOT expose OpenAI `/images/generations` and would always return HTTP 404. */
const NON_IMAGE_PROVIDER_IDS = new Set([
  "deepseek",
  "anthropic_official",
  "google_gemini",
  "xai_grok",
  "zhipu_coding",
  "aliyun_coding",
  "volc_coding",
  "siliconflow",
  "kimi",
  "minimax",
  "ollama_local",
]);

const NON_IMAGE_HOST_RE = /(?:^|\.)(?:deepseek\.com|dashscope\.aliyuncs\.com|bigmodel\.cn|volces\.com|moonshot\.cn|minimaxi\.com|minimax\.chat|siliconflow\.cn|anthropic\.com|googleapis\.com|x\.ai)$/i;

/** Detects which image API payload format matches an API connection. */
export function detectImageApiFormat(preset: Pick<ApiPreset, "providerId" | "protocol" | "baseUrl">): ImageApiFormat | null {
  const host = hostOf(preset.baseUrl);
  if (preset.providerId === "openrouter" || /(^|\.)openrouter\.ai$/.test(host)) return "openrouter";
  if (preset.providerId === "venice" || /(^|\.)venice\.ai$/.test(host)) return "venice";
  if (preset.providerId && NON_IMAGE_PROVIDER_IDS.has(preset.providerId)) return null;
  if (host && NON_IMAGE_HOST_RE.test(host)) return null;
  if (preset.protocol === "openai" && host) return "openai_compatible";
  return null;
}

/** All configured connections that can paint (active first, then OpenRouter, Venice.ai, OpenAI-compatible). */
export function paintingPresets(presets: ApiPreset[], active: ApiPreset | null): ApiPreset[] {
  const can = (p: ApiPreset | null): p is ApiPreset =>
    Boolean(p?.apiKey?.trim()) && detectImageApiFormat(p!) !== null;
  const order = (p: ApiPreset) => {
    const f = detectImageApiFormat(p);
    return f === "openrouter" ? 0 : f === "venice" ? 1 : 2;
  };
  const list = presets.filter(can).sort((a, b) => order(a) - order(b));
  if (can(active)) {
    return [active, ...list.filter((p) => p.id !== active.id)];
  }
  return list;
}

/** The connection that can paint. The one in use comes first (OpenRouter, Venice.ai, or OpenAI-compatible). */
export function paintingPreset(presets: ApiPreset[], active: ApiPreset | null): ApiPreset | null {
  return paintingPresets(presets, active)[0] ?? null;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json => (value && typeof value === "object" ? (value as Json) : {});

/** Recognizes mainstream image model families for friendly Chinese labels, sorting, and prompt-translator hints. */
export function describeImageModel(id: string): { note: string; prefersEnglish: boolean; priority: number } | null {
  const low = id.toLowerCase();
  if (/gpt-image-2\.6-sunburst/.test(low)) return { note: "GPT Image 2.6 Sunburst · 细节与构图顶配", prefersEnglish: true, priority: 1 };
  if (/gpt-image-2\.6-flare/.test(low)) return { note: "GPT Image 2.6 Flare · 鲜艳高质感", prefersEnglish: true, priority: 2 };
  if (/gpt-image/.test(low)) return { note: "OpenAI GPT Image · 精准遵循描述", prefersEnglish: true, priority: 3 };
  if (/grok-imagine-image|x-ai\/.*image/.test(low)) return { note: "xAI Grok Imagine · 风格鲜明、自由度高", prefersEnglish: true, priority: 4 };
  if (/gemini-nano-banana-3/.test(low)) return { note: "Google Nano Banana 3 · 改图与理解极稳", prefersEnglish: true, priority: 5 };
  if (/gemini-nano-banana|nano-banana/.test(low)) return { note: "Google Nano Banana · 语义理解强", prefersEnglish: true, priority: 6 };
  if (/muse-image-2/.test(low)) return { note: "Meta Muse Image 2 · 光影自然细腻", prefersEnglish: true, priority: 7 };
  if (/muse-image/.test(low)) return { note: "Meta Muse Image · 角色一致性好", prefersEnglish: true, priority: 8 };
  if (/seedream-5-5/.test(low)) return { note: "Seedream 5.5 · 中文直出优秀、插画审美在线", prefersEnglish: false, priority: 9 };
  if (/seedream-5-0-pro/.test(low)) return { note: "Seedream 5.0 Pro · 细腻插画主力", prefersEnglish: false, priority: 10 };
  if (/seedream/.test(low)) return { note: "ByteDance Seedream · 中文友好", prefersEnglish: false, priority: 11 };
  if (/flux-3-1-image|flux\.2-max|flux-dev/.test(low)) return { note: "FLUX 旗舰 · 写实与绘画质感强", prefersEnglish: true, priority: 12 };
  if (/qwen-image/.test(low)) return { note: "Qwen Image · 中文直出友好", prefersEnglish: false, priority: 13 };
  if (/minimax.*image/.test(low)) return { note: "MiniMax Image · 人像氛围好", prefersEnglish: false, priority: 14 };
  return null;
}

const readEnumValues = (paramObj: unknown): string[] | undefined => {
  const values = asObject(paramObj).values;
  return Array.isArray(values) && values.length ? values.map(String) : undefined;
};

/** Reads GET /images/models. Which abilities a model names differs, so what is not told counts as possible. */
export function readImageModels(reply: unknown): ImageModel[] {
  const rows = asObject(reply).data;
  if (!Array.isArray(rows)) return [];
  const list = rows.map(asObject).flatMap((row): ImageModel[] => {
    if (typeof row.id !== "string") return [];
    const outputs = asObject(row.architecture).output_modalities;
    if (Array.isArray(outputs) && !outputs.includes("image")) return [];
    const known = row.supported_parameters;
    const isArray = Array.isArray(known);
    const paramMap = isArray ? {} : asObject(known);
    const names = isArray ? known.map(String) : Object.keys(paramMap);
    const references = asObject(paramMap.input_references);
    const has = (name: string) => names.length === 0 || names.includes(name);
    const meta = describeImageModel(row.id);
    return [{
      id: row.id,
      name: typeof row.name === "string" ? row.name : row.id,
      redraws: has("input_references"),
      onlyRedraws: Number(references.min) > 0,
      shapes: has("aspect_ratio"),
      aspectRatios: readEnumValues(paramMap.aspect_ratio),
      resolutions: readEnumValues(paramMap.resolution),
      qualities: readEnumValues(paramMap.quality),
      outputFormats: readEnumValues(paramMap.output_format),
      backgrounds: readEnumValues(paramMap.background),
      maxBatch: Math.max(1, Math.min(4, Number(asObject(paramMap.n).max) || (has("n") ? 4 : 1))),
      supportsSeed: names.includes("seed"),
      note: meta?.note,
      prefersEnglish: meta?.prefersEnglish ?? true,
      priority: meta?.priority ?? 99,
    }];
  });
  return list.sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));
}

const hasChineseText = (text: string): boolean => /[\u4e00-\u9fff]/.test(text);

/** Picks a small/cheap connection for translating Chinese image prompts into English. */
export function resolveImagePromptTranslatorPreset(
  presets: ApiPreset[],
  active: ApiPreset | null,
  imagePreset: ApiPreset | null,
  smallModelConfig?: SmallModelHelperConfig | null
): ApiPreset | null {
  const usable = (p: ApiPreset | null): p is ApiPreset =>
    Boolean(p) && (!presetNeedsApiKey(p) || Boolean(p!.apiKey.trim()));
  const openRouter = presets.find((p) => usable(p) && (p.providerId === "openrouter" || /openrouter\.ai/i.test(p.baseUrl || "")));
  const base =
    (usable(imagePreset) && (imagePreset.providerId === "openrouter" || /openrouter\.ai/i.test(imagePreset.baseUrl || "")) ? imagePreset : null) ??
    openRouter ??
    (usable(active) ? active : null) ??
    presets.find(usable) ??
    null;
  if (!base) return null;
  return resolveCheapTranslationPreset(base, smallModelConfig);
}

/** Translates a Chinese image description into a crisp English prompt tailored for image generation models. */
export async function translateImagePromptToEnglish(params: {
  translatorPreset: ApiPreset;
  description: string;
  kind: PictureKind;
  signal?: AbortSignal;
}): Promise<{ prompt: string; model: string }> {
  const { translatorPreset, description, kind, signal } = params;
  const raw = description.trim();
  if (!raw || !hasChineseText(raw)) return { prompt: raw, model: translatorPreset.model };

  const sysPrompt = `You are an expert prompt translator for modern AI image generators (GPT Image, Grok Imagine, Nano Banana, Meta Muse, FLUX).
Translate the user's Chinese ${kind === "icon" ? "character portrait" : "scene background"} description into a clear, vivid, natural English image-generation prompt.
Rules:
1. Preserve every visual detail (species, fur/scales/ears/tail, clothing, pose, lighting, mood, art style, composition).
2. Output ONLY the English prompt text — no explanations, quotes, markdown, or extra commentary.
3. Keep it concise (under 180 words) and descriptive.`;

  let out = "";
  const runPreset: ApiPreset = {
    ...translatorPreset,
    thinkingEffort: "off",
    enablePromptCaching: false,
    maxTokens: 512,
    temperature: 0.4,
  };
  const res = await streamChatCompletion(
    runPreset,
    [
      { role: "system", content: sysPrompt },
      { role: "user", content: raw },
    ],
    {
      onDelta: (d) => {
        out += d;
      },
      onThinkingDelta: () => {},
    },
    signal
  );
  const translated = (res.content || out).trim().replace(/^["'`]+|["'`]+$/g, "");
  return { prompt: translated || raw, model: runPreset.model };
}

function pickSupportedAspectRatio(shape: string, supported?: string[]): string {
  if (!supported?.length || supported.includes(shape)) return shape;
  if (shape === "3:4") return supported.find((r) => r === "2:3" || r === "4:5" || r === "1:1") ?? supported[0];
  if (shape === "16:9") return supported.find((r) => r === "3:2" || r === "4:3" || r === "1:1") ?? supported[0];
  if (shape === "9:16") return supported.find((r) => r === "2:3" || r === "3:4" || r === "1:1") ?? supported[0];
  return supported[0];
}

/** Added to every order and told in the window: these pictures hang in the open, in lists and behind the text. */
export const HOUSE_RULES = "No text, letters, logos or watermarks.";

/** A first description from the card, for the player to change. */
export function describePicture(card: CharacterCard, kind: PictureKind, chinese: boolean): string {
  // What a protected card says stays hidden from the player.
  const told = card.protection ? "" : undefined;
  const line = (text: string | undefined, max: number) => (text ?? "").replace(/<[^>]*>|\{\{[^}]*\}\}|[*#`]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
  const who = [line(card.name, 40), line(card.species, 30)].filter(Boolean).join(chinese ? "，" : ", ");
  if (kind === "icon") {
    return chinese
      ? `角色肖像：${who}。${line(card.tagline, 80)}\n${line(told ?? card.description, 260)}\n半身，看向画面外，光线柔和，手绘插画。`
      : `Character portrait: ${who}. ${line(card.tagline, 80)}\n${line(told ?? card.description, 260)}\nHalf-length, looking out of the picture, soft light, painted illustration.`;
  }
  const place = line(told ?? card.scenario, 260) || line(card.firstMes, 260) || line(card.tagline, 120);
  return chinese
    ? `故事发生的地方，没有人物：${place}\n远景，层次安静，对比不要太强，手绘插画。`
    : `The place of the story, without people: ${place}\nWide view, calm layers, low contrast, painted illustration.`;
}

export interface Painting {
  picture: Blob;
  costUsd?: number;
}

function shapeToOpenAiSize(shape: string): string {
  if (shape === "16:9") return "1280x720";
  if (shape === "9:16") return "720x1280";
  if (shape === "3:4") return "768x1024";
  if (shape === "4:3") return "1024x768";
  return "1024x1024";
}

function resolveImagesEndpoint(baseUrl: string, format: ImageApiFormat): string {
  const cleaned = baseUrl
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/i, "");
  if (format === "openrouter") return cleaned.endsWith("/images") ? cleaned : `${cleaned}/images`;
  if (cleaned.endsWith("/images/generations")) return cleaned;
  return `${cleaned}/images/generations`;
}

export interface ImageAdvancedOptions {
  resolution?: string;
  quality?: string;
  outputFormat?: string;
  background?: string;
  /** Batch count (1–4) */
  count?: number;
  seed?: number;
  /** Things to avoid (negative_prompt on Venice, "Avoid: ..." appended elsewhere) */
  negativePrompt?: string;
  /** Venice-only sampling steps */
  steps?: number;
  /** Venice-only CFG scale */
  cfgScale?: number;
}

/** Builds the request body for OpenRouter, Venice.ai, or generic OpenAI-compatible image endpoints. */
export function buildImageRequestBody(
  format: ImageApiFormat,
  params: { model: ImageModel; prompt: string; shape: string; from?: string } & ImageAdvancedOptions
): Record<string, unknown> {
  const safeSeed =
    typeof params.seed === "number" && Number.isFinite(params.seed)
      ? Math.max(0, Math.trunc(params.seed))
      : undefined;
  const maxBatch = Math.max(1, Math.min(4, params.model.maxBatch ?? 4));
  const batchN = Math.max(1, Math.min(maxBatch, Math.trunc(params.count || 1)));
  if (format === "openrouter") {
    const ratio = params.model.shapes ? pickSupportedAspectRatio(params.shape, params.model.aspectRatios) : undefined;
    const resolution = params.resolution && params.model.resolutions?.includes(params.resolution) ? params.resolution : undefined;
    const quality = params.quality && params.model.qualities?.includes(params.quality) ? params.quality : undefined;
    const outputFormat = params.outputFormat && params.model.outputFormats?.includes(params.outputFormat) ? params.outputFormat : undefined;
    const background = params.background && params.model.backgrounds?.includes(params.background) ? params.background : undefined;
    return {
      model: params.model.id,
      prompt: params.prompt,
      n: batchN,
      ...(ratio ? { aspect_ratio: ratio } : {}),
      ...(resolution ? { resolution } : {}),
      ...(quality ? { quality } : {}),
      ...(outputFormat ? { output_format: outputFormat } : {}),
      ...(background ? { background } : {}),
      ...(safeSeed !== undefined && params.model.supportsSeed ? { seed: safeSeed } : {}),
      ...(params.from ? { input_references: [{ type: "image_url", image_url: { url: params.from } }] } : {}),
    };
  }
  const size = shapeToOpenAiSize(params.shape);
  if (format === "venice") {
    const steps = typeof params.steps === "number" && Number.isFinite(params.steps) ? Math.max(1, Math.min(50, Math.round(params.steps))) : undefined;
    const cfgScale = typeof params.cfgScale === "number" && Number.isFinite(params.cfgScale) ? Math.max(1, Math.min(20, params.cfgScale)) : undefined;
    return {
      model: params.model.id,
      prompt: params.prompt,
      n: batchN,
      size,
      response_format: "b64_json",
      hide_watermark: true,
      ...(safeSeed !== undefined ? { seed: safeSeed } : {}),
      ...(params.negativePrompt?.trim() ? { negative_prompt: params.negativePrompt.trim() } : {}),
      ...(steps !== undefined ? { steps } : {}),
      ...(cfgScale !== undefined ? { cfg_scale: cfgScale } : {}),
    };
  }
  return {
    model: params.model.id,
    prompt: params.prompt,
    n: batchN,
    size,
    response_format: "b64_json",
  };
}

/** Parses one or more images from OpenRouter (`data[]`), OpenAI-compatible, or Venice (`images[]`). */
export async function parseImageGenerationResponses(reply: unknown, signal?: AbortSignal): Promise<Painting[]> {
  const root = asObject(reply);
  const cost = Number(asObject(root.usage).cost);
  const totalCost = Number.isFinite(cost) && cost > 0 ? cost : undefined;
  const out: Painting[] = [];

  if (Array.isArray(root.data) && root.data.length > 0) {
    const perCost = totalCost !== undefined ? totalCost / root.data.length : undefined;
    for (const item of root.data) {
      const obj = asObject(item);
      if (typeof obj.b64_json === "string" && obj.b64_json) {
        const type = typeof obj.media_type === "string" ? obj.media_type : "image/png";
        const bytes = Uint8Array.from(atob(obj.b64_json), (c) => c.charCodeAt(0));
        out.push({ picture: new Blob([bytes], { type }), costUsd: perCost });
      } else if (typeof obj.url === "string" && /^https?:\/\//i.test(obj.url)) {
        const picture = await fetchImageBlobByUrl(obj.url, signal);
        out.push({ picture, costUsd: perCost });
      }
    }
  } else if (Array.isArray(root.images) && root.images.length > 0) {
    const perCost = totalCost !== undefined ? totalCost / root.images.length : undefined;
    for (const rawImg of root.images) {
      if (typeof rawImg === "string" && rawImg) {
        const bytes = Uint8Array.from(atob(rawImg), (c) => c.charCodeAt(0));
        out.push({ picture: new Blob([bytes], { type: "image/png" }), costUsd: perCost });
      }
    }
  }

  if (out.length === 0) throw new Error("EMPTY_PICTURE");
  return out;
}

/** Parses base64 image payloads from OpenRouter (`data[0].b64_json`), OpenAI-compatible, or Venice (`images[0]`). */
export function parseImageGenerationResponse(reply: unknown): Painting {
  const root = asObject(reply);
  const cost = Number(asObject(root.usage).cost);
  const costUsd = Number.isFinite(cost) && cost > 0 ? cost : undefined;

  const first = asObject(Array.isArray(root.data) ? root.data[0] : undefined);
  const b64FromData = typeof first.b64_json === "string" && first.b64_json ? first.b64_json : "";
  const b64FromVenice =
    !b64FromData && Array.isArray(root.images) && typeof root.images[0] === "string" && root.images[0]
      ? root.images[0]
      : "";
  const b64 = b64FromData || b64FromVenice;
  if (b64) {
    const type = typeof first.media_type === "string" ? first.media_type : "image/png";
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return { picture: new Blob([bytes], { type }), costUsd };
  }
  throw new Error("EMPTY_PICTURE");
}

export async function paintMany(params: {
  apiKey: string;
  model: ImageModel;
  description: string;
  shape: string;
  from?: string;
  signal?: AbortSignal;
  baseUrl?: string;
  format?: ImageApiFormat;
} & ImageAdvancedOptions): Promise<Painting[]> {
  const { apiKey, model, description, shape, from, signal, baseUrl, format = "openrouter", negativePrompt } = params;
  const neg = negativePrompt?.trim();
  const promptParts = [description.trim()];
  if (neg && format !== "venice") promptParts.push(`Avoid: ${neg}`);
  promptParts.push(HOUSE_RULES);
  const prompt = promptParts.join("\n\n");
  const body = buildImageRequestBody(format, { ...params, model, prompt, shape, from });

  if (format === "openrouter") {
    try {
      const reply = await requestOpenRouterImage(apiKey, body, signal);
      return await parseImageGenerationResponses(reply, signal);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/\b404\b/.test(msg)) {
        throw new Error(`OpenRouter 生图接口返回 404（模型：${model.id}）。可能是该模型已下线或不支持文生图，请尝试换一个生图模型。原始信息：${msg}`);
      }
      throw err;
    }
  }

  const fallbackBase = format === "venice" ? "https://api.venice.ai/api/v1" : "";
  const endpoint = resolveImagesEndpoint(baseUrl || fallbackBase, format);
  if (!endpoint || endpoint === "/images/generations") {
    throw new Error("MISSING_IMAGE_BASE_URL");
  }
  let reply: unknown;
  try {
    reply = await requestImageGenerationJson(endpoint, apiKey, body, signal);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/\b404\b/.test(msg)) {
      throw new Error(`生图地址返回 404（${endpoint}，模型：${model.id}）。该服务可能不支持 OpenAI 生图接口，请切换到 OpenRouter 或 Venice.ai。原始信息：${msg}`);
    }
    throw err;
  }
  return await parseImageGenerationResponses(reply, signal);
}

export async function paint(params: {
  apiKey: string;
  model: ImageModel;
  description: string;
  /** Such as 3:4 */
  shape: string;
  /** The picture to start from, as a data URL */
  from?: string;
  signal?: AbortSignal;
  /** Optional custom API base URL for Venice.ai or OpenAI-compatible image endpoints */
  baseUrl?: string;
  /** Defaults to "openrouter" for full backward compatibility */
  format?: ImageApiFormat;
} & ImageAdvancedOptions): Promise<Painting> {
  const list = await paintMany({ ...params, count: 1 });
  return list[0];
}
