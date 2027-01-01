// The planting of the rock garden at Villa Bjerges, and the stones laid there by hand.
// Every flower is built leaf by leaf from what grows in the real garden, as it looks in early June.
import { named } from '../draw/kinds';
import * as THREE from 'three';
import { onPatio, onTerrace, PATHS, POND, POTS, shoreOf, stonework, waterLevel } from './bjerges';
import { stone } from './boulders';
import { THROUGH } from './plants';
import { SURFACES } from './surfaces';
import type { Terrain } from './terrain';

type V = THREE.Vector3;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
const rng = (seed: number) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

/** Collects leaves and petals as triangles. */
class Bloom {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private c = new THREE.Color();
  readonly r;
  constructor(seed: number) { this.r = rng(seed * 7919 + 13); }
  /** Seen from where it looks: Three turns the light round on a face whose corners go the other way, and petals were lit from below. */
  tri(a: V, b: V, c: V, n: V, colour: string, shade = 1, tip = shade) {
    if (b.clone().sub(a).cross(c.clone().sub(a)).dot(n) < 0) [b, c] = [c, b];
    for (const [p, s] of [[a, shade], [b, tip], [c, tip]] as const) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.c.set(colour).multiplyScalar(s); this.col.push(this.c.r, this.c.g, this.c.b); }
  }
  /** A leaf or petal from `at` along `dir`, bending down by `droop`, widest at `belly`. */
  leaf(at: V, dir: V, len: number, wide: number, colour: string, { droop = 0.3, belly = 0.45, parts = 3, shade = 0.62, tip = 1, up = 0.5, roll = 0 } = {}) {
    const d = dir.clone().normalize(), side = v(-d.z, 0, d.x); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize().applyAxisAngle(d, roll);
    const mid = (t: number) => at.clone().addScaledVector(d, len * t).add(v(0, -droop * len * t * t, 0)), w = (t: number) => wide * 0.5 * (t < belly ? Math.sin(((t / belly) * Math.PI) / 2) * 0.9 + 0.1 : Math.cos((((t - belly) / (1 - belly)) * Math.PI) / 2));
    for (let i = 0; i < parts; i++) {
      const a = i / parts, b = (i + 1) / parts, p = mid(a), q = mid(b), n = side.clone().cross(q.clone().sub(p)).normalize(); if (n.y < 0) n.negate(); n.lerp(v(0, 1, 0), up * 0.6).normalize();
      const s0 = shade + (tip - shade) * a, s1 = shade + (tip - shade) * b, [a0, a1, b0, b1] = [p.clone().addScaledVector(side, -w(a)), p.clone().addScaledVector(side, w(a)), q.clone().addScaledVector(side, -w(b)), q.clone().addScaledVector(side, w(b))];
      this.tri(a0, b0, b1, n, colour, s0, s1); if (a > 0 || w(0) > 0.001) this.tri(a0, b1, a1, n, colour, s0, s1);
    }
  }
  stem(a: V, b: V, r: number, colour: string, shade = 0.8) {
    const d = b.clone().sub(a).normalize(), x = d.clone().cross(Math.abs(d.y) > 0.9 ? v(1, 0, 0) : v(0, 1, 0)).normalize(), y = d.clone().cross(x);
    const p = (k: number, at: V) => at.clone().addScaledVector(x, Math.cos((k * TAU) / 3) * r).addScaledVector(y, Math.sin((k * TAU) / 3) * r);
    for (let k = 0; k < 3; k++) { const n = p(k + 0.5, a).sub(a).normalize(); this.tri(p(k, a), p(k, b), p(k + 1, b), n, colour, shade); this.tri(p(k, a), p(k + 1, b), p(k + 1, a), n, colour, shade); }
  }
  /** Petals round an eye, facing `out`. */
  flower(at: V, out: V, size: number, petals: number, colour: string, eye: string | null, { cup = 0.25, wide = 0.75, eyeSize = 0.28 } = {}) {
    const n = out.clone().normalize(), x = n.clone().cross(Math.abs(n.y) > 0.9 ? v(1, 0, 0) : v(0, 1, 0)).normalize(), y = n.clone().cross(x), turn = this.r() * TAU;
    const ray = (a: number) => x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a));
    for (let k = 0; k < petals; k++) {
      const a = turn + (k * TAU) / petals, half = (Math.PI / petals) * wide, s = 0.86 + 0.22 * this.r(), far = (q: number, l: number) => at.clone().addScaledVector(ray(q), size * l).addScaledVector(n, size * cup * l * l), tip = far(a, 1);
      const [l, r] = [far(a - half, 0.72), far(a + half, 0.72)], nn = n.clone().addScaledVector(ray(a), -cup * 0.6).normalize();
      this.tri(at, l, tip, nn, colour, s * 0.72, s); this.tri(at, tip, r, nn, colour, s * 0.72, s);
    }
    if (eye) { const e = at.clone().addScaledVector(n, size * 0.10); for (let k = 0; k < 5; k++) this.tri(e.clone().addScaledVector(n, size * 0.06), e.clone().addScaledVector(ray((k * TAU) / 5), size * eyeSize), e.clone().addScaledVector(ray(((k + 1) * TAU) / 5), size * eyeSize), n, eye, 1, 0.8); }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}
