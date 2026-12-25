// The rider's body, sculpted as one piece in the riding position with both
// pedals forward, then bent by bones: legs that follow the pedals, arms that
// hold the bars, and hips, back and head that move with the effort.
import * as THREE from 'three';
import { headField, noise, ridge, S } from './head';
import { ball, carve, melt, rod, sculpt, type Field, type Vec } from './sculpt';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const arr = (v: THREE.Vector3): Vec => [v.x, v.y, v.z];
export const CRANK = V(0, 0.28, -0.08), CRANK_LEN = 0.17;
const THIGH = 0.45, SHIN = 0.43;

/** Middle joint of a two-part limb of lengths l1 and l2 from a to b, bent towards `pole`. */
export function joint(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) {
  const v = b.clone().sub(a), d = Math.min(v.length(), (l1 + l2) * 0.999);
  v.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const side = pole.clone().addScaledVector(v, -pole.dot(v)).normalize();
  return a.clone().addScaledVector(v, along).addScaledVector(side, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
}

/** Where a leg's joints are for a crank angle; side 1 is the rider's left. */
export function leg(angle: number, side: number, hips?: THREE.Matrix4) {
  const pedal = V(side * 0.118, CRANK.y - Math.sin(angle) * CRANK_LEN, CRANK.z + Math.cos(angle) * CRANK_LEN);
  // The heel drops through the push and lifts through the pull.
  const toe = 0.24 + 0.22 * Math.sin(angle - 0.35), shoe = pedal.clone().add(V(0, 0.046, -0.05));
  const ankle = shoe.clone().add(V(0, 0.052 * Math.cos(toe) + 0.045 * Math.sin(toe), -0.045 * Math.cos(toe) + 0.052 * Math.sin(toe)));
  const hip = V(side * 0.088, 0.985, -0.225);
  if (hips) hip.applyMatrix4(hips);
  // Knees swing out a little at the top of the stroke and in on the way down.
  const knee = joint(hip, ankle, THIGH, SHIN, V(side * 0.04 + (hips ? side * 0.045 * Math.sin(-angle - 0.3) : 0), 0.3, 1));
  return { hip, knee, ankle, shoe, toe };
}

const REST = 0;
const rest = leg(REST, 1), HIP = arr(rest.hip);
const KNEE = arr(rest.knee), ANKLE = arr(rest.ankle);
const along = (a: Vec, b: Vec, t: number, o: Vec = [0, 0, 0]): Vec => [a[0] + (b[0] - a[0]) * t + o[0], a[1] + (b[1] - a[1]) * t + o[1], a[2] + (b[2] - a[2]) * t + o[2]];
/** Directions square to a limb: forwards of it. */
const front = (a: Vec, b: Vec): THREE.Vector3 => { const d = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); return V(1, 0, 0).cross(d).normalize(); };
const TF = front(HIP, KNEE), SF = front(KNEE, ANKLE);
if (TF.y < 0) TF.negate();
if (SF.z < 0) SF.negate();
const off = (f: THREE.Vector3, d: number, x = 0): Vec => [x + f.x * d, f.y * d, f.z * d];

const SHOULDER: Vec = [0.172, 1.362, 0.098], GRIP: Vec = [0.212, 0.985, 0.478];
const HAND = GRIP, ELBOW = arr(joint(V(...SHOULDER), V(...HAND), 0.285, 0.265, V(0.75, -0.45, -0.45)));

