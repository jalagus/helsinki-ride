// Loose boulders: along the shore, on the rocks and in the woods.
import { begin, type Later, type Parts } from './parts';
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { brookStones } from './brook';
import type { World } from './data';
import { SURFACES, WATER } from './surfaces';
import { SeaBed } from './seabed';
import { inRing, type Terrain } from './terrain';
import { mirrored } from './waterMirror';

/** Where the middle stands, half its size across, a turn, and which shape. */
export interface Boulder { x: number; z: number; r: number; turn: number; shape: number }
const HARD = 46; // how sharp the edges of a stone are
const ROUND = 6, SHAPES = 14, ROCK = SURFACES.indexOf('rock'), WILD = new Set([ROCK, SURFACES.indexOf('forest'), SURFACES.indexOf('meadow')]);

export function scatterBoulders(world: World, terrain: Terrain): Boulder[] {
  let seed = 77;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const out: Boulder[] = [], banked: Boulder[] = [];
  const add = (x: number, z: number, r: number, split = rand() < 0.3) => out.push({ x, z, r, turn: rand() * 6.283, shape: split ? ROUND + Math.floor(rand() * (SHAPES - ROUND)) : Math.floor(rand() * ROUND) });
  const wild = (x: number, z: number, r: number) => [0, 1, 2, 3, 4, 5].every((k) => { const s = terrain.surface(x + Math.cos(k * 1.047) * r, z + Math.sin(k * 1.047) * r); return s === WATER || WILD.has(s); });
  // Natural shores: a broken line of stones, some of them in the water.
  for (const ring of world.shore) for (let i = 1; i < ring.length; i++) {
    const [ax, az] = ring[i - 1], [bx, bz] = ring[i], len = Math.hypot(bx - ax, bz - az), n = len / 1.5, most = Math.floor(n) + (rand() < n % 1 ? 1 : 0);
    for (let k = 0; k < most; k++) {
      const t = rand(), off = (rand() - 0.6) * 2.6, x = ax + (bx - ax) * t + ((bz - az) / len) * off, z = az + (bz - az) * t - ((bx - ax) / len) * off, r = 0.22 + 0.75 * rand() ** 2.6;
      if (rand() < 0.6 && wild(x, z, 3) && terrain.ground(x, z) < 2.2) add(x, z, r);
    }
  }
  // Where waves have washed the shore bare it is stones upon stones, the small ones highest up.
  const bed = new Set([...WILD, SURFACES.indexOf('gravel'), WATER]);
  for (const line of world.stony ?? []) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], len = Math.hypot(bx - ax, bz - az); if (len > 6) continue;
    const many = 4 + 2.5 * Math.sin(ax * 0.09 + az * 0.07), most = Math.floor(len * many + rand());
    for (let k = 0; k < most; k++) {
      const t = rand(), off = (rand() + rand() - 1) * 4.2, x = ax + (bx - ax) * t + ((bz - az) / len) * off, z = az + (bz - az) * t - ((bx - ax) / len) * off, wet = terrain.surface(x, z) === WATER;
      if (bed.has(terrain.surface(x, z)) && terrain.ground(x, z) < 2.4) add(x, z, (wet ? 0.16 : 0.07) + (wet ? 0.8 : 0.65) * rand() ** 5, false);
    }
  }
  // Banks of blasted stone, laid by lorry: split blocks of one size, so close that no ground shows between them, down into the water.
  for (const ring of world.rubble ?? []) {
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), step = 0.72, x1 = Math.max(...xs), z1 = Math.max(...zs), laid = new Set([...bed, SURFACES.indexOf('yard')]);
    const put = (u: number, v: number, dice: () => number) => {
      const x = u + (dice() - 0.5) * 0.5, z = v + (dice() - 0.5) * 0.5, r = 0.36 + 0.30 * dice() ** 2; if (!inRing(x, z, ring) || !laid.has(terrain.surface(x, z))) return;
      if (terrain.surface(x, z) === WATER ? (SeaBed.of(terrain)?.at(x, z)?.y ?? -1) < -0.9 : ![0, 1.57, 3.14, 4.71].every((k) => laid.has(terrain.surface(x + Math.cos(k) * 0.45, z + Math.sin(k) * 0.45)))) return;
      banked.push({ x, z, r, turn: dice() * 6.283, shape: dice() < 0.85 ? ROUND + Math.floor(dice() * (SHAPES - ROUND)) : Math.floor(dice() * ROUND) });
    };
    for (let u = Math.min(...xs); u < x1; u += step) for (let v = Math.min(...zs); v < z1; v += step) put(u, v, rand);
    // Seen from above, a steep bank has room for more of them. They have dice of their own, so that no other stone moves.
    let own = 97;
    const more = () => { own = (Math.imul(own, 1664525) + 1013904223) >>> 0; return own / 4294967296; }, g = (x: number, z: number) => terrain.ground(x, z);
    for (let u = Math.min(...xs) + step / 2; u < x1; u += step) for (let v = Math.min(...zs) + step / 2; v < z1; v += step) for (let k = Math.min(2, Math.round(Math.hypot(g(u + 0.6, v) - g(u - 0.6, v), g(u, v + 0.6) - g(u, v - 0.6)) / 1.2)); k > 0; k--) put(u, v, more);
  }
  // Left behind by the ice, in small groups.
  const h = world.half - 20;
  for (let k = 0; k < 26000; k++) {
    const x = (rand() * 2 - 1) * h, z = (rand() * 2 - 1) * h, s = terrain.surface(x, z);
    if (!WILD.has(s) || rand() < (s === ROCK ? 0.35 : 0.7) || !wild(x, z, 3)) continue;
    const r = 0.25 + 0.95 * rand() ** 3;
    add(x, z, r);
    for (let q = 0; q < 3; q++) if (rand() < 0.45) { const a = rand() * 6.283, d = r * (1.3 + rand()), u = x + Math.cos(a) * d, w = z + Math.sin(a) * d; if (WILD.has(terrain.surface(u, w))) add(u, w, r * (0.25 + 0.3 * rand())); }
  }
  // Blocks split off by frost lie in heaps under steep rock, one heap to a place.
  const heaps = new Set<string>();
  for (let k = 0; k < 110000; k++) {
    // Most of all on Kotkavuori, where the heaps are a sight of their own.
    const hill = k > 90000, x = hill ? 270 + (rand() * 2 - 1) * 170 : (rand() * 2 - 1) * h, z = hill ? -640 + (rand() * 2 - 1) * 120 : (rand() * 2 - 1) * h;
    if (!WILD.has(terrain.surface(x, z))) continue;
    const y = terrain.ground(x, z);
    let up = 0, a = 0;
    for (let q = 0; q < 6; q++) { const b = q * 1.047, d = terrain.surface(x + Math.cos(b) * 2.6, z + Math.sin(b) * 2.6) === ROCK ? terrain.ground(x + Math.cos(b) * 2.6, z + Math.sin(b) * 2.6) - y : 0; if (d > up) { up = d; a = b; } }
    if (up < (hill ? 0.75 : 0.95) || rand() > (up - 0.6) * 0.8 || !wild(x, z, 2)) continue;
    const place = `${Math.floor(x / 6)},${Math.floor(z / 6)}`;
    if (heaps.has(place)) continue;
    heaps.add(place);
    const here: [number, number, number][] = [];
    // Largest at the wall, lesser ones further down.
    for (let q = 0, n = 3 + Math.floor(rand() * 6); q < n; q++) {
      const b = a + Math.PI + (rand() - 0.5) * 2.6, d = q * (0.45 + 0.45 * rand()), r = Math.min(1.5, 0.40 + 0.60 * up * rand()) * (1 - q * 0.09), u = x + Math.cos(b) * d, w = z + Math.sin(b) * d;
      if (!WILD.has(terrain.surface(u, w)) || here.some(([a1, b1, c1]) => Math.hypot(u - a1, w - b1) < 0.72 * (r + c1))) continue;
      here.push([u, w, r]); add(u, w, r, true);
    }
  }
  // Nothing on or beside a way that someone rides.
  const taken = new Set<string>(), key = (x: number, z: number) => `${Math.floor(x / 3)},${Math.floor(z / 3)}`;
  for (const e of world.edges) for (let i = 1; i < e.p.length; i++) {
    const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5);
    for (let k = 0; k <= n; k++) for (const [u, w] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) taken.add(key(ax + ((bx - ax) * k) / n + u, az + ((bz - az) * k) / n + w));
  }
  return [...brookStones(world), ...laneStones(world, terrain), ...banked, ...out.filter((b) => !taken.has(key(b.x, b.z)) && lowest(terrain, b).drop < 0.7 * b.r + 0.12)];
}

