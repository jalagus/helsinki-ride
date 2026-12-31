// The land across the water, outside the world one can ride in: Espoo, Kuusisaari, Munkkiniemi, Seurasaari, the city and the outer islands.
// Made from what tools/map/far.py keeps: heights every 20 m whose zero line is the shore, how high the trees grow, outlines of houses,
// chimneys and bridges. Nobody gets there, so all of it is plain: pictures of trees, walls with painted windows, a rough ground.
import { FLAG, named } from '../draw/kinds';
import { begin, type Later, type Parts } from './parts';
import * as THREE from 'three';
import { area, Mesher, PALETTE, rectangle } from './buildings';
import type { World } from './data';
import type { Plants } from './plants';
import { STYLE, TEXTURE } from './styles';
import { spot, type Facts } from './facts';
import { inRing } from './terrain';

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
  /** Squares that belong to the world in part: which one, and which quarters do (1 north-west, 2 north-east, 4 south-west, 8 south-east). */
  mixed?: [number, number, number][];
}
/** The height of the world's own ground, and of its streets and decks, where the far land begins; null elsewhere. `kind` is 1 where that ground is green, -1 where it is paved, 0 for the rest. */
export interface Edge { ground(x: number, z: number): number | null; street(x: number, z: number): number | null; kind(x: number, z: number): number }
/** As it was written down when the world was made. */
export const knownEdge = (rim: Facts['rim']): Edge => ({ ground: (x, z) => rim[spot(x, z)]?.[0] ?? null, street: (x, z) => rim[spot(x, z)]?.[1] ?? null, kind: (x, z) => rim[spot(x, z)]?.[2] ?? 0 });

/** A number from -20 as a character, and back. Heights go by their square root. */
export const letter = (n: number) => String.fromCharCode(n + 55 >= 92 ? n + 56 : n + 55);
export const heightLetter = (y: number) => letter(Number.isNaN(y) ? -20 : Math.max(-19, Math.min(70, Math.round(Math.sign(y) * Math.sqrt(78 * Math.abs(y))))));
const code = (s: string, k: number) => { const c = s.charCodeAt(k); return (c > 92 ? c - 1 : c) - 55; };
const hash = (x: number, z: number, k = 0) => { const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };
/** Metres across a square of land that is drawn or left out as one. */
const BLOCK = 800;
/** Squares of the far ground whose faces are remembered: asking for all of them while the shore is made left 12 MB. */
const KEPT = 4096;
/** Pieces of a side of a square where it lies along the map. */
const PIECES = 5;
const WOODS = [0, 6.5, 12.5, 17, 21.5];

