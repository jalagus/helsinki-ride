// Sculptures in the gardens of the two museums on Kuusisaari: simple likenesses in their material, size and stance, after photographs. Places are those the museums and the city give.
import * as THREE from 'three';
import { ball, carve, type Field, melt, rod as limb, sculpt, type Vec } from '../../game/sculpt';
import type { Thing } from '../kasinonranta';
import { dress, join, rod, soft, type Stuff, turned } from '../propKit';

const BRONZE: Stuff = ['#4a3d2c', 0.42, 0.72, 0], GREEN: Stuff = ['#5c6552', 0.62, 0.45, 0], BLACK: Stuff = ['#4a4234', 0.4, 0.6, 0], STEEL: Stuff = ['#b9bdbe', 0.2, 0.95, 0], SLAB: Stuff = ['#918e86', 0.95, 0, 0], DARK: Stuff = ['#2f2e2c', 0.7, 0.05, 0], RED: Stuff = ['#6e4a42', 0.6, 0, 0];
const slab = (w: number, d: number, h = 0.1) => soft(w, h + 0.3, d, 0, h / 2 - 0.15, 0, SLAB, 0.01);
/** Every face with its own normal. */
const flat = (g: THREE.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g.clone(); q.computeVertexNormals(); return q; };
const made = (f: Field, lo: Vec, hi: Vec, cell: number, s: Stuff, y = 0) => dress(sculpt(f, lo, hi, cell).translate(0, y, 0), s);

/** Henry Moore's working model of Atom Piece: a smooth helmet on a hollowed body, on a round dark plinth. */
export function atomPiece() {
  const f: Field = (x, y, z) => {
    let d = carve(ball(x, y, z, [0, 0.74, 0], [0.47, 0.47, 0.45]), 0.60 + 0.05 * Math.sin(x * 4 + 1) - y, 0.05), b = limb(x, y, z, [0, 0.06, 0], [0.02, 0.66, 0], 0.39, 0.33);
    // Under the brow the body is hollowed out, and stands on three legs that spread to a round foot.
    b = carve(b, ball(x, y, z, [0, 0.36, 0], [0.24, 0.22, 0.24]), 0.05);
    for (const [a, w] of [[0.6, 0.17], [2.8, 0.15], [4.8, 0.19]]) b = carve(b, limb(x, y, z, [Math.cos(a) * 0.55, 0.27, Math.sin(a) * 0.55], [0, 0.38, 0], w, w), 0.05);
    d = melt(d, b, 0.06); return Math.max(d, -y);
  };
  return join([slab(1.4, 1.4), turned([[0.02, 0.98], [0.47, 0.98], [0.49, 0.95], [0.49, 0.1]], DARK, 0, 0, 40), made(f, [-0.55, 0, -0.55], [0.55, 1.25, 0.55], 0.022, BLACK, 0.98)]);
}

/** Two figures side by side on a rough block, green with age. */
export function onTheBlock() {
  const f: Field = (x, y, z) => {
    let d = Math.max(Math.abs(x) - 0.62, Math.abs(y - 0.35) - 0.35, Math.abs(z) - 0.33) + 0.02 * Math.sin(x * 21 + y * 9) * Math.sin(y * 17 + z * 11);
    d = melt(d, limb(x, y, z, [-0.52, 0.6, -0.2], [0.52, 0.78, -0.24], 0.13, 0.12), 0.08);
    for (const [e, h] of [[-0.25, 1.0], [0.25, 1.08]]) {
      d = melt(d, limb(x, y, z, [e, 0.68, -0.08], [e * 0.9, 1.05 * h, -0.05], 0.15, 0.10, 1.25), 0.08); d = melt(d, limb(x, y, z, [e - 0.17, 1.02 * h, -0.05], [e + 0.17, 1.02 * h, -0.05], 0.075, 0.075), 0.06); d = melt(d, ball(x, y, z, [e * 0.92, 1.27 * h, -0.02], [0.07, 0.1, 0.085]), 0.05);
      d = melt(d, limb(x, y, z, [e - 0.08, 0.72, 0.05], [e - 0.1, 0.66, 0.38], 0.09, 0.075), 0.06); d = melt(d, limb(x, y, z, [e - 0.1, 0.66, 0.38], [e - 0.1, 0.18, 0.42], 0.075, 0.06), 0.05); d = melt(d, limb(x, y, z, [e + 0.18, 1.0 * h, -0.02], [e + 0.24, 0.74, 0.16], 0.055, 0.05), 0.05);
    }
    d = carve(d, ball(x, y, z, [0, 0.96, -0.1], [0.08, 0.17, 0.5]), 0.05); return Math.max(d, -y);
  };
  return join([slab(1.6, 1.0, 0.08), made(f, [-0.75, 0, -0.5], [0.75, 1.55, 0.56], 0.026, GREEN, 0.08)]);
}

