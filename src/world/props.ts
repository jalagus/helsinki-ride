// Street furniture, fences, piers and moored boats.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { World } from './data';
import { bar, post } from './ground';
import type { Terrain } from './terrain';

const paint = (g: THREE.BufferGeometry, colour: string) => {
  const c = new THREE.Color(colour), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};
const block = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);

const rod = (points: number[][], r: number, c: string, sides = 10) =>
  paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, 'catmullrom', 0.2), Math.max(2, points.length * 4), r, sides), c);
const turned = (profile: number[][], c: string, x = 0, z = 0, sides = 20) => paint(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides).translate(x, 0, z), c);
/** A box with softened edges. */
const soft = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, r = 0.012) => paint(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w * 0.45, h * 0.45, d * 0.45)).translate(x, y, z), c);
const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; }))!;

/** Models face +z. */
function lamp() {
  return join([
    turned([[0.001, 0], [0.16, 0], [0.16, 0.03], [0.092, 0.05], [0.090, 1.0], [0.072, 1.06], [0.045, 5.9], [0.045, 6.1]], '#7b8184'),
    soft(0.085, 0.34, 0.02, 0, 0.62, 0.086, '#6a7073', 0.008),
    rod([[0, 6.0, 0], [0, 6.28, 0.05], [0, 6.38, 0.28], [0, 6.42, 0.72]], 0.027, '#7b8184'),
    soft(0.27, 0.055, 0.62, 0, 6.43, 0.98, '#4d5356', 0.026), ...[-2, -1, 0, 1, 2].map((k) => soft(0.012, 0.03, 0.30, k * 0.04, 6.465, 0.92, '#43484b', 0.004)),
  ]);
}
const lens = () => join([soft(0.20, 0.014, 0.40, 0, 6.399, 1.02, '#ffffff', 0.006)]);
function bench() {
  const wood = ['#96714c', '#8c6844', '#9d7853', '#906c48', '#997350'];
  return join([
    ...[0, 1, 2, 3].map((k) => soft(1.85, 0.036, 0.092, 0, 0.45 - 0.006 * k, 0.16 - k * 0.106, wood[k])),
    ...[0, 1, 2].map((k) => soft(1.85, 0.092, 0.034, 0, 0.60 + k * 0.106, -0.245 - k * 0.028, wood[k + 1])),
    ...[-0.72, 0.72].flatMap((x) => [rod([[x, 0, 0.17], [x, 0.40, 0.19], [x, 0.42, -0.16], [x, 0.88, -0.32]], 0.022, '#2d3133'), rod([[x, 0, -0.30], [x, 0.40, -0.18]], 0.022, '#2d3133'), rod([[x, 0.44, 0.17], [x, 0.66, 0.14], [x, 0.67, -0.24]], 0.017, '#2d3133')]),
  ]);
}
function bin() {
  const g = '#2f5a45';
  return join([turned([[0.001, 0.14], [0.19, 0.14], [0.20, 0.16], [0.225, 0.86], [0.235, 0.87], [0.235, 0.90], [0.21, 0.90], [0.19, 0.62]], g, 0, 0, 28), turned([[0.001, 1.10], [0.10, 1.09], [0.20, 1.05], [0.245, 1.0], [0.24, 0.985], [0.001, 1.0]], '#27332d', 0, 0, 28),
    ...[0, 1, 2].map((k) => rod([[Math.cos(k * 2.09) * 0.215, 0.86, Math.sin(k * 2.09) * 0.215], [Math.cos(k * 2.09) * 0.22, 1.01, Math.sin(k * 2.09) * 0.22]], 0.010, '#27332d', 6)), rod([[0, 0, -0.26], [0, 0.95, -0.26]], 0.028, '#5d6366'), turned([[0.215, 0.70], [0.224, 0.70], [0.228, 0.76], [0.219, 0.76]], '#d8d3c4', 0, 0, 28)]);
}
function shelter() {
  const steel = '#3b4144', x0 = 1.95;
  const roof = new THREE.CylinderGeometry(6, 6, 4.3, 24, 1, true, -0.15, 0.30).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).translate(0, -3.46, 0);
  return join([
    paint(roof.clone(), '#565d60'), paint(roof.translate(0, -0.06, 0), '#c9cccb'),
    ...[-0.88, 0.88].map((z) => soft(4.34, 0.10, 0.05, 0, 2.46, z, steel)), ...[-2.15, 2.15].map((x) => soft(0.05, 0.10, 1.8, x, 2.49, 0, steel)),
    ...[-x0, 0, x0].map((x) => soft(0.07, 2.46, 0.07, x, 1.23, -0.72, steel)), ...[-x0, x0].map((x) => soft(0.07, 2.46, 0.07, x, 1.23, 0.55, steel)),
    ...[0.22, 2.14].flatMap((y) => [soft(3.9, 0.04, 0.045, 0, y, -0.72, steel), soft(0.045, 0.04, 1.27, -x0, y, -0.085, steel), soft(0.045, 0.04, 1.27, x0, y, -0.085, steel)]),
    ...[0, 1, 2].map((k) => soft(2.3, 0.035, 0.10, -0.6, 0.48, -0.36 - k * 0.115, '#93704c')), ...[-1.5, 0.3].map((x) => rod([[x, 0, -0.45], [x, 0.46, -0.45]], 0.025, steel)),
    // Timetable, and the stop's own sign on its post.
    soft(0.62, 0.92, 0.04, 1.25, 1.45, -0.67, '#f0efe9'), soft(0.52, 0.10, 0.045, 1.25, 1.82, -0.668, '#1d63b0'), ...[0, 1, 2, 3, 4, 5].map((k) => soft(0.50, 0.022, 0.045, 1.25, 1.66 - k * 0.09, -0.668, '#a3a7a6', 0.004)),
    rod([[2.75, 0, 0.75], [2.75, 2.95, 0.75]], 0.03, '#8b9092'), soft(0.46, 0.52, 0.035, 2.75, 2.70, 0.79, '#1d63b0', 0.015), soft(0.38, 0.24, 0.037, 2.75, 2.76, 0.792, '#f3f2ec', 0.01), soft(0.27, 0.10, 0.039, 2.75, 2.76, 0.794, '#22282b', 0.02), soft(0.46, 0.14, 0.036, 2.75, 2.34, 0.79, '#f2c230', 0.01),
  ]);
}
function panes() {
  return join([[-0.975, -0.72], [0.975, -0.72]].map(([x, z]) => block(1.86, 1.88, 0.010, x, 1.18, z, '#ffffff')).concat([-1.95, 1.95].map((x) => block(0.010, 1.88, 1.2, x, 1.18, -0.085, '#ffffff'))));
}
/** A sailing or motor boat, bow towards +z, waterline at y 0. */
function boat(sail: boolean) {
  const L = sail ? 4.1 : 3.3, B = sail ? 1.28 : 1.16, N = 26, M = 9, hull: number[] = [], deck: number[] = [], stripe: number[] = [];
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
  const shell = (p: number[], c: string) => { const g = mergeVertices(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)), 1e-3); g.computeVertexNormals(); return paint(g, c); };
  const rail = (y: number) => [-1, 1].map((s) => rod(Array.from({ length: 9 }, (_, i) => { const [w, h, z] = edge(0.30 + 0.69 * (i / 8)); return [s * w * 0.94, h + y, z]; }), 0.011, '#c4c8c9', 6));
  const posts = [-1, 1].flatMap((s) => Array.from({ length: 5 }, (_, i) => { const [w, h, z] = edge(0.32 + 0.15 * i); return rod([[s * w * 0.94, h - 0.05, z], [s * w * 0.94, h + 0.48, z]], 0.010, '#c4c8c9', 6); }));
  const parts = [shell(hull, '#e9e9e4'), shell(stripe, sail ? '#23395b' : '#7d2a2a'), shell(deck, '#d8d2c2'), ...rail(0.48), ...posts];
  if (sail) parts.push(
    soft(1.45, 0.42, 2.7, 0, 0.98, 0.35, '#ecebe6', 0.16), ...[-1, 1].map((s) => soft(0.02, 0.14, 1.7, s * 0.72, 1.02, 0.35, '#1c262c', 0.05)), soft(1.3, 0.10, 1.5, 0, 0.80, -2.3, '#9b7650', 0.03),
    rod([[0, 0.8, 1.0], [0, 11.2, 0.94]], 0.055, '#c6cacb'), rod([[0, 1.95, 0.95], [0, 1.88, -2.6]], 0.05, '#c6cacb'), rod([[0, 2.10, 0.85], [0, 2.12, -1.0], [0, 2.00, -2.5]], 0.13, '#27486f'),
    rod([[0, 11.1, 0.94], [0, 1.15, 4.0]], 0.008, '#a9adae', 5), rod([[0, 11.1, 0.94], [0, 0.9, -4.05]], 0.008, '#a9adae', 5), ...[-1, 1].flatMap((s) => [rod([[0, 11.0, 0.94], [s * 0.75, 7.2, 0.9], [s * 1.18, 0.85, 0.75]], 0.007, '#a9adae', 5), rod([[0, 7.2, 0.96], [s * 0.75, 7.2, 0.9]], 0.018, '#c6cacb', 6)]));
  else parts.push(
    soft(1.75, 0.62, 1.7, 0, 1.10, 0.15, '#eeede8', 0.18), soft(1.55, 0.50, 1.15, 0, 1.62, -0.05, '#1f2a31', 0.16), soft(1.72, 0.09, 1.6, 0, 1.91, -0.12, '#eeede8', 0.04), soft(1.5, 0.35, 0.45, 0, 0.92, -2.0, '#6b4a36', 0.08),
    soft(0.42, 0.52, 0.42, 0, 1.12, -3.52, '#22272a', 0.12), soft(0.20, 0.85, 0.22, 0, 0.45, -3.55, '#2c3235', 0.05));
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
function scattered(group: THREE.Group, geometry: THREE.BufferGeometry, spots: number[][], material: THREE.Material, y: (x: number, z: number) => number, range: number, list: Chunk[]) {
  const cells = new Map<string, number[][]>(), size = 200;
  for (const s of spots) {
    const k = `${Math.floor(s[0] / size)},${Math.floor(s[1] / size)}`;
    cells.set(k, [...(cells.get(k) ?? []), s]);
  }
  for (const [k, l] of cells) {
    const [i, j] = k.split(',').map(Number);
    const mesh = place(geometry, l, material, y);
    mesh.computeBoundingSphere();
    mesh.frustumCulled = true;
    list.push({ x: (i + 0.5) * size, z: (j + 0.5) * size, range, mesh });
    group.add(mesh);
  }
}
interface Chunk { x: number; z: number; range: number; mesh: THREE.Object3D }

