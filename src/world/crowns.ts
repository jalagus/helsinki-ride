// Trees made of twigs. A tree is wood and a list of places where a twig sits; what is drawn there depends on how near it is:
// close by a small mesh with real leaves (`twigMesh`, drawn once per place), further off one card with the picture of that very twig (`foliage.ts` paints it from the same mesh).
// Models are one metre tall, as in treeModels.ts, and as wide as `BUILD` there says, whatever grows here.
import * as THREE from 'three';
import { COLUMN, COLUMNS, rng } from './foliage';
import { BARK, BUILD, climb, Growth, type Kind } from './treeModels';

type V3 = THREE.Vector3;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), UP = v(0, 1, 0);

/** Which cell of the texture columns `single` and `unit` a kind of twig has: four to a column. */
export const CELL = { birch: 0, maple: 1, pine: 2, spruce: 3, linden: 4, aspen: 5, oak: 6, rowan: 7, alder: 8, willow: 9, oval: 10 };
export type Twig = keyof typeof CELL;

/** A crown whose branches fork: where it is widest, how far it reaches sideways, up and down from there, how square its shoulders are, and how its limbs set out. */
interface Dome { mid: number; wide: number; up: number; down: number; square: number; limbs: number; long: number; steep: [number, number]; /** how unevenly it bulges */ bulge: number; }
/** How a model grows: height of its lowest limbs and of the end of its trunk, number of twigs and their length, how open it is, how dark inside, and its triangles on Low. */
interface Spec { twig: Twig; low: number; top: number; most: number; size: number; gap: number; deep: number; green: string; bark: string; thin: string; light: number; reach?: number; limbs?: number; /** share of side branches, and how far they hang */ lush?: number; hang?: number; young?: boolean; dome?: Dome }
const BIRCH = { twig: 'birch', top: 0.95, gap: 0.20, deep: 0.28, green: '#8fa459', bark: '#f1eee6', thin: '#5a4a40' } as const, PINE = { twig: 'pine', gap: 0.16, deep: 0.34, green: '#83995e', bark: '#988470', thin: '#9a6a4a' } as const, SPRUCE = { twig: 'spruce', top: 0.965, gap: 0, deep: 0.34, green: '#5e7650', bark: '#86786a', thin: '#5c5044' } as const;
const BROAD = { gap: 0.22, deep: 0.22, bark: '#a0978a', thin: '#80796e' } as const;
/** All kinds and variants that grow here. The map knows no species beyond its kinds: `leaf` is a linden, maple, aspen, old oak, a slim linden from a closed stand and a young rowan. */
export const GROWN: Partial<Record<string, Spec>> = {
  'birch 0': { ...BIRCH, low: 0.22, most: 1920, size: 0.038, reach: 0.205, limbs: 27, light: 3400 },
  'birch 1': { ...BIRCH, low: 0.33, most: 1850, size: 0.037, reach: 0.190, limbs: 23, light: 3400 },
  'birch 2': { ...BIRCH, low: 0.18, most: 1920, size: 0.041, reach: 0.235, limbs: 26, hang: 1.25, light: 3400 },
  'birch 3': { ...BIRCH, low: 0.47, most: 1400, size: 0.036, reach: 0.150, limbs: 17, hang: 0.8, light: 2350 }, // from a closed stand
  'birch 4': { ...BIRCH, low: 0.07, most: 800, size: 0.062, reach: 0.200, limbs: 20, hang: 0.45, lush: 0.6, young: true, bark: '#8a6a55', light: 2200 },
  'pine 0': { ...PINE, low: 0.57, top: 0.90, most: 1900, size: 0.0245, reach: 0.265, limbs: 15, light: 2600 }, // flat and old
  'pine 1': { ...PINE, low: 0.50, top: 0.90, most: 1900, size: 0.0245, reach: 0.250, limbs: 17, light: 2700 },
  'pine 2': { ...PINE, low: 0.40, top: 0.91, most: 1900, size: 0.0250, reach: 0.220, limbs: 18, light: 3000 },
  'pine 3': { ...PINE, low: 0.64, top: 0.92, most: 1400, size: 0.0230, reach: 0.170, limbs: 12, light: 1950 }, // from a closed stand
  'pine 4': { ...PINE, low: 0.07, top: 0.93, most: 1000, size: 0.0420, reach: 0.215, limbs: 26, lush: 0.6, young: true, light: 2600 },
  'spruce 0': { ...SPRUCE, low: 0.035, most: 3100, size: 0.042, reach: 0.190, limbs: 34, light: 4600 },
  'spruce 1': { ...SPRUCE, low: 0.05, most: 2900, size: 0.039, reach: 0.145, limbs: 37, light: 4900 },
  'spruce 2': { ...SPRUCE, low: 0.19, most: 2800, size: 0.038, reach: 0.170, limbs: 32, hang: 0.72, light: 4100 }, // from the forest: its lower branches have died
  'leaf 0': { ...BROAD, twig: 'linden', low: 0.17, top: 0.82, most: 2200, size: 0.046, green: '#88a853', light: 3800, dome: { mid: 0.50, wide: 0.30, up: 0.44, down: 0.36, square: 2.2, limbs: 14, long: 0.150, steep: [0.35, 1.2], bulge: 0.06 } },
  'leaf 1': { ...BROAD, twig: 'maple', low: 0.20, top: 0.70, most: 2640, size: 0.044, gap: 0.25, deep: 0.16, green: '#87a44e', light: 3400, dome: { mid: 0.56, wide: 0.345, up: 0.390, down: 0.35, square: 2.7, limbs: 11, long: 0.165, steep: [0.32, 1.15], bulge: 0.06 } },
  'leaf 2': { ...BROAD, twig: 'aspen', low: 0.28, top: 0.88, most: 2300, size: 0.046, green: '#92ae69', bark: '#a5a896', light: 4000, dome: { mid: 0.60, wide: 0.24, up: 0.34, down: 0.32, square: 2.0, limbs: 15, long: 0.125, steep: [0.45, 1.0], bulge: 0.12 } },
  'leaf 3': { ...BROAD, twig: 'oak', low: 0.18, top: 0.64, most: 2300, size: 0.046, gap: 0.30, deep: 0.18, green: '#829d51', bark: '#8d8578', light: 3400, dome: { mid: 0.55, wide: 0.37, up: 0.40, down: 0.34, square: 2.6, limbs: 10, long: 0.180, steep: [0.20, 1.1], bulge: 0.16 } },
  'leaf 4': { ...BROAD, twig: 'linden', low: 0.42, top: 0.90, most: 1650, size: 0.041, green: '#8aa957', light: 2700, dome: { mid: 0.68, wide: 0.185, up: 0.29, down: 0.27, square: 2.1, limbs: 13, long: 0.092, steep: [0.6, 1.0], bulge: 0.12 } },
  'leaf 5': { ...BROAD, twig: 'rowan', low: 0.08, top: 0.72, most: 620, size: 0.098, gap: 0.26, green: '#88a556', light: 2550, young: true, dome: { mid: 0.52, wide: 0.25, up: 0.44, down: 0.44, square: 2.1, limbs: 11, long: 0.150, steep: [0.9, 1.0], bulge: 0.14 } },
  'alder 0': { ...BROAD, twig: 'alder', low: 0.14, top: 0.93, most: 2000, size: 0.044, green: '#74934c', bark: '#7f766a', thin: '#5f564c', light: 4300, dome: { mid: 0.42, wide: 0.23, up: 0.54, down: 0.31, square: 1.5, limbs: 19, long: 0.120, steep: [0.35, 0.6], bulge: 0.08 } },
  'alder 1': { ...BROAD, twig: 'alder', low: 0.39, top: 0.93, most: 1500, size: 0.040, green: '#77964e', bark: '#7f766a', thin: '#5f564c', light: 3150, dome: { mid: 0.62, wide: 0.165, up: 0.36, down: 0.26, square: 1.7, limbs: 15, long: 0.088, steep: [0.45, 0.7], bulge: 0.10 } },
  'apple 0': { ...BROAD, twig: 'oval', low: 0.25, top: 0.58, most: 1500, size: 0.062, gap: 0.28, green: '#7f9650', bark: '#8c7f72', light: 3800, dome: { mid: 0.60, wide: 0.41, up: 0.37, down: 0.34, square: 2.4, limbs: 9, long: 0.190, steep: [0.35, 0.9], bulge: 0.14 } },
  'apple 1': { ...BROAD, twig: 'oval', low: 0.30, top: 0.62, most: 1500, size: 0.062, gap: 0.26, green: '#7f9650', bark: '#8c7f72', light: 3400, dome: { mid: 0.62, wide: 0.38, up: 0.36, down: 0.34, square: 2.2, limbs: 10, long: 0.175, steep: [0.45, 1.0], bulge: 0.12 } },
  'bush 0': { ...BROAD, twig: 'willow', low: 0, top: 0.6, most: 300, size: 0.165, gap: 0.04, deep: 0.30, green: '#84995e', bark: '#6e6254', thin: '#6a5a48', light: 420, dome: { mid: 0.40, wide: 0.42, up: 0.50, down: 0.42, square: 2.3, limbs: 11, long: 0.4, steep: [0.25, 2.4], bulge: 0.15 } },
  'bush 1': { ...BROAD, twig: 'oval', low: 0, top: 0.6, most: 320, size: 0.155, gap: 0.04, deep: 0.26, green: '#7a944c', bark: '#6e6254', thin: '#6a5a48', light: 360, dome: { mid: 0.40, wide: 0.42, up: 0.50, down: 0.42, square: 2.6, limbs: 10, long: 0.4, steep: [0.2, 2.2], bulge: 0.13 } },
  'hedge 0': { ...BROAD, twig: 'oval', low: 0, top: 1, most: 420, size: 0.125, gap: 0, deep: 0.26, green: '#76904a', light: 640 },
};
export const twigOf = (kind: Kind, variant: number): Twig | undefined => GROWN[`${kind} ${variant}`]?.twig;

