// Dipoli after photographs: bands of nearly black copper hang out over the walls, under them stand tall windows in frames of pine with uneven bays, and heaps of split red granite lean against the foot.
// The roofs and their heights are those the city measured (`measured.ts`); the walls follow the building's outline on the map, for the measured ones cut straight across the court where Käpy stands.
import * as THREE from 'three';
import { stone } from '../boulders';
import type { Mesher } from '../buildings';
import type { Building } from '../data';
import type { Part } from '../keilaniemi/measured';
import { inside } from '../keilaniemi/offices';
import { plain } from '../keilaniemi/parts';
import { near } from '../north/masses';
import { beam, C, chance, clockwise, grow, METAL, outward, type P2, pane, type Side, side } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';

const COPPER = C('#1d2120'), WORN = C('#2b3230'), SEAM = C('#191e1d'), PINE = C('#7d4d2b'), BOARD = C('#35322b'), EAVES = C('#5a3b27'), GLASS = C('#5d6d72'), WOOD = [STYLE.plain, TEXTURE.wood, 0.4];
/** How a wall is made: under a deep band, at the prow with its high windows, copper to the ground, copper over the ways in, a strip of windows in copper, or the plain halls behind. */
type Kind = 'band' | 'prow' | 'shut' | 'entrance' | 'strip' | 'hall';
const KINDS: [Kind, number, number, number][] = [ // kind, a point near the middle of the wall, how far from it
  ['prow', 308, -363.3, 2.5], ['prow', 312, -361.2, 2], ['prow', 314.9, -364.6, 3], ['shut', 348, -408, 3], ['shut', 349, -403.6, 3], ['shut', 340, -389.2, 3], ['entrance', 324, -380.7, 3], ['entrance', 331, -387, 4], ['entrance', 318.7, -373.2, 2.5],
  ['strip', 253, -395.2, 4], ['strip', 256, -405.5, 4], ['strip', 339.8, -435, 6], ['shut', 344.4, -398, 3],
];
const kindOf = (x: number, z: number): Kind => KINDS.find(([, a, b, r]) => Math.hypot(a - x, b - z) < r)?.[0] ?? (z < -409 && x < 331 ? 'hall' : 'band');

/** The outline without its smallest corners. */
export const outline = (b: Building): P2[] => plain(clockwise(outward(b)), 0.5);
/** Height of the measured roofs over a point, the highest if there are several. */
function roofAt(parts: Part[], x: number, z: number): number {
  let best = -Infinity;
  for (const p of parts) { const r = p.r[0]; if (r[0][2] < 15 || !inside(r, [x, z])) continue; if (!p.s) { best = Math.max(best, r[0][2]); continue; }
    const v = r.map((q) => new THREE.Vector3(q[0], q[2], q[1])), n = new THREE.Vector3(); v.forEach((a, i) => { const q = v[(i + 1) % v.length]; n.x += (a.y - q.y) * (a.z + q.z); n.y += (a.z - q.z) * (a.x + q.x); n.z += (a.x - q.x) * (a.y + q.y); });
    if (Math.abs(n.y) > 1e-3) best = Math.max(best, Math.min(Math.max(...r.map((q) => q[2])), v[0].y - (n.x * (x - v[0].x) + n.z * (z - v[0].z)) / n.y)); }
  return best;
}
/** The measured roofs in pieces small enough to leave out what lies over the court. */
export function roofs(b: Building, parts: Part[]): Part[] {
  const ring = outline(b), out: Part[] = [];
  for (const p of parts) {
    if (p.r[0][0][2] < 15) continue; // the cellars
    const w = p.w.filter((q) => q[6] != null || inside(ring, [(q[0] + q[3]) / 2, (q[1] + q[4]) / 2]) && ring.every((a, i) => off(a, ring[(i + 1) % ring.length], (q[0] + q[3]) / 2, (q[1] + q[4]) / 2) > 1.2)).map((q) => (q[6] != null ? q : [...q.slice(0, 6), Math.min(q[2], q[5]) - 1.5]));
    out.push({ ...p, r: [[]], w });
    const all = p.r.flat(), flat = p.r.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z))), keep = (t: number[][], deep: number): void => {
      const c = [0, 1].map((k) => (t[0][k] + t[1][k] + t[2][k]) / 3) as P2, l = t.map((q, i) => Math.hypot(q[0] - t[(i + 1) % 3][0], q[1] - t[(i + 1) % 3][1])), long = l.indexOf(Math.max(...l)), clear = inside(ring, c), edge = Math.min(...ring.map((a, i) => off(a, ring[(i + 1) % ring.length], ...c)));
      if (l[long] < 1 || deep > 14 || edge > l[long]) { if (clear) out.push({ ...p, r: [t], w: [] }); return; }
      const a = t[long], q = t[(long + 1) % 3], o = t[(long + 2) % 3], mid = a.map((v, i) => (v + q[i]) / 2); keep([a, mid, o], deep + 1); keep([mid, q, o], deep + 1);
    };
    for (const f of THREE.ShapeUtils.triangulateShape(flat[0], flat.slice(1))) keep(f.map((k) => all[k]), 0);
  }
  return out;
}
/** How far a point is from a stretch of wall. */
function off(a: P2, b: P2, x: number, z: number) { const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / l)); return Math.hypot(a[0] + (b[0] - a[0]) * t - x, a[1] + (b[1] - a[1]) * t - z); }

