// The German embassy on Krogiuksentie as seen from the street (photos of 2014, the city's aerial picture of 2026): stepped wings faced with large slabs of pale
// stone, white edges round planted roofs, and a front of stone piers and white gates. Everything behind the walls is only outline. Ways through its gates are in `SHUT` in tools/map/kuusisaari.py.
import * as THREE from 'three';
import { box, type Mesher } from '../buildings';
import type { Building } from '../data';
import { type Win } from '../kit';
import { pierced } from '../manor';
import { baseOf, beam, C, cap, chance, clockwise, FLAT, glass, grow, METAL, outward, type P2, type Side, side, sidesOf } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';

const STONE = '#cbbda8', WHITE = C('#eceae4'), JOINT = C('#8d8069'), FRAME = C('#c9cac6'), PLANTED = C('#6a6647'), SLAB = [STYLE.plain, TEXTURE.concrete, 0.35];
const L = 1.18, H = 0.86;

/** A wall of stone slabs, three courses to a storey, every slab a little different, with slim windows in it. */
function slabs(m: Mesher, s: Side, y0: number, y1: number, windows: Win[] = [], seed = 0) {
  const f = m.fine ?? m, holes = windows.map(([u, w, lo, hi]) => ({ u0: u - w / 2, u1: u + w / 2, y0: lo, y1: hi })), c = C(STONE), n = Math.max(1, Math.round(s.len / L)), w = s.len / n;
  pierced(m, s, y0, y1, holes, c, SLAB, 0.16);
  const quad = (o: Mesher, a: number, b: number, lo: number, hi: number, out: number, tone: THREE.Color, st: number[]) => o.quad([s.at(a, out, lo), s.at(a, out, hi), s.at(b, out, hi), s.at(b, out, lo)], [-s.dz, 0, s.dx], tone, [[a, lo, 0, 3], [a, hi, 0, 3], [b, hi, 0, 3], [b, lo, 0, 3]], st);
  const free = (a: number, b: number, lo: number, hi: number) => holes.every((h) => h.u1 < a || h.u0 > b || h.y1 < lo || h.y0 > hi);
  for (let j = 0, y = y1; y > y0 + 0.05; j++, y -= H) {
    const lo = Math.max(y0, y - H); for (const [a, b] of holes.length ? cutBy(holes, lo, s.len) : [[0, s.len]]) quad(f, a, b, lo - 0.005, lo + 0.005, 0.006, JOINT, FLAT);
    for (let i = 0; i < n; i++) {
      const a = w * i, b = a + w, r = chance(seed + i * 0.13 + 0.7, j + 3); if (!free(a, b, lo, y)) continue;
      if (r > 0.4) quad(m, a, b, lo, y, 0.004, c.clone().multiplyScalar(0.88 + 0.22 * chance(r, 5)).lerp(C('#c9a988'), 0.35 * chance(r, 9)), SLAB);
      if (i) quad(f, a - 0.004, a + 0.004, lo, y, 0.006, JOINT, FLAT);
    }
  }
  holes.forEach((h, k) => {
    glass(m, s, h.u0, h.u1, h.y0, h.y1, -0.16, h.u1 - h.u0, h.y1 - h.y0, 0.2 + ((k * 0.31 + seed) % 0.6));
    for (const u of [h.u0, h.u1 - 0.05]) beam(f, s, u, u + 0.05, -0.16, -0.09, h.y0, h.y1, FRAME, METAL); for (const y of [h.y0, h.y1 - 0.05]) beam(f, s, h.u0, h.u1, -0.16, -0.09, y, y + 0.05, FRAME, METAL);
  });
}
/** What is left of a line along the wall at height y between the windows. */
function cutBy(holes: { u0: number; u1: number; y0: number; y1: number }[], y: number, len: number) {
  const out: number[][] = []; let u = 0; for (const h of holes.filter((h) => h.y0 < y && h.y1 > y).sort((a, b) => a.u0 - b.u0)) { if (h.u0 > u) out.push([u, h.u0]); u = Math.max(u, h.u1); } if (u < len) out.push([u, len]); return out;
}
/** A white edge that stands up round a roof with stonecrop and moss on it. */
function planted(m: Mesher, ring: P2[], top: number, wide = 0.3) {
  const out = grow(ring, 0.05), inner = grow(ring, -wide), at = (r: P2[], k: number, y: number) => [r[k][0], y, r[k][1]];
  cap(m, ring, top - 0.24, PLANTED);
  ring.forEach((_, i) => { const j = (i + 1) % ring.length; m.face([at(out, i, top), at(out, j, top), at(inner, j, top), at(inner, i, top)], WHITE, METAL); m.face([at(inner, i, top - 0.26), at(inner, i, top), at(inner, j, top), at(inner, j, top - 0.26)], WHITE, METAL, false); });
  for (const s of sidesOf(out)) m.quad([s.at(0, 0, top - 0.16), s.at(0, 0, top), s.at(s.len, 0, top), s.at(s.len, 0, top - 0.16)], [-s.dz, 0, s.dx], WHITE, [[0, 0, 0, 3], [0, 0.16, 0, 3], [s.len, 0.16, 0, 3], [s.len, 0, 0, 3]], METAL);
}
/** A lower part in front of a wing, or a box on its roof. */
function block(m: Mesher, ring: P2[], y0: number, top: number, windows = false) { const r = clockwise(ring); sidesOf(r).forEach((s, k) => slabs(m, s, y0, top, windows && s.len > 3 ? pairs(s.len, y0 + 1.1, y0 + 2.7, k) : [], k * 0.17)); planted(m, r, top); }
/** Upright windows two by two, with blank stone between. */
const pairs = (len: number, lo: number, hi: number, k: number): Win[] => { const n = Math.max(1, Math.round(len / 4.4)); return Array.from({ length: n }, (_, i) => (len / n) * (i + 0.5)).filter((_, i) => n < 2 || chance(0.37 + k * 0.11, i) > 0.22).flatMap((u): Win[] => [[u - 0.42, 0.52, lo, hi], [u + 0.42, 0.52, lo, hi]]); };

