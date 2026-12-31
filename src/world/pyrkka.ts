// The sports ground at Lahnalahdentie: the exercise stairs up the old ski jump hill (after the owner's photo and the city's aerial photo), and the masts, benches and jumping pit of the field.
// Places and heights are in tools/map/pyrkka.py, which gives the stairs to `world.stairs` and `world.floors`.
import { named } from '../draw/kinds';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Scene, Site } from '../areas/area';
import type { Stairs } from './data';
import type { Thing } from './kasinonranta';
import type { Floods } from './mats';
import { BOLT, CHROME, disc, dress, join, painted, plastic, propMaterial, rod, soft, type Stuff, turned, wood } from './propKit';
import type { P2 } from './shapes';
import type { Terrain } from './terrain';

const FOOT: P2 = [-837.35, -673.05], TOP: P2 = [-880.5, -639.2];
/** Its three flights, from the bottom. */
export const flightsOf = (t: Terrain): Stairs[] => t.flights.filter((s) => s.w === 2.66 && s.a[0] < -830 && s.a[0] > -890);
const floorsOf = (t: Terrain) => t.floors.map((q) => q.f).filter((f) => f.up && f.o[0][0] < -830 && f.o[0][0] > -890);

const RAIL = 0.96, OUT = 0.05;
/** Galvanised not long ago: paler than the rest of the island's posts. */
const ZINC: Stuff = ['#b7bec2', 0.42, 0.45, 4];
type P3 = [number, number, number];
/** Both handrails from the foot to the platform, along the outer ends of the treads: heights are those of the treads. */
export function sidesOf(flights: Stairs[]): P3[][] {
  return [-1, 1].map((s) => {
    const out: P3[] = [], ends = flights.map(({ a, b, w }) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, o = s * (w / 2 + OUT); return { p: [a[0] - uz * o, a[1] + ux * o], q: [b[0] - uz * o, b[1] + ux * o], ux, uz, y0: a[2], y1: b[2] }; });
    ends.forEach((e, i) => {
      if (!i) out.push([e.p[0], e.y0, e.p[1]]);
      const n = ends[i + 1]; if (!n) { out.push([e.q[0], e.y1, e.q[1]]); return; }
      // Outside a bend the rail goes round its corner; inside it cuts across.
      const d = e.ux * n.uz - e.uz * n.ux, k = ((n.p[0] - e.q[0]) * n.uz - (n.p[1] - e.q[1]) * n.ux) / d;
      if (k > 0) out.push([e.q[0], e.y1, e.q[1]], [e.q[0] + e.ux * k, e.y1, e.q[1] + e.uz * k], [n.p[0], n.y0, n.p[1]]);
      else out.push([(e.q[0] + n.p[0]) / 2, e.y1, (e.q[1] + n.p[1]) / 2]);
    });
    return out;
  });
}
/** Rails round the platform, open to the stairs and to the path in the west. */
const ROUND: P2[][] = [[[-878.85, -639.45], [-879.3, -642.1], [-882.25, -641.7], [-881.9, -639.5]], [[-881.4, -636.25], [-878.75, -636.65]]];

/** What stops people: the rails, as lines. */
export const stairLines = (t: Terrain): P2[][] => [...sidesOf(flightsOf(t)).flatMap((r) => r.slice(1).map((q, i): P2[] => [[r[i][0], r[i][2]], [q[0], q[2]]])), ...ROUND.flatMap((r) => r.slice(1).map((q, i): P2[] => [r[i], q]))];

const DECK = ['#8a7b64', '#93846c', '#7f715c', '#99896f', '#86785f'], FRAME = '#6f6350', CONCRETE: Stuff = ['#9b9890', 0.92, 0, 0];
/** What of a convex outline lies on one side of a line. */
const cutAt = (ring: P2[], f: (p: P2) => number): P2[] => ring.flatMap((p, i) => { const q = ring[(i + 1) % ring.length], a = f(p), b = f(q), out: P2[] = a >= 0 ? [p] : []; if (a >= 0 !== b >= 0) { const k = a / (a - b); out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); } return out; });

