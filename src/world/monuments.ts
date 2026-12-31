// Memorials and public art: the anti-aircraft guns, the soldiers' graves, the bear, and the sculptures by the bridge.
// Works of living and recent artists are impressions of their outline and material, not copies.
import { FLAG, named } from '../draw/kinds';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { stone } from './boulders';
import { box, Mesher } from './buildings';
import { signalMast } from './civic';
import { coalPier, PIER_LINES } from './coalPier';
import { beam, C, cap, chance, clockwise, FLAT, lump, METAL, type P2, side } from './shapes';
import { ball, carve, melt, rod, sculpting, type Vec } from '../game/sculpt';
import { begin, type Later, type Parts } from './parts';
import { STYLE, TEXTURE } from './styles';
import type { Terrain } from './terrain';

const TINTED = [STYLE.plain, TEXTURE.rock, 1.4], GRANITE = C('#6e6c69');
const GRAVE: P2 = [-384.3, -127.6], GU: P2 = [0.97, 0.243], graves = (u: number, v: number): P2 => [GRAVE[0] + GU[0] * u - GU[1] * v, GRAVE[1] + GU[1] * u + GU[0] * v];
export const PLACES = {
  gun76: [-763.1, -259.4], gun88: [573.4, 1220], pitA: [-828.2, -207], pitB: [-772.2, -276], bear: [-683.4, 52.5], chair: [-342.9, 271.3], soldier: [-49, -766], peace: [544.3, -440.7],
  kettle: [-1319.2, 517.9], rumba: [1413.2, -654.4], vooki: [1193.5, -553.5], love: [-372, 1327.7],
} satisfies Record<string, P2>;
/** Pairs of heavy boulders: x, z, which way they look, size. */
const GUESTS = [[1158.3, -888.5, 0.6, 1], [1160.6, -885.4, 0.9, 0.72], [1253.4, -782, 2.2, 0.9], [1256.6, -780, 2.6, 1.05], [1029, -977, 0.4, 0.95], [1060, -935, 1.2, 0.85]];

/** What people and bikes run into: posts, and the edges of walls. */
export const SOLID: { x: number; z: number; r: number }[] = [
  { x: PLACES.gun76[0], z: PLACES.gun76[1], r: 1 }, { x: PLACES.gun88[0], z: PLACES.gun88[1], r: 1.1 }, { x: PLACES.bear[0], z: PLACES.bear[1], r: 0.6 }, { x: PLACES.chair[0], z: PLACES.chair[1], r: 0.9 }, { x: PLACES.peace[0], z: PLACES.peace[1], r: 0.7 },
  ...[-0.85, 0, 0.85].map((u) => ({ x: PLACES.love[0] + u, z: PLACES.love[1], r: 0.5 })), { x: PLACES.rumba[0], z: PLACES.rumba[1], r: 4.6 }, { x: PLACES.vooki[0], z: PLACES.vooki[1], r: 0.55 }, { x: PLACES.kettle[0], z: PLACES.kettle[1], r: 0.7 }, ...GUESTS.map(([x, z, , s]) => ({ x, z, r: s * 1.1 })),
].map((p) => ({ ...p, r: p.r / 0.75 }));
const arc = ([x, z]: P2, r: number, a0: number, a1: number, n = 12): P2[] => Array.from({ length: n + 1 }, (_, k) => { const a = a0 + ((a1 - a0) * k) / n; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; });
/** Walls of loose stones, where the map has them (sights.py keeps the plain ones away): round the graves, the old fence beside them, and what is left of the rampart's facing. */
const HEAPED: { line: P2[]; h: number; thick: number; ruin?: true }[] = [
  { line: [[-382.86, -142.86], [-374.93, -141.13], [-359.86, -137.87], [-363.51, -121.13], [-369.12, -122.14], [-378.97, -124.18]], h: 1.15, thick: 0.9 }, { line: [[-387.14, -121.43], [-384.88, -121.01], [-369.87, -118.04]], h: 1.15, thick: 0.9 },
  { line: [[-384.34, -110.15], [-401.13, -113.76]], h: 0.85, thick: 0.8 }, { line: [[373.57, 1287.27], [349.23, 1294.06]], h: 0.8, thick: 0.7, ruin: true }, { line: [[403.03, 1278.27], [399.66, 1279.35], [385.46, 1283.58]], h: 0.8, thick: 0.7, ruin: true },
];
const TERRACE = [graves(-2.3, -5.7), graves(2.3, -5.7), graves(2.3, 5.7), graves(-2.3, 5.7)];
export const LINES: P2[][] = [[...TERRACE, TERRACE[0]], ...HEAPED.map((w) => w.line), arc(PLACES.pitA, 2.25, -0.7, 4.4), arc(PLACES.pitB, 2.2, 1.95, 7.5), ...PIER_LINES];

