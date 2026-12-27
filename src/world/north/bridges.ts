// The bridges of the northern islands by hand, after photos: the white truss to Laukkaluoto, the plank bridge to Liljasaari, the floating one and the little one to Mustasaari,
// and what stands along the sides of the road bridges. What is left to the rules for each is in `spans.ts`. Heights come from the map's own decks, so what is ridden on is what is seen.
import { begin, type Later, type Parts } from '../parts';
import * as THREE from 'three';
import type { Scene, Site } from '../../areas/area';
import { Mesher } from '../buildings';
import type { Bridge } from '../data';
import { FarGround } from '../farShore';
import { propMaterial, type Stuff } from '../propKit';
import { beam, C, chance, side, type P2 } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import { deckHeight, railings, type Terrain } from '../terrain';
import { HALF_WIDE, PANELS, REACH, spanOf } from './spans';

type V = readonly [number, number, number];
const WHITE: Stuff = ['#dde1df', 0.42, 0.05, 0], PALE: Stuff = ['#b4c2c8', 0.45, 0.1, 0], GREY: Stuff = ['#8b9295', 0.5, 0.3, 0], ZINC: Stuff = ['#9ba1a3', 0.46, 0.7, 4], STAINLESS: Stuff = ['#c3c8ca', 0.26, 0.9, 0], PLATE: Stuff = ['#4c5154', 0.75, 0.3, 5], DARK: Stuff = ['#3a3f41', 0.5, 0.35, 5];
const BOARD = ['#6d4b37', '#75523c', '#644534', '#7b5943', '#5e4233'], OLD = ['#8f8676', '#9a917f', '#857c6d', '#a0988a', '#7e7567'], CONCRETE = [STYLE.plain, TEXTURE.concrete, 0.7], ROCK = [STYLE.plain, TEXTURE.rock, 1.5];
/** Wood with its grain along the bridge. */
const wood = (c: string): Stuff => [c, 0.78, 0, 3];

/** Beams and boards between points, gathered into one mesh for the material of the props. */
export class Kit {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private stuff: number[] = []; private c = new THREE.Color();
  get empty() { return !this.pos.length; }
  /** Corners in turn round a flat face. */
  face(p: V[], [colour, rough, metal, kind]: Stuff) {
    const [a, b, d] = p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    this.c.set(colour);
    for (let k = 1; k < p.length - 1; k++) for (const q of [p[0], p[k], p[k + 1]]) { this.pos.push(...q); this.nor.push(n[0] / l, n[1] / l, n[2] / l); this.col.push(this.c.r, this.c.g, this.c.b); this.stuff.push(rough, metal, kind); }
  }
  /** A straight bar of `wide` by `high`: `high` is measured in the upright plane through it, or along `flat` if it stands. */
  bar(a: V, b: V, wide: number, high: number, s: Stuff, flat: V = [0, 0, 1], caps = true) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d); if (l < 1e-4) return; const u = d.map((v) => v / l), up = Math.abs(u[1]) > 0.97 ? flat : [0, 1, 0];
    let e = [up[1] * u[2] - up[2] * u[1], up[2] * u[0] - up[0] * u[2], up[0] * u[1] - up[1] * u[0]]; const m = Math.hypot(...e) || 1; e = e.map((v) => v / m); const f = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]];
    const at = (p: V, i: number, j: number): V => [p[0] + (e[0] * i * wide + f[0] * j * high) / 2, p[1] + (e[1] * i * wide + f[1] * j * high) / 2, p[2] + (e[2] * i * wide + f[2] * j * high) / 2], ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    ring.forEach(([i, j], k) => { const [i1, j1] = ring[(k + 1) % 4]; this.face([at(a, i, j), at(a, i1, j1), at(b, i1, j1), at(b, i, j)], s); });
    if (caps) { this.face(ring.map(([i, j]) => at(b, i, j)), s); this.face([...ring].reverse().map(([i, j]) => at(a, i, j)), s); }
  }
  /** A round bar. */
  tube(a: V, b: V, r: number, s: Stuff, sides = 6) {
    const u = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), e = new THREE.Vector3(Math.abs(u.y) > 0.9 ? 1 : 0, Math.abs(u.y) > 0.9 ? 0 : 1, 0).cross(u).normalize(), f = u.clone().cross(e), n0 = this.nor.length;
    const at = (p: V, k: number): V => { const c = Math.cos((k / sides) * 2 * Math.PI) * r, q = Math.sin((k / sides) * 2 * Math.PI) * r; return [p[0] + e.x * c + f.x * q, p[1] + e.y * c + f.y * q, p[2] + e.z * c + f.z * q]; };
    for (let k = 0; k < sides; k++) this.face([at(a, k), at(a, k + 1), at(b, k + 1), at(b, k)], s);
    // Round, not faceted.
    for (let i = n0; i < this.nor.length; i += 3) { const p = i, q = [this.pos[p] - a[0], this.pos[p + 1] - a[1], this.pos[p + 2] - a[2]], on = q[0] * u.x + q[1] * u.y + q[2] * u.z; for (const [j, w] of [u.x, u.y, u.z].entries()) this.nor[i + j] = (q[j] - w * on) / r; }
  }
  mesh(material: THREE.Material) {
    const g = new THREE.BufferGeometry(), put = (k: string, v: number[]) => g.setAttribute(k, new THREE.Float32BufferAttribute(v, 3)); put('position', this.pos); put('normal', this.nor); put('color', this.col); put('aStuff', this.stuff);
    const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true; return m;
  }
}