/** A plant of welded steel: a stem like a trunk, flaring into a wide shell at the top. */
export function crescendo() {
  const f: Field = (x, y, z) => {
    let d = limb(x, y, z, [0, 0, 0], [0.05, 1.7, 0], 0.27, 0.17) + 0.018 * Math.sin(y * 13 + x * 9) * Math.sin(z * 15 + y * 3);
    d = melt(d, limb(x, y, z, [0.05, 1.7, 0], [0.12, 2.15, 0], 0.17, 0.26), 0.15);
    const a = 1.0, X = (x - 0.12) * Math.cos(a) - (y - 2.5) * Math.sin(a), Y = (x - 0.12) * Math.sin(a) + (y - 2.5) * Math.cos(a), shell = Math.max(ball(X, Y, z, [0, 0.12, 0], [0.86, 0.55, 0.62]), -ball(X, Y, z, [0, 0.36, 0], [0.85, 0.58, 0.57]));
    d = melt(d, shell, 0.1); return Math.max(d, -y);
  };
  return join([slab(1.5, 1.5), made(f, [-1.0, 0, -0.75], [1.35, 3.5, 0.75], 0.042, ['#8d8f8c', 0.38, 0.85, 0], 0.1)]);
}

/** Blades of bright steel that whirl round a post. */
export function turbulence() {
  const blades = Array.from({ length: 11 }, (_, k) => {
    const s = new THREE.Shape(), w = 0.13 + 0.05 * Math.sin(k * 2.3), l = 0.75 + 0.3 * Math.sin(k * 1.7) ** 2; s.moveTo(0, -w); s.quadraticCurveTo(l * 0.55, -w * 1.5, l, 0.25); s.quadraticCurveTo(l * 0.45, w * 0.3, 0, w); s.closePath();
    return dress(new THREE.ExtrudeGeometry(s, { depth: 0.015, bevelEnabled: false, curveSegments: 10 }).rotateX(k * 0.7).rotateZ(0.5 * Math.sin(k * 2.1)).rotateY(k * 0.571 + 0.2 * Math.sin(k)).translate(0, 1.75 + 0.35 * Math.sin(k * 1.3), 0), STEEL);
  });
  return join([slab(1.1, 1.1), rod([[0, 0, 0], [0, 1.9, 0]], 0.045, STEEL, 14), ...blades]);
}

