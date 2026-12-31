// The page's side of tools/kinds.mjs: one kind of surface drawn by WebGL into numbers, and what the matter pictures of WebGPU hold of it.
import * as THREE from 'three';
import { KINDS, type Kind, kindOf } from '../src/draw/kinds';
import type { Go } from '../src/gpu/part';
import { MODELS } from '../src/world/plants';
import { THIN } from '../src/world/thin';
import { SURFACES } from '../src/world/surfaces';

interface Running { renderer: THREE.WebGLRenderer; camera: THREE.PerspectiveCamera; town: { scene: THREE.Scene }; drawing: { go: Go; world: { adapter: { looks: { whole: Uint32Array } } } } }
/** Three makes a surface rougher where it bends within a point, but only with the light; `done` in lib/kind.wgsl does so at once. */
const blunt = (rough: string) => { const b = 'max(abs(dFdx(nonPerturbedNormal)), abs(dFdy(nonPerturbedNormal)))'; return `min(max(${rough}, 0.045) + max(${b}.x, max(${b}.y, ${b}.z)), 1.0)`; };
/** What each of four pictures holds, at the end of WebGL's shader. The last number of the third tells the class or style apart. */
const HOLDS = ({ tell, colour = 'diffuseColor.rgb', glow = 'vec3(0.0)', relief = 'gLit, gOpen', rough = blunt('roughnessFactor') }: Tells) => [`vec4(sqrt(clamp(${colour}, 0.0, 1.0)), 1.0)`, 'vec4(normalize((vec4(normal, 0.0) * viewMatrix).xyz) * 0.5 + 0.5, 1.0)', `vec4(${rough}, ${relief}, (${tell} + 1.0) / 255.0)`, `vec4(sqrt(clamp(${glow}, 0.0, 1.0)), 1.0)`];
interface Tells { tell: string; colour?: string; glow?: string; /** What its hollows leave of sun and sky. */ relief?: string; /** Three's own `material.roughness` has what bends within a point in it already. */ rough?: string; /** Names of the classes, if not a style. */ names?: readonly string[] }
const PLAIN: Tells = { tell: '0.0', relief: '1.0, 1.0' };
/** A style is told as sort × 16 + texture. */
const TELL: Partial<Record<Kind, Tells>> = { ground: { tell: 'float(vClass)' }, facade: { tell: '(floor(vStyle.x + 0.5) * 16.0 + mod(floor(vStyle.y + 0.5), 16.0))', glow: 'gGlow' },
  leaf: { rough: 'material.roughness', tell: '(vSoft > 0.5 ? 0.0 : 1.0 + floor(vBark.z + 0.5))', names: ['leaves', 'pine bark', 'flaking bark', 'spruce bark', 'ridged bark', 'birch bark'] }, treePicture: { tell: 'vModel', relief: 'exp(-0.5 * gCrossed), (0.70 * exp(-0.75 * gSunk))', names: MODELS.map((m) => `${m.kind} ${m.variant}`) },
  reed: { ...PLAIN, names: ['reeds'] }, flower: { ...PLAIN, names: ['flowers'] }, hedge: { ...PLAIN, names: ['hedge'] },
  prop: { ...PLAIN, tell: 'floor(vStuff.z + 0.5)', names: ['bare', 'wood along x', 'wood along y', 'wood along z', 'zinc', 'paint', 'hull', 'cloth'] }, tram: { ...PLAIN, tell: 'floor(vTramPart + 0.5)', glow: 'totalEmissiveRadiance', names: ['hull', 'gaps', 'roof', 'bogies', 'rubber', 'screens', 'floor', 'inner walls', 'seats', 'rails', 'ceiling lamps'] },
  ...Object.fromEntries((['carPaint', 'mat', 'platform', 'rail', 'roughLand', 'roughHouse', 'roughTree', 'farShore'] as const).map((k) => [k, { ...PLAIN, names: [k] }])), ...Object.fromEntries((['sign', 'signal', 'boat', 'carPart'] as const).map((k) => [k, { ...PLAIN, glow: 'totalEmissiveRadiance', names: [k] }])),
  person: { ...PLAIN, tell: 'vPart.x', rough: blunt('gRough'), names: ['limb', 'face', 'eyes', 'hair', 'top', 'under', 'bottom', 'sock', 'shoe', 'sole', 'bag', 'cap', 'hand'] }, skin: { ...PLAIN, rough: 'material.roughness', names: ['skin'] }, cloth: { ...PLAIN, names: ['cloth'] }, hair: { ...PLAIN, names: ['hair'] }, figure: { ...PLAIN, glow: 'totalEmissiveRadiance', names: ['figure'] }, bird: { ...PLAIN, names: ['bird'] } }, LOOK = 48, KIND = 14;
