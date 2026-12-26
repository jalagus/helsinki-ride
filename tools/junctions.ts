/* eslint-disable @typescript-eslint/no-explicit-any -- it looks into what the graph keeps to itself */
// Looks at every turn that can be taken at every junction, from the lines alone and without riding: does the line of the bike turn in one smooth curve, and is there a kerb across it? Used by riding.ts and by the tests.
import { keepRight } from '../src/game/rider';
import { roomInside, ROADS, type RoadGraph } from '../src/game/roads';
import type { World } from '../src/world/data';
import type { Terrain } from '../src/world/terrain';

/** Laid a kerb lower than what is beside it: asphalt and the setts of streets. */
const isRoad = (s: number) => s === 1 || s === 16;

type Leg = { edge: number; dir: 1 | -1 };
type Point = [number, number];
export interface Turning {
  x: number; z: number; from: number; to: number; street: boolean; legs: Leg[]; /** The line that is ridden, a point every STEP metres. */ line: Point[];
  /** Degrees between the heading before the junction and after it, and how much the line turns the other way on the way there. */ net: number; wrong: number;
  /** The same for the middle of the ways themselves, with corners rounded alike. */ given: number;
  /** One over the radius of the tightest circle on the line, in metres. */ tight: number; givenTight: number;
}
const STEP = 0.4, SPAN = 22, HALF = 16, deg = (a: number) => (a * 180) / Math.PI, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Turns of a line: to the lesser side, over all, and the tightest circle. */
function shape(l: Point[]) {
  let left = 0, right = 0, tight = 0, was: number | null = null, fine: number | null = null;
  for (let k = 1; k < l.length; k++) {
    const dx = l[k][0] - l[k - 1][0], dz = l[k][1] - l[k - 1][1], h = Math.atan2(dx, dz); if (fine != null) tight = Math.max(tight, Math.abs(wrap(h - fine)) / Math.max(0.06, Math.hypot(dx, dz))); fine = h;
    if (k % 2) continue; const ex = l[k][0] - l[k - 2][0], ez = l[k][1] - l[k - 2][1]; if (Math.hypot(ex, ez) < 0.05) continue;
    const g = Math.atan2(ex, ez); if (was != null) { const d = wrap(g - was); if (d > 0) left += d; else right -= d; } was = g;
  }
  return { wrong: deg(Math.min(left, right)), net: deg(left - right), tight };
}

/** Every turn a player can take, by pedalling or by asking. */
export function turnings(graph: RoadGraph, world: Pick<World, 'nodes' | 'half'>): Turning[] {
  const near = (graph as any).near as Leg[][], out: Turning[] = [], rim = world.half - 60, len = graph.length;
  const before = (f: Leg) => { const legs = [f]; let d = len[f.edge]; while (d < SPAN + 2 && legs.length < 9) {
    const l = legs[0], n = l.dir === 1 ? graph.edges[l.edge].a : graph.edges[l.edge].b;
    const prev = near[n].filter((q) => q.edge !== l.edge).map((q): Leg => ({ edge: q.edge, dir: q.dir === 1 ? -1 : 1 })).filter((q) => graph.choose(q, null).leg.edge === l.edge).sort((p, q) => Math.abs(graph.angle(p, l)) - Math.abs(graph.angle(q, l)))[0];
    if (!prev) break; legs.unshift(prev); d += len[prev.edge]; } return legs; };
  near.forEach((there, n) => { const [x, z] = world.nodes[n]; if (Math.max(Math.abs(x), Math.abs(z)) > rim) return; for (const i of there) {
    const f: Leg = { edge: i.edge, dir: i.dir === 1 ? -1 : 1 }, past = before(f), seen = new Set<number>();
    for (const ask of [null, 'left', 'right'] as const) {
      const { leg } = graph.choose(f, ask, undefined, past.slice(0, -1)); if (leg.edge === f.edge || seen.has(leg.edge)) continue; seen.add(leg.edge);
      const legs = [...past, leg]; let on = len[leg.edge]; while (on < SPAN + 2 && legs.length < 16) { const c = graph.choose(legs[legs.length - 1], null, undefined, legs.slice(-9, -1)).leg; if (c.edge === legs[legs.length - 1].edge) break; legs.push(c); on += len[c.edge]; }
      const at: number[] = []; let all = 0; for (const l of legs) { at.push(all); all += len[l.edge]; } const node = at[past.length], a = Math.max(0, node - SPAN), N = Math.floor((Math.min(all, node + SPAN) - a) / STEP); if (N < 40) continue;
      let q = 0; const fine = Array.from({ length: N * 4 + 1 }, (_, k) => { const s = a + (k * STEP) / 4; while (q < legs.length - 1 && s > at[q + 1]) q++; return { ...graph.pose(legs[q], s - at[q]), e: graph.edges[legs[q].edge] }; }), R = (k: number) => fine[Math.max(0, Math.min(N, k)) * 4];
      // The place on the road, changed as the rider changes it.
      let off = keepRight(fine[0].e); const offs = Array.from({ length: N + 1 }, (_, k) => {
        let most = Infinity, least = -Infinity; for (let j = k - HALF; j <= k + 40; j += 2) { const p = R(j - 8), r = R(j + 8), t = Math.atan2(p.dx * r.dz - p.dz * r.dx, p.dx * r.dx + p.dz * r.dz); if (t > 0.9) most = Math.min(most, roomInside(t)); else if (t < -0.9) least = Math.max(least, -roomInside(-t)); }
        const e = R(k).e, usual = keepRight(e), edge = Math.max(0.3, e.w / 2 - 0.3), to = Math.max(-edge, Math.min(edge, least > most ? (least + most) / 2 : Math.max(least, Math.min(most, usual))));
        off += Math.max(-0.24, Math.min(0.24, (to - off) * (Math.abs(to - usual) > 0.05 ? 0.45 : 0.15))) * STEP; return off; });
      const round = (side: (k: number) => number) => Array.from({ length: N + 1 - 2 * HALF }, (_, k): Point => { let px = 0, pz = 0, w = 0; const o = side(k + HALF); for (let j = -4 * HALF; j <= 4 * HALF; j++) { const p = fine[(k + HALF) * 4 + j], v = 1 - Math.abs(j) / (4 * HALF + 1); px += (p.x - p.dz * o) * v; pz += (p.z + p.dx * o) * v; w += v; } return [px / w, pz / w]; });
      const line = round((k) => offs[k]), s = shape(line), g = shape(round(() => 0));
      out.push({ x, z, from: f.edge, to: leg.edge, street: ROADS.has(graph.edges[f.edge].k) || ROADS.has(graph.edges[leg.edge].k), legs, line, net: s.net, wrong: s.wrong, given: g.wrong, tight: s.tight, givenTight: g.tight });
    }
  } });
  return out;
}

