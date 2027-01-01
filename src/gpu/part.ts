// How the renderer is put together: a list of parts, each with its place in the frame. A part owns its pipelines, says which pictures it makes, and finds those of others by name. See docs/webgpu.md, "How to add a part".
import type { Frame } from '../draw/frame';
import type { Card } from './core/device';
import type { Pictures } from './core/pictures';
import { Told } from './fields';
import type { Frames } from './frame';
import { Leaning } from './lean';
import type { Shapes } from './shapes';

/** The order of a frame. Parts of one stage run in the order of the list in parts.ts. */
export const STAGES = ['fields', 'shadows', 'choose', 'matter', 'light', 'water', 'clear', 'blend', 'finish'] as const;
/** Numbers of `Frame` in lib/world.wgsl. */
export const FRAME = 108;
export type Stage = typeof STAGES[number];

/** A picture a part makes. `drawn`: as large as the world is drawn, which varies; `half` of that; `out`: the screen; else fixed numbers, with depth or layers. */
export interface Wanted {
  format: GPUTextureFormat; size: 'drawn' | 'half' | 'out' | readonly [number, number, number?];
  /** Drawn into, written by compute, or both. All can be read. */ by: 'draw' | 'write' | 'both';
  mips?: number; dimension?: GPUTextureDimension;
}
export interface Part {
  readonly name: string; readonly stage: Stage; readonly makes?: Readonly<Record<string, Wanted>>;
  /** Pipelines are compiled at start, all of them; the first picture waits for this. */ readonly ready?: Promise<unknown>;
  /** Record what is to be done this time, through `go.frames`. */ run(go: Go): void; dispose?(): void;
}

