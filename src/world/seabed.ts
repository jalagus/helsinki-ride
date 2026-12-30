// The sea bed along natural shores: how deep the water is at a point, from the distance to the nearest piece of low shore.
import { begin, finish, type Later, type Parts } from './parts';
import type { World } from './data';
import { noise2 } from './rock';
import { SURFACES, WATER } from './surfaces';
import type { Terrain } from './terrain';

export const STEP = 3.2;
const REACH = 46, SAND = SURFACES.indexOf('sand'), ROCK = SURFACES.indexOf('rock'), GRAVEL = SURFACES.indexOf('gravel');
/** Walls lower than this stand on the bed; higher ones are quays with deep water below them. */
export const QUAY = 1.3, WALL = 0.4;

/** A short piece of shore: its ends, height of the bed at its foot, and what the bed is made of. */
interface Piece { ax: number; az: number; bx: number; bz: number; foot: number; k: number }

/** The outlines of the land and the square to look at: a whole sheet, or `sea`, a block and what is round it. */
type Sea = Pick<World, 'half' | 'shore' | 'sea'>;

export class SeaBed {
  private static made = new WeakMap<Terrain, SeaBed>();
  /** The bed that belongs to this land; `world` is needed the first time. */
  static of(terrain: Terrain, world?: Sea): SeaBed | undefined {
    if (!this.made.has(terrain) && world) finish(this.make(terrain, world)); return this.made.get(terrain);
  }
  /** The same, in parts; `of` has it when this is done. */
  static *make(terrain: Terrain, world: Sea): Parts { if (this.made.has(terrain)) return; const later: Later = {}, bed = new SeaBed(world, terrain, later); yield* later.rest!; this.made.set(terrain, bed); }
  private pieces: Piece[] = [];
  private near!: Int32Array;
  private n!: number; private x0!: number; private z0!: number;

