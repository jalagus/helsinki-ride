// What stands in the way of anyone moving freely: house walls, tree trunks, lamp posts, chimneys.
import { barrierLines } from './barriers';
import type { Passage, Stairs, World } from './data';
import { inPassage, openings, sides } from './passages';
import { TOWER } from './perch';
import { type Bore, inRing, type Terrain } from './terrain';
import { shapeOf } from './treeModels';

const CELL = 16; // metres
/** Length of the walls that hold back the banks in front of an underpass. */
export const WING = 2.6;
/** How far the parapet above a mouth goes on along the bank to each side. */
const BANK = 3;
const HEADROOM = 2.4; // building parts that start higher than this can be passed under

interface House { /** Metres from the ground to the eaves. */ h: number; rings: [number, number][][]; through?: Passage[]; x0: number; z0: number; x1: number; z1: number }
/** Ends, and for some the heights of the feet between which they count. */
type Wall = [number, number, number, number, number?, number?];
interface Cell { walls: Wall[]; posts: [number, number, number, number?][]; houses: House[] }

/** From the nearest point of a wall to x, z. */
function fromWall([ax, az, bx, bz]: Cell['walls'][number], x: number, z: number): [number, number] {
  const ux = bx - ax, uz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1)));
  return [x - ax - ux * t, z - az - uz * t];
}

/** Things in the street that find their place only after this is made: posts as [x, z, radius] and low walls, by the map's list of roads. */
const LATER = new WeakMap<object, { posts: number[][]; lines: number[][] }>();
export function plant(world: Pick<World, 'edges'>, posts: number[][], lines: number[][] = []) { LATER.set(world.edges, { posts, lines }); }

type Spot = readonly [number, number];
/** What is left of the top of a drop where flights of steps cross it. One that runs beside the flight stays: it keeps people from falling off. */
export function besideSteps(a: Spot, b: Spot, flights: readonly Pick<Stairs, 'a' | 'b' | 'w'>[]): [[number, number], [number, number]][] {
  let left: [number, number][] = [[0, 1]]; const dx = b[0] - a[0], dz = b[1] - a[1];
  for (const f of flights) {
    const run = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]) || 1, reach = run + f.w + 2; if (Math.min(a[0], b[0]) > f.a[0] + reach || Math.max(a[0], b[0]) < f.a[0] - reach || Math.min(a[1], b[1]) > f.a[1] + reach || Math.max(a[1], b[1]) < f.a[1] - reach) continue;
    // Along the flight and across it, a little further than its ends, since the wall often stands right at the top step.
    const ux = (f.b[0] - f.a[0]) / run, uz = (f.b[1] - f.a[1]) / run, on = (p: Spot) => (p[0] - f.a[0]) * ux + (p[1] - f.a[1]) * uz, off = (p: Spot) => (p[1] - f.a[1]) * ux - (p[0] - f.a[0]) * uz, [s0, s1, t0, t1] = [on(a), on(b), off(a), off(b)];
    if (t0 > 0 === t1 > 0 && Math.min(Math.abs(t0), Math.abs(t1)) > f.w / 2 - 0.25) continue;
    let from = 0, to = 1; for (const [p, q, lo, hi] of [[s0, s1, -0.6, run + 0.6], [t0, t1, -f.w / 2 - 0.1, f.w / 2 + 0.1]]) { if (Math.abs(q - p) < 1e-9) { if (p < lo || p > hi) to = -1; continue; } const u = (lo - p) / (q - p), v = (hi - p) / (q - p); from = Math.max(from, Math.min(u, v)); to = Math.min(to, Math.max(u, v)); }
    if (to > from) left = left.flatMap(([p, q]): [number, number][] => [[p, Math.min(q, from)], [Math.max(p, to), q]].filter(([u, v]) => v - u > 1e-6) as [number, number][]);
  }
  return left.map(([p, q]) => [[a[0] + dx * p, a[1] + dz * p], [a[0] + dx * q, a[1] + dz * q]]);
}

class Standing {
  private cells = new Map<number, Cell>();
  /** Lamps are still being moved out of the roadway when this is made, so what stands in the street is entered at the first question. */
  private late: (() => void) | null;

