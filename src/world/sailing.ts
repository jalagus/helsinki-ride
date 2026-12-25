// Boats under way round the island: yachts and dinghies under sail, motor boats and a small ferry. Each keeps to a loop
// over deep water and follows the clock alone, so where everyone is can be worked out for any moment (and is, in the tests).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Wake } from './post';
import { WIND, type Waves } from './waves';

type Kind = 'yacht' | 'dinghy' | 'motor' | 'ferry';
interface Boat { kind: Kind; hull: string; sail?: string; night?: true }
/** Corners of a loop, metres per second in a fair wind, and who sails it. With this wind, legs under sail can go anywhere but between south and west. */
export interface Loop { p: [number, number][]; pace: number; boats: Boat[] }
export const LOOPS: Loop[] = [
  // Off the beach, and further out.
  { p: [[-690, 640], [-690, 410], [-380, 410], [-385, 545], [-520, 560], [-514, 628]], pace: 1.7, boats: [{ kind: 'dinghy', hull: '#e9ebe8', sail: '#f3f2ec' }, { kind: 'dinghy', hull: '#c8402f', sail: '#f0eee6' }] },
  { p: [[-1160, 1400], [-1130, 760], [-680, 770], [-660, 1120], [-860, 1140], [-855, 1390]], pace: 3.1, boats: [{ kind: 'yacht', hull: '#e9ebe9', night: true }, { kind: 'yacht', hull: '#1d3350' }] },
  // South of Särkiniemi.
  { p: [[-420, 2050], [-380, 1590], [330, 1600], [340, 1820], [60, 1840], [68, 2060]], pace: 3.3, boats: [{ kind: 'yacht', hull: '#eceeec' }, { kind: 'yacht', hull: '#7a1f22', night: true }, { kind: 'yacht', hull: '#e4e0d4' }] },
  // East of Vattuniemi, and the fairway to the city.
  { p: [[790, 1430], [800, 960], [1185, 970], [1200, 1200], [1020, 1210], [1030, 1440]], pace: 3.0, boats: [{ kind: 'yacht', hull: '#eceeec', night: true }, { kind: 'yacht', hull: '#23455c' }] },
  { p: [[935, 850], [935, 330], [925, -190], [1130, -210], [1190, 180], [1195, 850]], pace: 4.6, boats: [{ kind: 'ferry', hull: '#eef0ee', night: true }] },
  { p: [[1000, 760], [1000, -60], [1080, -80], [1115, 250], [1120, 770]], pace: 7.2, boats: [{ kind: 'motor', hull: '#e9ebe9' }] },
  // Seurasaarenselkä in the north, and the basin between the bridges.
  { p: [[-790, -990], [-770, -1270], [-160, -1280], [-150, -1140], [-420, -1130], [-414, -985]], pace: 2.7, boats: [{ kind: 'yacht', hull: '#e9ebe9' }, { kind: 'yacht', hull: '#2b4a3a' }] },
  { p: [[150, -1180], [150, -1400], [900, -1400], [900, -1210]], pace: 7.5, boats: [{ kind: 'motor', hull: '#26384a' }] },
  { p: [[850, -665], [825, -865], [960, -880], [975, -660]], pace: 4.2, boats: [{ kind: 'motor', hull: '#ece8dc' }] },
  // The open sea in the west and the south.
  { p: [[-1895, 1000], [-1880, 262], [-1650, 270], [-1635, 760], [-1775, 765], [-1767, 1000]], pace: 3.2, boats: [{ kind: 'yacht', hull: '#eceeec' }, { kind: 'yacht', hull: '#31363a', night: true }] },
  { p: [[-1500, 2680], [-1500, 2370], [180, 2370], [180, 2680]], pace: 9, boats: [{ kind: 'motor', hull: '#e9ebe9' }, { kind: 'motor', hull: '#1f2d3a' }] },
  { p: [[-1700, 3680], [-1650, 2860], [0, 2880], [20, 3270], [-720, 3290], [-700, 3690]], pace: 3.4, boats: [{ kind: 'yacht', hull: '#eceeec', night: true }, { kind: 'yacht', hull: '#e9ebe9' }, { kind: 'yacht', hull: '#1d3350' }, { kind: 'yacht', hull: '#eceeec' }] },
];
/** Half length, half width and height of the mast above the water, in metres. */
export const SIZES: Record<Kind, { long: number; wide: number; mast: number }> = { yacht: { long: 5.1, wide: 1.65, mast: 14.2 }, dinghy: { long: 2.2, wide: 0.78, mast: 6.1 }, motor: { long: 3.5, wide: 1.22, mast: 2.4 }, ferry: { long: 10.5, wide: 2.9, mast: 8.2 } };

