// What is smaller in Keilaniemi: the office by the pond, the covered bridge to the metro, the pins and the ball on their hill of boards, the sail of glass, and the villa on Karhusaari. After photographs and the aerial picture of 2026.
import * as THREE from 'three';
import { box, type Mesher } from '../buildings';
import type { Building } from '../data';
import { chimney, front, look, Plan, plinth, portal, row } from '../kit';
import { LIT } from '../metro';
import { near } from '../north/masses';
import { beam, C, cap, clockwise, FLAT, flight, ledge, METAL, type P2, pane, side, sidesOf } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';
import { CAST, column, curtain, fins, footOf, SHEET, strut, WHITE } from './parts';

/** Keilasatama 2: a dark ground floor and three broad ribbons of blue glass between thin pale bands, white blocks at its corners, a white tower beside the way in, and a screen of clear glass before the north front. */
const CORNERS: P2[] = [[133.6, 798.5], [164.9, 869.1], [223.95, 845.4], [220.5, 827.5], [198.8, 772.6]];
export function keilalampi(m: Mesher, b: Building, t: Terrain) {
  const ring = clockwise(b.p as P2[]), [low, high] = footOf(ring, (x, z) => t.ground(x, z)), y0 = low + (high - low) * 0.4, F = 3.9, first = y0 + 4.4, lid = first + F * 3, end = lid + 0.9, white = C('#d9dbd8'), band = C('#c4beb0'), blue = C('#456b80'), pale = C('#a7c0bb'), steel = C('#8b9594');
  const corner = (p: number[]) => CORNERS.some(([x, z]) => Math.hypot(p[0] - x, p[2] - z) < 1);
  for (const s of sidesOf(ring)) {
    if (s.len < 0.2) continue; const north = s.dx < -0.5 && s.len > 30;
    beam(m, s, 0, s.len, -0.3, 0, low - 2, y0 + 0.5, C('#55565a'), CAST);
    if (s.len < 1.4) { beam(m, s, 0, s.len, -0.3, 0, y0, end, white, SHEET); continue; }
    curtain(m, s, y0 + 0.5, first - 0.5, C('#3f5157'), 2.4, 3.4, 0.3, -0.15); beam(m, s, 0, s.len, -0.25, 0.04, first - 0.5, first + 0.1, C('#5d6164'), SHEET);
    if (north) { // A sheet of clear panes a metre out, on slender steel, that rises above the roof. The pale storeys behind it show through as bands.
      const top = lid + 2.6, edge = C('#dbe3df'); curtain(m, s, first, lid, pale, 1.4, F, 0.55); pane(m, s, 0.2, s.len - 0.2, first + 0.1, lid, 1.1, C('#d3e2dc'), [STYLE.glazed, 3, 0.9], 2.7, F); pane(m, s, 0.2, s.len - 0.2, lid, top, 1.1, C('#a9c2bb'), [STYLE.glazed, 3, 0.9], 2.7, 9);
      for (let k = 0; k <= 3; k++) { const y = first + 0.1 + k * F; beam(m, s, 0.2, s.len - 0.2, 1.1, 1.12, y, y + 0.95, edge, SHEET); beam(near(m), s, 0, s.len, 1.05, 1.2, y + 0.95, y + 1.02, steel, METAL); }
      fins(m, s, y0, top, 5.4, 0.16, 0.16, steel, 0.95); for (let u = 0; u <= s.len; u += 5.4) strut(m, s.at(u, 0, lid + 0.5), s.at(u, 1.1, top), 0.06, steel); beam(m, s, 0, s.len, -0.3, 0.1, lid - 0.5, end, white, SHEET); continue;
    }
    // The tower beside the way in, with the plates of those who work there.
    if (s.len > 3.2 && s.len < 4.4 && s.at(s.len / 2, 0, 0)[0] < 142) {
      beam(m, s, -0.3, s.len + 0.3, -1.2, 0.3, low - 1, end + 1.1, white, SHEET); for (let y = y0 + 2; y < end; y += 1.95) beam(near(m), s, -0.3, s.len + 0.3, 0.29, 0.305, y - 0.012, y + 0.012, C('#a4a8a6'), FLAT);
      [['#3a3f45', 1.9, 0.5], ['#c2922f', 1.9, 0.55], ['#6d4b86', 1.6, 0.4], ['#33526e', 2.0, 0.4], ['#2f5f56', 1.4, 0.4], ['#b03a56', 0.7, 0.7]].forEach(([c, w, h], k) => beam(m, s, s.len / 2 - (w as number) / 2, s.len / 2 + (w as number) / 2, 0.3, 0.36, end - 1.1 - k * 0.85, end - 1.1 - k * 0.85 + (h as number), C(c as string), METAL)); continue;
    }
    // Ribbons from one corner block to the next.
    const w = s.len > 14 ? Math.min(7.4, s.len * 0.3) : 0, u0 = w && corner(s.at(0, 0, 0)) ? w : 0, u1 = s.len - (w && corner(s.at(s.len, 0, 0)) ? w : 0);
    curtain(m, s, first + 0.1, lid, blue, 1.45, F, 0.55, 0, u0, u1);
    for (let k = 0; k <= 3; k++) { const y = first + k * F; beam(m, s, u0, u1, -0.1, 0.1, y - (k === 3 ? 0.5 : 0.45), k === 3 ? end : y + 0.5, band, SHEET); }
    for (const [a, z] of [[0, u0], [u1, s.len]]) { if (z - a < 2) continue;
      beam(m, s, a, z, -0.3, 0.35, first - 0.5, end + 1, white, SHEET); for (let q = a + 1.45; q < z - 0.5; q += 1.45) beam(near(m), s, q - 0.012, q + 0.012, 0.34, 0.355, first - 0.4, end + 0.9, C('#b4b8b5'), FLAT);
      const c = (a + z) / 2, h = Math.min(2.3, (z - a) / 2 - 0.9); for (let k = 0; k < 3; k++) { const y = first + k * F + 0.75; pane(m, s, c - h, c + h, y, y + 2.35, 0.37, blue, [STYLE.glazed, 3, 0.3], 1.55, 2.35); for (const e of [y - 0.06, y + 2.35]) beam(m, s, c - h - 0.06, c + h + 0.06, 0.3, 0.42, e, e + 0.06, steel, METAL); }
    }
  }
  cap(m, ring, lid, C('#b9b6ae'));
  // The drum: silver outside, with a shallow dome of glass.
  const c: P2 = [178.5, 816], N = 40, at = (k: number, r: number, y: number) => { const a = (k / N) * Math.PI * 2; return [c[0] + Math.cos(a) * r, y, c[1] + Math.sin(a) * r]; };
  for (let k = 0; k < N; k++) { m.face([at(k, 14.5, lid), at(k, 14.5, lid + 3.4), at(k + 1, 14.5, lid + 3.4), at(k + 1, 14.5, lid)], C('#a4abad'), METAL, false); m.face([at(k, 14.7, lid + 3.4), at(k, 13.4, lid + 3.5), at(k + 1, 13.4, lid + 3.5), at(k + 1, 14.7, lid + 3.4)], C('#d0d3d1'), METAL); for (const [r0, h0, r1, h1] of [[13.4, 3.5, 8, 5], [8, 5, 0.01, 5.9]]) { m.face([at(k, r0, lid + h0), at(k, r1, lid + h1), at(k + 1, r1, lid + h1), at(k + 1, r0, lid + h0)], C('#7f9aa3'), [STYLE.glazed, 3, 0.4], true, [[k * 1.5, h0, 1.5, 2.6], [k * 1.5, h0 + (r0 - r1) * 0.45, 1.5, 2.6], [k * 1.5 + 1.5, h0 + (r0 - r1) * 0.45, 1.5, 2.6], [k * 1.5 + 1.5, h0, 1.5, 2.6]]); if (k % 2 === 0) strut(near(m), at(k, r0, lid + h0 + 0.03), at(k, r1, lid + h1 + 0.03), 0.05, C('#c4c9c8')); } }
  const s = sidesOf(ring).reduce((p, q) => (q.dx < -0.5 && (p.dx > -0.5 || q.len > p.len) ? q : p)), g = s.at(s.len / 2, 1.5, 0); portal(m, s, s.len / 2, 5, t.ground(g[0], g[2]), undefined, 1.15);
  // The round blue sign of the insurance company, by its east corner.
  const east = 3.4, disc = lid + 0.3, ink = C('#f2f3f1'), badge = C('#1c2fd0'), ringAt = (k: number, r: number, o: number) => s.at(east + Math.cos(k * 0.2618) * r, 1.3 + o, disc + Math.sin(k * 0.2618) * r);
  for (let k = 0; k < 24; k++) { m.face([ringAt(k, 0, 0.12), ringAt(k, 1.5, 0.12), ringAt(k + 1, 1.5, 0.12)], badge, METAL, false); m.face([ringAt(k, 1.5, -0.1), ringAt(k + 1, 1.5, -0.1), ringAt(k + 1, 1.5, 0.12), ringAt(k, 1.5, 0.12)], badge, METAL, false); }
  const line = (p: P2[]) => p.slice(1).forEach((q, k) => strut(m, s.at(east + p[k][0], 1.46, disc + p[k][1]), s.at(east + q[0], 1.46, disc + q[1]), 0.09, ink, LIT));
  line([[-0.75, -0.6], [-0.5, 0.3]]); line([[-0.42, 0.62], [-0.38, 0.75]]); line([[-0.25, -0.95], [0, -0.75], [0.3, 0.7], [0.62, 0.8]]); line([[-0.12, 0.25], [0.5, 0.25]]); for (const u of [0.45, 0.78, 1.1]) line([[u, -0.6], [u + 0.03, -0.5]]);
}

