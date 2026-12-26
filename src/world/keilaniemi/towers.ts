// The towers by Keilalahti, each after how it really looks: the former Neste tower (1976), the lift maker's glass tower and Keilasatama beside it (2001), Keilaniemen Portti with its falling roof
// (2026) and the first block of flats by the shore (2026). Outlines are Espoo's, heights from the pages named in keilaniemi.ts, the rest read from photographs and the aerial picture of 2026.
import * as THREE from 'three';
import { box, type Mesher } from '../buildings';
import type { Building } from '../data';
import { Plan, portal } from '../kit';
import { LIT, litSign } from '../metro';
import { near } from '../north/masses';
import { beam, C, cap, clockwise, FLAT, glass, ledge, METAL, type P2, pane, railing, type Side, sidesOf } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';
import { CAST, column, curtain, fins, flatRoof, footOf, GRAVEL, machines, SHEET, STEEL, strut } from './parts';

const ground = (t: Terrain) => (x: number, z: number) => t.ground(x, z);

/** u to the east-north-east from the north-west corner of the tall slab, v to the south-south-east along it. */
export const FINAGO = new Plan([193.0, 702.6], [201.0, 699.4]);
const PODIUM: P2[] = [[179.5, 689.5], [220.2, 673.3], [245.9, 736.8], [224.6, 745.4], [207, 703], [188.6, 711.6]];
/** Pale grey limestone and blue-green glass: a tall slab, and lower ones on both sides of it with a glazed storey on top. */
export function finago(m: Mesher, _: Building, t: Terrain) {
  const a = FINAGO, [low, high] = footOf(PODIUM, ground(t)), y0 = Math.min(high, low + 2), top = y0 + 83.6, wing = top - 12.6, stone = C('#b4aea0'), dim = C('#a49e91'), blue = C('#40667c'), F = 3.72, deep = low - 2;
  // Strips of narrow windows from the ground to the top between piers of stone.
  const strips = (s: Side, u0: number, u1: number, y1: number, n: number, seed: number) => { curtain(m, s, y0, y1, blue, (u1 - u0) / n, F, seed, -0.55, u0, u1); for (let k = 1; k < n; k++) { const u = u0 + ((u1 - u0) * k) / n; beam(m, s, u - 0.07, u + 0.07, -0.5, -0.2, y0, y1, C('#9a9aa0'), METAL); } for (const u of [u0, u1]) beam(m, s, u - 0.02, u + 0.02, -0.6, 0, y0, y1, dim, CAST); };
  const stony = (s: Side, u0: number, u1: number, y1: number, o = 0) => { beam(m, s, u0, u1, -0.6, o, deep, y1, stone, CAST); for (let y = y0 + F * 2; y < y1; y += F * 2) beam(near(m), s, u0, u1, o - 0.02, o + 0.004, y - 0.015, y + 0.015, C('#6d6960'), FLAT); };
  const [n, e, sth, w] = a.sides(0, 8.6, 0, 60);
  for (const s of [n, sth]) { strips(s, 2.2, 6.4, top - 1.2, 4, 0.3); stony(s, 0, 2.2, top); stony(s, 6.4, s.len, top); beam(m, s, 2.2, 6.4, -0.4, -0.1, top - 1.2, top, dim, CAST); }
  for (const s of [e, w]) stony(s, 0, s.len, top);
  cap(m, clockwise(a.ring(0, 8.6, 0, 60)), top - 1, GRAVEL); machines(m, a, 1.5, 7, 6, 54, top - 1, 3);
  for (const [u0, u1, at, seed] of [[-7.3, 0, 3, 0.52], [8.6, 14.9, 1, 0.77]]) {
    const s = a.sides(u0, u1, 8.2, 50.1), long = s[at], end = [s[0], s[2]], out = 0.35, bay = (long.len - 1.6) / 5;
    for (let k = 0; k < 5; k++) { const v = 0.8 + bay * k; strips(long, v + 0.65, v + bay - 0.65, wing - 0.8, 5, seed + k * 0.07); }
    for (let k = 0; k <= 5; k++) { const v = 0.8 + bay * k; stony(long, Math.max(0, v - 0.65), Math.min(long.len, v + 0.65), wing + 0.5, out); }
    beam(m, long, 0, long.len, -0.5, -0.1, wing - 0.8, wing, dim, CAST);
    // The ends are closed, apart from the dark slot beside the tall slab.
    for (const q of end) { const near0 = Math.hypot(q.at(0, 0, 0)[0] - a.p((u0 + u1) / 2 < 0 ? 0 : 8.6, 8.2)[0], q.at(0, 0, 0)[2] - a.p((u0 + u1) / 2 < 0 ? 0 : 8.6, 8.2)[1]) < 1 || Math.hypot(q.at(0, 0, 0)[0] - a.p((u0 + u1) / 2 < 0 ? 0 : 8.6, 50.1)[0], q.at(0, 0, 0)[2] - a.p((u0 + u1) / 2 < 0 ? 0 : 8.6, 50.1)[1]) < 1; const g0 = near0 ? 0 : q.len - 1.1, g1 = near0 ? 1.1 : q.len; stony(q, near0 ? 1.1 : 0, near0 ? q.len : q.len - 1.1, wing + 0.5); curtain(m, q, y0, wing + 4, C('#232a3d'), 1.1, F, seed, -0.7, g0, g1); }
    const deck = clockwise(a.ring(u0, u1, 8.2, 50.1)); cap(m, deck, wing, C('#8b8881'));
    // Glazed rooms on top, set back behind a rail of glass, under a sloping roof of glass.
    const i0 = u0 < 0 ? u0 + 1.7 : u0, i1 = u0 < 0 ? u1 : u1 - 1.7, lit = a.sides(i0, i1, 10.5, 47.8), eave = wing + 3.4, ridge = wing + 4.6;
    for (const q of lit) curtain(m, q, wing, eave, C('#7fa3b3'), 1.5, 3.4, seed);
    const hi = u0 < 0 ? i1 : i0, lo = u0 < 0 ? i0 - 0.6 : i1 + 0.6; m.face([a.at(lo, 10, eave), a.at(lo, 48.3, eave), a.at(hi, 48.3, ridge), a.at(hi, 10, ridge)], C('#93b2ba'), [STYLE.glazed, 3, seed], true, [[lo, 0, 1.35, 2.4], [lo + 38.3, 0, 1.35, 2.4], [lo + 38.3, 5, 1.35, 2.4], [lo, 5, 1.35, 2.4]]);
    for (let v = 10; v < 48.4; v += 2.4) strut(m, a.at(lo, v, eave + 0.05), a.at(hi, v, ridge + 0.05), 0.05, STEEL);
    beam(m, long, 0.4, long.len - 0.4, -0.35, -0.3, wing, wing + 1.5, C('#a9c4c8'), METAL);
  }
  // Two storeys of shops and halls round the foot, clad in dark metal, with domes of glass in the roof.
  const roof = y0 + 8.4, r = clockwise(PODIUM); for (const s of sidesOf(r)) { beam(m, s, 0, s.len, -0.2, 0, deep, y0 + 0.5, C('#6b675f'), CAST); beam(m, s, 0, s.len, -0.2, 0, y0 + 4, roof + 0.6, C('#544c44'), SHEET); curtain(m, s, y0 + 0.5, y0 + 4, C('#52656c'), 2.4, 3.5, 0.6, -0.12); fins(near(m), s, y0 + 4, roof + 0.6, 1.2, 0.03, 0.03, C('#463f39')); }
  cap(m, r, roof, C('#3f4042'));
  for (const [x, z] of [[190, 700], [200, 695], [211, 700], [218, 697], [214, 709], [221, 705], [227, 702], [217, 716], [224, 713], [230, 710], [220, 724], [227, 721], [233, 718], [230, 729], [237, 726]]) { for (let k = 0; k < 3; k++) column(m, x, z, [1.25, 1.0, 0.55][k], roof, roof + [0.35, 0.72, 0.95][k], C('#b9c6cb'), 14); }
  const face = sidesOf(r).sort((p, q) => p.at(p.len / 2, 0, 0)[0] - q.at(q.len / 2, 0, 0)[0])[0], p = face.at(face.len / 2, 1.5, 0); portal(m, face, face.len / 2, 5, t.ground(p[0], p[2]));
}

