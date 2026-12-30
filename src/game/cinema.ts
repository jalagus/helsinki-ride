// The camera behind the main menu: a run of slow film shots of the rider at the chosen place, with a fade between them.
import type { World } from '../world/data';
import type { Obstacles } from '../world/obstacles';
import type { Terrain } from '../world/terrain';

/** Whoever is filmed: on the bike, or walking. */
export interface Star { x: number; y: number; z: number; heading: number; speed: number; foresee(t: number): { x: number; z: number } }

export interface Shot { eye: [number, number, number]; look: [number, number, number]; fov: number; /** Metres to what is sharp, and how strongly the rest blurs. */ focus: number; blur: number }
/** Where a shot is, `t` seconds in, with the rider at (x, y, z) heading `h`; `k` is the side of the road, 1 left or -1 right, or for the high shot the direction it is seen from. */
type Take = (t: number, r: { x: number; y: number; z: number; h: number }, k: number, start: { x: number; y: number; z: number; h: number }) => Omit<Shot, 'focus' | 'blur'> & { blur: number };

export const LASTS = 11, FADE = 0.7; // seconds
const at = (r: { x: number; y: number; z: number; h: number }, ahead: number, left: number, up: number): [number, number, number] => { const s = Math.sin(r.h), c = Math.cos(r.h); return [r.x + s * ahead + c * left, r.y + up, r.z + c * ahead - s * left]; };
const ease = (t: number) => { const u = Math.max(0, Math.min(1, t / LASTS)); return u * u * (3 - 2 * u); };

const TAKES: Record<string, Take> = {
  /** Low in front, backing away from the rider. */
  front: (t, r, k) => ({ eye: at(r, 5.6 + ease(t) * 1.2, k * (1.9 - ease(t) * 0.7), 0.95), look: at(r, 0, 0, 0.82), fov: 36, blur: 1 }),
  /** Alongside, sliding from the back wheel to the front. */
  beside: (t, r, k) => ({ eye: at(r, -1.6 + ease(t) * 3.6, k * 4.8, 0.85), look: at(r, 0.1, 0, 0.7), fov: 36, blur: 0.9 }),
  /** Rising from behind until the place opens up. */
  crane: (t, r, k) => ({ eye: at(r, -7 - ease(t) * 9, k * (1 + ease(t) * 3), 2.4 + ease(t) * 8), look: at(r, 3 + ease(t), 0, 0), fov: 48, blur: 0.12 }),
  /** Standing by the road while the rider comes past. */
  roadside: (_t, r, k, s) => ({ eye: at(s, 34, k * 4.2, 0.9), look: at(r, 0, 0, 0.95), fov: 27, blur: 1 }),
  /** From high up, drifting round the place, but near enough to find the rider in it. */
  above: (t, r, k, s) => { const a = k + t * 0.016, far = 56; return { eye: [s.x + Math.sin(a) * far, s.y + 33 - ease(t) * 5, s.z + Math.cos(a) * far], look: [s.x + (r.x - s.x) * 0.7, s.y + 1.5, s.z + (r.z - s.z) * 0.7], fov: 37, blur: 0 }; },
};
export const ORDER = ['front', 'crane', 'beside', 'above', 'roadside'] as const;
/** The same for someone on foot: closer, at the height of the eyes, and slower. */
const ON_FOOT: Record<string, Take> = {
  front: (t, r, k) => ({ eye: at(r, 4.4 + ease(t) * 0.5, k * (2.6 - ease(t) * 0.7), 1.35), look: at(r, 0, 0, 0.78), fov: 40, blur: 0.9 }),
  crane: (t, r, k) => ({ eye: at(r, -4.6 - ease(t) * 4.5, k * (1.3 + ease(t) * 1.6), 1.7 + ease(t) * 2.6), look: at(r, 3, 0, 0.1), fov: 46, blur: 0.1 }),
  /** Close to the sand behind the heels, where the prints are. */
  prints: (t, r, k) => ({ eye: at(r, -3.6 - ease(t) * 0.8, k * (1.1 - ease(t) * 0.3), 0.75 + ease(t) * 0.4), look: at(r, 1.5, 0, 0.42), fov: 48, blur: 0.5 }),
  beside: (t, r, k) => ({ eye: at(r, -0.9 + ease(t) * 1.9, k * 4.6, 1.5), look: at(r, 0.1, 0, 0.72), fov: 38, blur: 0.8 }),
  above: TAKES.above,
  roadside: (_t, r, k, s) => ({ eye: at(s, 17, k * 2.6, 1.15), look: at(r, 0, 0, 0.75), fov: 27, blur: 0.9 }),
};
const FOOT_ORDER = ['crane', 'front', 'prints', 'beside', 'above', 'roadside'] as const;

