// The offices round Keilaranta and Keilalahti, on the masses the city has measured (`measured.ts`), each dressed after photographs: ribbons of windows between white panels, grids, slats, or glass.
import * as THREE from 'three';
import { type Mesher } from '../buildings';
import type { Building } from '../data';
import { entrances, frontsOf, nameOf, type Room, stretches, window } from '../entrances';
import { litSign, metroDoor, metroSign } from '../metro';
import { near } from '../north/masses';
import { beam, C, FLAT, METAL, type P2, pane, type Side, side } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';
import { MEASURED, type Part } from './measured';
import { column, SHEET, strut } from './parts';
import { corridor } from './places';

export interface Dress {
  /** Wall between the windows and what it is made of, coating of the glass. */
  wall: string; tex?: number; glass: string;
  /** Height of a storey, and the parts of it that are wall below and above the glass. */
  floor?: number; sill?: number; head?: number;
  /** Uprights: metres apart, how far out, how thick, colour. */
  posts?: [number, number, number, string]; bay?: number;
  /** Level blades that shade the windows: how far out, colour. */
  blade?: [number, string];
  /** Ground floor: its height, wall and glass. */
  foot?: [number, string, string];
  /** What is behind the windows: clear glass with rooms of this sort, and the places the map knows. Without it the glass is coated and shows little. */
  rooms?: Room;
  roof?: string; rim?: string; up?: number;
  /** Sloping roofs of glass, tile or metal. */
  slope?: 'glass' | 'tile' | 'metal'; sloped?: string;
  /** Its doors are modelled apart, so none are placed by rule. */
  doors?: true;
  /** Print on the glass that covers the edges of the floors: the front is glass from the ground to the roof, and this its colour between the windows. */
  skin?: string;
  /** Walls without windows, but for a strip of them. */
  blind?: boolean;
  /** Another colour for some of the walls, chosen by where they are; nx, nz point into the building. */
  other?: (x: number, z: number, nx: number, nz: number) => string | undefined;
  more?: (m: Mesher, t: Terrain, top: number) => void;
}
const PANEL = '#d3d2cc', NIGHT = '#6d8f93';
const lsc: Dress = { wall: PANEL, glass: NIGHT, floor: 3.6, sill: 0.95, head: 0.75, bay: 1.3, rim: '#b9bab6' };
const brick = (f: (x: number, z: number, nx: number, nz: number) => boolean): Dress => ({ wall: '#d6d3cc', glass: '#596b72', floor: 3.5, sill: 1.15, head: 0.8, bay: 1.25, rim: '#a8a49c', other: (x, z, nx, nz) => (f(x, z, nx, nz) ? '#8d3c2c' : undefined) });
const green: Dress = { wall: '#d9d8d3', glass: '#4e9a92', floor: 3.7, sill: 1.1, head: 0.75, bay: 1.35, rim: '#b5b9b8', slope: 'glass', sloped: '#69aaa3', blade: [0.35, '#aeb5b6'] };
const htc: Dress = { wall: '#aeb2a9', tex: TEXTURE.metal, glass: '#7ea79c', floor: 3.95, sill: 0.7, head: 0.45, bay: 1.35, blade: [0.25, '#9ba19c'], foot: [6.2, '#3f4446', '#62797c'], rim: '#a3a9a8' };
const steel: Dress = { wall: '#a9b4b5', tex: TEXTURE.metal, glass: '#7fa7ad', skin: '#c3d2cd', floor: 3.85, sill: 0.95, head: 0.75, bay: 1.35, posts: [2.7, 0.22, 0.05, '#b9c3c3'], rim: '#8a9498', slope: 'glass', sloped: '#5c7480', roof: '#75736d', foot: [4.2, '#565d61', '#5f7681'] };
const rust: Dress = { wall: '#7a4a33', tex: TEXTURE.metal, glass: '#54656a', floor: 3.75, sill: 0.35, head: 0.5, bay: 1.5, posts: [3, 0.3, 0.42, '#7a4a33'], rim: '#5d3a2a', foot: [4.6, '#43352d', '#5c6c70'] };
const deck: Dress = { wall: '#9b978d', tex: TEXTURE.concrete, glass: '#4a5254', blind: true, roof: '#8f8b82', rim: '#8b877e', up: 0.9 };

