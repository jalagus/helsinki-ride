// The café on the beach at Kasinonranta: a long glazed pavilion with a deep white eave, its boarded terrace, and what stands on it.
// After photographs from the owner and the builders of the terrace; the plan is read from the city's aerial photo. Outline, terrace and trunks must match tools/map/cafe.py.
import * as THREE from 'three';
import './buildings'; // first: it and `kit.ts` need each other
import type { Mesher } from './buildings';
import type { Building } from './data';
import type { Thing } from './kasinonranta';
import { Plan } from './kit';
import { DARK, disc, dress, join, painted, plastic, rod, soft, type Stuff, turned, wood } from './propKit';
import { beam, C, cap, chance, FLAT, glass, METAL, type P2, type Side, side, sign } from './shapes';
import { STYLE, TEXTURE } from './styles';
import type { Terrain } from './terrain';

/** u along the glass front from its north end, v out over the terrace. */
const FRONT = new Plan([-385.76, 171.11], [-377.61, 186.34]), LONG = 17.28, DEEP = 4.4;
/** The turn of things that face away from the front. */
const OUT = Math.atan2(-FRONT.uz, FRONT.ux);
const GLASS = 2.5, FASCIA = 0.40, EAVE = 1.05;
const PAINT = C('#f1f0eb'), EDGE = C('#1d1f20'), CLAD = C('#4a4038'), STEEL = C('#a9adae');

/** Posts between the panes, in metres along the front, and the first post of each door leaf. */
const POSTS = [0, 1.15, 2.75, 3.85, 4.95, 6.05, 7.15, 8.25, 9.35, 10.45, 11.55, 12.6, 13.65, 14.85, 16.05, LONG], DOORS = [2, 3, 10, 11];

/** A wall of glass between slim posts, with door leaves where asked and the name in small letters across the panes. */
function glazing(m: Mesher, s: Side, posts: number[], doors: number[], y: number, seed: number) {
  const top = y + GLASS, small = m.fine ?? m;
  for (const u of posts) beam(m, s, Math.max(0, u - 0.04), Math.min(s.len, u + 0.04), -0.10, 0.04, y - 0.1, top, PAINT, METAL);
  beam(m, s, 0, s.len, -0.10, 0.045, top - 0.09, top + 0.02, PAINT, METAL); beam(m, s, 0, s.len, -0.10, 0.05, y - 0.4, y + 0.07, PAINT, METAL);
  for (let k = 0; k + 1 < posts.length; k++) {
    const a = posts[k] + 0.04, b = posts[k + 1] - 0.04, door = doors.includes(k), text = door ? 'PAVILJONKI' : b - a > 1.3 ? 'KASINONRANTA PAVILJONKI' : 'LAUTTASAARI', size = door ? 0.052 : 0.036, wide = text.length * size * 0.933;
    const low = y + 0.07, high = top - 0.09, room = (u: number, h: number) => [u, h - y, s.len, GLASS];
    m.quad([s.at(a, -0.05, low), s.at(a, -0.05, high), s.at(b, -0.05, high), s.at(b, -0.05, low)], [-s.dz, 0, s.dx], C('#2b2e31'), [room(a, low), room(a, high), room(b, high), room(b, low)], [STYLE.glazed, 1, seed]);
    if (door) {
      for (const u of [a, b - 0.095]) beam(m, s, u, u + 0.095, -0.05, 0.015, y + 0.07, top - 0.09, PAINT, METAL);
      beam(m, s, a, b, -0.05, 0.014, y + 0.07, y + 0.29, PAINT, METAL); beam(m, s, a, b, -0.05, 0.014, top - 0.22, top - 0.09, PAINT, METAL);
      const u = doors.includes(k + 1) ? b - 0.05 : a + 0.05, w = doors.includes(k + 1) ? -1 : 1;
      beam(small, s, u - 0.02, u + 0.02, 0, 0.022, y + 0.96, y + 1.16, STEEL, METAL); beam(small, s, Math.min(u, u + w * 0.12), Math.max(u, u + w * 0.12), 0.05, 0.068, y + 1.08, y + 1.10, STEEL, METAL);
    }
    if (wide < b - a - (door ? 0.2 : 0)) { const p = s.at((a + b - wide) / 2, -0.048, y + 1.12); sign(small, text, p[0], p[1], p[2], s.dx, s.dz, size, PAINT); }
  }
}

/** Light that falls out through the glass after dark, for the lamp map: place, height, height above the floor, strength. */
export const cafeGlow = (t: Terrain): [number, number, number, number, number][] => (t.floors[0] ? [1.5, 4.4, 7.3, 10.2, 13.1, 16].map((u) => { const [x, z] = FRONT.p(u, 0.7), y = t.floors[0].f.y; return [x, z, y + 1.9, 1.9, 0.30]; }) : []);

