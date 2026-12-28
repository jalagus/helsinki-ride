// People, cars and birds look the same in every area, so their shapes are on the graphics card once, and stay there when one of the areas goes.
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { letGo } from '../src/game/letGo';
import type { Land } from '../src/game/land';
import { Life } from '../src/game/life';
import { ParkedCars } from '../src/world/cars';
import { Obstacles } from '../src/world/obstacles';
import { settle } from '../src/world/props';
import { shared } from '../src/world/shared';
import { Terrain } from '../src/world/terrain';
import type { AreaId } from '../src/world/crossings';
import { mapOf } from './maps';

const area = (id: AreaId) => { const { world, ...rest } = mapOf(id), terrain = new Terrain({ world, ...rest }); settle(world, terrain); const life = new Life(world, terrain, new Obstacles(world, [], terrain.bores, terrain.perch)), parked = new ParkedCars(world, terrain), scene = new THREE.Scene(); scene.add(life.group, parked.set.group); return { life, parked, scene }; };
const lists = (o: THREE.Object3D) => { const all = new Set<object>(); o.traverse((m) => { if (m instanceof THREE.Mesh) for (const a of [...Object.values((m.geometry as THREE.BufferGeometry).attributes), m.geometry.index]) if (a) all.add(a); }); return all; };
const size = (l: Iterable<object>) => [...l].reduce((n, a) => n + (a as THREE.BufferAttribute).array.byteLength, 0) / 1e6;

it('holds the shapes of everyone once for all areas', () => {
  const a = area('kuusisaari'), b = area('munkkiniemi'), one = lists(a.scene), two = lists(b.scene), own = [...two].filter((l) => !one.has(l));
  expect(size(two)).toBeGreaterThan(100); expect(size(own)).toBeLessThan(12);
  // What the renderer does when a shape is given back: all its lists go.
  const gone = new Set<object>(), watch = new Set<THREE.BufferGeometry>(); for (const s of [a.scene, b.scene]) s.traverse((m) => { if (m instanceof THREE.Mesh) watch.add(m.geometry); });
  for (const g of watch) g.addEventListener('dispose', () => { for (const l of [...Object.values(g.attributes), g.index]) if (l) gone.add(l); });
  letGo(b as unknown as Land, { properties: { get: () => ({}) } } as unknown as THREE.WebGLRenderer);
  expect([...one].filter((l) => gone.has(l))).toEqual([]);
  // What was its own has gone, but for what is marked.
  expect(own.filter((l) => !gone.has(l) && !shared.has(l))).toEqual([]);
}, 60000);
