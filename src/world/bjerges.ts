// Villa Bjerges of 1937 at Koillisväylä 13 and what is built in its rock garden: walls, gate, steps, terrace and pond.
// The ground, the steps and the trees come from tools/map/bjerges.py; positions here must match it. The flowers are in flowers.ts.
import * as THREE from 'three';
import { balcony, box, type Mesher } from './buildings';
import type { Building } from './data';
import { type Hole, pierced } from './manor';
import { beam, C, cap, clockwise, FLAT, glass, lump, METAL, type P2, type Side, side, walls } from './shapes';
import { STYLE, TEXTURE } from './styles';
import type { Terrain } from './terrain';

const RENDER = C('#857a6e'), DARK = C('#23211f'), FRAME = C('#1f2426'), ROOF = C('#3c4043'), TEAL = C('#3d5a5a'), OCHRE = C('#c2a267'), WHITE = C('#dedbd2'), BRICK = C('#7a5348'), STONE = C('#8b8379'), TIMBER = C('#3a3029');
const PLASTER = [STYLE.plain, TEXTURE.plaster, 0.3], BOARDS = [STYLE.plain, TEXTURE.wood, 0.3], BRICKS = [STYLE.plain, TEXTURE.brick, 0.3], ROCKY = [STYLE.plain, TEXTURE.rock, 0.4];

/** The house's own axes: metres along the garden side from its north corner, and out towards the garden. */
const U: P2 = [0.614, 0.789], P = (u: number, v: number): P2 => [377.6 + U[0] * u - U[1] * v, -611.4 + U[1] * u + U[0] * v];
const alongV = (x: number, z: number) => -(x - 377.6) * U[1] + (z + 611.4) * U[0];

export const PATHS: P2[][] = [[[367.6, -587.6], [370.4, -588], [373.5, -588.6], [376.2, -589.1]], [[379.2, -588.9], [381, -587.8], [383.6, -586.3], [386.5, -585.6], [389.6, -585.4]], [[375.7, -591.4], [375.4, -590.2], [374.6, -588.9]],
  [[376, -597.2], [376.2, -600], [376.8, -603.2]], [[372.7, -613.4], [373, -611.6], [374.6, -609.8], [375.8, -609]], [[384.8, -585.6], [383.4, -582.6], [382.6, -578.6], [383.6, -574.6], [386.6, -572.4], [388.6, -571.2]]];
const PATIO: P2[] = [[374.9, -610.8], [377.4, -611.2], [379.9, -608.1], [379.4, -604.8], [377.6, -603], [376, -604.4], [375.2, -607.6]];
export const POND: P2 = [400.8, -575.4];
const STREET: P2[][] = [[[371.33, -583.37], [370.55, -587.3]], [[370.3, -588.75], [369.4, -592.76], [367.73, -610.31], [370.07, -616.28]]], BEND: P2[] = [[385.5, -572.2], [386.4, -570.2], [388.2, -568.6], [391.6, -570]], YARD: P2[] = [[403, -604.89], [391.85, -618.87], [387.96, -623.75]];
const FENCE: P2[] = [[384.65, -627.02], [387.81, -622.83], [396.51, -611.37], [402.55, -603.41], [414.17, -588.12]];
/** Edge of the water. */
export const shoreOf = (r: number): P2[] => Array.from({ length: 26 }, (_, k) => { const a = (k / 26) * Math.PI * 2, q = r * (1 + 0.16 * Math.sin(a * 2 + 0.6) + 0.07 * Math.sin(a * 3 + 2)); return [POND[0] + Math.cos(a) * q * 1.15, POND[1] + Math.sin(a) * q * 0.85]; });
export const waterLevel = (t: Terrain) => Math.max(...shoreOf(1.05).map(([x, z]) => t.ground(x, z)), t.ground(...POND)) + 0.05;

const F1 = 26.6, F2 = 29.45, BAND = 31.75;
/** Underside of the roof: it falls gently from the street side to the garden, and is lower at the south end. */
const roofAt = (u: number, v: number) => (u < 21 ? 32.35 + (0.35 - v) * 0.125 : 32.2 + (0.35 - v) * 0.035);

