// The path tracer: one fragment shader, one light path per pixel and draw call.
// Runs in WebGL 2, so any browser with a graphics card is the renderer.

export const PARTS = 17;
export const TEXELS = 10;

export const TRACE = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uParts;
uniform uint uSeed;
uniform vec4 uCrop;      // where this picture begins in the whole one, and the whole one's size
uniform vec4 uCore;      // the small light in the thing: place, radius
uniform float uDay;      // 0 night, 1 day
uniform vec3 uEye, uAim;
uniform float uHalf;     // half of the height that is seen, at uAim
uniform float uLamp;     // how bright the lamp is
uniform float uReal;     // 0: lit so that everything is seen, 1: one lamp, and dark where it does not reach
uniform float uWear;     // 0: as new, 1: used for many years
uniform int uHide;       // 1: the lamp lights the room but is not seen itself; 2: only the lamp is seen
layout(location=0) out vec4 oLight;
layout(location=1) out vec4 oColor;
layout(location=2) out vec4 oShape;

const float PI = 3.14159265;
const float FAR = 1e4;
const vec3 LAMP = vec3(-9.6, 11.6, 3.4);   // the rim of the shade
const float BULB = 0.62;
const float FLOOR = -0.62, WALL = -9.0;

uint state;
float rnd() { state = state * 747796405u + 2891336453u; uint w = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u; return float((w >> 22u) ^ w) / 4294967296.0; }
vec2 rnd2() { return vec2(rnd(), rnd()); }

float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float cloud(vec3 p) { return noise(p) * 0.5 + noise(p * 2.03 + 7.1) * 0.27 + noise(p * 4.1 + 3.7) * 0.15 + noise(p * 8.3) * 0.08; }

/* What years of use leave. All of it is as large as one can still see it: a point of the picture is 0.05 wide */
/// Scratches: short thin lines, each in a cell of its own, most of them in one direction.
float scratches(vec2 p, float cell, float share, float salt) {
  float most = 0.0;
  for (int k = 0; k < 3; k++) {
    float s = salt + float(k) * 17.3, a = (hash(vec3(s, 1.0, 2.0)) - 0.5) * 2.4; vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * p / vec2(cell * 2.2, cell * 0.6);
    vec2 id = floor(q), f = q - id - 0.5; float r = hash(vec3(id, s)); if (r > share) continue;
    float tilt = (hash(vec3(id, s + 3.0)) - 0.5) * 0.7, off = (hash(vec3(id, s + 5.0)) - 0.5) * 0.5, reach = 0.18 + 0.3 * hash(vec3(id, s + 7.0));
    float d = abs(f.y - off - f.x * tilt) * cell * 0.6;
    most = max(most, (1.0 - smoothstep(0.006, 0.034, d)) * smoothstep(reach, reach * 0.5, abs(f.x)) * (0.35 + 0.65 * hash(vec3(id, s + 9.0))));
  }
  return most;
}
/// The mark a wet foot of a glass has left: a ring that is not closed.
float wetRing(vec2 p, vec2 mid, float r, float salt) {
  vec2 q = p - mid; float d = abs(length(q) - r - 0.05 * noise(vec3(q * 1.7, salt))), a = noise(vec3(normalize(q + 1e-4) * 1.6, salt));
  return (1.0 - smoothstep(0.03, 0.11, d)) * smoothstep(0.28, 0.62, a);
}

