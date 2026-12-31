// Traffic lights. The map says where there are any (tools/map/signals.py); the stop lines, the masts and the turns each junction takes are worked out here.
// Everyone in the life of the town asks `hold()`; the player rides as they like.
import { named } from '../draw/kinds';
import * as THREE from 'three';
import { pooled } from './pool';
import type { World } from './data';
import { fences, hang } from './hung';
import { dress, join, painted, soft, type Stuff, turned } from './propKit';
import { overhead, Track, tracksOf } from './rails';
import { lanesNear, railsNear, TRAM_ROOM, waysNear } from './signs';
import { SOLID, WATER } from './surfaces';
import type { Terrain } from './terrain';

export type Goer = 'car' | 'bike' | 'foot' | 'tram';
type Kind = 'road' | 'walk' | 'tram';
/** A line where those who go along (dx, dz) wait: a road's own stop line, a kerb, or before the junction on a track. `left` and `right` are how far it reaches. */
export interface Gate { kind: Kind; x: number; z: number; dx: number; dz: number; left: number; right: number; turn: number }
/** One of the turns that a junction takes: seconds of green, of amber (for walkers: too late to set out), and until whoever set out last is across. */
export interface Turn { kind: Kind; axis: number; green: number; amber: number; clear: number; /** Only when a tram asks for it. */ asked: boolean }
interface Head { x: number; y: number; z: number; a: number; look: 'car' | 'walk' | 'bike' | 'tram'; turn: number }
export interface Post { x: number; z: number; tall: number; /** An arm over the road: which way, and how long. */ arm?: [number, number, number]; heads: Head[] }
export interface Junction { x: number; z: number; r: number; gates: Gate[]; turns: Turn[]; posts: Post[]; /** Masts for which there was no room. */ missed: number }
interface Crossing { x: number; z: number; nx: number; nz: number; lo: number; hi: number }

const ROAD = 1, KERB = 12, PAINT = 16, RUBBER = 17;
/** Points this near each other belong to one junction, m. */
const JOINED = 27;
/** Metres from the middle of a crossing to the stop line, as `build.py` paints it. */
const LINE = 4.4;
/** The longest way over a road that is walked on one green, m. */
const LONG = 26;
/** A tram's length, how fast it and a walker clear a junction, m and m/s. */
const TRAM = 27, TRAM_PACE = 8, WALK_PACE = 1.1;
/** Nearer than this to the line they are over it, m from their middle (a tram: from its nose). Small for cyclists, who stop right at it: with more, they forgot the line while still braking. */
const OVER: Record<Goer, number> = { car: 1.6, bike: 0.05, foot: 0, tram: 0.3 };
/** People on foot have not forgotten the line this far beyond it, m: they are still on the pavement there. And they mean to cross if their way leads this far into the road over the next steps, however they come round the corner. */
const LATE = 0.3, INTO = 1.1;
/** How hard they brake at most for an amber light, m/s². */
const EASY = 2.4;
const CARS = new Set(['trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street', 'motorway_link']);
/** The angle between two lines, whichever way they are run. */
const apart = (a: number, b: number) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); };

const DONE = new WeakMap<object, Junction[]>();
/** Every junction with lights on this map. The result is kept, for signs and posts have to know of it too. */
export const junctionsAs = (world: World, list: Junction[]) => void DONE.set(world, list);
export function junctions(world: World, t: Terrain): Junction[] {
  const known = DONE.get(world); if (known) return known;
  const points = world.signals ?? [], own = points.map((_, i) => i), root = (i: number): number => (own[i] === i ? i : (own[i] = root(own[i])));
  points.forEach((p, i) => points.forEach((q, j) => { if (j > i && Math.hypot(p[0] - q[0], p[1] - q[1]) < JOINED) own[root(j)] = root(i); }));
  const all = new Map<number, typeof points>(); points.forEach((p, i) => { const k = root(i); all.set(k, [...(all.get(k) ?? []), p]); });
  // Where streets for cars meet.
  const legs = world.nodes.map(() => 0); for (const e of world.edges) if (CARS.has(e.k) && !e.t) { legs[e.a]++; legs[e.b]++; }
  const meets = world.nodes.filter((_, i) => legs[i] > 2), list: Junction[] = [], room = roomFor(world, t);
  for (const l of all.values()) { const j = junction(world, t, l, meets, room); if (j) list.push(j); }
  DONE.set(world, list); return list;
}