/** Windows in dark frames, given as [middle, width, bottom, top, panes] along a wall from `a` to `b`. */
function wall(m: Mesher, a: P2, b: P2, inside: P2, y0: number, y1: number, windows: number[][], extra: Hole[] = [], c = RENDER, style = PLASTER) {
  const s = side(a, b, inside), turned = Math.hypot(s.at(0, 0, 0)[0] - a[0], s.at(0, 0, 0)[2] - a[1]) > 0.01, deep = 0.14;
  const holes = windows.map(([u, w, lo, hi]): Hole => { const q = turned ? s.len - u : u; return { u0: q - w / 2, u1: q + w / 2, y0: lo, y1: hi }; });
  pierced(m, s, y0, y1, [...holes, ...extra], c, style, deep);
  holes.forEach((h, k) => {
    const n = windows[k][4] ?? 2, w = h.u1 - h.u0, e = 0.075;
    glass(m, s, h.u0, h.u1, h.y0, h.y1, -deep, w, h.y1 - h.y0, 0.15 + ((k * 0.37 + a[0]) % 0.75));
    for (const u of [h.u0, h.u1 - e]) beam(m, s, u, u + e, -deep, -deep + 0.08, h.y0, h.y1, FRAME, METAL);
    for (const y of [h.y0, h.y1 - e]) beam(m, s, h.u0, h.u1, -deep, -deep + 0.08, y, y + e, FRAME, METAL);
    for (let i = 1; i < n; i++) beam(m, s, h.u0 + (w * i) / n - 0.045, h.u0 + (w * i) / n + 0.045, -deep, -deep + 0.085, h.y0, h.y1, FRAME, METAL);
    beam(m, s, h.u0 - 0.05, h.u1 + 0.05, 0, 0.06, h.y0 - 0.05, h.y0, FRAME, METAL);
  });
  return s;
}

/** A sheet roof with a dark edge, over a rectangle in the house's own axes. */
function sheet(m: Mesher, u0: number, u1: number, v0: number, v1: number, y: (u: number, v: number) => number, thick = 0.2) {
  const c = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], p = (k: number, up: number) => { const [u, v] = c[k % 4], [x, z] = P(u, v); return [x, y((u0 + u1) / 2, v) + up, z]; }, w = v1 - v0, l = u1 - u0;
  m.face([0, 1, 2, 3].map((k) => p(k, thick)), ROOF, [STYLE.sheet, 0, 0.2], true, [[0, 0], [l, 0], [l, w], [0, w]]);
  m.face([3, 2, 1, 0].map((k) => p(k, 0)), DARK, FLAT, false);
  for (let k = 0; k < 4; k++) m.face([p(k, 0), p(k + 1, 0), p(k + 1, thick), p(k, thick)], FRAME, METAL, false);
}

