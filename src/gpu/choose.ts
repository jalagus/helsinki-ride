// Draws thousands of meshes with a few calls: the page says what there is, passes/choose.wgsl picks the clusters in view, and each draw covers all clusters of one look and size.
import type { Adapter, Item } from './adapter';
import { program } from './core/shader';
import type { Frames } from './frame';
import { KINDS } from '../draw/kinds';
import { FAMILIES } from './cluster';
import { DRAWN, type KindShader, PLAIN } from './kinds/table';
import type { Go } from './part';
import { CLASSES } from './shapes';

export interface Batch { family: Item['family']; clear: boolean; thin: boolean; /** Shade without a fragment shader. */ solid: boolean; /** Its corners are written out; else it is drawn a cluster an instance. */ lists: boolean; shader: KindShader; group: GPUBindGroup; /** The one its shapes lie in. */ heap: number; /** Its first slot; one follows for each class but where it is `clear`. */ slot: number; bound: number[]; items: Item[] }
const SLOT = 16, OWN = 256, PIECES = 65535; // numbers of a slot (as `Slot` in passes/choose.wgsl), bytes between small uniforms, and as many workgroups as one dispatch may have

/** Lists that only the card writes: every view uses the same ones, one after the other within a frame, so all of them are filled in (`fill`) before the first is recorded. */
export interface Shared { visible: Room; out: Room; pieces: GPUBuffer; /** Whoever uses them. */ of: Set<Chooser> }

/** A buffer that is made anew when it gets too small. */
class Room {
  buffer: GPUBuffer;
  constructor(private device: GPUDevice, private label: string, private usage: number, bytes: number, private grown: () => void, private top = Infinity) { this.buffer = device.createBuffer({ label, size: bytes, usage }); }
  private limit = Infinity; /** Bytes it may have: what the card allows, or less. */ get most() { return Math.min(this.top, this.limit); }
  set most(bytes: number) { this.limit = bytes; if (this.buffer.size <= this.most) return; this.buffer.destroy(); this.buffer = this.device.createBuffer({ label: this.label, size: Math.floor(this.most / 256) * 256, usage: this.usage }); this.grown(); }
  fit(bytes: number) { if (bytes <= this.buffer.size) return; this.buffer.destroy(); this.buffer = this.device.createBuffer({ label: this.label, size: Math.min(this.most, Math.ceil((bytes * 1.5) / 256) * 256), usage: this.usage }); this.grown(); }
}

