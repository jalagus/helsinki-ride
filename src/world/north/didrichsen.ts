// The Didrichsen Art Museum on Kuusisaari: the villa of 1957 with its deep white eave, one storey to the court and two to the sea, and the gallery of brick and concrete round the pool.
// After photographs of the place, the city's aerial photo and register. Outline, court, stairs and the wall of loose stones must match tools/map/museums.py.
import { LAYER, named } from '../../draw/kinds';
import * as THREE from 'three';
import '../buildings'; // first: it and `kit.ts` need each other
import type { Mesher } from '../buildings';
import type { Building } from '../data';
import type { Thing } from '../kasinonranta';
import { Plan } from '../kit';
import { type Hole, pierced } from '../manor';
import { DARK, disc, dress, join, NOISE_GLSL, painted, plastic, rod, soft, type Stuff, turned, wood } from '../propKit';
import { beam, C, cap, chance, FLAT, flight, METAL, type P2, pane, railing, type Side, side, sidesOf } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';
import { dryWall } from './drystone';

/** u to the north-east along the court's north side, v towards the road. */
export const D = new Plan([28.07, -471.81], [37.43, -479.06]);
/** The turn of things whose front looks along +v, and along +u. */
const TO_ROAD = Math.atan2(-D.uz, D.ux), TO_EAST = Math.atan2(D.ux, D.uz);
/** Walls as the map has them. */
export const DIDRICHSEN: P2[] = ([[0, -10.8], [20.9, -10.8], [20.9, -0.57], [23.15, -0.57], [23.15, 13.4], [20.65, 13.4], [20.65, 21.1], [-5.1, 21.1], [-5.1, 13.47],
  [-1.78, 13.47], [-1.78, 15.27], [11.84, 15.27], [11.84, 0], [-8.73, 0], [-8.73, -8], [0, -8]] as P2[]).map(([u, v]) => D.p(u, v));
/** The white roof over villa and link. */
const EAVES: P2[] = [[-11, 1.85], [10.42, 1.85], [10.42, 15.55], [24.5, 15.6], [24.6, -1.75], [22.2, -1.75], [22.3, -12], [-1.95, -12.1], [-1.95, -10.2], [-11, -10.2]];
/** Floors upstairs and downstairs, underside and top of the white roof, foot and top of the gallery's brick. */
const F = 10.95, L = 8.15, UNDER = 13.45, TOP = 14.45, FOOT = 10.55, CROWN = 14.2;
export const POOL = { u0: 0.3, u1: 10.1, v0: 7.9, v1: 12.6 };

const BRICK = C('#7c4c3d'), WHITE = C('#f1f0ea'), PALE = C('#c9c8bf'), GREY = C('#96938a'), TEAK = C('#5e2c1a'), SOFFIT = C('#5e3a28'), EDGE = C('#33373a'), ALU = C('#b9bdb8'), DOOR = C('#8a4a28');
const LAID = [STYLE.plain, TEXTURE.brick, 0.42], CAST = [STYLE.plain, TEXTURE.concrete, 0.4], BOARD = [STYLE.plain, TEXTURE.wood, 0.3];
const wall = (a: P2, b: P2, behind: P2) => side(D.p(...a), D.p(...b), D.p(...behind));

/** Boards that lie: the grain of the material runs up a wall, so its two axes change places. */
export function lying(m: Mesher, s: Side, u0: number, u1: number, y0: number, y1: number, o: number, c: THREE.Color, style = BOARD) {
  m.quad([s.at(u0, o, y0), s.at(u0, o, y1), s.at(u1, o, y1), s.at(u1, o, y0)], [-s.dz, 0, s.dx], c, [[0, u0, 0, 3], [y1 - y0, u0, 0, 3], [y1 - y0, u1, 0, 3], [0, u1, 0, 3]], style);
}

/** Glass from floor to ceiling with a room of pictures behind it, between posts at the given metres along the wall. `rail` is a low bar above the floor. */
export function rooms(m: Mesher, s: Side, posts: number[], y0: number, y1: number, frame: THREE.Color, seed: number, rail = 0, o = 0) {
  const small = m.fine ?? m, a = posts[0], b = posts[posts.length - 1], q = (u: number, y: number) => [u, y - y0, s.len, y1 - y0];
  m.quad([s.at(a, o - 0.05, y0), s.at(a, o - 0.05, y1), s.at(b, o - 0.05, y1), s.at(b, o - 0.05, y0)], [-s.dz, 0, s.dx], C('#2b2e31'), [q(a, y0), q(a, y1), q(b, y1), q(b, y0)], [STYLE.glazed, 2, seed]);
  for (const u of posts) beam(m, s, Math.max(a, u - 0.035), Math.min(b, u + 0.035), o - 0.09, o + 0.03, y0, y1, frame, METAL);
  for (const y of [y0, y1 - 0.07]) beam(m, s, a, b, o - 0.09, o + 0.025, y, y + 0.07, frame, METAL);
  if (rail) beam(small, s, a, b, o - 0.08, o + 0.02, y0 + rail - 0.03, y0 + rail + 0.03, frame, METAL);
}

