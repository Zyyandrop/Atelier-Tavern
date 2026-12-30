import type { GL } from "./gl";
import { mesh, program } from "./gl";
import { CINEMA, LENS, NOISE } from "./lens";
import { FACE, LINE, type Swarm } from "./swarm";

/** Turns the thing about its upright axis, tips it to the viewer, and presses it down. */
const STAND = `
uniform vec4 uTurn;  // cos, sin of the turn, cos, sin of the tip
uniform vec4 uStand; // where it stands x, how it gives way, how it leans, 1 for its image in the plate below
vec3 stand(vec3 p) {
  p *= 0.95;
  p.y *= (1.0 - uStand.y) * (1.0 - 2.0 * uStand.w);
  p.xz *= 1.0 + uStand.y * 0.4;
  p = vec3(p.x * uTurn.x + p.z * uTurn.y, p.y, p.z * uTurn.x - p.x * uTurn.y);
  p = vec3(p.x, p.y * uTurn.z - p.z * uTurn.w, p.z * uTurn.z + p.y * uTurn.w);
  p.x += uStand.x + uStand.z * p.y;
  return p;
}
vec3 turnOnly(vec3 n) {
  n = vec3(n.x * uTurn.x + n.z * uTurn.y, n.y, n.z * uTurn.x - n.x * uTurn.y);
  return vec3(n.x, n.y * uTurn.z - n.z * uTurn.w, n.z * uTurn.z + n.y * uTurn.w);
}`;

/** For the image in the plate below: where a look at a point of it goes through the plate, and whether the plate is there */
const IMAGE = `
uniform float uMirror;
float onPlate(vec3 at) {
  vec3 up = vec3(0.0, uTurn.z, uTurn.w), eye = vec3(uEye.xy, uEye.z), way = at - eye, foot = vec3(uStand.x, 0.0, 0.0);
  return smoothstep(0.655, 0.60, length(eye + way * dot(up, foot - eye) / dot(up, way) - foot));
}`;

