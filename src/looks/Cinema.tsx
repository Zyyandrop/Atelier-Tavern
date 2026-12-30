import { useLayoutEffect, useRef } from "react";
import "./cinema.css";
import type { ThemeMode, UiStyle } from "../types/models";

type Light = readonly [r: number, g: number, b: number];
/**
 * One lamp for everything in the window, words and pictures too. Without it each card is lit by itself, and that is
 * what makes a page look like a page and not like a place.
 */
interface Set {
  /** Where the lamp hangs, in parts of the window, and how far it reaches, in parts of the diagonal */
  at: readonly [number, number];
  reach: number;
  /** What is left of the light in the farthest corner. A print goes down to a half, but here words stand there */
  corner: number;
  /** What the lamp adds near it, and what the dark leans to: a print never gets quite black, and its shadows have a colour */
  warm: Light;
  dark: Light;
  /** Sun through the bars of a window: how much darker it is beside it */
  window?: number;
}
const SETS: Partial<Record<UiStyle, Record<ThemeMode, Set>>> = {
  premium_default: {
    dark: { at: [0.24, -0.06], reach: 0.62, corner: 0.72, warm: [0.052, 0.032, 0.013], dark: [0.004, 0.009, 0.012] },
    light: { at: [0.16, -0.10], reach: 0.95, corner: 0.82, warm: [0.022, 0.012, 0], dark: [0.014, 0.018, 0.024], window: 0.085 },
  },
  "1999": {
    dark: { at: [0.18, 0.02], reach: 0.72, corner: 0.74, warm: [0.034, 0.021, 0.008], dark: [0.003, 0.007, 0.007] },
    light: { at: [0.18, 0], reach: 0.95, corner: 0.82, warm: [0.022, 0.014, 0.002], dark: [0.012, 0.016, 0.016] },
  },
  "2077": {
    dark: { at: [0.20, -0.04], reach: 0.70, corner: 0.74, warm: [0.012, 0.022, 0.026], dark: [0.013, 0.008, 0.003] },
    light: { at: [0.20, -0.06], reach: 0.95, corner: 0.80, warm: [0.024, 0.018, 0.008], dark: [0.008, 0.018, 0.026] },
  },
};

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How much sun comes through: three by four panes, leaning, with edges that get softer the further they fall. */
function pane(x: number, y: number, w: number, h: number): number {
  const k = Math.min(w, h * 0.9), u = (x - w * 0.60 + (y - h * 0.36) * 0.42) / (k * 0.72), v = (y - h * 0.36 + (x - w * 0.60) * 0.20) / (k * 0.86);
  const soft = 0.030 + 0.050 * smooth(-0.6, 0.7, v), inside = (p: number) => smooth(-soft, soft, 0.5 - Math.abs(p));
  const bar = (p: number, n: number) => { const q = (p + 0.5) * n; return 1 - Math.exp(-(((q - Math.round(q)) / n / (0.012 + soft * 0.42)) ** 2)) * (Math.round(q) > 0 && Math.round(q) < n ? 0.82 : 0); };
  return inside(u) * inside(v) * bar(u, 3) * bar(v, 4);
}

/** The light of one window. The canvas adds light and takes it away at once: colour over alpha is what is added. */
function draw(canvas: HTMLCanvasElement, set: Set, light: number, width: number, height: number): void {
  // A fourth of the size is enough for something this soft
  const w = Math.max(8, Math.round(width / 4)), h = Math.max(8, Math.round(height / 4)), diagonal = Math.hypot(w, h);
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d")!, picture = g.createImageData(w, h), { data } = picture;
  const [lx, ly] = [set.at[0] * w, set.at[1] * h], fall = (x: number, y: number) => (1 + ((x - lx) ** 2 + (y - ly) ** 2) / (set.reach * diagonal) ** 2) ** -1.5;
  const near = fall(lx, 0), far = fall(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // 1 below the lamp, 0 in the far corner, the way light really falls off in between
    const lit = Math.min(1, Math.max(0, (fall(x, y) - far) / (near - far)));
    let take = (1 - lit) * (1 - set.corner);
    if (set.window) take = 1 - (1 - take) * (1 - set.window * (1 - pane(x, y, w, h)));
    take *= light;
    const add = [0, 1, 2].map((c) => light * (set.warm[c] * lit * lit + set.dark[c] * (1 - lit)));
    // What is added has to fit under the alpha here, so a little more is taken away and given back in its colour
    const a = Math.min(1, take + Math.max(...add)), i = (y * w + x) * 4, unrest = ((((x * 0.06711056 + y * 0.00583715) % 1) * 52.9829189) % 1) - 0.5;
    for (let c = 0; c < 3; c++) data[i + c] = a > 0 ? (add[c] / a) * 255 : 0;
    data[i + 3] = a * 255 + unrest;
  }
  g.putImageData(picture, 0, 0);
}

/** Lies over the whole window and lets every touch through. Not there without real light. */
export function Cinema({ look, theme, light }: { look: UiStyle; theme: ThemeMode; light: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const set = SETS[look]?.[theme];
  useLayoutEffect(() => {
    const it = canvas.current, host = it?.parentElement;
    if (!it || !host || !set) return;
    let size = "";
    const paint = () => {
      const now = `${host.clientWidth} ${host.clientHeight}`;
      if (now === size || !host.clientWidth || !host.clientHeight) return;
      size = now;
      draw(it, set, light, host.clientWidth, host.clientHeight);
    };
    paint();
    const watch = new ResizeObserver(paint);
    watch.observe(host);
    return () => watch.disconnect();
  }, [set, light]);
  return set && light > 0 ? <canvas ref={canvas} className="cinema" aria-hidden /> : null;
}
