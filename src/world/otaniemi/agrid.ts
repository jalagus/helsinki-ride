// The A Grid at Otakaari 5, the old main building of electrical engineering (Olli Vikstedt, 1969), and Otakaari 7 beside it: red brick with level bands of windows, counted down from the edge of the roof,
// the great hall that hangs on concrete posts over the main entrance, and the glazed bridge and the corridor on posts that one passes beneath.
// Masses are the city's (`measured.ts`); bands, posts and heights below were read from the facade pictures of Espoo's city model and from Aalto University's photographs.
import type { Mesher } from '../buildings';
import type { Building } from '../data';
import { entrances, frontsOf } from '../entrances';
import type { Part } from '../keilaniemi/measured';
import { dressed } from '../keilaniemi/offices';
import { column, strut } from '../keilaniemi/parts';
import { near } from '../north/masses';
import { beam, C, cap, chance, clockwise, METAL, type P2, pane, type Side, side, sign } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';
import { burnt } from './campus';
import { MEASURED } from './measured';

const BRICK = [STYLE.plain, TEXTURE.brick, 0.3], CAST = [STYLE.plain, TEXTURE.cast, 0.4], EDGE = C('#453c36'), PALE = C('#aaa498'), PANEL = C('#3f322b'), BLIND = C('#d3d5d2');

/** A measured wall as seen from outside, the heights of its two upper corners and what it stands on. */
export interface Wall { s: Side; ha: number; hb: number; top: number; foot: number; low: number; on?: number; out: P2; mid: P2 }
export function wallOf(w: number[], t: Terrain): Wall | null {
  const [x0, z0, a, x1, z1, b, on] = w, len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.05) return null;
  const mid: P2 = [(x0 + x1) / 2, (z0 + z1) / 2], out: P2 = [(z1 - z0) / len, (x0 - x1) / len], s = side([x0, z0], [x1, z1], [mid[0] - out[0], mid[1] - out[1]]), turned = Math.hypot(s.at(0, 0, 0)[0] - x0, s.at(0, 0, 0)[2] - z0) > 0.01;
  const g = [0.02, 0.35, 0.65, 0.98].map((k) => { const p = s.at(len * k, 0.8, 0); return t.ground(p[0], p[2]); });
  return { s, ha: turned ? b : a, hb: turned ? a : b, top: Math.min(a, b), foot: on ?? Math.max(...g), low: on ?? Math.min(...g), on, out, mid };
}
/** Bands of windows: metres from the edge of the roof to the first glass, its height, metres from one to the next. `piers`: upright brick before them, metres apart. `most`: how many bands at most. */
interface Bands { head: number; high: number; pitch: number; piers?: number; most?: number; first?: number }

function bands(m: Mesher, w: Wall, c: ReturnType<typeof C>, b: Bands) {
  const f = near(m), { s } = w, u0 = 0.45, u1 = s.len - 0.45, n = Math.max(1, Math.round((u1 - u0) / 4.05)), step = (u1 - u0) / n, k0 = step / 4.05;
  for (let j = b.first ?? 0; j < (b.most ?? 9); j++) {
    const y1 = w.top - b.head - j * b.pitch, y0 = y1 - b.high; if (y0 < w.foot + (w.on == null ? 0.75 : 0.35)) break;
    pane(m, s, u0, u1, y0, y1, 0.02, PANEL, [STYLE.plain, TEXTURE.metal, 0.3]); beam(f, s, u0 - 0.05, u1 + 0.05, 0, 0.07, y0 - 0.1, y0, PALE, CAST);
    for (let k = 0; k < n; k++) for (const [a, e] of [[0.85, 2.35], [2.45, 3.95]]) {
      const r = chance(w.mid[0] * 0.13 + w.mid[1] * 0.07 + j * 3.7, k * 2 + (a > 1 ? 1 : 0)), v0 = u0 + step * k + a * k0, v1 = u0 + step * k + e * k0;
      // White blinds are down behind two windows of three.
      if (r < 0.64) pane(m, s, v0, v1, y0 + 0.07, y1 - 0.07, 0.04, BLIND, [STYLE.plain, 0, 0.2]); pane(m, s, v0, v1, y0 + 0.07, r < 0.64 ? y0 + 0.24 + 0.3 * (r / 0.64) : y1 - 0.07, 0.05, C('#51626a'), [STYLE.glazed, 3, r], v1 - v0, b.high);
    }
    if (b.piers) for (let k = 0, q = Math.max(1, Math.round(s.len / b.piers)); k <= q; k++) { const u = Math.min(s.len - 0.3, Math.max(0.3, (s.len * k) / q)); beam(m, s, u - 0.3, u + 0.3, 0, 0.12, y0 - 0.2, y1 + 0.2, c, BRICK); }
  }
}

