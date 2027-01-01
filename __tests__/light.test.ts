// The light on a surface, number by number: `lit()` of src/gpu/lib/light.wgsl beside the material of Three it was taken from, in one page. So whoever changes a look on purpose sees that nothing else has changed with it.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { joined, SOURCES } from '../src/gpu/core/shader';
import { GLOSS, glossTable } from '../src/gpu/gloss';
import { ask, chrome } from './browser';

/** What `lit()` finds around it, instead of a town: the same light from everywhere, no lamps, nothing in the way. */
const AROUND = `
struct Now { sun: vec3f, light: vec3f, eye: vec3f, lamps: f32, blended: f32, count: f32 }
var<private> frame: Now; var<private> skies: f32; var<private> torch: f32;
struct Free { on: f32, ground: vec3f } var<private> open: Free;
struct Flow { mean: vec3f, r: vec3f, g: vec3f, b: vec3f, real: f32 } struct Around { sky: vec4f, flow: Flow } struct Bore { sky: f32, lamp: vec3f, tube: vec3f } struct Beam { l: vec3f, light: vec3f }
@group(0) @binding(0) var glossTable: texture_2d<f32>; @group(0) @binding(1) var skyBy: sampler;
fn sunAt(p: vec3f, n: vec3f, at: vec2f) -> f32 { return 1.0; } fn sunThrough(p: vec3f, dim: vec3f, at: vec2f) -> vec3f { return vec3f(1.0); }
fn skyLight(n: vec3f) -> vec3f { return vec3f(skies); } fn skyGloss(to: vec3f, n: vec3f, rough: f32) -> vec3f { return vec3f(skies); }
fn boreAt(p: vec3f, n: vec3f) -> Bore { return Bore(1.0, vec3f(0.0), vec3f(0.0)); } fn streetAt(p: vec3f, n: vec3f) -> vec3f { return vec3f(0.0); } struct Cars { l: vec3f, light: vec3f, red: vec3f }
fn headlamps(p: vec3f, n: vec3f, soft: f32) -> Cars { return Cars(vec3f(0.0, 1.0, 0.0), vec3f(0.0), vec3f(0.0)); }
fn helmet(way: vec3f, n: vec3f) -> Beam { return Beam(frame.sun, vec3f(torch)); }
fn aroundAt(p: vec3f) -> Around { var a: Around; return a; } fn along(f: Flow, d: vec3f) -> vec3f { return vec3f(0.0); } fn lessGreen(c: vec3f) -> vec3f { return c; }
fn pastSeen() -> bool { return false; } fn mirrored(way: vec3f, d: vec3f, at: vec2f) -> vec4f { return vec4f(0.0); }
`;
const OURS = `
#include "lib/surface.wgsl"
#include "lib/light.wgsl"
struct Case { colour: vec3f, rough: f32, metal: f32, coat: f32, coatRough: f32, thin: f32, normal: vec3f, model: f32, sun: vec3f, by: f32 }
@group(0) @binding(2) var<storage, read> cases: array<Case>; @group(0) @binding(3) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&cases)) { return; } let c = cases[id.x]; frame.sun = c.sun; frame.light = vec3f(select(0.0, 1.0, c.by == 0.0)); skies = select(0.0, 1.0, c.by == 1.0); torch = select(0.0, 1.0, c.by == 2.0); frame.blended = 1.0;
  out[id.x] = lit(Surface(c.colour, 1.0, c.normal, c.rough, c.metal, c.coat, c.coatRough, c.thin, 1.0, 1.0, vec3f(0.0), u32(c.model)), vec3f(0.0, 0.0, -10.0), vec2f(0.0));
}`;

