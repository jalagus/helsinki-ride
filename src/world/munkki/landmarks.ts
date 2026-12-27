// Buildings of Munkkiniemi modelled by hand after photos (Wikimedia Commons) and the city's aerial picture; outlines and heights come from the map unless given here.
import type * as THREE from 'three';
import { box, type Mesher, PAINTED } from '../buildings';
import type { Building } from '../data';
import { beam, C, cap, clockwise, FLAT, flight, glass, grow, ledge, METAL, type P2, railing, type Side, side, sidesOf } from '../shapes';
import { chimney, flagpole, front, type Look, look, Plan, plinth, portal, roof, row, type Win } from '../kit';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';

type Make = (m: Mesher, b: Building, t: Terrain) => void;
/** Lowest and highest ground round an outline. */
const ground = (ring: P2[], t: Terrain) => { const g = ring.map(([x, z]) => t.ground(x, z)); return [Math.min(...g), Math.max(...g)]; };
/** Windows every `gap` metres of a wall. */
const even = (s: Side, gap: number, w: number, lo: number, hi: number, across = 2, up = 1, end = 0.5): Win[] => row(Math.max(0, Math.floor((s.len - 2 * end) / gap)), end, s.len - end, w, lo, hi, across, up);
/** An outline with windows chosen for each wall. */
const body = (m: Mesher, ring: P2[], y0: number, y1: number, l: Look, wins: (s: Side) => Win[]) => { for (const s of sidesOf(ring)) front(m, s, y0, y1, wins(s), l); };
/** Which way a wall faces: x and z of its outward direction. */
const faces = (s: Side) => [-s.dz, s.dx] as const;
const ring = (x: number, z: number, r: number, n = 40): P2[] => Array.from({ length: n }, (_, k) => [x + Math.cos((k / n) * 2 * Math.PI) * r, z + Math.sin((k / n) * 2 * Math.PI) * r]);
/** A low parapet round a flat roof. */
const edge = (m: Mesher, r: P2[], y: number, h: number, c: THREE.Color) => { for (const s of sidesOf(r)) beam(m, s, -0.03, s.len + 0.03, -0.25, 0.05, y - 0.02, y + h, c, METAL); };
const cross = (m: Mesher, x: number, z: number, y: number, h: number, dx: number, dz: number, c = C('#3c3f41')) => { box(m, x, z, dx, dz, 0.045, 0.045, y, y + h, c, 0.3, STYLE.metal); box(m, x, z, dx, dz, h * 0.29, 0.045, y + h * 0.64, y + h * 0.64 + 0.1, c, 0.3, STYLE.metal); };

/** Balustrade of turned posts round a flat roof, as on the manor. */
function balustrade(m: Mesher, r: P2[], y: number, c: THREE.Color) {
  const f = m.fine ?? m;
  for (const s of sidesOf(r)) {
    const n = Math.max(1, Math.round(s.len / 2.6));
    beam(m, s, 0, s.len, -0.32, -0.08, y, y + 0.14, c); beam(m, s, 0, s.len, -0.32, -0.08, y + 0.84, y + 0.97, c);
    for (let k = 0; k <= n; k++) { const u = 0.2 + ((s.len - 0.4) * k) / n; beam(m, s, u - 0.2, u + 0.2, -0.4, 0, y, y + 1.06, c); if (k < n) { const g = (s.len - 0.4) / n; for (let q = 0.42; q < g - 0.3; q += 0.27) beam(f, s, u + q - 0.045, u + q + 0.045, -0.25, -0.15, y + 0.14, y + 0.84, c); } }
  }
}

/** The manor: a main house of two storeys in the Empire manner between lower wings, all with balustrades on flat roofs. */
const manor: Make = (m, b, t) => {
  const a = new Plan([290.85, 426.74], [327.28, 400.48]), white = C('#ece7da'), peach = look('#e6bc9c', TEXTURE.render, '#f1eee5', '#ece7da'), [lo, hi] = ground(b.p, t), y = hi + 0.55, D = 12.1, L = 44.9;
  const part = (u0: number, u1: number, v0: number, v1: number, h: number, floors: [number, number][]) => {
    const r = a.ring(u0, u1, v0, v1);
    for (const s of a.sides(u0, u1, v0, v1)) {
      front(m, s, y, y + h, floors.flatMap(([p, q]) => even(s, 2.6, 1.15, y + p, y + q, 2, 3, 0.9)), peach); beam(m, s, -0.08, s.len + 0.08, -0.05, 0.08, lo - 0.5, y, C('#8c8780'), [STYLE.plain, TEXTURE.rock, 0.4]);
      // Pilasters at the corners, a band between the storeys and a cornice.
      for (const u of [0.02, s.len - 0.42]) beam(m, s, u, u + 0.4, 0, 0.07, y, y + h - 0.35, white);
      if (floors.length > 1) beam(m, s, 0, s.len, 0, 0.09, y + 4.0, y + 4.22, white); beam(m, s, -0.1, s.len + 0.1, 0, 0.14, y + h - 0.55, y + h - 0.35, white); beam(m, s, -0.3, s.len + 0.3, 0, 0.36, y + h - 0.2, y + h, white);
    }
    cap(m, clockwise(r), y + h - 0.02, C('#46423d')); balustrade(m, clockwise(grow(clockwise(r), 0.2)), y + h, white);
  };
  part(0, 11, 0, D, 4.7, [[0.8, 3.1]]); part(35.4, L, 0, D, 4.7, [[0.8, 3.1]]); part(11, 35.4, 0.02, D - 0.02, 8.9, [[0.8, 3.1], [4.9, 7.4]]);
  part(18.2, 28.1, D - 0.02, D + 4.4, 4.2, [[0.6, 3.2]]);
  a.box(m, 23.2, 6, 5.2, 2.2, y + 8.88, y + 9.5, C('#3f3c39'), STYLE.sheet);
  // The place of this door, the middle of the wall, is a guess.
  const s = a.sides(11, 35.4, 0.02, D)[0]; portal(m, s, s.len / 2, 1.9, t.ground(...(s.at(s.len / 2, 1, 0).filter((_, i) => i !== 1) as P2)), C('#5b4a38'), 0, 2.4);
};

/** The white brick wall round the Aaltos' yard, with its gateway. It clads the plain wall of the map, which is what stops people: the lines are those of `BARRIERS` in `tools/map/munkkiniemi.py`. */
const YARD: P2[][] = [[[48.0, 145.6], [51.6, 139.0], [55.9, 140.3], [55.8, 141.1], [56.6, 141.3]], [[58.4, 141.8], [58.8, 141.3], [63.6, 142.6], [63.5, 143.4], [65.4, 144.0], [65.6, 143.4], [69.4, 144.4], [66.4, 148.0]]];
function yardWall(m: Mesher, t: Terrain, c: THREE.Color, style: number[]) {
  const HALF = 0.19, HIGH = 2.15;
  for (const line of YARD) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, n = Math.max(1, Math.round(len / 1.5)), from = -HALF, to = len + HALF;
    const low = (u: number) => { const x = ax + ux * u, z = az + uz * u; return Math.min(...[-0.6, -0.2, 0.2, 0.6].map((o) => t.ground(x - uz * o, z + ux * o))); }, p = (u: number, o: number, y: number) => [ax + ux * u - uz * o, y, az + uz * u + ux * o];
    for (let k = 0; k < n; k++) {
      const u = from + ((to - from) * k) / n, v = from + ((to - from) * (k + 1)) / n, y0 = low(u), y1 = low(v), base = Math.min(y0, y1) - 0.3, a = y0 + HIGH, b = y1 + HIGH, up = (y: number) => y - base;
      m.face([p(u, HALF, base), p(v, HALF, base), p(v, HALF, b), p(u, HALF, a)], c, style, false, [[u, 0], [v, 0], [v, up(b)], [u, up(a)]]);
      m.face([p(v, -HALF, base), p(u, -HALF, base), p(u, -HALF, a), p(v, -HALF, b)], c, style, false, [[v, 0], [u, 0], [u, up(a)], [v, up(b)]]);
      m.face([p(u, HALF, a), p(v, HALF, b), p(v, -HALF, b), p(u, -HALF, a)], c, style, true, [[u, 0], [v, 0], [v, 0.38], [u, 0.38]]);
      for (const [end, w, y, d] of [[k === 0, u, a, 1], [k === n - 1, v, b, -1]] as const) if (end) m.face([p(w, -HALF * d, base), p(w, HALF * d, base), p(w, HALF * d, y), p(w, -HALF * d, y)], c, style, false, [[0, 0], [0.38, 0], [0.38, up(y)], [0, up(y)]]);
    }
  }
}

