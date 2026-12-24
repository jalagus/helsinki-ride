// Cars. A smooth body is swept from rounded outlines; windows, lamps, grille and the gaps round doors are drawn on it
// by the shader, which knows where on the car each point lies, so they stay sharp from any distance.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { World } from './data';
import type { Terrain } from './terrain';

/** Points along the car, front at positive z: [z, height]. */
type Line = [number, number][];
interface Shape {
  long: number; wide: number; sill: number;
  /** Height of the bonnet, the lower edge of the windows and the boot; height of the roof. */
  deck: Line; roof: Line;
  /** Foot and top of the windscreen, top and foot of the rear window. */
  glass: [number, number, number, number];
  /** How far the sides lean in over the windows; how much the nose and the tail slope, 1 for a low car. */
  lean: number; nose: number; tail: number;
  doors: [number, number, number]; axles: [number, number]; wheel: number;
  /** Lower and upper edge, inner end as a share of the width, and how far round the corner it reaches. */
  lamp: [number, number, number, number]; rear: [number, number, number, number];
  /** Height of the black plastic along the bottom; where the side windows end. */
  clad: number; side: number; plate: number;
}

const SHAPES: Record<'small' | 'hatch' | 'estate' | 'sedan' | 'suv' | 'van', Shape> = {
  small: { long: 3.72, wide: 1.67, sill: 0.17, deck: [[1.86, 0.76], [1.55, 0.88], [0.98, 1.0], [0.2, 0.96], [-1.2, 1.01], [-1.86, 1.03]], roof: [[0.2, 1.42], [-0.35, 1.50], [-1.0, 1.48], [-1.62, 1.41]], glass: [0.98, 0.2, -1.62, -1.78], lean: 0.17, nose: 0.8, tail: 0.5, doors: [0.62, -0.38, -1.08], axles: [1.2, -1.2], wheel: 0.29, lamp: [0.62, 0.78, 0.56, 0.42], rear: [0.70, 0.98, 0.74, 0.16], clad: 0.24, side: -9, plate: 0.55 },
  hatch: { long: 4.28, wide: 1.79, sill: 0.17, deck: [[2.14, 0.74], [1.8, 0.86], [0.98, 0.99], [0.2, 0.94], [-1.4, 1.0], [-2.14, 1.03]], roof: [[0.12, 1.38], [-0.4, 1.46], [-1.1, 1.43], [-1.78, 1.34]], glass: [0.98, 0.12, -1.78, -2.02], lean: 0.19, nose: 1, tail: 0.75, doors: [0.70, -0.30, -1.14], axles: [1.28, -1.35], wheel: 0.32, lamp: [0.60, 0.72, 0.52, 0.52], rear: [0.76, 0.92, 0.58, 0.26], clad: 0.23, side: -9, plate: 0.64 },
  estate: { long: 4.72, wide: 1.83, sill: 0.17, deck: [[2.36, 0.72], [2.0, 0.84], [1.12, 0.98], [0.3, 0.93], [-1.6, 0.98], [-2.36, 1.0]], roof: [[0.24, 1.37], [-0.3, 1.45], [-1.4, 1.44], [-2.05, 1.36]], glass: [1.12, 0.24, -2.06, -2.28], lean: 0.19, nose: 1.05, tail: 0.6, doors: [0.80, -0.26, -1.18], axles: [1.42, -1.4], wheel: 0.33, lamp: [0.59, 0.70, 0.50, 0.55], rear: [0.74, 0.90, 0.56, 0.30], clad: 0.23, side: -9, plate: 0.62 },
  sedan: { long: 4.72, wide: 1.83, sill: 0.17, deck: [[2.36, 0.71], [2.0, 0.83], [1.1, 0.97], [0.3, 0.92], [-1.3, 0.99], [-1.75, 1.04], [-2.36, 1.03]], roof: [[0.2, 1.36], [-0.3, 1.43], [-0.8, 1.40], [-1.12, 1.33]], glass: [1.1, 0.2, -1.12, -1.82], lean: 0.2, nose: 1.05, tail: 0.55, doors: [0.78, -0.28, -1.16], axles: [1.4, -1.4], wheel: 0.33, lamp: [0.59, 0.69, 0.50, 0.55], rear: [0.76, 0.90, 0.50, 0.32], clad: 0.23, side: -9, plate: 0.60 },
  suv: { long: 4.52, wide: 1.87, sill: 0.24, deck: [[2.26, 0.92], [1.95, 1.0], [1.06, 1.12], [0.3, 1.06], [-1.5, 1.12], [-2.26, 1.15]], roof: [[0.24, 1.58], [-0.3, 1.66], [-1.2, 1.64], [-1.88, 1.55]], glass: [1.06, 0.24, -1.88, -2.14], lean: 0.18, nose: 0.7, tail: 0.6, doors: [0.74, -0.28, -1.16], axles: [1.36, -1.34], wheel: 0.36, lamp: [0.76, 0.87, 0.54, 0.48], rear: [0.86, 1.02, 0.60, 0.26], clad: 0.40, side: -9, plate: 0.74 },
  van: { long: 5.0, wide: 1.94, sill: 0.2, deck: [[2.5, 0.92], [2.25, 1.02], [1.62, 1.16], [0.8, 1.08], [-2.5, 1.10]], roof: [[0.92, 1.80], [0.4, 1.93], [-1.6, 1.94], [-2.42, 1.90]], glass: [1.62, 0.92, -2.42, -2.47], lean: 0.12, nose: 0.55, tail: 0.15, doors: [1.24, 0.16, -1.02], axles: [1.62, -1.5], wheel: 0.33, lamp: [0.76, 0.96, 0.62, 0.42], rear: [0.62, 1.02, 0.86, 0.07], clad: 0.33, side: 0.2, plate: 0.52 },
};
const KINDS = ['hatch', 'estate', 'suv', 'small', 'sedan', 'suv', 'estate', 'van'] as const;
// Finnish streets: mostly greys, black and white, with some blue and red.
const COLOURS = ['#c3c7c9', '#7f8487', '#15171a', '#e6e6e3', '#43484d', '#1d2f4a', '#6d1418', '#565b60', '#d8dad9', '#26292d', '#2b4a6b', '#a9adaf', '#454f41', '#101113'];