// Muscles, on the left side; the right is its mirror image.
const upperLeg: Field = (x, y, z) => {
  let d = rod(x, y, z, along(HIP, KNEE, 0.05), along(HIP, KNEE, 0.62), 0.080, 0.064, 1.02);
  d = melt(d, rod(x, y, z, along(HIP, KNEE, 0.5), along(HIP, KNEE, 0.98), 0.063, 0.045), 0.05);
  d = melt(d, rod(x, y, z, along(HIP, KNEE, 0.12, off(TF, 0.026)), along(HIP, KNEE, 0.80, off(TF, 0.014)), 0.056, 0.040), 0.04); // quadriceps
  d = melt(d, rod(x, y, z, along(HIP, KNEE, 0.10, off(TF, -0.030)), along(HIP, KNEE, 0.86, off(TF, -0.016)), 0.054, 0.032), 0.04); // hamstrings
  d = melt(d, ball(x, y, z, along(HIP, KNEE, 0.84, off(TF, 0.012, -0.026)), [0.026, 0.034, 0.045]), 0.035); // above the knee, inside
  d = melt(d, ball(x, y, z, along(HIP, KNEE, 0.78, off(TF, 0.014, 0.026)), [0.026, 0.034, 0.055]), 0.035);
  return d;
};
const lowerLeg: Field = (x, y, z) => {
  let d = ball(x, y, z, along(HIP, KNEE, 1.0, off(TF, 0.004)), [0.040, 0.041, 0.041]);
  d = melt(d, rod(x, y, z, along(KNEE, ANKLE, 0.02), along(KNEE, ANKLE, 0.45, off(SF, 0.004)), 0.041, 0.036), 0.022);
  d = melt(d, rod(x, y, z, along(KNEE, ANKLE, 0.45, off(SF, 0.004)), along(KNEE, ANKLE, 1.0), 0.037, 0.028), 0.03);
  d = melt(d, rod(x, y, z, along(KNEE, ANKLE, 0.13, off(SF, -0.024, -0.016)), along(KNEE, ANKLE, 0.42, off(SF, -0.024, -0.012)), 0.032, 0.027), 0.022); // calf, inner head
  d = melt(d, rod(x, y, z, along(KNEE, ANKLE, 0.11, off(SF, -0.022, 0.018)), along(KNEE, ANKLE, 0.38, off(SF, -0.024, 0.014)), 0.031, 0.025), 0.022); // and outer head
  d = melt(d, rod(x, y, z, along(KNEE, ANKLE, 0.45, off(SF, -0.024)), along(KNEE, ANKLE, 0.98, off(SF, -0.020)), 0.020, 0.012), 0.030); // tendon
  d = melt(d, rod(x, y, z, along(KNEE, ANKLE, 0.10, off(SF, 0.020, 0.012)), along(KNEE, ANKLE, 0.60, off(SF, 0.010, 0.006)), 0.022, 0.018), 0.025); // shin
  d = melt(d, ball(x, y, z, along(HIP, KNEE, 1.0, off(TF, 0.026)), [0.023, 0.026, 0.026]), 0.026); // kneecap
  d = melt(d, ball(x, y, z, along(KNEE, ANKLE, 0.98, [0.026, 0, 0]), [0.012, 0.016, 0.014]), 0.014);
  return melt(d, ball(x, y, z, along(KNEE, ANKLE, 0.96, [-0.026, 0, 0]), [0.012, 0.016, 0.014]), 0.014);
};
const arm: Field = (x, y, z) => {
  let d = ball(x, y, z, SHOULDER, [0.053, 0.057, 0.059]);
  d = melt(d, rod(x, y, z, along(SHOULDER, ELBOW, 0.1), along(SHOULDER, ELBOW, 1), 0.045, 0.034), 0.04);
  d = melt(d, rod(x, y, z, along(SHOULDER, ELBOW, 0.30, [0, 0.013, 0.016]), along(SHOULDER, ELBOW, 0.74, [0, 0.010, 0.013]), 0.034, 0.028), 0.03); // biceps
  d = melt(d, rod(x, y, z, along(SHOULDER, ELBOW, 0.22, [0.008, -0.014, -0.018]), along(SHOULDER, ELBOW, 0.72, [0.004, -0.010, -0.014]), 0.034, 0.024), 0.03); // triceps
  d = melt(d, ball(x, y, z, ELBOW, [0.029, 0.030, 0.030]), 0.014);
  d = melt(d, ball(x, y, z, along(SHOULDER, ELBOW, 1.02, [0.012, -0.006, -0.016]), [0.013, 0.014, 0.014]), 0.016); // point of the elbow
  d = melt(d, rod(x, y, z, along(ELBOW, HAND, 0.06, [0.006, 0.006, 0]), along(ELBOW, HAND, 0.46, [0.002, 0.002, 0]), 0.0300, 0.0305), 0.016);
  d = melt(d, rod(x, y, z, along(ELBOW, HAND, 0.10, [0.012, 0.009, 0.004]), along(ELBOW, HAND, 0.42, [0.010, 0.010, 0.004]), 0.021, 0.017), 0.022); // muscle over the outside of the forearm
  d = melt(d, rod(x, y, z, along(ELBOW, HAND, 0.40), along(ELBOW, HAND, 0.90), 0.0305, 0.0225, 1.14), 0.035);
  return d;
};
const hand: Field = (x, y, z) => {
  let d = rod(x, y, z, along(ELBOW, HAND, 0.80), along(ELBOW, HAND, 0.98), 0.0235, 0.0225, 1.12);
  d = melt(d, rod(x, y, z, [HAND[0], HAND[1], HAND[2]], [HAND[0] + 0.004, HAND[1] - 0.004, HAND[2] + 0.050], 0.021, 0.022, 1.45), 0.02); // back of the hand
  // Four fingers curl round the outside of the hood, the thumb inside it.
  for (let f = 0; f < 4; f++) {
    const z0 = HAND[2] + 0.066 - f * 0.0185, y0 = HAND[1] + 0.002 - f * 0.002, x0 = HAND[0] + 0.030 - Math.abs(f - 1.2) * 0.001;
    const a: Vec = [x0, y0, z0], b: Vec = [x0 + 0.013, y0 - 0.030, z0 + 0.007], c: Vec = [x0 + 0.002, y0 - 0.052, z0 + 0.010], e: Vec = [x0 - 0.016, y0 - 0.058, z0 + 0.010];
    const q = Math.min(rod(x, y, z, a, b, 0.0100, 0.0088), rod(x, y, z, b, c, 0.0088, 0.0080), rod(x, y, z, c, e, 0.0080, 0.0070));
    d = melt(d, q, 0.008);
  }
  const t: Vec = [HAND[0] - 0.030, HAND[1] - 0.002, HAND[2] + 0.030];
  d = melt(d, rod(x, y, z, [HAND[0] - 0.014, HAND[1], HAND[2] + 0.012], t, 0.018, 0.0125), 0.014);
  return melt(d, rod(x, y, z, t, [HAND[0] - 0.034, HAND[1] - 0.024, HAND[2] + 0.056], 0.0115, 0.0090), 0.008);
};
const trunk: Field = (x, y, z) => {
  const X = Math.abs(x);
  let d = rod(x, y, z, [0, 1.035, -0.205], [0, 1.155, -0.115], 0.102, 0.099, 1.45);
  d = melt(d, rod(x, y, z, [0, 1.155, -0.115], [0, 1.285, 0.018], 0.099, 0.114, 1.42), 0.05);
  d = melt(d, rod(x, y, z, [0, 1.285, 0.018], [0, 1.372, 0.112], 0.114, 0.082, 1.48), 0.05);
  d = melt(d, ball(X, y, z, [0.108, 1.325, 0.018], [0.060, 0.085, 0.082]), 0.05); // shoulder blades and flanks
  d = melt(d, ball(X, y, z, [0.070, 1.285, 0.105], [0.070, 0.052, 0.052]), 0.045); // chest
  d = melt(d, rod(X, y, z, [0.03, 1.425, 0.150], [0.150, 1.388, 0.098], 0.050, 0.040), 0.06); // neck to shoulder
  d = melt(d, rod(X, y, z, [0.012, 1.10, -0.235], [0.016, 1.32, -0.02], 0.030, 0.034), 0.05); // either side of the spine
  return d;
};
const seat: Field = (x, y, z) => {
  const X = Math.abs(x);
  let d = rod(x, y, z, [0, 1.00, -0.225], [0, 1.09, -0.170], 0.092, 0.098, 1.42);
  d = melt(d, ball(X, y, z, [0.074, 0.975, -0.268], [0.074, 0.078, 0.078]), 0.05);
  return melt(d, ball(X, y, z, [0.095, 1.00, -0.205], [0.066, 0.075, 0.080]), 0.05);
};
const neck: Field = (x, y, z) => rod(x, y, z, [0, 1.40, 0.150], [0, 1.55, 0.226], 0.060, 0.052);

