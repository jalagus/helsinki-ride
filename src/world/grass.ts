// Blades of grass around the camera, on everything that is green. The blades
// are placed on the graphics card: it reads a small map of the ground,
// redrawn as the rider moves, to know what grows where, and the terrain grid
// for height.
import { named } from '../draw/kinds';
import * as THREE from 'three';
import { THROUGH } from './plants';
import type { MapData } from './data';
import { aimBores, BORES, type Bore4, BORE_PARS, boreUniforms } from './lamplight';
import { type Cut, inRing, type Terrain } from './terrain';
import { EDGE_GLSL, type GroundMap } from './groundMap';
import { GREEN_GLSL, SURFACE_COLOURS } from './surfaces';

/** The 1 m heights in centimetres, as a texture. Where the ground has two levels (Lauttis, the manor), those of the upper one inside its outline: that is what one sees. The square metres the outline crosses are split by `walls`. */
export function finer(data: MapData, terrain: Terrain) {
  const n = data.fine ? Math.sqrt(data.fine.length) : 1, h = data.world.half, upper = data.fine ? data.world.upper?.o ?? [] : [], fine = upper.length ? data.fine!.slice() : data.fine;
  for (const o of upper) {
    const xs = o.map((p) => p[0]), zs = o.map((p) => p[1]);
    for (let z = Math.ceil(Math.min(...zs)); z <= Math.max(...zs); z++) for (let x = Math.ceil(Math.min(...xs)); x <= Math.max(...xs); x++) if (inRing(x, z, o)) fine![(z + h) * n + x + h] = data.fine![(z + h) * n + x + h] + step(terrain, x, z);
  }
  const t = new THREE.DataTexture(fine ?? new Int16Array(1), n, n, THREE.RedIntegerFormat, THREE.ShortType);
  t.internalFormat = 'R16I'; t.unpackAlignment = 2;
  t.needsUpdate = true;
  return t;
}

/** How far the upper of two levels lies above the lower one, cm. */
const step = (t: Terrain, x: number, z: number) => Math.round((t.side(x, z, 1) - t.side(x, z, 0)) * 100);
/** The edge of the upper level in the square metres it crosses, as walls: without it the ground rises from the one level to the other over a metre, and blades stand on the face of the wall. */
function edges(data: MapData, terrain: Terrain): Map<number, Pick<Cut, 'ax' | 'az' | 'bx' | 'bz' | 'far'>> {
  const h = data.world.half, wide = 2 * h + 1, out = new Map<number, Pick<Cut, 'ax' | 'az' | 'bx' | 'bz' | 'far'>>(); if (!data.fine) return out;
  for (const o of data.world.upper?.o ?? []) o.forEach(([ax, az], q) => {
    const [bx, bz] = o[(q + 1) % o.length], dx = bx - ax, dz = bz - az, at = [0, 1];
    for (const [a, d] of [[ax, dx], [az, dz]]) for (let k = Math.ceil(Math.min(a, a + d)); d && k <= Math.max(a, a + d); k++) at.push((k - a) / d);
    at.sort((a, b) => a - b);
    for (let i = 1; i < at.length; i++) {
      if (at[i] - at[i - 1] < 1e-6) continue; const t = (at[i] + at[i - 1]) / 2, x = Math.floor(ax + dx * t), z = Math.floor(az + dz * t), k = (z + h) * wide + x + h, from = [ax + dx * at[i - 1], az + dz * at[i - 1]], to = [ax + dx * at[i], az + dz * at[i]], was = out.get(k);
      // Where the edge turns within a square metre, a straight line from where it comes in to where it leaves will do.
      if (was) { if (Math.hypot(was.bx - from[0], was.bz - from[1]) < 1e-6) { was.bx = to[0]; was.bz = to[1]; } else if (Math.hypot(was.ax - to[0], was.az - to[1]) < 1e-6) { was.ax = from[0]; was.az = from[1]; } continue; }
      const corners = [[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]], far = corners.map(([u, v]) => data.fine![(v + h) * wide + u + h] + (inRing(u, v, o) ? 0 : step(terrain, u, v))) as Cut['far'];
      out.set(k, { ax: from[0], az: from[1], bx: to[0], bz: to[1], far });
    }
  });
  return out;
}