export const DRESS: Record<string, Dress> = {
  'Keilaranta 1, torni': { wall: '#2b5cab', glass: '#56708a', floor: 3.65, sill: 1.35, head: 0.75, bay: 1.3, rim: '#dcdddb', slope: 'glass', sloped: '#5d86ad', other: (x, z, nx) => ((z > 634 && x > 188) || x < 176.5 || (x < 181 && z > 636) ? '#26292c' : Math.abs(nx) > 0.75 ? '#c9c8c2' : undefined), more: staggered },
  'Keilaranta 1, siipi': { wall: '#d9d9d5', glass: '#5d7480', floor: 3.65, sill: 1.05, head: 0.7, bay: 1.3, rim: '#d4d5d2', other: (_x, z) => (z > 636 ? '#26292c' : undefined) },
  'Keilaranta 3': green, 'Keilaranta 5': green, 'Keilaranta 7': { ...green, glass: '#4b7b8c' },
  'Keilaranta 4': brick((x, z) => z < 470 && x < 303), 'Keilaranta 6': brick((x, z, nx) => nx < -0.5 && z > 420), 'Keilaranta 8': brick((x) => x > 415),
  'Keilaranta 10': lsc, 'Keilaranta 12': lsc, 'Keilaranta 14': lsc, 'Keilaranta 14, pohjoinen': lsc, 'Keilaranta 16': lsc, 'Keilaranta 16, itäinen': lsc,
  'Keilaranta 9': { wall: '#d5cfbf', glass: '#5f6e70', floor: 3.2, sill: 0.9, head: 0.5, bay: 1.4, slope: 'tile', sloped: '#a5502f', rim: '#5f6b5f' },
  'Keilaranta 11': { wall: '#c9c4b7', glass: '#5f6e70', floor: 3.2, sill: 0.9, head: 0.6, rim: '#77736b' },
  'Keilaranta 13': htc, 'Keilaranta 15': htc, 'Keilaranta 17': htc, 'Keilaranta 19': htc, 'Keilaranta 21': htc, 'Keilaranta 23': htc,
  'Keilaranta 18': rust, 'Miestentie 5': { ...rust, wall: '#6b4531' }, 'Miestentie 7': { ...rust, wall: '#74503a', posts: undefined, blade: [0.42, '#7d563d'], sill: 0.6, head: 0.7 },
  'Miestentie 9': { wall: PANEL, glass: '#5d7378', floor: 3.55, sill: 0.8, head: 0.7, bay: 1.3, rim: '#c4c4be', other: (_x, _z, nx) => (nx < -0.8 ? '#c4873a' : undefined) },
  'Miestentie 3': { wall: '#b4aa9a', tex: TEXTURE.concrete, glass: '#5b6a6c', floor: 3.5, sill: 1.2, head: 0.7, bay: 1.4, rim: '#8b857b' },
  'Keilaniementie 10': { wall: '#d4d6d5', tex: TEXTURE.metal, glass: '#5d8fc0', floor: 3.85, sill: 0.5, head: 0.45, bay: 1.5, foot: [4.6, '#9fa8aa', '#6f9fc4'], rim: '#c9cccb', more: facets },
  'Keilaniemen metroasema, etelä': { wall: '#2f3335', tex: TEXTURE.metal, glass: '#4d5f66', floor: 4.5, sill: 0.2, head: 1.4, bay: 1.2, slope: 'metal', sloped: '#33383a', roof: '#3b4042', rim: '#25292b', doors: true, more: (m, t) => station(m, t, [94.5, 691.29], [98.88, 720.58], [88, 712], 20.7, [104.6, 713]) },
  'Keilaniemen metroasema, pohjoinen': { wall: '#33383a', tex: TEXTURE.metal, glass: '#4d5f66', floor: 4.5, sill: 0.2, head: 1.4, bay: 1.2, slope: 'metal', sloped: '#33383a', roof: '#4a4c4b', rim: '#25292b', doors: true, more: (m, t) => station(m, t, [144.96, 600.14], [136.55, 625.56], [132, 610], 12.5, [147.2, 616.6]) },
  'Keilaterassi, länsi': { wall: '#5a4c3e', tex: TEXTURE.wood, glass: '#6d8286', floor: 4.4, sill: 0.1, head: 0.9, bay: 1.6, roof: '#77664c', rim: '#4b4238', slope: 'metal', sloped: '#77664c' },
  'Keilaterassi, itä': { wall: '#5a4c3e', tex: TEXTURE.wood, glass: '#6d8286', floor: 4.4, sill: 0.1, head: 0.9, bay: 1.6, roof: '#77664c', rim: '#4b4238', slope: 'metal', sloped: '#77664c' },
  'Keilalahdentie 2': { ...steel, more: roundOne }, 'Keilalahdentie 4': { ...steel, more: grilles },
  'Keilalahdentie 6': { wall: '#8d9496', tex: TEXTURE.metal, glass: '#3a4043', floor: 2.8, sill: 1.0, head: 0.35, bay: 2.6, roof: '#8c8a84', rim: '#7d8587', slope: 'metal', sloped: '#8c8a84' },
  'Keilaranta 10, kansi': deck, 'Keilaranta 12, kansi': deck,
};

