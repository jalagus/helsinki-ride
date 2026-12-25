// Loose boulders: along the shore, on the rocks and in the woods.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { brookStones } from './brook';
import type { World } from './data';
import { SURFACES, WATER } from './surfaces';
import { SeaBed } from './seabed';
import { inRing, type Terrain } from './terrain';

/** Where the middle stands, half its size across, a turn, and which shape. */
export interface Boulder { x: number; z: number; r: number; turn: number; shape: number }
const HARD = 46; // how sharp the edges of a stone are
const ROUND = 6, SHAPES = 14, ROCK = SURFACES.indexOf('rock'), WILD = new Set([ROCK, SURFACES.indexOf('forest'), SURFACES.indexOf('meadow')]);

export function scatterBoulders(world: World, terrain: Terrain): Boulder[] {
  let seed = 77;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const out: Boulder[] = [];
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
  return [...brookStones(world), ...laneStones(world, terrain), ...out.filter((b) => !taken.has(key(b.x, b.z)) && lowest(terrain, b).drop < 0.7 * b.r + 0.12)];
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

/** A ball cut by planes and roughened: split faces with worn edges. One metre in radius. */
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

const CHUNK = 120;
export class Boulders {
  readonly group = new THREE.Group();
  private chunks: { x: number; z: number; mesh: THREE.InstancedMesh; far: number }[] = [];
  /** How far away they are drawn. */
  reach = 260;

  constructor(list: Boulder[], terrain: Terrain, material: THREE.Material) {
    const shapes = [...Array.from({ length: SHAPES }, (_, i) => stone(i)), ...Array.from({ length: ROUND }, (_, i) => stone(i, 2))], // the last ones are for pebbles
      cells = new Map<string, Boulder[]>();
    for (const b of list) { const k = `${Math.floor(b.x / CHUNK)},${Math.floor(b.z / CHUNK)},${b.r < 0.26 && b.shape < ROUND ? SHAPES + b.shape : b.shape}`, l = cells.get(k); if (l) l.push(b); else cells.set(k, [b]); }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (const [k, l] of cells) {
      const [i, j, shape] = k.split(',').map(Number), mesh = new THREE.InstancedMesh(shapes[shape], material, l.length);
      l.forEach((b, n) => {
        const low = terrain.surface(b.x, b.z) === WATER ? Math.max(-0.6, SeaBed.of(terrain)?.at(b.x, b.z)?.y ?? -0.15) : lowest(terrain, b).y, wide = 0.85 + 0.3 * Math.abs(Math.sin(b.x * 3.1));
        mesh.setMatrixAt(n, m.compose(new THREE.Vector3(b.x, low + b.r * 0.22, b.z), q.setFromEuler(e.set(Math.sin(b.x * 9) * (b.shape < ROUND ? 0.25 : 0.65), b.turn, Math.cos(b.z * 9) * (b.shape < ROUND ? 0.25 : 0.5))), new THREE.Vector3(b.r * wide, b.r, b.r / wide)));
      });
      const grey = new THREE.Color();
      l.forEach((b, n) => { const k = 0.80 + 0.3 * Math.abs(Math.sin(b.z * 5.3)); mesh.setColorAt(n, grey.setRGB(k, k * 0.97, k * 0.94)); });
      mesh.computeBoundingSphere();
      mesh.castShadow = mesh.receiveShadow = true;
      this.chunks.push({ x: (i + 0.5) * CHUNK, z: (j + 0.5) * CHUNK, mesh, far: shape < SHAPES ? 1 : 0.6 });
      this.group.add(mesh);
    }
  }

  update(x: number, z: number) { for (const c of this.chunks) c.mesh.visible = Math.hypot(c.x - x, c.z - z) < this.reach * c.far; }
}