const ring = (b: Bloom, n: number, each: (a: number, k: number) => void) => { for (let k = 0; k < n; k++) each((k / n) * TAU + (b.r() - 0.5) * (TAU / n) * 0.9, k); };
const ray = (a: number, up: number) => v(Math.cos(a), up, Math.sin(a));

const spire = (petal: string, tip: string) => (b: Bloom) => {
  ring(b, 13, (a, k) => { const h = 0.18 + 0.32 * b.r(), at = ray(a, 0).multiplyScalar(0.12 + 0.2 * b.r()).setY(h); b.stem(v(0, 0, 0), at, 0.004, '#4f7a37'); for (let q = 0; q < 8; q++) b.leaf(at, ray((q / 8) * TAU + k, 0.35), 0.10 + 0.03 * b.r(), 0.026, '#4f8a3c', { parts: 2, droop: 0.25 }); });
  for (let s = 0; s < 4; s++) { const a = s * 1.9 + b.r(), foot = ray(a, 0).multiplyScalar(0.10), tall = 0.72 + 0.28 * b.r(), top = foot.clone().multiplyScalar(1.5).setY(tall); b.stem(foot, top, 0.006, '#5b7d45');
    for (let k = 0; k < 64; k++) { const t = k / 64, at = foot.clone().lerp(top, 0.46 + 0.54 * t), q = k * 2.4, w = 0.036 * (1 - t * 0.75); b.leaf(at, ray(q, 0.55), w * 1.25, w * 0.9, t > 0.72 ? tip : petal, { parts: 1, belly: 0.6, droop: -0.2, shade: 0.75, up: 0 }); } }
};
const climber = (flower: (b: Bloom, at: V, out: V) => void, blooms: number, leaf = '#4c8438', leafSize = 0.085) => (b: Bloom) => {
  for (let k = 0; k < 85; k++) { const x = (b.r() + b.r() - 1) * 0.62, y = b.r() * 1.0 - 0.05, z = 0.03 + 0.13 * b.r(), out = v((b.r() - 0.5) * 1.6, -0.15 - 0.5 * b.r(), 0.7); b.leaf(v(x, y, z), out, leafSize * (0.7 + 0.6 * b.r()), leafSize * 0.85, leaf, { parts: 2, shade: 0.45 + z * 2.5, tip: 0.7 + z * 2.2, up: 0.1, droop: 0.2 }); }
  for (let k = 0; k < 5; k++) { const x = (b.r() - 0.5) * 0.8; b.stem(v(x, -0.1, 0.02), v(x + (b.r() - 0.5) * 0.4, 0.95, 0.04), 0.006, '#5d4a37'); }
  for (let k = 0; k < blooms; k++) flower(b, v((b.r() + b.r() - 1) * 0.55, b.r() * 0.95, 0.15 + 0.05 * b.r()), v((b.r() - 0.5) * 0.9, 0.25 * b.r(), 1));
};

