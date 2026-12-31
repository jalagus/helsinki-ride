// The page's half of tools/sky.mjs: the sky of an hour by both renderers, compared by numbers, and sheets to look at.
import * as THREE from 'three';
import { openCard } from '../src/gpu/core/device';
import { Pictures } from '../src/gpu/core/pictures';
import { Painter } from '../src/gpu/paint/painter';
import { Sky as NewSky } from '../src/gpu/sky/sky';
import { Sky } from '../src/world/sky';

/** Half floats as numbers. */
export const HALF = Float32Array.from({ length: 65536 }, (_, i) => THREE.DataUtils.fromHalfFloat(i));
const W = 960, H = 540, WAYS = [64, 32] as const;
/** How far two pictures are apart, colour by colour: means, mean and largest difference by point as shares of the mean of the first, and shares of points off by over a tenth. */
export function apart(a: Uint16Array, b: Uint16Array, channels = 4) {
  const n = a.length / 4;
  return Array.from({ length: channels }, (_, k) => {
    let sa = 0, sb = 0, far = 0, all = 0, off = 0, bad = 0; for (let i = k; i < a.length; i += 4) sa += HALF[a[i]]; const least = (0.02 * Math.abs(sa)) / n;
    for (let i = k; i < a.length; i += 4) { const x = HALF[a[i]], y = HALF[b[i]], d = Math.abs(x - y); if (!(d < 1e9)) { bad++; continue; } sb += y; all += d; far = Math.max(far, d); if (d > 0.1 * Math.max(Math.abs(x), least)) off++; }
    const by = Math.max(Math.abs(sa), 1e-9); return { a: sa / n, by: (sb - sa) / by, mean: all / by, far: (far * n) / by, off: off / n, bad };
  });
}