/** Windows from post to post in frames of pine; the bays are of different breadth. */
function windows(m: Mesher, s: Side, u0: number, u1: number, y0: number, y1: number, seed: number, wide = 1.7, row = 0) {
  if (y1 - y0 < 0.4 || u1 - u0 < 0.3) return;
  const f = near(m), at = [u0]; for (let k = 0; at[at.length - 1] < u1 - wide * 0.9; k++) at.push(Math.min(u1, at[at.length - 1] + wide * (0.55 + 0.9 * chance(seed, k)))); if (at[at.length - 1] < u1) at.push(u1);
  pane(m, s, u0, u1, y0, y1, -0.12, GLASS, [STYLE.glazed, 3, seed % 1], u1 - u0, y1 - y0);
  for (const u of at) beam(m, s, Math.max(u0, u - 0.07), Math.min(u1, u + 0.07), -0.14, 0.05, y0, y1, PINE, WOOD);
  for (const y of row ? [y0, y0 + row, y1 - 0.1] : [y0, y1 - 0.1]) beam(row ? m : f, s, u0, u1, -0.14, 0.03, y, y + 0.1, PINE, WOOD);
  // A small pane that opens in every other bay.
  if (!row) for (let k = 1; k < at.length; k += 2) if (at[k] - at[k - 1] > 0.9) beam(f, s, at[k - 1], at[k], -0.14, 0.02, y0 + 0.42, y0 + 0.5, PINE, WOOD);
}