const STEP = 2; // metres between the points of a course
/** Place, heading (0 south, growing to the left) and speed at one moment. */
export interface Fix { x: number; z: number; heading: number; speed: number }
/** A loop with its corners rounded, and the time a boat needs to each point of it. */
export class Course {
  readonly p: [number, number][] = []; private at: number[] = [0]; private heading: number[] = []; readonly turn: number;
  constructor(loop: Loop, sails = !!loop.boats[0].kind.match(/yacht|dinghy/)) {
    const raw: [number, number][] = [], round = Math.round((sails ? 7 : 16) * loop.pace / STEP / 2);
    loop.p.forEach(([ax, az], i) => { const [bx, bz] = loop.p[(i + 1) % loop.p.length], n = Math.round(Math.hypot(bx - ax, bz - az) / STEP); for (let k = 0; k < n; k++) raw.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]); });
    let line = raw; const n = raw.length;
    for (let pass = 0; pass < 2; pass++) line = line.map((_, i) => { let x = 0, z = 0; for (let k = -round; k <= round; k++) { const q = line[(i + k + n) % n]; x += q[0]; z += q[1]; } return [x / (2 * round + 1), z / (2 * round + 1)]; });
    this.p = line; this.heading = line.map(([x, z], i) => { const [u, w] = line[(i + 1) % n]; return Math.atan2(u - x, w - z); });
    line.forEach(([x, z], i) => { const [u, w] = line[(i + 1) % n], off = this.offWind(i); this.at.push(this.at[i] + Math.hypot(u - x, w - z) / (loop.pace * (!sails ? 1 : off < 0.8 ? 0.8 : off < 2.1 ? 1 : 0.9))); });
    this.turn = this.at[n];
  }
  /** Angle between the bow and where the wind comes from. */
  offWind(i: number) { const h = this.heading[i]; return Math.acos(Math.max(-1, Math.min(1, -(Math.sin(h) * WIND[0] + Math.cos(h) * WIND[1])))); }
  /** Where a boat is that has been under way for `time` seconds. */
  fix(time: number): Fix {
    const t = ((time % this.turn) + this.turn) % this.turn, n = this.p.length; let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.at[m] <= t) lo = m; else hi = m; }
    const j = (lo + 1) % n, u = (t - this.at[lo]) / (this.at[lo + 1] - this.at[lo]), [ax, az] = this.p[lo], [bx, bz] = this.p[j], back = this.heading[(lo + n - 1) % n], a = this.heading[lo];
    // The heading of a piece holds in its middle; between middles it changes evenly.
    const c = this.heading[j], turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from)), heading = u < 0.5 ? a - turn(back, a) * (0.5 - u) : a + turn(a, c) * (u - 0.5);
    return { x: ax + (bx - ax) * u, z: az + (bz - az) * u, heading, speed: Math.hypot(bx - ax, bz - az) / (this.at[lo + 1] - this.at[lo]) };
  }
}

// --- Shapes. All face +z with the waterline at y 0; port is +x. `aMore`: how much light comes through (sails), and what glows at night.
const extra = (g: THREE.BufferGeometry, cloth = 0, glow = 0) => { const n = g.attributes.position.count, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = cloth; a[i * 2 + 1] = glow; } g.setAttribute('aMore', new THREE.BufferAttribute(a, 2)); return g; };
const paint = (g: THREE.BufferGeometry, colour: string, cloth = 0, glow = 0) => { const c = new THREE.Color(colour), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return extra(g, cloth, glow); };
const soft = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, r = 0.03, glow = 0) => paint(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w * 0.45, h * 0.45, d * 0.45)).translate(x, y, z), c, 0, glow);
const rod = (points: number[][], r: number, c: string, sides = 5) => paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q as [number, number, number])), false, 'catmullrom', 0.1), Math.max(1, (points.length - 1) * 3), r, sides), c);
const ball = (r: number, x: number, y: number, z: number, c: string, sx = 1, sy = 1, sz = 1) => paint(new THREE.SphereGeometry(r, 10, 8).scale(sx, sy, sz).translate(x, y, z), c);
const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; }))!;
const WHITE = '#eceeec', STEEL = '#b9bfc1', TEAK = '#a07a50', DARK = '#1b2328', CREAM = '#dfdbcd';