/** The Aaltos' own house: limewashed brick towards the street, dark battens above the garden, flat roofs. */
const home: Make = (m, b, t) => {
  const r = clockwise(b.p as P2[]), [lo, hi] = ground(b.p, t), y = hi + 0.12, white = look('#f6f5f1', PAINTED, '#6e5a45', undefined, 0.1), wood = look('#3a2d24', TEXTURE.wood, '#6e5a45', undefined, 0.08), f = m.fine ?? m;
  yardWall(m, t, white.c, white.style);
  // The street side, wall by wall from photographs: a dark box of boards above the entrance and the yard, a blank white wall with one wide window, and the garage under its own small roof.
  const oak = look('#f6f5f1', PAINTED, '#b98a4f', undefined, 0.1), boards = C('#b98647'), plank = [STYLE.plain, TEXTURE.wood, 0.4];
  const door = (s: Side, u: number, w: number, foot: number, top: number) => {
    beam(m, s, u - w / 2 - 0.08, u + w / 2 + 0.08, 0, 0.05, foot, top + 0.08, C('#8f6534'), plank); beam(m, s, u - w / 2, u + w / 2, 0.03, 0.07, foot + 0.04, top - 0.52, boards, plank); glass(m, s, u - w / 2 + 0.04, u + w / 2 - 0.04, top - 0.46, top, 0.06, w, 0.5); beam(f, s, u + w / 2 - 0.16, u + w / 2 - 0.12, 0.07, 0.12, foot + 0.95, foot + 1.2, C('#8d8a80'), METAL);
    // Stone steps down to the ground.
    const [x, , z] = s.at(u, 1.6, 0), n = Math.max(1, Math.round((foot - t.ground(x, z)) / 0.16)); for (let k = 0; k < n; k++) beam(m, s, u - w / 2 - 0.35, u + w / 2 + 0.35, 0, 0.75 + 0.32 * k, foot - 0.16 * (k + 1) - (k === n - 1 ? 0.4 : 0), foot - 0.16 * k, C('#77746d'), [STYLE.plain, TEXTURE.concrete, 0.4]);
  };
  const street = (s: Side, on: (x: number, z: number) => boolean) => {
    if (on(56.49, 150.66)) {
      const e = s.len; front(m, s, y, y + 2.75, [[2.2, 0.45, y + 1.35, y + 1.95, 1], [6.9, 2.7, y + 1.15, y + 2.35, 3]], oak); door(s, 4.5, 1.0, y, y + 2.65); door(s, e - 0.75, 0.95, y, y + 2.65);
      // The box stands out half a metre.
      beam(m, s, -0.5, e, -0.1, 0.5, y + 2.75, y + 6.4, C('#3a2d24'), plank); for (let u = -0.45; u < e; u += 0.14) beam(f, s, u, u + 0.045, 0.5, 0.535, y + 2.75, y + 6.4, C('#2f241c'), plank);
      beam(m, s, 7.7, 8.5, 0.5, 0.51, y + 4.0, y + 5.5, C('#17181a'), METAL); for (let u = 7.7; u < 8.5; u += 0.13) beam(f, s, u, u + 0.05, 0.51, 0.57, y + 3.95, y + 5.55, C('#2f241c'), plank);
    } else if (on(40.12, 140.77)) {
      front(m, s, y, y + 6.3, [], white); const g = t.ground(...(s.at(s.len / 2, 1.2, 0).filter((_, i) => i !== 1) as P2)), a = 0.22, b = s.len - 0.2, h = g + 2.55;
      beam(m, s, 0, s.len, 0, 0.16, g - 0.4, h + 0.35, white.c, white.style); beam(m, s, a, b, 0.16, 0.19, g + 0.04, h, C('#5c4326'), plank); beam(m, s, a, b, 0.17, 0.21, g + 0.04, g + 0.42, C('#2a2624'), plank);
      for (let u = a + 0.03; u < b - 0.05; u += 0.19) beam(f, s, u, Math.min(b, u + 0.175), 0.18, 0.225, g + 0.44, h - 0.03, boards, plank); beam(f, s, (a + b) / 2 - 0.015, (a + b) / 2 + 0.015, 0.2, 0.235, g + 0.04, h, C('#2a2624'), plank);
      beam(m, s, -0.12, s.len + 0.12, 0, 0.55, h + 0.35, h + 0.52, C('#5e656a'), [STYLE.sheet, 0, 0.3]);
    } else front(m, s, y, y + 6.3, [[s.len / 2 + 0.1, 2.5, y + 0.95, y + 2.1, 3]], oak);
  };
  for (const s of sidesOf(r)) {
    const [nx, nz] = faces(s), garden = s.len > 1.5 && (nz > 0.3 || nx > 0.75), big = garden && s.len > 6, on = (x: number, z: number) => { const a = s.at(0, 0, 0), b = s.at(s.len, 0, 0); return Math.abs((b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0])) / s.len < 0.3; };
    plinth(m, s, lo - 0.5, y, C('#77736b'), TEXTURE.concrete);
    if (s.len > 2.5 && nz < -0.7 && nx > 0.2) { street(s, on); continue; }
    front(m, s, y, y + 3.0, s.len < 1.5 ? [] : big ? even(s, 3.4, 2.7, y + 0.5, y + 2.4, 3) : even(s, 4.6, 0.9, y + 1.3, y + 2.2, 1, 1, 0.8), white);
    front(m, s, y + 3.0, y + 6.3, s.len < 1.5 ? [] : garden ? even(s, 2.9, 1.7, y + 3.9, y + 5.3, 2) : even(s, 3.8, 1.3, y + 4.1, y + 5.2, 2, 1, 0.8), garden ? wood : white);
    if (garden) for (let u = 0.05; u < s.len; u += 0.19) beam(f, s, u, u + 0.045, 0, 0.045, y + 3.0, y + 3.8, C('#2f241c'), [STYLE.plain, TEXTURE.wood, 0.4]);
  }
  cap(m, r, y + 6.3, C('#4a4c4d')); edge(m, r, y + 6.3, 0.16, C('#33302c'));
  // The balcony over the terrace, on round posts.
  const s = sidesOf(r).filter((q) => faces(q)[1] > 0.5).sort((p, q) => q.len - p.len)[0]; beam(m, s, 0.4, 6.4, 0, 1.7, y + 2.86, y + 3.02, C('#4a3b2f'), [STYLE.plain, TEXTURE.wood, 0.4]); for (const u of [0.6, 3.4, 6.2]) { const [x, , z] = s.at(u, 1.6, 0); box(m, x, z, 1, 0, 0.05, 0.05, y - 0.4, y + 2.9, C('#3a332c'), 0.3); }
  railing(m, s.at(0.4, 1.65, y + 3.02), s.at(6.4, 1.65, y + 3.02), 0.95);
  const g = b.p.reduce((q, p) => [q[0] + p[0] / b.p.length, q[1] + p[1] / b.p.length], [0, 0]); chimney(m, new Plan([g[0] + 3, g[1] - 2], [g[0] + 4, g[1] - 1.45]), 0, 0, 1.3, 0.7, y + 6.2, y + 7.4, C('#dcd8cd'));
};