/** One wall of brick with its edge, plinth and bands. */
function wall(m: Mesher, t: Terrain, raw: number[], c: ReturnType<typeof C>, b: Bands | null, sloped: boolean) {
  const w = wallOf(raw, t); if (!w) return; const { s, ha, hb } = w, y0 = w.on == null ? w.low - 1.5 : w.on - 0.5;
  m.quad([s.at(0, 0, y0), s.at(0, 0, ha), s.at(s.len, 0, hb), s.at(s.len, 0, y0)], [-s.dz, 0, s.dx], c, [[0.001, 0.001, 0, 3], [0.001, ha - y0, 0, 3], [s.len, hb - y0, 0, 3], [s.len, 0.001, 0, 3]], BRICK);
  if (!sloped && Math.abs(ha - hb) < 0.05) beam(m, s, -0.03, s.len + 0.03, -0.3, 0.06, ha - 0.1, ha + 0.24, EDGE, METAL);
  if (w.on == null && s.len > 0.6) beam(m, s, 0, s.len, 0, 0.05, y0, w.foot + 0.32, PALE, CAST);
  if (b && s.len > 3.5) bands(m, w, c, b);
}
/** A measured wall that stops above a passage goes on down to the ground: the survey leaves out what the bridge covers, and one would look into the house. */
const down = (w: number[]) => (w[6] != null && (Math.abs(w[6] - BRIDGE.top) < 0.02 || Math.abs(w[6] - CORRIDOR.top) < 0.02) && Math.hypot(w[3] - w[0], w[4] - w[1]) < 3.5 ? w.slice(0, 6) : w);
/** The roofs alone of measured parts. */
export const lids = (m: Mesher, t: Terrain, parts: Part[], roof: string) => dressed(m, t, parts.map((p) => ({ ...p, w: [] })), { wall: '#80503f', glass: '#56666b', blind: true, roof, slope: 'metal', sloped: roof });

/** The bridge between the houses, and the corridor on posts: x from and to, z of both sides, roof, underside. The same places are `PASSAGES` in tools/map/otaniemi.py. */
export const BRIDGE = { x: [318.5, 335.75], z: [-892.6, -890.05], top: 15.57, under: 12.22 }, CORRIDOR = { x: [284.8, 306.5], z: [-913.3, -909.9], top: 13.2, under: 9.2 };
/** Where the posts of the corridor stand. */
export const POSTS: P2[] = [288.0, 292.4, 296.85, 301.3, 305.7].flatMap((x): P2[] => [[x, -913.12], [x, -910.08]]);