/** The covered footbridge from the park on the tunnel down to the metro: black steel in triangles, some filled with blue glass, on the deck of the map. */
export const FOOTBRIDGE: { a: P2; b: P2; w: number } = { a: [54.4, 652.2], b: [97.2, 672.2], w: 3.3 };
export function footbridge(m: Mesher, t: Terrain) {
  const { a, b, w } = FOOTBRIDGE, p = new Plan(a, b), L = Math.hypot(b[0] - a[0], b[1] - a[1]), black = C('#1c1f21'), n = Math.round(L / 3.4), h = 3.1, f = near(m);
  const y = (u: number) => { const [x, z] = p.p(Math.max(0.3, Math.min(L - 0.3, u)), 0); return t.deck(x, z) ?? t.ground(x, z); };
  for (let k = 0; k < n; k++) {
    const u0 = (L * k) / n, u1 = (L * (k + 1)) / n, um = (u0 + u1) / 2, blue = k % 4 === 1;
    for (const v of [-w / 2, w / 2]) {
      for (const [o, r] of [[-0.35, 0.16], [h, 0.12]]) strut(m, p.at(u0, v, y(u0) + o), p.at(u1, v, y(u1) + o), r, black);
      strut(m, p.at(u0, v, y(u0)), p.at(um, v, y(um) + h), 0.07, black); strut(m, p.at(um, v, y(um) + h), p.at(u1, v, y(u1)), 0.07, black);
      // Mesh in every second triangle, blue glass in some.
      const q = [p.at(um, v, y(um) + h - 0.1), p.at(u1, v, y(u1) + 0.2), p.at(Math.min(L, u1 + (u1 - um)), v, y(Math.min(L, u1 + (u1 - um))) + h - 0.1)], c = blue ? C('#3f86ad') : C('#43494c'), st = blue ? [STYLE.glazed, 3, 0.4] : METAL; if (blue || k % 2 === 0) { const at = [[1.6, 3, 3.4, 3.2], [3.3, 0.2, 3.4, 3.2], [0.1, 3, 3.4, 3.2]]; m.face(q, c, st, false, at); m.face([...q].reverse(), c, st, false, [...at].reverse()); }
    }
    const o = w / 2 + 0.25, top = [p.at(u0, -o, y(u0) + h + 0.15), p.at(u1, -o, y(u1) + h + 0.15), p.at(u1, o, y(u1) + h + 0.15), p.at(u0, o, y(u0) + h + 0.15)];
    m.face(top, C('#2a2e30'), METAL); m.face([...top].reverse(), C('#3a3f42'), METAL, false);
    if (k % 2) { const [x, z] = p.p(um, 0); box(f, x, z, p.ux, p.uz, 0.7, 0.05, y(um) + h + 0.02, y(um) + h + 0.08, C('#efe6d2'), 0.3, STYLE.metal); }
  }
}

