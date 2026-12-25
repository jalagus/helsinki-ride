// The middle of Lehtisaari: the former chapel with its bell tower, the day centre beside it, the white house with the shop, and the pale brick houses of 2023 round a tower.
// Outlines are the city's; heights, windows and colours are read from photographs and the city's aerial picture of 2026. Yards and steps must match tools/map/lehtisaari.py.
import * as THREE from 'three';
import '../buildings'; // first: it and `kit.ts` need each other
import type { Mesher } from '../buildings';
import type { Building } from '../data';
import { front, look, Plan, plinth, portal, type Win } from '../kit';
import { beam, C, cap, FLAT, glass, METAL, flight, outward, type P2, railing, type Side, side, sidesOf } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';
import { bars, facing, joints, mass, near, type Opening, plant, post, roofOver, solar } from './masses';

const BRICK = [STYLE.plain, TEXTURE.brick, 0.3], CAST = [STYLE.plain, TEXTURE.concrete, 0.4], BOARDS = [STYLE.plain, TEXTURE.wood, 0.4];
const YELLOW = look('#e0c99e', TEXTURE.brick, '#2c2724', undefined, 0.16), JOINT = C('#93835f'), EDGE = C('#332f2c'), CONCRETE = C('#8c877d'), BROWN = C('#4b3a34');

/** The chapel: u to the east from the corner of its west wing, v to the south. */
export const CHAPEL = new Plan([-230.56, -35.57], [-220.30, -37.01]);
const A = CHAPEL, ring = (...p: P2[]): P2[] => p.map(([u, v]) => A.p(u, v));
/** Floor of the chapel, level with the slabs before its doors. */
export const chapelFloor = (t: Terrain) => t.ground(...A.p(17, 19)) + 0.02;
export const TOWER = { u: 20.1, v: 31.4, l: 1.9, w: 2.2 }, WALL: P2[] = [A.p(25.2, 28.4), A.p(25.2, 35.2), A.p(18, 35.2)];