/** Height at `z`, rounded where the line bends. */
const height = (line: Line, z: number, r = 0.22) => {
  const at = (v: number) => {
    if (v >= line[0][0]) return line[0][1];
    for (let i = 1; i < line.length; i++) if (v >= line[i][0]) { const [z0, y0] = line[i - 1], [z1, y1] = line[i], t = (v - z1) / (z0 - z1); return y1 + (y0 - y1) * t; }
    return line[line.length - 1][1];
  };
  let s = 0; for (let k = -4; k <= 4; k++) s += at(z + (k / 4) * r); return s / 9;
};
const ease = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

interface Spot { x: number; z: number; front: number; back: number }
/** Half an outline seen from above, from the middle of the nose round the side to the middle of the tail. */
function outline(front: number, back: number, wide: number, [cf, pf, cb, pb]: number[], [n, m, k]: number[]): Spot[] {
  const out: Spot[] = [], put = (x: number, z: number) => out.push({ x, z, front: front - z, back: z - back }), bend = (a: number, p: number) => [Math.sin(a) ** (2 / p), 1 - Math.cos(a) ** (2 / p)];
  for (let i = 0; i <= n; i++) { const [x, d] = bend((i / n) * Math.PI * 0.5, pf); put(wide * x, front - cf * d); }
  for (let i = 1; i < m; i++) put(wide, front - cf + ((back + cb - front + cf) * i) / m);
  for (let i = k; i >= 0; i--) { const [x, d] = bend((i / k) * Math.PI * 0.5, pb); put(wide * x, back + cb * d); }
  return out;
}

/** What the shader reads at each corner: part of the car, height on it 0 to 1, share of the width; metres from the front and the back. */
class Skin {
  pos: number[] = []; nor: number[] = []; a: number[] = []; b: number[] = [];
  /** A grid of rows, mirrored to the other side, with normals smooth across everything in `sheets`. */
  add(sheets: { rows: (Spot & { y: number; v: number; wide: number })[][]; part: number }[]) {
    const sum = new Map<string, THREE.Vector3>(), key = (x: number, y: number, z: number) => `${Math.round(x * 4000)},${Math.round(y * 4000)},${Math.round(z * 4000)}`, tris: { p: THREE.Vector3; a: number[]; b: number[] }[] = [];
    const u = new THREE.Vector3(), w = new THREE.Vector3();
    for (const { rows, part } of sheets) for (let j = 1; j < rows.length; j++) for (let i = 1; i < rows[j].length; i++) for (const e of [1, -1]) {
      const c = [rows[j - 1][i - 1], rows[j - 1][i], rows[j][i], rows[j][i - 1]].map((q) => ({ p: new THREE.Vector3(q.x * e, q.y, q.z), a: [part, q.v, q.wide], b: [q.front, q.back] }));
      for (const t of [[0, 1, 2], [0, 2, 3]]) {
        const [p, q, r] = (e > 0 ? t : [t[0], t[2], t[1]]).map((k) => c[k]); u.subVectors(q.p, p.p); w.subVectors(r.p, p.p); u.cross(w); if (u.lengthSq() < 1e-14) continue;
        for (const o of [p, q, r]) { const id = key(o.p.x, o.p.y, o.p.z), n = sum.get(id); if (n) n.add(u); else sum.set(id, u.clone()); tris.push(o); }
      }
    }
    for (const o of tris) { const n = sum.get(key(o.p.x, o.p.y, o.p.z))!; w.copy(n).normalize(); this.pos.push(o.p.x, o.p.y, o.p.z); this.nor.push(w.x, w.y, w.z); this.a.push(...o.a); this.b.push(...o.b); }
  }
  /** A finished piece in the car's own colour. */
  piece(g: THREE.BufferGeometry) { const q = g.index ? g.toNonIndexed() : g; this.pos.push(...q.attributes.position.array); this.nor.push(...q.attributes.normal.array); for (let i = 0; i < q.attributes.position.count; i++) { this.a.push(4, 0, 0); this.b.push(9, 9); } }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aSpot', new THREE.Float32BufferAttribute(this.a, 3)); g.setAttribute('aEnds', new THREE.Float32BufferAttribute(this.b, 2)); return g;
  }
}

