// Makes the two materials of the fine edition as small tiles that repeat: the weave of book cloth and
// the fibres of paper. Both hold only light and shade, so one tile serves for day and night.
// They are shown at half size: node scripts/look-premium/materials.mjs
import { writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const OUT = new URL("../../src/looks/premium/media/", import.meta.url);
const browser = await chromium.launch({ channel: process.env.ATELIER_BROWSER || "msedge" });
const page = await browser.newPage();

/** Runs in the page. `kind` weave | paper. Gives a file as a data address, and the mean light of the tile. */
function draw(kind) {
  let seed = 1912;
  const chance = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const size = kind === "weave" ? 128 : 208;
  const field = new Float32Array(size * size);
  const wrap = (v) => ((v % size) + size) % size;
  if (kind === "weave") {
    const PITCH = 4, count = size / PITCH;
    // Threads are spun: each has its own thickness, and here and there a slub
    const threads = () => Array.from({ length: count }, () => ({ tone: (chance() - 0.5) * 0.55, slub: chance() < 0.16 ? chance() * size : -1, long: 14 + chance() * 30 }));
    const warp = threads(), weft = threads();
    const across = [0.62, 0.3, -0.12, -0.85], along = [-0.3, 0.16, 0.16, -0.3];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = Math.floor(x / PITCH), j = Math.floor(y / PITCH), over = (i + j) % 2 === 0;
      const thread = over ? warp[i] : weft[j], at = over ? y : x;
      const slub = thread.slub < 0 ? 0 : Math.max(0, 1 - Math.min(wrap(at - thread.slub), wrap(thread.slub - at)) / thread.long);
      field[y * size + x] = across[over ? x % PITCH : y % PITCH] * (over ? 0.8 : 1) + along[at % PITCH] + thread.tone + slub * 0.5 + (chance() - 0.5) * 0.12;
    }
  } else {
    for (let k = 0; k < size * size; k++) field[k] = 0;
    // Fibres: short bent hairs, some light, some dark
    for (let k = 0; k < 620; k++) {
      let x = chance() * size, y = chance() * size, turn = chance() * Math.PI * 2;
      const tone = (chance() < 0.55 ? -1 : 1) * (0.3 + chance() * 0.7), long = 8 + chance() * 26, bend = (chance() - 0.5) * 0.16;
      for (let s = 0; s < long; s++) {
        field[wrap(Math.round(y)) * size + wrap(Math.round(x))] += tone * Math.sin((Math.PI * s) / long);
        x += Math.cos(turn); y += Math.sin(turn); turn += bend;
      }
    }
  }
  const [light, dark] = kind === "weave" ? [0.1, 0.19] : [0.021, 0.019];
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const g = canvas.getContext("2d"), image = g.createImageData(size, size);
  let [whites, blacks] = [0, 0];
  for (let k = 0; k < size * size; k++) {
    const v = Math.max(-1, Math.min(1, field[k]));
    // Few steps: the file stays small, and nobody sees the difference
    const step = kind === "weave" ? 4 : 1, alpha = Math.round(((v > 0 ? v * light : -v * dark) * 255) / step) * step;
    image.data.set(v > 0 ? [255, 250, 240, alpha] : [34, 16, 6, alpha], k * 4);
    if (v > 0) whites += alpha; else blacks += alpha;
  }
  g.putImageData(image, 0, 0);
  const mean = (sum) => (sum / size / size / 255).toFixed(4);
  return { webp: canvas.toDataURL("image/webp", 1), light: mean(whites), dark: mean(blacks) };
}
for (const kind of ["weave", "paper"]) {
  const { webp, light, dark } = await page.evaluate(draw, kind);
  const file = Buffer.from(webp.split(",")[1], "base64");
  writeFileSync(new URL(`${kind}.webp`, OUT), file);
  console.log(kind, file.length, "bytes; mean light", light, "shade", dark);
}
await browser.close();
