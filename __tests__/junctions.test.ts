// Turns at junctions, from the lines alone: one smooth curve the right way, without a kerb across it. The whole check is `node tools/ride.mjs`.
import { describe, expect, it } from 'vitest';
import { lanesOf } from '../src/game/lane';
import { Rider } from '../src/game/rider';
import { RoadGraph, roomInside } from '../src/game/roads';
import { about, bearings, swing } from '../src/game/swing';
import { ownerAt, toWorld } from '../src/world/plane';
import { Obstacles } from '../src/world/obstacles';
import { Terrain } from '../src/world/terrain';
import { isHook, strayKerbs, turnings } from '../tools/junctions';
import { BUILT, mapOf } from './maps';

const plain = (k: string, w: number, a: number, b: number, p: [number, number][]) => ({ k, w, a, b, p });
describe('the measure of a swing', () => {
  // A straight that drifts a little, a corner one way and straight back, as where a drive joins a cycle path a few metres on.
  const line = (jog: number) => { const l: [number, number][] = []; for (let s = 0; s < 40; s += 0.5) l.push([s, s * 1e-5]); for (let s = 0.5; s < jog; s += 0.5) l.push([39.5, s]); for (let s = 0; s < 40; s += 0.5) l.push([39.5 + s, jog]); return bearings(l); };
  it('finds a hook of 9 m and lets one of 30 m be', () => { const a = line(9), b = line(30); expect(swing(a.h, a.s).least).toBeGreaterThan(80); expect(swing(b.h, b.s).least).toBeLessThan(10); });
  it('knows a loop', () => { const l: [number, number][] = []; for (let a = 0; a < 5; a += 0.1) l.push([Math.cos(a) * 3, Math.sin(a) * 3]); const { h, s } = bearings(l, 0.2); expect(about(h, s).most).toBeGreaterThan(250); });
});

describe('a corner', () => {
  // A street from the south that ends in one running east and west: turning right, a line far to the right would fold back.
  const world = { nodes: [[0, 60], [0, 0], [60, 0], [-60, 0]] as [number, number][], half: 1000, edges: [plain('residential', 8, 0, 1, [[0, 60], [0, 0]]), plain('residential', 8, 1, 2, [[0, 0], [60, 0]]), plain('residential', 8, 1, 3, [[0, 0], [-60, 0]])] };
  it('is one curve, both ways', () => {
    const turns = turnings(new RoadGraph(world), world); expect(turns.length).toBeGreaterThan(4);
    for (const t of turns) {
      expect(t.given).toBeLessThan(10); expect(t.tight).toBeLessThan(1); let left = 0, right = 0;
      // The corner itself bends one way only. Further out the bike moves over to where it can take it, and back: never by more than 17 degrees from the street.
      const near = t.line.map(([x, z]) => Math.hypot(x, z) < 9), first = near.indexOf(true), last = near.lastIndexOf(true) + 1;
      const { h } = bearings(t.line.slice(first, last)); for (let k = 1; k < h.length; k++) { const d = h[k] - h[k - 1]; if (d > 0) left += d; else right -= d; }
      expect(Math.min(left, right)).toBeLessThan(10);
      for (const part of [t.line.slice(0, first), t.line.slice(last)]) for (const g of bearings(part).h) expect(Math.abs(g - 90 * Math.round(g / 90))).toBeLessThan(17);
    }
  });
  it('leaves less room inside the sharper it is', () => { expect(roomInside(Math.PI / 2)).toBeLessThan(roomInside(1)); expect(roomInside(2.6)).toBeLessThan(0); });
});

describe('a turn into a short link', () => {
  // A cycleway beside a street, joined by a link of 7 m that slants back: nobody who asks for a turn is led back where they came from.
  const world = { nodes: [[-80, 0], [0, 0], [80, 0], [-6, 4], [-80, 4]] as [number, number][], half: 1000, edges: [plain('residential', 6, 0, 1, [[-80, 0], [0, 0]]), plain('residential', 6, 1, 2, [[0, 0], [80, 0]]), plain('cycleway', 3, 1, 3, [[0, 0], [-6, 4]]), plain('cycleway', 3, 3, 4, [[-6, 4], [-80, 4]])] };
  it('that only leads back is not offered', () => { const g = new RoadGraph(world); for (const q of ['left', 'right', null] as const) expect(g.choose({ edge: 0, dir: 1 }, q).leg.edge).toBe(1); });
});

