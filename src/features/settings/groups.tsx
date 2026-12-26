import { BookA, Coins, DatabaseBackup, Feather, Info, Palette, Plug, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { currencySymbol, formatMoney, isOpenRouterPreset } from "../../engine/billing";
import { presetNeedsApiKey } from "../../engine/provider-catalog";
import { lookOf } from "../../looks";
import { isShown, MODES, useMode, type Feature } from "../../modes/features";
import { selectApiPreset, selectReading, selectSettings } from "../../state/selectors";
import { useStore, type SettingsTab } from "../../state/store";
import type { UiMode } from "../../types/models";
import { getLanguage, tr } from "../../ui";
import { APP_VERSION } from "../../version";
import { memoryLabel } from "../models";
import { lastBackup } from "./backup";
import { modelName } from "./services";

export interface Group {
  id: SettingsTab;
  name: () => string;
  icon: ReactNode;
  feature?: Feature;
}

export const GROUPS: readonly Group[] = [
  { id: "look", name: () => tr("外观和模式", "Look and mode"), icon: <Palette /> },
  { id: "api", name: () => tr("连接", "Connection"), icon: <Plug /> },
  { id: "reading", name: () => tr("阅读", "Reading"), icon: <BookA /> },
  { id: "chat", name: () => tr("故事", "Story"), icon: <Feather />, feature: "settings.story" },
  { id: "cost", name: () => tr("费用", "Costs"), icon: <Coins />, feature: "settings.costs" },
  { id: "filter", name: () => tr("工坊过滤", "Workshop filter"), icon: <ShieldCheck />, feature: "settings.filter" },
  { id: "backup", name: () => tr("备份", "Backup"), icon: <DatabaseBackup /> },
  { id: "about", name: () => tr("关于", "About"), icon: <Info /> },
];

export const groupsFor = (mode: UiMode): Group[] => GROUPS.filter((g) => !g.feature || isShown(g.feature, mode));

/** The group to show. The mode may hide the one that was open. */
export function useOpenGroup(): Group {
  const mode = useMode();
  const tab = useStore((s) => s.settingsTab);
  const shown = groupsFor(mode);
  return shown.find((g) => g.id === tab) ?? shown.find((g) => g.id === (tab === "cost" ? "api" : "look")) ?? GROUPS[0];
}

export const readingFonts = () => [
  { value: "serif" as const, label: tr("宋体", "Serif") },
  { value: "wenkai" as const, label: tr("楷体", "Kai") },
  { value: "sans" as const, label: tr("黑体", "Sans") },
];
export const readingSizes = () => [
  { value: 16 as const, label: tr("小", "Small") },
  { value: 17 as const, label: tr("中", "Medium") },
  { value: 18.5 as const, label: tr("大", "Large") },
  { value: 20 as const, label: tr("特大", "Largest") },
];
const labelOf = (options: ReadonlyArray<{ value: unknown; label: string }>, value: unknown) =>
  options.find((o) => o.value === value)?.label ?? "";

/** What each group is set to, in one line, so that one often needs not go in. */
export function useGroupValues(): Record<SettingsTab, { text: string; warn?: boolean }> {
  const set = useStore(selectSettings);
  const reading = useStore(selectReading);
  const preset = useStore(selectApiPreset);
  const credits = useStore((s) => s.credits);
  const noKey = !preset || (presetNeedsApiKey(preset) && !preset.apiKey.trim());
  const saved = lastBackup();
  const join = (...parts: Array<string | false | undefined>) => parts.filter(Boolean).join(" · ");
  return {
    look: {
      text: join(
        MODES.find((m) => m.id === set.uiMode)?.name(),
        lookOf(set.uiStyle).name(),
        set.theme === "dark" ? tr("深色", "Dark") : tr("浅色", "Light")
      ),
    },
    api: noKey
      ? { text: tr("还没有密钥", "No key yet"), warn: true }
      : { text: join(preset.name, modelName(preset)) },
    reading: { text: join(labelOf(readingFonts(), reading.readingFont), labelOf(readingSizes(), reading.readingSize)) },
    chat: {
      text: join(
        set.contentRating.replace("_intense", ""),
        set.enableTrailingActionChoices && tr(`${set.trailingActionChoicesCount} 个选项`, `${set.trailingActionChoicesCount} choices`),
        memoryLabel(set.memoryAutoArchiveSteps)
      ),
    },
    cost: {
      text:
        credits && isOpenRouterPreset(preset)
          ? tr("余额 ", "Balance ") + formatMoney(credits.remainingUsd, set.displayCurrency, set.currencyRates, { compact: true })
          : tr("用 ", "In ") + `${set.displayCurrency} ${currencySymbol(set.displayCurrency)}`,
    },
    filter: {
      text: set.blockedAuthors.length
        ? tr(`屏蔽了 ${set.blockedAuthors.length} 位作者`, `${set.blockedAuthors.length} authors blocked`)
        : tr("门槛、屏蔽词、小模型", "Limits, words, small model"),
    },
    backup: {
      text: saved
        ? tr("上次 ", "Last one ") + saved.toLocaleDateString(getLanguage(), { year: "numeric", month: "short", day: "numeric" })
        : tr("还没有备份过", "No backup yet"),
    },
    about: { text: APP_VERSION },
  };
}
