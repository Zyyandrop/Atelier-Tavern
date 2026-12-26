/**
 * The way every vertex takes to the picture. The eye stands before the middle of
 * the room and looks straight ahead; the wall with the window keeps its place on
 * the screen when the eye moves. What stands before it goes against the eye,
 * what lies behind it goes along.
 */
export const LENS = `
uniform vec4 uEye;   // x, y, how far from the thing, z of the wall
uniform vec4 uLens;  // scale x, scale y, shift x, shift y
vec4 lens(vec3 p) {
  float w = uEye.z - p.z;
  vec2 at = (p.xy - uEye.xy) * (uEye.z - uEye.w) + uEye.xy * w;
  const float n = 0.5, f = 160.0;
  return vec4(at * uLens.xy + uLens.zw * w, (w * (f + n) - 2.0 * f * n) / (f - n), w);
}
`;

export const NOISE = `
float hash(vec2 p) {
  p = fract(p * vec2(0.3183, 0.2711) + vec2(0.71, 0.113));
  p += dot(p, p.yx + 19.19);
  return fract(p.x * p.y * 43.17);
}
// Against stripes in dark ground
float grain(vec2 at) { return (fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; }
`;

/**
 * Light as in a film, as far as uReal says (0 to 1): one key light, colour in the dark, mist that has depth.
 * `film` is what the print does to it: shadows close softly and lean to teal, lights bend off and stay warm.
 */
export const CINEMA = `
uniform float uReal;
const vec3 KEY = vec3(-0.602, 0.582, 0.547);   // from above at the left, where the other surfaces have it too
const vec3 BACK = vec3(0.70, 0.30, -0.65);     // the street behind the thing, warm
float cloud(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// What stands round the thing, as glass and metal mirror it: a tall soft lamp at the left, the lit street behind
vec3 around(vec3 r, float day) {
  vec3 side = normalize(cross(KEY, vec3(0.0, 1.0, 0.0))), over = cross(side, KEY);
  float f = dot(r, KEY); vec2 q = abs(vec2(dot(r, side), dot(r, over)) / max(f, 0.05));
  float lamp = step(0.0, f) * smoothstep(0.40, 0.30, q.x) * smoothstep(0.86, 0.62, q.y);
  float street = smoothstep(0.25, -0.35, r.z) * exp(-pow((r.y - 0.04) / 0.26, 2.0));
  vec2 id = floor(vec2(atan(r.x, -r.z) * 13.0, r.y * 20.0)); float pane = step(0.60, hash(id)), kind = hash(id + 9.0);
  vec3 night = vec3(0.010, 0.019, 0.024) + vec3(0.92, 1.02, 1.05) * lamp + mix(vec3(0.80, 0.44, 0.17), vec3(0.16, 0.62, 0.68), step(0.66, kind)) * street * (0.22 + 0.78 * pane);
  vec3 sky = mix(vec3(0.52, 0.55, 0.55), vec3(0.74, 0.85, 0.89), smoothstep(-0.2, 0.8, r.y)) + vec3(0.42, 0.34, 0.20) * street + vec3(0.40, 0.38, 0.33) * lamp;
  return mix(night, sky, day);
}
vec3 film(vec3 c, float day) {
  vec3 x = clamp(c, 0.0, 1.6), s = x * x * (x * 1.9 + 0.62) / (x * (x * 1.7 + 0.55) + mix(0.075, 0.105, day));
  float l = dot(s, vec3(0.3, 0.59, 0.11));
  s *= mix(mix(vec3(0.78, 1.04, 1.12), vec3(0.96, 1.0, 1.04), day), vec3(1.05, 1.0, 0.92), smoothstep(0.03, 0.60, l));
  return mix(c, s, uReal);
}
`;

/** Distance of the eye and place of the wall, in the units of the room */
export const EYE = 3.4, WALL = -1.1, EYE_HEIGHT = 0.78;
