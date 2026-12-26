import { useEffect, useState } from "react";
import { db } from "../../db/database";
import { DEFAULT_CURRENCY_RATES, formatMoney } from "../../engine/billing";
import { useFeature } from "../../modes/features";
import { updateSettings } from "../../state/data";
import { selectSettings } from "../../state/selectors";
import { useStore } from "../../state/store";
import type { DisplayCurrency } from "../../types/models";
import { Button, Field, List, NumberInput, Section, Segmented, Switch, useFieldId, useUiLanguage } from "../../ui";
import { Balance, openModels } from "../models";
import { LinkRow } from "./LinkRow";
import { PriceTable } from "./PriceTable";

const DAY = 86_400_000;

/** What all replies on this device have cost, as far as it is known. */
function useSpent() {
  const [spent, setSpent] = useState<{ month: number; all: number; replies: number } | null>(null);
  useEffect(() => {
    let active = true;
    const sum = { month: 0, all: 0, replies: 0 };
    const since = Date.now() - 30 * DAY;
    void db.messages
      .each(({ role, swipes }) => {
        if (role !== "assistant") return;
        for (const { usage, createdAt } of swipes) {
          if (usage?.costUsd === undefined) continue;
          sum.replies++;
          sum.all += usage.costUsd;
          if (createdAt >= since) sum.month += usage.costUsd;
        }
      })
      .then(() => active && setSpent(sum));
    return () => void (active = false);
  }, []);
  return spent;
}

export function CostPage() {
  const { t, language } = useUiLanguage();
  const set = useStore(selectSettings);
  const spent = useSpent();
  const prices = useFeature("settings.prices");
  const rateId = useFieldId();
  const { displayCurrency: currency, currencyRates: rates } = set;
  const money = (usd: number) => formatMoney(usd, currency, rates, { compact: true });
  return (
    <>
      <Section title={t("花了多少", "What you have spent")}>
        <dl className="spent">
          <div><dt>{t("最近 30 天", "Last 30 days")}</dt><dd>{spent ? money(spent.month) : "…"}</dd></div>
          <div><dt>{t("一共", "Altogether")}</dt><dd>{spent ? money(spent.all) : "…"}</dd></div>
        </dl>
        <p className="field-help">
          {spent && t(`${spent.replies.toLocaleString(language)} 条回复，不算已经删掉的对话。`, `${spent.replies.toLocaleString(language)} replies, without the chats you deleted. `)}
          {t("有的服务不报价钱，那部分是估算。", "Some services tell no price; those are estimates.")}
        </p>
        <Balance />
      </Section>
      <Section title={t("怎么显示", "How it is shown")}>
        <div className="settings-fields">
          <Field label={t("货币", "Currency")}>
            <Segmented<DisplayCurrency>
              label={t("货币", "Currency")}
              value={currency}
              options={[
                { value: "CNY", label: t("人民币 ¥", "Yuan ¥") },
                { value: "EUR", label: t("欧元 €", "Euro €") },
                { value: "USD", label: t("美元 $", "Dollar $") },
              ]}
              onChange={(next) => void updateSettings({ displayCurrency: next })}
            />
          </Field>
          {currency !== "USD" && (
            <Field
              label={t("汇率", "Exchange rate")}
              htmlFor={rateId}
              help={t("服务都按美元收费，这里换算成你的货币。不会自己更新。", "Services charge in dollars. This turns them into your currency. It does not update by itself.")}
              action={rates[currency] !== DEFAULT_CURRENCY_RATES[currency] && (
                <Button kind="plain" size="small" onClick={() => void updateSettings({ currencyRates: { ...rates, [currency]: DEFAULT_CURRENCY_RATES[currency] } })}>
                  {t("恢复默认", "Reset")}
                </Button>
              )}
            >
              <div className="rate">
                <span>1 USD =</span>
                <NumberInput
                  id={rateId}
                  value={rates[currency]}
                  min={0.0001}
                  step={0.01}
                  onChange={(rate) => rate && void updateSettings({ currencyRates: { ...rates, [currency]: rate } })}
                />
                <span>{currency}</span>
              </div>
            </Field>
          )}
          <Switch
            label={t("每条回复下面显示费用", "Show the cost below each reply")}
            checked={set.showMessageCostBar}
            onChange={(on) => void updateSettings({ showMessageCostBar: on })}
          />
        </div>
      </Section>
      <Section title={t("少花一点", "Spending less")}>
        <List>
          <LinkRow
            title={t("智能分流", "Smart routing")}
            text={t("平常的场景用便宜的模型", "A cheap model for everyday scenes")}
            value={set.smartRoutingEnabled
              ? { low: t("预算：省", "budget: low"), mid: t("预算：适中", "budget: medium"), high: t("预算：不省", "budget: high") }[set.smartRoutingBudget]
              : t("关", "off")}
            onClick={() => openModels("model")}
          />
        </List>
        <p className="field-help">
          {set.autopilot.maxCostUsd > 0
            ? t(`自动续写一次最多花 ${money(set.autopilot.maxCostUsd)}，在对话里点「换做法」可以改。`, `Autoplay stops at ${money(set.autopilot.maxCostUsd)} a run. “Change” in its bar in a chat sets another limit.`)
            : t("自动续写还没有费用上限，在对话里点「换做法」可以设一个。", "Autoplay has no spending limit yet. “Change” in its bar in a chat sets one.")}
        </p>
      </Section>
      {prices && <PriceTable />}
    </>
  );
}
