// Trees grown from rules: trunk, limbs, twigs, then sprays of leaves.
// Every model is one metre tall and stands on y = 0; instances scale it.
// Each is made twice from the same rules: once for the middle distance, and once with finer twigs and leaves for close by.
import * as THREE from 'three';
import { COLUMN, COLUMNS, rng } from './foliage';
import type { World } from './data';

export type Kind = World['trees'][number][2] | 'hedge';
type V3 = THREE.Vector3;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), UP = v(0, 1, 0);

/** How many different trees of each kind there are. */
export const VARIANTS: [Kind, number][] = [['pine', 5], ['spruce', 3], ['birch', 5], ['alder', 2], ['leaf', 6], ['apple', 2], ['bush', 2], ['log', 1], ['snag', 1], ['hedge', 1]];

/** For each variant: radius of a disc as large as its crown seen from above, and of its trunk at hand height, for a tree one metre tall. */
export const BUILD: Partial<Record<Kind, [number, number][]>> = {
  pine: [[0.280, 0.021], [0.264, 0.021], [0.231, 0.021], [0.171, 0.0135], [0.220, 0.015]], spruce: [[0.206, 0.0155], [0.162, 0.0155], [0.177, 0.0155]],
  birch: [[0.217, 0.014], [0.209, 0.014], [0.244, 0.014], [0.166, 0.0105], [0.245, 0.010]], alder: [[0.232, 0.018], [0.198, 0.0135]], leaf: [[0.327, 0.0245], [0.369, 0.0245], [0.281, 0.0245], [0.375, 0.0245], [0.209, 0.0145], [0.270, 0.012]], apple: [[0.42, 0.0235], [0.38, 0.0235]],
};
/** Which models are for trees in a closed stand, and which only for young ones. */
const SLIM = { pine: 3, spruce: 2, birch: 3, alder: 1, leaf: 4 } as Record<string, number>, YOUNG = { pine: 4, birch: 4, leaf: 5 } as Record<string, number>;

/**
 * The model, width and trunk for a tree of the map. `r` is the radius of its crown: a tree in a closed stand is slim and bare far up,
 * one that stands alone is wide. Without it the tree is one that grew alone.
 */
export function shapeOf([x, z, kind, h, r]: World['trees'][number]): { variant: number; wide: number; trunk: number } {
  const s = Math.abs(Math.sin(x * 91.7 + z * 47.3)), t = Math.abs(Math.sin(x * 12.7 + z * 31.1)) * 0.999, build = BUILD[kind], n = VARIANTS.find(([k]) => k === kind)![1];
  if (!build) return { variant: Math.floor(t * n), wide: h * (kind === 'log' || kind === 'snag' ? 1 : 0.88 + 0.30 * ((s * 10) % 1)), trunk: kind === 'snag' ? 0.020 * h : 0 };
  let variant = 0, best = Infinity;
  for (let v = 0; v < n; v++) {
    const young = YOUNG[kind] === v, off = (r ? Math.abs(Math.log(r / h / build[v][0])) : v === SLIM[kind] ? 9 : 0) + 0.45 * ((t * 97 * (v + 3)) % 1) - (r && v === 2 && kind === 'spruce' && h > 9 ? 0.4 : 0) + (young ? (h > (kind === 'pine' ? 7 : 5.5) ? 9 : -0.6) : h < 4.5 && YOUNG[kind] !== undefined ? 1 : 0);
    if (off < best) { best = off; variant = v; }
  }
  const wide = h * (r ? Math.min(1.4, Math.max(0.7, r / h / build[variant][0])) : 0.88 + 0.30 * ((s * 10) % 1));
  return { variant, wide, trunk: build[variant][1] * wide };
}

/** What the trunk of each kind is covered with; the numbers are used in plants.ts. */
export const BARK = { pine: 0, flake: 1, scale: 2, ridge: 3, birch: 4 };

/** Collects a tree. Vertex colour carries the tint; `aSoft` is 1 on leaves (they let light through and flutter) and 0 on wood. */
export class Growth {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private col: number[] = []; private soft: number[] = []; private skin: number[] = []; readonly idx: number[] = [];

