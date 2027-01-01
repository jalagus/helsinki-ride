// People off the bike: bodies sculpted upright, dressed, and joined into one mesh per person that a skeleton bends.
// Shapes are shared between people; builds, colours, patterns and hair tell them apart.
import { named } from '../draw/kinds';
import type { Parts } from '../world/parts';
import { share as shareShape } from '../world/shared';
import * as THREE from 'three';
import { BUMP } from '../world/surfaces';
import { EYE, EYE_R, CREASE_GLSL, FACE_GLSL, feature, type Features, HAIR_BOX, HAIR_LIGHT, hairField, headField, LOCK, locks, NOISE_GLSL, noise, ridge, S, SOFT_SKIN, type Style } from './head';
import { ball, melt, rod, sculpt, type Field, type Vec } from './sculpt';
import { armOf, legOf, soleOf, trunkOf as bareTrunk, upperOf as shoeOf } from './anatomy';
import { sole as bikeSole, upper as bikeUpper } from './body';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const arr = (v: THREE.Vector3): Vec => [v.x, v.y, v.z];
export const THIGH = 0.45, SHIN = 0.43, UPPER = 0.285, FORE = 0.265;

/** Where a hand holds the strap of a rucksack, on the left side. */
const GRIP: Vec = [0.112, 1.325, 0.140];
/** Joints of someone 1.79 m tall standing with their arms a little out, on their left side. A woman's shoulders are narrower. */
export function joints(f: number) {
  const go = (a: Vec, l: number, x: number, y: number, z: number): Vec => arr(V(x, y, z).normalize().multiplyScalar(l).add(V(...a)));
  const hip: Vec = [0.090, 0.966, 0], knee = go(hip, THIGH, 0.018 - 0.022 * f, -1, 0.012), ankle = go(knee, SHIN, 0.012, -1, -0.062);
  const shoulder: Vec = [0.176 - 0.025 * f, 1.418 - 0.004 * f, -0.018], elbow = go(shoulder, UPPER, 0.40, -0.9, -0.04), wrist = go(elbow, FORE, 0.33, -0.92, 0.12);
  return { grip: undefined as Vec | undefined, hip, knee, ankle, ball: [ankle[0] + 0.004, 0.014, ankle[2] + 0.135] as Vec, shoulder, elbow, wrist, waist: [0, 1.075, -0.004] as Vec, chest: [0, 1.215, -0.012] as Vec, neck: [0, 1.475, -0.026] as Vec, head: [0, 1.547, -0.008] as Vec };
}
export type Joints = ReturnType<typeof joints>;
/** From the head's own coordinates, those of the rider on the bike, to someone standing. */
export const HEAD_SHIFT = V(0, 0.068, -0.204);

/** Bones: the trunk from the hips up, then thigh, shin, foot and toes of each leg, then upper arm, forearm and hand of each arm; left first. */
export const PELVIS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4, LEGS = 5, ARMS = 13, BONES = 19;
/** What a vertex belongs to. The shader paints by it. */
const SKIN = 0, FACE = 1, EYES = 2, HAIR = 3, TOP = 4, UNDER = 5, BOTTOM = 6, SOCK = 7, SHOE = 8, SOLE = 9, BAG = 10, CAP = 11, HAND = 12;

type Row = [y: number, wide: number, deep: number, z: number];
/** Cross sections from the bottom up, smoothly joined: distance from a rounded tube of changing size. */
function tube(rows: Row[]): Field {
  const lo = rows[0][0], hi = rows[rows.length - 1][0], N = 256, t = [1, 2, 3].map((c) => Float32Array.from({ length: N + 1 }, (_, i) => {
    const y = lo + ((hi - lo) * i) / N; let k = 0; while (k < rows.length - 2 && rows[k + 1][0] < y) k++;
    const at = (q: number) => rows[Math.max(0, Math.min(rows.length - 1, q))], a = at(k), b = at(k + 1), h = b[0] - a[0], u = (y - a[0]) / h, slope = (p: Row, q: Row) => (q[0] === p[0] ? 0 : (q[c] - p[c]) / (q[0] - p[0]));
    const m = (slope(at(k - 1), a) + slope(a, b)) / 2 * h, n = (slope(a, b) + slope(b, at(k + 2))) / 2 * h;
    return a[c] * (1 + 2 * u) * (1 - u) ** 2 + m * u * (1 - u) ** 2 + b[c] * u * u * (3 - 2 * u) + n * u * u * (u - 1);
  }));
  return (x, y, z) => {
    const f = Math.max(0, Math.min(N - 0.001, ((y - lo) / (hi - lo)) * N)), i = f | 0, k = f - i, a = t[0][i] + (t[0][i + 1] - t[0][i]) * k, b = t[1][i] + (t[1][i + 1] - t[1][i]) * k, c = t[2][i] + (t[2][i + 1] - t[2][i]) * k;
    const u = x / a, v = (z - c) / b, s = u * u + v * v, q = s > 1e-9 ? Math.sqrt(s) * (1 - (0.34 * u * u * v * v) / (s * s)) : 0, g = Math.sqrt((u / a) ** 2 + (v / b) ** 2);
    return Math.max(q > 1e-6 ? (q * (q - 1)) / g : -Math.min(a, b), y - hi - 0.03, lo - 0.03 - y);
  };
}

/** Folds that run out from a point where cloth is pulled, stronger near it. */
const fan = (u: number, v: number, seed: number, many: number, far: number) => { const r = Math.sqrt(u * u + v * v); return ridge(noise(Math.atan2(v, u) * many + seed, r * 9, seed)) * Math.exp(-r / far) * S(0.004, 0.05, r); };
const mid = (a: Vec, b: Vec, t: number, o: Vec = [0, 0, 0]): Vec => [a[0] + (b[0] - a[0]) * t + o[0], a[1] + (b[1] - a[1]) * t + o[1], a[2] + (b[2] - a[2]) * t + o[2]];
/** Place along a line from a to b: 0 to 1. */
const share = (x: number, y: number, z: number, a: Vec, b: Vec) => { const u = b[0] - a[0], v = b[1] - a[1], w = b[2] - a[2]; return ((x - a[0]) * u + (y - a[1]) * v + (z - a[2]) * w) / (u * u + v * v + w * w); };
const cut = (a: number, b: number, k = 0.006) => -melt(-a, -b, k);

const armField = (j: Joints, f: number): Field => armOf(j.shoulder, j.elbow, j.wrist, f);
const legField = (j: Joints, f: number): Field => legOf(j.hip, j.knee, j.ankle, f);
const throat = (f: number): Field => (x, y, z) => {
  const X = Math.abs(x), k = 1 - 0.17 * f;
  let d = rod(x, y, z, [0, 1.42, -0.040], [0, 1.585, -0.006], 0.058 * k, 0.051 * k, 1.04);
  d = melt(d, rod(X, y, z, [0.016, 1.452, 0.012], [0.050 * k, 1.590, -0.018], 0.012, 0.013), 0.025); // from the breastbone to behind the ear
  d = melt(d, rod(X, y, z, [0.02, 1.47, -0.050], [0.120 - 0.025 * f, 1.425, -0.032], 0.036 - 0.003 * f, 0.028 - 0.005 * f), 0.05);
  return f > 0.5 ? d : melt(d, ball(x, y, z, [0, 1.512, 0.034], [0.007, 0.011, 0.008]), 0.02);
};

/** Relaxed left hand hanging from a wrist at the origin, palm towards the leg, thumb ahead. */
const handOf = (curl: number): Field => (x, y, z) => {
  let d = rod(x, y, z, [0, 0.03, 0], [0, -0.018, 0], 0.0215, 0.0215);
  d = melt(d, rod(x, y, z, [0.001, -0.022, 0.014], [0.002, -0.082, 0.024], 0.0155, 0.0125), 0.02);
  d = melt(d, rod(x, y, z, [0.001, -0.022, -0.010], [0.002, -0.078, -0.022], 0.0150, 0.0115), 0.02);
  d = melt(d, rod(x, y, z, [0.001, -0.03, 0.002], [0.003, -0.084, 0.002], 0.0150, 0.0130), 0.02);
  d = melt(d, ball(x, y, z, [-0.010, -0.040, 0.020], [0.012, 0.028, 0.014]), 0.012); // ball of the thumb
  // Fingers curl a little more from the first to the last.
  for (let i = 0; i < 4; i++) {
    const z0 = 0.0255 - i * 0.0163, y0 = -0.086 + [0.002, -0.002, 0.001, 0.008][i], l = [0.96, 1.07, 1.0, 0.80][i], c = 0.16 + i * 0.07 * (1 - curl) + 0.60 * curl, r = [0.0086, 0.0088, 0.0084, 0.0073][i], lean = (1.5 - i) * 0.012;
    let p: Vec = [0.002, y0, z0], a = c; for (let k = 0; k < 3; k++) { const s = [0.040, 0.025, 0.020][k] * l, q: Vec = [p[0] - Math.sin(a) * s, p[1] - Math.cos(a) * s, p[2] + lean * s]; d = melt(d, rod(x, y, z, p, q, r * (1 - k * 0.08), r * (0.93 - k * 0.09)), k ? 0.002 : 0.006); p = q; a += (0.30 + i * 0.07) * (1 - curl) + 1.25 * curl; }
  }
  d = melt(d, rod(x, y, z, [-0.008, -0.030, 0.024], [-0.017, -0.064, 0.038], 0.0125, 0.0100), 0.012);
  return melt(d, rod(x, y, z, [-0.017, -0.064, 0.038], [-0.025, -0.092, 0.036], 0.0098, 0.0078), 0.004);
};

const upperShoe = shoeOf(false), sole = soleOf(false);

export type Top = 'tee' | 'shirt' | 'jacket' | 'blouse' | 'coat' | 'kit' | 'hoodie';
export type Bottom = 'jeans' | 'chinos' | 'shorts' | 'slim' | 'skirt' | 'bibs';