interface Lines { long: number; wide: number; /** Height of the side at the stern, amidships and at the bow. */ side: [number, number, number]; /** Share of the full width at the stern; how fine the bow is; how far it leans forwards. */ stern: number; fine: number; rake: number }
/** Half width and height of the deck's edge at `t`, 0 stern to 1 bow. */
const rim = (l: Lines, t: number) => { const aft = l.stern + (1 - l.stern) * Math.sin(Math.min(1, t / 0.45) * Math.PI * 0.5), fore = 1 - Math.max(0, (t - 0.45) / 0.55) ** l.fine; return { w: Math.max(0.015, l.wide * aft * fore), y: t < 0.45 ? l.side[1] + (l.side[0] - l.side[1]) * (1 - t / 0.45) ** 2 : l.side[1] + (l.side[2] - l.side[1]) * ((t - 0.45) / 0.55) ** 1.7, z: -l.long + 2 * l.long * t }; };
/** A hull with bottom paint, a line above the water and a band below the deck, and the deck itself. */
function hull(l: Lines, colour: string, band: string, deck: string) {
  const N = 30, K = 0.45, out: THREE.BufferGeometry[] = [], quad = (o: number[], a: number[], b: number[], c: number[], d: number[]) => o.push(...a, ...b, ...c, ...a, ...c, ...d);
  // Round below, upright amidships, flared towards the bow; the stem leans forwards.
  const at = (t: number, y: number, s: number) => { const r = rim(l, t), a = Math.max(0, Math.min(1, (y + K) / (r.y + K))), p = 0.16 + 0.75 * Math.max(0, (t - 0.35) / 0.65) ** 1.5; return [s * r.w * a ** p, y, r.z - (r.y - y) * l.rake * t ** 6 * 1.0]; };
  const levels = (t: number) => { const y = rim(l, t).y; return [-K + 0.02, -0.2, 0.05, 0.11, 0.11 + (y - 0.11) * 0.4, y - 0.17, y - 0.10, y]; }, colours = ['#5b2420', '#5b2420', band, colour, colour, band, colour];
  colours.forEach((c, k) => {
    const o: number[] = [];
    for (const s of [-1, 1]) for (let i = 0; i < N; i++) { const t = i / N, u = (i + 1) / N, q = [at(t, levels(t)[k], s), at(u, levels(u)[k], s), at(u, levels(u)[k + 1], s), at(t, levels(t)[k + 1], s)]; quad(o, ...((s > 0 ? q : q.reverse()) as [number[], number[], number[], number[]])); }
    const a = [at(0, levels(0)[k], 1), at(0, levels(0)[k], -1), at(0, levels(0)[k + 1], -1), at(0, levels(0)[k + 1], 1)]; quad(o, ...(a.reverse() as [number[], number[], number[], number[]]));
    const g = mergeVertices(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(o, 3)), 1e-3); g.computeVertexNormals(); out.push(paint(g, c));
  });
  const o: number[] = []; for (let i = 0; i < N; i++) for (const s of [-1, 1]) { const a = rim(l, i / N), b = rim(l, (i + 1) / N), q = [[0, a.y + 0.04, a.z], [s * a.w * 0.97, a.y - 0.03, a.z], [s * b.w * 0.97, b.y - 0.03, b.z], [0, b.y + 0.04, b.z]]; quad(o, ...((s > 0 ? q : q.reverse()) as [number[], number[], number[], number[]])); }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(o, 3)); g.computeVertexNormals(); out.push(paint(g, deck));
  // Toe rail along the edge.
  for (const s of [-1, 1]) out.push(rod(Array.from({ length: 12 }, (_, i) => { const r = rim(l, i / 11.2); return [s * r.w, r.y + 0.01, r.z]; }), 0.028, deck === TEAK ? TEAK : STEEL, 4));
  return out;
}
/** Wire rail on posts from `from` to `to` along both sides. */
const guard = (l: Lines, from: number, to: number, n: number, up: number) => [-1, 1].flatMap((s) => {
  const p = (t: number, h: number) => { const r = rim(l, t); return [s * r.w * 0.95, r.y + h, r.z]; }, ts = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  return [rod(ts.map((t) => p(t, up)), 0.012, STEEL, 4), rod(ts.map((t) => p(t, up * 0.5)), 0.008, STEEL, 3), ...ts.map((t) => rod([p(t, 0), p(t, up)], 0.014, STEEL, 4))];
});
/** Someone sitting at x, y (the seat), z, facing `turn`. */
function sitter(x: number, y: number, z: number, turn: number, jacket: string, vest: string, hair: string) {
  const g = [paint(new THREE.CapsuleGeometry(0.17, 0.32, 3, 10).scale(1, 1, 0.75).rotateX(0.12).translate(0, 0.36, 0), jacket), paint(new THREE.CapsuleGeometry(0.18, 0.18, 3, 10).scale(1.04, 1, 0.86).rotateX(0.12).translate(0, 0.42, 0.01), vest), ball(0.105, 0, 0.83, 0.05, '#c79a7c', 0.92, 1.15, 1), ball(0.115, 0, 0.87, 0.03, hair, 0.95, 0.95, 1)];
  for (const s of [-1, 1]) g.push(rod([[s * 0.1, 0.08, 0], [s * 0.12, 0.12, 0.40], [s * 0.12, -0.3, 0.46]], 0.075, '#2a3038', 6), rod([[s * 0.2, 0.56, 0], [s * 0.27, 0.32, 0.10], [s * 0.15, 0.27, 0.34]], 0.05, jacket, 6));
  return g.map((q) => q.rotateY(turn).translate(x, y, z));
}
/** Cloth between a front edge and a back edge, bellied to +x. `v` runs up. */
function cloth(front: (v: number) => number[], back: (v: number) => number[], belly: number, twist: number, colour: string, seams: number, window_ = false) {
  const U = 12, V = 26, p: number[] = [], c: number[] = [], m: number[] = [], ix: number[] = [], base = new THREE.Color(colour), dark = new THREE.Color('#8f9aa3'), q = new THREE.Color();
  for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) {
    const u = i / U, v = j / V, a = front(v), b = back(v), wide = Math.hypot(b[0] - a[0], b[2] - a[2]), out = 4 * belly * wide * u ** 0.85 * (1 - u) * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, v + 0.25))) + wide * u * twist * v;
    p.push(a[0] + (b[0] - a[0]) * u + out, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
    q.copy(base); if (j % seams === 0) q.lerp(dark, 0.13); if (i === 0 || i === U) q.lerp(dark, 0.2); if (window_ && j > 3 && j < 6 && i > 2 && i < 8) q.lerp(dark, 0.45); c.push(q.r, q.g, q.b); m.push(1, 0);
    if (i < U && j < V) { const k = j * (U + 1) + i; ix.push(k, k + 1, k + U + 2, k, k + U + 2, k + U + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('aMore', new THREE.Float32BufferAttribute(m, 2)); return g;
}
/** What turns about the mast (or the forestay): its place, and the shape round it. */
interface Rig { at: [number, number]; shape: THREE.BufferGeometry }
interface Shape { body: THREE.BufferGeometry; main?: Rig; jib?: Rig }

/** Finland's flag on a staff at the stern. */
const flag = (y: number, z: number, k = 1) => [rod([[0, y, z], [0, y + 1.15 * k, z - 0.35 * k]], 0.014 * k, TEAK), ...[[0, 0.16, '#eef0ee'], [0.16, 0.12, '#1c4f9c'], [0.28, 0.16, '#eef0ee']].flatMap(([d, h, c]) => { const q = (dz: number, dy: number, w: number, tall: number, colour: string) => paint(new THREE.PlaneGeometry(w * k, tall * k, 6, 1).rotateY(Math.PI / 2).translate(0, y + dy * k, z + dz * k), colour, 0.8); const up = 1.08 - (d as number) - (h as number) / 2; return c === '#1c4f9c' ? [q(-0.72, up, 0.74, h as number, c)] : [q(-0.44, up, 0.18, h as number, c as string), q(-0.59, up, 0.12, h as number, '#1c4f9c'), q(-0.87, up, 0.44, h as number, c as string)]; })];

function yacht(colour: string): Shape {
  const l: Lines = { long: 5.1, wide: 1.65, side: [0.92, 0.95, 1.28], stern: 0.78, fine: 2.1, rake: 0.55 }, light = colour > '#a', band = light ? '#23395b' : '#d9dcd9', mast = 0.55, top = 14;
  const roof = new THREE.Shape(); roof.moveTo(-0.95, 0); roof.quadraticCurveTo(-0.92, 0.36, -0.7, 0.40); roof.quadraticCurveTo(0, 0.50, 0.7, 0.40); roof.quadraticCurveTo(0.92, 0.36, 0.95, 0);
  const cabin = new THREE.ExtrudeGeometry(roof, { depth: 3.9, bevelEnabled: false, steps: 8, curveSegments: 6 }); { const a = cabin.attributes.position; for (let i = 0; i < a.count; i++) { const t = a.getZ(i) / 3.9, k = 1 - 0.55 * t ** 1.8; a.setXYZ(i, a.getX(i) * k, a.getY(i) * (1 - 0.85 * t ** 2.4), a.getZ(i)); } cabin.computeVertexNormals(); }
  const w = (t: number) => 0.955 * (1 - 0.55 * t ** 1.8), pane = (s: number, t0: number, t1: number) => rod([[s * w(t0) * 0.99, 1.17, -1.1 + 3.9 * t0], [s * w((t0 + t1) / 2) * 0.99, 1.17, -1.1 + 1.95 * (t0 + t1)], [s * w(t1) * 0.985, 1.15, -1.1 + 3.9 * t1]], 0.052, DARK, 6);
  const body = join([
    ...hull(l, colour, band, light ? TEAK : CREAM), paint(cabin.translate(0, 0.94, -1.1), WHITE), ...[-1, 1].flatMap((s) => [pane(s, 0.08, 0.32), pane(s, 0.4, 0.62)]),
    // Cockpit with benches, wheel and a hood against spray.
    soft(1.15, 0.05, 2.9, 0, 0.99, -2.75, '#6f5238'), ...[-1, 1].flatMap((s) => [soft(0.42, 0.24, 2.7, s * 0.80, 1.06, -2.7, WHITE), soft(0.36, 0.03, 2.6, s * 0.79, 1.19, -2.7, TEAK), soft(0.12, 0.18, 0.12, s * 1.08, 1.26, -2.1, STEEL, 0.05)]),
    paint(new THREE.TorusGeometry(0.42, 0.018, 6, 24).translate(0, 1.55, -3.55), STEEL), rod([[0, 1.0, -3.45], [0, 1.6, -3.5]], 0.07, WHITE, 8), ...[0, 1, 2].map((k) => rod([[Math.cos(k * 1.05) * 0.42, 1.55 + Math.sin(k * 1.05) * 0.42, -3.55], [-Math.cos(k * 1.05) * 0.42, 1.55 - Math.sin(k * 1.05) * 0.42, -3.55]], 0.009, STEEL, 3)),
    paint(new THREE.SphereGeometry(0.95, 16, 8, 0, Math.PI, 0, Math.PI * 0.5).scale(1, 0.68, 0.85).translate(0, 1.28, -1.25), '#27486f'),
    ...guard(l, 0.06, 0.88, 7, 0.6), rod([[-0.62, 1.7, 3.9], [-0.35, 1.92, 4.75], [0, 1.98, 5.15], [0.35, 1.92, 4.75], [0.62, 1.7, 3.9]], 0.016, STEEL), ...[-1, 1].map((s) => rod([[s * 0.3, 1.25, 4.6], [s * 0.35, 1.92, 4.75]], 0.016, STEEL)), rod([[-1.2, 1.5, -4.2], [-1.2, 1.55, -5.0], [1.2, 1.55, -5.0], [1.2, 1.5, -4.2]], 0.016, STEEL),
    paint(new THREE.TorusGeometry(0.24, 0.06, 6, 16).rotateY(Math.PI / 2 - 0.2).translate(1.2, 1.35, -4.7), '#e0662c'),
    // Mast with two pairs of spreaders, and the wires that hold it.
    rod([[0, 1.2, mast], [0, top, mast - 0.12]], 0.075, STEEL, 8), ...[-1, 1].flatMap((s) => [rod([[0, 5.7, mast - 0.05], [s * 0.95, 5.8, mast - 0.25]], 0.022, STEEL), rod([[0, 9.7, mast - 0.08], [s * 0.7, 9.8, mast - 0.22]], 0.022, STEEL), rod([[s * 1.5, 0.98, mast - 0.25], [s * 0.95, 5.8, mast - 0.25], [s * 0.7, 9.8, mast - 0.22], [0, top - 0.8, mast - 0.1]], 0.009, STEEL, 3)]),
    rod([[0, top - 0.1, mast - 0.12], [0, 1.0, -5.0]], 0.009, STEEL, 3), rod([[0, top - 0.9, mast - 0.05], [0, 1.32, 4.75]], 0.012, STEEL, 3), rod([[0, top, mast - 0.12], [0, top + 0.5, mast - 0.2]], 0.008, STEEL, 3),
    ...sitter(-0.72, 1.2, -3.75, Math.PI / 2 * 0.55, '#2d4f78', '#c23b2b', '#5a4632'), ...sitter(0.78, 1.2, -2.5, -Math.PI / 2, '#d6d3c8', '#2c3a48', '#2c2521'), ...sitter(-0.8, 1.2, -1.95, Math.PI / 2, '#b9322a', '#d9862c', '#b89a68'), ...flag(1.0, -4.95),
  ]);
  const foot = 4.3, h = top - 2.3 - 0.35, leech = (v: number) => foot * (1 - v) ** 0.92 + 0.42 * Math.sin(Math.PI * v) * (1 - v * 0.3) + 0.14;
  const main = join([cloth((v) => [0, 2.3 + v * h, -0.09 - v * 0.12], (v) => [0, 2.3 + v * h - 0.12 * v, -0.1 - leech(v)], 0.085, 0.16, '#f3f2ec', 5), rod([[0, 2.2, -0.05], [0, 2.12, -foot - 0.35]], 0.065, STEEL, 8), rod([[0, 2.16, -2.4], [0, 1.2, -2.5]], 0.01, DARK, 3)]);
  // The foresail reaches past the mast, sheeted to the lee side.
  const head = top - 1.1 - 1.55, jib = join([cloth((v) => [0, v * head, -v * 4.05], (v) => [0.95 * (1 - v), 0.25 * (1 - v) + v * head, -4.55 * (1 - v) - v * 4.12], 0.10, 0.10, '#f1f0ea', 6, true)]);
  return { body, main: { at: [0, mast], shape: main }, jib: { at: [1.5, 4.68], shape: jib } };
}

function dinghy(colour: string, sail: string): Shape {
  const l: Lines = { long: 2.2, wide: 0.78, side: [0.42, 0.42, 0.60], stern: 0.72, fine: 1.9, rake: 0.4 }, mast = 0.75;
  const body = join([...hull(l, colour, '#eceeec', '#d9d5c8'), soft(0.72, 0.03, 1.7, 0, 0.45, -0.65, '#8d8a80'), ...[-1, 1].map((s) => soft(0.16, 0.12, 2.0, s * 0.53, 0.46, -0.7, '#e8e6de')), rod([[0, 0.4, mast], [0, 6.0, mast - 0.1]], 0.035, STEEL, 6),
    ...[-1, 1].map((s) => rod([[s * 0.68, 0.45, mast - 0.25], [0, 4.6, mast - 0.05]], 0.006, STEEL, 3)), rod([[0, 4.6, mast], [0, 0.6, 2.05]], 0.006, STEEL, 3), soft(0.04, 0.75, 0.24, 0, 0.12, -2.28, WHITE), rod([[0, 0.52, -2.2], [0.1, 0.62, -1.3]], 0.016, TEAK)]);
  const foot = 2.15, h = 4.55, main = join([cloth((v) => [0, 1.05 + v * h, -0.05 - v * 0.08], (v) => [0, 1.05 + v * h, -0.05 - foot * (1 - v) ** 0.85 - 0.28 * Math.sin(Math.PI * v) - 0.07], 0.10, 0.18, sail, 5, true), rod([[0, 1.0, 0], [0, 0.98, -foot - 0.12]], 0.03, STEEL, 6)]);
  const jib = join([cloth((v) => [0, v * 3.7, -v * 1.2], (v) => [0.34 * (1 - v), 0.12 + v * 3.6, -1.35 * (1 - v) - v * 1.24], 0.10, 0.1, sail, 6)]);
  return { body, main: { at: [0, mast], shape: main }, jib: { at: [0.68, 1.98], shape: jib } };
}
/** The crew of a dinghy sits out on the windward side, so they change sides with the sails. */
const crew = () => join([...sitter(-0.70, 0.56, -1.1, Math.PI / 2, '#27343f', '#d2452f', '#3a2c22'), ...sitter(-0.70, 0.56, -0.35, Math.PI / 2, '#3c5f86', '#e08a2e', '#a88657')]);

function motor(colour: string): Shape {
  const l: Lines = { long: 3.5, wide: 1.22, side: [0.72, 0.80, 1.12], stern: 0.93, fine: 2.4, rake: 0.7 }, light = colour > '#a';
  const pane = (x0: number, z0: number, x1: number, z1: number, lean: number) => { const g = new THREE.BufferGeometry(), y = 1.05, h = 0.62; g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y, z0, x1, y, z1, x1 * 0.9, y + h, z1 - lean, x0, y, z0, x1 * 0.9, y + h, z1 - lean, x0 * 0.9, y + h, z0 - lean], 3)); g.computeVertexNormals(); return paint(g, DARK); };
  return { body: join([...hull(l, colour, light ? '#7d2a2a' : '#d9dcd9', CREAM), soft(1.7, 0.34, 1.9, 0, 0.98, 0.75, WHITE, 0.14), soft(1.5, 0.04, 3.0, 0, 0.80, -1.6, '#8d7a62'),
    pane(-0.82, 0.55, 0.82, 0.55, 0.42), pane(0.82, 0.55, 0.98, -0.5, 0.2), pane(-0.98, -0.5, -0.82, 0.55, 0.2), rod([[-0.98, 1.05, -0.5], [-0.88, 1.68, -0.7], [-0.74, 1.68, 0.13], [0.74, 1.68, 0.13], [0.88, 1.68, -0.7], [0.98, 1.05, -0.5]], 0.022, STEEL),
    soft(0.55, 0.42, 0.45, -0.42, 1.0, -0.65, '#3b4147', 0.1), soft(0.55, 0.42, 0.45, 0.42, 1.0, -0.65, '#3b4147', 0.1), soft(1.7, 0.36, 0.5, 0, 0.96, -2.7, '#3b4147', 0.1), soft(1.7, 0.34, 0.14, 0, 1.18, -2.98, '#3b4147', 0.07),
    soft(0.44, 0.60, 0.5, 0, 1.18, -3.72, '#16191b', 0.16), soft(0.2, 0.9, 0.24, 0, 0.45, -3.72, '#16191b', 0.05), rod([[-0.55, 1.35, 2.2], [-0.3, 1.45, 3.0], [0, 1.5, 3.35], [0.3, 1.45, 3.0], [0.55, 1.35, 2.2]], 0.018, STEEL), rod([[0, 0.8, -3.2], [0, 2.3, -3.25]], 0.02, STEEL),
    ...sitter(-0.42, 1.2, -0.62, 0, '#26313b', '#c23b2b', '#4a3828'), ...sitter(0.42, 1.2, -0.62, 0, '#c9c4b6', '#2d5c7c', '#2a2320'), ...flag(0.8, -3.35, 0.7)]) };
}

