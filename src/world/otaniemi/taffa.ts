// Urdsgjallar at Otakaari 22, the house of Teknologföreningen (Kurt Moberg, 1966), known by its restaurant Täffä: raw concrete cast in upright boards, no right angle in it, bent like a horn with its mouth over the
// door. Outline and heights are the city's (`measured.ts`); everything else was read from the owner's two photographs and the facade pictures of Espoo's city model.
import type { Mesher } from '../buildings';
import type { Building } from '../data';
import { dressed } from '../keilaniemi/offices';
import { column } from '../keilaniemi/parts';
import { flagpole } from '../kit';
import { joints, near } from '../north/masses';
import { beam, C, cap, chance, clockwise, flight, METAL, type P2, pane, railing, side, sign } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';
import { entrances, frontsOf } from '../entrances';
import type { Part } from '../keilaniemi/measured';
import { MEASURED } from './measured';

const CAST = [STYLE.plain, TEXTURE.cast, 0.55], WOOD = [STYLE.plain, TEXTURE.wood, 0.3], RAW = C('#8c877e'), PIER = C('#97928a'), PATCH = C('#aca79e'), SEAM = C('#575248'), COPING = C('#b9bbb8'), GREEN = C('#4f5527'), LEAF = C('#66755a'), DARK = C('#3b4045');
/** Top of the high part, of the low part with its terrace, and the level at which the concrete was poured in two lifts. */
const TOP = 19.11, LOW = 15.19, LIFT = 14.75;
/** Foot of the piers by the door, left and right as one goes in, and the point of the canopy. */
const LEFT: P2 = [303, -501.01], RIGHT: P2 = [304.83, -498.42], TIP: [P2, P2] = [[301.28, -498.45], [301.74, -497.69]], ROOM: P2 = [309, -503.5];
/** The stair to the terrace: foot, top, width, steps. The same flight is in `TERRACES` in tools/map/otaniemi.py, with the outline of the terrace and its rails. */
export const STAIR: [P2, P2, number, number] = [[324.6, -499.6], [330.45, -504.9], 1.5, 20];

/** Slots with windows in them: a point on the wall, width, and its panes as metres below the top (from, to); what is left is green board. */
const SLOTS: [number, number, number, [number, number][]][] = [
  [323.35, -509.74, 0.75, [[0.95, 2.7], [4.5, 5.9]]], [325.8, -510.5, 0.8, [[0.95, 2.7], [4.4, 5.9]]], [327.2, -510.94, 1.15, [[0.95, 2.7], [4.4, 5.2]]],
  [321.2, -518.46, 1.7, [[0.5, 2.9], [4.3, 5.7]]], [327.2, -521.6, 1.1, [[0.9, 2.7], [4.4, 5.9]]], [317.8, -517.54, 0.7, [[0.9, 2.7]]], [357.3, -518.66, 1.3, [[0.6, 2.4], [3.2, 5.2], [7.4, 9.0]]],
  [348.3, -513.2, 0.6, [[2.4, 4.0], [4.4, 5.9]]], [342.45, -512.06, 0.4, [[2.4, 4.0], [4.4, 5.9]]], [336.4, -510.64, 1.0, [[1.4, 2.6]]], [333.4, -511.4, 2.4, [[1.2, 2.7]]], [329.8, -511.75, 2.2, [[1.2, 2.6]]],
];

/** Along the stair from its foot and across it, as a place. */
const onStair = (along: number, across: number): P2 => { const [a, b] = STAIR, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l; return [a[0] + ux * along - uz * across, a[1] + uz * along + ux * across]; };

