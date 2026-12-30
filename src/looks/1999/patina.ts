/**
 * What years of use do to desk and paper, made on the graphics card while one moves the slider. Nothing here is a
 * picture that gets stronger. Every mark has a moment at which it comes, and grows from there: the varnish goes first
 * where sleeves lie, a stain of damp spreads, a scratch gets longer and deeper, a sheet is folded once more.
 *
 * All of it is one relief with a roughness. Its slopes meet the lamp (normals), its hollows get less light (occlusion),
 * and polished places shine where rough ones don't. So a scratch is seen where the lamp grazes it, and nowhere else.
 */
import type { ThemeMode } from "../../types/models";

export type Sheet = "desk" | "paper" | "tooth";

const VERTEX = `#version 300 es
in vec2 aAt; void main() { gl_Position = vec4(aAt, 0.0, 1.0); }`;

/** What all sheets share. Chance comes from a small picture of dice: that is quicker to build than to calculate */
const TOOLS = `#version 300 es
precision highp float; precision highp int;
uniform vec2 uSize; uniform float uScale, uWear, uLight, uDay, uTall; uniform sampler2D uUnder, uDice, uGround;
// Always 1. A compiler that knows how often a loop runs writes it out that often, and Windows took twenty seconds for it
uniform int uOne;
out vec4 colour;

// Two numbers from 0 to 1, and with them a direction
vec4 roll(ivec2 c, int salt) { return texelFetch(uDice, (c + ivec2(salt * 37 + (c.y >> 8) * 101, salt * 91 + (c.x >> 8) * 57)) & 255, 0); }
vec2 dice(ivec2 c, int salt) { return roll(c, salt).xy; }
float falls(ivec2 c, int salt, vec2 d) { return dot(roll(c, salt).zw * 2.0 - 1.0, d); }
// n: 0 where nothing repeats. Never divide by it, not even in the branch that is not taken: Windows builds both
ivec2 wrap(ivec2 c, ivec2 n) { ivec2 m = max(n, ivec2(1)); return n.x == 0 ? c : ((c % m) + m) % m; }

// Noise that never has to repeat: one look at the dice, between four of them. Turned from one octave to the next, so that no grid shows
float loose(vec2 p, int salt) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return textureLod(uDice, (i + f + 0.5 + vec2(salt * 37, salt * 91)) / 256.0, 0.0).x * 1.7 - 0.85;
}
float piled(vec2 p, int octaves, int salt) {
  float sum = 0.0, part = 0.5;
  for (int k = 0; k < octaves * uOne; k++) { sum += part * loose(p, salt + k); p = mat2(1.62, 1.18, -1.18, 1.62) * p; part *= 0.52; }
  return sum;
}
// A height in sixteen bits, for a picture that has eight
vec2 packed(float h) { float x = clamp(h * 0.25 + 0.5, 0.0, 1.0) * 255.0; return vec2(floor(x) / 255.0, fract(x)); }
float height(vec2 c) { return ((c.x * 255.0 + c.y * 254.0 / 255.0) / 255.0 - 0.5) * 4.0; }

// Noise for tiles, with slopes instead of values. n: how many cells until it repeats
float noise(vec2 p, ivec2 n, int salt) {
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 a = wrap(i, n), b = wrap(i + 1, n);
  return 1.42 * mix(mix(falls(a, salt, f), falls(ivec2(b.x, a.y), salt, f - vec2(1, 0)), u.x), mix(falls(ivec2(a.x, b.y), salt, f - vec2(0, 1)), falls(b, salt, f - 1.0), u.x), u.y);
}
float heap(vec2 p, ivec2 n, int octaves, int salt) {
  float sum = 0.0, part = 0.5;
  for (int k = 0; k < octaves * uOne; k++) { sum += part * noise(p, n, salt + k); p *= 2.0; n *= 2; part *= 0.52; }
  return sum;
}

// One layer of scratches. Gives the slope (xy), how deep one is here (z) and how much its ridge is lit from above (w).
// A thing that is pushed leaves two or three lines side by side, a little bent, and jumps now and then.
vec4 scratches(vec2 p, float cell, float wide, float lean, float loose, float busy, ivec2 n, int salt) {
  vec4 all = vec4(0.0); ivec2 at = ivec2(floor(p / cell));
  for (int y = -uOne; y <= uOne; y++) for (int x = -uOne; x <= uOne; x++) {
    ivec2 id = at + ivec2(x, y); vec2 r = dice(wrap(id, n), salt), s = dice(wrap(id, n), salt + 1), t = dice(wrap(id, n), salt + 2);
    float born = r.x * mix(1.9, 0.86, busy), age = clamp((uWear - born) / 0.34, 0.0, 1.0);
    if (age <= 0.0) continue;
    float a = lean + (s.x - 0.5) * loose, longness = cell * (0.22 + 0.62 * s.y * s.y) * (0.35 + 0.65 * age);
    vec2 way = vec2(cos(a), sin(a)), d = p - (vec2(id) + 0.2 + 0.6 * vec2(r.y, t.x)) * cell;
    float along = dot(d, way), across = dot(d, vec2(-way.y, way.x)) - (t.y - 0.5) * along * along / cell * 0.7;
    float ends = 1.0 - smoothstep(0.55, 1.0, abs(along) / longness);
    if (ends <= 0.0) continue;
    // Its neighbours run beside it
    float lines = floor(1.0 + 2.6 * t.x), gap = wide * (3.0 + 5.0 * s.x); across -= gap * clamp(floor(across / gap + 0.5), -lines + 1.0, 0.0);
    float skips = smoothstep(-0.5, 0.1, sin(along / (wide * 9.0) + s.x * 40.0) * sin(along / (wide * 23.0) + r.y * 40.0) + 0.35);
    float w = max(wide * (0.55 + 0.6 * age) * (0.6 + 0.4 * ends), 0.42 / uScale), q = across / w, deep = exp(-q * q) * ends * skips * age * (0.35 + 0.65 * r.y);
    all.xy += vec2(-way.y, way.x) * (2.0 * q) * deep; all.z += deep;
    // What is pushed out of the groove stands beside it
    all.w += exp(-pow(abs(q) - 1.7, 2.0) * 2.2) * ends * skips * age * 0.3;
  }
  return all;
}

// Light on a relief that leans by g, against the same light on a flat place
float shine(vec2 g, vec3 lamp, float gloss) {
  vec3 n = normalize(vec3(-g, 1.0)), h = normalize(lamp + vec3(0.0, 0.0, 1.0));
  return pow(max(dot(n, h), 0.0), gloss) - pow(max(h.z, 0.0), gloss);
}
float bend(vec2 g, vec3 lamp) { vec3 n = normalize(vec3(-g, 1.0)); return max(dot(n, lamp), 0.0) / lamp.z - 1.0; }

`;

