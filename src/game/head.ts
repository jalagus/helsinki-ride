// Heads: face, ears, hair and the paint on them, shared by the rider and everyone on foot. Shaped in the rider's own
// coordinates: crown at y 1.71, eyes at 1.589 looking along +z, ears at z 0.22.
import { named } from '../draw/kinds';
import * as THREE from 'three';
import { BUMP } from '../world/surfaces';
import { ball, carve, melt, ready, rod, type Field, type Shape, type Vec } from './sculpt';

/** Smooth step from 0 at a to 1 at b. */
export const S = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const TABLE = Float32Array.from({ length: 4096 }, (_, i) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); });
/** Smooth noise from 0 to 1. */
export function noise(x: number, y: number, z: number) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let a = x - i, b = y - j, c = z - k; a *= a * (3 - 2 * a); b *= b * (3 - 2 * b); c *= c * (3 - 2 * c);
  const h = (i * 73 + j * 1361 + k * 2927) | 0, at = (o: number) => TABLE[(h + o) & 4095], p = at(0) + (at(73) - at(0)) * a, q = at(1361) + (at(1434) - at(1361)) * a, r = at(2927) + (at(3000) - at(2927)) * a, s = at(4288) + (at(4361) - at(4288)) * a;
  return (p + (q - p) * b) * (1 - c) + (r + (s - r) * b) * c;
}
/** Rounded ridges with narrow valleys between them, 0 to 1, as cloth and locks of hair have. */
export const ridge = (n: number) => 1 - Math.abs(2 * n - 1) ** 1.4;

/** Middle of the left eyeball and its size. */
export const EYE: Vec = [0.0315, 1.5885, 0.2945], EYE_R = 0.0121;
/** How far inside the opening of the lids a point is; the upper lid is rounder, with its height nearer the nose. */
const lid = (u: number, v: number) => { const w = Math.max(0, 1 - (u / 0.0147) ** 2); return Math.min(0.0044 * w ** 0.8 * (1 - 9 * u) - v, v + 0.0049 * w * (1 + 9 * u)); };

/** Below the eyes the face is sculpted shorter than faces are: the height in the sculpture's measure for a height on the finished head. */
const LONGER = 1.2, FROM = 1.583;
export const drawn = (y: number) => { const t = FROM - y; return t <= 0 ? y : y + (1 - 1 / LONGER) * (t - 0.006 * (1 - Math.exp(-t / 0.006))); };

