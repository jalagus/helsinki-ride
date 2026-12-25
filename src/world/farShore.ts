// The land across the water, outside the mapped area: Espoo, Kuusisaari, Munkkiniemi, Seurasaari, the city and the outer islands.
// Made from what tools/map/far.py keeps: heights every 20 m whose zero line is the shore, how high the trees grow, outlines of houses,
// chimneys and bridges. Nobody gets there, so all of it is plain: pictures of trees, walls with painted windows, a rough ground.
import * as THREE from 'three';
import { area, Mesher, PALETTE, rectangle } from './buildings';
import type { World } from './data';
import type { Plants } from './plants';
import { STYLE, TEXTURE } from './styles';
import type { Terrain } from './terrain';

export interface Far {
  /** North-west corner, metres between points, and squares each way. */
  x: number; z: number; step: number; w: number; h: number;
  /** A character per point: height, see `heightOf`; and per square: -1 nothing, 0 open, 1 to 4 woods by height, 5 streets and yards. */
  ground: string; cover: string;
  /** Height, kind (0 homes, 1 work, 2 villa), first corner, then steps from corner to corner. */
  houses: number[][];
  /** x, z, radius, height, kind. */
  towers: [number, number, number, number, string][];
  /** Width, 1 for a bridge or 0 for a road, then points. */
  spans: number[][];
}

const code = (s: string, k: number) => { const c = s.charCodeAt(k); return (c > 92 ? c - 1 : c) - 55; };
const hash = (x: number, z: number, k = 0) => { const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };
/** Metres across a square of land that is drawn or left out as one. */
const BLOCK = 800;
const WOODS = [0, 6.5, 12.5, 17, 21.5];

/** Heights of the far land; NaN where there is none to be seen. */
export class FarGround {
  constructor(readonly far: Far) {}
  /** Height at a point of the grid. */
  node(i: number, j: number) {
    const { w, h, ground } = this.far; if (i < 0 || j < 0 || i > w || j > h) return NaN;
    const t = code(ground, j * (w + 1) + i); return t === -20 ? NaN : (t * Math.abs(t)) / 78;
  }
  at(x: number, z: number) {
    const u = (x - this.far.x) / this.far.step, v = (z - this.far.z) / this.far.step, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
    return (this.node(i, j) * (1 - f) + this.node(i + 1, j) * f) * (1 - g) + (this.node(i, j + 1) * (1 - f) + this.node(i + 1, j + 1) * f) * g;
  }
  cover(i: number, j: number) { const { w, h, cover } = this.far; return i < 0 || j < 0 || i >= w || j >= h ? -1 : code(cover, j * w + i); }
}

export class FarShore {
  readonly group = new THREE.Group();
  private woods: { mesh: THREE.InstancedMesh; all: number }[] = [];
  private beacons = new THREE.MeshBasicMaterial({ color: '#000000', toneMapped: false });

  constructor(world: World, private terrain: Terrain, facade: THREE.Material, plants: Plants, noise: THREE.Texture) {
    if (!world.far) return;
    const g = new FarGround(world.far);
    this.land(g, world.half, noise); this.trees(g, plants); this.houses(g, facade); this.spans(world, g, facade);
    this.group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  }

  /** 0 by day to 1 at night. */
  set night(on: number) { this.beacons.color.setRGB(3.2 * on, 0.12 * on, 0.06 * on); }
  /** The share of the trees to draw. */
  set share(s: number) { for (const w of this.woods) w.mesh.count = Math.ceil(w.all * s); }

