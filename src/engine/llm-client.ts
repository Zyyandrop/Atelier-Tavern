import type {
  ApiPreset,
  ApiProtocol,
  AssembledPromptPreview,
  ModelPriceEntry,
  TokenUsage,
  ToolActivityRecord,
  WebCitation,
} from "../types/models";
import { buildProviderRequestBody, estimateTokensRough } from "./prompt-assembler";
import { fetchOpenRouterGeneration, streamPostSSE } from "./platform-http";
import { mergeTokenUsages, normalizeTokenUsage } from "./billing";
import { presetNeedsApiKey, presetSupportsGeminiFlex } from "./provider-catalog";

export interface StreamCallbacks {
  onDelta: (textDelta: string) => void;
  onThinkingDelta: (thinkingDelta: string) => void;
  onUsage?: (usage: TokenUsage) => void;
}

export interface StreamCompletionOptions {
  sessionId?: string;
  priceTable?: ModelPriceEntry[];
  clientTools?: Array<{
    type: "function";
    function: { name: string; description: string; parameters: Record<string, unknown> };
  }>;
}

export interface ParsedToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface StreamCompletionResult {
  content: string;
  thinking: string;
  usage?: TokenUsage;
  generationId?: string;
  providerName?: string;
  finishReason?: string;
  toolCalls?: ParsedToolCall[];
  citations?: WebCitation[];
}

function resolveEndpoint(preset: ApiPreset): { url: string; headers: Record<string, string> } {
  const cleanBase = preset.baseUrl.trim().replace(/\/+$/, "");
  const cleanKey = preset.apiKey.replace(/[\r\n]+/g, "").trim();
  if (preset.protocol === "gemini") {
    const cleanModel = preset.model.trim().replace(/^models\//i, "");
    const geminiBase = cleanBase
      .replace(/\/openai\/?$/i, "")
      .replace(/\/models\/.*$/i, "");
    const url = `${geminiBase}/models/${encodeURIComponent(cleanModel)}:streamGenerateContent?alt=sse`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (cleanKey) {
      headers["x-goog-api-key"] = cleanKey;
    }
    return { url, headers };
  }

  if (preset.protocol === "anthropic") {
    const url = cleanBase.endsWith("/messages") ? cleanBase : `${cleanBase}/messages`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "x-api-key": cleanKey,
      "anthropic-version": "2023-06-01",
    };
    const betas: string[] = [];
    if (preset.enablePromptCaching) {
      betas.push(
        preset.cacheTtl === "1h" ? "extended-cache-ttl-2025-04-11" : "prompt-caching-2024-07-31"
      );
    }
    if (betas.length) headers["anthropic-beta"] = betas.join(",");
    return { url, headers };
  }

  const url = cleanBase.endsWith("/chat/completions")
    ? cleanBase
    : `${cleanBase}/chat/completions`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (cleanKey) {
    headers.Authorization = `Bearer ${cleanKey}`;
  }
  if (preset.protocol === "openrouter") {
    headers["HTTP-Referer"] = "https://atelier-tavern.local";
    headers["X-Title"] = "Atelier Tavern";
  }
  return { url, headers };
}

/**
 * Reusable SSE stream accumulator tested directly by self-test & used by streamChatCompletion.
 * Handles OpenRouter's trailing usage-only chunk (`choices: []`, `usage: { cost, ... }`),
 * multi-chunk line splits, and non-newline-terminated final buffers without dropping characters.
 */
