import { PLACE, SIZE, type Pose } from "./poses";

/** Floats for one corner of a face: place 3, normal 3, way to each edge 4, light of the edges 4, material 3 */
export const FACE = 17;
/** Floats for one edge: from 3, to 3, light 1 */
export const LINE = 7;

const TAU = Math.PI * 2;
/** One free swing in seconds, and how much of it is held back. The plates go 4 % too far and come back. */
const SWING = 0.82, HELD = 0.72;
/** The change climbs from the foot to the top in this time */
const CLIMB = 0.26;
const SOFT = 0.31;

type Step = readonly [number, number, number, number];

/** What a spring does to a distance and a speed in dt seconds, exactly, however long dt is. */
function spring(dt: number): Step {
  const pace = TAU / SWING, turn = pace * Math.sqrt(1 - HELD * HELD);
  const fade = Math.exp(-HELD * pace * dt), c = Math.cos(turn * dt), s = Math.sin(turn * dt) / turn;
  return [fade * (c + HELD * pace * s), fade * s, -fade * s * pace * pace, fade * (c - HELD * pace * s)];
}
/** The same for light and colour, which never go too far. */
function ease(dt: number): Step {
  const pace = TAU / SOFT, fade = Math.exp(-pace * dt);
  return [fade * (1 + pace * dt), fade * dt, -fade * pace * pace * dt, fade * (1 - pace * dt)];
}

/**
 * The plates on the projector. Each hangs on a spring of its own. A new thing
 * only gives the springs another end, one after the other from the foot up, so a
 * change can be turned round at any moment and goes on from where it is.
 */
export class Swarm {
  readonly count: number;
  private readonly now: Float32Array;
  private readonly speed: Float32Array;
  private readonly aims: Pose[];
  private readonly next: Array<Pose | null>;
  private readonly wait: Float32Array;
  moving = false;
  /** Seconds until most plates have arrived; the ground feels it then */
  private landing = -1;

  constructor(start: Pose) {
    this.count = start.length / SIZE;
    this.now = start.slice();
    this.speed = new Float32Array(start.length);
    this.aims = Array.from({ length: this.count }, () => start);
    this.next = Array.from({ length: this.count }, () => null);
    this.wait = new Float32Array(this.count);
  }

  go(pose: Pose): void {
    for (let i = 0; i < this.count; i++) {
      const at = i * SIZE;
      const height = Math.min(1, Math.max(0, (this.now[at + 1] + pose[at + 1]) / 1.7));
      const round = 0.5 + 0.5 * Math.sin(Math.atan2(pose[at], pose[at + 2]) * 2 + i);
      this.next[i] = pose;
      this.wait[i] = CLIMB * Math.pow(height, 0.8) + 0.05 * round;
    }
    this.moving = true;
    this.landing = 0.59;
  }

  /** At once, for who wants no motion. */
  put(pose: Pose): void {
    this.now.set(pose);
    this.speed.fill(0);
    this.aims.fill(pose);
    this.next.fill(null);
    this.moving = false;
  }

  /** Goes on by dt seconds. True when the thing has just come down. */
  tick(dt: number): boolean {
    if (!this.moving) return false;
    let busy = false;
    const whole = spring(dt), wholeSoft = ease(dt);
    for (let i = 0; i < this.count; i++) {
      const next = this.next[i];
      if (next) {
        busy = true;
        if (this.wait[i] >= dt) {
          this.wait[i] -= dt;
          this.pull(i, whole, wholeSoft);
          continue;
        }
        this.pull(i, spring(this.wait[i]), ease(this.wait[i]));
        this.aims[i] = next;
        this.next[i] = null;
        this.near(i);
        const rest = dt - this.wait[i];
        this.pull(i, spring(rest), ease(rest));
      } else if (this.pull(i, whole, wholeSoft)) busy = true;
    }
    if (!busy) {
      for (let i = 0; i < this.count; i++) this.now.set(this.aims[i].subarray(i * SIZE, i * SIZE + SIZE), i * SIZE);
      this.speed.fill(0);
      this.moving = false;
    }
    if (this.landing < 0) return false;
    this.landing -= dt;
    return this.landing < 0;
  }

