// What stands in the way of anyone moving freely: house walls, tree trunks, lamp posts, chimneys.
import type { World } from './data';
import { TOWER } from './perch';
import { type Bore, inRing, type Terrain } from './terrain';

const CELL = 16; // metres
/** Trunk radius at hand height, per metre of tree height; as drawn in treeModels.ts. */
const TRUNK = { pine: 0.021, spruce: 0.015, birch: 0.0135, leaf: 0.024 };
/** Length of the walls that hold back the banks in front of an underpass. */
export const WING = 2.6;
const HEADROOM = 2.4; // building parts that start higher than this can be passed under

interface House { rings: [number, number][][]; x0: number; z0: number; x1: number; z1: number }
/** Ends, and for some the heights of the feet between which they count. */
type Wall = [number, number, number, number, number?, number?];
interface Cell { walls: Wall[]; posts: [number, number, number, number?][]; houses: House[] }

/** From the nearest point of a wall to x, z. */
function fromWall([ax, az, bx, bz]: Cell['walls'][number], x: number, z: number): [number, number] {
  const ux = bx - ax, uz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1)));
  return [x - ax - ux * t, z - az - uz * t];
}

export class Obstacles {
  private cells = new Map<number, Cell>();

  constructor(world: Pick<World, 'buildings' | 'trees' | 'lamps' | 'stacks'> & Partial<Pick<World, 'block' | 'barriers'>>, boulders: { x: number; z: number; r: number }[] = [], bores: Bore[] = [], perch?: Terrain['perch']) {
    for (const b of world.buildings) {
      if ((b.lo ?? 0) > HEADROOM || (perch && b.n === TOWER)) continue;
      const xs = b.p.map((p) => p[0]), zs = b.p.map((p) => p[1]), rings = [b.p, ...(b.i ?? [])];
      const house = { rings, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
      this.cover(house.x0, house.z0, house.x1, house.z1, (c) => c.houses.push(house));
      for (const r of rings) r.forEach(([ax, az], i) => {
        const [bx, bz] = r[(i + 1) % r.length];
        this.cover(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), (c) => c.walls.push([ax, az, bx, bz]));
      });
    }
    for (const line of world.block ?? []) for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i];
      this.cover(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), (c) => c.walls.push([ax, az, bx, bz]));
    }
    // Fences, hedges and low walls stop people but not a look, which the heights say.
    const low = (w: Wall) => this.cover(Math.min(w[0], w[2]), Math.min(w[1], w[3]), Math.max(w[0], w[2]), Math.max(w[1], w[3]), (c) => c.walls.push(w));
    for (const b of world.barriers ?? []) for (let i = 1; i < b.p.length; i++) low([...b.p[i - 1], ...b.p[i], -99, 99]);
    for (const w of perch?.walls() ?? []) low(w);
    // The sides of an underpass hold those inside it; its parapets hold those on top.
    for (const b of bores) {
      const h = b.u.w / 2, wall = (s0: number, t0: number, s1: number, t1: number, lo: number, hi: number) => {
        const [ax, az] = b.at(s0, t0), [bx, bz] = b.at(s1, t1);
        this.cover(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), (c) => c.walls.push([ax, az, bx, bz, lo, hi]));
      };
      for (const t of [-h, h]) wall(-WING, t, b.len + WING, t, -9, b.u.c - 0.6);
      for (const s of [0.2, b.len - 0.2]) wall(s, -h - 1.5, s, h + 1.5, b.u.c - 0.6, 99);
    }
    const post = (x: number, z: number, r: number) => { const over = bores.find((b) => b.covers(x, z)); this.cover(x - r, z - r, x + r, z + r, (c) => c.posts.push([x, z, r, over && over.u.c - 0.6])); };
    // Bushes give way.
    for (const [x, z, kind, h] of world.trees) if (kind !== 'bush') post(x, z, Math.max(0.08, TRUNK[kind] * h));
    for (const [x, z] of world.lamps) post(x, z, 0.08);
    for (const [x, z, r] of world.stacks) if (!perch?.covers(x, z)) post(x, z, r);
    // Anything lower can be stepped over.
    for (const b of boulders) if (b.r > 0.4) post(b.x, b.z, b.r * 0.75);
  }

  private cover(x0: number, z0: number, x1: number, z1: number, visit: (c: Cell) => void) {
    for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
      const key = i * 4096 + j;
      let c = this.cells.get(key);
      if (!c) this.cells.set(key, (c = { walls: [], posts: [], houses: [] }));
      visit(c);
    }
  }

  /** Inside a building? */
  indoors(x: number, z: number): boolean {
    const c = this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL));
    // An odd count of rings means inside the outline but not in a courtyard.
    return !!c && c.houses.some((h) => x >= h.x0 && x <= h.x1 && z >= h.z0 && z <= h.z1 && h.rings.filter((r) => inRing(x, z, r)).length % 2 === 1);
  }

  /** Does a circle, with feet at height `y`, touch anything? If so, `out` is the move that frees it from the worst of it; out through the nearest wall if it is indoors. */
  push(x: number, z: number, r: number, out: { x: number; z: number }, y = 50): boolean {
    let worst = 1e-4;
    out.x = out.z = 0;
    if (this.indoors(x, z)) {
      let near = Infinity;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) for (const w of this.cells.get((Math.floor(x / CELL) + i) * 4096 + Math.floor(z / CELL) + j)?.walls ?? []) {
        const [dx, dz] = fromWall(w, x, z), d = Math.hypot(dx, dz);
        if (d < near && d > 1e-6) { near = d; out.x = (-dx / d) * (d + r); out.z = (-dz / d) * (d + r); }
      }
      return true;
    }
    const away = (dx: number, dz: number, d: number, depth: number) => { if (depth > worst && d > 1e-6) { worst = depth; out.x = (dx / d) * depth; out.z = (dz / d) * depth; } };
    for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
      const c = this.cells.get(i * 4096 + j);
      if (!c) continue;
      for (const [px, pz, pr, lo = -99] of c.posts) if (y >= lo) { const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz); away(dx, dz, d, r + pr - d); }
      for (const w of c.walls) { if (y < (w[4] ?? -99) || y > (w[5] ?? 99)) continue; const [dx, dz] = fromWall(w, x, z), d = Math.hypot(dx, dz); away(dx, dz, d, r - d); }
    }
    return worst > 1e-4;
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

  private nearWall(x: number, z: number, r: number) {
    const c = this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL));
    return !!c && c.walls.some((w) => w[4] == null && Math.hypot(...fromWall(w, x, z)) < r);
  }
}