/** A slender woman's torso, smoothed as if by ice. */
export function aphrodite() {
  const f: Field = (x, y, z) => { let d = limb(x, y, z, [0, 0.05, 0], [0.04, 0.55, 0.02], 0.13, 0.19); d = melt(d, limb(x, y, z, [0.04, 0.55, 0.02], [-0.02, 0.9, 0], 0.19, 0.115), 0.1); d = melt(d, limb(x, y, z, [-0.13, 1.2, 0], [0.12, 1.24, 0], 0.11, 0.11), 0.16); d = melt(d, limb(x, y, z, [-0.02, 0.9, 0], [0, 1.2, 0], 0.115, 0.14), 0.1); d = melt(d, ball(x, y, z, [0.07, 1.14, 0.12], [0.07, 0.07, 0.06]), 0.05); d = melt(d, ball(x, y, z, [-0.08, 1.11, 0.12], [0.07, 0.07, 0.06]), 0.05); d = melt(d, limb(x, y, z, [0, 1.25, 0], [0.03, 1.5, 0.02], 0.06, 0.05), 0.08); return Math.max(d, -y); };
  return join([slab(0.8, 0.8), soft(0.46, 0.5, 0.46, 0, 0.3, 0, DARK), made(f, [-0.35, 0, -0.3], [0.35, 1.65, 0.35], 0.021, BRONZE, 0.55)]);
}

/** A narrow upright of bronze with a slit. */
export function stele() {
  const f: Field = (x, y, z) => { const w = 0.2 + 0.05 * Math.sin(y * 2.6 + 0.6); let d = Math.max(Math.abs(x) - w, Math.abs(z) - 0.085 - 0.02 * Math.sin(y * 7 + x * 6), y - 2.0 - 0.3 * x) ; d = carve(d, limb(x, y, z, [0.03, 0.95, -0.4], [0.03, 1.55, 0.4], 0.05, 0.05), 0.04); return Math.max(d, -y); };
  return join([slab(0.7, 0.6, 0.16), made(f, [-0.32, 0, -0.17], [0.32, 2.15, 0.17], 0.024, BRONZE, 0.16)]);
}

/** A low island of bronze. */
export function island() {
  const f: Field = (x, y, z) => { let d = ball(x, y, z, [0, 0.02, 0], [0.5, 0.17, 0.3]); d = melt(d, ball(x, y, z, [-0.12, 0.17, 0.03], [0.2, 0.16, 0.14]), 0.1); d = melt(d, ball(x, y, z, [0.2, 0.12, -0.05], [0.13, 0.13, 0.11]), 0.07); return Math.max(d + 0.008 * Math.sin(x * 30) * Math.sin(z * 26 + y * 20), -y); };
  return join([soft(1.1, 0.75, 0.7, 0, 0.18, 0, SLAB), made(f, [-0.56, 0, -0.36], [0.56, 0.4, 0.36], 0.021, BRONZE, 0.55)]);
}

/** Two horns that rise from one hip: polished metal on a low stand. */
export function dialogue() {
  const f: Field = (x, y, z) => { let d = 9; const a: Vec[] = [[-1.05, 1.02, 0], [-0.75, 0.5, 0], [-0.1, 0.27, 0], [0.55, 0.45, 0], [0.86, 1.0, 0.03], [0.78, 1.5, 0.05]], r = [0.13, 0.2, 0.22, 0.27, 0.24, 0.1]; for (let i = 1; i < a.length; i++) d = melt(d, limb(x, y, z, a[i - 1], a[i], r[i - 1], r[i]), 0.09); return Math.max(d, 0.02 - y); };
  return join([slab(1.3, 0.8), soft(0.6, 0.3, 0.42, 0, 0.18, 0, DARK), made(f, [-1.25, 0, -0.35], [1.2, 1.7, 0.4], 0.034, ['#6e6455', 0.24, 0.9, 0], 0.24)]);
}

/** An upright slab of dark steel and a boulder leaning towards it. */
export function assemble() {
  const f: Field = (x, y, z) => { const d = ball(x, y, z, [0, 0.45, 0], [1.05, 0.72, 0.75]); return Math.max(d, 0.8 * x + 0.55 * y - 0.95, -0.7 * x + 0.75 * y - 0.95, 0.5 * y + 0.85 * z - 0.72, 0.45 * y - 0.9 * z - 0.72) + 0.03 * Math.sin(x * 7 + y * 5) * Math.sin(z * 8 + y * 4); };
  return join([soft(1.75, 2.3, 0.1, -0.5, 0.85, -0.95, ['#4b4a47', 0.6, 0.5, 0]), made(f, [-1.2, -0.3, -0.9], [1.2, 1.3, 0.9], 0.055, ['#6d6966', 0.95, 0, 0], -0.05)]);
}

