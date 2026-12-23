// Buildings from real outlines and floor counts. Facades (windows, bricks,
// panels, boards) are computed in the shader, in metres, so they stay sharp.
import * as THREE from 'three';
import type { Building, World } from './data';
import { BUMP } from './surfaces';
import type { Terrain } from './terrain';

const STYLE = { plain: 0, home: 1, work: 2, shop: 3, roof: 4, tile: 5, balcony: 6, metal: 7 };
const TEXTURE = { plaster: 0, brick: 1, concrete: 2, wood: 3, metal: 4, stone: 2, glass: 4 } as Record<string, number>;

const PALETTE = {
  plaster: ['#e6dcc4', '#eadfb8', '#dfd3bd', '#e9e6dc', '#d9c9a5', '#dccdc0', '#cfd2c8', '#e3cda8', '#d8d5cd'],
  brick: ['#a0583f', '#8f4e39', '#b0694a', '#c9a27a', '#7d4a3a', '#d6c3a2', '#99604a'],
  concrete: ['#c9c6be', '#d5d1c6', '#bdbcb8', '#d9d3c4', '#cbc3b4'],
  wood: ['#a8422f', '#d9c17c', '#e4e0d2', '#8c9a86', '#b7a27f', '#6f7f86', '#9b3f2d'],
  metal: ['#9aa3a8', '#c4c8c9', '#6f7a80', '#b3b7b2'],
  stone: ['#b8ada0', '#a79c90', '#c5bbac'],
  glass: ['#7f98a3', '#8fa6ae'],
} as Record<string, string[]>;
const ROOFS = { flat: ['#4b4c4e', '#5a5855', '#3f4143', '#6d6a65'], tile: ['#8a4a38', '#4a4745', '#7a4133', '#5b5f62', '#3b3b3d'] };

const hash = (x: number, z: number, k = 0) => {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};
const pick = <T,>(list: T[], r: number) => list[Math.min(list.length - 1, Math.floor(r * list.length))];

class Mesher {
  pos: number[] = []; nor: number[] = []; col: number[] = []; wall: number[] = []; style: number[] = [];
  /** `wall`: metres along, metres up, window bay width (0 = none), floor height. `style`: kind, texture, seed. */
  vertex(p: number[], n: number[], c: THREE.Color, w: number[], s: number[]) {
    this.pos.push(...p); this.nor.push(...n); this.col.push(c.r * 255, c.g * 255, c.b * 255); this.wall.push(...w); this.style.push(...s);
  }
  quad(p: number[][], n: number[], c: THREE.Color, w: number[][], s: number[]) {
    for (const k of [0, 1, 2, 0, 2, 3]) this.vertex(p[k], n, c, w[k], s);
  }
  /** A flat quad with its normal computed, facing up or away as wound. */
  face(p: number[][], c: THREE.Color, s: number[], up = true, wall?: number[][]) {
    const a = new THREE.Vector3(...(p[0] as [number, number, number])), b = new THREE.Vector3(...(p[1] as [number, number, number])), d = new THREE.Vector3(...(p[p.length - 1] as [number, number, number]));
    const n = b.sub(a).cross(d.sub(a)).normalize();
    if (up && n.y < 0) { n.negate(); p = [...p].reverse(); if (wall) wall = [...wall].reverse(); }
    for (let k = 1; k < p.length - 1; k++) for (const i of [0, k, k + 1]) this.vertex(p[i], [n.x, n.y, n.z], c, wall ? [...wall[i], 0, 3] : [p[i][0], p[i][2], 0, 3], s);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Uint8BufferAttribute(this.col, 3, true));
    g.setAttribute('aWall', new THREE.Float32BufferAttribute(this.wall, 4));
    g.setAttribute('aStyle', new THREE.Float32BufferAttribute(this.style, 3));
    return g;
  }
}

const area = (r: [number, number][]) => r.reduce((s, [x, z], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * z; }, 0) / 2;

