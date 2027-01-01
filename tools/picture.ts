// The page's half of tools/picture.mjs. A small scene is worked out ray by ray for each frame and handed to both renderers as light and depth: WebGL's `Post.render` as the game calls it, and the parts of src/gpu/picture. What each pass makes of it is compared.
// The camera, a bike and a car move, so that the blending of frames is tried with all that it follows. The air (sunbeams, glow of lamps) is not built yet and is left out on both sides. By the sea stand a beach and things in the water; the mirror image is the one found in the picture itself, as on Medium.
import * as THREE from 'three';
import type { Frame } from '../src/draw/frame';
import { openCard } from '../src/gpu/core/device';
import { Pictures } from '../src/gpu/core/pictures';
import { Frames } from '../src/gpu/frame';
import { Go, type Part, STAGES } from '../src/gpu/part';
import { bounce, finish, haze, hollow } from '../src/gpu/picture/part';
import { shift, steadied, steady } from '../src/gpu/picture/steady';
import { sky } from '../src/gpu/sky/part';
import { sea, waves as swells } from '../src/gpu/water/water';
import { Post } from '../src/world/post';
import { Sky } from '../src/world/sky';
import { noiseTexture } from '../src/world/surfaces';
import { shelter, sheltered, Waves } from '../src/world/waves';
import { apart, HALF } from './sky.ts'; // with its ending: tools/sky.mjs lies beside it

export interface Case { name: string; hour: number; mist?: number; bank?: number; blur?: number; dark?: number; still?: boolean; /** By the sea: metres that the eye stands inland and above the water, and whether the wind has open water before it. */ sea?: { back: number; high: number; open?: boolean }; quality?: Frame['quality'] }
const HOW_MANY = 10, NEAR = 0.2, FAR = 9000;
interface Box { at: [number, number, number]; half: [number, number, number]; turn: number; colour: [number, number, number]; glow?: number }

const bikeAt = (t: number) => new THREE.Vector3(300.2 + t * 0.4, 2, -500 - t * 6), carAt = (t: number) => ({ x: 296.6, y: 2, z: -527 + t * 9, heading: 0.1 });
const boxes = (t: number): Box[] => {
  const b = bikeAt(t), c = carAt(t), dark: Box['colour'] = [0.02, 0.02, 0.02], out: Box[] = [{ at: [b.x, 2.95, b.z], half: [0.2, 0.75, 0.3], turn: 0, colour: [0.5, 0.1, 0.1] }, { at: [b.x, 2.34, b.z - 0.5], half: [0.02, 0.32, 0.32], turn: 0, colour: dark }, { at: [b.x, 2.34, b.z + 0.5], half: [0.02, 0.32, 0.32], turn: 0, colour: dark }, { at: [c.x, 2.85, c.z], half: [0.9, 0.7, 2.1], turn: c.heading, colour: [0.1, 0.2, 0.5] }];
  for (let i = 0; i < 9; i++) out.push({ at: [305 + (i % 3) * 7, 5, -505 - i * 9], half: [2 + (i % 2), 3 + (i % 4), 3], turn: i * 0.13, colour: [0.35 + 0.05 * i, 0.3, 0.22] }, { at: [302.2, 4, -503 - i * 3], half: [0.03, 2, 0.03], turn: 0, colour: [0.2, 0.2, 0.2] }, { at: [294, 5.5, -506 - i * 8], half: [0.12, 0.12, 0.12], turn: 0, colour: [1, 0.8, 0.5], glow: 30 });
  return out;
};
/** A beach that falls 1 in 12 towards the water, eastwards or, where the sea is open, westwards; posts, a wall and a box in the water. */
const SHORE = 300, FALL = 1 / 12;
const seaside = (way: number): Box[] => [{ at: [SHORE + 6 * way, 0.4, -508], half: [0.15, 1.6, 0.15], turn: 0, colour: [0.3, 0.25, 0.2] }, { at: [SHORE + 9 * way, 0.3, -516], half: [2.4, 0.9, 0.8], turn: 0.4, colour: [0.6, 0.6, 0.62] }, { at: [SHORE + 14 * way, 0.2, -540], half: [15, 1.2, 1.5], turn: 0, colour: [0.35, 0.33, 0.3] }, { at: [SHORE + 90 * way, 5, -600], half: [12, 8, 6], turn: 0.2, colour: [0.5, 0.3, 0.2] }];
const rough = (x: number, z: number) => { const s = Math.sin(Math.floor(x * 7) * 12.9898 + Math.floor(z * 7) * 78.233) * 43758.5453; return s - Math.floor(s); };