/**
 * Retaining walls for the blades, so that they stand on the ground of their own side. `at` has for every coarse cell the number, from 1, of its block of square metres in `cuts`;
 * each of those takes two points there: the line in 1/1024 m from the corner of the coarse cell, and the heights of the corners as seen from beyond it.
 */
export function walls(data: MapData, terrain: Terrain) {
  const { world: { grid, half }, size } = data, n = size - 1, wide = n * grid + 1, at = new Uint16Array(n * n), blocks = new Map<number, number>(), WIDE = 1024, all = new Map([...edges(data, terrain), ...terrain.cuts]);
  for (const k of all.keys()) { const c = Math.floor(Math.floor(k / wide) / grid) * n + Math.floor((k % wide) / grid); if (!blocks.has(c)) { blocks.set(c, blocks.size); at[c] = blocks.size; } }
  const size_ = grid * grid * 2, rows = Math.max(1, Math.ceil((blocks.size * size_) / WIDE)), cuts = new Int16Array(rows * WIDE * 4);
  for (const [k, w] of all) {
    const i = k % wide, j = Math.floor(k / wide), ci = Math.floor(i / grid), cj = Math.floor(j / grid), x = ci * grid - half, z = cj * grid - half, o = (blocks.get(cj * n + ci)! * size_ + ((j % grid) * grid + (i % grid)) * 2) * 4;
    cuts.set([(w.ax - x) * 1024, (w.az - z) * 1024, (w.bx - x) * 1024, (w.bz - z) * 1024].map(Math.round), o); cuts.set(w.far, o + 4);
  }
  const make = (d: Uint16Array | Int16Array, w: number, h: number, f: THREE.PixelFormat, type: THREE.TextureDataType, inner: THREE.PixelFormatGPU) => { const t = new THREE.DataTexture(d as Uint16Array<ArrayBuffer>, w, h, f, type); t.internalFormat = inner; t.unpackAlignment = 2; t.needsUpdate = true; return t; };
  return { at: make(at, n, n, THREE.RedIntegerFormat, THREE.UnsignedShortType, 'R16UI'), cuts: make(cuts, WIDE, rows, THREE.RGBAIntegerFormat, THREE.ShortType, 'RGBA16I') };
}

/** Each ring is drawn in this many squares a side, so that those behind the camera cost nothing. */
const SQUARES = 12;

export class Grass {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  private uniforms;

  private squares: { mesh: THREE.Mesh; x: number; z: number; r: number; step: number }[] = [];

  constructor(data: MapData, terrain: Terrain, map: GroundMap['uniforms'], noise: THREE.Texture, private at: Pick<Terrain, 'ground'> = terrain) {
    const heights = new THREE.DataTexture(data.heights, data.size, data.size, THREE.RedFormat, THREE.FloatType);
    heights.needsUpdate = true;
    const wall = walls(data, terrain);
    this.uniforms = {
      uTime: this.time, uEye: { value: new THREE.Vector3() }, ...map, uHeights: { value: heights }, uNoise: { value: noise },
      ...boreUniforms(terrain), uFine: { value: finer(data, terrain) }, uCutAt: { value: wall.at }, uCuts: { value: wall.cuts }, uHalf: { value: data.world.half }, uMid: { value: new THREE.Vector2() }, uGrid: { value: data.world.grid }, uSize: { value: data.size }, uColours: { value: SURFACE_COLOURS.map((c) => new THREE.Color(c)) },
    };
  }

