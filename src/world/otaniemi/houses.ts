// Houses of the campus that a wall of one kind all round does not describe, drawn after photographs and the facade pictures of Espoo's city model:
// the manor of Hagalund, the students' hall Servin mökki, the yard before the chapel, the strips of light in Otahalli, and the western way down to the metro at Tietotie.
import type { Mesher } from '../buildings';
import type { Building } from '../data';
import type { Part } from '../keilaniemi/measured';
import { strut } from '../keilaniemi/parts';
import { chimney, front, look, Plan, plinth, roof, type Win } from '../kit';
import { LIT, litSign, metroSign } from '../metro';
import { near } from '../north/masses';
import { beam, C, cap, FLAT, flight, METAL, outward, type P2, pane, type Side, side, sidesOf } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';
import { MEASURED } from './measured';

const WOOD = [STYLE.plain, TEXTURE.wood, 0.4], BRICK = [STYLE.plain, TEXTURE.brick, 0.3], CAST = [STYLE.plain, TEXTURE.concrete, 0.4], GLAZED = (seed: number) => [STYLE.glazed, 3, seed];
/** The walls of a measured building, seen from outside, with their tops at both ends and the direction they face; `on` is set for those that stand on a roof. */
export function* standing(parts: Part[]): Generator<{ s: Side; a: number; b: number; out: P2; mid: P2; on: number | undefined }> {
  for (const p of parts) for (const [x0, z0, a, x1, z1, b, on] of p.w) {
    const len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.3) continue;
    const out: P2 = [(z1 - z0) / len, (x0 - x1) / len], mid: P2 = [(x0 + x1) / 2, (z0 + z1) / 2], s = side([x0, z0], [x1, z1], [mid[0] - out[0], mid[1] - out[1]]), q = s.at(0, 0, 0), turned = Math.hypot(q[0] - x0, q[2] - z0) > 0.01;
    yield { s, a: turned ? b : a, b: turned ? a : b, out, mid, on };
  }
}