/** A corridor of glass between two houses, high enough for cars to pass beneath. */
export function corridor(m: Mesher, a: P2, b: P2, y: number, w = 2.6, h = 2.9) {
  const p = new Plan(a, b), L = Math.hypot(b[0] - a[0], b[1] - a[1]), steel = C('#8d979b');
  for (const s of [p.sides(0, L, -w / 2, w / 2)[0], p.sides(0, L, -w / 2, w / 2)[2]]) { pane(m, s, 0, L, y, y + h, 0, C('#7fa6a6'), [STYLE.glazed, 3, 0.35], 1.5, h); fins(near(m), s, y, y + h, 3, 0.07, 0.07, steel); for (const e of [y - 0.3, y + h - 0.05]) beam(m, s, 0, L, -0.1, 0.08, e, e + 0.35, steel, METAL); }
  const r = p.ring(0, L, -w / 2, w / 2); cap(m, clockwise(r), y + h + 0.3, C('#86a3a2'), STYLE.metal); cap(m, clockwise(r), y - 0.3, steel, STYLE.metal, false);
  for (let u = 9; u < L - 4; u += 14) { const [x, z] = p.p(u, 0); column(m, x, z, 0.22, y - 9, y - 0.3, steel, 10); }
}

/** The pale court on the square, with a low seat of timber curved round each half of it. */
const COURT: P2[] = [[151.2, 747.5], [152.6, 742.4], [157, 740], [160.4, 738.6], [164, 736.7], [168, 736.6], [172, 738.6], [174.2, 742], [174.3, 745.5], [172.6, 749], [169.4, 751.8], [168.6, 755.5], [167, 760], [162, 760.2], [157, 757.6], [153.2, 753]];
export function court(m: Mesher, t: Terrain) {
  const c: P2 = [161.5, 748], line = new THREE.CatmullRomCurve3(COURT.map(([x, z]) => new THREE.Vector3(x, 0, z)), true).getPoints(64), at = (k: number, f: number) => { const x = c[0] + (line[k % 64].x - c[0]) * f, z = c[1] + (line[k % 64].z - c[1]) * f; return [x, t.ground(x, z) + 0.035, z]; }, sand = C('#c3b18c');
  for (let k = 0; k < 64; k++) for (let i = 0; i < 9; i++) m.face(i ? [at(k, i / 9), at(k + 1, i / 9), at(k + 1, (i + 1) / 9), at(k, (i + 1) / 9)] : [at(k, 0), at(k + 1, 1 / 9), at(k, 1 / 9)], sand, [STYLE.plain, TEXTURE.render, 0.4]);
  for (const [from, to] of [[13, 28], [29, 39]]) for (let k = from; k < to; k++) { const a = at(k, 1.02), b = at(k + 1, 1.02), a2 = at(k, 1.09), b2 = at(k + 1, 1.09), up = (q: number[], h: number) => [q[0], q[1] + h, q[2]], grey = C('#6f6a61'), wood = [STYLE.timber, 0, 0.3]; m.face([up(a, 0.46), up(b, 0.46), up(b2, 0.46), up(a2, 0.46)], grey, wood); for (const [p, q] of [[a, b], [a2, b2]]) { m.face([p, up(p, 0.46), up(q, 0.46), q], grey, wood, false); m.face([q, up(q, 0.46), up(p, 0.46), p], grey, wood, false); } }
}
export const COURT_LINES = (() => { const line = new THREE.CatmullRomCurve3(COURT.map(([x, z]) => new THREE.Vector3(x, 0, z)), true).getPoints(64).map((p): P2 => [161.5 + (p.x - 161.5) * 1.05, 748 + (p.z - 748) * 1.05]); return [line.slice(13, 29), line.slice(29, 40)]; })();

