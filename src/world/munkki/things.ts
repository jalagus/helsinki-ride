// Sculptures, graves and a gun in Munkkiniemi: simple likenesses in their material, size and stance after the city's photographs. Places are those OpenStreetMap gives, or the city's aerial photo where that shows better.
import * as THREE from 'three';
import { ball, type Field, melt, rod as limb, sculpt, type Vec } from '../../game/sculpt';
import type { Thing } from '../kasinonranta';
import { gun } from '../monuments';
import { disc, dress, join, painted, rod, soft, type Stuff, turned } from '../propKit';

const RUST: Stuff = ['#5e3524', 0.85, 0.25, 0], GREEN: Stuff = ['#5f716c', 0.6, 0.45, 0], BRONZE: Stuff = ['#4b4638', 0.5, 0.6, 0], STEEL: Stuff = ['#c2c6c7', 0.16, 0.95, 0], GREY: Stuff = ['#7c7a76', 0.9, 0, 0], BLACK: Stuff = ['#2b2a29', 0.35, 0.05, 0], RED: Stuff = ['#a4231c', 0.5, 0.15, 5], SLAB: Stuff = ['#918e86', 0.95, 0, 0];
const made = (f: Field, lo: Vec, hi: Vec, cell: number, s: Stuff, y = 0) => dress(sculpt(f, lo, hi, cell).translate(0, y, 0), s);
/** A beam of steel plate whose square section narrows along a curve in the plane of x and y. */
function sweep(at: (t: number) => [number, number], width: (t: number) => [number, number], s: Stuff, n = 40) {
  const pos: number[] = [], ring = (t: number) => { const [x, y] = at(t), [a, b] = at(Math.min(1, t + 0.004)), [c, d] = at(Math.max(0, t - 0.004)), l = Math.hypot(a - c, b - d), nx = -(b - d) / l, ny = (a - c) / l, [w, h] = width(t); return [[h, w], [h, -w], [-h, -w], [-h, w]].map(([i, j]) => [x + nx * i, y + ny * i, j]); };
  const quad = (q: number[][]) => { for (const i of [0, 1, 2, 0, 2, 3]) pos.push(...q[i]); };
  for (let k = 0; k < n; k++) { const p = ring(k / n), q = ring((k + 1) / n); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad([p[i], q[i], q[j], p[j]]); } } quad(ring(0)); quad(ring(1).reverse());
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return dress(g, s);
}

