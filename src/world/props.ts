// Street furniture, fences, piers and moored boats.
import { named } from '../draw/kinds';
import { Nearby } from './smallParts';
import { begin, type Later, type Parts } from './parts';
import * as THREE from 'three';
import { pooled } from './pool';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { areaOf } from './crossings';
import type { World } from './data';
import { axes, bar, post } from './ground';
import { fences, hang } from './hung';
import { overhead, railPieces } from './rails';
import { cruiser, grand, rib, skiff } from './motorboats';
import { plant } from './obstacles';
import { Pile } from './pile';
import type { Thing } from './kasinonranta';
import { playthings } from './playground';
import { BOLT, CHROME, DARK, disc, dress, join, painted, plastic, freshProp, propMaterial, rod, RUBBER, soft, type Stuff, turned, wire, wood, ZINC } from './propKit';
import { Signals } from './signals';
import { plates, poles, lanesNear, railsNear, TRAM_ROOM } from './signs';
import { SOLID, WATER } from './surfaces';
import { THIN, thinMeshes, wireMaterial } from './thin';
import { inRing, type Terrain } from './terrain';
import { openRoofs } from './roofs';
import { furnish } from './yards';

const ring = (n: number, r: number, f: (x: number, z: number) => THREE.BufferGeometry, turn = 0) => Array.from({ length: n }, (_, k) => { const a = turn + (k / n) * Math.PI * 2; return f(Math.cos(a) * r, Math.sin(a) * r); });

/** Models face +z. */
function lamp() {
  return join([
    // A flange bolted down, the wide foot with its door and lock, and the shaft with a weld where it narrows.
    soft(0.34, 0.022, 0.34, 0, 0.011, 0, ZINC, 0.01), ...ring(4, 0.19, (x, z) => disc(0.017, 0.03, x, 0.034, z, 'y', BOLT, 6), Math.PI / 4), ...ring(4, 0.19, (x, z) => disc(0.008, 0.06, x, 0.05, z, 'y', BOLT, 6), Math.PI / 4),
    turned([[0.105, 0.02], [0.092, 0.045], [0.088, 1.16], [0.092, 1.17], [0.090, 1.19], [0.062, 1.25], [0.043, 5.9], [0.043, 6.02]], ZINC),
    soft(0.088, 0.36, 0.018, 0, 0.66, 0.082, painted('#777e81'), 0.008), disc(0.011, 0.008, 0, 0.79, 0.093, 'z', BOLT, 10), disc(0.011, 0.008, 0, 0.53, 0.093, 'z', BOLT, 10),
    // A number plate held by two bands.
    soft(0.07, 0.11, 0.004, 0, 2.05, 0.066, plastic('#d8c23a'), 0.002), ...[2.01, 2.09].map((y) => turned([[0.0585, y - 0.006], [0.0585, y + 0.006]], BOLT)),
    turned([[0.043, 5.96], [0.050, 5.97], [0.050, 6.10], [0.034, 6.12]], ZINC), rod([[0, 6.05, 0], [0, 6.26, 0.04], [0, 6.36, 0.22], [0, 6.415, 0.70]], 0.026, ZINC, 10, 0.5),
    // The head: a flat casting with fins, a glass below and a hinge.
    soft(0.10, 0.075, 0.16, 0, 6.43, 0.70, painted('#4c5255'), 0.02), soft(0.28, 0.045, 0.56, 0, 6.445, 1.02, painted('#4c5255'), 0.022), ...[-3, -2, -1, 0, 1, 2, 3].map((k) => soft(0.010, 0.034, 0.30, k * 0.034, 6.478, 0.96, painted('#474d50'), 0.004)), disc(0.02, 0.03, 0, 6.475, 1.2, 'y', DARK, 12),
  ]);
}
/** The same from afar, with a fiftieth of the triangles. */
const farLamp = () => join([turned([[0.09, 0], [0.088, 1.17], [0.062, 1.25], [0.043, 6.3]], ZINC, 0, 0, 5), dress(new THREE.BoxGeometry(0.05, 0.05, 0.76).translate(0, 6.38, 0.36), ZINC), dress(new THREE.BoxGeometry(0.28, 0.055, 0.56).translate(0, 6.45, 1.02), painted('#4c5255'))]);
const lens = () => join([soft(0.21, 0.014, 0.40, 0, 6.42, 1.04, plastic('#ffffff'), 0.006)]);
/** A mast on a square, 9 m tall, with three floodlights round its top. */
const HEADS = [0, 2.2, 4.1];
const tallLamp = () => join([turned([[0.16, 0], [0.155, 0.5], [0.11, 0.62], [0.06, 9]], ZINC, 0, 0, 10), ...HEADS.flatMap((a) => [dress(new THREE.BoxGeometry(0.05, 0.05, 0.34).translate(0, 8.72, 0.18).rotateY(a), ZINC), soft(0.34, 0.09, 0.26, 0, 0, 0, painted('#4c5255'), 0.03).rotateX(0.45).translate(0, 8.68, 0.46).rotateY(a)])]);
const tallLens = () => join(HEADS.map((a) => soft(0.28, 0.012, 0.20, 0, -0.05, 0, plastic('#ffffff'), 0.005).rotateX(0.45).translate(0, 8.68, 0.46).rotateY(a)));
/** A bollard with light under its cap, for the edge of a path. */
const bollard = () => join([turned([[0.075, 0], [0.075, 0.78]], painted('#3d4346'), 0, 0, 12), turned([[0.03, 0.78], [0.03, 0.92]], ZINC, 0, 0, 8), turned([[0.085, 0.92], [0.085, 0.985], [0.06, 1.0], [0, 1.0]], painted('#3d4346'), 0, 0, 12)]);
const bollardLens = () => join([turned([[0.066, 0.785], [0.066, 0.915]], plastic('#ffffff'), 0, 0, 12)]);
/** A lamp that hangs from a wire at height 0: a clamp, a short stem and a flat bowl; and the post that holds a wire where there is no wall. */
const hanging = () => join([soft(0.16, 0.05, 0.05, 0, 0, 0, ZINC, 0.01), rod([[0, 0, 0], [0, -0.2, 0]], 0.016, ZINC, 8), turned([[0.001, -0.16], [0.06, -0.17], [0.15, -0.21], [0.24, -0.29], [0.262, -0.35], [0.25, -0.365], [0.20, -0.36]], painted('#4c5255'), 0, 0, 24), turned([[0.268, -0.335], [0.268, -0.36]], ZINC, 0, 0, 24)]);
const bowl = () => join([turned([[0.225, -0.355], [0.19, -0.40], [0.10, -0.43], [0.001, -0.44]], plastic('#ffffff'), 0, 0, 20)]);
const mast = () => join([turned([[0.19, 0], [0.19, 0.025], [0.105, 0.03], [0.10, 1.2], [0.095, 1.22], [0.085, 1.24], [0.058, 8.45], [0.03, 8.5], [0.001, 8.51]], ZINC, 0, 0, 16), soft(0.10, 0.36, 0.018, 0, 0.7, 0.096, painted('#777e81'), 0.008), turned([[0.075, 8.14], [0.075, 8.26]], BOLT, 0, 0, 16), disc(0.03, 0.05, 0, 8.2, 0.085, 'z', BOLT, 10)]);
function bench() {
  const tint = ['#96714c', '#8c6844', '#a07b56', '#8f6b47', '#997350'].map((c) => wood(c)), iron = painted('#25292b', 0.5), X = [-0.72, 0.72];
  const seat = [0, 1, 2, 3].map((k) => [0.452 - 0.006 * k, 0.16 - k * 0.106]), back = [0, 1, 2].map((k) => [0.60 + k * 0.106, -0.245 - k * 0.028]);
  return join([
    ...seat.map(([y, z], k) => soft(1.85, 0.038, 0.090, 0, y, z, tint[k], 0.009)), ...back.map(([y, z], k) => soft(1.85, 0.090, 0.034, 0, y, z, tint[(k + 2) % 5], 0.009)),
    ...X.flatMap((x) => [
      // Flat bar bent into leg, seat and back; coach bolts through every slat.
      rod([[x, 0.01, 0.20], [x, 0.38, 0.17], [x, 0.424, 0.12], [x, 0.405, -0.17], [x, 0.52, -0.245], [x, 0.90, -0.335]], 0.020, iron), rod([[x, 0.01, -0.36], [x, 0.24, -0.24], [x, 0.41, -0.16]], 0.020, iron), rod([[x, 0.43, 0.16], [x, 0.62, 0.175], [x, 0.665, 0.12], [x, 0.655, -0.12], [x, 0.63, -0.265]], 0.016, iron), soft(0.05, 0.022, 0.34, x, 0.672, -0.04, tint[1]),
      ...[0.20, -0.36].map((z) => soft(0.09, 0.012, 0.12, x, 0.008, z, iron)), ...seat.map(([y, z]) => disc(0.011, 0.006, x, y + 0.021, z, 'y', BOLT)), ...back.map(([y, z]) => disc(0.011, 0.006, x, y, z + 0.02, 'z', BOLT)),
    ]),
    rod([[-0.72, 0.20, -0.21], [0.72, 0.20, -0.21]], 0.010, iron),
  ]);
}
function bin() {
  const g = painted('#2f5a45'), lid = painted('#27332d'), ribs = ring(12, 0.206, (x, z) => rod([[x, 0.18, z], [x * 1.115, 0.84, z * 1.115]], 0.007, g, 5));
  return join([turned([[0.001, 0.14], [0.19, 0.14], [0.20, 0.16], [0.225, 0.86], [0.238, 0.868], [0.240, 0.886], [0.234, 0.90], [0.212, 0.90]], g, 0, 0, 28), ...ribs, turned([[0.19, 0.60], [0.206, 0.88], [0.236, 0.906], [0.244, 0.87], [0.236, 0.84]], plastic('#101214', 0.28), 0, 0, 28),
    turned([[0.001, 1.125], [0.10, 1.115], [0.19, 1.08], [0.250, 1.02], [0.254, 1.0], [0.245, 0.995], [0.15, 1.03], [0.001, 1.045]], lid, 0, 0, 28), ...ring(3, 0.215, (x, z) => rod([[x, 0.86, z], [x * 1.03, 1.02, z * 1.03]], 0.010, lid, 6)),
    rod([[0, 0, -0.272], [0, 1.06, -0.272]], 0.030, ZINC, 12), turned([[0.001, 1.065], [0.028, 1.06], [0.031, 1.045]], RUBBER, 0, -0.272, 12), ...[0.32, 0.74].map((y) => soft(0.075, 0.035, 0.09, 0, y, -0.245, ZINC, 0.006)), ...[0.32, 0.74].map((y) => disc(0.010, 0.09, 0, y, -0.272, 'x', BOLT, 6)),
    turned([[0.217, 0.69], [0.226, 0.69], [0.231, 0.77], [0.222, 0.77]], plastic('#d8d3c4'), 0, 0, 28), soft(0.12, 0.10, 0.02, 0, 1.0, 0.245, ZINC, 0.006), disc(0.008, 0.024, 0, 0.55, 0.222, 'z', BOLT, 8)]);
}
function shelter() {
  const steel = painted('#363c3f'), x0 = 1.95, white = plastic('#eeede7', 0.35), ink = plastic('#2b2f33'), blue = plastic('#1d63b0', 0.35);
  const roof = new THREE.CylinderGeometry(6, 6, 4.3, 24, 1, true, -0.15, 0.30).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).translate(0, -3.46, 0), tints = ['#2f6fb5', '#5b9a4b', '#d08a2a', '#8c3a62', '#2f6fb5', '#5a5f63'];
  return join([
    dress(roof.clone(), painted('#565d60')), dress(roof.translate(0, -0.06, 0), plastic('#c9cccb')),
    ...[-0.88, 0.88].map((z) => soft(4.34, 0.10, 0.05, 0, 2.46, z, steel)), ...[-2.15, 2.15].map((x) => soft(0.05, 0.10, 1.8, x, 2.49, 0, steel)), ...[-1.95, 0, 1.95].map((x) => soft(0.05, 0.07, 1.72, x, 2.45, 0, steel)),
    // A gutter along the back with its pipe, and a strip light under the roof.
    rod([[-2.15, 2.44, -0.95], [2.15, 2.44, -0.95]], 0.04, ZINC, 10), rod([[2.02, 2.42, -0.95], [2.02, 2.25, -0.80], [2.02, 0.06, -0.80]], 0.028, ZINC, 10), soft(1.5, 0.04, 0.10, 0, 2.40, 0.3, plastic('#e9ebe8', 0.3)),
    ...[-x0, 0, x0].map((x) => soft(0.07, 2.44, 0.07, x, 1.22, -0.72, steel)), ...[-x0, x0].map((x) => soft(0.07, 2.44, 0.07, x, 1.22, 0.55, steel)), ...[[-x0, -0.72], [0, -0.72], [x0, -0.72], [-x0, 0.55], [x0, 0.55]].flatMap(([x, z]) => [soft(0.17, 0.014, 0.17, x, 0.008, z, steel, 0.004), ...ring(4, 0.085, (u, v) => disc(0.011, 0.02, x + u, 0.022, z + v, 'y', BOLT, 6), 0.78)]),
    ...[0.22, 2.14].flatMap((y) => [soft(3.9, 0.04, 0.045, 0, y, -0.72, steel), soft(0.045, 0.04, 1.27, -x0, y, -0.085, steel), soft(0.045, 0.04, 1.27, x0, y, -0.085, steel)]),
    // Clamps that hold the panes.
    ...[0.5, 1.85].flatMap((y) => [-x0 + 0.05, -0.05, 0.05, x0 - 0.05].map((x) => soft(0.05, 0.06, 0.035, x, y, -0.72, CHROME, 0.006))),
    ...[0, 1, 2].map((k) => soft(2.3, 0.038, 0.098, -0.6, 0.48, -0.36 - k * 0.115, wood(['#93704c', '#8a6643', '#9b7853'][k]), 0.009)), ...[-1.5, -0.6, 0.3].flatMap((x) => [rod([[x, 0, -0.47], [x, 0.45, -0.47]], 0.025, steel), soft(0.05, 0.03, 0.34, x, 0.452, -0.47, steel), rod([[x, 0.47, -0.32], [x, 0.66, -0.32], [x, 0.67, -0.58], [x, 0.49, -0.60]], 0.012, steel, 6, 0.1)]),
    // Timetables in a case: a heading, a map of lines and columns of times.
    soft(0.74, 1.04, 0.05, 1.10, 1.45, -0.675, steel, 0.01), soft(0.68, 0.98, 0.052, 1.10, 1.45, -0.673, white, 0.004), soft(0.62, 0.09, 0.054, 1.10, 1.87, -0.672, blue, 0.002), ...tints.map((c, k) => soft(0.20 + 0.05 * ((k * 7) % 4), 0.012, 0.054, 0.93 + 0.02 * (k % 3), 1.77 - k * 0.032, -0.672, plastic(c), 0.002)), soft(0.16, 0.20, 0.054, 1.30, 1.69, -0.672, plastic('#b9cfa6'), 0.002),
    ...[0, 1, 2, 3].flatMap((c) => Array.from({ length: 11 }, (_, k) => soft(0.09 + 0.02 * ((k + c) % 3), 0.007, 0.054, 0.87 + c * 0.155, 1.50 - k * 0.045, -0.672, k ? plastic('#8a8e90') : ink, 0.001))),
    // The stop's own sign on its post: a bus on blue, the number below.
    rod([[2.75, 0, 0.75], [2.75, 2.98, 0.75]], 0.030, ZINC, 12), turned([[0.001, 3.0], [0.031, 2.985]], RUBBER, 2.75, 0.75, 12), turned([[0.085, 0.03], [0.034, 0.05]], ZINC, 2.75, 0.75, 14), ...[0.79, 0.71].flatMap((z, i) => { const f = i ? -1 : 1; return [soft(0.46, 0.52, 0.02, 2.75, 2.70, z, blue, 0.008), soft(0.34, 0.20, 0.022, 2.75, 2.75, z + 0.001 * f, white, 0.01), soft(0.28, 0.08, 0.024, 2.75, 2.78, z + 0.001 * f, ink, 0.006), ...[-0.095, 0, 0.095].map((x) => soft(0.010, 0.08, 0.025, 2.75 + x, 2.78, z + 0.001 * f, white, 0.001)), ...[-0.10, 0.10].flatMap((x) => [disc(0.034, 0.025, 2.75 + x, 2.645, z, 'z', ink, 16), disc(0.015, 0.027, 2.75 + x, 2.645, z, 'z', white, 12)]), soft(0.46, 0.14, 0.02, 2.75, 2.34, z, plastic('#f2c230', 0.35), 0.006), ...[-0.12, -0.05, 0.05, 0.12].map((x) => soft(0.045, 0.07, 0.022, 2.75 + x, 2.34, z, ink, 0.002))]; }),
  ]);
}
const farShelter = () => join([[4.34, 0.1, 1.9, 0, 2.5, 0], [0.07, 2.44, 0.07, -1.95, 1.22, -0.72], [0.07, 2.44, 0.07, 1.95, 1.22, -0.72], [0.07, 2.44, 0.07, 0, 1.22, -0.72], [0.07, 2.44, 0.07, -1.95, 1.22, 0.55], [0.07, 2.44, 0.07, 1.95, 1.22, 0.55], [3.9, 0.04, 0.045, 0, 0.22, -0.72], [3.9, 0.04, 0.045, 0, 2.14, -0.72]].map(([w, h, d, x, y, z]) => dress(new THREE.BoxGeometry(w, h, d).translate(x, y, z), painted('#363c3f')))
  .concat([dress(new THREE.BoxGeometry(2.3, 0.04, 0.33).translate(-0.6, 0.48, -0.47), wood('#93704c')), dress(new THREE.BoxGeometry(0.68, 0.98, 0.05).translate(1.1, 1.45, -0.67), plastic('#dcdcd6')), dress(new THREE.BoxGeometry(0.46, 0.52, 0.1).translate(2.75, 2.7, 0.75), plastic('#1d63b0')), dress(new THREE.BoxGeometry(0.05, 2.9, 0.05).translate(2.75, 1.45, 0.75), ZINC)]));
