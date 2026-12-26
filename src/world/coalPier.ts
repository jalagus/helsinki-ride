// The unloading pier of the old coal harbour in Ruoholahti: belts along the quay, two hoppers on legs, and a closed gallery that climbs over the water to a building with eight sides.
// Plan measured from the city's aerial photo of 2024 at 5 cm; heights are estimates from the shadows, as the survey only has the ground.
import type { Mesher } from './buildings';
import { beam, C, cap, clockwise, FLAT, grow, METAL, type P2, side, sidesOf, STEEL, walls } from './shapes';
import { STYLE, TEXTURE } from './styles';
import type { Terrain } from './terrain';

const ALONG: P2 = [0.8965, -0.443], HOUSE: P2 = [1424, -311.2], BINS: P2[] = [[1446.6, -322], [1458.8, -328.9]], OCTAGON: P2 = [1459.2, -354.6], GALLERY: [P2, P2] = [[1427, -315.8], [1455, -348.2]];
const square = ([x, z]: P2, a: number, b: number): P2[] => clockwise(([[-a, -b], [a, -b], [a, b], [-a, b]] as P2[]).map(([u, v]) => [x + ALONG[0] * u - ALONG[1] * v, z + ALONG[1] * u + ALONG[0] * v]));
/** Its outline as in the map, `o` metres wider all round. */
const eight = (o: number): P2[] => grow(clockwise([[1457.7, -347], [1452.6, -351.3], [1452.3, -356.2], [1455.6, -361.2], [1461.6, -361.8], [1465.9, -358.6], [1466.8, -352.5], [1463.7, -347.9]]), o);

/** What stops people on the pier. */
export const PIER_LINES: P2[][] = [square(HOUSE, 3.6, 3.3), ...BINS.map((b) => square(b, 3.7, 3.7))].map((r) => [...r, r[0]]);

