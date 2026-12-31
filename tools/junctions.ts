/* eslint-disable @typescript-eslint/no-explicit-any -- it looks into what the graph keeps to itself */
// Looks at every turn that can be taken at every junction, from the lines alone and without riding: does the line of the bike turn in one smooth curve, and is there a kerb across it? Used by riding.ts and by the tests.
import type { Lanes } from '../src/game/lane';
import { beside, CUT, LATE, placeOn, steer } from '../src/game/rider';
import { ROADS, type RoadGraph, Route } from '../src/game/roads';
import { about, bearings, swing } from '../src/game/swing';
import type { AreaId } from '../src/areas';
import type { World } from '../src/world/data';
import { toWorld } from '../src/world/plane';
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
  /** What was asked for; degrees that the line swings one way and then back within 18 m, and that it turns in all within 25 m, and where. */ ask: 'left' | 'right' | null; sway: number; about: number; /** And at once, within ON_THE_SPOT metres. */ spot: number; at: Point;
}
const PACE = 5, ON_THE_SPOT = 1.2; // m/s and metres
const STEP = 0.4, SPAN = 34, deg = (a: number) => (a * 180) / Math.PI, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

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

/** Every turn a player can take, by pedalling or by asking, at every junction or at one in `every`. Make a `Rider` on the graph first: it tells where there is room to widen a corner, and without it the lines are smoother than those ridden. */
/** The numbers below `n` that are meant. */
const chosen = (which: number | readonly number[], n: number) => (typeof which === 'number' ? Array.from({ length: Math.ceil(n / which) }, (_, i) => i * which) : which);
export function turnings(graph: RoadGraph, world: Pick<World, 'nodes' | 'half'>, lanes?: Lanes, /** Every so many junctions, or their numbers. */ which: number | readonly number[] = 1): Turning[] {
  const near = (graph as any).near as Leg[][], out: Turning[] = [], rim = world.half - 60, len = graph.length;
  const before = (f: Leg) => { const legs = [f]; let d = len[f.edge]; while (d < SPAN + 2 && legs.length < 9) {
    const l = legs[0], n = l.dir === 1 ? graph.edges[l.edge].a : graph.edges[l.edge].b;
    const prev = near[n].filter((q) => q.edge !== l.edge).map((q): Leg => ({ edge: q.edge, dir: q.dir === 1 ? -1 : 1 })).filter((q) => !graph.against(q) && graph.choose(q, null).leg.edge === l.edge).sort((p, q) => Math.abs(graph.angle(p, l)) - Math.abs(graph.angle(q, l)))[0];
    if (!prev) break; legs.unshift(prev); d += len[prev.edge]; }
    // Each step was chosen without what was ridden before it. Where that makes a difference, nobody comes from further back.
    for (let k = legs.length - 2; k >= 0; k--) if (graph.choose(legs[k], null, undefined, legs.slice(0, k)).leg.edge !== legs[k + 1].edge) return legs.slice(k + 1); return legs; };
  /** Does anybody ride this way, by pedalling or by asking? Links of a few metres between two streets may be on nobody's way in one direction. */
  const into = (l: Leg) => near[l.dir === 1 ? graph.edges[l.edge].a : graph.edges[l.edge].b].filter((q) => q.edge !== l.edge).map((q): Leg => ({ edge: q.edge, dir: q.dir === 1 ? -1 : 1 }));
  const taken = (f: Leg, past: Leg[]) => past.length > 1 || len[f.edge] > 15 || !into(f).length || [...into(f), ...into(f).flatMap(into)].some((q) => !graph.against(q) && ([null, 'left', 'right'] as const).some((ask) => graph.choose(q, ask).way.some((l) => l.edge === f.edge && l.dir === f.dir)));
  chosen(which, near.length).forEach((n) => { const there = near[n], [x, z] = world.nodes[n]; if (Math.max(Math.abs(x), Math.abs(z)) > rim) return; for (const i of there) {
    const f: Leg = { edge: i.edge, dir: i.dir === 1 ? -1 : 1 }, past = before(f), seen = new Set<string>(); if (graph.against(f) || !taken(f, past)) continue; // nobody comes that way
    for (const ask of [null, 'left', 'right'] as const) {
      const { leg, way } = graph.choose(f, ask, undefined, past.slice(0, -1)), key = way.map((l) => l.edge).join(); if (leg.edge === f.edge || seen.has(key)) continue; seen.add(key);
      const legs = [...past, ...way]; let on = way.reduce((s, l) => s + len[l.edge], 0); while (on < SPAN + 2 && legs.length < 16) { const c = graph.choose(legs[legs.length - 1], null, undefined, legs.slice(-9, -1)).leg; if (c.edge === legs[legs.length - 1].edge) break; legs.push(c); on += len[c.edge]; }
      const at: number[] = []; let all = 0; for (const l of legs) { at.push(all); all += len[l.edge]; } const node = at[past.length], a = Math.max(0, node - SPAN), N = Math.floor((Math.min(all, node + SPAN) - a) / STEP); if (N < 40) continue;
      // Ridden by a route as the game's own, with the place on the road changed as the rider changes it.
      const ride = (inTheMiddle: boolean) => {
        const p = graph.pose(legs[0], a), route = new Route(graph, p.x, p.z, 0), own = route as any; own.legs = legs.map((l) => ({ ...l })); own.index = 0; own.s = a; own.soft = []; own.checked = -a; own.gone = 0; own.plan();
        const l: Point[] = [], usual = () => placeOn(route, graph, lanes), wish = () => { const [least, most] = route.corner(CUT), u = usual(), edge = Math.max(0.3, u, route.edge.w / 2 - 0.3); return [u, Math.max(-edge, Math.min(edge, least > most ? (least + most) / 2 : Math.max(least, Math.min(most, u))))]; };
        let off = inTheMiddle ? 0 : wish()[1], veer = 0; for (let k = 0; k < N; k++) { const q = route.sample(0, () => off, 16); l.push([q.x, q.z]); route.advance(STEP); if (!inTheMiddle) { const [u, to] = wish(), wide = Math.abs(to - u) > 0.05; veer = steer(off, veer, to, wide ? route.corner(LATE) : [-Infinity, Infinity], beside(route.edge, off, to) ? 2 : wide ? 1 : 0, 0, PACE, STEP); off += veer * STEP; } }
        return l;
      };
      const line = ride(false), s = shape(line), g = shape(ride(true)), b = bearings(line), from = b.s.findIndex((d) => d > node - a - 10), sw = swing(b.h, b.s, undefined, from), ab = about(b.h, b.s, undefined, from);
      out.push({ x, z, from: f.edge, to: leg.edge, ask, sway: sw.least, about: ab.most, spot: about(b.h, b.s, ON_THE_SPOT, from).most, at: line[b.i[sw.least > 60 ? sw.at[1] : ab.at] ?? 0], street: ROADS.has(graph.edges[f.edge].k) || ROADS.has(graph.edges[leg.edge].k), legs, line, net: s.net, wrong: s.wrong, given: g.wrong, tight: s.tight, givenTight: g.tight });
    }
  } });
  return out;
}

