import type { Realism, UiStyle } from "../types/models";

const share = (x: number) => Math.min(1, Math.max(0, x));

/** The looks that can be lit as in a film */
export const isLit = (look: UiStyle): boolean => look !== "standard";
/** The looks with a scene, and in it something polished */
export const isPolished = (look: UiStyle): boolean => look === "1999" || look === "2077";

/**
 * How much of real light, real wear and mirroring a look shows, each from 0 to 1. The fine edition, 1999 and 2077 can
 * be lit as in a film. Wear is for 1999 alone: in 2077 everything is new. What is mirrored has a switch of its own.
 */
export function realityOf(look: UiStyle, { on, light, wear, mirrorOn, mirror }: Realism): { light: number; wear: number; mirror: number } {
  return {
    light: on && isLit(look) ? share(light) : 0,
    wear: on && look === "1999" ? share(wear) : 0,
    mirror: mirrorOn && isPolished(look) ? share(mirror ?? MIRROR) : 0,
  };
}
/** How much is mirrored until somebody moves the slider */
export const MIRROR = 0.6;