/** The studio: whitewashed brick folded round a hollow garden whose wall curves like the seats in it. */
const studio: Make = (m, b, t) => {
  const r = clockwise(b.p as P2[]), [lo, hi] = ground(b.p, t), y = hi + 0.1, white = look('#f4f3ee', PAINTED, '#d9d4c6', undefined, 0.1), h = 5.4, f = m.fine ?? m, mid: P2 = [-341.5, -0.7];
  for (const s of sidesOf(r)) {
    const [x, , z] = s.at(s.len / 2, 0, 0), away = Math.hypot(x - mid[0], z - mid[1]), [nx, nz] = faces(s), inward = nx * (mid[0] - x) + nz * (mid[1] - z) > 0 && away < 16, bend = inward && away > 11;
    plinth(m, s, lo - 0.5, y, C('#d8d5cc'), PAINTED);
    if (s.len < 1.2) { front(m, s, y, y + h, [], white); continue; }
    // The ground falls along this wall; the door stands on it. Its place is a guess: no photograph of this side was at hand.
    if (!inward && s.len > 18 && nx < -0.5) { const u = s.len * 0.62; const [px, , pz] = s.at(u, 0.9, 0), foot = t.ground(px, pz) + 0.16; beam(m, s, u - 0.62, u + 0.62, 0, 0.05, foot, foot + 2.3, C('#d9d4c6')); beam(m, s, u - 0.5, u + 0.5, 0.04, 0.08, foot + 0.04, foot + 2.2, C('#a9783f'), [STYLE.plain, TEXTURE.wood, 0.4]); beam(f, s, u + 0.34, u + 0.38, 0.08, 0.13, foot + 0.9, foot + 1.25, C('#8d8a80'), METAL); beam(m, s, u - 0.9, u + 0.9, 0, 1.1, foot - 0.5, foot, C('#8d8a83'), [STYLE.plain, TEXTURE.concrete, 0.4]); beam(m, s, u - 0.9, u + 0.9, 0, 1.0, foot + 2.5, foot + 2.58, C('#c9c6bd')); }
    // A band of low windows along the curve; elsewhere a strip under the eaves.
    front(m, s, y, y + h, bend ? [[s.len / 2, s.len - 0.25, y + 0.95, y + 2.05, Math.max(1, Math.round(s.len / 1.1))]] : inward ? even(s, 2.4, 2.1, y + 1.0, y + 2.4, 2) : s.len > 5 ? [...even(s, 2.5, 2.2, y + 3.7, y + 4.8, 2), ...even(s, 7.5, 0.9, y + 1.3, y + 2.1, 1)] : [], white);
    if (!inward && s.len > 8) for (let u = 1.2; u < s.len - 1; u += 0.16) beam(f, s, u, u + 0.03, 0.05, 0.11, y + 3.6, y + 4.9, C('#cfcabd'));
  }
  cap(m, r, y + h, C('#454749')); edge(m, r, y + h, 0.14, C('#c9c6bd'));
  // Seats of rough stone round the lawn, lower towards its middle.
  for (const [q, up] of [[10.6, 0.34], [8.2, 0.3], [5.8, 0.26]]) { let was: P2 | null = null; for (let a = -1.15; a <= 0.35; a += 0.16) { const p: P2 = [mid[0] + Math.cos(a) * q, mid[1] + Math.sin(a) * q]; if (was) { const s = side(was, p, mid), g = t.ground(...p); beam(m, s, -0.03, s.len + 0.03, -0.45, 0.03, g - 0.35, g + up, C('#6f6c66'), [STYLE.plain, TEXTURE.rock, 0.4]); } was = p; } }
};