export function createSseStreamParser(opts: {
  protocol: ApiProtocol;
  model: string;
  priceTable?: ModelPriceEntry[];
  callbacks: StreamCallbacks;
  /** Flex 档位开启时，本地估算费用按官方约五折显示（估算值仍标 ~） */
  geminiFlex?: boolean;
}) {
  let buffer = "";
  let fullContent = "";
  let fullThinking = "";
  let generationId: string | undefined;
  let providerName: string | undefined;
  let hasUsage = false;
  let finishReason: string | undefined;
  const openAiToolCallsByIndex = new Map<number, ParsedToolCall>();
  const anthropicToolCallsByIndex = new Map<number, ParsedToolCall>();
  const geminiToolCalls: ParsedToolCall[] = [];
  let geminiToolCallCount = 0;
  const citations: WebCitation[] = [];
  const citationUrls = new Set<string>();
  const addCitation = (url: unknown, title: unknown, snippet?: unknown) => {
    if (typeof url !== "string" || !url) return;
    if (citationUrls.has(url)) return;
    citationUrls.add(url);
    citations.push({
      title: typeof title === "string" && title ? title : url,
      url,
      ...(typeof snippet === "string" && snippet ? { snippet } : {}),
    });
  };

  // Raw token accumulators
  let rawUncachedInput = 0;
  let promptTokens = 0;
  let cachedTokens = 0;
  let cacheWriteTokens = 0;
  let completionTokens = 0;
  let realCostUsd: number | undefined;

  const buildCurrentUsage = (): TokenUsage => {
    const computedPrompt =
      opts.protocol === "anthropic"
        ? Math.max(promptTokens, rawUncachedInput + cachedTokens + cacheWriteTokens)
        : Math.max(promptTokens, cachedTokens);

    const usage = normalizeTokenUsage(
      {
        promptTokens: computedPrompt,
        cachedTokens,
        cacheWriteTokens,
        completionTokens,
        costUsd: realCostUsd,
        isEstimatedCost: realCostUsd === undefined,
        providerName:
          providerName ||
          (opts.protocol === "anthropic"
            ? "Anthropic"
            : opts.protocol === "gemini"
            ? "Google Gemini"
            : undefined),
        generationId,
        model: opts.model,
      },
      { model: opts.model, priceTable: opts.priceTable }
    );
    if (opts.geminiFlex && usage.isEstimatedCost && typeof usage.costUsd === "number") {
      return { ...usage, costUsd: usage.costUsd * 0.5 };
    }
    return usage;
  };

  const parseUsageObj = (u: Record<string, unknown> | undefined) => {
    if (!u || typeof u !== "object") return;
    hasUsage = true;

    if (typeof u.input_tokens === "number") {
      if (opts.protocol === "anthropic") {
        rawUncachedInput = u.input_tokens;
      } else {
        promptTokens = u.input_tokens;
      }
    }
    if (typeof u.prompt_tokens === "number") {
      promptTokens = u.prompt_tokens;
    }
    if (typeof u.native_tokens_prompt === "number") {
      promptTokens = u.native_tokens_prompt;
    }
    if (typeof u.output_tokens === "number") {
      completionTokens = u.output_tokens;
    }
    if (typeof u.completion_tokens === "number") {
      completionTokens = u.completion_tokens;
    }
    if (typeof u.native_tokens_completion === "number") {
      completionTokens = u.native_tokens_completion;
    }
    if (typeof u.cache_creation_input_tokens === "number") {
      cacheWriteTokens = u.cache_creation_input_tokens;
    }
    if (typeof u.cache_read_input_tokens === "number") {
      cachedTokens = u.cache_read_input_tokens;
    }
    if (typeof u.native_tokens_cached === "number") {
      cachedTokens = u.native_tokens_cached;
    }

    const details = u.prompt_tokens_details as Record<string, unknown> | undefined;
    if (details && typeof details === "object") {
      if (typeof details.cached_tokens === "number") {
        cachedTokens = details.cached_tokens;
      }
      if (typeof details.cache_write_tokens === "number") {
        cacheWriteTokens = details.cache_write_tokens;
      }
    }

    // OpenRouter returns real USD cost directly inside usage.cost (or usage.total_cost)
    if (typeof u.cost === "number" && Number.isFinite(u.cost)) {
      realCostUsd = u.cost;
    } else if (typeof u.total_cost === "number" && Number.isFinite(u.total_cost)) {
      realCostUsd = u.total_cost;
    }

    opts.callbacks.onUsage?.(buildCurrentUsage());
  };

  const handleSseLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line || line.startsWith(":")) return;
    if (!line.startsWith("data:")) return;
    const dataStr = line.slice(5).trim();
    if (!dataStr || dataStr === "[DONE]") return;

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(dataStr) as Record<string, unknown>;
    } catch {
      return;
    }

    if (typeof parsed.id === "string" && parsed.id.trim() && !generationId) {
      generationId = parsed.id.trim();
    }
    if (typeof parsed.provider === "string" && parsed.provider.trim()) {
      providerName = parsed.provider.trim();
    }

    if (opts.protocol === "gemini") {
      if (parsed.error && typeof parsed.error === "object") {
        const err = parsed.error as Record<string, unknown>;
        throw new Error(String(err.message || "Google Gemini stream error"));
      }
      const pf = parsed.promptFeedback as Record<string, unknown> | undefined;
      if (pf?.blockReason && !Array.isArray(parsed.candidates)) {
        throw new Error(`Google Gemini 拦截了此请求（blockReason: ${String(pf.blockReason)}）`);
      }
      const usageMeta = parsed.usageMetadata as Record<string, unknown> | undefined;
      if (usageMeta && typeof usageMeta === "object") {
        hasUsage = true;
        if (typeof usageMeta.promptTokenCount === "number") {
          promptTokens = usageMeta.promptTokenCount;
        }
        if (typeof usageMeta.cachedContentTokenCount === "number") {
          cachedTokens = usageMeta.cachedContentTokenCount;
        }
        if (typeof usageMeta.candidatesTokenCount === "number") {
          completionTokens = usageMeta.candidatesTokenCount;
        }
        opts.callbacks.onUsage?.(buildCurrentUsage());
      }
      const candidates = Array.isArray(parsed.candidates)
        ? (parsed.candidates as Array<Record<string, unknown>>)
        : [];
      const firstCand = candidates[0];
      const contentObj = firstCand?.content as Record<string, unknown> | undefined;
      const parts = Array.isArray(contentObj?.parts)
        ? (contentObj.parts as Array<Record<string, unknown>>)
        : [];
      for (const part of parts) {
        const functionCall =
          part?.functionCall && typeof part.functionCall === "object"
            ? (part.functionCall as Record<string, unknown>)
            : undefined;
        if (functionCall) {
          const fcName = typeof functionCall.name === "string" ? functionCall.name : "";
          geminiToolCalls.push({
            id: `gemini-${geminiToolCallCount++}`,
            name: fcName,
            arguments: JSON.stringify(functionCall.args ?? {}),
          });
          continue;
        }
        const text = typeof part?.text === "string" ? part.text : "";
        if (!text) continue;
        if (part.thought === true) {
          fullThinking += text;
          opts.callbacks.onThinkingDelta(text);
        } else {
          fullContent += text;
          opts.callbacks.onDelta(text);
        }
      }
      if (typeof firstCand?.finishReason === "string" && firstCand.finishReason) {
        finishReason = firstCand.finishReason;
      }
      const groundingMetadata =
        firstCand?.groundingMetadata && typeof firstCand.groundingMetadata === "object"
          ? (firstCand.groundingMetadata as Record<string, unknown>)
          : undefined;
      const groundingChunks = Array.isArray(groundingMetadata?.groundingChunks)
        ? (groundingMetadata.groundingChunks as Array<Record<string, unknown>>)
        : [];
      for (const chunk of groundingChunks) {
        const web =
          chunk?.web && typeof chunk.web === "object"
            ? (chunk.web as Record<string, unknown>)
            : undefined;
        if (web) {
          addCitation(web.uri ?? web.url, web.title);
        }
      }
      return;
    }

    if (opts.protocol === "anthropic") {
      const evtType = String(parsed.type || "");
      if (evtType === "message_start") {
        const msg = parsed.message as Record<string, unknown> | undefined;
        if (typeof msg?.id === "string" && !generationId) generationId = msg.id;
        parseUsageObj(msg?.usage as Record<string, unknown> | undefined);
      } else if (evtType === "content_block_start") {
        const block =
          parsed.content_block && typeof parsed.content_block === "object"
            ? (parsed.content_block as Record<string, unknown>)
            : undefined;
        if (block?.type === "tool_use") {
          const blockIndex =
            typeof parsed.index === "number"
              ? parsed.index
              : anthropicToolCallsByIndex.size;
          let initialArgs = "";
          const inputObj =
            block.input && typeof block.input === "object" && !Array.isArray(block.input)
              ? (block.input as Record<string, unknown>)
              : undefined;
          if (inputObj && Object.keys(inputObj).length > 0) {
            initialArgs = JSON.stringify(inputObj);
          }
          anthropicToolCallsByIndex.set(blockIndex, {
            id: typeof block.id === "string" ? block.id : "",
            name: typeof block.name === "string" ? block.name : "",
            arguments: initialArgs,
          });
        }
      } else if (evtType === "content_block_delta") {
        const delta = parsed.delta as Record<string, unknown> | undefined;
        if (delta && typeof delta === "object") {
          if (delta.citation && typeof delta.citation === "object") {
            const cit = delta.citation as Record<string, unknown>;
            addCitation(cit.url, cit.title, cit.snippet);
          }
          if (Array.isArray(delta.citations)) {
            for (const cit of delta.citations as Array<Record<string, unknown>>) {
              if (cit && typeof cit === "object") {
                addCitation(cit.url, cit.title, cit.snippet);
              }
            }
          }
        }
        if (delta?.type === "text_delta" && typeof delta.text === "string") {
          fullContent += delta.text;
          opts.callbacks.onDelta(delta.text);
        } else if (
          delta?.type === "thinking_delta" &&
          typeof delta.thinking === "string"
        ) {
          fullThinking += delta.thinking;
          opts.callbacks.onThinkingDelta(delta.thinking);
        } else if (
          delta?.type === "input_json_delta" &&
          typeof delta.partial_json === "string"
        ) {
          const blockIndex = typeof parsed.index === "number" ? parsed.index : 0;
          let existing = anthropicToolCallsByIndex.get(blockIndex);
          if (!existing) {
            existing = { id: "", name: "", arguments: "" };
            anthropicToolCallsByIndex.set(blockIndex, existing);
          }
          existing.arguments += delta.partial_json;
        } else if (delta?.type === "citations_delta") {
          const citationCandidates: Array<Record<string, unknown>> = [];
          if (delta.citation && typeof delta.citation === "object") {
            citationCandidates.push(delta.citation as Record<string, unknown>);
          }
          if (Array.isArray(delta.citations)) {
            for (const c of delta.citations as Array<Record<string, unknown>>) {
              if (c && typeof c === "object") citationCandidates.push(c);
            }
          }
          for (const cit of citationCandidates) {
            addCitation(cit.url, cit.title, cit.snippet);
          }
        }
      } else if (evtType === "message_delta") {
        const msgDelta =
          parsed.delta && typeof parsed.delta === "object"
            ? (parsed.delta as Record<string, unknown>)
            : undefined;
        if (typeof msgDelta?.stop_reason === "string" && msgDelta.stop_reason) {
          finishReason = msgDelta.stop_reason;
        }
        parseUsageObj(parsed.usage as Record<string, unknown> | undefined);
      } else if (evtType === "error") {
        const err = parsed.error as Record<string, unknown> | undefined;
        throw new Error(String(err?.message || "Anthropic stream error"));
      }
      return;
    }

    // OpenRouter / OpenAI-compatible SSE
    if (parsed.error) {
      const errObj = parsed.error as Record<string, unknown>;
      throw new Error(String(errObj.message || JSON.stringify(errObj)));
    }

    // Always inspect usage FIRST — OpenRouter's final usage-only chunk often has choices: []
    if (parsed.usage && typeof parsed.usage === "object") {
      parseUsageObj(parsed.usage as Record<string, unknown>);
    }

    const choices = Array.isArray(parsed.choices)
      ? (parsed.choices as Array<Record<string, unknown>>)
      : undefined;
    const firstChoice = choices?.[0];
    if (typeof firstChoice?.finish_reason === "string" && firstChoice.finish_reason) {
      finishReason = firstChoice.finish_reason;
    }
    const delta =
      firstChoice && typeof firstChoice.delta === "object"
        ? (firstChoice.delta as Record<string, unknown>)
        : undefined;

    if (delta) {
      const reasoning =
        typeof delta.reasoning_content === "string"
          ? delta.reasoning_content
          : typeof delta.reasoning === "string"
          ? delta.reasoning
          : "";
      if (reasoning) {
        fullThinking += reasoning;
        opts.callbacks.onThinkingDelta(reasoning);
      }
      if (typeof delta.content === "string" && delta.content.length > 0) {
        fullContent += delta.content;
        opts.callbacks.onDelta(delta.content);
      }
      if (Array.isArray(delta.tool_calls)) {
        (delta.tool_calls as Array<Record<string, unknown>>).forEach((rawTc, tcPos) => {
          if (!rawTc || typeof rawTc !== "object") return;
          const tcIndex = typeof rawTc.index === "number" ? rawTc.index : tcPos;
          const fn =
            rawTc.function && typeof rawTc.function === "object"
              ? (rawTc.function as Record<string, unknown>)
              : undefined;
          let existing = openAiToolCallsByIndex.get(tcIndex);
          if (!existing) {
            existing = { id: "", name: "", arguments: "" };
            openAiToolCallsByIndex.set(tcIndex, existing);
          }
          if (typeof rawTc.id === "string" && rawTc.id) {
            existing.id = rawTc.id;
          }
          if (fn) {
            if (typeof fn.name === "string" && fn.name) {
              existing.name = fn.name;
            }
            if (typeof fn.arguments === "string") {
              existing.arguments += fn.arguments;
            }
          }
        });
      }
      if (Array.isArray(delta.annotations)) {
        for (const rawAnn of delta.annotations as Array<Record<string, unknown>>) {
          if (!rawAnn || typeof rawAnn !== "object") continue;
          const nestedAnn =
            rawAnn.annotation && typeof rawAnn.annotation === "object"
              ? (rawAnn.annotation as Record<string, unknown>)
              : undefined;
          const annType =
            typeof rawAnn.type === "string" ? rawAnn.type : nestedAnn?.type;
          if (annType !== "url_citation") continue;
          addCitation(
            rawAnn.url ?? nestedAnn?.url,
            rawAnn.title ?? nestedAnn?.title,
            rawAnn.snippet ?? nestedAnn?.snippet
          );
        }
      }
    }
  };

  const feed = (chunkText: string) => {
    if (!chunkText) return;
    buffer += chunkText;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";
    for (const line of lines) {
      handleSseLine(line);
    }
  };

  const finish = (): StreamCompletionResult => {
    if (buffer.trim()) {
      handleSseLine(buffer);
      buffer = "";
    }

    let finalContent = fullContent;
    let finalThinking = fullThinking;

    // Extract inline <thinking>...</thinking> if a provider embedded thinking tags in text
    const inlineThinkMatch = finalContent.match(/^\s*<thinking>([\s\S]*?)<\/thinking>\s*/i);
    if (inlineThinkMatch) {
      finalThinking = [finalThinking, inlineThinkMatch[1].trim()].filter(Boolean).join("\n\n");
      finalContent = finalContent.slice(inlineThinkMatch[0].length);
    }

    const result: StreamCompletionResult = {
      content: finalContent,
      thinking: finalThinking,
      usage: hasUsage ? buildCurrentUsage() : undefined,
      generationId,
      providerName,
    };
    if (finishReason) {
      result.finishReason = finishReason;
    }
    const collectedToolCalls: ParsedToolCall[] =
      opts.protocol === "anthropic"
        ? Array.from(anthropicToolCallsByIndex.entries())
            .sort((a, b) => a[0] - b[0])
            .map(([, v]) => ({ ...v }))
        : opts.protocol === "gemini"
        ? geminiToolCalls.map((v) => ({ ...v }))
        : Array.from(openAiToolCallsByIndex.entries())
            .sort((a, b) => a[0] - b[0])
            .map(([, v]) => ({ ...v }));
    if (collectedToolCalls.length > 0) {
      result.toolCalls = collectedToolCalls;
    }
    if (citations.length > 0) {
      result.citations = [...citations];
    }
    return result;
  };

  return { feed, finish };
}

