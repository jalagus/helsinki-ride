// The water among the parts of the renderer: waves and what the water is told, its mirror image, and the sea itself.
import * as THREE from 'three';
import { ALL, type Shelter, SIZE, SQUARES, TRAINS, WIND } from '../../world/waves';
import { program } from '../core/shader';
import type { KindShader } from '../kinds/table';
import { DEPTH, LIT } from '../matter';
import type { Go, Part } from '../part';
import { noiseOf } from '../passes/paint';
import { wants } from '../picture/part';
import { shotsOf } from '../picture/shot';
import { skyOf } from '../sky/part';

const LEVELS = Math.log2(SIZE) + 1, WAKES = 10, FOWLS = 14, NUMBERS = 12 + WAKES * 16 + FOWLS * 8;
const ARRAY = { dimension: '2d-array' } as const;

/** What all water reads: `numbers` is `Water` in data.wgsl. */
export class Waters {
  readonly numbers: GPUBuffer; /** Three squares of waves with smaller copies, `SQUARES` in src/world/waves.ts. */ readonly waves: GPUTexture; /** For noise and waves: wraps round. */ readonly round: GPUSampler; /** For the mirror image. */ readonly by: GPUSampler; readonly ready: Promise<unknown>;
  /** Metres to land and of open water upwind. */ shore: GPUTexture; /** What the water mirrors, see mirror.wgsl; one empty point where it is not drawn. */ mirror: GPUTexture; private none: GPUTexture; private dark: GPUTexture; /** Of another size, but read earlier in the same frame by whoever has ponds: it goes with the next one. */ private gone: GPUTexture | null = null;
  private data = new Float32Array(NUMBERS); private trains: GPUBuffer; private list = new Float32Array((SQUARES.length * TRAINS + 1) * 4); private pipes: Record<'draw' | 'halve' | 'main', GPUComputePipeline> = {} as never; private around: Pick<Shelter, 'half' | 'mid'> = { half: 1 }; private share = 0;
  constructor(private go: Go) {
    const { device } = go, U = GPUTextureUsage, B = GPUBufferUsage, linear = { minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 } as const;
    this.numbers = device.createBuffer({ label: 'water', size: NUMBERS * 4, usage: B.UNIFORM | B.COPY_DST }); this.trains = device.createBuffer({ label: 'trains', size: this.list.byteLength, usage: B.UNIFORM | B.COPY_DST });
    this.waves = device.createTexture({ label: 'waves', size: [SIZE, SIZE, SQUARES.length], format: 'rgba16float', mipLevelCount: LEVELS, usage: U.TEXTURE_BINDING | U.STORAGE_BINDING }); this.round = device.createSampler({ label: 'waves', addressModeU: 'repeat', addressModeV: 'repeat', ...linear }); this.by = device.createSampler({ label: 'mirror', ...linear });
    // Until the shores are known: open sea.
    this.shore = go.pictures.numbers(Uint16Array.from([400, 7000], (v) => THREE.DataUtils.toHalfFloat(v)), 1, 1, 'rg16float'); this.none = this.mirror = device.createTexture({ label: 'no mirror', size: [1, 1], format: 'rgba16float', usage: U.TEXTURE_BINDING }); this.dark = device.createTexture({ label: 'no mirror, depth', size: [1, 1], format: DEPTH, usage: U.TEXTURE_BINDING | U.RENDER_ATTACHMENT });
    go.told.hear({ shore: (s) => { this.enter(s); } });
    const waves = program(device, 'water/waves.wgsl'), image = program(device, 'water/mirror.wgsl'); this.ready = Promise.all((['draw', 'halve', 'main'] as const).map(async (entryPoint) => { this.pipes[entryPoint] = await device.createComputePipelineAsync({ label: `water ${entryPoint}`, layout: 'auto', compute: { module: entryPoint === 'main' ? image : waves, entryPoint } }); }));
  }
  /** Go by these shores. */
  private enter({ data, texels, n, half, mid }: Shelter) {
    const old = this.shore; this.around = { half, mid }; this.shore = this.go.pictures.numbers(texels ?? Uint16Array.from(data, (v) => THREE.DataUtils.toHalfFloat(v)), n, n, 'rg16float'); old.destroy();
  }