/** The boards: 195 mm wide along the front, their ends in line, cut round the trunks. */
function boards(m: Mesher, t: Terrain) {
  const floor = t.floors[0]?.f; if (!floor) return;
  const y = floor.y, ring = floor.o.map(([x, z]) => FRONT.uv(x, z)), holes = floor.holes.map(([x, z, r]) => [...FRONT.uv(x, z), r]), STEP = 0.201, LENGTH = 4.8;
  const cross = (v: number) => ring.flatMap(([u0, v0], i) => { const [u1, v1] = ring[(i + 1) % ring.length]; return (v0 <= v) !== (v1 <= v) ? [u0 + ((u1 - u0) * (v - v0)) / (v1 - v0)] : []; }).sort((a, b) => a - b);
  const lo = Math.min(...ring.map((p) => p[1])), hi = Math.max(...ring.map((p) => p[1])), pale = C('#d8cbb4'), under = C('#1f1c19');
  for (let v = lo, k = 0; v < hi; v += STEP, k++) {
    const w = Math.min(hi - 0.0005, v + STEP - 0.007), a = cross(v + 0.0005), b = cross(w), mid = cross((v + w) / 2);
    for (let i = 0; i + 1 < mid.length; i += 2) {
      const skew = a.length === mid.length && b.length === mid.length, [a0, a1, b0, b1] = skew ? [a[i], a[i + 1], b[i], b[i + 1]] : [mid[i], mid[i + 1], mid[i], mid[i + 1]];
      // Where a board stops: its own ends, the joint across the terrace, and the openings.
      let runs: [number, number][] = [[Math.min(a0, b0), Math.max(a1, b1)]];
      for (const [hu, hv, r] of holes) { const d = Math.abs((v + w) / 2 - hv); if (d < r) { const h = Math.sqrt(r * r - d * d); runs = runs.flatMap(([p, q]): [number, number][] => (q < hu - h || p > hu + h ? [[p, q]] : [[p, hu - h], [hu + h, q]].filter(([e, f]) => f - e > 0.05) as [number, number][])); } }
      for (const [p, q] of runs) {
        const at = (u: number, c: number, h: number) => { const lo2 = c === v ? a0 : b0, hi2 = c === v ? a1 : b1; return FRONT.at(u <= p + 1e-6 && p === Math.min(a0, b0) ? lo2 : u >= q - 1e-6 && q === Math.max(a1, b1) ? hi2 : u, c, h); };
        m.face([at(p, v, y - 0.022), at(q, v, y - 0.022), at(q, w, y - 0.022), at(p, w, y - 0.022)], under, FLAT);
        for (let n = Math.floor(p / LENGTH); n * LENGTH < q; n++) {
          const e = Math.max(p, n * LENGTH + 0.003), f = Math.min(q, (n + 1) * LENGTH - 0.003); if (f - e < 0.02) continue;
          const s = chance(3.7, k * 17 + n), c = pale.clone().multiplyScalar(0.92 + 0.13 * s), o = s * 40;
          m.face([at(e, v, y), at(f, v, y), at(f, w, y), at(e, w, y)], c, [STYLE.timber, 1, s], true, [[o, o + e], [o, o + f], [o + w - v, o + f], [o + w - v, o + e]]);
        }
      }
    }
  }
  // The board on edge that closes the terrace, wherever it does not meet the house.
  const inside: P2 = [-383, 188], n = floor.o.length;
  floor.o.forEach((p, i) => { const q = floor.o[(i + 1) % n], v = [p, q].map((o) => FRONT.uv(...o)); if (Math.abs(v[0][1]) < 0.3 && Math.abs(v[1][1]) < 0.3 || Math.abs(v[0][0] - LONG) < 0.5 && Math.abs(v[1][0] - LONG) < 0.5) return; const s = side(p, q, inside); beam(m, s, -0.03, s.len + 0.03, 0.001, 0.032, y - 0.38, y + 0.001, pale, [STYLE.timber, 1, 0.4]); });
}

