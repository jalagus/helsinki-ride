// The bird tower on Myllykallio as something to climb: its stairs, landing and platform, and the rails round them.
import type { Building } from './data';
import type { Terrain } from './terrain';

export const TOWER = 'Myllykallion lintutorni';
/** Side of the square between the feet, height of the platform, how far the legs lean in on the way up. */
export const WIDTH = 5.5, HIGH = 6.2, LEAN = 0.75;
const LANDING = 3.3, HALF = 0.55; // height of the landing, half the width of the stairs
/** Stairs: from and to along the tower, the middle across it, heights at both ends. */
export const LOWER = { u0: 0.9, u1: 4.1, v: -1.35, h0: 0, h1: LANDING }, UPPER = { u0: 4.1, u1: 1.5, v: -2.5, h0: LANDING, h1: HIGH };
export const REST = { u0: 4.1, u1: 5.05, v0: -3.05, v1: -0.8 };
/** The opening in the platform that the upper stairs come through. */
export const HOLE = { u0: 1.5, u1: 3.5, v0: -3.05, v1: -1.95 };
const EDGE = 0.62, STEP = 0.6;

/** The corner by the path, and the next one along the side with the way in. */
export const CORNER: [number, number] = [-806.02, -206.6], ALONG: [number, number] = [-810.44, -203.06];
const A = CORNER, B = ALONG;
const LEN = Math.hypot(B[0] - A[0], B[1] - A[1]), UX = (B[0] - A[0]) / LEN, UZ = (B[1] - A[1]) / LEN;

export class Perch {
  /** Height the parts are measured from. */
  readonly y: number;
  constructor(b: Building, ground: Pick<Terrain, 'ground'>) { this.y = Math.max(...b.p.map(([x, z]) => ground.ground(x, z))); }

  /** Map position of a point of the tower: along it, and across it. */
  static at(u: number, v: number): [number, number] { return [A[0] + UX * u - UZ * v, A[1] + UZ * u + UX * v]; }
  private local(x: number, z: number): [number, number] { const dx = x - A[0], dz = z - A[1]; return [dx * UX + dz * UZ, -dx * UZ + dz * UX]; }

  covers(x: number, z: number) { const [u, v] = this.local(x, z); return u > 0 && u < WIDTH && v < 0 && v > -WIDTH; }

  /** What someone with feet at `y` stands on in the tower, if it is not the ground. */
  floor(x: number, z: number, y: number): number {
    const [u, v] = this.local(x, z); let best = -Infinity;
    if (u < 0 || u > WIDTH || v > 0 || v < -WIDTH) return best;
    const on = (h: number) => { if (this.y + h <= y + STEP && this.y + h > best) best = this.y + h; };
    for (const s of [LOWER, UPPER]) { const t = (u - s.u0) / (s.u1 - s.u0); if (t >= 0 && t <= 1 && Math.abs(v - s.v) <= HALF) on(s.h0 + (s.h1 - s.h0) * t); }
    if (u >= REST.u0 && u <= REST.u1 && v >= REST.v0 && v <= REST.v1) on(LANDING);
    const open = u > HOLE.u0 && u < HOLE.u1 && v > HOLE.v0 && v < HOLE.v1;
    if (!open && u > EDGE && u < WIDTH - EDGE && v < -EDGE && v > EDGE - WIDTH) on(HIGH);
    return best;
  }

  /** What stops a body: ends of each piece, and the heights of the feet between which it does. */
  walls(): [number, number, number, number, number, number][] {
    const out: [number, number, number, number, number, number][] = [], add = (u0: number, v0: number, u1: number, v1: number, lo: number, hi: number) => { const [ax, az] = Perch.at(u0, v0), [bx, bz] = Perch.at(u1, v1); out.push([ax, az, bx, bz, this.y + lo, this.y + hi]); };
    const W = WIDTH, side = HALF + 0.03;
    // Braces close three sides at the ground; the fourth is the way in, between two legs.
    for (const [u0, v0, u1, v1] of [[W, 0, W, -W], [W, -W, 0, -W], [0, -W, 0, 0], [0, 0, 0.15, 0], [W - 0.15, 0, W, 0]]) add(u0, v0, u1, v1, -9, 2.6);
    for (const e of [-side, side]) add(LOWER.u0 + 0.15, LOWER.v + e, LOWER.u1, LOWER.v + e, -9, LANDING - 0.1);
    add(LOWER.u1 - 0.05, LOWER.v - side, LOWER.u1 - 0.05, LOWER.v + side, -9, 1.6);
    add(REST.u1, REST.v0, REST.u1, REST.v1, 2.2, 5); add(REST.u0 - 0.2, REST.v1 + 0.03, REST.u1, REST.v1 + 0.03, 2.2, 5); add(REST.u0, REST.v0 - 0.03, REST.u1, REST.v0 - 0.03, 2.2, 5);
    for (const e of [-side, side]) add(UPPER.u0, UPPER.v + e, UPPER.u1, UPPER.v + e, LANDING + 0.15, 9);
    add(HOLE.u1, HOLE.v0, HOLE.u1, HOLE.v1, HIGH - 0.3, 9);
    const a = LEAN, b = W - LEAN; for (const [u0, v0, u1, v1] of [[a, -a, b, -a], [b, -a, b, -b], [b, -b, a, -b], [a, -b, a, -a]]) add(u0, v0, u1, v1, HIGH - 0.6, 9);
    return out;
  }
}
