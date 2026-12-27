// The sea's waves. Three small squares of water, each with its own range of wavelengths, are drawn anew every frame from
// trains of waves that all run at their true speed; the sea in `post.ts` lays them over the water. How high they stand
// follows from how far the wind has blown over open water, which is worked out once for the whole map.
import { finish, type Parts } from './parts';
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Where the wind blows to, x and z: from the south-west, as it mostly does in Helsinki. Boats, gusts and waves all go by it. */
export const WIND: readonly [number, number] = [0.62, -0.7846];
const TRAINS = 26, SIZE = 256;
/** Side of each square in metres, shortest and longest wave in it, how far trains stray from the wind (radians), and the mean square of the slopes. */
const SQUARES = [
  { side: 83, from: 3.6, to: 23, spread: 0.48, steep: 0.0042 },
  { side: 21, from: 0.95, to: 4.4, spread: 0.55, steep: 0.0105 },
  { side: 5.3, from: 0.24, to: 1.2, spread: 0.8, steep: 0.017 },
];
/** The widest square is laid out twice, turned and stretched, so that no pattern comes back: turn, metres. */
export const LAID = [[-0.17, 83], [0.23, 121]] as const;

interface Train { nx: number; nz: number; k: number; high: number; speed: number; phase: number }
/** Whole numbers of waves across the square, so that its sides meet. */
function trains({ side, from, to, spread, steep }: (typeof SQUARES)[number], seed: number): Train[] {
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, main = Math.atan2(WIND[1], WIND[0]), out: Train[] = [], used = new Set<string>();
  for (let i = 0; out.length < TRAINS && i < 999; i++) {
    const long = from * (to / from) ** ((out.length + rand()) / TRAINS), a = main + (rand() + rand() + rand() - 1.5) * 1.4 * spread, nx = Math.round((side / long) * Math.cos(a)), nz = Math.round((side / long) * Math.sin(a)), n = Math.hypot(nx, nz);
    if (!n || used.has(`${nx},${nz}`)) continue; used.add(`${nx},${nz}`);
    const k = (2 * Math.PI * n) / side, peak = side > 50 ? Math.exp(-(((Math.log(side / n / 10)) / 0.75) ** 2)) + 0.12 : 1;
    out.push({ nx, nz, k, high: Math.sqrt(peak) / k, speed: Math.sqrt(9.81 * k + 7.3e-5 * k ** 3), phase: rand() * 2 * Math.PI });
  }
  // Each train's slopes have a mean square of half its steepness squared, a little more with sharpened crests.
  const sum = out.reduce((s, t) => s + (t.high * t.k) ** 2 * 0.58, 0), fit = Math.sqrt(steep / sum); for (const t of out) t.high *= fit; return out;
}
const ALL = SQUARES.map((s, i) => trains(s, 11 + i * 71));

const DRAW = `varying vec2 vUv; uniform vec4 uTrain[${TRAINS}]; uniform float uSide;
  void main() {
    float h = 0.0; vec2 s = vec2(0.0);
    for (int i = 0; i < ${TRAINS}; i++) {
      // Crests are sharper than troughs.
      vec4 t = uTrain[i]; float a = 6.2831853 * dot(t.xy, vUv) + t.w, c = cos(a), n = sin(a);
      h += t.z * (c + 0.2 * (2.0 * c * c - 1.0)); s -= t.z * t.xy * (n + 0.8 * n * c);
    }
    s *= 6.2831853 / uSide; gl_FragColor = vec4(h, s, dot(s, s));
  }`;

/** How the sea lies at a place: metres to land, below zero on land, and metres of open water upwind. */
export interface Shelter { data: Float32Array; n: number; step: number; half: number }