/** Bernard Kirschenbaum's arch laid on its back: a long steel beam that tapers and curves up at the ends. */
export const helsinkiArch = () => sweep((t) => [-5.6 + 11.2 * t, 0.12 + 2.3 * (2 * Math.abs(t - 0.56)) ** 2.2], (t) => [0.52 - 0.4 * t, 0.42 - 0.32 * t], RUST);
/** Juhana Blomstedt's Vapaaheitto: the flight of a ball in weathered steel, from a broad foot to a point as high as the basket's ring. */
export const freeThrow = () => sweep((t) => { const a = Math.PI * (1 - 0.84 * t); return [2.5 * Math.cos(a) + 0.4, 6.05 * Math.max(0, Math.sin(a)) ** 0.9 - 0.25]; }, (t) => [0.62 * (1 - t) + 0.02, 0.36 * (1 - t) ** 0.8 + 0.015], RUST, 56);
/** Eila Hiltunen's three sunflowers of bright steel. */
export function sunflowers() {
  const parts = [soft(1.9, 0.12, 0.9, 0, 0, 0, STEEL, 0.01)];
  for (const [x, y, z, r] of [[-0.55, 1.95, -0.1, 0.42], [0.62, 1.75, -0.2, 0.4], [0.25, 1.1, 0.25, 0.24]]) { parts.push(rod([[x, 0, z], [x, y, z]], 0.045, STEEL, 12), disc(r, 0.05, x, y, z + 0.06, 'z', STEEL, 36)); for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.283 + x, c = Math.cos(a), s = Math.sin(a); parts.push(rod([[x + c * r, y + s * r, z + 0.06], [x + c * r * 1.75, y + s * r * 1.75, z + 0.16 + 0.05 * Math.sin(k * 2)]], 0.022, STEEL, 5)); } }
  return join(parts);
}
/** Kalle Hamm's table for two: water from the samovar runs over its edge like a lace cloth, down to a grating among setts. */
export function teaTable() {
  const BRASS: Stuff = ['#8a7440', 0.35, 0.8, 0], WATER: Stuff = ['#dfe6e8', 0.12, 0, 0], parts = [rod([[0, 0, 0], [0, 0.82, 0]], 0.13, BRONZE, 18), soft(0.42, 0.03, 0.42, 0, 0.05, 0, BRONZE), soft(1.3, 0.05, 1.0, 0, 0.85, 0, BRASS), turned([[0, 0.87], [0.12, 0.87], [0.07, 0.95], [0.15, 1.08], [0.16, 1.3], [0.07, 1.37], [0.09, 1.42], [0.05, 1.5], [0.08, 1.56], [0, 1.6]], BRASS, 0.35, 0.05), turned([[0, 0.87], [0.05, 0.87], [0.02, 0.92], [0.02, 1.08], [0, 1.1]], BRASS, -0.5, 0.1, 10)];
  for (const [x, z] of [[-0.3, 0.25], [0, -0.25]]) parts.push(turned([[0, 0.875], [0.08, 0.88], [0.03, 0.89], [0.05, 0.94], [0.045, 0.94], [0.0, 0.9]], BRASS, x, z, 14));
  // The grating: bars over a dark pit.
  parts.push(soft(1.7, 0.03, 1.7, 0, 0.015, 0, BLACK)); for (let k = 0; k < 28; k++) parts.push(soft(0.018, 0.02, 1.66, -0.81 + k * 0.06, 0.04, 0, BRONZE, 0.003)); for (const e of [-1, 1]) parts.push(soft(1.7, 0.03, 0.05, 0, 0.04, e * 0.83, BRONZE, 0.004), soft(0.05, 0.03, 1.7, e * 0.83, 0.04, 0, BRONZE, 0.004));
  // Threads of water round the edge, thicker and thinner by turns.
  const wide = 0.655, deep = 0.505, round = 2 * (wide + deep) * 2, n = 110; for (let k = 0; k < n; k++) { const v = Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1; if (v < 0.22) continue; let u = (k / n) * round, x = -wide, z = -deep; for (const [dx, dz, l] of [[1, 0, 2 * wide], [0, 1, 2 * deep], [-1, 0, 2 * wide], [0, -1, 2 * deep]]) { const g = Math.min(u, l); x += dx * g; z += dz * g; u -= g; if (u <= 0) break; } parts.push(rod([[x, 0.86, z], [x * 1.02, 0.5, z * 1.02], [x * 1.03, 0.06 + (v < 0.4 ? 0.3 : 0), z * 1.03]], 0.002 + 0.003 * v, WATER, 4)); }
  return join(parts);
}
/** Wäinö Aaltonen's Maaemo with her son before her, in a long cloak, on a block of granite. */
export function maaemo() {
  const f: Field = (x, y, z) => {
    // She: a cloak that falls straight, sloping shoulders and a head bowed over his.
    let d = limb(x, y, z, [0.22, 0.05, -0.12], [0.2, 1.75, -0.1], 0.33, 0.27, 1.1) + 0.012 * Math.sin(x * 34 + z * 20); d = melt(d, limb(x, y, z, [0.02, 1.78, -0.08], [0.42, 1.72, -0.1], 0.15, 0.16), 0.1); d = melt(d, limb(x, y, z, [0.18, 1.85, -0.05], [0.1, 2.12, 0.02], 0.1, 0.14), 0.07); d = melt(d, limb(x, y, z, [0.02, 2.24, 0.02], [0.32, 2.08, -0.1], 0.13, 0.1), 0.06);
    // He: slender, upright, drawn as one form.
    let b = limb(x, y, z, [-0.26, 0.05, 0.16], [-0.24, 0.95, 0.12], 0.135, 0.17); b = melt(b, limb(x, y, z, [-0.24, 0.95, 0.12], [-0.24, 1.42, 0.12], 0.17, 0.19), 0.1); b = melt(b, limb(x, y, z, [-0.44, 1.5, 0.1], [-0.06, 1.5, 0.12], 0.08, 0.08), 0.08); b = melt(b, limb(x, y, z, [-0.46, 1.48, 0.1], [-0.5, 0.85, 0.14], 0.07, 0.05), 0.06); b = melt(b, ball(x, y, z, [-0.22, 1.84, 0.14], [0.11, 0.15, 0.13]), 0.08);
    d = melt(d, b, 0.05); d = melt(d, limb(x, y, z, [0.4, 1.6, 0.1], [-0.02, 1.42, 0.27], 0.075, 0.05), 0.05); return Math.max(d, -y);
  };
  return join([soft(2.6, 1.5, 1.3, 0, 0.45, 0, ['#5d5b5a', 0.6, 0, 0], 0.01), soft(1.15, 0.12, 0.8, 0, 1.25, 0, GREEN), made(f, [-0.66, 0, -0.55], [0.72, 2.45, 0.5], 0.032, GREEN, 1.3)]);
}
/** Mauno Oittinen's seated girl on a tall dark block: broad thighs folded to one side, a narrow waist, both hands raised with open palms, long hair down her neck. */
export function seated() {
  const f: Field = (x, y, z) => {
    // Hips and the two legs, one before the other, bent back at the knee.
    let d = limb(x, y, z, [-0.16, 0.19, -0.02], [0.02, 0.2, 0.04], 0.2, 0.19); d = melt(d, limb(x, y, z, [0, 0.19, 0.1], [0.42, 0.2, 0.17], 0.18, 0.155), 0.07); d = melt(d, limb(x, y, z, [0.04, 0.2, -0.06], [0.62, 0.23, -0.05], 0.18, 0.13), 0.06); d = melt(d, limb(x, y, z, [0.42, 0.17, 0.16], [0.02, 0.08, 0.24], 0.11, 0.06), 0.05); d = melt(d, limb(x, y, z, [0.62, 0.2, -0.06], [0.3, 0.08, -0.22], 0.11, 0.06), 0.05);
    // Waist, ribs, breasts and shoulders.
    d = melt(d, limb(x, y, z, [-0.16, 0.3, 0], [-0.17, 0.5, 0], 0.14, 0.125), 0.08); d = melt(d, limb(x, y, z, [-0.17, 0.52, 0], [-0.17, 0.74, 0], 0.135, 0.17), 0.08); d = melt(d, limb(x, y, z, [-0.42, 0.84, 0], [0.08, 0.84, 0], 0.085, 0.085), 0.08); for (const e of [-0.265, -0.075]) d = melt(d, ball(x, y, z, [e, 0.7, 0.14], [0.07, 0.065, 0.07]), 0.025);
    // Neck, a long oval head held straight, and hair.
    d = melt(d, limb(x, y, z, [-0.17, 0.88, 0], [-0.17, 1.06, 0.01], 0.062, 0.058), 0.04); d = melt(d, ball(x, y, z, [-0.17, 1.21, 0.02], [0.095, 0.145, 0.115]), 0.025); d = melt(d, limb(x, y, z, [-0.17, 1.26, -0.04], [-0.17, 0.92, -0.09], 0.1, 0.055, 1.3), 0.03); d = melt(d, limb(x, y, z, [-0.17, 1.24, 0.13], [-0.17, 1.18, 0.145], 0.014, 0.02), 0.02);
    // Arms: upper ones down, forearms lifted forwards, hands like shells.
    for (const [sx, ex, ey, ez, hx, hy, hz] of [[-0.43, -0.5, 0.5, 0.06, -0.62, 0.66, 0.3], [0.09, 0.2, 0.52, 0.08, 0.36, 0.86, 0.22]]) { d = melt(d, limb(x, y, z, [sx, 0.82, 0], [ex, ey, ez], 0.088, 0.072), 0.05); d = melt(d, limb(x, y, z, [ex, ey, ez], [hx, hy, hz], 0.07, 0.04), 0.04); d = melt(d, ball(x, y, z, [hx, hy + 0.04, hz + 0.03], [0.05, 0.045, 0.075]), 0.03); }
    return Math.max(d, -y);
  };
  return join([soft(0.72, 1.36, 0.6, 0, 0.5, 0, ['#3a3938', 0.6, 0, 0], 0.01), made(f, [-0.74, 0, -0.4], [0.84, 1.42, 0.46], 0.02, BRONZE, 1.17)]);
}
/** Kari Cavén's Lyhyt saari: a square bowl of red steel on the footing of a pylon that is gone. Grass covers it now; of the dwarf pines one or two are left (aerial photos of 2022 to 2026). */
export function shortIsland() {
  const W = 2.6, low = 1.75, high = 2.95, GRASS: Stuff = ['#8b8258', 0.95, 0, 0], parts = [soft(2.7, 3.9, 2.7, 0, -0.2, 0, ['#8b8478', 0.95, 0, 0], 0.03)], edges = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const pos: number[] = [], quad = (q: number[][]) => { for (const i of [0, 1, 2, 0, 2, 3]) pos.push(...q[i]); };
  for (const [nx, nz] of edges) {
    const at = (o: number, u: number, y: number) => [nx * o - nz * u, y, nz * o + nx * u], a = 1.55;
    quad([at(a, -a, low), at(W, -W, high), at(W, W, high), at(a, a, low)]); parts.push(rod([at(W, -W, low), at(W, W, low)], 0.07, RED, 6), rod([at(W, -W, high), at(W, W, high)], 0.06, RED, 6));
    // Struts between the lower frame and the rim, and ribs under the bowl.
    for (const u of [-1, -0.34, 0.34, 1]) parts.push(rod([at(W, u * W * 0.98, low), at(W, u * W * 0.98, high)], 0.05, RED, 6), rod([at(a, u * a, low), at(W, u * W, high)], 0.045, RED, 5)); parts.push(rod([at(W, 0.34 * W, low), at(W, W * 0.98, high)], 0.035, RED, 5), rod([at(a, a, low), at(W, W, low)], 0.05, RED, 5));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); parts.push(dress(g, RED));
  const top: Field = (x, y, z) => { const e = Math.max(Math.abs(x), Math.abs(z)) - 2.55; return Math.max(e, y - 0.1 - 0.22 * Math.max(0, 1 - (x * x + z * z) / 7) - 0.035 * Math.sin(x * 5 + 1) * Math.sin(z * 6), -0.12 - y) * 0.8; }; parts.push(made(top, [-2.7, -0.2, -2.7], [2.7, 0.5, 2.7], 0.09, GRASS, high));
  for (let k = 0; k < 240; k++) { const v = (i: number) => Math.abs(Math.sin(k * 78.233 + i * 37.7) * 43758.5453) % 1, x = (v(1) - 0.5) * 4.9, z = (v(2) - 0.5) * 4.9, h = 0.18 + 0.3 * v(3); parts.push(rod([[x, high + 0.05, z], [x + (v(4) - 0.5) * 0.2, high + 0.1 + h, z + (v(5) - 0.5) * 0.2]], 0.008, GRASS, 3)); }
  for (const [x, z, h] of [[-0.5, 0.3, 1.1], [1.3, -0.9, 0.55]]) { parts.push(rod([[x, high, z], [x + 0.1, high + h * 0.8, z]], 0.035, ['#5c4030', 0.95, 0, 0], 6)); 
    // Branches with tufts of needles that point outwards and up.
    const v = (i: number) => Math.abs(Math.sin(i * 41.3 + h * 9.7) * 43758.5453) % 1; for (let k = 0; k < 9; k++) {
      const a = k * 2.4, y0 = high + h * (0.25 + 0.07 * k), l = (0.5 - 0.035 * k) * (0.6 + 0.5 * h), tip = [x + Math.cos(a) * l, y0 + 0.16 + 0.03 * k, z + Math.sin(a) * l]; parts.push(rod([[x + 0.05, y0, z], tip], 0.014, ['#5c4030', 0.95, 0, 0], 4));
      for (const at of [0.55, 0.8, 1]) for (let n = 0; n < 16; n++) { const o = [x + (tip[0] - x) * at, y0 + (tip[1] - y0) * at, z + (tip[2] - z) * at], q = n * 2.4 + k, up = v(k * 50 + n + at * 7), r = 0.13 * Math.sqrt(1 - 0.7 * up); parts.push(rod([o, [o[0] + Math.cos(q) * r, o[1] + 0.02 + 0.11 * up, o[2] + Math.sin(q) * r]], 0.006, [n % 3 ? '#3b5230' : '#526a3c', 0.9, 0, 0], 3)); }
    } }
  return join(parts);
}
/** Gediminas Urbonas's snowman of polished black granite, on a bed of cobbles. */
export function snowman() {
  const JET: Stuff = ['#1b1c1e', 0.1, 0, 0], egg = (r: number, h: number, y: number) => dress(new THREE.SphereGeometry(r, 40, 24).scale(1, h / r, 1).translate(0, y, 0), JET), parts = [egg(0.82, 0.56, 0.5), egg(0.58, 0.4, 1.4), egg(0.37, 0.35, 2.12), turned([[0, -0.1], [1.12, -0.1], [1.12, 0.05], [1.0, 0.07], [0, 0.07]], SLAB, 0, 0, 40)];
  for (let k = 0; k < 90; k++) { const a = k * 2.39996, d = 0.72 + 0.36 * ((k * 0.618) % 1), r = 0.05 + 0.035 * ((k * 0.37) % 1); parts.push(dress(new THREE.IcosahedronGeometry(r, 1).scale(1.2, 0.7, 1).translate(Math.cos(a) * d, 0.07, Math.sin(a) * d), [['#6f6d6b', '#8a6a5f', '#55565a'][k % 3], 0.9, 0, 0])); }
  return join(parts);
}
/** Pekka Jylhä's gilded bird, held by the tip of one wing at the top of a red steel post 5.5 m high; its wings span about 2 m. */
export function bird() {
  const GOLD: Stuff = ['#d9a531', 0.28, 0.95, 0], f: Field = (x, y, z) => {
    // Along x from the post: a wing, the body with its head stretched out and the tail hanging, and the other wing.
    let d = limb(x, y, z, [1.12, -0.12, 0.06], [1.12, 0.1, -0.24], 0.13, 0.09); d = melt(d, limb(x, y, z, [1.12, 0.1, -0.24], [1.14, 0.17, -0.46], 0.07, 0.065), 0.06); d = melt(d, limb(x, y, z, [1.14, 0.17, -0.5], [1.14, 0.12, -0.62], 0.035, 0.01), 0.03); d = melt(d, limb(x, y, z, [1.12, -0.14, 0.1], [1.1, -0.42, 0.42], 0.09, 0.13, 1), 0.06);
    for (const [a, b] of [[0.98, 0.06], [1.26, 2.1]]) { const m = (a + b) / 2, w = 0.03 + 0.012 * Math.sin(x * 46); d = melt(d, limb(x, y, z, [a, 0.02, -0.04], [m, 0.16, -0.06], 0.07, 0.05), 0.05); d = melt(d, limb(x, y, z, [m, 0.16, -0.06], [b, 0.1, 0], 0.05, 0.025), 0.04); const t = Math.max(0, Math.min(1, (x - a) / (b - a))), y0 = 0.02 + 0.14 * Math.sin(t * 2.6); if ((x - a) * (b - a) > 0) d = melt(d, Math.max(Math.abs(y - y0 + z * 0.35) - w, Math.abs(z - 0.13) - 0.2 * (1 - 0.45 * t), (x - b) * Math.sign(b - a)) * 0.7, 0.03); } return d;
  };
  return join([turned([[0, -0.4], [0.21, -0.4], [0.21, 5.46], [0.19, 5.5], [0, 5.5]], painted('#8e3b45', 0.5), 0, 0, 28), made(f, [0, -0.62, -0.7], [2.2, 0.42, 0.62], 0.028, GOLD, 4.35)]);
}
/** Ukri Merikanto's Kohtaaminen: three pieces of red granite on a slab; the tall one carries a stone like a boat, out of balance. */
export function meeting() {
  const RED_STONE: Stuff = ['#7d4b41', 0.75, 0, 0], block = (pts: [number, number, number][]) => { const pos: number[] = []; for (let k = 1; k < pts.length; k++) { const [w0, y0, d0] = pts[k - 1], [w1, y1, d1] = pts[k], q = (w: number, y: number, d: number) => [[-w, y, -d], [w, y, -d], [w, y, d], [-w, y, d]], a = q(w0, y0, d0), b = q(w1, y1, d1); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; for (const v of [a[i], b[i], b[j], a[i], b[j], a[j]]) pos.push(...v); } } const [w, y, d] = pts[pts.length - 1]; for (const v of [[-w, y, -d], [w, y, d], [w, y, -d], [-w, y, -d], [-w, y, d], [w, y, d]]) pos.push(...v); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; };
  const bowl = (l: number, h: number, w: number) => block([[l * 0.12, 0, w * 0.4], [l * 0.3, h * 0.25, w * 0.6], [l * 0.42, h * 0.6, w * 0.85], [l * 0.5, h, w]]);
  return join([soft(3.1, 0.16, 1.35, 0, 0.04, 0, ['#a08a82', 0.85, 0, 0], 0.01), dress(block([[0.24, 0.1, 0.2], [0.36, 0.45, 0.3], [0.38, 0.75, 0.32], [0.3, 0.82, 0.26]]).translate(-1.05, 0, 0), RED_STONE), dress(block([[0.15, 0.1, 0.15], [0.11, 0.6, 0.11], [0.1, 1.95, 0.1]]).translate(0, 0, 0), RED_STONE), dress(bowl(0.78, 0.26, 0.17).translate(0.07, 1.95, 0), RED_STONE), dress(bowl(0.8, 0.3, 0.3).rotateZ(0.3).translate(1.05, 0.14, 0), RED_STONE)]);
}
/** Heikki Häiväoja's Betonisinfonia: a white slab on the wall of a house with three children at play cut through it, and birds that fly off its corner. */
export function symphony() {
  const PALE: Stuff = ['#dcdad2', 0.85, 0, 0], HOLE: Stuff = ['#4a3520', 0.9, 0, 0], w = 1.05, h = 0.74, y = 2.9, parts = [soft(2 * w, 2 * h, 0.12, 0, y, 0.12, PALE, 0.01), soft(0.1, 0.1, 0.2, -0.7, y, 0.02, PALE), soft(0.1, 0.1, 0.2, 0.7, y, 0.02, PALE)], line = (p: [number, number][], r: number, s: Stuff, d = 0.19) => p.slice(1).forEach((b, i) => { const a = p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); parts.push(soft(l + r, 2 * r, 0.05, 0, 0, 0, s, 0.004).rotateZ(Math.atan2(b[1] - a[1], b[0] - a[0])).translate((a[0] + b[0]) / 2, y + (a[1] + b[1]) / 2, d)); });
  // Each child is an opening: a head, a body, arms and legs in the middle of a step.
  for (const [x, k, t] of [[-0.66, 1, 1], [-0.05, 0.94, -1], [0.58, 0.88, 1]]) { const at = (u: number, v: number): [number, number] => [x + u * k * t, -0.62 + v * k]; for (const a of [0, 0.785]) parts.push(soft(0.2 * k, 0.2 * k, 0.05, 0, 0, 0, HOLE, 0.004).rotateZ(a).translate(x, y - 0.62 + 1.12 * k, 0.165)); line([at(0, 0.95), at(0, 0.5)], 0.1, HOLE, 0.163); line([at(0.02, 0.88), at(0.18, 0.72), at(0.3, 0.86)], 0.035, HOLE, 0.161); line([at(-0.02, 0.88), at(-0.2, 0.74), at(-0.24, 0.55)], 0.035, HOLE, 0.159); line([at(0.04, 0.48), at(0.13, 0.25), at(0.1, 0.02)], 0.05, HOLE, 0.157); line([at(-0.04, 0.48), at(-0.1, 0.24), at(-0.26, 0.12)], 0.05, HOLE, 0.155); }
  for (const [x, z, a] of [[0.74, 0.84, 0.5], [0.86, 0.96, 1.0], [0.96, 0.82, 1.9], [0.7, 1.0, -0.2], [0.98, 1.04, 0.7]]) for (const k of [-0.4, 0.4]) line([[x, z], [x + 0.2 * Math.cos(a + k), z + 0.2 * Math.sin(a + k)]], 0.02, PALE, 0.13);
  return join(parts);
}
/** One of Mauno Oittinen's two boys on a console of the gate towers, at the height of the second floor; one looks up at the sky, the other holds a toy aeroplane. */
const boy = (plane: boolean) => () => {
  const f: Field = (x, y, z) => { let d = limb(x, y, z, [-0.09, 0.02, 0.28], [-0.07, 0.55, 0.3], 0.055, 0.085); d = Math.min(d, limb(x, y, z, [0.11, 0.02, 0.36], [0.07, 0.55, 0.3], 0.055, 0.085)); d = melt(d, limb(x, y, z, [0, 0.58, 0.3], [0, 0.95, 0.28], 0.13, 0.16, 1.15), 0.08); d = melt(d, ball(x, y, z, [0, 1.2, 0.3], [0.09, 0.115, 0.1]), 0.06); for (const [e, hx, hy] of plane ? [[-1, -0.55, 0.92], [1, 0.62, 1.2]] : [[-1, -0.2, 1.32], [1, 0.26, 0.55]]) { const mx = (e * 0.19 + hx) / 2 + e * 0.06, my = (0.98 + hy) / 2 - 0.05; d = melt(d, limb(x, y, z, [e * 0.17, 0.98, 0.28], [mx, my, 0.36], 0.05, 0.042), 0.05); d = melt(d, limb(x, y, z, [mx, my, 0.36], [hx, hy, 0.42], 0.042, 0.03), 0.03); } return d; };
  const up = 5.2, parts = [soft(0.62, 0.1, 0.62, 0, up - 0.05, 0.27, SLAB, 0.01), soft(0.46, 0.34, 0.46, 0, up - 0.26, 0.2, SLAB, 0.03), soft(0.36, 0.3, 0.28, 0, up - 0.52, 0.12, SLAB, 0.03), made(f, [-0.7, -0.05, 0.05], [0.75, 1.45, 0.6], 0.022, BRONZE, up)];
  if (plane) parts.push(rod([[-0.55, up + 0.95, 0.25], [-0.55, up + 0.95, 0.62]], 0.025, BRONZE), soft(0.44, 0.015, 0.09, -0.55, up + 0.96, 0.48, BRONZE, 0.004)); return join(parts);
};
/** A plain headstone. */
const stone = (w: number, h: number, s: Stuff) => () => join([soft(w + 0.2, 0.2, 0.36, 0, 0.02, 0, GREY), soft(w, h, 0.17, 0, h / 2 + 0.05, 0, s, 0.02)]);
/** A bronze plate on a natural stone. */
const plate = () => { const f: Field = (x, y, z) => ball(x, y, z, [0, 0.22, 0], [0.55, 0.62, 0.36]) + 0.035 * Math.sin(x * 9 + y * 4) * Math.sin(z * 8 + y * 6); return join([made(f, [-0.65, -0.1, -0.45], [0.65, 0.95, 0.45], 0.05, GREY), soft(0.42, 0.3, 0.05, 0, 0.42, 0.33, BRONZE)]); };
const cannon = () => join([soft(5.2, 0.24, 5.2, 0, 0, 0, SLAB, 0.02), ...gun(76, 3.9, 0.6, '#4a5541').map((g) => dress(g, painted('#4a5541', 0.6)))]);