function bridge(m: Mesher) {
  const f = near(m), { x, z, top, under } = BRIDGE, dark = C('#3b2f29'), white = C('#d9dbd8'), mid: P2 = [(x[0] + x[1]) / 2, (z[0] + z[1]) / 2], ring: P2[] = [[x[0], z[0]], [x[1], z[0]], [x[1], z[1]], [x[0], z[1]]];
  cap(m, clockwise(ring), top, C('#7b7770')); cap(m, clockwise(ring), under, C('#8d8a83'), STYLE.plain, false); cap(m, clockwise(ring), under + 0.75, C('#5f5a55'), STYLE.plain);
  for (const v of z) {
    const s = side([x[0], v], [x[1], v], mid), n = 8, w = s.len / n;
    beam(m, s, 0, s.len, -0.12, 0.06, under, under + 0.72, dark, METAL); beam(m, s, 0, s.len, -0.12, 0.06, top - 0.35, top + 0.12, dark, METAL);
    pane(m, s, 0, s.len, under + 0.72, top - 0.35, -0.05, C('#8fa3a6'), [STYLE.glazed, 3, 0.4], w / 2, 2.3);
    // The bearing frame shows white behind the glass.
    for (let k = 0; k <= n; k++) { const u = Math.min(s.len - 0.06, Math.max(0.06, k * w)); beam(m, s, u - 0.06, u + 0.06, -0.04, 0.02, under + 0.72, top - 0.35, white, METAL); if (k < n) { const up = k % 2 === 0; strut(f, s.at(u, 0, up ? under + 0.75 : top - 0.4), s.at(u + w, 0, up ? top - 0.4 : under + 0.75), 0.045, white); } }
    if (v !== z[0]) continue;
    // Its name in black, towards the north: a triangle, and the letters stepping up and down beside it.
    const ink = C('#141414'), at = (u: number, y: number) => s.at(u, 0.1, y), y = under + 0.85; m.face([at(5.2, y), at(6.15, y + 1.65), at(7.1, y)], ink, METAL, false);
    for (const [ch, u, h] of [['G', 7.3, 1.05], ['R', 8.6, 0.1], ['D', 10.9, 0.1]] as [string, number, number][]) { const p = s.at(u, 0.08, y + h); sign(m, ch, p[0], p[1], p[2], s.dx, s.dz, 1.0, ink); }
    beam(m, s, 9.75, 10.5, 0.04, 0.12, y + 1.2, y + 1.36, ink, METAL);
  }
}

function corridor(m: Mesher, t: Terrain) {
  const { x, z, top, under } = CORRIDOR, cast = C('#b9b1a2'), mid: P2 = [(x[0] + x[1]) / 2, (z[0] + z[1]) / 2], ring: P2[] = [[x[0], z[0]], [x[1], z[0]], [x[1], z[1]], [x[0], z[1]]];
  cap(m, clockwise(ring), top, C('#7b7770')); cap(m, clockwise(ring), under, C('#9f988b'), STYLE.plain, false);
  for (const v of z) {
    const s = side([x[0], v], [x[1], v], mid);
    beam(m, s, 0, s.len, -0.25, 0, top - 1.15, top - 0.12, cast, CAST); beam(m, s, 0, s.len, -0.3, 0.05, top - 0.12, top + 0.18, EDGE, METAL); beam(m, s, 0, s.len, -0.25, 0, under, under + 1.15, cast, CAST);
    pane(m, s, 0, s.len, under + 1.15, top - 1.15, -0.12, C('#6d7f82'), [STYLE.glazed, 3, 0.35], 2.2, 1.7);
    for (const [px, pz] of POSTS) if (Math.abs(pz - v) < 1) { const u = Math.abs(px - s.at(0, 0, 0)[0]); beam(m, s, u - 0.14, u + 0.14, -0.3, 0.03, t.ground(px, pz) - 0.6, top - 0.12, cast, CAST); beam(m, s, u + 2.1, u + 2.3, -0.2, -0.04, under + 1.15, top - 1.15, PANEL, METAL); }
  }
  for (const [px, pz] of POSTS) if (pz < mid[1]) beam(m, side([px - 0.14, pz], [px + 0.14, pz], [px, mid[1]]), 0, 0.28, z[0] - z[1] + 0.3, 0, under - 0.35, under, cast, CAST);
}

