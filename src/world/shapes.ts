// Walls, ledges and letters shared by the buildings modelled by hand.
import * as THREE from 'three';
import { area, box, type Mesher, ownStone } from './buildings';
import { STYLE, TEXTURE } from './styles';
import type { Building, Stairs } from './data';
import type { Terrain } from './terrain';

export type P2 = [number, number];
export const C = (c: string) => new THREE.Color(c);

export const outward = (b: Building) => (area(b.p) > 0 ? b.p : [...b.p].reverse()) as P2[];
export const baseOf = (ring: P2[], t: Terrain) => { const g = ring.map(([x, z]) => t.ground(x, z)); return (Math.min(...g) + g.reduce((s, v) => s + v, 0) / g.length) / 2; };

/** Walls between two heights. `bay` and `floor` set windows or panes; heights inside the pattern count from `y0`. */
export function walls(m: Mesher, ring: P2[], y0: number, y1: number | ((x: number, z: number) => number), c: THREE.Color, style: number, tex: number, bay = 0, floor = 3, seed = 0.31, skip?: (w: { nx: number; nz: number; len: number }) => boolean) {
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length], len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05) return;
    const nx = (bz - az) / len, nz = -(bx - ax) / len;
    if (skip?.({ nx, nz, len })) return;
    const own = ownStone(style, tex, seed, ax, az), b = bay ? len / Math.max(1, Math.round(len / bay)) : 0, steps = typeof y1 === 'number' ? 1 : Math.ceil(len / 1.5);
    const top = (x: number, z: number) => (typeof y1 === 'number' ? y1 : y1(x, z));
    for (let s = 0; s < steps; s++) {
      const u0 = (len * s) / steps, u1 = (len * (s + 1)) / steps, p = (u: number): P2 => [ax + ((bx - ax) * u) / len, az + ((bz - az) * u) / len];
      const [p0, p1] = [p(u0), p(u1)], h0 = top(...p0), h1 = top(...p1);
      m.quad([[p0[0], y0, p0[1]], [p0[0], h0, p0[1]], [p1[0], h1, p1[1]], [p1[0], y0, p1[1]]], [nx, 0, nz], c,
        [[u0, 0.001, b, floor], [u0, h0 - y0, b, floor], [u1, h1 - y0, b, floor], [u1, 0.001, b, floor]], [style, tex, own]);
    }
  });
}

/** A flat face that looks away from a point behind it, whichever way its corners go round. Normals have to point outwards: the sun's shadow is asked for a step along them. */
export function away(m: Mesher, from: number[], p: number[][], c: THREE.Color, style: number[], wall?: number[][]) {
  const [a, b, d] = [p[0], p[1], p[p.length - 1]].map((q) => new THREE.Vector3(...(q as [number, number, number]))), back = b.sub(a).cross(d.sub(a)).dot(a.sub(new THREE.Vector3(...(from as [number, number, number])))) < 0;
  m.face(back ? [...p].reverse() : p, c, style, false, back && wall ? [...wall].reverse() : wall);
}

export function cap(m: Mesher, ring: P2[], y: number, c: THREE.Color, style: number = STYLE.roof, up = true) {
  const v = ring.map(([x, z]) => new THREE.Vector2(x, z));
  for (const t of THREE.ShapeUtils.triangulateShape(v, [])) { const p = t.map((i) => [ring[i][0], y, ring[i][1]]); if (up) m.face(p, c, [style, 0, 0.2]); else away(m, [p[0][0], y + 1, p[0][2]], p, c, [style, 0, 0.2]); }
}

/** The outline moved outwards by `o` metres. */
export function grow(ring: P2[], o: number): P2[] {
  return ring.map((p, i) => {
    const a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length];
    const n = ([x0, z0]: P2, [x1, z1]: P2) => { const l = Math.hypot(x1 - x0, z1 - z0) || 1; return [(z1 - z0) / l, -(x1 - x0) / l]; };
    const [n0, n1] = [n(a, p), n(p, b)], sx = n0[0] + n1[0], sz = n0[1] + n1[1], k = Math.max(0.3, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
    return [p[0] + (sx * o) / k, p[1] + (sz * o) / k];
  });
}

