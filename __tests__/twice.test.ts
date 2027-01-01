// No face of a house is drawn twice in one plane: the two flicker, since the material of houses shows both sides of every face.
// And each looks the way it lies: where the direction it was given leans off its plane, whoever stands between the two sees it lit as its own underside.
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { areaBy } from '../src/areas';
import { Mesher, raiseBuildings } from '../src/world/buildings';
import { look } from '../src/world/kit';
import { STAIR } from '../src/world/otaniemi/taffa';
import { mass } from '../src/world/north/masses';
import { finish } from '../src/world/parts';
import { settle } from '../src/world/props';
import { C } from '../src/world/shapes';
import { STYLE } from '../src/world/styles';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';
import { overlaps } from './overlaps';

const brush: unknown = new Proxy(() => {}, { get: (_, k) => (k === 'width' ? 10 : k === Symbol.toPrimitive ? () => 1 : k === 'data' ? new Uint8ClampedArray(4 * 4096 * 64) : brush), apply: () => brush, set: () => true });
vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => brush }) });

it.each(BUILT)('draws no wall or roof twice: $id', ({ id }) => {
  const data = mapOf(id), terrain = new Terrain(data); settle(data.world, terrain);
  const { group } = finish(raiseBuildings(data.world, terrain, new THREE.MeshBasicMaterial(), areaBy(id).hand)), seen = new Map<string, { n: THREE.Vector3; c: number[] }>(), twice: string[] = [], askew: string[] = [], over: string[] = [];
  const [a, b, w] = STAIR, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
  group.updateMatrixWorld(true); group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry, p = g.getAttribute('position'), nor = g.getAttribute('normal'), col = g.getAttribute('color'), ix = g.index;
    for (let i = 0; i + 2 < (ix ? ix.count : p.count); i += 3) {
      const j = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k)), v = j.map((k) => new THREE.Vector3().fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld)), n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])), size = n.length() / 2; if (size < 0.004) continue; n.normalize();
      if (size > 0.02) { const told = j.map((k) => new THREE.Vector3().fromBufferAttribute(nor, k)); if (told[0].distanceTo(told[1]) + told[0].distanceTo(told[2]) < 1e-3 && Math.abs(told[0].normalize().dot(n)) < 0.97) askew.push(v[0].toArray().map((x) => x.toFixed(1)).join()); }
      // The head of the stair to Täffä's terrace is open: no edge or coping of the roof lies across it.
      if (id === 'otaniemi' && n.y > 0.9 && size > 0.02) { const m = v[0].clone().add(v[1]).add(v[2]).divideScalar(3), s = (m.x - a[0]) * ux + (m.z - a[1]) * uz, q = Math.abs((m.z - a[1]) * ux - (m.x - a[0]) * uz); if (s > l - 1.2 && s < l + 0.3 && q < w / 2 - 0.05 && m.y > 15.26 && m.y < 15.8) over.push(m.toArray().map((x) => x.toFixed(1)).join()); }
      const key = v.map((q) => q.toArray().map((x) => x.toFixed(2)).join()).sort().join(';'), c = [0, 1, 2].map((k) => col.getComponent(j[0], k)), was = seen.get(key); if (!was) { seen.set(key, { n, c }); continue; }
      if (was.n.dot(n) < 0 || c.some((x, k) => Math.abs(x - was.c[k]) > 0.05)) twice.push(v[0].toArray().map((x) => x.toFixed(1)).join());
    }
  });
  expect(twice.slice(0, 20)).toEqual([]); expect(askew.slice(0, 20)).toEqual([]); expect(over).toEqual([]);
}, 150000);

it('keeps the two sides of a sheet apart', () => {
  const m = new Mesher(); m.sheet([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], C('#fff'), [STYLE.plain, 0, 0]);
  const z = [...m.pos].filter((_, i) => i % 3 === 2), n = [...m.nor].filter((_, i) => i % 3 === 2); expect(z.every((x, i) => Math.sign(x) === Math.sign(n[i]))).toBe(true); expect(Math.max(...z) - Math.min(...z)).toBeGreaterThan(0.005);
});

/** Faces that look the same way in one plane, cover each other and differ in colour. Where two closed shapes touch, their faces look at each other, and nobody sees either. */
const flicker = (m: Mesher) => overlaps(m.pos, m.col).filter((q) => !q.opposite && q.by > 0.05).map((q) => q.at.map((x) => x.toFixed(2)).join());

// The test on whole sheets above knows only faces with the same corners: a strip in the plane of a wall it lets pass.
it('lays no edge, joint, frame or sill of a flat-roofed house in the plane of its wall', () => {
  const ring: [number, number][] = [[0, 0], [12, 0], [12, 10], [0, 10]], l = look('#a86a55', 0, '#eeeeee'), edge = C('#2c3032');
  for (const more of [{ edge }, { edge, holes: [[[4, 4], [6, 4], [6, 6], [4, 6]]] as [number, number][][] }, { edge, joint: [1.2, 0.9, C('#222')] as [number, number, THREE.Color], windows: [[5, 0, 1.5, 1, 2.4, 2, 2]] as [number, number, number, number, number, number, number][], doors: [[0, 5, 1.2, 0, 2.2]] as [number, number, number, number, number][] }]) { const m = new Mesher(); mass(m, ring, 0, 4, { look: l, ...more }); expect(flicker(m)).toEqual([]); }
});
it('sees a strip that lies in the plane of a wall', () => {
  const m = new Mesher(), wall = [STYLE.plain, 0, 0]; m.face([[0, 0, 0], [8, 0, 0], [8, 3, 0], [0, 3, 0]], C('#a86a55'), wall); m.face([[1, 2.7, 0], [7, 2.7, 0], [7, 2.8, 0], [1, 2.8, 0]], C('#2c3032'), wall); expect(flicker(m).length).toBeGreaterThan(0);
});
