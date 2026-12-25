import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { cafeThings } from '../src/world/cafe';
import { parseMap } from '../src/world/data';
import { Obstacles, plant } from '../src/world/obstacles';
import { inRing, Terrain } from '../src/world/terrain';

const load = (f: string) => { const b = gunzipSync(readFileSync(`public/map/${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const data = parseMap(load('world.json.gz'), load('ground.bin.gz')), terrain = new Terrain(data), floor = data.world.floors![0], house = data.world.buildings.find((b) => b.n === 'Kahvila Kasinonranta')!;

it('has a level terrace that someone can step on to', () => {
  expect(terrain.ground(-385, 190)).toBe(floor.y);
  for (let x = -391; x < -372; x += 1) { const step = floor.y - terrain.ground(x, 195.6); expect(step, `at ${x}`).toBeGreaterThan(0); expect(step, `at ${x}`).toBeLessThan(0.5); }
  for (const [x, z, r] of floor.holes) { const step = floor.y - terrain.ground(x, z); expect(step, `round the trunk at ${x} ${z}`).toBeLessThan(0.12); expect(step).toBeGreaterThan(0); expect(data.world.trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < r)).toBe(true); }
});

it('keeps furniture on the terrace or beside it, clear of trunks and of the house', () => {
  const trunks = data.world.trees.filter((t) => t[2] !== 'bush' && Math.hypot(t[0] + 382, t[1] - 185) < 20);
  for (const thing of cafeThings()) for (const [x, z] of thing.spots) {
    expect(inRing(x, z, house.p), `inside the house: ${x} ${z}`).toBe(false);
    for (const t of trunks) expect(Math.hypot(t[0] - x, t[1] - z), `${x} ${z} at the trunk ${t[0]} ${t[1]}`).toBeGreaterThan(0.45);
  }
});

it('lets paths go round it', () => {
  for (const e of data.world.edges) for (const [x, z] of e.p) expect(inRing(x, z, floor.o), `${e.k} at ${x} ${z}`).toBe(false);
});

it('leaves room to walk between the furniture to both doors', () => {
  const things = cafeThings(); plant(data.world, things.flatMap((t) => t.solid), things.flatMap((t) => t.lines));
  const o = new Obstacles(data.world), shove = { x: 0, z: 0 }, STEP = 0.2, seen = new Set<string>(), queue: [number, number][] = [[0, 0]], X = -394, Z = 179;
  const free = (x: number, z: number) => !o.push(x, z, 0.28, shove, terrain.ground(x, z), false); expect(free(X, Z)).toBe(true);
  while (queue.length) {
    const [i, j] = queue.pop()!, k = `${i},${j}`, x = X + i * STEP, z = Z + j * STEP; if (seen.has(k) || x < -396 || x > -370 || z < 168 || z > 198 || !free(x, z)) continue;
    seen.add(k); queue.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
  }
  for (const [x, z] of [[-384.56, 174.83], [-380.43, 182.55]]) expect([...seen].some((k) => { const [i, j] = k.split(',').map(Number); return Math.hypot(X + i * STEP - x, Z + j * STEP - z) < 0.3; }), `door at ${x} ${z}`).toBe(true);
});
