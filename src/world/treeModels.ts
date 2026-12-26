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
const BUILD: Partial<Record<Kind, [number, number][]>> = {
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
const BARK = { pine: 0, flake: 1, scale: 2, ridge: 3, birch: 4 };

/** Collects a tree. Vertex colour carries the tint; `aSoft` is 1 on leaves (they let light through and flutter) and 0 on wood. */
class Growth {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private col: number[] = []; private soft: number[] = []; private skin: number[] = []; private idx: number[] = [];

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
const climb = (at: (y: number) => V3, top: number, n = 9) => [-0.02, 0, 0.006, 0.014, 0.026, 0.045, 0.08, ...Array.from({ length: n }, (_, i) => 0.08 + ((top - 0.08) * (i + 1)) / n)].map(at);
const bow = (a: V3, b: V3, c: V3, n: number) => new THREE.QuadraticBezierCurve3(a, b, c).getPoints(n);

export function treeModel(kind: Kind, variant: number, close = false): THREE.BufferGeometry {
  // `fine` is asked only for details of the close model, so that both grow the same way.
  const seed = kind.charCodeAt(0) * 7919 + kind.length + variant * 104729, r = rng(seed), wob = (k: number) => (r() - 0.5) * k, fine = rng(seed + 77), jog = (k: number) => (fine() - 0.5) * k;
  const g = new Growth();
  // Bark colours are for pictures from afar; close by they come from textures.ts.
  const bark = new THREE.Color({ pine: '#9a6240', spruce: '#86786a', birch: '#f1eee6', alder: '#7f766a', leaf: '#a0978a', apple: '#8c7f72', log: '#7a6e5e', snag: '#8d8578', bush: '#6e6254', hedge: '#4a4236' }[kind]);
  const green = new THREE.Color({ pine: '#8b9a56', spruce: '#647a4c', birch: '#a5b264', alder: '#6f8a48', log: '#7d9450', snag: '#7d9450', leaf: ['#869a50', '#82984c', '#909c5a', '#7d9450', '#8a9d58', '#86a04e'][variant] ?? '#869a50', bush: ['#7d9850', '#80984e'][variant] ?? '#7d9450', hedge: '#7a9450', apple: '#7f9650' }[kind]);
  const tone = (light: number) => green.clone().offsetHSL(wob(0.026), wob(0.08), wob(0.03)).multiplyScalar(light);
  /** One spray, or close by several smaller ones in its place. */
  const tuft = (at: V3, along: V3, face: V3, s: number, column: number, colour: THREE.Color, out: V3, hang: number) => {
    if (!close) { g.spray(at, along, face, s, s, column, colour, out, hang); return; }
    const y = along.clone().normalize(), x = y.clone().cross(face).normalize(), mid = at.clone().addScaledVector(y, (0.5 - hang) * s), turn = fine() * 6.283;
    for (let k = 0; k < 3; k++) {
      const a = turn + k * 2.094 + jog(0.6), d = s * (0.24 + 0.08 * fine()), p = mid.clone().addScaledVector(x, Math.cos(a) * d).addScaledVector(y, Math.sin(a) * d).addScaledVector(out, jog(0.35) * s);
      g.spray(p, y.clone().addScaledVector(x, jog(1.4)).add(v(jog(0.7), jog(0.7), jog(0.7))), face.clone().normalize().add(v(jog(1.1), jog(1.1), jog(1.1))), s * 0.66, s * 0.66, column, colour.clone().multiplyScalar(0.88 + 0.24 * fine()), out, 0.5);
    }
  };

  if (kind === 'spruce') {
    // Open ground, a slim one, and one from the forest whose lower branches have died.
    const wide = [0.185, 0.140, 0.165][variant], low = [0.035, 0.05, 0.17][variant], whorls = [31, 33, 27][variant];
    g.limb(climb((y) => v(0.003 * Math.sin(y * 4 + variant), y, 0.002 * y), 0.97), 0.0155, 0.0016, close ? 24 : 9, bark, COLUMN.bark, 11, BARK.scale, 1 + variant * 2);
    const twigs = bark.clone().multiplyScalar(0.55), dead = new THREE.Color('#6a5c4e');
    for (let i = 0; i < low * 90; i++) { const y = 0.05 + (low - 0.03) * r(), a = i * 2.4, l = 0.02 + 0.05 * r(); g.limb([v(0, y, 0), v(Math.cos(a) * l, y - l * 0.25, Math.sin(a) * l)], 0.0013, 0.0004, 3, dead, COLUMN.bark, 11, BARK.scale); }
    for (let l = 0; l < whorls; l++) {
      const t = l / (whorls - 1), y = low + (0.955 - low) * t ** 0.94, n = t > 0.88 ? 4 : t > 0.6 ? 5 : 6, whole = (wide * (1 - t) ** 0.88 * (0.80 + 0.20 * Math.min(1, t * 6)) + 0.014) * (0.90 + 0.2 * r());
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + l * 2.4 + wob(0.55), out = v(Math.cos(a), 0, Math.sin(a)), side = v(-out.z, 0, out.x), len = whole * (0.74 + 0.44 * r()), fall = -0.50 + 1.05 * t + wob(0.18), lift = 0.30 - 0.12 * t;
        const root = v(0, y + wob(0.030), 0), at = (s: number) => root.clone().addScaledVector(out, len * s).addScaledVector(UP, len * (fall * s + lift * s * s)), light = 0.56 + 0.26 * t + 0.24 * r(), skin = v(out.x, 0.62, out.z).normalize(), face = UP.clone().addScaledVector(out, -fall).normalize();
        // The bough lies along its branch, twigs stand out at both sides of it and hang the more the longer it is.
        const c = tone(light), hang = 0.30 + 0.30 * (1 - t);
        g.strip([0.05, 0.4, 0.72, 1.06].map(at), face, len * (close ? 0.42 : 0.66), COLUMN.spruce, c, skin, 0.42);
        if (close) g.limb([0, 0.35, 0.7, 1].map(at), 0.0018 * (1.1 - 0.7 * t), 0.0003, 4, twigs, COLUMN.bark, 11, BARK.scale);
        const pairs = close ? (len < 0.05 ? 3 : 6) : 2;
        for (let k = 0; k < pairs; k++) for (const q of [-1, 1]) {
          if (close && t > 0.7 && k % 2) continue;
          const s = close ? 0.20 + (0.68 * (k + 0.5 + jog(0.5) + q * 0.2)) / pairs : 0.30 + 0.32 * k, f = close ? jog : wob, long = len * (close ? 0.50 : 0.60) * (1.12 - 0.75 * s) * (1 + f(0.4)), foot = at(s);
          const to = out.clone().multiplyScalar(0.62 + f(0.3)).addScaledVector(side, q * (0.85 + f(0.3))).addScaledVector(UP, fall * 0.6 + lift * s - hang * (0.7 + f(0.7))).normalize();
          const end = foot.clone().addScaledVector(to, long), mid = foot.clone().lerp(end, 0.5).addScaledVector(UP, long * 0.07);
          g.strip([foot, mid, end], face.clone().addScaledVector(side, q * 0.75).add(v(f(0.5), 0, f(0.5))), long * (close ? 0.62 : 0.74), COLUMN.spruce, close ? c.clone().multiplyScalar(0.80 + 0.3 * fine()) : c, v(out.x + side.x * q * 0.4, 0.45, out.z + side.z * q * 0.4).normalize(), 0.50 + 0.3 * s);
          // Fringes that hang straight down from the branch.
          if (close && k % 2 === (q > 0 ? 0 : 1) && len > 0.05) { const l = long * (0.55 + 0.4 * fine()); g.strip([foot, foot.clone().addScaledVector(UP, -l * 0.55).addScaledVector(out, l * 0.16), foot.clone().addScaledVector(UP, -l).addScaledVector(out, l * 0.18)], out.clone().addScaledVector(side, jog(2)), l * 0.55, COLUMN.spruce, c.clone().multiplyScalar(0.66), v(out.x, 0.05, out.z).normalize(), 0.8); }
        }
        // And one below, which gives it thickness from afar.
        if (!close) g.strip([below(at(0.12), 0.0), below(at(0.5), len * 0.18), below(at(0.88), len * 0.16)], side.clone().addScaledVector(UP, 0.7), len * 0.5, COLUMN.spruce, c.clone().multiplyScalar(0.62), v(out.x, 0.1, out.z).normalize());
      }
    }
    for (const f of [v(1, 0, 0), v(0, 0, 1)]) g.spray(v(0, 0.915, 0), UP, f, 0.030, 0.092, COLUMN.spruce, tone(1), UP, 0);
  } else if (kind === 'pine') {
    const sway = [wob(0.05), wob(0.05)], stem = (t: number) => v(sway[0] * Math.sin(t * 2.6), t * 0.93, sway[1] * Math.sin(t * 3.1));
    // Grey and thick below, orange and thin above.
    const lower = new THREE.Color('#988470'), upper = new THREE.Color('#bd8a64'), twig = new THREE.Color('#9a6a4a');
    g.limb(climb((y) => stem(y / 0.93), 0.93, 11), [0.021, 0.021, 0.021, 0.0135, 0.015][variant], 0.0042, close ? 26 : 10, (t) => lower.clone().lerp(upper, THREE.MathUtils.smoothstep(t, 0.34, 0.60)), COLUMN.bark, 11, BARK.pine, 2 + variant * 2);
    // A flat old crown, a rounded one, a younger tree with branches further down, one from a closed stand, and a young one green to the ground.
    const first = [0.55, 0.50, 0.40, 0.63, 0.07][variant] + 0.04 * r(), span = [0.215, 0.18, 0.165, 0.100, 0.165][variant], limbs = [17, 18, 21, 12, 20][variant], cone = variant === 4;
    // Stubs of branches the tree has dropped.
    for (let i = 0; i < (cone ? 0 : variant === 3 ? 12 : 7); i++) { const t = first * (0.55 + 0.42 * r()), p = stem(t / 0.93), a = i * 2.4 + wob(1), l = 0.018 + 0.05 * r() * r(); g.limb([p, p.clone().add(v(Math.cos(a) * l * 0.5, 0.002, Math.sin(a) * l * 0.5)), p.clone().add(v(Math.cos(a) * l, -0.006 + wob(0.01), Math.sin(a) * l))], 0.0022, 0.0007, 4, new THREE.Color('#77695c'), COLUMN.bark, 11, BARK.scale); }
    const cloud = (tip: V3, a: number, n: number, big: number, lit: number) => {
      for (let k = 0; k < n; k++) {
        const y = 1 - (1.75 * (k + 0.5)) / n, q = Math.sqrt(Math.max(0, 1 - y * y)), b = k * 2.4 + a, off = v(Math.cos(b) * q * big, y * big * 0.42 + wob(0.006), Math.sin(b) * q * big);
        const out = off.clone().multiply(v(1, 2, 1)).normalize().addScaledVector(UP, 0.55).normalize(), s = 0.062 * (0.8 + 0.45 * r());
        tuft(tip.clone().add(off), v(off.x * 14 + wob(1.2), 0.35 + wob(0.9), off.z * 14 + wob(1.2)), v(out.x + wob(0.9), out.y + 0.3, out.z + wob(0.9)), s, COLUMN.pine, tone((0.46 + 0.42 * ((y + 1) / 2) + 0.18 * r()) * lit), out, 0.5);
      }
    };
    for (let i = 0; i < limbs; i++) {
      const t = i / (limbs - 1), a = i * 2.4 + wob(0.9), reach = (span * (cone ? 1.05 - t : Math.sin(Math.PI * (0.24 + 0.68 * t))) + 0.012) * (0.62 + 0.62 * r()), root = stem(first + (1 - first) * t * 0.96), dir = v(Math.cos(a), 0, Math.sin(a)), rise = 0.15 + 0.55 * t + wob(0.35);
      const tip = root.clone().addScaledVector(dir, reach).add(v(0, reach * rise, 0)), mid = root.clone().lerp(tip, 0.5).add(v(wob(0.025), -0.012 + wob(0.012), wob(0.025)));
      const way = bow(root, mid, tip, close ? 6 : 3);
      g.limb(way, 0.0052 * (1.1 - 0.5 * t), 0.0012, close ? 7 : 4, twig, COLUMN.bark, 11, BARK.flake, undefined, 0.5);
      const lit = 0.86 + 0.16 * t;
      cloud(tip, i, cone ? 7 : 8, 0.050, lit);
      for (const s of reach > 0.07 ? [-1, 1] : [1]) {
        const from = root.clone().lerp(tip, 0.45 + 0.2 * r()).lerp(mid, 0.3), b = a + s * (0.7 + 0.5 * r()), l = reach * (0.42 + 0.25 * r()) + 0.012, end = from.clone().add(v(Math.cos(b) * l, l * (0.25 + 0.5 * r()), Math.sin(b) * l));
        g.limb([from, from.clone().lerp(end, 0.5).add(v(0, -0.004, 0)), end], 0.0024, 0.0008, close ? 5 : 3, twig, COLUMN.bark, 11, BARK.flake);
        cloud(end, i + s, 6, 0.040, lit * 0.95);
      }
    }
    cloud(stem(0.99), 1, 9, 0.045, 1);
  } else if (kind === 'bush') {
    // Several stems, each with its own head, so that no two sides are alike.
    const heads = [7, 6][variant];
    for (let i = 0; i < heads; i++) {
      const a = i * 2.4 + wob(0.7), d = i ? 0.17 + 0.17 * r() : 0.03, top = (i ? 0.52 + 0.28 * r() : 0.80) * (variant ? 1.02 : 1), c = v(Math.cos(a) * d, top - 0.22, Math.sin(a) * d), big = 0.20 + 0.07 * r();
      g.limb([v(c.x * 0.25, -0.02, c.z * 0.25), v(c.x * 0.7, c.y * 0.5, c.z * 0.7), c], 0.013, 0.004, 4, bark, COLUMN.bark, 5, BARK.scale);
      for (let k = 0; k < 11; k++) {
        const y = 1 - (1.7 * (k + 0.5)) / 11, q = Math.sqrt(1 - y * y), b = k * 2.4 + i, off = v(Math.cos(b) * q * big, y * big * 1.05, Math.sin(b) * q * big), at = c.clone().add(off); at.y = Math.max(0.08, at.y);
        const out = v(at.x, (at.y - 0.25) * 0.9 + 0.12, at.z).normalize(), edge = Math.min(1, Math.hypot(at.x, at.z) / 0.42);
        tuft(at, out.clone().add(v(wob(1.1), 0.5 + wob(0.7), wob(1.1))), v(out.x + wob(1), 0.7, out.z + wob(1)), 0.25 * (0.85 + 0.4 * r()), variant ? COLUMN.birch : COLUMN.leaf, tone(0.44 + 0.26 * edge + 0.30 * at.y + 0.18 * r()), out, 0.35);
      }
    }
  } else if (kind === 'log') {
    // Lies along x, a little sunk into the moss, with the stubs of its branches and a broken end.
    const lie = (t: number) => v(t - 0.5, 0.012 + 0.006 * Math.sin(t * 5 + 1), 0.018 * Math.sin(t * 3.4)), way = Array.from({ length: close ? 12 : 6 }, (_, i, a = close ? 11 : 5) => lie(i / a)), sides = close ? 16 : 7, end = new THREE.Color('#a58f70');
    g.limb(way, 0.023, 0.013, sides, bark, COLUMN.bark, 5, BARK.scale);
    g.limb([lie(0), lie(0).add(v(-0.0015, 0.001, 0))], 0.023, 0.001, sides, end, COLUMN.bark, 5, BARK.scale); g.limb([lie(1), lie(1).add(v(0.022, 0.004, 0))], 0.013, 0.001, sides, end, COLUMN.bark, 5, BARK.scale);
    for (let i = 0; i < 9; i++) { const t = 0.25 + 0.72 * r(), p = lie(t), a = wob(2.4), l = 0.03 + 0.09 * r(); g.limb([p, p.clone().add(v(l * 0.35, Math.cos(a) * l * 0.6, Math.sin(a) * l * 0.6)), p.clone().add(v(l * 0.8, Math.cos(a) * l, Math.sin(a) * l))], 0.0042, 0.0010, 4, bark, COLUMN.bark, 5, BARK.scale); }
  } else if (kind === 'snag') {
    // A dead trunk, broken off, its bark half gone.
    const stem = (y: number) => v(0.02 * Math.sin(y * 3), y, 0.015 * Math.sin(y * 4 + 1));
    g.limb(climb(stem, 0.93), 0.022, 0.013, close ? 20 : 8, bark, COLUMN.bark, 8, BARK.scale, 2);
    g.limb([stem(0.93), stem(0.955).add(v(0.004, 0, 0)), stem(0.99).add(v(0.008, 0, 0.002))], 0.013, 0.001, close ? 9 : 5, new THREE.Color('#b09a78'), COLUMN.bark, 8, BARK.scale);
    for (let i = 0; i < 12; i++) { const y = 0.28 + 0.62 * r(), a = i * 2.4 + wob(1), l = 0.02 + 0.10 * r() * r(), p = stem(y); g.limb([p, p.clone().add(v(Math.cos(a) * l * 0.5, l * 0.1, Math.sin(a) * l * 0.5)), p.clone().add(v(Math.cos(a) * l, -l * 0.1, Math.sin(a) * l))], 0.0035, 0.0008, 4, bark, COLUMN.bark, 8, BARK.scale); }
  } else if (kind === 'hedge') {
    // One metre of a clipped hedge along x, flat on top, a little narrower there than at the foot.
    // Within it are only more leaves, in the dark, and both ends are clipped sides like the others: any piece may be the last, and nothing but leaves may be seen in it.
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) tuft(v(-0.375 + i * 0.25 + wob(0.06), 0.20 + j * 0.27 + wob(0.05), s * 0.10), v(wob(0.8), 1, 0), v(wob(0.5), wob(0.5), s), 0.42, COLUMN.leaf, tone(0.15 + 0.05 * r()), v(0, 0.2, s).normalize(), 0.5);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) {
      const h = 0.10 + (j + wob(0.6)) * 0.19, z = (i - 1.5) * (0.20 - 0.04 * h) + wob(0.08), out = v(s, 0.30, wob(0.5)).normalize();
      tuft(v(s * (0.44 + wob(0.08)), h, z), v(wob(0.5), 0.8 + wob(0.6), wob(1.4)), out.clone().add(v(wob(0.9), wob(0.7), wob(0.9))), 0.24, r() < 0.7 ? COLUMN.birch : COLUMN.leaf, tone(0.34 + 0.32 * h + 0.24 * r()), out, 0.5);
    }
    for (const s of [-1, 0, 1]) for (let i = 0; i < 7; i++) for (let j = 0; j < (s ? 5 : 4); j++) {
      const x = -0.5 + (i + 0.5 + wob(0.8)) / 7, h = s ? 0.10 + (j + wob(0.8)) * 0.19 : 0.88 + wob(0.07), z = s ? s * (0.35 - 0.07 * h + wob(0.10)) : -0.24 + 0.16 * j + wob(0.12), out = v(wob(0.4), s ? 0.30 : 1, s ? s : wob(0.5)).normalize();
      tuft(v(x, h, z), v(wob(1.4), 0.8 + wob(0.6), wob(0.5)), out.clone().add(v(wob(1.4), wob(0.9), wob(1.4))), 0.25, r() < 0.7 ? COLUMN.birch : COLUMN.leaf, tone(0.36 + 0.32 * h + 0.26 * r()), out, 0.5);
    }
  } else {
    const slim = kind === 'birch', alder = kind === 'alder', apple = kind === 'apple', column = slim ? COLUMN.birch : COLUMN.leaf, wood = slim ? COLUMN.birchBark : COLUMN.bark, pick = <T>(a: T[]) => a[variant % a.length];
    // Limes with a deep crown, wide maples, tall narrow aspens, an uneven old one, and one drawn up by its neighbours in a stand. Alders keep one straight stem and a pointed crown, apple trees a short one and a round low crown.
    const low = slim ? pick([0.26, 0.34, 0.22, 0.48, 0.07]) : alder ? pick([0.16, 0.40]) : apple ? pick([0.27, 0.31]) : pick([0.19, 0.21, 0.30, 0.17, 0.44, 0.06]), wide = slim ? pick([0.155, 0.135, 0.175, 0.090, 0.150]) : alder ? pick([0.165, 0.108]) : apple ? pick([0.355, 0.32]) : pick([0.265, 0.325, 0.205, 0.300, 0.135, 0.185]), crooked = slim ? pick([0.03, 0.06, 0.04, 0.05, 0.06]) : alder ? pick([0.03, 0.06]) : apple ? pick([0.12, 0.16]) : pick([0.04, 0.06, 0.04, 0.08, 0.07, 0.07]);
    const bends = [v(0, -0.03, 0), v(wob(0.006), 0.2, wob(0.006)), v(wob(crooked * 0.6), 0.45, wob(crooked * 0.6)), v(wob(crooked), 0.7, wob(crooked)), v(wob(crooked), 0.93, wob(crooked))];
    const curve = new THREE.CatmullRomCurve3(bends), skin = slim ? (variant === 4 ? BARK.flake : BARK.birch) : BARK.ridge; // a young birch is still brown
    g.limb(climb((y) => curve.getPoint(Math.max(0, (y + 0.03) / 0.96)).setY(y), 0.93, close ? 20 : 9), slim ? pick([0.0140, 0.0140, 0.0140, 0.0105, 0.010]) : alder ? pick([0.018, 0.0135]) : apple ? 0.0235 : pick([0.0245, 0.0245, 0.0245, 0.0245, 0.0145, 0.012]), 0.0022, close ? 26 : 9, bark, wood, slim ? 6 : 10, skin, 1 + variant * 3);
    // Crown outline: how far limbs reach at each height, and further on some sides than on others.
    const lean = r() * 6.283, uneven = slim ? 0.12 : alder ? 0.10 : apple ? 0.14 : pick([0.10, 0.12, 0.14, 0.26, 0.20, 0.25]), belly = slim ? 0.75 : alder ? 0.58 : apple ? 0.82 : pick([0.80, 0.90, 0.72, 0.95, 0.80, 0.62]);
    const reach = (y: number, a = 0) => { const t = Math.max(0, (y - low) / (1 - low)); return wide * Math.sin(Math.PI * Math.min(1, 0.16 + 0.84 * t ** belly)) ** 0.70 * (1 + uneven * Math.cos(a - lean) + uneven * 0.6 * Math.cos(3 * a + lean)); };
    const heart = v(0, low + (1 - low) * 0.46, 0), size = slim ? pick([0.088, 0.088, 0.088, 0.080, 0.115]) : alder ? 0.092 : apple ? 0.125 : pick([0.108, 0.108, 0.108, 0.108, 0.090, 0.130]), thin = slim ? new THREE.Color('#5a4a40') : bark.clone().multiplyScalar(0.8), brown = slim ? BARK.scale : skin, stick = slim ? COLUMN.bark : wood;
    const leaves = (at: V3, dir: V3, n: number, loose = 0.075) => {
      for (let k = 0; k < n; k++) {
        const p = at.clone().add(v(wob(loose), wob(loose * 0.95), wob(loose))), out = p.clone().sub(heart).multiply(v(1, 0.8, 1));
        const far = Math.min(1, Math.hypot(p.x, p.z) / (reach(Math.min(0.97, Math.max(low, p.y))) + 0.02)), lit = 0.40 + 0.34 * far + 0.24 * ((p.y - low) / (1 - low)) + 0.14 * r();
        out.normalize(); out.y += 0.25; out.normalize();
        const along = dir.clone().multiplyScalar(0.8).add(v(wob(1.5), slim ? -0.75 + wob(0.5) : 0.10 + wob(1.2), wob(1.5))), s = size * (0.75 + 0.5 * r());
        if (close) g.limb([at, at.clone().lerp(p, 0.5).add(v(0, 0.004, 0)), p], 0.0007, 0.0003, 3, thin, stick, 5, brown);
        if (close && apple && fine() < 0.45) { const at = p.clone().addScaledVector(out, 0.03).add(v(jog(0.05), 0, jog(0.05))); g.limb([at, at.clone().add(v(0, -0.0045, 0)), at.clone().add(v(0, -0.009, 0))], 0.0045, 0.003, 5, new THREE.Color('#b5402c'), stick, 5, brown); } // crab apples, ripe by late August
        tuft(p, along, v(out.x + wob(1.2), out.y + 0.45 + wob(0.8), out.z + wob(1.2)), s, column, tone(lit), out, slim ? 0.1 : 0.25);
      }
    };
    const limbs = slim ? pick([17, 17, 17, 11, 11]) : alder ? pick([17, 12]) : pick([15, 13, 16, 13, 10, 10]);
    for (let i = 0; i < limbs; i++) {
      // Limbs leave the trunk steeply and level out; the lowest are the longest and lie flattest.
      const t = (i + 0.5) / limbs, y = low - 0.02 + (0.85 - low) * t, a = i * 2.4 + wob(0.8), root = curve.getPoint((y + 0.03) / 0.96), dir = v(Math.cos(a), 0, Math.sin(a));
      const len = reach(Math.min(0.95, y + 0.08), a) * (0.74 + 0.30 * r()), rise = len * (slim ? 0.75 : alder ? 0.35 + 0.30 * t : 0.42 + 0.40 * t) + wob(0.03), tip = root.clone().addScaledVector(dir, len).add(v(0, rise, 0));
      const mid = root.clone().addScaledVector(dir, len * 0.42).add(v(wob(0.03), rise * (slim ? 0.72 : 0.62), wob(0.03))), way = new THREE.QuadraticBezierCurve3(root, mid, tip);
      g.limb(way.getPoints(close ? 7 : 3), (slim ? 0.0042 : 0.0095) * (1.2 - 0.7 * t), 0.0012, close ? 8 : 5, slim ? thin : bark.clone().multiplyScalar(0.9), stick, 5, brown, undefined, 0.45);
      const subs = slim ? 4 : 5;
      for (let k = 0; k < subs; k++) {
        const s = 0.34 + (0.60 * (k + 0.3 * r())) / subs, from = way.getPoint(s), b = a + (k % 2 ? 1 : -1) * (0.55 + 0.6 * r()), l = len * (0.50 - 0.28 * s) + 0.012, end = from.clone().add(v(Math.cos(b) * l, l * (slim ? 0.25 : 0.45) + wob(0.06), Math.sin(b) * l));
        g.limb([from, from.clone().lerp(end, 0.55).add(v(wob(0.01), 0.008, wob(0.01))), end], slim ? 0.0016 : 0.0030, 0.0007, close ? 5 : 3, thin, stick, 5, brown);
        leaves(end, v(Math.cos(b), 0.2, Math.sin(b)), slim ? 4 : 5);
        if (k > 0) leaves(from.clone().lerp(end, 0.4), v(Math.cos(b), 0.5, Math.sin(b)), 1, 0.09);
      }
      leaves(tip, dir, 5);
    }
    leaves(curve.getPoint(0.99), UP, 7);
    leaves(curve.getPoint(0.9), UP, 6);
    // The crown has no floor: here and there a thin shoot hangs lower, close to the trunk.
    if (low > 0.1) for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + wob(0.8), y = low - 0.01 - 0.13 * r() * r() - 0.02 * r(), root = curve.getPoint((y + 0.05) / 0.96).setY(y + 0.02), l = 0.02 + 0.05 * r(), end = root.clone().add(v(Math.cos(a) * l, slim ? -0.012 : 0.004, Math.sin(a) * l));
      g.limb([root, root.clone().lerp(end, 0.5).add(v(0, 0.005, 0)), end], 0.0014, 0.0006, 3, thin, stick, 5, brown); leaves(end, v(Math.cos(a), slim ? -0.6 : 0.1, Math.sin(a)), 1 + Math.floor(2 * r()), 0.03);
    }
  }
  return g.done();
}

const below = (p: V3, down: number) => p.setY(p.y - down);
