import type { GL } from "./gl";
import { mesh, program } from "./gl";
import { CINEMA, LENS, NOISE } from "./lens";

/** Height of the street, seen from the room */
const STREET = -7;
/** The roads, and the lights on them: from, to, how many, what they are */
const LANES: ReadonlyArray<{ from: readonly number[]; to: readonly number[]; seed: number; cars: number; size: number; warm: number }> = [
  // The avenue: away from us, and to us
  { from: [0.35, STREET + 0.1, -14], to: [0.35, STREET + 0.1, -92], seed: 1.5, cars: 46, size: 0.2, warm: 1 },
  { from: [0.85, STREET + 0.1, -14], to: [0.85, STREET + 0.1, -92], seed: 2.0, cars: 34, size: 0.2, warm: 1 },
  { from: [-0.35, STREET + 0.1, -92], to: [-0.35, STREET + 0.1, -14], seed: 1.7, cars: 44, size: 0.22, warm: 0 },
  { from: [-0.85, STREET + 0.1, -92], to: [-0.85, STREET + 0.1, -14], seed: 2.2, cars: 30, size: 0.22, warm: 0 },
  // The high roads that cross it
  { from: [-26, -1.92, -22.4], to: [26, -1.92, -22.4], seed: 0.62, cars: 24, size: 0.12, warm: 1 },
  { from: [26, -1.92, -21.6], to: [-26, -1.92, -21.6], seed: 0.5, cars: 20, size: 0.12, warm: 0 },
  { from: [44, -3.0, -40], to: [-44, -3.0, -40], seed: 0.9, cars: 40, size: 0.16, warm: 0 },
  // Two ways in the air
  { from: [-30, 3.1, -34], to: [30, 2.2, -48], seed: 0.95, cars: 5, size: 0.17, warm: 0 },
  { from: [30, 4.6, -62], to: [-40, 5.2, -56], seed: 1.1, cars: 6, size: 0.24, warm: 1 },
];

interface Tower { x: number; z: number; w: number; d: number; top: number; seed: number; style: number; lit: number }

/** What the picture needs in a certain place: a tower for the clock, close ones at the sides */
export type Placed = Pick<Tower, "x" | "z" | "w" | "top">;

/** The same city every time, around those. */
function towers(placed: readonly Placed[]): Tower[] {
  let state = 77;
  const next = () => ((state = (state * 16807) % 2147483647) / 2147483647);
  const list: Tower[] = [];
  placed.forEach((t, i) => list.push({ ...t, d: i ? 1.1 : 3, seed: [0.91, 0.13, 0.37][i % 3], style: [1, 1, 0][i % 3], lit: [0.24, 0.16, 0.3][i % 3] }));
  for (const [z, step, low, high, lit] of [
    // Roofs far below, then the towers, row behind row
    [-9, 2.2, -6.6, -4.4, 0.3], [-12, 2.8, -6.2, -3, 0.34],
    [-15, 3.4, -2.6, 2.6, 0.3], [-20.5, 3.3, -1.4, 3.6, 0.34], [-28, 4, -1.4, 4.6, 0.36], [-37, 4.6, -1, 5.4, 0.38],
    [-49, 5.4, -0.5, 6.6, 0.4], [-64, 6.5, 0, 8.4, 0.42], [-84, 8, 0.5, 10, 0.42],
  ]) {
    for (const side of [-1, 1]) {
      const reach = -z * 1.35 + 3;
      for (let x = 1.75; x < reach; ) {
        const w = step * (0.55 + next() * 0.6);
        const seed = next(), tall = Math.pow(next(), 1.5);
        const place = side * (x + w / 2);
        x += w + step * 0.12 * next();
        // One stands in the other's place
        if (placed.some((t) => Math.abs(t.z - z) < 4 && Math.abs(t.x - place) < (t.w + w) / 2 + 0.2)) continue;
        list.push({ x: place, z: z - next() * 3, w, d: step * (0.6 + next() * 0.5), top: low + (high - low) * tall, seed, style: Math.floor(next() * 4), lit: lit * (0.6 + next() * 0.8) });
      }
    }
  }
  // The end of the avenue
  list.push({ x: 1.4, z: -100, w: 6, d: 5, top: 7.5, seed: 0.22, style: 2, lit: 0.4 }, { x: -5, z: -96, w: 6, d: 5, top: 14, seed: 0.62, style: 1, lit: 0.4 });
  return list;
}