type P3 = [number, number, number];
/** Heights of the far land; NaN where there is none to be seen. */
export class FarGround {
  private mixed: Map<number, number>;
  /** `edge` is the world's own ground where this land begins: the land takes over its height there. */
  constructor(readonly far: Far, private edge?: Edge) { this.mixed = new Map((far.mixed ?? []).map(([i, j, q]) => [j * far.w + i, q])); }
  /** Does a place belong to the world itself, as far as this knows? Open sea counts as well. */
  within(x: number, z: number) {
    const { far } = this, u = (x - far.x) / far.step, v = (z - far.z) / far.step, i = Math.floor(u), j = Math.floor(v); if (this.cover(i, j) < 0) return true;
    const q = this.mixed.get(j * far.w + i); return !!q && !!(q & (1 << ((u - i >= 0.5 ? 1 : 0) + (v - j >= 0.5 ? 2 : 0))));
  }
  /** All squares of land: corner and size. Of those that the world has a part of, the quarters that are left. */
  squares(): [number, number, number][] {
    const { far } = this, { step: s } = far, out: [number, number, number][] = [];
    for (let j = 0; j < far.h; j++) for (let i = 0; i < far.w; i++) {
      if (this.cover(i, j) < 0) continue; const x = far.x + i * s, z = far.z + j * s, q = this.mixed.get(j * far.w + i);
      if (!q) out.push([x, z, s]); else for (let k = 0; k < 4; k++) if (!(q & (1 << k))) out.push([x + (k & 1 ? s / 2 : 0), z + (k & 2 ? s / 2 : 0), s / 2]);
    }
    return out;
  }
  /** Height at a point of the grid. */
  node(i: number, j: number) {
    const { w, h, ground } = this.far; if (i < 0 || j < 0 || i > w || j > h) return NaN;
    const t = code(ground, j * (w + 1) + i); return t === -20 ? NaN : (t * Math.abs(t)) / 78;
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
  /** Height of a corner of a square. */
  private corner(x: number, z: number) {
    const own = this.edge && [[1, 1], [-1, 1], [1, -1], [-1, -1]].some(([a, b]) => this.within(x + a, z + b)) ? this.edge.ground(x, z) : null; return own == null ? this.at(x, z) : own - 0.05;
  }
  /** A square as it is drawn: the heights of its corners, and for each side along the world's edge, where the ground is known every few metres, the points that it follows. */
  square(x0: number, z0: number, size: number): { p: P3[]; seam: (P3[] | null)[] } {
    const p = [[x0, z0], [x0, z0 + size], [x0 + size, z0 + size], [x0 + size, z0]].map(([x, z]): P3 => [x, this.corner(x, z), z]), o = size / 2 + 1, { edge } = this;
    const seam = [[-o, 0], [0, o], [o, 0], [0, -o]].map(([u, v], k) => {
      const a = p[k], b = p[(k + 1) % 4]; if (!edge || !this.within(x0 + size / 2 + u, z0 + size / 2 + v) || edge.ground((a[0] + b[0]) / 2, (a[2] + b[2]) / 2) == null) return null;
      return Array.from({ length: PIECES + 1 }, (_, s): P3 => { const f = s / PIECES, x = a[0] + (b[0] - a[0]) * f, z = a[2] + (b[2] - a[2]) * f, h = s % PIECES ? edge.ground(x, z) : null; return [x, h == null ? a[1] + (b[1] - a[1]) * f : h - 0.05, z]; });
    });
    return { p, seam };
  }
  /** Squares asked for lately. */ private known = new Map<string, P3[][]>();
  /** Height of the land as drawn, along the edge too: whatever stands or drives on it asks this. */
  top(x: number, z: number) {
    if (!this.edge) return this.drawn(x, z);
    const { far } = this, i = Math.floor((x - far.x) / far.step), j = Math.floor((z - far.z) / far.step); if (this.cover(i, j) < 0) return this.drawn(x, z);
    const x1 = far.x + i * far.step, z1 = far.z + j * far.step, half = far.step / 2, q = this.mixed.get(j * far.w + i), size = q ? half : far.step, x0 = q && x >= x1 + half ? x1 + half : x1, z0 = q && z >= z1 + half ? z1 + half : z1;
    if (q && this.within(x, z)) return this.drawn(x, z);
    const key = `${x0},${z0}`; let faces = this.known.get(key);
    if (!faces) { if (this.known.size > KEPT) this.known.clear(); const { p, seam } = this.square(x0, z0, size), mid = [0, 1, 2].map((k) => p.reduce((s, c) => s + c[k] / 4, 0)) as P3; this.known.set(key, (faces = seam.every((l) => !l) ? [[p[0], p[1], p[2]], [p[0], p[2], p[3]]] : p.flatMap((a, k) => { const l = seam[k] ?? [a, p[(k + 1) % 4]]; return l.slice(1).map((b, s) => [l[s], b, mid]); }))); }
    for (const [a, b, c] of faces) {
      const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]), u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return a[1] * u + b[1] * v + c[1] * (1 - u - v);
    }
    return this.drawn(x, z);
  }
  cover(i: number, j: number) { const { w, h, cover } = this.far; return i < 0 || j < 0 || i >= w || j >= h ? -1 : code(cover, j * w + i); }
}

export class FarShore {
  readonly group = new THREE.Group();
  private woods: { mesh: THREE.InstancedMesh; all: number }[] = [];
  private beacons = named(new THREE.MeshBasicMaterial({ color: '#000000', toneMapped: false }), 'plain', { flags: FLAG.plain.light, moves: true });

  /** `nodes` are the junctions one can ride to: what lies near them is seen from close by. */
  constructor(far: Far, private edge: Edge, nodes: World['nodes'], facade: THREE.Material, plants: Pick<Plants, 'beyond'>, noise: THREE.Texture, later?: Later) { begin(this.raise(far, nodes, facade, plants, noise), later); }
  private *raise(far: Far, nodes: World['nodes'], facade: THREE.Material, plants: Pick<Plants, 'beyond'>, noise: THREE.Texture): Parts {
    const g = new FarGround(far, this.edge);
    yield* this.land(g, noise); yield; yield* this.trees(g, plants); yield; yield* this.houses(g, facade); yield; yield* this.spans(nodes, g, facade); yield;
    this.group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  }