/** Where a cell lies in the texture: left, bottom, width, height. A little is left out at its sides, or its neighbours shine in when it is small. */
export function cellOf(column: number, twig: Twig): [number, number, number, number] {
  const k = CELL[twig], e = 0.004; return [(column + (k >> 2) + (k % 2) * 0.5 + e) / COLUMNS, (k % 4 < 2 ? 0.5 : 0) + e, (0.5 - 2 * e) / COLUMNS, 0.5 - 2 * e];
}

/** One leaf or shoot of a twig: from its foot along `y`, facing `z`, `long` and `wide`. `fold` is how far its sides stand up from the rib, `hue` how yellow it is. The ones with `keep` are left when half of them go. */
export interface Blade { at: V3; y: V3; z: V3; long: number; wide: number; fold: number; tone: number; hue: number; keep: boolean; /** only on Ultra, and only close by */ more?: boolean }
export interface TwigShape { blades: Blade[]; stems: { from: V3; to: V3; wide: number }[] }
/** How much larger the remaining half of the leaves is. */
const LARGER = (twig: Twig) => (twig === 'pine' ? 1.13 : 1.36); // pine keeps more of them: with half its needles gone a tuft looks like a star

/** A twig one unit long from its foot at 0 to its end at y = 1, seen best from +z. */
export function twigShape(twig: Twig): TwigShape {
  const r = rng(977 + CELL[twig] * 131), wob = (k: number) => (r() - 0.5) * k, blades: Blade[] = [], stems: TwigShape['stems'] = [];
  const leaf = (at: V3, y: V3, z: V3, long: number, wide: number, fold: number, tone: number, keep = blades.length % 2 === 0) => { y = y.clone().normalize(); z = z.clone().addScaledVector(y, -z.dot(y)).normalize(); blades.push({ at, y, z, long, wide, fold, tone, hue: wob(2), keep }); };
  if (twig === 'birch') {
    // Thin and zigzag, with leaves on slender stalks at every turn and two short side twigs.
    const run = (from: V3, dir: V3, long: number, n: number, big: number) => {
      stems.push({ from, to: from.clone().addScaledVector(dir, long), wide: 0.007 });
      for (let i = 0; i < n; i++) {
        const p = from.clone().addScaledVector(dir, (long * (i + 1)) / n), side = i % 2 ? 1 : -1, out = v(side * (0.75 + wob(0.4)), 0.35 + wob(0.7), wob(1.1)), foot = p.clone().addScaledVector(out, 0.03);
        leaf(foot, out, v(wob(1.1), wob(0.8), 1), big * (0.78 + 0.4 * r()), big * 0.80, 0.16 + 0.16 * r(), 0.66 + 0.46 * r());
        if (i % 3 !== 2) leaf(p.clone(), v(-out.x + wob(0.4), 0.7, wob(1.2)), v(wob(1.2), wob(0.9), 1), big * (0.65 + 0.3 * r()), big * 0.72, 0.2, 0.60 + 0.40 * r());
      }
      leaf(from.clone().addScaledVector(dir, long), dir.clone().add(v(wob(0.3), 0, wob(0.4))), v(wob(0.6), 0, 1), big, big * 0.8, 0.2, 1);
    };
    run(v(0, 0, 0), v(0, 1, 0), 0.85, 6, 0.168); run(v(0, 0.18, 0), v(0.72, 0.62, 0.3).normalize(), 0.42, 2, 0.162); run(v(0, 0.36, 0), v(-0.72, 0.6, -0.3).normalize(), 0.38, 2, 0.162);
    // Fuller where there is room for it: two more side twigs, towards the eye and away from it.
    const plain = blades.length; run(v(0, 0.28, 0), v(0.25, 0.70, 0.66).normalize(), 0.34, 2, 0.155); run(v(0, 0.50, 0), v(0.20, 0.72, -0.66).normalize(), 0.30, 2, 0.150); stems.length -= 2; blades.forEach((b, i) => { if (i >= plain) { b.more = true; b.keep = false; } });
  } else if (twig === 'maple') {
    // Leaves in pairs on long stalks, each pair turned a quarter against the last.
    stems.push({ from: v(0, 0, 0), to: v(0.02, 0.66, 0), wide: 0.012 });
    [[0.10, 0.33], [0.34, 0.34], [0.60, 0.365]].forEach(([t, big], i) => {
      for (const s of [-1, 1]) {
        const a = i % 2 ? 0.45 : 0, way = v(s * (0.85 - a), 0.30 + 0.35 * i + wob(0.3), i % 2 ? s * 0.55 : wob(0.3)).normalize(), foot = v(0.02 * t, t, 0).addScaledVector(way, 0.05 + 0.05 * r());
        leaf(foot, way.clone().add(v(0, 0, -0.45 + wob(0.7))), v(wob(1.0) + s * 0.25, wob(0.8), 1), big * (0.84 + 0.3 * r()), big * 1.05, 0.08 + 0.16 * r(), 0.52 + 0.62 * r(), (i + (s > 0 ? 1 : 0)) % 2 === 0);
      }
    });
    leaf(v(0.02, 0.64, 0), v(wob(0.3), 1, -0.1), v(wob(0.4), 0.1, 1), 0.33, 0.34, 0.12, 1.05, true);
    // Smaller ones in between, on Ultra: with the large ones alone the crown looked cut from paper against the sky.
    for (let i = 0; i < 4; i++) { const s = i % 2 ? 1 : -1, t = 0.20 + 0.13 * i, way = v(s * 0.55 + wob(0.4), 0.45 + wob(0.4), -s * 0.7 + wob(0.4)).normalize(); leaf(v(0, t, 0).addScaledVector(way, 0.06), way, v(wob(1.2), wob(0.8) + 0.3, 1), 0.23 * (0.8 + 0.4 * r()), 0.24, 0.10 + 0.16 * r(), 0.50 + 0.60 * r(), false); blades[blades.length - 1].more = true; }
  } else if (twig === 'oak') {
    // Leaves stand in a bunch at the end of the twig, on hardly any stalk.
    stems.push({ from: v(0, 0, 0), to: v(0, 0.52, 0), wide: 0.016 });
    for (let i = 0; i < 7; i++) { const a = i * 2.4, end = i / 6, out = v(Math.cos(a) * (0.95 - 0.5 * end), 0.25 + 0.7 * end + wob(0.3), Math.sin(a) * 0.75); leaf(v(0, 0.24 + 0.26 * end, 0), out, v(wob(1.1), wob(0.8) + 0.3, 1), 0.44 * (0.8 + 0.35 * r()), 0.27 * (0.85 + 0.3 * r()), 0.08 + 0.12 * r(), 0.56 + 0.56 * r()); }
  } else if (twig === 'rowan') {
    // Each blade is a whole feathered leaf, arching over.
    stems.push({ from: v(0, 0, 0), to: v(0, 0.55, 0), wide: 0.014 });
    for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, t = i / 5, out = v(s * (0.95 - 0.65 * t) + wob(0.2), 0.35 + 0.55 * t + wob(0.3), wob(0.9)); leaf(v(0, 0.10 + 0.44 * t, 0), out, v(wob(0.8), wob(0.6) + 0.2, 1), 0.50 * (0.8 + 0.3 * r()), 0.25 * (0.85 + 0.3 * r()), 0.10 + 0.14 * r(), 0.60 + 0.50 * r()); }
  } else if (twig === 'linden' || twig === 'aspen' || twig === 'alder' || twig === 'willow' || twig === 'oval') {
    // Leaves by turns at both sides of a long twig and of a short one beside it: number, length, width to length, how far they stand off, stalk, fold.
    const [n, big, broad, open, stalk, fold] = { linden: [8, 0.28, 0.92, 0.85, 0.06, 0.13], aspen: [12, 0.205, 1.0, 0.9, 0.09, 0], alder: [11, 0.25, 0.84, 0.8, 0.04, 0], willow: [17, 0.30, 0.27, 0.55, 0.01, 0], oval: [13, 0.235, 0.60, 0.75, 0.03, 0] }[twig];
    const main = Math.ceil(n * 0.66), side = v(0.62, 0.70, 0.35).normalize(); stems.push({ from: v(0, 0, 0), to: v(0, 0.80, 0), wide: 0.010 }, { from: v(0, 0.16, 0), to: v(0, 0.16, 0).addScaledVector(side, 0.46), wide: 0.008 });
    for (let i = 0; i < n; i++) {
      const first = i < main, t = first ? (i + 1) / main : (i - main + 1) / (n - main), s = i % 2 ? 1 : -1, last = t === 1, dir = first ? UP : side, p = first ? v(0, 0.80 * t, 0) : v(0, 0.16, 0).addScaledVector(side, 0.46 * t);
      const out = last ? dir.clone().add(v(wob(0.4), 0, wob(0.4))) : v(s * open * (1 + wob(0.4)), twig === 'willow' ? 0.8 : 0.35 + wob(0.6), wob(twig === 'linden' ? 0.7 : 1.2)).normalize();
      // Aspen leaves dangle from flat stalks and look every way.
      if (twig === 'aspen') out.y -= 0.45 * r(); leaf(p.clone().addScaledVector(out, stalk), out, v(wob(1.1), wob(0.9), 1), big * (0.78 + 0.40 * r()), big * broad * (0.85 + 0.25 * r()), fold ? fold * (0.7 + 0.8 * r()) : 0, 0.58 + 0.52 * r());
    }
    if (twig === 'linden') for (let i = 0; i < 5; i++) { const s = i % 2 ? 1 : -1, way = v(s * 0.6 + wob(0.4), 0.4 + wob(0.5), s * 0.8 + wob(0.4)).normalize(); leaf(v(0, 0.12 + 0.14 * i, 0).addScaledVector(way, 0.05), way, v(wob(1.2), wob(0.8) + 0.2, 1), 0.20 * (0.8 + 0.4 * r()), 0.185, 0.08 + 0.12 * r(), 0.55 + 0.55 * r(), false); blades[blades.length - 1].more = true; }
  } else {
    // Shoots: each a brush of needles, drawn on blades that cross in its axis.
    const shoot = (at: V3, dir: V3, long: number, wide: number, ways: number, tone: number, keep: number) => { const y = dir.clone().normalize(), x = Math.abs(y.z) > 0.9 ? v(1, 0, 0) : v(0, 0, 1).cross(y).normalize(), z = y.clone().cross(x), turn = r() * 3; for (let k = 0; k < ways; k++) { const a = turn + (k * Math.PI) / ways; leaf(at, y, x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)), long, wide, 0, tone, k < keep); } };
    if (twig === 'pine') {
      // The year's shoots stand together at the end like candles in a stick, the older ones below.
      stems.push({ from: v(0, 0, 0), to: v(0, 0.5, 0), wide: 0.020 });
      shoot(v(0, 0.34, 0), v(wob(0.2), 1, wob(0.2)), 0.66, 0.42, 3, 1, 2);
      for (let i = 0; i < 4; i++) { const a = i * 1.571 + wob(0.7), at = v(0, 0.22 + 0.06 * i, 0), to = v(Math.cos(a) * 0.85, 0.62 + wob(0.4), Math.sin(a) * 0.85); shoot(at.clone().addScaledVector(to, 0.05), to, 0.46 + 0.12 * r(), 0.40, 2, 0.72 + 0.26 * r(), i < 3 ? 2 : 1); }
    } else {
      // A flat spray, as wide as it is long in nature half a metre: a thin stem in last year's needles, side shoots of every length on both sides, longest near the foot and sinking under their weight, and shorter ones on those. A brush is 3 cm thick. What grew this year, the outer end of each, is light and yellowish.
      const grown_ = (from: number, tone: number, hue: number) => { for (const b of blades.slice(from)) { b.tone = tone * (0.90 + 0.20 * r()); b.hue = hue + wob(0.8); } };
      /** Older wood and then this year's end, which bends down further: `thick` wide, in so many blades crossed. Returns where a side shoot may sit, `t` along it. */
      const arm = (at: V3, dir: V3, long: number, thick: number, ways: number, keep: number, older = 0.55) => {
        const d = dir.clone().normalize(), knee = at.clone().addScaledVector(d, long * older), end = d.clone().add(v(0, 0, -0.28)).normalize(); let from = blades.length; shoot(at, d, long * older * 1.12, thick, Math.max(1, ways - 1), 1, keep > 1 || long > 0.24 ? 1 : 0); grown_(from, 0.62 + 0.20 * older * r(), -0.6);
        from = blades.length; shoot(knee, end, long * (1 - older) * 1.08, thick, ways, 1, keep); grown_(from, 1.10, 1.5); return (t: number) => (t < older ? at.clone().addScaledVector(d, long * t) : knee.clone().addScaledVector(end, long * (t - older)));
      };
      stems.push({ from: v(0, 0, 0), to: v(0, 0.50, 0), wide: 0.0065 }); arm(v(0, 0.04, 0), v(0, 1, 0.02), 0.50, 0.052, 2, 1, 0.90); arm(v(0, 0.50, 0), v(wob(0.1), 1, -0.04), 0.48, 0.056, 3, 2, 0.45);
      for (let i = 0; i < 11; i++) {
        const s = i % 2 ? 1 : -1, t = 0.07 + 0.062 * i + wob(0.03), long = (0.40 - 0.36 * t) * (0.55 + 0.75 * r()), dir = v(s * (0.80 + wob(0.25)), 0.66 + 0.25 * t + wob(0.25), -0.16 + wob(0.45)), seat = v(0, t, 0), on = arm(seat, dir, long, 0.054, 2, 1);
        if (long > 0.17) for (const [k, u] of [0.34, 0.66].entries()) { if (r() < 0.15) continue; const q = k % 2 ? s : -s, from = blades.length; shoot(on(u), dir.clone().normalize().add(v(q * 0.62, -q * s * 0.55, wob(0.4) - 0.1)), long * (0.26 + 0.28 * r()), 0.054, 1, 1, 0); grown_(from, 0.98, 0.9); }
      }
    }
  }
  return { blades, stems };
}

