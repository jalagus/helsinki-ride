// Lehtisaari's flats of the 1960s, built by two rules from their outlines: white slabs with ribbons of windows, and slabs of yellow brick
// with white balconies along the whole sunny side. Which house is which is in tools/map/lehtisaari.py; the low houses are in atrium.ts.
import * as THREE from 'three';
import { type Mesher, rectangle } from '../buildings';
import type { Building } from '../data';
import { front, look, Plan, portal, type Win } from '../kit';
import { beam, C, chance, glass, METAL, outward, type P2, pane, type Side, sidesOf } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';
import { facing, joints, near, plant, roofOver, solar } from './masses';

const WHITE = C('#e6e4de'), WASHED = C('#b7aea0'), FRAME = C('#2d2f31'), SEAM = C('#7d766b'), CAST = [STYLE.plain, TEXTURE.concrete, 0.35], PEBBLE = [STYLE.plain, TEXTURE.pebble, 0.35];
/** The outline without points that stand almost on a line or on each other. */
const tidy = (b: Building): P2[] => { const r = outward(b).filter((p, i, a) => { const q = a[(i + 1) % a.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.9; }); return r.length > 3 ? r : outward(b); };
const outside = (s: Side, t: Terrain, u = s.len / 2, o = 1) => { const p = s.at(u, o, 0); return t.ground(p[0], p[2]); };
const flat = (m: Mesher, s: Side, y0: number, y1: number, c: THREE.Color, style: number[], u0 = 0, u1 = s.len, o = 0) => pane(m, s, u0, u1, y0, y1, o, c, style);
/** A white edge that stands up round a roof. */
const parapet = (m: Mesher, sides: Side[], y: number, c: THREE.Color, h = 0.45) => { for (const s of sides) beam(m, s, -0.01, s.len + 0.01, -0.28, 0.03, y - h, y, c, METAL); };

/** White bands of concrete, windows from end to end between them, blind end walls of washed concrete. */
export function ribbonSlab(m: Mesher, b: Building, t: Terrain) {
  const r = tidy(b), box = rectangle(r), low = Math.min(...r.map((p) => t.ground(...p))), base = r.reduce((s, p) => s + t.ground(...p), 0) / r.length, high = 2.8, top = Math.max(base, low + 1) + b.f * high + 1.75, first = top - 0.5 - b.f * high, sides = sidesOf(r), f = near(m);
  sides.forEach((s, n) => {
    const along = Math.abs(s.dx * box.ux + s.dz * box.uz) > 0.8;
    if (!along || s.len < 2.4) {
      flat(m, s, low - 1.5, top, along ? WHITE : WASHED, along ? CAST : PEBBLE); if (s.len > 2) joints(m, s, first - 0.35, top, s.len > 6 ? s.len / Math.round(s.len / 3.6) : 0, Array.from({ length: b.f }, (_, i) => first + i * high - 0.3), SEAM);
      // A stair or a small room looks out through one narrow strip.
      if (s.len > 9) { const u = s.len * 0.42; for (let i = 0; i < b.f; i++) { const y = first + i * high; beam(m, s, u - 0.42, u + 0.42, 0, 0.02, y + 0.35, y + 2.35, FRAME, METAL); glass(m, s, u - 0.36, u + 0.36, y + 0.41, y + 2.29, 0.03, 0.72, 2, 0.3 + chance(n, i) * 0.5); } }
      return;
    }
    const g = Math.min(outside(s, t, s.len * 0.2), outside(s, t), outside(s, t, s.len * 0.8)), room = s.len > 2.9 && s.len < 4.7;
    // The ground floor is dark and set back; cellars and doors are there.
    flat(m, s, low - 1.5, first - 0.35, C('#5d5a55'), CAST, 0, s.len, -0.25); beam(m, s, 0, s.len, -0.3, 0, first - 0.62, first - 0.35, WHITE, CAST);
    if (!room) { const doors = Math.max(s.len > 14 ? 1 : 0, Math.round(s.len / 19)); if (facing(s)[1] < 0) for (let k = 0; k < doors; k++) { const u = (s.len * (k + 0.5)) / doors, y = outside(s, t, u); if (first - 0.4 - y > 2.3) portal(m, s, u, 1.9, y, FRAME, -0.24, Math.min(2.2, first - y - 0.8)); } for (let u = 1.2; u < s.len - 1.4; u += 3.6) if (first - 0.7 - g > 1.4) { beam(m, s, u, u + 1.3, -0.26, -0.22, first - 1.25, first - 0.75, FRAME, METAL); } }
    for (let i = 0; i < b.f; i++) {
      const y = first + i * high, sill = y + 0.86, head = y + high - 0.38, seed = 0.1 + chance(n * 7 + i, 3) * 0.8;
      if (room) {
        // An open balcony between its walls: a white front, a dark room behind.
        beam(m, s, 0.14, s.len - 0.14, -0.12, 0, y - 0.35, y + 0.92, WHITE, CAST); beam(m, s, 0, s.len, -1.5, -0.12, y - 0.2, y, C('#bdb9b0'), CAST); beam(f, s, 0.14, s.len - 0.14, -0.09, -0.04, y + 1.02, y + 1.07, C('#8d9192'), METAL);
        for (const u of [0, s.len - 0.14]) beam(m, s, u, u + 0.14, -1.5, 0, y - 0.35, y + high - 0.35, WASHED, CAST);
        flat(m, s, y, y + high - 0.2, C('#cfcabf'), CAST, 0.14, s.len - 0.14, -1.45); glass(m, s, 0.5, s.len - 0.6, y + 0.1, y + 2.3, -1.41, 1.0, 2.2, seed); beam(f, s, 1.4, 1.48, -1.41, -1.36, y + 0.05, y + 2.35, FRAME, METAL);
        continue;
      }
      beam(m, s, 0, s.len, -0.28, 0, y - 0.35, sill, WHITE, CAST); glass(m, s, 0, s.len, sill, head, -0.13, s.len / Math.max(1, Math.round(s.len / 1.22)), head - sill, seed);
      beam(f, s, 0, s.len, -0.14, -0.07, sill, sill + 0.06, FRAME, METAL); beam(f, s, 0, s.len, -0.14, -0.07, head - 0.07, head, FRAME, METAL); beam(m, s, 0, s.len, -0.28, 0, head, y + high - 0.35, WHITE, CAST); beam(f, s, 0, s.len, 0, 0.035, sill - 0.035, sill, C('#9ba0a1'), METAL);
      const cells = Math.max(1, Math.round(s.len / 1.22)), w = s.len / cells;
      for (let k = 0; k <= cells; k++) {
        const kind = (k * 5 + n + (k >> 2)) % 7; if (k < cells) beam(f, s, k * w - 0.035, k * w + 0.035, -0.14, -0.06, sill, head, FRAME, METAL);
        if (k < cells && kind === 0) { beam(m, s, k * w + 0.03, (k + 1) * w - 0.03, -0.13, -0.05, sill, head, WHITE, CAST); beam(f, s, k * w + 0.3, (k + 1) * w - 0.3, -0.05, -0.04, head - 0.42, head - 0.16, FRAME, METAL); }
        else if (k < cells && kind === 3) beam(f, s, k * w + 0.03, k * w + 0.3, -0.13, -0.07, sill + 0.05, head - 0.05, FRAME, METAL);
      }
    }
    beam(m, s, 0, s.len, -0.28, 0, first + b.f * high - 0.38, top - 0.1, WHITE, CAST);
  });
  roofOver(m, r, top - 0.4, [], C('#454749')); parapet(m, sides, top, C('#efeeea'));
  const a = new Plan([box.cx - box.ux * box.l, box.cz - box.uz * box.l], [box.cx, box.cz]); for (let u = 6; u < 2 * box.l - 4; u += 11) { plant(m, a, top - 0.4, [[u, 0.8, 1.5, 1.2, 1.7, '#c3beb4'], [u + 3.2, -0.6, 0.35, 0.35, 0.6], [u + 4.4, 1.2, 0.14, 0.14, 0.8]]); if (b.f > 4) solar(m, a, u + 2, u + 7.4, -3.6, -1.6, top - 0.4); }
}

const OCHRE = look('#dab98c', TEXTURE.brick, '#ecebe6', undefined, 0.12);
/** Yellow brick; along the sunny side white balconies from end to end, on the other one regular windows, doors and stairs. */
export function balconySlab(m: Mesher, b: Building, t: Terrain) {
  const r = tidy(b), box = rectangle(r), low = Math.min(...r.map((p) => t.ground(...p))), base = r.reduce((s, p) => s + t.ground(...p), 0) / r.length, high = 2.8, top = Math.max(base, low + 0.6) + b.f * high + 1.1, first = top - 0.55 - b.f * high, sides = sidesOf(r), f = near(m);
  sides.forEach((s, n) => {
    const along = Math.abs(s.dx * box.ux + s.dz * box.uz) > 0.8, [nx, nz] = facing(s), sunny = nx * -0.3 + nz * 0.95 > 0.5;
    if (!along || s.len < 5) { front(m, s, low - 1.5, top, [], OCHRE); if (s.len > 2) joints(m, s, first - 0.3, top, 0, Array.from({ length: b.f }, (_, i) => first + i * high - 0.2), SEAM); return; }
    if (sunny) {
      const cells = Math.max(1, Math.round(s.len / 7.2)), w = s.len / cells, D = 1.55;
      front(m, s, low - 1.5, first - 0.3, [], OCHRE); beam(m, s, 0, s.len, -D - 0.1, 0.02, top - 0.75, top, WHITE, CAST);
      for (let k = 0; k <= cells; k++) { const u = Math.min(Math.max(k * w, 0.09), s.len - 0.09); beam(m, s, u - 0.09, u + 0.09, -D, -0.14, first - 0.3, top - 0.7, k % 3 ? WHITE : C('#dab98c'), k % 3 ? CAST : OCHRE.style); }
      for (let i = 0; i < b.f; i++) {
        const y = first + i * high; beam(m, s, 0, s.len, -D, -0.1, y - 0.2, y, C('#c9c6bd'), CAST); beam(m, s, 0, s.len, -0.1, 0.02, y - 0.3, y + 0.78, WHITE, CAST); beam(f, s, 0, s.len, -0.07, -0.02, y + 0.98, y + 1.03, C('#6f7476'), METAL); for (let u = 0.9; u < s.len; u += 1.8) beam(f, s, u - 0.02, u + 0.02, -0.06, -0.03, y + 0.78, y + 1.0, C('#6f7476'), METAL);
        joints(m, s, y - 0.3, y + 0.78, 3.6, [], C('#a29f96'));
        for (let k = 0; k < cells; k++) {
          const u = k * w + 0.1, seed = 0.1 + chance(n + i * 13, k) * 0.8; flat(m, s, y, y + high - 0.2, C('#d8d4c9'), CAST, u, u + w - 0.2, -D);
          for (const [q, l, lo] of [[0.5, 2.6, 0.1], [3.7, 2.7, 0.75]] as number[][]) { beam(m, s, u + q - 0.06, u + q + l + 0.06, -D, -D + 0.03, y + lo - 0.06, y + 2.36, C('#e3e0d8'), METAL); glass(m, s, u + q, u + q + l, y + lo, y + 2.3, -D + 0.04, l / 3, 2.3 - lo, seed); }
          // Some have put up panes of their own.
          if (chance(n + i * 5, k + 40) > 0.62) { glass(m, s, u, u + w - 0.2, y + 0.78, y + high - 0.3, -0.05, 0.9, 1.7, seed); }
        }
      }
      return;
    }
    // Two windows to each room and a stair every 18 metres.
    const stairs = Math.max(1, Math.round(s.len / 18)), windows: Win[] = [], doors: number[] = [];
    for (let k = 0; k < stairs; k++) doors.push((s.len * (k + 0.5)) / stairs);
    const n_ = Math.round(s.len / 3), w = s.len / n_;
    for (let k = 0; k < n_; k++) { const u = (k + 0.5) * w, d = Math.min(...doors.map((q) => Math.abs(q - u))); if (d < w * 0.62) continue; for (let i = 0; i < b.f; i++) windows.push([u, k % 4 === 1 ? 0.9 : 1.55, first + i * high + 0.85, first + i * high + 2.25, k % 4 === 1 ? 1 : 2]); }
    for (const u of doors) for (let i = 0; i < b.f - 1; i++) windows.push([u, 1.5, first + i * high + 2.35, first + i * high + 3.55, 2]);
    front(m, s, low - 1.5, top, windows, OCHRE); for (const u of doors) { const y = outside(s, t, u); if (first + 2.2 - y > 2.4 || y < first + 1) portal(m, s, u, 2, y, C('#4a3325'), 0, Math.max(2, Math.min(2.2, first + 2.1 - y))); }
  });
  roofOver(m, r, top - 0.15, [], C('#48494b')); for (const s of sides) beam(m, s, -0.03, s.len + 0.03, -0.2, 0.05, top - 0.14, top + 0.05, C('#3a3c3e'), METAL);
  // Stairs come up through the roof in small houses of their own.
  const a = new Plan([box.cx - box.ux * box.l, box.cz - box.uz * box.l], [box.cx, box.cz]), k = Math.max(2, Math.round(box.l / 9.2)), shade = box.ux > 0 ? -1 : 1;
  for (let i = 0; i < k; i++) { const u = (2 * box.l * (i + 0.5)) / k; a.box(m, u, shade * 1.6, 1.9, 1.7, top - 0.2, top + 2.1, C('#dab98c'), STYLE.plain); a.box(m, u, shade * 1.6, 2.05, 1.85, top + 2.05, top + 2.25, C('#3a3c3e'), STYLE.metal); plant(m, a, top - 0.15, [[u + 4, shade * -1, 0.5, 0.5, 0.5, '#c9cbc9'], [u - 3.5, shade * 0.6, 0.16, 0.16, 0.8]]); }
}