/** Where lanes have no kerbs, people set boulders along the edge to keep cars off the grass. */
function laneStones(world: World, terrain: Terrain): Boulder[] {
  const out: Boulder[] = [], soft = new Set(['yard', 'lawn', 'meadow', 'forest', 'plants'].map((n) => SURFACES.indexOf(n as (typeof SURFACES)[number]))), lot = (x: number, z: number, k: number) => { const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
  const wide = (world.flush ?? []).filter((o) => Math.max(...o.map((p) => p[0])) - Math.min(...o.map((p) => p[0])) > 150); // whole neighbourhoods, not single drives
  const lanes = wide.length ? world.edges.filter((e) => ['residential', 'unclassified', 'living_street', 'service'].includes(e.k) && wide.some((o) => inRing(e.p[0][0], e.p[0][1], o))) : [];
  for (const e of lanes) for (const side of [-1, 1]) {
    let next = 4 + 6 * lot(...e.p[0], side), gone = 0;
    for (let i = 1; i < e.p.length; i++) {
      const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], l = Math.hypot(bx - ax, bz - az) || 1;
      for (; next < gone + l; next += 5 + 11 * lot(ax, next, 1)) {
        const s = next - gone, r = 0.27 + 0.30 * lot(bx, next, 2), nx = (-(bz - az) / l) * side, nz = ((bx - ax) / l) * side, at = (o: number): [number, number] => [ax + ((bx - ax) * s) / l + nx * o, az + ((bz - az) * s) / l + nz * o];
        // The first soft ground beside the asphalt.
        let o = e.w / 2 - 0.4; while (o < e.w / 2 + 3 && !soft.has(terrain.surface(...at(o)))) o += 0.2;
        const [x, z] = at(o + r + 0.1); if (o >= e.w / 2 + 3 || lot(x, z, 3) < 0.25 || ![0, 1, 2, 3, 4, 5].every((k) => soft.has(terrain.surface(x + Math.cos(k * 1.047) * (r + 0.05), z + Math.sin(k * 1.047) * (r + 0.05)))) || out.some((b) => Math.hypot(b.x - x, b.z - z) < 2.5)) continue;
        out.push({ x, z, r, turn: lot(x, z, 4) * 6.283, shape: Math.floor(lot(x, z, 5) * SHAPES) });
      }
      gone += l;
    }
  }
  return out;
}