export function chapel(m: Mesher, _: Building, t: Terrain) {
  const f = chapelFloor(t), low = f - 3.2, at = (u: number, v: number, ...r: [number, number, number, number?, number?]): Opening => [...A.p(u, v), ...r], brick = { look: YELLOW, edge: EDGE, joint: [3.35, 2.75, JOINT] as [number, number, THREE.Color] };
  // Long low rooms round a court, their windows in dark ribbons under the roof.
  const main = ring([0, 0], [5.4, 0], [5.4, -5.5], [15, -5.5], [15, 4.7], [24.1, 4.7], [24.1, 13], [22.7, 13], [22.7, 16.2], [6.6, 16.2], [6.6, 20.1], [0, 20.1]), court = ring([9.0, 4.2], [14.4, 4.2], [14.4, 9.8], [9.0, 9.8]);
  mass(m, main, low, f + 3.45, { ...brick, holes: [court], windows: [
    at(0, 3.4, 3.6, f + 0.9, f + 2.5, 3), at(0, 8.6, 3.6, f + 0.9, f + 2.5, 3), at(0, 13.6, 3.6, f + 0.9, f + 2.5, 3), at(0, 17.8, 1.6, f + 0.9, f + 2.5, 1), at(3.3, 20.1, 3.2, f + 0.9, f + 2.5, 3),
    at(10.6, 16.2, 6.8, f + 1.95, f + 2.75, 6), at(24.1, 9.4, 3.9, f + 0.95, f + 2.45, 3)], doors: [at(16.9, 16.2, 2.7, f, f + 2.35, 4)] });
  { const r = court.map((p, i) => { const q = court[(i + 1) % 4], c = A.p(11.7, 7); return side(p, q, [p[0] + q[0] - c[0], p[1] + q[1] - c[1]]); }); for (const s of r) { glass(m, s, 0.5, s.len - 0.5, f + 0.1, f + 2.4, 0.02, 1.3, 2.3, 0.4); for (let u = 0.5; u < s.len; u += (s.len - 1) / 4) beam(m, s, u - 0.04, u + 0.04, 0, 0.06, f, f + 2.45, EDGE, METAL); } }
  // The hall for services: blind walls that step up twice.
  mass(m, ring([14.6, -4.6], [25.2, -4.6], [25.2, 4.8], [14.6, 4.8]), low, f + 6.9, brick);
  mass(m, ring([14.4, -7], [26.4, -7], [26.4, 0.8], [23.6, 0.8], [23.6, -4.6], [14.4, -4.6]), low, f + 8.9, brick);
  // The wing towards the street lies lower.
  mass(m, ring([18.5, 15.8], [25.5, 15.8], [25.5, 26.4], [18.5, 26.4]), low - 0.6, f + 1.95, { ...brick, windows: [at(25.5, 20.4, 3.5, f - 0.75, f + 0.95, 3), at(18.5, 24, 1.4, f - 0.9, f + 1.1, 1), at(22, 26.4, 2.4, f - 0.75, f + 0.95, 2)] });
  // Rough foot of concrete where the ground falls away.
  for (const [r, y] of [[ring([14.4, -7], [26.4, -7], [26.4, 0.8], [14.4, 0.8]), f - 0.35], [ring([18.5, 15.8], [25.5, 15.8], [25.5, 26.4], [18.5, 26.4]), f - 1.45]] as [P2[], number][]) for (const s of sidesOf(r)) if (s.len > 5) plinth(m, s, low - 0.6, y, CONCRETE, TEXTURE.concrete);
  // A roof on slender posts round the yew, from the yard up to the doors.
  const roofY = f + 2.75, over = ring([6.6, 16.2], [18.5, 16.2], [18.5, 22.2], [6.6, 22.2]), yew = ring([8.9, 16.9], [15.6, 16.9], [15.6, 19.9], [8.9, 19.9]), tin = C('#54636a');
  roofOver(m, over, roofY + 0.28, [yew], tin); { const v = (r: P2[]) => r.map(([x, z]) => new THREE.Vector2(x, z)), all = [over, yew].flat(); for (const k of THREE.ShapeUtils.triangulateShape(v(over), [v(yew)])) m.face([...k].reverse().map((i) => [all[i][0], roofY, all[i][1]]), BROWN, METAL, false); }
  for (const s of sidesOf(over)) beam(m, s, -0.04, s.len + 0.04, -0.06, 0.04, roofY - 0.1, roofY + 0.34, C('#3a2f2c'), METAL);
  for (const s of sidesOf(yew)) beam(m, s, 0, s.len, -0.04, 0.04, roofY - 0.05, roofY + 0.34, C('#3a2f2c'), METAL);
  for (const [u, v] of [[6.8, 22], [10.6, 22], [14.4, 22], [18.3, 22], [6.8, 19], [15.7, 20], [8.8, 20]]) post(m, ...A.p(u, v), 0.055, low, roofY, C('#6f5450'));
  for (const [u, v] of [[8, 21], [11.5, 21], [15, 21], [17, 19], [17, 21]]) A.box(near(m), u, v, 0.28, 0.12, roofY - 0.07, roofY - 0.005, C('#e9e4d4'), STYLE.metal);
  // Its floor of slabs, with a rail where it ends above the yard.
  for (const [u0, u1, v0, v1] of [[6.6, 18.5, 19.9, 22.2], [15.6, 18.5, 16.2, 19.9], [6.6, 8.9, 16.2, 19.9]]) A.box(m, (u0 + u1) / 2, (v0 + v1) / 2, (u1 - u0) / 2, (v1 - v0) / 2, low, f - 0.02, C('#a7a197'), STYLE.plain);
  { const a = A.at(6.7, 22.1, f), b = A.at(15.5, 22.1, f); railing(near(m), a, b, 1); }
  const doors = side(A.p(15.5, 16.2), A.p(18.3, 16.2), A.p(17, 10)); beam(m, doors, 0.1, 2.7, 0.02, 0.10, f + 2.36, f + 2.7, C('#2a2624'), METAL);
  for (let k = 0; k < 4; k++) beam(m, doors, 0.1 + k * 0.66, 0.74 + k * 0.66, -0.14, -0.05, f + 0.02, f + 2.3, C('#8a5a34'), BOARDS);
  plant(m, A, f + 3.4, [[11.5, 13, 0.5, 0.5, 0.9, '#5a4a42'], [3, 6, 0.25, 0.25, 0.5], [8, -1, 0.15, 0.15, 0.5], [4, 14, 0.2, 0.2, 0.4], [20, 12, 0.7, 0.5, 1.1, '#3b3431'], [18, 9, 0.12, 0.12, 1.2]]);
  for (const [u, v, y] of [[24.7, -6.4, f + 8.9], [24.6, 4.3, f + 6.9], [23.7, 12.4, f + 3.45]]) post(near(m), ...A.p(u, v), 0.03, y, y + 0.9, C('#6a6764'));
}

/** The steps up to the doors, of concrete, with a rail on each side. The map only holds where they are: whoever models a place draws its flights. */
export function chapelSteps(m: Mesher, t: Terrain) {
  const [x, z] = A.p(17, 22.3);
  for (const s of t.flights) if (Math.hypot(s.b[0] - x, s.b[1] - z) < 1) flight(m, s, [s.w / 2 - 0.05, 0.05 - s.w / 2], C('#a7a197'));
}