/** A straight bridge seen along itself: `s` metres from its first end, `o` to the left of whoever walks along it (west, when that is north), heights above the sea. */
class Frame {
  readonly len: number; readonly ux: number; readonly uz: number;
  constructor(readonly a: P2, b: P2) { this.len = Math.hypot(b[0] - a[0], b[1] - a[1]); this.ux = (b[0] - a[0]) / this.len; this.uz = (b[1] - a[1]) / this.len; }
  at(s: number, o = 0): P2 { return [this.a[0] + this.ux * s + this.uz * o, this.a[1] + this.uz * s - this.ux * o]; }
  local(x: number, z: number): [s: number, o: number] { const p = x - this.a[0], q = z - this.a[1]; return [p * this.ux + q * this.uz, p * this.uz - q * this.ux]; }
  /** Puts a mesh made with x = o and z = s in its place. */
  place<T extends THREE.Object3D>(m: T): T { m.position.set(this.a[0], 0, this.a[1]); m.rotation.y = Math.atan2(this.ux, this.uz); return m; }
}

/** What each model gets: its frame, heights, near and far parts, and masonry in the metres of the map. */
interface Make { f: Frame; b: Bridge; far: Kit; near: Kit; stone: Mesher; t: Terrain; /** The deck as ridden. */ y: (s: number, o?: number) => number; ground: (s: number, o: number) => number; half: number }

/** Squared blocks laid in courses round a box, its top a course of slabs that stand out a little. */
function blocks(q: Make, s0: number, s1: number, o0: number, o1: number, y0: number, y1: number, cope = 0.05, tones = ['#b98f80', '#ad8678', '#c49c8c', '#a17c70', '#bd9486', '#b19a90']) {
  const ring = [[s0, o0], [s1, o0], [s1, o1], [s0, o1]].map(([s, o]) => q.f.at(s, o)), mid = q.f.at((s0 + s1) / 2, (o0 + o1) / 2), n = Math.max(1, Math.round((y1 - y0) / 0.46));
  ring.forEach((p, i) => {
    const w = side(p, ring[(i + 1) % 4], mid);
    beam(q.stone, w, 0, w.len, -0.4, -0.02, y0, y1 - 0.03, C(tones[3]).multiplyScalar(0.45), ROCK);
    for (let r = 0; r < n; r++) {
      const a = y1 - ((y1 - y0) * (r + 1)) / n, top = r === 0, out = top ? cope : 0.012; let u = top ? -cope : 0; const end = w.len - u;
      for (let k = 0; u < end - 0.01; k++) { let l = (top ? 1.1 : 0.55) + 0.55 * chance(i * 7 + r + s0, k + 3); if (end - u - l < 0.35) l = end - u; beam(q.stone, w, u + 0.006, u + l - 0.006, -0.05, out + 0.018 * chance(r + i, k + 50), a + 0.007, a + (y1 - y0) / n - 0.007, C(tones[Math.floor(chance(i + r * 5 + s0, k + 11) * tones.length)]), ROCK); u += l; }
    }
  });
  const flat = ring.map(([x, z]) => [x, y1, z]); q.stone.face(flat, C(tones[0]), ROCK);
}

/** Boards lengthwise from side to side, with their ends staggered. */
function boards(k: Kit, q: Make, s0: number, s1: number, half: number, wide: number, tones: string[], long: number, off: (s: number) => number = () => 0) {
  const n = Math.round((2 * half) / wide), w = (2 * half) / n;
  for (let i = 0; i < n; i++) {
    const o = w * (i + 0.5) - half, first = s0 - (((i * 0.382) % 1) * long);
    for (let a = first, j = 0; a < s1; a += long, j++) {
      const p = Math.max(s0, a), e = Math.min(s1, a + long); if (e - p < 0.05) continue; const stuff = wood(tones[Math.floor(chance(i * 1.7, j + 9) * tones.length)]), cut = Math.max(1, Math.ceil((e - p) / 2.2));
      for (let c = 0; c < cut; c++) { const u = p + ((e - p) * c) / cut, v = p + ((e - p) * (c + 1)) / cut; k.bar([o + off(u), q.y(u) - 0.02, u + (c ? 0 : 0.003)], [o + off(v), q.y(v) - 0.02, v - (c === cut - 1 ? 0.003 : 0)], w - 0.007, 0.04, stuff, undefined, false); }
    }
  }
}