/** The measured roof has a notch at the head of the stair that is narrower than the stair: its edge and coping would lie across the top steps. The notch gets the width of the stair with its cheeks, which close it. */
function openHead(parts: Part[]): Part[] {
  const [a, b] = STAIR, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
  const inHead = (x: number, z: number) => { const s = (x - a[0]) * ux + (z - a[1]) * uz, o = Math.abs((z - a[1]) * ux - (x - a[0]) * uz); return s > l - 1.3 && s < l + 0.1 && o < 1; };
  return parts.map((p) => {
    const ring = p.r[0], first = ring.findIndex(([x, z], i) => inHead(x, z) && !inHead(ring[(i + ring.length - 1) % ring.length][0], ring[(i + ring.length - 1) % ring.length][1])); if (first < 0) return p;
    const from = [...ring.slice(first), ...ring.slice(0, first)], rest = from.filter(([x, z]) => !inHead(x, z)), y = ring[first][2], [x0, z0] = from[0], left = (z0 - a[1]) * ux - (x0 - a[0]) * uz < 0;
    const head = [onStair(l, -0.95), onStair(l, 0.93), onStair(l - 0.95, 0.93)].map(([x, z]) => [x, z, y]);
    return { ...p, r: [[...(left ? head : head.reverse()), ...rest], ...p.r.slice(1)], w: p.w.filter((w) => !(inHead(w[0], w[1]) && inHead(w[3], w[4]))) };
  });
}

export function taffa(m: Mesher, _b: Building, t: Terrain) {
  const f = near(m), parts = openHead(MEASURED.Urdsgjallar), high = parts.filter((p) => p.r[0][0][2] > TOP + 0.6);
  // Roofs of felt behind a broad pale coping; the boxes for machines on them are of white sheet.
  dressed(m, t, parts.map((p) => ({ ...p, w: [] })), { wall: '#8d8679', glass: '#56666b', blind: true, roof: '#7c7a74' });
  dressed(m, t, high.map((p) => ({ ...p, r: [[]] })), { wall: '#d3d5d3', tex: TEXTURE.metal, glass: '#56666b', blind: true, rim: '#c6c9c8', up: 0.12 });
  for (const p of parts) if (!high.includes(p)) for (const [x0, z0, a, x1, z1, , on] of p.w) {
    const len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.05) continue;
    const mid: P2 = [(x0 + x1) / 2, (z0 + z1) / 2], s = side([x0, z0], [x1, z1], [mid[0] + (z0 - z1) / len, mid[1] + (x1 - x0) / len]), y0 = on ?? Math.min(t.ground(x0, z0), t.ground(x1, z1)) - 1.2;
    if (Math.hypot(mid[0] - (LEFT[0] + RIGHT[0]) / 2, mid[1] - (LEFT[1] + RIGHT[1]) / 2) < 0.3) continue; // the door
    pane(m, s, 0, len, y0, a, 0, RAW.clone().multiplyScalar(0.93 + 0.14 * chance(mid[0], 3)), [STYLE.plain, TEXTURE.cast, 0.05 + 0.9 * chance(mid[0], 9)]); joints(m, s, y0, a, 1.16, [LIFT], SEAM);
    beam(m, s, -0.03, len + 0.03, -0.42, 0.05, a - 0.02, a + 0.12, COPING, METAL);
    // Paler places where the concrete was mended.
    const foot = on ?? y0 + 1.6; for (let k = 0; k < len / 4 && len > 1.5; k++) { const u = chance(mid[0] + k, 5) * (len - 0.7), y = foot + chance(mid[1] + k, 7) * (a - foot - 0.8); pane(f, s, u, u + 0.25 + 0.35 * chance(k, mid[0]), y, y + 0.2 + 0.4 * chance(k, mid[1]), 0.004, PATCH, CAST); }
    for (const [x, z, wide, rows] of SLOTS) {
      const [ax, , az] = s.at(0, 0, 0), u = (x - ax) * s.dx + (z - az) * s.dz, off = Math.abs((x - ax) * s.dz - (z - az) * s.dx); if (off > 0.25 || u < 0 || u > len) continue;
      const u0 = Math.max(0.05, u - wide / 2), u1 = Math.min(len - 0.05, u + wide / 2), y1 = TOP - rows[0][0] + 0.12, bottom = Math.max(TOP - rows[rows.length - 1][1] - 0.3, on ?? y0 + 1.3); if (y1 - bottom < 0.5) continue;
      pane(m, s, u0, u1, bottom, y1, 0.012, LEAF, WOOD);
      for (const [d0, d1] of rows) if (TOP - d1 > bottom - 0.01) { pane(m, s, u0 + 0.07, u1 - 0.07, TOP - d1, TOP - d0, 0.03, C('#4d5d62'), [STYLE.glazed, 3, chance(x, 1)], u1 - u0 > 1.4 ? 0.8 : 0, d1 - d0); for (const y of [TOP - d1 - 0.05, TOP - d0]) beam(f, s, u0, u1, 0, 0.05, y, y + 0.06, C('#5f7550'), METAL); }
    }
  }
  entrances(m, t, frontsOf(parts, 0.02).filter(({ s }) => { const [x, , z] = s.at(s.len / 2, 0, 0); return x > 332 && z < -508; })); // the main door is in the prow, the low part has its gate, and a stair leads up to the terrace
  prow(m, f, t); letters(m); terrace(m, f, t);
  // Chimney and ducts on the roof.
  column(m, 334.9, -516.4, 0.32, TOP, TOP + 3.4, C('#c9ccca'), 10); column(m, 336, -517.6, 0.24, TOP, TOP + 1.9, C('#b4b8b7'), 8); beam(m, side([343, -517.2], [351.5, -519.6], [347, -521]), 0, 8.8, -0.7, 0, TOP + 0.05, TOP + 0.65, C('#b9bdbd'), METAL);
  flagpole(m, 331.2, -494.2, t.ground(331.2, -494.2), 10.5);
}