function panes() {
  const pane = (w: number, h: number, d: number, x: number, y: number, z: number) => dress(new THREE.BoxGeometry(w, h, d).translate(x, y, z), plastic('#ffffff'));
  return join([[-0.975, -0.72], [0.975, -0.72]].map(([x, z]) => pane(1.86, 1.88, 0.010, x, 1.18, z)).concat([-1.95, 1.95].map((x) => pane(0.010, 1.88, 1.2, x, 1.18, -0.085))));
}
/** Rows of white marks on the panes, so that nobody walks into them. */
const marks = () => join([1.05, 1.55].flatMap((y) => [...Array.from({ length: 34 }, (_, k) => soft(0.045, 0.045, 0.013, -1.86 + k * 0.1127, y, -0.72, plastic('#e4e8e6'), 0.001)), ...[-1.95, 1.95].flatMap((x) => Array.from({ length: 10 }, (_, k) => soft(0.013, 0.045, 0.045, x, y, -0.6 + k * 0.113, plastic('#e4e8e6'), 0.001)))]));
/** A signpost, its foot set in the ground, with bands for plates. */
const pole = () => join([rod([[0, -0.1, 0], [0, 3.06, 0]], 0.030, ZINC, 12), turned([[0.001, 3.075], [0.028, 3.07], [0.032, 3.05]], RUBBER, 0, 0, 12), turned([[0.075, 0.0], [0.07, 0.018], [0.033, 0.03]], ZINC, 0, 0, 12), ...[2.30, 2.60].map((y) => soft(0.075, 0.03, 0.075, 0, y, 0, ZINC, 0.01))]);

/** Gives a boat from `motorboats.ts` the material of what stands at the piers. */
export function moor(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.attributes.position.count, stuff = new Float32Array(n * 3); for (let i = 0; i < n; i++) stuff.set([0.24, 0, 6], i * 3);
  g.deleteAttribute('aMore'); return g.setAttribute('aStuff', new THREE.BufferAttribute(stuff, 3));
}

