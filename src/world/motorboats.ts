// Boats with engines: a small open boat, a rubber boat, an open seven-metre one, a cabin boat and a big motor yacht. All face +z, waterline at y 0, port +x.
// The same shapes lie at the piers: without people, with ropes ashore, and simpler ones to be seen from afar (`fine` false).
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { ball, CREAM, DARK, flag, guard, hull, join, type Lines, paint, rim, rod, sitter, soft, STEEL, TEAK, WHITE } from './boatKit';

/** How a boat is shown: lying at a pier with nobody aboard, and whether its small parts are wanted. */
export interface Shown { moored?: boolean; fine?: boolean }
const both = (f: (s: number) => THREE.BufferGeometry[]) => [-1, 1].flatMap(f), ROPE = '#d6d2c4', SEAT = '#3b4147';

/** One height of a deckhouse: y, back, front and half width. */
type Level = [number, number, number, number];
/** A deckhouse from the plan at several heights: straight sides and back, a front rounded over `nose` times its half width. */
function house(levels: Level[], nose: number, colour: string, { cap = true, back = true, glow = 0, n = 8 } = {}): THREE.BufferGeometry[] {
  const plan = ([y, z0, z1, w]: Level) => { const f = Math.min(nose * w, z1 - z0 - 0.02), side: number[][] = [[w, y, z0], ...Array.from({ length: n + 1 }, (_, k) => { const a = (k / n) * Math.PI * 0.5; return [w * Math.cos(a) ** 0.8, y, z1 - f + f * Math.sin(a)]; })]; side[side.length - 1][0] = 0; return [...side, ...side.slice(0, -1).reverse().map(([x, h, z]) => [-x, h, z])]; };
  const make = (o: number[], smooth: boolean) => { let g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(o, 3)) as THREE.BufferGeometry; if (smooth) g = mergeVertices(g, 1e-3); g.computeVertexNormals(); return paint(g, colour, 0, glow); };
  const rings = levels.map(plan), skin: number[] = [], flat: number[] = [];
  for (let j = 0; j + 1 < rings.length; j++) { const a = rings[j], b = rings[j + 1], m = a.length - 1; for (let i = 0; i < m; i++) skin.push(...a[i], ...b[i], ...b[i + 1], ...a[i], ...b[i + 1], ...a[i + 1]); if (back) flat.push(...a[m], ...b[m], ...b[0], ...a[m], ...b[0], ...a[0]); }
  if (cap) { const t = rings[rings.length - 1], [y, z0, z1] = levels[levels.length - 1], c = [0, y, (z0 + z1) / 2]; for (let i = 0; i < t.length; i++) flat.push(...c, ...t[(i + 1) % t.length], ...t[i]); }
  return [make(skin, true), ...(flat.length ? [make(flat, false)] : [])];
}
const between = (l: Level[], y: number): Level => { let i = 0; while (i < l.length - 2 && y > l[i + 1][0]) i++; const a = l[i], b = l[i + 1], t = (y - a[0]) / (b[0] - a[0]); return a.map((v, k) => v + (b[k] - v) * t) as Level; };
/** A band of glass round a house between two heights, from `from` metres ahead of its back, with posts at `posts`. */
function glazed(l: Level[], y0: number, y1: number, nose: number, from: number, posts: number[], fine: boolean, glow = 0) {
  const out = ([y, z0, z1, w]: Level): Level => [y, z0 + from, z1 + 0.015, w + 0.015], a = out(between(l, y0)), b = out(between(l, y1));
  return [...house([a, b], nose, DARK, { cap: false, back: false, glow, n: fine ? 8 : 4 }), ...(fine ? both((s) => posts.map((z) => rod([[s * (a[3] + 0.005), y0, z], [s * (b[3] + 0.005), y1, z - 0.06]], 0.03, WHITE, 5))) : [])];
}
/** An outboard engine hung on the stern at `z`; `k` is its size. */
const outboard = (z: number, y: number, k: number, x = 0) => [soft(0.40 * k, 0.52 * k, 0.48 * k, x, y + 0.30 * k, z - 0.22 * k, '#16191b', 0.12 * k), soft(0.41 * k, 0.05 * k, 0.38 * k, x, y + 0.24 * k, z - 0.22 * k, '#8d9598', 0.01), soft(0.17 * k, 0.95 * k, 0.21 * k, x, y - 0.35 * k, z - 0.22 * k, '#16191b', 0.05)];
/** Ropes to the pier ahead and to a buoy astern, and fenders. */
function ropes(l: Lines): THREE.BufferGeometry[] {
  const y = l.side[2], z = l.long * 0.86, end = l.long + 0.55;
  return [...both((s) => [rod([[s * 0.08, y + 0.04, z], [s * 0.4, y * 0.55 + 0.38, (z + end) / 2], [s * 0.8, 0.79, end]], 0.012, ROPE, 5), ...[0.3, 0.55].map((t) => { const r = rim(l, t); return paint(new THREE.CapsuleGeometry(0.09, 0.3, 3, 8).translate(s * (r.w + 0.08), r.y - 0.35, r.z), t < 0.4 ? '#26426b' : '#e8e6de'); })]), rod([[0.6 * l.wide, l.side[0], -l.long + 0.2], [0.4, l.side[0] * 0.4, -l.long - 0.6], [0.2, -0.12, -l.long - 1.4]], 0.011, ROPE, 5)];
}