/** A leaf of teak in a wall of glass: a frame of wood round one pane. */
function leaf(m: Mesher, s: Side, u0: number, u1: number, y0: number, y1: number) {
  for (const u of [u0, u1 - 0.13]) beam(m, s, u, u + 0.13, -0.045, 0.05, y0, y1, DOOR, BOARD);
  beam(m, s, u0, u1, -0.045, 0.049, y0, y0 + 0.24, DOOR, BOARD); beam(m, s, u0, u1, -0.045, 0.049, y1 - 0.13, y1, DOOR, BOARD); beam(m.fine ?? m, s, u1 - 0.10, u1 - 0.06, 0.05, 0.10, y0 + 0.85, y0 + 1.25, C('#c9cdcf'), METAL);
}

/** A dome of clear plastic on a kerb. */
export function dome(m: Mesher, x: number, y: number, z: number, r: number, high = 0.42) {
  const N = 18, M = 5, c = C('#c4ccd0'), at = (i: number, j: number) => { const a = (i / N) * Math.PI * 2, e = (j / M) * Math.PI / 2, n = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]; return { p: [x + n[0] * r, y + n[1] * high, z + n[2] * r], n }; };
  for (let i = 0; i < N; i++) {
    const [a, b] = [at(i, 0), at(i + 1, 0)]; m.face([[a.p[0], y - 0.35, a.p[2]], a.p, b.p, [b.p[0], y - 0.35, b.p[2]]], C('#9ea2a2'), METAL, false);
    for (let j = 0; j < M; j++) { const q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]; for (const k of [0, 1, 2, 0, 2, 3]) m.vertex(q[k].p, q[k].n, c, [i, j, 0, 3], METAL); }
  }
}

/** Letters for the name over the door, with those `sign` in shapes.ts lacks. Strokes on a grid 4 wide and 6 high. */
const GLYPH: Record<string, string> = { D: '00-06-26-45-41-20-00', I: '20-26', R: '00-06-36-45-44-33-03 23-40', C: '45-36-16-05-01-10-30-41', H: '00-06 03-43 46-40', S: '01-10-30-41-42-33-13-04-05-16-36-45', E: '40-00-06-46 03-33', N: '00-06-40-46' };
function letters(m: Mesher, s: Side, text: string, u0: number, y0: number, size: number, c: THREE.Color) {
  const g = size / 6; let u = u0;
  for (const ch of text) {
    for (const line of GLYPH[ch].split(' ')) { const p = line.split('-').map(([a, b]) => [u + (Number(a) - (ch === 'I' ? 1 : 0)) * g, y0 + Number(b) * g]); for (let k = 1; k < p.length; k++) { const [[a0, b0], [a1, b1]] = [p[k - 1], p[k]], l = Math.hypot(a1 - a0, b1 - b0), x = ((a1 - a0) / l) * g * 0.36, y = ((b1 - b0) / l) * g * 0.36; m.face([[a0 - x - y, b0 - y + x], [a1 + x - y, b1 + y + x], [a1 + x + y, b1 + y - x], [a0 - x + y, b0 - y - x]].map(([a, b]) => s.at(a, 0.035, b)), c, METAL, false); } }
    u += ch === 'I' ? 3.4 * g : 5.6 * g;
  }
}

/** Brick over a foot of concrete that lies a little behind it. */
function brick(m: Mesher, s: Side, y1: number, holes: Hole[] = [], foot = FOOT) {
  pierced(m, s, foot, y1, holes, BRICK, LAID, 0.14);
  beam(m, s, 0, s.len, -0.6, -0.28, foot - 1.8, foot, GREY, CAST); m.face([s.at(0, 0, foot), s.at(s.len, 0, foot), s.at(s.len, -0.4, foot), s.at(0, -0.4, foot)], GREY, FLAT, false);
}

/** The long front to the sea: glass on two floors between piers of brick, a white band between them. */
function seaFront(m: Mesher) {
  const s = wall([0, -10.8], [20.9, -10.8], [5, -5]), low = F - 0.35, piers: [number, number][] = [[0, 0.5], [8.9, 9.4], [14.2, 14.7], [20.3, s.len]], panes = [4, 2, 2];
  beam(m, s, 0, s.len, -0.3, 0.02, L - 2, L, GREY, CAST);
  piers.forEach(([a, b], k) => {
    beam(m, s, a, b, -0.25, 0.02, L, UNDER, BRICK, LAID);
    // Slats of dark wood before the piers between the rooms.
    if (k === 1 || k === 2) for (const [y0, y1] of [[L + 0.55, low], [F + 0.12, UNDER]]) for (let y = y0 + 0.05; y < y1 - 0.05; y += 0.115) beam(m.fine ?? m, s, a, b, 0.02, 0.055, y, y + 0.07, TEAK, METAL);
  });
  piers.slice(1).forEach(([b], k) => {
    const a = piers[k][1], n = panes[k], at = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
    rooms(m, s, at, F + 0.12, UNDER, PALE, 0.21 + k * 0.17, 0.62); rooms(m, s, at, L, low, PALE, 0.55 + k * 0.13, 0.62);
    const d = k === 0 ? [a + 1.5, a + 2.45] : k === 2 ? [a + 1.05, a + 2.0] : null;
    for (const [u0, u1] of d ? [[a, d[0]], [d[1], b]] : [[a, b]]) beam(m, s, u0 + 0.03, u1 - 0.03, -0.045, 0.0, L + 0.06, L + 0.58, PALE);
    if (d) leaf(m, s, d[0], d[1], L, low);
  });
  beam(m, s, -0.02, s.len + 0.02, -0.2, 0.06, low, F + 0.12, PALE, CAST);
}