/** u along the closed north end, v to the south along the glass. */
export const KONE = new Plan([77.3, 1026.9], [93.4, 1020.5]);
export function kone(m: Mesher, _: Building, t: Terrain) {
  const a = KONE, U = 17.3, V = 32.4, r = a.ring(0, U, 0, V), [low, high] = footOf(r, ground(t)), y0 = low + Math.min(1, high - low), top = y0 + 72.6, F = 3.92, sea = C('#5aa6bd'), pale = C('#8fb8bf'), [n, e, s, w] = a.sides(0, U, 0, V), lid = top - 2.4;
  // The end towards the land is closed: dark panels in tall courses.
  beam(m, n, 0, n.len, -0.3, 0, low - 2, lid, C('#5a6064'), SHEET); for (let k = 1; k < 9; k++) beam(near(m), n, (n.len * k) / 9 - 0.02, (n.len * k) / 9 + 0.02, -0.02, 0.005, y0, lid, C('#33383b'), FLAT); for (let y = y0 + F; y < lid; y += F) beam(m, n, 0, n.len, -0.02, 0.006, y - 0.03, y + 0.03, C('#33383b'), FLAT);
  // On the long sides a second skin of glass hangs before the first, held by bright bars.
  for (const [q, seed] of [[e, 0.23], [w, 0.61]] as [Side, number][]) {
    curtain(m, q, y0, lid, pale, 1.35, F, seed); fins(m, q, y0 + 1, top, 1.35, 0.42, 0.05, C('#c9cfd1')); bandsOf(m, q, y0, top, F, 0.42, C('#7f888c'));
  }
  // Towards the sea two thirds are lift shafts of glass, the rest offices behind curtains.
  curtain(m, s, y0, lid, sea, 1.42, F, 0.37); const off = s.len - 6.2;
  for (let y = y0 + F; y < lid; y += F) beam(m, s, 0.5, 5.6, 0, 0.05, y - 0.55, y + 0.35, C('#4c4845'), FLAT);
  for (let u = 5.8; u < off + 5.2; u += 2.3) for (let y = y0 + F; y < lid; y += F) beam(near(m), s, u, u + 1.7, -0.02, 0.012, y - 0.1, y + 0.12, C('#b8d0d0'), METAL);
  fins(m, s, y0, top, 1.42, 0.08, 0.05, C('#aeb7ba')); for (const u of [0, s.len]) beam(m, s, u - 0.32, u + 0.32, -0.1, 0.35, y0 - 1, top, C('#d2d6d6'), METAL);
  // The glass goes on above the roof; machines stand behind it.
  for (const q of [e, s, w]) { pane(m, q, 0, q.len, lid, top, 0.02, C('#8db4bd'), [STYLE.glazed, 3, 0.5], 1.4, 2.4); beam(m, q, 0, q.len, -0.05, 0.12, top - 0.12, top + 0.06, C('#d2d6d6'), METAL); }
  cap(m, clockwise(r), lid, GRAVEL); machines(m, a, 2, U - 2, 2, V - 3, lid, 7); a.box(m, 8.6, 13, 5, 6, lid, lid + 2.1, C('#666b6d'), STYLE.metal);
  // The name of the building high on the end towards the sea.
  const plate = lid - F * 0.2, u0 = 0.9; beam(m, s, u0, u0 + 5.2, 0.09, 0.15, plate - 2.1, plate, C('#1f78b8'), METAL); const [x, h, z] = s.at(u0 + 0.55, 0.16, plate - 1.55); litSign(m, 'KONE', x, h, z, s.dx, s.dz, 1.05);
  for (const q of [e, s, w]) beam(m, q, 0, q.len, -0.2, 0.02, low - 2, y0 + 0.4, C('#4a4d4e'), CAST);
  const g = s.at(s.len / 2, 1.5, 0); portal(m, s, s.len / 2, 4, t.ground(g[0], g[2]));
}
/** Slender walkways between two skins of glass, one at each storey. */
function bandsOf(m: Mesher, s: Side, y0: number, y1: number, floor: number, out: number, c: THREE.Color) { for (let y = y0 + floor; y < y1; y += floor) beam(m, s, 0, s.len, 0, out, y - 0.05, y + 0.05, c, METAL); }