/** Boards laid side by side over a convex outline, along `ux, uz`. */
function boards(ring: P2[], y: number, ux: number, uz: number, wide: number, at: (x: number, y: number, z: number) => P3): THREE.BufferGeometry[] {
  const v = ring.map(([x, z]) => -x * uz + z * ux), v0 = Math.min(...v), n = Math.max(1, Math.round((Math.max(...v) - v0) / wide)), w = (Math.max(...v) - v0) / n;
  return Array.from({ length: n }, (_, k) => {
    const o = ([x, z]: P2) => -x * uz + z * ux, r = cutAt(cutAt(ring, (p) => o(p) - v0 - k * w - 0.004), (p) => v0 + (k + 1) * w - 0.004 - o(p)); if (r.length < 3) return null;
    const pos: number[] = [], mid: P2 = [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length], face = (...q: P3[]) => { for (let i = 2; i < q.length; i++) pos.push(...q[0], ...q[i - 1], ...q[i]); }, turnsUp = r.reduce((s, [x, z], i) => { const [p, q] = r[(i + 1) % r.length]; return s + (x - mid[0]) * (q - mid[1]) - (p - mid[0]) * (z - mid[1]); }, 0) < 0, c = turnsUp ? r : [...r].reverse();
    face(...c.map(([x, z]) => at(x, y, z))); c.forEach((p, i) => { const q = c[(i + 1) % c.length]; face(at(p[0], y, p[1]), at(p[0], y - 0.05, p[1]), at(q[0], y - 0.05, q[1]), at(q[0], y, q[1])); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return dress(g, wood(DECK[(k * 3) % 5], Math.abs(ux) > Math.abs(uz) ? 1 : 3));
  }).filter((g) => g !== null);
}

const words = (paint: (g: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number, wide: number, high: number) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d')!, w, h); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return new THREE.Mesh(new THREE.PlaneGeometry(wide, high), named(new THREE.MeshStandardMaterial({ map, roughness: 0.5 }), 'sign'));
};

export function exerciseStairs({ terrain: t }: Site): Scene {
  const group = new THREE.Group(), flights = flightsOf(t); if (flights.length !== 3) return { group };
  const base = t.ground(FOOT[0] + 1, FOOT[1] - 3), at = (x: number, y: number, z: number): P3 => [x - FOOT[0], y - base, z - FOOT[1]];
  const chunks: { mesh: THREE.Mesh; x: number; z: number }[] = [], stuff = propMaterial(true), put = (parts: THREE.BufferGeometry[], x: number, z: number) => { const m = new THREE.Mesh(mergeGeometries(parts)!, stuff); m.position.set(FOOT[0], base, FOOT[1]); m.castShadow = m.receiveShadow = true; group.add(m); chunks.push({ mesh: m, x, z }); };
  const under = (x: number, z: number) => t.side(x, z, 0);
  flights.forEach(({ a, b, w, n }, f) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, rise = (b[2] - a[2]) / n, run = l / n, turn = Math.atan2(ux, uz), slope = Math.atan2(b[2] - a[2], l);
    /** Something made with +z up the slope, x across, put at `s` metres along and `o` to the side. */
    const set = (g: THREE.BufferGeometry, s: number, o: number, y: number) => { const p = at(a[0] + ux * s - uz * -o, y, a[1] + uz * s - ux * o); return g.rotateY(turn).translate(...p); };
    const wide = (Math.min(run - 0.035, 0.42) - 0.008) / 2;
    for (let from = 0; from < n; from += 22) {
      const parts: THREE.BufferGeometry[] = [], to = Math.min(n, from + 22);
      for (let i = from; i < to; i++) {
        const y = a[2] + rise * (i + 1), s = i * run + wide + 0.004;
        for (const k of [-1, 1]) { const v = Math.sin(i * 12.9 + k * 4.1 + f * 7) * 0.5 + 0.5; parts.push(set(soft(w + 0.05 * (v - 0.5), 0.048, wide * 2 - 0.008, 0, 0, 0, wood(DECK[Math.floor(v * 4.99)], 1), 0.007), s + k * wide, 0.02 * (v - 0.5), y - 0.024)); }
        // Blocks that hold each tread level on the slanted beams.
        for (const o of [-0.98, 0, 0.98]) parts.push(set(soft(0.07, rise + 0.03, Math.min(0.3, run * 0.8), 0, 0, 0, wood(FRAME, 2), 0.004), s + 0.01, o, y - 0.05 - rise / 2));
      }
      const s0 = from * run, s1 = to * run, m = (s0 + s1) / 2, high = (s: number) => a[2] + ((b[2] - a[2]) * s) / l;
      for (const o of [-0.98, 0, 0.98]) parts.push(set(soft(0.085, 0.21, (s1 - s0) / Math.cos(slope) + 0.02, 0, 0, 0, wood(FRAME, 3), 0.006).rotateX(-slope), m, o, high(m) - 0.16));
      for (let s = s0 + 0.5; s < s1; s += 2.35) {
        // A beam across on short posts, each on a foot of concrete in the ground.
        const top = high(s) - 0.25; parts.push(set(soft(w - 0.25, 0.14, 0.14, 0, 0, 0, wood(FRAME, 1), 0.006), s, 0, top - 0.05));
        for (const o of [-1.02, 1.02]) { const x = a[0] + ux * s + uz * o, z = a[1] + uz * s - ux * o, g = under(x, z), h = Math.max(0.05, top - 0.12 - g); parts.push(set(soft(0.13, h + 0.05, 0.13, 0, 0, 0, wood(FRAME, 2), 0.006), s, o, g + h / 2), set(soft(0.27, 0.5, 0.27, 0, 0, 0, CONCRETE, 0.015), s, o, g - 0.19)); }
      }
      put(parts, a[0] + ux * m, a[1] + uz * m);
    }
  });
  // Landings in the bends and the platform at the top, with a frame below.
  floorsOf(t).forEach((f, i) => {
    const ring = f.o as P2[], big = i === 2, a = flights[Math.min(i, 2)], l = Math.hypot(a.b[0] - a.a[0], a.b[1] - a.a[1]), across: P2 = big ? [0.085, 0.996] : [-(a.b[1] - a.a[1]) / l, (a.b[0] - a.a[0]) / l], parts = boards(ring, f.y, ...across, big ? 0.125 : 0.14, at), cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    ring.forEach((p, k) => {
      const q = ring[(k + 1) % ring.length], u: P2 = [p[0] + (cx - p[0]) * 0.05, p[1] + (cz - p[1]) * 0.05], v: P2 = [q[0] + (cx - q[0]) * 0.05, q[1] + (cz - q[1]) * 0.05], d = Math.hypot(v[0] - u[0], v[1] - u[1]); if (d < 0.2) return;
      parts.push(soft(0.07, 0.2, d, 0, 0, 0, wood(FRAME, 3), 0.006).rotateY(Math.atan2(v[0] - u[0], v[1] - u[1])).translate(...at((u[0] + v[0]) / 2, f.y - 0.155, (u[1] + v[1]) / 2)));
      const g = under(...u), h = f.y - 0.2 - g; if (h > 0.05) parts.push(soft(0.13, h + 0.06, 0.13, 0, 0, 0, wood(FRAME, 2)).translate(...at(u[0], g + h / 2, u[1])), soft(0.27, 0.5, 0.27, 0, 0, 0, CONCRETE).translate(...at(u[0], g - 0.19, u[1])));
    });
    if (big) for (const o of [-0.16, 0, 0.16]) parts.push(soft(1.7, 0.045, 0.14, 0, 0.46, o, wood(DECK[1], 1)).rotateY(0.13).translate(...at(-880.75, f.y, -641.25)), ...(o ? [soft(0.07, 0.44, 0.07, o * 4.2, 0.22, 0, ZINC).rotateY(0.13).translate(...at(-880.75, f.y, -641.25))] : []));
    put(parts, cx, cz);
  });
  // Rails of galvanised tube on thin posts fixed to the outside of the beams.
  const steel = (points: P3[], y0: number, ends: [boolean, boolean]) => {
    const parts: THREE.BufferGeometry[] = [], R = 0.0215;
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1], q = points[i], l = Math.hypot(q[0] - p[0], q[2] - p[2]), n = Math.max(1, Math.round(l / 1.75));
      parts.push(rod([at(p[0], p[1] + RAIL, p[2]), at(q[0], q[1] + RAIL, q[2])], R, ZINC, 12), dress(new THREE.SphereGeometry(R, 10, 8).translate(...at(q[0], q[1] + RAIL, q[2])), ZINC));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) { const e = k / n, x = p[0] + (q[0] - p[0]) * e, y = p[1] + (q[1] - p[1]) * e, z = p[2] + (q[2] - p[2]) * e; parts.push(rod([at(x, y - y0, z), at(x, y + RAIL, z)], 0.0165, ZINC, 10), disc(0.013, 0.05, ...at(x, y - y0 + 0.05, z), 'x', BOLT), disc(0.03, 0.012, ...at(x, y + RAIL - 0.03, z), 'y', ZINC, 10)); }
      if (i % 12 === 0) { put(parts.splice(0), p[0], p[2]); }
    }
    // At the open end the tube goes on level and turns down.
    for (const [on, p, q] of [[ends[0], points[0], points[1]], [ends[1], points[points.length - 1], points[points.length - 2]]] as [boolean, P3, P3][]) if (on) { const l = Math.hypot(p[0] - q[0], p[2] - q[2]), ux = (p[0] - q[0]) / l, uz = (p[2] - q[2]) / l, e = (s: number, d: number) => at(p[0] + ux * s, p[1] + RAIL - d, p[2] + uz * s); parts.push(rod([e(0, 0), e(0.24, 0.005), e(0.30, 0.03), e(0.32, 0.09)], R, ZINC, 12, 0.5)); }
    put(parts, points[points.length >> 1][0], points[points.length >> 1][2]);
  };
  for (const r of sidesOf(flights)) steel(r.map(([x, y, z], i): P3 => [x, y + (i ? 0.02 : 0.12), z]), 0.26, [true, false]);
  const top = flights[2].b[2]; for (const r of ROUND) steel(r.map(([x, z]): P3 => [x, top, z]), 0.2, [false, false]);
  // Lights under one rail that shine down on the treads.
  const lamps = lightsOf(t).map(([x, y, z]) => soft(0.05, 0.022, 0.12, 0, 0, 0, plastic('#e9ecea', 0.3), 0.006).translate(...at(x, y + RAIL - 0.035, z))); put(lamps, flights[1].a[0], flights[1].a[1]);

  // The notice that nobody clears the snow, and the board with what the stairs are for.
  const y = (x: number, z: number) => under(x, z), board = (x: number, z: number, turn: number, parts: THREE.BufferGeometry[]) => put(parts.map((g) => g.rotateY(turn).translate(...at(x, y(x, z), z))), x, z), LOOK = 1.25;
  board(-835.55, -673.7, LOOK, [rod([[0, -0.1, 0], [0, 2.32, 0]], 0.03, ZINC, 14), soft(0.24, 0.34, 0.24, 0, 0.06, 0, CONCRETE, 0.02), soft(0.80, 0.42, 0.016, 0, 2.16, 0.036, painted('#b3231d', 0.4), 0.008)]);
  const plate = words((g, w, h) => { g.fillStyle = '#c0281f'; g.fillRect(0, 0, w, h); g.fillStyle = '#f0c030'; g.beginPath(); g.roundRect(26, 26, w - 52, h - 52, 34); g.fill(); g.fillStyle = '#16130c'; g.textAlign = 'center'; g.font = '500 78px "Helvetica Neue", Arial, sans-serif'; ['Ei', 'talvikunnossapitoa', 'Ej vinterunderhåll'].forEach((s, i) => g.fillText(s, w / 2, 122 + i * 96, w - 90)); }, 768, 400, 0.78, 0.40);
  const infoAt: P2 = [-834.6, -675.4], turned_ = (o: THREE.Object3D, [x, z]: P2, h: number, d: number, turn: number, lean = 0) => { o.position.set(x + Math.sin(turn) * d, y(x, z) + h, z + Math.cos(turn) * d); o.rotation.set(-lean, turn, 0, 'YXZ'); group.add(o); };
  plate.receiveShadow = true; turned_(plate, [-835.55, -673.7], 2.16, 0.046, LOOK);
  const BLACK = painted('#17191b', 0.4), LEAN = 0.95;
  board(...infoAt, LOOK - 0.5, [...[-0.38, 0.38].map((o) => soft(0.06, 1.25, 0.06, o, 0.5, -0.02, BLACK, 0.006)), soft(1.02, 0.64, 0.03, 0, 0, 0, BLACK, 0.006).rotateX(-LEAN).translate(0, 1.12, 0)]);
  const info = words((g, w, h) => {
    g.fillStyle = '#16181a'; g.fillRect(0, 0, w, h); g.fillStyle = '#eceae2'; g.font = '600 54px "Helvetica Neue", Arial, sans-serif'; g.fillText('Kuntoportaat', 48, 84); g.font = '400 34px "Helvetica Neue", Arial, sans-serif'; g.fillText('Träningstrappor · Exercise stairs', 48, 136, w - 96);
    g.fillStyle = '#e4b83a'; g.font = '700 120px "Helvetica Neue", Arial, sans-serif'; g.fillText('148', 48, 280); g.font = '400 34px "Helvetica Neue", Arial, sans-serif'; g.fillText('askelmaa · steg · steps', 290, 272); g.fillStyle = '#eceae2'; g.fillText('75 m', 48, 340);
    g.strokeStyle = '#e4b83a'; g.lineWidth = 7; g.beginPath(); for (let i = 0; i < 12; i++) { const x = 540 + i * 34, q = 560 - i * 22; g.lineTo(x, q); g.lineTo(x, q - 22); } g.stroke(); g.fillStyle = '#8d8f8c'; for (let i = 0; i < 5; i++) g.fillRect(48, 390 + i * 34, 380 - (i % 3) * 60, 11);
  }, 1000, 620, 0.98, 0.60);
  turned_(info, infoAt, 1.12 + Math.cos(LEAN) * 0.018, Math.sin(LEAN) * 0.018, LOOK - 0.5, LEAN); info.receiveShadow = true;
  const scene: Scene = { group, reach: 260, update(x, z) { for (const c of chunks) c.mesh.visible = Math.hypot(c.x - x, c.z - z) < this.reach! + 120; } };
  return scene;
}
/** The lights under the southern rail: x, height of the tread, z. */
function lightsOf(t: Terrain): P3[] {
  const r = sidesOf(flightsOf(t))[0], out: P3[] = []; let left = 1.2;
  for (let i = 1; i < r.length; i++) { const p = r[i - 1], q = r[i], l = Math.hypot(q[0] - p[0], q[2] - p[2]); for (; left < l; left += 3.5) { const e = left / l; out.push([p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e, p[2] + (q[2] - p[2]) * e]); } left -= l; }
  return out;
}

