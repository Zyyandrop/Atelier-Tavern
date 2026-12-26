/**
 * The keyboard of a phone takes the lower half of the window. The field one types in stays in sight:
 * its page is moved, as far as it has to and not further. The composer of a chat has its own place (hooks/useComposerViewport).
 */
import { calm } from "./presence";

const FIELD = "textarea, select, [contenteditable=true], input:not([type=checkbox], [type=radio], [type=range], [type=button], [type=submit], [type=file], [type=color])";
/** Above it a bar with the title, below it a line of buttons */
const HEAD = 76, FOOT = 92;

function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let at = el.parentElement; at; at = at.parentElement) {
    if (at.scrollHeight > at.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  }
  return null;
}

export function keepInSight(): () => void {
  const view = window.visualViewport;
  let high = view?.height ?? innerHeight, timer = 0;
  const show = () => {
    const field = document.activeElement;
    if (!(field instanceof HTMLElement) || !field.matches(FIELD) || field.closest(".composer")) return;
    const box = scrollerOf(field);
    if (!box) return;
    const around = box.getBoundingClientRect(), at = field.getBoundingClientRect();
    const top = Math.max(around.top, view?.offsetTop ?? 0), bottom = Math.min(around.bottom, (view?.offsetTop ?? 0) + (view?.height ?? innerHeight));
    const room = bottom - top, head = Math.min(HEAD, room * 0.2), foot = Math.min(FOOT, room * 0.25);
    const over = at.bottom - (bottom - foot), under = top + head - at.top;
    // A long text: its beginning is worth more than its end, unless one is already in the middle of it
    const by = over > 0 ? Math.min(over, Math.max(0, at.top - top - head)) : under > 0 && at.height < room - head - foot ? -under : 0;
    if (Math.abs(by) > 4) box.scrollBy({ top: by, behavior: calm() ? "auto" : "smooth" });
  };
  const soon = () => {
    clearTimeout(timer);
    // The keyboard comes in steps. Only its last one counts
    timer = window.setTimeout(show, 90);
  };
  const resized = () => {
    const now = view?.height ?? innerHeight;
    if (now < high - 60) soon();
    high = now;
  };
  const target = view ?? window;
  target.addEventListener("resize", resized);
  return () => {
    clearTimeout(timer);
    target.removeEventListener("resize", resized);
  };
}