function laukkaluoto(q: Make) {
  const { far, near, y } = q, L = q.f.len, BAY = 2.1, S0 = (L - 42 * BAY) / 2, bay = (i: number) => S0 + i * BAY, STAND = [14, 30], T = 2.12;
  const top = 1.3, low = -0.48;
  for (const o of [T, -T]) {
    const at = (i: number, h: number, by = 0): V => [o + by, y(bay(i)) + h, bay(i)], inner = -Math.sign(o);
    for (let i = 0; i <= 42; i++) {
      const strong = i === 0 || i === 42 || STAND.includes(i), w = strong ? 0.2 : 0.13;
      // Uprights like an H: two flanges and a web.
      for (const e of [-1, 1]) far.bar([o + e * 0.07, y(bay(i)) + low, bay(i)], [o + e * 0.07, y(bay(i)) + top - 0.06, bay(i)], 0.014, w, WHITE, undefined, false);
      far.bar(at(i, low), at(i, top - 0.06), 0.13, 0.012, WHITE, undefined, false);
      if (strong) for (const [h, d] of [[low + 0.18, 0.3], [top - 0.2, 0.22]]) near.bar(at(i, h - d / 2), at(i, h + d / 2), 0.16, 0.5, WHITE);
      if (i === 42) break;
      far.bar(at(i, top), at(i + 1, top), 0.24, 0.13, WHITE, undefined, i === 0 || i === 41); far.bar(at(i, low - 0.02), at(i + 1, low - 0.02), 0.2, 0.18, WHITE, undefined, i === 0 || i === 41);
      // The flat tie that carries, falling to the south, and the thin one across it.
      far.bar(at(i + 1, top - 0.08, inner * 0.02), at(i, low + 0.08, inner * 0.02), 0.014, 0.12, WHITE, undefined, false); far.bar(at(i, top - 0.08, -inner * 0.03), at(i + 1, low + 0.08, -inner * 0.03), 0.012, 0.055, WHITE, undefined, false);
      // Plates hide the edge of the deck; behind the truss stand the thin bars nobody falls through, and the rail for the hand.
      far.bar(at(i, -0.16, -inner * 0.09), at(i + 1, -0.16, -inner * 0.09), 0.012, 0.34, ['#c9cfcf', 0.45, 0.05, 0], undefined, false);
      const b = inner * 0.13; near.bar(at(i, 0.19, b), at(i + 1, 0.19, b), 0.03, 0.03, GREY, undefined, false); near.bar(at(i, 1.17, b), at(i + 1, 1.17, b), 0.03, 0.03, GREY, undefined, false);
      for (let k = 0; k < 14; k++) { const s = bay(i) + (BAY * (k + 0.5)) / 14; near.bar([o + b, y(s) + 0.19, s], [o + b, y(s) + 1.17, s], 0.012, 0.012, GREY, undefined, false); }
      near.tube(at(i, 0.93, inner * 0.2), at(i + 1, 0.93, inner * 0.2), 0.021, STAINLESS, 7); near.bar(at(i, 0.9, inner * 0.13), at(i, 0.9, inner * 0.2), 0.012, 0.03, STAINLESS);
      // Covered channel for cables along the edge.
      far.bar(at(i, 0.06, inner * 0.33), at(i + 1, 0.06, inner * 0.33), 0.3, 0.12, ZINC, undefined, false); near.bar(at(i, 0.125, inner * 0.33), [o + inner * 0.33, y(bay(i) + 0.05) + 0.125, bay(i) + 0.05], 0.32, 0.012, GREY, undefined, false);
      near.tube(at(i, 0.15, inner * 0.24), at(i + 1, 0.15, inner * 0.24), 0.028, DARK, 6);
    }
  }
  for (let i = 0; i <= 42; i++) { far.bar([-T, y(bay(i)) - 0.42, bay(i)], [T, y(bay(i)) - 0.42, bay(i)], 0.12, 0.24, WHITE, undefined, false); if (i < 42) { far.bar([0, y(bay(i)) - 0.12, bay(i)], [0, y(bay(i + 1)) - 0.12, bay(i + 1)], 2 * T - 0.1, 0.12, PLATE, undefined, false); if (i % 2 === 0) near.bar([-T, y(bay(i)) - 0.5, bay(i)], [T, y(bay(i + 1)) - 0.5, bay(i + 1)], 0.07, 0.07, WHITE, undefined, false); } }
  boards(far, q, 0, L, 1.66, 0.118, BOARD, 4.2);
  // Two legs on a block of red granite, spreading into arms to both sides.
  for (const i of STAND) {
    const s = bay(i), yb = y(s) + low - 0.12, foot = 1.5, fork = foot + 1.35;
    blocks(q, s - 0.8, s + 0.8, -1.2, 1.2, -2.6, foot, 0.07);
    for (const o of [-1, 1]) {
      far.bar([o * 0.6, foot, s], [o * 0.6, fork + 0.1, s], 0.3, 0.3, PALE); far.bar([o * 0.6, fork, s], [o * T, yb, s], 0.3, 0.26, PALE); far.bar([o * 0.6, foot + 0.02, s], [o * 0.6, foot + 0.05, s], 0.52, 0.52, PALE);
      for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) near.tube([o * 0.6 + a * 0.2, foot + 0.04, s + b * 0.2], [o * 0.6 + a * 0.2, foot + 0.13, s + b * 0.2], 0.02, STAINLESS);
      far.bar([o * T, yb - 0.02, s - 0.25], [o * T, yb - 0.02, s + 0.25], 0.26, 0.1, PALE);
    }
    far.bar([-0.6, fork, s], [0.6, fork, s], 0.24, 0.26, PALE); far.bar([-T, yb + 0.02, s], [T, yb + 0.02, s], 0.22, 0.2, PALE);
  }
  // Abutments: a seat of red granite lower than the road, the wall behind it, and low walls that hold the ramp.
  for (const [e, d] of [[0, 1], [L, -1]] as const) {
    const s = (v: number) => e + d * v, span = (a: number, b: number): [number, number] => [Math.min(s(a), s(b)), Math.max(s(a), s(b))], seat = y(e) - 0.72;
    blocks(q, ...span(-1.6, 0.7), -2.75, 2.75, -0.6, seat); blocks(q, ...span(-1.6, -1.02), -2.75, 2.75, seat - 0.3, y(s(-1.02)) - 0.2, 0);
    for (const o of [-T, T]) far.bar([o, seat, s(-0.2)], [o, y(s(-0.2)) + low - 0.1, s(-0.2)], 0.3, 0.4, DARK);
    for (const o of [-1, 1]) for (let k = 0; k < 4; k++) { const a = -1.6 - k * 1.7, b = a - 1.7, h = Math.min(y(s(a), o * 1.9), y(s(b), o * 1.9)) + 0.05; if (h - Math.min(q.ground(s(a), o * 3.2), q.ground(s(b), o * 3.2)) > 0.4) blocks(q, ...span(b, a), o > 0 ? 2.2 : -2.75, o > 0 ? 2.75 : -2.2, q.ground(s(b), o * 3.4) - 0.8, h, 0.03); }
    near.bar([-1.7, y(e) + 0.006, e], [1.7, y(e) + 0.006, e], 0.09, 0.012, DARK);
  }
  // The rails go on beside the road, in panels of bars with one slanting tie each.
  for (const [s0, s1, o] of PANELS) { const n = Math.max(1, Math.round((s1 - s0) / 2.05)); for (let k = 0; k <= n; k++) {
    const s = s0 + ((s1 - s0) * k) / n, r = s0 + ((s1 - s0) * (k + 1)) / n, x = o * HALF_WIDE, h = y(s, o * 1.9), g = y(r, o * 1.9); far.bar([x, h - 0.3, s], [x, h + 1.28, s], 0.1, 0.1, WHITE); if (k === n) break;
    far.bar([x, h + 1.27, s], [x, g + 1.27, r], 0.16, 0.08, WHITE); far.bar([x, h + 0.14, s], [x, g + 0.14, r], 0.08, 0.08, WHITE); far.bar([x, h + 0.16, s], [x, g + 1.24, r], 0.014, 0.1, WHITE, undefined, false);
    for (let i = 1; i < 14; i++) { const f = i / 14, u = s + (r - s) * f, v = h + (g - h) * f; near.bar([x - o * 0.06, v + 0.16, u], [x - o * 0.06, v + 1.22, u], 0.012, 0.012, GREY, undefined, false); }
  } }
}

