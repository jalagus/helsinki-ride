// Pieces for the offices of Keilaniemi: curtains of coated glass, fins and bands before them, roofs with their machines, and lattices of steel.
import * as THREE from 'three';
import { box, type Mesher } from '../buildings';
import type { Plan } from '../kit';
import { near } from '../north/masses';
import { beam, C, cap, clockwise, FLAT, METAL, type P2, pane, type Side, sidesOf } from '../shapes';
import { STYLE, TEXTURE } from '../styles';

export const CAST = [STYLE.plain, TEXTURE.concrete, 0.4], SHEET = [STYLE.plain, TEXTURE.metal, 0.3];
export const STEEL = C('#8f979b'), BLACK = C('#1d2022'), WHITE = C('#d9d8d2'), GRAVEL = C('#6f6d68');

/** Glass from edge to edge on a wall: `tint` is the colour of its coating, `bay` the width of a pane and `floor` the height of a storey, counted from `y0`. */
export const curtain = (m: Mesher, s: Side, y0: number, y1: number, tint: THREE.Color, bay: number, floor: number, seed: number, o = 0, u0 = 0, u1 = s.len) => pane(m, s, u0, u1, y0, y1, o, tint, [STYLE.glazed, 3, seed], bay, floor);
/** Upright fins, `gap` metres apart, with one at each end. */
export function fins(m: Mesher, s: Side, y0: number, y1: number, gap: number, out: number, thick: number, c: THREE.Color, o = 0, u0 = 0, u1 = s.len) {
  const n = Math.max(1, Math.round((u1 - u0) / gap)); for (let k = 0; k <= n; k++) { const u = u0 + ((u1 - u0) * k) / n; beam(m, s, u - thick / 2, u + thick / 2, o, o + out, y0, y1, c, METAL); }
}
/** Level bands at the edge of every storey. */
export function bands(m: Mesher, s: Side, y0: number, y1: number, floor: number, low: number, high: number, out: number, c: THREE.Color, style = FLAT, o = 0, u0 = 0, u1 = s.len) {
  for (let y = y0; y < y1 + 0.01; y += floor) { const a = Math.max(y0, y - low), b = Math.min(y1, y + high); if (b - a > 0.05) beam(m, s, u0 - (o ? 0 : out), u1 + (o ? 0 : out), o, o + out, a, b, c, style); }
}
/** Two crossed bars between two uprights, repeated upwards. */
export function lattice(m: Mesher, a: P2, b: P2, y0: number, y1: number, step: number, r: number, c: THREE.Color) {
  for (let y = y0, k = 0; y + step <= y1 + 0.01; y += step, k++) for (const [p, q] of k % 2 ? [[a, b]] : [[b, a]]) strut(m, [p[0], y, p[1]], [q[0], y + step, q[1]], r, c);
}
/** A square bar between any two points. */
export function strut(m: Mesher, a: number[], b: number[], r: number, c: THREE.Color, style = METAL) {
  const p = new THREE.Vector3(...(a as [number, number, number])), q = new THREE.Vector3(...(b as [number, number, number])), d = q.clone().sub(p).normalize(), side = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(r), up = new THREE.Vector3().crossVectors(side, d).normalize().multiplyScalar(r);
  const at = (o: THREE.Vector3, i: number, j: number) => o.clone().addScaledVector(side, i).addScaledVector(up, j).toArray(); const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  ring.forEach(([i, j], k) => { const [u, v] = ring[(k + 1) % 4]; m.face([at(p, i, j), at(q, i, j), at(q, u, v), at(p, u, v)], c, style, false); });
}
/** A round post. */
export function column(m: Mesher, x: number, z: number, r: number, y0: number, y1: number, c: THREE.Color, sides = 12, style: number[] = METAL) {
  const at = (k: number, y: number) => { const a = (k / sides) * Math.PI * 2; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; };
  for (let k = 0; k < sides; k++) m.face([at(k, y0), at(k, y1), at(k + 1, y1), at(k + 1, y0)], c, style, false);
  m.face(Array.from({ length: sides }, (_, k) => at(k, y1)), c, style);
}
/** A flat roof behind its edge: gravel or felt, and the upstand round it. */
export function flatRoof(m: Mesher, ring: P2[], y: number, edge: THREE.Color, rim = 0.7, c = GRAVEL) { const r = clockwise(ring); cap(m, r, y, c); for (const s of sidesOf(r)) { beam(m, s, 0, s.len, -0.25, 0.04, y - 0.3, y + rim, edge, METAL); } }
/** Machines on a roof: a few cooling units in a row, ducts and hatches, always the same for the same place. */
export function machines(m: Mesher, a: Plan, u0: number, u1: number, v0: number, v1: number, y: number, seed = 1) {
  const f = near(m), r = (k: number) => { const v = Math.sin(seed * 12.9 + k * 78.2) * 43758.5; return v - Math.floor(v); }, w = u1 - u0, d = v1 - v0, n = Math.max(1, Math.round((w * d) / 90));
  for (let k = 0; k < n; k++) {
    const u = u0 + w * (0.15 + 0.7 * r(k)), v = v0 + d * (0.12 + (0.76 * (k + 0.5)) / n), kind = r(k + 9), l = 0.8 + 1.6 * r(k + 5);
    if (kind < 0.45) { a.box(m, u, v, l, 1.05, y, y + 1.5, C('#a3a8aa'), STYLE.metal); for (let i = 0; i < 2; i++) { const [x, z] = a.p(u + (i - 0.5) * l, v); column(f, x, z, 0.42, y + 1.5, y + 1.66, C('#3b4043'), 10); } }
    else if (kind < 0.75) a.box(m, u, v, 0.45, d * 0.16, y + 0.2, y + 0.85, C('#b1b5b6'), STYLE.metal);
    else a.box(m, u, v, 0.9, 0.9, y, y + 1.1, C('#7e8385'), STYLE.metal);
  }
}
/** A ring without corners that jut out less than `least` metres. */
export function plain(ring: P2[], least: number): P2[] {
  let r = [...ring]; for (;;) { let best = Infinity, at = -1; r.forEach((p, i) => { const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, d = Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l; if (d < best) { best = d; at = i; } }); if (best >= least || r.length <= 4) return r; r = r.filter((_, i) => i !== at); }
}
/** The lowest and the highest ground along an outline. */
export function footOf(ring: P2[], ground: (x: number, z: number) => number): [number, number] { const g = ring.map(([x, z]) => ground(x, z)); return [Math.min(...g), Math.max(...g)]; }
export { box };