/** The lowest ground under a stone, and how far that is below its middle. On a slope it sinks in until its lower side touches. */
function lowest(terrain: Terrain, b: Pick<Boulder, 'x' | 'z' | 'r'>): { y: number; drop: number } {
  const y = terrain.ground(b.x, b.z); let low = y;
  if (terrain.surface(b.x, b.z) !== WATER) for (let k = 0; k < 8; k++) { const x = b.x + Math.cos(k * 0.785) * b.r * 0.6, z = b.z + Math.sin(k * 0.785) * b.r * 0.6; if (terrain.surface(x, z) !== WATER) low = Math.min(low, terrain.ground(x, z)); }
  return { y: low, drop: y - low };
}

/** A ball cut by planes and roughened: split faces with worn edges. One metre in radius. Fineness 11, 5, 3, 2 and 1 share their corners, so a coarse one can wear the normals of the finest. */
/** Each triangle with corners of its own. */
export const loose = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g.clone());
export function stone(variant: number, detail = variant >= ROUND ? 11 : 6): THREE.BufferGeometry {
  let seed = 991 * (variant + 1);
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const block = variant >= ROUND, g = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('normal').deleteAttribute('uv')), p = g.attributes.position, v = new THREE.Vector3();
  const cuts = Array.from({ length: 15 }, () => ({ n: new THREE.Vector3(rand() * 2 - 1, rand() * 1.6 - 0.6, rand() * 2 - 1).normalize(), d: 0.55 + 0.33 * rand() }));
  if (block) {
    // Three pairs of nearly square joints, and a corner or two knocked off.
    const size = [0.92, 0.42 + 0.22 * rand(), 0.50 + 0.25 * rand()], lean = () => (rand() - 0.5) * 0.42;
    cuts.length = 0;
    for (let i = 0; i < 3; i++) for (const s of [1, -1]) cuts.push({ n: new THREE.Vector3(i === 0 ? s : lean(), i === 1 ? s : lean(), i === 2 ? s : lean()).normalize(), d: size[i] * (0.85 + 0.25 * rand()) });
    for (let i = 0; i < 3; i++) cuts.push({ n: new THREE.Vector3(rand() * 2 - 1, rand() * 1.4 - 0.4, rand() * 2 - 1).normalize(), d: 0.62 + 0.2 * rand() });
  }
  const hard = block ? 90 : HARD, waves = Array.from({ length: 9 }, (_, i) => ({ k: new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize().multiplyScalar(2.5 + i * 1.7), a: (block ? 0.012 : 0.026) / (1 + i * 0.35), f: rand() * 6.28 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let r = 1;
    // A nearly hard minimum: split faces that meet in barely worn edges.
    let sum = Math.exp(-hard * r);
    for (const c of cuts) { const along = v.dot(c.n); if (along > 0.05) sum += Math.exp(-hard * (c.d / along)); }
    r = -Math.log(sum) / hard;
    for (const w of waves) r += w.a * Math.sin(v.dot(w.k) + w.f);
    v.multiplyScalar(r);
    p.setXYZ(i, v.x, v.y * (block ? 1 : 0.78), v.z);
  }
  g.computeVertexNormals();
  g.setAttribute('aClass', new THREE.BufferAttribute(new Uint8Array(p.count).fill(ROCK), 1));
  return g;
}

/** The same stone with fewer triangles, lit as the fine one is: its corners are among those of the fine one. */
function plainer(variant: number, detail: number): THREE.BufferGeometry {
  const g = stone(variant, detail), p = g.attributes.position, fine = stone(variant, 11), q = fine.attributes.position, n = fine.attributes.normal, at = new Map<string, number>(), key = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) => [a.getX(i), a.getY(i), a.getZ(i)].map((v) => Math.round(v * 2000)).join();
  for (let i = 0; i < q.count; i++) at.set(key(q, i), i);
  for (let i = 0; i < p.count; i++) { const o = at.get(key(p, i)); if (o != null) g.attributes.normal.setXYZ(i, n.getX(o), n.getY(o), n.getZ(o)); }
  return g;
}

