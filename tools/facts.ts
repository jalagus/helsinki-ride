// What the game must know of the whole world before it has it; see src/world/facts.ts. Started by facts.mjs.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { AREAS, LOOPS, SIGHTS, SWANS } from '../src/areas';
import { Lanes } from '../src/game/lane';
import { blocked, Life } from '../src/game/life';
import { viewOf } from '../src/game/views';
import { homes } from '../src/game/waterfowl';
import { type AreaId, DRAFT } from '../src/world/crossings';
import { type Facts, spot } from '../src/world/facts';
import { type Edge, type Far, FarGround, FarShore, heightLetter, letter } from '../src/world/farShore';
import type { World } from '../src/world/data';
import { toWorld } from '../src/world/plane';
import { eavesOf } from '../src/world/roofs';
import { SURFACES, WATER } from '../src/world/surfaces';
import { inRing, type Terrain } from '../src/world/terrain';
import { whole } from './riding';

type P2 = [number, number];
const STEP = 20, tenth = (v: number) => Math.round(v * 10) / 10;

/** The land beyond the world: what each sheet has beyond its own edge, less what the others have as real ground. */
function beyond(fars: { id: AreaId; g: FarGround; half: number }[], t: Terrain, ownerAt: (x: number, z: number) => AreaId | null): Far {
  const at = Object.fromEntries(fars.map(({ id }) => [id, toWorld(id, 0, 0)])) as Record<AreaId, P2>, byId = new Map(fars.map((f) => [f.id, f.g]));
  /** Real ground, or open sea on a sheet. */
  const own = (x: number, z: number) => { const id = ownerAt(x, z); return id === DRAFT || !!id && byId.get(id)!.within(x - at[id][0], z - at[id][1]); };
  /** The sheets by how near they are: a sheet has measured what lies round it and guesses the rest. */
  const nearest = (u: number, v: number) => fars.map((f) => ({ f, d: Math.max(Math.abs(u - at[f.id][0]), Math.abs(v - at[f.id][1])) - f.half })).sort((a, b) => a.d - b.d).map(({ f }) => f);
  const x = Math.floor(Math.min(...fars.map(({ id, g }) => g.far.x + at[id][0])) / STEP) * STEP, z = Math.floor(Math.min(...fars.map(({ id, g }) => g.far.z + at[id][1])) / STEP) * STEP;
  const w = Math.ceil((Math.max(...fars.map(({ id, g }) => g.far.x + at[id][0] + g.far.w * g.far.step)) - x) / STEP), h = Math.ceil((Math.max(...fars.map(({ id, g }) => g.far.z + at[id][1] + g.far.h * g.far.step)) - z) / STEP), ground: string[] = [], cover: string[] = [], mixed: NonNullable<Far['mixed']> = [];
  const height = (u: number, v: number) => { if (own(u, v)) return t.surface(u, v) === WATER ? NaN : t.ground(u, v); for (const { id, g } of nearest(u, v)) { const y = g.at(u - at[id][0], v - at[id][1]); if (!Number.isNaN(y)) return y; } return NaN; };
  for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) ground.push(heightLetter(height(x + i * STEP, z + j * STEP)));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const u = x + i * STEP, v = z + j * STEP; let q = 0; for (let k = 0; k < 4; k++) if (own(u + (k & 1 ? 15 : 5), v + (k & 2 ? 15 : 5))) q |= 1 << k;
    let c = -1; if (q !== 15) for (const { id, g } of nearest(u + 10, v + 10)) { const a = u + 10 - at[id][0], b = v + 10 - at[id][1]; for (const [m, n] of [[0, 0], [5, 5], [-5, 5], [5, -5], [-5, -5]]) c = Math.max(c, g.cover(Math.floor((a + m - g.far.x) / g.far.step), Math.floor((b + n - g.far.z) / g.far.step))); if (c >= 0) break; }
    cover.push(letter(c)); if (c >= 0 && q) mixed.push([i, j, q]);
  }
  const houses: number[][] = [], looks: NonNullable<Far['looks']> = [], towers: Far['towers'] = [], spans: number[][] = [], seen = new Set<string>(), fresh = (kind: string, a: number, b: number, near: number) => { const i = Math.round(a / near), j = Math.round(b / near); for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) if (seen.has(`${kind}${i + p},${j + q}`)) return false; seen.add(`${kind}${i},${j}`); return true; };
  // Two sheets may have one house in different outlines, or one of them in several parts: what stands on ground that is taken is the same house again.
  const taken = new Map<string, AreaId>(), standsOn = (id: AreaId, ring: P2[]) => {
    const us = ring.map((p) => p[0]), vs = ring.map((p) => p[1]), mine: string[] = []; let other = 0;
    for (let u = Math.ceil(Math.min(...us) / 2) * 2; u <= Math.max(...us); u += 2) for (let v = Math.ceil(Math.min(...vs) / 2) * 2; v <= Math.max(...vs); v += 2) if (inRing(u, v, ring)) { const key = `${u},${v}`, by = taken.get(key); if (by && by !== id) other++; mine.push(key); }
    if (other > mine.length * 0.25) return false; for (const key of mine) if (!taken.has(key)) taken.set(key, id); return true;
  };
  // Those known by sight first, so that they win over the same house drawn plainly.
  for (const known of [true, false]) for (const { id, g: { far } } of fars) { const look = new Map((far.looks ?? []).map((l) => [l[0], l])); far.houses.forEach((q, k) => {
    if (look.has(k) !== known) return; const [height, kind, x0, z0, ...steps] = q, [dx, dz] = at[id]; const ring: P2[] = [[x0 + dx, z0 + dz]]; let a = x0, b = z0, sx = a, sz = b, n = 1; for (let s = 0; s < steps.length; s += 2) { a += steps[s]; b += steps[s + 1]; sx += a; sz += b; n++; ring.push([a + dx, b + dz]); }
    if (own(sx / n + dx, sz / n + dz) || !fresh('house', sx / n + dx, sz / n + dz, 5) || !standsOn(id, ring)) return; if (known) { const [, ...more] = look.get(k)!; looks.push([houses.length, ...more] as (typeof looks)[number]); } houses.push([height, kind, tenth(x0 + dx), tenth(z0 + dz), ...steps]);
  }); }
  for (const { id, g: { far } } of fars) for (const [a, b, ...more] of far.towers) { const u = a + at[id][0], v = b + at[id][1]; if (!own(u, v) && fresh('tower', u, v, 10)) towers.push([tenth(u), tenth(v), ...more]); }
  // Streets are cut where the world begins, and drawn once where two sheets have the same.
  for (const { id, g: { far } } of fars) for (const [wide, wet, ...q] of far.spans) {
    let run: P2[] = [], fine: P2[] = []; const end = () => {
      const mine = `${wet}`, fresh_ = fine.filter(([u, v]) => { const i = Math.round(u / 4), j = Math.round(v / 4); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (seen.has(`span${mine}${i + a},${j + b}`)) return false; return true; }).length;
      if (run.length > 1 && fresh_ > fine.length * 0.3) { spans.push([wide, wet, ...run.flat().map(tenth)]); for (const [u, v] of fine) seen.add(`span${mine}${Math.round(u / 4)},${Math.round(v / 4)}`); } run = []; fine = [];
    };
    for (let k = 0; k < q.length; k += 2) {
      const p: P2 = [q[k] + at[id][0], q[k + 1] + at[id][1]]; if (k) { const a: P2 = [q[k - 2] + at[id][0], q[k - 1] + at[id][1]], l = Math.hypot(p[0] - a[0], p[1] - a[1]), n = Math.max(1, Math.ceil(l)); for (let s = 0; s <= n; s++) {
        const u: P2 = [a[0] + ((p[0] - a[0]) * s) / n, a[1] + ((p[1] - a[1]) * s) / n], inside = own(...u); if (inside) { if (run.length) { run.push(u); end(); } } else { if (!run.length || s === n) run.push(u); fine.push(u); }
      } }
    }
    end();
  }
  return { x, z, step: STEP, w, h, ground: ground.join(''), cover: cover.join(''), houses, looks, towers, spans, mixed };
}

