// What lies where round the viewer, seen from above: at every point its own class of ground, the nearest other one, and how far off that is. As `GroundMap` in src/world/groundMap.ts, which says what it is for;
// here the ground is drawn from the heaps the world lies in.
import * as THREE from 'three';
import { BROAD, FAR, MAPS } from '../../world/groundMap';
import { program } from '../core/shader';
import type { Go, Part } from '../part';
import type { Shape } from '../shapes';

/** Bytes between two pieces of ground in the list of numbers: no card asks for more. */
const STEP = 256;
interface Piece { g: THREE.BufferGeometry; x: number; y: number; z: number }
export interface AroundMap { /** Two layers of 2048²: near and far. r, g: classes + 1, of 255; b: metres to the other one, of `FAR`; a: the same of `BROAD`. Above Low a third one belongs to maps/streets.ts, which may change the texture for another: the ground has no room for one more picture. */ map: GPUTexture; /** For whoever draws into it: depth of the same size, good for one pass. */ readonly depth: GPUTexture; /** Middles of both. */ at: readonly [THREE.Vector2, THREE.Vector2] }
const made = new WeakMap<Go, AroundMap>();
export const aroundOf = (go: Go) => made.get(go)!;

export function around(go: Go): Part {
  const { device } = go, U = GPUTextureUsage, n = MAPS[0].pixels, module = program(device, 'maps/around.wgsl');
  const sheet = (label: string, format: GPUTextureFormat, layers = 1) => device.createTexture({ label, format, size: [n, n, layers], usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING | (layers > 1 ? U.COPY_SRC : 0) });
  const raw = sheet('classes', 'r8unorm'), high = sheet('classes, height', 'depth32float'), seeds = [sheet('borders', 'rgba8unorm'), sheet('borders', 'rgba8unorm')];
  const at = [new THREE.Vector2(1e6, 1e6), new THREE.Vector2(1e6, 1e6)] as const, held: AroundMap = { map: sheet('ground round the viewer', 'rgba8unorm', MAPS.length), depth: high, at }; made.set(go, held);
  const V = GPUShaderStage.VERTEX, form = device.createBindGroupLayout({ label: 'classes', entries: [{ binding: 0, visibility: V, buffer: { hasDynamicOffset: true, minBindingSize: 32 } }, { binding: 2, visibility: V, buffer: { type: 'read-only-storage' } }, { binding: 4, visibility: V, buffer: { type: 'read-only-storage' } }] });
  let classes: GPURenderPipeline; const whole: Record<string, GPURenderPipeline> = {};
  const ready = Promise.all([
    device.createRenderPipelineAsync({ label: 'classes', layout: device.createPipelineLayout({ bindGroupLayouts: [null, form] }), vertex: { module, entryPoint: 'above' }, fragment: { module, entryPoint: 'classed', targets: [{ format: 'r8unorm' }] }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less-equal' } }).then((p) => { classes = p; }),
    ...['seed', 'jump', 'far'].map((entryPoint) => device.createRenderPipelineAsync({ label: entryPoint, layout: 'auto', vertex: { module, entryPoint: 'all' }, fragment: { module, entryPoint, targets: [{ format: 'rgba8unorm' }] } }).then((p) => { whole[entryPoint] = p; })),
  ]);
  // One line of numbers for each piece, and one for each pass over the whole map.
  const steps = MAPS.map((m) => { const b = device.createBuffer({ label: 'steps', size: STEP * (m.jumps.length + 1), usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), d = new ArrayBuffer(STEP * (m.jumps.length + 1)), size = m.span / m.pixels; [0, ...m.jumps].forEach((s, i) => { new Int32Array(d, i * STEP, 1)[0] = s; new Float32Array(d, i * STEP + 4, 2).set([size / FAR, size / BROAD]); }); device.queue.writeBuffer(b, 0, d); return b; });
  // One list for each map: after a jump both are drawn in one frame, and what is written goes to the card before either.
  const list = (n: number) => device.createBuffer({ label: 'pieces', size: STEP * n, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), places = MAPS.map(() => list(256));

  const pieces = new Map<THREE.Object3D, Piece[]>(), stale = MAPS.map(() => false), drawn = MAPS.map(() => 0);
  go.told.hear({
    ground(o, on) {
      if (!on) { pieces.delete(o); return; } const l: Piece[] = []; o.updateWorldMatrix(true, true);
      // Asked for at once: soon the page lets go of the numbers.
      o.traverse((m) => { const g = (m as THREE.Mesh).geometry; if (!g || (m as THREE.InstancedMesh).isInstancedMesh) return; const e = m.matrixWorld.elements; go.shapes.keep(g); l.push({ g, x: e[12], y: e[13], z: e[14] }); }); pieces.set(o, l);
    },
    changed(x, z, side) { MAPS.forEach((m, k) => { const h = m.span / 2, { x: u, y: v } = at[k]; if (x < u + h && x + side > u - h && z < v + h && z + side > v - h) stale[k] = true; }); },
  });

  const draw = (i: number, eye: THREE.Vector3) => {
    const m = MAPS[i], h = m.span / 2, size = m.span / m.pixels, { frames, shapes } = go, { heap, heads } = shapes;
    // Whole points only, or borders would shimmer from one drawing to the next.
    const x = Math.round(eye.x / size) * size, z = Math.round(eye.z / size) * size; at[i].set(x, z); stale[i] = false; drawn[i] = performance.now();
    const here: [Shape, Piece][] = []; for (const l of pieces.values()) for (const p of l) { const s = shapes.keep(p.g); if (!s) { if (shapes.waiting) stale[i] = true; continue; } const [bx, , bz, r] = s.ball; if (s.clusters && Math.abs(p.x + bx - x) < h + r && Math.abs(p.z + bz - z) < h + r) here.push([s, p]); }
    if (here.length * STEP > places[i].size) { places[i].destroy(); places[i] = list(here.length * 2); }
    // From the middle of the map, so that a millimetre stays one far from the middle of the world.
    const d = new Float32Array((here.length * STEP) / 4); here.forEach(([, p], k) => { d.set([p.x - x, p.y, p.z - z, 1 / h], (k * STEP) / 4); }); if (here.length) device.queue.writeBuffer(places[i], 0, d);
    frames.draw('ground map', { colorAttachments: [{ view: go.view(raw), loadOp: 'clear', storeOp: 'store' }], depthStencilAttachment: { view: go.view(high), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' } }, (p) => {
      p.setPipeline(classes); here.forEach(([s], k) => { p.setBindGroup(1, device.createBindGroup({ layout: form, entries: [{ binding: 0, resource: { buffer: places[i], size: 32 } }, { binding: 2, resource: { buffer: heads.buffer } }, { binding: 4, resource: { buffer: heap.buffers[s.spot.heap]! } }] }), [k * STEP]); p.draw(384, s.clusters, 0, s.head); });
    });
    const pass = (what: string, to: GPUTextureView, step: number, from?: GPUTexture) => { const pipe = whole[what]; frames.draw('ground map', { colorAttachments: [{ view: to, loadOp: 'clear', storeOp: 'store' }] }, (p) => {
      p.setPipeline(pipe); p.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 1, resource: go.view(raw) }, ...(from ? [{ binding: 0, resource: { buffer: steps[i], offset: step * STEP, size: 16 } }, { binding: 2, resource: go.view(from) }] : [])] })); p.draw(3);
    }); };
    pass('seed', go.view(seeds[0]), 0); m.jumps.forEach((_, k) => { pass('jump', go.view(seeds[1]), k + 1, seeds[0]); seeds.reverse(); }); pass('far', go.view(held.map, { dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }), 0, seeds[0]);
  };
  const eye = new THREE.Vector3();
  return {
    name: 'around', stage: 'fields', ready,
    run() {
      go.f.camera.getWorldPosition(eye);
      // One at a time, so that no frame has to wait for both; blocks come in crowds.
      const i = MAPS.findIndex((m, k) => Math.hypot(eye.x - at[k].x, eye.z - at[k].y) >= m.step || (stale[k] && performance.now() - drawn[k] > 100 + k * 300)); if (i < 0) return;
      const jumped = Math.hypot(eye.x - at[1].x, eye.z - at[1].y) > 200; draw(i, eye); if (i === 0 && jumped) draw(1, eye);
    },
    dispose() { for (const t of [raw, high, ...seeds, held.map]) t.destroy(); for (const b of [...steps, ...places]) b.destroy(); pieces.clear(); },
  };
}