  constructor(world: Pick<World, 'buildings' | 'trees' | 'lamps' | 'stacks'> & Partial<Pick<World, 'block' | 'drops' | 'barriers' | 'edges' | 'bridges'>>, boulders: { x: number; z: number; r: number }[] = [], bores: Bore[] = [], perch?: Terrain['perch'], rails: Wall[] = [], flights: readonly Pick<Stairs, 'a' | 'b' | 'w'>[] = [], /** Posts of signs and the like: x, z, radius. */ posts: readonly number[][] = []) {
    const solid = (ax: number, az: number, bx: number, bz: number) => this.cover(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), (c) => c.walls.push([ax, az, bx, bz]));
    for (const b of world.buildings) {
      if ((b.lo ?? 0) > HEADROOM || (perch && b.n === TOWER)) continue;
      const xs = b.p.map((p) => p[0]), zs = b.p.map((p) => p[1]), rings = [b.p, ...(b.i ?? [])];
      const house: House = { h: b.h, rings, through: b.t, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
      this.cover(house.x0, house.z0, house.x1, house.z1, (c) => c.houses.push(house));
      for (const r of rings) r.forEach(([ax, az], i) => {
        const [bx, bz] = r[(i + 1) % r.length], len = Math.hypot(bx - ax, bz - az) || 1e-6, dx = (bx - ax) / len, dz = (bz - az) / len;
        // The wall between the ways through the house.
        const ends = [0, ...openings(b.t, { ax, az, dx, dz, len }).sort((p, q) => p[0] - q[0]).flatMap(([u0, u1]) => [u0, u1]), len];
        for (let k = 0; k < ends.length; k += 2) if (ends[k + 1] - ends[k] > 0.02 || ends.length === 2) solid(ax + dx * ends[k], az + dz * ends[k], ax + dx * ends[k + 1], az + dz * ends[k + 1]);
      });
      for (const t of b.t ?? []) for (const s of sides(t, rings, b.t)) solid(...s);
    }
    for (const line of world.block ?? []) for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i];
      this.cover(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), (c) => c.walls.push([ax, az, bx, bz]));
    }
    // Fences, hedges and low walls stop people but not a look, which the heights say.
    const low = (w: Wall) => this.cover(Math.min(w[0], w[2]), Math.min(w[1], w[3]), Math.max(w[0], w[2]), Math.max(w[1], w[3]), (c) => c.walls.push(w));
    for (const b of world.barriers ?? []) for (const l of barrierLines(b)) low([...l, -99, 99]);
    for (const p of world.drops ?? []) for (let i = 1; i < p.length; i++) for (const [a, b] of besideSteps(p[i - 1], p[i], flights)) low([...a, ...b, -99, 99]);
    for (const w of [...(perch?.walls() ?? []), ...rails]) low(w);
    // The sides of an underpass hold those inside it; its parapets hold those on top.
    for (const b of bores) {
      const h = b.u.w / 2, wall = (s0: number, t0: number, s1: number, t1: number, lo: number, hi: number) => {
        const [ax, az] = b.at(s0, t0), [bx, bz] = b.at(s1, t1);
        this.cover(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), (c) => c.walls.push([ax, az, bx, bz, lo, hi]));
      };
      for (const t of [-h, h]) wall(-WING, t, b.len + WING, t, -9, b.u.c - 0.6);
      for (const s of [0.2, b.len - 0.2]) wall(s, -h - BANK, s, h + BANK, Math.max(b.u.a[2], b.u.b[2]) + 1.2, 99);
    }
    const post = (x: number, z: number, r: number) => { const over = bores.find((b) => b.covers(x, z)); this.cover(x - r, z - r, x + r, z + r, (c) => c.posts.push([x, z, r, over && over.u.c - 0.6])); };
    // Bushes and saplings give way, and a fallen trunk can be stepped over.
    for (const t of world.trees) if (t[3] > 2.5 || t[2] === 'snag') { const { trunk } = shapeOf(t); if (trunk) post(t[0], t[1], Math.max(0.08, trunk)); }
    this.late = () => {
      // A lamp on a bridge is not in the way of those beneath; on top it stands at the railing.
      for (const [x, z] of world.lamps) if (!world.bridges?.some((b) => inRing(x, z, b.o))) post(x, z, 0.08);
      const more = world.edges && LATER.get(world.edges); for (const [x, z, r] of more?.posts ?? []) post(x, z, r); for (const [ax, az, bx, bz] of more?.lines ?? []) low([ax, az, bx, bz, -99, 99]);
    };
    for (const [x, z, r] of world.stacks) if (!perch?.covers(x, z)) post(x, z, r);
    for (const [x, z, r] of posts) post(x, z, r);
    // Anything lower can be stepped over.
    for (const b of boulders) if (b.r > 0.4) post(b.x, b.z, b.r * 0.75);
  }

  private cover(x0: number, z0: number, x1: number, z1: number, visit: (c: Cell) => void) {
    for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
      const key = i * 65536 + j;
      let c = this.cells.get(key);
      if (!c) this.cells.set(key, (c = { walls: [], posts: [], houses: [] }));
      visit(c);
    }
  }

  /** North-west corners of the squares of 16 m where something stands. */
  *where(): Generator<[number, number]> { if (this.late) { const f = this.late; this.late = null; f(); } for (const k of this.cells.keys()) { const i = Math.round(k / 65536); yield [i * CELL, (k - i * 65536) * CELL]; } }

  /** Inside a building? */
  indoors(x: number, z: number): boolean {
    const c = this.cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL));
    // An odd count of rings means inside the outline but not in a courtyard.
    return !!c && c.houses.some((h) => x >= h.x0 && x <= h.x1 && z >= h.z0 && z <= h.z1 && h.rings.filter((r) => inRing(x, z, r)).length % 2 === 1 && !inPassage(h.through, x, z));
  }

  /** `aloft`: on a bridge, where only what has a height of its own counts, such as its railings. Does a circle, with feet at height `y`, touch anything? If so, `out` is the move that frees it from the worst of it; out through the nearest wall if it is indoors. */
  push(x: number, z: number, r: number, out: { x: number; z: number }, y = 50, aloft = false): boolean {
    if (this.late) { const f = this.late; this.late = null; f(); }
    let worst = 1e-4;
    out.x = out.z = 0;
    if (!aloft && this.indoors(x, z)) {
      let near = Infinity;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) for (const w of this.cells.get((Math.floor(x / CELL) + i) * 65536 + Math.floor(z / CELL) + j)?.walls ?? []) {
        const [dx, dz] = fromWall(w, x, z), d = Math.hypot(dx, dz);
        if (d < near && d > 1e-6) { near = d; out.x = (-dx / d) * (d + r); out.z = (-dz / d) * (d + r); }
      }
      return true;
    }
    const away = (dx: number, dz: number, d: number, depth: number) => { if (depth > worst && d > 1e-6) { worst = depth; out.x = (dx / d) * depth; out.z = (dz / d) * depth; } };
    for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
      const c = this.cells.get(i * 65536 + j);
      if (!c) continue;
      if (!aloft) for (const [px, pz, pr, lo = -99] of c.posts) if (y >= lo) { const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz); away(dx, dz, d, r + pr - d); }
      for (const w of c.walls) { if ((aloft && (w[4] ?? -99) < -90) || y < (w[4] ?? -99) || y > (w[5] ?? 99)) continue; const [dx, dz] = fromWall(w, x, z), d = Math.hypot(dx, dz); away(dx, dz, d, r - d); }
    }
    return worst > 1e-4;
  }

  /** Is a point b out of sight of an eye at a? Houses hide up to their eaves and the ground (`floor`) wherever it rises between; leaves, fences and posts hide nobody for certain, so they do not count. */
  hides(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, floor: (x: number, z: number) => number): boolean {
    const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(len / 0.8);
    for (let k = 1; k < n; k++) {
      const t = k / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t, f = floor(x, z); if (y < f - 0.2 && len * t > 1 && len * (1 - t) > 1) return true;
      for (const h of this.cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL))?.houses ?? []) if (x >= h.x0 && x <= h.x1 && z >= h.z0 && z <= h.z1 && y < f + h.h && h.rings.filter((r) => inRing(x, z, r)).length % 2 === 1 && !inPassage(h.through, x, z)) return true;
    }
    return false;
  }

  /** How much of the way from a to b is clear of walls, 0 to 1. Trunks and posts do not count. */
  sight(ax: number, az: number, bx: number, bz: number, margin: number): number {
    const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 0.25);
    for (let k = 1; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
      // Whoever is looked at may stand right by a wall.
      if (this.indoors(x, z) || (len * k > n && this.nearWall(x, z, margin))) return (k - 1) / n;
    }
    return 1;
  }

  /** How far something that passes (x, z) in the direction (dx, dz) should keep to the left of its line so as not to go through a trunk or a post: grows and fades over `along` metres before and after it. */
  round(x: number, z: number, dx: number, dz: number, clear: number, along: number): number {
    let most = 0; const seen = Math.floor(x / CELL), low = Math.floor(z / CELL);
    for (let i = seen - 1; i <= seen + 1; i++) for (let j = low - 1; j <= low + 1; j++) for (const [px, pz, pr] of this.cells.get(i * 65536 + j)?.posts ?? []) {
      const u = (px - x) * dx + (pz - z) * dz, left = (px - x) * dz - (pz - z) * dx, need = pr + clear - Math.abs(left); if (need <= 0 || Math.abs(u) >= along) continue;
      const k = 1 - Math.abs(u) / along, by = Math.min(1, k * 2) ** 2 * (3 - 2 * Math.min(1, k * 2)) * need; if (by > Math.abs(most)) most = left > 0 ? -by : by;
    }
    return most;
  }
  private nearWall(x: number, z: number, r: number) {
    const c = this.cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL));
    return !!c && c.walls.some((w) => w[4] == null && Math.hypot(...fromWall(w, x, z)) < r);
  }
}

