/**
 * A thing on the projector is made of plates: flat pieces with four corners,
 * each with its own lit edges. Every thing has the same number of them, so that
 * each plate of one thing has its place in every other.
 *
 * Units: the top of the projector is y = 0, a thing is about 0.9 high. x goes to
 * the right, z to the viewer.
 */
export type Vec = readonly [number, number, number];

export interface Plate {
  /** Anticlockwise when seen from outside */
  corners: readonly [Vec, Vec, Vec, Vec];
  /** Light of the edge from corner i to the next one, 0 to 1 */
  edges: readonly [number, number, number, number];
  /** How light the material is, 0 to 1 */
  tone: number;
  /** Shines by itself: like a lamp, or like the edges */
  warm: number;
  glow: number;
}

export interface Finish {
  tone?: number;
  warm?: number;
  glow?: number;
}

type Edges = Plate["edges"];
const ALL: Edges = [1, 1, 1, 1];
const NONE: Edges = [0, 0, 0, 0];

export const scaled = (edges: Edges, by: number): Edges => [edges[0] * by, edges[1] * by, edges[2] * by, edges[3] * by];

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Collects plates. Every method takes the light of its edges last but one. */
export class Builder {
  readonly plates: Plate[] = [];
  private at: Vec = [0, 0, 0];
  private turn = 0;

  /** What is built inside of `make` stands here, turned about its upright axis. */
  place(at: Vec, turn: number, make: () => void): void {
    const before = [this.at, this.turn] as const;
    this.at = this.moved(at);
    this.turn += turn;
    make();
    [this.at, this.turn] = before;
  }

  private moved([x, y, z]: Vec): Vec {
    const c = Math.cos(this.turn), s = Math.sin(this.turn);
    return add([x * c + z * s, y, z * c - x * s], this.at);
  }

  quad(a: Vec, b: Vec, c: Vec, d: Vec, edges: Edges = ALL, { tone = 0.3, warm = 0, glow = 0 }: Finish = {}): void {
    this.plates.push({ corners: [this.moved(a), this.moved(b), this.moved(c), this.moved(d)], edges, tone, warm, glow });
  }

  tri(a: Vec, b: Vec, c: Vec, edges: readonly [number, number, number] = [1, 1, 1], finish?: Finish): void {
    this.quad(a, b, c, c, [edges[0], edges[1], 0, edges[2]], finish);
  }

  /** A sheet that faces the viewer, by its middle. `lean` tips its top back. */
  sheet(x: number, y: number, z: number, w: number, h: number, edges: Edges = ALL, finish?: Finish, lean = 0): void {
    const dy = (h / 2) * Math.cos(lean), dz = (h / 2) * Math.sin(lean);
    this.quad([x - w / 2, y - dy, z + dz], [x + w / 2, y - dy, z + dz], [x + w / 2, y + dy, z - dz], [x - w / 2, y + dy, z - dz], edges, finish);
  }

  /**
   * A shape drawn on the xy plane and pushed back from z0 to z1. `points` go
   * anticlockwise. `front` fills the face with quads by point numbers.
   */
  extrude(points: ReadonlyArray<readonly [number, number]>, z0: number, z1: number, front: ReadonlyArray<readonly [number, number, number, number]>, {
    rim = 1, back = 0.55, ridge = 1, finish, side = finish, open = [],
  }: { rim?: number; back?: number; ridge?: number | readonly number[]; finish?: Finish; side?: Finish; open?: readonly number[] } = {}): void {
    const n = points.length;
    const lines = (a: number, b: number) => (b === (a + 1) % n ? rim : 0);
    for (const [a, b, c, d] of front) {
      const at = (i: number): Vec => [points[i][0], points[i][1], z0];
      this.quad(at(a), at(b), at(c), at(d), [lines(a, b), lines(b, c), c === d ? 0 : lines(c, d), lines(d, a)], finish);
    }
    points.forEach(([x, y], i) => {
      if (open.includes(i)) return;
      const [x2, y2] = points[(i + 1) % n];
      const r = typeof ridge === "number" ? ridge : ridge[i];
      this.quad([x2, y2, z0], [x, y, z0], [x, y, z1], [x2, y2, z1], [0, r, back, 0], side);
    });
  }

  /** A box by its lower middle. `edges` is the light of all its edges. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, edges = 1, finish?: Finish, faces = "frltk"): void {
    const l = x - w / 2, r = x + w / 2, b = y, t = y + h, f = z + d / 2, k = z - d / 2, e = edges;
    if (faces.includes("f")) this.quad([l, b, f], [r, b, f], [r, t, f], [l, t, f], [e, e, e, e], finish);
    if (faces.includes("r")) this.quad([r, b, f], [r, b, k], [r, t, k], [r, t, f], [e, e, e, 0], finish);
    if (faces.includes("l")) this.quad([l, b, k], [l, b, f], [l, t, f], [l, t, k], [e, 0, e, e], finish);
    if (faces.includes("t")) this.quad([l, t, f], [r, t, f], [r, t, k], [l, t, k], [0, 0, e, 0], finish);
    if (faces.includes("k")) this.quad([r, b, k], [l, b, k], [l, t, k], [r, t, k], [e, 0, 0, 0], finish);
  }

  /** A stick with a square section from a to b. */
  stick(a: Vec, b: Vec, thick: number, edges = 1, finish?: Finish): void {
    const along = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const side = unit(cross(along, Math.abs(along[2]) > 0.8 ? [0, 1, 0] : [0, 0, 1]));
    const up = cross(side, along);
    const h = thick / 2;
    const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([p, q]): Vec =>
      [side[0] * p * h + up[0] * q * h, side[1] * p * h + up[1] * q * h, side[2] * p * h + up[2] * q * h]);
    ring.forEach((from, i) => {
      const to = ring[(i + 1) % 4];
      this.quad(add(a, to), add(a, from), add(b, from), add(b, to), [0, edges, 0, 0], finish);
    });
  }

  /**
   * A round wall of n plates about the upright axis, from radius r0 at y0 to r1
   * at y1. `lower` and `upper` are the light of its rings, `ridge` of the lines
   * between the plates.
   */
  ring(n: number, r0: number, y0: number, r1: number, y1: number, { lower = 1, upper = 1, ridge = 0.2, finish }: {
    lower?: number; upper?: number; ridge?: number; finish?: Finish;
  } = {}): void {
    const at = (i: number, r: number, y: number): Vec => {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      return [Math.sin(a) * r, y, Math.cos(a) * r];
    };
    for (let i = 0; i < n; i++) {
      this.quad(at(i, r0, y0), at(i + 1, r0, y0), at(i + 1, r1, y1), at(i, r1, y1), [lower, ridge, upper, 0], finish);
    }
  }

  /** The lid of such a wall, in strips. n is even. */
  disc(n: number, r: number, y: number, edge = 1, finish?: Finish): void {
    const at = (i: number): Vec => {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      return [Math.sin(a) * r, y, Math.cos(a) * r];
    };
    for (let i = 0; i < n / 2 - 1; i++) {
      this.quad(at(n - 1 - i), at(i), at(i + 1), at(n - 2 - i), [i === 0 ? edge : 0, edge, i === n / 2 - 2 ? edge : 0, edge], finish);
    }
  }
}

export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export { ALL, NONE };