describe('a triangle of paths', () => {
  // A path that forks round a small triangle, and a link beyond it.
  const world = { nodes: [[0, 60], [0, 20], [4, 0], [12, 16], [4, -60]] as [number, number][], half: 1000, edges: [plain('path', 2, 0, 1, [[0, 60], [0, 20]]), plain('path', 2, 1, 2, [[0, 20], [4, 0]]), plain('path', 2, 2, 3, [[4, 0], [12, 16]]), plain('path', 2, 3, 1, [[12, 16], [0, 20]]), plain('path', 2, 2, 4, [[4, 0], [4, -60]])] };
  it('is not offered as a turn', () => { for (const q of ['left', 'right'] as const) expect(new RoadGraph(world).choose({ edge: 1, dir: 1 }, q, undefined, [{ edge: 0, dir: 1 }]).turned).toBe(false); });
});

describe('a dead end with a ring at its end', () => {
  // A wide round of paths. Straight on at its corner a path of 40 m leads to a small ring, from which there is no other way out.
  const nodes: [number, number][] = [[0, 0], [300, 0], [300, 300], [0, 300], [0, -40], [-8, -52], [8, -52]], edges = [plain('path', 2, 3, 0, [[0, 300], [0, 0]]), plain('path', 2, 0, 1, [[0, 0], [300, 0]]), plain('path', 2, 1, 2, [[300, 0], [300, 300]]), plain('path', 2, 2, 3, [[300, 300], [0, 300]]), plain('path', 2, 0, 4, [[0, 0], [0, -40]]), plain('path', 2, 4, 5, [[0, -40], [-8, -52]]), plain('path', 2, 5, 6, [[-8, -52], [8, -52]]), plain('path', 2, 6, 4, [[8, -52], [0, -40]])];
  const g = new RoadGraph({ nodes, edges, half: 1000 });
  it('is a dead end: nobody goes in unasked, and the sign says so', () => { expect(g.choose({ edge: 0, dir: 1 }, null).leg.edge).toBe(1); expect(g.leadsTo({ edge: 4, dir: 1 })).toContain('dead end'); });
  it('can be ridden by whoever asks for it from the side', () => { expect(g.choose({ edge: 1, dir: -1 }, 'right').leg.edge).toBe(4); });
  it('is ridden round with its middle on the left', () => { expect(g.choose({ edge: 4, dir: 1 }, null, undefined, [{ edge: 0, dir: 1 }]).leg).toEqual({ edge: 7, dir: -1 }); });
});

describe.each(BUILT.map((a) => a.id))('junctions of %s', (id) => {
  const map = mapOf(id), { world } = map, graph = new RoadGraph(world), ground = new Terrain(map); new Rider(ground, graph, new Obstacles(world, [], ground.bores, ground.perch, ground.rails())); // it tells the graph where there is room
  const turns = turnings(graph, world, lanesOf(graph, ground), 5); // every fifth junction; `node tools/ride.mjs` looks at all of them, for every new area
  it('have no turn that swings the wrong way first', () => { expect(turns.length).toBeGreaterThan(200); expect(turns.filter((t) => isHook(t, id)).map((t) => `${t.x}, ${t.z}: ${graph.edges[t.from].k} into ${graph.edges[t.to].k}`)).toEqual([]); });
  it('have no step across the way, and no crumbs of ground in the asphalt', () => {
    // Drives along loading docks and banks are off by a metre on the map: tools/ride.mjs lists those as ledges. Higher steps are the mouths of underpasses, with a road above.
    const terrain = new Terrain(map), stray = strayKerbs(graph, terrain, turns, (x, z) => ownerAt(...toWorld(id, x, z)) !== id), high = stray.filter((s) => s.kind === 'across' && s.h > 0.3 && s.h < 1.5 && graph.edges[s.e].k !== 'service');
    expect(high.map((s) => `${s.x}, ${s.z}: ${s.h} m on ${graph.edges[s.e].k}`)).toEqual([]);
    expect(stray.filter((s) => s.kind === 'crumb').map((s) => `${s.x}, ${s.z}: ${s.h} m2`)).toEqual([]);
  });
});
