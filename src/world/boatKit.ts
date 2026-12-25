// Pieces that boats are made of: hulls from their lines, rails, people sitting, flags.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// --- Shapes. All face +z with the waterline at y 0; port is +x. `aMore`: how much light comes through (sails), and what glows at night.
export const extra = (g: THREE.BufferGeometry, cloth = 0, glow = 0) => { const n = g.attributes.position.count, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = cloth; a[i * 2 + 1] = glow; } g.setAttribute('aMore', new THREE.BufferAttribute(a, 2)); return g; };
export const paint = (g: THREE.BufferGeometry, colour: string, cloth = 0, glow = 0) => { const c = new THREE.Color(colour), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return extra(g, cloth, glow); };
export const soft = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, r = 0.03, glow = 0) => paint(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w * 0.45, h * 0.45, d * 0.45)).translate(x, y, z), c, 0, glow);
export const rod = (points: number[][], r: number, c: string, sides = 5) => paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q as [number, number, number])), false, 'catmullrom', 0.1), Math.max(1, (points.length - 1) * 3), r, sides), c);
export const ball = (r: number, x: number, y: number, z: number, c: string, sx = 1, sy = 1, sz = 1) => paint(new THREE.SphereGeometry(r, 10, 8).scale(sx, sy, sz).translate(x, y, z), c);
export const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; }))!;
export const WHITE = '#eceeec', STEEL = '#b9bfc1', TEAK = '#a07a50', DARK = '#1b2328', CREAM = '#dfdbcd';