const square = (x: number, z: number, ux: number, uz: number, l: number, w: number): P2[] => [[-l, -w], [l, -w], [l, w], [-l, w]].map(([s, t]) => [x + ux * s - uz * t, z + uz * s + ux * t]);

export function embassy(m: Mesher, b: Building, t: Terrain) {
  const ring = outward(b), y = baseOf(ring, t), low = Math.min(...ring.map(([x, z]) => t.ground(x, z))), top = y + b.h, north = b.p[0][1] < -570;
  sidesOf(ring).forEach((s, k) => { const wide = s.len > 3.2; slabs(m, s, low - 0.6, top, wide ? [...pairs(s.len, y + 1.0, y + 2.7, k), ...pairs(s.len, y + 4.3, y + 6.1, k)] : [], k * 0.13); });
  planted(m, ring, top + 0.02, 0.42);
  // Rooms with glass on one side that stand on the roof, and raised squares.
  const light = (x: number, z: number, a: number, l: number, w: number) => { const ux = Math.cos(a), uz = Math.sin(a); box(m, x, z, ux, uz, l, w, top - 0.3, top + 0.55, WHITE, 0.3, STYLE.metal); for (let k = 0; k < 6; k++) { const s = (-1 + (k + 0.5) / 3) * l * 0.92; box(m, x + ux * s, z + uz * s, ux, uz, l * 0.13, w * 0.8, top + 0.55, top + 0.6, C('#4f5e66'), 0.3, STYLE.metal); } };
  if (north) {
    block(m, square(636, -557, 0.885, 0.466, 3.9, 3.4).map(([x, z]): P2 => [x, z]), top - 0.3, top + 1.5); block(m, square(622, -549.7, 0.885, -0.466, 2.9, 3.6), top - 0.3, top + 1.5); light(619, -563.8, 1.09, 2.4, 0.8); light(646.3, -557.4, -0.45, 2.6, 0.8);
    // The entrance: a lower block, and a white slab on posts over the door.
    const y0 = Math.min(t.ground(611, -544), t.ground(616, -549)) - 0.4; block(m, [[610.4, -544.1], [612.8, -545.4], [611.9, -547.4], [616.5, -550], [619.8, -543.5], [617, -542], [616, -538.5], [613.3, -538.2]], y0, y + 3.7);
    const s = side([610.4, -544.1], [612.8, -545.4], [614, -541]), g = t.ground(609.5, -546); beam(m, s, -1.5, 5, 0.3, 4.2, g + 2.9, g + 3.15, WHITE, METAL); for (const u of [-1.3, 4.8]) beam(m, s, u - 0.07, u + 0.07, 3.9, 4.04, g - 0.2, g + 2.9, WHITE, METAL);
  } else { light(620.4, -529.4, -0.53, 2.4, 1); light(629.3, -529, 1.0, 2.3, 0.8); }
}
/** The two low stone buildings on the line of the street. */
export function embassyGate(m: Mesher, b: Building, t: Terrain) {
  const ring = outward(b), g = ring.map(([x, z]) => t.ground(x, z)), top = Math.max(...g) + b.h; sidesOf(ring).forEach((s, k) => slabs(m, s, Math.min(...g) - 0.5, top, [], k * 0.19)); planted(m, ring, top, 0.24);
}

