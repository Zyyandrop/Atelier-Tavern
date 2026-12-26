// The scene alone, for looking at it: scene.html?w=303&h=180&theme=dark&section=chat
// window.show({ section, theme, pressed }) changes it.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import Scene from "../../src/looks/2077/Scene";
import type { SceneProps } from "../../src/looks";
import "../../src/looks/2077/look.css";

const asked = new URLSearchParams(location.search);
function Alone() {
  const [props, setProps] = useState<SceneProps>({
    section: (asked.get("section") ?? "chat") as SceneProps["section"],
    theme: (asked.get("theme") ?? "dark") as SceneProps["theme"],
    pressed: null,
  });
  document.documentElement.dataset.theme = props.theme;
  useEffect(() => {
    Object.assign(window, { show: (next: Partial<SceneProps>) => setProps((now) => ({ ...now, ...next })) });
  }, []);
  return (
    <div style={{ position: "relative", width: `${asked.get("w") ?? 303}px`, height: `${asked.get("h") ?? 180}px` }}>
      <Scene {...props} />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Alone />);