/** Sleeve: how far down the arm (1 at the elbow, 2 at the wrist), and its half width at the shoulder, elbow and end. */
const CUT: Record<Top, { rows: Row[]; sleeve: number; r: [number, number, number]; hem: number; collar: number; fold: number }> = {
  tee: { rows: [[0.89, 0.186, 0.129, 0.000], [0.96, 0.186, 0.130, -0.002], [1.05, 0.180, 0.124, 0.002], [1.15, 0.177, 0.124, 0.005], [1.26, 0.182, 0.128, 0.004], [1.34, 0.182, 0.124, -0.004], [1.41, 0.158, 0.103, -0.014], [1.46, 0.100, 0.080, -0.026], [1.50, 0.066, 0.063, -0.028]], sleeve: 0.72, r: [0.063, 0.062, 0.060], hem: 0.905, collar: 1.482, fold: 1 },
  hoodie: { rows: [[0.90, 0.172, 0.122, -0.002], [0.945, 0.178, 0.128, -0.002], [0.99, 0.196, 0.142, 0.002], [1.08, 0.196, 0.142, 0.006], [1.18, 0.192, 0.140, 0.006], [1.28, 0.192, 0.138, 0.002], [1.36, 0.186, 0.130, -0.008], [1.42, 0.158, 0.110, -0.018], [1.47, 0.100, 0.092, -0.026], [1.52, 0.068, 0.066, -0.024]], sleeve: 1.95, r: [0.072, 0.060, 0.044], hem: 0.915, collar: 1.500, fold: 1.25 },
  jacket: { rows: [[0.90, 0.186, 0.134, -0.002], [0.98, 0.192, 0.138, 0.000], [1.08, 0.190, 0.136, 0.004], [1.18, 0.190, 0.136, 0.006], [1.28, 0.192, 0.137, 0.002], [1.36, 0.188, 0.128, -0.008], [1.42, 0.158, 0.106, -0.018], [1.465, 0.096, 0.086, -0.026], [1.54, 0.078, 0.076, -0.022]], sleeve: 1.97, r: [0.070, 0.058, 0.043], hem: 0.890, collar: 1.532, fold: 0.8 },
  shirt: { rows: [[0.87, 0.186, 0.128, 0.000], [0.96, 0.184, 0.128, -0.002], [1.06, 0.178, 0.124, 0.002], [1.16, 0.177, 0.124, 0.005], [1.26, 0.182, 0.128, 0.004], [1.34, 0.182, 0.123, -0.004], [1.41, 0.156, 0.102, -0.014], [1.46, 0.096, 0.080, -0.026], [1.52, 0.069, 0.066, -0.024]], sleeve: 1.30, r: [0.062, 0.053, 0.052], hem: 0.885, collar: 1.512, fold: 1.1 },
  blouse: { rows: [[0.90, 0.184, 0.130, -0.008], [0.96, 0.182, 0.128, -0.008], [1.04, 0.166, 0.114, 0.000], [1.12, 0.151, 0.107, 0.004], [1.20, 0.153, 0.112, 0.008], [1.28, 0.160, 0.123, 0.010], [1.34, 0.156, 0.117, -0.002], [1.40, 0.140, 0.104, -0.021], [1.45, 0.093, 0.084, -0.034], [1.49, 0.058, 0.057, -0.033]], sleeve: 0.66, r: [0.054, 0.054, 0.054], hem: 0.915, collar: 1.474, fold: 0.9 },
  coat: { rows: [[0.60, 0.232, 0.172, -0.004], [0.74, 0.218, 0.162, -0.006], [0.88, 0.202, 0.150, -0.008], [0.98, 0.186, 0.138, -0.006], [1.06, 0.166, 0.120, 0.000], [1.12, 0.161, 0.116, 0.004], [1.20, 0.166, 0.122, 0.008], [1.28, 0.170, 0.130, 0.008], [1.35, 0.164, 0.120, -0.004], [1.41, 0.140, 0.098, -0.016], [1.455, 0.090, 0.080, -0.026], [1.54, 0.072, 0.070, -0.022]], sleeve: 1.96, r: [0.062, 0.050, 0.039], hem: 0.625, collar: 1.530, fold: 0.7 },
  kit: { rows: [[0.90, 0.172, 0.120, -0.006], [0.98, 0.171, 0.119, -0.006], [1.06, 0.158, 0.110, 0.002], [1.14, 0.156, 0.110, 0.006], [1.24, 0.168, 0.117, 0.004], [1.33, 0.170, 0.119, -0.006], [1.40, 0.150, 0.106, -0.022], [1.45, 0.098, 0.086, -0.036], [1.52, 0.068, 0.068, -0.030]], sleeve: 0.66, r: [0.052, 0.050, 0.046], hem: 0.966, collar: 1.512, fold: 0.6 },
};

/** A top without its folds, as the trunk and the sleeve apart. Beyond the armpit the cloth is split where the two are equally near, or a raised arm pulls out a wing; `SPLIT` is where on the upper arm that begins. */
const SPLIT = (t: number) => S(0.12, 0.32, t);
function halves(kind: Top, j: Joints): { trunk: Field; sleeve: Field } {
  const c = CUT[kind], kit = kind === 'kit', bare = bareTrunk(j.shoulder), arm = armField(j, 0), neck = throat(0), tee = tube(c.rows), A = j.shoulder, E = j.elbow, W = j.wrist, [r0, r1, r2] = c.r, wear = kind === 'coat' || kind === 'blouse', inner = mid(A, E, 0.45), cuff = mid(E, W, c.sleeve - 1);
  return {
    trunk: (x, y, z) => {
      const X = Math.abs(x); if (kit) { const d = bare(x, y, z) - 0.0045 - 0.004 * S(1.16, 1.00, y) - 0.0025 * S(1.00, 0.95, y); return y > 1.4 ? melt(d, neck(x, y, z) - 0.0050, 0.012) : d; }
      let d = tee(x, y, z);
      // From the neck the muscle falls to the tip of the shoulder.
      if (y > 1.2) d = melt(d, rod(X, y, z, [0.030, 1.440, -0.030], [A[0] - 0.008, A[1] - 0.020, A[2]], (kind === 'blouse' ? 0.050 : 0.045) + 0.005 * c.fold, r0 - (r0 > 0.06 ? 0.026 : 0.015)), 0.030);
      return wear ? melt(d, ball(X, y, z, [0.070, 1.285, 0.092], [0.060, 0.062, 0.050]), 0.05) : d;
    },
    sleeve: (x, y, z) => {
      const X = Math.abs(x), s = kit ? arm(X, y, z) - 0.0035 - 0.002 * S(0.3, 0.7, share(X, y, z, A, E)) : melt(rod(X, y, z, [A[0] - 0.002, A[1] - 0.014, A[2]], inner, r0 - 0.026, r0 - 0.007), rod(X, y, z, inner, E, r0 - 0.006, r1), 0.01);
      return c.sleeve > 1 ? melt(s, rod(X, y, z, E, cuff, r1, r2), 0.02) : s;
    },
  };
}
/** `far` is for the coarse shape: openings are closed there, since cloth thinner than its cells comes out in rags. */
const topField = (kind: Top, j: Joints, far_ = false): Field => {
  const c = CUT[kind], kit = kind === 'kit', { trunk, sleeve } = halves(kind, j), A = j.shoulder, E = j.elbow, W = j.wrist, [, r1, r2] = c.r, end = c.sleeve;
  const rim = c.rows[c.rows.length - 1][1], stiff = kind === 'jacket' || kind === 'coat' || kind === 'shirt', in0 = end > 1 ? mid(E, W, end - 1.14) : mid(A, E, end - 0.13), in1 = end > 1 ? mid(E, W, end - 0.8) : mid(A, E, end + 0.2);
  return (x, y, z) => {
    const X = Math.abs(x), side = x > 0 ? 1.7 : 5.3, plain_ = trunk(x, y, z); let d = plain_, apart = -1;
    const t = share(X, y, z, A, E), u = share(X, y, z, E, W), far = X > 0.12 && y < 1.52;
    if (far) {
      let s = sleeve(x, y, z); apart = SPLIT(t) * 0.066 - 0.05 - Math.abs(plain_ - s);
      // Folds and openings only matter near the surface.
      if (Math.abs(s) < 0.035) {
      // Cloth gathers on the inside of the elbow and slides down to the wrist.
      if (end > 1) s -= c.fold * (0.0100 * ridge(noise((t < 1 ? t : 1 + u) * 17 + 3 * noise(X * 30, y * 9, z * 30) + side, z * 16, side)) * (0.25 + Math.exp(-(((t < 1 ? t - 1 : u) / 0.28) ** 2)) + 0.8 * S(0.5, 1, u)) - 0.004);
      s -= c.fold * 0.0060 * ridge(noise(t * 6 + z * 26, z * 22 + side, X * 10)) * S(1.1, 0.4, t) * S(0.1, 0.35, t);
      s = cut(s, end > 1 ? (u - (end - 1)) * 0.265 : (t - end) * 0.285, 0.005);
      if (!far_ && !kit) s = Math.max(s, -(end > 1 ? rod(X, y, z, in0, in1, r2 - 0.012, r2 - 0.011) : rod(X, y, z, in0, in1, r1 - 0.013, r1 - 0.011)));
      } else s = Math.max(s, end > 1 ? (u - (end - 1)) * 0.265 : (t - end) * 0.285);
      d = Math.max(melt(d, s, (kit ? 0.032 : 0.028) * (1 - 0.85 * SPLIT(t))), apart);
    }
    // The hood lies on the back, well outside the trunk.
    const hood = kind === 'hoodie' && z < 0.03 && y > 1.36 ? cut(ball(x, y, z, [0, 1.452, -0.108], [0.115, 0.078, 0.060]) - 0.006 * ridge(noise(x * 14, y * 30, 3)), -ball(x, y, z, [0, 1.538, -0.045], [0.070, 0.070, 0.070]), 0.018) : 1;
    if (Math.min(d, hood) > 0.045 || d < -0.045) return Math.max(Math.min(d, hood), c.hem - y);
    // Pulled from the armpits, hanging from the chest, gathered at the waist, wavy at the hem.
    const low = S(1.30, 1.00, y), a = Math.atan2(x, z), body = Math.min(1, S(1.0, 0.55, t) + S(0.21, 0.17, X));
    if (body) {
      d -= body * c.fold * (0.0160 * fan(X - 0.165, y - 1.35, side + (z > 0 ? 0 : 9), 3.4, 0.17) + 0.0090 * ridge(noise(a * 2.6 + 11, y * 6 + X * 6, 2 + side)) * low * (kind === 'coat' ? 0.4 : 1) + 0.0060 * ridge(noise(a * 1.2 + 4, y * 26 + 3 * noise(a * 2, 1, 1), 5)) * Math.exp(-(((y - 1.04) / 0.075) ** 2)) - 0.005 * low);
      if (kind === 'coat') d -= body * 0.012 * S(1.0, 0.7, y) * (ridge(noise(a * 2.4 + 5, y * 1.2, 8)) - 0.4);
      else if (c.fold > 0.5) d -= body * 0.0022 * S(1.02, 0.92, y) * Math.sin(a * 6 + 2 * Math.sin(a * 2 + 1));
    }
    if (kind === 'hoodie') { // ribbed cuffs and waist, a pocket in front, and the hood
      d += 0.0014 * S(0.955, 0.945, y) * (Math.sin(a * 110) > 0 ? 1 : 0);
      d -= 0.007 * S(1.135, 1.128, y) * S(0.962, 0.969, y) * S(0.130 - 0.35 * Math.max(0, y - 1.06), 0.124 - 0.35 * Math.max(0, y - 1.06), X) * (z > 0 ? 1 : 0);
      d = melt(d, hood, 0.016);
    }
    // Neck opening: a collar that stands up, or a round neck cut lower in front.
    if (z < 0 && kind !== 'coat') d -= (kit ? 0 : 0.018) * S(1.06, 0.95, y) * S(0, -0.06, z);
    const up = y - c.collar - (z + 0.02) * (kind === 'blouse' ? -0.46 : kind === 'jacket' || kind === 'coat' ? -0.32 : kit ? -0.25 : -0.42);
    d = cut(d, up, 0.004);
    if (stiff && !far_) d = Math.max(d, -Math.max(rod(x, y, z, [0, 1.42, -0.036], [0, 1.585, -0.006], rim - 0.013, rim - 0.013, 1.02), 1.450 - y));
    if (kind === 'tee' || kind === 'blouse' || kind === 'hoodie') d -= 0.0018 * S(-0.020, -0.017, up) * S(0.095, 0.085, X); // ribbing
    if (kind === 'jacket' || kind === 'coat' || kind === 'shirt') {
      const front = z > 0 ? 1 : 0; d -= (kind === 'shirt' ? 0.0016 : 0.0030) * front * S(0.021, 0.018, Math.abs(x - 0.004)) * S(1.50, 1.47, y);
      if (kind !== 'shirt') d -= 0.0022 * front * S(0.0025, 0.0010, Math.abs(Math.abs((X - 0.105) * 0.9 + (y - 1.03) * 0.35) - 0.0)) * S(0.075, 0.07, Math.abs(y - 1.04)); // pockets
      else d = melt(d, cut(cut(ball(X, y, z, [0.048, 1.478, 0.020], [0.036, 0.030, 0.034]), y - 1.500 + 0.2 * X), 1.452 + 0.5 * X - 0.02 - y, 0.004), 0.004);
    }
    if (kind === 'jacket') d -= 0.004 * S(0.935, 0.925, y);
    if (kind === 'coat') d -= 0.0045 * S(0.021, 0.017, Math.abs(y - 1.095 + 0.006 * Math.sin(a * 2))); // belt
    if (kind === 'kit' && z < 0 && y < 1.13) d -= 0.0050 * S(0.124, 0.100, X) * S(1.112, 1.108, y) * (1 - 0.8 * Math.exp(-(((X - 0.037) / 0.003) ** 2)));
    d = cut(d, c.hem + (kind === 'shirt' ? 0.018 * S(0.10, 0.19, X) : kit ? 0.016 * S(-0.06, 0.09, z) : 0) - y, 0.005);
    if (kind === 'coat' && !far_) d = Math.max(d, -Math.max(trunk(x, y, z) + 0.014, y - 0.74));
    return Math.max(d, apart); // the folds may not close it again
  };
};

