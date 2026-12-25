// The beach at Kasinonranta: the climbing ship in front of the café, swings, climbing frame, fenced outdoor gym, volleyball nets and goals.
// Places and sizes are read from the city's 5 cm aerial photo of 2026, the ship's looks from photographs. Each thing faces +z before it is turned.
import * as THREE from 'three';
import { BOLT, CHROME, disc, dress, join, painted, plastic, rod, RUBBER, soft, type Stuff, turned, wood, ZINC } from './propKit';

/** What stands somewhere: its shape, places as [x, z, turn], what stops people as [x, z, radius] and as [x, z, x, z], and from how far it is seen. */
export interface Thing { geometry: THREE.BufferGeometry; spots: number[][]; solid: number[][]; lines: number[][]; range: number }

type P = [number, number, number];
const both = (f: (s: number) => THREE.BufferGeometry[]) => [-1, 1].flatMap(f), rand = (k: number) => { const v = Math.sin(k * 91.7) * 43758.5; return v - Math.floor(v); };
const shade = (c: string, k: number) => '#' + new THREE.Color(c).multiplyScalar(0.84 + 0.28 * rand(k)).getHexString();
const at = (table: number[][], z: number) => { let i = 0; while (i < table.length - 2 && z > table[i + 1][0]) i++; const [a, u] = table[i], [b, v] = table[i + 1], t = Math.max(0, Math.min(1, (z - a) / (b - a))); return u + (v - u) * t; };
/** A length of timber between two points, `w` across and `h` high. */
function beam(p: P, q: P, w: number, h: number, c: string): THREE.BufferGeometry {
  const a = new THREE.Vector3(...p), b = new THREE.Vector3(...q), d = b.clone().sub(a), l = d.length(), big = [Math.abs(d.x), Math.abs(d.y), Math.abs(d.z)], along = (big.indexOf(Math.max(...big)) + 1) as 1 | 2 | 3;
  return soft(w, h, l, 0, 0, 0, wood(c, along), 0.006).applyMatrix4(new THREE.Matrix4().lookAt(b, a, Math.abs(d.y) > l * 0.98 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0)).setPosition(a.add(b).multiplyScalar(0.5)));
}
/** Ropes or wires in squares between four corners: a to b along one side, d to c along the other. */
function mesh(a: P, b: P, c: P, d: P, n: number, m: number, r: number, s: Stuff): THREE.BufferGeometry[] {
  const mix = (p: P, q: P, t: number): P => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t], out: THREE.BufferGeometry[] = [];
  for (let i = 0; i <= n; i++) out.push(rod([mix(a, b, i / n), mix(d, c, i / n)], r, s, 4)); for (let j = 0; j <= m; j++) out.push(rod([mix(a, d, j / m), mix(b, c, j / m)], r, s, 4));
  return out;
}
const ROPE: Stuff = ['#cfc7b0', 0.9, 0, 7], TARRED: Stuff = ['#3a352e', 0.9, 0, 7];

