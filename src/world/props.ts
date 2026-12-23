// Street furniture, fences, piers and moored boats.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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

/** Models face +z. */
function lamp() {
  return mergeGeometries([
    paint(new THREE.CylinderGeometry(0.05, 0.085, 6.2, 8).translate(0, 3.1, 0), '#6d7274'),
    block(0.05, 0.05, 0.9, 0, 6.15, 0.42, '#6d7274'),
    block(0.24, 0.09, 0.55, 0, 6.14, 1.0, '#4b4f52'),
  ])!;
}
function bench() {
  const slats = [0, 1, 2].map((k) => block(1.8, 0.05, 0.11, 0, 0.45, -0.13 + k * 0.14, '#94683f'));
  const back = [0, 1].map((k) => block(1.8, 0.11, 0.04, 0, 0.64 + k * 0.17, -0.27, '#94683f'));
  return mergeGeometries([...slats, ...back, block(0.06, 0.85, 0.4, -0.75, 0.42, -0.1, '#34383a'), block(0.06, 0.85, 0.4, 0.75, 0.42, -0.1, '#34383a')])!;
}
function bin() {
  return mergeGeometries([paint(new THREE.CylinderGeometry(0.22, 0.2, 0.8, 10).translate(0, 0.5, 0), '#2f5d46'), paint(new THREE.CylinderGeometry(0.24, 0.24, 0.05, 10).translate(0, 0.92, 0), '#26332c')])!;
}
function shelter() {
  return mergeGeometries([
    block(4, 0.1, 1.6, 0, 2.45, 0, '#3d4346'),
    ...[-1.9, 1.9].map((x) => block(0.08, 2.4, 0.08, x, 1.2, -0.7, '#3d4346')), ...[-1.9, 1.9].map((x) => block(0.08, 2.4, 0.08, x, 1.2, 0.6, '#3d4346')),
    block(3.8, 1.9, 0.03, 0, 1.3, -0.72, '#93a9b0'), block(0.03, 1.9, 1.2, -1.9, 1.3, -0.1, '#93a9b0'), block(2.2, 0.06, 0.35, -0.5, 0.5, -0.45, '#94683f'),
  ])!;
}
/** A small sailing or motor boat, bow towards +z, waterline at y 0. */
function boat(sail: boolean) {
  const hull = new THREE.BufferGeometry();
  const p: number[] = [], sections = [[-3.2, 1.0, 0.75], [-1, 1.25, 0.8], [1.2, 1.1, 0.9], [2.6, 0.6, 1.0], [3.5, 0.02, 1.1]];
  for (let i = 1; i < sections.length; i++) {
    const [z0, w0, h0] = sections[i - 1], [z1, w1, h1] = sections[i];
    for (const s of [-1, 1]) {
      const a = [s * w0, h0, z0], b = [s * w1, h1, z1], c = [s * w1 * 0.5, -0.35, z1 * 0.95], d = [s * w0 * 0.6, -0.35, z0];
      p.push(...(s > 0 ? [a, d, c, a, c, b] : [a, c, d, a, b, c]).flat());
    }
    p.push(...[[-w0, h0, z0], [w0, h0, z0], [w1, h1, z1], [-w0, h0, z0], [w1, h1, z1], [-w1, h1, z1]].flat());
  }
  p.push(...[[-1, 0.75, -3.2], [-0.6, -0.35, -3.2], [0.6, -0.35, -3.2], [-1, 0.75, -3.2], [0.6, -0.35, -3.2], [1, 0.75, -3.2]].flat());
  hull.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  hull.computeVertexNormals();
  const flat = (g: THREE.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
  const rest = sail
    ? [block(1.3, 0.45, 2.2, 0, 1.0, 0.2, '#e3e3df'), paint(new THREE.CylinderGeometry(0.05, 0.06, 9, 6).translate(0, 5.2, 0.7), '#c9cccd'), block(0.22, 0.22, 3, 0, 1.9, -0.8, '#2d4a6b')]
    : [block(1.6, 0.7, 1.7, 0, 1.15, 0.1, '#e8e8e4'), block(1.45, 0.4, 0.05, 0, 1.3, 0.97, '#26343c'), block(0.5, 0.8, 0.4, 0, 0.6, -3.35, '#24282b')];
  return mergeGeometries([paint(hull, '#f1f1ec'), ...rest].map(flat))!;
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

  constructor(world: World, terrain: Terrain, noise: THREE.Texture) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
    const y = (x: number, z: number) => terrain.deck(x, z) ?? terrain.ground(x, z);
    scattered(this.group, lamp(), world.lamps, mat, y, 700, this.chunks);
    scattered(this.group, bench(), world.benches, mat, y, 300, this.chunks);
    scattered(this.group, bin(), world.bins, mat, y, 300, this.chunks);
    scattered(this.group, shelter(), world.shelters, mat, y, 700, this.chunks);
    this.barriers(world, terrain, noise);
    this.piers(world);
    this.boats(world, terrain, mat);
  }

  update(x: number, z: number) {
    for (const c of this.chunks) c.mesh.visible = Math.hypot(c.x - x, c.z - z) < c.range;
  }

  private barriers(world: World, terrain: Terrain, noise: THREE.Texture) {
    const metal: number[] = [];
    const solid: Record<'hedge' | 'wall', number[]> = { hedge: [], wall: [] };
    for (const b of world.barriers) for (let i = 1; i < b.p.length; i++) {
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
          const h = b.k === 'hedge' ? Math.min(2, b.h ?? 1.1) * 0.8 : Math.min(2.5, b.h ?? 0.7);
          slab(solid[b.k], p, q, h, b.k === 'hedge' ? 0.24 : 0.16);
        }
      }
    }
    const add = (p: number[], m: THREE.Material) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    };
    add(metal, new THREE.MeshStandardMaterial({ color: '#50565a', roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide }));
    add(solid.hedge, speckled('#2f4420', noise, 0.9));
    add(solid.wall, speckled('#a19a92', noise, 0.35));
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
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#94846f', roughness: 0.9, side: THREE.DoubleSide }));
    mesh.receiveShadow = true;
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