function house(m: Mesher) {
  const mid = P(15, -4), low = 22;
  // Garden side of the old part. The rock reaches almost to the windows at its north end.
  const garden = wall(m, P(0, 0), P(28.1, 0), mid, low, BAND, [
    [2.5, 1.9, F2 + 0.75, F2 + 2.1], [6.6, 3.3, F2 + 0.65, F2 + 2.1, 3], [10.7, 1.9, F2 + 0.75, F2 + 2.1], [14, 1.2, F2 + 0.75, F2 + 2.1], [17.4, 1.9, F2 + 0.75, F2 + 2.1], [21.4, 3.2, F2 + 0.65, F2 + 2.1, 2], [26, 1.35, F2 + 0.65, F2 + 2.1],
    [2.5, 1.9, F1 + 0.75, F1 + 2.05], [6.6, 2.4, F1 + 0.65, F1 + 2.05], [10.7, 2.4, F1 + 0.65, F1 + 2.05], [14, 1.2, F1 + 0.75, F1 + 2.05], [17.4, 1.9, F1 + 0.75, F1 + 2.05], [20.9, 1.5, F1 + 0.65, F1 + 2.05], [25.4, 2.4, F1 + 0.65, F1 + 2.05],
    [20.6, 1.3, F1 - 1.5, F1 - 0.65], [23.6, 1.3, F1 - 1.5, F1 - 0.65], [4.4, 0.95, F1 - 2.05, F1 - 0.1, 1]]);
  // The garden door has a painted chequered surround.
  for (let k = 0; k < 14; k++) for (let j = 0; j < 2; j++) for (const d of [-1, 1]) { const u = 4.4 + d * (0.56 + j * 0.13); beam(m, garden, u - 0.065, u + 0.065, 0, 0.012, F1 - 2.05 + k * 0.14, F1 - 2.05 + (k + 1) * 0.14, (k + j) % 2 ? WHITE : FRAME, FLAT); }
  beam(m, garden, 4.4 - 0.75, 4.4 + 0.75, 0, 0.75, F1 - 0.02, F1 + 0.06, FRAME, METAL);

  // The south wing: picture windows, and next to them balconies one above the other.
  wall(m, P(28.1, 3.5), P(30.8, 3.5), P(29, 0), low, BAND, [[1.35, 1.95, F2 + 0.35, F2 + 2.2, 1], [1.35, 1.95, F1 + 0.3, F1 + 2.15, 1], [1.35, 1.95, F1 - 1.55, F1 - 0.65, 2]]);
  wall(m, P(28.1, 0), P(28.1, 3.5), P(29, 1), low, BAND, []);
  walls(m, clockwise([P(30.8, 3.5), P(30.8, 2), P(30.4, 2), P(30.4, 3.5)]), low, BAND, BRICK.clone().lerp(RENDER, 0.4), STYLE.plain, TEXTURE.brick, 0, 3, 0.3);
  const bay = wall(m, P(30.8, 2), P(35.45, 2), P(33, 0), low, BAND, [[2.3, 3.5, F2 + 0.05, F2 + 2.15, 2], [2.3, 3.5, F1 + 0.05, F1 + 2.15, 2], [2.3, 3.3, 24.12, F1 - 0.45, 2]], [], OCHRE);
  for (const f of [F1, F2]) {
    balcony(m, (u, o, h) => bay.at(u, o, f + h), 0.02, bay.len + 0.75, 2.1, 'glass', C('#8fb0ae'), WHITE, 0.4, false);
    for (let k = 0; k <= 4; k++) beam(m, bay, k * 1.33 + 0.03, k * 1.33 + 0.07, 2.02, 2.06, f, f + 1.05, C('#aeb4b5'), METAL);
  }
  for (const u of [2.7, 5.2]) beam(m, bay, u, u + 0.1, 1.9, 2, 24, roofAt(33, 4), WHITE, METAL);
  wall(m, P(35.45, 2), P(35.45, -8.35), P(30, -4), low, BAND, [[3.2, 2.2, F2 + 0.7, F2 + 2.05], [7.6, 1.4, F2 + 0.7, F2 + 2.05], [3.2, 2.2, F1 + 0.7, F1 + 2.05], [7.6, 1.4, F1 + 0.7, F1 + 2.05]]);

  // The street side: plain render with a band of dark boards under the higher part of the roof.
  const both = (u: number, w: number, lo: number, hi: number) => [[u, w, F2 + lo, F2 + hi], [u, w, F1 + lo, F1 + hi]];
  wall(m, P(0, -8.35), P(12.8, -8.35), mid, low, BAND, [[3.3, 1.5, F2 + 1.2, F2 + 1.85], [3, 1.9, F1 + 0.6, F1 + 2.05], ...both(7.8, 1.6, 0.7, 2.05), [11.4, 1.5, F2 + 0.7, F2 + 2.05], [10.3, 1.2, F1 + 0.95, F1 + 1.5], [12, 0.9, F1 + 0.6, F1 + 1.9, 1], [8.8, 1.1, 24.05, F1 - 0.2, 1]]);
  wall(m, P(12.8, -9.05), P(20.96, -9.05), mid, low, BAND, [[1, 0.6, F2 + 1.2, F2 + 1.75, 1], ...both(4.8, 1.8, 0.65, 2.05), [1.9, 1, 24.05, F1 - 0.2, 1]]);
  for (const u of [12.8, 20.96]) wall(m, P(u, -8.35), P(u, -9.05), P(17, -8.7), low, BAND, []);
  wall(m, P(20.96, -8.35), P(35.45, -8.35), mid, low, BAND, [...both(2.4, 1.5, 0.7, 2.05), ...both(5.6, 1.7, 0.7, 2.05), ...both(8.6, 1.2, 1.1, 1.75), ...both(11.6, 0.7, 1.1, 1.7), [13.4, 1, F1 + 0.4, F1 + 1.9, 1]]);
  // The north end above the wing on the corner.
  wall(m, P(0, 0), P(0, -8.35), mid, low, BAND, [[2.6, 1.1, F2 + 0.7, F2 + 2.05], [6.2, 1.1, F2 + 0.7, F2 + 2.05]]);

  const top = (x: number, z: number) => roofAt((x - 377.6) * U[0] + (z + 611.4) * U[1], alongV(x, z)) + 0.04;
  const old = clockwise([P(0, 0), P(20.98, 0), P(20.98, -8.35), P(20.96, -9.05), P(12.8, -9.05), P(12.8, -8.35), P(0, -8.35)]), south = clockwise([P(21, 0), P(28.1, 0), P(28.1, 3.5), P(30.8, 3.5), P(30.8, 2), P(35.45, 2), P(35.45, -8.35), P(21, -8.35)]);
  const toGarden = (w: { nx: number; nz: number }) => w.nx * -U[1] + w.nz * U[0] > 0.9;
  walls(m, old, BAND, top, DARK, STYLE.plain, TEXTURE.wood, 0, 3, 0.31, toGarden); walls(m, old, BAND, top, RENDER, STYLE.plain, TEXTURE.plaster, 0, 3, 0.3, (w) => !toGarden(w)); walls(m, south, BAND, top, RENDER, STYLE.plain, TEXTURE.plaster);
  sheet(m, -0.3, 21.1, -9.4, 0.35, roofAt); sheet(m, 21.1, 35.8, -8.7, 0.35, roofAt); sheet(m, 27.8, 35.8, 0.35, 4.2, roofAt);
  // Chimneys, skylights and rainwater pipes.
  const stack = (u: number, v: number, l: number, w: number, y0: number, y1: number, c: THREE.Color) => { const [x, z] = P(u, v); box(m, x, z, U[0], U[1], l, w, y0, y1, c, 0.3, STYLE.metal); };
  stack(21.6, -8.75, 0.62, 0.42, 22.5, 32.2, C('#8d877c')); stack(21.6, -8.75, 0.62, 0.42, 32.2, 35.1, TEAL); stack(21.6, -8.75, 0.78, 0.58, 35.1, 35.25, TEAL);
  for (const [u, v] of [[8.4, -4.4], [23.5, -4.2], [27.8, -4.6], [31.6, -1]]) { stack(u, v, 0.4, 0.3, 32, 33.9, ROOF); stack(u, v, 0.5, 0.4, 33.9, 33.98, FRAME); }
  for (const u of [15.9, 18.2]) { stack(u, -5, 0.62, 0.62, 32.3, 33.35, FRAME); stack(u, -5, 0.52, 0.52, 33.35, 33.42, C('#c9d3d4')); }
  for (const [u, v] of [[0.12, 0.09], [27.9, 0.09], [35.3, -8.45], [0.12, -8.45]]) stack(u, v, 0.045, 0.045, 23, roofAt(u, v), FRAME);

  // The wing at the corner of the street, with the garages facing the drive.
  const wing = [P(-5.75, -8.4), P(-5.75, 0.16), P(-1.54, 2.47), P(0, 0)], inside = P(-2.5, -4), eave = 28.7;
  const doors = wall(m, wing[0], P(0, -8.4), inside, 21.8, eave, [[1.6, 1.3, F1 + 0.35, F1 + 1.3], [4.2, 1.8, F1 + 0.35, F1 + 1.5]]);
  for (const u of [1.55, 4.2]) { beam(m, doors, u - 1.15, u + 1.15, 0, 0.05, 22.9, 25.25, TIMBER, BOARDS); for (let k = 0; k < 4; k++) beam(m, doors, u - 1.1, u + 1.1, 0.05, 0.07, 23.05 + k * 0.56, 23.09 + k * 0.56, DARK); }
  wall(m, wing[0], wing[1], inside, 21.8, eave, [[2.4, 1.8, F1 + 0.4, F1 + 1.55], [6, 1.8, F1 + 0.4, F1 + 1.55]]);
  wall(m, wing[1], wing[2], inside, 21.8, eave, [[2.4, 1.5, F1 + 0.4, F1 + 1.55]]);
  wall(m, wing[2], wing[3], inside, 21.8, eave, [[1.3, 0.95, 24.5, 26.5, 1]]);
  const ring = clockwise([[...P(-6.05, -8.7)], P(-6.05, 0.4), P(-1.5, 2.85), P(0.02, 0.05), P(0.02, -8.7)] as P2[]);
  walls(m, ring, eave - 0.02, eave + 0.2, FRAME, STYLE.metal, 0); cap(m, ring, eave + 0.2, ROOF, STYLE.sheet); cap(m, ring, eave - 0.02, DARK, STYLE.plain, false);
}