  /** A turn can be written in two ways: takes the shorter one. */
  private near(i: number): void {
    const at = i * SIZE + 3, { now, speed } = this, aim = this.aims[i];
    let same = 0;
    for (let k = at; k < at + 4; k++) same += now[k] * aim[k];
    if (same < 0) for (let k = at; k < at + 4; k++) { now[k] = -now[k]; speed[k] = -speed[k]; }
  }

  private pull(i: number, [a, b, c, d]: Step, [sa, sb, sc, sd]: Step): boolean {
    const { now, speed } = this, aim = this.aims[i];
    let left = 0;
    for (let k = i * SIZE, end = k + PLACE; k < end; k++) {
      const x = now[k] - aim[k], v = speed[k];
      now[k] = aim[k] + a * x + b * v;
      speed[k] = c * x + d * v;
      left += Math.abs(x) + Math.abs(v) * 0.05;
    }
    for (let k = i * SIZE + PLACE, end = (i + 1) * SIZE; k < end; k++) {
      const x = now[k] - aim[k], v = speed[k];
      now[k] = aim[k] + sa * x + sb * v;
      speed[k] = sc * x + sd * v;
      left += Math.abs(x) * 0.1;
    }
    return left > 0.004;
  }

  /** Writes four corners for each plate and one line for each lit edge. Returns the number of lines. */
  write(faces: Float32Array, lines: Float32Array): number {
    const { now, speed } = this;
    const world = new Float32Array(12), flat = new Float32Array(8), far = new Float32Array(16);
    let f = 0, l = 0;
    for (let i = 0; i < this.count; i++) {
      const at = i * SIZE;
      let x = now[at + 3], y = now[at + 4], z = now[at + 5], w = now[at + 6];
      const size = 1 / (Math.hypot(x, y, z, w) || 1);
      x *= size; y *= size; z *= size; w *= size;
      const xx = 1 - 2 * (y * y + z * z), xy = 2 * (x * y + z * w), xz = 2 * (x * z - y * w);
      const yx = 2 * (x * y - z * w), yy = 1 - 2 * (x * x + z * z), yz = 2 * (y * z + x * w);
      const nx = xy * yz - xz * yy, ny = xz * yx - xx * yz, nz = xx * yy - xy * yx;
      for (let k = 0; k < 4; k++) {
        const p = now[at + 7 + k * 2], q = now[at + 8 + k * 2];
        flat[k * 2] = p; flat[k * 2 + 1] = q;
        world[k * 3] = now[at] + p * xx + q * yx;
        world[k * 3 + 1] = now[at + 1] + p * xy + q * yy;
        world[k * 3 + 2] = now[at + 2] + p * xz + q * yz;
      }
      for (let e = 0; e < 4; e++) {
        const n = (e + 1) % 4;
        const dx = flat[n * 2] - flat[e * 2], dy = flat[n * 2 + 1] - flat[e * 2 + 1];
        const long = Math.hypot(dx, dy) || 1e-6;
        for (let k = 0; k < 4; k++) far[k * 4 + e] = Math.abs((flat[k * 2] - flat[e * 2]) * dy - (flat[k * 2 + 1] - flat[e * 2 + 1]) * dx) / long;
      }
      // On its way a plate is drawn by all its edges.
      const rush = Math.min(1, Math.hypot(speed[at], speed[at + 1], speed[at + 2]) * 0.55);
      for (let k = 0; k < 4; k++) {
        faces[f++] = world[k * 3]; faces[f++] = world[k * 3 + 1]; faces[f++] = world[k * 3 + 2];
        faces[f++] = nx; faces[f++] = ny; faces[f++] = nz;
        for (let e = 0; e < 4; e++) faces[f++] = far[k * 4 + e];
        for (let e = 0; e < 4; e++) faces[f++] = Math.max(now[at + 15 + e], rush * 0.6);
        faces[f++] = now[at + 19]; faces[f++] = now[at + 20]; faces[f++] = now[at + 21];
      }
      for (let e = 0; e < 4; e++) {
        const light = Math.max(now[at + 15 + e], rush * 0.55);
        if (light < 0.02) continue;
        const n = (e + 1) % 4;
        for (const k of [e, n]) for (let c = 0; c < 3; c++) lines[l++] = world[k * 3 + c];
        lines[l++] = light;
      }
    }
    return l / LINE;
  }
}
