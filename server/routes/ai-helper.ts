import { Hono } from "hono";

export const aiHelperRoute = new Hono();

const memTranslationCache = new Map<string, string>();

function extractGoogleTranslateText(parsed: unknown): string {
  if (typeof parsed === "string") return parsed.trim();
  if (Array.isArray(parsed)) {
    // clients5 dict-chrome-ex returns ["译文"] or [["译文", "en"]] or [[["译文","orig",...]]]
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

async function translateSingleFreeEnToZh(text: string): Promise<string> {
  const clean = text.trim();
  if (!clean) return "";
  // Skip if already mostly Chinese
  const cjk = (clean.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (clean.match(/[A-Za-z]/g) || []).length;
  if (cjk >= 4 && cjk / Math.max(1, cjk + latin) >= 0.35) {
    return clean;
  }

  const key = clean.slice(0, 480);
  const cached = memTranslationCache.get(key);
  if (cached) return cached;

  const storeAndReturn = (translated: string): string => {
    if (memTranslationCache.size > 1200) {
      const firstKey = memTranslationCache.keys().next().value;
      if (firstKey) memTranslationCache.delete(firstKey);
    }
    memTranslationCache.set(key, translated);
    return translated;
  };

  // Primary: Google Clients5 fast zero-key endpoint (no strict daily throttle)
  try {
    const gUrl = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=zh-CN&q=${encodeURIComponent(
      key
    )}`;
    const gRes = await fetch(gUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(5500),
    });
    if (gRes.ok) {
      const parsed: unknown = await gRes.json();
      const translated = extractGoogleTranslateText(parsed);
      if (translated && translated !== key) {
        return storeAndReturn(translated);
      }
    }
  } catch {
    // Fall through to MyMemory
  }

  // Backup: MyMemory free endpoint
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      key
    )}&langpair=en|zh-CN`;
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "AtelierTavern/1.0" },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const j = (await res.json()) as {
        responseStatus?: number;
        responseData?: { translatedText?: string };
      };
      const translated = String(j.responseData?.translatedText || "").trim();
      if (
        translated &&
        !/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(translated)
      ) {
        return storeAndReturn(translated);
      }
    }
  } catch {
    // Graceful fallback
  }

  return clean;
}

/**
 * POST /api/ai-helper/translate
 * Free zero-key EN -> ZH-CN batch translation fallback with in-memory caching.
 */
aiHelperRoute.post("/translate", async (c) => {
  let payload: { items?: Array<{ id: string; text: string }> };
  try {
    payload = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }
  const items = Array.isArray(payload.items) ? payload.items.slice(0, 48) : [];
  const results: Record<string, string> = {};

  // Concurrency 4 to keep fast and polite
  const concurrency = 4;
  let idx = 0;
  const worker = async () => {
    while (idx < items.length) {
      const cur = items[idx++];
      if (!cur?.id) continue;
      results[cur.id] = await translateSingleFreeEnToZh(String(cur.text || ""));
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return c.json({ translations: results });
});

/**
 * GET /api/ai-helper/ollama-models
 * Probes local Ollama / OpenAI-compatible small-model server (default http://127.0.0.1:11434)
 */
aiHelperRoute.get("/ollama-models", async (c) => {
  const base = (c.req.query("baseUrl") || "http://127.0.0.1:11434")
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/v1$/, "");
  try {
    const res = await fetch(`${base}/api/tags`, {
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return c.json({ ok: false, models: [] });
    const j = (await res.json()) as { models?: Array<{ name?: string; size?: number }> };
    const models = (j.models || []).map((m) => ({
      name: String(m.name || ""),
      sizeGb: m.size ? Number((m.size / 1e9).toFixed(2)) : undefined,
    }));
    return c.json({ ok: true, models });
  } catch {
    return c.json({ ok: false, models: [] });
  }
});