export function stripServerWebSearchFromBody(
  body: Record<string, unknown>,
  hasClientTools: boolean
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...body };
  delete next.plugins;
  delete next.enable_search;
  if (!hasClientTools && Array.isArray(next.tools)) {
    const filtered = (next.tools as Array<Record<string, unknown>>).filter(
      (t) =>
        t?.type !== "web_search_preview" &&
        t?.type !== "web_search" &&
        t?.type !== "web_search_20250305" &&
        !("googleSearch" in (t || {}))
    );
    if (filtered.length > 0) {
      next.tools = filtered;
    } else {
      delete next.tools;
    }
  }
  return next;
}

export async function streamChatCompletion(
  preset: ApiPreset,
  messages: AssembledPromptPreview["messages"],
  callbacks: StreamCallbacks,
  signal?: AbortSignal,
  options?: StreamCompletionOptions
): Promise<StreamCompletionResult> {
  if (presetNeedsApiKey(preset) && !preset.apiKey.trim()) {
    throw new Error("请先在右上角「设置 → API 与计费」中填入有效的 API Key（本地 Ollama 节点可留空）。");
  }

  const { url, headers } = resolveEndpoint(preset);
  const body = buildProviderRequestBody(preset, messages, true, options?.sessionId, {
    clientTools: options?.clientTools,
  });

  const parser = createSseStreamParser({
    protocol: preset.protocol,
    model: preset.model,
    priceTable: options?.priceTable,
    callbacks,
    geminiFlex: preset.enableGeminiFlex === true && presetSupportsGeminiFlex(preset),
  });

  try {
    await streamPostSSE(url, headers, body, parser.feed, signal, {
      sessionId: options?.sessionId,
      enablePromptCaching: preset.enablePromptCaching,
      cacheTtl: preset.cacheTtl,
    });
    return parser.finish();
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const hasClientTools = Boolean(options?.clientTools && options.clientTools.length > 0);
    const isWebSearchPolicyBlocked =
      !signal?.aborted &&
      preset.enableWebSearch === true &&
      /\bHTTP\s*403\b/i.test(errMsg) &&
      /web\s*search|search\s*provider|content\s*policy|plugins/i.test(errMsg);

    if (isWebSearchPolicyBlocked) {
      const strippedBody = stripServerWebSearchFromBody(body, hasClientTools);
      const retryParser = createSseStreamParser({
        protocol: preset.protocol,
        model: preset.model,
        priceTable: options?.priceTable,
        callbacks,
        geminiFlex: preset.enableGeminiFlex === true && presetSupportsGeminiFlex(preset),
      });
      await streamPostSSE(url, headers, strippedBody, retryParser.feed, signal, {
        sessionId: options?.sessionId,
        enablePromptCaching: preset.enablePromptCaching,
        cacheTtl: preset.cacheTtl,
      });
      return retryParser.finish();
    }

    const hasCompatSwitch =
      preset.enableWebSearch === true ||
      preset.enableGeminiFlex === true ||
      hasClientTools;
    const isRecoverableCompatError =
      !signal?.aborted &&
      /\bHTTP\s*(?:400|404)\b/i.test(errMsg) &&
      (preset.protocol === "openrouter" ||
        (preset.protocol === "openai" && hasCompatSwitch));

    if (!isRecoverableCompatError) {
      throw err;
    }

    // Automatic 1-shot compatibility fallback:
    // 1) Merge all system messages into one leading system block and merge consecutive same-role turns
    // 2) Drop optional reasoning / provider.only / sampling that triggered HTTP 400/404
    // 3) PRESERVE prompt caching (downgrading 1h ttl -> standard 5m ephemeral) unless the upstream error
    //    explicitly rejected cache_control, so we NEVER silently kill caching to 0%!
    const isCacheControlErr = /cache_control|ephemeral|prompt.?cach/i.test(errMsg);
    const keepFallbackCaching =
      preset.enablePromptCaching && /claude/i.test(preset.model) && !isCacheControlErr;

    const sysParts: string[] = [];
    const convTurns: Array<{ role: "user" | "assistant"; content: string }> = [];
    for (const m of messages) {
      const txt = m.content.trim();
      if (!txt) continue;
      if (m.role === "system") {
        sysParts.push(txt);
      } else {
        const turnRole: "user" | "assistant" =
          m.role === "assistant" ? "assistant" : "user";
        const prev = convTurns[convTurns.length - 1];
        if (prev && prev.role === turnRole) {
          prev.content += `\n\n${txt}`;
        } else {
          convTurns.push({ role: turnRole, content: txt });
        }
      }
    }
    if (convTurns.length === 0 || convTurns[0].role !== "user") {
      convTurns.unshift({ role: "user", content: "(Begin the roleplay scene.)" });
    }
    const cleanFallbackMessages: Array<Record<string, unknown>> = [];
    if (sysParts.length > 0) {
      const sysText = sysParts.join("\n\n");
      cleanFallbackMessages.push(
        keepFallbackCaching
          ? {
              role: "system",
              content: [
                {
                  type: "text",
                  text: sysText,
                  cache_control: { type: "ephemeral" },
                },
              ],
            }
          : { role: "system", content: sysText }
      );
    }
    convTurns.forEach((turn, idx) => {
      const isPenultimate = keepFallbackCaching && convTurns.length >= 2 && idx === convTurns.length - 2;
      cleanFallbackMessages.push(
        isPenultimate
          ? {
              role: turn.role,
              content: [
                {
                  type: "text",
                  text: turn.content,
                  cache_control: { type: "ephemeral" },
                },
              ],
            }
          : { role: turn.role, content: turn.content }
      );
    });

    const fallbackPreset: ApiPreset = {
      ...preset,
      openRouterPureLock: false,
      enablePromptCaching: keepFallbackCaching,
      cacheTtl: "5m",
      thinkingEffort: "off",
    };
    const fallbackBody: Record<string, unknown> = {
      model: preset.model.trim(),
      messages: cleanFallbackMessages,
      max_tokens: preset.maxTokens,
      stream: true,
      usage: { include: true },
    };
    if (options?.sessionId && options.sessionId.trim()) {
      fallbackBody.session_id = options.sessionId.trim().slice(0, 128);
    }
    if (!/claude/i.test(preset.model)) {
      fallbackBody.temperature = preset.temperature;
    }

    const fallbackParser = createSseStreamParser({
      protocol: fallbackPreset.protocol,
      model: fallbackPreset.model,
      priceTable: options?.priceTable,
      callbacks,
    });

    await streamPostSSE(url, headers, fallbackBody, fallbackParser.feed, signal, {
      sessionId: options?.sessionId,
      enablePromptCaching: keepFallbackCaching,
      cacheTtl: "5m",
    });
    return fallbackParser.finish();
  }
}

