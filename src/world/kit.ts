// Joinery and roofs for houses modelled by hand: windows with real frames, pitched roofs with eaves, doors, posts and flues.
import * as THREE from 'three';
import { box, type Mesher } from './buildings';
import { type Hole, pierced } from './manor';
import { away, beam, C, FLAT, glass, METAL, type P2, pane, type Side, side } from './shapes';
import { STYLE, TEXTURE } from './styles';

/** Middle, width, bottom, top, panes across, panes up. */
export type Win = [number, number, number, number, number?, number?];
export interface Look { c: THREE.Color; style: number[]; frame: THREE.Color; /** Boards round the openings. */ trim?: THREE.Color; deep?: number }
export const look = (c: string, tex: number, frame: string, trim?: string, deep = 0.13): Look => ({ c: C(c), style: [STYLE.plain, tex, 0.3], frame: C(frame), trim: trim ? C(trim) : undefined, deep });
export const DARK = C('#24282a'), SOFFIT = C('#cfc9bb');

/** Evenly spaced windows between two points of a wall. */
export const row = (n: number, from: number, to: number, w: number, lo: number, hi: number, across = 2, up = 1): Win[] => Array.from({ length: n }, (_, k) => [from + ((to - from) * (k + 0.5)) / n, w, lo, hi, across, up]);

/** A wall with framed windows in it. `doors` are openings of the same kind with a leaf of boards. */
export function front(m: Mesher, s: Side, y0: number, y1: number, windows: Win[], l: Look, doors: Win[] = [], leaf = C('#5b3a26')) {
  const deep = l.deep ?? 0.13, open = ([u, w, lo, hi]: Win): Hole => ({ u0: u - w / 2, u1: u + w / 2, y0: lo, y1: hi }), all = [...windows, ...doors];
  pierced(m, s, y0, y1, all.map(open), l.c, l.style, deep);
  // Nothing here ends in the plane of the glass or of the opening's own sides: there the two would flicker.
  all.forEach((v, k) => {
    const back = -deep - 0.01, h = open(v), isDoor = k >= windows.length, w = h.u1 - h.u0, tall = h.y1 - h.y0, across = v[4] ?? 2, up = v[5] ?? 1, e = Math.min(0.07, w * 0.09), bar = Math.max(0.022, 0.05 - 0.006 * Math.max(across, up));
    glass(m, s, h.u0, h.u1, h.y0, h.y1, -deep, w, tall, 0.12 + ((k * 0.37 + h.y0 * 0.21 + s.len) % 0.8));
    for (const u of [h.u0, h.u1 - e]) beam(m, s, u, u + e, back, -deep + 0.07, h.y0, h.y1, l.frame, METAL);
    for (const y of [h.y0, h.y1 - e]) beam(m, s, h.u0, h.u1, back, -deep + 0.07, y, y + e, l.frame, METAL);
    for (let i = 1; i < across; i++) beam(m, s, h.u0 + (w * i) / across - bar / 2, h.u0 + (w * i) / across + bar / 2, back, -deep + 0.06, h.y0, h.y1, l.frame, METAL);
    for (let i = 1; i < up; i++) beam(m, s, h.u0, h.u1, back, -deep + 0.055, h.y0 + (tall * i) / up - bar / 2, h.y0 + (tall * i) / up + bar / 2, l.frame, METAL);
    if (isDoor) { beam(m, s, h.u0 + e, h.u1 - e, back + 0.004, -deep + 0.045, h.y0 + 0.004, h.y0 + tall * 0.55, leaf, [STYLE.plain, TEXTURE.wood, 0.4]); beam(m, s, h.u0 - 0.1, h.u1 + 0.1, 0, 0.35, h.y0 - 0.16, h.y0 - 0.004, C('#8d8a83'), FLAT); }
    if (l.trim) {
      const t = 0.11;
      for (const u of [h.u0 - t, h.u1]) beam(m, s, u, u + t, 0, 0.03, h.y0 - (isDoor ? 0 : t), h.y1 + t, l.trim, FLAT);
      for (const y of isDoor ? [h.y1] : [h.y0 - t, h.y1]) beam(m, s, h.u0, h.u1, 0, 0.035, y, y + t, l.trim, FLAT);
    } else if (!isDoor) beam(m, s, h.u0 - 0.05, h.u1 + 0.05, 0, 0.07, h.y0 - 0.045, h.y0 - 0.004, C('#6d7274'), METAL);
  });
}