/** The end by the garage: a balcony over a recess, a lift in its tower, and a wall of boarded concrete below. */
function westEnd(m: Mesher, t: Terrain) {
  const small = m.fine ?? m, sea = wall([-8.73, -8], [0, -8], [-4, -4]), turn = wall([0, -10.8], [0, -8], [5, -9]), low = F - 0.32; // `sea` runs from u 0 to -8.73
  brick(m, turn, UNDER, [], L); pierced(m, sea, low, UNDER, [{ u0: 0.1, u1: 2.3, y0: F + 0.05, y1: UNDER - 0.05 }, { u0: 3.6, u1: 7.9, y0: F + 1.15, y1: F + 2.05 }], BRICK, LAID, 0.14);
  rooms(m, sea, [0.1, 1.2, 2.3], F + 0.05, UNDER - 0.05, PALE, 0.37, 0, -0.08); rooms(m, sea, [3.6, 5.0, 6.45, 7.9], F + 1.15, F + 2.05, PALE, 0.71, 0, -0.08);
  beam(m, sea, 0, 2.4, -0.3, 0, L - 1, L, GREY, CAST); rooms(m, sea, [0, 1.2, 2.4], L, low, PALE, 0.44); leaf(m, sea, 0.12, 1.12, L, low); beam(m, sea, 2.4, sea.len, -0.3, 0, L - 1.5, low, GREY, CAST);
  // The balcony on its slab, with rails of pale tubes.
  beam(m, sea, 0, sea.len, 0, 2.2, low, F, PALE, CAST);
  const rail = (a: number[], b: number[]) => { for (const y of [0.3, 0.55, 0.8, 1.02]) { const e = side([a[0], a[2]], [b[0], b[2]], D.p(-4, -4)); beam(small, e, 0, e.len, -0.02, 0.02, F + y - 0.018, F + y + 0.018, ALU, METAL); } };
  rail(sea.at(0.05, 2.15, 0), sea.at(2.5, 2.15, 0)); rail(sea.at(4.3, 2.15, 0), sea.at(sea.len, 2.15, 0));
  for (const u of [0.05, 1.2, 2.5, 4.35, 5.8, 7.2, sea.len - 0.05]) beam(small, sea, u - 0.02, u + 0.02, 2.13, 2.17, F, F + 1.03, ALU, METAL);
  // Board-marked concrete under it, down to the ground.
  const cast = wall([-8.73, -9.9], [-4.2, -9.9], [-6, -4]); lying(m, cast, 0, cast.len, 6.8, low, 0, C('#7f7c74'), [STYLE.plain, TEXTURE.wood, 0.61]);
  beam(m, wall([-8.73, -9.9], [-8.73, -8], [-4, -9]), 0, 1.9, -0.25, 0, 6.8, low, C('#8a877f'), CAST); beam(m, wall([-4.2, -9.9], [-4.2, -8], [-6, -9]), 0, 1.9, -0.25, 0, 6.8, low, C('#8a877f'), CAST);
  // The lift: white walls with a pane on each floor, a slab of concrete beside it.
  const lift = D.sides(-4.15, -2.35, -11.7, -9.95); for (const q of lift) beam(m, q, 0, q.len, -0.2, 0, L - 1.2, F + 1.75, PALE); cap(m, D.ring(-4.15, -2.35, -11.7, -9.95), F + 1.75, WHITE, STYLE.metal);
  for (const [y0, y1] of [[L + 0.05, L + 2.1], [F + 0.55, F + 1.6]]) rooms(m, lift[0], [0.35, 1.45], y0, y1, ALU, 0.9, 0, 0.09);
  D.box(m, -4.38, -11.0, 0.13, 1.2, L - 1.2, F + 1.95, GREY); D.box(m, -2.1, -11.3, 0.13, 0.45, L - 1.2, F + 0.3, GREY);
  // The gate of the garage in the end wall, and brick round it.
  const end = wall([-8.73, -8], [-8.73, 0], [-4, -4]), g = t.ground(...D.p(-9.2, -5)), gate = { u0: 1.2, u1: 5.0, y0: g - 0.1, y1: g + 2.25, deep: 0.2 };
  brick(m, end, UNDER, [{ ...gate, y0: Math.max(gate.y0, 9.6) }], 9.6); lying(m, end, gate.u0, gate.u1, gate.y0 - 0.3, gate.y1, -0.17, TEAK, [STYLE.plain, TEXTURE.wood, 0.7]);
  for (let u = gate.u0; u <= gate.u1 + 0.01; u += 0.95) beam(small, end, u - 0.03, u + 0.03, -0.17, -0.14, gate.y0, gate.y1, C('#3b1d12'), BOARD);
}

