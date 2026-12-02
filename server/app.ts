import fs from "node:fs";
import path from "node:path";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { proxyRoute } from "./routes/proxy";
import { mediaRoute } from "./routes/media";
import { discoverRoute } from "./routes/discover";
import { openrouterRoute } from "./routes/openrouter";
import { aiHelperRoute } from "./routes/ai-helper";

const MIME_BY_EXT: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
};

export interface CreateAtelierAppOptions {
  /** When provided (e.g. Electron desktop shell), serve built frontend assets + SPA fallback. */
  staticDir?: string;
}

export function createAtelierApp(options?: CreateAtelierAppOptions): Hono {
  const app = new Hono();

  app.use(
    "/api/*",
    cors({
      origin: "*",
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowHeaders: [
        "Content-Type",
        "Authorization",
        "x-api-key",
        "x-openrouter-key",
        "x-goog-api-key",
        "anthropic-version",
        "anthropic-beta",
      ],
      exposeHeaders: [
        "X-Atelier-Filename",
        "X-Atelier-Cover-Url",
        "X-Atelier-Cache",
        "X-Atelier-Cache-Guard",
      ],
    })
  );

  app.get("/api/health", (c) =>
    c.json({
      ok: true,
      service: "atelier-tavern-bff",
      time: new Date().toISOString(),
    })
  );

  app.route("/api/proxy", proxyRoute);
  app.route("/api/openrouter", openrouterRoute);
  app.route("/api/media", mediaRoute);
  app.route("/api/discover", discoverRoute);
  app.route("/api/ai-helper", aiHelperRoute);

  if (options?.staticDir) {
    const resolvedRoot = path.resolve(options.staticDir);
    const indexHtmlPath = path.join(resolvedRoot, "index.html");

    app.get("*", (c) => {
      if (c.req.path.startsWith("/api/")) {
        return c.json({ error: "Not Found" }, 404);
      }
      let reqPath = "/";
      try {
        reqPath = decodeURIComponent(c.req.path);
      } catch {
        reqPath = c.req.path;
      }
      const relative = reqPath.replace(/^\/+/, "");
      const candidate = path.resolve(resolvedRoot, relative || "index.html");
      const withinRoot =
        candidate === resolvedRoot ||
        candidate.startsWith(resolvedRoot + path.sep);

      let targetFile = indexHtmlPath;
      if (withinRoot && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        targetFile = candidate;
      }

      if (!fs.existsSync(targetFile)) {
        return c.text("Frontend bundle not found", 404);
      }

      const ext = path.extname(targetFile).toLowerCase();
      const contentType = MIME_BY_EXT[ext] || "application/octet-stream";
      const data = fs.readFileSync(targetFile);
      return new Response(data, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control":
            ext === ".html" ? "no-cache" : "public, max-age=31536000, immutable",
        },
      });
    });
  }

  return app;
}