/** The mesh of a twig: a leaf is folded along its rib, birch leaves are kites (two triangles), the rest four-sided. `from`, `many`: which rows of the table of places belong to the model.
 *  `aFoot` is where each leaf is joined and what becomes of its size when half of them go; `half` is the mesh when they have gone, so that one takes over from the other unseen. */
export function twigMesh(twig: Twig, from: number, many: number, half = false): THREE.BufferGeometry {
  const { blades, stems } = twigShape(twig), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], skin: number[] = [], foot: number[] = [], idx: number[] = [], [u0, v0, du, dv] = cellOf(COLUMN.single, twig), p = v(0, 0, 0);
  // First the stems, then the leaves, and last those that only Ultra shows: `lean` of its `userData` is how much of the index the others draw.
  const leaves = (more: boolean) => { for (const b of blades) {
    if (!!b.more !== more || (half && !b.keep)) continue;
    const x = b.y.clone().cross(b.z), o = pos.length / 3, kite = twig === 'birch', big = half ? LARGER(twig) : 1;
    const point = (s: number, t: number) => {
      // The tip bends back a little, the sides stand up from the rib.
      p.copy(b.at).addScaledVector(b.y, big * t * b.long).addScaledVector(x, big * s * b.wide).addScaledVector(b.z, big * (Math.abs(s) * 2 * b.fold - 0.22 * b.fold * 4 * t * t) * b.wide); pos.push(p.x, p.y, p.z);
      const n = b.z.clone().addScaledVector(x, -Math.sign(s) * b.fold * 1.4).addScaledVector(b.y, b.fold * 1.2 * t).normalize(); nor.push(n.x, n.y, n.z); uv.push(u0 + (0.5 + s) * du, v0 + t * dv);
      const h = twig === 'pine' ? b.hue * 0.4 : b.hue; col.push(b.tone * (1 + 0.11 * h), b.tone, b.tone * (1 - 0.18 * h)); skin.push(0, 0, 0, 9); foot.push(b.at.x, b.at.y, b.at.z, half ? 1 : b.keep ? LARGER(twig) : 0);
    };
    if (kite) { point(0, 0); point(-0.5, 0.36); point(0.5, 0.36); point(0, 1); idx.push(o, o + 3, o + 1, o, o + 2, o + 3); }
    else if (b.fold) { for (const t of [0, 1]) for (const s of [-0.5, 0, 0.5]) point(s, t); idx.push(o, o + 1, o + 4, o, o + 4, o + 3, o + 1, o + 2, o + 5, o + 1, o + 5, o + 4); }
    else { for (const t of [0, 1]) for (const s of [-0.5, 0.5]) point(s, t); idx.push(o, o + 1, o + 3, o, o + 3, o + 2); }
  } };
  // Stems wear one grey point of the bark. Only the first is left with half of the leaves.
  stems.forEach((s, i) => {
    if (half && i) return;
    const y = s.to.clone().sub(s.from).normalize(), way = v(1, 0, 0.4), x = way.addScaledVector(y, -way.dot(y)).normalize(), o = pos.length / 3, c = STEM[twig];
    for (const q of [s.from, s.to]) for (const k of [-0.5, 0.5]) { p.copy(q).addScaledVector(x, k * s.wide * 1.6); pos.push(p.x, p.y, p.z); nor.push(x.z, 0, -x.x); uv.push((COLUMN.bark + 0.5) / COLUMNS, 0.5); col.push(c[0] * 3, c[1] * 3, c[2] * 3); skin.push(1, 0, 0, 9); foot.push(s.from.x, s.from.y, s.from.z, half || !i ? 1 : 0); }
    idx.push(o, o + 1, o + 3, o, o + 3, o + 2);
  });
  leaves(false); const lean = idx.length; if (!half) leaves(true);
  const g = new THREE.BufferGeometry(), n = pos.length / 3; for (const [name, a, k] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3], ['aBark', skin, 4], ['aFoot', foot, 4]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(a, k));
  g.setAttribute('aSoft', new THREE.Float32BufferAttribute(new Array(n).fill(1), 1)); g.setAttribute('aRows', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [from, many]).flat(), 2)); g.setIndex(idx); g.userData.lean = lean; return g;
}
/** Colour of the stems of each kind of twig. */
const STEM: Record<Twig, [number, number, number]> = { birch: [0.075, 0.048, 0.036], maple: [0.16, 0.12, 0.08], pine: [0.24, 0.13, 0.065], spruce: [0.060, 0.050, 0.042], linden: [0.13, 0.10, 0.055], aspen: [0.15, 0.12, 0.08], oak: [0.13, 0.10, 0.075], rowan: [0.14, 0.095, 0.07], alder: [0.10, 0.075, 0.05], willow: [0.19, 0.16, 0.07], oval: [0.13, 0.095, 0.06] };

