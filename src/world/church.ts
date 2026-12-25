// Lauttasaari church of 1958 by Keijo Petäjä: the hall with its box of glass and copper, the low parish wings, the bell tower, and the yard with stairs of grey granite, ramps beside them, low walls and a pool with a boulder in it.
// Places and heights come with the map from tools/map/church.py.
import * as THREE from 'three';
import { box, type Mesher } from './buildings';
import type { Building } from './data';
import { front, look, type Win } from './kit';
import { baseOf, beam, C, cap, chance, clockwise, FLAT, glass, grow, ledge, METAL, outward, type P2, pane, type Side, side, sidesOf, walls } from './shapes';
import { STYLE, TEXTURE } from './styles';
import type { Terrain } from './terrain';

const COPPER = C('#8fae9d'), OLD_COPPER = C('#5f8474'), DARK_COPPER = C('#2c3a34'), PALE = C('#d6cebb'), PANEL = [STYLE.plain, TEXTURE.concrete, 0.3], MULLION = C('#4a2d26'), BRONZE = C('#30261f');
/** Walls of red granite blocks; places as in tools/map/church.py. The last number is how far they stand above the ground behind them. */
const RED: { line: P2[]; behind: P2; over: number; bed: number }[] = [
  { line: [[-541.34, -171.08], [-515.35, -165.2], [-510.95, -164.2], [-514.14, -150.14]], behind: [-527, -156], over: 0.3, bed: 2.3 },
  { line: [[-428.48, -122.14], [-416.27, -119.59], [-411.16, -144.37], [-411.29, -144.71], [-428.99, -148.52], [-448.03, -152.43], [-460.9, -154.56], [-495.91, -161.87], [-499.83, -141.87]], behind: [-458, -138], over: 0.12, bed: 1.7 },
  { line: [[-437.04, -166.14], [-477.94, -174.67], [-486.5, -176.61], [-497.88, -179.12], [-512.2, -182.26], [-506.88, -210.21]], behind: [-470, -215], over: 0.5, bed: 0 },
];
const GRANITE = C('#a9a7a1'), RISER = C('#5d5c59'), SMOOTH = C('#94938e'), STONE = [STYLE.plain, TEXTURE.concrete, 0.3];
/** The first of its stairs in the map's list. */
export const FIRST = 11, COUNT = 22;
const POOL: P2[] = [[-564.9, -182.5], [-555.1, -180.7], [-557.2, -170.7], [-566.9, -172.7]], WALLS: [P2, P2][] = [[[-562.4, -187.9], [-529.05, -181.05]], [[-555.25, -167.0], [-552.1, -180.0]]];

/** Concrete cast in panels, with their joints. */
const cast = (m: Mesher, s: Side, u0: number, u1: number, y0: number, y1: number, o = 0) => pane(m, s, u0, u1, y0, y1, o, PALE, PANEL, 1.6, 1.2);

export function church(m: Mesher, b: Building, t: Terrain) {
  const ring = outward(b);
  if (b.h > 12) { hall(m, t); churchyard(m, t); return; }
  // The wings: two storeys of pale panels, the upper one behind a band of dark copper with wide windows, and a gutter of green copper.
  const f = m.fine ?? m, y = baseOf(ring, t), low = Math.min(...ring.map(([x, z]) => t.ground(x, z))) - 1.2, below = look('#d6cebb', TEXTURE.concrete, '#5a3a29'), above = look('#33443c', TEXTURE.metal, '#4a3226');
  for (const s of sidesOf(ring)) {
    if (s.len < 0.3) continue;
    const n = Math.floor((s.len - 1.4) / 3.3), at = (k: number) => s.len / 2 + (k - (n - 1) / 2) * 3.3, out = (u: number) => { const p = s.at(u, 0.6, 0); return t.ground(p[0], p[2]); }, lower: Win[] = [], upper: Win[] = [], doors: Win[] = [];
    for (let k = 0; k < n; k++) {
      const u = at(k), g = out(u), p = s.at(u, 1.2, 0), yard = p[0] > -575 && p[0] < -531 && p[2] > -194 && p[2] < -153;
      // Two doors open on the courtyard.
      if (yard && n > 8 && k === Math.floor(n * 0.35)) { doors.push([u, 1.9, g + 0.08, g + 2.4, 2, 1]); beam(f, s, u - 1.5, u + 1.5, 0, 1.3, g + 2.75, g + 2.9, COPPER, METAL); } else if (g < y + 0.7) lower.push([u, 1.6, y + 1.0, y + 2.6, 2, 1]);
      if (g < y + 4) upper.push([u, 2.6, y + 4.9, y + 6.3, 3, 1]);
    }
    front(m, s, low, y + 3.9, lower, below, doors, C('#4a3022')); front(m, s, y + 3.9, y + 7.35, upper, above);
    beam(f, s, 0, s.len, 0, 0.06, y + 3.84, y + 3.95, COPPER, METAL);
    if (s.len > 6) for (const u of [0.35, s.len - 0.35]) beam(f, s, u - 0.05, u + 0.05, 0.05, 0.15, out(u), y + 7.4, OLD_COPPER, METAL);
  }
  ledge(m, ring, 0.45, y + 7.35, y + 7.72, COPPER, STYLE.metal); cap(m, grow(ring, 0.45), y + 7.72, COPPER, STYLE.sheet);
}