/** The manor: two storeys of dark red boards under a pale hipped roof of tin, white frames, and a white porch with a balcony towards the garden. */
export function manor(m: Mesher, _: Building, t: Terrain) {
  const a = new Plan([-391.2, -109.7], [-374.95, -114.2]), L = 16.85, D = 9.75, red = look('#5a221d', TEXTURE.wood, '#e9e6dc', '#ece9e0', 0.1), white = C('#e8e5dc'), tin = '#b7b8b3', f = near(m);
  const ground = a.ring(0, L, 0, D).map(([x, z]) => t.ground(x, z)), g = Math.min(...ground), base = Math.max(...ground) + 0.35, eave = 25.55, up = base + 3.25, low = base + 0.75, mid = L / 2;
  const [north, east, south, west] = a.sides(0, L, 0, D), pair = (u: number): Win[] => [[u, 1.1, up + 0.7, up + 2.35, 2, 3], [u, 1.1, low, low + 1.7, 2, 3]];
  // Towards the garden: a door to the balcony over the porch, two windows on each side of it.
  front(m, south, base, eave, [1.6, 4.9, L - 4.9, L - 1.6].flatMap(pair), red, [[mid, 1.2, up + 0.12, up + 2.35, 2, 3], [mid, 1.6, base + 0.05, base + 2.3, 2, 1]], white);
  front(m, north, base, eave, [1.7, 5.0, L - 1.7].flatMap(pair), red);
  for (const s of [east, west]) front(m, s, base, eave, [2.2, 7.4].map((u): Win => [u, 1.05, up + 0.7, up + 2.3, 2, 3]), red);
  for (const s of [north, east, south, west]) { plinth(m, s, g - 1, base, C('#8b867c')); beam(f, s, 0, s.len, 0, 0.05, up + 0.1, up + 0.26, white, FLAT); for (const u of [0, s.len - 0.16]) beam(m, s, u, u + 0.16, 0, 0.04, base, eave, white, FLAT); }
  const top = roof(m, a, 0, L, 0, D, eave, { cover: 'sheet', c: tin, pitch: 0.46, over: 0.45, hip: [5.6, 5.6], trim: white });
  for (const u of [6.3, 10.5]) chimney(m, a, u, 4.9, 0.95, 0.75, top - 0.8, top + 1.05, C('#8c989d'), false);
  // The stair tower at the back, and a low wing at each end. Their roofs lean on the house.
  const small = (u: number, tall = 1.5): Win => [u, 1, low, low + tall, 2, 3], parts: [number, number, number, number, number, Win[][]][] = [
    [5.3, 10.3, -3.2, 0.2, 24.75, [[[1.4, 1, up + 0.4, up + 1.9, 2, 3], [3.6, 1, up + 0.4, up + 1.9, 2, 3], small(1.4, 1.6), small(3.6, 1.6)], [], [], []]],
    [-4.45, 0.1, 0.5, 9.6, 22.1, [[], [], [small(2.2)], [small(2.4), small(6.6)]]], [L - 0.1, 21.2, 0.7, 9.4, 22.1, [[], [small(2.4), small(6.4)], [small(2.4)], []]]];
  for (const [u0, u1, v0, v1, high, windows] of parts) {
    const sides = a.sides(u0, u1, v0, v1), back = v0 < 0, o = 0.35, r = [a.at(u0 - o, v0 - o, high), a.at(u1 + o, v0 - o, high), a.at(u1 + o, v1 + o, high), a.at(u0 - o, v1 + o, high)];
    sides.forEach((s, i) => { front(m, s, base, high, windows[i], red); plinth(m, s, g - 1, base, C('#8b867c')); });
    for (const i of back ? [2, 3] : u0 < 0 ? [1, 2] : [0, 3]) r[i][1] += 0.9;
    m.face(r, C(tin), [STYLE.sheet, 0, 0.3], true, [[0, 0], [u1 - u0, 0], [u1 - u0, v1 - v0], [0, v1 - v0]]); m.face(r.map(([x, y, z]) => [x, y - 0.2, z]), white, FLAT, false);
    r.forEach((p, i) => { const q = r[(i + 1) % 4]; m.face([p, q, [q[0], q[1] - 0.2, q[2]], [p[0], p[1] - 0.2, p[2]]], white, FLAT, false); });
    for (const s of sides) { const along = s.dx * a.ux + s.dz * a.uz; if (back ? Math.abs(along) > 0.5 : Math.abs(along) < 0.5) continue; const p = s.at(0, 0, 0), start = Math.hypot(...(a.uv(p[0], p[2]).map((v, i) => (i === (back ? 1 : 0) ? v - (back ? v1 : u0 < 0 ? u1 : u0) : 0)) as P2)) < 0.3; m.face([s.at(0, 0, high), s.at(s.len, 0, high), s.at(start ? 0 : s.len, 0, high + 0.8)], red.c, red.style, false); }
  }
  // The porch: four white columns, a balcony with a rail of slender bars.
  const w = 2.5, out = 2.35, floor = base - 0.02, deck = up + 0.05;
  beam(m, south, mid - w, mid + w, 0, out, g - 0.6, floor, C('#8a867d'), CAST); beam(m, south, mid - 1.4, mid + 1.4, out, out + 0.4, g - 0.6, floor - 0.17, C('#8a867d'), CAST); beam(m, south, mid - w - 0.1, mid + w + 0.1, 0, out + 0.1, deck - 0.34, deck, white, FLAT);
  for (const u of [-w + 0.14, -0.95, 0.95, w - 0.14]) { beam(m, south, mid + u - 0.12, mid + u + 0.12, out - 0.3, out - 0.06, floor, deck - 0.34, white, FLAT); beam(m, south, mid + u - 0.07, mid + u + 0.07, out - 0.2, out - 0.06, deck, deck + 1.05, white, FLAT); }
  for (const h of [0.12, 0.95]) { beam(m, south, mid - w, mid + w, out - 0.17, out - 0.1, deck + h, deck + h + 0.07, white, FLAT); for (const u of [mid - w, mid + w - 0.07]) beam(m, south, u, u + 0.07, 0, out - 0.1, deck + h, deck + h + 0.07, white, FLAT); }
  for (let u = -w + 0.12; u < w; u += 0.16) beam(f, south, mid + u, mid + u + 0.035, out - 0.15, out - 0.12, deck + 0.1, deck + 0.98, white, FLAT);
}

