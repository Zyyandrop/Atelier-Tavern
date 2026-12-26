import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import type { CardAssetRef, LorebookEntry, RegexScript } from "../types/models";
import { makeId } from "../db/database";
import { isMinorObfuscationRegex, readStRegexScript, REGEX_PLACEMENT } from "./st-regex";

export interface ParsedCharxResult {
  rawCardJson: Record<string, unknown>;
  extractedAssets: Array<{
    ref: Omit<CardAssetRef, "assetId">;
    blob: Blob;
  }>;
  risuRegexScripts: Omit<RegexScript, "cardId">[];
}

function guessMimeFromExt(ext: string): string {
  const e = ext.toLowerCase().replace(/^\./, "");
  switch (e) {
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "svg":
      return "image/svg+xml";
    case "avif":
      return "image/avif";
    case "mp3":
      return "audio/mpeg";
    case "ogg":
      return "audio/ogg";
    case "wav":
      return "audio/wav";
    default:
      return "application/octet-stream";
  }
}

/**
 * Normalizes both `embeded://` (historical RisuRealm spelling) and `embedded://`
 * to the relative archive path inside the `.charx` zip.
 */
export function normalizeEmbeddedUri(uri: string): string | null {
  const trimmed = (uri || "").trim();
  const match = trimmed.match(/^embed{1,2}ed:\/\/(.+)$/i);
  if (!match) return null;
  return match[1].replace(/^\/+/, "");
}

function mapAssetKind(typeStr?: string): CardAssetRef["type"] {
  const t = (typeStr || "").toLowerCase();
  if (t === "icon") return "icon";
  if (t === "background" || t === "bg") return "background";
  if (t === "portrait" || t === "emotion" || t === "sprite") return "portrait";
  if (t.includes("risu")) return "x-risu-asset";
  return "other";
}

export function extractRisuCustomScripts(
  cardData: Record<string, unknown>
): Omit<RegexScript, "cardId">[] {
  const ext = cardData.extensions as Record<string, unknown> | undefined;
  const list = (value: unknown) =>
    Array.isArray(value) ? (value as Array<Record<string, unknown>>) : [];
  const out: Omit<RegexScript, "cardId">[] = [];
  const add = (script: ReturnType<typeof readStRegexScript>, panel?: boolean) => {
    if (isMinorObfuscationRegex(script)) return;
    out.push({ ...script, id: makeId("rx"), order: out.length * 10, extractAsStatePanel: panel });
  };

  list(ext?.regex_scripts).forEach((raw, idx) =>
    add(readStRegexScript(raw, `扩展正则 #${idx + 1}`), raw.extractAsStatePanel === true || undefined)
  );

  // Cards of version 4 carry the same scripts a second time, for Risu.
  const own = ext?.atelier_tavern as Record<string, unknown> | undefined;
  if (own?.regexFormat === "st") return out;

  const risu = ext?.risuai as Record<string, unknown> | undefined;
  list(risu?.customScripts).forEach((raw, idx) => {
    const pattern = String(raw.in || raw.pattern || "").trim();
    if (!pattern) return;
    const type = String(raw.type || "editdisplay").toLowerCase();
    const forPrompt = type === "editinput" || type === "editprocess";
    const flags =
      typeof raw.flag === "string" && raw.flag.trim()
        ? raw.flag.trim()
        : raw.ableFlag
        ? "gs"
        : "g";
    const replacement = String(raw.out ?? raw.replacement ?? "");
    const name = String(raw.comment || raw.name || `Risu 脚本 #${idx + 1}`);
    const looksLikeState =
      /<(div|section|style|table|details)/i.test(replacement) &&
      /(state|status|hud|panel|stat|属性|状态)/i.test(name + pattern + replacement);
    add(
      {
        scriptName: name,
        findRegex: `/${pattern}/${flags}`,
        replaceString: replacement.replaceAll("$&", "{{match}}"),
        trimStrings: [],
        placement:
          type === "editinput"
            ? [REGEX_PLACEMENT.USER_INPUT]
            : type === "editprocess"
            ? [REGEX_PLACEMENT.USER_INPUT, REGEX_PLACEMENT.AI_OUTPUT]
            : [REGEX_PLACEMENT.AI_OUTPUT],
        disabled: raw.enabled === false,
        markdownOnly: !forPrompt,
        promptOnly: forPrompt || type === "editoutput",
        runOnEdit: true,
        substituteRegex: 0,
        minDepth: null,
        maxDepth: null,
      },
      looksLikeState
    );
  });

  return out;
}

