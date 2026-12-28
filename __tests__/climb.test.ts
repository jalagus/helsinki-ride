import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import { Walker } from '../src/game/walker';
import { COUNT, FIRST } from '../src/world/church';
import { parseMap } from '../src/world/data';
import { besideSteps, Obstacles } from '../src/world/obstacles';
import { HIGH, LOWER, Perch, TOP, UPPER } from '../src/world/perch';
import { Terrain } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(`public/map/${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz')), terrain = new Terrain(map);
const walker = () => new Walker(terrain, new Obstacles(map.world, [], terrain.bores, terrain.perch), map.world.piers);
/** Walk towards each point in turn; how near the last one it gets. */
function walk(w: Walker, points: [number, number][], seconds = 14) {
  for (const [x, z] of points) for (let t = 0; t < seconds && Math.hypot(x - w.x, z - w.z) > 0.12; t += 1 / 60) { w.heading = Math.atan2(x - w.x, z - w.z); w.update(1 / 60, { ahead: 0.7, side: 0, run: false, turn: 0, tilt: 0 }); }
  const [x, z] = points[points.length - 1]; return Math.hypot(x - w.x, z - w.z);
}

describe('the bird tower', () => {
  const p = terrain.perch!, up: [number, number][] = [[-1.2, LOWER.mid], [0.4, LOWER.mid], [UPPER.mid, LOWER.mid], [UPPER.mid, (TOP.v0 + TOP.v1) / 2], [3.5, (TOP.v0 + TOP.v1) / 2], [2, -3.5]].map(([u, v]) => Perch.at(u, v));
  const outside = Perch.at(-2.2, -3), start = () => { const w = walker(); w.place(...outside, terrain.ground(...outside), 0); return w; };
  it('can be climbed to the platform and left again', () => {
    const w = start();
    expect(walk(w, up)).toBeLessThan(0.2);
    expect(w.y).toBeCloseTo(p.y + HIGH, 1);
    expect(walk(w, [...up].reverse())).toBeLessThan(0.2);
    expect(walk(w, [outside])).toBeLessThan(0.2);
    expect(w.y).toBeCloseTo(terrain.ground(...outside), 1);
  });
  it('has rails that nobody falls through', () => {
    const w = start(); walk(w, up);
    for (const [u, v] of [[-3, -4], [2.7, -9], [9, -3.2], [2.7, 3], [2.5, -2.5]]) { walk(w, [Perch.at(u, v)], 4); expect(w.y).toBeCloseTo(p.y + HIGH, 1); }
  });
  it('does not lift those who walk underneath', () => {
    const w = start(); walk(w, [Perch.at(2.5, 1), Perch.at(2.5, -4)], 5);
    expect(w.y).toBeLessThan(p.y + 1);
  });
});

describe('the stairs of the church', () => {
  it('lie on the ground, in flights that can be walked', () => {
    const all = terrain.flights.slice(FIRST, FIRST + COUNT);
    expect(all.reduce((s, f) => s + f.n, 0)).toBeGreaterThan(80);
    for (const { a, b, w } of all) for (const k of [0.12, 0.5, 0.88]) for (const o of [-0.4, 0, 0.4]) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = a[0] + (b[0] - a[0]) * k - ((b[1] - a[1]) / l) * w * o, z = a[1] + (b[1] - a[1]) * k + ((b[0] - a[0]) / l) * w * o;
      expect(terrain.side(x, z, 0)).toBeLessThan(a[2] + (b[2] - a[2]) * k + 0.05);
    }
  });
});

describe('fences', () => {
  it('stop people on foot', () => {
    const w = walker(); let tried = 0, through = 0;
    for (const f of map.world.barriers) {
      const [a, b] = f.p, l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 4 || f.k !== 'fence') continue;
      // The railings of a bridge are mapped as fences too; on its deck the deck's own edge counts.

      const nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l, x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; w.place(x + nx * 1.2, z + nz * 1.2, terrain.ground(x, z), 0); if (!w.fits(w.x, w.z)) continue;
      tried++; walk(w, [[x - nx * 1.5, z - nz * 1.5]], 1.5); if ((w.x - x) * nx + (w.z - z) * nz < 0 && !terrain.onDeck(w.x, w.z, w.y)) through++;
    }
    expect(tried).toBeGreaterThan(40); expect(through).toBe(0);
  });
});

it('opens the top of a drop where steps cross it, and keeps it beside them', () => {
  const flight = [{ a: [0, 0, 0] as [number, number, number], b: [4, 0, 1] as [number, number, number], w: 2 }], left = (a: [number, number], b: [number, number]) => besideSteps(a, b, flight).map((q) => q.flat().map((v) => +v.toFixed(2)));
  expect(left([2, -5], [2, 5])).toEqual([[2, -5, 2, -1.1], [2, 1.1, 2, 5]]); expect(left([-3, 1], [7, 1])).toEqual([[-3, 1, 7, 1]]); expect(left([8, -5], [8, 5])).toEqual([[8, -5, 8, 5]]);
  expect(left([-3, 0.4], [7, 0.4])).toEqual([[-3, 0.4, -0.6, 0.4], [4.6, 0.4, 7, 0.4]]);
});