/** Smallest rectangle around an outline: centre, long axis, half lengths. */
function rectangle(ring: [number, number][]) {
  let best = { a: Infinity, cx: 0, cz: 0, ux: 1, uz: 0, l: 1, w: 1 };
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length];
    const d = Math.hypot(bx - ax, bz - az);
    if (d < 0.5) return;
    const ux = (bx - ax) / d, uz = (bz - az) / d;
    const s = ring.map(([x, z]) => x * ux + z * uz), t = ring.map(([x, z]) => -x * uz + z * ux);
    const s0 = Math.min(...s), s1 = Math.max(...s), t0 = Math.min(...t), t1 = Math.max(...t);
    const a = (s1 - s0) * (t1 - t0);
    if (a >= best.a) return;
    const cs = (s0 + s1) / 2, ct = (t0 + t1) / 2;
    best = { a, cx: cs * ux - ct * uz, cz: cs * uz + ct * ux, ux, uz, l: (s1 - s0) / 2, w: (t1 - t0) / 2 };
  });
  return best.w > best.l ? { ...best, ux: -best.uz, uz: best.ux, l: best.w, w: best.l } : best;
}

function addBuilding(m: Mesher, b: Building, terrain: Terrain) {
  const ring = area(b.p) > 0 ? b.p : [...b.p].reverse(); // clockwise on the map: outside is to the right
  const [sx, sz] = ring[0];
  const r = (k: number) => hash(sx, sz, k);
  const ground = ring.map(([x, z]) => terrain.ground(x, z));
  const low = Math.min(...ground);
  const base = (low + ground.reduce((s, v) => s + v, 0) / ground.length) / 2;
  const top = base + b.h;

  const kind = b.m && PALETTE[b.m] ? b.m
    : b.u === 'cabin' || b.u === 'shed' ? 'wood'
      : b.u === 'house' ? (r(1) < 0.6 ? 'wood' : 'plaster')
        : b.y && b.y < 1960 ? 'plaster' : b.y && b.y < 1995 ? (r(1) < 0.5 ? 'brick' : 'concrete') : r(1) < 0.6 ? 'plaster' : 'brick';
  const colour = new THREE.Color(b.c && /^#|^[a-z]+$/.test(b.c) ? THREE.Color.NAMES[b.c as keyof typeof THREE.Color.NAMES] ?? (b.c.startsWith('#') ? b.c : pick(PALETTE[kind], r(2))) : pick(PALETTE[kind], r(2)));
  // Map colours are plain words like "red"; real paint and brick are never that pure.
  const hsl = colour.getHSL({ h: 0, s: 0, l: 0 });
  if (b.c) colour.setHSL(hsl.h, Math.min(hsl.s, 0.42), Math.min(0.72, Math.max(0.2, hsl.l)));
  const texture = TEXTURE[kind];
  const floor = b.u === 'shed' ? 0 : Math.max(2.4, (b.h - (b.u === 'home' ? 1 : 0.4)) / b.f);
  const style = b.u === 'work' ? STYLE.work : b.u === 'shed' ? STYLE.plain : STYLE.home;
  const plinth = b.u === 'home' ? 1 : 0.4;
  const seed = r(3);

  const rings = [ring, ...(b.i ?? []).map((q) => (area(q) < 0 ? q : [...q].reverse()))];
  const walls: { ax: number; az: number; dx: number; dz: number; len: number }[] = [];
  for (const q of rings) q.forEach(([ax, az], i) => {
    const [bx, bz] = q[(i + 1) % q.length];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05) return;
    const dx = (bx - ax) / len, dz = (bz - az) / len;
    const bay = floor && len > 2.4 ? len / Math.max(1, Math.round(len / (b.u === 'work' ? 2.9 : 3.3))) : 0;
    const w = (u: number, v: number) => [u, v - plinth, bay, floor || 3];
    m.quad([[ax, low - 1.5, az], [ax, top, az], [bx, top, bz], [bx, low - 1.5, bz]], [dz, 0, -dx], colour,
      [w(0, low - 1.5 - base), w(0, b.h), w(len, b.h), w(len, low - 1.5 - base)], [style, texture, seed + i * 0.013]);
    if (q === ring) walls.push({ ax, az, dx, dz, len });
    const out = (u: number, o: number, y: number) => [ax + dx * u + dz * o, y, az + dz * u - dx * o], trim = [STYLE.metal, 0, seed];
    if (b.r === 'flat' && b.h > 2.6) {
      // Metal-capped edge around a flat roof.
      const y1 = top + 0.28, y0 = top - 0.12, metal = new THREE.Color('#6f7475').lerp(colour, 0.25);
      m.face([out(-0.07, 0.07, y1), out(len + 0.07, 0.07, y1), out(len + 0.07, 0.07, y0), out(-0.07, 0.07, y0)], metal, trim, false);
      m.face([out(-0.07, 0.07, y1), out(len + 0.07, 0.07, y1), out(len + 0.07, -0.25, y1), out(-0.07, -0.25, y1)], metal, trim);
      m.face([out(0, -0.25, y1), out(0, -0.25, top - 0.05), out(len, -0.25, top - 0.05), out(len, -0.25, y1)], metal, trim, false);
    }
    if (q === ring && len > 8 && b.u !== 'work' && b.u !== 'shed') {
      const [px, , pz] = out(0.22, 0.09, 0);
      box(m, px, pz, dx, dz, 0.05, 0.05, base - 0.2, top - 0.1, new THREE.Color('#8b9092').lerp(colour, 0.3), seed, STYLE.metal);
    }
  });

  // Balconies on the longer facade that gets the sun.
  if (b.u === 'home' && b.f >= 3 && b.y !== 0) {
    const front = walls.filter((w) => w.len > 9).sort((p, q) => q.len * (1.4 - q.dx * 0.6) - p.len * (1.4 - p.dx * 0.6)).slice(0, 2);
    const parapet = new THREE.Color(r(5) < 0.5 ? '#e9e7e0' : '#b9bfc0').lerp(colour, 0.35);
    for (const w of front) {
      const bays = Math.max(1, Math.round(w.len / 3.3)), bay = w.len / bays;
      const every = r(6) < 0.5 ? 2 : 3;
      for (let k = 1; k < bays - 0.5; k += every) for (let f = 1; f < b.f; f++) {
        const u0 = k * bay + bay * 0.04, u1 = (k + 1) * bay - bay * 0.04, y = base + plinth + f * floor - 0.12, out = 1.35;
        const at = (u: number, o: number, h: number) => [w.ax + w.dx * u + w.dz * o, y + h, w.az + w.dz * u - w.dx * o];
        const s = [STYLE.balcony, 0, seed];
        m.face([at(u0, out, 1.1), at(u1, out, 1.1), at(u1, out, -0.1), at(u0, out, -0.1)], parapet, s, false);
        m.face([at(u0, 0, 1.1), at(u0, out, 1.1), at(u0, out, -0.1), at(u0, 0, -0.1)], parapet, s, false);
        m.face([at(u1, out, 1.1), at(u1, 0, 1.1), at(u1, 0, -0.1), at(u1, out, -0.1)], parapet, s, false);
        m.face([at(u0, 0, 0), at(u1, 0, 0), at(u1, out, 0), at(u0, out, 0)], parapet, s);
        m.face([at(u0, 0, -0.1), at(u0, out, -0.1), at(u1, out, -0.1), at(u1, 0, -0.1)], parapet, s, false);
      }
    }
  }

  if (b.r === 'flat') {
    const roof = new THREE.Color(pick(ROOFS.flat, r(4)));
    const contour = ring.map(([x, z]) => new THREE.Vector2(x, z)), holes = rings.slice(1).map((q) => q.map(([x, z]) => new THREE.Vector2(x, z)));
    const all = [contour, ...holes].flat();
    for (const t of THREE.ShapeUtils.triangulateShape(contour, holes)) {
      m.face(t.map((i) => [all[i].x, top - 0.02, all[i].y]), roof, [STYLE.roof, 0, seed]);
    }
    // Lift housings and vents.
    const c = rectangle(ring);
    if (b.f >= 3 && c.w > 5) for (let k = 0; k < Math.max(1, Math.round(c.l / 14)); k++) {
      const s = (hash(sx, sz, 20 + k) - 0.5) * c.l * 1.4, x = c.cx + c.ux * s, z = c.cz + c.uz * s;
      box(m, x, z, c.ux, c.uz, 2.2, 1.6, top - 0.1, top + 2.3, colour.clone().multiplyScalar(0.85), seed);
    }
    return;
  }

  const q = rectangle(ring);
  const pitch = b.u === 'home' ? 0.34 : b.u === 'shed' ? 0.3 : 0.62;
  const over = b.u === 'shed' ? 0.2 : 0.45;
  const hw = q.w + over, hl = q.l + over;
  const rise = hw * pitch, eave = top - over * pitch;
  const roof = new THREE.Color(pick(ROOFS.tile, r(4)));
  const at = (s: number, t: number, y: number) => [q.cx + q.ux * s - q.uz * t, y, q.cz + q.uz * s + q.ux * t];
  const ridge = b.r === 'hipped' ? Math.max(0.2, hl - hw) : hl;
  const s = [STYLE.tile, 0, seed];
  const slope = Math.hypot(hw, rise);
  for (const t of [-1, 1]) {
    m.face([at(-hl, t * hw, eave), at(hl, t * hw, eave), at(ridge, 0, eave + rise), at(-ridge, 0, eave + rise)], roof, s, true, [[-hl, 0], [hl, 0], [ridge, slope], [-ridge, slope]]);
    // Gutter board and the underside of the eaves.
    const trim = new THREE.Color('#e4e1d8').lerp(colour, 0.2), edge = [STYLE.metal, 0, seed];
    m.face([at(-hl, t * hw, eave), at(hl, t * hw, eave), at(hl, t * hw, eave - 0.2), at(-hl, t * hw, eave - 0.2)], trim, edge, false);
    m.face([at(-hl, t * hw, eave - 0.2), at(hl, t * hw, eave - 0.2), at(hl, t * (q.w - 0.1), eave - 0.2), at(-hl, t * (q.w - 0.1), eave - 0.2)], trim, edge, false);
  }
  if (b.r === 'hipped') {
    for (const e of [-1, 1]) m.face([at(e * hl, -hw, eave), at(e * hl, hw, eave), at(e * ridge, 0, eave + rise)], roof, s, true, [[-hw, 0], [hw, 0], [0, slope]]);
  } else {
    for (const e of [-1, 1]) {
      const p = [at(e * q.l, -q.w, top), at(e * q.l, q.w, top), at(e * q.l, 0, top + q.w * pitch)];
      const n = [q.ux * e, 0, q.uz * e];
      for (const v of p) m.vertex(v, n, colour, [0, 0, 0, 3], [STYLE.plain, texture, seed]);
    }
  }
  if (b.u !== 'shed') box(m, q.cx + q.ux * q.l * 0.4, q.cz + q.uz * q.l * 0.4, q.ux, q.uz, 0.5, 0.4, top, eave + rise + 0.8, new THREE.Color('#7b5548'), seed);
}

