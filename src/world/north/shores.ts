// Along the shores of the northern islands: the timber deck and the railed promenade at Lehtisaari's south cape, rowing boats drawn up on land, and the benches of a bathing jetty.
// Places are read from the city's aerial photo of 2026; the deck itself and all jetties are in the map (`world.piers`).
import * as THREE from 'three';
import type { Scene } from '../../areas/area';
import type { Mesher } from '../buildings';
import type { Cover } from '../groundMap';
import { beam, C, side } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import { SURFACES } from '../surfaces';
import { join, plastic, propMaterial, rod, soft, type Stuff, wood, dress } from '../propKit';
import type { Terrain } from '../terrain';

type P2 = [number, number];
const PIER = 0.75; // height of every jetty above the sea, as in props.ts
const LARCH = '#a08a6c', GREY = '#8d877b';

/** The south edge of the promenade, from the woods to the deck. */
const FENCE: P2[] = [[31.5, 785.4], [36, 785.9], [41, 786.2], [46, 786.7], [51, 787.0], [55.4, 787.4]];
/** The raised edge of the deck, which is also a seat. */
const SEAT: P2[] = [[58.6, 791.0], [65.4, 792.1], [66.4, 786.2]];

/** The rails on both sides of the steps at the cape. */
const STEP_RAILS: P2[][] = [[[34.3, 742.9], [33.55, 745.2], [32.8, 747.5]], [[32.5, 742.5], [31.75, 744.8], [31.0, 747.1]]];

/** Boats on land: x, z, turn, length, width, colour, and whether it lies keel up. */
const BOATS: [number, number, number, number, number, string, boolean][] = [
  [-637.1, 111.3, 0.1, 4.2, 1.45, '#8f9698', false], [-632.5, 112.1, -0.35, 3.7, 1.4, '#a8492f', true], [-629.9, 111.7, -0.45, 3.6, 1.35, '#b39a3e', true],
  [-629.1, 115.2, 1.45, 4.0, 1.4, '#c9ccc6', true], [-625.9, 113.7, 1.1, 4.2, 1.4, '#a9b3ab', true], [-634.5, 108.3, 1.15, 3.4, 0.75, '#b8402f', true],
  [-634.8, 114.0, -0.1, 4.3, 1.5, '#d8d9d3', false], [-626.0, 110.3, 1.15, 4.4, 0.8, '#c4c9c4', true], [-638.2, 117.3, 0.05, 2.4, 1.3, '#dedfda', true],
];

/** A clinker rowing boat, bow towards +z, its keel on the ground. */
export function rowingBoat(long: number, wide: number, colour: string, over: boolean): THREE.BufferGeometry {
  const N = 14, M = 6, p: number[] = [], inner: number[] = [], h = Math.min(0.52, wide * 0.36);
  // Seven strakes a side: each lies a little outside the one below it.
  const at = (i: number, j: number, inset: number): number[] => {
    const t = i / N, z = (t - 0.5) * long, full = (0.5 * wide - inset) * Math.max(0.02, 0.62 + 0.38 * Math.sin(Math.min(1, t / 0.5) * Math.PI * 0.5) - (t > 0.5 ? 1.0 * ((t - 0.5) / 0.5) ** 2.3 : 0));
    const s = j / M, sheer = h + 0.16 * Math.max(0, (t - 0.5) * 2) ** 2 + 0.03 * Math.max(0, 0.5 - t);
    return [full * Math.sin(Math.min(1, s * 1.12) * Math.PI * 0.5) ** 0.85, inset + (sheer - inset) * s ** 1.7 + 0.10 * Math.max(0, (t - 0.8) / 0.2) ** 2 * (1 - s), z];
  };
  const side = (out: number[], inset: number) => {
    for (const s of [-1, 1]) for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      const q = [at(i, j, inset), at(i + 1, j, inset), at(i + 1, j + 1, inset), at(i, j + 1, inset)].map(([x, y, z], k) => [s * (x + (k > 1 && !inset ? 0.008 : 0)), y, z]);
      for (const k of s > 0 === !inset ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) out.push(...q[k]);
    }
    const a = at(0, M, inset); for (let j = 0; j < M; j++) { const u = at(0, j, inset), v = at(0, j + 1, inset); out.push(-u[0], u[1], a[2], u[0], u[1], a[2], v[0], v[1], a[2], -u[0], u[1], a[2], v[0], v[1], a[2], -v[0], v[1], a[2]); }
  };
  const mesh = (v: number[], s: Stuff) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return dress(g, s); };
  side(p, 0); side(inner, 0.02);
  const rail = [-1, 1].map((s) => rod(Array.from({ length: N + 1 }, (_, i) => { const [x, y, z] = at(i, M, 0); return [s * x, y, z]; }), 0.018, wood('#7d6448', 3), 5));
  const seats = [0.2, 0.45, 0.7].map((t) => { const [x, y, z] = at(Math.round(t * N), M - 1, 0.02); return soft(2 * x, 0.028, 0.22, 0, y - 0.02, z, wood('#a28a66', 1)); });
  const g = join([mesh(p, [colour, 0.6, 0.02, 0]), mesh(inner, ['#a3947a', 0.8, 0, 0]), ...rail, ...(wide > 1 ? seats : []), soft(0.035, 0.07, long * 0.86, 0, -0.012, -0.03, wood('#6d5a43', 3))]);
  if (over) g.rotateZ(Math.PI).translate(0, h + 0.05, 0);
  return g;
}

