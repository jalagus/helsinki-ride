// Heads: face, ears, hair and the paint on them, shared by the rider and everyone on foot. Shaped in the rider's own
// coordinates: crown at y 1.71, eyes at 1.589 looking along +z, ears at z 0.22.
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
const lid = (u: number) => 0.0047 * (1 - (u / 0.0138) ** 2);

/** A head without its neck; `f` runs from 0 for a man's to 1 for a woman's. */
export const headField = (f: number): Field => (x, y, z) => {
  const X = Math.abs(x), n = (a: number, b: number) => a + (b - a) * f;
  let d = melt(ball(x, y, z, [0, 1.625, 0.212], [0.077, 0.087, 0.100]), ball(x, y, z, [0, 1.632, 0.252], [0.064, 0.066, n(0.062, 0.063)]), 0.04);
  d = melt(d, ball(x, y, z, [0, 1.556, 0.258], [n(0.055, 0.053), 0.066, 0.056]), 0.035);
  d = melt(d, rod(X, y, z, [0.036, 1.5665, 0.2895], [0.0665, 1.574, 0.248], n(0.013, 0.0135), 0.011), 0.032); // cheekbone
  d = melt(d, rod(X, y, z, [0.060, 1.560, 0.228], [n(0.052, 0.045), n(1.523, 1.529), 0.242], 0.011, n(0.0115, 0.0090)), 0.034); // jaw, down from the ear
  d = melt(d, rod(X, y, z, [n(0.052, 0.045), n(1.523, 1.529), 0.242], [n(0.018, 0.013), 1.4995, 0.301], n(0.0115, 0.0090), 0.0125), 0.030); // and on to the chin
  d = melt(d, ball(x, y, z, [0, 1.5025, 0.3065], [n(0.021, 0.016), 0.0155, 0.0135]), 0.016);
  d = melt(d, ball(X, y, z, [0.034, 1.546, 0.286], [0.019, 0.020, n(0.0145, 0.0165)]), 0.022); // cheek
  d = melt(d, ball(X, y, z, [n(0.0415, 0.0400), 1.5455, 0.257], [0.0165, 0.0310, 0.0310]), 0.030); // the chewing muscle fills the side of the face, from the cheekbone to the jaw
  d = melt(d, ball(x, y, z, [0, 1.5335, 0.289], [0.030, 0.024, 0.0305]), 0.014); // round of the teeth
  d = melt(d, rod(X, y, z, [0.010, 1.6065, 0.3075], [0.045, 1.6105, 0.292], n(0.0100, 0.0075), 0.0070), 0.016); // brow
  d = carve(d, ball(X, y, z, [0.0315, 1.5915, 0.3240], [0.0185, 0.0125, 0.0165]), 0.012); // eye socket
  d = carve(d, ball(X, y, z, [0.0140, 1.5855, 0.3170], [0.0055, 0.0085, 0.0095]), 0.007); // and its inner corner
  // Lids lie over the eyeball and open in an almond.
  const u = X - EYE[0], v = y - EYE[1], w = z - EYE[2], r = Math.sqrt(u * u + v * v + w * w);
  if (r < 0.03) {
    d = melt(d, r - 0.0139, 0.0035);
    if (w > 0.002) d = carve(d, Math.max(Math.abs(v + 0.0009) - lid(u), 0.0112 - r), 0.0009);
  }
  // Nose: bridge, tip, wings and nostrils.
  if (z > 0.29 && X < 0.035) {
    d = melt(d, rod(x, y, z, [0, 1.6010, 0.3055], [0, 1.5640, n(0.3295, 0.3275)], n(0.0060, 0.0050), n(0.0080, 0.0068)), 0.011);
    d = melt(d, ball(x, y, z, [0, 1.5610, n(0.3315, 0.3295)], [n(0.0092, 0.0080), 0.0080, 0.0085]), 0.006);
    d = melt(d, ball(X, y, z, [n(0.0118, 0.0103), 1.5575, 0.3200], [0.0060, 0.0066, 0.0090]), 0.005);
    d = carve(d, ball(X, y, z, [0.0056, 1.5512, 0.3260], [0.0034, 0.0032, 0.0048]), 0.002);
    // Lips, parted by a fine line.
    const full = n(1, 1.16);
    d = melt(d, rod(X, y, z, [0.0035, 1.5338, 0.3185], [0.0225, 1.5302, 0.3060], 0.0040 * full, 0.0018), 0.005);
    d = melt(d, rod(X, y, z, [0, 1.5252, 0.3175], [0.0180, 1.5285, 0.3075], 0.0050 * full, 0.0020), 0.005);
    d = carve(d, rod(X, y, z, [0, 1.5298, 0.3255], [0.0245, 1.5296, 0.3085], 0.0011, 0.0011), 0.0022);
    d = carve(d, ball(x, y, z, [0, 1.5165, 0.3225], [0.016, 0.0040, 0.0060]), 0.008);
    d = carve(d, ball(x, y, z, [0, 1.5440, 0.3265], [0.0024, 0.0065, 0.0040]), 0.004);
  }
  // Ears lean back: a rim round a hollow, and a lobe.
  if (X > 0.055 && y > 1.52 && y < 1.63 && z < 0.26 && z > 0.17) {
    const b = y - 1.5785, c = z - 0.2165 + b * 0.22, q = Math.sqrt((b / 0.0275) ** 2 + (c / 0.0160) ** 2), out = X - 0.0770 - Math.max(0, -c) * 0.40;
    let e = ball(X, y, z, [0.0755, 1.578, 0.2165], [0.0065, 0.0290, 0.0165]);
    e = melt(e, Math.sqrt(((q - 1) * 0.0165) ** 2 + out * out) - 0.0030, 0.004);
    e = melt(e, ball(X, y, z, [0.0750, 1.5500, 0.2235], [0.0042, 0.0085, 0.0070]), 0.006);
    e = carve(e, ball(X, y, z, [0.0835, 1.5745, 0.2215], [0.0070, 0.0135, 0.0085]), 0.004);
    e = melt(e, ball(X, y, z, [0.0755, 1.5735, 0.2325], [0.0040, 0.0060, 0.0035]), 0.004);
    d = melt(d, e, 0.006);
  }
  return d;
};

