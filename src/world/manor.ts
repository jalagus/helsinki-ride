// Lauttasaari manor of 1837 on its walled terrace, the red villa of 1791 beside it, and the garden between them.
// The ground, the outlines and the steps come from tools/map/manor.py; positions here must match it.
import * as THREE from 'three';
import { addBuilding, box, type Mesher } from './buildings';
import type { Building } from './data';
import { beam, C, cap, clockwise, FLAT, flight, glass, lump, METAL, type P2, retain, type Side, side, sidesOf, STEEL, walls } from './shapes';
import { STYLE, TEXTURE } from './styles';
import type { Terrain } from './terrain';

const CREAM = C('#e2d8be'), TRIM = C('#e3ddcb'), ROOF = C('#4a4f55'), FLUE = C('#1d1f21'), WALLSTONE = C('#644840'), GRANITE = C('#8a6f63'), FIELDSTONE = C('#80746a'), RED = C('#6e1f19'), WHITE = C('#e4e1d8'), DARK = C('#2c2e30'), OAK = C('#7a4a26');
const RENDER = [STYLE.plain, TEXTURE.plaster, 0.3], BOARDS = [STYLE.plain, TEXTURE.wood, 0.3], STONE = [STYLE.plain, TEXTURE.rock, 0.4], SHEET = [STYLE.sheet, 0, 0.2];

export interface Hole { u0: number; u1: number; y0: number; y1: number; /** Depth of the opening, if not the usual one. */ deep?: number }
const hole = (u: number, w: number, y0: number, y1: number): Hole => ({ u0: u - w / 2, u1: u + w / 2, y0, y1 });

/** A wall with openings cut through it, each with its reveal. */
export function pierced(m: Mesher, s: Side, y0: number, y1: number, holes: Hole[], c: THREE.Color, style: number[], deep: number) {
  const cuts = [...new Set([0, s.len, ...holes.flatMap((h) => [h.u0, h.u1])])].sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    const [a, b] = [cuts[i - 1], cuts[i]], over = holes.filter((h) => h.u0 < b - 1e-6 && h.u1 > a + 1e-6).sort((p, q) => p.y0 - q.y0);
    let y = y0;
    for (const end of [...over, { y0: y1, y1 }]) {
      if (end.y0 > y) m.quad([s.at(a, 0, y), s.at(a, 0, end.y0), s.at(b, 0, end.y0), s.at(b, 0, y)], [-s.dz, 0, s.dx], c, [[a, y - y0, 0, 3], [a, end.y0 - y0, 0, 3], [b, end.y0 - y0, 0, 3], [b, y - y0, 0, 3]], style);
      y = end.y1;
    }
  }
  for (const h of holes) {
    const e = [[h.u0, h.y0], [h.u0, h.y1], [h.u1, h.y1], [h.u1, h.y0]];
    e.forEach(([u, y], i) => { const [v, w] = e[(i + 1) % 4]; m.face([s.at(u, 0, y), s.at(v, 0, w), s.at(v, -(h.deep ?? deep), w), s.at(u, -(h.deep ?? deep), y)], c, [STYLE.plain, 0, 0.2], false); });
  }
}

/** Glass in a frame with a middle post and a cross bar, set back in its opening. */
function casement(m: Mesher, s: Side, h: Hole, frame: THREE.Color, deep: number, seed: number) {
  const o = -deep, w = 0.075, mid = (h.u0 + h.u1) / 2, bar = h.y0 + (h.y1 - h.y0) * 0.68;
  glass(m, s, h.u0, h.u1, h.y0, h.y1, o, h.u1 - h.u0, h.y1 - h.y0, seed);
  for (const u of [h.u0, h.u1 - w]) beam(m, s, u, u + w, o, o + 0.07, h.y0, h.y1, frame);
  for (const y of [h.y0, h.y1 - w]) beam(m, s, h.u0, h.u1, o, o + 0.07, y, y + w, frame);
  beam(m, s, mid - 0.045, mid + 0.045, o, o + 0.08, h.y0, h.y1, frame); beam(m, s, h.u0, h.u1, o, o + 0.075, bar, bar + 0.07, frame);
}

/** Boards round an opening. */
function casing(m: Mesher, s: Side, h: Hole, w: number, o: number, c: THREE.Color) {
  for (const u of [h.u0 - w, h.u1]) beam(m, s, u, u + w, 0, o, h.y0 - w, h.y1 + w, c);
  for (const y of [h.y0 - w, h.y1]) beam(m, s, h.u0, h.u1, 0, o, y, y + w, c);
}

/** A shape cut from a board and laid on the wall: corners clockwise as seen from outside, as metres along and up. */
function cutout(m: Mesher, s: Side, p: number[][], o0: number, o1: number, c: THREE.Color, style = FLAT) {
  const foot = Math.min(...p.map((q) => q[1])) - 0.5;
  m.face(p.map(([u, y]) => s.at(u, o1, y)), c, style, false, p.map(([u, y]) => [u, y - foot]));
  p.forEach(([u, y], i) => { const [v, w] = p[(i + 1) % p.length]; m.face([s.at(u, o0, y), s.at(v, o0, w), s.at(v, o1, w), s.at(u, o1, y)], c, style, false, [[0, y - foot], [0, w - foot], [o1 - o0, w - foot], [o1 - o0, y - foot]]); });
}
const arch = (u: number, w: number, y0: number, spring: number, rise: number) => [[u - w / 2, y0], ...Array.from({ length: 13 }, (_, k) => { const a = Math.PI * (1 - k / 12); return [u + (Math.cos(a) * w) / 2, spring + Math.sin(a) * rise]; }), [u + w / 2, y0]];