const bareHead = headField(0);
export const face: Field = (x, y, z) => melt(bareHead(x, y, z), neck(x, y, z), 0.03);

// Clothes follow the body a few millimetres out, with folds where it bends.
/** Cut a shape off where `b` is above 0, with a rounded edge as of a sewn hem. */
const hem = (a: number, b: number) => -melt(-a, -b, 0.007);
const jersey: Field = (x, y, z) => {
  const X = Math.abs(x), back = (y - 1.085) * 0.73 + (z + 0.195) * 0.68;
  let d = melt(trunk(x, y, z), arm(X, y, z), 0.03);
  d = melt(d, seat(x, y, z), 0.05) - 0.0055 - 0.0045 * Math.max(0, Math.min(1, (0.10 - back) * 12));
  // A band stands up round the neck.
  const up = (y - 1.448) * 0.892 + (z - 0.180) * 0.452;
  d = melt(d, neck(x, y, z) - 0.0068 - 0.0012 * Math.max(0, Math.min(1, (up + 0.004) * 300)), 0.014);
  const belly = Math.exp(-(((back - 0.10) / 0.09) ** 2)) * Math.max(0, Math.min(1, (z - 0.45 * y + 0.60) * 8)), pit = Math.exp(-((X - 0.150) ** 2 + (y - 1.30) ** 2 + (z - 0.085) ** 2) / 0.0045);
  const armT = ((X - SHOULDER[0]) * (ELBOW[0] - SHOULDER[0]) + (y - SHOULDER[1]) * (ELBOW[1] - SHOULDER[1]) + (z - SHOULDER[2]) * (ELBOW[2] - SHOULDER[2])) / 0.0812;
  if (d < 0.025 && d > -0.025) {
    const side = x > 0 ? 1.3 : 6.1, ahead = (z + 0.195) * 0.73 - (y - 1.085) * 0.68, u = X - 0.155, v = Math.hypot(y - 1.315, z - 0.060), r_ = Math.hypot(u, v), across = S(0.03, 0.07, ahead);
    // Cloth is pulled tight from the armpits over the shoulder blades and gathers where the belly folds.
    d -= 0.0095 * ridge(noise(Math.atan2(u, back - 0.21) * 3.2 + side, r_ * 8, side + (ahead > 0.02 ? 4 : 0))) * Math.exp(-r_ / 0.075) * S(0.01, 0.05, r_) + 0.0030 * pit;
    d -= 0.0100 * belly * ridge(noise(x * 7 + 3, back * 30 + 1.5 * noise(x * 11, 1, 2), 5));
    d -= 0.0055 * (1 - across) * ridge(noise(x * 5 + 9, back * 15 + X * 9, 8)) * S(0.20, 0.10, back) * S(0.02, 0.07, back);
    d -= 0.0040 * ridge(noise(X * 16 + side, back * 6, 11 + side)) * S(0.05, 0.12, X) * S(0.26, 0.16, back);
    if (X > 0.13) d -= 0.0065 * ridge(noise(armT * 7 + z * 24, y * 16 + side, side)) * S(0.05, 0.35, armT) * S(0.70, 0.55, armT);
  }
  // Three pockets low on the back.
  if (z < 0.06 && back < 0.16 && back > -0.02) {
    const w = Math.max(0, 1 - Math.max(0, X - 0.108) * 90), top = 1 / (1 + Math.exp((back - 0.128) * 900)), behind = 1 / (1 + Math.exp((z - 0.9 * (y - 1.24)) * 300));
    d -= 0.0055 * w * top * behind * (1 - 0.75 * Math.exp(-(((X - 0.037) / 0.0028) ** 2)));
  }
  // Hem, collar and sleeve ends.
  d = hem(hem(d, -(back + 0.018 - 0.085 * Math.min(1, Math.max(0, (z + 0.17) * 5)))), up - 0.017);
  if (X > 0.12) d = hem(d, (armT - 0.60) * 0.285);
  return d;
};
const bibs: Field = (x, y, z) => {
  const X = Math.abs(x), t = ((X - HIP[0]) * (KNEE[0] - HIP[0]) + (y - HIP[1]) * (KNEE[1] - HIP[1]) + (z - HIP[2]) * (KNEE[2] - HIP[2])) / (THIGH * THIGH);
  let d = melt(melt(seat(x, y, z), upperLeg(X, y, z), 0.045), trunk(x, y, z), 0.05) - 0.002;
  const crease = Math.exp(-(((t - 0.10) / 0.10) ** 2));
  if (d < 0.02 && d > -0.02) d -= 0.0060 * crease * ridge(noise(t * 13, X * 14 + z * 9, x > 0 ? 3 : 8)) + 0.0022 * ridge(noise(X * 16, t * 7, z * 12 + 5)) * S(0.72, 0.5, t);
  // A raised gripper band at the hem.
  d -= 0.0012 * Math.max(0, Math.min(1, (t - 0.655) * 160));
  return Math.max(hem(d, (t - 0.735) * THIGH), y * 0.8 + z * 0.55 - 0.905);
};
const skinLeg: Field = (x, y, z) => {
  const X = Math.abs(x), t = ((X - HIP[0]) * (KNEE[0] - HIP[0]) + (y - HIP[1]) * (KNEE[1] - HIP[1]) + (z - HIP[2]) * (KNEE[2] - HIP[2])) / (THIGH * THIGH);
  return Math.max(melt(upperLeg(X, y, z), lowerLeg(X, y, z), 0.018), (0.68 - t) * THIGH);
};
const shinT = (x: number, y: number, z: number) => ((x - KNEE[0]) * (ANKLE[0] - KNEE[0]) + (y - KNEE[1]) * (ANKLE[1] - KNEE[1]) + (z - KNEE[2]) * (ANKLE[2] - KNEE[2])) / (SHIN * SHIN);
const sock: Field = (x, y, z) => { const X = Math.abs(x), t = shinT(X, y, z); return Math.max(lowerLeg(X, y, z) - 0.0028 - 0.0008 * Math.max(0, Math.sin(t * 190)) * (t < 0.70 ? 1 : 0), (0.655 - t) * SHIN); };
const skinArm: Field = (x, y, z) => arm(Math.abs(x), y, z);
const wristT = (x: number, y: number, z: number) => ((x - ELBOW[0]) * (HAND[0] - ELBOW[0]) + (y - ELBOW[1]) * (HAND[1] - ELBOW[1]) + (z - ELBOW[2]) * (HAND[2] - ELBOW[2])) / 0.0702;
const glove: Field = (x, y, z) => {
  const X = Math.abs(x), tips = (HAND[1] - 0.026 - y) * 0.95 + Math.max(0, HAND[0] + 0.01 - X) * 0.0;
  return Math.max(hand(X, y, z) - 0.0022, (0.90 - wristT(X, y, z)) * 0.265, tips);
};
const fingers: Field = (x, y, z) => hand(Math.abs(x), y, z);

