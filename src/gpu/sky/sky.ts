// The sky, painted into a panorama as the sun moves, and the light it gives: a strip at a time, each new sky fading in, so that no frame has to wait and nothing jumps.
// It depends on the hour alone. What it looks like is in the shaders beside this file, the numbers by the clock in src/world/daylight.ts. For readers: lookup.wgsl and shine.wgsl.
import type { Frame } from '../../draw/frame';
import { aboveAt, type Above } from '../../world/daylight';
import { program } from '../core/shader';

const STRIPS = 96, FADES = 16, /** Seconds after which the light follows the northern lights. */ RELIGHT = 3;
/** Sides of the cube of light, from a mirror to a dull surface; `SHINE_LAST` in shine.wgsl is the last of them. */
const SIDE = 256, SMALLEST = 5, DULL = 3, LOOKS = 256;
/** Edges of the strips in which the northern lights are drawn, one a frame. Measured: due east and west a ray runs along the curtains and costs ten times what it does in the middle. */
const CUTS = [0, 46, 92, 143, 213, 312, 677, 1085, 1252, 1331, 1394, 1442, 1486, 1529, 1536], NORTH = [1536, 768] as const;
/** Points round the whole sky at its finest. */ const FULL = 6144;
const FORM: GPUTextureFormat = 'rgba16float', LIT = 256; // bytes from one row of `Lit` to the next

type Now = Pick<Frame, 'hour' | 'relit' | 'dt' | 'aurora' | 'camera'>;
type Name = 'paint' | 'curtains' | 'halve' | 'evened' | 'around' | 'sharp' | 'dull' | 'between';

export class Sky {
  readonly ready: Promise<void>;
  /** The painting (rgb: light; alpha: how clear), the northern lights before the northern half of it, the light on surfaces, and how to read them. The first two are others after `fit`, and once there are northern lights: ask for them anew each time. */
  panorama: GPUTextureView; aurora: GPUTextureView; readonly shine: GPUTextureView; readonly by: GPUSampler; /** `Heaven` in lookup.wgsl. */ readonly numbers: GPUBuffer;
  /** What the sky is at the hour of the last picture. */ above: Above = aboveAt(12);
  private made: { destroy(): void }[] = []; private whole: GPUTexture; private draft: GPUTexture; private north: GPUTexture; private northDraft: GPUTexture; private cube: GPUTexture; private lights: GPUTexture[]; private source: GPUTexture;
  private paintIs: GPUBuffer; private nightIs: GPUBuffer; private litIs: GPUBuffer; private even: GPUBuffer; private round: GPUSampler;
  private pipes = {} as Record<Name, GPUComputePipeline>; private over!: GPURenderPipeline; private back!: GPURenderPipeline; private groups = new Map<string, GPUBindGroup>(); private data = new Float32Array(32);
  private strip = STRIPS; private fade = FADES; private beat = 0; private waiting = false; /** What of the light is worked out next, see `light`. */ private step = 0; private painted: readonly number[] = [0, 0, 0]; private since = 0; private aglow = false; private empty = true;
  private cut = 0; private time = 40; private shown = false; private moment = 40;

