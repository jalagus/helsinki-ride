// The bridges of the islands: how high their decks lie, that one can ride and walk over each and not fall off, and that the one on two maps is the same on both.
import { Rider } from '../src/game/rider';
import { RoadGraph } from '../src/game/roads';
import { Walker } from '../src/game/walker';
import { carried } from '../src/world/crossings';
import type { Bridge } from '../src/world/data';
import { across, lie, REACH, SPANS, spanOf } from '../src/world/north/spans';
import { Obstacles } from '../src/world/obstacles';
import { SOLID, WATER } from '../src/world/surfaces';
import { Terrain } from '../src/world/terrain';
import { BUILT, isBuilt, mapOf } from './maps';

const ends = (b: Bridge) => { const p = b.p[0], q = b.p[b.p.length - 1], len = Math.hypot(q[0] - p[0], q[1] - p[1]); return { p, q, len, ux: (q[0] - p[0]) / len, uz: (q[1] - p[1]) / len }; };
/** Height of the deck in the map, by the share of its length. */
const top = (b: Bridge, k: number) => { const { p, len, ux, uz } = ends(b), s = b.p.map(([x, z]) => (x - p[0]) * ux + (z - p[1]) * uz), i = Math.max(1, s.findIndex((v) => v >= k * len)); return b.p[i - 1][2] + ((b.p[i][2] - b.p[i - 1][2]) * (k * len - s[i - 1])) / (s[i] - s[i - 1]); };