/** A ledge running round the building. */
export function ledge(m: Mesher, ring: P2[], o: number, y0: number, y1: number, c: THREE.Color, style = STYLE.plain) {
  const out = grow(ring, o);
  walls(m, out, y0, y1, c, style, 0);
  ring.forEach((p, i) => {
    const k = (i + 1) % ring.length;
    m.face([[p[0], y1, p[1]], [ring[k][0], y1, ring[k][1]], [out[k][0], y1, out[k][1]], [out[i][0], y1, out[i][1]]], c, [style, 0, 0.2]);
    m.face([[p[0], y0, p[1]], [out[i][0], y0, out[i][1]], [out[k][0], y0, out[k][1]], [ring[k][0], y0, ring[k][1]]], c, [style, 0, 0.2], false);
  });
}

/** Letters made of strokes on a grid 4 wide and 6 high. */
const STROKES: Record<string, string> = {
  '/': '00-46', '2': '05-16-36-45-44-00-40', '3': '05-16-36-45-44-33-23 33-42-41-30-10-01', '5': '46-06-03-33-42-41-30-00', P: '00-06-36-45-44-33-03',
  A: '00-26-40 12-32', B: '00-06-36-44-33-03 33-42-30-00', D: '00-06-26-45-41-20-00', E: '40-00-06-46 03-33', F: '00-06-46 03-33', G: '45-36-16-05-01-10-30-41-43-23', I: '20-26', J: '46-41-30-10-01', K: '00-06 03-46 13-40', L: '06-00-40', M: '00-06-23-46-40', N: '00-06-40-46', O: '10-01-05-16-36-45-41-30-10',
  R: '00-06-36-45-44-33-03 23-40', S: '01-10-30-41-42-33-13-04-05-16-36-45', T: '06-46 26-20', C: '45-36-16-05-01-10-30-41', U: '06-01-10-30-41-46', W: '06-10-23-30-46', V: '06-20-46',
  H: '00-06 40-46 03-43', Y: '06-23-46 23-20', X: '00-46 06-40', Z: '06-46-00-40', Q: '10-01-05-16-36-45-41-30-10 32-40', '&': '40-04-05-16-25-24-01-10-20-42', '-': '13-33', '.': '20-21', ':': '21-22 24-25', "'": '26-25', '+': '13-33 22-24',
  Ä: '00-24-40 11-31 05-15 35-45', Ö: '10-01-03-14-34-43-41-30-10 05-15 35-45', Å: '00-24-40 11-31 15-35', É: '40-00-05-45 03-33 26-37',
  '0': '10-01-05-16-36-45-41-30-10', '1': '04-26-20 10-30', '4': '30-36-02-42', '6': '46-05-01-10-30-41-42-33-03', '7': '06-46-10', '8': '13-04-05-16-36-45-44-33-13-02-01-10-30-41-42-33', '9': '00-41-45-36-16-05-04-13-43',
};
/** A name in the letters there are. */
export const readable = (text: string) => [...text.toUpperCase()].filter((c) => c === ' ' || c in STROKES).join('');
/** Raised letters that read along dx, dz for someone facing the wall. */
export function sign(m: Mesher, text: string, x: number, y: number, z: number, dx: number, dz: number, size: number, c: THREE.Color) {
  const u = size / 6, thick = u * 0.42, deep = Math.min(0.07, size * 0.14);
  [...text].forEach((ch, i) => {
    for (const line of (STROKES[ch] ?? '').split(' ').filter(Boolean)) {
      const pts = line.split('-').map(([a, b]) => [Number(a) * u + i * u * 5.6, Number(b) * u]);
      for (let k = 1; k < pts.length; k++) {
        const [[a0, b0], [a1, b1]] = [pts[k - 1], pts[k]], l = Math.hypot(a1 - a0, b1 - b0) || 1, sx = ((a1 - a0) / l) * thick, sy = ((b1 - b0) / l) * thick;
        const q = ([[a0 - sx - sy, b0 - sy + sx], [a1 + sx - sy, b1 + sy + sx], [a1 + sx + sy, b1 + sy - sx], [a0 - sx + sy, b0 - sy - sx]]);
        const at = (o: number) => q.map(([a, b]) => [x + dx * a - dz * o, y + b, z + dz * a + dx * o]);
        m.face(at(deep).reverse(), c, [STYLE.metal, 0, 0.2], false);
        const [f, g] = [at(deep), at(0)];
        for (let e = 0; e < 4; e++) m.face([f[e], f[(e + 1) % 4], g[(e + 1) % 4], g[e]], c, [STYLE.metal, 0, 0.2], false);
      }
    }
  });
}