function junction(world: World, t: Terrain, points: NonNullable<World['signals']>, meets: number[][], room: ReturnType<typeof roomFor>): Junction | null {
  const hard = (x: number, z: number) => { const c = t.surface(x, z); return c === ROAD || c === PAINT; };
  /** Metres of asphalt from a point to one side. */
  const reach = (x: number, z: number, nx: number, nz: number) => { let w = 0; while (w < 15 && hard(x + nx * (w + 0.25), z + nz * (w + 0.25))) w += 0.25; return w; };
  const near = meets.filter(([x, z]) => points.some((p) => Math.hypot(p[0] - x, p[1] - z) < 34)), gates: Gate[] = [], crossings: Crossing[] = [], tracks = tracksOf(world, t);
  /** Is it towards the middle of the junction that (dx, dz) leads? Where no roads meet both ways do. */
  const inward = (x: number, z: number, dx: number, dz: number) => { let best = 1e9, along = 0; for (const [u, v] of near) { const d = Math.hypot(u - x, v - z); if (d < best) { best = d; along = (u - x) * dx + (v - z) * dz; } } return along > -3; };
  const line = (x: number, z: number, dx: number, dz: number, one: boolean) => {
    // Before the bed of a tram that is crossed on the way in, too.
    let back = 0; for (let s = 0; s < 13; s += 0.5) if (tracks.some((q) => crosses(q, x - dx * s, z - dz * s, dx, dz))) back = s + 2.6;
    x -= dx * back; z -= dz * back; const right = reach(x, z, -dz, dx), left = reach(x, z, dz, -dx); if (right + left < 2) return;
    if (!gates.some((g) => g.dx * dx + g.dz * dz > 0.8 && Math.abs((x - g.x) * -g.dz + (z - g.z) * g.dx) < 3 && Math.abs((x - g.x) * g.dx + (z - g.z) * g.dz) < 9)) gates.push({ kind: 'road', x, z, dx, dz, left: one ? left + 0.4 : 1.2, right: right + 0.4, turn: 0 });
  };
  for (const [x, z, kind, dx, dz, way] of points) if (kind === 1) {
    for (const w of way ? [way] : [1, -1]) if (inward(x, z, dx * w, dz * w)) line(x - dx * w * LINE, z - dz * w * LINE, dx * w, dz * w, !!way);
    const hi = reach(x, z, -dz, dx), lo = reach(x, z, dz, -dx); if (hi + lo > 2.5) crossings.push({ x, z, nx: -dz, nz: dx, lo: -lo, hi });
  }
  for (const [x, z, kind, dx, dz, way] of points) if (kind === 0) {
    for (const w of way ? [way] : [1, -1]) {
      const u = dx * w, v = dz * w; if (!inward(x, z, u, v) || (!way && !near.length)) continue;
      // The line painted at the crossing just beyond is the one that counts.
      if (!gates.some((g) => { const a = (g.x - x) * u + (g.z - z) * v, o = (g.x - x) * -v + (g.z - z) * u; return g.dx * u + g.dz * v > 0.8 && a > -8 && a < 20 && Math.abs(o) < 5; })) line(x, z, u, v, !!way);
    }
  } else if (kind === 2) for (const e of world.edges) if (CARS.has(e.k) && !e.t) for (const from of [true, false]) {
    const n = world.nodes[from ? e.a : e.b]; if (Math.hypot(n[0] - x, n[1] - z) > 4 || (e.o && from)) continue;
    let s = 10; const p = from ? e.p : [...e.p].reverse(); for (let i = 1; i < p.length; i++) { const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (l < s) { s -= l; continue; } const u = (p[i - 1][0] - p[i][0]) / l, v = (p[i - 1][1] - p[i][1]) / l; line(p[i - 1][0] - u * s, p[i - 1][1] - v * s, u, v, !!e.o); break; }
  }
  // Two halves of one crossing are walked at one go where a tram's bed lies between them.
  for (let i = 0; i < crossings.length; i++) for (let j = crossings.length - 1; j > i; j--) {
    const a = crossings[i], b = crossings[j], along = (b.x - a.x) * a.nx + (b.z - a.z) * a.nz, off = Math.abs((b.x - a.x) * -a.nz + (b.z - a.z) * a.nx), turned = a.nx * b.nx + a.nz * b.nz;
    if (off > 4 || Math.abs(turned) < 0.85) continue; const lo = along + (turned > 0 ? b.lo : -b.hi), hi = along + (turned > 0 ? b.hi : -b.lo), gap = Math.max(lo - a.hi, a.lo - hi);
    if (Math.max(a.hi, hi) - Math.min(a.lo, lo) > LONG) continue; // too far for one go: they wait halfway
    if (gap < 1.2 || (gap < 12 && trackBetween(tracks, a, gap > 0 && lo > a.hi ? a.hi : hi, lo > a.hi ? lo : a.lo))) { a.lo = Math.min(a.lo, lo); a.hi = Math.max(a.hi, hi); crossings.splice(j, 1); }
  }
  // A bed beside the road is crossed with it.
  const taken = (own: Crossing, x: number, z: number) => crossings.some((c) => { const o = (x - c.x) * c.nx + (z - c.z) * c.nz; return c !== own && Math.abs((x - c.x) * -c.nz + (z - c.z) * c.nx) < 3 && o > c.lo - 0.3 && o < c.hi + 0.3; });
  for (const c of crossings) for (const side of [1, -1] as const) { const from = side > 0 ? c.hi : -c.lo; for (let s = 1; s < 9; s += 0.5) { const o = (from + s) * side; if (taken(c, c.x + c.nx * o, c.z + c.nz * o)) break; if (tracks.some((q) => q.near(c.x + c.nx * o, c.z + c.nz * o) < 0.4)) { if (side > 0) c.hi = from + s + 1.9; else c.lo = -(from + s + 1.9); } } }
  for (const c of crossings) for (const side of [1, -1]) { const o = side > 0 ? c.hi + 0.35 : c.lo - 0.35; gates.push({ kind: 'walk', x: c.x + c.nx * o, z: c.z + c.nz * o, dx: -c.nx * side, dz: -c.nz * side, left: 4.2, right: 4.2, turn: 0 }); }

  // Turns: one for each direction of the roads, one for walkers, and one for trams that go neither way straight.
  const turns: Turn[] = [], roads = gates.filter((g) => g.kind === 'road');
  for (const g of roads) { const a = Math.atan2(g.dx, g.dz); let k = turns.findIndex((q) => apart(q.axis, a) < 0.7); if (k < 0) k = turns.push({ kind: 'road', axis: a, green: 10, amber: 3, clear: 3, asked: false }) - 1; g.turn = k; }
  const spots = [...gates.map((g) => [g.x, g.z]), ...crossings.map((c) => [c.x, c.z])];
  tracks.forEach((q) => { for (const [from, to] of stretches(q, spots)) {
    const lines = crossings.flatMap((c) => { for (let s = from; s < to; s += 0.5) { const p = q.pose(s), o = (p.x - c.x) * c.nx + (p.z - c.z) * c.nz, off = Math.abs((p.x - c.x) * -c.nz + (p.z - c.z) * c.nx); if (off < 0.6 && o > c.lo - 1 && o < c.hi + 1) return [s - 4]; } return []; });
    let at = Infinity; for (const g of roads) for (let s = from; s < to; s += 0.5) { const p = q.pose(s); if (p.dx * g.dx + p.dz * g.dz > 0.8 && Math.abs((p.x - g.x) * -g.dz + (p.z - g.z) * g.dx) < 14 && Math.abs((p.x - g.x) * g.dx + (p.z - g.z) * g.dz) < 0.5) at = Math.min(at, s); }
    if (at === Infinity) for (let s = from; s < to; s += 0.5) { const p = q.pose(s); if (hard(p.x, p.z)) { at = s - 3; break; } }
    at = Math.min(at, ...lines); if (at === Infinity || at < 1) continue;
    const a = q.pose(at), b = q.pose(Math.min(q.length, to)), one = Math.atan2(a.dx, a.dz), two = Math.atan2(b.dx, b.dz), clear = Math.min(10, (TRAM + Math.min(35, to - at)) / TRAM_PACE);
    let k = apart(one, two) < 0.6 ? turns.findIndex((w) => w.kind === 'road' && apart(w.axis, one) < 0.6 && apart(w.axis, two) < 0.6) : -1;
    if (k < 0) k = turns.findIndex((w) => w.kind === 'tram'); if (k < 0) k = turns.push({ kind: 'tram', axis: one, green: 8, amber: 3, clear, asked: true }) - 1;
    turns[k].clear = Math.max(turns[k].clear, clear); gates.push({ kind: 'tram', x: a.x, z: a.z, dx: a.dx, dz: a.dz, left: 0.8, right: 0.8, turn: k });
  } });
  if (crossings.length) { const wide = Math.max(...crossings.map((c) => c.hi - c.lo)), k = turns.push({ kind: 'walk', axis: 0, green: 8, amber: 3, clear: Math.max(3, wide / WALK_PACE - 2), asked: false }) - 1; for (const g of gates) if (g.kind === 'walk') g.turn = k; }
  if (turns.length < 2) return null; // nothing that could get in anybody's way
  // The main road has the longest green, as long as nobody else waits for more than a minute.
  const share = turns.map((q, k) => (q.kind === 'road' ? roads.filter((g) => g.turn === k).reduce((s, g) => s + g.right + g.left, 0) : 0)), main = share.indexOf(Math.max(...share)), round = turns.reduce((s, q) => s + (q.asked ? 0 : q.green + q.amber + q.clear), 0);
  if (turns[main].kind === 'road') turns[main].green = Math.max(8, Math.min(20, turns[main].green + 60 - round + 11));
  if (round > 66) for (const q of turns) if (q.kind === 'road') q.green = 8;
  const x = spots.reduce((s, p) => s + p[0], 0) / spots.length, z = spots.reduce((s, p) => s + p[1], 0) / spots.length, r = Math.max(...gates.map((g) => Math.hypot(g.x - x, g.z - z)));
  const stood = masts(world, t, gates, crossings, room, hard); return stood.posts.length > 1 ? { x, z, r, gates, turns, ...stood } : null;
}
const crosses = (q: Track, x: number, z: number, dx: number, dz: number) => { if (q.near(x, z) > 0.6) return false; const p = q.pose(q.nearest); return Math.abs(p.dx * dx + p.dz * dz) < 0.75; };
const trackBetween = (tracks: Track[], c: Crossing, from: number, to: number) => { for (let o = from; o <= to; o += 0.4) if (tracks.some((q) => q.near(c.x + c.nx * o, c.z + c.nz * o) < 0.5)) return true; return false; };
/** Where a track runs through a junction, as metres along it. */
function stretches(q: Track, spots: number[][]): [number, number][] {
  const out: [number, number][] = []; for (let s = 0; s < q.length; s += 1) { const p = q.pose(s); if (!spots.some(([x, z]) => Math.abs(p.x - x) < 11 && Math.abs(p.z - z) < 11)) continue; const last = out[out.length - 1]; if (last && s - last[1] < 24) last[1] = s; else out.push([s, s]); } return out.filter(([a, b]) => b - a > 4);
}