const PANTS: Record<Bottom, { rows: Row[]; r: [number, number, number]; end: number; fold: number }> = {
  jeans: { rows: [[0.80, 0.174, 0.112, -0.010], [0.90, 0.178, 0.120, -0.014], [0.98, 0.172, 0.116, -0.008], [1.06, 0.160, 0.108, 0.000]], r: [0.086, 0.066, 0.063], end: 1.09, fold: 1 },
  chinos: { rows: [[0.80, 0.176, 0.114, -0.010], [0.90, 0.180, 0.122, -0.014], [0.98, 0.173, 0.117, -0.008], [1.06, 0.161, 0.109, 0.000]], r: [0.088, 0.068, 0.058], end: 1.07, fold: 0.8 },
  shorts: { rows: [[0.80, 0.180, 0.118, -0.008], [0.90, 0.182, 0.124, -0.012], [0.98, 0.173, 0.117, -0.008], [1.06, 0.160, 0.108, 0.000]], r: [0.090, 0.081, 0.08], end: -0.10, fold: 1.1 },
  slim: { rows: [[0.80, 0.170, 0.108, -0.014], [0.90, 0.176, 0.121, -0.018], [0.98, 0.166, 0.112, -0.010], [1.06, 0.146, 0.100, 0.000]], r: [0.083, 0.055, 0.043], end: 0.965, fold: 0.5 },
  skirt: { rows: [[0.50, 0.228, 0.186, 0.004], [0.64, 0.212, 0.168, 0.000], [0.80, 0.192, 0.142, -0.006], [0.90, 0.180, 0.129, -0.012], [0.98, 0.166, 0.114, -0.008], [1.07, 0.143, 0.101, 0.000]], r: [0.05, 0.05, 0.05], end: -0.2, fold: 1 },
  bibs: { rows: [[0.80, 0.170, 0.107, -0.010], [0.90, 0.173, 0.117, -0.016], [0.98, 0.166, 0.112, -0.008], [1.06, 0.152, 0.104, 0.000]], r: [0.083, 0.060, 0.05], end: -0.22, fold: 0.25 },
};
const pantsField = (kind: Bottom, j: Joints, far = false): Field => {
  const c = PANTS[kind], body = bareTrunk(j.shoulder), leg = legField(j, 0), trunk = tube(c.rows), H = j.hip, K = j.knee, A = j.ankle, [r0, r1, r2] = c.r, tight = kind === 'bibs', seam = 0.03;
  const h0 = mid(H, K, 0.08, [0.004, 0, -0.004]), h1 = mid(H, K, 1, [0, 0, 0.004]), k0 = mid(K, A, 0, [0, 0, 0.002]), k1 = mid(K, A, 1.12, [0, 0, 0.004]), in0 = c.end > 0 ? mid(K, A, c.end - 0.09) : mid(H, K, 1 + c.end - 0.09), in1 = c.end > 0 ? mid(K, A, c.end + 0.2) : mid(H, K, 1 + c.end + 0.2);
  return (x, y, z) => {
    const X = Math.abs(x), side = x > 0 ? 2.3 : 7.9, a = Math.atan2(x, z);
    if (kind === 'skirt') {
      const pleat = S(1.0, 0.62, y) * (0.016 * (ridge(noise(a * 2.6 + 3, y * 1.5, 4)) - 0.45) + 0.006 * Math.sin(a * 13 + 2 * Math.sin(a * 3))), s = trunk(x, y, z) - pleat;
      return Math.max(cut(cut(s, y - 1.055), 0.515 + 0.008 * Math.sin(a * 3 + 1) - y, 0.007), far ? -1 : -Math.max(s + 0.014, y - 0.60));
    }
    const t = share(X, y, z, H, K), u = share(X, y, z, K, A);
    if (tight) {
      // Tight shorts are the body itself: seat and thighs are one surface, with a crease where they meet that only bending deepens.
      let d = melt(cut(body(x, y, z), 0.845 - y, 0.03), Math.max(leg(X, y, z), y - 0.965), 0.006 + 0.064 * S(0.935, 0.850, y)) - 0.0028; if (d > 0.03 || d < -0.03) return Math.max(d, y - 1.045, (t - 1 - c.end) * THIGH);
      d += -0.0022 * S(1 + c.end - 0.075, 1 + c.end - 0.068, t) + 0.006 * S(0.930, 0.985, y); // gripper at the hem; the top runs in under the jersey
      return cut(cut(d, y - 1.045), (t - 1 - c.end) * THIGH, 0.004);
    }
    // Trousers hang from the seat.
    let d = Math.max(trunk(x, y, z), 0.862 - y);
    d = melt(d, ball(X, y, z, [0.072, 0.930, -0.066], [0.080, 0.082, 0.066]), 0.035);
    let l = rod(X, y, z, h0, h1, r0, r1);
    l = melt(l, rod(X, y, z, k0, k1, r1, r2), 0.025);
    const plain_ = melt(d, l, seam); if (plain_ > 0.045 || plain_ < -0.045) return Math.max(plain_, y - 1.045, c.end > 0 ? (u - c.end) * SHIN : (t - 1 - c.end) * THIGH);
    // Tucked in under whatever hangs over it.
    d += 0.020 * S(0.840, 0.920, y);
    // Creases behind the knee, across the front of the hip, and stacked over the shoe.
    const knee = Math.exp(-(((t < 1 ? t - 1 : u) / 0.2) ** 2)), way = t < 1 ? t : 1 + u;
    l -= c.fold * (0.0095 * ridge(noise(way * 15 + 2.5 * noise(X * 22, z * 22, side), Math.atan2(z, X - 0.1) * 0.9, side)) * (0.16 + knee * (z < K[2] ? 1 : 0.45) + (c.end > 0.9 ? 0.9 * S(0.72, 1, u) : 0)) + 0.0045 * ridge(noise(Math.atan2(X - K[0], z) * 2 + side, way * 3, 6)) - 0.0035);
    d = melt(d, l, seam);
    d -= c.fold * (0.0110 * fan(X - 0.012, y - 0.868, side + (z > 0 ? 0 : 5), 3.0, 0.13) * (z > 0 ? 1 : 0.7));
    if (kind === 'jeans' || kind === 'chinos' || kind === 'shorts') d -= 0.0016 * (z < 0 ? S(0.005, 0.002, Math.max(Math.abs(X - 0.078) - 0.052, Math.abs(y - 0.935) - 0.062)) : S(0.003, 0.001, Math.abs((X - 0.128) * 0.8 + (y - 0.985) * 0.6)) * (y > 0.94 ? 1 : 0)); // pockets
    d = cut(d, y - 1.045);
    d = c.end > 0 ? cut(d, (u - c.end) * SHIN, 0.007) : cut(d, (t - 1 - c.end) * THIGH, 0.007);
    const hole = c.end > 0 ? rod(X, y, z, in0, in1, r2 - 0.012, r2 - 0.011) : rod(X, y, z, in0, in1, r1 + (r0 - r1) * -c.end - 0.013, r1 + (r0 - r1) * -c.end - 0.011);
    return far ? d : Math.max(d, -hole);
  };
};