/** The three sides of the court. */
function courtWalls(m: Mesher) {
  const small = m.fine ?? m, s = wall([-8.73, 0], [11.84, 0], [2, -4]), u = (x: number) => x + 8.73, foot = F - 0.12;
  beam(m, s, 0, s.len, -0.3, 0.02, 9.6, foot, C('#c8c6be'), CAST);
  pierced(m, s, foot, UNDER, [{ u0: u(-4.7), u1: u(-2.45), y0: foot, y1: UNDER }, { u0: u(-1.9), u1: s.len, y0: foot, y1: UNDER }], BRICK, LAID, 0.3);
  rooms(m, s, [u(-4.7), u(-3.6), u(-2.45)], foot, UNDER, PALE, 0.33, 0.75, -0.1); rooms(m, s, [-1.9, 0.4, 2.7, 5.0, 7.3, 9.6, 11.84].map(u), foot, UNDER, PALE, 0.47, 0.75, -0.1);
  // The end wall: doors of teak under the name, then glass as far as the gallery.
  const e = wall([11.84, 0], [11.84, 15.27], [16, 6]); beam(m, e, 0, e.len, -0.3, 0.02, 9.6, foot, GREY, CAST);
  lying(m, e, 0, 2.0, foot + 2.1, UNDER, 0, TEAK); rooms(m, e, [2, 4.7, 7.4, 10.6, 12.9], foot, UNDER, PALE, 0.62, 0.75); lying(m, e, 12.9, 13.9, foot, UNDER, 0, C('#5a4a3c')); rooms(m, e, [13.9, e.len], foot, UNDER, PALE, 0.8, 0.75);
  for (const a of [0.1, 0.98]) {
    beam(m, e, a, a + 0.86, -0.08, -0.02, foot, foot + 2.08, TEAK); for (let k = 0; k < 7; k++) beam(small, e, a + 0.012 + k * 0.121, a + 0.121 + k * 0.121, -0.03, -0.008, foot + 0.02, foot + 2.06, TEAK.clone().multiplyScalar(0.92 + 0.3 * chance(4.1, k + a * 9)), BOARD);
    beam(small, e, a < 0.5 ? a + 0.74 : a + 0.08, a < 0.5 ? a + 0.78 : a + 0.12, 0.0, 0.07, foot + 0.8, foot + 1.35, C('#c9cdcf'), METAL);
  }
  beam(small, e, 0.42, 0.72, -0.008, 0.0, foot + 1.35, foot + 1.72, C('#e8e8e2')); beam(m, e, 1.86, 2.0, -0.1, 0.03, foot, foot + 2.1, TEAK, BOARD);
  letters(small, e, 'DIDRICHSEN', 0.42, foot + 2.2, 0.15, C('#a9a69a'));
  // The gallery behind the pool: glass between columns under a beam of concrete.
  const n = wall([-1.78, 15.27], [11.84, 15.27], [4, 18]), floor = 10.5; beam(m, n, 0, n.len, -0.3, 0.02, 9.2, floor, GREY, CAST);
  rooms(m, n, [0, 1.5, 3.0, 5.3, 7.6, 9.6, 11.6, n.len], floor, 13.2, C('#8fa39a'), 0.15, 0.7, -0.35);
  beam(m, n, 0, n.len, -0.4, 0.06, 13.2, CROWN - 0.05, C('#8d8a82'), CAST); for (const c of [3.0, 7.6, 12.2]) beam(m, n, c - 0.2, c + 0.2, -0.34, 0.03, floor - 1.2, 13.2, C('#8d8a82'), CAST);
}

function gallery(m: Mesher, t: Terrain) {
  const w = (a: P2, b: P2) => wall(a, b, [4, 18]);
  brick(m, w([-5.1, 13.47], [-1.78, 13.47]), CROWN); brick(m, w([-1.78, 13.47], [-1.78, 15.27]), CROWN); brick(m, w([-5.1, 13.47], [-5.1, 21.1]), CROWN); brick(m, w([20.65, 13.4], [20.65, 21.1]), CROWN);
  const road = w([-5.1, 21.1], [20.65, 21.1]), y = t.ground(...D.p(13.4, 21.5)); brick(m, road, CROWN, [{ u0: 17.75, u1: 19.25, y0: FOOT, y1: y + 2.25, deep: 0.16 }]);
  rooms(m, road, [17.75, 18.5, 19.25], y - 0.1, y + 2.25, C('#5f8073'), 0.27, 0.95, -0.1);
  // A flat roof with a thin dark edge, and the round lights in two rows.
  const ring = ([[-5.1, 13.47], [-1.78, 13.47], [-1.78, 15.2], [20.65, 15.2], [20.65, 21.1], [-5.1, 21.1]] as P2[]).map(([u, v]) => D.p(u, v));
  cap(m, ring, CROWN - 0.06, C('#6f706d')); for (const s of sidesOf(ring)) beam(m, s, -0.05, s.len + 0.05, -0.25, 0.05, CROWN - 0.02, CROWN + 0.07, EDGE, METAL);
  for (const [u, v] of [...[-3.2, 0.1, 3.4, 6.7, 9.9, 13, 16, 18.5].map((u) => [u, 16.9]), ...[-3.35, -0.7, 2.15, 4.9, 7.7, 10.4, 13.2, 16, 18.5].map((u) => [u, 19.6])]) { const [x, z] = D.p(u, v); dome(m, x, CROWN + 0.2, z, 0.66); }
}