/** A house's own axes: u metres along the line from `o` towards `to`, v metres to the right of it seen from above with north up. */
export class Plan {
  readonly ux: number; readonly uz: number;
  constructor(readonly o: P2, to: P2) { const l = Math.hypot(to[0] - o[0], to[1] - o[1]); this.ux = (to[0] - o[0]) / l; this.uz = (to[1] - o[1]) / l; }
  p(u: number, v: number): P2 { return [this.o[0] + this.ux * u - this.uz * v, this.o[1] + this.uz * u + this.ux * v]; }
  at(u: number, v: number, y: number) { const [x, z] = this.p(u, v); return [x, y, z]; }
  /** Coordinates of a point on the map. */
  uv(x: number, z: number): P2 { const dx = x - this.o[0], dz = z - this.o[1]; return [dx * this.ux + dz * this.uz, dx * -this.uz + dz * this.ux]; }
  ring(u0: number, u1: number, v0: number, v1: number): P2[] { return [this.p(u0, v0), this.p(u1, v0), this.p(u1, v1), this.p(u0, v1)]; }
  /** The four walls of a rectangle as seen from outside: at v0, at u1, at v1, at u0. */
  sides(u0: number, u1: number, v0: number, v1: number): Side[] { const r = this.ring(u0, u1, v0, v1), mid = this.p((u0 + u1) / 2, (v0 + v1) / 2); return r.map((q, i) => side(q, r[(i + 1) % 4], mid)); }
  box(m: Mesher, u: number, v: number, l: number, w: number, y0: number, y1: number, c: THREE.Color, kind: number = STYLE.plain) { const [x, z] = this.p(u, v); box(m, x, z, this.ux, this.uz, l, w, y0, y1, c, 0.3, kind); }
}