const GROUND = `
// The grain of the wood, and how thin the varnish is: it splits along the grain, so its edge is broken
vec4 ground(vec2 px) {
  vec2 p = px / mix(1.0, 1.7, uTall), at = px / uSize, q = p * vec2(0.010, 0.38) + vec2(0.0, 2.2 * loose(p / vec2(260.0, 70.0), 9));
  float grain = 0.5 * loose(q, 11) + 0.27 * loose(q * 2.1, 12) + 0.15 * loose(q * 4.3, 13);
  // Where arms and papers go to and fro, and the front edge everybody leans on
  vec2 mid = (at - vec2(0.52, mix(0.70, 0.60, uTall))) / vec2(0.44, 0.26);
  float busy = clamp(exp(-dot(mid, mid)) * 0.85 + 0.55 * smoothstep(0.80, 1.0, at.y) + 0.25 * piled(p / 210.0, 3, 3), 0.0, 1.0);
  return vec4(packed(piled(p / 150.0, 6, 21) * 1.05 + 0.30 * piled(p / 15.0, 4, 31) + 0.16 * grain + 0.36 * busy), packed(grain));
}
`;

const DESK = `
vec2 lies(ivec2 c) { vec4 g = texelFetch(uGround, clamp(c, ivec2(0), textureSize(uGround, 0) - 1), 0); return vec2(height(g.xy), height(g.zw)); }
// The desk of the night porter: varnish over wood. "lit" is the light that lies on it already: window and lamp
vec4 desk(vec2 px) {
  vec2 at = px / uSize; float k = mix(1.0, 1.7, uTall); vec2 p = px / k;
  vec3 under = textureLod(uUnder, at, 0.0).rgb; float lit = smoothstep(0.02, mix(0.17, 0.95, uDay), dot(under, vec3(0.3, 0.59, 0.11)));
  vec3 lamp = normalize(vec3((vec2(0.2, 0.1) - at) * vec2(1.0, uSize.y / uSize.x), 0.40));
  // Where arms and papers go to and fro, and the front edge everybody leans on
  vec2 mid = (at - vec2(0.52, mix(0.70, 0.60, uTall))) / vec2(0.44, 0.26);
  float busy = clamp(exp(-dot(mid, mid)) * 0.85 + 0.55 * smoothstep(0.80, 1.0, at.y) + 0.25 * piled(p / 210.0, 3, 3), 0.0, 1.0);

  // Thin places go first, and round them it is polished before it is gone
  // Rows are counted from below here, and the desk from above
  ivec2 c = ivec2(gl_FragCoord.xy); vec2 l = lies(c - ivec2(1, 0)), r = lies(c + ivec2(1, 0)), o = lies(c + ivec2(0, 1)), u = lies(c - ivec2(0, 1)), here = lies(c);
  float grain = here.y, thin = here.x, left = mix(1.30, 0.50, pow(uWear, 0.8));
  vec2 falls = vec2(r.x - l.x, u.x - o.x) * 0.5; float soft = 0.010 + length(falls) * 0.7;
  float bare = smoothstep(left - soft, left + soft, thin), burnt = smoothstep(left - 0.20, left, thin) * (1.0 - bare), rim = 4.0 * bare * (1.0 - bare);
  vec2 g = -normalize(falls + 1e-6) * rim * 0.55 + bare * vec2(0.0, (u.y - o.y) * 0.18);

  vec4 s = scratches(p, 26.0, 0.34, -0.28, 2.6, busy, ivec2(0), 41) * 0.40;
  s += scratches(p + 9.0, 84.0, 0.46, -0.32, 1.1, busy, ivec2(0), 51) * 0.85;
  s += scratches(p + 31.0, 300.0, 0.62, 0.30, 2.2, busy, ivec2(0), 61) * 1.15;
  g += s.xy * 0.60;

  // Feet of cups: water gets under the varnish and leaves it pale, more at the outer edge
  float rings = 0.0;
  for (int i = 0; i < 4 * uOne; i++) {
    vec2 c = i == 0 ? vec2(0.83, mix(0.71, 0.60, uTall)) : i == 1 ? vec2(0.862, mix(0.755, 0.628, uTall)) : i == 2 ? vec2(mix(0.43, 0.17, uTall), mix(0.90, 0.86, uTall)) : vec2(0.70, mix(0.30, 0.33, uTall));
    float age = clamp((uWear - 0.10 - 0.21 * float(i)) / 0.30, 0.0, 1.0); if (age <= 0.0) continue;
    vec2 d = p - c * uSize / k; float a = atan(d.y, d.x), r = length(d) + 1.1 * loose(vec2(a * 2.2, float(i) * 9.0), 71) - (35.0 + 2.5 * float(i));
    float wet = smoothstep(-0.35, 0.35, loose(vec2(cos(a), sin(a)) * 1.7 + float(i) * 5.0, 73) + mix(-0.55, 0.30, age)) * (0.65 + 0.35 * loose(d / 3.1, 75));
    rings += wet * (exp(-r * r * 0.9) + 0.34 * exp(-pow(r + 2.6, 2.0) * 0.16)) * (0.35 + 0.65 * age);
  }

  // Dust stays where nobody wipes, and lies on the relief
  vec2 cell = floor(p / 1.3), in_ = fract(p / 1.3) - 0.5; vec2 speck = dice(ivec2(cell), 81); float quiet = clamp(1.0 - 1.25 * busy, 0.0, 1.0) * (0.5 + 0.9 * piled(p / 90.0, 3, 83));
  float dust = step(1.0 - 0.030 * uWear * quiet, speck.x) * speck.y * speck.y * exp(-dot(in_, in_) * 3.0) + 0.14 * uWear * max(quiet, 0.0) * (0.5 + 0.5 * loose(p / 2.3, 85));

  float rough = mix(mix(mix(26.0, 15.0, uWear), 60.0, burnt), 5.0, bare), polish = 0.10 * busy * uWear + 0.16 * burnt;
  float light = shine(g, lamp, rough), hollow = clamp(s.z * 0.55 + bare * 0.10 + 0.45 * rim * max(dot(normalize(falls + 1e-6), lamp.xy), 0.0), 0.0, 1.0);
  vec3 timber = mix(vec3(0.56, 0.38, 0.22), vec3(0.78, 0.66, 0.47), uDay);
  vec3 add = vec3(0.0); float dark = 0.0;
  if (uDay < 0.5) {
    add += timber * bare * (0.022 + 0.115 * lit) * (0.85 + 0.55 * grain);
    add += vec3(1.0, 0.90, 0.70) * (max(light, 0.0) * 0.60 + s.w * 0.075) * (0.10 + 0.90 * lit);
    add += vec3(1.0, 0.88, 0.68) * polish * lit * 0.13 + vec3(0.72, 0.78, 0.70) * (rings * 0.085 + dust * 0.15) * (0.12 + 0.88 * lit);
    dark = clamp(hollow * 0.62 + max(-light, 0.0) * 0.5 + bare * 0.16, 0.0, 0.85);
  } else {
    // By day the bare wood is warmer than the grey varnish, not lighter
    dark = clamp(hollow * 0.34 + max(-light, 0.0) * 0.30 + bare * 0.30 + rings * 0.10 + dust * 0.10, 0.0, 0.7);
    add += timber * bare * 0.24 * (0.9 + 0.35 * grain) + vec3(0.36, 0.29, 0.17) * (rings * 0.09 + dust * 0.06) + vec3(1.0, 0.98, 0.92) * (max(light, 0.0) * 0.5 + s.w * 0.10 + polish * 0.16) * (0.3 + 0.7 * lit);
  }
  return vec4(add, max(dark, max(add.r, max(add.g, add.b))));
}

`;