const FACE_VERTEX = `
in vec3 aAt; in vec3 aNormal; in vec4 aFar; in vec4 aEdge; in vec3 aStuff;
out vec3 vAt; out vec3 vNormal; out vec4 vFar; flat out vec4 vEdge; out vec3 vStuff; out float vHeight;
${LENS}${STAND}
void main() {
  vAt = stand(aAt); vNormal = turnOnly(aNormal); vFar = aFar; vEdge = aEdge; vStuff = aStuff; vHeight = aAt.y;
  gl_Position = lens(vAt);
}`;
const FACE_FRAGMENT = `
in vec3 vAt; in vec3 vNormal; in vec4 vFar; flat in vec4 vEdge; in vec3 vStuff; in float vHeight;
uniform float uDay, uPower; uniform vec4 uEye, uTurn, uStand;
out vec4 colour;
${NOISE}${CINEMA}${IMAGE}
void main() {
  vec3 to = normalize(vec3(uEye.xy, uEye.z) - vAt), n = normalize(vNormal);
  if (dot(n, to) < 0.0) n = -n;
  float tone = clamp(vStuff.x, 0.0, 1.0), warm = clamp(vStuff.y, 0.0, 1.0), glow = clamp(vStuff.z, 0.0, 1.0);
  float key = max(dot(n, normalize(vec3(0.62, 0.62, 0.55))), 0.0);
  float below = max(-n.y * 0.6 + 0.4, 0.0) * exp(-max(vHeight, 0.0) * 2.6);
  float slant = pow(1.0 - abs(dot(n, to)), 2.0);
  // Light runs into the material from its lit edges
  vec4 in_ = vEdge * exp(-vFar * 26.0);
  float bleed = min(in_.x + in_.y + in_.z + in_.w, 1.2);
  vec3 cyan = vec3(0.30, 0.90, 0.95);
  // In real light a plate that looks away from the key is nearly black. The street behind draws its far edges
  // warm, the projector lights it from below, and a glint tells that it is glass
  float one = max(dot(n, KEY), 0.0), glint = pow(max(dot(n, normalize(KEY + to)), 0.0), 70.0);
  float back = pow(1.0 - abs(dot(n, to)), 2.2) * max(dot(n, BACK) + 0.30, 0.0), foot = smoothstep(-0.04, 0.42, vHeight);
  vec3 night = mix(vec3(0.010, 0.036, 0.044), vec3(0.060, 0.170, 0.190), tone);
  night *= mix(0.55 + 1.05 * key, (0.10 + 3.5 * one * one) * (0.45 + 0.55 * foot), uReal);
  night += cyan * (mix(0.10, 0.20, uReal) * below + 0.13 * bleed * (1.0 - 0.35 * uReal) + 0.06 * slant * (1.0 - uReal)) * uPower;
  night += uReal * (vec3(0.78, 0.94, 0.96) * glint * 0.55 + vec3(0.85, 0.46, 0.17) * back * 0.62 * foot);
  vec3 day = mix(vec3(0.62, 0.71, 0.73), vec3(0.93, 0.955, 0.955), tone);
  day *= mix(vec3(0.80 + 0.26 * key), (vec3(0.36, 0.45, 0.54) + vec3(1.02, 0.86, 0.64) * one) * (0.70 + 0.30 * foot), uReal);
  day += uReal * (vec3(0.30, 0.27, 0.21) * glint + vec3(0.20, 0.15, 0.09) * back);
  if (uReal > 0.0) {
    // Glass: it mirrors what stands round it, more the flatter one looks at it, and at its cut edges one sees how thick it is
    float c = abs(dot(n, to)), turned = 0.085 + 0.915 * pow(1.0 - c, 4.0);
    vec3 mirror = around(reflect(-to, n), uDay);
    vec4 cut4 = vFar + 9.0 * (1.0 - step(0.05, vEdge)); float d = min(min(cut4.x, cut4.y), min(cut4.z, cut4.w)), w = max(fwidth(d), 1e-4);
    float thick = 1.0 - smoothstep(0.021, 0.021 + w * 1.5, d), inner = 1.0 - smoothstep(0.0016, 0.0016 + w * 1.4, abs(d - 0.023));
    night += uReal * (mirror * turned * 1.3 + thick * (vec3(0.020, 0.070, 0.078) + mirror * 0.07) + inner * cyan * 0.15 * uPower);
    day = mix(day, mirror * vec3(0.90, 0.98, 1.0), uReal * (0.05 + 0.55 * turned));
    day += uReal * (thick * vec3(-0.085, -0.045, -0.03) + inner * vec3(0.16, 0.17, 0.16));
  }
  night = mix(night, cyan * 0.82, glow * uPower * 0.9);
  night = mix(night, vec3(1.0, 0.70, 0.32) * (0.72 + 0.28 * key), warm);
  day -= vec3(0.12, 0.06, 0.05) * bleed * 0.5;
  day = mix(day, vec3(0.02, 0.40, 0.46), glow * 0.86);
  day = mix(day, vec3(1.0, 0.82, 0.30) * (0.90 + 0.12 * key), warm);
  colour = vec4(film(mix(night, day, uDay), uDay) + grain(gl_FragCoord.xy), 1.0);
  if (uStand.w > 0.5) {
    // Glass over metal: it mirrors more the flatter one looks at it
    float seen = uMirror * onPlate(vAt) * exp(-max(vHeight, 0.0) * 1.15) * mix(0.62, 0.50, uDay);
    colour = vec4(colour.rgb * mix(1.7, 1.0, uDay), 1.0) * seen;
  }
}`;