/** How finely a stone is drawn: fineness for blocks, for rounded ones and for pebbles, and up to how many times its own radius away. */
const LEVELS = [{ block: 11, round: 6, pebble: 2, to: 30 }, { block: 5, round: 5, pebble: 1, to: 80 }, { block: 3, round: 3, pebble: 1, to: 180 }, { block: 1, round: 1, pebble: 0, to: Infinity }];
const PEBBLE = 0.26, CELL = 40, MOVED = 2.5;
/** Seen from further than this many radii a stone is a pixel or two. */
const GONE = 1000;
/** Whether a stone this large, this far away, casts a shadow anyone could see. */
const casts = (r: number, d: number) => d < 40 || (d < 130 ? r > 0.3 : r > 0.6);

/** One shape at one fineness: a list that is filled again as the viewer moves. */
interface Pile { mesh: THREE.InstancedMesh; list: { h: Heap; i: number }[]; far: number[]; cast: number }
/** The stones of one block: where they lie and what they look like, by squares. */
interface Heap { stones: readonly Boulder[]; places: Float32Array; tints: Float32Array; cells: Map<string, number[]>; dx: number; dz: number }
/** All stones round the viewer. Blocks add theirs and take them away again; the shapes are the same for all and made once. */
export class Boulders {
  readonly group = new THREE.Group();
  /** How far away they are drawn. */
  reach = 260;
  private heaps = new Map<string, Heap>();
  private piles: Pile[][] = []; // by shape, then by fineness
  private last = { x: 1e9, z: 0, reach: 0 };