/** From north-east to south-west along the street: the wall, a gate, a pier, the gate for people with the sign, a pier, a gate, the wall. */
const A: P2 = [591.73, -567.26], B: P2 = [588.4, -563.94], D: P2 = [586.8, -562.36], E: P2 = [583.47, -559.04];
const WALLS: P2[][] = [[A, [593.02, -568.57], [592.3, -569.5]], [[599.94, -576.13], [603.04, -587.71]], [E, [582.41, -557.96], [579.99, -560.29], [578.71, -561.51], [568.92, -551.24], [561.96, -544.22]]];
const COURT: P2[] = [[586.52, -562.09], [599.41, -549.21]], POSTS: P2[] = [[599.41, -549.21], [612.24, -555.99]];
export const embassyLines = (): P2[][] => [...WALLS, [A, E], COURT, POSTS];
const HIGH = 2.35;

export function embassyFront(m: Mesher, t: Terrain) {
  const f = m.fine ?? m, inside: P2 = [597, -557];
  const thick = (a: P2, b: P2, h: number, w: number, c?: THREE.Color) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6)), l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    for (let k = 0; k < n; k++) {
      const p = (s: number): P2 => [a[0] + ux * s, a[1] + uz * s], p0 = p((l * k) / n), p1 = p((l * (k + 1)) / n), g = [p0, p1].map(([x, z]) => t.ground(x, z)), top = Math.max(...g) + h, r = clockwise([[p0[0] - uz * w, p0[1] + ux * w], [p1[0] - uz * w, p1[1] + ux * w], [p1[0] + uz * w, p1[1] - ux * w], [p0[0] + uz * w, p0[1] - ux * w]]);
      if (c) box(m, (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, ux, uz, l / n / 2, w, Math.min(...g) - 0.4, top, c, 0.3, STYLE.plain, TEXTURE.render); else for (const s of sidesOf(r)) slabs(m, s, Math.min(...g) - 0.4, top, [], k * 0.21 + s.len);
      box(m, (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, ux, uz, l / n / 2 + 0.03, w + 0.03, top, top + 0.06, C('#a79c88'), 0.3, STYLE.plain, TEXTURE.concrete);
    }
  };
  for (const line of WALLS) for (let i = 1; i < line.length; i++) thick(line[i - 1], line[i], HIGH, 0.2);
  thick(COURT[0], COURT[1], 0.95, 0.15, C('#e4e0d6'));
  const pier = ([x, z]: P2) => { const g = t.ground(x, z), l = Math.hypot(E[0] - A[0], E[1] - A[1]), ux = (E[0] - A[0]) / l, uz = (E[1] - A[1]) / l; for (const s of sidesOf(square(x, z, ux, uz, 0.32, 0.32))) slabs(m, s, g - 0.4, g + HIGH + 0.05, [], x); box(m, x, z, ux, uz, 0.35, 0.35, g + HIGH + 0.05, g + HIGH + 0.11, C('#a79c88'), 0.3); box(m, x, z, ux, uz, 0.34, 0.34, g - 0.3, g + 0.16, C('#6d6b64'), 0.3); };
  pier(B); pier(D);
  // Gates of white bars that reach a hand over their upper rail.
  const gate = (a: P2, b: P2, r0: number, r1: number) => {
    const s = side(a, b, inside), g = Math.max(t.street(...a), t.street(...b)) + 0.07, u0 = r0, u1 = s.len - r1;
    for (const [lo, hi] of [[0, 0.12], [1.72, 1.84]]) beam(m, s, u0, u1, -0.04, 0.03, g + lo, g + hi, WHITE, METAL);
    for (const u of [u0, u1 - 0.09]) beam(m, s, u, u + 0.09, -0.05, 0.04, g, g + 1.9, WHITE, METAL);
    const n = Math.round((u1 - u0) / 0.135); for (let k = 1; k < n; k++) { const u = u0 + ((u1 - u0) * k) / n; beam(m, s, u - 0.019, u + 0.019, 0.03, 0.065, g + 0.02, g + 2.06, WHITE, METAL); }
    return { s, g, u0, u1 };
  };
  gate(A, B, 0.05, 0.32); gate(D, E, 0.32, 0.05); const mid = gate(B, D, 0.32, 0.32);
  beam(m, mid.s, (mid.u0 + mid.u1) / 2 + 0.12, (mid.u0 + mid.u1) / 2 + 0.2, -0.05, 0.07, mid.g, mid.g + 2.0, WHITE, METAL);
  // The sign: an upright oval, yellow, with a black eagle.
  const disc = (rx: number, ry: number, o: number, c: THREE.Color) => { const u = mid.u0 + 0.52, y = mid.g + 1.68; m.face(Array.from({ length: 28 }, (_, k) => { const a = (-k / 28) * Math.PI * 2; return mid.s.at(u + Math.cos(a) * rx, o, y + Math.sin(a) * ry); }), c, METAL, false); };
  disc(0.33, 0.44, 0.085, C('#15130f')); disc(0.315, 0.425, 0.088, C('#e0a91c')); disc(0.225, 0.325, 0.091, C('#15130f')); disc(0.215, 0.315, 0.094, C('#e0a91c'));
  const EAGLE: number[][][] = [[[-0.045, 0.10], [0.045, 0.10], [0.06, -0.05], [0, -0.13], [-0.06, -0.05]], [[-0.03, 0.09], [0.03, 0.09], [0.035, 0.18], [-0.055, 0.165]], [[0, -0.10], [0.06, -0.21], [0, -0.25], [-0.06, -0.21]], ...[-1, 1].flatMap((k) => [0, 1, 2, 3].map((j) => [[k * 0.04, 0.10 - j * 0.02], [k * (0.10 + 0.012 * j), 0.17 - j * 0.03], [k * (0.165 - 0.012 * j), 0.05 - j * 0.055], [k * (0.13 - 0.014 * j), 0.03 - j * 0.05], [k * 0.05, 0.02 - j * 0.03]])), ...[-1, 1].map((k) => [[k * 0.03, -0.06], [k * 0.11, -0.15], [k * 0.09, -0.19], [k * 0.02, -0.11]])];
  for (const p of EAGLE) m.face(p.map(([u, y]) => mid.s.at(mid.u0 + 0.52 + u, 0.098, mid.g + 1.68 + y)), C('#15130f'), METAL, false);
  // White posts that carry climbers at the far side of the court, flagpoles and a lamp like a plate on a stem.
  const posts = side(POSTS[0], POSTS[1], [600, -560]); for (let u = 0.3; u < posts.len; u += 1.9) for (const o of [-0.2, 1.5]) { const [x, , z] = posts.at(u, o, 0), g = t.ground(x, z); box(m, x, z, posts.dx, posts.dz, 0.05, 0.05, g - 0.3, g + 2.5, WHITE, 0.3, STYLE.metal); }
  { const y = t.ground(606, -553) + 2.5; for (const o of [-0.2, 1.5]) beam(m, posts, 0, posts.len, o - 0.05, o + 0.05, y, y + 0.12, WHITE, METAL); for (let u = 0.2; u < posts.len; u += 0.6) beam(f, posts, u - 0.025, u + 0.025, -0.45, 1.75, y + 0.12, y + 0.2, WHITE, METAL); }
  for (const [x, z, bands] of [[581.6, -556.4, ['#1f3f8f', '#1f3f8f', '#1f3f8f']], [579.7, -554.4, ['#1b1b1b', '#b3202a', '#e0b01e']]] as const) {
    const g = t.ground(x, z), u = 0.707; box(m, x, z, 1, 0, 0.055, 0.055, g - 0.4, g + 9.5, WHITE, 0.3, STYLE.metal); box(m, x, z, 1, 0, 0.09, 0.09, g + 9.5, g + 9.6, C('#c9cac6'), 0.3, STYLE.metal);
    // Cloth that hangs in folds on a still day.
    const fold = (k: number, h: number): number[] => [x + u * (0.06 + 0.13 * k) + 0.05 * Math.sin(k * 2.6 + h), 0, z - u * (0.06 + 0.13 * k) + 0.05 * Math.sin(k * 2.6 + h)];
    for (let k = 0; k < 4; k++) bands.forEach((c, j) => { const y1 = g + 9.35 - 0.62 * j - 0.16 * k, y0 = y1 - 0.62, p = fold(k, j), q = fold(k + 1, j); m.face([[p[0], y0, p[2]], [p[0], y1, p[2]], [q[0], y1 - 0.16, q[2]], [q[0], y0 - 0.16, q[2]]], C(c), FLAT, false); });
  }
  { const [x, z] = [595.5, -559.5], g = t.ground(x, z); box(m, x, z, 1, 0, 0.045, 0.045, g - 0.2, g + 3.3, WHITE, 0.3, STYLE.metal); for (const [r, y0, y1] of [[0.42, 3.42, 3.47], [0.28, 3.47, 3.54], [0.13, 3.3, 3.42]]) for (let k = 0; k < 2; k++) box(m, x, z, Math.cos(k * 0.785), Math.sin(k * 0.785), r * 0.92, r * 0.92, g + y0, g + y1, C(r === 0.13 ? '#f3ecd8' : '#dcdcd6'), 0.3, STYLE.metal, r === 0.13 ? 1 : 0); }
}