/** A head without its neck; `f` runs from 0 for a man's to 1 for a woman's. */
export const headField = (f: number): Field => { const h = shortHead(f); return (x, y, z) => h(x, drawn(y), z, y); };
const shortHead = (f: number) => (x: number, y: number, z: number, high: number): number => {
  const X = Math.abs(x), n = (a: number, b: number) => a + (b - a) * f;
  let d = melt(ball(x, y, z, [0, 1.627, 0.209], [0.0765, 0.087, 0.098]), ball(x, y, z, [0, 1.634, 0.254], [0.0570, 0.066, n(0.0600, 0.0610)]), 0.045);
  d = melt(d, ball(x, y, z, [0, 1.556, 0.256], [n(0.050, 0.047), 0.066, 0.055]), 0.035);
  d = melt(d, rod(X, y, z, [0.034, 1.5640, 0.2905], [0.0600, 1.573, 0.250], n(0.0125, 0.0130), 0.0105), 0.026); // cheekbone
  d = melt(d, rod(X, y, z, [0.0575, 1.560, 0.226], [n(0.0450, 0.0405), n(1.5235, 1.529), 0.236], 0.0100, n(0.0105, 0.0088)), 0.030); // jaw, down from the ear
  d = melt(d, rod(X, y, z, [n(0.0450, 0.0405), n(1.5235, 1.529), 0.236], [n(0.0175, 0.0120), 1.5000, 0.3015], n(0.0110, 0.0088), 0.0120), 0.028); // and on to the chin
  d = melt(d, ball(x, y, z, [0, 1.5030, 0.3075], [n(0.0195, 0.0145), 0.0145, 0.0130]), 0.014);
  d = melt(d, ball(X, y, z, [0.031, 1.547, n(0.2870, 0.2865)], [n(0.017, 0.019), n(0.019, 0.021), n(0.0135, 0.0175)]), 0.022); // cheek
  d = melt(d, ball(X, y, z, [n(0.0365, 0.0350), 1.5440, 0.256], [0.0160, 0.0300, 0.0300]), 0.030); // chewing muscle
  d = melt(d, ball(x, y, z, [0, 1.5335, 0.2895], [0.0290, 0.0240, 0.0305]), 0.014); // round of the teeth
  d = melt(d, rod(X, y, z, [0.009, 1.6050, 0.3085], [0.043, 1.6080, 0.2910], n(0.0098, 0.0072), n(0.0082, 0.0066)), 0.014); // brow
  d = carve(d, ball(X, y, z, [0.0800, 1.6150, 0.2850], [0.0190, 0.0260, 0.0300]), 0.024); // temple
  d = carve(d, ball(X, y, z, [0.0640, 1.5360, 0.2960], [n(0.0140, 0.0090), 0.0180, 0.0220]), 0.024); // hollow under the cheekbone
  d = carve(d, ball(X, y, z, [0.0320, 1.5910, 0.3255], [0.0195, 0.0120, 0.0185]), 0.011); // eye socket
  d = carve(d, ball(X, y, z, [0.0145, 1.5880, 0.3185], [0.0052, 0.0090, 0.0105]), 0.007); // and its inner corner
  // Lids lie over the eyeball and open in an almond.
  const u = X - EYE[0], v = high - EYE[1], w = z - EYE[2], r = Math.sqrt(u * u + v * v + w * w);
  if (r < 0.03) {
    d = melt(d, r - 0.0138, 0.0045);
    d = carve(d, rod(X, high, z, [0.0215, 1.5960, 0.3110], [0.0440, 1.5955, 0.3030], 0.0009, 0.0007), 0.0030); // fold of the upper lid
    if (w > 0.002) d = carve(d, Math.max(-lid(u, v), 0.0112 - r), 0.0008);
  }
  // Nose: bridge, tip, wings and nostrils.
  if (z > 0.285 && X < 0.036) {
    d = melt(d, rod(x, y, z, [0, 1.6010, 0.3075], [0, 1.5650, n(0.3285, 0.3265)], n(0.0056, 0.0046), n(0.0066, 0.0056)), 0.010);
    d = melt(d, rod(X, y, z, [0.0050, 1.5800, 0.3100], [0.0090, 1.5640, 0.3130], 0.0050, 0.0050), 0.010); // its sides
    d = melt(d, ball(x, y, z, [0, 1.5618, n(0.3312, 0.3292)], [n(0.0082, 0.0072), 0.0074, 0.0080]), 0.006);
    d = melt(d, ball(X, y, z, [n(0.0112, 0.0098), 1.5580, 0.3195], [0.0050, 0.0058, 0.0085]), 0.0045);
    d = carve(d, rod(X, y, z, [0.0150, 1.5640, 0.3150], [0.0172, 1.5560, 0.3130], 0.0010, 0.0010), 0.0030); // crease round the wing
    d = carve(d, ball(X, y, z, [0.0052, 1.5522, 0.3255], [0.0030, 0.0030, 0.0046]), 0.0020);
    d = carve(d, rod(X, y, z, [0.0190, 1.5520, n(0.3166, 0.3185)], [0.0290, 1.5350, n(0.3084, 0.3105)], 0.0004, 0.0003), 0.0055); // from the nose to the mouth
    // Lips, parted by a fine line.
    const full = n(1, 1.15);
    d = melt(d, rod(X, y, z, [0.0035, 1.5342, 0.3190], [0.0215, 1.5303, 0.3070], 0.0036 * full, 0.0015), 0.005);
    d = melt(d, rod(X, y, z, [0, 1.5252, 0.3180], [0.0180, 1.5286, 0.3085], 0.0046 * full, 0.0018), 0.005);
    d = carve(d, rod(X, y, z, [0, 1.5298, 0.3260], [0.0245, 1.5294, 0.3085], 0.0009, 0.0009), 0.0022);
    d = carve(d, ball(X, y, z, [0.0265, 1.5292, 0.3065], [0.0018, 0.0018, 0.0022]), 0.005); // corners
    d = carve(d, ball(x, y, z, [0, 1.5165, 0.3235], [0.016, 0.0040, 0.0062]), 0.008);
    d = carve(d, ball(x, y, z, [0, 1.5440, 0.3270], [0.0022, 0.0065, 0.0040]), 0.004);
  }
  // Ears lean back: a rim round a hollow, and a lobe.
  if (X > 0.055 && high > 1.52 && high < 1.63 && z < 0.26 && z > 0.17) {
    const Y = 1.5785 + (high - 1.5745) / 1.06, b = Y - 1.5785, c = z - 0.2165 + b * 0.22, q = Math.sqrt((b / 0.0275) ** 2 + (c / 0.0155) ** 2), out = X - 0.0745 - Math.max(0, -c) * 0.38;
    let e = ball(X, Y, z, [0.0725, 1.578, 0.2155], [0.0075, 0.0275, 0.0155]);
    e = melt(e, Math.sqrt(((q - 1) * 0.0160) ** 2 + out * out) - 0.0025, 0.0035);
    e = melt(e, ball(X, Y, z, [0.0720, 1.5500, 0.2235], [0.0036, 0.0080, 0.0062]), 0.006);
    e = carve(e, ball(X, Y, z, [0.0805, 1.5745, 0.2215], [0.0070, 0.0130, 0.0080]), 0.004);
    e = melt(e, rod(X, Y, z, [0.0755, 1.5900, 0.2170], [0.0755, 1.5660, 0.2110], 0.0020, 0.0020), 0.004); // the inner fold
    e = melt(e, ball(X, Y, z, [0.0725, 1.5735, 0.2325], [0.0036, 0.0055, 0.0032]), 0.004);
    d = melt(d, e, 0.005);
  }
  return d;
};

