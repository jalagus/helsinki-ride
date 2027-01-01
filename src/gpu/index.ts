// The renderer of our own on WebGPU: `?gpu=1`. See docs/webgpu.md. This file holds it together; what it does stands in the parts (parts.ts, world.ts).
import * as THREE from 'three';
import type { Drawing, Frame } from '../draw/drawing';
import { woodsOf } from './adapter';
import { alone } from './core/alone';
import { beside, standIn } from './aside';
import { type Card, openCard } from './core/device';
import { Pictures } from './core/pictures';
import { Frames } from './frame';
import { FRAME, Go, type Part, STAGES } from './part';
import { PARTS } from './parts';
import { farTrees, keepTree } from './plants/woods';
import { World } from './world';

/** `quality`: what the player has chosen, if that is known already. */
export async function open(canvas: HTMLCanvasElement, quality?: Frame['quality']): Promise<Drawing | null> {
  const asked = new URLSearchParams(location.search), card = await openCard(asked.has('floor'), asked.get('without')?.split(',')); if (typeof card === 'string') { console.warn(`The new graphics cannot start: ${card}. The game goes on with the old ones.`); return null; }
  const g = new Gpu(canvas, card, quality); await g.ready; return g;
}

/** Milliseconds on the page's thread that a frame is to stay within, and the most and the least of them that go into what may wait. */
const PAGE = 7.5, MOST = 5, LEAST = 1.5;
/** Megabytes for shapes by quality; `?budget=200` sets another. What does not fit is let go from the far end (`tight` in stream.ts). At the densest places of the world all within reach takes 520, 720, 850 and 880, and on Low 100 more where the game has come down from a finer quality, for the shapes of all people stay. */
const BUDGET: Record<Frame['quality'], number> = { low: 700, medium: 800, high: 1000, ultra: 1600 };
const NEAR = 0.2; // metres, as in `wayTo`

interface Ears { tell?: (why: GPUDeviceLostInfo) => void; stop?: () => void }
const PULSE = 1000; // milliseconds
/** Tells `ears` when the card is lost, by asking for its pulse: it fails at once on a card that is gone. Nobody may simply wait for `device.lost`: when a page is closed Chrome puts whoever waits into a queue that never runs again, and keeps all of the page for it, half a gigabyte each time it is loaded. After the third or fourth time it ended the tab. */
function hear(device: GPUDevice, ears: Ears) {
  const b = device.createBuffer({ label: 'pulse', size: 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }); let next: ReturnType<typeof setTimeout>;
  const feel = () => { b.mapAsync(GPUMapMode.READ).then(() => { b.unmap(); next = setTimeout(feel, PULSE); }, () => { if (ears.tell) void device.lost.then((why) => ears.tell?.(why)); }); };
  feel(); ears.stop = () => { ears.tell = undefined; clearTimeout(next); b.destroy(); };
}