  private point(p: V3, n: V3, u: number, w: number, c: THREE.Color, k: number, soft: number, a = 0, b = 0, d = 0, e = 0) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, w); this.col.push(c.r * k, c.g * k, c.b * k); this.soft.push(soft); this.skin.push(a, b, d, e);
  }

  /** A spray of leaves lying along the line `mid`, `wide` across and looking towards `face`. `out` is the crown's outward direction, `inner` how much darker it is at the foot. */
  strip(mid: V3[], face: V3, wide: number, column: number, colour: THREE.Color, out: V3, inner = 1) {
    const n = mid.length - 1, heart = mid[0].clone().lerp(mid[n], 0.4), size = mid[0].distanceTo(mid[n]), o = this.pos.length / 3, normal = v(0, 0, 0), p = v(0, 0, 0);
    for (let i = 0; i <= n; i++) {
      const y = mid[Math.min(i + 1, n)].clone().sub(mid[Math.max(i - 1, 0)]).normalize(), x = y.cross(face).normalize(), t = i / n;
      for (const s of [0, 1]) {
        p.copy(mid[i]).addScaledVector(x, (s - 0.5) * wide);
        normal.copy(p).sub(heart).multiplyScalar(0.7 / size).add(out).normalize();
        this.point(p, normal, (column + 0.01 + s * 0.98) / COLUMNS, t, colour, inner + (1 - inner) * t, 1);
      }
      if (i) { const q = o + i * 2; this.idx.push(q - 2, q - 1, q, q, q - 1, q + 1); }
    }
  }

  /** The same with its middle (or as much as `hang` says) at `at`, pointing `along` and curling a little so that it never looks like a flat card. */
  spray(at: V3, along: V3, face: V3, w: number, h: number, column: number, colour: THREE.Color, out: V3, hang = 0.12) {
    const y = along.clone().normalize(), z = y.clone().cross(face).normalize().cross(y);
    this.strip([0, 0.5, 1].map((t) => { const u = (t - hang) * h; return at.clone().addScaledVector(y, u).addScaledVector(z, -((u / h) ** 2) * h * 0.22); }), z, w, column, colour, out);
  }

  /** One flat card from `at` along `y`, facing `z`, `s` long and wide, with a cell of the texture on it. */
  card(at: V3, y: V3, z: V3, s: number, u0: number, v0: number, du: number, dv: number, colour: THREE.Color, out: V3) {
    const x = y.clone().cross(z), o = this.pos.length / 3, p = v(0, 0, 0), n = v(0, 0, 0), heart = at.clone().addScaledVector(y, s * 0.45);
    for (const t of [0, 1]) for (const k of [-0.5, 0.5]) { p.copy(at).addScaledVector(y, t * s).addScaledVector(x, k * s); n.copy(p).sub(heart).multiplyScalar(0.7 / s).add(out).normalize(); this.point(p, n, u0 + (0.5 + k) * du, v0 + t * dv, colour, 0.85 + 0.2 * t, 1); }
    this.idx.push(o, o + 1, o + 3, o, o + 3, o + 2);
  }

  /**
   * A tapering, slightly crooked limb through the given points. `aBark` holds the way round (0 to 1), the way along,
   * the kind of bark, and the radius (negative on trunks, where the pattern must meet itself). A trunk is never quite round and spreads into roots;
   * a limb widens into a collar where it leaves the trunk.
   */
  limb(points: V3[], r0: number, r1: number, sides: number, colour: THREE.Color | ((t: number) => THREE.Color), column: number, grain: number, cover: number, trunk?: number, collar = 0) {
    const first = this.pos.length / 3; let run = 0; const x = v(0, 0, 0), z = v(0, 0, 0), n = v(0, 0, 0), p2 = v(0, 0, 0);
    points.forEach((p, i) => {
      const dir = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize();
      // Carry the way round on from one ring to the next, or the bark would twist where a limb turns upwards.
      if (i) x.addScaledVector(dir, -x.dot(dir)).normalize(); else x.copy(Math.abs(dir.y) > 0.9 ? v(1, 0, 0) : UP).cross(dir).normalize();
      z.copy(dir).cross(x);
      if (i) run += p.distanceTo(points[i - 1]);
      const along = trunk === undefined ? i / (points.length - 1) : Math.max(0, p.y) / points[points.length - 1].y, plain = r0 + (r1 - r0) * along, c = typeof colour === 'function' ? colour(along) : colour;
      for (let k = 0; k <= sides; k++) {
        const t = (k / sides) * Math.PI * 2; n.copy(x).multiplyScalar(Math.cos(t)).addScaledVector(z, Math.sin(t));
        let rad = plain * (1 + collar * Math.max(0, 1 - along * 5));
        if (trunk !== undefined) {
          const root = Math.exp(-Math.max(0, p.y + 0.004) / 0.016), toes = 0.5 + 0.5 * Math.cos(5 * t + trunk + 0.8 * Math.sin(2 * t + trunk));
          rad *= 1 + 0.045 * Math.sin(2 * t + trunk + p.y * 5) + 0.035 * Math.sin(3 * t - trunk * 2 + p.y * 9) + root * (0.16 + 0.62 * toes * toes);
        }
        this.point(p2.copy(p).addScaledVector(n, rad), n, (column + 0.02 + (k / sides) * 0.96) / COLUMNS, run * grain, c, 1, 0, k / sides, trunk === undefined ? run : p.y, cover, trunk === undefined ? plain : -plain);
        if (i && k) { const q = first + i * (sides + 1) + k, o = q - sides - 1; this.idx.push(o - 1, o, q, o - 1, q, q - 1); }
      }
    });
    if (trunk !== undefined) this.round(first, points.length, sides);
  }

  /** Directions of a trunk from its real shape, joined where the last column meets the first. */
  private round(first: number, rings: number, sides: number) {
    const at = (i: number, k: number) => { const o = (first + Math.max(0, Math.min(rings - 1, i)) * (sides + 1) + ((k + sides) % sides)) * 3; return v(this.pos[o], this.pos[o + 1], this.pos[o + 2]); };
    for (let i = 0; i < rings; i++) for (let k = 0; k <= sides; k++) {
      const n = at(i + 1, k).sub(at(i - 1, k)).cross(at(i, k + 1).sub(at(i, k - 1))).normalize().negate(), o = (first + i * (sides + 1) + k) * 3;
      if (n.x * this.nor[o] + n.z * this.nor[o + 2] < 0) n.negate();
      this.nor[o] = n.x; this.nor[o + 1] = n.y; this.nor[o + 2] = n.z;
    }
  }

  done() {
    const g = new THREE.BufferGeometry();
    for (const [name, a, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.uv, 2], ['color', this.col, 3], ['aSoft', this.soft, 1], ['aBark', this.skin, 4]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
    g.setIndex(this.idx);
    return g;
  }
}

