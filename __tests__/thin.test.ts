// Things thinner than a point of the picture keep their right share of it, and nothing but leaves is seen in a hedge.
import * as THREE from 'three';
import { bar, post, ragged } from '../src/world/ground';
import { painted, wire } from '../src/world/propKit';
import { ownStone } from '../src/world/buildings';
import { STYLE, TEXTURE } from '../src/world/styles';
import { coverOf, THIN, thinMeshes, WIRE } from '../src/world/thin';
import { treeModel } from '../src/world/treeModels';

const FINE = (2 * Math.tan((60 * Math.PI) / 360)) / 1080;

describe('thin things', () => {
  it('weigh the same however far away: width drawn times opacity is the width there is', () => {
    for (const wide of [0.008, 0.015, 0.036]) for (const z of [2, 10, 40, 150, 400]) {
      const cover = coverOf(wide, z, FINE), drawn = Math.max(wide, FINE * z);
      expect(cover * drawn).toBeCloseTo(wide, 9); expect(drawn).toBeGreaterThanOrEqual(FINE * z - 1e-9);
    }
  });
  it('are drawn twice, near as they are and far as a veil on its own layer', () => {
    const m = thinMeshes(() => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }))(wire([[0, 0, 0], [5, 0, 0], [9, 1, 0]], 0.008, painted('#333333'))), veil = m.children[0] as THREE.Mesh, k = veil.material as THREE.Material;
    expect(veil.geometry).toBe(m.geometry); expect(veil.layers.mask).toBe(1 << THIN); expect(m.layers.mask).toBe(1);
    expect(k.transparent && !k.depthWrite && k.side === THREE.FrontSide).toBe(true); expect([k.blendSrcAlpha, k.blendDstAlpha]).toEqual([THREE.ZeroFactor, THREE.OneFactor]);
    const a = m.geometry.getAttribute('aThin'); for (let i = 0; i < a.count; i++) expect(Math.hypot(a.getX(i), a.getY(i), a.getZ(i))).toBeCloseTo(0.008, 5);
  });
  it('have faces that look outwards, as a veil shows only those', () => {
    const p: number[] = []; bar(p, [0, 1, 0], [3, 1, 1], 0.5, 0.02); const middle = (x: number) => [x, 1.5, x / 3], q: number[] = []; post(q, [2, 0, 5], 1.2, 0.03);
    for (const [list, mid] of [[p, middle], [q, () => [2, NaN, 5]]] as const) for (let i = 0; i < list.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map((o) => new THREE.Vector3(list[i + o], list[i + o + 1], list[i + o + 2])), n = b.clone().sub(a).cross(c.clone().sub(a)), g = a.clone().add(b).add(c).divideScalar(3), m = mid(g.x);
      expect(n.x * (g.x - m[0]) + (Number.isNaN(m[1]) ? 0 : n.y * (g.y - m[1])) + n.z * (g.z - m[2])).toBeGreaterThan(0);
    }
  });
  it('leave a fence of woven wire as a light veil', () => { const [x, y] = WIRE.apart.map((a, i) => (2 * WIRE.thick[i]) / a), share = 1 - (1 - x) * (1 - y); expect(share).toBeGreaterThan(0.08); expect(share).toBeLessThan(0.25); });
});

describe('hedges', () => {
  it.each([false, true])('are of leaves only, at their ends too (close: %s)', (close) => {
    for (const v of [0, 1]) {
      const g = treeModel('hedge', v, close), p = g.getAttribute('position'), n = g.getAttribute('normal'), soft = g.getAttribute('aSoft'); let bark = 0; const ends = [0, 0];
      for (let i = 0; i < p.count; i++) { if (soft.getX(i) < 0.5) bark++; if (Math.abs(p.getX(i)) > 0.36 && n.getX(i) * p.getX(i) > 0.3) ends[p.getX(i) > 0 ? 1 : 0]++; }
      expect(bark).toBe(0); expect(Math.min(...ends)).toBeGreaterThan(60);
    }
  });
});

describe('cut stone', () => {
  it('has its own spot in the picture for every block, and keeps what its seed says of its colour', () => {
    const seeds = Array.from({ length: 40 }, (_, i) => ownStone(STYLE.plain, TEXTURE.rock, 0.4, 10 + i * 0.95, 4, 2)); expect(new Set(seeds.map((s) => s.toFixed(2))).size).toBeGreaterThan(28);
    for (const s of seeds) expect(Math.floor(s)).toBe(0); expect(Math.floor(ownStone(STYLE.plain, TEXTURE.rock, 1.4, 3, 4))).toBe(1); expect(ownStone(STYLE.plain, TEXTURE.brick, 0.4, 3, 4)).toBe(0.4);
  });
});

describe('steep faces', () => {
  it('tell a wall from shards by their outline', () => {
    const wall = Array.from({ length: 8 }, (_, i) => [[[i, 0], [i + 1, 0], [i, 1]], [[i + 1, 0], [i + 1, 1], [i, 1]]]).flat(), saw = Array.from({ length: 8 }, (_, i) => [[i, 0], [i + 1, 0], [i + 0.5, 3]]);
    expect(ragged(wall)).toBeCloseTo(1, 1); expect(ragged(saw)).toBeGreaterThan(1.5);
  });
});
