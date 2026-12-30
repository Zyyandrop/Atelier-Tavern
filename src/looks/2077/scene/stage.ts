import type { Section } from "../../../state/store";
import type { ThemeMode } from "../../../types/models";
import { makeFinish } from "./finish";
import type { GL, Program } from "./gl";
import { makeHologram } from "./hologram";
import { EYE, EYE_HEIGHT, WALL } from "./lens";
import { makeMotes } from "./motes";
import { Gaze, Give, watchViewer } from "./motion";
import { flatPose, poseOf } from "./poses";
import { makeProjector } from "./projector";
import { Swarm } from "./swarm";

export interface Shown { section: Section; theme: ThemeMode; pressed: Section | null; light: number; mirror: number }

/** Pictures a second while the thing only turns */
const CALM = 24;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function makePainter(gl: GL, swarm: Swarm) {
  const parts = { projector: makeProjector(gl), hologram: makeHologram(gl, swarm), motes: makeMotes(gl) };
  return { ...parts, finish: makeFinish(gl), programs: Object.values(parts).flatMap((p): readonly Program[] => p.programs) };
}

/**
 * The thing on its projector, with a canvas of its own; the city shines through. There is one for the whole app: it keeps
 * its picture and its place while the list is away, so that coming back costs
 * nothing.
 */
export class Stage {
  readonly canvas = document.createElement("canvas");
  private readonly gl: GL;
  private readonly swarm: Swarm;
  private readonly give = new Give();
  private readonly gaze = new Gaze();
  private painter: ReturnType<typeof makePainter> | undefined;
  private shown: Shown | undefined;
  private width = 0;
  private height = 0;
  private scale = 2;
  private time = 40;
  private last = 0;
  private frame = 0;
  private timer = 0;
  private power = 1;
  private stops: Array<() => void> = [];
  private slow = 0;

