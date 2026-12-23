// Trees grown from rules: trunk, limbs, twigs, then sprays of leaves.
// Every model is one metre tall and stands on y = 0; instances scale it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLUMN, COLUMNS, rng } from './foliage';
import type { World } from './data';

export type Kind = World['trees'][number][2];
type V3 = THREE.Vector3;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Vertex colour carries the tint; `aSoft` is 1 on leaves (they let light through and flutter) and 0 on wood. */
function finish(g: THREE.BufferGeometry, colour: THREE.Color, soft: number) {
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colour.toArray(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSoft', new THREE.BufferAttribute(new Float32Array(n).fill(soft), 1));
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

/** A tapering, slightly crooked limb through the given points. */
function limb(points: V3[], r0: number, r1: number, sides: number, colour: THREE.Color, column: number, grain: number) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  let run = 0;
  points.forEach((p, i) => {
    const dir = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize();
    const a = Math.abs(dir.y) > 0.9 ? v(1, 0, 0) : v(0, 1, 0), x = a.cross(dir).normalize(), z = dir.clone().cross(x);
    const rad = r0 + (r1 - r0) * (i / (points.length - 1));
    if (i) run += p.distanceTo(points[i - 1]);
    for (let k = 0; k <= sides; k++) {
      const t = (k / sides) * Math.PI * 2, n = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(z, Math.sin(t));
      pos.push(p.x + n.x * rad, p.y + n.y * rad, p.z + n.z * rad); nor.push(n.x, n.y, n.z);
      uv.push((column + 0.02 + (k / sides) * 0.96) / COLUMNS, run * grain);
      if (i && k) { const q = i * (sides + 1) + k, o = q - sides - 1; idx.push(o - 1, o, q, o - 1, q, q - 1); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return finish(g, colour, 0);
}

export function treeModel(kind: Kind, variant: number): THREE.BufferGeometry {
  const r = rng(kind.charCodeAt(0) * 7919 + kind.length + variant * 104729), wob = (k: number) => (r() - 0.5) * k;
  const parts: THREE.BufferGeometry[] = [];
  const bark = new THREE.Color({ pine: '#9a6240', spruce: '#6e5a4a', birch: '#f1eee6', leaf: '#7a6c5e', bush: '#6e6254' }[kind]);
  const green = new THREE.Color({ pine: '#6f8a58', spruce: '#4e6e4a', birch: '#a3bf5c', leaf: '#7da64a', bush: '#76994c' }[kind]);
  const tone = (light: number) => green.clone().offsetHSL(wob(0.025), wob(0.06), 0).multiplyScalar(light);
  const up = v(0, 1, 0);

  if (kind === 'spruce') {
    parts.push(limb([v(0, -0.03, 0), v(0.003, 0.4, 0), v(0, 0.97, 0.002)], 0.015, 0.002, 7, bark, COLUMN.bark, 11));
    const layers = 19;
    for (let l = 0; l < layers; l++) {
      const t = l / (layers - 1), y = 0.07 + 0.88 * t ** 0.92, len = (0.185 * (1 - t) ** 0.85 + 0.022) * (0.9 + 0.2 * r()), n = Math.round(9 - 5 * t);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + l * 2.4 + wob(0.4), droop = -0.42 + 0.95 * t + wob(0.16), out = v(Math.cos(a), 0, Math.sin(a));
        const along = v(out.x, droop, out.z).normalize(), face = up.clone().addScaledVector(out, 0.35 - droop).normalize();
        const k = len * (0.86 + 0.28 * r()), at = v(0, y + wob(0.012), 0), side = out.clone().cross(up);
        const shade = 0.62 + 0.30 * t + 0.12 * r();
        parts.push(spray(at, along, face, k * 0.92, k * 1.08, COLUMN.spruce, tone(shade), v(out.x, 0.65, out.z).normalize(), 0));
        // A hanging fringe below each branch gives it thickness.
        if (i % 2 === 0) parts.push(spray(at.clone().addScaledVector(up, -0.01), along.clone().setY(along.y - 0.22).normalize(), side.addScaledVector(up, 0.7), k * 0.62, k * 0.92, COLUMN.spruce, tone(shade * 0.72), v(out.x, 0.1, out.z).normalize(), 0));
      }
    }
    parts.push(spray(v(0, 0.92, 0), up, v(1, 0, 0), 0.035, 0.085, COLUMN.spruce, tone(1), up, 0), spray(v(0, 0.92, 0), up, v(0, 0, 1), 0.035, 0.085, COLUMN.spruce, tone(1), up, 0));
  } else if (kind === 'pine') {
    const sway = [wob(0.05), wob(0.05)], stem = (t: number) => v(sway[0] * Math.sin(t * 2.6), t * 0.93, sway[1] * Math.sin(t * 3.1));
    parts.push(limb([v(0, -0.03, 0), stem(0.28), stem(0.55)], 0.021, 0.0145, 8, new THREE.Color('#7d6555'), COLUMN.bark, 11));
    parts.push(limb([stem(0.55), stem(0.78), stem(1)], 0.0145, 0.004, 7, new THREE.Color('#c17a4a'), COLUMN.bark, 11));
    const clumps = 15, first = 0.50 + 0.08 * r();
    for (let i = 0; i < clumps; i++) {
      const t = i / (clumps - 1), a = i * 2.4 + wob(0.8), reach = (0.20 * Math.sin(Math.PI * (0.22 + 0.72 * t)) + 0.015) * (0.75 + 0.5 * r()), root = stem(first + (1 - first) * t * 0.95);
      const tip = root.clone().add(v(Math.cos(a) * reach, 0.015 + 0.05 * t + wob(0.02), Math.sin(a) * reach)), mid = root.clone().lerp(tip, 0.55).add(v(0, -0.012, 0));
      parts.push(limb([root, mid, tip], 0.0055, 0.0015, 4, new THREE.Color('#b07049'), COLUMN.bark, 11));
      for (let k = 0; k < 12; k++) {
        const y = 1 - (2 * (k + 0.5)) / 12, q = Math.sqrt(1 - y * y), b = k * 2.4 + r(), off = v(Math.cos(b) * q * 0.088, y * 0.036, Math.sin(b) * q * 0.088);
        const out = off.clone().multiply(v(1, 2, 1)).normalize().addScaledVector(up, 0.55).normalize(), s = 0.094 * (0.85 + 0.4 * r());
        parts.push(spray(tip.clone().add(off), v(wob(2), wob(1), wob(2)), v(out.x + wob(0.9), out.y + 0.3, out.z + wob(0.9)), s, s, COLUMN.pine, tone(0.60 + 0.34 * ((y + 1) / 2) + 0.14 * r()), out, 0.5));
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
    parts.push(limb(curve.getPoints(7), slim ? 0.0135 : 0.024, 0.003, 8, bark, wood, slim ? 6 : 10));
    // Crown outline: how far limbs reach at each height.
    const reach = (y: number) => { const t = (y - low) / (1 - low); return wide * Math.sin(Math.PI * Math.min(1, 0.14 + 0.86 * t ** (slim ? 0.75 : 0.82))) ** 0.72; };
    const heart = v(0, low + (1 - low) * 0.48, 0), size = slim ? 0.112 : 0.150;
    const leaves = (at: V3, dir: V3, n: number) => {
      for (let k = 0; k < n; k++) {
        const p = at.clone().add(v(wob(0.07), wob(0.055), wob(0.07))), out = p.clone().sub(heart).multiply(v(1, 0.8, 1));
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
      parts.push(limb([root, mid, tip], (slim ? 0.0045 : 0.009) * (1.2 - 0.6 * t), 0.0016, 5, bark.clone().multiplyScalar(slim ? 0.6 : 0.85), wood, 5));
      for (let k = 0; k < 4; k++) {
        const s = 0.42 + 0.19 * k, from = k < 1 ? mid : mid.clone().lerp(tip, (s - 0.42) / 0.58), b = a + (k % 2 ? 1 : -1) * (0.7 + 0.5 * r()), l = len * (0.46 - 0.06 * k);
        const end = from.clone().add(v(Math.cos(b) * l, 0.045 + wob(0.06), Math.sin(b) * l));
        if (!slim) parts.push(limb([from, end], 0.0026, 0.0009, 3, bark.clone().multiplyScalar(0.8), wood, 5));
        leaves(end, v(Math.cos(b), 0.2, Math.sin(b)), 3);
      }
      leaves(tip, dir, 3);
    }
    leaves(curve.getPoint(0.99), up, 7);
    leaves(curve.getPoint(0.9), up, 5);
  }
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
}
