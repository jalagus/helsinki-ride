// The sea's waves. Three small squares of water, each with its own range of wavelengths, are drawn anew every frame from
// trains of waves that all run at their true speed; the sea in `post.ts` lays them over the water. How high they stand
// follows from how far the wind has blown over open water, which is worked out once for the whole map.
import { finish, type Parts } from './parts';
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Where the wind blows to, x and z: from the south-west, as it mostly does in Helsinki. Boats, gusts and waves all go by it. */
export const WIND: readonly [number, number] = [0.62, -0.7846];
/** Waves in each square, and points along its side. */
export const TRAINS = 26, SIZE = 256;
/** Side of each square in metres, shortest and longest wave in it, how far trains stray from the wind (radians), and the mean square of the slopes. */
export const SQUARES = [
  { side: 83, from: 3.6, to: 23, spread: 0.48, steep: 0.0042 },
  { side: 21, from: 0.95, to: 4.4, spread: 0.55, steep: 0.0105 },
  { side: 5.3, from: 0.24, to: 1.2, spread: 0.8, steep: 0.017 },
];
/** The widest square is laid out twice, turned and stretched, so that no pattern comes back: turn, metres. */
export const LAID = [[-0.17, 83], [0.23, 121]] as const;

export interface Train { nx: number; nz: number; k: number; high: number; speed: number; phase: number }
/** Whole numbers of waves across the square, so that its sides meet. */
export function trains({ side, from, to, spread, steep }: (typeof SQUARES)[number], seed: number): Train[] {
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
export const ALL: readonly (readonly Train[])[] = SQUARES.map((s, i) => trains(s, 11 + i * 71));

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
export interface Shelter { data: Float32Array; n: number; step: number; half: number; /** The same as numbers of 16 bits, as the graphics card wants them, if they are made already. */ texels?: Uint16Array; /** Where its middle lies, if not at 0, 0. */ mid?: readonly [number, number] }

/** Work out `Shelter` for the whole map. */
export const shelter = (...all: Parameters<typeof shelterParts>) => finish(shelterParts(...all));
export function* shelterParts(surface: Uint8Array, half: number, water: number): Parts<Shelter> {
  const step = 2, n = (2 * half) / step, wide = 2 * half, land = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = (j * wide + i) * step; land[j * n + i] = surface[q] !== water || surface[q + wide + 1] !== water ? 1 : 0; }
  return yield* sheltered(land, n, step);
}
/** The same from squares of `step` metres that are land (1) or sea. */
export function* sheltered(land: Uint8Array, n: number, step: number): Parts<Shelter> {
  const wide = n * step, half = wide / 2, data = new Float32Array(n * n * 2);
  yield; const spread = function* (from: number): Parts<Float32Array> {
    const d = new Float32Array(n * n); for (let k = 0; k < d.length; k++) { if (!(k & 0x3ffff)) yield; d[k] = land[k] === from ? 0 : 400; } yield;
    const near = (k: number, o: number, c: number) => { if (d[o] + c < d[k]) d[k] = d[o] + c; }, a = 0.96 * step, b = 1.36 * step;
    for (let j = 1; j < n; j++) { if (!(j & 15)) yield; for (let i = 1; i < n - 1; i++) { const k = j * n + i; near(k, k - 1, a); near(k, k - n, a); near(k, k - n - 1, b); near(k, k - n + 1, b); } }
    yield; for (let j = n - 2; j >= 0; j--) { if (!(j & 15)) yield; for (let i = n - 2; i > 0; i--) { const k = j * n + i; near(k, k + 1, a); near(k, k + n, a); near(k, k + n + 1, b); near(k, k + n - 1, b); } }
    return d;
  };
  const out = yield* spread(1); yield; const in_ = yield* spread(0); yield; for (let k = 0; k < out.length; k++) { if (!(k & 0x3ffff)) yield; out[k] = land[k] ? 0.5 * step - in_[k] : out[k] - 0.5 * step; }
  // Open water upwind, looked for in a fan of directions on a coarser grid; the sea goes on outside the map.
  const c = 8, m = wide / c, f = c / step, wet = new Uint8Array(m * m), far = new Float32Array(m * m), fan = [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75], OPEN = 7000;
  for (let j = 0; j < m; j++) { if (!(j & 15)) yield; for (let i = 0; i < m; i++) { let k = 0; for (let v = 0; v < f; v++) for (let u = 0; u < f; u++) k += land[(j * f + v) * n + i * f + u]; wet[j * m + i] = k * 2 <= f * f ? 1 : 0; } }
  yield; const run = new Float32Array(m * m), all = fan.reduce((s, a) => s + Math.cos(a) ** 2, 0);
  for (const turn of fan) {
    yield;
    const a = Math.atan2(WIND[1], WIND[0]) + turn, dx = Math.cos(a), dz = Math.sin(a), l = Math.max(Math.abs(dx), Math.abs(dz)), ux = dx / l, uz = dz / l, by = Math.abs(ux) > 0.999 ? 0 : 1, w = Math.cos(turn) ** 2 / all;
    // One row (or column) after another, each from the one upwind of it.
    for (let q = 0; q < m; q++) { if (!(q & 63)) yield; for (let r = 0; r < m; r++) {
      const i = by ? r : ux > 0 ? q : m - 1 - q, j = by ? (uz > 0 ? q : m - 1 - q) : r, k = j * m + i; if (!wet[k]) { run[k] = 0; continue; }
      const x = i - ux, z = j - uz, s = by ? x : z, s0 = Math.floor(s), t = s - s0, at = (e: number) => { const p = by ? e : Math.round(x), o = by ? Math.round(z) : e; return p < 0 || o < 0 || p >= m || o >= m ? OPEN : run[o * m + p]; };
      run[k] = Math.min(OPEN, at(s0) * (1 - t) + at(s0 + 1) * t + c / l);
    } }
    yield; for (let k = 0; k < far.length; k++) far[k] += run[k] * w;
  }
  const soft = function* (v: Float32Array, n: number): Parts<Float32Array> { const o = v.slice(); for (let j = 1; j < n - 1; j++) { if (!(j & 15)) yield; for (let i = 1; i < n - 1; i++) { const k = j * n + i; o[k] = (v[k] * 4 + (v[k - 1] + v[k + 1] + v[k - n] + v[k + n]) * 2 + v[k - n - 1] + v[k - n + 1] + v[k + n - 1] + v[k + n + 1]) / 16; } } return o; };
  yield; const d = yield* soft(yield* soft(out, n), n), e = yield* soft(yield* soft(far, m), m); yield;
  for (let j = 0; j < n; j++) { if (!(j & 15)) yield; for (let i = 0; i < n; i++) {
    const u = Math.max(0, Math.min(m - 1.001, (i + 0.5) / f - 0.5)), v = Math.max(0, Math.min(m - 1.001, (j + 0.5) / f - 0.5)), p = Math.floor(u), q = Math.floor(v), s = u - p, t = v - q, k = q * m + p, o = (j * n + i) * 2;
    data[o] = Math.max(-100, Math.min(400, d[j * n + i])); data[o + 1] = (e[k] * (1 - s) + e[k + 1] * s) * (1 - t) + (e[k + m] * (1 - s) + e[k + m + 1] * s) * t;
  } }
  return { data, n, step, half };
}

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Share of their full height that the long waves have; the same as in the shaders. */
export const swell = (land: number, open: number) => smooth(1, 40, land) * (0.10 + 0.90 * smooth(150, 4500, open));
export const SWELL = 'float swell(float land, float open) { return smoothstep(1.0, 40.0, land) * (0.10 + 0.90 * smoothstep(150.0, 4500.0, open)); }';