export const FLAT = [STYLE.plain, 0, 0.2], METAL = [STYLE.metal, 0, 0.2], STEEL = C('#5b6063');

/** A stretch of wall: metres along it, out from it, and height, to a point. */
export interface Side { len: number; dx: number; dz: number; at: (u: number, o: number, y: number) => number[] }
/** The wall between a and b, measured from its left end as seen from outside; `behind` is any point inside the building. */
export function side(a: P2, b: P2, behind: P2): Side {
  if ((b[0] - a[0]) * (behind[1] - a[1]) - (b[1] - a[1]) * (behind[0] - a[0]) > 0) [a, b] = [b, a];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
  return { len, dx, dz, at: (u, o, y) => [a[0] + dx * u - dz * o, y, a[1] + dz * u + dx * o] };
}
export const sidesOf = (ring: P2[]) => { const r = area(ring) > 0 ? ring : [...ring].reverse(); return r.map((p, i) => { const q = r[(i + 1) % r.length], n: P2 = [p[0] - (q[1] - p[1]), p[1] + (q[0] - p[0])]; return side(p, q, n); }); };
export const clockwise = (ring: P2[]) => (area(ring) > 0 ? ring : [...ring].reverse());

/** A flat piece on a wall. With `bay` and `floor` it is glass divided into panes of that size. */
export function pane(m: Mesher, s: Side, u0: number, u1: number, y0: number, y1: number, o: number, c: THREE.Color, style: number[], bay = 0, floor = 3) {
  if (style[1] === TEXTURE.cast) floor = y1 - y0;
  const b = bay ? (u1 - u0) / Math.max(1, Math.round((u1 - u0) / bay)) : 0;
  m.quad([s.at(u1, o, y0), s.at(u1, o, y1), s.at(u0, o, y1), s.at(u0, o, y0)], [-s.dz, 0, s.dx], c, [[u1 - u0, 0.001, b, floor], [u1 - u0, y1 - y0, b, floor], [0.001, y1 - y0, b, floor], [0.001, 0.001, b, floor]], style);
}
export const glass = (m: Mesher, s: Side, u0: number, u1: number, y0: number, y1: number, o: number, bay: number, floor: number, seed = 0.3) => pane(m, s, u0, u1, y0, y1, o, C('#2b2e31'), [STYLE.glazed, 0, seed], bay, floor);

/** A block along a wall, closed on all six sides. */
export function beam(m: Mesher, s: Side, u0: number, u1: number, o0: number, o1: number, y0: number, y1: number, c: THREE.Color, style = FLAT) {
  // What stands on the wall reaches a little into it: a back in the wall's own plane would flicker through it.
  if (o0 === 0) o0 = -0.03;
  if (style[1] === TEXTURE.rock) { const [x, , z] = s.at(u0, o1, y0); style = [style[0], style[1], ownStone(style[0], style[1], style[2], x, z, y0)]; }
  const p = (u: number, o: number, y: number) => s.at(u, o, y), L = u1 - u0, H = y1 - y0, D = o1 - o0, T = style[1] === TEXTURE.cast ? H : 0;
  m.face([p(u1, o1, y0), p(u1, o1, y1), p(u0, o1, y1), p(u0, o1, y0)], c, style, false, [[L, 0, 0, T], [L, H, 0, T], [0, H, 0, T], [0, 0, 0, T]]);
  m.face([p(u0, o0, y0), p(u0, o0, y1), p(u1, o0, y1), p(u1, o0, y0)], c, style, false, [[L, 0, 0, T], [L, H, 0, T], [0, H, 0, T], [0, 0, 0, T]]);
  m.face([p(u0, o1, y0), p(u0, o1, y1), p(u0, o0, y1), p(u0, o0, y0)], c, style, false, [[D, 0, 0, T], [D, H, 0, T], [0, H, 0, T], [0, 0, 0, T]]);
  m.face([p(u1, o0, y0), p(u1, o0, y1), p(u1, o1, y1), p(u1, o1, y0)], c, style, false, [[D, 0, 0, T], [D, H, 0, T], [0, H, 0, T], [0, 0, 0, T]]);
  m.face([p(u0, o0, y1), p(u1, o0, y1), p(u1, o1, y1), p(u0, o1, y1)], c, style);
  m.face([p(u0, o0, y0), p(u1, o0, y0), p(u1, o1, y0), p(u0, o1, y0)], c, style, false);
}
export const chance = (seed: number, k: number) => { const v = Math.sin(seed * 91.7 + k * 47.31) * 43758.5453; return v - Math.floor(v); };