/** The bell tower: dark boards on all sides, a grid of bars where the bell hangs, and rough walls of concrete before it. */
export function bellTower(m: Mesher, t: Terrain) {
  const { u, v, l, w } = TOWER, y = t.ground(...A.p(u, v)), top = y + 7.4, dark = C('#5f574e'), r = A.ring(u - l, u + l, v - w, v + w), s = A.sides(u - l, u + l, v - w, v + w);
  s.forEach((q, i) => {
    // The openings face the street and the square.
    const has = i === 1 || i === 2, u0 = i === 1 ? q.len - 2.1 : 0.7, u1 = u0 + 1.35, y0 = y + 3.3, y1 = top - 0.75;
    if (!has) beam(m, q, 0, q.len, -0.16, 0, y - 0.8, top, dark, BOARDS);
    else { beam(m, q, 0, u0, -0.16, 0, y - 0.8, top, dark, BOARDS); beam(m, q, u1, q.len, -0.16, 0, y - 0.8, top, dark, BOARDS); beam(m, q, u0, u1, -0.16, 0, y - 0.8, y0, dark, BOARDS); beam(m, q, u0, u1, -0.16, 0, y1, top, dark, BOARDS);
      for (let k = 1; k < 7; k++) beam(m, q, u0 + (k * 1.35) / 7 - 0.035, u0 + (k * 1.35) / 7 + 0.035, -0.13, -0.05, y0, y1, dark, BOARDS);
      for (let h = y0 + 0.36; h < y1; h += 0.36) beam(m, q, u0, u1, -0.05, 0.0, h - 0.03, h + 0.03, dark, BOARDS); }
    // Boards of uneven width, some a little proud.
    for (let a = 0.06, k = 0; a < q.len - 0.2; k++) { const b = 0.13 + 0.05 * Math.sin(k * 5.1 + i); if (k % 2 && !(has && a + b > u0 && a < u1)) beam(near(m), q, a, a + b, 0, 0.018, y - 0.8, top - 0.05, C(k % 4 === 1 ? '#6b6258' : '#544c44'), BOARDS); a += b; }
  });
  cap(m, r, top, C('#3a3735'));
  for (const q of s) beam(m, q, -0.12, q.len + 0.12, -0.2, 0.12, top - 0.12, top + 0.12, EDGE, METAL);
  // The bell, in the dark behind the bars.
  A.box(m, u - 0.3, v - 0.3, l - 0.75, w - 0.75, y + 3, top - 0.3, C('#171513'), STYLE.plain);
  const [bx, bz] = A.p(u + 1.3, v + 1.4), bronze = C('#6b5a34'); for (const [k, h] of [[0.34, 0], [0.28, 0.18], [0.22, 0.4], [0.14, 0.55]]) post(m, bx, bz, k, y + 4.7 + h, y + 4.95 + h, bronze);
  post(m, bx, bz, 0.04, y + 5.4, top - 0.1, EDGE); 
  // Walls cast in rough boards, with a gate of brown steel beside them.
  const inside = A.p(20, 30);
  for (let i = 1; i < WALL.length; i++) { const q = side(WALL[i - 1], WALL[i], inside), n = Math.ceil(q.len / 2), low = Math.min(...[0, q.len / 2, q.len].map((e) => { const p = q.at(e, 0.4, 0); return t.ground(p[0], p[2]); })); beam(m, q, 0, q.len, -0.22, 0, low - 0.8, y + 1.45, C('#8d857a'), CAST); joints(m, q, low, y + 1.45, 2.3, [], C('#6a6258')); for (let k = 0; k < n; k++) beam(m, q, (q.len * k) / n, (q.len * (k + 1)) / n, -0.25, 0.03, y + 1.45, y + 1.49, C('#5f564e'), CAST); }
  const gate = side(A.p(25.3, 26.5), A.p(25.2, 28.3), inside); for (let a = 0.05; a < gate.len - 0.05; a += 0.12) beam(near(m), gate, a, a + 0.085, -0.05, 0, y - 0.1, y + 1.35, C('#4a3a33'), METAL); beam(m, gate, 0, gate.len, -0.08, -0.05, y, y + 1.3, C('#40322c'), METAL);
}

/** The yard of the day nursery: bars on a low wall of concrete towards the square. */
export const YARD: P2[] = [A.p(15.4, 30.6), A.p(15.4, 31.8), A.p(5.4, 31.8)];
export function yardFence(m: Mesher, t: Terrain) {
  for (let i = 1; i < YARD.length; i++) {
    const s = side(YARD[i - 1], YARD[i], A.p(9, 26)), y = Math.max(t.ground(...YARD[i - 1]), t.ground(...YARD[i])) + 0.4; beam(m, s, 0, s.len, -0.2, 0, y - 1.4, y, C('#847d72'), CAST);
    const n = Math.max(1, Math.round(s.len / 2.4)); for (let k = 0; k <= n; k++) beam(m, s, (s.len * k) / n - 0.03, (s.len * k) / n + 0.03, -0.13, -0.07, y, y + 1.3, BROWN, METAL);
    bars(m, s, 0, s.len, y + 0.08, y + 1.22, -0.115, BROWN, 0.12);
  }
}