/** Real hairpins and drives, each looked at from above: [x, z, metres round it]. */
export const REAL: Partial<Record<string, [number, number, number, string][]>> = {
  kuusisaari: [[209, 732, 12, 'turning circle'], [-121, -376, 14, 'turning circle']],
  munkkiniemi: [
    [354, 659, 16, 'ramps of a yard, drawn with hairpins'], [329, 686, 12, 'the lower end of the same'], [479, 184, 10, 'cycle crossing in the middle of a wide junction'],
    [-183, -1114, 14, 'end of a street with a path back into it'], [-291, 163, 14, 'drive round a car park'], [765, -548, 10, 'path beside a court'], [-663, -637, 10, 'path that turns back above a slope'],
    [1140, 727, 10, 'path that starts across a drive'], [-966, -362, 10, 'fork of two paths'], [-99, -881, 8, 'cycle path that bends to a crossing before it meets the street'],
    [512, -254, 10, 'two drives a little apart on either side of a street'], [185, 629, 12, 'cycle crossing between two carriageways'],
  ],
  otaniemi: [
    [51, 338, 14, 'turning circle'], [500, 312, 16, 'round a yard'], [526, 406, 12, 'loading yard'], [90, -328, 12, 'drives in a yard'],
    [578, -503, 14, 'path behind a yard'], [177, 757, 16, 'turning circle of a square'], [188, 343, 12, 'cycle ramp up to a bridge'], [-533, -392, 12, 'yard'], [-83, 878, 12, 'drive to a yard'],
    [178, -326, 14, 'yard where a drive, a cycle path and a footway cross'], [-502, -62, 14, 'slip road that meets the main road at a short link'],
  ],
  lauttasaari: [ [-1361, 253, 14, 'path between allotments'], [-230, 1387, 20, 'path round a small lawn'], [499, -354, 22, 'yard with short drives'], [386, -272, 14, 'turning circle'], [1336, -1043, 14, 'turning place'], [1306, -660, 18, 'round a square'], [251, -668, 14, 'turning circle'],
    [-1144, 464, 14, 'path round a hut'], [1270, -904, 14, 'turning circle of a square'], [-332, 1273, 12, 'path up a slope'], [787, -307, 12, 'drive round a house'], [664, -149, 12, 'drive to a yard'], [-535, -315, 10, 'fork of two paths'], [-1135, -1220, 10, 'path that joins a street backwards'], [-767, -106, 10, 'fork of two paths'], [-909, -720, 10, 'fork of two drives'], [8, 1120, 20, 'path round the rock at the tip of a cape, where all ways lead back'], [140, -168, 10, 'path that ends at a drive beside a street'], [474, 1238, 10, 'link between two paths'], [178, 533, 14, 'drive round a small island'],
    [7, -273, 10, 'drive that jogs over a pavement'], [576, 648, 10, 'cycle path that joins a street over its forecourt'],
    [1588, -810, 14, 'cycle path that ends at a turning loop'], [-1410, -419, 14, 'turning loop at the end of a street'], [52, -346, 12, 'square that opens to a street corner'], [305, -425, 14, 'drive round a small house'],
    [187, 420, 10, 'drive with an S-bend'], [380, -223, 12, 'drive with an S-bend'], [-71, 459, 12, 'drives with an S-bend'], [310, 286, 12, 'cycle path beside a street, reached over a drive'],
  ],
};
/** Those of one sheet in its own metres, or of all in the world's. */
export const realAt = (id: string) => (id === 'world' ? Object.entries(REAL).flatMap(([k, l]) => l!.map(([x, z, r, why]) => [...toWorld(k as AreaId, x, z), r, why] as [number, number, number, string])) : REAL[id] ?? []);
/** Does the bike swing far one way and then back, go round in a loop, or turn on the spot? Nothing is left out because the map draws it so: it is the way through the junction that must make sense. */
export const isHook = (t: Turning, area = '') => (t.sway >= 70 || t.about > 200 || t.spot > 100) && !realAt(area).some(([x, z, r]) => Math.hypot(x - t.at[0], z - t.at[1]) < r);