/** The outer walls of the link, which nobody sees from the court: brick, with a strip of glass. */
function link(m: Mesher) {
  const w = (a: P2, b: P2, p: P2) => wall(a, b, p);
  const east = w([23.15, -0.57], [23.15, 13.4], [18, 6]); brick(m, east, UNDER, [{ u0: 2.2, u1: 9.4, y0: F + 0.05, y1: UNDER }]); rooms(m, east, [2.2, 4, 5.8, 7.6, 9.4], F + 0.05, UNDER, PALE, 0.58, 0.75, -0.08);
  brick(m, w([20.9, -0.57], [23.15, -0.57], [22, 4]), UNDER); brick(m, w([20.65, 13.4], [23.15, 13.4], [22, 8]), UNDER);
  const north = w([20.9, -10.8], [20.9, -0.57], [10, -5]); brick(m, north, UNDER, [{ u0: 2.0, u1: 4.4, y0: F + 0.9, y1: F + 2.1 }, { u0: 6.6, u1: 7.6, y0: F + 0.1, y1: F + 2.2 }], 10.3); beam(m, north, 0, north.len, -0.35, -0.05, 6.5, 10.35, GREY, CAST);
  rooms(m, north, [2.0, 3.2, 4.4], F + 0.9, F + 2.1, PALE, 0.7, 0, -0.08); rooms(m, north, [6.6, 7.6], F + 0.1, F + 2.2, TEAK, 0.9, 0, -0.08);
}

/** The roof: a white rim of lying boards round a dark boarded ceiling, felt on top with its lights and flues. */
function lid(m: Mesher) {
  const small = m.fine ?? m, ring = EAVES.map(([u, v]) => D.p(u, v)), IN = 0.3;
  const inner = EAVES.map(([u, v], i) => { const [a, b] = [EAVES[(i + EAVES.length - 1) % EAVES.length], EAVES[(i + 1) % EAVES.length]], d = Math.sign, n = [d(Math.round((a[0] + b[0] - 2 * u) * 4)), d(Math.round((a[1] + b[1] - 2 * v) * 4))]; const k = i === 1 || i === 5 || i === 8 ? -1 : 1; return D.p(u + n[0] * IN * k, v + n[1] * IN * k); });
  for (const s of sidesOf(ring)) {
    pane(m, s, 0, s.len, UNDER, TOP, 0, WHITE, FLAT); beam(m, s, -0.02, s.len + 0.02, -0.3, 0.025, TOP, TOP + 0.05, EDGE, METAL);
    for (let y = UNDER + 0.125; y < TOP - 0.03; y += 0.125) beam(small, s, 0, s.len, -0.01, 0.002, y - 0.004, y + 0.004, C('#b1b0a9'), METAL);
  }
  cap(m, inner, TOP - 0.12, C('#63666a'));
  // The ceiling outside follows u over the villa and v over the link, so that its boards run along the walls.
  const boards = (u0: number, u1: number, v0: number, v1: number, along: 'u' | 'v') => { const q = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; m.quad(q.map(([u, v]) => D.at(u, v, UNDER)), [0, -1, 0], SOFFIT, q.map(([u, v]) => (along === 'u' ? [v, u, 0, 3] : [u, v, 0, 3])), BOARD); };
  boards(-11, 11.9, -0.1, 1.85, 'u'); boards(-11, -8.6, -10.2, -0.1, 'v'); boards(-8.7, 0, -10.2, -7.9, 'u'); boards(-1.95, 22.3, -12.1, -10.7, 'u'); boards(20.8, 24.6, -12, 15.6, 'v'); boards(10.42, 11.9, 1.85, 15.6, 'v'); boards(10.42, 24.5, 13.3, 15.58, 'u');
  for (const u of [-9.6, -6.4, -3.2, 0, 3.2, 6.4, 9.6]) { const [x, z] = D.p(u, 1.0); small.face(Array.from({ length: 10 }, (_, i) => [x + Math.cos(i * 0.628) * 0.09, UNDER - 0.012, z + Math.sin(i * 0.628) * 0.09]), C('#fff0d0'), [STYLE.metal, 1, 0.2], false); }
  // What stands on it.
  D.box(m, 15.3, -3.05, 2.7, 2.25, TOP - 0.2, TOP + 0.95, PALE, STYLE.metal); D.box(m, 15.3, -3.05, 2.8, 2.35, TOP + 0.95, TOP + 1.08, WHITE);
  for (const [u, v] of [[6.07, -5.66], [8.65, -5.56], [11.07, -5.58], [17.68, 3.84], [15.34, 6.21], [17.65, 8.62]]) { D.box(m, u, v, 0.62, 0.62, TOP - 0.2, TOP + 0.18, C('#a8abaa'), STYLE.metal); D.box(m, u, v, 0.54, 0.54, TOP + 0.18, TOP + 0.26, C('#cfd6d8'), STYLE.metal); }
  for (const [u, v, r] of [[16.47, 12.26, 1.15], [18.91, 12.38, 0.6]]) { const [x, z] = D.p(u, v); dome(m, x, TOP + 0.15, z, r, r * 0.5); }
  D.box(m, 19.6, -5.1, 0.55, 0.4, TOP - 0.2, TOP + 1.25, WHITE); D.box(m, 19.6, -5.1, 0.62, 0.47, TOP + 1.25, TOP + 1.33, EDGE, STYLE.metal); D.box(m, -8, -6.7, 0.35, 0.35, TOP - 0.2, TOP + 0.75, WHITE, STYLE.metal);
}

