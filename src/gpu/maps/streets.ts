// What the ways of the map say about the asphalt round the viewer: where in their lanes wheels run, and how old each street's surface is. A street was laid in one piece: it is one shade from seam to seam, and never
// changes in clouds. Drawn from the same lines cars drive along, so the tracks lie where they really go. Low does without, and wears by the distance to the kerb.
import { laneOf, WAYS } from '../../game/ways';
import type { Edge } from '../../world/data';
import { MAPS } from '../../world/groundMap';
import { nearWays } from '../../world/nearWays';
import { program } from '../core/shader';
import type { Go, Part } from '../part';
import { aroundOf } from './around';
import { ageOf, cutsOf } from './cuts';

/**
 * Points across each of the two maps, which lie where those of maps/around.ts do: 12 cm and 62 cm. Distances may be blended between points. Both lie side by side in the first rows of that one's third layer.
 * r: metres to the middle of the nearest lane, of 4; g: age of the street; b: age of the path, from 0, laid this year, to 1; a: 1 where cars stop, at the end of a lane.
 * Below the near one, for the same square: r: metres to the edge of a cut, half a metre each way from 0.5, less inside; g: age of what fills it; b: the same metres to the nearest seam or crack, across it; a: what that is.
 * Below the far one, again for the near square: r the same of iron covers; g: up to a half, metres to where wheels go on a path, of 2, and above it how far under no tree, where streets run; b: metres along the street to a drain; a: 1 near one.
 */
const PIXELS = 1024, WIDE = 9, LAYER = 2;