const PAPER = `
// Paper that has been in many hands. A tile: everything on it goes on at the other side
vec4 paper(vec2 px) {
  vec2 p = px / uSize; vec3 lamp = normalize(vec3(-0.62, -0.60, 0.50)); vec2 g = vec2(0.0); float hollow = 0.0, rubbed = 0.0, rag = loose(px / 7.0, 101);
  // It was crumpled and smoothed out again: flat pieces that lean a little, and creases between them
  for (int scale = 0; scale < 2 * uOne; scale++) {
    ivec2 n = scale == 0 ? ivec2(4, 6) : ivec2(9, 13); vec2 q = p * vec2(n) + 0.22 * vec2(noise(p * vec2(n), n, 91), noise(p * vec2(n), n, 92));
    ivec2 i = ivec2(floor(q)); float one = 9.0, two = 9.0; ivec2 a, b; vec2 toA, toB;
    for (int y = -uOne; y <= uOne; y++) for (int x = -uOne; x <= uOne; x++) {
      ivec2 c = i + ivec2(x, y); vec2 d = vec2(c) + 0.15 + 0.7 * dice(wrap(c, n), 95 + scale) - q; float l = dot(d, d);
      if (l < one) { two = one; b = a; toB = toA; one = l; a = c; toA = d; } else if (l < two) { two = l; b = c; toB = d; }
    }
    vec2 over = normalize(toB - toA + 1e-5); float edge = dot(0.5 * (toA + toB), over) * uSize.x / float(n.x);
    ivec2 A = wrap(a, n), B = wrap(b, n); vec2 tilt = dice(A, 97 + scale) - 0.5, other = dice(B, 97 + scale) - 0.5;
    float born = (scale == 0 ? 0.20 : 0.52) + 0.80 * dice(A + B, 99 + scale).x, age = clamp((uWear - born) / 0.35, 0.0, 1.0), most = scale == 0 ? 0.125 : 0.085;
    g += mix(tilt, 0.5 * (tilt + other), exp(-edge * 0.30)) * most * uWear * uWear;
    float broken = smoothstep(-0.25, 0.35, rag + age - 0.35), crease = exp(-edge * edge * (0.30 + 0.5 * broken)) * age * broken;
    g += over * crease * 0.17; rubbed += crease * 0.24; hollow += exp(-edge * edge * 0.06) * age * 0.13;
  }
  // Folded, to be carried in a pocket
  for (int i = 0; i < 3 * uOne; i++) {
    float age = clamp((uWear - (i == 0 ? 0.08 : i == 1 ? 0.36 : 0.60)) / 0.32, 0.0, 1.0); if (age <= 0.0) continue;
    bool down = i == 1; float along = down ? p.y : p.x, where = down ? 0.635 : i == 0 ? 0.33 : 0.715, wave = noise(vec2(along * 5.0, 0.5), ivec2(5, 1), 105 + i) * 1.2 + noise(vec2(along * 40.0, 0.5), ivec2(40, 1), 108 + i) * 0.5;
    float d = ((down ? p.x : p.y) - where) * (down ? uSize.x : uSize.y) + wave, frayed = smoothstep(-0.35, 0.45, loose(px / vec2(down ? 3.0 : 9.0, down ? 9.0 : 3.0), 111) + 1.3 * age - 0.75);
    vec2 over = down ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    // Two halves that no longer lie flat, a sharp ridge, and fibres that broke on it
    g += over * (sign(d) * exp(-abs(d) * 0.045) * 0.050 + exp(-d * d * 0.8) * 0.36 * sign(d + 0.4)) * age;
    rubbed += exp(-d * d * 0.42) * frayed * age * (0.42 + 0.36 * loose(px / 2.1, 113)); hollow += exp(-abs(d + 1.4) * 0.6) * age * 0.24;
  }
  vec4 s = scratches(px, 40.0, 0.42, 0.5, 5.0, 0.4, ivec2(13, 19), 121); g += s.xy * 0.10;

  // Damp: it came more than once, further every time, and left a brown line where it stopped
  float field = heap(p * vec2(2.0, 3.0), ivec2(2, 3), 5, 131) + 0.05 * heap(p * vec2(40.0, 58.0), ivec2(40, 58), 2, 137), damp = 0.0, tide = 0.0, steep = max(fwidth(field), 1e-5), blot = 0.55 + 0.45 * loose(px / 11.0, 139);
  for (int i = 0; i < 3 * uOne; i++) {
    float then = uWear - 0.24 * float(i); if (then <= 0.12) continue;
    float front = mix(0.62, 0.02, pow(then, 0.9)), d = (field - front) / steep;
    damp += 0.30 * smoothstep(-1.0, 5.0, d); tide += exp(-pow(max(d, 0.0) * 0.22, 0.8)) * smoothstep(-1.2, 0.4, d) * blot * (i == 0 ? 0.85 : 0.5);
  }
  // Foxing: iron in the paper rusts, in families, each spot from its middle outwards
  float fox = 0.0; ivec2 n = ivec2(26, 38); vec2 q = p * vec2(n); ivec2 at = ivec2(floor(q)); float family = heap(p * vec2(3.0, 4.0), ivec2(3, 4), 2, 145), fray = 0.9 * loose(px / 2.6, 147);
  for (int y = -uOne; y <= uOne; y++) for (int x = -uOne; x <= uOne; x++) {
    ivec2 c = wrap(at + ivec2(x, y), n); vec2 r = dice(c, 141), t = dice(c, 142);
    float born = 0.30 + r.x * 1.3 - 1.7 * max(family, 0.0), age = clamp((uWear - born) / 0.6, 0.0, 1.0); if (age <= 0.0) continue;
    float far = length((vec2(at + ivec2(x, y)) + r.yx * 0.8 + 0.1 - q) * 20.0) + fray, big = (0.7 + 4.2 * pow(t.x, 4.0)) * sqrt(age);
    fox += (1.0 - smoothstep(big * 0.35, big * 1.35 + 0.5, far)) * (0.35 + 0.65 * t.y) * age;
  }
  float aged = uWear * (0.10 + 0.10 * heap(p * vec2(3.0, 4.0), ivec2(3, 4), 3, 151));

  float turn = bend(g, lamp), ink = clamp(aged * 0.8 + damp * 0.080 + tide * 0.15, 0.0, 0.32), rust = clamp(fox * 0.40, 0.0, 0.5);
  // Dark card has no white inside: there a fold is only a dent (uLight below 1)
  float dark = clamp(max(-turn, 0.0) * 0.50 + hollow * 0.26 + s.z * 0.07, 0.0, 0.5), light = clamp(max(turn, 0.0) * 0.42 + rubbed * 0.46 + s.w * 0.10, 0.0, 0.8) * uLight;
  // One over the other: stains in the paper, then shade, then what is rubbed white
  vec4 c = vec4(vec3(0.46, 0.29, 0.12) * ink, ink); c = vec4(vec3(0.47, 0.26, 0.09) * rust, rust) + c * (1.0 - rust);
  c = vec4(vec3(0.17, 0.10, 0.03) * dark, dark) + c * (1.0 - dark); return vec4(vec3(1.0, 0.975, 0.915) * light, light) + c * (1.0 - light);
}

`;

