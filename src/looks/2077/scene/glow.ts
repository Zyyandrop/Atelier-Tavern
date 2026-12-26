import type { GL, Target } from "./gl";
import { freeTarget, mesh, program, target } from "./gl";

/** A triangle over the whole picture */
export const FLAT = `
in vec2 aAt; out vec2 vAt;
void main() { vAt = aAt * 0.5 + 0.5; gl_Position = vec4(aAt, 0.0, 1.0); }`;
export const flat = (gl: GL) => mesh(gl, new Float32Array([-1, -1, 3, -1, -1, 3]), [2]);

/** Keeps what is bright, on a quarter of the size. */
const PICK = `
in vec2 vAt; uniform sampler2D uPicture; uniform vec2 uStep; uniform vec2 uFrom; out vec4 colour;
void main() {
  vec3 c = vec3(0.0);
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++)
    c += texture(uPicture, vAt + (vec2(x, y) * 2.0 - 1.0) * uStep).rgb;
  c *= 0.25;
  colour = vec4(c * smoothstep(uFrom.x, uFrom.y, max(c.r, max(c.g, c.b))), 1.0);
}`;
const BLUR = `
in vec2 vAt; uniform sampler2D uPicture; uniform vec2 uStep; out vec4 colour;
void main() {
  vec3 c = texture(uPicture, vAt).rgb * 0.227;
  c += (texture(uPicture, vAt + uStep * 1.385).rgb + texture(uPicture, vAt - uStep * 1.385).rgb) * 0.316;
  c += (texture(uPicture, vAt + uStep * 3.231).rgb + texture(uPicture, vAt - uStep * 3.231).rgb) * 0.070;
  colour = vec4(c, 1.0);
}`;

/** The light that bright things throw around them: a narrow one and a wide one. */
export function makeGlow(gl: GL) {
  const pick = program(gl, FLAT, PICK, ["aAt"]);
  const blur = program(gl, FLAT, BLUR, ["aAt"]);
  const all = flat(gl);
  let own: { near: Target; near2: Target; wide: Target; wide2: Target } | undefined;
  const from = (t: Target) => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.texture);
  };
  const into = (t: Target) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.frame);
    gl.viewport(0, 0, t.width, t.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const free = () => {
    if (own) Object.values(own).forEach((t) => freeTarget(gl, t));
    own = undefined;
  };
  return {
    free,
    resize(width: number, height: number): void {
      free();
      const [w, h, W, H] = [4, 4, 12, 12].map((by, i) => Math.ceil((i % 2 ? height : width) / by));
      own = { near: target(gl, w, h), near2: target(gl, w, h), wide: target(gl, W, H), wide2: target(gl, W, H) };
    },
    of(picture: Target, low: number, high: number): { near: Target; wide: Target } {
      const { near, near2, wide, wide2 } = own!;
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(all.vao);
      pick.use();
      pick.set("uStep", 1 / picture.width, 1 / picture.height);
      pick.set("uFrom", low, high);
      from(picture);
      into(near);
      blur.use();
      const pass = (a: Target, b: Target, x: number, y: number) => {
        blur.set("uStep", x / a.width, y / a.height);
        from(a);
        into(b);
      };
      pass(near, near2, 1, 0);
      pass(near2, near, 0, 1);
      pass(near, wide, 1, 0);
      pass(wide, wide2, 1.6, 0);
      pass(wide2, wide, 0, 1.6);
      pass(wide, wide2, 1, 0);
      pass(wide2, wide, 0, 1);
      return { near, wide };
    },
  };
}