export async function streamChatCompletionWithTools(
  preset: ApiPreset,
  messages: AssembledPromptPreview["messages"],
  callbacks: StreamCallbacks,
  signal: AbortSignal | undefined,
  options: {
    sessionId?: string;
    priceTable?: ModelPriceEntry[];
    clientTools: Array<{
      type: "function";
      function: { name: string; description: string; parameters: Record<string, unknown> };
    }>;
    executeTool: (
      call: ParsedToolCall
    ) => Promise<{ text: string; summaryZh: string; ok?: boolean }>;
    maxRounds?: number;
    onToolActivity?: (a: ToolActivityRecord) => void;
  }
): Promise<StreamCompletionResult & { toolActivities: ToolActivityRecord[] }> {
  if (preset.protocol !== "openrouter" && preset.protocol !== "openai") {
    const single = await streamChatCompletion(preset, messages, callbacks, signal, {
      sessionId: options.sessionId,
      priceTable: options.priceTable,
    });
    return { ...single, toolActivities: [] };
  }

  const rawMaxRounds = options.maxRounds ?? 3;
  const maxRounds = Number.isFinite(rawMaxRounds)
    ? Math.max(0, Math.floor(rawMaxRounds))
    : 3;
  const workingMessages: AssembledPromptPreview["messages"] = [...messages];
  const toolActivities: ToolActivityRecord[] = [];
  const usages: Array<TokenUsage | undefined> = [];
  const allCitations: WebCitation[] = [];
  const citationUrlSet = new Set<string>();
  let accumulatedThinking = "";
  let toolRoundsExecuted = 0;
  let lastResult!: StreamCompletionResult;

  for (;;) {
    const result = await streamChatCompletion(preset, workingMessages, callbacks, signal, {
      sessionId: options.sessionId,
      priceTable: options.priceTable,
      clientTools: options.clientTools,
    });
    lastResult = result;
    usages.push(result.usage);
    accumulatedThinking += result.thinking || "";
    for (const cit of result.citations || []) {
      if (cit.url && !citationUrlSet.has(cit.url)) {
        citationUrlSet.add(cit.url);
        allCitations.push({ ...cit });
      }
    }

    const calls = result.toolCalls ?? [];
    if (calls.length === 0 || toolRoundsExecuted >= maxRounds) {
      break;
    }

    const roundOutcomes: Array<{ call: ParsedToolCall; text: string }> = [];
    for (const call of calls) {
      let text: string;
      let summary: string;
      let status: "ok" | "error";
      try {
        const outcome = await options.executeTool(call);
        text = outcome?.text ?? "";
        summary = outcome?.summaryZh || text;
        status = outcome?.ok === false ? "error" : "ok";
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        text = `工具执行失败：${errMsg}`;
        summary = text;
        status = "error";
      }
      const activity: ToolActivityRecord = {
        name: call.name,
        label: call.name,
        status,
        summary,
      };
      toolActivities.push(activity);
      options.onToolActivity?.(activity);
      roundOutcomes.push({ call, text });
    }

    workingMessages.push({
      role: "assistant",
      content: result.content || "",
      toolCalls: calls.map((c) => ({
        id: c.id,
        type: "function" as const,
        name: c.name,
        arguments: c.arguments,
      })),
    });
    for (const outcomeItem of roundOutcomes) {
      workingMessages.push({
        role: "tool",
        content: outcomeItem.text,
        toolCallId: outcomeItem.call.id,
      });
    }
    toolRoundsExecuted++;
  }

  return {
    ...lastResult,
    content: lastResult.content,
    thinking: accumulatedThinking,
    usage: mergeTokenUsages(usages, options.priceTable),
    citations: allCitations.length > 0 ? [...allCitations] : undefined,
    toolCalls: lastResult.toolCalls,
    finishReason: lastResult.finishReason,
    toolActivities,
  };
}

