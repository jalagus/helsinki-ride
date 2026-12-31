// The page's half of tools/paint.mjs: paints with both renderers, compares every layer and draws sheets to look at.
import * as THREE from 'three';
import { openCard } from '../src/gpu/core/device';
import { Pictures } from '../src/gpu/core/pictures';
import { Painter } from '../src/gpu/paint/painter';
import { grow, twigOf } from '../src/world/crowns';
import { CELL, MODELS, Plants, VIEWS } from '../src/world/plants';
import { billows } from '../src/world/sky';
import { LAYERS, surfaceTextures } from '../src/world/textures';
import { treeModel } from '../src/world/treeModels';

type Four = [number, number, number, number]; type See = (d: Float32Array, i: number) => [number, number, number];
const finish = <T>(g: Generator<unknown, T, void>): T => { for (;;) { const q = g.next(); if (q.done) return q.value; } };
const SHOW = 256, N = 1024, BYTES: Four = [255, 255, 255, 255];

/** A layer of WebGL's as broken numbers, point by point. */
function reader(r: THREE.WebGLRenderer) {
  const scene = new THREE.Scene(), camera = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  return (map: THREE.Texture, layer: number, level: number, n: number, deep = false) => {
    const to = new THREE.WebGLRenderTarget(n, n, { type: THREE.FloatType, depthBuffer: false }), out = new Float32Array(n * n * 4), kind = deep ? 'sampler3D' : 'sampler2DArray';
    const m = quad.material = new THREE.ShaderMaterial({ uniforms: { map: { value: map } }, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: `precision highp ${kind}; uniform highp ${kind} map; void main() { gl_FragColor = texelFetch(map, ivec3(ivec2(gl_FragCoord.xy), ${layer}), ${level}); }`, depthTest: false, blending: THREE.NoBlending }) as never as THREE.MeshBasicMaterial;
    r.setRenderTarget(to); r.render(scene, camera); r.readRenderTargetPixels(to, 0, 0, n, n, out); r.setRenderTarget(null); to.dispose(); m.dispose(); return out;
  };
}

