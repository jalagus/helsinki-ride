// Ways by the squares they run through. The world has tens of thousands of them, so nobody who wants to know what is near a place goes through them all.
import type { Edge } from './data';

const SIDE = 64, STEP = SIDE / 2; // metres of a square, and between the points of a way that are looked at
export const squareOf = (i: number, j: number) => i * 65536 + j; // the same for no two squares within 32768 of the middle

export class NearWays {
  private at = new Map<number, number[]>(); private x0 = Infinity; private z0 = Infinity; private x1 = -Infinity; private z1 = -Infinity;
  constructor(readonly edges: readonly Pick<Edge, 'p'>[]) {
    edges.forEach(({ p }, e) => {
      let was = NaN; const mark = (x: number, z: number) => { const k = squareOf(Math.floor(x / SIDE), Math.floor(z / SIDE)); if (k === was) return; was = k; const l = this.at.get(k); if (!l) this.at.set(k, [e]); else if (l[l.length - 1] !== e) l.push(e); };
      for (let i = 0; i < p.length; i++) {
        const [x, z] = p[i]; if (i) { const [u, v] = p[i - 1], n = Math.ceil(Math.hypot(x - u, z - v) / STEP); for (let k = 1; k < n; k++) mark(u + ((x - u) * k) / n, v + ((z - v) * k) / n); }
        mark(x, z); this.x0 = Math.min(this.x0, x); this.x1 = Math.max(this.x1, x); this.z0 = Math.min(this.z0, z); this.z1 = Math.max(this.z1, z);
      }
    });
  }
  /** The numbers of all ways that may come into a rectangle, from the lowest up. */
  in(x0: number, z0: number, x1: number, z1: number): number[] {
    // Points of a way lie half a square apart, so it may cut a corner of a square unseen: one more square all round.
    const i0 = Math.floor(x0 / SIDE) - 1, i1 = Math.floor(x1 / SIDE) + 1, j0 = Math.floor(z0 / SIDE) - 1, j1 = Math.floor(z1 / SIDE) + 1; if ((i1 - i0 + 1) * (j1 - j0 + 1) > this.at.size) return this.edges.map((_, e) => e);
    const out = new Set<number>(); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = this.at.get(squareOf(i, j)); if (l) for (const e of l) out.add(e); } return [...out].sort((a, b) => a - b);
  }
  /** Goes through the ways round a place in ever wider squares, until `look` has found something nearer than all that are still to come. It hears the ways of a square and says how near the best of them is. */
  outwards(x: number, z: number, look: (ways: number[]) => number) {
    const all = Math.max(x - this.x0, this.x1 - x, z - this.z0, this.z1 - z);
    for (let r = SIDE; ; r *= 2) if (look(this.in(x - r, z - r, x + r, z + r)) <= r || r > all) return;
  }
}
const KNOWN = new WeakMap<readonly unknown[], NearWays>();
/** One for everybody who asks about the same list. */
export function nearWays(edges: readonly Pick<Edge, 'p'>[]): NearWays { let n = KNOWN.get(edges); if (!n || n.edges.length !== edges.length) KNOWN.set(edges, (n = new NearWays(edges))); return n; }
