// What stands by itself on the campus: the steel flower Käpy before Dipoli, the Bronze Age cairn by the students' houses and the bird tower at Maari. Places are those OpenStreetMap gives;
// Käpy is drawn after photographs of Dipoli's court and the tower's outline from the aerial picture; plates and boards are only a likeness.
import * as THREE from 'three';
import type { Thing } from '../kasinonranta';
import { stone } from '../boulders';
import { dress, join, rod, soft, type Stuff, turned, wood } from '../propKit';
import { chance } from '../shapes';
import { PILLARS, POSTS } from './agrid';
import { LEGS } from './raised';

const STEEL: Stuff = ['#8f9492', 0.35, 0.85, 0], GREY: Stuff = ['#8a867e', 0.95, 0, 0];

/** Käpy: a flower of bright steel three and a half metres across on slender posts, its broad pointed leaves in rows shifted against each other, the lowest hanging, the uppermost nearly closed. */
export function cone() {
  const parts = [soft(1.5, 0.3, 1.5, 0, 0.05, 0, GREY, 0.02), rod([[-0.17, 0, 0.1], [-0.17, 2.5, 0.1]], 0.055, STEEL), rod([[0.17, 0, 0.1], [0.17, 2.5, 0.1]], 0.055, STEEL), rod([[0, 0, -0.2], [0, 2.5, -0.2]], 0.055, STEEL), soft(0.5, 0.05, 0.05, 0, 1.45, 0.1, STEEL)];
  parts.push(turned([[0, 2.35], [0.9, 2.62], [1.28, 3.1], [1.18, 3.7], [0.75, 4.15], [0, 4.3]], ['#6f7577', 0.4, 0.8, 0], 0, 0, 14));
  // Rows from below: height of the root, its distance from the middle, length, tilt from upright (radians), leaves.
  for (const [j, [y, r0, l, tilt, n]] of [[2.58, 0.7, 0.85, 1.25, 10], [2.72, 1.0, 1.0, 0.95, 12], [3.1, 1.2, 1.0, 0.62, 12], [3.5, 1.16, 1.0, 0.3, 11], [3.85, 0.9, 0.95, 0.02, 9], [4.05, 0.5, 0.75, -0.2, 6]].entries()) for (let k = 0; k < n; k++) {
    const a = ((k + (j % 2) / 2) / n) * Math.PI * 2, w = (((r0 + 0.35) * Math.PI) / n) * 1.12, at = (u: number, v: number, o: number) => [u, y + Math.cos(tilt) * v - Math.sin(tilt) * o, r0 + Math.sin(tilt) * v + Math.cos(tilt) * o];
    // A leaf is folded along its middle and seen from both sides.
    const v = [at(-w * 0.75, 0, 0), at(w * 0.75, 0, 0), at(w, l * 0.55, 0.02), at(0, l, 0.1), at(-w, l * 0.55, 0.02), at(0, l * 0.45, 0.16)], pos: number[] = [], g = new THREE.BufferGeometry();
    for (const [p, q] of [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]]) for (const f of [[p, q, 5], [p, 5, q]]) for (const i of f) pos.push(v[i][0], v[i][1], v[i][2] - (f[1] === 5 ? 0.012 : 0));
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); parts.push(dress(g.rotateY(a), [['#cdd1d3', '#bcc2c5', '#d6d9da'][k % 3], 0.38, 0.45, 0]));
  }
  return join(parts);
}
/** A low heap of grey boulders, wide and sunk into the ground. */
export function cairn() {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 190; k++) {
    const a = k * 2.39996, d = 4.1 * Math.sqrt((k + 0.5) / 190), r = 0.24 + 0.22 * chance(k, 1), g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const q = 1 + 0.16 * Math.sin(p.getX(i) * 11 + k) * Math.cos(p.getZ(i) * 9 + k * 2) ; p.setXYZ(i, p.getX(i) * q, p.getY(i) * q * 0.72, p.getZ(i) * q); }
    g.computeVertexNormals(); const c = new THREE.Color('#87837b').multiplyScalar(0.8 + 0.35 * chance(k, 2));
    parts.push(dress(g.rotateY(chance(k, 3) * 6).translate(Math.cos(a) * d, 0.72 * (1 - (d / 4.3) ** 2) - 0.08, Math.sin(a) * d), [`#${c.getHexString()}`, 0.96, 0, 0]));
  }
  return join(parts);
}
/** Single boulders on the lawn before Täffä, from the owner's photo: x, z, turn, by radius. */
const LYING: [number, number[][]][] = [[0.62, [[308.5, -498.4, 0], [309.4, -484.3, 2]]], [0.5, [[324.9, -500.9, 1], [315.2, -491.9, 2.6], [333.1, -493.7, 4]]], [0.55, [[327.7, -498.2, 0.7], [315.9, -491.2, 3.4], [318.1, -491, 5]]]];
function boulder(k: number, r: number) {
  const g = stone(6 + (k % 6), 5).toNonIndexed(); g.deleteAttribute('aClass'); g.computeVertexNormals(); return dress(g.scale(r, r * 0.95, r).rotateY(k * 1.9), [['#6f6a64', '#7a756e', '#66625e'][k % 3], 0.95, 0, 0]);
}
/** The bird tower at Maari: two long shelters of grey boards on posts, end to end with an open landing between them where the stair comes up. */
export function birdTower() {
  const post = wood('#7f7566', 2), board = wood('#958b7a', 1), roof = wood('#a9a294', 1), parts: THREE.BufferGeometry[] = [], up = 2.9, d = 1.95;
  for (let x = -10.2; x < 10.3; x += 2.55) for (const z of [-d, d]) parts.push(soft(0.16, Math.abs(x) < 1.4 ? up + 1.1 : z < 0 ? 5.9 : 5.5, 0.16, x, (Math.abs(x) < 1.4 ? up + 1.1 : z < 0 ? 5.9 : 5.5) / 2 - 0.2, z, post));
  for (let k = 0; k < 4; k++) for (const z of [-d, d]) { const a = -10.2 + k * 5.1; parts.push(rod([[a, 0.2, z], [a + 2.55, up - 0.2, z]], 0.045, post, 4), rod([[a + 5.1, 0.2, z], [a + 2.55, up - 0.2, z]], 0.045, post, 4)); }
  for (let k = 0; k < 15; k++) parts.push(soft(20.6, 0.05, 0.25, 0, up, -1.86 + k * 0.265, board));
  for (const [a, b] of [[-10.4, -1.5], [1.5, 10.4]]) {
    const l = b - a, m = (a + b) / 2; for (let k = 0; k < 17; k++) parts.push(soft(l + 0.3, 0.035, 0.27, m, up + 2.45 + (16 - k) * 0.035, -2.15 + k * 0.268, roof));
    // Boarded to breast height towards the bay, with a slot to look through; closed at the back.
    for (let k = 0; k < 7; k++) parts.push(soft(l, 0.13, 0.03, m, up + 0.15 + k * 0.15, -d - 0.09, board)); for (let k = 0; k < 5; k++) parts.push(soft(l, 0.13, 0.03, m, up + 1.75 + k * 0.15, -d - 0.09, board)); for (let k = 0; k < 15; k++) parts.push(soft(l, 0.13, 0.03, m, up + 0.15 + k * 0.15, d + 0.09, board));
    for (const x of [a, b]) for (let k = 0; k < (x === a ? (a < 0 ? 15 : 0) : a > 0 ? 15 : 0); k++) parts.push(soft(0.03, 0.13, 3.9, x, up + 0.15 + k * 0.15, 0, wood('#8d8372', 3)));
  }
  for (let k = 0; k < 13; k++) parts.push(soft(1.3, 0.05, 0.28, 0, 0.2 + k * 0.215, 5.4 - k * 0.27, board)); for (const x of [-0.68, 0.68]) parts.push(rod([[x, 0, 5.6], [x, up, 2.0]], 0.07, post, 4), rod([[x, 1.0, 5.5], [x, up + 1, 2.0]], 0.035, post, 4)); parts.push(rod([[-1.4, up + 1, -d], [1.4, up + 1, -d]], 0.04, post, 4), rod([[-1.4, up + 0.5, -d], [1.4, up + 0.5, -d]], 0.03, post, 4));
  return join(parts);
}