/** A row of posts with rails along one side of a straight bridge. */
function rail(q: Make, s0: number, s1: number, o: number, gap: number, post: (s: number, h: number) => void, piece: (a: V, b: V, h: number) => void) {
  const n = Math.max(1, Math.round((s1 - s0) / gap));
  for (let k = 0; k <= n; k++) { const s = s0 + ((s1 - s0) * k) / n, h = q.y(s, o); post(s, h); if (k < n) { const r = s0 + ((s1 - s0) * (k + 1)) / n; piece([o, h, s], [o, q.y(r, o), r], k); } }
}
const up = ([x, y, z]: V, h: number, o = 0): V => [x + o, y + h, z];

function liljasaari(q: Make) {
  const { far, near, y } = q, L = q.f.len, W = q.half;
  boards(far, q, -0.4, L + 0.4, W - 0.12, 0.145, BOARD, 3.6);
  for (const o of [-1, 1]) {
    for (let s = -0.4; s < L + 0.3; s += 2.05) { const e = Math.min(L + 0.4, s + 2.05); far.bar([o * (W - 0.05), y(s) - 0.24, s], [o * (W - 0.05), y(e) - 0.24, e], 0.09, 0.42, PALE, undefined, false); far.bar([o * (W - 0.75), y(s) - 0.42, s], [o * (W - 0.75), y(e) - 0.42, e], 0.2, 0.62, GREY, undefined, false); }
    rail(q, 0, L, o * (W - 0.02), 2.05, (s, h) => { far.bar([o * (W - 0.02), h - 0.3, s], [o * (W - 0.02), h + 1.08, s], 0.06, 0.09, ZINC); near.bar([o * (W + 0.03), h - 0.3, s], [o * (W + 0.03), h - 0.1, s], 0.03, 0.2, ZINC); },
      (a, b) => { far.bar(up(a, 1.1), up(b, 1.1), 0.17, 0.045, ['#c3cbcd', 0.45, 0.2, 0], undefined, false); for (const h of [0.2, 0.42, 0.64, 0.86]) near.tube(up(a, h, -o * 0.05), up(b, h, -o * 0.05), 0.014, ZINC); });
    // Closed pieces of parapet at all four corners.
    for (const [a, b] of [[-2.6, 0.1], [L - 0.1, L + 2.6]]) { const h = Math.max(y(a, o * W), y(b, o * W)); far.bar([o * (W + 0.03), h + 0.46, a], [o * (W + 0.03), h + 0.46, b], 0.24, 1.34, PALE); }
  }
  for (let s = 0.4; s < L; s += 1.6) near.bar([-W + 0.1, y(s) - 0.16, s], [W - 0.1, y(s) - 0.16, s], 0.1, 0.16, GREY, undefined, false);
  for (const [a, b] of [[-0.9, 0.5], [L - 0.5, L + 0.9]]) blocks(q, a, b, -W - 0.35, W + 0.35, -1.2, y((a + b) / 2) - 0.72, 0.04, ['#8d8a84', '#9a958d', '#a29b93', '#827f7a', '#958a83']);
}