/** The hall: concrete all round, a band of windows high on the courtyard side, and towards the avenue seven bays of glass that hang out over the doors. */
function hall(m: Mesher, t: Terrain) {
  const f = m.fine ?? m, NW: P2 = [-560.43, -160.91], SW: P2 = [-565.03, -139.83], SE: P2 = [-530.26, -132.28], NE: P2 = [-526.4, -152.82], S0: P2 = [-530.26, -134.64], ring = clockwise([NW, SW, SE, S0, NE]), mid: P2 = [-545, -146];
  const y = t.ground(-522.4, -147), low = Math.min(...ring.map(([x, z]) => t.ground(x, z))) - 1.5, TOP = y + 15.5, north = side(NE, NW, mid), south = side(SW, SE, mid), west = side(NW, SW, mid), east = side(S0, NE, mid), W = east.len;
  cast(m, west, 0, west.len, low, TOP);
  // South: a strip of windows just under the roof.
  cast(m, south, 0, south.len, low, y + 13.2); glass(m, south, 0, south.len, y + 13.2, y + 14.2, -0.12, 1.5, 1, 0.42); cast(m, south, 0, south.len, y + 14.2, TOP); beam(m, south, 0, south.len, -0.3, 0, y + 13.12, y + 13.2, COPPER, METAL);
  for (let u = 0; u <= south.len; u += south.len / 23) beam(f, south, u - 0.05, u + 0.05, -0.12, 0, y + 13.2, y + 14.2, MULLION, METAL);
  // North: eight wide windows between piers of dark copper.
  const N = north.len; cast(m, north, 0, N, low, y + 9.5); beam(m, north, 0, N, 0, 0.12, y + 9.5, y + 9.66, COPPER, METAL); glass(m, north, 0, N, y + 9.6, y + 14.35, -0.2, N / 32, 1.58, 0.42); pane(m, north, 0, N, y + 14.35, TOP, 0, DARK_COPPER, [STYLE.sheet, 0, 0.3]);
  for (let k = 0; k <= 32; k++) { const u = (N * k) / 32, wide = k % 4 ? 0.05 : 0.38; beam(k % 4 ? f : m, north, Math.max(0, u - wide), Math.min(N, u + wide), -0.2, k % 4 ? -0.08 : 0.05, y + 9.6, y + 14.35, k % 4 ? MULLION : DARK_COPPER, METAL); }
  for (const h of [11.18, 12.76]) beam(f, north, 0, N, -0.2, -0.09, y + h - 0.05, y + h + 0.05, MULLION, METAL);

  // Towards the avenue. Ground floor: small red-brown tiles set upright, bronze doors, and a strip of windows under the box.
  const OUT = 1.15, upright = (u0: number, u1: number, y0: number, y1: number) => { const p: [number, number][] = [[u0, y0], [u0, y1], [u1, y1], [u1, y0]]; m.quad(p.map(([u, h]) => east.at(u, 0, h)), [-east.dz, 0, east.dx], C('#5c3b30'), p.map(([u, h]) => [h - low, u + 1, 0, 3]), [STYLE.plain, TEXTURE.brick, 0.4]); };
  const d0 = W - 11.5, d1 = W - 7.2; upright(0, d0, low, y + 2.85); upright(d1, W, low, y + 2.85); pane(m, east, d0, d1, low, y + 2.85, -0.12, BRONZE, METAL);
  for (const [a, b] of [[0, -0.12], [-0.12, 0]] as [number, number][]) { const u = a === 0 ? d0 : d1; m.face([east.at(u, a, low), east.at(u, a, y + 2.85), east.at(u, b, y + 2.85), east.at(u, b, low)], BRONZE, METAL, false); }
  for (let k = 0; k < 4; k++) {
    const w = (d1 - d0) / 4, u = d0 + k * w, h = k % 2 ? u + 0.1 : u + w - 0.1; beam(f, east, u + 0.02, u + w - 0.02, -0.1, -0.04, y + 0.03, y + 2.78, BRONZE, METAL);
    for (let i = 1; i < 6; i++) beam(f, east, u + (w * i) / 6 - 0.012, u + (w * i) / 6 + 0.012, -0.04, -0.015, y + 0.12, y + 2.7, C('#4d3d30'), METAL); beam(f, east, h - 0.02, h + 0.02, 0, 0.04, y + 0.75, y + 1.75, C('#b08a4e'), METAL);
  }
  beam(m, east, d0 - 0.3, d1 + 0.3, 0, 1.9, y - 0.25, y + 0.02, C('#8b8882'), STONE);
  glass(m, east, 0, W, y + 2.85, y + 3.9, -0.1, 0.88, 1.05, 0.66); beam(m, east, 0, W, -0.1, 0.05, y + 2.8, y + 2.92, BRONZE, METAL); for (let k = 0; k <= 21; k++) { const wide = k % 3 ? 0.025 : 0.07, u = (W * k) / 21; beam(k % 3 ? f : m, east, Math.max(0, u - wide), Math.min(W, u + wide), -0.1, 0, y + 2.85, y + 3.9, BRONZE, METAL); }
  // The box: dark copper with fine ribs, a pale band, glass three panes by three in each bay, and a cornice.
  m.face([east.at(0, 0, y + 3.9), east.at(W, 0, y + 3.9), east.at(W, OUT, y + 3.9), east.at(0, OUT, y + 3.9)], C('#8b8375'), FLAT, false);
  pane(m, east, 0, W, y + 3.9, y + 6.1, OUT, DARK_COPPER, METAL); for (let h = 4.02; h < 6.05; h += 0.16) beam(f, east, 0, W, OUT, OUT + 0.03, y + h, y + h + 0.05, DARK_COPPER.clone().multiplyScalar(1.35), METAL);
  beam(m, east, 0, W, OUT - 0.05, OUT + 0.06, y + 6.1, y + 6.55, COPPER, METAL); glass(m, east, 0, W, y + 6.55, y + 14.35, OUT, W / 21, 2.6, 0.42);
  for (let k = 0; k <= 21; k++) { const u = (W * k) / 21; if (k % 3) beam(f, east, u - 0.04, u + 0.04, OUT, OUT + 0.08, y + 6.55, y + 14.35, MULLION, METAL); else { beam(m, east, u - 0.09, u + 0.09, OUT - 0.1, OUT + 0.24, y + 3.9, y + 14.4, DARK_COPPER, METAL); beam(f, east, u - 0.045, u + 0.02, OUT + 0.2, OUT + 0.245, y + 5 + (k % 4), y + 14.4, OLD_COPPER, METAL); } }
  for (const h of [9.2, 11.8]) beam(f, east, 0, W, OUT, OUT + 0.07, y + h - 0.05, y + h + 0.05, MULLION, METAL);
  for (const u of [0, W]) for (const k of [0, 1]) { const p = [east.at(u, 0, y + 3.9), east.at(u, OUT, y + 3.9), east.at(u, OUT, TOP), east.at(u, 0, TOP)]; m.face(k ? p : p.reverse(), DARK_COPPER, METAL, false); }
  beam(m, east, -0.05, W + 0.05, -0.3, OUT + 0.3, y + 14.35, TOP, COPPER, METAL); for (let u = 0.2; u < W; u += 0.42) beam(f, east, u, u + 0.03, OUT + 0.3, OUT + 0.33, y + 14.4, TOP, OLD_COPPER, METAL);
  // Slabs of concrete stand free at both ends of it.
  for (const [u0, u1] of [[-0.95, -0.06], [W + 0.06, W + 0.85]]) { for (let h = -1.2; h < 9.4; h += 1.6) for (const [a, b] of [[0, 1.2], [1.2, 1.6]]) beam(m, east, u0, u1, -0.3, 1.32, y + h + a + 0.012, Math.min(y + 9.5, y + h + b), C('#c5b8a2').multiplyScalar(0.97 + 0.06 * chance(u1, h + a)), STONE); beam(m, east, u0 + 0.02, u1 - 0.02, -0.28, 1.3, y - 1.2, y + 9.48, C('#8d857a'), STONE); }
  walls(m, ring, TOP - 0.02, TOP + 0.3, COPPER, STYLE.metal, 0); cap(m, ring, TOP + 0.3, OLD_COPPER, STYLE.sheet);
}