class Gpu implements Drawing {
  readonly name = 'webgpu'; readonly ready: Promise<unknown>; private gone = false; private hears?: () => void; private ears: Ears = {};
  /** Also tells whoever asks only after it has happened: a card may go while the game is still starting. */
  set onLost(f: (() => void) | undefined) { this.hears = f; if (this.gone) f?.(); } get onLost() { return this.hears; }
  private go: Go; private world: World; private parts: Part[]; private numbers: GPUBuffer; private data = new Float32Array(FRAME); private page = 0; private longest = 0; private over = false; private asked = 0; private table: GPUTexture; private tableOf: THREE.Texture | null = null;
  /** Milliseconds on the page's thread in the last frame: the scene's places, new shapes, looking through the scene, then each part, and handing it over. */ readonly pieces: Record<string, number> = {}; private must = 0; private at = 0;
  private piece(name: string) { const now = performance.now(); this.pieces[name] = now - this.at; this.at = now; }
  private still = new THREE.Matrix4(); private stood = new THREE.Vector3();
  constructor(private canvas: HTMLCanvasElement, readonly card: Card, quality?: Frame['quality']) {
    const { device, format } = card, context = canvas.getContext('webgpu')!; context.configure({ device, format, viewFormats: [`${format}-srgb` as GPUTextureFormat], alphaMode: 'opaque' });
    this.ears.tell = (why) => { if (why.reason !== 'destroyed' && !this.over) { const last = card.last?.(); console.error(`The graphics card is lost: ${why.message}${last ? `\n${last}` : ''}`); if (last) void fetch('/reports/hang', { method: 'POST', keepalive: true, body: `${location.search} ${document.title} ${why.message}\n${last}` }).catch(() => {}); this.gone = true; this.hears?.(); } }; hear(device, this.ears);
    const pictures = new Pictures(device), go = this.go = new Go(card, pictures, new URLSearchParams(location.search).has('full'), quality); go.frames = new Frames(device, card.has.has('timestamp-query') && new URLSearchParams(location.search).has('times')); /* asking for the times costs 3 ms a frame on an M3 Pro */ go.screen = () => context.getCurrentTexture().createView({ format: `${format}-srgb` as GPUTextureFormat });
    this.numbers = device.createBuffer({ label: 'frame', size: FRAME * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.table = pictures.numbers(new Float32Array(16), 4, 1, 'rgba32float');
    const asked = new URLSearchParams(location.search); this.world = new World(go, (this.asked = Number(asked.get('budget'))) * 1e6 || BUDGET.ultra * 1e6); go.shapes = this.world.adapter.shapes; go.shapes.heap.page = go.lean.page; pictures.small = go.lean.leaves; pictures.swapped = (old, now) => { go.drop(old); this.world.adapter.swapped(old, now); }; const all = [...this.world.parts, ...PARTS.map((make) => make(go))]; for (const p of all) go.announce(p.makes); this.parts = STAGES.flatMap((s) => all.filter((p) => p.stage === s));
    this.ready = Promise.all(this.parts.map((p) => p.ready)).catch((e: Error) => { console.error(`Shader Error: ${e.message}`); throw e; });
  }

  get fields() { return this.go.told; }
  readonly alone = alone;
  readonly instead = (alone ? standIn : beside)((g, sent) => { this.world.adapter.shapes.keep(g, sent); keepTree(this.go, g); }, () => this.world.adapter.shapes.settled());
  ahead(o: THREE.Object3D) { return this.world.adapter.ahead(o); }
  resize(w: number, h: number, outW: number, outH: number) {
    const most = this.card.device.limits.maxTextureDimension2D, fit = (n: number) => Math.max(1, Math.min(most, Math.round(n))), out: [number, number] = [fit(outW), fit(outH)];
    // Until frames are blended the world is drawn as fine as the screen.
    this.go.resize(this.go.blends ? [fit(w), fit(h)] : out, out); if (this.canvas.width !== out[0]) this.canvas.width = out[0]; if (this.canvas.height !== out[1]) this.canvas.height = out[1];
  }

  private write(f: Frame) {
    const { data, go } = this, { camera: c, look } = f, up = Math.tan((c.fov * Math.PI) / 360), side = up * c.aspect, m = c.matrixWorld.elements, woods = f.plants && woodsOf(f.plants), light = look.sun.map((v) => v * look.power), [w, h] = go.size, [sx, sy] = go.jitter?.(go.count) ?? [0, 0], shake = [(sx * 2) / w, (-sy * 2) / h];
    // Depth runs from 1 at the eye to 0 without end. The shake of the frame moves everything by less than a point.
    const turn = new THREE.Matrix4().extractRotation(c.matrixWorld).transpose(), still = new THREE.Matrix4().set(1 / side, 0, 0, 0, 0, 1 / up, 0, 0, 0, 0, 0, NEAR, 0, 0, -1, 0).multiply(turn), eye = c.getWorldPosition(new THREE.Vector3()), first = go.count === 0;
    data.set(new THREE.Matrix4().set(1, 0, 0, shake[0], 0, 1, 0, shake[1], 0, 0, 1, 0, 0, 0, 0, 1).multiply(still).elements, 0); if (first) { this.still.copy(still); this.stood.copy(eye); }
    data.set([m[12], m[13], m[14], f.time, f.sun.x, f.sun.y, f.sun.z, look.exposure * 0.42, ...light, look.haze], 16); const day = 0.25 * look.ambient * Math.max(0.01, look.sky);
    data.set([0.17 * day, 0.36 * day, 0.75 * day, f.dark, 0.62 * day, 0.72 * day, 0.80 * day, farTrees(go) ? woods?.swap.value ?? 55 : 1e5 /* no picture yet: the trees themselves stay */, woods?.close.value ?? 24, woods?.half.value.x ?? 0.6, woods?.half.value.y ?? 0.8, go.count % 65536], 28);
    data.set([m[0] * side, m[1] * side, m[2] * side, woods?.shade.value ?? 40, m[4] * up, m[5] * up, m[6] * up, go.blends ? 1 : 0, -m[8], -m[9], -m[10], f.weather.mist], 40);
    // The sides of the view, each as the way inwards.
    const x = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), y = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1), z = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 2).negate(), v = new THREE.Vector3(), sides: [THREE.Vector3, number][] = [[x, side], [x, -side], [y, up], [y, -up]];
    sides.forEach(([a, k], i) => { v.copy(z).multiplyScalar(Math.abs(k)).addScaledVector(a, -Math.sign(k)).normalize().toArray(data, 52 + i * 4); });
    data.set(this.still.elements, 68); eye.clone().sub(this.stood).toArray(data, 84); data.set([f.dt, w, h, 1 / w, 1 / h, shake[0], shake[1], f.cut || first ? 1 : 0, look.lamps, 0, 0, 0, 0, -m[8], -m[9], -m[10], f.bank, go.lean.melts, f.quality === 'low' ? 0 : 1, 0, 0], 87); this.still.copy(still); this.stood.copy(eye); this.card.device.queue.writeBuffer(this.numbers, 0, data);
  }

  /** Tables of numbers that the page made once at start, brought over. */
  private bring(f: Frame) {
    if (!f.plants) return; const woods = woodsOf(f.plants), { pictures } = this.go;
    if (this.tableOf !== woods.table.value) { this.tableOf = woods.table.value; this.table = pictures.of(this.tableOf)!; }
  }

  /** Milliseconds of this frame for what may wait: shapes, blocks to come, maps. What must be done took so long the last time; together they are to stay within `PAGE`. A slow machine gives at least a tenth of its long frames, or its world would never stand. */
  private share(dt: number) { return Math.min(MOST, Math.max(LEAST, dt * 100, PAGE - this.must)); }
  frame(f: Frame) {
    const { go, world } = this, from = this.at = performance.now(); go.f = f; go.sweep(); go.leaning.follow(f.quality, from / 1000); { const { heap } = world.adapter.shapes; heap.budget = (this.asked || BUDGET[f.quality]) * 1e6; heap.page = go.lean.page; const { pictures } = go; pictures.small = go.lean.leaves; pictures.fit(); world.chooser.shared.out.most = go.lean.lists; } this.bring(f); f.scene.updateMatrixWorld(); f.camera.updateMatrixWorld(); this.piece('places'); const share = go.spare = this.share(f.dt); go.wait(() => { world.adapter.note(f.time, f.camera.position, performance.now() + share * 0.3); }); this.piece('note'); go.wait(() => { world.adapter.shapes.work(share * 0.5); }); this.piece('shapes'); world.look(f); this.piece('look'); this.write(f);
    go.data = this.data; go.numbers = this.numbers; go.twigs = go.view(this.table); go.frameGroup = go.group(go.frameLayout, [this.numbers, go.round, go.twigs]); go.frames.begin(); for (const p of this.parts) { p.run(go); this.piece(p.name); } world.chooser.count(go.frames.encoder); go.frames.end(); world.chooser.counted(); go.count++; this.piece('send');
    const ms = performance.now() - from; this.must = Math.max(ms - go.waited, this.must * 0.9); go.waited = 0; this.page = this.page ? this.page * 0.9 + ms * 0.1 : ms; this.longest = Math.max(this.longest, ms);
  }
  done() { return this.card.device.queue.onSubmittedWorkDone(); }
  full() { const { heap } = this.world.adapter.shapes; return heap.used / heap.budget; }
  /** `longest`: the longest piece on the page's thread since this was last asked. */
  times() { const { longest } = this; this.longest = 0; return { ...this.go.frames.times, page: this.page, longest, ...this.world.counts }; }
  /** What is not drawn yet, for whoever looks into it from the console. */
  get missing() { return Object.fromEntries(this.world.adapter.missing); }
  /** Lists and materials that nobody reads, see `Adapter.spare`. */
  get spare() { return Object.fromEntries(this.world.adapter.spare); }
  get lists() { return this.world.chooser.lists; }
  set lists(on: boolean) { this.world.chooser.lists = on; }
  dispose() { this.over = true; this.ears.stop?.(); for (const p of this.parts) p.dispose?.(); this.world.dispose(); this.go.dispose(); this.go.pictures.dispose(); this.card.device.destroy(); }
}
