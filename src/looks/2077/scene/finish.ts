import type { GL, Target } from "./gl";
import { freeTarget, program, smoothTarget, target } from "./gl";
import { FLAT, flat, makeGlow } from "./glow";
import { CINEMA, NOISE } from "./lens";

/** Lays the glow over the thing. Where there is neither, one sees through to the city. */
const LAST = `
in vec2 vAt; uniform sampler2D uPicture, uGlow, uWide; uniform float uDay; out vec4 colour;
${NOISE}${CINEMA}
void main() {
  vec4 p = texture(uPicture, vAt);
  vec3 glow = (texture(uGlow, vAt).rgb * 0.55 + texture(uWide, vAt).rgb * 0.8) * (1.0 - uDay);
  vec3 air = vec3(0.0);
  if (uReal > 0.0) {
    // A lens for the cinema draws what is bright out to both sides, and the key is seen in the mist of the room
    vec3 drawn = vec3(0.0);
    for (int i = -7; i <= 7; i++) { float k = float(i); drawn += max(texture(uGlow, vAt + vec2(k * k * sign(k) * 0.0052, 0.0)).rgb - 0.10, 0.0) * exp(-k * k * 0.055); }
    glow += drawn * vec3(0.05, 0.13, 0.16) * uReal * (1.0 - uDay);
    vec2 p = vec2(vAt.x, 1.0 - vAt.y); float off = p.x - 0.30 - p.y * 0.42, wide = 0.10 + 0.20 * p.y;
    float shaft = exp(-off * off / (wide * wide)) * smoothstep(0.0, 0.22, p.y) * smoothstep(1.0, 0.45, p.y) * smoothstep(0.0, 0.25, p.x) * smoothstep(1.0, 0.75, p.x);
    air = mix(vec3(0.070, 0.115, 0.125), vec3(0.16, 0.13, 0.085), uDay) * shaft * (0.55 + 0.45 * cloud(vAt * vec2(5.0, 3.0) + 2.0)) * uReal;
  }
  vec3 c = p.rgb + glow * (1.0 - p.rgb);
  float a = max(p.a, max(glow.r, max(glow.g, glow.b)) * 0.8);
  c += air * (1.0 - c);
  // The stand goes down into the dark
  float foot = smoothstep(0.0, 0.16, vAt.y);
  colour = vec4(c + grain(gl_FragCoord.xy) * a, a) * foot;
}`;

export function makeFinish(gl: GL) {
  const last = program(gl, FLAT, LAST, ["aAt"]);
  const all = flat(gl);
  const glow = makeGlow(gl);
  let smooth: ReturnType<typeof smoothTarget> | undefined;
  let picture: Target | undefined;
  return {
    resize(width: number, height: number): void {
      smooth?.free();
      if (picture) freeTarget(gl, picture);
      smooth = smoothTarget(gl, width, height, 4);
      picture = target(gl, width, height);
      glow.resize(width, height);
    },
    /** Everything drawn after this goes into the picture. */
    begin(): void {
      gl.bindFramebuffer(gl.FRAMEBUFFER, smooth!.frame);
      gl.viewport(0, 0, picture!.width, picture!.height);
      gl.depthMask(true);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    },
    end(day: number, light: number): void {
      const { width, height, frame, texture } = picture!;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, smooth!.frame);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, frame);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, smooth!.frame);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
      const { near, wide } = glow.of(picture!, 0.24, 0.72);
      last.use();
      [texture, near.texture, wide.texture].forEach((t, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
      });
      gl.uniform1i(gl.getUniformLocation(last.handle, "uGlow"), 1);
      gl.uniform1i(gl.getUniformLocation(last.handle, "uWide"), 2);
      last.set("uDay", day);
      last.set("uReal", light);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.bindVertexArray(all.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