/** Light (three colours and the share not from the sun) and metres ahead for each point, first row on top. */
function trace(camera: THREE.PerspectiveCamera, w: number, h: number, t: number, [sx, sy]: readonly [number, number], sun: THREE.Vector3, strong: number, boxes: Box[], ground: THREE.Plane) {
  const light = new Float32Array(w * h * 4), metres = new Float32Array(w * h), up = Math.tan((camera.fov * Math.PI) / 360), side = up * camera.aspect, m = camera.matrixWorld.elements, o = camera.position, all = boxes.map((b) => { const c = Math.cos(b.turn), s = Math.sin(b.turn), x = o.x - b.at[0], z = o.z - b.at[2]; return { b, c, s, from: [c * x - s * z, o.y - b.at[1], s * x + c * z] }; });
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const a = (((x + 0.5 - sx) * 2) / w - 1) * side, e = (1 - ((y + 0.5 - sy) * 2) / h) * up, d = [m[0] * a + m[4] * e - m[8], m[1] * a + m[5] * e - m[9], m[2] * a + m[6] * e - m[10]];
    const { normal: g } = ground, falls = g.x * d[0] + g.y * d[1] + g.z * d[2]; let near = falls < 0 ? -ground.distanceToPoint(o) / falls : Infinity, n = [g.x, g.y, g.z], hit: Box | null = null; if (near > 6000) near = Infinity;
    for (const { b, c, s, from } of all) {
      const r = [c * d[0] - s * d[2], d[1], s * d[0] + c * d[2]]; let t0 = 0, t1 = near, axis = -1; for (let k = 0; k < 3; k++) { const p = (-b.half[k] - from[k]) / r[k], q = (b.half[k] - from[k]) / r[k], lo = Math.min(p, q); if (lo > t0) { t0 = lo; axis = k; } t1 = Math.min(t1, Math.max(p, q)); }
      if (axis < 0 || t0 >= t1) continue; near = t0; hit = b; const g = -Math.sign(r[axis]); n = axis === 1 ? [0, g, 0] : axis === 0 ? [c * g, 0, -s * g] : [s * g, 0, c * g];
    }
    if (near === Infinity) { light.set([0.4, 0.5, 0.7, 1], i * 4); metres[i] = Infinity; continue; }
    const px = o.x + d[0] * near, pz = o.z + d[2] * near, grain = near < 60 ? 0.6 + 0.8 * rough(px, pz) : 1, colour = hit?.colour ?? [0.2, 0.22, 0.17], from = Math.max(0, n[0] * sun.x + n[1] * sun.y + n[2] * sun.z) * strong, rest = 0.35 + 0.15 * n[1] + (hit?.glow ?? 0);
    for (let k = 0; k < 3; k++) light[i * 4 + k] = colour[k] * grain * (from + rest); light[i * 4 + 3] = rest / (from + rest); metres[i] = near;
  }
  return { light, metres };
}
const halves = (f: Float32Array) => Uint16Array.from(f, (v) => THREE.DataUtils.toHalfFloat(v));
/** Rows from the foot instead of from the top, or the other way. */
const turned = <T extends Uint16Array | Float32Array | Uint8Array>(a: T, h: number): T => { const n = a.length / h, out = a.slice() as T; for (let y = 0; y < h; y++) out.set(a.subarray(y * n, (y + 1) * n), (h - 1 - y) * n); return out; };

