import { useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import type { Filter } from "./shelf";

export type View = "chats" | "cards";

/** Where the player is in the list. It is kept while another page is open. */
interface ListState {
  /** Not set until the player has chosen one */
  view?: View;
  searching: boolean;
  query: string;
  filter: Filter;
  /** Groups of chats that were opened or closed by hand */
  opened: Readonly<Record<string, boolean>>;
  /** The chat whose menu is open */
  menu?: { chatId: string; anchor: HTMLElement };
  /** Windows over the list */
  cardId?: string;
  series?: string;
  exportId?: string;
  /** The group chat that is being put together */
  group: { title: string; ids: readonly string[] };
}

export const NO_GROUP: ListState["group"] = { title: "", ids: [] };

let state: ListState = { searching: false, query: "", filter: {}, opened: {}, group: NO_GROUP };
const listeners = new Set<() => void>();

export function setList(patch: Partial<ListState> | ((now: ListState) => Partial<ListState>)): void {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useList = <K extends keyof ListState>(key: K): ListState[K] =>
  useSyncExternalStore(subscribe, () => state[key]);

export const closeSearch = (): void => setList({ searching: false, query: "", filter: {} });

const scrolls: Record<string, number> = {};

/** A list that is where it was left when one comes back to it. */
export function useKeptScroll(key: string): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const area = ref.current;
    if (!area) return;
    area.scrollTop = scrolls[key] ?? 0;
    const keep = () => void (scrolls[key] = area.scrollTop);
    area.addEventListener("scroll", keep, { passive: true });
    return () => area.removeEventListener("scroll", keep);
  }, [key]);
  return ref;
}

/** What was there before it went away, so that a window can leave with its content. */
export function useLast<T>(value: T | undefined): T | undefined {
  const last = useRef(value);
  if (value !== undefined) last.current = value;
  return last.current;
}