/** Work out `Shelter` for the whole map. */
export const shelter = (...all: Parameters<typeof shelterParts>) => finish(shelterParts(...all));
export function* shelterParts(surface: Uint8Array, half: number, water: number): Parts<Shelter> {
  const step = 2, n = (2 * half) / step, wide = 2 * half, land = new Uint8Array(n * n), data = new Float32Array(n * n * 2);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = (j * wide + i) * step; land[j * n + i] = surface[q] !== water || surface[q + wide + 1] !== water ? 1 : 0; }
  yield; const spread = function* (from: number): Parts<Float32Array> {
    const d = new Float32Array(n * n); for (let k = 0; k < d.length; k++) d[k] = land[k] === from ? 0 : 400; yield;
    const near = (k: number, o: number, c: number) => { if (d[o] + c < d[k]) d[k] = d[o] + c; }, a = 0.96 * step, b = 1.36 * step;
    for (let j = 1; j < n; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; near(k, k - 1, a); near(k, k - n, a); near(k, k - n - 1, b); near(k, k - n + 1, b); }
    yield; for (let j = n - 2; j >= 0; j--) for (let i = n - 2; i > 0; i--) { const k = j * n + i; near(k, k + 1, a); near(k, k + n, a); near(k, k + n + 1, b); near(k, k + n - 1, b); }
    return d;
  };
  const out = yield* spread(1); yield; const in_ = yield* spread(0); yield; for (let k = 0; k < out.length; k++) out[k] = land[k] ? 0.5 * step - in_[k] : out[k] - 0.5 * step;
  // Open water upwind, looked for in a fan of directions on a coarser grid; the sea goes on outside the map.
  const c = 8, m = wide / c, f = c / step, wet = new Uint8Array(m * m), far = new Float32Array(m * m), fan = [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75], OPEN = 7000;
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { let k = 0; for (let v = 0; v < f; v++) for (let u = 0; u < f; u++) k += land[(j * f + v) * n + i * f + u]; wet[j * m + i] = k * 2 <= f * f ? 1 : 0; }
  yield; const run = new Float32Array(m * m), all = fan.reduce((s, a) => s + Math.cos(a) ** 2, 0);
  for (const turn of fan) {
    const a = Math.atan2(WIND[1], WIND[0]) + turn, dx = Math.cos(a), dz = Math.sin(a), l = Math.max(Math.abs(dx), Math.abs(dz)), ux = dx / l, uz = dz / l, by = Math.abs(ux) > 0.999 ? 0 : 1, w = Math.cos(turn) ** 2 / all;
    // One row (or column) after another, each from the one upwind of it.
    for (let q = 0; q < m; q++) for (let r = 0; r < m; r++) {
      const i = by ? r : ux > 0 ? q : m - 1 - q, j = by ? (uz > 0 ? q : m - 1 - q) : r, k = j * m + i; if (!wet[k]) { run[k] = 0; continue; }
      const x = i - ux, z = j - uz, s = by ? x : z, s0 = Math.floor(s), t = s - s0, at = (e: number) => { const p = by ? e : Math.round(x), o = by ? Math.round(z) : e; return p < 0 || o < 0 || p >= m || o >= m ? OPEN : run[o * m + p]; };
      run[k] = Math.min(OPEN, at(s0) * (1 - t) + at(s0 + 1) * t + c / l);
    }
    for (let k = 0; k < far.length; k++) far[k] += run[k] * w;
  }
  const soft = (v: Float32Array, n: number) => { const o = v.slice(); for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; o[k] = (v[k] * 4 + (v[k - 1] + v[k + 1] + v[k - n] + v[k + n]) * 2 + v[k - n - 1] + v[k - n + 1] + v[k + n - 1] + v[k + n + 1]) / 16; } return o; };
  yield; const once = soft(out, n); yield; const d = soft(once, n), e = soft(soft(far, m), m); yield;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = Math.max(0, Math.min(m - 1.001, (i + 0.5) / f - 0.5)), v = Math.max(0, Math.min(m - 1.001, (j + 0.5) / f - 0.5)), p = Math.floor(u), q = Math.floor(v), s = u - p, t = v - q, k = q * m + p, o = (j * n + i) * 2;
    data[o] = Math.max(-100, Math.min(400, d[j * n + i])); data[o + 1] = (e[k] * (1 - s) + e[k + 1] * s) * (1 - t) + (e[k + m] * (1 - s) + e[k + m + 1] * s) * t;
  }
  return { data, n, step, half };
}

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Share of their full height that the long waves have; the same as in the shader. */
const swell = (land: number, open: number) => smooth(1, 40, land) * (0.10 + 0.90 * smooth(150, 4500, open));
export const SWELL = 'float swell(float land, float open) { return smoothstep(1.0, 40.0, land) * (0.10 + 0.90 * smoothstep(150.0, 4500.0, open)); }';

