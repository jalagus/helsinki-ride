// Small parts of houses made on demand must be the same as if made with the walls, however often they are made.
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { areaBy } from '../src/areas';
import { addBuilding, Mesher, raiseBuildings, Town } from '../src/world/buildings';
import { finish } from '../src/world/parts';
import { Props, settle } from '../src/world/props';
import { GONE, MADE, Nearby, SEEN } from '../src/world/smallParts';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

/** Signs are painted on a canvas, which there is none of here. */
const brush: unknown = new Proxy(() => {}, { get: (_, k) => (k === 'width' ? 10 : k === Symbol.toPrimitive ? () => 1 : k === 'data' ? new Uint8ClampedArray(4 * 4096 * 64) : brush), apply: () => brush, set: () => true });
vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => brush }) });
const plain = new THREE.MeshBasicMaterial();
const shapes = (g: THREE.Object3D) => { const l = new Map<string, number>(); for (const o of g.children) { const p = ((o as THREE.LOD).levels[0].object as THREE.Mesh).geometry.attributes; let sum = p.position.count; for (let i = 0; i < p.position.count; i += 7) sum += Math.abs(p.position.getX(i)) + p.position.getY(i) + Math.abs(p.position.getZ(i)); l.set(`${o.position.x},${o.position.z},${l.has(`${o.position.x},${o.position.z},0`) ? 1 : 0}`, sum); } return l; };

it.each(BUILT)('makes small parts near the viewer and lets go of them: $id', ({ id }) => {
  const data = mapOf(id), terrain = new Terrain(data); settle(data.world, terrain); const { parts } = finish(raiseBuildings(data.world, terrain, plain, areaBy(id).hand)), fixed = parts.group.children.length;
  // The busiest places: where houses are.
  const at = (k: number) => data.world.buildings[Math.floor(k * (data.world.buildings.length - 1))].p[0], go = ([x, z]: [number, number]) => { let n = 0; while (parts.update(x, z)) n++; return n; };
  const here = at(0.3); expect(parts.settled(...here)).toBe(false); expect(go(here)).toBeGreaterThan(5); expect(parts.settled(...here)).toBe(true);
  const first = shapes(parts.group); go([5000, 5000]); expect(parts.group.children.length).toBe(fixed);
  go(here); const again = shapes(parts.group); expect(again).toEqual(first);
  for (const o of parts.group.children.slice(fixed)) expect(Math.hypot(o.position.x - here[0], o.position.z - here[1])).toBeLessThan(MADE);
  expect(SEEN + 45 * Math.SQRT2).toBeLessThanOrEqual(MADE + 1); expect(GONE).toBeGreaterThan(MADE);
}, 60000);

it('makes the same walls whether small parts are kept or not', () => {
  const data = mapOf('kuusisaari'), terrain = new Terrain(data), run = (keep: boolean) => { const town = new Town(data.world.buildings, terrain), m = new Mesher(); m.fine = new (class extends Mesher { vertex(...a: Parameters<Mesher['vertex']>) { if (keep) super.vertex(...a); } })(); for (const b of data.world.buildings.slice(0, 150)) addBuilding(m, b, terrain, true, town); return m; };
  const a = run(true), b = run(false); expect(b.pos.length).toBe(a.pos.length); expect(Buffer.compare(Buffer.from(a.pos.slice().buffer), Buffer.from(b.pos.slice().buffer))).toBe(0);
});

it.each(BUILT)('makes fences near the viewer and lets go of them: $id', ({ id }) => {
  const data = mapOf(id), terrain = new Terrain(data), props = new Props(data.world, terrain, new THREE.Texture(), plain, areaBy(id).hand), count = () => { let n = 0; props.group.traverse((o) => { if (o instanceof THREE.Mesh) n += o.geometry.attributes.position.count; }); return n; };
  const l = data.world.barriers.filter((b) => b.k === 'fence' || b.k === 'rail'), [x, z] = l[l.length >> 1].p[0], go = (u: number, v: number) => { while (props.fences.update(u, v)); }, none = count();
  expect(props.fences.settled(x, z)).toBe(false); go(x, z); const some = count(); expect(some).toBeGreaterThan(none + 100); expect(props.fences.settled(x, z)).toBe(true);
  go(9000, 9000); expect(count()).toBe(none); go(x, z); expect(count()).toBe(some);
}, 60000);

it('puts what is made later where its block is, though blocks never work out their places again', () => {
  const block = new THREE.Group(), holder = new THREE.Group(), near = new Nearby(100, 120, 150), piece = new THREE.Group(), post = new THREE.Mesh(new THREE.BoxGeometry(), plain); piece.add(post); post.position.set(7, 0, 3); block.position.set(-2900, 0, -2700); block.add(holder);
  block.updateMatrixWorld(true); block.updateMatrixWorld = () => {}; near.square(50, 50, holder, function* () { yield; return piece; }); while (near.update(50, 50));
  expect(new THREE.Vector3().setFromMatrixPosition(post.matrixWorld).toArray()).toEqual([-2893, 0, -2697]);
});