// ---- the field
/** The masts round the field, and which way each shines. */
const MASTS: P2[] = [[-705, -717.6], [-671.1, -691.3], [-637.2, -664.6], [-755.1, -653.4], [-720.9, -627.2], [-685.7, -602.5]], HIGH = 15.5;
export const FLOODS: Floods = { at: MASTS, h: HIGH };
const LAMP: Stuff = ['#e9ecea', 0.25, 0.1, 0], GREY = painted('#8d9396', 0.4);
const mast = () => join([turned([[0.19, -0.4], [0.19, 0], [0.15, 0.4], [0.075, HIGH], [0.001, HIGH + 0.02]], ZINC, 0, 0, 16), soft(0.7, 0.3, 0.7, 0, 0.02, 0, CONCRETE), soft(0.12, 0.5, 0.05, 0, 1.0, 0.17, GREY), rod([[-1.1, HIGH - 0.1, 0.05], [1.1, HIGH - 0.1, 0.05]], 0.04, ZINC, 8),
  ...[-0.85, 0, 0.85].flatMap((x) => [soft(0.62, 0.16, 0.42, 0, 0, 0, painted('#3b4043', 0.4)).rotateX(0.42).translate(x, HIGH + 0.05, 0.2), soft(0.56, 0.02, 0.36, 0, -0.085, 0, LAMP, 0.004).rotateX(0.42).translate(x, HIGH + 0.05, 0.2)])]);