const TOOTH = `
float pulp(vec2 px) { vec2 p = px / uSize; return 3.6 * heap(p * 5.0, ivec2(5), 3, 161) + 0.72 * heap(p * 118.0, ivec2(118), 2, 165) + 0.22 * noise(p * 330.0, ivec2(330), 169); }
// The tooth of the sheet: pressed fibres. The more the light is a lamp, the lower it stands, and the longer the shade of each
vec4 tooth(vec2 px) {
  float low = mix(0.95, 0.30, uLight);
  vec4 fibres = scratches(px, 45.0, 0.62, 0.0, 6.28, 1.0, ivec2(16), 171) + scratches(px, 30.0, 0.5, 0.0, 6.28, 1.0, ivec2(24), 175);
  const vec2 X = vec2(0.7, 0.0), Y = vec2(0.0, 0.7);
  vec2 g = vec2(pulp(px + X) - pulp(px - X), pulp(px + Y) - pulp(px - Y)) * 0.44 - fibres.xy * 0.070; float turn = bend(g, normalize(vec3(-0.70, -0.68, low)));
  float dark = clamp(-turn * 0.34, 0.0, 0.40) * uLight, light = clamp(turn * 0.36, 0.0, 0.44) * uLight;
  return vec4(vec3(0.16, 0.09, 0.02) * dark, dark) + vec4(vec3(1.0, 0.965, 0.885) * light, light);
}

`;