/** Where a twig sits: its foot, the way it grows, where it faces, its length, colour, and the share of light that reaches it. */
interface Place { p: V3; y: V3; z: V3; s: number; c: THREE.Color; light: number; /** the hanging twig it sits on, if it does */ on?: Limb; out: V3 }
/** Leaves of all kinds beside the greens in the table: judged on rows of trees at 60-300 m in the sun, against photographs of summer wood edges. */
const LIVELY = new THREE.Color(1.70, 1.50, 1.76);

/** Which part of the middle model's index to draw: all of it, or with fewer and larger cards on Medium and on Low. */
export interface Parts { full: [number, number]; medium: [number, number]; low: [number, number] }
export interface Grown { twig: Twig; /** as `rows` in the table of places */ table: Float32Array; /** wood and cards, for the middle distance */ mid: THREE.BufferGeometry; parts: Parts; /** finer wood, without leaves */ wood: THREE.BufferGeometry }
interface Limb { way: V3[]; r0: number; r1: number; level: number; collar: number; skin: number; /** nothing grows from it but leaves */ last?: boolean }

/** Noise in space, 0 to 1, for gaps. */
function mottle(seed: number) {
  const h = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed) * 43758.5453; return s - Math.floor(s); }, f = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number, z: number) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = f(x - i), b = f(y - j), c = f(z - k); let sum = 0; for (let n = 0; n < 8; n++) { const u = n & 1, q = (n >> 1) & 1, w = n >> 2; sum += h(i + u, j + q, k + w) * (u ? a : 1 - a) * (q ? b : 1 - b) * (w ? c : 1 - c); } return sum; };
}

/** Radius of a disc as large as what lies under the twigs. */
export function spread(places: readonly { p: V3; y: V3; s: number }[]): number {
  const cell = 0.012, seen = new Set<number>(); for (const { p, y, s } of places) for (const t of [0.15, 0.5, 0.85]) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) seen.add(Math.round((p.x + y.x * s * t + a * s * 0.3) / cell) * 4096 + Math.round((p.z + y.z * s * t + b * s * 0.3) / cell)); return Math.sqrt((seen.size * cell * cell) / Math.PI);
}