const paint = (g: THREE.BufferGeometry, colour: string, rough = 0.5, metal = 0) => {
  const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, c = new THREE.Color(colour), a = new Float32Array(n * 3), s = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { c.toArray(a, i * 3); s[i * 2] = rough; s[i * 2 + 1] = metal; }
  for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k);
  q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.setAttribute('aLook', new THREE.BufferAttribute(s, 2));
  return q;
};
const tube = (a: number[], b: number[], r0: number, r1 = r0, sides = 18) => {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), l = p.distanceTo(q), g = new THREE.CylinderGeometry(r1, r0, l, sides);
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.sub(p).normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
};
const slab = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** A heavy anti-aircraft gun on its cross-shaped mount, the barrel along +z and up. */
export function gun(calibre: number, length: number, up: number, paintwork: string): THREE.BufferGeometry[] {
  const g: THREE.BufferGeometry[] = [], green = (q: THREE.BufferGeometry) => g.push(paint(q, paintwork, 0.62, 0.25)), steel = (q: THREE.BufferGeometry) => g.push(paint(q, '#3a3f3c', 0.45, 0.6));
  // Four outriggers with jacks at their ends.
  for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a), arm = slab(0.26, 0.2, 2.3, 0, 0.3, 1.35).rotateY(a); green(arm); green(slab(0.34, 0.1, 0.5, 0, 0.44, 0.75).rotateY(a)); steel(tube([s * 2.35, 0.02, c * 2.35], [s * 2.35, 0.62, c * 2.35], 0.05)); green(tube([s * 2.35, 0, c * 2.35], [s * 2.35, 0.06, c * 2.35], 0.2)); green(tube([s * 2.35, 0.42, c * 2.35], [s * 2.35, 0.58, c * 2.35], 0.1)); steel(tube([s * 2.35 - c * 0.2, 0.62, c * 2.35 + s * 0.2], [s * 2.35 + c * 0.2, 0.62, c * 2.35 - s * 0.2], 0.018, 0.018, 8)); }
  green(tube([0, 0.16, 0], [0, 0.42, 0], 0.62, 0.56, 28)); green(tube([0, 0.42, 0], [0, 0.95, 0], 0.4, 0.3, 28)); steel(tube([0, 0.95, 0], [0, 1.03, 0], 0.46, 0.46, 32));
  // Carriage: two cheeks, seats, hand wheels, the setter's box.
  const pivot = 1.62; for (const x of [-0.36, 0.36]) { const cheek = new THREE.Shape([new THREE.Vector2(-0.42, 1.03), new THREE.Vector2(0.42, 1.03), new THREE.Vector2(0.26, pivot + 0.16), new THREE.Vector2(-0.2, pivot + 0.16)]); green(new THREE.ExtrudeGeometry(cheek, { depth: 0.06, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(x + 0.03, 0, 0)); steel(tube([x - 0.07, pivot, 0], [x + 0.07, pivot, 0], 0.13)); }
  for (const x of [-1, 1]) { green(slab(0.3, 0.05, 0.32, x * 0.86, 1.02, -0.36)); green(slab(0.3, 0.26, 0.04, x * 0.86, 1.2, -0.53)); steel(tube([x * 0.3, 0.98, -0.2], [x * 0.86, 0.98, -0.36], 0.03, 0.03, 8)); steel(slab(0.36, 0.03, 0.2, x * 0.84, 0.6, 0.12)); steel(tube([x * 0.42, 0.95, 0], [x * 0.84, 0.6, 0.12], 0.025, 0.025, 8)); green(slab(0.2, 0.34, 0.26, x * 0.55, 1.28, 0.12)); g.push(paint(new THREE.TorusGeometry(0.15, 0.014, 8, 24).rotateY(Math.PI / 2).translate(x * 0.7, 1.32, 0.12), '#2c302e', 0.4, 0.7)); }
  // Everything that tips with the barrel.
  const tip = (q: THREE.BufferGeometry) => q.rotateX(-up).translate(0, pivot, 0), r = calibre / 2000;
  green(tip(slab(0.36, 0.3, 1.5, 0, -0.03, 0.12))); green(tip(tube([0, 0.24, -0.35], [0, 0.24, 1.25], 0.085))); green(tip(tube([0, -0.24, -0.1], [0, -0.24, 1.0], 0.07))); steel(tip(slab(0.34, 0.34, 0.42, 0, 0, -0.82))); steel(tip(slab(0.12, 0.42, 0.2, 0, 0.02, -0.82)));
  green(tip(tube([0, 0, 0.8], [0, 0, 1.9], r * 3, r * 2.5, 28))); green(tip(tube([0, 0, 1.9], [0, 0, length], r * 2.3, r * 1.65, 28))); green(tip(tube([0, 0, length - 0.16], [0, 0, length], r * 1.95, r * 1.95, 28))); g.push(paint(tip(tube([0, 0, length], [0, 0, length + 0.004], r, r, 20)), '#0a0b0b', 0.9)); green(tip(tube([0, 0, 2.2], [0, 0, 2.26], r * 2.9, r * 2.9, 28)));
  for (const x of [-0.24, 0.24]) steel(tip(tube([x, -0.12, -0.5], [x, -0.12, 0.7], 0.02, 0.02, 8)));
  for (const x of [-1, 1]) steel(tube([x * 0.26, 1.05, 0.34], [x * 0.24, pivot + Math.sin(up) * 0.75, Math.cos(up) * 0.75], 0.05));
  return g;
}

/** A trunk whose branches and roots have been sawn through. */
function cutTree(seed: number): Parts<THREE.BufferGeometry> {
  const r = (k: number) => { const v = Math.sin(seed * 17.3 + k * 5.71) * 43758.5; return v - Math.floor(v); }, stubs: [Vec, Vec, number, number][] = [];
  const n = 5; for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + r(k) * 0.7, y = 0.78 + 0.24 * r(k + 9), out = 0.5 + 0.18 * r(k + 20); stubs.push([[0, 0.78, 0], [Math.cos(a) * out, y, Math.sin(a) * out], 0.17, 0.21 + 0.05 * r(k + 30)]); }
  for (let k = 0; k < 2; k++) { const a = r(k + 40) * 6.3 + k * 2.9; stubs.push([[0, 0.8, 0], [Math.cos(a) * 0.2, 1.36 + 0.1 * r(k + 50), Math.sin(a) * 0.2], 0.2, 0.2]); }
  stubs.push([[0, 0.8, 0], [0.04, -0.02, 0.02], 0.17, 0.25]);
  const f = (x: number, y: number, z: number) => {
    let d = ball(x, y, z, [0, 0.8, 0], [0.32, 0.26, 0.32]);
    for (const [a, b, ra, rb] of stubs) { const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), end = ((x - b[0]) * (b[0] - a[0]) + (y - b[1]) * (b[1] - a[1]) + (z - b[2]) * (b[2] - a[2])) / l; d = melt(d, Math.max(rod(x, y, z, a, b, ra, rb), end), 0.09); }
    return Math.max(d, -y);
  };
  return sculpting(f, [-0.95, 0, -0.95], [0.95, 1.55, 0.95], 0.035);
}

