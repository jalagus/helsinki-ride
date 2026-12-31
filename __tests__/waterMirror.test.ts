import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Boulders } from '../src/world/boulders';
import { finish } from '../src/world/parts';
import { type Flora, Plants } from '../src/world/plants';
import { readSketch } from '../src/world/sketch';
import { RoughLand } from '../src/world/sketchDraw';
import { type SurfaceUniforms, WATER } from '../src/world/surfaces';
import { inRing, type Terrain } from '../src/world/terrain';
import { VARIANTS } from '../src/world/treeModels';
import { ChosenWater, cutAt, levelAt, MIRRORED, waterInView } from '../src/world/waterMirror';

import { DRAFT } from '../src/world/crossings';
import { bytesOf } from '../tools/folder';
import { whole } from '../tools/riding';

describe('the view that water mirrors', () => {
  it('leaves out what lies under water, keeps the rest, and tells its distance', () => {
    const tan = new THREE.Vector2(0.9, 0.5), n = new THREE.Vector3(0.1, 0.97, -0.2).normalize(), high = 1.7;
    const m = new THREE.Matrix4().makePerspective(-0.09, 0.09, 0.05, -0.05, 0.1, 9000, THREE.WebGLCoordinateSystem, true), s = cutAt(m, new THREE.Vector4(n.x, n.y, n.z, -high), tan);
    expect(s).toBeGreaterThan(0);
    for (const z of [2, 8, 60, 700, 4000]) for (const x of [-0.8, 0, 0.8]) for (const y of [-0.4, 0, 0.4]) {
      const p = new THREE.Vector4(x * tan.x * z, y * tan.y * z, -z, 1), up = n.x * p.x + n.y * p.y + n.z * p.z - high, c = p.clone().applyMatrix4(m), d = c.z / c.w;
      expect(c.w).toBeCloseTo(z, 3); expect(d >= -1e-6 && d <= 1).toBe(up >= 0);
      if (up > 0.01) expect(high / ((up + high) / z - (1 - d) / s) / z).toBeCloseTo(1, 2);
    }
  });
  it('is drawn for the nearest water ahead, or not at all', () => {
    const eye = new THREE.Vector3(0, 6, 0), ahead = new THREE.Vector3(0, 0, 1), back = new THREE.Vector3(0, 0, -1), sea = (_: number, z: number) => (z > 400 ? 0.02 : null), both = (x: number, z: number) => (z > 20 && z < 40 && Math.abs(x) < 9 ? 3 : sea(x, z));
    expect(waterInView(eye, ahead, 0.7, () => null)).toBeNull();
    expect(waterInView(eye, ahead, 0.7, sea)).toBe(0.02);
    expect(waterInView(eye, back, 0.7, both)).toBeNull();
    expect(waterInView(eye, ahead, 0.7, both)).toBe(3);
  });
});

it('does not take the bank of a pond for the sea', () => {
  // Water class from 10 to 26 m, a pond at 0.67 m; the coarse map calls everything here wet.
  const at = levelAt({ surface: (x) => (x > 10 && x < 26 ? 255 : 6), pond: (x) => (x > 10 && x < 26 ? 0.67 : null) }, () => true);
  expect([at(5, 0), at(15, 0), at(28, 0)]).toEqual([null, 0.67, null]); expect(levelAt({ surface: () => 255, pond: () => null }, () => true)(0, 0)).toBe(0.02);
});

