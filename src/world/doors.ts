// Ways into ordinary buildings: doors of blocks of flats with their canopies, house and shed doors, windows of stairs.
import * as THREE from 'three';
import type { Mesher } from './buildings';
import { beam, C, glass, METAL, railing, type Side } from './shapes';
import { STYLE, TEXTURE } from './styles';

/** `seed` picks colours and details; `wall` is the colour of the house. */
export interface Way { kind: 'stair' | 'shop' | 'house' | 'shed'; era: number; seed: number; wall: THREE.Color; /** Paint of the windows. */ frame?: THREE.Color; /** Height where the wall meets the roof. */ eave: number }
/** Joinery by age: oak, varnished pine, aluminium, dark steel. */
const FRAMES = ['#4a2f1e', '#6b4329', '#85898b', '#2b2f31'], LEAVES = ['#5b3a26', '#3c4f45', '#6e2f26', '#d2cfc6', '#4a4f55'];
const BOARDS = [STYLE.plain, TEXTURE.wood, 0.3], STONE = [STYLE.plain, TEXTURE.concrete, 0.4], CONCRETE = C('#a39f96'), HANDLE = C('#b4b8ba'), WHITE = C('#d8d5cb');
/** A lamp: glows when windows are lit. */
const LAMP = [STYLE.metal, 1, 0.2], SHADE = C('#d9d4c4');
const frac = (v: number) => v - Math.floor(v);

/** The sides, head and sill of an opening cut through a wall. */
export function reveal(m: Mesher, s: Side, y0: number, y1: number, deep: number, c: THREE.Color, seed: number) {
  const e = [[0, y0], [0, y1], [s.len, y1], [s.len, y0]];
  e.forEach(([u, y], i) => { const [v, w] = e[(i + 1) % 4]; m.face([s.at(u, 0, y), s.at(v, 0, w), s.at(v, -deep, w), s.at(u, -deep, y)], c, [STYLE.plain, 0, seed], false); });
}

export function stairWindow(m: Mesher, s: Side, y0: number, y1: number, { era, seed, frame: paint }: Way, floor: number) {
  const f = m.fine ?? m;
  const L = s.len, o = -0.19, frame = paint ?? (era === 0 ? WHITE : C(FRAMES[era]).lerp(WHITE, era === 1 ? 0.7 : 0)), rows = era >= 2 ? Math.max(1, Math.round((y1 - y0) / (floor / 2))) : era === 0 ? 2 : 1, across = 2;
  glass(m, s, 0, L, y0, y1, o, L, Math.min(floor, y1 - y0), seed);
  for (const u of [0, L - 0.07]) beam(f, s, u, u + 0.07, o, o + 0.07, y0, y1, frame, METAL);
  for (let i = 1; i < across; i++) beam(f, s, (L * i) / across - 0.03, (L * i) / across + 0.03, o, o + 0.06, y0, y1, frame, METAL);
  for (let i = 0; i <= rows; i++) { const y = y0 + 0.035 + ((y1 - y0 - 0.07) * i) / rows; beam(f, s, 0.07, L - 0.07, o, o + 0.065, y - 0.035, y + 0.035, frame, METAL); }
  beam(f, s, -0.05, L + 0.05, -0.1, 0.06, y0 - 0.03, y0 + 0.012, C('#6d7274'), METAL);
}