/** One plant or clump of each kind, in metres, standing on y = 0. Climbers cover a square metre of wall and face +z. */
const KINDS = {
  // Ukkolaukka: great violet globes over strap leaves.
  allium: (b: Bloom) => {
    ring(b, 9, (a) => b.leaf(v(0, 0.01, 0), ray(a, 0.9), 0.42 + 0.12 * b.r(), 0.055, '#5d8f4a', { droop: 0.85, parts: 4, belly: 0.3 }));
    for (let s = 0; s < 3; s++) { const foot = ray(s * 2.1, 0).multiplyScalar(0.07), top = foot.clone().multiplyScalar(1.8 + b.r()).setY(0.82 + 0.34 * b.r()), r = 0.058 + 0.018 * b.r(); b.stem(foot, top, 0.006, '#6d9455');
      for (let k = 0; k < 150; k++) { const y = 1 - (2 * (k + 0.5)) / 150, q = k * 2.39996, d = v(Math.cos(q) * Math.sqrt(1 - y * y), y, Math.sin(q) * Math.sqrt(1 - y * y)); b.flower(top.clone().addScaledVector(d, r * (0.86 + 0.18 * b.r())), d, 0.0155, 3, k % 3 ? '#6a35a8' : '#8450c0', null, { wide: 0.7, cup: 0.1 }); } }
  },
  lupinBlue: spire('#4a3fae', '#7d73d2'), lupinPink: spire('#c4487f', '#e59abb'), lupinWhite: spire('#e9dfc6', '#efeedd'),
  iris: (b: Bloom) => {
    for (let k = 0; k < 20; k++) { const a = b.r() * TAU; b.leaf(ray(a, 0).multiplyScalar(0.10 * b.r()), ray(a, 3 + 2.5 * b.r()), 0.5 + 0.28 * b.r(), 0.026, '#5a8d4b', { parts: 4, belly: 0.25, droop: 0.12, up: 0.2, roll: b.r() }); }
    for (let s = 0; s < 4; s++) { const top = ray(s * 1.7, 0).multiplyScalar(0.13).setY(0.62 + 0.18 * b.r()); b.stem(v(0, 0, 0), top, 0.005, '#6a9153'); for (let k = 0; k < 3; k++) { const a = (k * TAU) / 3 + s; b.leaf(top, ray(a, 0.35), 0.075, 0.042, '#4b3aa6', { droop: 0.9, parts: 3, belly: 0.65, shade: 1.5, tip: 0.95, up: 0.2 }); b.leaf(top, ray(a + 1.05, 2.4), 0.062, 0.026, '#6a58c4', { droop: 0, parts: 2, belly: 0.6, shade: 0.9, up: 0 }); } }
  },
  marigold: (b: Bloom) => {
    for (let k = 0; k < 26; k++) { const a = b.r() * TAU, d = 0.04 + 0.2 * b.r(), at = ray(a, 0).multiplyScalar(d).setY(0.09 + 0.12 * b.r()); b.flower(at, v((b.r() - 0.5) * 0.8, 1, (b.r() - 0.5) * 0.8), 0.05 + 0.02 * b.r(), 7, '#3f7f2f', null, { wide: 1.02, cup: 0.18 }); }
    for (let k = 0; k < 15; k++) { const at = ray(b.r() * TAU, 0).multiplyScalar(0.22 * b.r()).setY(0.24 + 0.06 * b.r()); b.stem(v(at.x * 0.4, 0, at.z * 0.4), at, 0.003, '#5a8b3f'); b.flower(at, v((b.r() - 0.5) * 0.7, 1, (b.r() - 0.5) * 0.7), 0.025, 5, '#f5bf12', '#e0a000', { wide: 0.98, cup: 0.35 }); }
  },
  peony: (b: Bloom) => {
    for (let k = 0; k < 26; k++) { const a = b.r() * TAU, h = 0.22 + 0.34 * b.r(), at = ray(a, 0).multiplyScalar(0.08 + 0.24 * b.r()).setY(h); b.stem(v(at.x * 0.2, 0, at.z * 0.2), at, 0.005, '#6b6b3a'); for (let q = 0; q < 5; q++) b.leaf(at, ray(a + (q - 2) * 0.62, 0.3), 0.13 + 0.03 * b.r(), 0.045, '#3c7034', { parts: 2, droop: 0.35 }); }
    for (let k = 0; k < 6; k++) { const at = ray(k * 1.1, 0).multiplyScalar(0.1 + 0.2 * b.r()).setY(0.58 + 0.12 * b.r()), c = k % 3 ? '#e79ab8' : '#f0cfd8'; b.stem(v(at.x * 0.4, 0.2, at.z * 0.4), at, 0.005, '#6d8a4a'); for (const [s, cup, n] of [[0.075, 0.2, 7], [0.062, 0.65, 7], [0.045, 1.2, 6], [0.028, 1.9, 5]]) b.flower(at, ray(k, 2.2), s, n, c, null, { cup, wide: 1.1 }); }
  },
  daisy: (b: Bloom) => {
    for (let k = 0; k < 34; k++) b.leaf(ray(b.r() * TAU, 0).multiplyScalar(0.10 * b.r()), ray(b.r() * TAU, 0.8 * b.r() + 0.2), 0.12 + 0.08 * b.r(), 0.022, '#47803a', { droop: 0.4, parts: 2 });
    for (let k = 0; k < 15; k++) { const at = ray(b.r() * TAU, 0).multiplyScalar(0.2 * b.r()).setY(0.36 + 0.24 * b.r()); b.stem(v(at.x * 0.4, 0, at.z * 0.4), at, 0.003, '#5d8a48'); b.flower(at, v((b.r() - 0.5) * 0.9, 1, (b.r() - 0.5) * 0.9 + 0.3), 0.036, 13, '#f1f0ea', '#e8b21c', { wide: 0.82, cup: 0.05, eyeSize: 0.34 }); }
  },
  bellflower: (b: Bloom) => {
    for (let k = 0; k < 30; k++) { const a = b.r() * TAU; b.leaf(v(0, 0.02, 0), ray(a, 0.6 + 1.2 * b.r()), 0.2 + 0.14 * b.r(), 0.032, '#4a8440', { droop: 0.5, parts: 3 }); }
    for (let s = 0; s < 7; s++) { const a = s * 0.95, top = ray(a, 0).multiplyScalar(0.14).setY(0.6 + 0.22 * b.r()), foot = ray(a, 0).multiplyScalar(0.04); b.stem(foot, top, 0.004, '#5d8a48'); for (let k = 0; k < 11; k++) { const at = foot.clone().lerp(top, 0.55 + 0.45 * (k / 11)); b.flower(at.addScaledVector(ray(k * 2.4, 0.2), 0.022), ray(k * 2.4, 0.35), 0.022, 5, k % 4 ? '#5a6fd0' : '#8593e2', null, { cup: 0.9, wide: 0.95 }); } }
  },
  columbine: (b: Bloom) => {
    for (let k = 0; k < 20; k++) { const at = ray(b.r() * TAU, 0).multiplyScalar(0.06 + 0.16 * b.r()).setY(0.12 + 0.18 * b.r()); b.stem(v(0, 0, 0), at, 0.003, '#597f48'); for (let q = 0; q < 3; q++) b.flower(at.clone().add(ray(q * 2.1, 0.2).multiplyScalar(0.03)), v(0.2, 1, 0.1), 0.032, 3, '#5c8f63', null, { wide: 1.2, cup: 0.1 }); }
    for (let k = 0; k < 9; k++) { const at = ray(k * 0.7, 0).multiplyScalar(0.10 + 0.12 * b.r()).setY(0.5 + 0.22 * b.r()); b.stem(v(at.x * 0.3, 0, at.z * 0.3), at, 0.003, '#6b7f52'); const c = k % 3 ? '#54378f' : '#c98aa8', d = ray(k, -0.9); b.flower(at, d, 0.03, 5, c, null, { cup: 0.35, wide: 0.8 }); b.flower(at.clone().addScaledVector(d.normalize(), 0.008), d, 0.017, 5, '#ece6ee', '#e3c64c', { cup: 0.9, wide: 1 }); }
  },
  lily: (b: Bloom) => {
    for (let k = 0; k < 14; k++) { const at = v((b.r() - 0.5) * 0.42, 0, (b.r() - 0.5) * 0.42), a = b.r() * TAU; for (const d of [0, 2.6]) b.leaf(at, ray(a + d, 2.2), 0.17 + 0.05 * b.r(), 0.065, '#4b8f3d', { droop: 0.3, parts: 3, belly: 0.5, up: 0.3 }); if (k % 2) { const top = at.clone().add(ray(a + 1.2, 0).multiplyScalar(0.06)).setY(0.17); b.stem(at, top, 0.002, '#7aa35d'); for (let q = 0; q < 6; q++) b.flower(at.clone().lerp(top, 0.5 + q * 0.1).add(ray(a + 1.2, 0).multiplyScalar(0.012)), v(0, -1, 0.1), 0.008, 5, '#f4f4ee', null, { cup: 1.4, wide: 1.1 }); } }
  },
  violet: (b: Bloom) => {
    for (let k = 0; k < 40; k++) { const at = v((b.r() - 0.5) * 0.4, 0.03 + 0.06 * b.r(), (b.r() - 0.5) * 0.4); b.flower(at, v((b.r() - 0.5) * 0.9, 1, (b.r() - 0.5) * 0.9), 0.032, 5, '#386f2f', null, { wide: 1.08, cup: 0.12 }); }
    for (let k = 0; k < 16; k++) b.flower(v((b.r() - 0.5) * 0.36, 0.11 + 0.02 * b.r(), (b.r() - 0.5) * 0.36), ray(b.r() * TAU, 0.5), 0.013, 5, '#4a2c8a', '#e8d9a0', { wide: 0.9 });
  },
  stonecrop: (b: Bloom) => {
    for (let k = 0; k < 105; k++) { const d = 0.33 * Math.sqrt(b.r()), at = ray(b.r() * TAU, 0).multiplyScalar(d).setY(0.045 * (1 - d * 2) + 0.012); b.flower(at, v((b.r() - 0.5) * 0.6, 1, (b.r() - 0.5) * 0.6), 0.024, 6, k % 4 ? '#6f9a4a' : '#a0884c', null, { cup: 0.55, wide: 0.75 }); if (k % 3 === 0) b.flower(at.clone().setY(at.y + 0.03), v(0, 1, 0), 0.013, 5, '#eccb2e', null, { wide: 0.6 }); }
  },
  fern: (b: Bloom) => {
    ring(b, 11, (a) => { const len = 0.5 + 0.2 * b.r(), d = ray(a, 1.0).normalize(), at = (t: number) => d.clone().multiplyScalar(len * t).add(v(0, -0.55 * len * t * t, 0)); for (let k = 2; k < 17; k++) { const t = k / 17, w = 0.105 * Math.sin(Math.PI * (0.12 + 0.86 * t)) ** 0.8; for (const s of [-1, 1]) b.leaf(at(t), v(-d.z * s + d.x * 0.35, 0.05, d.x * s + d.z * 0.35), w, 0.028, '#4b8a35', { parts: 1, belly: 0.3, shade: 0.55 + 0.3 * t, tip: 0.8 + 0.25 * t }); } });
  },
  // Lummekukka: flat pads on the water with a white flower or two.
  waterlily: (b: Bloom) => {
    for (let k = 0; k < 9; k++) { const at = ray(k * 2.4, 0).multiplyScalar(0.10 * Math.sqrt(k) + 0.03).setY(0.004 + k * 0.0015); b.flower(at, v(0, 1, 0), 0.085 + 0.03 * b.r(), 11, k % 3 ? '#3f7336' : '#5d7a3a', null, { wide: 1.12, cup: 0.02 }); }
    for (const a of [0.7, 3.6]) { const at = ray(a, 0).multiplyScalar(0.16).setY(0.035); for (const [s, cup] of [[0.065, 0.45], [0.05, 0.9], [0.032, 1.6]]) b.flower(at, v(0, 1, 0), s, 9, '#f3efe8', cup > 1 ? '#efc03a' : null, { cup, wide: 0.85 }); }
  },
  // Broad leaves of all kinds that fill the beds between the flowers.
  ground: (b: Bloom) => { for (let k = 0; k < 46; k++) { const a = b.r() * TAU, d = 0.18 * b.r(); b.leaf(ray(a, 0).multiplyScalar(d).setY(0.02), ray(a + b.r() - 0.5, 0.5 + 1.4 * b.r()), 0.13 + 0.14 * b.r(), 0.055, k % 3 ? '#437a35' : '#5c9444', { droop: 0.6, parts: 3 }); } },
  // Kultasade: hanging chains of yellow, a handful to each instance.
  chain: (b: Bloom) => { for (let s = 0; s < 5; s++) { const x = (b.r() - 0.5) * 0.42, z = (b.r() - 0.5) * 0.42, len = 0.2 + 0.14 * b.r(); b.stem(v(x, 0, z), v(x, -len, z), 0.002, '#8fa04a'); for (let k = 0; k < 24; k++) { const t = k / 24, w = 0.028 * (1 - 0.7 * t); b.flower(v(x, -len * t, z).add(ray(k * 2.4, 0).multiplyScalar(w * 0.7)), ray(k * 2.4, -0.1), w * 0.75, 4, k % 5 ? '#f2cb1d' : '#f8e06a', null, { wide: 1, cup: 0.3 }); } } },
  creeper: climber(() => {}, 0, '#4a8a34', 0.115),
  honeysuckle: climber((b, at, out) => { for (let k = 0; k < 7; k++) b.leaf(at, v(Math.cos(k * 0.9) * 0.9, Math.sin(k * 0.9) * 0.9, 0.7).add(out.clone().multiplyScalar(0.3)), 0.042, 0.011, k % 2 ? '#f4e3a0' : '#f0d27a', { droop: 0.25, parts: 2, belly: 0.75, shade: 0.9, up: 0 }); }, 24),
  clematis: climber((b, at, out) => b.flower(at, out, 0.055, 6, '#5b3a9c', '#e9e2c4', { wide: 0.92, cup: 0.1, eyeSize: 0.2 }), 22, '#467c38', 0.075),
  rose: climber((b, at, out) => { for (const [s, cup] of [[0.042, 0.25], [0.032, 0.8], [0.02, 1.5]]) b.flower(at, out, s, 6, '#e9a9b4', null, { cup, wide: 1.1 }); }, 30, '#3d7036', 0.07),
} satisfies Record<string, (b: Bloom) => void>;
type Name = keyof typeof KINDS;
interface Planted { kind: Name; x: number; y: number; z: number; turn: number; size: number; tilt?: number }

