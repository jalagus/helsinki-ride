// The sheets the world is surveyed in, and what belongs to each. The world they make together is in world.test.ts.
import { existsSync, readFileSync } from 'node:fs';
import { Rider } from '../src/game/rider';
import { RoadGraph } from '../src/game/roads';
import { AREAS } from '../src/areas';
import { usualScenes } from '../src/areas/usual';
import { AREA_IDS, bridged, bridgesOf, carried, OFFSET } from '../src/world/crossings';
import { Obstacles } from '../src/world/obstacles';
import { WATER } from '../src/world/surfaces';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

describe('the list of areas', () => {
  it('has each once, with ids that tell every start and sight apart', () => {
    expect(AREAS.map((a) => a.id)).toEqual([...AREA_IDS]); expect(new Set(AREAS.map((a) => a.path)).size).toBe(AREAS.length); expect(existsSync(new URL('../public/map/world.json.gz', import.meta.url))).toBe(true);
    for (const all of [AREAS.flatMap((a) => a.starts), AREAS.flatMap((a) => a.sights)]) expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    for (const a of AREAS) { expect(a.starts.length, a.name).toBeGreaterThan(0); for (const s of a.sights) expect(s.from, s.name).toMatch(/^https?:/); }
  });
  it('has the general models in every area but the first, which has older ones', () => {
    for (const a of AREAS.slice(1)) for (const s of usualScenes) expect(a.hand.scenes, a.name).toContain(s);
  });
  it('has its middle where the map tools have it', () => {
    const at = Object.fromEntries([...readFileSync('tools/map/area.py', 'utf8').matchAll(/^ {4}"(\w+)": Area\(([\d_]+), ([\d_]+)/gm)].map(([, id, e, n]) => [id, [e, n].map((v) => Number(v.replaceAll('_', '')))]));
    expect(Object.keys(at).sort()).toEqual([...AREA_IDS].sort());
    for (const id of AREA_IDS) expect([...OFFSET[id]], id).toEqual([at.lauttasaari[0] - at[id][0], at[id][1] - at.lauttasaari[1]]);
  });
});

// What the document on new areas asks for: an area that lacks one of these is not done.
it('has the maps of the first areas, so that the tests that ride them are not left out', () => { expect(BUILT.slice(0, 4).map((a) => a.id)).toEqual(AREA_IDS.slice(0, 4)); });
describe.each(BUILT.map((a) => [a.name, a] as const))('the area %s is whole', (_, area) => {
  it('has sights enough, and trams where the map has tracks', () => {
    expect(area.sights.length).toBeGreaterThanOrEqual(10); expect(!!mapOf(area.id).world.rails?.length).toBe(!!area.hand.trams?.length || area.id === 'lauttasaari' && !!mapOf(area.id).world.rails?.length);
  });
  it('lays crushed stone along its villas', () => { if (area.id !== 'lauttasaari') { const { world } = mapOf(area.id), covers = area.hand.covers?.(world, new Terrain(mapOf(area.id))) ?? []; expect(covers.length).toBeGreaterThan(0); } });
  it('has big roads for the cars', () => {
    const { world } = mapOf(area.id); for (const e of world.drives ?? []) { expect(world.nodes[e.a], e.n).toBeDefined(); expect(world.nodes[e.b], e.n).toBeDefined(); expect(world.edges).not.toContain(e); }
  });
});

describe('bridges between two sheets', () => {
  it('are the same place in both', () => { expect(carried('lauttasaari', 'kuusisaari', -1005, -1545)).toEqual([295, 1105]); for (const a of AREA_IDS) for (const b of AREA_IDS) expect(carried(b, a, ...carried(a, b, 12, 34))).toEqual([12, 34]); });
  it('get their way back if the map left it out, and only then', () => {
    const [[a, b]] = bridgesOf('lauttasaari'), w = { nodes: [[-1067, -1375], a] as [number, number][], edges: [{ a: 0, b: 1, p: [[-1067, -1375], a] as [number, number][], k: 'cycleway', w: 3 }] };
    bridged(w); expect(w.edges).toHaveLength(2); expect(w.edges[1].p).toEqual([a, b]); expect(w.edges[1].a).toBe(1); bridged(w); expect(w.edges).toHaveLength(2);
  });
});

describe.each(BUILT.map((a) => [a.name, a] as const))('the map of %s', (_, area) => {
  const map = mapOf(area.id), terrain = new Terrain(map), graph = new RoadGraph(map.world), obstacles = new Obstacles(map.world, [], terrain.bores, terrain.perch, terrain.rails()), { half } = map.world;

  it('has its starts on dry ground and a way near every sight', () => {
    for (const s of area.starts) { const r = new Rider(terrain, graph, obstacles); r.place(s.x, s.z); expect(Math.hypot(r.x - s.x, r.z - s.z), s.id).toBeLessThan(60); expect(terrain.surface(r.x, r.z), s.id).not.toBe(WATER); }
    // Each sight must count as reached by someone who only rides, by its own `near`.
    const gap = (x: number, z: number) => Math.min(...map.world.edges.filter((e) => e.k !== 'steps').flatMap((e) => e.p.slice(1).map(([bx, bz], i) => { const [ax, az] = e.p[i], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * t - x, az + dz * t - z); })));
    expect(area.sights.filter((s) => gap(s.x, s.z) >= s.near).map((s) => `${s.id}: ${gap(s.x, s.z).toFixed(1)} m from a way, near ${s.near}`)).toEqual([]);
  });
  it('has room for what is set by hand', () => {
    for (const [x, z] of area.hand.swans ?? []) for (let k = 0; k < 8; k++) expect(terrain.surface(x + Math.cos(k * 0.785) * 8, z + Math.sin(k * 0.785) * 8), `swans at ${x}, ${z}`).toBe(WATER);
    for (const thing of area.hand.things?.() ?? []) for (const [x, z] of thing.spots) { expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(half); }
  });
});