export function coalPier(m: Mesher, t: Terrain) {
  const y = t.ground(...HOUSE), sheet = C('#c9bfa2'), pale = C('#b9b19a'), rust = C('#6b4a38'), dark = C('#2c2f30'), belt = C('#3a3a39');
  // The house the belts run into.
  const house = square(HOUSE, 3.4, 3.1); walls(m, house, y - 0.5, y + 8.4, pale, STYLE.plain, TEXTURE.metal); cap(m, square(HOUSE, 3.6, 3.3), y + 8.4, sheet, STYLE.sheet);
  for (const s of sidesOf(house)) { beam(m, s, -0.2, s.len + 0.2, 0, 0.2, y + 8.15, y + 8.45, dark, METAL); beam(m, s, s.len / 2 - 0.9, s.len / 2 + 0.9, 0, 0.03, y + 5.6, y + 6.8, dark, METAL); }
  // Hoppers, open above, with a grating.
  for (const b of BINS) {
    const g = t.ground(...b), rim = square(b, 3.6, 3.6), foot = square(b, 1.1, 1.1), top = g + 7.2, mid = g + 5.4;
    for (const s of sidesOf(rim)) { beam(m, s, 0, s.len, -0.25, 0, mid, top, sheet, [STYLE.sheet, 0, 0.3]); beam(m, s, -0.12, s.len + 0.12, -0.3, 0.12, top, top + 0.14, C('#dcdacf'), METAL); beam(m, s, 0, 0.3, -0.3, 0, g - 0.2, mid, STEEL, METAL); beam(m, s, 0, s.len, -0.25, -0.05, g + 2.4, g + 2.6, STEEL, METAL); }
    rim.forEach((p, i) => { const q = rim[(i + 1) % 4], a = foot[i], c = foot[(i + 1) % 4]; m.face([[a[0], g + 2.9, a[1]], [c[0], g + 2.9, c[1]], [q[0], mid, q[1]], [p[0], mid, p[1]]], rust, [STYLE.metal, 0, 0.5], true); });
    const s = sidesOf(rim)[0]; for (let k = 0; k < 13; k++) beam(m, s, 0.2 + k * 0.56, 0.3 + k * 0.56, -7, -0.2, top - 0.35, top - 0.2, dark, METAL); cap(m, square(b, 3.4, 3.4), top - 0.9, C('#151617'), STYLE.plain);
  }
  // Two belts on low trestles, from the house to the root of the pier.
  const from: P2 = [HOUSE[0] + ALONG[0] * 4, HOUSE[1] + ALONG[1] * 4 + 0.6], to: P2 = [from[0] + ALONG[0] * 72, from[1] + ALONG[1] * 72], line = side(from, to, [from[0] - 40, from[1] - 40]);
  for (const o of [1.4, 3.0]) {
    beam(m, line, 0, line.len, o - 0.45, o + 0.45, y + 1.15, y + 1.22, belt, FLAT); for (const e of [-0.55, 0.45]) beam(m, line, 0, line.len, o + e, o + e + 0.1, y + 0.95, y + 1.3, STEEL, METAL);
    for (let u = 0.5; u < line.len; u += 3) { const p = line.at(u, o, 0), g = t.ground(p[0], p[2]); beam(m, line, u, u + 0.1, o - 0.55, o - 0.45, g - 0.1, y + 1, STEEL, METAL); beam(m, line, u, u + 0.1, o + 0.45, o + 0.55, g - 0.1, y + 1, STEEL, METAL); }
  }
  // The gallery: a closed box that climbs from the house to the eight-sided building, on two trestles.
  const [a, b] = GALLERY, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, h = (u: number) => y + 5.2 - (1.6 * u) / L, at = (u: number, v: number, up: number) => [a[0] + ux * u - uz * v, h(u) + up, a[1] + uz * u + ux * v];
  for (let k = 0; k < 14; k++) {
    const u0 = (L * k) / 14, u1 = (L * (k + 1)) / 14, w = 1.55, c = k % 2 ? sheet : sheet.clone().multiplyScalar(0.965), skin = [STYLE.sheet, 0, 0.3];
    for (const f of [-1, 1]) { const q = [at(u0, w * f, 0), at(u1, w * f, 0), at(u1, w * f, 2.5), at(u0, w * f, 2.5)]; m.face(f > 0 ? q.reverse() : q, c, skin, true); const r = [at(u0, w * f * 1.06, 2.5), at(u1, w * f * 1.06, 2.5), at(u1, 0, 2.85), at(u0, 0, 2.85)]; m.face(f > 0 ? r.reverse() : r, c, skin, true); }
    m.face([at(u0, -w, 0), at(u0, w, 0), at(u1, w, 0), at(u1, -w, 0)], dark, FLAT, true);
    if (k % 3 === 1) for (const f of [-1, 1]) { const q = [at(u0 + 0.7, w * f + 0.02 * f, 1.2), at(u0 + 1.7, w * f + 0.02 * f, 1.2), at(u0 + 1.7, w * f + 0.02 * f, 1.9), at(u0 + 0.7, w * f + 0.02 * f, 1.9)]; m.face(f > 0 ? q.reverse() : q, C('#1f2426'), METAL, true); }
  }
  for (const u of [L * 0.3, L * 0.78]) for (const f of [-1, 1]) { const top = at(u, 1.4 * f, 0), foot = at(u, 2.1 * f, 0); beam(m, side([foot[0], foot[2]], [foot[0] + ux * 0.35, foot[2] + uz * 0.35], [a[0], a[1]]), 0, 0.35, -0.18, 0.18, -2.5, top[1], STEEL, METAL); }
  // The building it ends at: clad in sheet over the brick the register gives, under a low roof with a machine house on top.
  const g = t.ground(OCTAGON[0] - 6, OCTAGON[1]), wall = eight(0.55), eave = eight(1), high = g + 5.3; walls(m, wall, g - 1, high, pale, STYLE.plain, TEXTURE.metal); cap(m, eave, high, dark, STYLE.plain, false);
  eave.forEach((p, i) => { const q = eave[(i + 1) % 8]; m.face([[p[0], high, p[1]], [q[0], high, q[1]], [q[0], high + 0.25, q[1]], [p[0], high + 0.25, p[1]]], dark, METAL, true); m.face([[p[0], high + 0.25, p[1]], [q[0], high + 0.25, q[1]], [OCTAGON[0], high + 1.7, OCTAGON[1]]], sheet, [STYLE.sheet, 0, 0.3], true); });
  const shed = square(OCTAGON, 2.2, 1.1); walls(m, shed, high, high + 2.7, pale, STYLE.plain, TEXTURE.metal); cap(m, shed, high + 2.7, dark, STYLE.sheet);
}
