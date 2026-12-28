// The ground in tiles: a rough shape everywhere, a fine one near the viewer, and nothing missing in between.
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { tileMeshes } from '../src/world/ground';
import { FINE, GroundTiles, STAYS } from '../src/world/groundTiles';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf, startOf, tileOf } from './maps';

const plain = new THREE.MeshBasicMaterial(), size = (l: THREE.Mesh[]) => l.reduce((n, m) => n + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0);
/** Heights of the drawn ground at places in a tile, looked up from above. */
const heights = (l: THREE.Mesh[], spots: [number, number][]) => {
  const best = spots.map(() => -Infinity);
  for (const m of l) { const p = m.geometry.attributes.position, idx = m.geometry.index, n = idx?.count ?? p.count, at = (i: number) => idx?.getX(i) ?? i;
    for (let t = 0; t < n; t += 3) { const [a, b, c] = [at(t), at(t + 1), at(t + 2)], ax = p.getX(a), az = p.getZ(a), ux = p.getX(b) - ax, uz = p.getZ(b) - az, vx = p.getX(c) - ax, vz = p.getZ(c) - az, d = ux * vz - uz * vx; if (Math.abs(d) < 1e-9) continue;
      const lx = Math.min(0, ux, vx) + ax, hx = Math.max(0, ux, vx) + ax, lz = Math.min(0, uz, vz) + az, hz = Math.max(0, uz, vz) + az;
      spots.forEach(([x, z], k) => { if (x < lx || x > hx || z < lz || z > hz) return; const u = ((x - ax) * vz - (z - az) * vx) / d, v = (ux * (z - az) - uz * (x - ax)) / d; if (u < -1e-3 || v < -1e-3 || u + v > 1.001) return; best[k] = Math.max(best[k], p.getY(a) + u * (p.getY(b) - p.getY(a)) + v * (p.getY(c) - p.getY(a))); }); } }
  return best;
};

it.each(BUILT)('has a rough tile wherever there is a fine one: $id', ({ id }) => {
  const data = startOf(id), terrain = new Terrain(data), { tiles, tile } = data.world; let far = 0, all = 0, lost = 0, small = 0, big = 0;
  for (let i = 3; i < tiles.length; i += Math.ceil(tiles.length / 6)) {
    const [x0, z0] = tiles[i], spots = Array.from({ length: 200 }, (_, k): [number, number] => [x0 + ((k * 0.618034) % 1) * tile, z0 + ((k * 0.754878) % 1) * tile]), fine = tileMeshes(data, terrain, plain, i, false, tileOf(id, x0, z0)), rough = tileMeshes(data, terrain, plain, i, true), a = heights(fine, spots), b = heights(rough, spots);
    small += size(rough); big += size(fine); spots.forEach((_, k) => { if (a[k] === -Infinity) return; all++; if (b[k] === -Infinity) lost++; else if (Math.abs(a[k] - b[k]) > 1.5) far++; });
  }
  expect(lost).toBeLessThanOrEqual(all * 0.01); expect(far).toBeLessThan(all * 0.03); expect(small).toBeLessThan(big * 0.35);
}, 60000);

it.each(BUILT)('has the same corners on both sides of every border seen from afar: $id', ({ id }) => {
  // One side cut where the other is not would let the sky through.
  const data = startOf(id), { tiles, half, grid } = data.world, terrain = new Terrain(data); let open = 0, all = 0;
  for (let i = 5; i < tiles.length; i += Math.ceil(tiles.length / 4)) {
    const [x0, z0] = tiles[i], [m] = tileMeshes(data, terrain, plain, i, true).slice(-1), p = m.geometry.attributes.position, idx = m.geometry.index!, ends = new Map<string, number>(), at = (k: number) => `${Math.round(p.getX(k) * 100)},${Math.round(p.getZ(k) * 100)}`;
    for (let t = 0; t < idx.count; t += 3) for (let e = 0; e < 3; e++) { const a = at(idx.getX(t + e)), b = at(idx.getX(t + ((e + 1) % 3))), k = a < b ? `${a} ${b}` : `${b} ${a}`; ends.set(k, (ends.get(k) ?? 0) + 1); }
    const rim = (x: number, z: number) => [x - x0, x0 + data.world.tile - x, z - z0, z0 + data.world.tile - z].some((d) => Math.abs(d) < 0.02), land = (x: number, z: number) => [[0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]].every(([u, v]) => terrain.surface(x + u, z + v) !== 255);
    for (const [k, n] of ends) { const [ax, az, bx, bz] = k.split(/[ ,]/).map((v) => Number(v) / 100), x = (ax + bx) / 2, z = (az + bz) / 2; all++; if (n === 1 && !rim(x, z) && land(x, z)) open++; }
    // Every triangle lies in one cell of the terrain grid, or hills would poke through it.
    for (let t = 0; t < idx.count; t += 3) { const c = [0, 1, 2].map((e) => [p.getX(idx.getX(t + e)), p.getZ(idx.getX(t + e))]); for (const u of [0, 1]) { const v = c.map((q) => (q[u] + half) / grid); expect(Math.ceil(Math.max(...v) - 1e-3) - Math.floor(Math.min(...v) + 1e-3)).toBeLessThanOrEqual(1); } }
  }
  expect(all).toBeGreaterThan(5000); expect(open).toBeLessThanOrEqual(all * 0.0005);
}, 60000);