/** A sailing or motor boat, bow towards +z, waterline at y 0; without `fine` as seen from across the harbour. */
function boat(sail: boolean, trim: string, cloth: string, fine = true) {
  const L = sail ? 4.1 : 3.3, B = sail ? 1.28 : 1.16, N = fine ? 26 : 9, M = fine ? 9 : 4, hull: number[] = [], deck: number[] = [], stripe: number[] = [], gel = (c: string): Stuff => [c, 0.16, 0, 6], white = plastic('#ecebe6', 0.22), cover: Stuff = [cloth, 0.9, 0, 7], teak = wood('#9b7650', 3), pane = plastic('#141c21', 0.06), rope: Stuff = ['#d6d2c4', 0.9, 0, 7];
  const edge = (t: number) => { const wide = B * Math.min(1, 0.80 + 0.5 * t) * (1 - Math.max(0, (t - 0.42) / 0.58) ** 2.3), top = 0.78 + 0.42 * t ** 2.2; return [Math.max(0.012, wide), top, -L + 2 * L * t]; };
  // From the keel up: round bilge, then a side that flares out towards the bow.
  const at = (t: number, k: number, s: number) => { const [w, h, z] = edge(t), a = k / M, y = -0.42 + (h + 0.42) * a ** 1.35; return [s * w * Math.sin(Math.min(1, a * 1.25) * Math.PI * 0.5) ** (0.75 + 0.6 * t), y, z - (1 - a) * 0.75 * t ** 3 * L * 0.35]; };
  const quad = (o: number[], a: number[], b: number[], c: number[], d: number[]) => o.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < N; i++) for (const s of [-1, 1]) {
    const t0 = i / N, t1 = (i + 1) / N;
    for (let k = 0; k < M; k++) { const q = [at(t0, k, s), at(t1, k, s), at(t1, k + 1, s), at(t0, k + 1, s)]; quad(k === M - 2 ? stripe : hull, ...((s > 0 ? q : q.reverse()) as [number[], number[], number[], number[]])); }
    const [w0, h0, z0] = edge(t0), [w1, h1, z1] = edge(t1), q = [[0, h0 - 0.03, z0], [0, h1 - 0.03, z1], [s * w1, h1 - 0.05, z1], [s * w0, h0 - 0.05, z0]];
    quad(deck, ...((s > 0 ? q : q.reverse()) as [number[], number[], number[], number[]]));
  }
  for (const s of [-1, 1]) for (let k = 0; k < M; k++) { const a = at(0, k, s), b = at(0, k + 1, s), q = [[0, a[1], a[2]], [0, b[1], b[2]], b, a]; quad(hull, ...((s > 0 ? q : q.reverse()) as [number[], number[], number[], number[]])); }
  const shell = (p: number[], c: Stuff) => { const g = mergeVertices(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), 1e-3); g.computeVertexNormals(); return dress(g, c); };
  const along = (t: number, k: number, up: number) => { const [w, h, z] = edge(t); return [w * k, h + up, z]; }, both = (f: (s: number) => THREE.BufferGeometry[]) => [-1, 1].flatMap(f);
  const rail = (y: number, r: number, c: Stuff, from = 0.30) => both((s) => [rod(Array.from({ length: 12 }, (_, i) => { const [x, h, z] = along(from + (0.99 - from) * (i / 11), 0.94, y); return [s * x, h, z]; }), r, c, 6)]);
  const cleat = (x: number, y: number, z: number) => [rod([[x, y + 0.045, z - 0.09], [x, y + 0.045, z + 0.09]], 0.011, CHROME, 6), rod([[x, y, z], [x, y + 0.045, z]], 0.012, CHROME, 6)];
  if (!fine) {
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: Stuff) => dress(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c), far = [shell(hull, gel('#e6e6e1')), shell(stripe, gel(trim)), shell(deck, ['#d8d2c2', 0.75, 0, 0])];
    if (sail) far.push(box(1.4, 0.40, 2.6, 0, 1.0, 0.35, white), box(1.42, 0.12, 1.5, 0, 1.03, 0.45, pane), rod([[0, 0.8, 1.0], [0, 11.2, 0.94]], 0.055, ZINC, 5), rod([[0, 2.05, 0.9], [0, 1.96, -2.62]], 0.12, cover, 5), rod([[0, 10.2, 1.18], [0, 1.45, 3.88]], 0.045, cover, 4), rod([[-0.75, 7.2, 0.9], [0.75, 7.2, 0.9]], 0.018, ZINC, 3));
    else far.push(box(1.7, 0.60, 1.65, 0, 1.1, 0.15, white), box(1.48, 0.50, 1.10, 0, 1.62, -0.05, pane), box(1.74, 0.08, 1.6, 0, 1.91, -0.12, white), box(1.5, 0.4, 0.5, 0, 0.95, -2.4, cover), box(0.4, 0.55, 0.48, 0, 1.12, -3.55, plastic('#1b2023', 0.3)));
    return join(far);
  }
  const parts = [shell(hull, gel('#e6e6e1')), shell(stripe, gel(trim)), shell(deck, ['#d8d2c2', 0.75, 0, 0]), ...rail(0.48, 0.011, CHROME), ...rail(0.25, 0.005, CHROME), ...rail(-0.02, 0.026, sail ? teak : RUBBER, 0.01),
    ...both((s) => Array.from({ length: 5 }, (_, i) => { const [w, h, z] = along(0.32 + 0.15 * i, 0.94, 0); return rod([[s * w, h - 0.05, z], [s * w, h + 0.48, z]], 0.010, CHROME, 6); })),
    // Fenders on their lines, cleats, and mooring ropes: two to the pier ahead, one down to a buoy astern.
    ...both((s) => [0.30, 0.47, 0.62].flatMap((t) => { const [w, h, z] = along(t, 1, 0); return [turned([[0.001, h - 0.68], [0.05, h - 0.66], [0.085, h - 0.58], [0.085, h - 0.24], [0.05, h - 0.17], [0.001, h - 0.15]], plastic(t === 0.47 ? '#e8e6de' : '#26426b', 0.4), s * (w + 0.07), z, 12), rod([[s * (w + 0.07), h - 0.16, z], [s * w * 0.95, h + 0.24, z]], 0.006, rope, 5)]; })),
    ...both((s) => [...cleat(s * 0.72 * B, 0.76, -L + 0.25), rod([[s * 0.06, 1.17, L * 0.87], [s * 0.45, 0.86, (L * 0.87 + 4.66) / 2], [s * 0.95, 0.79, 4.66]], 0.011, rope, 6, 0.5)]), ...cleat(0, 1.13, L * 0.86), rod([[0.72 * B, 0.81, -L + 0.2], [0.6, 0.45, -L - 0.4], [0.3, -0.12, -L - 1.3]], 0.010, rope, 6, 0.5)];
  if (sail) parts.push(
    soft(1.45, 0.42, 2.7, 0, 0.98, 0.35, white, 0.16), soft(1.2, 0.16, 2.0, 0, 1.17, 0.2, white, 0.07), ...both((s) => [soft(0.03, 0.13, 0.72, s * 0.722, 1.03, 0.85, pane, 0.05), soft(0.03, 0.13, 0.55, s * 0.722, 1.03, 0.02, pane, 0.05), rod([[s * 0.5, 1.21, -0.85], [s * 0.5, 1.29, -0.7], [s * 0.5, 1.29, 1.0], [s * 0.45, 1.2, 1.15]], 0.016, teak, 6)]), soft(0.5, 0.05, 0.5, 0, 1.24, 0.72, pane, 0.02), soft(0.56, 0.03, 0.56, 0, 1.225, 0.72, white, 0.01), soft(0.62, 0.035, 0.7, 0, 1.262, -0.55, teak, 0.01),
    // The cockpit: benches, a well, tiller, winches.
    ...both((s) => [soft(0.40, 0.09, 1.7, s * 0.52, 0.87, -2.1, teak, 0.02), soft(0.07, 0.20, 1.9, s * 0.80, 0.93, -2.05, white, 0.03), turned([[0.055, 1.02], [0.040, 1.06], [0.036, 1.12], [0.052, 1.15], [0.001, 1.16]], CHROME, s * 0.80, -1.75, 14)]), soft(0.62, 0.02, 1.7, 0, 0.80, -2.1, teak, 0.005), rod([[0, 0.95, -3.55], [0.04, 1.05, -2.9], [0.10, 1.09, -2.35]], 0.022, wood('#7b4c2c', 3), 8),
    rod([[0, 0.8, 1.0], [0, 11.2, 0.94]], 0.055, ZINC, 12), rod([[0, 1.95, 0.95], [0, 1.88, -2.6]], 0.05, ZINC, 10), rod([[0, 2.14, 0.90], [0, 2.13, 0.3], [0, 2.09, -0.9], [0, 2.03, -1.9], [0, 1.96, -2.62]], 0.115, cover, 14), ...[0.4, -0.3, -1.0, -1.7, -2.3].map((z) => rod([[-0.10, 2.20 - 0.02 * (0.4 - z), z], [0, 1.90, z + 0.02], [0.10, 2.20 - 0.02 * (0.4 - z), z]], 0.008, rope, 5)),
    rod([[0, 11.1, 0.94], [0, 1.15, 4.0]], 0.008, CHROME, 5), rod([[0, 10.2, 1.18], [0, 1.45, 3.88]], 0.042, cover, 8), rod([[0, 11.1, 0.94], [0, 0.9, -4.05]], 0.008, CHROME, 5), rod([[0, 11.0, 0.90], [0, 2.0, -2.6]], 0.005, rope, 4), rod([[0, 11.2, 0.94], [0, 11.75, 0.94]], 0.006, CHROME, 4),
    ...both((s) => [rod([[0, 11.0, 0.94], [s * 0.75, 7.2, 0.9], [s * 1.18, 0.85, 0.75]], 0.007, CHROME, 5, 0), rod([[0, 7.2, 0.96], [s * 0.75, 7.2, 0.9]], 0.018, ZINC, 6)]));
  else parts.push(
    soft(1.75, 0.62, 1.7, 0, 1.10, 0.15, white, 0.18), soft(1.52, 0.50, 1.12, 0, 1.62, -0.05, pane, 0.14), ...both((s) => [rod([[s * 0.74, 1.36, 0.56], [s * 0.70, 1.88, 0.36]], 0.028, white, 8), rod([[s * 0.76, 1.36, -0.10], [s * 0.735, 1.88, -0.12]], 0.022, white, 8), rod([[s * 0.76, 1.36, -0.66], [s * 0.735, 1.88, -0.66]], 0.028, white, 8)]), rod([[0, 1.38, 0.585], [0, 1.88, 0.37]], 0.020, white, 8), soft(1.76, 0.08, 1.62, 0, 1.91, -0.12, white, 0.035),
    ...both((s) => [rod([[s * 0.6, 1.97, 0.5], [s * 0.6, 2.02, 0.3], [s * 0.6, 2.02, -0.6], [s * 0.6, 1.96, -0.75]], 0.012, CHROME, 6)]), disc(0.035, 0.09, 0, 2.0, 0.45, 'y', plastic('#eef0ee'), 12), rod([[-0.5, 1.94, -0.7], [-0.5, 3.1, -0.85]], 0.006, plastic('#eef0ee'), 5), disc(0.045, 0.06, 0.3, 1.2, 1.02, 'z', CHROME, 14),
    soft(1.55, 0.30, 0.42, 0, 0.92, -2.35, cover, 0.07), soft(1.55, 0.36, 0.10, 0, 1.14, -2.55, cover, 0.05), ...both((s) => [soft(0.42, 0.28, 0.44, s * 0.42, 0.95, -1.15, cover, 0.07), soft(0.42, 0.40, 0.09, s * 0.42, 1.22, -1.36, cover, 0.04)]), soft(1.75, 0.02, 2.0, 0, 0.77, -1.8, teak, 0.005),
    // The outboard: cowl, a stripe, the leg down into the water.
    soft(0.42, 0.34, 0.50, 0, 1.24, -3.56, plastic('#1b2023', 0.18), 0.12), soft(0.40, 0.24, 0.44, 0, 1.02, -3.54, plastic('#23292c', 0.25), 0.08), soft(0.426, 0.045, 0.40, 0, 1.19, -3.56, plastic(trim, 0.2), 0.01), soft(0.18, 0.95, 0.20, 0, 0.45, -3.56, plastic('#2c3235'), 0.05), soft(0.30, 0.30, 0.10, 0, 0.75, -3.36, painted('#3a4043'), 0.02));
  return join(parts);
}