/** Love of the Tree on Sisä-Hattu, 2015: a man and a woman asleep, carved out of the upper side of a thick log (after the photo at lauttasaari.fi). An impression, not a copy. The log lies along x, the heads towards +x. */
function sleepers(): Parts<THREE.BufferGeometry> {
  const f = (x: number, y: number, z: number) => {
    const grain = Math.sin(z * 31 + x * 1.3) * Math.sin(y * 37 + x * 0.9) * 0.006, end = 0.05 * Math.sin(y * 9 + z * 4);
    let d = Math.max(rod(x, y, z, [-1.5, 0.45, 0], [1.2, 0.47, 0.02], 0.45, 0.39) + grain, -1.38 + end - x);
    d = Math.max(d, -Math.max(-0.55 - x, 0.62 - y, Math.abs(z + 0.03) - 0.36, x - 0.74)); // the hollow they lie in
    d = Math.max(d, -Math.max(Math.abs(z + 0.02 + 0.05 * Math.sin(x * 5)) - 0.025, 0.66 - y, x + 0.5)); // the crack in the butt
    d = melt(d, ball(x, y, z, [0.62, 0.36, 0.41], [0.12, 0.11, 0.07]), 0.06); // a sawn branch
    // Shoulders and chests, his in front.
    d = melt(d, ball(x, y, z, [0.28, 0.66, 0.17], [0.52, 0.2, 0.21]), 0.06); d = melt(d, ball(x, y, z, [0.2, 0.7, -0.17], [0.56, 0.22, 0.21]), 0.05);
    // Necks, heads, hair flowing back into the wood.
    for (const [hx, hy, hz, turn] of [[1.0, 0.83, 0.17, 0.05], [0.86, 0.98, -0.13, 0.07]]) {
      d = melt(d, rod(x, y, z, [hx - 0.28, hy - 0.1, hz], [hx - 0.08, hy - 0.05, hz], 0.09, 0.09), 0.04); d = melt(d, ball(x, y, z, [hx, hy, hz], [0.17, 0.135, 0.125]), 0.03);
      d = melt(d, rod(x, y, z, [hx - 0.03, hy + 0.12, hz + turn], [hx + 0.045, hy + 0.115, hz + turn * 0.8], 0.03, 0.012), 0.025); // nose
      d = melt(d, rod(x, y, z, [hx - 0.085, hy + 0.105, hz + turn - 0.03], [hx - 0.085, hy + 0.105, hz + turn + 0.03], 0.016, 0.016), 0.015); // lips
      for (const e of [-1, 1]) d = carve(d, ball(x, y, z, [hx + 0.045, hy + 0.128, hz + turn * 0.7 + e * 0.05], [0.028, 0.03, 0.034]), 0.02);
      d = melt(d, rod(x, y, z, [hx + 0.15, hy - 0.02, hz - 0.12], [hx + 0.13, hy - 0.04, hz + 0.1], 0.1, 0.11), 0.05);
    }
    d = melt(d, ball(x, y, z, [1.12, 0.94, -0.2], [0.27, 0.15, 0.2]), 0.04);
    // Arms laid across each other, with hands.
    const arm = (a: Vec, b: Vec, c: Vec) => { d = melt(d, rod(x, y, z, a, b, 0.085, 0.07), 0.025); d = melt(d, rod(x, y, z, b, c, 0.068, 0.045), 0.02); d = melt(d, ball(x, y, z, [c[0] - 0.05, c[1], c[2]], [0.085, 0.032, 0.055]), 0.015); };
    arm([0.62, 0.9, -0.12], [0.36, 0.95, 0.12], [0.72, 0.86, 0.33]); arm([0.55, 0.78, 0.3], [0.05, 0.83, 0.33], [-0.34, 0.85, 0.12]); arm([0.45, 0.88, -0.27], [0.1, 0.93, -0.2], [-0.1, 0.93, -0.02]);
    return Math.max(d, -y);
  };
  return sculpting(f, [-1.5, 0, -0.55], [1.7, 1.2, 0.55], 0.018);
}

