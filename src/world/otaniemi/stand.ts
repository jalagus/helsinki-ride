// The open stand beside the running track: rows of benches on timber steps in three blocks, after the aerial picture (it lies on its bank, so the rows rise as the ground does; tools/map/otaniemi.py evens the bank below it).
import type { Mesher } from '../buildings';
import type { Building } from '../data';
import { near } from '../north/masses';
import { beam, C, FLAT, type P2, pane, side } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';

const FRONT: [P2, P2] = [[384, -488], [386.4, -430]], ROWS = 8, DEEP = 1.24, WOOD = [STYLE.plain, TEXTURE.wood, 0.5], CAST = [STYLE.plain, TEXTURE.concrete, 0.4];
export function stand(m: Mesher, _: Building, t: Terrain) {
  const [a, b] = FRONT, back: P2 = [(a[0] + b[0]) / 2 - 5, (a[1] + b[1]) / 2], s = side(a, b, back), f = near(m), y0 = Math.max(...[0.1, 0.5, 0.9].map((k) => { const p = s.at(s.len * k, 0.5, 0); return t.ground(p[0], p[2]); })), crest = Math.max(...[0.05, 0.35, 0.65, 0.95].map((k) => { const p = s.at(s.len * k, -ROWS * DEEP - 0.8, 0); return t.ground(p[0], p[2]); })), RISE = Math.max(0.42, (crest - y0 - 0.3) / (ROWS - 1)), step = C('#8f8c84'), seat = C('#a59b8a'), dark = C('#6f6c66');
  const blocks = [[0, 18.6], [19.9, 38.6], [39.9, s.len]];
  for (let k = 0; k < ROWS; k++) {
    const y = y0 + 0.35 + k * RISE, o1 = -k * DEEP, o0 = -(k + 1) * DEEP;
    beam(m, s, 0, s.len, k === ROWS - 1 ? o0 : o0 - 0.05, o1, k ? y - RISE : y0 - 1.2, y, step, CAST);
    for (const [u0, u1] of blocks) { for (const o of [0.42, 0.6, 0.78]) beam(f, s, u0 + 0.3, u1 - 0.3, o0 + o - 0.075, o0 + o + 0.075, y + 0.4, y + 0.445, seat, WOOD); for (let u = u0 + 0.6; u < u1 - 0.3; u += 2.2) beam(f, s, u, u + 0.08, o0 + 0.38, o0 + 0.82, y, y + 0.4, dark, FLAT); }
  }
  const top = y0 + 0.35 + (ROWS - 1) * RISE, behind = -ROWS * DEEP;
  // Down to the ground at the back and the ends, and a rail along the top.
  for (const [p, q] of [[s.at(0, behind, 0), s.at(s.len, behind, 0)]]) { const w = side([p[0], p[2]], [q[0], q[2]], a); pane(m, w, 0, w.len, y0 - 1.5, top, 0.01, step, CAST); }
  for (let u = 0; u <= s.len; u += s.len / 24) beam(f, s, Math.max(0, u - 0.03), Math.min(s.len, u + 0.03), behind, behind + 0.06, top, top + 1.1, dark, FLAT); for (const h of [0.55, 1.05]) beam(f, s, 0, s.len, behind, behind + 0.05, top + h, top + h + 0.05, dark, FLAT);
  for (const u of [0, s.len]) { const g = u ? [s.len - 0.2, s.len] : [0, 0.2]; for (let k = 0; k < ROWS; k++) beam(m, s, g[0], g[1], -(k + 1) * DEEP, -k * DEEP, y0 - 1.2, y0 + 0.36 + k * RISE, step, CAST); }
}