// --- The ship: 15 m from stern to bow (+z), 8 m wide; a gangway runs all round, higher at both ends, over open sand.
const TIMBER = '#8f6b48', PALE = '#c9b38a', SPAR = '#8a5f3e', BLUE = painted('#2f649e'), WHITE = plastic('#ecebe4', 0.4);
const WIDE = [[-7.6, 1.5], [-6, 2.8], [-4, 3.6], [-1, 3.9], [2, 3.7], [4, 2.9], [5.6, 1.7], [6.8, 0.7]], HIGH = [[-7.6, 2.1], [-3.6, 2.1], [-2.0, 1.35], [2.0, 1.35], [3.6, 1.85], [6.8, 1.95]], WALK = 1.2;
function ship(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], w = (z: number) => at(WIDE, z), y = (z: number) => at(HIGH, z), whole = (z: number) => z < -6.1 || z > 4.9;
  for (let z = -7.55, k = 0; z < 6.75; z += 0.142, k++) {
    const lean = -Math.atan((y(z + 0.1) - y(z - 0.1)) / 0.2), board = (x0: number, x1: number, n: number) => soft(x1 - x0, 0.045, 0.134, 0, 0, 0, wood(shade(PALE, k * 3 + n), 1), 0.005).rotateX(lean).translate((x0 + x1) / 2, y(z), z);
    if (whole(z)) parts.push(board(-w(z), w(z), 0)); else parts.push(board(-w(z), -w(z) + WALK, 1), ...(z > -2.05 && z < 2.05 && Math.abs(Math.abs(z) - 1.0) > 0.35 ? [] : [board(w(z) - WALK, w(z), 2)]));
  }
  // Blue ramps on the port side, where the deck changes height.
  for (const e of [-1, 1]) parts.push(soft(WALK - 0.1, 0.05, 1.25, 0, 0, 0, BLUE, 0.01).rotateX(e * 0.12).translate(w(e) - WALK / 2, 1.42, e * 1.0));
  // Railings of upright boards outside, posts down into the sand, planks along the side.
  both((s) => {
    for (let z = -7.5, k = 0; z < 6.7; z += 0.128, k++) { if (Math.abs(z) < 0.72 || (s < 0 && Math.abs(z + 3.8) < 0.5) || (s > 0 && Math.abs(z - 2.75) < 0.4)) continue; parts.push(soft(0.026, 1.02, 0.098, s * (w(z) + 0.02), y(z) + 0.40, z, wood(shade(TIMBER, k + s * 400), 2), 0.006)); }
    for (let z = -7.45; z < 6.6; z += 1.4) { parts.push(soft(0.105, y(z) + 1.45, 0.105, s * (w(z) - 0.07), (y(z) + 0.65) / 2, z, wood(shade(TIMBER, z * 7), 2), 0.012)); if (!whole(z)) parts.push(soft(0.095, y(z) + 1.40, 0.095, s * (w(z) - WALK), (y(z) + 0.60) / 2, z, wood(shade(TIMBER, z * 9), 2), 0.012)); }
    for (let i = 0; i < 28; i++) { const a = -7.5 + i * 0.507, b = a + 0.507; parts.push(beam([s * (w(a) + 0.01), y(a) + 0.96, a], [s * (w(b) + 0.01), y(b) + 0.96, b], 0.12, 0.045, SPAR)); if (!whole(a) && !whole(b)) for (const h of [0.5, 0.92]) parts.push(rod([[s * (w(a) - WALK), y(a) + h, a], [s * (w(b) - WALK), y(b) + h, b]], 0.014, ROPE, 5));
      for (let k = 0; k < 4; k++) if (Math.abs((a + b) / 2) > 1.1 && (k > 1 || i % 7 !== 3)) parts.push(beam([s * (w(a) - 0.0), y(a) - 0.18 - k * 0.27, a], [s * (w(b) - 0.0), y(b) - 0.18 - k * 0.27, b], 0.032, 0.20, shade(TIMBER, i * 5 + k * 31 + s))); }
    // Curved ladders up to the gaps amidships.
    const arc = (z: number) => Array.from({ length: 7 }, (_, i) => { const a = (i / 6) * Math.PI * 0.5; return [s * (w(z) + 1.15 * Math.cos(a) ** 0.9), -0.05 + 1.95 * Math.sin(a), z]; });
    for (const z of [-0.45, 0.45]) parts.push(rod(arc(z), 0.028, painted('#33393d'), 8)); arc(0).slice(0, 6).forEach(([x, h]) => h > 0.1 && parts.push(rod([[x, h, -0.45], [x, h, 0.45]], 0.018, ZINC, 6)));
    return [];
  });
  // Stern board, and bridges across the well: one under the canopy, one round the forward mast.
  for (let x = -1.45, k = 0; x < 1.5; x += 0.128, k++) parts.push(soft(0.098, 1.35, 0.026, x, y(-7.6) + 0.35, -7.62, wood(shade(TIMBER, k + 77), 2), 0.006));
  for (const [z0, z1] of [[-4.6, -3.0], [1.1, 2.3]]) { for (let z = z0, k = 0; z < z1; z += 0.142, k++) parts.push(soft(2 * (w(z) - WALK), 0.045, 0.134, 0, y(z), z, wood(shade(PALE, k + 300), 1), 0.005)); for (const z of [z0, z1]) for (const h of [0.5, 0.92]) parts.push(rod([[-(w(z) - WALK), y(z) + h, z], [w(z) - WALK, y(z) + h, z]], 0.014, ROPE, 5)); }
  // Netting to climb in the well between them.
  parts.push(...mesh([-2.3, 0.25, -2.9], [2.3, 0.25, -2.9], [2.2, 1.35, 1.0], [-2.2, 1.35, 1.0], 12, 11, 0.009, ROPE));
  // Canopy with a rounded roof.
  both((s) => [-4.5, -3.1].map((z) => { parts.push(soft(0.085, 2.3, 0.085, s * 0.85, y(z) + 1.1, z, wood(TIMBER, 2))); return parts[0]; }));
  parts.push(dress(new THREE.CylinderGeometry(1.25, 1.25, 1.9, 20, 1, true, -0.85, 1.7).rotateX(-Math.PI / 2).translate(0, y(-3.8) + 1.42, -3.8), painted('#7fa3bd')));
  // Masts with two yards each and a net between, a pennant on top.
  for (const [z, top] of [[-3.75, 10.2], [1.75, 9.6]]) {
    parts.push(rod([[0, -0.3, z], [0, top * 0.6, z], [0, top, z]], 0.095, wood(SPAR, 2), 14), turned([[0.001, top + 0.12], [0.09, top + 0.08], [0.09, top], [0.001, top]], WHITE, 0, z, 12), soft(0.02, 0.30, 0.5, 0, top - 0.2, z - 0.35, WHITE, 0.008));
    const lo = top - 3.0, hi = top - 1.5; parts.push(rod([[-1.75, lo, z + 0.12], [1.75, lo, z + 0.12]], 0.055, wood(SPAR, 1), 10), rod([[-1.15, hi, z + 0.12], [1.15, hi, z + 0.12]], 0.048, wood(SPAR, 1), 10), ...mesh([-1.65, lo, z + 0.12], [1.65, lo, z + 0.12], [1.1, hi, z + 0.12], [-1.1, hi, z + 0.12], 9, 4, 0.009, TARRED));
    both((s) => { parts.push(rod([[s * (w(z) - 0.1), y(z) + 0.95, z], [0, lo, z]], 0.012, TARRED, 5)); return []; });
  }
  // Tube slide from under the canopy out over the starboard side: red, then a yellow bend down to the sand.
  const wall = (points: P[], c: string) => rod(points, 0.40, plastic(c, 0.28), 18, 0.5);
  parts.push(wall([[-1.0, 2.55, -3.8], [-2.6, 2.3, -3.8], [-4.0, 1.95, -3.8]], '#b5382c'), wall([[-4.0, 1.95, -3.8], [-4.75, 1.62, -3.6], [-5.15, 1.25, -3.0], [-4.95, 0.86, -2.35], [-4.45, 0.52, -2.1], [-3.95, 0.44, -2.25]], '#e2a92c'), rod([[-4.9, 0, -2.9], [-4.9, 1.2, -2.9]], 0.045, ZINC, 10));
  // Steel slide on the port side.
  { const way: [number, number][] = [[1.55, 3.45], [1.45, 3.7], [0.95, 4.4], [0.45, 5.1], [0.28, 5.5], [0.25, 5.9]]; for (let i = 1; i < way.length; i++) { const [h0, x0] = way[i - 1], [h1, x1] = way[i], l = Math.hypot(h1 - h0, x1 - x0) + 0.02, a = Math.atan2(h1 - h0, x1 - x0); parts.push(soft(l, 0.012, 0.5, 0, 0, 0, CHROME, 0.003).rotateZ(a).translate((x0 + x1) / 2, (h0 + h1) / 2, 2.75)); for (const z of [2.49, 3.01]) parts.push(soft(l, 0.15, 0.022, 0, 0, 0, ZINC, 0.006).rotateZ(a).translate((x0 + x1) / 2, (h0 + h1) / 2 + 0.06, z)); } }
  // The bow: blue boards that rise to the stem, a white anchor, and the bowsprit.
  both((s) => { for (let i = 0; i < 11; i++) { const z0 = 5.5 + i * 0.2, x = Math.max(0.05, w(z0) * (1 - Math.max(0, z0 - 6.6) / 1.3)), h = 1.35 + 0.085 * i; parts.push(soft(0.03, h, 0.185, 0, 0, 0, BLUE, 0.008).rotateY(-s * 0.42).translate(s * (x + 0.05), 1.35 + 0.05 * i + h / 2, z0)); }
    parts.push(rod([[s * 1.22, 2.05, 6.3], [s * 1.22, 2.7, 6.3]], 0.03, WHITE, 6), rod([[s * 1.28, 2.25, 6.02], [s * 1.24, 2.05, 6.3], [s * 1.1, 2.25, 6.58]], 0.03, WHITE, 6)); return []; });
  parts.push(rod([[0, 1.9, 5.4], [0, 3.1, 7.4], [0, 4.5, 9.5]], 0.095, wood(SPAR, 3), 14), beam([0, -0.2, 6.9], [0, 2.9, 7.75], 0.12, 0.16, TIMBER));
  // A net up to the bow, a wheel at the stern, and lifebuoys.
  parts.push(...mesh([-1.6, 0, 8.0], [-3.0, 0, 6.3], [-2.0, 1.85, 5.0], [-0.9, 1.9, 6.3], 9, 9, 0.010, ROPE), dress(new THREE.TorusGeometry(0.36, 0.022, 8, 24).translate(0, y(-6.4) + 1.0, -6.4), wood('#7a4a2a', 1)), soft(0.08, 1.0, 0.1, 0, y(-6.4) + 0.5, -6.5, wood(TIMBER, 2)));
  for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI, c = Math.cos(a) * 0.47, s = Math.sin(a) * 0.47; parts.push(rod([[-c, y(-6.4) + 1 - s, -6.4], [c, y(-6.4) + 1 + s, -6.4]], 0.014, wood('#7a4a2a', 1), 6)); }
  both((s) => { for (const z of [-5.4, 4.2]) parts.push(dress(new THREE.TorusGeometry(0.27, 0.055, 8, 20).rotateY(Math.PI / 2).translate(s * (w(z) + 0.20), y(z) + 0.45, z), painted(z < 0 ? '#d8d6cc' : '#c4442f'))); return []; });
  return join(parts);
}
const shipSolid = () => { const out: number[][] = []; for (let z = -7.4; z < 7.4; z += 0.7) for (const s of [-1, 1]) out.push([s * Math.max(0, at(WIDE, z) - 0.35), z, 0.42]); for (let z = -7; z < 7; z += 0.9) out.push([0, z, 0.45]); return [...out, [-5.0, -2.9, 0.5], [-4.4, -2.1, 0.45], [4.4, 2.75, 0.35], [5.2, 2.75, 0.35], [-2.1, 6.9, 0.7]]; };

