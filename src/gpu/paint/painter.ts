// Pictures painted on the card at start, once: surfaces with real relief, the larger relief under them, billows for the clouds, trees as seen from far off. The programs are in the
// files beside this one. All of them keep to the floor of WebGPU. Seeds and noise are those of src/world/textures.ts: the ground looks the same as there.
import * as THREE from 'three';
import { LAYERS } from '../../world/textures';
import { CELL, DEEP, FRAME, VIEWS } from '../../world/plants';
import { SIZE } from '../../world/foliage';
import type { Pictures } from '../core/pictures';
import { program } from '../core/shader';

/** Metres covered by one repeat of the larger relief. */
export const LUMP_SPAN = 8;
/** Colour (as square roots; alpha is height) and relief (direction, roughness, openness), a layer for each of `LAYERS`; four layers of larger relief (slope, height in metres, hollow). */
export interface Surfaces { colour: GPUTexture; relief: GPUTexture; lumps: GPUTexture }

/** How often a small block has to be repeated, in bytes, for numbers of many draws in one buffer. */
const STEP = 256;
type Numbers = { layer: number; span: readonly [number, number]; depth: number };

export class Painter {
  private made: GPUTexture[] = [];
  constructor(private device: GPUDevice, private pictures: Pictures) {}

  /** Paint all surfaces, a layer at a time: on a weak card a single long order would freeze the screen, or the browser would call the card lost. */
  *surfaces(size = 1024): Generator<void, Surfaces> {
    const { device } = this, spans = Object.values(LAYERS), count = spans.length, levels = Math.log2(size) + 1;
    const array = (label: string, format: GPUTextureFormat, n: number) => device.createTexture({ label, format, size: [size, size, n], mipLevelCount: levels, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const colour = array('surfaces', 'rgba8unorm', count), relief = array('relief', 'rgba8unorm', count), lumps = array('lumps', 'rgba16float', 4);
    const heights = this.draft(size, 'r32float'), roughs = this.draft(size, 'r8unorm'), paint = this.pass('surface', ['rgba8unorm', 'r32float', 'r8unorm']), fine = this.pass('relief', ['rgba8unorm']);
    const own = this.numbers(size, spans.map(([w, h, depth], layer) => ({ layer, span: [w, h], depth })));
    for (let i = 0; i < count; i++) {
      const e = device.createCommandEncoder(); paint(e, [layer(colour, i), heights.createView(), roughs.createView()], own, i); fine(e, [layer(relief, i)], own, i, [heights, roughs]); device.queue.submit([e.finish()]); yield;
    }
    const shapes = this.draft(size, 'rg32float'), shape = this.pass('lumps', ['rg32float']), slope = this.pass('slope', ['rgba16float']), wide = this.numbers(size, [0, 1, 2, 3].map((l) => ({ layer: l, span: [LUMP_SPAN, LUMP_SPAN], depth: 0 })));
    for (let i = 0; i < 4; i++) { const e = device.createCommandEncoder(); shape(e, [shapes.createView()], wide, i); slope(e, [layer(lumps, i)], wide, i, [shapes]); device.queue.submit([e.finish()]); yield; }
    for (const t of [colour, relief, lumps]) { this.pictures.halve(t); yield; }
    for (const t of [heights, roughs, shapes]) t.destroy(); own.destroy(); wide.destroy(); this.made.push(colour, relief, lumps); return { colour, relief, lumps };
  }

  /** The same without its finest copy: whatever is seen from a little further away stays exactly as it was. */
  smaller(t: GPUTexture): GPUTexture {
    const { label, format, width, height, depthOrArrayLayers: n, mipLevelCount: levels } = t, small = this.device.createTexture({ label, format, size: [width >> 1, height >> 1, n], mipLevelCount: levels - 1, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    const e = this.device.createCommandEncoder({ label: 'smaller' }); for (let i = 1; i < levels; i++) e.copyTextureToTexture({ texture: t, mipLevel: i }, { texture: small, mipLevel: i - 1 }, [Math.max(1, width >> i), Math.max(1, height >> i), n]);
    this.device.queue.submit([e.finish()]); this.made.push(small); return small;
  }
  /** What was painted here goes to whoever gives it back. */
  leave(t: GPUTexture) { this.made = this.made.filter((q) => q !== t); return t; }

  /** The block of billows, `n` points each way. */
  *clouds(n = 128): Generator<void, GPUTexture> {
    const t = this.device.createTexture({ label: 'billows', format: 'rgba8unorm', dimension: '3d', size: [n, n, n], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const slice = this.pass('clouds', ['rgba8unorm']), own = this.numbers(n, Array.from({ length: n }, (_, l) => ({ layer: l, span: [1, 1], depth: 0 })));
    for (let i = 0; i < n; i += 16) { const e = this.device.createCommandEncoder(); for (let k = i; k < Math.min(n, i + 16); k++) slice(e, [t.createView()], own, k, [], k); this.device.queue.submit([e.finish()]); yield; }
    own.destroy(); this.made.push(t); return t;
  }

  /**
   * Pictures of trees from four sides, a layer for each model, the views above one another: colour (square roots; alpha 1 where something is), and facing (across, up, the nearest and the
   * farthest leaf). `even`: what the leaves are multiplied by, `map`: the strip of leaves. The models have to have their numbers still.
   */
  *trees(models: readonly THREE.BufferGeometry[], even: readonly number[], map: GPUTexture): Generator<void, { colour: GPUTexture; facing: GPUTexture }> {
    const { device } = this, large = CELL * 2, module = program(device, 'paint/trees.wgsl'), levels = Math.floor(Math.log2(CELL * VIEWS)) + 1, usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT;
    const sheet = (label: string) => device.createTexture({ label, format: 'rgba8unorm', size: [CELL, CELL * VIEWS, models.length], mipLevelCount: levels, usage: usage | GPUTextureUsage.COPY_SRC }), out = [sheet('far trees'), sheet('far trees, facing')];
    const draft = (format: GPUTextureFormat, sampleCount = 1) => device.createTexture({ label: 'draft', format, sampleCount, size: [large, large], usage }), many = draft('rgba8unorm', 4), deep4 = draft('depth32float', 4), seen = draft('rgba8unorm'), plain = draft('rgba8unorm'), deep = draft('depth32float'), rear = draft('r8unorm');
    const form = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: 3, buffer: {} }, { binding: 1, visibility: 2, texture: {} }, { binding: 2, visibility: 2, sampler: {} }] }), layout = device.createPipelineLayout({ bindGroupLayouts: [form] });
    const buffers: GPUVertexBufferLayout[] = [{ arrayStride: 64, attributes: [[0, 3], [12, 3], [24, 2], [32, 4], [48, 4]].map(([offset, n], shaderLocation) => ({ shaderLocation, offset, format: `float32x${n}` as GPUVertexFormat })) }], less = { format: 'depth32float' as const, depthWriteEnabled: true, depthCompare: 'less-equal' as const };
    const pipe = (entryPoint: string, format: GPUTextureFormat, count: number, depthStencil?: GPUDepthStencilState, blend?: GPUBlendState) => device.createRenderPipeline({ label: entryPoint, layout, vertex: { module, entryPoint: 'corner', buffers }, fragment: { module, entryPoint, targets: [{ format, blend }] }, multisample: { count }, depthStencil });
    const least = { operation: 'min' as const, srcFactor: 'one' as const, dstFactor: 'one' as const }, colours = pipe('colours', 'rgba8unorm', 4, less), facings = pipe('facings', 'rgba8unorm', 1, less), behind = pipe('behind', 'r8unorm', 1, undefined, { color: least, alpha: least });
    const smaller = ['halved', 'joined'].map((entryPoint) => device.createRenderPipeline({ label: entryPoint, layout: 'auto', vertex: { module, entryPoint: 'all' }, fragment: { module, entryPoint, targets: [{ format: 'rgba8unorm' }] } }));
    const by = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8, addressModeV: 'repeat' }), own = device.createBuffer({ label: 'views', size: STEP * VIEWS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    for (const [i, g] of models.entries()) {
      const { position: p, normal: n, uv, color: c, aSoft: soft, aBark: bark } = g.attributes, data = new Float32Array(p.count * 16); for (let k = 0; k < p.count; k++) data.set([p.getX(k), p.getY(k), p.getZ(k), n.getX(k), n.getY(k), n.getZ(k), uv.getX(k), uv.getY(k), c.getX(k), c.getY(k), c.getZ(k), soft.getX(k), bark ? bark.getY(k) : 0, bark ? bark.getZ(k) : 0, bark ? bark.getW(k) : 0, 0], k * 16);
      const corners = device.createBuffer({ label: 'tree', size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(corners, 0, data); const order = g.index && Uint32Array.from(g.index.array), list = order && device.createBuffer({ label: 'tree', size: order.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST }); if (list) device.queue.writeBuffer(list, 0, order);
      const first = g.drawRange.start, count = Math.min(g.drawRange.count, (g.index ?? p).count - first), numbers = new Float32Array((STEP / 4) * VIEWS); for (let v = 0; v < VIEWS; v++) { const a = (-v * Math.PI) / VIEWS; numbers.set([Math.cos(a), Math.sin(a), even[i], FRAME, DEEP, SIZE], (v * STEP) / 4); } device.queue.writeBuffer(own, 0, numbers);
      const e = device.createCommandEncoder(); for (let v = 0; v < VIEWS; v++) {
        const group = device.createBindGroup({ layout: form, entries: [{ binding: 0, resource: { buffer: own, offset: v * STEP, size: 32 } }, { binding: 1, resource: map.createView() }, { binding: 2, resource: by }] });
        const draw = (with_: GPURenderPipeline, to: GPURenderPassColorAttachment, depth?: GPUTexture) => { const q = e.beginRenderPass({ colorAttachments: [to], depthStencilAttachment: depth && { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' } }); q.setPipeline(with_); q.setBindGroup(0, group); q.setVertexBuffer(0, corners); if (list) { q.setIndexBuffer(list, 'uint32'); q.drawIndexed(count, 1, first); } else q.draw(count, 1, first); q.end(); };
        draw(colours, { view: many.createView(), resolveTarget: seen.createView(), loadOp: 'clear', storeOp: 'discard' }, deep4); draw(facings, { view: plain.createView(), loadOp: 'clear', storeOp: 'store' }, deep); draw(behind, { view: rear.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [1, 1, 1, 1] });
        for (const [k, from] of [[seen], [plain, rear]].entries()) {
          const q = e.beginRenderPass({ colorAttachments: [{ view: layer(out[k], i), loadOp: v ? 'load' : 'clear', storeOp: 'store' }] }); q.setViewport(0, CELL * v, CELL, CELL, 0, 1); q.setScissorRect(0, CELL * v, CELL, CELL); q.setPipeline(smaller[k]);
          q.setBindGroup(0, device.createBindGroup({ layout: smaller[k].getBindGroupLayout(0), entries: from.map((t, b) => ({ binding: 3 + b, resource: t.createView() })) })); q.draw(3); q.end();
        }
      } device.queue.submit([e.finish()]); corners.destroy(); list?.destroy(); yield;
    }
    for (const t of out) { this.pictures.halve(t); yield; } for (const t of [many, deep4, seen, plain, deep, rear]) t.destroy(); own.destroy(); this.made.push(...out); return { colour: out[0], facing: out[1] };
  }

  private draft(size: number, format: GPUTextureFormat) { return this.device.createTexture({ label: 'draft', format, size: [size, size], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT }); }

  /** `Painting` in lib/painting.wgsl, once for each layer. */
  private numbers(size: number, all: Numbers[]) {
    const data = new ArrayBuffer(all.length * STEP), f = new Float32Array(data), whole = new Int32Array(data);
    all.forEach(({ layer: l, span, depth }, i) => { const at = (i * STEP) / 4; f.set([...span, depth, size], at); whole[at + 4] = l; });
    const b = this.device.createBuffer({ label: 'painting', size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.device.queue.writeBuffer(b, 0, data); return b;
  }

  /** A program of this folder that covers whole pictures. `reads` are drafts, looked up point by point. */
  private pass(name: string, formats: GPUTextureFormat[]) {
    const module = program(this.device, `paint/${name}.wgsl`), pipe = this.device.createRenderPipeline({ label: name, layout: 'auto', vertex: { module }, fragment: { module, targets: formats.map((format) => ({ format })) } }), form = pipe.getBindGroupLayout(0);
    return (e: GPUCommandEncoder, to: GPUTextureView[], own: GPUBuffer, i: number, reads: GPUTexture[] = [], depthSlice?: number) => {
      const p = e.beginRenderPass({ colorAttachments: to.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', depthSlice })) });
      p.setPipeline(pipe); p.setBindGroup(0, this.device.createBindGroup({ layout: form, entries: [{ binding: 0, resource: { buffer: own, offset: i * STEP, size: 32 } }, ...reads.map((t, k) => ({ binding: k + 1, resource: t.createView() }))] })); p.draw(3); p.end();
    };
  }

  dispose() { for (const t of this.made) t.destroy(); this.made.length = 0; }
}

const layer = (t: GPUTexture, i: number) => t.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1, baseMipLevel: 0, mipLevelCount: 1 });
