import { useEffect, type FocusEvent, type KeyboardEvent, type RefObject } from "react";

const STOP = "[data-stop]";
const buttonsOf = (stop: Element) => (stop.closest("li") ?? stop).querySelectorAll<HTMLElement>(":scope > button, :scope > .row-end button");

/** The thing one line below (or above) that is nearest to where the focus is. */
function vertical(stops: HTMLElement[], at: number, by: 1 | -1): HTMLElement | undefined {
  const from = stops[at].getBoundingClientRect();
  let best: { stop: HTMLElement; top: number; aside: number } | undefined;
  for (let i = at + by; i >= 0 && i < stops.length; i += by) {
    const box = stops[i].getBoundingClientRect();
    if (Math.abs(box.top - from.top) < 4) continue;
    if (best && Math.abs(box.top - best.top) >= 4) break;
    const aside = Math.abs(box.left + box.width / 2 - from.left - from.width / 2);
    if (!best || aside < best.aside) best = { stop: stops[i], top: box.top, aside };
  }
  return best?.stop;
}

/** Not what a look hides. */
const stopsOf = (list: HTMLElement | null) =>
  [...(list?.querySelectorAll<HTMLElement>(STOP) ?? [])].filter((stop) => !stop.closest(".only-1999, .not-1999") || stop.offsetParent);

export function focusFirst(list: HTMLElement | null): void {
  stopsOf(list)[0]?.focus();
}

/**
 * Makes a long list one stop for the Tab key; the arrow keys move inside of it.
 * What can be reached has `data-stop` and tabIndex -1. The tab index is changed
 * on the elements themselves: hundreds of rows need not be drawn again for it.
 */
export function useArrowKeys(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const list = ref.current;
    if (list?.querySelector(`${STOP}[tabindex="0"]`)) return;
    const first = stopsOf(list)[0];
    if (first) buttonsOf(first).forEach((button) => (button.tabIndex = 0));
  });

  return {
    onFocus(e: FocusEvent<HTMLElement>) {
      const stop = (e.target as Element).closest(STOP);
      if (!stop || (stop as HTMLElement).tabIndex === 0) return;
      ref.current?.querySelectorAll(`${STOP}[tabindex="0"]`).forEach((old) =>
        buttonsOf(old).forEach((button) => (button.tabIndex = -1))
      );
      buttonsOf(stop).forEach((button) => (button.tabIndex = 0));
    },
    onKeyDown(e: KeyboardEvent<HTMLElement>) {
      const from = (e.target as Element).closest<HTMLElement>(STOP);
      if (!from || !ref.current || e.altKey || e.ctrlKey || e.metaKey) return;
      const stops = stopsOf(ref.current);
      const at = stops.indexOf(from);
      const next =
        e.key === "ArrowDown" ? vertical(stops, at, 1)
        : e.key === "ArrowUp" ? vertical(stops, at, -1)
        : e.key === "ArrowRight" ? stops[at + 1]
        : e.key === "ArrowLeft" ? stops[at - 1]
        : e.key === "Home" ? stops[0]
        : e.key === "End" ? stops.at(-1)
        : null;
      if (next === null) return;
      e.preventDefault();
      next?.focus();
    },
  };
}
