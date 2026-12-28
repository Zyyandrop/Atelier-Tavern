import { detectProviderTemplate, presetSupportsGeminiFlex, type ProviderModelItem } from "../../engine/provider-catalog";
import { convertUsd, currencySymbol, estimateCostUsd, formatMoney, matchModelPrice } from "../../engine/billing";
import { selectSettings } from "../../state/selectors";
import { derive, useStore } from "../../state/store";
import type { ApiPreset, ModelPriceEntry } from "../../types/models";
import { tr } from "../../ui";

/** The price of a model, if the table has one. Without this check the engine guesses. */
export function knownPrice(model: string, table: ModelPriceEntry[]): ModelPriceEntry | null {
  const price = matchModelPrice(model, table);
  const pattern = price.pattern.trim().toLowerCase();
  return pattern && model.toLowerCase().includes(pattern) ? price : null;
}

/** A turn of a story that has been going on for a while. */
const TYPICAL = { promptTokens: 6000, cachedTokens: 0, cacheWriteTokens: 0, completionTokens: 900 };

/** What a turn takes in the open chat, or a typical one. */
const selectTurn = derive([(s) => s.messages], (messages) => {
  for (let i = messages.length - 1; i >= 0; i--) {
    const { swipes, activeSwipeIndex } = messages[i];
    const usage = (swipes[activeSwipeIndex] ?? swipes[0])?.usage;
    if (usage?.promptTokens && usage.completionTokens) {
      return { ...TYPICAL, promptTokens: usage.promptTokens, completionTokens: usage.completionTokens };
    }
  }
  return TYPICAL;
});

const COST_WORDS: ReadonlyArray<[RegExp, () => string]> = [
  [/免费/, () => tr("免费", "free")],
  [/包月/, () => tr("包月套餐里可用", "included in a monthly plan")],
  [/旗舰|高档/, () => tr("贵", "expensive")],
  [/中高/, () => tr("偏贵", "rather expensive")],
  [/中档/, () => tr("价格中等", "mid-priced")],
  [/白菜|超省|超实惠/, () => tr("很便宜", "very cheap")],
  [/实惠|亲民|性价比/, () => tr("便宜", "cheap")],
];

/** Says in plain words what a reply of a model costs. Empty when nobody knows. */
export function useReplyCost(preset: ApiPreset | null): (model: ProviderModelItem) => string {
  const { modelPriceTable, displayCurrency, currencyRates } = useStore(selectSettings);
  const turn = useStore(selectTurn);
  const local = detectProviderTemplate(preset)?.region === "local";
  return (model) => {
    if (local) return tr("免费", "free");
    const price = knownPrice(model.id, modelPriceTable);
    if (!price) return COST_WORDS.find(([hint]) => hint.test(model.costHint))?.[1]() ?? "";
    const rawUsd = estimateCostUsd(turn, model.id, modelPriceTable);
    const flexActive = Boolean(preset?.enableGeminiFlex) && presetSupportsGeminiFlex(preset ? { ...preset, model: model.id } : null);
    const usd = flexActive ? rawUsd * 0.5 : rawUsd;
    const least = convertUsd(usd, displayCurrency, currencyRates) < 0.01;
    if (least) {
      const cent = `${currencySymbol(displayCurrency)}0.01`;
      return tr(`每条不到 ${cent}`, `under ${cent} a reply`);
    }
    const money = formatMoney(usd, displayCurrency, currencyRates, { compact: true });
    return flexActive
      ? tr(`每条约 ${money}（Flex 半价）`, `about ${money} (Flex)`)
      : tr(`每条约 ${money}`, `about ${money} a reply`);
  };
}