/** A bowling pin as tall as a person: radii by height, for a pin 38 cm high, with the curve drawn through them so that no facet shows. */
const PIN: P2[] = new THREE.SplineCurve([[0, 2.6], [1.9, 3.6], [5.7, 4.98], [11.4, 6.06], [14.9, 5.8], [18.6, 4.5], [22, 3.1], [25.4, 2.28], [29.8, 2.35], [34.3, 3.23], [36.6, 2.7], [38.1, 0.1]].map(([h, r]) => new THREE.Vector2(h, r))).getPoints(30).map((p): P2 => [p.x, Math.max(0.05, p.y)]);
export function pin(m: Mesher, x: number, z: number, turn: number, lean: number, tall: number, t: Terrain, c = C('#191a1b')) {
  const k = tall / 38.1, N = 28, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn)), lean), turned = (j: number, r: number, h: number) => { const a = (j / N) * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r).applyQuaternion(q); };
  const at = PIN.map(([h, r]) => Array.from({ length: N + 1 }, (_, j) => turned(j, r * k, h * k))), slope = PIN.map((_, i) => { const p = PIN[Math.max(0, i - 1)], n = PIN[Math.min(PIN.length - 1, i + 1)]; return Math.atan2(p[1] - n[1], n[0] - p[0]); });
  // It rests on the boards with whatever part of it is lowest.
  const y = lean ? Math.max(...at.flat().map((p) => t.ground(x + p.x, z + p.z) - p.y)) : t.ground(x, z);
  rounded(m, at.map((row) => row.map((p) => [x + p.x, y + p.y, z + p.z])), at.map((row, i) => row.map((_, j) => turned(j, Math.cos(slope[i]), Math.sin(slope[i])).toArray())), c, METAL);
}
/** A round body from rings of points, each with its own normal, so that no facet shows. */
function rounded(m: Mesher, at: number[][][], normal: number[][][], c: THREE.Color, style: number[]) {
  for (let i = 0; i + 1 < at.length; i++) for (let j = 0; j + 1 < at[i].length; j++) for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) m.vertex(at[a][b], normal[a][b], c, [b * 0.12, a * 0.1, 0, 3], style);
}
/** Where the pins lie, with the way they fell, and the ball of gilded wood. */
export const PINS: [number, number, number, number][] = [[145.2, 751.6, 0.4, 1.45], [148.4, 750.8, 2.2, 1.5], [150.6, 753.0, 0, 0], [147.2, 754.6, 4.1, 1.42], [151.2, 756.2, 5.3, 1.48], [149.2, 747.4, 3.2, 1.5]];
export const BALL: [number, number, number] = [148.9, 757.4, 0.75];
export function pins(m: Mesher, t: Terrain) {
  for (const [x, z, a, l] of PINS) pin(m, x, z, a, l, 1.75, t);
  const [x, z, r] = BALL, y = t.ground(x, z) + r * 0.99, out = Array.from({ length: 21 }, (_, i) => Array.from({ length: 33 }, (_, j) => { const p = Math.PI * (1 - i / 20), a = (j / 32) * Math.PI * 2; return [Math.sin(p) * Math.cos(a), Math.cos(p), Math.sin(p) * Math.sin(a)]; }));
  rounded(m, out.map((row) => row.map(([a, b, c]) => [x + a * r, y + b * r, z + c * r])), out, C('#8a6233'), [STYLE.plain, TEXTURE.wood, 0.4]);
}

/** The door of the cellar under Keilaterassi, at the foot of its ramp (`_CELLAR` in tools/map/keilaniemi.py): slats of steel in a frame of concrete. */
export function cellar(m: Mesher) {
  const s = side([166.9, 699.95], [173.0, 697.5], [172, 706]), y = 4.62, f = near(m), pale = C('#a5a29b'), leaf = C('#6b7072');
  beam(m, s, 0, s.len, 0, 0.12, y - 0.6, 7.6, pale, CAST); beam(m, s, 0.7, s.len - 0.7, 0.12, 0.15, y - 0.3, y + 2.45, leaf, SHEET);
  for (let h = y + 0.3; h < y + 2.4; h += 0.35) beam(f, s, 0.7, s.len - 0.7, 0.14, 0.165, h - 0.012, h + 0.012, C('#4b5052'), FLAT); beam(m, s, 0.5, s.len - 0.5, 0.12, 0.3, y + 2.45, y + 2.62, C('#3a3e40'), METAL);
}