export class Chooser {
  /** Write out lists of corners as long as there is room, for that is quicker (docs/webgpu.md, "Clusters"). To compare: `game.drawing.lists = false`. */ lists = true;
  readonly world: GPUBindGroupLayout; readonly own: GPUBindGroupLayout; readonly shared: Shared; /** Nothing, for shapes without holes in the shade. */ readonly bare: GPUBindGroup; readonly ready: Promise<void>; batches: Batch[] = []; counts: Record<string, number> = {};
  private layouts: GPUBindGroupLayout[]; private pipes: Record<string, GPUComputePipeline> = {}; private groups: { by: Record<string, GPUBindGroup>; /** One for each heap. */ world: (GPUBindGroup | null)[]; lists: (GPUBindGroup | null)[] } | null = null; private device: GPUDevice; private kinds = new Map<KindShader, GPUBindGroupLayout>(); private ids = new WeakMap<GPUBindGroup, number>(); private id = 0;
  private chunks: Room; private pieces: GPUBuffer; private visible: Room; private slots: Room; private crew: GPUBuffer; private owns: Room; private out: Room; private back: GPUBuffer; private reading = false; private asked = false; private turn = 0;
  private c = new Uint32Array(4096); private s = new Uint32Array(1024); private o = new Uint32Array(1024); private many = 0; private used = 0;
  /** `shade`: what a ring of the sun's shadow sees. Its lists are those of `shared`. */
  constructor(go: Go, private adapter: Adapter, readonly shade = false, shared?: Shared) {
    const device = this.device = go.device, frame = go.frameLayout;
    const { STORAGE: S, COPY_DST: D, INDIRECT: I, UNIFORM: U, COPY_SRC: R } = GPUBufferUsage, { VERTEX: V, FRAGMENT: F, COMPUTE: C } = GPUShaderStage, renew = () => { this.renew(); };
    this.chunks = new Room(device, 'chunks', S | D, 1 << 16, renew); const of = shared?.of ?? new Set<Chooser>(), all = () => { for (const c of of) c.renew(); }; this.shared = shared ?? { of, pieces: device.createBuffer({ label: 'pieces', size: PIECES * 16, usage: S }), visible: new Room(device, 'visible', S, 1 << 20, all), out: new Room(device, 'lists', S | GPUBufferUsage.INDEX, 1 << 20, all, Math.floor(Math.min(go.card.heap, 2 ** 29) / 256) * 256) }; of.add(this); ({ visible: this.visible, out: this.out, pieces: this.pieces } = this.shared); this.slots = new Room(device, 'slots', S | D | I | R, 1 << 14, renew); this.crew = device.createBuffer({ label: 'crew', size: 16, usage: S | D | I });
    this.owns = new Room(device, 'own', U | D, 1 << 16, renew); this.back = device.createBuffer({ label: 'counts', size: 1 << 16, usage: D | GPUBufferUsage.MAP_READ });
    const read = (binding: number, visibility: number): GPUBindGroupLayoutEntry => ({ binding, visibility, buffer: { type: 'read-only-storage' } }), write = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type: 'storage' } }), small = (visibility: number): GPUBindGroupLayoutEntry => ({ binding: 0, visibility, buffer: { hasDynamicOffset: true, minBindingSize: 16 } });
    this.world = device.createBindGroupLayout({ label: 'world', entries: [read(0, V | F), read(1, V | F), ...[2, 3, 4].map((b) => read(b, V))] }); this.own = device.createBindGroupLayout({ label: 'own', entries: [small(V)] });
    this.bare = device.createBindGroup({ label: 'bare', layout: device.createBindGroupLayout({ entries: [] }), entries: [] });
    const three = [read(0, C), read(1, C), read(2, C)]; this.layouts = [
      device.createBindGroupLayout({ label: 'things', entries: [...three, read(3, C), ...[4, 5, 6, 7].map(write)] }), device.createBindGroupLayout({ label: 'pieces', entries: [...three, write(4), write(5), write(6)] }),
      device.createBindGroupLayout({ label: 'lists 0', entries: [small(C), read(1, C)] }), device.createBindGroupLayout({ label: 'lists 1', entries: [write(0), write(1), ...[2, 3, 4].map((b) => read(b, C))] }),
    ];
    const choose = program(device, 'passes/choose.wgsl'), make = async (name: string, module: GPUShaderModule, entryPoint: string, bindGroupLayouts: GPUBindGroupLayout[]) => { this.pipes[name] = await device.createComputePipelineAsync({ label: name, layout: device.createPipelineLayout({ bindGroupLayouts }), compute: { module, entryPoint, ...(name === 'lists' ? {} : { constants: { SHADE: shade ? 1 : 0 } }) } }); };
    this.ready = Promise.all([make('things', choose, 'things_', [frame, this.layouts[0]]), make('pieces', choose, 'pieces_', [frame, this.layouts[1]]), make('lists', program(device, 'passes/lists.wgsl'), 'write', [this.layouts[2], this.layouts[3]])]).then(() => {});
  }
  /** A buffer was made anew. */
  renew() { this.groups = null; }
  private idOf(g: GPUBindGroup) { let i = this.ids.get(g); if (!i) this.ids.set(g, i = ++this.id); return i; }
  /** Group 2 of a kind. */
  layoutOf(k: KindShader) { let l = this.kinds.get(k); if (!l) this.kinds.set(k, l = this.device.createBindGroupLayout({ label: k.file, entries: k.reads.map((e, binding) => ({ ...e, binding, visibility: GPUShaderStage.FRAGMENT })) })); return l; }

  private maps = new WeakMap<GPUTexture, number>(); private lastMap = 0;
  /** A small number for a picture. */
  private of(t: GPUTexture | null) { if (!t) return 0; let i = this.maps.get(t); if (!i) this.maps.set(t, i = (this.lastMap = (this.lastMap % 65535) + 1)); return i; }
  /** Where a thing belongs; null if nothing can be drawn of it yet. */
  private batchOf(t: Item, go: Go, by: Map<string, Batch>): Batch | null {
    const { shade } = this; let shader = (t.kind && DRAWN[t.kind]) || PLAIN; if (shade && !shader.shade) shader = PLAIN; const solid = shade && !t.holes && shader.shade !== 'holes'; let what = solid ? null : shader.bind(t, go); if (!what && !solid) { if (t.family === 'picture') return null; what = (shader = PLAIN).bind(t, go)!; }
    const group = what ? go.group(this.layoutOf(shader), what) : this.bare, clear = t.clear && !shade, thin = t.thin && !shade, key = clear ? '' : `${solid ? shader.file : thin ? `thin ${shader.file}` : ''} ` + `${t.family} ${this.idOf(group)} ${t.shape.spot.heap}`; let b = key ? by.get(key) : undefined; if (!b) { b = { family: t.family, clear, thin, solid, lists: false, shader, group, heap: t.shape.spot.heap, slot: 0, bound: CLASSES.map(() => 0), items: [] }; this.batches.push(b); if (key) by.set(key, b); } return b;
  }

  /** What there is to draw this time, sorted: near things first, glass last and from afar. */
  fill(go: Go, items: Item[]) {
    const by = new Map<string, Batch>(), alike = new Map<number, Batch | null>(), { shade } = this; this.batches = []; let triangles = 0;
    for (const t of items) {
      // What is bound follows from the kind and its pictures alone: thousands of things share some dozens of answers.
      const one = t.clear && !shade ? -1 : ((((t.kind ? KINDS.indexOf(t.kind) + 1 : 0) * 4 + FAMILIES.indexOf(t.family)) * 64 + t.shape.spot.heap) * 4 + (t.holes ? 2 : 0) + (t.thin ? 1 : 0)) * 2 ** 32 + this.of(t.map) * 65536 + this.of(t.gone);
      let b = one < 0 ? undefined : alike.get(one); if (b === undefined) { b = this.batchOf(t, go, by); if (one >= 0) alike.set(one, b); } if (!b) continue;
      b.items.push(t); triangles += t.shape.triangles * t.count; for (let k = 0; k < CLASSES.length; k++) b.bound[k] += t.shape.split[k] * t.count;
    }
    let slot = 0, base = 0, corners = 0, n = 0; for (const b of this.batches) { b.slot = slot; slot += b.clear ? 1 : CLASSES.length; } if (this.s.length < slot * SLOT) { this.s = new Uint32Array(slot * SLOT * 2); this.o = new Uint32Array((slot * 2 * OWN) / 4); } if (this.o.length < (slot * OWN) / 4) this.o = new Uint32Array((slot * 2 * OWN) / 4); const { s, o } = this; s.fill(0, 0, slot * SLOT);
    for (const b of this.batches) {
      // The number of a corner has 24 bits for its cluster.
      const long = b.bound.reduce((n, c, k) => n + c * CLASSES[k] * 3, 0); b.lists = this.lists && !b.clear && (corners + long) * 4 <= this.out.most && base + b.bound.reduce((x, y) => x + y) < 2 ** 24;
      const set = (k: number, most: number, bound: number) => { const at = (b.slot + k) * SLOT; s[at] = most * 3; s[at + 4] = base; s[at + 6] = bound; if (b.clear) { s[at + 1] = bound; s[at + 5] = 1; } s[at + 9] = 1; s[at + 10] = corners; o[((b.slot + k) * OWN) / 4] = base; o[((b.slot + k) * OWN) / 4 + 1] = b.slot + k; base += bound; if (b.lists) corners += bound * most * 3; };
      if (b.clear) set(0, CLASSES[CLASSES.length - 1], b.bound.reduce((x, y) => x + y)); else CLASSES.forEach((most, k) => { set(k, most, b.bound[k]); });
      for (const t of b.items) for (let i = 0; i < t.things; i += 64) { if (n * 4 >= this.c.length) { const more = new Uint32Array(this.c.length * 2); more.set(this.c); this.c = more; } const { c } = this; c[n * 4] = t.look; c[n * 4 + 1] = i; c[n * 4 + 2] = Math.min(64, t.things - i); c[n * 4 + 3] = b.slot; n++; }
    }
    this.many = n; this.used = slot; this.chunks.fit(n * 16); this.slots.fit(slot * SLOT * 4); this.owns.fit(slot * OWN); this.visible.fit(base * 8); this.out.fit(corners * 4); const { queue } = this.device;
    if (n) { queue.writeBuffer(this.chunks.buffer, 0, this.c, 0, n * 4); queue.writeBuffer(this.slots.buffer, 0, s, 0, slot * SLOT); queue.writeBuffer(this.owns.buffer, 0, o, 0, (slot * OWN) / 4); } queue.writeBuffer(this.crew, 0, new Uint32Array([0, 1, 1, 0]));
    this.counts = { ...this.counts, batches: this.batches.length, offered: triangles, listed: base, listMB: (corners * 4) / 1e6, instanced: this.batches.filter((b) => !b.lists && !b.clear).length };
  }
  private bind() {
    const { device, adapter: { things, looks, shapes }, layouts: l } = this, group = (layout: GPUBindGroupLayout, bs: Record<number, GPUBuffer>, size?: number) => device.createBindGroup({ layout, entries: Object.entries(bs).map(([b, buffer]) => ({ binding: +b, resource: size && b === '0' ? { buffer, size } : { buffer } })) });
    const { buffers } = shapes.heap, all = { 0: things.buffer, 1: looks.buffer, 2: shapes.heads.buffer }, v = this.visible.buffer, s = this.slots.buffer; return this.groups = { world: buffers.map((b) => b && group(this.world, { ...all, 3: v, 4: b })), lists: buffers.map((b) => b && group(l[3], { 0: s, 1: this.out.buffer, 2: shapes.heads.buffer, 3: v, 4: b })), by: {
      own: group(this.own, { 0: this.owns.buffer }, 16), things: group(l[0], { ...all, 3: this.chunks.buffer, 4: this.pieces, 5: v, 6: s, 7: this.crew }), pieces: group(l[1], { ...all, 4: this.pieces, 5: v, 6: s }),
      lists0: group(l[2], { 0: this.owns.buffer, 1: looks.buffer }, 16),
    } };
  }
  get ownGroup() { return (this.groups ?? this.bind()).by.own; }
  get ownBuffer() { return this.owns.buffer; }
  choose(frames: Frames, frame: GPUBindGroup) {
    if (!this.many) return; const { by: g, lists } = this.groups ?? this.bind(); frames.compute('choose', (p) => {
      p.setBindGroup(0, frame); p.setPipeline(this.pipes.things); p.setBindGroup(1, g.things); p.dispatchWorkgroups(this.many); p.setPipeline(this.pipes.pieces); p.setBindGroup(1, g.pieces); p.dispatchWorkgroupsIndirect(this.crew, 0);
    });
    if (this.batches.some((b) => b.lists)) frames.compute('lists', (p) => { p.setPipeline(this.pipes.lists); for (const b of this.batches) if (b.lists) { p.setBindGroup(1, lists[b.heap]); b.bound.forEach((n, k) => { if (!n) return; p.setBindGroup(0, g.lists0, [(b.slot + k) * OWN]); p.dispatchWorkgroups(Math.ceil(n / 64)); }); } });
  }
  /** `group3`: what is bound there instead of the draw's own numbers alone; it must begin with them. */
  draw(p: GPURenderPassEncoder, b: Batch, group3?: GPUBindGroup) {
    const { by: { own }, world } = this.groups ?? this.bind(), each = b.clear ? [1] : b.bound; p.setBindGroup(1, world[b.heap]); each.forEach((n, k) => {
      if (!n) return; const at = b.slot + k; p.setBindGroup(3, group3 ?? own, [at * OWN]); if (b.lists) { p.setIndexBuffer(this.out.buffer, 'uint32'); p.drawIndexedIndirect(this.slots.buffer, at * SLOT * 4 + 32); } else p.drawIndirect(this.slots.buffer, at * SLOT * 4);
    });
  }
  /** Now and then the numbers that were really chosen come back, for `times()`. */
  count(encoder: GPUCommandEncoder) { const bytes = this.used * SLOT * 4; this.asked = !this.reading && bytes > 0 && bytes <= this.back.size && this.turn++ % 20 === 0; if (this.asked) encoder.copyBufferToBuffer(this.slots.buffer, 0, this.back, 0, bytes); }
  counted() {
    if (!this.asked) return; this.reading = true; const n = this.used; void this.back.mapAsync(GPUMapMode.READ, 0, n * SLOT * 4).then(() => { const s = new Uint32Array(this.back.getMappedRange(0, n * SLOT * 4)); let clusters = 0, corners = 0; for (let i = 0; i < n; i++) { clusters += s[i * SLOT + 1]; corners += s[i * SLOT + 1] * s[i * SLOT]; } this.back.unmap(); this.counts.clusters = clusters; this.counts.corners = corners; this.reading = false; }, () => {});
  }
  dispose() { for (const b of [this.chunks, this.visible, this.slots, this.owns, this.out]) b.buffer.destroy(); for (const b of [this.pieces, this.crew, this.back]) b.destroy(); this.shared.of.delete(this); }
}