/**
 * Silent post-stream exact billing & provider reconciliation via /api/openrouter/generation/:id.
 */
export async function reconcileOpenRouterGeneration(
  generationId: string,
  apiKey: string,
  existingUsage: TokenUsage | undefined,
  model: string,
  priceTable?: ModelPriceEntry[]
): Promise<TokenUsage | null> {
  const gen = await fetchOpenRouterGeneration(generationId, apiKey);
  if (!gen) return null;

  const hasAnyUsefulData =
    gen.totalCostUsd !== undefined ||
    gen.nativeTokensPrompt !== undefined ||
    gen.nativeTokensCompletion !== undefined ||
    gen.nativeTokensCached !== undefined ||
    Boolean(gen.providerName);

  if (!hasAnyUsefulData) return null;

  return normalizeTokenUsage(
    {
      promptTokens:
        gen.nativeTokensPrompt ??
        existingUsage?.promptTokens ??
        existingUsage?.inputTokens ??
        0,
      cachedTokens:
        gen.nativeTokensCached ??
        existingUsage?.cachedTokens ??
        existingUsage?.cacheReadTokens ??
        0,
      cacheWriteTokens:
        gen.nativeTokensCacheWrite ??
        existingUsage?.cacheWriteTokens ??
        existingUsage?.cacheCreationTokens ??
        0,
      completionTokens:
        gen.nativeTokensCompletion ??
        existingUsage?.completionTokens ??
        existingUsage?.outputTokens ??
        0,
      costUsd:
        gen.totalCostUsd !== undefined ? gen.totalCostUsd : existingUsage?.costUsd,
      isEstimatedCost:
        gen.totalCostUsd !== undefined ? false : existingUsage?.isEstimatedCost,
      providerName: gen.providerName || existingUsage?.providerName,
      generationId: gen.id || generationId,
      model: gen.model || existingUsage?.model || model,
    },
    { model: gen.model || model, priceTable }
  );
}

