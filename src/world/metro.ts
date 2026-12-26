// Signs of the metro, shared by all areas: the red plate with a white M on a post or a wall, and the way in to a station with its name on a red band. The letters are lit after dark.
import { box, type Mesher } from './buildings';
import { near } from './north/masses';
import { beam, C, FLAT, glass, METAL, type Side, sign, STEEL } from './shapes';
import { STYLE } from './styles';

const RED = C('#cf1f2b'), PALE = C('#f4f4ef'), DARK = C('#24282a');
/** Metal that shines when the lamps are lit. */
export const LIT = [STYLE.metal, 1, 0.2];
/** Raised letters as those of `sign`, lit after dark. */
export function litSign(m: Mesher, text: string, x: number, y: number, z: number, dx: number, dz: number, size: number, c = PALE) {
  const lit = Object.create(m, { face: { value: (p: number[][], q: typeof c, _: number[], up?: boolean, wall?: number[][]) => m.face(p, q, LIT, up, wall) } }) as Mesher;
  sign(lit, text, x, y, z, dx, dz, size, c);
}

/** A plate on a post; its letters read along dx, dz. */
export function metroSign(m: Mesher, x: number, y: number, z: number, dx: number, dz: number) {
  box(m, x, z, dx, dz, 0.07, 0.07, y - 0.5, y + 4.4, C('#53585b'), 0.2, STYLE.metal);
  box(m, x, z, dx, dz, 0.55, 0.09, y + 3.3, y + 4.4, RED, 0.2, STYLE.metal);
  for (const s of [1, -1]) litSign(m, 'M', x - dx * s * 0.27 - dz * s * 0.06, y + 3.45, z - dz * s * 0.27 + dx * s * 0.06, dx * s, dz * s, 0.8);
}

/** A plate that stands out from a wall. */
export function metroBlade(m: Mesher, s: Side, u: number, y: number) {
  beam(m, s, u - 0.03, u + 0.03, 0, 0.75, y + 0.2, y + 0.27, STEEL, METAL);
  beam(m, s, u - 0.11, u + 0.11, 0.35, 1.45, y + 0.27, y + 1.67, RED, METAL);
  for (const e of [1, -1]) { const p = s.at(u + e * 0.02, e > 0 ? 1.25 : 0.55, y + 0.62); litSign(m, 'M', p[0], p[1], p[2], s.dz * e, -s.dx * e, 0.75); }
}

/** The way in to a station: glass doors in a deep dark frame, the name on a red band over them, more glass above. `y` is the ground outside. */
export function metroDoor(m: Mesher, s: Side, u: number, w: number, y: number, name: string, high = 5.2) {
  const a = u - w / 2, b = u + w / 2, f = near(m), out = 0.9;
  for (const [p, q] of [[a - 0.35, a], [b, b + 0.35]]) beam(m, s, p, q, 0, out, y - 0.5, y + high, DARK, METAL);
  beam(m, s, a - 0.35, b + 0.35, 0, out + 0.1, y + high, y + high + 0.4, DARK, METAL);
  glass(m, s, a, b, y + 0.06, y + 2.6, 0.12, w / 4, 2.6, 0.7); glass(m, s, a, b, y + 3.25, y + high, 0.12, w / 3, 2, 0.7);
  for (let k = 0; k <= 4; k++) { const v = a + (w * k) / 4; beam(f, s, v - 0.04, v + 0.04, 0.1, 0.18, y, y + 2.6, DARK, METAL); } beam(f, s, a, b, 0.1, 0.17, y, y + 0.09, DARK, METAL);
  for (const v of [u - 0.12, u + 0.09]) beam(f, s, v, v + 0.03, 0.18, 0.24, y + 0.8, y + 1.7, C('#b9bec0'), METAL);
  beam(m, s, a, b, 0.1, 0.3, y + 2.85, y + 3.25, RED, METAL); beam(m, s, a, b, 0.1, 0.29, y + 2.6, y + 2.85, PALE, LIT);
  const p = s.at(a + 0.5, 0.3, y + 2.94); litSign(f, `M ${name}`, p[0], p[1], p[2], s.dx, s.dz, 0.23);
  for (const v of [a + w * 0.25, a + w * 0.75]) beam(f, s, v - 0.5, v + 0.5, 0.45, 0.53, y + high - 0.05, y + high - 0.01, PALE, LIT);
  beam(m, s, a, b, 0, out + 0.6, y - 0.4, y + 0.03, C('#77756f'), FLAT);
}
