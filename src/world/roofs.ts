// Roofs without walls (`world.roofs`, from tools/map/roofs.py): carports, canopies over pumps and doors, shelters in parks. Posts stand where the build found room for them.
import * as THREE from 'three';
import type { World } from './data';
import { dress, join, rod, soft, type Stuff, wood, ZINC } from './propKit';
import type { Terrain } from './terrain';

type Roof = NonNullable<World['roofs']>[number];
const SIZE = 100, FELT: Stuff = ['#3d3f40', 0.95, 0, 0], TIMBER = ['#8a6b4a', '#6e5138', '#5b6b52', '#a08a6c'], EDGE = ['#e4e2da', '#c9ccc9', '#5c6468', '#8f2f28'];
/** Coated metal, on edges and posts: it dulls, but does not chip as old paint does. */
const sheet = (c: string): Stuff => [c, 0.5, 0.1, 4];

/** Where the eaves are: above the highest ground at the posts, so that one can walk in on every side. */
export function eavesOf(r: Roof, t: Terrain) { const at = r.s.length ? r.s : r.p; return Math.max(...at.map(([x, z]) => t.ground(x, z))) + r.h; }

/** One roof in metres of the map, less `ox`, `oz`. */
export function roofOf(r: Roof, t: Terrain, ox: number, oz: number): THREE.BufferGeometry {
  const y = eavesOf(r, t), seed = Math.abs(Math.round(r.p[0][0] * 7 + r.p[0][1] * 13)), light = r.k === 'canopy' || r.k === 'roof', parts: THREE.BufferGeometry[] = [];
  const frame = light ? sheet(['#d5d7d4', '#4a5054', '#8d9395'][seed % 3]) : wood(TIMBER[seed % 4], 2), beam = (s: 1 | 3): Stuff => (light ? frame : wood(TIMBER[seed % 4], s));
  const p = r.p.map(([x, z]) => new THREE.Vector2(x - ox, z - oz));
  /** The outline as a flat slab from `lo` to `hi`. */
  const slab = (lo: number, hi: number, s: Stuff) => dress(new THREE.ExtrudeGeometry(new THREE.Shape(p.map((q) => new THREE.Vector2(q.x, -q.y))), { depth: hi - lo, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, lo, 0), s);
  if (r.r === 'gabled') {
    // Along the longer sides of the four corners, 35 cm out all round.
    let c = p.length === 4 ? p : box(p); if (c[0].distanceTo(c[1]) < c[1].distanceTo(c[2])) c = [c[1], c[2], c[3], c[0]];
    const u = c[1].clone().sub(c[0]).normalize(), l = c[0].distanceTo(c[1]) + 0.7, w = c[0].distanceTo(c[3]), m = c[0].clone().add(c[1]).add(c[2]).add(c[3]).multiplyScalar(0.25), a = Math.atan2(-u.y, u.x), rise = w * 0.24, half = w / 2 + 0.35, slope = Math.atan2(rise, w / 2), long = half / Math.cos(slope);
    const put = (g: THREE.BufferGeometry) => { parts.push(g.rotateY(a).translate(m.x, 0, m.y)); };
    for (const s of [-1, 1]) {
      const lay = (thick: number, up: number, more: number, stuff: Stuff) => dress(new THREE.BoxGeometry(l + more, thick, long + more).translate(0, up, 0), stuff).rotateX(s * slope).translate(0, y + rise - (half / 2) * Math.tan(slope), (s * half) / 2);
      put(lay(0.05, 0.12, 0, wood('#9a7d58', 3))); put(lay(0.03, 0.16, 0.06, FELT));
      put(soft(l - 0.5, 0.16, 0.12, 0, y - 0.02, s * (w / 2 - 0.2), beam(1)));
    }
    const n = Math.max(2, Math.round(l / 1.6)); // rafters, each pair tied together
    for (let k = 0; k <= n; k++) { const x = (l / 2 - 0.4) * ((2 * k) / n - 1); for (const s of [-1, 1]) put(dress(new THREE.BoxGeometry(0.07, 0.13, long), beam(3)).rotateX(s * slope).translate(x, y + 0.03 + rise - (half / 2) * Math.tan(slope), (s * half) / 2)); put(soft(0.06, 0.12, w - 0.4, x, y + 0.02, 0, beam(3))); }
  } else {
    const big = r.h > 3.6, deep = big ? 0.75 : light ? 0.24 : 0.2; parts.push(slab(y, y + deep, sheet(EDGE[seed % 4])), slab(y + deep, y + deep + 0.03, FELT));
    if (big) parts.push(slab(y - 0.02, y, sheet('#e9eae6')));
  }
  for (const [x, z] of r.s) {
    const g = t.ground(x, z), w = r.h > 3.6 ? 0.3 : 0.12, h = y + 0.02 - g;
    if (light) parts.push(rod([[x - ox, g - 0.1, z - oz], [x - ox, y + 0.02, z - oz]], w / 2, frame, 14), soft(w * 2.2, 0.03, w * 2.2, x - ox, g + 0.02, z - oz, ZINC, 0.004)); else parts.push(soft(w, h, w, x - ox, g + h / 2, z - oz, frame, 0.008), soft(w * 1.7, 0.16, w * 1.7, x - ox, g + 0.02, z - oz, ['#8f8d87', 0.95, 0, 0]));
  }
  return join(parts);
}
/** The smallest box round points, tried at the direction of each side. */
function box(p: THREE.Vector2[]) {
  let best: THREE.Vector2[] = [], least = Infinity;
  p.forEach((a, i) => { const u = p[(i + 1) % p.length].clone().sub(a).normalize(), v = new THREE.Vector2(-u.y, u.x), us = p.map((q) => q.dot(u)), vs = p.map((q) => q.dot(v)), [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)], s = (u1 - u0) * (v1 - v0); if (s < least) { least = s; best = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([m, n]) => u.clone().multiplyScalar(m).addScaledVector(v, n)); } });
  return best;
}

/** All roofs in squares of the map, each round its own middle, and what stops people. */
export function openRoofs(world: World, t: Terrain) {
  const squares = new Map<string, { x: number; z: number; parts: THREE.BufferGeometry[] }>();
  for (const r of world.roofs ?? []) { const i = Math.floor(r.p[0][0] / SIZE), j = Math.floor(r.p[0][1] / SIZE), k = `${i},${j}`, q = squares.get(k) ?? { x: (i + 0.5) * SIZE, z: (j + 0.5) * SIZE, parts: [] }; squares.set(k, q); q.parts.push(roofOf(r, t, q.x, q.z)); }
  return { pieces: [...squares.values()].map(({ x, z, parts }) => ({ x, z, geometry: join(parts) })), solid: (world.roofs ?? []).flatMap((r) => r.s.map(([x, z]) => [x, z, r.h > 3.6 ? 0.2 : 0.1])) };
}