/** An open boat of under five metres for fishing or a trip to an islet. */
export function skiff(colour: string, { moored = false, fine = true }: Shown = {}): THREE.BufferGeometry {
  const l: Lines = { long: 2.35, wide: 0.90, side: [0.50, 0.52, 0.78], stern: 0.88, fine: 2.2, rake: 0.5 }, inside = colour > '#a' ? '#c9c8c0' : '#d7d5cb';
  return join([...hull(l, colour, colour > '#a' ? '#2c4a68' : '#e3e3dd', inside, fine ? 26 : 8, 0.36), ...[-1.45, -0.35, 0.75].map((z) => soft(2 * rim(l, (z + l.long) / (2 * l.long)).w * 0.92, 0.04, 0.27, 0, 0.42, z, TEAK, 0.015)), soft(1.5, 0.5, 0.05, 0, 0.28, -2.31, inside, 0.01), ...outboard(-2.32, 0.52, 0.8),
    ...(fine ? [soft(0.9, 0.02, 2.9, 0, 0.19, -0.4, '#8d8a80', 0.005), rod([[0.05, 0.78, -2.3], [0.12, 0.84, -1.75]], 0.02, DARK), soft(0.32, 0.22, 0.24, -0.42, 0.30, -1.95, '#b5342a', 0.05), ...both((s) => [rod([[s * 0.40, 0.46, -1.2], [s * 0.38, 0.50, 1.2]], 0.022, TEAK), soft(0.12, 0.02, 0.4, s * 0.38, 0.50, 1.35, TEAK, 0.005)])] : []),
    ...(moored ? (fine ? ropes(l) : []) : [...sitter(0.22, 0.44, -1.45, 0, '#4b5a3c', '#d9862c', '#5a4632'), ...sitter(-0.05, 0.44, 0.72, Math.PI, '#8a2f35', '#c23b2b', '#c7a467')])]);
}

/** A rubber boat with a steering stand in the middle. */
export function rib(colour: string, { moored = false, fine = true }: Shown = {}): THREE.BufferGeometry {
  const l: Lines = { long: 2.95, wide: 0.98, side: [0.55, 0.58, 0.95], stern: 0.96, fine: 2.6, rake: 0.5 }, n = fine ? 13 : 6;
  const tube = (s: number) => { const p = Array.from({ length: n }, (_, i) => { const q = rim(l, (i / (n - 1)) * 0.985); return [s * q.w * 1.0, q.y - 0.02, q.z]; }); p[0][2] -= 0.35; p[n - 1][0] = 0; return p; };
  return join([...hull(l, '#dfe1de', '#dfe1de', '#6d7274', fine ? 24 : 8), ...both((s) => [rod(tube(s), 0.235, colour, fine ? 12 : 6), paint(new THREE.SphereGeometry(0.235, 10, 8).translate(...(tube(s)[0] as [number, number, number])), colour), ...(fine ? [rod(tube(s).map(([x, y, z]) => [x + s * 0.235, y, z]), 0.03, '#d8dad6', 4), ...[-1.6, -0.4, 0.8].map((z) => rod([[s * 0.95, 0.80, z - 0.2], [s * 0.95, 0.87, z], [s * 0.95, 0.80, z + 0.2]], 0.014, '#1b2328', 4))] : [])]),
    paint(new THREE.SphereGeometry(0.24, 10, 8).translate(...(tube(1)[n - 1] as [number, number, number])), colour), soft(0.62, 0.72, 0.5, 0, 0.95, 0.15, WHITE, 0.08), soft(0.52, 0.34, 0.03, 0, 1.42, 0.30, DARK, 0.01), soft(0.55, 0.42, 1.15, 0, 0.80, -0.85, SEAT, 0.08), ...outboard(-2.95, 0.72, 1.05),
    ...(fine ? [paint(new THREE.TorusGeometry(0.17, 0.016, 5, 18).rotateX(-0.5).translate(0, 1.30, -0.15), DARK), rod([[-0.75, 0.6, -2.35], [-0.70, 1.85, -2.5], [0.70, 1.85, -2.5], [0.75, 0.6, -2.35]], 0.03, STEEL, 6)] : []),
    ...(moored ? (fine ? ropes(l) : []) : [...sitter(0, 1.03, -0.62, 0, '#20262b', '#d9632c', '#2c2521'), ...sitter(0, 1.03, -1.2, 0, '#2f5d73', '#d9632c', '#8c6c45')])]);
}

