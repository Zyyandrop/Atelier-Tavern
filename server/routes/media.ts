import fs from "node:fs";
import { Hono } from "hono";
import { mediaCachePath } from "../cache/store";

export const mediaRoute = new Hono();

mediaRoute.get("/", async (c) => {
  const rawUrl = c.req.query("url") || "";
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return c.text("Invalid protocol", 400);
    }
  } catch {
    return c.text("Invalid URL", 400);
  }

  const { metaPath, binPath } = mediaCachePath(parsed.toString());

  // Serve from local disk cache if fresh (7 days)
  try {
    if (fs.existsSync(metaPath) && fs.existsSync(binPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as {
        contentType: string;
        ts: number;
      };
      if (Date.now() - meta.ts < 1000 * 60 * 60 * 24 * 7) {
        const bytes = fs.readFileSync(binPath);
        return new Response(bytes, {
          status: 200,
          headers: {
            "Content-Type": meta.contentType || "image/png",
            "Cache-Control": "public, max-age=604800",
            "X-Atelier-Cache": "HIT",
          },
        });
      }
    }
  } catch {
    // proceed to re-fetch
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        Referer: `${parsed.origin}/`,
      },
      signal: AbortSignal.timeout(12000),
    });

    if (!upstream.ok) {
      return c.text(`Upstream media error HTTP ${upstream.status}`, 502);
    }

    const contentType = upstream.headers.get("content-type") || "image/png";
    const buf = Buffer.from(await upstream.arrayBuffer());

    // Cache images under 8 MB
    if (buf.byteLength > 0 && buf.byteLength < 8 * 1024 * 1024) {
      try {
        fs.writeFileSync(binPath, buf);
        fs.writeFileSync(
          metaPath,
          JSON.stringify({ contentType, ts: Date.now() }),
          "utf-8"
        );
      } catch {
        // ignore disk write issues
      }
    }

    return new Response(buf, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400",
        "X-Atelier-Cache": "MISS",
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.text(`Media fetch failed: ${msg}`, 502);
  }
});
