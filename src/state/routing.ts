import { streamChatCompletion } from "../engine/llm-client";
import { resolveArchiveApiPreset } from "../engine/memory-engine";
import { allowedRouteModels, buildJudgePrompt, resolveRouteDecision } from "../engine/model-router";
import type { ApiPreset, ChatMessage } from "../types/models";
import { activeText, findLast, type FullSettings } from "./selectors";

export interface Routed {
  preset: ApiPreset;
  route?: { model: string; reason: string };
}

const JUDGE_TIMEOUT_MS = 6000;

/** Lets the small model read the scene. Null when it can't answer in time. */
async function askJudge(preset: ApiPreset, prompt: string, sessionId: string, set: FullSettings): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), JUDGE_TIMEOUT_MS);
  let text = "";
  try {
    const result = await streamChatCompletion(
      {
        ...resolveArchiveApiPreset(preset, set.smallModelConfig),
        thinkingEffort: "off",
        enablePromptCaching: false,
        enableWebSearch: false,
        enableToolCalling: false,
        maxTokens: 160,
      },
      [{ role: "user", content: prompt }],
      { onDelta: (d) => void (text += d), onThinkingDelta: () => {} },
      controller.signal,
      { sessionId, priceTable: set.modelPriceTable }
    );
    return result.content || text;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Chooses the model for this turn within the budget. Local rules decide when the
 * small model doesn't, and the chosen connection stays when nothing can be decided.
 */
export async function routeModel(
  preset: ApiPreset,
  history: readonly ChatMessage[],
  sessionId: string,
  set: FullSettings
): Promise<Routed> {
  if (!set.smartRoutingEnabled) return { preset };
  try {
    const budget = set.smartRoutingBudget;
    const input = {
      userText: activeText(findLast(history, (m) => m.role === "user")),
      recentAssistantText: activeText(findLast(history, (m) => m.role === "assistant")).slice(0, 600),
      contentRating: set.contentRating,
      intimacyPacing: set.intimacyPacing,
    };
    const judgeText =
      set.smartRoutingJudge === "small_model"
        ? await askJudge(
            preset,
            buildJudgePrompt({ ...input, budget, allowedModels: allowedRouteModels(preset, budget) }),
            sessionId,
            set
          )
        : null;
    const { preset: routed, decision } = resolveRouteDecision({ preset, budget, input, judgeText });
    return {
      preset: routed,
      route: decision.modelId ? { model: decision.modelId, reason: decision.reasonZh } : undefined,
    };
  } catch {
    return { preset };
  }
}
