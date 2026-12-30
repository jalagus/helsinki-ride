// Lamps that hang on wires over the middle of the street, as along Isokaari. The city says where the lamps are; what holds
// the wires is not surveyed: a house wall where one stands near, or else a post behind the kerb. Every lamp of the map must hang: see `hung.test.ts`.
import { barrierLines } from './barriers';
import type { World } from './data';
import { SOLID, WATER } from './surfaces';
import { standsOn } from './platforms';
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

/** The lamps were hung when the map was made. */
export const hangAs = (world: World, list: Hung[]) => void DONE.set(world, list);
export function hang(world: World, t: Terrain): Hung[] {
  const known = DONE.get(world); if (known) return known; // each lamp is drawn, however hard it is to find it a hold
  const list = spans(world, t, world.hung ?? [], UP, TOP); DONE.set(world, list); return list;
}

/** Wires across the street at given points (with the way across as a third number, or else square to the nearest street), and what holds them. Posts keep clear of `taken`; with it, spans are only proposals and share none. */
export function spans(world: World, t: Terrain, spots: readonly (readonly [number, number, number?])[], up: number, top: number, taken?: readonly [number, number][]): Hung[] {
  const fence = fences(world), streets = world.edges.filter((e) => ['trunk', 'primary', 'secondary', 'secondary_link', 'tertiary', 'residential', 'unclassified', 'living_street'].includes(e.k) && !e.t), list: Hung[] = [];
  const near = (l: readonly (readonly [number, number, ...unknown[]])[], x: number, z: number, r: number) => l.some((p) => Math.abs(p[0] - x) < r && Math.abs(p[1] - z) < r);
  /** The same question asked often: the list is laid out in squares first. */
  const quick = (l: readonly (readonly [number, number, ...unknown[]])[], r: number) => {
    const m = new Map<string, [number, number][]>(), key = (i: number, j: number) => `${i},${j}`; for (const [x, z] of l) { const k = key(Math.floor(x / 4), Math.floor(z / 4)), q = m.get(k); if (q) q.push([x, z]); else m.set(k, [[x, z]]); }
    return (x: number, z: number) => { for (let i = Math.floor((x - r) / 4); i <= Math.floor((x + r) / 4); i++) for (let j = Math.floor((z - r) / 4); j <= Math.floor((z + r) / 4); j++) if (m.get(key(i, j))?.some((p) => Math.abs(p[0] - x) < r && Math.abs(p[1] - z) < r)) return true; return false; };
  };
  const trees = spots.length ? world.trees.filter((q) => q[2] !== 'bush' && near(spots, q[0], q[1], 24)) : [];
  // Nobody rides or walks into a post: they stand beside cycle ways and paths, and where there is no room for that at least off their middle.
  const lines = spots.length ? world.edges.flatMap((e) => e.p.slice(1).map((b, i) => [...e.p[i], ...b, Math.min(2, e.w / 2) + 0.35])).filter(([ax, az, bx, bz]) => near(spots, (ax + bx) / 2, (az + bz) / 2, 30 + Math.hypot(bx - ax, bz - az) / 2)) : [];
  const strips = new Map<string, number[][]>(); for (const l of lines) for (let i = Math.floor((Math.min(l[0], l[2]) - 2.5) / 8); i <= Math.floor((Math.max(l[0], l[2]) + 2.5) / 8); i++) for (let j = Math.floor((Math.min(l[1], l[3]) - 2.5) / 8); j <= Math.floor((Math.max(l[1], l[3]) + 2.5) / 8); j++) { const k = `${i},${j}`, q = strips.get(k); if (q) q.push(l); else strips.set(k, [l]); }
  const trunks = quick(trees, 0.8), lit = quick(world.lamps, 1), parked = quick(world.cars ?? [], 2.4), huts = quick(world.shelters, 3), kept = quick(taken ?? [], 1.9);
  const ridden = (x: number, z: number, wide = false) => (strips.get(`${Math.floor(x / 8)},${Math.floor(z / 8)}`) ?? []).some(([ax, az, bx, bz, half]) => { const ux = bx - ax, uz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(x - ax - ux * k, z - az - uz * k) < (wide ? Math.max(1.1, half) : 1.1); });
  // On a bridge the class of the ground tells what is beneath it: a post may stand only at the deck's rim, by the railing.
  const over = (x: number, z: number) => t.deck(x, z) != null, rim = (x: number, z: number, sx: number, sz: number) => over(x, z) && !over(x + sx * 0.7, z + sz * 0.7) && !ridden(x, z, !!taken) && !lit(x, z) && !kept(x, z);
  const free = (x: number, z: number) => !over(x, z) && standsOn(world, x, z) !== false && (standsOn(world, x, z) || [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].every(([i, j]) => { const c = t.surface(x + i, z + j); return c < SOLID && c !== WATER && !ROAD.has(c) && c !== KERB; }))
    && !fence(x, z, 0.2) && !ridden(x, z, true) && !trunks(x, z) && !lit(x, z) && !parked(x, z) && !huts(x, z) && !kept(x, z);
  // For lamps: no post in the tram bed, no wire through a house, and none through the thick of a crown if there is another way.
  const rails = taken || !spots.length ? [] : (world.rails ?? []).flatMap((q) => q.p.slice(1).map((b, i) => [...q.p[i], ...b])).filter(([ax, az]) => near(spots, ax, az, 60));
  const onTrack = (x: number, z: number) => rails.some(([ax, az, bx, bz]) => { const ux = bx - ax, uz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(x - ax - ux * k, z - az - uz * k) < 1.9; });
  const housed = (x: number, z: number, u: number, v: number, y: number) => { const l = Math.hypot(u - x, v - z); for (let d = 0.5; d < l; d += 0.5) { const p = x + ((u - x) * d) / l, q = z + ((v - z) * d) / l; if (t.surface(p, q) >= SOLID && t.surface(p, q) !== WATER) { const h = world.buildings.find((b) => Math.abs(b.p[0][0] - p) < 120 && Math.abs(b.p[0][1] - q) < 120 && inRing(p, q, b.p)); if (h && Math.min(...h.p.map(([i, j]) => t.ground(i, j))) + h.h > y - 0.5) return true; } } return false; };
  const crowned = (x: number, z: number, u: number, v: number, y: number) => { const ux = u - x, uz = v - z, l = ux * ux + uz * uz || 1; return trees.some((q) => { const k = ((q[0] - x) * ux + (q[1] - z) * uz) / l; return k > 0 && k < 1 && Math.hypot(q[0] - x - ux * k, q[1] - z - uz * k) < 0.4 * (q[4] ?? 2) && t.ground(q[0], q[1]) + (q[3] ?? 8) > y; }); };
  const foot = (x: number, z: number) => t.deck(x, z) ?? t.ground(x, z);
  /** The nearest place for a post on one side: first close behind the kerb, then as far off as it takes. */
  const hold = (x: number, z: number, sx: number, sz: number, edge: number, y: number): [number, number] | null => {
    const spot = (o: number, w: number): [number, number] => [x + sx * o + sz * w, z + sz * o - sx * w], bare = (u: number, v: number) => { const c = t.surface(u, v); return !over(u, v) && c < SOLID && c !== WATER && !ROAD.has(c) && c !== KERB && !ridden(u, v); };
    for (const [from, to, along, crowns, strict] of [[edge + 0.7, edge + 4.5, 3, false, true], [edge + 0.7, edge + 4.5, 3, true, true], [1.8, 24, 8, false, true], [1.8, 24, 8, true, true], [1.8, 30, 12, true, false]] as const)
      for (let o = from; o < to; o += 0.4) for (let w = 0; w <= along; w += 0.8) for (const e of w ? [w, -w] : [0]) { const [u, v] = spot(o, e); if (((strict ? free(u, v) : bare(u, v)) || rim(u, v, sx, sz)) && !onTrack(u, v) && !housed(x, z, u, v, y) && (crowns || !crowned(x, z, u, v, y))) return [u, v]; }
    return null;
  };
  for (const [x, z, given] of spots) {
    let best = given == null ? 1e9 : 0, a = given ?? 0;
    if (given == null) for (const e of streets) for (let i = 1; i < e.p.length; i++) { const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], ux = bx - ax, uz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))), d = Math.hypot(x - ax - ux * k, z - az - uz * k); if (d < best) { best = d; a = Math.atan2(uz, -ux); } }
    if (best > 14 && taken) continue;
    const y = (t.deck(x, z) ?? t.street(x, z)) + up, ends: Hung['ends'] = [], poles: Hung['poles'] = [];
    for (const side of [-1, 1]) {
      const sx = Math.sin(a) * side, sz = Math.cos(a) * side; let edge = 1.8, wall: [number, number, number] | null = null, post: [number, number] | null = null;
      for (let d = 0.5; d < 17 && !wall; d += 0.25) {
        const u = x + sx * d, v = z + sz * d, c = t.surface(u, v); if (over(u, v)) { edge = d - 1; continue; } if (ROAD.has(c) && d - edge < 5) edge = d;
        if (c === WATER || c < SOLID) continue;
        const h = world.buildings.find((b) => !b.lo && Math.abs(b.p[0][0] - u) < 120 && Math.abs(b.p[0][1] - v) < 120 && inRing(u, v, b.p)); if (!h) continue;
        // Back to the face of the wall, high up but below the eaves.
        let back = d; while (back > 0 && inRing(x + sx * back, z + sz * back, h.p)) back -= 0.02;
        const eave = Math.min(...h.p.map(([i, j]) => t.ground(i, j))) + h.h - 0.7; if (eave > y - 0.2) wall = [x + sx * back, Math.min(eave, y + 0.9), z + sz * back]; else break;
      }
      // Straight across if there is room, or else a little along the street.
      if (!taken) { if (!wall) post = hold(x, z, sx, sz, edge, y); } else find: for (let o = 0.7; o < 4.5; o += 0.3) for (const w of [0, 0.6, -0.6, 1.2, -1.2, 2, -2, 3, -3]) { const u = x + sx * (edge + o) + sz * w, v = z + sz * (edge + o) - sx * w; if (free(u, v) || rim(u, v, sx, sz)) { post = [u, v]; break find; } }
      // Lamps hung side by side over a wide street share their posts.
      const shared = !taken && !wall && post && list.flatMap((h) => h.poles).find((p) => Math.hypot(p[0] - post![0], p[1] - post![1]) < 6 && (p[0] - x) * sx + (p[1] - z) * sz > 2 && !housed(x, z, p[0], p[1], y));
      if (wall) ends.push(wall); else if (shared) ends.push([shared[0], foot(...shared) + top, shared[1]]); else if (post) { poles.push(post); const eye = foot(...post) + top; ends.push([post[0], taken ? Math.max(eye, y + 0.2) : eye, post[1]]); } // a tram's span never sags below its middle, however low the post stands
    }
    if (ends.length === 2) list.push({ x, z, y, a, ends, poles });
  }
  return list;
}