it('fetches the outlines of near tiles only, asks again for what did not come, and never waits for it for good', async () => {
  const data = { ...startOf('kuusisaari'), source: { folder: 'http://x/tiles/', stamp: 'abc' } }, terrain = new Terrain(data), here: [number, number] = [-300, -100], asked: string[] = []; let down = true, clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('fetch', async (url: string) => { asked.push(url); const [, x, z] = /tiles\/(-?\d+)_(-?\d+)\.bin\.gz\?v=abc$/.exec(url)!; if (down) return { ok: false, status: 503 }; const { parts, mesh } = tileOf('kuusisaari', +x, +z), b = new Uint8Array(4 + parts.length * 24 + mesh.byteLength); b.set(new Uint8Array(Uint32Array.from([parts.length, ...parts.flat()]).buffer)); b.set(new Uint8Array(mesh), 4 + parts.length * 24); return { ok: true, blob: async () => new Blob([b]) }; });
  try {
    const near = data.world.tiles.filter(([x, z]) => Math.hypot(Math.max(x - here[0], 0, here[0] - x - 200), Math.max(z - here[1], 0, here[1] - z - 200)) < FINE), t = new GroundTiles(data, () => terrain, here), pause = () => new Promise((r) => setTimeout(r, 0));
    const work = async (n: number) => { for (let k = 0; k < n && t.done() < 1; k++) { clock += 200; while (t.make()); while (t.put(plain)); await pause(); } };
    await work(600); expect(t.done()).toBe(1); expect(t.settled(...here)).toBe(false); expect(new Set(asked).size).toBe(near.length); // all there roughly
    down = false; for (let k = 0; k < 400 && !t.settled(...here); k++) { clock += 400; t.update(...here, plain); await pause(); } expect(t.settled(...here)).toBe(true);
    for (let k = 0; k < 400; k++) { clock += 400; t.update(...here, plain); await pause(); }
    expect((t as unknown as { tiles: { fine?: unknown }[] }).tiles.filter((q) => q.fine).length).toBe(near.length); expect(new Set(asked).size).toBe(near.length); expect(near.length).toBeLessThan(data.world.tiles.length * 0.7);
  } finally { vi.unstubAllGlobals(); vi.restoreAllMocks(); }
}, 60000);

it('keeps fine tiles only round the viewer', () => {
  const data = mapOf('kuusisaari'), terrain = new Terrain(data), world = data.world, few = { ...data, world: { ...world, tiles: world.tiles.filter(([, z]) => z >= -200 && z < 0) } }, t = new GroundTiles(few, () => terrain, [-900, -100]), spots = few.world.tiles.map(([x, z]) => [x, z]);
  expect(t.alone).toBe(true); while (t.make()); expect(t.done()).toBe(1); while (t.put(plain)); expect(t.settled(-900, -100)).toBe(true);
  const visible = () => t.group.children.filter((m) => m.visible) as THREE.Mesh[], gap = (x: number, i: number) => Math.max(spots[i][0] - x, 0, x - spots[i][0] - world.tile);
  for (const x of [-900, -300, 400, 900, -900]) {
    for (let k = 0; k < 60; k++) t.update(x, -100, plain);
    // Every tile is there exactly once, finely where the viewer is.
    const seen = visible(), inner = (t as unknown as { tiles: { fine?: THREE.Mesh[]; rough?: THREE.Mesh[] }[] }).tiles;
    inner.forEach((q, i) => { const far = gap(x, i); if (far < FINE) expect(!!q.fine).toBe(true); if (far > FINE + STAYS) expect(!!q.fine).toBe(false); expect(q.rough).toBeTruthy(); for (const m of q.rough!) expect(m.visible).toBe(!q.fine); });
    expect(seen.length).toBe(inner.reduce((n, q) => n + (q.fine ?? q.rough)!.length, 0)); expect(t.settled(x, -100)).toBe(true);
  }
}, 60000);
