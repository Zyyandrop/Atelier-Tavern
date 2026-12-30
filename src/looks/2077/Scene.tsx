import { useLayoutEffect, useRef } from "react";
import type { SceneProps } from "..";
import { Stage } from "./scene/stage";

let stage: Stage | null | undefined;

/** The one scene of the app, or null where the device can't draw it. */
function theStage(section: SceneProps["section"]): Stage | null {
  if (stage !== undefined) return stage;
  try {
    stage = new Stage(section);
  } catch (err) {
    console.warn("2077: no scene", err);
    stage = null;
  }
  return stage;
}

/** A projector before the window of a back room. What stands on it says which section is open. */
export default function Scene({ section, theme, pressed, light, mirror }: SceneProps) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => theStage(section)?.enter(host.current!), []);
  useLayoutEffect(() => theStage(section)?.show({ section, theme, pressed, light, mirror }), [section, theme, pressed, light, mirror]);
  return <div ref={host} className="scene" data-section={section} />;
}