/** What makes a face someone's own, in millimetres: breadth of the jaw, length and jut of the chin, length and breadth of the nose, fullness of cheeks, brow and lips, length of the whole face below the eyes, breadth of the cheekbones, bridge of the nose, and what hangs along the jaw. */
export type Features = Partial<Record<'jaw' | 'chin' | 'jut' | 'nose' | 'wings' | 'cheek' | 'brow' | 'lips' | 'long' | 'bones' | 'hook' | 'jowl', number>>;
/** How far a point of the usual face moves for these features; eyes, ears and skull stay where they are. */
export function feature(t: Features, x: number, high: number, z: number): THREE.Vector3 {
  const y = drawn(high);
  const X = Math.abs(x), way = x < 0 ? -1 : 1, near = (a: number, b: number, c: number, r: number) => Math.exp(-((X - a) ** 2 + (y - b) ** 2 + (z - c) ** 2) / (r * r)), mm = (v?: number) => (v ?? 0) * 0.001;
  const nose = Math.exp(-((X / 0.017) ** 2)) * S(1.606, 1.564, y) * S(1.540, 1.556, y) * S(0.302, 0.319, z), cheek = mm(t.cheek) * near(0.044, 1.552, 0.283, 0.021), low = S(1.546, 1.506, y) * S(0.235, 0.290, z);
  return new THREE.Vector3(way * (mm(t.jaw) * Math.exp(-(((y - 1.525) / 0.026) ** 2)) * S(0.018, 0.048, X) * S(0.212, 0.240, z) + mm(t.wings) * nose * S(0, 0.010, X) + 0.7 * cheek + mm(t.bones) * near(0.056, 1.568, 0.272, 0.024) + mm(t.jowl) * near(0.038, 1.516, 0.272, 0.020)),
    -mm(t.chin) * low - 0.45 * mm(t.nose) * nose - mm(t.long) * S(1.585, 1.500, y) * S(0.215, 0.262, z) - 0.6 * mm(t.jowl) * near(0.038, 1.516, 0.272, 0.020), mm(t.nose) * nose + mm(t.hook) * Math.exp(-((X / 0.011) ** 2) - ((y - 1.586) / 0.009) ** 2) * S(0.300, 0.312, z) + 0.7 * cheek + 0.5 * mm(t.bones) * near(0.056, 1.568, 0.272, 0.024) + mm(t.jut) * near(0, 1.503, 0.312, 0.018) + mm(t.brow) * Math.exp(-(((y - 1.608) / 0.010) ** 2) - ((X - 0.022) / 0.024) ** 2) * S(0.285, 0.300, z) + mm(t.lips) * near(0, 1.530, 0.318, 0.013));
}

