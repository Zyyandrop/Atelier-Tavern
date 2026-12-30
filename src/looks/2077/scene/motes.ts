import type { GL } from "./gl";
import { mesh, program } from "./gl";
import { CINEMA, LENS, NOISE } from "./lens";

/** What the fan of the projector keeps in the air. Its light from below and the key at the left make it visible. */
const VERTEX = `
in vec4 aSeed; uniform float uTime, uDay, uScale; uniform vec3 uPlace;
out vec4 vLight;
${LENS}${NOISE}${CINEMA}
void main() {
  // Each goes up round the beam, slower at the top, and begins again below: a place for every moment, nothing to remember
  float life = fract(aSeed.x + uTime * (0.018 + 0.030 * aSeed.y)), up = pow(life, 0.8), a = aSeed.z * 6.2832 + uTime * 0.11 * (aSeed.w - 0.35);
  float r = (0.10 + 0.62 * aSeed.w) * (0.75 + 0.55 * up) + 0.05 * sin(uTime * 0.6 + aSeed.x * 40.0);
  vec3 at = vec3(uPlace.x + sin(a) * r + 0.05 * sin(uTime * 0.37 + aSeed.y * 50.0), 0.03 + 1.75 * up, cos(a) * r);
  gl_Position = lens(at);
  float near = 3.4 / gl_Position.w, wide = 0.7 + 1.5 * aSeed.y * aSeed.y; gl_PointSize = max(uScale * near * wide * 1.7, 1.0);
  // It turns, and flashes when a flat side looks at us
  float flash = 0.25 + 0.75 * pow(abs(sin(uTime * (0.4 + aSeed.w) + aSeed.z * 30.0)), 7.0), ends = smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.7, life);
  float below = exp(-up * 2.6) * smoothstep(0.85, 0.25, r), shaft = exp(-pow((at.x - uPlace.x + 0.42 - (1.6 - at.y) * 0.32) / 0.34, 2.0));
  vec3 night = vec3(0.30, 0.86, 0.92) * below * 1.1 + vec3(0.92, 0.98, 1.0) * shaft * 0.60 + vec3(0.95, 0.56, 0.22) * 0.10;
  vLight = vec4(mix(night, vec3(1.0, 0.93, 0.78) * (0.20 + 0.65 * shaft), uDay) * flash * ends * uReal / (0.7 + 0.5 * wide), uDay);
}`;
const FRAGMENT = `
in vec4 vLight; out vec4 colour;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0, a = smoothstep(1.0, 0.25, r) * 0.62;
  colour = vec4(vLight.rgb * a, 0.0);
}`;

const COUNT = 64;
export function makeMotes(gl: GL) {
  const paint = program(gl, VERTEX, FRAGMENT, ["aSeed"]);
  let state = 77;
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const dust = mesh(gl, Float32Array.from({ length: COUNT * 4 }, next), [4]);
  return {
    programs: [paint] as const,
    draw({ day, light, x, time, scale }: { day: number; light: number; x: number; time: number; scale: number }) {
      if (light <= 0) return;
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      paint.use();
      paint.set("uDay", day);
      paint.set("uReal", light);
      paint.set("uTime", time);
      paint.set("uScale", scale);
      paint.set("uPlace", x, 0, 0);
      gl.bindVertexArray(dust.vao);
      gl.drawArrays(gl.POINTS, 0, COUNT);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    },
  };
}