/** u to the sea from the north-west corner, v to the south along the quay. */
export const SATAMA = new Plan([129.2, 904.2], [150.3, 895.8]);
export function keilasatama(m: Mesher, _: Building, t: Terrain) {
  const a = SATAMA, U = 22.7, V = 133.2, r = a.ring(0, U, 0, V), [low] = footOf(r, ground(t)), y0 = low + 0.05, up = y0 + 9.4, F = 3.75, lid = up + F * 8, top = lid + 2.6, tint = C('#a4d2c0'), grey = C('#4d5254');
  // A dark hall beneath, drawn back from the quay.
  const hall = a.sides(1.2, U - 6.2, 3, V - 9), h = clockwise(a.ring(1.2, U - 6.2, 3, V - 9)); for (const s of hall) { beam(m, s, 0, s.len, -0.2, 0, low - 2, y0 + 5.2, grey, [STYLE.plain, TEXTURE.concrete, 0.3]); curtain(m, s, y0 + 5.2, up, C('#5c757c'), 2.6, 4.2, 0.44); for (let y = y0 + 1; y < y0 + 5; y += 0.8) beam(near(m), s, 0, s.len, -0.02, 0.006, y - 0.012, y + 0.012, C('#2e3234'), FLAT); } cap(m, h, up - 0.2, GRAVEL);
  for (let v = 3; v < V; v += 8.4) { const [x, z] = a.p(U - 1.4, v); column(m, x, z, 0.42, low - 2, up, C('#a9b0b4'), 16); } for (const u of [3, 9, 15]) { const [x, z] = a.p(u, V - 1.6); column(m, x, z, 0.42, low - 2, up, C('#a9b0b4'), 16); }
  const under = clockwise(r); cap(m, under, up, C('#5b5f60'), STYLE.metal, false);
  for (let v = 5; v < V - 2; v += 8.4) a.sides(U - 4.7, U - 3.3, v - 0.12, v + 0.12).slice(0, 1).forEach((q) => beam(near(m), q, 0, q.len, -0.24, 0, up - 0.07, up - 0.01, C('#efe9d8'), LIT));
  a.sides(0, U, 0, V).forEach((s, i) => {
    // Offices behind, and before them a clear skin with a walkway at each storey.
    curtain(m, s, up, lid, tint, 1.35, F, 0.2 + i * 0.17); for (let y = up; y < top; y += F) beam(m, s, -0.1, s.len + 0.1, 0, i % 2 ? 0.55 : 0.4, y - 0.07, y + 0.07, C('#8a9896'), METAL);
    fins(m, s, up, top, i % 2 ? 2.7 : 2.4, 0.5, 0.05, C('#b7c4c0')); beam(m, s, -0.4, s.len + 0.4, 0.35, 0.55, top - 0.1, top + 0.08, C('#c3cbc8'), METAL);
    beam(m, s, 0, s.len, -0.3, 0.45, up - 0.45, up + 0.1, C('#7f8888'), METAL);
  });
  cap(m, under, lid, GRAVEL);
  // Bars of steel over the terraces along the edge, and a lower house of machines within.
  for (let v = 1.5; v < V; v += 2.7) for (const [u0, u1] of [[-0.3, 5.2], [U - 5.2, U + 0.3]]) strut(m, a.at(u0, v, top), a.at(u1, v, top), 0.05, C('#b7c4c0'));
  const pent = clockwise(a.ring(5.2, U - 5.2, 4, V - 32)); for (const s of sidesOf(pent)) beam(m, s, 0, s.len, -0.2, 0, lid, top + 0.6, C('#9fa7a6'), SHEET); cap(m, pent, top + 0.55, GRAVEL); machines(m, a, 7, U - 7, 8, V - 36, top + 0.55, 5);
  // The oval lantern over the stairs, white outside with a roof of glass.
  const cx = 12, cv = V - 17.5, N = 36, o = (k: number, f: number, y: number) => { const q = (k / N) * Math.PI * 2; return a.at(cx + Math.cos(q) * 5.6 * f, cv + Math.sin(q) * 12 * f, y); };
  for (let k = 0; k < N; k++) { m.face([o(k, 1, lid), o(k, 1.04, lid + 6.2), o(k + 1, 1.04, lid + 6.2), o(k + 1, 1, lid)], C('#c2d2cd'), [STYLE.glazed, 3, 0.8], false, [[k * 1.6, 0, 1.6, 3.1], [k * 1.6, 6.2, 1.6, 3.1], [k * 1.6 + 1.6, 6.2, 1.6, 3.1], [k * 1.6 + 1.6, 0, 1.6, 3.1]]); m.face([o(k, 1.04, lid + 6.2), o(k, 0.86, lid + 6.35), o(k + 1, 0.86, lid + 6.35), o(k + 1, 1.04, lid + 6.2)], C('#e4e6e2'), METAL); m.face([a.at(cx, cv, lid + 6.1), o(k, 0.88, lid + 6.1), o(k + 1, 0.88, lid + 6.1)], C('#88aab5'), [STYLE.glazed, 3, 0.8]); }
  const land = hall[3], p = land.at(land.len * 0.72, 1.5, 0); portal(m, land, land.len * 0.72, 4, t.ground(p[0], p[2]));
}