function place(geometry: THREE.BufferGeometry, spots: number[][], material: THREE.Material, y: (x: number, z: number) => number, shadow = true) {
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  const m = new THREE.Matrix4();
  spots.forEach(([x, z, a = 0], i) => mesh.setMatrixAt(i, m.makeRotationY(a).setPosition(x, y(x, z), z)));
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  // Spread over the whole map, so culling the mesh as one would be wrong half the time and useless otherwise.
  mesh.frustumCulled = false;
  return mesh;
}

/** Instances split into map squares, so only nearby ones are drawn. */
function scattered(group: THREE.Group, geometry: THREE.BufferGeometry, spots: number[][], material: THREE.Material, y: (x: number, z: number) => number, range: number, list: Chunk[], from = 0, size = 200) {
  const cells = new Map<string, number[][]>();
  for (const s of spots) {
    const k = `${Math.floor(s[0] / size)},${Math.floor(s[1] / size)}`;
    cells.set(k, [...(cells.get(k) ?? []), s]);
  }
  for (const [k, l] of cells) {
    const [i, j] = k.split(',').map(Number);
    const mesh = place(geometry, l, material, y);
    mesh.computeBoundingSphere();
    mesh.frustumCulled = true;
    list.push({ x: (i + 0.5) * size, z: (j + 0.5) * size, range, from, mesh });
    group.add(mesh);
  }
}
interface Chunk { x: number; z: number; range: number; from: number; mesh: THREE.Object3D; /** Seen only where plants have no leaves any more. */ leaves?: boolean }

/** Side of a square of fences, and how far they are drawn. */
const FENCED = 100, SEEN_FENCE = 420;
/** Side of a square in which fences look alike. */
const ALIKE = 80;
/** The folded steel beam of a crash barrier, from its lower edge up: how far it stands out towards the traffic, and metres from its middle. */
const BEAM = [[0.012, -0.155], [0.083, -0.115], [0.083, -0.062], [0, -0.022], [0, 0.022], [0.083, 0.062], [0.083, 0.115], [0.012, 0.155]], BEAM_AT = 0.6, SINKS = 8;

/** Along a retaining wall a fence stands on top of it, whichever side of the cut its line happens to fall on; on a slope its foot is halfway between the two sides. (nx, nz) points across the fence. */
export function footOf(terrain: Terrain, x: number, z: number, nx: number, nz: number) {
  const a = terrain.ground(x + nx * 0.6, z + nz * 0.6), b = terrain.ground(x - nx * 0.6, z - nz * 0.6), y = terrain.ground(x, z);
  return Math.abs(a - b) > 0.5 && Math.abs(y - (a + b) / 2) > 0.35 * Math.abs(a - b) ? Math.max(a, b) : y;
}
/** Where a fence stands: its height at share t of its piece i. A post at a corner looks across the corner, since at the outer corner of a wall both sides of either piece are off it already. */
export function standsAt(terrain: Terrain, p: readonly (readonly number[])[]) {
  const across = p.slice(1).map(([x, z], k) => { const [u, v] = p[k], l = Math.hypot(x - u, z - v) || 1; return [(z - v) / l, (u - x) / l]; });
  const at = across.map((n, k) => { const o = across[k - 1] ?? n, x = n[0] + o[0], z = n[1] + o[1], l = Math.hypot(x, z); return l < 0.2 ? n : [x / l, z / l]; }).concat(across.slice(-1));
  return (i: number, t: number) => { const [ax, az] = p[i - 1], [bx, bz] = p[i], [nx, nz] = t <= 0 ? at[i - 1] : t >= 1 ? at[i] : across[i - 1]; return footOf(terrain, ax + (bx - ax) * t, az + (bz - az) * t, nx, nz); };
}

export class Props {
  readonly group = new THREE.Group();
  /** Fences, made where the viewer is. */
  readonly fences = new Nearby(SEEN_FENCE, SEEN_FENCE + 80, SEEN_FENCE + 180);
  readonly time = pooled('time of props', () => ({ value: 0 }));
  signals!: Signals; private plates?: { value: number };
  private chunks: Chunk[] = [];
  /** How far hedges have leaves, m; set by the game. */
  leaves = 240;

  private bulbs = pooled('bulbs', () => named(new THREE.MeshStandardMaterial({ color: '#e8eaea', emissive: '#ffd9a0', emissiveIntensity: 0, roughness: 0.3 }), 'plain', { moves: true }));