/** Tamminiemi: white render under a mansard of red tiles whose ends are clipped, low dormers, broad white chimneys, and arched porches with balconies to the west and the south. Roof lines from the aerial photo. */
const tamminiemi: Make = (m, b, t) => {
  if (b.p.length < 12) { plainVilla(m, b, t); return; }
  const a = new Plan([404.32, 954.46], [417.69, 947.4]), w = a.p(13, 0), k = new Plan(w, a.p(13, 19.3)), [lo, hi] = ground(b.p, t), y = hi + 0.5, eave = y + 7.0, l = look('#eeeae0', TEXTURE.render, '#f3f1ea', undefined, 0.16), stone = C('#6c645d'), red = { cover: 'tile' as const, c: '#8a5846', over: 0.75, trim: C('#eeeae0') };
  for (const s of k.sides(0, 19.3, 0, 13)) { plinth(m, s, lo - 0.6, y, stone); front(m, s, y, eave, [...even(s, 3.3, 1.7, y + 0.9, y + 2.7, 3, 2, 0.9), ...even(s, 3.3, 1.5, y + 4.3, y + 5.9, 3, 2, 0.9)], l); beam(m, s, 0, s.len, 0, 0.06, y + 3.5, y + 3.66, C('#e2ddd0')); }
  // The roof: steep up to a bend, gentler above it, and clipped at both ends from the bend up. v runs from the drive to the sea.
  const L = 19.3, W = 13, IN = 2.6, O = 0.7, bend = eave + 3.0, top = eave + 5.7, white = C('#eeeae0'), tile = C('#8a5846'), tiled = [STYLE.tile, 0, 0.3], f = m.fine ?? m, low = eave - 0.35, face = (p: [number, number, number][]) => p.map(([u, v, h]) => k.at(u, v, h)), long = (p: [number, number, number][]) => { const [o, , , e] = p, rise = Math.hypot(e[1] - o[1], e[2] - o[2]); return [[p[0][0], 0], [p[1][0], 0], [p[2][0], rise], [p[3][0], rise]]; };
  for (const e of [0, 1]) {
    const v = (d: number) => (e ? W - d : d), steep: [number, number, number][] = [[-O, v(-O), low], [L + O, v(-O), low], [L + O, v(IN), bend], [-O, v(IN), bend]], flat: [number, number, number][] = [[-O, v(IN), bend], [L + O, v(IN), bend], [L - 2.2, W / 2, top], [2.2, W / 2, top]];
    m.face(face(steep), tile, tiled, true, long(steep)); m.face(face(flat), tile, tiled, true, long(flat)); m.face(face([[-O, v(-O), low - 0.02], [L + O, v(-O), low - 0.02], [L + O, v(0.05), eave - 0.02], [-O, v(0.05), eave - 0.02]]), white, FLAT, false);
    m.face(face([[-O, v(-O), low + 0.02], [L + O, v(-O), low + 0.02], [L + O, v(-O), low - 0.16], [-O, v(-O), low - 0.16]]), white, METAL, false);
  }
  for (const [u, n] of [[0, -1], [L, 1]]) {
    // The end: a wall up to the bend with its small windows, broad white boards along the steep edge, and the clipped slope above, which stands well out.
    const wall: [number, number, number][] = [[u, 0, eave], [u, W, eave], [u, W - IN, bend], [u, IN, bend]]; m.face(face(wall), l.c, l.style, false, wall.map(([, v, h]) => [v, h - y]));
    const clip: [number, number, number][] = [[u + n * 1.3, IN - 0.9, bend - 0.75], [u + n * 1.3, W - IN + 0.9, bend - 0.75], [u - n * 2.2, W / 2, top]]; m.face(face(clip), tile, tiled, true, [[1.7, 0], [11.3, 0], [6.5, 5.1]]); m.face(face([[u + n * 1.3, IN - 0.9, bend - 0.8], [u + n * 1.3, W - IN + 0.9, bend - 0.8], [u, W - IN, bend - 0.1], [u, IN, bend - 0.1]]), white, FLAT, false); m.face(face([[u + n * 1.3, IN - 0.9, bend - 0.73], [u + n * 1.3, W - IN + 0.9, bend - 0.73], [u + n * 1.3, W - IN + 0.9, bend - 0.95], [u + n * 1.3, IN - 0.9, bend - 0.95]]), white, FLAT, false);
    for (const e of [0, 1]) { const v = (d: number) => (e ? W - d : d), x = u + n * O; m.face(face([[x, v(-O), low + 0.05], [x, v(IN), bend + 0.05], [x, v(IN), bend - 0.5], [x, v(-O + 0.35), low - 0.2]]), white, FLAT, false); m.face(face([[x, v(-O), low], [x, v(IN), bend - 0.02], [u, v(IN), bend - 0.02], [u, v(-O), low]]), white, FLAT, false); m.face(face([[x, v(IN), bend + 0.02], [u + n * 1.3, v(IN - 0.9), bend - 0.75], [u, v(IN), bend]]), tile, tiled, true, [[0, 1], [1, 0], [1, 1]]); }
    // Dentils under the clipped slope, and a pair of windows.
    const s = k.sides(0, L, 0, W).find((q) => { const c = q.at(q.len / 2, 0, 0); return Math.hypot(c[0] - k.at(u, W / 2, 0)[0], c[2] - k.at(u, W / 2, 0)[2]) < 0.1; })!; for (let i = 0; i < 13; i++) beam(f, s, 3.0 + i * 0.56, 3.2 + i * 0.56, 0, 0.35, bend - 0.62, bend - 0.4, white);
    for (const c of [-0.55, 0.55]) { const q = s.len / 2 + c; beam(m, s, q - 0.46, q + 0.46, 0, 0.03, eave + 0.7, eave + 1.95, white); beam(m, s, q - 0.36, q + 0.36, 0.03, 0.045, eave + 0.8, eave + 1.85, C('#2b2e31'), [STYLE.metal, 0, 0.4]); beam(f, s, q - 0.025, q + 0.025, 0.04, 0.07, eave + 0.8, eave + 1.85, white); }
  }
  { const [x, z] = k.p(L / 2, W / 2); box(m, x, z, k.ux, k.uz, L / 2 - 2.2, 0.11, top - 0.04, top + 0.08, tile.clone().multiplyScalar(0.85), 0.3, STYLE.metal); }
  // Low dormers with glass from cheek to cheek, one to the drive and two to the sea.
  for (const [u0, u1, e] of [[12.7, 15.5, 0], [2.9, 5.2, 1], [14.3, 16.6, 1]]) {
    const v = (d: number) => (e ? W - d : d), v0 = 1.0, h0 = eave + 1.45, h1 = h0 + 1.0, lid = bend + 0.35, n = 4, w = (u1 - u0) / n;
    m.face(face([[u0, v(v0), h0], [u1, v(v0), h0], [u1, v(v0), h1], [u0, v(v0), h1]]), white, FLAT, false); for (let i = 0; i < n; i++) m.face(face([[u0 + w * i + 0.07, v(v0 - 0.02), h0 + 0.12], [u0 + w * (i + 1) - 0.07, v(v0 - 0.02), h0 + 0.12], [u0 + w * (i + 1) - 0.07, v(v0 - 0.02), h1 - 0.1], [u0 + w * i + 0.07, v(v0 - 0.02), h1 - 0.1]]), C('#2b2e31'), METAL, false);
    for (const u of [u0, u1]) m.face(face([[u, v(v0), h0 - 0.1], [u, v(IN + 0.4), h0 - 0.1], [u, v(IN + 0.4), lid], [u, v(v0), h1 + 0.02]]), white, FLAT, false); const lidded: [number, number, number][] = [[u0 - 0.12, v(v0 - 0.3), h1 - 0.02], [u1 + 0.12, v(v0 - 0.3), h1 - 0.02], [u1 + 0.12, v(IN + 0.9), lid + 0.15], [u0 - 0.12, v(IN + 0.9), lid + 0.15]]; m.face(face(lidded), tile, tiled, true, long(lidded));
  }
  // The part by the drive stands out two metres, under the same slope drawn further down.
  for (const s of a.sides(12.9, 15.1, 0.6, 9.8)) { plinth(m, s, lo - 0.6, y, stone); front(m, s, y, eave, s.len > 5 ? [...even(s, 2.7, 1.2, y + 1.0, y + 2.6, 2, 2), ...even(s, 2.7, 1.2, y + 4.3, y + 5.9, 2, 2)] : [], l); }
  { const drawn: [number, number, number][] = [[-0.1, -2.8, low], [10.4, -2.8, low], [8.4, IN, bend + 0.1], [-0.1, IN, bend + 0.1]]; m.face(face(drawn), tile, tiled, true, long(drawn)); m.face(face([[10.4, -2.8, low], [10.4, -0.3, low + 0.1], [8.4, IN, bend + 0.1]]), tile, tiled, true, [[0, 0], [2.5, 0], [5.4, 5]]); m.face(face([[-0.1, -2.8, low - 0.02], [10.4, -2.8, low - 0.02], [10.4, 0, low - 0.02], [-0.1, 0, low - 0.02]]), white, FLAT, false); m.face(face([[-0.1, -2.8, low + 0.02], [10.4, -2.8, low + 0.02], [10.4, -2.8, low - 0.16], [-0.1, -2.8, low - 0.16]]), white, METAL, false); m.face(face([[-0.1, -2.1, low], [-0.1, 0, low], [-0.1, IN, bend + 0.08]]), l.c, l.style, false, [[0, 6], [2, 6], [5, 9]]); }
  const bay = a.sides(-1.9, 1, 4.4, 14.6); for (const s of bay) { plinth(m, s, lo - 0.6, y, stone); front(m, s, y, eave, s.len > 5 ? [[1.7, 1.5, y + 4.2, y + 5.9, 2, 2], [s.len / 2, 3.2, y + 4.0, y + 6.3, 4, 2], [s.len - 1.7, 1.5, y + 4.2, y + 5.9, 2, 2]] : [], l); }
  roof(m, a, -1.9, 7, 4.4, 14.6, eave, { ...red, pitch: 0.8, gable: l });
  // The big half-round window in the gable.
  const s = bay.find((q) => faces(q)[0] < -0.5 && q.len > 5)!, n = 14, at = (q: number, r: number, o: number) => s.at(s.len / 2 + Math.cos(q) * r, o, eave + 0.55 + Math.sin(q) * r);
  for (let i = 0; i < n; i++) { const p = (i / n) * Math.PI, q = ((i + 1) / n) * Math.PI; m.face([at(p, 1.7, 0.05), at(q, 1.7, 0.05), s.at(s.len / 2, 0.05, eave + 0.55)], C('#2b2e31'), [STYLE.glazed, 0, 0.4], false, [[0, 0], [0.3, 0], [0.1, 1]]); m.face([at(p, 1.68, 0.1), at(p, 2.0, 0.1), at(q, 2.0, 0.1), at(q, 1.68, 0.1)], C('#f3f1ea'), FLAT, false); }
  // The porches: a floor over arches, and a rail of balusters.
  const floor = y + 3.45;
  for (const [p, u0, u1, v0, v1, open] of [[a, -5.6, -1.9, 4.8, 14.2, -1], [k, L, L + 3.8, 3.4, 9.6, 1]] as [Plan, number, number, number, number, number][]) {
  const porch = p.sides(u0, u1, v0, v1), out: P2[] = clockwise(p.ring(u0, u1, v0, v1)); cap(m, out, floor, C('#b9b2a5')); cap(m, out, floor - 0.4, C('#dcd7cb'), STYLE.plain, false); cap(m, out, y - 0.05, C('#8c857a'), STYLE.plain);
  for (const q of porch) { const [nx, nz] = faces(q); if ((nx * p.ux + nz * p.uz) * open < -0.5) continue; const c = Math.max(1, Math.round(q.len / 3.2)), g = q.len / c;
    beam(m, q, 0, q.len, -0.3, 0.05, lo - 0.6, y, stone, [STYLE.plain, TEXTURE.rock, 0.4]); beam(m, q, 0, q.len, -0.3, 0, floor - 0.55, floor, l.c, l.style);
    for (let i = 0; i <= c; i++) beam(m, q, Math.max(0, g * i - 0.3), Math.min(q.len, g * i + 0.3), -0.35, 0.02, y, floor - 0.5, l.c, l.style);
    // Arches: the wall above them as strips that follow the curve, with the vault beneath.
    for (let i = 0; i < c; i++) { const w = g - 0.6, u0 = g * i + 0.3, p = (j: number) => { const a = Math.PI * (1 - j / 16); return [u0 + (w * (1 + Math.cos(a))) / 2, floor - 1.75 + 1.2 * Math.sin(a)]; }, top = floor - 0.5, uv = (k: number[][]) => k.map(([u, h]) => [u, h - y]);
      for (let j = 0; j < 16; j++) { const [a, ya] = p(j), [b, yb] = p(j + 1), up = [[a, ya], [b, yb], [b, top], [a, top]]; for (const o of [0, -0.3]) m.face(up.map(([u, h]) => q.at(u, o, h)), l.c, l.style, false, uv(up)); m.face([q.at(a, 0, ya), q.at(b, 0, yb), q.at(b, -0.3, yb), q.at(a, -0.3, ya)], l.c, l.style, false, [[0, 0], [0.2, 0], [0.2, 0.3], [0, 0.3]]); } } }
  balustrade(m, out, floor, C('#eeeae0'));
  }
  for (const u of [5.6, 14.4]) chimney(m, k, u, 6.0, 1.3, 2.6, top - 1.6, top + 1.5, C('#e8e4da'), false); flagpole(m, ...a.p(-9, 20), t.ground(...a.p(-9, 20)), 11);
};
/** Outbuildings: render or boards under a tiled gable. */
const plainVilla: Make = (m, b, t) => {
  const r = clockwise(b.p as P2[]), s = sidesOf(r).sort((p, q) => q.len - p.len)[0], o = s.at(0, 0, 0), e = s.at(s.len, 0, 0), a = new Plan([o[0], o[2]], [e[0], e[2]]), uv = r.map((p) => a.uv(...p)), u = uv.map((q) => q[0]), v = uv.map((q) => q[1]), box4 = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)] as const, [lo, hi] = ground(b.p, t), y = hi + 0.3, l = look('#ebe5d6', TEXTURE.render, '#f3f1ea', undefined, 0.12), h = Math.max(2.7, Math.min(5.8, b.h - 2));
  for (const q of a.sides(...box4)) { plinth(m, q, lo - 0.5, y); front(m, q, y, y + h, even(q, 3.0, 1.2, y + 0.9, y + 2.2, 2, 2, 0.6), l); } roof(m, a, ...box4, y + h, { cover: 'tile', c: '#c56a3f', pitch: 0.62, gable: l });
};

