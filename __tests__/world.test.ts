// The one world, put together from all its blocks: one can get anywhere, and what was worked out about it when it was made (`facts.json.gz`) is still true.
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { LOOPS, SIGHTS as EVERY, STARTS as ALL, SWANS } from '../src/areas';
import { Rider } from '../src/game/rider';
import { Walker } from '../src/game/walker';
import type { Facts } from '../src/world/facts';
import { WATER } from '../src/world/surfaces';
import { whole } from '../tools/riding';

const folder = process.env.WORLD ?? new URL('../public/world', import.meta.url).pathname;
describe.runIf(existsSync(`${folder}/facts.json.gz`))('the world', () => {
  if (!existsSync(`${folder}/facts.json.gz`)) return;
  const { terrain, obstacles, graph, world, blocks } = whole(folder), STARTS = ALL.filter((s) => blocks.placeOf(s.x, s.z)), SIGHTS = EVERY.filter((s) => blocks.placeOf(s.x, s.z)), facts = JSON.parse(gunzipSync(readFileSync(`${folder}/facts.json.gz`)).toString()) as Facts, { nodes, edges } = world;
  let seed = 5; const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const placed = (x: number, z: number, heading = 0) => { const r = new Rider(terrain, graph, obstacles); r.place(x, z, heading); return r; };

  it('is connected: roads lead from every start to every other, and past every sight', () => {
    const near = nodes.map((): number[] => []); edges.forEach((e) => { near[e.a].push(e.b); near[e.b].push(e.a); });
    const at = (x: number, z: number) => edges[graph.nearest(x, z).edge].a, seen = new Set([at(STARTS[0].x, STARTS[0].z)]); for (const n of seen) for (const m of near[n]) seen.add(m);
    expect(STARTS.filter((s) => !seen.has(at(s.x, s.z))).map((s) => s.id)).toEqual([]); expect(SIGHTS.filter((s) => !seen.has(at(s.x, s.z))).map((s) => s.id)).toEqual([]);
  });
  it('has its starts on dry ground beside a way', () => { for (const s of STARTS) { const r = placed(s.x, s.z); expect(Math.hypot(r.x - s.x, r.z - s.z), s.id).toBeLessThan(60); expect(terrain.surface(r.x, r.z), s.id).not.toBe(WATER); } });
  it('keeps swans and sails on the water', () => {
    for (const [x, z] of SWANS) for (let k = 0; k < 8; k++) expect(terrain.surface(x + Math.cos(k * 0.785) * 8, z + Math.sin(k * 0.785) * 8), `swans at ${x}, ${z}`).toBe(WATER);
    expect(LOOPS.length).toBeGreaterThan(0);
  });
  it('shows every sight from somewhere one can stand, looking at it', () => {
    for (const s of SIGHTS) { const v = facts.views[s.id]; expect(v, s.id).toBeDefined(); expect(Math.hypot(v[0] - s.x, v[1] - s.z), s.id).toBeLessThan(160); expect(graph.nearest(v[0], v[1]).distance, s.id).toBeLessThan(4); }
  });
  it('has facts that belong to it', () => {
    for (const l of [facts.shut.bike, facts.shut.foot]) { expect(l.length).toBeGreaterThan(0); for (const e of l) expect(edges[e]).toBeDefined(); }
    expect(facts.shut.car.length).toBeGreaterThan(100); expect(facts.homes.length).toBeGreaterThan(50); expect(facts.piers.length).toBeGreaterThan(50);
    for (const { kind, x, z } of facts.homes) expect(terrain.surface(x, z) === WATER, `${kind} at ${x}, ${z}`).toBe(kind !== 'goose');
  });
  // The bridges between the islands, where two sheets of the survey meet.
  it.each([['Laukkaluoto', -1004.71, -1544.74, -991.88, -1627.86], ['Kuusisaarentie in the west', -2090, -2608.5, -2020, -2626.3], ['Kuusisaarentie in the east', -397.2, -3377.6, -316.8, -3404.2]] as const)('can be crossed at %s, led, freely and on foot', (_, ax, az, bx, bz) => {
    const l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
    for (const d of [1, -1]) {
      const [x, z] = d > 0 ? [ax, az] : [bx, bz], from = [x - ux * d * 12, z - uz * d * 12] as const, dir = Math.atan2(ux * d, uz * d), gone = (q: { x: number; z: number }) => ((q.x - x) * ux + (q.z - z) * uz) * d;
      for (const led of [true, false]) {
        const r = placed(from[0], from[1], dir); r.setFollow(led); let step = 0, was = r.y; for (let i = 0; i < 60 * 60 && gone(r) < l + 12; i++) { r.update(1 / 60, { powerW: 170, steer: 0, brake: 0 }); step = Math.max(step, Math.abs(r.y - was)); was = r.y; }
        expect(gone(r)).toBeGreaterThan(l + 8); expect(step).toBeLessThan(0.12);
      }
      const w = new Walker(terrain, obstacles, facts.piers); w.place(from[0], from[1], terrain.deck(from[0], from[1]) ?? terrain.ground(from[0], from[1]), dir); for (let i = 0; i < 60 * 90 && gone(w) < l; i++) w.update(1 / 60, { ahead: 1, side: 0, run: false, turn: 0, tilt: 0 });
      expect(gone(w)).toBeGreaterThan(l - 1);
    }
  });
  // Some 5 km from every start, less once there are many; tools/ride.mjs rides every way there is.
  const ends = { west: Infinity, east: -Infinity, north: Infinity, south: -Infinity }, each = Math.min(5000, 45_000 / STARTS.length);
  it.each(STARTS.map((s) => [s.id, s] as const))('can be ridden from %s with random turns, without jumps or swimming', (_, s) => {
    const problems = new Set<string>(), r = placed(s.x, s.z); let at = [r.x, r.y, r.z];
    while (r.distance < each) {
      if (random() < 0.01) r.route.ask(random() < 0.5 ? 'left' : 'right'); r.update(0.05, { powerW: 250, steer: 0, brake: 0 }); const where = () => `${r.route.edge.n ?? r.route.edge.k} at ${r.x.toFixed(0)}, ${r.z.toFixed(0)}`;
      if (Math.hypot(r.x - at[0], r.z - at[2]) > 2.5) problems.add(`jumped: ${where()}`); if (Math.abs(r.y - at[1]) > 0.45) problems.add(`height step ${Math.abs(r.y - at[1]).toFixed(2)} m: ${where()}`);
      if (terrain.surface(r.x, r.z) === WATER && terrain.deck(r.x, r.z) == null) problems.add(`in the water: ${where()}`); at = [r.x, r.y, r.z];
      ends.west = Math.min(ends.west, r.x); ends.east = Math.max(ends.east, r.x); ends.north = Math.min(ends.north, r.z); ends.south = Math.max(ends.south, r.z);
    }
    expect([...problems].slice(0, 12)).toEqual([]);
  }, 60_000);
  it('leads those rides from one end to the other', () => { expect(ends.east - ends.west).toBeGreaterThan(4000); expect(ends.south - ends.north).toBeGreaterThan(4500); });
});
