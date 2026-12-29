// Platforms of trams: beside their track, raised but easy to walk up to, with shelters that nothing runs into. Maps made before tools/map/stops.py have none.
import { Obstacles } from '../src/world/obstacles';
import { slabShape, shelterShape } from '../src/world/platformDraw';
import { along, bays, onPlatform, platformLines, platformPosts, RAISED, ROOM, standsOn } from '../src/world/platforms';
import { besideTram, settle } from '../src/world/props';
import { HALF_WIDE, overhead, tracksOf } from '../src/world/rails';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf, TRAMMED } from './maps';

const WITH = BUILT.filter((a) => mapOf(a.id).world.platforms?.length).map((a) => a.id);

describe.skipIf(!WITH.length).each(WITH)('platforms: %s', (id) => {
  const map = mapOf(id), { world } = map, terrain = new Terrain(map); settle(world, terrain); const list = world.platforms!, tracks = tracksOf(world, terrain);

  it('run along their tracks, a step above the rails', () => {
    for (const p of list) for (const side of p.t) for (let v = -p.l / 2 + 5; v < p.l / 2 - 5; v += 2) {
      const [x, z] = onPlatform(p, v, side * (p.w / 2 + ROOM)); let best = 1e9, y = 0; for (const t of tracks) for (let s = 0; s < t.length; s += 0.5) { const q = t.pose(s), d = Math.hypot(q.x - x, q.z - z); if (d < best) { best = d; y = q.y; } }
      expect(best, `${p.n} at ${v}`).toBeLessThan(0.4); const up = terrain.ground(...onPlatform(p, v, side * (p.w / 2 - 0.3))) - y; expect(up).toBeGreaterThan(RAISED - 0.12); expect(up).toBeLessThan(RAISED + 0.1);
    }
  });

  it('are walked up to at both ends without a step, and no way runs over them', () => {
    for (const p of list) {
      for (const u of [-p.w / 3, 0, p.w / 3]) for (const e of [-1, 1]) for (let v = p.l / 2 + 1; v > p.l / 2 - 6; v -= 0.25) { const a = terrain.street(...onPlatform(p, e * v, u)), b = terrain.street(...onPlatform(p, e * (v - 0.25), u)); expect(Math.abs(a - b), `${p.n} ${e * v}`).toBeLessThan(0.1); }
      for (const e of world.edges) if (e.d == null && !e.t) for (let i = 1; i < e.p.length; i++) for (let k = 0; k <= 1; k += 0.1) { const [v, u] = along(p, e.p[i - 1][0] + (e.p[i][0] - e.p[i - 1][0]) * k, e.p[i - 1][1] + (e.p[i][1] - e.p[i - 1][1]) * k); expect(Math.abs(v) < p.l / 2 && Math.abs(u) < p.w / 2 - 0.3, `${e.k} on ${p.n}`).toBe(false); }
    }
  });

  it('take nothing of a carriageway, however wide the map says the street is', () => {
    const bad: string[] = []; for (const p of list) for (let v = -p.l / 2 + 0.5; v < p.l / 2; v += 0.5) for (let u = -p.w / 2 + 0.6; u < p.w / 2 - 0.5; u += 0.4) { const [x, z] = onPlatform(p, v, u); if (terrain.surface(x, z) === 1) bad.push(`${p.n} ${v}, ${u.toFixed(1)}`); }
    expect(bad).toEqual([]);
  });

  it('hide the ground below them', () => {
    for (const p of list) for (let v = -p.l / 2 + 0.3; v < p.l / 2; v += 1.3) for (const u of [-p.w / 2 + 0.2, 0, p.w / 2 - 0.2]) { const [x, z] = onPlatform(p, v, u); expect(terrain.below(x, z, 1e3)).toBeLessThan(terrain.ground(x, z) - 0.05); }
  });

  it('have shelters in place of the ordinary ones, and nothing where trams pass or in the way of a door', () => {
    for (const p of list) { expect(p.s.length).toBeGreaterThan(0); for (const [x, z] of world.shelters) { const [v, u] = along(p, x, z); expect(Math.abs(v) < p.l / 2 && Math.abs(u) < p.w / 2 + 1).toBe(false); } for (const [v, l] of p.s) expect(Math.abs(v) + l / 2).toBeLessThan(p.l / 2 - 1); }
    const things = new Obstacles({ ...world, trees: [], buildings: [], barriers: [], block: platformLines(world) }, platformPosts(world)), out = { x: 0, z: 0 };
    for (const t of tracks) for (let s = 0; s < t.length; s += 0.5) { const q = t.pose(s); expect(things.push(q.x, q.z, HALF_WIDE, out), `${q.x.toFixed()}, ${q.z.toFixed()}`).toBe(false); }
    // There is room to walk along the edge past everything.
    for (const p of list) for (const side of p.t) for (let v = -p.l / 2; v < p.l / 2; v += 0.5) { const [x, z] = onPlatform(p, v, side * (p.w / 2 - 0.55)); expect(things.push(x, z, 0.3, out), `${p.n} ${v}`).toBe(false); }
    for (const h of overhead(world, terrain)) for (const [x, z] of h.poles) expect(standsOn(world, x, z), `${x}, ${z}`).not.toBe(false);
  });

  it('get sound shapes', () => {
    for (const p of list) { const q = terrain.parks.find((o) => o.park.own && o.covers(p.x, p.z))!, pos = slabShape(p, q, (x, z) => terrain.street(x, z)).attributes.position; expect(pos.array.every(Number.isFinite)).toBe(true); }
  });
});

it.each([6, 8.5, 12.5])('a shelter of %s m is as long as it says', (l) => {
  for (const both of [false, true]) { const s = shelterShape(l, both); s.near.computeBoundingBox(); const b = s.near.boundingBox!; expect(b.max.x - b.min.x).toBeGreaterThan(l); expect(b.max.x - b.min.x).toBeLessThan(l + 0.8); expect(b.min.y).toBeGreaterThan(-0.15); expect(bays(l).at(-1)).toBeCloseTo(l / 2); expect(s.far.attributes.position.count).toBeLessThan(s.near.attributes.position.count / 2); }
});

it.each(TRAMMED.map((a) => a.id))('ordinary shelters at the stops of trams open towards the track: %s', (id) => {
  const map = mapOf(id), terrain = new Terrain(map); settle(map.world, terrain);
  for (const [x, z, a] of map.world.shelters) { const to = besideTram(map.world, x, z); if (to != null) expect(Math.cos(a - to), `${x}, ${z}`).toBeGreaterThan(0.95); }
});