export async function compare(hours: number[], floor = false, aurora = false) {
  const card = await openCard(floor); if (typeof card === 'string') throw new Error(card); const { device } = card;
  const renderer = new THREE.WebGLRenderer({ antialias: false, reversedDepthBuffer: true }); renderer.toneMapping = THREE.NoToneMapping; const world = new THREE.Scene(), old = new Sky(world, renderer), hidden = old as unknown as { shine: THREE.WebGLRenderTarget };
  const clouds = new Painter(device, new Pictures(device)).clouds(); let step = clouds.next(); while (!step.done) step = clouds.next();
  const sky = new NewSky(device, step.value); await sky.ready; const inside = sky as unknown as { whole: GPUTexture };
  const camera = new THREE.PerspectiveCamera(70, W / H, 0.2, 9000), target = (w: number, h: number) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true }), seen = target(W, H), ball = target(WAYS[0], WAYS[1] * 2);
  const read = async (t: GPUTexture) => { const row = Math.ceil((t.width * 8) / 256) * 256, b = device.createBuffer({ size: row * t.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = device.createCommandEncoder(); e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [t.width, t.height]); device.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ); const all = new Uint16Array(b.getMappedRange()), out = new Uint16Array(t.width * t.height * 4); for (let y = 0; y < t.height; y++) out.set(all.subarray((y * row) / 2, (y * row) / 2 + t.width * 4), y * t.width * 4); b.destroy(); return out; };
  // Both lights read the same way: a map of all directions, on dull surfaces in its first half and at a middling roughness in the other.
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { cube: { value: null } }, depthTest: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 vUv; uniform samplerCube cube; void main() { float a = vUv.x * 6.2831853, e = (fract(vUv.y * 2.0) - 0.5) * 3.14159265; gl_FragColor = textureLod(cube, vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e)), vUv.y < 0.5 ? 5.0 : 3.2); }' })); quad.frustumCulled = false; const plain = new THREE.Scene(); plain.add(quad);
  const ways = device.createShaderModule({ code: `@group(0) @binding(0) var cube: texture_cube<f32>; @group(0) @binding(1) var by: sampler;
    @vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.0, 1.0); }
    @fragment fn fs(@builtin(position) at: vec4f) -> @location(0) vec4f { let u = at.xy / vec2f(${WAYS[0]}.0, ${WAYS[1] * 2}.0); let a = u.x * 6.2831853; let e = (fract(u.y * 2.0) - 0.5) * 3.14159265; return textureSampleLevel(cube, by, vec3f(cos(a) * cos(e), sin(e), sin(a) * cos(e)), select(3.2, 5.0, u.y < 0.5)); }` }), pipe = device.createRenderPipeline({ layout: 'auto', vertex: { module: ways }, fragment: { module: ways, targets: [{ format: 'rgba16float' }] } });
  const flat = (w: number, h: number) => device.createTexture({ size: [w, h], format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING }), own = flat(W, H), ownBall = flat(WAYS[0], WAYS[1] * 2), depth = device.createTexture({ size: [W, H], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT });
  const rows = [], sheets: Record<string, string> = {}, one4 = new Uint16Array(4);
  for (const hour of hours) {
    old.aim(hour); if (aurora) { old.wantAurora(true); for (let i = 0; i < 14 * 86; i++) old.update(camera.position, 0.02); }
    const strength = old.aurora.uniforms.uAuroraOn.value, now = { hour, dt: 0, aurora: strength, camera };
    // Both show the same moment of the northern lights: the one of WebGL's last whole picture.
    if (aurora) { const t = (old.aurora as unknown as { m: THREE.ShaderMaterial }).m.uniforms.uTime.value as number; Object.assign(sky, { time: t, moment: t, cut: 0 }); for (let i = 0; i < 14; i++) sky.update({ ...now, relit: !i }); }
    const t0 = performance.now(); old.repaint(); renderer.readRenderTargetPixels(old.panorama, 0, 0, 1, 1, one4); const oldMs = performance.now() - t0;
    const t1 = performance.now(); sky.update({ ...now, relit: true }); await device.queue.onSubmittedWorkDone(); const ms = performance.now() - t1;
    const { panorama: p } = old, one = new Uint16Array(p.width * p.height * 4); renderer.readRenderTargetPixels(p, 0, 0, p.width, p.height, one); const painting = apart(one, await read(inside.whole));
    (quad.material as THREE.ShaderMaterial).uniforms.cube.value = hidden.shine.texture; renderer.setRenderTarget(ball); renderer.render(plain, camera); const l0 = new Uint16Array(WAYS[0] * WAYS[1] * 8); renderer.readRenderTargetPixels(ball, 0, 0, WAYS[0], WAYS[1] * 2, l0);
    const e = device.createCommandEncoder(), b = e.beginRenderPass({ colorAttachments: [{ view: ownBall.createView(), loadOp: 'clear', storeOp: 'store' }] }); b.setPipeline(pipe); b.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: sky.shine }, { binding: 1, resource: sky.by }] })); b.draw(3); b.end(); device.queue.submit([e.finish()]); const l1 = await read(ownBall), half = l0.length / 2;
    const light = apart(l0.subarray(0, half), l1.subarray(0, half), 3), gloss = apart(l0.subarray(half), l1.subarray(half), 3);
    // Four looks: towards the light of the hour, away from it, north, and up.
    const c = document.createElement('canvas'); c.width = W * 3; c.height = H * 4; const g = c.getContext('2d')!, views = [], s = old.dir, bright = old.look.exposure * 0.6;
    for (const [i, look] of [[s.x, Math.max(s.y, 0.12), s.z], [-s.x, 0.25, -s.z], [0, 0.35, -1], [0.05, 1, 0.1]].entries()) {
      camera.position.set(0, 0, 0); camera.lookAt(look[0], look[1], look[2]); camera.updateMatrixWorld(); renderer.setRenderTarget(seen); renderer.clear(); renderer.render(world, camera); const v0 = new Uint16Array(W * H * 4); renderer.readRenderTargetPixels(seen, 0, 0, W, H, v0);
      sky.update({ ...now, relit: false }); const f = device.createCommandEncoder(), q = f.beginRenderPass({ colorAttachments: [{ view: own.createView(), loadOp: 'clear', storeOp: 'store' }], depthStencilAttachment: { view: depth.createView(), depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'discard' } }); sky.behind(q); q.end(); device.queue.submit([f.finish()]);
      const top = await read(own), v1 = new Uint16Array(top.length); for (let y = 0; y < H; y++) v1.set(top.subarray(y * W * 4, (y + 1) * W * 4), (H - 1 - y) * W * 4); views.push(apart(v0, v1, 3));
      const shade = (d: Uint16Array, k: number) => 255 * (1 - Math.exp(-HALF[d[k]] * bright)) ** 0.4545, img = [0, 1, 2].map(() => g.createImageData(W, H));
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = ((H - 1 - y) * W + x) * 4, o = (y * W + x) * 4; for (let j = 0; j < 3; j++) { const u = shade(v0, k + j), w = shade(v1, k + j); img[0].data[o + j] = u; img[1].data[o + j] = w; img[2].data[o + j] = 128 + 4 * (w - u); } for (const m of img) m.data[o + 3] = 255; }
      img.forEach((m, j) => g.putImageData(m, j * W, i * H));
    }
    renderer.setRenderTarget(null); sheets[String(hour)] = c.toDataURL('image/png').split(',')[1]; rows.push({ hour, painting, light, gloss, views, ms, oldMs });
  }
  return { card: card.name, rows, sheets };
}
