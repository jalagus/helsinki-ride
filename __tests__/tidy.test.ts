// What stands where two registers meet: trunks, rails, steps and terraces, on every map.
import { describe, expect, it } from 'vitest';
import { AREAS } from '../src/areas';
import { Walker } from '../src/game/walker';
import { barrierLines } from '../src/world/barriers';
import type { Stairs } from '../src/world/data';
import { Obstacles } from '../src/world/obstacles';
import { STAIR } from '../src/world/otaniemi/taffa';
import { Terrain } from '../src/world/terrain';
import { paved, pitsOf } from '../src/world/treePits';
import { BUILT, isTidy, mapOf } from './maps';

type P2 = [number, number];
const far = (x: number, z: number, [ax, az]: readonly number[], [bx, bz]: readonly number[]) => { const dx = bx - ax, dz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * k - x, az + dz * k - z); };
const at = (x: number, z: number) => `${x.toFixed(1)}, ${z.toFixed(1)}`;

/** Flights nobody can walk, still to be mended: at the first two the survey has a pit beside the steps, the third turns a corner on top of a wall, the fourth lies on the wrong side of one, the last begins in the side of an underpass. */
const KNOWN: [string, number, number][] = [['lauttasaari', 204.1, -442.7], ['lauttasaari', 204, -436.7], ['lauttasaari', 545.3, 612.6], ['kuusisaari', -436.9, 22.6], ['munkkiniemi', 232.9, -879.1]];

describe.each(BUILT.map((a) => a.id))('%s', (id) => {
  const map = mapOf(id), { world } = map, t = new Terrain(map), { hand } = AREAS.find((a) => a.id === id)!, trunks = world.trees.filter((q) => q[2] !== 'bush' && q[2] !== 'log');
  const flights: Pick<Stairs, 'a' | 'b' | 'w'>[] = [...t.laid, ...t.flights.filter((f) => f.a[0] !== f.b[0] || f.a[1] !== f.b[1])];
  const obstacles = new Obstacles({ ...world, block: [...(world.block ?? []), ...(hand.lines ?? []), ...(hand.rails?.(t) ?? [])] }, hand.solid ?? [], t.bores, t.perch, t.rails(), flights);

  it('gives every trunk in paving an opening of its own, clear of the road', () => {
    const pits = pitsOf(world, t), in_ = trunks.filter(([x, z]) => paved(t, x, z)); expect(pits).toHaveLength(in_.length);
    for (const p of pits) p.o.forEach(([x, z], k) => {
      const [bx, bz] = p.o[(k + 1) % 4], u = (x + bx) / 2, v = (z + bz) / 2; expect(Math.hypot(x - p.x, z - p.z)).toBeGreaterThan(0.25);
      if (Math.hypot(u - p.x, v - p.z) > 0.6) expect(t.surface(u, v), at(u, v)).not.toBe(1);
    });
  });
  it.runIf(isTidy(id))('has no tree or bush on steps', () => {
    const bad = world.trees.filter(([x, z, k]) => flights.some(({ a, b, w }) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), s = ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / l; return s > 0 && s < l && far(x, z, a, b) < w / 2 + (k === 'bush' ? 0.1 : 0.2); }));
    expect(bad.map(([x, z]) => at(x, z))).toEqual([]);
  });
  it.runIf(isTidy(id))('has no lamp on mapped steps', () => {
    const bad = world.lamps.filter(([x, z]) => (world.steps ?? []).some((f) => f.p.some((b, i) => { if (!i) return false; const a = f.p[i - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, s = ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / l; return s > 0.2 && s < l - 0.2 && far(x, z, a, b) < f.w / 2; })));
    expect(bad.map(([x, z]) => at(x, z))).toEqual([]);
  });
  it.runIf(isTidy(id))('has no trunk in a fence, a hedge or a wall', () => {
    const grid = new Map<string, number[][]>(), key = (x: number, z: number) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
    for (const b of world.barriers) if (b.k !== 'gate') for (const l of barrierLines(b)) { const n = Math.ceil(Math.hypot(l[2] - l[0], l[3] - l[1]) / 4) || 1; for (let i = 0; i <= n; i++) { const k = key(l[0] + ((l[2] - l[0]) * i) / n, l[1] + ((l[3] - l[1]) * i) / n), q = grid.get(k); if (!q) grid.set(k, [l]); else if (q[q.length - 1] !== l) q.push(l); } }
    const bad = trunks.filter(([x, z]) => [-0.2, 0.2].some((d) => (grid.get(key(x + d, z + d)) ?? []).some((l) => far(x, z, [l[0], l[1]], [l[2], l[3]]) < 0.12)));
    expect(bad.map(([x, z]) => at(x, z))).toEqual([]);
  });
  it.runIf(isTidy(id))('has flights that can be walked from the foot to the top', () => {
    const w = new Walker(t, obstacles, world.piers), bad: string[] = [];
    for (const { a, b, w: wide } of flights) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
      const ok = [0, -0.25, 0.25].some((o) => {
        const on = (s: number): P2 => [a[0] + ux * s - uz * o * wide, a[1] + uz * s + ux * o * wide], [x, z] = on(-0.5), to = on(l - 0.35); // the top may be the threshold of a door
        w.place(x, z, t.stand(x, z, a[2]), Math.atan2(ux, uz));
        for (let k = 0; k < (l + 3) * 60 && Math.hypot(to[0] - w.x, to[1] - w.z) > 0.15; k++) { w.heading = Math.atan2(to[0] - w.x, to[1] - w.z); w.update(1 / 60, { ahead: 1, side: 0, run: false, turn: 0, tilt: 0 }); }
        return Math.hypot(to[0] - w.x, to[1] - w.z) < 0.3;
      });
      if (!ok && !KNOWN.some(([k, x, z]) => k === id && Math.hypot(x - a[0], z - a[1]) < 1)) bad.push(`${at(a[0], a[1])} to ${at(b[0], b[1])}`);
    }
    expect(bad).toEqual([]);
  });
  it.runIf((world.floors ?? []).some((f) => f.f || f.up))('has terraces that nobody walks off', () => {
    const w = new Walker(t, obstacles, world.piers);
    for (const f of world.floors!) if (f.f) for (const { b, a } of f.f) for (let k = 0; k < 16; k++) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = b[0] + ((b[0] - a[0]) / l) * 0.8, z = b[1] + ((b[1] - a[1]) / l) * 0.8, h = (k * Math.PI) / 8; w.place(x, z, f.y, h);
      for (let i = 0; i < 400; i++) { w.heading = h; w.update(1 / 60, { ahead: 1, side: 0, run: false, turn: 0, tilt: 0 }); const y = t.stand(w.x, w.z, w.y); if (y < f.y - 0.4) { expect(far(w.x, w.z, a, b), `${at(w.x, w.z)} heading ${h.toFixed(1)}`).toBeLessThan(1.6); break; } }
    }
  });
});

