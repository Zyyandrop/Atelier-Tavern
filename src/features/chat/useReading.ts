import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { ChatMessage } from "../../types/models";

/** Turns that are there when a chat opens. The older ones are added above while nobody scrolls. */
const FIRST = 20;
const MORE = 24;

/** Where the reader was in a chat, for coming back from the workbench or another section. */
const places = new Map<string, { id: string; offset: number }>();

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const idle = (run: () => void): (() => void) => {
  if ("requestIdleCallback" in window) {
    const id = requestIdleCallback(run, { timeout: 1500 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(run, 80);
  return () => clearTimeout(id);
};

const turnOf = (box: HTMLElement, id: string) => box.querySelector<HTMLElement>(`[data-turn="${CSS.escape(id)}"]`);

/**
 * The scrolling of the thread. It opens at its end, or where the reader left. A
 * reply being written is followed only while the reader is at the end; one move
 * upwards and the page stands still.
 */
export function useReading(sessionId: string, messages: ChatMessage[], live: boolean, editing: string | null) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [from, setFrom] = useState(() => {
    const place = places.get(sessionId);
    const at = place ? messages.findIndex((m) => m.id === place.id) : -1;
    return Math.max(0, Math.min(messages.length - FIRST, at < 0 ? Infinity : at - 6));
  });
  const [away, setAway] = useState(false);
  const run = useRef({
    follow: true, touching: false, settling: true, live, pinned: 0, byHand: 0, frame: 0, at: 0, top: 0, height: 0, scrolledAt: 0, seen: 0,
  }).current;

  const measure = useCallback(() => {
    const { scrollHeight, clientHeight, scrollTop } = box.current!;
    const gap = scrollHeight - clientHeight - scrollTop;
    setAway(gap > Math.max(160, clientHeight * 0.35));
    return gap;
  }, []);

  const jump = useCallback(() => {
    const el = box.current!;
    el.scrollTop = el.scrollHeight;
    run.seen = el.scrollTop;
    measure();
  }, [measure, run]);

  /**
   * The browser or `jump` has put the page elsewhere in one step, because something at its end came or went (the
   * buttons below a reply that is being continued). It is drawn where it was and goes there from there.
   */
  const ease = useCallback((by: number) => {
    const page = inner.current!;
    if (calm() || Math.abs(by) < 24 || Math.abs(by) > innerHeight * 0.6) return;
    const now = parseFloat(getComputedStyle(page).translate.split(" ")[1]) || 0;
    page.getAnimations().filter((a) => a.id === "ease").forEach((a) => a.cancel());
    page.animate({ translate: [`0 ${now + by}px`, "0 0"] }, { id: "ease", duration: 320, easing: "cubic-bezier(0.36, 0.08, 0.16, 1)" });
  }, []);

  /** Moves to the end evenly, however the text arrives. */
  const glide = useCallback(() => {
    if (run.frame) return;
    if (calm()) return jump();
    run.at = performance.now();
    const step = (now: number) => {
      const el = box.current;
      run.frame = 0;
      if (!el || !run.follow || run.touching) return;
      const gap = el.scrollHeight - el.clientHeight - el.scrollTop;
      if (gap < 1) return void measure();
      const share = 1 - Math.exp(-(now - run.at) / 110);
      run.at = now;
      const more = Math.max(1, gap * share);
      el.scrollTop += more;
      run.seen += more;
      run.frame = requestAnimationFrame(step);
    };
    run.frame = requestAnimationFrame(step);
  }, [jump, measure, run]);

  const toEnd = useCallback(() => {
    const el = box.current!;
    run.follow = true;
    run.touching = false;
    const far = el.scrollHeight - el.clientHeight * 2;
    if (el.scrollTop < far) el.scrollTop = far;
    run.seen = el.scrollTop;
    glide();
  }, [glide, run]);

  /** The next change of height is the reader's own: whoever is at the end stays there. */
  const pin = useCallback(() => {
    if (run.follow) run.pinned = performance.now() + 400;
  }, [run]);

  const addOlder = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const below = el.scrollHeight - el.scrollTop;
    flushSync(() => setFrom((n) => Math.max(0, n - MORE)));
    el.scrollTop = el.scrollHeight - below;
    run.seen = run.top = el.scrollTop;
    run.height = el.scrollHeight;
  }, [run]);

  /** Before a turn becomes a field: afterwards the page stands where it stands now. */
  const kept = useRef<{ atEnd: boolean; id: string; offset: number } | null>(null);
  const keep = useCallback((id: string) => {
    const el = box.current!;
    const turn = turnOf(el, id);
    if (!turn || kept.current) return;
    kept.current = { atEnd: run.follow, id, offset: turn.getBoundingClientRect().top - el.getBoundingClientRect().top };
  }, [run]);
  useLayoutEffect(() => {
    if (editing || !kept.current) return;
    const { atEnd, id, offset } = kept.current;
    kept.current = null;
    const el = box.current!;
    const turn = turnOf(el, id);
    run.follow = atEnd;
    if (atEnd) {
      run.pinned = performance.now() + 400;
      jump();
    } else if (turn) el.scrollTop += turn.getBoundingClientRect().top - el.getBoundingClientRect().top - offset;
    run.seen = run.top = el.scrollTop;
  }, [editing, jump, run]);

  /** Brings a turn into view, wherever it is. */
  const show = useCallback((id: string, index: number) => {
    run.follow = false;
    flushSync(() => setFrom((n) => Math.min(n, Math.max(0, index - 6))));
    const turn = box.current && turnOf(box.current, id);
    if (!turn) return null;
    const { top } = turn.getBoundingClientRect();
    const near = Math.abs(top) < box.current!.clientHeight * 3;
    turn.scrollIntoView({ block: turn.offsetHeight > box.current!.clientHeight * 0.6 ? "start" : "center", behavior: near && !calm() ? "smooth" : "auto" });
    return turn;
  }, [run]);

  // Open where the reader left, or at the end; remember the place on leaving.
  useLayoutEffect(() => {
    const el = box.current!;
    const place = places.get(sessionId);
    const turn = place && turnOf(el, place.id);
    if (place && turn) {
      el.scrollTop += turn.getBoundingClientRect().top - el.getBoundingClientRect().top - place.offset;
      run.follow = measure() < 24;
    } else jump();
    run.top = el.scrollTop;
    return () => {
      cancelAnimationFrame(run.frame);
      run.frame = 0;
      const top = el.getBoundingClientRect().top;
      const first = run.follow ? undefined
        : Array.from(el.querySelectorAll<HTMLElement>("[data-turn]")).find((t) => t.getBoundingClientRect().bottom > top + 1);
      if (first) places.set(sessionId, { id: first.dataset.turn!, offset: first.getBoundingClientRect().top - top });
      else places.delete(sessionId);
    };
  }, [sessionId, jump, measure, run]);

  useEffect(() => {
    const el = box.current!;
    let height = el.clientHeight;
    const watch = new ResizeObserver(() => {
      const by = Math.abs(el.clientHeight - height);
      height = el.clientHeight;
      const { seen, settling } = run;
      run.seen = el.scrollTop;
      if (!run.follow) return void measure();
      // A bar that opens or a keyboard makes it lower: the end stays in sight, for whoever was there
      const resized = by > 0 && el.scrollHeight - el.clientHeight - el.scrollTop < by + 160;
      if (run.settling || resized || performance.now() < run.pinned) jump();
      else if (run.live) glide();
      else measure();
      if (!settling && !by) ease(el.scrollTop - seen);
    });
    watch.observe(el);
    watch.observe(inner.current!);

    // Text that is replaced also moves the page. Only the reader's hand ends the following.
    const settled = () => {
      run.settling = false;
      run.byHand = performance.now();
    };
    const onScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = el;
      const gap = scrollHeight - clientHeight - scrollTop;
      if (scrollTop < run.top - 1 && gap > 2 && performance.now() - run.byHand < 900) run.follow = false;
      else if (gap < 24) run.follow = true;
      // Older turns coming in above move the page as well, but nobody scrolls then.
      if (Math.abs(scrollTop - run.top) > 1) run.scrolledAt = performance.now();
      run.seen = run.top = scrollTop;
      run.height = scrollHeight;
      measure();
    };
    const onWheel = (e: WheelEvent) => {
      settled();
      if (e.deltaY < 0) run.follow = false;
    };
    const onTouch = () => {
      settled();
      run.touching = true;
    };
    const onMove = () => void (run.byHand = performance.now());
    const onLift = (e: TouchEvent) => {
      if (e.touches.length) return;
      run.touching = false;
      if (run.live && run.follow) glide();
    };
    const passive = { passive: true } as const;
    el.addEventListener("scroll", onScroll, passive);
    el.addEventListener("wheel", onWheel, passive);
    el.addEventListener("touchstart", onTouch, passive);
    el.addEventListener("touchmove", onMove, passive);
    el.addEventListener("pointermove", onMove, passive);
    el.addEventListener("touchend", onLift, passive);
    el.addEventListener("touchcancel", onLift, passive);
    el.addEventListener("pointerdown", settled, passive);
    el.addEventListener("keydown", settled, passive);
    return () => {
      watch.disconnect();
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouch);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("touchend", onLift);
      el.removeEventListener("touchcancel", onLift);
      el.removeEventListener("pointerdown", settled);
      el.removeEventListener("keydown", settled);
    };
  }, [ease, glide, jump, measure, run]);

  // What comes right behind a reply, its offers, still belongs to it.
  useEffect(() => {
    if (live) {
      run.live = true;
      run.settling = false;
      if (run.follow) glide();
      return;
    }
    const timer = setTimeout(() => (run.live = false), 700);
    return () => clearTimeout(timer);
  }, [live, glide, run]);

  // The player's own line is always seen going in.
  const last = messages.at(-1);
  const seen = useRef(last?.seq ?? -1);
  useLayoutEffect(() => {
    const seq = last?.seq ?? -1;
    if (last?.role === "user" && seq > seen.current) toEnd();
    seen.current = seq;
  }, [last, toEnd]);

  useEffect(() => {
    if (!from) return;
    let cancel = () => {};
    const wait = () => {
      cancel = idle(() => {
        const busy = run.touching || run.live || performance.now() - run.scrolledAt < 220;
        if (!busy) return addOlder();
        const timer = setTimeout(wait, 260);
        cancel = () => clearTimeout(timer);
      });
    };
    wait();
    return () => cancel();
  }, [from, addOlder, run]);

  // Someone faster than that: what is above comes at once.
  useEffect(() => {
    if (!from) return;
    const el = box.current!;
    const near = () => el.scrollTop < el.clientHeight && addOlder();
    el.addEventListener("scroll", near, { passive: true });
    return () => el.removeEventListener("scroll", near);
  }, [from, addOlder]);

  return { box, inner, from: Math.min(from, Math.max(0, messages.length - 1)), away, toEnd, pin, keep, show };
}