/** The round hall of Kalastajatorppa: a drum of windows wider than its foot, a cone of tiles, and a lantern; tiled restaurant rooms behind it. */
const torppa: Make = (m, b, t) => {
  const at: P2 = [-167.85, 713], [lo, hi] = ground([...ring(...at, 10, 12)], t), y = hi + 0.1, wall = look('#cbb487', TEXTURE.render, '#4a3a2c', undefined, 0.12), brown = look('#4d3b2d', TEXTURE.wood, '#2f251d', undefined, 0.1), n = 28, foot = clockwise(ring(...at, 8.6, n)), drum = clockwise(ring(...at, 9.9, n)), tile = C('#93604a');
  body(m, foot, lo - 0.6, y + 2.9, wall, (s) => [[s.len / 2, 1.35, y + 0.7, y + 2.2, 2]]);
  body(m, drum, y + 2.9, y + 6.0, brown, (s) => [[s.len / 2, s.len - 0.22, y + 3.85, y + 5.4, 2]]); cap(m, drum, y + 2.9, C('#5c4a3a'), STYLE.plain, false);
  const e = ring(...at, 10.9, n), q = ring(...at, 1.2, n), y0 = y + 5.75, y1 = y + 11.4; for (let k = 0; k < n; k++) { const j = (k + 1) % n, w = 2.44; m.face([[e[k][0], y0, e[k][1]], [e[j][0], y0, e[j][1]], [q[j][0], y1, q[j][1]], [q[k][0], y1, q[k][1]]], tile, [STYLE.tile, 0, 0.3], true, [[k * w, 0], [(k + 1) * w, 0], [(k + 0.55) * w, 11], [(k + 0.45) * w, 11]]); }
  cap(m, clockwise(e), y0 - 0.01, C('#4a3a2c'), STYLE.plain, false); ledge(m, clockwise(e), 0.03, y0 - 0.12, y0 + 0.06, C('#3b3029'));
  body(m, clockwise(ring(...at, 1.05, 10)), y1 - 0.2, y1 + 1.3, look('#5f7a6c', TEXTURE.metal, '#3b4b43'), (s) => [[s.len / 2, 0.42, y1 + 0.3, y1 + 1.1, 1]]);
  for (let k = 0, r0 = 1.4, h = y1 + 1.3; k < 5; k++) { const r1 = 1.4 * Math.cos(((k + 1) / 5) * 1.5), h1 = y1 + 1.3 + 0.95 * Math.sin(((k + 1) / 5) * 1.5), p = ring(...at, r0, 14), v = ring(...at, r1, 14); for (let i = 0; i < 14; i++) { const j = (i + 1) % 14; m.face([[p[i][0], h, p[i][1]], [p[j][0], h, p[j][1]], [v[j][0], h1, v[j][1]], [v[i][0], h1, v[i][1]]], C('#86a898'), [STYLE.metal, 0, 0.3]); } r0 = r1; h = h1; }
  box(m, ...at, 1, 0, 0.05, 0.05, y1 + 2.2, y1 + 3.4, C('#86a898'), 0.3, STYLE.metal);
  // The rest: what is left of the outline once the drum is taken off, with two tiled wings.
  const rest = clockwise((b.p as P2[]).filter((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) > 10.4)), [gl, gh] = ground(rest, t), Y = gh + 0.1, h = 3.9;
  body(m, rest, gl - 0.5, Y + h, wall, (s) => even(s, 2.6, 1.9, Y + 0.8, Y + 2.7, 3)); cap(m, rest, Y + h, C('#4c4844')); edge(m, rest, Y + h, 0.35, C('#4a3a2c'));
  for (const [o, to, far] of [[[-180.56, 746.13], [-162.53, 767.23], [-159.6, 728.2]], [[-119.9, 777.01], [-138.91, 754.76], [-129.0, 784.6]]] as [P2, P2, P2][]) { const a = new Plan(o, to), len = Math.hypot(to[0] - o[0], to[1] - o[1]), v = o[0] < -150 ? a.uv(...far)[1] : a.uv(-109.95, 776.79)[1], [v0, v1] = v < 0 ? [v, 0] : [0, v]; if (Math.abs(v) < 4) continue; roof(m, a, 0, len, v0, v1, Y + h + 0.3, { cover: 'tile', c: '#93604a', pitch: 0.42, hip: [5, 5], over: 0.7, trim: C('#4a3a2c') }); }
  const c = new Plan([-146, 736], [-144.7, 737.5]); chimney(m, c, 0, 0, 1.9, 1.9, Y + h - 0.2, Y + 9.8, C('#ece8de'), false); c.box(m, 0, 0, 1.08, 1.08, Y + 8.3, Y + 9.9, C('#4b3a30'));
};

