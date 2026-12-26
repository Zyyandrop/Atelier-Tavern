import { useSyncExternalStore } from "react";
import { saveCard, saveLorebooks } from "../../state/data";
import { selectCardMap } from "../../state/selectors";
import { errorText, getState, notify } from "../../state/store";
import type { CharacterCard, LorebookEntry } from "../../types/models";
import { tr, useSavedText } from "../../ui";

/** A value outside of components, for what must live on when a page closes. */
export function box<T>(value: T) {
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return {
    get: () => value,
    set(next: T) {
      value = next;
      listeners.forEach((listener) => listener());
    },
    use: () => useSyncExternalStore(subscribe, () => value),
  };
}

export interface Saving {
  state: "still" | "busy" | "saved" | "failed";
  error?: string;
}
export const saving = box<Saving>({ state: "still" });

/**
 * Every change of the studio waits here for the one before it, and then changes
 * the card as it is by now. When a page closes, all its fields save at the same
 * moment: each on its own would write back what the others had just changed.
 * A change that failed stays at the head and is tried again with the next one.
 */
const jobs: Array<() => Promise<void>> = [];
let work: Promise<void> | undefined;

async function run(): Promise<void> {
  if (!jobs.length) return;
  work ??= (async () => {
    saving.set({ state: "busy" });
    try {
      while (jobs.length) {
        await jobs[0]();
        jobs.shift();
      }
      saving.set({ state: "saved" });
    } catch (err) {
      saving.set({ state: "failed", error: errorText(err) });
    }
    work = undefined;
  })();
  return work;
}

export function enqueue(job: () => Promise<void>): Promise<void> {
  jobs.push(job);
  return run();
}
export const retrySaving = run;

type Change<T> = Partial<T> | ((now: T) => Partial<T>);
const changed = <T extends object>(now: T, change: Change<T>): T => ({
  ...now,
  ...(typeof change === "function" ? change(now) : change),
  updatedAt: Date.now(),
});

export const findCard = (id: string): CharacterCard | undefined => selectCardMap(getState()).get(id);

export const editCard = (id: string, change: Change<CharacterCard>): Promise<void> =>
  enqueue(async () => {
    const card = findCard(id);
    if (card) await saveCard(changed(card, change));
  });

export const editEntry = (id: string, change: Change<LorebookEntry>): Promise<void> =>
  enqueue(async () => {
    const entry = getState().lorebooks.find((e) => e.id === id);
    if (entry) await saveLorebooks([changed(entry, change)]);
  });

/** Saves what is being typed. False, with a note, when it could not be saved. */
export async function finishTyping(): Promise<boolean> {
  (document.activeElement as HTMLElement | null)?.blur();
  if (jobs.length) await run();
  const { state, error } = saving.get();
  if (state !== "failed") return true;
  notify(tr(`还没存上，先不继续：${error}`, `Not saved yet, so this has to wait: ${error}`));
  return false;
}

let calm: ReturnType<typeof setTimeout> | undefined;

/** useSavedText for the studio: says that something is being written as soon as it is. */
export function useText(saved: string, save: (value: string) => void) {
  const field = useSavedText(saved, save);
  return {
    ...field,
    onChange(value: string) {
      if (saving.get().state !== "busy") saving.set({ state: "busy" });
      clearTimeout(calm);
      // Whoever types a word and deletes it again has changed nothing: then no change comes.
      calm = setTimeout(() => !work && !jobs.length && saving.set({ state: "saved" }), 1200);
      field.onChange(value);
    },
  };
}

export type TextKey = {
  [K in keyof CharacterCard]-?: NonNullable<CharacterCard[K]> extends string ? K : never;
}[keyof CharacterCard];

export const useCardText = (card: CharacterCard, key: TextKey) =>
  useText(card[key] ?? "", (value) => void editCard(card.id, { [key]: value }));