const NAMES = ['red', 'green', 'blue', 'x', 'y', 'z', 'rough', 'shade', 'open', 'glow r', 'glow g', 'glow b'], N = NAMES.length;

export async function compare(kind: Kind) {
  const g = (window as unknown as { game: Running }).game, { renderer: r, camera, drawing: { go, world } } = g, [w, h] = go.size, [sx, sy] = go.jitter?.(go.count - 1) ?? [0, 0];
  // The renderer of our own shifts each frame a little; the same shift here, or edges and thin strips never match.
  camera.setViewOffset(w, h, -sx, -sy, w, h); const old = byWebGL(g.town.scene, r, camera, kind, w, h); camera.clearViewOffset();
  const [colour, direction, matter, number, glow] = await Promise.all(['colour', 'direction', 'matter', 'number', 'glow'].map((n) => read(go, n))), format = go.texture('glow').format, { whole } = world.adapter.looks, mine = KINDS.indexOf(kind), rows = new Map<number, { n: number; a: Float64Array; b: Float64Array; off: Float64Array }>();
  const c = document.createElement('canvas'); const ROWS = TELL[kind]!.glow ? 3 : 2; c.width = w * 3; c.height = h * ROWS; const p = c.getContext('2d')!, picture = p.createImageData(w * 3, h * ROWS); picture.data.fill(255);
  const one = new Float64Array(N), two = new Float64Array(N), all = new Uint8Array(colour.buffer), root = (v: number) => Math.sqrt(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = ((h - 1 - y) * w + x) * 4; if (whole[(number[i] & 0xffff) * LOOK + KIND] !== mine || !old[2][o + 3] || (!number[i] && !direction[i])) continue;
    for (let k = 0; k < 3; k++) { one[k] = old[0][o + k]; one[3 + k] = old[1][o + k]; one[6 + k] = old[2][o + k]; two[k] = root(all[i * 4 + k] / 255) * 255; }
    unfold(direction[i]).forEach((v, k) => { two[3 + k] = (v * 0.5 + 0.5) * 255; }); two[6] = matter[i] & 255; two[7] = (matter[i] >>> 18) & 255; two[8] = all[i * 4 + 3];
    light(glow, i, format).forEach((v, k) => { one[9 + k] = old[3][o + k]; two[9 + k] = Math.sqrt(Math.min(1, v)) * 255; });
    const key = old[2][o + 3] - 1; let q = rows.get(key); if (!q) rows.set(key, q = { n: 0, a: new Float64Array(N), b: new Float64Array(N), off: new Float64Array(N) }); q.n++; for (let k = 0; k < N; k++) { q.a[k] += one[k]; q.b[k] += two[k]; if (Math.abs(one[k] - two[k]) > 8) q.off[k]++; }
    for (const [row, from] of [[0, 0], [1, 3], [2, 9]] as const) if (row < ROWS) for (let k = 0; k < 3; k++) { const at = ((y + row * h) * w * 3 + x) * 4 + k; picture.data[at] = one[from + k]; picture.data[at + w * 4] = two[from + k]; picture.data[at + w * 8] = 128 + (two[from + k] - one[from + k]) * 4; }
  }
  p.putImageData(picture, 0, 0); const list = [...rows].sort((a, b) => b[1].n - a[1].n).map(([k, q]) => ({ of: kind === 'ground' ? SURFACES[k] : TELL[kind]!.names?.[k] ?? `${k >> 4} texture ${k & 15}`, n: q.n, by: NAMES.map((name, i) => ({ name, mean: q.a[i] / q.n, by: (q.b[i] - q.a[i]) / q.n, off: q.off[i] / q.n })) }));
  return { rows: list, png: c.toDataURL('image/png').split(',')[1] };
}
/** As `unfold` in lib/surface.wgsl. */
function unfold(d: number) { let x = ((d & 0x3fff) / 0x3fff) * 2 - 1, y = (((d >>> 14) & 0x3fff) / 0x3fff) * 2 - 1; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const a = (1 - Math.abs(y)) * (x < 0 ? -1 : 1); y = (1 - Math.abs(x)) * (y < 0 ? -1 : 1); x = a; } const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; }