// --- The gym: grey steel on concrete pads.
const STEEL = painted('#4a5054', 0.45), ACCENT = painted('#d9a62b', 0.45), SEAT = plastic('#1c1f21', 0.6), PAD: Stuff = ['#a7a49b', 0.95, 0, 0];
const pad = (w = 0.95, l = 1.7) => soft(w, 0.10, l, 0, -0.01, 0, PAD, 0.01), upright = (h: number, z = 0, c = STEEL) => [rod([[0, 0, z], [0, h, z]], 0.057, c, 14), turned([[0.10, 0.045], [0.10, 0.058], [0.06, 0.062]], c, 0, z, 14), disc(0.062, 0.02, 0, h, z, 'y', ACCENT, 14)];
/** Push or pull from a seat. */
const press = (pull: boolean) => join([pad(), ...upright(1.95, -0.35), soft(0.36, 0.06, 0.34, 0, 0.50, 0.16, SEAT, 0.025), soft(0.34, 0.55, 0.05, 0, 0.90, pull ? 0.45 : -0.05, SEAT, 0.02), rod([[0, 0.12, -0.35], [0, 0.46, 0.16]], 0.036, STEEL, 10), rod([[0, 0.46, 0.16], [0, 0.46, pull ? 0.45 : -0.05], [0, 0.85, pull ? 0.47 : -0.08]], 0.028, STEEL, 8),
  ...both((s) => [rod([[0, 1.72, -0.35], [s * 0.34, 1.70, -0.25], [s * 0.42, pull ? 1.55 : 1.05, 0.34], [s * 0.30, pull ? 1.52 : 1.02, 0.46]], 0.024, STEEL, 8, 0.3), rod([[s * 0.36, pull ? 1.53 : 1.04, 0.41], [s * 0.22, pull ? 1.51 : 1.01, 0.52]], 0.031, RUBBER, 8), disc(0.045, 0.06, s * 0.10, 1.72, -0.35, 'x', BOLT, 12)])]);