/** A bench for the substitutes, without a back. */
const bench = () => join([...[-0.15, 0, 0.15].map((z) => soft(2.6, 0.045, 0.13, 0, 0.45, z, wood('#8b7a5f', 1))), ...[-1, 1].flatMap((s) => [soft(0.06, 0.43, 0.06, s, 0.21, 0, ZINC), soft(0.06, 0.05, 0.42, s, 0.41, 0, ZINC)])]);
const hurdle = () => join([...[-0.55, 0.55].flatMap((x) => [rod([[x, 0.02, 0.55], [x, 0.03, 0], [x, 0.82, 0]], 0.016, CHROME, 8)]), soft(1.2, 0.07, 0.02, 0, 0.80, 0, plastic('#e8e6dd', 0.5)), ...[-0.4, 0, 0.4].map((x) => soft(0.2, 0.072, 0.022, x, 0.80, 0, painted('#b3322b', 0.5)))]);
/** Long low steps to sit on, set into the bank along the home straight. */
const stand = () => join([0, 1].flatMap((k) => [soft(9, 0.42, 0.1, 0, 0.15 + k * 0.4, -k * 1.0, CONCRETE), ...[0, 1].map((q) => soft(9, 0.045, 0.19, 0, 0.385 + k * 0.4, -0.02 - k * 1.0 - q * 0.21, wood('#8b7a5f', 1))), ...[-4, -2, 0, 2, 4].map((x) => soft(0.12, 0.3 + k * 0.4, 0.42, x, 0.12 + k * 0.2, -0.16 - k * 1.0, CONCRETE))]));
/** The rim of the jumping pit. */
const PIT: P2[] = [[-707.2, -717.8], [-700.3, -711.9], [-702.6, -709.5], [-709.7, -714.8]];