/** Shoe in its own space: sole at the bottom, toes towards +z. */
export const upper: Field = (x, y, z) => {
  let d = rod(x, y, z, [0, 0.006, -0.066], [0, 0.002, 0.010], 0.033, 0.032, 1.02);
  d = melt(d, rod(x, y, z, [0.002, 0.000, 0.010], [-0.004, -0.008, 0.112], 0.033, 0.0215, 1.30), 0.03);
  d = melt(d, rod(x, y, z, [0, 0.050, -0.048], [0, 0.020, 0.046], 0.034, 0.022, 1.02), 0.03);
  d = carve(d, rod(x, y, z, [0, 0.050, -0.048], [0, 0.110, -0.050], 0.0285, 0.036), 0.004);
  // Straps cross the instep.
  const strap = Math.max(0, 1 - Math.abs(Math.abs(z - 0.030 + y * 0.35) - 0.016) * 130) * Math.max(0, Math.min(1, (y - 0.004) * 200));
  return Math.max(d - 0.0016 * strap, y - 0.066, -0.030 - y);
};
export const sole: Field = (x, y, z) => Math.max(upper(x, Math.max(-0.028, Math.min(-0.012, y + 0.012)), z) - 0.0018, y + 0.0275, -0.0375 - 0.02 * Math.max(0, z - 0.06) * 2 - y);