const END = (sheet: Step) => `
void main() {
  vec2 px = vec2(gl_FragCoord.x, uSize.y * uScale - gl_FragCoord.y) / uScale;
  vec4 c = ${sheet}(px);
  // Eight bits are few for dirt this faint: a little unrest keeps steps from showing
  float grain = (dice(ivec2(gl_FragCoord.xy), 7).x - 0.5) / 255.0;
  ${sheet === "ground" ? "colour = c;" : "colour = clamp(vec4(c.rgb + grain, c.a), 0.0, 1.0); colour.rgb = min(colour.rgb, colour.aaa);"}
}`;

/** The desk is made in two steps: first how it lies, then what the light does with it */
type Step = Sheet | "ground";
const CODE: Record<Step, string> = { ground: GROUND, desk: DESK, paper: PAPER, tooth: TOOTH };
export interface Asked { sheet: Sheet; size: readonly [number, number]; wear: number; light: number; theme: ThemeMode; /** The clean picture below it: marks are seen where light lies on that */ under?: string }

interface Tool { program: WebGLProgram; at: Map<string, WebGLUniformLocation | null>; used: boolean }
interface Bench { canvas: HTMLCanvasElement; gl: WebGL2RenderingContext; vertex: WebGLShader; tools: Map<Step, Promise<Tool>>; pictures: Map<string, WebGLTexture>; ground: { frame: WebGLFramebuffer; texture: WebGLTexture } }
let bench: Bench | null | undefined;
/** Drawn at half the size where a sheet takes too long: a slider is moved by hand, and what it does should follow */
let scale = 1;
let idle: ReturnType<typeof setTimeout> | undefined;

