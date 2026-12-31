// How the ride feels: bridges, routes, turning, climbing and walls, on the real map.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Rider } from '../src/game/rider';
import { RoadGraph, Route } from '../src/game/roads';
import { Walker } from '../src/game/walker';
import { LAUTTASAARI } from '../src/areas/lauttasaari';
import { parseMap } from '../src/world/data';
import { Obstacles } from '../src/world/obstacles';
import { Terrain } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(new URL(`../public/map/${f}`, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz'));
const STARTS = LAUTTASAARI.starts;
const terrain = new Terrain(map), graph = new RoadGraph(map.world), obstacles = new Obstacles(map.world, [], terrain.bores, terrain.perch, terrain.rails());
const bearing = (d: number) => Math.PI - (d * Math.PI) / 180, pedal = { powerW: 170, steer: 0, brake: 0 };

describe('bridges', () => {
  it('meet the road at both ends without a dip', () => {
    for (const b of map.world.bridges) for (const [e, i] of [[b.p[0], b.p[1]], [b.p[b.p.length - 1], b.p[b.p.length - 2]]]) {
      const l = Math.hypot(i[0] - e[0], i[1] - e[1]), ux = (i[0] - e[0]) / l, uz = (i[1] - e[1]) / l; if (Math.max(Math.abs(e[0]), Math.abs(e[1])) > 1585) continue;
      const road = terrain.ground(e[0] - ux * 0.6, e[1] - uz * 0.6), low = Math.min(road, e[2], terrain.deck(e[0] + ux * 8, e[1] + uz * 8) ?? Infinity); // boardwalks may go downhill
      for (let s = 0.2; s < 5; s += 0.4) { const deck = terrain.deck(e[0] + ux * s, e[1] + uz * s); if (deck != null) expect(deck, `${e[0]}, ${e[1]} at ${s}`).toBeGreaterThan(low - 0.35); }
    }
  });
  it('have railings that hold a bike and a walker', () => {
    for (const b of map.world.bridges.filter((q) => q.big)) {
      const n = b.p.length >> 1, [x, z] = [(b.p[n - 1][0] + b.p[n][0]) / 2, (b.p[n - 1][1] + b.p[n][1]) / 2], deck = terrain.deck(x, z), way = Math.atan2(b.p[b.p.length - 1][0] - b.p[0][0], b.p[b.p.length - 1][1] - b.p[0][1]);
      if (deck == null || deck - terrain.ground(x, z) < 1.5) continue;
      for (const side of [1, -1]) {
        const r = new Rider(terrain, graph, obstacles); r.follow = false; Object.assign(r, { x, z, y: deck, heading: way + (side * Math.PI) / 2, speed: 5 });
        const w = new Walker(terrain, obstacles); w.place(x, z, deck, way + (side * Math.PI) / 2);
        for (let i = 0; i < 300; i++) { r.update(0.03, pedal); w.update(0.03, { ahead: 1, side: 0, run: true, turn: 0, tilt: 0 }); }
        expect(Math.abs(r.y - deck)).toBeLessThan(1.2); expect(Math.abs(w.y - deck)).toBeLessThan(1.2);
      }
    }
  });
});

it.each(STARTS.map((s) => [s.name, s] as const))('shows the island to someone who only pedals from %s', (_, s) => {
  const roads = (e: { k: string }) => !['service', 'path', 'footway', 'track'].includes(e.k);
  const r = new Route(graph, s.x, s.z, bearing(s.heading), s.path ? () => true : roads), seen = new Set<number>(); let turns = 0, was = r.edge, fold = false;
  for (let d = 0; d < 40000; d += 4) { r.advance(4); seen.add(graph.edges.indexOf(was)); if (r.fold != null && r.fold < 4) { if (!fold) turns++; fold = true; } else fold = false; was = r.edge; }
  let km = 0; for (const i of seen) km += graph.length[i] / 1000;
  expect(km).toBeGreaterThan(26); expect(turns).toBeLessThan(4);
});

it('turns round on the spot where the street is jammed, without a jump', () => {
  const r = new Rider(terrain, graph, obstacles); r.place(STARTS[0].x, STARTS[0].z, 0); r.speed = 0; const x = r.x, z = r.z, h = r.heading; let was = { x, z }, step = 0, away = 0;
  expect(r.turnHere()).toBe(true);
  for (let k = 0; k < 150; k++) { r.update(1 / 30, { powerW: 0, steer: 0, brake: 1 }); step = Math.max(step, Math.hypot(r.x - was.x, r.z - was.z)); was = { x: r.x, z: r.z }; away = Math.max(away, Math.hypot(r.x - x, r.z - z)); }
  expect(Math.cos(r.heading - h)).toBeLessThan(-0.95); expect(step).toBeLessThan(0.1); expect(away).toBeLessThan(0.6);
});
it('turns round in a calm swing, on the road and off it', () => {
  for (const follow of [true, false]) {
    const r = new Rider(terrain, graph, obstacles); r.place(STARTS[0].x, STARTS[0].z, 0); r.setFollow(follow); r.speed = 6; r.turnBack();
    const from = r.heading; let most = 0;
    for (let i = 0; i < 260; i++) { const h = r.heading; r.update(1 / 60, pedal); most = Math.max(most, Math.abs(Math.atan2(Math.sin(r.heading - h), Math.cos(r.heading - h))) * 60); }
    expect(most).toBeLessThan(2.8); if (!follow) expect(Math.cos(r.heading - from)).toBeLessThan(-0.95);
  }
});

it('counts every hill over half a metre, and no walls are ridden up', () => {
  const r = new Rider({ surface: () => 1, bore: () => undefined, ground: () => 0, street: () => 0, deck: () => null, onDeck: () => false, wet: () => false, ride: (_x: number, z: number) => (z < 60 ? 0.4 * (1 - Math.cos(z / 3)) : z > 100 ? 7 : 0) } as unknown as Terrain, new RoadGraph({ nodes: [[0, 0], [0, 200]], edges: [{ a: 0, b: 1, p: [[0, 0], [0, 200]], k: 'residential', w: 6 }] }), { push: () => false });
  r.place(0, 1, 0); r.resetTrip(); r.setFollow(false); for (let i = 0; i < 2400; i++) r.update(1 / 60, { ...pedal, powerW: 220 });
  expect(r.climb).toBeGreaterThan(1.8); expect(r.climb).toBeLessThan(3.6); expect(r.z).toBeGreaterThan(95); expect(r.z).toBeLessThan(100.5); expect(r.y).toBeLessThan(1);
});

it('starts on the road beside the kerb, and below the street in an underpass', () => {
  const r = new Rider(terrain, graph, obstacles);
  for (const [x, z] of [[521, -414], [499, -318], [114, -500]]) { r.place(x, z, 0); expect([1, 3, 16]).toContain(terrain.surface(r.x, r.z)); expect(r.y).toBeCloseTo(terrain.street(r.x, r.z)); }
  r.place(1247, -1108, 0); expect(r.y).toBeCloseTo(terrain.ride(1247, -1108, -9), 1);
});
