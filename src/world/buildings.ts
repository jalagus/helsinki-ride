// Buildings from real outlines and floor counts. Facades (windows, bricks,
// panels, boards) are computed in the shader, in metres, so they stay sharp.
import * as THREE from 'three';
import type { Building, World } from './data';
import type { SurfaceUniforms } from './surfaces';
import { LAYER, SHADED, SURFACE_GLSL } from './textures';
import { landmark, stackLook } from './landmarks';
import { underpass } from './underpass';
import { STYLE, TEXTURE } from './styles';
import { inRing, type Terrain } from './terrain';


const PALETTE = {
  plaster: ['#e6dcc4', '#eadfb8', '#dfd3bd', '#e9e6dc', '#d9c9a5', '#dccdc0', '#cfd2c8', '#e3cda8', '#d8d5cd'],
  brick: ['#9a6450', '#8a5847', '#a87058', '#c3a382', '#77503f', '#cfc0a4', '#94644f'],
  concrete: ['#c9c6be', '#d5d1c6', '#bdbcb8', '#d9d3c4', '#cbc3b4'],
  wood: ['#a8422f', '#d9c17c', '#e4e0d2', '#8c9a86', '#b7a27f', '#6f7f86', '#9b3f2d'],
  metal: ['#9aa3a8', '#c4c8c9', '#6f7a80', '#b3b7b2'],
  stone: ['#b8ada0', '#a79c90', '#c5bbac'],
  glass: ['#7f98a3', '#8fa6ae'], render: ['#d9c9a5', '#c2aa8c', '#dccdc0', '#e3cda8', '#b9ab95'], pebble: ['#c4bcb0', '#b5aea4'], copper: ['#83998b'],
} as Record<string, string[]>;
const ROOFS = { flat: ['#4b4c4e', '#5a5855', '#3f4143', '#6d6a65'], tile: ['#8a4a38', '#4a4745', '#7a4133', '#5b5f62', '#3b3b3d'] };

const hash = (x: number, z: number, k = 0) => {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};
const pick = <T,>(list: T[], r: number) => list[Math.min(list.length - 1, Math.floor(r * list.length))];