function box(m: Mesher, x: number, z: number, ux: number, uz: number, l: number, w: number, y0: number, y1: number, c: THREE.Color, seed: number, kind = STYLE.plain) {
  const at = (s: number, t: number, y: number) => [x + ux * s - uz * t, y, z + uz * s + ux * t];
  const p = [[-l, -w], [l, -w], [l, w], [-l, w]];
  p.forEach(([s0, t0], i) => {
    const [s1, t1] = p[(i + 1) % 4];
    m.face([at(s0, t0, y0), at(s0, t0, y1), at(s1, t1, y1), at(s1, t1, y0)], c, [kind, 0, seed], false);
  });
  m.face(p.map(([s, t]) => at(s, t, y1)), c, [STYLE.roof, 0, seed]);
}

export function facadeMaterial(noise: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: noise };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aWall; attribute vec3 aStyle; varying vec4 vWall; flat varying vec3 vStyle; varying vec3 vW, vWn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = aWall; vStyle = aStyle; vW = position; vWn = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vWall; flat varying vec3 vStyle; varying vec3 vW, vWn; uniform sampler2D uNoise;
        float gGlass, gHeight, gRough, gSide; vec3 gGlow; vec2 gTilt;
        float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        // 1 inside the rectangle centred at c with half size h, edges softened by the pixel size.
        float rect(vec2 p, vec2 c, vec2 h) {
          vec2 w = fwidth(vWall.xy) * 0.6 + 0.0008, e = smoothstep(h + w, h - w, abs(p - c));
          return e.x * e.y;
        }
        /** What is seen through a pane at q (metres in the bay) along ray d: a simple furnished room. */
        vec3 room(vec2 q, vec3 d, vec2 size, float id) {
          float depth = 3.4 + 1.8 * fract(id * 5.3);
          vec3 inv = 1.0 / (abs(d) + 1e-4);
          float tx = (d.x > 0.0 ? size.x - q.x : q.x) * inv.x, ty = (d.y > 0.0 ? size.y - q.y : q.y) * inv.y, tz = depth * inv.z, t = min(tx, min(ty, tz));
          vec3 h = vec3(q, 0.0) + d * t;
          vec3 wall = mix(vec3(0.62, 0.58, 0.52), mix(vec3(0.42, 0.5, 0.52), vec3(0.62, 0.42, 0.32), fract(id * 9.1)), step(0.55, fract(id * 3.7)) * 0.7), c;
          if (t == ty) c = d.y > 0.0 ? vec3(0.72) : vec3(0.34, 0.24, 0.16);
          else if (t == tx) c = wall * 0.85;
          else {
            c = wall;
            // A picture, a shelf and a dark sofa against the back wall.
            vec2 a = abs(h.xy - vec2(size.x * (0.3 + 0.4 * fract(id * 11.0)), 1.65)) - vec2(0.35, 0.25);
            if (max(a.x, a.y) < 0.0) c = vec3(0.30, 0.36, 0.42) * (0.5 + fract(id * 17.0));
            if (h.y < 0.75 && abs(h.x - size.x * 0.5) < 1.1) c = mix(vec3(0.16, 0.18, 0.2), vec3(0.4, 0.22, 0.14), fract(id * 23.0));
          }
          return c * (0.25 + 0.75 * exp(-h.z * 0.55));
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 c = diffuseColor.rgb;
          int kind = int(vStyle.x + 0.5), tex = int(vStyle.y + 0.5);
          vec2 p = vWall.xy;
          gGlass = 0.0; gHeight = 0.0; gRough = 0.9; gSide = 0.0; gGlow = vec3(0.0); gTilt = vec2(0.0);
          vec4 big = texture2D(uNoise, p * 0.021 + vStyle.z), fine = texture2D(uNoise, p * 0.43), grit = texture2D(uNoise, p * 3.7);
          float fw = max(fwidth(p.x), fwidth(p.y));
          vec3 wallC = c;
          if (kind == 4) {
            // Bitumen felt in strips, with puddle marks.
            float strip = smoothstep(0.03 + fw, 0.0, abs(fract(p.x) - 0.5) - 0.0) * clamp(1.0 - fw * 8.0, 0.0, 1.0);
            c *= 0.72 + 0.35 * big.r + 0.25 * (fine.b - 0.5) + 0.2 * (grit.a - 0.5);
            c *= 1.0 - 0.3 * strip; c = mix(c, c * 0.62, smoothstep(0.58, 0.7, big.g));
          } else if (kind == 5) {
            // Roof tiles in overlapping rows: p.x along the ridge, p.y up the slope.
            vec2 b = p / vec2(0.30, 0.34); float near = clamp(1.0 - fw * 7.0, 0.0, 1.0);
            float row = fract(b.y), wave = 0.5 + 0.5 * cos(b.x * 6.2832);
            c *= 0.78 + 0.25 * big.r + 0.2 * (fine.b - 0.5) + 0.22 * (rnd(floor(b)) - 0.5) * near;
            c *= 1.0 - (0.5 * smoothstep(0.16, 0.0, row) + 0.25 * (1.0 - wave)) * near;
            c = mix(c, vec3(0.13, 0.15, 0.08), smoothstep(0.6, 0.75, big.g * 0.6 + fine.g * 0.4) * 0.5);
            gHeight = (0.030 * wave - 0.02 * row) * near; gRough = 0.75;
          } else if (kind == 6) {
            c *= 0.90 + 0.12 * big.r + 0.06 * (grit.b - 0.5);
          } else if (kind == 7) {
            c *= 0.9 + 0.1 * fine.r; gRough = 0.4;
          } else {
            c *= 0.90 + 0.14 * big.r;
            if (tex == 1) {
              vec2 b = p / vec2(0.27, 0.085); b.x += step(1.0, mod(b.y, 2.0)) * 0.5;
              vec2 f = abs(fract(b) - 0.5) * vec2(0.27, 0.085);
              float j = max(smoothstep(0.124 - fw, 0.131 + fw * 0.5, f.x), smoothstep(0.034 - fw, 0.040 + fw * 0.5, f.y)), near = clamp(1.0 - fw * 18.0, 0.0, 1.0), tone = rnd(floor(b));
              c *= mix(1.0, 0.74 + 0.5 * tone, near) * (0.94 + 0.2 * (grit.b - 0.5));
              c = mix(c, c * vec3(0.62, 0.55, 0.55), step(0.93, tone) * near);
              c = mix(c, vec3(0.42, 0.40, 0.37), j * near * 0.75);
              gHeight = (-0.006 * j + 0.0015 * grit.b) * near;
            } else if (tex == 2 && vWall.z > 0.0) {
              vec2 f = vec2(fract(p.x / vWall.z), fract(p.y / vWall.w)) * vWall.zw, e = min(f, vWall.zw - f);
              float seam = smoothstep(0.022 + fw, 0.0, min(e.x, e.y)) * clamp(1.0 - fw * 6.0, 0.0, 1.0);
              c *= (0.95 + 0.1 * rnd(floor(p / vWall.zw) + 3.0)) * (1.0 - 0.45 * seam) * (0.96 + 0.16 * (grit.a - 0.5));
              gHeight = -0.012 * seam + 0.001 * grit.b;
            } else if (tex == 3) {
              float b = p.x / 0.16, e = min(fract(b), 1.0 - fract(b)) * 0.16, near = clamp(1.0 - fw * 12.0, 0.0, 1.0), gap = smoothstep(0.012 + fw, 0.0, e) * near;
              c *= (1.0 - 0.5 * gap) * mix(1.0, 0.9 + 0.2 * rnd(vec2(floor(b), 2.0)), near) * (0.92 + 0.16 * texture2D(uNoise, vec2(p.x * 3.0, p.y * 0.2)).b);
              gHeight = -0.012 * gap;
            } else {
              c *= 0.96 + 0.10 * (grit.b - 0.5) + 0.05 * (grit.a - 0.5); gHeight = 0.0012 * grit.b + 0.0015 * fine.b;
            }
            // Rain streaks from above, splashed dirt from below.
            float streak = texture2D(uNoise, vec2(p.x * 0.55, p.y * 0.012) + vStyle.z).b;
            c *= 1.0 - 0.13 * smoothstep(0.52, 0.8, streak);
            c *= 1.0 - 0.22 * smoothstep(1.3, 0.0, p.y + 0.6 + 0.5 * fine.r) * step(p.y, 1.6);
            if (p.y < 0.0) { c = mix(c, vec3(0.27, 0.262, 0.25) * (0.8 + 0.4 * fine.b), 0.85); gHeight = 0.002 * grit.b; }
          }
          if (vWall.z > 0.0 && kind >= 1 && kind <= 3 && p.y > 0.0) {
            vec2 cell = floor(p / vWall.zw), q = p - cell * vWall.zw;
            float house = floor(vStyle.z * 97.0), id = rnd(cell + house);
            bool door = kind == 1 && cell.y < 0.5 && rnd(vec2(cell.x, house + 5.0)) < 0.17, shop = kind == 2 && cell.y < 0.5;
            float wide = kind == 2 ? vWall.z * 0.5 - 0.20 : min(vWall.z * 0.5 - 0.45, id < 0.3 ? 0.95 : 0.72), tall = kind == 2 ? vWall.w * 0.27 : 0.70;
            vec2 mid = vec2(vWall.z * 0.5, kind == 2 ? vWall.w * 0.55 : 1.0 + tall);
            if (door) { wide = 0.62; tall = 1.12; mid.y = 1.12; }
            if (shop) { tall = vWall.w * 0.40; mid.y = tall + 0.15; }
            vec2 h = vec2(wide, tall);
            // The way we look, measured along the wall, up it, and into it.
            vec3 n = normalize(vWn), eye = normalize(vW - cameraPosition); vec3 d = vec3(dot(eye, vec3(-n.z, 0.0, n.x)), eye.y, max(-dot(eye, n), 0.02));
            float open = rect(q, mid, h), deep = kind == 2 ? 0.10 : 0.17;
            vec2 g = q + d.xy / d.z * deep, w = abs(g - mid);
            bool pane = w.x < h.x && w.y < h.y;
            vec3 seen; float glass = 0.0;
            if (!pane) {
              // The sides of the opening; its top is in shade, the sill below is pale and wet-looking.
              seen = w.y - h.y > w.x - h.x ? (g.y > mid.y ? wallC * 0.40 : vec3(0.50, 0.50, 0.49)) : wallC * 0.72;
              gSide = open;
            } else {
              float bar = door ? 0.09 : 0.05, near = 1.0 - rect(g, mid, h - bar);
              float post = kind == 1 && !door && id < 0.62 ? 1.0 - smoothstep(0.03, 0.03 + fw, abs(g.x - mid.x)) : 0.0;
              if (shop || kind == 2) post = 1.0 - smoothstep(0.022, 0.022 + fw, abs(fract((g.x - mid.x) / (h.x * 0.6667) + 0.5) - 0.5) * h.x * 0.6667 - 0.0);
              float cross_ = kind == 1 && !door && id > 0.35 ? 1.0 - smoothstep(0.022, 0.022 + fw, abs(g.y - mid.y - tall * 0.42)) : 0.0;
              float frame = max(near, max(post, cross_));
              vec3 frameC = kind == 2 || door ? vec3(0.055, 0.06, 0.065) : mix(vec3(0.72, 0.71, 0.68), vec3(0.26, 0.17, 0.10), step(0.8, vStyle.z));
              if (door) frameC = mix(vec3(0.20, 0.10, 0.05), vec3(0.06, 0.09, 0.08), step(0.5, fract(vStyle.z * 7.0)));
              if (door && g.y < 0.75) frame = 1.0;
              glass = 1.0 - frame;
              vec3 inside = room(g, d, vWall.zw, id);
              // Curtains and blinds hang just behind some panes.
              float drawn = step(0.42, id) * step(abs(1.0 - abs(g.x - mid.x) / h.x), 0.16 + 0.42 * fract(id * 31.0)), blind = step(0.86, id) * step(mid.y + h.y * (1.0 - 2.0 * fract(id * 57.0)), g.y);
              vec3 cloth = mix(vec3(0.66, 0.64, 0.60), vec3(0.50, 0.42, 0.34), step(0.6, fract(id * 41.0))) * (0.72 + 0.28 * sin(g.x * 62.0 + 3.0 * sin(g.y * 1.5)));
              if (door || shop) drawn = blind = 0.0;
              inside = mix(inside, cloth, max(drawn, 0.0)); inside = mix(inside, vec3(0.62) * (0.82 + 0.18 * step(0.5, fract(g.y * 22.0))), blind);
              float lamp = step(0.55, fract(id * 13.7));
              gGlow = glass * open * inside * (vec3(0.085, 0.10, 0.12) + vec3(1.0, 0.62, 0.30) * lamp * emissive.r * 1.6);
              // Frames cast a soft shadow onto the pane, and panes are never quite flat.
              float under = smoothstep(0.32, 0.0, mid.y + h.y - g.y);
              gGlow *= 1.0 - 0.4 * under;
              gTilt = (vec2(rnd(cell + 1.7), rnd(cell + 9.2)) - 0.5) * 0.035 + (texture2D(uNoise, g * 0.12 + id).rg - 0.5) * 0.02;
              seen = mix(vec3(0.012), frameC, frame);
            }
            // Sill sticking out below the opening.
            float sill = kind == 1 && !door ? rect(q, vec2(mid.x, mid.y - h.y - 0.03), vec2(h.x + 0.07, 0.03)) : 0.0;
            c *= 1.0 - 0.35 * rect(q, vec2(mid.x, mid.y - h.y - 0.13), vec2(h.x + 0.05, 0.07)) * float(kind == 1 && !door) * clamp(1.0 - fw * 9.0, 0.0, 1.0);
            c = mix(c, vec3(0.52, 0.52, 0.51), sill);
            c = mix(c, seen, open); gGlass = glass * open; gHeight *= 1.0 - open; gRough = mix(gRough, 0.55, open);
          }
          diffuseColor.rgb = max(c, 0.0);
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(gRough, 0.06, gGlass);')
      .replace('#include <normal_fragment_maps>', `${BUMP('gHeight', '18.0', '80.0')}
        normal = normalize(normal + gGlass * (viewMatrix * vec4(vec3(-vWn.z, 0.0, vWn.x) * gTilt.x + vec3(0.0, gTilt.y, 0.0), 0.0)).xyz);`)
      // Coated panes mirror more of the sky than plain glass.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = mix(material.specularColor, vec3(0.13, 0.14, 0.15), gGlass); material.specularColorBlended = mix(material.specularColorBlended, vec3(0.13, 0.14, 0.15), gGlass);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gGlow;')
      // The emissive colour is only a dial for lit windows, so it must not tint the walls.
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vec3(0.0);');
  };
  return mat;
}

