// What the shaders of trees read besides the pictures of surfaces: `Woods` in woods.wgsl, the leaves painted by src/world/foliage.ts, and the pictures of trees far off, which are painted here once the trees are grown.
import * as THREE from 'three';
import { alone } from '../core/alone';
import { Plants } from '../../world/plants';
import { woodsOf } from '../adapter';
import { Painter } from '../paint/painter';
import type { Go, Part } from '../part';

interface Far { colour: GPUTexture; facing: GPUTexture }
interface Held { how: GPUBuffer; far: Far | null; /** Numbers of models by the shape they came with, which itself is emptied. */ kept: Map<THREE.BufferGeometry, THREE.BufferGeometry> | null }
const made = new WeakMap<Go, Held>();
export const woodsBuffer = (go: Go) => made.get(go)!.how;
/** Trees from all sides; null until they are painted. */
export const farTrees = (go: Go) => made.get(go)!.far;
/** Which way the leaves on their pictures are turned; null before there are plants. */
export const facingOf = (go: Go) => (go.f.plants ? go.pictures.of(woodsOf(go.f.plants).flora.facing) : null);

/** Hears of each shape before its numbers leave the page, and keeps those of trees until they are painted. */
export function keepTree(go: Go, g: THREE.BufferGeometry) {
  const { kept } = made.get(go)!, a = g.attributes; if (!kept || !a.aSoft || !a.color || a.aRows || kept.has(g) || !a.position.count) return; const copy = new THREE.BufferGeometry(); if (g.index) copy.setIndex(new THREE.BufferAttribute(g.index.array, 1));
  // Lists that are already packed are read through what holds them now: that is emptied in place.
  for (const n of ['position', 'normal', 'uv', 'color', 'aSoft', 'aBark']) { const l = a[n] as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined; if (!l) continue; copy.setAttribute(n, 'data' in l ? new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(l.data.array, l.data.stride), l.itemSize, l.offset, l.normalized) : new THREE.BufferAttribute(l.array, l.itemSize, l.normalized)); }
  // Low and Medium draw a smaller part of the same tree, chosen only later.
  kept.set(g, copy); go.shapes.spare.set(g, copy);
}

export function woods(go: Go): Part {
  const { device } = go, how = device.createBuffer({ label: 'woods', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), held: Held = { how, far: null, kept: new Map() }, painter = new Painter(device, go.pictures); made.set(go, held); let work: Generator<void, Far> | null = null;
  const begin = (p: Plants) => {
    const { flora } = woodsOf(p), map = go.pictures.of(flora.texture), { kept } = held; if (!map || !kept) return null;
    const models = flora.models.map((g, i) => { const m = kept.get(g) ?? g, parts = flora.grown[i]?.parts.full; if (parts) m.setDrawRange(...parts); return m; }); for (const g of kept.keys()) if (!flora.models.includes(g)) go.shapes.spare.delete(g); held.kept = null; return painter.trees(models, models.map((_, i) => Plants.even(i)), map);
  };
  return {
    name: 'woods', stage: 'fields',
    run() {
      const p = go.f.plants; if (p && !held.far) { work ??= begin(p); for (const until = performance.now() + 8; work && performance.now() < until;) { const s = work.next(); if (s.done) { held.far = s.value; work = null; if (alone) { const leaves = woodsOf(p).flora.texture as THREE.DataTexture; leaves.image = { ...leaves.image, data: null! }; } /* 34 MB, on the card by now */ } } }
      // `deep` and `fine` as in maps/ground.ts.
      device.queue.writeBuffer(how, 0, new Float32Array([p?.room.value ?? 1, p ? woodsOf(p).steps.value : 6, go.f.quality === 'low' ? 0 : 1, go.blends ? 0.6 : 1]));
    },
    dispose() { how.destroy(); painter.dispose(); },
  };
}