function pediment(m: Mesher, s: Side, u: number, w: number, y: number, rise: number, o: number) {
  const a = u - w / 2, b = u + w / 2, k = 0.13;
  beam(m, s, a, b, 0, o, y, y + k, TRIM); cutout(m, s, [[a + 0.1, y + k], [u, y + rise], [b - 0.1, y + k]], 0, o * 0.45, CREAM);
  cutout(m, s, [[a - 0.05, y + k], [a - 0.05, y + k * 2], [u, y + rise + k * 1.2], [u, y + rise]], 0, o * 1.1, TRIM); cutout(m, s, [[u, y + rise], [u, y + rise + k * 1.2], [b + 0.05, y + k * 2], [b + 0.05, y + k]], 0, o * 1.1, TRIM);
}

function column(m: Mesher, [x, , z]: number[], y0: number, y1: number, r: number, c: THREE.Color) {
  const n = 14, p = (k: number, q: number, y: number) => [x + Math.cos((k / n) * Math.PI * 2) * q, y, z + Math.sin((k / n) * Math.PI * 2) * q];
  const drum = (r0: number, r1: number, a: number, b: number) => { for (let k = 0; k < n; k++) { const q = [p(k, r0, a), p(k, r1, b), p(k + 1, r1, b), p(k + 1, r0, a)], nx = Math.cos(((k + 0.5) / n) * Math.PI * 2), nz = Math.sin(((k + 0.5) / n) * Math.PI * 2); m.quad(q, [nx, 0, nz], c, q.map((v) => [v[0], v[1], 0, 3]), FLAT); } m.face(Array.from({ length: n }, (_, k) => p(k, r1, b)), c, FLAT); };
  drum(r * 1.25, r * 1.25, y0, y0 + 0.12); drum(r, r * 0.86, y0 + 0.12, y1 - 0.16); drum(r * 1.2, r * 1.3, y1 - 0.16, y1);
}

/** Wooden slats on edge, as round the garden and the villa's balcony. */
function slats(m: Mesher, a: number[], b: number[], h: number, c: THREE.Color, rail: THREE.Color, gap = 0.14) {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), ux = (b[0] - a[0]) / l, uz = (b[2] - a[2]) / l, n = Math.round(l / gap);
  const s = side([a[0], a[2]], [b[0], b[2]], [a[0] + uz, a[2] - ux]), flip = Math.hypot(s.at(0, 0, 0)[0] - a[0], s.at(0, 0, 0)[2] - a[2]) > 0.01, y = (u: number) => { const t = flip ? 1 - u / l : u / l; return a[1] + (b[1] - a[1]) * t; };
  for (let k = 0; k < n; k++) { const u = ((k + 0.5) * l) / n; beam(m, s, u - gap * 0.33, u + gap * 0.33, -0.012, 0.012, y(u) + 0.06, y(u) + h - 0.04, c, BOARDS); }
  const parts = Math.max(1, Math.round(l / 2));
  for (let k = 0; k < parts; k++) { const u0 = (l * k) / parts, u1 = (l * (k + 1)) / parts, v = Math.max(y(u0), y(u1)); for (const q of [0.12, h - 0.06]) beam(m, s, u0, u1, -0.045, 0.045, v + q, v + q + 0.07, rail); }
  for (let k = 0; k <= parts; k++) { const u = (l * k) / parts; beam(m, s, u - 0.05, u + 0.05, -0.05, 0.05, y(u) - 0.2, y(u) + h + 0.03, rail); }
}

