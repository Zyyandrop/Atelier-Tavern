import { useEffect, useRef } from "react";
import type { SceneProps } from "..";
import licence from "./fonts/OFL-BodoniModa.txt?url";
import { Room } from "./room";

/**
 * An old inn after closing time: a tray under a lamp, and on it one thing made
 * of the same fifteen cards and two leaves of gold. A letter that is an inn, a
 * house of cards, a pen that is a gate, a metronome that is a tower.
 */
export default function Scene({ section, theme, pressed, light, wear, mirror }: SceneProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const room = useRef<Room>(null);
  useEffect(() => {
    const it = new Room(canvas.current!);
    room.current = it;
    if (!document.querySelector(`link[href="${licence}"]`)) {
      document.head.append(Object.assign(document.createElement("link"), { rel: "license", href: licence }));
    }
    return () => it.stop();
  }, []);
  useEffect(() => room.current?.used(light, wear), [light, wear]);
  useEffect(() => room.current?.polished(mirror), [mirror]);
  useEffect(() => room.current?.show(section, theme), [section, theme]);
  useEffect(() => room.current?.press(pressed), [pressed]);
  return <canvas ref={canvas} className="scene scene-1999" />;
}