// ---- The hall over the main entrance
/** Corners of its front as measured: its south end, the jamb where the open part begins, its north end. */
const A: P2 = [172.72, -820.38], B: P2 = [165.87, -831.89], D: P2 = [173.35, -861.06], CORNER: P2 = [185.72, -832.85];
/** The wall with the doors, from the brick jamb to the open side. */
const INNER: [P2, P2] = [[175.5, -834.5], [179.4, -826.7]], SOFFIT = 8.1, INSIDE = 5.3;
/** The front is one curve through its three corners; `k` runs from the south end (0) over the jamb (1) to the north end (2). */
const FRONT = (() => {
  const d = 2 * (A[0] * (B[1] - D[1]) + B[0] * (D[1] - A[1]) + D[0] * (A[1] - B[1])), q = (p: P2) => p[0] ** 2 + p[1] ** 2;
  const cx = (q(A) * (B[1] - D[1]) + q(B) * (D[1] - A[1]) + q(D) * (A[1] - B[1])) / d, cz = (q(A) * (D[0] - B[0]) + q(B) * (A[0] - D[0]) + q(D) * (B[0] - A[0])) / d, r = Math.hypot(A[0] - cx, A[1] - cz), turn = (p: P2) => { const a = Math.atan2(p[1] - cz, p[0] - cx); return a > 0 ? a - 2 * Math.PI : a; }, [a, b, e] = [turn(A), turn(B), turn(D)];
  return { c: [cx, cz] as P2, r, at: (k: number, o = 0): P2 => { const h = k < 1 ? a + (b - a) * k : b + (e - b) * (k - 1); return [cx + (r + o) * Math.cos(h), cz + (r + o) * Math.sin(h)]; }, first: r * Math.abs(b - a), rest: r * Math.abs(e - b) };
})();
const inner = (k: number): P2 => [INNER[1][0] + (INNER[0][0] - INNER[1][0]) * k, INNER[1][1] + (INNER[0][1] - INNER[1][1]) * k];
/** The posts at the front and those by the doors: where each stands along the open part, from the south. */
const ROWS = [0.05, 0.41, 0.78];
export const PILLARS: P2[] = ROWS.flatMap((k): P2[] => [FRONT.at(k, -0.45), (([x, z]) => [x - 0.7, z - 0.35] as P2)(inner(0.12 + k * 0.85))]);