export function buildBuildings(world: World, terrain: Terrain, material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const tiles = new Map<string, Mesher>();
  for (const b of world.buildings) {
    const key = `${Math.floor(b.p[0][0] / world.tile)},${Math.floor(b.p[0][1] / world.tile)}`;
    let m = tiles.get(key);
    if (!m) tiles.set(key, (m = new Mesher()));
    addBuilding(m, b, terrain);
  }
  // Chimneys, tanks and towers.
  const m = new Mesher();
  for (const [x, z, r, h, kind] of world.stacks) {
    const y = terrain.ground(x, z), sides = 20, taper = kind === 'chimney' && h > 30 ? 0.7 : 1;
    const c = new THREE.Color(kind === 'chimney' ? '#b9b2a8' : '#c9ccca');
    const ring = (k: number, t: number) => { const a = (k / sides) * Math.PI * 2; return [x + Math.cos(a) * r * t, z + Math.sin(a) * r * t, Math.cos(a), Math.sin(a)]; };
    for (let k = 0; k < sides; k++) {
      const [x0, z0, n0, l0] = ring(k, 1), [x1, z1, n1, l1] = ring(k + 1, 1), [x2, z2] = ring(k + 1, taper), [x3, z3] = ring(k, taper);
      m.quad([[x0, y - 2, z0], [x3, y + h, z3], [x2, y + h, z2], [x1, y - 2, z1]], [(n0 + n1) / 2, 0, (l0 + l1) / 2], c, [[0, 0, 0, 3], [0, h, 0, 3], [1, h, 0, 3], [1, 0, 0, 3]], [STYLE.plain, 2, 0]);
      m.face([[x, y + h, z], [x3, y + h, z3], [x2, y + h, z2]], c, [STYLE.roof, 0, 0]);
    }
  }
  tiles.set('stacks', m);
  for (const t of tiles.values()) {
    if (!t.pos.length) continue;
    const mesh = new THREE.Mesh(t.geometry(), material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
