import type { GL } from "./gl";
import { mesh, program } from "./gl";
import { LENS, NOISE, CINEMA } from "./lens";

/** What a surface is: the metal of the stand, or the plate of light on it */
const STAND = 0, TOP = 1;

/** A body turned on an axis. Floats: place 3, normal 3, on the surface 2, what it is 1 */
function turned(profile: ReadonlyArray<readonly [r: number, y: number]>, n: number, kind: number, offset: number): number[] {
  const out: number[] = [];
  for (let k = 1; k < profile.length; k++) {
    const [r0, y0] = profile[k - 1], [r1, y1] = profile[k];
    const l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = (r0 - r1) / l;
    for (let i = 0; i < n; i++) {
      const at = (j: number, r: number, y: number) => {
        const a = ((j + offset) / n) * Math.PI * 2, m = ((i + 0.5 + offset) / n) * Math.PI * 2;
        return [Math.sin(a) * r, y, Math.cos(a) * r, Math.sin(m) * nr, ny, Math.cos(m) * nr, r, y, kind];
      };
      const [a, b, c, d] = [at(i, r0, y0), at(i + 1, r0, y0), at(i + 1, r1, y1), at(i, r1, y1)];
      out.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  return out;
}

const STAND_SHAPE: ReadonlyArray<readonly [number, number]> = [[0.54, -0.9], [0.54, -0.23], [0.72, -0.16], [0.76, -0.11], [0.76, -0.04], [0.735, -0.012]];

const VERTEX = `
in vec3 aAt; in vec3 aNormal; in vec2 aOn; in float aKind;
uniform vec3 uPlace; uniform vec2 uTip;
out vec3 vAt; out vec3 vNormal; out vec2 vOn; flat out float vKind;
${LENS}
void main() {
  vAt = vec3(aAt.x, aAt.y * uTip.x - aAt.z * uTip.y, aAt.z * uTip.x + aAt.y * uTip.y) + uPlace;
  vNormal = vec3(aNormal.x, aNormal.y * uTip.x - aNormal.z * uTip.y, aNormal.z * uTip.x + aNormal.y * uTip.y); vOn = aOn; vKind = aKind;
  gl_Position = lens(vAt);
}`;

const FRAGMENT = `
in vec3 vAt; in vec3 vNormal; in vec2 vOn; flat in float vKind;
uniform float uDay, uPower; uniform vec4 uEye; uniform vec3 uPlace;
out vec4 colour;
${NOISE}${CINEMA}
void main() {
  vec3 n = normalize(vNormal), to = normalize(vec3(uEye.xy, uEye.z) - vAt);
  float edge = pow(1.0 - abs(dot(n, to)), 3.0);
  vec3 cyan = mix(vec3(0.26, 0.90, 0.95), vec3(0.72, 0.90, 0.92), uDay);
  vec3 c;
  if (vKind < 0.5) {
    // Projector: dark metal, by day a pale one
    float up = clamp(n.y, 0.0, 1.0);
    vec3 night = vec3(0.040, 0.055, 0.062) + vec3(0.085, 0.112, 0.118) * max(n.x * 0.75 + n.z * 0.32, 0.0) + vec3(0.05, 0.11, 0.12) * up;
    vec3 day = vec3(0.50, 0.545, 0.56) + vec3(0.30) * max(n.x * 0.62 + n.z * 0.30 + n.y * 0.5, 0.0);
    // In real light: the key from the left, the street behind it on its far edge, and nothing in between
    float key = max(dot(n, KEY), 0.0), rim = pow(1.0 - max(dot(n, to), 0.0), 2.5) * max(dot(n, BACK) + 0.35, 0.0), low = smoothstep(-0.62, -0.05, vOn.y);
    night = mix(night, (vec3(0.010, 0.016, 0.020) + vec3(0.24, 0.285, 0.30) * key * key) * low + vec3(0.62, 0.36, 0.15) * rim * low, uReal);
    day = mix(day, vec3(0.22, 0.27, 0.32) * (0.55 + 0.45 * low) + vec3(0.84, 0.74, 0.58) * key + vec3(0.18, 0.13, 0.08) * rim, uReal);
    if (uReal > 0.0) {
      // Turned metal: fine rings round it, so the lamp becomes a narrow upright band instead of a spot
      float a = atan(vAt.x - uPlace.x, vAt.z), ring = cloud(vec2(a * 5.0, vOn.y * 310.0)) - 0.5, fine = cloud(vec2(a * 11.0, vOn.y * 720.0)) - 0.5;
      vec3 way = normalize(cross(n, vec3(0.0, 1.0, 0.0001))), h = normalize(KEY + to); float t = dot(way, h) + ring * 0.05;
      float band = pow(max(1.0 - t * t, 0.0), 46.0) * smoothstep(0.0, 0.4, dot(n, KEY)), seen = 0.30 + 0.70 * pow(1.0 - max(dot(n, to), 0.0), 3.0);
      vec3 mirror = around(normalize(reflect(-to, n) + vec3(0.0, ring * 0.22, 0.0)), uDay);
      // The line of light and the rings of the plate lie on the metal beside them
      vec3 lent = vec3(0.90, 0.68, 0.10) * exp(-abs(vOn.y + 0.196) * 26.0) * 0.20 * step(0.45, vOn.x) * step(vOn.x, 0.74) + vec3(0.20, 0.80, 0.86) * exp(vOn.y * 20.0) * 0.16 * uPower;
      night += uReal * low * ((vec3(0.50, 0.58, 0.60) * band + mirror * 0.24 * seen) * (1.0 + 0.9 * ring + 0.6 * fine) + lent);
      day += uReal * ((vec3(0.34, 0.31, 0.26) * band + (mirror - 0.6) * 0.28 * seen) * (1.0 + 0.5 * ring) + 0.10 * ring + 0.06 * fine + lent * 0.25);
    }
    c = mix(night, day, uDay);
    // A line of light runs round it, below the edge
    float line = 1.0 - smoothstep(0.004, 0.011, abs(vOn.y + 0.196));
    c = mix(c, mix(vec3(0.95, 0.80, 0.16), vec3(0.98, 0.80, 0.10), uDay) * (0.75 + 0.25 * uPower), line * step(0.5, vOn.x) * step(vOn.x, 0.70));
    c += edge * mix(vec3(0.05, 0.09, 0.10), vec3(0.06), uDay);
  } else {
    // The plate the thing stands on: rings of light under dark glass
    float r = vOn.x, w = max(fwidth(r), 1e-4);
    float rings = 0.0;
    rings += 1.0 - smoothstep(0.004, 0.004 + w * 1.4, abs(r - 0.655));
    rings += 0.5 * (1.0 - smoothstep(0.002, 0.002 + w * 1.4, abs(r - 0.52)));
    rings += 0.35 * (1.0 - smoothstep(0.002, 0.002 + w * 1.4, abs(r - 0.34)));
    float pool = exp(-r * r * 5.0);
    vec3 night = vec3(0.016, 0.040, 0.046) + cyan * (0.17 * pool + 0.55 * rings) * uPower + edge * vec3(0.05, 0.10, 0.11);
    vec3 day = vec3(0.735, 0.785, 0.79) - pool * vec3(0.17, 0.13, 0.12) - rings * vec3(0.40, 0.26, 0.24) * uPower;
    if (uReal > 0.0) {
      // The thing throws its shadow away from the key, and the key stands in the glass as a long soft light
      vec2 on = vAt.xz - vec2(uPlace.x, 0.0), fall = on - vec2(0.15, -0.10); fall = vec2(fall.x * 0.88 - fall.y * 0.47, fall.x * 0.47 + fall.y * 0.88);
      float shadow = 1.0 - smoothstep(0.20, 0.46, length(fall * vec2(0.72, 1.15))), wet = exp(-pow((on.x + 0.34) * 5.5 + on.y * 1.6, 2.0)) * smoothstep(0.72, 0.30, r);
      night = night * mix(vec3(0.60, 0.72, 0.78), vec3(1.0), uPower - 1.0) * (1.0 - 0.72 * shadow * (1.0 - rings)) + vec3(0.10, 0.145, 0.155) * wet;
      night = mix(vec3(0.016, 0.040, 0.046) + cyan * (0.17 * pool + 0.55 * rings) * uPower, night, uReal);
      vec3 mirror = around(reflect(-to, n), uDay); float turned = 0.06 + 0.94 * pow(1.0 - max(dot(n, to), 0.0), 4.0);
      night += uReal * mirror * turned * 0.55; day += uReal * (mirror - 0.65) * turned * 0.5;
      day = mix(day, day * (1.0 - 0.52 * shadow) * vec3(0.86, 0.90, 0.93) + vec3(0.20, 0.17, 0.12) * wet, uReal);
    }
    c = mix(night, day, uDay);
  }
  c = film(c, uDay);
  colour = vec4(c + grain(gl_FragCoord.xy), 1.0);
}`;

/** The projector on which the thing stands. */
export function makeProjector(gl: GL) {
  const paint = program(gl, VERTEX, FRAGMENT, ["aAt", "aNormal", "aOn", "aKind"]);
  const body = [...turned(STAND_SHAPE, 8, STAND, 0.5), ...turned([[0.735, -0.012], [0.70, 0], [0.69, 0]], 8, STAND, 0.5), ...turned([[0.70, 0], [0, 0]], 8, TOP, 0.5)];
  const stand = mesh(gl, new Float32Array(body), [3, 3, 2, 1]);
  return {
    programs: [paint] as const,
    draw({ day, power, x, tip, light }: { day: number; power: number; x: number; tip: number; light: number }) {
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      paint.use();
      paint.set("uDay", day);
      paint.set("uPower", power);
      paint.set("uReal", light);
      paint.set("uPlace", x, 0, 0);
      paint.set("uTip", Math.cos(tip), Math.sin(tip));
      gl.bindVertexArray(stand.vao);
      gl.drawArrays(gl.TRIANGLES, 0, body.length / 9);
    },
  };
}