  /** 0 by day to 1 at night. */
  set night(on: number) { this.beacons.color.setRGB(3.2 * on, 0.12 * on, 0.06 * on); }
  /** The share of the trees to draw. */
  set share(s: number) { for (const w of this.woods) w.mesh.count = Math.ceil(w.all * s); }

  private *land(g: FarGround, noise: THREE.Texture): Parts {
    const { far } = g, { step } = far, blocks = new Map<string, { pos: number[]; nor: number[]; col: number[]; yard: number[]; kin: number[] }>(), c = new THREE.Color();
    const tone = ['#4f5a33', '#3f4628', '#3a4226', '#363d24', '#343a23', '#77756f'].map((v) => new THREE.Color(v));
    const normal = (x: number, z: number, y: number) => { const or = (u: number, v: number) => { const h = g.at(u, v); return Number.isNaN(h) ? y : h; }; return new THREE.Vector3(or(x - step, z) - or(x + step, z), 2 * step, or(x, z - step) - or(x, z + step)).normalize(); };
    // Each corner is a mean of the squares round it, so that no square shows.
    const tint = (x: number, z: number) => { c.setRGB(0, 0, 0); let m = 0; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const v = g.cover(Math.floor((x + a - far.x) / step), Math.floor((z + b - far.z) / step)); if (v >= 0) { c.add(tone[v > 5 ? 0 : v]); m++; } } return m ? c.clone().multiplyScalar(1 / m) : tone[0].clone(); };
    // How much of the ground round a point lies among houses and streets.
    const yard = (x: number, z: number) => { let m = 0, all = 0; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const v = g.cover(Math.floor((x + a - far.x) / step), Math.floor((z + b - far.z) / step)); if (v >= 0) { all++; if (v === 5) m++; } } return all ? m / all : 0; };
    for (const [n, [x0, z0, size]] of g.squares().entries()) {
      if (!(n & 15)) yield;
      const { p: corners, seam } = g.square(x0, z0, size), y = corners.map((p) => p[1]);
      if (y.some(Number.isNaN) || Math.max(...y) < -1.5) continue;
      const key = `${Math.floor(x0 / BLOCK)},${Math.floor(z0 / BLOCK)}`;
      let t = blocks.get(key); if (!t) blocks.set(key, (t = { pos: [], nor: [], col: [], yard: [], kin: [] }));
      const put = ([x, h, z]: number[], v: THREE.Vector3, tint: THREE.Color) => { t.pos.push(x, h, z); t.nor.push(v.x, v.y, v.z); t.col.push(tint.r, tint.g, tint.b); t.yard.push(yard(x, z)); t.kin.push(this.edge.kind(x, z)); };
      const spots = corners.map((p) => ({ p, n: normal(p[0], p[2], p[1]), c: tint(p[0], p[2]) }));
      // Along the world's edge the ground is known every few metres: there the square follows it, with a face below its rim, or one looks through the gap at the sea.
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
    look.customProgramCacheKey = () => 'far land'; named(look, 'farShore');
    look.onBeforeCompile = (s) => {
      s.uniforms.uNoise = { value: noise };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aYard, aKin; varying float vYard, vKin; varying vec3 vAt, vUpright;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vYard = aYard; vKin = aKin; vUpright = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vYard, vKin; varying vec3 vAt, vUpright; uniform sampler2D uNoise;').replace('#include <color_fragment>', `#include <color_fragment>
        vec4 wide = texture2D(uNoise, vAt.xz * 0.0031), mid = texture2D(uNoise, vAt.xz * 0.017), fine = texture2D(uNoise, vAt.xz * 0.09 + vAt.y * 0.05);
        // From the edge of the world one stands right beside this ground: there it has grain, and grass frays into the paving.
        float near = smoothstep(90.0, 15.0, length(vViewPosition)); vec4 close = texture2D(uNoise, vAt.xz * 0.61 + vAt.y * 0.7), blade = texture2D(uNoise, vAt.xz * 3.7 + vAt.y * 3.1);
        // Tufts, worn spots and gravel a few steps across: what one still sees when the blades run together.
        float mild = smoothstep(260.0, 60.0, length(vViewPosition)); vec4 tuft = texture2D(uNoise, vAt.xz * 0.23 + 0.11 + vAt.y * 0.3);
        // Among houses paving and lawns take turns; nobody paves a hillside.
        float lawn = max(smoothstep(0.985, 0.965, normalize(vUpright).y), smoothstep(0.42, 0.52, texture2D(uNoise, vAt.xz * 0.0063 + 0.37).g + 0.10 * (mid.b - 0.5) + mild * 0.22 * (tuft.g - 0.5) + near * (0.16 * (close.g - 0.5) + 0.12 * (blade.r - 0.5))));
        // Grass and paving of the world itself carry on across its edge and give out raggedly, so that no straight line shows where it ends.
        lawn = mix(lawn, step(0.0, vKin), smoothstep(0.30, 0.55, abs(vKin) + 0.7 * (mid.g - 0.5) + 0.5 * (close.r - 0.5) + 0.3 * (blade.b - 0.5)));
        vec3 turf = mix(vec3(0.092, 0.140, 0.034), vec3(0.150, 0.150, 0.050), near * smoothstep(0.40, 0.65, close.r * 0.6 + mid.g * 0.4));
        turf = mix(turf, mix(vec3(0.165, 0.180, 0.048), vec3(0.235, 0.205, 0.068), smoothstep(0.35, 0.65, mid.r * 0.6 + close.g * 0.4)), smoothstep(0.0, 0.8, vKin));
        diffuseColor.rgb = mix(diffuseColor.rgb, turf, max(vYard, smoothstep(0.2, 0.7, vKin)) * lawn);
        diffuseColor.rgb *= 0.62 + 0.42 * mid.r + 0.34 * fine.g;
        // Bare rock by the water, dark where it is wet, with reeds and grass coming down to it here and there.
        float rock = smoothstep(2.6, 1.0, vAt.y + 2.4 * (wide.r - 0.5) + 2.0 * (mid.g - 0.5));
        vec3 stone = mix(vec3(0.20, 0.17, 0.145), vec3(0.34, 0.30, 0.265), fine.r) * (0.70 + 0.55 * mid.b); vec3 reeds = mix(vec3(0.21, 0.20, 0.085), vec3(0.13, 0.155, 0.055), mid.r);
        // Not where people have laid out yards and streets, unless the water is right there.
        rock *= 1.0 - max(vYard, smoothstep(0.1, 0.6, abs(vKin))) * smoothstep(0.5, 1.0, vAt.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(stone, reeds, smoothstep(0.50, 0.58, wide.g)), rock);
        diffuseColor.rgb *= 1.0 + mild * ((tuft.r - 0.5) * 0.55 + (tuft.b - 0.5) * 0.35) + near * ((close.b - 0.5) * 0.5 + (blade.g - 0.5) * 0.7);
        diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(0.10, 0.42, vAt.y + 0.2 * (fine.b - 0.5)));`);
    };
    for (const t of blocks.values()) {
      const s = new THREE.BufferGeometry();
      s.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3)); s.setAttribute('normal', new THREE.Float32BufferAttribute(t.nor, 3)); s.setAttribute('color', new THREE.Float32BufferAttribute(t.col, 3)); s.setAttribute('aYard', new THREE.Float32BufferAttribute(t.yard, 1)); s.setAttribute('aKin', new THREE.Float32BufferAttribute(t.kin, 1));
      const mesh = new THREE.Mesh(s, look); mesh.receiveShadow = true; this.group.add(mesh);
    }
  }

  private *trees(g: FarGround, plants: Pick<Plants, 'beyond'>): Parts {
    const { far } = g, blocks = new Map<string, Parameters<Plants['beyond']>[0]>();
    // Squares of 4 m that a road or a bridge takes up: no tree stands there.
    const taken = new Set<string>(), square = (x: number, z: number) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
    for (const [n, [w, , ...q]] of far.spans.entries()) { if (!(n & 15)) yield; for (let k = 2; k < q.length; k += 2) {
      const dx = q[k] - q[k - 2], dz = q[k + 1] - q[k - 1], l = Math.hypot(dx, dz) || 1, e = w / 2 + 2;
      for (let s = 0; s <= l; s += 3) for (let o = -e; o <= e; o += 2) taken.add(square(q[k - 2] + (dx * s - dz * o) / l, q[k - 1] + (dz * s + dx * o) / l));
    } }
    for (const [n, [, , x, z, ...steps]] of far.houses.entries()) {
      if (!(n & 31)) yield;
      const ring: [number, number][] = [[x, z]]; for (let k = 0; k < steps.length; k += 2) { const [u, v] = ring[ring.length - 1]; ring.push([u + steps[k], v + steps[k + 1]]); }
      const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
      for (let u = Math.floor((Math.min(...xs) - 1) / 4) * 4 + 2; u < Math.max(...xs) + 3; u += 4) for (let v = Math.floor((Math.min(...zs) - 1) / 4) * 4 + 2; v < Math.max(...zs) + 3; v += 4) if (inRing(u, v, ring) || ring.some(([a, b]) => Math.hypot(a - u, b - v) < 3)) taken.add(square(u, v));
    }
    for (let j = 0; j < far.h; j++) for (let i = 0; i < far.w; i++) {
      if (!(i & 7)) yield;
      const kind = g.cover(i, j), x0 = far.x + i * far.step, z0 = far.z + j * far.step; if (kind < 1 && !(kind === 0 && hash(x0, z0, 9) < 0.16) && !(kind === 5 && hash(x0, z0, 9) < 0.5)) continue;
      const key = `${Math.floor(x0 / BLOCK)},${Math.floor(z0 / BLOCK)}`, wood = kind > 0 && kind < 5, rim = wood && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const k = g.cover(i + a, j + b); return k < 1 || k > 4; });
      let list = blocks.get(key); if (!list) blocks.set(key, (list = []));
      const add = (k: number, h: number, sort: World['trees'][number][2]) => { const x = x0 + hash(x0, z0, k) * far.step, z = z0 + hash(z0, x0, k + 0.5) * far.step, y = g.top(x, z); if (y > 0.45 && !g.within(x, z) && !taken.has(square(x, z))) list.push([x, z, sort, h, y]); };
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
      yield; list.sort((a, b) => hash(a[0], a[1], 3) - hash(b[0], b[1], 3));
      yield; const mesh = plants.beyond(list); this.group.add(mesh); this.woods.push({ mesh, all: list.length }); yield;
    }
  }

  private *houses(g: FarGround, facade: THREE.Material): Parts {
    const blocks = new Map<string, Mesher>(), at = (x: number, z: number) => { const key = `${Math.floor(x / BLOCK)},${Math.floor(z / BLOCK)}`; let m = blocks.get(key); if (!m) blocks.set(key, (m = new Mesher())); return m; };
    const looks = new Map((g.far.looks ?? []).map(([k, stuff, c, lines]) => [k, [stuff, c, lines] as const]));
    for (const [nth, [h, kind, x, z, ...steps]] of g.far.houses.entries()) {
      if (!(nth & 7)) yield;
      const look = looks.get(nth);
      let ring: [number, number][] = [[x, z]]; for (let k = 0, u = x, v = z; k < steps.length; k += 2) ring.push([u += steps[k], v += steps[k + 1]]);
      if (area(ring) < 0) ring = ring.reverse();
      const level = ring.map((p) => g.top(...p)).filter((v) => !Number.isNaN(v)), m = at(x, z), r = (k: number) => hash(x, z, k); if (!level.length) continue;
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
      const y = Math.max(0.5, g.top(x, z) || 0.5), slim = kind === 'chimney' ? 0.72 : kind === 'mast' ? 0.5 : kind === 'lighthouse' ? 0.7 : 1, colour = new THREE.Color(kind === 'mast' ? '#8d8f8e' : kind === 'lighthouse' ? '#9c4a3a' : kind === 'gasometer' ? '#7d5a48' : '#bdb9b0');
      // A water tower is a wide bowl on a slender foot.
      if (kind === 'water_tower') { drum(at(x, z), x, z, y - 2, y + h * 0.72, r * 0.38, r * 0.38, colour); drum(at(x, z), x, z, y + h * 0.72, y + h * 0.86, r * 0.38, r, colour); drum(at(x, z), x, z, y + h * 0.86, y + h, r, r, colour); }
      else drum(at(x, z), x, z, y - 2, y + h, r, r * slim, colour);
      if (h > 60) for (const [a, b] of h > 90 ? [[1, 1], [0.55, 1]] : [[1, 1]]) for (const s of [-1, 1]) for (let k = 0; k < ball.length; k += 3) lights.push(x + s * r * b * slim + ball[k], y + h * a + 0.6 + ball[k + 1], z + ball[k + 2]);
    }
    for (const m of blocks.values()) { yield; const mesh = new THREE.Mesh(m.geometry(), facade); mesh.receiveShadow = true; this.group.add(mesh); }
    const red = new THREE.BufferGeometry(); red.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3)); this.group.add(new THREE.Mesh(red, this.beacons));
  }

  /** Bridges between the islands, and the motorway on its way west. */
  private *spans(nodes: World['nodes'], g: FarGround, facade: THREE.Material): Parts {
    const m = new Mesher(), top = new THREE.Color('#5d5b59'), side = new THREE.Color('#a9a7a0'), verge = new THREE.Color('#6b6a5c');
    const own = (x: number, z: number) => this.edge.street(x, z);
    const level = (x: number, z: number) => own(x, z) ?? Math.max(1.4, g.top(x, z) || 1.4), road = (x: number, z: number) => own(x, z) ?? Math.max(0.6, g.top(x, z) || 0.6) + 0.12;
    // Where one can ride, in squares of 100 m: a road near one of them is seen close by.
    const ways = [...new Set(nodes.map(([x, z]) => `${Math.round(x / 100)},${Math.round(z / 100)}`))].map((k) => k.split(',').map((v) => Number(v) * 100)), beyond = (x: number, z: number) => ways.reduce((d, [a, b]) => Math.min(d, Math.hypot(a - x, b - z)), Infinity);
    for (const [w, wet, ...q] of g.far.spans) {
      yield;
      const p: [number, number, number][] = []; let long = 0;
      for (let k = 0; k < q.length; k += 2) { if (k) long += Math.hypot(q[k] - q[k - 2], q[k + 1] - q[k - 1]); p.push([q[k], q[k + 1], long]); }
      const a = level(p[0][0], p[0][1]), b = level(p[p.length - 1][0], p[p.length - 1][1]), rise = wet ? Math.min(4.5, long * 0.022) : 0, h = (s: number) => { const t = s / long; return a + (b - a) * t + 4 * rise * t * (1 - t) + 0.3; }, thick = w > 5 ? 1.5 : 0.6;
      let next = 18;
      for (let k = 1; k < p.length; k++) {
        const [x0, z0, s0] = p[k - 1], [x1, z1, s1] = p[k], l = s1 - s0; if (l < 0.5) continue;
        const ux = (x1 - x0) / l, uz = (z1 - z0) / l, close = !wet && beyond(x0, z0) < 700, n = Math.max(1, Math.round(l / (!close ? 20 : k === 1 || k === p.length - 1 ? 1.5 : 5))); // short pieces and sides where one sees them: in long ones the ground between their ends comes up through the road
        for (let i = 0; i < n; i++) {
          const f = s0 + (l * i) / n, t = s0 + (l * (i + 1)) / n, e = w / 2, deep = wet ? thick : 0.3, reach = Math.min(2.5, l / n / 2);
          // On land the road leans with the ground, and is lifted where the ground rises between its sides or ends. At the world's edge it takes over the height of the street there.
          const lie = (s: number) => {
            if (wet) return [h(s), h(s)];
            const spot = (o: number, d: number) => [x0 + ux * (s + d - s0) - uz * o, z0 + uz * (s + d - s0) + ux * o] as const, met = [-e, 0, e].map((o) => { const at = spot(o, 0), y = own(...at); return y == null || g.within(...at) ? y : Math.max(y, (g.top(...at) || y) + 0.03); }), free = (o: number) => Math.max(...(close ? [-reach, 0, reach] : [0]).map((d) => road(...spot(o, d))));
            const left = met[0] ?? free(-e), mid = met[1] ?? free(0), right = met[2] ?? free(e), up = Math.max(0, mid - (left + right) / 2); return [left + up, right + up];
          };
          const lf = lie(f), lt = lie(t), at = (s: number, o: number, y: number) => [x0 + ux * (s - s0) - uz * o, (s === f ? lf : lt)[o < 0 ? 0 : 1] + y, z0 + uz * (s - s0) + ux * o];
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