/** Walls of concrete that hold the ground on both sides of the sea front, and the stairs beside them. The first and last points are heights along the top. */
const HOLD: { p: [P2, P2]; y: [number, number]; low: number }[] = [{ p: [[21.05, -10.8], [21.05, -17]], y: [11.1, 9.1], low: 6.8 }, /* ends before the steps down to the sea front */ { p: [[-9, -7.9], [-9, -12.6]], y: [10.6, 9.56], low: 7 }];
function grounds(m: Mesher, t: Terrain) {
  for (const { p, y, low } of HOLD) {
    const a = D.p(...p[0]), b = D.p(...p[1]), l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (-(b[1] - a[1]) / l) * 0.15, nz = ((b[0] - a[0]) / l) * 0.15, q = (e: P2, s: number, h: number) => [e[0] + nx * s, h, e[1] + nz * s];
    for (const s of [1, -1]) m.face([q(a, s, low), q(b, s, low), q(b, s, y[1]), q(a, s, y[0])], GREY, CAST, false, [[0, 0], [l, 0], [l, y[1] - low], [0, y[0] - low]]);
    m.face([q(a, 1, y[0]), q(b, 1, y[1]), q(b, -1, y[1]), q(a, -1, y[0])], GREY, CAST); m.face([q(b, 1, low), q(b, -1, low), q(b, -1, y[1]), q(b, 1, y[1])], GREY, CAST, false);
    railing(m.fine ?? m, [a[0], y[0], a[1]], [b[0], y[1], b[1]], 0.95);
  }
  for (const s of t.flights) if (s.a[0] > -5 && s.a[0] < 60 && s.a[1] < -460 && s.a[1] > -510) flight(m, s, [s.w / 2 - 0.05]);
}

export function didrichsen(m: Mesher, _b: Building, t: Terrain) { seaFront(m); westEnd(m, t); courtWalls(m); gallery(m, t); link(m); lid(m); grounds(m, t); }

/** Lines that stop people, besides the outline. */
export const didrichsenLines = (): P2[][] => {
  const box = (u0: number, u1: number, v0: number, v1: number) => { const r = D.ring(u0, u1, v0, v1); return [...r, r[0]]; };
  return [box(POOL.u0, POOL.u1, POOL.v0, POOL.v1), box(-4.5, -2, -12.2, -8), [D.p(-8.73, -8), D.p(-8.73, -9.9), D.p(-4.4, -9.9)], ...HOLD.map((h) => h.p.map((q) => D.p(...q)))];
};

/** Light that falls out through the glass after dark, and from the lamps under the eave. */
export const didrichsenGlow = (): [number, number, number, number, number][] => [
  ...[-7, -3.5, 0, 3.5, 7, 10].map((u): [number, number, number] => [u, 1.0, UNDER]), ...[4, 8, 12].map((v): [number, number, number] => [10.9, v, 12.4]), ...[1, 5, 9].map((u): [number, number, number] => [u, 14.2, 12.2]),
  ...[3, 9, 15, 19].map((u): [number, number, number] => [u, -12, L + 2]),
].map(([u, v, y]) => { const [x, z] = D.p(u, v); return [x, z, y, y - (v < -5 ? L : F - 0.1), 0.26]; });

