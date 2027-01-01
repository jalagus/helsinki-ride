// Grass, clover, herbs and reeds on the ground round the viewer: grow.wgsl finds in compute what grows where, grass.wgsl draws it into the matter pictures. As src/world/grass.ts, which has the same for WebGL.
import { type Frame, TREADS } from '../../draw/frame';
import { BORES } from '../../world/lamplight';
import { finer, walls } from '../../world/grass';
import { aroundOf } from '../maps/around';
import { groundOf } from '../maps/ground';
import { lawnsOf } from '../maps/lawns';
import { tracksOf } from '../maps/tracks';
import { program } from '../core/shader';
import { DEPTH, matterTargets } from '../matter';
import type { Go, Part } from '../part';
import { noiseOf } from '../passes/paint';

const BLADE = 48, OWN = 256, RINGS = 4, FIELD = 8 + BORES * 8 + TREADS * 4;
/** Most blades in view by quality, those of the nearest ring and all others: 48 bytes each. */
const MOST: Record<Frame['quality'], readonly [number, number]> = { low: [0, 0], medium: [80_000, 120_000], high: [250_000, 350_000], ultra: [450_000, 750_000] };
/** Corners of the two shapes in `CORNERS`. */
const SHAPES = [[0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6], [7, 8, 9, 9, 8, 10, 9, 10, 11]];