export function manor(m: Mesher, b: Building, t: Terrain) {
  const [north, west, , wingWest, wingSouth, , south, east] = b.p as P2[], y = t.ground(-4, -193.3), eave = y + 8.9, mid: P2 = [-11.6, -200.8];
  const front = side(south, east, mid), back = side(north, west, mid), ends = [side(east, north, mid), side(west, south, mid)], L = front.len, W = ends[0].len, deep = 0.17, frame = C('#595a50');
  const ring = clockwise([north, west, south, east]);
  // Cellar walls of field stone, down past the slope of the hill.
  walls(m, ring.map((p) => p), 4.6, y + 0.4, FIELDSTONE, STYLE.plain, TEXTURE.rock);

  const facade = (s: Side, up: number[], down: number[], gables: number[], w: number) => {
    const high = up.map((u) => hole(u, w, y + 4.35, y + 6.35)), low = down.map((u) => hole(u, w, y + 0.85, y + 2.4)), all = [...high, ...low];
    pierced(m, s, y + 0.4, eave, all, CREAM, RENDER, deep);
    all.forEach((h, k) => { casement(m, s, h, frame, deep, 0.13 + ((k * 0.37) % 0.8)); beam(m, s, h.u0 - 0.06, h.u1 + 0.06, 0, 0.07, h.y0 - 0.07, h.y0, TRIM); });
    for (const k of gables) { casing(m, s, high[k], 0.16, 0.05, TRIM); pediment(m, s, up[k], w + 0.95, y + 6.95, 0.42, 0.2); }
    // Bands between the floors and the cornice under the eaves.
    beam(m, s, -0.09, s.len + 0.09, 0, 0.09, y + 3.12, y + 3.42, TRIM); beam(m, s, -0.14, s.len + 0.14, 0, 0.14, y + 3.42, y + 3.5, TRIM); beam(m, s, -0.07, s.len + 0.07, 0, 0.07, y + 4.14, y + 4.27, TRIM);
    beam(m, s, -0.08, s.len + 0.08, 0, 0.08, eave - 0.85, eave - 0.72, TRIM); beam(m, s, -0.12, s.len + 0.12, 0, 0.12, eave - 0.42, eave - 0.24, TRIM); beam(m, s, -0.3, s.len + 0.3, 0, 0.3, eave - 0.24, eave - 0.12, TRIM); beam(m, s, -0.52, s.len + 0.52, 0, 0.52, eave - 0.12, eave + 0.02, TRIM);
    for (const u of [0.18, s.len - 0.18]) beam(m, s, u - 0.05, u + 0.05, 0.09, 0.19, y - 0.2, eave - 0.2, C('#8f9189'), METAL);
  };
  const c = L / 2;
  facade(front, [1.8, 4.45, 7, c - 1.3, c + 1.3, L - 7, L - 4.45, L - 1.8], [1.8, 4.45, 7, L - 7, L - 4.45, L - 1.8], [1, 6], 1.15);
  facade(back, [2.2, 6.3, c, L - 6.3, L - 2.2], [2.2, 6.3, L - 6.3, L - 2.2], [2], 1.2);
  facade(ends[0], [2.6, W / 2, W - 2.6], [2.6, W / 2, W - 2.6], [0, 1, 2], 1.15);
  facade(ends[1], [W - 1.6], [W - 1.6], [0], 1.15);

  // The porch: four pairs of round columns under a balcony, an arched oak door with an arched window on each side.
  pediment(m, front, c, 4.9, y + 6.85, 0.95, 0.3); beam(m, front, c - 2.2, c + 2.2, 0, 0.12, y + 6.55, y + 6.85, TRIM);
  beam(m, front, c - 2.8, c + 2.8, 0, 2.6, y - 0.5, y + 0.12, GRANITE, STONE);
  for (const d of [-2.5, -1.92, 1.92, 2.5]) for (const o of [2.15, 0.5]) column(m, front.at(c + d, o, 0), y + 0.12, y + 3.02, 0.2, TRIM);
  beam(m, front, c - 2.82, c + 2.82, 0, 2.45, y + 3.02, y + 3.32, TRIM); beam(m, front, c - 2.98, c + 2.98, 0, 2.6, y + 3.32, y + 3.44, TRIM);
  for (const [u0, u1, o0, o1] of [[c - 2.8, c + 2.8, 2.28, 2.44], [c - 2.8, c - 2.64, 0, 2.28], [c + 2.64, c + 2.8, 0, 2.28]]) { beam(m, front, u0, u1, o0, o1, y + 3.44, y + 4.18, CREAM, RENDER); beam(m, front, u0 - 0.05, u1 + 0.05, Math.max(0, o0 - 0.05), o1 + 0.05, y + 4.18, y + 4.28, TRIM); beam(m, front, u0 + 0.05, u1 - 0.05, o1 - 0.1, o1 - 0.07, y + 4.5, y + 4.53, STEEL, METAL); }
  cutout(m, front, arch(c, 1.75, y + 0.12, y + 1.85, 0.87), 0, 0.05, TRIM); cutout(m, front, arch(c, 1.5, y + 0.12, y + 1.85, 0.75), 0, 0.09, OAK, BOARDS);
  beam(m, front, c - 0.012, c + 0.012, 0.09, 0.1, y + 0.12, y + 2.5, DARK); for (const d of [-1, 1]) { cutout(m, front, arch(c + d * 0.37, 0.46, y + 1.35, y + 1.9, 0.3), 0.09, 0.105, C('#8d5a31'), BOARDS); beam(m, front, c + d * 0.37 - 0.22, c + d * 0.37 + 0.22, 0.09, 0.115, y + 0.35, y + 1.15, C('#8d5a31'), BOARDS); }
  for (const d of [-1, 1]) { cutout(m, front, arch(c + d * 1.7, 0.86, y + 0.75, y + 1.8, 0.42), 0, 0.05, TRIM); cutout(m, front, arch(c + d * 1.7, 0.66, y + 0.85, y + 1.8, 0.33), 0, 0.07, C('#2b2e31'), [STYLE.glazed, 0, 0.6]); beam(m, front, c + d * 1.7 - 0.02, c + d * 1.7 + 0.02, 0.07, 0.09, y + 0.85, y + 2.1, frame); }

  // The way out to the garden, under a small balcony on two columns.
  beam(m, back, c - 1.5, c + 1.5, 0, 1.35, y + 3.12, y + 3.5, TRIM); for (const [u0, u1, o0, o1] of [[c - 1.45, c + 1.45, 1.17, 1.3], [c - 1.45, c - 1.32, 0, 1.17], [c + 1.32, c + 1.45, 0, 1.17]]) beam(m, back, u0, u1, o0, o1, y + 3.5, y + 4.4, CREAM, RENDER);
  for (const d of [-1.2, 1.2]) column(m, back.at(c + d, 1.1, 0), y, y + 3.12, 0.15, TRIM);
  beam(m, back, c - 1.6, c + 1.6, 0, 1.5, y - 0.8, y + 0.1, GRANITE, STONE); beam(m, back, c - 0.62, c + 0.62, 0, 0.06, y + 0.1, y + 2.45, TRIM); beam(m, back, c - 0.5, c + 0.5, 0, 0.09, y + 0.1, y + 2.3, OAK, BOARDS);

  // Hipped sheet roof with dormers on three sides, seen over the eaves from the street.
  const O = 0.62, k = 2.5 / (W / 2 + O), roof = (o: number) => eave + 0.03 + (O - o) * k, at = (u: number, o: number, up = 0) => front.at(u, o, eave + 0.03 + Math.min(O - o, o + W + O, u + O, L + O - u) * k + up);
  const slope = W / 2 + O, tri = (p: number[][], l: number) => m.face(p, ROOF, SHEET, true, p.length > 3 ? [[0, 0], [l, 0], [l - slope, slope], [slope, slope]] : [[0, 0], [l, 0], [l / 2, slope]]);
  const [r0, r1] = [W / 2, L - W / 2];
  tri([at(-O, O), at(L + O, O), at(r1, -W / 2), at(r0, -W / 2)], L + 2 * O); tri([at(L + O, -W - O), at(-O, -W - O), at(r0, -W / 2), at(r1, -W / 2)], L + 2 * O);
  tri([at(L + O, O), at(L + O, -W - O), at(r1, -W / 2)], W + 2 * O); tri([at(-O, -W - O), at(-O, O), at(r0, -W / 2)], W + 2 * O);
  const dormer = (s: Side, u: number) => {
    const o = -1.55, h = roof(o) + 1.0, far = O - (h + 0.12 - eave - 0.03) / k, w = 0.95;
    beam(m, s, u - w, u + w, o - 0.04, o, roof(o) - 0.05, h, ROOF, METAL); glass(m, s, u - w + 0.12, u + w - 0.12, roof(o) + 0.2, h - 0.12, o + 0.02, 0.85, 0.7, 0.25);
    for (const d of [-w, w]) m.face([s.at(u + d, o, roof(o) - 0.05), s.at(u + d, o, h), s.at(u + d, far, h + 0.12)], ROOF, METAL, false);
    m.face([s.at(u - w - 0.12, o + 0.18, h), s.at(u + w + 0.12, o + 0.18, h), s.at(u + w + 0.12, far, h + 0.12), s.at(u - w - 0.12, far, h + 0.12)], ROOF, SHEET, true, [[0, 0], [2.1, 0], [2.1, 4], [0, 4]]);
    beam(m, s, u - w - 0.12, u + w + 0.12, o + 0.1, o + 0.18, h - 0.1, h, DARK, METAL);
  };
  for (const s of [front, back]) for (const u of [7.5, 10.9, 14.2]) dormer(s, u);
  dormer(ends[0], W / 2);
  const flue = (u: number, o: number, w: number, h: number) => { const p = at(u, o); box(m, p[0], p[2], front.dx, front.dz, w, 0.36, p[1] - 0.4, p[1] + h, FLUE, 0.2, STYLE.metal); box(m, p[0], p[2], front.dx, front.dz, w + 0.1, 0.46, p[1] + h, p[1] + h + 0.1, DARK, 0.2, STYLE.metal); };
  flue(16, -8, 0.7, 1.9); flue(7, -5.4, 0.6, 2.0); flue(5.1, -10.7, 0.4, 1.3); flue(9.2, -7, 0.3, 1.1);
  const ridge = at(r0, -W / 2)[1]; beam(m, front, r0 + 0.3, r1 - 0.3, -W / 2 - 0.25, -W / 2 + 0.25, ridge + 0.12, ridge + 0.17, C('#6b7075'), METAL);

  // The wing on the yard side: a two-storey middle and a lower part on each side of it.
  const out = side(wingWest, wingSouth, mid), depth = Math.hypot(b.p[2][0] - wingWest[0], b.p[2][1] - wingWest[1]);
  const part = (u0: number, u1: number, top: number, rise: number, holes: Hole[]) => {
    const p = (u: number, o: number): P2 => { const q = out.at(u, o, 0); return [q[0], q[2]]; }, r = clockwise([p(u0, 0), p(u1, 0), p(u1, -depth), p(u0, -depth)]);
    const here = holes.map((h) => ({ ...h, u0: h.u0 - u0, u1: h.u1 - u0 }));
    walls(m, r, 4.6, 6.3, FIELDSTONE, STYLE.plain, TEXTURE.rock);
    for (const s of sidesOf(r)) { const outer = Math.abs(s.dx - out.dx) + Math.abs(s.dz - out.dz) < 0.01; pierced(m, s, 6.3, top, outer ? here : [], CREAM, RENDER, deep); if (outer) for (const h of here) casement(m, s, h, frame, deep, 0.4); beam(m, s, -0.2, s.len + 0.2, 0, 0.2, top - 0.2, top, TRIM); }
    const q = (u: number, o: number, y1: number) => out.at(u, o, y1), g = 0.25, m0 = (u0 + u1) / 2;
    m.face([q(u0 - g, g, top), q(u1 + g, g, top), q(m0, -depth, top + rise)], ROOF, SHEET, true, [[0, 0], [u1 - u0, 0], [(u1 - u0) / 2, depth]]);
    m.face([q(u0 - g, -depth, top), q(u0 - g, g, top), q(m0, -depth, top + rise)], ROOF, SHEET, true, [[0, 0], [depth, 0], [depth, 2]]); m.face([q(u1 + g, g, top), q(u1 + g, -depth, top), q(m0, -depth, top + rise)], ROOF, SHEET, true, [[0, 0], [depth, 0], [0, 2]]);
  };
  part(3.1, 7.2, y + 7.1, 1, [hole(5.15, 1.1, y + 4.35, y + 6.1), hole(5.15, 1.1, y + 0.85, y + 2.3)]);
  part(0, 3.1, y + 2.5, 0.35, []); part(7.2, out.len, y + 2.5, 0.35, [hole(8.9, 1, y + 0.7, y + 1.9)]);
  beam(m, out, 1, 2, 0, 0.06, 5.75, 7.9, C('#5c5f5b'), BOARDS); { const p = out.at(4, -1.2, 0); box(m, p[0], p[2], out.dx, out.dz, 0.3, 0.3, y + 7, y + 8.6, ROOF, 0.2, STYLE.metal); }
  grounds(m, t);
}

