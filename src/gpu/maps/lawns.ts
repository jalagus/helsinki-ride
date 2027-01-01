// What a gardener knows of the ground round the viewer: where the mower cannot reach, where feet have worn the grass away, where crowns shade it, what lies along the foot of a house, and how far off streets and houses are,
// for near them grass is mown that would stand as a meadow elsewhere. Worked out from where things stand; none of it is surveyed. Read by kinds/lawn.wgsl, for the ground and the blades on it alike.
import { WAYS } from '../../game/ways';
import type { Things } from '../../world/blocks';
import type { Edge, World } from '../../world/data';
import { barrierLines } from '../../world/barriers';
import { MAPS } from '../../world/groundMap';
import { nearWays } from '../../world/nearWays';
import { shapeOf } from '../../world/treeModels';
import { program } from '../core/shader';
import * as THREE from 'three';
import type { Shelter } from '../../world/waves';
import type { Go, Part } from '../part';
import { aroundOf } from './around';

/** What a stretch means, as `mark` in lawns.wgsl reads it. */
export const MARK = { post: 0, crown: 1, worn: 2, gravel: 3, earth: 4, street: 5, home: 6, path: 7 } as const;
/** Numbers of a stretch: both ends, `MARK`, and half its width, or the radius. */
const EACH = 6;
export type Spot = readonly [number, number];

/** A number from 0 to 1 that belongs to a place. */
export const lot = (x: number, z: number) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };

/** What stands on a block and what it does to the grass, in the world's metres: `near` for the fine map, `far` for the one of the whole town. */
export function footOf(t: Things, dx: number, dz: number): { near: Float32Array; far: Float32Array } {
  const near: number[] = [], far: number[] = [], put = (to: number[], ax: number, az: number, bx: number, bz: number, what: number, size: number) => { to.push(ax + dx, az + dz, bx + dx, bz + dz, what, size); }, post = (x: number, z: number, r: number) => { put(near, x, z, x, z, MARK.post, r); };
  for (const b of t.buildings ?? []) {
    if ((b.lo ?? 0) > 1) continue;
    // Most newer houses have a strip of gravel against the splashing rain, older ones and huts stand in damp earth. All parts of one house are alike.
    const [u, v] = b.g ? [b.g, 3] : b.p[0], what = lot(u, v) < (b.u === 'cabin' || b.u === 'shed' ? 0.2 : b.y > 1950 ? 0.75 : 0.45) ? MARK.gravel : MARK.earth, wide = (what === MARK.gravel ? 0.3 : 0.08) + 0.22 * lot(v, u);
    for (const r of [b.p, ...(b.i ?? [])]) r.forEach(([ax, az], i) => { const [bx, bz] = r[(i + 1) % r.length]; put(near, ax, az, bx, bz, what, wide); put(near, ax, az, bx, bz, MARK.post, 0.04); put(far, ax, az, bx, bz, MARK.home, 0); });
  }
  for (const b of t.barriers ?? []) for (const l of barrierLines(b)) put(near, ...l, MARK.post, b.k === 'hedge' ? 0.3 : 0.05);
  for (const [x, z] of t.lamps ?? []) post(x, z, 0.08); for (const [x, z] of t.bins ?? []) post(x, z, 0.2); for (const [x, z, r] of t.posts ?? []) post(x, z, r); for (const [x, z, r] of t.stones ?? []) post(x, z, r * 0.8);
  for (const h of [...(t.masts ?? []), ...(t.hung ?? [])]) for (const [x, z] of h.poles) post(x, z, 0.14); for (const { x, z } of t.signs ?? []) post(x, z, 0.04); for (const l of t.lights ?? []) for (const { x, z } of l.posts) post(x, z, 0.07);
  for (const [a, b, c, d] of t.walls ?? []) put(near, a, b, c, d, MARK.post, 0.08);
  // Who sits on a bench has their feet in one place.
  for (const [x, z, h] of t.benches ?? []) { const s = Math.sin(h), c = Math.cos(h), at = (u: number, v: number): Spot => [x + u * c + v * s, z - u * s + v * c], [a, b] = [at(-0.55, 0.5), at(0.55, 0.5)]; put(near, ...a, ...b, MARK.worn, 0.22); put(near, ...at(-0.85, 0), ...at(0.85, 0), MARK.post, 0.1); }
  for (const tree of t.trees ?? []) {
    const [x, z, kind, h, r] = tree; if (kind === 'bush' || kind === 'log' || h < 2.5) continue; const { trunk } = shapeOf(tree), k = lot(x, z);
    put(near, x, z, x, z, MARK.crown, Math.min(9, (r ?? 0.2 * h) + 0.8));
    // Round one trunk the earth is bare, round the next the grass is left standing.
    if (k < 0.62) put(near, x, z, x, z, MARK.worn, trunk + 0.15 + 0.45 * lot(z, x)); else post(x, z, trunk);
  }
  return { near: Float32Array.from(near), far: Float32Array.from(far) };
}