const flat = (s: Side): P2 => [-s.dz, s.dx];
/** One stretch of wall from `y0` to its top, which may slope, with storeys counted from `base`. */
function facade(m: Mesher, s: Side, y0: number, a: number, b: number, base: number, d: Dress, colour: THREE.Color, seed: number, atFoot: boolean, t: Terrain) {
  const F = d.floor ?? 3.6, top = Math.min(a, b), style = [STYLE.plain, d.tex ?? 0, 0.3], glass = C(d.glass), bay = d.bay ?? 1.35, [nx, nz] = flat(s);
  if (Math.abs(a - b) > 0.05) m.quad([s.at(0, 0, top), s.at(0, 0, a), s.at(s.len, 0, b), s.at(s.len, 0, top)], [nx, 0, nz], colour, [[0, 0, 0, 3], [0, a - top, 0, 3], [s.len, b - top, 0, 3], [s.len, 0, 0, 3]], style);
  if (top - y0 < 0.1) return;
  if (d.blind || s.len < 1.1 || top - y0 < 2.2) { pane(m, s, 0, s.len, y0, top, 0, colour, style); if (d.blind && d.posts) { const [gap, out, thick, c] = d.posts, n = Math.max(1, Math.round(s.len / gap)); for (let k = 0; k < n; k++) { const u = (s.len * (k + 0.5)) / n; beam(near(m), s, u - thick / 2, u + thick / 2, 0, out, Math.max(y0, base), top, C(c), METAL); } } return; }
  const foot = d.foot && atFoot ? d.foot : undefined, from = foot ? base + foot[0] : base;
  if (y0 < base) pane(m, s, 0, s.len, y0, base, 0, C(foot?.[1] ?? '#77736b'), [STYLE.plain, TEXTURE.concrete, 0.4]);
  if (foot && from < top) { const low = Math.max(y0, base); for (const q of stretches(s, t.venues, 0, 'lobby')) { window(m, s, q, low, from, -0.25, base, foot[0], (seed + q.u0 * 0.13) % 1); nameOf(m, s, q, from - 0.62, 0.05); } for (let k = 1, n = Math.round(s.len / 1.9); k < n; k++) beam(near(m), s, (s.len * k) / n - 0.03, (s.len * k) / n + 0.03, -0.26, -0.19, low, from, C('#2e3335'), METAL); beam(m, s, 0, s.len, -0.3, 0.02, from - 0.7, from, colour, style); for (let u = 0; u < s.len + 0.1; u += Math.max(3, s.len / Math.max(1, Math.round(s.len / 5.4)))) beam(m, s, Math.max(0, u - 0.22), Math.min(s.len, u + 0.22), -0.3, 0, base, from, C(foot[1]), FLAT); }
  // Storeys: a pane from end to end, with wall below and above it standing a hand's breadth out.
  const k0 = Math.max(0, Math.floor((Math.max(y0, from) - from) / F + 0.02)), rest = top - from - 0.3 - F * Math.floor((top - from - 0.3) / F + 0.05), count = Math.floor((top - from - 0.3) / F + 0.05) + (d.skin && rest > 1.2 ? 1 : 0), print = C(d.skin ?? d.wall);
  const edge = s.len > 6 ? 0.45 : 0.2;
  for (let k = k0; k < count; k++) {
    const y = from + k * F, lo = Math.max(y0, y), hi = k === count - 1 ? top : y + F; if (hi - lo < 1) continue;
    const g0 = Math.max(lo, y + (d.sill ?? 0.9)), g1 = Math.min(hi - (d.skin ? 0.35 : 0), y + F - (d.head ?? 0.6));
    if (g1 - g0 > 0.5) {
      if (d.rooms) for (const q of stretches(s, t.venues, k - k0 + (atFoot ? 0 : 1), d.rooms, k === count - 1)) window(m, s, q, g0, g1, -0.1, y, F, (seed + k * 0.137 + q.u0 * 0.13) % 1);
      else pane(m, s, 0, s.len, g0, g1, -0.1, glass, [STYLE.glazed, 3, (seed + k * 0.137) % 1], bay, g1 - g0 + 0.9);
      for (const [u0, u1] of [[0, edge], [s.len - edge, s.len]]) beam(m, s, u0, u1, -0.14, 0, g0, g1, colour, style);
      for (const [a, z] of [[lo, g0], [g1, hi]]) if (d.skin) pane(m, s, 0, s.len, a, z, 0, print, [STYLE.glazed, 3, 0.1], bay, z - a + 0.01); else pane(m, s, 0, s.len, a, z, 0, colour, style);
      m.face([s.at(0, 0, g0), s.at(s.len, 0, g0), s.at(s.len, -0.12, g0), s.at(0, -0.12, g0)], colour, FLAT); m.face([s.at(0, 0, g1), s.at(s.len, 0, g1), s.at(s.len, -0.12, g1), s.at(0, -0.12, g1)], colour, FLAT, false);
      if (d.blade) beam(m, s, 0.1, s.len - 0.1, 0, d.blade[0], g1 - 0.02, g1 + 0.05, C(d.blade[1]), METAL);
    } else pane(m, s, 0, s.len, lo, hi, 0, colour, style);
  }
  if (count <= k0) pane(m, s, 0, s.len, Math.max(y0, from), top, 0, colour, style);
  if (d.posts && s.len > 3) { const [gap, out, thick, c] = d.posts, n = Math.max(1, Math.round(s.len / gap)), low = Math.max(y0, from); for (let k = 0; k <= n; k++) { const u = Math.max(thick / 2, Math.min(s.len - thick / 2, (s.len * k) / n)); beam(m, s, u - thick / 2, u + thick / 2, -0.12, out, low, top, C(c), METAL); } }
}

