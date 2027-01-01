// Small shadows, from the shader's own text: level ground and a bare wall see all of their sky however slantwise they are seen, and a place at the foot of a wall half of it. For a while each side of the search began at the other's end, and every road shaded itself.
import { existsSync, readFileSync } from 'node:fs';
import { joined } from '../src/gpu/core/shader';
import { ask, chrome } from './browser';

const W = 640, H = 360, UP = Math.tan(Math.PI / 6), SIDE = (UP * W) / H, EYE = 1.7;
type V = readonly [number, number, number];
/** Metres straight ahead (-z) to whatever a ray meets first, and where that is. Ground at y = 0, walls as planes: a point on them and where they look. */
function seen(d: V, walls: readonly (readonly [V, V])[]): { z: number; p: V } | null {
  let t = d[1] < 0 ? -EYE / d[1] : Infinity; for (const [a, n] of walls) { const s = d[0] * n[0] + d[1] * n[1] + d[2] * n[2], q = (a[0] * n[0] + (a[1] - EYE) * n[1] + a[2] * n[2]) / s; if (s < 0 && q > 0 && q < t) t = q; }
  return t < 400 ? { z: t * -d[2], p: [d[0] * t, EYE + d[1] * t, d[2] * t] } : null;
}
const rayAt = (x: number, y: number): V => [((x + 0.5) / W * 2 - 1) * SIDE, (1 - (y + 0.5) / H * 2) * UP, -1];
/** In the page: how open each point of the half-size picture is, for each depth given. */
async function run({ code, depths, shot, W, H }: { code: string; depths: number[][]; shot: number[]; W: number; H: number }) {
  const a = await navigator.gpu?.requestAdapter(); if (!a) return null; const d = await a.requestDevice(), out: number[][] = [], w = W / 2, h = H / 2, row = Math.ceil((w * 16) / 256) * 256;
  const whole = '@vertex fn all(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0); }', fill = d.createShaderModule({ code: `${whole} @group(0) @binding(0) var given: texture_2d<f32>; @fragment fn put(@builtin(position) at: vec4f) -> @builtin(frag_depth) f32 { return textureLoad(given, vec2i(at.xy), 0).r; }` }), ours = d.createShaderModule({ code });
  const laid = d.createRenderPipeline({ layout: 'auto', vertex: { module: fill }, fragment: { module: fill, targets: [] }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' } }), look = d.createRenderPipeline({ layout: 'auto', vertex: { module: ours, entryPoint: 'all' }, fragment: { module: ours, entryPoint: 'main', targets: [{ format: 'rgba32float' }] } });
  const numbers = d.createBuffer({ size: shot.length * 4, usage: 0x48 }); d.queue.writeBuffer(numbers, 0, new Float32Array(shot));
  for (const l of depths) {
    const given = d.createTexture({ size: [W, H], format: 'r32float', usage: 6 }), depth = d.createTexture({ size: [W, H], format: 'depth32float', usage: 0x14 }), open = d.createTexture({ size: [w, h], format: 'rgba32float', usage: 0x11 }), read = d.createBuffer({ size: row * h, usage: 9 }); d.queue.writeTexture({ texture: given }, new Float32Array(l), { bytesPerRow: W * 4 }, [W, H]);
    const e = d.createCommandEncoder(), p = e.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: depth.createView(), depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 0 } }); p.setPipeline(laid); p.setBindGroup(0, d.createBindGroup({ layout: laid.getBindGroupLayout(0), entries: [{ binding: 0, resource: given.createView() }] })); p.draw(3); p.end();
    const q = e.beginRenderPass({ colorAttachments: [{ view: open.createView(), loadOp: 'clear', storeOp: 'store' }] }); q.setPipeline(look); q.setBindGroup(0, d.createBindGroup({ layout: look.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: numbers } }, { binding: 1, resource: depth.createView() }] })); q.draw(3); q.end();
    e.copyTextureToBuffer({ texture: open }, { buffer: read, bytesPerRow: row }, [w, h]); d.queue.submit([e.finish()]); await read.mapAsync(1); const all = new Float32Array(read.getMappedRange()), one: number[] = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) one.push(all[(y * row) / 4 + x * 4]); out.push(one);
  } return out;
}

