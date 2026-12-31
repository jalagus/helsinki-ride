// How much of the sky each place round the viewer sees, and what that is worked out from: houses from above, crowns, land, colours of walls and ground. As src/world/skyView.ts does for WebGL, but houses are drawn from the heaps the world lies in.
import * as THREE from 'three';
import type { Around } from '../../world/around';
import type { Parts } from '../../world/parts';
import { LEVELS, passable, STEP as GRID } from '../../world/skyView';
import { SURFACE_COLOURS } from '../../world/surfaces';
import { program } from '../core/shader';
import type { Go, Part } from '../part';
import type { Shape } from '../shapes';

/** Bytes between two sets of numbers, and metres between points from above. */
const STEP = 256, FINE = 2;
/** Crowns by kind: radius and lowest leaves as shares of the height, and how much light is lost per metre: as in skyView.ts. */
const CROWN = { leaf: [0.30, 0.28, 0.13], birch: [0.20, 0.30, 0.10], pine: [0.19, 0.55, 0.13], spruce: [0.17, 0.06, 0.24], alder: [0.22, 0.22, 0.13], apple: [0.38, 0.26, 0.12], bush: [0.4, 0, 0], log: [0, 0, 0], snag: [0, 0, 0] } as const;

/** What the page works out for one square. */
interface Square { mid: readonly [number, number]; half: number; land: GPUTexture; wood: GPUTexture; ground: GPUTexture; free: GPUTexture }
interface Piece { g: THREE.BufferGeometry; m: THREE.Matrix4 }
export class OpenSky {
  /** What light reads: the sky view and the land it belongs to. */ view!: GPUTexture; land!: GPUTexture; mid: readonly [number, number] = [0, 0]; half = 1; on = false;
  /** What thrown light is traced through; it may be a step ahead of the sky view. */ square: Square | null = null; top!: GPUTexture; walls!: GPUTexture; /** Goes up when any of it is another one. */ version = 0;
}
const made = new WeakMap<Go, OpenSky>();
export function openOf(go: Go): OpenSky { let o = made.get(go); if (!o) made.set(go, o = new OpenSky()); return o; }

