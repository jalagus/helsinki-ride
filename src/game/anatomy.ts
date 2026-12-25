// The bare body of someone standing, given by its outline instead of by heaps of round forms: at each height how far the
// surface lies from the bones to the outside, the inside, the front and the back (measures of adults, scaled to 1.79 m).
// Tight clothes are this body a few millimetres out; loose ones hang from it.
import { ball, melt, rod, type Field, type Vec } from './sculpt';

/** How far along, and the distance to the surface outwards, inwards, ahead and behind. */
export type Ring = [at: number, out: number, in_: number, front: number, back: number];
const N = 320;
/** Smooth curve through the values of one column, without overshoot, as a table. */
function column(rows: readonly (readonly number[])[], c: number, lo: number, hi: number) {
  const n = rows.length, s = rows.slice(1).map((r, i) => (r[c] - rows[i][c]) / (r[0] - rows[i][0])), m = rows.map((_, i) => (i === 0 ? s[0] : i === n - 1 ? s[n - 2] : s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i])));
  return Float32Array.from({ length: N + 2 }, (_, i) => {
    const y = lo + ((hi - lo) * Math.min(i, N)) / N; let k = 0; while (k < n - 2 && rows[k + 1][0] < y) k++;
    const h = rows[k + 1][0] - rows[k][0], u = (y - rows[k][0]) / h, v = 1 - u;
    return rows[k][c] * (1 + 2 * u) * v * v + m[k] * h * u * v * v + rows[k + 1][c] * u * u * (3 - 2 * u) - m[k + 1] * h * u * u * v;
  });
}
/**
 * Distance to a skin stretched over rings: `x` outwards from the middle line, `y` along it, `z` ahead. `square` fills the corners of the rings.
 * Rings go from low to high. The ends are left open for whatever joins there.
 */
export function outline(rows: Ring[], square = 0.05): Field {
  const lo = rows[0][0], hi = rows[rows.length - 1][0], t = [1, 2, 3, 4].map((c) => column(rows, c, lo, hi)), k = N / (hi - lo);
  return (x, y, z) => {
    const f = Math.max(0, Math.min(N, (y - lo) * k)), i = f | 0, g = f - i, at = (c: Float32Array) => c[i] + (c[i + 1] - c[i]) * g;
    const a = at(x > 0 ? t[0] : t[1]), b = at(z > 0 ? t[2] : t[3]), u = x / a, v = z / b, s = u * u + v * v;
    if (s < 1e-8) return Math.max(-Math.min(a, b), y - hi, lo - y);
    const q = Math.sqrt(s) * (1 - (square * 4 * u * u * v * v) / (s * s)), n = Math.sqrt((u / a) ** 2 + (v / b) ** 2);
    return Math.max((q * (q - 1)) / n, y - hi, lo - y);
  };
}

const at3 = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const grown = (rows: Ring[], k: (y: number) => number): Ring[] => rows.map(([y, ...r]) => [y, ...r.map((v) => v * k(y))] as Ring);
const bump = (d: number, y: number, at: number, wide: number, u: number, v: number, r: number, much: number) => d - much * Math.exp(-(((y - at) / wide) ** 2) - (u * u + v * v) / (r * r));