/** Two swinging footplates with handles to hold. */
const strider = () => join([pad(), ...upright(1.45, 0.35), rod([[-0.32, 1.42, 0.35], [0.32, 1.42, 0.35]], 0.028, RUBBER, 10), rod([[-0.42, 0.95, 0.30], [0.42, 0.95, 0.30]], 0.034, STEEL, 10), ...both((s) => [rod([[s * 0.24, 0.95, 0.30], [s * 0.24, 0.24, 0.02 - s * 0.24]], 0.024, STEEL, 8), soft(0.15, 0.03, 0.34, s * 0.24, 0.23, -0.06 - s * 0.24, SEAT, 0.01), rod([[s * 0.36, 0.95, 0.30], [s * 0.36, 1.35, 0.30 + s * 0.12]], 0.02, STEEL, 8)])]);
/** An exercise bicycle. */
const cycle = () => join([pad(0.9, 1.3), rod([[0, 0, -0.25], [0, 0.82, -0.32]], 0.05, STEEL, 12), soft(0.25, 0.07, 0.28, 0, 0.88, -0.33, SEAT, 0.03), rod([[0, 0.30, -0.27], [0, 0.42, 0.05], [0, 1.05, 0.40]], 0.042, STEEL, 12), rod([[-0.26, 1.10, 0.28], [-0.2, 1.10, 0.42], [0.2, 1.10, 0.42], [0.26, 1.10, 0.28]], 0.017, RUBBER, 8), disc(0.17, 0.09, 0, 0.42, 0.06, 'x', ACCENT, 24), ...both((s) => [rod([[s * 0.06, 0.42, 0.06], [s * 0.10, 0.42 + s * 0.16, 0.06]], 0.013, ZINC, 6), soft(0.10, 0.025, 0.085, s * 0.16, 0.42 + s * 0.16, 0.06, SEAT, 0.008)])]);
/** Pull-up bars, a ladder overhead and wall bars, 2.3 m wide and 4.6 m long. */
export function rig(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  both((s) => { for (const z of [-2.3, -0.75, 0.75, 2.3]) parts.push(rod([[s * 1.12, -0.2, z], [s * 1.12, 2.72, z]], 0.05, STEEL, 12), disc(0.055, 0.02, s * 1.12, 2.73, z, 'y', ACCENT, 12)); parts.push(rod([[s * 1.12, 2.55, -2.3], [s * 1.12, 2.55, 2.3]], 0.030, STEEL, 10)); return []; });
  for (let k = 0; k <= 9; k++) parts.push(rod([[-1.12, 2.55, -0.75 + k * 0.339], [1.12, 2.55, -0.75 + k * 0.339]], 0.017, ZINC, 8)); for (const [z, h] of [[-2.3, 2.3], [-0.75, 1.9]]) parts.push(rod([[-1.12, h, z], [1.12, h, z]], 0.018, CHROME, 10));
  for (let k = 0; k < 8; k++) parts.push(rod([[1.12, 0.35 + k * 0.27, -0.75], [1.12, 0.35 + k * 0.27, 0.75]], 0.018, ZINC, 8));
  // Rings on straps, and a pair of bars for dips.
  both((s) => { parts.push(rod([[s * 0.28, 2.3, -2.3], [s * 0.28, 1.55, -2.3]], 0.008, TARRED, 5), dress(new THREE.TorusGeometry(0.10, 0.014, 8, 20).translate(s * 0.28, 1.44, -2.3), SEAT), rod([[-1.12, 1.25, 0.9 + s * 0.27 + 0.5], [-0.35, 1.25, 0.9 + s * 0.27 + 0.5], [-0.35, 0, 0.9 + s * 0.27 + 0.5]], 0.02, ZINC, 8, 0.02)); return []; });
  return join(parts);
}
const seat = () => join([soft(1.8, 0.05, 0.42, 0, 0.45, 0, wood('#8b7656', 1)), ...both((s) => [soft(0.08, 0.45, 0.40, s * 0.7, 0.22, 0, STEEL)])]);