export class Props {
  readonly group = new THREE.Group();
  private chunks: Chunk[] = [];

  private bulbs = new THREE.MeshStandardMaterial({ color: '#e8eaea', emissive: '#ffd9a0', emissiveIntensity: 0, roughness: 0.3 });

  constructor(world: World, terrain: Terrain, noise: THREE.Texture, private stone: THREE.Material) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, side: THREE.DoubleSide });
    const glass = new THREE.MeshPhysicalMaterial({ color: '#a8c4c0', roughness: 0.04, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    const y = (x: number, z: number) => terrain.deck(x, z) ?? terrain.ground(x, z);
    scattered(this.group, lamp(), world.lamps, mat, y, 700, this.chunks);
    scattered(this.group, lens(), world.lamps, this.bulbs, y, 700, this.chunks);
    scattered(this.group, panes(), world.shelters, glass, y, 300, this.chunks);
    scattered(this.group, bench(), world.benches, mat, y, 300, this.chunks);
    scattered(this.group, bin(), world.bins, mat, y, 300, this.chunks);
    scattered(this.group, shelter(), world.shelters, mat, y, 700, this.chunks);
    this.barriers(world, terrain, noise);
    this.piers(world);
    this.boats(world, terrain, mat);
  }

  /** Street lamps, 0 to 1. */
  light(on: number) { this.bulbs.emissiveIntensity = on * 7; }

  update(x: number, z: number) {
    for (const c of this.chunks) c.mesh.visible = Math.hypot(c.x - x, c.z - z) < c.range;
  }

  private barriers(world: World, terrain: Terrain, noise: THREE.Texture) {
    const metal: number[] = [];
    const solid = { hedge: [] as number[], wall: [] as number[] };
    for (const b of world.barriers) if (b.k === 'wall') masonry(solid.wall, b.p, Math.min(2.5, b.h ?? 0.7), terrain); else for (let i = 1; i < b.p.length; i++) {
      const [ax, az] = b.p[i - 1], [bx, bz] = b.p[i], len = Math.hypot(bx - ax, bz - az);
      const step = b.k === 'fence' || b.k === 'rail' ? 2.4 : 3, n = Math.max(1, Math.round(len / step));
      for (let s = 0; s < n; s++) {
        const at = (t: number) => { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; return [x, terrain.ground(x, z), z]; };
        const p = at(s / n), q = at((s + 1) / n);
        if (b.k === 'fence' || b.k === 'rail') {
          const h = b.k === 'rail' ? 1 : Math.min(2, b.h ?? 1.2);
          post(metal, p, h); bar(metal, p, q, h, 0.02);
          if (b.k === 'fence') { bar(metal, p, q, h * 0.15, 0.015); for (let k = 1; k < 8; k++) post(metal, p.map((v, d) => v + ((q[d] - v) * k) / 8), h, 0.008); }
          else bar(metal, p, q, h * 0.5, 0.015);
        } else {
          slab(solid.hedge, p, q, Math.min(2, b.h ?? 1.1) * 0.60, 0.24);
        }
      }
    }
    const add = (p: number[], m: THREE.Material, kind = 0) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.computeVertexNormals();
      if (kind) g.setAttribute('aClass', new THREE.BufferAttribute(new Float32Array(p.length / 3).fill(kind), 1));
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    };
    add(metal, new THREE.MeshStandardMaterial({ color: '#50565a', roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide }));
    add(solid.hedge, speckled('#1d2c12', noise, 1.3));
    add(solid.wall, this.stone, 12);
  }

  private piers(world: World) {
    const p: number[] = [];
    const top = 0.75, bottom = -0.4;
    for (const ring of world.piers) {
      const c = ring.map(([x, z]) => new THREE.Vector2(x, z));
      if (THREE.ShapeUtils.isClockWise(c)) c.reverse();
      for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(c, [])) p.push(c[a].x, top, c[a].y, c[d].x, top, c[d].y, c[b].x, top, c[b].y);
      c.forEach((a, i) => {
        const b = c[(i + 1) % c.length];
        p.push(a.x, top, a.y, b.x, top, b.y, b.x, bottom, b.y, a.x, top, a.y, b.x, bottom, b.y, a.x, bottom, a.y);
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    g.setAttribute('aClass', new THREE.BufferAttribute(new Float32Array(p.length / 3).fill(15), 1));
    const mesh = new THREE.Mesh(g, this.stone);
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /** Boats moored side by side along the longer piers. */
  private boats(world: World, terrain: Terrain, mat: THREE.Material) {
    const kinds: number[][][] = [[], []];
    const taken: [number, number][] = [];
    for (const ring of world.piers) ring.forEach(([ax, az], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length], len = Math.hypot(bx - ax, bz - az);
      if (len < 24) return;
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      for (let s = 4; s < len - 3; s += 3.9) for (const side of [-1, 1]) {
        const x = ax + dx * s + dz * side * 4.6, z = az + dz * s - dx * side * 4.6;
        const r = Math.abs(Math.sin(x * 3.1 + z * 7.7));
        if (r < 0.3 || terrain.surface(x, z) !== 255 || terrain.surface(x + dz * side * 4, z - dx * side * 4) !== 255) continue;
        if (taken.some(([u, v]) => Math.hypot(u - x, v - z) < 3.4) || world.piers.some((q) => q.some(([u, v]) => Math.hypot(u - x, v - z) < 2.5))) continue;
        taken.push([x, z]);
        kinds[r < 0.62 ? 0 : 1].push([x, z, Math.atan2(-dz * side, dx * side)]);
      }
    });
    kinds.forEach((spots, k) => scattered(this.group, boat(k === 0), spots, mat, () => 0.05, 1200, this.chunks));
  }
}

/** A wall with a straight top: it clears the higher ground beside it, runs evenly along a slope, and reaches down to the lower side. */
function masonry(out: number[], line: [number, number][], height: number, terrain: Terrain) {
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
    const a = at[i - 1], b = at[i], over = Math.min(height, 0.35 + 0.35 * height), ya = Math.max(a.low + height, top[i - 1] + over), yb = Math.max(b.low + height, top[i] + over), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * 0.16, nz = (dx / l) * 0.16;
    const c = (p: typeof a, s: number, y: number) => [p.x + nx * s, y, p.z + nz * s], quad = (p: number[], q: number[], u: number[], v: number[]) => out.push(...p, ...q, ...u, ...p, ...u, ...v), da = a.low - 0.3, db = b.low - 0.3;
    quad(c(a, 1, da), c(b, 1, db), c(b, 1, yb), c(a, 1, ya)); quad(c(b, -1, db), c(a, -1, da), c(a, -1, ya), c(b, -1, yb)); quad(c(a, 1, ya), c(b, 1, yb), c(b, -1, yb), c(a, -1, ya));
    if (i === 1) quad(c(a, -1, da), c(a, 1, da), c(a, 1, ya), c(a, -1, ya)); if (i === at.length - 1) quad(c(b, 1, db), c(b, -1, db), c(b, -1, yb), c(b, 1, yb));
  }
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
  const m = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.95, side: THREE.DoubleSide });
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