/** The day centre west of the chapel, in the same yellow brick: two storeys towards the street below, one towards the garden. */
export function dayCentre(m: Mesher, b: Building, t: Terrain) {
  const r = outward(b), top = Math.max(...r.map((p) => t.ground(...p))) + 3.95, low = Math.min(...r.map((p) => t.ground(...p))) - 1.2, sides = sidesOf(r), upper = top - 2.55, lower = upper - 2.95, windows: Opening[] = [];
  sides.forEach((s) => {
    if (s.len < 4) return;
    const [nx, nz] = facing(s), n = Math.max(1, Math.floor((s.len - 1.2) / 5.2)), w = (s.len - 1.2) / n - 1;
    for (let k = 0; k < n; k++) {
      const p = s.at(0.6 + ((s.len - 1.2) * (k + 0.5)) / n, 0, 0); windows.push([p[0], p[2], w, upper, top - 0.95, Math.round(w / 1.15)]);
      // Below, only where the ground lies low enough.
      const g = t.ground(p[0] + nx * 1.5, p[2] + nz * 1.5); if (g < lower - 0.5) windows.push([p[0], p[2], w, lower, lower + 1.6, Math.round(w / 1.15)]);
    }
  });
  mass(m, r, low, top, { look: YELLOW, edge: EDGE, windows, joint: [3.4, 2.8, JOINT] });
  for (const s of sides) if (s.len > 2) plinth(m, s, low, Math.min(...[0, s.len].map((u) => { const p = s.at(u, 0.6, 0); return t.ground(p[0], p[2]); })) + 0.25, CONCRETE, TEXTURE.concrete);
  // The way in, under a roof of its own between the two wings.
  const B = new Plan([-278.02, -31.09], [-265.4, -32.87]), y = t.ground(...B.p(17, 23)), door = side(B.p(12.8, 19.7), B.p(21.6, 19.7), B.p(17, 10));
  portal(m, door, 4.4, 2.2, y, C('#3b2f29')); B.box(m, 17.2, 21.3, 4.3, 1.6, y + 2.75, y + 3.0, C('#5b666b'), STYLE.metal); for (const u of [13.2, 17.2, 21.2]) post(m, ...B.p(u, 22.7), 0.05, y - 0.3, y + 2.75, C('#3a2f2c'));
  B.box(m, 25.8, 13.2, 4.3, 2.1, top - 0.2, top + 1.9, C('#cdbb92'), STYLE.plain); B.box(m, 25.8, 13.2, 4.45, 2.25, top + 1.85, top + 2.0, EDGE, STYLE.metal);
  plant(m, B, top, [[23, 13, 0.4, 0.4, 2.7, '#77797a'], [29, 13, 0.35, 0.35, 2.6, '#77797a'], [6, 8, 0.15, 0.15, 0.6], [6, 20, 0.15, 0.15, 0.6], [28, 2, 0.12, 0.12, 0.7], [30, 24, 0.12, 0.12, 0.7], [9, 27, 0.5, 0.5, 0.4]]);
}