export interface Roof { cover: 'tile' | 'sheet' | 'felt'; c: string; pitch: number; over?: number; /** Hipped this far in from each end; 0 for a gable. */ hip?: [number, number]; trim?: THREE.Color; gable?: Look }
const COVER = { tile: STYLE.tile, sheet: STYLE.sheet, felt: STYLE.roof };
/** A pitched roof over a rectangle, its ridge along u at the middle or at `top`. Walls end at `eave`. Returns the height of the ridge. */
export function roof(m: Mesher, a: Plan, u0: number, u1: number, v0: number, v1: number, eave: number, r: Roof, top = (v0 + v1) / 2): number {
  const o = r.over ?? 0.5, thick = 0.14, c = C(r.c), s = [COVER[r.cover], 0, 0.3], trim = r.trim ?? SOFFIT, half = Math.max(top - v0, v1 - top), ridge = eave + half * r.pitch, hip = r.hip ?? [0, 0];
  const e0 = u0 - o, e1 = u1 + o, r0 = hip[0] ? u0 + hip[0] : e0, r1 = hip[1] ? u1 - hip[1] : e1;
  const heart = a.at((u0 + u1) / 2, top, ridge + 0.05); // between the roof and its lining, so above the one and below the other
  for (const [v, k] of [[v0, -1], [v1, 1]]) {
    // Both slopes meet at the ridge, whatever their widths.
    const run = Math.abs(v - top), fall = (ridge - eave) / run, low = eave - o * fall, w = v + k * o, L = Math.hypot(run + o, ridge - low);
    m.face([a.at(e0, w, low + thick), a.at(e1, w, low + thick), a.at(r1, top, ridge + thick), a.at(r0, top, ridge + thick)], c, s, true, [[e0, 0], [e1, 0], [r1, L], [r0, L]]);
    away(m, heart, [a.at(e0, w, low), a.at(e1, w, low), a.at(hip[1] ? u1 : e1, v - k * 0.05, eave), a.at(hip[0] ? u0 : e0, v - k * 0.05, eave)], trim, [STYLE.plain, TEXTURE.wood, 0.3], [[e0, 0], [e1, 0], [hip[1] ? u1 : e1, o], [hip[0] ? u0 : e0, o]]);
    away(m, heart, [a.at(e0, w, low + thick), a.at(e1, w, low + thick), a.at(e1, w, low - 0.05), a.at(e0, w, low - 0.05)], trim, METAL);
    // Gutter.
    const g = [a.p(e0, w + k * 0.06), a.p(e1, w + k * 0.06)] as [P2, P2], [mx, mz] = [(g[0][0] + g[1][0]) / 2, (g[0][1] + g[1][1]) / 2]; box(m, mx, mz, a.ux, a.uz, (e1 - e0) / 2, 0.06, low + 0.02, low + 0.12, C('#8b9092'), 0.3, STYLE.metal);
    for (const [e, h, q, b] of [[e0, hip[0], u0, -1], [e1, hip[1], u1, 1]]) if (!h) {
      // Barge boards and the underside of the verge.
      away(m, heart, [a.at(e, w, low + thick + 0.02), a.at(e, top, ridge + thick + 0.02), a.at(e, top, ridge - 0.06), a.at(e, w, low - 0.06)], trim, FLAT);
      away(m, heart, [a.at(e, w, low), a.at(e, top, ridge), a.at(q - b * 0.05, top, ridge), a.at(q - b * 0.05, w, low)], trim, [STYLE.plain, TEXTURE.wood, 0.3]);
    }
  }
  for (const [e, h, rr] of [[e0, hip[0], r0], [e1, hip[1], r1]]) if (h) {
    const low = eave - o * r.pitch;
    m.face([a.at(e, v0 - o, low + thick), a.at(e, v1 + o, low + thick), a.at(rr, top, ridge + thick)], c, s, true, [[v0, 0], [v1, 0], [top, Math.hypot(h, ridge - eave)]]);
    away(m, heart, [a.at(e, v0 - o, low + thick), a.at(e, v1 + o, low + thick), a.at(e, v1 + o, low - 0.05), a.at(e, v0 - o, low - 0.05)], trim, METAL);
    away(m, heart, [a.at(e, v0 - o, low), a.at(e, v1 + o, low), a.at(e + (e < rr ? o : -o), v1, eave), a.at(e + (e < rr ? o : -o), v0, eave)], trim, FLAT);
  }
  // Walls up into the gables.
  if (r.gable) for (const [u, h] of [[u0, hip[0]], [u1, hip[1]]]) if (!h) away(m, heart, [a.at(u, v0, eave), a.at(u, v1, eave), a.at(u, top, ridge)], r.gable.c, r.gable.style, [[0, 0], [v1 - v0, 0], [top - v0, ridge - eave]]);
  // Ridge tiles or a folded seam.
  if (r1 > r0) { const [x, z] = a.p((r0 + r1) / 2, top); box(m, x, z, a.ux, a.uz, (r1 - r0) / 2, r.cover === 'tile' ? 0.11 : 0.05, ridge + thick - 0.05, ridge + thick + 0.07, c.clone().multiplyScalar(0.85), 0.3, STYLE.metal); }
  return ridge + thick;
}

export function chimney(m: Mesher, a: Plan, u: number, v: number, l: number, w: number, y0: number, y1: number, c = C('#7b5548'), brick = true) {
  const s = a.sides(u - l / 2, u + l / 2, v - w / 2, v + w / 2);
  for (const q of s) beam(m, q, 0, q.len, -0.05, 0, y0, y1, c, [STYLE.plain, brick ? TEXTURE.brick : TEXTURE.render, 0.4]);
  a.box(m, u, v, l / 2 + 0.07, w / 2 + 0.07, y1, y1 + 0.12, C('#5d5c59')); a.box(m, u, v, l / 2 - 0.12, w / 2 - 0.12, y1 + 0.12, y1 + 0.2, DARK);
}

