// The concrete of the underpasses: walls, ceiling, the wall round each mouth and the short walls that hold the banks.
// Their floors are ground, see ground.ts; the light inside is in lamplight.ts.
import type { Mesher } from './buildings';
import { WING } from './obstacles';
import { away, beam, C, METAL, type P2, railing, side } from './shapes';
import { STYLE, TEXTURE } from './styles';
import { type Bore, SHELL, type Terrain } from './terrain';

const CONCRETE = C('#8f8b83'), PALE = C('#aaa69c'), LAMP = C('#e9e6dc'), CAST = [STYLE.plain, TEXTURE.concrete, 0.35];
/** Metres between the lamps on the ceiling. */
export const LAMPS = 6;

export function underpass(m: Mesher, b: Bore, t: Terrain) {
  const { w, c, a: [, , ya], b: [, , yb] } = b.u, h = w / 2, low = Math.min(ya, yb) - 0.5;
  for (const k of [-1, 1]) {
    // Side walls: panels a few metres long with a joint between them.
    const inner = side(b.at(0, k * h) as P2, b.at(b.len, k * h) as P2, b.at(b.len / 2, k * (h + 1)) as P2), n = Math.round(b.len / 3);
    for (let i = 0; i < n; i++) beam(m, inner, (b.len * i) / n + 0.012, (b.len * (i + 1)) / n - 0.012, -SHELL + 0.02, 0, low, c + 0.05, CONCRETE, CAST);
    beam(m, inner, 0, b.len, -SHELL + 0.03, -0.03, low, c + 0.05, C('#4c4a47'), CAST);
    // The cover's own edge, where the bank falls away beside a mouth.
    for (const [s0, s1] of [[0.1, 2.6], [b.len - 2.6, b.len - 0.1]]) {
      const e = side(b.at(s0, k * (h + SHELL)) as P2, b.at(s1, k * (h + SHELL)) as P2, b.at((s0 + s1) / 2, 0) as P2);
      beam(m, e, 0, e.len, -SHELL, 0.03, low, Math.min(...[s0, s1].map((s) => t.side(...b.at(s, k * (h + 0.2)), 2))) - 0.16, CONCRETE, CAST);
    }
  }
  const roof = side(b.at(0, 0) as P2, b.at(b.len, 0) as P2, b.at(b.len / 2, 1) as P2);
  // The ground above keeps 0.42 m over the ceiling, but a carriageway lies a kerb lower: any thicker, and the roof comes through the lanes.
  beam(m, roof, 0, b.len, -h - 0.1, h + 0.1, c, c + 0.26, PALE, CAST);
  for (let s = LAMPS / 2; s < b.len; s += LAMPS) {
    const u = Math.abs(roof.at(0, 0, 0)[0] - b.at(0, 0)[0]) + Math.abs(roof.at(0, 0, 0)[2] - b.at(0, 0)[1]) < 0.01 ? s : b.len - s;
    beam(m, roof, u - 0.6, u + 0.6, -0.09, 0.09, c - 0.08, c + 0.02, LAMP, METAL);
  }
  for (const [s, out, y] of [[0, -1, ya], [b.len, 1, yb]]) {
    const wide = h + 1.5, top = Math.max(...[-h, 0, h].map((q) => t.side(...b.at(s - out * 0.3, q), 2))) + 0.16;
    const f = side(b.at(s, -wide) as P2, b.at(s, wide) as P2, b.at(b.len / 2, 0) as P2), at = (u0: number, u1: number, y0: number, y1: number, o = 0.06) => beam(m, f, u0, u1, -0.34, o, y0, y1, CONCRETE, CAST);
    at(0, wide - h, y - 0.6, c); at(wide + h, wide * 2, y - 0.6, c); at(0, wide * 2, c, top - 0.18);
    beam(m, f, -0.05, wide * 2 + 0.05, -0.42, 0.13, top - 0.18, top, PALE, CAST);
    railing(m, f.at(0, -0.15, top), f.at(wide * 2, -0.15, top), 1.05);
    // Banks held back on both sides, stepping down with them.
    for (const k of [-1, 1]) {
      const bank = (o: number) => Math.min(top - 0.2, Math.max(y + 0.3, t.side(...b.at(s + out * o, k * (h + 1.7)), 0) + 0.16));
      wing(m, (o, q, v) => { const [x, z] = b.at(s + out * o, k * (h + q)); return [x, v, z]; }, bank, y - 0.6);
    }
  }
}

/** A wall that steps down with a bank: `at` gives a point by metres out from the mouth, across the wall and height. Its top slopes, and so does the direction of its faces: told to look straight up, one seen from lower down was taken for an underside. */
export function wing(m: Mesher, at: (o: number, q: number, y: number) => number[], bank: (o: number) => number, foot: number, n = 5) {
  for (let i = 0; i < n; i++) {
    const o0 = (WING * i) / n, o1 = (WING * (i + 1)) / n, y0 = bank(o0), y1 = bank(o1), heart = at((o0 + o1) / 2, 0.15, (foot + Math.min(y0, y1)) / 2), wall = [[o0, 0], [o0, y0 - foot], [o1, y1 - foot], [o1, 0]];
    for (const q of [0, 0.3]) away(m, heart, [at(o0, q, foot), at(o0, q, y0), at(o1, q, y1), at(o1, q, foot)], CONCRETE, CAST, wall);
    away(m, heart, [at(o0, 0, y0), at(o0, 0.3, y0), at(o1, 0.3, y1), at(o1, 0, y1)], CONCRETE, CAST, wall);
    if (i === n - 1) away(m, heart, [at(o1, 0, foot), at(o1, 0, y1), at(o1, 0.3, y1), at(o1, 0.3, foot)], CONCRETE, CAST, wall);
  }
}
