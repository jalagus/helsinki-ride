// Kerbs without slits, and bridges that meet the road without a bar across it.
import * as THREE from 'three';
import { KERB_CLASS, tileMeshes } from '../src/world/ground';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

describe.each(BUILT.map((a) => a.id))('streets of %s', (id) => {
  const map = mapOf(id), { world } = map, terrain = new Terrain(map);

  it('have kerbs without gaps', () => {
    const plain = new THREE.MeshBasicMaterial(), open: string[] = []; let all = 0;
    // The two fullest tiles: all of them take minutes.
    const some = world.tiles.map((t, i) => ({ i, n: t[2].reduce((s, l) => s + l[2], 0) })).sort((a, b) => b.n - a.n).slice(0, 2);
    for (const { i } of some) for (const mesh of tileMeshes(map, terrain, plain, i).slice(0, -1)) {
      const p = mesh.geometry.getAttribute('position'), c = mesh.geometry.getAttribute('aClass'); if (c.getX(0) !== KERB_CLASS) continue;
      // Every edge of a kerb is two rectangles of six corners: its rounded top, then its face. Count how many edges meet at each corner.
      const ends = new Map<string, { n: number; h: number; x: number; z: number }>(), [x0, z0] = world.tiles[i];
      for (let q = 0; q < p.count; q += 12) for (const [top, foot] of [[0, 11], [1, 8]]) {
        const x = p.getX(q + top), z = p.getZ(q + top), key = `${Math.round(x * 500)},${Math.round(z * 500)}`, e = ends.get(key) ?? { n: 0, h: p.getY(q + top) - p.getY(q + foot) - 0.03, x, z }; e.n++; ends.set(key, e);
      }
      for (const e of ends.values()) { all++; const side = [e.x - x0, e.z - z0].some((d) => Math.min(Math.abs(d), Math.abs(d - world.tile)) < 0.03); if (e.n % 2 && e.h > 0.03 && !side) open.push(`${e.x.toFixed(2)}, ${e.z.toFixed(2)}`); }
    }
    // Some kerbs do end, at a house or where another surface begins. With slits it was over 5 in 100.
    expect(all).toBeGreaterThan(1000); expect(open.length / all, open.slice(0, 5).join('; ')).toBeLessThan(0.03);
  }, 240_000);

  it('run onto bridges without a lip', () => {
    const lips: string[] = []; let seen = 0;
    for (const e of world.edges) if (e.d != null) for (const [p, q] of [[e.p[0], e.p[1]], [e.p[e.p.length - 1], e.p[e.p.length - 2]]]) {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]), at = (s: number) => [p[0] + ((q[0] - p[0]) * s) / l, p[1] + ((q[1] - p[1]) * s) / l] as const;
      if (Math.max(...p.map(Math.abs)) > world.half - 5) continue;
      for (let s = -3; s < 3; s += 0.05) { const a = at(s), b = at(s + 0.05), from = terrain.deck(...a), to = terrain.deck(...b); if (from != null || to == null) continue; const d = to - terrain.street(...a); if (d > 0.6) break; seen++; if (Math.abs(d) > 0.02) lips.push(`${b.map((v) => v.toFixed(1)).join(', ')}: ${(d * 100).toFixed(1)} cm`); break; }
    }
    if (seen) expect(lips.length / seen, lips.join('; ')).toBeLessThan(0.2);
  });
});
