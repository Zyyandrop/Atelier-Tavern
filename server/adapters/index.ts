import type { CardSourceAdapter, DownloadedCardBinary } from "./types";
import { WyvernAdapter } from "./wyvern";
import { ChubAdapter } from "./chub";
import { PygmalionAdapter } from "./pygmalion";
import { CharacterTavernAdapter } from "./character-tavern";
import { RisuRealmAdapter } from "./risu-tavern";

export const ADAPTERS: CardSourceAdapter[] = [
  new WyvernAdapter(),
  new ChubAdapter(),
  new PygmalionAdapter(),
  new CharacterTavernAdapter(),
  new RisuRealmAdapter(),
];

export function getAdapter(sourceId: string): CardSourceAdapter | undefined {
  return ADAPTERS.find((a) => a.id === sourceId);
}

/**
 * Direct URL Puller: supports pasting a Wyvern character link, Chub link,
 * RisuRealm link, or any direct .png / .json / .charx URL.
 */
export async function downloadFromDirectUrl(rawUrl: string): Promise<DownloadedCardBinary> {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("请输入合法的 http:// 或 https:// 卡片链接");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("仅支持 HTTP / HTTPS 链接");
  }

  const host = parsed.hostname.toLowerCase();

  // Wyvern character page URL: https://app.wyvern.chat/characters/<id>
  if (host.includes("wyvern.chat")) {
    const m = parsed.pathname.match(/\/characters\/([^/?#]+)/i);
    if (m) {
      const adapter = getAdapter("wyvern")!;
      return adapter.downloadBinary(m[1]);
    }
  }

  // Chub character page URL: https://chub.ai/characters/<user>/<slug>
  if (host.includes("chub.ai")) {
    const m = parsed.pathname.match(/\/characters\/([^/]+\/[^/?#]+)/i);
    if (m) {
      const adapter = getAdapter("chub")!;
      return adapter.downloadBinary(m[1]);
    }
  }

  // Pygmalion character page URL: https://pygmalion.chat/character/<id>
  if (host.includes("pygmalion.chat")) {
    const m = parsed.pathname.match(/\/character\/([^/?#]+)/i);
    if (m) {
      const adapter = getAdapter("pygmalion")!;
      return adapter.downloadBinary(m[1]);
    }
  }

  // RisuRealm character page URL: https://realm.risuai.net/character/<id>
  if (host.includes("risuai.net")) {
    const m = parsed.pathname.match(/\/character\/([^/?#]+)/i);
    if (m) {
      const adapter = getAdapter("risurealm")!;
      return adapter.downloadBinary(m[1]);
    }
  }

  // Generic direct binary download (.png / .json / .charx)
  const res = await fetch(trimmed, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`直拉链接失败 (HTTP ${res.status})`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  const ct = res.headers.get("content-type") || "application/octet-stream";
  const pathLast = parsed.pathname.split("/").filter(Boolean).pop() || "card";
  let filename = pathLast;
  if (!/\.(png|json|charx)$/i.test(filename)) {
    if (ct.includes("png")) filename += ".png";
    else if (ct.includes("zip")) filename += ".charx";
    else filename += ".json";
  }
  return { bytes, filename, contentType: ct };
}
