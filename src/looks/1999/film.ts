/** What the room asks of a film */
export type Reel = Pick<Film, "length" | "ready" | "warm" | "between">;

/** Two films of the same change, one as new and one worn, seen as one that lies between them. */
export const mixed = (one: Film, two: Film, share: number): Reel => ({
  length: one.length,
  ready: async (at, way, count) => { await Promise.all([one.ready(at, way, count), two.ready(at, way, count)]); },
  warm: async (at, way) => { await Promise.all([one.warm(at, way), two.warm(at, way)]); },
  between: (from, to) => [
    ...one.between(from, to).map(([frame, part]): [ImageBitmap, number] => [frame, part * (1 - share)]),
    ...two.between(from, to).map(([frame, part]): [ImageBitmap, number] => [frame, part * share]),
  ],
});

/** The pictures between two things. Only the next few are kept decoded. */
export class Film {
  readonly length: number;
  private pieces: Blob[] = [];
  private frames = new Map<number, ImageBitmap>();
  private busy = new Set<number>();

  constructor(raw: ArrayBuffer) {
    const head = new DataView(raw);
    if (head.getUint16(0, true) !== 1999) throw new Error("not a film");
    this.length = head.getUint16(2, true);
    let at = 8 + 4 * this.length;
    for (let i = 0; i < this.length; i++) {
      const size = head.getUint32(8 + 4 * i, true);
      this.pieces.push(new Blob([new Uint8Array(raw, at, size)], { type: "image/webp" }));
      at += size;
    }
  }

  /** Makes sure of the pictures from `at` on, in the direction of `way`. */
  async ready(at: number, way: number, count = 12): Promise<void> {
    const first = Math.round(at) - way * 3, last = Math.round(at) + way * count;
    for (const [i, frame] of this.frames) {
      if ((i - first) * way < 0 || (i - last) * way > 0) { frame.close(); this.frames.delete(i); }
    }
    const wanted: number[] = [];
    for (let i = Math.round(at) - way; (last - i) * way >= 0 && this.busy.size + wanted.length < 5; i += way) {
      if (i >= 0 && i < this.length && !this.frames.has(i) && !this.busy.has(i)) wanted.push(i);
    }
    await Promise.all(wanted.map(async (i) => {
      this.busy.add(i);
      try { this.frames.set(i, await createImageBitmap(this.pieces[i])); } finally { this.busy.delete(i); }
    }));
  }

  async warm(at: number, way: number): Promise<void> {
    for (let i = 0; i < 3; i++) await this.ready(at, way, 10);
  }

  drop(): void {
    for (const frame of this.frames.values()) frame.close();
    this.frames.clear();
  }

  /** What an open shutter sees between two moments: each picture with its share, none held, none skipped. */
  between(from: number, to: number): Array<[ImageBitmap, number]> {
    let low = Math.min(from, to), high = Math.max(from, to);
    if (high - low < 1) { const middle = (low + high) / 2; low = middle - 0.5; high = middle + 0.5; }
    const seen: Array<[ImageBitmap, number]> = [];
    for (let i = Math.floor(low + 0.5); i - 0.5 < high; i++) {
      const share = Math.min(high, i + 0.5) - Math.max(low, i - 0.5);
      const frame = this.frames.get(Math.min(this.length - 1, Math.max(0, i)));
      if (share > 1e-6 && frame) seen.push([frame, share]);
    }
    if (!seen.length && this.frames.size) {
      const near = [...this.frames.keys()].reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a));
      seen.push([this.frames.get(near)!, 1]);
    }
    return seen;
  }
}