/** "Purje" by the ring road: a slender sail of white panes in two leaves on a mast that shows between them, above them and beneath. */
export function sail(m: Mesher, t: Terrain, x: number, z: number, a: number) {
  const y = t.ground(x, z), H = 12.4, n = 14, c = C('#8d9699'), cloth = C('#dfe5e3'), style = [STYLE.metal, 0, 0.3];
  // The left leaf hangs lower and narrower; both curve towards the top, one before the mast and one behind it.
  const p = (k: number, leaf: number, e: number) => { const f = k / n, w = (leaf < 0 ? 1.05 : 1.75) * (1 - f ** 1.5) + 0.12, u = leaf * (0.1 + e * w) - 0.5 * f * f, bow = leaf * (0.16 + 0.55 * Math.sin(f * 2.2) * e), h = 2.5 + (leaf < 0 ? -0.35 * e : 0.5 * e) + f * (H - (leaf < 0 ? 0.3 : 0)); return [x + Math.cos(a) * u - Math.sin(a) * bow, y + h, z + Math.sin(a) * u + Math.cos(a) * bow]; };
  for (const leaf of [-1, 1]) for (let k = 0; k < n; k++) {
    for (const [e0, e1] of [[0, 0.5], [0.5, 1]]) { const q = [p(k, leaf, e0), p(k + 1, leaf, e0), p(k + 1, leaf, e1), p(k, leaf, e1)]; m.face(q, cloth, style, false); m.face([...q].reverse(), cloth, style, false); }
    strut(m, p(k, leaf, 1), p(k + 1, leaf, 1), 0.035, c); strut(near(m), p(k, leaf, 0), p(k, leaf, 1), 0.02, c); if (k % 3 === 0) strut(m, [x - Math.cos(a) * 0.5 * (k / n) ** 2, y + 2.5 + (k / n) * H, z - Math.sin(a) * 0.5 * (k / n) ** 2], p(k, leaf, 0.55), 0.03, c);
  }
  column(m, x, z, 0.12, y - 0.5, y + 7, c, 10); strut(m, [x, y + 6.9, z], [x - Math.cos(a) * 0.62, y + H + 5.4, z - Math.sin(a) * 0.62], 0.07, c); box(m, x, z, Math.cos(a), Math.sin(a), 0.9, 0.9, y - 0.6, y + 0.25, C('#8a867d'), 0.3);
}

/** The villa of Karhusaari: two storeys of grey-beige boards with slate-blue frames on a foot of granite, taller in the middle, under flat roofs with wide eaves on brackets. */
export const VILLA = new Plan([458.6, 1577.2], [477.4, 1569.6]);
export function villa(m: Mesher, b: Building, t: Terrain) {
  const ring = clockwise(b.p as P2[]), [low, high] = footOf(ring, (x, z) => t.ground(x, z)), y0 = Math.min(high, low + 2.4), blue = C('#46525c'), cream = look('#847d74', TEXTURE.wood, '#46525c', '#46525c'), F = 3.75, top = y0 + 1.0 + F * 2 + 1.6;
  // Its boards lie level, while those of the texture stand.
  const turn = (w?: number[][]) => w?.map(([a, h, ...more]) => [h, a, ...more]), level = Object.create(m, {
    face: { value: (q: number[][], c: THREE.Color, k: number[], up?: boolean, w?: number[][]) => m.face(q, c, k, up, k === cream.style ? turn(w) : w) }, quad: { value: (q: number[][], n: number[], c: THREE.Color, w: number[][], k: number[]) => m.quad(q, n, c, k === cream.style ? turn(w)! : w, k) },
  }) as Mesher;
  for (const s of sidesOf(ring)) {
    if (s.len < 0.25) continue; plinth(m, s, low - 1.5, y0 + 1, C('#7d706a'));
    const n = s.len < 1.7 ? 0 : Math.max(1, Math.floor(s.len / 2.5)), w = Math.min(1.15, s.len - 0.9), y = y0 + 1, wins = [...row(n, 0.3, s.len - 0.3, w, y + 0.7, y + 3.1, 2, 2), ...row(n, 0.3, s.len - 0.3, w, y + F + 0.7, y + F + 3.0, 2, 2)]; front(level, s, y, top, wins, cream);
    // A crown over each window, a carved board under it, and ochre boards between the brackets.
    for (const [u, , lo, hi] of wins) { beam(m, s, u - w / 2 - 0.22, u + w / 2 + 0.22, 0, 0.16, hi + 0.2, hi + 0.28, blue, FLAT); beam(near(m), s, u - w / 2 - 0.12, u + w / 2 + 0.12, 0, 0.09, hi + 0.1, hi + 0.2, blue, FLAT); beam(near(m), s, u - w * 0.36, u + w * 0.36, 0, 0.03, lo - 0.5, lo - 0.18, C('#8d8065'), FLAT); }
    beam(m, s, 0, s.len, 0, 0.03, top - 1.55, top - 0.1, C('#77654a'), [STYLE.plain, TEXTURE.wood, 0.3]);
    for (const h of [y, y + F - 0.2, y + F + 0.35, top - 1.7]) beam(m, s, -0.04, s.len + 0.04, 0, 0.07, h - 0.1, h + 0.08, blue, FLAT); for (const u of [0, s.len]) beam(m, s, u - 0.1, u + 0.1, -0.05, 0.05, y, top, blue, FLAT);
    // Brackets under the eaves.
    const k = Math.max(1, Math.round(s.len / 1.1)); for (let i = 0; i <= k; i++) { const u = (s.len * i) / k; strut(near(m), s.at(u, 0.05, top - 1.3), s.at(u, 1.1, top - 0.1), 0.05, blue); beam(near(m), s, u - 0.05, u + 0.05, 0, 0.1, top - 1.5, top, blue, FLAT); }
  }
  const eave = clockwise(b.p as P2[]); ledge(m, eave, 1.25, top - 0.05, top + 0.3, blue, STYLE.plain); cap(m, eave, top + 0.3, C('#4a4e50'), STYLE.roof);
  const c = ring.reduce(([a, d], [x, z]) => [a + x / ring.length, d + z / ring.length], [0, 0]) as P2, core = ring.map(([x, z]): P2 => [c[0] + (x - c[0]) * 0.42, c[1] + (z - c[1]) * 0.42]);
  for (const s of sidesOf(core)) beam(m, s, 0, s.len, -0.06, 0, top + 0.9, top + 1.05, blue, FLAT);
  chimney(m, VILLA, 7, 9, 1.1, 0.7, top, top + 1.9); chimney(m, VILLA, 13, 14, 1.1, 0.7, top, top + 1.9);
  const s = sidesOf(ring).reduce((p, q) => (q.len > p.len ? q : p)), g = s.at(s.len / 2, 1.5, 0); portal(m, s, s.len / 2, 1.6, t.ground(g[0], g[2]), blue);
}