export function open(go: Go): Part {
  const { device } = go, o = openOf(go), U = GPUTextureUsage, module = program(device, 'maps/open.wgsl'), V = GPUShaderStage.VERTEX, F = GPUShaderStage.FRAGMENT;
  const sheet = (label: string, size: number[], format: GPUTextureFormat, usage: number) => device.createTexture({ label, size, format, usage: usage | U.TEXTURE_BINDING }), layered = { dimension: '2d-array' } as const;
  // Until a first square is known all is open.
  o.view = sheet('sky view', [1, 1, LEVELS.length], 'rgba8unorm', U.COPY_DST); o.land = sheet('land', [1, 1], 'r16float', U.COPY_DST);
  let next: Square | null = null, phase = -1, short = false, m = 0, spare: GPUTexture | null = null, raw: GPUTexture | null = null, roofs: GPUTexture | null = null, undersides: GPUTexture | null = null;
  const pieces = new Map<THREE.Object3D, Piece[]>(), levels = device.createBuffer({ label: 'levels', size: STEP * LEVELS.length, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); let places = device.createBuffer({ label: 'houses', size: STEP * 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const seen = device.createBindGroupLayout({ label: 'land', entries: [{ binding: 0, visibility: F, sampler: {} }, { binding: 1, visibility: F, texture: {} }] }), form = device.createBindGroupLayout({ label: 'houses', entries: [{ binding: 0, visibility: V | F, buffer: { hasDynamicOffset: true, minBindingSize: 64 } }, { binding: 2, visibility: V, buffer: { type: 'read-only-storage' } }, { binding: 4, visibility: V, buffer: { type: 'read-only-storage' } }] });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [seen, form] }), drawn: Record<string, GPURenderPipeline> = {}, run: Record<string, GPUComputePipeline> = {}, depth = (depthCompare: GPUCompareFunction) => ({ format: 'depth32float', depthWriteEnabled: true, depthCompare }) as const;
  const ready = Promise.all([
    device.createRenderPipelineAsync({ label: 'roofs', layout, vertex: { module, entryPoint: 'above' }, depthStencil: depth('greater') }).then((p) => { drawn.roofs = p; }),
    device.createRenderPipelineAsync({ label: 'undersides', layout, vertex: { module, entryPoint: 'above' }, fragment: { module, entryPoint: 'under', targets: [] }, depthStencil: depth('less') }).then((p) => { drawn.under = p; }),
    device.createRenderPipelineAsync({ label: 'walls', layout, vertex: { module, entryPoint: 'walled' }, fragment: { module, entryPoint: 'wall', targets: [{ format: 'rgba8unorm' }] }, depthStencil: depth('greater') }).then((p) => { drawn.walls = p; }),
    ...['both', 'look', 'fill'].map((entryPoint) => device.createComputePipelineAsync({ label: entryPoint, layout: 'auto', compute: { module, entryPoint } }).then((p) => { run[entryPoint] = p; })),
  ]);
  const drop = (s: Square | null) => { if (s) for (const t of [s.wood, s.ground, s.free, s.land]) if (t !== o.land) t.destroy(); };

  go.told.hear({
    roofs(houses, on) {
      if (!on) { pieces.delete(houses); return; } const l: Piece[] = []; houses.updateWorldMatrix(true, true);
      houses.traverse((q) => { const g = (q as THREE.Mesh).geometry; if (!g || (q as THREE.InstancedMesh).isInstancedMesh) return; go.shapes.keep(g); l.push({ g, m: q.matrixWorld.clone() }); }); pieces.set(houses, l);
    },
    *land(a: Around, height, mid): Parts<() => void> {
      const { data } = a, { half } = data.world, wide = (2 * half) / FINE, heights = new Uint16Array(data.heights.length), wood = new Uint16Array(wide * wide * 4), crowns = new Float32Array(wide * wide * 3), paint = new Uint8Array(half * half * 4); let nth = 0;
      for (let i = 0; i < heights.length; i++) { if (!(i & 65535)) yield; heights[i] = THREE.DataUtils.toHalfFloat(data.heights[i]); }
      for (const [x, z, kind, h, r] of data.world.trees) {
        if (!(++nth & 255)) yield; const [broad, low, loss] = CROWN[kind]; if (!loss || h < 3) continue; const g = height(x, z), rad = r ?? broad * h, i0 = (x - mid[0] + half) / FINE, j0 = (z - mid[1] + half) / FINE, k = Math.ceil(rad / FINE);
        for (let j = Math.max(0, Math.floor(j0 - k)); j <= Math.min(wide - 1, j0 + k); j++) for (let i = Math.max(0, Math.floor(i0 - k)); i <= Math.min(wide - 1, i0 + k); i++) {
          const d = Math.hypot(i + 0.5 - i0, j + 0.5 - j0) * FINE; if (d > rad + 0.8) continue; const q = (j * wide + i) * 3, up = g + h * (kind === 'spruce' ? 1 - 0.85 * Math.min(1, d / rad) : 1 - 0.22 * Math.min(1, d / rad) ** 2), from = g + h * low;
          if (up > crowns[q]) crowns[q] = up; crowns[q + 1] = crowns[q + 2] ? Math.min(crowns[q + 1], from) : from; crowns[q + 2] = Math.max(crowns[q + 2], loss);
        }
      }
      for (let i = 0, n = wide * wide; i < n; i++) { if (!(i & 65535)) yield; if (crowns[i * 3 + 2]) for (let c = 0; c < 3; c++) wood[i * 4 + c] = THREE.DataUtils.toHalfFloat(crowns[i * 3 + c]); }
      // The colour of the ground as light, a point per 2 m.
      const colours = SURFACE_COLOURS.map((c) => { const q = new THREE.Color(c); return [q.r, q.g, q.b].map((v) => v * 0.8 * 255); });
      for (let j = 0; j < half; j++) { if (!(j & 127)) yield; for (let i = 0; i < half; i++) { const c = colours[data.surface[j * 4 * half + i * 2]] ?? [5, 8, 8]; paint.set([c[0], c[1], c[2], 255], (j * half + i) * 4); } }
      yield; const free = passable(data.surface, half, wide); yield; const { pictures } = go, land = pictures.numbers(heights, data.size, data.size, 'r16float'); yield; const trees = pictures.numbers(wood, wide, wide, 'rgba16float'); yield; const s: Square = { mid, half, land, wood: trees, ground: pictures.numbers(paint, half, half, 'rgba8unorm', true), free: pictures.numbers(free, wide, wide, 'r8unorm') };
      return () => { if (next && next !== o.square) drop(next); next = s; phase = 0; };
    },
  });

  const room = (s: Square) => {
    const wide = (2 * s.half) / FINE, n = (2 * s.half) / GRID; if (wide === m) return; m = wide; const both = U.RENDER_ATTACHMENT, view = () => sheet('sky view', [n, n, LEVELS.length], 'rgba8unorm', U.STORAGE_BINDING);
    for (const t of [spare, raw, roofs, undersides, o.top, o.walls]) t?.destroy(); roofs = sheet('roofs', [wide, wide], 'depth32float', both); undersides = sheet('undersides', [wide, wide], 'depth32float', both); o.top = sheet('tops of houses', [wide, wide], 'rg32float', U.STORAGE_BINDING); o.walls = sheet('walls', [wide, wide], 'rgba8unorm', both); raw = view(); spare = view();
    const d = new ArrayBuffer(STEP * LEVELS.length); LEVELS.forEach((h, i) => { new Float32Array(d, i * STEP, 2).set([s.half, h]); new Uint32Array(d, i * STEP + 8, 1)[0] = i; }); device.queue.writeBuffer(levels, 0, d);
  };
  const houses = (s: Square) => {
    const { shapes, frames } = go, { heap, heads } = shapes, here: [Shape, THREE.Matrix4][] = []; short = false;
    for (const l of pieces.values()) for (const { g, m: at } of l) { const q = shapes.keep(g); if (!q) { short = true; continue; } const e = at.elements, r = q.ball[3] + Math.hypot(q.ball[0], q.ball[2]); if (q.clusters && Math.abs(e[12] - s.mid[0]) < s.half + r && Math.abs(e[14] - s.mid[1]) < s.half + r) here.push([q, at]); }
    if (here.length * STEP > places.size) { places.destroy(); places = device.createBuffer({ label: 'houses', size: STEP * here.length * 2, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); }
    const d = new Float32Array((here.length * STEP) / 4); here.forEach(([, { elements: e }], k) => { d.set([e[0], e[4], e[8], e[12] - s.mid[0], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14] - s.mid[1], s.half], (k * STEP) / 4); }); if (here.length) device.queue.writeBuffer(places, 0, d);
    const land = go.group(seen, [go.smooth, go.view(s.land)]), of = new Map<GPUBuffer, GPUBindGroup>(), group = (b: GPUBuffer) => { let g = of.get(b); if (!g) of.set(b, g = device.createBindGroup({ layout: form, entries: [{ binding: 0, resource: { buffer: places, size: 64 } }, { binding: 2, resource: { buffer: heads.buffer } }, { binding: 4, resource: { buffer: b } }] })); return g; };
    const draw = (pipe: GPURenderPipeline, to: GPUTexture, clear: number, colour?: GPUTexture) => { frames.draw('sky view', { colorAttachments: colour ? [{ view: go.view(colour), loadOp: 'clear', storeOp: 'store' }] : [], depthStencilAttachment: { view: go.view(to), depthLoadOp: 'clear', depthClearValue: clear, depthStoreOp: 'store' } }, (p) => {
      p.setPipeline(pipe); p.setBindGroup(0, land); here.forEach(([q], k) => { p.setBindGroup(1, group(heap.buffers[q.spot.heap]!), [k * STEP]); p.draw(384, q.clusters, 0, q.head); });
    }); };
    // The walls first: they may use the depth of the roofs, which is drawn anew after them.
    draw(drawn.walls, roofs!, 0, o.walls); draw(drawn.roofs, roofs!, 0); draw(drawn.under, undersides!, 1);
    frames.compute('sky view', (p) => { const pipe = run.both; p.setPipeline(pipe); p.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [[2, roofs!], [3, undersides!], [4, s.free], [5, o.top]].map(([binding, t]) => ({ binding: binding as number, resource: go.view(t as GPUTexture) })) })); p.dispatchWorkgroups(Math.ceil(m / 8), Math.ceil(m / 8)); });
  };
  const look = (s: Square, i: number) => { go.frames.compute('sky view', (p) => {
    const pipe = run.look, n = raw!.width; p.setPipeline(pipe); p.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: go.smooth }, { binding: 1, resource: go.view(s.land) }, { binding: 6, resource: { buffer: levels, offset: i * STEP, size: 16 } }, { binding: 7, resource: go.view(o.top) }, { binding: 8, resource: go.view(s.wood) }, { binding: 9, resource: go.view(raw!, layered) }] })); p.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8));
  }); };
  const done = (s: Square) => {
    go.frames.compute('sky view', (p) => { const pipe = run.fill, n = raw!.width; p.setPipeline(pipe); p.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 9, resource: go.view(spare!, layered) }, { binding: 10, resource: go.view(raw!, layered) }] })); p.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8), LEVELS.length); });
    const was = o.view, old = o.land; o.view = spare!; if (was.width === o.view.width) spare = was; else { was.destroy(); spare = sheet('sky view', [raw!.width, raw!.width, LEVELS.length], 'rgba8unorm', U.STORAGE_BINDING); } o.land = s.land; if (old !== s.land) old.destroy(); o.mid = s.mid; o.half = s.half; o.on = true;
  };
  /** Six heights, one a frame, for on a small card a whole square at once would be felt; all in one frame if there is nothing yet or the eye has jumped. */
  const step = () => {
    const s = next!; if (phase === 0) { room(s); houses(s); const was = o.square; o.square = s; if (was !== s) drop(was); o.version++; } else if (phase <= LEVELS.length) look(s, phase - 1); else { done(s); phase = -1; return; } phase++;
  };
  return {
    name: 'open', stage: 'fields', ready,
    run() {
      // Houses whose shapes were still on their way are looked at again once they have come.
      if (phase < 0 && short && o.square && !go.shapes.waiting) { next = o.square; phase = 0; }
      if (phase >= 0) do step(); while (phase >= 0 && (!o.on || go.f.cut));
    },
    dispose() { drop(o.square); if (next !== o.square) drop(next); for (const t of [o.view, o.land, o.top, o.walls, spare, raw, roofs, undersides]) t?.destroy(); places.destroy(); levels.destroy(); pieces.clear(); made.delete(go); },
  };
}