/** Munkkiniemi church: a low hall behind glass under a broad pale eave, its middle raised, on a terrace walled in brown render; only the wing has two storeys. The bells hang in a slatted box on steel legs. */
const WING: P2[] = [[-139.45, 68.24], [-131.71, 86.69], [-121.29, 82.31], [-129.04, 63.9]], HALL: P2[] = [[-124.19, 75.76], [-116.31, 68.18], [-113.27, 70.21], [-107.27, 59.74], [-129.16, 47.26], [-133.41, 51.38], [-136.71, 57.36], [-133, 66]], NAVE: P2[] = [[-129.5, 50.6], [-114.2, 57.8], [-123.6, 68], [-131.6, 55.4]];
/** The wall of the terrace, clockwise from the hall; it opens for the stairs and runs in along the broad ones. Must match `_terrace`, STAIRS and BLOCK in tools/map/munkkiniemi.py. */
const TERRACE: [P2, P2][] = [[[-107.2, 59.9], [-105.22, 60.74]], [[-103.33, 61.53], [-100.8, 62.6]], [[-100.8, 62.6], [-104.9, 69.95]], [[-104.9, 69.95], [-107.85, 68.26]], [[-110.15, 72.46], [-107.2, 74.15]], [[-107.2, 74.15], [-108.2, 75.9]], [[-108.2, 75.9], [-121.3, 82.6]]];
/** The feet of its flights. */
const FEET: P2[] = [[-105.65, 72.25], [-103.58, 59.99], [-105.55, 63.13]];
const church: Make = (m, b, t) => {
  const hall = clockwise(HALL), wing = clockwise(WING), [lo, hi] = ground(b.p, t), y = Math.min(hi, 5.75) + 0.1, pale = look('#c4bdb0', TEXTURE.brick, '#6f6a5f', undefined, 0.12), grey = look('#b5ab9b', TEXTURE.brick, '#6f6a5f', undefined, 0.12), eave = C('#cfcabf'), felt = C('#4a4a49'), glass = y + 3.0, copper = C('#a86a45');
  for (const s of sidesOf(hall)) {
    // Glass from floor to eave towards the square; brick with a strip of windows towards the street.
    const [nx, nz] = faces(s), open = nx + nz > 0.9 && s.len > 3, way = nx > 0.8 && s.len > 8;
    front(m, s, lo - 0.8, glass, open ? [[s.len / 2, s.len - 0.7, y + 0.12, y + 2.85, Math.max(2, Math.round(s.len / 1.45))]] : s.len > 9 ? even(s, 2.2, 1.9, y + 1.5, y + 2.6, 2) : [], open ? look('#8f897d', TEXTURE.concrete, '#4d4336') : pale);
    if (way) {
      // The front, after a photograph: a pier of pale brick that rises above the fascia, the doors beside it, and a cross over them.
      portal(m, s, 2.75, 3.0, y - 0.1, C('#6f7473'), 0.02, 2.4); beam(m, s, 0.35, 0.95, 0, 1.28, lo - 0.6, glass + 1.35, C('#c9c0ae'), [STYLE.plain, TEXTURE.brick, 0.4]); beam(m, s, 0.31, 0.99, 0, 1.32, glass + 1.35, glass + 1.41, copper, METAL);
      beam(m, s, 2.72, 2.79, 1.17, 1.21, glass + 0.08, glass + 0.86, C('#2c2b2a'), METAL); beam(m, s, 2.5, 3.01, 1.17, 1.21, glass + 0.56, glass + 0.63, C('#2c2b2a'), METAL);
    }
  }
  const over = grow(hall, 1.15); cap(m, over, glass, C('#8d8573'), STYLE.plain, false); for (const s of sidesOf(over)) {
    beam(m, s, 0, s.len, -0.2, 0, glass - 0.02, glass + 0.95, eave, [STYLE.balcony, TEXTURE.concrete, 0.4]); beam(m, s, -0.02, s.len + 0.02, -0.24, 0.03, glass + 0.95, glass + 1.01, copper, METAL);
    // Rain has drawn dark streaks down the concrete from its edge, some longer than others.
    for (let u = 0.1, k = 0; u < s.len - 0.1; k++) { const v = (i: number) => { const w = Math.sin((s.len * 7.3 + k * 12.9898 + i * 78.233) * 1.7) * 43758.5453; return w - Math.floor(w); }, w = 0.05 + 0.13 * v(1), long = 0.12 + 0.62 * v(2) ** 2; for (const [part, tone] of [[0.55, '#a19b8c'], [1, '#bab4a5']] as const) m.face([s.at(u, 0.006 - 0.002 * part, glass + 0.94 - long * part), s.at(u, 0.006 - 0.002 * part, glass + 0.95), s.at(Math.min(s.len, u + w), 0.006 - 0.002 * part, glass + 0.95), s.at(Math.min(s.len, u + w * 0.8), 0.006 - 0.002 * part, glass + 0.94 - long * part * 0.85)], C(tone), [STYLE.plain, TEXTURE.concrete, 0.4], false, [[u, 1], [u, 2], [u + w, 2], [u + w, 1]]); u += w + 0.02 + 0.22 * v(3); }
  } cap(m, over, glass + 0.93, felt);
  const nave = clockwise(NAVE); for (const s of sidesOf(nave)) front(m, s, glass + 0.9, glass + 2.9, s.len > 5 ? [[s.len / 2, s.len - 1, glass + 1.5, glass + 2.5, Math.round(s.len / 1.6)]] : [], pale); cap(m, nave, glass + 2.9, felt); edge(m, nave, glass + 2.9, 0.18, eave);
  body(m, wing, lo - 0.6, y + 6.6, grey, (s) => (s.len > 9 ? [...even(s, 2.7, 1.5, y + 0.9, y + 2.3, 2), ...even(s, 2.7, 1.5, y + 4.0, y + 5.4, 2)] : [])); cap(m, wing, y + 6.6, C('#c9c9c6')); edge(m, wing, y + 6.6, 0.2, C('#8d8779'));
  // The terrace's wall: concrete whose brown stones the weather has laid bare, with a coping.
  const earth = C('#73685f'), stone = [STYLE.plain, TEXTURE.pebble, 0.4]; for (const [p, q] of TERRACE) { const s = side(p, q, [-115, 68]), low = Math.min(...[0, 0.5, 1].map((k) => { const [x, , z] = s.at(s.len * k, 0.8, 0); return t.ground(x, z); })); beam(m, s, -0.1, s.len + 0.1, -0.32, 0.03, low - 0.6, 6.15, earth, stone); beam(m, s, -0.13, s.len + 0.13, -0.37, 0.08, 6.15, 6.27, C('#85766a')); }
  for (const [fx, fz] of FEET) { const up = t.flights.find((f) => Math.hypot(f.a[0] - fx, f.a[1] - fz) < 0.3); if (up) flight(m, up, up.w > 3 ? [-2.1, 2.1] : [-0.72, 0.72], C('#a39a90')); }
  const x = -102.95, z = 63.6, g = t.ground(x, z), a = new Plan([x, z], [x + 21.9, z + 12.6]), steel = C('#3a3d3f'), brown = C('#54342a');
  // A thin slab of concrete and two steel posts carry them; a frame above holds the cross.
  a.box(m, -0.35, -0.75, 0.13, 0.42, g - 0.6, g + 7.2, C('#a79d8d'), STYLE.plain); for (const v of [0.2, 1.0]) a.box(m, 0.75, v, 0.09, 0.09, g - 0.4, g + 7.2, steel, STYLE.metal); a.box(m, -0.35, 0, 1.2, 1.1, g + 7.0, g + 7.14, steel, STYLE.metal);
  // Slats all round the bells.
  a.box(m, -0.35, 0, 1.25, 1.05, g + 7.3, g + 10.7, C('#241a16')); for (const s of a.sides(-1.75, 1.05, -1.2, 1.2)) for (let h = 7.1; h < 10.9; h += 0.24) beam(m, s, 0, s.len, -0.05, 0.03, g + h, g + h + 0.13, brown, [STYLE.plain, TEXTURE.wood, 0.4]);
  a.box(m, -0.35, -1.0, 0.1, 0.1, g + 10.6, g + 12.2, steel, STYLE.metal); a.box(m, -0.35, 0.1, 0.08, 0.08, g + 10.6, g + 11.6, steel, STYLE.metal); a.box(m, -0.35, -0.45, 0.08, 0.6, g + 11.5, g + 11.68, steel, STYLE.metal); cross(m, ...a.p(-0.35, -1.0), g + 12.2, 2.1, -a.uz, a.ux);
};

