// Three's pictures (painted on a canvas, or lists of numbers) as textures of the card, with smaller copies of themselves.
import * as THREE from 'three';
import { alone } from './alone';

const HALVE = `@group(0) @binding(0) var map: texture_2d<f32>; @group(0) @binding(1) var by: sampler;
struct V { @builtin(position) at: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let p = vec2f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1)); return V(vec4f(p, 0.0, 1.0), vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5)); }
@fragment fn fs(v: V) -> @location(0) vec4f { return textureSample(map, by, v.uv); }`;

export class Pictures {
  private made = new WeakMap<THREE.Texture, { t: GPUTexture; version: number }>(); private halvers = new Map<GPUTextureFormat, GPURenderPipeline>(); private module: GPUShaderModule; private by: GPUSampler;
  readonly white: GPUTexture; private offs = new Set<() => void>();
  constructor(private device: GPUDevice) {
    this.module = device.createShaderModule({ label: 'halve', code: HALVE }); this.by = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    this.white = this.numbers(new Uint8Array([255, 255, 255, 255]), 1, 1, 'rgba8unorm');
  }
  /** A texture from plain numbers, first row first. */
  numbers(data: ArrayBufferView, w: number, h: number, format: GPUTextureFormat, smaller = false, layers = 1) {
    const levels = smaller ? 32 - Math.clz32(Math.max(w, h)) : 1, t = this.device.createTexture({ size: [w, h, layers], format, mipLevelCount: levels, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | (smaller ? GPUTextureUsage.RENDER_ATTACHMENT : 0) });
    this.device.queue.writeTexture({ texture: t }, data as BufferSource, { bytesPerRow: data.byteLength / h / layers, rowsPerImage: h }, [w, h, layers]); if (smaller) this.halve(t); return t;
  }
  /** The same picture as Three has. Null while it is not painted yet. */
  of(p: THREE.Texture): GPUTexture | null {
    const had = this.made.get(p); if (had && had.version === p.version) return had.t;
    const img = p.image as { data?: ArrayBufferView; width: number; height: number } | HTMLCanvasElement | null; if (!img?.width) return null;
    const colour = p.colorSpace === THREE.SRGBColorSpace, format = (p.format === THREE.RedFormat ? 'r8unorm' : `rgba8unorm${colour ? '-srgb' : ''}`) as GPUTextureFormat; let t: GPUTexture;
    // Small maps that change all the time stay where they are.
    if (had && 'data' in img && img.data && had.t.mipLevelCount === 1 && had.t.width === img.width && had.t.height === img.height) { this.device.queue.writeTexture({ texture: had.t }, img.data as BufferSource, { bytesPerRow: img.data.byteLength / img.height }, [img.width, img.height]); had.version = p.version; return had.t; }
    if ('data' in img) { if (!img.data) return had?.t ?? null; t = this.numbers(img.data, img.width, img.height, p.type === THREE.FloatType ? 'rgba32float' : p.type === THREE.HalfFloatType ? 'rgba16float' : format, p.type === THREE.UnsignedByteType && p.minFilter === THREE.LinearMipmapLinearFilter, (img as { depth?: number }).depth ?? 1); }
    else {
      const c = img as HTMLCanvasElement; t = this.device.createTexture({ size: [c.width, c.height], format, mipLevelCount: 32 - Math.clz32(Math.max(c.width, c.height)), usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
      // Its first row lies where Three has it, at the foot: places on it are the same numbers for both.
      this.device.queue.copyExternalImageToTexture({ source: c, flipY: p.flipY }, { texture: t }, [c.width, c.height]); this.halve(t);
    }
    if (!had) { const off = () => { p.removeEventListener('dispose', off); this.offs.delete(off); this.made.get(p)?.t.destroy(); this.made.delete(p); }; p.addEventListener('dispose', off); this.offs.add(off); } else had.t.destroy();
    // As WebGL does: whoever painted it may now let go of its numbers.
    this.made.set(p, { t, version: p.version }); if (alone) p.onUpdate?.(p); return t;
  }
  halve(t: GPUTexture) {
    let pipe = this.halvers.get(t.format); if (!pipe) this.halvers.set(t.format, pipe = this.device.createRenderPipeline({ layout: 'auto', vertex: { module: this.module }, fragment: { module: this.module, targets: [{ format: t.format }] } }));
    const e = this.device.createCommandEncoder(); for (let k = 0; k < t.depthOrArrayLayers; k++) for (let i = 1; i < t.mipLevelCount; i++) {
      const at = (level: number) => t.createView({ dimension: '2d', baseMipLevel: level, mipLevelCount: 1, baseArrayLayer: k, arrayLayerCount: 1 }), p = e.beginRenderPass({ colorAttachments: [{ view: at(i), loadOp: 'clear', storeOp: 'store' }] });
      p.setPipeline(pipe); p.setBindGroup(0, this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: at(i - 1) }, { binding: 1, resource: this.by }] })); p.draw(3); p.end();
    } this.device.queue.submit([e.finish()]);
  }
  dispose() { for (const off of [...this.offs]) off(); this.white.destroy(); }
}