export const SHORES = `
  uniform highp vec2 uShoreMid; uniform sampler2D uShore;
  /** Metres to land, below zero on it, and metres of open water upwind. Beyond the map there is open sea. */
  vec2 shoreAt(vec2 p) {
    p -= uShoreMid; float o = max(max(abs(p.x), abs(p.y)) - uHalf, 0.0); vec2 s = textureLod(uShore, clamp(p / (2.0 * uHalf) + 0.5, 0.001, 0.999), 0.0).rg;
    return vec2(s.x + o, mix(s.y, 7000.0, smoothstep(0.0, 900.0, o)));
  }`;

/** Height of the sea at a place, for things that only want to float: flat until the waves are there. */
export const sea: { lift: (x: number, z: number) => number } = { lift: () => 0 };

export class Waves {
  map!: THREE.DataTexture;
  readonly squares: THREE.WebGLRenderTarget[];
  readonly sides = SQUARES.map((s) => s.side);
  private quad: FullScreenQuad; private u: Record<string, THREE.IUniform>; /** The moment that whatever floats goes by. */ time = 0;

  /** As numbers of 16 bits only: over the whole sea round the player the others are 32 MB. */ private around!: Omit<Shelter, 'data' | 'texels'> & { texels: Uint16Array };

  constructor() {
    sea.lift = (x, z) => this.lift(x, z);
    this.squares = SQUARES.map(() => new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 }));
    this.u = { uTrain: { value: Array.from({ length: TRAINS }, () => new THREE.Vector4()) }, uSide: { value: 1 } };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: DRAW, uniforms: this.u, depthTest: false, depthWrite: false, toneMapped: false }));
  }

  /** Go by these shores. */
  enter(around: Shelter) {
    const half = around.texels ?? Uint16Array.from(around.data, (v) => THREE.DataUtils.toHalfFloat(v));
    this.map?.dispose(); this.around = { n: around.n, step: around.step, half: around.half, mid: around.mid, texels: half }; this.map = new THREE.DataTexture(half, around.n, around.n, THREE.RGFormat, THREE.HalfFloatType); this.map.minFilter = this.map.magFilter = THREE.LinearFilter; this.map.needsUpdate = true;
  }
  get middle(): readonly [number, number] { return this.around.mid ?? [0, 0]; }

  /** Draw the squares as they are now. */
  update(renderer: THREE.WebGLRenderer, time: number) {
    this.time = time;
    ALL.forEach((list, i) => {
      list.forEach((t, k) => (this.u.uTrain.value as THREE.Vector4[])[k].set(t.nx, t.nz, t.high, (t.phase - t.speed * time) % (2 * Math.PI))); this.u.uSide.value = SQUARES[i].side;
      renderer.setRenderTarget(this.squares[i]); this.quad.render(renderer);
    });
  }

  /** Metres to land and of open water upwind. */
  at(x: number, z: number): [number, number] {
    const { texels, n, step, half } = this.around, [mx, mz] = this.middle, u = x - mx, v = z - mz, at = (p: number) => Math.max(0, Math.min(n - 1, Math.floor((p + half) / step))), k = (at(v) * n + at(u)) * 2, o = Math.max(0, Math.max(Math.abs(u), Math.abs(v)) - half), t = smooth(0, 900, o);
    return [THREE.DataUtils.fromHalfFloat(texels[k]) + o, THREE.DataUtils.fromHalfFloat(texels[k + 1]) * (1 - t) + 7000 * t];
  }

  /** Height of the long waves at a place, for what floats on them. */
  lift(x: number, z: number, time = this.time): number {
    let y = 0; for (const [turn, side] of LAID) { const c = Math.cos(turn), s = Math.sin(turn), u = (c * x + s * z) / side, v = (-s * x + c * z) / side; for (const t of ALL[0]) { const a = 2 * Math.PI * (t.nx * u + t.nz * v) + t.phase - t.speed * time, o = Math.cos(a); y += t.high * (o + 0.2 * (2 * o * o - 1)); } }
    return y * swell(...this.at(x, z));
  }

  dispose() { this.squares.forEach((t) => t.dispose()); this.map?.dispose(); }
}