  /** The waves of this moment, and the numbers for this picture. */
  send(g: Go) {
    this.gone?.destroy(); this.gone = null;
    const { data: d, list, around: { half, mid = [0, 0] } } = this, { f } = g, { queue } = g.device, { smoothstep } = THREE.MathUtils, mirrors = f.quality !== 'low' ? 1 : 0;
    // The lower the sun, the longer the exposure: a low one means calm water.
    d.fill(0); d.set([...mid, half, smoothstep(f.look.exposure, 0.95, 1.3), mirrors, mirrors, Math.min(WAKES, f.wakes.length), Math.min(FOWLS, f.paddlers.length)]);
    this.share = g.mirror ? f.waterShare : 0; d.set([f.waterLevel ?? 0, this.share], 8);
    f.wakes.slice(0, WAKES).forEach((b, i) => { [[b.x, b.z, b.dx, b.dz], [b.speed, b.long, b.wide, b.bend], [...b.light, b.high], [b.lean]].forEach((v, k) => { d.set(v, 12 + (k * WAKES + i) * 4); }); });
    f.paddlers.slice(0, FOWLS).forEach((b, i) => { d.set(b.slice(0, 4), 12 + (WAKES * 4 + i) * 4); d.set(b.slice(4, 6), 12 + (WAKES * 4 + FOWLS + i) * 4); }); queue.writeBuffer(this.numbers, 0, d);
    ALL.forEach((l, i) => { l.forEach((t, k) => { list.set([t.nx, t.nz, t.high, (t.phase - t.speed * f.time) % (2 * Math.PI)], (i * TRAINS + k) * 4); }); }); list.set(SQUARES.map((s) => s.side), SQUARES.length * TRAINS * 4); queue.writeBuffer(this.trains, 0, list);
    g.frames.compute('waves', (p) => { p.setPipeline(this.pipes.draw); p.setBindGroup(0, g.group(this.pipes.draw.getBindGroupLayout(0), [this.trains, this.level_(g, this.waves, 0)])); p.dispatchWorkgroups(SIZE / 8, SIZE / 8, SQUARES.length); this.smaller(g, p, this.waves); });
  }
  private level_(g: Go, t: GPUTexture, i: number) { return g.view(t, { ...ARRAY, baseMipLevel: i, mipLevelCount: 1 }); }
  private smaller(g: Go, p: GPUComputePassEncoder, t: GPUTexture) {
    p.setPipeline(this.pipes.halve); for (let i = 1; i < t.mipLevelCount; i++) { p.setBindGroup(0, g.group(this.pipes.halve.getBindGroupLayout(0), [this.level_(g, t, i - 1), this.level_(g, t, i)])); p.dispatchWorkgroups(Math.ceil((t.width >> i || 1) / 8), Math.ceil((t.height >> i || 1) / 8), t.depthOrArrayLayers); }
  }
  /** Make the view from below ready to be read, where the core has drawn one. */
  reflect(g: Go) {
    if (!g.mirror || this.share <= 0) return; const { width: w, height: h } = g.texture('mirror'), s = skyOf(g), pipe = this.pipes.main;
    if (this.mirror.width !== w || this.mirror.height !== h) { if (this.mirror !== this.none) this.gone = this.mirror; this.mirror = g.device.createTexture({ label: 'mirror of the water', size: [w, h], format: 'rgba16float', mipLevelCount: 32 - Math.clz32(Math.max(w, h)), usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING }); }
    g.frames.compute('mirror of the water', (p) => { p.setPipeline(pipe); p.setBindGroup(0, g.group(pipe.getBindGroupLayout(0), [shotsOf(g).now(g), this.numbers, g.view('mirror'), g.view('mirrorDepth'), s.numbers, s.panorama, s.aurora, s.by, this.level_(g, this.mirror, 0)])); p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); this.smaller(g, p, this.mirror); });
  }
  /** The mirror image, how far off each point of it is, and what blends it. */
  image(g: Go) { return [g.view(this.mirror), g.view(g.mirror ? 'mirrorDepth' : this.dark), this.by]; }
  dispose() { for (const b of [this.numbers, this.trains]) b.destroy(); for (const t of [this.waves, this.shore, this.mirror, this.none, this.dark, this.gone]) t?.destroy(); }
}
const all = new WeakMap<Go, Waters>();
/** The water, for whoever draws some of it. */
export function watersOf(go: Go): Waters { let w = all.get(go); if (!w) all.set(go, w = new Waters(go)); return w; }

/** Waves run on whether or not the sea is in view: ponds share their numbers. */
export function waves(go: Go): Part { const w = watersOf(go); return { name: 'waves', stage: 'fields', ready: w.ready, run(g) { w.send(g); }, dispose() { w.dispose(); all.delete(go); } }; }

export function sea(go: Go): Part {
  const { device } = go, w = watersOf(go), s = skyOf(go), module = program(device, 'water/sea.wgsl'); let pipe: GPURenderPipeline; const none = go.pictures.numbers(new Uint8Array(4), 1, 1, 'rgba8unorm');
  return {
    name: 'sea', stage: 'water', makes: { dry: { format: LIT, size: 'drawn', by: 'both' }, bed: { format: DEPTH, size: 'drawn', by: 'draw' } },
    ready: device.createRenderPipelineAsync({ label: 'sea', layout: 'auto', vertex: { module, entryPoint: 'all' }, fragment: { module, entryPoint: 'sea', constants: { WIND_X: WIND[0], WIND_Z: WIND[1] }, targets: [{ format: LIT }] }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'always' } }).then((p) => { pipe = p; }),
    run(g) {
      w.reflect(g); g.swap('lit', 'dry'); g.swap('depth', 'bed');
      const reads = [shotsOf(g).now(g), w.numbers, g.view('dry'), g.view('bed'), g.view(noiseOf(g)), g.view(w.waves, ARRAY), w.round, g.view(w.shore), g.smooth, s.numbers, s.panorama, s.aurora, s.by, g.view(wants.hollow(g) ? 'hollow' : g.pictures.white), g.view(wants.bounce(g) ? 'bounced' : none), ...w.image(g)];
      g.frames.draw('sea', { colorAttachments: [{ view: g.view('lit'), loadOp: 'clear', storeOp: 'store' }], depthStencilAttachment: { view: g.view('depth'), depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' } }, (p) => { p.setPipeline(pipe); p.setBindGroup(0, g.group(pipe.getBindGroupLayout(0), reads)); p.draw(3); });
    },
    dispose() { none.destroy(); },
  };
}

/** Ponds, pools and the brook, as a kind of src/draw/kinds.ts. They are drawn with glass. */
export const pond: KindShader = {
  file: 'water/pond.wgsl', behind: true, reads: [{ buffer: {} }, { buffer: {} }, { texture: {} }, { texture: { sampleType: 'depth' } }, { sampler: {} }], families: ['still'],
  bind: (_t, go) => { const w = watersOf(go); return [shotsOf(go).now(go), w.numbers, ...w.image(go)]; },
};