/** The falling roof of Keilaniemen Portti: metres above the ground at a place on the map, highest in the north. */
const FALL: P2[] = [[936, 53], [958, 53], [975, 48], [1000, 38], [1025, 28.5], [1050, 19], [1070, 12.5], [1090, 7], [1110, 4]];
export const porttiRoof = (z: number) => { let i = 1; while (i < FALL.length - 1 && z > FALL[i][0]) i++; const [a, p] = FALL[i - 1], [b, q] = FALL[i]; return p + (q - p) * Math.max(0, Math.min(1, (z - a) / (b - a))); };
export function portti(m: Mesher, b: Building, t: Terrain) {
  const ring = clockwise(b.p as P2[]), [low, high] = footOf(ring, ground(t)), y0 = low + (high - low) * 0.35, F = 3.75, gold = C('#a5824a'), pale = C('#bd9a5e'), dark = C('#6b5231'), h = (x: number, z: number) => y0 + porttiRoof(z + (x - 20) * -0.25);
  for (const s of sidesOf(ring)) {
    if (s.len < 0.15) continue; const n = Math.max(1, Math.round(s.len / 2.7));
    for (let k = 0; k < n; k++) {
      const u0 = (s.len * k) / n, u1 = (s.len * (k + 1)) / n, w = u1 - u0, p = s.at(u0, 0, 0), q = s.at(u1, 0, 0), a = h(p[0], p[2]), c = h(q[0], q[2]), nx = -s.dz, nz = s.dx, pt = (u: number, y: number, o = 0) => s.at(u, o, y);
      m.quad([pt(u0, y0 + 0.3), pt(u0, a), pt(u1, c), pt(u1, y0 + 0.3)], [nx, 0, nz], C('#59686b'), [[u0, 0.001, w / 2, F], [u0, a - y0 - 0.3, w / 2, F], [u1, c - y0 - 0.3, w / 2, F], [u1, 0.001, w / 2, F]], [STYLE.glazed, 3, 0.42]);
      beam(m, s, u0, u1, -0.25, 0.05, low - 2, y0 + 0.4, C('#6d675d'), CAST);
      // A frame of gilded wood: deep uprights, boards between the storeys, and a slanting leaf beside each window.
      if (s.len > 0.6) beam(m, s, u0 - 0.11, u0 + 0.11, 0, 0.42, y0 + 0.3, Math.max(y0 + 0.5, a - 0.05), gold, SHEET);
      const least = Math.min(a, c); for (let y = y0 + 0.3 + F, j = 0; y < least; y += F, j++) { beam(m, s, u0, u1, 0, 0.26, y - 0.62, y + 0.3, j % 3 ? gold : pale, SHEET); if (w > 1.6 && y - F + 0.3 < least - 2.4) m.face([pt(u0 + 0.1, y - F + 0.3, 0.38), pt(u0 + 0.1, y - 0.62, 0.38), pt(u0 + w * 0.42, y - 0.62, 0.02), pt(u0 + w * 0.42, y - F + 0.3, 0.02)], pale, SHEET, false); }
      m.face([pt(u0, a - 0.5, 0.45), pt(u0, a + 0.35, 0.45), pt(u1, c + 0.35, 0.45), pt(u1, c - 0.5, 0.45)], dark, METAL, false); m.face([pt(u0, a + 0.35, 0.45), pt(u1, c + 0.35, 0.45), pt(u1, c + 0.35, -0.3), pt(u0, a + 0.35, -0.3)], dark, METAL); m.face([pt(u0, a + 0.35, -0.3), pt(u1, c + 0.35, -0.3), pt(u1, c - 0.4, -0.3), pt(u0, a - 0.4, -0.3)], dark, METAL, false);
    }
  }
  // The roof follows the fall in strips: panels for the sun on top, then plants between white terraces.
  const cut = (z0: number, z1: number): P2[] => { let r = ring; for (const [z, k] of [[z0, 1], [z1, -1]]) { const out: P2[] = []; r.forEach((p, i) => { const q = r[(i + 1) % r.length], a = (p[1] - z) * k, c = (q[1] - z) * k; if (a >= 0) out.push(p); if (a >= 0 !== c >= 0) { const f = a / (a - c); out.push([p[0] + (q[0] - p[0]) * f, z]); } }); r = out; if (!r.length) break; } return r; };
  const strips: [number, string, number][] = [[952, '#5a5d5e', 0], [990, '#1c2534', 1], [999, '#c9c7bf', 0], [1023, '#6b5a41', 2], [1033, '#c9c7bf', 0], [1063, '#67603f', 2], [1074, '#c9c7bf', 0], [1112, '#6a6242', 2]];
  for (let i = 0, z0 = 930; i < strips.length; i++) { const [end, c, kind] = strips[i]; for (; z0 < end; ) { const z1 = Math.min(end, z0 + 5), r = cut(z0, z1); if (r.length > 2) { const v = r.map(([x, z]) => new THREE.Vector2(x, z)); for (const f of THREE.ShapeUtils.triangulateShape(v, [])) m.face(f.map((k) => [r[k][0], h(...r[k]) - 0.05, r[k][1]]), C(c), kind === 1 ? METAL : [STYLE.roof, 0, 0.2]); } z0 = z1; } }
  { const f = near(m); for (const z of [999, 1033, 1074]) { const r = cut(z - 0.6, z + 0.6); if (r.length < 3) continue; const xs = r.map((p) => p[0]), x0 = Math.min(...xs) + 1, x1 = Math.max(...xs) - 1; if (x1 - x0 > 2) railing(f, [x0, h(x0, z), z], [x1, h(x1, z), z], 1.1); } }
  // Machines behind the round north end.
  for (const [x, z, l] of [[46, 948, 2.2], [51, 952, 1.6], [44, 954, 1.4]]) box(m, x, z, 0.8, 0.6, l, 1.3, h(x, z) - 0.2, h(x, z) + 2.4, C('#a9a69c'), 0.3, STYLE.metal);
  const east = sidesOf(ring).filter((s) => s.len > 12).sort((p, q) => q.at(q.len / 2, 0, 0)[0] - p.at(p.len / 2, 0, 0)[0])[0]; if (east) { const p = east.at(east.len / 2, 1.5, 0); portal(m, east, east.len / 2, 5, t.ground(p[0], p[2]), C('#4c3d28')); }
}

