import { useEffect } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { formatTokenCount, isOpenRouterPreset, resolveProviderBillingInfo } from "../../../engine/billing";
import { refreshCredits } from "../../../state/data";
import { openSettings } from "../../../state/navigation";
import { selectApiPreset, selectSettings } from "../../../state/selectors";
import { useStore } from "../../../state/store";
import { Button, IconButton, Section, Sheet, useUiLanguage } from "../../../ui";
import { costsOf, selectMoney } from "../room";

const LOW_USD = 1;

/** What this chat has cost, and what is left. */
export function CostSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, language } = useUiLanguage();
  const messages = useStore((s) => s.messages);
  const { modelPriceTable } = useStore(selectSettings);
  const preset = useStore(selectApiPreset);
  const credits = useStore((s) => s.credits);
  const loading = useStore((s) => s.creditsLoading);
  const money = useStore(selectMoney);
  const costs = costsOf(messages, modelPriceTable);
  const billing = preset && resolveProviderBillingInfo(preset);
  const knowsBalance = Boolean(preset && isOpenRouterPreset(preset) && preset.apiKey.trim());
  const low = knowsBalance && credits && credits.remainingUsd < LOW_USD;
  const providers = Object.entries(costs.providerCounts).sort((a, b) => b[1] - a[1]);
  const count = (n: number) => n.toLocaleString(language);

  useEffect(() => {
    if (open && knowsBalance) void refreshCredits();
  }, [open, knowsBalance]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("这段对话的费用", "Costs of this chat")}
      footer={
        <Button onClick={() => {
          onClose();
          void openSettings("cost");
        }}>
          {t("货币与单价", "Currency and prices")}
        </Button>
      }
    >
      <p className="cost-total">
        <strong className="figure">{money(costs.totalCostUsd, costs.hasEstimated)}</strong>
        <span>
          {costs.turns
            ? t(`共 ${count(costs.turns)} 次回复，重写过的也算在内`, `${count(costs.turns)} replies, with every rewritten version`)
            : t("还没有产生费用", "Nothing spent yet")}
        </span>
      </p>
      {costs.turns > 0 && (
        <dl className="facts">
          <div><dt>{t("平均每次", "Per reply")}</dt><dd className="figure">{money(costs.totalCostUsd / costs.turns, costs.hasEstimated)}</dd></div>
          <div><dt>{t("输入", "Input")}</dt><dd className="figure">{formatTokenCount(costs.totalPromptTokens)}</dd></div>
          <div><dt>{t("输出", "Output")}</dt><dd className="figure">{formatTokenCount(costs.totalCompletionTokens)}</dd></div>
          <div><dt>{t("来自缓存", "From the cache")}</dt><dd className="figure">{costs.cacheHitRatePct}%</dd></div>
          {costs.estimatedSavedPct > 0 && (
            <div><dt>{t("缓存省下的输入费", "Input saved by the cache")}</dt><dd className="figure">{costs.estimatedSavedPct}%</dd></div>
          )}
        </dl>
      )}
      {costs.turns > 0 && (
        <p className="field-help">
          {costs.allEstimated ? t("按本机的价格表估算。", "Estimated from the price table on this device.")
            : costs.hasEstimated ? t("有一部分是按本机的价格表估算的。", "Partly estimated from the price table on this device.")
              : t("接口报来的实际费用。", "The actual costs, as the provider reports them.")}
        </p>
      )}
      {providers.length > 0 && (
        <Section title={t("由谁处理", "Handled by")}>
          <dl className="facts">
            {providers.map(([name, times]) => (
              <div key={name}><dt>{name}</dt><dd className="figure">{t(`${count(times)} 次`, `${count(times)}×`)}</dd></div>
            ))}
          </dl>
        </Section>
      )}
      {billing && (
        <Section title={t("账户", "Account")}>
          <div className="cost-account">
            <p>
              <span>{billing.providerLabel}</span>
              {knowsBalance && (
                <span className={low ? "turn-failed" : "turn-quiet"}>
                  {credits
                    ? t(`还剩 ${money(credits.remainingUsd)}${low ? "，快用完了" : ""}`, `${money(credits.remainingUsd)} left${low ? ", running low" : ""}`)
                    : loading ? t("正在查余额…", "Checking the balance…") : t("没有查到余额", "The balance is unknown")}
                </span>
              )}
            </p>
            {knowsBalance && (
              <IconButton size="small" label={t("刷新余额", "Refresh the balance")} disabled={loading} onClick={() => void refreshCredits()}>
                <RefreshCw />
              </IconButton>
            )}
            <a className="btn btn-quiet btn-small" href={billing.url} target="_blank" rel="noopener noreferrer">
              {t("去充值", "Top up")}<ArrowUpRight aria-hidden />
            </a>
          </div>
        </Section>
      )}
    </Sheet>
  );
}