export function extractLorebookEntriesFromCardData(
  cardData: Record<string, unknown>,
  cardId: string
): LorebookEntry[] {
  const book = (cardData.character_book || cardData.characterBook) as
    | Record<string, unknown>
    | undefined;
  const rawEntries = Array.isArray(book?.entries)
    ? (book?.entries as Array<Record<string, unknown>>)
    : [];
  const defaultScanDepth = Number(book?.scan_depth) || 4;
  const now = Date.now();

  return rawEntries
    .filter((entry) => String(entry.content || "").trim().length > 0)
    .map((entry, idx) => {
      const keys = Array.isArray(entry.keys)
        ? entry.keys.map((k) => String(k).trim()).filter(Boolean)
        : Array.isArray(entry.key)
        ? entry.key.map((k) => String(k).trim()).filter(Boolean)
        : [];
      const ext = (entry.extensions || {}) as Record<string, unknown>;
      const rawPos = String(entry.position || ext.position || "before_char").toLowerCase();
      let position: LorebookEntry["position"] = "before_char";
      if (rawPos === "after_char" || rawPos === "1") position = "after_char";
      else if (rawPos === "at_depth" || rawPos === "4" || ext.depth !== undefined) {
        if (rawPos === "at_depth" || rawPos === "4") position = "at_depth";
      }

      const constant = Boolean(entry.constant) || keys.length === 0;
      return {
        id: makeId("lb"),
        cardId,
        title: String(entry.name || entry.comment || keys[0] || `条目 #${idx + 1}`),
        content: String(entry.content || ""),
        mode: constant ? "constant" : "keyword",
        keys,
        useRegex: Boolean(entry.use_regex || ext.use_regex),
        caseSensitive: Boolean(entry.case_sensitive || ext.case_sensitive),
        scanDepth: Number(ext.scan_depth ?? entry.scan_depth ?? defaultScanDepth) || 4,
        order: Number(entry.insertion_order ?? entry.priority ?? 100 - idx) || 100,
        position,
        depth: Number(ext.depth ?? entry.depth ?? 2) || 0,
        role:
          ext.role === "user" || ext.role === "assistant"
            ? ext.role
            : "system",
        sticky: Number(ext.sticky ?? entry.sticky ?? 0) || 0,
        cooldown: Number(ext.cooldown ?? entry.cooldown ?? 0) || 0,
        enabled: entry.enabled !== false,
        updatedAt: now,
      };
    });
}

export function parseCharxBytes(bytes: Uint8Array): ParsedCharxResult {
  const files = unzipSync(bytes);
  const fileMap = new Map<string, Uint8Array>();
  for (const [path, data] of Object.entries(files)) {
    const clean = path.replace(/\\/g, "/").replace(/^\/+/, "");
    fileMap.set(clean, data);
    fileMap.set(clean.toLowerCase(), data);
  }

  const cardJsonBytes = fileMap.get("card.json");
  if (!cardJsonBytes) {
    throw new Error("无效的 .charx 文件：压缩包根目录缺少 card.json。");
  }

  const rawCardJson = JSON.parse(strFromU8(cardJsonBytes)) as Record<string, unknown>;
  const dataObj = ((rawCardJson.data as Record<string, unknown>) || rawCardJson) as Record<
    string,
    unknown
  >;

  const assetsList = Array.isArray(dataObj.assets)
    ? (dataObj.assets as Array<Record<string, unknown>>)
    : [];

  const extractedAssets: ParsedCharxResult["extractedAssets"] = [];
  const consumedPaths = new Set<string>();

  for (const asset of assetsList) {
    const uri = String(asset.uri || "");
    const relPath = normalizeEmbeddedUri(uri);
    if (!relPath) continue;
    const fileData = fileMap.get(relPath) || fileMap.get(relPath.toLowerCase());
    if (!fileData) continue;

    consumedPaths.add(relPath.toLowerCase());
    const ext =
      String(asset.ext || "").trim() ||
      relPath.split(".").pop()?.toLowerCase() ||
      "png";
    const mimeType = guessMimeFromExt(ext);
    const copy = new Uint8Array(fileData.byteLength);
    copy.set(fileData);
    extractedAssets.push({
      ref: {
        type: mapAssetKind(String(asset.type || "")),
        name: String(asset.name || relPath.split("/").pop() || "asset"),
        uri,
        ext,
        mimeType,
      },
      blob: new Blob([copy], { type: mimeType }),
    });
  }

  // Fallback scan: if card.json didn't declare an icon but assets/icon/ exists inside zip
  if (!extractedAssets.some((a) => a.ref.type === "icon")) {
    for (const [path, data] of Object.entries(files)) {
      const clean = path.replace(/\\/g, "/").replace(/^\/+/, "");
      if (consumedPaths.has(clean.toLowerCase())) continue;
      if (/\.(png|jpe?g|webp|gif|svg)$/i.test(clean)) {
        const ext = clean.split(".").pop()?.toLowerCase() || "png";
        const mimeType = guessMimeFromExt(ext);
        const copy = new Uint8Array(data.byteLength);
        copy.set(data);
        extractedAssets.push({
          ref: {
            type: clean.toLowerCase().includes("bg") || clean.toLowerCase().includes("background")
              ? "background"
              : "icon",
            name: clean.split("/").pop() || "main",
            uri: `embedded://${clean}`,
            ext,
            mimeType,
          },
          blob: new Blob([copy], { type: mimeType }),
        });
      }
    }
  }

  const risuRegexScripts = extractRisuCustomScripts(dataObj);

  return {
    rawCardJson,
    extractedAssets,
    risuRegexScripts,
  };
}

export function buildCharxBytes(
  v3Json: Record<string, unknown>,
  assetFiles: Array<{ path: string; bytes: Uint8Array }>
): Uint8Array {
  const entries: Record<string, Uint8Array> = {
    "card.json": strToU8(JSON.stringify(v3Json, null, 2)),
  };
  for (const af of assetFiles) {
    entries[af.path.replace(/^\/+/, "")] = af.bytes;
  }
  return zipSync(entries, { level: 6 });
}