export function dipoli(m: Mesher, b: Building, t: Terrain, parts: Part[]) {
  const ring = outline(b), n = ring.length, f = near(m);
  const edges = ring.map((p, i) => {
    const q = ring[(i + 1) % n], len = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len, kind = kindOf((p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    const top = (u: number) => { for (const o of [0.5, 1, 1.8, 3]) { const y = roofAt(parts, p[0] + ux * u - uz * o, p[1] + uz * u + ux * o); if (y > 0) return y; } return NaN; };
    let a = top(Math.min(0.4, len / 3)), c = top(len - Math.min(0.4, len / 3)); a = Number.isNaN(a) ? c : a; c = Number.isNaN(c) ? a : c;
    return { p, q, len, kind, a, c };
  });
  const out = { band: 0.95, prow: 0.95, entrance: 0.95, strip: 0.5, shut: 0.4, hall: 0.4 }, rings = new Map([...new Set(Object.values(out))].map((o) => [o, grow(ring, o)]));
  edges.forEach(({ p, q, len, kind, a, c }, i) => {
    if (Number.isNaN(a) || len < 0.05) return;
    const s = side(p, q, [(p[0] + q[0]) / 2 - (q[1] - p[1]) / len, (p[1] + q[1]) / 2 + (q[0] - p[0]) / len]), turned = Math.hypot(s.at(0, 0, 0)[0] - p[0], s.at(0, 0, 0)[2] - p[1]) > 0.01, [ta, tc] = turned ? [c, a] : [a, c], seed = 0.13 + ((i * 0.377) % 0.8);
    const g = [0, 0.5, 1].map((k) => { const v = s.at(len * k, 0.6, 0); return t.ground(v[0], v[2]); }), low = Math.min(...g), high = Math.max(...g), top = Math.min(a, c), o = out[kind], R = rings.get(o)!;
    // The band: its outer face, the boards beneath it and the cap over the edge of the roof.
    const drop = kind === 'band' ? Math.min(3.3, (top - high) * 0.36) : kind === 'prow' ? 2.3 : kind === 'entrance' ? top - high - 3.5 : kind === 'strip' ? (top - high) * 0.38 : kind === 'hall' ? 1.5 : top - low + 0.8;
    const A = turned ? R[(i + 1) % n] : R[i], B = turned ? R[i] : R[(i + 1) % n], up = 0.4, at = (P: P2, y: number) => [P[0], y, P[1]], copper = COPPER.clone().lerp(WORN, chance(seed, 3) * 0.8), S = [STYLE.metal, 0, 0.2], [pa, pc] = turned ? [q, p] : [p, q], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    m.face([at(A, ta - drop), at(A, ta + up), at(B, tc + up), at(B, tc - drop)], copper, S, false, [[0, 0], [0, drop + up], [L, drop + up], [L, 0]]);
    m.face([at(A, ta - drop), at(B, tc - drop), at(pc, tc - drop), at(pa, ta - drop)], EAVES, WOOD, false, [[0, 0], [L, 0], [L, o], [0, o]]);
    const ia = s.at(0, -1, 0), ic = s.at(len, -1, 0); m.face([at(A, ta + up), at(B, tc + up), [ic[0], tc + up, ic[2]], [ia[0], ta + up, ia[2]]], copper, METAL); m.face([[ia[0], ta + up, ia[2]], [ic[0], tc + up, ic[2]], [ic[0], tc - 0.3, ic[2]], [ia[0], ta - 0.3, ia[2]]], copper, METAL, false);
    m.face([at(A, ta - drop), at(A, ta + up), at(pa, ta + up), at(pa, ta - drop)], copper, S, false); m.face([at(pc, tc - drop), at(pc, tc + up), at(B, tc + up), at(B, tc - drop)], copper, S, false);
    // Lying sheets, a hand's length high.
    const nx = -s.dz * 0.012, nz = s.dx * 0.012; for (let y = 0.35; y < drop + up; y += 0.36) f.face([[A[0] + nx, ta + up - y - 0.03, A[1] + nz], [A[0] + nx, ta + up - y, A[1] + nz], [B[0] + nx, tc + up - y, B[1] + nz], [B[0] + nx, tc + up - y - 0.03, B[1] + nz]], SEAM, METAL, false);
    if (kind === 'shut') return;
    // What stands under it.
    const y1 = (u: number) => ta + ((tc - ta) * u) / len - drop, end = Math.min(y1(0), y1(len)), solid = (lo: number, hi: number, z = 0) => { if (hi - lo > 0.02) beam(m, s, 0, len, -0.1, z, lo, hi, BOARD, WOOD); };
    pane(m, s, 0, len, low - 1.5, Math.max(...[ta, tc]) - drop + 0.05, -0.16, BOARD, WOOD);
    if (kind === 'entrance') { pane(m, s, 0, len, high + 0.1, end, -0.1, GLASS, [STYLE.glazed, 3, seed], 1.2, 2.4); for (let u = 0; u < len + 0.1; u += Math.max(1, len / Math.max(1, Math.round(len / 1.25)))) beam(m, s, Math.max(0, u - 0.05), Math.min(len, u + 0.05), -0.12, 0.02, high, end, PINE, WOOD); solid(high + 2.35, high + 2.55); return; }
    if (kind === 'strip') { const y = high + (end - high) * 0.42; solid(low - 1, y); windows(m, s, 0.3, len - 0.3, y, y + 1.9, seed, 2.2); solid(y + 1.9, end); return; }
    if (kind === 'prow') {
      // Tall glass over a row of low panes, on a box of copper that stands out over the dark ground floor.
      const foot = high + 2.5; pane(m, s, 0, len, high, foot, -0.12, C('#2d3432'), [STYLE.glazed, 3, seed], 1.9, 2.5); beam(m, s, -0.5, len + 0.5, -0.1, 0.7, foot, foot + 0.75, COPPER, METAL); beam(f, s, -0.5, len + 0.5, 0.69, 0.71, foot + 0.35, foot + 0.38, SEAM, METAL);
      windows(m, s, 0, len, foot + 0.75, end, seed, 1.35, 1.25); return;
    }
    const storeys = Math.max(1, Math.round((end - high - 0.9) / 3.1)), rise = kind === 'hall' ? 0.5 : 1.2, F = (end - high - rise) / storeys; solid(low - 1, high + rise);
    for (let k = 0; k < storeys; k++) { const y = high + rise + k * F; windows(m, s, 0, len, y, y + F - 0.55, seed + k * 0.19, kind === 'hall' ? 1.3 : 1.7); solid(y + F - 0.55, y + F, 0.12); }
  });
  for (const r of rubble(b, t)) split(m, r, t);
}

export interface Block { x: number; z: number; y: number; r: number; seed: number }
/** Where the heaps of stone lie: along the walls of the southern half wherever the ground before them is moss or wood, not a way. */
export function rubble(b: Building, t: Terrain): Block[] {
  const ring = outline(b), list: Block[] = [], soft = new Set([0, 5, 6, 7, 8, 11]), free = (x: number, z: number) => soft.has(t.surface(x, z)) && !inside(ring, [x, z]);
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len, kind = kindOf((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); if (len < 1.2 || kind === 'hall' || kind === 'entrance' || kind === 'shut' || p[1] < -412) return;
    for (let row = 0; row < 4; row++) for (let u = 0.3 + (row % 2) * 0.4; u < len; u += 0.85) {
      const k = i * 97 + row * 31 + u * 7, o = 0.35 + row * 0.62 + 0.25 * chance(k, 1), x = p[0] + ux * u + uz * o, z = p[1] + uz * u - ux * o; if (row === 3 && chance(k, 6) < 0.45) continue;
      if (![[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].every(([a, c]) => (Math.hypot(a, c) && row === 0) || free(x + a, z + c))) continue;
      const r = 0.4 + 0.3 * chance(k, 2) + (row > 1 && chance(k, 10) < 0.4 ? 0.35 : 0); list.push({ x, z, y: t.ground(x, z) + Math.max(0.12, 1.55 - row * 0.5), r, seed: k });
    }
  });
  // One without others below to lean on lies on the ground.
  for (const b of list) { const g = t.ground(b.x, b.z); if (b.y - g > b.r && list.filter((o) => o.y < b.y - 0.2 && Math.hypot(o.x - b.x, o.z - b.z) < 1.1).length < 2) b.y = g + b.r * 0.35; }
  return list;
}
/** The shared stones that were split from rock, corner by corner: every face has one normal, so the edges are sharp. */
let shapes: { p: number[]; n: number[] }[][] | null = null;
const blocks = () => (shapes ??= Array.from({ length: 6 }, (_, k) => { const g = stone(6 + k, 4).toNonIndexed(); g.computeVertexNormals(); const { position: a, normal: b } = g.attributes; return Array.from({ length: a.count }, (_, i) => ({ p: [a.getX(i), a.getY(i), a.getZ(i)], n: [b.getX(i), b.getY(i), b.getZ(i)] })); }));
/** A block split from the rock, leaning on its neighbours. */
function split(m: Mesher, { x, z, y, r, seed }: Block, t: Terrain) {
  const c = C(['#66544d', '#6a5e57', '#625c55', '#5d4a44'][Math.floor(chance(seed, 7) * 4)]).multiplyScalar(0.8 + 0.35 * chance(seed, 8)), GRANITE = [STYLE.plain, TEXTURE.concrete, 0.4], size = r * 1.35;
  const turned = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((chance(seed, 4) - 0.5) * 1.3, seed * 1.7, (chance(seed, 5) - 0.5) * 1.3)), v = new THREE.Vector3(), n = new THREE.Vector3();
  let axis = 0;
  blocks()[Math.floor(chance(seed, 3) * 6)].forEach((q, i) => {
    v.fromArray(q.p).multiplyScalar(size).applyMatrix4(turned); n.fromArray(q.n).applyMatrix4(turned);
    if (i % 3 === 0) axis = Math.abs(n.y) > 0.6 ? 1 : Math.abs(n.x) > Math.abs(n.z) ? 0 : 2; // one way to lay the texture on all three corners
    const w = axis === 1 ? [x + v.x, z + v.z + 4000] : [axis === 0 ? z + v.z : x + v.x, y + v.y + 20];
    m.vertex([x + v.x, y + v.y, z + v.z], [n.x, n.y, n.z], c, [...w, 0, 3], GRANITE);
  });
  // Down to the ground, so that nothing floats where the heap is high.
  if (y - r * 0.5 > t.ground(x, z)) for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283, b = ((k + 1) / 5) * 6.283, w = r * 0.8, e = t.ground(x, z) - 0.3; m.face([[x + Math.cos(a) * w, e, z + Math.sin(a) * w], [x + Math.cos(b) * w, e, z + Math.sin(b) * w], [x + Math.cos(b) * w * 0.8, y, z + Math.sin(b) * w * 0.8], [x + Math.cos(a) * w * 0.8, y, z + Math.sin(a) * w * 0.8]], c, [STYLE.plain, TEXTURE.concrete, 0.4], false); }
}