export function grow(kind: Kind, variant: number): Grown & { places: Place[] } {
  const spec = GROWN[`${kind} ${variant}`]!, { twig, low, top, most, size, gap, dome: crown, hang = 1, lush = 1, young = false, reach: wide = 0.2, limbs: count = 20 } = spec, r = rng(kind.charCodeAt(0) * 7919 + variant * 104729 + 5), wob = (k: number) => (r() - 0.5) * k, limbs: Limb[] = [], gaps = mottle(variant * 7 + kind.length); let places: Place[] = [];
  const [round, foot] = BUILD[kind]?.[variant] ?? [kind === 'bush' ? 0.42 : 0, 0];
  const green = new THREE.Color(spec.green).multiply(LIVELY);
  const put = (p: V3, y: V3, z: V3, s: number, on?: Limb) => { y = y.clone().normalize(); z = z.clone().addScaledVector(y, -z.dot(y)); if (z.lengthSq() < 1e-4) z.set(y.y, y.z, y.x).addScaledVector(y, -y.dot(z)); places.push({ p: p.clone(), y, z: z.normalize(), s, c: green.clone().offsetHSL(wob(0.034), wob(0.12), wob(0.07)), light: 1, on, out: UP }); };
  const bend = (pts: V3[], n: number) => new THREE.CatmullRomCurve3(pts).getPoints(n);
  const limb = (way: V3[], r0: number, r1: number, level: number, skin: number, collar = 0) => { const l: Limb = { way, r0, r1, level, collar, skin }; limbs.push(l); return l; };
  let stem: (y: number) => V3 = (y) => v(0, y, 0);
  const flat = (a: number) => v(Math.cos(a), 0, Math.sin(a));

  if (twig === 'birch') {
    const lean = wob(0.03), turn = r() * 6; stem = (y) => v(lean * y * y + 0.008 * Math.sin(y * 7 + turn), y, 0.010 * Math.sin(y * 5 + turn));
    const reach = (y: number) => wide * Math.sin(Math.PI * Math.min(1, 0.20 + 0.80 * Math.max(0, (y - low) / (1 - low)) ** 0.80)) ** 0.8;
    /** What hangs from a branch: long, thin, swinging free. */
    const string = (from: V3, dir: V3, long: number) => {
      const a = from.clone().addScaledVector(dir, long * 0.22).add(v(0, long * 0.05, 0)), b = a.clone().addScaledVector(dir, long * 0.16).add(v(wob(0.01), -long * 0.32, wob(0.01))), c = b.clone().addScaledVector(dir, long * 0.03).add(v(wob(0.014), -long * 0.50, wob(0.014))), way = bend([from, a, b, c], 5), own = limb(way, 0.00060 * size / 0.038, 0.00022 * size / 0.038, 3, BARK.scale); own.last = true;
      const n = Math.max(2, Math.round(long / (size * 0.43))), path = new THREE.CatmullRomCurve3(way);
      for (let i = 0; i < n; i++) { const t = 0.16 + (0.80 * (i + r() * 0.6)) / n, side = flat(r() * 6.283), down = path.getTangent(Math.min(1, t)); put(path.getPoint(Math.min(1, t)), down.clone().addScaledVector(side, 0.70).add(v(0, -0.15, 0)), side.clone().addScaledVector(dir, 0.6).add(v(0, 0.4 + wob(0.6), 0)), size * (0.78 + 0.4 * r() + 0.36 * t), own); }
    };
    const n = count; for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, y = low - 0.03 + (0.90 - low) * t, a = i * 2.4 + wob(0.7), dir = flat(a), len = Math.max(0.03, reach(Math.min(0.97, y + 0.14))) * (0.72 + 0.42 * r()), up = 1.25 + 0.7 * t + wob(0.4), root = stem(y);
      const way = bend([root, root.clone().addScaledVector(dir, len * 0.38).add(v(wob(0.012), len * 0.52 * up, wob(0.012))), root.clone().addScaledVector(dir, len * 0.74).add(v(wob(0.02), len * 0.86 * up, wob(0.02))), root.clone().addScaledVector(dir, len).add(v(wob(0.02), len * 0.92 * up, wob(0.02)))], 8), path = new THREE.CatmullRomCurve3(way); limb(way, (young ? 0.0030 : 0.0044) * (1.15 - 0.75 * t), 0.0009, 1, BARK.scale, 0.45);
      const subs = Math.round((5 + len * 26) * lush); for (let k = 0; k < subs; k++) {
        const s = 0.24 + (0.74 * (k + r() * 0.7)) / subs, from = path.getPoint(s), b = a + (k % 2 ? 1 : -1) * (0.45 + 0.8 * r()), l = len * (0.46 - 0.26 * s) * (0.7 + 0.6 * r()) + 0.014, d2 = flat(b), end = from.clone().addScaledVector(d2, l).add(v(0, l * (0.50 + wob(0.6)), 0)), sub = bend([from, from.clone().lerp(end, 0.55).add(v(0, l * 0.10, 0)), end], 4), p2 = new THREE.CatmullRomCurve3(sub); limb(sub, 0.0013, 0.0004, 2, BARK.scale);
        for (let q = 0; q < 3; q++) string(p2.getPoint(0.40 + 0.30 * q), flat(b + wob(1.7)), hang * (0.038 + 0.095 * r() * (0.40 + 0.9 * (1 - t))) * (0.8 + 0.4 * r()));
        put(p2.getPoint(0.6), d2.clone().add(v(wob(0.6), 0.7, wob(0.6))), v(0, 1, 0), size * 0.71); put(end, d2.clone().add(v(wob(0.6), 0.3, wob(0.6))), v(0, 1, 0), size * 0.74);
      }
      string(path.getPoint(1), dir, hang * (0.06 + 0.07 * r()));
    }
    for (let k = 0; k < 14; k++) { const y = 0.90 + 0.07 * r(); string(stem(Math.min(y, top)), flat(k * 2.4), hang * (0.022 + 0.018 * r())); put(stem(Math.min(y, top)), flat(k * 2.4).add(v(0, 1.1, 0)), flat(k * 2.4 + 1), size * 0.79); }
    for (let k = 0; k < 4; k++) put(stem(top), v(wob(0.5), 1, wob(0.5)), flat(k * 1.6), size * 0.84);
  } else if (twig === 'pine') {
    const big = size / 0.0245, reach = wide;
    const s1 = wob(0.05), s2 = wob(0.05); stem = (y) => v(s1 * Math.sin(y * 2.6), y, s2 * Math.sin(y * 3.1));
    /** A tuft: shoots standing up from a flat fan of short twigs. */
    const tuft = (at: V3, dir: V3, big: number, n: number) => { for (let k = 0; k < n; k++) { const a = Math.atan2(dir.z, dir.x) + (k * 2.4 + wob(1)), d = big * Math.sqrt((k + 0.4) / n), way = flat(a), foot = at.clone().addScaledVector(way, d).add(v(0, big * (0.10 - 0.22 * (d / big) ** 2) + wob(big * 0.22), 0)); if (k % 2 === 0) limb([at, at.clone().lerp(foot, 0.5).add(v(0, -0.002, 0)), foot], 0.0008, 0.0004, 3, BARK.flake); put(foot, way.clone().multiplyScalar(0.55 + 0.5 * d / big).add(v(wob(0.4), 0.95, wob(0.4))), way.clone().add(v(0, 0.2, 0)), size * (0.85 + 0.35 * r())); } };
    for (let i = 0; i < (young ? 0 : 9); i++) { const y = low * (0.55 + 0.42 * r()), p = stem(y), a = i * 2.4 + wob(1), l = 0.015 + 0.06 * r() * r(), d = flat(a); limb([p, p.clone().addScaledVector(d, l * 0.5).add(v(0, 0.002, 0)), p.clone().addScaledVector(d, l).add(v(0, -0.006 + wob(0.01), 0))], 0.0022, 0.0006, 2, BARK.scale); }
    const n = count; for (let i = 0; i < n; i++) {
      const t = i / (n - 1), y = low + (top - 0.015 - low) * t, a = i * 2.4 + wob(0.9), dir = flat(a), side = v(-dir.z, 0, dir.x), len = reach * (young ? 1.06 - 0.92 * t : Math.sin(Math.PI * (0.30 + 0.60 * t)) ** 0.8) * (young ? 0.8 + 0.3 * r() : 0.62 + 0.55 * r()), rise = 0.02 + 0.50 * t + wob(0.30), root = stem(y);
      // Crooked: out, sagging a little, with a knee or two, and up again at the end.
      const way = bend([root, root.clone().addScaledVector(dir, len * 0.30).addScaledVector(side, wob(len * 0.22)).add(v(0, len * (rise * 0.2 - 0.03), 0)), root.clone().addScaledVector(dir, len * 0.62).addScaledVector(side, wob(len * 0.36)).add(v(0, len * rise * 0.55, 0)), root.clone().addScaledVector(dir, len).addScaledVector(side, wob(len * 0.2)).add(v(0, len * (rise + 0.16), 0))], 10), path = new THREE.CatmullRomCurve3(way); limb(way, (young ? 0.0036 : 0.0056) * (1.15 - 0.55 * t), 0.0013, 1, BARK.flake, 0.5);
      tuft(path.getPoint(1), dir, 0.034 * big, young ? 8 : 10);
      const subs = young ? 4 : 5; for (let k = 0; k < subs; k++) {
        const s = 0.36 + (0.56 * (k + r() * 0.6)) / subs, from = path.getPoint(s), b = a + (k % 2 ? 1 : -1) * (0.55 + 0.7 * r()), d2 = flat(b), l = len * (0.60 - 0.36 * s) * (0.75 + 0.5 * r()) + 0.012, end = from.clone().addScaledVector(d2, l).add(v(0, l * (0.28 + 0.4 * r()), 0)), sub = bend([from, from.clone().lerp(end, 0.5).add(v(wob(0.01), -l * 0.08, wob(0.01))), end], 5), p2 = new THREE.CatmullRomCurve3(sub); limb(sub, 0.0024, 0.0009, 2, BARK.flake);
        tuft(end, d2, 0.030 * big, young ? 7 : 9); if (l > 0.035 && !young) for (const q of [-1, 1]) { const f = p2.getPoint(0.55 + 0.1 * r()), d3 = flat(b + q * (0.7 + 0.4 * r())), e = f.clone().addScaledVector(d3, l * 0.42).add(v(0, l * 0.16, 0)); limb([f, f.clone().lerp(e, 0.5), e], 0.0013, 0.0007, 2, BARK.flake); tuft(e, d3, 0.025 * big, 7); }
      }
    }
    if (young) for (let k = 0; k < 14; k++) put(stem(top - 0.30 * r()), flat(k * 2.4).add(v(0, 1.2, 0)), flat(k * 2.4), size); else tuft(stem(top), v(1, 0, 0), 0.034, 12); for (let k = 0; k < (young ? 0 : 5); k++) { const d = flat(k * 1.257), e = stem(top).addScaledVector(d, 0.045).add(v(0, 0.015 * r(), 0)); limb([stem(top - 0.02), stem(top - 0.02).lerp(e, 0.5), e], 0.0016, 0.0008, 2, BARK.flake); tuft(e, d, 0.026, 8); }
    for (let k = 0; k < 6; k++) put(stem(top).add(v(wob(0.02), 0.025 + 0.02 * r(), wob(0.02))), v(wob(0.5), 1, wob(0.5)), flat(k), size * 1.14);
  } else if (twig === 'spruce') {
    stem = (y) => v(0.003 * Math.sin(y * 4), y, 0.002 * y);
    const whorls = count; if (low > 0.1) for (let i = 0; i < 22; i++) { const y = 0.05 + (low - 0.03) * r(), l = 0.02 + 0.06 * r(), p = stem(y); limb([p, p.clone().addScaledVector(flat(i * 2.4), l * 0.5).add(v(0, -l * 0.1, 0)), p.clone().addScaledVector(flat(i * 2.4), l).add(v(0, -l * 0.3, 0))], 0.0013, 0.0004, 2, BARK.scale); }
    for (let l = 0; l < whorls; l++) {
      const t = l / (whorls - 1), y = low + (0.945 - low) * t ** 0.94, n = t > 0.80 ? 3 : t > 0.6 ? 4 : t > 0.35 ? 5 : 6, whole = (wide * (1 - t) ** 0.86 * (0.80 + 0.20 * Math.min(1, t * 6)) + 0.006) * (0.86 + 0.28 * r());
      for (let i = 0; i < n; i++) {
        // No two boughs are alike: some are missing, and one in six reaches out beyond the others.
        const odd = r(); if (odd < 0.05 + 0.16 * t) continue;
        const a = (i / n) * 6.283 + l * 2.4 + wob(0.6), dir = flat(a), side = v(-dir.z, 0, dir.x), len = whole * (0.52 + 0.56 * r()) * (odd > 0.84 ? 1.42 : 1), fall = -0.56 + 1.10 * t + wob(0.20), lift = 0.36 - 0.12 * t, root = stem(y + wob(0.022));
        // Boughs sink under their weight and rise again at the tip; younger ones above stand up.
        const at = (s: number) => root.clone().addScaledVector(dir, len * s).add(v(0, len * (fall * s + lift * s * s), 0)); limb([0, 0.25, 0.5, 0.75, 1].map(at), 0.0021 * (1.15 - 0.75 * t), 0.0003, 1, BARK.scale, 0.3);
        const s0 = len < 0.04 ? 0.15 : 0.22, steps = Math.max(2, Math.round(len / 0.0165)), hangs = (0.25 + 0.75 * (1 - t)) * hang;
        for (let k = 0; k < steps; k++) for (const q of [-1, 1]) {
          const s = s0 + ((1 - s0) * (k + 0.5 + wob(0.7))) / steps, f = at(s), long = (len * 0.38 + 0.004) * (1.05 - 0.80 * s) * (0.7 + 0.6 * r()), way = dir.clone().multiplyScalar(0.75).addScaledVector(side, q).normalize(), long_ = size * (0.8 + 0.4 * r()) * Math.min(1, 0.45 + 2.2 * (1 - t));
          if (long < 0.012) { put(f, way.clone().add(v(0, fall * 0.5 - 0.10 * hangs, 0)), v(0, 1, 0).addScaledVector(dir, 0.3), long_ * 0.85); continue; }
          // A side branch, and from it the comb of twigs that hangs straight down in old trees.
          const e = f.clone().addScaledVector(way, long).add(v(0, -long * (0.55 + 0.55 * hangs), 0)); const own = limb([f, f.clone().lerp(e, 0.5).add(v(0, long * 0.06, 0)), e], 0.0008, 0.0003, 3, BARK.scale); own.last = true; put(e, way.clone().add(v(0, -0.25 * hangs, 0)), UP, long_, own);
          // And one lying over the joint, which would be seen bare from above.
          put(f, e.clone().sub(f), UP, long_ * (0.75 + 0.4 * r()), own);
          const m = Math.max(1, Math.round(long / 0.020)); for (let u = 0; u < m; u++) { const g = f.clone().lerp(e, (u + 0.5) / (m + 0.3)); put(g, way.clone().multiplyScalar(0.35).add(v(wob(0.3), -hangs, wob(0.3))).addScaledVector(dir, 0.25), dir.clone().addScaledVector(side, q * 0.7).add(v(0, 0.35, 0)), long_ * (0.55 + 0.40 * hangs + 0.85 * r() * r() * hangs + 0.25 * r()), own); if (r() < 0.22) put(g, way.clone().addScaledVector(dir, 0.8).add(v(0, 0.05, 0)), UP, long_ * 0.8); }
        }
        put(at(0.93), dir.clone().add(v(0, fall + 2 * lift, 0)), UP, 0.028 * Math.min(1, 0.5 + 2 * (1 - t)));
      }
    }
    for (let k = 0; k < 6; k++) put(stem(0.90 + 0.010 * k), flat(k * 2.4).add(v(0, 1.4, 0)), flat(k * 2.4), 0.014); for (const a of [0, 1.57]) put(stem(top - 0.012), UP, flat(a), 0.042);
  } else if (kind === 'hedge') {
    // One metre of a clipped hedge along x, flat on top and a little narrower there than at the foot. Within it are only more leaves, in the dark, and both ends are clipped sides like the others: any piece may be the last.
    const side = (p: V3, out: V3, s: number, light: number) => { put(p, v(wob(1.2), 0.9 + wob(0.5), wob(1.2)).addScaledVector(out, 0.35), out.clone().add(v(wob(0.9), wob(0.9), wob(0.9))), s * (0.8 + 0.4 * r())); const q = places[places.length - 1]; q.light = light; q.out = out.clone().add(v(0, 0.3, 0)).normalize(); };
    for (const s of [-1, 1]) for (let i = 0; i < 11; i++) for (let j = 0; j < 11; j++) { const h = 0.02 + (j + r()) * 0.085; side(v(-0.5 + (i + r()) / 11, h, s * (0.40 - 0.06 * h + wob(0.05))), v(0, 0.05, s), size, 0.22 + 0.42 * h + 0.24 * r()); }
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) for (let j = 0; j < 9; j++) { const h = 0.02 + (j + r()) * 0.105; side(v(s * (0.44 + wob(0.04)), h, -0.36 + (0.72 * (i + r())) / 6), v(s, 0.05, 0), size, 0.20 + 0.42 * h + 0.22 * r()); }
    for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) side(v(-0.5 + (i + r()) / 9, 0.87 + wob(0.03), -0.36 + (0.72 * (j + r())) / 7), v(0, 1, 0), size, 0.72 + 0.28 * r());
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) side(v(-0.375 + i * 0.25 + wob(0.06), 0.02 + j * 0.26, s * 0.12), v(0, 0.1, s), 0.40, 0.02);
  } else {
    const bark = young || kind === 'bush' ? BARK.scale : BARK.ridge, d = crown!, crook = twig === 'oak' || kind === 'apple' ? 0.34 : 0.16;
    const s1 = wob(0.05), s2 = wob(0.05); stem = (y) => v(s1 * y * y, y, s2 * y * y);
    const middle = v(0, d.mid, 0), turn = r() * 6.283, dome = (way: V3) => { const q = way.clone().normalize(), a = Math.atan2(q.z, q.x) + turn, k = 1 + d.bulge * Math.sin(3 * a + 1) + d.bulge * 0.66 * Math.sin(5 * q.y + 2 * a); return k / ((Math.hypot(q.x, q.z) / d.wide) ** d.square + (Math.abs(q.y) / (q.y > 0 ? d.up : d.down)) ** d.square) ** (1 / d.square); };
    // Every branch forks again and again towards the light, and stops at the dome.
    const short = d.long * 0.115, deepest = young ? 4 : 5, fork = (from: V3, dir: V3, len: number, thick: number, level: number) => {
      const off = from.clone().sub(middle), room = dome(off) - off.length(); if (room < short * 0.65) len = Math.min(len, short);
      const end = from.clone().addScaledVector(dir, len), way = bend([from, from.clone().lerp(end, 0.5).add(v(wob(len * crook), len * 0.05, wob(len * crook))), end], level < 3 ? 5 : 2), own = limb(way, thick, thick * 0.62, Math.min(3, level), bark, level === 1 ? 0.45 : 0);
      const out = end.clone().sub(middle).normalize(), leafy = level >= 3;
      if (leafy) for (let k = 0; k < (level >= deepest ? 6 : 4); k++) { const p = way[Math.min(way.length - 1, 1 + (k % (way.length - 1)))], a = r() * 6.283; put(p.clone().addScaledVector(out, 0.004), dir.clone().multiplyScalar(0.55).addScaledVector(flat(a), 0.8).add(v(0, 0.10 + wob(0.5), 0)), v(wob(0.7), 1, wob(0.7)).addScaledVector(out, 0.75), size * (0.8 + 0.4 * r()), own); }
      if (level >= deepest || len < short) { own.last = true; return; }
      const kids = level < 3 ? 4 : 3, turn = r() * 6.283, x = Math.abs(dir.y) > 0.9 ? v(1, 0, 0) : UP.clone().cross(dir).normalize(), z = dir.clone().cross(x);
      for (let k = 0; k < kids; k++) { const a = turn + (k * 6.283) / kids + wob(0.6), open = (k ? 0.62 : 0.25) + wob(0.2), at = k && level < 4 ? new THREE.CatmullRomCurve3(way).getPoint(0.55 + 0.45 * r()) : end; fork(at, dir.clone().addScaledVector(x, Math.cos(a) * open).addScaledVector(z, Math.sin(a) * open).addScaledVector(out, 0.30).add(v(0, 0.05, 0)).normalize(), len * (0.66 + 0.16 * r()), thick * (k ? 0.52 : 0.62), level + 1); }
    };
    // A shrub sends up many stems from one place, arching outwards, and is closed all round, almost down to the ground.
    const n = d.limbs; if (kind === 'bush') {
      const at = (way: V3, share: number) => middle.clone().addScaledVector(way.clone().normalize(), dome(way) * share), arcs: V3[][] = [];
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1), a = i * 2.4 + wob(0.4), end = at(flat(a).add(v(0, d.steep[0] + d.steep[1] * t * t, 0)), 0.88), foot = flat(a).multiplyScalar(0.02 + 0.05 * r()).add(v(0, -0.02, 0)), arc = bend([foot, foot.clone().lerp(end, 0.5).add(v(wob(0.03), 0.10 * (1.2 - t), wob(0.03))), end], 6); arcs.push(arc); limb(arc, 0.0085, 0.0025, 2, bark);
        for (let k = 0; k < 6; k++) { const from = arc[1 + (k % (arc.length - 1))], e = at(from.clone().sub(middle).normalize().multiplyScalar(0.7).add(flat(r() * 6.283)).add(v(0, 0.15, 0)), 0.90); if (e.y > 0.05) { if (e.distanceTo(from) > 0.30) e.lerp(from, 1 - 0.30 / e.distanceTo(from)); limb([from, from.clone().lerp(e, 0.5).add(v(wob(0.02), 0.02, wob(0.02))), e], 0.0035, 0.0012, 3, bark); } }
      }
      // Its leaves: most in the outer layer, some behind it in the dark; one shoot in nine stands out above the others.
      const all = Math.round(spec.most * 1.35); for (let i = 0; i < all; i++) {
        const y = 1 - (1.72 * (i + r())) / all, way = flat(i * 2.39996 + wob(0.12)).multiplyScalar(Math.sqrt(Math.max(0, 1 - y * y))).add(v(0, y, 0)), inner = i % 4 === 3, long = i % 9 === 0 && y > 0, p = at(way, inner ? 0.45 + 0.3 * r() : long ? 0.94 + 0.10 * r() : 0.74 + 0.17 * r()); if (p.y < 0.035) continue;
        put(p, way.clone().multiplyScalar(0.8).add(v(wob(0.45), long ? 1.2 : 0.35, wob(0.45))), way.clone().multiplyScalar(0.7).add(v(wob(0.4), 0.8, wob(0.4))), size * (0.8 + 0.4 * r()));
      }
    } else for (let i = 0; i < n; i++) {
      const t = i / (n - 1), a = i * 2.4 + wob(0.6), steep = d.steep[0] + d.steep[1] * t + wob(0.25), dir = flat(a).add(v(0, steep, 0)).normalize(), len = d.long * (0.62 + 0.48 * Math.sin(Math.PI * (0.12 + 0.72 * t))) * (0.92 + 0.16 * r());
      fork(stem(low + (top - 0.02 - low) * t), dir, len, (young ? 0.0060 : foot * 0.41) * (1.15 - 0.5 * t), 1);
    }
  }

  // Light: how much of the sky is left above and outside each place. What gets hardly any has died off, and gaps stay open where the noise says so.
  const N = 22, box = 0.45, grid = new Float32Array(N * N * N), cellAt = (p: V3) => { const i = Math.floor(((p.x + box) / (2 * box)) * N), j = Math.floor(p.y * N * 0.99), k = Math.floor(((p.z + box) / (2 * box)) * N); return i < 0 || j < 0 || k < 0 || i >= N || j >= N || k >= N ? -1 : (k * N + j) * N + i; };
  const area = twig === 'birch' ? 0.26 : twig === 'pine' ? 0.42 : 0.30, vol = ((2 * box) / N) ** 2 / N, share = Math.min(1, most / places.length);
  for (const q of places) { const i = cellAt(q.p); if (i >= 0) grid[i] += (q.s * q.s * area * share) / vol; }
  const ways = [v(0, 1, 0), ...Array.from({ length: 6 }, (_, i) => flat(i * 1.047).multiplyScalar(0.80).add(v(0, 0.60, 0))), ...Array.from({ length: 6 }, (_, i) => flat(i * 1.047 + 0.5).add(v(0, 0.12, 0)).normalize())], q2 = v(0, 0, 0);
  if (kind !== 'hedge') for (const q of places) { let sum = 0; for (const w of ways) { let deep = 0; for (let s = 1; s <= 9; s++) { const i = cellAt(q2.copy(q.p).addScaledVector(w, s * 0.036)); if (i >= 0) deep += grid[i] * 0.036; } sum += Math.exp(-0.55 * deep); } q.light = sum / ways.length; }
  const born = new Map<Limb | undefined, number>(); for (const q of places) born.set(q.on, (born.get(q.on) ?? 0) + 1);
  const lots = twig === 'pine' ? 20 : 15 * Math.min(1, 0.044 / size + 0.2); if (kind !== 'hedge') places = places.filter((q) => q.p.y > 0.012 && gaps(q.p.x * lots, q.p.y * lots * 0.8, q.p.z * lots) + 0.35 * q.light > gap + 0.10);
  places = places.map((q) => [q.light * 0.8 + r(), q] as const).sort((a, b) => b[0] - a[0]).slice(0, most).map((a) => a[1]);
  // As wide as maps, woods and collisions take it to be.
  let k = 1; if (round) for (let i = 0; i < 4; i++) { k *= round / spread(places.map((q) => ({ ...q, p: v(q.p.x * k, q.p.y, q.p.z * k) }))); k = Math.min(2.4, Math.max(0.55, k)); }
  const middle_ = (p: V3) => { const c = stem(Math.max(0, Math.min(top, p.y))); return v(c.x + (p.x - c.x) * k, p.y, c.z + (p.z - c.z) * k); };
  for (const q of places) q.p = middle_(q.p);
  // Twigs whose leaves have all died off have dropped.
  // On spruces also those with few left, which stood out of the crown like the teeth of a rake.
  { const alive = new Map<Limb | undefined, number>(); for (const q of places) alive.set(q.on, (alive.get(q.on) ?? 0) + 1); const gone = new Set(limbs.filter((l) => l.last && (alive.get(l) ?? 0) < (twig === 'spruce' ? 0.45 * born.get(l)! : 1)));
    for (let i = limbs.length - 1; i >= 0; i--) if (gone.has(limbs[i])) limbs.splice(i, 1); places = places.filter((q) => !q.on || !gone.has(q.on)); }
  for (const l of limbs) l.way = l.way.map(middle_);
  // In random order, so that any first part of them is a thinner tree of the same shape.
  for (let i = places.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [places[i], places[j]] = [places[j], places[i]]; }
  const heart = crown ? crown.mid - 0.02 : low + (1 - low) * (twig === 'pine' ? 0.35 : 0.46), { deep } = spec;
  if (kind !== 'hedge') for (const q of places) q.out = v(q.p.x, (q.p.y - heart) * 0.8, q.p.z).normalize().add(v(0, 0.25, 0)).normalize();
  for (const q of places) q.c.multiplyScalar(deep + (1.20 - deep) * Math.min(1, q.light * 1.25) ** 1.25);

  const bark = new THREE.Color(spec.bark), upper = new THREE.Color('#b0896b'), thin = new THREE.Color(spec.thin);
  const trunk = (g: Growth, close: boolean) => { if (!foot) return; const n = close ? (young ? 14 : 26) : young ? 7 : 10, white = twig === 'birch' && !young, skin = white ? BARK.birch : twig === 'pine' ? BARK.pine : twig === 'spruce' || twig === 'aspen' || young ? BARK.scale : BARK.ridge;
    g.limb(climb(stem, top, close ? 20 : 10), foot, crown ? foot * 0.25 : twig === 'pine' ? foot * 0.2 : 0.0016, n, twig === 'pine' ? (t: number) => bark.clone().lerp(upper, THREE.MathUtils.smoothstep(t, 0.34, 0.60)) : bark, white ? COLUMN.birchBark : COLUMN.bark, white ? 6 : 10, skin, 1 + variant * 3); };
  /** Every so many points of a limb, first and last among them. */
  const some = (way: V3[], n: number) => (way.length <= n ? way : Array.from({ length: n }, (_, i) => way[Math.round((i * (way.length - 1)) / (n - 1))]));
  const branch = (g: Growth, l: Limb, points: number, sides: number) => g.limb(some(l.way, points), l.r0, l.r1, sides, thin, COLUMN.bark, 5, l.skin, undefined, l.collar);
  const fine = new Growth(); trunk(fine, true); for (const l of limbs) branch(fine, l, [0, 9, 4, 3][l.level], [0, twig === 'spruce' || young ? 5 : 7, 3, 3][l.level]);
  // Apples, ripe by late August.
  if (kind === 'apple') for (const q of places.slice(0, 60)) { const p = q.p.clone().addScaledVector(q.y, q.s * 0.4); fine.limb([p, p.clone().add(v(0, -0.0045, 0)), p.clone().add(v(0, -0.009, 0))], 0.0045, 0.003, 5, new THREE.Color('#b5402c'), COLUMN.bark, 5, BARK.scale); }

  const far = new Growth(), [u0, v0, du, dv] = cellOf(COLUMN.unit, twig), at = () => far.idx.length;
  // Fewer cards from here on, larger; places are in random order.
  // Large cards at the tip would make the tree taller than it is (3 % for a spruce), and it would shrink as its picture takes over: they start lower instead.
  const tip = places.reduce((t, q) => Math.max(t, q.p.y + q.y.y * q.s * 1.1), 0);
  const cards = (n: number, big: number, cross: boolean) => { for (const q of places.slice(0, n)) {
    const s = q.s * big, over = q.p.y + q.y.y * s - tip, foot = big > 1.25 && over > 0 ? q.p.clone().add(v(0, -over, 0)) : q.p; far.card(foot, q.y, q.z, s, u0, v0, du, dv, q.c, q.out);
    if (cross) far.card(foot, q.y, q.y.clone().cross(q.z), s, u0, v0, du, dv, q.c, q.out);
  } };
  // In this order each quality draws one unbroken stretch: all cards, small branches, trunk and limbs, few cards.
  // Needles stand round their twig, so it gets two cards across each other. The twigs of a spruce lie nearly level besides: with one card each, whoever rides past saw them from the edge, and a fifth of the tree was missing.
  const needles = twig === 'pine' || twig === 'spruce', many = Math.round(places.length * 0.85); cards(many, twig === 'spruce' ? 1.2 : 1.1, needles); const b0 = at(); for (const l of limbs) if (l.level === 2) branch(far, l, 3, 3); const b1 = at(); trunk(far, false); for (const l of limbs) if (l.level === 1) branch(far, l, twig === 'spruce' ? 3 : 4, 3); const b2 = at();
  const few = Math.max(60, Math.floor(spec.light / 2 - (b2 - b1) / 6)); const sets = Math.min(needles ? few >> 1 : few, places.length); cards(sets, (twig === 'pine' ? 1 : 1.1) * Math.sqrt(many / sets), needles);
  const more = Math.min(b1 - b0, Math.floor(spec.light * 0.45) * 3), parts: Parts = { full: [0, b2], medium: b2 < at() - b1 + more ? [0, b2] : [b1 - more, at() - b1 + more], low: [b1, at() - b1] };
  const table = new Float32Array(places.length * 16); places.forEach((q, i) => table.set([q.p.x, q.p.y, q.p.z, q.s, q.y.x, q.y.y, q.y.z, q.out.x, q.z.x, q.z.y, q.z.z, q.out.y, q.c.r, q.c.g, q.c.b, q.out.z], i * 16));
  return { twig, places, table, mid: far.done(), parts, wood: fine.done() };
}

/** The places of all models in one picture, four points each: foot and length; the way it grows; where it faces; colour. Behind the last three stands the crown's outward direction there. `ROW` places in a row. */
export const ROW = 1024;
export function placeTable(models: readonly Grown[]): { texture: THREE.DataTexture; from: number[] } {
  let all = 0; const from = models.map((m) => { const o = all; all += m.table.length / 16; return o; }), rows = Math.max(1, Math.ceil(all / ROW)), d = new Float32Array(ROW * 16 * rows);
  models.forEach((m, i) => d.set(m.table, from[i] * 16));
  const texture = new THREE.DataTexture(d, ROW * 4, rows, THREE.RGBAFormat, THREE.FloatType); texture.needsUpdate = true; return { texture, from };
}