/** Two tall shapes facing each other. */
export function enlightenment() {
  const shape = (side: number) => { const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(side * 0.65, 1.2, side * 0.32, 2.5); s.quadraticCurveTo(side * 0.12, 3.3, side * 0.5, 4.1); s.quadraticCurveTo(-side * 0.18, 3.6, -side * 0.08, 2.5); s.quadraticCurveTo(side * 0.1, 1.2, -side * 0.12, 0); s.closePath(); return dress(new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 16 }).rotateY(side * 0.5).translate(side * 0.55, 0.1, 0), STEEL); };
  return join([slab(2.4, 1.4), shape(1), shape(-1)]);
}

/** The head of Sibelius on a six-sided plinth of red granite. */
export function sibelius() {
  const f: Field = (x, y, z) => {
    let d = ball(x, y, z, [0, 0.47, -0.03], [0.255, 0.31, 0.32]); d = melt(d, limb(x, y, z, [0, 0.02, -0.05], [0, 0.25, -0.02], 0.2, 0.2), 0.08); d = melt(d, ball(x, y, z, [0, 0.23, 0.15], [0.17, 0.14, 0.15]), 0.08);
    const X = Math.abs(x); d = melt(d, limb(x, y, z, [0, 0.47, 0.29], [0, 0.35, 0.34], 0.03, 0.045), 0.04); d = melt(d, limb(X, y, z, [0.03, 0.49, 0.27], [0.14, 0.49, 0.22], 0.035, 0.03), 0.04); d = carve(d, ball(X, y, z, [0.085, 0.435, 0.29], [0.045, 0.03, 0.045]), 0.04); d = carve(d, limb(X, y, z, [0, 0.265, 0.32], [0.07, 0.255, 0.28], 0.013, 0.01), 0.02); d = melt(d, ball(X, y, z, [0.255, 0.4, -0.02], [0.03, 0.085, 0.05]), 0.02);
    return Math.max(d + 0.004 * Math.sin(x * 60) * Math.sin(y * 52 + z * 40), -y);
  };
  return join([dress(flat(new THREE.CylinderGeometry(0.33, 0.33, 1.55, 6, 1).translate(0, 0.72, 0)), RED), made(f, [-0.33, 0, -0.42], [0.33, 0.85, 0.44], 0.019, BLACK, 1.49)]);
}

/** Every sculpture with its place: x, z, turn. */
export const STANDING: { make: () => THREE.BufferGeometry; at: [number, number, number]; r: number }[] = [
  { make: atomPiece, at: [27, -457, 0.9], r: 0.7 }, { make: onTheBlock, at: [34, -472, 0.3], r: 0.75 }, { make: crescendo, at: [54.6, -420.9, 0.4], r: 0.35 }, { make: turbulence, at: [80, -443, 0], r: 0.4 }, { make: aphrodite, at: [51, -460, 0.6], r: 0.4 },
  { make: stele, at: [44, -469, 0.9], r: 0.35 }, { make: island, at: [37.89, -461.84, 0.9], r: 0.5 }, { make: dialogue, at: [21.4, -488.6, 3.6], r: 0.6 }, { make: assemble, at: [48, -441, 0.7], r: 1.1 }, { make: enlightenment, at: [84, -412, 0.5], r: 0.9 },
  { make: sibelius, at: [-211.1, -361.4, -1.75], r: 0.4 },
];
export function* sculptures(): Iterable<Thing> { for (const { make, at, r } of STANDING) yield { geometry: make(), spots: [at], solid: [[at[0], at[1], r]], lines: [], range: 320 }; }
