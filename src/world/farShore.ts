// The land across the water, outside the mapped area: Espoo, Kuusisaari, Munkkiniemi, Seurasaari, the city and the outer islands.
// Made from what tools/map/far.py keeps: heights every 20 m whose zero line is the shore, how high the trees grow, outlines of houses,
// chimneys and bridges. Nobody gets there, so all of it is plain: pictures of trees, walls with painted windows, a rough ground.
import { begin, type Later, type Parts } from './parts';
import * as THREE from 'three';
import { area, Mesher, PALETTE, rectangle } from './buildings';
import type { World } from './data';
import type { Plants } from './plants';
import { STYLE, TEXTURE } from './styles';
import { WATER } from './surfaces';
import { inRing, type Terrain } from './terrain';

/** Direction, colour of the glass, its share of the front, metres from one line to the next, and colour of the narrow ends. */
type Lines = ['sheer'] | ['level' | 'upright', string, number, number, string?];

export interface Far {
  /** North-west corner, metres between points, and squares each way. */
  x: number; z: number; step: number; w: number; h: number;
  /** A character per point: height, see `heightOf`; and per square: -1 nothing, 0 open, 1 to 4 woods by height, 5 streets and yards, 6 to 9 gardens by the height of their trees. */
  ground: string; cover: string;
  /** Height, kind (0 homes, 1 work, 2 villa), first corner, then steps from corner to corner. */
  houses: number[][];
  /** Houses as our own maps next door have them, or known by sight (tools/map/seen.py): number in `houses`, material, colour or '', and how the lines of its fronts run. */
  looks?: [number, string, string, Lines?][];
  /** x, z, radius, height, kind. */
  towers: [number, number, number, number, string][];
  /** Width, 1 for a bridge or 0 for a road, then points. */
  spans: number[][];
}

const code = (s: string, k: number) => { const c = s.charCodeAt(k); return (c > 92 ? c - 1 : c) - 55; };
const hash = (x: number, z: number, k = 0) => { const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };
/** Metres across a square of land that is drawn or left out as one. */
const BLOCK = 800;
/** Pieces of a side of a square where it lies along the map. */
const PIECES = 5;
const WOODS = [0, 6.5, 12.5, 17, 21.5];

/** Heights of the far land; NaN where there is none to be seen. */
export class FarGround {
  /** Points along the map, which take over its height there. */
  readonly rim = new Map<number, number>();
  constructor(readonly far: Far) {}
  /** Height at a point of the grid. */
  node(i: number, j: number) {
    const { w, h, ground } = this.far; if (i < 0 || j < 0 || i > w || j > h) return NaN;
    const at = j * (w + 1) + i, rim = this.rim.get(at); if (rim !== undefined) return rim;
    const t = code(ground, at); return t === -20 ? NaN : (t * Math.abs(t)) / 78;
  }
  at(x: number, z: number) {
    const u = (x - this.far.x) / this.far.step, v = (z - this.far.z) / this.far.step, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
    return (this.node(i, j) * (1 - f) + this.node(i + 1, j) * f) * (1 - g) + (this.node(i, j + 1) * (1 - f) + this.node(i + 1, j + 1) * f) * g;
  }
  /** Height of the land as drawn: each square is two flat triangles. */
  drawn(x: number, z: number) {
    const u = (x - this.far.x) / this.far.step, v = (z - this.far.z) / this.far.step, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, a = this.node(i, j), c = this.node(i + 1, j + 1);
    return f < g ? a + (this.node(i, j + 1) - a) * g + (c - this.node(i, j + 1)) * f : a + (this.node(i + 1, j) - a) * f + (c - this.node(i + 1, j)) * g;
  }
  cover(i: number, j: number) { const { w, h, cover } = this.far; return i < 0 || j < 0 || i >= w || j >= h ? -1 : code(cover, j * w + i); }
}