function garden(m: Mesher, t: Terrain) {
  const [gate, steep, corner] = t.flights.slice(7, 11);
  // Concrete flights with treads of natural stone. Some risers carry the painted black and white squares.
  for (const f of [gate, steep, corner]) if (f) {
    const l = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]), ux = (f.b[0] - f.a[0]) / l, uz = (f.b[1] - f.a[1]) / l, rise = (f.b[2] - f.a[2]) / f.n, run = l / f.n, tint = new THREE.Color();
    for (let i = 0; i < f.n; i++) {
      const at = (i + 0.5) * run, x = f.a[0] + ux * at, z = f.a[1] + uz * at, y = f.a[2] + rise * (i + 1);
      box(m, x, z, ux, uz, run / 2, f.w / 2, f.a[2] - 0.8, y - 0.055, C('#8f8c86'), 0.2);
      const k = 0.85 + 0.25 * Math.abs(Math.sin(i * 7.3)), s = side([x - uz * f.w / 2, z + ux * f.w / 2], [x + uz * f.w / 2, z - ux * f.w / 2], [x + ux, z + uz]);
      beam(m, s, -0.03, f.w + 0.03, -run / 2 - 0.01, run / 2 + 0.03, y - 0.055, y, tint.copy(STONE).multiplyScalar(k), ROCKY);
      if (i % 2 === 0 || f !== corner) continue;
      const n = 12; for (let q = 0; q < n; q++) for (let j = 0; j < 2; j++) beam(m, s, (q * f.w) / n, ((q + 1) * f.w) / n, run / 2 - 0.01, run / 2 + 0.006, y - 0.055 - ((j + 1) * (rise - 0.055)) / 2, y - 0.055 - (j * (rise - 0.055)) / 2, (q + j) % 2 ? WHITE : FRAME, FLAT);
    }
  }
  // A thin iron handrail up the steep flight.
  if (steep) for (let k = 0; k <= 5; k++) {
    const g = k / 5, x = steep.a[0] + (steep.b[0] - steep.a[0]) * g + 0.68, z = steep.a[1] + (steep.b[1] - steep.a[1]) * g, y = steep.a[2] + (steep.b[2] - steep.a[2]) * g; box(m, x, z, 1, 0, 0.014, 0.014, y - 0.3, y + 0.95, FRAME, 0.2, STYLE.metal);
    if (k < 5) { const s = side([x, z], [x + (steep.b[0] - steep.a[0]) / 5, z + (steep.b[1] - steep.a[1]) / 5], [x + 5, z]), r = (steep.b[2] - steep.a[2]) / 5, q = (u: number, o: number, v: number) => { const near = Math.abs(s.at(0, 0, 0)[2] - z) < 0.01 ? u : 1 - u; return s.at(near * s.len, o, y + u * r + v); };
      for (const [o, v, o2, v2] of [[-0.02, 0.93, -0.02, 0.97], [-0.02, 0.97, 0.02, 0.97], [0.02, 0.97, 0.02, 0.93]]) m.face([q(0, o, v), q(1, o, v), q(1, o2, v2), q(0, o2, v2)], FRAME, METAL, false); }
  }

  // The gate: brick pillars under stone caps, an iron gate standing open, and the plate given by the district society.
  for (const [k, [x, z]] of ([[370.5, -587.35], [370.32, -588.72]] as P2[]).entries()) {
    const y = t.ground(x, z), s = side([x - 0.24, z - 0.24], [x - 0.24, z + 0.24], [x, z]);
    walls(m, clockwise([[x - 0.24, z - 0.24], [x + 0.24, z - 0.24], [x + 0.24, z + 0.24], [x - 0.24, z + 0.24]]), y - 0.5, y + 1.45, BRICK, STYLE.plain, TEXTURE.brick, 0, 3, 0.3); box(m, x, z, 1, 0, 0.31, 0.31, y + 1.45, y + 1.54, STONE, 0.3);
    if (k === 0) beam(m, s, 0.09, 0.39, 0, 0.015, y + 1, y + 1.2, C('#b9a36a'), METAL);
  }
  { const [x, z] = [370.55, -587.62], y = t.ground(x + 0.6, z); for (let k = 0; k <= 8; k++) box(m, x + 0.05 + k * 0.125, z, 1, 0, 0.009, 0.009, y + 0.1, y + 1.05 + 0.12 * Math.sin((k / 8) * Math.PI), FRAME, 0.2, STYLE.metal); for (const h of [0.14, 0.95]) box(m, x + 0.55, z, 1, 0, 0.53, 0.014, y + h, y + h + 0.035, FRAME, 0.2, STYLE.metal); }

  // The white terrace at the south end, a low wall round it, and a seat in the corner under climbing roses.
  const y = 24.05, floor = clockwise([P(28.2, 6.75), P(28.2, 3.5), P(30.8, 3.5), P(30.8, 2), P(35.8, 2), P(35.8, 6.75)]);
  walls(m, floor, y - 1.4, y, WHITE, STYLE.plain, TEXTURE.concrete); cap(m, floor, y, C('#d8d4c9'), STYLE.plain);
  const front = side(P(29.9, 6.75), P(35.8, 6.75), P(32, 4)), end = side(P(35.8, 3.2), P(35.8, 6.75), P(32, 4));
  for (const s of [front, end]) { beam(m, s, 0, s.len, -0.22, 0.02, y, y + 0.5, WHITE, PLASTER); beam(m, s, -0.03, s.len + 0.03, -0.26, 0.06, y + 0.5, y + 0.56, STONE, ROCKY); }
  const seat = (u: number, v: number, l: number, w: number, lo: number, hi: number, c: THREE.Color) => { const [x, z] = P(u, v); box(m, x, z, U[0], U[1], l, w, y + lo, y + hi, c, 0.3); };
  for (let k = 0; k < 4; k++) seat(33.9, 6.35 - k * 0.12, 1.1, 0.05, 0.42, 0.46, C('#8d6f50')); for (const u of [32.95, 34.85]) seat(u, 6.17, 0.04, 0.2, 0, 0.42, TIMBER); for (const h of [0.62, 0.76, 0.9]) seat(33.9, 6.46, 1.1, 0.015, h, h + 0.08, C('#8d6f50'));
  seat(33.7, 5.1, 0.5, 0.36, 0.68, 0.72, C('#8d6f50')); for (const [a, b] of [[-0.42, -0.28], [0.42, -0.28], [-0.42, 0.28], [0.42, 0.28]]) seat(33.7 + a, 5.1 + b, 0.025, 0.025, 0, 0.68, TIMBER);
  for (const u of [32.4, 35.5]) for (const v of [4.7, 6.45]) seat(u, v, 0.045, 0.045, 0, 2.25, TIMBER);
  for (const v of [4.7, 6.45]) seat(33.95, v, 1.7, 0.035, 2.25, 2.34, TIMBER); for (let k = 0; k < 6; k++) seat(32.5 + k * 0.6, 5.57, 0.025, 1.05, 2.34, 2.4, TIMBER);
  for (const [u, v, r, h] of POTS) { const [x, z] = P(u, v), round = (q: number): P2[] => Array.from({ length: 14 }, (_, k) => [x + Math.cos((k / 14) * 6.2832) * q, z + Math.sin((k / 14) * 6.2832) * q]); lump(m, round(r), y, y + h - 0.05, C('#a4583c'), TEXTURE.render); walls(m, clockwise(round(r * 1.1)), y + h - 0.09, y + h, C('#a4583c'), STYLE.plain, TEXTURE.render); cap(m, clockwise(round(r * 1.1)), y + h, C('#2c221a'), STYLE.plain); }

  // Slabs of slate on the little yard by the corner, and a curved white wall beside it.
  { let k = 0; for (let x = 374.9; x < 380.4; x += 0.62) for (let z = -611.4; z < -602.6; z += 0.5) { const q: P2 = [x + (k++ % 2) * 0.3, z]; if (!inRing(q, PATIO)) continue; const g = t.ground(...q), n = 0.82 + 0.3 * Math.abs(Math.sin(x * 13 + z * 7)); const c = C('#8b9092').multiplyScalar(n), p = [[-0.295, -0.235], [0.295, -0.235], [0.295, 0.235], [-0.295, 0.235]].map(([a, b]) => [q[0] + a, t.ground(q[0] + a, q[1] + b) + 0.03, q[1] + b]), low = p.map(([a, , b]) => [a, g - 0.2, b]); m.face(p, c, [STYLE.plain, TEXTURE.stone, 0.3]); p.forEach((v, i) => { const j = (i + 1) % 4; m.face([v, p[j], low[j], low[i]], c, FLAT, false); }); } }
  const curve = Array.from({ length: 9 }, (_, k): P2 => { const a = k / 8; return [374.3 + 1 * a + 0.9 * Math.sin(a * 2.6) * -0.6, -610.6 + 6.4 * a]; });
  for (let i = 1; i < curve.length; i++) { const s = side(curve[i - 1], curve[i], [378, -607]), h = Math.min(t.ground(...curve[i]), t.ground(...curve[i - 1])); beam(m, s, -0.02, s.len + 0.02, -0.24, 0, h - 0.4, h + 0.55, WHITE, PLASTER); beam(m, s, -0.03, s.len + 0.03, -0.27, 0.03, h + 0.55, h + 0.61, BRICK, BRICKS); }

  // The pond: dark water in a hollow of the rock. The stones round it are laid by `stonework`.
  cap(m, clockwise(shoreOf(1.28)), waterLevel(t), C('#17211d'), STYLE.metal);
  // The old cherry leans on a prop.
  { const y0 = t.ground(385.3, -587.9); box(m, 385.3, -587.9, 1, 0, 0.045, 0.045, y0 - 0.2, y0 + 1.9, C('#7a6248'), 0.3); box(m, 385.3, -587.9, 0.8, -0.6, 0.2, 0.05, y0 + 1.9, y0 + 1.97, C('#7a6248'), 0.3); }
  // Lamps shaped like small beehives beside the paths.
  for (const [x, z] of [[375, -587.6], [380.6, -589.1], [374.6, -598.6], [388, -584.4]] as P2[]) { const g = t.ground(x, z); box(m, x, z, 1, 0, 0.04, 0.04, g - 0.1, g + 0.45, FRAME, 0.2, STYLE.metal); for (let k = 0; k < 4; k++) box(m, x, z, 0.8, 0.6, 0.11 - k * 0.012, 0.11 - k * 0.012, g + 0.45 + k * 0.055, g + 0.48 + k * 0.055, WHITE, 0.2, STYLE.metal); }

  // A fence of dark boards on edge between the drive and the neighbour's yard.
  for (let i = 1; i < FENCE.length; i++) {
    const [a, b] = [FENCE[i - 1], FENCE[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 2));
    for (let k = 0; k < n; k++) { const p = (q: number): P2 => [a[0] + ((b[0] - a[0]) * q) / n, a[1] + ((b[1] - a[1]) * q) / n], s: Side = side(p(k), p(k + 1), [440, -630]), h = Math.max(t.ground(...p(k)), t.ground(...p(k + 1))); beam(m, s, 0, 0.1, -0.1, 0, h - 0.8, h + 1.15, DARK, BOARDS); for (let j = 0; j < 5; j++) beam(m, s, 0, s.len, 0, 0.03, h + 0.12 + j * 0.21, h + 0.28 + j * 0.21, TIMBER, BOARDS); }
  }
}