/** Height of the hairline for a direction seen from above the crown, 0 ahead to PI behind: forehead, temples, sideburns, over the ears and down to the nape. */
export const hairline = (a: number) => 1.664 - 0.026 * S(0.30, 0.85, a) - 0.055 * S(0.80, 1.03, a) + 0.022 * S(1.08, 1.22, a) - 0.034 * S(1.62, 1.85, a) - 0.050 * S(1.85, 2.5, a);
const skull = (x: number, y: number, z: number) => carve(melt(ball(x, y, z, [0, 1.627, 0.209], [0.0765, 0.087, 0.098]), ball(x, y, z, [0, 1.634, 0.254], [0.0570, 0.066, 0.060]), 0.045), ball(Math.abs(x), y, z, [0.0800, 1.6150, 0.2850], [0.0190, 0.0260, 0.0300]), 0.024);
/** With the nape, for hair that is cut short all the way down. */
const nape = (x: number, y: number, z: number) => melt(skull(x, y, z), rod(x, y, z, [0, 1.352, 0.164], [0, 1.517, 0.198], 0.058, 0.051, 1.04), 0.03);

export const STYLES = ['crop', 'swept', 'bob', 'tail', 'long', 'bun', 'fringe', 'curls'] as const;
export type Style = (typeof STYLES)[number];

/** Hair as a body of locks. */
export const hairField = (style: Style, capped = false): Field => (x, y, z) => {
  const a = Math.atan2(Math.abs(x), z - 0.212), top = S(1.625, 1.70, y), s = (style === 'crop' || style === 'swept' ? nape : skull)(x, y, z);
  if (s > 0.09 && style !== 'tail' && style !== 'long' && style !== 'bun') return s - 0.03;
  // Locks run away from the crown, so their sides are lines of equal angle round it.
  const g = Math.atan2(x, z - 0.165), out = Math.sqrt(x * x + (z - 0.165) ** 2) + Math.max(0, 1.68 - y), lock = ridge(noise(g * 5 + 20, out * 26, 3)) * 0.65 + ridge(noise(g * 13 + 50, out * 40, 9)) * 0.35;
  let line = hairline(a) - y + 0.010 * (noise(g * 14 + 9, 5, y * 40) - 0.5), d: number; const full = S(-0.002, 0.040 + 0.030 * S(0.9, 1.2, a), -line), short = style === 'crop' || style === 'swept' || style === 'curls' || style === 'fringe';
  if (style === 'crop') d = s + 0.0012 - (0.0034 + 0.0110 * top + 0.0045 * lock * top) * full;
  else if (style === 'fringe') { line = Math.max(line, y - 1.652 + 0.02 * Math.cos(a) + 0.018 * (noise(g * 8, 1, 1) - 0.5) + 0.006 * lock, (1.05 - a) * 0.05 + 0.016 * (noise(y * 60, 3, 3) - 0.5)); d = s + 0.0012 - (0.0058 + 0.003 * lock) * S(-0.004, 0.036, -line); } // thins out upwards, without an edge
  else if (style === 'swept') {
    // Combed over from a parting on the left, higher in front.
    const comb = ridge(noise(z * 46 + x * 14 + 30, x * 9 + y * 5, 1)), part = Math.exp(-(((x - 0.034) / 0.006) ** 2)) * S(1.67, 1.69, y);
    d = s + 0.0012 - (0.0040 + top * (0.013 + 0.010 * S(0.20, 0.30, z) * S(0.035, -0.02, x)) + 0.0035 * comb * top) * full + 0.007 * part;
    line -= 0.006 * S(0.6, 0, a);
  } else if (style === 'curls') {
    const c = noise(x * 62 + 9, y * 62, z * 62) * 0.7 + noise(x * 130, y * 130 + 7, z * 130) * 0.3; d = s + 0.0012 - (0.006 + 0.016 * top + 0.016 * (c - 0.35)) * full; line -= 0.004;
  } else if (style === 'bob' || style === 'long') {
    const low = style === 'bob' ? 1.505 : 1.395, back = 0.058 * S(1.50, 1.43, y), wide = 0.0885 + 0.010 * S(1.66, 1.56, y) - (style === 'bob' ? 0.012 * S(1.545, 1.505, y) : 0.020 * S(1.50, 1.40, y));
    const fall = ridge(noise(g * 6 + 20, y * 7, 4)) * 0.6 + ridge(noise(g * 16 + 70, y * 9, 6)) * 0.4;
    const u = x / wide, w = (z - 0.203 + back) / (0.108 - 0.045 * S(1.50, 1.42, y)), h = Math.max(0, y - 1.59) / 0.125, q = Math.sqrt(u * u + w * w + h * h), column = (q - 1) * 0.09;
    d = melt(s - 0.011 - 0.006 * top, column, 0.045) - 0.0070 * fall;
    // The face stays free, framed by hair that parts in the middle and curves back past the cheekbones.
    d = carve(d, Math.max(y - 1.676 + 0.046 * Math.min(1.4, Math.abs(x - 0.006) / 0.058) ** 1.15, 0.250 + 0.014 * S(1.58, 1.65, y) - 0.030 * S(1.55, 1.50, y) - z), 0.012);
    const end = low + 0.012 * (noise(g * 9, 2, 2) - 0.5) - y; return -melt(-d, -end, 0.010) + 0.004 * Math.exp(-((x / 0.004) ** 2)) * S(1.67, 1.70, y);
  } else {
    // Drawn back tight into a tail or a knot.
    const comb = ridge(noise(Math.atan2(x, y - 1.625) * 7 + 30, z * 6, 2)) * 0.6 + ridge(noise(Math.atan2(x, y - 1.625) * 19 + 60, z * 8, 2)) * 0.4;
    d = -melt(-(s - 0.0025 - (0.0040 + 0.003 * comb) * full), -line, 0.004);
    if (style === 'bun') { const c = noise(x * 60 + y * 90, z * 90, 7); return melt(d, ball(x, y, z, [0, 1.668, 0.098], [0.036, 0.034, 0.033]) - 0.006 * ridge(c), 0.008); }
    const strands = 0.005 * ridge(noise(Math.atan2(x, z - 0.08) * 3 + 9, y * 12, 5));
    return melt(d, Math.min(rod(x, y, z, [0, 1.640, 0.112], [0, 1.618, 0.074], 0.0135, 0.0200), melt(rod(x, y, z, [0, 1.618, 0.074], [0, 1.520, 0.058], 0.019, 0.0215, 1.15), rod(x, y, z, [0, 1.535, 0.056], [0, 1.425, 0.074], 0.0220, 0.0065, 1.15), 0.02)) - strands, 0.008);
  }
  // Short hair has no edge: it thins out to nothing at the hairline, where loose hairs and the paint of the scalp take over.
  if (short) return Math.max(capped ? Math.max(d, y - 1.634) : d, line - 0.012);
  // Under a cap only what sticks out below it.
  return -melt(-(capped ? Math.max(d, y - 1.634) : d), -line, 0.007);
};
/** Box that holds each style. */
export const HAIR_BOX = (style: Style): [Vec, Vec] => [[-0.125, style === 'long' ? 1.37 : style === 'tail' ? 1.40 : 1.49, style === 'tail' || style === 'bun' ? 0.02 : 0.055], [0.125, 1.77, 0.355]];

