import type { ThemeMode } from "../../../types/models";
import { makeCity, type Placed } from "./city";
import { type GL, type Target, freeTarget, program, smoothTarget, target } from "./gl";
import { FLAT, flat, makeGlow } from "./glow";
import { EYE, EYE_HEIGHT, NOISE, CINEMA, WALL } from "./lens";
import { makeSigns, type Board } from "./signs";

/** The window: the city through wet glass. Drops hold a small city upside down, as drops do. */
const WINDOW = `
in vec2 vAt; uniform sampler2D uPicture, uGlow, uWide; uniform vec2 uSize; uniform float uDay; out vec4 colour;
${NOISE}${CINEMA}
vec3 city(vec2 at) {
  vec3 c = texture(uPicture, at).rgb;
  vec3 glow = texture(uGlow, at).rgb * 0.40 + texture(uWide, at).rgb * 0.95;
  if (uReal > 0.0) {
    // Mist between the towers carries the light of the avenue towards us, and the lens draws lamps out to both sides
    vec2 way = vec2(0.60, 0.645) - at; vec3 rays = vec3(0.0), drawn = vec3(0.0);
    for (int i = 1; i <= 14; i++) rays += texture(uWide, at + way * (float(i) / 15.0)).rgb * (1.0 - float(i) / 18.0);
    for (int i = -6; i <= 6; i++) { float k = float(i); drawn += max(texture(uGlow, at + vec2(k * k * sign(k) * 0.0045, 0.0)).rgb - 0.16, 0.0) * exp(-k * k * 0.07); }
    glow = mix(glow, glow * 0.62 + rays * vec3(0.040, 0.036, 0.030) + drawn * vec3(0.045, 0.085, 0.10), uReal);
  }
  return mix(1.0 - (1.0 - c) * (1.0 - min(glow, 1.0)), c + glow * 0.02, uDay);
}
// One sheet of drops: where it bends the view to (xy), how much of a drop is here (z), its rim (w)
vec4 drops(vec2 px, float cell, float share, float salt) {
  vec2 g = px / cell, id = floor(g);
  float a = hash(id + salt), b = hash(id.yx + salt * 1.7), c = hash(id * 1.3 + salt * 2.1);
  if (c > share) return vec4(0.0);
  vec2 mid = vec2(0.3 + 0.4 * a, 0.3 + 0.4 * b);
  vec2 d = fract(g) - mid;
  float size = 0.06 + 0.24 * a * a * b;
  // Heavier below than above
  d.y *= d.y > 0.0 ? 0.72 : 1.05;
  float r = length(d) / size;
  float in_ = 1.0 - smoothstep(0.86, 1.0, r);
  return vec4(-d / size * in_, in_, in_ * smoothstep(0.45, 1.0, r));
}
// The way a drop has run: a thin clear line, broken here and there
float runs(vec2 px, float cell) {
  float id = floor(px.x / cell), a = hash(vec2(id, 7.0));
  if (a > 0.34) return 0.0;
  float bend = sin(px.y * 0.013 + a * 40.0) * 5.0 + sin(px.y * 0.041 + a * 90.0) * 2.0;
  float x = abs(px.x - (id + 0.5) * cell - bend);
  float from = hash(vec2(id, 3.0)) * uSize.y;
  float on = smoothstep(from - 30.0, from, px.y) * (0.4 + 0.6 * smoothstep(0.35, 0.6, hash(vec2(id, floor(px.y / 34.0)))));
  return (1.0 - smoothstep(0.7, 1.9, x)) * on;
}
void main() {
  vec2 px = vAt * uSize;
  vec4 big = drops(px, 58.0, 0.26, 1.0), small = drops(px + 13.0, 15.0, 0.20, 5.0);
  vec4 drop = big.z > small.z ? big : small;
  float run = runs(px, 74.0);
  vec2 bend = drop.xy * vec2(34.0, 52.0) + vec2(run * 5.0, run * 2.0);
  vec3 c = city(vAt + bend / uSize);
  float up = clamp(drop.xy.y * -0.5 + 0.5, 0.0, 1.0);
  c = mix(c, c * mix(mix(0.55, 0.84, uDay), mix(1.35, 1.16, uDay), up) + vec3(0.05, 0.075, 0.08) * (1.0 - uDay) * up, drop.z * 0.8);
  // By day a drop is clear water: a dark rim would make a ball of steel of it
  c *= 1.0 - mix(0.45, 0.20, uDay) * drop.w * (1.0 - up);
  c += vec3(0.10, 0.15, 0.16) * run * (1.0 - uDay) * 0.5;
  // Haze that stands on the lower rim of the window
  float low = exp(-vAt.y * 6.0);
  c = mix(c, mix(vec3(0.20, 0.125, 0.055), vec3(0.97, 0.87, 0.74), uDay), low * mix(0.34, 0.24, uDay));
  // The print, and a lens that gives less light at its corners
  c = film(c, uDay); vec2 off = (vAt - vec2(0.58, 0.60)) * vec2(0.95, 1.1);
  c *= 1.0 - uReal * mix(0.62, 0.30, uDay) * smoothstep(0.22, 0.86, length(off));
  colour = vec4(c + grain(gl_FragCoord.xy), 1.0);
}`;