/** Two slabs of concrete in a coat of copper at the top, with stairs and bars between them. The heights were measured from photographs. */
export function bellTower(m: Mesher, t: Terrain) {
  const [cx, cz] = [-543.95, -170.55], ux = 0.978, uz = 0.21, base = t.ground(cx, cz), f = m.fine ?? m, CLAD = 38.6, H = 49.2, white = C('#dcd3bf');
  const at = (u: number, v: number): P2 => [cx + ux * u - uz * v, cz + uz * u + ux * v], put = (g: Mesher, u: number, v: number, l: number, w: number, y0: number, y1: number, c: THREE.Color, kind = STYLE.metal as number) => { const [x, z] = at(u, v); box(g, x, z, ux, uz, l, w, base + y0, base + y1, c, 0.31, kind); };
  for (const s of [-1, 1]) {
    // Courses of 1.2 and 0.4 m, then copper with standing fins.
    for (let y = -1.6; y < CLAD; y += 1.6) for (const [a, b] of [[0, 1.2], [1.2, 1.6]]) put(m, 0, s * 1.95, 2.55, 0.48, y + a + 0.025, Math.min(CLAD, y + b), white.clone().multiplyScalar(0.97 + 0.06 * chance(s + 2, y + a)), STYLE.plain);
    put(m, 0, s * 1.95, 2.52, 0.45, -2, CLAD, C('#8d857a'), STYLE.plain); put(m, 0, s * 1.95, 2.6, 0.53, CLAD, H, OLD_COPPER);
    for (let u = -2.55; u <= 2.56; u += 0.3) put(f, u, s * 2.5, 0.022, 0.06, CLAD, H + 0.04, COPPER); for (const e of [-1, 1]) for (const v of [-0.36, 0, 0.36]) put(f, e * 2.62, s * 1.95 + v, 0.05, 0.022, CLAD, H + 0.04, COPPER);
    for (const e of [-1, 1]) put(m, e * 2.3, s * 1.32, 0.22, 0.16, -1, 46, white, STYLE.plain);
  }
  // Landings with zigzag stairs between them, and upright bars on both open faces.
  for (let y = 3.2, k = 0; y < H - 1; y += 3.2, k++) {
    put(m, 0, 0, 2.3, 1.46, y - 0.16, y, C('#b9b09d'), STYLE.plain); for (const e of [-1, 1]) for (const h of [0.55, 1.05]) put(f, e * 2.42, 0, 0.03, 1.4, y + h - 0.02, y + h + 0.02, COPPER);
    const d = k % 2 ? 1 : -1; for (let i = 0; i < 16; i++) put(f, d * (-1.5 + (i + 0.5) * 0.19), d * 0.7, 0.13, 0.5, y - 3.2 + i * 0.2 + 0.06, y - 3.2 + (i + 1) * 0.2, C('#8f8a7d'), STYLE.plain);
  }
  for (const e of [-1, 1]) for (let i = 0; i < 10; i++) put(m, e * 2.46, -1.26 + i * 0.28, 0.035, 0.03, 2.4, H - 0.4, i % 3 ? COPPER : OLD_COPPER);
  put(m, 0, 0, 2.55, 1.46, H - 0.35, H, OLD_COPPER); for (const y of [H - 7, H - 4.2]) put(m, 0, 0, 0.6, 0.6, y, y + 1.3, C('#6b5a35'));
  // The cross climbs the face towards the avenue: two beams joined near the top, with two pairs of arms.
  const X = 2.72; for (const v of [-0.375, 0.375]) put(m, X, v, 0.12, 0.125, 34.3, 58.4, COPPER); for (const [y0, y1] of [[36, 36.25], [47.3, 48.4], [50.7, 57.5]]) put(m, X, 0, 0.07, 0.3, y0, y1, OLD_COPPER); for (const y of [54.3, 55.8]) put(m, X, 0, 0.13, 2.25, y - 0.14, y + 0.14, COPPER);
  // The clock has no face, only white marks and hands on the concrete to the north.
  const wall = side(at(-2.55, -2.43), at(2.55, -2.43), at(0, 0)), y = base + 32, line = (a: number, r0: number, r1: number, w: number, o: number) => { const s = Math.sin(a), c = Math.cos(a), p = (r: number, k: number) => wall.at(wall.len / 2 + s * r + c * k, o, y + c * r - s * k); m.face([p(r0, -w), p(r1, -w), p(r1, w), p(r0, w)], C('#f3f1ea'), FLAT, false); };
  for (let k = 0; k < 12; k++) line((k * Math.PI) / 6, k % 3 ? 1.5 : 1.3, 1.85, k % 3 ? 0.075 : 0.12, 0.05); line(5.28, -0.25, 1.05, 0.085, 0.07); line(1.05, -0.3, 1.6, 0.06, 0.09);
}