/** Cabins of the wakeboarders, on their boarded jetty: dark timber under a flat roof with wide eaves, windows on every side, and doors towards the boards. */
export function hut(m: Mesher, b: Building) {
  const y = 0.75, ring = clockwise(b.p as P2[]), all = sidesOf(ring), wide = Math.max(...all.map((s) => s.len)), top = y + 2.75, wood = C(b.c ?? '#8d7a62'), trim = C('#3a3e40');
  for (const [i, s] of all.entries()) {
    beam(m, s, 0, s.len, -0.08, 0, y - 0.9, top, wood, [STYLE.plain, TEXTURE.wood, 0.3]); const w = s.len > wide - 0.5 ? [[0.5, s.len * 0.42], [s.len * 0.6, s.len - 0.5]] : [[s.len * 0.25, s.len * 0.75]];
    w.forEach(([u0, u1], k) => { const door = s.len > wide - 0.5 && k === i % 2, lo = y + (door ? 0.05 : 0.95), hi = y + 2.15, a = door ? (u0 + u1) / 2 - 0.5 : u0, z = door ? a + 1 : u1; pane(m, s, a, z, lo, hi, 0.03, C('#5a6f74'), [STYLE.glazed, 3, 0.4], door ? 1 : 1.1, hi - lo); for (const [p, q, e, f] of [[a - 0.07, a, lo, hi], [z, z + 0.07, lo, hi], [a - 0.07, z + 0.07, hi, hi + 0.07], [a - 0.07, z + 0.07, lo - 0.05, lo]]) beam(near(m), s, p, q, 0, 0.06, e, f, trim, FLAT); });
  }
  ledge(m, ring, 0.45, top, top + 0.16, trim, STYLE.metal); cap(m, ring, top + 0.16, C('#55595a'));
}
/** Ramps out on the lagoon. */
export function lagoon(m: Mesher) {
  // Ramps for wakeboards and the tall masts of the cable.
  for (const [x, z, h, d] of [[300, 1338, 1.3, 0.3], [268, 1322, 1.0, 1.9], [330, 1330, 1.6, 2.6]] as const) { const p = new Plan([x, z], [x + Math.cos(d), z + Math.sin(d)]); m.face([p.at(0, 0, 0.05), p.at(0, 3, 0.05), p.at(6, 3, h), p.at(6, 0, h)], C('#c9d3d6'), METAL); m.face([p.at(6, 0, 0), p.at(6, 0, h), p.at(6, 3, h), p.at(6, 3, 0)], C('#2f6fb0'), METAL, false); for (const v of [0, 3]) { m.face([p.at(0, v, 0), p.at(6, v, h), p.at(6, v, 0)], C('#2f6fb0'), METAL, false); m.face([p.at(6, v, 0), p.at(6, v, h), p.at(0, v, 0)], C('#2f6fb0'), METAL, false); } }
}