  /** `billows`: the block of noise, see `Painter.clouds`. `wide`: points round the whole sky; weak machines take half of it. `lit`: what the sky is drawn into, over a depth of this format. */
  constructor(private device: GPUDevice, private billows: GPUTexture, private wide = FULL, private lit: GPUTextureFormat = FORM, private depth: GPUTextureFormat = 'depth32float') {
    const { TEXTURE_BINDING: READ, STORAGE_BINDING: WRITE, COPY_SRC: OUT } = GPUTextureUsage, keep = <T extends { destroy(): void }>(t: T) => { this.made.push(t); return t; };
    const cube = (label: string, levels: number) => keep(device.createTexture({ label, size: [SIDE, SIDE, 6], format: FORM, mipLevelCount: levels, usage: READ | WRITE | OUT }));
    [this.whole, this.draft] = this.canvas(); [this.north, this.northDraft] = this.polar(1, 1);
    this.source = cube('all round', Math.log2(SIDE) + 1); this.cube = cube('light of the sky', SMALLEST + 1); this.lights = [cube('light before', SMALLEST + 1), cube('light after', SMALLEST + 1)];
    const { UNIFORM, STORAGE, COPY_DST } = GPUBufferUsage, room = (label: string, size: number, usage = UNIFORM | COPY_DST) => keep(device.createBuffer({ label, size, usage }));
    this.numbers = room('heaven', 128); this.paintIs = room('paint', 48); this.nightIs = room('night', 16); this.litIs = room('lit', LIT * (SMALLEST + 2)); this.even = room('even', 16, STORAGE);
    const soft = { minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat' } as const; this.by = device.createSampler(soft); this.round = device.createSampler({ ...soft, addressModeV: 'repeat', addressModeW: 'repeat' });
    this.panorama = this.whole.createView(); this.aurora = this.north.createView(); this.shine = this.cube.createView({ dimension: 'cube' });
    this.ready = this.compile();
  }

  private flat(label: string, w: number, h: number, usage: number, smaller = false) { return this.device.createTexture({ label, size: [w, h], format: FORM, mipLevelCount: smaller ? 32 - Math.clz32(Math.max(w, h)) : 1, usage: usage | GPUTextureUsage.TEXTURE_BINDING }); }
  private canvas() { const { STORAGE_BINDING: WRITE, RENDER_ATTACHMENT: DRAW, COPY_SRC: OUT } = GPUTextureUsage, { wide } = this; return [this.flat('sky', wide, wide / 3, DRAW | WRITE | OUT, true), this.flat('next sky', wide, wide / 3, WRITE)]; }
  /** Room for the northern lights: a single dark point until there are any. */
  private polar(w: number, h: number) { const { STORAGE_BINDING: WRITE, COPY_DST: TO, COPY_SRC: OUT } = GPUTextureUsage; return [this.flat('northern lights', w, h, TO | WRITE | OUT, true), this.flat('next northern lights', w, h, WRITE | OUT)]; }
  /** Paint on another size from now on, all at once with the next `update`. `drop` takes what was used until now. */
  fit(wide: number, drop: (t: GPUTexture) => void) { if (wide === this.wide) return; this.wide = wide; drop(this.whole); drop(this.draft); [this.whole, this.draft] = this.canvas(); this.panorama = this.whole.createView(); this.groups.clear(); this.empty = true; }

  private async compile() {
    const { device } = this, make = async (name: Name, file: string, entryPoint: string) => { this.pipes[name] = await device.createComputePipelineAsync({ label: `sky ${name}`, layout: 'auto', compute: { module: modules[file] ??= program(device, `sky/${file}.wgsl`), entryPoint } }); }, modules: Record<string, GPUShaderModule> = {};
    const fade = program(device, 'sky/fade.wgsl'), behind = program(device, 'sky/behind.wgsl'), mix: GPUBlendComponent = { srcFactor: 'constant', dstFactor: 'one-minus-constant' };
    await Promise.all([
      make('paint', 'panorama', 'main'), make('curtains', 'curtains', 'main'), make('halve', 'halve', 'main'), ...(['evened', 'around', 'sharp', 'dull', 'between'] as const).map((n) => make(n, 'light', n)),
      device.createRenderPipelineAsync({ label: 'sky fade', layout: 'auto', vertex: { module: fade }, fragment: { module: fade, targets: [{ format: FORM, blend: { color: mix, alpha: mix } }] } }).then((p) => { this.over = p; }),
      device.createRenderPipelineAsync({ label: 'sky behind', layout: 'auto', vertex: { module: behind }, fragment: { module: behind, targets: [{ format: this.lit }] }, depthStencil: { format: this.depth, depthWriteEnabled: false, depthCompare: 'equal' } }).then((p) => { this.back = p; }),
    ]).catch((e: Error) => { console.error(`Shader Error: ${e.message}`); throw e; });
  }

  /** Follow the clock; before anything of the frame is recorded. `jitter`: how far the picture is shifted, in shares of its half width and height. Sends orders of its own. */
  update(f: Now, jitter: readonly [number, number] = [0, 0]) {
    this.above = aboveAt(f.hour); this.write(f, jitter);
    const e = this.device.createCommandEncoder({ label: 'sky' }); this.lightsUp(e, f);
    if (f.relit || this.empty) { this.device.queue.submit([e.finish()]); this.repaint(); return; }
    if (this.fade < FADES && this.beat++ % 2) this.blend(e, 1 / (FADES - this.fade));
    if (this.strip < STRIPS) this.paintStrip(e);
    else if (this.fade >= FADES) {
      this.since += f.dt; const p = this.above.painted, off = Math.hypot(...p.map((v, i) => v - this.painted[i]));
      // The light the northern lights give changes with them: work it out anew now and then, also once after they have gone.
      if (this.step || this.waiting || ((this.shown || this.aglow) && this.since > RELIGHT)) { if (!this.step) { this.since = 0; this.aglow = this.shown; } this.light(e); }
      else if (off > 0.004) this.begin();
    }
    this.device.queue.submit([e.finish()]);
  }

  /** Paint everything at once, a few strips to an order: a weak card must not be held by one for seconds. */
  private repaint() {
    this.begin(); const { device } = this; while (this.strip < STRIPS) { const e = device.createCommandEncoder({ label: 'whole sky' }); this.paintStrip(e); device.queue.submit([e.finish()]); }
    const e = device.createCommandEncoder({ label: 'whole sky' }); this.step = 0; do this.light(e); while (this.step); this.fade = FADES - 1; this.blend(e, 1); device.queue.submit([e.finish()]); this.empty = false;
  }

  private write({ camera: c, aurora }: Now, [jx, jy]: readonly [number, number]) {
    const { data: d, above: a } = this, m = c.matrixWorld.elements, up = Math.tan((c.fov * Math.PI) / 360), side = up * c.aspect;
    d.set([...a.light, this.shown ? aurora : 0, ...a.moon, a.look.stars, ...a.disc, a.look.ambient, ...a.below, Math.log2(FULL / this.wide)]);
    for (let i = 0; i < 3; i++) { d[16 + i] = m[i] * side; d[20 + i] = m[4 + i] * up; d[24 + i] = -m[8 + i] + d[16 + i] * jx + d[20 + i] * jy; } this.device.queue.writeBuffer(this.numbers, 0, d, 0, 32);
  }

  private begin() {
    const { painted, gain, night, weather: w } = this.above; this.strip = 0; this.waiting = true; this.painted = painted;
    this.device.queue.writeBuffer(this.paintIs, 0, new Float32Array([...painted, w.cover, ...w.drift, w.ice, gain, night, 0]));
  }
  private paintStrip(e: GPUCommandEncoder) {
    const wide = this.wide / STRIPS; this.device.queue.writeBuffer(this.paintIs, 36, new Float32Array([wide * this.strip++]));
    this.run(e, 'paint', () => [{ buffer: this.paintIs }, this.billows.createView(), this.round, this.draft.createView()], [wide / 8, this.wide / 24]);
  }

  /** One picture of the northern lights after the other, each of a single moment, while there is anything to see. */
  private lightsUp(e: GPUCommandEncoder, { aurora, dt }: Now) {
    if (!aurora) { this.cut = 0; this.shown = false; return; }
    if (this.north.width === 1) { this.north.destroy(); this.northDraft.destroy(); [this.north, this.northDraft] = this.polar(...NORTH); this.aurora = this.north.createView(); this.groups.clear(); }
    this.time += dt; if (!this.cut) this.moment = this.time; const from = CUTS[this.cut++], to = CUTS[this.cut];
    const now = new ArrayBuffer(16); new Float32Array(now)[0] = this.moment; new Uint32Array(now).set([from, to], 1); this.device.queue.writeBuffer(this.nightIs, 0, now);
    this.run(e, 'curtains', () => [{ buffer: this.nightIs }, this.northDraft.createView()], [Math.ceil((to - from) / 8), NORTH[1] / 8]);
    if (this.cut === CUTS.length - 1) { e.copyTextureToTexture({ texture: this.northDraft }, { texture: this.north }, NORTH); this.halve(e, this.north); this.cut = 0; this.shown = true; }
  }

  /** A sky is painted: work out the light it gives, a piece each time so that no frame has to wait, and then let it fade in. First the sky all round as a cube, then its blurred copies, one for each step of roughness. */
  private light(e: GPUCommandEncoder) {
    const i = this.step - 1; if (i < 0) { this.lightFrom(e); this.step = 1; return; }
    const [, to] = this.lights, wide = Math.ceil((SIDE >> i) / 8);
    this.run(e, i > SMALLEST - DULL ? 'dull' : 'sharp', () => [null, null, null, this.by, { buffer: this.litIs, offset: i * LIT, size: 32 }, null, side(to, i), this.source.createView({ dimension: 'cube' })], [wide, wide, 6], `${i} ${to.label}`);
    if (i < SMALLEST) this.step++; else { this.step = 0; this.fade = 0; }
  }
  private lightFrom(e: GPUCommandEncoder) {
    this.waiting = false; const { ground, even } = this.above, lit = new Float32Array((SMALLEST + 1) * (LIT / 4));
    for (let i = 0; i <= SMALLEST; i++) {
      const rough = 1 - Math.sqrt(1 - i / SMALLEST), dull = i > SMALLEST - DULL;
      lit.set([...ground, rough, ...even, 0, dull ? Math.log2(SIDE / 16) : rough > 0 ? Math.log2(SIDE) + 0.5 * Math.log2(6 / (LOOKS * rough ** 4)) + 0.5 : 0], (i * LIT) / 4);
    }
    this.device.queue.writeBuffer(this.litIs, 0, lit); this.lights.reverse(); const sky = (b: GPUBindGroupLayout, more: [number, GPUBindingResource][]) => this.device.createBindGroup({ layout: b, entries: [[1, this.draft.createView()] as const, [3, this.by] as const, ...more].map(([binding, resource]) => ({ binding, resource })) });
    const first = { buffer: this.litIs, size: 32 }, p = e.beginComputePass({ label: 'light of the sky' });
    p.setPipeline(this.pipes.evened); p.setBindGroup(0, sky(this.pipes.evened.getBindGroupLayout(0), [[4, first], [5, { buffer: this.even }]])); p.dispatchWorkgroups(1);
    p.setPipeline(this.pipes.around); p.setBindGroup(0, sky(this.pipes.around.getBindGroupLayout(0), [[0, { buffer: this.numbers }], [2, this.aurora], [4, first], [5, { buffer: this.even }], [6, side(this.source, 0)]])); p.dispatchWorkgroups(SIDE / 8, SIDE / 8, 6); p.end();
    this.halve(e, this.source);
  }

  /** Move the sky and the light it gives a step towards the newest one. */
  private blend(e: GPUCommandEncoder, share: number) {
    this.fade++; const p = e.beginRenderPass({ label: 'sky fade', colorAttachments: [{ view: this.whole.createView({ mipLevelCount: 1 }), loadOp: 'load', storeOp: 'store' }] });
    p.setPipeline(this.over); p.setBlendConstant([share, share, share, share]); p.setBindGroup(0, this.group('over', this.over, () => [this.draft.createView()])); p.draw(3); p.end(); this.halve(e, this.whole);
    this.device.queue.writeBuffer(this.litIs, LIT * (SMALLEST + 1), new Float32Array([0, 0, 0, 0, 0, 0, share === 1 ? 1 : this.fade / FADES, 0])); const [was, to] = this.lights, all = (t: GPUTexture) => t.createView({ dimension: 'cube' });
    for (let i = 0; i <= SMALLEST; i++) this.run(e, 'between', () => [null, null, null, this.by, { buffer: this.litIs, offset: LIT * (SMALLEST + 1), size: 32 }, null, side(this.cube, i), all(was), all(to)], [Math.ceil((SIDE >> i) / 8), Math.ceil((SIDE >> i) / 8), 6], `${i} ${to.label}`);
  }

  /** The smaller copies, each made from the one before. */
  private halve(e: GPUCommandEncoder, t: GPUTexture) {
    for (let i = 1; i < t.mipLevelCount; i++) this.run(e, 'halve', () => [side(t, i - 1), this.by, side(t, i)], [Math.ceil(Math.max(1, t.width >> i) / 8), Math.ceil(Math.max(1, t.height >> i) / 8), t.depthOrArrayLayers], `${i} ${t.label}`);
  }
  /** Things to read and write by the number of their binding; null where the program has none. They never change, so a group is made once. */
  private group(name: string, pipe: GPUComputePipeline | GPURenderPipeline, what: () => (GPUBindingResource | null)[]) {
    let g = this.groups.get(name); if (!g) this.groups.set(name, g = this.device.createBindGroup({ label: name, layout: pipe.getBindGroupLayout(0), entries: what().flatMap((resource, binding) => (resource ? [{ binding, resource }] : [])) })); return g;
  }
  private run(e: GPUCommandEncoder, name: Name, what: () => (GPUBindingResource | null)[], [x, y, z = 1]: readonly number[], which = '') {
    const p = e.beginComputePass({ label: `sky ${name}` }); p.setPipeline(this.pipes[name]); p.setBindGroup(0, this.group(`${name} ${which}`, this.pipes[name], what)); p.dispatchWorkgroups(x, y, z); p.end();
  }

  /** Behind everything, wherever the depth is still 0. Before what one sees through. */
  behind(p: GPURenderPassEncoder) { p.setPipeline(this.back); p.setBindGroup(0, this.group('behind', this.back, () => [{ buffer: this.numbers }, this.panorama, this.aurora, this.by])); p.draw(3); }
  dispose() { for (const t of [...this.made, this.whole, this.draft, this.north, this.northDraft]) t.destroy(); this.groups.clear(); }
}

/** One size of a picture, all its layers. */
const side = (t: GPUTexture, level: number) => t.createView({ dimension: '2d-array', baseMipLevel: level, mipLevelCount: 1 });
