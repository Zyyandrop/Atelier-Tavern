import { useEffect, useRef } from "react";

export function useComposerViewport() {
  const composer = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    const narrow = window.matchMedia("(width < 1024px)");
    let restingHeight = viewport?.height ?? window.innerHeight;
    let frame = 0;

    function update() {
      const height = viewport?.height ?? window.innerHeight;
      const focused = document.activeElement === composer.current && composer.current !== null;
      if (!focused) restingHeight = height;
      const keyboard = narrow.matches && focused && (viewport?.scale ?? 1) === 1 && restingHeight - height > 100;
      const overlap = keyboard ? Math.max(0, window.innerHeight - height - (viewport?.offsetTop ?? 0)) : 0;
      root.toggleAttribute("data-composer-keyboard", keyboard);
      root.style.setProperty("--composer-keyboard-inset", overlap + "px");
    }

    function scheduleUpdate() {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(update);
    }

    viewport?.addEventListener("resize", scheduleUpdate);
    viewport?.addEventListener("scroll", scheduleUpdate);
    window.addEventListener("resize", scheduleUpdate);
    document.addEventListener("focusin", scheduleUpdate);
    document.addEventListener("focusout", scheduleUpdate);
    return () => {
      window.cancelAnimationFrame(frame);
      viewport?.removeEventListener("resize", scheduleUpdate);
      viewport?.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      document.removeEventListener("focusin", scheduleUpdate);
      document.removeEventListener("focusout", scheduleUpdate);
      root.removeAttribute("data-composer-keyboard");
      root.style.removeProperty("--composer-keyboard-inset");
    };
  }, []);

  return composer;
}