// --- The houses of 2023.
const PALE = look('#ddd3c4', TEXTURE.brick, '#6d2620', undefined, 0.17), OXIDE = C('#7a2c24'), CHALK = C('#e8e3d9'), STRING = C('#8a4438');
interface Front { /** Windows as [share of the wall, width, kind]: tall ones have bars, wide ones a low sill. */ at: [number, number, 'tall' | 'wide' | 'slim'][]; /** Balconies as [share, width]. */ out?: [number, number][] }
/** Storeys of pale brick: chalky courses at each floor with a red line above them, red frames, and rails of upright bars. */
function pale(m: Mesher, s: Side, ground: number, first: number, floors: number, high: number, top: number, f: Front) {
  const windows: Win[] = []; f.at.forEach(([k, w, kind]) => { for (let i = 0; i < floors; i++) { const y = first + i * high; windows.push([s.len * k, w, y + (kind === 'wide' ? 0.75 : 0.12), y + 2.35, w > 1.3 ? 2 : 1]); } });
  front(m, s, ground - 1, top, windows, PALE);
  const cut = (y0: number, y1: number, o: number, c: THREE.Color, style: number[]) => { const gaps = windows.filter(([, , a, b]) => a < y1 && b > y0).sort((a, b) => a[0] - b[0]); let u = 0; for (const [q, w] of gaps) { if (q - w / 2 > u) beam(m, s, u, q - w / 2, 0, o, y0, y1, c, style); u = q + w / 2; } if (s.len > u) beam(m, s, u, s.len, 0, o, y0, y1, c, style); };
  cut(ground - 0.8, first - 0.02, 0.03, CHALK, BRICK);
  for (let i = 1; i <= floors; i++) { const y = first + i * high; if (y < top - 0.2) { cut(y - 0.52, y - 0.06, 0.018, CHALK, BRICK); cut(y - 0.06, y, 0.035, STRING, FLAT); } }
  for (const [u, w, lo, hi] of windows) if (hi - lo > 2) { beam(m, s, u - w / 2 - 0.02, u + w / 2 + 0.02, 0.02, 0.05, lo - 0.02, lo + 0.18, OXIDE, METAL); bars(m, s, u - w / 2 - 0.03, u + w / 2 + 0.03, lo + 0.16, lo + 1.05, 0.05, OXIDE); }
  for (const [k, w] of f.out ?? []) for (let i = 0; i < floors; i++) {
    const y = first + i * high, u = s.len * k, a = u - w / 2, e = u + w / 2, D = 1.7; beam(m, s, a, e, 0, D, y - 0.16, y + 0.02, OXIDE, METAL); beam(m, s, a, e, D - 0.05, D, y, y + 0.14, OXIDE, METAL); bars(m, s, a, e, y + 0.1, y + 1.12, D - 0.04, OXIDE);
    for (const q of [a, e - 0.04]) { beam(m, s, q, q + 0.04, 0, D, y + 1.08, y + 1.12, OXIDE, METAL); for (let o = 0.12; o < D; o += 0.12) beam(near(m), s, q + 0.01, q + 0.03, o, o + 0.016, y, y + 1.1, OXIDE, METAL); }
  }
}
const crown = (m: Mesher, r: P2[], y: number) => { roofOver(m, r, y - 0.35, [], C('#3f4042')); for (const s of sidesOf(r)) beam(m, s, -0.02, s.len + 0.02, -0.4, 0.03, y - 0.42, y + 0.04, C('#eeece6'), METAL); };
const lowest = (r: P2[], t: Terrain) => Math.min(...r.map((p) => t.ground(...p)));

/** One of four alike: long sides to the west and east, short ones with balconies to the north and south. */
export function terrace(m: Mesher, b: Building, t: Terrain) {
  const r = outward(b), y = lowest(r, t), first = y + 0.35, high = 2.98, top = first + 4 * high + 0.5;
  sidesOf(r).forEach((s) => {
    const north = facing(s)[1] < 0;
    if (s.len > 20) pale(m, s, y, first, 4, high, top, { at: [[0.07, 1, 'tall'], [0.2, 1.7, 'wide'], [0.33, 1, 'tall'], [0.5, 0.7, 'slim'], [0.66, 1, 'tall'], [0.8, 1.7, 'wide'], [0.93, 1, 'tall']] });
    else pale(m, s, y, first, 4, high, top, { at: [[0.14, 1, 'tall'], [0.38, 1.9, 'tall'], [0.66, 1.9, 'tall'], [0.88, 1, 'tall']], out: north ? [[0.3, 3.4]] : [[0.3, 3.6], [0.74, 3.6]] });
    if (s.len > 20 && facing(s)[0] < 0) portal(m, s, s.len * 0.5, 2, t.ground(...(([x, , z]) => [x, z] as P2)(s.at(s.len / 2, 1, 0))), OXIDE);
  });
  crown(m, r, top);
  const a = new Plan(r[0], r[1]), [l, w] = a.uv(...r[2]), k = Math.sign(w); solar(m, a, 1.5, l * 0.55, k > 0 ? 1.4 : w + 1.4, k > 0 ? w - 1.4 : -1.4, top - 0.35);
  plant(m, a, top - 0.35, [[l * 0.7, w * 0.4, 1.3, 1.1, 1.0, '#e4e3de'], [l * 0.7, w * 0.72, 0.7, 0.7, 0.7, '#e4e3de'], [l * 0.84, w * 0.5, 0.5, 0.5, 0.6], [l * 0.88, w * 0.25, 0.2, 0.2, 0.8]]);
}