/** Munkkivuori church (1963): blank brick, a strip of windows beneath a copper roof that rises to one point, and a slender bell tower of concrete. */
const hill: Make = (m, b, t) => {
  const r = clockwise([[-37.21, -883.8], [-7.58, -883.8], [-7.45, -860.37], [-37.14, -867.42]] as P2[]), [lo, hi] = ground(b.p, t), y = hi + 0.1, l = look('#cfc6b6', TEXTURE.brick, '#4a5250', undefined, 0.12), h = 8.6, band = 1.5, copper = C('#7fb09c'), peak = [-28, y + h + band + 3.6, -875.5];
  // The place of the door in the south wall is a guess.
  for (const s of sidesOf(r)) { const south = faces(s)[1] > 0.6; front(m, s, lo - 0.6, y + h, south ? [[2.6, 3.2, y + 0.15, y + 2.7, 4]] : [], l); front(m, s, y + h, y + h + band, [[s.len / 2, s.len - 0.5, y + h + 0.12, y + h + band - 0.05, Math.round(s.len / 1.4)]], look('#4a5250', TEXTURE.metal, '#d8d6cd')); if (south) portal(m, s, s.len - 3.4, 2.6, t.ground(-10, -859), C('#4a3a2c')); }
  const e = grow(r, 0.9), Y = y + h + band; e.forEach((p, i) => { const q = e[(i + 1) % e.length], w = Math.hypot(q[0] - p[0], q[1] - p[1]), d = Math.abs((q[0] - p[0]) * (peak[2] - p[1]) - (q[1] - p[1]) * (peak[0] - p[0])) / w, o = ((peak[0] - p[0]) * (q[0] - p[0]) + (peak[2] - p[1]) * (q[1] - p[1])) / w; m.face([[p[0], Y, p[1]], [q[0], Y, q[1]], peak], copper, [STYLE.sheet, 0, 0.3], true, [[0, 0], [w, 0], [o, d]]); });
  cap(m, e, Y - 0.16, C('#d9d5c9'), STYLE.plain, false); ledge(m, e, 0.02, Y - 0.18, Y + 0.05, C('#6f9d8b'));
  // A low wing where the vestry is.
  const low = clockwise([[-36.09, -883.76], [-36.11, -892.9], [-31.57, -892.95], [-31.53, -883.76]] as P2[]); body(m, low, lo - 0.6, y + 3.4, l, (s) => (s.len > 5 ? even(s, 2.6, 1.4, y + 1, y + 2.4) : [])); cap(m, low, y + 3.4, copper, STYLE.sheet);
  const a = new Plan([-4.2, -851], [-3.2, -851]), g = t.ground(-4.2, -851), grey = C('#c9c7c0'), con = STYLE.plain;
  a.box(m, 0, 0, 2.4, 1.7, g - 0.5, g + 0.45, C('#a9a69e')); for (const s of [-1, 1]) a.box(m, s * 0.95, 0, 0.17, 0.95, g, g + 25, grey, con); for (let k = 1; k < 6; k++) a.box(m, 0, 0, 0.95, 0.75, g + k * 4 - 0.12, g + k * 4 + 0.12, grey, con);
  for (const y0 of [21, 24.8]) a.box(m, 0, 0, 2.0, 2.0, g + y0, g + y0 + 0.35, grey, con); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) a.box(m, i * 1.85, j * 1.85, 0.14, 0.14, g + 21, g + 25, grey, con);
  for (const s of a.sides(-1.75, 1.75, -1.75, 1.75)) for (let u = 0.15; u < s.len - 0.1; u += 0.22) beam(m.fine ?? m, s, u, u + 0.05, -0.1, 0, g + 21.35, g + 24.8, C('#9fa6a4'), METAL);
  for (const s of [-1, 1]) a.box(m, s * 0.75, 0, 0.13, 0.55, g + 25.1, g + 27.4, grey, con); a.box(m, 0, 0, 0.88, 0.55, g + 27.2, g + 27.5, grey, con); cross(m, -4.2, -851, g + 27.5, 2.8, 1, 0, C('#d6d4cc'));
};

/** The hotel: the bent wing is of dark brick with a balcony to every room, the older ones by the shore white with blue awnings. */
const hotel: Make = (m, b, t) => {
  const r = clockwise(b.p as P2[]), [lo, hi] = ground(b.p, t), east = r.some(([x]) => x > -110), f = m.fine ?? m, y = Math.min(hi, lo + 2.5) + 0.1, n = b.h < 4 ? 1 : 3, step = 3.1, l = east ? look('#54402f', TEXTURE.brick, '#cfc8b8', undefined, 0.2) : look('#e4e2da', TEXTURE.render, '#5a6266', undefined, 0.14), blue = C('#2b4a86');
  for (const s of sidesOf(r)) {
    const [, nz] = faces(s), wide = s.len > 3.4, open = wide && (east ? s.len < 12 && faces(s)[0] < 0.3 : true); front(m, s, lo - 0.6, y + n * step + 0.5, Array.from({ length: n }, (_, k) => (wide ? even(s, 3.4, east ? 2.5 : 2.1, y + k * step + (east && open ? 0.15 : 0.95), y + k * step + 2.45, 2, 1, 0.3) : [])).flat(), l);
    if (n > 1 && open) for (let k = 0; k < n; k++) { const Y = y + k * step;
      if (east) { beam(m, s, 0, s.len, 0, 1.15, Y - 0.12, Y + 0.04, C('#3d3027')); beam(m, s, 0, s.len, 1.05, 1.12, Y + 0.04, Y + 0.55, C('#4b392b'), [STYLE.plain, TEXTURE.wood, 0.4]); beam(f, s, 0, s.len, 1.05, 1.1, Y + 0.92, Y + 0.97, C('#d5d2c8'), METAL); }
      else if (nz > -0.5) for (const [u, w] of even(s, 3.4, 2.1, 0, 1, 2, 1, 0.3)) beam(f, s, u - w / 2, u + w / 2, 0, 0.55, Y + 2.35, Y + 2.52, blue, [STYLE.plain, 0, 0.6]); }
  }
  const top = y + n * step + 0.5; cap(m, r, top, C('#4b4b4a')); edge(m, r, top, 0.2, east ? C('#3a2e25') : C('#c9c7bf'));
};