/** Weathered wood: grey streaks along the log, dark in the cracks and at the sawn end. */
function weathered(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, y - 0.45), line = Math.sin(a * 23 + x * 0.7) * 0.5 + Math.sin(a * 57 - x * 1.1) * 0.3 + Math.sin(a * 91 + x * 2) * 0.2;
    const k = (0.86 + 0.2 * line) * (n.getX(i) < -0.7 && x < -1.2 ? 0.5 : 1) * (0.72 + 0.28 * Math.min(1, y / 0.5));
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k * 0.985, c.getZ(i) * k * 0.95);
  }
  return g;
}

/** The bear, sitting with its head bowed; it looks along +z. */
function bear(): Parts<THREE.BufferGeometry> {
  const f = (x0: number, y: number, z: number) => {
    const x = Math.abs(x0);
    let d = ball(x0, y, z, [0, 0.34, -0.10], [0.27, 0.34, 0.27]);
    d = melt(d, ball(x0, y, z, [0, 0.60, 0.0], [0.23, 0.24, 0.23]), 0.1);
    d = melt(d, ball(x, y, z, [0.2, 0.17, 0.02], [0.13, 0.18, 0.24]), 0.05); // haunches
    d = melt(d, rod(x, y, z, [0.2, 0.06, 0.1], [0.23, 0.05, 0.33], 0.075, 0.062), 0.03); // hind paws
    d = melt(d, rod(x, y, z, [0.15, 0.58, 0.12], [0.1, 0.32, 0.25], 0.115, 0.09), 0.05); d = melt(d, rod(x, y, z, [0.1, 0.32, 0.25], [0.095, 0.06, 0.29], 0.088, 0.075), 0.03); // forelegs
    d = melt(d, rod(x0, y, z, [0, 0.68, 0.06], [0, 0.76, 0.21], 0.18, 0.15), 0.07);
    d = melt(d, ball(x0, y, z, [0, 0.78, 0.25], [0.145, 0.135, 0.155]), 0.05); d = melt(d, rod(x0, y, z, [0, 0.745, 0.33], [0, 0.69, 0.46], 0.082, 0.055), 0.04); // muzzle
    d = melt(d, ball(x, y, z, [0.105, 0.895, 0.2], [0.045, 0.05, 0.03]), 0.02); // ears
    return Math.max(d, -y);
  };
  return sculpting(f, [-0.42, 0, -0.45], [0.42, 1, 0.6], 0.016);
}

/** Flames, curls and limbs cut out of thick black plate, fanned round one middle. */
function rumba(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [], put = (s: THREE.Shape, turn: number, x: number, z: number, thick = 0.34) => out.push(paint(new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 14 }).translate(0, 0, -thick / 2).rotateY(turn).translate(x, 0, z), '#101112', 0.42, 0.35));
  /** A tongue that sways along its length: root, lean, length, breadth. */
  const flame = (x: number, y: number, a: number, len: number, w: number, sway: number) => { const L: THREE.Vector2[] = [], R: THREE.Vector2[] = [], N = 16; for (let i = 0; i <= N; i++) { const t = i / N, o = Math.sin(t * Math.PI * 2) * sway * len * 0.12, b = w * (0.45 + 0.75 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.72)) * (1 - t ** 3), px = Math.cos(a) * t * len - Math.sin(a) * o, py = Math.sin(a) * t * len + Math.cos(a) * o; L.push(new THREE.Vector2(x + px - Math.sin(a) * b, y + py + Math.cos(a) * b)); R.push(new THREE.Vector2(x + px + Math.sin(a) * b, y + py - Math.cos(a) * b)); } return new THREE.Shape([...L, ...R.reverse()]); };
  const curl = (x: number, y: number, r: number, turns: number, w: number, k = 1) => { const A: THREE.Vector2[] = [], B: THREE.Vector2[] = [], N = 44; for (let i = 0; i <= N; i++) { const t = i / N, q = r * (1 - 0.72 * t), a = k * (t * turns * Math.PI * 2) + 1.2, h = w * (1 - 0.45 * t); A.push(new THREE.Vector2(x + Math.cos(a) * (q + h), y + Math.sin(a) * (q + h))); B.push(new THREE.Vector2(x + Math.cos(a) * (q - h), y + Math.sin(a) * (q - h))); } return new THREE.Shape([...A, ...B.reverse()]); };
  const leg = (p: number[][], w: number) => { const A: THREE.Vector2[] = [], B: THREE.Vector2[] = [], c = new THREE.CatmullRomCurve3(p.map(([x, y]) => new THREE.Vector3(x, y, 0))); for (let i = 0; i <= 20; i++) { const t = i / 20, q = c.getPoint(t), d = c.getTangent(t), h = w * (0.75 + 0.5 * Math.sin(t * 7)); A.push(new THREE.Vector2(q.x - d.y * h, q.y + d.x * h)); B.push(new THREE.Vector2(q.x + d.y * h, q.y - d.x * h)); } return new THREE.Shape([...A, ...B.reverse()]); };
  const H = Math.PI / 2;
  for (const [turn, x, z] of [[0, 0, 0], [0.9, 0.2, 0.5], [-0.8, -0.2, -0.5]]) { put(leg([[-1.6, 0.3], [-1.1, 2], [-1.7, 3.8], [-0.7, 5.6]], 0.42), turn, x, z); put(leg([[1.7, 0.3], [1.2, 1.9], [2.1, 3.6], [0.8, 5.4]], 0.45), turn, x, z); put(leg([[0, 4.6], [0.3, 6.4], [-0.2, 8.4], [0.4, 10.4]], 0.72), turn, x, z); }
  put(curl(-2.7, 8.6, 1.75, 1.5, 0.34), 0.12, 0, 0.3); put(curl(2.3, 7.7, 1.25, 1.35, 0.3, -1), -0.3, 0, -0.4); put(curl(-1.9, 5.2, 1.15, 1.2, 0.3, -1), 0.9, 0, 0.6); put(curl(1.6, 5, 1, 1.3, 0.28), 1.5, 0.3, 0);
  const tongues = [[0, 9.6, H + 0.1, 5.2, 0.42, 1], [0.6, 9.4, H - 0.28, 4.9, 0.36, -1], [-0.6, 9.4, H + 0.42, 3.9, 0.36, 1], [-2.8, 10, H + 0.5, 2.9, 0.34, -1], [-3.6, 9.4, H + 0.95, 2.5, 0.3, 1], [2.9, 8.8, 0.95, 3.7, 0.4, 1], [2.4, 8, 0.18, 4.4, 0.36, -1], [5.4, 8.5, 0.55, 1.9, 0.26, 1], [5.6, 8.3, -0.15, 1.9, 0.26, -1], [1.9, 6, -0.12, 3.1, 0.55, 1], [-2.2, 6.4, Math.PI - 0.3, 2.6, 0.4, 1], [1.4, 4.2, -0.5, 2.9, 0.4, -1], [-1.7, 3.6, Math.PI + 0.55, 2.2, 0.36, 1]];
  tongues.forEach(([x, y, a, l, w, s], i) => put(flame(x, y, a, l, w, s), [0, 0.35, -0.3, 0.7][i % 4], 0, ((i % 3) - 1) * 0.45, 0.26));
  tongues.slice(0, 9).forEach(([x, y, a, l, w, s], i) => put(flame(x * 0.8, y - 0.3, a, l * 0.86, w, -s), 1.45 + 0.3 * ((i % 3) - 1), 0, 0, 0.26));
  out.push(paint(new THREE.CylinderGeometry(5.25, 5.25, 0.5, 64).translate(0, 0.05, 0), '#1d1e1f', 0.6, 0.1));
  return out;
}

