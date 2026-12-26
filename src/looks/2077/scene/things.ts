import type { Section } from "../../../state/store";
import { ALL, Builder, NONE, scaled, type Finish, type Plate, type Vec } from "./plates";

const BODY: Finish = { tone: 0.26 };
const TRIM: Finish = { tone: 0.42 };
const DARK: Finish = { tone: 0.1 };
const MARK: Finish = { tone: 0.5, glow: 0.8 };
const LAMP: Finish = { tone: 0.6, warm: 1 };

/** Chats: two mugs, set down across from each other. */
function mugs(): Plate[] {
  const b = new Builder();
  const mug = (r: number, h: number, hand: number) => {
    const n = 12;
    const belly = (y: number) => r * (1 - 0.1 * (y / h));
    b.ring(n, belly(0) * 1.05, 0, belly(0.05), 0.05, { lower: 1, upper: 0.35, ridge: 0.1, finish: TRIM });
    b.ring(n, belly(0.05), 0.05, belly(h), h, { lower: 0, upper: 1, ridge: 0.22, finish: BODY });
    // A hoop, the rim, and what is in it
    b.ring(n, belly(h * 0.74) + 0.014, h * 0.74, belly(h * 0.84) + 0.014, h * 0.84, { lower: 0.8, upper: 0.8, ridge: 0, finish: TRIM });
    b.ring(n, belly(h), h, belly(h) - 0.035, h, { lower: 0, upper: 0.7, ridge: 0, finish: TRIM });
    b.disc(n, belly(h) - 0.03, h - 0.035, 0, LAMP);
    const out = r * hand;
    const way: Vec[] = [
      [out * 0.9, h * 0.88, 0], [out * 1.42, h * 0.88, 0], [out * 1.72, h * 0.7, 0],
      [out * 1.72, h * 0.36, 0], [out * 1.42, h * 0.18, 0], [out * 0.95, h * 0.18, 0],
    ];
    for (let i = 1; i < way.length; i++) b.stick(way[i - 1], way[i], 0.06, 0.62, BODY);
  };
  b.place([-0.2, 0, -0.06], 0.22, () => mug(0.275, 0.74, -1));
  b.place([0.33, 0, 0.16], 0.3, () => mug(0.19, 0.46, 1));
  return b.plates;
}

