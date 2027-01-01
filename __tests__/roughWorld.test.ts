// The rough world must have every house where the real one stands: seen from afar, it is all there is.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { classAt, heightAt, HOUSE, placeAt, readSketch, short, tileName, TREE } from '../src/world/sketch';
import { storeysOf } from '../src/world/sketchDraw';
import { squareOf } from '../src/world/nearWays';
import { BUILT } from './maps';
import { toWorld } from '../src/world/plane';
import type { World } from '../src/world/data';
import { bytesOf } from '../tools/folder';
import { whole } from '../tools/riding';
import { plain, ring } from '../tools/outline';

const folder = new URL('../public/world', import.meta.url).pathname, whole_ = readSketch(bytesOf(`${folder}/sketch.bin.gz`)), squares = whole_.tiles!.map(([i, j]) => readSketch(bytesOf(`${folder}/sketch/${tileName(i, j)}.bin.gz`)));
const { terrain, blocks } = whole(folder);

it('has its houses where houses stand, and none stretched across the map', () => {
  const at = new Set<string>(); for (const { id, path } of BUILT) { const sheet = JSON.parse(gunzipSync(readFileSync(new URL(`../public/map/${path}world.json.gz`, import.meta.url))).toString()) as World; for (const { p } of sheet.buildings) for (const [a, b] of p) { const [x, z] = toWorld(id, a, b); at.add(`${Math.round(x / 4)},${Math.round(z / 4)}`); } }
  const known = (x: number, z: number) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (at.has(`${Math.round(x / 4) + i},${Math.round(z / 4) + j}`)) return true; return false; };
  let lost = 0, corners = 0, longest = 0, south = -Infinity;
  for (const s of [whole_, ...squares]) for (let k = 0; k < s.houses.length; k += HOUSE) {
    const p = Array.from({ length: s.houses[k + 5] }, (_, i) => { const c = 2 * (s.houses[k + 4] + i); return placeAt(s, s.corners[c], s.corners[c + 1]); }); if (blocks.rough(p[0][0], p[0][1])) continue;
    p.forEach(([x, z], i) => { const [u, v] = p[(i + 1) % p.length]; longest = Math.max(longest, Math.hypot(u - x, v - z)); corners++; south = Math.max(south, z); if (!known(x, z)) lost++; });
  }
  expect(longest).toBeLessThan(400); expect(lost / corners).toBeLessThan(0.01); expect(south).toBeGreaterThan(1200);
});

it('has its trees on land', () => {
  // Block by block: in the order of the drawing the same ones are read from disk again and again.
  let wet = 0, all = 0; for (const s of squares.slice(0, 40)) {
    const at = Array.from({ length: Math.ceil(s.trees.length / (3 * TREE)) }, (_, k) => placeAt(s, s.trees[k * 3 * TREE], s.trees[k * 3 * TREE + 1])), block = ([x, z]: readonly number[]) => squareOf(Math.floor(x / 200), Math.floor(z / 200));
    for (const [x, z] of at.sort((a, b) => block(a) - block(b))) { all++; if (terrain.surface(x, z) === 255) wet++; }
  }
  expect(all).toBeGreaterThan(10_000); expect(wet / all).toBeLessThan(0.005);
});

it('refuses numbers that would come back somewhere else', () => { expect(() => short([65536])).toThrow(); expect(() => short([-1])).toThrow(); expect([...short([0, 65535])]).toEqual([0, 65535]); });

it('tells the same from afar and from close by', () => {
  let n = 0, off = 0; const s = { ...whole_, near: new Map() }, fine = { ...whole_, near: new Map(whole_.tiles!.map(([i, j], k) => [squareOf(i, j), squares[k]])) };
  for (const [i, j] of whole_.tiles!.slice(0, 40)) for (let a = 90; a < 1200; a += 97) for (let b = 90; b < 1200; b += 97) { const x = i * 1200 + a, z = j * 1200 + b; if (classAt(fine, x, z) > 20 || classAt(s, x, z) > 20) continue; n++; if (Math.abs(heightAt(s, x, z) - heightAt(fine, x, z)) > 6) off++; }
  expect(n).toBeGreaterThan(1000); expect(off / n).toBeLessThan(0.02);
});

it('leaves out small corners of a house, but never a wing', () => {
  // The first corner and the one halfway round lie on one line, and wings reach beyond both.
  const p: [number, number][] = [[10, 10], [10, 0], [0, 0], [0, 10.1], [0, 30], [20, 30], [20, 20], [20, 10]], size = (q: readonly (readonly number[])[]) => Math.abs(q.reduce((s, [a, b], i) => { const [u, v] = q[(i + 1) % q.length]; return s + a * v - u * b; }, 0)) / 2;
  for (let k = 0; k < p.length; k++) expect(size(ring([...p.slice(k), ...p.slice(0, k)], 0.8)) / size(p)).toBeCloseTo(1, 1); expect(plain([[0, 0], [5, 0.5], [10, 0]], 0.8)).toHaveLength(2); expect(plain([[0, 0], [15, 0.5], [10, 0]], 0.8)).toHaveLength(3);
});

it('reads use and storeys from the height of a house, as the map makes it', () => {
  // Height, area, workplace, storeys: the heights most common in the map.
  for (const [h, area, work, n] of [[8.2, 535, true, 2], [11.9, 900, true, 3], [15.6, 2000, true, 4], [10, 440, false, 3], [16, 440, false, 5], [3.4, 140, false, 1], [6.3, 140, false, 2], [30.2, 4000, true, 8]] as const) {
    const s = storeysOf(h, area)!; expect(s.work, `${h} m`).toBe(work); expect(Math.round((h - s.from) / s.storey), `${h} m`).toBe(n); expect(s.from + n * s.storey, `${h} m: the top storey ends at the eaves`).toBeCloseTo(h, 5);
  }
  expect(storeysOf(2.3, 20)).toBeNull(); expect(storeysOf(3.4, 30)).toBeNull(); expect(storeysOf(150, 79), 'a chimney').toBeNull(); expect(storeysOf(70, 448), 'a tower of flats').not.toBeNull();
});
