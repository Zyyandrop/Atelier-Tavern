import type { Section } from "../../state/store";
import type { ThemeMode } from "../../types/models";
import { breathe, mirrored } from "./air";
import { erode } from "./erosion";
import { Film, mixed, type Reel } from "./film";
import { arrival, breath, Give, type Way } from "./motion";

// The pictures are made by scripts/look-1999/render.mjs. All places are in their own units: 480 by 180.
const FILES = import.meta.glob<string>("./media/*.{webp,film}", { eager: true, query: "?url", import: "default" });
const ORDER: readonly Section[] = ["chat", "discover", "studio", "settings"];
const WIDE = 480, HIGH = 180;
const FILMED = { x: 110, y: 8, w: 240, h: 172 };
const FOOT = 157, TOP = 34; // where a thing stands and ends
const SHARP = 2;

/**
 * Every picture exists four times: as new and lit for reading, with one lamp (-lit), used for years (-worn), and
 * both (-real). Light lies between them; wear grows from place to place (erosion.ts). Of films only the first and the
 * last exist. What is mixed is kept under the name with both numbers behind it.
 */
const real = { light: 0, wear: 0 };
const named = (name: string) => `${name} ${real.light} ${real.wear}`;

const files = new Map<string, Promise<HTMLImageElement>>();
const reels = new Map<string, Promise<Film>>();
const pictures = new Map<string, CanvasImageSource>();
const films = new Map<string, Reel | Promise<Reel | undefined>>();

function load(name: string): Promise<HTMLImageElement> {
  const known = files.get(name);
  if (known) return known;
  const image = new Image();
  image.src = FILES[`./media/${name}.webp`];
  const loading = image.decode().then(() => image);
  loading.catch(() => files.delete(name));
  files.set(name, loading);
  return loading;
}
function loadFilm(name: string): Promise<Film> {
  const known = reels.get(name);
  if (known) return known;
  const loading = fetch(FILES[`./media/${name}.film`]).then((r) => r.arrayBuffer()).then((raw) => new Film(raw));
  loading.catch(() => reels.delete(name));
  reels.set(name, loading);
  return loading;
}

async function picture(plain: string): Promise<void> {
  const name = named(plain), { light, wear } = real;
  if (pictures.has(name)) return;
  const parts = ([["", (1 - light) * (1 - wear)], ["-lit", light * (1 - wear)], ["-worn", (1 - light) * wear], ["-real", light * wear]] as const).filter(([, part]) => part > 0.004);
  const loaded = await Promise.all(parts.map(([end]) => load(plain + end)));
  if (loaded.length === 1) return void pictures.set(name, loaded[0]);
  // First each of the two under the lamp as it is, then the worn one over the clean one where it is worn
  const under = (worn: boolean) => {
    const mix = sheet(WIDE, HIGH), g = mix.getContext("2d")!;
    let sum = 0;
    loaded.forEach((image, i) => {
      if ((parts[i][0] === "-worn" || parts[i][0] === "-real") !== worn) return;
      sum += parts[i][1];
      g.globalAlpha = parts[i][1] / sum;
      g.drawImage(image, 0, 0, mix.width, mix.height);
    });
    g.globalAlpha = 1;
    return { mix, g };
  };
  const { mix, g } = under(wear === 1);
  if (wear > 0 && wear < 1) erode(g, under(true).mix, plain, wear);
  pictures.set(name, mix);
}
function film(plain: string): Promise<Reel | undefined> {
  const name = named(plain), known = films.get(name), share = (real.light + real.wear) / 2;
  if (known) return Promise.resolve(known);
  const loading = Promise.all([share < 1 ? loadFilm(plain) : undefined, share > 0 ? loadFilm(`${plain}-real`) : undefined])
    .then(([one, two]) => { const it = one && two ? mixed(one, two, share) : (one ?? two)!; films.set(name, it); return it; })
    .catch((err: unknown) => { films.delete(name); console.warn("1999: no film", err); return undefined; });
  films.set(name, loading);
  return loading;
}