export class FarShore {
  readonly group = new THREE.Group();
  private woods: { mesh: THREE.InstancedMesh; all: number }[] = [];
  private beacons = new THREE.MeshBasicMaterial({ color: '#000000', toneMapped: false });

  constructor(world: World, private terrain: Terrain, facade: THREE.Material, plants: Plants, noise: THREE.Texture, later?: Later) { begin(this.raise(world, facade, plants, noise), later); }
  private *raise(world: World, facade: THREE.Material, plants: Plants, noise: THREE.Texture): Parts {
    if (!world.far) return;
    const g = new FarGround(world.far);
    yield* this.land(g, world.half, noise); yield; yield* this.trees(g, plants); yield; yield* this.houses(g, facade); yield; this.spans(world, g, facade); yield;
    this.group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  }

  /** 0 by day to 1 at night. */
  set night(on: number) { this.beacons.color.setRGB(3.2 * on, 0.12 * on, 0.06 * on); }
  /** The share of the trees to draw. */
  set share(s: number) { for (const w of this.woods) w.mesh.count = Math.ceil(w.all * s); }

  /** The map's own height at its edge, or none away from it. The edge is not always the side of the square (`known` in tools/map/area.py): beyond it the map has only water. */
  private edge(x: number, z: number, height: (x: number, z: number) => number, half: number): number | null {
    for (const [a, b] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) { const u = x + a, v = z + b; if (Math.max(Math.abs(u), Math.abs(v)) < half && this.terrain.surface(u, v) !== WATER) return height(u, v); }
    return null;
  }