/** The pavilion with its terrace. */
export function kasino(m: Mesher, _: Building, t: Terrain) {
  const a = FRONT, y = t.floors[0]?.f.y ?? 1.55, top = y + GLASS, roof = top + FASCIA, [back, south, front, north] = a.sides(0, LONG, -DEEP, 0), wall = [STYLE.plain, TEXTURE.wood, 0.3];
  glazing(m, front, POSTS, DOORS, y, 0.22); glazing(m, north, [0, 1.47, 2.93, north.len], [], y, 0.41); glazing(m, south, [0, 1.47, 2.93, south.len], [], y, 0.63);
  beam(m, back, 0, back.len, -0.12, 0.02, y - 0.5, top, CLAD, wall);
  // The roof: a white eave right round, a dark edge above it with its gutter, low seams across the sheet.
  const slab = (s: Side, u0: number, u1: number, o0: number, o1: number, bottom: number, height: number) => {
    beam(m, s, u0, u1, o0, o1, bottom, bottom + height, PAINT, METAL); beam(m, s, u0 - 0.05, u1 + 0.05, o0 - 0.05, o1 + 0.05, bottom + height, bottom + height + 0.075, EDGE, METAL);
    for (let u = u0 + 0.6; u < u1; u += 1.1) beam(m, s, u - 0.012, u + 0.012, o0, o1 + 0.02, bottom + height + 0.07, bottom + height + 0.10, EDGE, METAL);
    m.face([s.at(u0, o0, bottom + height + 0.08), s.at(u1, o0, bottom + height + 0.08), s.at(u1, o1, bottom + height + 0.08), s.at(u0, o1, bottom + height + 0.08)], C('#3c4240'), [STYLE.roof, 0, 0.3]);
  };
  slab(front, -0.75, LONG + 0.75, -DEEP - 0.35, EAVE, top, FASCIA);
  beam(m, front, -0.8, LONG + 0.8, EAVE + 0.05, EAVE + 0.13, roof - 0.02, roof + 0.05, EDGE, METAL);
  for (const u of [11.9, 14.2, 16.4]) { beam(m, front, u - 0.05, u + 0.05, EAVE, EAVE + 0.07, top + 0.13, top + 0.23, PAINT, METAL); beam(m, front, u - 0.11, u + 0.11, EAVE + 0.06, EAVE + 0.24, top + 0.09, top + 0.23, PAINT, METAL); }
  // The kitchen wing behind: boards, a band of windows and a roof of its own, a little higher.
  const [u0, u1, v0, v1] = [8.25, LONG, -13.3, -DEEP], wing = a.sides(u0, u1, v0, v1), high = y + 2.75;
  wing.forEach((s, i) => { if (i === 2) return; beam(m, s, 0, s.len, -0.12, 0, y - 0.6, high, CLAD, wall); const n = Math.max(1, Math.round(s.len / 2.6)); for (let k = 0; k < n; k++) { const mid = ((k + 0.5) * s.len) / n; glass(m, s, mid - 0.95, mid + 0.95, y + 1.0, y + 2.2, 0.012, 0.95, 1.2, 0.3 + k * 0.1); for (const [p, q, c, d] of [[-1, 1, 0.93, 1.0], [-1, 1, 2.2, 2.27], [-1, -0.94, 1, 2.2], [0.94, 1, 1, 2.2], [-0.03, 0.03, 1, 2.2]]) beam(m, s, mid + p, mid + q, 0, 0.04, y + c, y + d, PAINT); } });
  slab(side(a.p(u0, v1), a.p(u1, v1), a.p(u1, v0)), -0.6, u1 - u0 + 0.6, v0 - v1 - 0.6, 0.05, high, 0.34);
  // Flues of the kitchen: a black box with a round steel hood.
  for (const [u, v, h] of [[8.6, -2.9, 0.62], [10.6, -9.6, 0.9], [15.2, -7.4, 0.8]]) {
    const base = v > -DEEP ? roof + 0.05 : high + 0.38, [x, z] = a.p(u, v), tube = (r: number, y0: number, y1: number) => { const p = (k: number, h2: number) => { const q = (k / 16) * Math.PI * 2; return [x + Math.cos(q) * r, h2, z + Math.sin(q) * r]; }; for (let k = 0; k < 16; k++) m.face([p(k, y0), p(k, y1), p(k + 1, y1), p(k + 1, y0)], STEEL, METAL, false); cap(m, Array.from({ length: 16 }, (_2, k) => { const q = p(k, 0); return [q[0], q[2]] as P2; }), y1, STEEL, STYLE.metal); };
    a.box(m, u, v, 0.24, 0.24, base, base + h * 0.55, EDGE, STYLE.metal); tube(0.17, base + h * 0.55, base + h * 0.8); tube(0.23, base + h * 0.72, base + h);
  }
  boards(m, t);
}