vec3 turn(vec4 q, vec3 v) { vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
vec4 undo(vec4 q) { return vec4(-q.xyz, q.w); }
vec4 P(int i, int k) { return texelFetch(uParts, ivec2(k, i), 0); }

struct Card { vec3 at; vec4 q; float thick, h, round, bend; vec4 hole; float l[5]; float r[5]; };
Card cardOf(int i) {
  Card c; vec4 a = P(i, 0); c.at = a.xyz; c.thick = a.w; c.q = P(i, 1);
  vec4 b = P(i, 2), d = P(i, 3), e = P(i, 4), f = P(i, 5);
  c.l = float[5](b.x, b.y, b.z, b.w, d.x); c.r = float[5](d.y, d.z, d.w, e.x, e.y);
  c.h = e.z; c.round = e.w; c.bend = f.x; c.hole = vec4(f.yzw, P(i, 6).x);
  return c;
}

/// How far an edge goes at a height (0..1), and how it slopes there.
vec2 edge(float k[5], float v) {
  float t = clamp(v, 0.0, 1.0) * 4.0; int i = int(min(3.0, floor(t))); float f = t - float(i);
  float b = k[i], c = k[i + 1];
  float a = i > 0 ? k[i - 1] : 2.0 * b - c, d = i < 3 ? k[i + 2] : 2.0 * c - b;
  float m = 0.5 * (c - a), n = 0.5 * (d - b);
  float x = b + f * (m + f * (3.0 * (c - b) - 2.0 * m - n + f * (2.0 * (b - c) + m + n)));
  float s = m + f * (2.0 * (3.0 * (c - b) - 2.0 * m - n) + 3.0 * f * (2.0 * (b - c) + m + n));
  return vec2(x, s * 4.0);
}
float outline(Card c, vec2 p) {
  vec2 l = edge(c.l, p.y / c.h), r = edge(c.r, p.y / c.h);
  float side = max((l.x - p.x) / sqrt(1.0 + l.y * l.y / (c.h * c.h)), (p.x - r.x) / sqrt(1.0 + r.y * r.y / (c.h * c.h)));
  vec2 q = vec2(side, max(-p.y, p.y - c.h)) + c.round;
  float d = min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - c.round;
  if (c.hole.z > 0.0) {
    vec2 o = p - c.hole.xy; if (o.y < 0.0) o.y = min(o.y + c.hole.w, 0.0);
    d = max(d, c.hole.z - length(o));
  }
  // Edges that have been knocked against things: small nicks, and corners that are no longer sharp
  if (uWear > 0.0 && abs(d) < 0.12) d += uWear * 0.07 * smoothstep(0.66, 0.92, noise(vec3(p * 1.7, c.h)));
  return d;
}
float solid(Card c, vec3 p) {
  const float e = 0.014;
  vec2 w = vec2(outline(c, p.xy), abs(p.z - c.bend * p.x * p.x) / sqrt(1.0 + 4.0 * c.bend * c.bend * p.x * p.x) - c.thick) + e;
  return min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - e;
}

/// Where a ray meets a card, or FAR.
float meetCard(int i, vec3 ro, vec3 rd, float most, out vec3 at) {
  vec4 a = P(i, 0), q = undo(P(i, 1));
  vec3 o = turn(q, ro - a.xyz), d = turn(q, rd);
  vec3 lo = P(i, 8).xyz, hi = P(i, 9).xyz, inv = 1.0 / d;
  vec3 t0 = (lo - o) * inv, t1 = (hi - o) * inv, n = min(t0, t1), f = max(t0, t1);
  float from = max(max(n.x, n.y), max(n.z, 0.0)), to = min(min(f.x, f.y), min(f.z, most));
  if (from > to) return FAR;
  Card c = cardOf(i);
  float t = from;
  if (c.bend == 0.0 && n.z >= from - 1e-5) {
    vec3 p = o + d * n.z;
    if (outline(c, p.xy) < -0.016) { at = p; return n.z; }
  }
  for (int k = 0; k < 60; k++) {
    vec3 p = o + d * t; float s = solid(c, p);
    if (s < 0.0015) { at = p; return t; }
    t += max(s * (c.bend == 0.0 ? 0.96 : 0.8), 0.002);
    if (t > to) return FAR;
  }
  return FAR;
}
vec3 cardNormal(int i, vec3 p, out float rim) {
  Card c = cardOf(i); rim = outline(c, p.xy);
  float side = p.z - c.bend * p.x * p.x;
  if (rim < -0.016) return normalize(vec3(-2.0 * c.bend * p.x, 0, 1)) * sign(side);
  vec2 e = vec2(0.003, 0);
  return normalize(vec3(solid(c, p + e.xyy) - solid(c, p - e.xyy), solid(c, p + e.yxy) - solid(c, p - e.yxy), solid(c, p + e.yyx) - solid(c, p - e.yyx)));
}

float capsule(vec2 p, vec2 a, vec2 b, float r) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) - r; }
/// The lacquered tray everything stands on, as a profile that goes round.
float tray(vec3 p) {
  vec2 q = vec2(length(p.xz), p.y);
  vec2 b = abs(q - vec2(4.2, -0.17)) - vec2(4.6, 0.13);
  float d = min(max(b.x, b.y), 0.0) + length(max(b, 0.0)) - 0.04;
  d = min(d, capsule(q, vec2(8.7, -0.12), vec2(9.55, 0.5), 0.075));
  return min(d, length(q - vec2(9.58, 0.53)) - 0.14);
}
float shade(vec3 p) {
  p -= LAMP; vec2 q = vec2(length(p.xz), p.y);
  float d = capsule(q, vec2(2.75, 0.0), vec2(1.25, 1.35), 0.045);
  d = min(d, capsule(q, vec2(1.25, 1.35), vec2(0.5, 1.75), 0.045));
  d = min(d, length(q - vec2(2.75, 0.0)) - 0.085);
  d = min(d, capsule(q, vec2(0.0, 1.8), vec2(0.0, 2.35), 0.42));
  return min(d, max(q.x - 0.055, 2.2 - q.y));
}
float march(int what, vec3 ro, vec3 rd, float from, float to) {
  float t = from;
  for (int k = 0; k < 90; k++) {
    vec3 p = ro + rd * t; float s = what == 0 ? tray(p) : shade(p);
    if (s < 0.002) return t;
    t += max(s * 0.95, 0.003);
    if (t > to) return FAR;
  }
  return FAR;
}
vec2 drum(vec3 ro, vec3 rd, vec2 mid, float r, float low, float high) {
  vec2 o = ro.xz - mid; float a = dot(rd.xz, rd.xz), b = dot(o, rd.xz), c = dot(o, o) - r * r, h = b * b - a * c;
  if (h < 0.0) return vec2(FAR, -FAR);
  h = sqrt(h); vec2 t = vec2(-b - h, -b + h) / a, y = (vec2(low, high) - ro.y) / rd.y;
  return vec2(max(max(t.x, min(y.x, y.y)), 0.0), min(t.y, max(y.x, y.y)));
}
float ball(vec3 ro, vec3 rd, vec4 s) {
  vec3 o = ro - s.xyz; float b = dot(o, rd), h = b * b - dot(o, o) + s.w * s.w;
  if (h < 0.0) return FAR; float t = -b - sqrt(h); return t > 1e-3 ? t : FAR;
}

/* What a ray meets */
const int NONE = 0, CARD = 1, TRAY = 2, SHADE = 3, TABLE = 4, BOARDS = 5, CORE = 6, BULBL = 7;
struct Hit { float t; int what; int card; vec3 at; };

Hit meet(vec3 ro, vec3 rd, bool lights, bool first) {
  Hit h = Hit(FAR, NONE, -1, vec3(0));
  if (rd.y < 0.0) { float t = (FLOOR - ro.y) / rd.y; if (t > 1e-3) { h.t = t; h.what = TABLE; } }
  if (rd.z < 0.0) { float t = (WALL - ro.z) / rd.z; if (t > 1e-3 && t < h.t) { h.t = t; h.what = BOARDS; } }
  vec2 d = drum(ro, rd, vec2(0), 9.8, -0.4, 0.72);
  if (d.x < min(d.y, h.t)) { float t = march(0, ro, rd, d.x, min(d.y, h.t)); if (t < h.t) { h.t = t; h.what = TRAY; } }
  if (!(first && uHide == 1)) {
    d = drum(ro, rd, LAMP.xz, 2.9, LAMP.y - 0.15, LAMP.y + 30.0);
    if (d.x < min(d.y, h.t)) { float t = march(1, ro, rd, d.x, min(d.y, h.t)); if (t < h.t) { h.t = t; h.what = SHADE; } }
  }
  vec3 at;
  for (int i = 0; i < ${PARTS}; i++) {
    float t = meetCard(i, ro, rd, h.t, at);
    if (t < h.t) { h.t = t; h.what = CARD; h.card = i; h.at = at; }
  }
  if (lights) {
    float t = ball(ro, rd, uCore); if (t < h.t) { h.t = t; h.what = CORE; }
    if (!(first && uHide == 1)) { t = ball(ro, rd, vec4(LAMP + vec3(0, 0.5, 0), BULB)); if (t < h.t) { h.t = t; h.what = BULBL; } }
  }
  return h;
}
bool open(vec3 ro, vec3 rd, float most) {
  vec3 at;
  if (rd.z < 0.0 && (WALL - ro.z) / rd.z < most) return false;
  if (rd.y < 0.0 && (FLOOR - ro.y) / rd.y < most) return false;
  for (int i = 0; i < ${PARTS}; i++) if (meetCard(i, ro, rd, most, at) < most) return false;
  vec2 d = drum(ro, rd, vec2(0), 9.8, -0.4, 0.72);
  if (d.x < min(d.y, most) && march(0, ro, rd, d.x, min(d.y, most)) < most) return false;
  d = drum(ro, rd, LAMP.xz, 2.9, LAMP.y - 0.15, LAMP.y + 30.0);
  return !(d.x < min(d.y, most) && march(1, ro, rd, d.x, min(d.y, most)) < most);
}

