// People on foot who really walk up to every crossing with a red light, from every way that leads there: nobody may step into the road.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/game/bikeModel', () => ({ BikeModel: class { group = new THREE.Group(); straps = {}; setJersey() {} update() {} } }));
vi.mock('../src/game/townBike', () => ({ TownBike: class { group = new THREE.Group(); update() {} distance() {} } }));
vi.mock('../src/game/pedestrian', () => ({ Pedestrian: class { group = new THREE.Group(); update() {} distance() {} } }));
vi.mock('../src/world/cars', async (real) => ({ ...(await real<object>()), CarSet: class { group = new THREE.Group(); begin() {} end() {} put() {} static kind() { return 'hatch'; } static lamps() { return []; } } }));
import { Life } from '../src/game/life';
import { footSide, Trip, type Ways } from '../src/game/ways';
import { Obstacles } from '../src/world/obstacles';
import { settle } from '../src/world/props';
import { Signals } from '../src/world/signals';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

type Leg = { e: number; dir: 1 | -1 };
interface Walking { kind: string; trip: Trip | null; line: unknown[]; x: number; y: number; z: number; heading: number; course: number; v: number; want: number; aside: number; stuck: number; push: number; gave: number; press: unknown }

describe.each(BUILT.filter((a) => mapOf(a.id).world.signals?.length).map((a) => [a.id, a] as const))('walkers at a red light: %s', (id, area) => {
  it('stop before the road wherever they come from', () => {
    let seed = 7; const chance = vi.spyOn(Math, 'random').mockImplementation(() => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; });
    const { world, ...rest } = mapOf(id), terrain = new Terrain({ world, ...rest }); settle(world, terrain); const life = new Life(world, terrain, new Obstacles(world, [], terrain.bores, terrain.perch), area.hand), lights = new Signals(world, terrain); lights.show = () => 'red'; life.signals = lights;
    const inner = life as unknown as { movers: Walking[]; ways: { foot: Ways }; move(m: Walking, dt: number, v: object): boolean }, w = inner.ways.foot, m = inner.movers.find((q) => q.kind === 'foot')!, far = { x: 1e5, z: 1e5, speed: 0, heading: 0, walking: true }, DT = 0.05;
    const legs = w.list.flatMap((e) => ([1, -1] as const).map((dir): Leg => ({ e, dir }))).filter((l) => w.may(l)), into = (l: Leg) => { const e = w.edges[l.e], n = l.dir > 0 ? e.a : e.b; return legs.filter((q) => q.e !== l.e && (q.dir > 0 ? w.edges[q.e].b : w.edges[q.e].a) === n); };
    const past: string[] = []; let tried = 0;
    for (const j of lights.list) for (const g of j.gates.filter((q) => q.kind === 'walk')) for (const l of legs) {
      const p = w.edges[l.e].p; if (!p.some(([x, z]) => Math.hypot(x - g.x, z - g.z) < 80)) continue;
      let at = -1, u0 = 1; for (let s = 0; s < w.length[l.e]; s += 0.5) { const q = w.pose(l, s), o = footSide(w.edges[l.e]), x = q.x - q.dz * o - g.x, z = q.z + q.dx * o - g.z, u = x * g.dx + z * g.dz, side = -x * g.dz + z * g.dx; if (u0 < 0 && u >= 0 && side > -g.left && side < g.right && q.dx * g.dx + q.dz * g.dz > 0.6) { at = s; break; } u0 = u; if (s === 0 && u > 0 && u < 2) u0 = 1; }
      if (at < 0) continue;
      const from = at - 9; for (const before of from >= 0.5 ? [null] : into(l)) {
        const trip = new Trip(w, before ?? l, before ? Math.max(0.5, w.length[before.e] + from) : from), at0 = trip.at(0, footSide, 2); if (before) (trip as unknown as { legs: Leg[] }).legs = [before, l];
        Object.assign(m, { trip, line: [], v: 1.3, want: 1.3, aside: 0, stuck: 0, push: 0, gave: 0, press: null, x: at0.x, z: at0.z, heading: Math.atan2(at0.dx, at0.dz), course: Math.atan2(at0.dx, at0.dz), y: terrain.ride(at0.x, at0.z, terrain.ground(at0.x, at0.z)) });
        let u = (m.x - g.x) * g.dx + (m.z - g.z) * g.dz; if (u > -1) continue; tried++;
        for (let k = 0; k < 16 / DT; k++) {
          m.line.length = 0; if (!inner.move(m, DT, far)) break; const now = (m.x - g.x) * g.dx + (m.z - g.z) * g.dz, side = -(m.x - g.x) * g.dz + (m.z - g.z) * g.dx;
          if (u < 0.4 && now >= 0.4 && side > -g.left + 0.3 && side < g.right - 0.3 && Math.sin(m.heading) * g.dx + Math.cos(m.heading) * g.dz > 0.5) { past.push(`${m.x.toFixed(1)}, ${m.z.toFixed(1)}`); break; } u = now;
        }
      }
    }
    m.trip = null; chance.mockRestore(); expect(tried).toBeGreaterThan(10); expect([tried, ...past]).toEqual([tried]);
  });
  it('are not run by cars and bikes that have only just appeared', () => {
    let seed = 11; const chance = vi.spyOn(Math, 'random').mockImplementation(() => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; });
    const { world, ...rest } = mapOf(id), terrain = new Terrain({ world, ...rest }); settle(world, terrain); const life = new Life(world, terrain, new Obstacles(world, [], terrain.bores, terrain.perch), area.hand), lights = new Signals(world, terrain); lights.show = () => 'red'; life.signals = lights;
    const inner = life as unknown as { movers: Walking[]; spawn(m: Walking, v: object, close: boolean): boolean; move(m: Walking, dt: number, v: object): boolean }, far = { x: 1e5, z: 1e5, speed: 0, heading: 0, walking: true }, past: string[] = []; let near = 0;
    for (const j of lights.list) for (const kind of ['car', 'bike']) for (let n = 0; n < 40; n++) {
      const m = inner.movers.find((q) => q.kind === kind)!; for (const q of inner.movers) q.trip = null; if (!inner.spawn(m, { x: j.x + 30, z: j.z, heading: n, speed: 0, walking: true, eye: { x: j.x, y: 900, z: j.z }, look: { x: 0, y: 1, z: 0 } }, true)) continue;
      const gates = j.gates.filter((g) => g.kind === 'road'), on = () => gates.map((g) => [(m.x - g.x) * g.dx + (m.z - g.z) * g.dz, -(m.x - g.x) * g.dz + (m.z - g.z) * g.dx]); let was = on(); const first = was; if (was.some(([u]) => u < 0 && u > -25)) near++;
      for (let k = 0; k < 60; k++) { m.line.length = 0; if (!inner.move(m, 0.05, far)) break; const now = on(); if (now.some(([u, o], i) => first[i][0] < -0.3 && was[i][0] < 0 && u >= 0 && o > -gates[i].left && o < gates[i].right && Math.sin(m.heading) * gates[i].dx + Math.cos(m.heading) * gates[i].dz > 0.5)) { past.push(`${kind} ${m.x.toFixed(1)}, ${m.z.toFixed(1)}`); break; } was = now; }
    }
    for (const q of inner.movers) q.trip = null; chance.mockRestore(); expect(near).toBeGreaterThan(5); expect(past).toEqual([]);
  });
});
