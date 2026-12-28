// The ground in tiles: a rough shape everywhere, a fine one near the viewer, and nothing missing in between.
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { tileMeshes } from '../src/world/ground';
import { FINE, GroundTiles, STAYS } from '../src/world/groundTiles';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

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
  const data = mapOf(id), terrain = new Terrain(data), { tiles, tile } = data.world; let far = 0, all = 0, lost = 0, small = 0, big = 0;
  for (let i = 3; i < tiles.length; i += Math.ceil(tiles.length / 6)) {
    const [x0, z0] = tiles[i], spots = Array.from({ length: 200 }, (_, k): [number, number] => [x0 + ((k * 0.618034) % 1) * tile, z0 + ((k * 0.754878) % 1) * tile]), fine = tileMeshes(data, terrain, plain, i), rough = tileMeshes(data, terrain, plain, i, true), a = heights(fine, spots), b = heights(rough, spots);
    small += size(rough); big += size(fine); spots.forEach((_, k) => { if (a[k] === -Infinity) return; all++; if (b[k] === -Infinity) lost++; else if (Math.abs(a[k] - b[k]) > 1.5) far++; });
  }
  expect(lost).toBeLessThanOrEqual(all * 0.005); expect(far).toBeLessThan(all * 0.03); expect(small).toBeLessThan(big * 0.35);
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
