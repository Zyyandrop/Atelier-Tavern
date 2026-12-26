import type { Realism, UiStyle } from "../types/models";

/** How much of real light and real wear a look shows, each from 0 to 1. 1999 has both; in 2077 everything is new, and lit as in a film. */
export function realityOf(look: UiStyle, { on, light, wear }: Realism): { light: number; wear: number } {
  if (!on || (look !== "1999" && look !== "2077")) return { light: 0, wear: 0 };
  const share = (x: number) => Math.min(1, Math.max(0, x));
  return { light: share(light), wear: look === "1999" ? share(wear) : 0 };
}