/** Leg from the groin to the sole of the foot, at the height it stands. */
const LEG: Ring[] = [
  [0.05, 0.024, 0.024, 0.036, 0.030], [0.072, 0.0310, 0.0310, 0.040, 0.0385], [0.087, 0.0375, 0.0385, 0.042, 0.043], [0.115, 0.0320, 0.0325, 0.0350, 0.0385], [0.150, 0.0305, 0.0305, 0.0325, 0.0375], [0.195, 0.0340, 0.0335, 0.0340, 0.0400],
  [0.255, 0.0425, 0.0415, 0.0380, 0.0510], [0.315, 0.0500, 0.0495, 0.0410, 0.0650], [0.365, 0.0535, 0.0530, 0.0430, 0.0725], [0.410, 0.0535, 0.0515, 0.0440, 0.0700], [0.455, 0.0505, 0.0500, 0.0470, 0.0595],
  [0.490, 0.0500, 0.0515, 0.0510, 0.0530], [0.520, 0.0515, 0.0545, 0.0550, 0.0510], [0.555, 0.0540, 0.0570, 0.0590, 0.0535], [0.605, 0.0610, 0.0610, 0.0680, 0.0600], [0.670, 0.0695, 0.0670, 0.0775, 0.0690], [0.740, 0.0765, 0.0735, 0.0840, 0.0770], [0.810, 0.0795, 0.0800, 0.0840, 0.0845], [0.880, 0.0760, 0.0820, 0.0780, 0.0910], [0.960, 0.0680, 0.0800, 0.0720, 0.0900],
];
const KNEE = 0.516;
/** Skin of a straight leg: `u` outwards from the bones, `y` the height, `v` ahead. */
function legShape(f: number): Field {
  const skin = outline(grown(LEG, (y) => (y > 0.6 ? 1 + 0.02 * f : 1 - 0.07 * f)), 0.03);
  return (u, y, v) => {
    let d = skin(u, y, v); if (d > 0.03 || d < -0.03) return d;
    d = bump(d, y, 0.527, 0.024, u, v - 0.055, 0.023, 0.0045); // kneecap
    d = bump(d, y, 0.460, 0.018, u, v - 0.047, 0.014, 0.0035); // and where its tendon ends
    d = bump(d, y, 0.575, 0.034, u + 0.044, v - 0.040, 0.026, 0.0055); // muscle on the inside above the knee
    d = bump(d, y, 0.610, 0.050, u - 0.044, v - 0.044, 0.030, 0.0030);
    d = bump(d, y, 0.345, 0.060, u + 0.030, v + 0.056, 0.026, 0.0045); // the two heads of the calf, the inner one lower
    d = bump(d, y, 0.385, 0.055, u - 0.032, v + 0.054, 0.025, 0.0035);
    d = bump(d, y, 0.690, 0.130, u, v + 0.080, 0.013, -0.0030); // hollow between the muscles behind the thigh
    d = bump(d, y, 0.505, 0.030, u, v + 0.052, 0.018, -0.0045); // and behind the knee
    d = bump(d, y, 0.300, 0.110, u + 0.022, v - 0.040, 0.018, -0.0020); // flat inner side of the shin
    d = bump(d, y, 0.094, 0.013, u + 0.038, v - 0.003, 0.012, 0.0045); d = bump(d, y, 0.084, 0.013, u - 0.037, v + 0.006, 0.012, 0.0045); // ankle bones
    d = bump(d, y, 0.130, 0.040, Math.abs(u) - 0.019, v + 0.024, 0.012, -0.0045); // either side of the heel's tendon
    return d;
  };
}
export function legOf(hip: Vec, knee: Vec, ankle: Vec, f: number): Field {
  const shape = legShape(f);
  return (x, y, z) => {
    const X = Math.abs(x), k = (y - knee[1]) / (y > knee[1] ? hip[1] - knee[1] : knee[1] - ankle[1]), to = y > knee[1] ? hip : ankle, m = Math.abs(k);
    // The bones meet at an angle; the middle line goes round it.
    const soft = m < 0.12 ? 0.06 + (m * m) / 0.24 : m;
    return shape(X - (knee[0] + (to[0] - knee[0]) * soft), y, z - (knee[2] + (to[2] - knee[2]) * soft));
  };
}
/** One half of a leg that is bent: from hip to knee, or from knee to ankle, with `ahead` the way its front looks. It ends rounded just past the knee. */
export function bentLeg(a: Vec, b: Vec, thigh: boolean, ahead: Vec): Field {
  const shape = legShape(0), l = Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2), dir = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l];
  return (x, y, z) => {
    const p = x - a[0], q = y - a[1], r = z - a[2], t = p * dir[0] + q * dir[1] + r * dir[2], u = p - dir[0] * t, v = q * ahead[1] + r * ahead[2], Y = thigh ? KNEE + l - t : KNEE - t, d = shape(u, thigh ? Math.max(KNEE, Y) : Math.min(KNEE, Y), v), over = thigh ? KNEE - Y : Y - KNEE;
    return over > 0 ? Math.sqrt(Math.max(0, d + 0.05) ** 2 + over * over) - 0.05 : d;
  };
}

