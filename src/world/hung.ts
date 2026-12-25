// Lamps that hang on wires over the middle of the street, as along Isokaari. The city says where the lamps are; what holds
// the wires is not surveyed: a house wall where one stands near, or else a post behind the kerb.
import { barrierLines } from './barriers';
import type { World } from './data';
import { SOLID, WATER } from './surfaces';
import { inRing, type Terrain } from './terrain';

/** A lamp on its wire: where it hangs, the way across the street, both ends of the wire, and the posts it needs. */
export interface Hung { x: number; z: number; y: number; a: number; ends: [number, number, number][]; poles: [number, number][] }
/** Metres above the street of the wire at the lamp, and of the eye near the top of a post. */
const UP = 7.6, TOP = 8.2;
const ROAD = new Set([1, 3, 16]), KERB = 12;
const DONE = new WeakMap<object, Hung[]>();

type Sided = Pick<World, 'barriers'>;
/** Tells whether a fence, hedge or wall is within `r` metres of a point, and if so the way out from it. Hedges are thick. */
export function fences(world: Sided) {
  const cells = new Map<string, [number, number, number, number, number][]>(), out = { d: 0, x: 0, z: 0, need: 0 };
  for (const b of world.barriers) for (const [ax, az, bx, bz] of barrierLines(b)) {
    const thick = b.k === 'hedge' ? 0.45 : 0.08;
    for (let j = Math.floor((Math.min(az, bz) - 2) / 10); j <= Math.floor((Math.max(az, bz) + 2) / 10); j++) for (let k = Math.floor((Math.min(ax, bx) - 2) / 10); k <= Math.floor((Math.max(ax, bx) + 2) / 10); k++) {
      const key = `${k},${j}`, l = cells.get(key); if (l) l.push([ax, az, bx, bz, thick]); else cells.set(key, [[ax, az, bx, bz, thick]]);
    }
  }
  return (x: number, z: number, r: number) => {
    let worst = 0;
    for (const [ax, az, bx, bz, thick] of cells.get(`${Math.floor(x / 10)},${Math.floor(z / 10)}`) ?? []) {
      const ux = bx - ax, uz = bz - az, l = ux * ux + uz * uz || 1, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l)), dx = x - ax - ux * k, dz = z - az - uz * k, d = Math.hypot(dx, dz);
      if (r + thick - d <= worst) continue;
      // Right on the line, either side will do.
      worst = r + thick - d; out.d = d; out.need = r + thick; out.x = d > 0.01 ? dx / d : -uz / Math.sqrt(l); out.z = d > 0.01 ? dz / d : ux / Math.sqrt(l);
    }
    return worst > 0 ? out : null;
  };
}

export function hang(world: World, t: Terrain): Hung[] {
  const known = DONE.get(world); if (known) return known;
  const fence = fences(world), streets = world.edges.filter((e) => ['secondary', 'tertiary', 'residential', 'unclassified', 'living_street'].includes(e.k) && !e.t), list: Hung[] = [];
  const spots = world.hung ?? [], near = (l: readonly (readonly [number, number, ...unknown[]])[], x: number, z: number, r: number) => l.some((p) => Math.abs(p[0] - x) < r && Math.abs(p[1] - z) < r);
  const trees = spots.length ? world.trees.filter((q) => q[2] !== 'bush' && near(spots, q[0], q[1], 24)) : [];
  // Nobody rides or walks into a post: they keep off the lines of cycle ways and paths.
  const lines = spots.length ? world.edges.flatMap((e) => e.p.slice(1).map((b, i) => [...e.p[i], ...b])).filter(([ax, az, bx, bz]) => near(spots, (ax + bx) / 2, (az + bz) / 2, 30 + Math.hypot(bx - ax, bz - az) / 2)) : [];
  const ridden = (x: number, z: number) => lines.some(([ax, az, bx, bz]) => { const ux = bx - ax, uz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(x - ax - ux * k, z - az - uz * k) < 1.1; });
  const free = (x: number, z: number) => [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].every(([i, j]) => { const c = t.surface(x + i, z + j); return c < SOLID && c !== WATER && !ROAD.has(c) && c !== KERB; })
    && !fence(x, z, 0.2) && !ridden(x, z) && !near(trees, x, z, 0.8) && !near(world.lamps, x, z, 1) && !near(world.cars ?? [], x, z, 2.4) && !near(world.shelters, x, z, 3);
  for (const [x, z] of spots) {
    let best = 1e9, a = 0;
    for (const e of streets) for (let i = 1; i < e.p.length; i++) { const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], ux = bx - ax, uz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))), d = Math.hypot(x - ax - ux * k, z - az - uz * k); if (d < best) { best = d; a = Math.atan2(uz, -ux); } }
    if (best > 14) continue;
    const y = (t.deck(x, z) ?? t.street(x, z)) + UP, ends: Hung['ends'] = [], poles: Hung['poles'] = [];
    for (const side of [-1, 1]) {
      const sx = Math.sin(a) * side, sz = Math.cos(a) * side; let edge = 1.8, wall: [number, number, number] | null = null, post: [number, number] | null = null;
      for (let d = 0.5; d < 17 && !wall; d += 0.25) {
        const u = x + sx * d, v = z + sz * d, c = t.surface(u, v); if (ROAD.has(c) && d - edge < 5) edge = d;
        if (c === WATER || c < SOLID) continue;
        const h = world.buildings.find((b) => !b.lo && Math.abs(b.p[0][0] - u) < 120 && Math.abs(b.p[0][1] - v) < 120 && inRing(u, v, b.p)); if (!h) continue;
        // Back to the face of the wall, high up but below the eaves.
        let back = d; while (back > 0 && inRing(x + sx * back, z + sz * back, h.p)) back -= 0.02;
        const top = Math.min(...h.p.map(([i, j]) => t.ground(i, j))) + h.h - 0.7; if (top > y - 0.2) wall = [x + sx * back, Math.min(top, y + 0.9), z + sz * back]; else break;
      }
      // Straight across if there is room, or else a little along the street.
      find: for (let o = 0.7; o < 4.5; o += 0.3) for (const w of [0, 0.6, -0.6, 1.2, -1.2, 2, -2, 3, -3]) { const u = x + sx * (edge + o) + sz * w, v = z + sz * (edge + o) - sx * w; if (free(u, v)) { post = [u, v]; break find; } }
      // Lamps hung side by side over a wide street share their posts.
      const shared = !wall && post && list.flatMap((h) => h.poles).find((p) => Math.hypot(p[0] - post![0], p[1] - post![1]) < 6 && (p[0] - x) * sx + (p[1] - z) * sz > 2);
      if (wall) ends.push(wall); else if (shared) ends.push([shared[0], t.ground(...shared) + TOP, shared[1]]); else if (post) { poles.push(post); ends.push([post[0], t.ground(...post) + TOP, post[1]]); }
    }
    if (ends.length === 2) list.push({ x, z, y, a, ends, poles });
  }
  DONE.set(world, list); return list;
}
