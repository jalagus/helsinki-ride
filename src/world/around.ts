// The square round the player as one small map, put together from the blocks that are there and, where one is missing, from the rough world. All that works on the ground as a whole reads it: light from the sky and from lamps, reflected light, grass.
import { BLOCK, type Blocks, heightIn } from './blocks';
import type { MapData, World } from './data';
import type { Parts } from './parts';
import { BEYOND, classAt, heightAt, type Sketch } from './sketch';
import { WATER } from './surfaces';
import type { Cut, Terrain } from './terrain';

/** Half its width, and the metres between coarse heights. The player may be `STRAY` metres from its middle before it is made anew. */
export const HALF = 1024, GRID = 4, STRAY = 200;
/** Its middle lies on such a net, so that heights and pictures of it fall on the same points again. */
const NET = 40;
/** The numbers count from the middle; trees are where they are in the world. */
export interface Around { mid: [number, number]; data: MapData; /** Walls that part two levels, by square metre as in `Terrain.cuts`, and what else grass asks of the ground. */ ground: Terrain }

export const middleFor = (x: number, z: number): [number, number] => [Math.round(x / NET) * NET, Math.round(z / NET) * NET];

export function* around(blocks: Blocks, sketch: Sketch, mid: [number, number], half = HALF): Parts<Around> {
  const wide = 2 * half, N = wide / GRID + 1, M = wide + 1, x0 = mid[0] - half, z0 = mid[1] - half, surface = new Uint8Array(wide * wide), heights = new Float32Array(N * N), fine = new Int16Array(M * M), trees: World['trees'] = [], cuts = new Map<number, Cut>(), upper: [number, number][][] = [];
  // First the rough world everywhere.
  const step = sketch.fine; for (let j = 0; j < wide; j++) {
    if (!(j & 63)) yield; const row = j * wide; let c = 0, until = -Infinity;
    for (let i = 0; i < wide; i++) { const x = x0 + i + 0.5; if (x >= until) { c = classAt(sketch, x, z0 + j + 0.5); if (c === BEYOND) c = WATER; until = sketch.x + (Math.floor((x - sketch.x) / step) + 1) * step; } surface[row + i] = c; }
  }
  for (let j = 0; j < N; j++) { if (!(j & 63)) yield; for (let i = 0; i < N; i++) heights[j * N + i] = heightAt(sketch, x0 + i * GRID, z0 + j * GRID); }
  const here = [...blocks.all()].filter((p) => blocks.isHere(p) && Math.abs(p.mx - mid[0]) < half + BLOCK / 2 && Math.abs(p.mz - mid[1]) < half + BLOCK / 2).map((p) => ({ p, d: p.sheet.blocks.get(p.key)!, x: p.mx - BLOCK / 2, z: p.mz - BLOCK / 2, mixed: blocks.needs(p).some((q) => q.sheet !== p.sheet) }));
  // Then the surfaces and coarse heights of each block, up to the seam where there is one.
  for (const { p, d, x: bx, z: bz, mixed } of here) {
    yield; const i0 = Math.max(0, bx - x0), i1 = Math.min(wide, bx - x0 + BLOCK), j0 = Math.max(0, bz - z0), j1 = Math.min(wide, bz - z0 + BLOCK), own = (x: number, z: number) => !mixed || blocks.sheetAt(x, z) === p.sheet;
    for (let j = j0; j < j1; j++) { const from = (j + z0 - bz) * BLOCK + x0 - bx; if (!mixed) surface.set(d.surface.subarray(from + i0, from + i1), j * wide + i0); else for (let i = i0; i < i1; i++) if (own(x0 + i + 0.5, z0 + j + 0.5)) surface[j * wide + i] = d.surface[from + i]; }
    for (let j = Math.ceil(j0 / GRID); j * GRID <= j1; j++) for (let i = Math.ceil(i0 / GRID); i * GRID <= i1; i++) { const x = x0 + i * GRID, z = z0 + j * GRID; if (x <= bx + BLOCK && z <= bz + BLOCK && own(x + 0.001, z + 0.001)) heights[j * N + i] = heightIn(d, x - bx, z - bz); }
    const [ox, oz] = p.sheet.head.at; for (const t of d.things.trees ?? []) trees.push([t[0] + ox, t[1] + oz, ...t.slice(2)] as unknown as World['trees'][number]);
  }
  // Last what the coarse net misses, now that all its points are known.
  const flat = (x: number, z: number) => { const u = Math.min(N - 1.000001, (x - x0) / GRID), v = Math.min(N - 1.000001, (z - z0) / GRID), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * N + i, h = heights; return a > b ? h[k] + a * (h[k + 1] - h[k]) + b * (h[k + N + 1] - h[k + 1]) : h[k] + b * (h[k + N] - h[k]) + a * (h[k + N + 1] - h[k + N]); };
  for (const { p, d, x: bx, z: bz, mixed } of here) {
    yield; const [ox, oz] = p.sheet.head.at, even = !mixed && !((bx - x0) % GRID) && !((bz - z0) % GRID), n = BLOCK / GRID;
    for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
      if (even && !d.rough[v * n + u]) continue;
      for (let b = 0; b <= GRID; b++) for (let a = 0; a <= GRID; a++) { const x = bx + u * GRID + a, z = bz + v * GRID + b, i = x - x0, j = z - z0; if (i < 0 || j < 0 || i >= M || j >= M || (mixed && blocks.sheetAt(x + 0.001, z + 0.001) !== p.sheet)) continue; fine[j * M + i] = Math.round((heightIn(d, x - bx, z - bz) - flat(x, z)) * 100); }
    }
    const t = p.sheet.plots.get(p.key); if (!t) continue; const h = p.sheet.head.half, W = 2 * h + 1;
    for (const [k, w] of t.cuts) {
      const x = (k % W) - h + ox, z = Math.floor(k / W) - h + oz, i = x - x0, j = z - z0; if (x < bx || z < bz || x >= bx + BLOCK || z >= bz + BLOCK || i < 0 || j < 0 || i >= wide || j >= wide || (mixed && blocks.sheetAt(x + 0.5, z + 0.5) !== p.sheet)) continue;
      // Heights beyond the wall are told from the coarse net, which is another one here.
      const far = ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([a, b], q) => Math.round(w.far[q] + (plain(d, x + a - bx, z + b - bz) - flat(x + a, z + b)) * 100)) as Cut['far'];
      cuts.set(j * M + i, { ...w, ax: w.ax + ox - mid[0], az: w.az + oz - mid[1], bx: w.bx + ox - mid[0], bz: w.bz + oz - mid[1], far });
    }
  }
  for (const s of blocks.sheets) for (const o of s.head.upper?.o ?? []) { const m = o.map(([x, z]): [number, number] => [x + s.head.at[0] - mid[0], z + s.head.at[1] - mid[1]]); if (m.every(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) < half - 4)) upper.push(m); }
  yield; const g = blocks.ground, ground = { cuts, bores: [], side: (x: number, z: number, l: 0 | 1 | 2) => g.side(x + mid[0], z + mid[1], l) } as unknown as Terrain;
  return { mid, ground, data: { world: { half, grid: GRID, trees, upper: upper.length ? { o: upper } : undefined } as unknown as World, heights, size: N, fine, surface, mesh: new ArrayBuffer(0) } as unknown as MapData };
}
/** The coarse net of a block at a place in it, without what its fine heights add. */
function plain(d: { heights: Float32Array }, x: number, z: number) {
  const n = BLOCK / GRID, u = Math.min(n - 1e-6, x / GRID), v = Math.min(n - 1e-6, z / GRID), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * (n + 1) + i, h = d.heights;
  return a > b ? h[k] + a * (h[k + 1] - h[k]) + b * (h[k + n + 2] - h[k + 1]) : h[k] + b * (h[k + n + 1] - h[k]) + a * (h[k + n + 2] - h[k + n + 1]);
}