/** Workshop: a stall of the night market, with cards on it. */
function stall(): Plate[] {
  const b = new Builder();
  const front = 0.3, back = -0.28, wide = 0.56;
  b.box(0, 0, 0, wide * 2 - 0.08, 0.27, 0.5, 0.8, BODY, "frlk");
  b.box(0, 0.27, 0.02, wide * 2 + 0.06, 0.045, 0.62, 1, TRIM);
  for (const x of [-0.345, 0, 0.345]) b.sheet(x, 0.135, 0.253, 0.29, 0.17, scaled(ALL, 0.45), DARK);
  // The wall behind and the cards on it
  b.quad([-wide + 0.02, 0.31, back], [wide - 0.02, 0.31, back], [wide - 0.02, 0.86, back], [-wide + 0.02, 0.86, back], [0, 0.5, 0, 0.5], DARK);
  const card = (x: number, y: number, z: number, h: number, lean: number) => {
    const w = h * 0.7;
    b.sheet(x, y, z, w, h, scaled(ALL, 0.9), { tone: 0.46 }, lean);
    // Whom it shows: two ears and a head
    const up = (dy: number): readonly [number, number] => [y + dy * Math.cos(lean), z + 0.006 - dy * Math.sin(lean)];
    const [low, lowZ] = up(-h * 0.24), [mid, midZ] = up(h * 0.06), [tip, tipZ] = up(h * 0.27);
    const s = w * 0.27;
    b.quad([x - s * 0.55, low, lowZ], [x + s * 0.55, low, lowZ], [x + s, mid, midZ], [x - s, mid, midZ], NONE, MARK);
    b.tri([x - s, mid, midZ], [x - s * 0.15, mid, midZ], [x - s * 0.9, tip, tipZ], [0, 0, 0], MARK);
    b.tri([x + s * 0.15, mid, midZ], [x + s, mid, midZ], [x + s * 0.9, tip, tipZ], [0, 0, 0], MARK);
  };
  for (const x of [-0.39, -0.13, 0.13, 0.39]) card(x, 0.585, back + 0.02, 0.26, 0);
  for (const x of [-0.3, 0.02, 0.34]) card(x, 0.42, 0.2, 0.2, 0.3);
  for (const x of [-wide, wide]) {
    b.stick([x, 0.31, front - 0.03], [x, 0.76, front - 0.03], 0.035, 0.7, TRIM);
    b.stick([x, 0.31, back], [x, 0.95, back], 0.035, 0.5, TRIM);
  }
  // The awning, in stripes, with its edge hanging down
  const n = 8, l = -wide - 0.07, step = (wide * 2 + 0.14) / n;
  const high = 0.98, low = 0.76, z0 = back - 0.02, z1 = front + 0.14;
  for (let i = 0; i < n; i++) {
    const x = l + i * step, x2 = x + step;
    const finish = i % 2 ? { tone: 0.16 } : { tone: 0.5, glow: 0.3 };
    b.quad([x, low, z1], [x2, low, z1], [x2, high, z0], [x, high, z0], [1, 0.25, 1, i === 0 ? 1 : 0.25], finish);
    b.quad([x + step * 0.25, low - 0.1, z1], [x2 - step * 0.25, low - 0.1, z1], [x2, low, z1], [x, low, z1], [0.9, 0.9, 0, 0.9], finish);
  }
  // Two lamps under it
  for (const x of [-0.43, 0.43]) {
    b.place([x, 0.5, front + 0.06], 0, () => {
      b.stick([0, 0.14, 0], [0, 0.27, 0], 0.01, 0.4, TRIM);
      b.ring(6, 0.036, 0, 0.062, 0.05, { lower: 0.5, upper: 0, ridge: 0, finish: LAMP });
      b.ring(6, 0.062, 0.05, 0.036, 0.14, { lower: 0, upper: 0.5, ridge: 0, finish: LAMP });
    });
  }
  return b.plates;
}

