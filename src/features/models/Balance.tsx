import { useEffect } from "react";
import { ArrowUpRight, RotateCw } from "lucide-react";
import { formatMoney, isOpenRouterPreset, resolveProviderBillingInfo } from "../../engine/billing";
import { refreshCredits } from "../../state/data";
import { selectApiPreset, selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import { cx, IconButton, useUiLanguage } from "../../ui";

const LOW_USD = 1;

/** Asks for the balance when shown and when the key changes, not more often. */
function useCredits() {
  const preset = useStore(selectApiPreset);
  const credits = useStore((s) => s.credits);
  const loading = useStore((s) => s.creditsLoading);
  const key = isOpenRouterPreset(preset) ? preset?.apiKey.trim() : undefined;
  useEffect(() => void refreshCredits(), [preset?.id, key]);
  return { credits, loading, known: Boolean(key) };
}

/** What is left with the service in use, and the way to add to it. Empty when there is nothing to say. */
export function Balance() {
  const { t } = useUiLanguage();
  const preset = useStore(selectApiPreset);
  const { displayCurrency, currencyRates } = useStore(selectSettings);
  const { credits, loading, known } = useCredits();
  const billing = resolveProviderBillingInfo(preset);
  if (!known && !billing) return null;
  const low = credits !== null && credits.remainingUsd < LOW_USD;
  return (
    <div className="balance">
      {known && (
        <span className={cx("balance-sum", low && "is-low")}>
          {credits
            ? t("余额 ", "Balance ") + formatMoney(credits.remainingUsd, displayCurrency, currencyRates, { compact: true })
            : loading
              ? t("正在查余额…", "Checking the balance…")
              : t("没查到余额", "No balance available")}
          {low && t("，快用完了", ", running low")}
        </span>
      )}
      {known && (
        <IconButton size="small" label={t("再查一次余额", "Check again")} disabled={loading} onClick={() => void refreshCredits()}>
          {loading ? <span className="spinner" aria-hidden /> : <RotateCw />}
        </IconButton>
      )}
      {billing && (
        <a className="ext-link" href={billing.url} target="_blank" rel="noopener noreferrer">
          {t("去充值", "Add credit")}
          <ArrowUpRight aria-hidden />
        </a>
      )}
    </div>
  );
}
