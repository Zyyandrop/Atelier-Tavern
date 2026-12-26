import { useSyncExternalStore } from "react";
import { translateTextToLiteraryChinese } from "../../engine/llm-client";
import { fetchFilterConfig, searchDiscoverUnified } from "../../engine/platform-http";
import { loadAiAuditCache, processCardsWithSmallModel } from "../../engine/small-model-helper";
import { importFromDiscover } from "../../state/library";
import { selectApiPreset, selectSettings } from "../../state/selectors";
import { errorText, getState as getApp, notify } from "../../state/store";
import type { CardAiAuditEntry, DiscoverCardItem, DiscoverSearchResponse } from "../../types/models";
import { tr } from "../../ui";
import { NO_FILTERS, type Filters, type SearchRequest, type ShelfId } from "./request";
import { keyOf, type Page } from "./results";
import { whyItFailed } from "./words";

export interface Import {
  play: boolean;
  done: number;
  total: number;
}

/**
 * Lives as long as the app, so that the shelf stands as it was left when one
 * comes back from another section.
 */
export interface DiscoverState {
  filters: Filters;
  shelf: ShelfId;
  /** What was asked last. `pages` answer it unless `stale` */
  request: SearchRequest | null;
  pages: Page[];
  /** The pages answer an earlier question and make way for new ones */
  stale: boolean;
  answer: Omit<DiscoverSearchResponse, "items" | "currentPage"> | null;
  loading: "search" | "more" | null;
  failed: { text: string; at: "search" | "more" } | null;
  audits: Record<string, CardAiAuditEntry>;
  /** Pages whose names are being translated and checked */
  checking: number;
  /** Covers shown although covers are blurred */
  revealed: ReadonlySet<string>;
  imports: Record<string, Import>;
  /** Why the last import of a card did not work */
  importFailures: Record<string, string>;
  summaries: Record<string, string>;
  summarizing: string | null;
}

