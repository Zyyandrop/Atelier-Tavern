/** Springs and the eye of the viewer, after our own MIT work "living interfaces". */
const TAU = Math.PI * 2;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** A spring whose answer is known for every moment, so that answers to several pushes add up. */
function swing(response: number, damping: number) {
  const pace = TAU / response, turn = pace * Math.sqrt(1 - damping * damping);
  const raw = (t: number) => Math.exp(-damping * pace * t) * Math.sin(turn * t);
  const top = raw(Math.acos(damping) / turn);
  return {
    step: (t: number) => t <= 0 ? 0 : 1 - Math.exp(-damping * pace * t) * (Math.cos(turn * t) + (damping * pace / turn) * Math.sin(turn * t)),
    kick: (t: number) => (t <= 0 ? 0 : raw(t) / top),
  };
}
const LEAN = swing(0.16, 0.8), BLOW = swing(0.24, 0.5);

/** What a finger and the ground do to the thing: pressed while held, and a blow when it comes down. */
export class Give {
  private now = 0;
  private held = 0;
  private lasting = 0;
  private pushes: Array<{ at: number; size: number; stays: boolean }> = [];

  hold(size: number): void {
    if (size === this.held) return;
    this.pushes.push({ at: this.now, size: size - this.held, stays: true });
    this.held = size;
  }
  land(size: number): void {
    this.pushes.push({ at: this.now, size, stays: false });
  }
  /** True as long as something still moves. */
  tick(dt: number): boolean {
    this.now += dt;
    this.pushes = this.pushes.filter((p) => {
      if (this.now - p.at < 0.8) return true;
      if (p.stays) this.lasting += p.size;
      return false;
    });
    return this.pushes.length > 0;
  }
  get value(): number {
    return this.pushes.reduce((sum, p) => sum + p.size * (p.stays ? LEAN.step : BLOW.kick)(this.now - p.at), this.lasting);
  }
}

/**
 * From where somebody looks through the screen, -1 to 1 to the right and up. A
 * phone turns it, on a desk the mouse does. A pose that is held becomes the new
 * straight ahead.
 */
export class Gaze {
  x = 0;
  y = 0;
  private goalX = 0;
  private goalY = 0;
  private vx = 0;
  private vy = 0;
  private held = false;

  turn(upright: number, across: number): void {
    this.held = false;
    let x = this.goalX - upright / 0.42, y = this.goalY + across / 0.42;
    const far = Math.hypot(x, y);
    if (far > 1) { x /= far; y /= far; }
    this.goalX = x;
    this.goalY = y;
  }
  follow(x: number, y: number): void {
    const soft = (v: number) => Math.sin((clamp(v, -1, 1) * Math.PI) / 2) * 0.85;
    this.held = true;
    this.goalX = soft(x);
    this.goalY = soft(y);
  }
  /** True as long as the eye still moves. */
  tick(dt: number): boolean {
    if (!this.held) {
      const keep = Math.exp(-dt / 5);
      this.goalX *= keep;
      this.goalY *= keep;
    }
    const pull = this.held ? 60 : 190, drag = 2 * Math.sqrt(pull) * (this.held ? 1 : 0.8);
    for (let left = Math.min(dt, 0.1); left > 0; left -= 0.008) {
      const h = Math.min(left, 0.008);
      this.vx += ((this.goalX - this.x) * pull - this.vx * drag) * h;
      this.vy += ((this.goalY - this.y) * pull - this.vy * drag) * h;
      this.x += this.vx * h;
      this.y += this.vy * h;
    }
    if (Math.hypot(this.goalX - this.x, this.goalY - this.y) > 0.002 || Math.hypot(this.vx, this.vy) > 0.012) return true;
    this.vx = this.vy = 0;
    return false;
  }
}

/** Tells the gaze about the mouse, or about the turns of a phone where they come unasked. Returns a stop. */
export function watchViewer(gaze: Gaze, wake: () => void): () => void {
  if (window.matchMedia("(pointer: fine)").matches) {
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      gaze.follow((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
      wake();
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }
  // Where a phone asks first, the scene goes without: it is not worth a question.
  const Motion = window.DeviceMotionEvent as (typeof DeviceMotionEvent & { requestPermission?: unknown }) | undefined;
  if (!Motion || typeof Motion.requestPermission === "function") return () => {};
  const turned = ({ rotationRate: rate, interval }: DeviceMotionEvent) => {
    if (!rate) return;
    const x = rate.alpha ?? 0, y = rate.beta ?? 0;
    const angle = ((screen.orientation?.angle ?? 0) + 360) % 360;
    const [upright, across] = angle === 90 ? [x, -y] : angle === 180 ? [-y, -x] : angle === 270 ? [-x, y] : [y, x];
    const rad = Math.PI / 180;
    if (Math.hypot(upright, across) * rad < 0.012) return;
    // Milliseconds by the book, seconds in some browsers
    const dt = clamp(interval > 1 ? interval / 1000 : interval, 0, 0.1);
    gaze.turn(upright * rad * dt, across * rad * dt);
    wake();
  };
  window.addEventListener("devicemotion", turned);
  return () => window.removeEventListener("devicemotion", turned);
}