  private land(g: FarGround, half: number, noise: THREE.Texture) {
    const { far } = g, blocks = new Map<string, { pos: number[]; nor: number[]; col: number[] }>(), c = new THREE.Color();
    const tone = ['#4f5a33', '#3f4628', '#3a4226', '#363d24', '#343a23', '#77756f'].map((v) => new THREE.Color(v));
    // Where the far land meets the map, it takes over the map's own height.
    const point = (i: number, j: number) => {
      const x = far.x + i * far.step, z = far.z + j * far.step, y = g.node(i, j);
      return Math.max(Math.abs(x), Math.abs(z)) === half && y > 0 ? Math.min(y, this.terrain.ground(Math.max(1 - half, Math.min(half - 1, x)), Math.max(1 - half, Math.min(half - 1, z))) - 0.05) : y;
    };
    const normal = (i: number, j: number) => { const y = g.node(i, j), or = (v: number) => (Number.isNaN(v) ? y : v); return new THREE.Vector3(or(g.node(i - 1, j)) - or(g.node(i + 1, j)), 2 * far.step, or(g.node(i, j - 1)) - or(g.node(i, j + 1))).normalize(); };
    for (let j = 0; j < far.h; j++) for (let i = 0; i < far.w; i++) {
      const kind = g.cover(i, j); if (kind < 0) continue;
      const corners = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]] as const, y = corners.map(([a, b]) => point(a, b));
      if (y.some(Number.isNaN) || Math.max(...y) < -1.5) continue;
      const key = `${Math.floor((far.x + i * far.step) / BLOCK)},${Math.floor((far.z + j * far.step) / BLOCK)}`;
      let t = blocks.get(key); if (!t) blocks.set(key, (t = { pos: [], nor: [], col: [] }));
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const [a, b] = corners[k], n = normal(a, b);
        t.pos.push(far.x + a * far.step, y[k], far.z + b * far.step); t.nor.push(n.x, n.y, n.z);
        // Each corner is a mean of the squares round it, so that no square shows.
        c.setRGB(0, 0, 0); let m = 0; for (const [p, q] of [[a, b], [a - 1, b], [a, b - 1], [a - 1, b - 1]]) { const v = g.cover(p, q); if (v >= 0) { c.add(tone[v]); m++; } }
        t.col.push(c.r / m, c.g / m, c.b / m);
      }
    }
    const look = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    look.customProgramCacheKey = () => 'far land';
    look.onBeforeCompile = (s) => {
      s.uniforms.uNoise = { value: noise };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform sampler2D uNoise;').replace('#include <color_fragment>', `#include <color_fragment>
        vec4 wide = texture2D(uNoise, vAt.xz * 0.0031), mid = texture2D(uNoise, vAt.xz * 0.017), fine = texture2D(uNoise, vAt.xz * 0.09 + vAt.y * 0.05);
        diffuseColor.rgb *= 0.62 + 0.42 * mid.r + 0.34 * fine.g;
        // Bare rock by the water, dark where it is wet, with reeds and grass coming down to it here and there.
        float rock = smoothstep(2.6, 1.0, vAt.y + 2.4 * (wide.r - 0.5) + 2.0 * (mid.g - 0.5));
        vec3 stone = mix(vec3(0.20, 0.17, 0.145), vec3(0.34, 0.30, 0.265), fine.r) * (0.70 + 0.55 * mid.b); vec3 reeds = mix(vec3(0.21, 0.20, 0.085), vec3(0.13, 0.155, 0.055), mid.r);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(stone, reeds, smoothstep(0.50, 0.58, wide.g)), rock);
        diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(0.10, 0.42, vAt.y + 0.2 * (fine.b - 0.5)));`);
    };
    for (const t of blocks.values()) {
      const s = new THREE.BufferGeometry();
      s.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3)); s.setAttribute('normal', new THREE.Float32BufferAttribute(t.nor, 3)); s.setAttribute('color', new THREE.Float32BufferAttribute(t.col, 3));
      const mesh = new THREE.Mesh(s, look); mesh.receiveShadow = true; this.group.add(mesh);
    }
  }

  private trees(g: FarGround, plants: Plants) {
    const { far } = g, blocks = new Map<string, Parameters<Plants['beyond']>[0]>();
    // Squares of 4 m that a road or a bridge takes up: no tree stands there.
    const taken = new Set<string>(), square = (x: number, z: number) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
    for (const [w, , ...q] of far.spans) for (let k = 2; k < q.length; k += 2) {
      const dx = q[k] - q[k - 2], dz = q[k + 1] - q[k - 1], l = Math.hypot(dx, dz) || 1, e = w / 2 + 2;
      for (let s = 0; s <= l; s += 3) for (let o = -e; o <= e; o += 2) taken.add(square(q[k - 2] + (dx * s - dz * o) / l, q[k - 1] + (dz * s + dx * o) / l));
    }
    for (let j = 0; j < far.h; j++) for (let i = 0; i < far.w; i++) {
      const kind = g.cover(i, j), x0 = far.x + i * far.step, z0 = far.z + j * far.step; if (kind < 1 && !(kind === 0 && hash(x0, z0, 9) < 0.16) && !(kind === 5 && hash(x0, z0, 9) < 0.3)) continue;
      const key = `${Math.floor(x0 / BLOCK)},${Math.floor(z0 / BLOCK)}`, wood = kind > 0 && kind < 5, rim = wood && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const k = g.cover(i + a, j + b); return k < 1 || k > 4; });
      let list = blocks.get(key); if (!list) blocks.set(key, (list = []));
      const add = (k: number, h: number, sort: World['trees'][number][2]) => { const x = x0 + hash(x0, z0, k) * far.step, z = z0 + hash(z0, x0, k + 0.5) * far.step, y = g.at(x, z); if (y > 0.45 && !taken.has(square(x, z))) list.push([x, z, sort, h, y]); };
      const n = !wood ? 1 : kind === 1 ? 6 : 5;
      for (let k = 0; k < n; k++) {
        // Pines on the dry and rocky ground, birches and other leafy trees elsewhere, changing slowly from wood to wood.
        const slow = 0.5 + 0.25 * (Math.sin(x0 * 0.0071 + z0 * 0.0043) + Math.sin(z0 * 0.0093 - x0 * 0.0031)), r = hash(x0, z0, k + 20), h = (wood ? WOODS[kind] : 8) * (0.72 + 0.5 * hash(x0, z0, k + 40));
        add(k, h, h < 7 ? (r < 0.4 ? 'alder' : r < 0.7 ? 'birch' : 'leaf') : r < 0.18 + 0.45 * slow ? 'pine' : r < 0.32 + 0.42 * slow ? 'spruce' : r < 0.78 ? 'birch' : 'leaf');
      }
      if (rim) for (let k = 0; k < 4; k++) add(k + 60, 2 + 2.5 * hash(x0, z0, k + 70), k % 2 ? 'bush' : 'alder');
    }
    for (const list of blocks.values()) if (list.length) {
      // In no order, so that the first of them are a thinner wood.
      list.sort((a, b) => hash(a[0], a[1], 3) - hash(b[0], b[1], 3));
      const mesh = plants.beyond(list); this.group.add(mesh); this.woods.push({ mesh, all: list.length });
    }
  }

  private houses(g: FarGround, facade: THREE.Material) {
    const blocks = new Map<string, Mesher>(), at = (x: number, z: number) => { const key = `${Math.floor(x / BLOCK)},${Math.floor(z / BLOCK)}`; let m = blocks.get(key); if (!m) blocks.set(key, (m = new Mesher())); return m; };
    for (const [h, kind, x, z, ...steps] of g.far.houses) {
      let ring: [number, number][] = [[x, z]]; for (let k = 0, u = x, v = z; k < steps.length; k += 2) ring.push([u += steps[k], v += steps[k + 1]]);
      if (area(ring) < 0) ring = ring.reverse();
      const level = ring.map((p) => g.at(...p)).filter((v) => !Number.isNaN(v)), m = at(x, z), r = (k: number) => hash(x, z, k); if (!level.length) continue;
      const base = Math.max(1, level.reduce((s, v) => s + v, 0) / level.length), foot = Math.max(-1, Math.min(...level) - 2), top = base + h, seed = r(3);
      const sort = kind === 2 ? (r(1) < 0.55 ? 'wood' : 'plaster') : kind === 1 ? (h > 45 ? 'glass' : r(1) < 0.4 ? 'brick' : r(1) < 0.75 ? 'concrete' : 'glass') : r(1) < 0.5 ? 'plaster' : r(1) < 0.75 ? 'brick' : 'concrete';
      const colours = PALETTE[sort], colour = new THREE.Color(colours[Math.floor(r(2) * colours.length)]), floor = kind === 1 ? 3.6 : 3, era = kind === 1 ? 2 + Math.round(r(4)) : Math.floor(r(4) * 4);
      if (sort === 'glass') colour.lerp(new THREE.Color('#5c6468'), 0.65);
      const style = [kind === 1 ? STYLE.work : STYLE.home, TEXTURE[sort] + 16 * era, seed], box = rectangle(ring), gabled = kind === 2 && ring.length < 7, rows = Math.max(1, Math.round((h - 0.8) / floor));
      ring.forEach(([ax, az], k) => {
        const [bx, bz] = ring[(k + 1) % ring.length], long = Math.hypot(bx - ax, bz - az); if (long < 0.5) return;
        const bay = long > 2.4 ? long / Math.max(1, Math.round(long / 3.2)) : 0, n = [(bz - az) / long, 0, -(bx - ax) / long];
        m.quad([[ax, foot, az], [ax, top, az], [bx, top, bz], [bx, foot, bz]], n, colour, [[0, foot], [0, top], [long, top], [long, foot]].map(([u, y]) => [u, y - base - 0.6, bay, (h - 0.6) / rows]), style);
      });
      const roof = new THREE.Color(gabled ? ['#8a4a38', '#4a4745', '#54585a', '#3b3b3d'][Math.floor(r(5) * 4)] : ['#4b4c4e', '#5a5855', '#6d6a65'][Math.floor(r(5) * 3)]);
      if (gabled) {
        const rise = box.w * 0.6, p = (s: number, t: number, y: number) => [box.cx + box.ux * s - box.uz * t, y, box.cz + box.uz * s + box.ux * t], l = box.l + 0.4, w = box.w + 0.4;
        for (const t of [-1, 1]) m.face([p(-l, t * w, top - 0.2), p(l, t * w, top - 0.2), p(l, 0, top + rise), p(-l, 0, top + rise)], roof, [STYLE.sheet, 0, seed]);
        for (const e of [-1, 1]) m.face([p(e * box.l, -box.w, top), p(e * box.l, box.w, top), p(e * box.l, 0, top + rise)], colour, [STYLE.plain, TEXTURE[sort], seed], false);
      } else {
        const flat = ring.map((q) => new THREE.Vector2(...q));
        for (const t of THREE.ShapeUtils.triangulateShape(flat, [])) m.face(t.map((k) => [flat[k].x, top, flat[k].y]), roof, [STYLE.roof, 0, seed]);
        // Machine rooms and lift tops break the line of the roof.
        if (h > 14 && box.w > 6 && ring.length < 9) block(m, box.cx + box.ux * box.l * (r(6) - 0.5), box.cz + box.uz * box.l * (r(6) - 0.5), box.ux, box.uz, Math.min(5, box.l * 0.3), 2.4, top - 0.1, top + 2.8, colour, seed);
      }
    }
    const lights: number[] = [], ball = new THREE.IcosahedronGeometry(1.1, 1).getAttribute('position').array;
    for (const [x, z, r, h, kind] of g.far.towers) {
      const y = Math.max(0.5, g.at(x, z) || 0.5), slim = kind === 'chimney' ? 0.72 : kind === 'mast' ? 0.5 : kind === 'lighthouse' ? 0.7 : 1, colour = new THREE.Color(kind === 'mast' ? '#8d8f8e' : kind === 'lighthouse' ? '#9c4a3a' : kind === 'gasometer' ? '#7d5a48' : '#bdb9b0');
      // A water tower is a wide bowl on a slender foot.
      if (kind === 'water_tower') { drum(at(x, z), x, z, y - 2, y + h * 0.72, r * 0.38, r * 0.38, colour); drum(at(x, z), x, z, y + h * 0.72, y + h * 0.86, r * 0.38, r, colour); drum(at(x, z), x, z, y + h * 0.86, y + h, r, r, colour); }
      else drum(at(x, z), x, z, y - 2, y + h, r, r * slim, colour);
      if (h > 60) for (const [a, b] of h > 90 ? [[1, 1], [0.55, 1]] : [[1, 1]]) for (const s of [-1, 1]) for (let k = 0; k < ball.length; k += 3) lights.push(x + s * r * b * slim + ball[k], y + h * a + 0.6 + ball[k + 1], z + ball[k + 2]);
    }
    for (const m of blocks.values()) { const mesh = new THREE.Mesh(m.geometry(), facade); mesh.receiveShadow = true; this.group.add(mesh); }
    const red = new THREE.BufferGeometry(); red.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3)); this.group.add(new THREE.Mesh(red, this.beacons));
  }

  /** Bridges between the islands, and the motorway on its way west. */
  private spans(world: World, g: FarGround, facade: THREE.Material) {
    const { half } = world, m = new Mesher(), top = new THREE.Color('#55565a'), side = new THREE.Color('#a9a7a0');
    const level = (x: number, z: number) => { const e = half - 1.5; return Math.max(Math.abs(x), Math.abs(z)) < half + 4 ? (this.terrain.deck(Math.max(-e, Math.min(e, x)), Math.max(-e, Math.min(e, z))) ?? this.terrain.ground(Math.max(-e, Math.min(e, x)), Math.max(-e, Math.min(e, z)))) : Math.max(1.4, g.at(x, z) || 1.4); };
    for (const [w, wet, ...q] of g.far.spans) {
      if (world.area === 'kuusisaari' && wet && Math.hypot((q[0] + q[2]) / 2 + 835, (q[1] + q[3]) / 2 - 52) < 6) continue; // Otaniemensilta: north/bridges.ts
      const p: [number, number, number][] = []; let long = 0;
      for (let k = 0; k < q.length; k += 2) { if (k) long += Math.hypot(q[k] - q[k - 2], q[k + 1] - q[k - 1]); p.push([q[k], q[k + 1], long]); }
      const a = level(p[0][0], p[0][1]), b = level(p[p.length - 1][0], p[p.length - 1][1]), rise = wet ? Math.min(4.5, long * 0.022) : 0, h = (s: number) => { const t = s / long; return a + (b - a) * t + 4 * rise * t * (1 - t) + 0.3; }, thick = w > 5 ? 1.5 : 0.6;
      let next = 18;
      for (let k = 1; k < p.length; k++) {
        const [x0, z0, s0] = p[k - 1], [x1, z1, s1] = p[k], l = s1 - s0; if (l < 0.5) continue;
        const ux = (x1 - x0) / l, uz = (z1 - z0) / l, n = Math.max(1, Math.round(l / 20));
        for (let i = 0; i < n; i++) {
          const f = s0 + (l * i) / n, t = s0 + (l * (i + 1)) / n, at = (s: number, o: number, y: number) => [x0 + ux * (s - s0) - uz * o, (wet ? h(s) : level(x0 + ux * (s - s0), z0 + uz * (s - s0)) + 0.3) + y, z0 + uz * (s - s0) + ux * o], e = w / 2;
          m.face([at(f, -e, 0), at(t, -e, 0), at(t, e, 0), at(f, e, 0)], top, [STYLE.plain, 2, 0]);
          for (const o of [-e, e]) m.face([at(f, o, wet ? 0.8 : 0), at(t, o, wet ? 0.8 : 0), at(t, o, -thick), at(f, o, -thick)], side, [STYLE.plain, 2, 0], false);
          if (wet) m.face([at(f, -e, -thick), at(t, -e, -thick), at(t, e, -thick), at(f, e, -thick)], side, [STYLE.plain, 2, 0], false);
        }
        if (wet) for (; next < s1 && next < long - 8; next += 30) if (next >= s0) block(m, x0 + ux * (next - s0), z0 + uz * (next - s0), -uz, ux, w * 0.36, 0.6, -3, h(next) - thick, side, 0);
      }
    }
    if (!m.pos.length) return;
    const mesh = new THREE.Mesh(m.geometry(), facade); mesh.receiveShadow = true; this.group.add(mesh);
  }
}

/** A plain box: middle, long axis, half length and half width. */
function block(m: Mesher, x: number, z: number, ux: number, uz: number, l: number, w: number, y0: number, y1: number, c: THREE.Color, seed: number) {
  const p = [[-l, -w], [l, -w], [l, w], [-l, w]].map(([s, t]) => [x + ux * s - uz * t, z + uz * s + ux * t]);
  p.forEach(([ax, az], k) => { const [bx, bz] = p[(k + 1) % 4]; m.face([[ax, y0, az], [ax, y1, az], [bx, y1, bz], [bx, y0, bz]], c, [STYLE.plain, 2, seed], false); });
  m.face(p.map(([a, b]) => [a, y1, b]), c, [STYLE.roof, 0, seed]);
}
function drum(m: Mesher, x: number, z: number, y0: number, y1: number, r0: number, r1: number, c: THREE.Color) {
  const n = 16, at = (k: number, r: number, y: number) => [x + Math.cos((k / n) * 2 * Math.PI) * r, y, z + Math.sin((k / n) * 2 * Math.PI) * r];
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * 2 * Math.PI, u = [k, k, k + 1, k + 1].map((q) => (q / n) * 2 * Math.PI * r0);
    m.quad([at(k, r0, y0), at(k, r1, y1), at(k + 1, r1, y1), at(k + 1, r0, y0)], [Math.cos(a), 0, Math.sin(a)], c, [[u[0], 0, 0, 3], [u[1], y1 - y0, 0, 3], [u[2], y1 - y0, 0, 3], [u[3], 0, 0, 3]], [STYLE.plain, 2, 0]);
    m.face([[x, y1, z], at(k, r1, y1), at(k + 1, r1, y1)], c, [STYLE.roof, 0, 0]);
  }
}