type Row = { name: string; colour: number[]; rough: number; metal?: number; coat?: number; coatRough?: number; thin?: number; model?: number; three?: Record<string, unknown> };
const RED = [0.62, 0.21, 0.08], GREY = [0.18, 0.18, 0.18], PALE = [0.85, 0.83, 0.78], ROUGH = [0.03, 0.12, 0.3, 0.55, 0.8, 1], each = (f: (rough: number) => Row): Row[] => ROUGH.map(f);
/** Each way light meets a surface that Three has a name for. LEAF 1, CLOTH 2, GRASS 8, BLOOM 9: lib/surface.wgsl. What grows is asked without the light that shines through it, which Three does not know. */
const ROWS: Row[] = [
  ...each((rough) => ({ name: 'plain', colour: RED, rough })), ...each((rough) => ({ name: 'pale', colour: PALE, rough })), ...each((rough) => ({ name: 'metal', colour: PALE, rough, metal: 1 })), ...each((rough) => ({ name: 'half metal', colour: RED, rough, metal: 0.4 })),
  ...each((rough) => ({ name: 'varnished', colour: RED, rough: 0.6, coat: 1, coatRough: rough })), ...each((rough) => ({ name: 'half varnished', colour: GREY, rough, coat: 0.45, coatRough: 0.1 })),
  ...each((rough) => ({ name: 'cloth', colour: GREY, rough, model: 2, thin: 0.6, three: { sheen: 1, sheenRoughness: 0.5, sheenColor: GREY.map((c) => (c + 0.05) * 0.6) } })), ...each((rough) => ({ name: 'pale cloth', colour: RED, rough, model: 2, metal: 0.5, thin: 0.3, three: { sheen: 1, sheenRoughness: 0.45, sheenColor: RED.map((c) => (c + 1) / 2 * 0.3) } })),
  ...each((rough) => ({ name: 'leaf', colour: RED, rough, model: 1, three: { specularColor: [0.18, 0.18, 0.18] } })), ...each((rough) => ({ name: 'blade', colour: RED, rough, model: 8, three: { specularIntensity: 0.18 } })), ...each((rough) => ({ name: 'petal', colour: PALE, rough, model: 9, three: { specularColor: [0.35, 0.35, 0.35] } })),
];
/** Which way the surface looks, from straight at the eye to nearly edge on, and turned round; and where the light comes from, from behind the eye to behind the surface. */
const unit = (slant: number, turn: number) => [Math.sin(slant) * Math.cos(turn), Math.sin(slant) * Math.sin(turn), Math.cos(slant)], NORMALS = [0, 0.3, 0.6, 0.9, 1.15, 1.35, 1.48].flatMap((s) => [0.4, 1.9, 3.3, 5.2].map((t) => unit(s, t))), SUNS = [[0, 0], [0.5, 0.4], [1.0, 2.6], [1.4, 0.4], [1.9, 5.2]].map(([s, t]) => unit(s, t));

