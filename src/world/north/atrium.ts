// Lehtisaari's square houses of the 1960s (1966-68), all on one plan and each a little different: low and closed to the street, two metres lower and open to the garden,
// white walls along both flanks that screen a yard and the way in, and a white beam before the garden front. Plan and walls are read from the city's aerial photo of 2026,
// the faces of the houses are a guess. Corners must match `SQUARES` in tools/map/lehtisaari.py.
import { type Mesher, rectangle } from '../buildings';
import type { Building } from '../data';
import { front, look, Plan, type Win } from '../kit';
import { beam, C, chance, FLAT, METAL, outward, type P2, type Side, sidesOf } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';
import { near, plant, roofOver } from './masses';

/** The corners at both ends of the garden front, the depth of the house, whether the way in is on the left flank seen from the garden's far end, and where cars stand before it (from, to, metres to the street). */
interface Square { a: P2; b: P2; deep: number; left?: true; drive: [number, number, number] }
export const SQUARES: Square[] = [
  { a: [0.14, -9.37], b: [14.4, -2.36], deep: 18.6, drive: [10.4, 15.4, 27] }, { a: [29.81, -6.24], b: [44.09, 1.24], deep: 18.6, drive: [0.6, 6, 28] }, { a: [59.61, -2.88], b: [73.84, 4.24], deep: 18.7, drive: [0.6, 6, 27] },
  { a: [87.45, 4.04], b: [101.76, 11.36], deep: 18.6, drive: [0.6, 5.4, 23.6] }, { a: [112.36, 16.68], b: [126.65, 23.98], deep: 18.7, drive: [0.6, 6.4, 23.6] },
  { a: [36.91, 58.38], b: [22.76, 51.19], deep: 18.8, left: true, drive: [5, 11, 24] }, { a: [65.8, 63.99], b: [51.52, 56.77], deep: 18.8, left: true, drive: [0.6, 5.4, 25] }, { a: [84.16, 89.57], b: [69.88, 82.29], deep: 19, left: true, drive: [9.8, 15, 32] },
  { a: [105.53, 117.72], b: [87.81, 108.62], deep: 15.1, drive: [14.4, 19, 21] }, { a: [139.75, 81.22], b: [132.47, 95.48], deep: 18.7, drive: [3, 8, 26] },
];
/** Walls beside a house, in its own metres: along the yard on one flank, round the way in on the other, and a fin that parts the garden. */
const screens = (q: Square): P2[][] => {
  const w = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]), d = q.deep, yard = q.left ? w + 1.7 : -1.7, way = q.left ? -2 : w + 2, out = q.left ? -1 : 1;
  return [[[yard, -2.8], [yard, 2.7]], [[yard, 5.8], [yard, d - 3.6]], [[way, 6.8], [way, d - 6.4], [way + out * 3.6, d - 6.4]], [[w * 0.49, -4.4], [w * 0.49, -1.7]]];
};
/** The same as lines that stop people. */
export const atriumLines = (): P2[][] => SQUARES.flatMap((q) => { const s = new Plan(q.a, q.b); return screens(q).map((l) => l.map(([u, v]) => s.p(u, v))); });

const DARK = C('#33312f'), POURED = [STYLE.plain, TEXTURE.concrete, 0.35], RENDER = [STYLE.plain, TEXTURE.render, 0.3], WOOD = [STYLE.plain, TEXTURE.wood, 0.3], FELT = C('#566059');
const WALL = ['#e4e1d9', '#dfdacd', '#e9e8e3', '#d8d5cc'], DOOR = ['#6b4a33', '#2f4a44', '#7c3a2c', '#8a6442', '#3b4a5a', '#4a4d4f'];

/** One of the ten on a plan of their own, or a group of them built together. */
export function atriumHouse(m: Mesher, b: Building, t: Terrain) {
  const box = rectangle(outward(b)), q = SQUARES.find((s) => { const w = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), [x, z] = new Plan(s.a, s.b).p(w / 2, s.deep / 2); return Math.hypot(x - box.cx, z - box.cz) < 3; });
  if (q) square(m, q, t); else group(m, b, t);
}