/** The seats round the great tree on Väre's square: long steps of timber that lead down from the paving to its foot, on the side of the entrance. Places are metres from the tree. */
export function treeSeats() {
  const parts: THREE.BufferGeometry[] = [], line = [[-4.2, -10.6], [-8.3, 3.4], [-3.6, 8.3], [5.2, 10.9]];
  for (const [i, [ax, az]] of line.slice(0, -1).entries()) {
    const [bx, bz] = line[i + 1], l = Math.hypot(bx - ax, bz - az), turn = -Math.atan2(bz - az, bx - ax), nx = (bz - az) / l, nz = -(bx - ax) / l;
    // Four steps, each lower and shorter than the one behind it.
    for (let k = 0; k < 4; k++) {
      const o = 0.5 + k * 0.62, w = l - 0.7 - k * 0.75, top = 1.02 - k * 0.24, put = (g: THREE.BufferGeometry) => g.rotateY(turn).translate((ax + bx) / 2 + nx * o, 0, (az + bz) / 2 + nz * o);
      for (let j = 0; j < 3; j++) parts.push(put(soft(w, 0.05, 0.19, 0, top, -0.2 + j * 0.2, wood(j % 2 ? '#a5764a' : '#9b6d43', 1)))); parts.push(put(soft(w - 0.06, top + 0.5, 0.05, 0, top / 2 - 0.28, 0.27, wood('#8d633e', 1))));
    }
  }
  return join(parts);
}

/** Place, turn, and how far round it nobody passes. */
export const STANDING: { make: () => THREE.BufferGeometry; at: [number, number, number]; r: number; range: number }[] = [
  { make: cone, at: [284.2, -380.1, 0.3], r: 1.2, range: 500 }, { make: cairn, at: [488, -675, 0.4], r: 3.6, range: 200 }, { make: treeSeats, at: [-45.3, -431.5, 0], r: 0, range: 220 }, { make: birdTower, at: [-444.2, -896.9, 0.22], r: 2.3, range: 600 },
];
/** Posts that carry what hangs over a way; the houses draw them. */
const CARRYING = [...POSTS, ...PILLARS, ...LEGS];
export const otaniemiThings = (): Thing[] => [...STANDING.map(({ make, at, r, range }) => ({ geometry: make(), spots: [at], solid: r ? [[at[0], at[1], r]] : CARRYING.map(([x, z]) => [x, z, 0.35]), lines: [], range })),
  ...LYING.map(([r, spots], k) => ({ geometry: boulder(k, r), spots, solid: spots.map(([x, z]) => [x, z, r * 0.7]), lines: [], range: 160 }))];