/** A column of thin aluminium slats whose three wings swell and narrow like cloth. */
function vooki(): THREE.BufferGeometry[] {
  const out = [paint(tube([0, 0, 0], [0, 14.2, 0], 0.11), '#b9bdbe', 0.35, 0.8)], n = 108;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), y = 2.5 + t * 11.4, wide = t > 0.55 ? 2.1 : 1.35 + 0.75 * Math.sin((t / 0.55) * Math.PI * 0.5) ** 2 + 0.25 * Math.cos(t * 9);
    for (let k = 0; k < 3; k++) { const w = wide * (1 + 0.16 * Math.sin(t * 5 + k * 2.1)) * (k === 2 ? 0.82 : 1); out.push(paint(slab(0.2, 0.062, w, 0, y, w / 2).rotateY((k * Math.PI * 2) / 3 + 0.35 * Math.sin(t * 3.1)), '#c3c8ca', 0.34, 0.75)); }
  }
  for (const a of [0.4, 2.5, 4.6]) out.push(paint(tube([0, 8, 0], [Math.cos(a) * 4.2, 0, Math.sin(a) * 4.2], 0.012, 0.012, 6), '#9a9fa0', 0.4, 0.8));
  return out;
}

export class Monuments {
  readonly group = new THREE.Group();
  private parts: { x: number; z: number; far: number; o: THREE.Object3D }[] = [];

