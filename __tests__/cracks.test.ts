// Where the ground's surfaces meet at different heights something must close the gap, on steep ground too: sky and sea once showed through.
import * as THREE from 'three';
import { tileMeshes } from '../src/world/ground';
import { Terrain } from '../src/world/terrain';
import { isBuilt, mapOf } from './maps';

/** Sides of the ground's own triangles near a place that lie 4 cm or more above their neighbour's, with nothing upright between. */
function open(id: 'munkkiniemi' | 'otaniemi', places: [number, number][]) {
  const map = mapOf(id), terrain = new Terrain(map), plain = new THREE.MeshBasicMaterial(), { tile, tiles } = map.world, out: string[] = []; let teeth = 0;
  for (const [px, pz] of places) {
    const i = tiles.findIndex(([x, z]) => px >= x && pz >= z && px < x + tile && pz < z + tile), meshes = tileMeshes(map, terrain, plain, i), g = meshes[meshes.length - 1].geometry, p = g.getAttribute('position'), ix = g.index!;
    const near = (x: number, z: number) => Math.hypot(x - px, z - pz) < 7, key = (v: number) => `${Math.round(p.getX(v) * 200)},${Math.round(p.getZ(v) * 200)}`, sides = new Map<string, number[]>();
    for (let t = 0; t < ix.count; t += 3) for (let e = 0; e < 3; e++) { const a = ix.getX(t + e), b = ix.getX(t + ((e + 1) % 3)); if (near(p.getX(a), p.getZ(a))) sides.set(`${key(a)}|${key(b)}`, [a, b]); }
    // What is upright: from which height to which, by square.
    const walls: THREE.Vector3[][] = []; for (const m of meshes.slice(0, -1)) { const q = m.geometry.getAttribute('position'), n = m.geometry.index; for (let t = 0; t < (n ? n.count : q.count); t += 3) { const v = [0, 1, 2].map((e) => new THREE.Vector3().fromBufferAttribute(q as THREE.BufferAttribute, n ? n.getX(t + e) : t + e)); if (near(v[0].x, v[0].z)) walls.push(v); } }
    for (const [k, [a, b]] of sides) {
      const other = sides.get(k.split('|').reverse().join('|')); if (!other) continue;
      const mid = new THREE.Vector3((p.getX(a) + p.getX(b)) / 2, 0, (p.getZ(a) + p.getZ(b)) / 2), y = (p.getY(a) + p.getY(b)) / 2, low = (p.getY(other[0]) + p.getY(other[1])) / 2, len = Math.hypot(p.getX(a) - p.getX(b), p.getZ(a) - p.getZ(b)); if (len < 0.1) continue;
      const beside = walls.filter((w) => w.some((v) => Math.hypot(v.x - mid.x, v.z - mid.z) < len) && Math.min(...w.map((v) => v.y)) < y + 0.02 && Math.max(...w.map((v) => v.y)) > low - 0.02 && dist(w, mid) < 0.06);
      if (y - low > 0.04 && !beside.length) out.push(`${mid.x.toFixed(1)},${mid.z.toFixed(1)}: ${(y - low).toFixed(2)}`);
      if (Math.abs(y - low) < 0.004 && beside.some((w) => Math.max(...w.map((v) => v.y)) > y + 0.05)) teeth++;
    }
  }
  return { out, teeth };
}
/** From the upright triangle's trace on the map to a point. */
function dist(w: THREE.Vector3[], m: THREE.Vector3) { let d = Infinity; for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const ux = w[b].x - w[a].x, uz = w[b].z - w[a].z, t = Math.max(0, Math.min(1, ((m.x - w[a].x) * ux + (m.z - w[a].z) * uz) / (ux * ux + uz * uz || 1))); d = Math.min(d, Math.hypot(w[a].x + ux * t - m.x, w[a].z + uz * t - m.z)); } return d; }

const PLACES = { munkkiniemi: [[1088, 642], [-493, -475], [183, -455]], otaniemi: [[196, 63], [-266, 50], [239, 287], [-236, 38], [-557, 364]] } as Record<'munkkiniemi' | 'otaniemi', [number, number][]>;
describe.each((['munkkiniemi', 'otaniemi'] as const).filter(isBuilt))('steep ground in %s', (id) => {
  // Not finished: 62 and 87 cracks have become 1 and 0. The aim for both numbers is 0; never raise them.
  it('has next to no open cracks, and no more kerbs within one surface than are known', () => { const { out, teeth } = open(id, PLACES[id]); expect(out.length, out.join('; ')).toBeLessThanOrEqual(1); expect(teeth).toBeLessThanOrEqual(600); }, 120_000);
});
