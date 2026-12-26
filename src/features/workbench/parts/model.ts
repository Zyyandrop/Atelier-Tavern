import { formatMoney } from "../../../engine/billing";
import { presetNeedsApiKey } from "../../../engine/provider-catalog";
import { selectApiPreset, selectSettings } from "../../../state/selectors";
import { getState } from "../../../state/store";
import type { ApiPreset, TokenUsage } from "../../../types/models";
import { getLanguage, tr } from "../../../ui";

export const noKeyText = () =>
  tr("还没有填 API Key。先在「设置 · 接口」里填好。", "No API key yet. Add one under Settings, Connection.");

/** The connection in use, or null when it can't answer because its key is missing. */
export function readyApiPreset(): ApiPreset | null {
  const preset = selectApiPreset(getState());
  return !preset || (presetNeedsApiKey(preset) && !preset.apiKey.trim()) ? null : preset;
}

export const count = (n: number): string => Math.round(n).toLocaleString(getLanguage());

/** What a request took: "用了 5,210 tokens · ~€0.004". Empty when nothing is known. */
export function usageText(usage: TokenUsage | null | undefined): string {
  if (!usage) return "";
  const tokens = (usage.promptTokens || 0) + (usage.completionTokens || 0);
  if (!tokens && !usage.costUsd) return "";
  const { displayCurrency, currencyRates } = selectSettings(getState());
  const local = !usage.costUsd && /ollama|lmstudio|local/i.test(usage.providerName || usage.model || "");
  const cost = local
    ? tr("本地免费", "free, local")
    : formatMoney(usage.costUsd || 0, displayCurrency, currencyRates, { estimated: usage.isEstimatedCost });
  return tr(`用了 ${count(tokens)} tokens · ${cost}`, `${count(tokens)} tokens · ${cost}`);
}