export function streets(go: Go): Part {
  const { device } = go, U = GPUTextureUsage, module = program(device, 'maps/streets.wgsl'), held = aroundOf(go);
  const at = MAPS.map(() => [NaN, NaN]); let lists: readonly (readonly Edge[])[] = [], room = 512, drawn: readonly (readonly Edge[])[] = [];
  const list = () => device.createBuffer({ label: 'streets', size: room * 32, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }), lines = MAPS.map(list), gone: GPUBuffer[] = []; // what this frame may still read goes with the next
  const own = MAPS.map((m) => { const b = device.createBuffer({ label: 'streets', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(b, 0, new Float32Array([2 / m.span, 0, 0, 0])); return b; });
  const buffers: GPUVertexBufferLayout[] = [{ arrayStride: 32, stepMode: 'instance', attributes: [0, 1].map((i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' as const })) }];
  const layout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: {} }] }), pipes: Record<string, GPURenderPipeline> = {};
  /** What is drawn, in order: into which quarter, how its corners are found, and which numbers it writes. */
  const KINDS = [['street', 'line', 11], ['path', 'line', 4], ['cut', 'strip', 3], ['seam', 'strip', 12], ['cut', 'strip', 3], ['drain', 'strip', 12], ['tree', 'round', 2], ['wheel', 'strip', 2]] as const, deep = (on: boolean): GPUDepthStencilState => ({ format: 'depth32float', depthWriteEnabled: on, depthCompare: on ? 'less' : 'always' });
  const ready = Promise.all([...KINDS.filter((_, i) => i !== 4).map(([entryPoint, corners, writeMask]) => device.createRenderPipelineAsync({
    label: 'streets', layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }), vertex: { module, entryPoint: corners, buffers }, fragment: { module, entryPoint, targets: [{ format: 'rgba8unorm', writeMask }] }, primitive: { topology: 'triangle-strip' }, depthStencil: deep(true) }).then((p) => { pipes[entryPoint] = p; })),
  ...['none', 'bare'].map((entryPoint) => device.createRenderPipelineAsync({ label: 'streets', layout: 'auto', vertex: { module, entryPoint: 'all' }, fragment: { module, entryPoint, targets: [{ format: 'rgba8unorm' }] }, depthStencil: deep(false) }).then((p) => { pipes[entryPoint] = p; }))]);
  go.told.hear({ streets(l) { lists = l; ends = new Map(); for (const edges of l) for (const e of edges) if (WAYS.car.has(e.k) && !e.x) for (const n of [e.a, e.b]) ends.set(n, (ends.get(n) ?? 0) + 1); } });
  /** Trees by squares of 32 m, for what they drop on the streets below. */ let woods = new Map<string, number[]>(); const wood = (x: number, z: number) => `${x >> 5},${z >> 5}`;
  go.told.hear({ *land({ data }) {
    const now = new Map<string, number[]>(); let n = 0; for (const [x, z, kind, h, r] of data.world.trees) { if (!(++n & 1023)) yield; if (kind === 'bush' || h < 3) continue; const k = wood(x, z), l = now.get(k); if (l) l.push(x, z, r ?? 0.2 * h); else now.set(k, [x, z, r ?? 0.2 * h]); }
    return () => { woods = now; for (const a of at) a[0] = NaN; };
  } });
  /** How many streets meet at each corner. */ let ends = new Map<number, number>();

  /** Stretches within a square, in the order of `KINDS`; each as eight numbers. */
  const near = (x: number, z: number, h: number, fine: boolean) => {
    const out: number[][] = KINDS.map(() => []), [roads, paths] = out, r = h + WIDE, away = (a: number, b: number, c: number, d: number) => Math.min(a, c) > x + r || Math.max(a, c) < x - r || Math.min(b, d) > z + r || Math.max(b, d) < z - r;
    const put = (to: number[], p: readonly (readonly number[])[], age: number, yields: number, stops: (i: number) => number) => { for (let i = 1; i < p.length; i++) { const [a, b] = p[i - 1], [c, d] = p[i]; if (!away(a, b, c, d)) to.push(a - x, b - z, c - x, d - z, age, yields, stops(i - 1), stops(i)); } };
    const some = (to: number[], l: number[]) => { for (let i = 0; i < l.length; i += 8) if (!away(l[i], l[i + 1], l[i + 2], l[i + 3])) to.push(l[i] - x, l[i + 1] - z, l[i + 2] - x, l[i + 3] - z, l[i + 4], l[i + 5], l[i + 6], l[i + 7]); };
    for (const edges of lists) for (const i of nearWays(edges).in(x - r, z - r, x + r, z + r)) {
      const e = edges[i]; if (e.t) continue; const age = ageOf(e); if (fine) { const c = cutsOf(e); some(out[2], c.cuts); some(out[3], c.seams); some(out[4], c.covers); some(out[5], c.drains); }
      if (!WAYS.car.has(e.k) || e.x) { if (e.k === 'service') put(roads, e.p, age, 3, () => -1); else put(paths, e.p, age, 0, () => 0);
        // On a broad path the cars of whoever looks after it have left two lines, on a narrow one there is a single line of bicycles.
        if (fine) for (const side of e.w >= 2.8 ? [-0.72, 0.72] : [0]) { const l = e.p, far = l.map(([a, b], i) => { const [c, d] = l[Math.max(0, i - 1)], [u, v] = l[Math.min(l.length - 1, i + 1)], n = Math.hypot(u - c, v - d) || 1; return [a - ((v - d) / n) * side, b + ((u - c) / n) * side]; }); put(out[7], far, 0, 0, () => 0); } continue; }
      // Where two streets meet the larger one runs through, and the tracks of the other end at it.
      const yields = /secondary|motorway/.test(e.k) ? 0 : e.k === 'tertiary' ? 0.6 : 1.5;
      for (const dir of e.o ? [1] as const : [1, -1] as const) {
        const l = laneOf(e, dir), far = [0], corner = (ends.get(dir > 0 ? e.b : e.a) ?? 0) > 2 ? (yields ? 1 : 0.6) : 0; for (let k = 1; k < l.length; k++) far.push(far[k - 1] + Math.hypot(l[k][0] - l[k - 1][0], l[k][1] - l[k - 1][1]));
        put(roads, l, age, yields, (k) => corner * Math.max(0, 1 - Math.max(0, (dir > 0 ? far[far.length - 1] - far[k] : far[k]) - 7) / 22));
      }
    }
    // Only trees that reach over a street: in a wood there are thousands.
    if (fine) {
      const by = new Set<string>(); for (let i = 0; i < roads.length; i += 8) { const [a, b, c, d] = roads.slice(i, i + 4), n = Math.ceil(Math.hypot(c - a, d - b) / 4); for (let k = 0; k <= n; k++) { const u = (a + ((c - a) * k) / n) >> 3, v = (b + ((d - b) * k) / n) >> 3; for (let q = -1; q < 2; q++) for (let w = -1; w < 2; w++) by.add(`${u + q},${v + w}`); } }
      for (let j = (z - r) >> 5; j <= (z + r) >> 5; j++) for (let i = (x - r) >> 5; i <= (x + r) >> 5; i++) { const l = woods.get(`${i},${j}`) ?? []; for (let k = 0; k < l.length; k += 3) { const u = l[k] - x, v = l[k + 1] - z; if (by.has(`${u >> 3},${v >> 3}`)) out[6].push(u, v, u, v, Math.min(8, l[k + 2] + 2), 0, 0, 0); } }
    }
    return out;
  };
  const draw = (i: number, x: number, z: number) => {
    const all = near(x, z, MAPS[i].span / 2, i === 0), numbers = Float32Array.from(all.flat()), many = numbers.length / 8; if (many > room) { while (room < many) room *= 2; for (const [k, b] of lines.entries()) { gone.push(b); lines[k] = list(); at[k][0] = NaN; } } at[i] = [x, z]; if (many) device.queue.writeBuffer(lines[i], 0, numbers);
    const view = go.view(held.map, { dimension: '2d', baseArrayLayer: LAYER, arrayLayerCount: 1 }), group = device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: own[i] } }] }); let first = 0;
    for (const [k, [pipe]] of KINDS.entries()) {
      const n = all[k].length / 8, from = first, row = k < 2 ? 0 : 1, column = k < 2 ? i : k < 4 ? 0 : 1; first += n; if (row && i) break;
      go.frames.draw('streets', { colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: go.view(held.depth), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' } }, (p) => {
        p.setViewport(column * PIXELS, row * PIXELS, PIXELS, PIXELS, 0, 1); p.setScissorRect(column * PIXELS, row * PIXELS, PIXELS, PIXELS); if (k % 2 === 0 && k < 6) { p.setPipeline(pipes[row ? 'bare' : 'none']); p.draw(3); }
        if (n) { p.setPipeline(pipes[pipe]); p.setBindGroup(0, group); p.setVertexBuffer(0, lines[i]); p.draw(4, n, 0, from); }
      });
    }
  };
  return {
    name: 'streets', stage: 'fields', ready,
    run(g) {
      for (const b of gone) b.destroy(); gone.length = 0;
      const has = held.map.depthOrArrayLayers > LAYER, want = g.f.quality !== 'low';
      if (want !== has) {
        const { width: n } = held.map, map = device.createTexture({ label: held.map.label, format: held.map.format, size: [n, n, LAYER + (want ? 1 : 0)], usage: held.map.usage | U.COPY_DST }); g.frames.copy(held.map, map, [n, n, LAYER]);
        g.drop(held.map); held.map = map; for (const a of at) a[0] = NaN;
      }
      if (!want) return;
      if (drawn !== lists) { drawn = lists; for (const a of at) a[0] = NaN; }
      aroundOf(g).at.forEach((m, i) => { if ((m.x !== at[i][0] || m.y !== at[i][1]) && Math.abs(m.x) < 9e5) draw(i, m.x, m.y); });
    },
    dispose() { for (const b of [...lines, ...own, ...gone]) b.destroy(); },
  };
}