/** Floats: place 3, metres on the wall 2, seed style light 3, which way it looks 1 */
function build(placed: readonly Placed[]): Float32Array {
  const out: number[] = [];
  const face = (a: number[], b: number[], c: number[], d: number[], w: number, h: number, t: Tower, side: number) => {
    const at = (p: number[], u: number, v: number) => out.push(...p, u, v, t.seed, t.style, t.lit, side);
    for (const i of [0, 1, 2, 0, 2, 3]) at([a, b, c, d][i], i === 1 || i === 2 ? w : 0, i > 1 ? h : 0);
  };
  const box = (t: Tower, low: number) => {
    const l = t.x - t.w / 2, r = t.x + t.w / 2, f = t.z, k = t.z - t.d, y0 = low, y1 = t.top, h = y1 - y0;
    face([l, y0, f], [r, y0, f], [r, y1, f], [l, y1, f], t.w, h, t, 0);
    if (t.x < 0) face([r, y0, f], [r, y0, k], [r, y1, k], [r, y1, f], t.d, h, t, 1);
    else face([l, y0, k], [l, y0, f], [l, y1, f], [l, y1, k], t.d, h, t, 1);
    face([l, y1, f], [r, y1, f], [r, y1, k], [l, y1, k], t.w, t.d, t, 2);
  };
  // From near to far, so that what is hidden is not painted.
  for (const t of towers(placed).sort((a, b) => b.z - a.z)) {
    box(t, STREET);
    if (t.style !== 3 && t.w > 2 && t.top < 8) {
      const s = t.seed;
      box({ ...t, w: t.w * (0.45 + s * 0.3), d: t.d * 0.6, z: t.z - t.d * 0.2, top: t.top + 0.5 + s * 1.6, lit: t.lit }, t.top);
      if (s > 0.45) box({ ...t, w: 0.09, d: 0.09, x: t.x + (s - 0.7) * t.w * 0.4, z: t.z - t.d * 0.4, top: t.top + 1.4 + s * 3, style: 4 }, t.top);
    }
  }
  const plain: Tower = { x: 0, z: 0, w: 0, d: 0, top: 0, seed: 0.5, style: 5, lit: 0 };
  // The high roads
  for (const [y, z, d, long] of [[-2, -21, 2, 30], [-3.1, -39.4, 1.6, 50]]) {
    face([-long, y - 0.26, z], [long, y - 0.26, z], [long, y + 0.1, z], [-long, y + 0.1, z], long * 2, 0.36, plain, 3);
    face([-long, y, z], [long, y, z], [long, y, z - d], [-long, y, z - d], long * 2, d, plain, 2);
  }
  // The ground, and the avenue on it
  face([-90, STREET - 0.02, -3], [90, STREET - 0.02, -3], [90, STREET - 0.02, -110], [-90, STREET - 0.02, -110], 180, 107, plain, 2);
  const road: Tower = { ...plain, style: 6 };
  face([-2.4, STREET, -8], [2.4, STREET, -8], [2.4, STREET, -110], [-2.4, STREET, -110], 4.8, 102, road, 2);
  return new Float32Array(out);
}

const CITY_VERTEX = `
in vec3 aAt; in vec2 aWall; in vec3 aWho; in float aSide;
out vec3 vAt; out vec2 vWall; flat out vec3 vWho; flat out float vSide;
${LENS}
void main() {
  vAt = aAt; vWall = aWall; vWho = aWho; vSide = aSide;
  gl_Position = lens(aAt);
}`;

