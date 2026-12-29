// Bicycle parking stands where nobody rides, walks in or runs on rails, and looks the same every time. Maps made before tools/map/racks.py have none.
import { models } from '../src/game/parkedBikes';
import { onPlatform } from '../src/world/platforms';
import { atRack, bikesOf, MODELS, rackLines } from '../src/world/racks';
import { Obstacles } from '../src/world/obstacles';
import { ROOM } from '../src/world/platforms';
import { SOLID } from '../src/world/surfaces';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

const WITH = BUILT.filter((a) => mapOf(a.id).world.racks?.length).map((a) => a.id);
const toLine = (x: number, z: number, [ax, az]: number[], [bx, bz]: number[]) => { const ux = bx - ax, uz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(x - ax - ux * k, z - az - uz * k); };

describe.skipIf(!WITH.length).each(WITH)('racks: %s', (id) => {
  const map = mapOf(id), { world } = map, terrain = new Terrain(map), racks = world.racks!;
  /** Both wheels and the middle of every place. */
  const spots = racks.flatMap((r) => Array.from({ length: r.n }, (_, i) => [-0.8, 0, 0.8].map((v) => atRack(r, (i - (r.n - 1) / 2) * r.d, v))).flat());

  it('stand on firm ground, clear of rails, platforms and doors', () => {
    const bad: string[] = [], rails = (world.rails ?? []).flatMap((r) => r.p.slice(1).map((b, i) => [r.p[i], b])), doors = (world.doors ?? []);
    for (const [x, z] of spots) {
      const c = terrain.surface(x, z), say = (what: string) => bad.push(`${what} ${x.toFixed(1)}, ${z.toFixed(1)}`); if (c >= SOLID) say('inside'); if (c === 10 || c === 12) say(`class ${c}`);
      if (rails.some(([a, b]) => toLine(x, z, a, b) < ROOM + 0.5)) say('rails'); if (doors.some(([u, v]) => Math.abs(u - x) < 1.2 && Math.abs(v - z) < 1.2)) say('door'); if (terrain.parks.some((p) => p.covers(x, z))) say('platform');
    }
    expect(bad).toEqual([]);
  });

  it('leave every way open', () => {
    const bare = { ...world, buildings: [], barriers: [] }, things = new Obstacles({ ...bare, block: rackLines(world) }), before = new Obstacles({ ...bare, block: [] }), out = { x: 0, z: 0 }, bad: string[] = [];
    for (const e of world.edges) if (!e.t && e.d == null) for (let i = 1; i < e.p.length; i++) { const [a, b] = [e.p[i - 1], e.p[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 0; s <= l; s += 0.5) { const x = a[0] + ((b[0] - a[0]) * s) / (l || 1), z = a[1] + ((b[1] - a[1]) * s) / (l || 1); if (things.push(x, z, 0.5, out) && !before.push(x, z, 0.5, out)) bad.push(`${e.k} ${x.toFixed(1)}, ${z.toFixed(1)}`); } }
    expect(bad).toEqual([]);
  });

  it('have a roof over bicycles, not over cars', () => {
    const bad: string[] = []; for (const r of racks) if (r.c) { const [u0, u1, v0, v1] = r.c; expect(v1 - v0).toBeGreaterThan(2.2); for (const [x, z] of world.cars ?? []) { const dx = x - r.x, dz = z - r.z, u = dx * Math.cos(r.a) - dz * Math.sin(r.a), v = dx * Math.sin(r.a) + dz * Math.cos(r.a); if (u > u0 && u < u1 && v > v0 && v < v1) bad.push(`${x}, ${z}`); } }
    expect(bad).toEqual([]);
  });

  it('are the same every time, neither full nor empty, and nobody walks through them', () => {
    const all = racks.map(bikesOf), places = racks.reduce((s, r) => s + r.n, 0), there = all.flat().length; expect(racks.map(bikesOf)).toEqual(all); expect(there / places).toBeGreaterThan(0.5); expect(there / places).toBeLessThan(0.85); expect(new Set(all.flat().map((b) => b.model)).size).toBe(MODELS);
    const things = new Obstacles({ ...world, buildings: [], barriers: [], block: rackLines(world) }), out = { x: 0, z: 0 }; for (const r of racks) expect(things.push(...atRack(r, 0, 0.75), 0.3, out)).toBe(true);
  });
});

it('platforms and racks count to the right the same way', () => {
  const at = { x: 3, z: -7, a: 0.7 }, [x, z] = onPlatform(at, 2, 1.5), [u, w] = atRack(at, 1.5, 2); expect(x).toBeCloseTo(u); expect(z).toBeCloseTo(w);
});
it('bicycles close by stand on their wheels and are not too heavy', () => {
  for (const g of models()) { g.computeBoundingBox(); const b = g.boundingBox!; expect(b.min.y).toBeGreaterThan(-0.02); expect(b.min.y).toBeLessThan(0.02); expect(b.max.y).toBeLessThan(1.15); expect(b.max.z - b.min.z).toBeGreaterThan(1.7); expect(b.max.z - b.min.z).toBeLessThan(1.95); expect(g.index!.count / 3).toBeLessThan(12500); }
});