/** Beds as [x, z, radius, plants to try, what grows there]. */
const BEDS: [number, number, number, number, Name[]][] = [
  // By the gate, and along the inside of the stone wall.
  [372.5, -586.3, 1.4, 16, ['peony', 'bellflower', 'daisy', 'ground']], [372, -590.4, 1.5, 20, ['daisy', 'bellflower', 'peony', 'columbine']],
  [370.8, -593.6, 1.4, 22, ['lupinBlue', 'lupinPink', 'lily', 'columbine']], [370.4, -596.4, 1.4, 22, ['lily', 'violet', 'columbine', 'lupinWhite']], [370.2, -600, 1.6, 26, ['lupinPink', 'lupinBlue', 'violet', 'ground']], [370.2, -603.6, 1.5, 22, ['lily', 'fern', 'columbine', 'violet']], [369.8, -607.8, 1.4, 18, ['fern', 'lily', 'ground']], [371.2, -613.4, 1.2, 14, ['fern', 'ground', 'bellflower']],
  // Round the pond on the rocks.
  [402.6, -574.6, 1.3, 16, ['iris', 'marigold', 'marigold']], [399.8, -573.3, 1.2, 14, ['iris', 'marigold', 'fern']], [400.2, -577.4, 1.1, 12, ['marigold', 'iris', 'stonecrop']],
  // The green hollow with its violet globes.
  [382, -585, 1.5, 15, ['allium', 'allium', 'ground', 'columbine']], [380.8, -583.2, 1.6, 18, ['allium', 'fern', 'ground', 'bellflower']], [386.2, -583.4, 1.6, 17, ['allium', 'allium', 'ground', 'peony']], [388.4, -588.6, 1.3, 12, ['allium', 'lupinWhite', 'ground']], [391.4, -588.6, 1, 10, ['allium', 'peony', 'ground']],
  [378.2, -592.4, 1.4, 16, ['allium', 'columbine', 'fern']], [378, -586.2, 1.4, 14, ['fern', 'ground', 'allium']], [374, -595, 1.3, 16, ['fern', 'lily', 'allium']], [374.2, -600.6, 1.5, 18, ['allium', 'fern', 'columbine', 'ground']], [378.6, -602.8, 1.2, 12, ['peony', 'allium', 'daisy']], [373.4, -606.6, 1.4, 14, ['bellflower', 'fern', 'ground']],
  [385.6, -598.9, 1.6, 14, ['stonecrop', 'columbine', 'allium']], [390, -593.8, 1.3, 14, ['fern', 'ground', 'lily']], [383.2, -589.4, 1.2, 10, ['ground', 'columbine']],
  // Lower garden: woodland plants round the bent wall.
  [381, -577.4, 1.6, 20, ['fern', 'lily', 'violet', 'ground']], [385, -573.4, 1.4, 14, ['bellflower', 'allium', 'fern']], [390.2, -572.6, 1.5, 16, ['daisy', 'columbine', 'ground', 'allium']], [378, -573.6, 1.7, 18, ['fern', 'fern', 'lily']], [394.4, -571.8, 1.5, 14, ['fern', 'ground', 'violet']], [382, -568.4, 1.7, 18, ['fern', 'lily', 'violet']], [391, -567.4, 1.5, 14, ['fern', 'columbine', 'ground']], [376, -578.8, 1.8, 18, ['fern', 'lily', 'ground']], [397.4, -567.6, 1.6, 14, ['fern', 'ground', 'violet']], [401.6, -571.4, 1.4, 12, ['ground', 'daisy', 'fern']], [404.8, -581, 1.8, 18, ['fern', 'ground', 'lily']], [401.6, -582.4, 1.5, 14, ['peony', 'ground', 'bellflower']], [398.6, -580.4, 1.2, 10, ['allium', 'daisy', 'stonecrop']],
];
/** Dry ledges of rock. */
const LEDGES: [number, number, number][] = [[384.4, -594.4, 2.6], [387.6, -577.6, 2.4], [396.2, -576, 2.3], [386.6, -566, 2], [378.8, -599, 1.8], [404, -572.2, 1.4]];