/** Says whether a mast may stand somewhere: out of every way, lane and track, behind the kerb and clear of what stands there already. */
function roomFor(world: World, t: Terrain) {
  const cell = (x: number, z: number) => `${Math.floor(x / 20)},${Math.floor(z / 20)}`, things = new Map<string, number[][]>(), put = (x: number, z: number, r: number) => { const k = cell(x, z), l = things.get(k); if (l) l.push([x, z, r]); else things.set(k, [[x, z, r]]); };
  if (world.signals?.length) {
    for (const [x, z, k] of world.trees) put(x, z, k === 'bush' ? 1 : 0.6); for (const [x, z] of world.lamps) put(x, z, 0.5); for (const [x, z] of world.bins) put(x, z, 0.6); for (const [x, z] of world.shelters) put(x, z, 2.6); for (const [x, z] of world.benches) put(x, z, 1.3); for (const [x, z] of world.cars ?? []) put(x, z, 2.6);
    for (const h of [...hang(world, t), ...(world.rails?.length ? overhead(world, t) : [])]) for (const [x, z] of h.poles) put(x, z, 0.5);
  }
  const fence = fences(world), rail = railsNear(world), lane = lanesNear(world), way = waysNear(world);
  return (x: number, z: number, strict: boolean) => [[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]].every(([i, j]) => { const c = t.surface(x + i, z + j); return c < SOLID && c !== WATER && c !== ROAD && c !== PAINT && c !== KERB && c !== RUBBER; })
    && !rail(x, z, TRAM_ROOM + 0.15) && !lane(x, z) && !way(x, z, strict ? 0.1 : 0) && t.deck(x, z) == null && !t.bores.some((b) => b.covers(x, z)) && (!strict || !fence(x, z, 0.15)) && [-20, 0, 20].every((i) => [-20, 0, 20].every((j) => (things.get(cell(x + i, z + j)) ?? []).every(([u, v, r]) => Math.hypot(u - x, v - z) > (strict ? r : 0.35))));
}

