// Draws what makes the flat things of 1999 real: how light from the side finds the tooth of the paper (raked), and
// what years of use leave on desk and paper (worn-*). At full strength, on nothing: src/looks/wear.ts lays them over
// the clean pictures, as strong as the two sliders in the settings say.
//
// Marks have a reason. Scratches lie where things are pushed about, and one sees them where the lamp grazes
// the surface. A cup stands where a hand can reach it. Dust and dirt gather where nobody wipes.
// Run it after a change: node scripts/look-1999/wear.mjs
import { writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const OUT = new URL("../../src/looks/1999/media/", import.meta.url);
const browser = await chromium.launch({ channel: process.env.ATELIER_BROWSER || "msedge" });
const page = await browser.newPage();
const made = await page.evaluate(drawAll);
await browser.close();
for (const [name, data] of Object.entries(made)) {
  const bytes = Buffer.from(data.split(",")[1], "base64");
  writeFileSync(new URL(`${name}.webp`, OUT), bytes);
  console.log(name, bytes.length);
}

/** Runs in the page. */
function drawAll() {
  const TAU = Math.PI * 2;

  const dice = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const sheet = (w, h) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
    return [canvas, canvas.getContext("2d")];
  };

  /** Soft uneven clouds: dirt, damp, a cloth that went over it once. */
  function clouds(g, w, h, rnd, count, size, color, most) {
    for (let i = 0; i < count; i++) {
      const x = rnd() * w, y = rnd() * h, r = size * (0.4 + rnd() * 0.9), a = most * (0.3 + 0.7 * rnd());
      const spot = g.createRadialGradient(x, y, 0, x, y, r);
      spot.addColorStop(0, color(a));
      spot.addColorStop(0.55, color(a * 0.5));
      spot.addColorStop(1, color(0));
      g.fillStyle = spot;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }

  /** Thin lines, hardly bent, most of them the way an arm moves. Each has a dark side, or it is only a hair. */
  function scratches(g, rnd, count, { at, long, lean, lit, dark, most }) {
    g.lineCap = "round";
    for (let i = 0; i < count; i++) {
      const [x, y] = at(), a = lean + (rnd() - 0.5) * (rnd() < 0.75 ? 0.7 : 2.8), l = long * (0.15 + rnd() ** 2.4 * 1.4), bend = (rnd() - 0.5) * l * 0.12;
      const dx = Math.cos(a) * l, dy = Math.sin(a) * l, deep = rnd() ** 3;
      const line = (off) => { g.beginPath(); g.moveTo(x, y + off); g.quadraticCurveTo(x + dx / 2 - dy * 0.02 + bend, y + dy / 2 + bend + off, x + dx, y + dy + off); g.stroke(); };
      g.globalAlpha = most * (0.18 + 0.82 * deep);
      g.lineWidth = 0.5 + deep * 0.7;
      if (deep > 0.25) { g.strokeStyle = dark; line(-0.8); }
      g.strokeStyle = lit;
      line(0);
    }
    g.globalAlpha = 1;
  }

  /** The foot of a cup: never closed, darkest where the drop ran together. */
  function ring(g, x, y, r, rnd, color, most) {
    const from = rnd() * TAU;
    g.strokeStyle = color;
    for (let i = 0; i < 90; i++) {
      const a = from + (i / 90) * TAU * 0.86, wet = 0.25 + 0.75 * Math.abs(Math.sin(i * 0.09 + from) * Math.sin(i * 0.037 + 1));
      g.globalAlpha = most * wet * Math.min(1, i / 10, (90 - i) / 14);
      g.lineWidth = 1 + 1.8 * wet;
      g.beginPath();
      g.arc(x + rnd() * 0.5, y + rnd() * 0.5, r + Math.sin(i * 0.21) * 0.5, a, a + (TAU / 90) * 1.05);
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  function specks(g, w, h, rnd, count, color, most, size = 1) {
    g.fillStyle = color;
    for (let i = 0; i < count; i++) {
      g.globalAlpha = most * (0.2 + 0.8 * rnd() ** 2);
      const s = size * (0.5 + rnd());
      g.fillRect(rnd() * w, rnd() * h, s, s);
    }
    g.globalAlpha = 1;
  }

  /** The desk of the night porter, as large as the window: polished by sleeves at its front, scratched, with two cups that were too full. */
  function desk(dark, wide) {
    const w = wide ? 1440 : 720, h = wide ? 900 : 1560, k = wide ? 1 : 1.7, [canvas, g] = sheet(w, h), rnd = dice(41);
    const lit = dark ? "#f3dcb4" : "#fffdf4", shade = dark ? "#000000" : "#3f3a28";
    // Where sleeves and papers have gone to and fro
    g.save();
    g.translate(w * 0.52, h * 0.7);
    g.scale(w * 0.46, h * 0.24);
    const sheen = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    sheen.addColorStop(0, dark ? "rgba(214, 196, 160, 0.07)" : "rgba(255, 253, 244, 0.2)");
    sheen.addColorStop(1, "rgba(214, 196, 160, 0)");
    g.fillStyle = sheen;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
    clouds(g, w, h, rnd, 26, 150 * k, (a) => `rgba(${dark ? "0, 0, 0" : "74, 66, 40"}, ${a})`, dark ? 0.2 : 0.075);
    clouds(g, w, h, rnd, 9, 90 * k, (a) => `rgba(${dark ? "168, 150, 116" : "255, 252, 240"}, ${a})`, dark ? 0.045 : 0.14);
    const near = () => {
      const a = rnd() * TAU, r = Math.sqrt(rnd());
      return rnd() < 0.7 ? [w * (0.5 + 0.44 * r * Math.cos(a)), h * (0.62 + 0.3 * r * Math.sin(a))] : [rnd() * w, rnd() * h];
    };
    scratches(g, rnd, 300, { at: near, long: 90 * k, lean: -0.28, lit, dark: shade, most: dark ? 0.24 : 0.55 });
    scratches(g, rnd, 9, { at: near, long: 300 * k, lean: 0.35, lit, dark: shade, most: dark ? 0.28 : 0.6 });
    const cups= wide ? [[0.83, 0.71], [0.862, 0.755], [0.43, 0.9]] : [[0.8, 0.6], [0.86, 0.632], [0.16, 0.86]];
    for (const [x, y] of cups) ring(g, w * x, h * y, 37 * k, rnd, dark ? "#030504" : "#5d4a26", dark ? 0.75 : 0.42);
    // Ink that was shaken off a pen
    g.fillStyle = dark ? "#020403" : "#22302b";
    for (let i = 0; i < 16; i++) { g.globalAlpha = 0.16 + 0.3 * rnd(); g.beginPath(); g.arc(w * 0.3 + rnd() ** 2 * 120 * k, h * 0.77 + rnd() ** 2 * 60 * k, (0.5 + rnd() ** 4 * 2.6) * k, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    specks(g, w, h, rnd, 900, lit, dark ? 0.13 : 0.3, k * 0.8);
    return canvas;
  }

  /** Paper that has been in many hands: browned, folded once, with spots of damp. A tile, so nothing goes over its edges. */
  function paper() {
    const w = 520, h = 760, [canvas, g] = sheet(w, h), rnd = dice(97);
    const inside = (m) => [m + rnd() * (w - 2 * m), m + rnd() * (h - 2 * m)];
    for (let i = 0; i < 11; i++) {
      const [x, y] = inside(110), r = 40 + rnd() * 68, a = 0.05 + rnd() * 0.075, spot = g.createRadialGradient(x, y, r * 0.2, x, y, r);
      spot.addColorStop(0, `rgba(118, 78, 34, ${a})`);
      spot.addColorStop(0.8, `rgba(118, 78, 34, ${a * 0.7})`);
      spot.addColorStop(1, "rgba(118, 78, 34, 0)");
      g.fillStyle = spot;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Foxing: small rusty spots, in families
    for (let f = 0; f < 7; f++) {
      const [x, y] = inside(60);
      for (let i = 0; i < 7; i++) {
        const r = 0.7 + rnd() ** 3 * 3.6;
        g.fillStyle = `rgba(122, 70, 26, ${0.1 + rnd() * 0.2})`;
        g.beginPath(); g.arc(x + (rnd() - 0.5) * 66, y + (rnd() - 0.5) * 66, r, 0, TAU); g.fill();
      }
    }
    // One fold down, one across, the edge of it lit; it is not pressed equally everywhere
    const fold = (x0, y0, x1, y1) => {
      const n = 46, across = Math.abs(x1 - x0) > Math.abs(y1 - y0);
      for (let i = 0; i < n; i++) {
        const p = i / n, q = (i + 1) / n, a = Math.sin(p * Math.PI) ** 0.5 * (0.45 + 0.55 * rnd());
        for (const [off, color, most] of [[0, "#4a3110", 0.15], [1.1, "#fffaf0", 0.36]]) {
          g.strokeStyle = color; g.globalAlpha = a * most; g.lineWidth = 0.9;
          g.beginPath(); g.moveTo(x0 + (x1 - x0) * p + (across ? 0 : off), y0 + (y1 - y0) * p + (across ? off : 0)); g.lineTo(x0 + (x1 - x0) * q + (across ? 0 : off), y0 + (y1 - y0) * q + (across ? off : 0)); g.stroke();
        }
      }
    };
    fold(18, 246, w - 18, 252);
    fold(18, 548, w - 18, 541);
    fold(334, 26, 329, h - 26);
    g.globalAlpha = 1;
    scratches(g, rnd, 38, { at: () => [...inside(70)], long: 34, lean: 0.5, lit: "#fffdf6", dark: "#5a4320", most: 0.2 });
    ring(g, 396, 636, 33, rnd, "#6b431a", 0.18);
    specks(g, w, h, rnd, 260, "#4e3412", 0.22, 0.9);
    return canvas;
  }

  /** The tooth of the paper: pressed fibres, and a sheet that is never quite flat, seen in light from the upper left. A tile. */
  function tooth() {
    const n = 720, [canvas, g] = sheet(n, n), rnd = dice(23), high = new Float32Array(n * n);
    const swell = (cells, most) => {
      const at = Float32Array.from({ length: cells * cells }, rnd), size = n / cells;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = x / size, v = y / size, i = Math.floor(u), j = Math.floor(v), a = (u - i) ** 2 * (3 - 2 * (u - i)), b = (v - j) ** 2 * (3 - 2 * (v - j));
        const p = (dx, dy) => at[((j + dy) % cells) * cells + ((i + dx) % cells)];
        high[y * n + x] += most * ((p(0, 0) * (1 - a) + p(1, 0) * a) * (1 - b) + (p(0, 1) * (1 - a) + p(1, 1) * a) * b);
      }
    };
    swell(5, 20); swell(14, 2.6); swell(120, 0.5); swell(240, 0.6); swell(360, 0.45);
    for (let f = 0; f < 2200; f++) {
      let x = rnd() * n, y = rnd() * n, a = rnd() * TAU;
      const bend = (rnd() - 0.5) * 0.12, up = 0.12 + rnd() * 0.36;
      for (let i = 0; i < 14 + rnd() * 40; i++) { high[(((y | 0) + n) % n) * n + (((x | 0) + n) % n)] += up; x += Math.cos(a); y += Math.sin(a); a += bend; }
    }
    const picture = g.createImageData(n, n), d = picture.data;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const here = high[y * n + x], s = here - high[((y + n - 1) % n) * n + ((x + n - 1) % n)], o = (y * n + x) * 4;
      d.set(s > 0 ? [255, 246, 226, Math.min(105, s * 70)] : [40, 24, 6, Math.min(92, -s * 58)], o);
    }
    g.putImageData(picture, 0, 0);
    return canvas;
  }


  /** One sees a scratch where the light grazes it: near the lamp at the upper left, less and less away from it. */
  const byLamp = (g, w, h) => {
    const pool = g.createRadialGradient(w * 0.2, h * 0.16, 0, w * 0.2, h * 0.16, Math.hypot(w, h) * 0.95);
    pool.addColorStop(0, "#000"); pool.addColorStop(0.55, "#000b"); pool.addColorStop(1, "#0006");
    g.fillStyle = pool;
    g.fillRect(0, 0, w, h);
  };

  const made = {}, keep = (name, canvas) => { made[name] = canvas.toDataURL("image/webp", 0.82); };
  for (const dark of [true, false]) for (const wide of [true, false]) {
    const canvas = desk(dark, wide), g = canvas.getContext("2d");
    g.globalCompositeOperation = "destination-in";
    byLamp(g, canvas.width, canvas.height);
    keep(`worn-desk-${wide ? "wide" : "tall"}-${dark ? "dark" : "light"}`, canvas);
  }
  keep("worn-paper", paper());
  keep("raked", tooth());
  return made;
}