/** The mouth of the horn: two piers, a tall window over the door, and the concrete canopy that runs out to a point above them. */
function prow(m: Mesher, f: Mesher, t: Terrain) {
  const door = side(LEFT, RIGHT, ROOM), L = door.len, y = Math.min(t.ground(...LEFT), t.ground(...RIGHT)), top = TOP + 0.45, P = 0.5, back = -0.75;
  for (const [u0, u1] of [[-0.06, P], [L - P, L + 0.06]]) { beam(m, door, u0, u1, -1.4, 0.32, y - 1.2, top, PIER, CAST); beam(m, door, u0 - 0.03, u1 + 0.03, -1.4, 0.36, top, top + 0.1, COPING, METAL); for (const h of [y + 3.4, y + 5.8]) beam(f, door, u0 - 0.004, u1 + 0.004, 0.3, 0.325, h, h + 0.025, SEAM, CAST); }
  const a = P, b = L - P, sill = y + 3.05, head = y + 7.05;
  pane(m, door, a, b, y - 0.5, head, back, DARK, METAL); pane(m, door, a, b, sill, head - 0.45, back + 0.03, C('#46565e'), [STYLE.glazed, 3, 0.35], (b - a) / 3, 3.6); pane(m, door, a, b, head - 0.5, head, back + 0.05, C('#2b2c26'), WOOD);
  for (let k = 0; k <= 3; k++) { const u = Math.min(b - 0.11, a + ((b - a) * k) / 3 - (k ? 0.055 : 0)); beam(m, door, u, u + 0.11, back, back + 0.2, sill, head - 0.4, GREEN, WOOD); }
  beam(m, door, a, b, back, back + 0.14, sill - 0.09, sill, GREEN, WOOD);
  // The sign of the restaurant, and the grey doors with their pale plate.
  beam(m, door, a, b, back, 0.1, y + 2.5, y + 2.95, C('#e8e7e2'), METAL); const q = door.at(a + 0.1, 0.115, y + 2.58), w = (b - a - 0.2) / 10; [...'RESTAURANT'].forEach((ch, i) => sign(f, ch, q[0] + door.dx * w * i, q[1], q[2] + door.dz * w * i, door.dx, door.dz, i ? 0.2 : 0.27, C('#9d1f2c')));
  const [u0, u1] = [a + 0.35, b - 0.32]; beam(m, door, a, b, back, back + 0.06, y - 0.2, y + 2.4, C('#4a4f55'), METAL); beam(m, door, u0, u1, back + 0.06, back + 0.1, y + 0.05, y + 2.2, C('#666c73'), METAL); beam(f, door, u0 + 0.05, u1 - 0.05, back + 0.1, back + 0.115, y + 0.1, y + 0.5, C('#a9adae'), METAL); beam(f, door, u0 + 0.1, u0 + 0.14, back + 0.14, back + 0.18, y + 0.8, y + 1.7, C('#2c2f31'), METAL);
  beam(f, door, L - P - 0.05, L - P + 0.25, 0.32, 0.55, y + 2.6, y + 2.8, C('#25282a'), METAL);
  for (const [u, h, c] of [[0.02, 2.35, '#23272a'], [0.27, 2.6, '#cdbb7a'], [0.27, 2.36, '#d9d9d3']] as [number, number, string][]) beam(f, door, u, u + 0.21, 0.32, 0.345, y + h, y + h + 0.2, C(c), METAL);
  // The canopy: deep where it leaves the piers, thin at its tip; its underside climbs outwards, with a dark opening in it. Seen from both sides.
  const both = (v: number[][], c = PIER, style = CAST) => m.sheet(v, c, style);
  const l = door.at(a - 0.04, -0.9, 0), r = door.at(b + 0.04, -0.9, 0), up = TOP + 0.95, at = (x: number, z: number, h: number) => [x, h, z], [p, e] = TIP;
  const T = [at(l[0], l[2], top), at(r[0], r[2], top), at(...e, up), at(...p, up)], U = [at(l[0], l[2], head), at(r[0], r[2], head), at(...e, up - 0.32), at(...p, up - 0.32)];
  { const wide = Math.hypot(U[1][0] - U[0][0], U[1][2] - U[0][2]), out = Math.hypot(U[3][0] - U[0][0], U[3][2] - U[0][2]), w = [[0, 0], [wide, 0], [wide * 0.75, out], [wide * 0.25, out]]; m.sheet(U, C('#8a7f70'), CAST, w); } m.face(T, C('#7c7a74'), [STYLE.roof, 0, 0.2]); both([U[0], T[0], T[3], U[3]]); both([U[1], T[1], T[2], U[2]]); both([U[2], T[2], T[3], U[3]]);
  // Its pale coping follows the three free edges.
  for (const [i, j] of [[0, 3], [3, 2], [2, 1]]) { const lift = (v: number[], h: number) => [v[0], v[1] + h, v[2]], mid = [302.9, top, -499.2], inner = (v: number[]) => { const d = Math.hypot(mid[0] - v[0], mid[2] - v[2]) || 1; return [v[0] + ((mid[0] - v[0]) / d) * 0.35, v[1] + 0.1, v[2] + ((mid[2] - v[2]) / d) * 0.35]; }; both([lift(T[i], -0.06), lift(T[i], 0.1), lift(T[j], 0.1), lift(T[j], -0.06)], COPING, METAL); both([lift(T[i], 0.1), lift(T[j], 0.1), inner(T[j]), inner(T[i])], COPING, METAL); }
  const mix = (i: number, j: number) => [0, 1, 2].map((k) => { const v = U[0][k] + (U[3][k] - U[0][k]) * j, o = U[1][k] + (U[2][k] - U[1][k]) * j; return v + (o - v) * i - (k === 1 ? 0.02 : 0); });
  both([mix(0.32, 0.72), mix(0.72, 0.72), mix(0.72, 0.84), mix(0.32, 0.84)], C('#161514')); for (const i of [0.34, 0.67]) both([mix(i, 0.02), mix(i + 0.012, 0.02), mix(i + 0.012, 0.98), mix(i, 0.98)], SEAM);
}