/** A flagpole of white-painted wood. */
export function flagpole(m: Mesher, x: number, z: number, y: number, h = 9) {
  box(m, x, z, 1, 0, 0.055, 0.055, y - 0.5, y + h, C('#e6e5df'), 0.3, STYLE.metal); box(m, x, z, 1, 0, 0.1, 0.1, y + h, y + h + 0.14, C('#c9a13c'), 0.3, STYLE.metal); box(m, x, z, 1, 0, 0.17, 0.17, y - 0.5, y + 0.35, C('#8b8882'), 0.3);
}

/** Plinth of stone that stands out a little below a wall. */
export const plinth = (m: Mesher, s: Side, y0: number, y1: number, c = C('#7d766e'), tex: number = TEXTURE.rock) => { beam(m, s, -0.06, s.len + 0.06, -0.05, 0.06, y0, y1, c, [STYLE.plain, tex, 0.4]); };

/** An open porch: posts, a rail and a floor in front of a wall. */
export function deck(m: Mesher, s: Side, u0: number, u1: number, out: number, floor: number, top: number, posts: number, c: THREE.Color, rail = true, ground = floor - 0.6) {
  const board = [STYLE.plain, TEXTURE.wood, 0.3];
  beam(m, s, u0, u1, 0, out, floor - 0.14, floor, C('#7d6a55'), board);
  for (let u = u0 + 0.08; u < u1; u += 0.16) beam(m, s, u, u + 0.09, out - 0.05, out - 0.02, ground - 0.4, floor - 0.14, c, board);
  for (let k = 0; k < posts; k++) { const u = u0 + 0.06 + ((u1 - u0 - 0.12) * k) / (posts - 1); beam(m, s, u - 0.06, u + 0.06, out - 0.12, out, ground - 0.4, top, c, board); }
  if (rail) for (const y of [0.5, 0.95]) { beam(m, s, u0, u1, out - 0.09, out - 0.03, floor + y - 0.05, floor + y + 0.05, c, board); for (const u of [u0, u1 - 0.06]) beam(m, s, u, u + 0.06, 0, out - 0.09, floor + y - 0.05, floor + y + 0.05, c, board); }
}

/** A way in on the face of a wall: glass doors in a frame, a step and a slab overhead with its lamp. `y` is the ground outside. */
export function portal(m: Mesher, s: Side, u: number, w: number, y: number, frame = DARK, o = 0, high = 2.3) {
  const f = m.fine ?? m, a = u - w / 2, n = Math.max(1, Math.round(w / 1.0)), top = y + 0.08 + high;
  beam(m, s, a - 0.12, a + w + 0.12, o, o + 0.1, y - 0.4, top + 0.14, frame, METAL); pane(m, s, a, a + w, y + 0.1, top, o + 0.105, C('#8a6a48'), [STYLE.glazed, 7, (Math.abs(s.at(u, 0, 0)[0] * 0.37) % 1) * 0.98], w, high + 0.5);
  for (let k = 0; k <= n; k++) beam(f, s, a + (w * k) / n - 0.045, a + (w * k) / n + 0.045, o + 0.1, o + 0.16, y + 0.08, top, frame, METAL);
  for (const [h, t] of [[0.08, 0.2], [2.06, 0.06], [high, 0.08]]) beam(f, s, a, a + w, o + 0.1, o + 0.15, y + h, y + h + t, frame, METAL);
  for (let k = 0; k < n; k++) { const h = a + (w * (k + (k % 2 ? 0.12 : 0.88))) / n; beam(f, s, h - 0.015, h + 0.015, o + 0.17, o + 0.2, y + 0.9, y + 1.5, C('#b4b8ba'), METAL); }
  beam(m, s, a - 0.4, a + w + 0.4, o, o + 1.3, y - 0.4, y + 0.08, C('#a39f96'), [STYLE.plain, TEXTURE.concrete, 0.4]);
  beam(m, s, a - 0.5, a + w + 0.5, o, o + 1.4, top + 0.24, top + 0.36, frame, METAL); beam(f, s, u - 0.15, u + 0.15, o + 0.5, o + 0.8, top + 0.18, top + 0.25, C('#d9d4c4'), [STYLE.metal, 1, 0.2]);
}