  /** `own` is what the area has by hand, and its patches of rubber ground. */
  constructor(world: World, terrain: Terrain, noise: THREE.Texture, private stone: THREE.Material, own: { things?: () => Iterable<Thing>; patches?: [number, number][] } = {}, later?: Later) { begin(this.raise(world, terrain, noise, own), later); }
  private *raise(world: World, terrain: Terrain, noise: THREE.Texture, own: { things?: () => Iterable<Thing>; patches?: [number, number][] }): Parts {
    settle(world, terrain);
    const mat = propMaterial(), glass = pooled('shelter glass', () => named(new THREE.MeshPhysicalMaterial({ color: '#a8c4c0', roughness: 0.04, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }), 'glass'));
    const y = (x: number, z: number) => terrain.deck(x, z) ?? terrain.ground(x, z);
    const kindOf = (k: number) => (world.lamps as number[][]).filter((l) => (l[3] ?? 0) === k), lamps = kindOf(0), tall = kindOf(1), low = kindOf(2);
    yield; scattered(this.group, lamp(), lamps, mat, y, 75, this.chunks, 0, 50);
    yield; scattered(this.group, farLamp(), lamps, mat, y, 700, this.chunks, 75, 50);
    yield; scattered(this.group, lens(), lamps, this.bulbs, y, 700, this.chunks);
    for (const [spots, post, light, far] of [[tall, tallLamp, tallLens, 800], [low, bollard, bollardLens, 200]] as const) if (spots.length) { scattered(this.group, post(), spots, mat, y, far, this.chunks, 0, 60); scattered(this.group, light(), spots, this.bulbs, y, far, this.chunks); }
    yield; const hung = hang(world, terrain), head = new Map(hung.map((h) => [`${h.x},${h.z}`, h.y])), at = (x: number, z: number) => head.get(`${x},${z}`)!, spots = hung.map((h) => [h.x, h.z, h.a]);
    yield; scattered(this.group, hanging(), spots, mat, at, 260, this.chunks, 0, 100); scattered(this.group, bowl(), spots, this.bulbs, at, 700, this.chunks); scattered(this.group, mast(), hung.flatMap((h) => h.poles.map((p) => [...p, h.a])), mat, y, 500, this.chunks, 0, 100);
    // The wires sag towards the lamp; each is one thin mesh for a square of the map.
    yield; const strung = thinMeshes(() => freshProp(true), 'props'), wires = new Map<string, THREE.BufferGeometry[]>(); for (const h of hung) { const k = `${Math.floor(h.x / 100)},${Math.floor(h.z / 100)}`, l = wires.get(k) ?? []; wires.set(k, l); for (const [ex, ey, ez] of h.ends) l.push(wire([0, 0.25, 0.5, 0.75, 1].map((s) => [h.x + (ex - h.x) * s, h.y + (ey - h.y) * s - 0.12 * Math.sin(s * Math.PI), h.z + (ez - h.z) * s]), 0.010, painted('#33383a'))); }
    yield; for (const [k, l] of wires) { const [i, j] = k.split(',').map(Number), mesh = strung(join(l)); mesh.castShadow = false; this.group.add(mesh); this.chunks.push({ x: (i + 0.5) * 100, z: (j + 0.5) * 100, range: 420, from: 0, mesh }); }
    yield; scattered(this.group, panes(), world.shelters, glass, y, 300, this.chunks);
    yield; scattered(this.group, marks(), world.shelters, mat, y, 60, this.chunks, 0, 60);
    yield; scattered(this.group, bench(), world.benches, mat, y, 130, this.chunks, 0, 60);
    yield; scattered(this.group, bin(), world.bins, mat, y, 150, this.chunks, 0, 60);
    yield; scattered(this.group, shelter(), world.shelters, mat, y, 130, this.chunks, 0, 60);
    yield; scattered(this.group, farShelter(), world.shelters, mat, y, 700, this.chunks, 130, 60);
    yield; this.signals = new Signals(world, terrain, propMaterial(true)); this.group.add(this.signals.group);
    yield; const signs = poles(world, terrain, this.signals.solid), flat = plates(signs, y, 100); this.plates = flat.material.userData.night;
    yield; scattered(this.group, pole(), signs.map((p) => [p.x, p.z, p.plates[0].a]), mat, y, 260, this.chunks, 0, 100);
    for (const q of flat.squares) { const mesh = new THREE.Mesh(q.geometry, flat.material); mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh); this.chunks.push({ x: q.x, z: q.z, range: 260, from: 0, mesh }); }
    yield; if (world.rails?.length) { const iron = propMaterial(true); for (const q of railPieces(world, terrain)) { const mesh = q.thin ? strung(q.geometry) : new THREE.Mesh(q.geometry, iron); mesh.position.set(q.x, 0, q.z); mesh.receiveShadow = true; this.group.add(mesh); this.chunks.push({ x: q.x, z: q.z, range: q.range, from: 0, mesh }); } }
    yield; const solid = [...(world.rails?.length ? overhead(world, terrain).flatMap((h) => h.poles.map((p) => [...p, 0.14])) : []), ...signs.map((p) => [p.x, p.z, 0.05]), ...this.signals.solid, ...hung.flatMap((h) => h.poles.map((p) => [...p, 0.1]))];
    yield; if (world.roofs?.length) { const stuff = propMaterial(true), { pieces, solid: posts } = openRoofs(world, terrain); solid.push(...posts); for (const q of pieces) { const mesh = new THREE.Mesh(q.geometry, stuff); mesh.position.set(q.x, 0, q.z); mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh); this.chunks.push({ x: q.x, z: q.z, range: 900, from: 0, mesh }); } }
    yield; const patches = playthings(terrain, own.patches); for (const k of patches) { scattered(this.group, k.geometry, k.spots, mat, y, 260, this.chunks, 0, 100); solid.push(...k.solid); }
    yield; const made: Thing[] = []; for (const k of own.things?.() ?? []) { const spots = k.spots.filter(([x, z]) => terrain.holds(x, z)); if (spots.length) made.push(spots.length === k.spots.length ? k : { ...k, spots }); yield; }
    const beach = [...made, ...furnish(world, terrain, patches.flatMap((k) => k.spots))]; for (const k of beach) { scattered(this.group, k.geometry, k.spots, mat, y, k.range, this.chunks, 0, 100); solid.push(...k.solid); }
    // Bins, benches and shelters stop people too.
    const line = ([x, z, a]: number[], u0: number, v0: number, u1: number, v1: number) => { const s = Math.sin(a), c = Math.cos(a); return [x + c * u0 + s * v0, z - s * u0 + c * v0, x + c * u1 + s * v1, z - s * u1 + c * v1]; };
    for (const [x, z] of world.bins) solid.push([x, z, 0.2]);
    yield; plant(world, solid, [...beach.flatMap((k) => k.lines), ...world.benches.map((b) => line(b, -0.9, -0.1, 0.9, -0.1)), ...world.shelters.flatMap((b) => [line(b, -1.95, -0.72, 1.95, -0.72), line(b, -1.95, -0.72, -1.95, 0.55), line(b, 1.95, -0.72, 1.95, 0.55)])]);
    yield* this.barriers(world, terrain, noise);
    if (areaOf(world) === 'lauttasaari') this.piers(world, terrain, mat); // those of the islands are in north/jetties.ts
    yield; yield* this.boats(world, terrain, propMaterial(false, this.time));
  }

  /** Street lamps, 0 to 1. */
  light(on: number) { this.bulbs.emissiveIntensity = on * 7; this.signals.night = on; if (this.plates) this.plates.value = on; }

  update(x: number, z: number) {
    for (const c of this.chunks) { const d = Math.hypot(c.x - x, c.z - z); c.mesh.visible = d < c.range && d >= (c.leaves ? this.leaves - 70 : c.from); }
  }

  private *barriers(world: World, terrain: Terrain, noise: THREE.Texture): Parts {
    const solid = { wall: [] as number[], render: [] as number[], brick: [] as number[], cope: [] as number[] }, steel = propMaterial(true), woven = wireMaterial(), leafy = pooled('hedge from afar', () => speckled('#3a4c22', noise, 1.3)), slight = thinMeshes(() => freshProp(true), 'props');
    // Every square keeps its own middle as origin, so that the finest wear has numbers fine enough.
    interface Square { x: number; z: number; stuff: Map<Stuff, Pile>; /** Fences of thin bars, and how far each corner is from the middle of its bar. */ bars: Map<Stuff, { p: Pile; thin: Pile }>; mesh: number[]; along: number[]; /** What a hedge is where its leaves are no longer drawn. */ hedge: number[] }
    const empty = (i: number, j: number): Square => ({ x: (i + 0.5) * FENCED, z: (j + 0.5) * FENCED, stuff: new Map(), bars: new Map(), mesh: [], along: [], hedge: [] });
    /** Pieces of fence by square; each square is made when the viewer comes near. Hedges are seen from far off and are made at once. */
    const pieces = new Map<string, ((q: Square) => void)[]>(), hedges = new Map<string, Square>();
    const of = (q: Square, m: Stuff) => { let l = q.stuff.get(m); if (!l) q.stuff.set(m, (l = new Pile())); return l.open(); };
    const GREY = painted('#4a5054', 0.5), BLACK = painted('#1d2123', 0.45), GREEN = painted('#2c4436', 0.5), BOARD = ['#d9d5c8', '#7b5b41', '#8f8a80', areaOf(world) === 'lauttasaari' ? '#a2372b' : '#4a3a30'].map((c) => wood(c, 2)), homes = world.buildings.filter((b) => b.u === 'house').map((b) => b.p[0]);
    for (const [nth, b] of world.barriers.entries()) {
      if (!(nth & 15)) yield;
      if (b.k === 'gate') continue; // see gates.ts
      // What a fence looks like hangs on where it stands, so that one more wall elsewhere does not repaint them all. Round a garden each has a look of its own; others share it with those nearby, as on both sides of a ramp.
      const garden = b.k === 'fence' && (b.h ?? 1.2) < 1.8 && homes.some(([x, z]) => b.p.some(([u, v]) => Math.hypot(u - x, v - z) < 22));
      const index = garden ? Math.abs(Math.round(b.p[0][0] * 7) * 31 + Math.round(b.p[0][1] * 7) * 17) : (Math.imul(Math.floor(b.p[0][0] / ALIKE), 73856093) ^ Math.imul(Math.floor(b.p[0][1] / ALIKE), 19349663)) >>> 7;
      if (b.k === 'wall') { if (b.m !== 'stone') masonry(solid[b.m === 'render' || b.m === 'brick' ? b.m : 'wall'], b.p, Math.min(2.5, b.h ?? 0.7), terrain, 0.16, b.m ? solid.cope : undefined); continue; } // those of stone: see north/stonework.ts
      const kind = b.k === 'fence' ? ((b.h ?? 1.2) >= 1.8 ? 'mesh' : garden ? (index % 5 < 3 ? 'boards' : 'bars') : index % 4 === 0 ? 'mesh' : 'bars') : b.k, coat = [GREY, BLACK, GREEN, ZINC][index % 4], board = BOARD[Math.floor(index / 5) % 4]; let gone = 0;
      const whole = b.p.reduce((s, p, k) => (k ? s + Math.hypot(p[0] - b.p[k - 1][0], p[1] - b.p[k - 1][1]) : 0), 0);
      const sinks = b.m === 'beam' && whole > 3 * SINKS ? [b.p[0], b.p[b.p.length - 1]].map((e) => terrain.deck(e[0], e[1]) == null && !world.barriers.some((o) => o !== b && o.k !== 'hedge' && [o.p[0], o.p[o.p.length - 1]].some((f) => Math.hypot(f[0] - e[0], f[1] - e[1]) < 3))) : [false, false];
      // Towards the side with the nearer traffic.
      let near = 0; if (b.m === 'beam') b.p.forEach(([bx, bz], k) => { if (!k) return; const [ax, az] = b.p[k - 1], l = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / l, nz = (bx - ax) / l; for (const e of [0.6, 1.2, 2, 3, 4.5]) for (const side of [1, -1]) if ([1, 16].includes(terrain.surface((ax + bx) / 2 + nx * e * side, (az + bz) / 2 + nz * e * side))) near += side * l / e; });
      const faces = near < 0 ? -1 : 1;
      const foot = standsAt(terrain, b.p);
      for (let i = 1; i < b.p.length; i++) {
        const [ax, az] = b.p[i - 1], [bx, bz] = b.p[i], len = Math.hypot(bx - ax, bz - az), step = kind === 'hedge' ? 3 : 2.4, n = Math.max(1, Math.round(len / step));
        for (let s = 0; s < n; s++) {
          const a0 = gone, a1 = gone + len / n; gone = a1;
          const I = Math.floor((ax + ((bx - ax) * s) / n) / FENCED), J = Math.floor((az + ((bz - az) * s) / n) / FENCED), key = `${I},${J}`, piece = (mid: Square) => {
          const at = (t: number) => { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; const y = foot(i, t); return [x - mid.x, y, z - mid.z]; };
          const p = at(s / n), q = at((s + 1) / n), far = Math.hypot(q[0] - p[0], q[2] - p[2]), u = [(q[0] - p[0]) / (far || 1), (q[2] - p[2]) / (far || 1)], between = (t: number) => p.map((v, d) => v + (q[d] - v) * t), last = i === b.p.length - 1 && s === n - 1;
          const stand = (o: Stuff, h: number, r: number) => { for (const e of last ? [p, q] : [p]) { post(of(mid, o), [e[0], e[1] - 0.2, e[2]], h + 0.2, r); block(of(mid, o), [e[0], e[1] + h, e[2]], u, r * 1.25, r * 1.25, 0, 0.012); } };
          if (b.m === 'beam') {
            // Its ends run down into the ground, unless another one or a bridge goes on there.
            const low = (g: number) => Math.min(1, (sinks[0] ? g : SINKS) / SINKS, (sinks[1] ? whole - g : SINKS) / SINKS), rise = (e: number[], g: number) => e[1] - 0.12 * (1 - low(g)) + BEAM_AT * low(g), o = of(mid, ZINC), ya = rise(p, a0), yb = rise(q, a1), out = [-u[1] * faces, u[0] * faces];
            for (const [e, g] of last ? [[p, a0], [q, a1]] as const : [[p, a0]] as const) if (low(g) > 0.3) block(o, [e[0] - out[0] * 0.05, e[1] - 0.2, e[2] - out[1] * 0.05], u, 0.035, 0.05, 0, 0.2 + rise(e, g) - e[1] + 0.13);
            for (let k = 1; k < BEAM.length; k++) { const [d, h] = BEAM[k - 1], [f, j] = BEAM[k], v = (e: number[], y: number, w: number, up: number) => [e[0] + out[0] * w, y + up, e[2] + out[1] * w], A = v(p, ya, d, h), B = v(q, yb, d, h), C = v(q, yb, f, j), D = v(p, ya, f, j); o.push(...A, ...B, ...C, ...A, ...C, ...D); }
          } else if (kind === 'hedge') slab(mid.hedge, p, q, Math.min(2, b.h ?? 1.1) * 0.9, 0.3);
          else if (kind === 'rail') { stand(ZINC, 1, 0.03); bar(of(mid, ZINC), p, q, 0.98, 0.024); bar(of(mid, ZINC), p, q, 0.5, 0.016); }
          else if (kind === 'bars') {
            const h = Math.min(2, b.h ?? 1.2), many = Math.max(2, Math.round(far / 0.13)); let m = mid.bars.get(coat); if (!m) mid.bars.set(coat, (m = { p: new Pile(), thin: new Pile() }));
            const o = m.p.open(), thin = m.thin.open(), up = (e: number[], y: number) => [e[0], e[1] + y, e[2]], stake = (e: number[], y: number, tall: number, r: number) => { const from = o.length, foot = up(e, y); post(o, foot, tall, r); axes(o, thin, from, foot, up(foot, tall)); }, level = (y: number, r: number) => { const from = o.length; bar(o, p, q, y, r); axes(o, thin, from, up(p, y), up(q, y)); };
            for (const e of last ? [p, q] : [p]) { stake(e, -0.2, h + 0.24, 0.03); block(of(mid, coat), up(e, h + 0.04), u, 0.0375, 0.0375, 0, 0.012); } level(h - 0.03, 0.02); level(h * 0.13, 0.016);
            for (let k = 1; k < many; k++) { const c = between(k / many); stake(c, h * 0.13, h * 0.87 - 0.03, 0.0075); }
          } else if (kind === 'mesh') {
            const h = Math.min(3, Math.max(1.2, b.h ?? 1.3)), c = index % 3 ? GREEN : ZINC; stand(c, h + 0.05, 0.028); for (const y of [0.35, h * 0.62, h - 0.1]) block(of(mid, BOLT), [p[0], p[1] + y, p[2]], u, 0.05, 0.036, 0, 0.03);
            const g = mid.mesh; g.push(p[0], p[1] + 0.05, p[2], q[0], q[1] + 0.05, q[2], q[0], q[1] + h, q[2], p[0], p[1] + 0.05, p[2], q[0], q[1] + h, q[2], p[0], p[1] + h, p[2]); mid.along.push(a0, 0, a1, 0, a1, h - 0.05, a0, 0, a1, h - 0.05, a0, h - 0.05);
          } else {
            // Boards nailed on two rails, none quite like the next.
            const h = Math.min(1.5, b.h ?? 1.1), many = Math.max(2, Math.round(far / 0.125)); stand(board, h - 0.06, 0.045); const o = of(mid, board); for (const y of [0.24, h - 0.28]) block(o, [p[0], p[1] + y, p[2]], u, far, 0.022, 0, 0.07, q[1] - p[1], 0);
            for (let k = 0; k < many; k++) { const c = between((k + 0.5) / many), v = Math.sin(k * 7.3 + index * 3.1 + s * 1.7); block(o, [c[0] + -u[1] * 0.034, c[1] + 0.05, c[2] + u[0] * 0.034], [u[0], u[1]], 0.046, 0.010, 0, h - 0.05 + 0.012 * v); }
          }
          };
          if (kind === 'hedge') { let q = hedges.get(key); if (!q) hedges.set(key, (q = empty(I, J))); piece(q); } else { const l = pieces.get(key); if (l) l.push(piece); else pieces.set(key, [piece]); }
        }
      }
    }
    const add = (mesh: THREE.Mesh, q?: { x: number; z: number }) => { mesh.castShadow = mesh.receiveShadow = true; if (q) mesh.position.set(q.x, 0, q.z); this.group.add(mesh); return mesh; };
    const flat = (p: number[] | Float32Array, kind = 0) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); if (kind) g.setAttribute('aClass', new THREE.BufferAttribute(new Float32Array(p.length / 3).fill(kind), 1)); return g; };
    for (const [key, l] of pieces) {
      const [i, j] = key.split(',').map(Number), { x, z } = empty(i, j), holder = new THREE.Group(); this.group.add(holder); this.chunks.push({ x, z, range: SEEN_FENCE, from: 0, mesh: holder });
      this.fences.square(x, z, holder, function* () {
        const q = empty(i, j), all = new THREE.Group(), put = (mesh: THREE.Mesh) => { mesh.castShadow = mesh.receiveShadow = true; mesh.position.set(x, 0, z); all.add(mesh); return mesh; }; for (const [n, make] of l.entries()) { make(q); if (n % 4 === 3) yield; } yield;
        if (q.stuff.size) put(new THREE.Mesh(join([...q.stuff].map(([m, p]) => dress(flat(p.all()), m))), steel)); yield;
        if (q.bars.size) put(slight(join([...q.bars].map(([m, { p, thin }]) => dress(flat(p.all()), m).setAttribute('aThin', new THREE.BufferAttribute(thin.all(), 3)))))); yield;
        if (q.mesh.length) { const g = flat(q.mesh); g.setAttribute('uv', new THREE.Float32BufferAttribute(q.along, 2)); const o = put(new THREE.Mesh(g, woven)); o.castShadow = false; o.layers.set(THIN); }
        return all;
      });
    }
    for (const q of hedges.values()) { const mesh = add(new THREE.Mesh(flat(q.hedge), leafy), q); mesh.castShadow = false; this.chunks.push({ x: q.x, z: q.z, range: 1500, from: 0, mesh, leaves: true }); }
    for (const [list, kind] of [[solid.wall, 12], [solid.render, 19], [solid.brick, 20], [solid.cope, 12]] as const) if (list.length) add(new THREE.Mesh(flat(list, kind), this.stone));
  }

  private piers(world: World, terrain: Terrain, mat: THREE.Material) {
    const p: number[] = [], piles: number[][] = [], beams: number[] = [];
    const top = 0.75, bottom = -0.4, sea = (x: number, z: number) => terrain.surface(x, z) === WATER;
    for (const ring of world.piers) {
      const c = ring.map(([x, z]) => new THREE.Vector2(x, z));
      if (THREE.ShapeUtils.isClockWise(c)) c.reverse();
      for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(c, [])) p.push(c[a].x, top, c[a].y, c[d].x, top, c[d].y, c[b].x, top, c[b].y);
      c.forEach((a, i) => {
        const b = c[(i + 1) % c.length];
        p.push(a.x, top, a.y, b.x, top, b.y, b.x, bottom, b.y, a.x, top, a.y, b.x, bottom, b.y, a.x, bottom, a.y);
        // Piles outside the edge every few metres, and a low kerb of timber along it.
        const len = a.distanceTo(b), dx = (b.x - a.x) / (len || 1), dz = (b.y - a.y) / (len || 1), out = [dz * 0.16, -dx * 0.16]; if (len < 2.5) return;
        if (sea(a.x + dx * len * 0.5 + dz * 1.2, a.y + dz * len * 0.5 - dx * 1.2)) block(beams, [a.x - dz * 0.07 + dx * 0.05, top + 0.035, a.y + dx * 0.07 + dz * 0.05], [dx, dz], len - 0.1, 0.05, 0, 0.09, 0, 0);
        for (let s = 0.6, n = Math.max(1, Math.round((len - 1.2) / 5)), k = 0; k <= n; k++) { const x = a.x + dx * (s + ((len - 1.2) * k) / n) + out[0], z = a.y + dz * (s + ((len - 1.2) * k) / n) + out[1]; if (sea(x, z) && sea(x + dz * 0.8, z - dx * 0.8) && piles.every(([u, v]) => Math.hypot(u - x, v - z) > 1.6)) piles.push([x, z, x * 3 + z]); }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    g.setAttribute('aClass', new THREE.BufferAttribute(new Float32Array(p.length / 3).fill(15), 1));
    const mesh = new THREE.Mesh(g, this.stone);
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
    const kerb = new THREE.BufferGeometry(); kerb.setAttribute('position', new THREE.Float32BufferAttribute(beams, 3)); kerb.computeVertexNormals(); const line = new THREE.Mesh(dress(kerb, ['#7d6a53', 0.85, 0, 0]), propMaterial(true)); line.castShadow = line.receiveShadow = true; this.group.add(line);
    // Wet and weedy at the waterline, with a cap and a ring to tie up to.
    const wet: Stuff = ['#5b4a38', 0.85, 0, 6]; scattered(this.group, join([turned([[0.115, -1.5], [0.112, 0.35], [0.108, 1.02], [0.09, 1.05]], wet, 0, 0, 14), turned([[0.118, 1.0], [0.120, 1.05], [0.06, 1.10], [0.001, 1.115]], ZINC, 0, 0, 14), dress(new THREE.TorusGeometry(0.05, 0.009, 6, 14).translate(0, 0.70, 0.125), ZINC)]), piles, mat, () => 0, 260, this.chunks, 0, 100);
  }

  /** Boats moored side by side along the longer piers, and a few big motor yachts lying alongside. */
  private *boats(world: World, terrain: Terrain, mat: THREE.Material): Parts {
    const scaled = (g: THREE.BufferGeometry, k: number) => g.scale(k, k, k);
    // How each is made, half its length, half its width, and how common it is.
    const MAKES: { make: (fine: boolean) => THREE.BufferGeometry; long: number; wide: number; share: number }[] = [
      ...([['#23395b', '#27486f', 1, 3], ['#6d2323', '#5a2a2c', 0.84, 3], ['#2f4a3b', '#d3cbb6', 1.14, 2], ['#1d2226', '#3a4046', 0.92, 2]] as const).map(([trim, cover, k, share]) => ({ make: (fine: boolean) => scaled(boat(true, trim, cover, fine), k), long: 4.1 * k, wide: 1.28 * k, share })),
      ...([['#7d2a2a', '#6b4a36', 1, 2], ['#1f3f66', '#33475c', 0.9, 2]] as const).map(([trim, cover, k, share]) => ({ make: (fine: boolean) => scaled(boat(false, trim, cover, fine), k), long: 3.3 * k, wide: 1.16 * k, share })),
      ...(['#e4e3dc', '#5f7f5a', '#8a5a34'] as const).map((c) => ({ make: (fine: boolean) => moor(skiff(c, { moored: true, fine })), long: 2.35, wide: 0.9, share: 2 })),
      { make: (fine) => moor(rib('#3a3f43', { moored: true, fine })), long: 2.95, wide: 1.25, share: 1 },
      ...(['#eceeec', '#22384f'] as const).map((c) => ({ make: (fine: boolean) => moor(cruiser(c, { moored: true, fine })), long: 4.4, wide: 1.5, share: 2 })),
    ], BIG = ['#eef0ee', '#23303d'].map((c) => (fine: boolean) => moor(grand(c, { moored: true, fine })));
    const wheel = MAKES.flatMap((m, k) => Array.from({ length: m.share }, () => k)), kinds: number[][][] = MAKES.map(() => []), big: number[][][] = BIG.map(() => []);
    const decks = world.piers.map((ring) => ({ ring, x0: Math.min(...ring.map((p) => p[0])), x1: Math.max(...ring.map((p) => p[0])), z0: Math.min(...ring.map((p) => p[1])), z1: Math.max(...ring.map((p) => p[1])) }));
    const water = (u: number, v: number) => terrain.surface(u, v) === WATER && !decks.some((q) => u > q.x0 && u < q.x1 && v > q.z0 && v < q.z1 && inRing(u, v, q.ring));
    /** Where boats lie already: middle, direction of the bow, half length and half width. */
    const taken: number[][] = [], inside = (u: number, v: number, [x, z, sx, sz, l, w]: number[], room: number) => Math.abs((u - x) * sx + (v - z) * sz) < l + room && Math.abs((u - x) * sz - (v - z) * sx) < w + room;
    /** Whether a boat fits: water all round it, no pier under it and no other boat. */
    const fits = (x: number, z: number, sx: number, sz: number, l: number, w: number) => {
      const n = Math.ceil(l / 1.1), points: number[][] = []; for (let i = -n; i <= n; i++) for (const c of [-1, 0, 1]) points.push([x + sx * l * (i / n) + sz * w * c, z + sz * l * (i / n) - sx * w * c]);
      const near = taken.filter((q) => Math.hypot(q[0] - x, q[1] - z) < l + q[4] + 3);
      return points.every(([u, v]) => water(u, v) && !near.some((q) => inside(u, v, q, 0.45))) && !near.some((q) => [-1, 0, 1].some((i) => [-1, 1].some((c) => inside(q[0] + q[2] * q[4] * i + q[3] * q[5] * c, q[1] + q[3] * q[4] * i - q[2] * q[5] * c, [x, z, sx, sz, l, w], 0.45))));
    };
    const sides = world.piers.flatMap((ring) => ring.map(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length], len = Math.hypot(bx - ax, bz - az); return { ax, az, len, dx: (bx - ax) / len, dz: (bz - az) / len }; }));
    // The big ones first: along the outer end of long piers, with open water beside them, far from each other.
    for (const { ax, az, len, dx, dz } of sides.filter((q) => q.len > 40)) for (const [s, side] of [[len - 14, 1], [len - 14, -1], [14, 1], [14, -1]]) {
      const off = 3.5, x = ax + dx * s + dz * side * off, z = az + dz * s - dx * side * off, out = 14;
      if (taken.length >= 5 || taken.some((q) => Math.hypot(q[0] - x, q[1] - z) < 350) || !fits(x, z, dx, dz, 10.9, 2.8) || !fits(x + dz * side * out, z - dx * side * out, dx, dz, 14, 8)) continue;
      big[taken.length % BIG.length].push([x, z, Math.atan2(dx, dz)]); taken.push([x, z, dx, dz, 10.9, 2.8]);
    }
    for (const { ax, az, len, dx, dz } of sides) {
      yield;
      if (len < 24) continue;
      for (let s = 3; s < len - 2.5; s += 3.9) for (const side of [-1, 1]) {
        const r = Math.abs(Math.sin((ax + dx * s) * 3.1 + (az + dz * s) * 7.7 + side)); if (r < 0.26) continue; // an empty berth
        const k = wheel[Math.floor(r * 7919) % wheel.length], { long, wide } = MAKES[k], x = ax + dx * s + dz * side * (long + 0.5), z = az + dz * s - dx * side * (long + 0.5);
        if (!fits(x, z, -dz * side, dx * side, long, wide)) continue;
        taken.push([x, z, -dz * side, dx * side, long, wide]); kinds[k].push([x, z, Math.atan2(-dz * side, dx * side) + 0.04 * Math.sin(x * 9 + z)]);
      }
    }
    for (const [k, spots] of kinds.entries()) { yield; if (!spots.length) continue; for (const [fine, range, from] of [[true, 95, 0], [false, 1200, 95]] as const) { yield; const boat = MAKES[k].make(fine); yield; scattered(this.group, boat, spots, mat, () => 0.05, range, this.chunks, from, 60); } }
    for (const [k, spots] of big.entries()) { yield; if (!spots.length) continue; for (const [fine, range, from] of [[true, 220, 0], [false, 1800, 220]] as const) { yield; const boat = BIG[k](fine); yield; scattered(this.group, boat, spots, mat, () => 0.05, range, this.chunks, from, 60); } }
  }
}

