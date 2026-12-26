import type { ThemeMode } from "../../types/models";

/** The paper of tokens.css, and how far a channel may leave it. So little that no contrast changes by a tenth. */
const PAPER: Record<ThemeMode, { page: [number, number, number]; reach: number }> = {
  light: { page: [243, 238, 227], reach: 3.4 },
  dark: { page: [28, 24, 21], reach: 3.6 },
};

type Lean = [number, number, number];
const known = new Map<string, Promise<Lean | null>>();

/** Which way a picture leans from grey, as a direction. Null when it is grey, or can't be read. */
async function leanOf(url: string): Promise<Lean | null> {
  try {
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    const size = 16;
    const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
    const g = canvas.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    g.drawImage(picture, 0, 0, size, size);
    const { data } = g.getImageData(0, 0, size, size);
    const sum: Lean = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) {
      const light = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      for (let c = 0; c < 3; c++) sum[c] += (data[i + c] - light) / (size * size);
    }
    const most = Math.max(...sum.map(Math.abs));
    if (most < 5) return null;
    // Blue on warm paper soon looks like grey: it gets half the way
    const share = sum[2] > 0 ? 0.5 : 1;
    return sum.map((v) => (v / most) * share) as Lean;
  } catch (err) {
    console.warn("Fine edition: no air from this picture", err);
    return null;
  }
}

/** The colour of the page in the chats with this picture. */
export async function airOf(picture: string, url: string, theme: ThemeMode): Promise<string | null> {
  let lean = known.get(picture);
  if (!lean) known.set(picture, (lean = leanOf(url)));
  const way = await lean;
  if (!way) return null;
  const { page, reach } = PAPER[theme];
  return `rgb(${page.map((v, c) => Math.round(v + way[c] * reach)).join(", ")})`;
}
