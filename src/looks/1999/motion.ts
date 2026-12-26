// Springs with a known answer for every moment, so that a change can be turned
// round at any time without a jump. From our own living-interfaces (MIT).

/** One push of a spring: `step` goes from 0 to 1, `kick` gives way by 1 and comes back. */
function swing(response: number, damping: number) {
  const pace = (Math.PI * 2) / response, turn = pace * Math.sqrt(1 - damping * damping);
  const raw = (t: number) => Math.exp(-damping * pace * t) * Math.sin(turn * t);
  const top = raw(Math.acos(damping) / turn);
  return {
    step: (t: number) => t <= 0 ? 0 : 1 - Math.exp(-damping * pace * t) * (Math.cos(turn * t) + ((damping * pace) / turn) * Math.sin(turn * t)),
    kick: (t: number) => (t <= 0 ? 0 : raw(t) / top),
  };
}

export interface Way { hits: number; at: (t: number) => number; velocity: (t: number) => number }

/** Pulled by a spring and stopped where it hits: off with a tug, still moving when it lands. */
export function arrival(from: number, to: number, velocity: number, duration: number, bounce = 0.3): Way {
  const damping = 1 - bounce, pace = (Math.PI * 2) / duration, turn = pace * Math.sqrt(1 - damping * damping);
  const a = from - to, b = (velocity + damping * pace * a) / turn;
  let phase = Math.atan2(-a, b);
  while (phase <= 1e-9) phase += Math.PI;
  while (phase > Math.PI + 1e-9) phase -= Math.PI;
  const hits = a === 0 && velocity === 0 ? 0 : phase / turn;
  const wave = (t: number) => [Math.exp(-damping * pace * t), Math.cos(turn * t), Math.sin(turn * t)] as const;
  return {
    hits,
    at: (t) => { const [f, c, s] = wave(t); return t >= hits ? to : t <= 0 ? from : to + f * (a * c + b * s); },
    velocity: (t) => {
      if (t >= hits) return 0;
      const [f, c, s] = wave(Math.max(0, t));
      return f * ((b * turn - damping * pace * a) * c - (a * turn + damping * pace * b) * s);
    },
  };
}

const lean = swing(0.18, 0.78), blow = swing(0.27, 0.5);

/** What a hand and the ground do to a thing: it gives under a finger, and takes a blow when it lands. */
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
  land(): void {
    this.hold(0);
    this.pushes.push({ at: this.now, size: 1, stays: false });
  }
  /** True as long as something still moves. */
  tick(dt: number): boolean {
    this.now += dt;
    this.pushes = this.pushes.filter((p) => {
      if (this.now - p.at < 1) return true;
      if (p.stays) this.lasting += p.size;
      return false;
    });
    return this.pushes.length > 0;
  }
  get body(): number {
    return this.pushes.reduce((sum, p) => sum + p.size * (p.stays ? lean.step(this.now - p.at) : blow.kick(this.now - p.at)), this.lasting);
  }
}

/** How much a lamp holds back, 0 to 1: calm breaths, never two alike. */
export const breath = (s: number): number =>
  (0.5 - 0.5 * Math.cos((Math.PI * 2 * s) / 7.6)) * (0.8 + 0.2 * Math.sin((Math.PI * 2 * s) / 31));