/** The heading from a shelter to the track if a tram stops right in front of it. */
export function besideTram(world: Pick<World, 'rails'>, x: number, z: number): number | null {
  let best = 5, to: number | null = null;
  for (const r of world.rails ?? []) { let at = 0; for (let i = 1; i < r.p.length; i++) { const [ax, az] = r.p[i - 1], ux = r.p[i][0] - ax, uz = r.p[i][1] - az, l = Math.hypot(ux, uz) || 1, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (l * l))), dx = ax + ux * k - x, dz = az + uz * k - z, d = Math.hypot(dx, dz); if (d < best && r.s.some(([s]) => Math.abs(s - at - l * k) < 45)) { best = d; to = Math.atan2(dx, dz); } at += l; } }
  return to;
}
/** Where a shelter may slide to, metres towards the kerb and along it, the nearest first. */
const SLIDES = Array.from({ length: 41 * 41 }, (_, k): [number, number] => [(k % 41 - 20) * 0.25, (Math.floor(k / 41) - 20) * 0.25]).filter(([a, b]) => a || b).sort((p, q) => Math.hypot(p[0], p[1] * 1.5) - (p[0] > 0 ? 0.3 : 0) - Math.hypot(q[0], q[1] * 1.5) + (q[0] > 0 ? 0.3 : 0));
/** Puts right what the map has in impossible places: lamps and bins in the roadway, in houses or in the sea, and shelters with their back to the street. */
const SETTLED = new WeakSet<object>();
/** Its lamps, bins and benches stand where they should already. */
export const settledAs = (world: World) => void SETTLED.add(world);
export function settle(world: World, t: Terrain) {
  if (SETTLED.has(world)) return;
  const raised = (x: number, z: number) => t.parks.some((p) => p.park.own && p.covers(x, z)), bad = (x: number, z: number) => { const c = t.surface(x, z); return !raised(x, z) && t.deck(x, z) == null && (c >= SOLID || c === 1 || c === 16); };
  const ways = world.edges.filter((e) => e.d == null && !e.t).map((e) => ({ p: e.p, k: e.k, soft: ['cycleway', 'path', 'footway', 'pedestrian', 'track'].includes(e.k), w: e.w, x0: Math.min(...e.p.map((q) => q[0])) - 5, x1: Math.max(...e.p.map((q) => q[0])) + 5, z0: Math.min(...e.p.map((q) => q[1])) - 5, z1: Math.max(...e.p.map((q) => q[1])) + 5 }));
  const rail = railsNear(world), lane = lanesNear(world), cycled = lanesNear(world, true);
  /** Is a lamp here in the way of a tram, a car or a cyclist in their lanes, or someone who follows the middle of a street or path? */
  const blocks = (x: number, z: number) => rail(x, z, TRAM_ROOM) || lane(x, z) || cycled(x, z) || ways.some((e) => { if (x < e.x0 || x > e.x1 || z < e.z0 || z > e.z1) return false; const near = e.soft ? Math.min(2, e.w * 0.28) + 0.55 : e.k === 'service' ? 1.7 : 2.6; for (let i = 1; i < e.p.length; i++) { const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], ux = bx - ax, uz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))); if (Math.hypot(x - ax - ux * k, z - az - uz * k) < near) return true; } return false; });
  /** Inside a house? A lamp on a low deck of a car park stands right. */
  const behind = (x: number, z: number) => t.surface(x, z) >= SOLID && world.buildings.some((b) => b.h > 6 && inRing(x, z, b.p));
  // To the nearest place beside the way; in a yard that is asphalt all over, to asphalt that nobody drives on, or it is left out. An island in the middle of a street keeps its lamps.
  for (let i = world.lamps.length - 1; i >= 0; i--) {
    const s = world.lamps[i], [x, z] = s, inside = behind(x, z); if (t.deck(x, z) != null || raised(x, z) || (!inside && !blocks(x, z))) continue;
    const move = (far: number, free: (u: number, v: number) => boolean) => { for (let r = 0.4; r < far; r += 0.4) for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r; if (free(u, v)) { s[0] = u; s[1] = v; return true; } } return false; };
    const round = (u: number, v: number, r: number, f: (u: number, v: number) => boolean) => [0, 1, 2, 3, 4, 5, 6, 7].every((k) => f(u + Math.cos(k * 0.785) * r, v + Math.sin(k * 0.785) * r)), beside = (u: number, v: number) => !bad(u, v) && t.surface(u, v) !== 12;
    // Just behind a wall its head would stick out of the house; deep inside nobody sees it.
    if (inside) { move(5, (u, v) => beside(u, v) && !blocks(u, v)); continue; }
    // With an arm's length to spare if there is room for that.
    if (move(5, (u, v) => beside(u, v) && !blocks(u, v) && round(u, v, 0.3, (p, q) => !blocks(p, q))) || move(9, (u, v) => beside(u, v) && !blocks(u, v))) continue;
    // On an island: away from its ends, or gone if it stands where someone drives or rides.
    if (!bad(x, z)) { if (!move(5, (u, v) => beside(u, v) && !lane(u, v) && !cycled(u, v) && round(u, v, 0.9, beside)) && (lane(x, z) || cycled(x, z))) world.lamps.splice(i, 1); continue; }
    if (!move(9, (u, v) => t.surface(u, v) < SOLID && !blocks(u, v))) world.lamps.splice(i, 1);
  }
  // Bins and benches stand beside the way, not on it: a step to the nearest free place, or gone.
  // Nor across the foot or the top of steps. A bench is 1.8 m long.
  const flights = [...t.laid, ...t.flights], onSteps = (x: number, z: number, room: number) => flights.some(({ a, b, w }) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, s = (x - a[0]) * ux + (z - a[1]) * uz; return s > -0.6 - room && s < l + 0.6 + room && Math.abs((z - a[1]) * ux - (x - a[0]) * uz) < w / 2 + room; });
  for (const list of [world.bins, world.benches] as number[][][]) for (let i = list.length - 1; i >= 0; i--) {
    const room = list === world.benches ? 0.75 : 0.25, s = list[i], [x, z] = s; if (t.deck(x, z) != null || (!blocks(x, z) && !onSteps(x, z, room))) continue;
    let found = false; for (let r = 0.3; r < 3.6 && !found; r += 0.3) for (let k = 0; k < 16 && !found; k++) { const a = (k / 16) * Math.PI * 2, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r; if (!bad(u, v) && !blocks(u, v) && !onSteps(u, v, room)) { s[0] = u; s[1] = v; found = true; } }
    if (!found) list.splice(i, 1);
  }
  for (const list of [world.lamps, world.bins] as number[][][]) for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i], [x, z] = s; if (!bad(x, z)) continue;
    let found = false; for (let r = 0.5; r < 3.6 && !found; r += 0.5) for (let k = 0; k < 16 && !found; k++) { const a = (k / 16) * Math.PI * 2, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r; if (!bad(u, v) && !blocks(u, v) && !bad(u + Math.cos(a) * 0.4, v + Math.sin(a) * 0.4)) { s[0] = u; s[1] = v; found = true; } }
    // In the middle of a wide yard a lamp may stay; not in a house or in the water.
    if (!found && t.surface(x, z) >= SOLID) list.splice(i, 1);
  }
  // Out of hedges and off fences and walls, to the side of the street if that is free. On bridges the posts belong at the railing.
  const fence = fences(world), good = (x: number, z: number, r: number) => !bad(x, z) && t.surface(x, z) !== 12 && !blocks(x, z) && !fence(x, z, r - 0.02);
  for (const [list, r] of [[world.lamps, 0.36], [world.bins, 0.4]] as [number[][], number][]) for (const s of list) {
    const f = t.deck(s[0], s[1]) == null && fence(s[0], s[1], r); if (!f) continue; const { x, z, d, need } = f, open = (k: number) => { for (let q = 1; q < 6; q += 0.5) { const c = t.surface(s[0] + x * k * q, s[1] + z * k * q); if (c > 0 && c < 6 || c === 13 || c === 16) return q; } return 9; };
    // Metres to go on this side of it, and across to the other.
    const ways = [[1, need - d], [-1, need + d]].sort((p, q) => open(p[0]) - open(q[0]));
    for (const [k, by] of ways) { const u = s[0] + x * k * by, v = s[1] + z * k * by; if (good(u, v, r)) { s[0] = u; s[1] = v; break; } }
  }
  // Whatever found no other place is left out rather than run down by a tram.
  for (const list of [world.lamps, world.bins, world.benches, world.shelters] as number[][][]) for (let i = list.length - 1; i >= 0; i--) if (rail(list[i][0], list[i][1], TRAM_ROOM)) list.splice(i, 1);
  // The arm reaches out over what is paved, not over the lawn behind.
  const paved = (s: number[], k: number) => [1, 2, 3].some((d) => { const c = t.surface(s[0] + Math.sin(s[2]) * d * k, s[1] + Math.cos(s[2]) * d * k); return c > 0 && c < 6 || c === 13 || c === 16; });
  for (const s of world.lamps) if (!paved(s as number[], 1) && paved(s as number[], -1)) s[2] += Math.PI;
  const road = (s: number[], k: number) => { for (let d = 1; d < 9; d += 0.5) { const c = t.surface(s[0] + Math.sin(s[2]) * d * k, s[1] + Math.cos(s[2]) * d * k); if (c === 1 || c === 16) return d; } return 99; };
  for (let i = world.shelters.length - 1; i >= 0; i--) { const s = world.shelters[i]; if (t.surface(s[0], s[1]) >= SOLID) world.shelters.splice(i, 1); else if (road(s, 1) === 99 && road(s, -1) < 99) s[2] += Math.PI; }
  // At a tram stop it opens towards the track, also where a street runs closer behind it.
  for (const s of world.shelters) { const to = besideTram(world, s[0], s[1]); if (to != null) s[2] = to; }
  // Nobody rides through its glass: every wall stays out of the ways, or the whole shelter slides: a short way first, and towards the kerb rather than along it.
  for (let i = world.shelters.length - 1; i >= 0; i--) {
    const s = world.shelters[i], c = Math.cos(s[2]), n = Math.sin(s[2]), trunk = (x: number, z: number) => world.trees.some((o) => o[2] !== 'bush' && Math.abs(o[0] - x) < 2.1 && Math.abs(o[1] - z) < 0.9);
    const free = (by: number, along: number) => { if ([-2.1, 0, 2.1].some((u) => rail(s[0] + c * (u + along) + n * (0.95 + by), s[1] - n * (u + along) + c * (0.95 + by), 1.5))) return false; for (let u = -1.95; u <= 1.96; u += 0.39) for (const v of [-0.72, 0, 0.55]) { if (v > -0.7 && Math.abs(u) < 1.9) continue; const x = s[0] + c * (u + along) + n * (v + by), z = s[1] - n * (u + along) + c * (v + by); if (blocks(x, z) || ((by || along) && (bad(x, z) || t.surface(x, z) === 12 || fence(x, z, 0.1)))) return false; } return !(by || along) || !trunk(s[0] + n * by + c * along, s[1] + c * by - n * along); };
    // On a wide street it may stand on the asphalt and yet outside every lane: then it moves back to the pavement, if there is room.
    const stands = free(0, 0), off = ![-1.95, 0, 1.95].some((u) => [-0.72, 0.55].some((v) => { const k = t.surface(s[0] + c * u + n * v, s[1] - n * u + c * v); return k === 1 || k === 16; }));
    if (stands && off) continue; const place = SLIDES.find(([by, along]) => free(by, along));
    if (place) { s[0] += n * place[0] + c * place[1]; s[1] += c * place[0] - n * place[1]; } else if (!stands) world.shelters.splice(i, 1);
  }
  // Bins at a stop stand beside the shelter, not in it or in front of the bench: at the end without the sign, or beyond the sign.
  for (const [x, z, a] of world.shelters) for (const b of world.bins) {
    const s = Math.sin(a), c = Math.cos(a), u = (b[0] - x) * c - (b[1] - z) * s, v = (b[0] - x) * s + (b[1] - z) * c; if (Math.abs(u) > 2.4 || v < -1.2 || v > 2.2) continue;
    for (const [e, f] of [[-2.55, -0.3], [-2.55, 0.4], [3.4, -0.3], [-3.2, -0.3], [2.6, -0.5]]) { const i = x + c * e + s * f, j = z - s * e + c * f; if (!bad(i, j) && t.surface(i, j) !== 12 && !fence(i, j, 0.3) && !world.bins.some((o) => o !== b && Math.hypot(o[0] - i, o[1] - j) < 0.7)) { b[0] = i; b[1] = j; break; } }
  }
}