/** Walls of rough red granite: blocks of many sizes laid in courses, and dry grass on the soil behind. */
function redWalls(m: Mesher, t: Terrain) {
  const f = m.fine ?? m, stone = [STYLE.plain, TEXTURE.rock, 1.5], tones = ['#b08c80', '#bd9a8c', '#a88072', '#a69c94', '#c4a898', '#9c7468'].map(C);
  RED.forEach(({ line, behind, over, bed }, w) => {
    for (let i = 1; i < line.length; i++) {
      const s = side(line[i - 1], line[i], behind); if (s.len < 0.6) continue;
      const n = Math.max(1, Math.round(s.len / 2.6)), g = (u: number, o: number) => { const p = s.at(u, o, 0); return t.ground(p[0], p[2]); };
      for (let k = 0; k < n; k++) {
        const u0 = (s.len * k) / n, u1 = (s.len * (k + 1)) / n, um = (u0 + u1) / 2, foot = Math.min(g(u0, 0.9), g(u1, 0.9)), high = Math.max(g(u0, -2.3), g(um, -2.3), g(u1, -2.3), bed ? 0 : g(um, 0.9)), top = high + over, seed = w * 31 + i * 7.3 + k;
        beam(m, s, u0, u1, -0.5, -0.025, foot - 0.6, top - 0.03, C('#7c645a'), stone);
        for (let y = foot - 0.3, r = 0; y < top - 0.02; r++) {
          let h = 0.26 + 0.2 * chance(seed, r); if (top - y - h < 0.2) h = top - y;
          for (let u = u0, q = 0; u < u1 - 0.01; q++) { let l = 0.35 + 0.75 * chance(seed + r, q + 5); if (u1 - u - l < 0.3) l = u1 - u; const out = 0.03 * chance(seed + r, q + 40); beam(f, s, u + 0.012, u + l - 0.012, y + h > top - 0.01 ? -0.52 : -0.03, 0.005 + out, y + 0.012, y + h - 0.012, tones[Math.floor(chance(seed + r * 3, q + 9) * 6)], stone); u += l; }
          y += h;
        }
        if (!bed) continue;
        // The soil behind lies level with what the wall holds up.
        const a = top - Math.min(over, 0.12), q = [s.at(u0, -0.48, a), s.at(u1, -0.48, a), s.at(u1, -bed, g(u1, -bed) + 0.03), s.at(u0, -bed, g(u0, -bed) + 0.03)]; m.face(q, C('#5a5636'), [STYLE.plain, TEXTURE.render, 0.6]);
        for (let j = 0; j < (u1 - u0) * 9; j++) { const u = u0 + (u1 - u0) * chance(seed, j + 60), o = -0.55 - (bed - 0.7) * chance(seed, j + 160), h = 0.25 + 0.4 * chance(seed, j + 260), k = 0.02 + 0.02 * chance(seed, j + 360), tip = s.at(u + 0.3 * (chance(seed, j + 460) - 0.5), o + 0.3 * (chance(seed, j + 560) - 0.5), a + h), p = [s.at(u - k, o, a - 0.03), s.at(u + k, o, a - 0.03), tip], c = C(j % 3 ? '#a4965e' : '#6f7a3c'); f.face(p, c, FLAT, false); f.face([...p].reverse(), c, FLAT, false); }
      }
    }
  });
  // The low wall on the inner side of the bed beside the terrace.
  const s = side([-541.7, -168.8], [-516.36, -162.4], [-525, -168]); for (let k = 0; k < 11; k++) { const u0 = (s.len * k) / 11, u1 = (s.len * (k + 1)) / 11, p = s.at((u0 + u1) / 2, 0.8, 0), y = t.ground(p[0], p[2]); beam(m, s, u0, u1 - 0.008, -0.25, 0.1, y - 0.5, y + 0.42, SMOOTH, STONE); }
  // Lanterns of copper on white posts, shade above shade.
  for (const [x, z] of [[-518.6, -160.2], [-516.6, -151.8], [-534.5, -164.6]]) { const y = t.ground(x, z); box(m, x, z, 1, 0, 0.035, 0.035, y - 0.3, y + 0.75, C('#dedbd2'), 0.3, STYLE.metal); for (let k = 0; k < 5; k++) { box(m, x, z, 1, 0, 0.075, 0.075, y + 0.72 + k * 0.1, y + 0.8 + k * 0.1, C('#ffe2ad'), 1, STYLE.metal); box(f, x, z, 1, 0, 0.17 - k * 0.012, 0.17 - k * 0.012, y + 0.79 + k * 0.1, y + 0.82 + k * 0.1, OLD_COPPER, 0.3, STYLE.metal); } }
}