  constructor(first: Section) {
    const gl = this.canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "low-power" });
    if (!gl) throw new Error("no WebGL 2");
    this.gl = gl;
    this.swarm = new Swarm(calm() ? poseOf(first) : flatPose(first));
    this.painter = makePainter(gl, this.swarm);
    this.canvas.className = "scene-canvas";
    this.canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.painter = undefined;
      this.rest();
    });
    this.canvas.addEventListener("webglcontextrestored", () => {
      this.painter = makePainter(gl, this.swarm);
      this.painter.finish.resize(this.canvas.width, this.canvas.height);
      this.wake();
    });
  }

  /** Puts the scene into the page and starts it. Returns a stop. */
  enter(host: HTMLElement): () => void {
    host.prepend(this.canvas);
    const size = new ResizeObserver(() => this.resize(host));
    size.observe(host);
    const seen = () => (document.hidden ? this.rest() : this.wake());
    document.addEventListener("visibilitychange", seen);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => this.wake();
    still.addEventListener("change", change);
    this.stops = [
      () => size.disconnect(),
      () => document.removeEventListener("visibilitychange", seen),
      () => still.removeEventListener("change", change),
      watchViewer(this.gaze, () => !calm() && this.wake()),
    ];
    this.resize(host);
    return () => {
      this.stops.forEach((stop) => stop());
      this.rest();
      this.canvas.remove();
    };
  }

  show(next: Shown): void {
    const before = this.shown;
    this.shown = next;
    if (before?.section !== next.section) {
      if (calm()) this.swarm.put(poseOf(next.section));
      else this.swarm.go(poseOf(next.section));
    }
    if (!calm()) this.give.hold(next.pressed ? 0.016 : 0);
    // Light and look change as one picture: this one has to be ready at once.
    if (before?.theme !== next.theme || before.light !== next.light || before.mirror !== next.mirror) this.paint();
    this.wake();
  }

  private resize(host: HTMLElement): void {
    const { clientWidth, clientHeight } = host;
    if (!clientWidth || !clientHeight) return;
    // Twice the size on a coarse screen too: the lines are thin.
    const scale = Math.min(Math.max(devicePixelRatio, 2), 2.5) * (this.slow > 1 ? 0.6 : this.slow ? 0.75 : 1);
    const width = Math.round(clientWidth * scale), height = Math.round(clientHeight * scale);
    if (width === this.canvas.width && height === this.canvas.height) return;
    this.canvas.width = width;
    this.canvas.height = height;
    this.width = clientWidth;
    this.height = clientHeight;
    this.scale = scale;
    this.painter?.finish.resize(width, height);
    this.paint();
  }

  /** Goes on, at full pace as long as something but the slow turn moves. */
  private wake(): void {
    if (this.frame) return;
    clearTimeout(this.timer);
    this.timer = 0;
    this.frame = requestAnimationFrame(this.next);
  }

  private rest(): void {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    this.frame = this.timer = 0;
    this.last = 0;
  }

  private readonly next = (now: number): void => {
    this.frame = 0;
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.1) : 1 / 60;
    this.last = now;
    const busy = this.advance(dt);
    this.paint();
    if (calm() || !this.canvas.isConnected) {
      this.last = 0;
      return;
    }
    if (busy) this.wake();
    else {
      this.timer = window.setTimeout(() => {
        this.timer = 0;
        this.frame = requestAnimationFrame(this.next);
      }, 1000 / CALM - 6);
    }
  };

  private advance(dt: number): boolean {
    this.time += dt;
    const moving = this.swarm.moving;
    if (this.swarm.tick(dt)) this.give.land(0.02);
    if (moving) this.painter?.hologram.upload();
    const given = this.give.tick(dt), looked = this.gaze.tick(dt);
    // The projector gives more light while it works
    const goal = this.swarm.moving ? 1.22 : 1;
    this.power += (goal - this.power) * (1 - Math.exp(-dt * 7));
    if (moving) this.measure(dt);
    return moving || given || looked;
  }

  /** A device that can't keep up gets a smaller picture, not a slower one. */
  private late = 0;
  private measure(dt: number): void {
    this.late = dt > 0.03 ? this.late + 1 : Math.max(0, this.late - 0.5);
    if (this.late < 14 || this.slow > 1) return;
    this.late = 0;
    this.slow++;
    const host = this.canvas.parentElement;
    if (host) this.resize(host);
  }

  private paint(): void {
    const { painter, gl, shown, width, height } = this;
    if (!painter || !shown || !width || gl.isContextLost()) return;
    const day = shown.theme === "light" ? 1 : 0, { light, mirror } = shown;
    // Points for one unit at the plane of the wall. The thing stands to the right, clear of the title.
    const unit = Math.min(height * 0.47, width * 0.36), half = width / 2 / unit;
    const eyeX = this.gaze.x * 0.3, eyeY = EYE_HEIGHT + this.gaze.y * 0.12;
    const thing = (0.34 * half) * (EYE / (EYE - WALL));
    for (const p of painter.programs) {
      p.use();
      p.set("uEye", eyeX, eyeY, EYE, WALL);
      p.set("uLens", (2 * unit) / width, (2 * unit) / height, 0, -0.3);
    }
    const tip = 0.13;
    const turn = 0.36 + 0.13 * Math.sin(this.time * 0.36) + this.gaze.x * 0.12;
    painter.finish.begin();
    const plate = () => painter.projector.draw({ day, power: this.power, x: thing, tip, light });
    plate();
    painter.hologram.draw({
      day, power: this.power, x: thing, turn: calm() ? 0.36 : turn, tip, give: this.give.value, lean: 0,
      width: this.canvas.width, height: this.canvas.height, thick: 1.05 * this.scale, light, mirror, plate,
    });
    if (!calm()) painter.motes.draw({ day, light, x: thing, time: this.time, scale: this.scale });
    painter.finish.end(day, light);
  }
}