export type Limb = ReturnType<typeof leg> & { /** Turn of the sole to lie flat beside a leaning bike, and of the toes outwards. */ roll?: number; yaw?: number };
/** The left foot on its way to the ground: how far, where to, and the slant of the ground there. */
export interface Planted { share: number; shoe: THREE.Vector3; roll: number }
export type Part = 'jersey' | 'bib' | 'skin' | 'sock' | 'glove' | 'upper' | 'sole';

// Bones: hips, chest, head, then thigh, shin, foot of each leg, then upper arm, forearm, hand of each arm, and last
// the first two fingers of each hand, that reach for the brake.
const KNUCKLE: Vec = [HAND[0] + 0.030, HAND[1], HAND[2] + 0.057];
const HIPS = 0, CHEST = 1, HEAD = 2, LEGS = 3, ARMS = 9, FINGERS = 15;

/** Share of each vertex that moves with each bone. */
function weigh(g: THREE.BufferGeometry, of: Field) {
  const top = of === jersey, shorts = of === bibs, neckUp = of === face;
  const p = g.attributes.position, idx = new Uint16Array(p.count * 4), w = new Float32Array(p.count * 4);
  // Along a limb, 0 to 1, and the distance from its middle line.
  const limb = (x: number, y: number, z: number, a: Vec, b: Vec) => {
    const u = b[0] - a[0], v = b[1] - a[1], q = b[2] - a[2], t = ((x - a[0]) * u + (y - a[1]) * v + (z - a[2]) * q) / (u * u + v * v + q * q), c = Math.max(0, Math.min(1, t));
    return [t, Math.hypot(x - a[0] - u * c, y - a[1] - v * c, z - a[2] - q * c)];
  };
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i), right = p.getX(i) > 0 ? 0 : 3;
    const tx = KNEE[0] - HIP[0], ty = KNEE[1] - HIP[1], tz = KNEE[2] - HIP[2], t = ((x - HIP[0]) * tx + (y - HIP[1]) * ty + (z - HIP[2]) * tz) / (THIGH * THIGH);
    const far = Math.hypot(x - HIP[0] - tx * t, y - HIP[1] - ty * t, z - HIP[2] - tz * t);
    let thigh = S(-0.14, 0.34, t) * (1 - S(0.105, 0.165, far)) * S(-0.004, 0.045, x), shin = 0, foot = 0;
    // The arm fades into the chest around the shoulder; everything out by the bars is arm.
    const [up, upFar] = limb(x, y, z, SHOULDER, ELBOW), [low] = limb(x, y, z, ELBOW, HAND), bars = z > 0.36 && y > 0.88 && y < 1.2;
    let reach = bars || (low > 0.12 && y > 0.9 && x > 0.17) ? 1 : y > 1.0 ? S(-0.25, 0.42, up) * (1 - S(0.066, 0.115, upFar)) : 0;
    // Clothes go with what they are worn on: sleeves with the upper arm, shorts with the thighs, and nothing with a limb that only passes by.
    if (top) reach = y > 1.0 ? S(-0.25, 0.42, up) * (1 - S(0.070, 0.120, upFar)) : 0; else if (shorts || neckUp) reach = 0;
    if (reach > 0 || top || neckUp) thigh = 0;
    const s = shinT(x, y, z);
    if (shorts) { if (t > 0.45) thigh = Math.max(thigh, S(0.45, 0.62, t)); } else if (!top && !neckUp) {
    if (!reach && y < 0.93 && t > 0.6) { const bend = S(-0.10, 0.115, s * (t > 1.12 ? 1.4 : 1)) * S(0.74, 0.88, t); shin = bend; thigh = 1 - shin; }
    if (y < 0.55) { foot = S(0.93, 1.04, s); shin = 1 - foot; thigh = 0; } }
    const fore = top ? 0 : bars ? 1 : S(-0.13, 0.13, low), hand_ = S(0.86, 1.0, low), down = HAND[1] - y;
    const pull = bars && z > HAND[2] + 0.0385 + down * 0.17 ? S(-0.002, 0.014, down) * (down > 0.026 ? S(0, 0.006, x - HAND[0]) : S(0.016, 0.026, x - HAND[0])) : 0;
    const rest = 1 - thigh - shin - foot - reach, head = S(1.43, 1.525, y + 0.25 * (z - 0.17)) * (1 - S(0.10, 0.14, x)), chest = S(1.0, 1.27, y + 0.3 * (z + 0.1));
    const list = [[HIPS, rest * (1 - chest) * (1 - head)], [CHEST, rest * chest * (1 - head)], [HEAD, rest * head], [LEGS + right, thigh], [LEGS + 1 + right, shin], [LEGS + 2 + right, foot],
      [ARMS + right, reach * (1 - fore)], [ARMS + 1 + right, reach * fore * (1 - hand_)], [ARMS + 2 + right, reach * fore * hand_ * (1 - pull)], [FINGERS + (right ? 1 : 0), reach * fore * hand_ * pull]].filter((q) => q[1] > 0.001).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = list.reduce((a, q) => a + q[1], 0);
    list.forEach(([b, v], k) => { idx[i * 4 + k] = b; w[i * 4 + k] = v / sum; });
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4));
  return g;
}

