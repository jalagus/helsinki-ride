// Bridges above bridges, and ramps that wind over themselves.
import { Rider } from '../src/game/rider';
import { RoadGraph } from '../src/game/roads';
import { Obstacles } from '../src/world/obstacles';
import { Terrain } from '../src/world/terrain';
import { mapOf } from './maps';

describe('one deck above another', () => {
  const map = mapOf('lauttasaari'), long = map.world.bridges.map((b) => Math.hypot(b.p[b.p.length - 1][0] - b.p[0][0], b.p[b.p.length - 1][1] - b.p[0][1])), low = map.world.bridges[long.indexOf(Math.max(...long))];
  // The same bridge again five metres higher and a little to the side, before and after the real one in the list: the order must not matter.
  const high = { ...low, o: low.o.map(([x, z]) => [x + 0.6, z] as [number, number]), p: low.p.map(([x, z, y]) => [x + 0.6, z, y + 5] as [number, number, number]) };
  const plain = new Terrain(map), k = low.p.length >> 1, [x, z] = [(low.p[k - 1][0] + low.p[k][0]) / 2, (low.p[k - 1][1] + low.p[k][1]) / 2], y = plain.deck(x, z)!;
  it.each([['before', [high, ...map.world.bridges]], ['after', [...map.world.bridges, high]]] as const)('keeps everyone on their own, listed %s', (_, bridges) => {
    const t = new Terrain({ ...map, world: { ...map.world, bridges: [...bridges] } });
    expect(t.ride(x, z, y + 5)).toBeCloseTo(y + 5, 1); expect(t.ride(x, z, y)).toBeCloseTo(y, 1); expect(t.ride(x, z, y + 3)).toBeCloseTo(y, 1);
    expect(t.ride(x, z, y - 4)).toBeLessThan(y - 1); expect(t.deck(x, z, y - 4)).toBeNull();
    expect(t.onDeck(x, z, y + 5)).toBe(true); expect(t.onDeck(x, z, y)).toBe(true); expect(t.onDeck(x, z, y + 2.5)).toBe(false);
    for (const u of [0, 0.3, 0.6]) { expect(Math.abs(t.ownDeck(x + u, z, bridges.indexOf(low))! - y)).toBeLessThan(0.3); expect(Math.abs(t.ownDeck(x + u, z, bridges.indexOf(high))! - y - 5)).toBeLessThan(0.3); }
    expect(t.below(x, z, y + 9)).toBeCloseTo(y + 9, 3); expect(t.below(x, z, y)).toBeLessThan(y);
  });
  it('sets a rider down on the deck of their own road, not on the one above', () => {
    const e = map.world.edges.map((q, i) => ({ q, i })).filter(({ q }) => q.d != null && !q.t && q.p.length > 1).map(({ q, i }) => { const j = q.p.length >> 1, [ax, az] = q.p[j - 1], [bx, bz] = q.p[j]; return { i, x: (ax + bx) / 2, z: (az + bz) / 2 }; }).find((q) => { const d = plain.deck(q.x, q.z); return d != null && d - plain.street(q.x, q.z) > 2; })!;
    const own = map.world.bridges.find((b) => new Terrain({ ...map, world: { ...map.world, bridges: [b] } }).deck(e.x, e.z) != null)!, over = { ...own, o: own.o.map(([u, v]) => [u + 0.6, v + 0.6] as [number, number]), p: own.p.map(([u, v, h]) => [u + 0.6, v + 0.6, h + 5] as [number, number, number]) };
    const world = { ...map.world, bridges: [...map.world.bridges, over].reverse(), edges: map.world.edges.map((q) => (q.d == null ? q : { ...q, d: map.world.bridges.length - q.d })) }, t = new Terrain({ ...map, world }), r = new Rider(t, new RoadGraph(world), new Obstacles(world, [], t.bores, t.perch));
    r.place(e.x, e.z, 0, (k) => k === world.edges[e.i]); expect(Math.abs(r.y - plain.deck(r.x, r.z)!)).toBeLessThan(0.3);
  });
});
