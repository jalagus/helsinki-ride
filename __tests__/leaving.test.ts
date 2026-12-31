// Cars that come to the edge of the world drive on over the land beyond it, clear of all that stands there.
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it, vi } from 'vitest';
vi.mock('../src/game/bikeModel', () => ({ BikeModel: class { group = new THREE.Group(); straps = {}; setJersey() {} update() {} } }));
vi.mock('../src/game/townBike', () => ({ TownBike: class { group = new THREE.Group(); update() {} distance() {} } }));
vi.mock('../src/game/pedestrian', () => ({ Pedestrian: class { group = new THREE.Group(); update() {} distance() {} } }));
vi.mock('../src/world/cars', async (real) => ({ ...(await real<object>()), CarSet: class { group = new THREE.Group(); begin() {} end() {} put() {} static kind() { return 'hatch'; } static lamps() { return []; } } }));
import { Life } from '../src/game/life';
import type { Facts } from '../src/world/facts';
import { whole } from '../tools/riding';
import { carStock } from '../src/world/carStock';

carStock(); // three seconds of work, once: before the tests, or the first of them pays for it

const folder = process.env.WORLD ?? new URL('../public/world', import.meta.url).pathname;
it('go round houses, trees and shelters', () => {
  const { terrain, obstacles: walls, world } = whole(folder), facts = JSON.parse(gunzipSync(readFileSync(`${folder}/facts.json.gz`)).toString()) as Facts, life = new Life(world, terrain, walls, { homes: facts.homes }, undefined, facts), out = { x: 0, z: 0 };
  type Leg = { e: number; dir: 1 | -1 }; type Car = { x: number; z: number; y: number; course: number; v: number; trip: object | null; beyond: { x: number; z: number }[] | null };
  const inner = life as unknown as { far: { ground: { within(x: number, z: number): boolean } }; movers: Car[]; ways: { car: { list: number[]; edges: { o?: number }[]; may(l: Leg): boolean; onwards(l: Leg): unknown[]; pose(l: Leg, s: number): { x: number; z: number; dx: number; dz: number }; lane(l: Leg, s: number): number } }; onward(m: Car): Car['beyond']; leave(m: Car, dt: number, v: object): boolean; seen(): boolean };
  const w = inner.ways.car, hit: string[] = [], wait: string[] = []; inner.seen = () => true; let ends = 0, left = 0; const m = { ...inner.movers[0], trip: {}, v: 8 };
  for (const e of w.list) for (const dir of [1, -1] as const) {
    const l = { e, dir }; if (!w.may(l) || (w.edges[e].o && dir < 0) || w.onwards(l).length) continue; const p = w.pose(l, 1e9), o = w.lane(l, 1e9); ends++;
    m.x = p.x - p.dz * o; m.z = p.z + p.dx * o; m.course = Math.atan2(p.dx, p.dz); m.y = terrain.ride(m.x, m.z, terrain.ground(m.x, m.z)); m.v = 8; const from = `${m.x.toFixed(0)}, ${m.z.toFixed(0)}`; m.beyond = inner.onward(m); if (!m.beyond) { wait.push(from); continue; } left++;
    for (let k = 0; k < 400 && inner.far.ground.within(m.x, m.z); k++) { if (!inner.leave(m, 0.05, {})) break; if (walls.indoors(m.x, m.z) || walls.push(m.x, m.z, 0.8, out, m.y)) { hit.push(`${from} at ${m.x.toFixed(0)}, ${m.z.toFixed(0)}`); break; } if (k === 399) hit.push(`${from} never gets out`); }
  }
  expect(hit).toEqual([]); expect(left, `${left} of ${ends}, waiting: ${wait.join(' | ')}`).toBe(ends); expect(ends).toBeGreaterThan(5); expect(w.list.length).toBeGreaterThan(1500);
  // In the middle of the world nobody sets off across country.
  m.x = m.z = 0; expect(inner.onward(m)).toBeNull();
}, 120_000); // reads the blocks at every end of a road