/** Benches, low screens of boards, the trough under the rain chain, lamps and signs. */
export function didrichsenThings(): Thing[] {
  const at = (u: number, v: number, turn = 0) => [...D.p(u, v), TO_ROAD + turn], q = Math.PI / 2, grey = wood('#a08b70', 1), post = wood('#8d7a62', 2), one = (geometry: THREE.BufferGeometry, spots: number[][], solid: number[][] = [], lines: number[][] = [], range = 160): Thing => ({ geometry, spots, solid, lines, range });
  const screen = (l: number) => join([...[0.16, 0.36, 0.56, 0.76, 0.93].map((y) => soft(l, 0.13, 0.03, 0, y, 0.045, grey)), ...Array.from({ length: Math.round(l / 1.2) + 1 }, (_, k) => soft(0.07, 1.3, 0.07, -l / 2 + 0.05 + (k * (l - 0.1)) / Math.round(l / 1.2), 0.32, 0, post))]);
  const bench = join([...[-0.17, 0, 0.17].map((z) => soft(1.5, 0.04, 0.14, 0, 0.44, z, wood('#b48a58', 1))), ...[0.62, 0.78].map((y) => soft(1.5, 0.1, 0.03, 0, y, -0.27, wood('#b48a58', 1))), ...[-0.66, 0.66].flatMap((x) => [soft(0.06, 0.62, 0.06, x, 0.12, 0.2, post), soft(0.06, 1.0, 0.06, x, 0.34, -0.24, post), soft(0.05, 0.05, 0.46, x, 0.62, 0, post)])]);
  const cast: Stuff = ['#8d8a82', 0.95, 0, 0], stones = Array.from({ length: 46 }, (_, k) => { const g = new THREE.IcosahedronGeometry(0.055 + 0.035 * chance(2, k), 1); g.scale(1.3, 0.8, 1).rotateY(k).translate((chance(3, k) - 0.5) * 0.95, 0.30 + 0.05 * chance(4, k), (chance(5, k) - 0.5) * 0.5); return dress(g, plastic(['#7d776f', '#5d5a57', '#8f7c72', '#a09b92'][k % 4], 0.85)); });
  const trough = join([soft(1.3, 0.5, 0.09, 0, 0.12, 0.38, cast), soft(1.3, 0.5, 0.09, 0, 0.12, -0.38, cast), soft(0.09, 0.5, 0.68, 0.6, 0.12, 0, cast), soft(0.09, 0.5, 0.68, -0.6, 0.12, 0, cast), soft(1.15, 0.3, 0.7, 0, 0.08, 0, cast), ...stones,
    ...Array.from({ length: 44 }, (_, k) => dress(new THREE.TorusGeometry(0.022, 0.005, 4, 8).rotateY(k % 2 ? q : 0).scale(1, 1.6, 1).translate(0, 0.4 + k * 0.057, 0), DARK)), turned([[0.02, 2.7], [0.12, 2.76], [0.16, 2.98], [0.14, 2.98]], DARK)]);
  const lamp = join([soft(0.09, 0.85, 0.09, 0, 0.4, 0, DARK), soft(0.16, 0.05, 0.12, 0, 0.84, 0.03, DARK)]), sign = join([soft(0.05, 0.5, 0.05, 0, 0.25, 0, DARK), soft(0.3, 0.02, 0.2, 0, 0.52, 0, plastic('#d8d6cd')).rotateX(0.35).translate(0, 0, 0)]);
  const board = join([soft(0.06, 2.3, 0.06, -0.62, 1.1, 0, DARK), soft(0.06, 2.3, 0.06, 0.62, 1.1, 0, DARK), soft(1.2, 1.25, 0.05, 0, 1.55, 0, painted('#ece9df')), soft(1.02, 0.62, 0.056, 0, 1.78, 0, plastic('#c98a2f')), soft(0.4, 0.4, 0.06, -0.2, 1.72, 0, plastic('#2f5f86')), soft(1.02, 0.07, 0.056, 0, 1.3, 0, plastic('#2b2b2b')), soft(0.7, 0.05, 0.056, -0.15, 1.18, 0, plastic('#7a7a78'))]);
  const pole = join([rod([[0, -0.3, 0], [0, 9, 0]], 0.045, painted('#e9e8e3'), 10), disc(0.07, 0.1, 0, 9.03, 0, 'y', painted('#c9a13c'), 12), soft(0.3, 0.2, 0.3, 0, 0.05, 0, cast)]);
  const long = (u: number, v: number, l: number, along: 'u' | 'v') => { const [a, b] = along === 'u' ? [D.p(u - l / 2, v), D.p(u + l / 2, v)] : [D.p(u, v - l / 2), D.p(u, v + l / 2)]; return [...a, ...b]; };
  return [
    one(screen(4.6), [at(-2.8, 4.7, -q)], [], [long(-2.8, 4.7, 4.6, 'v')]), one(screen(5.0), [at(-2.8, 10.7, -q)], [], [long(-2.8, 10.7, 5, 'v')]),
    one(bench, [at(10.95, 4.2, -q), at(4.2, 14.4, Math.PI), at(-1.9, 10.4, q)], [[...D.p(10.95, 4.2), 0.45], [...D.p(4.2, 14.4), 0.45], [...D.p(-1.9, 10.4), 0.45]]),
    one(trough, [at(-6.5, 1.55)], [[...D.p(-6.5, 1.55), 0.6]], [], 120), one(lamp, [at(0.1, 6.9), at(9.6, 2.5), at(-9.6, 3.4), at(-9.3, 8), at(12.2, 24.6), at(9.4, 28)], [], [], 120), one(sign, [at(2.4, 2.6), at(-6.4, 9.8)], [], [], 90),
    one(board, [[8.6, -448.8, TO_EAST + 2.5]], [[8.6, -448.8, 0.5]]), one(pole, [[14.6, -455.6, 0], [16.1, -453.4, 0], [17.6, -451.2, 0]], [[14.6, -455.6, 0.15], [16.1, -453.4, 0.15], [17.6, -451.2, 0.15]], [], 400),
  ];
}