/** Points of a strap laid on what is worn beneath it. */
export const laid = (p: Vec[], on: Field, over: number): Vec[] => p.flatMap((a, i) => (i ? [mid(p[i - 1], a, 0.5), a] : [a])).map((q) => {
  let [x, y, z] = q; const e = 0.004;
  for (let k = 0; k < 5; k++) { const g = V(on(x + e, y, z) - on(x - e, y, z), on(x, y + e, z) - on(x, y - e, z), on(x, y, z + e) - on(x, y, z - e)).normalize(), d = Math.max(-0.03, Math.min(0.03, over - on(x, y, z))); x += g.x * d; y += g.y * d; z += g.z * d; }
  return [x, y, z];
});
const packField = (on: Field, far = false): Field => { const thick = far ? 1.45 : 1; const p = laid([[0.080, 1.375, -0.150], [0.090, 1.480, -0.050], [0.100, 1.420, 0.075], [0.115, 1.310, 0.142], [0.145, 1.200, 0.125], [0.185, 1.110, 0.020], [0.150, 1.060, -0.140]], on, 0.006); return (x, y, z) => {
  const X = Math.abs(x); let d = melt(ball(x, y, z, [0, 1.19, -0.215], [0.150, 0.215, 0.088]), rod(x, y, z, [0, 1.06, -0.205], [0, 1.30, -0.200], 0.078, 0.070, 1.75), 0.05);
  d = melt(d, rod(x, y, z, [0, 1.06, -0.262], [0, 1.15, -0.268], 0.036, 0.040, 2.5), 0.02) - 0.004 * ridge(noise(x * 11, y * 9, 3)); d -= 0.002 * S(0.003, 0.001, Math.abs(y - 1.205 - 0.25 * X * X * 10)); d = Math.max(d, 0.958 - y);
  // Straps over the shoulders and back under the arms.
  let s = 1;
  for (let i = 1; i < p.length; i++) s = Math.min(s, rod(X, y, z, p[i - 1], p[i], (i < 8 ? 0.0110 : 0.008) * thick, (i < 7 ? 0.0110 : 0.008) * thick, 1.7));
  return Math.min(d, s);
}; };
const toteField = (on: Field, far = false): Field => { const thick = far ? 0.0155 : 0.0095; const up = [-1, 1].map((s) => laid([[0.258, 1.02, s * 0.085 - 0.01], [0.215, 1.20, s * 0.075 - 0.01], [0.175, 1.38, s * 0.055 - 0.016], [0.145, 1.47, -0.018 + s * 0.012]], (x, y, z) => Math.min(0.02, on(x, y, z)), 0.009).map((v, i): Vec => (i ? v : [0.258, 1.02, s * 0.085 - 0.01]))); return (x, y, z) => {
  const sag = 0.012 * ridge(noise(z * 12, y * 8, 2)); let d = cut(ball(x, y, z, [0.262, 0.93, -0.010], [0.048, 0.21, 0.200]) - sag, y - 1.03 - 0.10 * z * z * 8, 0.01);
  for (const p of up) for (let i = 1; i < p.length; i++) d = Math.min(d, rod(x, y, z, p[i - 1], p[i], thick, thick));
  return d;
}; };
const capField: Field = (x, y, z) => {
  let d = Math.max(ball(x, y, z, [0, 1.624, 0.220], [0.0865, 0.100, 0.1105]) - 0.0010 * S(0.0022, 0.0006, Math.abs(x)), 1.630 - 0.05 * (z - 0.22) - y); const bend = y + 5 * x * x * 0.6;
  d = melt(d, Math.max(ball(x, bend, z, [0, 1.640, 0.335], [0.074, 0.0085, 0.092]), 0.29 - z), 0.006); return melt(d, ball(x, y, z, [0, 1.725, 0.218], [0.008, 0.005, 0.008]), 0.003);
};

/** What someone looks like. */
export interface Look {
  /** 0 a man, 1 a woman. */
  f: 0 | 1; top: Top; bottom: Bottom; style: Style | null; extra?: 'pack' | 'tote'; /** The hand that holds a strap of the rucksack. */ hold?: 'left' | 'right'; cap?: boolean; /** Hair pressed under something that is put on the head. */ helmet?: boolean; gloves?: boolean;
  skin: string; hair: string; eyes: string; topColour: string; second: string; bottomColour: string; shoe: string; soleColour?: string; bag?: string; capColour?: string; sock?: string;
  /** 0 plain, 1 stripes across, 2 checks, 3 a print on the chest, 4 the rider's kit. */
  pattern?: number; beard?: number; age?: number; face?: Features;
  /** Height, breadth of the trunk, and thickness of the limbs, 1 being usual. */
  tall?: number; stout?: number; limb?: number;
}

interface Piece { pos: ArrayLike<number>; nor: ArrayLike<number>; idx: ArrayLike<number>; skin: Uint16Array; weight: Float32Array; part: Float32Array }
const LR = (x: number) => (x > 0 ? 0 : 1);
/** Shapes are kept, so that people who wear the same share the work. */
const kept = new Map<string, Piece[]>();
/** Forget them, once everyone is dressed: the next game takes its shapes from a stock of its own. */
export function undress() { kept.clear(); dressed.clear(); }
/** Everyone's finished shape, by look and fineness: the same people walk everywhere. */
const dressed = new Map<Look, Map<number, THREE.BufferGeometry>>();
const finished = (l: Look, coarse: number) => shareShape(join(pieces(l, coarse), l.face));
function shapeOf(l: Look, coarse: number) { let d = dressed.get(l); if (!d) dressed.set(l, (d = new Map())); let g = d.get(coarse); if (!g) d.set(coarse, (g = finished(l, coarse))); return g; }

type Shares = [bone: number, share: number][];
/** What moves with what: `of` picks the bones for a point of one kind of piece, and `t` goes to the shader. */
function piece(g: { pos: ArrayLike<number>; nor: ArrayLike<number>; idx: ArrayLike<number> }, part: number, of: (x: number, y: number, z: number, i: number) => Shares, t: (x: number, y: number, z: number, i: number) => number = () => 0): Piece {
  const n = g.pos.length / 3, skin = new Uint16Array(n * 4), weight = new Float32Array(n * 4), p = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = g.pos[i * 3], y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2], l = of(x, y, z, i).filter((q) => q[1] > 0.002).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = l.reduce((a, q) => a + q[1], 0);
    l.forEach(([b, w], k) => { skin[i * 4 + k] = b; weight[i * 4 + k] = w / sum; });
    p[i * 2] = part; p[i * 2 + 1] = t(x, y, z, i);
  }
  return { ...g, skin, weight, part: p };
}
const plain = (g: THREE.BufferGeometry, move = V(0, 0, 0)) => { const pos = g.attributes.position.array as Float32Array; if (move.lengthSq()) for (let i = 0; i < pos.length; i += 3) { pos[i] += move.x; pos[i + 1] += move.y; pos[i + 2] += move.z; } return { pos, nor: g.attributes.normal.array, idx: g.index!.array }; };
/** The same on the other side. */
const mirrored = (g: ReturnType<typeof plain>) => { const pos = Float32Array.from(g.pos), nor = Float32Array.from(g.nor), idx = Uint32Array.from(g.idx); for (let i = 0; i < pos.length; i += 3) { pos[i] *= -1; nor[i] *= -1; } for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; return { pos, nor, idx }; };

/** Bones of the trunk by height. */
const trunkOf = (y: number): Shares => { const s = S(0.99, 1.13, y), c = S(1.13, 1.30, y), n = S(1.455, 1.505, y), h = S(1.512, 1.582, y); return [[PELVIS, 1 - s], [SPINE, s * (1 - c)], [CHEST, c * (1 - n)], [NECK, n * (1 - h)], [HEAD, h]]; };
/** Bones of what hangs from the hips; `loose` for skirts and coats, that go with both legs at once. */
function lowerOf(j: Joints, loose: boolean, worn = false, follow = 1, tight = false) {
  return (x: number, y: number, z: number): Shares => {
    const thigh = (tight ? S(0.985, 0.800, y + 0.10 * Math.max(0, z)) : S(1.03, 0.85, y)) * (loose ? 0.95 : 1) * follow, wide = loose ? 0.09 + 0.09 * S(0.95, 0.68, y) : 0.012 + 0.045 * S(0.80, 0.88, y), left = S(-wide, wide, x), out: Shares = trunkOf(y).map(([b, w]) => [b, w * (1 - thigh)]);
    for (const i of [0, 1]) {
      const w = thigh * (i ? 1 - left : left); if (w <= 0) continue;
      const u = share(Math.abs(x), y, z, j.knee, j.ankle), bend = loose ? 0 : S(-0.13, 0.15, u), foot = loose || worn ? 0 : S(0.90, 1.06, u);
      out.push([LEGS + i * 4, w * (1 - bend)], [LEGS + i * 4 + 1, w * bend * (1 - foot)], [LEGS + i * 4 + 2, w * bend * foot]);
    }
    return out;
  };
}
/** Bones of a sleeve or an arm, and of the trunk it hangs on. `body` tells the side of the trunk from the sleeve that hangs close to it, or a raised arm pulls out a wing of cloth. */
function upperOf(j: Joints, bare: boolean, below: ((x: number, y: number, z: number) => Shares) | null, body?: { trunk: Field; sleeve: Field }) {
  return (x: number, y: number, z: number): Shares => {
    const X = Math.abs(x), o = ARMS + LR(x) * 3, up = share(X, y, z, j.shoulder, j.elbow), low = share(X, y, z, j.elbow, j.wrist), c = Math.max(0, Math.min(1, up)), off = Math.hypot(X - mid(j.shoulder, j.elbow, c)[0], y - mid(j.shoulder, j.elbow, c)[1], z - mid(j.shoulder, j.elbow, c)[2]);
    const lowFar = Math.hypot(X - mid(j.elbow, j.wrist, Math.max(0, Math.min(1, low)))[0], z - j.elbow[2]);
    const arm = bare ? S(-0.2, 0.2, up) : (low > 0.05 && lowFar < 0.09 && X > j.shoulder[0] + 0.045 ? 1 : S(-0.30, 0.42, up - (body ? 0.35 * S(0.000, 0.035, y - j.shoulder[1]) * S(0.5, 0.1, up) : 0)) * (1 - S(0.080, 0.125, off))) * (body ? 1 - S(-0.003, 0.003, body.sleeve(x, y, z) - body.trunk(x, y, z)) * SPLIT(up) : 1), fore = S(-0.15, 0.15, low), hand = S(0.90, 1.05, low);
    const rest = below ? below(x, y, z) : trunkOf(y);
    return [...rest.map(([b, w]): [number, number] => [b, w * (1 - arm)]), [o, arm * (1 - fore)], [o + 1, arm * fore * (1 - hand)], [o + 2, arm * fore * hand]];
  };
}

