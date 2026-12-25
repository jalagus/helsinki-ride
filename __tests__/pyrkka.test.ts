import { describe, expect, it } from 'vitest';

import { joints } from '../src/game/person';
import { trunkOf } from '../src/game/anatomy';
import { armOf, posture, trunk } from '../src/game/body';
import { Walker } from '../src/game/walker';
import { Obstacles } from '../src/world/obstacles';
import { flightsOf, stairLines } from '../src/world/pyrkka';
import { railLines } from '../src/world/steps';
import { Terrain } from '../src/world/terrain';
import { BUILT, isBuilt, mapOf } from './maps';

type P2 = [number, number];
const RUBBER = 17, within = (r: P2[], x: number, z: number) => { let on = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; return on; };

describe.runIf(isBuilt('lauttasaari'))('the sports ground at Lahnalahdentie', () => {
  const map = mapOf('lauttasaari'), t = new Terrain(map), solid = new Obstacles({ ...map.world, block: [...(map.world.block ?? []), ...stairLines(t), ...railLines(t.laid)] }, [], t.bores, t.perch);
  const field = map.world.turf!.find((r) => within(r, -694, -658))!;
  it('has a red track all the way round the turf', () => {
    expect(field).toBeDefined();
    const cx = field.reduce((s, p) => s + p[0], 0) / field.length, cz = field.reduce((s, p) => s + p[1], 0) / field.length; let missing = 0;
    field.forEach(([x, z], i) => { if (i % 4) return; const l = Math.hypot(x - cx, z - cz); let on = 0; for (const d of [1, 1.6, 2.2]) if (t.surface(x + ((x - cx) / l) * d, z + ((z - cz) / l) * d) === RUBBER) on++; if (on < 2) missing++; });
    expect(missing).toBe(0);
    expect(map.world.lines!.length).toBeGreaterThan(20);
  });
  it('has 148 steps up the hill that can be walked to the platform and down again', () => {
    const f = flightsOf(t); expect(f.reduce((s, q) => s + q.n, 0)).toBe(148);
    const w = new Walker(t, solid, map.world.piers), go = (points: P2[]) => { for (const [x, z] of points) for (let s = 0; s < 60 && Math.hypot(x - w.x, z - w.z) > 0.25; s += 1 / 60) { w.heading = Math.atan2(x - w.x, z - w.z); w.update(1 / 60, { ahead: 0.7, side: 0, run: false, turn: 0, tilt: 0 }); } return Math.hypot(points.at(-1)![0] - w.x, points.at(-1)![1] - w.z); };
    const way: P2[] = [[-836.6, -675.3], ...f.flatMap(({ a, b }): P2[] => [[a[0], a[1]], [b[0], b[1]]]), [-880.4, -639.0]];
    w.place(...way[0], t.ground(...way[0]), 0);
    expect(go(way.slice(1))).toBeLessThan(0.4); expect(w.y).toBeCloseTo(27.36, 1);
    expect(go([[-884.5, -638]])).toBeLessThan(0.4); // out to the path on the hill
    expect(go([...way].reverse())).toBeLessThan(0.4); expect(w.y).toBeLessThan(6.5);
  });
  it('has no ground showing through the treads', () => {
    for (const { a, b } of flightsOf(t)) for (let k = 0.04; k < 1; k += 0.04) { const x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k; expect(t.side(x, z, 0)).toBeLessThan(a[2] + (b[2] - a[2]) * k + 0.02); }
  });
});

describe.each(BUILT.map((a) => a.id))('outdoor steps in %s', (id) => {
  const map = mapOf(id), t = new Terrain(map);
  it('have steps of a height that people build, above the ground', () => {
    expect(t.laid.length).toBeGreaterThan(5);
    let odd = 0, off = 0;
    for (const { a, b, n } of t.laid) {
      const rise = (b[2] - a[2]) / n, run = Math.hypot(b[0] - a[0], b[1] - a[1]) / n; if (rise > 0.24 || rise < 0.05 || run < 0.12) odd++;
      const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; if (t.side(x, z, 0) - (a[2] + b[2]) / 2 > 0.2) off++;
    }
    expect([odd / t.laid.length, off / t.laid.length].every((v) => v < 0.04), `${odd} odd, ${off} off of ${t.laid.length}`).toBe(true);
  });
});

it('the rider is as broad on the bike as on foot', () => {
  const still = posture({ angle: 0, effort: 0, hard: 0, stand: 0, steer: 0, lean: 0, time: 0, breaths: 0 }), seated = Math.abs(armOf(still, 1).shoulder.x - armOf(still, -1).shoulder.x) / 2, foot = joints(0).shoulder;
  expect(foot[0] - seated).toBeGreaterThan(-0.002); expect(foot[0] - seated).toBeLessThan(0.03);
  // Half the breadth of the trunk at its widest above the waist.
  const broad = (f: (x: number, y: number, z: number) => number, y0: number, y1: number, z0: number, z1: number) => { let most = 0; for (let y = y0; y <= y1; y += 0.01) for (let z = z0; z <= z1; z += 0.01) for (let x = most; x < 0.3; x += 0.002) if (f(x, y, z) < 0) most = x; return most; };
  expect(Math.abs(broad(trunk, 1.15, 1.42, -0.2, 0.2) - broad(trunkOf(foot), 1.15, 1.42, -0.15, 0.15))).toBeLessThan(0.015);
});