/** Posts with a rail on top and one half way, following the ground. */
function fence(t: Terrain, line: P2[]): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [], y = (p: P2) => t.ground(p[0], p[1]);
  line.forEach((p, i) => {
    out.push(soft(0.10, 1.35, 0.10, p[0], y(p) + 0.42, p[1], wood(GREY, 2))); const q = line[i + 1]; if (!q) return;
    const m: P2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; out.push(soft(0.09, 1.3, 0.09, m[0], (y(p) + y(q)) / 2 + 0.38, m[1], wood(GREY, 2)));
    const long = Math.hypot(q[0] - p[0], y(q) - y(p), q[1] - p[1]);
    for (const [h, w, d] of [[1.06, 0.14, 0.045], [0.58, 0.035, 0.12]]) {
      const g = soft(w, d, long + 0.04, 0, 0, 0, wood(LARCH, 3)), a = new THREE.Vector3(p[0], y(p) + h, p[1]), b = new THREE.Vector3(q[0], y(q) + h, q[1]);
      out.push(g.applyMatrix4(new THREE.Matrix4().lookAt(b, a, new THREE.Vector3(0, 1, 0)).setPosition(a.add(b).multiplyScalar(0.5))));
    }
  });
  return out;
}

/** The step round two sides of the deck: boards on a closed front. */
function seat(line: P2[]): THREE.BufferGeometry[] {
  return line.slice(1).flatMap((q, i) => {
    const p = line[i], long = Math.hypot(q[0] - p[0], q[1] - p[1]), turn = Math.atan2(q[0] - p[0], q[1] - p[1]), boards = [-0.19, -0.065, 0.06, 0.185];
    const g = join([soft(0.44, 0.40, long, 0, 0.20, 0, wood('#8c795f', 3)), ...boards.map((x) => soft(0.115, 0.035, long + 0.06, x, 0.42, 0, wood(LARCH, 3)))]);
    return [g.rotateY(turn).translate((p[0] + q[0]) / 2, PIER, (p[1] + q[1]) / 2)];
  });
}

/** What stands or lies along the shores. */
export class Shores implements Scene {
  readonly group = new THREE.Group();
  readonly small = true;
  reach = 420;
  private places: { x: number; z: number; mesh: THREE.Mesh }[] = [];

  constructor(terrain: Terrain) {
    const mat = propMaterial(true), own = propMaterial();
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, z: number) => { const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh); this.places.push({ x, z, mesh }); return mesh; };
    add(join([...fence(terrain, FENCE), ...seat(SEAT)]), mat, 50, 788); add(join(STEP_RAILS.flatMap((l) => fence(terrain, l))), mat, 32.7, 745);
    for (const [x, z, turn, long, wide, colour, over] of BOATS) {
      // They lie as the bank does.
      const dx = Math.sin(turn), dz = Math.cos(turn), l = long * 0.35, w = wide * 0.35, y = (u: number, v: number) => terrain.ground(x + dx * u + dz * v, z + dz * u - dx * v);
      const mesh = add(rowingBoat(long, wide, colour, over), own, x, z), ahead = new THREE.Vector3(dx * 2 * l, y(l, 0) - y(-l, 0), dz * 2 * l).normalize(), across = new THREE.Vector3(dz * 2 * w, y(0, w) - y(0, -w), -dx * 2 * w).normalize();
      const up = new THREE.Vector3().crossVectors(ahead, across).normalize(); across.crossVectors(up, ahead);
      mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, ahead)); mesh.position.set(x, (y(l, 0) + y(-l, 0) + y(0, w) + y(0, -w)) / 4 + (over ? 0 : 0.04), z);
    }
    // Oars and a bucket left beside them.
    const y = terrain.ground(-636.8, 115.4); add(join([rod([[-637.8, y + 0.08, 114.2], [-635.8, y + 0.07, 116.6]], 0.022, wood('#b09468', 3), 6), rod([[-637.5, y + 0.08, 114.0], [-635.4, y + 0.07, 116.2]], 0.022, wood('#a88b60', 3), 6), dress(new THREE.CylinderGeometry(0.15, 0.12, 0.28, 14, 1, true).translate(-637.1, y + 0.14, 116.4), plastic('#3b6b8c'))]), mat, -636, 115);
  }

  update(x: number, z: number) { for (const p of this.places) p.mesh.visible = Math.hypot(p.x - x, p.z - z) < this.reach; }
}