/**
 * Resolves the most accurate TokenUsage for auxiliary AI tools (polish, persona gen, migration, rewrite):
 * uses SSE usage immediately, reconciles exact OpenRouter USD cost when generationId is available,
 * and falls back to local token + price-table estimation if the upstream provider omitted SSE usage.
 */
export async function resolveToolUsageWithReconcile(
  preset: ApiPreset,
  res: StreamCompletionResult,
  priceTable?: ModelPriceEntry[],
  fallbackPromptText?: string
): Promise<TokenUsage | undefined> {
  let finalUsage = res.usage;
  if (
    preset.protocol === "openrouter" &&
    res.generationId &&
    preset.apiKey.trim()
  ) {
    try {
      const exact = await reconcileOpenRouterGeneration(
        res.generationId,
        preset.apiKey,
        res.usage,
        preset.model,
        priceTable
      );
      if (exact) finalUsage = exact;
    } catch {
      // keep SSE / estimated usage on network hiccup
    }
  }
  if (!finalUsage) {
    const estPrompt = fallbackPromptText ? estimateTokensRough(fallbackPromptText) : 0;
    const estCompletion = estimateTokensRough(
      `${res.content || ""}\n${res.thinking || ""}`.trim()
    );
    if (estPrompt > 0 || estCompletion > 0) {
      finalUsage = normalizeTokenUsage(
        {
          promptTokens: estPrompt,
          cachedTokens: 0,
          cacheWriteTokens: 0,
          completionTokens: estCompletion,
          isEstimatedCost: true,
          providerName: res.providerName,
          generationId: res.generationId,
          model: preset.model,
        },
        { model: preset.model, priceTable }
      );
    }
  }
  return finalUsage;
}