/** Studio: a typewriter with a sheet in it, on which somebody comes into being. */
function typewriter(): Plate[] {
  const b = new Builder();
  const half = 0.47;
  // Seen from its right side, the front to the left: drawn flat, then stood up
  const side: ReadonlyArray<readonly [number, number]> = [
    [0.44, 0.03], [0.44, 0.1], [0.08, 0.2], [0.02, 0.36], [-0.26, 0.36], [-0.4, 0.24], [-0.4, 0.03],
  ];
  const cheek = (x: number, light: number) => {
    const at = (i: number): Vec => [x, side[i][1], side[i][0]];
    b.quad(at(0), at(6), at(2), at(1), [light, 0, light, light], BODY);
    b.quad(at(6), at(5), at(3), at(2), [light, 0, 0, light], BODY);
    b.tri(at(5), at(4), at(3), [light, light, 0], BODY);
  };
  cheek(half, 1);
  cheek(-half, 1);
  const across = (i: number, k: number, light: Plate["edges"], finish: Finish) =>
    b.quad([-half, side[i][1], side[i][0]], [half, side[i][1], side[i][0]], [half, side[k][1], side[k][0]], [-half, side[k][1], side[k][0]], light, finish);
  across(0, 1, [1, 0, 1, 0], BODY);
  across(1, 2, [0, 0, 0.7, 0], DARK);
  across(2, 3, [0, 0, 1, 0], BODY);
  across(3, 4, [0, 0, 0.8, 0], BODY);
  across(4, 5, [0, 0, 0.6, 0], BODY);
  across(5, 6, [0, 0, 0.6, 0], BODY);
  b.sheet(0, 0.275, 0.055, 0.34, 0.075, scaled(ALL, 0.5), DARK, 0.36);
  // Keys in three rows and the bar
  const slope = 0.1 / 0.36;
  for (let row = 0; row < 3; row++) {
    const z = 0.15 + row * 0.085, keys = 9;
    for (let i = 0; i < keys; i++) {
      const x = (i - (keys - 1) / 2) * 0.088 + (row % 2 ? 0.02 : -0.02);
      b.box(x, 0.2 - (z - 0.08) * slope, z, 0.056, 0.034, 0.052, 0.85, { tone: 0.55, glow: 0.12 }, "ft");
    }
  }
  b.box(0, 0.2 - 0.32 * slope, 0.4, 0.42, 0.03, 0.04, 0.85, { tone: 0.55, glow: 0.12 }, "ft");
  // Roller, its knobs, the lever
  const roll = (x0: number, x1: number, r: number, light: number, ends: boolean, finish: Finish) => {
    const n = 8;
    const at = (i: number, x: number): Vec => {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      return [x, 0.44 + Math.cos(a) * r, -0.16 + Math.sin(a) * r];
    };
    for (let i = 0; i < n; i++) b.quad(at(i, x1), at(i, x0), at(i + 1, x0), at(i + 1, x1), [0.14, light, 0, light], finish);
    if (ends) for (const x of [x0, x1]) for (let i = 0; i < 3; i++) b.quad(at(7 - i, x), at(i, x), at(i + 1, x), at(6 - i, x), NONE, finish);
  };
  roll(-0.46, 0.46, 0.075, 0.9, true, TRIM);
  roll(-0.56, -0.5, 0.055, 0.9, true, TRIM);
  roll(0.5, 0.56, 0.055, 0.9, true, TRIM);
  b.stick([-0.47, 0.47, -0.1], [-0.6, 0.6, 0.0], 0.022, 0.8, TRIM);
  // The sheet: out of the roller, up, and a little back
  const w = 0.27, sheet: Array<readonly [number, number]> = [[0.5, -0.1], [0.62, -0.12], [0.98, -0.2]];
  for (let i = 1; i < sheet.length; i++) {
    const [y0, z0] = sheet[i - 1], [y1, z1] = sheet[i];
    b.quad([-w, y0, z0], [w, y0, z0], [w, y1, z1], [-w, y1, z1], [0, 1, i === 2 ? 1 : 0, 1], { tone: 0.8, glow: 0.1 });
  }
  const on = (y: number): number => (y < 0.62 ? -0.1 - (y - 0.5) / 6 : -0.12 - ((y - 0.62) * 0.08) / 0.36) + 0.008;
  const line = (x: number, y: number, long: number, thick = 0.014) =>
    b.quad([x, y, on(y)], [x + long, y, on(y)], [x + long, y + thick, on(y + thick)], [x, y + thick, on(y + thick)], NONE, MARK);
  b.quad([-0.2, 0.74, on(0.74)], [-0.02, 0.74, on(0.74)], [-0.02, 0.93, on(0.93)], [-0.2, 0.93, on(0.93)], scaled(ALL, 0.7), { tone: 0.6 });
  b.quad([-0.14, 0.77, on(0.77) + 0.004], [-0.08, 0.77, on(0.77) + 0.004], [-0.06, 0.84, on(0.84) + 0.004], [-0.16, 0.84, on(0.84) + 0.004], NONE, MARK);
  b.tri([-0.16, 0.84, on(0.84) + 0.004], [-0.115, 0.84, on(0.84) + 0.004], [-0.158, 0.9, on(0.9) + 0.004], [0, 0, 0], MARK);
  b.tri([-0.105, 0.84, on(0.84) + 0.004], [-0.06, 0.84, on(0.84) + 0.004], [-0.062, 0.9, on(0.9) + 0.004], [0, 0, 0], MARK);
  for (const [i, long] of [0.17, 0.17, 0.11].entries()) line(0.03, 0.9 - i * 0.055, long);
  for (const [i, long] of [0.4, 0.33].entries()) line(-0.2, 0.68 - i * 0.055, long);
  return b.plates;
}