const SADDLE = V(0, 0.97, -0.25), WAIST = V(0, 1.05, -0.18), NAPE = V(0, 1.44, 0.17), STEERER = V(0, 0.83, 0.34);
export const ARM = [0.285, 0.265] as const;

/** What the rider is doing. All but the angles run from 0 to 1. */
export interface Doing {
  /** Crank angle, with the left pedal straight ahead at 0. */
  angle: number;
  /** How briskly the legs turn, how hard they push, and how far the rider has stood up. */
  effort: number; hard: number; stand: number;
  /** Turn of the bars and lean of the bike, positive to the left. */
  steer: number; lean: number;
  /** 0 riding to 1 standing astride the bike with the left foot on the ground. */
  down?: number;
  /** Seconds, and breaths so far. */
  time: number; breaths: number;
}
export interface Posture { hips: THREE.Matrix4; chest: THREE.Matrix4; head: THREE.Matrix4; /** Turn of the hands with the bars. */ steer: number; /** Tilt of the bike under the rider. */ rock: number; /** How far the fingers are on the brakes. */ brake?: number }

/** Where hips, chest and head go: each matrix moves the body as sculpted to where it is now. */
/**
 * Where a rider looks from one moment to the next: mostly ahead, now and then to a side, down at the bars or up the road.
 * Turn to the left and tilt downwards, in radians.
 */
export function glance(time: number): { turn: number; down: number } {
  const span = 4.6, at = (k: number) => {
    const r = (s: number) => { const v = Math.sin(k * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); }, what = r(1);
    if (what < 0.36) return [(r(2) < 0.5 ? -1 : 1) * (0.26 + 0.30 * r(3)), 0.03];
    if (what < 0.54) return [0.05 * (r(2) - 0.5), 0.24 + 0.10 * r(3)];
    return [0.16 * (r(2) - 0.5), -0.05 + 0.09 * r(3)];
  };
  // A look lasts a while and the head gets there in about half a second, easing at both ends.
  const k = Math.floor(time / span), start = 0.9 * Math.abs(Math.sin(k * 5.3)), t = Math.min(1, Math.max(0, (time - k * span - start) / 0.65)), e = t * t * t * (t * (t * 6 - 15) + 10), a = at(k - 1), b = at(k);
  return { turn: a[0] + (b[0] - a[0]) * e, down: a[1] + (b[1] - a[1]) * e };
}

/** How far the bike leans to the left when its rider stands with a foot down. */
export const OVER = 0.13;