const CITY_FRAGMENT = `
in vec3 vAt; in vec2 vWall; flat in vec3 vWho; flat in float vSide;
uniform float uDay;
out vec4 colour;
${NOISE}${CINEMA}
// How much of a pixel lies between a and b of every cell
float bar(float x, float a, float b, float w) {
  float f = fract(x);
  float one = clamp((min(f + 0.5 * w, b) - max(f - 0.5 * w, a)) / w, 0.0, 1.0);
  return mix(one, b - a, smoothstep(0.7, 1.4, w));
}
vec3 haze(float y) {
  float up = clamp((y + 7.0) / 16.0, 0.0, 1.0);
  vec3 night = mix(vec3(0.300, 0.235, 0.150), vec3(0.085, 0.175, 0.195), smoothstep(0.0, 0.55, up));
  vec3 day = mix(vec3(0.965, 0.835, 0.665), vec3(0.735, 0.835, 0.865), smoothstep(0.0, 0.8, up));
  return mix(night, day, uDay);
}
void main() {
  float away = 3.4 - vAt.z, seed = vWho.x, style = vWho.y;
  float up = vAt.y + 7.0;
  // Night: a dark body, lit from the street below. Day: a low sun from the left. What looks at it is gold, the rest is blue.
  vec3 night = mix(vec3(0.026, 0.056, 0.068), vec3(0.042, 0.082, 0.094), seed) * (0.75 + 0.5 * smoothstep(0.0, 12.0, up));
  night *= vSide > 0.5 && vSide < 1.5 ? 1.5 : 1.0;
  vec3 street = vec3(0.60, 0.36, 0.15) * exp(-up * 0.42) * (vSide > 1.5 ? 0.10 : vSide > 0.5 ? 0.62 : 0.30);
  night += street;
  bool wall = vSide > 0.5 && vSide < 1.5, sunny = wall && vAt.x > 0.0;
  vec3 day = sunny ? vec3(1.02, 0.865, 0.665) * (0.86 + 0.16 * seed) : mix(vec3(0.335, 0.425, 0.470), vec3(0.475, 0.550, 0.575), seed) * (wall ? 0.80 : 1.0);
  day *= 0.80 + 0.28 * smoothstep(0.0, 13.0, up);
  vec3 glass = vec3(0.0);
  if (vSide < 1.5 && style < 3.5) {
    vec2 cell = style < 0.5 ? vec2(0.24, 0.30) : style < 1.5 ? vec2(0.52, 0.26) : style < 2.5 ? vec2(0.17, 0.42) : vec2(0.34, 0.36);
    vec2 pane = style < 0.5 ? vec2(0.60, 0.56) : style < 1.5 ? vec2(0.90, 0.40) : style < 2.5 ? vec2(0.50, 0.74) : vec2(0.70, 0.46);
    // The near wall by day: wide panes between piers, an office block. With low panes it looks like brick
    bool near = style > 0.5 && style < 1.5;
    if (near) pane = mix(pane, vec2(0.94, 0.70), uDay);
    vec3 body = day;
    vec2 g = vWall / cell, w = max(fwidth(g), vec2(1e-4)), id = floor(g);
    float in_ = bar(g.x, 0.5 - pane.x * 0.5, 0.5 + pane.x * 0.5, w.x) * bar(g.y, 0.5 - pane.y * 0.5, 0.5 + pane.y * 0.5, w.y);
    float far = smoothstep(0.45, 1.1, max(w.x, w.y));
    float floorLight = hash(vec2(id.y, seed * 91.0));
    float lit = step(hash(id + seed * 57.0), vWho.z * (0.45 + 1.1 * floorLight));
    float strong = 0.45 + 0.55 * hash(id.yx + seed * 31.0);
    float kind = hash(id * 1.7 + seed * 13.0);
    vec3 lamp = kind < 0.62 ? vec3(1.0, 0.74, 0.42) : kind < 0.88 ? vec3(0.80, 0.93, 0.95) : vec3(0.32, 0.86, 0.90);
    vec3 each = lamp * lit * strong, mean = vec3(0.86, 0.80, 0.62) * vWho.z * 0.62;
    glass = in_ * mix(each, mean, far) * mix(0.62, 0.95, smoothstep(8.0, 26.0, away));
    night = mix(night, night * 0.5 + vec3(0.004, 0.016, 0.020) * (1.0 + kind), in_ * 0.8);
    // By day a pane mirrors the sky: warm where it looks down the street, blue further up. In a few a lamp is still on.
    vec3 seen = mix(vec3(0.93, 0.79, 0.62), vec3(0.36, 0.56, 0.65), clamp(up / 15.0 + (kind - 0.5) * 0.5, 0.0, 1.0)) * mix(0.60, 1.02, kind);
    seen = mix(seen, vec3(1.0, 0.95, 0.83), step(0.95, kind));
    seen = mix(seen, vec3(1.0, 0.77, 0.42), lit * step(0.80, strong) * 0.9);
    day = mix(day, seen, in_ * (sunny ? 0.55 : 0.86) * (1.0 - 0.35 * far));
    // Storeys and the lines between them
    day *= 1.0 - 0.10 * bar(g.y, 0.0, 0.12, w.y);
    if (near) day = mix(day, body * 1.16, bar(g.x / 4.0, 0.0, 0.10, w.x / 4.0) * (1.0 - far));
  }
  if (style > 2.5 && style < 3.5 && vSide < 0.5) {
    // Two upright lines of light on the corner of a few
    float e = 1.0 - smoothstep(0.0, 0.05 + fwidth(vWall.x), abs(vWall.x - 0.12));
    glass += vec3(0.16, 0.66, 0.72) * e * step(0.45, seed);
  }
  if (vSide > 1.5 && vSide < 2.5) { night *= 0.8; day *= up < 0.1 ? 0.62 : 1.24; }
  if (vSide > 2.5) {
    // The edge of a high road: a line of lamps under its rail
    float line = bar(vWall.y / 0.36, 0.08, 0.34, max(fwidth(vWall.y / 0.36), 1e-4));
    glass += vec3(1.0, 0.70, 0.36) * line * 0.55 * (0.55 + 0.45 * bar(vWall.x / 1.1, 0.1, 0.62, max(fwidth(vWall.x / 1.1), 1e-4)));
    night = vec3(0.045, 0.060, 0.064); day *= 0.86;
  }
  if (style > 5.5) {
    // Wet ground: the lamps of the street stand in it
    float lamps = 0.35 + 0.65 * exp(-pow(fract(vAt.z / 3.2) - 0.5, 2.0) * 14.0);
    float lane = 1.0 - smoothstep(0.012, 0.03, abs(abs(vAt.x) - 0.6)) * 1.0;
    night = vec3(0.34, 0.205, 0.090) * lamps * (1.0 - 0.6 * smoothstep(0.9, 2.2, abs(vAt.x))) * (0.35 + 0.65 * smoothstep(9.0, 24.0, away));
    night += vec3(0.20, 0.16, 0.10) * lane * step(0.5, fract(vAt.z / 1.1));
    // Wet by day too: the sun stands in the middle of it
    day = mix(vec3(0.20, 0.28, 0.33), vec3(1.0, 0.87, 0.68), exp(-pow(vAt.x / 1.1, 2.0)) * (0.22 + 0.62 * smoothstep(12.0, 46.0, away)));
    day += vec3(0.30, 0.28, 0.24) * lane * step(0.5, fract(vAt.z / 1.1));
  }
  float fog = 1.0 - exp(-max(away - mix(8.0, 5.0, uDay), 0.0) / mix(38.0, 34.0, uDay));
  vec3 air = haze(vAt.y);
  if (uReal > 0.0) {
    // Towers stand as dark shapes one behind the other, each a little lighter than the one before it; mist lies in banks over the street
    float bank = cloud(vec2(vAt.x * 0.16 + away * 0.07, vAt.y * 0.42 - away * 0.03)) * 0.65 + 0.35 * cloud(vec2(vAt.x * 0.45, vAt.y * 1.1 + away * 0.11));
    float mist = smoothstep(7.0, 27.0, away) * exp(-max(up - 1.5, 0.0) * 0.13) * (0.35 + 0.95 * bank);
    fog = mix(fog, clamp(fog * mix(0.72, 0.80, uDay) + mix(0.78, 0.55, uDay) * mist, 0.0, 0.97), uReal);
    night *= mix(1.0, mix(0.34, 0.80, smoothstep(6.0, 30.0, away)), uReal); air *= mix(vec3(1.0), mix(vec3(1.95, 1.72, 1.55), vec3(1.03, 0.99, 0.95), uDay), uReal);
    glass *= 1.0 + 0.45 * uReal; day *= mix(vec3(1.0), sunny ? vec3(1.12, 1.02, 0.88) : vec3(0.70, 0.76, 0.84), uReal);
  }
  vec3 c = mix(mix(night, day, uDay), air, fog) + glass * (1.0 - fog * 0.72) * (1.0 - uDay * 0.92);
  colour = vec4(c + grain(gl_FragCoord.xy), 1.0);
}`;

