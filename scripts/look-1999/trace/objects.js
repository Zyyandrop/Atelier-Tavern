// The four things that stand under the lamp, all made of the same fifteen cards,
// two leaves of gold and one small light. Lengths are centimetres, y is up, z
// comes towards the eye. Every card has a parchment side (+z in its own frame)
// and a bottle green side with gold lines (-z).

const TAU = Math.PI * 2;
export const rad = (deg) => (deg * TAU) / 360;

/* Turns as quaternions [x, y, z, w] */
export const spin = (axis, deg) => {
  const s = Math.sin(rad(deg) / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(rad(deg) / 2)];
};
export const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const turn = (q, v) => {
  const [x, y, z, w] = q;
  const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  return [
    v[0] + w * t[0] + y * t[2] - z * t[1],
    v[1] + w * t[1] + z * t[0] - x * t[2],
    v[2] + w * t[2] + x * t[1] - y * t[0],
  ];
};
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];

const five = (from, to) => [0, 0.25, 0.5, 0.75, 1].map((t) => from + (to - from) * t);

/**
 * One card. Its outline is given by how far it goes left and right at five
 * heights, from its foot (0) to its head (h).
 *   at, q     where its foot stands and how it is turned
 *   thick     half of its thickness
 *   round     radius of its corners
 *   bend      z = bend * x²: a page or the nib of a pen
 *   hole      [x, y, radius, how far it goes on downwards]
 *   face,back what is printed on the two sides
 */
export const card = ({ at, q, w, top, h, left, right, thick = 0.045, round = 0.12, bend = 0, hole = [0, 0, 0, 0], face = 0, back = 0, gold = 0 }) => ({
  at, q, h, thick, round, bend, hole, face, back, gold,
  left: left ?? five(-w / 2, -(top ?? w) / 2),
  right: right ?? five(w / 2, (top ?? w) / 2),
});

export const PRINT = { plain: 0, pip: 1, letter: 2, scale: 3, lattice: 4, frame: 5 };

/** Turns a whole thing about the upright axis and puts it somewhere. */
const placed = (thing, yaw, [dx, dy, dz] = [0, 0, 0]) => {
  const q = spin(Y, yaw);
  const move = (p) => { const r = turn(q, p); return [r[0] + dx, r[1] + dy, r[2] + dz]; };
  return {
    cards: thing.cards.map((c) => ({ ...c, at: move(c.at), q: mul(q, c.q) })),
    light: { ...thing.light, at: move(thing.light.at) },
  };
};

const FRONT = [0, 0, 0, 1]; // parchment towards the eye
const BACK = spin(Y, 180); // green towards the eye
/** Lies on its back: parchment up, its head away from the eye. */
const flat = (yaw = 0, faceUp = true) => mul(spin(Y, yaw), mul(spin(X, -90), faceUp ? FRONT : BACK));
/** A card lying with its middle at x, y, z. */
const lying = (x, y, z, h, yaw, faceUp, rest) => {
  const q = flat(yaw, faceUp);
  const back = turn(q, [0, -h / 2, 0]);
  return card({ at: [x + back[0], y, z + back[2]], q, h, ...rest });
};

/** Chats: a letter that is an inn. The open flap is its gable. */
function letter() {
  const W = 8.8, H = 5.1, D = 2.1, cards = [];
  let y = 0;
  const pile = [[9.5, 6.3, 5], [9.2, 5.7, -7], [9.6, 6.0, 2.5], [9.0, 5.8, -3], [9.3, 5.6, 1]];
  pile.forEach(([w, h, yaw], i) => {
    const thick = [0.15, 0.09, 0.12, 0.1, 0.08][i];
    cards.push(lying((i % 2 ? 0.16 : -0.14), y + thick, 0.1, h, yaw, i !== 0 && i !== 3, { w, thick, round: 0.08, back: PRINT.frame }));
    y += 2 * thick + 0.015;
  });
  const lean = 9;
  cards.push(card({ at: [0, y, -D / 2], q: BACK, w: W, h: H, back: PRINT.frame }));
  const hinge = [0, y + H - 0.03, -D / 2];
  cards.push(card({ at: hinge, q: mul(spin(X, -lean), BACK), w: W - 0.1, top: 0.7, h: 4.15, round: 0.2, back: PRINT.frame }));
  // Letters that look out of it
  for (const [x, z, h, w, roll] of [[-0.6, -0.62, 5.7, 6.1, 4], [0.5, -0.42, 5.1, 6.2, -3], [0.1, -0.22, 4.5, 6.4, 1]]) {
    cards.push(card({ at: [x, y + 0.12, z], q: mul(spin(Z, roll), FRONT), w, h, thick: 0.025, round: 0.04, face: PRINT.letter }));
  }
  // The folds of the front
  const half = W / 2, z = D / 2;
  cards.push(card({ at: [0, y, z], q: FRONT, h: H, left: five(-half, -half), right: [-half + 0.05, -half * 0.47, -0.12, -half * 0.47, -half + 0.05], round: 0.05, thick: 0.03 }));
  cards.push(card({ at: [0, y, z], q: FRONT, h: H, left: [half - 0.05, half * 0.47, 0.12, half * 0.47, half - 0.05], right: five(half, half), round: 0.05, thick: 0.03 }));
  cards.push(card({ at: [0, y, z + 0.09], q: FRONT, w: W, top: 0.9, h: 3.35, round: 0.22, hole: [0, 1.15, 0.66, 1.3] }));
  // Its sides
  for (const side of [-1, 1]) {
    cards.push(card({ at: [side * half, y, 0], q: spin(Y, side * 90), w: D, h: H, round: 0.03, thick: 0.03 }));
  }
  const gold = [-1, 1].map((side) => card({
    at: [0, hinge[1] + 0.22, hinge[2] + 0.11], q: mul(spin(X, -lean), FRONT), h: 3.4, thick: 0.02, round: 0.05, gold: 1,
    left: side < 0 ? five(-3.55, -0.2) : five(0.012, 0.012), right: side < 0 ? five(-0.012, -0.012) : five(3.55, 0.2),
  }));
  return placed({ cards: [...cards, ...gold], light: { at: [0, y + 1.25, 0.05], r: 0.36 } }, -21, [0.1, 0, 0]);
}