/** Everything that grows, and where. */
export function planting(t: Terrain): Planted[] {
  const r = rng(1937), out: Planted[] = [], HARD = new Set(['rock', 'gravel', 'paver', 'path', 'yard', 'road'].map((n) => SURFACES.indexOf(n as (typeof SURFACES)[number])));
  const beside = (x: number, z: number) => Math.min(...PATHS.flatMap((p) => p.slice(1).map(([bx, bz], i) => { const [ax, az] = p[i], dx = bx - ax, dz = bz - az, k = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - dx * k, z - az - dz * k); })));
  const steps = t.flights.slice(7, 11).map((f) => (x: number, z: number) => { const dx = f.b[0] - f.a[0], dz = f.b[1] - f.a[1], l = Math.hypot(dx, dz), u = ((x - f.a[0]) * dx + (z - f.a[1]) * dz) / l, o = Math.abs((x - f.a[0]) * dz - (z - f.a[1]) * dx) / l; return u > -0.2 && u < l + 0.2 && o < f.w / 2 + 0.15; });
  const wet = (x: number, z: number) => Math.hypot((x - POND[0]) / 1.15, (z - POND[1]) / 0.85) < 1.5;
  const free = (x: number, z: number, rock = false) => { const s = t.surface(x, z); return s < 128 && (rock || !HARD.has(s)) && beside(x, z) > 0.62 && !steps.some((f) => f(x, z)) && !onPatio(x, z) && !wet(x, z); };
  const add = (kind: Name, x: number, z: number, size: number, y = t.ground(x, z)) => out.push({ kind, x, y: y - 0.015, z, turn: r() * TAU, size });
  for (const [bx, bz, wide, n, kinds] of BEDS) for (let k = 0; k < n * 1.7; k++) {
    // Each kind keeps together in its own part of the bed, as clumps do.
    const a = r() * TAU, d = wide * Math.sqrt(r()), x = bx + Math.cos(a) * d, z = bz + Math.sin(a) * d, part = Math.floor(((a / TAU) * kinds.length + 0.35 * (r() - 0.5) + kinds.length) % kinds.length), kind = kinds[part];
    if (free(x, z, Math.hypot(bx - POND[0], bz - POND[1]) < 3.5)) add(kind, x, z, 0.8 + 0.4 * r());
  }
  for (const [x0, z0, wide] of LEDGES) for (let k = 0; k < 16; k++) { const a = r() * TAU, d = wide * Math.sqrt(r()), x = x0 + Math.cos(a) * d, z = z0 + Math.sin(a) * d; if (free(x, z, true)) add('stonecrop', x, z, 0.7 + 0.7 * r()); }
  // Self-sown plants everywhere else.
  for (let k = 0; k < 620; k++) { const x = 370.6 + r() * 38, z = -613 + r() * 50, s = t.surface(x, z); if (s === SURFACES.indexOf('forest') && free(x, z) && t.surface(x, z) !== SURFACES.indexOf('lawn') && x - 371 > (z < -584 ? 0 : 2.5) - 0.4) add(r() < 0.42 ? 'fern' : r() < 0.6 ? 'ground' : r() < 0.5 ? 'lily' : 'violet', x, z, 0.7 + 0.5 * r()); }
  // Marsh marigolds stand in the edge of the water.
  for (const [k, [x, z]] of shoreOf(1.0).entries()) if (k % 4 === 0) add(k % 8 ? 'iris' : 'marigold', x, z, 0.8, waterLevel(t) - 0.02);
  for (const [dx, dz, s] of [[-0.55, 0.12, 1], [0.35, -0.28, 0.9], [0.1, 0.35, 0.75]]) add('waterlily', POND[0] + dx, POND[1] + dz, s, waterLevel(t) + 0.018);
  // Chains of golden rain under the crowns of the two trees.
  for (const [x, z, h] of [[391.2, -575.4, 4.4], [371.6, -605.6, 4.6]]) for (let k = 0; k < 130; k++) { const a = r() * TAU, up = 0.4 + 0.52 * r(), d = h * 0.33 * Math.sin(Math.PI * Math.min(0.94, up)) ** 0.7 * (0.72 + 0.36 * r()); out.push({ kind: 'chain', x: x + Math.cos(a) * d, y: t.ground(x, z) + h * up, z: z + Math.sin(a) * d, turn: r() * TAU, size: 0.9 + 0.5 * r() }); }
  // Climbers. Out of the wall is +z of the model; `turn` points it.
  const climb = (kind: Name, x: number, y: number, z: number, nx: number, nz: number, size = 1, tilt = 0) => out.push({ kind, x, y, z, turn: Math.atan2(nx, nz), size, tilt });
  const out_ = [-0.789, 0.614];
  // On the house wall by the corner yard, round the balcony bay, and on the end of the terrace.
  for (let k = 0; k < 9; k++) for (let j = 0; j < 4 - Math.abs(k - 4) * 0.5; j++) { const [x, z] = onTerrace(8.6 + k * 0.62, 0.02); climb(k < 3 ? 'honeysuckle' : k < 6 ? 'creeper' : 'clematis', x, t.ground(x + out_[0] * 0.5, z + out_[1] * 0.5) + j * 0.78, z, out_[0], out_[1], 0.95 + 0.2 * r()); }
  for (let k = 0; k < 8; k++) for (let j = 0; j < 2; j++) { const [x, z] = onTerrace(29.6 + k * 0.82, 6.79); climb(k % 4 === 3 ? 'clematis' : 'creeper', x, 23.05 + j * 0.62, z, out_[0], out_[1], 0.9 + 0.2 * r()); }
  // The rose over the seat: up the posts, then across the top.
  for (const u of [32.4, 35.5]) for (let j = 0; j < 3; j++) for (const s of [-1, 1]) { const [x, z] = onTerrace(u, 6.45); climb('rose', x, 24.05 + j * 0.72, z, out_[0] * s, out_[1] * s, 0.62); }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { const [x, z] = onTerrace(32.3 + i * 0.66, 4.6 + j * 0.62); climb('rose', x, 26.38 + 0.06 * r(), z, out_[0], out_[1], 0.95, -Math.PI / 2); }
  // Creepers over the street wall here and there.
  for (const [x, z] of [[369.95, -590.2], [369.8, -591.2], [368.75, -599.6], [368.6, -600.7], [367.95, -607.6]]) climb('creeper', x - 0.34, t.ground(x, z) - 0.05, z, -1, 0.1, 0.95);
  for (const [u, v_, rad, h] of POTS) { const [x, z] = onTerrace(u, v_); if (h > 0.52) { for (let k = 0; k < 4; k++) climb('creeper', x, 24.05 + h - 0.05, z, Math.cos(k * 1.57), Math.sin(k * 1.57), 0.8); continue; } for (let k = 0; k < 4; k++) add(h > 0.45 ? 'bellflower' : 'daisy', x + Math.cos(k * 1.57) * rad * 0.5, z + Math.sin(k * 1.57) * rad * 0.5, 0.62, 24.05 + h); }
  return out;
}

