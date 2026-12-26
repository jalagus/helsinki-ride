// The areas, and the bridges between them: one can ride from one map into the next and back, and nothing of one shows up in another.
import { existsSync, readFileSync } from 'node:fs';
import { Rider } from '../src/game/rider';
import { RoadGraph, Route } from '../src/game/roads';
import { Walker } from '../src/game/walker';
import { areaBy, areaHere, AREAS, startIn } from '../src/areas';
import { usualScenes } from '../src/areas/usual';
import { AREA_IDS, bridged, carried, crossed, CROSSINGS, nearing, OFFSET } from '../src/world/crossings';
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
  it('knows a map by its name, and an old one without a name as Lauttasaari', () => {
    expect(areaHere({}).id).toBe('lauttasaari'); expect(areaHere({ area: 'kuusisaari' }).id).toBe('kuusisaari'); expect(areaHere({ area: 'atlantis' }).id).toBe('lauttasaari');
    expect(startIn(areaBy('kuusisaari'), 'metro')).toBe(areaBy('kuusisaari').starts[0]);
  });
});

// What the document on new areas asks for: an area that lacks one of these is not done.
describe.each(AREAS.map((a) => [a.name, a] as const))('the area %s is whole', (_, area) => {
  it('has a map, so that the tests that ride it are not left out', () => { expect(BUILT).toContain(area); });
  it('can be reached over a bridge', () => { expect(CROSSINGS[area.id].length).toBeGreaterThan(0); });
  it('has sights enough, and trams where the map has tracks', () => {
    expect(area.sights.length).toBeGreaterThanOrEqual(10); expect(!!mapOf(area.id).world.rails?.length).toBe(!!area.hand.trams?.length || area.id === 'lauttasaari' && !!mapOf(area.id).world.rails?.length);
  });
  it('lays crushed stone along its villas', () => { if (area.id !== 'lauttasaari') { const { world } = mapOf(area.id), covers = area.hand.covers?.(world, new Terrain(mapOf(area.id))) ?? []; expect(covers.length).toBeGreaterThan(0); } });
  it('has big roads for the cars', () => {
    const { world } = mapOf(area.id); for (const e of world.drives ?? []) { expect(world.nodes[e.a], e.n).toBeDefined(); expect(world.nodes[e.b], e.n).toBeDefined(); expect(world.edges).not.toContain(e); }
  });
});

describe('crossings', () => {
  it('are the same place in both maps', () => {
    expect(carried('lauttasaari', 'kuusisaari', -1005, -1545)).toEqual([295, 1105]);
    for (const id of AREA_IDS) for (const c of CROSSINGS[id]) {
      const back = CROSSINGS[c.to].find((q) => q.to === id)!; c.way.forEach((p, i) => { const [x, z] = carried(id, c.to, ...p); expect(Math.hypot(x - back.way[i][0], z - back.way[i][1])).toBeLessThan(1e-6); });
      expect(c.out[0] * back.out[0] + c.out[1] * back.out[1]).toBeCloseTo(-1); expect(carried(c.to, id, ...carried(id, c.to, 12, 34))).toEqual([12, 34]);
    }
  });
  it('do not send back whoever has just arrived, wherever on the bridge the picture went dark', () => {
    for (const id of AREA_IDS) for (const c of CROSSINGS[id]) for (let on = 0.1; on < 25; on += 1) for (const side of [-1.5, 0, 1.5]) {
      const x = c.at[0] + c.out[0] * on - c.out[1] * side, z = c.at[1] + c.out[1] * on + c.out[0] * side; expect(crossed(id, x, z)).toBe(c); expect(crossed(c.to, ...carried(id, c.to, x, z))).toBeUndefined();
    }
  });
  it('are only at the bridge, and seen coming', () => {
    const [c] = CROSSINGS.lauttasaari; expect(crossed('lauttasaari', c.at[0] - c.out[0], c.at[1] - c.out[1])).toBeUndefined(); expect(crossed('lauttasaari', c.at[0] + 10, c.at[1] - 5)).toBeUndefined();
    expect(nearing('lauttasaari', c.at[0], c.at[1] + 300)).toBe(c); expect(nearing('lauttasaari', 0, 0)).toBeUndefined();
  });
  it('get their way back if the map left it out, and only then', () => {
    const [{ way: [a, b] }] = CROSSINGS.lauttasaari, w = { nodes: [[-1067, -1375], a] as [number, number][], edges: [{ a: 0, b: 1, p: [[-1067, -1375], a] as [number, number][], k: 'cycleway', w: 3 }] };
    bridged(w); expect(w.edges).toHaveLength(2); expect(w.edges[1].p).toEqual([a, b]); expect(w.edges[1].a).toBe(1); bridged(w); expect(w.edges).toHaveLength(2);
  });
});

