// Retaining walls stand upright, the drawn ground meets them on both sides, and bare rock leaves no gaps at its edge.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { parseMap } from '../src/world/data';
import { tileMeshes } from '../src/world/ground';
import { Obstacles } from '../src/world/obstacles';
import { besides, Terrain, type Cut } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(new URL(`../public/map/${f}`, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz')), terrain = new Terrain(map), cuts = [...terrain.cuts.values()];
const middle = (c: Cut) => { const l = Math.hypot(c.bx - c.ax, c.bz - c.az); return { x: (c.ax + c.bx) / 2, z: (c.az + c.bz) / 2, nx: -(c.bz - c.az) / l, nz: (c.bx - c.ax) / l }; };
const step = (c: Cut) => { const { x, z, nx, nz } = middle(c); return terrain.side(x + nx * 0.02, z + nz * 0.02, 0) - terrain.side(x - nx * 0.02, z - nz * 0.02, 0); };
const tileAt = (x: number, z: number) => map.world.tiles.findIndex(([x0, z0]) => x >= x0 && z >= z0 && x < x0 + map.world.tile && z < z0 + map.world.tile);
const draw = (x: number, z: number) => tileMeshes(map, terrain, new THREE.MeshBasicMaterial(), tileAt(x, z));

describe('retaining walls', () => {
  it('are in the map, with the known ones as high as the survey has them', () => {
    expect(cuts.length).toBeGreaterThan(8000);
    // North-west of Meripuistotie 5, between the houses by Vattuniemenkatu, and the ramp by Lauttasaarentie.
    for (const [x, z, least] of [[508, -375, 4], [402, 1084, 2.5], [-660, -412, 3]]) expect(Math.max(...cuts.filter((c) => Math.hypot(c.ax - x, c.az - z) < 9).map((c) => Math.abs(step(c)))), `${x}, ${z}`).toBeGreaterThan(least);
  });

  it('are upright: the ground is even right up to them', () => {
    const lean = cuts.filter((c) => Math.abs(step(c)) > 1).map((c) => {
      const { x, z, nx, nz } = middle(c), at = (o: number) => terrain.side(x + nx * o, z + nz * o, 0); return Math.max(...[1, -1].map((s) => Math.abs(at(s * 0.45) - at(s * 0.02)))) / Math.abs(step(c));
    }).sort((a, b) => a - b);
    expect(lean.length).toBeGreaterThan(4000); expect(lean[Math.floor(lean.length * 0.5)]).toBeLessThan(0.08); expect(lean[Math.floor(lean.length * 0.9)]).toBeLessThan(0.35);
  });

  it('stop people, and tell points on their two sides apart', () => {
    const obstacles = new Obstacles(map.world), out = { x: 0, z: 0 }; let open = 0, all = 0;
    for (const c of cuts) {
      const { x, z, nx, nz } = middle(c); expect(besides(c, x + nx * 0.1, z + nz * 0.1)).toBeGreaterThan(0); expect(terrain.walled(x + nx * 0.1, z + nz * 0.1, x - nx * 0.1, z - nz * 0.1)).toBe(true);
      if (Math.abs(step(c)) > 1.2) { all++; if (!obstacles.push(x, z, 0.3, out)) open++; }
    }
    expect(open / all).toBeLessThan(0.02);
  });

  it('are drawn where wheels and feet find them', () => {
    let on = 0;
    for (const mesh of draw(508, -375)) { const p = mesh.geometry.attributes.position, k = mesh.geometry.attributes.aClass; if (mesh.geometry.index == null) continue; for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), c = terrain.cut(x, z); if (!c || Math.abs(besides(c, x, z)) < 0.02 || k.getX(i) === 1 || k.getX(i) === 16 || terrain.level(x, z) || terrain.stepped(x, z)) continue;
      expect(Math.abs(p.getY(i) - terrain.ground(x, z))).toBeLessThan(0.12); on++;
    } }
    expect(on).toBeGreaterThan(100);
  });
});

describe('bare rock', () => {
  it('meets what lies beside it without gaps', () => {
    // Every point on the rim of the rock has to lie on a side of a triangle of the other surfaces.
    const meshes = draw(-745, -191).filter((m) => m.geometry.index), rims = meshes.map((m) => {
      const p = m.geometry.attributes.position, idx = m.geometry.index!.array, use = new Map<string, number[]>(), id = (i: number) => `${p.getX(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = idx[t + e], b = idx[t + ((e + 1) % 3)], k = [id(a), id(b)].sort().join(' '); use.set(k, use.has(k) ? [] : [a, b]); }
      return { rock: m.geometry.attributes.aClass.getX(0) === 9, sides: [...use.values()].filter((s) => s.length).map(([a, b]) => [p.getX(a), p.getY(a), p.getZ(a), p.getX(b), p.getY(b), p.getZ(b)]) };
    });
    const other = rims.filter((r) => !r.rock).flatMap((r) => r.sides), bins = new Map<string, number[][]>(); for (const s of other) for (let i = Math.floor(Math.min(s[0], s[3])); i <= Math.max(s[0], s[3]); i++) for (let j = Math.floor(Math.min(s[2], s[5])); j <= Math.max(s[2], s[5]); j++) { const k = `${i},${j}`, l = bins.get(k); if (l) l.push(s); else bins.set(k, [s]); }
    const off: number[] = [];
    for (const [x, y, z] of rims.filter((r) => r.rock).flatMap((r) => r.sides)) {
      let best = Infinity;
      for (const [ax, ay, az, bx, by, bz] of bins.get(`${Math.floor(x)},${Math.floor(z)}`) ?? []) { const l = (bx - ax) ** 2 + (bz - az) ** 2; if (l < 1e-8) continue; const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l)); if (Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z) < 0.004) best = Math.min(best, Math.abs(ay + (by - ay) * t - y)); }
      if (best < Infinity) off.push(best);
    }
    off.sort((a, b) => a - b); expect(off.length).toBeGreaterThan(300); expect(off.at(-1)).toBeLessThan(0.01);
  });
});