function masts(world: World, t: Terrain, gates: Gate[], crossings: Crossing[], room: ReturnType<typeof roomFor>, hard: (x: number, z: number) => boolean) {
  const posts: Post[] = []; let missed = 0;
  /** The first free spot, or a mast that stands near enough already. */
  const stand = (x: number, z: number, nx: number, nz: number, ax: number, az: number, along: readonly number[]): Post | null => {
    for (const strict of [true, false]) for (let o = 0; o < 3.4; o += 0.2) for (const s of along) {
      const u = x + nx * o + ax * s, v = z + nz * o + az * s, old = posts.find((p) => Math.hypot(p.x - u, p.z - v) < 0.9); if (old) return old;
      if (room(u, v, strict)) { const p: Post = { x: u, z: v, tall: 3.3, heads: [] }; posts.push(p); return p; }
    }
    return null;
  };
  /** Heads that look the same way hang one below another, others at the same height. */
  const hangOn = (p: Post, dx: number, dz: number, look: Head['look'], turn: number) => {
    const a = Math.atan2(dx, dz); if (p.heads.some((h) => h.look === look && Math.cos(h.a - a) > 0.7)) return;
    const y = look === 'car' ? 2.75 : look === 'walk' ? 2.3 : look === 'bike' ? 1.72 : 2.75; p.heads.push({ x: p.x + Math.sin(a) * 0.17, y, z: p.z + Math.cos(a) * 0.17, a, look, turn });
  };
  const cycles = world.edges.filter((e) => e.k === 'cycleway' && !e.t), cycled = (c: Crossing) => cycles.some((e) => e.p.some((q, i) => { if (!i) return false; const [ax, az] = e.p[i - 1], ux = q[0] - ax, uz = q[1] - az, l = Math.hypot(ux, uz) || 1, k = Math.max(0, Math.min(1, ((c.x - ax) * ux + (c.z - az) * uz) / (l * l))); return Math.hypot(c.x - ax - ux * k, c.z - az - uz * k) < 3.5 && Math.abs(ux * c.nx + uz * c.nz) / l > 0.7; }));
  for (const g of gates) if (g.kind === 'road') {
    const nx = -g.dz, nz = g.dx, right = stand(g.x + nx * (g.right + 0.2), g.z + nz * (g.right + 0.2), nx, nz, g.dx, g.dz, [1.5, 0.9, 2.1, 0.3, 2.7, -0.5, -1.2]);
    if (!right) { missed++; continue; } hangOn(right, -g.dx, -g.dz, 'car', g.turn);
    // Over a wide approach one more hangs on an arm, high enough for a lorry and clear of a tram's wires.
    if (g.right + g.left > 6.2 && !right.arm) { const long = Math.min(5, Math.hypot(right.x - g.x, right.z - g.z)), x = right.x - nx * long, z = right.z - nz * long; if (hard(x, z) && !(world.rails?.length && railsNear(world)(x, z, 3))) { right.arm = [-nx, -nz, long]; right.tall = 5.9; right.heads.push({ x: x - g.dx * 0.17, y: 5.45, z: z - g.dz * 0.17, a: Math.atan2(-g.dx, -g.dz), look: 'car', turn: g.turn }); } }
  } else if (g.kind === 'tram') {
    let p: Post | null = null; for (const side of [1, -1]) { p ??= stand(g.x - g.dz * side * (TRAM_ROOM + 0.25), g.z + g.dx * side * (TRAM_ROOM + 0.25), -g.dz * side, g.dx * side, g.dx, g.dz, [1, 0.4, 1.8, 2.6]); }
    if (p) hangOn(p, -g.dx, -g.dz, 'tram', g.turn); else missed++;
  }
  const walk = gates.find((g) => g.kind === 'walk')?.turn ?? 0;
  for (const c of crossings) { const both = cycled(c); for (const side of [1, -1]) {
    const o = side > 0 ? c.hi + 0.35 : c.lo - 0.35, p = stand(c.x + c.nx * o, c.z + c.nz * o, c.nx * side, c.nz * side, -c.nz, c.nx, [2, -2, 2.6, -2.6, 3.2, -3.2, 1.7, -1.7]);
    if (!p) { missed++; continue; } hangOn(p, -c.nx * side, -c.nz * side, 'walk', walk); if (both) hangOn(p, -c.nx * side, -c.nz * side, 'bike', walk);
  } }
  // Each stands on the ground beside the road, its heads that high above it.
  for (const p of posts) { const y = t.ground(p.x, p.z); for (const h of p.heads) h.y += y; }
  return { posts, missed };
}