export interface Stray { x: number; z: number; h: number; kind: 'across' | 'strip' | 'crumb'; e: number }
/** Kerbs in the way: across the line that is ridden, standing along the middle of a street, or round a crumb of ground lying in the asphalt (then `h` is its area). */
export function strayKerbs(graph: RoadGraph, terrain: Terrain, turns: Turning[], over: (x: number, z: number) => boolean, /** Every so many streets, or their numbers. */ which: number | readonly number[] = 1, /** Where to look for crumbs. */ squares: Square[] = [{ x: 0, z: 0, half: terrain.half }]): Stray[] {
  const best = new Map<string, Stray>(), RISE = 0.045;
  const hit = (kind: Stray['kind'], x: number, z: number, h: number, e: number) => { const key = `${kind}|${Math.round(x / 5)},${Math.round(z / 5)}`, was = best.get(key); if (!was || h > was.h) best.set(key, { kind, x: +x.toFixed(1), z: +z.toFixed(1), h: +h.toFixed(3), e }); };
  const at = (x: number, z: number) => (terrain.deck(x, z) != null || terrain.bores.some((b) => b.covers(x, z)) /* the street above is another floor */ || over(x, z) ? null : terrain.street(x, z));
  const walk = (ax: number, az: number, bx: number, bz: number, kind: Stray['kind'], e: number) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1); let was: number | null = null; for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, y = at(x, z); if (y != null && was != null && Math.abs(y - was) > RISE && Math.abs(y - was) < 0.6 /* more is the side of another floor */) hit(kind, x, z, Math.abs(y - was), e); was = y; } };
  for (const t of turns) for (let k = 2; k < t.line.length; k += 2) walk(...t.line[k - 2], ...t.line[k], 'across', t.to);
  chosen(which, graph.edges.length).forEach((i) => { const e = graph.edges[i]; if (!ROADS.has(e.k) || e.x || e.t || e.w < 4) return; for (let s = 1; s < graph.length[i] - 1; s += 1) { const p = graph.pose({ edge: i, dir: 1 }, s), o = e.w / 4; walk(p.x + p.dz * o, p.z - p.dx * o, p.x - p.dz * o, p.z + p.dx * o, 'strip', i); } });
  for (const s of squares) for (const c of crumbs(terrain, s)) hit('crumb', c.x, c.z, c.area, graph.nearest(c.x, c.z).edge);
  return [...best.values()].sort((a, b) => b.h - a.h);
}

