// What light needs to know of the world, in one group for the light pass, glass and the sea: lib/lights.wgsl.
import * as THREE from 'three';
import { type Bore4, BORES } from '../world/lamplight';
import { GLOSS, glossHalf } from './gloss';
import { CARS, headlampsOf } from './headlamps';
import { lampsOf } from './maps/lamps';
import { flowOf } from './maps/flow';
import { openOf } from './maps/open';
import type { Go } from './part';
import { RINGS, type Rings } from './rings';
import { skyOf } from './sky/part';

/** Numbers of `Lamps` in lib/lamps.wgsl. */
const LAMPS = 12 + BORES * 8 + CARS * 8;

export class Lights {
  readonly layout: GPUBindGroupLayout; private rings: GPUBuffer; private map: GPUTexture | null = null; private by: GPUSampler; private gloss: GPUTexture; private none: GPUBuffer; private lamps: GPUBuffer; private bores: readonly Bore4[] = []; private own = new Float32Array(LAMPS); private at = new THREE.Vector3(); private to = new THREE.Vector3();
  constructor(private go: Go) {
    const { device } = go, F = GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE, on = (binding: number, what: Partial<GPUBindGroupLayoutEntry>): GPUBindGroupLayoutEntry => ({ binding, visibility: F, ...what }); this.layout = device.createBindGroupLayout({ label: 'lights', entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { hasDynamicOffset: true, minBindingSize: 16 } }, on(1, { buffer: {} }), on(2, { texture: { sampleType: 'depth', viewDimension: '2d-array' } }), on(3, { sampler: { type: 'comparison' } }), on(4, { buffer: {} }), on(5, { texture: {} }), on(6, { texture: {} }), on(7, { sampler: {} }), on(8, { texture: { viewDimension: 'cube' } }), on(9, { texture: {} }),
      on(10, { buffer: {} }), on(11, { texture: { viewDimension: '2d-array' } }), on(12, { texture: {} }), on(13, { texture: { viewDimension: '3d' } }), on(14, { sampler: {} }), on(15, { texture: {} }), on(16, { buffer: {} }), on(17, { texture: {} }),
    ] });
    this.rings = device.createBuffer({ label: 'rings', size: RINGS * 96 + 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.none = device.createBuffer({ label: 'none', size: 16, usage: GPUBufferUsage.UNIFORM });
    this.by = device.createSampler({ label: 'rings', compare: 'greater-equal', minFilter: 'linear', magFilter: 'linear' }); this.gloss = device.createTexture({ label: 'gloss', size: [GLOSS, GLOSS], format: 'rg16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.lamps = device.createBuffer({ label: 'lamps', size: LAMPS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); go.told.hear({ bores: (list) => { this.bores = list; } });
    device.queue.writeTexture({ texture: this.gloss }, glossHalf(), { bytesPerRow: GLOSS * 4 }, [GLOSS, GLOSS]);
  }
  /** One layer a ring; made anew when the quality changes. */
  ring(i: number, pixels: number) {
    if (this.map?.width !== pixels) { this.map?.destroy(); this.map = this.go.device.createTexture({ label: 'sun shadows', size: [pixels, pixels, RINGS], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }); }
    return this.go.view(this.map, { dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });
  }
  send(r: Rings) {
    const { go, own, at, to } = this, { queue } = go.device, { headlight: h, camera } = go.f, m = lampsOf(go); queue.writeBuffer(this.rings, 0, r.numbers);
    to.copy(h.to).sub(h.at).normalize(); at.copy(h.at).sub(camera.getWorldPosition(this.eye)); own.fill(0); own.set([...m.mid, m.half, 0, at.x, at.y, at.z, h.power, to.x, to.y, to.z, 0]);
    for (let i = 0; i < Math.min(BORES, this.bores.length); i++) { const [a, b] = this.bores[i]; own.set([a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w], 12 + i * 8); } own.set(headlampsOf(go).numbers, 12 + BORES * 8); queue.writeBuffer(this.lamps, 0, own);
  }
  private eye = new THREE.Vector3();
  /** `own`: the small numbers of whoever draws, at binding 0 with an offset of its own; none for those who read light only. `past`: where the picture before lies; haze puts the new one into `hazed` and it is `hazedWas` from then on. */
  group(own?: GPUBuffer, past: 'hazed' | 'hazedWas' = 'hazed') { const { go } = this, s = skyOf(go), o = openOf(go), f = flowOf(go); return go.group(this.layout, [{ buffer: own ?? this.none, size: 16 }, this.rings, go.view(this.map!, { dimension: '2d-array' }), this.by, s.numbers, s.panorama, s.aurora, s.by, s.shine, go.view(this.gloss), f.numbers, go.view(o.view, { dimension: '2d-array' }), go.view(o.land), go.view(f.block), go.smooth, go.view(lampsOf(go).map), this.lamps, go.view(past)]); }
  dispose() { this.map?.destroy(); this.gloss.destroy(); this.rings.destroy(); this.none.destroy(); this.lamps.destroy(); }
}
const made = new WeakMap<Go, Lights>();
export function lightsOf(go: Go): Lights { let l = made.get(go); if (!l) made.set(go, l = new Lights(go)); return l; }