function square(m: Mesher, q: Square, t: Terrain) {
  const f = near(m), a = new Plan(q.a, q.b), w = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]), d = q.deep, k = SQUARES.indexOf(q), lot = (n: number) => chance(k + 1, n), pick = <T,>(l: readonly T[], n: number) => l[Math.floor(lot(n) * l.length)];
  const g = (u: number, v: number) => t.ground(...a.p(u, v)), mean = (l: P2[]) => l.reduce((s, [u, v]) => s + g(u, v), 0) / l.length, street = mean([[2, d + 1], [w / 2, d + 1], [w - 2, d + 1]]), garden = mean([[2, -1.8], [w / 2, -1.8], [w - 2, -1.8]]);
  const y = street + 0.14, low = Math.min(y, garden + 0.14), top = y + 3.05, bottom = Math.min(garden, street, ...[0, w].flatMap((u) => [0, d / 2, d].map((v) => g(u, v)))) - 1.2, tall = y - low > 1.1;
  const l = look(pick(WALL, 1), lot(2) < 0.35 ? TEXTURE.concrete : TEXTURE.render, pick(['#2d2a27', '#4a3324', '#e6e4dd'], 3), undefined, 0.14), leaf = C(DOOR[k % DOOR.length]), [atGarden, right, atStreet, left] = a.sides(0, w, 0, d);
  // Along a side as metres from the street or the garden, whichever way it runs.
  const on = (s: Side, u: number, v: number) => { const [x, z] = a.p(u, v), [ox, , oz] = s.at(0, 0, 0); return (x - ox) * s.dx + (z - oz) * s.dz; };

  // To the garden: panes from wall to wall in four bays, with a second row above where the house is high.
  const wins: Win[] = [], bay = w / 4, blind = 1 + Math.floor(lot(4) * 2); for (let i = 0; i < 4; i++) { const u = bay * (i + 0.5), n = i === blind ? 0 : 3; if (n) wins.push([u, bay - 0.5, low + 0.03, low + 2.3, n]); if (tall) wins.push([u, i === blind ? 1.5 : bay - 0.5, y + (i === blind ? 0.9 : 0.75), top - 0.6, n || 2]); else if (!n) wins.push([u, 1.6, low + 1.0, low + 2.3, 2]); }
  front(m, atGarden, bottom, top, wins, l); if (tall) beam(m, atGarden, 0, w, 0, 0.05, low + 2.45, y + 0.55, lot(5) < 0.5 ? C('#7b5b40') : DARK, WOOD);
  // The beam stands a metre out on posts, open above, and boards or slabs lie beneath it.
  const o = 1.0; for (const u of [0.12, w * 0.49, w - 0.12]) { beam(m, atGarden, on(atGarden, u, 0) - 0.1, on(atGarden, u, 0) + 0.1, 0, o + 0.12, top - 0.5, top, C('#e9e7e0'), RENDER); beam(m, atGarden, on(atGarden, u, 0) - 0.07, on(atGarden, u, 0) + 0.07, o - 0.04, o + 0.1, garden - 0.8, top - 0.5, C('#e9e7e0'), RENDER); }
  beam(m, atGarden, 0, w, o - 0.02, o + 0.14, top - 0.5, top, C('#e9e7e0'), RENDER); beam(m, atGarden, 0.1, w - 0.1, 0, 3.1, garden - 0.9, garden + 0.09, lot(6) < 0.5 ? C('#8f7a62') : C('#a5a198'), lot(6) < 0.5 ? WOOD : POURED);

  // Flanks: narrow panes high up, never below the ground; next to the garden doors to the yard. The way in lies near the street.
  for (const [s, u, way] of [[left, 0, !!q.left], [right, w, !q.left]] as const) {
    const out = u ? 1 : -1, open: Win[] = [], doors: Win[] = [], lowest = (v: number, wide: number) => Math.max(g(u + out * 0.4, v - wide / 2), g(u + out * 0.4, v + wide / 2));
    for (const [v, wide, kind] of (way ? [[2.0, 2.0, 0], [5.4, 1.4, 1], [8.4, 2.6, 2], [11.4, 1.1, 1]] : [[1.9, 2.4, 0], [5.0, 1.8, 0], [8.4, 2.4, 1], [11.6, 1.2, 2], [14.6, 2.4, 1]]) as number[][]) {
      if (v > d - 2 || lot(20 + v + out) < 0.1) continue; const e = lowest(v, wide);
      if (kind === 0 && low + 0.05 > e - 0.1 && tall) open.push([on(s, u, v), wide, Math.max(low + 0.05, e + 0.12), low + 2.3, 2]);
      const lo = Math.max(y + (kind === 2 ? 1.55 : 0.85), e + 0.35), hi = top - 0.62; if (hi - lo > 0.4) open.push([on(s, u, v), wide, lo, hi, wide > 2 ? 3 : wide > 1.3 ? 2 : 1]);
    }
    if (way) {
      const v = d - 2.6, e = g(u + out * 0.8, v), floor = Math.max(y, e + 0.05), c = on(s, u, v); doors.push([c, 1.05, floor, floor + 2.1, 1]); open.push([c + 0.95, 0.6, floor + 0.05, floor + 2.1, 1]);
      beam(m, s, c - 1.1, c + 1.7, 0, 1.5, floor + 2.3, floor + 2.44, DARK, METAL); beam(f, s, c - 1.05, c + 1.65, 0.03, 1.46, floor + 2.28, floor + 2.3, C('#8a6b4c'), WOOD); beam(m, s, c - 1.0, c + 1.4, 0, 1.4, e - 0.6, floor - 0.02, C('#a9a59c'), POURED); beam(f, s, c - 1.0, c - 0.88, 0, 0.1, floor + 1.65, floor + 1.9, C('#d9d4c4'), [STYLE.metal, 1, 0.2]);
    }
    front(m, s, bottom, top, open, l, doors, leaf);
  }

  // To the street a garage door, a band of windows high up and, in some, a wall of boards.
  const [c0, c1] = q.drive, garage = lot(7) < 0.75, mid = (c0 + c1) / 2, wide = Math.min(4.6, c1 - c0 - 0.4), high: Win[] = [], free = (u: number, h: number) => Math.abs(u - mid) > wide / 2 + h + 0.3;
  for (let i = 0, n = 5; i < n; i++) { const u = (w * (i + 0.5)) / n, slim = lot(30 + i) < 0.4, h = slim ? 0.45 : 1.2; if (free(u, h) && lot(40 + i) > 0.15) high.push([on(atStreet, u, d), h * 2, slim ? y + 0.5 : y + 1.45, top - 0.62, slim ? 1 : 2]); }
  front(m, atStreet, bottom, top, high, l); const p = on(atStreet, mid, d), e = Math.min(y, g(mid, d + 0.6));
  if (garage) {
    const board = lot(8) < 0.6 ? C('#7a5a40') : C('#d5d2c9'); beam(m, atStreet, p - wide / 2, p + wide / 2, 0, 0.04, e - 0.1, e + 2.2, board, WOOD); beam(m, atStreet, p - wide / 2 - 0.08, p + wide / 2 + 0.08, 0, 0.07, e + 2.2, e + 2.32, DARK, METAL);
    for (let i = 1; i < 8; i++) beam(f, atStreet, p - wide / 2, p + wide / 2, 0.04, 0.05, e + i * 0.27 - 0.008, e + i * 0.27 + 0.008, C('#2b2622'), FLAT);
  } else {
    // A roof over the car instead, on two posts of steel.
    beam(m, atStreet, p - wide / 2 - 0.3, p + wide / 2 + 0.3, 0, 4.8, top - 0.72, top - 0.5, DARK, METAL); for (const s of [-1, 1]) beam(m, atStreet, p + s * (wide / 2 + 0.1) - 0.05, p + s * (wide / 2 + 0.1) + 0.05, 4.5, 4.6, e - 0.7, top - 0.72, C('#3b3e40'), METAL);
    beam(m, atStreet, p - wide / 2, p + wide / 2, 0, 0.04, e - 0.1, top - 0.8, C('#7a5a40'), WOOD);
  }
  // A strip of boards ties the windows together under the roof in some.
  if (lot(9) < 0.5) beam(m, atStreet, 0, w, 0, 0.035, top - 0.58, top - 0.3, C('#6f543c'), WOOD);

  // A flat roof with a dark edge; the gutter in its middle, two square domes and four round ones, a chimney.
  const ring = a.ring(0, w, 0, d); roofOver(m, ring, top - 0.05, [], FELT);
  for (const s of [atGarden, right, atStreet, left]) { beam(m, s, -0.14, s.len + 0.14, -0.05, 0.14, top - 0.3, top, DARK, METAL); beam(m, s, -0.14, s.len + 0.14, -0.05, 0.16, top - 0.04, top + 0.03, C(lot(10) < 0.6 ? '#4a4d4c' : '#cfccc3'), METAL); }
  for (const [u, v] of [[w / 2 - 1.6, d / 2 - 0.8], [w / 2 + 1.2, d / 2 + 0.7]]) { a.box(m, u, v, 0.62, 0.62, top - 0.1, top + 0.28, C('#dfe2df'), STYLE.metal); a.box(m, u, v, 0.54, 0.54, top + 0.28, top + 0.4, C('#aebcc2'), STYLE.metal); }
  plant(m, a, top - 0.05, [[w / 2 - 2.4, d / 2 - 2.6, 0.28, 0.28, 0.55, '#b9bdbd'], [w / 2 + 2.6, d / 2 - 0.9, 0.28, 0.28, 0.5, '#b9bdbd'], [w / 2 - 1.5, d / 2 + 2.6, 0.28, 0.28, 0.55, '#b9bdbd'], [w / 2 + 1.0, d / 2 + 2.9, 0.28, 0.28, 0.5, '#b9bdbd'], [3, 5, 0.08, 0.08, 0.6], [w - 3, d - 4, 0.08, 0.08, 0.5]]);
  if (lot(11) < 0.6) a.box(m, w * 0.3, d * 0.34, 0.5, 0.38, top - 0.2, top + 0.95, C(l.c.getStyle()), STYLE.plain);
  // Rafters over a corner of the garden, painted white.
  if (lot(12) < 0.45) { const u0 = w - 4.4, u1 = w - 0.3; for (const u of [u0, u1]) a.box(m, u, -3.9, 0.05, 0.05, garden - 0.7, garden + 2.5, C('#dcdad2'), STYLE.metal); a.box(m, (u0 + u1) / 2, -3.9, (u1 - u0) / 2 + 0.2, 0.05, garden + 2.4, garden + 2.52, C('#dcdad2'), STYLE.metal); for (let u = u0; u <= u1 + 0.01; u += 0.68) a.box(f, u, -2.6, 0.03, 1.5, garden + 2.52, garden + 2.62, C('#dcdad2'), STYLE.metal); }

  // Walls of the yards, level on top, stepping down once where the ground falls.
  for (const line of screens(q)) for (let i = 1; i < line.length; i++) {
    const [u0, v0] = line[i - 1], [u1, v1] = line[i], len = Math.hypot(u1 - u0, v1 - v0), n = Math.max(1, Math.round(len / 5));
    const at = (r: number): P2 => [u0 + (u1 - u0) * r, v0 + (v1 - v0) * r]; let last = Infinity;
    for (let j = 0; j < n; j++) {
      const p0 = at(j / n), p1 = at((j + 1) / n), h = [p0, at((j + 0.5) / n), p1].map(([u, v]) => g(u, v)), base = Math.min(...h) - 0.6; let over = Math.max(...h) + 1.75; if (Math.abs(over - last) < 0.35) over = last; last = over;
      const [mu, mv] = at((j + 0.5) / n), lu = Math.abs(p1[0] - p0[0]) / 2 + 0.1, lv = Math.abs(p1[1] - p0[1]) / 2 + 0.1; a.box(m, mu, mv, lu, lv, base, over, l.c); a.box(m, mu, mv, lu + 0.03, lv + 0.03, over, over + 0.05, C('#d9d7d0'), STYLE.metal);
    }
  }
}