export class Mesher {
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

export const area = (r: [number, number][]) => r.reduce((s, [x, z], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * z; }, 0) / 2;

/** Smallest rectangle around an outline: centre, long axis, half lengths. */
export function rectangle(ring: [number, number][]) {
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

export function addBuilding(m: Mesher, b: Building, terrain: Terrain) {
  const ring = area(b.p) > 0 ? b.p : [...b.p].reverse(); // clockwise on the map: outside is to the right
  const [sx, sz] = ring[0];
  const r = (k: number) => hash(sx, sz, k);
  const ground = ring.map(([x, z]) => terrain.ground(x, z));
  const low = Math.min(...ground);
  const base = (low + ground.reduce((s, v) => s + v, 0) / ground.length) / 2;
  const top = base + b.h, foot = b.lo ? base + b.lo : low - 1.5;

  const kind = b.m && PALETTE[b.m] ? b.m
    : b.u === 'cabin' || b.u === 'shed' ? 'wood'
      : b.u === 'house' ? (r(1) < 0.6 ? 'wood' : 'plaster')
        : b.y && b.y < 1960 ? 'plaster' : b.y && b.y < 1995 ? (r(1) < 0.5 ? 'brick' : 'concrete') : r(1) < 0.6 ? 'plaster' : 'brick';
  const colour = new THREE.Color(b.c && /^#|^[a-z]+$/.test(b.c) ? THREE.Color.NAMES[b.c as keyof typeof THREE.Color.NAMES] ?? (b.c.startsWith('#') ? b.c : pick(PALETTE[kind], r(2))) : pick(PALETTE[kind], r(2)));
  // Map colours are plain words like "red"; real paint and brick are never that pure.
  const hsl = colour.getHSL({ h: 0, s: 0, l: 0 });
  if (b.c) colour.setHSL(hsl.h, Math.min(hsl.s, 0.42), Math.min(0.72, Math.max(0.2, hsl.l)));
  const era = !b.y ? 1 : b.y < 1946 ? 0 : b.y < 1961 ? 1 : b.y < 1988 ? 2 : 3;
  const texture = TEXTURE[kind] + 16 * era;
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
    m.quad([[ax, foot, az], [ax, top, az], [bx, top, bz], [bx, foot, bz]], [dz, 0, -dx], colour,
      [w(0, foot - base), w(0, b.h), w(len, b.h), w(len, foot - base)], [style, texture, seed]);
    if (q === ring) walls.push({ ax, az, dx, dz, len });
    const out = (u: number, o: number, y: number) => [ax + dx * u + dz * o, y, az + dz * u - dx * o], trim = [STYLE.metal, 0, seed];
    if (b.r === 'flat' && b.h > 2.6) {
      // Older houses have an eave that throws a shadow; later ones a metal-capped edge.
      const o = era === 0 && b.u === 'home' ? 0.42 : era === 1 && b.u === 'home' ? 0.28 : 0.07, y1 = top + 0.26, y0 = top + (o > 0.1 ? 0.06 : -0.12), metal = new THREE.Color(era === 0 ? '#54585a' : '#6f7475').lerp(colour, 0.2);
      m.face([out(-o, o, y1), out(len + o, o, y1), out(len + o, o, y0), out(-o, o, y0)], metal, trim, false);
      m.face([out(-o, o, y1), out(len + o, o, y1), out(len + o, -0.25, y1), out(-o, -0.25, y1)], metal, trim);
      m.face([out(0, -0.25, y1), out(0, -0.25, top - 0.05), out(len, -0.25, top - 0.05), out(len, -0.25, y1)], metal, trim, false);
      if (o > 0.1) m.face([out(-o, o, y0), out(len + o, o, y0), out(len, -0.02, y0 - 0.12), out(0, -0.02, y0 - 0.12)], colour, [STYLE.plain, 0, seed], false);
    }
    // The plinth stands a little proud of the wall.
    if (!b.lo && b.u !== 'shed' && len > 1) {
      const y1 = base + plinth, y0 = low - 1.5, o = 0.05;
      m.quad([out(-o, o, y0), out(-o, o, y1), out(len + o, o, y1), out(len + o, o, y0)], [dz, 0, -dx], colour, [[0, y0 - y1, 0, 3], [0, -0.01, 0, 3], [len, -0.01, 0, 3], [len, y0 - y1, 0, 3]], [STYLE.plain, texture, seed]);
      m.face([out(-o, o, y1), out(len + o, o, y1), out(len, 0, y1 + 0.02), out(0, 0, y1 + 0.02)], new THREE.Color('#77736c'), trim);
    }
    if (q === ring && len > 8 && b.u !== 'work' && b.u !== 'shed') {
      const [px, , pz] = out(0.22, 0.09, 0);
      box(m, px, pz, dx, dz, 0.05, 0.05, base - 0.2, top - 0.1, new THREE.Color('#8b9092').lerp(colour, 0.3), seed, STYLE.metal);
    }
  });

  // Balconies on the longer facades that get the sun.
  if (b.u === 'home' && b.f >= 3 && b.y !== 0) {
    const front = walls.filter((w) => w.len > 9).sort((p, q) => q.len * (1.4 - q.dx * 0.6) - p.len * (1.4 - p.dx * 0.6)).slice(0, 2);
    const usual = era === 0 ? ['concrete', null] : era === 1 ? (r(5) < 0.5 ? ['concrete', '#d9d6cc'] : ['metal', null]) : era === 2 ? (r(5) < 0.6 ? ['concrete', null] : ['glass', '#6f8a94']) : ['glass', '#93a6ab'];
    const [what, tint] = b.b ?? usual, front_ = new THREE.Color(tint ?? '#c9c6bd'); if (!tint) front_.lerp(colour, 0.6);
    const wide = era === 0 ? 0.62 : era === 1 ? 0.88 : 0.96, out_ = era === 0 ? 0.95 : era === 1 ? 1.25 : 1.6, every = era >= 2 ? 2 : r(6) < 0.5 ? 2 : 3;
    for (const w of front) {
      const bays = Math.max(1, Math.round(w.len / 3.3)), bay = w.len / bays;
      for (let k = 1; k < bays - 0.5; k += every) for (let f = 1; f < b.f; f++) {
        const mid = (k + 0.5) * bay, half = (bay * wide) / 2, y = base + plinth + f * floor - 0.12, u0 = mid - half, u1 = mid + half;
        if (b.lo && y < base + b.lo) continue;
        balcony(m, (u, o, h) => [w.ax + w.dx * u + w.dz * o, y + h, w.az + w.dz * u - w.dx * o], u0, u1, out_, what!, front_, colour, seed, era >= 3 && r(8) < 0.75);
      }
    }
  }

  if (b.r === 'flat') {
    const roof = new THREE.Color(b.k?.[0] === 'copper' || b.k?.[0] === 'felt' ? b.k[1]! : pick(ROOFS.flat, r(4)));
    const contour = ring.map(([x, z]) => new THREE.Vector2(x, z)), holes = rings.slice(1).map((q) => q.map(([x, z]) => new THREE.Vector2(x, z)));
    const all = [contour, ...holes].flat();
    for (const t of THREE.ShapeUtils.triangulateShape(contour, holes)) {
      m.face(t.map((i) => [all[i].x, top - 0.02, all[i].y]), roof, [STYLE.roof, 0, seed]);
      if (b.lo) m.face(t.map((i) => [all[i].x, foot, all[i].y]).reverse(), colour, [STYLE.plain, 0, seed], false);
    }
    // Lift housings and vents.
    const c = rectangle(ring);
    if (b.f >= 3 && c.w > 5) for (let k = 0; k < Math.max(1, Math.round(c.l / 14)); k++) {
      const s = (hash(sx, sz, 20 + k) - 0.5) * c.l * 1.4, x = c.cx + c.ux * s, z = c.cz + c.uz * s;
      if ([-3, 3].some((e) => !inRing(x + c.ux * e, z + c.uz * e, ring))) continue;
      box(m, x, z, c.ux, c.uz, 2.2, 1.6, top - 0.1, top + 2.3, colour.clone().multiplyScalar(0.85), seed);
    }
    return;
  }

  const q = rectangle(ring);
  const pitch = b.u === 'home' ? 0.34 : b.u === 'shed' ? 0.3 : 0.62;
  const over = b.u === 'shed' ? 0.2 : 0.45;
  const hw = q.w + over, hl = q.l + over;
  const rise = hw * pitch, eave = top - over * pitch;
  const cover = b.k?.[0] ?? (b.u === 'shed' || b.u === 'cabin' ? 'felt' : r(9) < 0.45 ? 'sheet' : 'tile'), roof = new THREE.Color(b.k?.[1] ?? pick(cover === 'tile' ? ROOFS.tile : ['#54585a', '#6a4a40', '#3f4346'], r(4)));
  const at = (s: number, t: number, y: number) => [q.cx + q.ux * s - q.uz * t, y, q.cz + q.uz * s + q.ux * t];
  const ridge = b.r === 'hipped' ? Math.max(0.2, hl - hw) : hl;
  const s = [cover === 'tile' ? STYLE.tile : cover === 'felt' ? STYLE.roof : STYLE.sheet, 0, seed];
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

/** A slab with an upright front, a handrail, and sometimes glass up to the ceiling. */
export function balcony(m: Mesher, at: (u: number, o: number, h: number) => number[], u0: number, u1: number, out: number, what: string, front: THREE.Color, wall: THREE.Color, seed: number, closed: boolean) {
  const slab = new THREE.Color('#b9b6ad').lerp(wall, 0.35), plain = [STYLE.plain, 0, seed], rail = [STYLE.metal, 0, seed], dark = new THREE.Color('#3a3d3f');
  const brick = (a0: number, a1: number, o0: number, o1: number, h0: number, h1: number, c: THREE.Color, s: number[], ends = true) => {
    const L = a1 - a0, H = h1 - h0;
    m.face([at(a0, o1, h1), at(a1, o1, h1), at(a1, o1, h0), at(a0, o1, h0)], c, s, false, [[0, H], [L, H], [L, 0], [0, 0]]);
    m.face([at(a0, o0, h1), at(a1, o0, h1), at(a1, o1, h1), at(a0, o1, h1)], c, s);
    m.face([at(a0, o0, h0), at(a0, o1, h0), at(a1, o1, h0), at(a1, o0, h0)], c, s, false);
    if (ends) for (const a of [a0, a1]) m.face([at(a, o0, h1), at(a, o1, h1), at(a, o1, h0), at(a, o0, h0)], c, s, false, [[0, H], [o1 - o0, H], [o1 - o0, 0], [0, 0]]);
  };
  brick(u0, u1, 0, out, -0.16, 0, slab, plain);
  const glass = what === 'glass' || what === 'glassy', s = [STYLE.balcony, glass ? 8 : what === 'metal' || what === 'copper' ? 4 : what === 'wood' ? 3 : 2, seed], lift = what === 'metal' ? 0.07 : 0, t = glass ? 0.02 : 0.07;
  brick(u0, u1, out - t, out, lift, 1.02, front, s);
  for (const [a, b] of [[u0, u0 + t], [u1 - t, u1]]) { m.face([at(a, 0, 1.02), at(a, out, 1.02), at(a, out, lift), at(a, 0, lift)], front, s, false, [[0, 1], [out, 1], [out, 0], [0, 0]]); m.face([at(b, 0, 1.02), at(b, out, 1.02), at(b, out, lift), at(b, 0, lift)], front, s, false, [[0, 1], [out, 1], [out, 0], [0, 0]]); }
  brick(u0 - 0.02, u1 + 0.02, out - t - 0.02, out + 0.02, 1.04, 1.09, dark, rail);
  if (closed) for (const [p, q] of [[at(u0, out - 0.03, 0), at(u1, out - 0.03, 0)], [at(u0, 0, 0), at(u0, out - 0.03, 0)], [at(u1, out - 0.03, 0), at(u1, 0, 0)]]) {
    const L = Math.hypot(q[0] - p[0], q[2] - p[2]);
    m.face([[p[0], p[1] + 2.6, p[2]], [q[0], q[1] + 2.6, q[2]], [q[0], q[1] + 1.09, q[2]], [p[0], p[1] + 1.09, p[2]]], new THREE.Color('#9fb0b3'), [STYLE.balcony, 8, seed], false, [[0, 1.5], [L, 1.5], [L, 0], [0, 0]]);
  }
}

export function box(m: Mesher, x: number, z: number, ux: number, uz: number, l: number, w: number, y0: number, y1: number, c: THREE.Color, seed: number, kind = STYLE.plain) {
  const at = (s: number, t: number, y: number) => [x + ux * s - uz * t, y, z + uz * s + ux * t];
  const p = [[-l, -w], [l, -w], [l, w], [-l, w]];
  p.forEach(([s0, t0], i) => {
    const [s1, t1] = p[(i + 1) % 4];
    m.face([at(s0, t0, y0), at(s0, t0, y1), at(s1, t1, y1), at(s1, t1, y0)], c, [kind, 0, seed], false);
  });
  m.face(p.map(([s, t]) => at(s, t, y1)), c, [STYLE.roof, 0, seed]);
}

export function facadeMaterial(noise: THREE.Texture, look: SurfaceUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  const shaded = SHADED('gLit', 'gOpen');
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, look, { uNoise: { value: noise } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aWall; attribute vec3 aStyle; varying vec4 vWall; flat varying vec3 vStyle; varying vec3 vW, vWn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = aWall; vStyle = aStyle; vW = position; vWn = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vWall; flat varying vec3 vStyle; varying vec3 vW, vWn; uniform sampler2D uNoise; ${SURFACE_GLSL}
        float gGlass, gRough, gLit = 1.0, gOpen = 1.0, gMetal = 0.0; vec3 gGlow, gNormal; vec2 gTilt;
        float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        // 1 inside the rectangle centred at c with half size h, edges softened by the pixel size.
        float rect(vec2 p, vec2 c, vec2 h) {
          vec2 w = fwidth(vWall.xy) * 0.6 + 0.0008, e = smoothstep(h + w, h - w, abs(p - c));
          return e.x * e.y;
        }
        /** Water marks hanging from an edge: x along it, down metres below it. Each runs as far as it happens to. */
        float drips(float x, float down, float seed, float reach) {
          vec4 a = texture2D(uNoise, vec2(x * 0.31, seed)), b = texture2D(uNoise, vec2(x * 1.9, seed + 0.37)); float len = reach * (0.10 + 1.5 * smoothstep(0.32, 0.72, a.g * 0.55 + b.g * 0.45) * (0.4 + b.b));
          return smoothstep(0.0, 0.04, down) * smoothstep(len, len * 0.15, down) * (0.35 + 0.65 * smoothstep(0.35, 0.65, texture2D(uNoise, vec2(x * 4.1, down * 0.06 + seed)).g));
        }
        /** Years of weather on a wall. soft is 1 for painted render, less for brick and boards. */
        void weather(inout vec3 c, inout vec3 n, inout float rough, vec2 p, vec3 N, float seed, float away, float soft) {
          vec2 o = p + seed * vec2(37.0, 11.0); vec4 a = texture2D(uNoise, o * 0.031), b = texture2D(uNoise, o * 0.17 + 0.3), d = texture2D(uNoise, o * 1.13 + 0.6);
          float old = 0.22 + 0.58 * pow(fract(seed * 61.0), 1.6), near = 1.0 - smoothstep(5.0, 16.0, away), close = 1.0 - smoothstep(18.0, 60.0, away);
          // Faded and darkened in clouds, from whole storeys down to a hand's width.
          float cloud = a.r * 0.45 + b.r * 0.35 + d.g * 0.20; c *= 1.0 + (cloud - 0.5) * 0.75 * old;
          c = mix(c, c * vec3(0.80, 0.78, 0.72), smoothstep(0.50, 0.68, a.g * 0.5 + b.g * 0.5) * 0.65 * old);
          // Sand in the paint, down to a millimetre.
          vec4 s1 = texture2D(uNoise, o * 3.7), s2 = texture2D(uNoise, o * 11.0); c *= 1.0 + near * ((s1.b - 0.5) * 0.30 + (s2.g - 0.5) * 0.24); n.xy += near * soft * (vec2(s1.b, texture2D(uNoise, o * 3.7 + 0.5).b) - 0.5) * 0.45;
          // Mended places: filled and painted over in nearly the same colour.
          vec2 q = o / vec2(5.3, 3.7), i = floor(q), r = (q - i - 0.25 - 0.5 * vec2(rnd(i + 1.0), rnd(i + 2.0))) * vec2(5.3, 3.7); float edge = max(abs(r.x) - 0.25 - 1.1 * rnd(i + 3.0), abs(r.y) - 0.2 - 0.7 * rnd(i + 4.0)) + 0.16 * (b.g - 0.5) + 0.05 * (d.g - 0.5);
          float mend = smoothstep(0.03, -0.03, edge) * step(0.66, rnd(i + 5.0)) * soft; c *= mix(vec3(1.0), rnd(i + 6.0) > 0.5 ? vec3(1.10, 1.09, 1.07) : vec3(0.86, 0.87, 0.88), mend * 0.8);
          // Hair cracks wander where two noises cross.
          float path = abs(texture2D(uNoise, o * 0.052 + 0.13 + 0.010 * d.rg).r - 0.5) + 0.004 * d.b, crack = smoothstep(0.0060, 0.0030, path) * smoothstep(0.50, 0.60, b.r) * close * soft * old; c *= 1.0 - 0.45 * crack;
          // Paint has come off in flakes and shows the grey render below.
          float flake = smoothstep(0.715, 0.73, b.g * 0.45 + d.g * 0.30 + a.b * 0.25 + 0.10 * smoothstep(1.6, 0.0, p.y) + 0.09 * (old - 0.8)) * soft * close;
          c = mix(c, vec3(0.34, 0.325, 0.30) * (0.75 + 0.5 * s1.b), flake * 0.85); rough = mix(rough, 0.97, flake);
          // Streaks of soot and lichen from above, worst on the weather side; green on walls that never dry.
          float runs = texture2D(uNoise, vec2(o.x * 0.23, o.y * 0.011)).g * 0.6 + texture2D(uNoise, vec2(o.x * 0.9, o.y * 0.022)).b * 0.4;
          c *= 1.0 - 0.27 * old * smoothstep(0.50, 0.70, runs) * (0.5 + 0.8 * a.g) * (0.45 + 0.55 * soft);
          float north = smoothstep(0.1, -0.8, N.z); c = mix(c, vec3(0.10, 0.115, 0.055) * (0.6 + 0.8 * d.b), (0.06 + 0.24 * old) * smoothstep(0.48, 0.66, b.r * 0.5 + d.g * 0.2 + 0.34 * exp(-max(p.y + 0.4, 0.0) * 0.55) + 0.10 * north));
          // Rain throws earth at the foot of the wall.
          c = mix(c, vec3(0.155, 0.130, 0.098) * (0.6 + 0.8 * d.b), 0.45 * smoothstep(0.75 + 0.5 * b.g, -0.45, p.y + 0.35 * d.g) * smoothstep(0.25, 0.6, d.g * 0.6 + b.r * 0.4 + 0.12));
        }
        /** Does the sun reach a point this deep behind an opening? */
        float sunIn(vec2 g, vec2 mid, vec2 h, vec3 sun, float deep) {
          if (sun.z < 0.01) return 0.0;
          vec2 e = h - abs(g + sun.xy / sun.z * deep - mid), w = vec2(0.006 + deep * 0.06); e = smoothstep(-w, w, e); return e.x * e.y;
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
          int kind = int(vStyle.x + 0.5), code = int(vStyle.y + 0.5), tex = code % 16, era = code / 16;
          vec2 p = vWall.xy; vec2 px = dFdx(p), py = dFdy(p); float fw = max(fwidth(p.x), fwidth(p.y));
          vec3 eye = normalize(vW - cameraPosition), N = normalize(vWn); if (dot(N, eye) > 0.0) N = -N;
          float away = length(vW - cameraPosition);
          // Directions along and up the surface, from how the texture lies on it.
          vec3 e1 = dFdx(vW), e2 = dFdy(vW), r1 = cross(e2, N), r2 = cross(N, e1), T = normalize(r1 * px.x + r2 * py.x + vec3(1e-9)), B = normalize(r1 * px.y + r2 * py.y + vec3(1e-9));
          vec3 sun = vec3(dot(uSun, T), dot(uSun, B), dot(uSun, N)), e = vec3(dot(eye, T), dot(eye, B), max(-dot(eye, N), 0.02));
          gGlass = 0.0; gGlow = vec3(0.0); gTilt = vec2(0.0);

          // The opening is worked out first: nothing below it needs relief.
          bool windows = vWall.z > 0.0 && kind >= 1 && kind <= 3 && p.y > 0.0;
          int layer = kind == 4 ? ${LAYER.felt} : kind == 5 ? ${LAYER.tiles} : kind == 9 ? ${LAYER.seam} : tex == 1 ? ${LAYER.brick} : tex == 3 ? ${LAYER.boards} : tex == 4 ? ${LAYER.seam} : tex == 5 ? ${LAYER.render} : tex == 6 ? ${LAYER.pebble} : tex == 7 ? ${LAYER.rock} : ${LAYER.smooth};
          bool plinth = p.y < 0.0 && kind < 4; if (plinth) layer = tex == 5 || tex == 1 ? ${LAYER.render} : ${LAYER.smooth};
          bool bare = kind == 7 || kind == 8 || kind == 10 || (kind == 6 && tex == 8); vec4 big = texture2D(uNoise, p * 0.021 + vStyle.z), fine = texture2D(uNoise, p * 0.43);
          Surf s; s.lit = 1.0; s.open = 1.0; s.normal = vec3(0.0, 0.0, 1.0); s.rough = 0.45; s.height = 0.5;
          if (!bare) {
            bool laid = layer == ${LAYER.brick} || layer == ${LAYER.tiles} || layer == ${LAYER.boards} || layer == ${LAYER.seam};
            s = readSurface(layer, p + vStyle.z * (laid ? vec2(0.0) : vec2(7.0, 3.0)), px, py, e, sun, away, vec2(laid ? -1.0 : texture2D(uNoise, p * 0.03 + vStyle.z * 3.0).r));
            // From afar single bricks melt into one tone; without this the pattern shows as blotches that repeat.
            if (layer == ${LAYER.brick}) { float far_ = 0.72 * smoothstep(0.012, 0.060, fw); vec3 mean = textureLod(uColour, vec3(p / 2.1, float(layer)), 7.0).rgb; s.colour = mix(s.colour, mean * mean * 0.94, far_); s.height = mix(s.height, 0.62, far_); s.normal = normalize(mix(s.normal, vec3(0.0, 0.0, 1.0), far_)); }
            if (plinth) c = mix(vec3(0.27, 0.262, 0.25), c, 0.22) * s.colour * 2.0;
            else if (layer == ${LAYER.brick}) c = mix(s.colour * 0.92, c * s.colour * 2.1, smoothstep(0.34, 0.50, s.height));
            else if (layer == ${LAYER.rock}) c = s.colour * 1.05;
            else c *= s.colour * 2.0;
          }
          gRough = s.rough; gLit = s.lit; gOpen = mix(1.0, s.open, 0.85); vec3 n = s.normal;
          if (kind == 4) c *= mix(1.0, 0.70, smoothstep(0.56, 0.68, big.g)) * (0.8 + 0.4 * big.r);
          else if (kind == 6) { gRough = tex == 4 ? 0.45 : 0.85; if (tex < 8) {
              // Balconies and other parts: water marks from the top edge, rust and grime along the bottom.
              weather(c, n, gRough, p + vec2(0.0, 3.0), N, fract(vStyle.z * 3.0) * 0.8, away, 0.35); vec4 m = texture2D(uNoise, vW.xz * 0.9 + vStyle.z);
              c *= 1.0 - 0.17 * smoothstep(0.46, 0.70, texture2D(uNoise, vec2(p.x * 0.34 + vStyle.z * 9.0, p.y * 0.05)).g) * smoothstep(0.3, 0.7, m.r + 0.1); if (N.y < -0.5) c = mix(c * 0.8, vec3(0.13, 0.12, 0.10), 0.5 * smoothstep(0.4, 0.65, m.g));
              c = mix(c, vec3(0.20, 0.095, 0.045), 0.28 * smoothstep(0.68, 0.76, texture2D(uNoise, vec2(p.x * 0.6, p.y * 0.05) + vStyle.z).g)); } if (tex == 8) {
              // Glazing in panes, with the pale balcony behind it.
              float joint = smoothstep(0.012 + fw, 0.006, abs(fract(p.x / 0.8) - 0.5) * 0.8) * clamp(1.0 - fw * 8.0, 0.0, 1.0), depth = 0.35 + 0.65 * fract(sin(floor(p.x / 0.8) * 7.1 + vStyle.z * 60.0) * 43.0);
              gGlass = 0.9 * (1.0 - joint); gGlow = c * (1.0 - joint) * mix(0.10, 0.34, depth) * (0.6 + 0.4 * clamp(p.y, 0.0, 1.5)) * vec3(0.95, 1.0, 1.02); c *= 0.10; gRough = 0.05;
            } }
          else if (kind == 7) { c *= 0.88 + 0.16 * fine.r; gRough = 0.42; }
          else if (kind == 10) {
            // Unpainted timber turned grey: long grain, drying cracks, knots, silver where the rain reaches and brown where it does not.
            vec2 o = p + vStyle.z * vec2(37.0, 11.0); float g1 = texture2D(uNoise, o * vec2(7.0, 0.20)).r, g2 = texture2D(uNoise, o * vec2(23.0, 0.55) + 0.3).g, slow = texture2D(uNoise, o * vec2(1.3, 0.16) + 0.7).b;
            float split = 1.0 - smoothstep(0.0, 0.035 + fw * 2.0, abs(texture2D(uNoise, o * vec2(3.1, 0.07) + 0.5).g - 0.5)), some = smoothstep(0.52, 0.62, texture2D(uNoise, o * vec2(1.7, 0.45) + 0.2).r), near = clamp(1.0 - fw * 60.0, 0.0, 1.0);
            vec2 cell = floor(o / vec2(0.16, 0.62)), k = (fract(o / vec2(0.16, 0.62)) - 0.25 - 0.5 * vec2(rnd(cell), rnd(cell + 3.7))) * vec2(0.16, 0.62); float knot = step(0.55, rnd(cell + 8.1)) * smoothstep(0.016, 0.007, length(k * vec2(1.0, 0.6)));
            c *= 0.62 + 0.46 * g1 + 0.30 * g2; c = mix(c, c * vec3(1.03, 0.97, 0.89), smoothstep(0.45, 0.62, slow)); c *= 1.0 - 0.42 * split * some * mix(0.5, 1.0, near); c = mix(c, vec3(0.085, 0.062, 0.045), 0.7 * knot);
            c = mix(c, c * vec3(0.66, 0.56, 0.44), smoothstep(-0.2, -0.8, N.y)); n.x += near * ((g1 - 0.5) * 0.9 + (g2 - 0.5) * 0.7); gRough = 0.92; gOpen *= 1.0 - 0.4 * split * some;
          }
          else if (kind == 8) {
            // A wall of glass between slender posts. Room for one storey behind each row of panes.
            vec2 cell = floor(p / vWall.zw), q = p - cell * vWall.zw, a = min(q, vWall.zw - q); float id = rnd(cell + vStyle.z * 91.0), post = 1.0 - smoothstep(0.045, 0.045 + fw, a.x), rail = 1.0 - smoothstep(0.035, 0.035 + fw, a.y), f = max(post, rail);
            vec3 inside = room(q, e, vWall.zw, id * 0.4); gGlow = (1.0 - f) * inside * (vec3(0.07, 0.085, 0.10) + vec3(1.0, 0.66, 0.36) * emissive.r * 1.1);
            c = mix(vec3(0.012), c * (0.8 + 0.4 * fine.r), f); gGlass = 1.0 - f; gRough = 0.6; gTilt = (vec2(rnd(cell + 1.7), rnd(cell + 9.2)) - 0.5) * 0.02;
            n.x += (q.x < 0.5 * vWall.z ? 1.0 : -1.0) * post * 0.5 * smoothstep(0.02, 0.04, a.x);
          } else if (kind == 5 || kind == 9) { c *= 0.82 + 0.36 * big.r; }
          else {
            c *= 0.90 + 0.18 * big.r;
            if (tex == 2 && vWall.z > 0.0 && !plinth) {
              // Joints between cast panels, sealed with a dark strip.
              vec2 f = vec2(fract(p.x / vWall.z), fract(p.y / vWall.w)) * vWall.zw, d = min(f, vWall.zw - f); float seam = smoothstep(0.012 + fw, 0.008, min(d.x, d.y)) * clamp(1.0 - fw * 5.0, 0.0, 1.0);
              c *= (0.94 + 0.12 * rnd(floor(p / vWall.zw) + 3.0)) * (1.0 - 0.65 * seam); gOpen *= 1.0 - 0.5 * seam;
              float bevel = clamp(1.0 - fw * 40.0, 0.0, 1.0); n.xy += bevel * vec2(d.x < 0.022 ? (f.x < d.x + 0.001 ? -0.5 : 0.5) : 0.0, d.y < 0.022 ? (f.y < d.y + 0.001 ? -0.5 : 0.5) : 0.0);
            }
            // Rain streaks from above, splashed dirt from below, soot under the eaves.
            weather(c, n, gRough, p, N, vStyle.z, away, tex == 1 || tex == 7 ? 0.0 : tex == 3 || tex == 4 ? 0.45 : 1.0);
            if (plinth) c *= mix(vec3(1.0), vec3(0.62, 0.66, 0.50), smoothstep(0.45, 0.7, fine.r) * 0.6);
          }

          if (windows) {
            vec2 cell = floor(p / vWall.zw), q = p - cell * vWall.zw;
            float house = floor(vStyle.z * 97.0), id = rnd(cell + house), way = fract(vStyle.z * 53.0);
            bool door = kind == 1 && cell.y < 0.5 && rnd(vec2(cell.x, house + 5.0)) < 0.17, shop = kind == 2 && cell.y < 0.5;
            // Small panes before the war, wide bands in the sixties, tall single panes today.
            float some = rnd(vec2(cell.x, house)), most = vWall.z * 0.5 - (era == 2 ? 0.25 : 0.42);
            float wide = kind == 2 ? vWall.z * 0.5 - (era == 0 ? 0.45 : 0.20) : min(most, era == 0 ? (some < 0.3 ? 0.90 : 0.58) : era == 1 ? (some < 0.4 ? 1.05 : 0.72) : era == 2 ? (some < 0.6 ? 1.6 : 0.8) : (some < 0.45 ? 1.15 : 0.62));
            float tall = kind == 2 ? vWall.w * (era == 0 ? 0.31 : 0.27) : era == 0 ? 0.76 : era == 1 ? 0.70 : era == 2 ? 0.66 : 0.92;
            vec2 mid = vec2(vWall.z * 0.5, kind == 2 ? vWall.w * 0.55 : era == 3 ? 0.55 + tall : 0.95 + tall);
            if (door) { wide = 0.62; tall = 1.12; mid.y = 1.12; }
            if (shop) { tall = vWall.w * 0.40; mid.y = tall + 0.15; }
            vec2 h = vec2(wide, tall);
            vec3 wn = normalize(vWn), along = vec3(-wn.z, 0.0, wn.x), d = vec3(dot(eye, along), eye.y, max(-dot(eye, wn), 0.02)), sd = vec3(dot(uSun, along), uSun.y, dot(uSun, wn));
            float open = rect(q, mid, h), deep = kind == 2 ? 0.12 : tex == 3 ? 0.07 : 0.19;
            vec2 g = q + d.xy / d.z * deep, w = abs(g - mid);
            bool pane = w.x < h.x && w.y < h.y;
            vec3 seen, turned = wn; float glass = 0.0, lit;
            if (!pane) {
              // The sides, head and sill of the opening, each facing its own way.
              vec2 t = (h - (q - mid) * sign(d.xy)) / (abs(d.xy) + 1e-4);
              bool side = t.x < t.y; float at = max(min(t.x, t.y), 0.0); vec2 hit = q + d.xy * at; float in_ = clamp(at * d.z, 0.0, deep);
              turned = side ? -along * sign(d.x) : vec3(0.0, -sign(d.y), 0.0);
              seen = side || d.y > 0.0 ? diffuseColor.rgb * 0.92 : (tex == 3 ? diffuseColor.rgb * 0.9 : vec3(0.42, 0.43, 0.43));
              lit = sunIn(mix(mid, hit, 0.995), mid, h, sd, in_) ; gOpen = mix(gOpen, 0.85 - 0.45 * in_ / deep, open);
            } else {
              float bar = door ? 0.09 : 0.055, near = 1.0 - rect(g, mid, h - bar);
              float post = kind == 1 && !door && (era == 3 ? h.x > 0.9 : true) ? 1.0 - smoothstep(0.032, 0.032 + fw, abs(g.x - mid.x + (era > 0 ? h.x * 0.42 : 0.0))) : 0.0;
              if (kind == 1 && era == 2 && h.x > 1.2) post = max(post, 1.0 - smoothstep(0.032, 0.032 + fw, abs(g.x - mid.x - h.x * 0.42)));
              if (shop || kind == 2) post = 1.0 - smoothstep(0.024, 0.024 + fw, abs(fract((g.x - mid.x) / (h.x * 0.6667) + 0.5) - 0.5) * h.x * 0.6667);
              float cross_ = kind == 1 && !door && era == 0 ? 1.0 - smoothstep(0.022, 0.022 + fw, abs(g.y - mid.y - tall * 0.42)) : 0.0;
              float frame = max(near, max(post, cross_));
              vec3 frameC = kind == 2 || door ? vec3(0.055, 0.06, 0.065) : era == 3 ? vec3(0.06, 0.063, 0.068) : way < (era == 2 ? 0.25 : 0.62) ? vec3(0.70, 0.69, 0.66) : way < 0.8 ? vec3(0.21, 0.12, 0.065) : vec3(0.10, 0.075, 0.06);
              if (door) { frameC = mix(vec3(0.20, 0.10, 0.05), vec3(0.06, 0.09, 0.08), step(0.5, fract(vStyle.z * 7.0))); if (g.y < 0.75) { frame = 1.0; float groove = smoothstep(0.008, 0.003, abs(fract(g.x / 0.11) - 0.5) * 0.11); frameC *= 1.0 - 0.6 * groove; } }
              glass = 1.0 - frame; lit = sunIn(g, mid, h, sd, deep);
              vec3 inside = room(g, d, vWall.zw, id);
              // Curtains and blinds hang just behind some panes, and the sun falls on them.
              float drawn = step(0.42, id) * step(abs(1.0 - abs(g.x - mid.x) / h.x), 0.16 + 0.42 * fract(id * 31.0)), blind = step(0.86, id) * step(mid.y + h.y * (1.0 - 2.0 * fract(id * 57.0)), g.y);
              vec3 cloth = mix(vec3(0.66, 0.64, 0.60), vec3(0.50, 0.42, 0.34), step(0.6, fract(id * 41.0))) * (0.62 + 0.38 * sin(g.x * 62.0 + 3.0 * sin(g.y * 1.5)));
              if (door || shop) drawn = blind = 0.0;
              float hung = max(max(drawn, 0.0), blind);
              inside = mix(inside, cloth, max(drawn, 0.0)); inside = mix(inside, vec3(0.62) * (0.70 + 0.30 * smoothstep(0.1, 0.5, fract(g.y * 22.0))), blind);
              // Pot plants on some sills.
              vec2 pot = g - vec2(mid.x + (fract(id * 77.0) - 0.5) * h.x, mid.y - h.y + 0.05); float leafy = step(0.55, fract(id * 91.0)) * float(kind == 1 && !door);
              float leaves = leafy * step(length((pot - vec2(0.0, 0.26)) * vec2(1.0, 0.75)) + 0.09 * sin(atan(pot.y - 0.26, pot.x) * 9.0 + id * 40.0), 0.15), clay = leafy * step(abs(pot.x), 0.065 + 0.15 * pot.y) * step(0.0, pot.y) * step(pot.y, 0.12);
              inside = mix(inside, vec3(0.05, 0.11, 0.035), leaves); inside = mix(inside, vec3(0.36, 0.18, 0.10), clay); hung = max(hung, max(leaves, clay));
              float lamp = step(0.55, fract(id * 13.7));
              gGlow = glass * open * inside * (vec3(0.085, 0.10, 0.12) + hung * lit * max(sd.z, 0.0) * 0.55 * clamp(1.15 - emissive.r, 0.0, 1.0) + vec3(1.0, 0.62, 0.30) * lamp * emissive.r * 1.6);
              gGlow *= 1.0 - 0.4 * smoothstep(0.32, 0.0, mid.y + h.y - g.y);
              gTilt = (vec2(rnd(cell + 1.7), rnd(cell + 9.2)) - 0.5) * 0.035 + (texture2D(uNoise, g * 0.12 + id).rg - 0.5) * 0.02;
              seen = mix(vec3(0.012), frameC, frame);
              // Frames are thinner than the opening is deep, so their edges catch the light.
              gOpen = mix(gOpen, 0.72, open);
            }
            // Sheet metal sill sticking out below, with its shadow and the marks of run-off under it.
            float sills = float(kind == 1 && !door), sill = sills * rect(q, vec2(mid.x, mid.y - h.y - 0.025), vec2(h.x + 0.06, 0.028));
            if (sd.z > 0.0) gLit *= 1.0 - sills * rect(q, vec2(mid.x - sd.x / sd.z * 0.05, mid.y - h.y - 0.05 - sd.y / sd.z * 0.03), vec2(h.x + 0.06, sd.y / sd.z * 0.03 + 0.012));
            // Water runs off the ends of the sill most of all, and off the head of the opening.
            float below = mid.y - h.y - 0.05 - q.y, beside = abs(q.x - mid.x) - h.x; if (sills > 0.5 && below > 0.0) c *= mix(vec3(1.0), vec3(0.50, 0.48, 0.44), smoothstep(0.10, 0.02, beside) * min(1.0, drips(p.x, below, vStyle.z + cell.y * 0.13, 0.55) * 0.75 + 0.7 * exp(-abs(beside - 0.02) / 0.035) * drips(p.x * 0.4, below, id, 1.5)));
            // Painted surround on old render, white boards round the windows of wooden houses.
            float round_ = tex == 3 ? rect(q, mid, h + 0.12) : 0.0; c = mix(c, vec3(0.68, 0.67, 0.64), round_); n = mix(n, vec3(0.0, 0.0, 1.0), max(round_, max(sill, open)));
            c = mix(c, vec3(0.40, 0.41, 0.42), sill); gRough = mix(gRough, 0.45, sill);
            c = mix(c, seen, open); gGlass = glass * open; gRough = mix(gRough, 0.55, open); gLit = mix(gLit, lit, open);
            if (open > 0.5) { N = turned; n = vec3(0.0, 0.0, 1.0); }
          }
          diffuseColor.rgb = max(c, 0.0);
          gNormal = normalize(N * n.z + T * n.x + B * n.y);
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(clamp(gRough, 0.05, 1.0), 0.05, gGlass);')
      .replace('#include <normal_fragment_maps>', `normal = normalize((viewMatrix * vec4(gNormal + gGlass * (vec3(-vWn.z, 0.0, vWn.x) * gTilt.x + vec3(0.0, gTilt.y, 0.0)), 0.0)).xyz);`)
      // Coated panes mirror more of the sky than plain glass.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = mix(material.specularColor, vec3(0.13, 0.14, 0.15), gGlass); material.specularColorBlended = mix(material.specularColorBlended, vec3(0.13, 0.14, 0.15), gGlass);')
      .replace('#include <lights_fragment_begin>', shaded.begin).replace('#include <lights_fragment_end>', shaded.end)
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
    if (!landmark(m, b, terrain)) addBuilding(m, b, terrain);
  }
  // Chimneys, tanks and towers.
  const m = new Mesher();
  for (const b of terrain.bores) underpass(m, b, terrain);
  for (const [x, z, r, h, kind] of world.stacks) {
    const y = terrain.ground(x, z), sides = 20, taper = kind === 'chimney' && h > 30 ? 0.7 : 1;
    const c = new THREE.Color(kind === 'chimney' ? stackLook(x, z) : '#c9ccca');
    if (kind === 'tower' && (h > 40 || Math.hypot(x + 805, z + 203) < 6)) continue; // the church's bell tower and the bird tower are modelled by hand
    const ring = (k: number, t: number) => { const a = (k / sides) * Math.PI * 2; return [x + Math.cos(a) * r * t, z + Math.sin(a) * r * t, Math.cos(a), Math.sin(a)]; };
    for (let k = 0; k < sides; k++) {
      const [x0, z0, n0, l0] = ring(k, 1), [x1, z1, n1, l1] = ring(k + 1, 1), [x2, z2] = ring(k + 1, taper), [x3, z3] = ring(k, taper);
      m.quad([[x0, y - 2, z0], [x3, y + h, z3], [x2, y + h, z2], [x1, y - 2, z1]], [(n0 + n1) / 2, 0, (l0 + l1) / 2], c, [k, k, k + 1, k + 1].map((q, i) => [(q / sides) * Math.PI * 2 * r, i === 1 || i === 2 ? h : -2, 2.4, 3]), [STYLE.plain, 2, 0]);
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