let state: DiscoverState = {
  filters: NO_FILTERS,
  shelf: "best",
  request: null,
  pages: [],
  stale: false,
  answer: null,
  loading: null,
  failed: null,
  audits: loadAiAuditCache(),
  checking: 0,
  revealed: new Set(),
  imports: {},
  importFailures: {},
  summaries: {},
  summarizing: null,
};

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
function set(patch: Partial<DiscoverState>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export const useDiscover = <T>(select: (now: DiscoverState) => T): T =>
  useSyncExternalStore(subscribe, () => select(state));

/** How far the page was scrolled. Nothing is drawn from it, so it is no state. */
export const place = { top: 0 };

export const setFilters = (patch: Partial<Filters>): void => set({ filters: { ...state.filters, ...patch } });
export const setShelf = (shelf: ShelfId): void => set({ shelf });
export const clearFilters = (): void =>
  set({ filters: { ...NO_FILTERS, community: state.filters.community, sort: state.filters.sort } });
export const reveal = (key: string): void => set({ revealed: new Set(state.revealed).add(key) });

/* Searching */

let latest = 0;

/** Old results may stay for a moment, but never those of another source or a looser rating. */
const mayStay = (before: SearchRequest | null, next: SearchRequest): boolean =>
  before?.params.communityWorkshopOnly === next.params.communityWorkshopOnly &&
  before?.params.contentRating === next.params.contentRating;

async function load(request: SearchRequest, page: number, { more = false, refresh = false } = {}): Promise<void> {
  const mine = ++latest;
  const same = state.request?.key === request.key && !state.stale;
  const keep = more || mayStay(state.request, request);
  set({
    request,
    loading: more ? "more" : "search",
    failed: null,
    stale: !same || (!more && !refresh && page !== state.pages[0]?.number),
    ...(keep ? {} : { pages: [], answer: null }),
  });
  try {
    const { items, currentPage, ...answer } = await searchDiscoverUnified({ ...request.params, page, refresh });
    if (mine !== latest) return;
    const number = currentPage ?? page;
    const before = more ? state.pages : [];
    // The pool behind the pages moves on while one reads, so the same card can come twice.
    const seen = new Set(before.flatMap((p) => p.items.map(keyOf)));
    const fresh = items.filter((item) => !seen.has(keyOf(item)));
    const repeated = before.some((p) => p.number === number);
    set({
      pages: repeated ? before : [...before, { number, items: fresh }],
      answer: repeated ? { ...answer, totalPages: number } : answer,
      stale: false,
      loading: null,
    });
  } catch (err) {
    if (mine !== latest) return;
    set({
      loading: null,
      failed: { text: whyItFailed(err), at: more ? "more" : "search" },
      // What is there answers another question.
      ...(same || more ? { stale: false } : { pages: [], answer: null, stale: false }),
    });
  }
}

/** Shows the answer to a request: the one that is there, or a new one. */
export function ensure(request: SearchRequest): void {
  if (state.request?.key !== request.key || (state.failed?.at === "search" && !state.loading)) void load(request, 1);
}

/** The rules of the settings (words, lengths) may have changed while one was away. */
export async function followRules(): Promise<void> {
  const { answer, request } = state;
  if (!answer || !request) return;
  const rules = await fetchFilterConfig().catch(() => null);
  if (!rules || state.answer !== answer || JSON.stringify(rules) === JSON.stringify(answer.filterConfig)) return;
  set({ request: null });
  void load(request, 1);
}

export const refresh = (): void => void (state.request && load(state.request, 1, { refresh: true }));
export const retry = (): void => {
  if (!state.request) return;
  if (state.failed?.at === "more") loadMore();
  else void load(state.request, 1, { refresh: true });
};
export const jumpTo = (page: number): void => void (state.request && load(state.request, page));

export const totalPages = ({ answer, pages }: DiscoverState): number =>
  Math.max(pages.at(-1)?.number ?? 1, answer?.totalPages ?? Math.ceil((answer?.total ?? 0) / 24));
export const hasMore = (now: DiscoverState): boolean =>
  now.pages.length > 0 && !now.stale && now.pages.at(-1)!.number < totalPages(now);

export function loadMore(): void {
  if (state.request && !state.loading && hasMore(state)) {
    void load(state.request, state.pages.at(-1)!.number + 1, { more: true });
  }
}

/* Names and checks */

/** With which settings a page was checked, so that a model is asked once for each. */
const checkedWith = new WeakMap<Page, string>();

export async function checkPages(settingsKey: string): Promise<void> {
  const { smallModelConfig: config } = selectSettings(getApp());
  if (!config.autoTranslateZh && !config.strictAntiFakeFurry) return;
  for (const page of state.pages) {
    if (checkedWith.get(page) === settingsKey || !page.items.length) continue;
    checkedWith.set(page, settingsKey);
    set({ checking: state.checking + 1 });
    try {
      const found = await processCardsWithSmallModel(page.items, config, selectApiPreset(getApp()));
      set({ audits: { ...state.audits, ...found } });
    } catch (err) {
      console.warn("Cards could not be checked:", errorText(err));
    } finally {
      set({ checking: state.checking - 1 });
    }
  }
}

export async function summarize(item: DiscoverCardItem): Promise<void> {
  const key = keyOf(item);
  const preset = selectApiPreset(getApp());
  if (!preset?.apiKey) {
    notify(tr("先在设置里填好接口，才能翻译简介。", "Set up a connection in the settings first."));
    return;
  }
  set({ summarizing: key });
  try {
    const text = `Title: ${item.name}\nTags: ${item.tags.join(", ")}\nTagline: ${item.tagline}\nDescription:\n${item.description.slice(0, 2200)}\nOpening:\n${item.firstMesPreview.slice(0, 600)}`;
    const summary = await translateTextToLiteraryChinese(preset, text, "summary");
    set({ summaries: { ...state.summaries, [key]: summary } });
  } catch (err) {
    notify(tr(`没有翻译成功：${errorText(err)}`, `Could not translate: ${errorText(err)}`));
  } finally {
    if (state.summarizing === key) set({ summarizing: null });
  }
}

/* Importing */

let watched: string | null = null;
/** The card whose page is open tells its own failures; those of other cards come as a toast. */
export const watchImport = (key: string | null): void => void (watched = key);

export async function importCard(item: DiscoverCardItem, play: boolean): Promise<void> {
  const key = keyOf(item);
  if (state.imports[key]) return;
  const step = (now: Import | null) => {
    const { [key]: _, ...rest } = state.imports;
    set({ imports: now ? { ...rest, [key]: now } : rest });
  };
  const { [key]: _, ...importFailures } = state.importFailures;
  set({ importFailures });
  step({ play, done: 0, total: item.seriesMembers?.length ?? 1 });
  try {
    await importFromDiscover(item, play, {
      onProgress: (done, total) => step({ play, done, total }),
      onFailure: (reason) => {
        if (watched !== key) notify(reason);
        set({ importFailures: { ...state.importFailures, [key]: reason } });
      },
    });
  } finally {
    step(null);
  }
}