/** A wall with a straight top: it clears the higher ground beside it, runs evenly along a slope, and reaches down to the lower side. */
function masonry(out: number[], line: [number, number][], height: number, terrain: Terrain, half = 0.16, cope?: number[]) {
  const at: { x: number; z: number; low: number; high: number }[] = [];
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], len = Math.hypot(bx - ax, bz - az); if (len < 0.05) continue;
    const n = Math.max(1, Math.round(len / 1.5)), nx = -(bz - az) / len, nz = (bx - ax) / len;
    for (let s = i === 1 ? 0 : 1; s <= n; s++) {
      const x = ax + ((bx - ax) * s) / n, z = az + ((bz - az) * s) / n, y = [-0.6, -0.2, 0.2, 0.6].map((o) => terrain.ground(x + nx * o, z + nz * o)); at.push({ x, z, low: Math.min(...y), high: Math.max(...y) });
    }
  }
  // The highest ground nearby, then evened out: the top is never below the ground and has no steps.
  const near = (v: number[], f: (w: number[]) => number) => v.map((_, i) => f(v.slice(Math.max(0, i - 3), i + 4))), mean = (w: number[]) => w.reduce((s, y) => s + y, 0) / w.length;
  const top = near(near(at.map((p) => p.high), (w) => Math.max(...w)), mean);
  for (let i = 1; i < at.length; i++) {
    const a = at[i - 1], b = at[i], over = Math.min(height, 0.35 + 0.35 * height), ya = Math.max(a.low + height, top[i - 1] + over), yb = Math.max(b.low + height, top[i] + over), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * half, nz = (dx / l) * half;
    const c = (p: typeof a, s: number, y: number) => [p.x + nx * s, y, p.z + nz * s], quad = (p: number[], q: number[], u: number[], v: number[]) => out.push(...p, ...q, ...u, ...p, ...u, ...v), da = a.low - 0.3, db = b.low - 0.3;
    quad(c(a, 1, da), c(b, 1, db), c(b, 1, yb), c(a, 1, ya)); quad(c(b, -1, db), c(a, -1, da), c(a, -1, ya), c(b, -1, yb)); quad(c(a, 1, ya), c(b, 1, yb), c(b, -1, yb), c(a, -1, ya));
    // Slabs on top, a little wider than the wall.
    if (cope) for (const [p, q, y0, y1, s0, s1] of [[a, b, 0.06, 0.06, 1.22, -1.22], [a, b, -0.01, 0.06, 1.22, 1.22], [b, a, -0.01, 0.06, -1.22, -1.22]] as const) { const h = (v: typeof a) => (v === a ? ya : yb); cope.push(...c(p, s0, h(p) + y0), ...c(q, s0, h(q) + y0), ...c(q, s1, h(q) + y1), ...c(p, s0, h(p) + y0), ...c(q, s1, h(q) + y1), ...c(p, s1, h(p) + y1)); }
    if (i === 1) quad(c(a, -1, da), c(a, 1, da), c(a, 1, ya), c(a, -1, ya)); if (i === at.length - 1) quad(c(b, 1, db), c(b, -1, db), c(b, -1, yb), c(b, 1, yb));
  }
}