/** Two floating piers of timber, with a gangway to either shore and a short one between them. */
function mustasaari(q: Make) {
  const { far, near, y } = q, L = q.f.len, parts: [number, number, number, boolean][] = [[0, 12.6, 1.35, false], [12.4, 28.4, 2.35, true], [28.2, 33.2, 1.35, false], [33, 48.6, 2.35, true], [48.4, L, 1.35, false]];
  const BLUE: Stuff = ['#71818a', 0.5, 0.45, 4];
  for (const [s0, s1, w, floats] of parts) {
    const lift = floats ? 0 : 0.03, p: Make = { ...q, y: (s, o) => y(s, o) + lift }, n = Math.ceil((s1 - s0) / 2.4); boards(far, p, s0, s1, w - 0.06, 0.14, OLD, 3.2);
    for (const o of [-1, 1]) for (let k = 0; k < n; k++) { const a = s0 + ((s1 - s0) * k) / n, b = s0 + ((s1 - s0) * (k + 1)) / n; far.bar([o * w, p.y(a) - 0.15, a], [o * w, p.y(b) - 0.15, b], 0.09, 0.3, BLUE, undefined, k === 0 || k === n - 1); }
    for (const s of [s0, s1]) far.bar([-w, p.y(s) - 0.15, s], [w, p.y(s) - 0.15, s], 0.09, 0.29, BLUE);
    if (floats) for (let s = s0 + 1.6; s < s1 - 1; s += 3.2) far.bar([-w + 0.25, 0.1, s], [w - 0.25, 0.1, s], 2.1, 0.75, ['#5f6361', 0.9, 0, 0]);
    if (floats) for (const o of [-1, 1]) for (const s of [s0 + 0.8, s1 - 0.8]) { far.tube([o * (w + 0.2), -2.5, s], [o * (w + 0.2), 1.9, s], 0.11, ['#5b4a38', 0.85, 0, 0], 10); near.bar([o * (w - 0.05), y(s) - 0.05, s], [o * (w + 0.34), y(s) - 0.05, s], 0.36, 0.06, ZINC); }
    // Dark iron rails on both sides of the lane, with rings in them.
    for (const o of [-1.28, 1.28]) rail(p, s0 + 0.1, s1 - 0.1, o, 1.9, (s, h) => { far.bar([o, h, s], [o, h + 1.04, s], 0.045, 0.045, DARK); near.tube([o, h + 1.03, s], [o, h + 1.1, s], 0.035, DARK); }, (a, b) => {
      far.bar(up(a, 1.02), up(b, 1.02), 0.05, 0.022, DARK, undefined, false); near.bar(up(a, 0.86), up(b, 0.86), 0.02, 0.02, DARK, undefined, false); near.bar(up(a, 0.13), up(b, 0.13), 0.02, 0.02, DARK, undefined, false);
      const mix = (t: number, h: number): V => [a[0], a[1] + (b[1] - a[1]) * t + h, a[2] + (b[2] - a[2]) * t];
      for (let i = 1; i < 12; i++) near.bar(mix(i / 12, 0.13), mix(i / 12, 0.86), 0.013, 0.013, DARK, undefined, false);
      for (let i = 0; i < 12; i++) for (let j = 0; j < 8; j++) { const c = (v: number): V => mix((i + 0.5 + 0.42 * Math.cos((v * Math.PI) / 4)) / 12, 0.94 + 0.065 * Math.sin((v * Math.PI) / 4)); near.bar(c(j), c(j + 1), 0.01, 0.01, DARK, undefined, false); }
    });
  }
  for (const [a, b] of [[-0.8, 0.5], [L - 0.5, L + 0.8]]) blocks(q, a, b, -1.9, 1.9, -1, y((a + b) / 2) - 0.34, 0.03, ['#8d8a84', '#9a958d', '#a29b93', '#827f7a']);
}