const SKY_VERTEX = `
in vec2 aAt; out vec2 vAt;
void main() { vAt = aAt; gl_Position = vec4(aAt, 0.9999, 1.0); }`;
const SKY_FRAGMENT = `
in vec2 vAt; uniform float uDay; uniform float uHorizon; out vec4 colour;
${NOISE}
void main() {
  float up = clamp((vAt.y - uHorizon) / (1.0 - uHorizon), 0.0, 1.0);
  vec3 night = mix(vec3(0.150, 0.225, 0.225), vec3(0.026, 0.062, 0.088), pow(up, 0.62));
  vec3 day = mix(vec3(0.990, 0.885, 0.735), vec3(0.400, 0.610, 0.700), pow(up, 0.62));
  colour = vec4(mix(night, day, uDay) + grain(gl_FragCoord.xy), 1.0);
}`;

const CAR_VERTEX = `
in vec3 aFrom; in vec3 aTo; in vec3 aCar; // where on the way, size, warm
uniform float uDot;
out vec4 vCar;
${LENS}
void main() {
  float t = aCar.x;
  vec3 at = mix(aFrom, aTo, t);
  gl_Position = lens(at);
  float size = aCar.y * uDot / gl_Position.w;
  // Far cars stay a point that only gets fainter
  gl_PointSize = max(size, 2.2);
  float faint = min(1.0, size / 2.2);
  float ends = smoothstep(0.0, 0.04, t) * smoothstep(1.0, 0.96, t);
  vCar = vec4(aCar.z, faint * ends * mix(1.0, 0.5, smoothstep(30.0, 95.0, gl_Position.w)), 0.0, 0.0);
}`;
const CAR_FRAGMENT = `
in vec4 vCar; uniform float uDay; out vec4 colour;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.35, r) * vCar.y;
  vec3 night = mix(vec3(0.90, 0.97, 1.0), vec3(1.0, 0.56, 0.20), vCar.x);
  vec3 day = mix(vec3(1.0, 0.97, 0.88), vec3(0.86, 0.22, 0.12), vCar.x);
  // By night light is added, by day a thing covers what is behind it
  colour = vec4(mix(night, day, uDay) * a, a * uDay);
}`;