/** Which way the hair is combed at a place. */
function flow(style: Style, x: number, y: number, z: number): THREE.Vector3 {
  if (style === 'swept' && y > 1.665) return new THREE.Vector3(x > 0.034 ? 0.6 : -1, 0, 0.35);
  if (style === 'tail' || style === 'bun') return new THREE.Vector3(0, 1.64, 0.10).sub(new THREE.Vector3(x, y, z));
  const away = new THREE.Vector3(x, 0, z - 0.165).normalize(), down = style === 'crop' || style === 'fringe' ? 0.9 : 1.6;
  return away.setY(-down * S(1.72, 1.64, y) - 0.05);
}

/** Loose locks over a body of hair: narrow ribbons with pointed ends that break up its outline. */
export function locks(style: Style, f: Field, count: number, name: string = style): Shape {
  return ready(`locks ${name} ${count}`, () => weave(style, f, count));
}
/** Points in each lock. */
export const LOCK = 10;
function weave(style: Style, f: Field, count: number): Shape {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], e = 0.002, g = (p: THREE.Vector3) => new THREE.Vector3(f(p.x + e, p.y, p.z) - f(p.x - e, p.y, p.z), f(p.x, p.y + e, p.z) - f(p.x, p.y - e, p.z), f(p.x, p.y, p.z + e) - f(p.x, p.y, p.z - e)).normalize();
  const settle = (p: THREE.Vector3, up: number) => { let n = g(p); for (let k = 0; k < 2; k++) { p.addScaledVector(n, up - f(p.x, p.y, p.z)); n = g(p); } return n; };
  for (let i = 0; i < count; i++) {
    const r = (k: number) => noise(i * 7.31 + k * 13.7 + 0.5, k * 3.3 + 0.5, i * 0.77), rnd = (k: number) => { const v = Math.sin(i * 91.7 + k * 47.3) * 43758.5; return v - Math.floor(v); };
    const h = rnd(1) * 1.5 - 0.35, a = rnd(2) * Math.PI * 2, c = Math.sqrt(Math.max(0, 1 - h * h)), p = new THREE.Vector3(Math.sin(a) * c * 0.10, 1.625 + h * 0.10, 0.212 + Math.cos(a) * c * 0.12);
    settle(p, 0); let n = settle(p, 0); if (Math.abs(f(p.x, p.y, p.z)) > 0.003 || n.y < -0.5) continue;
    // Close to the hairline hairs stand further apart, and none grow below it.
    const short = style === 'crop' || style === 'swept' || style === 'curls' || style === 'fringe', over = p.y - hairline(Math.atan2(Math.abs(p.x), p.z - 0.212)), top = S(1.62, 1.69, p.y);
    if ((style === 'bob' || style === 'long') && p.z > 0.225 && p.y < 1.672 && Math.abs(p.x) < 0.080) continue;
    if (short && over < 0.020 * rnd(7) + 0.0015) continue;
    const long = { crop: 0.010 + 0.018 * top, fringe: 0.012, swept: 0.012 + 0.042 * top, bob: 0.095, long: 0.120, tail: 0.070, bun: 0.060, curls: 0.016 }[style] * (0.7 + 0.6 * rnd(3)) * (short ? 0.45 + 0.55 * S(0, 0.03, over) : 1), wide = (short ? 0.00075 : 0.00115) * (0.7 + 0.7 * rnd(4)), N = LOCK / 2 - 1, first = pos.length / 3, lift = (short ? 0.0012 + 0.0045 * top : 0.0016) * rnd(5) ** 1.5;
    let ok = true; const turn = (r(6) - 0.5) * 0.8 + (rnd(6) - 0.5) * (style === 'curls' ? 3 : 0.45), bend = (rnd(8) - 0.5) * (style === 'curls' ? 4 : 0.3);
    for (let k = 0; k <= N; k++) {
      const u = k / N, dir = flow(style, p.x, p.y, p.z); dir.addScaledVector(n, -dir.dot(n)); if (dir.lengthSq() < 1e-6) { ok = false; break; }
      dir.normalize().applyAxisAngle(n, turn * (1 - 0.6 * u) + bend * u); const side = dir.clone().cross(n), w = wide * (1 - 0.85 * u * u);
      for (const q of [-1, 1]) { const v = p.clone().addScaledVector(side, q * w).addScaledVector(n, 0.0004 + lift * u * u); pos.push(v.x, v.y, v.z); const m = n.clone().addScaledVector(side, q * 0.35).normalize(); nor.push(m.x, m.y, m.z); }
      if (k < N) { p.addScaledVector(dir, long / N); n = settle(p, 0.0003); }
    }
    if (!ok) { pos.length = nor.length = first * 3; continue; }
    for (let k = 0; k < N; k++) { const o = first + k * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  }
  return { pos: Float32Array.from(pos), nor: Float32Array.from(nor), idx: Uint32Array.from(idx) };
}