/** The terrace walls, the steps, the pool garden and what stands in the park. */
function grounds(m: Mesher, t: Terrain) {
  const inside: P2 = [-12, -205];
  const line = (p: P2[], over: number, thick: number) => retain(m, t, p, inside, WALLSTONE, [STYLE.plain, TEXTURE.rock, 1.4], over, false, thick);
  line([[-9.9, -213.8], [-5.9, -218.6]], 0.2, 0.45); line([[-5.9, -218.6], [11, -204], [3.7, -195.9], [4, -194.1], [3.8, -192.3], [3.15, -189.95]], 0.2, 0.45); line([[0.85, -187.45], [-0.1, -186.8], [-2.1, -186], [-4.2, -186.3], [-4.7, -186.6], [-8.4, -182.8], [-12.4, -186.5], [-13.4, -187.9]], 0.2, 0.45);
  const garden: P2[] = [[-28.6, -201.15], [-31.4, -203.6], [-41.2, -212.1], [-40.5, -216.8], [-29.1, -230.2], [-19.9, -222.1]];
  line(garden, 0.1, 0.35); line([[-24.2, -197.3], [-27.2, -199.85]], 0.1, 0.35);
  // A fence of upright slats on the garden wall.
  for (let i = 1; i < garden.length; i++) {
    const s = side(garden[i - 1], garden[i], [-28, -214]), n = Math.max(1, Math.round(s.len / 4));
    for (let k = 0; k < n; k++) { const [p, q] = [(s.len * k) / n, (s.len * (k + 1)) / n].map((u) => { const v = s.at(u, -0.17, 0); return [v[0], t.side(v[0], v[2], 1) + 0.15, v[2]]; }); slats(m, p, q, 1.05, C('#6d6459'), C('#5a5249')); }
  }

  const [terrace, yard, gate, villa] = t.flights.slice(3);
  if (villa) {
    flight(m, terrace, [], C('#a08578')); flight(m, yard, [-0.85, 0.85], C('#a39d93')); flight(m, gate, [], C('#a08578')); flight(m, villa, [-0.75, 0.75]);
    // Granite blocks stepping down on both sides.
    for (const d of [-1, 1]) {
      const l = Math.hypot(terrace.b[0] - terrace.a[0], terrace.b[1] - terrace.a[1]), ux = (terrace.b[0] - terrace.a[0]) / l, uz = (terrace.b[1] - terrace.a[1]) / l;
      for (let k = 0; k < 3; k++) { const u = ((k + 0.5) * l) / 3, o = d * (terrace.w / 2 + 0.32); box(m, terrace.a[0] + ux * u - uz * o, terrace.a[1] + uz * u + ux * o, ux, uz, l / 6 + 0.04, 0.34, 5, terrace.a[2] + ((k + 1) / 3) * (terrace.b[2] - terrace.a[2]) + 0.32, GRANITE, 0.3); }
      // Two boulders and a curved iron rail at the gate on Otavantie.
      const g = Math.hypot(gate.b[0] - gate.a[0], gate.b[1] - gate.a[1]), vx = (gate.b[0] - gate.a[0]) / g, vz = (gate.b[1] - gate.a[1]) / g, o = d * (gate.w / 2 + 0.5), x = gate.a[0] + vx * (g - 0.6) - vz * o, z = gate.a[1] + vz * (g - 0.6) + vx * o, y = gate.b[2];
      const rock = (n: number, r: number): P2[] => Array.from({ length: n }, (_, k) => { const a = -(k / n) * Math.PI * 2, q = r * (0.92 + 0.12 * Math.sin(k * 2.3 + d)); return [x + Math.cos(a) * q, z + Math.sin(a) * q]; });
      const [foot, head] = [clockwise(rock(9, 0.56)), clockwise(rock(9, 0.4))];
      walls(m, foot, y - 0.8, y + 0.85, FIELDSTONE, STYLE.plain, TEXTURE.rock);
      foot.forEach((p, i) => { const j = (i + 1) % 9; m.face([[p[0], y + 0.85, p[1]], [foot[j][0], y + 0.85, foot[j][1]], [head[j][0], y + 1.08, head[j][1]], [head[i][0], y + 1.08, head[i][1]]], FIELDSTONE, STONE); });
      cap(m, head, y + 1.08, FIELDSTONE, STYLE.plain);
      for (let i = 0; i < 14; i++) { const u = (i / 14) * (g - 1.3), e = d * (gate.w / 2 + 0.12), h = 0.55 + 0.45 * (i / 14) ** 1.6, px = gate.a[0] + vx * u - vz * e, pz = gate.a[1] + vz * u + vx * e, py = gate.a[2] + (u / g) * (y - gate.a[2]); box(m, px, pz, vx, vz, 0.012, 0.012, py - 0.1, py + h, DARK, 0.2, STYLE.metal); }
    }
  }

  // The pool: a stone rim round dark water, set in a square of slabs.
  const pool: P2 = [-28.3, -214.5], y = t.ground(...pool), circle = (r: number): P2[] => Array.from({ length: 28 }, (_, k) => { const a = -(k / 28) * Math.PI * 2; return [pool[0] + Math.cos(a) * r, pool[1] + Math.sin(a) * r]; });
  lump(m, circle(1.95), y - 0.3, y + 0.05, C('#5b3a2c'), TEXTURE.render);
  const [rim, bowl] = [clockwise(circle(1.3)), clockwise(circle(1.02))];
  walls(m, rim, y - 0.2, y + 0.5, C('#a5a19a'), STYLE.plain, TEXTURE.concrete);
  rim.forEach((p, i) => { const j = (i + 1) % 28, v = (q: P2, h: number) => [q[0], y + h, q[1]]; m.face([v(p, 0.5), v(rim[j], 0.5), v(bowl[j], 0.5), v(bowl[i], 0.5)], C('#b0aca4'), FLAT); m.face([v(bowl[i], 0.5), v(bowl[j], 0.5), v(bowl[j], 0.3), v(bowl[i], 0.3)], C('#7d7a74'), FLAT, false); });
  cap(m, bowl, y + 0.38, C('#1b2a2c'), STYLE.metal);

  const bench = (x: number, z: number, a: number) => {
    const h = t.ground(x, z), ux = Math.cos(a), uz = Math.sin(a), put = (u: number, v: number, l: number, w: number, y0: number, y1: number) => box(m, x + ux * u - uz * v, z + uz * u + ux * v, ux, uz, l, w, h + y0, h + y1, WHITE, 0.2);
    put(0, 0, 0.8, 0.22, 0.42, 0.47); for (const u of [-0.7, 0.7]) { put(u, 0, 0.04, 0.2, 0, 0.42); put(u, 0.22, 0.04, 0.03, 0.42, 0.95); } for (const v of [0.58, 0.72, 0.86]) put(0, 0.23, 0.8, 0.015, v, v + 0.09);
  };
  bench(-22.5, -222.3, 0.72 + Math.PI); bench(-33.6, -208.4, 0.72);

  // Lamp posts at knee height along the paths.
  for (const [x, z] of [[5.7, -184.9], [6.9, -183.6], [3.7, -184.6], [-9.6, -230], [-12.4, -247.2], [-21.7, -256], [-14.2, -262]]) { const h = t.ground(x, z); column(m, [x, 0, z], h - 0.1, h + 0.95, 0.075, C('#3f4447')); }

  // Tables of the café by the villa, two of them under parasols.
  [[-14, -251.1], [-14.2, -248.6], [-11.4, -253.2], [-10.9, -245.6]].forEach(([x, z], k) => {
    const h = t.ground(x, z), wood = C('#3b3d3f'); box(m, x, z, 0, 1, 0.8, 0.36, h + 0.7, h + 0.75, wood, 0.2); for (const d of [-0.62, 0.62]) { box(m, x + d, z, 0, 1, 0.8, 0.13, h + 0.42, h + 0.46, wood, 0.2); box(m, x, z + d * 0.9, 1, 0, 0.7, 0.03, h + 0.36, h + 0.42, wood, 0.2); box(m, x, z + d * 0.9, 1, 0, 0.05, 0.03, h, h + 0.7, wood, 0.2); }
    if (k < 2) { column(m, [x, 0, z], h, h + 2.5, 0.025, WHITE); for (let i = 0; i < 8; i++) { const [a, c] = [i, i + 1].map((j) => { const q = (j / 8) * Math.PI * 2; return [x + Math.cos(q) * 1.35, h + 2.15, z + Math.sin(q) * 1.35]; }); m.face([[x, h + 2.65, z], a, c], C('#e9e5d8'), FLAT); } }
  });
  for (const [x, z, a] of [[-30.7, -264.2, 1.5], [-34.65, -270.45, 0.2]]) { const h = t.ground(x, z), ux = Math.cos(a), uz = Math.sin(a); for (const d of [-0.5, 0.5]) box(m, x + ux * d, z + uz * d, ux, uz, 0.03, 0.03, h - 0.1, h + 1.9, DARK, 0.2, STYLE.metal); box(m, x, z, ux, uz, 0.55, 0.03, h + 0.9, h + 1.85, C('#d8d5c8'), 0.2); }
}

