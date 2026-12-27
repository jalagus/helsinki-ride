// Traffic among itself, with the trams and with the player: a short ride at places along every tram line, with everyone's outlines compared. Nobody drives into anyone.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/game/bikeModel', () => ({ BikeModel: class { group = new THREE.Group(); straps = {}; setJersey() {} update() {} } }));
vi.mock('../src/game/townBike', () => ({ TownBike: class { group = new THREE.Group(); update() {} distance() {} } }));
vi.mock('../src/game/pedestrian', () => ({ Pedestrian: class { group = new THREE.Group(); update() {} distance() {} } }));
vi.mock('../src/world/cars', async (real) => ({ ...(await real<object>()), CarSet: class { group = new THREE.Group(); begin() {} end() {} put() {} static kind() { return "hatch"; } static lamps() { return []; } } }));
import { apart, Life, STEP, tramAhead } from '../src/game/life';
import { Rider } from '../src/game/rider';
import { RoadGraph } from '../src/game/roads';
import { Obstacles } from '../src/world/obstacles';
import { settle } from '../src/world/props';
import { Terrain } from '../src/world/terrain';
import { Trams } from '../src/world/trams';
import { Walker } from '../src/game/walker';
import { BUILT, mapOf, TRAMMED } from './maps';

const at = (x: number, z: number, h = 0) => ({ x, z, dx: Math.sin(h), dz: Math.cos(h) });
describe('outlines', () => {
  it('are as far apart as they look', () => {
    expect(apart(at(0, 0), [2, 1], at(0, 7), [2, 1])).toBeCloseTo(3); expect(apart(at(0, 0), [2, 1], at(3.5, 0), [2, 1])).toBeCloseTo(1.5);
    expect(apart(at(0, 0), [2, 1], at(0, 4, Math.PI / 2), [2, 1])).toBeCloseTo(1); expect(apart(at(0, 0), [2, 1], at(0.5, 2), [2, 1])).toBeLessThan(0);
  });
  it('keep drivers off the rails in front of a tram, and let those go on who are across in time or on them already', () => {
    const sweep = (from: number, v: number) => Array.from({ length: 10 }, (_, k) => at(from + v * k * 0.8, 10, Math.PI / 2)), car = [2.4, 0.92] as const, tram = [4, 1.2] as const;
    expect(tramAhead((d) => at(0, d), car, sweep(-30, 10), 0.8, tram, 3.5, 0.12)).toBeLessThan(6);
    expect(tramAhead((d) => at(0, d), car, sweep(-300, 10), 0.8, tram, 3.5, 0.12)).toBe(Infinity);
    expect(tramAhead((d) => at(0, 10 + d), car, sweep(-20, 10), 0.8, tram, 3.5, 0.12)).toBe(Infinity);
  });
});

describe.each(TRAMMED.map((a) => [a.id, a] as const))('traffic along the tram lines: %s', (id, area) => {
  it('never runs into a tram, a car or the rider', () => {
    let seed = 7; const chance = vi.spyOn(Math, 'random').mockImplementation(() => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; });
    const { world, ...rest } = mapOf(id), terrain = new Terrain({ world, ...rest }); settle(world, terrain);
    const walls = new Obstacles(world, [], terrain.bores, terrain.perch), life = new Life(world, terrain, walls, area.hand), trams = new Trams(world, terrain), rider = new Rider(terrain, new RoadGraph(world), walls), DT = 0.05, HALF = { car: [2.2, 0.88], bike: [0.85, 0.22], foot: [0.18, 0.22] } as const; life.heavy = trams.list.flatMap((t) => t.parts);
    type Body = { kind: 'car' | 'bike' | 'foot'; trip: object | null; x: number; y: number; z: number; heading: number; v: number }; const movers = (life as unknown as { movers: Body[] }).movers, met: Record<string, number> = {}, where: string[] = []; let cars = 0, n = 0; rider.setFollow(true);
    const lines = [...new Set(trams.list.map((t) => t.track))], spots = lines.flatMap((t) => Array.from({ length: 3 }, (_, k) => t.pose(t.length * (0.2 + 0.3 * k))));
    for (const s of spots) {
      rider.place(s.x, s.z, Math.atan2(s.dx, s.dz));
      for (let k = 0; k < 18 / DT; k++) {
        const path = Array.from({ length: 11 }, (_, q) => rider.foresee(q * STEP)), v = { x: rider.x, z: rider.z, speed: rider.speed, heading: rider.heading, walking: false, path }, most = life.hold(v);
        rider.dodge = life.dodge(v, rider.swung); rider.update(DT, { powerW: rider.speed > most ? 0 : 170, steer: 0, brake: rider.speed > most ? Math.min(1, 0.3 + (rider.speed - most) * 0.5) : 0 }); life.update(DT, v); trams.update(DT, [...life.bodies(), { x: rider.x, z: rider.z, r: 0.9 }]);
        if (k % 4) continue; const out = movers.filter((m) => m.trip), all = [...out.map((m) => ({ k: m.kind as string, p: at(m.x, m.z, m.heading), y: m.y, h: HALF[m.kind] as readonly number[] })), { k: 'rider', p: at(rider.x, rider.z, rider.heading), y: rider.y, h: [0.85, 0.22] }, ...life.heavy.filter((o) => o.x < 1e5).map((o) => ({ k: 'tram', p: at(o.x, o.z, o.heading), y: terrain.ride(o.x, o.z, 0), h: [o.half[0], 1.2] }))];
        n++; cars += out.filter((m) => m.kind === 'car').length;
        for (let a = 0; a < all.length; a++) for (let b = 0; b < a; b++) { const p = all[a], q = all[b]; if ((p.k === 'tram' && q.k === 'tram') || Math.abs(p.p.x - q.p.x) > 14 || Math.abs(p.p.z - q.p.z) > 14 || Math.abs(p.y - q.y) > 3) continue; if (apart(p.p, [p.h[0], p.h[1]], q.p, [q.h[0], q.h[1]]) < -0.1) { const key = [p.k, q.k].sort().join('-'); met[key] = (met[key] ?? 0) + DT * 4; if (where.length < 12) where.push(`${key} ${p.p.x.toFixed()}, ${p.p.z.toFixed()}`); } }
      }
    }
    chance.mockRestore(); expect(cars / n).toBeGreaterThan(6);
    for (const pair of ['car-tram', 'bike-tram', 'foot-tram', 'car-rider', 'car-car', 'car-foot']) expect(met[pair] ?? 0, `${pair}: ${where.join(' | ')}`).toBeLessThan(1);
  });
});

