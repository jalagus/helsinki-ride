// The rough world must have every house where the real one stands: seen from afar, it is all there is.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { HOUSE, readSketch, short, STEPS, TREE } from '../src/world/sketch';
import { AREAS } from '../src/areas';
import { toWorld } from '../src/world/plane';
import type { World } from '../src/world/data';
import { whole } from '../tools/riding';

const b = gunzipSync(readFileSync(new URL('../public/map/sketch.bin.gz', import.meta.url))), s = readSketch(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
const { terrain } = whole(new URL('../public/world', import.meta.url).pathname);

it('has its houses where houses stand, and none stretched across the map', () => {
  const at = new Set<string>(); for (const { id, path } of AREAS) { const sheet = JSON.parse(gunzipSync(readFileSync(new URL(`../public/map/${path}world.json.gz`, import.meta.url))).toString()) as World; for (const { p } of sheet.buildings) for (const [a, b] of p) { const [x, z] = toWorld(id, a, b); at.add(`${Math.round(x / 4)},${Math.round(z / 4)}`); } }
  const known = (x: number, z: number) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (at.has(`${Math.round(x / 4) + i},${Math.round(z / 4) + j}`)) return true; return false; };
  let lost = 0, corners = 0, longest = 0, south = -Infinity;
  for (let k = 0; k < s.houses.length; k += HOUSE) {
    const p = Array.from({ length: s.houses[k + 5] }, (_, i) => { const c = 2 * (s.houses[k + 4] + i); return [s.x + s.corners[c] / STEPS, s.z + s.corners[c + 1] / STEPS]; });
    p.forEach(([x, z], i) => { const [u, v] = p[(i + 1) % p.length]; longest = Math.max(longest, Math.hypot(u - x, v - z)); corners++; south = Math.max(south, z); if (!known(x, z)) lost++; });
  }
  expect(longest).toBeLessThan(400); expect(lost / corners).toBeLessThan(0.01); expect(south).toBeGreaterThan(1200);
});

it('has its trees on land', () => {
  let wet = 0; for (let k = 0; k < s.trees.length; k += TREE) if (terrain.surface(s.x + s.trees[k] / STEPS, s.z + s.trees[k + 1] / STEPS) === 255) wet++;
  expect(wet / (s.trees.length / TREE)).toBeLessThan(0.005);
});

it('refuses numbers that would come back somewhere else', () => { expect(() => short([65536])).toThrow(); expect(() => short([-1])).toThrow(); expect([...short([0, 65535])]).toEqual([0, 65535]); });