/** Flower pots on the terrace: place in the house's axes, radius and height. */
export const POTS = [[29, 6.2, 0.3, 0.5], [31.3, 6.2, 0.24, 0.4], [35.2, 3.1, 0.34, 0.55], [31.2, 2.6, 0.22, 0.36]] as const;
export const onTerrace = (u: number, v: number) => P(u, v);
const inRing = ([x, z]: P2, r: P2[]) => { let on = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; return on; };
export const onPatio = (x: number, z: number) => inRing([x, z], PATIO);

/** One stone laid by hand: its middle, half sizes, turn, and which shape. */
export interface Laid { x: number; y: number; z: number; sx: number; sy: number; sz: number; turn: number; shape: number; shade: number }
/** Rubble walls, the slabs of the paths, and the rim of the pond. */
export function stonework(t: Terrain): Laid[] {
  let seed = 4711;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }, out: Laid[] = [];
  const rubble = (line: P2[], high: number, size: number, thick: number, drop = 0) => {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, rows = Math.ceil((high + drop) / (size * 0.7));
      for (let r = 0; r < rows; r++) for (let u = -rand() * size * 0.5; u < len;) {
        const l = size * (0.75 + 0.9 * rand()), at = Math.min(len, Math.max(0, u + l / 2)), x = a[0] + ux * at, z = a[1] + uz * at, h = size * 0.72;
        out.push({ x: x - uz * (rand() - 0.5) * 0.08, y: t.ground(x, z) - drop + (r + 0.35) * h * 0.97 + (rand() - 0.5) * 0.05, z: z + ux * (rand() - 0.5) * 0.08, sx: l * 0.52, sy: h * 0.70, sz: thick * (0.95 + 0.25 * rand()), turn: Math.atan2(-uz, ux) + (rand() - 0.5) * 0.12, shape: Math.floor(rand() * 5), shade: 0.72 + 0.42 * rand() });
        u += l * 0.93;
      }
    }
  };
  for (const l of STREET) rubble(l, 0.85, 0.40, 0.36, 0.2);
  rubble(BEND, 0.55, 0.34, 0.30, 0.15); rubble(YARD, 0.35, 0.62, 0.45, 1.5);
  // Flagstones, in steps that suit a slow walk, with narrower ones between.
  for (const p of PATHS) for (let i = 1; i < p.length; i++) {
    const [a, b] = [p[i - 1], p[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    for (let u = 0.2; u < len; u += 0.46) for (const o of [-0.27, 0.27]) { if (rand() < 0.04) continue; const d = o + (rand() - 0.5) * 0.08, x = a[0] + ux * u - uz * d, z = a[1] + uz * u + ux * d; if (alongV(x, z) > 1.5 && alongV(x, z) < 7.1 && (x - 377.6) * U[0] + (z + 611.4) * U[1] > 27.9) continue; out.push({ x, y: t.ground(x, z) + 0.002, z, sx: 0.205 + 0.035 * rand(), sy: 0.032, sz: 0.235 + 0.04 * rand(), turn: Math.atan2(-uz, ux) + (rand() - 0.5) * 0.5, shape: Math.floor(rand() * 5), shade: 0.95 + 0.3 * rand() }); }
  }
  const level = waterLevel(t);
  for (const [x, z] of shoreOf(1.32)) out.push({ x, y: level - 0.04, z, sx: 0.24 + 0.10 * rand(), sy: 0.20 + 0.10 * rand(), sz: 0.22 + 0.08 * rand(), turn: rand() * 6.28, shape: Math.floor(rand() * 5), shade: 0.72 + 0.3 * rand() });
  // Loose stones that hold the beds in place.
  for (const [x, z, n] of [[378.6, -585.6, 6], [381.6, -590.4, 5], [386.8, -582.6, 6], [373, -590.6, 6], [378.4, -598.4, 5], [392.6, -578.2, 5], [399.4, -581, 6], [371, -603, 5]]) for (let k = 0; k < n; k++) { const a = rand() * 6.28, d = 0.3 + rand() * 1.1, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, r = 0.14 + 0.26 * rand() ** 2; out.push({ x: px, y: t.ground(px, pz) + r * 0.15, z: pz, sx: r * 1.3, sy: r, sz: r * 1.1, turn: a * 3, shape: Math.floor(rand() * 5), shade: 0.75 + 0.35 * rand() }); }
  return out;
}

export function bjerges(m: Mesher, _: Building, t: Terrain) { house(m); garden(m, t); }