function ferry(colour: string): Shape {
  const l: Lines = { long: 10.5, wide: 2.9, side: [1.5, 1.45, 2.5], stern: 0.88, fine: 2.6, rake: 0.5 }, parts = [...hull(l, colour, '#1d4a7a', '#7f8a88')], glass = '#25333b';
  parts.push(soft(4.7, 2.3, 11.5, 0, 2.6, -1.6, WHITE, 0.18), soft(5.1, 0.12, 13.4, 0, 3.8, -2.0, '#d5d8d6', 0.05), soft(3.4, 2.1, 2.9, 0, 4.85, 2.4, WHITE, 0.2), soft(3.7, 0.12, 3.3, 0, 5.95, 2.3, '#1d4a7a', 0.05));
  for (const s of [-1, 1]) { for (let k = 0; k < 8; k++) parts.push(soft(0.05, 0.85, 1.05, s * 2.345, 2.85, -6.4 + k * 1.35, glass, 0.02, 1)); for (let k = 0; k < 2; k++) parts.push(soft(0.05, 0.8, 1.05, s * 1.70, 5.2, 1.75 + k * 1.25, glass, 0.02, 0.25)); }
  for (let k = -1; k <= 1; k++) parts.push(soft(0.95, 0.8, 0.05, k * 1.08, 5.2, 3.86, glass, 0.02, 0.25)); for (let k = -1; k <= 1; k++) parts.push(soft(1.1, 0.8, 0.05, k * 1.35, 2.9, 4.16, glass, 0.02, 1));
  // Benches and rails on the upper deck, funnel, mast, rescue rings and a raft.
  for (let k = 0; k < 5; k++) for (const s of [-1, 1]) parts.push(soft(1.7, 0.07, 0.42, s * 1.15, 4.28, -7.2 + k * 1.45, '#a9713c'), soft(1.7, 0.42, 0.06, s * 1.15, 4.52, -7.42 + k * 1.45, '#a9713c'), soft(1.5, 0.4, 0.08, s * 1.15, 4.05, -7.2 + k * 1.45, STEEL));
  for (const y of [4.3, 4.62, 4.95]) parts.push(rod([[-2.45, y, 0.8], [-2.45, y, -8.5], [2.45, y, -8.5], [2.45, y, 0.8]], 0.022, WHITE, 4)); for (let k = 0; k <= 7; k++) for (const s of [-1, 1]) parts.push(rod([[s * 2.45, 3.85, 0.8 - k * 1.33], [s * 2.45, 4.95, 0.8 - k * 1.33]], 0.024, WHITE, 4));
  parts.push(soft(0.9, 1.6, 1.2, 0, 4.7, 0.05, '#1d4a7a', 0.2), rod([[0, 5.9, 2.0], [0, 8.2, 1.8]], 0.06, WHITE, 6), rod([[-0.8, 7.2, 1.9], [0.8, 7.2, 1.9]], 0.03, WHITE, 4), soft(1.5, 0.12, 0.2, 0, 6.9, 2.1, STEEL), ...[-1, 1].flatMap((s) => [paint(new THREE.TorusGeometry(0.32, 0.08, 6, 18).rotateY(Math.PI / 2).translate(s * 2.42, 2.4, 3.75), '#e0662c'), paint(new THREE.CylinderGeometry(0.34, 0.34, 1.2, 12).rotateX(Math.PI / 2).translate(s * 1.6, 6.3, 1.6), WHITE)]));
  parts.push(...guard(l, 0.76, 0.97, 5, 0.85), ...sitter(-1.0, 4.32, -5.7, 0, '#37506b', '#37506b', '#33281f'), ...sitter(1.3, 4.32, -4.3, 0, '#a8473c', '#a8473c', '#8c6c45'), ...sitter(0.8, 4.32, -4.3, 0, '#d2cdbf', '#d2cdbf', '#241d19'), ...sitter(-1.5, 4.32, -2.85, 0, '#4d6b4a', '#4d6b4a', '#5a4430'), ...flag(1.5, -10.2, 1.5));
  return { body: join(parts) };
}

