// How one thing becomes the next. Each card of the first has its place in the
// second, and all go the same way round the light, like leaves that are turned.
import { mul, spin, turn } from "./objects.js";

const TAU = Math.PI * 2;
const mix = (a, b, t) => (Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * t) : a + (b - a) * t);
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
/** Starts and stops without a jump, is fastest at 44 % of the time, and also looks right backwards. */
const heavy = (t) => { t = clamp(t); return t * t * t * (15 + t * (-30 + t * (21 - 5 * t))); };

function slerp(a, b, t) {
  let d = a.reduce((s, x, i) => s + x * b[i], 0);
  if (d < 0) { b = b.map((x) => -x); d = -d; }
  if (d > 0.9995) return norm(mix(a, b, t));
  const w = Math.acos(d), s = Math.sin(w);
  return a.map((x, i) => (x * Math.sin((1 - t) * w) + b[i] * Math.sin(t * w)) / s);
}
const norm = (q) => { const l = Math.hypot(...q); return q.map((x) => x / l); };
const middle = (c) => { const v = turn(c.q, [(c.left[2] + c.right[2]) / 2, c.h / 2, 0]); return c.at.map((x, i) => x + v[i]); };

/** The cheapest way to give every row a column of its own (Hungarian method). */
function assign(cost) {
  const n = cost.length, u = Array(n + 1).fill(0), v = Array(n + 1).fill(0), p = Array(n + 1).fill(0), way = Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const low = Array(n + 1).fill(Infinity), used = Array(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < low[j]) { low[j] = cur; way[j] = j0; }
        if (low[j] < delta) { delta = low[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else low[j] -= delta;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const to = Array(n);
  for (let j = 1; j <= n; j++) to[p[j] - 1] = j - 1;
  return to;
}

const polar = ([x, y, z]) => ({ r: Math.hypot(x, z), a: Math.atan2(x, z), y });
/** The turn from a to b, the common way round if it is not much longer. */
const round = (a, b) => { let d = (b - a) % TAU; if (d < 0) d += TAU; return d > TAU * 0.72 ? d - TAU : d; };

const PLANS = new Map();
function plan(a, b) {
  const n = a.cards.length - 2, from = a.cards.slice(0, n), to = b.cards.slice(0, n);
  const cost = from.map((c) => to.map((d) => {
    const p = polar(middle(c)), q = polar(middle(d));
    const way = Math.hypot(p.r - q.r, p.y - q.y, ((p.r + q.r) / 2) * round(p.a, q.a) * 0.5);
    const facing = Math.abs(c.q.reduce((s, x, i) => s + x * d.q[i], 0));
    return way + 3 * (1 - facing) + 0.5 * Math.abs(c.h - d.h) + 0.5 * Math.abs(c.right[0] - c.left[0] - d.right[0] + d.left[0]) + ((c.hole[2] > 0) !== (d.hole[2] > 0) ? 1.5 : 0);
  }));
  const chosen = [...assign(cost), n, n + 1];
  // What comes to lie at the bottom sets out first; what was on top is out of its way by then.
  const rank = a.cards.map((c, i) => ({ i, by: middle(b.cards[chosen[i]])[1] * 0.75 - middle(c)[1] * 0.45 })).sort((x, y) => x.by - y.by);
  const LENGTH = 0.58, starts = Array(a.cards.length);
  rank.forEach(({ i }, k) => (starts[i] = (1 - LENGTH) * Math.pow(k / (rank.length - 1), 0.85)));
  return a.cards.map((c, i) => {
    const d = b.cards[chosen[i]], p = polar(middle(c)), q = polar(middle(d));
    // A card on the axis has no direction of its own: it goes along with the others.
    if (p.r < 0.6) p.a = q.a - (TAU / 4) * Math.min(1, q.r);
    if (q.r < 0.6) q.a = p.a + (TAU / 4) * Math.min(1, p.r);
    // The gold is on its way all the time, so that it never hangs in the air while what bore it goes.
    const [from, length] = c.gold ? [0.1, 0.9] : [starts[i], LENGTH];
    return { c, d, p, q, by: round(p.a, q.a), from, length, seed: i };
  });
}

function step({ c, d, p, q, by, from, length, seed }, t) {
  const e = heavy((t - from) / length), arc = Math.sin(Math.PI * e);
  if (e <= 0) return { ...c, seed };
  if (e >= 1) return { ...d, seed };
  const a = p.a + by * e, size = (d.h * e + c.h * (1 - e)) / 6;
  const r = mix(p.r, q.r, e) + arc * (1.5 + 0.9 * Math.min(1, by / 3)), y = mix(p.y, q.y, e) + arc * (0.5 + 0.5 * size);
  // Turned as seen from the light, so that it goes round like a page about its spine.
  const own = (k, angle) => mul(spin([0, 1, 0], (-angle * 360) / TAU), k);
  const turned = norm(mul(spin([0, 1, 0], (a * 360) / TAU), slerp(own(c.q, p.a), own(d.q, p.a + by), e)));
  const card = {
    q: turned, h: mix(c.h, d.h, e), thick: mix(c.thick, d.thick, e), round: mix(c.round, d.round, e), bend: mix(c.bend, d.bend, e) + 0.045 * arc * (seed % 2 ? 1 : -0.6) * (c.gold ? 0 : 1),
    left: mix(c.left, d.left, e), right: mix(c.right, d.right, e), gold: c.gold, seed,
    faces: [c.face, d.face, smooth((e - 0.3) / 0.4)], backs: [c.back, d.back, smooth((e - 0.3) / 0.4)],
  };
  const [hc, hd] = [c.hole[2] > 0 ? c.hole : [...d.hole.slice(0, 2), 0, d.hole[3]], d.hole[2] > 0 ? d.hole : [...c.hole.slice(0, 2), 0, c.hole[3]]];
  card.hole = mix(hc, hd, e);
  card.hole[2] = c.hole[2] > 0 && d.hole[2] > 0 ? card.hole[2] : c.hole[2] * (1 - smooth(e / 0.5)) + d.hole[2] * smooth((e - 0.5) / 0.5);
  if (card.hole[2] < 0.03) card.hole[2] = 0;
  const to = turn(turned, [(card.left[2] + card.right[2]) / 2, card.h / 2, 0]);
  card.at = [r * Math.sin(a) - to[0], y - to[1], r * Math.cos(a) - to[2]];
  // Nothing goes through the tray.
  let low = Infinity;
  for (const [x, v] of [[card.left[0], 0], [card.right[0], 0], [card.left[4], card.h], [card.right[4], card.h]]) low = Math.min(low, card.at[1] + turn(turned, [x, v, 0])[1]);
  if (low < 0.06) card.at[1] += 0.06 - low;
  return card;
}

export function between(a, b, t, key) {
  if (!PLANS.has(key)) PLANS.set(key, plan(a, b));
  const e = heavy(t / 0.92), way = Math.sin(Math.PI * e);
  return {
    cards: PLANS.get(key).map((part) => step(part, t)),
    light: { r: a.light.r, at: mix(a.light.at, b.light.at, e).map((x, i) => x + (i === 1 ? 0.8 * way : 0)) },
  };
}

/**
 * The moments of a change that lie evenly in what is seen to happen: at its
 * start and end little moves, and pictures of that would be wasted.
 */
export function moments(a, b, key, count) {
  const STEPS = 400, at = (t) => between(a, b, t, key).cards.map((c) => {
    const w = Math.max(...c.right) - Math.min(...c.left), tip = turn(c.q, [w / 2, c.h, 0]);
    return [c.at, c.at.map((x, i) => x + tip[i]), Math.sqrt(w * c.h)];
  });
  const sum = [0];
  let last = at(0);
  for (let i = 1; i <= STEPS; i++) {
    const now = at(i / STEPS);
    const way = now.reduce((s, [p, q, size], k) => s + size * (Math.hypot(...p.map((x, j) => x - last[k][0][j])) + Math.hypot(...q.map((x, j) => x - last[k][1][j]))), 0);
    // A little for time itself, or the last card would snap shut.
    sum.push(sum[i - 1] + way + 0.12);
    last = now;
  }
  return Array.from({ length: count }, (_, n) => {
    const want = (n / (count - 1)) * sum[STEPS];
    let i = sum.findIndex((x) => x >= want);
    if (i <= 0) return n ? 1 : 0;
    return (i - 1 + (want - sum[i - 1]) / (sum[i] - sum[i - 1])) / STEPS;
  });
}