// The map of waves takes lakes for land. While it was asked first, no pond ever had a mirror of its own.
it('knows the level of every kind of water in the world', () => {
  const { terrain, blocks, world } = whole(new URL('../public/world', import.meta.url).pathname), at = levelAt(terrain, (x, z) => terrain.pond(x, z) === null), seen: string[] = [];
  for (const { area, at: [dx, dz], ponds = [] } of blocks.head.sheets) for (const kind of ['pond', 'pool', 'stream'] as const) {
    let some = 0;
    for (const q of ponds) if (q.k === kind && some < 3) {
      // Somewhere well inside it, where the world has this sheet.
      const xs = q.o.map((p) => p[0]), zs = q.o.map((p) => p[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, h = Math.max(...zs) - z0;
      for (let k = 1; k < 200; k++) { const x = x0 + w * ((k * 0.618) % 1), z = z0 + h * ((k * 0.755) % 1); if (!inRing(x, z, q.o) || q.i?.some((r) => inRing(x, z, r)) || blocks.ownerAt(x + dx, z + dz) !== area || terrain.surface(x + dx, z + dz) !== WATER) continue; expect(at(x + dx, z + dz), `${area} ${kind} ${x + dx} ${z + dz}`).toBeCloseTo(q.y, 3); seen.push(area === DRAFT ? `lake, ${kind}` : kind); some++; break; }
    }
  }
  expect(new Set(seen)).toEqual(new Set(['pond', 'pool', 'stream', 'lake, pond']));
  // The sea, and land.
  expect(at(605, -4499)).toBe(0.02); expect(at(668.59, -4442.45)).toBeNull();
  // The brook runs downhill, so it has no level, and mirrors none (`BROOK` in pond.wgsl).
  const { brook } = world as { brook?: readonly (readonly number[])[] }; for (const [x, z] of brook ?? []) expect([null, 0.02]).toContain(at(x, z));
});

it('stays with one water while the nearest changes to and fro, and fades to another', () => {
  const c = new ChosenWater(), run = (near: number | null, seconds: number) => { let least = 1; for (let t = 0; t < seconds; t += 1 / 60) least = Math.min(least, c.see(near, 9, 1 / 60, false).share); return least; };
  c.see(1.85, 9, 1 / 60, true); expect([c.level, c.share]).toEqual([1.85, 1]);
  for (let k = 0; k < 20; k++) { run(0.02, 0.2); run(1.85, 0.05); } expect([c.level, c.share]).toEqual([1.85, 1]);
  // Never at once from one to the other.
  const was = c.share; let last = c.level; for (let t = 0; t < 3; t += 1 / 60) { const s = c.share; c.see(0.02, 9, 1 / 60, false); if (c.level !== last) { expect(s).toBeLessThan(0.05); expect(c.share).toBeLessThan(0.05); last = c.level; } else expect(Math.abs(c.share - s)).toBeLessThan(0.05); }
  expect(was).toBe(1); expect([c.level, c.share]).toEqual([0.02, 1]);
  run(null, 2); expect([c.level, c.share]).toEqual([null, 0]); expect(c.see(0.5, 9, 1 / 60, true).share).toBe(1);
  // Never drawn from below the water it is for.
  c.see(10.19, 12, 1 / 60, true); c.see(0.02, 10.2, 1 / 60, false); expect([c.level, c.share]).toEqual([0.02, 0]);
});

// These hang beside the blocks, not in them, and have to join the view from below themselves: once they did not, and no water mirrored a tree.
describe('water mirrors what hangs beside the blocks', () => {
  const layer = new THREE.Layers(); layer.set(MIRRORED);
  const seen = (g: THREE.Object3D) => { const all: THREE.Mesh[] = []; g.traverse((o) => { if (o instanceof THREE.Mesh) all.push(o); }); return { all, out: all.filter((m) => !m.layers.test(layer)) }; };
  const flat = { surface: () => 8, ground: () => 0 } as unknown as Terrain;

  it('trees, bushes and hedges, by their pictures alone', () => {
    const models = VARIANTS.flatMap(([, n]) => Array.from({ length: n }, () => new THREE.BoxGeometry())), none = models.map(() => null);
    const plants = new Plants(null, flat, {} as SurfaceUniforms, { models, fine: models, leaves: none, halves: none, grown: none, texture: new THREE.Texture(), facing: new THREE.Texture(), pictures: [new THREE.Texture(), new THREE.Texture()] } as unknown as Flora);
    finish(plants.add('a block', { trees: [[5, 5, 'birch', 12, 3], [300, 5, 'pine', 15, 3], [9, 5, 'bush', 2, 1]], barriers: [{ k: 'hedge', p: [[0, 0], [8, 0]] }] } as unknown as Parameters<Plants['add']>[1], flat));
    const { all, out } = seen(plants.group); expect(all.reduce((n, m) => n + (m as THREE.InstancedMesh).count, 0)).toBeGreaterThan(8); expect(out).toEqual([]);
    // Models close by are not drawn there: they would stand in their own pictures.
    while (plants.woods.update(0, 0)); expect(seen(plants.group).out.length).toBeGreaterThan(0);
  });
  it('stones and the rough world', () => {
    const stones = seen(new Boulders([{ x: 0, z: 0, r: 1, turn: 0, shape: 0 }], flat, new THREE.MeshBasicMaterial()).group); expect(stones.all.length).toBeGreaterThan(0); expect(stones.out).toEqual([]);
    const rough = seen(new RoughLand(readSketch(bytesOf(new URL('../public/world/sketch.bin.gz', import.meta.url).pathname)), new THREE.Texture(), () => false).group); expect(rough.all.length).toBeGreaterThan(0); expect(rough.out).toEqual([]);
  });
});
