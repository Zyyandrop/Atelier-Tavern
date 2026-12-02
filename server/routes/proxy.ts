import { Hono } from "hono";

export const proxyRoute = new Hono();

interface ProxyMeta {
  sessionId?: string;
  enablePromptCaching?: boolean;
  cacheTtl?: "5m" | "1h";
}

function isOpenRouterTarget(targetUrl: string): boolean {
  try {
    const host = new URL(targetUrl).hostname.toLowerCase();
    return host === "openrouter.ai" || host.endsWith(".openrouter.ai");
  } catch {
    return false;
  }
}

function isClaudeModelName(model: unknown): boolean {
  return typeof model === "string" && /claude/i.test(model);
}

/**
 * Prefix-stability guard for OpenRouter + Claude:
 * Ensures static system blocks stay grouped at the front and strips any
 * volatile timestamp / random macros that would invalidate prompt caching.
 */
function stripVolatilePrefixTokens(text: string): string {
  return text
    .replace(/\{\{\s*(?:time|date|weekday|idle_duration)\s*\}\}/gi, "")
    .replace(/\{\{\s*random::([^}]+)\}\}/gi, (_m, body: string) => {
      const first = body
        .split("::")
        .map((s) => s.trim())
        .find(Boolean);
      return first || "";
    });
}

function stabilizeLeadingSystemMessages(body: Record<string, unknown>): void {
  if (!Array.isArray(body.messages)) return;
  const msgs = body.messages as Array<Record<string, unknown>>;

  // Only sanitize the leading static prefix (consecutive system messages before history starts)
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    if (m.role !== "system") break;
    if (typeof m.content === "string") {
      m.content = stripVolatilePrefixTokens(m.content);
    } else if (Array.isArray(m.content)) {
      m.content = (m.content as Array<Record<string, unknown>>).map((part) => {
        if (part && part.type === "text" && typeof part.text === "string") {
          return { ...part, text: stripVolatilePrefixTokens(part.text) };
        }
        return part;
      });
    }
  }
}

export function prepareForwardedProxyBody(
  targetUrl: string,
  rawBody: Record<string, unknown> | undefined,
  meta?: ProxyMeta
): { body: Record<string, unknown>; cacheGuardHeader: string } {
  const body: Record<string, unknown> = { ...(rawBody ?? {}) };
  const isOpenRouter = isOpenRouterTarget(targetUrl);
  const isClaude = isClaudeModelName(body.model);

  if (!isOpenRouter) {
    return { body, cacheGuardHeader: "passthrough" };
  }

  // Always request exact usage & cost on OpenRouter (especially Claude streaming)
  const existingUsage =
    body.usage && typeof body.usage === "object"
      ? (body.usage as Record<string, unknown>)
      : {};
  body.usage = { ...existingUsage, include: true };

  // Inject sticky routing session_id to keep hitting the same Vertex/Bedrock node
  const sessionId = String(meta?.sessionId || body.session_id || "").trim();
  if (sessionId) {
    body.session_id = sessionId;
  }

  let cacheGuardHeader = sessionId ? "sticky" : "usage-only";

  if (isClaude) {
    // Only inject top-level cache_control when messages do not already carry block-level cache_control
    const hasBlockCache =
      Array.isArray(body.messages) &&
      (body.messages as Array<Record<string, unknown>>).some(
        (m) =>
          Array.isArray(m.content) &&
          (m.content as Array<Record<string, unknown>>).some((p) => Boolean(p?.cache_control))
      );
    const wantCaching =
      meta?.enablePromptCaching !== undefined
        ? Boolean(meta.enablePromptCaching)
        : Boolean(body.cache_control);
    if (wantCaching) {
      const ttl =
        meta?.cacheTtl ||
        (body.cache_control &&
        typeof body.cache_control === "object" &&
        (body.cache_control as Record<string, unknown>).ttl === "1h"
          ? "1h"
          : "5m");
      if (!hasBlockCache) {
        body.cache_control =
          ttl === "1h" ? { type: "ephemeral", ttl: "1h" } : { type: "ephemeral" };
      } else {
        delete body.cache_control;
      }
      stabilizeLeadingSystemMessages(body);
      cacheGuardHeader = sessionId ? `sticky+cache-${ttl}` : `cache-${ttl}`;
    }
  }

  return { body, cacheGuardHeader };
}

proxyRoute.post("/", async (c) => {
  let payload: {
    targetUrl?: string;
    headers?: Record<string, string>;
    body?: Record<string, unknown>;
    meta?: ProxyMeta;
  };
  try {
    payload = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }

  const targetUrl = String(payload.targetUrl || "").trim();
  if (!/^https?:\/\//i.test(targetUrl)) {
    return c.json({ error: "targetUrl must be a valid http(s) URL" }, 400);
  }

  const abortController = new AbortController();
  const reqSignal = c.req.raw.signal;
  if (reqSignal) {
    if (reqSignal.aborted) {
      abortController.abort();
    } else {
      reqSignal.addEventListener("abort", () => abortController.abort(), { once: true });
    }
  }

  const forwardHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(payload.headers || {})) {
    const lk = k.toLowerCase();
    if (lk === "host" || lk === "content-length" || lk === "connection") continue;
    forwardHeaders[k] = String(v);
  }
  if (!Object.keys(forwardHeaders).some((k) => k.toLowerCase() === "content-type")) {
    forwardHeaders["Content-Type"] = "application/json";
  }

  const { body: preparedBody, cacheGuardHeader } = prepareForwardedProxyBody(
    targetUrl,
    payload.body,
    payload.meta
  );

  try {
    const upstream = await fetch(targetUrl, {
      method: "POST",
      headers: forwardHeaders,
      body: JSON.stringify(preparedBody),
      signal: abortController.signal,
    });

    const outHeaders = new Headers();
    const ct = upstream.headers.get("content-type") || "text/event-stream; charset=utf-8";
    outHeaders.set("Content-Type", ct);
    outHeaders.set("Cache-Control", "no-cache, no-transform");
    outHeaders.set("X-Accel-Buffering", "no");
    outHeaders.set("X-Atelier-Cache-Guard", cacheGuardHeader);

    return new Response(upstream.body, {
      status: upstream.status,
      headers: outHeaders,
    });
  } catch (err: unknown) {
    if (abortController.signal.aborted) {
      return new Response(null, { status: 499 });
    }
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `上游代理请求失败: ${msg}` }, 502);
  }
});

/**
 * Lightweight proxy for GET /models across non-CORS OpenAI-compatible providers
 * (DeepSeek, Coding Plan, SiliconFlow, BigModel, Ollama, custom relays, etc.)
 */
proxyRoute.post("/models", async (c) => {
  let payload: { targetUrl?: string; headers?: Record<string, string> };
  try {
    payload = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body" }, 400);
  }
  const targetUrl = String(payload.targetUrl || "").trim();
  if (!/^https?:\/\//i.test(targetUrl)) {
    return c.json({ error: "targetUrl must be a valid http(s) URL" }, 400);
  }
  const forwardHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(payload.headers || {})) {
    const lk = k.toLowerCase();
    if (lk === "host" || lk === "content-length" || lk === "connection") continue;
    forwardHeaders[k] = String(v);
  }
  try {
    const upstream = await fetch(targetUrl, {
      method: "GET",
      headers: forwardHeaders,
    });
    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
      },
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `拉取模型列表失败: ${msg}` }, 502);
  }
});