/** How many areas next door the sea knows of: all that `nextDoor.ts` keeps. */
export const BESIDE = 2;
type Shore = [land: number, open: number, inside: number];
/** What one map says of a place: metres to land and of open water, and how far it may be believed (1 from 100 m inside its edge, 0 outside). The same as in the shader. */
export function shoreIn({ data, n, step, half }: Shelter, x: number, z: number): Shore {
  const i = Math.floor((x + half) / step), j = Math.floor((z + half) / step), k = (Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))) * 2, out = Math.max(Math.abs(x), Math.abs(z)) - half, o = Math.max(0, out), t = smooth(0, 900, o);
  return [data[k] + o, data[k + 1] * (1 - t) + 7000 * t, smooth(0, 100, -out)];
}
/** Two maps together. Each knows only its own shores, so the nearer one counts; the order does not matter, so nothing changes when the player goes over. */
export function nearer(a: Shore, b: Shore, on = 1): Shore {
  const w = Math.max(a[2], b[2]), one = (i: 0 | 1) => { const top = Math.max(a[i], b[i]), m = Math.min(top + (a[i] - top) * a[2], top + (b[i] - top) * b[2]), low = Math.min(a[i], b[i]); return a[i] + (low + (m - low) * w - a[i]) * on; };
  return [one(0), one(1), a[2] + (w - a[2]) * on];
}
export const SHORES = `
  uniform sampler2D uShore, uShoreA, uShoreB; uniform vec4 uBeside[${BESIDE}];
  vec3 shoreIn(sampler2D map, vec2 p, float wide) {
    float edge = max(abs(p.x), abs(p.y)) - wide, o = max(edge, 0.0); vec2 s = textureLod(map, clamp(p / (2.0 * wide) + 0.5, 0.001, 0.999), 0.0).rg;
    return vec3(s.x + o, mix(s.y, 7000.0, smoothstep(0.0, 900.0, o)), smoothstep(0.0, 100.0, -edge));
  }
  vec3 nearer(vec3 a, vec3 b, float on) {
    vec2 top = max(a.xy, b.xy), low = min(a.xy, b.xy); float w = max(a.z, b.z); return mix(a, vec3(mix(low, min(mix(top, a.xy, a.z), mix(top, b.xy, b.z)), w), w), on);
  }
  /** Metres to land, below zero on it, and metres of open water upwind. */
  vec2 shoreAt(vec2 p) {
    vec3 s = shoreIn(uShore, p, uHalf);
    if (uBeside[0].w > 0.0) s = nearer(s, shoreIn(uShoreA, p + uBeside[0].xy, uBeside[0].z), uBeside[0].w);
    if (uBeside[1].w > 0.0) s = nearer(s, shoreIn(uShoreB, p + uBeside[1].xy, uBeside[1].z), uBeside[1].w);
    return s.xy;
  }`;

/** Height of the sea at a place, for things that only want to float: flat until the waves are there. */
export const sea: { lift: (x: number, z: number) => number } = { lift: () => 0 };

export class Waves {
  map!: THREE.DataTexture;
  readonly squares: THREE.WebGLRenderTarget[];
  readonly sides = SQUARES.map((s) => s.side);
  private quad: FullScreenQuad; private u: Record<string, THREE.IUniform>; private time = 0;