/** How near a corner people leave the path to cut it off, metres. */
const CUT = [2.6, 5.5] as const;
/** Lines across the grass where people cut a corner between two paths, as points: only where the turn is sharp enough to be worth it, and not at every one. */
export function shortcuts(edges: readonly Pick<Edge, 'a' | 'b' | 'p' | 'w'>[]): Spot[][] {
  const at = new Map<number, { o: Spot; d: Spot; w: number; long: number }[]>(), out: Spot[][] = [];
  for (const e of edges) for (const [n, l] of [[e.a, e.p], [e.b, e.p.toReversed()]] as const) {
    let long = 0; for (let i = 1; i < l.length; i++) long += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); const [o, q] = l, r = Math.hypot(q[0] - o[0], q[1] - o[1]); if (r < 0.5) continue;
    const s = { o, d: [(q[0] - o[0]) / r, (q[1] - o[1]) / r] as const, w: e.w, long: Math.min(long, r) }, all = at.get(n); if (all) all.push(s); else at.set(n, [s]);
  }
  for (const all of at.values()) for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j], turn = a.d[0] * b.d[0] + a.d[1] * b.d[1], [x, z] = a.o, k = lot(x + i * 3.1, z + j * 7.7); if (turn < -0.35 || turn > 0.80 || k > 0.45 || Math.min(a.long, b.long) < CUT[1] + 1) continue;
    const far = CUT[0] + (CUT[1] - CUT[0]) * (k / 0.45) + 0.5 * Math.max(a.w, b.w), [p, q] = [a, b].map(({ d }) => [x + d[0] * far, z + d[1] * far] as const), n = 6;
    // A little hollow towards the corner.
    const mid = [(p[0] + q[0]) * 0.36 + x * 0.28, (p[1] + q[1]) * 0.36 + z * 0.28]; out.push(Array.from({ length: n + 1 }, (_, c) => { const t = c / n, u = 1 - t; return [u * u * p[0] + 2 * u * t * mid[0] + t * t * q[0], u * u * p[1] + 2 * u * t * mid[1] + t * t * q[1]] as const; }));
  }
  return out;
}

/** Points across the near map, 12 cm each, and the one of the town, 2.5 m; metres around a line that still hear of it. The order in the buffer: pitches, coast (5 m), town, near. Low has no blades and sees no such detail: there the near one is left out. */
const FINE = 1024, COARSE = 256, PITCHES = 8, COAST = 128, LINES = 4 + PITCHES * 8, HEAD = LINES + COAST ** 2;
/** How the sea lies round a place, for kinds/coast.wgsl: metres to it, up to 20, and how open it is there, as four bytes a point. Open is where one looks far across water, whichever way the wind blows today: that decides how high a shore is bare. */
export function coastOf({ texels, data, n, step, half, mid = [0, 0] }: Shelter, x0: number, z0: number, side = COAST, span = 640): Uint32Array {
  const out = new Uint32Array(side * side).fill(255), last = n - 1.001, num = texels ? (o: number) => THREE.DataUtils.fromHalfFloat(texels[o]) : (o: number) => data[o];
  const at = (x: number, z: number) => { const u = Math.max(0, Math.min(last, (x - mid[0] + half) / step - 0.5)), v = Math.max(0, Math.min(last, (z - mid[1] + half) / step - 0.5)), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, o = (j * n + i) * 2; return (num(o) * (1 - s) + num(o + 2) * s) * (1 - t) + (num(o + 2 * n) * (1 - s) + num(o + 2 * n + 2) * s) * t; };
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    // The first row is the one furthest south, as in the other maps.
    const x = x0 + ((i + 0.5) / side - 0.5) * span, z = z0 - ((j + 0.5) / side - 0.5) * span, off = -at(x, z); if (off > 20) continue;
    let open = 0; for (let a = 0; a < 16; a++) { const c = Math.cos(a * 0.3927), s = Math.sin(a * 0.3927); let way = 0; for (const r of [40, 110, 240, 420]) { const d = at(x + c * r, z + s * r); if (d < 0) break; way = r + d; } open = Math.max(open, way); }
    const far = Math.max(0, Math.min(1, (open - 60) / 640)); out[j * side + i] = Math.round(Math.max(0, off) * 12.75) | (Math.round(far * 255) << 8);
  }
  return out;
}
const made = new WeakMap<Go, { buffer: GPUBuffer }>();
export const lawnsOf = (go: Go) => made.get(go)!.buffer;

