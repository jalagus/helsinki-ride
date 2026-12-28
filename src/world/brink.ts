// Where one can get from one area into another: every place on their seam with ground or a deck to stand on, be it a bridge, a street or an open field.
// Found from the seam and the map, so nothing has to be listed when a seam is laid somewhere else.
import type { AreaId } from './crossings';
import { covers, fromWorld, SEAMS } from './plane';
import { WATER } from './surfaces';

/** A place on the seam, in the metres of the area one comes from, and the way out over it. */
export interface Gate { to: AreaId; at: readonly [number, number]; out: readonly [number, number] }
interface Ground { surface(x: number, z: number): number; deck(x: number, z: number): number | null }

/** Metres from a road or path at which land still counts as within reach: nobody gets to an islet without one. */
const REACH = 100;

export class Brink {
  readonly gates: Gate[] = [];
  constructor(id: AreaId, ground: Ground, edges: readonly { p: readonly (readonly [number, number])[] }[]) {
    const cell = (x: number, z: number) => Math.floor(x / REACH) * 4096 + Math.floor(z / REACH), near = new Set<number>();
    for (const { p } of edges) p.forEach(([x, z], i) => { const [u, w] = p[Math.max(0, i - 1)], n = Math.ceil(Math.hypot(x - u, z - w) / REACH) || 1; for (let k = 1; k <= n; k++) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) near.add(cell(u + ((x - u) * k) / n + a * REACH, w + ((z - w) * k) / n + b * REACH)); });
    for (const s of SEAMS) {
      if (s.left !== id && s.right !== id) continue; const to = s.left === id ? s.right : s.left, k = s.left === id ? -1 : 1;
      for (let i = 1; i < s.line.length; i++) {
        const [ax, az] = s.line[i - 1], [bx, bz] = s.line[i], l = Math.hypot(bx - ax, bz - az), u = (bx - ax) / l, v = (bz - az) / l;
        for (let d = 0.5; d < l; d++) {
          const x = ax + u * d, z = az + v * d; if (!covers(id, x, z, 2) || !covers(to, x, z, 2)) continue; const at = fromWorld(id, x, z); if (!near.has(cell(...at))) continue;
          // Left of the way along the line lies (v, -u).
          if (ground.surface(...at) !== WATER || ground.deck(...at) != null) this.gates.push({ to, at, out: [v * k, -u * k] });
        }
      }
    }
  }
  /** The nearest way over within `reach` metres, into one area or any. */
  nearest(x: number, z: number, reach = Infinity, to?: AreaId): { gate: Gate; d: number } | null {
    let best: Gate | null = null, d = reach * reach; for (const g of this.gates) { if (to && g.to !== to) continue; const q = (g.at[0] - x) ** 2 + (g.at[1] - z) ** 2; if (q < d) { d = q; best = g; } }
    return best && { gate: best, d: Math.sqrt(d) };
  }
}
