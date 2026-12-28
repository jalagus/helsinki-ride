// A bank of fog where two areas meet (on a bridge or not), while the far side is not there yet: the player goes on through it for as long as the next area takes, with no loading screen.
// It thickens before the line between the areas. Just before the line a denser wisp hides everything for a moment, and in it the player is set back to a place they came by a little earlier, on the same way.
import type { Gate } from '../world/brink';

export interface Spot { x: number; y: number; z: number; heading: number }
/** Metres before the line at which it begins and is full; how far one is set back at most; how far from the line it can still be met once it is there. */
const FROM = 45, FULL = 12, BACK = 70, HOLDS = 130;
/** Metres past the line at which the player is set back in any case: a map may end 15 m behind it. */
const LAST = 5;
/** Metres to the side of the nearest way over at which it still counts: they stand a metre apart. */
const BESIDE = 5;

export class FogBank {
  /** How thick it is, and how far the wisp has closed, 0 to 1. */
  thick = 0; wisp = 0;
  private trail: Spot[] = []; private held = false;
  /** Is anyone in it? */
  get there() { return this.thick > 0 || this.wisp > 0; }

  /** `next` is the nearest place on a seam whose far side is missing, or null. Returns where to set the player back to, when it is time. */
  update(dt: number, at: Spot & { speed: number }, next: Gate | null): Spot | null {
    const t = this.trail, last = t[t.length - 1], moved = last ? Math.hypot(at.x - last.x, at.z - last.z) : Infinity;
    if (moved > 6) t.length = 0; if (moved >= 1) { t.push({ x: at.x, y: at.y, z: at.z, heading: at.heading }); if (t.length > BACK * 1.5) t.shift(); }
    let want = 0, close = false, past = -Infinity;
    if (next) {
      const dx = at.x - next.at[0], dz = at.z - next.at[1], [u, v] = next.out, aside = Math.abs(dx * v - dz * u), out = Math.sin(at.heading) * u + Math.cos(at.heading) * v; past = dx * u + dz * v;
      if (out < -0.2 || Math.hypot(dx, dz) > HOLDS) this.held = false;
      else if (aside < BESIDE) { const k = Math.max(0, Math.min(1, (FROM + past) / (FROM - FULL))); want = k * k * (3 - 2 * k); close = out > 0.2 && past > -(0.6 + at.speed * 0.5); }
      if (this.held) want = 1;
    } else this.held = false;
    this.thick = want > this.thick ? Math.min(want, this.thick + dt / 1.5) : Math.max(want, this.thick - dt / 4);
    this.wisp = close ? Math.min(1, this.wisp + dt / 0.4) : Math.max(0, this.wisp - dt / 0.9);
    if (!close || past < 0 || (this.wisp < 1 && past < LAST)) return null;
    // Back along the way the player came by themselves: there is room there, and it leads here again.
    let far = 0, i = t.length - 1; for (; i > 0 && far < BACK; i--) far += Math.hypot(t[i].x - t[i - 1].x, t[i].z - t[i - 1].z);
    const to = t[i]; this.trail = [to]; this.held = true; this.wisp = this.thick = 1; return to;
  }
}