export function pyrkkaThings(): Thing[] {
  const thing = (geometry: THREE.BufferGeometry, spots: number[][], solid: number[][] = [], range = 260): Thing => ({ geometry, spots, range, lines: [], solid: spots.flatMap(([x, z, a]) => solid.map(([u, v, r]) => [x + Math.cos(a) * u + Math.sin(a) * v, z - Math.sin(a) * u + Math.cos(a) * v, r])) });
  const NE = Math.atan2(-0.616, 0.788), SW = Math.atan2(0.616, -0.788); // from the north-eastern side onto the field, and from the south-western
  const side = PIT.map((p, i): number[] => { const q = PIT[(i + 1) % 4]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.atan2(q[0] - p[0], q[1] - p[1]), Math.hypot(q[0] - p[0], q[1] - p[1])]; });
  return [
    thing(mast(), MASTS.map(([x, z], i) => [x, z, i < 3 ? NE : SW]), [[0, 0, 0.22]], 900),
    thing(bench(), [[-672.4, -676.2, NE], [-706.2, -702.5, NE], [-705.5, -626.6, SW], [-741.3, -654.6, SW]], [[-0.9, 0, 0.3], [0, 0, 0.3], [0.9, 0, 0.3]]),
    thing(hurdle(), [[-647.4, -669.6, 0.9], [-646.6, -669.0, 0.92], [-645.9, -668.3, 0.86]], [[0, 0, 0.35]], 120),
    thing(stand(), [[-745.2, -644.7, SW], [-737.8, -638.8, SW], [-730.4, -633.0, SW]], [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((u) => [u, -0.6, 0.75])),
    ...side.map(([x, z, a, l]) => thing(soft(0.08, 0.3, l + 0.08, 0, -0.09, 0, wood('#9a8a6c', 3)), [[x, z, a]], [], 200)),
  ];
}

export const pyrkkaGlow = (t: Terrain): [number, number, number, number, number][] => [
  ...lightsOf(t).map(([x, y, z]): [number, number, number, number, number] => [x, z, y + RAIL - 0.05, RAIL - 0.05, 0.035]),
  // What the masts give to those on the field; mats and lines have their own (`FLOODS`).
  ...MASTS.flatMap(([x, z], i) => [2.5, 6, 18, 30].map((d): [number, number, number, number, number] => { const s = i < 3 ? 1 : -1, u = x - 0.616 * d * s, v = z + 0.788 * d * s; return [u, v, t.ground(u, v) + 5, 5, d < 10 ? 0.4 : 0.12]; })),
];
export { TOP as LOOKOUT };