/** The students' hall: long walls of glass between dark timber, a second strip of glass under the roof, and eaves of bare beams far out over the terrace. */
export function servin(m: Mesher, t: Terrain) {
  const dark = C('#35302a'), f = near(m), pine = C('#8d6a45');
  for (const { s, a, b, out, mid, on } of standing(MEASURED['Servin mökki'])) {
    if (on != null || Math.abs(out[0]) < 0.7 || s.len < 3) continue;
    const g = Math.max(t.ground(mid[0] + out[0], mid[1] + out[1]), 18.4) + 0.12, top = Math.min(a, b), west = out[0] < 0 && s.len > 20, n = Math.max(2, Math.round(s.len / 1.65)), split = Math.min(g + 2.45, top - 0.55);
    pane(m, s, 0.1, s.len - 0.1, g, split, 0.03, C('#5c6c70'), GLAZED(0.3), s.len / n, 2.4); if (top - split > 1.1) pane(m, s, 0.1, s.len - 0.1, split + 0.35, top - 0.3, 0.03, C('#66777b'), GLAZED(0.6), (s.len / n) * 2, 3);
    beam(m, s, 0, s.len, 0, 0.1, split, split + 0.35, dark, WOOD); beam(m, s, 0, s.len, 0, 0.1, g - 0.5, g + 0.1, dark, WOOD);
    for (let k = 0; k <= n; k++) { const u = Math.max(0.07, Math.min(s.len - 0.07, (s.len * k) / n)); beam(k % 2 ? f : m, s, u - 0.06, u + 0.06, 0, 0.13, g - 0.4, top, dark, WOOD); }
    const deep = west ? 2.3 : 0.9, half = Math.max(1, Math.floor(n / 2)); beam(m, s, -0.2, s.len + 0.2, -0.2, deep, top - 0.06, top + 0.14, C('#4b4b49'), METAL);
    for (let k = 0; k <= half; k++) { const u = Math.max(0.1, Math.min(s.len - 0.1, (s.len * k) / half)); beam(m, s, u - 0.07, u + 0.07, 0, deep - 0.1, top - 0.36, top - 0.06, pine, WOOD); }
  }
}

const SLAT = C('#2a2623'), BLACK = C('#24272a');
/** Level slats of black timber from a to b; they stand out on the side away from `behind`. */
function slats(m: Mesher, a: P2, b: P2, behind: P2, y0: number, y1: number) { const s = side(a, b, behind); for (let y = y0; y < y1 - 0.05; y += 0.21) beam(m, s, 0, s.len, 0.05, 0.1, y, y + 0.115, SLAT, WOOD); return s; }
/** Before the chapel: a tall screen of slats, broad steps up to the yard, the bell in its cage of slats on four posts of steel with a cross on top, and a wall of brick with slats above it. */
export function chapelYard(m: Mesher, t: Terrain) {
  const g = t.ground(566, -860), yard: P2 = [565, -862], s = slats(m, [568.6, -850.4], [554, -855.1], yard, g + 0.15, g + 4.1);
  for (let k = 0; k <= 8; k++) { const u = (s.len * k) / 8, p = s.at(u, 0, 0); beam(m, s, Math.max(0, u - 0.06), Math.min(s.len, u + 0.06), -0.08, 0.05, t.ground(p[0], p[2]) - 0.5, g + 4.25, SLAT, WOOD); }
  // The bell's cage stands square with the chapel.
  const a = new Plan([565.1, -864.4], [568.0, -863.5]), w = 3, h0 = g + 3.1, h1 = g + 8.3, metal = STYLE.metal, half = w / 2, r = a.ring(0, w, 0, w);
  for (const [u, v] of [[0, 0], [w, 0], [w, w], [0, w]]) a.box(m, u, v, 0.08, 0.08, g - 0.5, h1 + 0.1, BLACK, metal);
  r.forEach((p, i) => slats(m, p, r[(i + 1) % 4], a.p(half, half), h0, h1)); for (const y of [h0 - 0.05, h1]) for (const q of a.sides(0, w, 0, w)) beam(m, q, 0, q.len, -0.05, 0.05, y, y + 0.1, BLACK, METAL);
  a.box(m, half, half, 0.42, 0.42, h1 - 2.2, h1 - 1.3, C('#6d5a3a'), metal); a.box(m, half, half, 1.5, 0.05, h1 - 1.3, h1 - 1.2, BLACK, metal);
  a.box(m, half, half, 0.045, 0.045, h1 - 1.2, h1 + 2.1, BLACK, metal); a.box(m, half, half, 0.75, 0.045, h1 + 1.3, h1 + 1.39, BLACK, metal);
  // The wall of brick, from the steps to the corner of the porch.
  const from: P2 = [571.8, -858.6], to: P2 = [574.8, -868.4], e = side(from, to, yard), y = g + 2.35, foot = Math.min(t.ground(573, -858), t.ground(576, -868)) - 0.5;
  beam(m, e, 0, e.len, -0.32, 0, foot, y, C('#83503f'), BRICK); beam(m, e, -0.03, e.len + 0.03, -0.35, 0.03, y, y + 0.07, C('#4a4643'), METAL); slats(m, from, to, yard, y + 0.15, y + 1.5); for (let k = 0; k <= 5; k++) { const u = (e.len * k) / 5; beam(m, e, Math.max(0, u - 0.05), Math.min(e.len, u + 0.05), -0.06, 0.05, y, y + 1.6, BLACK, METAL); }
  const steps = t.flights.find((q) => Math.hypot(q.a[0] - 571.35, q.a[1] + 854.15) < 0.6); if (steps) flight(m, steps, [], C('#9b968c'));
}