/** Places on a sloping face: metres along it on the level, and up the slope. */
function lie(q: number[][]): number[][] {
  const [a, b, c] = q.map((p) => new THREE.Vector3(...(p as [number, number, number]))), n = b.clone().sub(a).cross(c.clone().sub(a)).normalize(); if (n.y < 0) n.negate();
  const across = new THREE.Vector3(n.z, 0, -n.x); if (across.length() < 0.02) across.set(1, 0, 0); across.normalize(); const up = new THREE.Vector3().crossVectors(n, across); const low = Math.min(...[a, b, c].map((p) => p.dot(up))); return [a, b, c].map((p) => [p.dot(across), p.dot(up) - low, 1.4, 2.4]);
}

/** A building of `MEASURED`, dressed by `DRESS`. */
export const office = (m: Mesher, b: Building, t: Terrain) => dressed(m, t, MEASURED[b.n!], DRESS[b.n!], b.n);
/** Masses measured by the city, dressed. */
export function dressed(m: Mesher, t: Terrain, parts: Part[], d: Dress, name = '') {
  const colour = C(d.wall), low = parts.flatMap((p) => p.w).filter((w) => w.length < 7), foot = low.map((w) => t.ground(w[0], w[1])), base = foot.length ? foot.reduce((s, v) => s + v, 0) / foot.length : Math.min(...parts.flatMap((p) => p.w).map((w) => w[6])); let top = 0;
  parts.forEach((p, i) => {
    const flatRing = p.r.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z))), all = p.r.flat(), edge = d.up ?? 0.35;
    for (const [, , y] of all) top = Math.max(top, y);
    for (const f of THREE.ShapeUtils.triangulateShape(flatRing[0], flatRing.slice(1))) {
      const q = f.map((k) => [all[k][0], all[k][2] - (p.s ? 0 : 0.02), all[k][1]]);
      if (!p.s) m.face(q, C(d.roof ?? '#6c6963'), [STYLE.roof, 0, 0.2]);
      else m.face(q, C(d.sloped ?? '#6c6963'), d.slope === 'glass' ? [STYLE.glazed, 3, 0.2] : d.slope === 'tile' ? [STYLE.tile, 0, 0.3] : [STYLE.sheet, 0, 0.3], true, lie(q));
    }
    for (const w of p.w) {
      const [x0, z0, a, x1, z1, c, on] = w, len = Math.hypot(x1 - x0, z1 - z0), into: P2 = [(z0 - z1) / len, (x1 - x0) / len], mid: P2 = [(x0 + x1) / 2, (z0 + z1) / 2], s = side([x0, z0], [x1, z1], [mid[0] + into[0], mid[1] + into[1]]), turned = Math.hypot(s.at(0, 0, 0)[0] - x0, s.at(0, 0, 0)[2] - z0) > 0.01, [ha, hb] = turned ? [c, a] : [a, c];
      const y0 = on == null ? Math.min(t.ground(x0, z0), t.ground(x1, z1), base) - 1.5 : on - 0.6, other = d.other?.(mid[0], mid[1], into[0], into[1]);
      facade(m, s, y0, ha, hb, on == null ? base : base + Math.max(0, Math.ceil((on - base) / (d.floor ?? 3.6) - 0.3)) * (d.floor ?? 3.6), d, other ? C(other) : colour, (i * 0.31 + mid[0] * 0.013) % 1 < 0 ? 0.4 : (i * 0.31 + mid[0] * 0.013) % 1, on == null, t);
      if (!p.s && Math.abs(ha - hb) < 0.05) beam(m, s, 0, s.len, -0.22, 0.05, ha - 0.25, ha + edge, C(d.rim ?? '#8d8f8e'), METAL);
    }
  });
  if (!d.doors) entrances(m, t, frontsOf(parts));
  // Machines on the largest level roofs.
  parts.filter((p) => !p.s).forEach((p, i) => {
    const r = p.r[0], xs = r.map((q) => q[0]), zs = r.map((q) => q[1]), size = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs)); if (size < 260 || d.blind || d.roof === '#77664c' || name === 'Keilalahdentie 6') return;
    const c: P2 = [r.reduce((s, q) => s + q[0], 0) / r.length, r.reduce((s, q) => s + q[1], 0) / r.length], y = r[0][2], f = near(m);
    if (!inside(r, c)) return;
    for (let k = 0; k < Math.min(6, size / 200); k++) { const a = k * 2.4 + i, x = c[0] + Math.cos(a) * (1.5 + k * 1.5), z = c[1] + Math.sin(a) * (1.5 + k * 1.5); if (!inside(r, [x, z])) continue; if (k % 2) column(f, x, z, 0.45, y, y + 1.1, C('#a7abab'), 10); else { m.face([[x - 1.2, y + 1.3, z - 0.8], [x + 1.2, y + 1.3, z - 0.8], [x + 1.2, y + 1.3, z + 0.8], [x - 1.2, y + 1.3, z + 0.8]], C('#969b9c'), METAL); for (const [p0, p1] of [[[-1.2, -0.8], [1.2, -0.8]], [[1.2, -0.8], [1.2, 0.8]], [[1.2, 0.8], [-1.2, 0.8]], [[-1.2, 0.8], [-1.2, -0.8]]]) m.face([[x + p0[0], y, z + p0[1]], [x + p0[0], y + 1.3, z + p0[1]], [x + p1[0], y + 1.3, z + p1[1]], [x + p1[0], y, z + p1[1]]], C('#8f9495'), METAL, false); } }
  });
  d.more?.(m, t, top);
}
export function inside(r: number[][], [x, z]: P2) { let n = false; r.forEach((a, i) => { const b = r[(i + 1) % r.length]; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) n = !n; }); return n; }

