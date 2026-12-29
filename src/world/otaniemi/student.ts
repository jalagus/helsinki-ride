// The student housing of AYY at Otakaari 15 (A-konsultit, completed in July 2026): orange-red brick towards the street, white brick round the yard, French windows with thin slabs and black bars, and balconies
// hung along the end that looks down the slope. Masses are the city's (`measured.ts`); the rest was read from AYY's photographs of the finished house. Storeys are counted down from the edge of the roof.
import type { Mesher } from '../buildings';
import type { Building } from '../data';
import { near } from '../north/masses';
import { beam, C, chance, METAL, pane } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';
import { lids, type Wall, wallOf } from './agrid';
import { burnt } from './campus';
import { entrances, frontsOf } from '../entrances';
import { MEASURED } from './measured';

const BRICK = [STYLE.plain, TEXTURE.brick, 0.35], CAST = [STYLE.plain, TEXTURE.concrete, 0.3], RED = C(burnt('#a8593f')), WHITE = C('#dcd8cd'), SLAB = C('#b5aa95'), BAR = C('#2a2d30'), FRAME = C('#2f3336'), GREY = C('#6c767b'), PANEL = C('#3f464c'), EDGE = C('#34383b'), PLINTH = C('#b3b0a8');
const PITCH = 3.05, HEAD = 1.15, TALL = 2.2;
/** Walls round the yard are white; the point is the middle of the yard, the reach how far its walls are from it. */
const YARD: [number, number] = [320.5, -624.5], REACH = 13.5;
type Kind = 'french' | 'slim' | 'balcony';

/** One opening: `u` is its middle, `y1` its head. */
function opening(m: Mesher, f: Mesher, w: Wall, u: number, y1: number, kind: Kind, pale: boolean, seed: number) {
  const { s } = w, slim = kind === 'slim', h = kind === 'balcony' ? 2.3 : TALL, e = slim ? 0.38 : kind === 'balcony' ? 1.05 : 0.75, y0 = y1 - h, frame = pale ? GREY : FRAME, glass = [STYLE.glazed, 3, seed];
  pane(m, s, u - e, u + e, y0, y1, 0.012, frame, METAL);
  if (slim) { pane(m, s, u - e + 0.06, u + e - 0.06, y0 + 0.75, y1 - 0.06, 0.025, C('#51626a'), glass, 0.7, 1.4); pane(m, s, u - e + 0.06, u + e - 0.06, y0 + 0.05, y0 + 0.69, 0.025, PANEL, METAL); return; }
  for (const [a, b] of [[-e + 0.06, -0.04], [0.04, e - 0.06]]) pane(m, s, u + a, u + b, y0 + 0.08, y1 - 0.06, 0.025, C('#51626a'), glass, e, h);
  if (kind === 'balcony') return;
  // The slab under a French window and its bars.
  beam(m, s, u - e - 0.12, u + e + 0.12, 0, 0.24, y0 - 0.16, y0 - 0.02, SLAB, CAST);
  bars(f, w, u - e - 0.06, u + e + 0.06, 0.18, y0);
}
function bars(f: Mesher, w: Wall, u0: number, u1: number, o: number, y: number) {
  beam(f, w.s, u0, u1, o - 0.02, o + 0.02, y + 1.02, y + 1.07, BAR, METAL); beam(f, w.s, u0, u1, o - 0.015, o + 0.015, y + 0.05, y + 0.09, BAR, METAL);
  for (let k = 0, n = Math.max(2, Math.round((u1 - u0) / 0.13)); k <= n; k++) { const u = u0 + ((u1 - u0 - 0.02) * k) / n; beam(f, w.s, u, u + 0.02, o - 0.01, o + 0.01, y + 0.08, y + 1.03, BAR, METAL); }
}
/** A balcony: a thick slab, dark sheet at both sides and bars in front; the topmost has a leaning roof. */
function balcony(m: Mesher, f: Mesher, w: Wall, u: number, y0: number, roof: boolean) {
  const { s } = w, e = 1.3, d = 1.7; beam(m, s, u - e, u + e, 0, d, y0 - 0.24, y0 - 0.02, SLAB, CAST);
  bars(f, w, u - e + 0.04, u + e - 0.04, d - 0.06, y0);
  for (const v of [u - e + 0.02, u + e - 0.05]) beam(m, s, v, v + 0.03, 0.02, d - 0.04, y0 + 0.05, y0 + 1.05, BAR, METAL);
  if (!roof) return;
  const a = [u - e - 0.1, u + e + 0.1], hi = y0 + 2.75, lo = y0 + 2.45, v = [s.at(a[0], 0, hi), s.at(a[1], 0, hi), s.at(a[1], d + 0.15, lo), s.at(a[0], d + 0.15, lo)], under = v.map(([x, y, z]) => [x, y - 0.14, z]);
  for (const r of [v, under]) { m.face(r, PANEL, METAL, false); m.face([...r].reverse(), PANEL, METAL, false); }
  for (const [i, j] of [[1, 2], [2, 3], [3, 0]]) { const q = [under[i], v[i], v[j], under[j]]; m.face(q, BAR, METAL, false); m.face([...q].reverse(), BAR, METAL, false); }
}

export function student(m: Mesher, _b: Building, t: Terrain) {
  const f = near(m), parts = MEASURED['Otakaari 15']; entrances(m, t, frontsOf(parts, 0.05));
  lids(m, t, parts, '#77756f');
  for (const p of parts) for (const raw of p.w) {
    const w = wallOf(raw, t); if (!w) continue; const { s, top } = w, L = s.len, y0 = w.on == null ? w.low - 1.5 : w.on - 0.4;
    const pale = Math.hypot(w.mid[0] - YARD[0], w.mid[1] - YARD[1]) < REACH || (top > 28 && top < 28.2), c = pale ? WHITE : RED;
    pane(m, s, 0, L, y0, top, 0, c, BRICK); beam(m, s, -0.03, L + 0.03, -0.3, 0.07, top - 0.06, top + 0.14, EDGE, METAL);
    if (w.on == null && L > 0.6) beam(m, s, 0, L, 0, 0.04, y0, w.foot + 0.3, PLINTH, CAST);
    if (L < 4 || w.on != null) continue;
    const end = !pale && L > 30, french = pale && Math.abs(L - 20) < 1.5, gap = end ? 4.35 : pale ? (french ? 3.5 : 2.1) : 2.9, n = Math.max(1, Math.floor((L - 1.6) / gap)), from = (L - gap * n) / 2;
    for (let j = 0; j < 8; j++) {
      const y1 = top - HEAD - j * PITCH; if (y1 - TALL < w.low + 0.25) break;
      for (let k = 0; k < n; k++) {
        const u = from + gap * (k + 0.5), q = s.at(u, 0.6, 0), g = t.ground(q[0], q[2]), seed = chance(w.mid[0] + k * 1.7, j + 1); if (y1 - TALL < g + 0.25) continue;
        if (end) { opening(m, f, w, u - 0.3, y1, 'balcony', false, seed); if (y1 - TALL > g + 2.2) balcony(m, f, w, u - 0.3, y1 - 2.3, j === 0); if (k % 2) opening(m, f, w, u + 1.75, y1, 'slim', false, seed); }
        else if (pale) opening(m, f, w, french ? u : u + (j % 2 ? 0.35 : -0.35), y1, french ? 'french' : 'slim', true, seed);
        else opening(m, f, w, u, y1, L > 14 && k % 2 === 0 ? 'french' : 'slim', false, seed);
      }
    }
  }
}