/** Otahalli: slats before a strip of glass high under the eaves of the halls, and the glazed corner at the way in. */
export function otahalli(m: Mesher, t: Terrain) {
  const grey = C('#8f9492'), f = near(m);
  for (const { s, a, b, out, mid } of standing(MEASURED.Otahalli)) {
    if (Math.abs(out[0]) < 0.9 || s.len < 25) continue;
    const top = Math.min(a, b) - 0.45, deep = mid[0] < 420 ? 4.9 : mid[0] > 480 ? 2.3 : 2.9, n = Math.round(s.len / 0.95); pane(m, s, 0.6, s.len - 0.6, top - deep, top, 0.03, C('#55605f'), GLAZED(0.4), 1.8, deep / 2);
    for (let k = 0; k <= n; k++) { const u = 0.6 + ((s.len - 1.2) * k) / n; beam(k % 2 ? f : m, s, u - 0.05, u + 0.05, 0, 0.16, top - deep, top, grey, METAL); } for (const y of [top - deep - 0.08, top - deep * 0.45]) beam(m, s, 0.6, s.len - 0.6, 0, 0.1, y, y + 0.08, grey, METAL);
  }
  // Where the hall ends a hand's breadth further out than the next step of its vault, the model has no wall between them.
  const joint = side([408.75, -339.83], [409.3, -339.83], [409, -335]); pane(m, joint, 0, joint.len, t.ground(408.4, -340) - 0.6, 18.75, 0, C('#cfcdc5'), [STYLE.plain, TEXTURE.render, 0.3]);
  // The low part at the corner of the yard: large windows upstairs, a door beneath.
  const wall = look('#cfcdc5', TEXTURE.render, '#e4e4df'), g = Math.min(t.ground(487.5, -342), t.ground(485, -347));
  for (const s of sidesOf([[482.9, -346.4], [486.8, -346.4], [487, -337.9], [482.9, -337.9]])) {
    const x = s.at(s.len / 2, 0, 0), out: Side = { ...s, at: (u, o, y) => s.at(u, o + 0.05, y) }; if (x[0] < 483.5) continue;
    if (s.len > 6) front(m, out, g - 0.6, 9.75, [[2.2, 2.6, g + 3.7, g + 5.8, 3, 2], [5.8, 2.6, g + 3.7, g + 5.8, 3, 2], [2.2, 2.8, g + 0.7, g + 2.3, 4, 1]], wall, [[6.2, 1.8, g + 0.05, g + 2.35, 2, 1]]); else if (x[2] < -345) front(m, out, g - 0.6, 9.75, [[2, 2.8, g + 3.7, g + 5.8, 3, 2], [1.4, 1.7, g + 0.7, g + 2.3, 2, 1]], wall);
  }
}