const LINE_VERTEX = `
in vec2 aCorner; in vec3 aFrom; in vec3 aTo; in float aLight;
uniform vec2 uSize; uniform float uThick;
out float vOff; out float vLight; out float vDeep; out vec3 vAt; out float vHeight;
${LENS}${STAND}
void main() {
  vec4 a = lens(stand(aFrom)), b = lens(stand(aTo));
  vec2 way = (b.xy / b.w - a.xy / a.w) * uSize;
  float reaches = length(way);
  vec2 along = reaches > 1e-4 ? way / reaches : vec2(1.0, 0.0);
  vec4 at = mix(a, b, aCorner.x);
  float reach = uThick * 3.2;
  vec2 off = vec2(-along.y, along.x) * aCorner.y * reach + along * (aCorner.x * 2.0 - 1.0) * uThick * 0.5;
  at.xy += off * 2.0 / uSize * at.w;
  // A little nearer than the faces it belongs to
  at.z -= 0.0016 * at.w;
  gl_Position = at;
  vOff = aCorner.y * reach; vLight = aLight; vDeep = at.w;
  vHeight = mix(aFrom.y, aTo.y, aCorner.x); vAt = stand(mix(aFrom, aTo, aCorner.x));
}`;
const LINE_FRAGMENT = `
in float vOff; in float vLight; in float vDeep; in vec3 vAt; in float vHeight;
uniform float uDay, uPower, uThick; uniform vec4 uEye, uTurn, uStand;
out vec4 colour;
${NOISE}${CINEMA}${IMAGE}
void main() {
  float r = abs(vOff) / uThick;
  float core = 1.0 - smoothstep(0.32, 0.95, r), halo = exp(-r * r * 0.9) * 0.22;
  float near = mix(1.0, 0.55, smoothstep(2.9, 4.0, vDeep));
  vec3 light = mix(vec3(0.24, 0.86, 0.92), vec3(0.80, 1.0, 1.0), core * vLight * 0.75);
  vec3 night = light * (core + halo) * vLight * near * uPower;
  // Thinner and hotter: a tube, not a drawn line. What glows round it is the glow of the lens
  night = mix(night, light * (core * 1.25 + halo * 0.5) * vLight * near * uPower * mix(0.42, 1.0, core * vLight), uReal);
  float ink = core * min(vLight * 1.15, 1.0) * near * (1.0 - 0.25 * uReal);
  if (uStand.w > 0.5) {
    // The image in the plate: only where the plate is, and weaker with the height above it
    float high = max(vHeight, 0.0), seen = max(uReal * 0.42 * exp(-high * 2.4), uMirror * 0.85 * exp(-high * 1.15)) * onPlate(vAt);
    night *= seen; ink *= seen * 0.7;
  }
  colour = mix(vec4(night, 0.0), vec4(vec3(0.02, 0.17, 0.21) * ink, ink), uDay);
}`;

export function makeHologram(gl: GL, swarm: Swarm) {
  const facePaint = program(gl, FACE_VERTEX, FACE_FRAGMENT, ["aAt", "aNormal", "aFar", "aEdge", "aStuff"]);
  const linePaint = program(gl, LINE_VERTEX, LINE_FRAGMENT, ["aCorner", "aFrom", "aTo", "aLight"]);
  const faces = new Float32Array(swarm.count * 4 * FACE), lines = new Float32Array(swarm.count * 4 * LINE);
  const face = mesh(gl, faces.length, [3, 3, 4, 4, 3]);
  const index = new Uint16Array(swarm.count * 6);
  for (let i = 0; i < swarm.count; i++) index.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), i * 6);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  const line = mesh(gl, lines.length, [3, 3, 1], { each: 1, corner: new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]) });
  let count = 0;
  const upload = () => {
    count = swarm.write(faces, lines);
    gl.bindBuffer(gl.ARRAY_BUFFER, face.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, faces);
    gl.bindBuffer(gl.ARRAY_BUFFER, line.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, lines, 0, count * LINE);
  };
  upload();
  return {
    programs: [facePaint, linePaint] as const,
    upload,
    draw({ day, power, x, turn, tip, give, lean, width, height, thick, light, mirror, plate }: {
      day: number; power: number; x: number; turn: number; tip: number; give: number; lean: number;
      width: number; height: number; thick: number; light: number; mirror: number;
      /** Draws what the thing stands on once more: its image was drawn over it */
      plate: () => void;
    }) {
      const place = (p: typeof facePaint, image = 0) => {
        p.use();
        p.set("uDay", day);
        p.set("uPower", power);
        p.set("uReal", light);
        p.set("uMirror", mirror);
        p.set("uTurn", Math.cos(turn), Math.sin(turn), Math.cos(tip), Math.sin(tip));
        p.set("uStand", x, give, lean, image);
      };
      const lines = (image: number) => {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        place(linePaint, image);
        linePaint.set("uSize", width, height);
        linePaint.set("uThick", image ? thick * 1.5 : thick);
        gl.bindVertexArray(line.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      };
      if (mirror > 0) {
        // It lies below the plate. So the plate is forgotten for a moment, and stands there again for the thing itself
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        place(facePaint, 1);
        gl.bindVertexArray(face.vao);
        gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0);
        lines(1);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.colorMask(false, false, false, false);
        plate();
        gl.colorMask(true, true, true, true);
      } else if (light > 0) {
        gl.disable(gl.DEPTH_TEST);
        lines(1);
      }
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      place(facePaint);
      gl.bindVertexArray(face.vao);
      gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0);
      lines(0);
    },
  };
}
