import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Keeps something on screen for `ms` after it was closed, so that it can leave. */
export function usePresence(open: boolean, ms = 220): { mounted: boolean; closing: boolean } {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) return setMounted(true);
    if (!mounted) return;
    const timer = setTimeout(() => setMounted(false), calm() ? 0 : ms);
    return () => clearTimeout(timer);
  }, [open, mounted, ms]);
  return { mounted: open || mounted, closing: !open && mounted };
}

/** From one height to another: what lies below goes along instead of jumping. */
export function glide(el: HTMLElement, from: number, ms = 260): void {
  const to = el.offsetHeight;
  if (calm() || !from || Math.abs(to - from) < 12 || Math.abs(to - from) > innerHeight * 1.5) return;
  el.getAnimations().filter((a) => a.id === "glide").forEach((a) => a.cancel());
  el.animate([{ height: `${from}px`, overflow: "clip" }, { height: `${to}px`, overflow: "clip" }], { id: "glide", duration: ms, easing: "cubic-bezier(0.36, 0.08, 0.16, 1)" });
}

/** The element glides to its new height when `key` changes, and only then. */
export function useGlide(el: RefObject<HTMLElement | null>, key: unknown): void {
  const before = useRef({ key, height: 0 });
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    if (before.current.key !== key) glide(node, before.current.height);
    before.current = { key, height: node.offsetHeight };
  });
}

export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}