/** Noise for the shaders below. */
export const NOISE_GLSL = `
  float h3(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`;

/**
 * Paint of a face at `f` in the coordinates above: brows, lashes, lips, stubble and the skin under the hair.
 * Gives colour, and height for BUMP; `hair` is its colour, `beard` 0 to 1, `soft` 1 for a woman's.
 */
export const FACE_GLSL = `
  float hairline(float a) { return 1.664 - 0.026 * smoothstep(0.30, 0.85, a) - 0.055 * smoothstep(0.80, 1.03, a) + 0.022 * smoothstep(1.08, 1.22, a) - 0.034 * smoothstep(1.62, 1.85, a) - 0.050 * smoothstep(1.85, 2.5, a); }
  vec3 paintSkin(vec3 c, vec3 q, float near, out float bump) {
    float blot = 0.5 + 0.55 * (n3(q * 38.0) * 0.6 + n3(q * 95.0) * 0.4 - 0.5), pore = n3(q * 900.0);
    bump = 0.00006 * pore + 0.00010 * n3(q * 330.0);
    return c * mix(vec3(1.09, 0.95, 0.91), vec3(0.93, 1.02, 1.06), blot) * (0.93 + 0.07 * blot + 0.10 * pore * near) * (1.0 - 0.10 * near * smoothstep(0.80, 0.95, n3(q * 190.0)));
  }
  vec3 paintFace(vec3 c, vec3 f, vec3 hair, float beard, float soft, float age, float near, inout float bump) {
    float high = f.y; { float t = ${FROM} - f.y; if (t > 0.0) f.y += ${(1 - 1 / LONGER).toFixed(4)} * (t - 0.006 * (1.0 - exp(-t / 0.006))); }
    float X = abs(f.x), front = smoothstep(0.255, 0.275, f.z);
    // Blood shows at the nose, the cheeks, the ears and round the eyes.
    float warm = smoothstep(0.024, 0.0, length(f - vec3(0.0, 1.560, 0.334))) * 0.55 + smoothstep(0.046, 0.0, length((vec3(X, f.yz) - vec3(0.040, 1.554, 0.296)) * vec3(1.0, 1.25, 1.0))) * (0.20 + 0.16 * soft) + smoothstep(0.071, 0.080, X) * 0.55 + 0.2 * smoothstep(0.02, 0.0, length(f - vec3(0.0, 1.502, 0.318)));
    c *= mix(vec3(1.0), vec3(1.06, 0.86, 0.82), clamp(warm, 0.0, 1.0));
    float u = X - 0.0315, v = high - 1.5885, w_ = max(0.0, 1.0 - u * u / 0.000216), open = 0.0044 * pow(w_, 0.8) * (1.0 - 9.0 * u), shut = 0.0049 * w_ * (1.0 + 9.0 * u), eye = front * smoothstep(0.024, 0.012, abs(u));
    c *= 1.0 - eye * 0.13 * smoothstep(0.016, 0.004, abs(v)) * (1.0 - 0.4 * soft + 0.8 * age);
    // Lashes along the upper lid, a crease above it, a soft shade along the lower one.
    float up = v - open;
    c *= 1.0 - eye * smoothstep(0.0172, 0.0155, abs(u)) * (0.85 * smoothstep(0.0022, 0.0009, abs(up - 0.0006)) + 0.28 * smoothstep(0.0012, 0.0, abs(up - 0.0030)) + (0.25 + 0.15 * soft) * smoothstep(0.0016, 0.0, abs(v + shut + 0.0006)));
    // Brows: thick by the nose, thin at the temple, made of hairs.
    float b = clamp((X - 0.0115) / 0.0385, 0.0, 1.0), mid = 1.6035 + mix(0.0040, 0.0060, soft) * sin(b * 2.45) + 0.0015 * soft, thick = mix(0.0042, 0.0014, b * b) * mix(1.0, 0.62, soft), hairs = n3(vec3(X * 1500.0 - f.y * 1100.0, f.y * 500.0 + X * 260.0, 3.0));
    float brow = front * smoothstep(0.0, 0.14, b + 0.08 * (hairs - 0.5)) * smoothstep(1.0, 0.85, b) * smoothstep(thick * 1.7, thick * 0.3, abs(f.y - mid) + 0.0030 * (hairs - 0.5) * near);
    c = mix(c, hair * 0.9, brow * (0.45 + 0.40 * hairs)); bump += 0.0005 * hairs * brow;
    // Lips.
    float w = X / 0.0238, hi = 1.5300 + 0.0066 * (1.0 - w * w) - 0.0014 * smoothstep(0.004, 0.0, X), lo = 1.5296 - 0.0076 * (1.0 - w * w), lips = front * smoothstep(1.0, 0.86, w) * smoothstep(-0.0009, 0.0007, min(hi - f.y, f.y - lo));
    c *= mix(vec3(1.0), mix(vec3(0.90, 0.70, 0.67), vec3(0.88, 0.58, 0.57), soft), lips * 0.85); c *= 1.0 - 0.45 * front * smoothstep(1.02, 0.9, w) * smoothstep(0.0011, 0.0003, abs(f.y - 1.5298));
    // Beard: chin, jaw and lip, ending in an uneven line on the cheek.
    float dots = n3(f * vec3(1700.0, 900.0, 1700.0)), edge = 1.549 - 0.018 * smoothstep(0.020, 0.045, X) + 0.030 * smoothstep(0.050, 0.066, X), jaw = smoothstep(0.010, -0.009, f.y - edge - 0.005 * (n3(f * 260.0) - 0.5)) * smoothstep(1.482, 1.497, f.y + 0.25 * (0.30 - f.z)) * smoothstep(0.212, 0.242, f.z) * (1.0 - lips) * smoothstep(0.004, 0.009, length(vec2(X * 0.5, f.y - 1.5165)) + 0.004);
    c = mix(c, mix(c, hair, 0.75) * (0.75 + 0.5 * dots), jaw * clamp(beard * 1.15 - 0.25 * (1.0 - dots), 0.0, 1.0)); bump += 0.00016 * dots * jaw * beard;
    // Lines of age across the forehead, beside the eyes and from the nose to the mouth.
    if (age > 0.01) { float g = 0.5 + 0.5 * sin((f.y + 0.004 * sin(f.x * 60.0)) * 720.0); float lines = front * smoothstep(1.618, 1.626, f.y) * smoothstep(1.658, 1.650, f.y) * smoothstep(0.05, 0.035, X) * pow(g, 6.0) + front * smoothstep(0.0016, 0.0, abs((X - 0.0165) - (1.555 - f.y) * 0.62)) * smoothstep(1.558, 1.552, f.y) * smoothstep(1.524, 1.530, f.y);
      c *= 1.0 - 0.22 * age * lines; bump -= 0.0008 * age * lines; }
    return c;
  }
  /** How much of the skin is under hair cut to the usual line. */
  float scalp(vec3 f) { float a = atan(abs(f.x), f.z - 0.212), s = n3(vec3(f.x * 500.0, f.y * 60.0, f.z * 500.0)); return smoothstep(-0.002, 0.018, f.y - hairline(a) - 0.014 * (s - 0.5)) * step(abs(f.x), 0.0795); }
`;