/** A square to look at, by its middle; `mine` leaves out what belongs to another. */
export interface Square { x: number; z: number; half: number; mine?: (x: number, z: number) => boolean }
/** Raised pieces of up to 6 m2 with asphalt all round. Setts, slabs and kerbstones are laid there on purpose, and a small bed may be. */
export function crumbs(terrain: Terrain, { x: mx, z: mz, half, mine }: Square = { x: 0, z: 0, half: terrain.half }): { x: number; z: number; area: number }[] {
  const n = half * 4, X = (i: number) => (i + 0.5) / 2 - half + mx, Z = (j: number) => (j + 0.5) / 2 - half + mz, cls = new Uint8Array(n * n), seen = new Uint8Array(n * n), out: { x: number; z: number; area: number }[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cls[j * n + i] = mine && !mine(X(i), Z(j)) ? 255 : terrain.surface(X(i), Z(j));
  for (let s = 0; s < n * n; s++) {
    if (seen[s] || isRoad(cls[s]) || cls[s] === 255) continue;
    const q = [s]; seen[s] = 1; let open = false, laid = 0, green = 0;
    for (let k = 0; k < q.length; k++) {
      const v = q[k], i = v % n, c = cls[v]; if (i === 0 || i === n - 1 || v < n || v >= n * (n - 1) || c >= 128) open = true; if (c === 3 || c === 4 || c === 12) laid++; else if (c >= 6 && c <= 8 || c === 11) green++;
      for (const o of [1, -1, n, -n, n + 1, n - 1, -n - 1, 1 - n]) { const u = v + o; if (u < 0 || u >= n * n || seen[u] || isRoad(cls[u])) continue; if (cls[u] === 255) { open = true; continue; } seen[u] = 1; q.push(u); }
    }
    if (!open && q.length <= 24 && laid < 4 && green < 8) out.push({ x: X(q[0] % n), z: Z(Math.floor(q[0] / n)), area: q.length / 4 });
  }
  return out;
}