type Look = [colour: string, rough: number, metal: number];
const TYRE: Look = ['#17181a', 0.92, 0], DARK: Look = ['#050606', 1, 0], TRIM: Look = ['#101213', 0.55, 0], ALLOY: Look = ['#a4a8ab', 0.28, 0.85], STEEL: Look = ['#5c5f62', 0.4, 0.8], CHROME: Look = ['#c4c8ca', 0.12, 0.95];
function dress(g: THREE.BufferGeometry, look: Look) {
  const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, k = new THREE.Color(look[0]);
  for (const a of Object.keys(q.attributes)) if (a !== 'position' && a !== 'normal') q.deleteAttribute(a);
  q.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [k.r, k.g, k.b]).flat(), 3)); q.setAttribute('aLook', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [look[1], look[2]]).flat(), 2));
  return q;
}

/** Side inset, nose inset and tail inset of the lower body by height, 0 at the sill and 1 at the edge of the bonnet. */
const HULL: [number, number, number, number][] = [[0, 0.13, 0.16, 0.14], [0.03, 0.05, 0.07, 0.06], [0.09, 0.022, 0.022, 0.02], [0.2, 0.008, 0.004, 0.004], [0.34, 0.002, 0, 0], [0.48, 0.006, 0.004, 0.006], [0.6, 0.007, 0.022, 0.02], [0.7, 0, 0.05, 0.034], [0.79, 0.006, 0.09, 0.05], [0.87, 0.021, 0.135, 0.07], [0.935, 0.042, 0.18, 0.095], [0.975, 0.066, 0.215, 0.12], [1, 0.1, 0.25, 0.15]];