/** The bare earth under the boats, shaped as their hulls. */
export const boatCovers = (): Cover[] => BOATS.map(([x, z, a, l, w]) => {
  const s = Math.sin(a), c = Math.cos(a), at = (u: number, v: number) => [x + s * u + c * v, z + c * u - s * v], ring = [[-0.5, -0.38], [-0.5, 0.38], [0.05, 0.52], [0.36, 0.3], [0.5, 0], [0.36, -0.3], [0.05, -0.52]].map(([u, v]) => at(u * (l + 0.9), v * (w + 0.9))); // leaves lean in from the sides
  return { k: SURFACES.indexOf('gravel'), p: ring.slice(2).flatMap((q, i) => [...ring[0], ...ring[i + 1], ...q]) };
});

const along = (p: P2[]) => p.slice(1).map((q, i): P2[] => [p[i], q]);
/** What stops people: the fence, the seat, and each boat along its middle. */
export const shoreLines = (): P2[][] => [...along(FENCE), ...STEP_RAILS.flatMap(along), ...along(SEAT), ...BOATS.map(([x, z, a, l]): P2[] => [[x - Math.sin(a) * l * 0.4, z - Math.cos(a) * l * 0.4], [x + Math.sin(a) * l * 0.4, z + Math.cos(a) * l * 0.4]])];

/** Steps down the slope to the shore path at the southern cape: sleepers with gravel behind them, held by a sleeper on each side. */
export function capeSteps(m: Mesher, t: Terrain) {
  const OLDWOOD = ['#6f604c', '#7a6a54', '#665845'].map(C), wood = [STYLE.plain, 0, 0.4], gravel = [STYLE.plain, TEXTURE.pebble, 0.4];
  for (const { a, b, w, n } of t.flights) {
    if (Math.hypot(a[0] - 33, a[1] - 744) > 5 && Math.hypot(b[0] - 33, b[1] - 744) > 5) continue;
    const s = side([a[0], a[1]], [b[0], b[1]], [a[0] - (b[1] - a[1]), a[1] + (b[0] - a[0])]), back = Math.hypot(s.at(0, 0, 0)[0] - a[0], s.at(0, 0, 0)[2] - a[1]) > 0.1, run = s.len / n;
    // The way up runs from a to b or back, whichever is the higher end.
    for (let k = 0; k < n; k++) {
      const f = back ? n - 1 - k : k, y = a[2] + ((b[2] - a[2]) * (b[2] > a[2] ? f + 1 : f)) / n, u0 = k * run, front = (b[2] > a[2]) !== back ? u0 : u0 + run - 0.14;
      const at0 = front === u0 ? u0 + 0.13 : u0, at1 = front === u0 ? u0 + run : front + 0.01; // the filling begins behind the board, or the two flicker through each other
      beam(m, s, at0, at1, -w / 2 + 0.06, w / 2 - 0.06, y - 0.4, y - 0.025, C('#8f8a80'), gravel); beam(m, s, front, front + 0.14, -w / 2 - 0.06, w / 2 + 0.06, y - 0.2, y, OLDWOOD[k % 3], wood);
      for (const o of [-1, 1]) beam(m, s, u0 - 0.03, u0 + run + 0.03, o * (w / 2 + 0.01) - 0.06, o * (w / 2 + 0.01) + 0.06, y - 0.5, y - 0.07, OLDWOOD[(k + 1) % 3], wood);
    }
  }
}