const HIGH: P2[] = [[-273.24, 31.66], [-258.93, 23.31], [-254.26, 31.29], [-268.0, 39.8]], LOW: P2[] = [[-268.29, 40.1], [-265.7, 38.61], [-254.26, 31.29], [-248.47, 27.91], [-243.52, 36.36], [-261.05, 46.59]];
/** The tower: eight storeys above the square, and six behind it with a terrace of timber on the roof. */
export function tower(m: Mesher, b: Building, t: Terrain) {
  if (b.p.length < 20) return; // the second outline of the same house
  const y = lowest([...HIGH, ...LOW], t), first = y + 3.75, high = 2.98, one = first + 7 * high + 0.6, two = first + 5 * high + 0.5;
  for (const s of sidesOf(HIGH)) {
    const [nx, nz] = facing(s), square = nz < -0.6, west = nx < -0.6;
    pale(m, s, y, first, 7, high, one, square ? { at: [[0.1, 1, 'tall'], [0.3, 1.9, 'tall'], [0.52, 1, 'tall'], [0.72, 1.9, 'tall'], [0.91, 1, 'tall']], out: [[0.3, 3.5]] } : { at: west ? [[0.3, 0.8, 'tall'], [0.68, 0.8, 'tall']] : [[0.3, 1.7, 'wide'], [0.7, 1, 'tall']] });
    // Shops and a hall for the residents at the foot.
    if (square || west) { const n = Math.max(2, Math.round(s.len / 3)), w = (s.len - 0.8) / n; for (let k = 0; k < n; k++) { const u = 0.4 + w * k + 0.2; glass(m, s, u, u + w - 0.4, y + 0.5, y + 3.0, 0.045, (w - 0.4) / 2, 2.5, 0.35 + k * 0.1); for (const e of [u, u + (w - 0.4) / 2 - 0.03, u + w - 0.46]) beam(m, s, e, e + 0.06, 0.03, 0.09, y + 0.45, y + 3.05, OXIDE, METAL); for (const h of [0.45, 2.99]) beam(m, s, u, u + w - 0.4, 0.03, 0.09, y + h, y + h + 0.06, OXIDE, METAL); } }
    if (square) portal(m, s, s.len * 0.5, 2, t.ground(...(([x, , z]) => [x, z] as P2)(s.at(s.len / 2, 1, 0))), OXIDE, 0.05, 2.5);
  }
  for (const s of sidesOf(LOW)) { const [nx, nz] = facing(s), sunny = nz > 0.6; pale(m, s, y, first, 5, high, two, s.len < 6 ? { at: [[0.5, 0.8, 'tall']] } : { at: sunny ? [[0.08, 1, 'tall'], [0.24, 1.9, 'tall'], [0.42, 1, 'tall'], [0.6, 1.9, 'tall'], [0.78, 1.7, 'wide'], [0.93, 1, 'tall']] : [[0.2, 1, 'tall'], [0.5, 1.7, 'wide'], [0.8, 1, 'tall']], out: sunny ? [[0.24, 3.4], [0.6, 3.4]] : nx > 0.5 ? [[0.5, 3.2]] : [] }); }
  crown(m, HIGH, one); crown(m, LOW, two);
  const a = new Plan(HIGH[0], HIGH[1]), g = new Plan([-261.05, 46.59], [-243.52, 36.36]);
  solar(m, a, 1.2, 15.4, 1.2, 4.2, one - 0.35); solar(m, a, 1.2, 6.8, 4.2, 8.4, one - 0.35); plant(m, a, one - 0.35, [[9.2, 6.4, 1.5, 1.0, 1.4, '#e4e3de'], [13.4, 6.6, 0.8, 0.8, 0.8, '#e4e3de'], [11.6, 7.9, 0.5, 0.5, 0.6]]);
  // The terrace: boards, a windbreak and beams of red-brown timber, pots and benches.
  const deck = two - 0.18, red = C('#a35c3c'); g.box(m, 3.6, -7.0, 3.1, 3.4, two - 0.34, deck, C('#8d7a63'), STYLE.timber);
  for (const [u0, v0, u1, v1] of [[0.6, -10.2, 6.6, -10.2], [6.6, -10.2, 6.6, -4.6], [0.6, -10.2, 0.6, -4.6]]) { const n = Math.round(Math.hypot(u1 - u0, v1 - v0) / 1.5); for (let k = 0; k <= n; k++) post(m, ...g.p(u0 + ((u1 - u0) * k) / n, v0 + ((v1 - v0) * k) / n), 0.06, deck, deck + 2.6, red, STYLE.timber); }
  for (let v = -10.2; v < -4.4; v += 0.7) g.box(m, 3.6, v, 3.15, 0.04, deck + 2.6, deck + 2.76, red, STYLE.timber); for (const u of [0.6, 6.6]) g.box(m, u, -7.4, 0.05, 2.9, deck + 2.5, deck + 2.62, red, STYLE.timber);
  for (const [u, v, l, w, h, c] of [[1.6, -4.2, 0.9, 0.35, 0.55, '#6f7a5a'], [5.4, -4.2, 0.9, 0.35, 0.6, '#5f7050'], [3.6, -9.6, 1.3, 0.3, 0.45, '#8d7a63'], [3.6, -7, 0.7, 0.45, 0.72, '#8d7a63']] as [number, number, number, number, number, string][]) g.box(m, u, v, l, w, deck, deck + h, C(c), STYLE.timber);
  plant(m, g, two - 0.35, [[14.4, -5.2, 0.8, 2.6, 0.9, '#e4e3de'], [17, -3.6, 0.7, 1.1, 0.8, '#e4e3de'], [10.5, -3, 0.2, 0.2, 0.7]]);
}