/** Strokes of the characters on a number plate: width, height and place; and which of them make up each character. */
const BARS: Record<string, [number, number, number, number]> = { a: [0.036, 0.009, 0, 0.028], b: [0.009, 0.034, 0.0135, 0.0145], c: [0.009, 0.034, 0.0135, -0.0145], d: [0.036, 0.009, 0, -0.028], e: [0.009, 0.034, -0.0135, -0.0145], f: [0.009, 0.034, -0.0135, 0.0145], g: [0.03, 0.009, 0, 0] };
const STROKES: Record<string, string> = { A: 'abcefg', C: 'afed', E: 'afged', F: 'afge', H: 'fbgec', J: 'bcde', L: 'fed', P: 'abfge', U: 'fbecd', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgecd', 7: 'abc', 8: 'abcdefg', 9: 'abfgcd' };
/** A plate for each kind of car; made up. */
const PLATES = ['ELH372', 'CJA614', 'FUP285', 'JHE947', 'LPC536', 'HAF861'];

/** One kind of car: the painted body with all that the shader draws on it, and everything else. `fine` false is for far away. */
export function carModel(s: Shape, fine = true) {
  const skin = new Skin(), extra: THREE.BufferGeometry[] = [], solid = (g: THREE.BufferGeometry, look: Look) => extra.push(dress(g, look));
  const half = s.wide / 2, end = s.long / 2, count = fine ? [12, 26, 10] : [4, 7, 3], barrel = (z: number) => 1 - 0.035 * (z / end) ** 2;
  // The lower body.
  const hull = fine ? HULL : HULL.filter((_, i) => i % 3 === 0), ring = ([v, a, f, b]: (typeof HULL)[number]) => outline(end - f * s.nose, b * s.tail - end, half - a, [0.5, 3.0, 0.38, 3.6], count).map((q) => {
    const low = s.sill + 0.06 * ease(end - 0.7, end, Math.abs(q.z)); return { ...q, x: q.x * barrel(q.z), y: low + (height(s.deck, q.z) - low) * v, v, wide: q.x / (half - a) };
  });
  const rows = hull.map(ring), edge = rows[rows.length - 1], floor = rows[0];
  const over = (from: typeof edge, crown: number, sharp: number, n: number) => Array.from({ length: n + 1 }, (_, k) => from.map((q) => { const t = 1 - k / n; return { ...q, x: q.x * t, y: q.y + crown * Math.min(1, q.x / (half * 0.5)) * (1 - t ** sharp), wide: q.wide * t }; }));
  skin.add([{ rows, part: 0 }, { rows: over(edge, 0.05, 2.6, fine ? 7 : 2), part: 1 }]);
  skin.add([{ rows: [floor.map((q) => ({ ...q, x: 0 })), floor], part: 5 }]);
  // The cabin.
  const [z0, z1, z2, z3] = s.glass, tall = fine ? [0, 0.06, 0.16, 0.3, 0.45, 0.6, 0.75, 0.86, 0.93, 0.975, 1] : [0, 0.5, 0.93, 1], foot = outline(z0, z3, half - 0.075, [0.22, 2.3, 0.16, 3], count), top = outline(z1, z2, half - 0.075 - s.lean, [0.2, 2.4, 0.14, 3], count);
  const cabin = tall.map((v) => {
    const wide = half - 0.075 - s.lean * v + 0.028 * Math.sin(Math.PI * v) - 0.035 * ease(0.86, 1, v), f = z0 + (z1 - z0) * v + 0.045 * Math.sin(Math.PI * v), b = z3 + (z2 - z3) * v - 0.03 * Math.sin(Math.PI * v);
    return outline(f, b, wide, [0.22, 2.35, 0.15, 3], count).map((q, i) => { const y0 = height(s.deck, foot[i].z) - 0.03, y1 = height(s.roof, top[i].z) - 0.045; return { ...q, x: q.x * barrel(q.z), y: y0 + (y1 - y0) * (v - 0.02 * ease(0.93, 1, v)), v, wide: q.x / wide }; });
  });
  skin.add([{ rows: cabin, part: 2 }, { rows: over(cabin[cabin.length - 1], 0.065, 2.2, fine ? 6 : 2), part: 3 }]);

  // Wheels in dark wells. The shader cuts the arches out of the body.
  const R = s.wheel;
  for (const v of s.axles) for (const e of [-1, 1]) {
    const face = half * barrel(v) - 0.02, put = (g: THREE.BufferGeometry, look: Look) => solid(g.rotateZ(-e * Math.PI / 2).translate(e * (face - 0.105), R, v), look), seg = fine ? 36 : 12;
    const turned = (p: [number, number][]) => new THREE.LatheGeometry(p.map(([r, x]) => new THREE.Vector2(r, x)), seg);
    const well = new THREE.CylinderGeometry(R + 0.075, R + 0.075, 0.34, fine ? 28 : 10, 1, true, -0.3, Math.PI + 0.6), index = well.index!.array; for (let i = 0; i < index.length; i += 3) { const t = index[i]; index[i] = index[i + 1]; index[i + 1] = t; }
    solid(well.rotateZ(Math.PI / 2).translate(e * (half * barrel(v) - 0.19), R + 0.01, v), DARK); solid(new THREE.CylinderGeometry(R + 0.075, R + 0.075, 0.01, fine ? 28 : 10, 1, false, -0.3, Math.PI + 0.6).rotateZ(Math.PI / 2).translate(e * (half - 0.36), R + 0.01, v), DARK);
    put(turned([[R * 0.68, -0.095], [R * 0.84, -0.105], [R * 0.955, -0.098], [R * 0.995, -0.078], [R, 0], [R * 0.995, 0.078], [R * 0.955, 0.098], [R * 0.84, 0.107], [R * 0.70, 0.096], [R * 0.68, 0.088]]), TYRE);
    put(turned([[R * 0.70, 0.094], [R * 0.685, 0.098], [R * 0.655, 0.086], [R * 0.62, 0.03], [R * 0.6, -0.06]]), ALLOY);
    put(new THREE.CylinderGeometry(R * 0.6, R * 0.6, 0.01, seg).translate(0, -0.05, 0), DARK);
    if (!fine) { put(new THREE.CylinderGeometry(R * 0.5, R * 0.5, 0.02, seg).translate(0, 0.05, 0), STEEL); continue; }
    put(new THREE.CylinderGeometry(R * 0.46, R * 0.46, 0.02, 28).translate(0, -0.01, 0), STEEL);
    // Five pairs of spokes that dip towards the hub.
    for (let k = 0; k < 5; k++) for (const o of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.026, 0.024, R * 0.56, 1, 1, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getZ(i) / (R * 0.56) + 0.5; p.setX(i, p.getX(i) * (1.25 - 0.35 * t) + o * (0.014 + 0.026 * t)); p.setY(i, p.getY(i) + 0.052 + 0.03 * t * t); }
      g.computeVertexNormals(); put(g.translate(0, 0, R * 0.38).rotateY((k * Math.PI * 2) / 5), ALLOY);
    }
    put(new THREE.CylinderGeometry(R * 0.15, R * 0.19, 0.03, 20).translate(0, 0.062, 0), ALLOY); put(new THREE.CylinderGeometry(R * 0.09, R * 0.09, 0.006, 16).translate(0, 0.079, 0), TRIM);
  }
  if (fine) {
    const at = (z: number, v: number) => { const i = HULL.findIndex((q) => q[0] >= v); return (half - HULL[i][1]) * barrel(z); };
    for (const e of [-1, 1]) {
      // Mirrors: a painted cap on a black arm, with the glass facing back.
      const mz = z0 - 0.42, my = height(s.deck, mz) + 0.115, mx = half + 0.075;
      skin.piece(new THREE.SphereGeometry(1, 20, 14).scale(0.105, 0.068, 0.078).translate(e * mx, my, mz)); solid(new THREE.SphereGeometry(1, 16, 8).scale(0.088, 0.053, 0.012).translate(e * mx, my, mz - 0.069), CHROME); solid(new THREE.BoxGeometry(0.15, 0.035, 0.05).translate(e * (half - 0.03), my - 0.055, mz), TRIM);
      for (const d of s.side > -5 ? [s.doors[1]] : s.doors.slice(1)) { const z = d + 0.13, y = height(s.deck, z) - 0.135; skin.piece(new THREE.CapsuleGeometry(0.014, 0.15, 4, 10).rotateX(Math.PI / 2).translate(e * (at(z, 0.8) + 0.014), y, z)); solid(new THREE.BoxGeometry(0.004, 0.036, 0.11).translate(e * (at(z, 0.8) + 0.002), y, z), DARK); }
      if (s === SHAPES.suv || s === SHAPES.estate) {
        const a = z1 - 0.3, b = z2 + 0.2, x = half - 0.075 - s.lean - 0.075, path = Array.from({ length: 13 }, (_, i) => { const z = a + ((b - a) * i) / 12, t = i / 12; return new THREE.Vector3(e * x * barrel(z), height(s.roof, z) - 0.045 + 0.045 * Math.min(1, 9 * t, 9 * (1 - t)), z); });
        solid(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 40, 0.014, 8), s === SHAPES.suv ? TRIM : CHROME);
      }
      // Number plate: white, a blue strip, black characters.
      const y = e > 0 ? Math.max(s.sill + 0.25, s.lamp[0] - 0.2) : s.plate, z = e * (end + 0.006 - (e < 0 ? 0.02 * s.tail : 0));
      solid(new THREE.BoxGeometry(0.46, 0.112, 0.014).translate(0, y, z), TRIM); solid(new THREE.BoxGeometry(0.44, 0.095, 0.016).translate(0, y, z + e * 0.002), ['#dfe0dc', 0.45, 0]); solid(new THREE.BoxGeometry(0.035, 0.095, 0.016).translate(-e * -0.2 * -1, y, z + e * 0.003), ['#123a86', 0.45, 0]);
      [...PLATES[Object.values(SHAPES).indexOf(s) % PLATES.length]].forEach((mark, i) => { const bars = STROKES[mark]; const x = -0.135 + i * 0.056 + (i > 2 ? 0.03 : 0); for (const k of bars) { const [w, h, dx, dy] = BARS[k]; solid(new THREE.BoxGeometry(w, h, 0.016).translate(e * (x + dx), y + dy, z + e * 0.0035), ['#121212', 0.6, 0]); } });
      solid(new THREE.CylinderGeometry(0.042, 0.042, 0.02, 24).rotateX(Math.PI / 2).translate(0, e > 0 ? (s.lamp[0] + s.lamp[1]) / 2 : s.plate + 0.17, e * (end - (e > 0 ? 0.035 * s.nose : 0.045 * s.tail))), CHROME);
    }
    if (s !== SHAPES.van) solid(new THREE.ConeGeometry(0.05, 0.075, 12).scale(0.42, 1, 1.7).translate(0, height(s.roof, z2 + 0.22) + 0.045, z2 + 0.22), TRIM);
  }
  return { paint: skin.build(), rest: mergeGeometries(extra)! };
}

