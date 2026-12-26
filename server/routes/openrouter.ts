import { Hono } from "hono";

export const openrouterRoute = new Hono();

function resolveOpenRouterApiBase(): string {
  const envBase = process.env.OPENROUTER_API_BASE?.trim();
  if (envBase && /^https?:\/\//i.test(envBase)) {
    return envBase.replace(/\/+$/, "");
  }
  return "https://openrouter.ai/api/v1";
}

function toFiniteNumber(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

/**
 * GET /api/openrouter/generation/:id
 * Proxies GET https://openrouter.ai/api/v1/generation?id={id} with the caller's
 * OpenRouter API key to reconcile exact USD cost, native token counts, and actual provider_name.
 */
openrouterRoute.get("/generation/:id", async (c) => {
  const id = decodeURIComponent(c.req.param("id") || "").trim();
  if (!id) {
    return c.json({ error: "Missing generation id" }, 400);
  }

  const rawAuth = c.req.header("authorization") || "";
  const rawKey = c.req.header("x-openrouter-key") || "";
  const authHeader = rawAuth.trim()
    ? rawAuth.trim()
    : rawKey.trim()
    ? `Bearer ${rawKey.trim()}`
    : "";

  if (!authHeader) {
    return c.json({ error: "Missing OpenRouter Authorization header" }, 400);
  }

  const upstreamUrl = `${resolveOpenRouterApiBase()}/generation?id=${encodeURIComponent(id)}`;

  try {
    const upstream = await fetch(upstreamUrl, {
      method: "GET",
      headers: {
        Authorization: authHeader,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(12000),
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => "");
      return c.json(
        {
          error: `OpenRouter generation lookup failed (HTTP ${upstream.status})`,
          detail: errText.slice(0, 300),
        },
        upstream.status as 400 | 401 | 404 | 429 | 500 | 502
      );
    }

    const raw = (await upstream.json()) as { data?: Record<string, unknown> } & Record<
      string,
      unknown
    >;
    const d = (raw.data && typeof raw.data === "object" ? raw.data : raw) as Record<
      string,
      unknown
    >;

    const totalCostUsd = toFiniteNumber(d.total_cost);
    const nativeTokensPrompt =
      toFiniteNumber(d.native_tokens_prompt) ?? toFiniteNumber(d.tokens_prompt);
    const nativeTokensCompletion =
      toFiniteNumber(d.native_tokens_completion) ?? toFiniteNumber(d.tokens_completion);
    const nativeTokensCached =
      toFiniteNumber(d.native_tokens_cached) ?? toFiniteNumber(d.tokens_cached);
    const nativeTokensCacheWrite =
      toFiniteNumber(d.native_tokens_cache_write) ??
      toFiniteNumber(d.cache_write_tokens);
    const providerName =
      typeof d.provider_name === "string" && d.provider_name.trim()
        ? d.provider_name.trim()
        : undefined;
    const model = typeof d.model === "string" ? d.model : undefined;

    return c.json({
      id: String(d.id || id),
      total_cost: totalCostUsd,
      totalCostUsd,
      native_tokens_prompt: nativeTokensPrompt,
      nativeTokensPrompt,
      native_tokens_completion: nativeTokensCompletion,
      nativeTokensCompletion,
      native_tokens_cached: nativeTokensCached,
      nativeTokensCached,
      native_tokens_cache_write: nativeTokensCacheWrite,
      nativeTokensCacheWrite,
      provider_name: providerName,
      providerName,
      model,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `OpenRouter 账单核对请求失败: ${msg}` }, 502);
  }
});

/**
 * GET /api/openrouter/credits
 * Proxies GET https://openrouter.ai/api/v1/credits with the caller's OpenRouter API key
 * and returns exact remaining USD credits (`total_credits - total_usage`).
 */
openrouterRoute.get("/credits", async (c) => {
  const rawAuth = c.req.header("authorization") || "";
  const rawKey = c.req.header("x-openrouter-key") || "";
  const authHeader = rawAuth.trim()
    ? rawAuth.trim()
    : rawKey.trim()
    ? `Bearer ${rawKey.trim()}`
    : "";

  if (!authHeader) {
    return c.json({ error: "Missing OpenRouter Authorization header" }, 400);
  }

  const upstreamUrl = `${resolveOpenRouterApiBase()}/credits`;

  try {
    const upstream = await fetch(upstreamUrl, {
      method: "GET",
      headers: {
        Authorization: authHeader,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => "");
      return c.json(
        {
          error: `OpenRouter credits lookup failed (HTTP ${upstream.status})`,
          detail: errText.slice(0, 300),
        },
        upstream.status as 400 | 401 | 403 | 429 | 500 | 502
      );
    }

    const raw = (await upstream.json()) as { data?: Record<string, unknown> } & Record<
      string,
      unknown
    >;
    const d = (raw.data && typeof raw.data === "object" ? raw.data : raw) as Record<
      string,
      unknown
    >;

    const totalCreditsUsd = toFiniteNumber(d.total_credits) ?? 0;
    const totalUsageUsd = toFiniteNumber(d.total_usage) ?? 0;
    const remainingUsd = Number(Math.max(0, totalCreditsUsd - totalUsageUsd).toFixed(6));

    return c.json({
      total_credits: totalCreditsUsd,
      total_usage: totalUsageUsd,
      remaining: remainingUsd,
      totalCreditsUsd,
      totalUsageUsd,
      remainingUsd,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `OpenRouter 余额查询失败: ${msg}` }, 502);
  }
});

/**
 * GET /api/openrouter/models
 * Proxies OpenRouter's public live model catalog so users can search and pick exact model IDs.
 */
openrouterRoute.get("/models", async (c) => {
  try {
    const res = await fetch(`${resolveOpenRouterApiBase()}/models`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return c.json({ models: [] }, 502);
    const j = (await res.json()) as {
      data?: Array<{ id?: string; name?: string; context_length?: number; created?: number }>;
    };
    const models = (j.data || [])
      .filter((m) => m.id && !String(m.id).endsWith(":batch"))
      .sort((a, b) => (Number(b.created) || 0) - (Number(a.created) || 0))
      .map((m) => ({
        id: String(m.id),
        name: String(m.name || m.id),
        contextLength: Number(m.context_length) || 0,
      }));
    return c.json({ models });
  } catch {
    return c.json({ models: [] }, 502);
  }
});

/** GET /api/openrouter/images/models: the models that can paint. */
openrouterRoute.get("/images/models", async (c) => {
  try {
    const upstream = await fetch(`${resolveOpenRouterApiBase()}/images/models`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    return c.body(await upstream.text(), upstream.ok ? 200 : 502, { "Content-Type": "application/json" });
  } catch {
    return c.json({ error: { message: "OpenRouter could not be reached" } }, 502);
  }
});

/** POST /api/openrouter/images: orders a picture with the caller's own key. */
openrouterRoute.post("/images", async (c) => {
  const authorization = c.req.header("authorization")?.trim();
  if (!authorization) return c.json({ error: { message: "Missing OpenRouter Authorization header" } }, 400);
  try {
    const upstream = await fetch(`${resolveOpenRouterApiBase()}/images`, {
      method: "POST",
      headers: { Authorization: authorization, "Content-Type": "application/json", Accept: "application/json" },
      body: await c.req.text(),
      signal: AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(180_000)]),
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("content-type") ?? "application/json" },
    });
  } catch {
    return c.json({ error: { message: "OpenRouter did not answer in time" } }, 504);
  }
});