/** What makes a face someone's own, in millimetres: breadth of the jaw, length and jut of the chin, length and breadth of the nose, fullness of cheeks, brow and lips. */
export type Features = Partial<Record<'jaw' | 'chin' | 'jut' | 'nose' | 'wings' | 'cheek' | 'brow' | 'lips', number>>;
/** How far a point of the usual face moves for these features; eyes, ears and skull stay where they are. */
export function feature(t: Features, x: number, y: number, z: number): THREE.Vector3 {
  const X = Math.abs(x), way = x < 0 ? -1 : 1, near = (a: number, b: number, c: number, r: number) => Math.exp(-((X - a) ** 2 + (y - b) ** 2 + (z - c) ** 2) / (r * r)), mm = (v?: number) => (v ?? 0) * 0.001;
  const nose = Math.exp(-((X / 0.017) ** 2)) * S(1.606, 1.564, y) * S(1.540, 1.556, y) * S(0.302, 0.319, z), cheek = mm(t.cheek) * near(0.044, 1.552, 0.283, 0.021), low = S(1.546, 1.506, y) * S(0.235, 0.290, z);
  return new THREE.Vector3(way * (mm(t.jaw) * Math.exp(-(((y - 1.525) / 0.026) ** 2)) * S(0.018, 0.048, X) * S(0.212, 0.240, z) + mm(t.wings) * nose * S(0, 0.010, X) + 0.7 * cheek),
    -mm(t.chin) * low - 0.45 * mm(t.nose) * nose, mm(t.nose) * nose + 0.7 * cheek + mm(t.jut) * near(0, 1.503, 0.312, 0.018) + mm(t.brow) * Math.exp(-(((y - 1.608) / 0.010) ** 2) - ((X - 0.022) / 0.024) ** 2) * S(0.285, 0.300, z) + mm(t.lips) * near(0, 1.530, 0.318, 0.013));
}

/** Height of the hairline for a direction seen from above the crown, 0 ahead to PI behind: forehead, temples, sideburns, over the ears and down to the nape. */
export const hairline = (a: number) => 1.668 - 0.026 * S(0.30, 0.85, a) - 0.055 * S(0.80, 1.03, a) + 0.022 * S(1.08, 1.22, a) - 0.034 * S(1.62, 1.85, a) - 0.050 * S(1.85, 2.5, a);
const skull = (x: number, y: number, z: number) => melt(ball(x, y, z, [0, 1.625, 0.212], [0.077, 0.087, 0.100]), ball(x, y, z, [0, 1.632, 0.252], [0.064, 0.066, 0.062]), 0.04);

