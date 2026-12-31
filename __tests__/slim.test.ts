// What keeps the page from holding everything twice.
import * as THREE from 'three';
import { Boulders, stone } from '../src/world/boulders';
import { boreOf, BORES } from '../src/world/lamplight';
import { packed, slim } from '../src/world/slim';
import { REACH } from '../src/world/stream';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

/** What the graphics card does with a shape: take its numbers and say so. */
const upload = (g: THREE.BufferGeometry) => { for (const a of [...Object.values(g.attributes), g.index]) if (a) (a instanceof THREE.InterleavedBufferAttribute ? a.data : (a as THREE.BufferAttribute)).onUploadCallback(); };
const held = (g: THREE.BufferGeometry) => [...Object.values(g.attributes), g.index].reduce((n, a) => n + (a ? (a instanceof THREE.InterleavedBufferAttribute ? a.data : a).array.byteLength : 0), 0);

describe('shapes that never change', () => {
  it('leave the memory of the page once they are on the graphics card', () => {
    const g = new THREE.SphereGeometry(2, 64, 48), group = new THREE.Group().add(new THREE.Mesh(g)); slim(group);
    expect(held(g)).toBeGreaterThan(50_000); upload(g); expect(held(g)).toBe(0);
    expect(g.boundingSphere!.radius).toBeCloseTo(2, 3); expect(g.boundingBox!.max.y).toBeCloseTo(2, 3); expect(g.attributes.position.count).toBe(65 * 49);
  });
  it('keep them if they are written to again', () => {
    const g = new THREE.SphereGeometry(2, 64, 48); (g.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage); slim(new THREE.Mesh(g)); upload(g); expect(held(g)).toBeGreaterThan(50_000);
  });
  it('are packed without changing what they say', () => {
    const n = packed('normal', new THREE.Float32BufferAttribute([0.6, -0.8, 0, 0, 1, 0], 3))!, c = packed('aClass', new THREE.BufferAttribute(new Uint8Array([3, 9, 12]), 1))!;
    expect(n.itemSize).toBe(3); expect(n.data.array.byteLength).toBe(16); expect(n.getX(0)).toBeCloseTo(0.6, 4); expect(n.getY(0)).toBeCloseTo(-0.8, 4); expect(n.getY(1)).toBeCloseTo(1, 4);
    expect([0, 1, 2].map((i) => c.getX(i))).toEqual([3, 9, 12]); expect(packed('aStuff', new THREE.Float32BufferAttribute([5, 0, 0], 3))).toBeNull();
  });
});

describe('boulders', () => {
  it('wear fewer triangles the further away they are, and cast less', () => {
    const flat = { surface: () => 8, ground: () => 0 } as unknown as Terrain, list = Array.from({ length: 400 }, (_, i) => ({ x: (i % 20) * 12 - 120, z: Math.floor(i / 20) * 12 - 120, r: 0.2 + (i % 7) * 0.15, turn: 0, shape: i % 14 })), b = new Boulders(list, flat, new THREE.MeshBasicMaterial()), meshes = b.group.children as THREE.InstancedMesh[];
    const drawn = () => meshes.reduce((n, m) => n + m.count, 0), triangles = () => meshes.reduce((n, m) => n + (m.count * m.geometry.index!.count) / 3, 0);
    b.reach = 1000; b.update(0, 0); expect(drawn()).toBeGreaterThan(395); const near = triangles();
    b.update(400, 0); expect(triangles()).toBeLessThan(near); b.reach = 50; b.update(0, 0); expect(drawn()).toBeLessThan(80);
    // Coarse and fine stones have the same outline, more or less.
    for (const v of [0, 7]) { const size = (d: number) => { const g = stone(v, d); g.computeBoundingBox(); return g.boundingBox!.getSize(new THREE.Vector3()); }; expect(size(3).distanceTo(size(11))).toBeLessThan(0.15); }
  });
});

describe.each(BUILT.map((a) => a.id))('the ground of %s', (id) => {
  const map = mapOf(id), { world } = map;
  it('has room in the shaders for every underpass drawn at once, wherever the viewer is', () => {
    const under = world.under ?? [], { half } = world; let most = 0;
    for (let x = -half; x <= half; x += 50) for (let z = -half; z <= half; z += 50) most = Math.max(most, under.filter(({ a }) => Math.hypot(a[0] - x, a[1] - z) < REACH).length);
    expect(most).toBeLessThanOrEqual(BORES);
  });
  it('gives each underpass its own numbers, also those past the room in the shaders', () => {
    const { bores } = new Terrain(map); expect(bores.length).toBe((world.under ?? []).length);
    for (const b of bores) { const [at, size] = boreOf(b); expect([at.x, at.y]).toEqual([b.u.a[0], b.u.a[1]]); expect(size.x).toBeGreaterThan(1); }
  });
});