describe.skipIf(!isBuilt('kuusisaari'))('bridges of the islands', () => {
  const map = mapOf('kuusisaari'), terrain = new Terrain(map), graph = new RoadGraph(map.world), obstacles = new Obstacles(map.world, [], terrain.bores, terrain.perch, terrain.rails());
  const of = (id: string) => map.world.bridges.find((b) => spanOf(b, map.world)?.id === id)!, all = map.world.bridges.filter((b) => terrain.surface(b.p[b.p.length >> 1][0], b.p[b.p.length >> 1][1]) < SOLID || terrain.surface(b.p[b.p.length >> 1][0], b.p[b.p.length >> 1][1]) === WATER).map((b) => [spanOf(b, map.world)?.id ?? `at ${b.p[0][0].toFixed(0)}, ${b.p[0][1].toFixed(0)}`, b] as const); // not the passage within a house

  it('are all found by their models', () => { for (const s of SPANS) expect(of(s.id), s.id).toBeDefined(); });
  it.each([['laukkaluoto', 5.8], ['kaskisaari', 3.9], ['kuusisaari', 4], ['lehtisaari', 2.75], ['liljasaari', 2.4], ['mustasaari', 0.65]] as const)('%s lies as high in its middle as surveyed or seen in photos', (id, y) => expect(Math.abs(top(of(id), 0.5) - y)).toBeLessThan(0.2));
  it('rise evenly, without steps', () => { for (const [name, b] of all) for (let k = 1; k < b.p.length; k++) { const [x, z, y] = b.p[k], [u, v, w] = b.p[k - 1], l = Math.hypot(x - u, z - v); if (l > 0.3) expect(Math.abs(y - w) / l, name).toBeLessThan(0.17); } });

  it.each(all)('%s can be ridden and walked from end to end', (name, b) => {
    for (const back of [false, true]) {
      const e = ends(b), d = back ? -1 : 1, a = back ? e.q : e.p, x = a[0] - e.ux * d * 1, z = a[1] - e.uz * d * 1, way = Math.atan2(e.ux * d, e.uz * d), y = terrain.ride(x, z, a[2]);
      const r = new Rider(terrain, graph, obstacles); r.follow = false; Object.assign(r, { x, z, y, heading: way, speed: 4 });
      const w = new Walker(terrain, obstacles, map.world.piers); w.place(x, z, y, way);
      const gone = (q: { x: number; z: number }) => ((q.x - x) * e.ux + (q.z - z) * e.uz) * d; let step = 0, was = r.y;
      for (let i = 0; i < 60 * 60 && gone(r) < e.len; i++) { r.update(1 / 60, { powerW: 170, steer: 0, brake: 0 }); step = Math.max(step, Math.abs(r.y - was)); was = r.y; }
      expect(gone(r), `${name} ridden`).toBeGreaterThan(e.len - 1.2); expect(step, `${name} steps`).toBeLessThan(0.12);
      for (let i = 0; i < 60 * 120 && gone(w) < e.len; i++) w.update(1 / 60, { ahead: 1, side: 0, run: false, turn: 0, tilt: 0 });
      expect(gone(w), `${name} walked`).toBeGreaterThan(e.len - 1.2);
    }
  });
  it.each(all.filter(([, b]) => { const { p, q } = ends(b); return terrain.surface((p[0] + q[0]) / 2, (p[1] + q[1]) / 2) === WATER; }))('%s holds a bike and a walker who turn aside over the water', (name, b) => {
    const { p, q, ux, uz } = ends(b), x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, y = terrain.deck(x, z)!;
    for (const side of [1, -1]) {
      const heading = Math.atan2(ux, uz) + (side * Math.PI) / 2, r = new Rider(terrain, graph, obstacles); r.follow = false; Object.assign(r, { x, z, y, heading, speed: 4 });
      const w = new Walker(terrain, obstacles, map.world.piers); w.place(x, z, y, heading);
      for (let i = 0; i < 240; i++) { r.update(1 / 60, { powerW: 170, steer: 0, brake: 0 }); w.update(1 / 60, { ahead: 1, side: 0, run: true, turn: 0, tilt: 0 }); }
      for (const v of [r, w]) expect(terrain.deck(v.x, v.z), name).not.toBeNull();
    }
  });
  it('stand on roads that come up to them', () => { for (const [name, b] of all) for (const back of [false, true]) { const e = ends(b), a = back ? e.q : e.p, d = back ? 1 : -1; expect(Math.abs(terrain.street(a[0] + e.ux * d * 0.3, a[1] + e.uz * d * 0.3) - a[2]), name).toBeLessThan(0.5); } });
  it('lets water through under Lehtisaarensalmi', () => { for (let s = -14; s <= 18; s += 2) expect(terrain.surface(-54 + s * 0.766, -202 + s * 0.643), `${s}`).toBe(WATER); });

  it('has jetties whose boards stay inside their outline', () => {
    for (const ring of map.world.piers) { const { ux, uz, s0, s1, o0, o1 } = lie(ring); let area = 0; const n = 400; for (let i = 0; i < n; i++) for (const [a, b] of across(ring, ux, uz, s0 + ((s1 - s0) * (i + 0.5)) / n)) { expect(a).toBeGreaterThan(o0 - 0.01); expect(b).toBeLessThan(o1 + 0.01); area += ((b - a) * (s1 - s0)) / n; }
      const real = Math.abs(ring.reduce((s, [x, z], i) => { const [u, v] = ring[(i + 1) % ring.length]; return s + x * v - u * z; }, 0) / 2); expect(Math.abs(area - real)).toBeLessThan(0.03 * real + 0.1); }
  });
});

it.skipIf(BUILT.length < 2)('has the bridge that joins the maps at the same place and height in both', () => {
  const [a, b] = (['lauttasaari', 'kuusisaari'] as const).map((id) => { const { world } = mapOf(id); return world.bridges.find((q) => spanOf(q, world)?.id === 'laukkaluoto')!; });
  expect(a).toBeDefined(); expect(b).toBeDefined();
  const from = carried('lauttasaari', 'kuusisaari', a.p[0][0], a.p[0][1]), turned = Math.hypot(from[0] - b.p[0][0], from[1] - b.p[0][1]) > 20; expect(REACH).toBe(5);
  for (let k = 0; k <= 1; k += 0.05) expect(Math.abs(top(a, turned ? 1 - k : k) - top(b, k)), `${k}`).toBeLessThan(0.05);
});
