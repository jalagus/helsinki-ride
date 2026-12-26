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
import { mapOf, TRAMMED } from './maps';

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