const named = (...n: (typeof SURFACES)[number][]) => new Set<number>(n.map((k) => SURFACES.indexOf(k))), GREENERY = named('yard', 'lawn', 'meadow', 'forest', 'plants', 'reed'), LAID = named('road', 'path', 'cobble', 'paver', 'gravel', 'kerb', 'yardAsphalt', 'paint');

/** The shore in pieces that lie together: that of the finished sheets, and the rough one by squares. `homes` goes to and fro along what it is given, and far places would have to be read again and again. */
function stretches(shore: readonly P2[][], rough: (x: number, z: number) => boolean): P2[][][] {
  const by = new Map<string, P2[][]>(); for (const line of shore) {
    let key = '', run: P2[] = []; const end = () => { if (run.length > 1) (by.get(key) ?? by.set(key, []).get(key)!).push(run); };
    line.forEach((p) => { const k = rough(...p) ? `${Math.floor(p[0] / 2400)},${Math.floor(p[1] / 2400)}` : ''; if (k !== key) { const last = run[run.length - 1]; if (last) run.push(p); end(); run = last && !k ? [last] : []; key = k; } run.push(p); }); end();
  }
  return [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, l]) => l);
}

export function facts(maps: string, folder: string): Facts {
  const { terrain: t, obstacles, graph, world, blocks } = whole(folder, true), rough = (e: { p: P2[] }) => blocks.rough(...e.p[Math.floor(e.p.length / 2)]), say = (s: string) => console.log(s);
  const fars = AREAS.filter(({ id }) => blocks.head.sheets.some((s) => s.area === id)).map(({ id, path }) => { const w = JSON.parse(gunzipSync(readFileSync(`${maps}/${path}world.json.gz`)).toString()) as World; return { id, g: new FarGround(w.far!), half: w.half }; }), far = beyond(fars, t, (x, z) => blocks.ownerAt(x, z)), ground = new FarGround(far); say(`far: ${far.houses.length} houses, ${far.spans.length} streets, ${far.mixed!.length} squares on the edge`);
  // Whatever the far shore asks of the edge while it is made is written down for the game.
  const rim: Facts['rim'] = {}, write = (x: number, z: number, k: 0 | 1, y: number | null) => { if (y != null) (rim[spot(x, z)] ??= [null, null])[k] = Math.round(y * 100) / 100; return y; };
  const near = (x: number, z: number, most: number[]) => { for (const r of most) for (let k = 0; k < (r ? 8 : 1); k++) { const u = x + r * Math.sin(k * 0.785), v = z + r * Math.cos(k * 0.785); if (ground.within(u, v) && (t.surface(u, v) !== WATER || t.deck(u, v) != null)) return [u, v] as const; } return null; };
  const edge: Edge = { ground: (x, z) => { const p = near(x, z, [0, 1.5]); return write(x, z, 0, p && t.ground(...p)); }, street: (x, z) => { const p = near(x, z, [0, 1.5, 3, 5]); return write(x, z, 1, p && (t.deck(...p) ?? t.street(...p))); },
    kind: (x, z) => { const r = rim[spot(x, z)], p = r?.[0] != null && near(x, z, [1.5]); if (!p) return 0; const s = t.surface(...p), n = GREENERY.has(s) ? 1 : LAID.has(s) ? -1 : 0; if (n) r[2] = n; return n; } };
  const none = new THREE.MeshBasicMaterial(); new FarShore(far, edge, world.nodes, none, { beyond: () => new THREE.InstancedMesh(new THREE.PlaneGeometry(), none as THREE.Material, 1) }, new THREE.Texture()); say(`${Object.keys(rim).length} heights on the edge`);
  // The rough sheet has no fences to run into, and its streets are ridden by rule (`Lanes.at`).
  const barred = blocked(obstacles, t), shut = world.edges.flatMap((e, i) => (!rough(e) && barred(e) ? [i] : [])), life = new Life(world, t, obstacles, { homes: [] }, undefined, { shut: { bike: shut, foot: shut }, far });
  const inside = (x: number, z: number) => [[-70, 0], [70, 0], [0, -70], [0, 70]].every(([a, b]) => blocks.ownerAt(x + a, z + b)), birds = stretches(world.shore as P2[][], (x, z) => blocks.rough(x, z)).flatMap((shore, i) => homes({ shore, half: world.half }, t, { swans: i ? [] : SWANS, loops: LOOPS })).filter((h) => h.kind === 'swan' || inside(h.x, h.z));
  const trees = world.trees, views = Object.fromEntries(SIGHTS.filter((s) => blocks.placeOf(s.x, s.z)).map((s) => [s.id, viewOf(s, graph, trees, obstacles).map((v) => Math.round(v * 1000) / 1000) as [number, number, number]]));
  const canopies = (world.roofs ?? []).map((q) => { const low = eavesOf(q, t); return { low: tenth(low), high: tenth(low + (q.r === 'gabled' ? 1.6 : 0.8)), p: q.p.map(([x, z]): P2 => [tenth(x), tenth(z)]) }; });
  const lanes = new Lanes(graph, t, undefined, (e) => !rough(e)).known;
  return { ways: graph.known, lanes, shut: { bike: shut, foot: shut, car: life.closedToCars }, homes: birds.map((h) => ({ ...h, x: tenth(h.x), z: tenth(h.z) })), piers: world.piers.map((p) => p.map(([x, z]): P2 => [tenth(x), tenth(z)])), canopies, views, far, rim };
}