/** The little one in the south: boards between two low trusses of timber. Only its middle spans water; the rest of the way is a bank. */
function southBridge(q: Make) {
  const { far, near, y } = q, L = q.f.len, m = L / 2, S0 = m - 7, S1 = m + 7, W = Math.min(1.05, q.half - 0.05), PINE: Stuff = wood('#b3a78f');
  boards(far, q, S0, S1, W - 0.05, 0.145, OLD, 3.5);
  for (const o of [-1, 1]) rail(q, S0, S1, o * W, 1.75, (s, h) => { far.bar([o * W, h - 0.35, s], [o * W, h + 1.02, s], 0.1, 0.1, PINE); near.bar([o * (W + 0.06), h - 0.12, s], [o * (W + 0.36), h - 0.12, s], 0.07, 0.09, PINE); near.bar([o * (W + 0.34), h - 0.1, s], [o * (W + 0.04), h + 0.78, s], 0.06, 0.06, PINE); }, (a, b) => {
    far.bar(up(a, 1.05), up(b, 1.05), 0.16, 0.05, PINE, undefined, false); far.bar(up(a, 0.13), up(b, 0.13), 0.06, 0.1, PINE, undefined, false); far.bar(up(a, 0.16, 0.015), up(b, 1, 0.015), 0.03, 0.08, PINE, undefined, false); far.bar(up(a, 1, -0.02), up(b, 0.16, -0.02), 0.03, 0.08, PINE, undefined, false); far.bar(up(a, -0.22), up(b, -0.22), 0.16, 0.34, PINE, undefined, false);
  });
  for (const s of [S0 - 0.3, S1 + 0.3]) blocks(q, s - 0.6, s + 0.6, -W - 0.4, W + 0.4, -0.8, y(s) - 0.36, 0.03, ['#8d8a84', '#9a958d', '#a29b93', '#827f7a']);
}

/** Sides of a road bridge along its outline, in the metres of the map: `piece` draws between two points, `post` stands at each. */
function along(q: Make, gap: number, inset: number, post: (p: V, n: P2, kit: Kit) => void, piece: (a: V, b: V, n: P2) => void) {
  const { b, t } = q, y = (x: number, z: number) => t.deck(x, z) ?? deckHeight(b, x, z), runs: number[][][] = [];
  for (const [p, r] of railings(b, (x, z) => deckHeight(b, x, z, (u, v) => t.street(u, v)), (x, z) => t.drop(x, z))) { const last = runs[runs.length - 1], e = last?.[last.length - 1]; if (e && Math.hypot(e[0] - p[0], e[2] - p[2]) < 0.05) last.push(r); else runs.push([p, r]); }
  const [mx, mz] = [b.p[Math.floor(b.p.length / 2)][0], b.p[Math.floor(b.p.length / 2)][1]];
  for (const w of runs) {
    const lens = w.map((p, k) => (k ? Math.hypot(p[0] - w[k - 1][0], p[2] - w[k - 1][2]) : 0)), all = lens.reduce((s, v) => s + v, 0), n = Math.max(1, Math.round(all / gap)); let k = 1, gone = 0; const points: { p: V; n: P2 }[] = [];
    for (let j = 0; j <= n; j++) {
      const s = (all * j) / n; while (k < w.length - 1 && gone + lens[k] < s - 1e-6) gone += lens[k++];
      const [ax, , az] = w[k - 1], [bx, , bz] = w[k], l = lens[k] || 1, f = Math.min(1, (s - gone) / l); let nx = (bz - az) / l, nz = -(bx - ax) / l; const x = ax + (bx - ax) * f, z = az + (bz - az) * f;
      if (nx * (mx - x) + nz * (mz - z) > 0) { nx = -nx; nz = -nz; }
      const u = x - nx * inset, v = z - nz * inset; points.push({ p: [u, y(u, v), v], n: [nx, nz] });
    }
    points.forEach(({ p, n: out }, j) => { post(p, out, q.far); if (j) piece(points[j - 1].p, p, out); });
  }
}

function kaskisaari(q: Make) {
  const { far, near } = q;
  along(q, 2, 0.1, (p, [nx, nz]) => { far.bar(up(p, -0.45), up(p, 1.12), 0.05, 0.13, WHITE, [nx, 0, nz]); }, (a, b, [nx, nz]) => {
    for (const h of [0.2, 0.39, 0.58, 0.77, 0.96]) far.bar(up(a, h), up(b, h), 0.028, 0.085, WHITE, undefined, false);
    far.bar(up(a, 1.15), up(b, 1.15), 0.18, 0.055, ['#8d8069', 0.85, 0, 0], undefined, false);
    // On the side of the boardwalk a beam keeps wheels off the rail.
    if (nz < 0) near.bar([a[0] - nx * 0.28, a[1] + 0.09, a[2] - nz * 0.28], [b[0] - nx * 0.28, b[1] + 0.09, b[2] - nz * 0.28], 0.15, 0.15, ['#8d8069', 0.85, 0, 0]);
  });
}
function kuusisaari(q: Make) {
  const { far, near } = q;
  along(q, 2, 0.16, (p, [nx, nz]) => { const s = nz > 0 ? DARK : ZINC; far.bar(up(p, 0), up(p, 1.04), 0.05, 0.08, s, [nx, 0, nz]); near.bar(up(p, 0), up(p, 0.02), 0.16, 0.2, s, [nx, 0, nz]); }, (a, b, [nx, nz]) => {
    const s = nz > 0 ? DARK : ZINC; far.bar(up(a, 1.06), up(b, 1.06), 0.09, 0.055, s, undefined, false); for (const h of [0.3, 0.55, 0.8]) far.bar(up(a, h), up(b, h), 0.03, 0.045, s, undefined, false);
    far.bar([a[0] + nx * 0.02, a[1] + 0.07, a[2] + nz * 0.02], [b[0] + nx * 0.02, b[1] + 0.07, b[2] + nz * 0.02], 0.32, 0.16, ['#b9b8b1', 0.85, 0, 0], undefined, false);
  });
}
function lehtisaari(q: Make) {
  const { far } = q;
  along(q, 2, 0.16, (p, [nx, nz]) => { far.bar(up(p, 0), up(p, 0.98), 0.045, 0.09, DARK, [nx, 0, nz]); }, (a, b, [nx, nz]) => {
    far.bar(up(a, 1), up(b, 1), 0.08, 0.06, DARK, undefined, false); for (const h of [0.34, 0.66]) far.bar(up(a, h), up(b, h), 0.03, 0.05, DARK, undefined, false);
    far.bar([a[0] + nx * 0.02, a[1] + 0.06, a[2] + nz * 0.02], [b[0] + nx * 0.02, b[1] + 0.06, b[2] + nz * 0.02], 0.32, 0.14, ['#c2c0b8', 0.85, 0, 0], undefined, false);
  });
}