interface Afloat { boat: Boat; course: Course; late: number; group: THREE.Group; main?: THREE.Mesh; jib?: THREE.Mesh; crew?: THREE.Mesh; out: boolean }
const LAMPS = 4;

export class Sailing {
  readonly group = new THREE.Group();
  /** 0 by day to 1 at night. */
  night = 0;
  private boats: Afloat[] = []; private lamps: THREE.InstancedMesh; private glow = { uGlow: { value: 0 }, uSunAt: { value: new THREE.Vector3() }, uSunIs: { value: new THREE.Color() } };

  constructor(private waves: Pick<Waves, 'lift'>, private sky: { dir: THREE.Vector3; sun: { color: THREE.Color }; look: { power: number } }) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, side: THREE.DoubleSide });
    m.customProgramCacheKey = () => 'boats under way';
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.glow);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aMore; varying vec2 vMore;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMore = aMore;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMore; uniform float uGlow; uniform vec3 uSunAt, uSunIs;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, vMore.x);')
        // Sun on the far side shines through sailcloth.
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.95, 0.84) * uSunIs * (0.13 * vMore.x * max(-dot(normal, normalize(mat3(viewMatrix) * uSunAt)), 0.0)) + vec3(1.0, 0.72, 0.42) * vMore.y * uGlow;');
    };
    const made = new Map<string, Shape>(), people = crew();
    for (const loop of LOOPS) {
      const course = new Course(loop);
      loop.boats.forEach((boat, i) => {
        const key = `${boat.kind} ${boat.hull} ${boat.sail}`, s = made.get(key) ?? (boat.kind === 'yacht' ? yacht(boat.hull) : boat.kind === 'dinghy' ? dinghy(boat.hull, boat.sail!) : boat.kind === 'motor' ? motor(boat.hull) : ferry(boat.hull)); made.set(key, s);
        const group = new THREE.Group(), add = (g: THREE.BufferGeometry, y = 0, z = 0) => { const q = new THREE.Mesh(g, m); q.position.set(0, y, z); q.castShadow = q.receiveShadow = true; group.add(q); return q; };
        add(s.body); group.rotation.order = 'YXZ';
        this.boats.push({ boat, course, late: (i / loop.boats.length) * course.turn, group, main: s.main && add(s.main.shape, ...s.main.at), jib: s.jib && add(s.jib.shape, ...s.jib.at), crew: boat.kind === 'dinghy' ? add(people) : undefined, out: true }); this.group.add(group);
      });
    }
    this.lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), this.boats.length * LAMPS); this.lamps.frustumCulled = false; this.lamps.count = 0; this.lamps.setColorAt(0, new THREE.Color()); this.group.add(this.lamps);
  }

  /** Where everyone is `time` seconds after the start. */
  static fleet(time: number, courses = LOOPS.map((l) => new Course(l))) { return LOOPS.flatMap((l, k) => l.boats.map((b, i) => ({ kind: b.kind, ...courses[k].fix(time + (i / l.boats.length) * courses[k].turn) }))); }

  /** Move everyone to where they are now. Returns the wakes near the viewer, nearest first. */
  update(time: number, eye: THREE.Vector3, facing: THREE.Vector3): Wake[] {
    const m = new THREE.Matrix4(), c = new THREE.Color(), at = new THREE.Vector3(), near: (Wake & { far: number })[] = []; let lamps = 0;
    this.glow.uGlow.value = this.night * 0.9; this.glow.uSunAt.value.copy(this.sky.dir); this.glow.uSunIs.value.copy(this.sky.sun.color).multiplyScalar(this.sky.look.power);
    for (const b of this.boats) {
      const { kind } = b.boat, size = SIZES[kind], t = time + b.late, f = b.course.fix(t), s = Math.sin(f.heading), k = Math.cos(f.heading), dx = f.x - eye.x, dz = f.z - eye.z, far = Math.hypot(dx, dz), sails = kind === 'yacht' || kind === 'dinghy';
      // At dusk most go home and in the morning they come back, when nobody is looking.
      const out = this.night < 0.5 || !!b.boat.night; if (out !== b.out && (far > 1500 || dx * facing.x + dz * facing.z < -30)) b.out = out;
      b.group.visible = b.out; if (!b.out) continue;
      const e = size.long * 0.6, mid = this.waves.lift(f.x, f.z), bow = this.waves.lift(f.x + s * e, f.z + k * e), aft = this.waves.lift(f.x - s * e, f.z - k * e), port = this.waves.lift(f.x + k * size.wide, f.z - s * size.wide), gust = 0.5 + 0.5 * Math.sin(t * 0.31 + b.late) * Math.sin(t * 0.13 + 2);
      let roll = (port - mid) / size.wide * 0.35, pitch = -Math.atan2(bow - aft, 2 * e) * 0.8, turn = 0; const quick = Math.min(1, f.speed / 8);
      if (sails) {
        // Sails swing over to the lee side as the wind comes across the bow or the stern, and are let out the more the wind comes from behind.
        const across = k * WIND[0] - s * WIND[1], from = Math.acos(Math.max(-1, Math.min(1, -(s * WIND[0] + k * WIND[1])))), side = Math.max(-1, Math.min(1, across / 0.22)), lee = Math.abs(side) < 0.05 ? 0.05 : side, open = Math.max(0.10, Math.min(1.35, (from - 0.5) * 0.62));
        // Seen from above the boom turns towards the lee side; mirrored sails need it mirrored too.
        b.main!.scale.x = lee; b.main!.rotation.y = -side * open; b.jib!.scale.x = lee; b.jib!.rotation.y = -side * Math.max(0, open - 0.12) * 0.62; if (b.crew) b.crew.scale.x = side < 0 ? -1 : 1;
        roll += side * (kind === 'yacht' ? 0.25 : 0.12) * Math.max(0.12, Math.sin(Math.min(from, Math.PI)) * (from < 1.75 ? 1 : 0.6)) * (0.72 + 0.4 * gust); turn = 0.02 * Math.sin(t * 0.5 + b.late);
      } else if (kind === 'motor') { pitch -= 0.075 * quick; pitch += 0.012 * quick * Math.sin(t * 4.1); roll += 0.01 * Math.sin(t * 2.3); }
      b.group.position.set(f.x, (mid * 2 + bow + aft) / 4 + (kind === 'motor' ? 0.14 * quick : 0), f.z); b.group.rotation.set(pitch, f.heading + turn, -roll);
      b.group.updateMatrixWorld();
      // The wake lies where the boat has been.
      const reach = 14 + f.speed * 15, was = [0.5, 1].map((q) => { const p = b.course.fix(t - (reach * q) / f.speed), x = p.x - f.x, z = p.z - f.z; return [Math.max(4, -(x * s + z * k)), -x * k + z * s]; }), sag = (was[1][1] / was[1][0] - was[0][1] / was[0][0]) / Math.max(4, was[1][0] - was[0][0]);
      const w: Wake & { far: number } = { x: f.x, z: f.z, dx: s, dz: k, speed: f.speed, long: size.long, wide: size.wide, bend: sag, lean: was[0][1] / was[0][0] - sag * was[0][0], light: [0, 0, 0], high: 1, far }; if (far < 1400) near.push(w);
      if (this.night > 0.05) {
        const lamp = (x: number, y: number, z: number, r: number, g: number, l: number) => { at.set(x, y, z).applyMatrix4(b.group.matrixWorld); const d = at.distanceTo(eye), q = Math.max(0.05, d * 0.0011), dim = Math.min(1, 700 / d); m.makeScale(q, q, q).setPosition(at); this.lamps.setMatrixAt(lamps, m); this.lamps.setColorAt(lamps++, c.setRGB(r, g, l).multiplyScalar(9 * dim * this.night)); w.light = [r, g, l].map((v) => v * this.night) as Wake['light']; w.high = at.y; };
        // Red to port, green to starboard, white from behind: each shows only to those on its own side.
        const ahead = -(dx * s + dz * k) / far, left = -(dx * k - dz * s) / far, front = ahead > -0.38;
        if (!front) lamp(0, size.wide * 0.55 + 0.5, -size.long * 0.98, 1, 0.86, 0.6); if (front && left > -0.05) lamp(0.25, size.long * 0.27 + 0.4, size.long * 0.85, 1, 0.07, 0.03); if (front && left < 0.05) lamp(-0.25, size.long * 0.27 + 0.4, size.long * 0.85, 0.04, 0.9, 0.32);
        if (!sails && front) lamp(0, size.mast, kind === 'ferry' ? 1.8 : -size.long * 0.93, 1, 0.88, 0.66);
      }
    }
    this.lamps.count = lamps; this.lamps.instanceMatrix.needsUpdate = true; this.lamps.instanceColor!.needsUpdate = true;
    return near.sort((a, b) => a.far - b.far);
  }
}
