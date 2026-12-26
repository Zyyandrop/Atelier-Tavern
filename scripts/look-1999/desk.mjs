// Paints what lies behind every page of the 1999 look: the top of a desk, the light of a window with
// bars across it, a pool below the one lamp. Its cover is smooth, linoleum that has been waxed for years: words
// stand on it, so there is no grain, only the way of the cloth. What use has left on it is drawn by src/looks/wear.ts.
// Run it after a change: node scripts/look-1999/desk.mjs
import { writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const OUT = new URL("../../src/looks/1999/media/", import.meta.url);
const browser = await chromium.launch({ channel: process.env.ATELIER_BROWSER || "msedge" });
const page = await browser.newPage();
for (const theme of ["dark", "light"]) {
  for (const [shape, w, h] of [["wide", 1440, 900], ["tall", 720, 1560]]) {
    const data = await page.evaluate(paint, { theme, shape, w, h });
    const bytes = Buffer.from(data.split(",")[1], "base64");
    writeFileSync(new URL(`desk-${shape}-${theme}.webp`, OUT), bytes);
    console.log(shape, theme, bytes.length);
  }
}
await browser.close();

function paint({ theme, shape, w, h }) {
  const dark = theme === "dark", tall = shape === "tall", k = tall ? 2 : 1;
  // Colours in linear light: shade, what the window adds, what the lamp adds
  const lin = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
  const shade = lin(dark ? "#121a16" : "#b4b8a5"), sun = lin(dark ? "#24312a" : "#e4deca"), lamp = lin(dark ? "#4a3423" : "#efe0bd");
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const field = (cell) => {
    const n = Math.ceil(Math.max(w, h) / cell) + 3, v = Array.from({ length: n * n }, rnd);
    return (x, y) => {
      const i = Math.floor(x / cell), j = Math.floor(y / cell), s = (t) => t * t * (3 - 2 * t), a = s(x / cell - i), b = s(y / cell - j);
      const at = (p, q) => v[(q % n) * n + (p % n)];
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b - 0.5;
    };
  };
  const clouds = field(260 * k), cloth = field(90 * k);
  const step = (e, x) => { const t = Math.min(1, Math.max(0, x / e + 0.5)); return t * t * (3 - 2 * t); };
  // The window: panes between bars, lying aslant, softer the further the light has come
  const lean = tall ? -0.36 : -0.52, ox = tall ? 250 : 760, oy = tall ? 250 : -60;
  const pane = tall ? [172, 250] : [150, 196], bar = tall ? 26 : 20, cols = tall ? 3 : 4, rows = 4;
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const g = canvas.getContext("2d"), image = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = y - oy + (x - ox) * 0.2, u = x - ox - v * lean;
      const soft = (tall ? 14 : 9) + Math.max(0, v) * 0.045;
      let light = 0;
      for (let c = 0; c < cols; c++) {
        const l = c * (pane[0] + bar), across = step(soft, u - l) * step(soft, l + pane[0] - u);
        if (across > 0) for (let r = 0; r < rows; r++) {
          const t = r * (pane[1] + bar);
          light += across * step(soft * 1.2, v - t) * step(soft * 1.2, t + pane[1] - v);
        }
      }
      light *= Math.max(0, 1 - Math.max(0, v) / (rows * (pane[1] + bar)) * 0.55);
      // The lamp of the still life hangs at the upper left. There is no other
      const lx = (x - w * 0.16) / (w * (tall ? 0.95 : 0.5)), ly = (y - h * 0.1) / (h * (tall ? 0.36 : 0.62));
      const warm = Math.exp(-(lx * lx + ly * ly) * 2.2);
      const ex = (x / w - 0.5) * 2, ey = (y / h - 0.46) * 2, corner = Math.min(1, (ex * ex * 0.62 + ey * ey * 0.62));
      const dim = 1 - (dark ? 0.6 : 0.3) * corner ** 1.5;
      const wax = cloth(x * 0.34 + y * 0.12, y * 1.1 + 400 * k), skin = 1 + clouds(x, y) * (dark ? 0.26 : 0.075) + wax * (dark ? 0.1 : 0.022);
      const i = (y * w + x) * 4;
      for (let q = 0; q < 3; q++) {
        const c = (shade[q] + (sun[q] - shade[q]) * light + lamp[q] * warm * (dark ? 0.4 : 0.08)) * dim * skin;
        image.data[i + q] = 255 * Math.min(1, c) ** (1 / 2.2) + rnd() * 1.6 - 0.3;
      }
      image.data[i + 3] = 255;
    }
  }
  g.putImageData(image, 0, 0);
  return canvas.toDataURL("image/webp", dark ? 0.72 : 0.6);
}
