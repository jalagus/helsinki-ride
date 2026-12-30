// Where the ground's surfaces meet at different heights something must close the gap, on steep ground too: sky and sea once showed through.
import * as THREE from 'three';
import { tileMeshes } from '../src/world/ground';
import { Terrain } from '../src/world/terrain';
import { isBuilt, mapOf } from './maps';

type P = [number, number, number];
/**
 * Holes in the ground near a place: along every side of a triangle that no other shares, a little to its other side, the surface must go on at the same height, or something upright must stand over the whole step.
 * Corners need not match, and bare rock, which has a mesh of its own, counts as ground. `alien` are kerbstones between two surfaces that are drawn alike and are no road.
 */
function open(id: 'munkkiniemi' | 'otaniemi', places: [number, number][], R = 9) {
  const map = mapOf(id), terrain = new Terrain(map), plain = new THREE.MeshBasicMaterial(), { tile, tiles } = map.world, holes: string[] = [], strays: { x: number; z: number; long: number; where: string }[] = [];
  for (const [px, pz] of places) {
    const index = tiles.findIndex(([x, z]) => px >= x && pz >= z && px < x + tile && pz < z + tile), [x0, z0] = tiles[index], floor: { v: P[]; c: number }[] = [], upright: { v: P[]; c: number }[] = [];
    const meshes = tileMeshes(map, terrain, plain, index);
    for (const m of meshes) {
      const p = m.geometry.getAttribute('position'), c = m.geometry.getAttribute('aClass'), n = m.geometry.index, land = m === meshes[meshes.length - 1] || (m.castShadow && c?.getX(0) === 9);
      for (let t = 0; t < (n ? n.count : p.count); t += 3) {
        const at = [0, 1, 2].map((e) => (n ? n.getX(t + e) : t + e)), v = at.map((i) => [p.getX(i), p.getY(i), p.getZ(i)] as P); const far = (k: 0 | 2, m0: number) => Math.min(...v.map((q) => q[k])) > m0 + R + 1 || Math.max(...v.map((q) => q[k])) < m0 - R - 1; if (far(0, px) || far(2, pz)) continue;
        const flat = Math.abs((v[1][0] - v[0][0]) * (v[2][2] - v[0][2]) - (v[1][2] - v[0][2]) * (v[2][0] - v[0][0])), n3 = new THREE.Vector3(...v[1]).sub(new THREE.Vector3(...v[0])).cross(new THREE.Vector3(...v[2]).sub(new THREE.Vector3(...v[0]))).length();
        // Kerbs, hems and walls close steps; so does ground that is steep, such as rock.
        const k = c ? c.getX(at[0]) : -1; if (!land || flat < n3 * 0.35) upright.push({ v, c: k }); if (land && flat > 1e-7) floor.push({ v, c: k });
      }
    }
    const heights = (x: number, z: number) => floor.flatMap(({ v: [a, b, d], c }) => {
      const D = (b[2] - d[2]) * (a[0] - d[0]) + (d[0] - b[0]) * (a[2] - d[2]); if (Math.abs(D) < 1e-7) return [];
      const u = ((b[2] - d[2]) * (x - d[0]) + (d[0] - b[0]) * (z - d[2])) / D, w = ((d[2] - a[2]) * (x - d[0]) + (a[0] - d[0]) * (z - d[2])) / D; return u < -0.002 || w < -0.002 || u + w > 1.002 ? [] : [{ y: u * a[1] + w * b[1] + (1 - u - w) * d[1], c, steep: Math.hypot((b[2] - d[2]) * (a[1] - d[1]) + (d[2] - a[2]) * (b[1] - d[1]), (d[0] - b[0]) * (a[1] - d[1]) + (a[0] - d[0]) * (b[1] - d[1])) / Math.abs(D) }];
    });
    // From which height to which something upright stands at a point.
    const stands = (x: number, z: number) => upright.flatMap(({ v, c }) => {
      let a = v[0], b = v[1], l = 0; for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) { const d = Math.hypot(v[p][0] - v[q][0], v[p][2] - v[q][2]); if (d > l) { l = d; a = v[p]; b = v[q]; } } if (l < 0.002) return [];
      const ux = (b[0] - a[0]) / l, uz = (b[2] - a[2]) / l, s = (x - a[0]) * ux + (z - a[2]) * uz; if (s < -0.02 || s > l + 0.02 || Math.abs((x - a[0]) * uz - (z - a[2]) * ux) > 0.04) return [];
      const ys: number[] = [], at = Math.max(0.0005, Math.min(l - 0.0005, s)); for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) { const sp = (v[p][0] - a[0]) * ux + (v[p][2] - a[2]) * uz, sq = (v[q][0] - a[0]) * ux + (v[q][2] - a[2]) * uz; if ((sp - at) * (sq - at) <= 0 && Math.abs(sp - sq) > 1e-6) ys.push(v[p][1] + ((v[q][1] - v[p][1]) * (at - sp)) / (sq - sp)); }
      return ys.length ? [{ lo: Math.min(...ys), hi: Math.max(...ys), c }] : [];
    });
    // A retaining wall between two lawns has a coping, which is drawn as kerbstone.
    const walled = (x: number, z: number) => [...terrain.cuts.values()].some((q) => { const dx = q.bx - q.ax, dz = q.bz - q.az, l = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - q.ax) * dx + (z - q.az) * dz) / l)); return Math.hypot(q.ax + dx * t - x, q.az + dz * t - z) < 0.3; });
    const name = (p: P) => `${Math.round(p[0] * 500)},${Math.round(p[1] * 500)},${Math.round(p[2] * 500)}`, sides = new Map<string, { a: P; b: P; d: P; c: number }[]>();
    for (const { v, c } of floor) for (let e = 0; e < 3; e++) { const a = v[e], b = v[(e + 1) % 3], k = [name(a), name(b)].sort().join('|'), l = sides.get(k); if (l) l.push({ a, b, d: v[(e + 2) % 3], c }); else sides.set(k, [{ a, b, d: v[(e + 2) % 3], c }]); }
    for (const l of sides.values()) {
      if (l.length > 1) continue; const [{ a, b, d, c }] = l, len = Math.hypot(b[0] - a[0], b[2] - a[2]); if (len < 0.06) continue;
      let nx = (b[2] - a[2]) / len, nz = -(b[0] - a[0]) / len; if (nx * (d[0] - a[0]) + nz * (d[2] - a[2]) > 0) { nx = -nx; nz = -nz; }
      for (const t of [0.25, 0.5, 0.75]) {
        const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t; if (Math.hypot(x - px, z - pz) > R || Math.min(x - x0, z - z0, x0 + tile - x, z0 + tile - z) < 0.05) continue;
        // On a slope what is found further out lies higher or lower by as much (`give`).
        // The map itself leaves out crumbs of a centimetre or two where three surfaces meet: look a little further, too.
        const next = [0.006, 0.02, 0.035].flatMap((o) => heights(x + nx * o, z + nz * o).map((h) => ({ ...h, give: o > 0.01 ? h.steep * o : 0 }))).sort((p, q) => Math.abs(p.y - y) - Math.abs(q.y - y))[0], where = `${x.toFixed(2)},${z.toFixed(2)} class ${c}/${next?.c}`;
        if (!next) { if (terrain.surface(x + nx * 0.3, z + nz * 0.3) !== 0) holes.push(`${where} nothing`); continue; }
        // Two meshes that do not quite touch: one of them must go on downwards at its edge, or the sky shows between them.
        if (next.give && Math.abs(y - next.y) > 0.03 && !stands(x, z).some((u) => u.lo < Math.min(y, next.y) - 0.015)) { holes.push(`${where} slit`); continue; }
        const lo = Math.min(y, next.y), hi = Math.max(y, next.y); if (hi - lo < 0.03) continue;
        const up = stands(x, z).sort((p, q) => p.lo - q.lo); let to = lo + 0.01; for (const u of up) if (u.lo <= to + 0.005) to = Math.max(to, u.hi);
        if (to < hi - 0.02 - next.give) holes.push(`${where} ${(hi - to).toFixed(3)} of ${(hi - lo).toFixed(3)}`);
        else if (c === next.c && heights(x - nx * 0.05, z - nz * 0.05).some((h) => h.c === c) && c !== 1 && c !== 12 && up.some((u) => u.c === 12 && u.hi > lo + 0.02) && !walled(x, z)) strays.push({ x, z, long: len / 3, where });
      }
    }
  }
  // A road's tip ends in a few centimetres of kerb: what counts is how much of it lies together, more than 20 cm.
  const alien = strays.filter((s) => strays.reduce((sum, o) => sum + (Math.hypot(o.x - s.x, o.z - s.z) < 0.3 ? o.long : 0), 0) > 0.2).map((s) => s.where);
  if (process.env.SEE) console.log('kerb within a surface', strays.map((s) => `${s.where} ${s.long.toFixed(3)}`).join('\n'));
  return { holes, alien };
}

const PLACES = { munkkiniemi: [[1088, 642], [-493, -475], [183, -455]], otaniemi: [[196, 63], [-266, 50], [239, 287], [-236, 38], [-557, 364]] } as Record<'munkkiniemi' | 'otaniemi', [number, number][]>;
describe.each((['munkkiniemi', 'otaniemi'] as const).filter(isBuilt))('steep ground in %s', (id) => {
  it('has no open cracks, and no kerbs within one surface', () => { const { holes, alien } = open(id, PLACES[id]); if (process.env.SEE) console.log(id, holes.length, alien.length, '\n' + holes.join('\n'), '\nALIEN\n' + alien.join('\n')); expect(holes).toEqual([]); expect(alien).toEqual([]); }, 120_000);
});