// ---- the lamps -------------------------------------------------------------------
type Flat = [number, number][]; // triangles, corner by corner: metres to the right and up as seen from the front
const round = (r: number, x = 0, y = 0, n = 16): Flat => Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2; return [[x, y], [x + Math.cos(a) * r, y + Math.sin(a) * r], [x + Math.cos(b) * r, y + Math.sin(b) * r]] as Flat; }).flat();
const stroke = (p: Flat, w: number): Flat => p.slice(1).flatMap((b, i) => { const a = p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / l) * (w / 2), ny = ((b[0] - a[0]) / l) * (w / 2); return [[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] - nx, a[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]] as Flat; });
const ring = (r: number, w: number, x: number, y: number): Flat => stroke(Array.from({ length: 13 }, (_, k) => [x + Math.cos((k / 12) * Math.PI * 2) * r, y + Math.sin((k / 12) * Math.PI * 2) * r]), w);
const STANDS = [...round(0.017, 0, 0.066, 10), ...stroke([[0, 0.045], [0, -0.012]], 0.042), ...stroke([[-0.03, 0.04], [-0.03, -0.015]], 0.013), ...stroke([[0.03, 0.04], [0.03, -0.015]], 0.013), ...stroke([[-0.011, -0.01], [-0.011, -0.078]], 0.017), ...stroke([[0.011, -0.01], [0.011, -0.078]], 0.017)];
const WALKS = [...round(0.017, 0.004, 0.066, 10), ...stroke([[0.002, 0.045], [-0.003, -0.012]], 0.036), ...stroke([[0, 0.04], [-0.035, 0.005]], 0.013), ...stroke([[0.006, 0.04], [0.04, 0.012]], 0.013), ...stroke([[-0.004, -0.01], [0.018, -0.04], [0.032, -0.078]], 0.017), ...stroke([[-0.004, -0.01], [-0.014, -0.045], [-0.04, -0.074]], 0.017)];
const BICYCLE = [...ring(0.021, 0.006, -0.034, -0.014), ...ring(0.021, 0.006, 0.034, -0.014), ...stroke([[-0.034, -0.014], [-0.013, 0.018], [0.022, 0.018], [0.002, -0.014], [-0.034, -0.014]], 0.006), ...stroke([[0.002, -0.014], [-0.015, 0.026]], 0.006), ...stroke([[-0.024, 0.027], [-0.007, 0.027]], 0.007), ...stroke([[0.034, -0.014], [0.02, 0.03], [0.032, 0.032]], 0.006)];
const STOP_S = stroke([[0.035, 0.045], [0, 0.058], [-0.034, 0.038], [-0.022, 0.008], [0.022, -0.008], [0.034, -0.038], [0, -0.058], [-0.035, -0.045]], 0.018), GO = [...stroke([[0, -0.06], [0, 0.03]], 0.018), ...([[-0.034, 0.018], [0.034, 0.018], [0, 0.066]] as Flat)], WAIT_BAR = stroke([[-0.05, 0], [0.05, 0]], 0.02);
type Hue = 'red' | 'amber' | 'green' | 'white';
const HUE: Record<Hue, [number, number, number]> = { red: [1, 0.008, 0.004], amber: [1, 0.36, 0.01], green: [0.02, 1, 0.42], white: [0.95, 0.95, 0.9] };
/** What each head shows: height of the lamp in it, its shape, its colour and when it is lit. */
const LAMPS: Record<Head['look'], [number, Flat, Hue, (s: Show) => boolean][]> = {
  car: [[0.28, round(0.1), 'red', (s) => s === 'red' || s === 'ready'], [0, round(0.1), 'amber', (s) => s === 'amber' || s === 'ready'], [-0.28, round(0.1), 'green', (s) => s === 'green']],
  walk: [[0.12, STANDS, 'red', (s) => s === 'red' || s === 'ready'], [-0.12, WALKS, 'green', (s) => s === 'green' || s === 'blink']],
  bike: [[0.12, BICYCLE, 'red', (s) => s === 'red' || s === 'ready'], [0, BICYCLE, 'amber', (s) => s === 'amber' || s === 'blink' || s === 'dark'], [-0.12, BICYCLE, 'green', (s) => s === 'green']],
  tram: [[0.15, STOP_S, 'white', (s) => s === 'red' || s === 'ready'], [0, WAIT_BAR, 'white', (s) => s === 'amber'], [-0.15, GO, 'white', (s) => s === 'green']],
};
const SIZE: Record<Head['look'], [number, number]> = { car: [0.3, 0.88], walk: [0.24, 0.5], bike: [0.18, 0.4], tram: [0.24, 0.52] };
type Show = 'red' | 'ready' | 'green' | 'amber' | 'blink' | 'dark';
const BODY: Stuff = ['#17191a', 0.92, 0, 0], POST = painted('#565c5f', 0.5);