export function lawns(go: Go): Part {
  const { device } = go, module = program(device, 'maps/lawns.wgsl'), U = GPUBufferUsage, T = GPUTextureUsage, sizes = [COARSE, FINE];
  const store = (fine: boolean) => device.createBuffer({ label: 'lawns', size: (HEAD + COARSE ** 2 + (fine ? FINE ** 2 : 0)) * 4, usage: U.STORAGE | U.COPY_DST }), held = { buffer: store(false) }; made.set(go, held); let fine = false;
  const sheet = (n: number) => device.createTexture({ label: 'lawns', format: 'rgba8unorm', size: [n, n], usage: T.RENDER_ATTACHMENT | T.COPY_SRC }); let sheets: GPUTexture[] = [sheet(COARSE)];
  const spans = [MAPS[1].span, MAPS[0].span], own = spans.map((s, i) => { const b = device.createBuffer({ label: 'lawns', size: 16, usage: U.UNIFORM | U.COPY_DST }); device.queue.writeBuffer(b, 0, new Float32Array([2 / s, i ? 2 : 40, 0, 0])); return b; });
  let room = 4096; const list = () => device.createBuffer({ label: 'stretches', size: room * EACH * 4, usage: U.VERTEX | U.COPY_DST }), lists = [list(), list()], gone: GPUBuffer[] = [];
  const at = sizes.map(() => [NaN, NaN]), stale = [true, true], drawn = [0, 0], feet = new Map<string, ReturnType<typeof footOf> & { x: number; z: number; pitches: number[][] }>(); let ways: readonly (readonly Edge[])[] = [];
  const layout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} }] }); let pipe: GPURenderPipeline; const least: GPUBlendComponent = { operation: 'min', srcFactor: 'one', dstFactor: 'one' };
  const ready = device.createRenderPipelineAsync({ label: 'lawns', layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }), primitive: { topology: 'triangle-strip' }, fragment: { module, entryPoint: 'mark', targets: [{ format: 'rgba8unorm', blend: { color: least, alpha: least } }] },
    vertex: { module, entryPoint: 'strip', buffers: [{ arrayStride: EACH * 4, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }, { shaderLocation: 1, offset: 16, format: 'float32x2' }] }] } }).then((p) => { pipe = p; });
  let sea: Shelter | null = null; /** What the coast in the buffer was worked out for. */ let told: unknown[] = [];
  go.told.hear({
    shore(s) { sea = s.texels ? { ...s, data: new Float32Array(0) } : s; stale[0] = true; },
    streets(l) { ways = l; stale.fill(true); },
    stands(name, block) { if (block) { const { x, z, things, yards } = block; feet.set(name, { ...footOf(things, ...block.at), x, z, pitches: pitchesOf(yards, ...block.at) }); } else feet.delete(name); stale.fill(true); },
  });

  /** All stretches that reach into a map round a place, from its middle. */
  const near = (i: number, x: number, z: number) => {
    const out: number[] = [], h = spans[i] / 2, pad = i ? 10 : 40, r = h + pad, put = (a: number, b: number, c: number, d: number, what: number, size: number) => { if (Math.min(a, c) < x + r && Math.max(a, c) > x - r && Math.min(b, d) < z + r && Math.max(b, d) > z - r) out.push(a - x, b - z, c - x, d - z, what, size); };
    for (const f of feet.values()) { if (Math.max(Math.abs(f.x - x), Math.abs(f.z - z)) > r + 200) continue; const l = i ? f.near : f.far; for (let k = 0; k < l.length; k += EACH) put(l[k], l[k + 1], l[k + 2], l[k + 3], l[k + 4], l[k + 5]); }
    for (const edges of ways) { const here = nearWays(edges).in(x - r, z - r, x + r, z + r).map((k) => edges[k]).filter((e) => !e.t); if (i) { for (const l of shortcuts(here.filter((e) => !WAYS.car.has(e.k) || e.x))) for (let k = 1; k < l.length; k++) put(...l[k - 1], ...l[k], MARK.worn, 0.16); continue; }
      for (const e of here) { const street = (WAYS.car.has(e.k) && !e.x) || e.k === 'service'; for (let k = 1; k < e.p.length; k++) put(...e.p[k - 1], ...e.p[k], street ? MARK.street : MARK.path, e.w / 2); } }
    return Float32Array.from(out);
  };
  const draw = (i: number, x: number, z: number) => {
    const l = near(i, x, z), many = l.length / EACH; if (many > room) { while (room < many) room *= 2; for (const [k, b] of lists.entries()) { gone.push(b); lists[k] = list(); stale[k] = true; } } at[i] = [x, z]; stale[i] = false; drawn[i] = performance.now(); if (many) device.queue.writeBuffer(lists[i], 0, l);
    if (!i) { const p = [...feet.values()].flatMap((f) => f.pitches).filter(([u, v]) => Math.hypot(u - x, v - z) < 400).slice(0, PITCHES); device.queue.writeBuffer(held.buffer, 0, new Float32Array([p.length, 0, 0, 0, ...p.flat()])); const now = [x, z, held.buffer, sea]; if (now.some((v, k) => v !== told[k])) { told = now; device.queue.writeBuffer(held.buffer, LINES * 4, sea ? coastOf(sea, x, z) : new Uint32Array(COAST ** 2).fill(255)); } }
    go.frames.draw('lawns', { colorAttachments: [{ view: go.view(sheets[i]), loadOp: 'clear', clearValue: [1, 1, 1, 1], storeOp: 'store' }] }, (p) => { p.setPipeline(pipe); p.setBindGroup(0, device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: own[i] } }] })); p.setVertexBuffer(0, lists[i]); if (many) p.draw(4, many); });
    go.frames.keep(sheets[i], held.buffer, (HEAD + (i ? COARSE ** 2 : 0)) * 4, sizes[i]);
  };
  return {
    name: 'lawns', stage: 'fields', ready,
    run(g) {
      for (const b of gone) b.destroy(); gone.length = 0; const want = g.f.quality !== 'low';
      if (want !== fine) { fine = want; g.drop(held.buffer); held.buffer = store(fine); if (!fine) g.drop(sheets[1]); sheets = [sheets[0], ...(fine ? [sheet(FINE)] : [])]; stale.fill(true); drawn.fill(0); }
      // Along with the maps of the ground (around.ts), and again when blocks have come, which they do in crowds.
      const [n, f] = aroundOf(g).at; [f, n].forEach((m, i) => { if ((i && !fine) || Math.abs(m.x) > 9e5) return; if (m.x !== at[i][0] || m.y !== at[i][1] || (stale[i] && performance.now() - drawn[i] > (i ? 300 : 900))) draw(i, m.x, m.y); });
    },
    dispose() { for (const b of [...lists, ...own, ...gone, held.buffer]) b.destroy(); for (const t of sheets) t.destroy(); feet.clear(); },
  };
}
/** Pitches of a sheet that are mown in stripes: middle, which way their longer side runs, half of it and half the shorter one. */
export const pitchesOf = (yards: World['yards'], dx: number, dz: number) => (yards ?? []).filter((y) => y.k === 'soccer').map(({ x, z, a, l, w }) => [x + dx, z + dz, Math.sin(a), Math.cos(a), Math.max(l, w) / 2, Math.min(l, w) / 2, 0, 0]);