function open(): Bench | null {
  const canvas = document.createElement("canvas"), gl = canvas.getContext("webgl2", { antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return null;
  const vertex = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vertex, VERTEX);
  gl.compileShader(vertex);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  // The dice: the same ones every time, or a desk would be another desk tomorrow
  let state = 1999;
  const roll = () => (state = (state * 48271) % 2147483647) / 2147483647, dice = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < dice.length; i += 4) {
    const a = roll() * Math.PI * 2;
    dice.set([roll() * 256, roll() * 256, 127.5 + 127.5 * Math.cos(a), 127.5 + 127.5 * Math.sin(a)], i);
  }
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, dice);
  for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
  const ground = { frame: gl.createFramebuffer(), texture: gl.createTexture() };
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, ground.texture);
  for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.NEAREST);
  gl.activeTexture(gl.TEXTURE0);
  return { canvas, gl, vertex, ground, tools: new Map(), pictures: new Map() };
}

/** The program for one sheet. The page does not wait while it is built, where the browser can do it on the side. */
async function toolFor({ gl, vertex, tools }: Bench, sheet: Step): Promise<Tool> {
  const make = async (): Promise<Tool> => {
    const program = gl.createProgram(), shader = gl.createShader(gl.FRAGMENT_SHADER)!, aside = gl.getExtension("KHR_parallel_shader_compile");
    gl.shaderSource(shader, TOOLS + CODE[sheet] + END(sheet));
    gl.compileShader(shader);
    gl.attachShader(program, vertex);
    gl.attachShader(program, shader);
    gl.bindAttribLocation(program, 0, "aAt");
    gl.linkProgram(program);
    while (aside && !gl.isContextLost() && !gl.getProgramParameter(program, aside.COMPLETION_STATUS_KHR)) await new Promise((done) => setTimeout(done, 16));
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`1999: no patina: ${gl.getProgramInfoLog(program)} ${gl.getShaderInfoLog(shader)}`);
    return { program, at: new Map(), used: false };
  };
  return tools.get(sheet) ?? tools.set(sheet, make()).get(sheet)!;
}

