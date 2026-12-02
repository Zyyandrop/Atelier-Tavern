import React from "react";
import { Coins } from "lucide-react";
import type { CurrencyRates, DisplayCurrency, TokenUsage } from "../types/models";
import { formatMoney } from "../engine/billing";

interface AiUsageBadgeProps {
  usage?: TokenUsage | null;
  currency?: DisplayCurrency;
  rates?: CurrencyRates;
  label?: string;
  passes?: number;
  compact?: boolean;
}

function formatTok(n: number): string {
  if (!n || n <= 0) return "0";
  if (n >= 10000) return `${(n / 1000).toFixed(1)}k`;
  return n.toLocaleString();
}

export const AiUsageBadge: React.FC<AiUsageBadgeProps> = ({
  usage,
  currency = "CNY",
  rates,
  label = "本次 AI 消耗",
  passes,
  compact = false,
}) => {
  if (!usage) return null;
  const promptTok = usage.promptTokens || usage.inputTokens || 0;
  const compTok = usage.completionTokens || usage.outputTokens || 0;
  const cachedTok = usage.cachedTokens || usage.cacheReadTokens || 0;
  const totalTok = promptTok + compTok;
  if (totalTok <= 0 && !usage.costUsd) return null;

  const isFreeLocal =
    !usage.costUsd && /ollama|lmstudio|local/i.test(usage.providerName || usage.model || "");
  const formattedCost = isFreeLocal
    ? "免费 (本地)"
    : formatMoney(usage.costUsd || 0, currency, rates, {
        estimated: usage.isEstimatedCost,
      });
  const usdHint =
    !isFreeLocal && currency !== "USD" && (usage.costUsd || 0) > 0
      ? ` ($${(usage.costUsd || 0).toFixed(4)})`
      : "";
  const shortModel = (usage.model || "").split("/").pop() || "";

  if (compact) {
    return (
      <span
        data-ai-usage-badge="true"
        className="inline-flex items-center flex-wrap gap-1.5 px-2 py-0.5 rounded-full border text-[10px] tabular-nums"
        style={{
          background: "var(--surface-2)",
          borderColor: "var(--border)",
          color: "var(--text-2)",
        }}
        title={`${shortModel ? `模型: ${usage.model} · ` : ""}输入 ${promptTok} / 输出 ${compTok}${
          cachedTok > 0 ? ` / 缓存命中 ${cachedTok}` : ""
        }${usdHint}`}
      >
        <Coins className="w-3 h-3 shrink-0" style={{ color: "var(--warn)" }} />
        <span>
          入 {formatTok(promptTok)} · 出 {formatTok(compTok)}
          {cachedTok > 0 ? ` · 缓 ${formatTok(cachedTok)}` : ""}
        </span>
        <span className="font-semibold" style={{ color: "var(--accent)" }}>
          {formattedCost}
        </span>
        {!isFreeLocal && (
          <span style={{ color: "var(--muted)" }}>
            {usage.isEstimatedCost ? "估" : "实账"}
          </span>
        )}
      </span>
    );
  }

  return (
    <div
      data-ai-usage-badge="true"
      className="px-2.5 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-[11px]"
      style={{
        background: "var(--surface)",
        borderColor: "var(--accent-border)",
      }}
    >
      <div className="flex items-center flex-wrap gap-1.5 min-w-0">
        <Coins className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--warn)" }} />
        <span className="font-semibold">
          {label}
          {passes && passes > 1 ? `（共 ${passes} 轮）` : ""}
        </span>
        {shortModel && (
          <span
            className="px-1.5 py-0.5 rounded-md text-[10px] font-mono truncate max-w-[160px]"
            style={{ background: "var(--surface-2)", color: "var(--text-2)" }}
          >
            {shortModel}
          </span>
        )}
      </div>
      <div className="flex items-center flex-wrap gap-2 tabular-nums">
        <span style={{ color: "var(--text-2)" }}>
          输入 <strong>{formatTok(promptTok)}</strong> · 输出{" "}
          <strong>{formatTok(compTok)}</strong>
          {cachedTok > 0 && (
            <>
              {" "}
              · 缓存 <strong>{formatTok(cachedTok)}</strong>
            </>
          )}
        </span>
        <span
          className="px-2 py-0.5 rounded-full font-semibold"
          style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
        >
          {formattedCost}
          {usdHint}
          {!isFreeLocal ? (usage.isEstimatedCost ? " · 估算" : " · 实账") : ""}
        </span>
      </div>
    </div>
  );
};
