import { useLayoutEffect, useRef } from "react";
import type { SceneProps } from "..";
import { cx } from "../../ui";
import { Backdrop as City } from "./scene/backdrop";

let city: City | null | undefined;

/** The city, or null where the device can't draw it: then a picture of it stands there. */
function theCity(): City | null {
  if (city !== undefined) return city;
  try {
    city = new City();
  } catch (err) {
    console.warn("2077: no city", err);
    city = null;
  }
  return city;
}

/** What one sees through the window of the bar, behind every page. */
export default function Backdrop({ theme, light }: Pick<SceneProps, "theme" | "light">) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => theCity()?.enter(host.current!), []);
  useLayoutEffect(() => theCity()?.show(theme, light), [theme, light]);
  return <div ref={host} className={cx("outside", !theCity() && "is-still")} />;
}