  private *land(g: FarGround, half: number, noise: THREE.Texture): Parts {
    const { far } = g, blocks = new Map<string, { pos: number[]; nor: number[]; col: number[] }>(), c = new THREE.Color();
    const tone = ['#4f5a33', '#3f4628', '#3a4226', '#363d24', '#343a23', '#77756f'].map((v) => new THREE.Color(v));
    // Where the far land meets the map, it takes over the map's own height.
    const open = (i: number, j: number) => g.cover(i, j) < 0, own = (x: number, z: number) => this.edge(x, z, (u, v) => this.terrain.ground(u, v), half);
    for (let j = 0; j <= far.h; j++) for (let i = 0; i <= far.w; i++) {
      const shut = [[i, j], [i - 1, j], [i, j - 1], [i - 1, j - 1]].filter(([a, b]) => open(a, b)).length; if (!shut || shut === 4 || !(g.node(i, j) > 0)) continue;
      const at = own(far.x + i * far.step, far.z + j * far.step); if (at != null) g.rim.set(j * (far.w + 1) + i, at - 0.05);
    }
    const normal = (i: number, j: number) => { const y = g.node(i, j), or = (v: number) => (Number.isNaN(v) ? y : v); return new THREE.Vector3(or(g.node(i - 1, j)) - or(g.node(i + 1, j)), 2 * far.step, or(g.node(i, j - 1)) - or(g.node(i, j + 1))).normalize(); };
    for (let j = 0; j < far.h; j++) for (let i = 0; i < far.w; i++) {
      if (!(i & 31)) yield;
      const kind = g.cover(i, j); if (kind < 0) continue;
      const corners = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]] as const, y = corners.map(([a, b]) => g.node(a, b));
      if (y.some(Number.isNaN) || Math.max(...y) < -1.5) continue;
      const key = `${Math.floor((far.x + i * far.step) / BLOCK)},${Math.floor((far.z + j * far.step) / BLOCK)}`;
      let t = blocks.get(key); if (!t) blocks.set(key, (t = { pos: [], nor: [], col: [] }));
      const put = ([x, h, z]: number[], n: THREE.Vector3, tint: THREE.Color) => { t.pos.push(x, h, z); t.nor.push(n.x, n.y, n.z); t.col.push(tint.r, tint.g, tint.b); };
      const spots = corners.map(([a, b], k) => {
        // Each corner is a mean of the squares round it, so that no square shows.
        c.setRGB(0, 0, 0); let m = 0; for (const [p, q] of [[a, b], [a - 1, b], [a, b - 1], [a - 1, b - 1]]) { const v = g.cover(p, q); if (v >= 0) { c.add(tone[v > 5 ? 0 : v]); m++; } }
        return { p: [far.x + a * far.step, y[k], far.z + b * far.step], n: normal(a, b), c: c.clone().multiplyScalar(1 / m) };
      });
      // Along the map the ground is known every few metres: there the square follows it, with a face below its rim, or one looks through the gap at the sea.
      const seam = [[i - 1, j], [i, j + 1], [i + 1, j], [i, j - 1]].map(([p, q], k) => {
        const a = spots[k].p, b = spots[(k + 1) % 4].p; if (!open(p, q) || own((a[0] + b[0]) / 2, (a[2] + b[2]) / 2) == null) return null;
        return Array.from({ length: PIECES + 1 }, (_, s) => { const f = s / PIECES, x = a[0] + (b[0] - a[0]) * f, z = a[2] + (b[2] - a[2]) * f, h = s % PIECES ? own(x, z) : null; return [x, h == null ? a[1] + (b[1] - a[1]) * f : h - 0.05, z]; });
      });
      if (seam.every((l) => !l)) { for (const k of [0, 1, 2, 0, 2, 3]) put(spots[k].p, spots[k].n, spots[k].c); continue; }
      const mid = { p: [0, 1, 2].map((k) => spots.reduce((s, q) => s + q.p[k] / 4, 0)), n: spots.reduce((v, q) => v.add(q.n), new THREE.Vector3()).normalize(), c: spots.reduce((v, q) => v.add(q.c), new THREE.Color(0, 0, 0)).multiplyScalar(0.25) };
      for (let k = 0; k < 4; k++) {
        const a = spots[k], b = spots[(k + 1) % 4], line = seam[k] ?? [a.p, b.p];
        for (let s = 1; s < line.length; s++) {
          const p = line[s - 1], q = line[s]; put(p, a.n, a.c); put(q, b.n, b.c); put(mid.p, mid.n, mid.c);
          if (seam[k]) { const down = ([x, h, z]: number[]) => [x, h - 1.5, z]; for (const v of [p, down(q), q, p, down(p), down(q)]) put(v, a.n, a.c); }
        }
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

  private *trees(g: FarGround, plants: Plants): Parts {
    const { far } = g, blocks = new Map<string, Parameters<Plants['beyond']>[0]>();
    // Squares of 4 m that a road or a bridge takes up: no tree stands there.
    const taken = new Set<string>(), square = (x: number, z: number) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
    for (const [w, , ...q] of far.spans) for (let k = 2; k < q.length; k += 2) {
      const dx = q[k] - q[k - 2], dz = q[k + 1] - q[k - 1], l = Math.hypot(dx, dz) || 1, e = w / 2 + 2;
      for (let s = 0; s <= l; s += 3) for (let o = -e; o <= e; o += 2) taken.add(square(q[k - 2] + (dx * s - dz * o) / l, q[k - 1] + (dz * s + dx * o) / l));
    }
    for (const [, , x, z, ...steps] of far.houses) {
      const ring: [number, number][] = [[x, z]]; for (let k = 0; k < steps.length; k += 2) { const [u, v] = ring[ring.length - 1]; ring.push([u + steps[k], v + steps[k + 1]]); }
      const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
      for (let u = Math.floor((Math.min(...xs) - 1) / 4) * 4 + 2; u < Math.max(...xs) + 3; u += 4) for (let v = Math.floor((Math.min(...zs) - 1) / 4) * 4 + 2; v < Math.max(...zs) + 3; v += 4) if (inRing(u, v, ring) || ring.some(([a, b]) => Math.hypot(a - u, b - v) < 3)) taken.add(square(u, v));
    }
    for (let j = 0; j < far.h; j++) for (let i = 0; i < far.w; i++) {
      if (!(i & 31)) yield;
      const kind = g.cover(i, j), x0 = far.x + i * far.step, z0 = far.z + j * far.step; if (kind < 1 && !(kind === 0 && hash(x0, z0, 9) < 0.16) && !(kind === 5 && hash(x0, z0, 9) < 0.3)) continue;
      const key = `${Math.floor(x0 / BLOCK)},${Math.floor(z0 / BLOCK)}`, wood = kind > 0 && kind < 5, rim = wood && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const k = g.cover(i + a, j + b); return k < 1 || k > 4; });
      let list = blocks.get(key); if (!list) blocks.set(key, (list = []));
      const add = (k: number, h: number, sort: World['trees'][number][2]) => { const x = x0 + hash(x0, z0, k) * far.step, z = z0 + hash(z0, x0, k + 0.5) * far.step, y = g.at(x, z); if (y > 0.45 && !taken.has(square(x, z))) list.push([x, z, sort, h, y]); };
      const n = kind > 5 ? 2 : !wood ? 1 : kind === 1 ? 6 : 5;
      for (let k = 0; k < n; k++) {
        // Pines on the dry and rocky ground, birches and other leafy trees elsewhere, changing slowly from wood to wood.
        const slow = 0.5 + 0.25 * (Math.sin(x0 * 0.0071 + z0 * 0.0043) + Math.sin(z0 * 0.0093 - x0 * 0.0031)), r = hash(x0, z0, k + 20), h = (wood ? WOODS[kind] : kind > 5 ? WOODS[kind - 5] : 8) * (0.72 + 0.5 * hash(x0, z0, k + 40));
        add(k, h, h < 7 ? (r < 0.4 ? 'alder' : r < 0.7 ? 'birch' : 'leaf') : r < 0.18 + 0.45 * slow ? 'pine' : r < 0.32 + 0.42 * slow ? 'spruce' : r < 0.78 ? 'birch' : 'leaf');
      }
      if (rim) for (let k = 0; k < 4; k++) add(k + 60, 2 + 2.5 * hash(x0, z0, k + 70), k % 2 ? 'bush' : 'alder');
    }
    for (const list of blocks.values()) if (list.length) {
      // In no order, so that the first of them are a thinner wood.
      list.sort((a, b) => hash(a[0], a[1], 3) - hash(b[0], b[1], 3));
      const mesh = plants.beyond(list); this.group.add(mesh); this.woods.push({ mesh, all: list.length }); yield;
    }
  }

  private *houses(g: FarGround, facade: THREE.Material): Parts {
    const blocks = new Map<string, Mesher>(), at = (x: number, z: number) => { const key = `${Math.floor(x / BLOCK)},${Math.floor(z / BLOCK)}`; let m = blocks.get(key); if (!m) blocks.set(key, (m = new Mesher())); return m; };
    const looks = new Map((g.far.looks ?? []).map(([k, stuff, c, lines]) => [k, [stuff, c, lines] as const]));
    for (const [nth, [h, kind, x, z, ...steps]] of g.far.houses.entries()) {
      if (!(nth & 31)) yield;
      const look = looks.get(nth);
      let ring: [number, number][] = [[x, z]]; for (let k = 0, u = x, v = z; k < steps.length; k += 2) ring.push([u += steps[k], v += steps[k + 1]]);
      if (area(ring) < 0) ring = ring.reverse();
      const level = ring.map((p) => g.at(...p)).filter((v) => !Number.isNaN(v)), m = at(x, z), r = (k: number) => hash(x, z, k); if (!level.length) continue;
      const base = Math.max(1, level.reduce((s, v) => s + v, 0) / level.length), foot = Math.max(-1, Math.min(...level) - 2), top = base + h, seed = r(3);
      const sort = look ? (look[0] as keyof typeof PALETTE & keyof typeof TEXTURE) : kind === 2 ? (r(1) < 0.55 ? 'wood' : 'plaster') : kind === 1 ? (h > 45 ? 'glass' : r(1) < 0.4 ? 'brick' : r(1) < 0.75 ? 'concrete' : 'glass') : r(1) < 0.5 ? 'plaster' : r(1) < 0.75 ? 'brick' : 'concrete';
      const colours = PALETTE[sort], colour = new THREE.Color(colours[Math.floor(r(2) * colours.length)]), floor = kind === 1 ? 3.6 : 3, era = kind === 1 ? 2 + Math.round(r(4)) : Math.floor(r(4) * 4);
      if (look?.[1]) colour.set(look[1]); else if (sort === 'glass') colour.lerp(new THREE.Color('#5c6468'), 0.65);
      const style = [kind === 1 ? STYLE.work : STYLE.home, TEXTURE[sort] + 16 * era, seed], box = rectangle(ring), gabled = kind === 2 && ring.length < 7, rows = Math.max(1, Math.round((h - 0.8) / floor));
      ring.forEach(([ax, az], k) => {
        const [bx, bz] = ring[(k + 1) % ring.length], long = Math.hypot(bx - ax, bz - az); if (long < 0.5) return;
        if (look?.[2]) { front(m, [ax, az], [bx, bz], foot, base, top, colour, look[2], seed, long < box.w * 1.5 && box.l > box.w * 1.3); return; }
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
    const { half } = world, m = new Mesher(), top = new THREE.Color('#55565a'), side = new THREE.Color('#a9a7a0'), verge = new THREE.Color('#6b6a5c');
    const own = (x: number, z: number) => { const e = half - 1.5, u = Math.max(-e, Math.min(e, x)), v = Math.max(-e, Math.min(e, z)); return Math.hypot(u - x, v - z) < 5.5 ? this.terrain.deck(u, v) ?? this.edge(u, v, (a, b) => this.terrain.street(a, b), half) : null; };
    const level = (x: number, z: number) => own(x, z) ?? Math.max(1.4, g.at(x, z) || 1.4), road = (x: number, z: number) => own(x, z) ?? Math.max(0.6, g.drawn(x, z) || 0.6) + 0.12;
    // Where one can ride, in squares of 100 m: a road near one of them is seen close by.
    const ways = [...new Set(world.nodes.map(([x, z]) => `${Math.round(x / 100)},${Math.round(z / 100)}`))].map((k) => k.split(',').map((v) => Number(v) * 100)), beyond = (x: number, z: number) => ways.reduce((d, [a, b]) => Math.min(d, Math.hypot(a - x, b - z)), Infinity);
    for (const [w, wet, ...q] of g.far.spans) {
      if (world.area === 'kuusisaari' && wet && Math.hypot((q[0] + q[2]) / 2 + 835, (q[1] + q[3]) / 2 - 52) < 6) continue; // Otaniemensilta: north/bridges.ts
      const p: [number, number, number][] = []; let long = 0;
      for (let k = 0; k < q.length; k += 2) { if (k) long += Math.hypot(q[k] - q[k - 2], q[k + 1] - q[k - 1]); p.push([q[k], q[k + 1], long]); }
      const a = level(p[0][0], p[0][1]), b = level(p[p.length - 1][0], p[p.length - 1][1]), rise = wet ? Math.min(4.5, long * 0.022) : 0, h = (s: number) => { const t = s / long; return a + (b - a) * t + 4 * rise * t * (1 - t) + 0.3; }, thick = w > 5 ? 1.5 : 0.6;
      let next = 18;
      for (let k = 1; k < p.length; k++) {
        const [x0, z0, s0] = p[k - 1], [x1, z1, s1] = p[k], l = s1 - s0; if (l < 0.5) continue;
        const ux = (x1 - x0) / l, uz = (z1 - z0) / l, close = !wet && beyond(x0, z0) < 700, n = Math.max(1, Math.round(l / (close ? 5 : 20))); // short pieces and sides where one sees them: in long ones the ground between their ends comes up through the road
        for (let i = 0; i < n; i++) {
          const f = s0 + (l * i) / n, t = s0 + (l * (i + 1)) / n, e = w / 2, deep = wet ? thick : 0.3, high = (s: number) => (wet ? h(s) : Math.max(...[-e, 0, e].flatMap((o) => (close ? [-2.5, 0, 2.5] : [0]).map((d) => road(x0 + ux * (s + d - s0) - uz * o, z0 + uz * (s + d - s0) + ux * o))))), hf = high(f), ht = high(t), at = (s: number, o: number, y: number) => [x0 + ux * (s - s0) - uz * o, (s === f ? hf : ht) + y, z0 + uz * (s - s0) + ux * o]; // on land as high as the ground across its whole width
          m.face([at(f, -e, 0), at(t, -e, 0), at(t, e, 0), at(f, e, 0)], top, [STYLE.plain, 2, 0]);
          if (wet || close) for (const o of [-e, e]) m.face([at(f, o, wet ? 0.8 : 0), at(t, o, wet ? 0.8 : 0), at(t, o, -deep), at(f, o, -deep)], wet ? side : verge, [STYLE.plain, 2, 0], false);
          if (wet) m.face([at(f, -e, -thick), at(t, -e, -thick), at(t, e, -thick), at(f, e, -thick)], side, [STYLE.plain, 2, 0], false);
        }
        if (wet) for (; next < s1 && next < long - 8; next += 30) if (next >= s0) block(m, x0 + ux * (next - s0), z0 + uz * (next - s0), -uz, ux, w * 0.36, 0.6, -3, h(next) - thick, side, 0);
      }
    }
    if (!m.pos.length) return;
    const mesh = new THREE.Mesh(m.geometry(), facade); mesh.receiveShadow = true; this.group.add(mesh);
  }
}

/** One side of a house known by sight, from `a` to `b`: from this far one sees how its lines run, not what is behind them. */
function front(m: Mesher, a: number[], b: number[], foot: number, base: number, top: number, colour: THREE.Color, lines: Lines, seed: number, end: boolean) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / long, uz = (b[1] - a[1]) / long;
  const pane = (u0: number, u1: number, y0: number, y1: number, o: number, c: THREE.Color, style: number[], bay = 0, floor = 3) => {
    const at = (u: number, y: number) => [a[0] + ux * u + uz * o, y, a[1] + uz * u - ux * o];
    m.quad([at(u0, y0), at(u0, y1), at(u1, y1), at(u1, y0)], [uz, 0, -ux], c, [[u0, y0 - base, bay, floor], [u0, y1 - base, bay, floor], [u1, y1 - base, bay, floor], [u1, y0 - base, bay, floor]], style);
  };
  const glazed = [STYLE.glazed, 3, seed];
  if (lines[0] === 'sheer') { pane(0, long, foot, top, 0, colour, glazed, 1.4, 3.75); return; }
  const [way, tint, share, gap, ends] = lines, glass = new THREE.Color(tint), wall = end && ends ? new THREE.Color(ends) : colour;
  pane(0, long, foot, top, 0, wall, [STYLE.plain, 2, seed]); if (long < 2 || (end && ends)) return;
  // A hand's breadth before the wall: closer, the two would flicker at this distance.
  if (way === 'level') { const n = Math.max(1, Math.round((top - base - 1) / gap)), h = (top - base - 1) / n; for (let k = 0; k < n; k++) { const y = base + h * (k + 0.55); pane(0.5, long - 0.5, y - (h * share) / 2, y + (h * share) / 2, 0.12, glass, glazed, 1.4, h); } }
  else { const n = Math.max(1, Math.round(long / gap)), w = long / n, y1 = top - Math.min(3, (top - base) * 0.08); for (let k = 0; k < n; k++) pane(w * (k + 0.5 - share / 2), w * (k + 0.5 + share / 2), base + 0.5, y1, 0.12, glass, glazed, 1.3, 3.72); }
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