export function makeCity(gl: GL, placed: readonly Placed[]) {
  const walls = program(gl, CITY_VERTEX, CITY_FRAGMENT, ["aAt", "aWall", "aWho", "aSide"]);
  const sky = program(gl, SKY_VERTEX, SKY_FRAGMENT, ["aAt"]);
  const cars = program(gl, CAR_VERTEX, CAR_FRAGMENT, ["aFrom", "aTo", "aCar"]);
  const data = build(placed);
  const city = mesh(gl, data, [3, 2, 3, 1]);
  const all = mesh(gl, new Float32Array([-1, -1, 3, -1, -1, 3]), [2]);
  const rows: number[] = [];
  for (const lane of LANES) {
    for (let i = 0; i < lane.cars; i++) {
      const loose = Math.sin(i * 12.9898 + lane.seed * 78.233) * 43758.5453;
      rows.push(...lane.from, ...lane.to, (i + 0.8 * (loose - Math.floor(loose))) / lane.cars, lane.size, lane.warm);
    }
  }
  const traffic = mesh(gl, new Float32Array(rows), [3, 3, 3]);
  return {
    programs: [walls, cars] as const,
    free() {
      [walls, sky, cars].forEach((p) => p.free());
      for (const { vao, buffer } of [city, all, traffic]) {
        gl.deleteVertexArray(vao);
        gl.deleteBuffer(buffer);
      }
    },
    draw({ day, light, dot, horizon }: { day: number; light: number; dot: number; horizon: number }) {
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      walls.use();
      walls.set("uDay", day);
      walls.set("uReal", light);
      gl.bindVertexArray(city.vao);
      gl.drawArrays(gl.TRIANGLES, 0, data.length / 9);
      gl.depthFunc(gl.LEQUAL);
      sky.use();
      sky.set("uDay", day);
      sky.set("uHorizon", horizon);
      gl.bindVertexArray(all.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      cars.use();
      cars.set("uDay", day);
      cars.set("uDot", dot);
      gl.bindVertexArray(traffic.vao);
      gl.drawArrays(gl.POINTS, 0, rows.length / 9);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    },
  };
}