export const STYLES = ['crop', 'swept', 'bob', 'tail', 'long', 'bun', 'fringe', 'curls'] as const;
export type Style = (typeof STYLES)[number];

/** Hair as a body of locks. */
export const hairField = (style: Style, capped = false): Field => (x, y, z) => {
  const a = Math.atan2(Math.abs(x), z - 0.212), top = S(1.60, 1.69, y), s = skull(x, y, z);
  if (s > 0.09 && style !== 'tail' && style !== 'long' && style !== 'bun') return s - 0.03;
  // Locks run away from the crown, so their sides are lines of equal angle round it.
  const g = Math.atan2(x, z - 0.165), out = Math.sqrt(x * x + (z - 0.165) ** 2) + Math.max(0, 1.68 - y), lock = ridge(noise(g * 5 + 20, out * 26, 3)) * 0.65 + ridge(noise(g * 13 + 50, out * 40, 9)) * 0.35;
  let line = hairline(a) - y + 0.010 * (noise(g * 14 + 9, 5, y * 40) - 0.5), d: number; const full = 0.25 + 0.75 * S(0.002, 0.034, -line);
  if (style === 'crop') d = s - 0.0030 - (0.0095 * top + 0.0045 * lock * (0.35 + top)) * full;
  else if (style === 'fringe') { d = s - 0.0035 - 0.003 * lock; line = Math.max(line, y - 1.648 + 0.02 * Math.cos(a), (1.05 - a) * 0.05); }
  else if (style === 'swept') {
    // Combed over from a parting on the left, higher in front.
    const comb = ridge(noise(z * 46 + x * 14 + 30, x * 9 + y * 5, 1)), part = Math.exp(-(((x - 0.034) / 0.006) ** 2)) * S(1.67, 1.69, y);
    d = s - 0.0030 - (top * (0.014 + 0.012 * S(0.22, 0.30, z) * S(0.035, -0.02, x)) + 0.0050 * (top > 0.5 ? comb : lock) * (0.3 + top)) * full + 0.010 * part;
    line -= 0.006 * S(0.6, 0, a);
  } else if (style === 'curls') {
    const c = noise(x * 62 + 9, y * 62, z * 62) * 0.7 + noise(x * 130, y * 130 + 7, z * 130) * 0.3; d = s - 0.004 - (0.010 + 0.015 * top + 0.020 * (c - 0.35)) * full; line -= 0.004;
  } else if (style === 'bob' || style === 'long') {
    const low = style === 'bob' ? 1.505 : 1.395, back = 0.058 * S(1.50, 1.43, y), wide = 0.0885 + 0.010 * S(1.66, 1.56, y) - (style === 'bob' ? 0.012 * S(1.545, 1.505, y) : 0.020 * S(1.50, 1.40, y));
    const fall = ridge(noise(g * 6 + 20, y * 7, 4)) * 0.6 + ridge(noise(g * 16 + 70, y * 9, 6)) * 0.4;
    const u = x / wide, w = (z - 0.203 + back) / (0.108 - 0.045 * S(1.50, 1.42, y)), h = Math.max(0, y - 1.59) / 0.125, q = Math.sqrt(u * u + w * w + h * h), column = (q - 1) * 0.09;
    d = melt(s - 0.011 - 0.006 * top, column, 0.045) - 0.0070 * fall;
    // The face stays free, framed by hair that parts in the middle and curves back past the cheekbones.
    d = carve(d, Math.max(y - 1.668 + 0.030 * (Math.abs(x) / 0.06) ** 2, 0.250 + 0.014 * S(1.58, 1.65, y) - 0.030 * S(1.55, 1.50, y) - z), 0.020);
    const end = low + 0.012 * (noise(g * 9, 2, 2) - 0.5) - y; return -melt(-d, -end, 0.010) + 0.004 * Math.exp(-((x / 0.004) ** 2)) * S(1.67, 1.70, y);
  } else {
    // Drawn back tight into a tail or a knot.
    const comb = ridge(noise(Math.atan2(x, y - 1.625) * 7 + 30, z * 6, 2)) * 0.6 + ridge(noise(Math.atan2(x, y - 1.625) * 19 + 60, z * 8, 2)) * 0.4;
    d = -melt(-(s - 0.0025 - (0.0040 + 0.003 * comb) * full), -line, 0.004);
    if (style === 'bun') { const c = noise(x * 60 + y * 90, z * 90, 7); return melt(d, ball(x, y, z, [0, 1.668, 0.098], [0.036, 0.034, 0.033]) - 0.006 * ridge(c), 0.008); }
    const strands = 0.005 * ridge(noise(Math.atan2(x, z - 0.08) * 3 + 9, y * 12, 5));
    return melt(d, Math.min(rod(x, y, z, [0, 1.640, 0.112], [0, 1.618, 0.074], 0.0135, 0.0200), melt(rod(x, y, z, [0, 1.618, 0.074], [0, 1.520, 0.058], 0.019, 0.0215, 1.15), rod(x, y, z, [0, 1.535, 0.056], [0, 1.425, 0.074], 0.0220, 0.0065, 1.15), 0.02)) - strands, 0.008);
  }
  // Under a cap only what sticks out below it.
  return -melt(-(capped ? Math.max(d, y - 1.634) : d), -line, 0.007);
};
/** Box that holds each style. */
export const HAIR_BOX = (style: Style): [Vec, Vec] => [[-0.125, style === 'long' ? 1.37 : style === 'tail' ? 1.40 : 1.49, style === 'tail' || style === 'bun' ? 0.02 : 0.055], [0.125, 1.77, 0.355]];