/** The same from the new card. */
async function read(device: GPUDevice, t: GPUTexture, layer: number, level: number, n: number, from = 0) {
  const wide = t.format === 'rgba16float' ? 8 : 4, row = Math.ceil((n * wide) / 256) * 256, b = device.createBuffer({ size: row * n, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = device.createCommandEncoder();
  e.copyTextureToBuffer({ texture: t, mipLevel: level, origin: [0, from, layer] }, { buffer: b, bytesPerRow: row }, [n, n, 1]); device.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ);
  const raw = b.getMappedRange(), out = new Float32Array(n * n * 4), bytes = new Uint8Array(raw), halves = new Uint16Array(raw);
  for (let y = 0; y < n; y++) for (let x = 0; x < n * 4; x++) out[y * n * 4 + x] = wide === 8 ? THREE.DataUtils.fromHalfFloat(halves[(y * row) / 2 + x]) : bytes[y * row + x] / 255; b.destroy(); return out;
}

/** Mean and spread of each of the four numbers, by how much they differ, the largest difference, and the share of points more than 2.5 off. */
const measure = (a: Float32Array, b: Float32Array, scale: Four) => scale.map((k, c) => {
  let ma = 0, mb = 0, sa = 0, sb = 0, far = 0, off = 0; const n = a.length / 4; for (let i = c; i < a.length; i += 4) { const p = a[i] * k, q = b[i] * k, d = Math.abs(p - q); ma += p; mb += q; sa += p * p; sb += q * q; far = Math.max(far, d); if (d > 2.5) off++; }
  ma /= n; mb /= n; const spread = (s: number, m: number) => Math.sqrt(Math.max(0, s / n - m * m)); return { mean: ma, meanBy: mb - ma, spread: spread(sa, ma), spreadBy: spread(sb, mb) - spread(sa, ma), far, off: off / n };
});

export async function compare(only: string[]) {
  const r = new THREE.WebGLRenderer(), card = await openCard(true); if (typeof card === 'string') throw new Error(card); const { device } = card, painter = new Painter(device, new Pictures(device)), old = reader(r);
  const start = performance.now(), now = finish(painter.surfaces()); await device.queue.onSubmittedWorkDone(); const half = performance.now(), clouds = finish(painter.clouds()); await device.queue.onSubmittedWorkDone(); const end = performance.now(), was = surfaceTextures(r), wasClouds = billows(r);
  const rows: { name: string; by: ReturnType<typeof measure> }[] = [], sheets: Record<string, HTMLCanvasElement> = {}, sheet = (key: string, n: number, cols: number) => { const c = document.createElement('canvas'); c.width = SHOW * cols; c.height = SHOW * n; sheets[key] = c; return c.getContext('2d')!; };
  /** The middle of a layer at 1:1: WebGL, WebGPU, four times the difference. */
  const show = (g: CanvasRenderingContext2D, row: number, col: number, a: Float32Array, b: Float32Array, n: number, see: See) => {
    const size = Math.min(n, SHOW), from = (n - size) >> 1; for (let k = 0; k < 3; k++) {
      const img = g.createImageData(size, size); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = ((y + from) * n + x + from) * 4, p = see(a, i), q = see(b, i), o = ((size - 1 - y) * size + x) * 4; for (let c = 0; c < 3; c++) img.data[o + c] = 255 * (k === 0 ? p[c] : k === 1 ? q[c] : 0.5 + 4 * (q[c] - p[c])); img.data[o + 3] = 255; }
      g.putImageData(img, (col + k) * SHOW, row * SHOW);
    }
  };
  const plain: See = (d, k) => [d[k], d[k + 1], d[k + 2]], all = Object.keys(LAYERS), names = all.filter((n) => !only.length || only.includes(n)), g = sheet('surfaces', names.length, 6);
  for (const [row, n] of names.entries()) for (const [what, a, b, col] of [['colour', was.colour, now.colour, 0], ['relief', was.relief, now.relief, 3]] as const) {
    const i = all.indexOf(n), p = old(a, i, 0, N), q = await read(device, b, i, 0, N); rows.push({ name: `${n} ${what}`, by: measure(p, q, BYTES) }); show(g, row, col, p, q, N, plain);
    rows.push({ name: `${n} ${what}, 32 times smaller`, by: measure(old(a, i, 5, N / 32), await read(device, b, i, 5, N / 32), BYTES) });
  }
  if (!only.length) {
    const l = sheet('lumps', 4, 3), w = sheet('clouds', 4, 3); for (let i = 0; i < 4; i++) {
      // In metres and slopes: brought to a spread of 40, as pictures have.
      const p = old(was.lumps, i, 0, N), q = await read(device, now.lumps, i, 0, N), scale = measure(p, p, [1, 1, 1, 1]).map((m) => 40 / Math.max(1e-6, m.spread)) as Four;
      rows.push({ name: `lumps ${i}`, by: measure(p, q, scale) }); show(l, i, 0, p, q, N, (d, k) => { const h = 0.5 + (d[k + 2] * scale[2]) / 255; return [h, h, d[k + 3]]; });
    }
    for (const [row, i] of [0, 40, 85, 127].entries()) { const p = old(wasClouds, i, 0, 128, true), q = await read(device, clouds, i, 0, 128); rows.push({ name: `clouds, slice ${i}`, by: measure(p, q, BYTES) }); show(w, row, 0, p, q, 128, plain); }
  }
  if (!only.length || only.includes('trees')) {
    const t = sheet('trees', MODELS.length * VIEWS, 6), flora = finish(Plants.flora(r)), models = MODELS.map((m) => { const g = twigOf(m.kind, m.variant) ? grow(m.kind, m.variant) : null; g?.mid.setDrawRange(...g.parts.full); return g?.mid ?? treeModel(m.kind as 'log' | 'snag'); });
    const pictures = new Pictures(device), far = finish(painter.trees(models, MODELS.map((_, i) => Plants.even(i)), pictures.of(flora.texture)!)), wide = CELL * MODELS.length, flat = (map: THREE.Texture) => { const to = new THREE.WebGLRenderTarget(wide, CELL * VIEWS, { depthBuffer: false }), bytes = new Uint8Array(wide * CELL * VIEWS * 4), scene = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { map: { value: map } }, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D map; void main() { gl_FragColor = texelFetch(map, ivec2(gl_FragCoord.xy), 0); }', depthTest: false, blending: THREE.NoBlending })); q.frustumCulled = false; scene.add(q); r.setRenderTarget(to); r.render(scene, new THREE.Camera()); r.readRenderTargetPixels(to, 0, 0, wide, CELL * VIEWS, bytes); r.setRenderTarget(null); to.dispose(); return bytes; };
    const [colours, facings] = flora.pictures.map(flat); for (const [i, m] of MODELS.entries()) for (const [what, a, b, col] of [['colour', colours, far.colour, 0], ['facing', facings, far.facing, 3]] as const) for (let v = 0; v < VIEWS; v++) {
      const p = new Float32Array(CELL * CELL * 4); for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL * 4; x++) p[y * CELL * 4 + x] = a[((y + v * CELL) * wide + i * CELL) * 4 + x] / 255; const q = await read(device, b, i, 0, CELL, v * CELL);
      // Which way nothing faces does not matter: only where the picture of colours has a leaf.
      if (col) for (let k = 0; k < p.length; k++) if (colours[((Math.floor(k / CELL / 4) + v * CELL) * wide + i * CELL) * 4 + (k % (CELL * 4) | 3)] < 128) p[k] = q[k] = 0.5;
      rows.push({ name: `${m.kind} ${i}, view ${v}, ${what}`, by: measure(p, q, BYTES) }); show(t, i * VIEWS + v, col, p, q, CELL, plain);
    }
  }
  return { rows, sheets: Object.fromEntries(Object.entries(sheets).map(([k, c]) => [k, c.toDataURL('image/png').split(',')[1]])), times: { surfaces: half - start, clouds: end - half }, card: card.name };
}