describe.runIf(isTidy('otaniemi'))('the stair of Täffä', () => {
  it('is where the map has it, and leads to the terrace', () => {
    const map = mapOf('otaniemi'), t = new Terrain(map), [foot, top, w, n] = STAIR, f = t.flights.find((q) => q.a[0] === foot[0] && q.a[1] === foot[1])!;
    expect(f).toMatchObject({ w, n }); expect([f.b[0], f.b[1]]).toEqual(top); expect(t.ground(...foot)).toBeCloseTo(f.a[2], 0);
    expect(t.ground(334, -506)).toBeCloseTo(f.b[2], 2); expect(t.laid.some((q) => far(q.a[0], q.a[1], f.a, f.b) < 1)).toBe(false);
  });
});

it.runIf(isTidy('otaniemi'))('lets people walk from the square down the steps to the terrace of the undergraduate centre, along it and down to the yard', () => {
  const map = mapOf('otaniemi'), { world } = map, t = new Terrain(map), w = new Walker(t, new Obstacles(world, [], t.bores, t.perch, t.rails(), [...t.laid, ...t.flights]), world.piers);
  w.place(-3.5, -426, t.ground(-3.5, -426), 0);
  for (const [x, z] of [[-6, -426.8], [-11.3, -428.4], [-15, -431], [-15.6, -434.5], [-14.1, -441.3]]) { for (let k = 0; k < 900 && Math.hypot(x - w.x, z - w.z) > 0.2; k++) { w.heading = Math.atan2(x - w.x, z - w.z); w.update(1 / 60, { ahead: 1, side: 0, run: false, turn: 0, tilt: 0 }); } expect(Math.hypot(x - w.x, z - w.z), at(x, z)).toBeLessThan(0.3); }
  expect(w.y).toBeLessThan(6);
});