export function posture(d: Doing): Posture {
  const { effort: e, hard: h, stand: st, down = 0 } = d, s = Math.sin(d.angle), c = Math.cos(d.angle), twice = (lag: number) => Math.cos(2 * d.angle - lag);
  // Pushing down on one side tips the bike to the other; the rider stays over the wheels.
  const rock = e * (0.005 + 0.012 * h * (1 - st) + 0.085 * st) * Math.cos(d.angle - 0.35);
  // Nobody sits perfectly still: slow shifts that never quite repeat.
  const drift = Math.sin(d.time * 0.53) * 0.6 + Math.sin(d.time * 0.31 + 2) * 0.4, breath = Math.sin(d.breaths * Math.PI * 2);
  const move = (from: THREE.Vector3, to: THREE.Vector3, x: number, y: number, z: number, size = 1) => new THREE.Matrix4()
    .compose(to, new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ')), V(size, size, size)).multiply(new THREE.Matrix4().makeTranslation(-from.x, -from.y, -from.z));
  // The hips rock towards the leg that is reaching down.
  const hips = move(SADDLE, SADDLE.clone().add(V(rock * 0.9 + 0.007 * e * s * (1 - st), st * (0.062 + 0.010 * twice(0.6)) + 0.002 * e * twice(0), st * 0.19)).add(V(0.012 * down, -0.052 * down + 0.03 * Math.sin(Math.PI * down), 0.205 * down)),
    st * 0.12 + 0.010 * h, 0.030 * e * c, -0.042 * e * (1 + 0.35 * h) * s - rock * 0.8 + (OVER + 0.012 * drift) * down);
  // The back gives with every push, twice a turn; the shoulders answer the hips and dip over the pushing leg.
  const pitch = 0.035 + 0.045 * h * (1 - st) + (0.010 + 0.012 * h) * e * twice(0.5) + 0.007 * breath + 0.35 * Math.abs(d.steer) - 0.36 * down;
  const chest = move(WAIST, WAIST.clone().applyMatrix4(hips), pitch, 0.8 * d.steer - (0.026 + 0.02 * h) * e * c + 0.010 * drift,
    (0.020 + 0.016 * h) * e * Math.sin(d.angle - 0.4) - 0.022 * e * (1 - st) * Math.cos(d.angle - 0.3) - rock * 0.7 + 0.006 * drift + OVER * 0.9 * down, 1 + 0.008 * breath);
  // The head rides on the shoulders: it nods with each push and tips from side to side, undoing only part of what the body does.
  // It looks into the turn, and looks about when the road is straight and the effort allows.
  const look = glance(d.time), free = (1 - 0.55 * h) * (1 - Math.min(1, Math.abs(d.lean) * 5)) * (1 - 0.6 * st);
  const head = move(NAPE, NAPE.clone().applyMatrix4(chest), 0.35 * pitch - 0.012 + (0.020 + 0.024 * h) * e * twice(1.3) + 0.05 * h + 0.012 * breath + look.down * (0.4 + 0.6 * free) + 0.014 * Math.sin(d.time * 0.37 + 1),
    0.9 * d.steer + 0.45 * d.lean + look.turn * free + 0.018 * e * c + 0.030 * drift, 0.55 * d.lean - rock * 0.6 + (0.024 + 0.014 * h) * e * Math.sin(d.angle - 0.7) - 0.12 * look.turn * free + 0.012 * drift + OVER * down);
  return { hips, chest, head, steer: d.steer, rock };
}
const AS_SCULPTED: Posture = { hips: new THREE.Matrix4(), chest: new THREE.Matrix4(), head: new THREE.Matrix4(), steer: 0, rock: 0 };

/** Shoulder, elbow and hand on one side; the hand holds the bars. */
export function armOf(p: Posture, side: number) {
  const shoulder = V(SHOULDER[0] * side, SHOULDER[1], SHOULDER[2]).applyMatrix4(p.chest);
  const hand = V(HAND[0] * side, HAND[1], HAND[2]).sub(STEERER).applyAxisAngle(V(0, 1, 0), p.steer).add(STEERER);
  return { shoulder, hand, elbow: joint(shoulder, hand, ARM[0], ARM[1], V(0.75 * side, -0.45, -0.45)) };
}

/** Bone that sits at `a` and points to `b`. */
function aim(bone: THREE.Bone, a: THREE.Vector3, b: THREE.Vector3) {
  const y = b.clone().sub(a).normalize(), z = V(1, 0, 0).cross(y).normalize(), x = y.clone().cross(z);
  bone.position.copy(a);
  bone.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

export class Body {
  readonly group = new THREE.Group();
  private bones = Array.from({ length: 17 }, () => new THREE.Bone());
  private shoes: THREE.Group[] = [];
  /** Head and neck. */
  readonly face: THREE.SkinnedMesh;
  private shapes: THREE.BufferGeometry[] = [];

  /** `same` is a body already made, whose shapes are shared. `coarse` above 1 makes people for the distance, with fewer triangles. */
  constructor(material: (part: Part) => THREE.Material, same?: Body, coarse = 1) {
    this.pose(REST, AS_SCULPTED, REST);
    this.bones.forEach((b) => { this.group.add(b); b.updateMatrixWorld(true); });
    const skeleton = new THREE.Skeleton(this.bones);
    const add = (f: Field, lo: Vec, hi: Vec, cell: number, part: Part) => {
      const g = same?.shapes[this.shapes.length] ?? weigh(sculpt(f, lo, hi, cell * coarse), f), mesh = new THREE.SkinnedMesh(g, material(part));
      this.shapes.push(g);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.7); // roomy: bones move the body about inside it
      mesh.bind(skeleton, new THREE.Matrix4());
      this.group.add(mesh);
      return mesh;
    };
    add(jersey, [-0.36, 1.03, -0.36], [0.36, 1.50, 0.31], 0.0058, 'jersey');
    add(bibs, [-0.22, KNEE[1] - 0.02, Math.min(-0.38, KNEE[2] - 0.12)], [0.22, 1.18, Math.max(-0.06, KNEE[2] + 0.02)], 0.0062, 'bib');
    this.face = add(face, [-0.10, 1.42, 0.10], [0.10, 1.72, 0.37], 0.0030, 'skin');
    const legLow = Math.min(KNEE[1], ANKLE[1]);
    add(skinLeg, [-0.20, legLow + 0.05, -0.16], [0.20, KNEE[1] + 0.12, KNEE[2] + 0.09], 0.0060, 'skin');
    add(sock, [-0.17, ANKLE[1] - 0.05, ANKLE[2] - 0.07], [0.17, KNEE[1], KNEE[2]], 0.0050, 'sock');
    const e = Math.max(ELBOW[0], HAND[0]) + 0.07;
    add(skinArm, [-e, 0.94, 0.02], [e, 1.40, 0.50], 0.0058, 'skin');
    add(fingers, [-0.29, 0.90, 0.40], [0.29, 1.03, 0.58], 0.0034, 'skin');
    add(glove, [-0.29, 0.90, 0.40], [0.29, 1.03, 0.58], 0.0034, 'glove');
    const up = same?.shapes[this.shapes.length] ?? sculpt(upper, [-0.06, -0.04, -0.12], [0.06, 0.075, 0.15], 0.0034 * coarse), low = same?.shapes[this.shapes.length + 1] ?? sculpt(sole, [-0.06, -0.05, -0.12], [0.06, -0.02, 0.15], 0.0034 * coarse);
    this.shapes.push(up, low);
    for (let i = 0; i < 2; i++) {
      const shoe = new THREE.Group();
      for (const [g, part] of [[up, 'upper'], [low, 'sole']] as const) { const m = new THREE.Mesh(g, material(part)); m.castShadow = m.receiveShadow = true; shoe.add(m); }
      this.shoes.push(shoe);
      this.group.add(shoe);
    }
  }

  /** Hang something on the head, placed in the body's own coordinates. */
  wear(o: THREE.Object3D) { this.bones[HEAD].add(o); }

  /** `other` sets the right leg's angle; opposite the left one unless given. */
  pose(angle: number, p: Posture, other = angle + Math.PI, foot?: Planted) {
    this.set(p, [1, -1].map((side, i) => {
      const l: Limb = leg(i ? other : angle, side, p === AS_SCULPTED ? undefined : p.hips);
      if (!foot || i || foot.share <= 0) return l;
      // Off the pedal, out to the side and down.
      const k = foot.share, arc = Math.sin(Math.PI * k), shoe = l.shoe.clone().lerp(foot.shoe, k).add(V(0.05 * arc, 0.035 * arc, 0));
      return { ...stepLeg(l.hip, shoe, l.toe * (1 - k), side), roll: foot.roll * k, yaw: 0.2 * k };
    }), [1, -1].map((side) => armOf(p, side)));
    for (const i of [0, 1]) this.bones[ARMS + i * 3 + 2].quaternion.setFromAxisAngle(V(0, 1, 0), p.steer);
    // Two fingers stretch out over the lever, then draw it in.
    const b = p.brake ?? 0; [1, -1].forEach((side, i) => { const h = this.bones[ARMS + i * 3 + 2], f = this.bones[FINGERS + i]; f.quaternion.copy(h.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.62 * b)); f.position.set(KNUCKLE[0] * side - HAND[0] * side, KNUCKLE[1] - HAND[1], KNUCKLE[2] - HAND[2]).applyQuaternion(h.quaternion).add(h.position); });
  }

  /** Put every bone in its place: left side first. Hands follow their forearms. */
  set(p: Pick<Posture, 'hips' | 'chest' | 'head'>, legs: Limb[], arms: ReturnType<typeof armOf>[]) {
    ([[HIPS, p.hips], [CHEST, p.chest], [HEAD, p.head]] as const).forEach(([i, m]) => m.decompose(this.bones[i].position, this.bones[i].quaternion, this.bones[i].scale));
    [0, 1].forEach((i) => {
      const l = legs[i], o = LEGS + i * 3, a = arms[i], q = ARMS + i * 3;
      aim(this.bones[o], l.hip, l.knee); aim(this.bones[o + 1], l.knee, l.ankle);
      this.bones[o + 2].position.copy(l.ankle); this.bones[o + 2].rotation.x = l.toe;
      if (this.shoes[i]) { this.shoes[i].position.copy(l.shoe); this.shoes[i].rotation.set(l.toe, l.yaw ?? 0, l.roll ?? 0, 'YXZ'); }
      aim(this.bones[q], a.shoulder, a.elbow); aim(this.bones[q + 1], a.elbow, a.hand);
      this.bones[q + 2].position.copy(a.hand);
      this.bones[q + 2].quaternion.setFromUnitVectors(V(i ? -FOREARM.x : FOREARM.x, FOREARM.y, FOREARM.z), a.hand.clone().sub(a.elbow).normalize());
    });
  }
}
/** Which way the left forearm points in the riding position. */
const FOREARM = V(...HAND).sub(V(...ELBOW)).normalize();
/** Joints of a leg whose hip and shoe are where they are, with the toes pointing down by `toe`. */
export function stepLeg(hip: THREE.Vector3, shoe: THREE.Vector3, toe: number, side: number) {
  const ankle = shoe.clone().add(V(0, 0.052 * Math.cos(toe) + 0.045 * Math.sin(toe), -0.045 * Math.cos(toe) + 0.052 * Math.sin(toe)));
  return { hip, knee: joint(hip, ankle, THIGH, SHIN, V(side * 0.06, 0.1, 1)), ankle, shoe, toe };
}