/** Everything with its place: x, z, turn, and how far round it nobody passes. */
export const STANDING: { make: () => THREE.BufferGeometry; at: [number, number, number][]; r: number }[] = [
  { make: helsinkiArch, at: [[386.9, 835, 0.5]], r: 1.2 }, { make: freeThrow, at: [[104.3, -205, 0.4]], r: 2.2 }, { make: sunflowers, at: [[-381.6, -122, 0.6]], r: 0.8 }, { make: teaTable, at: [[435.3, 761.4, 0]], r: 0.9 }, { make: maaemo, at: [[74.4, 655.4, 0.4]], r: 1.2 },
  { make: seated, at: [[348.8, 424.8, 0.5]], r: 0.5 }, { make: cannon, at: [[-82.2, 614.4, -2.2]], r: 2.4 }, { make: stone(0.8, 1.2, BLACK), at: [[-23.3, 1017.3, 0.3]], r: 0.5 }, { make: stone(0.55, 0.75, BLACK), at: [[123.3, 50.5, 0.38], [124.7, 51.2, 0.38], [126.2, 51.8, 0.38]], r: 0.4 },
  { make: boy(false), at: [[462.6, 187.2, 2.76]], r: 0 }, { make: boy(true), at: [[477.57, 151.89, -0.37]], r: 0 },
  { make: plate, at: [[436.7, 873.9, -1], [718.2, -1146.3, 0.4], [-743.5, -840.8, 0.7], [-790.2, -829, 1.9], [1091.4, 1176.6, 0]], r: 0.6 }, { make: shortIsland, at: [[804.9, 50.9, 0.13]], r: 3.6 },
  { make: snowman, at: [[1058.9, -378.4, 0]], r: 1 }, { make: bird, at: [[-1138, -914, 0.8]], r: 0.3 }, { make: meeting, at: [[703.5, 496.2, -0.57]], r: 1.1 }, { make: symphony, at: [[-4.1, 278.44, 2.62]], r: 0 },
];
export function* munkkiThings(): Iterable<Thing> { for (const { make, at, r } of STANDING) yield { geometry: make(), spots: at, solid: r ? at.map(([x, z]) => [x, z, r]) : [], lines: [], range: 380 }; }