/** Paint, and by place on the car: glass, lamps, grille, gaps, plastic and the arches of the wheels. */
function bodyMaterial(s: Shape) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.4, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04 }), v4 = (a: number, b: number, c: number, d: number) => new THREE.Vector4(a, b, c, d);
  const car = [v4(...s.doors, s.side), v4(...s.axles, s.wheel, s.clad), v4(...s.lamp), v4(...s.rear), v4(s.long / 2, s.wide / 2, s.glass[0], height(s.roof, -0.4) - height(s.deck, -0.4))];
  m.onBeforeCompile = (p) => {
    p.uniforms.uCar = { value: car };
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSpot; attribute vec2 aEnds; varying vec3 vSpot, vOwn; varying vec2 vEnds;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = aSpot; vEnds = aEnds; vOwn = position;');
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vSpot, vOwn; varying vec2 vEnds; uniform vec4 uCar[5];
      vec3 diffuseColorCar, carGlow; float carRough, carMetal, carCoat;
      float within(float d) { return clamp(d / max(fwidth(d), 1e-5) + 0.5, 0.0, 1.0); }
      float gap(float d) { float w = max(0.0035, fwidth(d) * 0.6); return smoothstep(w * 1.6, w * 0.6, abs(d)) * min(1.0, 0.0035 / w + 0.25); }
      float soft(vec2 d, float r) { return min(d.x, d.y) > r ? min(d.x, d.y) : r - length(max(vec2(r) - d, 0.0)); }
      void look(float k, vec3 c, float rough, float metal, float coat) { diffuseColorCar = mix(diffuseColorCar, c, k); carRough = mix(carRough, rough, k); carMetal = mix(carMetal, metal, k); carCoat = mix(carCoat, coat, k); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        diffuseColorCar = diffuseColor.rgb; carRough = roughness; carMetal = metalness; carCoat = 1.0; carGlow = vec3(0.0);
        const vec3 BLACK = vec3(0.010, 0.011, 0.012), GLASS = vec3(0.006, 0.009, 0.010); int part = int(vSpot.x + 0.5);
        float ax = abs(vOwn.x), y = vOwn.y, z = vOwn.z, H = uCar[4].y; vec4 door = uCar[0], wheel = uCar[1], lamp = uCar[2], tail = uCar[3];
        if (part == 0) {
          float r = 9.0; for (int i = 0; i < 2; i++) { float a = z - (i == 0 ? wheel.x : wheel.y); r = min(r, y < wheel.z ? abs(a) : length(vec2(a, y - wheel.z))); }
          if (ax > H * 0.55 && r < wheel.z + 0.05) discard;
          // Dust from the road, thickest low down and behind the wheels.
          float dust = 0.55 * smoothstep(0.62, 0.18, y) + 0.25 * smoothstep(0.30, 0.0, r - wheel.z);
          look(dust * 0.45, vec3(0.115, 0.105, 0.09), 0.85, 0.0, 0.25);
          float flank = smoothstep(0.93, 0.97, vSpot.z), low = wheel.w + (door.w > -5.0 ? 0.0 : 0.02 * smoothstep(0.6, 0.0, min(vEnds.x, vEnds.y)));
          float cut = 0.0; for (int i = 0; i < 3; i++) if (i < 2 || door.w < -5.0) cut = max(cut, gap(z - door[i] - 0.03 * smoothstep(0.6, 0.2, vSpot.y)));
          cut *= step(0.13, vSpot.y); if (door.w > -5.0) cut = max(cut, gap(z + 1.0) * step(0.13, vSpot.y));
          cut = max(cut, gap(vSpot.y - 0.13) * step(z, door.x) * step(door.w > -5.0 ? -1.0 : door.z, z)); look(cut * flank, vec3(0.004), 0.9, 0.0, 0.0);
          // A fold along the side catches the light.
          diffuseColorCar *= 1.0 - 0.16 * flank * smoothstep(0.02, 0.0, abs(vSpot.y - 0.66));
          if (vOwn.x > 0.0) { vec2 f = abs(vec2(z - wheel.y - 0.02, y - wheel.z * 2.0 - 0.17)) - 0.062; look(gap(max(f.x, f.y)) * flank * 0.8, vec3(0.006), 0.9, 0.0, 0.0); }
          look(max(within(low - y), wheel.w > 0.36 ? within(wheel.z + 0.105 - r) * flank : 0.0), vec3(0.022, 0.023, 0.024), 0.72, 0.0, 0.0);
          look(within(wheel.z + 0.058 - r) * flank, vec3(0.004), 0.9, 0.0, 0.0);
          if (z > 0.0) {
            // Lamps sweep back round the corners, with a lit strip along the lower edge.
            float t = clamp((ax / H - lamp.z) / (1.0 - lamp.z), 0.0, 1.0) * 0.6 + 0.4 * smoothstep(0.1, lamp.w, vEnds.x), lo = lamp.x + 0.035 * t, hi = lamp.y + 0.035 * t, mid = (lo + hi) * 0.5, tall = hi - lo;
            float d = soft(vec2(min(ax - lamp.z * H, lamp.w - vEnds.x), min(y - lo, hi - y)), 0.03), on = within(d);
            float intake = soft(vec2(H * 0.60 - ax, min(y - low + 0.03, lamp.x - 0.09 - y)), 0.03), slats = 0.35 + 0.65 * smoothstep(0.2, 0.5, abs(fract(y * 34.0) - 0.5) * 1.0);
            float front = step(vEnds.x, 0.34), upper = soft(vec2(lamp.z * H - 0.03 - ax, min(y - lamp.x - 0.012, lamp.y - 0.01 - y)), 0.02);
            look(front * within(intake), vec3(0.016) * slats, 0.7, 0.0, 0.0); look(front * within(upper), vec3(0.02) * slats, 0.35, 0.3, 0.5);
            look(front * within(0.006 - abs(upper + 0.004)), vec3(0.55), 0.15, 0.95, 0.0);
            float vent = soft(vec2(min(ax - H * 0.66, H * 0.86 - ax), min(y - low - 0.01, lamp.x - 0.13 - y)), 0.02); look(front * within(vent), vec3(0.008), 0.8, 0.0, 0.0);
            look(on, vec3(0.03, 0.034, 0.038), 0.12, 0.5, 1.0);
            for (int i = 0; i < 2; i++) { float q = length(vec2(ax - H * (lamp.z + 0.13 + 0.17 * float(i)), y - mid - 0.012)) - tall * 0.27; look(on * within(-q), vec3(0.72, 0.76, 0.80) * (0.35 + 0.65 * smoothstep(-tall * 0.27, 0.0, q)), 0.08, 0.7, 1.0); look(on * within(0.004 - abs(q)), vec3(0.7), 0.1, 1.0, 1.0); }
            float strip = on * within(0.010 - abs(y - lo - 0.017)); look(strip, vec3(0.6), 0.3, 0.0, 1.0); carGlow += strip * vec3(0.06);
          } else {
            float side = vEnds.y, lo = tail.x + 0.02 * smoothstep(0.0, tail.w, side), d = soft(vec2(min(ax - tail.z * H, tail.w - side), min(y - lo, tail.y - y)), 0.03), on = within(d), back = step(side, 0.3);
            // Tailgate, bumper and what is black below.
            float gate = max(gap(ax - H * 0.82) * step(tail.x - 0.24, y), gap(y - tail.x + 0.24) * step(ax, H * 0.82)); if (door.w > -5.0) gate = max(gate, gap(ax) * step(tail.x - 0.24, y));
            look(back * gate, vec3(0.004), 0.9, 0.0, 0.0); look(back * within(soft(vec2(H * 0.72 - ax, low + 0.11 - y), 0.03)), vec3(0.018), 0.7, 0.0, 0.0);
            look(on, vec3(0.20, 0.006, 0.009) * (0.55 + 0.45 * smoothstep(0.25, 0.5, abs(fract((y - lo) * 26.0) - 0.5))), 0.08, 0.1, 1.0);
            float light = on * within(0.009 - abs(d - 0.022)); look(light, vec3(0.42, 0.012, 0.014), 0.2, 0.0, 1.0);
            look(on * within(soft(vec2(0.045 - abs(ax - H * (tail.z + 0.10)), 0.02 - abs(y - lo - 0.035)), 0.01)), vec3(0.6), 0.1, 0.3, 1.0);
          }
        } else if (part == 1) {
          float cowl = uCar[4].z; look(gap(vSpot.z - 0.86) * step(cowl, z) * step(0.10, vEnds.x), vec3(0.004), 0.9, 0.0, 0.0); look(within(cowl + 0.075 - z) * step(cowl - 0.4, z), vec3(0.012), 0.75, 0.0, 0.0);
          diffuseColorCar *= 1.0 - 0.10 * smoothstep(0.025, 0.0, abs(vSpot.z - 0.62)) * step(cowl, z);
        } else if (part == 2) {
          float tall = uCar[4].w, h = vSpot.y * tall, top = 0.90 * tall, base = 0.115 * tall, d;
          if (vEnds.x < 0.30 && vSpot.z < 0.955 && z > -0.2) d = soft(vec2((0.925 - vSpot.z) * H, min(h - 0.02, 0.955 * tall - h)), 0.05);
          else if (vEnds.y < 0.17 && vSpot.z < 0.95 && z < 0.0) { d = soft(vec2((0.885 - vSpot.z) * H, min(h - base * 0.9, 0.90 * tall - h)), 0.06); if (door.w > -5.0) d = min(d, abs(ax) - 0.05); }
          else { float front = vEnds.x - 0.27, back = min(vEnds.y - 0.24, z - door.w); d = soft(vec2(min(front, back), min(h - base, top - h)), 0.05); float post = min(abs(z - door.y) - 0.035, door.w > -5.0 ? 9.0 : abs(z - door.z) - 0.028); look(within(d) * within(-post), vec3(0.008), 0.18, 0.0, 1.0); look(within(0.011 - abs(d + 0.009)), vec3(0.012), 0.5, 0.0, 0.2); d = min(d, post); }
          // Through the glass, the darker lower half hints at seats.
          look(within(d), GLASS * (0.6 + 1.6 * smoothstep(0.35, 0.8, vSpot.y)), 0.02, 0.0, 1.0); look(within(d) * (1.0 - within(d - 0.022)) * 0.8, vec3(0.003), 0.1, 0.0, 1.0);
        } else if (part == 5) look(1.0, vec3(0.006), 0.95, 0.0, 0.0);
        diffuseColor.rgb = diffuseColorCar;
      }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = carRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = carMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += carGlow;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= carCoat;');
  };
  m.customProgramCacheKey = () => 'car body';
  return m;
}