const MODELS = { laukkaluoto, liljasaari, mustasaari, 'mustasaari-south': southBridge, kaskisaari, kuusisaari, lehtisaari };

/** All of them, one after the other. */
export function* bridges(site: Site): Parts<Scene> { const later: Later = {}, all = new Bridges(site, later); yield* later.rest!; return all; }

export class Bridges implements Scene {
  readonly group = new THREE.Group();
  /** Bars and bolts, drawn near by only. */
  private parts: { x: number; z: number; o: THREE.Object3D }[] = [];
  constructor(site: Site, later?: Later) { begin(this.raise(site), later); }
  private *raise({ world, terrain, facade }: Site): Parts {
    const steel = propMaterial(true), stone = new Mesher();
    for (const b of world.bridges) {
      const span = spanOf(b, world); if (!span) continue; yield;
      const n = b.p.length, [ax, az] = b.p[0], [bx, bz] = b.p[n - 1], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l, a: P2 = [ax + ux * REACH, az + uz * REACH], c: P2 = [bx - ux * REACH, bz - uz * REACH];
      // Always seen from the same end, whichever way the map drew it: southern one first.
      const f = az > bz ? new Frame(a, c) : new Frame(c, a), out = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) > world.half - 1;
      const far = new Kit(), near = new Kit(), half = b.o.reduce((m, [x, z]) => Math.max(m, Math.abs(f.local(x, z)[1])), 0);
      const y = (s: number, o = 0) => { const [x, z] = f.at(s, o); return out(x, z) ? deckHeight(b, x, z) : s < 0 && s > -REACH || s > f.len && s < f.len + REACH || s >= 0 && s <= f.len ? deckHeight(b, x, z, (u, v) => terrain.street(u, v)) : terrain.street(x, z); };
      const ground = (s: number, o: number) => { const [x, z] = f.at(s, o); return out(x, z) ? 1 : terrain.ground(x, z); };
      const q: Make = { f, b, far, near, stone, t: terrain, y, ground, half }; MODELS[span.id](q);
      // The boardwalk beside a carriageway: as wide as the map has it.
      if (!span.whole && b.m['15']) {
        const o: P2[] = [], walk = new Kit(); for (let i = 0; i < b.m['15'].length; i += 2) { const [s, v] = f.local(b.m['15'][i], b.m['15'][i + 1]); if (s > 2 && s < f.len - 2) o.push([s, v]); }
        if (o.length) {
          // The strip runs a little askew to the bridge: each of its edges is a line of its own, or boards would lie on the asphalt.
          const v = o.map((r) => r[1]), mid = (Math.min(...v) + Math.max(...v)) / 2, line = (e: P2[]) => { const m = e.reduce((t, r) => t + r[0], 0) / e.length, h = e.reduce((t, r) => t + r[1], 0) / e.length, k = e.reduce((t, r) => t + (r[0] - m) * (r[1] - h), 0) / (e.reduce((t, r) => t + (r[0] - m) ** 2, 0) || 1); return (s: number) => h + k * (s - m); };
          const e0 = line(o.filter((r) => r[1] < mid)), e1 = line(o.filter((r) => r[1] >= mid)), wide = Math.min(e1(0) - e0(0), e1(f.len) - e0(f.len)); boards(walk, q, 0, f.len, wide / 2, 0.145, OLD, 4, (s) => (e0(s) + e1(s)) / 2); this.group.add(f.place(walk.mesh(steel)));
        }
      }
      for (const [kit, small] of [[far, false], [near, true]] as const) { if (kit.empty) continue; const m = kit.mesh(steel); if (span.whole) f.place(m); this.group.add(m); if (small) { m.userData.small = true; const [x, z] = f.at(f.len / 2); this.parts.push({ x, z, o: m }); } }
    }
    if (world.far && world.area === 'kuusisaari') otaniemi(new FarGround(world.far), terrain, stone, this.group, steel);
    if (stone.pos.length) { const m = new THREE.Mesh(stone.geometry(), facade); m.castShadow = m.receiveShadow = true; this.group.add(m); }
  }
  update(x: number, z: number) { for (const p of this.parts) p.o.visible = Math.hypot(p.x - x, p.z - z) < 230; }
}