/** Arm from the shoulder, 0, over the elbow, 1, to the wrist, 2; the palm faces the leg, so the wrist is broad from front to back. */
const ARM: Ring[] = [
  [0.00, 0.0500, 0.0480, 0.0540, 0.0540], [0.12, 0.0545, 0.0470, 0.0560, 0.0550], [0.28, 0.0520, 0.0440, 0.0525, 0.0520], [0.45, 0.0455, 0.0430, 0.0495, 0.0495], [0.60, 0.0420, 0.0425, 0.0485, 0.0470], [0.76, 0.0390, 0.0400, 0.0440, 0.0420], [0.90, 0.0375, 0.0375, 0.0385, 0.0385], [1.00, 0.0375, 0.0385, 0.0365, 0.0385],
  [1.12, 0.0405, 0.0395, 0.0390, 0.0385], [1.27, 0.0415, 0.0385, 0.0400, 0.0385], [1.45, 0.0365, 0.0345, 0.0365, 0.0345], [1.63, 0.0295, 0.0290, 0.0315, 0.0300], [1.80, 0.0235, 0.0235, 0.0280, 0.0270], [1.92, 0.0205, 0.0205, 0.0272, 0.0262], [2.10, 0.0205, 0.0205, 0.0275, 0.0265],
];
/** Skin of an arm: `u` outwards, `t` along it as above, `v` to the side of the biceps. */
function armShape(f: number): Field {
  const skin = outline(grown(ARM, () => 1 - 0.17 * f), 0.02);
  return (u, t, v) => {
    // Rounded over the shoulder.
    if (t < 0) return Math.sqrt(u * u + v * v + (t * 0.285) ** 2) - 0.053 * (1 - 0.17 * f);
    let d = skin(u, Math.min(2.1, t), v); if (t > 2.1) d = Math.max(d, (t - 2.1) * 0.265);
    if (d > 0.03 || d < -0.03) return d;
    d = bump(d, t, 0.52, 0.17, u + 0.012, v - 0.046, 0.024, 0.0035); // biceps
    d = bump(d, t, 0.42, 0.18, u - 0.020, v + 0.044, 0.024, 0.0030); // triceps, its outer head
    d = bump(d, t, 0.36, 0.07, u - 0.046, v - 0.006, 0.024, -0.0030); // where the shoulder muscle ends
    d = bump(d, t, 1.00, 0.06, u - 0.004, v + 0.040, 0.012, 0.0045); // point of the elbow
    d = bump(d, t, 0.99, 0.05, u + 0.038, v + 0.006, 0.010, 0.0030);
    d = bump(d, t, 1.17, 0.16, u - 0.030, v - 0.026, 0.020, 0.0035); // muscle over the outside of the forearm
    d = bump(d, t, 1.00, 0.08, u + 0.006, v - 0.037, 0.018, -0.0030); // crook of the arm
    return bump(d, t, 1.90, 0.05, u - 0.019, v + 0.016, 0.009, 0.0030); // the bone at the wrist
  };
}
export function armOf(shoulder: Vec, elbow: Vec, wrist: Vec, f: number): Field {
  const shape = armShape(f), ax = wrist[0] - shoulder[0], ay = wrist[1] - shoulder[1], l = Math.sqrt(ax * ax + ay * ay), dx = ax / l, dy = ay / l, el = ((elbow[0] - shoulder[0]) * dx + (elbow[1] - shoulder[1]) * dy) / l;
  const e0 = at3(shoulder, wrist, el), ox = (elbow[0] - e0[0]) * -dy + (elbow[1] - e0[1]) * dx, oz = elbow[2] - e0[2];
  return (x, y, z) => {
    const px = Math.abs(x) - shoulder[0], py = y - shoulder[1], s = (px * dx + py * dy) / l, t = s < el ? s / el : 1 + (s - el) / (1 - el), h = Math.max(0, t < 1 ? t : 2 - t), bend = h * h * (3 - 2 * h) * 0.4 + h * 0.6;
    return shape(px * -dy + py * dx - ox * bend, t, z - (shoulder[2] + (wrist[2] - shoulder[2]) * s) - oz * bend);
  };
}
/** An arm bent at the elbow, on the left side. */
export function bentArm(shoulder: Vec, elbow: Vec, wrist: Vec): Field {
  const shape = armShape(0), sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: Vec): Vec => { const l = Math.sqrt(dot(a, a)); return [a[0] / l, a[1] / l, a[2] / l]; };
  const half = (a: Vec, b: Vec, to: Vec) => {
    const d = unit(sub(b, a)), l = Math.sqrt(dot(sub(b, a), sub(b, a))), k = dot(to, d), v = unit([to[0] - d[0] * k, to[1] - d[1] * k, to[2] - d[2] * k]); let u: Vec = [d[1] * v[2] - d[2] * v[1], d[2] * v[0] - d[0] * v[2], d[0] * v[1] - d[1] * v[0]]; if (u[0] < 0) u = [-u[0], -u[1], -u[2]];
    return (p: Vec) => [dot(p, u), dot(p, d) / l, dot(p, v)] as const;
  }, up = half(shoulder, elbow, sub(wrist, elbow)), low = half(elbow, wrist, sub(shoulder, elbow)), round = (d: number, over: number) => (over > 0 ? Math.sqrt(Math.max(0, d + 0.034) ** 2 + over * over) - 0.034 : d);
  return (x, y, z) => { const a = up([x - shoulder[0], y - shoulder[1], z - shoulder[2]]), b = low([x - elbow[0], y - elbow[1], z - elbow[2]]); return melt(round(shape(a[0], Math.min(1, a[1]), a[2]), (a[1] - 1) * 0.285), round(shape(b[0], 1 + Math.max(0, b[1]), b[2]), -b[1] * 0.265), 0.02); };
}