/** A court for padel on a raft, moored off the quay in the north: green turf within walls of glass and mesh, and a pale shed at its end. */
export function raft(m: Mesher) {
  const a = new Plan([552.8, 314.6], [577.4, 312.6]), L = 27.2, W = 13.4, y = 0.55, f = near(m), post = C('#2b2f31'), glassy = [STYLE.glazed, 3, 0.5];
  a.box(m, L / 2, W / 2, L / 2, W / 2, -0.3, y, C('#8f8b83'), STYLE.timber); a.box(m, 11.4, W / 2, 10, 5, y, y + 0.03, C('#3f7d4a'), STYLE.plain); a.box(m, 24.6, W / 2, 1.7, W / 2 - 0.5, y, y + 2.6, C('#cfd3d2'), STYLE.metal);
  a.sides(1.4, 21.4, W / 2 - 5, W / 2 + 5).forEach((s, i) => {
    for (let u = 0; u <= s.len + 0.01; u += 2) { const p = s.at(u, 0, y); column(f, p[0], p[2], 0.04, y, y + (i % 2 || u < 4.1 || u > s.len - 4.1 ? 4 : 3), post, 6); }
    for (const [u0, u1] of i % 2 ? [[0, s.len]] : [[0, 4], [s.len - 4, s.len]]) pane(f, s, u0, u1, y, y + 3, 0, C('#9fc0bd'), glassy, 2, 3);
    beam(f, s, 0, s.len, -0.02, 0.02, y + 2.96, y + 3.02, post, METAL);
  });
  // The net, the lines, and the gangway to the quay.
  const net = a.sides(11.36, 11.44, W / 2 - 5, W / 2 + 5)[1]; beam(f, net, 0, net.len, -0.02, 0.02, y + 0.1, y + 0.9, C('#3a3f42'), METAL); beam(f, net, 0, net.len, -0.03, 0.03, y + 0.86, y + 0.93, WHITE, METAL);
  for (const u of [4.45, 18.35]) a.box(f, u, W / 2, 0.03, 5, y + 0.03, y + 0.036, WHITE, STYLE.plain); a.box(f, 11.4, W / 2, 6.95, 0.03, y + 0.03, y + 0.036, WHITE, STYLE.plain);
  a.box(m, -2.4, W / 2, 2.6, 0.7, 0.75, 0.9, C('#8d9395'), STYLE.metal);
}

/** The substation: a drum clad in ribs of steel, one half of its roof level and pale, the other falling to the west and black with solar panels. */
export function substation(m: Mesher, _: Building, t: Terrain) {
  const cx = 105.5, cz = 847, R = 12.1, N = 64, low = Math.min(...[0, 1, 2, 3].map((k) => t.ground(cx + R * Math.cos(k * 1.571), cz + R * Math.sin(k * 1.571)))), wall = C('#a5abb4'), rib = C('#bac0c8'), hole = C('#4a5153');
  // The roof breaks along a line through the middle; `d` is how far west of it a point is.
  const d = (x: number, z: number) => (x - cx) * -0.928 + (z - cz) * 0.372, top = (x: number, z: number) => 15.97 - Math.max(0, d(x, z)) * 0.41, start = Math.atan2(0.928, 0.372), at = (k: number): P2 => { const a = start + (k / N) * Math.PI * 2; return [cx + R * Math.cos(a), cz + R * Math.sin(a)]; };
  for (let k = 0; k < N; k++) {
    const [x0, z0] = at(k), [x1, z1] = at(k + 1), a = (k / N) * Math.PI * 2 * R, w = (Math.PI * 2 * R) / N, nx = (x0 + x1) / 2 - cx, nz = (z0 + z1) / 2 - cz, l = Math.hypot(nx, nz);
    m.quad([[x0, low - 1, z0], [x0, top(x0, z0), z0], [x1, top(x1, z1), z1], [x1, low - 1, z1]], [nx / l, 0, nz / l], wall, [[a, 0, 0, 3], [a, top(x0, z0) - low, 0, 3], [a + w, top(x1, z1) - low, 0, 3], [a + w, 0, 0, 3]], [STYLE.plain, TEXTURE.metal, 0.4]);
    strut(near(m), [x0 + (nx / l) * 0.05, low - 0.5, z0 + (nz / l) * 0.05], [x0 + (nx / l) * 0.05, top(x0, z0), z0 + (nz / l) * 0.05], 0.05, rib);
    // Sheets of steel full of round holes, a storey high each.
    const f = near(m), high = Math.min(top(x0, z0), top(x1, z1)) - 0.3, on = (q: number, y: number) => [x0 + (x1 - x0) * q + (nx / l) * 0.02, y, z0 + (z1 - z0) * q + (nz / l) * 0.02]; for (let y = low + 0.3, j = 0; y < high; y += 0.2, j++) { if (j % 15 === 14) { f.face([on(0, y - 0.02), on(0, y + 0.02), on(1, y + 0.02), on(1, y - 0.02)], hole, FLAT, false); continue; } for (const q of j % 2 ? [0.1, 0.3, 0.5, 0.7, 0.9] : [0.2, 0.4, 0.6, 0.8]) f.face([on(q - 0.04, y - 0.02), on(q - 0.04, y + 0.02), on(q - 0.017, y + 0.047), on(q + 0.017, y + 0.047), on(q + 0.04, y + 0.02), on(q + 0.04, y - 0.02), on(q + 0.017, y - 0.047), on(q - 0.017, y - 0.047)], hole, FLAT, false); }
    strut(m, [x0, top(x0, z0) + 0.05, z0], [x1, top(x1, z1) + 0.05, z1], 0.1, C('#a9b0b0'));
    const west = d((x0 + x1) / 2, (z0 + z1) / 2) > 0; m.face([[cx, 15.97, cz], [x0, top(x0, z0), z0], [x1, top(x1, z1), z1]], west ? C('#161e29') : C('#a3acae'), west ? METAL : SHEET);
  }
  // Seams between the rows of panels.
  for (let v = 1.7; v < R - 1; v += 1.7) { const half = Math.sqrt(R * R - v * v) - 0.3, mx = cx - 0.928 * v, mz = cz + 0.372 * v, y = 15.97 - v * 0.41 + 0.03; strut(near(m), [mx - 0.372 * half, y, mz - 0.928 * half], [mx + 0.372 * half, y, mz + 0.928 * half], 0.03, C('#59636b')); }
}