export function churchyard(m: Mesher, t: Terrain) {
  redWalls(m, t);
  for (const { a, b, w, n } of t.flights.slice(FIRST, FIRST + COUNT)) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    if (!n) {
      // A ramp: one smooth slab with a kerb along both sides.
      const at = (s: number, o: number, y: number) => [a[0] + ux * s - uz * o, a[2] + ((b[2] - a[2]) * s) / l + y, a[1] + uz * s + ux * o], h = w / 2;
      m.face([at(0, -h, 0.03), at(l, -h, 0.03), at(l, h, 0.03), at(0, h, 0.03)], SMOOTH, STONE, true, [[0, 0], [l, 0], [l, w], [0, w]]);
      for (const e of [-1, 1]) { const o = e * (h - 0.06), p = [at(0, o - 0.06, 0.09), at(l, o - 0.06, 0.09), at(l, o + 0.06, 0.09), at(0, o + 0.06, 0.09)]; m.face(p, GRANITE, STONE); for (const f of [-1, 1]) { const q = [at(0, o + f * 0.06, -0.3), at(l, o + f * 0.06, -0.3), at(l, o + f * 0.06, 0.09), at(0, o + f * 0.06, 0.09)]; m.face(f > 0 ? q : q.reverse(), GRANITE, STONE, false); } }
      continue;
    }
    // Each step is a row of long blocks with a dark joint under its nose.
    const rise = (b[2] - a[2]) / n, run = l / n;
    for (let i = 0; i < n; i++) {
      const y = a[2] + rise * (i + 1), last = i === n - 1 ? 0.35 : 0, s0 = i * run, s1 = (i + 1) * run + last, mid = (s0 + s1) / 2, k = 0.93 + 0.12 * Math.abs(Math.sin(i * 5.7 + a[0]));
      box(m, a[0] + ux * (mid + 0.02), a[1] + uz * (mid + 0.02), ux, uz, (s1 - s0) / 2, w / 2 - 0.01, a[2] - 0.6, y - 0.05, RISER, 0.2, STYLE.plain);
      const s = side([a[0] - uz * (w / 2), a[1] + ux * (w / 2)], [a[0] + uz * (w / 2), a[1] - ux * (w / 2)], [a[0] + ux, a[1] + uz]), blocks = Math.max(1, Math.round(w / 1.7));
      for (let q = 0; q < blocks; q++) beam(m, s, (q * w) / blocks + 0.004, ((q + 1) * w) / blocks - 0.004, -s1, -s0 + 0.015, y - 0.05, y + (last ? 0.006 : 0), C('#a9a7a1').multiplyScalar(k * (0.96 + 0.08 * Math.abs(Math.sin(q * 3.1 + i)))), STONE);
    }
  }
  for (const [a, b] of WALLS) {
    const s = side(a, b, [a[0], a[1] - 9]), n = Math.round(s.len / 2.4);
    for (let k = 0; k < n; k++) { const u0 = (s.len * k) / n, u1 = (s.len * (k + 1)) / n, p = s.at((u0 + u1) / 2, 0, 0), y = t.ground(p[0], p[2]); beam(m, s, u0, u1 - 0.006, -0.25, 0.25, y - 0.5, y + 0.55, SMOOTH, STONE); beam(m, s, u0, u1 - 0.006, -0.29, 0.29, y + 0.55, y + 0.63, GRANITE, STONE); }
  }
  // The pool: a rim of slabs, dark water, and a boulder rising from the corner.
  const ring = clockwise(POOL), y = Math.max(...ring.map(([x, z]) => t.ground(x, z))), cx = ring.reduce((v, p) => v + p[0], 0) / 4, cz = ring.reduce((v, p) => v + p[1], 0) / 4;
  const inner = ring.map(([x, z]) => [cx + (x - cx) * 0.84, cz + (z - cz) * 0.84] as P2);
  walls(m, ring, y - 0.6, y + 0.32, SMOOTH, STYLE.plain, TEXTURE.concrete);
  ring.forEach((p, i) => { const q = ring[(i + 1) % 4], u = inner[i], v = inner[(i + 1) % 4]; m.face([[p[0], y + 0.32, p[1]], [q[0], y + 0.32, q[1]], [v[0], y + 0.32, v[1]], [u[0], y + 0.32, u[1]]], GRANITE, STONE); m.face([[u[0], y + 0.32, u[1]], [v[0], y + 0.32, v[1]], [v[0], y, v[1]], [u[0], y, u[1]]], SMOOTH, STONE); });
  cap(m, inner, y + 0.16, C('#182325'), STYLE.metal);
  const rock = (a: number, h: number): number[] => { const e = Math.sqrt(Math.max(0, 1 - (h / 1.25) ** 2)), r = e * (2.0 + 0.28 * Math.sin(a * 3 + 1) + 0.2 * Math.sin(a * 5 + h * 2) + 0.05 * Math.sin(a * 9 + h * 4)); return [-562.9 + Math.cos(a) * r, y + 0.05 + h + 0.08 * Math.sin(a * 4) * e, -179.3 + Math.sin(a) * r * 0.86]; };
  // Rounded by the sea: a fine net with shared normals, its texture laid out from the top.
  const N = 40, M = 12, top = rock(0, 1.25), wave = (p: number, k: number) => 0.045 * Math.sin(p * 7 + k * 5) + 0.03 * Math.sin(p * 13 - k * 9);
  const net = (i: number, j: number) => { const p = (i / N) * Math.PI * 2, k = j / M, q = rock(p, 1.25 * Math.cos((k * Math.PI) / 2)), d = 1 + wave(p, k) * Math.sin(k * Math.PI); return [top[0] + (q[0] - top[0]) * d, j ? q[1] : y + 1.3, top[2] + (q[2] - top[2]) * d]; };
  const corner = (i: number, j: number) => {
    const c = net(i, j), sub = (p: number[], q: number[]) => new THREE.Vector3(p[0] - q[0], p[1] - q[1], p[2] - q[2]), n = j ? sub(net(i, Math.min(M, j + 1)), net(i, j - 1)).cross(sub(net(i + 1, j), net(i - 1, j))).normalize() : new THREE.Vector3(0, 1, 0), a = (i / N) * Math.PI * 2, l = (j / M) * 2.4;
    if (n.x * Math.cos(a) + n.z * Math.sin(a) + n.y * 0.5 < 0) n.negate(); m.vertex(c, [n.x, n.y, n.z], C('#8d8378'), [Math.cos(a) * l, Math.sin(a) * l + 20, 0, 3], [STYLE.plain, TEXTURE.rock, 0.4]);
  };
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) for (const [p, q] of j ? [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] : [[0, 0], [1, 1], [0, 1]]) corner(i + p, j + q);
}