// Whole rides with a stop and a walk away from the bike: what the player sees and leaves behind counts at every speed, also at none.
describe.each(BUILT.map((a) => [a.id, a] as const))('life around the player: %s', (id, area) => {
  it('neither appears nor vanishes in plain view, nor passes through the player or the parked bike', () => {
    let seed = 11; const chance = vi.spyOn(Math, 'random').mockImplementation(() => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; });
    const { world, ...rest } = mapOf(id), terrain = new Terrain({ world, ...rest }); settle(world, terrain);
    const walls = new Obstacles(world, [], terrain.bores, terrain.perch), life = new Life(world, terrain, walls, area.hand), graph = new RoadGraph(world), rider = new Rider(terrain, graph, walls), walker = new Walker(terrain, walls, world.piers), DT = 0.05, HALF = { car: [2.2, 0.88], bike: [0.85, 0.22], foot: [0.18, 0.22] } as const;
    type Body = { kind: 'car' | 'bike' | 'foot'; trip: object | null; x: number; y: number; z: number; heading: number }; const movers = (life as unknown as { movers: Body[] }).movers, odd: string[] = []; rider.setFollow(true);
    const streets = graph.edges.map((_, i) => i).filter((i) => ['tertiary', 'residential', 'cycleway'].includes(graph.edges[i].k) && graph.length[i] > 40), spots = [0.2, 0.5, 0.8].map((f) => graph.pose({ edge: streets[Math.floor(f * streets.length)], dir: 1 }, 20));
    for (const s of spots) {
      rider.place(s.x, s.z, Math.atan2(s.dx, s.dz)); const was = new Map<Body, { trip: object | null; x: number; z: number }>(); let afoot = false;
      for (let k = 0; k < 60 / DT; k++) {
        const t = k * DT, walking = t > 34, look = { x: rider.x, z: rider.z, speed: rider.speed, heading: rider.heading, walking: false, path: Array.from({ length: 11 }, (_, q) => rider.foresee(q * STEP)) };
        if (walking) { if (!afoot) { afoot = true; walker.place(rider.x + Math.cos(rider.heading) * 0.7, rider.z - Math.sin(rider.heading) * 0.7, rider.y, rider.heading); } walker.update(DT, { ahead: 1, side: 0, run: false, turn: 0, tilt: 0 }); }
        else { const most = life.hold(look); rider.dodge = life.dodge(look, rider.swung); if (most < 0.1 && rider.speed < 1) rider.speed = Math.max(0, rider.speed - 6 * DT); rider.update(DT, { powerW: t > 28 || rider.speed > most ? 0 : 170, steer: 0, brake: t > 28 ? 0.6 : rider.speed > most ? Math.min(1, 0.3 + (rider.speed - most) * 0.5) : 0 }); }
        const h = walking ? walker.heading : rider.heading, eye = walking ? { x: walker.x, z: walker.z } : { x: rider.x - Math.sin(h) * 4.6, z: rider.z - Math.cos(h) * 4.6 };
        life.update(DT, walking ? { x: walker.x, z: walker.z, speed: 1.4, heading: h, walking: true, bike: rider } as never : { ...look, x: rider.x, z: rider.z, speed: rider.speed, heading: h } as never);
        for (const m of movers) {
          const w = was.get(m), seen = (x: number, z: number) => { const d = Math.hypot(x - eye.x, z - eye.z), a = Math.atan2(x - eye.x, z - eye.z) - h; return d < 100 && Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.7 && walls.sight(eye.x, eye.z, x, z, 0.05) > 0.985 && !Array.from({ length: 19 }, (_, q) => (q + 1) / 20).some((f) => { const a = terrain.ground(eye.x, eye.z) + 2.2, b = terrain.ground(x, z) + 1.5; return terrain.ground(eye.x + (x - eye.x) * f, eye.z + (z - eye.z) * f) > a + (b - a) * f; }); };
          if (k > 5 && w && w.trip !== m.trip) { if (w.trip && seen(w.x, w.z)) odd.push(`${m.kind} vanishes ${w.x.toFixed()}, ${w.z.toFixed()}`); if (m.trip && seen(m.x, m.z)) odd.push(`${m.kind} appears ${m.x.toFixed()}, ${m.z.toFixed()}`); }
          was.set(m, { trip: m.trip, x: m.x, z: m.z });
          if (m.trip && Math.abs(m.y - rider.y) < 2 && Math.hypot(m.x - rider.x, m.z - rider.z) < 4 && apart(at(m.x, m.z, m.heading), [HALF[m.kind][0], HALF[m.kind][1]], at(rider.x, rider.z, rider.heading), [0.85, 0.22]) < -0.1) { const s_ = `${m.kind} through the ${walking ? 'parked bike' : 'rider'} ${m.x.toFixed()}, ${m.z.toFixed()}`; if (!odd.includes(s_)) odd.push(s_); }
        }
      }
    }
    chance.mockRestore(); expect(odd).toEqual([]);
  });
});