/** Workshop: a pack of cards that is a house. */
function cardHouse() {
  const L = 3.45, lean = 19.5, s = L * Math.sin(rad(lean)), up = L * Math.cos(rad(lean)) + 0.03, w = 2.75, cards = [];
  const pair = (cx, y, gold = 0) => [1, -1].map((side) => card({
    // Its foot is out to `side`, its head leans to the middle.
    at: [cx + side * (s + 0.05), y + 0.04, 0], q: mul(spin(Z, side * lean), spin(Y, side < 0 ? 90 : -90)), w, h: L, round: 0.2, thick: gold ? 0.045 : 0.04,
    face: PRINT.pip, back: PRINT.lattice, gold,
  }));
  const step = 2 * s + 0.2;
  for (const cx of [-step, 0, step]) cards.push(...pair(cx, 0));
  for (const side of [-1, 1]) cards.push(lying(side * step * 0.62, up + 0.08 + (side > 0 ? 0.09 : 0), 0, w, side * 1.5, side > 0, { w: 3.1, round: 0.2, thick: 0.04, face: PRINT.pip, back: PRINT.lattice }));
  const second = up + 0.2;
  for (const cx of [-step / 2, step / 2]) cards.push(...pair(cx, second));
  cards.push(lying(0, second + up + 0.08, 0, w, -2, false, { w: 3.0, round: 0.2, thick: 0.04, face: PRINT.pip, back: PRINT.lattice }));
  // Two that are still to be placed
  cards.push(lying(-4.6, 0.05, 2.6, 3.3, 62, false, { w: 2.35, round: 0.2, thick: 0.04, face: PRINT.pip, back: PRINT.lattice }));
  cards.push(lying(-5.1, 0.14, 2.0, 3.3, 84, true, { w: 2.35, round: 0.2, thick: 0.04, face: PRINT.pip, back: PRINT.lattice }));
  const gold = pair(0, second + up + 0.12, 1).reverse();
  return placed({ cards: [...cards, ...gold], light: { at: [0, 0.62, 0], r: 0.36 } }, 36, [0, 0, 0]);
}

/** Studio: the nib of a pen that is a gate, on the open book it writes. */
function nib() {
  const cards = [];
  const page = (side, lift, w, h, i) => {
    const q = mul(spin(Z, side * lift), flat(0, true));
    return card({
      at: [side * 0.05, 0.1 + i * 0.07, h / 2], q, h, thick: 0.025, round: 0.06, bend: -0.034, face: PRINT.letter,
      left: side < 0 ? five(-w, -w) : five(0, 0), right: side < 0 ? five(0, 0) : five(w, w),
    });
  };
  for (const side of [-1, 1]) {
    cards.push(card({
      at: [side * 0.02, 0.06, 3.15], q: mul(spin(Z, side * 1), flat(0, true)), h: 6.3, thick: 0.06, round: 0.1, back: PRINT.frame,
      left: side < 0 ? five(-6.0, -6.0) : five(0, 0), right: side < 0 ? five(0, 0) : five(6.0, 6.0),
    }));
  }
  const lifts = [5, 7.5, 10, 12.5, 15.5, 19, 24];
  for (let i = 0; i < 7; i++) cards.push(page(1, lifts[i], 5.7 - i * 0.05, 5.9, i));
  for (let i = 0; i < 6; i++) cards.push(page(-1, lifts[i] - 0.5, 5.7 - i * 0.05, 5.9, i));
  const gold = [-1, 1].map((side) => {
    const out = [1.25, 1.5, 2.1, 0.74, 0.09], slit = [0.0, 0.0, 0.05, 0.085, 0.03];
    return card({
      at: [0, 0.35, 0.35], q: spin(X, -2), h: 8.9, thick: 0.05, round: 0.04, bend: -0.17, gold: 1, hole: [0, 3.9, 0.52, 0],
      left: side < 0 ? out.map((x) => -x) : slit, right: side < 0 ? slit.map((x) => -x) : out,
    });
  });
  return placed({ cards: [...cards, ...gold], light: { at: [-0.34, 4.2, -0.75], r: 0.44 } }, -17, [0.2, 0, 0]);
}