export interface Lines { long: number; wide: number; /** Height of the side at the stern, amidships and at the bow. */ side: [number, number, number]; /** Share of the full width at the stern; how fine the bow is; how far it leans forwards. */ stern: number; fine: number; rake: number }
/** Half width and height of the deck's edge at `t`, 0 stern to 1 bow. */
export const rim = (l: Lines, t: number) => { const aft = l.stern + (1 - l.stern) * Math.sin(Math.min(1, t / 0.45) * Math.PI * 0.5), fore = 1 - Math.max(0, (t - 0.45) / 0.55) ** l.fine; return { w: Math.max(0.015, l.wide * aft * fore), y: t < 0.45 ? l.side[1] + (l.side[0] - l.side[1]) * (1 - t / 0.45) ** 2 : l.side[1] + (l.side[2] - l.side[1]) * ((t - 0.45) / 0.55) ** 1.7, z: -l.long + 2 * l.long * t }; };
/** A hull with bottom paint, a line above the water and a band below the deck, and the deck itself; in an open boat the floor lies `sunk` below the edge. */
export function hull(l: Lines, colour: string, band: string, deck: string, N = 30, sunk = 0) {
  const K = 0.45, out: THREE.BufferGeometry[] = [], quad = (o: number[], a: number[], b: number[], c: number[], d: number[]) => o.push(...a, ...b, ...c, ...a, ...c, ...d);
  // Round below, upright amidships, flared towards the bow; the stem leans forwards.
  const at = (t: number, y: number, s: number) => { const r = rim(l, t), a = Math.max(0, Math.min(1, (y + K) / (r.y + K))), p = 0.16 + 0.75 * Math.max(0, (t - 0.35) / 0.65) ** 1.5; return [s * r.w * a ** p, y, r.z - (r.y - y) * l.rake * t ** 6 * 1.0]; };
  const levels = (t: number) => { const y = rim(l, t).y; return [-K + 0.02, -0.2, 0.05, 0.11, 0.11 + (y - 0.11) * 0.4, y - 0.17, y - 0.10, y]; }, colours = ['#5b2420', '#5b2420', band, colour, colour, band, colour];
  colours.forEach((c, k) => {
    const o: number[] = [];
    for (const s of [-1, 1]) for (let i = 0; i < N; i++) { const t = i / N, u = (i + 1) / N, q = [at(t, levels(t)[k], s), at(u, levels(u)[k], s), at(u, levels(u)[k + 1], s), at(t, levels(t)[k + 1], s)]; quad(o, ...((s > 0 ? q : q.reverse()) as [number[], number[], number[], number[]])); }
    const a = [at(0, levels(0)[k], 1), at(0, levels(0)[k], -1), at(0, levels(0)[k + 1], -1), at(0, levels(0)[k + 1], 1)]; quad(o, ...(a.reverse() as [number[], number[], number[], number[]]));
    const g = mergeVertices(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(o, 3)), 1e-3); g.computeVertexNormals(); out.push(paint(g, c));
  });
  const o: number[] = []; for (let i = 0; i < N; i++) for (const s of [-1, 1]) { const a = rim(l, i / N), b = rim(l, (i + 1) / N), open = sunk > 0 && i + 1 <= N * 0.76, in_ = open ? 0.80 : 0.97, y = open ? -sunk : -0.03, m = open ? -sunk : 0.04, q = [[0, a.y + m, a.z], [s * a.w * in_, a.y + y, a.z], [s * b.w * in_, b.y + y, b.z], [0, b.y + m, b.z]]; quad(o, ...((s > 0 ? q : q.reverse()) as [number[], number[], number[], number[]]));
    if (open) { const e = [[s * a.w * in_, a.y - sunk, a.z], [s * a.w * 0.96, a.y, a.z], [s * b.w * 0.96, b.y, b.z], [s * b.w * in_, b.y - sunk, b.z]]; quad(o, ...((s > 0 ? e : e.reverse()) as [number[], number[], number[], number[]]));
      if (i + 2 > N * 0.76) quad(o, [0, b.y - sunk, b.z], [s * b.w * in_, b.y - sunk, b.z], [s * b.w * 0.96, b.y, b.z], [0, b.y + 0.04, b.z]); } } // under the foredeck
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(o, 3)); g.computeVertexNormals(); out.push(paint(g, deck));
  // Toe rail along the edge.
  if (N > 20) for (const s of [-1, 1]) out.push(rod(Array.from({ length: 12 }, (_, i) => { const r = rim(l, i / 11.2); return [s * r.w, r.y + 0.01, r.z]; }), 0.028, deck === TEAK ? TEAK : STEEL, 4));
  return out;
}
/** Wire rail on posts from `from` to `to` along both sides. */
export const guard = (l: Lines, from: number, to: number, n: number, up: number) => [-1, 1].flatMap((s) => {
  const p = (t: number, h: number) => { const r = rim(l, t); return [s * r.w * 0.95, r.y + h, r.z]; }, ts = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  return [rod(ts.map((t) => p(t, up)), 0.012, STEEL, 4), rod(ts.map((t) => p(t, up * 0.5)), 0.008, STEEL, 3), ...ts.map((t) => rod([p(t, 0), p(t, up)], 0.014, STEEL, 4))];
});
/** Someone sitting at x, y (the seat), z, facing `turn`. */
export function sitter(x: number, y: number, z: number, turn: number, jacket: string, vest: string, hair: string) {
  const g = [paint(new THREE.CapsuleGeometry(0.17, 0.32, 3, 10).scale(1, 1, 0.75).rotateX(0.12).translate(0, 0.36, 0), jacket), paint(new THREE.CapsuleGeometry(0.18, 0.18, 3, 10).scale(1.04, 1, 0.86).rotateX(0.12).translate(0, 0.42, 0.01), vest), ball(0.105, 0, 0.83, 0.05, '#c79a7c', 0.92, 1.15, 1), ball(0.115, 0, 0.87, 0.03, hair, 0.95, 0.95, 1)];
  for (const s of [-1, 1]) g.push(rod([[s * 0.1, 0.08, 0], [s * 0.12, 0.12, 0.40], [s * 0.12, -0.3, 0.46]], 0.075, '#2a3038', 6), rod([[s * 0.2, 0.56, 0], [s * 0.27, 0.32, 0.10], [s * 0.15, 0.27, 0.34]], 0.05, jacket, 6));
  return g.map((q) => q.rotateY(turn).translate(x, y, z));
}

/** Finland's flag on a staff at the stern. */
export const flag = (y: number, z: number, k = 1) => [rod([[0, y, z], [0, y + 1.15 * k, z - 0.35 * k]], 0.014 * k, TEAK), ...[[0, 0.16, '#eef0ee'], [0.16, 0.12, '#1c4f9c'], [0.28, 0.16, '#eef0ee']].flatMap(([d, h, c]) => { const q = (dz: number, dy: number, w: number, tall: number, colour: string) => paint(new THREE.PlaneGeometry(w * k, tall * k, 6, 1).rotateY(Math.PI / 2).translate(0, y + dy * k, z + dz * k), colour, 0.8); const up = 1.08 - (d as number) - (h as number) / 2; return c === '#1c4f9c' ? [q(-0.72, up, 0.74, h as number, c)] : [q(-0.44, up, 0.18, h as number, c as string), q(-0.59, up, 0.12, h as number, '#1c4f9c'), q(-0.87, up, 0.44, h as number, c as string)]; })];