// --- Games in the sand.
/** A net 9.5 m long between two posts along x, its upper edge at 2.43 m. */
export const volleyball = () => join([...both((s) => [rod([[s * 4.75, -0.3, 0], [s * 4.75, 2.55, 0]], 0.045, ZINC, 12), soft(0.12, 0.9, 0.12, s * 4.75, 0.75, 0, plastic('#2f649e', 0.8), 0.04), ...[1.43, 2.43].map((h) => rod([[s * 4.75, h, 0], [s * 4.25, h, 0]], 0.006, TARRED, 4)), soft(0.05, 1.0, 0.012, s * 4.25, 1.93, 0, WHITE, 0.004)]), ...mesh([-4.25, 1.45, 0], [4.25, 1.45, 0], [4.25, 2.41, 0], [-4.25, 2.41, 0], 72, 8, 0.0026, TARRED), soft(8.5, 0.07, 0.012, 0, 2.40, 0, WHITE, 0.004), soft(8.5, 0.05, 0.012, 0, 1.45, 0, WHITE, 0.004)]);
/** A goal, open towards +z: a handball goal, or wider and higher by `w` and `h`. */
export const goal = (w = 1, h = 1) => { const g = join([...both((s) => [rod([[s * 1.5, -0.1, 0], [s * 1.5, 2.0, 0]], 0.04, WHITE, 10), rod([[s * 1.5, 2.0, 0], [s * 1.5, 1.95, -0.7], [s * 1.5, 0.02, -1.1], [s * 1.5, 0.02, 0]], 0.022, ZINC, 8, 0.05), ...mesh([s * 1.5, 0.03, 0], [s * 1.5, 0.03, -1.1], [s * 1.5, 1.95, -0.7], [s * 1.5, 1.97, 0], 7, 12, 0.003, ROPE)]), rod([[-1.5, 2.0, 0], [1.5, 2.0, 0]], 0.04, WHITE, 10), rod([[-1.5, 0.02, -1.1], [1.5, 0.02, -1.1]], 0.022, ZINC, 8), ...mesh([-1.5, 0.03, -1.1], [1.5, 0.03, -1.1], [1.5, 1.95, -0.7], [-1.5, 1.95, -0.7], 20, 13, 0.003, ROPE)]); return w === 1 && h === 1 ? g : g.scale(w, h, 1.25); };
/** Swings for two along x, on three pairs of legs. */
function swings(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [rod([[-2.3, 2.35, 0], [2.3, 2.35, 0]], 0.045, STEEL, 12)];
  for (const x of [-2.2, 0, 2.2]) for (const z of [-0.95, 0.95]) parts.push(rod([[x, -0.1, z], [x, 2.38, z * 0.04]], 0.045, STEEL, 12));
  for (const x of [-1.1, 1.1]) { for (const o of [-0.22, 0.22]) parts.push(rod([[x + o, 2.32, 0], [x + o, 0.5, 0.02]], 0.0065, ZINC, 5), disc(0.022, 0.05, x + o, 2.3, 0, 'x', BOLT)); parts.push(soft(0.46, 0.035, 0.18, x, 0.47, 0.02, RUBBER, 0.015)); }
  return join(parts);
}
/** Three tall poles with bent ladders between them and a short bent slide in pale green. */
function climber(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], top = 2.6, poles: [number, number][] = [[0, 0], [1.0, -2.9], [3.9, -3.4]];
  for (const [x, z] of poles) parts.push(rod([[x, -0.1, z], [x, top + 0.35, z]], 0.06, STEEL, 14), disc(0.07, 0.03, x, top + 0.36, z, 'y', ACCENT, 14));
  const arch = (a: P, b: P, up: number, n: number) => { const p = (t: number, o: number): P => [a[0] + (b[0] - a[0]) * t + o * (b[2] - a[2]) * 0.12, a[1] + (b[1] - a[1]) * t + up * Math.sin(Math.PI * t), a[2] + (b[2] - a[2]) * t - o * (b[0] - a[0]) * 0.12]; for (const o of [-1, 1]) parts.push(rod([0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => p(t, o)), 0.02, STEEL, 8)); for (let k = 1; k < n; k++) parts.push(rod([p(k / n, -1), p(k / n, 1)], 0.014, ZINC, 6)); };
  arch([0, 1.5, 0], [1.0, 1.9, -2.9], 0.55, 9); arch([1.0, 2.1, -2.9], [3.9, 2.1, -3.4], 0.5, 9); arch([0.1, 1.4, 0.1], [1.5, 0, 1.2], 0.7, 7); arch([3.9, 1.9, -3.4], [5.2, 0, -2.6], 0.6, 7);
  for (let k = 0; k < 3; k++) { const x = 1.6 + k * 0.75, z = -3.0 - k * 0.13; parts.push(rod([[x, 2.55, z], [x, 0.6 + k * 0.2, z]], 0.012, ROPE, 6), dress(new THREE.SphereGeometry(0.10, 12, 8).translate(x, 0.7 + k * 0.22, z), k % 2 ? ACCENT : SEAT)); }
  parts.push(rod([[-0.2, 1.45, 0], [-0.9, 1.25, -0.15], [-1.7, 0.85, 0.05], [-2.3, 0.45, 0.6], [-2.6, 0.28, 1.2]], 0.20, plastic('#8fcdb9', 0.3), 14, 0.5), soft(0.9, 0.05, 0.7, 0.1, 1.42, 0, SEAT, 0.02));
  return join(parts);
}
/** A round table with a sunshade and benches. */
const picnic = () => join([soft(1.9, 0.05, 0.75, 0, 0.74, 0, wood('#8d7a5c', 1)), ...both((s) => [soft(1.9, 0.045, 0.28, 0, 0.45, s * 0.72, wood('#8d7a5c', 1)), beam([s * 0.65, 0, -0.75], [s * 0.65, 0.72, -0.2], 0.05, 0.09, '#7a6a50'), beam([s * 0.65, 0, 0.75], [s * 0.65, 0.72, 0.2], 0.05, 0.09, '#7a6a50'), soft(0.05, 0.09, 1.55, s * 0.65, 0.40, 0, wood('#7a6a50', 3))]), rod([[0, 0, 0], [0, 2.3, 0]], 0.022, WHITE, 8), turned([[0.001, 2.42], [0.45, 2.26], [0.95, 2.02], [0.95, 1.99], [0.001, 2.36]], ['#e9e6dc', 0.85, 0, 7], 0, 0, 10)]);
/** Notices behind glass, on two legs. */
const board = () => join([...both((s) => [soft(0.09, 2.15, 0.09, s * 0.48, 1.05, 0, painted('#3b4a40'))]), soft(1.05, 1.25, 0.09, 0, 1.45, 0, painted('#3b4a40'), 0.01), soft(0.90, 1.08, 0.012, 0, 1.45, 0.048, WHITE, 0.003), ...[0.3, 0.0, -0.3].map((y, k) => soft(0.36, 0.22, 0.006, k % 2 ? 0.2 : -0.2, 1.45 + y, 0.056, plastic(['#6f93ad', '#b8a77c', '#7f9c74'][k], 0.5), 0.002))]);