function hall(m: Mesher, t: Terrain, c: ReturnType<typeof C>) {
  const f = near(m), top = (k: number) => (k < 1 ? 14.72 + 0.26 * k : 14.98 - 0.32 * (k - 1)), N = 44, cast = C('#a59c8b'), inside = FRONT.c, g = (p: P2) => t.ground(p[0], p[1]);
  let along = 0; const ring: P2[] = [];
  for (let i = 0; i < N; i++) {
    const k0 = (i * 2) / N, k1 = ((i + 1) * 2) / N, p = FRONT.at(k0), q = FRONT.at(k1), s = side(p, q, inside), flip = Math.hypot(s.at(0, 0, 0)[0] - p[0], s.at(0, 0, 0)[2] - p[1]) > 0.01, [ha, hb] = flip ? [top(k1), top(k0)] : [top(k0), top(k1)], open = k1 < 1.001, y0 = open ? SOFFIT : Math.min(g(FRONT.at(k0, 1)), g(FRONT.at(k1, 1))) - 1;
    const w0 = flip ? 200 - along - s.len : along, w1 = w0 + s.len; along += s.len; ring.push(p);
    m.quad([s.at(0, 0, y0), s.at(0, 0, ha), s.at(s.len, 0, hb), s.at(s.len, 0, y0)], [-s.dz, 0, s.dx], c, [[w0, y0, 0, 3], [w0, ha, 0, 3], [w1, hb, 0, 3], [w1, y0, 0, 3]], BRICK);
    beam(m, s, -0.02, s.len + 0.02, -0.35, 0.1, Math.min(ha, hb) - 0.12, Math.max(ha, hb) + 0.3, EDGE, METAL);
    if (open) beam(m, s, -0.01, s.len + 0.01, -0.4, 0.05, SOFFIT - 0.12, SOFFIT, PALE, CAST); else beam(m, s, -0.01, s.len + 0.01, -0.4, 0.06, y0, g(FRONT.at((k0 + k1) / 2, 1)) + 1.0, PALE, CAST);
  }
  // Tall narrow windows, one above the other.
  const slit = (k: number, rows: [number, number][]) => { const e = 0.17 / (k < 1 ? FRONT.first : FRONT.rest), s = side(FRONT.at(k - e), FRONT.at(k + e), inside); for (const [d0, d1] of rows) { const y1 = top(k) - d0, y0 = top(k) - d1; beam(m, s, 0, s.len, 0, 0.03, y0, y1, C('#15110e'), [STYLE.plain, 0, 0.2]); pane(m, s, 0.05, s.len - 0.05, y0 + 0.06, y1 - 0.06, 0.04, C('#20282c'), [STYLE.glazed, 3, 0.4], 0.4, 1.9); } };
  slit(0.07, [[1.5, 3.3], [3.5, 4.9]]); for (const d of [4.3, 13.6, 22.9]) slit(1 + d / FRONT.rest, [[2.1, 4.0], [4.1, 5.8], [6.7, 8.4], [8.5, 10.2]]);
  // The ceiling of boarded concrete leans down to the doors.
  const n = 14, up = (k: number): [number[], number[]] => { const p = FRONT.at(k, -0.05), q = inner(k); return [[p[0], SOFFIT - 0.1, p[1]], [q[0], INSIDE, q[1]]]; };
  for (let i = 0; i < n; i++) { const [a, b] = up(i / n), [d, e] = up((i + 1) / n), nrm = [0.25, -0.968, 0], w = (p: number[]) => [p[0] * 0.95 + p[2] * 0.3, p[2] * 0.95 - p[0] * 0.3, 0, 3]; for (const v of [[a, b, e, d], [d, e, b, a]]) m.quad(v, nrm, C('#a0927c'), v.map(w), [STYLE.plain, TEXTURE.cast, 0.4]); }
  for (const k of ROWS) {
    const p = FRONT.at(k, -0.45), [x, z] = inner(0.12 + k * 0.85), q: P2 = [x - 0.7, z - 0.35], l = Math.hypot(q[0] - p[0], q[1] - p[1]), s = side([p[0] - 0, p[1]], q, [p[0] + (q[1] - p[1]), p[1] - (q[0] - p[0])]), far = Math.hypot(s.at(0, 0, 0)[0] - p[0], s.at(0, 0, 0)[2] - p[1]) > 0.01, u = (d: number) => (far ? l - d : d), h = (d: number) => SOFFIT - 0.15 + ((INSIDE - SOFFIT + 0.15) * d) / l;
    const block = (d0: number, d1: number, y0: number, y1: number) => beam(m, s, Math.min(u(d0), u(d1)), Math.max(u(d0), u(d1)), -0.27, 0.27, y0, y1, cast, CAST);
    block(-0.32, 0.32, g(p) - 0.6, SOFFIT); block(l - 0.2, l + 0.2, g(q) - 0.6, INSIDE + 0.1);
    // The beam between them, deep at the front post and lean at the doors.
    for (const o of [-0.22, 0.22]) { const v = [[0.3, h(0.3)], [l, h(l)], [l, h(l) - 0.35], [1.6, h(1.6) - 0.55], [0.3, h(0.3) - 1.5]].map(([d, y]) => s.at(u(d), o, y)); m.face(v, cast, CAST, false); m.face([...v].reverse(), cast, CAST, false); }
    for (const [d0, y0, d1, y1] of [[0.3, h(0.3) - 1.5, 1.6, h(1.6) - 0.55], [1.6, h(1.6) - 0.55, l, h(l) - 0.35]]) { const v = [s.at(u(d0), -0.22, y0), s.at(u(d1), -0.22, y1), s.at(u(d1), 0.22, y1), s.at(u(d0), 0.22, y0)]; m.face(v, cast, CAST, false); m.face([...v].reverse(), cast, CAST, false); }
  }
  // Lamps under the ceiling.
  for (const [k, d] of [[0.22, 0.25], [0.22, 0.6], [0.6, 0.25], [0.6, 0.6]]) { const [a, b] = up(k), x = a[0] + (b[0] - a[0]) * d, z = a[2] + (b[2] - a[2]) * d, y = a[1] + (b[1] - a[1]) * d; column(f, x, z, 0.09, y - 0.5, y - 0.22, C('#26282a'), 8); column(f, x, z, 0.012, y - 0.25, y, C('#26282a'), 4); cap(f, clockwise([[x - 0.07, z - 0.07], [x + 0.07, z - 0.07], [x + 0.07, z + 0.07], [x - 0.07, z + 0.07]]), y - 0.51, C('#e9dcb8'), STYLE.plain, false); }
  // The jamb of brick with a small window, and the dark doors.
  const back: P2 = [172, -840], jamb = side(B, INNER[0], back), y = g(INNER[0]); beam(m, jamb, 0, jamb.len, -0.3, 0, y - 1, SOFFIT, c, BRICK); const ju = Math.hypot(jamb.at(0, 0, 0)[0] - B[0], jamb.at(0, 0, 0)[2] - B[1]) < 0.01 ? 4.6 : jamb.len - 4.6;
  pane(m, jamb, ju - 0.35, ju + 0.35, y + 2.9, y + 4.1, 0.02, C('#3d484d'), [STYLE.glazed, 3, 0.3], 0.7, 1.2); beam(m, jamb, 0, jamb.len, 0, 0.04, y - 1, y + 0.75, PALE, CAST);
  const door = side(...INNER, [186, -836]), L = door.len, bronze = C('#33241d'); pane(m, door, 0, L, y - 0.5, INSIDE + 0.1, 0, C('#46565b'), [STYLE.glazed, 3, 0.25], 1.1, 2.6);
  for (let k = 0; k <= 8; k++) beam(m, door, Math.min(L - 0.1, (L * k) / 8), Math.min(L, (L * k) / 8 + 0.1), 0, 0.09, y, INSIDE + 0.1, bronze, METAL); for (const h of [0, 2.15, INSIDE - y - 0.15]) beam(m, door, 0, L, 0, 0.09, y + h, y + h + 0.2, bronze, METAL);
  beam(m, door, L / 2 - 0.45, L / 2 + 0.45, 0.1, 0.16, y + 2.35, y + 2.85, C('#e7e4d8'), METAL); { const p = door.at(L / 2 - 0.3, 0.17, y + 2.45); sign(f, '5A', p[0], p[1], p[2], door.dx, door.dz, 0.3, C('#141414')); }
  // The open side: the wall above follows the ceiling, and reaches the ground from the doors on.
  const flank = side(A, CORNER, FRONT.c), from = Math.hypot(flank.at(0, 0, 0)[0] - A[0], flank.at(0, 0, 0)[2] - A[1]) < 0.01, F = flank.len, v = (d: number) => (from ? d : F - d), high = (d: number) => 14.72 + (14.2 - 14.72) * (d / F), cut = Math.hypot(INNER[1][0] - A[0], INNER[1][1] - A[1]);
  for (const [d0, d1, y0, y1] of [[0, cut, SOFFIT - 0.12, INSIDE], [cut, F, y - 1, y - 1]]) { const q = [[d0, y0], [d0, high(d0)], [d1, high(d1)], [d1, y1]], r = from ? q : [q[3], q[2], q[1], q[0]]; m.quad(r.map(([d, h]) => flank.at(v(d), 0, h)), [-flank.dz, 0, flank.dx], c, r.map(([d, h]) => [v(d), h, 0, 3]), BRICK); }
  beam(m, flank, -0.02, F + 0.02, -0.35, 0.1, 14.1, 14.95, EDGE, METAL); beam(m, flank, Math.min(v(cut), v(F)), Math.max(v(cut), v(F)), 0, 0.05, y - 1, y + 0.4, PALE, CAST);
}