/**
 * Helper for AI literary Chinese translation with exact usage/cost reporting.
 */
export async function translateTextToLiteraryChineseWithUsage(
  preset: ApiPreset,
  text: string,
  kind: "greeting" | "summary",
  signal?: AbortSignal,
  priceTable?: ModelPriceEntry[]
): Promise<{ content: string; usage?: TokenUsage }> {
  const systemInstruction =
    kind === "greeting"
      ? "你是顶级中文互动小说译者。将用户提供的英文角色卡开场白润色翻译为地道流畅、富有画面感与情绪张力的简体中文小说开场白。要求：1）保留所有专有名词的优雅译法以及原文本中的 XML/HTML 状态标签（如 <hidden_state>）和宏变量（如 {{user}}）；2）严禁出现欧式翻译腔与生硬直译；3）只输出译文正文，不要加任何解释或前后缀。"
      : "你是中文剧情向角色卡导览编辑。请用简洁清晰的简体中文（120-200字以内）概括下面这张英文角色卡的世界观、角色定位与核心剧情看点，方便玩家快速挑卡。不要加废话。";

  let output = "";
  const runPreset: ApiPreset = {
    ...preset,
    thinkingEffort: "off",
    enablePromptCaching: false,
    maxTokens: kind === "greeting" ? Math.max(1800, preset.maxTokens) : 512,
  };
  const result = await streamChatCompletion(
    runPreset,
    [
      { role: "system", content: systemInstruction },
      { role: "user", content: text },
    ],
    {
      onDelta: (d) => {
        output += d;
      },
      onThinkingDelta: () => {},
    },
    signal,
    { priceTable }
  );

  const usage = await resolveToolUsageWithReconcile(
    runPreset,
    result,
    priceTable,
    `${systemInstruction}\n${text}`
  );
  return { content: (result.content || output).trim(), usage };
}