/** The red villa: upright boards painted red ochre, white corners and windows, a balcony on two posts. */
export function redVilla(m: Mesher, b: Building, t: Terrain) {
  const [nw, sw, aw, as, ae, , se, ne] = b.p as P2[], mid: P2 = [-7, -260], yard = side(nw, sw, mid), lawn = side(ne, se, mid), north = side(nw, ne, mid), south = side(sw, se, mid);
  const y = t.ground(-12.6, -259.5) + 0.12, eave = y + 5.75, rise = 1.95, deep = 0.06, ring = clockwise([nw, sw, se, ne]);
  walls(m, ring, 4.8, y + 0.22, FIELDSTONE, STYLE.plain, TEXTURE.rock);
  const openings = (s: Side, y0: number, y1: number, list: Hole[], top = y1) => { pierced(m, s, y0, top, list, RED, BOARDS, deep); list.forEach((h, k) => { casing(m, s, h, 0.13, 0.045, WHITE); casement(m, s, h, WHITE, deep, 0.17 + ((k * 0.31) % 0.8)); }); };
  const up = (u: number, w = 1.15) => hole(u, w, y + 3.95, y + 5.35), low = (u: number, w = 1.15) => hole(u, w, y + 0.95, y + 2.4), L = yard.len, W = north.len;
  openings(yard, y + 0.22, eave, [up(1.9, 0.9), up(4.4), up(12.6), up(15.9), low(4.4), low(9.4), low(11.1), low(15.9)]);
  openings(lawn, y + 0.22, eave, [2, 5.4, 9, 12.6, 16].flatMap((u) => [up(u), ...(u === 9 ? [] : [low(u)])]));
  openings(north, y + 0.22, eave, [W * 0.27, W * 0.73].flatMap((u) => [up(u), low(u)])); openings(south, y + 0.22, eave, [W * 0.27, W * 0.73].map((u) => up(u)));
  const door = (s: Side, u: number, y0: number, w = 1) => { beam(m, s, u - w / 2 - 0.13, u + w / 2 + 0.13, 0, 0.05, y0, y0 + 2.28, WHITE); beam(m, s, u - w / 2, u + w / 2, 0, 0.075, y0, y0 + 2.15, C('#d6d2bd'), BOARDS); for (const [a, c] of [[0.15, 0.95], [1.1, 1.95]]) beam(m, s, u - w * 0.36, u + w * 0.36, 0.075, 0.09, y0 + a, y0 + c, C('#cbc7b1')); beam(m, s, u + w * 0.34, u + w * 0.44, 0.075, 0.13, y0 + 1, y0 + 1.04, DARK, METAL); };
  const stepUp = (s: Side, u: number) => { const p = s.at(u, 1, 0), g = t.ground(p[0], p[2]); beam(m, s, u - 0.85, u + 0.85, 0, 1.1, g - 0.5, y + 0.2, C('#a19c92'), [STYLE.plain, TEXTURE.concrete, 0.2]); beam(m, s, u - 0.85, u + 0.85, 1.1, 1.45, g - 0.5, (g + y + 0.2) / 2, C('#a19c92'), [STYLE.plain, TEXTURE.concrete, 0.2]); };
  door(yard, 7.6, y + 0.12, 1.05); door(yard, 1.9, y + 0.2); stepUp(yard, 1.9); beam(m, yard, 1, 2.8, 0, 1, y + 2.55, y + 2.65, ROOF, METAL); door(lawn, 9, y + 0.2); stepUp(lawn, 9); beam(m, lawn, 8.1, 9.9, 0, 1, y + 2.6, y + 2.7, ROOF, METAL);

  // The balcony over the way in.
  const [p0, p1, out] = [6.1, 12.1, 1.7];
  beam(m, yard, p0, p1, 0, out, y - 0.4, y + 0.1, C('#a19c92'), [STYLE.plain, TEXTURE.concrete, 0.2]); beam(m, yard, p0 - 0.1, p1 + 0.1, 0, out + 0.1, y + 2.75, y + 3, RED, BOARDS); beam(m, yard, p0 - 0.2, p1 + 0.2, 0, out + 0.2, y + 3, y + 3.08, DARK, METAL);
  for (const u of [p0 + 0.15, p1 - 0.15]) column(m, yard.at(u, out - 0.15, 0), y + 0.1, y + 2.75, 0.14, WHITE);
  const rail: [number, number][] = [[p0 + 0.3, 0.1], [p0 + 0.3, out - 0.1], [p1 - 0.3, out - 0.1], [p1 - 0.3, 0.1]];
  for (let i = 1; i < 4; i++) slats(m, yard.at(...rail[i - 1], y + 3.08), yard.at(...rail[i], y + 3.08), 0.98, RED, WHITE, 0.13);
  for (const u of [7.6, 10.6]) door(yard, u, y + 3.1, 0.9);

  // Corner boards, gables, roof with a gangway on its ridge, chimneys, and the ladder up to it.
  for (const s of [yard, lawn, north, south]) for (const u of [0, s.len - 0.15]) beam(m, s, u, u + 0.15, 0, 0.05, y + 0.2, eave, WHITE);
  const o = 0.55, at = (u: number, v: number, up1 = 0) => yard.at(u, -v, eave + rise * (1 - Math.abs(v - W / 2) / (W / 2)) + up1);
  for (const s of [north, south]) { m.face([s.at(0, 0, eave), s.at(s.len / 2, 0, eave + rise), s.at(s.len, 0, eave)], RED, BOARDS, false, [[0, 5], [s.len / 2, 5 + rise], [s.len, 5]]); }
  for (const [v, e] of [[W / 2, -o], [W / 2, W + o]]) {
    m.face([at(-o, e, 0.1), at(L + o, e, 0.1), at(L + o, v, 0.1), at(-o, v, 0.1)], ROOF, SHEET, true, [[0, 0], [L + 1, 0], [L + 1, 4.6], [0, 4.6]]); m.face([at(-o, e, -0.04), at(L + o, e, -0.04), at(L + o, v, -0.04), at(-o, v, -0.04)].reverse(), C('#b9b4a6'), FLAT, false);
    m.face([at(-o, e, -0.1), at(-o, e, 0.1), at(L + o, e, 0.1), at(L + o, e, -0.1)], WHITE, FLAT, false); for (const u of [-o, L + o]) m.face([at(u, e, -0.12), at(u, e, 0.11), at(u, v, 0.11), at(u, v, -0.12)], WHITE, FLAT, false);
  }
  const top = eave + rise; beam(m, yard, 1.5, 13.8, -W / 2 - 0.2, -W / 2 + 0.2, top + 0.25, top + 0.3, C('#7b8084'), METAL);
  for (const [u, v, l] of [[2.2, W / 2 - 0.5, 0.4], [7.9, W / 2 + 0.7, 0.45], [11, W / 2 + 0.6, 0.4]]) { const p = at(u, v); box(m, p[0], p[2], yard.dx, yard.dz, l, 0.36, p[1] - 0.4, p[1] + 1.35, ROOF, 0.2, STYLE.metal); box(m, p[0], p[2], yard.dx, yard.dz, l + 0.08, 0.43, p[1] + 1.35, p[1] + 1.45, DARK, 0.2, STYLE.metal); }
  for (const u of [13.6, 14.05]) beam(m, yard, u, u + 0.06, 0.6, 0.68, y - 0.2, eave + 0.25, C('#8b8a86')); for (let k = 0; k < 18; k++) beam(m, yard, 13.6, 14.1, 0.62, 0.66, y + 0.2 + k * 0.32, y + 0.24 + k * 0.32, C('#8b8a86'));

  // The one-storey part at the south end, with a row of windows to the yard.
  const low1 = side(aw, as, mid), end = side(as, ae, mid), low2 = side(ae, [-2.93, -251.19], mid), h1 = y + 2.95;
  for (const s of [low1, end, low2]) { beam(m, s, 0, s.len, -0.2, 0.03, 4.8, y + 0.22, FIELDSTONE, STONE); beam(m, s, -0.3, s.len + 0.3, 0.02, 0.4, h1 - 0.02, h1 + 0.1, WHITE); for (const u of [0, s.len - 0.12]) beam(m, s, u, u + 0.12, 0, 0.045, y + 0.2, h1, WHITE); }
  openings(low1, y + 0.22, h1, [hole(1.05, 1.15, y + 1, y + 2.45), hole(2.35, 1.15, y + 1, y + 2.45)]); openings(end, y + 0.22, h1, [1.3, 5.2].map((u) => low(u))); openings(low2, y + 0.22, h1, [low(low2.len / 2)]);
  door(end, 3.2, y + 0.15); stepUp(end, 3.2);
  const g = 0.42, q = (u: number, v: number, yy: number) => end.at(u, v, yy), E = end.len, D = -low1.len;
  m.face([q(-g, g, h1 + 0.1), q(E + g, g, h1 + 0.1), q(E - 1.8, D, h1 + 0.95), q(1.8, D, h1 + 0.95)], ROOF, SHEET, true, [[0, 0], [E + 0.8, 0], [E - 1.4, 4], [2.2, 4]]);
  m.face([q(-g, D, h1 + 0.1), q(-g, g, h1 + 0.1), q(1.8, D, h1 + 0.95)], ROOF, SHEET, true, [[0, 0], [4, 0], [0, 2.4]]); m.face([q(E + g, g, h1 + 0.1), q(E + g, D, h1 + 0.1), q(E - 1.8, D, h1 + 0.95)], ROOF, SHEET, true, [[0, 0], [4, 0], [4, 2.4]]);
}

/** The workshop from 2018 across the yard. */
export const workshop = (m: Mesher, b: Building, t: Terrain) => addBuilding(m, { ...b, h: 3, m: 'wood', c: '#6e1f19', k: ['sheet', '#5b666f'] }, t);

/** Air shaft of the metro: a grey louvred box, open in the middle. */
export function airShaft(m: Mesher, b: Building, t: Terrain) {
  const ring = clockwise(b.p as P2[]), y = Math.min(...ring.map(([x, z]) => t.ground(x, z)));
  walls(m, ring, y - 0.5, y + 0.4, C('#9a978f'), STYLE.plain, TEXTURE.concrete); cap(m, ring, y + 2.7, DARK, STYLE.metal);
  for (const s of sidesOf(ring)) {
    beam(m, s, 0, s.len, -0.25, 0, y + 0.4, y + 3.4, C('#3e4245'), METAL); beam(m, s, -0.04, s.len + 0.04, -0.35, 0.05, y + 3.4, y + 3.5, C('#c9cac6'), METAL);
    for (let k = 0; k < 14; k++) beam(m, s, 0.1, s.len - 0.1, 0, 0.05, y + 0.55 + k * 0.2, y + 0.64 + k * 0.2, C('#777c7e'), METAL);
  }
}