/** What fills a door opening from `y0` to `y1`, and what stands round it. `ground` is the height just outside. */
export function doorway(m: Mesher, s: Side, y0: number, y1: number, ground: number, { kind, era, seed, wall, eave }: Way) {
  const f = m.fine ?? m;
  const L = s.len;
  if (kind === 'stair' || kind === 'shop') {
    const o = -0.28, tone = C(FRAMES[kind === 'shop' ? Math.max(era, 2) : era]), leaf = kind === 'shop' ? L / 2 : Math.min(L, 1.02), old = era < 2 && kind === 'stair', style = old ? BOARDS : METAL;
    glass(m, s, 0, L, y0, y1, o, L, y1 - y0, seed);
    for (const u of [0, L - 0.07]) beam(f, s, u, u + 0.07, o, o + 0.08, y0, y1, tone, style);
    beam(f, s, 0.07, L - 0.07, o, o + 0.08, y1 - 0.08, y1, tone, style); beam(f, s, 0.07, L - 0.07, o, o + 0.075, y0 + 2.06, y0 + 2.12, tone, style);
    if (leaf < L - 0.2) beam(f, s, leaf, leaf + 0.07, o, o + 0.08, y0, y1 - 0.08, tone, style);
    for (const [a, b] of kind === 'shop' ? [[0.07, leaf], [leaf + 0.07, L - 0.07]] : [[0.07, leaf]]) {
      // Stiles and a kick plate; old doors are boarded to waist height.
      for (const u of [a, b - 0.1]) beam(f, s, u + 0.004, u + 0.096, o, o + 0.055, y0 + 0.01, y0 + 2.05, tone, style);
      beam(f, s, a + 0.1, b - 0.1, o, o + 0.045, y0 + 0.01, y0 + (old ? 0.85 : 0.26), tone, style);
      const h = kind === 'shop' && a < leaf - 0.5 ? b - 0.06 : kind === 'shop' ? a + 0.06 : b - 0.06; beam(f, s, h - 0.014, h + 0.014, o + 0.09, o + 0.118, y0 + 0.85, y0 + 1.45, HANDLE, METAL);
      for (const y of [0.9, 1.4]) beam(f, s, h - 0.01, h + 0.01, o + 0.04, o + 0.09, y0 + y - 0.01, y0 + y + 0.01, HANDLE, METAL);
    }
    // A surround, a step, an entry phone, and a slab overhead with a lamp under it.
    const round = era === 0 ? CONCRETE : era === 1 ? C('#8b857b') : tone, k = era < 2 ? 0.14 : 0.06, stuff = era < 2 ? STONE : METAL;
    for (const u of [-k, L]) beam(f, s, u, u + k, 0, 0.06, ground - 0.3, y1 + k, round, stuff);
    beam(f, s, 0, L, 0, 0.06, y1, y1 + k, round, stuff);
    beam(f, s, -0.3, L + 0.3, -0.28, 1.15, ground - 0.5, y0, CONCRETE, STONE); beam(f, s, 0.12, leaf - 0.05, 0.1, 0.7, y0 - 0.01, y0 + 0.012, C('#2b2d2e'), METAL);
    if (kind === 'stair') beam(f, s, L + k + 0.14, L + k + 0.28, 0, 0.035, y0 + 1.2, y0 + 1.52, C('#5a5f62'), METAL);
    const top = y1 + 0.2, thick = era >= 2 ? 0.09 : 0.14, far = era === 0 ? 0.95 : 1.25, side = era === 0 ? 0.3 : 0.45;
    beam(f, s, -side, L + side, 0, far, top, top + thick, era >= 2 ? tone : C('#b2aea4').lerp(wall, 0.2), era >= 2 ? METAL : STONE); beam(f, s, -side - 0.02, L + side + 0.02, 0, far + 0.02, top + thick, top + thick + 0.03, C('#565b5d'), METAL);
    beam(f, s, L / 2 - 0.13, L / 2 + 0.13, 0.42, 0.68, top - 0.055, top + 0.01, SHADE, LAMP);
    return;
  }
  const shed = kind === 'shed', o = -0.08, c = shed ? wall.clone().lerp(C(frac(seed * 7) < 0.5 ? '#3a3a38' : '#cfccc2'), 0.55) : C(LEAVES[Math.floor(frac(seed * 13) * LEAVES.length)]), trim = shed && frac(seed * 5) < 0.4 ? wall.clone().multiplyScalar(0.7) : WHITE, two = L > 1.4;
  for (const [a, b] of two ? [[0, L / 2 - 0.004], [L / 2 + 0.004, L]] : [[0, L]]) {
    beam(f, s, a, b, o - 0.02, o + 0.03, y0 + 0.015, y1, c, BOARDS);
    if (shed) for (const y of [y0 + 0.25, y1 - 0.3]) beam(f, s, two && a > 0 ? b - 0.5 : a, two && a > 0 ? b : a + 0.5, o + 0.03, o + 0.037, y, y + 0.045, C('#2f3132'), METAL);
    const h = two && a > 0 ? a + 0.07 : b - 0.08; beam(f, s, h - 0.012, h + 0.012, o + 0.03, o + 0.075, y0 + 0.98, y0 + 1.12, shed ? C('#2f3132') : HANDLE, METAL);
  }
  if (!shed && frac(seed * 17) < 0.6) {
    // A pane in the upper half.
    const [a, b, p, q] = [L * 0.22, L * 0.78, y0 + 1.15, y1 - 0.2]; glass(m, s, a, b, p, q, o + 0.034, b - a, q - p, seed);
    for (const u of [a - 0.03, b]) beam(f, s, u, u + 0.03, o + 0.02, o + 0.045, p - 0.03, q + 0.03, WHITE, METAL); for (const y of [p - 0.03, q]) beam(f, s, a, b, o + 0.02, o + 0.045, y, y + 0.03, WHITE, METAL);
  }
  for (const u of [-0.1, L]) beam(f, s, u, u + 0.1, 0, 0.065, y0 - 0.02, y1 + 0.1, trim, BOARDS); beam(f, s, -0.1, L + 0.1, 0, 0.07, y1, y1 + 0.1, trim, BOARDS);
  if (shed) { beam(f, s, -0.1, L + 0.1, -0.1, 0.35, ground - 0.4, y0, CONCRETE, STONE); return; }
  // Steps down to the ground, a lamp by the door and a small roof.
  const n = Math.max(1, Math.ceil((y0 - ground) / 0.19)), rise = (y0 - ground) / n;
  for (let i = 0; i < n; i++) beam(f, s, -0.25, L + 0.25, -0.08, 0.85 + i * 0.3, ground - 0.5, y0 - rise * i, CONCRETE, STONE);
  if (n > 3) railing(f, s.at(-0.2, 0.1, y0), s.at(-0.2, 0.8, y0), 0.95); if (n > 3) railing(f, s.at(-0.2, 0.8, y0), s.at(-0.2, 0.72 + n * 0.3, ground + 0.1), 0.95);
  beam(f, s, L + 0.22, L + 0.32, 0, 0.1, y0 + 1.75, y0 + 1.95, SHADE, LAMP);
  if (frac(seed * 29) < 0.6 && y1 + 0.5 < eave) {
    const a = -0.3, b = L + 0.3, h = y1 + 0.42, l = y1 + 0.18, p = (u: number, out: number, y: number) => s.at(u, out, y);
    f.face([p(a, -0.02, h), p(b, -0.02, h), p(b, 0.95, l), p(a, 0.95, l)], C('#3f4346'), [STYLE.sheet, 0, 0.3], true, [[0, 1], [b - a, 1], [b - a, 0], [0, 0]]);
    f.face([p(a, -0.02, h - 0.07), p(b, -0.02, h - 0.07), p(b, 0.95, l - 0.07), p(a, 0.95, l - 0.07)], trim, BOARDS, false); beam(f, s, a, b, 0.93, 0.955, l - 0.09, l, trim, METAL);
    for (const u of [a, b]) f.face([p(u, -0.02, h), p(u, 0.95, l), p(u, 0.95, l - 0.09), p(u, -0.02, h - 0.09)], trim, METAL, false);
    for (const u of [a + 0.04, b - 0.1]) f.face([p(u, 0.03, l - 0.45), p(u + 0.06, 0.03, l - 0.45), p(u + 0.06, 0.7, l - 0.06), p(u, 0.7, l - 0.06)], trim, BOARDS, false);
  }
}