/** What the common letters lack in AALTO-YLIOPISTO, the hyphen and the Y, for a line of them that begins with the sign of the metro at `u0` and `o` off the wall. */
export function lacking(f: Mesher, s: Side, u0: number, o: number, y: number, size: number) {
  const d = size / 6, q = (k: number, i: number, j: number) => s.at(u0 + (k * 5.6 + i) * d, o + 0.01, y + j * d);
  for (const [p, r] of [[q(7, 1, 3), q(7, 3, 3)], [q(8, 0, 6), q(8, 2, 3)], [q(8, 4, 6), q(8, 2, 3)], [q(8, 2, 3), q(8, 2, 0)]]) strut(f, p, r, d * 0.42, C('#f4f4ef'), LIT);
}
function aalto(f: Mesher, s: Side, u0: number, o: number, y: number, size: number) { const l = s.at(u0, o, y); litSign(f, 'M AALTO  LIOPISTO', l[0], l[1], l[2], s.dx, s.dz, size); lacking(f, s, u0, o, y, size); }

/** The western way down to the metro at Tietotie: walls of glass under a deep edge of dark sheet, a slanting pane over the pointed end, and the doors deep under a ceiling of brown triangles. */
export function metroHall(m: Mesher, b: Building, t: Terrain) {
  const ring = outward(b), dark = C('#34373a'), seam = C('#25282a'), f = near(m), SHEET = [STYLE.metal, 0, 0.2], glassy = C('#5f7178'), TOP = 14.85, at = (p: P2, y: number) => [p[0], y, p[1]];
  if (ring.length < 5) { // the pointed end, a roof of glass falling to the corner
    const by = (f: (p: P2) => number) => ring.reduce((p, q) => (f(q) < f(p) ? q : p)), tip = by((p) => p[1]), w = by((p) => p[0]), e = by((p) => -p[0]), g = t.ground(...tip), high = TOP - 0.2, y = (r: P2) => (r === tip ? g + 2.2 : high);
    m.face([at(w, high), at(e, high), at(tip, g + 2.2)], glassy, GLAZED(0.35), true, [[0, 0, 1.6, 1.6], [12.5, 0, 1.6, 1.6], [7, 8, 1.6, 1.6]]);
    for (const [p, q] of [[tip, w], [e, tip]] as [P2, P2][]) {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.round(l / 1.6), nx = (q[1] - p[1]) / l, nz = -(q[0] - p[0]) / l, away = nx * (tip[0] - (w[0] + e[0]) / 2) + nz * (tip[1] - (w[1] + e[1]) / 2) > 0 ? 1 : -1;
      m.quad([at(p, g - 1), at(p, y(p)), at(q, y(q)), at(q, g - 1)], [nx * away, 0, nz * away], glassy, [[0, 0, 1.6, 2.6], [0, y(p) - g + 1, 1.6, 2.6], [l, y(q) - g + 1, 1.6, 2.6], [l, 0, 1.6, 2.6]], GLAZED(0.5)); strut(m, at(p, y(p)), at(q, y(q)), 0.09, dark);
      for (let k = 0; k <= n; k++) { const h = k / n, c: P2 = [p[0] + (q[0] - p[0]) * h, p[1] + (q[1] - p[1]) * h]; strut(f, at(c, g - 0.5), at(c, y(p) + (y(q) - y(p)) * h), 0.05, dark); }
    }
    strut(m, at(w, high), at(e, high), 0.12, dark); for (const k of [0.25, 0.5, 0.75]) strut(m, [w[0] + (e[0] - w[0]) * k, high + 0.02, w[1] + (e[1] - w[1]) * k], at(tip, g + 2.25), 0.05, dark); return;
  }
  cap(m, ring, TOP - 0.1, C('#a9a49a'));
  for (const s of sidesOf(ring)) {
    if (s.len < 0.6) continue;
    const c = s.at(s.len / 2, 0.8, 0), g = t.ground(c[0], c[2]), nx = -s.dz, nz = s.dx, foot = Math.min(...[0, 0.5, 1].map((k) => { const p = s.at(s.len * k, 0.8, 0); return t.ground(p[0], p[2]); })) - 1;
    const seams = (o: number, y0: number, y1: number) => { for (let u = 0.3; u < s.len; u += 0.55) beam(f, s, u, u + 0.03, o - 0.02, o + 0.03, y0, y1, seam, METAL); };
    if (Math.abs(nz) > 0.99 && c[2] < -440) continue; // open to the glass at the end
    if (nx < -0.5 && nz > 0.4 && c[0] < -345) { // the way in
      const inn = -2.4, y = g + 0.02, h = TOP - 1.25, end = s.len - 1.35, back: Side = { ...s, at: (u, o, v) => s.at(u, o + inn, v) }, brown = C('#5a3524'), line = C('#2c1a12');
      beam(m, s, -0.1, s.len + 0.1, -0.3, 0.45, h, TOP + 0.05, dark, SHEET); seams(0.45, h, TOP + 0.05);
      pane(m, back, 0, s.len, y - 0.6, h, 0, C('#2b2e30'), SHEET); pane(m, back, 0.5, end, y, y + 2.45, 0.04, C('#7b8a8c'), GLAZED(0.7), 1.15, 2.5); pane(m, back, 0.5, end, y + 3.05, h, 0.04, C('#7b8a8c'), GLAZED(0.8), 1.7, 2);
      for (let k = 0; k <= 4; k++) { const u = 0.5 + ((end - 0.5) * k) / 4; beam(m, back, u - 0.05, u + 0.05, 0.02, 0.12, y, h, dark, METAL); }
      beam(m, back, 0.45, end + 0.05, 0.1, 0.35, y + 2.75, y + 3.05, C('#cf1f2b'), METAL); beam(m, back, 0.45, end + 0.05, 0.1, 0.34, y + 2.45, y + 2.75, C('#f4f4ef'), LIT);
      aalto(f, back, 0.6, 0.36, y + 2.81, 0.19);
      m.face([s.at(0, inn, y), s.at(0, 0.3, y), s.at(s.len, 0.3, y), s.at(s.len, inn, y)], C('#77756f'), CAST); m.quad([s.at(0, inn, h), s.at(s.len, inn, h), s.at(s.len, 0.4, h), s.at(0, 0.4, h)], [0, -1, 0], brown, [[0, 0, 0, 3], [s.len, 0, 0, 3], [s.len, 2.8, 0, 3], [0, 2.8, 0, 3]], METAL);
      for (let u = 0; u < s.len; u += 1.1) { const v = Math.min(s.len, u + 1.1); strut(f, s.at(u, inn, h - 0.01), s.at(v, 0.4, h - 0.01), 0.015, line); strut(f, s.at(v, inn, h - 0.01), s.at(u, 0.4, h - 0.01), 0.015, line); }
      for (const [u, k] of [[0, 1], [s.len, -1]]) m.quad([s.at(u, inn, y - 0.6), s.at(u, inn, h), s.at(u, 0, h), s.at(u, 0, y - 0.6)], [s.dx * k, 0, s.dz * k], k > 0 ? glassy : dark, [[0, 0, 1.2, 3], [0, 5, 1.2, 3], [2.4, 5, 1.2, 3], [2.4, 0, 1.2, 3]], k > 0 ? GLAZED(0.2) : SHEET);
      for (const u of [s.len * 0.3, s.len * 0.7]) beam(f, s, u - 0.5, u + 0.5, -1.2, -1.1, h - 0.06, h - 0.02, C('#f4e8cf'), LIT);
      const p = s.at(s.len * 0.25, 6.5, 0); metroSign(m, p[0], t.ground(p[0], p[2]), p[2], s.dx, s.dz); continue;
    }
    if (nx < -0.5 && nz < -0.4 && s.len > 10) { // glass towards the street
      const h = TOP - 1.35, n = Math.max(1, Math.round(s.len / 1.6)); beam(m, s, 0, s.len, 0, 0.12, foot, g + 0.55, dark, SHEET); pane(m, s, 0, s.len, g + 0.5, h, 0, glassy, GLAZED(0.45), s.len / n, 3); beam(m, s, 0, s.len, -0.1, 0.45, h, TOP + 0.05, dark, SHEET); seams(0.45, h, TOP + 0.05);
      for (let k = 0; k <= n; k++) { const u = (s.len * k) / n; beam(m, s, Math.max(0, u - 0.045), Math.min(s.len, u + 0.045), 0, 0.12, g + 0.5, h, dark, METAL); } continue;
    }
    pane(m, s, 0, s.len, foot, TOP, 0, dark, SHEET); beam(m, s, 0, s.len, -0.3, 0.06, TOP - 0.2, TOP + 0.05, dark, METAL); seams(0, foot, TOP - 0.2);
  }
}