/** Folded white panels on the office at Keilaniementie 10: each second pane is half covered by a slanting sheet. */
function facets(m: Mesher, t: Terrain, top: number) {
  const f = near(m), white = C('#dfe1e0');
  for (const p of MEASURED['Keilaniementie 10']) for (const [x0, z0, a, x1, z1, , on] of p.w) {
    const len = Math.hypot(x1 - x0, z1 - z0); if (len < 5 || on != null || a < top - 1) continue; const ox = (z0 - z1) / len, oz = (x1 - x0) / len, s = side([x0, z0], [x1, z1], [(x0 + x1) / 2 + ox, (z0 + z1) / 2 + oz]), base = t.ground((x0 + x1) / 2 - ox, (z0 + z1) / 2 - oz) + 4.6, n = Math.round(len / 3);
    for (let y = base, j = 0; y + 3.85 < a + 0.4; y += 3.85, j++) for (let k = 0; k < n; k++) { const u0 = (len * k) / n + (j % 2 ? 0 : len / n / 2), u1 = Math.min(len, u0 + len / n / 2), h = Math.min(a, y + 3.85); if (u1 - u0 < 0.4) continue; f.face([s.at(u0, 0.03, y), s.at(u0, 0.03, h), s.at(u1, 0.45, h), s.at(u1, 0.45, y)], white, METAL, false); f.face([s.at(u1, 0.45, y), s.at(u1, 0.45, h), s.at(u1, 0, h), s.at(u1, 0, y)], C('#b9bcbb'), METAL, false); }
  }
}