  constructor(stones: readonly Boulder[], terrain: Terrain, private material: THREE.Material, later?: Later) { begin(this.add('all', stones, terrain), later); }
  /** `dx`, `dz` lead from the metres of the stones to those in which they are drawn. */
  *add(name: string, stones: readonly Boulder[], terrain: Terrain, dx = 0, dz = 0): Parts {
    const n = stones.length, m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), heap: Heap = { stones, places: new Float32Array(n * 16), tints: new Float32Array(n * 3), cells: new Map(), dx, dz }, kinds = new Set<number>();
    for (const [i, b] of stones.entries()) {
      if (!(i & 255)) yield;
      const k = `${Math.floor((b.x + dx) / CELL)},${Math.floor((b.z + dz) / CELL)}`, l = heap.cells.get(k); if (l) l.push(i); else heap.cells.set(k, [i]); kinds.add(this.shape(b));
      const low = terrain.surface(b.x, b.z) === WATER ? Math.max(-0.6, SeaBed.of(terrain)?.at(b.x, b.z)?.y ?? -0.15) : lowest(terrain, b).y, wide = 0.85 + 0.3 * Math.abs(Math.sin(b.x * 3.1)), grey = 0.80 + 0.3 * Math.abs(Math.sin(b.z * 5.3));
      m.compose(new THREE.Vector3(b.x + dx, low + b.r * 0.22, b.z + dz), q.setFromEuler(e.set(Math.sin(b.x * 9) * (b.shape < ROUND ? 0.25 : 0.65), b.turn, Math.cos(b.z * 9) * (b.shape < ROUND ? 0.25 : 0.5))), new THREE.Vector3(b.r * wide, b.r, b.r / wide)).toArray(heap.places, i * 16);
      heap.tints.set([grey, grey * 0.97, grey * 0.94], i * 3);
    }
    for (const s of kinds) if (!this.piles[s]) { const piles: Pile[] = []; for (const level of LEVELS) { yield; piles.push(this.pile(s, level)); } this.piles[s] ??= piles; }
    this.heaps.set(name, heap); this.last.x = 1e9;
  }
  remove(name: string) { if (this.heaps.delete(name)) this.last.x = 1e9; }

  private pile(s: number, level: (typeof LEVELS)[number]): Pile {
    const variant = s % SHAPES, detail = s >= SHAPES ? level.pebble : variant >= ROUND ? level.block : level.round, mesh = new THREE.InstancedMesh(level === LEVELS[0] ? stone(variant, detail) : plainer(variant, detail), this.material, 0);
    const pile: Pile = { mesh, list: [], far: [], cast: 0 }; let seen = 0;
    this.room(mesh, 64); mesh.visible = false;
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; // they stand all round the viewer
    // Those that cast come first, by distance: a ring of shadows asks only for those it can reach.
    mesh.onBeforeShadow = (_r, _o, _c, light) => { const c = light as THREE.OrthographicCamera, wide = c.right - c.left + 10; seen = mesh.count; let k = pile.cast; while (k && pile.far[k - 1] > wide) k--; mesh.count = k; };
    mesh.onAfterShadow = () => { mesh.count = seen; };
    mirrored(mesh); this.group.add(mesh);
    return pile;
  }
  /** Room for so many of a shape; what was on the graphics card for fewer goes. */
  private room(mesh: THREE.InstancedMesh, most: number) {
    mesh.dispose(); mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(most * 16), 16).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute; mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
  }

  private shape(b: Boulder) { return b.r < PEBBLE && b.shape < ROUND ? SHAPES + b.shape : b.shape; }

  update(x: number, z: number) {
    const { last, reach } = this; if (Math.hypot(x - last.x, z - last.z) < MOVED && reach === last.reach) return;
    this.last = { x, z, reach };
    const here: { h: Heap; i: number; d: number; casts: boolean }[] = [];
    for (const h of this.heaps.values()) for (let j = Math.floor((z - reach) / CELL); j <= (z + reach) / CELL; j++) for (let i = Math.floor((x - reach) / CELL); i <= (x + reach) / CELL; i++) for (const s of h.cells.get(`${i},${j}`) ?? []) {
      const b = h.stones[s], d = Math.hypot(b.x + h.dx - x, b.z + h.dz - z); if (d < Math.min(reach, b.r * GONE)) here.push({ h, i: s, d, casts: casts(b.r, d) });
    }
    here.sort((a, b) => (a.casts === b.casts ? a.d - b.d : a.casts ? -1 : 1));
    for (const shape of this.piles) for (const p of shape ?? []) { p.list.length = p.far.length = p.cast = 0; }
    for (const { h, i, d, casts: c } of here) { const b = h.stones[i], p = this.piles[this.shape(b)][LEVELS.findIndex((l) => d < l.to * b.r)]; p.list.push({ h, i }); p.far.push(d); if (c) p.cast++; }
    for (const shape of this.piles) for (const { mesh, list } of shape ?? []) {
      mesh.count = list.length; mesh.visible = list.length > 0; if (!list.length) continue; if (list.length > mesh.instanceMatrix.count) this.room(mesh, Math.ceil(list.length * 1.5));
      list.forEach(({ h, i }, to) => { mesh.instanceMatrix.array.set(h.places.subarray(i * 16, i * 16 + 16), to * 16); mesh.instanceColor!.array.set(h.tints.subarray(i * 3, i * 3 + 3), to * 3); });
      for (const [a, n] of [[mesh.instanceMatrix, 16], [mesh.instanceColor!, 3]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, list.length * n); a.needsUpdate = true; }
    }
  }
}
