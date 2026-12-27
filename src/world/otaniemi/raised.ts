// Two parts of houses that hang over a way, drawn from their underside up: the glazed bridge at Maarintie and the wing of the hotel. The same places are `PASSAGES` in tools/map/otaniemi.py, which opens the way below.
import type { Mesher } from '../buildings';
import type { Part } from '../keilaniemi/measured';
import { column } from '../keilaniemi/parts';
import { near } from '../north/masses';
import { beam, C, cap, clockwise, METAL, type P2, pane, side } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';

const topOf = (p: Part) => p.r[0][0][2];
/** The bridge of glass between two houses at Maarintie: its two sides, roof and underside. */
const GLASS = { top: 10.38, under: 6.85, sides: [[[-379.9, -622.86], [-366.9, -620.45]], [[-380.4, -620.91], [-367.3, -618.49]]] as [P2, P2][] };
/** The bridge ends in a niche of the house. The survey has only its roof there, so the wall below is given here. */
const NICHE: Part = { r: [[[-379.42, -623.12, 10.38], [-380.38, -620.4, 10.38], [-384.41, -621.15, 10.38], [-383.72, -624.01, 10.38]]], w: [[-379.42, -623.12, 10.38, -380.38, -620.4, 10.38]] };
function glassBridge(m: Mesher) {
  const f = near(m), { top, under, sides: [a, b] } = GLASS, mid: P2 = [-373.6, -620.7], ring: P2[] = [a[0], a[1], b[1], b[0]], white = C('#dadcd9');
  cap(m, clockwise(ring), top, C('#8d8f8c')); cap(m, clockwise(ring), under, C('#c9cbc8'), STYLE.plain, false); cap(m, clockwise(ring), under + 0.45, C('#77746e'), STYLE.plain);
  for (const [p, q] of [a, b]) {
    const s = side(p, q, mid), n = 7; beam(m, s, 0, s.len, -0.15, 0.05, under, under + 0.5, white, METAL); beam(m, s, 0, s.len, -0.15, 0.05, top - 0.4, top + 0.1, white, METAL);
    pane(m, s, 0, s.len, under + 0.5, top - 0.4, -0.05, C('#8fa3a6'), [STYLE.glazed, 3, 0.35], s.len / n, 2.6);
    for (let k = 0; k <= n; k++) { const u = Math.min(s.len - 0.05, Math.max(0.05, (s.len * k) / n)); beam(f, s, u - 0.05, u + 0.05, -0.05, 0.04, under + 0.5, top - 0.4, C('#8b9092'), METAL); }
  }
}

/** The wing of the hotel: from where it stands on posts, its roof, its underside, and the outline of its floor. */
const WING = { x: 537, top: 14.73, under: 5.1, floor: [[537, -260.04], [576.32, -260.94], [576.12, -270.04], [572.95, -270.0], [572.81, -278.1], [537, -277.04]] as P2[] };
/** Its round posts, clear of the drive (x 543 to 554). */
export const LEGS: P2[] = [[540.6, -262.2], [540.8, -269], [541, -275.2], [556.8, -262.6], [557, -269], [557.1, -275.6], [565, -262.7], [565.2, -269.2], [565.3, -275.8], [574.6, -262.9], [574.3, -268.6], [571.2, -275.9]];
function wing(m: Mesher, t: Terrain) {
  const { x, under, floor } = WING, z: P2 = [-277.04, -260.04], s = side([x, z[0]], [x, z[1]], [x - 3, -268]), foot = t.ground(x + 1, -268), f = near(m);
  cap(m, clockwise(floor), under, C('#d2d3ce'), STYLE.plain, false);
  // The lobby behind glass closes the space beneath towards the older house.
  pane(m, s, 0, s.len, foot - 1, under, 0, C('#5b6c72'), [STYLE.glazed, 3, 0.3], 1.7, 3.2); beam(m, s, 0, s.len, 0, 0.06, foot - 1, foot + 0.3, C('#5a5d5b'), METAL);
  for (let u = 0; u <= s.len; u += s.len / 10) beam(m, s, Math.max(0, u - 0.05), Math.min(s.len, u + 0.05), 0, 0.08, foot, under, C('#3b3f40'), METAL);
  for (const [a, b] of LEGS) column(m, a, b, 0.24, t.ground(a, b) - 0.6, under, C('#c4c3bc'), 14, [STYLE.plain, TEXTURE.concrete, 0.3]);
  // Lamps let into the ceiling.
  for (let a = 544; a < 574; a += 5) for (const b of [-265.5, -272.5]) if (a < 571 || b > -270) cap(f, clockwise([[a - 0.15, b - 0.15], [a + 0.15, b - 0.15], [a + 0.15, b + 0.15], [a - 0.15, b + 0.15]]), under - 0.01, C('#efe6cc'), STYLE.plain, false);
}

/** Takes the hanging parts out of a building's measured walls and draws what is beneath and between; the walls above go on being dressed as before. */
export function raised(m: Mesher, t: Terrain, name: string, parts: Part[]): Part[] {
  if (name === 'TUAS-talo') { glassBridge(m); return [...parts.filter((p) => Math.abs(topOf(p) - GLASS.top) > 0.02), NICHE]; }
  if (name !== 'Radisson Otaniemi') return parts;
  wing(m, t); const on = WING.under + 0.6;
  return parts.map((p) => (Math.abs(topOf(p) - WING.top) > 0.02 ? p : { ...p, w: p.w.flatMap((w): Part['w'] => {
    const [x0, z0, a, x1, z1, b, foot] = w; if (foot != null || Math.max(x0, x1) <= WING.x) return [w];
    if (Math.min(x0, x1) >= WING.x) return [[x0, z0, a, x1, z1, b, on]];
    const k = (WING.x - x0) / (x1 - x0), z = z0 + (z1 - z0) * k, h = a + (b - a) * k, first = [x0, z0, a, WING.x, z, h], last = [WING.x, z, h, x1, z1, b];
    return (x0 < WING.x ? [first, [...last, on]] : [[...first, on], last]) as Part['w'];
  }) }));
}