/* What things are made of */
struct Stuff { vec3 color; float rough, metal, coat, through; };

/// One thin line of ink or gold beside an outline.
float line(float d, float at, float wide) { return 1.0 - smoothstep(wide * 0.5, wide * 0.5 + 0.02, abs(d - at)); }

/// How much gold (on the green side) or ink (on the parchment side) a print puts here.
float print(int kind, vec2 p, float rim, float h, bool green) {
  float d = -rim;
  if (green) {
    if (kind == 0) return line(d, 0.2, 0.05);
    float g = max(line(d, 0.17, 0.06), line(d, 0.3, 0.025));
    if (kind == 4 && d > 0.42) {
      vec2 q = p - vec2(0, h * 0.5), r = vec2(q.x + q.y * 0.62, q.x - q.y * 0.62) / 0.42, c = abs(fract(r) - 0.5);
      g = max(g, 0.75 * (1.0 - smoothstep(0.03, 0.075, 0.5 - max(c.x, c.y))));
      float star = pow(abs(q.x), 0.6) + pow(abs(q.y * 0.72), 0.6);
      g = mix(g, 0.0, 1.0 - smoothstep(0.78, 0.8, star)); g = max(g, 1.0 - smoothstep(0.66, 0.69, star));
    }
    return g;
  }
  if (kind == 1) {
    float g = line(d, 0.17, 0.04); vec2 q = p - vec2(0, h * 0.5);
    g = max(g, 1.0 - smoothstep(0.62, 0.65, pow(abs(q.x), 0.62) + pow(abs(q.y * 0.72), 0.62)));
    vec2 s = abs(q) - vec2(0.72, h * 0.5 - 0.52);
    return max(g, 1.0 - smoothstep(0.13, 0.15, abs(s.x) + abs(s.y) * 0.72));
  }
  if (kind == 2) {
    float row = floor((h - p.y) / 0.36), y = fract((h - p.y) / 0.36);
    if (row < 1.0 || d < 0.5) return 0.0;
    float word = noise(vec3(p.x * 2.6 + row * 17.0, row * 3.1, 2.0)), wave = 0.09 * sin(p.x * 23.0 + 5.0 * noise(vec3(p.x * 4.0, row, 9.0)));
    float end = 0.55 + 0.45 * hash(vec3(row, 5.0, 1.0));
    return 0.75 * step(0.3, word) * (1.0 - smoothstep(0.1, 0.2, abs(y - 0.5 + wave))) * (d > 0.5 && fract(row / 5.0) > 0.7 ? step(p.x, -2.0 + 4.0 * end) : 1.0);
  }
  if (kind == 3) {
    float row = floor(p.y / 0.3), y = fract(p.y / 0.3), mark = mod(row, 4.0) < 0.5 ? 0.78 : 0.42;
    float g = line(p.x, 0.0, 0.035);
    if (d > 0.14 && row > 0.5) g = max(g, (1.0 - smoothstep(0.06, 0.12, abs(y - 0.5))) * step(abs(abs(p.x) - mark * 0.5 - 0.14), mark * 0.5));
    return g;
  }
  return 0.0;
}

vec3 bump(vec3 n, vec3 p, float size, float deep) {
  vec2 e = vec2(0.02 / size, 0); float c = cloud(p * size);
  vec3 g = vec3(cloud((p + e.xyy) * size) - c, cloud((p + e.yxy) * size) - c, cloud((p + e.yyx) * size) - c) / e.x;
  return normalize(n - deep * (g - n * dot(g, n)));
}

const vec3 GOLD = vec3(0.86, 0.62, 0.30), GREEN = vec3(0.016, 0.062, 0.044), PARCHMENT = vec3(0.83, 0.735, 0.56), INK = vec3(0.035, 0.06, 0.045);