/** Several of them wall to wall: the same faces round an outline of steps. */
function group(m: Mesher, b: Building, t: Terrain) {
  const r = outward(b), ground = r.map((p) => t.ground(...p)).sort((p, q) => p - q), low = ground[0], y = ground[Math.floor(ground.length * 0.7)] + 0.12, top = y + 3.05, l = look('#e3e0d8', TEXTURE.render, '#3a3430', undefined, 0.14), sides = sidesOf(r).filter((s) => s.len > 0.3), f = near(m);
  sides.forEach((s, n) => {
    const w: Win[] = [], d: Win[] = [], count = Math.floor(s.len / 3.1), lot = (k: number) => chance(n + b.p[0][1], k), outside = (u: number) => { const p = s.at(u, 0.7, 0); return t.ground(p[0], p[2]); }, sunny = s.dx < -0.3; // to the south-west the gardens
    let door = !sunny && s.len > 8 ? Math.floor(lot(1) * count) : -1;
    for (let k = 0; k < count; k++) {
      const u = (s.len * (k + 0.5)) / count, g = outside(u), kind = Math.floor(lot(k + 5) * 4), wide = Math.min(2.5, s.len / count - 0.6);
      if (k === door && g < y + 0.6) { d.push([u, 1.1, g + 0.1, g + 2.2, 1]); beam(m, s, u - 0.9, u + 0.9, 0, 1.2, g + 2.4, g + 2.54, DARK, METAL); door = -1; continue; }
      if (sunny) { if (kind) w.push([u, wide, Math.max(g + 0.12, y + 0.04), y + 2.4, 3]); if (g < y - 2.2) w.push([u, wide, g + 0.12, g + 1.95, 3]); }
      else { const lo = Math.max(g + 0.4, y + (kind < 2 ? 1.5 : 0.85)); if (kind < 3 && y + 2.4 - lo > 0.4) w.push([u, kind === 1 ? wide : wide * 0.6, lo, y + 2.4, kind === 1 ? 3 : 2]); }
    }
    front(m, s, low - 1.2, top, w, l, d, C(DOOR[n % DOOR.length]));
    beam(m, s, -0.12, s.len + 0.12, -0.05, 0.14, top - 0.3, top, DARK, METAL); beam(m, s, -0.12, s.len + 0.12, -0.05, 0.16, top - 0.04, top + 0.03, C('#4a4d4c'), METAL); if (s.len > 6 && n % 2) beam(f, s, 0, s.len, 0, 0.035, top - 0.56, top - 0.3, C('#6f543c'), WOOD);
  });
  roofOver(m, r, top - 0.05, [], FELT);
  const box = rectangle(r), a = new Plan([box.cx, box.cz], [box.cx + box.ux, box.cz + box.uz]), many = Math.max(1, Math.round(box.l / 5.5));
  for (let k = 0; k < many; k++) for (const [u, v] of [[-1.2, -0.8], [1.3, 0.9]]) { const c = u + (k - (many - 1) / 2) * 10.5; if (Math.abs(c) > box.l - 2) continue; a.box(m, c, v, 0.62, 0.62, top - 0.1, top + 0.28, C('#dfe2df'), STYLE.metal); a.box(m, c, v, 0.54, 0.54, top + 0.28, top + 0.4, C('#aebcc2'), STYLE.metal); }
}