export const CREASE_GLSL = `
        // Wrinkles of cloth: long soft ridges that run aslant in two directions, and end.
        float crease(vec3 p) { vec3 w = p + 0.022 * vec3(n3(p * 12.0), n3(p * 12.0 + 9.0), n3(p * 12.0 + 21.0));
          float a = n3(vec3(dot(w, vec3(0.80, 0.60, 0.25)) * 8.0, dot(w, vec3(-0.60, 0.80, 0.10)) * 34.0, w.z * 13.0)), b = n3(vec3(dot(w, vec3(0.80, -0.60, 0.25)) * 8.0, dot(w, vec3(0.60, 0.80, 0.10)) * 34.0, w.z * 13.0 + 5.0));
          return smoothstep(0.42, 1.0, a) * 0.65 + smoothstep(0.42, 1.0, b) * 0.65; }`;

/** Light passes a little way through skin: the edge of a shadow on it is soft and red. Give `gSkin` 1 where that is so. */
export const SOFT_SKIN = (chunk: string) => chunk.replace('vec3 irradiance = dotNL * directLight.color;', `
	vec3 irradiance = dotNL * directLight.color;
	vec3 through = clamp( ( vec3( dot( geometryNormal, directLight.direction ) ) + vec3( 0.26, 0.12, 0.08 ) ) / vec3( 1.26, 1.12, 1.08 ), 0.0, 1.0 );
	reflectedLight.directDiffuse += gSkin * max( vec3( 0.0 ), pow( through, vec3( 1.5 ) ) - dotNL ) * directLight.color * BRDF_Lambert( material.diffuseColor );`);