  bores(list: readonly Bore4[]) { aimBores(this.uniforms, list); }
  /** The ground of another square. In `data` places count from its middle, `mid`. */
  renew(data: MapData, terrain: Terrain, mid: readonly [number, number]) {
    const u = this.uniforms, heights = new THREE.DataTexture(data.heights, data.size, data.size, THREE.RedFormat, THREE.FloatType), wall = walls(data, terrain); heights.needsUpdate = true;
    for (const q of [u.uHeights, u.uFine, u.uCutAt, u.uCuts]) q.value.dispose();
    u.uHeights.value = heights; u.uFine.value = finer(data, terrain); u.uCutAt.value = wall.at; u.uCuts.value = wall.cuts; u.uHalf.value = data.world.half; u.uSize.value = data.size; u.uMid.value.set(...mid);
  }

  /** Let go of the numbers: nobody draws with them. */
  empty() { const u = this.uniforms; for (const { value: q } of [u.uHeights, u.uFine, u.uCutAt, u.uCuts]) q.image = { ...q.image, data: null! }; }

  /** Rings of blades: spacing in metres and reach. Closer rings are denser. */
  setRings(rings: { step: number; from: number; to: number; blades: number }[], round = false) {
    for (const m of [...this.group.children] as THREE.Mesh[]) { this.group.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.squares = [];
    for (const r of rings) {
      const side = Math.ceil((r.to * 2) / r.step / SQUARES), n = side * SQUARES, pos: number[] = [], idx: number[] = [];
      // Each blade: x is the side, y the height along it, z which blade in the tuft.
      for (let b = 0; b < r.blades; b++) {
        const o = pos.length / 3;
        // The ring at the viewer's feet has two more corners, so that broad leaves are round there.
        if (round && r === rings[0]) { pos.push(-1, 0, b, 1, 0, b, -0.92, 0.26, b, 0.92, 0.26, b, -0.70, 0.62, b, 0.70, 0.62, b, 0, 1, b); idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3, o + 2, o + 3, o + 4, o + 4, o + 3, o + 5, o + 4, o + 5, o + 6); }
        else { pos.push(-1, 0, b, 1, 0, b, -0.75, 0.5, b, 0.75, 0.5, b, 0, 1, b); idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3, o + 2, o + 3, o + 4); }
      }
      const position = new THREE.Float32BufferAttribute(pos, 3), normal = new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3), index = new THREE.BufferAttribute(new Uint16Array(idx), 1), material = this.material(n, side, { ...r, first: rings[0].step });
      for (let j = 0; j < SQUARES; j++) for (let i = 0; i < SQUARES; i++) {
        const x = ((i + 0.5) * side - n / 2) * r.step, z = ((j + 0.5) * side - n / 2) * r.step, half = side * r.step / 2, far = Math.hypot(Math.abs(x) + half, Math.abs(z) + half) + r.step, near = Math.hypot(Math.max(0, Math.abs(x) - half), Math.max(0, Math.abs(z) - half)) - r.step;
        if (near > r.to || far < r.from * 0.55) continue;
        const g = new THREE.InstancedBufferGeometry();
        g.setAttribute('position', position); g.setAttribute('normal', normal); g.setIndex(index);
        g.setAttribute('aSquare', new THREE.InstancedBufferAttribute(new Float32Array([i * side, j * side]), 2, false, 1e6)); // the same for every blade of the square
        g.instanceCount = side * side; g.boundingSphere = new THREE.Sphere();
        const mesh = new THREE.Mesh(g, material);
        mesh.receiveShadow = true;
        this.squares.push({ mesh, x, z, r: half * 1.415 + 1.5, step: r.step });
        this.group.add(mesh);
      }
    }
  }

  private material(n: number, side: number, ring: { step: number; from: number; to: number; first: number }) {
    const m = named(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 }), 'grass', { own: [ring.step, ring.from, ring.to, ring.first, n, side] });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms, { uStep: { value: ring.step }, uFrom: { value: ring.from }, uTo: { value: ring.to }, uFirst: { value: ring.first } });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          uniform sampler2D uHeights, uNoise; uniform highp vec2 uMiddle, uMid; uniform vec3 uEye; uniform float uTime, uHalf, uGrid, uSize, uStep, uFrom, uTo, uFirst;
          attribute vec2 aSquare; varying vec3 vTint; varying float vUp; varying vec4 vHead; varying vec3 vBlade; varying float vAcross;
          ${GREEN_GLSL} ${EDGE_GLSL}
          float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
          uniform highp isampler2D uFine, uCuts; uniform highp usampler2D uCutAt; ${BORE_PARS}
          float fineAt(vec2 p) {
            vec2 u = p - uMid + uHalf, f = fract(u); ivec2 i = ivec2(u);
            float a = float(texelFetch(uFine, i, 0).r), b = float(texelFetch(uFine, i + ivec2(1, 0), 0).r), c = float(texelFetch(uFine, i + ivec2(0, 1), 0).r), d = float(texelFetch(uFine, i + ivec2(1, 1), 0).r);
            ivec2 g = ivec2(uGrid), big = i / g; int block = int(texelFetch(uCutAt, clamp(big, ivec2(0), ivec2(int(uSize) - 2)), 0).r);
            if (block > 0) {
              ivec2 in_ = i - big * g; int o = ((block - 1) * g.x * g.x + in_.y * g.x + in_.x) * 2; vec4 l = vec4(texelFetch(uCuts, ivec2(o % 1024, o / 1024), 0)) / 1024.0;
              if (any(notEqual(l, vec4(0.0)))) {
                // Beside a wall: corners beyond it are taken as this side sees them.
                vec4 far = vec4(texelFetch(uCuts, ivec2((o + 1) % 1024, (o + 1) / 1024), 0)); vec2 way = l.zw - l.xy, at = vec2(in_) - l.xy; bool here = way.x * (at.y + f.y) - way.y * (at.x + f.x) > 0.0;
                if ((way.x * at.y - way.y * at.x > 0.0) != here) a = far.x; if ((way.x * at.y - way.y * (at.x + 1.0) > 0.0) != here) b = far.y;
                if ((way.x * (at.y + 1.0) - way.y * (at.x + 1.0) > 0.0) != here) d = far.z; if ((way.x * (at.y + 1.0) - way.y * at.x > 0.0) != here) c = far.w;
              }
            }
            return 0.01 * (f.x > f.y ? a + f.x * (b - a) + f.y * (d - b) : a + f.y * (c - a) + f.x * (d - c));
          }
          /** Close to the mouth of an underpass, where the ground is cut away? */
          bool byMouth(vec2 p) {
            for (int i = 0; i < ${BORES}; i++) {
              vec4 a = uBoreAt[i], b = uBoreSize[i]; vec2 d = p - a.xy, q = vec2(dot(d, a.zw), abs(dot(d, vec2(-a.w, a.z)))); float s = min(q.x, b.x - q.x);
              if (b.x > 0.5 && s > -2.7 && ((s < 2.6 && q.y < b.y + 0.42) || (s < 0.4 && s > -0.2 && q.y < b.y + 1.6))) return true;
            }
            return false;
          }
          float groundAt(vec2 p) {
            vec2 u = clamp((p - uMid + uHalf) / uGrid, 0.0, uSize - 1.001), f = fract(u); ivec2 i = ivec2(u);
            float a = texelFetch(uHeights, i, 0).r, b = texelFetch(uHeights, i + ivec2(1, 0), 0).r, c = texelFetch(uHeights, i + ivec2(0, 1), 0).r, d = texelFetch(uHeights, i + ivec2(1, 1), 0).r;
            return fineAt(p) + (f.x > f.y ? a + f.x * (b - a) + f.y * (d - b) : a + f.y * (c - a) + f.x * (d - c));
          }`)
        .replace('#include <begin_vertex>', `
          vec2 cell = aSquare + vec2(float(gl_InstanceID % ${side}), float(gl_InstanceID / ${side})) - ${(n / 2).toFixed(1)} + floor(uEye.xz / uStep);
          vec2 root = (cell + vec2(h1(cell + position.z * 13.7), h1(cell.yx + 71.3 + position.z * 5.1))) * uStep;
          float away = distance(root, uEye.xz);
          vec4 m = around(root); float edge = border(m, root, 0.0); int kind = int(edge < 0.0 ? m.y : m.x);
          float r0 = h1(cell * 1.7 + position.z * 3.3), r1 = h1(cell.yx * 2.3 + position.z * 7.7);
          vec2 place = root + uMiddle; vec4 big = texture2D(uNoise, place * 0.006), mid = texture2D(uNoise, place * 0.045 + 0.37), fine = texture2D(uNoise, place * 0.31);
          vBlade = vec3(0.0); float tall = 0.0, thin = 0.0045, lean = 0.25 + 0.55 * r0, from = 0.0;
          // Length of a leaf that lies out from its stem, for what is not grass; how steeply it rises; what blooms there.
          float stalk = 0.0, leaf = 0.0, rise = 0.0, deep = 0.22, f = h1(cell + 5.5 + position.z); vec3 bloom = vec3(0.0), own = vec3(1.0);
          if (kind == 6) {
            tall = (0.055 + 0.05 * r0) * (0.72 + 0.62 * mid.b);
            // Daisies, dandelions and white clover, each in its own patches.
            float where = big.b * 0.5 + mid.g * 0.5; if (f > 0.9965 - 0.016 * smoothstep(0.52, 0.66, where)) { leaf = 0.011; rise = 0.1; tall = 0.07 + 0.04 * r0; bloom = fine.g > 0.52 ? vec3(0.62, 0.62, 0.56) : mid.r > 0.5 ? vec3(0.66, 0.46, 0.02) : vec3(0.52, 0.47, 0.42); }
          }
          else if (kind == 0) tall = (0.05 + 0.09 * r0) * step(0.35, mid.r + 0.3 * r1);
          else if (kind == 7) { tall = (0.12 + 0.46 * r0 * r0 + 0.10 * r1) * (0.35 + 1.25 * smoothstep(0.30, 0.72, mid.r * 0.55 + fine.g * 0.45)); thin = 0.0045;
            // It grows in tussocks, higher in the middle of each; above them stand single stalks with a loose head.
            vec2 id = floor(root * 2.6), mid_ = (id + 0.25 + 0.5 * vec2(h1(id + 2.2), h1(id + 6.1))) / 2.6; float tuft = smoothstep(0.30, 0.04, distance(root, mid_)); tall *= 0.70 + 0.65 * tuft; lean *= 1.25 - 0.45 * tuft;
            if (uStep < 0.2 && f > 0.86 && f < 0.90 && mid.r > 0.40) { stalk = 1.0; tall = (0.55 + 0.45 * r0) * (0.6 + 0.6 * mid.r); thin = 0.0030; lean = 0.10 + 0.22 * r1; }
          }
          else if (kind == 8) {
            // On low, damp ground tall herbs: meadowsweet, nettles, raspberry and goutweed in thickets, some in white flower.
            float damp = smoothstep(7.5, 3.5, groundAt(root)) * smoothstep(0.45, 0.62, mid.g * 0.50 + big.r * 0.30 + fine.b * 0.22), stem = h1(cell + 3.1 + position.z * 2.0);
            // Elsewhere bilberry in low cushions, and thin grass where the light gets through.
            float berry = smoothstep(0.50, 0.56, mid.b * 0.6 + big.g * 0.25 + fine.g * 0.2);
            if (h1(cell + 9.7 + position.z) < damp * 0.8) {
              deep = 0.55; tall = (0.30 + 0.55 * fine.g + 0.25 * mid.r) * (0.25 + 0.75 * sqrt(stem)); leaf = (0.022 + 0.034 * r0 * r0) * (0.8 + 0.6 * mid.b); rise = 0.10 + 0.9 * r1; own = mix(vec3(0.50, 0.66, 0.40), vec3(0.86, 0.88, 0.50), 0.6 * fine.r + 0.4 * r0);
              if (f > 0.975 && stem > 0.6) { bloom = vec3(0.46, 0.46, 0.38); leaf = 0.030; rise = 0.1; tall *= 1.2; }
            }
            else if (r1 < berry) { leaf = 0.020 + 0.014 * r0; rise = 0.35; tall = 0.05 + 0.30 * berry * (0.35 + 0.75 * fine.b) * h1(cell + 3.1 + position.z * 2.0); own = mix(vec3(0.62, 0.84, 0.44), vec3(0.95, 1.05, 0.52), r0); }
            else { tall = (0.10 + 0.20 * r0) * step(0.62, fine.r * 0.6 + mid.g * 0.5 + 0.12 * r1); thin = 0.0055; own = vec3(1.05, 1.0, 0.75); }
          }
          else if (kind == 11) {
            // Planted beds: one kind of plant beside another, each a mound of leaves with its own green, some in flower.
            vec2 q = root * 0.75 + (mid.rg - 0.5) * 1.6, id = floor(q); float sort = h1(id + 7.7), k = 1.0 - 0.75 * smoothstep(0.25, 0.62, length(fract(q) - 0.5));
            leaf = mix(0.026, 0.060, fract(sort * 7.0)) * (0.7 + 0.6 * r0); rise = 0.15 + 0.8 * fract(sort * 13.0); tall = (0.14 + 0.34 * fract(sort * 5.0)) * k * sqrt(h1(cell + 3.1 + position.z * 2.0)) + 0.03;
            own = sort < 0.3 ? vec3(0.72, 0.92, 0.55) : sort < 0.55 ? vec3(1.10, 1.08, 0.62) : sort < 0.8 ? vec3(0.62, 0.74, 0.60) : vec3(1.05, 0.80, 0.62);
            if (fract(sort * 3.0) > 0.45 && f > 0.90) { bloom = sort < 0.35 ? vec3(0.60, 0.58, 0.55) : sort < 0.6 ? vec3(0.42, 0.13, 0.26) : sort < 0.8 ? vec3(0.24, 0.15, 0.42) : vec3(0.62, 0.42, 0.05); tall = (0.17 + 0.34 * fract(sort * 5.0)) * k + 0.05; leaf = 0.024; rise = 0.2; }
          }
          else if (kind == 14) {
            // Reeds: stiff stems with a plume, long leaves standing out from them, last year's straw between.
            tall = (1.35 + 0.75 * r0) * (0.70 + 0.55 * mid.b); thin = 0.0050; lean = 0.05 + 0.08 * r0; own = vec3(0.60, 0.80, 0.42);
            if (r1 > 0.42) { from = tall * (0.12 + 0.62 * h1(cell + 3.1 + position.z * 2.0)); tall *= 0.34; lean = 0.55 + 0.5 * r0; thin = 0.0085; }
            else if (r1 < 0.13) own = vec3(1.15, 1.0, 0.72);
          }
          // Trodden and cut short beside anything that is not green.
          int beside = int(edge < 0.0 ? m.x : m.y); vec2 over = vec2(0.0); if (m.w > 0.5 && beside >= 0 && beside != 0 && beside != 6 && beside != 7 && beside != 8 && beside != 11 && beside != 14) {
            tall *= mix(r1 > 0.6 ? 0.85 : 0.40, 1.0, smoothstep(0.0, kind == 6 ? 0.35 : 1.1, m.z * (0.6 + 0.8 * r1)));
            // At the very edge nothing holds the blades up on the one side: they lean out over the path.
            if (m.z < 0.35 && uStep < 0.3) { vec2 up_ = vec2(around(root + vec2(0.13, 0.0)).z, around(root + vec2(0.0, 0.13)).z) - m.z; if (edge < 0.0) up_ = -up_; over = -up_ / max(length(up_), 0.02) * smoothstep(0.35, 0.05, m.z) * (0.45 + 0.75 * r0); }
          }
          float fade = smoothstep(uTo, uTo * 0.45, away) * (uFrom > 0.0 ? smoothstep(uFrom * 0.55, uFrom * 1.1, away) : 1.0); // a coarser ring comes in slowly, too: its plants are larger, and used to vanish all at once
          // There are fewer plants further away, so each covers more ground. How much follows the distance alone, not the ring:
          // where one ring takes over from another its plants are as large as those they replace, and nothing seems to shrink before the rider.
          float wider = clamp(away / 7.0, 1.0, 6.0);
          tall *= fade; from *= fade; leaf *= fade * pow(uFirst / 0.075 * wider, 0.7) * (0.85 + 0.01 * away);
          thin *= (0.8 + 0.6 * r1) * (uFirst / 0.09) * wider * (0.75 + 0.02 * away);
          float turn = r1 * 6.2832, y = position.y; vec2 facing = vec2(cos(turn), sin(turn));
          vec2 wind = vec2(sin(uTime * 1.3 + place.x * 0.35 + place.y * 0.2), cos(uTime * 1.1 + place.y * 0.3)) * 0.16 + (texture2D(uNoise, place * 0.012 - uTime * 0.03).rg - 0.5) * 0.9;
          // A head on a stalk is a loose spindle; a blade keeps its width far up and ends in a point.
          float across = position.x * thin * (stalk > 0.5 ? (y > 0.55 && y < 0.9 ? 4.2 : y > 0.9 ? 0.0 : 0.55) : 1.0); vAcross = leaf > 0.0 ? 0.0 : position.x;
          vec2 bend = (vec2(-facing.y, facing.x) * lean + wind * (kind == 14 ? 0.35 : 1.0)) * tall * y * y + over * tall * y * (0.35 + 0.65 * y); if (from > 0.0) bend += wind * 0.35 * from;
          vec3 transformed = tall < 0.01 || byMouth(root) || groundAt(root) < 0.05 + 0.10 * r1 ? vec3(0.0, -100.0, 0.0) : vec3(root.x + facing.x * across + bend.x, groundAt(root) + from + tall * (0.95 * y - 0.38 * min(lean, 1.0) * y * y * y) - 0.005, root.y + facing.y * across + bend.y);
          if (leaf > 0.0 && transformed.y > -50.0) {
            // Oval, on a stem too thin to see.
            float half_ = y < 0.1 ? 0.12 : y < 0.4 ? 0.66 : y < 0.55 ? 0.72 : 0.80; float side = position.x * half_ * leaf; vec2 along = vec2(-facing.y, facing.x);
            transformed = vec3(root.x, groundAt(root) + tall, root.y) + vec3(along.x, rise, along.y) * leaf * 2.0 * (y - 0.3 * step(0.001, bloom.g)) + vec3(facing.x, 0.25 * (r0 - 0.5), facing.y) * side; transformed.xz += wind * tall * 0.5;
            // Broad leaves droop at the tip and catch the light each its own way; the picture of ribs and halves is drawn from vBlade.
            transformed.y -= 0.45 * leaf * y * y; vec3 face = normalize(cross(vec3(along.x, rise - 0.9 * y, along.y), vec3(facing.x, 0.25 * (r0 - 0.5), facing.y))); if (face.y < 0.0) face = -face;
            vNormal = normalize(normalMatrix * mix(vec3(0.0, 1.0, 0.0), face, 0.55)); vBlade = vec3(position.x * half_, y, bloom.g > 0.0 ? 0.0 : 1.0);
          }
          vec3 c = greenColour(max(kind, 0), big, mid, fine, texture2D(uNoise, place * 1.7)) * own;
          vTint = c * (0.75 + 0.6 * r0) * mix(vec3(1.0), vec3(1.35, 1.12, 0.6), step(0.86, r1) * 0.7);
          // No two tufts of a meadow are the same: dry straw among the green, and some gone brown.
          if (kind == 7) { float dry = smoothstep(0.35, 0.75, 0.55 * h1(floor(root * 2.3)) + 0.45 * r1 + 0.5 * (mid.g - 0.5)); vTint = mix(vTint, dot(vTint, vec3(0.3, 0.6, 0.1)) * vec3(1.55, 1.22, 0.62), 0.25 + 0.60 * dry); }
          else if (kind == 6 || kind == 0) vTint = mix(vTint, dot(vTint, vec3(0.3, 0.6, 0.1)) * vec3(1.20, 1.10, 0.55), 0.18 + 0.25 * step(0.8, r0));
          // Ears of grass bleach first; here and there something flowers.
          vHead = vec4(0.0); if (kind == 7) { vHead = vec4(c * vec3(1.9, 1.6, 1.25), step(0.55, r0)); if (f > 0.978 && mid.g > 0.46) { vHead = vec4(f > 0.992 ? vec3(0.50, 0.50, 0.46) : f > 0.985 ? vec3(0.42, 0.30, 0.02) : vec3(0.20, 0.09, 0.26), 1.0); } }
          if (stalk > 0.5) { vTint = mix(vTint, vec3(0.20, 0.165, 0.075) * (0.8 + 0.4 * r1), 0.6); vHead = vec4(mix(vec3(0.225, 0.170, 0.100), vec3(0.170, 0.110, 0.095), r1) * (0.8 + 0.5 * r0), 1.0); }
          if (kind == 14 && from == 0.0) vHead = vec4(vec3(0.150, 0.098, 0.070) * (0.8 + 0.6 * r0), 1.0);
          // A leaf is as light at its foot as at its tip, but darker the deeper it sits in its plant.
          vUp = y; if (leaf > 0.0) { vUp = 0.18 + 0.82 * smoothstep(0.02, kind == 8 ? deep : 0.34, tall); if (bloom.g > 0.0) { vUp = 1.0; vHead = vec4(bloom * (0.8 + 0.4 * r0), 1.0); } }`)
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed, 1.0);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying float vUp; varying vec4 vHead; varying vec3 vBlade; varying float vAcross;')
        .replace('#include <color_fragment>', `diffuseColor.rgb = mix(vTint * mix(0.34, 1.25, vUp), vHead.rgb, vHead.a * smoothstep(0.66, 0.86, vUp));
          { // a blade is folded along its rib: the rib pale, one half turned to the light
            float px = max(fwidth(vAcross), 0.001), near = smoothstep(1.1, 0.25, px); diffuseColor.rgb *= 1.0 + near * (0.26 * smoothstep(0.16 + 0.5 * px, 0.04, abs(vAcross)) + 0.13 * clamp(vAcross / max(px, 0.10), -1.0, 1.0)) * step(vBlade.z, 0.5);
          }
          if (vBlade.z > 0.5) { // a pale rib, veins running forwards from it, and one half turned a little more to the light; all gone where they are finer than a pixel
            float a = abs(vBlade.x), px = max(fwidth(vBlade.x), 0.001), near = smoothstep(0.30, 0.06, px), v = (vBlade.y - 0.55 * a) * 7.0, w = fwidth(v);
            diffuseColor.rgb *= 1.0 + near * (0.34 * smoothstep(0.07 + px, 0.02, a) + 0.11 * (vBlade.x > 0.0 ? 1.0 : -1.0) * smoothstep(0.0, 0.06 + px, a) - 0.20 * smoothstep(0.34, 0.5, abs(fract(v) - 0.5)) * smoothstep(0.45, 0.12, w) * smoothstep(0.02, 0.10, a));
          }`)
        // Blades all stand as level ground does to the light, so they would shine like one smooth sheet against the sun.
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.18; material.specularColorBlended *= 0.18; material.specularF90 = 0.18;')
        // Against the sun it shines through the blades, most at their tips.
        .replace('#include <lights_fragment_begin>', THROUGH('(0.15 + 0.85 * vUp)'))
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;');
    };
    // Each ring has its own numbers written into the shader.
    m.customProgramCacheKey = () => `grass${n}`;
    return m;
  }

  update(eye: THREE.Vector3) {
    this.uniforms.uEye.value.copy(eye);
    for (const q of this.squares) {
      const x = q.x + Math.floor(eye.x / q.step) * q.step, z = q.z + Math.floor(eye.z / q.step) * q.step, y = this.at.ground(x, z), s = q.mesh.geometry.boundingSphere!;
      s.center.set(x, y, z); s.radius = q.r + 0.35 * q.r; // slopes
    }
  }
}