/** A wall that runs away from the eye on its left, and one that stands across the view. */
const ALONG: [V, V] = [[-1.5, 0, 0], [1, 0, 0]], ACROSS: [V, V] = [[0, 0, -6], [0, 0, 1]];
it.skipIf(!existsSync(chrome))('small shadows fall in corners and nowhere else', async () => {
  const shot = new Array<number>(48).fill(0); shot[4] = SIDE; shot[7] = SIDE; shot[9] = UP; shot[11] = UP; shot[14] = -1; [W, H, 1 / W, 1 / H, W, H, 1 / W, 1 / H].forEach((v, i) => { shot[24 + i] = v; }); shot[34] = 5;
  const scenes = [[], [ALONG], [ACROSS]] as (readonly [V, V])[][], depths = scenes.map((s) => Array.from({ length: W * H }, (_, i) => { const r = seen(rayAt(i % W, Math.floor(i / W)), s); return r ? 0.2 / r.z : 0; }));
  const got = await ask(`(${run})(${JSON.stringify({ code: joined('picture/hollow.wgsl').code, depths, shot, W, H })})`) as number[][] | null; if (!got) { console.warn('No graphics card for WebGPU here: small shadows were not worked out.'); return; }
  /** The mean over all points of a scene that lie where `here` says. */
  const mean = (k: number, here: (p: V) => boolean) => { let n = 0, sum = 0; got[k].forEach((v, i) => { const x = (i % (W / 2)) * 2, y = Math.floor(i / (W / 2)) * 2, r = seen(rayAt(x, y), scenes[k]); if (r && x > 40 && x < W - 40 && y > 20 && y < H - 20 && here(r.p)) { n++; sum += v; } }); expect(n).toBeGreaterThan(20); return sum / n; };
  const level = [[3, 4], [9, 11], [25, 35]].map(([a, b]) => mean(0, (p) => -p[2] > a && -p[2] < b)), wall = [mean(1, (p) => p[0] < -1.49 && p[1] > 1.6 && p[1] < 2.2 && -p[2] > 3 && -p[2] < 5), mean(2, (p) => p[2] < -5.99 && p[1] > 1.6)];
  const corner = [mean(1, (p) => p[1] < 0.01 && p[0] < -1.44 && -p[2] < 6), mean(2, (p) => p[1] < 0.01 && p[2] < -5.9), mean(2, (p) => p[2] < -5.99 && p[1] < 0.06)], far = mean(1, (p) => p[1] < 0.01 && p[0] > 0.5 && p[0] < 1.5 && -p[2] < 6);
  if (process.env.SAY) console.log({ level, wall, corner, far });
  for (const v of [...level, ...wall]) expect(v).toBeGreaterThan(0.97); expect(far).toBeGreaterThan(0.95); for (const v of corner) { expect(v).toBeGreaterThan(0.35); expect(v).toBeLessThan(0.7); }
}, 60_000);

it('works the same way in both renderers', () => {
  const bare = (t: string) => t.replace(/\b(?:let|var|float|vec2) |f(?=\()|\s/g, ''), [old, now] = ['src/world/post.ts', 'src/gpu/picture/hollow.wgsl'].map((f) => bare(readFileSync(f, 'utf8')));
  for (const l of ['cos(nn-1.5708),cos(nn+1.5708)', 'h0=nn+max(-acos(clamp(h.x,-1.0,1.0))-nn,-1.5708)', 'h1=nn+min(acos(clamp(h.y,-1.0,1.0))-nn,1.5708)', 'pl*0.25*((-cos(2.0*h0-nn)+cos(nn)+2.0*h0*sin(nn))+(-cos(2.0*h1-nn)+cos(nn)+2.0*h1*sin(nn)))']) for (const t of [old, now]) expect(t).toContain(l);
  for (const t of [old, now]) expect(t).toContain('if(dot(o,n)>0.0){'); // what lies in the surface's own plane hides nothing
  expect(old).toContain('(e==0?-1.0:1.0)*w*span*q'); expect(now).toContain('select(1.0,-1.0,side==0)*w*span*q');
});
