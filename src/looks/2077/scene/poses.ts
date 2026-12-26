import type { Section } from "../../../state/store";
import { cross, unit, type Plate, type Vec } from "./plates";
import { ORDER } from "./order";
import { THINGS } from "./things";

/**
 * A pose says where every plate is, SIZE numbers for each: its middle (3), how it
 * is turned (quaternion, 4), its corners on its own plane (8), the light of its
 * edges (4), tone, warmth and glow (3).
 */
export const SIZE = 22;
/** Up to here it is the place of a plate, from here on its looks. */
export const PLACE = 15;

export type Pose = Float32Array;

const middle = (corners: readonly Vec[]): Vec =>
  [0, 1, 2].map((k) => corners.reduce((sum, c) => sum + c[k], 0) / corners.length) as unknown as Vec;
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** The same plate, counted from another corner. */
export function shifted(plate: Plate, by: number): Plate {
  const turn = <T,>(list: readonly T[]) => list.map((_, i) => list[(i + by) % 4]);
  return { ...plate, corners: turn(plate.corners) as unknown as Plate["corners"], edges: turn(plate.edges) as unknown as Plate["edges"] };
}

/** Writes a plate as numbers. */
export function writePlate(plate: Plate, to: Float32Array, at: number): void {
  const [a, b, c, d] = plate.corners;
  const m = middle(plate.corners);
  const x = unit([b[0] - a[0] + c[0] - d[0], b[1] - a[1] + c[1] - d[1], b[2] - a[2] + c[2] - d[2]]);
  const z = unit(cross(minus(c, a), minus(d, b)));
  const y = cross(z, x);
  to.set(m, at);
  to.set(quaternion(x, y, z), at + 3);
  plate.corners.forEach((corner, i) => {
    const r = minus(corner, m);
    to[at + 7 + i * 2] = r[0] * x[0] + r[1] * x[1] + r[2] * x[2];
    to[at + 8 + i * 2] = r[0] * y[0] + r[1] * y[1] + r[2] * y[2];
  });
  to.set(plate.edges, at + 15);
  to.set([plate.tone, plate.warm, plate.glow], at + 19);
}

/** Of three axes that stand square on each other. */
function quaternion(x: Vec, y: Vec, z: Vec): [number, number, number, number] {
  const trace = x[0] + y[1] + z[2];
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;
    return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  }
  if (y[1] > z[2]) {
    const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;
    return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}

const known = new Map<string, Pose>();

/** Where the plates are in the thing of a section, in the order that pairs them. */
export function poseOf(section: Section): Pose {
  let pose = known.get(section);
  if (!pose) {
    const plates = THINGS[section]();
    const order = ORDER[section];
    pose = new Float32Array(order.length * SIZE);
    const seen = new Set<number>();
    order.forEach((code, slot) => {
      const index = code >> 2;
      const plate = shifted(plates[index], code & 3);
      // Two plates in one place: only one of them has edges.
      writePlate(seen.has(index) ? { ...plate, edges: [0, 0, 0, 0] } : plate, pose!, slot * SIZE);
      seen.add(index);
    });
    known.set(section, pose);
  }
  return pose;
}

/** All plates lie flat on the projector, below what they will be. */
export function flatPose(section: Section): Pose {
  const pose = poseOf(section).slice();
  for (let at = 0; at < pose.length; at += SIZE) {
    const r = Math.hypot(pose[at], pose[at + 2]);
    const pull = r > 0.4 ? 0.4 / r : 1;
    pose[at] *= pull;
    pose[at + 2] *= pull;
    pose[at + 1] = 0.004;
    pose.set([-Math.SQRT1_2, 0, 0, Math.SQRT1_2], at + 3);
    for (let i = 7; i < PLACE; i++) pose[at + i] *= 0.35;
    for (let i = PLACE; i < SIZE; i++) pose[at + i] = 0;
  }
  return pose;
}
