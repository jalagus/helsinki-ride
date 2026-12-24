// Trees grown from rules: trunk, limbs, twigs, then sprays of leaves.
// Every model is one metre tall and stands on y = 0; instances scale it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLUMN, COLUMNS, rng } from './foliage';
import type { World } from './data';

export type Kind = World['trees'][number][2];
type V3 = THREE.Vector3;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** What the trunk of each kind is covered with; the numbers are used in plants.ts. */
const BARK = { pine: 0, flake: 1, scale: 2, ridge: 3, birch: 4 };

/** Vertex colour carries the tint; `aSoft` is 1 on leaves (they let light through and flutter) and 0 on wood. */
function finish(g: THREE.BufferGeometry, colour: THREE.Color, soft: number) {
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colour.toArray(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSoft', new THREE.BufferAttribute(new Float32Array(n).fill(soft), 1));
  if (!g.attributes.aBark) g.setAttribute('aBark', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  return g;
}

/** A spray of leaves. `along` is where its tip points, `face` the way it looks, `out` the crown's outward direction. */
function spray(at: V3, along: V3, face: V3, w: number, h: number, column: number, colour: THREE.Color, out: V3, hang = 0.12) {
  const g = new THREE.PlaneGeometry(w, h, 1, 2).translate(0, h * (0.5 - hang), 0);
  const y = along.clone().normalize(), x = y.clone().cross(face).normalize(), z = x.clone().cross(y);
  // Curl it a little so it never looks like a flat card edge-on.
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, -((p.getY(i) / h) ** 2) * h * 0.22);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z)).translate(at.x, at.y, at.z);
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, (column + 0.01 + uv.getX(i) * 0.98) / COLUMNS);
    const q = v(p.getX(i) - at.x, p.getY(i) - at.y, p.getZ(i) - at.z).multiplyScalar(0.7 / h).add(out).normalize();
    n.setXYZ(i, q.x, q.y, q.z);
  }
  return finish(g, colour, 1);
}

/**
 * A tapering, slightly crooked limb through the given points. `aBark` holds the way round (0 to 1), the way along,
 * the kind of bark, and the radius (negative on trunks, where the pattern must meet itself). A trunk is never quite round and spreads into roots.
 */
