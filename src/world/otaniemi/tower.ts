// The water tower of Otaniemi (Aalto's office, 1971-72). All measures from the drawings and text of its building history (ark-byroo 2017, senaatti.fi): 35.8 m across, cladding from 30 to 42 m above the ground,
// 52 m to the top, twelve pillars that go on up the tank, five storeys under it, a shaft in the middle and a square chimney of its own. Places from the city model and the aerial picture.
import type { Mesher } from '../buildings';
import type { Building } from '../data';
import { column } from '../keilaniemi/parts';
import { near } from '../north/masses';
import { beam, C, cap, clockwise, FLAT, METAL, type P2, pane, railing, side, sidesOf } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';

export const TOWER = { x: -394.2, z: 25.7, y: 28.2, r: 17.9, turn: -0.02, chimney: [-400.3, 5.2] as P2 };
const CAST = [STYLE.plain, TEXTURE.concrete, 0.4];

export function waterTower(m: Mesher, _: Building, t: Terrain) {
  const { x, z, r, turn, chimney } = TOWER, y = TOWER.y, f = near(m), grey = C('#a39d90'), dark = C('#8f897d'), pale = C('#aaa497'), shade = C('#6f6a60'), glass = C('#4f5c62');
  const at = (k: number, q: number): P2 => { const a = turn + (k * Math.PI) / 6; return [x + Math.cos(a) * q, z + Math.sin(a) * q]; }, ring = (q: number) => clockwise(Array.from({ length: 12 }, (_, k) => at(k, q)));
  // The tank: planks of concrete lying one over the other between the pillars.
  for (const s of sidesOf(ring(r))) {
    pane(m, s, 0, s.len, y + 30, y + 42.3, 0, grey, CAST);
    for (let h = 30.6; h < 42.2; h += 0.62) beam(f, s, 0.3, s.len - 0.3, -0.02, 0.012, y + h - 0.025, y + h, shade, FLAT);
    beam(m, s, 0, s.len, -0.5, -0.02, y + 41.3, y + 42.3, pale, CAST); beam(m, s, 1, s.len - 1, -1.9, -1.1, y + 28.9, y + 30.1, dark, CAST);
  }
  cap(m, ring(r - 0.4), y + 41.6, C('#8d8d8b'));
  // Its floor from below, with a beam from each pillar to the shaft.
  for (let k = 0; k < 12; k++) {
    const [a, b] = [at(k, r), at(k + 1, r)]; m.face([[a[0], y + 30, a[1]], [b[0], y + 30, b[1]], [x, y + 30.2, z]], shade, CAST, false);
    const o = at(k, r - 1), i = at(k, 3.4), dx = (o[0] - i[0]) / 14, dz = (o[1] - i[1]) / 14, s = side([i[0] - dz * 0.3, i[1] + dx * 0.3], [o[0] - dz * 0.3, o[1] + dx * 0.3], [i[0] + dz, i[1] - dx]); beam(m, s, 0, s.len, -0.6, 0, y + 29, y + 30.1, dark, CAST);
    // The pillar: broad below, and from 26.7 m on a step further out and up over the edge of the tank.
    const a0 = turn + (k * Math.PI) / 6, u: P2 = [Math.cos(a0), Math.sin(a0)], v: P2 = [-u[1], u[0]], block = (in0: number, out: number, half: number, y0: number, y1: number, c = pale) => {
      const p = (o: number, w: number): P2 => [x + u[0] * o + v[0] * w, z + u[1] * o + v[1] * w], g = clockwise([p(in0, -half), p(out, -half), p(out, half), p(in0, half)]); for (const s of sidesOf(g)) pane(m, s, 0, s.len, y0, y1, 0, c, CAST); cap(m, g, y1, c, STYLE.plain); m.face([...g].reverse().map(([a, b]) => [a, y0, b]), c, CAST, false);
    };
    const foot = at(k, r - 1); block(r - 2.1, r - 0.4, 0.75, Math.min(y, t.ground(...foot)) - 1.5, y + 30); block(r - 0.9, r + 0.75, 0.42, y + 26.7, y + 42.6);
  }
  column(m, x, z, 3.45, y + 17, y + 30.1, C('#97907f'), 24, CAST);
  // Under it five storeys of upright slabs, seven-sided and drawn in on the west where the door is.
  const low = clockwise([[-13.4, -3], [-9.5, -9.6], [0.5, -13.2], [9.6, -9.8], [13.2, 0.5], [10.4, 8.6], [2.4, 13], [-5.8, 12], [-8.4, 5.2]].map(([a, b]) => [x + a, z + b] as P2)), roof = y + 18.3;
  for (const s of sidesOf(low)) {
    pane(m, s, 0, s.len, y - 2, roof, 0, grey, CAST); for (let u = 1.25; u < s.len; u += 1.25) beam(f, s, u - 0.015, u + 0.015, -0.02, 0.008, y - 0.5, roof, shade, FLAT);
    for (const h of [12.2, 15.8]) { pane(m, s, 0.8, s.len - 0.8, y + h, y + h + 1.25, 0.02, glass, [STYLE.glazed, 3, 0.3 + h * 0.01], 1.25, 3.5); beam(m, s, 0.8, s.len - 0.8, 0, 0.07, y + h - 0.12, y + h, pale, METAL); }
    beam(m, s, 0, s.len, -0.3, 0.05, roof - 0.2, roof + 0.3, C('#5c4a3c'), METAL);
  }
  cap(m, low, roof, C('#77736b'));
  // On the roof the fan of the laboratory, and the dark box for measuring aerials on its stem.
  const fan = clockwise([[-1.5, 3.5], [1.2, 3.4], [10.3, -5.5], [6.8, -9.8], [0, -11.9], [-6, -10.4]].map(([a, b]) => [x + a, z + b] as P2)); for (const s of sidesOf(fan)) { pane(m, s, 0, s.len, y + 41.6, y + 45, 0, dark, CAST); if (s.len > 5) pane(m, s, 0.6, s.len - 0.6, y + 42.9, y + 44.1, 0.02, glass, [STYLE.glazed, 3, 0.6], 1.6, 3); } cap(m, fan, y + 45, C('#83827e'));
  column(m, x, z, 1.75, y + 41.6, y + 47, C('#5b4335'), 14, METAL); column(m, x, z, 2.9, y + 47, y + 49.8, C('#54402f'), 14, METAL);
  for (let k = 0; k < 8; k++) { const p = (q: number) => { const a = (q * Math.PI) / 4; return [x + Math.cos(a) * 2.2, y + 49.8, z + Math.sin(a) * 2.2]; }; railing(f, p(k), p(k + 1), 1.6); }
  // The chimney of the heating plant.
  const c = clockwise([[-2, -2.9], [2, -2.9], [2, 2.7], [-2, 2.7]].map(([a, b]) => [chimney[0] + a * 0.985 - b * 0.17, chimney[1] + a * 0.17 + b * 0.985] as P2)); for (const s of sidesOf(c)) pane(m, s, 0, s.len, Math.min(y, t.ground(...chimney)) - 1.5, y + 41, 0, pale, CAST); cap(m, c, y + 41, shade, STYLE.plain);
}