/** The planting and the hand-laid stones, drawn only when someone is near. */
export class Garden {
  readonly group = new THREE.Group(); readonly small = true;
  private flowers = new THREE.Group();
  reach = 150;

  constructor(terrain: Terrain, stoneMaterial: THREE.Material, time: { value: number }) {
    if (terrain.flights.length < 11) return;
    const look = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.62, envMapIntensity: 0.8 });
    look.onBeforeCompile = (s) => {
      s.uniforms.uTime = time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `vec3 transformed = position; { vec3 at = instanceMatrix[3].xyz; float ph = at.x * 0.9 + at.z * 1.3, k = position.y * abs(position.y);
        transformed.xz += (vec2(sin(uTime * 1.3 + ph), cos(uTime * 1.1 + ph)) * 0.030 + vec2(sin(uTime * 3.1 + ph * 2.0), cos(uTime * 2.7 + ph)) * 0.008) * k; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.35; material.specularColorBlended *= 0.35;').replace('#include <lights_fragment_begin>', THROUGH('0.7').replace('vec3(1.15, 1.25, 0.45)', 'vec3(1.05, 1.0, 0.75)'));
    };
    look.customProgramCacheKey = () => 'garden'; named(look, 'flower');
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), tint = new THREE.Color(), list = planting(terrain);
    (Object.keys(KINDS) as Name[]).forEach((kind, i) => {
      const here = list.filter((p) => p.kind === kind); if (!here.length) return;
      const b = new Bloom(i + 1); KINDS[kind](b);
      const mesh = new THREE.InstancedMesh(b.geometry(), look, here.length);
      here.forEach((p, n) => { mesh.setMatrixAt(n, m.compose(v(p.x, p.y, p.z), q.setFromEuler(e.set(p.tilt ?? 0, p.turn, 0, 'YXZ')), v(p.size, p.size, p.size))); const g = 0.88 + 0.24 * Math.abs(Math.sin(p.x * 31.7 + p.z * 17.3)); mesh.setColorAt(n, tint.setRGB(g, g, g * 0.97)); });
      this.flowers.add(mesh);
    });
    const laid = stonework(terrain);
    for (let shape = 0; shape < 5; shape++) {
      const here = laid.filter((s) => s.shape === shape), mesh = new THREE.InstancedMesh(stone(shape + 6, 3), stoneMaterial, here.length);
      // The shapes are about 0.9, 0.5 and 0.6 across each way; bring them to the size asked for.
      here.forEach((s, n) => { mesh.setMatrixAt(n, m.compose(v(s.x, s.y, s.z), q.setFromAxisAngle(v(0, 1, 0), s.turn), v(s.sx / 0.86, s.sy / 0.5, s.sz / 0.6))); mesh.setColorAt(n, tint.setRGB(s.shade, s.shade * 0.97, s.shade * 0.93)); });
      this.group.add(mesh);
    }
    for (const mesh of [...this.group.children, ...this.flowers.children] as THREE.InstancedMesh[]) { mesh.computeBoundingSphere(); mesh.castShadow = mesh.receiveShadow = true; }
    this.group.add(this.flowers);
  }

  update(x: number, z: number) { const d = Math.hypot(x - 388, z + 590); this.group.visible = d < this.reach * 2; this.flowers.visible = d < this.reach; }
}