/** What stands in the way: on a sheet or a block (`Standing`), or on all blocks that are here (`Walls`). */
export type Obstacles = Pick<Standing, keyof Standing>;
export const Obstacles = Standing;

const SQUARE = 64; // metres
interface Part { own: Obstacles; dx: number; dz: number; squares: number[] }
/** What stands on the blocks that are here, asked for in the world's metres. Each keeps its own; a house may reach into the next block, so all are asked that have something near. */
export class Walls implements Obstacles {
  private parts = new Map<string, Part>(); private squares = new Map<number, Part[]>();
  private key(x: number, z: number) { return Math.floor(x / SQUARE) * 65536 + Math.floor(z / SQUARE); }
  /** `dx`, `dz` lead from the block's own metres to the world's. */
  add(name: string, own: Obstacles, dx: number, dz: number) {
    this.remove(name); const keys = new Set<number>(); for (const [x, z] of own.where()) for (const a of [0, CELL]) for (const b of [0, CELL]) keys.add(this.key(x + dx + a, z + dz + b));
    const p: Part = { own, dx, dz, squares: [...keys] }; this.parts.set(name, p); for (const k of keys) { const l = this.squares.get(k); if (l) l.push(p); else this.squares.set(k, [p]); }
  }
  remove(name: string) { const p = this.parts.get(name); if (!p) return; this.parts.delete(name); for (const k of p.squares) { const l = this.squares.get(k)!.filter((q) => q !== p); if (l.length) this.squares.set(k, l); else this.squares.delete(k); } }
  protected near(x0: number, z0: number, x1 = x0, z1 = z0): Iterable<Part> {
    const i0 = Math.floor(x0 / SQUARE), i1 = Math.floor(x1 / SQUARE), j0 = Math.floor(z0 / SQUARE), j1 = Math.floor(z1 / SQUARE); if (i0 === i1 && j0 === j1) return this.squares.get(i0 * 65536 + j0) ?? NOBODY;
    const all = new Set<Part>(); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const p of this.squares.get(i * 65536 + j) ?? NOBODY) all.add(p); return all;
  }
  *where(): Generator<[number, number]> { for (const { own, dx, dz } of this.parts.values()) for (const [x, z] of own.where()) yield [x + dx, z + dz]; }
  indoors(x: number, z: number) { for (const p of this.near(x, z)) if (p.own.indoors(x - p.dx, z - p.dz)) return true; return false; }
  private one = { x: 0, z: 0 };
  push(x: number, z: number, r: number, out: { x: number; z: number }, y = 50, aloft = false): boolean {
    let most = 0, hit = false; out.x = out.z = 0; const { one } = this;
    for (const p of this.near(x - r, z - r, x + r, z + r)) {
      if (!p.own.push(x - p.dx, z - p.dz, r, one, y, aloft)) continue; hit = true; const inside = !aloft && p.own.indoors(x - p.dx, z - p.dz), d = Math.hypot(one.x, one.z);
      if (inside || d > most) { most = d; out.x = one.x; out.z = one.z; } if (inside) return true; // out of the house first
    }
    return hit;
  }
  hides(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, floor: (x: number, z: number) => number): boolean {
    for (const { own, dx, dz } of this.near(Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z))) if (own.hides({ x: a.x - dx, y: a.y, z: a.z - dz }, { x: b.x - dx, y: b.y, z: b.z - dz }, (x, z) => floor(x + dx, z + dz))) return true;
    return false;
  }
  sight(ax: number, az: number, bx: number, bz: number, margin: number): number { let least = 1; for (const { own, dx, dz } of this.near(Math.min(ax, bx) - margin, Math.min(az, bz) - margin, Math.max(ax, bx) + margin, Math.max(az, bz) + margin)) least = Math.min(least, own.sight(ax - dx, az - dz, bx - dx, bz - dz, margin)); return least; }
  round(x: number, z: number, dx: number, dz: number, clear: number, along: number): number { let most = 0; for (const p of this.near(x - 2 * CELL, z - 2 * CELL, x + 2 * CELL, z + 2 * CELL)) { const by = p.own.round(x - p.dx, z - p.dz, dx, dz, clear, along); if (Math.abs(by) > Math.abs(most)) most = by; } return most; }
}
const NOBODY: Part[] = [];