  constructor(world: Sea, private terrain: Terrain, later?: Later) { begin(this.raise(world, terrain), later); }
  private *raise(world: Sea, terrain: Terrain): Parts {
    const { x: ox, z: oz, wide } = world.sea ?? { x: -world.half, z: -world.half, wide: 2 * world.half }, n = this.n = Math.round(wide / STEP) + 1, near = this.near = new Int32Array(n * n).fill(-1), dist = new Float32Array(n * n).fill(1e9);
    this.x0 = ox; this.z0 = oz;
    for (const ring of world.shore) for (let i = 1; i < ring.length; i++) {
      const [ax, az] = ring[i - 1], [bx, bz] = ring[i], len = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(len / 3)); if (len < 0.01) continue;
      for (let s = 0; s < steps; s++) {
        const x = ax + ((bx - ax) * (s + 0.5)) / steps, z = az + ((bz - az) * (s + 0.5)) / steps, y = terrain.ground(x, z); if (y > QUAY) continue;
        const [sx, sz] = [((bz - az) / len) * 1.2, (-(bx - ax) / len) * 1.2], a = terrain.surface(x - sx, z - sz) & 127, b = terrain.surface(x + sx, z + sz) & 127, under = a === (WATER & 127) ? b : a;
        const id = this.pieces.push({ ax: ax + ((bx - ax) * s) / steps, az: az + ((bz - az) * s) / steps, bx: ax + ((bx - ax) * (s + 1)) / steps, bz: az + ((bz - az) * (s + 1)) / steps, foot: y > WALL ? -0.35 : Math.min(y, 0.02) - (under === SAND ? 0.006 : 0.03), k: under === SAND || under === ROCK ? under : GRAVEL }) - 1;
        const qi = Math.round((x - ox) / STEP), qj = Math.round((z - oz) / STEP); if (qi < 0 || qj < 0 || qi >= n || qj >= n) continue; const q = qj * n + qi, d = this.off(id, qi * STEP + ox, qj * STEP + oz);
        if (d < dist[q]) { dist[q] = d; near[q] = id; }
      }
    }
    // Every node learns of its nearest piece from its neighbours, sweeping there and back.
    const ask = (q: number, o: number, x: number, z: number) => { const id = near[o]; if (id < 0 || dist[o] > 95 || id === near[q]) return; const d = this.off(id, x, z); if (d < dist[q]) { dist[q] = d; near[q] = id; } };
    for (let pass = 0; pass < 2; pass++) {
    for (let j = 1; j < n - 1; j++) { if (!(j & 31)) yield; for (let i = 1; i < n - 1; i++) { const q = j * n + i, x = i * STEP + ox, z = j * STEP + oz; for (const o of [-1, -n, -n - 1, -n + 1]) ask(q, q + o, x, z); } }
    for (let j = n - 2; j > 0; j--) { if (!(j & 31)) yield; for (let i = n - 2; i > 0; i--) { const q = j * n + i, x = i * STEP + ox, z = j * STEP + oz; for (const o of [1, n, n + 1, n - 1]) ask(q, q + o, x, z); } }
    }
  }

  private off(id: number, x: number, z: number) {
    const { ax, az, bx, bz } = this.pieces[id], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(ax + dx * t - x, az + dz * t - z);
  }

  /** Height of the bed, what it is made of and metres to the low shore. Undefined where there is none near. */
  at(x: number, z: number): { y: number; k: number; d: number } | undefined {
    const { n, x0, z0 } = this, u = (x - x0) / STEP, v = (z - z0) / STEP, i = Math.min(n - 2, Math.floor(u + 1e-6)), j = Math.min(n - 2, Math.floor(v + 1e-6));
    if (i < 0 || j < 0 || u > n || v > n) return undefined;
    // The nearest of what the four nodes around know of, or the bed would jump where one node's piece gives way to another's.
    let id = -1, d = 1e9; for (const q of [j * n + i, j * n + i + 1, (j + 1) * n + i, (j + 1) * n + i + 1]) { const k = this.near[q]; if (k < 0 || k === id) continue; const o = this.off(k, x, z); if (o < d) { d = o; id = k; } }
    if (id < 0) return undefined;
    const p = this.pieces[id], e = d * (p.k === SAND ? 0.8 : 1);
    return { y: p.foot * Math.exp(-d / 4) - 0.105 * e - 0.0046 * e * e + (noise2(x / 5.5, z / 5.5, 51) - 0.5) * 0.4 * Math.min(1, d / 9), k: p.k, d };
  }

  /** Shares of sand, rock and gravel in the bed, taken over some metres so that one runs into the next. The last is 1: this is a bed. */
  blend(x: number, z: number): [number, number, number] {
    const { n, x0, z0 } = this, i = Math.round((x - x0) / STEP), j = Math.round((z - z0) / STEP); let sand = 0, rock = 0, all = 0;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
      if (i + a < 0 || j + b < 0 || i + a >= n || j + b >= n) continue;
      const id = this.near[(j + b) * n + i + a]; if (id < 0) continue;
      const w = Math.max(0, 1 - Math.hypot((i + a) * STEP + x0 - x, (j + b) * STEP + z0 - z) / (2.4 * STEP)), k = this.pieces[id].k; all += w; if (k === SAND) sand += w; else if (k === ROCK) rock += w;
    }
    return all ? [sand / all, rock / all, 1] : [0, 0, 1];
  }

  /** Which way the bed faces, taken over three metres so that it changes gently. */
  normal(x: number, z: number): [number, number, number] {
    const y = (u: number, w: number) => this.at(u, w)?.y ?? -9, dx = (y(x + 1.5, z) - y(x - 1.5, z)) / 3, dz = (y(x, z + 1.5) - y(x, z - 1.5)) / 3, l = Math.hypot(dx, 1, dz);
    return [-dx / l, 1 / l, -dz / l];
  }

  /** The bed beyond the first metres, as a grid. */
  *grid(): Parts<{ pos: Float32Array; nor: Float32Array; cls: Uint8Array; mix: Float32Array; idx: Uint32Array }> {
    const { n, x0, z0, terrain } = this, pos: number[] = [], nor: number[] = [], cls: number[] = [], mix: number[] = [], idx: number[] = [], id = new Int32Array(n * n).fill(-1);
    const wet = (i: number, j: number) => terrain.surface(i * STEP + x0, j * STEP + z0) === WATER;
    const point = (i: number, j: number) => {
      const q = j * n + i; if (id[q] >= 0) return id[q];
      const x = i * STEP + x0, z = j * STEP + z0, bed = this.at(x, z)!;
      // Close to the shore the strip along it is what shows; the grid stays out of its way.
      pos.push(x, wet(i, j) ? bed.y - 0.1 * Math.max(0, Math.min(1, (5.2 - bed.d) / 1.5)) : Math.min(-0.5, bed.y - 0.3), z); nor.push(...this.normal(x, z)); cls.push(bed.k); mix.push(...this.blend(x, z));
      return (id[q] = cls.length - 1);
    };
    const reach = (i: number, j: number) => { const p = this.near[j * n + i]; return p < 0 ? 1e9 : this.off(p, i * STEP + x0, j * STEP + z0); };
    for (let j = 0; j < n - 1; j++) { if (!(j & 7)) yield; for (let i = 0; i < n - 1; i++) {
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as const;
      if (reach(i, j) > REACH || !terrain.holds((i + 0.5) * STEP + x0, (j + 0.5) * STEP + z0) || !c.some(([a, b]) => wet(a, b)) || c.some(([a, b]) => reach(a, b) > 90)) continue;
      const [a, b, d, e] = c.map(([p, q]) => point(p, q));
      idx.push(a, d, b, a, e, d);
    } }
    return { pos: Float32Array.from(pos), nor: Float32Array.from(nor), cls: Uint8Array.from(cls), mix: Float32Array.from(mix), idx: Uint32Array.from(idx) };
  }
}