Stuff stuff(Hit h, vec3 p, inout vec3 n, float cosine) {
  if (h.what == CARD) {
    vec4 a = P(h.card, 6), b = P(h.card, 7); float seed = P(h.card, 8).w, rim; vec3 q = h.at;
    vec3 ln = cardNormal(h.card, q, rim); vec4 turned = P(h.card, 1); n = turn(turned, ln);
    float high = P(h.card, 4).z; vec3 grain = q * vec3(1, 1, 3) + seed * 13.7;
    float fibre = cloud(grain * vec3(9, 3, 9)), blot = cloud(grain * 0.8), worn = smoothstep(-0.1, 0.0, rim) * smoothstep(0.42, 0.62, cloud(grain * 5.0));
    if (b.w > 0.5) {
      // Old gold: engraved twice along its edge, brown in the lines, brighter where hands went.
      float cut = max(line(-rim, 0.2, 0.05), line(-rim, 0.3, 0.025)); float smear = cloud(grain * vec3(2.0, 0.6, 2.0));
      n = turn(turned, bump(ln, grain, 2.2, 0.035));
      vec3 c = GOLD * mix(0.78, 1.06, smear); c = mix(c, vec3(0.17, 0.10, 0.045), cut * 0.85); c = mix(c, vec3(0.95, 0.78, 0.5), worn * 0.6);
      // Tarnish everywhere but where cloth and fingers go: along the edges and over the middle of its height
      float rubbed = max(smoothstep(-0.26, -0.02, rim), 0.8 * smoothstep(0.34, 0.0, abs(q.y / high - 0.42 - 0.12 * smear)));
      float dull = uWear * smoothstep(0.30, 0.62, cloud(grain * 1.3 + 5.0) + 0.16 - 0.34 * rubbed), hair = uWear * scratches(q.xy, 0.8, 0.36, seed);
      c = mix(c, vec3(0.20, 0.135, 0.07), 0.78 * dull); c = mix(c, vec3(1.0, 0.86, 0.60), uWear * 0.55 * smoothstep(-0.09, 0.0, rim) + 0.35 * hair);
      return Stuff(c, clamp(0.2 + 0.2 * smear + 0.34 * dull + 0.22 * hair, 0.1, 0.8), 1.0, 0.0, 0.0);
    }
    if (abs(ln.z) < 0.6) return Stuff(PARCHMENT * mix(vec3(0.86), vec3(0.62, 0.55, 0.44) * mix(0.75, 1.15, blot), uWear), 0.8, 0.0, 0.0, 0.05);
    // Thumbs: two corners and one side of every card are touched more than the rest
    vec2 hand = vec2(q.x - (hash(vec3(seed, 1.0, 4.0)) - 0.5) * 2.2, q.y - high * (0.08 + 0.8 * hash(vec3(seed, 2.0, 4.0))));
    float thumb = uWear * smoothstep(1.25, 0.2, length(hand * vec2(1.0, 0.72)) + 0.7 * (blot - 0.5));
    float hair = uWear * scratches(q.xy, 0.75, 0.34, seed);
    if (ln.z > 0.0) {
      float ink = mix(print(int(a.y + 0.5), q.xy, rim, high, false), print(int(a.z + 0.5), q.xy, rim, high, false), a.w);
      vec3 c = PARCHMENT * mix(0.9, 1.07, fibre) * mix(0.9, 1.05, blot); c *= mix(vec3(1), vec3(0.88, 0.8, 0.68), smoothstep(-0.55, 0.0, rim) * (0.35 + 0.5 * blot));
      // Browned from its edges inwards, spots of damp, a fold that was once pressed, ink that is thin where it was touched
      float spot = smoothstep(0.62, 0.74, cloud(vec3(q.xy * 1.9, seed))), brown = smoothstep(-0.95 - 0.5 * blot, 0.0, rim);
      float at = (hash(vec3(seed, 6.0, 1.0)) - 0.5) * 0.5 + 0.5, fold = 1.0 - smoothstep(0.015, 0.06, abs(q.y - high * at - 0.13 * q.x + 0.05 * (fibre - 0.5)));
      c *= mix(vec3(1), vec3(0.62, 0.49, 0.33), uWear * clamp(0.62 * brown * (0.5 + blot) + 0.34 * spot, 0.0, 1.0)); c *= 1.0 - thumb * vec3(0.17, 0.21, 0.26);
      c *= 1.0 - uWear * 0.30 * fold; c = mix(c, PARCHMENT * 1.05, 0.4 * hair); ink *= 1.0 - uWear * 0.5 * smoothstep(0.42, 0.66, cloud(grain * 3.0 + 9.0));
      n = turn(turned, bump(ln, grain, 5.0, (0.03 + 0.03 * uWear) * smoothstep(0.05, 0.4, cosine)));
      return Stuff(mix(c, INK, ink * mix(0.75, 0.95, fibre)), 0.62 - 0.14 * thumb, 0.0, 0.25, P(h.card, 0).w < 0.06 ? 0.3 : 0.0);
    }
    float gilt = mix(print(int(b.x + 0.5), q.xy, rim, high, true), print(int(b.y + 0.5), q.xy, rim, high, true), b.z) * smoothstep(0.16, 0.34, cloud(grain * 4.0 + 3.0));
    vec3 c = GREEN * mix(0.75, 1.35, blot) * mix(0.88, 1.12, fibre); c = mix(c, vec3(0.16, 0.17, 0.11), worn * 0.5);
    // The colour is gone along the edges, first at the corners, down to the board below it
    float corner = smoothstep(high * 0.5 - 0.9, high * 0.5, abs(q.y - high * 0.5)), bare = uWear * smoothstep(-0.10 - 0.16 * corner, -0.01, rim + 0.17 * (cloud(grain * 3.1 + 2.0) - 0.42));
    gilt *= 1.0 - uWear * smoothstep(0.40, 0.60, cloud(grain * 1.7 + 6.0) + 0.12 * thumb); gilt *= 1.0 - bare;
    if (gilt > rnd()) return Stuff(GOLD * mix(0.92, 0.7, uWear * blot), 0.3 + 0.12 * uWear, 1.0, 0.0, 0.0);
    c = mix(c, vec3(0.40, 0.335, 0.235) * mix(0.7, 1.1, fibre), 0.88 * bare); c = mix(c, vec3(0.13, 0.15, 0.115), 0.6 * hair); c *= 1.0 - 0.35 * thumb;
    float film = uWear * smoothstep(0.42, 0.70, cloud(grain * 0.9 + 11.0));
    n = turn(turned, bump(ln, grain, 7.0, (0.03 + 0.025 * uWear) * smoothstep(0.05, 0.4, cosine)));
    return Stuff(mix(c, vec3(0.10, 0.105, 0.085), 0.18 * film), clamp(0.3 + 0.15 * blot + 0.22 * film + 0.35 * bare + 0.2 * hair - 0.14 * thumb, 0.12, 0.9), 0.0, 1.0 - 0.8 * bare, 0.0);
  }
  if (h.what == TRAY) {
    vec2 e = vec2(0.004, 0); n = normalize(vec3(tray(p + e.xyy) - tray(p - e.xyy), tray(p + e.yxy) - tray(p - e.yxy), tray(p + e.yyx) - tray(p - e.yyx)));
    float r = length(p.xz), rub = cloud(vec3(atan(p.z, p.x) * 3.0, r * 1.4, 0.0)), scratch = cloud(p * vec3(1.2, 1, 1.2) + 4.0);
    float round_ = atan(p.z, p.x);
    if (r > 9.36 && p.y > 0.3) {
      // Bright where it is carried, left and right; brown in between
      float held = smoothstep(0.45, 0.95, abs(p.x) / r), dull = uWear * (1.0 - 0.85 * held) * smoothstep(0.25, 0.6, rub + 0.1);
      return Stuff(mix(GOLD * mix(0.5, 1.0, rub), vec3(0.17, 0.11, 0.055), 0.8 * dull), 0.22 + 0.2 * rub + 0.25 * dull, 1.0, 0.0, 0.0);
    }
    float gilt = max(line(r, 7.95, 0.09), line(r, 7.7, 0.03)) * smoothstep(0.2, 0.4, rub); gilt *= 1.0 - uWear * smoothstep(0.36, 0.56, cloud(vec3(round_ * 5.0, r, 2.0)));
    if (gilt > rnd()) return Stuff(GOLD * 0.85, 0.32, 1.0, 0.0, 0.0);
    if (uWear > 0.0) {
      // What was set down and turned on it has left arcs, a glass two rings; dust lies where no cloth gets to, below the rim
      float lane = floor(r / 0.21), arc = hash(vec3(lane, 3.0, 1.0)), on = smoothstep(0.50, 0.72, noise(vec3(round_ * (2.0 + 3.0 * arc), lane * 3.7, 1.0)));
      float arcs = (1.0 - smoothstep(0.015, 0.05, abs(fract(r / 0.21) - 0.5) * 0.21)) * on * step(0.35, arc);
      float cuts = scratches(p.xz, 1.1, 0.5, 40.0), wet = max(wetRing(p.xz, vec2(-5.3, 4.2), 1.35, 3.0), 0.7 * wetRing(p.xz, vec2(-4.4, 5.0), 1.35, 8.0));
      float dust = smoothstep(6.9, 8.6, r) * smoothstep(0.30, 0.60, cloud(p * 1.6)) + 0.5 * smoothstep(0.5, 0.75, cloud(p * 0.7 + 20.0)), dull = smoothstep(0.35, 0.65, cloud(p * vec3(0.8, 1, 0.8) + 9.0));
      vec3 c = mix(vec3(0.009, 0.026, 0.020), vec3(0.10, 0.115, 0.095), uWear * clamp(0.38 * arcs + 0.55 * cuts, 0.0, 1.0)); c = mix(c, vec3(0.16, 0.155, 0.13), uWear * clamp(0.30 * dust + 0.34 * wet, 0.0, 0.8));
      float chip = uWear * smoothstep(9.1, 9.3, r) * smoothstep(0.62, 0.70, noise(vec3(round_ * 9.0, p.y * 3.0, 4.0))); c = mix(c, vec3(0.19, 0.10, 0.055), chip);
      return Stuff(c, clamp(0.1 + 0.16 * scratch + uWear * (0.13 * dull + 0.3 * arcs + 0.3 * cuts + 0.4 * dust + 0.25 * wet) + 0.4 * chip, 0.08, 0.9), 0.0, 1.0 - 0.6 * uWear * clamp(dust + chip, 0.0, 1.0), 0.0);
    }
    return Stuff(vec3(0.009, 0.026, 0.020), 0.1 + 0.16 * scratch, 0.0, 1.0, 0.0);
  }
  if (h.what == SHADE) {
    vec2 e = vec2(0.004, 0); n = normalize(vec3(shade(p + e.xyy) - shade(p - e.xyy), shade(p + e.yxy) - shade(p - e.yxy), shade(p + e.yyx) - shade(p - e.yyx)));
    vec3 q = p - LAMP;
    if (q.y > 1.75 || length(vec2(length(q.xz) - 2.75, q.y)) < 0.1) return Stuff(GOLD * 0.8, 0.3, 1.0, 0.0, 0.0);
    bool inside = dot(n, vec3(q.x, 0.0, q.z)) < 0.0 || n.y < -0.2;
    if (inside) return Stuff(vec3(0.8, 0.74, 0.6), 0.3, 0.0, 0.6, 0.0);
    float dust = uWear * smoothstep(0.35, 0.65, cloud(p * 2.0) + 0.25 * n.y), chip = uWear * smoothstep(0.35, 0.0, q.y) * smoothstep(0.55, 0.62, noise(vec3(atan(q.z, q.x) * 7.0, q.y * 4.0, 1.0)));
    return Stuff(mix(mix(vec3(0.014, 0.075, 0.05), vec3(0.15, 0.15, 0.125), 0.35 * dust), vec3(0.06, 0.045, 0.04), chip), 0.12 + 0.4 * dust + 0.5 * chip, 0.0, 1.0 - 0.6 * dust, 0.0);
  }
  if (h.what == TABLE) {
    n = vec3(0, 1, 0);
    float board = floor(p.z / 5.2 + 0.35), g = cloud(vec3(p.x * 0.35 + board * 9.0, p.z * 3.2, board)), pore = cloud(vec3(p.x * 1.1, p.z * 14.0, board * 3.0));
    vec3 oak = mix(vec3(0.062, 0.036, 0.020), vec3(0.13, 0.078, 0.042), g) * mix(0.75, 1.1, pore);
    float gap = smoothstep(0.012, 0.0, abs(fract(p.z / 5.2 + 0.35) - 0.5) - 0.488);
    n = bump(n, vec3(p.x * 0.4, 0, p.z * 4.0), 1.0, 0.012);
    vec3 linen = vec3(0.72, 0.66, 0.53) * mix(0.93, 1.05, cloud(p * vec3(6, 1, 6)));
    if (uDay > 0.5) return Stuff(linen, 0.9, 0.0, 0.0, 0.0);
    // Polished by sleeves at its front, dry further back, with scratches and the rings of cups
    float cuts = scratches(p.xz * vec2(0.7, 1.0), 1.3, 0.55, 70.0), wet = max(wetRing(p.xz, vec2(-11.8, 7.0), 1.5, 5.0), wetRing(p.xz, vec2(11.6, 5.4), 1.3, 6.0)), dry = smoothstep(0.35, 0.68, cloud(p * vec3(0.35, 1, 0.8) + 3.0));
    oak = mix(oak, vec3(0.20, 0.145, 0.095), uWear * (0.55 * cuts + 0.22 * dry)); oak *= 1.0 - uWear * 0.55 * wet;
    return Stuff(oak * (0.3 + 0.7 * gap), clamp(0.34 + 0.15 * pore + uWear * (0.22 * dry + 0.2 * cuts - 0.1), 0.1, 0.9), 0.0, 0.8, 0.0);
  }
  // Painted boards, upright, with a groove between them
  n = vec3(0, 0, 1);
  float wide = 2.7, x = p.x / wide + 0.31, b = floor(x), f = (fract(x) - 0.5) * wide, groove = wide * 0.5 - abs(f), tone = hash(vec3(b, 3.0, 8.0));
  float slope = smoothstep(0.17, 0.05, groove); n = normalize(vec3(sign(f) * slope * 0.75, 0, 1));
  float brush = cloud(vec3(p.x * 5.0 + b * 7.0, p.y * 0.35, b));
  n = bump(n, vec3(p.x * 3.0, p.y * 0.25, 0.0), 1.0, 0.02);
  vec3 paint = uDay > 0.5 ? vec3(0.50, 0.50, 0.385) : vec3(0.050, 0.105, 0.080);
  vec3 c = paint * mix(0.9, 1.08, tone) * mix(0.88, 1.1, brush) * mix(0.35, 1.0, smoothstep(0.0, 0.05, groove));
  if (uWear > 0.0) {
    // Paint chipped off along the grooves, down to the wood; streaks that ran down; a wall that is darker towards the table
    float chip = smoothstep(0.34, 0.12, groove) * smoothstep(0.53, 0.60, cloud(vec3(p.x * 2.4 + b * 5.0, p.y * 1.1, 6.0))) + smoothstep(0.76, 0.79, cloud(vec3(p.x * 1.5, p.y * 1.2, 15.0)));
    float streak = smoothstep(0.45, 0.8, noise(vec3(p.x * 3.4, p.y * 0.14, 9.0))), soot = smoothstep(6.0, -0.5, p.y + 2.4 * (cloud(vec3(p.xy * 0.6, 3.0)) - 0.5));
    vec3 wood = uDay > 0.5 ? vec3(0.34, 0.25, 0.16) : vec3(0.095, 0.070, 0.045);
    c *= 1.0 - uWear * (0.13 * streak + 0.36 * soot); c = mix(c, wood * mix(0.7, 1.15, brush), uWear * 0.85 * clamp(chip, 0.0, 1.0));
    return Stuff(c, 0.5 + 0.25 * uWear * clamp(chip + streak, 0.0, 1.0), 0.0, 0.35 * (1.0 - uWear * 0.7 * clamp(chip, 0.0, 1.0)), 0.0);
  }
  return Stuff(c, 0.5, 0.0, 0.35, 0.0);
}