/** The road bridge west to Otaniemi. The map ends at its foot, so the whole of it is seen but not ridden. */
function otaniemi(g: FarGround, t: Terrain, stone: Mesher, group: THREE.Group, steel: THREE.Material) {
  const f = new Frame([-789, 41.3], [-878.7, 63.4]), far = new Kit(), L = f.len, y0 = t.street(-789.5, 42) - 0.01, end = f.at(L + 3), y1 = Math.max(2.6, g.at(...end) || 0), W = 6.2;
  const y = (s: number) => { const k = Math.max(0, Math.min(1, s / L)); return y0 + (y1 - y0) * k + 4 * 0.75 * k * (1 - k); }, grey = C('#bdbbb3'), at = (s: number, o: number, h: number) => { const [x, z] = f.at(s, o); return [x, h, z]; }, n = 24;
  const strip = (o0: number, o1: number, c: THREE.Color, lift: number, s0 = -0.6, s1 = L + 2) => { for (let k = 0; k < n; k++) { const a = s0 + ((s1 - s0) * k) / n, b = s0 + ((s1 - s0) * (k + 1)) / n; stone.face([at(a, o0, y(a) + lift), at(b, o0, y(b) + lift), at(b, o1, y(b) + lift), at(a, o1, y(a) + lift)], c, CONCRETE); } };
  // Going west the left side (o > 0) is the south: two lanes there, the shared path in the north.
  strip(-W, -1.62, C('#94908b'), 0.125); strip(-1.62, -1.44, C('#c3bfb6'), 0.13); strip(-1.44, W - 0.5, C('#827f7c'), 0.02);
  for (let k = 0; k < n; k++) { const a = -0.6 + ((L + 2.6) * k) / n, b = -0.6 + ((L + 2.6) * (k + 1)) / n; stone.face([at(a, -1.44, y(a) + 0.13), at(b, -1.44, y(b) + 0.13), at(b, -1.44, y(b)), at(a, -1.44, y(a))], C('#aaa69d'), CONCRETE, false); }
  for (let s = 2; s < L; s += 9) stone.face([at(s, 2.2, y(s) + 0.02), at(s + 3, 2.2, y(s + 3) + 0.02), at(s + 3, 2.3, y(s + 3) + 0.02), at(s, 2.3, y(s) + 0.02)], C('#d8d8d2'), CONCRETE); strip(W - 0.5, W, grey, 0.14);
  for (const o of [-W, W]) { for (let k = 0; k < n; k++) { const a = (L * k) / n, b = (L * (k + 1)) / n; stone.face([at(a, o, y(a) + 0.18), at(b, o, y(b) + 0.18), at(b, o, y(b) - 0.75), at(a, o, y(a) - 0.75)], grey, CONCRETE, false); stone.face([at(a, o, y(a) - 0.75), at(b, o, y(b) - 0.75), at(b, o - Math.sign(o) * 1.6, y(b) - 1.15), at(a, o - Math.sign(o) * 1.6, y(a) - 1.15)], grey, CONCRETE, false); } }
  for (let k = 0; k < n; k++) { const a = (L * k) / n, b = (L * (k + 1)) / n; stone.face([at(a, -W + 1.6, y(a) - 1.15), at(b, -W + 1.6, y(b) - 1.15), at(b, W - 1.6, y(b) - 1.15), at(a, W - 1.6, y(a) - 1.15)], grey, CONCRETE, false); }
  for (const s of [L * 0.2, L * 0.4, L * 0.6, L * 0.8]) { const ring = [[-0.45, -4.4], [0.45, -4.4], [0.45, 4.4], [-0.45, 4.4]].map(([a, o]) => f.at(s + a, o)); ring.forEach((p, i) => { const w = side(p, ring[(i + 1) % 4], f.at(s, 0)); beam(stone, w, 0, w.len, -0.2, 0.001, -3, y(s) - 1.1, grey, CONCRETE); }); }
  for (const o of [-W + 0.12, W - 0.12]) { const m = Math.round((L + 6) / 2); for (let k = 0; k <= m; k++) { const a = -2 + ((L + 6) * k) / m, b = a + (L + 6) / m; far.bar([o, y(a) + 0.1, a], [o, y(a) + 1.14, a], 0.05, 0.08, ZINC); if (k < m) { far.bar([o, y(a) + 1.15, a], [o, y(b) + 1.15, b], 0.09, 0.06, ZINC, undefined, false); for (const h of [0.42, 0.66, 0.9]) far.bar([o, y(a) + h, a], [o, y(b) + h, b], 0.03, 0.04, ZINC, undefined, false); } } }
  // Half cones of set stone at both feet.
  for (const [s, d] of [[0, 1], [L, -1]] as const) { const r = 7.5, m = 14, top = y(s) - 0.9, ring = (k: number, w: number, h: number) => { const a = (k / m) * Math.PI - Math.PI / 2; return at(s + d * Math.cos(a) * w * 0.8 - d * 0.5, Math.sin(a) * (W - 0.4 + w), h); }; for (let k = 0; k < m; k++) stone.face([ring(k, 0, top), ring(k + 1, 0, top), ring(k + 1, r, -0.6), ring(k, r, -0.6)], C(['#8f8d88', '#999690', '#88857f'][k % 3]), ROCK, true); }
  group.add(f.place(far.mesh(steel)));
}
