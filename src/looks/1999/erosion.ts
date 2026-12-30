/**
 * Which part of a picture is worn already. Between the picture of a new thing and that of one used for years lies no
 * half-transparent one: the marks come one after the other, corners and edges first, then where the noise is highest.
 * Every point has a rank from 0 to 1, evenly spread, so half the slider is half of the wear.
 */
const cells = 64;
let table: Float32Array | undefined;
function noise(x: number, y: number): number {
  if (!table) {
    let state = 1999;
    table = Float32Array.from({ length: cells * cells }, () => (state = (state * 48271) % 2147483647) / 2147483647);
  }
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const p = (dx: number, dy: number) => table![((j + dy) & (cells - 1)) * cells + ((i + dx) & (cells - 1))];
  return (p(0, 0) * (1 - a) + p(1, 0) * a) * (1 - b) + (p(0, 1) * (1 - a) + p(1, 1) * a) * b;
}

function ranks({ data, width: w, height: h }: ImageData): Float32Array {
  const all = new Float32Array(w * h), bright = new Float32Array(w * h), bins = new Uint32Array(2048);
  for (let i = 0; i < bright.length; i++) bright[i] = (data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11) / 255;
  let least = 9, most = -9;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, edge = Math.abs(bright[i] - bright[y * w + Math.min(w - 1, x + 2)]) + Math.abs(bright[i] - bright[Math.min(h - 1, y + 2) * w + x]);
    const v = 0.50 * noise(x / 74, y / 74) + 0.30 * noise(x / 27 + 9, y / 27) + 0.24 * noise(x / 9, y / 9 + 5) + 0.16 * noise(x / 3.1, y / 3.1) + 0.55 * Math.min(0.5, edge * 1.6);
    all[i] = v;
    if (v < least) least = v;
    if (v > most) most = v;
  }
  const bin = (v: number) => Math.min(2047, ((v - least) / (most - least)) * 2047) | 0;
  for (const v of all) bins[bin(v)]++;
  const rank = new Float32Array(2048);
  let sum = 0;
  for (let i = 0; i < 2048; i++) { sum += bins[i]; rank[i] = sum / all.length; }
  return all.map((v) => rank[bin(v)]);
}

const known = new Map<string, Float32Array>();
/** Lays the worn picture over the clean one that is on `g`, there where it is worn at this place of the slider. */
export function erode(g: CanvasRenderingContext2D, worn: CanvasImageSource, name: string, wear: number): void {
  const { width: w, height: h } = g.canvas;
  if (wear >= 1) return void g.drawImage(worn, 0, 0, w, h);
  const clean = g.getImageData(0, 0, w, h), rank = known.get(name) ?? known.set(name, ranks(clean)).get(name)!;
  const over = Object.assign(document.createElement("canvas"), { width: w, height: h }).getContext("2d")!;
  over.drawImage(worn, 0, 0, w, h);
  const top = over.getImageData(0, 0, w, h).data, { data } = clean, soft = 0.035;
  // Goes a little past both ends: at 0 nothing is worn, at 1 everything
  const from = 1 + soft - wear * (1 + 2 * soft);
  for (let i = 0; i < rank.length; i++) {
    const t = Math.min(1, Math.max(0, (rank[i] - from) / soft));
    if (t <= 0) continue;
    for (let k = i * 4; k < i * 4 + 3; k++) data[k] += (top[k] - data[k]) * t;
  }
  g.putImageData(clean, 0, 0);
}