/** Trunk by height: half its breadth (twice), then ahead and behind of z -0.008. */
const MAN: Ring[] = [
  [0.80, 0.150, 0.150, 0.066, 0.086], [0.84, 0.163, 0.163, 0.079, 0.104], [0.88, 0.1670, 0.1670, 0.082, 0.1130], [0.92, 0.1690, 0.1690, 0.0890, 0.1140], [0.96, 0.1690, 0.1690, 0.0950, 0.1080], [1.00, 0.1640, 0.1640, 0.0980, 0.0965], [1.05, 0.1545, 0.1545, 0.0985, 0.0855],
  [1.10, 0.1485, 0.1485, 0.0990, 0.0805], [1.15, 0.1480, 0.1480, 0.1010, 0.0835], [1.21, 0.1545, 0.1545, 0.1060, 0.0930], [1.27, 0.1625, 0.1625, 0.1095, 0.1030], [1.33, 0.1665, 0.1665, 0.1060, 0.1090], [1.38, 0.1600, 0.1600, 0.0940, 0.1080], [1.42, 0.1340, 0.1340, 0.0780, 0.0970], [1.46, 0.0900, 0.0900, 0.0610, 0.0780], [1.50, 0.0600, 0.0600, 0.0540, 0.0640], [1.56, 0.0560, 0.0560, 0.0580, 0.0560],
];
/** The trunk with shoulders, but without arms and legs. */
export function trunkOf(shoulder: Vec): Field {
  const skin = outline(MAN, 0.07);
  return (x, y, z) => {
    const X = Math.abs(x), v = z + 0.008; let d = skin(X, y, v);
    if (y > 1.25) {
      d = melt(d, rod(X, y, z, [0.030, 1.492, -0.036], [shoulder[0] - 0.030, shoulder[1] + 0.014, -0.030], 0.034, 0.034), 0.05); // from neck to shoulder
      d = melt(d, rod(X, y, z, [0.020, 1.438, 0.030], [shoulder[0] - 0.012, shoulder[1] + 0.022, -0.004], 0.018, 0.022), 0.045); // collar bone
      d = melt(d, ball(X, y, z, [0.128, 1.335, -0.030], [0.044, 0.080, 0.062]), 0.05); // the sides of chest and back under the arm
    }
    if (d > 0.04 || d < -0.04) return d;
    d = bump(d, y, 1.318, 0.045, X - 0.074, v - 0.100, 0.058, 0.0090); // chest
    d = bump(d, y, 1.345, 0.070, X - 0.078, v + 0.105, 0.045, 0.0070); // shoulder blades
    d = bump(d, y, 1.22, 0.170, X, v + 0.095, 0.017, -0.0055); // the groove of the spine
    d = bump(d, y, 1.09, 0.090, X - 0.034, v + 0.082, 0.022, 0.0035);
    // The seat: full high up, running smoothly into the thighs.
    d = bump(d, y, 0.915, 0.062, X - 0.070, v + 0.108, 0.060, 0.0110);
    return bump(d, y, 0.895, 0.045, X, v + 0.115, 0.016, -0.0060);
  };
}