/** The machines, shared with other gyms. */
export const MACHINES = [() => press(true), () => press(false), strider, cycle];
const GYM: [number, number][] = [[-485, 219.2], [-467.95, 210.7], [-463.4, 221.4], [-480.5, 229.8]], GATE = [1.0, 2.3]; // corners; metres along its last side that stand open, from the south-west corner
/** Welded wire panels on posts, once round the gym. In the map's own axes, from its first corner. */
function fence(): { geometry: THREE.BufferGeometry; lines: number[][] } {
  const parts: THREE.BufferGeometry[] = [], lines: number[][] = [], [ox, oz] = GYM[0], grey = painted('#59615f', 0.5);
  GYM.forEach(([ax, az], i) => {
    const [bx, bz] = GYM[(i + 1) % 4], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l, open = i === 2 ? [l - GATE[1], l - GATE[0]] : null;
    for (const [s0, s1] of open ? [[0, open[0]], [open[1], l]] : [[0, l]]) {
      const n = Math.max(1, Math.round((s1 - s0) / 2.4)), p = (s: number, y: number) => [ax + ux * s - ox, y, az + uz * s - oz]; lines.push([ax + ux * s0, az + uz * s0, ax + ux * s1, az + uz * s1]);
      for (let k = 0; k <= n; k++) { const s = s0 + ((s1 - s0) * k) / n; parts.push(rod([p(s, -0.3), p(s, 1.82)], 0.028, grey, 6)); }
      for (let y = 0.08; y < 1.8; y += 0.2) parts.push(rod([p(s0, y), p(s1, y)], 0.0045, grey, 3)); for (let s = s0 + 0.1; s < s1; s += 0.1) parts.push(rod([p(s, 0.05), p(s, 1.78)], 0.003, grey, 3));
    }
  });
  return { geometry: join(parts), lines };
}