const headOnly = (): Shares => [[HEAD, 1]];
/** Make, or take from what is made, the pieces that `look` wears. `coarse` above 1 makes them for the distance. */
function pieces(l: Look, coarse: number, only?: (key: string) => boolean): Piece[] {
  const j = joints(l.f), out: Piece[] = [], f = l.f, under = !!l.cap || !!l.helmet, fine = coarse === 1, keep = (key: string, make: () => Piece[]) => { if (only && !only(key)) return; const k = `${key} ${coarse}`; let v = kept.get(k); if (!v) kept.set(k, (v = make())); out.push(...v); };
  const lay = (f_: Field, lo: Vec, hi: Vec, cell: number) => plain(sculpt(f_, lo, hi, cell * coarse)), both = [1, -1];
  // The face is finer than the rest of the head, which hair mostly covers.
  keep(`head ${f}`, () => {
    const h = headField(f), n = throat(f), D = HEAD_SHIFT, whole: Field = (x, y, z) => melt(h(x, y - D.y, z - D.z), n(x, y, z), 0.022), of = (_x: number, y: number, z: number): Shares => trunkOf(y + 0.35 * Math.max(0, z - 0.02)), at = (g: ReturnType<typeof plain>) => piece(g, FACE, of);
    const eyes = both.map((s) => plain(new THREE.SphereGeometry(EYE_R, fine ? 20 : 8, fine ? 14 : 6), V(EYE[0] * s, EYE[1], EYE[2]).add(D)));
    return [...(fine ? [at(lay(whole, [-0.070, 1.522, 0.043], [0.070, 1.702, 0.150], 0.0025)), at(lay(cutBox(whole), [-0.15, 1.42, -0.12], [0.15, 1.81, 0.150], 0.0065))] : [at(lay(whole, [-0.070, 1.522, 0.043], [0.070, 1.702, 0.150], 0.0019)), at(lay(cutBox(whole, false), [-0.15, 1.42, -0.12], [0.15, 1.81, 0.150], 0.0050))]), ...(fine ? both.map((s) => { const g = lay(whole, [0.057, 1.580, -0.041], [0.100, 1.695, 0.051], 0.0030); return at(s > 0 ? g : mirrored(g)); }) : []), ...eyes.map((e) => piece(e, EYES, headOnly))];
  });
  if (l.style) keep(`hair ${l.style} ${under}`, () => {
    const h = hairField(l.style!, under), [lo, hi] = HAIR_BOX(l.style!), g = lay(h, lo, hi, 0.0052), n = fine ? { crop: 4200, fringe: 1700, swept: 4200, bob: 2600, long: 3000, tail: 1900, bun: 1900, curls: 3000 }[l.style!] : 0, r = n ? locks(l.style!, h, n, `${l.style} ${under}`) : null;
    const of = (_x: number, y: number): Shares => { const k = S(1.60, 1.50, y); return [[HEAD, 1 - k * 0.5], [CHEST, k * 0.5]]; }, shift = (p: ArrayLike<number>) => Float32Array.from(p, (v, i) => v + (i % 3 === 1 ? HEAD_SHIFT.y : i % 3 === 2 ? HEAD_SHIFT.z : 0)), strand = (x: number, y: number, z: number) => 0.2 + 0.5 * noise(Math.atan2(x, z - HEAD_SHIFT.z - 0.165) * 9 + 40, y * 9, 2);
    return [piece({ ...g, pos: shift(g.pos) }, HAIR, l.style === 'long' ? of : headOnly, strand), ...(r ? [piece({ pos: shift(r.pos), nor: r.nor, idx: r.idx }, HAIR, l.style === 'long' ? of : headOnly, (_x, _y, _z, i) => 0.15 + 0.7 * noise(Math.floor(i / LOCK) * 3.7 + 0.5, 1.5, 0.5))] : [])];
  });
  if (l.cap) keep('cap', () => [piece(plain(sculpt(capField, [-0.11, 1.60, 0.09], [0.11, 1.75, 0.45], 0.0055 * coarse), HEAD_SHIFT), CAP, headOnly)]);
  keep(`top ${l.top} ${f}`, () => {
    const c = CUT[l.top], coat = l.top === 'coat', e = (c.sleeve > 1 ? mid(j.elbow, j.wrist, c.sleeve - 1) : mid(j.shoulder, j.elbow, c.sleeve))[0] + 0.075, field = topField(l.top, j, !fine), move = upperOf(j, false, lowerOf(j, coat, true, coat ? 1 : l.top === 'kit' ? 0.35 : 0.85), halves(l.top, j));
    return [piece(lay(field, [-e, c.hem - 0.03, -0.21], [e, 1.60, 0.21], l.top === 'kit' ? 0.0065 : 0.0080), TOP, move, (x, y, z) => { const X = Math.abs(x), t = share(X, y, z, j.shoulder, j.elbow); const far = t < 1 ? t : 1 + Math.max(0, share(X, y, z, j.elbow, j.wrist)); return X > j.shoulder[0] + 0.02 && t > 0.05 && far < c.sleeve + 0.06 ? far : 0; })];
  });
  const sleeve = CUT[l.top].sleeve, reach = j.wrist[0] + 0.05;
  if (sleeve < 1.9) keep(`arms ${f} ${sleeve}`, () => { const a = armField(j, f), from = sleeve - 0.12, field: Field = (x, y, z) => { const X = Math.abs(x), t = share(X, y, z, j.shoulder, j.elbow); return Math.max(a(x, y, z), from < 1 ? (from - t) * UPPER : t < 0.9 ? 1 : (from - 1 - share(X, y, z, j.elbow, j.wrist)) * FORE); }; return [piece(lay(field, [-reach, j.wrist[1] - 0.005, -0.09], [reach, 1.42, 0.10], 0.0065), SKIN, upperOf(j, true, null))]; });
  for (const grips of l.hold ? [0, 1] : [0]) keep(`hands ${f} ${grips} ${grips ? '' : (l.hold ?? '')}`, () => {
    // Shaped hanging straight down from the wrist, then turned to go on with the forearm.
    const k = 1 - 0.10 * f, g = lay(handOf(grips), [-0.075, -0.215, -0.055], [0.040, 0.030, 0.075], 0.0044), turn = new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), V(...j.wrist).sub(V(...j.elbow)).normalize()), pos = Float32Array.from(g.pos), nor = Float32Array.from(g.nor), t = Float32Array.from({ length: pos.length / 3 }, (_, i) => -g.pos[i * 3 + 1] / 0.2), v = V(0, 0, 0);
    for (let i = 0; i < pos.length; i += 3) { v.set(pos[i], pos[i + 1], pos[i + 2]).multiplyScalar(k).applyQuaternion(turn).add(V(...j.wrist)).toArray(pos, i); v.set(nor[i], nor[i + 1], nor[i + 2]).applyQuaternion(turn).toArray(nor, i); }
    const left = { pos, nor, idx: g.idx }; return ([[left, 0], [mirrored(left), 1]] as const).filter(([, i]) => !l.hold || (l.hold === (i ? 'right' : 'left')) === !!grips).map(([h, i]) => piece(h, HAND, (_x, _y, _z, q) => { const w = S(-0.10, 0.08, t[q]); return [[ARMS + i * 3 + 2, w], [ARMS + i * 3 + 1, 1 - w]]; }, (_x, _y, _z, q) => Math.max(0, t[q])));
  });
  keep(`bottom ${l.bottom} ${f}`, () => {
    const c = PANTS[l.bottom], low = l.bottom === 'skirt' ? 0.49 : c.end > 0 ? 0.030 : j.hip[1] - THIGH * (1 + c.end) - 0.03;
    return [piece(lay(pantsField(l.bottom, j, !fine), [-0.25, low, -0.21], [0.25, 1.06, 0.21], 0.0095), BOTTOM, lowerOf(j, l.bottom === 'skirt', true, 1, l.bottom === 'bibs'), (x, y, z) => Math.max(0, share(Math.abs(x), y, z, j.hip, j.knee) < 1 ? share(Math.abs(x), y, z, j.hip, j.knee) : 1 + share(Math.abs(x), y, z, j.knee, j.ankle)))];
  });
  const bare = PANTS[l.bottom].end < 0, kit = l.top === 'kit';
  if (bare) keep(`legs ${f} ${l.bottom}`, () => { const g = legField(j, f), top = j.hip[1] - THIGH * (1 + PANTS[l.bottom].end) + 0.05; return [piece(lay((x, y, z) => Math.max(g(x, y, z), y - top), [-0.19, 0.085, -0.12], [0.19, top + 0.01, 0.10], 0.0070), SKIN, lowerOf(j, false))]; });
  keep(`socks ${f} ${bare}${kit}`, () => { const g = legField(j, f), top = kit ? 0.235 : bare ? 0.150 : 0.135; return [piece(lay((x, y, z) => Math.max(g(x, y, z) - 0.0028, y - top), [-0.17, 0.07, -0.11], [0.17, top + 0.01, 0.06], 0.0070), SOCK, lowerOf(j, false))]; });
  // The rider walks in the shoes they ride in.
  const clip = (q: Field): Field => (x, y, z) => q(x, y - 0.0385, z - 0.045);
  keep(`shoes ${f} ${kit}`, () => ([[kit ? clip(bikeUpper) : upperShoe, SHOE, [-0.06, 0.012, -0.075], [0.06, 0.125, 0.225]], [kit ? clip(bikeSole) : sole, SOLE, [-0.06, -0.006, -0.08], [0.06, 0.048, 0.225]]] as [Field, number, Vec, Vec][]).flatMap(([q, part, lo, hi]) => {
    // Toes turned out a little; the front of the shoe bends at the ball of the foot.
    const g = lay(q, lo, hi, 0.0044), pos = Float32Array.from(g.pos), nor = Float32Array.from(g.nor), k = 1 - 0.07 * f, t = Float32Array.from({ length: pos.length / 3 }, (_, i) => g.pos[i * 3 + 2]), h = Float32Array.from({ length: pos.length / 3 }, (_, i) => g.pos[i * 3 + 1]);
    for (let i = 0; i < pos.length; i += 3) { pos[i] = pos[i] * k + j.ankle[0]; pos[i + 1] *= k; pos[i + 2] = pos[i + 2] * k + j.ankle[2] + 0.004; }
    const left = { pos, nor, idx: g.idx }; return [left, mirrored(left)].map((s, i) => piece(s, part, (_x, _y, _z, n) => { const w = S(0.095, 0.155, t[n]); return [[LEGS + i * 4 + 2, 1 - w], [LEGS + i * 4 + 3, w]]; }, (_x, _y, _z, n) => h[n] / 0.12));
  }));
  if (l.extra === 'pack') keep(`pack ${l.top} ${f}`, () => [piece(lay(packField(topField(l.top, j), !fine), [-0.24, 0.95, -0.33], [0.24, 1.50, 0.17], 0.0090), BAG, (_x, y) => { const c = S(1.05, 1.25, y); return [[CHEST, 0.3 + 0.7 * c], [SPINE, 0.7 * (1 - c)]]; })]);
  if (l.extra === 'tote') keep(`tote ${l.top} ${f}`, () => [piece(lay(toteField(topField(l.top, j), !fine), [0.12, 0.70, -0.23], [0.33, 1.51, 0.21], 0.0090), BAG, (_x, y) => { const c = S(0.95, 1.35, y); return [[CHEST, 0.35 + 0.65 * c], [PELVIS, 0.65 * (1 - c)]]; })]);
  return out;
}
/** How coarse the shapes are that people wear, close by and further off. */
const FAR = 2, OVER = /^(top|pack|tote) /;
/** Sculpt ahead what these people wear, for a worker: what covers the upper body, or all the rest. */
export function dress(looks: Look[], over: boolean) { for (const l of looks) for (const c of [1, FAR]) pieces(l, c, (k) => OVER.test(k) === over); }
/** Have the pieces of these people ready again, from a new stock. */
export function* redress(looks: Look[]): Parts { for (const l of looks) for (const c of [1, FAR]) { pieces(l, c); yield; } }
/** Leave out of the head what the finer front of it already shows. */
const cutBox = (f: Field, ears = true): Field => (x, y, z) => {
  // Distance into the parts drawn finer, below 0 outside; where the two overlap the coarse one lies a hair deeper.
  const X = Math.abs(x), a = Math.min(0.0585 - X, y - 1.5335, 1.6895 - y, z - 0.0555), b = ears ? Math.min(X - 0.0675, y - 1.5915, 1.6845 - y, z + 0.0305, 0.0405 - z) : -1, in_ = Math.max(a, b);
  return in_ > 0 ? 0.02 : f(x, y, z) + 0.0014 * S(-0.012, -0.003, in_);
};