/**
 * Helper for AI literary Chinese translation (used for alternate greetings & Discover summary translation).
 */
export async function translateTextToLiteraryChinese(
  preset: ApiPreset,
  text: string,
  kind: "greeting" | "summary",
  signal?: AbortSignal
): Promise<string> {
  const res = await translateTextToLiteraryChineseWithUsage(preset, text, kind, signal);
  return res.content;
}

/**
 * Targeted inline AI rewrite for a single Context Preview block (card field, lorebook, persona, history turn, etc.).
 */
export async function rewriteContextSnippetWithAi(params: {
  apiPreset: ApiPreset;
  sectionLabel: string;
  originalText: string;
  instruction: string;
  priceTable?: ModelPriceEntry[];
  onDelta?: (fullText: string) => void;
  signal?: AbortSignal;
}): Promise<{ content: string; usage?: TokenUsage }> {
  const { apiPreset, sectionLabel, originalText, instruction, priceTable, onDelta, signal } =
    params;

  const runPreset: ApiPreset = {
    ...apiPreset,
    thinkingEffort: "off",
    enablePromptCaching: false,
    maxTokens: Math.max(2048, Math.min(12000, apiPreset.maxTokens || 4096)),
  };

  const sysPrompt = `你是 Atelier Tavern 的上下文精修编辑助手。用户正在查看当前对话上下文中的「${sectionLabel}」并希望按其要求局部改写。
严格要求：
1. 严格按照用户的修改指令调整指定部分，未要求改动的核心设定、专有名词、宏变量（如 {{char}} / {{user}}）和格式标签（如 <!-- --> / <hidden_state>）尽量完整保留。
2. 直接输出修改后的完整正文，严禁添加“好的，已为您修改如下：”等任何解释、开场白、结束语或多余 Markdown 代码块包裹。`;

  const userPrompt = `【用户修改指令】
${instruction.trim()}

【当前原文（${sectionLabel}）】
${originalText}`;

  let acc = "";
  const result = await streamChatCompletion(
    runPreset,
    [
      { role: "system", content: sysPrompt },
      { role: "user", content: userPrompt },
    ],
    {
      onDelta: (d) => {
        acc += d;
        onDelta?.(acc);
      },
      onThinkingDelta: () => {},
    },
    signal,
    { priceTable }
  );

  const usage = await resolveToolUsageWithReconcile(
    runPreset,
    result,
    priceTable,
    `${sysPrompt}\n${userPrompt}`
  );
  return { content: (result.content || acc).trim(), usage };
}
