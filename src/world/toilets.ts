// Toilets, from what the map tags `amenity=toilets`: huts get as many entrances side by side as they have, each with a sign and a lamp, and cabins for hire stand by themselves. Which is where is in `src/areas/`.
import * as THREE from 'three';
import { box, type Mesher } from './buildings';
import type { Building } from './data';
import type { Cover } from './groundMap';
import { beam, C, FLAT, METAL, sidesOf, sign, type P2, type Side } from './shapes';
import { STYLE, TEXTURE } from './styles';
import { SURFACES } from './surfaces';
import { inRing, type Terrain } from './terrain';

export interface Toilet {
  /** A point inside the hut, or the middle of the row of cabins. */
  at: P2;
  /** A point outside from which the entrances are seen. */
  to: P2;
  /** Doors side by side. */
  doors?: number;
  /** Not for everyone: a plain door with a small plate, and no lamp. */
  own?: true;
  /** Metres that a roof over the entrances reaches out. */
  roof?: number;
  /** What the hut looks like where the map does not say, or says less. */
  wall?: Partial<Pick<Building, 'm' | 'c' | 'k' | 'r' | 'h' | 'u'>>;
  /** Cabins of plastic instead of a hut. */
  cabins?: number;
}
export const toiletIn = (b: Building, list: Toilet[] = []) => list.find((t) => !t.cabins && inRing(...t.at, b.p));

const LAMP = [STYLE.metal, 1, 0.2], SHADE = C('#d9d4c4'), PLATE = C('#1f4e86'), WHITE = C('#e9ebe6'), LEAF = C('#5b6a63'), TRIM = C('#d5d2c8'), HANDLE = C('#b4b8ba'), SILL = C('#a39f96'), W = 0.98, H = 2.08, LIFT = 0.05;

/** The wall the entrances are in: the nearest to where they are seen from. */
function wallOf(b: Building, t: Toilet): Side {
  const all = sidesOf(b.p as P2[]).filter((s) => s.len > 1.4), far = (s: Side) => { const p = s.at(s.len / 2, 0, 0); return Math.hypot(p[0] - t.to[0], p[2] - t.to[1]); };
  return all.sort((p, q) => far(p) - far(q))[0];
}
/** Middles of the doors along a wall. */
const middles = (s: Side, n: number) => { const step = Math.min(1.9, (s.len - 0.5) / n); return Array.from({ length: n }, (_, i) => s.len / 2 + (i - (n - 1) / 2) * step); };

/** A flat piece on the face of a sign, from points along and up. */
const flat = (m: Mesher, s: Side, u: number, y: number, o: number, p: [number, number][], c: THREE.Color) => m.face(p.map(([a, b]) => s.at(u + a, o, y + b)), c, FLAT, false);
/** Someone standing, 0.2 m tall: in trousers, in a skirt, or in a wheelchair's place a child. */
function figure(m: Mesher, s: Side, u: number, y: number, o: number, skirt: boolean) {
  const disc = Array.from({ length: 10 }, (_, k): [number, number] => { const a = (-k / 10) * Math.PI * 2; return [Math.cos(a) * 0.021, 0.182 + Math.sin(a) * 0.021]; });
  flat(m, s, u, y, o, disc, WHITE); flat(m, s, u, y, o, skirt ? [[-0.05, 0.055], [-0.017, 0.152], [0.017, 0.152], [0.05, 0.055]] : [[-0.032, 0.075], [-0.032, 0.152], [0.032, 0.152], [0.032, 0.075]], WHITE);
  for (const e of [-0.015, 0.015]) flat(m, s, u + e, y, o, [[-0.01, 0], [-0.01, 0.08], [0.01, 0.08], [0.01, 0]], WHITE);
}
/** A blue plate with letters and figures. */
function plate(m: Mesher, s: Side, u: number, y: number, small: boolean) {
  const w = small ? 0.1 : 0.19, h = small ? 0.09 : 0.26; beam(m, s, u - w, u + w, 0, 0.018, y - h, y + h, PLATE, METAL);
  const size = small ? 0.1 : 0.15, p = s.at(u - size * 0.8, 0.02, y + (small ? -size / 2 : 0.05)); sign(m, 'WC', p[0], p[1], p[2], s.dx, s.dz, size, WHITE);
  if (!small) for (const [e, skirt] of [[-0.07, false], [0.07, true]] as [number, boolean][]) figure(m, s, u + e, y - 0.215, 0.024, skirt);
}

