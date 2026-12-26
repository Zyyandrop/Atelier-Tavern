import type { GL } from "./gl";
import { mesh, program } from "./gl";
import { LENS, NOISE } from "./lens";

/** Which bars of a figure are on: top, right above, right below, foot, left below, left above, middle */
const FIGURES = ["1111110", "0110000", "1101101", "1111001", "0110011", "1011011", "1011111", "1110000", "1111111", "1111011"];
const WIDTH = 256, HEIGHT = 320, CLOCK = 80;

/** The time in bars with cut ends, as such a board has them. */
function drawTime(g: CanvasRenderingContext2D, text: string): void {
  g.clearRect(0, 0, WIDTH, CLOCK);
  const w = 36, h = 56, t = 9, top = 12;
  const bar = (x: number, y: number, long: number, upright: boolean) => {
    const k = t / 2;
    g.beginPath();
    const points = upright
      ? [[x, y], [x + k, y + k], [x + k, y + long - k], [x, y + long], [x - k, y + long - k], [x - k, y + k]]
      : [[x, y], [x + k, y - k], [x + long - k, y - k], [x + long, y], [x + long - k, y + k], [x + k, y + k]];
    points.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
    g.fill();
  };
  g.fillStyle = "#fff";
  // As much room at the right as at the left: a one has its bars at the right
  let x = text[0] === "1" ? 7 : 18;
  for (const letter of text) {
    if (letter === ":") {
      g.fillRect(x - 2, top + 15, t, t);
      g.fillRect(x - 2, top + 34, t, t);
      x += 24;
      continue;
    }
    const on = FIGURES[Number(letter)], half = h / 2;
    const l = x + 2, r = x + w - 2;
    if (on[0] === "1") bar(l + 1, top, w - 6, false);
    if (on[1] === "1") bar(r, top + 1, half - 2, true);
    if (on[2] === "1") bar(r, top + half + 1, half - 2, true);
    if (on[3] === "1") bar(l + 1, top + h, w - 6, false);
    if (on[4] === "1") bar(l, top + half + 1, half - 2, true);
    if (on[5] === "1") bar(l, top + 1, half - 2, true);
    if (on[6] === "1") bar(l + 1, top + half, w - 6, false);
    x += w + 14;
  }
}

/** Pictures on the upright board: a mug, a paw, a moon, a drop of rain. No names. */
function drawBoard(g: CanvasRenderingContext2D): void {
  g.save();
  g.translate(0, CLOCK);
  g.fillStyle = g.strokeStyle = "#fff";
  g.lineWidth = 7;
  const c = 32;
  g.strokeRect(4, 4, 56, HEIGHT - CLOCK - 8);
  // Mug
  g.fillRect(c - 15, 22, 22, 28);
  g.lineWidth = 5;
  g.strokeRect(c + 7, 28, 9, 14);
  // Paw
  const dot = (x: number, y: number, rx: number, ry: number) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
  dot(c, 98, 11, 9.5); dot(c - 14, 86, 4.6, 6); dot(c - 5, 78, 4.8, 6.4); dot(c + 5, 78, 4.8, 6.4); dot(c + 14, 86, 4.6, 6);
  // Moon
  g.beginPath(); g.arc(c, 145, 16, 0.6, 5.0); g.arc(c + 8, 138, 13, 4.4, 1.2, true); g.fill();
  // Drop
  g.beginPath(); g.moveTo(c, 174); g.lineTo(c + 11.6, 199); g.arc(c, 206, 13.6, -0.55, Math.PI + 0.55); g.closePath(); g.fill();
  g.restore();
}

const VERTEX = `
in vec3 aAt; in vec2 aPart; in vec4 aLight;
out vec2 vPart; out vec4 vLight; out float vAway;
${LENS}
void main() { vPart = aPart; vLight = aLight; vAway = 3.4 - aAt.z; gl_Position = lens(aAt); }`;
const FRAGMENT = `
in vec2 vPart; in vec4 vLight; in float vAway;
uniform sampler2D uSigns; uniform float uDay;
out vec4 colour;
${NOISE}
void main() {
  float on = texture(uSigns, vPart).a;
  // The board behind the picture is dark in both lights, or nobody could read it by day
  vec3 board = mix(vec3(0.020, 0.040, 0.048), vec3(0.20, 0.25, 0.27), uDay) + vLight.rgb * 0.055 * (1.0 - uDay);
  float fog = 1.0 - exp(-max(vAway - 7.0, 0.0) / mix(60.0, 38.0, uDay));
  board = mix(board, mix(vec3(0.05, 0.12, 0.15), vec3(0.84, 0.87, 0.87), uDay), fog);
  vec3 lamp = mix(vLight.rgb, mix(vec3(0.93, 0.98, 0.98), vLight.rgb, 0.25), uDay);
  colour = vec4(mix(board, lamp * vLight.a, on) + grain(gl_FragCoord.xy), 1.0);
}`;

/** A board on a tower: left, right, foot, top, how far away */
export type Board = readonly [x0: number, x1: number, y0: number, y1: number, z: number];

/** The clock first, then the upright boards. */
export function makeSigns(gl: GL, [clock, ...others]: readonly Board[]) {
  const paint = program(gl, VERTEX, FRAGMENT, ["aAt", "aPart", "aLight"]);
  const canvas = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT });
  const g = canvas.getContext("2d")!;
  const texture = gl.createTexture();
  const rows: number[] = [];
  const quad = (x0: number, y0: number, x1: number, y1: number, z: number, part: readonly number[], light: readonly number[]) => {
    const [u0, v0, u1, v1] = part;
    for (const [x, y, u, v] of [[x0, y0, u0, v1], [x1, y0, u1, v1], [x1, y1, u1, v0], [x0, y0, u0, v1], [x1, y1, u1, v0], [x0, y1, u0, v0]]) {
      rows.push(x, y, z, u / WIDTH, v / HEIGHT, ...light);
    }
  };
  const [x0, x1, y0, y1, z] = clock;
  quad(x0, y0, x1, y1, z, [0, 0, 246, CLOCK], [1.0, 0.86, 0.60, 1]);
  // Amber: cyan belongs to the machine
  others.forEach(([x0, x1, y0, y1, z]) => quad(x0, y0, x1, y1, z, [0, CLOCK, 64, HEIGHT], [1.0, 0.64, 0.28, 0.9]));
  const boards = mesh(gl, new Float32Array(rows), [3, 2, 4]);
  let shown = "";
  return {
    programs: [paint] as const,
    free() {
      paint.free();
      gl.deleteTexture(texture);
      gl.deleteVertexArray(boards.vao);
      gl.deleteBuffer(boards.buffer);
    },
    /** Puts the time of the device on the board. */
    tell(time: string): void {
      if (time === shown) return;
      if (!shown) drawBoard(g);
      shown = time;
      drawTime(g, time);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    },
    draw(day: number): void {
      gl.enable(gl.DEPTH_TEST);
      paint.use();
      paint.set("uDay", day);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.bindVertexArray(boards.vao);
      gl.drawArrays(gl.TRIANGLES, 0, rows.length / 9);
    },
  };
}