  /** The areas next door: their shores, what to add to a place here to find it there, and how far they count already. */
  beside: { around: Shelter; map: THREE.DataTexture; dx: number; dz: number; on: number }[] = [];
  /** Whoever asks for `lift` lives in an area whose metres are this far from those of the player's area. */
  from: readonly [number, number] = [0, 0];
  private around!: Shelter; private origin: readonly [number, number] = [0, 0]; private maps = new WeakMap<Shelter, THREE.DataTexture>();

  constructor() {
    sea.lift = (x, z) => this.lift(x, z);
    this.squares = SQUARES.map(() => new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 }));
    this.u = { uTrain: { value: Array.from({ length: TRAINS }, () => new THREE.Vector4()) }, uSide: { value: 1 } };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: DRAW, uniforms: this.u, depthTest: false, depthWrite: false, toneMapped: false }));
  }

  /** Go by the shores of another area. `origin` is where it lies in the world: the waves run on through all areas as one sea. */
  enter(around: Shelter, origin: readonly [number, number] = [0, 0], others: { around: Shelter; at: readonly [number, number] }[] = []) {
    // What was there before keeps its strength, the area just left included; a new neighbour's shores come in slowly.
    const old = new Map(this.beside.map((b) => [b.around, b.on])); if (this.around) old.set(this.around, 1);
    this.beside = others.slice(0, BESIDE).map((o) => ({ around: o.around, map: this.mapOf(o.around), dx: origin[0] - o.at[0], dz: origin[1] - o.at[1], on: old.get(o.around) ?? 0 }));
    this.around = around; this.origin = origin; this.map = this.mapOf(around);
  }
  private mapOf(around: Shelter) {
    let map = this.maps.get(around); if (!map) {
      const half = new Uint16Array(around.data.length); for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(around.data[i]);
      map = new THREE.DataTexture(half, around.n, around.n, THREE.RGFormat, THREE.HalfFloatType); map.minFilter = map.magFilter = THREE.LinearFilter; map.needsUpdate = true; this.maps.set(around, map);
    }
    return map;
  }
  /** An area is gone for good. */
  forget(around: Shelter) { this.maps.get(around)?.dispose(); this.maps.delete(around); }

  /** Draw the squares as they are now. */
  update(renderer: THREE.WebGLRenderer, time: number) {
    const dt = Math.max(0, Math.min(0.1, time - this.time)); for (const b of this.beside) b.on = Math.min(1, b.on + dt / 4);
    this.time = time;
    ALL.forEach((list, i) => {
      list.forEach((t, k) => (this.u.uTrain.value as THREE.Vector4[])[k].set(t.nx, t.nz, t.high, (t.phase - t.speed * time) % (2 * Math.PI))); this.u.uSide.value = SQUARES[i].side;
      renderer.setRenderTarget(this.squares[i]); this.quad.render(renderer);
    });
  }

  /** Metres to land and of open water upwind. */
  at(x: number, z: number): [number, number] {
    let a = shoreIn(this.around, x, z); for (const b of this.beside) if (b.on > 0) a = nearer(a, shoreIn(b.around, x + b.dx, z + b.dz), b.on); return [a[0], a[1]];
  }

  /** Height of the long waves at a place, for what floats on them. */
  lift(x: number, z: number, time = this.time): number {
    x += this.from[0]; z += this.from[1];
    let y = 0; for (const [turn, side] of LAID) { const c = Math.cos(turn), s = Math.sin(turn), p = x + this.origin[0], q = z + this.origin[1], u = (c * p + s * q) / side, v = (-s * p + c * q) / side; for (const t of ALL[0]) { const a = 2 * Math.PI * (t.nx * u + t.nz * v) + t.phase - t.speed * time, o = Math.cos(a); y += t.high * (o + 0.2 * (2 * o * o - 1)); } }
    return y * swell(...this.at(x, z));
  }

  dispose() { this.squares.forEach((t) => t.dispose()); this.map?.dispose(); }
}