/** In the page: the squares of one picture, a line for each row and a column for each normal, as Three draws them, and the same cases worked out by our program. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function both(T: any, { rows, normals, suns, code, gloss, size }: { rows: Row[]; normals: number[][]; suns: number[][]; code: string; gloss: number[]; size: number }) {
  const adapter = await navigator.gpu?.requestAdapter(); if (!adapter) return null;
  const w = normals.length, h = rows.length, three: number[] = [], ours: number[] = [];
  const canvas = document.createElement('canvas'); let r; try { r = new T.WebGLRenderer({ canvas }); } catch { return null; } const target = new T.WebGLRenderTarget(w, h, { type: T.FloatType, magFilter: T.NearestFilter, minFilter: T.NearestFilter }), eye = new T.OrthographicCamera(0, w, h, 0, 0.1, 100), scene = new T.Scene(); eye.position.z = 10;
  rows.forEach((m, y) => {
    const g = new T.BufferGeometry(), p: number[] = [], n: number[] = []; normals.forEach((v, x) => { for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { p.push(x + a, y + b, 0); n.push(...v); } }); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
    const own = Object.fromEntries(Object.entries(m.three ?? {}).map(([k, v]) => [k, Array.isArray(v) ? new T.Color().setRGB(v[0], v[1], v[2], T.LinearSRGBColorSpace) : v])); scene.add(new T.Mesh(g, new T.MeshPhysicalMaterial({ color: new T.Color().setRGB(m.colour[0], m.colour[1], m.colour[2], T.LinearSRGBColorSpace), roughness: m.rough, metalness: m.model ? 0 : m.metal ?? 0, clearcoat: m.coat ?? 0, clearcoatRoughness: m.coatRough ?? 0, ...own })));
  });
  const sun = new T.DirectionalLight(0xffffff, 1); scene.add(sun, sun.target); const even = new T.Scene(); even.background = new T.Color(1, 1, 1); const sky = new T.PMREMGenerator(r).fromScene(even).texture;
  const draw = () => { r.setRenderTarget(target); r.render(scene, eye); const l = new Float32Array(w * h * 4); r.readRenderTargetPixels(target, 0, 0, w, h, l); three.push(...l); };
  for (const s of suns) { sun.position.set(...s); draw(); } sun.visible = false; scene.environment = sky; draw();
  const d = await adapter.requestDevice(), cases: number[] = [], add = (s: number[], by: number) => { for (const m of rows) for (const n of normals) cases.push(...m.colour, m.rough, m.metal ?? 0, m.coat ?? 0, m.coatRough ?? 0, m.thin ?? 0, ...n, m.model ?? 0, ...s, by); };
  for (const s of suns) add(s, 0); add([0, 0, 1], 1); for (const s of suns) add(s, 2);
  const many = cases.length / 16, buffer = (bytes: number, usage: number) => d.createBuffer({ size: bytes, usage }), [STORAGE, SRC, DST, READ] = [0x80, 4, 8, 1], given = buffer(many * 64, STORAGE | DST), found = buffer(many * 16, STORAGE | SRC), read = buffer(many * 16, READ | DST); d.queue.writeBuffer(given, 0, new Float32Array(cases));
  const half = d.createTexture({ size: [size, size], format: 'rg16float', usage: 6 }); d.queue.writeTexture({ texture: half }, new Uint16Array(gloss.map((v) => T.DataUtils.toHalfFloat(v))), { bytesPerRow: size * 4 }, [size, size]);
  const pipeline = d.createComputePipeline({ layout: 'auto', compute: { module: d.createShaderModule({ code }) } }), group = d.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: half.createView() }, { binding: 1, resource: d.createSampler({ magFilter: 'linear', minFilter: 'linear' }) }, { binding: 2, resource: { buffer: given } }, { binding: 3, resource: { buffer: found } }] });
  const e = d.createCommandEncoder(), c = e.beginComputePass(); c.setPipeline(pipeline); c.setBindGroup(0, group); c.dispatchWorkgroups(Math.ceil(many / 64)); c.end(); e.copyBufferToBuffer(found, 0, read, 0, many * 16); d.queue.submit([e.finish()]); await read.mapAsync(1); ours.push(...new Float32Array(read.getMappedRange()));
  return { three, ours };
}

describe('light on a surface', () => {
  it.skipIf(!existsSync(chrome))('is what Three makes of it, whatever the surface, its slant and where the light comes from', async () => {
    const given = { rows: ROWS, normals: NORMALS, suns: SUNS, code: joined('ours', { ...SOURCES, 'lib/lights.wgsl': AROUND, ours: OURS }).code, gloss: [...glossTable()], size: GLOSS }, three = (f: string) => join(process.cwd(), 'node_modules/three/build', f);
    const got = await ask(`import('/three.module.js').then((T) => (${both})(T, ${JSON.stringify(given)}))`, { '/three.module.js': three('three.module.js'), '/three.core.js': three('three.core.js') }) as { three: number[]; ours: number[] } | null; if (!got) { console.warn('No graphics card for both here: the light was not compared.'); return; }
    // The page is read from below, as it was laid out. One difference counts by its share of the light there, and in the dark by how much it is.
    const size = ROWS.length * NORMALS.length, worst: Record<string, { off: number; at: string }> = {}; expect(got.three.length).toBe((SUNS.length + 1) * size * 4); expect(got.ours.length).toBe((2 * SUNS.length + 1) * size * 4); let bright = 0;
    for (let i = 0; i < got.ours.length / 4; i++) {
      const by = Math.floor(i / size), row = ROWS[Math.floor(i / NORMALS.length) % ROWS.length], what = by < SUNS.length ? 'sun' : by === SUNS.length ? 'sky' : 'lamp', from = what === 'lamp' ? i - (SUNS.length + 1) * size : i, key = `${what}, ${row.name}`;
      for (let k = 0; k < 3; k++) { const a = got.three[from * 4 + k], b = got.ours[i * 4 + k], off = Math.abs(a - b) / Math.max(a, 0.02); if (a > 0.02) bright++; if (!(off <= (worst[key]?.off ?? -1))) worst[key] = { off, at: `rough ${row.rough}/${row.coatRough ?? 0} normal ${NORMALS[i % NORMALS.length].map((v) => v.toFixed(2))} light ${by % (SUNS.length + 1)}: Three ${a.toFixed(4)}, ours ${b.toFixed(4)}` }; }
    }
    if (process.env.SAY) console.log(Object.entries(worst).map(([k, v]) => `${k}: ${(v.off * 100).toFixed(1)} % (${v.at})`).join('\n'));
    expect(bright).toBeGreaterThan(5000);
    expect(Object.entries(worst).filter(([, v]) => !(v.off < 0.01)).map(([k, v]) => `${k}: ${(v.off * 100).toFixed(1)} % at ${v.at}`)).toEqual([]);
  }, 60_000);
});