/** More than this many points are not worth their time behind glass. */
const MOST = 1_700_000;
/** The picture goes over the edges of the window by this much, so that it can be moved. */
export const OVER = 28;

/**
 * The city behind the whole window. It is drawn once for a size, a light and a
 * minute, and then only moved.
 */
export class Backdrop {
  readonly canvas = document.createElement("canvas");
  private readonly gl: GL;
  private theme: ThemeMode = "dark";
  private light = 0;
  private width = 0;
  private height = 0;
  private minute = "";
  private made: { window: ReturnType<typeof program>; all: ReturnType<typeof flat>; glow: ReturnType<typeof makeGlow> } | undefined;
  private built: { size: string; city: ReturnType<typeof makeCity>; signs: ReturnType<typeof makeSigns> } | undefined;

  /** `clock` gives the time for the board on the tower. Without one there is no board: scripts/look-2077/stills.mjs */
  constructor(private readonly clock: (() => string) | null = now) {
    const gl = this.canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" });
    if (!gl) throw new Error("no WebGL 2");
    this.gl = gl;
    this.canvas.className = "city";
    this.canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.made = this.built = undefined;
    });
    this.canvas.addEventListener("webglcontextrestored", () => this.paint());
  }

  /** Puts the city into the page. Returns a stop. */
  enter(host: HTMLElement): () => void {
    host.prepend(this.canvas);
    const size = new ResizeObserver(() => {
      if (host.clientWidth === this.width && host.clientHeight === this.height) return;
      this.width = host.clientWidth;
      this.height = host.clientHeight;
      this.paint();
    });
    size.observe(host);
    const clock = window.setInterval(() => !document.hidden && this.clock && this.minute !== this.clock() && this.paint(), 5000);
    return () => {
      size.disconnect();
      clearInterval(clock);
      this.canvas.remove();
    };
  }

  show(theme: ThemeMode, light = 0): void {
    if (theme === this.theme && light === this.light && this.made) return;
    this.theme = theme;
    this.light = light;
    this.paint();
  }

  private paint(): void {
    const { gl } = this;
    if (!this.width || !this.height || gl.isContextLost()) return;
    const width = this.width + OVER * 2, height = this.height + OVER * 2;
    const scale = Math.min(Math.max(1, Math.min(devicePixelRatio, 2)), Math.sqrt(MOST / (width * height)));
    const w = Math.round(width * scale), h = Math.round(height * scale);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const made = (this.made ??= { window: program(gl, FLAT, WINDOW, ["aAt"]), all: flat(gl), glow: makeGlow(gl) });
    const day = this.theme === "light" ? 1 : 0;

    // Where the avenue ends, and how large one unit is
    const wide = width > 900;
    const farX = width * (wide ? 0.6 : 0.6), farY = height * (wide ? 0.4 : 0.34), unit = height * (wide ? 0.25 : 0.215);
    /** A place on the screen, at a distance */
    const at = (z: number) => {
      const near = (EYE - WALL) / (EYE - z);
      return { x: (px: number) => (px - farX) / unit / near, y: (py: number) => EYE_HEIGHT + (farY - py) / unit / near };
    };
    const board = (z: number, l: number, r: number, top: number, foot: number): Board => [at(z).x(l), at(z).x(r), at(z).y(foot), at(z).y(top), z];
    const clock = !this.clock ? board(-8.4, -900, -800, 0, 40) : wide
      ? board(-8.4, OVER + 122, OVER + 242, OVER + 28, OVER + 69)
      // On the smallest phones the stall of the workshop begins further left
      : width - 2 * OVER < 350 ? board(-14.5, OVER + 6, OVER + 108, OVER + 40, OVER + 74) : board(-14.5, OVER + 20, OVER + 134, OVER + 40, OVER + 79);
    const tower = (z: number, l: number, r: number, top: number): Placed => ({ x: (at(z).x(l) + at(z).x(r)) / 2, w: at(z).x(r) - at(z).x(l), z, top: at(z).y(top) });
    const placed: Placed[] = wide
      ? [tower(-8.5, 0, OVER + 330, 10), tower(-14.6, width - 250, width - 60, 62), tower(-9.5, width - OVER - 18, width + 160, -300)]
      : [tower(-14.6, -6, OVER + 158, OVER + 2), tower(-8.5, -190, OVER - 24, -300), tower(-9.5, width - OVER - 20, width + 120, -300)];
    const boards: Board[] = [clock,
      // On a phone glass lies over the place where they would hang
      ...(wide ? [board(-9.4, width - OVER - 48, width - OVER - 24, 330, 470), board(-14.6, width * 0.31, width * 0.31 + 22, height * 0.3, height * 0.3 + 90)] : []),
      board(-27.5, farX - unit * 0.42, farX - unit * 0.42 + 13, farY - 74, farY - 14),
    ];

    if (this.built?.size !== `${width} ${height}`) {
      this.built?.city.free();
      this.built?.signs.free();
      this.built = { size: `${width} ${height}`, city: makeCity(gl, placed), signs: makeSigns(gl, boards) };
    }
    const { city, signs } = this.built;
    this.minute = this.clock?.() ?? "00:00";
    signs.tell(this.minute);
    const smooth = smoothTarget(gl, w, h, 4), picture: Target = target(gl, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, smooth.frame);
    gl.viewport(0, 0, w, h);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const horizon = 1 - (2 * farY) / height, shiftY = horizon - (2 * unit * EYE_HEIGHT) / height;
    for (const p of [...city.programs, ...signs.programs]) {
      p.use();
      p.set("uEye", 0, EYE_HEIGHT, EYE, WALL);
      p.set("uLens", (2 * unit) / width, (2 * unit) / height, (2 * farX) / width - 1, shiftY);
    }
    city.draw({ day, light: this.light, dot: unit * (EYE - WALL) * scale, horizon });
    signs.draw(day);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, smooth.frame);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, picture.frame);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    made.glow.resize(w, h);
    const { near, wide: far } = made.glow.of(picture, 0.3, 0.8);
    made.window.use();
    [picture, near, far].forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t.texture);
    });
    gl.uniform1i(gl.getUniformLocation(made.window.handle, "uGlow"), 1);
    gl.uniform1i(gl.getUniformLocation(made.window.handle, "uWide"), 2);
    made.window.set("uDay", day);
    made.window.set("uReal", this.light);
    made.window.set("uSize", width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.bindVertexArray(made.all.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // Nothing but the picture is kept
    smooth.free();
    freeTarget(gl, picture);
    made.glow.free();
  }
}

function now(): string {
  const clock = new Date();
  return `${String(clock.getHours()).padStart(2, "0")}:${String(clock.getMinutes()).padStart(2, "0")}`;
}