/** Upright railing of thin bars along a line. */
export function railing(m: Mesher, a: number[], b: number[], h = 1.05) {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(l / 1.6)), ux = (b[0] - a[0]) / l, uz = (b[2] - a[2]) / l;
  const rail = (y: number, r: number) => { const p = (q: number[], o: number, v: number) => [q[0] - uz * o, q[1] + v, q[2] + ux * o]; for (const [o, v, o2, v2] of [[-r, y - r, -r, y + r], [-r, y + r, r, y + r], [r, y + r, r, y - r], [r, y - r, -r, y - r]]) m.face([p(a, o2, v2), p(b, o2, v2), p(b, o, v), p(a, o, v)], STEEL, METAL, false); };
  rail(h, 0.025); for (const k of [0.2, 0.4, 0.6, 0.8]) rail(h * k, 0.008);
  for (let k = 0; k <= n; k++) { const t = k / n, y = a[1] + (b[1] - a[1]) * t; box(m, a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t, ux, uz, 0.02, 0.02, y - 0.1, y + h, STEEL, 0.2, STYLE.metal); }
}

/** A solid with upright sides on any outline. */
export function lump(m: Mesher, ring: P2[], y0: number, y1: number, c: THREE.Color, tex = TEXTURE.concrete, style: number = STYLE.plain) {
  const r = clockwise(ring);
  walls(m, r, y0, y1, c, STYLE.plain, tex);
  cap(m, r, y1, c, style);
}

/** Steps with a rail on the chosen sides. */
export function flight(m: Mesher, { a, b, w, n }: Stairs, rails: number[], c = C('#aaa79f')) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, rise = (b[2] - a[2]) / n, run = l / n;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) * run, y = a[2] + rise * (i + 1);
    box(m, a[0] + ux * t, a[1] + uz * t, ux, uz, run / 2, w / 2, a[2] - 1.2, y, c, 0.2, STYLE.plain, 0, [STYLE.plain, TEXTURE.concrete, 0.2]); // treads of concrete, not of roofing
    box(m, a[0] + ux * (t - run / 2 + 0.02), a[1] + uz * (t - run / 2 + 0.02), ux, uz, 0.035, w / 2 - 0.004, y - 0.03, y + 0.012, C('#6c6a66'), 0.2);
  }
  for (const o of rails) railing(m, [a[0] - uz * o, a[2] + rise, a[1] + ux * o], [b[0] - uz * o, b[2], b[1] + ux * o], 0.95);
}

/** A wall along a drop in the ground, up to `over` metres above the upper level, with a railing on it if asked. */
export function retain(m: Mesher, t: Terrain, line: P2[], behind: P2, c: THREE.Color, style: number[], over: number, rail: boolean, thick = 0.3) {
  const low = (p: number[]) => t.side(p[0], p[2], 0), high = (p: number[]) => t.side(p[0], p[2], 1);
  for (let i = 1; i < line.length; i++) {
    const s = side(line[i - 1], line[i], behind), n = Math.max(1, Math.round(s.len / 3));
    for (let k = 0; k < n; k++) {
      const u0 = (s.len * k) / n, u1 = (s.len * (k + 1)) / n, [p, q] = [s.at(u0, 0, 0), s.at(u1, 0, 0)], y = Math.max(high(p), high(q)) + over;
      beam(m, s, u0, u1, -thick, 0.02, Math.min(low(p), low(q)) - 0.6, y, c, style); beam(m, s, u0, u1, -thick - 0.04, 0.06, y, y + 0.07, style[1] === TEXTURE.rock ? c : C('#6b6a67'), style[1] === TEXTURE.rock ? style : METAL);
      if (rail) railing(m, s.at(u0, -0.15, y + 0.07), s.at(u1, -0.15, y + 0.07), 1.05);
    }
  }
}