/** Points up a trunk, close together where the roots spread. */
export const climb = (at: (y: number) => V3, top: number, n = 9) => [-0.02, 0, 0.006, 0.014, 0.026, 0.045, 0.08, ...Array.from({ length: n }, (_, i) => 0.08 + ((top - 0.08) * (i + 1)) / n)].map(at);

/** Fallen and dead trunks. What has leaves grows in crowns.ts. */
export function treeModel(kind: 'log' | 'snag', close = false): THREE.BufferGeometry {
  const r = rng(kind.charCodeAt(0) * 7919 + kind.length), wob = (k: number) => (r() - 0.5) * k, g = new Growth(), bark = new THREE.Color({ log: '#7a6e5e', snag: '#8d8578' }[kind]);
  if (kind === 'log') {
    // Lies along x, a little sunk into the moss, with the stubs of its branches and a broken end.
    const lie = (t: number) => v(t - 0.5, 0.012 + 0.006 * Math.sin(t * 5 + 1), 0.018 * Math.sin(t * 3.4)), way = Array.from({ length: close ? 12 : 6 }, (_, i, a = close ? 11 : 5) => lie(i / a)), sides = close ? 16 : 7, end = new THREE.Color('#a58f70');
    g.limb(way, 0.023, 0.013, sides, bark, COLUMN.bark, 5, BARK.scale);
    g.limb([lie(0), lie(0).add(v(-0.0015, 0.001, 0))], 0.023, 0.001, sides, end, COLUMN.bark, 5, BARK.scale); g.limb([lie(1), lie(1).add(v(0.022, 0.004, 0))], 0.013, 0.001, sides, end, COLUMN.bark, 5, BARK.scale);
    for (let i = 0; i < 9; i++) { const t = 0.25 + 0.72 * r(), p = lie(t), a = wob(2.4), l = 0.03 + 0.09 * r(); g.limb([p, p.clone().add(v(l * 0.35, Math.cos(a) * l * 0.6, Math.sin(a) * l * 0.6)), p.clone().add(v(l * 0.8, Math.cos(a) * l, Math.sin(a) * l))], 0.0042, 0.0010, 4, bark, COLUMN.bark, 5, BARK.scale); }
  } else {
    // A dead trunk, broken off, its bark half gone.
    const stem = (y: number) => v(0.02 * Math.sin(y * 3), y, 0.015 * Math.sin(y * 4 + 1));
    g.limb(climb(stem, 0.93), 0.022, 0.013, close ? 20 : 8, bark, COLUMN.bark, 8, BARK.scale, 2);
    g.limb([stem(0.93), stem(0.955).add(v(0.004, 0, 0)), stem(0.99).add(v(0.008, 0, 0.002))], 0.013, 0.001, close ? 9 : 5, new THREE.Color('#b09a78'), COLUMN.bark, 8, BARK.scale);
    for (let i = 0; i < 12; i++) { const y = 0.28 + 0.62 * r(), a = i * 2.4 + wob(1), l = 0.02 + 0.10 * r() * r(), p = stem(y); g.limb([p, p.clone().add(v(Math.cos(a) * l * 0.5, l * 0.1, Math.sin(a) * l * 0.5)), p.clone().add(v(Math.cos(a) * l, -l * 0.1, Math.sin(a) * l))], 0.0035, 0.0008, 4, bark, COLUMN.bark, 8, BARK.scale); }
  }
  return g.done();
}