/* Light */
vec3 bulbLight() { return vec3(1.0, 0.63, 0.30) * uLamp * (1.0 - uDay); }
vec3 coreLight() { return vec3(1.0, 0.56, 0.21) * mix(165.0, 26.0, uDay) * mix(1.0, 0.62, uReal); }
struct Pane { vec3 mid, u, v; vec3 light; };
Pane pane() {
  // By night a cold window far to the right, by day a tall bright one at the left.
  if (uDay > 0.5) return Pane(vec3(-22, 17, 19), vec3(5.5, 0, 6.5), vec3(0, 10, 0), vec3(0.80, 0.88, 0.95) * mix(2.1, 1.15, uReal));
  return Pane(vec3(25, 11, 3), vec3(2, 0, 7), vec3(0, 8, 0), vec3(0.32, 0.55, 0.72) * mix(1.3, 0.42, uReal));
}
vec3 around(vec3 rd) { return mix(1.0, 0.24, uReal) * (uDay > 0.5 ? mix(vec3(0.62, 0.60, 0.52), vec3(0.72, 0.74, 0.72), clamp(rd.y, 0.0, 1.0)) * 0.36 : vec3(0.0042, 0.0062, 0.0055)); }

mat3 frame(vec3 n) { float s = n.z >= 0.0 ? 1.0 : -1.0, a = -1.0 / (s + n.z), b = n.x * n.y * a; return mat3(vec3(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3(b, s + n.y * n.y * a, -n.y), n); }
vec3 soft(vec3 n) { vec2 u = rnd2(); float r = sqrt(u.x), a = 2.0 * PI * u.y; return frame(n) * vec3(r * cos(a), r * sin(a), sqrt(max(0.0, 1.0 - u.x))); }
float ggx(float nh, float a) { float d = nh * nh * (a * a - 1.0) + 1.0; return a * a / (PI * d * d); }
float mask(float c, float a) { return 2.0 * c / (c + sqrt(a * a + (1.0 - a * a) * c * c)); }
vec3 facet(vec3 v, float a) {
  vec2 u = rnd2(); vec3 h = normalize(vec3(a * v.x, a * v.y, v.z));
  float l = dot(h.xy, h.xy); vec3 t = l > 0.0 ? vec3(-h.y, h.x, 0) / sqrt(l) : vec3(1, 0, 0), b = cross(h, t);
  float r = sqrt(u.x), p = 2.0 * PI * u.y, x = r * cos(p), y = r * sin(p), s = 0.5 * (1.0 + h.z);
  y = (1.0 - s) * sqrt(1.0 - x * x) + s * y;
  vec3 n = x * t + y * b + sqrt(max(0.0, 1.0 - x * x - y * y)) * h;
  return normalize(vec3(a * n.x, a * n.y, max(1e-4, n.z)));
}

/// Light that comes straight from one of the three sources.
vec3 straight(int which, vec3 p, vec3 n, vec3 v, vec3 back, Stuff s, vec3 f0, float ps, float a) {
  vec3 wi, L; float pdf, far;
  if (which < 2) {
    vec4 b = which == 0 ? vec4(LAMP + vec3(0, 0.5, 0), BULB) : uCore; L = which == 0 ? bulbLight() : coreLight();
    if (L.r <= 0.0) return vec3(0);
    vec3 d = b.xyz - p; float l2 = dot(d, d); if (l2 < b.w * b.w * 1.02) return vec3(0);
    float m = sqrt(1.0 - b.w * b.w / l2); vec2 u = rnd2(); float c = 1.0 - u.x * (1.0 - m), q = sqrt(max(0.0, 1.0 - c * c));
    wi = frame(d / sqrt(l2)) * vec3(q * cos(2.0 * PI * u.y), q * sin(2.0 * PI * u.y), c);
    pdf = 1.0 / (2.0 * PI * (1.0 - m)); float t = ball(p, wi, b); far = t < FAR ? t : sqrt(l2) - b.w;
  } else {
    Pane w = pane(); vec2 u = rnd2() * 2.0 - 1.0; vec3 d = w.mid + w.u * u.x + w.v * u.y - p; far = length(d); wi = d / far;
    vec3 c = cross(w.u, w.v); float area = 4.0 * length(c), face = abs(dot(normalize(c), wi)); L = w.light; pdf = far * far / (area * max(face, 1e-4));
  }
  float c = dot(n, wi); bool through = c < 0.0;
  if (through && s.through <= 0.0) return vec3(0);
  vec3 f;
  if (through) f = s.through * s.color * vec3(1.0, 0.86, 0.66) / PI;
  else {
    vec3 h = normalize(v + wi); float nh = max(dot(n, h), 0.0), nv = max(dot(n, v), 1e-3), vh = max(dot(v, h), 0.0);
    vec3 F = f0 + (max(vec3(1.0 - s.rough), f0) - f0) * pow(1.0 - vh, 5.0) * (s.metal > 0.5 ? 1.0 : s.coat);
    float D = ggx(nh, a); vec3 spec = F * D * mask(c, a) * mask(nv, a) / (4.0 * c * nv);
    float pb = ps * D * mask(nv, a) / (4.0 * nv); spec *= pdf * pdf / (pdf * pdf + pb * pb);
    f = (1.0 - s.metal) * (1.0 - s.through) * (1.0 - F) * s.color / PI + spec;
  }
  vec3 give = f * abs(c) * L / pdf;
  if (max(give.r, max(give.g, give.b)) < 1e-5) return vec3(0);
  return open(through ? back : p, wi, far - 0.01) ? give : vec3(0);
}

const vec3 SUN = vec3(-0.640, 0.415, 0.647);
/// The sun, where it comes through the panes of the window: a slanted pattern on wall and table.
vec3 sunny(vec3 p, vec3 n, vec3 v, vec3 back, Stuff s, vec3 f0, float a) {
  if (uDay < 0.5) return vec3(0);
  vec3 u = normalize(cross(vec3(0, 1, 0), SUN)), w = cross(SUN, u); vec2 j = (rnd2() + rnd2() - 1.0) * 0.32;
  vec2 q = vec2(dot(p - vec3(1.5, 6.4, 0), u), dot(p - vec3(1.5, 6.4, 0), w)) + j;
  if (abs(q.x) > 8.6 || abs(q.y) > 8.2) return vec3(0);
  if (abs(abs(q.x) - 2.9) < 0.26 || abs(q.y - 3.4) < 0.24 || abs(q.y + 3.6) < 0.24) return vec3(0);
  float c = dot(n, SUN); vec3 L = vec3(1.0, 0.77, 0.48) * 5.4, f;
  if (c < 0.0) { if (s.through <= 0.0) return vec3(0); f = s.through * s.color * vec3(1.0, 0.86, 0.66) / PI; }
  else {
    vec3 h = normalize(v + SUN); float nh = max(dot(n, h), 0.0), nv = max(dot(n, v), 1e-3), b = max(a, 0.05);
    vec3 F = f0 + (max(vec3(1.0 - s.rough), f0) - f0) * pow(1.0 - max(dot(v, h), 0.0), 5.0) * (s.metal > 0.5 ? 1.0 : s.coat);
    f = (1.0 - s.metal) * (1.0 - s.through) * (1.0 - F) * s.color / PI + min(F * ggx(nh, b) * mask(c, b) * mask(nv, b) / (4.0 * c * nv), vec3(4.0));
  }
  vec3 give = f * abs(c) * L; if (max(give.r, max(give.g, give.b)) < 1e-5) return vec3(0);
  return open(c < 0.0 ? back : p, SUN, 200.0) ? give : vec3(0);
}

void main() {
  uvec2 at = uvec2(gl_FragCoord.xy); state = at.x * 1973u + at.y * 9277u * 57u + uSeed * 26699u * 131u; rnd(); rnd();
  vec2 j = rnd2() + rnd2() - 1.0, px = gl_FragCoord.xy + j * 0.62; // a soft tent, so that edges are clean
  vec2 whole = uCrop.zw, uv = (px + uCrop.xy - whole * 0.5) / (whole.y * 0.5);
  vec3 w = normalize(uAim - uEye), u = normalize(cross(w, vec3(0, 1, 0))), up = cross(u, w);
  float far = length(uAim - uEye); vec3 look = uAim + (u * uv.x + up * uv.y) * uHalf;
  float la = 2.0 * PI * rnd(), lr = sqrt(rnd()) * 0.3; vec3 ro = uEye + (u * cos(la) + up * sin(la)) * lr, rd = normalize(look - ro);

  vec3 light = vec3(0), share = vec3(1), color = vec3(1), shape = vec3(0); float deep = 0.0, pbLast = 0.0; bool shiny = true;
  for (int k = 0; k < 5; k++) {
    Hit h = meet(ro, rd, true, k == 0);
    if (k == 0) deep = h.t;
    if (h.what == NONE || (h.what == BOARDS && h.t > 300.0)) {
      // Things of metal and lacquer see the window.
      Pane q = pane(); vec3 c = cross(q.u, q.v); vec3 nn = normalize(c); float t = dot(q.mid - ro, nn) / dot(rd, nn); vec3 add = around(rd);
      if (t > 0.0 && shiny && k > 0) { vec3 o = ro + rd * t - q.mid; if (abs(dot(o, q.u)) < dot(q.u, q.u) && abs(dot(o, q.v)) < dot(q.v, q.v)) {
        float pdf = t * t / (4.0 * length(c) * abs(dot(nn, rd))); add += q.light * pbLast * pbLast / (pbLast * pbLast + pdf * pdf); } }
      light += share * add; if (k == 0) color = vec3(0.5); break;
    }
    if (h.what == CORE || h.what == BULBL) {
      vec4 b = h.what == CORE ? uCore : vec4(LAMP + vec3(0, 0.5, 0), BULB); vec3 L = h.what == CORE ? coreLight() : bulbLight();
      if (k == 0) { vec3 n = normalize(ro + rd * h.t - b.xyz); float c = max(0.0, -dot(n, rd)); shape = n; light += (L * mix(0.10, 0.42, c * c)) + (h.what == BULBL ? vec3(0.5, 0.49, 0.44) * uDay : vec3(0)); }
      else if (shiny && k < 3) { vec3 d = b.xyz - ro; float m = sqrt(max(0.0, 1.0 - b.w * b.w / dot(d, d))), pdf = 1.0 / (2.0 * PI * (1.0 - m)); light += min(share * L * pbLast * pbLast / (pbLast * pbLast + pdf * pdf), vec3(k == 1 ? 14.0 : 3.0)); }
      break;
    }
    vec3 p = ro + rd * h.t, n; vec3 v = -rd; Stuff s = stuff(h, p, n, 1.0);
    if (dot(n, v) < 0.02) n = normalize(n + v * (0.03 - dot(n, v)));
    if (k == 0) { color = max(s.color, 0.02); shape = n; }
    vec3 face = n; float thick = h.what == CARD ? 2.0 * P(h.card, 0).w + 0.02 : 0.0;
    vec3 out_ = p + face * 0.006, back = p - face * thick;
    vec3 f0 = s.metal > 0.5 ? s.color : vec3(0.045) * s.coat; float a = max(0.02, s.rough * s.rough);
    float fr = pow(1.0 - max(dot(n, v), 0.0), 5.0), ps = s.metal > 0.5 ? 1.0 : s.coat > 0.0 ? clamp(0.18 + 0.6 * fr, 0.18, 0.7) : 0.0;
    vec3 got = vec3(0);
    for (int i = 0; i < 3; i++) got += straight(i, out_, n, v, back, s, f0, ps, a);
    got += sunny(out_, n, v, back, s, f0, a);
    if (k > 0) got = min(got, vec3(4.0));
    light += share * got;
    if (k == 4) break;
    if (rnd() < ps) {
      mat3 m = frame(n); vec3 vl = v * m; vec3 hl = facet(vl, a), wl = reflect(-vl, hl); if (wl.z <= 0.0) break;
      vec3 F = f0 + (max(vec3(1.0 - s.rough), f0) - f0) * pow(1.0 - max(dot(vl, hl), 0.0), 5.0) * (s.metal > 0.5 ? 1.0 : s.coat);
      share *= F * mask(wl.z, a) / ps; pbLast = ps * ggx(hl.z, a) * mask(vl.z, a) / (4.0 * vl.z); shiny = true; ro = out_; rd = m * wl;
    } else {
      share *= s.color * (1.0 - s.metal) / (1.0 - ps); shiny = false;
      if (s.through > 0.0 && rnd() < s.through) { share *= vec3(1.0, 0.86, 0.66); ro = back; rd = soft(-n); }
      else { ro = out_; rd = soft(n); }
    }
    float most = max(share.r, max(share.g, share.b)); if (k > 1) { if (rnd() > most) break; share /= max(most, 1e-3); }
  }
  if (any(isnan(light)) || any(isinf(light))) light = vec3(0);
  light = min(light, vec3(60.0));
  float l = dot(light / max(color, vec3(0.05)), vec3(0.3, 0.6, 0.1));
  oLight = vec4(light, l * l); oColor = vec4(color, 1.0); oShape = vec4(shape, min(deep, 200.0));
}`;

export const FULL = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }`;

/// Takes out what is left of the noise: a blur that stops at edges of shape,
/// colour and light. Works on the light alone, so that prints stay sharp.
export const CLEAN = `#version 300 es
precision highp float;
uniform highp sampler2D uLight, uColor, uShape;
uniform float uCount, uStep, uFirst, uForce;
out vec4 o;
float lum(vec3 c) { return dot(c, vec3(0.3, 0.6, 0.1)); }
vec4 get(ivec2 p) {
  vec4 c = texelFetch(uLight, p, 0);
  if (uFirst < 0.5) return c;
  c /= uCount; vec3 a = max(texelFetch(uColor, p, 0).rgb / uCount, 0.05); c.rgb /= a;
  float l = lum(c.rgb); return vec4(c.rgb, max(0.0, c.a - l * l) / uCount);
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), size = textureSize(uLight, 0); vec4 mid = get(p);
  vec4 shape = texelFetch(uShape, p, 0) / uCount; vec3 color = texelFetch(uColor, p, 0).rgb / uCount;
  float own = 0.0, w9 = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { float g = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0); own += g * get(clamp(p + ivec2(x, y), ivec2(0), size - 1)).a; w9 += g; }
  if (uFirst > 0.5) {
    float top = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) if (x != 0 || y != 0) top = max(top, lum(get(clamp(p + ivec2(x, y), ivec2(0), size - 1)).rgb));
    float me = lum(mid.rgb); if (me > top * 1.12) mid.rgb *= top * 1.12 / me;
  }
  float noise = sqrt(own / w9) * uForce + 1e-4, l = lum(mid.rgb); vec3 sum = mid.rgb; float all = 1.0, var = mid.a;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    if (x == 0 && y == 0) continue;
    ivec2 q = p + ivec2(x, y) * int(uStep); if (any(lessThan(q, ivec2(0))) || any(greaterThanEqual(q, size))) continue;
    vec4 c = get(q), s = texelFetch(uShape, q, 0) / uCount; vec3 k = texelFetch(uColor, q, 0).rgb / uCount;
    float w = (x == 0 ? 0.375 : abs(x) == 1 ? 0.25 : 0.0625) * (y == 0 ? 0.375 : abs(y) == 1 ? 0.25 : 0.0625) / 0.140625;
    w *= pow(max(0.0, dot(normalize(shape.xyz + 1e-5), normalize(s.xyz + 1e-5))), 48.0);
    w *= exp(-abs(shape.w - s.w) / (0.08 + 0.05 * uStep * 0.09)) * exp(-dot(abs(k - color), vec3(5.0))) * exp(-abs(lum(c.rgb) - l) / noise);
    sum += c.rgb * w; all += w; var += c.a * w * w;
  }
  o = vec4(sum / all, var / (all * all));
}`;

/// From light to a picture, as film does it: soft shoulder, no burnt colours.
export const DEVELOP = `#version 300 es
precision highp float;
uniform highp sampler2D uLight, uColor;
uniform float uCount, uExpose, uDay, uRaw, uReal;
out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 curve(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); vec3 c = texelFetch(uLight, p, 0).rgb;
  if (uRaw > 0.5) c /= uCount; else c *= max(texelFetch(uColor, p, 0).rgb / uCount, 0.05);
  c *= uExpose;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, vec3(l), smoothstep(1.5, 12.0, l) * 0.3);
  c = curve(c * 0.72);
  c = pow(c, vec3(1.0 / 2.2));
  // Shadows stay shadows: nothing is lifted so that one can see into them
  c = mix(c, c * smoothstep(-0.16, 0.42, c), uReal * 0.62);
  c += (hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 91.7) - 1.0) / 255.0;
  o = vec4(c, 1);
}`;