/** Whoever steers the cabin boat, as far as one sees them through its dark panes: head and shoulders behind the side windows and the windscreen. */
export const atHelm = (x: number) => [...both((s) => [ball(0.20, s * 1.128, 1.72, -0.12, '#3a4853', 0.09, 0.95, 1), ball(0.105, s * 1.086, 2.02, -0.08, '#7c5e4c', 0.12, 1.15, 0.95), ball(0.108, s * 1.078, 2.08, -0.11, '#3b2c22', 0.13, 0.7, 1)]),
  ball(0.22, x, 1.70, 0.90, '#3a4853', 1.05, 0.8, 0.12), ball(0.105, x, 2.00, 0.60, '#7c5e4c', 0.95, 1.1, 0.28)];

/** A cabin boat of nine metres. */
export function cruiser(colour: string, { moored = false, fine = true }: Shown = {}): THREE.BufferGeometry {
  const l: Lines = { long: 4.4, wide: 1.5, side: [0.95, 1.08, 1.55], stern: 0.92, fine: 2.5, rake: 0.65 }, light = colour > '#a';
  const low: Level[] = [[1.0, -0.6, 3.2, 1.05], [1.42, -0.6, 2.75, 0.98], [1.52, -0.6, 2.5, 0.90]], top: Level[] = [[1.05, -1.5, 1.35, 1.18], [1.55, -1.5, 1.05, 1.14], [2.42, -1.5, 0.15, 1.02]];
  return join([...hull(l, colour, light ? '#27486f' : '#d9dcd9', CREAM, fine ? 30 : 9), ...house(low, 1.3, WHITE, { n: fine ? 8 : 4 }), ...house(top, 0.55, WHITE, { n: fine ? 8 : 4 }), ...glazed(top, 1.58, 2.28, 0.55, 0.25, [-0.75, 0.0], fine, 0.8), soft(2.25, 0.07, 2.35, 0, 2.46, -0.95, WHITE, 0.03),
    soft(2.1, 0.03, 2.1, 0, 1.06, -2.9, TEAK, 0.01), soft(2.1, 0.40, 0.5, 0, 1.24, -3.85, SEAT, 0.1), soft(1.9, 0.07, 0.6, 0, 0.32, -4.7, TEAK, 0.02),
    ...(fine ? [...guard(l, 0.52, 0.985, 6, 0.55), rod([[-0.5, 2.5, -1.6], [-0.42, 2.95, -1.85], [0.42, 2.95, -1.85], [0.5, 2.5, -1.6]], 0.035, WHITE, 6), rod([[0, 2.95, -1.85], [0, 3.6, -1.95]], 0.018, WHITE), paint(new THREE.CylinderGeometry(0.22, 0.24, 0.16, 14).translate(0, 3.05, -1.80), WHITE), ...both((s) => [rod([[s * 0.985, 1.24, 0.95], [s * 0.93, 1.25, 1.75]], 0.06, DARK, 6), rod([[s * 0.95, 2.52, -0.3], [s * 0.95, 2.52, -1.9]], 0.018, STEEL)]), soft(0.5, 0.03, 0.5, 0, 1.53, 1.35, DARK, 0.01), ...flag(1.1, -4.2, 0.85)] : []),
    ...(moored ? (fine ? ropes(l) : []) : [...atHelm(-0.42), ...sitter(-0.55, 1.46, -3.75, 0, '#c9c4b6', '#37506b', '#8c6c45'), ...sitter(0.5, 1.46, -3.75, 0.2, '#a8473c', '#a8473c', '#33281f')])]);
}