/** What parts share, one for the whole game; `f` is new for every picture. */
export class Go {
  /** For parts that keep maps of the world: `go.told.hear({ lamps(…) { … } })` when they are made. */ readonly told = new Told(); /** Every shape there is, for whoever draws the world in another way. */ shapes!: Shapes;
  /** Milliseconds left in this frame for work that may wait, and how many such work has taken (index.ts). */ spare = 0; waited = 0;
  wait(work: () => void) { const from = performance.now(); work(); const ms = performance.now() - from; this.spare -= ms; this.waited += ms; }
  /** How large the largest pictures are to be (lean.ts). */ readonly leaning: Leaning; get lean() { return this.leaning.now; }
  private old: (GPUTexture | GPUBuffer)[] = [];
  /** Gives a picture back once nothing of this frame can read it any more. */ drop(t: GPUTexture | GPUBuffer) { this.old.push(t); } sweep() { for (const t of this.old) t.destroy(); this.old.length = 0; }
  f!: Frame; frames!: Frames; /** `Frame` of lib/world.wgsl for this picture, as numbers and as a buffer. */ data!: Float32Array<ArrayBuffer>; numbers!: GPUBuffer; /** Size of the world as it is drawn, and of the screen. */ size: [number, number] = [1, 1]; out: [number, number] = [1, 1]; /** Numbers of the view from below the water (`Frame` in lib/world.wgsl), whose pictures are `mirror` and `mirrorDepth`; null where none is drawn. */ mirror: GPUBuffer | null = null; /** Draws things thinner than a point into a pass over `hazed`, with `depth` only read: for a part between haze and steady. False if there are none, and then no pass is needed. */ thin: (p: GPURenderPassEncoder | null) => boolean = () => false; /** Draws the surface of ponds and the panes of trams into a pass that keeps depth alone; the same answer (water/top.ts). */ ponds: (p: GPURenderPassEncoder | null) => boolean = () => false; /** Frames so far. */ count = 0;
  /** The canvas, for this frame. */ screen!: () => GPUTextureView;
  /** Set by whoever blends frames: how far to shift frame n, in points to the right and down; and whether the world may then be drawn smaller than the screen. */ jitter?: (n: number) => readonly [number, number]; blends = false;
  /** Group 0 of everything that draws or lights the world: `Frame` of lib/world.wgsl, a sampler, the table of twigs. */ readonly frameLayout: GPUBindGroupLayout; frameGroup!: GPUBindGroup; /** The third of them. */ twigs!: GPUTextureView;
  /** Blends between points: `smooth` stops at the edge, `round` wraps. */ readonly smooth: GPUSampler; readonly round: GPUSampler;
  private made = new Map<string, { w: Wanted; t: GPUTexture | null }>(); private views = new WeakMap<GPUTexture, Map<string, GPUTextureView>>(); private ids = new WeakMap<object, number>(); private id = 0; private groups = new Map<string, GPUBindGroup>();
  constructor(readonly card: Card, readonly pictures: Pictures, full = false, quality?: Frame['quality']) {
    this.leaning = new Leaning(full, quality);
    const { device } = card, { VERTEX: V, FRAGMENT: F, COMPUTE: C } = GPUShaderStage, linear = { minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' } as const;
    this.frameLayout = device.createBindGroupLayout({ label: 'frame', entries: [{ binding: 0, visibility: V | F | C, buffer: {} }, { binding: 1, visibility: F | C, sampler: {} }, { binding: 2, visibility: V | C, texture: { sampleType: 'unfilterable-float' } }] });
    this.smooth = device.createSampler(linear); this.round = device.createSampler({ ...linear, addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 4 });
  }
  get device() { return this.card.device; }

  /** Called for each part at start. */
  announce(makes: Part['makes']) { for (const [name, w] of Object.entries(makes ?? {})) { if (this.made.has(name)) throw new Error(`Two parts make a picture called ${name}.`); this.made.set(name, { w, t: null }); } }
  /** Pictures that go with the size of the screen are made anew when they are next asked for. */
  resize(size: [number, number], out: [number, number]) {
    if (size.join() === this.size.join() && out.join() === this.out.join()) return; this.size = size; this.out = out; this.groups.clear(); for (const m of this.made.values()) if (typeof m.w.size === 'string') { m.t?.destroy(); m.t = null; }
  }
  texture(name: string): GPUTexture {
    const m = this.made.get(name); if (!m) throw new Error(`No part makes a picture called ${name}.`); if (m.t) return m.t; const { w } = m, half = (n: number) => Math.max(1, Math.ceil(n / 2)), size = w.size === 'drawn' ? this.size : w.size === 'out' ? this.out : w.size === 'half' ? this.size.map(half) : w.size, U = GPUTextureUsage;
    return m.t = this.device.createTexture({ label: name, size: size as number[], format: w.format, mipLevelCount: w.mips ?? 1, dimension: w.dimension, usage: U.TEXTURE_BINDING | U.COPY_SRC | (w.by !== 'write' ? U.RENDER_ATTACHMENT : 0) | (w.by !== 'draw' ? U.STORAGE_BINDING : 0) });
  }
  /** A view of a picture, by its name or of one's own. */
  view(from: string | GPUTexture, how?: GPUTextureViewDescriptor): GPUTextureView {
    const t = typeof from === 'string' ? this.texture(from) : from, key = how ? JSON.stringify(how) : ''; let l = this.views.get(t); if (!l) this.views.set(t, l = new Map()); let v = l.get(key); if (!v) l.set(key, v = t.createView(how)); return v;
  }
  /** Two pictures of one kind change places: what was made this time is the past of the next. */
  swap(a: string, b: string) { const p = this.made.get(a)!, q = this.made.get(b)!; [p.t, q.t] = [q.t, p.t]; }
  /** A bind group with these at bindings 0, 1, 2 …; the same one again as long as they are the same. */
  group(layout: GPUBindGroupLayout, what: readonly (GPUBindingResource | GPUBuffer)[]): GPUBindGroup {
    const of = (o: object) => { let i = this.ids.get(o); if (!i) this.ids.set(o, i = ++this.id); return i; }, plain = (r: GPUBindingResource | GPUBuffer): r is GPUBufferBinding => Object.getPrototypeOf(r) === Object.prototype;
    const key = `${of(layout)}:${what.map((r) => (plain(r) ? `${of(r.buffer)}/${r.offset ?? 0}/${r.size ?? ''}` : of(r))).join()}`; let g = this.groups.get(key); if (g) return g; if (this.groups.size > 2000) this.groups.clear();
    this.groups.set(key, g = this.device.createBindGroup({ layout, entries: what.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })) })); return g;
  }
  dispose() { this.sweep(); for (const m of this.made.values()) m.t?.destroy(); }
}