/** Attribute-driven roughness and metal for parts that share one material. */
export function partsMaterial(key: string) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aLook; varying vec2 vLook;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = aLook;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLook;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vLook.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vLook.y;');
  };
  m.customProgramCacheKey = () => key;
  return m;
}

const MOST = 90, NEAR = 45, FAR = 330;
export type CarKind = keyof typeof SHAPES;
/** Draws cars of every kind wherever it is told to. */
export class CarSet {
  readonly group = new THREE.Group();
  private sets: { kind: CarKind; fine: boolean; meshes: THREE.InstancedMesh[]; n: number }[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private one = new THREE.Vector3(1, 1, 1);
  private tint = new THREE.Color();

  constructor(private t: Terrain, most = MOST, far = 240) {
    const rest = partsMaterial('car');
    for (const kind of Object.keys(SHAPES) as CarKind[]) { const paint = bodyMaterial(SHAPES[kind]); for (const fine of [true, false]) {
      const g = carModel(SHAPES[kind], fine), meshes = [new THREE.InstancedMesh(g.paint, paint, fine ? most : far), new THREE.InstancedMesh(g.rest, rest, fine ? most : far)];
      for (const o of meshes) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.count = 0; this.group.add(o); }
      meshes[0].setColorAt(0, this.tint);
      this.sets.push({ kind, fine, meshes, n: 0 });
    } }
  }
  static kind(number: number): CarKind { return KINDS[number % KINDS.length]; }
  /** Where the lamps of a car are, at the front and at the back: metres along it, to the side, and up. */
  static lamps(number: number): [[number, number, number], [number, number, number]] { const s = SHAPES[CarSet.kind(number)], h = s.wide / 2; return [[s.long / 2 - 0.12, h * (s.lamp[2] + 0.2), (s.lamp[0] + s.lamp[1]) / 2 + 0.02], [0.03 - s.long / 2, h * (s.rear[2] + 0.2), (s.rear[0] + s.rear[1]) / 2]]; }
  begin() { for (const s of this.sets) s.n = 0; }
  put(x: number, z: number, heading: number, number: number, distance: number, y?: number, lean?: [number, number]) {
    const kind = CarSet.kind(number), s = this.sets.find((q) => q.kind === kind && q.fine === distance < NEAR)!; if (s.n >= s.meshes[0].instanceMatrix.count) return;
    const c = Math.cos(heading), k = Math.sin(heading), at = (u: number, v: number) => this.t.street(x + k * u + c * v, z + c * u - k * v);
    if (y == null) { const f = (at(1.35, 0.8) + at(1.35, -0.8)) / 2, b = (at(-1.35, 0.8) + at(-1.35, -0.8)) / 2, l = (at(1.35, 0.8) + at(-1.35, 0.8)) / 2, r = (at(1.35, -0.8) + at(-1.35, -0.8)) / 2; y = (f + b) / 2; lean = [-Math.atan((f - b) / 2.7), Math.atan((l - r) / 1.6)]; }
    this.m.compose(new THREE.Vector3(x, y, z), this.q.setFromEuler(this.e.set(lean?.[0] ?? 0, heading, lean?.[1] ?? 0)), this.one);
    for (const o of s.meshes) o.setMatrixAt(s.n, this.m);
    s.meshes[0].setColorAt(s.n, this.tint.set(kind === 'van' && number % 3 ? '#e6e6e2' : COLOURS[Math.floor(number / 8) % COLOURS.length])); s.n++;
  }
  end() { for (const s of this.sets) for (const o of s.meshes) { o.count = s.n; o.visible = s.n > 0; o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; } }
}

/** The outline of each parked car, for bumping into. */
export const carLines = (world: Pick<World, 'cars'>): [number, number][][] => (world.cars ?? []).map(([x, z, a, n]) => {
  const s = SHAPES[CarSet.kind(n)], k = Math.sin(a), c = Math.cos(a), l = s.long / 2 - 0.05, w = s.wide / 2 - 0.05;
  return ([[l, w], [l, -w], [-l, -w], [-l, w], [l, w]] as const).map(([u, v]) => [x + k * u + c * v, z + c * u - k * v]);
});

export class ParkedCars {
  readonly set: CarSet;
  private was = { x: 1e9, z: 1e9 };
  reach = FAR;
  constructor(private world: World, t: Terrain) { this.set = new CarSet(t); }
  update(x: number, z: number) {
    if (Math.hypot(x - this.was.x, z - this.was.z) < 6) return; this.was = { x, z };
    this.set.begin(); for (const [cx, cz, a, n] of this.world.cars ?? []) { const d = Math.hypot(cx - x, cz - z); if (d < this.reach) this.set.put(cx, cz, a, n, d); } this.set.end();
  }
}
