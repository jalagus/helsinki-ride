// No face of a house is drawn twice in one plane: the two flicker, since the material of houses shows both sides of every face.
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { areaBy } from '../src/areas';
import { Mesher, raiseBuildings } from '../src/world/buildings';
import { STAIR } from '../src/world/otaniemi/taffa';
import { finish } from '../src/world/parts';
import { settle } from '../src/world/props';
import { C } from '../src/world/shapes';
import { STYLE } from '../src/world/styles';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

const brush: unknown = new Proxy(() => {}, { get: (_, k) => (k === 'width' ? 10 : k === Symbol.toPrimitive ? () => 1 : k === 'data' ? new Uint8ClampedArray(4 * 4096 * 64) : brush), apply: () => brush, set: () => true });
vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => brush }) });

it.each(BUILT)('draws no wall or roof twice: $id', ({ id }) => {
  const data = mapOf(id), terrain = new Terrain(data); settle(data.world, terrain);
  const { group } = finish(raiseBuildings(data.world, terrain, new THREE.MeshBasicMaterial(), areaBy(id).hand)), seen = new Map<string, { n: THREE.Vector3; c: number[] }>(), twice: string[] = [], over: string[] = [];
  const [a, b, w] = STAIR, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
  group.updateMatrixWorld(true); group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry, p = g.getAttribute('position'), col = g.getAttribute('color'), ix = g.index;
    for (let i = 0; i + 2 < (ix ? ix.count : p.count); i += 3) {
      const j = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k)), v = j.map((k) => new THREE.Vector3().fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld)), n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])), size = n.length() / 2; if (size < 0.004) continue; n.normalize();
      // The head of the stair to Täffä's terrace is open: no edge or coping of the roof lies across it.
      if (id === 'otaniemi' && n.y > 0.9 && size > 0.02) { const m = v[0].clone().add(v[1]).add(v[2]).divideScalar(3), s = (m.x - a[0]) * ux + (m.z - a[1]) * uz, q = Math.abs((m.z - a[1]) * ux - (m.x - a[0]) * uz); if (s > l - 1.2 && s < l + 0.3 && q < w / 2 - 0.05 && m.y > 15.26 && m.y < 15.8) over.push(m.toArray().map((x) => x.toFixed(1)).join()); }
      const key = v.map((q) => q.toArray().map((x) => x.toFixed(2)).join()).sort().join(';'), c = [0, 1, 2].map((k) => col.getComponent(j[0], k)), was = seen.get(key); if (!was) { seen.set(key, { n, c }); continue; }
      if (was.n.dot(n) < 0 || c.some((x, k) => Math.abs(x - was.c[k]) > 0.05)) twice.push(v[0].toArray().map((x) => x.toFixed(1)).join());
    }
  });
  expect(twice.slice(0, 20)).toEqual([]); expect(over).toEqual([]);
}, 150000);

it('keeps the two sides of a sheet apart', () => {
  const m = new Mesher(); m.sheet([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], C('#fff'), [STYLE.plain, 0, 0]);
  const z = [...m.pos].filter((_, i) => i % 3 === 2), n = [...m.nor].filter((_, i) => i % 3 === 2); expect(z.every((x, i) => Math.sign(x) === Math.sign(n[i]))).toBe(true); expect(Math.max(...z) - Math.min(...z)).toBeGreaterThan(0.005);
});
