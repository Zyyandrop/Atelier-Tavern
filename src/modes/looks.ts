import type { AppSettings, UiStyle } from "../types/models";

type Saved = Pick<AppSettings, "uiStyle" | "experimentalLooks"> | null;

/**
 * Every look, and whether it is still being worked on: then it is offered in the
 * experimental mode only. A new look is a line here. How it is called and drawn is in src/looks.
 */
const TABLE: Record<UiStyle, { experimental: boolean }> = {
  standard: { experimental: false },
  premium_default: { experimental: false },
  "1999": { experimental: true },
  "2077": { experimental: true },
};
export const PLAIN_LOOK: UiStyle = "standard";

export const isExperimental = (look: UiStyle): boolean => TABLE[look]?.experimental ?? false;

/** Whether the experimental looks are offered. Who wore one before there was a switch has it on. */
export const offersExperiments = (set: Saved): boolean =>
  set?.experimentalLooks ?? isExperimental(set?.uiStyle ?? PLAIN_LOOK);

/** The look that is really used. Whatever puts on a look asks here, by way of selectSettings. */
export function lookInUse(set: Saved): UiStyle {
  const look = set?.uiStyle ?? PLAIN_LOOK;
  return look in TABLE && (!isExperimental(look) || offersExperiments(set)) ? look : PLAIN_LOOK;
}
