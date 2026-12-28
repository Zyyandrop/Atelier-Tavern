import { useEffect, useRef, useState } from "react";
import { formatMoney } from "../../engine/billing";
import { buildOfflineMasterBlueprintScaffold, polishCardWithAi, translateCardWithSmallModel, type CardPolishOptions, type CardPolishResult } from "../../engine/card-polisher";
import { convertSeedsToLorebookEntries } from "../../engine/furrybar-blueprint";
import { saveCard, saveLorebooks } from "../../state/data";
import { selectApiPreset, selectSettings } from "../../state/selectors";
import { errorText, getState, notify } from "../../state/store";
import type { CharacterCard, LorebookEntry, TokenUsage } from "../../types/models";
import { tr } from "../../ui";
import { enqueue, findCard } from "./edits";
import { number } from "./text";
import { undoable } from "./undo";

export const POLISHED = [
  "species", "tagline", "description", "personality", "scenario", "firstMes",
  "responseFormat", "freeModeRules", "postHistoryInstructions",
] as const;
export type PolishedField = (typeof POLISHED)[number];

export const fieldName = (field: PolishedField): string => ({
  species: tr("种族", "Species"),
  tagline: tr("一句话介绍", "Short line"),
  description: tr("是谁", "Who this is"),
  personality: tr("脾气和习惯", "Temper and habits"),
  scenario: tr("故事开始的时候", "When the story begins"),
  firstMes: tr("故事的第一段", "First paragraph"),
  responseFormat: tr("回复的格式", "Format of the reply"),
  freeModeRules: tr("自由行动", "Free play"),
  postHistoryInstructions: tr("对话最后的指令", "Instructions at the end"),
})[field];

export interface Change {
  field: PolishedField;
  before: string;
  after: string;
}

export interface Proposal {
  changes: Change[];
  entries: LorebookEntry[];
  /** The model gave nothing usable, or was not asked: these are ready-made texts */
  isTemplate: boolean;
  failedModel: boolean;
  note?: string;
  cost?: string;
}

function read(card: CharacterCard, result: CardPolishResult, asked: boolean): Proposal {
  const changes = POLISHED.flatMap((field): Change[] => {
    const before = card[field] ?? "";
    const after = result[field]?.trim();
    return after && after !== before.trim() ? [{ field, before, after }] : [];
  });
  const written = Boolean(result.description || result.firstMes || result.tagline || result.personality || result.scenario);
  return {
    changes,
    entries: convertSeedsToLorebookEntries(card.id, result.suggestedLorebooks ?? []),
    isTemplate: !written,
    failedModel: asked && !written && Boolean(result.repairedAutomatically),
    // The engine's own sentence, for when the model gave none, speaks of the four parts in any case.
    note: asked && written && !result.summaryNote?.startsWith("已按大师级") ? result.summaryNote : undefined,
    cost: costText(result.usage),
  };
}

function costText(usage?: TokenUsage): string | undefined {
  const all = usage && usage.promptTokens + usage.completionTokens;
  if (!usage || !all) return undefined;
  const { displayCurrency, currencyRates } = selectSettings(getState());
  const tokens = tr(`用了 ${number(all)} token`, `Used ${number(all)} tokens`);
  return usage.costUsd
    ? `${tokens} · ${formatMoney(usage.costUsd, displayCurrency, currencyRates, { estimated: usage.isEstimatedCost })}`
    : tokens;
}

export type PolishStep =
  | { is: "options"; failure?: string; stopped?: boolean }
  | { is: "running"; letters: number; again: boolean; model: string; statusText?: string }
  | { is: "compare"; proposal: Proposal };

/** Asks the model for a better version of a card, and takes over what the author accepts of it. */
export function usePolish(card: CharacterCard) {
  const [step, setStep] = useState<PolishStep>({ is: "options" });
  const control = useRef<AbortController | null>(null);
  useEffect(() => () => control.current?.abort(), []);

  const start = async (options: CardPolishOptions, model: string, maxTokens: number, geminiFlex?: boolean) => {
    const state = getState();
    const preset = selectApiPreset(state);
    const { contentRating, modelPriceTable, smallModelConfig } = selectSettings(state);
    const now = findCard(card.id);
    if (!preset || !now) return;
    const mine = new AbortController();
    control.current = mine;
    const isTranslate = options.mode === "quick_translate";
    const running = { is: "running", letters: 0, again: false, model } as const;
    setStep(running);
    let turns = 0;
    let letters = 0;
    let statusText = "";
    const show = () => !mine.signal.aborted && setStep({ ...running, letters, again: turns > 1, statusText: statusText || undefined });
    try {
      const result = isTranslate
        ? await translateCardWithSmallModel({
            apiPreset: preset,
            smallModelConfig,
            overrideModelId: model || undefined,
            overrideGeminiFlex: geminiFlex,
            card: now,
            options,
            priceTable: modelPriceTable,
            signal: mine.signal,
            onProgress: (n) => {
              letters = n;
              show();
            },
            onStatus: (msg) => {
              statusText = msg;
              show();
            },
          })
        : await polishCardWithAi({
            apiPreset: preset,
            overrideModelId: model,
            overrideMaxTokens: maxTokens,
            overrideGeminiFlex: geminiFlex,
            card: now,
            options,
            contentRating,
            priceTable: modelPriceTable,
            signal: mine.signal,
            onProgress: (n) => {
              letters = n;
              show();
            },
            // One call when it starts, another when it has to ask the model a second time.
            onStatus: (msg) => {
              turns++;
              letters = 0;
              statusText = msg;
              show();
            },
          });
      if (!mine.signal.aborted) setStep({ is: "compare", proposal: read(now, result, true) });
    } catch (err) {
      setStep(mine.signal.aborted ? { is: "options", stopped: true } : { is: "options", failure: errorText(err) });
    }
  };

  return {
    step,
    start,
    stop() {
      control.current?.abort();
      setStep({ is: "options", stopped: true });
    },
    fromTemplate(options: CardPolishOptions) {
      const now = findCard(card.id);
      if (now) setStep({ is: "compare", proposal: read(now, buildOfflineMasterBlueprintScaffold(now, options), false) });
    },
    back: () => setStep({ is: "options" }),
    async apply(changes: Change[], entries: LorebookEntry[]) {
      const now = findCard(card.id);
      if (!now) return;
      const patch = Object.fromEntries(changes.map(({ field, after }) => [field, after]));
      const before = Object.fromEntries(changes.map(({ field }) => [field, now[field]]));
      await enqueue(async () => {
        const latest = findCard(card.id);
        if (latest && changes.length) await saveCard({ ...latest, ...patch, updatedAt: Date.now() });
        if (entries.length) await saveLorebooks(entries);
      });
      const parts = [
        ...changes.map(({ field }) => fieldName(field)),
        ...(entries.length ? [tr(`${entries.length} 条世界书`, `${entries.length} lorebook entries`)] : []),
      ];
      undoable.set({ ...undoable.get(), [card.id]: { before, entryIds: entries.map((e) => e.id), about: parts.join(tr("、", ", ")) } });
      setStep({ is: "options" });
      notify(tr(`用上了 ${parts.length} 处。不满意可以在「更多」里撤销。`, `Took over ${parts.length} parts. “More” has a way back.`));
    },
  };
}
