// Where the land beyond the world begins: nothing on it may float over the ground as it is drawn, or stand sunk in it.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Facts } from '../src/world/facts';
import { FarGround, FarShore, knownEdge } from '../src/world/farShore';

const facts = JSON.parse(gunzipSync(readFileSync('public/world/facts.json.gz')).toString()) as Facts, { far, rim } = facts, edge = knownEdge(rim), g = new FarGround(far, edge), rough = new FarGround(far);
const none = new THREE.MeshBasicMaterial(), shore = new FarShore(far, edge, [], none, { beyond: () => new THREE.InstancedMesh(new THREE.PlaneGeometry(), none as THREE.Material, 1) }, new THREE.Texture());
/** The height of the drawn land at a place, from its triangles. */
const land = shore.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh && !!c.geometry.getAttribute('aKin'));
const cells = new Map<string, number[][]>();
for (const m of land) { const p = m.geometry.getAttribute('position'); for (let k = 0; k < p.count; k += 3) { const t = [0, 1, 2].flatMap((i) => [p.getX(k + i), p.getY(k + i), p.getZ(k + i)]), key = `${Math.floor((t[0] + t[3] + t[6]) / 30)},${Math.floor((t[2] + t[5] + t[8]) / 30)}`, l = cells.get(key); if (l) l.push(t); else cells.set(key, [t]); } }
const drawn = (x: number, z: number) => {
  let best = NaN; const i = Math.floor(x / 10), j = Math.floor(z / 10);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of cells.get(`${i + a},${j + b}`) ?? []) {
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-3) continue; // the faces below the rim
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d; if (u >= 0 && v >= 0 && u + v <= 1) best = ay * u + by * v + cy * (1 - u - v);
  }
  return best;
};

describe('the land beyond the world', () => {
  const near: [number, number][] = Object.keys(rim).filter((_, i) => i % 7 === 0).flatMap((k) => { const [x, z] = k.split(',').map((v) => Number(v) / 10); return [[3, 1], [-3, 2], [1, 4], [2, -4], [-7, 6], [8, -5]].map(([a, b]): [number, number] => [x + a, z + b]); }).filter(([x, z]) => !g.within(x, z));
  it('is as high as `top` says, along the edge too', () => {
    let all = 0; const off = near.filter(([x, z]) => { const y = drawn(x, z); if (Number.isNaN(y)) return false; all++; return Math.abs(y - g.top(x, z)) > 0.02; });
    expect(all).toBeGreaterThan(500); expect(off.length, JSON.stringify(off.slice(0, 5))).toBe(0);
  });
  it('is not where the rough heights have it, or this test shows nothing', () => { expect(near.filter(([x, z]) => Math.abs(rough.drawn(x, z) - g.top(x, z)) > 0.4).length).toBeGreaterThan(50); });
});

describe('the streets beyond the world', () => {
  it('lie on the ground, neither high above it nor under it', () => {
    // Drawn as if one could ride everywhere, so that every one of them is made as it is seen from close by.
    const nodes = far.spans.filter((s) => !s[1]).flatMap(([, , ...q]): [number, number][] => q.flatMap((v, k) => (k % 2 ? [] : [[v, q[k + 1]] as [number, number]]))), group = new FarShore(far, edge, nodes, none, { beyond: () => new THREE.InstancedMesh(new THREE.PlaneGeometry(), none as THREE.Material, 1) }, new THREE.Texture()).group;
    const p = (group.children[group.children.length - 1] as THREE.Mesh).geometry.getAttribute('position'), n = (group.children[group.children.length - 1] as THREE.Mesh).geometry.getAttribute('normal'); let all = 0; const high: number[][] = [], under: number[][] = [];
    // Pieces of street by squares of 50 m: all of them for every point would take a third of a minute.
    const by = new Map<string, number[][]>(), SQ = 50; for (const [w, no, ...q] of far.spans) if (!no) for (let k = 2; k < q.length; k += 2) {
      const [ax, az, bx, bz] = q.slice(k - 2, k + 2), r = w / 2 + 0.1; for (let i = Math.floor((Math.min(ax, bx) - r) / SQ); i <= (Math.max(ax, bx) + r) / SQ; i++) for (let j = Math.floor((Math.min(az, bz) - r) / SQ); j <= (Math.max(az, bz) + r) / SQ; j++) { const at = `${i},${j}`; (by.get(at) ?? by.set(at, []).get(at)!).push([ax, az, bx - ax, bz - az, r]); }
    }
    const near = (x: number, z: number) => (by.get(`${Math.floor(x / SQ)},${Math.floor(z / SQ)}`) ?? []).some(([ax, az, dx, dz, r]) => { const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - dx * t, z - az - dz * t) < r; });
    for (let k = 0; k + 2 < p.count; k += 3) {
      if (n.getY(k) < 0.8) continue;
      for (const [a, b, c] of [[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4]]) {
        const mean = (f: (i: number) => number) => (f(k) * a + f(k + 1) * b + f(k + 2) * c) / (a + b + c), x = mean((i) => p.getX(i)), y = mean((i) => p.getY(i)), z = mean((i) => p.getZ(i)); if (g.within(x, z) || !near(x, z)) continue;
        const d = y - drawn(x, z); if (Number.isNaN(d) || g.top(x, z) < 0.7) continue; all++; if (d > 0.9) high.push([Math.round(x), Math.round(z), +d.toFixed(1)]); if (d < -0.05) under.push([Math.round(x), Math.round(z), +d.toFixed(1)]);
      }
    }
    if (process.env.SHOW) console.log(all, high.length, under.length, JSON.stringify(high.slice(0, 12)), JSON.stringify(under.slice(0, 12)));
    expect(all).toBeGreaterThan(1000); expect(high.length / all, JSON.stringify(high.slice(0, 6))).toBeLessThan(0.004); expect(under.length / all, JSON.stringify(under.slice(0, 6))).toBeLessThan(0.005);
  });
});