async function below({ gl, pictures }: Bench, src: string): Promise<void> {
  if (pictures.has(src)) return;
  const image = Object.assign(new Image(), { src });
  await image.decode();
  if (pictures.has(src)) return;
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
  pictures.set(src, texture);
}

/** Draws one sheet and gives its address, or undefined where the device can't: then the pictures drawn beforehand are used. */
export async function patina({ sheet, size: [w, h], wear, light, theme, under }: Asked): Promise<string | undefined> {
  if (bench === undefined || bench?.gl.isContextLost()) bench = open();
  const it = bench;
  if (!it) return undefined;
  clearTimeout(idle);
  // The card is given back when nobody moves a slider any more
  idle = setTimeout(() => { it.gl.getExtension("WEBGL_lose_context")?.loseContext(); if (bench === it) bench = undefined; }, 20_000);
  if (under) await below(it, under);
  const { gl, canvas, ground } = it, first = sheet === "desk" ? await toolFor(it, "ground") : undefined, tool = await toolFor(it, sheet);
  if (gl.isContextLost()) return undefined;
  const wide = Math.round(w * scale), high = Math.round(h * scale), from = performance.now();
  if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
  gl.viewport(0, 0, wide, high);
  const run = ({ program, at }: Tool) => {
    const set = (name: string) => at.get(name) ?? at.set(name, gl.getUniformLocation(program, name)).get(name)!;
    gl.useProgram(program);
    gl.uniform1i(set("uDice"), 1);
    gl.uniform1i(set("uGround"), 2);
    gl.uniform1i(set("uOne"), 1);
    gl.uniform2f(set("uSize"), w, h);
    gl.uniform1f(set("uScale"), scale);
    gl.uniform1f(set("uWear"), wear);
    gl.uniform1f(set("uLight"), light);
    gl.uniform1f(set("uDay"), theme === "light" ? 1 : 0);
    gl.uniform1f(set("uTall"), h > w ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  gl.bindTexture(gl.TEXTURE_2D, null);
  if (first) {
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindTexture(gl.TEXTURE_2D, ground.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, wide, high, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, ground.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ground.texture, 0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    run(first);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, ground.texture);
    gl.activeTexture(gl.TEXTURE0);
  }
  gl.bindTexture(gl.TEXTURE_2D, under ? it.pictures.get(under)! : null);
  run(tool);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/webp", 0.9));
  // The first time says nothing: that is the program, not the sheet
  if (tool.used && (performance.now() - from) / (wide * high) > 0.0007) scale = 0.5;
  tool.used = true;
  return blob ? URL.createObjectURL(blob) : undefined;
}