const sheet = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w * SHARP, height: h * SHARP });
/** Lets the edges of the film run out into the still behind it. */
const softEdge = (() => {
  let made: HTMLCanvasElement | undefined;
  return () => {
    if (made) return made;
    made = sheet(FILMED.w, FILMED.h);
    const g = made.getContext("2d")!, { width: w, height: h } = made;
    for (const [dx, dy, a, b] of [[w, 0, 0.09, 0.09], [0, h, 0.05, 0.04]]) {
      const fade = g.createLinearGradient(0, 0, dx, dy);
      for (const [at, color] of [[0, "#0000"], [a, "#000"], [1 - b, "#000"], [1, "#0000"]] as const) fade.addColorStop(at, color);
      g.fillStyle = fade;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "destination-in";
    }
    return made;
  };
})();

/** On its way between two things, `a` before `b` in ORDER; x is 0 at a and 1 at b. */
interface Change { a: number; b: number; goal: 0 | 1; film: Reel; way: Way; since: number; x: number; seen: number }

/** One room under one lamp, and the thing in it that turns into the next. */
export class Room {
  private readonly g: CanvasRenderingContext2D;
  private readonly stage = sheet(FILMED.w, FILMED.h);
  private readonly calm = matchMedia("(prefers-reduced-motion: reduce)");
  private readonly give = new Give();
  private at = -1; // what stands there
  private asked = -1; // what should stand there
  private theme: ThemeMode = "dark";
  private change?: Change;
  private leaned = 0; // how far it has begun to come apart under a finger
  private leanTo?: number;
  private stay?: CanvasImageSource; // seen until the picture with other light or wear is there
  private landed = 9;
  private eye = { x: 0, y: 0, gx: 0, gy: 0 };
  private clock = 0;
  private last = 0;
  private frame = 0;
  private timer = 0;
  private seen = true;
  private mirror = 0;
  private readonly stops: Array<() => void> = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.g = canvas.getContext("2d")!;
    const size = new ResizeObserver(() => this.wake());
    size.observe(canvas);
    const sight = new IntersectionObserver(([entry]) => { this.seen = entry.isIntersecting; this.wake(); });
    sight.observe(canvas);
    const wake = () => this.wake();
    const look = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || this.calm.matches) return;
      this.eye.gx = (e.clientX / innerWidth) * 2 - 1;
      this.eye.gy = (e.clientY / innerHeight) * 2 - 1;
      this.wake();
    };
    document.addEventListener("visibilitychange", wake);
    this.calm.addEventListener("change", wake);
    window.addEventListener("pointermove", look, { passive: true });
    this.stops.push(() => size.disconnect(), () => sight.disconnect(), () => document.removeEventListener("visibilitychange", wake),
      () => this.calm.removeEventListener("change", wake), () => window.removeEventListener("pointermove", look));
  }

  stop(): void {
    this.stops.forEach((stop) => stop());
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    this.seen = false;
  }

  /** Light and wear as the settings say. What stands there turns into its worn self, or back. */
  used(light: number, wear: number): void {
    if (real.light === light && real.wear === wear) return;
    const before = this.at < 0 ? undefined : pictures.get(named(`${ORDER[this.at]}-${this.theme}`));
    const kept = [...pictures.keys()];
    real.light = light;
    real.wear = wear;
    if (this.at < 0) return;
    this.change = undefined;
    this.leanTo = undefined;
    this.at = this.asked;
    this.stay = before;
    void picture(`${ORDER[this.at]}-${this.theme}`).then(() => {
      if (real.light !== light || real.wear !== wear) return;
      this.stay = undefined;
      kept.forEach((name) => name !== named(name.split(" ")[0]) && pictures.delete(name));
      this.wake();
      this.prepare();
    });
  }

  /** How much the lacquer of the tray mirrors, 0 to 1. */
  polished(mirror: number): void {
    if (this.mirror === mirror) return;
    this.mirror = mirror;
    this.wake();
  }

  show(section: Section, theme: ThemeMode): void {
    const to = ORDER.indexOf(section);
    if (theme !== this.theme || this.at < 0) {
      const first = this.at < 0;
      const set = () => { this.theme = theme; this.change = undefined; this.at = this.asked; this.wake(); this.prepare(); };
      this.asked = to;
      const name = `${section}-${theme}`;
      if (pictures.has(named(name))) return set();
      if (first) this.theme = theme;
      // Light or wear may have been changed while it was loading: then it is loaded again as it is now
      const load = (): Promise<void> => picture(name).then(() => {
        if (this.asked !== to) return;
        if (pictures.has(named(name))) return set();
        return load();
      });
      void load();
      return;
    }
    if (to === this.asked) return this.give.hold(0);
    this.asked = to;
    this.go();
  }

  /** A finger on a tab: the thing gives way and begins to come apart towards what is asked for. */
  press(section: Section | null): void {
    if (this.calm.matches || this.at < 0) return;
    const to = section === null ? -1 : ORDER.indexOf(section);
    if (!this.change) {
      this.give.hold(to < 0 ? 0 : 0.7);
      this.leanTo = to < 0 || to === this.at ? undefined : to;
      if (this.leanTo !== undefined) void film(this.nameOf(this.at, this.leanTo)).then((f) => f?.warm(this.at < to ? 0 : f.length - 1, this.at < to ? 1 : -1));
    }
    this.wake();
  }

  private nameOf(i: number, k: number): string {
    return `${ORDER[Math.min(i, k)]}-${ORDER[Math.max(i, k)]}-${this.theme}`;
  }

  /** Loads what the next change may need, while nothing moves. */
  private prepare(): void {
    ORDER.forEach((name, i) => {
      if (i === this.at) return;
      void picture(`${name}-${this.theme}`);
      if (!this.calm.matches) void film(this.nameOf(this.at, i)).then((f) => {
        if (f && !this.change && i !== this.at) return f.warm(this.at < i ? 0 : f.length - 1, this.at < i ? 1 : -1);
      });
    });
  }

  private go(): void {
    const { change, asked } = this;
    if (change) {
      // One of the two: brake and turn round with the speed it has. A third: first to the nearer end, quickly.
      const goal = asked === change.a ? 0 : asked === change.b ? 1 : change.x < 0.5 ? 0 : 1;
      const third = asked !== change.a && asked !== change.b;
      if (goal !== change.goal || third) {
        change.way = arrival(change.x, goal, change.way.velocity(change.since), third ? 0.54 : 1.22);
        change.goal = goal;
        change.since = 0;
      }
      return this.wake();
    }
    const from = this.at, to = asked;
    if (from === to) return;
    const there = pictures.has(named(`${ORDER[to]}-${this.theme}`)) ? films.get(named(this.nameOf(from, to))) : undefined;
    if (this.calm.matches || !there || there instanceof Promise) {
      // Not loaded yet, or no motion wanted: the other thing is simply there.
      void Promise.all([picture(`${ORDER[to]}-${this.theme}`), this.calm.matches ? undefined : film(this.nameOf(from, to))]).then(([, f]) => {
        if (this.change || this.asked !== to) return this.change ? undefined : this.go();
        if (f && !this.calm.matches) return this.go();
        this.at = to;
        this.wake();
        this.prepare();
      });
      return;
    }
    const [a, b] = from < to ? [from, to] : [to, from], goal = from < to ? 1 : 0, x = goal ? this.leaned : 1 - this.leaned;
    this.change = { a, b, goal, film: there, way: arrival(x, goal, 0, 1.22), since: 0, x, seen: x };
    this.leaned = 0;
    this.leanTo = undefined;
    this.give.hold(-0.4);
    this.wake();
  }

  private wake(): void {
    clearTimeout(this.timer);
    this.timer = 0;
    if (!this.frame && this.seen && !document.hidden) this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    this.frame = 0;
    const dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0.016);
    this.last = now;
    this.clock += dt;
    this.landed += dt;
    const { change, eye } = this;
    if (change) {
      change.since += dt;
      change.seen = change.x;
      change.x = change.way.at(change.since);
      const end = change.film.length - 1;
      void change.film.ready(change.x * end, change.goal ? 1 : -1);
      if (change.since >= change.way.hits) {
        this.at = change.goal ? change.b : change.a;
        this.change = undefined;
        this.landed = 0;
        if (this.at === this.asked) { this.give.land(); this.prepare(); } else this.go();
      }
    }
    const lean = this.leanTo === undefined ? 0 : 0.045;
    this.leaned += (lean - this.leaned) * (1 - Math.exp(-dt * 30));
    if (Math.abs(lean - this.leaned) < 0.0005) this.leaned = lean;
    const ease = 1 - Math.exp(-dt * 7);
    eye.x += (eye.gx - eye.x) * ease;
    eye.y += (eye.gy - eye.y) * ease;
    const drifts = Math.hypot(eye.gx - eye.x, eye.gy - eye.y) > 0.004;
    const gives = this.give.tick(dt);
    this.draw();
    if (this.change || drifts || gives || this.leaned !== lean || this.landed < 0.3) this.wake();
    // At rest only the lamp breathes and dust hangs in its light, and for that a few pictures a second will do.
    else {
      this.last = 0;
      if ((this.theme === "dark" || real.light > 0) && !this.calm.matches && this.seen && !document.hidden) {
        this.timer = window.setTimeout(() => { this.clock += 0.075; this.wake(); }, 75);
      }
    }
  };

  private draw(): void {
    const { g, canvas, change } = this, still = (i: number) => pictures.get(named(`${ORDER[i]}-${this.theme}`)) ?? this.stay;
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, SHARP), here = still(this.at);
    if (!w || !h || !here) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    // What stands there, for tests; nothing while it changes
    const shows = change ? "" : ORDER[this.at];
    if (canvas.dataset.shows !== shows) canvas.dataset.shows = shows;
    // As large as the head of the list wants it, and a hair more: the picture moves with the eye, and no gap may open above it
    const scale = Math.max(1, (h + 3) / HIGH);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    const wide = w / scale, high = h / scale;
    const left = (wide - WIDE) / 2 - (wide < WIDE ? 6 : 0) - this.eye.x * 3.2, top = (high - HIGH) / 2 - this.eye.y * 1.4;
    g.save();
    g.translate(left, top);
    const leans = !change && this.leaned > 0.001 && this.leanTo !== undefined ? films.get(named(this.nameOf(this.at, this.leanTo))) : undefined;
    if (change) {
      const from = still(change.a)!, to = still(change.b)!, part = Math.min(1, Math.max(0, change.x));
      g.drawImage(from, 0, 0, WIDE, HIGH);
      g.globalAlpha = part * part * (3 - 2 * part);
      g.drawImage(to, 0, 0, WIDE, HIGH);
      g.globalAlpha = 1;
      this.filmed(change.film, change.seen, change.x);
    } else {
      g.drawImage(here, 0, 0, WIDE, HIGH);
      if (leans && !(leans instanceof Promise)) {
        const x = this.at < this.leanTo! ? this.leaned : 1 - this.leaned;
        this.filmed(leans, x, x);
      }
    }
    this.squeeze(this.give.body * 0.02);
    // While one thing becomes another there is nothing yet that could stand in the lacquer
    const whole = change ? Math.max(0, 1 - Math.min(change.x, 1 - change.x) * 7) : 1;
    if (this.mirror > 0 && whole > 0) mirrored(g, canvas, ORDER[change ? (change.x < 0.5 ? change.a : change.b) : this.at], this.mirror * whole);
    breathe(g, this.theme, real.light, this.clock, !this.calm.matches);
    if (this.theme === "dark" && !this.calm.matches) this.dim(Math.max(0, breath(this.clock) - 0.7 * Math.exp(-this.landed * 5)));
    g.restore();
    this.fade(wide, high, left);
  }

  private filmed(film: Reel, from: number, to: number): void {
    const s = this.stage.getContext("2d")!, { width, height } = this.stage, end = film.length - 1;
    const frames = film.between(from * end, to * end);
    if (!frames.length) return;
    s.globalCompositeOperation = "source-over";
    let sum = 0;
    for (const [frame, share] of frames) {
      sum += share;
      s.globalAlpha = share / sum;
      s.drawImage(frame, 0, 0, width, height);
    }
    s.globalAlpha = 1;
    s.globalCompositeOperation = "destination-in";
    s.drawImage(softEdge(), 0, 0);
    // Unless both sliders are at the same end, the stills are a little different from the ends of the film
    this.g.globalAlpha = real.light === real.wear && real.wear % 1 === 0 ? 1 : Math.min(1, Math.min(to, 1 - to) / 0.04 + 0.15);
    this.g.drawImage(this.stage, FILMED.x, FILMED.y, FILMED.w, FILMED.h);
    this.g.globalAlpha = 1;
  }

  /** Pressed together between its foot and its top. The wall above takes up the difference. */
  private squeeze(by: number): void {
    if (Math.abs(by) < 0.0005) return;
    const { g, canvas } = this, m = g.getTransform(), d = m.a, x = 168, w = 160, drop = TOP + (FOOT - TOP) * by;
    const copy = this.stage.getContext("2d")!, u = (y: number) => m.f + y * d;
    copy.globalCompositeOperation = "copy";
    copy.drawImage(canvas, m.e + x * d, u(0), w * d, FOOT * d, 0, 0, w * SHARP, FOOT * SHARP);
    copy.globalCompositeOperation = "source-over";
    g.drawImage(this.stage, 0, 0, w * SHARP, TOP * SHARP, x, 0, w, drop + 0.5);
    g.drawImage(this.stage, 0, TOP * SHARP, w * SHARP, (FOOT - TOP) * SHARP, x, drop, w, FOOT - drop);
  }

  /** The lamp gives less and comes back. Nothing is laid over the dark. */
  private dim(by: number): void {
    const { g } = this, tone = (x: number) => `rgb(${[0.85, 1, 1.18].map((c) => Math.round(255 * (1 - x * c))).join()})`;
    g.save();
    g.translate(178, 78);
    g.globalCompositeOperation = "multiply";
    const pool = g.createRadialGradient(0, 0, 0, 0, 0, 178);
    for (const [at, x] of [[0, 0.09], [0.5, 0.13], [0.8, 0.19], [1, 0]]) pool.addColorStop(at, tone(by * x));
    g.fillStyle = pool;
    g.fillRect(-178, -178, 356, 356);
    g.restore();
  }

  /** A picture up to its edges, but the table runs out into the desk below, and on a tablet the walls do too. */
  private fade(w: number, h: number, left: number): void {
    const { g } = this, side = 110, foot = 52, from = Math.max(0, left), to = Math.min(w, left + WIDE);
    const edge = (x0: number, y0: number, x1: number, y1: number, box: [number, number, number, number]) => {
      const f = g.createLinearGradient(x0, y0, x1, y1);
      f.addColorStop(0, "#000");
      f.addColorStop(0.4, "#000a");
      f.addColorStop(1, "#0000");
      g.fillStyle = f;
      g.fillRect(...box);
    };
    g.save();
    g.globalCompositeOperation = "destination-out";
    if (w > WIDE - 14) {
      edge(from, 0, from + side, 0, [from - 1, 0, side + 1, h]);
      edge(to, 0, to - side, 0, [to - side, 0, side + 1, h]);
    }
    edge(0, h, 0, h - foot, [0, h - foot, w, foot + 1]);
    g.restore();
  }
}