export async function compare(cases: Case[], floor = false, w = 480, h = 270, bigger = 1.5) {
  const card = await openCard(floor); if (typeof card === 'string') throw new Error(card); const { device } = card, W = Math.round(w * bigger), H = Math.round(h * bigger), U = GPUTextureUsage;
  const renderer = new THREE.WebGLRenderer({ antialias: false, reversedDepthBuffer: true, preserveDrawingBuffer: true }); renderer.setSize(W, H, false); renderer.toneMapping = THREE.NoToneMapping; const old = new Sky(new THREE.Scene(), renderer), noise = noiseTexture();
  // What the scene writes: the traced light and depth, as if it had been drawn.
  const given = { light: { value: null as THREE.Texture | null }, deep: { value: null as THREE.Texture | null } }, quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: given, depthFunc: THREE.AlwaysDepth, toneMapped: false, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.5, 1.0); }', fragmentShader: 'uniform sampler2D light; uniform highp sampler2D deep; void main() { ivec2 p = ivec2(gl_FragCoord.xy); gl_FragColor = texelFetch(light, p, 0); gl_FragDepth = texelFetch(deep, p, 0).r; }' })), drawn = new THREE.Scene(); quad.frustumCulled = false; drawn.add(quad);
  const stage = { draw(r: THREE.WebGLRenderer, c: THREE.Camera, _all: boolean, first?: boolean) { if (first) { r.clear(); r.render(drawn, c); } } }, waves = new Waves(); Object.assign(waves, { dispose() {} }); // every case has a `Post` of its own, which would let go of them
  const go = new Go(card, new Pictures(device)); go.frames = new Frames(device, card.has.has('timestamp-query')); const screen = device.createTexture({ size: [W, H], format: card.format, viewFormats: [`${card.format}-srgb` as GPUTextureFormat], usage: U.RENDER_ATTACHMENT | U.COPY_SRC }); go.screen = () => screen.createView({ format: `${card.format}-srgb` as GPUTextureFormat });
  const lightIn = device.createTexture({ size: [w, h], format: 'rgba16float', usage: U.TEXTURE_BINDING | U.COPY_DST }), depthIn = device.createTexture({ size: [w, h], format: 'r32float', usage: U.TEXTURE_BINDING | U.COPY_DST }), goneIn = device.createTexture({ size: [w, h], format: 'rgba16float', usage: U.TEXTURE_BINDING | U.COPY_DST });
  const module = device.createShaderModule({ code: `@group(0) @binding(0) var light: texture_2d<f32>; @group(0) @binding(1) var deep: texture_2d<f32>; @group(0) @binding(2) var gone: texture_2d<f32>; struct Out { @location(0) lit: vec4f, @location(1) motion: vec2f, @builtin(frag_depth) depth: f32 }
    @vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i32(i & 1u) * 4 - 1), f32(i32(i >> 1u) * 4 - 1), 0.5, 1.0); } @fragment fn fs(@builtin(position) at: vec4f) -> Out { let p = vec2i(at.xy); return Out(textureLoad(light, p, 0), textureLoad(gone, p, 0).xy, textureLoad(deep, p, 0).r); }` });
  const reads = (binding: number, sampleType: GPUTextureSampleType) => ({ binding, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType } }), layout = device.createBindGroupLayout({ entries: [reads(0, 'float'), reads(1, 'unfilterable-float'), reads(2, 'float')] }), pipe = device.createRenderPipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }), vertex: { module }, fragment: { module, targets: [{ format: 'rgba16float' }, { format: 'rg16float' }] }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' } });
  const world = (): Part => ({ name: 'world', stage: 'matter', makes: { lit: { format: 'rgba16float', size: 'drawn', by: 'both' }, motion: { format: 'rg16float', size: 'drawn', by: 'draw' }, depth: { format: 'depth32float', size: 'drawn', by: 'draw' } }, run(g) { g.frames.draw('world', { colorAttachments: ['lit', 'motion'].map((n) => ({ view: g.view(n), loadOp: 'clear', storeOp: 'store' })), depthStencilAttachment: { view: g.view('depth'), depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' } }, (p) => { p.setPipeline(pipe); p.setBindGroup(0, g.group(layout, [g.view(lightIn), g.view(depthIn), g.view(goneIn)])); p.draw(3); }); } });
  const parts = [sky, swells, world, hollow, bounce, sea, haze, steady, finish].map((make) => make(go)), inTurn = STAGES.flatMap((s) => parts.filter((p) => p.stage === s)); for (const p of parts) go.announce(p.makes); await Promise.all(parts.map((p) => p.ready));
  const read = async (t: GPUTexture, bytes: number) => { const row = Math.ceil((t.width * bytes) / 256) * 256, b = device.createBuffer({ size: row * t.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = device.createCommandEncoder(); e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [t.width, t.height]); device.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ); const all = new Uint8Array(b.getMappedRange()), out = new Uint8Array(t.width * t.height * bytes); for (let y = 0; y < t.height; y++) out.set(all.subarray(y * row, y * row + t.width * bytes), y * t.width * bytes); b.destroy(); return out; };
  const rows: { name: string; passes: Record<string, ReturnType<typeof apart>> }[] = [], sheets: Record<string, string> = {};
  for (const q of cases) {
    old.aim(q.hour); old.repaint(); const post = new Post(renderer, old, noise, waves), hidden = post as unknown as Record<'open' | 'bounced' | 'past' | 'metered', THREE.WebGLRenderTarget[]> & { compose: { u: Record<string, THREE.IUniform> }; lit: THREE.WebGLRenderTarget; lens: { uFrame: { value: number } } };
    Object.assign(post.air, { update: () => null, restart() {} }); const quality = q.quality ?? 'ultra', small = quality !== 'low', thrown = small && quality !== 'medium'; post.setQuality({ samples: 0, occlusion: small, reflections: small, bounce: thrown, steady: true, mirror: false }); post.setSize(w, h, W, H); go.resize([w, h], [W, H]);
    const way = q.sea?.open ? -1 : 1, half = 1000, side = 500, isLand = Uint8Array.from({ length: side * side }, (_, i) => (!q.sea || way * ((i % side) * 4 + 2 - half) < 0 ? 1 : 0)), work = sheltered(isLand, side, 4); let step = work.next(); while (!step.done) step = work.next(); const around: ReturnType<typeof shelter> = { ...step.value, mid: [SHORE, -500] };
    waves.enter(around); go.told.shore(around); Object.assign(hidden.compose.u.uHalf, { value: half }); hidden.compose.u.uShore.value = waves.map; (hidden.compose.u.uShoreMid.value as THREE.Vector2).set(SHORE, -500);
    const beach = q.sea ? new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(FALL * way, 1, 0).normalize(), new THREE.Vector3(SHORE, 0, 0)) : new THREE.Plane(new THREE.Vector3(0, 1, 0), -2);
    // Both count their frames alike, or they would look from different places in each point.
    const camera = new THREE.PerspectiveCamera(62, w / h, NEAR, FAR), bike = new THREE.Object3D(); hidden.lens.uFrame.value = go.count % 64; let viewWas: THREE.Matrix4 | null = null, bikeWas: THREE.Vector3 | null = null;
    for (let i = 0; i < HOW_MANY; i++) {
      const t = 1 + (q.still ? 0 : i / 30), b = bikeAt(t), look = old.look; bike.position.copy(b); bike.rotation.y = Math.PI; bike.updateMatrixWorld(); camera.position.set(b.x + 0.5, b.y + 2.4, b.z + 5); camera.lookAt(b.x - 0.4, b.y + 1.3, b.z - 4); if (q.sea) { camera.position.set(SHORE - way * q.sea.back, q.sea.high, -500 - t * 0.5); camera.lookAt(SHORE + way * 30, 0, -535); } camera.updateMatrixWorld();
      const frame: Frame = { scene: drawn, camera, quality, cut: i === 0, time: 100 + i / 30, dt: 1 / 30, hour: q.hour, relit: i === 0, look, weather: { ...old.weather, mist: q.mist ?? 0 }, sun: old.dir, aurora: 0, plants: null, waterLevel: null, waterShare: 1, wakes: q.sea ? [{ x: SHORE + way * 26, z: -520 - t * 6, dx: 0.2 * way, dz: -0.98, speed: 6, long: 3.2, wide: 1.1, bend: 0.002, lean: 0.03, light: q.hour > 18 ? [3, 0.4, 0.2] : [0, 0, 0], high: 2.4 }] : [], paddlers: q.sea ? [[SHORE + way * 5, -505, 0.1, -0.5, 1, 0], [SHORE + way * 7, -506, 0, 0, 0.6, 0.8]] : [], grass: [], treads: [], rollers: [{ ...carAt(t), half: [2.1, 0.9], tall: 1.6 }], bike, headlight: { at: b, to: b, power: 0 }, focus: { at: 5, blur: q.blur ?? 0 }, dark: q.dark ?? 0, bank: q.bank ?? 0 };
      const { light, metres } = trace(camera, w, h, t, shift(go.count, 32), old.dir, 2.2 * look.power, q.sea ? seaside(way) : boxes(t), beach), half = halves(light), a = new THREE.DataTexture(turned(half, h), w, h, THREE.RGBAFormat, THREE.HalfFloatType), d = new THREE.DataTexture(turned(metres.map((z) => (z === Infinity ? 0 : ((NEAR * FAR) / z - NEAR) / (FAR - NEAR))), h), w, h, THREE.RedFormat, THREE.FloatType); a.needsUpdate = d.needsUpdate = true; given.light.value = a; given.deep.value = d;
      post.render(stage as never, frame); a.dispose(); d.dispose();
      // The bike says for itself how far it went, as the world does when it is drawn.
      const went = new Float32Array(w * h * 4), view = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse), step = b.clone().sub(bikeWas ?? b), p = new THREE.Vector3(), o = new THREE.Vector3();
      if (viewWas) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [sx, sy] = shift(go.count, 32), m = metres[y * w + x]; if (m > 20) continue; p.set(((x + 0.5 - sx) / w) * 2 - 1, 1 - ((y + 0.5 - sy) / h) * 2, 0.5).unproject(camera).sub(camera.position); p.multiplyScalar(m / p.dot(camera.getWorldDirection(o))).add(camera.position); if (Math.abs(p.x - b.x) > 0.42 || Math.abs(p.z - b.z) > 0.95 || p.y < b.y + 0.03 || p.y > b.y + 1.85) continue; o.copy(p).sub(step).applyMatrix4(viewWas); p.applyMatrix4(viewWas); went[(y * w + x) * 4] = p.x - o.x; went[(y * w + x) * 4 + 1] = p.y - o.y; }
      viewWas = view; bikeWas = b; device.queue.writeTexture({ texture: goneIn }, halves(went), { bytesPerRow: w * 8 }, [w, h]);
      device.queue.writeTexture({ texture: lightIn }, half, { bytesPerRow: w * 8 }, [w, h]); device.queue.writeTexture({ texture: depthIn }, metres.map((z) => NEAR / z), { bytesPerRow: w * 4 }, [w, h]); go.f = frame; go.frames.begin(); for (const p of inTurn) p.run(go); go.frames.end(); go.count++;
    }
    const passes: Record<string, ReturnType<typeof apart>> = {}, one = (t: THREE.WebGLRenderTarget) => { const u = new Uint16Array(t.width * t.height * 4); renderer.readRenderTargetPixels(t, 0, 0, t.width, t.height, u); return u; }, two = async (n: string | GPUTexture) => { const t = typeof n === 'string' ? go.texture(n) : n; return turned(new Uint16Array((await read(t, 8)).buffer), t.height); };
    const bytes = new Uint8Array(W * H * 4), gl = renderer.getContext() as WebGL2RenderingContext; renderer.setRenderTarget(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, bytes); renderer.resetState();
    passes.meter = apart(one(hidden.metered[1]).slice(0, 4), await two('meter'), 1); // one point is all it is; WebGL's happens to be larger
    // The sky has other metres in both, which no one reads: only what stands is compared.
    if (small) { const o0 = one(hidden.open[0]), o1 = await two('hollow'); for (let k = 0; k < o0.length; k += 4) if (HALF[o0[k + 2]] > 8000) for (let j = 0; j < 4; j++) o0[k + j] = o1[k + j] = 0;
    passes.hollow = apart(o0, o1); } if (thrown) passes.bounce = apart(one(hidden.bounced[0]), await two('bounced'), 3);
    passes.haze = apart(one(hidden.lit), await two('hazed')); passes.steady = apart(one(hidden.past[1]), await two(steadied(go)!));
    const mine = turned(await read(screen, 4), H); if (card.format === 'bgra8unorm') for (let k = 0; k < mine.length; k += 4) { const s = mine[k]; mine[k] = mine[k + 2]; mine[k + 2] = s; } const wide = (u: Uint8Array) => halves(Float32Array.from(u, (v) => v / 255)); passes.screen = apart(wide(bytes), wide(mine), 3);
    const c = document.createElement('canvas'); c.width = W * 3; c.height = H; const g = c.getContext('2d')!, img = [0, 1, 2].map(() => g.createImageData(W, H)); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = ((H - 1 - y) * W + x) * 4, o = (y * W + x) * 4; for (let j = 0; j < 3; j++) { img[0].data[o + j] = bytes[k + j]; img[1].data[o + j] = mine[k + j]; img[2].data[o + j] = 128 + 4 * (mine[k + j] - bytes[k + j]); } for (const m of img) m.data[o + 3] = 255; } img.forEach((m, j) => g.putImageData(m, j * W, 0));
    sheets[q.name] = c.toDataURL('image/png').split(',')[1]; rows.push({ name: q.name, passes }); post.dispose();
  }
  await device.queue.onSubmittedWorkDone(); await new Promise((r) => setTimeout(r, 200)); return { card: card.name, rows, sheets, times: { ...go.frames.times } };
}