/** Open grilles of steel that lean out over the edge of the high roofs of the Nokia House, and the glass bridge and screens between its parts. */
function overhang(m: Mesher, a: P2, b: P2, y: number, out: number) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, n = Math.round(len / 5), c = C('#9aa6a8'), f = near(m), at = (u: number, o: number, h: number) => [a[0] + ux * u + uz * o, h, a[1] + uz * u - ux * o];
  for (const o of [0.2, out]) strut(m, at(0, o, y), at(len, o, y + 0.05 * o), 0.1, c); for (let k = 0; k <= n; k++) { const u = (len * k) / n; strut(m, at(u, -1.5, y + 0.1), at(u, out, y), 0.08, c); strut(m, at(u, 0, y - 2.6), at(u, out * 0.8, y), 0.05, c); }
  for (let o = 0.5; o < out; o += 0.35) strut(f, at(0, o, y), at(len, o, y), 0.03, c);
}
/** The tall white slab at the south-east corner, ribbed from top to bottom, with the names of those who work there. */
const SLAB = { a: [123.6, 1340.3] as P2, b: [127, 1332.4] as P2, top: 38.4 };
function slab(m: Mesher, t: Terrain) {
  const s = side(SLAB.a, SLAB.b, [110, 1328]), y = t.ground(...SLAB.a), { top } = SLAB, white = C('#e3e6e4'), W = s.len, f = near(m);
  beam(m, s, 0, W, -1.3, 1.1, y - 1.5, top, white, SHEET); for (let h = y + 0.6; h < top - 0.2; h += 0.42) beam(f, s, 0, W, 1.09, 1.12, h - 0.02, h + 0.02, C('#b9bfbd'), FLAT);
  beam(m, s, 0.3, W - 0.3, 1.1, 1.18, top - 14.6, top - 8.9, C('#a9bccb'), METAL); // a sheet of cloth with an advertisement
  const name = (text: string, down: number, size: number, c: string) => { const [x, h, z] = s.at(1.1, 1.2, top - down); litSign(m, text, x, h, z, s.dx, s.dz, size, C(c)); };
  name('FORTUM', 2.4, 1.0, '#3f9f3c'); name('MICROSOFT', 5.0, 0.72, '#6b6f72'); name('TIETO', 7.6, 1.0, '#2c4a78'); beam(m, s, 1.1, W - 1.1, 1.1, 1.16, top - 3.6, top - 3.3, C('#23282b'), METAL);
  // Dark glass and small balconies between it and the front.
  const g = side([127, 1332.4], [135.4, 1334.9], [120, 1322]); for (let h = y + 4.2; h < 34; h += 3.85) { beam(m, g, 0.2, 3.4, 0, 1.3, h - 0.08, h + 0.04, C('#6f787a'), METAL); for (const e of [0.5, 1.05]) beam(f, g, 0.2, 3.4, 1.26, 1.3, h + e, h + e + 0.04, C('#4d5659'), METAL); }
}
function grilles(m: Mesher, t: Terrain) {
  slab(m, t);
  corridor(m, [92.4, 1268], [39.3, 1289.2], 8.2);
  // Pairs of points along the outer edges, seaward to the left as one walks.
  const low = 24.2, high = 36;
  overhang(m, [101.6, 1249.8], [118.9, 1209.3], low, 3); overhang(m, [148.4, 1282.8], [107.7, 1265.8], low, 3); overhang(m, [135.5, 1335.2], [152.9, 1294.7], low, 3);
  overhang(m, [45, 1225.1], [62.4, 1184.4], high, 1.2); overhang(m, [87.4, 1252.5], [49.7, 1236.2], high, 1.2); overhang(m, [78.8, 1310.4], [94.7, 1273.9], high, 1.2); overhang(m, [124.3, 1339.7], [83.9, 1321.9], high, 1.2);
}
function roundOne(m: Mesher) {
  corridor(m, [3, 1198.6], [63.3, 1174.9], 8.2);
  const c: P2 = [57.8, 1133.4], r = 36.3, f = near(m), grey = C('#9aa6a8');
  for (let k = 0; k < 44; k++) { const p = (q: number, o: number): P2 => { const a = 2.62 + (q / 44) * 3.05; return [c[0] + Math.cos(a) * (r + o), c[1] + Math.sin(a) * (r + o)]; }; for (const o of [0.2, 0.7, 1.2, 1.7]) { const [a, b] = [p(k, o), p(k + 1, o)]; strut(o > 1.5 ? m : f, [a[0], 35.2, a[1]], [b[0], 35.2, b[1]], 0.05, grey); } if (k % 2 === 0) { const [a, b] = [p(k, -1), p(k, 1.8)]; strut(m, [a[0], 35.3, a[1]], [b[0], 35.2, b[1]], 0.06, grey); } }
}