/** Settings: a wireless, with a dial and two knobs to turn. */
function wireless(): Plate[] {
  const b = new Builder();
  const w = 0.55, h = 0.6, c = 0.1, z0 = 0.17, z1 = -0.19;
  b.extrude([[-w, 0.03], [w, 0.03], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c]], z0, z1, [[0, 1, 2, 5], [5, 2, 3, 4]], { finish: BODY, back: 0.7 });
  for (const x of [-0.42, 0.42]) b.box(x, 0, 0, 0.12, 0.03, 0.26, 0.6, TRIM, "frl");
  // Loudspeaker: a frame with cut corners and slats
  const cx = -0.255, cy = 0.31, r = 0.215, k = 0.075, f = z0 + 0.022;
  const hole: ReadonlyArray<readonly [number, number]> = [
    [cx - r + k, cy - r], [cx + r - k, cy - r], [cx + r, cy - r + k], [cx + r, cy + r - k],
    [cx + r - k, cy + r], [cx - r + k, cy + r], [cx - r, cy + r - k], [cx - r, cy - r + k],
  ];
  b.extrude(hole, f, z0, [[0, 1, 2, 7], [7, 2, 3, 6], [6, 3, 4, 5]], { finish: DARK, side: TRIM, back: 0, ridge: 0.3 });
  for (let i = 0; i < 6; i++) {
    const y = cy - r + 0.062 + i * 0.061;
    const short = i === 0 || i === 5 ? 0.05 : 0.02;
    b.box(cx, y, f + 0.008, (r - short) * 2, 0.026, 0.02, 0.62, TRIM, "ft");
  }
  // Dial: lit from inside, with marks and a needle
  const dx = 0.255, dy = 0.45, dw = 0.42, dh = 0.15;
  b.box(dx, dy - dh / 2 - 0.014, z0 + 0.008, dw + 0.028, dh + 0.028, 0.02, 0.9, TRIM, "frlt");
  b.sheet(dx, dy, z0 + 0.022, dw, dh, scaled(ALL, 0.3), LAMP);
  for (let i = 0; i < 11; i++) {
    const long = i % 5 === 0 ? 0.07 : 0.042;
    b.sheet(dx - dw / 2 + 0.03 + i * 0.036, dy + dh / 2 - 0.02 - long / 2, z0 + 0.026, 0.009, long, NONE, { tone: 0.0 });
  }
  b.sheet(dx + 0.058, dy - 0.005, z0 + 0.03, 0.014, dh - 0.02, scaled(ALL, 0.0), { tone: 0.0, glow: 1 });
  // Knobs, each with a mark that says where it stands
  const knob = (x: number, y: number, size: number, turn: number) => {
    const n = 10;
    const at = (i: number, s: number): readonly [number, number] => {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      return [x + Math.cos(a) * s, y + Math.sin(a) * s];
    };
    const round = Array.from({ length: n }, (_, i) => at(i, size));
    b.extrude(round, z0 + 0.085, z0, [[0, 1, 8, 9], [1, 2, 7, 8], [2, 3, 6, 7], [3, 4, 5, 6]], { finish: TRIM, side: BODY, ridge: 0.3, back: 0.6 });
    const s = Math.sin(turn), co = Math.cos(turn), z = z0 + 0.09;
    const p = (along: number, off: number): Vec => [x + s * along + co * off, y + co * along - s * off, z];
    b.quad(p(size * 0.25, 0.01), p(size * 0.25, -0.01), p(size * 0.9, -0.01), p(size * 0.9, 0.01), NONE, { tone: 0.7, glow: 1 });
  };
  knob(0.15, 0.19, 0.095, 0.7);
  knob(0.385, 0.19, 0.095, -0.5);
  // Handle and aerial
  const grip: Vec[] = [[-0.24, h, -0.02], [-0.19, h + 0.085, -0.02], [0.13, h + 0.085, -0.02], [0.18, h, -0.02]];
  for (let i = 1; i < grip.length; i++) b.stick(grip[i - 1], grip[i], 0.036, 0.8, TRIM);
  b.box(0.38, h - 0.02, -0.1, 0.06, 0.05, 0.06, 0.7, TRIM);
  b.stick([0.38, h + 0.02, -0.1], [0.47, h + 0.2, -0.12], 0.022, 0.8, TRIM);
  b.stick([0.47, h + 0.2, -0.12], [0.565, h + 0.39, -0.14], 0.013, 0.9, TRIM);
  return b.plates;
}

export const THINGS: Record<Section, () => Plate[]> = { chat: mugs, discover: stall, studio: typewriter, settings: wireless };