/** The same meshes with their own material, whose shader says at its end what it found instead of lighting it. */
function byWebGL(scene: THREE.Scene, r: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, kind: Kind, w: number, h: number) {
  const to = new THREE.WebGLRenderTarget(w, h), was = r.getRenderTarget(), colour = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), made = new Map<THREE.Material, THREE.Material[]>(), draw = HOLDS(TELL[kind]!).map(() => new THREE.Scene());
  const saying = (m: THREE.Material) => { let l = made.get(m); if (!l) made.set(m, l = HOLDS(TELL[kind]!).map((what, k) => { const q = m.clone(); q.onBeforeCompile = (s, o) => { m.onBeforeCompile(s, o); s.fragmentShader = s.fragmentShader.replace(/\}\s*$/, `gl_FragColor = ${what}; }`); }; q.customProgramCacheKey = () => `${m.customProgramCacheKey()} says ${k}`; q.defines = { ...m.defines }; /* a copy forgets them */ q.alphaToCoverage = false; q.transparent = false; q.blending = THREE.NoBlending; return q; })); return l; };
  scene.traverseVisible((o) => {
    const m = o as THREE.InstancedMesh; /* what is thinner than a point is laid over later */ if (!m.isMesh || m.layers.mask === 1 << THIN || kindOf([m.material].flat()[0] as THREE.Material)?.kind !== kind) return; const from = [m.material].flat()[0] as THREE.Material, bent = o as THREE.SkinnedMesh;
    saying(from).forEach((q, k) => { let c: THREE.Mesh; if (m.isInstancedMesh) { const i = c = new THREE.InstancedMesh(m.geometry, q, 0); i.instanceMatrix = m.instanceMatrix; i.instanceColor = m.instanceColor; i.count = m.count; } else if (bent.isSkinnedMesh) { const b = c = new THREE.SkinnedMesh(m.geometry, q); b.bindMode = bent.bindMode; b.bind(bent.skeleton, bent.bindMatrix); b.bindMatrixInverse.copy(bent.bindMatrixInverse); } else c = new THREE.Mesh(m.geometry, q); c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false; c.matrixWorld.copy(m.matrixWorld); c.frustumCulled = false; draw[k].add(c); });
  });
  const out = draw.map((s) => { s.matrixWorldAutoUpdate = false; r.setRenderTarget(to); r.setClearColor(0, 0); r.clear(); r.render(s, camera); const b = new Uint8Array(w * h * 4); r.readRenderTargetPixels(to, 0, 0, w, h, b); return b; });
  r.setRenderTarget(was); r.setClearColor(colour, alpha); to.dispose(); for (const l of made.values()) for (const m of l) m.dispose(); return out;
}
/** One point of `glow`: in halves of four numbers, or in three of 11, 11 and 10 bits, which are halves without a sign and with fewer digits. */
function light(a: Uint32Array, i: number, format: string) {
  const half = THREE.DataUtils.fromHalfFloat; if (format === 'rgba16float') return [half(a[i * 2] & 0xffff), half(a[i * 2] >>> 16), half(a[i * 2 + 1] & 0xffff)];
  return [half((a[i] & 0x7ff) << 4), half(((a[i] >>> 11) & 0x7ff) << 4), half((a[i] >>> 22) << 5)];
}
/** A picture of the last frame, as whole numbers of four bytes, first row at the top. */
async function read(go: Go, name: string) {
  const t = go.texture(name), n = t.format === 'rgba16float' ? 2 : 1, wide = Math.ceil((t.width * 4 * n) / 256) * 256, b = go.device.createBuffer({ size: wide * t.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = go.device.createCommandEncoder();
  e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: wide }, [t.width, t.height]); go.device.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ); const from = new Uint32Array(b.getMappedRange()), out = new Uint32Array(t.width * t.height * n);
  for (let y = 0; y < t.height; y++) out.set(from.subarray((y * wide) / 4, (y * wide) / 4 + t.width * n), y * t.width * n); b.destroy(); return out;
}