/** Everything on the beach. */
export function beachThings(): Thing[] {
  const f = fence(), A = 0.488, out: Thing[] = [{ geometry: f.geometry, spots: [[...GYM[0], 0]], solid: [], lines: f.lines, range: 320 }];
  /** `solid` and `lines` are given in the thing's own axes. */
  const add = (geometry: THREE.BufferGeometry, spots: number[][], range: number, solid: number[][], lines: number[][] = []) => {
    const place = (a: number[], u: number, v: number) => { const s = Math.sin(a[2]), c = Math.cos(a[2]); return [a[0] + c * u + s * v, a[1] - s * u + c * v]; };
    out.push({ geometry, spots, range, solid: spots.flatMap((a) => solid.map(([u, v, r]) => [...place(a, u, v), r])), lines: spots.flatMap((a) => lines.map(([u0, v0, u1, v1]) => [...place(a, u0, v0), ...place(a, u1, v1)])) });
  };
  add(ship(), [[-387.8, 215.3, -0.26]], 900, shipSolid());
  add(rig(), [[-468.7, 217.6, A]], 260, [-2.3, -0.75, 0.75, 2.3].flatMap((z) => [[-1.12, z, 0.07], [1.12, z, 0.07]]), [[1.12, -0.75, 1.12, 0.75]]);
  add(press(true), [[-478.8, 220.6, A], [-477.4, 224.3, A]], 160, [[0, 0, 0.45]]); add(press(false), [[-476.8, 219.4, A], [-475.0, 223.4, A + Math.PI]], 160, [[0, 0, 0.45]]);
  add(strider(), [[-474.4, 218.6, A], [-472.8, 222.3, A], [-480.5, 225.0, A]], 160, [[0, 0, 0.45]]); add(cycle(), [[-472.4, 217.3, A + 0.6], [-470.7, 221.2, A + 0.6]], 160, [[0, 0, 0.4]]); add(seat(), [[-482.6, 220.4, A]], 160, [], [[-0.9, 0, 0.9, 0]]);
  add(volleyball(), [[-497.8, 232.0, -1.135], [-518.6, 241.9, -1.115]], 320, [[-4.75, 0, 0.08], [4.75, 0, 0.08]]);
  add(goal(), [[-508.4, 237.0, -1.12], [-528.7, 246.4, 2.02], [-406.0, 239.2, Math.PI]], 260, [[-1.5, 0, 0.06], [1.5, 0, 0.06]], [[-1.5, 0, -1.5, -1.1], [1.5, 0, 1.5, -1.1], [-1.5, -1.1, 1.5, -1.1]]);
  add(swings(), [[-414.7, 212.8, Math.PI / 2 + 0.03]], 260, [-2.2, 0, 2.2].flatMap((x) => [[x, -0.9, 0.08], [x, 0.9, 0.08]])); add(climber(), [[-438.3, 208.6, 0]], 260, [[0, 0, 0.12], [1, -2.9, 0.12], [3.9, -3.4, 0.12], [-1.7, 0.1, 0.3], [-2.4, 0.8, 0.3]]);
  add(picnic(), [[-414.5, 219.6, 0.05]], 160, [[-0.5, 0, 0.75], [0.5, 0, 0.75]]); add(board(), [[-421.7, 196.6, 0], [-419.8, 196.6, 0], [-379.0, 202.3, 0]], 160, [], [[-0.5, 0, 0.5, 0]]);
  return out;
}