// --- Furniture. Whoever sits looks towards +z.
type P = [number, number, number];
const TEAK = '#b98a56', TEAK_OLD = '#a07850', WHITE: Stuff = plastic('#e9e8e2', 0.55), STRAP: Stuff = ['#e6e6e1', 0.6, 0, 0], BROWN: Stuff = ['#6a4c38', 0.6, 0, 0], IRON = painted('#17191a', 0.4), CANVAS: Stuff = ['#1b1d20', 0.95, 0, 7], CANE: Stuff = ['#c9a873', 0.8, 0, 7], PALE: Stuff = ['#cfc8b8', 0.75, 0, 7];
const both = (f: (s: number) => THREE.BufferGeometry[]) => [-1, 1].flatMap(f);
/** A bar between two points, `w` across (level) and `h` the other way. */
function bar(p: P, q: P, w: number, h: number, s: Stuff | string): THREE.BufferGeometry {
  const a = new THREE.Vector3(...p), b = new THREE.Vector3(...q), d = b.clone().sub(a), l = d.length(), up = Math.abs(d.y) > l * 0.98 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const n = [Math.abs(d.x), Math.abs(d.y), Math.abs(d.z)], along = (n.indexOf(Math.max(...n)) + 1) as 1 | 2 | 3;
  return dress(new THREE.BoxGeometry(w, h, l).applyMatrix4(new THREE.Matrix4().lookAt(b, a, up).setPosition(a.add(b).multiplyScalar(0.5))), typeof s === 'string' ? wood(s, along) : s);
}
/** Straps woven over and under each other in the square between four corners (a to b across, d and c the far side), sagging by `sag` along `n`. */
function woven(a: P, b: P, d: P, across: number, along: number, s: Stuff, n: P, sag = 0.012, share = 0.86): THREE.BufferGeometry[] {
  const A = new THREE.Vector3(...a), U = new THREE.Vector3(...b).sub(A), V = new THREE.Vector3(...d).sub(A), N = new THREE.Vector3(...n), pos: number[] = [];
  const at = (u: number, v: number, o: number) => A.clone().addScaledVector(U, u).addScaledVector(V, v).addScaledVector(N, o - sag * 16 * u * (1 - u) * v * (1 - v));
  const quad = (p: THREE.Vector3[]) => { for (const k of [0, 1, 2, 0, 2, 3]) pos.push(p[k].x, p[k].y, p[k].z); }, e = 0.0022;
  for (let i = 0; i < across; i++) for (let j = 0; j < along; j++) {
    // Each crossing: one strap above, the other below, changing places like a chessboard.
    const o = (i + j) % 2 ? e : -e, u0 = (i + (1 - share) / 2) / across, u1 = (i + (1 + share) / 2) / across, v0 = (j + (1 - share) / 2) / along, v1 = (j + (1 + share) / 2) / along, c0 = i / across, c1 = (i + 1) / across, r0 = j / along, r1 = (j + 1) / along;
    quad([at(u0, r0, 0), at(u1, r0, 0), at(u1, (r0 + r1) / 2, o), at(u0, (r0 + r1) / 2, o)]); quad([at(u0, (r0 + r1) / 2, o), at(u1, (r0 + r1) / 2, o), at(u1, r1, 0), at(u0, r1, 0)]);
    quad([at(c0, v0, 0), at((c0 + c1) / 2, v0, -o), at((c0 + c1) / 2, v1, -o), at(c0, v1, 0)]); quad([at((c0 + c1) / 2, v0, -o), at(c1, v0, 0), at(c1, v1, 0), at((c0 + c1) / 2, v1, -o)]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return [dress(g, s)];
}
/** A dining chair of teak with seat and back of woven straps. */
const diner = (s: Stuff) => join([
  ...both((k) => [bar([k * 0.235, 0, -0.27], [k * 0.225, 0.44, -0.20], 0.034, 0.042, TEAK), bar([k * 0.225, 0.42, -0.205], [k * 0.225, 0.86, -0.30], 0.032, 0.040, TEAK), bar([k * 0.245, 0, 0.26], [k * 0.225, 0.43, 0.215], 0.034, 0.040, TEAK),
    bar([k * 0.225, 0.415, -0.21], [k * 0.225, 0.425, 0.23], 0.034, 0.045, TEAK), bar([k * 0.232, 0.19, -0.235], [k * 0.235, 0.19, 0.235], 0.020, 0.032, TEAK)]),
  bar([-0.22, 0.42, 0.215], [0.22, 0.42, 0.215], 0.03, 0.04, TEAK), bar([-0.22, 0.42, -0.20], [0.22, 0.42, -0.20], 0.03, 0.04, TEAK), bar([-0.22, 0.25, -0.235], [0.22, 0.25, -0.235], 0.02, 0.035, TEAK), bar([-0.22, 0.555, -0.234], [0.22, 0.555, -0.234], 0.022, 0.03, TEAK), bar([-0.22, 0.835, -0.294], [0.22, 0.835, -0.294], 0.022, 0.03, TEAK),
  ...woven([-0.235, 0.452, 0.225], [0.235, 0.452, 0.225], [-0.235, 0.450, -0.205], 13, 12, s, [0, 1, 0], 0.018), ...woven([-0.222, 0.545, -0.218], [0.222, 0.545, -0.218], [-0.222, 0.85, -0.284], 13, 9, s, [0, 0, 1], 0.02),
  // The straps go round the frame at the edges.
  ...both((k) => [soft(0.05, 0.05, 0.40, k * 0.232, 0.427, 0.01, s, 0.012), soft(0.045, 0.045, 0.30, 0, 0, 0, s, 0.012).rotateX(-Math.PI / 2 - 0.215).translate(k * 0.224, 0.70, -0.265)]),
]);
/** A wide, low chair with arms, its seat of cord woven in open squares. */
const lounger = () => join([
  ...both((k) => [bar([k * 0.31, 0, 0.33], [k * 0.31, 0.56, 0.28], 0.032, 0.05, TEAK_OLD), bar([k * 0.31, 0, -0.42], [k * 0.31, 0.36, -0.24], 0.032, 0.05, TEAK_OLD), bar([k * 0.31, 0.30, -0.22], [k * 0.31, 0.88, -0.50], 0.032, 0.05, TEAK_OLD),
    bar([k * 0.33, 0.57, 0.36], [k * 0.33, 0.54, -0.36], 0.065, 0.024, TEAK_OLD), bar([k * 0.31, 0.36, 0.31], [k * 0.31, 0.29, -0.26], 0.03, 0.05, TEAK_OLD)]),
  bar([-0.31, 0.36, 0.30], [0.31, 0.36, 0.30], 0.03, 0.05, TEAK_OLD), bar([-0.31, 0.29, -0.23], [0.31, 0.29, -0.23], 0.03, 0.05, TEAK_OLD), bar([-0.31, 0.86, -0.49], [0.31, 0.86, -0.49], 0.03, 0.05, TEAK_OLD), bar([-0.31, 0.12, 0.32], [0.31, 0.12, 0.32], 0.02, 0.04, TEAK_OLD),
  ...woven([-0.30, 0.392, 0.31], [0.30, 0.392, 0.31], [-0.30, 0.325, -0.24], 13, 12, PALE, [0, 1, 0], 0.03, 0.62), ...woven([-0.30, 0.36, -0.225], [0.30, 0.36, -0.225], [-0.30, 0.89, -0.475], 13, 12, PALE, [0, 0, 1], 0.03, 0.62),
]);
/** A chair of white wicker all over. */
const wicker = () => join([...both((k) => [rod([[k * 0.20, 0, 0.22], [k * 0.21, 0.42, 0.20]], 0.019, PALE, 7), rod([[k * 0.20, 0, -0.25], [k * 0.21, 0.42, -0.20], [k * 0.20, 0.90, -0.30]], 0.019, PALE, 7)]),
  soft(0.45, 0.05, 0.44, 0, 0.43, 0, PALE, 0.022), ...woven([-0.225, 0.459, 0.22], [0.225, 0.459, 0.22], [-0.225, 0.459, -0.21], 16, 16, PALE, [0, 1, 0], 0.004, 0.92), ...woven([-0.20, 0.46, -0.215], [0.20, 0.46, -0.215], [-0.20, 0.90, -0.305], 14, 16, PALE, [0, 0, 1], 0.012, 0.78), rod([[-0.20, 0.90, -0.30], [0, 0.915, -0.31], [0.20, 0.90, -0.30]], 0.02, PALE, 7)]);
/** A folding deckchair: two crossed frames and a sling of canvas. */
function deckchair(s: Stuff) {
  const long = (k: number): THREE.BufferGeometry => bar([k * 0.29, 0.02, 0.52], [k * 0.29, 0.98, -0.52], 0.024, 0.048, TEAK), short = (k: number) => bar([k * 0.255, 0.02, -0.46], [k * 0.255, 0.42, 0.40], 0.024, 0.045, TEAK);
  const line: P[] = [[0, 0.985, -0.50], [0, 0.72, -0.31], [0, 0.44, -0.13], [0, 0.29, 0.02], [0, 0.26, 0.15], [0, 0.32, 0.30], [0, 0.425, 0.405]], pos: number[] = [], curve = new THREE.CatmullRomCurve3(line.map((p) => new THREE.Vector3(...p))), pts = curve.getPoints(22);
  for (let i = 0; i < 22; i++) { const [p, q] = [pts[i], pts[i + 1]], w = 0.235; for (const [x, v] of [[-w, p], [w, p], [w, q], [-w, p], [w, q], [-w, q]] as const) pos.push(x, v.y, v.z); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return join([...both((k) => [long(k), short(k), bar([k * 0.32, 0.60, -0.10], [k * 0.32, 0.055, -0.40], 0.020, 0.035, TEAK)]), ...[[0.985, -0.51], [0.10, 0.43]].map(([y, z]) => bar([-0.30, y, z], [0.30, y, z], 0.03, 0.03, TEAK)), ...[[0.42, 0.40], [0.05, -0.43]].map(([y, z]) => bar([-0.26, y, z], [0.26, y, z], 0.03, 0.03, TEAK)), dress(g, s)]);
}
/** A round table of wood on a black foot. */
const round = () => join([dress(new THREE.CylinderGeometry(0.40, 0.395, 0.028, 40).translate(0, 0.735, 0), wood('#a9845a', 1)), turned([[0.001, 0.03], [0.225, 0.012], [0.235, 0.0]], IRON, 0, 0, 32), turned([[0.10, 0.028], [0.045, 0.05], [0.038, 0.09], [0.038, 0.70], [0.12, 0.718]], IRON)]);
/** A square white table on a cast foot with four claws. */
const cast = () => join([soft(0.72, 0.042, 0.72, 0, 0.735, 0, WHITE, 0.006), soft(0.42, 0.018, 0.42, 0, 0.705, 0, IRON, 0.006), turned([[0.001, 0.13], [0.055, 0.13], [0.062, 0.17], [0.036, 0.22], [0.030, 0.30], [0.042, 0.33], [0.042, 0.36], [0.026, 0.40], [0.026, 0.68], [0.05, 0.70]], IRON),
  ...[0, 1, 2, 3].map((k) => rod([[0.03, 0.16, 0], [0.12, 0.135, 0], [0.21, 0.065, 0], [0.29, 0.045, 0], [0.325, 0.018, 0]], 0.021, IRON, 8, 0.5).rotateY((k * Math.PI) / 2 + Math.PI / 4)), ...[0, 1, 2, 3].map((k) => soft(0.075, 0.034, 0.05, 0.315, 0.017, 0, IRON, 0.014).rotateY((k * Math.PI) / 2 + Math.PI / 4))]);
/** A drum of cane with a black waist and a white top. */
const drum = () => join([turned([[0.20, 0], [0.215, 0.02], [0.175, 0.15]], CANE, 0, 0, 24), turned([[0.175, 0.15], [0.150, 0.23], [0.175, 0.31]], ['#1c1b1a', 0.8, 0, 7], 0, 0, 24), turned([[0.175, 0.31], [0.225, 0.44], [0.232, 0.455]], CANE, 0, 0, 24), ...[0.03, 0.07, 0.11, 0.35, 0.39, 0.43].map((y) => { const r = y < 0.2 ? 0.215 - (y - 0.02) * 0.31 : 0.175 + (y - 0.31) * 0.385; return turned([[r, y - 0.008], [r + 0.006, y], [r, y + 0.008]], CANE, 0, 0, 24); }), disc(0.235, 0.02, 0, 0.465, 0, 'y', WHITE, 32)]);
/** A long folding table of teak slats. */
const folding = () => join([...Array.from({ length: 9 }, (_, k) => soft(1.85, 0.022, 0.082, 0, 0.74, (k - 4) * 0.089, wood(k % 2 ? '#a8794a' : TEAK, 1), 0.004)), ...both((k) => [bar([k * 0.62, 0.725, -0.38], [k * 0.62, 0.725, 0.38], 0.04, 0.03, TEAK_OLD), bar([k * 0.66, 0.0, -0.34], [k * 0.66, 0.71, 0.30], 0.026, 0.055, TEAK_OLD), bar([k * 0.60, 0.0, 0.34], [k * 0.60, 0.71, -0.30], 0.026, 0.055, TEAK_OLD)]), ...both((k) => [bar([-0.66, 0.10, k * 0.25], [0.66, 0.10, k * 0.25], 0.024, 0.04, TEAK_OLD)])]);
/** A folding chair of slats, with a frame like an A. */
const slatted = () => join([...both((k) => [bar([k * 0.215, 0, 0.22], [k * 0.215, 0.80, -0.24], 0.022, 0.042, TEAK_OLD), bar([k * 0.185, 0, -0.25], [k * 0.185, 0.45, 0.16], 0.022, 0.040, TEAK_OLD)]), ...Array.from({ length: 7 }, (_, k) => soft(0.40, 0.014, 0.044, 0, 0.445, -0.16 + k * 0.055, wood(TEAK, 1), 0.004)), bar([-0.215, 0.77, -0.225], [0.215, 0.77, -0.225], 0.016, 0.085, TEAK), bar([-0.215, 0.64, -0.15], [0.215, 0.64, -0.15], 0.016, 0.05, TEAK), bar([-0.215, 0.05, 0.19], [0.215, 0.05, 0.19], 0.02, 0.035, TEAK_OLD), bar([-0.185, 0.05, -0.20], [0.185, 0.05, -0.20], 0.02, 0.035, TEAK_OLD)]);
/** A white sunshade with six ribs on a round foot. */
function shade() {
  const pos: number[] = [], R = 1.42, N = 8, p = (k: number, r: number, y: number) => { const a = (k / N) * Math.PI * 2; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  // Between the ribs the cloth hangs a little.
  for (let k = 0; k < N; k++) for (let j = 0; j < 5; j++) for (let i = 0; i < 4; i++) { const q = (u: number, v: number) => { const a = p(k, (R * v), 0), b = p(k + 1, R * v, 0), h = 2.72 - 0.52 * v ** 1.12 - 0.075 * v * Math.sin(Math.PI * u); return [a[0] + (b[0] - a[0]) * u, h, a[2] + (b[2] - a[2]) * u]; }; const c = [q(i / 4, j / 5), q((i + 1) / 4, j / 5), q((i + 1) / 4, (j + 1) / 5), q(i / 4, (j + 1) / 5)]; for (const n of [0, 1, 2, 0, 2, 3]) pos.push(...c[n]); }
  for (let k = 0; k < N; k++) for (let i = 0; i < 4; i++) { const q = (u: number, d: number) => { const a = p(k, R, 0), b = p(k + 1, R, 0); return [a[0] + (b[0] - a[0]) * u, 2.20 - 0.075 * Math.sin(Math.PI * u) - d, a[2] + (b[2] - a[2]) * u]; }; const c = [q(i / 4, 0), q((i + 1) / 4, 0), q((i + 1) / 4, 0.16), q(i / 4, 0.16)]; for (const n of [0, 1, 2, 0, 2, 3]) pos.push(...c[n]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return join([dress(g, ['#e8e6de', 0.95, 0, 7]), rod([[0, 0, 0], [0, 2.80, 0]], 0.022, wood(TEAK, 2), 10), turned([[0.001, 0.07], [0.24, 0.06], [0.26, 0.0]], DARK, 0, 0, 24), ...Array.from({ length: N }, (_, k) => rod([p(k, 0.03, 2.66), p(k, R - 0.02, 2.175)], 0.008, wood(TEAK, 1), 5)), ...Array.from({ length: N }, (_, k) => rod([p(k, 0.03, 2.05), p(k, R * 0.52, 2.42)], 0.007, wood(TEAK, 1), 5))]);
}
/** A long box of black boards with a low clipped row in it. */
const trough = () => join([...both((k) => [soft(3.4, 0.46, 0.035, 0, 0.23, k * 0.22, painted('#202325', 0.7), 0.006), soft(0.035, 0.46, 0.44, k * 1.69, 0.23, 0, painted('#202325', 0.7), 0.006)]), soft(3.34, 0.03, 0.42, 0, 0.42, 0, ['#2f261e', 1, 0, 0], 0.004),
  ...Array.from({ length: 60 }, (_, i) => { const x = -1.6 + (i % 30) * 0.11, z = (i < 30 ? -0.09 : 0.09) + 0.05 * Math.sin(i * 7.3), h = 0.17 + 0.09 * chance(2.2, i), g = new THREE.IcosahedronGeometry(0.105, 1), q = g.attributes.position; for (let n = 0; n < q.count; n++) { const f = 0.75 + 0.5 * chance(q.getX(n) * 31 + i, Math.round(q.getY(n) * 97 + q.getZ(n) * 57)); q.setXYZ(n, q.getX(n) * f, q.getY(n) * f * (h / 0.17), q.getZ(n) * f); } g.computeVertexNormals(); return dress(g.translate(x, 0.44 + h * 0.4, z), [i % 5 ? '#4f6a34' : '#6b7d3e', 0.9, 0, 0]); })]);
/** The counter at the far end, and a wheeled bin. */
const counter = () => join([soft(2.6, 0.045, 0.62, 0, 1.08, 0, wood('#8a6a48', 1)), soft(2.45, 1.05, 0.46, 0, 0.53, 0, painted('#2a2c2d', 0.6), 0.01), soft(2.5, 0.08, 0.40, 0, 0.04, 0, DARK, 0.01)]);
const bin = (c: string) => join([dress(new THREE.CylinderGeometry(0.40, 0.33, 0.92, 4, 1).rotateY(Math.PI / 4).translate(0, 0.54, 0), plastic(c, 0.6)), soft(0.60, 0.05, 0.62, 0, 1.03, 0.01, plastic(c, 0.55), 0.02), soft(0.56, 0.045, 0.05, 0, 1.0, -0.32, plastic(c, 0.6), 0.02), ...both((k) => [disc(0.10, 0.05, k * 0.27, 0.10, -0.27, 'x', ['#151617', 0.85, 0, 0], 16)])]);
/** The black board that says the café is open. */
const board = () => join([...both((k) => [soft(0.62, 1.02, 0.02, 0, 0, 0, painted('#17191a', 0.6), 0.02).rotateX(k * -0.17).translate(0, 0.53, k * 0.13)]), dress(new THREE.CircleGeometry(0.11, 24).rotateX(-0.17).translate(0.02, 0.72, 0.112), plastic('#e3c62f', 0.6)), ...[0.50, 0.40, 0.31].map((y, k) => soft(0.36 - k * 0.07, 0.035, 0.004, 0, 0, 0, WHITE, 0.001).rotateX(-0.17).translate(0, y, 0.141 + (0.53 - y) * 0.17))]);

/** Everything on the terrace. Places are given along the front and out from it, or on the map. */
export function cafeThings(): Thing[] {
  const out: Thing[] = [], jog = (k: number) => chance(8.3, k) - 0.5;
  const put = (geometry: THREE.BufferGeometry, spots: number[][], solid: number, range = 170, lines: number[][] = []) => {
    const place = (a: number[], u: number, v: number) => { const s = Math.sin(a[2]), c = Math.cos(a[2]); return [a[0] + c * u + s * v, a[1] - s * u + c * v]; };
    out.push({ geometry, spots, range, solid: solid ? spots.map(([x, z]) => [x, z, solid]) : [], lines: spots.flatMap((a) => lines.map(([u0, v0, u1, v1]) => [...place(a, u0, v0), ...place(a, u1, v1)])) });
  };
  const at = (u: number, v: number, turn = 0) => [...FRONT.p(u, v), OUT + turn];
  /** Chairs round a table at a point on the map, each looking at it. */
  let count = 0;
  const round4 = (x: number, z: number, n: number, r: number, turn: number) => Array.from({ length: n }, (_, k) => { const a = turn + (k / n) * Math.PI * 2 + 0.16 * jog(++count), d = r + 0.14 * jog(++count); return [x + Math.sin(a) * d, z + Math.cos(a) * d, a + Math.PI + 0.35 * jog(++count)]; });

  const white: number[][] = [], brown: number[][] = [], tables: number[][] = [], squares: number[][] = [];
  // Near the glass: small tables with white chairs, and a row of wicker against the panes.
  for (const [u, v, n] of [[4.1, 2.3, 3], [15.4, 2.2, 3]]) { const s = at(u, v); tables.push(s); white.push(...round4(s[0], s[1], n, 0.68, OUT + 0.5)); }
  for (const [u, v] of [[6.7, 1.75], [6.2, 3.6], [11.3, 2.2]]) { const s = at(u, v, 0.1 * jog(++count)); squares.push(s); white.push(...round4(s[0], s[1], 4, 0.70, s[2])); }
  put(wicker(), [0.45, 1.0, 1.55, 7.3, 8.0, 8.6].map((u) => at(u, 0.42, 0.12 * jog(++count))), 0.24);
  // Under the sunshades at the south end, as the aerial photo has them.
  const shades = [[-388.8, 187.6], [-385.9, 188.5], [-382.5, 188.3], [-388.7, 190.8], [-386.1, 191.1], [-381.0, 191.4]]; put(shade(), shades.map(([x, z], k) => [x, z, k * 0.3]), 0.05, 320);
  shades.forEach(([x, z], k) => { const s = [x + 0.62, z + 0.35, OUT + 0.2 * jog(++count)]; (k % 3 === 1 ? tables : squares).push(s); (k % 2 ? brown : white).push(...round4(s[0], s[1], 4, 0.72, s[2])); });
  put(diner(STRAP), white, 0.25); put(diner(BROWN), brown, 0.25); put(round(), tables, 0.38); put(cast(), squares, 0.38);
  // Long folding tables in a row down the west side and out on the gravel.
  const rows = [[-389.6, 176.4, 0], [-389.6, 178.6, 0], [-389.6, 180.7, 0], [-389.6, 186.0, 0], [-392.75, 182.0, 0.1], [-392.7, 183.6, 0.1], [-392.6, 185.6, 0.1], [-392.4, 187.2, 0.1]].slice(0, 7);
  put(folding(), rows, 0, 170, [[-0.9, 0, 0.9, 0]]);
  put(slatted(), rows.flatMap(([x, z, a], k) => [-0.5, 0.45].flatMap((d) => [-1, 1].filter((q) => (k + q + (d > 0 ? 1 : 0)) % 5 !== 0).map((q) => [x + Math.cos(a) * d + 0.1 * jog(++count), z + q * 0.66 + 0.08 * jog(++count), a + (q > 0 ? Math.PI : 0) + 0.25 * jog(++count)]))), 0.2);
  // Low chairs round drums of cane in the middle, deckchairs towards the ship and at the south-east corner.
  const drums = [[-386.6, 176.2], [-386.4, 181.0], [-385.2, 193.6], [-374.6, 186.9]], low = drums.flatMap(([x, z], k) => round4(x, z, 3, 0.95, k * 1.3)), sling: number[][] = [], light: number[][] = [];
  for (let k = 0; k < 4; k++) { (k % 3 === 1 ? light : sling).push([-375.9 + k * 1.05, 193.4 + 0.2 * jog(++count), 0.15 * jog(++count)]); if (k < 3) drums.push([-375.38 + k * 1.05, 193.6]); }
  for (let k = 0; k < 5; k++) (k % 2 ? light : sling).push([-374.6 + k * 0.95, 190.9 + 0.2 * jog(++count), 0.15 * jog(++count)]);
  put(lounger(), low, 0.36); put(drum(), drums, 0.23); put(deckchair(CANVAS), sling, 0.32); put(deckchair(['#d9d2c0', 0.95, 0, 7]), light, 0.32);
  put(trough(), [[-386.9, 194.6, 0], [-383.2, 194.6, 0]], 0, 220, [[-1.7, 0, 1.7, 0]]);
  put(counter(), [[-374.9, 184.6 + 0.35, OUT + Math.PI / 2]], 0, 220, [[-1.3, 0, 1.3, 0]]); put(bin('#23406b'), [[-371.7, 184.2, OUT + Math.PI / 2]], 0.34); put(bin('#26302b'), [[-371.0, 183.85, OUT + Math.PI / 2]], 0.34);
  put(board(), [[-391.9, 194.4, -0.4]], 0.3);
  return out;
}