/** The way down to the metro, `at` metres along the wall from `a` to `b`, with its plate on a post at `post`. */
function station(m: Mesher, t: Terrain, a: P2, b: P2, behind: P2, at: number, post: P2) {
  const s = side(a, b, behind), turned = Math.hypot(s.at(0, 0, 0)[0] - a[0], s.at(0, 0, 0)[2] - a[1]) > 1, u = turned ? s.len - at : at, g = s.at(u, 1.6, 0);
  metroDoor(m, s, u, 4.4, t.ground(g[0], g[2]), 'KEILANIEMI'); metroSign(m, post[0], t.ground(...post), post[1], -s.dz, s.dx);
}

/** The long fronts of the tower at Keilaranta 1: blue panels and pale fins that step sideways from storey to storey, a dark storey on top, white edges round it all, and stairs of black steel outside the west end. */
function staggered(m: Mesher, t: Terrain) {
  const F = 3.65, lid = 49.98, blue = C('#1f52b4'), dark = C('#17191b'), white = C('#e2e3e0'), f = near(m);
  for (const [a, b, behind] of [[[187.17, 633.75], [218.08, 621.49], [196, 620]], [[174.65, 619.18], [211.41, 604.62], [196, 620]]] as [P2, P2, P2][]) {
    const s = side(a, b, behind), base = t.ground(...a), low = a[1] > 630 ? 21.2 : base + 0.4, n = Math.round(s.len / 1.3), first = Math.ceil((low - base) / F), last = Math.floor((lid - 3.9 - base) / F);
    for (let j = first; j < last; j++) for (let k = 0; k < n; k++) {
      const u0 = (s.len * k) / n, u1 = (s.len * (k + 1)) / n, y = base + j * F;
      if ((k + j) % 2) beam(m, s, u0, u1, 0, 0.07, y + 0.5, y + F - 0.35, blue, METAL); else beam(f, s, u0, u0 + 0.13, 0, 0.32, y + 0.2, y + F + 0.2, white, METAL);
    }
    beam(m, s, 0, s.len, 0, 0.1, lid - 3.9, lid - 0.5, blue, METAL); const r = s.dx > 0 ? [0.06, 0.64] : [0.36, 0.94];
    beam(m, s, s.len * r[0], s.len * r[1], 0.05, 0.16, lid - 3.5, lid - 0.9, dark, METAL); pane(m, s, s.len * (r[0] + 0.03), s.len * (r[1] - 0.03), lid - 2.9, lid - 1.2, 0.18, C('#4a5a66'), [STYLE.glazed, 3, 0.35], 1.8, 1.7);
    for (const [u0, u1] of [[-0.35, 0.3], [s.len - 0.3, s.len + 0.35]]) beam(m, s, u0, u1, -0.3, 0.5, low - 0.4, lid + 0.9, white, METAL); beam(m, s, -0.35, s.len + 0.35, -0.3, 0.5, lid + 0.45, lid + 0.9, white, METAL);
  }
  const s = side([172.05, 619.43], [179, 636.98], [196, 620]), foot = t.ground(170.5, 627), steel = C('#1d2022'), from = 5, to = 11.5;
  for (const u of [from, (from + to) / 2, to]) for (const o of [0.15, 1.7]) { const p = s.at(u, o, 0); column(m, p[0], p[2], 0.07, foot - 0.5, lid + 0.6, steel, 6); }
  for (let y = foot, k = 0; y + F < lid; y += F, k++) {
    const [p, q] = k % 2 ? [to - 1.1, from + 1.1] : [from + 1.1, to - 1.1]; strut(m, s.at(p, 0.95, y + 0.1), s.at(q, 0.95, y + F), 0.12, steel); strut(f, s.at(p, 1.65, y + 1.1), s.at(q, 1.65, y + F + 1), 0.03, steel);
    beam(m, s, from, to, 0.1, 1.75, y + F - 0.06, y + F, C('#33383a'), METAL); beam(f, s, from, to, 1.68, 1.72, y + F + 1, y + F + 1.05, steel, METAL);
  }
}
