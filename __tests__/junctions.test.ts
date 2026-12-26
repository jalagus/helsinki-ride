// Turns at junctions, from the lines alone: one smooth curve the right way, without a kerb across it. The whole check is `node tools/ride.mjs`.
import { describe, expect, it } from 'vitest';
import { lanesOf } from '../src/game/lane';
import { RoadGraph, roomInside } from '../src/game/roads';
import { crossed } from '../src/world/crossings';
import { Terrain } from '../src/world/terrain';
import { isHook, strayKerbs, turnings } from '../tools/junctions';
import { BUILT, mapOf } from './maps';

const plain = (k: string, w: number, a: number, b: number, p: [number, number][]) => ({ k, w, a, b, p });
describe('a corner', () => {
  // A street from the south that ends in one running east and west: turning right, a line far to the right would fold back.
  const world = { nodes: [[0, 60], [0, 0], [60, 0], [-60, 0]] as [number, number][], half: 1000, edges: [plain('residential', 8, 0, 1, [[0, 60], [0, 0]]), plain('residential', 8, 1, 2, [[0, 0], [60, 0]]), plain('residential', 8, 1, 3, [[0, 0], [-60, 0]])] };
  it('is one curve, both ways', () => {
    const turns = turnings(new RoadGraph(world), world); expect(turns.length).toBeGreaterThan(4);
    for (const t of turns) { expect(t.wrong).toBeLessThan(10); expect(t.tight).toBeLessThan(1); }
  });
  it('leaves less room inside the sharper it is', () => { expect(roomInside(Math.PI / 2)).toBeLessThan(roomInside(1)); expect(roomInside(2.6)).toBeLessThan(0); });
});

describe('a turn into a short link', () => {
  // A cycleway beside a street, joined by a link of 7 m that slants back: nobody who asks for a turn is led back where they came from.
  const world = { nodes: [[-80, 0], [0, 0], [80, 0], [-6, 4], [-80, 4]] as [number, number][], half: 1000, edges: [plain('residential', 6, 0, 1, [[-80, 0], [0, 0]]), plain('residential', 6, 1, 2, [[0, 0], [80, 0]]), plain('cycleway', 3, 1, 3, [[0, 0], [-6, 4]]), plain('cycleway', 3, 3, 4, [[-6, 4], [-80, 4]])] };
  it('that only leads back is not offered', () => { const g = new RoadGraph(world); for (const q of ['left', 'right', null] as const) expect(g.choose({ edge: 0, dir: 1 }, q).leg.edge).toBe(1); });
});

describe.each(BUILT.map((a) => a.id))('junctions of %s', (id) => {
  const map = mapOf(id), { world } = map, graph = new RoadGraph(world), turns = turnings(graph, world, lanesOf(graph, new Terrain(map)));
  it('have no turn that swings the wrong way first', () => { expect(turns.length).toBeGreaterThan(1000); expect(turns.filter((t) => isHook(t, id)).map((t) => `${t.x}, ${t.z}: ${graph.edges[t.from].k} into ${graph.edges[t.to].k}`)).toEqual([]); });
  it('have no step across the way, and no crumbs of ground in the asphalt', () => {
    // Drives along loading docks and banks are off by a metre on the map: tools/ride.mjs lists those as ledges. Higher steps are the mouths of underpasses, with a road above.
    const terrain = new Terrain(map), stray = strayKerbs(graph, terrain, turns, (x, z) => !!crossed(id, x, z)), high = stray.filter((s) => s.kind === 'across' && s.h > 0.3 && s.h < 1.5 && graph.edges[s.e].k !== 'service');
    expect(high.map((s) => `${s.x}, ${s.z}: ${s.h} m on ${graph.edges[s.e].k}`)).toEqual([]);
    expect(stray.filter((s) => s.kind === 'crumb').map((s) => `${s.x}, ${s.z}: ${s.h} m2`)).toEqual([]);
  });
});