export function privy(m: Mesher, b: Building, t: Terrain, wc: Toilet) {
  const f = m.fine ?? m, s = wallOf(b, wc), n = wc.doors ?? 1, us = middles(s, n), ground = (u: number) => { const p = s.at(u, 0.6, 0); return t.ground(p[0], p[2]); };
  for (const [i, u] of us.entries()) {
    const g = ground(u), y0 = g + LIFT, a = u - W / 2, e = u + W / 2, hinge = i % 2 ? 1 : -1; // doors side by side open away from each other
    beam(m, s, a, e, 0, 0.035, y0, y0 + H, wc.own ? LEAF.clone().lerp(C('#6b5a44'), 0.7) : LEAF, wc.own ? [STYLE.plain, TEXTURE.wood, 0.3] : METAL);
    for (const [p, q] of [[a - 0.09, a], [e, e + 0.09]]) beam(f, s, p, q, 0, 0.075, y0 - 0.03, y0 + H + 0.09, TRIM, METAL); beam(f, s, a, e, 0, 0.075, y0 + H, y0 + H + 0.09, TRIM, METAL);
    beam(m, s, a - 0.15, e + 0.15, 0, 0.42, g - 0.4, y0, SILL, [STYLE.plain, TEXTURE.concrete, 0.4]);
    const h = u - hinge * (W / 2 - 0.1); beam(f, s, h - 0.03, h + 0.03, 0.035, 0.045, y0 + 0.92, y0 + 1.14, HANDLE, METAL); beam(f, s, Math.min(h, h + hinge * 0.13), Math.max(h, h + hinge * 0.13), 0.07, 0.088, y0 + 1.03, y0 + 1.05, HANDLE, METAL); beam(f, s, h - 0.008, h + 0.008, 0.04, 0.08, y0 + 1.03, y0 + 1.05, HANDLE, METAL);
    if (wc.own) { plate(f, s, u, y0 + 1.62, true); continue; }
    beam(f, s, h - 0.022, h + 0.022, 0.035, 0.044, y0 + 0.96, y0 + 0.985, C('#3f8a4c'), METAL); // green: nobody inside
    beam(f, s, a + 0.02, e - 0.02, 0.035, 0.04, y0 + 0.01, y0 + 0.2, HANDLE, METAL); plate(f, s, n > 1 ? u : u + W / 2 + 0.36, n > 1 ? y0 + 1.6 : y0 + 1.7, n > 1);
    beam(f, s, u - 0.14, u + 0.14, 0, 0.1, y0 + H + 0.13, y0 + H + 0.23, SHADE, LAMP);
  }
  if (n > 1) plate(f, s, (us[0] + us[1]) / 2, ground((us[0] + us[1]) / 2) + 1.62 + LIFT, false);
  if (wc.roof) {
    // A light roof over the way along the doors, on brackets.
    const y = ground(us[0]) + 2.62, c = C(wc.wall?.k?.[1] ?? '#55585a'), r = wc.roof, L = s.len, p = (u: number, o: number, h: number) => s.at(u, o, h), rise = 0.12;
    m.face([p(-0.35, -0.1, y + rise), p(L + 0.35, -0.1, y + rise), p(L + 0.35, r, y), p(-0.35, r, y)], c, [STYLE.sheet, 0, 0.3], true, [[0, 1], [L, 1], [L, 0], [0, 0]]);
    m.face([p(-0.35, -0.1, y + rise - 0.07), p(-0.35, r, y - 0.07), p(L + 0.35, r, y - 0.07), p(L + 0.35, -0.1, y + rise - 0.07)], TRIM, [STYLE.plain, TEXTURE.wood, 0.3], false);
    beam(m, s, -0.35, L + 0.35, r - 0.03, r, y - 0.12, y + 0.02, TRIM, METAL); for (const u of [-0.35, L + 0.32]) beam(m, s, u, u + 0.03, 0, r, y - 0.1, y + rise * 0.6, TRIM, METAL);
    for (const u of [0.1, L * 0.26, L * 0.74, L - 0.1]) { beam(f, s, u - 0.04, u + 0.04, 0, r - 0.06, y - 0.13, y - 0.05, TRIM, [STYLE.plain, TEXTURE.wood, 0.3]); f.face([p(u, 0.02, y - 0.75), p(u, 0.02, y - 0.65), p(u, 0.8, y - 0.1), p(u, 0.7, y - 0.1)], TRIM, FLAT, false); f.face([p(u, 0.7, y - 0.1), p(u, 0.8, y - 0.1), p(u, 0.02, y - 0.65), p(u, 0.02, y - 0.75)], TRIM, FLAT, false); }
  }
}