function solidOf(j: Junction, t: Terrain): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const p of j.posts) {
    const y = t.ground(p.x, p.z), r = p.arm ? 0.085 : 0.05, own: THREE.BufferGeometry[] = [turned([[0, -0.4], [r * 1.5, -0.4], [r * 1.5, 0.12], [r, 0.16], [r * 0.85, p.tall], [0, p.tall + 0.03]], POST, 0, 0, 10)];
    if (p.arm) { const [ax, az, long] = p.arm, g = new THREE.CylinderGeometry(0.035, 0.05, long + 0.2, 8); own.push(dress(g.rotateX(Math.PI / 2).translate(0, 0, long / 2).rotateY(Math.atan2(ax, az)).translate(0, p.tall - 0.12, 0), POST)); }
    parts.push(...own.map((g) => g.translate(p.x - j.x, y, p.z - j.z)));
    for (const h of p.heads) {
      const [w, tall] = SIZE[h.look], box = [soft(w, tall, 0.14, 0, 0, 0, BODY, 0.02)];
      if (h.y - y > 4) box.push(soft(w + 0.24, tall + 0.24, 0.012, 0, 0, -0.03, BODY, 0.005));
      // A hood over each lamp, which leaves the whole disc in sight from below and from the side.
      for (const [up] of LAMPS[h.look]) { const q = h.look === 'car' ? 0.122 : h.look === 'bike' ? 0.058 : 0.1, g = new THREE.CylinderGeometry(q, q, h.look === 'car' ? 0.12 : 0.07, 12, 1, true, Math.PI * 0.64, Math.PI * 0.72); box.push(dress(g.rotateX(Math.PI / 2).translate(0, up, h.look === 'car' ? 0.125 : 0.1), BODY)); }
      parts.push(...box.map((g) => g.rotateY(h.a).translate(h.x - j.x, h.y, h.z - j.z)));
    }
  }
  return join(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

/** The lights of a map: they take their turns, are drawn, and say who has to wait. */
export class Signals {
  readonly group = new THREE.Group(); readonly list: Junction[]; readonly solid: number[][];
  /** The turn each junction is at, and since how many seconds. */
  private at: { turn: number; t: number; asked: boolean; drawn: string }[];
  private lamps: { from: number; count: number; /** A round lens, brighter in its middle: the first corner of each triangle. */ disc: boolean; hue: Hue; on: (s: Show) => boolean; turn: number }[][] = []; private colours: THREE.BufferAttribute[] = [];
  private glow = pooled('signals', () => ({ value: 1 }));

  constructor(world: World, t: Terrain, stuff?: THREE.Material) {
    this.list = junctions(world, t); this.solid = this.list.flatMap((j) => j.posts.map((p) => [p.x, p.z, p.arm ? 0.1 : 0.06]));
    // Neighbours do not change in step.
    this.at = this.list.map((j) => { const turn = Math.abs(Math.round(j.x + j.z * 3)) % j.turns.length; return { turn: j.turns[turn].asked ? (turn + 1) % j.turns.length : turn, t: Math.abs(j.x * 1.7) % 9, asked: false, drawn: '' }; });
    if (!stuff) return;
    const shine = pooled('signal lamps', () => { const shine = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    shine.onBeforeCompile = (s) => { s.uniforms.uGlow = this.glow; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow;').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 0.4; reflectedLight.directSpecular *= 0.08; // a lens swallows the light of the helmet lamp, or red and green would both turn white').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * uGlow * smoothstep(0.2, 0.5, max(vColor.r, vColor.g));'); };
    shine.customProgramCacheKey = () => 'traffic light'; return named(shine, 'signal', { live: { uGlow: this.glow } }); });
    this.list.forEach((j) => {
      const pos: number[] = [], nor: number[] = [], own: Signals['lamps'][number] = [];
      for (const p of j.posts) for (const h of p.heads) { const s = Math.sin(h.a), c = Math.cos(h.a); for (const [up, shape, hue, on] of LAMPS[h.look]) { own.push({ from: pos.length / 3, count: shape.length, disc: h.look === 'car', hue, on, turn: h.turn }); for (const [u, v] of shape) { pos.push(h.x - j.x + c * u + s * 0.074, h.y + up + v, h.z - j.z - s * u + c * 0.074); nor.push(s, 0, c); } } }
      const g = new THREE.BufferGeometry(), colour = new THREE.BufferAttribute(new Float32Array(pos.length), 3); colour.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', colour); this.lamps.push(own); this.colours.push(colour);
      if (!pos.length) return; const body = new THREE.Mesh(solidOf(j, t), stuff), light = new THREE.Mesh(g, shine); body.castShadow = body.receiveShadow = true;
      const one = new THREE.Group(); one.add(body, light); one.position.set(j.x, 0, j.z); one.userData.at = [j.x, j.z]; this.group.add(one);
    });
    this.group.traverse((o) => { o.userData.small = true; }); this.paint();
  }
  /** Lamps are as bright by day as they need to be against the sun, and no more than that after dark. */
  set night(on: number) { this.glow.value = 26 - 22 * on; }

  update(dt: number, x?: number, z?: number) {
    this.list.forEach((j, i) => {
      const a = this.at[i]; a.t += dt;
      for (let n = 0; n < 8; n++) { const q = j.turns[a.turn], long = q.green + q.amber + q.clear; if (a.t < long) break; a.t -= long; if (q.asked) a.asked = false; do a.turn = (a.turn + 1) % j.turns.length; while (j.turns[a.turn].asked && !a.asked); }
    });
    if (this.colours.length) this.paint();
    if (x !== undefined) for (const o of this.group.children) o.visible = Math.hypot(o.userData.at[0] - x, o.userData.at[1] - z!) < 420;
  }
  /** What those of one turn see now. */
  show(junction: number, turn: number): Show {
    const j = this.list[junction], a = this.at[junction], q = j.turns[a.turn], long = q.green + q.amber + q.clear;
    if (a.turn === turn) { if (a.t < q.green) return 'green'; if (a.t < q.green + q.amber) return q.kind === 'walk' ? (a.t * 2 % 1 < 0.5 ? 'blink' : 'dark') : 'amber'; return 'red'; }
    let next = a.turn; do next = (next + 1) % j.turns.length; while (j.turns[next].asked && !a.asked); return next === turn && long - a.t < 1 && j.turns[turn].kind === 'road' ? 'ready' : 'red';
  }
  private paint() {
    this.list.forEach((j, i) => {
      const now = j.turns.map((_, k) => this.show(i, k)), key = now.join(); if (key === this.at[i].drawn) return; this.at[i].drawn = key;
      const to = this.colours[i].array as Float32Array; for (const l of this.lamps[i]) { const lit = l.on(now[l.turn]) ? 1 : 0.035; for (let k = l.from; k < l.from + l.count; k++) for (let c = 0; c < 3; c++) to[k * 3 + c] = HUE[l.hue][c] * lit * (l.disc && (k - l.from) % 3 ? 0.55 : 1); } this.colours[i].needsUpdate = true;
    });
  }

  /**
   * Metres from where someone is to the first line they have to stop at now, or Infinity. `at` is their own path, `reach` how far to look, `v` their speed, m/s.
   * Lines already passed are never named, nor one that they could only just stop at when the light has turned amber.
   */
  hold(kind: Goer, at: (s: number) => { x: number; z: number; dx: number; dz: number }, reach: number, v: number): number {
    const late = kind === 'foot' ? LATE : 0; let from: { x: number; z: number; dx: number; dz: number } | null = null, first = Infinity;
    for (let i = 0; i < this.list.length; i++) {
      const j = this.list[i]; from ??= at(0); if (Math.hypot(j.x - from.x, j.z - from.z) > j.r + reach + 2) continue;
      const near = j.gates.filter((g) => (kind === 'tram' ? g.kind === 'tram' : kind === 'car' ? g.kind === 'road' : kind === 'foot' ? g.kind === 'walk' : g.kind !== 'tram') && Math.abs(g.x - from!.x) < reach + 16 && Math.abs(g.z - from!.z) < reach + 16); if (!near.length) continue;
      const before = near.map((g) => (from!.x - g.x) * g.dx + (from!.z - g.z) * g.dz - late);
      for (let s = 1; s <= Math.ceil(reach) && s - 1 < first; s++) { const p = at(s); near.forEach((g, k) => {
        const u = (p.x - g.x) * g.dx + (p.z - g.z) * g.dz - late, was = before[k]; before[k] = u; if (was >= 0 || u < 0) return;
        const o = (p.x - g.x) * -g.dz + (p.z - g.z) * g.dx, d = Math.max(0, s - 1 + -was / (u - was) - late); if (o < -g.left || o > g.right || (!late && d < OVER[kind]) || d >= first) return;
        if (late) { const q = at(s + 2); if ((q.x - g.x) * g.dx + (q.z - g.z) * g.dz < INTO) return; } else if (p.dx * g.dx + p.dz * g.dz < 0.5) return;
        if (g.kind === 'tram' && j.turns[g.turn].asked) this.at[i].asked = true;
        const now = this.show(i, g.turn); if (now === 'green' || (now === 'amber' && (v * v) / (2 * EASY) > d - 1)) return; first = d;
      }); }
    }
    return first;
  }
}