function limb(points: V3[], r0: number, r1: number, sides: number, colour: THREE.Color | ((t: number) => THREE.Color), column: number, grain: number, cover: number, trunk?: number) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], skin: number[] = [], tint: number[] = [];
  let run = 0;
  points.forEach((p, i) => {
    const dir = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize();
    const a = Math.abs(dir.y) > 0.9 ? v(1, 0, 0) : v(0, 1, 0), x = a.cross(dir).normalize(), z = dir.clone().cross(x);
    if (i) run += p.distanceTo(points[i - 1]);
    const along = trunk === undefined ? i / (points.length - 1) : Math.max(0, p.y) / points[points.length - 1].y, plain = r0 + (r1 - r0) * along;
    for (let k = 0; k <= sides; k++) {
      const t = (k / sides) * Math.PI * 2, n = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(z, Math.sin(t));
      let rad = plain;
      if (trunk !== undefined) {
        const root = Math.exp(-Math.max(0, p.y + 0.004) / 0.016), toes = 0.5 + 0.5 * Math.cos(5 * t + trunk + 0.8 * Math.sin(2 * t + trunk));
        rad *= 1 + 0.045 * Math.sin(2 * t + trunk + p.y * 5) + 0.035 * Math.sin(3 * t - trunk * 2 + p.y * 9) + root * (0.16 + 0.62 * toes * toes);
      }
      skin.push(k / sides, trunk === undefined ? run : p.y, cover, trunk === undefined ? plain : -plain);
      if (typeof colour === 'function') tint.push(...colour(along).toArray());
      pos.push(p.x + n.x * rad, p.y + n.y * rad, p.z + n.z * rad); nor.push(n.x, n.y, n.z);
      uv.push((column + 0.02 + (k / sides) * 0.96) / COLUMNS, run * grain);
      if (i && k) { const q = i * (sides + 1) + k, o = q - sides - 1; idx.push(o - 1, o, q, o - 1, q, q - 1); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aBark', new THREE.Float32BufferAttribute(skin, 4));
  g.setIndex(idx);
  if (trunk !== undefined) {
    // Directions from the real shape, joined where the last column meets the first.
    g.computeVertexNormals();
    const n = g.attributes.normal, a = v(0, 0, 0), b = v(0, 0, 0);
    for (let i = 0; i < points.length; i++) {
      const p = i * (sides + 1), q = p + sides;
      a.fromBufferAttribute(n, p).add(b.fromBufferAttribute(n, q)).normalize(); n.setXYZ(p, a.x, a.y, a.z); n.setXYZ(q, a.x, a.y, a.z);
    }
  }
  finish(g, typeof colour === 'function' ? colour(0) : colour, 0);
  if (tint.length) g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  return g;
}

/** Points up a trunk, close together where the roots spread. */
const climb = (at: (y: number) => V3, top: number, n = 9) => [-0.02, 0, 0.006, 0.014, 0.026, 0.045, 0.08, ...Array.from({ length: n }, (_, i) => 0.08 + ((top - 0.08) * (i + 1)) / n)].map(at);

export function treeModel(kind: Kind, variant: number): THREE.BufferGeometry {
  const r = rng(kind.charCodeAt(0) * 7919 + kind.length + variant * 104729), wob = (k: number) => (r() - 0.5) * k;
  const parts: THREE.BufferGeometry[] = [];
  const bark = new THREE.Color({ pine: '#9a6240', spruce: '#6e5a4a', birch: '#f1eee6', leaf: '#7a6c5e', bush: '#6e6254' }[kind]);
  const green = new THREE.Color({ pine: '#8b9a56', spruce: '#5a7448', birch: '#a3bf5c', leaf: '#7da64a', bush: '#76994c' }[kind]);
  const tone = (light: number) => green.clone().offsetHSL(wob(0.025), wob(0.06), 0).multiplyScalar(light);
  const up = v(0, 1, 0);

  if (kind === 'spruce') {
    parts.push(limb(climb((y) => v(0.003 * Math.sin(y * 4), y, 0.002 * y), 0.97), 0.0155, 0.002, 14, bark, COLUMN.bark, 11, BARK.scale, 1 + variant * 2));
    const layers = 30;
    for (let l = 0; l < layers; l++) {
      const t = l / (layers - 1), y = 0.07 + 0.88 * t ** 0.92, len = (0.190 * (1 - t) ** 0.85 + 0.022) * (0.9 + 0.2 * r()), n = Math.round(8 - 4 * t);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + l * 2.4 + wob(0.4), droop = -0.42 + 0.95 * t + wob(0.16), out = v(Math.cos(a), 0, Math.sin(a));
        const along = v(out.x, droop, out.z).normalize(), face = up.clone().addScaledVector(out, 0.35 - droop).normalize();
        const k = len * (0.66 + 0.50 * r()), at = v(0, y + wob(0.035), 0), side = out.clone().cross(up);
        const shade = 0.54 + 0.30 * t + 0.24 * r();
        parts.push(spray(at, along, face, k * 0.66, k * 1.08, COLUMN.spruce, tone(shade), v(out.x, 0.65, out.z).normalize(), 0));
        // A hanging fringe below each branch gives it thickness.
        parts.push(spray(at.clone().addScaledVector(up, -0.01), along.clone().setY(along.y - 0.22).normalize(), side.addScaledVector(up, 0.7), k * 0.62, k * 0.92, COLUMN.spruce, tone(shade * 0.72), v(out.x, 0.1, out.z).normalize(), 0));
      }
    }
    parts.push(spray(v(0, 0.92, 0), up, v(1, 0, 0), 0.035, 0.085, COLUMN.spruce, tone(1), up, 0), spray(v(0, 0.92, 0), up, v(0, 0, 1), 0.035, 0.085, COLUMN.spruce, tone(1), up, 0));
  } else if (kind === 'pine') {
    const sway = [wob(0.05), wob(0.05)], stem = (t: number) => v(sway[0] * Math.sin(t * 2.6), t * 0.93, sway[1] * Math.sin(t * 3.1));
    // Grey and thick below, orange and thin above.
    const lower = new THREE.Color('#7d6555'), upper = new THREE.Color('#c17a4a');
    parts.push(limb(climb((y) => stem(y / 0.93), 0.93, 11), 0.021, 0.0042, 18, (t) => lower.clone().lerp(upper, THREE.MathUtils.smoothstep(t, 0.34, 0.60)), COLUMN.bark, 11, BARK.pine, 2 + variant * 2));
    const clumps = 21, first = 0.50 + 0.08 * r();
    for (let i = 0; i < clumps; i++) {
      const t = i / (clumps - 1), a = i * 2.4 + wob(0.8), reach = (0.20 * Math.sin(Math.PI * (0.22 + 0.72 * t)) + 0.015) * (0.75 + 0.5 * r()), root = stem(first + (1 - first) * t * 0.95);
      const tip = root.clone().add(v(Math.cos(a) * reach, 0.015 + 0.05 * t + wob(0.02), Math.sin(a) * reach)), mid = root.clone().lerp(tip, 0.55).add(v(0, -0.012, 0));
      parts.push(limb(new THREE.QuadraticBezierCurve3(root, mid, tip).getPoints(5), 0.0050 * (1.1 - 0.4 * t), 0.0011, 6, new THREE.Color('#b07049'), COLUMN.bark, 11, BARK.flake));
      for (let k = 0; k < 17; k++) {
        const y = 1 - (2 * (k + 0.5)) / 17, q = Math.sqrt(1 - y * y), b = k * 2.4 + r(), off = v(Math.cos(b) * q * 0.074, y * 0.032, Math.sin(b) * q * 0.074);
        const out = off.clone().multiply(v(1, 2, 1)).normalize().addScaledVector(up, 0.55).normalize(), s = 0.074 * (0.8 + 0.45 * r());
        parts.push(spray(tip.clone().add(off), v(wob(2), wob(1), wob(2)), v(out.x + wob(0.9), out.y + 0.3, out.z + wob(0.9)), s, s, COLUMN.pine, tone(0.44 + 0.50 * ((y + 1) / 2) + 0.18 * r()), out, 0.5));
      }
    }
  } else if (kind === 'bush') {
    for (let i = 0; i < 46; i++) {
      const y = 1 - (i + 0.5) / 46, q = Math.sqrt(1 - y * y * 0.85), a = i * 2.4 + wob(0.6), d = 0.62 + 0.38 * r();
      const at = v(Math.cos(a) * q * 0.5 * d, 0.04 + y * 0.62 * d, Math.sin(a) * q * 0.5 * d), out = v(at.x, at.y * 0.8 + 0.12, at.z).normalize();
      parts.push(spray(at, out.clone().add(v(wob(1.1), 0.35 + wob(0.7), wob(1.1))), v(out.x + wob(1), 0.7, out.z + wob(1)), 0.40, 0.40, r() < 0.5 ? COLUMN.leaf : COLUMN.birch, tone(0.44 + 0.38 * d * (0.55 + 0.45 * y) + 0.16 * r()), out, 0.25));
    }
  } else {
    const slim = kind === 'birch', column = slim ? COLUMN.birch : COLUMN.leaf, wood = slim ? COLUMN.birchBark : COLUMN.bark;
    const low = slim ? 0.24 : 0.20, wide = slim ? 0.155 : 0.285 + 0.03 * variant, crooked = slim ? 0.03 : 0.05;
    const bends = [v(0, -0.03, 0), v(wob(0.02), 0.2, wob(0.02)), v(wob(crooked), 0.45, wob(crooked)), v(wob(crooked), 0.7, wob(crooked)), v(wob(crooked), 0.93, wob(crooked))];
    const curve = new THREE.CatmullRomCurve3(bends);
    const skin = slim ? BARK.birch : BARK.ridge;
    parts.push(limb(climb((y) => curve.getPoint(Math.max(0, (y + 0.03) / 0.96)).setY(y), 0.93), slim ? 0.0140 : 0.0245, 0.003, 16, bark, wood, slim ? 6 : 10, skin, 1 + variant * 3));
    // Crown outline: how far limbs reach at each height.
    const reach = (y: number) => { const t = (y - low) / (1 - low); return wide * Math.sin(Math.PI * Math.min(1, 0.14 + 0.86 * t ** (slim ? 0.75 : 0.82))) ** 0.72; };
    const heart = v(0, low + (1 - low) * 0.48, 0), size = slim ? 0.098 : 0.122;
    const leaves = (at: V3, dir: V3, n: number) => {
      for (let k = 0; k < n; k++) {
        const p = at.clone().add(v(wob(0.085), wob(0.07), wob(0.085))), out = p.clone().sub(heart).multiply(v(1, 0.8, 1));
        const far = Math.min(1, Math.hypot(p.x, p.z) / (reach(Math.min(0.97, Math.max(low, p.y))) + 0.02)), lit = 0.42 + 0.34 * far + 0.22 * ((p.y - low) / (1 - low)) + 0.12 * r();
        out.normalize(); out.y += 0.25; out.normalize();
        const along = dir.clone().multiplyScalar(0.8).add(v(wob(1.5), slim ? -0.7 + wob(0.5) : 0.15 + wob(1.2), wob(1.5))), s = size * (0.8 + 0.45 * r());
        parts.push(spray(p, along, v(out.x + wob(1.2), out.y + 0.45 + wob(0.8), out.z + wob(1.2)), s, s, column, tone(lit), out, 0.2));
      }
    };
    const limbs = slim ? 15 : 12;
    for (let i = 0; i < limbs; i++) {
      const t = (i + 0.5) / limbs, y = low - 0.03 + (0.86 - low) * t, a = i * 2.4 + wob(0.7), root = curve.getPoint((y + 0.03) / 0.96), rise = slim ? 0.10 : 0.13 - 0.05 * t;
      const len = reach(Math.min(0.95, y + rise)) * (0.78 + 0.28 * r()), dir = v(Math.cos(a), 0, Math.sin(a));
      const tip = root.clone().addScaledVector(dir, len).add(v(0, rise + wob(0.03), 0)), mid = root.clone().lerp(tip, 0.5).add(v(wob(0.02), 0.012, wob(0.02)));
      parts.push(limb([root, mid, tip], (slim ? 0.0045 : 0.009) * (1.2 - 0.6 * t), 0.0016, 6, bark.clone().multiplyScalar(slim ? 0.6 : 0.85), wood, 5, skin));
      for (let k = 0; k < 4; k++) {
        const s = 0.42 + 0.19 * k, from = k < 1 ? mid : mid.clone().lerp(tip, (s - 0.42) / 0.58), b = a + (k % 2 ? 1 : -1) * (0.7 + 0.5 * r()), l = len * (0.46 - 0.06 * k);
        const end = from.clone().add(v(Math.cos(b) * l, 0.045 + wob(0.06), Math.sin(b) * l));
        if (!slim) parts.push(limb([from, end], 0.0026, 0.0009, 4, bark.clone().multiplyScalar(0.8), wood, 5, skin));
        leaves(end, v(Math.cos(b), 0.2, Math.sin(b)), 5);
      }
      leaves(tip, dir, 5);
    }
    leaves(curve.getPoint(0.99), up, 7);
    leaves(curve.getPoint(0.9), up, 5);
  }
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
}
