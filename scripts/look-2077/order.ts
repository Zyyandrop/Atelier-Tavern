// Pairs the plates of the four things on the projector, so that a plate of one
// goes to the nearest place that suits it in every other. Writes scene/order.ts.
// Run it again after a change in scene/things.ts:
//   npx tsx scripts/look-2077/order.ts
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plate, Vec } from "../../src/looks/2077/scene/plates";
import { cross, unit } from "../../src/looks/2077/scene/plates";
import { THINGS } from "../../src/looks/2077/scene/things";

type Name = keyof typeof THINGS;
const names = Object.keys(THINGS) as Name[];
const things = names.map((name) => THINGS[name]());
const count = Math.max(...things.map((plates) => plates.length));

const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const facts = (plate: Plate) => {
  const c = plate.corners;
  const middle = [0, 1, 2].map((k) => (c[0][k] + c[1][k] + c[2][k] + c[3][k]) / 4) as unknown as Vec;
  const area = cross(minus(c[2], c[0]), minus(c[3], c[1]));
  return { plate, middle, normal: unit(area), size: Math.sqrt(Math.hypot(...area) / 2) };
};
type Facts = ReturnType<typeof facts>;

function shift(a: Facts, b: Facts): { by: number; cost: number } {
  let best = { by: 0, cost: Infinity };
  for (let by = 0; by < 4; by++) {
    let cost = 0;
    for (let i = 0; i < 4; i++) {
      const p = minus(a.plate.corners[i], a.middle), q = minus(b.plate.corners[(i + by) % 4], b.middle);
      cost += Math.hypot(...minus(p, q));
    }
    if (cost < best.cost) best = { by, cost };
  }
  return best;
}

/** How little one plate suits the place of the other. */
const cost = (a: Facts, b: Facts): number =>
  Math.hypot(...minus(a.middle, b.middle)) + 0.4 * Math.abs(a.middle[1] - b.middle[1]) +
  0.18 * shift(a, b).cost + 0.1 * Math.abs(Math.log(a.size / b.size)) +
  0.25 * Math.abs(a.plate.warm - b.plate.warm) + 0.1 * Math.abs(a.plate.glow - b.plate.glow);

/** The cheapest way to give every row a column of its own (Hungarian method). */
function assign(table: number[][]): number[] {
  const n = table.length, u = Array(n + 1).fill(0), v = Array(n + 1).fill(0), p = Array(n + 1).fill(0), way = Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const least = Array(n + 1).fill(Infinity), used = Array(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const now = table[i0 - 1][j - 1] - u[i0] - v[j];
        if (now < least[j]) { least[j] = now; way[j] = j0; }
        if (least[j] < delta) { delta = least[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else least[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const result = Array(n).fill(0);
  for (let j = 1; j <= n; j++) result[p[j] - 1] = j - 1;
  return result;
}

const all = things.map((plates) => plates.map(facts));
const first = all.findIndex((plates) => plates.length === count);
const slots: Facts[][] = Array.from({ length: count }, (_, i) => [all[first][i]]);
const orders = new Map<number, number[]>([[first, slots.map((_, i) => i << 2)]]);
for (const [k, plates] of all.entries()) {
  if (k === first) continue;
  const mean = (slot: Facts[], b: Facts) => slot.reduce((sum, a) => sum + cost(a, b), 0) / slot.length;
  const table = slots.map((slot) => {
    const row = plates.map((b) => mean(slot, b));
    // Who gets no plate of their own shares the place of the one that suits best.
    const shared = Math.min(...row);
    return [...row, ...Array(count - plates.length).fill(shared)];
  });
  const chosen = assign(table).map((column, i) =>
    column < plates.length ? column : table[i].indexOf(Math.min(...table[i].slice(0, plates.length))));
  orders.set(k, chosen.map((index, i) => (index << 2) | shift(slots[i][0], plates[index]).by));
  chosen.forEach((index, i) => slots[i].push(plates[index]));
}

const lines = names.map((name, k) => `  ${name}: [${orders.get(k)!.join(",")}],`);
writeFileSync(fileURLToPath(new URL("../../src/looks/2077/scene/order.ts", import.meta.url)), `// Made by scripts/look-2077/order.ts. For each slot: the plate of the thing, times 4, plus the corner to count from.
export const ORDER: Record<"${names.join('" | "')}", readonly number[]> = {
${lines.join("\n")}
};
`);
console.log(`${count} plates`, names.map((name, k) => `${name} ${things[k].length}`).join(", "));