/** Where the ring road goes under the park and comes out again: walls of concrete with dark openings `gaps` (from, to along the face). The road is at `y`, the ground above at `top`; `behind` is a point under the park. */
const MOUTHS: { a: P2; b: P2; behind: P2; y: number; top: number; gaps: [number, number][] }[] = [
  { a: [26, 460.6], b: [60.5, 459.4], behind: [44, 500], y: 5.7, top: 13.6, gaps: [[1.5, 15.5], [18.5, 32.5]] },
  { a: [96.4, 451.6], b: [103.6, 457.2], behind: [92, 470], y: 5.7, top: 11.9, gaps: [[0.9, 8.2]] },
  { a: [32, 559.6], b: [42, 559.6], behind: [37, 600], y: 7.2, top: 13.9, gaps: [[0.8, 9.2]] },
  { a: [-43.2, 914.6], b: [-9.6, 920.4], behind: [-20, 880], y: 4.1, top: 12.7, gaps: [[1.2, 15.4], [17.6, 32.6]] },
];
export function mouths(m: Mesher) {
  const pale = C('#a19e97'), dark = C('#0b0c0d'), concrete = [STYLE.plain, TEXTURE.concrete, 0.4];
  for (const { a, b, behind, y, top, gaps } of MOUTHS) {
    const s = side(a, b, behind), turned = Math.hypot(s.at(0, 0, 0)[0] - a[0], s.at(0, 0, 0)[2] - a[1]) > 1, open = (turned ? gaps.map(([p, q]): [number, number] => [s.len - q, s.len - p]).reverse() : gaps), head = y + 5.3;
    let u = 0; for (const [p, q] of [...open, [s.len, s.len] as [number, number]]) { beam(m, s, u, p, -0.6, 0.5, y - 1, head, pale, concrete); if (q > p) { beam(m, s, p, q, -0.6, -0.1, y - 1, head, dark, [STYLE.plain, 0, 0.1]); for (const k of [0.3, 0.7]) beam(near(m), s, p + (q - p) * k - 0.35, p + (q - p) * k + 0.35, -0.1, -0.04, head - 0.75, head - 0.6, C('#f3e3c0'), METAL); } u = q; }
    beam(m, s, -0.4, s.len + 0.4, -0.8, 0.5, head, top, pale, concrete); beam(m, s, -0.5, s.len + 0.5, -0.9, 0.6, top, top + 0.25, C('#8d8b86'), concrete);
    for (let k = 0; k <= s.len; k += 2) { const p = s.at(k, 0.2, 0); column(near(m), p[0], p[2], 0.03, top + 0.25, top + 1.35, C('#33383a'), 6); } beam(near(m), s, 0, s.len, 0.17, 0.23, top + 1.3, top + 1.36, C('#33383a'), METAL);
  }
}
export const MOUTH_LINES = MOUTHS.map(({ a, b }): P2[] => [a, b]);

/** The wall that holds the terrace round Keilaniementie 10, level with the park and seven metres above the street and the cleared site, with a rail on top. */
export const TERRACE: P2[] = [[126, 534.2], [119.3, 545.3], [116, 546.6], [110.5, 549], [107, 553], [105, 557.5], [101.4, 566.6], [92, 562.6], [85, 557.4], [86, 546], [75, 544.5]];
const TERRACE_TOP = 13.85;
export function terrace(m: Mesher, t: Terrain) {
  const pale = C('#a8a59e'), concrete = [STYLE.plain, TEXTURE.concrete, 0.6], rail = C('#33383a');
  for (let i = 1; i < TERRACE.length; i++) {
    const a = TERRACE[i - 1], b = TERRACE[i], s = side(a, b, i < 7 ? [102, 545] : [94, 552]), low = Math.min(...[a, b].map(([x, z]) => t.ground(x, z)), 6) - 1, end = i === TERRACE.length - 1 ? 0 : 0.35, y = TERRACE_TOP;
    beam(m, s, -end, s.len + end, -0.5, 0.35, low, y, pale, concrete); for (let u = 3; u < s.len - 1; u += 3) beam(near(m), s, u - 0.015, u + 0.015, 0.34, 0.352, low, y - 0.2, C('#77756f'), FLAT);
    for (let u = 0.2; u < s.len; u += 1.6) { const p = s.at(u, 0.1, 0); column(near(m), p[0], p[2], 0.025, y, y + 1.1, rail, 6); } for (const h of [0.55, 1.08]) beam(near(m), s, 0, s.len, 0.08, 0.12, y + h - 0.02, y + h + 0.02, rail, METAL);
  }
}

/** Flights measured by the city (`_FLIGHTS` in tools/map/keilaniemi.py, where their tops must match), of granite with rails. */
export const FLIGHTS_AT: P2[] = [[133.5, 732.7], [141.7, 714.6], [128.2, 745.6], [191.3, 743.4], [96.2, 535.6], [125, 533], [66.4, 985.6]];
export function flights(m: Mesher, t: Terrain) {
  for (const s of t.flights) if (FLIGHTS_AT.some(([x, z]) => Math.hypot(x - s.b[0], z - s.b[1]) < 1.6)) flight(m, s, s.w > 3 ? [s.w / 2 - 0.1, 0.1 - s.w / 2] : [s.w / 2 - 0.05, 0.05 - s.w / 2], C('#a8a49c'));
}