// --- The house with the shop, 2013: white to the streets, yellow round its yard.
export function shopHouse(m: Mesher, b: Building, t: Terrain) {
  const r = outward(b), low = lowest(r, t), WHITE = look('#eae9e5', TEXTURE.render, '#33363a', undefined, 0.15), SUN = look('#d9c491', TEXTURE.render, '#e6e4de', undefined, 0.15), high = 2.92, top = low + 13.7, first = top - 0.55 - 4 * high, L = new Plan([-282.37, -62.03], [-209.82, -72.27]);
  sidesOf(r).forEach((s) => {
    if (s.len < 0.05) return;
    const [nx, nz] = facing(s), mid = s.at(s.len / 2, 0, 0), [u, v] = L.uv(mid[0], mid[2]), north = nz < -0.7, yard = v > 3 && u > 12.9 && !(nx > 0.7 && u > 72), bay = nz > 0.7 && s.len > 7 && s.len < 9;
    const l = yard ? SUN : WHITE, wins: Win[] = [];
    if (bay) return glazedBays(m, s, low - 1, first, 4, high, top);
    if (north && s.len > 9) {
      // Tall narrow windows, slits high up, one column of french windows and the stair behind glass, never quite in line.
      const n = Math.round(s.len / 2.65); for (let i = 1; i < 4; i++) for (let k = 0; k < n; k++) { const x = (s.len * (k + 0.5)) / n + (i % 2 ? 0.25 : -0.2), y = first + i * high, kind = (k * 3 + i * (k % 3)) % 5; if (k % 9 === 5) { if (i === 1) wins.push([(s.len * (k + 0.5)) / n, 1.9, first + high * 0.98, top - 0.9, 2, 6]); } else if (k % 9 === 2) wins.push([(s.len * (k + 0.5)) / n, 1.5, y + 0.05, y + 2.3, 2]); else wins.push(kind === 0 ? [x, 1.7, y + 1.65, y + 2.15, 2] : kind === 3 ? [x, 1.4, y + 0.75, y + 2.25, 2] : [x, 0.62, y + 0.55, y + 2.3, 1]); }
      front(m, s, low - 1, top, wins, l);
      // The shop: glass behind dark posts, and a roof over the pavement.
      const g = Math.min(...[0, 0.5, 1].map((k) => { const p = s.at(s.len * k, 1, 0); return t.ground(p[0], p[2]); })), up = first + high - 0.45, cells = Math.round(s.len / 3.4), w = s.len / cells;
      beam(m, s, 0, s.len, 0, 0.04, g - 0.8, g + 0.35, C('#4a4d50'), CAST); beam(m, s, 0, s.len, 0, 0.05, up - 0.5, up, C('#3a3d40'), METAL); for (let k = 0; k < cells; k++) { glass(m, s, k * w + 0.12, (k + 1) * w - 0.12, g + 0.35, up - 0.5, 0.03, (w - 0.24) / 2, 3, 0.3 + ((k * 0.17) % 0.6)); for (const e of [k * w, k * w + w / 2 - 0.03]) beam(m, s, e, e + (e === k * w ? 0.12 : 0.06), 0.02, 0.1, g + 0.3, up, C('#2f3235'), METAL); }
      beam(m, s, 0.2, s.len - 0.2, 0, 1.5, up, up + 0.22, C('#303336'), METAL);
      for (const k of s.len > 30 ? [0.22, 0.78] : [0.6]) { const p = s.at(s.len * k, 1, 0); portal(m, s, s.len * k, 2.2, t.ground(p[0], p[2]), C('#2f3235'), 0.06, 2.4); }
      return;
    }
    const n = s.len < 3 ? 0 : Math.max(1, Math.round(s.len / 3.3)); for (let i = 0; i < 4; i++) for (let k = 0; k < n; k++) { const x = (s.len * (k + 0.5)) / n, y = first + i * high, p = s.at(x, 1.2, 0); if (y + 0.2 < t.ground(p[0], p[2])) continue; const tall = (k + (yard ? 0 : i)) % 3 === 1; wins.push(yard ? [x, tall ? 0.95 : 1.55, y + (tall ? 0.1 : 0.8), y + 2.3, tall ? 1 : 2] : [x, tall ? 1.5 : 0.65, y + (tall ? 0.8 : 0.5), y + 2.3, tall ? 2 : 1]); }
    front(m, s, low - 1, top, wins, l);
    if (yard && nz > 0.7 && s.len > 9) { const p = s.at(s.len * 0.5, 1, 0); portal(m, s, s.len * 0.5, 1.6, t.ground(p[0], p[2])); }
    // The corner at the top towards the crossing is dark glass.
    if (nx < -0.7 && v > 5) { const e = s.len * 0.42; beam(m, s, 0, e, 0, 0.04, top - 0.55 - high + 0.1, top - 0.6, C('#3a4045'), METAL); glass(m, s, 0.1, e - 0.1, top - 0.45 - high + 0.5, top - 0.75, 0.05, 1.3, 2, 0.5); }
  });
  roofOver(m, r, top - 0.4, [], C('#454648')); for (const s of sidesOf(r)) if (s.len > 0.05) beam(m, s, -0.02, s.len + 0.02, -0.35, 0.04, top - 0.5, top + 0.05, C('#dfdfdb'), METAL);
  L.box(m, 25.3, 2.4, 3.4, 1.5, top - 0.4, top + 0.6, C('#d6d6d0'), STYLE.metal); L.box(m, 55.3, -1.6, 3.4, 1.5, top - 0.4, top + 0.6, C('#d6d6d0'), STYLE.metal);
  plant(m, L, top - 0.4, [[10, 8, 1.6, 1.2, 1.6, '#c9cac6'], [36, 1, 1.4, 1.0, 1.3, '#c9cac6'], [66, -3, 1.4, 1.0, 1.3, '#c9cac6'], [18, 1, 0.3, 0.3, 0.8], [44, 3, 0.3, 0.3, 0.8], [6, 16, 0.3, 0.3, 0.8]]);
  link(m, t);
}
/** Balconies shut in with panes of glass, one above the other. */
function glazedBays(m: Mesher, s: Side, foot: number, first: number, n: number, high: number, top: number) {
  const slab = C('#e2e1dc'), post_ = C('#8f979b'), cells = Math.round(s.len / 0.85);
  for (let i = 0; i < n; i++) { const y = first + i * high; beam(m, s, 0, s.len, -0.4, 0.05, y - 0.25, y + 0.05, slab, CAST); glass(m, s, 0, s.len, y + 0.05, y + high - 0.25, 0, s.len / cells, 1.15, 0.2 + i * 0.13); beam(m, s, 0, s.len, 0, 0.05, y + 1.08, y + 1.14, post_, METAL); for (let k = 0; k <= cells; k++) beam(near(m), s, (s.len * k) / cells - 0.012, (s.len * k) / cells + 0.012, 0, 0.03, y + 0.05, y + high - 0.25, post_, METAL); beam(m, s, s.len / 2 - 0.09, s.len / 2 + 0.09, -0.3, 0.06, y, y + high - 0.2, slab, CAST); }
  beam(m, s, 0, s.len, -0.3, 0, foot, first - 0.2, slab, CAST); beam(m, s, 0, s.len, -0.3, 0.05, first + n * high - 0.25, top, slab, CAST);
}
/** The bridge of glass over the way in, from the white house to the day centre. */
function link(m: Mesher, t: Terrain) {
  const a: P2 = [-274.0, -40.6], b: P2 = [-272.7, -31.4], c: P2 = [-270.7, -31.7], d: P2 = [-272.0, -40.9], y = t.ground(-273, -36) + 3.35, frame = C('#56676a');
  for (const [p, q, in_] of [[a, b, c], [d, c, a]] as [P2, P2, P2][]) { const s = side(p, q, in_); beam(m, s, 0, s.len, -0.12, 0.03, y - 0.35, y + 0.25, frame, METAL); beam(m, s, 0, s.len, -0.12, 0.03, y + 2.45, y + 2.8, frame, METAL); glass(m, s, 0, s.len, y + 0.25, y + 2.45, 0, 1.15, 2.2, 0.45); for (let u = 0; u <= s.len; u += s.len / 8) beam(m, s, u - 0.03, u + 0.03, -0.02, 0.05, y + 0.2, y + 2.5, frame, METAL); }
  cap(m, [a, b, c, d], y + 2.78, C('#5c6063')); cap(m, [a, b, c, d], y - 0.33, C('#8f9490'), STYLE.metal, false);
}

/** What stops people round the chapel, besides its walls: the bell tower, the walls before it and the fence of the yard. */
export const chapelLines = (): P2[][] => { const { u, v, l, w } = TOWER, r = A.ring(u - l, u + l, v - w, v + w); return [[...r, r[0]], [A.p(25.3, 26.5), ...WALL], YARD, [A.p(6.7, 22.1), A.p(15.5, 22.1)]]; };