/** A shoe along its length: the ankle stands over z 0 and the ground is y 0. Half its breadth outside and inside, then how high and low it goes from 40 mm. */
const SHOE: Ring[] = [
  [-0.060, 0.004, 0.004, 0.004, 0.004], [-0.0575, 0.014, 0.014, 0.020, 0.014], [-0.050, 0.0260, 0.0260, 0.040, 0.018], [-0.038, 0.0335, 0.0335, 0.062, 0.020], [-0.018, 0.0380, 0.0380, 0.074, 0.021], [0.010, 0.0380, 0.0380, 0.080, 0.021], [0.036, 0.0365, 0.0360, 0.074, 0.021],
  [0.066, 0.0385, 0.0360, 0.0520, 0.021], [0.100, 0.0435, 0.0395, 0.0350, 0.020], [0.135, 0.0460, 0.0425, 0.0240, 0.019], [0.165, 0.0425, 0.0410, 0.0185, 0.018], [0.188, 0.0335, 0.0350, 0.0145, 0.016], [0.204, 0.0240, 0.0280, 0.0095, 0.013], [0.212, 0.0120, 0.0150, 0.006, 0.009], [0.2145, 0.003, 0.004, 0.003, 0.004],
];
const last = outline(SHOE, 0.10), lean = (z: number) => -0.007 * Math.max(0, Math.min(1, (z - 0.06) / 0.14)) ** 2;
const step = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Upper of the left shoe: a laced trainer, or a cycling shoe with a dial and a strap. */
export const upperOf = (racing: boolean): Field => (x, y, z) => {
  let d = last(x - lean(z), z, y - 0.040); if (d > 0.02) return Math.max(d, 0.016 - y);
  const X = Math.abs(x - lean(z)), top = step(0.055, 0.070, y);
  if (racing) {
    d -= 0.0016 * step(0.013, 0.010, Math.abs(z - 0.112 + 0.25 * x)) * step(0.040, 0.046, y) + 0.0022 * step(0.020, 0.017, X + 0.15 * (z - 0.05)) * step(0.020, 0.030, z) * step(0.105, 0.095, z); // strap over the toes, tongue
    d = Math.min(d, Math.max(Math.sqrt((x + 0.004) ** 2 + (z - 0.066) ** 2) - 0.0105, Math.abs(d) - 0.0060)); // dial
  } else {
    const lace = top * step(0.110, 0.104, z) * step(0.028, 0.036, z), rows = Math.abs((((z + y * 0.35) * 95) % 1) - 0.5) * 2;
    d -= 0.0024 * lace * step(0.024, 0.019, X) * step(0.35, 0.65, rows) + 0.0016 * lace * step(0.0195, 0.0225, X) * step(0.034, 0.031, X); // laces between two stitched edges
    d -= 0.0014 * step(0.160, 0.166, z) * step(0.058, 0.050, y) + 0.0014 * step(-0.020, -0.026, z) * step(0.075, 0.068, y); // toe cap, heel
  }
  // Opening for the foot, its rim higher at the heel, padded.
  const rim = y - 0.084 - 0.30 * Math.max(0, -z - 0.015) - 0.55 * Math.max(0, z - 0.004);
  d -= 0.0018 * Math.exp(-(((rim + 0.008) / 0.006) ** 2));
  d = -melt(-d, rod(x, y, z, [0, 0.074, -0.006], [0, 0.160, -0.012], 0.0320, 0.0390), 0.004);
  return Math.max(-melt(-d, -rim, 0.006), 0.016 - y);
};
export const soleOf = (racing: boolean): Field => (x, y, z) => {
  const s = last(x - lean(z), z, -0.012) - (racing ? 0.0004 : 0.0036), under = 0.014 * step(0.135, 0.215, z) + 0.008 * step(-0.030, -0.062, z) + (racing ? 0.004 * step(0.020, 0.045, z) * step(0.105, 0.070, z) : 0), high = racing ? 0.0185 : 0.030 + 0.007 * step(0.17, 0.21, z) + 0.006 * step(0, -0.05, z);
  return -melt(melt(-s, high - y, 0.004), y - under, 0.005) + 0.0;
};
