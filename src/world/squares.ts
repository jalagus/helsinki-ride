// Long lists of things with a place, looked up by square: the world is far too wide to go through all of them.
import { squareOf } from './nearWays';

/** The edges of what lies in the world: from x0, z0 to x1, z1. */
export interface Box { x0: number; z0: number; x1: number; z1: number }
export const boxOf = (o: readonly (readonly (number | string)[])[]): Box => { const b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }; for (const p of o) { const x = p[0] as number, z = p[1] as number; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.z0 = Math.min(b.z0, z); b.z1 = Math.max(b.z1, z); } return b; };

export class Squares<T> {
  private at = new Map<number, number[]>(); private boxes: Box[];
  constructor(readonly all: readonly T[], box: (t: T) => Box, private side = 200) {
    this.boxes = all.map(box);
    this.boxes.forEach((b, n) => this.over(b, (k) => { const l = this.at.get(k); if (l) l.push(n); else this.at.set(k, [n]); }));
  }
  private over({ x0, z0, x1, z1 }: Box, f: (k: number) => void) { const s = this.side; for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) f(squareOf(i, j)); }
  /** What reaches into a rectangle, in the order of the list. */
  in(q: Box): T[] {
    const out = new Set<number>(); this.over(q, (k) => { for (const n of this.at.get(k) ?? []) { const b = this.boxes[n]; if (b.x0 <= q.x1 && b.x1 >= q.x0 && b.z0 <= q.z1 && b.z1 >= q.z0) out.add(n); } });
    return [...out].sort((a, b) => a - b).map((n) => this.all[n]);
  }
}

/** The part of an outline inside a rectangle. Where it leaves and comes back, the line runs along the edge. */
export function clipped(ring: readonly (readonly [number, number])[], { x0, z0, x1, z1 }: Box): [number, number][] {
  let p = ring as readonly (readonly number[])[];
  for (const [k, at, sign] of [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]] as const) {
    const out: number[][] = [], h = 1 - k; p.forEach((b, i) => {
      const a = p[(i + p.length - 1) % p.length], da = (a[k] - at) * sign, db = (b[k] - at) * sign;
      if (da < 0 !== db < 0) { const t = da / (da - db), q = [0, 0]; q[k] = at; q[h] = a[h] + (b[h] - a[h]) * t; out.push(q); } if (db >= 0) out.push(b as number[]);
    }); p = out; if (!p.length) return [];
  }
  return p as [number, number][];
}
