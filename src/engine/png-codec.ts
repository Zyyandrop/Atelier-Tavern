const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function readUint32BE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] << 24) |
      (buf[offset + 1] << 16) |
      (buf[offset + 2] << 8) |
      buf[offset + 3]) >>>
    0
  );
}

function writeUint32BE(val: number): Uint8Array {
  return new Uint8Array([
    (val >>> 24) & 0xff,
    (val >>> 16) & 0xff,
    (val >>> 8) & 0xff,
    val & 0xff,
  ]);
}

function bytesToLatin1(bytes: Uint8Array): string {
  let out = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return out;
}

function latin1ToBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

export function utf8ToBase64(str: string): string {
  const utf8 = new TextEncoder().encode(str);
  return btoa(bytesToLatin1(utf8));
}

export function base64ToUtf8(b64: string): string {
  const cleaned = b64.replace(/\s+/g, "");
  const bin = atob(cleaned);
  const bytes = latin1ToBytes(bin);
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

export function isPngBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

export interface PngChunk {
  type: string;
  data: Uint8Array;
}

export function readPngChunks(bytes: Uint8Array): PngChunk[] {
  if (!isPngBytes(bytes)) {
    throw new Error("无效的 PNG 文件头。");
  }
  const chunks: PngChunk[] = [];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const type = bytesToLatin1(bytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) break;
    chunks.push({
      type,
      data: bytes.subarray(dataStart, dataEnd),
    });
    offset = dataEnd + 4;
    if (type === "IEND") break;
  }
  return chunks;
}

export function encodePngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = latin1ToBytes(type);
  const crcInput = new Uint8Array(4 + data.length);
  crcInput.set(typeBytes, 0);
  crcInput.set(data, 4);
  const crc = crc32(crcInput);

  const out = new Uint8Array(12 + data.length);
  out.set(writeUint32BE(data.length), 0);
  out.set(typeBytes, 4);
  out.set(data, 8);
  out.set(writeUint32BE(crc), 8 + data.length);
  return out;
}

export function extractCharaFromPng(bytes: Uint8Array): {
  spec: "ccv3" | "chara";
  json: Record<string, unknown>;
} {
  const chunks = readPngChunks(bytes);
  let ccv3Text: string | null = null;
  let charaText: string | null = null;

  for (const chunk of chunks) {
    if (chunk.type === "tEXt") {
      const nul = chunk.data.indexOf(0);
      if (nul < 0) continue;
      const keyword = bytesToLatin1(chunk.data.subarray(0, nul)).toLowerCase();
      const text = bytesToLatin1(chunk.data.subarray(nul + 1));
      if (keyword === "ccv3") ccv3Text = text;
      else if (keyword === "chara") charaText = text;
    } else if (chunk.type === "iTXt") {
      const nul = chunk.data.indexOf(0);
      if (nul < 0) continue;
      const keyword = bytesToLatin1(chunk.data.subarray(0, nul)).toLowerCase();
      if (keyword !== "ccv3" && keyword !== "chara") continue;
      const compressionFlag = chunk.data[nul + 1];
      if (compressionFlag !== 0) continue;
      // Skip compressionFlag (1), compressionMethod (1), languageTag\0, translatedKeyword\0
      let cursor = nul + 3;
      const langEnd = chunk.data.indexOf(0, cursor);
      if (langEnd < 0) continue;
      const transEnd = chunk.data.indexOf(0, langEnd + 1);
      if (transEnd < 0) continue;
      const text = bytesToLatin1(chunk.data.subarray(transEnd + 1));
      if (keyword === "ccv3") ccv3Text = text;
      else charaText = text;
    }
  }

  const chosen = ccv3Text ? { spec: "ccv3" as const, raw: ccv3Text } : charaText ? { spec: "chara" as const, raw: charaText } : null;
  if (!chosen) {
    throw new Error("该 PNG 图片不包含 V2/V3 角色卡元数据（缺少 ccv3 或 chara tEXt 块）。");
  }

  let decoded: string;
  try {
    decoded = base64ToUtf8(chosen.raw);
  } catch {
    decoded = chosen.raw;
  }

  const parsed = JSON.parse(decoded) as Record<string, unknown>;
  return { spec: chosen.spec, json: parsed };
}

