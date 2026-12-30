/**
 * What is in the air and on the tray of the room, drawn over its pictures: the cone of the lamp in the haze (it is only
 * a little lighter than what lies behind it), dust that is seen where light meets it, and the thing upside down in the
 * lacquer it stands on. All places are in the units of the room, 480 by 180.
 */
import type { Section } from "../../state/store";
import type { ThemeMode } from "../../types/models";

type Point = readonly [x: number, y: number];
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** How much light there is in the air at a place. By night the cone below the lamp, by day the sun through the window. */
export function lightAt(theme: ThemeMode, x: number, y: number): number {
  if (theme === "dark") {
    const down = (y - 20) / 140;
    if (down <= 0) return 0;
    const middle = 139 + 62 * down, wide = 26 + 96 * down, off = (x - middle) / wide;
    return Math.exp(-off * off * 1.5) * smooth(0, 0.07, down) * (1 - smooth(0.55, 1.1, down)) / (0.55 + 1.5 * down);
  }
  const across = (x - 330 + (y - 60) * 0.35) / 92;
  return 0.75 * Math.exp(-across * across) * smooth(-8, 26, y) * (1 - smooth(96, 158, y));
}

const cones = new Map<ThemeMode, HTMLCanvasElement>();
/** The cone, once for each light: uneven, as haze is, and without an edge. */
function cone(theme: ThemeMode): HTMLCanvasElement {
  const known = cones.get(theme);
  if (known) return known;
  const w = 240, h = 90, canvas = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = canvas.getContext("2d")!, picture = g.createImageData(w, h);
  const [r, gr, b] = theme === "dark" ? [255, 214, 150] : [255, 246, 222];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const haze = 0.82 + 0.10 * Math.sin(x * 0.043 + y * 0.071 + 1.3 * Math.sin(y * 0.05)) + 0.08 * Math.sin(x * 0.091 - y * 0.037 + 2);
    const unrest = ((((x * 0.06711056 + y * 0.00583715) % 1) * 52.9829189) % 1) - 0.5;
    picture.data.set([r, gr, b, Math.max(0, 62 * lightAt(theme, x * 2, y * 2) * haze + unrest)], (y * w + x) * 4);
  }
  g.putImageData(picture, 0, 0);
  cones.set(theme, canvas);
  return canvas;
}

let softDot: HTMLCanvasElement | undefined;
function dot(): HTMLCanvasElement {
  if (softDot) return softDot;
  softDot = Object.assign(document.createElement("canvas"), { width: 32, height: 32 });
  const g = softDot.getContext("2d")!, spot = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  for (const [at, a] of [[0, 1], [0.35, 0.72], [0.7, 0.2], [1, 0]]) spot.addColorStop(at, `rgba(255, 236, 204, ${a})`);
  g.fillStyle = spot;
  g.fillRect(0, 0, 32, 32);
  return softDot;
}