/** The first of the blocks of flats on the shore: white frames round every window, balconies of glass at the corners, two storeys drawn back on top under a broad brim. */
export function seaside(m: Mesher, b: Building, t: Terrain) {
  const ring = clockwise(b.p as P2[]), [low, high] = footOf(ring, ground(t)), y0 = low + Math.min(1, high - low), F = 3.15, floors = 13, top = y0 + 4.2 + F * floors, white = C('#cfcec8'), grey = C('#55595b'), all = sidesOf(ring);
  for (const s of all) beam(m, s, 0, s.len, -0.3, 0, low - 2, y0 + 0.4, C('#5b5853'), CAST);
  for (const s of all) curtain(m, s, y0 + 0.4, y0 + 4.2, C('#5a6d72'), 2.2, 3.8, 0.15);
  all.forEach((s, i) => {
    if (s.len < 2) return; const n = Math.max(2, Math.round(s.len / 3.3)), w = s.len / n;
    curtain(m, s, y0 + 4.2, top, C('#64767c'), w / 2, F, 0.3 + i * 0.13, -0.3);
    for (let k = 0; k <= n; k++) beam(m, s, Math.max(0, k * w - 0.34), Math.min(s.len, k * w + 0.34), -0.35, 0.02, y0 + 4.2, top, white, CAST);
    for (let f = 0; f <= floors; f++) beam(m, s, 0, s.len, -0.35, 0.03, y0 + 4.2 + f * F - 0.28, y0 + 4.2 + f * F + 0.2, white, CAST);
    // Balconies at the ends of each side, one before every room there.
    for (let f = 0; f < floors; f++) for (const [u0, u1] of [[0, w], [s.len - w, s.len]]) { if ((i + (u0 ? 1 : 0)) % 2) continue; const y = y0 + 4.2 + f * F; beam(m, s, u0, u1, 0, 1.25, y - 0.16, y + 0.03, C('#bdbbb4'), FLAT); beam(m, s, u0, u1, 1.18, 1.22, y + 0.03, y + 1.1, C('#6f8488'), METAL); for (const u of [u0, u1 - 0.04]) beam(m, s, u, u + 0.04, 0, 1.2, y + 0.03, y + 1.1, C('#6f8488'), METAL); }
  });
  cap(m, ring, top + 0.1, C('#8d8a83'));
  const c = ring.reduce(([a, d], [x, z]) => [a + x / ring.length, d + z / ring.length], [0, 0]) as P2, shrink = (k: number): P2[] => ring.map(([x, z]) => [c[0] + (x - c[0]) * k, c[1] + (z - c[1]) * k]);
  const inner = shrink(0.86), brim = shrink(0.99), lid = top + 6.6; for (const s of sidesOf(inner)) { curtain(m, s, top, lid, C('#5f7278'), 1.6, 3.3, 0.7); for (const u of [0, s.len / 2, s.len]) beam(m, s, u - 0.3, u + 0.3, -0.1, 0.1, top, lid, C('#8a5638'), [STYLE.plain, TEXTURE.wood, 0.3]); }
  for (const s of all) beam(m, s, 0.1, s.len - 0.1, -0.12, -0.08, top, top + 1.15, C('#7f9498'), METAL);
  for (const y of [top + 3.3, lid]) { cap(m, brim, y - 0.05, grey, STYLE.metal, false); cap(m, brim, y + 0.35, C('#55575a')); for (const s of sidesOf(brim)) beam(m, s, 0, s.len, -0.1, 0, y - 0.05, y + 0.35, grey, METAL); } ledge(m, inner, 0.05, lid, lid + 0.3, grey, STYLE.metal);
  const e = all.reduce((p, q) => (q.len > p.len ? q : p)), g = e.at(e.len / 2, 1.5, 0); portal(m, e, e.len / 2, 3.2, t.ground(g[0], g[2]));
  glass(near(m), e, e.len / 2 + 3, e.len / 2 + 6, y0 + 0.8, y0 + 3.6, 0.03, 1.5, 2.8, 0.6); flatRoof(m, shrink(0.3), lid + 1.8, grey, 0.2); for (const s of sidesOf(shrink(0.3))) beam(m, s, 0, s.len, -0.1, 0, lid, lid + 1.8, C('#7d8183'), METAL);
}