const pictureChunks = (pngBytes: Uint8Array): PngChunk[] =>
  readPngChunks(pngBytes).filter((chunk) => {
    if (chunk.type !== "tEXt" && chunk.type !== "iTXt") return true;
    const nul = chunk.data.indexOf(0);
    if (nul < 0) return true;
    const key = bytesToLatin1(chunk.data.subarray(0, nul)).toLowerCase();
    return key !== "ccv3" && key !== "chara";
  });

function encodePng(chunks: PngChunk[]): Uint8Array {
  const encodedChunks = chunks.map((c) => encodePngChunk(c.type, c.data));
  const totalLen =
    PNG_SIGNATURE.length + encodedChunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(totalLen);
  out.set(PNG_SIGNATURE, 0);
  let cursor = PNG_SIGNATURE.length;
  for (const chunkBytes of encodedChunks) {
    out.set(chunkBytes, cursor);
    cursor += chunkBytes.length;
  }
  return out;
}

/** The picture of an imported card still carries the whole card. This leaves only the picture. */
export const stripCharaFromPng = (pngBytes: Uint8Array): Uint8Array => encodePng(pictureChunks(pngBytes));

export function embedCharaIntoPng(
  pngBytes: Uint8Array,
  v3Json: Record<string, unknown>,
  v2Json?: Record<string, unknown>
): Uint8Array {
  const chunks = pictureChunks(pngBytes);

  const makeTextChunk = (keyword: string, payload: Record<string, unknown>): PngChunk => {
    const b64 = utf8ToBase64(JSON.stringify(payload));
    const keyBytes = latin1ToBytes(keyword);
    const valBytes = latin1ToBytes(b64);
    const data = new Uint8Array(keyBytes.length + 1 + valBytes.length);
    data.set(keyBytes, 0);
    data[keyBytes.length] = 0;
    data.set(valBytes, keyBytes.length + 1);
    return { type: "tEXt", data };
  };

  const iendIndex = chunks.findIndex((c) => c.type === "IEND");
  const insertAt = iendIndex >= 0 ? iendIndex : chunks.length;
  const newTextChunks = [
    makeTextChunk("ccv3", v3Json),
    makeTextChunk("chara", v2Json || v3Json),
  ];

  return encodePng([...chunks.slice(0, insertAt), ...newTextChunks, ...chunks.slice(insertAt)]);
}

/**
 * Generates a valid 1x1 dark-indigo PNG when a card has no raster PNG avatar
 * (or uses SVG/WebP) so PNG export always succeeds offline without canvas taint issues.
 */
export function createFallbackPngBytes(): Uint8Array {
  // Valid 1x1 PNG (#2c3152)
  const b64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mM0MjL6DwACigGAQ8k2ewAAAABJRU5ErkJggg==";
  return latin1ToBytes(atob(b64));
}

export async function renderBlobToPngBytes(blob?: Blob | null): Promise<Uint8Array> {
  if (!blob) return createFallbackPngBytes();
  const raw = new Uint8Array(await blob.arrayBuffer());
  if (isPngBytes(raw)) return raw;

  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") {
    return createFallbackPngBytes();
  }

  try {
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Image decode failed"));
        el.src = url;
      });
      const [width, height] = [img.naturalWidth || 512, img.naturalHeight || 512];
      const scale = Math.min(1, 1024 / Math.max(width, height));
      const w = Math.round(width * scale);
      const h = Math.round(height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return createFallbackPngBytes();
      ctx.drawImage(img, 0, 0, w, h);
      const pngBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png")
      );
      if (!pngBlob) return createFallbackPngBytes();
      return new Uint8Array(await pngBlob.arrayBuffer());
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return createFallbackPngBytes();
  }
}