describe.each(BUILT.map((a) => [a.id, a] as const))('cars that leave the map: %s', (id, area) => {
  it('go round houses, trees and shelters', () => {
    const { world, ...rest } = mapOf(id), terrain = new Terrain({ world, ...rest }); settle(world, terrain); const walls = new Obstacles(world, [], terrain.bores, terrain.perch), life = new Life(world, terrain, walls, area.hand), out = { x: 0, z: 0 };
    type Leg = { e: number; dir: 1 | -1 }; type Car = { x: number; z: number; y: number; course: number; v: number; trip: object | null; beyond: { x: number; z: number }[] | null };
    const inner = life as unknown as { movers: Car[]; ways: { car: { list: number[]; edges: { o?: number }[]; may(l: Leg): boolean; onwards(l: Leg): unknown[]; pose(l: Leg, s: number): { x: number; z: number; dx: number; dz: number }; lane(l: Leg, s: number): number } }; check(): void; onward(m: Car): Car['beyond']; leave(m: Car, dt: number, v: object): boolean; seen(): boolean };
    const w = inner.ways.car, hit: string[] = [], wait: string[] = []; inner.seen = () => true; const before = w.list.length; inner.check(); let ends = 0, left = 0; const m = { ...inner.movers[0], trip: {}, v: 8 };
    for (const e of w.list) for (const dir of [1, -1] as const) {
      const l = { e, dir }; if (!w.may(l) || (w.edges[e].o && dir < 0) || w.onwards(l).length) continue; const p = w.pose(l, 1e9), o = w.lane(l, 1e9); ends++;
      m.x = p.x - p.dz * o; m.z = p.z + p.dx * o; m.course = Math.atan2(p.dx, p.dz); m.y = terrain.ride(m.x, m.z, terrain.ground(m.x, m.z)); m.v = 8; m.beyond = inner.onward(m); if (!m.beyond) { wait.push(`${m.x.toFixed(0)}, ${m.z.toFixed(0)}`); continue; } left++; const from = `${m.x.toFixed(0)}, ${m.z.toFixed(0)}`;
      for (let k = 0; k < 400 && Math.max(Math.abs(m.x), Math.abs(m.z)) < world.half; k++) { if (!inner.leave(m, 0.05, {})) break; if (walls.indoors(m.x, m.z) || walls.push(m.x, m.z, 0.8, out, m.y)) { hit.push(`${from} at ${m.x.toFixed(0)}, ${m.z.toFixed(0)}`); break; } if (k === 399) hit.push(`${from} never gets out`); }
    }
    expect(hit).toEqual([]); expect(left, `${left} of ${ends}, waiting: ${wait.join(' | ')}`).toBe(ends); expect(ends).toBeGreaterThan(0); expect(w.list.length, `${w.list.length} of ${before}`).toBeGreaterThan(before * 0.93);
    // In the middle of the map nobody sets off across country.
    m.x = m.z = 0; expect(inner.onward(m)).toBeNull();
  });
});