describe.each(BUILT.map((a) => [a.name, a] as const))('the map of %s', (_, area) => {
  const map = mapOf(area.id), terrain = new Terrain(map), graph = new RoadGraph(map.world), obstacles = new Obstacles(map.world, [], terrain.bores, terrain.perch, terrain.rails()), { half } = map.world;
  let seed = 5; const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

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

  it.each(CROSSINGS[area.id].map((c) => [c.name, c] as const))('leads out to %s on the road, freely and on foot', (name, c) => {
    // From 100 m before the line, with a turn asked for wherever the signs name the other side.
    const n = graph.nearest(c.at[0], c.at[1]); expect(n.distance).toBeLessThan(3);
    const dir = Math.atan2(c.out[0], c.out[1]), from = [c.at[0] - c.out[0] * 15, c.at[1] - c.out[1] * 15];
    const led = new Rider(terrain, graph, obstacles); led.place(from[0], from[1], dir, () => true); expect(led.route.fold).toBeNull();
    const free = new Rider(terrain, graph, obstacles); free.place(from[0], from[1], dir, () => true); free.setFollow(false);
    for (const r of [led, free]) { let slow = 99; for (let i = 0; i < 60 * 40 && !crossed(area.id, r.x, r.z); i++) { r.update(1 / 60, { powerW: 170, steer: 0, brake: 0 }); if (i > 300) slow = Math.min(slow, r.speed); } expect(crossed(area.id, r.x, r.z)).toBe(c); expect(slow).toBeGreaterThan(3); expect(Math.cos(r.heading - dir)).toBeGreaterThan(0.9);
      for (let i = 0; i < 30; i++) r.update(1 / 60, { powerW: 170, steer: 0, brake: 0 }); expect(crossed(area.id, r.x, r.z)).toBe(c); }
    const w = new Walker(terrain, obstacles, map.world.piers); w.place(from[0], from[1], terrain.deck(from[0], from[1])!, dir); for (let i = 0; i < 60 * 15; i++) w.update(1 / 60, { ahead: 1, side: 0, run: false, turn: 0, tilt: 0 }); expect(crossed(area.id, w.x, w.z)).toBe(c);
    expect(graph.edges.some((_, e) => ([1, -1] as const).some((d) => graph.leadsTo({ edge: e, dir: d }) === name))).toBe(true);
  });
  it.each(CROSSINGS[area.id].map((c) => [c.name, c] as const))('sends nobody out to %s who only pedals, but whoever takes the turn', (_, c) => {
    const near = graph.edges.map((e, i) => ({ e, i, d: Math.hypot(e.p[0][0] - c.at[0], e.p[0][1] - c.at[1]) })).filter((q) => q.d < 700 && (q.e.p[0][0] - c.at[0]) * c.out[0] + (q.e.p[0][1] - c.at[1]) * c.out[1] < -5 && graph.out({ edge: q.i, dir: 1 }) === null && graph.out({ edge: q.i, dir: -1 }) === null); let asked = 0;
    for (const { e } of near.slice(0, 60)) {
      const [x, z] = e.p[0], on = new Route(graph, x, z, 0, () => true); for (let d = 0; d < 6000; d += 4) { on.advance(4); const p = on.sample(0, () => 0); expect(crossed(area.id, p.x, p.z)).toBeUndefined(); }
      const r = new Route(graph, x, z, 0, () => true); let out = false;
      for (let d = 0; d < 9000 && !out; d += 4) { for (const side of ['left', 'right'] as const) if (r.offer(side)?.to === c.name && !r.turn) { r.ask(side); asked++; } r.advance(4); const p = r.sample(0, () => 0); out = !!crossed(area.id, p.x, p.z); }
      if (asked) { expect(out).toBe(true); break; }
    }
    expect(asked).toBeGreaterThan(0);
  });

  it('can be ridden with random turns, without jumps or swimming', () => {
    const problems = new Set<string>();
    for (const s of area.starts) {
      const r = new Rider(terrain, graph, obstacles); r.place(s.x, s.z); let at = [r.x, r.y, r.z];
      while (r.distance < 4000) {
        if (random() < 0.01) r.route.ask(random() < 0.5 ? 'left' : 'right');
        r.update(0.05, { powerW: 250, steer: 0, brake: 0 }); if (crossed(area.id, r.x, r.z)) { r.place(s.x, s.z); at = [r.x, r.y, r.z]; continue; }
        const where = `${r.route.edge.n ?? r.route.edge.k} at ${r.x.toFixed(0)}, ${r.z.toFixed(0)}`;
        if (Math.hypot(r.x - at[0], r.z - at[2]) > 2.5) problems.add(`jumped: ${where}`); if (Math.abs(r.y - at[1]) > 0.45) problems.add(`height step ${Math.abs(r.y - at[1]).toFixed(2)} m: ${where}`);
        if (terrain.surface(r.x, r.z) === WATER && terrain.deck(r.x, r.z) == null) problems.add(`in the water: ${where}`); at = [r.x, r.y, r.z];
      }
    }
    expect([...problems].slice(0, 12)).toEqual([]);
  });
});