/** Where the cabins of a row stand, and the way along the row and out of the doors. */
function row(c: Toilet) {
  const d = Math.hypot(c.to[0] - c.at[0], c.to[1] - c.at[1]), out: P2 = [(c.to[0] - c.at[0]) / d, (c.to[1] - c.at[1]) / d], n = c.cabins ?? 1;
  return { out, at: Array.from({ length: n }, (_, i): P2 => { const k = (i - (n - 1) / 2) * 1.3; return [c.at[0] - out[1] * k, c.at[1] + out[0] * k]; }) };
}
/** Cabins of moulded plastic, 1.12 m square: ribbed walls, a pale roof that lets light in, a door with its sign, a vent. */
export function cabins(m: Mesher, t: Terrain, c: Toilet) {
  const { out, at } = row(c), f = m.fine ?? m, skin = C('#2f6f57'), pale = C('#d6dad3'), dark = C('#23302b'), r = 0.56;
  for (const [x, z] of at) {
    const y = t.ground(x, z), u: P2 = [-out[1], out[0]], ring = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([p, q]): P2 => [x + u[0] * p + out[0] * q, z + u[1] * p + out[1] * q]), front = sidesOf(ring).sort((p, q) => { const d = (s: Side) => { const v = s.at(s.len / 2, 0, 0); return Math.hypot(v[0] - c.to[0], v[2] - c.to[1]); }; return d(p) - d(q); })[0];
    box(m, x, z, u[0], u[1], r + 0.03, r + 0.03, y - 0.1, y + 0.14, dark, 0.3, STYLE.plain); box(m, x, z, u[0], u[1], r, r, y + 0.14, y + 2.08, skin, 0.3, STYLE.metal); box(m, x, z, u[0], u[1], r + 0.03, r + 0.03, y + 2.08, y + 2.2, pale, 0.3, STYLE.metal); box(m, x, z, u[0], u[1], r - 0.12, r - 0.12, y + 2.2, y + 2.3, pale, 0.3, STYLE.metal);
    for (const s of sidesOf(ring)) { for (const k of [0, s.len - 0.09]) beam(f, s, k, k + 0.09, 0, 0.025, y + 0.14, y + 2.08, skin.clone().multiplyScalar(0.8), METAL); if (s.dx !== front.dx || s.dz !== front.dz) for (let k = 0.25; k < s.len - 0.2; k += 0.16) beam(f, s, k, k + 0.05, 0, 0.012, y + 0.25, y + 1.75, skin.clone().multiplyScalar(0.9), METAL); }
    beam(f, front, 0.16, front.len - 0.16, 0, 0.022, y + 0.18, y + 1.98, pale.clone().multiplyScalar(0.92), METAL); beam(f, front, front.len - 0.3, front.len - 0.21, 0.022, 0.05, y + 1.0, y + 1.12, dark, METAL); beam(f, front, front.len - 0.29, front.len - 0.22, 0.022, 0.03, y + 1.15, y + 1.18, C('#3f8a4c'), METAL);
    plate(f, { ...front, at: (p, o, h) => front.at(p, o + 0.02, h) }, front.len / 2, y + 1.6, true); beam(f, front, 0.3, front.len - 0.3, 0.022, 0.03, y + 1.84, y + 1.92, dark, METAL);
  }
}
/** What stops people: the cabins, which the map has no building for, and the handrails. */
export const cabinLines = (list: Toilet[] = []): P2[][] => list.flatMap((c) => (c.cabins ? row(c).at.flatMap(([x, z]): P2[][] => { const { out } = row(c), p = (a: number, b: number): P2 => [x - out[1] * a + out[0] * b, z + out[0] * a + out[1] * b]; return [[p(-0.5, -0.5), p(0.5, -0.5), p(0.5, 0.5), p(-0.5, 0.5), p(-0.5, -0.5)]]; }) : []));
/** Paving before the doors, so that no undergrowth stands there. */
export const wcCovers = (list: Toilet[] = [], houses: Building[]): Cover[] => list.filter((c) => !c.own && !c.cabins).flatMap((c) => { const b = houses.find((h) => inRing(...c.at, h.p)); if (!b) return []; const s = wallOf(b, c), us = middles(s, c.doors ?? 1), p = (u: number, o: number) => { const q = s.at(u, o, 0); return [q[0], q[2]]; }, a = us[0] - 0.8, e = us[us.length - 1] + 0.8; return [{ k: SURFACES.indexOf('paver'), p: [p(a, -0.1), p(e, -0.1), p(e, 1.3), p(a, -0.1), p(e, 1.3), p(a, 1.3)].flat() }]; });
/** The lamps over the doors, for the map of lamplight. */
export const wcGlow = (list: Toilet[] = [], houses: Building[], t: Terrain): [number, number, number, number, number][] => list.filter((c) => !c.own && !c.cabins).flatMap((c) => { const b = houses.find((h) => inRing(...c.at, h.p)); if (!b) return []; const s = wallOf(b, c), p = s.at(s.len / 2, 0.5, 0); return [[p[0], p[2], t.ground(p[0], p[2]) + 2.2, 2.2, 0.22] as [number, number, number, number, number]]; });
