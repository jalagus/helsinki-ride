// Draws all that stands and moves in the world: into the matter pictures, and glass over the lit one.
import { Vector3 } from 'three';
import type { Frame } from '../draw/frame';
import { Adapter, type Item } from './adapter';
import { Chooser } from './choose';
import { FAMILIES } from './cluster';
import { program } from './core/shader';
import { headlampsOf } from './headlamps';
import { beams } from './passes/beams';
import { DRAWN, type KindShader, PLAIN } from './kinds/table';
import { lightsOf, type Lights } from './lights';
import { DEPTH, LIT, matterTargets } from './matter';
import { Mirrored } from './mirror';
import { FRAME, type Go, type Part } from './part';
import { RINGS, Rings } from './rings';

/** Bytes of one heap of shapes; the floor allows 128 MB. */
const HEAP = 256 * 2 ** 20;

/** A ring of the sun's shadow: what it sees, and `Frame` as it needs it. */
interface Shade { chooser: Chooser; items: Item[]; numbers: GPUBuffer; group: GPUBindGroup }

export class World {
  readonly adapter: Adapter; readonly chooser: Chooser; readonly parts: Part[]; private pipes = new Map<string, GPURenderPipeline>(); private items: Item[] = []; private rings = new Rings(); private eye = new Vector3(); private shades: Shade[]; private lights: Lights; private data = new Float32Array(FRAME); private below = new Mirrored(); private under: Shade;
  constructor(private go: Go, budget: number) {
    const { device, card } = go; this.adapter = new Adapter(device, go.pictures, Math.min(card.heap, HEAP), budget, () => { this.chooser?.renew(); for (const s of [...(this.shades ?? []), ...(this.under ? [this.under] : [])]) s.chooser.renew(); }); this.chooser = new Chooser(go, this.adapter); this.lights = lightsOf(go);
    this.shades = this.rings.all.map((_, i) => { const numbers = device.createBuffer({ label: `ring ${i}`, size: FRAME * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); return { chooser: new Chooser(go, this.adapter, true, this.chooser.shared), items: [], numbers, group: null as unknown as GPUBindGroup }; });
    const targets = matterTargets(card.glow), { chooser } = this, few = targets.slice(0, 5), low = device.createBuffer({ label: 'mirror', size: FRAME * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), under = this.under = { chooser: new Chooser(go, this.adapter, false, chooser.shared), items: [], numbers: low, group: null as unknown as GPUBindGroup };
    go.thin = (p) => { const some = chooser.batches.some((b) => b.thin); if (p && some) for (const how of go.lean.bars ? ['thin', 'mark'] as const : ['thin'] as const) this.draw(p, chooser, go.frameGroup, how, this.lights.group(chooser.ownBuffer, 'hazedWas')); return some; };
    go.ponds = (p) => { const some = chooser.batches.filter((b) => b.clear && (b.shader.behind || b.shader.pane)); if (p) { p.setBindGroup(0, go.frameGroup); p.setBindGroup(2, chooser.bare); for (const b of some) { p.setPipeline(this.pipes.get(`${b.shader.file} ${b.family} top ${b.lists}`)!); chooser.draw(p, b); } } return some.length > 0; };
    this.parts = [
      { name: 'shadows', stage: 'shadows', ready: Promise.all([chooser.ready, under.chooser.ready, ...this.shades.map((s) => s.chooser.ready), this.compile(go)]), run: (g) => { this.shadows(g); } },
      // What the water mirrors, half as fine: whoever draws the water takes `mirror` and `mirrorDepth` (the first made by the light pass) when `go.mirror` is there.
      // It is drawn before the view itself chooses, for all views share their lists and the view needs its own until its glass is drawn.
      { name: 'mirror', stage: 'choose', makes: { ...Object.fromEntries(few.map(([n, format]) => [`mirror ${n}`, { format, size: 'half' as const, by: 'draw' as const }])), mirrorDepth: { format: DEPTH, size: 'half', by: 'draw' }, mirror: { format: LIT, size: 'half', by: 'both' } }, run: (g) => {
        if (!g.mirror) return; const group = g.group(g.frameLayout, [low, g.round, g.twigs]); under.chooser.choose(g.frames, group);
        g.frames.draw('mirror', { colorAttachments: few.map(([n]) => ({ view: g.view(`mirror ${n}`), loadOp: 'clear', storeOp: 'store' })), depthStencilAttachment: { view: g.view('mirrorDepth'), depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' } }, (p) => { this.draw(p, under.chooser, group, 'mirror'); });
      } },
      { name: 'choose', stage: 'choose', run: (g) => { chooser.choose(g.frames, g.frameGroup); } },
      { name: 'matter', stage: 'matter', makes: { ...Object.fromEntries(targets.map(([n, format]) => [n, { format, size: 'drawn' as const, by: 'draw' as const }])), depth: { format: DEPTH, size: 'drawn', by: 'draw' } }, run: (g) => {
        g.frames.draw('matter', { colorAttachments: targets.map(([n]) => ({ view: g.view(n), loadOp: 'clear', storeOp: 'store' })), depthStencilAttachment: { view: g.view('depth'), depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' } }, (p) => { this.draw(p, chooser, g.frameGroup, 'matter'); });
      } },
      beams(go, this.adapter),
      { name: 'clear', stage: 'clear', run: (g) => { if (chooser.batches.some((b) => b.clear)) g.frames.draw('clear', { colorAttachments: [{ view: g.view('lit'), loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: g.view('depth'), depthReadOnly: true } }, (p) => { this.draw(p, chooser, g.frameGroup, 'clear', this.lights.group(chooser.ownBuffer)); }); } },
    ];
  }
  private draw(p: GPURenderPassEncoder, c: Chooser, frame: GPUBindGroup, how: 'matter' | 'clear' | 'thin' | 'mark' | 'shade' | 'mirror', lights?: GPUBindGroup) {
    p.setBindGroup(0, frame); let pipe = '', group: GPUBindGroup | null = null; for (const b of c.batches) {
      if (b.clear !== (how === 'clear') || b.thin !== (how === 'thin' || how === 'mark')) continue; const want = `${b.shader.file} ${b.family} ${b.solid ? 'solid' : how} ${b.lists}`; if (want !== pipe) p.setPipeline(this.pipes.get(pipe = want)!); if (b.group !== group) p.setBindGroup(2, group = b.group); c.draw(p, b, lights);
    }
  }
  /** All views are filled in first, for they share lists that may have to grow; then ring by ring is chosen and drawn. */
  private shadows(g: Go) {
    const { rings, lights, shades, data } = this; this.chooser.fill(g, this.items); headlampsOf(g).pick(this.adapter.beams.cone, g.f.camera.getWorldPosition(this.eye), g.f.quality === 'low'); lights.send(rings); rings.all.forEach((q, i) => { const s = shades[i]; if (!q.now) return; s.chooser.fill(g, s.items); data.set(g.data); rings.frame(q, data); g.device.queue.writeBuffer(s.numbers, 0, data); });
    if (g.mirror) { const { width, height } = g.texture('mirrorDepth'); this.under.chooser.fill(g, this.under.items); data.set(g.data); this.below.frame(data, width, height); g.device.queue.writeBuffer(g.mirror, 0, data); }
    rings.all.forEach((q, i) => {
      const to = lights.ring(i, rings.pixels); if (!q.now) return; const s = shades[i], group = g.group(g.frameLayout, [s.numbers, g.round, g.twigs]); s.chooser.choose(g.frames, group);
      g.frames.draw(`ring ${i}`, { colorAttachments: [], depthStencilAttachment: { view: to, depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' } }, (p) => { this.draw(p, s.chooser, group, 'shade'); });
    });
  }
  /** All pipelines are known at start: no block brings one. */
  private async compile(go: Go) {
    const { device } = go, { chooser, lights } = this, targets = matterTargets(go.card.glow).map(([, format]) => ({ format })), over: GPUBlendState = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } }, covers: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, glass: GPUBlendState = { ...over, alpha: covers }, full: GPUBlendState = { color: covers, alpha: covers }, jobs: Promise<unknown>[] = [], bare = device.createBindGroupLayout({ entries: [] });
    for (const k of new Set<KindShader>([PLAIN, ...Object.values(DRAWN)])) {
      const module = program(device, k.file), shade = k === PLAIN || !!k.shade, hows = [['matter', false], ['matter', true], ['mirror', false], ['mirror', true], ['clear', false], ...(k.thin ? [['thin', false], ['thin', true], ['mark', false], ['mark', true]] : []), ...(k.behind || k.pane ? [['top', false]] : []), ...(shade ? [['shade', false], ['shade', true], ['solid', false], ['solid', true]] : [])] as ['matter' | 'mirror' | 'clear' | 'thin' | 'mark' | 'shade' | 'solid' | 'top', boolean][];
      for (const f of k.families ?? FAMILIES) for (const [how, lists] of hows) {
        if (how === 'mirror' && f === 'twig') continue;
        const dark = how === 'shade' || how === 'solid', veil = how === 'thin' || how === 'mark', laid = how === 'clear' || veil, layout = device.createPipelineLayout({ bindGroupLayouts: [go.frameLayout, chooser.world, how === 'solid' || how === 'top' ? bare : chooser.layoutOf(k), laid ? lights.layout : chooser.own] });
        jobs.push(device.createRenderPipelineAsync({
          label: `${k.file} ${f} ${how}`, layout, vertex: { module, entryPoint: f, constants: { LISTS: lists ? 1 : 0, SHADE: dark ? 1 : 0, MIRROR: how === 'mirror' ? 1 : 0, THIN: veil ? 1 : 0 } },
          ...(how === 'solid' || (how === 'top' && !k.pane) ? {} : { fragment: { module, entryPoint: laid || how === 'top' ? `${how}_` : how === 'mirror' ? 'matter' : how, constants: { SHADE: dark ? 1 : 0, MIRROR: how === 'mirror' ? 1 : 0, THIN: veil ? 1 : 0 }, targets: how === 'mark' ? [{ format: LIT, writeMask: GPUColorWrite.ALPHA }] : laid ? [{ format: LIT, blend: how !== 'clear' ? over : k.adds ? full : glass }] : dark || how === 'top' ? [] : how === 'mirror' ? targets.slice(0, 5) : targets } }), depthStencil: { format: DEPTH, depthWriteEnabled: !laid, depthCompare: 'greater', ...(k.lies && { depthBias: 2, depthBiasSlopeScale: 2 }) },
        }).then((p) => { this.pipes.set(`${k.file} ${f} ${how} ${lists}`, p); }));
      }
    } await Promise.all(jobs);
  }
  /** What is there and in view, near things first and glass last, from afar; and what casts the shadows of the rings that are drawn anew. */
  look(f: Frame) {
    const { items, rings, shades } = this; items.length = 0; for (const s of shades) s.items.length = 0; rings.place(f); this.below.place(f); this.under.items.length = 0; this.go.mirror = this.below.on ? this.under.numbers : null; this.adapter.look(f.scene, f.camera, f.time, items, rings.all.flatMap((ring, i) => (ring.now ? [{ ring, wide: i === RINGS - 1, items: shades[i].items }] : [])), this.below.on ? { sight: this.below, items: this.under.items } : undefined);
    // What lies on the ground comes before all glass.
    const lies = (t: Item) => (t.kind === 'decal' ? 1 : 0); items.sort((a, b) => (a.clear === b.clear ? (a.clear ? lies(b) - lies(a) || b.far - a.far : a.family === b.family ? a.far - b.far : a.family < b.family ? -1 : 1) : a.clear ? 1 : -1)); for (const s of shades) s.items.sort((a, b) => (a.holes === b.holes ? 0 : a.holes ? 1 : -1));
  }
  get counts() { const { shapes } = this.adapter; return { meshes: this.items.length, mirrored: this.under.items.length, casting: this.shades.reduce((n, q) => n + q.items.length, 0), ...this.chooser.counts, shapes: shapes.held, waiting: shapes.waiting, megabytes: shapes.bytes / 1e6, heaps: shapes.heap.held / 1e6 }; }
  dispose() { this.adapter.dispose(); this.chooser.dispose(); for (const s of this.shades) { s.chooser.dispose(); s.numbers.destroy(); } this.lights.dispose(); this.under.chooser.dispose(); this.under.numbers.destroy(); }
}