/** A motor yacht of twenty-one metres: two decks, a steering place on the roof and a bathing platform. */
export function grand(colour: string, { moored = false, fine = true }: Shown = {}): THREE.BufferGeometry {
  const l: Lines = { long: 10.4, wide: 2.75, side: [1.75, 2.0, 3.0], stern: 0.93, fine: 2.5, rake: 0.75 }, n = fine ? 10 : 5, parts: THREE.BufferGeometry[] = [];
  const main: Level[] = [[1.9, -6.2, 4.6, 2.28], [2.6, -6.2, 3.6, 2.22], [4.05, -6.2, 1.3, 2.05]], fore: Level[] = [[2.1, 1.0, 7.3, 1.75], [2.75, 1.0, 6.4, 1.62], [2.9, 1.0, 6.1, 1.5]], wing: Level[] = [[4.02, -8.0, 1.5, 2.42], [4.18, -8.0, 1.6, 2.46]], fly: Level[] = [[4.18, -5.6, 0.7, 1.95], [4.85, -5.6, 0.95, 2.05]];
  parts.push(...hull(l, colour, colour > '#a' ? '#1d2c3c' : '#d9dcd9', TEAK, fine ? 40 : 12), ...house(fore, 1.3, WHITE, { n }), ...house(main, 0.7, WHITE, { n }), ...glazed(main, 2.62, 3.72, 0.7, 0.35, [-4.2, -2.3, -0.4], fine, 1), soft(2.7, 1.75, 0.04, 0, 2.95, -6.21, DARK, 0.02, 0.8), soft(0.05, 1.75, 0.05, 0, 2.95, -6.24, WHITE), ...house(wing, 0.6, WHITE, { n }), ...house(fly, 0.7, WHITE, { n, cap: false }), ...glazed([[4.85, -5.6, 0.95, 2.05], [5.25, -5.6, 0.55, 1.95]], 4.86, 5.22, 0.7, 4.4, [], fine));
  // Hull windows, bathing platform with steps, the arch with radar, sunshade over the steering place.
  parts.push(...both((s) => [-3.4, -1.7, 0.6, 2.4].flatMap((z) => { const r = rim(l, (z + l.long) / (2 * l.long)); return [soft(0.05, 0.34, 1.15, s * (r.w * 0.955), 1.15, z, DARK, 0.02, 0.8)]; })), soft(4.6, 0.10, 1.5, 0, 0.42, -11.0, TEAK, 0.04), soft(3.9, 0.45, 0.9, 0, 2.2, -8.9, '#e4e1d6', 0.15), soft(1.7, 0.08, 1.1, 0, 2.55, -7.5, TEAK, 0.03), soft(3.2, 0.10, 3.6, 0, 6.42, -2.6, WHITE, 0.04));
  parts.push(...both((s) => [rod([[s * 2.0, 4.2, -5.4], [s * 1.75, 5.7, -4.7], [s * 1.45, 6.4, -4.1]], 0.11, WHITE, 8), rod([[s * 1.5, 4.9, -0.6], [s * 1.45, 6.4, -1.1]], 0.045, STEEL, 6), rod([[s * 2.3, 1.8, -7.8], [s * 2.25, 4.05, -7.9]], 0.07, WHITE, 6)]), soft(2.9, 0.5, 0.75, 0, 4.45, -4.9, '#e4e1d6', 0.15), soft(0.7, 0.45, 2.4, 1.45, 4.42, -3.4, '#e4e1d6', 0.14), soft(1.4, 0.55, 0.5, -0.5, 4.6, 0.05, WHITE, 0.1));
  if (fine) parts.push(...guard(l, 0.42, 0.985, 13, 0.8), ...house([[6.47, -3.6, -2.9, 0.33], [6.72, -3.55, -2.95, 0.28]], 1, WHITE), rod([[0, 6.45, -3.9], [0, 8.6, -4.2]], 0.045, WHITE, 6), rod([[-0.55, 7.5, -4.05], [0.55, 7.5, -4.05]], 0.03, WHITE), soft(1.25, 0.10, 0.14, 0, 6.95, -3.95, WHITE, 0.03), ...both((s) => [paint(new THREE.SphereGeometry(0.27, 12, 8).translate(s * 0.9, 6.68, -3.6), WHITE), rod([[s * 1.35, 0.5, -11.0], [s * 1.5, 1.2, -10.7], [s * 1.7, 1.85, -10.3]], 0.03, STEEL), ...[0, 1, 2, 3].map((k) => soft(0.75, 0.05, 0.28, s * 1.95, 0.75 + k * 0.32, -10.75 + k * 0.22, TEAK, 0.01)), rod([[s * 2.4, 4.9, -5.6], [s * 2.4, 4.9, -7.9], [0, 4.9, -7.95]], 0.022, STEEL), ...[-5.6, -6.8, -7.9].map((z) => rod([[s * 2.4, 4.18, z], [s * 2.4, 4.9, z]], 0.02, STEEL))]), soft(0.9, 0.05, 1.9, 0, 2.93, 4.4, '#e4e1d6', 0.02), paint(new THREE.TorusGeometry(0.2, 0.018, 5, 18).rotateX(-0.6).translate(-0.5, 5.0, -0.28), DARK), ...flag(2.0, -10.2, 1.5));
  if (moored) { if (fine) parts.push(...both((s) => [-6, -1, 4].map((z) => paint(new THREE.CapsuleGeometry(0.2, 0.7, 4, 10).translate(s * (rim(l, (z + l.long) / (2 * l.long)).w + 0.12), 0.75, z), '#1d2c3c'))), ...[[8.4, 11.6], [-9.8, -11.8]].map(([z, to]) => rod([[z > 0 ? 0.8 : 2.4, z > 0 ? 2.7 : 1.8, z], [2.6, 1.4, (z + to) / 2], [3.6, 0.8, to]], 0.02, ROPE, 5))); }
  else parts.push(...sitter(-0.5, 4.55, -0.75, 0, '#e8e8e4', '#e8e8e4', '#33281f'), ...sitter(1.4, 4.66, -3.0, -Math.PI / 2, '#37506b', '#37506b', '#a88657'), ...sitter(1.4, 4.66, -3.9, -Math.PI / 2, '#c0584a', '#c0584a', '#4a3828'), ...sitter(-0.7, 2.44, -8.8, 0, '#d2cdbf', '#d2cdbf', '#241d19'));
  return join(parts);
}

