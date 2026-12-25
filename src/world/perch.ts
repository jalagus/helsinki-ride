// The bird tower on Myllykallio as something to climb: its stairs, landing and platform, and the rails round them.
import type { Building } from './data';
import type { Terrain } from './terrain';

export const TOWER = 'Myllykallion lintutorni';
/** Side of the square between the feet, height of the platform above the highest foot, how far the legs lean in on the way there. */
export const WIDTH = 5.5, HIGH = 4.85, LEAN = 0.7, RAIL = 1.3;
const LANDING = 2.75;
/** The stairs climb outside the frame: along its back, then round the corner along its right side. From and to, the middle, half the width, heights. */
export const LOWER = { from: 0.75, to: 5.1, mid: -6.07, half: 0.5, h0: 0, h1: LANDING }, UPPER = { from: -4.5, to: -1.9, mid: 5.65, half: 0.52, h0: LANDING, h1: HIGH };
/** The landing at the corner, and the one beside the platform; the way onto the platform is between v0 and v1 of the latter. */
export const REST = { u0: 5.1, u1: 6.2, v0: -6.6, v1: -4.5 }, TOP = { u0: 4.7, u1: 6.2, v0: -1.95, v1: -0.72 };
const EDGE = LEAN, STEP = 0.6;

/** The feet at the ends of the front, which looks south-west over the open rock; read from the city's aerial picture. */
export const CORNER: [number, number] = [-811.2, -204.1], ALONG: [number, number] = [-807.68, -199.87];
const A = CORNER, B = ALONG;
const LEN = Math.hypot(B[0] - A[0], B[1] - A[1]), UX = (B[0] - A[0]) / LEN, UZ = (B[1] - A[1]) / LEN;
const within = (r: typeof REST, u: number, v: number) => u >= r.u0 && u <= r.u1 && v >= r.v0 && v <= r.v1;

export class Perch {
  /** Height the parts are measured from. */
  readonly y: number;
  constructor(b: Building, ground: Pick<Terrain, 'ground'>) { this.y = Math.max(...b.p.map(([x, z]) => ground.ground(x, z))); }

  /** Map position of a point of the tower: along it, and across it. */
  static at(u: number, v: number): [number, number] { return [A[0] + UX * u - UZ * v, A[1] + UZ * u + UX * v]; }
  private local(x: number, z: number): [number, number] { const dx = x - A[0], dz = z - A[1]; return [dx * UX + dz * UZ, -dx * UZ + dz * UX]; }

  covers(x: number, z: number) { const [u, v] = this.local(x, z); return u > 0 && u < REST.u1 && v < 0 && v > REST.v0; }

  /** What someone with feet at `y` stands on in the tower, if it is not the ground: the slope along its stairs, or with `treads` each of their boards. */
  floor(x: number, z: number, y: number, treads = false): number {
    const [u, v] = this.local(x, z); let best = -Infinity;
    if (u < 0 || u > REST.u1 || v > 0 || v < REST.v0) return best;
    const on = (h: number) => { if (this.y + h <= y + STEP && this.y + h > best) best = this.y + h; };
    for (const [s, along, across] of [[LOWER, u, v], [UPPER, v, u]] as const) { const t = (along - s.from) / (s.to - s.from); if (t >= 0 && t <= 1 && Math.abs(across - s.mid) <= s.half + 0.05) { const n = Math.round((s.h1 - s.h0) / 0.19); on(s.h0 + (s.h1 - s.h0) * (treads ? Math.round(t * n) / n : t)); } }
    if (within(REST, u, v)) on(LANDING);
    if (within(TOP, u, v) || (u > EDGE && u < WIDTH - EDGE && v < -EDGE && v > EDGE - WIDTH)) on(HIGH);
    return best;
  }

  /** What stops a body: ends of each piece, and the heights of the feet between which it does. */
  walls(): [number, number, number, number, number, number][] {
    const out: [number, number, number, number, number, number][] = [], add = (u0: number, v0: number, u1: number, v1: number, lo: number, hi: number) => { const [ax, az] = Perch.at(u0, v0), [bx, bz] = Perch.at(u1, v1); out.push([ax, az, bx, bz, this.y + lo, this.y + hi]); };
    const W = WIDTH, L = LOWER, U = UPPER, R = REST, a = EDGE + 0.04, b = W - a;
    // Braces close all four sides of the frame at the ground.
    for (const [u0, v0, u1, v1] of [[0, 0, W, 0], [W, 0, W, -W], [W, -W, 0, -W], [0, -W, 0, 0]]) add(u0, v0, u1, v1, -9, 2.5);
    for (const e of [-1, 1]) add(L.from + 0.15, L.mid + e * (L.half + 0.03), L.to, L.mid + e * (L.half + 0.03), -9, LANDING - 0.1);
    add(L.to - 0.05, R.v0, L.to - 0.05, L.mid + L.half, -9, 1.4);
    // Round the corner landing, up beside the second flight and round the upper landing.
    add(R.u1, R.v0, R.u1, R.v1, 2, 4.6); add(R.u0, R.v0, R.u1, R.v0, 2, 4.6); add(R.u0, L.mid + L.half + 0.03, R.u0, R.v1, 2, 4.6);
    for (const u of [R.u0 - 0.02, R.u1 + 0.02]) add(u, U.from, u, U.to, 2.4, 9);
    add(TOP.u1, TOP.v0, TOP.u1, TOP.v1, 4, 9); add(b, TOP.v1, TOP.u1, TOP.v1, 4, 9); add(b, TOP.v0, R.u0, TOP.v0, 4, 9);
    for (const [u0, v0, u1, v1] of [[a, -a, b, -a], [b, TOP.v0, b, -b], [b, -b, a, -b], [a, -b, a, -a]]) add(u0, v0, u1, v1, 4.2, 9);
    return out;
  }
}