/** The A Grid. */
export function agrid(m: Mesher, _b: Building, t: Terrain) {
  const parts = MEASURED['Otakaari 5'], c = C(burnt('#a65239')), dark = C(burnt('#82452f'));
  lids(m, t, parts, '#7f7b74'); hall(m, t, c); corridor(m, t);
  entrances(m, t, frontsOf(parts, 0.06).filter(({ s }) => s.at(s.len / 2, 0, 0)[0] > 190)); // the hall has doors of its own
  wall(m, t, [306.38, -913.13, 19.24, 306.55, -913.13, 19.24], c, null, false); // the step between two walls that the survey leaves open
  for (const p of parts) for (const w of p.w.map(down)) {
    const l = Math.hypot(w[3] - w[0], w[4] - w[1]), x = (w[0] + w[3]) / 2, z = (w[1] + w[4]) / 2, nz = Math.abs((w[0] - w[3]) / l), top = Math.min(w[2], w[5]);
    if (Math.abs(top - CORRIDOR.top) < 0.02 && x > 284 && x < 307 && z < -909.5 && z > -913.6 && nz > 0.7) continue; // drawn by `corridor`
    if (p.s && w[6] == null && x < 187) continue; // the front and the sides of the hall
    const works = z < -897.5 && x < 290, end = nz > 0.7 && l > 12.5 && l < 15.4;
    // The high-voltage hall is shut, with ribs of concrete; the ends of the wings are nothing but brick.
    if (works && top > 14.5) { wall(m, t, w, dark, top < 17 && w[6] == null ? { head: 1.6, high: 1.3, pitch: 6.2 } : null, !!p.s); if (top > 20 && l > 8) { const q = wallOf(w, t)!; for (let k = 0, n = Math.round(l / 4.6); k <= n; k++) { const u = Math.min(q.s.len - 0.25, Math.max(0.25, (q.s.len * k) / n)); beam(m, q.s, u - 0.25, u + 0.25, 0, 0.3, q.on == null ? q.low - 1 : q.on, q.top - 1, C('#b3ab9d'), CAST); } } continue; }
    wall(m, t, w, c, end || (p.s && l < 9) ? null : works ? { head: 1.5, high: 1.75, pitch: 5.6 } : { head: 1.6, high: 1.3, pitch: 3.12 }, !!p.s);
  }
}

/** Otakaari 7: the same bands behind upright brick, a closed storey on top towards the yard; the bridge to the A Grid is drawn with it. */
export function seven(m: Mesher, _b: Building, t: Terrain) {
  const parts = MEASURED['Otakaari 7'].filter((p) => Math.abs(p.r[0][0][2] - BRIDGE.top) > 0.03), c = C(burnt('#9b4d38'));
  lids(m, t, parts, '#8b857c'); bridge(m); entrances(m, t, frontsOf(parts, 0.13));
  for (const p of parts) for (const w of p.w.map(down)) {
    const l = Math.hypot(w[3] - w[0], w[4] - w[1]), nz = Math.abs((w[0] - w[3]) / l), nx = (w[4] - w[1]) / l, top = Math.min(w[2], w[5]);
    wall(m, t, w, c, top > 24 || nz > 0.7 || l < 9 ? null : { head: nx < 0 && top > 21 ? 4.9 : 1.6, high: 1.35, pitch: 3.4, piers: 7.2 }, !!p.s);
  }
}