/** T and F in blue, joined, set off from the wall towards the street. */
function letters(m: Mesher) {
  const s = side([305.89, -505.11], [309.47, -510.47], ROOM), north = Math.hypot(s.at(0, 0, 0)[0] - 309.47, s.at(0, 0, 0)[2] + 510.47) < 0.1, u = s.len * (north ? 0.54 : 0.06), blue = C('#1f58a8'), b = (u0: number, u1: number, y0: number, y1: number) => beam(m, s, u + u0, u + u1, 0.12, 0.42, 16.85 + y0, 16.85 + y1, blue, METAL);
  b(0, 1.3, 1.2, 1.7); b(0.42, 0.9, 0, 1.2); b(1.42, 1.9, 0, 1.7); b(1.9, 2.55, 1.25, 1.7); b(1.9, 2.4, 0.55, 0.95);
  for (const v of [0.6, 1.6]) beam(m, s, u + v, u + v + 0.06, 0, 0.13, 17.6, 17.66, C('#23272a'), METAL);
}

/** The low part: stair and rail up to the terrace on its roof, a dark gate, small high windows, boxes with herbs along its foot. */
function terrace(m: Mesher, f: Mesher, t: Terrain) {
  const long = side([340.71, -493], [330.28, -503.67], [342, -503]), L = long.len, y = (u: number) => { const p = long.at(u, 0.6, 0); return t.ground(p[0], p[2]); }, far = Math.hypot(long.at(0, 0, 0)[0] - 340.71, long.at(0, 0, 0)[2] + 493) < 0.1;
  /** From one distance to another, both measured from the far end. */
  const span = (d0: number, d1: number): [number, number] => (far ? [d0, d1] : [L - d1, L - d0]);
  { const [u0, u1] = span(3.2, 4.7), g = y((u0 + u1) / 2); beam(m, long, u0, u1, 0, 0.05, g - 0.3, g + 2.3, C('#2e2b28'), WOOD); }
  for (const d of [2.2, 5.6, 9.5]) { beam(f, long, ...span(d, d + 0.7), 0, 0.03, LOW - 0.95, LOW - 0.35, C('#8c9690'), METAL); pane(m, long, ...span(d + 0.06, d + 0.64), LOW - 0.9, LOW - 0.4, 0.04, C('#4d5d62'), [STYLE.glazed, 3, 0.4], 0.35, 0.5); }
  for (const d of [1.1, 6.6, 8.6, 10.6, 12.6]) { const [u0, u1] = span(d, d + 1.25), g = y((u0 + u1) / 2); beam(m, long, u0, u1, 0.5, 1.3, g - 0.1, g + 0.5, C('#6d5a45'), WOOD); beam(f, long, u0 + 0.06, u1 - 0.06, 0.56, 1.24, g + 0.5, g + 0.62, C('#4f6335')); }
  // The stair with cheeks of concrete and pale rails on both sides.
  const [a, b, w, n] = STAIR, g = t.ground(...a), l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; flight(m, { a: [...a, g], b: [...b, LOW + 0.02], w, n }, [], C('#8f897d'));
  for (const o of [-1, 1]) {
    const c = o * (w / 2 + 0.1), on = (p: P2, e: number, h: number) => [p[0] + nx * (c + e), h, p[1] + nz * (c + e)];
    const end = o > 0 ? 1 - 0.85 / l : 1; // on the right the rail of the terrace takes over
    railing(m, on(a, 0, g + 0.35), on([a[0] + (b[0] - a[0]) * end, a[1] + (b[1] - a[1]) * end], 0, g + (LOW - g) * end + 0.35), 0.75);
    for (const e of [-0.08, 0.08]) { const v = [on(a, e, g - 0.6), on(a, e, g + 0.35), on(b, e, LOW + 0.35), on(b, e, LOW - 0.6)]; m.face(e < 0 ? v : v.reverse(), PIER, CAST, false); }
    for (const [p, y, k] of [[a, g, 1], [b, LOW, -1]] as [P2, number, number][]) { const v = [on(p, -0.08, y - 0.6), on(p, 0.08, y - 0.6), on(p, 0.08, y + 0.35), on(p, -0.08, y + 0.35)]; m.face(k > 0 ? v.reverse() : v, PIER, CAST, false); }
    m.face([on(a, 0.08, g + 0.35), on(b, 0.08, LOW + 0.35), on(b, -0.08, LOW + 0.35), on(a, -0.08, g + 0.35)], COPING, METAL);
  }
  // Tables and benches up on the terrace; its rail is in the map.
  const board = C('#8a7862'); for (const [x, z] of [[333.5, -503], [335.4, -501.2], [337.4, -499], [338.2, -506.8], [336.6, -508.6], [347, -497.6]] as P2[]) { const s = side([x - 0.8, z], [x + 0.8, z], [x, z - 1]); beam(f, s, 0, 1.6, -0.4, 0.4, LOW + 0.68, LOW + 0.74, board, WOOD); for (const o of [-0.85, 0.6]) beam(f, s, 0, 1.6, o, o + 0.26, LOW + 0.4, LOW + 0.45, board, WOOD); for (const u of [0.2, 1.3]) beam(f, s, u, u + 0.08, -0.7, 0.7, LOW, LOW + 0.68, C('#5d5344'), WOOD); }
  cap(f, clockwise([[333, -508.6], [335.2, -509.6], [336, -507.6], [333.8, -506.8]]), LOW + 0.02, C('#908b82'), STYLE.plain);
}