const MOTES = Array.from({ length: 46 }, (_, i) => {
  const r = (k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  return { x: r(1), y: r(2), deep: r(3), sway: 0.05 + 0.09 * r(4), turn: 0.35 + 1.1 * r(5), at: r(6) * 40, sinks: 0.4 + 1.1 * r(7) };
});

/** Haze and dust, as much as there is real light. `clock` in seconds. */
export function breathe(g: CanvasRenderingContext2D, theme: ThemeMode, light: number, clock: number, dust: boolean): void {
  if (light <= 0) return;
  g.save();
  g.globalCompositeOperation = "screen";
  g.globalAlpha = light;
  g.drawImage(cone(theme), 0, 0, 480, 180);
  if (dust) for (const m of MOTES) {
    // It hangs in warm air: up and down a little, to and fro, and hardly sinks. The room is 260 wide where it is seen
    const y = (((m.y * 150 + m.sinks * clock * 0.9) % 150) + 150) % 150 + 8 + 3 * Math.sin(clock * m.sway * 5 + m.at);
    const x = (theme === "dark" ? 62 : 232) + m.x * 210 + 9 * Math.sin(clock * m.sway + m.at) + 3.2 * Math.sin(clock * m.sway * 2.7 + m.at * 2);
    const lit = lightAt(theme, x, y), flash = 0.30 + 0.70 * Math.abs(Math.sin(clock * m.turn + m.at)) ** 5;
    if (lit < 0.03) continue;
    // What is near the lens is large and has no edge any more
    const size = m.deep < 0.82 ? 0.55 + 0.75 * m.deep : 2.2 + 7 * (m.deep - 0.82), strong = m.deep < 0.82 ? 0.75 : 0.13;
    g.globalAlpha = clamp(light * lit * 1.7) * flash * strong;
    g.drawImage(dot(), x - size, y - size, size * 2, size * 2);
  }
  g.restore();
}

/** Where each thing touches the tray: along its front, and round the corner. Measured in the pictures */
const FEET: Partial<Record<Section, readonly Point[]>> = {
  chat: [[191, 150], [289, 156], [311, 147]],
  discover: [[212, 151], [291, 142], [310, 140]],
  studio: [[180, 147], [312, 157], [328, 143]],
  settings: [[198, 147], [272, 157], [302, 143]],
};
const TRAY = { x: 251, y: 143, w: 99, h: 20.5 };
const sheets = new Map<string, HTMLCanvasElement>();
function sheet(name: string, w: number, h: number): CanvasRenderingContext2D {
  const canvas = sheets.get(name) ?? sheets.set(name, Object.assign(document.createElement("canvas"), { width: w, height: h })).get(name)!;
  return canvas.getContext("2d")!;
}

/**
 * The tray is lacquered, so what stands on it stands in it once more, turned over at the line where it touches. Near
 * that line the image is sharp, further down the lacquer blurs it. `from` is the canvas with the room as it is now.
 */
export function mirrored(g: CanvasRenderingContext2D, from: HTMLCanvasElement, thing: Section, strength: number): void {
  const feet = FEET[thing];
  if (!feet || strength <= 0) return;
  const m = g.getTransform(), box = { x: 140, y: 120, w: 222, h: 48 };
  // Sharp first, then once more at a fourth of the size, which is the cheapest blur there is
  for (const [name, k, reach, share] of [["sharp", 2, 11, 0.85], ["soft", 0.5, 28, 0.60]] as const) {
    const s = sheet(name, box.w * k, box.h * k);
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.globalCompositeOperation = "copy";
    s.fillStyle = "#0000";
    s.fillRect(0, 0, 1, 1);
    s.globalCompositeOperation = "source-over";
    for (let i = 1; i < feet.length; i++) {
      const [x0, y0] = feet[i - 1], [x1, y1] = feet[i], lean = (y1 - y0) / (x1 - x0), first = i === 1 ? box.x : x0, last = i === feet.length - 1 ? box.x + box.w : x1;
      const foot = (x: number) => y0 + (x - x0) * lean;
      s.save();
      s.setTransform(k, 0, 0, k, -box.x * k, -box.y * k);
      s.beginPath();
      s.moveTo(first, foot(first)); s.lineTo(last, foot(last)); s.lineTo(last, 180); s.lineTo(first, 180);
      s.clip();
      // y becomes 2 · foot(x) - y
      s.transform(1, 2 * lean, 0, -1, 0, 2 * (y0 - x0 * lean));
      s.drawImage(from, (box.x - 4) * m.a + m.e, 60 * m.d + m.f, (box.w + 8) * m.a, 100 * m.d, box.x - 4, 60, box.w + 8, 100);
      s.restore();
    }
    // Only in the lacquer, and less the further it is from what it shows
    s.setTransform(k, 0, 0, k, -box.x * k, -box.y * k);
    s.globalCompositeOperation = "destination-in";
    const low = Math.max(...feet.map(([, y]) => y)), high = Math.min(...feet.map(([, y]) => y)), fade = s.createLinearGradient(0, high, 0, low + reach);
    fade.addColorStop(0, "#000"); fade.addColorStop(0.45, "#0009"); fade.addColorStop(1, "#0000");
    s.fillStyle = fade;
    s.fillRect(box.x, box.y, box.w, box.h);
    s.save();
    s.translate(TRAY.x, TRAY.y);
    s.scale(TRAY.w, TRAY.h);
    const round = s.createRadialGradient(0, 0, 0, 0, 0, 1);
    round.addColorStop(0, "#000"); round.addColorStop(0.9, "#000"); round.addColorStop(1, "#0000");
    s.fillStyle = round;
    s.fillRect(-2, -2, 4, 4);
    s.restore();
    g.save();
    g.globalCompositeOperation = "screen";
    g.globalAlpha = strength * share;
    g.drawImage(s.canvas, box.x, box.y, box.w, box.h);
    g.restore();
  }
}
