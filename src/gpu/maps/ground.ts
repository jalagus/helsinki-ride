// What the shader of the ground reads besides the pictures of surfaces: `Ground` in kinds/ground.wgsl.
import * as THREE from 'three';
import { SOFT } from '../../world/groundMap';
import { LOOKS_LIKE, SURFACE_COLOURS } from '../../world/surfaces';
import { LAYER } from '../../world/textures';
import type { Go, Part } from '../part';
import { aroundOf } from './around';
import { tracksOf } from './tracks';

const HEAD = 8, made = new WeakMap<Go, GPUBuffer>();
export const groundOf = (go: Go) => made.get(go)!;

export function ground(go: Go): Part {
  const { device } = go, n = SURFACE_COLOURS.length, all = new Float32Array(HEAD + n * 8), buffer = device.createBuffer({ label: 'ground', size: all.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); made.set(go, buffer);
  SURFACE_COLOURS.forEach((c, i) => { all.set([...new THREE.Color(c).toArray(), SOFT[i]], HEAD + i * 4); all[HEAD + (n + i) * 4] = LAYER[LOOKS_LIKE[i]]; }); device.queue.writeBuffer(buffer, 0, all);
  return {
    name: 'ground', stage: 'fields',
    // Low has no relief one looks into, as `surfaces.uDeep` in Game.ts. Frames that are blended bear sharper pictures.
    run() { const [near, far] = aroundOf(go).at, { mid } = tracksOf(go); device.queue.writeBuffer(buffer, 0, new Float32Array([near.x, near.y, far.x, far.y, mid.x, mid.y, go.f.quality === 'low' ? 0 : 1, go.blends ? 0.6 : 1])); },
    dispose() { buffer.destroy(); },
  };
}