/** The pension: ochre render under steep roofs of red tile that bend halfway up, long wings that follow the street, and a tower with a storey of round arches. Sizes from the aerial photo, heights from photographs. */
const pension: Make = (m, b, t) => {
  const [lo, hi] = ground(b.p, t), y = Math.max(lo + 1, Math.min(hi, 8.4)) + 0.3, ochre = look('#d49a6a', TEXTURE.render, '#eeeae0', '#e9dfc8', 0.12), tile = C('#a8553c'), white = C('#ece7da'), pane = C('#2b2e31'), tiled = [STYLE.tile, 0, 0.3], f = m.fine ?? m, STEEP = 2.9, IN = 1.45;
  /** A wing: walls, and a roof that is steep at first and then gentler. `open` ends have no gable, since something stands there. */
  const wing = (a: Plan, u0: number, u1: number, v0: number, v1: number, eave: number, open: [boolean, boolean], dormers = true) => {
    const mid = (v0 + v1) / 2, bend = eave + STEEP, ridge = bend + ((v1 - v0) / 2 - IN) * 0.62, o = 0.45;
    a.sides(u0, u1, v0, v1).forEach((s, i) => {
      if ((i === 1 && open[1]) || (i === 3 && open[0])) return;
      plinth(m, s, lo - 0.6, y, C('#5c5a58')); front(m, s, y, eave, [...even(s, 2.35, 1.35, y + 0.8, y + 2.7, 3, 3, 0.7), ...even(s, 2.35, 1.35, y + 4.1, y + 6.0, 3, 3, 0.7)], ochre); beam(m, s, 0, s.len, 0, 0.07, y + 3.3, y + 3.46, white);
      if (i % 2 === 0) { beam(m, s, -0.2, s.len + 0.2, 0, 0.32, eave - 0.32, eave, white); return; }
      // The gable follows the bend of the roof, with a round window at the top.
      const line = [[0, eave], [IN, bend], [s.len / 2, ridge], [s.len - IN, bend], [s.len, eave]]; m.face(line.map(([u, h]) => s.at(u, 0, h)).reverse(), ochre.c, ochre.style, false, line.map(([u, h]) => [u, h - y]).reverse());
      for (const k of s.len > 7 ? [-1, 0, 1] : [0]) { const u = s.len / 2 + k * 2.2; beam(m, s, u - 0.6, u + 0.6, 0, 0.03, eave + 0.5, eave + 2.3, white); beam(m, s, u - 0.48, u + 0.48, 0.03, 0.045, eave + 0.62, eave + 2.18, pane, [STYLE.metal, 0, 0.4]); beam(f, s, u - 0.03, u + 0.03, 0.04, 0.07, eave + 0.62, eave + 2.18, white); beam(f, s, u - 0.48, u + 0.48, 0.04, 0.07, eave + 1.5, eave + 1.56, white); }
      const c = ridge - 1.35, disc = (r: number, d: number) => Array.from({ length: 14 }, (_, k) => s.at(s.len / 2 + Math.cos((k / 14) * 6.283) * r, d, c + Math.sin((k / 14) * 6.283) * r)); m.face(disc(0.5, 0.03), white, FLAT, false); m.face(disc(0.38, 0.045), pane, METAL, false);
      for (let k = 1; k < line.length; k++) { const [p, q] = [line[k - 1], line[k]]; m.face([s.at(p[0], 0.33, p[1] + 0.14), s.at(q[0], 0.33, q[1] + 0.14), s.at(q[0], 0.33, q[1] - 0.2), s.at(p[0], 0.33, p[1] - 0.2)], white, FLAT, false); }
    });
    const e0 = u0 - (open[0] ? 0 : 0.34), e1 = u1 + (open[1] ? 0 : 0.34);
    for (const [v, k] of [[v0, -1], [v1, 1]] as const) {
      const at = (u: number, d: number, h: number) => a.at(u, v - k * d, h), strip = (d0: number, h0: number, d1: number, h1: number, up: number) => { const l = Math.hypot(d1 - d0, h1 - h0); m.face([at(e0, d0, h0), at(e1, d0, h0), at(e1, d1, h1), at(e0, d1, h1)], tile, tiled, true, [[e0, up], [e1, up], [e1, up + l], [e0, up + l]]); };
      strip(-o, eave - 0.05, 0.02, eave + 0.3, 0); strip(0.02, eave + 0.3, IN, bend + 0.12, 0.6); strip(IN, bend + 0.12, Math.abs(mid - v), ridge + 0.12, 3.9);
      m.face([at(e0, -o, eave - 0.06), at(e1, -o, eave - 0.06), at(e1, 0, eave - 0.06), at(e0, 0, eave - 0.06)], white, FLAT, false);
      const n = dormers ? Math.max(0, Math.floor((u1 - u0 - 1.6) / 3.1)) : 0; for (let i = 0; i < n; i++) {
        // A dormer: white frame, small panes, and a little gable of tiles.
        const u = u0 + ((u1 - u0) * (i + 0.5)) / n, h0 = eave + 0.4, h1 = eave + 2.1, w = 0.72, back = IN + 0.7, box4 = (x0: number, x1: number, y0: number, y1: number, d: number) => [at(u + x0, d, y0), at(u + x1, d, y0), at(u + x1, d, y1), at(u + x0, d, y1)];
        m.face(box4(-w, w, h0, h1, 0.12), white, FLAT, false); m.face(box4(-w + 0.13, w - 0.13, h0 + 0.13, h1 - 0.12, 0.1), pane, METAL, false); for (const x of [-0.2, 0.2]) f.face(box4(x - 0.025, x + 0.025, h0 + 0.1, h1 - 0.1, 0.07), white, FLAT, false); for (const h of [0.65, 1.15]) f.face(box4(-w, w, h0 + h, h0 + h + 0.05, 0.07), white, FLAT, false);
        m.face([at(u - w, 0.12, h1), at(u + w, 0.12, h1), at(u, 0.12, h1 + 0.5)], white, FLAT, false);
        for (const e of [-1, 1]) { m.face([at(u + e * w, 0.12, h0), at(u + e * w, back, h0), at(u + e * w, back, h1), at(u + e * w, 0.12, h1)], white, FLAT, false); m.face([at(u + e * (w + 0.18), -0.08, h1 - 0.08), at(u, -0.08, h1 + 0.56), at(u, back + 0.6, h1 + 0.56), at(u + e * (w + 0.18), back, h1 - 0.08)], tile, tiled, true, [[0, 0], [0, 1.1], [2, 1.1], [2, 0]]); }
      }
    }
    return ridge;
  };
  const E = y + 6.9, north = new Plan([-107.69, 242.3], [-77.89, 257.09]), one = new Plan([-95.47, 263.94], [-110.66, 290.0]), two = new Plan([-110.9, 298], [-103.4, 340.35]), bent = new Plan([-109.1, 287.4], [-112.3, 297.4]);
  const r0 = wing(north, 0, 33.2, -11.6, 0, E, [false, false]); wing(one, -5, 27.5, -11.9, 0, E, [true, true]); wing(bent, -1.5, 11, -11.9, 0, E, [true, true], false); wing(two, 0, 42.8, -12.9, 0, E, [true, false]);
  // Gables across the street front: the big one where the house bends, and two small ones.
  wing(new Plan([-112.94, 295.4], [-96.9, 292.8]), 0, 16.4, 0, 9.1, E + 0.4, [false, false], false);
  for (const [a, u, w, d] of [[one, 20, 7.1, 1.7], [two, 27.5, 5.7, 1.9]] as [Plan, number, number, number][]) wing(new Plan(a.p(u, d), a.p(u, -5)), 0, 7, 0, w, E, [false, true], false);
  // Round bays with a window to each side.
  for (const [x, z] of [[-111.5, 305.8], [-80.4, 244.4], [-93.9, 285.6], [-97.7, 301.6], [-94, 320.3], [-91.9, 333.4]]) { const q = clockwise(ring(x, z, 1.8, 8)); body(m, q, lo - 0.6, y + 6.5, ochre, (s) => [1.0, 4.1].map((h) => [s.len / 2, s.len - 0.45, y + h, y + h + 1.8, 2, 3] as Win)); edge(m, q, y + 6.5, 0.2, white); cap(m, q, y + 6.52, tile); }
  // The tower: a narrow skirt of tiles, a storey of round arches, and a hipped roof.
  const T = new Plan([-89.8, 249.7], [-76.1, 257.9]), W = 16, D = 9.2, top = y + 14.2;
  T.sides(0, W, 0, D).forEach((s, k) => {
    // Towards the street a tall strip of small panes lights the stairs.
    const strip: Win[] = k === 3 ? [[s.len / 2, 1.7, y + 1.2, y + 12.4, 4, 20]] : [];
    plinth(m, s, lo - 0.6, y, C('#5c5a58')); front(m, s, y, top, [...[1, 4.3, 7.6, 10.9].flatMap((h) => even(s, 2.9, 1.2, y + h, y + h + 1.7, 2, 2, 1.2)).filter(([u]) => !strip.length || Math.abs(u - s.len / 2) > 1.6), ...strip], ochre);
  });
  const red = { cover: 'tile' as const, c: '#a8553c', trim: white }, L0 = top + 0.5, L1 = L0 + 2.9; roof(m, T, 0, W, 0, D, top, { ...red, pitch: 0.55, hip: [4.6, 4.6], over: 0.55 });
  for (const s of T.sides(1.1, W - 1.1, 1.1, D - 1.1)) {
    front(m, s, L0 - 0.4, L1, [], ochre); const n = Math.round(s.len / 1.75); for (let i = 0; i < n; i++) { const u = (s.len * (i + 0.5)) / n, arch = (r: number, o: number) => [s.at(u - r, o, L0 + 1.25 - r), s.at(u + r, o, L0 + 1.25 - r), ...Array.from({ length: 9 }, (_, q) => s.at(u + Math.cos((q / 8) * Math.PI) * r, o, L0 + 1.75 + Math.sin((q / 8) * Math.PI) * r))]; m.face(arch(0.6, 0.02), white, FLAT, false); m.face(arch(0.5, 0.035), pane, METAL, false); }
  }
  roof(m, T, 1.1, W - 1.1, 1.1, D - 1.1, L1, { ...red, pitch: 0.6, hip: [3.8, 3.8], over: 0.6 }); chimney(m, T, 12.6, 2.2, 0.9, 0.9, L1, L1 + 3.1, C('#d49a6a'), false);
  for (const [a, u, v] of [[north, 8, -5], [north, 27, -7], [one, 10, -5], [one, 24, -7], [two, 12, -6], [two, 30, -6.5]] as [Plan, number, number][]) chimney(m, a, u, v, 1.3, 0.7, r0 - 1, r0 + 1.1, C('#a5553f'));
  // The place of this door, the middle of the wing, is a guess.
  const s = one.sides(0, 33, -11.9, 0)[2], door = s.at(s.len / 2, 1, 0); portal(m, s, s.len / 2, 1.7, t.ground(door[0], door[2]), white, 0, 2.5);
};

export const MUNKKI: Record<string, Make> = {
  'Hilton Helsinki Kalastajatorppa': hotel, 'Munkkiniemen pensionaatti': pension,
  'Munkkiniemen kartano': manor, 'Alvar Aallon kotitalo': home, 'Alvar Aallon Ateljee': studio, Tamminiemi: tamminiemi, 'Hilton Kalastajatorppa kokous & tapahtumakeskus': torppa, 'Munkkiniemen kirkko': church, 'Munkkivuoren kirkko': hill,
};