/** Which way the hair is combed at a place. */
function flow(style: Style, x: number, y: number, z: number): THREE.Vector3 {
  if (style === 'swept' && y > 1.665) return new THREE.Vector3(x > 0.034 ? 0.6 : -1, 0, 0.35);
  if (style === 'tail' || style === 'bun') return new THREE.Vector3(0, 1.64, 0.10).sub(new THREE.Vector3(x, y, z));
  const away = new THREE.Vector3(x, 0, z - 0.165).normalize(), down = style === 'crop' || style === 'fringe' ? 0.7 : 1.6;
  return away.setY(-down * S(1.72, 1.64, y) - 0.05);
}

/** Loose locks over a body of hair: narrow ribbons with pointed ends that break up its outline. */
export function locks(style: Style, f: Field, count: number, name: string = style): Shape {
  return ready(`locks ${name} ${count}`, () => weave(style, f, count));
}
/** Points in each lock. */
export const LOCK = 18;
function weave(style: Style, f: Field, count: number): Shape {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], e = 0.002, g = (p: THREE.Vector3) => new THREE.Vector3(f(p.x + e, p.y, p.z) - f(p.x - e, p.y, p.z), f(p.x, p.y + e, p.z) - f(p.x, p.y - e, p.z), f(p.x, p.y, p.z + e) - f(p.x, p.y, p.z - e)).normalize();
  const settle = (p: THREE.Vector3, up: number) => { let n = g(p); for (let k = 0; k < 2; k++) { p.addScaledVector(n, up - f(p.x, p.y, p.z)); n = g(p); } return n; };
  for (let i = 0; i < count; i++) {
    const r = (k: number) => noise(i * 7.31 + k * 13.7 + 0.5, k * 3.3 + 0.5, i * 0.77), rnd = (k: number) => { const v = Math.sin(i * 91.7 + k * 47.3) * 43758.5; return v - Math.floor(v); };
    const h = rnd(1) * 1.5 - 0.35, a = rnd(2) * Math.PI * 2, c = Math.sqrt(Math.max(0, 1 - h * h)), p = new THREE.Vector3(Math.sin(a) * c * 0.10, 1.625 + h * 0.10, 0.212 + Math.cos(a) * c * 0.12);
    settle(p, 0); let n = settle(p, 0); if (Math.abs(f(p.x, p.y, p.z)) > 0.003 || n.y < -0.5) continue;
    const long = { crop: 0.024, fringe: 0.018, swept: 0.045, bob: 0.075, long: 0.095, tail: 0.055, bun: 0.050, curls: 0.022 }[style] * (0.7 + 0.6 * rnd(3)), wide = (style === 'crop' || style === 'fringe' ? 0.0032 : 0.0048) * (0.7 + 0.7 * rnd(4)), N = 5, first = pos.length / 3, lift = (style === 'tail' || style === 'bun' ? 0.0015 : 0.0045) * (0.4 + rnd(5));
    let ok = true; const turn = (r(6) - 0.5) * 0.7;
    for (let k = 0; k <= N; k++) {
      const u = k / N, dir = flow(style, p.x, p.y, p.z); dir.addScaledVector(n, -dir.dot(n)); if (dir.lengthSq() < 1e-6) { ok = false; break; }
      dir.normalize().applyAxisAngle(n, turn * (1 - u)); const side = dir.clone().cross(n), w = wide * (0.45 + 0.9 * u) * (1 - u ** 3) + 0.0002;
      for (const q of [-1, 0, 1]) { const v = p.clone().addScaledVector(side, q * w).addScaledVector(n, (q ? -0.0008 : 0.0012) + lift * u * u); pos.push(v.x, v.y, v.z); const m = n.clone().addScaledVector(side, q * 0.5).normalize(); nor.push(m.x, m.y, m.z); }
      if (k < N) { p.addScaledVector(dir, long / N); n = settle(p, 0.0005); }
    }
    if (!ok) { pos.length = nor.length = first * 3; continue; }
    for (let k = 0; k < N; k++) for (const q of [0, 1]) { const o = first + k * 3 + q; idx.push(o, o + 1, o + 3, o + 1, o + 4, o + 3); }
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
  float hairline(float a) { return 1.668 - 0.026 * smoothstep(0.30, 0.85, a) - 0.055 * smoothstep(0.80, 1.03, a) + 0.022 * smoothstep(1.08, 1.22, a) - 0.034 * smoothstep(1.62, 1.85, a) - 0.050 * smoothstep(1.85, 2.5, a); }
  vec3 paintSkin(vec3 c, vec3 q, float near, out float bump) {
    float blot = n3(q * 38.0) * 0.6 + n3(q * 95.0) * 0.4, pore = n3(q * 900.0);
    bump = 0.00010 * pore;
    return c * mix(vec3(1.05, 0.975, 0.95), vec3(0.95, 1.0, 1.03), blot) * (0.95 + 0.10 * pore * near);
  }
  vec3 paintFace(vec3 c, vec3 f, vec3 hair, float beard, float soft, float age, float near, inout float bump) {
    float X = abs(f.x), front = smoothstep(0.255, 0.275, f.z);
    // Blood shows at the nose, the cheeks, the ears and round the eyes.
    float warm = smoothstep(0.024, 0.0, length(f - vec3(0.0, 1.560, 0.334))) * 0.55 + smoothstep(0.034, 0.0, length(vec3(X, f.yz) - vec3(0.042, 1.560, 0.292))) * (0.42 + 0.2 * soft) + smoothstep(0.071, 0.080, X) * 0.55 + 0.2 * smoothstep(0.02, 0.0, length(f - vec3(0.0, 1.502, 0.318)));
    c *= mix(vec3(1.0), vec3(1.07, 0.80, 0.75), clamp(warm, 0.0, 1.0));
    float u = X - 0.0315, v = f.y - 1.5876, open = 0.0047 * (1.0 - u * u / 0.00019044), eye = front * smoothstep(0.024, 0.012, abs(u));
    c *= 1.0 - eye * 0.13 * smoothstep(0.016, 0.004, abs(v)) * (1.0 - 0.4 * soft + 0.8 * age);
    // Lashes along the upper lid, a crease above it, a soft shade along the lower one.
    float up = v - open;
    c *= 1.0 - eye * smoothstep(0.0165, 0.0150, abs(u)) * (0.85 * smoothstep(0.0022, 0.0009, abs(up - 0.0006)) + 0.28 * smoothstep(0.0012, 0.0, abs(up - 0.0050)) + (0.25 + 0.15 * soft) * smoothstep(0.0016, 0.0, abs(v + open + 0.0006)));
    // Brows: thick by the nose, thin at the temple, made of hairs.
    float b = clamp((X - 0.0115) / 0.0385, 0.0, 1.0), mid = 1.6055 + 0.0062 * sin(b * 2.35) + 0.0015 * soft, thick = mix(0.0036, 0.0011, b * b) * mix(1.0, 0.68, soft), hairs = n3(vec3(f.x * 900.0 + f.y * 500.0, f.y * 260.0, 3.0));
    float brow = front * smoothstep(0.0, 0.05, b) * smoothstep(1.0, 0.94, b) * smoothstep(thick * 1.5, thick * 0.5, abs(f.y - mid) + 0.0012 * (hairs - 0.5) * near);
    c = mix(c, hair * 0.8, brow * (0.62 + 0.25 * hairs)); bump += 0.0005 * hairs * brow;
    // Lips.
    float w = X / 0.0238, hi = 1.5300 + 0.0066 * (1.0 - w * w) - 0.0014 * smoothstep(0.004, 0.0, X), lo = 1.5296 - 0.0076 * (1.0 - w * w), lips = front * smoothstep(1.0, 0.86, w) * smoothstep(-0.0009, 0.0007, min(hi - f.y, f.y - lo));
    c *= mix(vec3(1.0), mix(vec3(0.90, 0.70, 0.67), vec3(0.88, 0.58, 0.57), soft), lips * 0.85); c *= 1.0 - 0.45 * front * smoothstep(1.02, 0.9, w) * smoothstep(0.0011, 0.0003, abs(f.y - 1.5298));
    // Beard: chin, jaw and lip, ending in an uneven line on the cheek.
    float dots = n3(f * 1100.0), edge = 1.549 - 0.018 * smoothstep(0.020, 0.045, X) + 0.030 * smoothstep(0.050, 0.066, X), jaw = smoothstep(0.010, -0.009, f.y - edge - 0.005 * (n3(f * 260.0) - 0.5)) * smoothstep(1.482, 1.497, f.y + 0.25 * (0.30 - f.z)) * smoothstep(0.212, 0.242, f.z) * (1.0 - lips) * smoothstep(0.004, 0.009, length(vec2(X * 0.5, f.y - 1.5165)) + 0.004);
    c = mix(c, mix(c, hair, 0.75) * (0.75 + 0.5 * dots), jaw * clamp(beard * 1.15 - 0.25 * (1.0 - dots), 0.0, 1.0)); bump += 0.0006 * dots * jaw * beard;
    // Lines of age across the forehead, beside the eyes and from the nose to the mouth.
    if (age > 0.01) { float g = 0.5 + 0.5 * sin((f.y + 0.004 * sin(f.x * 60.0)) * 720.0); float lines = front * smoothstep(1.618, 1.626, f.y) * smoothstep(1.658, 1.650, f.y) * smoothstep(0.05, 0.035, X) * pow(g, 6.0) + front * smoothstep(0.0016, 0.0, abs((X - 0.0165) - (1.555 - f.y) * 0.62)) * smoothstep(1.558, 1.552, f.y) * smoothstep(1.524, 1.530, f.y);
      c *= 1.0 - 0.22 * age * lines; bump -= 0.0008 * age * lines; }
    return c;
  }
  /** How much of the skin is under hair cut to the usual line. */
  float scalp(vec3 f) { float a = atan(abs(f.x), f.z - 0.212), s = n3(vec3(f.x * 500.0, f.y * 60.0, f.z * 500.0)); return smoothstep(0.003, 0.012, f.y - hairline(a) - 0.008 * (s - 0.5)) * step(abs(f.x), 0.0795); }
`;

export const CREASE_GLSL = `
        // Wrinkles of cloth: soft ridges that bend and end.
        float crease(vec3 p) { vec3 w = p * 9.0 + 2.2 * vec3(n3(p * 7.0), n3(p * 7.0 + 9.0), n3(p * 7.0 + 21.0)); float a = 1.0 - abs(2.0 * n3(w * vec3(1.0, 1.9, 1.0)) - 1.0), b = 1.0 - abs(2.0 * n3(w * vec3(2.6, 3.4, 2.6) + 5.0) - 1.0); return a * a * 0.7 + b * b * 0.3; }`;

/** Light passes a little way through skin: the edge of a shadow on it is soft and red. Give `gSkin` 1 where that is so. */
export const SOFT_SKIN = (chunk: string) => chunk.replace('vec3 irradiance = dotNL * directLight.color;', `
	vec3 irradiance = dotNL * directLight.color;
	vec3 through = clamp( ( vec3( dot( geometryNormal, directLight.direction ) ) + vec3( 0.34, 0.13, 0.07 ) ) / vec3( 1.34, 1.13, 1.07 ), 0.0, 1.0 );
	reflectedLight.directDiffuse += gSkin * max( vec3( 0.0 ), pow( through, vec3( 1.5 ) ) - dotNL ) * directLight.color * BRDF_Lambert( material.diffuseColor );`);

/** Hair of someone whose shape is not painted by the material of person.ts. */
export function hairMaterial(colour: string) {
  const m = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.6 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP;\n${NOISE_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat a_ = atan(vP.x, vP.z - 0.165), strand = n3(vec3(a_ * 60.0, vP.y * 22.0, length(vP.xz) * 30.0)); diffuseColor.rgb *= 0.55 + 0.9 * strand; float gH = 0.0011 * strand;')
      .replace('#include <normal_fragment_maps>', BUMP('gH', '3.0', '9.0'));
  };
  m.customProgramCacheKey = () => 'hair'; return m;
}
