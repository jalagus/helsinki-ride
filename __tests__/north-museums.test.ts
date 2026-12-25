import { describe, expect, it } from 'vitest';
import { Mesher } from '../src/world/buildings';
import { landmark } from '../src/world/landmarks';
import { court, D, DIDRICHSEN, didrichsenLines, didrichsenThings, POOL } from '../src/world/north/didrichsen';
import { GALLERY, gyllenbergGround, gyllenbergLines, gyllenbergThings, VILLA } from '../src/world/north/gyllenberg';
import { sculptures } from '../src/world/north/sculptures';
import { Obstacles, plant } from '../src/world/obstacles';
import { inRing, Terrain } from '../src/world/terrain';
import { isBuilt, mapOf } from './maps';

describe.runIf(isBuilt('kuusisaari'))('the museums on Kuusisaari', () => {
  const data = mapOf('kuusisaari'), { world } = data, terrain = new Terrain(data), houses = world.buildings, named = (n: string) => houses.filter((b) => b.n === n);
  const things = [...didrichsenThings(), ...gyllenbergThings(), ...sculptures()];

  it('have the outlines the models are made for', () => {
    for (const [name, ring] of [['Didrichsenin taidemuseo', DIDRICHSEN], ['Villa Gyllenberg', VILLA], ['Gyllenbergin galleria', GALLERY]] as const) {
      const found = named(name); expect(found, name).toHaveLength(1); expect(found[0].p).toHaveLength(ring.length);
      for (const [x, z] of ring) expect(Math.min(...found[0].p.map((p) => Math.hypot(p[0] - x, p[1] - z))), `${name}: corner ${x} ${z}`).toBeLessThan(0.06);
    }
    // The garage is part of the villa, not a shed of its own.
    expect(houses.filter((b) => inRing(...D.p(-5, -4), b.p))).toHaveLength(1);
  });

  it('draw without broken triangles', () => {
    const m = new Mesher(); m.fine = new Mesher(); for (const n of ['Didrichsenin taidemuseo', 'Villa Gyllenberg', 'Gyllenbergin galleria']) expect(landmark(m, named(n)[0], terrain)).toBe(true); court(m, terrain); gyllenbergGround(m, terrain);
    for (const { pos, nor } of [m, m.fine]) { let bad = 0; for (let i = 0; i < pos.length; i += 3) if (!(Math.abs(Math.hypot(nor[i], nor[i + 1], nor[i + 2]) - 1) < 0.01) || !Number.isFinite(pos[i] + pos[i + 1] + pos[i + 2])) bad++; expect(bad).toBe(0); }
  });

  it('keep furniture, sculptures and trees out of the walls and the pool', () => {
    const near = houses.filter((b) => b.p.some(([x, z]) => Math.hypot(x - 35, z + 470) < 90 || Math.hypot(x + 203, z + 349) < 70)), pool = D.ring(POOL.u0, POOL.u1, POOL.v0, POOL.v1);
    for (const [x, z] of [...things.flatMap((t) => t.spots), ...world.trees.map((t) => [t[0], t[1]])]) { for (const b of near) expect(inRing(x, z, b.p), `${x} ${z} in ${b.n}`).toBe(false); expect(inRing(x, z, pool), `${x} ${z} in the pool`).toBe(false); }
  });

  it('can be walked up to, and stop people at the pool', () => {
    plant(world, things.flatMap((t) => t.solid), things.flatMap((t) => t.lines));
    const o = new Obstacles({ ...world, block: [...(world.block ?? []), ...didrichsenLines(), ...gyllenbergLines()] }), shove = { x: 0, z: 0 }, STEP = 0.25;
    const walk = (from: [number, number], r: number) => {
      const seen = new Set<string>(), queue: [number, number][] = [[0, 0]], at = (i: number, j: number): [number, number] => [from[0] + i * STEP, from[1] + j * STEP], free = (x: number, z: number) => !o.push(x, z, 0.28, shove, terrain.ground(x, z), false);
      expect(free(...from), `start ${from}`).toBe(true);
      while (queue.length) { const [i, j] = queue.pop()!, k = `${i},${j}`, [x, z] = at(i, j); if (seen.has(k) || Math.hypot(i, j) * STEP > r || !free(x, z)) continue; seen.add(k); queue.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); }
      return (x: number, z: number, d = 0.45) => [...seen].some((k) => { const [a, b] = at(...(k.split(',').map(Number) as [number, number])); return Math.hypot(a - x, b - z) < d; });
    };
    const did = walk([17.3, -462.9], 45);
    expect(did(...D.p(11.2, 1)), 'the door of Didrichsen').toBe(true); expect(did(...D.p(13.4, 21.8)), 'the glass door to the road').toBe(true); expect(did(...D.p(10, -12)), 'the front to the sea').toBe(true);
    expect(did(...D.p((POOL.u0 + POOL.u1) / 2, (POOL.v0 + POOL.v1) / 2)), 'in the pool').toBe(false);
    const gyl = walk([-207.3, -324.1], 75);
    expect(gyl(-206.9, -324.5), 'the porch').toBe(true); expect(gyl(-191, -336), 'the new entrance').toBe(true); expect(gyl(-209.2, -361), 'the terrace by the sea').toBe(true);
  });

  it('stand on ground that no longer looks like a car park', () => { for (const [u, v] of [[2, 26], [16, 26], [4, 4]]) expect(terrain.surface(...D.p(u, v)), `${u} ${v}`).toBe(6); });
});
