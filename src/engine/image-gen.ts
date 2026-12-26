import type { ApiPreset, CharacterCard } from "../types/models";
import { requestOpenRouterImage } from "./platform-http";

export type PictureKind = "icon" | "background";

export interface ImageModel {
  id: string;
  name: string;
  /** Can start from a picture */
  redraws: boolean;
  /** Can't start without one */
  onlyRedraws: boolean;
  shapes: boolean;
}

/** The connection that can paint. The one in use comes first. */
export function paintingPreset(presets: ApiPreset[], active: ApiPreset | null): ApiPreset | null {
  const can = (p: ApiPreset | null): p is ApiPreset =>
    Boolean(p?.apiKey?.trim()) && (p!.providerId === "openrouter" || /(^|\.)openrouter\.ai$/.test(hostOf(p!.baseUrl)));
  return can(active) ? active : presets.find(can) ?? null;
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

/** Reads GET /images/models. Which abilities a model names differs, so what is not told counts as possible. */
export function readImageModels(reply: unknown): ImageModel[] {
  const rows = asObject(reply).data;
  if (!Array.isArray(rows)) return [];
  return rows.map(asObject).flatMap((row) => {
    if (typeof row.id !== "string") return [];
    const outputs = asObject(row.architecture).output_modalities;
    if (Array.isArray(outputs) && !outputs.includes("image")) return [];
    const known = row.supported_parameters;
    const names = Array.isArray(known) ? known.map(String) : Object.keys(asObject(known));
    const references = Array.isArray(known) ? {} : asObject(asObject(known).input_references);
    const has = (name: string) => names.length === 0 || names.includes(name);
    return [{
      id: row.id,
      name: typeof row.name === "string" ? row.name : row.id,
      redraws: has("input_references"),
      onlyRedraws: Number(references.min) > 0,
      shapes: has("aspect_ratio"),
    }];
  });
}

/** Added to every order and told in the window: these pictures hang in the open, in lists and behind the text. */
export const HOUSE_RULES = "No text, letters, logos or watermarks. No nudity and nothing sexual.";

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

export async function paint({ apiKey, model, description, shape, from, signal }: {
  apiKey: string;
  model: ImageModel;
  description: string;
  /** Such as 3:4 */
  shape: string;
  /** The picture to start from, as a data URL */
  from?: string;
  signal?: AbortSignal;
}): Promise<Painting> {
  const reply = asObject(await requestOpenRouterImage(apiKey, {
    model: model.id,
    prompt: `${description.trim()}\n\n${HOUSE_RULES}`,
    n: 1,
    ...(model.shapes ? { aspect_ratio: shape } : {}),
    ...(from ? { input_references: [{ type: "image_url", image_url: { url: from } }] } : {}),
  }, signal));
  const first = asObject(Array.isArray(reply.data) ? reply.data[0] : undefined);
  const cost = Number(asObject(reply.usage).cost);
  const costUsd = Number.isFinite(cost) && cost > 0 ? cost : undefined;
  if (typeof first.b64_json === "string" && first.b64_json) {
    const type = typeof first.media_type === "string" ? first.media_type : "image/png";
    const bytes = Uint8Array.from(atob(first.b64_json), (c) => c.charCodeAt(0));
    return { picture: new Blob([bytes], { type }), costUsd };
  }
  throw new Error("EMPTY_PICTURE");
}