/** Seven metres, open, with a windscreen and a big outboard. */
export function motor(colour: string): THREE.BufferGeometry {
  const l: Lines = { long: 3.5, wide: 1.22, side: [0.72, 0.80, 1.12], stern: 0.93, fine: 2.4, rake: 0.7 }, light = colour > '#a';
  const pane = (x0: number, z0: number, x1: number, z1: number, lean: number) => { const g = new THREE.BufferGeometry(), y = 1.05, h = 0.62; g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y, z0, x1, y, z1, x1 * 0.9, y + h, z1 - lean, x0, y, z0, x1 * 0.9, y + h, z1 - lean, x0 * 0.9, y + h, z0 - lean], 3)); g.computeVertexNormals(); return paint(g, DARK); };
  return join([...hull(l, colour, light ? '#7d2a2a' : '#d9dcd9', CREAM), soft(1.7, 0.34, 1.9, 0, 0.98, 0.75, WHITE, 0.14), soft(1.5, 0.04, 3.0, 0, 0.80, -1.6, '#8d7a62'),
    pane(-0.82, 0.55, 0.82, 0.55, 0.42), pane(0.82, 0.55, 0.98, -0.5, 0.2), pane(-0.98, -0.5, -0.82, 0.55, 0.2), rod([[-0.98, 1.05, -0.5], [-0.88, 1.68, -0.7], [-0.74, 1.68, 0.13], [0.74, 1.68, 0.13], [0.88, 1.68, -0.7], [0.98, 1.05, -0.5]], 0.022, STEEL),
    soft(0.55, 0.42, 0.45, -0.42, 1.0, -0.65, '#3b4147', 0.1), soft(0.55, 0.42, 0.45, 0.42, 1.0, -0.65, '#3b4147', 0.1), soft(1.7, 0.36, 0.5, 0, 0.96, -2.7, '#3b4147', 0.1), soft(1.7, 0.34, 0.14, 0, 1.18, -2.98, '#3b4147', 0.07),
    soft(0.44, 0.60, 0.5, 0, 1.18, -3.72, '#16191b', 0.16), soft(0.2, 0.9, 0.24, 0, 0.45, -3.72, '#16191b', 0.05), rod([[-0.62, 0.95, 1.9], [-0.55, 1.30, 2.2], [-0.3, 1.45, 2.95], [0, 1.5, 3.3], [0.3, 1.45, 2.95], [0.55, 1.30, 2.2], [0.62, 0.95, 1.9]], 0.018, STEEL), ...[-1, 1].map((s) => rod([[s * 0.3, 1.0, 2.75], [s * 0.3, 1.45, 2.95]], 0.016, STEEL)), rod([[0, 0.8, -3.2], [0, 2.3, -3.25]], 0.02, STEEL),
    ...sitter(-0.42, 1.2, -0.62, 0, '#26313b', '#c23b2b', '#4a3828'), ...sitter(0.42, 1.2, -0.62, 0, '#c9c4b6', '#2d5c7c', '#2a2320'), ...flag(0.8, -3.35, 0.7)]);
}