const ABOVE = new Set([FACE, EYES, HAIR, CAP]);
function join(list: Piece[], face: Features = {}): THREE.BufferGeometry {
  const n = list.reduce((a, p) => a + p.pos.length / 3, 0), m = list.reduce((a, p) => a + p.idx.length, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), skin = new Uint16Array(n * 4), w = new Float32Array(n * 4), part = new Float32Array(n * 2), idx = new Uint32Array(m), moved = new Float32Array(n * 3), g = new THREE.BufferGeometry(); let v = 0, t = 0;
  for (const p of list) { pos.set(p.pos, v * 3); nor.set(p.nor, v * 3); skin.set(p.skin, v * 4); w.set(p.weight, v * 4); part.set(p.part, v * 2); for (let i = 0; i < p.idx.length; i++) idx[t++] = p.idx[i] + v; v += p.pos.length / 3; }
  // Everyone's own features: the shape is shared, so the face is moved here, and `aMoved` lets the paint follow.
  let first = 0; for (const p of list) {
    const count = p.pos.length / 3; if (p.part[0] === FACE) for (let i = first * 3; i < (first + count) * 3; i += 3) {
      const x = pos[i], y = pos[i + 1] - HEAD_SHIFT.y, z = pos[i + 2] - HEAD_SHIFT.z; if (z < 0.2 || y > 1.63) continue;
      const e = 0.001, d = feature(face, x, y, z), q = [V(e, 0, 0), V(0, e, 0), V(0, 0, e)].map((h) => feature(face, x + h.x, y + h.y, z + h.z).sub(d).divideScalar(e)), o = V(nor[i], nor[i + 1], nor[i + 2]);
      V(o.x - q[0].dot(o), o.y - q[1].dot(o), o.z - q[2].dot(o)).normalize().toArray(nor, i); d.toArray(moved, i); pos[i] += d.x; pos[i + 1] += d.y; pos[i + 2] += d.z;
    }
    first += count;
  }
  // First what is on the neck, so that it can be left out.
  const up = list.filter((p) => ABOVE.has(p.part[0])).reduce((a, p) => a + p.idx.length, 0); g.addGroup(0, up, 1); g.addGroup(up, m - up, 0);
  for (const [k, a, s] of [['position', pos, 3], ['normal', nor, 3], ['skinIndex', skin, 4], ['skinWeight', w, 4], ['aPart', part, 2], ['aMoved', moved, 3]] as const) g.setAttribute(k, new THREE.BufferAttribute(a, s));
  return g.setIndex(new THREE.BufferAttribute(idx, 1));
}