/** Settings: a metronome that is a tower. */
function metronome() {
  const cards = [], B = 2.95, T = 1.2, DB = 2.6, DT = 1.15, H = 7.9;
  let y = 0;
  [[7.6, 6.9, 0.1], [7.3, 6.6, 0.1], [6.9, 6.2, 0.13], [6.6, 5.9, 0.07], [6.4, 5.7, 0.07]].forEach(([w, h, thick], i) => {
    cards.push(lying(0, y + thick, 0, h, 0, i === 3, { w, thick, round: 0.14, back: i === 4 ? PRINT.frame : 0 }));
    y += 2 * thick + 0.02;
  });
  const fore = (Math.atan((DB - DT) / H) * 360) / TAU, aside = (Math.atan((B - T) / H) * 360) / TAU;
  const long = H / Math.cos(rad(fore)), wide = H / Math.cos(rad(aside));
  const wall = { thick: 0.07, round: 0.05, back: PRINT.frame };
  cards.push(card({ at: [0, y, -DB], q: mul(spin(X, fore), FRONT), w: 2 * B, top: 2 * T, h: long, ...wall }));
  for (const side of [-1, 1]) {
    cards.push(card({ at: [side * B, y, 0], q: mul(spin(Z, side * aside), spin(Y, side * -90)), w: 2 * DB, top: 2 * DT, h: wide, ...wall }));
  }
  // Its front is a frame: a panel with the door, two posts, a lintel.
  const lean = mul(spin(X, -fore), BACK), z = DB;
  const widthAt = (v) => B + (T - B) * v, on = (v) => [0, y + H * v, z - (DB - DT) * v];
  const low = 0.36, high = 0.9, post = 0.62;
  cards.push(card({ at: on(0), q: lean, w: 2 * B, top: 2 * widthAt(low), h: long * low, hole: [0, 1.25, 0.62, 1.35], ...wall }));
  const inner = (v) => widthAt(v) - post * (1 - 0.35 * v);
  for (const side of [-1, 1]) {
    const vs = [0, 0.25, 0.5, 0.75, 1].map((t) => low + (high - low) * t);
    // Seen from its green side left and right are changed over.
    const out = vs.map((v) => widthAt(v)), ins = vs.map(inner);
    cards.push(card({ at: on(low), q: lean, h: long * (high - low), left: side < 0 ? ins : out.map((x) => -x), right: side < 0 ? out : ins.map((x) => -x), ...wall, back: 0 }));
  }
  cards.push(card({ at: on(high), q: lean, w: 2 * widthAt(high), top: 2 * T, h: long * (1 - high), ...wall, back: 0 }));
  const plate = on(low - 0.02); plate[2] -= 0.55;
  cards.push(card({ at: plate, q: mul(spin(X, -fore), FRONT), w: 2 * inner(low) + 0.5, top: 2 * inner(high) + 0.4, h: long * (high - low + 0.05), face: PRINT.scale, round: 0.03 }));
  // Its cap
  cards.push(lying(0, y + H + 0.07, 0, 2 * DT + 0.36, 0, false, { w: 2 * T + 0.4, thick: 0.08, round: 0.1 }));
  cards.push(lying(0, y + H + 0.22, 0, 2 * DT - 0.4, 0, false, { w: 2 * T - 0.4, thick: 0.07, round: 0.1 }));
  const swing = -13, foot = on(low); foot[2] -= 0.18; foot[1] -= 0.25;
  const rod = mul(spin(X, -fore), spin(Z, swing));
  const along = (d) => { const v = turn(rod, [0, d, 0.09]); return [foot[0] + v[0], foot[1] + v[1], foot[2] + v[2]]; };
  const gold = [
    card({ at: along(0), q: rod, w: 0.22, h: 4.9, thick: 0.05, round: 0.05, gold: 1 }),
    card({ at: along(2.75), q: rod, w: 1.2, top: 1.7, h: 1.25, thick: 0.17, round: 0.12, gold: 1 }),
  ];
  return placed({ cards: [...cards, ...gold], light: { at: [0, y + 1.0, 1.55], r: 0.36 } }, -27, [0, 0, 0]);
}

export const THINGS = { chat: letter(), discover: cardHouse(), studio: nib(), settings: metronome() };
export const ORDER = ["chat", "discover", "studio", "settings"];
for (const [name, { cards }] of Object.entries(THINGS)) {
  if (cards.length !== 17) throw new Error(`${name} has ${cards.length} cards, not 17`);
}