export function grass(go: Go): Part {
  const { device } = go, { queue } = device, { COMPUTE: C, VERTEX: V } = GPUShaderStage, U = GPUBufferUsage, make = (label: string, size: number, usage: number) => device.createBuffer({ label, size, usage: usage | U.COPY_DST });
  const texture = (binding: number, sampleType: GPUTextureSampleType, viewDimension: GPUTextureViewDimension = '2d'): GPUBindGroupLayoutEntry => ({ binding, visibility: C, texture: { sampleType, viewDimension } }), own: GPUBindGroupLayoutEntry = { binding: 0, visibility: C | V, buffer: { hasDynamicOffset: true, minBindingSize: 48 } };
  const world = device.createBindGroupLayout({ label: 'grass, ground', entries: [{ binding: 0, visibility: C, buffer: {} }, texture(1, 'float'), texture(2, 'float', '2d-array'), texture(3, 'float'), { binding: 4, visibility: C, buffer: {} }, texture(5, 'unfilterable-float'), texture(6, 'sint'), texture(7, 'uint'), texture(8, 'sint'), { binding: 9, visibility: C, buffer: { type: 'read-only-storage' } }] });
  const growing = device.createBindGroupLayout({ label: 'grass, growing', entries: [own, ...[1, 2].map((binding): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type: 'storage' } }))] }), seen = device.createBindGroupLayout({ label: 'grass, seen', entries: [own, { binding: 1, visibility: V, buffer: { type: 'read-only-storage' } }] });
  const rings = make('rings of grass', OWN * RINGS, U.UNIFORM), field = make('field', FIELD * 4, U.UNIFORM), draws = make('draws of grass', 48, U.STORAGE | U.INDIRECT | U.COPY_SRC), order = make('corners of blades', 48, U.INDEX); queue.writeBuffer(order, 0, new Uint16Array(SHAPES.flat())); let blades: GPUBuffer | null = null;
  const numbers = new Float32Array(FIELD), whole = new Uint32Array(numbers.buffer), pipes: Record<string, GPUComputePipeline> = {}; let pipe: GPURenderPipeline, maps: GPUTexture[] | null = null, count: ReturnType<typeof counting> | null = null, now: Frame['grass'] = [];
  const sheet = (data: ArrayBufferView, w: number, h: number, format: GPUTextureFormat) => { const t = device.createTexture({ label: 'ground for grass', format, size: [w, h], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }); queue.writeTexture({ texture: t }, data as BufferSource, { bytesPerRow: data.byteLength / h }, [w, h]); return t; };
  go.told.hear({
    *land(a, _height, mid) {
      const { data, ground } = a, fine = finer(data, ground).image; yield; const wall = walls(data, ground), at = wall.at.image, cuts = wall.cuts.image, next: GPUTexture[] = []; // sent one by one: 8 MB each
      for (const make of [() => sheet(data.heights, data.size, data.size, 'r32float'), () => sheet(fine.data!, fine.width, fine.height, 'r16sint'), () => sheet(at.data!, at.width, at.height, 'r16uint'), () => sheet(cuts.data!, cuts.width, cuts.height, 'rgba16sint')]) { yield; next.push(make()); }
      return () => {
        maps?.forEach((t) => { t.destroy(); }); maps = next;
        numbers.set([...mid, data.world.half, data.world.grid, data.size]);
      };
    },
    bores(list) { for (let i = 0; i < BORES; i++) numbers.set(list[i] ? [...list[i][0].toArray(), ...list[i][1].toArray()] : new Array<number>(8).fill(0), 8 + i * 8); },
  });
  const grow = program(device, 'plants/grow.wgsl'), draw = program(device, 'plants/grass.wgsl');
  const ready = Promise.all([
    ...['grow', 'close_'].map((entryPoint) => device.createComputePipelineAsync({ label: entryPoint, layout: device.createPipelineLayout({ bindGroupLayouts: [go.frameLayout, world, growing] }), compute: { module: grow, entryPoint } }).then((p) => { pipes[entryPoint] = p; })),
    device.createRenderPipelineAsync({ label: 'grass', layout: device.createPipelineLayout({ bindGroupLayouts: [go.frameLayout, seen] }), vertex: { module: draw, entryPoint: 'blade' }, fragment: { module: draw, entryPoint: 'matter', targets: matterTargets(go.card.glow).map(([, format]) => ({ format })) }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'greater' } }).then((p) => { pipe = p; }),
  ]);

  const field_: Part & { readonly most?: object } = {
    /** For tools: see `counting`. */ get most() { return count?.most; },
    name: 'grass', stage: 'choose', ready,
    run(g) {
      now = maps ? g.f.grass.slice(0, RINGS) : []; if (!now.length) return; const [near, far] = MOST[g.f.quality], size = Math.max(1, near + far) * BLADE, own = new ArrayBuffer(OWN * RINGS), f = new Float32Array(own), w = new Uint32Array(own);
      if (blades?.size !== size) { blades?.destroy(); blades = make('blades', size, U.STORAGE); }
      const sides = now.map((r) => Math.ceil((r.to * 2) / r.step / 8) * 8); now.forEach((r, i) => { const o = (i * OWN) / 4; f.set([r.step, r.from, r.to, now[0].step], o); w.set([sides[i], r.blades, i ? near : 0, i ? far : near, i ? 1 : 0], o + 4); }); queue.writeBuffer(rings, 0, own);
      numbers.fill(0, 8 + BORES * 8); const { treads } = g.f; whole[5] = treads.length; treads.forEach((t, i) => { numbers.set(t, 8 + BORES * 8 + i * 4); }); queue.writeBuffer(field, 0, numbers);
      queue.writeBuffer(draws, 0, new Uint32Array([SHAPES[0].length, 0, 0, 0, 0, SHAPES[1].length, 0, SHAPES[0].length, 0, 0, 0, 0]));
      const ground = g.group(world, [groundOf(g), g.view(noiseOf(g)), g.view(aroundOf(g).map), g.view(tracksOf(g).map), field, ...maps!.map((t) => g.view(t)), lawnsOf(g)]), out = g.group(growing, [{ buffer: rings, size: 48 }, blades, draws]);
      g.frames.compute('grass grows', (p) => {
        p.setBindGroup(0, g.frameGroup); p.setBindGroup(1, ground); p.setPipeline(pipes.grow); sides.forEach((n, i) => { p.setBindGroup(2, out, [i * OWN]); p.dispatchWorkgroups(n / 8, n / 8); });
        p.setPipeline(pipes.close_); for (let i = 0; i < Math.min(2, now.length); i++) { p.setBindGroup(2, out, [i * OWN]); p.dispatchWorkgroups(1); }
      }); if (import.meta.env.DEV) { count ??= counting(device, draws); count.ask(g.f.quality); }
    },
    dispose() { count?.dispose(); for (const b of [rings, field, draws, order, blades]) b?.destroy(); maps?.forEach((t) => { t.destroy(); }); maps = null; },
  };
  drawing.set(go, (g) => {
    if (!now.length || !blades) return; const group = g.group(seen, [{ buffer: rings, size: 48 }, blades]);
    g.frames.draw('grass', { colorAttachments: matterTargets(g.card.glow).map(([n]) => ({ view: g.view(n), loadOp: 'load', storeOp: 'store' })), depthStencilAttachment: { view: g.view('depth'), depthLoadOp: 'load', depthStoreOp: 'store' } }, (p) => {
      p.setPipeline(pipe); p.setBindGroup(0, g.frameGroup); p.setIndexBuffer(order, 'uint16'); for (let i = 0; i < Math.min(2, now.length); i++) { p.setBindGroup(1, group, [i * OWN]); p.drawIndexedIndirect(draws, i * 20); }
    });
  }); return field_;
}
/** How many blades wanted to grow at most so far, near and far, by quality: with more than `MOST` some are missing. Asked for now and then, in development only. */
function counting(device: GPUDevice, draws: GPUBuffer) {
  const to = device.createBuffer({ label: 'blades counted', size: 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), said = new Set<string>(); let n = 0, busy = false, over = false;
  return {
    most: {} as Partial<Record<Frame['quality'], [number, number]>>,
    ask(quality: Frame['quality']) {
      if (busy || n++ % 20) return; busy = true;
      // Once this frame has been handed in.
      setTimeout(() => { if (over) return; const e = device.createCommandEncoder(); e.copyBufferToBuffer(draws, 40, to, 0, 8); device.queue.submit([e.finish()]); void to.mapAsync(GPUMapMode.READ).then(() => {
        const [near, far] = new Uint32Array(to.getMappedRange()), was = this.most[quality] ??= [0, 0], room = MOST[quality]; to.unmap(); busy = false; was[0] = Math.max(was[0], near); was[1] = Math.max(was[1], far);
        [near, far].forEach((k, i) => { const which = `${quality} ${i ? 'far' : 'near'}`; if (k > room[i] && !said.has(which)) { said.add(which); console.warn(`Grass: ${k} blades for ${room[i]} places (${which}); the rest is missing. Raise MOST in src/gpu/plants/grass.ts.`); } });
      }).catch((e: Error) => { if (!over) console.warn(`Grass not counted: ${e.message}`); }); });
    },
    dispose() { over = true; to.destroy(); },
  };
}
const drawing = new WeakMap<Go, (g: Go) => void>();
/** The second half, after everything else that is solid: what stands before the grass hides it. */
export const blades = (go: Go): Part => ({ name: 'blades', stage: 'matter', run: (g) => { drawing.get(go)!(g); } });