/** The pool: clear water over blue tiles. The bottom and the sides are worked out for each point from the way the eye looks, so nothing is dug into the ground. */
export class Pool {
  readonly group = new THREE.Group();
  constructor(t: Terrain, time: { value: number }) {
    const { u0, u1, v0, v1 } = POOL, w = u1 - u0, l = v1 - v0; let y = 0; for (const u of [u0, (u0 + u1) / 2, u1]) for (const v of [v0, (v0 + v1) / 2, v1]) y = Math.max(y, t.ground(...D.p(u, v))); y += 0.035;
    const pos: number[] = [], run: number[] = []; for (const [a, b] of [[0, 0], [0, l], [w, l], [0, 0], [w, l], [w, 0]]) { pos.push(...D.at(u0 + a, v0 + b, y)); run.push(a, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('aRun', new THREE.Float32BufferAttribute(run, 2)); if (new THREE.Vector3().fromBufferAttribute(g.attributes.position, 1).sub(new THREE.Vector3().fromBufferAttribute(g.attributes.position, 0)).cross(new THREE.Vector3().fromBufferAttribute(g.attributes.position, 2).sub(new THREE.Vector3().fromBufferAttribute(g.attributes.position, 0))).y < 0) throw new Error('The pool lies face down');
    const water = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 });
    water.onBeforeCompile = (s) => {
      s.uniforms.uFlow = time; s.uniforms.uAxis = { value: new THREE.Vector2(D.ux, D.uz) }; s.uniforms.uSize = { value: new THREE.Vector3(w, 1.6, l) };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aRun; varying vec2 vRun; varying vec3 vPlace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRun = aRun; vPlace = (modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uFlow; uniform vec2 uAxis; uniform vec3 uSize; varying vec2 vRun; varying vec3 vPlace;\n${NOISE_GLSL}
        float ripple(vec2 p) { return cloud(vec3(p * 1.7, uFlow * 0.35)) * 0.65 + cloud(vec3(p * 4.1 + 7.0, uFlow * 0.6)) * 0.3 + cloud(vec3(p * 9.0, uFlow)) * 0.08; }
        float net(vec2 p) { float a = cloud(vec3(p * 2.1, uFlow * 0.45)), b = cloud(vec3(p.yx * 2.7 + 5.0, uFlow * 0.55 + 3.0)); return pow(1.0 - abs(a - b), 14.0); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          { float e = 0.05, h = ripple(vRun); vec2 bend = vec2(ripple(vRun + vec2(e, 0.0)) - h, ripple(vRun + vec2(0.0, e)) - h) / e;
            vec3 eye = normalize(vPlace - cameraPosition), d = refract(vec3(dot(eye.xz, uAxis), eye.y, dot(eye.xz, vec2(-uAxis.y, uAxis.x))), normalize(vec3(-bend.x * 0.10, 1.0, -bend.y * 0.10)), 0.75); vec3 inv = 1.0 / (abs(d) + 1e-4);
            float tx = (d.x > 0.0 ? uSize.x - vRun.x : vRun.x) * inv.x, tz = (d.z > 0.0 ? uSize.z - vRun.y : vRun.y) * inv.z, ty = uSize.y * inv.y, t = min(ty, min(tx, tz)); vec3 q = vec3(vRun.x, 0.0, vRun.y) + d * t;
            vec2 tile = (t == ty ? q.xz : t == tx ? q.zy : q.xy) / 0.15, wide = fwidth(tile) + 0.05, line = smoothstep(0.5 - wide, vec2(0.5), abs(fract(tile) - 0.5)); float grout = max(line.x, line.y) * smoothstep(0.7, 0.2, max(wide.x, wide.y));
            vec3 c = mix(vec3(0.16, 0.62, 0.86), vec3(0.50, 0.80, 0.90), grout * 0.55) * (t == ty ? 1.0 : 0.80); c *= 0.82 + 0.55 * net(q.xz) * exp(q.y * 0.3);
            diffuseColor.rgb = mix(vec3(0.05, 0.45, 0.76), c, exp(-t * 0.13)); }`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ float e = 0.04, h = ripple(vRun), far = smoothstep(45.0, 5.0, length(vViewPosition)); vec2 g = vec2(ripple(vRun + vec2(e, 0.0)) - h, ripple(vRun + vec2(0.0, e)) - h) / e * 0.028 * far; vec3 up = normalize(vec3(-g.x * uAxis.x + g.y * uAxis.y, 1.0, -g.x * uAxis.y - g.y * uAxis.x)); normal = normalize((viewMatrix * vec4(up, 0.0)).xyz); }')
        .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;');
    };
    water.customProgramCacheKey = () => 'pool'; named(water, 'water', { layer: LAYER.water.tiled, own: [D.ux, D.uz, w, 1.6, l] }); const mesh = new THREE.Mesh(g, water); mesh.receiveShadow = true; this.group.add(mesh);
  }
}

/** The wall of loose stones before the sea front. */
export const DRY: P2[] = ([[-6.5, -18.9], [4, -18.7], [14, -18.5], [20.2, -18.2]] as P2[]).map(([u, v]) => D.p(u, v));
/** The rim of the pool and the kerb round the lawn, drawn with the walls. */
export function court(m: Mesher, t: Terrain) {
  dryWall(m, t, DRY, 0.62, 0.62);
  const { u0, u1, v0, v1 } = POOL, W = 0.38, rim = C('#7e7b74'); let y = 0; for (const u of [u0, (u0 + u1) / 2, u1]) for (const v of [v0, (v0 + v1) / 2, v1]) y = Math.max(y, t.ground(...D.p(u, v))); y += 0.09;
  for (const [a, b, c, d] of [[u0 - W, u1 + W, v0 - W, v0], [u0 - W, u1 + W, v1, v1 + W], [u0 - W, u0, v0, v1], [u1, u1 + W, v0, v1]]) D.box(m, (a + b) / 2, (c + d) / 2, (b - a) / 2, (d - c) / 2, 9.6, y, rim);
  for (let u = u0 - W; u < u1 + W; u += 0.98) for (const v of [v0 - W, v1]) D.box(m.fine ?? m, u, v + W / 2, 0.006, W / 2, y - 0.01, y + 0.003, C('#4e4c48'));
  // The lawn lies in a frame of concrete, level where the ground falls towards the pool.
  for (const [a, b, c, d] of [[-1.75, 10.55, 6.6, 6.78], [-1.75, -1.57, 2.0, 6.6], [10.37, 10.55, 2.0, 6.6], [-1.75, 10.55, 1.95, 2.07]]) {
    const n = Math.max(1, Math.round(Math.max(b - a, d - c) / 1.5)); for (let k = 0; k < n; k++) { const wide = b - a > d - c, [p, q] = wide ? [a + ((b - a) * k) / n, a + ((b - a) * (k + 1)) / n] : [c + ((d - c) * k) / n, c + ((d - c) * (k + 1)) / n], [u, v] = wide ? [(p + q) / 2, (c + d) / 2] : [(a + b) / 2, (p + q) / 2]; D.box(m, u, v, wide ? (q - p) / 2 : (b - a) / 2, wide ? (d - c) / 2 : (q - p) / 2, 9.8, t.ground(...D.p(u, v)) + 0.07, rim); }
  }
}
