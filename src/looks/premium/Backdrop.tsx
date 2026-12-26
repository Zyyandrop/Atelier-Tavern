import { useEffect, useLayoutEffect } from "react";
import type { SceneProps } from "..";
import { useAssetUrl } from "../../hooks/useAssetUrl";
import { selectCard } from "../../state/selectors";
import { useStore } from "../../state/store";
import { airOf } from "./air";

/** Everything that is stamped with foil. */
const FOIL = ".nav, .is-narrow .room-head, .go-on-picture > .avatar, .room-head .room-face, .none-recent > .avatar, .studio-picture";

/** The foil catches the light as one scrolls or moves the pointer. Written to the few marks alone, not to the page. */
function useFoil(): void {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let [frame, pointer, scrolled] = [0, 0, 0];
    const draw = () => {
      frame = 0;
      const light = (pointer + scrolled).toFixed(3);
      for (const mark of document.querySelectorAll<HTMLElement>(FOIL)) mark.style.setProperty("--light", light);
    };
    const ask = () => void (frame ||= requestAnimationFrame(draw));
    const onMove = (e: PointerEvent) => {
      pointer = e.clientX / window.innerWidth - 0.5;
      ask();
    };
    const onScroll = (e: Event) => {
      if (!(e.target instanceof HTMLElement)) return;
      scrolled = Math.sin(e.target.scrollTop / 190) / 2;
      ask();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, []);
}

/** Every story has its own air: the page of its room leans a little to the colour of the picture. */
function useAir(theme: SceneProps["theme"]): void {
  const picture = useStore((s) => selectCard(s)?.avatarAssetId);
  const url = useAssetUrl(picture);
  useLayoutEffect(() => {
    const root = document.documentElement;
    let here = true;
    if (!picture || !url) root.style.removeProperty("--air");
    else {
      void airOf(picture, url, theme).then((air) => {
        if (!here) return;
        if (air) root.style.setProperty("--air", air);
        else root.style.removeProperty("--air");
      });
    }
    return () => void (here = false);
  }, [picture, url, theme]);
  useEffect(() => () => void document.documentElement.style.removeProperty("--air"), []);
}

/** The light of the fine edition: what moves on its foil, the air of a story, and the lamp at night. */
export default function Backdrop({ theme }: Pick<SceneProps, "theme" | "light" | "wear">) {
  useFoil();
  useAir(theme);
  return <div className="lamp" />;
}