/** Light runs along hair in a band across the combing, a pale one and a deeper one in the colour of the hair. Give `gHair` 1, `gComb` the way it is combed and `gShift` a little chance. */
export const HAIR_LIGHT = (chunk: string) => chunk.replace('vec3 irradiance = dotNL * directLight.color;', `
	if ( gHair > 0.5 ) { vec3 mid = normalize( directLight.direction + geometryViewDir ); float lit = smoothstep( -0.15, 0.55, dot( geometryNormal, directLight.direction ) ), a = dot( normalize( gComb + geometryNormal * ( gShift - 0.12 ) ), mid ), b = dot( normalize( gComb + geometryNormal * ( gShift + 0.16 ) ), mid );
		reflectedLight.directSpecular += lit * directLight.color * ( 0.014 * pow( max( 0.0, 1.0 - a * a ), 60.0 ) + ( material.diffuseColor * 0.35 + 0.002 ) * pow( max( 0.0, 1.0 - b * b ), 14.0 ) ); }
	vec3 irradiance = dotNL * directLight.color;`);

/** Hair of someone whose shape is not painted by the material of person.ts. */
export function hairMaterial(colour: string) {
  const m = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.6 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP;\n${NOISE_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat a_ = atan(vP.x, vP.z - 0.165), strand = n3(vec3(a_ * 60.0, vP.y * 22.0, length(vP.xz) * 30.0)); diffuseColor.rgb *= 0.55 + 0.9 * strand; float gH = 0.0011 * strand;')
      .replace('#include <normal_fragment_maps>', BUMP('gH', '3.0', '9.0'));
  };
  m.customProgramCacheKey = () => 'hair'; return named(m, 'hair');
}