/** One material paints a whole person: skin, eyes, hair, cloth and leather, told apart by `aPart`. */
export function personMaterial(l: Look) {
  const c = (s: string) => new THREE.Color(s), m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.8, sheen: 1, sheenRoughness: 0.5, sheenColor: '#ffffff' });
  const own = {
    uCol: { value: [c(l.skin), c(l.skin), c(l.eyes), c(l.hair), c(l.topColour), c(l.second), c(l.bottomColour), c(l.sock ?? (PANTS[l.bottom].end > 0 ? '#2c2e33' : '#d8d6cf')), c(l.shoe), c(l.soleColour ?? '#d9d7d0'), c(l.bag ?? '#2a2d33'), c(l.capColour ?? '#26364f'), c(l.skin)] },
    uKind: { value: new THREE.Vector4(l.pattern ?? 0, l.top === 'jacket' ? 1 : l.top === 'coat' ? 2 : l.top === 'shirt' || l.top === 'blouse' ? 3 : 0, l.bottom === 'jeans' || l.bottom === 'slim' ? 1 : l.bottom === 'bibs' ? 2 : l.bottom === 'skirt' ? 0.5 : 0, l.gloves ? 1 : 0) },
    uFace: { value: new THREE.Vector4(l.beard ?? 0, l.f, l.age ?? 0, l.style && l.style !== 'fringe' ? 1 : 0) },
    /** Where the seam between sleeve and body runs. */
    uSeam: { value: new THREE.Vector2(...(joints(l.f).shoulder.slice(0, 2) as [number, number])) },
    /** How far the eyes are shut, and where they look. */
    uEye: { value: new THREE.Vector3(0, 0, 0) },
  };
  m.userData.own = own;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aPart; attribute vec3 aMoved; varying vec2 vPart; varying vec3 vP; varying float vArm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position - aMoved; vPart = aPart; vArm = dot(skinWeight, step(12.5, skinIndex));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform mat3 normalMatrix; varying vec2 vPart; varying vec3 vP; varying float vArm; uniform vec3 uCol[13], uEye; uniform vec4 uKind, uFace; uniform vec2 uSeam; float gH, gSkin, gRough, gSheen, gHair, gShift; vec3 gComb;
        ${NOISE_GLSL}
        ${FACE_GLSL}
        ${CREASE_GLSL}`)
      .replace('#include <lights_physical_pars_fragment>', HAIR_LIGHT(SOFT_SKIN(THREE.ShaderChunk.lights_physical_pars_fragment)))
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 q = vP, c; int part = int(vPart.x + 0.5); float t = vPart.y, near = 1.0 - smoothstep(1.5, 5.0, length(vViewPosition)), X = abs(q.x); c = uCol[part]; gH = 0.0; gSkin = 0.0; gHair = 0.0; gShift = 0.0; gComb = vec3(0.0, 1.0, 0.0); gSheen = 0.0; gRough = 0.85;
          vec3 f = q - vec3(${HEAD_SHIFT.x.toFixed(3)}, ${HEAD_SHIFT.y.toFixed(3)}, ${HEAD_SHIFT.z.toFixed(3)});
          if (part == ${SKIN} || part == ${FACE} || part == ${HAND}) {
            gSkin = 1.0; gRough = 0.56; c = paintSkin(c, q, near, gH);
            if (part == ${FACE}) {
              c = paintFace(c, f, uCol[${HAIR}], uFace.x, uFace.y, uFace.z, near, gH);
              gRough += 0.10 * smoothstep(0.05, 0.02, abs(X - 0.045)) - 0.12 * smoothstep(0.03, 0.0, length(f.xy - vec2(0.0, 1.56))) ;
              float s = uFace.w * scalp(f); c = mix(c, uCol[${HAIR}] * 0.85, s * 0.94); gSkin *= 1.0 - s; gRough = mix(gRough, 0.8, s);
            } else if (part == ${HAND}) {
              // Knuckles are redder, nails paler; cyclists' gloves end half way down the fingers.
              c *= mix(vec3(1.0), vec3(1.05, 0.84, 0.80), 0.55 * smoothstep(0.36, 0.44, t) * smoothstep(0.56, 0.46, t) + 0.35 * smoothstep(0.8, 1.0, t));
              float glove = uKind.w * step(t, 0.62) * step(0.02, t); c = mix(c, vec3(0.012), glove); gSkin *= 1.0 - glove; gRough = mix(gRough, 0.75, glove);
            } else { float hairs = smoothstep(0.72, 0.95, n3(vec3(q.x * 700.0 + q.y * 90.0, q.y * 150.0, q.z * 700.0))) * near * (1.0 - uFace.y);
              // Limbs: knees and elbows redder and rougher, the shin paler, veins faint under the skin, everywhere uneven.
              float knee = smoothstep(0.060, 0.015, abs(q.y - 0.520)) * smoothstep(0.02, 0.05, q.z), elbow = smoothstep(0.045, 0.010, abs(q.y - 1.165)) * smoothstep(-0.03, -0.055, q.z), big = n3(q * 11.0) - 0.5, vein = smoothstep(0.10, 0.0, abs(n3(vec3(q.x * 26.0, q.y * 9.0, q.z * 26.0)) - 0.5)) * near;
              c *= mix(vec3(1.0), vec3(1.04, 0.84, 0.79), 0.55 * max(knee, elbow)) * (1.0 + 0.10 * big) * mix(vec3(1.0), vec3(0.95, 0.985, 1.0), 0.45 * vein); c *= 1.0 - 0.15 * hairs; gRough += 0.10 * max(knee, elbow) + 0.10 * big; gH += 0.0005 * vein + 0.0010 * n3(vec3(q.x * 30.0, q.y * 12.0, q.z * 30.0)); }
          } else if (part == ${EYES}) {
            vec3 e = normalize(vec3(X, f.yz) - vec3(${EYE.map((v) => v.toFixed(5)).join(', ')})); e.x *= sign(q.x); vec2 look = e.xy - uEye.yz - vec2(sign(q.x) * -0.03, 0.0); float r = length(look) * ${EYE_R.toFixed(4)};
            vec3 white = vec3(0.62, 0.57, 0.53) * (0.75 + 0.25 * smoothstep(0.75, 0.3, abs(e.x))), iris = mix(c, vec3(dot(c, vec3(0.33))), 0.35) * (0.35 + 0.75 * n3(vec3(atan(look.y, look.x) * 9.0, r * 300.0, 1.0))) * (0.7 + 0.6 * smoothstep(0.002, 0.005, r));
            c = mix(iris, white, smoothstep(0.0055, 0.0060, r)); c *= 1.0 - 0.75 * smoothstep(0.0008, 0.0, abs(r - 0.0056)); c = mix(vec3(0.004), c, smoothstep(0.0021, 0.0025, r));
            // The upper lid throws a shade on the eye, and comes down over it in a blink.
            c *= mix(1.0, 0.42, smoothstep(0.10, 0.42, e.y)); float lid = step(0.42 - 0.95 * uEye.x, e.y) * step(0.01, uEye.x); c = mix(c, uCol[${FACE}] * 0.85, lid); gRough = mix(0.08, 0.6, lid);
          } else if (part == ${HAIR}) {
            gHair = 1.0; float a = atan(f.x, f.z - 0.165), fine_ = n3(vec3(a * 60.0, f.y * 22.0, length(f.xz) * 30.0)), hair = n3(vec3(a * 210.0, f.y * 40.0, 7.0));
            c *= (0.62 + 0.62 * t) * (0.88 + 0.24 * mix(0.5, fine_, near)); c = mix(c, vec3(0.36, 0.35, 0.34), uFace.z * 0.6 * smoothstep(0.45, 0.75, n3(vec3(a * 40.0, f.y * 9.0, 2.0))));
            gH = 0.0004 * fine_; gRough = 0.92; { vec3 away = f - vec3(0.0, 1.74, 0.165), nn = normalize(vNormal); away = normalMatrix * away; gComb = normalize(away - nn * dot(away, nn)); gShift = (t - 0.5) * 0.5 + 0.15 * (hair - 0.5); } gSheen = 0.0;
          } else if (part == ${TOP}) {
            float armhole = X - max(uSeam.x + 0.014, uSeam.x + 0.444 * (uSeam.y - q.y) - 0.064), sleeve = step(0.0, armhole), weave = sin(q.x * 2400.0) * sin((q.y + q.z) * 2400.0) * near * smoothstep(1.6, 0.5, fwidth(q.x + q.y + q.z) * 2400.0), fold = crease(q * 1.0); gSheen = 0.22; gRough = 0.86;
            gH = (uKind.x == 4.0 ? 0.0028 : 0.0034) * fold + 0.00005 * weave; c *= 0.93 + 0.10 * fold + 0.03 * weave;
            float px = max(fwidth(q.x), max(fwidth(q.y), fwidth(q.z))), along_ = dot(vec2(X, q.y) - uSeam, vec2(0.406, -0.914)), down = sleeve > 0.5 ? along_ + 0.025 : 1.44 - q.y; c *= 1.0 - 0.22 * smoothstep(0.0022 + px, 0.0008, abs(armhole)) * smoothstep(0.02, 0.004, px);
            if (uKind.x == 1.0) c = mix(c, uCol[${UNDER}], mix(smoothstep(0.42 - px * 20.0, 0.48 + px * 20.0, abs(fract(down * 26.0) - 0.5) * 2.0 * 0.62 + 0.14), 0.5, smoothstep(0.008, 0.02, px)) * step(0.06, down));
            else if (uKind.x == 2.0) { vec2 g = vec2((sleeve > 0.5 ? q.z : q.x) * 13.0, down * 13.0), k = mix(smoothstep(vec2(0.46 - px * 13.0), vec2(0.54 + px * 13.0), abs(fract(g) - 0.5) * 2.0), vec2(0.5), smoothstep(0.015, 0.04, px)), n = smoothstep(0.93, 0.97, abs(fract(g + 0.25) - 0.5) * 2.0) * smoothstep(0.004, 0.0015, px); c = mix(c, uCol[${UNDER}], (k.x + k.y) * 0.42); c = mix(c, vec3(0.7), max(n.x, n.y) * 0.4); }
            else if (uKind.x == 3.0 && q.z > 0.0) { vec2 g = vec2(q.x, q.y - 1.275); float ring = smoothstep(0.004, 0.002, abs(length(g) - 0.055)), bars = step(length(g), 0.048) * step(0.5, fract(g.y * 55.0)) * step(abs(g.x), 0.05); c = mix(c, uCol[${UNDER}], max(ring, bars) * (0.75 + 0.25 * n3(q * 300.0))); }
            else if (uKind.x == 4.0) {
              float e = px * 0.7, band = smoothstep(1.280 - e, 1.280 + e, q.y) * smoothstep(1.337 + e, 1.337 - e, q.y), line = smoothstep(1.347 - e, 1.347 + e, q.y) * smoothstep(1.354 + e, 1.354 - e, q.y), body = smoothstep(e, -e, armhole); c = mix(c, c * 0.16, body * smoothstep(0.1340 - e, 0.1340 + e, X + 0.03 * sin((q.y - 0.92) * 9.0) - 0.012) * smoothstep(1.281 + e, 1.281 - e, q.y)); c = mix(c, vec3(0.82), max(band, line) * body * smoothstep(0.188 + e, 0.188 - e, X) * smoothstep(0.24 + fwidth(vArm), 0.24, vArm)); // ends where the cloth follows the arm, or it is drawn out into patches when the arm is raised
             
              c = mix(c, vec3(0.03), smoothstep(0.979 + e, 0.979 - e, q.y - 0.016 * smoothstep(-0.06, 0.09, q.z)) * body); c = mix(c, c * 0.16, smoothstep(1.493 - e, 1.493 + e, q.y + 0.25 * (q.z + 0.03)) * smoothstep(0.084 + e, 0.084 - e, length(vec2(X, q.z + 0.036)))); gSheen = 0.5;
            }
            if (uKind.y == 1.0) { gRough = 0.55; gSheen = 0.1; float seam = sleeve < 0.5 ? smoothstep(0.0022, 0.0008, abs(fract(q.y * 11.0) - 0.5) / 11.0) : smoothstep(0.0022, 0.0008, abs(fract(t * 3.2) - 0.5) / 11.0); gH -= 0.0015 * (sleeve < 0.5 ? smoothstep(0.0065, 0.0, abs(fract(q.y * 11.0) - 0.5) / 11.0) : smoothstep(0.0065, 0.0, abs(fract(t * 3.2) - 0.5) / 11.0)); /* a steeper groove turns its lip into the sun and glints */ c *= 1.0 - 0.18 * seam; }
            if (uKind.y == 2.0) { gRough = 0.92; gSheen = 0.35; gH = gH * 0.5 + 0.00025 * n3(q * 700.0) * near; c *= 0.9 + 0.2 * n3(q * vec3(500.0, 700.0, 500.0)) * near; }
            if (q.z > 0.0 && sleeve < 0.5) {
              if (uKind.y == 1.0) { float zip = smoothstep(0.0040, 0.0025, abs(q.x)); c = mix(c, vec3(0.20) * (0.6 + 0.4 * sin(q.y * 2400.0)), zip * near); }
              if (uKind.y == 2.0) { vec2 b = vec2(q.x - 0.004, (fract(q.y * 7.0) - 0.5) / 7.0); c = mix(c, vec3(0.03), smoothstep(0.0095, 0.0080, length(b)) * step(0.8, q.y)); c *= 1.0 - 0.5 * smoothstep(0.0025, 0.001, abs(q.x - 0.022)); }
              if (uKind.y == 3.0 && uFace.y < 0.5) { vec2 b = vec2(q.x - 0.004, (fract(q.y * 11.0) - 0.5) / 11.0); c = mix(c, vec3(0.55), smoothstep(0.0058, 0.0048, length(b))); c *= 1.0 - 0.35 * smoothstep(0.0020, 0.0008, abs(q.x - 0.022)); }
              if (uKind.x == 4.0) { float flap = smoothstep(0.0095, 0.0080, X), zip = smoothstep(0.0030, 0.0022, X), pull = step(abs(q.y - 1.462), 0.011) * smoothstep(0.0036, 0.0028, X); c *= 1.0 - 0.10 * flap - 0.18 * near * smoothstep(0.0012, 0.0004, abs(X - 0.0088)); c = mix(c, vec3(0.03) * (1.0 + 1.2 * step(0.5, fract(q.y * 330.0)) * near), zip * 0.85); c = mix(c, vec3(0.35), pull); gH += 0.0006 * flap + 0.0010 * pull; }
            }
          } else if (part == ${BOTTOM}) {
            float fold = crease(q * 0.9 + 4.0), side = smoothstep(0.0035, 0.0015, abs(q.z + 0.004)) * step(0.05, X); gSheen = 0.12; gH = 0.0032 * fold; c *= 0.92 + 0.13 * fold;
            if (uKind.z == 1.0) {
              // Denim: slanting twill, worn pale on the thighs and knees, stitched at the seams.
              float twill = sin((q.y * 0.8 + atan(q.x - sign(q.x) * 0.1, q.z) * 0.08) * 2600.0) * near, worn = smoothstep(0.35, 0.95, t) * smoothstep(1.35, 0.75, t) * smoothstep(-0.01, 0.06, q.z) + 0.35 * smoothstep(0.2, 0.5, t) * smoothstep(0.0, -0.07, q.z) * smoothstep(1.0, 0.5, t);
              c = mix(c, c * 1.9 + 0.035, worn * 0.42 + 0.22 * (fold - 0.4)); c *= 0.94 + 0.10 * twill + 0.14 * (n3(q * vec3(260.0, 60.0, 260.0)) - 0.5); c = mix(c, vec3(0.30, 0.17, 0.06), 0.55 * near * smoothstep(0.0012, 0.0005, abs(abs(q.z + 0.004) - 0.005)) * step(0.05, X) * step(0.0, sin(q.y * 1500.0)));
              gRough = 0.9;
            } else if (uKind.z == 2.0) { gSheen = 0.4; gRough = 0.7; gH *= 0.4; }
            gH -= 0.0012 * side; c *= 1.0 - 0.25 * side;
          } else if (part == ${SOCK}) { { float a = atan(X - 0.103, q.z + 0.045) * 26.0, w = smoothstep(1.2, 0.3, fwidth(a)); gH = 0.0005 * abs(sin(a)) * w; c *= 1.0 - 0.10 * w * smoothstep(0.35, 0.0, abs(sin(a))); } gRough = 0.95; }
          else if (part == ${SHOE}) {
            float laces = smoothstep(0.56, 0.60, t) * smoothstep(0.90, 0.86, t) * step(0.0, q.z) * smoothstep(0.30, 0.55, abs(fract((q.z - 0.04 + q.y * 0.55) * 105.0) - 0.5) * 2.0) * smoothstep(0.024, 0.021, abs(X - 0.108)) * step(uKind.z, 1.5); c = mix(c, mix(c, vec3(0.75), 0.7), laces); c *= 0.94 + 0.10 * n3(q * 60.0); gH = 0.0; gRough = uKind.z > 1.5 ? 0.46 : 0.68;
            c *= 1.0 - 0.45 * step(uKind.z, 1.5) * smoothstep(0.0020, 0.0008, abs(q.z + 0.032 - q.y * 0.6)) * step(t, 0.7);
          } else if (part == ${SOLE}) { gRough = 0.75; c *= mix(0.45, 1.0, smoothstep(0.0, 0.12, t)) * (0.85 + 0.15 * n3(q * 60.0)); }
          else if (part == ${BAG}) { gRough = 0.72; gH = 0.0022 * crease(q) + 0.00006 * sin(q.x * 1900.0) * sin(q.y * 1900.0) * near; c *= 0.93 + 0.12 * crease(q + 3.0); }
          else { gRough = 0.88; gH = 0.00006 * sin(q.x * 2200.0) * sin(q.y * 2200.0) * near; float seam = smoothstep(0.0016, 0.0006, min(X, abs(X * 0.86 - abs(f.z - 0.22) * 0.5))) * step(1.65, f.y); c *= 1.0 - 0.3 * seam; }
          diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', BUMP('gH', '4.0', '16.0'))
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.sheenColor = diffuseColor.rgb * gSheen + vec3(0.05) * gSheen;');
  };
  m.customProgramCacheKey = () => 'person';
  // The colours can be changed later (`Person.colour`), so they are read where they are kept.
  return named(m, 'person', { live: own });
}

const UNSEEN = named(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }), 'unseen');
/** Where every joint is: the trunk as turns about its own joints, limbs by their joints, left first. */
export interface Stance {
  trunk: { at: THREE.Vector3; turn: THREE.Quaternion }[];
  legs: { hip: THREE.Vector3; knee: THREE.Vector3; ankle: THREE.Vector3; shoe: THREE.Vector3; toe: number; /** How far the toes themselves have rolled over their tips. */ tip?: number; yaw: number }[];
  arms: { shoulder: THREE.Vector3; elbow: THREE.Vector3; hand: THREE.Vector3; /** Bend of the wrist. */ wrist?: number }[];
}
/** Turn of a bone that runs along `d`, with the body's left at `side`. */
const along = (d: THREE.Vector3, side: THREE.Vector3) => { const y = d.clone().normalize(), z = side.clone().cross(y).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z)); };

/** Someone's mesh and the bones that move it. */
export class Person {
  readonly group = new THREE.Group();
  readonly bones = Array.from({ length: BONES }, () => new THREE.Bone());
  readonly rest: Joints;
  readonly mesh: THREE.SkinnedMesh;
  private far: THREE.SkinnedMesh;
  readonly material: THREE.MeshPhysicalMaterial;
  /** Marks under the balls of the feet: a planted foot keeps its mark in one place. */
  readonly shoes = [new THREE.Object3D(), new THREE.Object3D()];
  private from: THREE.Quaternion[] = [];

  constructor(readonly look: Look) {
    const j = (this.rest = joints(look.f)); if (look.extra === 'pack' && look.hold) j.grip = laid([GRIP], topField(look.top, j), 0.010)[0]; this.material = personMaterial(look);
    const place = (i: number, p: Vec, s = 1) => this.bones[i].position.set(p[0] * s, p[1], p[2]);
    place(PELVIS, j.hip, 0); place(SPINE, j.waist); place(CHEST, j.chest); place(NECK, j.neck); place(HEAD, j.head);
    [1, -1].forEach((s, i) => { place(LEGS + i * 4, j.hip, s); place(LEGS + i * 4 + 1, j.knee, s); place(LEGS + i * 4 + 2, j.ankle, s); place(LEGS + i * 4 + 3, j.ball, s); place(ARMS + i * 3, j.shoulder, s); place(ARMS + i * 3 + 1, j.elbow, s); place(ARMS + i * 3 + 2, j.wrist, s); });
    this.bones.forEach((b) => { this.group.add(b); b.updateMatrixWorld(true); });
    const skeleton = new THREE.Skeleton(this.bones), make = (coarse: number) => { const m = new THREE.SkinnedMesh(shapeOf(look, coarse), this.material); m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(V(0, 0.9, 0), 1.6); m.bind(skeleton, new THREE.Matrix4()); this.group.add(m); return m; };
    this.mesh = make(1); this.far = make(FAR); this.far.visible = false;
    this.group.scale.setScalar((look.f ? 0.935 : 1) * (look.tall ?? 1));
    // Breadth belongs to the bones, so that everyone can share the same shapes.
    const w = look.stout ?? 1, l = look.limb ?? 1; for (const b of [PELVIS, SPINE, CHEST]) this.bones[b].scale.set(b === CHEST ? 1 + (w - 1) * 0.6 : w, 1, b === SPINE ? 1 + (w - 1) * 1.7 : w);
    for (const b of [LEGS, LEGS + 4]) this.bones[b].scale.set(1 + (w - 1) * 0.6 + (l - 1), 1, 1 + (w - 1) * 0.6 + (l - 1)); for (const b of [LEGS + 1, LEGS + 5, ARMS, ARMS + 1, ARMS + 3, ARMS + 4]) this.bones[b].scale.set(l, 1, l);
  }
  get size() { return this.group.scale.x; }
  set(p: Stance) {
    const b = this.bones, j = this.rest, V3 = (a: Vec, s: number) => V(a[0] * s, a[1], a[2]);
    p.trunk.forEach((t, i) => { b[i].position.copy(t.at); b[i].quaternion.copy(t.turn); });
    const bone = (i: number, k: number, at: THREE.Vector3, to: THREE.Vector3, a: Vec, c: Vec, s: number, side: THREE.Vector3) => { this.from[k] ??= along(V3(c, s).sub(V3(a, s)), V(1, 0, 0)).invert(); b[i].position.copy(at); b[i].quaternion.copy(along(to.clone().sub(at), side)).multiply(this.from[k]); };
    [1, -1].forEach((s, i) => {
      const l = p.legs[i], a = p.arms[i], o = LEGS + i * 4, q = ARMS + i * 3, hips = V(1, 0, 0).applyQuaternion(p.trunk[PELVIS].turn), chest = V(1, 0, 0).applyQuaternion(p.trunk[CHEST].turn), out = V(Math.cos(l.yaw), 0, -Math.sin(l.yaw));
      bone(o, i * 4, l.hip, l.knee, j.hip, j.knee, s, hips.clone().lerp(out, 0.35)); bone(o + 1, i * 4 + 1, l.knee, l.ankle, j.knee, j.ankle, s, hips.lerp(out, 0.6));
      b[o + 2].position.copy(l.ankle); b[o + 2].rotation.set(l.toe, l.yaw, 0, 'YXZ'); b[o + 3].position.copy(l.shoe); b[o + 3].rotation.set(Math.min(l.toe, 0.10 + (l.tip ?? 0)), l.yaw, 0, 'YXZ');
      bone(q, i * 4 + 2, a.shoulder, a.elbow, j.shoulder, j.elbow, s, chest); bone(q + 1, i * 4 + 3, a.elbow, a.hand, j.elbow, j.wrist, s, chest);
      b[q + 2].position.copy(a.hand); b[q + 2].quaternion.copy(b[q + 1].quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -(a.wrist ?? 0)));
      this.shoes[i].position.copy(l.shoe).multiplyScalar(this.size);
    });
  }
  colour(part: 'top', c: string) { this.material.userData.own.uCol.value[part === 'top' ? TOP : 0].set(c); }
  /** Leave out the head, whose shadow stays. */
  headless(on: boolean) { this.mesh.material = on ? [this.material, UNSEEN] : this.material; }
  /** Beyond `d` metres the lighter shape will do. */
  distance(d: number) { const near = d < 22; this.mesh.visible = near; this.far.visible = !near; }
  /** Hang something on the head, placed in the rider's coordinates. */
  wear(o: THREE.Object3D) { const g = new THREE.Group(); g.position.copy(HEAD_SHIFT).sub(V(...this.rest.head)); g.add(o); this.bones[HEAD].add(g); }
}