/** Someone else about: where, how fast, and how wide. */
export interface Passer { x: number; z: number; heading: number; v: number; r: number }
/** The crown of a tree: middle, radius, and where the leaves begin and end. */
export type Crown = [x: number, z: number, r: number, low: number, high: number];
/** The crowns that might hang between the camera and the rider. */
export function crowns(world: Pick<World, 'trees'>, terrain: Pick<Terrain, 'ground'>): Crown[] {
  return world.trees.map(([x, z, kind, tall, wide]) => { const y = terrain.ground(x, z), bush = kind === 'bush'; return [x, z, Math.max(0.6, (wide ?? tall * 0.2) * 0.9), y + (bush ? 0 : kind === 'spruce' ? tall * 0.08 : tall * 0.3), y + tall]; });
}

export class Cinema {
  t = 0; private end = LASTS;
  private takes = TAKES; private n = -1; private take = 'above'; private side = 1; private start = { x: 0, y: 0, z: 0, h: 0 };

  private others: Passer[] = [];
  private leaves = new Map<string, Crown[]>();
  /** `trees` tells the crowns round a place, whenever a shot begins there. */
  constructor(private terrain: Pick<Terrain, 'ground' | 'ride' | 'wet'>, private walls: Pick<Obstacles, 'sight' | 'push' | 'indoors'>, private trees?: (x: number, z: number) => Crown[]) {}
  private gather(x: number, z: number) {
    const trees = this.trees?.(x, z); if (!trees) return; this.leaves.clear();
    for (const c of trees) for (let i = Math.floor((c[0] - c[2]) / 8); i <= Math.floor((c[0] + c[2]) / 8); i++) for (let j = Math.floor((c[1] - c[2]) / 8); j <= Math.floor((c[1] + c[2]) / 8); j++) { const k = `${i},${j}`, l = this.leaves.get(k); if (l) l.push(c); else this.leaves.set(k, [c]); }
  }
  /** Metres of leaves between two places: crowns are taken as egg-shaped. */
  private foliage(a: readonly number[], b: readonly number[]): number {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.4); let deep = 0;
    for (let k = 0; k <= n; k++) { const f = k / n, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, z = a[2] + (b[2] - a[2]) * f; if (this.leaves.get(`${Math.floor(x / 8)},${Math.floor(z / 8)}`)?.some(([u, v, r, lo, hi]) => ((x - u) ** 2 + (z - v) ** 2) / (r * r) + ((y - (lo + hi) / 2) / ((hi - lo) / 2)) ** 2 < 1)) deep += 0.4; }
    return deep;
  }

  /** Begin the next shot, or the first one again. The rider must be in place already. */
  cut(r: Star, sun: { x: number; z: number }, first = false, foot = false, others: Passer[] = []) {
    this.others = others; this.gather(r.x, r.z);
    this.takes = foot ? ON_FOOT : TAKES; const order: readonly string[] = foot ? FOOT_ORDER : ORDER;
    this.t = 0; this.end = LASTS; this.n = first ? 0 : this.n + 1; this.start = { x: r.x, y: r.y, z: r.z, h: r.heading };
    // The next take in turn that sees the rider all the way, from whichever side is clearer.
    for (let i = 0; i < order.length; i++) for (const side of foot ? [-1, 1] : [1, -1]) {
      const name = order[(this.n + i) % order.length]; if (name === 'above' ? this.lookout(sun).hidden : !this.clear(name, side, r)) continue;
      this.take = name; this.side = name === 'above' ? this.lookout(sun).a : side; this.n += i; return;
    }
    this.take = 'above'; this.side = this.lookout(sun).a;
  }

  /** The direction to see the place from: no house in front if that can be, few beyond, and the sun not in the lens. The line of sight sinks by about one in two, so a house within 40 m of the rider hides them. */
  private lookout(sun: { x: number; z: number }) {
    let best = 0, top = -99, hidden = true;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * 2 * Math.PI, x = Math.sin(a), z = Math.cos(a), s = this.start; let houses = 0, near = 0; for (let d = 3; d < 66; d += 3) if (this.walls.indoors(s.x + x * d, s.z + z * d)) { if (d > 40) houses++; else near++; }
      if (this.leaves.size) houses += this.foliage([s.x + x * 56, s.y + 30, s.z + z * 56], [s.x, s.y + 1.2, s.z]) * 0.5; // crowns hide them as well
      const score = -near * 4 - houses * 0.25 + 0.6 * (x * sun.x + z * sun.z) + 0.3 * Math.cos(a - s.h - 2.6); if (score > top) { top = score; best = a; hidden = near > 0; }
    }
    return { a: best, hidden };
  }

  private clear(name: string, side: number, r: Star): boolean {
    const out = { x: 0, z: 0 }; let hidden = 0;
    for (let k = 0; k <= 48; k++) {
      const t = (LASTS * k) / 48;
      const p = r.foresee(t), q = r.foresee(t + 0.3), h = r.speed > 0.5 ? Math.atan2(q.x - p.x, q.z - p.z) : r.heading, me = { x: p.x, y: this.terrain.ride(p.x, p.z, this.start.y), z: p.z, h };
      const { eye, look } = this.takes[name](t, me, side, this.start);
      if (this.terrain.ground(eye[0], eye[2]) > eye[1] - 0.35 || this.walls.push(eye[0], eye[2], 0.7, out, eye[1])) return false;
      // Nobody else may walk or drive through the picture close by.
      if (this.others.some((o) => { const ox = o.x + Math.sin(o.heading) * o.v * t - eye[0], oz = o.z + Math.cos(o.heading) * o.v * t - eye[2], d = Math.hypot(look[0] - eye[0], look[2] - eye[2]) || 1, on = (ox * (look[0] - eye[0]) + oz * (look[2] - eye[2])) / d, off = Math.abs(ox * (look[2] - eye[2]) - oz * (look[0] - eye[0])) / d; return Math.hypot(ox, oz) < o.r + 0.8 || (on > 0 && on < Math.min(4, d - 0.6) && off < o.r + on * 0.75); })) return false;
      if (k % 3) continue;
      if (this.walls.sight(look[0], look[2], eye[0], eye[2], 0.3) < 1) return false;
      // Leaves may brush past, but not fill the picture.
      if (this.leaves.size && (this.foliage(eye, [eye[0] + (look[0] - eye[0]) * 0.02, eye[1], eye[2] + (look[2] - eye[2]) * 0.02]) > 0 || this.foliage(eye, look) > 0.9) && ++hidden > 3) return false;
    }
    return true;
  }

  /** How dark the picture is, 0 to 1: every shot fades in and out. */
  get dark() { return 1 - Math.min(1, this.t / FADE, Math.max(0, this.end - this.t) / FADE); }
  get over() { return this.t >= this.end; }

  /** Fade out from here, from however bright it is by now. */
  leave() { this.end = Math.min(this.end, this.t + Math.min(FADE, this.t)); }

  /** Somebody comes at the camera after all, for they turn and brake as they like: fade out before they are there. */
  mind(others: Passer[]) {
    if (this.take === 'above') return; const [x, , z] = this.eye;
    for (const o of others) for (const s of [0, 0.4, 0.8, 1.1]) if (Math.hypot(o.x + Math.sin(o.heading) * o.v * s - x, o.z + Math.cos(o.heading) * o.v * s - z) < o.r + 0.8) return this.leave();
  }
  private eye: Shot['eye'] = [1e9, 0, 1e9];

  shot(dt: number, r: { x: number; y: number; z: number; heading: number }): Shot {
    this.t += dt;
    const s = this.takes[this.take](this.t, { x: r.x, y: r.y, z: r.z, h: r.heading }, this.side, this.start), [ex, ey, ez] = s.eye, [lx, ly, lz] = s.look;
    // Held by a careful hand, not a machine.
    const sway = 0.012, eye: Shot['eye'] = [ex + sway * Math.sin(this.t * 0.9), ey + sway * Math.sin(this.t * 1.3 + 1), ez + sway * Math.sin(this.t * 0.7 + 2)], far = Math.hypot(lx - ex, ly - ey, lz - ez);
    // The menu stands on the left, so the rider belongs right of the middle.
    const wide = Math.tan((s.fov * Math.PI) / 360) * 1.78, off = far * wide * (this.take === 'above' ? 0.15 : 0.34), nx = (lz - ez) / Math.hypot(lx - ex, lz - ez), nz = -(lx - ex) / Math.hypot(lx - ex, lz - ez);
    this.eye = eye;
    return { eye, look: [lx + nx * off, ly, lz + nz * off], fov: s.fov, focus: far, blur: s.blur };
  }
}