/** Does the bike turn on the spot, fold back or swerve in a way that the map's own line does not? A turn right round, a corner of over 120 degrees and a zigzag that is on the ground are what they are. */
export const isHook = (t: Turning) => (t.tight > 2.5 || t.wrong - t.given > 30) && Math.abs(t.net) < 125 && t.given < 60 && t.givenTight < 1.2;

export interface Stray { x: number; z: number; h: number; kind: 'across' | 'strip' | 'crumb'; e: number }
/** Kerbs in the way: across the line that is ridden, standing along the middle of a street, or round a crumb of ground lying in the asphalt (then `h` is its area). */
export function strayKerbs(graph: RoadGraph, terrain: Terrain, turns: Turning[], over: (x: number, z: number) => boolean): Stray[] {
  const best = new Map<string, Stray>(), RISE = 0.045;
  const hit = (kind: Stray['kind'], x: number, z: number, h: number, e: number) => { const key = `${kind}|${Math.round(x / 5)},${Math.round(z / 5)}`, was = best.get(key); if (!was || h > was.h) best.set(key, { kind, x: +x.toFixed(1), z: +z.toFixed(1), h: +h.toFixed(3), e }); };
  const at = (x: number, z: number) => (terrain.deck(x, z) != null || over(x, z) ? null : terrain.street(x, z));
  const walk = (ax: number, az: number, bx: number, bz: number, kind: Stray['kind'], e: number) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1); let was: number | null = null; for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, y = at(x, z); if (y != null && was != null && Math.abs(y - was) > RISE) hit(kind, x, z, Math.abs(y - was), e); was = y; } };
  for (const t of turns) for (let k = 2; k < t.line.length; k += 2) walk(...t.line[k - 2], ...t.line[k], 'across', t.to);
  graph.edges.forEach((e, i) => { if (!ROADS.has(e.k) || e.x || e.t || e.w < 4) return; for (let s = 1; s < graph.length[i] - 1; s += 1) { const p = graph.pose({ edge: i, dir: 1 }, s), o = e.w / 4; walk(p.x + p.dz * o, p.z - p.dx * o, p.x - p.dz * o, p.z + p.dx * o, 'strip', i); } });
  for (const c of crumbs(terrain)) hit('crumb', c.x, c.z, c.area, graph.nearest(c.x, c.z).edge);
  return [...best.values()].sort((a, b) => b.h - a.h);
}

/** Raised pieces of up to 6 m2 with asphalt all round. Setts, slabs and kerbstones are laid there on purpose, and a small bed may be. */
export function crumbs(terrain: Terrain): { x: number; z: number; area: number }[] {
  const n = terrain.half * 4, of = (i: number) => (i + 0.5) / 2 - terrain.half, cls = new Uint8Array(n * n), seen = new Uint8Array(n * n), out: { x: number; z: number; area: number }[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cls[j * n + i] = terrain.surface(of(i), of(j));
  for (let s = 0; s < n * n; s++) {
    if (seen[s] || isRoad(cls[s]) || cls[s] === 255) continue;
    const q = [s]; seen[s] = 1; let open = false, laid = 0, green = 0;
    for (let k = 0; k < q.length; k++) {
      const v = q[k], i = v % n, c = cls[v]; if (i === 0 || i === n - 1 || v < n || v >= n * (n - 1) || c >= 128) open = true; if (c === 3 || c === 4 || c === 12) laid++; else if (c >= 6 && c <= 8 || c === 11) green++;
      for (const o of [1, -1, n, -n, n + 1, n - 1, -n - 1, 1 - n]) { const u = v + o; if (u < 0 || u >= n * n || seen[u] || isRoad(cls[u])) continue; if (cls[u] === 255) { open = true; continue; } seen[u] = 1; q.push(u); }
    }
    if (!open && q.length <= 24 && laid < 4 && green < 8) out.push({ x: of(q[0] % n), z: of(Math.floor(q[0] / n)), area: q.length / 4 });
  }
  return out;
}