  /** `later` gets the work, one monument after the other: together they take a tenth of a second. */
  constructor(private t: Terrain, facade: THREE.Material, boulders: THREE.Material, later?: Later) { begin(this.raise(facade, boulders), later); }
  private *raise(facade: THREE.Material, boulders: THREE.Material): Parts {
    const { t } = this;
    const metal = named(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'carPart', { flags: FLAG.carPart.worn });
    metal.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aLook; varying vec2 vLook; varying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = aLook; vAt = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vLook; varying vec3 vAt;
        float hash3(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
        float soft3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
        // Weather: patches of dull and shine, darker where water runs.
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat worn = soft3(vAt * 3.1) * 0.6 + soft3(vAt * vec3(17.0, 5.0, 17.0)) * 0.4; diffuseColor.rgb *= 0.72 + 0.52 * worn; if (vLook.x > 0.85) diffuseColor.rgb *= 0.7 + 0.6 * soft3(vAt * 140.0);')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vLook.x + (worn - 0.5) * 0.3, 0.08, 1.0);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vLook.y;');
    };
    metal.customProgramCacheKey = () => 'monument';
    /** Nothing is made that stands far from the ground at hand: a block of the map asks for its own things only. */
    const here = ([x, z]: readonly number[]) => [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]].some(([u, v]) => t.holds(x + u, z + v));
    const add = function* (this: Monuments, [x, z]: P2, make: () => THREE.BufferGeometry[] | Parts<THREE.BufferGeometry[]>, turn = 0, y = t.ground(x, z), far = 700, scale = 1): Parts { if (!here([x, z])) return; yield; const made = make(), parts = 'next' in made ? yield* made : made; const mesh = new THREE.Mesh(mergeGeometries(parts)!, metal); mesh.position.set(x, y, z); mesh.rotation.y = turn; mesh.scale.setScalar(scale); mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh); this.parts.push({ x, z, far, o: mesh }); }.bind(this);

    yield* add(PLACES.gun76, () => gun(76, 3.9, 0.98, '#3f4a38'), 0.72); yield* add(PLACES.gun88, () => gun(88, 4.9, 0.7, '#48503f'), 2.6);
    yield* add(PLACES.bear, function* () { return [paint(yield* bear(), '#6f6156', 0.95)]; }, 1.5, t.ground(...PLACES.bear) + 0.98, 260);
    yield* add(PLACES.love, function* () { return [weathered(paint(yield* sleepers(), '#9a9185', 0.95))]; }, -0.12, t.ground(...PLACES.love) + 0.1, 260);
    yield* add(PLACES.rumba, rumba, 0.5, t.ground(...PLACES.rumba) - 0.26, 2000); yield* add(PLACES.vooki, vooki, 0.3, undefined, 2000);
    for (const [k, [u, v, s]] of [[0, -3.2, 1.35], [-0.6, 1.5, 1.45], [0.8, 3.1, 1.3]].entries()) yield* add(graves(u, v), function* () { return [paint(yield* cutTree(k + 1), '#3d3a31', 0.4, 0.75)]; }, k * 1.7, this.top(), 420, s);

    // Boulders on boulders, each head on a short iron neck and with a chain of red iron.
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = (a: number, b: number, c: number) => new THREE.Vector3(a, b, c), up = v(0, 1, 0);
    for (const [k, [x, z, turn, s]] of GUESTS.entries()) {
      if (!here([x, z])) continue; yield;
      const y = t.ground(x, z), body = new THREE.InstancedMesh(stone(6 + (k % 5), 4), boulders, 1), head = new THREE.InstancedMesh(stone(6 + ((k + 2) % 5), 4), boulders, 1), tint = new THREE.Color();
      body.setMatrixAt(0, m4.compose(v(x, y + 0.72 * s, z), q.setFromAxisAngle(up, turn), v(0.95 * s, 1.75 * s, 1.25 * s))); head.setMatrixAt(0, m4.compose(v(x, y + 2.42 * s, z), q.setFromAxisAngle(up, turn + 0.8), v(0.72 * s, 0.95 * s, 0.92 * s)));
      body.setColorAt(0, tint.setRGB(0.8, 0.72, 0.64)); head.setColorAt(0, tint.setRGB(0.62, 0.62, 0.62));
      for (const o of [body, head]) { o.castShadow = o.receiveShadow = true; o.computeBoundingSphere(); this.group.add(o); this.parts.push({ x, z, far: 900, o }); }
      yield* add([x, z], () => [paint(tube([0, 1.5 * s, 0], [0, 2.1 * s, 0], 0.2 * s), '#2a211d', 0.8, 0.3), ...Array.from({ length: 7 }, (_, i) => paint(new THREE.TorusGeometry(0.085, 0.022, 8, 14).scale(1, 1.4, 1).rotateY(i % 2 ? 1.57 : 0).translate(0.62 * s, 2.75 * s - i * 0.17, 0.5 * s), '#8a231c', 0.55, 0.3))], turn, undefined, 500);
    }

    // Loose stones one by one, a mesh for each wall.
    for (const w of HEAPED) { if (!w.line.some(here)) continue; yield; const near = new Mesher(), [x, z] = w.line[1]; this.heap(near, w); const mesh = new THREE.Mesh(near.geometry(), facade); mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh); this.parts.push({ x, z, far: 420, o: mesh }); }

    yield; const m = new Mesher(); this.masonry(m); yield;
    signalMast(m, 700, 655, t); coalPier(m, t);
    const mesh = new THREE.Mesh(m.geometry(), facade); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; this.group.add(mesh);
  }

  /** Height of the slab the graves' bronzes stand on. */
  private top() { return Math.max(...TERRACE.map(([x, z]) => this.t.ground(x, z))) + 0.72; }

  /** Stones of all sizes laid without mortar; a ruin is low and broken. */
  private heap(m: Mesher, { line, h, thick, ruin }: (typeof HEAPED)[number]) {
    const tones = ['#7d776f', '#8b857c', '#6d6a66', '#8a7468', '#78706a', '#96908a'].map(C);
    for (let i = 1; i < line.length; i++) {
      const s = side(line[i - 1], line[i], [line[i][0], line[i][1] + 40]), n = Math.max(1, Math.round(s.len)), T = thick / 2;
      for (let k = 0; k < n; k++) {
        const u0 = (s.len * k) / n, u1 = (s.len * (k + 1)) / n, seed = i * 17.3 + k + line[0][0], g = [-T, T].map((o) => { const p = s.at((u0 + u1) / 2, o * 1.2, 0); return this.t.ground(p[0], p[2]); }), low = Math.min(...g) - 0.3, top = (g[0] + g[1]) / 2 + h * (ruin ? 0.35 + 0.65 * chance(seed, 3) : 1);
        beam(m, s, u0, u1, -T + 0.09, T - 0.09, low, top - 0.1, C('#4f4a45'), TINTED);
        for (const f of [-1, 1]) for (let y = low, r = 0; y < top - 0.05; r++) {
          const high = Math.min(top - y, 0.17 + 0.2 * chance(seed, r + f));
          for (let u = u0 - 0.1 * chance(seed, r), q = 0; u < u1 - 0.08; q++) {
            const l = 0.2 + 0.36 * chance(seed + r, q + f * 3), a = chance(seed + r, q + 20 + f), e = 0.02 + 0.05 * a, o0 = T - 0.18, o1 = T - 0.06 + 0.12 * a, p = (x: number, o: number, v: number) => s.at(x, f * o, v), c = tones[Math.floor(chance(seed + r, q + 50 + f) * 6)], y1 = y + high - 0.015 * a;
            // A block with its front worn smaller than its back.
            const back = [p(u, o0, y), p(u + l, o0, y), p(u + l, o0, y1), p(u, o0, y1)], face = [p(u + e, o1, y + e), p(u + l - e, o1 - 0.03 * a, y + e * 0.7), p(u + l - e * 1.3, o1, y1 - e * 0.6), p(u + e * 0.8, o1 - 0.02, y1 - e)];
            const put = (v: number[][]) => m.face(f < 0 ? v : [...v].reverse(), c, TINTED, false); put(face); for (let d = 0; d < 4; d++) put([face[(d + 1) % 4], face[d], back[d], back[(d + 1) % 4]]);
            u += l + 0.012;
          }
          y += high;
        }
        // Flat stones on top.
        for (let q = 0; q < 2; q++) { const a = u0 + ((u1 - u0) * q) / 2, d = 0.05 * chance(seed, q + 70); beam(m, s, a + 0.01, a + (u1 - u0) / 2 - 0.01, -T + 0.04 - d, T - 0.05 + d, top - 0.12, top + 0.02 + d, tones[Math.floor(chance(seed, q + 80) * 6)], TINTED); }
      }
    }
  }

  /** The giant's kettle: smooth rock from the ground around it to the rim, and a round shaft with water at the bottom. */
  private kettle(m: Mesher) {
    const [cx, cz] = PLACES.kettle, t = this.t, N = 64, R = 2.05, ring = (r0: number, y: (a: number) => number) => Array.from({ length: N }, (_, k) => { const a = (k / N) * Math.PI * 2, r = r0 * (1 + (r0 > 1 ? 0.10 * Math.sin(a * 2 + 1) + 0.06 * Math.sin(a * 5) + 0.02 * Math.sin(a * 13 + 2) : 0)); return [cx + Math.cos(a) * r, y(a), cz + Math.sin(a) * r]; });
    const edge = (a: number) => t.ground(cx + Math.cos(a) * R, cz + Math.sin(a) * R) + 0.02, rim = Array.from({ length: N }, (_, k) => edge((k / N) * Math.PI * 2)).reduce((v, w) => v + w, 0) / N, c = C('#837a73');
    const rows = [ring(R + 0.25, (a) => edge(a) - 0.09), ring(R, edge), ...[0.75, 0.5, 0.25, 0.08].map((k) => ring(0.36 + (R - 0.36) * k, (a) => rim + (edge(a) - rim) * k)), ring(0.33, () => rim - 0.03), ring(0.3, () => rim - 0.1), ring(0.29, () => rim - 0.45), ring(0.25, () => rim - 0.8)];
    for (let j = 1; j < rows.length; j++) for (let k = 0; k < N; k++) { const q = (k + 1) % N; m.face([rows[j - 1][k], rows[j][k], rows[j][q], rows[j - 1][q]], j > 6 ? C('#625b55') : c, TINTED, false); }
    m.face(ring(0.29, () => rim - 0.42).reverse(), C('#1c2422'), METAL);
  }

  private masonry(m: Mesher) {
    const t = this.t, block = (x: number, z: number, turn: number, l: number, w: number, y0: number, y1: number, c: THREE.Color, tex = TEXTURE.rock) => { const u = Math.cos(turn), k = Math.sin(turn), at = (a: number, b: number): P2 => [x + u * a - k * b, z + k * a + u * b]; lump(m, [at(-l, -w), at(l, -w), at(l, w), at(-l, w)], y0, y1, c, tex); };
    // The graves: a terrace of dark granite with a step, walls of red granite, and rows of small stones.
    const top = this.top(), low = Math.min(...TERRACE.map(([x, z]) => t.ground(x, z))) - 0.6, ring = clockwise(TERRACE), mid = graves(0, 0), deep = [STYLE.plain, TEXTURE.rock, 0.2];
    ring.forEach((p, i) => { const s = side(p, ring[(i + 1) % 4], mid), n = Math.round(s.len / 0.95); for (let k = 0; k < n; k++) beam(m, s, (s.len * k) / n + 0.008, (s.len * (k + 1)) / n - 0.008, -0.2, 0, low, top - 0.14, C('#4b4a49').multiplyScalar(0.92 + 0.16 * Math.abs(Math.sin(k * 5.1 + i))), deep); beam(m, s, -0.12, s.len + 0.12, -0.3, 0.12, top - 0.13, top, C('#55534f'), FLAT); });
    cap(m, ring, top - 0.004, C('#504f4c'), STYLE.plain); for (const k of [0, 1, 2]) { const [x, z] = graves(2.9 + k * 0.34, 4.4); block(x, z, 0.245, 0.17 + 0, 1.2, low, top - 0.24 - k * 0.2, GRANITE); }
    for (let i = 0; i < 2; i++) for (let k = 0; k < 9; k++) { const [x, z] = graves(7 + i * 3.4, -11 + k * 1.75), y = t.ground(x, z); block(x, z, 0.245, 0.34, 0.24, y - 0.2, y + 0.13, C('#5a5855')); for (const o of [-0.5, 0, 0.5]) box(m, x + 0.55, z + o * 0.6, 1, 0, 0.07, 0.07, y, y + 0.16, C(k % 2 ? '#a51d2a' : '#d8d4c6'), 0.3); }
    for (const u of [-0.85, 0.75]) { const [x, z] = PLACES.love, y = t.ground(x + u, z); block(x + u, z, 0, 0.22, 0.42, y - 0.3, y + 0.13, C('#64635f'), TEXTURE.rock); }
    // The bear's pedestal narrows upwards.
    { const [x, z] = PLACES.bear, y = t.ground(x, z); block(x, z, 0, 0.42, 0.42, y - 0.4, y + 0.45, C('#6d6c68'), TEXTURE.pebble); block(x, z, 0, 0.38, 0.38, y + 0.45, y + 0.86, C('#6d6c68'), TEXTURE.pebble); block(x, z, 0, 0.31, 0.44, y + 0.86, y + 0.98, C('#75594a'), TEXTURE.concrete); }
    // The lookout chair: two massive pieces of red granite, a seat and a back, on two steps.
    { const [x, z] = PLACES.chair, y = t.ground(x, z), s = side([x - 0.6 * 2, z - 0.8 * 2], [x + 0.6 * 2, z + 0.8 * 2], [x + 0.8, z - 0.6]), c = s.len / 2, stone = [STYLE.plain, TEXTURE.rock, 1.4], red = C('#c39a8a'); for (const [l, o0, o1, h0, h1] of [[1.05, -0.95, 0.95, -0.3, 0.17], [0.8, -0.85, 0.6, 0.17, 0.34], [0.46, -0.6, 0.32, 0.34, 0.8], [0.46, -0.72, -0.4, 0.34, 1.62]]) beam(m, s, c - l, c + l, o0, o1, y + h0, y + h1, red, stone); }
    this.kettle(m);
    // Soldier's grave of 1855: a patch of fieldstones with an upright stone. The peace tree's stone with its plate.
    { const [x, z] = PLACES.soldier; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const px = x + i * 0.56 + 0.12 * Math.sin(j * 7 + i), pz = z + j * 0.56 + 0.12 * Math.cos(i * 5 + j), y = t.ground(px, pz); block(px, pz, Math.sin(i * 3 + j * 5), 0.24 + 0.04 * Math.sin(i * 9 + j), 0.25, y - 0.2, y + 0.05 + 0.03 * Math.sin(i * 4 + j * 6), C('#77716a')); } const y = t.ground(x, z - 1.5); block(x, z - 1.5, 0.1, 0.4, 0.16, y - 0.3, y + 0.95, C('#6a6058')); block(x, z - 1.5, 0.1, 0.31, 0.12, y + 0.95, y + 1.12, C('#6a6058')); const s = side([x - 0.4, z - 1.33], [x + 0.4, z - 1.31], [x, z - 1.6]); beam(m, s, 0.16, 0.64, 0, 0.02, y + 0.45, y + 0.8, C('#3f3a2c'), METAL); }
    { const [x, z] = PLACES.peace, y = t.ground(x, z); block(x, z, 0.3, 0.55, 0.42, y - 0.3, y + 0.5, C('#7d6f66')); block(x, z, 0.5, 0.42, 0.32, y + 0.5, y + 0.86, C('#7d6f66')); const s = side([x - 0.5, z + 0.45], [x + 0.5, z + 0.45], [x, z]); beam(m, s, 0.28, 0.72, 0, 0.03, y + 0.4, y + 0.7, C('#5a5136'), METAL); }
    // Gun pits: thick rings of stone and concrete, open on one side.
    for (const [c, a0, a1] of [[PLACES.pitA, -0.7, 4.4], [PLACES.pitB, 1.95, 7.5]] as [P2, number, number][]) { const n = 18; for (let k = 0; k < n; k++) { const p = (i: number, r: number): P2 => { const a = a0 + ((a1 - a0) * i) / n; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]; }, q = p(k + 0.5, 2.2), y = t.ground(...q); lump(m, [p(k, 1.75), p(k + 1, 1.75), p(k + 1, 2.6), p(k, 2.6)], y - 0.8, y + 0.78 + 0.05 * Math.sin(k * 3.3), C('#87827a').multiplyScalar(0.92 + 0.14 * Math.abs(Math.sin(k * 2.7))), k % 5 ? TEXTURE.rock : TEXTURE.concrete); } }
  }

  update(x: number, z: number) { for (const p of this.parts) p.o.visible = Math.hypot(p.x - x, p.z - z) < p.far; }
}