/** An upright box along `u`, from h0 to h1 above `p`: reaching `long` metres to both sides of it, or with `start` 0 only onwards, its far end raised by `climb`; `half` is half its thickness. */
function block(out: number[], p: number[], u: number[], long: number, half: number, h0: number, h1: number, climb = 0, start = -1) {
  const c = (e: number, f: number, y: number) => { const s = e ? long : start ? -long : 0; return [p[0] + u[0] * s - u[1] * half * f, p[1] + y + (e ? climb : 0), p[2] + u[1] * s + u[0] * half * f]; }, quad = (a: number[], b: number[], d: number[], g: number[]) => out.push(...a, ...b, ...d, ...a, ...d, ...g);
  quad(c(0, 1, h0), c(1, 1, h0), c(1, 1, h1), c(0, 1, h1)); quad(c(1, -1, h0), c(0, -1, h0), c(0, -1, h1), c(1, -1, h1)); quad(c(0, 1, h1), c(1, 1, h1), c(1, -1, h1), c(0, -1, h1)); quad(c(0, -1, h0), c(0, 1, h0), c(0, 1, h1), c(0, -1, h1)); quad(c(1, 1, h0), c(1, -1, h0), c(1, -1, h1), c(1, 1, h1));
}

function slab(out: number[], a: number[], b: number[], h: number, r: number) {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * r, nz = (dx / l) * r;
  const c = (p: number[], s: number, y: number) => [p[0] + nx * s, p[1] + y, p[2] + nz * s];
  const quad = (p: number[], q: number[], u: number[], v: number[]) => out.push(...p, ...q, ...u, ...p, ...u, ...v);
  quad(c(a, 1, -0.3), c(b, 1, -0.3), c(b, 1, h), c(a, 1, h));
  quad(c(b, -1, -0.3), c(a, -1, -0.3), c(a, -1, h), c(b, -1, h));
  quad(c(a, 1, h), c(b, 1, h), c(b, -1, h), c(a, -1, h));
  quad(c(a, -1, -0.3), c(a, 1, -0.3), c(a, 1, h), c(a, -1, h));
  quad(c(b, 1, -0.3), c(b, -1, -0.3), c(b, -1, h), c(b, 1, h));
}

function speckled(colour: string, noise: THREE.Texture, strength: number) {
  const m = named(new THREE.MeshStandardMaterial({ color: colour, roughness: 0.95, side: THREE.DoubleSide }), 'hedge', { own: [strength] });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D uNoise;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 q = vec2(vW.x + vW.z, vW.y * 1.3 + vW.x * 0.2) * 0.5;
        diffuseColor.rgb *= 1.0 + ${strength.toFixed(2)} * (texture2D(uNoise, q).b + 0.6 * texture2D(uNoise, q * 3.1).b - 0.85);`);
  };
  return m;
}
