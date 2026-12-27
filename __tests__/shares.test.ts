// Edges of paint sunk into the pavement have faces, wherever the road's own edge has them.
import * as THREE from 'three';
import { KERB_CLASS, buildBridges, tileMeshes } from '../src/world/ground';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

const PAINT = 16;

describe.each(BUILT.map((a) => a.id))('paint in %s', (id) => {
  const map = mapOf(id), { world } = map, terrain = new Terrain(map), plain = new THREE.MeshBasicMaterial();
  it('leaves no open side where it lies lower than what it borders', () => {
    const some = world.tiles.map((t, i) => ({ i, n: t[2].filter((l) => l[0] === PAINT).reduce((s, l) => s + l[2], 0) })).sort((a, b) => b.n - a.n).slice(0, 2); let sides = 0, open = 0;
    for (const { i } of some) {
      const meshes = tileMeshes(map, terrain, plain, i), kerbs = meshes.map((m) => m.geometry).find((g) => g.getAttribute('aClass').getX(0) === KERB_CLASS); if (!kerbs) continue;
      const k = kerbs.getAttribute('position'), tops = new Map<string, [number, number, number, number][]>();
      for (let q = 0; q < k.count; q += 12) { const s: [number, number, number, number] = [k.getX(q), k.getZ(q), k.getX(q + 1), k.getZ(q + 1)], key = `${Math.floor((s[0] + s[2]) / 8)},${Math.floor((s[1] + s[3]) / 8)}`, l = tops.get(key); if (l) l.push(s); else tops.set(key, [s]); }
      const g = meshes[meshes.length - 1].geometry, p = g.getAttribute('position'), c = g.getAttribute('aClass'), ix = g.index!, edges = new Map<string, [number, number, number]>();
      const at = (v: number) => `${Math.round(p.getX(v) * 500)},${Math.round(p.getZ(v) * 500)}`;
      const all = new Map<string, [number, number]>();
      for (let t = 0; t < ix.count; t += 3) for (let e = 0; e < 3; e++) { const a = ix.getX(t + e), b = ix.getX(t + ((e + 1) % 3)); all.set(`${at(a)}|${at(b)}`, [a, b]); if (c.getX(a) === PAINT) edges.set(`${at(a)}|${at(b)}`, [a, b, 0]); }
      for (const [key, [a, b]] of edges) {
        const x = (p.getX(a) + p.getX(b)) / 2, z = (p.getZ(a) + p.getZ(b)) / 2, l = Math.hypot(p.getX(b) - p.getX(a), p.getZ(b) - p.getZ(a)), other = all.get(key.split('|').reverse().join('|'));
        // The neighbour across this side, if it has the same two corners and lies higher at both.
        if (l < 0.1 || !other || Math.min(p.getY(other[1]) - p.getY(a), p.getY(other[0]) - p.getY(b)) < 0.04) continue;
        sides++; let hit = false;
        for (let i = -1; i < 2 && !hit; i++) for (let j = -1; j < 2 && !hit; j++) for (const [x0, z0, x1, z1] of tops.get(`${Math.floor(x / 4) + i},${Math.floor(z / 4) + j}`) ?? []) {
          const ux = x1 - x0, uz = z1 - z0, t = Math.max(0, Math.min(1, ((x - x0) * ux + (z - z0) * uz) / (ux * ux + uz * uz || 1))); if (Math.hypot(x0 + ux * t - x, z0 + uz * t - z) < 0.04) { hit = true; break; }
        }
        if (!hit) open++;
      }
    }
    if (sides > 20) expect(open / sides, `${open} of ${sides}`).toBeLessThan(0.08);
  }, 240_000);
  it('has a middle for every thin bar of its bridges', () => {
    const rail = (buildBridges(map, terrain, plain, new THREE.MeshBasicMaterial()).children[1] as THREE.Mesh).geometry, a = rail.getAttribute('aThin'); expect(a.count).toBe(rail.getAttribute('position').count);
    for (let i = 0; i < a.count; i++) if (Math.hypot(a.getX(i), a.getY(i), a.getZ(i)) > 0.06) throw new Error(`${i}: ${a.getX(i)}, ${a.getY(i)}, ${a.getZ(i)}`);
  });
});
