// Buildings from real outlines and floor counts. Facades (windows, bricks,
// panels, boards) are computed in the shader, in metres, so they stay sharp.
import { named } from '../draw/kinds';
import { NEAR, SmallParts } from './smallParts';
import type { Parts } from './parts';
import { drawSteps } from './steps';
import { cabins, privy, toiletIn, type Toilet } from './toilets';
import * as THREE from 'three';
import { isGate } from './barriers';
import type { Building, World } from './data';
import type { SurfaceUniforms } from './surfaces';
import { LAYER, SHADED, SURFACE_GLSL } from './textures';
import { byHand, landmark } from './landmarks';
import { underpass } from './underpass';
import { doorway, reveal, stairWindow, type Way } from './doors';
import { belongings, downpipe, hungOut } from './livedIn';
import { gates } from './gates';
import { type Front, shopsIn } from './shopFront';
import { isVilla, villa } from './north/villa';
import { resized } from './pile';
import { ceilingOf, lining, openings } from './passages';
import { STYLE, TEXTURE } from './styles';
import { SOLID } from './surfaces';
import { inRing, type Terrain } from './terrain';


/** Texture of brick painted over: one colour, only its joints show. */
export const PAINTED = 9;

export const PALETTE = {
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

/** Lists of plain numbers take several times the room, and each time one grows its old copy lies about: with a whole town in them that is over a gigabyte. */
export class Mesher {
  private count = 0; private room = 0;
  private p = new Float32Array(0); private n = new Float32Array(0); private c = new Uint8Array(0); private w = new Float32Array(0); private s = new Float64Array(0);
  /** What there is so far. A view: read it again after adding more. */
  get pos() { return this.p.subarray(0, this.count * 3); }
  get nor() { return this.n.subarray(0, this.count * 3); }
  get col() { return this.c.subarray(0, this.count * 3); }
  get wall() { return this.w.subarray(0, this.count * 4); }
  get style() { return this.s.subarray(0, this.count * 3); }
  /** Room for this many corners; for none, everything is given back. */
  private size(room: number) {
    const to = (a: { buffer: ArrayBufferLike; BYTES_PER_ELEMENT: number }, per: number) => resized(a.buffer as ArrayBuffer, room * per * a.BYTES_PER_ELEMENT); this.room = room; if (room < this.count) this.count = room;
    this.p = new Float32Array(to(this.p, 3)); this.n = new Float32Array(to(this.n, 3)); this.c = new Uint8Array(to(this.c, 3)); this.w = new Float32Array(to(this.w, 4)); this.s = new Float64Array(to(this.s, 3));
  }
  free() { this.size(0); }
  /** Where small parts go that are only drawn near by. */
  fine?: Mesher;
  /** And where that goes which Low leaves out and Medium shows near by only: what people keep on balconies, downpipes. */
  lived?: Mesher;
  /** For the drawing from afar (tools/sketch.ts): every balcony of an ordinary house, with its middle on the wall, which way the wall runs, its storey counted from 0, how much of its bay it fills and of how many bays one has a balcony. */
  hung?: { x: number; z: number; dx: number; dz: number; f: number; wide: number; every: number; shut: boolean; glass: boolean; front: THREE.Color }[];
  /** Shop fronts built so far, for the light that falls out of them and the slabs before them. */
  readonly shops: Front[] = [];
  /** `wall`: metres along, metres up, window bay width (0 = none), floor height. `style`: kind, texture, seed. */
  vertex(p: number[], n: number[], c: THREE.Color, w: number[], s: number[]) {
    if (this.count === this.room) this.size(Math.max(96, Math.ceil(this.room * 1.5)));
    const i = this.count++, a = i * 3, b = i * 4;
    this.c[a] = c.r * 255; this.c[a + 1] = c.g * 255; this.c[a + 2] = c.b * 255;
    for (let k = 0; k < 3; k++) { this.p[a + k] = p[k]; this.n[a + k] = n[k]; this.s[a + k] = s[k]; }
    for (let k = 0; k < 4; k++) this.w[b + k] = w[k];
  }
  quad(p: number[][], n: number[], c: THREE.Color, w: number[][], s: number[]) {
    for (const k of [0, 1, 2, 0, 2, 3]) this.vertex(p[k], n, c, w[k], s);
  }
  /** A flat quad with its normal computed, facing up or away as wound. Without `wall` (along, up, and for panes bay and storey), upright faces are measured along and up, others on the map. */
  face(p: number[][], c: THREE.Color, s: number[], up = true, wall?: number[][]) {
    // Over all corners: the first three may lie on one line, and a direction of nothing is a hole in the light. Counted from the first corner, or the smallest faces are lost in their distance from the middle of the map.
    const n = new THREE.Vector3(), [ox, oy, oz] = p[0]; p.forEach(([x, y, z], i) => { const [u, v, w] = p[(i + 1) % p.length]; n.x += (y - v) * (z + w - 2 * oz); n.y += (z - w) * (x + u - 2 * ox); n.z += (x - u) * (y + v - 2 * oy); }); n.normalize();
    if (up && n.y < 0) { n.negate(); p = [...p].reverse(); if (wall) wall = [...wall].reverse(); }
    const l = Math.hypot(n.x, n.z);
    for (let k = 1; k < p.length - 1; k++) {
      // Four corners that do not lie in one plane are two faces, each with a direction of its own.
      const [a, b, d] = [p[0], p[k], p[k + 1]], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2], x = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], long = Math.hypot(...x), leans = long > 1e-6 && (x[0] * n.x + x[1] * n.y + x[2] * n.z) / long;
      const own = leans !== false && Math.abs(leans) < 0.99 ? x.map((q) => q / long) : [n.x, n.y, n.z]; for (const i of [0, k, k + 1]) this.vertex(p[i], own, c, wall ? [...wall[i], 0, 3].slice(0, 4) : l > 0.7 ? [(p[i][0] * n.z - p[i][2] * n.x) / l, p[i][1] + 20, 0, 3] : [p[i][0], p[i][2] + 4000, 0, 3], s);
    }
  }
  /** A thin sheet seen from both sides. Never draw a face twice in one plane: the material shows both sides, and the two would flicker. */
  sheet(p: number[][], c: THREE.Color, s: number[], wall?: number[][]) {
    const a = new THREE.Vector3(...(p[0] as [number, number, number])), n = new THREE.Vector3(...(p[1] as [number, number, number])).sub(a).cross(new THREE.Vector3(...(p[p.length - 1] as [number, number, number])).sub(a)).normalize();
    const by = (o: number) => p.map((q) => [q[0] + n.x * o, q[1] + n.y * o, q[2] + n.z * o]); this.face(by(0.004), c, s, false, wall); this.face(by(-0.004).reverse(), c, s, false, wall && [...wall].reverse());
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(), 3, true));
    g.setAttribute('aWall', new THREE.BufferAttribute(this.wall.slice(), 4));
    g.setAttribute('aStyle', new THREE.BufferAttribute(Float32Array.from(this.style), 3));
    return g;
  }
}

/** Takes everything and keeps nothing. */
class Mute extends Mesher { vertex() {} }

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

interface Wall { ax: number; az: number; dx: number; dz: number; len: number; bay: number; /** Ground outside each bay that has a way in. */ ways: Map<number, number>; /** Bays with balconies. */ out: Set<number>; /** Metres along it taken by shop fronts. */ shops: [number, number][] }

/** Metres from the top of the ground to the first floor. */
const plinthOf = (b: Building) => (b.u === 'home' ? 1 : 0.4);
const storeyOf = (b: Building) => (b.u === 'shed' ? 0 : Math.max(2.4, (b.h - (b.u === 'home' ? 1 : 0.4)) / b.f));

interface Stood { b: Building; ring: [number, number][]; box: number[]; base: number; foot: number; top: number; /** Parts of one building, itself included, where none is modelled by hand. */ parts: Stood[]; /** Height of a storey, shared by the parts. */ floor: number }

/** All buildings as they stand, so that each can keep clear of its neighbours, and parts of one building agree. */
export class Town {
  private at = new Map<string, Stood[]>();
  private all = new Map<Building, Stood>();
  private hung: [number, number, Stood][] = [];
  constructor(buildings: Building[], terrain: Terrain) {
    const groups = new Map<number, Stood[]>();
    for (const b of buildings) {
      const ground = b.p.map(([x, z]) => terrain.ground(x, z)), low = Math.min(...ground), base = (low + ground.reduce((s, v) => s + v, 0) / ground.length) / 2, xs = b.p.map((p) => p[0]), zs = b.p.map((p) => p[1]);
      const s: Stood = { b, ring: b.p, box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], base, foot: b.lo ? base + b.lo : low - 1.5, top: base + b.h, parts: [], floor: storeyOf(b) }; s.parts.push(s);
      this.all.set(b, s);
      if (b.g != null) { const g = groups.get(b.g); if (g) g.push(s); else groups.set(b.g, [s]); }
      for (let i = Math.floor(s.box[0] / 32); i <= Math.floor(s.box[1] / 32); i++) for (let j = Math.floor(s.box[2] / 32); j <= Math.floor(s.box[3] / 32); j++) { const k = `${i},${j}`, c = this.at.get(k); if (c) c.push(s); else this.at.set(k, [s]); }
    }
    for (const g of groups.values()) {
      if (g.length < 2 || g.some((s) => byHand(s.b))) continue;
      const ground = g.flatMap((s) => s.b.p.map(([x, z]) => terrain.ground(x, z))), base = (Math.min(...ground) + ground.reduce((s, v) => s + v, 0) / ground.length) / 2;
      g.sort((p, q) => Math.abs(area(q.b.p)) - Math.abs(area(p.b.p))); const floor = (g.find((s) => s.b.u !== 'shed' && !s.b.lo) ?? g[0]).floor;
      for (const s of g) { s.base = base; s.top = base + s.b.h; if (s.b.lo) s.foot = base + s.b.lo; s.parts = g; if (s.floor) s.floor = floor; }
    }
  }
  of(b: Building) { return this.all.get(b); }
  /** Does another building fill this place anywhere between two heights? */
  filled(x: number, z: number, y0: number, y1: number, me: Building): boolean {
    return (this.at.get(`${Math.floor(x / 32)},${Math.floor(z / 32)}`) ?? []).some((s) => s.b !== me && s.foot < y1 && s.top > y0 && x > s.box[0] && x < s.box[1] && z > s.box[2] && z < s.box[3] && inRing(x, z, s.ring) && !(s.b.i ?? []).some((h) => inRing(x, z, h)));
  }
  /** Keep a place for a balcony, unless one of another part hangs there. */
  hang(x: number, z: number, me: Building): boolean {
    if (this.hung.some(([u, v, s]) => s.b !== me && Math.hypot(u - x, v - z) < 3)) return false;
    if (!this.hung.some(([u, v, s]) => s.b === me && u === x && v === z)) this.hung.push([x, z, this.all.get(me)!]); return true; // it may be asked again when small parts are made
  }
}

/** Give a building its ways in: a stair every 19 m or so on the shady side of blocks of flats, a door on each house and shed. Only where the ground outside allows. */
function waysIn(walls: Wall[], b: Building, terrain: Terrain, floor: number, top: number, flats: boolean, town?: Town, easy = false) {
  // Where the map has a path that ends at a wall, there is the door; only without any such they are placed by rule.
  if (!easy && b.u !== 'shed') {
    let any = false; const xs = b.p.map((p) => p[0]), zs = b.p.map((p) => p[1]), x0 = Math.min(...xs) - 2, x1 = Math.max(...xs) + 2, z0 = Math.min(...zs) - 2, z1 = Math.max(...zs) + 2;
    for (const [x, z, kind] of terrain.doors) {
      if (kind === 3 || x < x0 || x > x1 || z < z0 || z > z1) continue;
      let best: { w: Wall; k: number; g: number } | undefined, least = 2.2;
      for (const w of walls) { const u = (x - w.ax) * w.dx + (z - w.az) * w.dz, d = Math.abs((x - w.ax) * w.dz - (z - w.az) * w.dx); if (d >= least || u < -0.5 || u > w.len + 0.5) continue; const n = Math.round(w.len / w.bay), k = Math.max(0, Math.min(n - 1, Math.floor(u / w.bay))), g = w.ways.has(k) ? null : reach(w, k, true); if (g !== null) { best = { w, k, g }; least = d; } }
      if (best) { best.w.ways.set(best.k, best.g); any = true; }
    }
    if (any) return;
  }
  const tried = walls.filter((w) => w.len > (flats && !easy ? 9 : 2)).sort((p, q) => q.len * (1.2 + q.dx * 0.4) - p.len * (1.2 + p.dx * 0.4));
  function reach(w: Wall, k: number, easy: boolean) {
    const at = (o: number): [number, number] => { const u = (k + 0.5) * w.bay; return [w.ax + w.dx * u + w.dz * o, w.az + w.dz * u - w.dx * o]; }, [near, far] = [at(0.6), at(1.8)];
    if ((terrain.surface(...near) | terrain.surface(...far)) & SOLID || openings(b.t, w).some(([u0, u1]) => k * w.bay < u1 + 0.3 && (k + 1) * w.bay > u0 - 0.3)) return null;
    const g = terrain.ground(...near); if (!(Math.abs(terrain.ground(...far) - g) < (easy ? 1.3 : 0.6) && g < (easy || flats ? top - 2.8 : floor + 0.45) && g > floor - (easy ? 4 : 2.2))) return null;
    // Nor may a wall of a neighbour stand in the way.
    const u = (k + 0.5) * w.bay; for (const e of [-0.8, 0, 0.8]) for (const o of [0.12, 0.4, 0.8, 1.2]) if (town?.filled(w.ax + w.dx * (u + e) + w.dz * o, w.az + w.dz * (u + e) - w.dx * o, g + 0.1, g + 2.5, b)) return null;
    return g;
  }
  const outside = (w: Wall, k: number) => reach(w, k, easy);
  for (const w of tried) {
    const bays = Math.round(w.len / w.bay), n = Math.max(1, Math.round(w.len / (flats ? 19 : b.u === 'work' ? 45 : b.u === 'shed' ? 60 : 11)));
    for (let i = 0; i < n; i++) for (const d of easy ? Array.from({ length: 2 * bays + 1 }, (_, i) => (i % 2 ? (i + 1) / 2 : -i / 2)) : [0, 1, -1, 2, -2]) {
      const k = Math.floor(((i + 0.5) / n) * bays) + d, g = k >= 0 && k < bays && !w.ways.has(k) ? outside(w, k) : null;
      if (g !== null) { w.ways.set(k, g); break; }
    }
    if (w.ways.size) return;
  }
}

/** `doors` is left out for landmarks: they have their own, and what only ordinary houses need stays away from them. */
export function addBuilding(m: Mesher, b: Building, terrain: Terrain, doors = false, town?: Town, closed = false) {
  const ring = area(b.p) > 0 ? b.p : [...b.p].reverse(); // clockwise on the map: outside is to the right
  // Parts of one building share their height, storeys and looks.
  const own = doors ? town?.of(b) : undefined, first = own && own.parts.length > 1 ? own.parts[0].b.p : ring;
  const [sx, sz] = first[0];
  const r = (k: number) => hash(sx, sz, k);
  const at_ = (x: number, z: number) => terrain.ground(x, z), ground = ring.map(([x, z]) => at_(x, z));
  const low = Math.min(...ground);
  const base = own?.base ?? (low + ground.reduce((s, v) => s + v, 0) / ground.length) / 2;
  const top = base + b.h, foot = b.lo ? base + b.lo : low - 1.5;

  const kind = b.m && PALETTE[b.m] ? b.m
    : b.u === 'cabin' || b.u === 'shed' ? 'wood'
      : b.u === 'house' ? (r(1) < 0.6 ? 'wood' : 'plaster')
        : b.y && b.y < 1960 ? 'plaster' : b.y && b.y < 1995 ? (r(1) < 0.5 ? 'brick' : 'concrete') : r(1) < 0.6 ? 'plaster' : 'brick';
  const colour = new THREE.Color(b.c && /^#|^[a-z]+$/.test(b.c) ? THREE.Color.NAMES[b.c as keyof typeof THREE.Color.NAMES] ?? (b.c.startsWith('#') ? b.c : pick(PALETTE[kind], r(2))) : pick(PALETTE[kind], r(2)));
  // Map colours are plain words like "red"; real paint and brick are never that pure.
  const hsl = colour.getHSL({ h: 0, s: 0, l: 0 });
  if (b.c) colour.setHSL(hsl.h, Math.min(hsl.s, 0.42) * (kind === 'plaster' || kind === 'render' || kind === 'concrete' ? 0.70 : 0.92), Math.min(0.72, Math.max(0.2, hsl.l)));
  else if (kind === 'plaster' || kind === 'render') colour.setHSL(hsl.h, hsl.s * 0.75, hsl.l);
  if (kind === 'glass') colour.lerp(new THREE.Color('#5c6468'), 0.65); // only its slender posts are painted
  const era = !b.y ? 1 : b.y < 1946 ? 0 : b.y < 1961 ? 1 : b.y < 1988 ? 2 : 3;
  const texture = (kind === 'glass' && b.u === 'work' ? 0 : TEXTURE[kind]) + 16 * era; // behind glass the number says which room there is: see STYLE.glazed
  const style = b.u === 'work' ? (kind === 'glass' ? STYLE.glazed : STYLE.work) : b.u === 'shed' ? STYLE.plain : STYLE.home;
  const plinth = plinthOf(b);
  const seed = r(3);
  // Storeys are counted from `zero`. `rows` of them, of which the lowest `hid` are cut by the underside of a part that hangs.
  let floor = storeyOf(b), zero = base + plinth, rows = b.f, hid = 0;
  if (doors && floor) {
    if (own && own.parts.length > 1) {
      const fit = (top - zero) / own.floor, n = Math.max(1, Math.round(fit)); floor = Math.abs(fit - n) * own.floor < 0.35 ? own.floor : Math.max(2.2, (top - zero) / n);
      if (!b.lo) zero -= Math.max(0, Math.floor((zero - low - 0.6) / floor)) * floor;
    }
    if (b.lo) { hid = Math.max(0, Math.ceil((foot - zero) / floor - 0.02)); if (zero + hid * floor - foot > 1.9 || zero + (hid + 0.8) * floor > top) { hid = 0; zero = foot; floor = (top - foot) / Math.max(1, Math.round((top - foot) / floor)); } }
    rows = Math.max(1, Math.round((top - zero) / floor));
  }
  const flats = b.u === 'home' && b.f >= 3 && (!doors || (own?.parts.length ?? 1) > 1 || area(ring) > 120);

  const rings = [ring, ...(b.i ?? []).map((q) => (area(q) < 0 ? q : [...q].reverse()))];
  const all = rings.map((q) => q.map(([ax, az], i): Wall => {
    const [bx, bz] = q[(i + 1) % q.length], len = Math.hypot(bx - ax, bz - az) || 1e-6;
    return { ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, bay: len / Math.max(1, Math.round(len / (b.u === 'work' ? 2.9 : 3.3))), ways: new Map(), out: new Set(), shops: [] };
  }).filter((w) => w.len >= 0.05));
  const walls = all[0];
  if (doors && !closed && !b.lo && b.h > 2.1) {
    waysIn(walls, b, terrain, zero, top, flats, town);
    if (b.u !== 'shed' && (!own || own.parts[0] === own) && !walls.some((w) => w.ways.size)) waysIn(walls, b, terrain, zero, top, flats, town, true);
  }

  // Balconies on the longer facades that get the sun.
  if (b.u === 'home' && b.f >= 3 && b.y !== 0) {
    const usual = era === 0 ? ['concrete', null] : era === 1 ? (r(5) < 0.5 ? ['concrete', '#d9d6cc'] : ['metal', null]) : era === 2 ? (r(5) < 0.6 ? ['concrete', null] : ['glass', '#6f8a94']) : ['glass', '#93a6ab'];
    const [what, tint] = b.b ?? usual, front_ = new THREE.Color(tint ?? '#c9c6bd'); if (!tint) front_.lerp(colour, 0.6);
    // Where the map says nothing, one house in three of these years has parapets in a colour of its own, and many had their balconies glazed later: the whole house at once, or each flat as it liked. New ones come with glass.
    const retro = doors && !b.b && (era === 1 || era === 2), dyed = ['#8b9da6', '#b08a55', '#8a5546', '#7f8a6e', '#dedbd0', '#66717a']; if (retro && what === 'concrete' && r(17) < 0.34) front_.set(pick(dyed, r(18))).lerp(colour, 0.45);
    const glazing = !doors ? 0 : era === 3 ? (r(8) < 0.82 ? 1 : 0) : !retro ? 0 : r(16) < (era === 2 ? 0.30 : 0.10) ? 1 : r(16) < (era === 2 ? 0.68 : 0.28) ? 0.25 + 0.4 * r(19) : 0, cloth = new THREE.Color(pick(['#b5793c', '#5d7f6b', '#8f4a3c', '#54708a'], r(20)));
    const wide = era === 0 ? 0.62 : era === 1 ? 0.88 : 0.96, out_ = era === 0 ? 0.95 : era === 1 ? 1.25 : 1.6, every = era >= 2 ? 2 : r(6) < 0.5 ? 2 : 3;
    // The lowest storey from which nothing is in the way of a balcony: no other part, no corner of this one, no hillside.
    const from = (w: Wall, k: number) => {
      let least = 1; if (!doors) return least;
      const mid = (k + 0.5) * w.bay, half = (w.bay * wide) / 2;
      for (const [u0, u1, t] of openings(b.t, w)) if (mid - half < u1 && mid + half > u0) least = Math.max(least, Math.ceil((ceilingOf(t, b.t!, at_, top) + 0.4 - zero) / floor));
      for (const u of [mid - half, mid, mid + half]) for (const o of [0.15, out_ / 2, out_]) {
        const x = w.ax + w.dx * u + w.dz * o, z = w.az + w.dz * u - w.dx * o; if (inRing(x, z, ring)) return Infinity;
        const g = terrain.ground(x, z); for (let f = rows - 1; f >= least; f--) { const y = zero + f * floor - 0.12; if (g > y - 1.2 || town?.filled(x, z, y - 0.2, y + 2.3, b)) { least = f + 1; break; } }
      }
      return least < rows ? least : Infinity;
    };
    const open = (w: Wall) => { const n = Math.round(w.len / w.bay); let free = 0; for (let k = 1; k < n - 0.5; k++) if (from(w, k) <= Math.max(1, rows / 2)) free++; return free > 0.4 * (n - 1); };
    const front = walls.filter((w) => w.len > 9 && (!doors || open(w))).sort((p, q) => q.len * (1.4 - q.dx * 0.6) - p.len * (1.4 - p.dx * 0.6)).slice(0, 2);
    for (const w of front) {
      const bay = w.bay, bays = Math.round(w.len / bay);
      for (let k = 1; k < bays - 0.5; k += every) if (!w.ways.has(k)) for (let f = from(w, k), start = f; f < rows; f++) {
        const mid = (k + 0.5) * bay, half = (bay * wide) / 2, y = zero + f * floor - 0.12, u0 = mid - half, u1 = mid + half;
        if (b.lo && y < base + b.lo) continue;
        if (doors && f < hid) { start++; continue; }
        if (f === start && town && doors && !town.hang(w.ax + w.dx * mid + w.dz * out_ / 2, w.az + w.dz * mid - w.dx * out_ / 2, b)) break;
        w.out.add(k);
        const own_ = doors ? hash(w.ax + k, w.az + f, 12) : seed, shut = doors ? hash(w.ax + k, w.az + f, 21) < glazing : era >= 3 && r(8) < 0.75, on = (u: number, o: number, h: number) => [w.ax + w.dx * u + w.dz * o, y + h, w.az + w.dz * u - w.dx * o];
        m.hung?.push({ x: w.ax + w.dx * mid, z: w.az + w.dz * mid, dx: w.dx, dz: w.dz, f, wide, every, shut, glass: what!.startsWith('glass'), front: front_ }); balcony(m, on, u0, u1, out_, what!, front_, colour, own_, shut, doors && f === rows - 1);
        if (doors) { belongings(m, on, u0 + 0.1, u1 - 0.1, out_, own_, what!.startsWith('glass'), shut); if (era === 1 || era === 2) hungOut(m, on, u0 + 0.05, u1 - 0.05, out_, own_, cloth, shut); }
      }
    }
  }

  // The drawing from afar (`hung`) asks for the colour of the wall, which a shop's board and awning are not.
  if (doors && floor && !b.lo && !closed && b.u !== 'shed' && !m.hung) shopsIn(m, walls.filter((w) => w.len > 4), terrain.venues, terrain, zero, Math.min(top - 0.3, zero + floor - 0.2), (x, z) => inRing(x, z, ring), (x, z, y0, y1) => town?.filled(x, z, y0, y1, b) ?? false);

  for (const q of all) for (const { ax, az, dx, dz, len, bay, ways, out: hung, shops } of q) {
    const panes = floor && len > 2.4 ? (style === STYLE.glazed ? bay / 2 : bay) : 0;
    const out = (u: number, o: number, y: number) => [ax + dx * u + dz * o, y, az + dz * u - dx * o], trim = [STYLE.metal, 0, seed];
    const lay = (u0: number, u1: number, y0: number, y1: number, part = 0, kind_ = style, up = 0, tall = floor || 3) => m.quad([out(u0, 0, y0), out(u0, 0, y1), out(u1, 0, y1), out(u1, 0, y0)], [dz, 0, -dx], colour,
      [[u0, y0], [u0, y1], [u1, y1], [u1, y0]].map(([u, y]) => [u, y - zero + up, panes, tall]), [kind_, texture + 64 * (kind_ === STYLE.plain ? 2 : part), seed]);
    // Round a way through the house the wall is bare, from one window bay to the next and up to the storey above it.
    const cuts_ = openings(b.t, { ax, az, dx, dz, len }).map(([h0, h1, t]) => { const y = ceilingOf(t, b.t!, at_, top); return { h0, h1, y, b0: Math.max(0, Math.floor((h0 - 0.15) / bay) * bay), b1: Math.min(len, Math.ceil((h1 + 0.15) / bay) * bay), over: floor ? Math.min(top, zero + Math.ceil((y + 0.15 - zero) / floor) * floor) : top }; });
    const piece = (u0: number, u1: number, y0: number, y1: number, part = 0, kind_ = style, up = 0, tall = floor || 3, left = cuts_) => {
      if (u1 - u0 < 1e-3 || y1 - y0 < 1e-3) return;
      const [c, ...rest] = left; if (!c) { lay(u0, u1, y0, y1, part, kind_, up, tall); return; }
      if (u1 <= c.b0 || u0 >= c.b1 || y0 >= c.over) { piece(u0, u1, y0, y1, part, kind_, up, tall, rest); return; }
      const p0 = Math.max(u0, c.b0), p1 = Math.min(u1, c.b1), y = Math.min(y1, c.over);
      piece(u0, p0, y0, y1, part, kind_, up, tall, rest); piece(p1, u1, y0, y1, part, kind_, up, tall, rest); piece(p0, p1, y, y1, part, kind_, up, tall, rest);
      piece(p0, Math.min(p1, c.h0), y0, y, 0, STYLE.plain, 0, tall, rest); piece(Math.max(p0, c.h1), p1, y0, y, 0, STYLE.plain, 0, tall, rest); piece(Math.max(p0, c.h0), Math.min(p1, c.h1), Math.max(y0, c.y), y, 0, STYLE.plain, 0, tall, rest);
    };
    // Storeys without windows are left bare below; ground floors half in a slope get the small windows of the storeys above. In halls only a band of each storey is glass.
    const hall = doors && style === STYLE.work && floor > 4.6 ? 4.25 : 0;
    const storeys = (u0: number, u1: number, y0: number, y1: number, part = 0, bare = 0, high = false) => {
      const cut = Math.min(y1, zero + bare * floor); if (bare && cut > y0) { piece(u0, u1, y0, cut, 0, STYLE.plain); y0 = cut; }
      if (y1 - y0 < 1e-3) return;
      if (hall) {
        const bands = Array.from({ length: rows }, (_, i) => [zero + i * floor, i || high ? 1 : 0]).filter((_, i) => i >= bare); if (floor > 2 * hall + 0.6) bands.push([top - 0.3 - hall, 1]);
        for (const [y, i] of bands) { const p = Math.max(y0, y), q_ = Math.min(y1, y + hall); if (q_ - p < 0.01) continue; if (p > y0) piece(u0, u1, y0, p, 0, STYLE.plain); piece(u0, u1, p, q_, 0, style, zero - y + i * hall, hall); y0 = q_; }
        if (y1 > y0) piece(u0, u1, y0, y1, 0, STYLE.plain);
        return;
      }
      if (high && !bare) { const q_ = Math.min(y1, zero + floor); if (q_ > y0) piece(u0, u1, y0, q_, 0, style, floor); y0 = Math.max(y0, q_); }
      if (y1 > y0) piece(u0, u1, y0, y1, part);
    };
    /** How many storeys of a bay have the ground above their sills, and whether the lowest one left needs high sills; as one number. */
    const buried = (k: number) => {
      if (!doors || !panes) return 0;
      let n = hid; const g = b.lo ? -Infinity : Math.max(...[0.1, 0.5, 0.9].map((t) => { const [x, , z] = out((k + t) * bay, 0.3, 0); return terrain.ground(x, z); })), size = hall || floor;
      while (n < rows && g > zero + n * floor + (b.u === 'work' ? size * 0.27 : era === 3 ? 0.5 : 0.9)) n++;
      return n * 2 + (b.u === 'work' && style !== STYLE.glazed && n === 0 && g > zero + 0.35 ? 1 : 0);
    };
    // The wall in pieces: plain bays, those behind balconies, and those with a way in, which have real openings.
    const gaps: [number, number][] = cuts_.map((c) => [c.h0, c.h1]), part = (k: number) => (ways.has(k) ? 2 + k : hung.has(k) ? 1 : 0), bays = Math.round(len / bay), under = Array.from({ length: bays }, (_, k) => buried(k));
    for (let k = 0, from = 0; k < bays; k++) {
      const u0 = k * bay, u1 = u0 + bay;
      if (!ways.has(k)) { if (k === bays - 1 || part(k + 1) !== part(k) || under[k + 1] !== under[k]) { storeys(from * bay, u1, foot, top, part(k), under[k] >> 1, (under[k] & 1) === 1); from = k + 1; } continue; }
      from = k + 1;
      const g = ways.get(k)!, lid = flats || (b.f === 1 && !hall) || !floor ? top : hall ? Math.min(top, Math.max(zero, g) + hall) : Math.min(top, zero + floor * (doors ? Math.max(1, Math.ceil((g + 2.5 - zero) / floor)) : 1)), mid = (u0 + u1) / 2;
      const way: Way = { kind: flats ? 'stair' : b.u === 'work' ? 'shop' : b.u === 'shed' ? 'shed' : 'house', era, seed: hash(sx + k, sz, 11), wall: colour, frame: frameOf(seed, era), eave: b.r === 'flat' ? top : top - 0.35 };
      const step_ = way.kind === 'house' ? Math.min(Math.max(g + 0.12, zero), g + 0.9) : g + 0.09, w = Math.min(bay - 0.5, way.kind === 'stair' ? (era === 0 ? 1.35 : 1.75) : way.kind === 'shop' ? 1.9 : way.kind === 'shed' && way.seed < 0.35 ? 1.7 : 0.95);
      const holes = [{ u0: mid - w / 2, u1: mid + w / 2, y0: step_, y1: Math.min(lid - 0.14, step_ + (way.kind === 'shed' ? 1.95 : way.kind === 'house' ? 2.08 : 2.3)) }];
      if (holes[0].y1 - step_ < 1.5) { piece(u0, u1, foot, top); continue; }
      if (flats) {
        // Windows of the stair, half a storey off the others; one tall strip in later houses.
        const lowest = holes[0].y1 + 0.75, ww = era === 0 ? 0.95 : era === 1 ? 1.25 : 0.8;
        if (era >= 2) holes.push({ u0: mid - ww, u1: mid + ww, y0: lowest, y1: top - 0.9 });
        else for (let f = 1; f < rows; f++) { const y0 = zero + f * floor - 0.45; if (y0 > lowest && y0 + 1.3 < top - 0.2) holes.push({ u0: mid - ww / 2, u1: mid + ww / 2, y0, y1: y0 + (era === 0 ? 1.45 : 1.2) }); }
      }
      const good = holes.filter((h) => h.y1 - h.y0 > 0.8), cuts = [...new Set([u0, u1, ...good.flatMap((h) => [h.u0, h.u1])])].sort((p, q_) => p - q_);
      for (let i = 1; i < cuts.length; i++) {
        let y = foot; for (const h of [...good.filter((h) => h.u0 < cuts[i] - 1e-6 && h.u1 > cuts[i - 1] + 1e-6), { y0: lid, y1: lid }]) { if (h.y0 > y) piece(cuts[i - 1], cuts[i], y, h.y0, 0, STYLE.plain); y = h.y1; }
      }
      if (lid < top) storeys(u0, u1, lid, top, 0, under[k] >> 1);
      good.forEach((h, i) => {
        const s = { len: h.u1 - h.u0, dx: -dx, dz: -dz, at: (v: number, o: number, y: number) => out(h.u1 - v, o, y) };
        reveal(m, s, h.y0, h.y1, i ? 0.19 : way.kind === 'stair' || way.kind === 'shop' ? 0.28 : 0.08, colour, seed);
        if (i) stairWindow(m, s, h.y0, h.y1, way, floor); else doorway(m, s, h.y0, h.y1, g, way);
      });
      gaps.push([holes[0].u0, holes[0].u1]);
    }
    // Rain comes down from the gutters in pipes: at the ends of a wall and every 18 m, never across a balcony or a way through, and not under a gable.
    if (doors && q === walls && b.r && b.r !== 'flat' && b.u !== 'shed' && b.u !== 'cabin' && !b.lo && len > 6 && b.h > 3) {
      const way = rectangle(ring); if (b.r === 'hipped' || b.o || Math.abs(dx * way.ux + dz * way.uz) > 0.9) {
        const n = Math.max(1, Math.round(len / 18)), zinc = hash(sx, sz, 14) < 0.5 ? new THREE.Color('#7c8183') : colour.clone().multiplyScalar(0.86), under_ = top - (b.u === 'home' ? 0.34 : 0.62) * 0.45 - 0.12;
        for (let i = 0; i <= n; i++) {
          if (n === 1 && i === (hash(ax, az, 15) < 0.5 ? 0 : 1) && len < 14) continue;
          const k = Math.round((i / n) * bays), u = i === 0 ? 0.24 : i === n ? len - 0.24 : k * bay; if (i && i < n && era > 0 && (hung.has(k) || hung.has(k - 1))) continue;
          const [x, , z] = out(u, 0.12, 0), g = terrain.ground(x, z); if ([...gaps, ...shops].some(([p, o]) => u > p - 0.25 && u < o + 0.25) || town?.filled(x, z, g + 1, top - 1, b)) continue;
          downpipe(m, (v, o, y) => out(v, o, y), u, under_, g, Math.max(2.6, floor || 3), zinc, seed);
        }
      }
    }
    if (b.r === 'flat' && b.h > 2.6) {
      // Older houses have an eave that throws a shadow; later ones a metal-capped edge.
      const o = era === 0 && b.u === 'home' ? 0.42 : era === 1 && b.u === 'home' ? 0.28 : 0.07, y1 = top + 0.26, y0 = top + (o > 0.1 ? 0.06 : -0.12), metal = new THREE.Color(era === 0 ? '#54585a' : '#6f7475').lerp(colour, 0.2);
      m.face([out(-o, o, y1), out(len + o, o, y1), out(len + o, o, y0), out(-o, o, y0)], metal, trim, false);
      m.face([out(-o, o, y1), out(len + o, o, y1), out(len + o, -0.25, y1), out(-o, -0.25, y1)], metal, trim);
      m.face([out(0, -0.25, y1), out(0, -0.25, top - 0.05), out(len, -0.25, top - 0.05), out(len, -0.25, y1)], metal, trim, false);
      if (o > 0.1) m.face([out(-o, o, y0), out(len + o, o, y0), out(len, -0.02, y0 - 0.12), out(0, -0.02, y0 - 0.12)], colour, [STYLE.plain, 0, seed], false);
    }
    // The plinth stands a little proud of the wall, and stops at the doors. Older blocks have cellar windows in it where the ground is low enough.
    if (!b.lo && b.u !== 'shed' && len > 1) {
      const y1 = zero, y0 = low - 1.5, o = 0.05, cellar = b.u === 'home' && era < 2 && len > 6 && [0.1, 0.5, 0.9].every((t) => { const [x, , z] = out(len * t, 0.3, 0); return terrain.ground(x, z) < y1 - 0.72; }) ? bay : 0;
      const stops = [-o, ...gaps.sort((p, q_) => p[0] - q_[0]).flat(), len + o];
      for (let i = 0; i < stops.length; i += 2) {
        const [p, q_] = [stops[i], stops[i + 1]];
        m.quad([out(p, o, y0), out(p, o, y1), out(q_, o, y1), out(q_, o, y0)], [dz, 0, -dx], colour, [[p, y0 - y1, cellar, 3], [p, -0.01, cellar, 3], [q_, -0.01, cellar, 3], [q_, y0 - y1, cellar, 3]], [STYLE.plain, texture, seed]);
        m.face([out(p, o, y1), out(q_, o, y1), out(q_, 0, y1 + 0.02), out(p, 0, y1 + 0.02)], new THREE.Color('#77736c'), trim);
      }
    }
    if (q === walls && len > 8 && b.u !== 'work' && b.u !== 'shed') {
      const [px, , pz] = out(0.22, 0.09, 0);
      box(m, px, pz, dx, dz, 0.05, 0.05, base - 0.2, top - 0.1, new THREE.Color('#8b9092').lerp(colour, 0.3), seed, STYLE.metal);
    }
  }

  if (doors && b.t) lining(m, b, rings, at_, top, colour, texture, seed);
  if (b.r === 'flat') {
    const roof = new THREE.Color(b.k?.[0] === 'copper' || b.k?.[0] === 'felt' ? b.k[1]! : pick(ROOFS.flat, r(4)));
    const contour = ring.map(([x, z]) => new THREE.Vector2(x, z)), holes = rings.slice(1).map((q) => q.map(([x, z]) => new THREE.Vector2(x, z)));
    const rim = [contour, ...holes].flat();
    for (const t of THREE.ShapeUtils.triangulateShape(contour, holes)) {
      if (Math.abs(area(t.map((i) => [rim[i].x, rim[i].y] as [number, number]))) < 1e-4) continue;  // three points in a row
      m.face(t.map((i) => [rim[i].x, top - 0.02, rim[i].y]), roof, [STYLE.roof, 0, seed]);
      if (b.lo) m.face(t.map((i) => [rim[i].x, foot, rim[i].y]).reverse(), colour, [STYLE.plain, 0, seed], false);
    }
    // Lift housings and vents.
    const c = rectangle(ring);
    if (b.f >= 3 && c.w > 5) for (let k = 0; k < Math.max(1, Math.round(c.l / 14)); k++) {
      const s = (hash(sx, sz, 20 + k) - 0.5) * c.l * 1.4, x = c.cx + c.ux * s, z = c.cz + c.uz * s;
      if ([-3, 3].some((e) => !inRing(x + c.ux * e, z + c.uz * e, ring))) continue;
      if (!doors) { box(m, x, z, c.ux, c.uz, 2.2, 1.6, top - 0.1, top + 2.3, colour.clone().multiplyScalar(0.85), seed); continue; }
      const v = (i: number) => hash(sx + k * 7, sz, 30 + i), l = 1.3 + 1.1 * v(0), w = 1.1 + 0.6 * v(1), h = 1.5 + 1.0 * v(2), sheet = v(3) < 0.5, f = m.fine ?? m, dark = new THREE.Color('#3c4144');
      box(m, x, z, c.ux, c.uz, l, w, top - 0.1, top + h, sheet ? new THREE.Color('#7d8486') : colour.clone().multiplyScalar(0.72), seed, sheet ? STYLE.metal : STYLE.plain); box(m, x, z, c.ux, c.uz, l + 0.09, w + 0.09, top + h, top + h + 0.07, dark, seed, STYLE.metal);
      // A door, a grille, and a few pipes and vents around.
      const side = v(4) < 0.5 ? 1 : -1; box(f, x - c.uz * side * w - c.ux * l * 0.4, z + c.ux * side * w - c.uz * l * 0.4, c.ux, c.uz, 0.42, 0.03, top, top + Math.min(h - 0.15, 1.95), dark, seed, STYLE.metal); box(f, x - c.uz * side * w + c.ux * l * 0.5, z + c.ux * side * w + c.uz * l * 0.5, c.ux, c.uz, 0.35, 0.03, top + h - 0.75, top + h - 0.3, dark, seed, STYLE.metal);
      for (let i = 0; i < 3; i++) { const o = (v(5 + i) - 0.5) * 7 + (i - 1) * 2.5, t = (v(9 + i) - 0.5) * c.w, px = x + c.ux * (o + Math.sign(o || 1) * l) - c.uz * t, pz = z + c.uz * (o + Math.sign(o || 1) * l) + c.ux * t, e = 0.12 + 0.22 * v(13 + i); if (inRing(px + 1, pz, ring) && inRing(px - 1, pz, ring) && inRing(px, pz + 1, ring) && inRing(px, pz - 1, ring)) box(m, px, pz, c.ux, c.uz, e, e, top - 0.05, top + 0.45 + 0.5 * v(17 + i), new THREE.Color('#848b8d'), seed, STYLE.metal); }
    }
    return;
  }

  const q = rectangle(ring);
  const pitch = b.u === 'home' ? 0.34 : b.u === 'shed' ? 0.3 : 0.62;
  const over = b.u === 'shed' ? 0.2 : 0.45;
  const hw = q.w + over, hl = q.l + over;
  const rise = b.o ? over * pitch + Math.max(...b.o.t.flat().map((v) => v[2])) : hw * pitch, eave = top - over * pitch;
  const cover = b.k?.[0] ?? (b.u === 'shed' || b.u === 'cabin' ? 'felt' : r(9) < 0.45 ? 'sheet' : 'tile'), roof = new THREE.Color(b.k?.[1] ?? pick(cover === 'tile' ? ROOFS.tile : ['#54585a', '#6a4a40', '#3f4346'], r(4)));
  const at = (s: number, t: number, y: number) => [q.cx + q.ux * s - q.uz * t, y, q.cz + q.uz * s + q.ux * t];
  const ridge = b.r === 'hipped' ? Math.max(0.2, hl - hw) : hl;
  const s = [cover === 'tile' ? STYLE.tile : cover === 'felt' ? STYLE.roof : STYLE.sheet, 0, seed];
  const slope = Math.hypot(hw, rise);
  const inset = ([x, z]: [number, number]) => Math.min(b.r === 'hipped' ? q.l - Math.abs((x - q.cx) * q.ux + (z - q.cz) * q.uz) : 1, q.w - Math.abs(-(x - q.cx) * q.uz + (z - q.cz) * q.ux));
  const cut = doors && (b.e != null || ring.some((v) => inset(v) > 0.05));
  if (b.o) wingRoof(m, b, rings, top, zero, roof, s, colour, texture, seed);
  else if (cut) cutRoof(m, b, ring, q, over, pitch, top, zero, roof, s, colour, texture, seed);
  else for (const t of [-1, 1]) {
    m.face([at(-hl, t * hw, eave), at(hl, t * hw, eave), at(ridge, 0, eave + rise), at(-ridge, 0, eave + rise)], roof, s, true, [[-hl, 0], [hl, 0], [ridge, slope], [-ridge, slope]]);
    // Gutter board and the underside of the eaves.
    const trim = new THREE.Color('#e4e1d8').lerp(colour, 0.2), edge = [STYLE.metal, 0, seed];
    m.face([at(-hl, t * hw, eave), at(hl, t * hw, eave), at(hl, t * hw, eave - 0.2), at(-hl, t * hw, eave - 0.2)], trim, edge, false);
    m.face([at(-hl, t * hw, eave - 0.2), at(hl, t * hw, eave - 0.2), at(hl, t * (q.w - 0.1), eave - 0.2), at(-hl, t * (q.w - 0.1), eave - 0.2)], trim, edge, false);
    // Barge boards close the ends.
    if (b.r === 'gabled') for (const e of [-hl, hl]) {
      m.face([at(e, t * hw, eave + 0.03), at(e, 0, eave + rise + 0.03), at(e, 0, eave + rise - 0.17), at(e, t * hw, eave - 0.2)], trim, edge, false);
      m.face([at(e, t * hw, eave), at(e, t * (q.w - 0.1), eave + (over + 0.1) * pitch), at(e, t * (q.w - 0.1), eave - 0.2), at(e, t * hw, eave - 0.2)], trim, edge, false);
    }
    if (b.u === 'shed') continue;
    // A gutter, and two rails that keep the snow from sliding off.
    const zinc = new THREE.Color('#7c8183'), gx = q.cx - q.uz * t * (hw + 0.07), gz = q.cz + q.ux * t * (hw + 0.07); box(m.fine ?? m, gx, gz, q.ux, q.uz, hl, 0.065, eave - 0.10, eave - 0.005, zinc, seed, STYLE.metal);
    if (b.f >= 2 && hl > 4) for (const h of [0.10, 0.19]) { const d = hw - 0.75, l = Math.min(hl, ridge + 0.75) - 0.15, y = eave + 0.75 * pitch + h; box(m.fine ?? m, q.cx - q.uz * t * d, q.cz + q.ux * t * d, q.ux, q.uz, l, 0.016, y - 0.016, y + 0.016, new THREE.Color('#3a3d3f'), seed, STYLE.metal); }
  }
  if (cut || b.o) { /* drawn above */ } else if (b.r === 'hipped') {
    for (const e of [-1, 1]) m.face([at(e * hl, -hw, eave), at(e * hl, hw, eave), at(e * ridge, 0, eave + rise)], roof, s, true, [[-hw, 0], [hw, 0], [0, slope]]);
  } else {
    for (const e of [-1, 1]) {
      const p = [at(e * q.l, -q.w, top), at(e * q.l, q.w, top), at(e * q.l, 0, top + q.w * pitch)];
      const n = [q.ux * e, 0, q.uz * e];
      // Measured like the wall below, so that boards and bricks run on without a break.
      p.forEach((v, i) => m.vertex(v, n, colour, [q.w + e * [-q.w, q.w, 0][i], v[1] - base - plinth, 0, 3], [STYLE.plain, texture + 128, seed]));
    }
  }
  if (b.u === 'shed') return;
  // Chimneys of brick with a sheet metal hat.
  for (const e0 of b.u === 'home' && q.l > 14 ? [-0.4, 0.4] : [0.4]) {
    const on = (v: number): [number, number] => [q.cx + q.ux * q.l * v, q.cz + q.uz * q.l * v];
    const e = cut || b.o ? [e0, e0 * 0.6, e0 * 0.2, -e0 * 0.6, -e0].find((v) => within(rings, ...on(v)) > 1.2) : e0, [x, z] = e == null ? deepest(rings, q, Math.sign(e0)) : on(e);
    if (doors && b.u === 'cabin') {
      // Cabins have a slim flue, of brick or sheet metal, or none.
      const y = eave + rise + 0.45 + 0.2 * r(41), v = r(40); if (v < 0.25) continue;
      if (v < 0.6) { box(m, x, z, q.ux, q.uz, 0.2, 0.2, top, y, new THREE.Color('#7b5548'), seed, STYLE.plain, TEXTURE.brick); box(m, x, z, q.ux, q.uz, 0.24, 0.24, y, y + 0.05, new THREE.Color('#4c5052'), seed, STYLE.metal); } else { box(m, x, z, q.ux, q.uz, 0.075, 0.075, top, y, new THREE.Color('#5a5f61'), seed, STYLE.metal); box(m, x, z, q.ux, q.uz, 0.13, 0.13, y + 0.05, y + 0.08, new THREE.Color('#4c5052'), seed, STYLE.metal); }
      continue;
    }
    const y = eave + rise + 0.8, l = b.u === 'home' ? 0.75 : 0.42;
    box(m, x, z, q.ux, q.uz, l, 0.36, top, y, new THREE.Color('#7b5548'), seed, STYLE.plain, TEXTURE.brick); box(m, x, z, q.ux, q.uz, l + 0.06, 0.42, y, y + 0.07, new THREE.Color('#4c5052'), seed, STYLE.metal);
  }
}

/** Metres from a point to the nearest outer wall, negative outside the house. */
const within = (rings: [number, number][][], x: number, z: number) => {
  let d = Infinity; for (const f of rings) f.forEach(([ax, az], i) => { const [cx, cz] = f[(i + 1) % f.length], l = (cx - ax) ** 2 + (cz - az) ** 2, t = l ? Math.max(0, Math.min(1, ((x - ax) * (cx - ax) + (z - az) * (cz - az)) / l)) : 0; d = Math.min(d, Math.hypot(ax + (cx - ax) * t - x, az + (cz - az) * t - z)); });
  return inRing(x, z, rings[0]) && !rings.slice(1).some((f) => inRing(x, z, f)) ? d : -d;
};
/** The place furthest from the walls, on one half of the house where it can be: under a ridge, where a chimney comes out. An L or a U often has its middle outside. */
function deepest(rings: [number, number][][], q: ReturnType<typeof rectangle>, half: number): [number, number] {
  let best = [q.cx, q.cz], most = -Infinity;
  for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) { const s = (q.l * i) / 12.5, t = (q.w * j) / 12.5, x = q.cx + q.ux * s - q.uz * t, z = q.cz + q.uz * s + q.ux * t, d = Math.min(within(rings, x, z), 3.5) + (i * half > 0 ? 0.6 : 0); if (d > most + 1e-6) { most = d; best = [x, z]; } }
  return best as [number, number];
}

/** The roof of a house with wings, whose faces and gable walls tools/map/wings.py has laid (`b.o`). */
function wingRoof(m: Mesher, b: Building, rings: [number, number][][], top: number, zero: number, roof: THREE.Color, style: number[], colour: THREE.Color, texture: number, seed: number) {
  const trim = new THREE.Color('#e4e1d8').lerp(colour, 0.2), edge = [STYLE.metal, 0, seed], { t: faces, g: gables, e: edges } = b.o!, slopes: number[] = [], planes: number[][] = [], inside = (x: number, z: number) => inRing(x, z, rings[0]) && !rings.slice(1).some((h) => inRing(x, z, h));
  const flat = faces.map((f) => f.map(([x, z]) => [x, z] as [number, number]));
  faces.forEach((f, k) => {
    // Where two wings all but meet, a sliver of a few centimetres is left that would stand up as a fin.
    const round = flat[k].reduce((l, [x, z], i) => l + Math.hypot(x - flat[k][(i + 1) % f.length][0], z - flat[k][(i + 1) % f.length][1]), 0); if ((2 * Math.abs(area(flat[k]))) / round < 0.08) return;
    const cuts = THREE.ShapeUtils.triangulateShape(f.map(([x, z]) => new THREE.Vector2(x, z)), []), size = (c: number[]) => Math.abs(area(c.map((i) => flat[k][i]))); if (!cuts.length) return;
    // The way up the slope, from the largest triangle: tiles lie in rows across it.
    const [p, r, v] = [...cuts].sort((c, d) => size(d) - size(c))[0].map((i) => f[i]), det = (r[0] - p[0]) * (v[1] - p[1]) - (v[0] - p[0]) * (r[1] - p[1]) || 1;
    const gx = ((r[2] - p[2]) * (v[1] - p[1]) - (v[2] - p[2]) * (r[1] - p[1])) / det, gz = ((v[2] - p[2]) * (r[0] - p[0]) - (r[2] - p[2]) * (v[0] - p[0])) / det, g = Math.hypot(gx, gz), ux = g > 0.01 ? gx / g : 0, uz = g > 0.01 ? gz / g : 1, up = Math.hypot(1, g), low = Math.min(...f.map(([x, z]) => x * ux + z * uz));
    for (const c of cuts) m.face(c.map((i) => [f[i][0], top + f[i][2], f[i][1]]), roof, style, true, c.map((i) => [f[i][1] * ux - f[i][0] * uz, (f[i][0] * ux + f[i][1] * uz - low) * up]));
    slopes[k] = g; planes[k] = [gx, gz, p[2] - gx * p[0] - gz * p[1]];
  });
  const walls = [...gables, ...innerGables(flat, planes)];
  // Boards along the edge of the whole roof; below each level stretch a gutter, and rails above it that keep the snow from sliding off.
  for (const [ax, az, ah, cx, cz, ch] of edges) {
    const len = Math.hypot(cx - ax, cz - az), x = (ax + cx) / 2, z = (az + cz) / 2; if (len < 0.05) continue;
    m.face([[ax, top + ah + 0.02, az], [cx, top + ch + 0.02, cz], [cx, top + ch - 0.2, cz], [ax, top + ah - 0.2, az]], trim, edge, false);
    let nx = (cz - az) / len, nz = -(cx - ax) / len, on = flat.findIndex((o) => inRing(x + nx * 0.06, z + nz * 0.06, o)); if (on >= 0) { nx = -nx; nz = -nz; } else on = flat.findIndex((o) => inRing(x - nx * 0.06, z - nz * 0.06, o));
    const g = slopes[on] ?? 0; if (b.u === 'shed' || len < 1.2 || Math.abs(ch - ah) > 0.02 * len || g < 0.01) continue;
    const y = top + ah, bar = (d: number, l: number, w: number, y0: number, y1: number, tone: string) => box(m.fine ?? m, x + nx * d, z + nz * d, (cx - ax) / len, (cz - az) / len, l, w, y0, y1, new THREE.Color(tone), seed, STYLE.metal);
    bar(0.07, len / 2, 0.065, y - 0.10, y - 0.005, '#7c8183'); if (b.f >= 2 && len > 4) for (const h of [0.10, 0.19]) bar(-0.75, len / 2 - 1, 0.016, y + 0.75 * g + h - 0.016, y + 0.75 * g + h + 0.016, '#3a3d3f');
  }
  for (const [ax, az, ah, cx, cz, ch, a0 = 0, c0 = 0, side = 0] of walls) {
    const len = Math.hypot(cx - ax, cz - az); if (len < 0.03) continue; const nx = (cz - az) / len, nz = -(cx - ax) / len, x = (ax + cx) / 2, z = (az + cz) / 2, o = side || (inside(x + nx * 0.08, z + nz * 0.08) ? -1 : 1);
    const p = [[ax, top + a0, az, 0], [cx, top + c0, cz, len], [cx, top + ch, cz, len], [ax, top + ah, az, 0]], n = [nx * o, 0, nz * o]; for (const i of o > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) m.vertex(p[i].slice(0, 3), n, colour, [p[i][3], p[i][1] - zero, 0, 3], [STYLE.plain, texture + 128, seed]);
  }
}

/**
 * Where one face of a roof ends above another, the wall between them, as [x, z, top, x, z, top, foot, foot, side it faces]: a gable that rises over the roof of a lower or crossing wing.
 * Without it one looks into the empty roof. `planes` has a, b, c of each face: the height a x + b z + c.
 */
export function innerGables(flat: [number, number][][], planes: (number[] | undefined)[]): number[][] {
  const out: number[][] = [], ASIDE = 0.06, high = (k: number, x: number, z: number) => planes[k]![0] * x + planes[k]![1] * z + planes[k]![2];
  const box_ = flat.map((f) => [Math.min(...f.map((v) => v[0])), Math.max(...f.map((v) => v[0])), Math.min(...f.map((v) => v[1])), Math.max(...f.map((v) => v[1]))]);
  flat.forEach((f, k) => {
    if (!planes[k]) return;
    const way = area(f) > 0 ? 1 : -1;
    f.forEach(([ax, az], i) => {
      const [cx, cz] = f[(i + 1) % f.length], len = Math.hypot(cx - ax, cz - az); if (len < 0.03) return;
      // The same line a little outside this face: what lies under it there?
      const nx = (way * (cz - az)) / len, nz = (-way * (cx - ax)) / len, x0 = ax + nx * ASIDE, z0 = az + nz * ASIDE, dx = cx - ax, dz = cz - az, at = [0, 1];
      const near = flat.map((_, j) => j).filter((j) => { const q = box_[j]; return j !== k && planes[j] && Math.min(x0, x0 + dx) < q[1] && Math.max(x0, x0 + dx) > q[0] && Math.min(z0, z0 + dz) < q[3] && Math.max(z0, z0 + dz) > q[2]; });
      const over = (j: number, t: number) => high(k, ax + dx * t, az + dz * t) - high(j, ax + dx * t, az + dz * t);
      for (const j of near) {
        flat[j].forEach(([ux, uz], n) => { const [vx, vz] = flat[j][(n + 1) % flat[j].length], ex = vx - ux, ez = vz - uz, d = dx * ez - dz * ex; if (Math.abs(d) < 1e-9) return; const t = ((ux - x0) * ez - (uz - z0) * ex) / d, s = ((ux - x0) * dz - (uz - z0) * dx) / d; if (t > 0 && t < 1 && s >= 0 && s <= 1) at.push(t); });
        const u = over(j, 0), v = over(j, 1); if (u * v < 0) at.push(u / (u - v));
      }
      at.sort((u, v) => u - v);
      for (let n = 1; n < at.length; n++) {
        const t0 = at[n - 1], t1 = at[n], t = (t0 + t1) / 2; if ((t1 - t0) * len < 0.02) continue;
        const x = x0 + dx * t, z = z0 + dz * t; if (inRing(x, z, f)) continue;
        // A little further out if there is only a slit here.
        const lies = near.filter((j) => inRing(x, z, flat[j])), far = lies.length ? lies : near.filter((j) => inRing(x + nx * ASIDE, z + nz * ASIDE, flat[j]));
        const below = far.sort((p, q) => high(q, x, z) - high(p, x, z))[0]; if (below == null || Math.max(over(below, t0), over(below, t1)) < 0.04) continue;
        const [px, pz, qx, qz] = [ax + dx * t0, az + dz * t0, ax + dx * t1, az + dz * t1];
        out.push([px, pz, high(k, px, pz), qx, qz, high(k, qx, qz), high(below, px, pz) - 0.02, high(below, qx, qz) - 0.02, way]);
      }
    });
  });
  return out;
}

/** The part of an outline where `f`, which must be linear, is not negative. */
function clip(p: number[][], f: (s: number, t: number) => number): number[][] {
  const out: number[][] = [];
  p.forEach((a, i) => { const c = p[(i + 1) % p.length], u = f(a[0], a[1]), v = f(c[0], c[1]); if (u >= 0) out.push(a); if ((u > 0 && v < 0) || (u < 0 && v > 0)) { const k = u / (u - v); out.push([a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k]); } });
  return out.filter((a, i) => { const c = out[(i + 1) % out.length]; return Math.hypot(a[0] - c[0], a[1] - c[1]) > 1e-4; });
}

/** A pitched roof over an outline that is no rectangle: cut along the eaves `b.e`, with walls that run up to it wherever they stand further in. */
function cutRoof(m: Mesher, b: Building, ring: [number, number][], q: ReturnType<typeof rectangle>, over: number, pitch: number, top: number, zero: number, roof: THREE.Color, style: number[], colour: THREE.Color, texture: number, seed: number) {
  const hip = b.r === 'hipped', hw = q.w + over, hl = q.l + over, up = Math.hypot(1, pitch), trim = new THREE.Color('#e4e1d8').lerp(colour, 0.2), edge = [STYLE.metal, 0, seed];
  const local = ([x, z]: number[]) => [(x - q.cx) * q.ux + (z - q.cz) * q.uz, -(x - q.cx) * q.uz + (z - q.cz) * q.ux];
  const high = (s: number, t: number) => top + pitch * Math.min(q.w - Math.abs(t), hip ? q.l - Math.abs(s) : Infinity), at = (s: number, t: number, y: number) => [q.cx + q.ux * s - q.uz * t, y, q.cz + q.uz * s + q.ux * t];
  let eaves = b.e ? b.e.map(local) : [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]]; if (area(eaves as [number, number][]) < 0) eaves = eaves.reverse();
  const slope = (p: number[][], end: boolean) => {
    if (p.length < 3) return;
    for (const t of THREE.ShapeUtils.triangulateShape(p.map(([x, y]) => new THREE.Vector2(x, y)), [])) {
      const c = t.map((i) => p[i]); if (Math.abs(area(c as [number, number][])) < 1e-3) continue;
      m.face(c.map(([u, v]) => at(u, v, high(u, v))), roof, style, true, c.map(([u, v]) => (end ? [v, (hl - Math.abs(u)) * up] : [u, (hw - Math.abs(v)) * up])));
    }
  };
  for (const j of [-1, 1]) {
    const half = clip(eaves, (_, t) => j * t);
    if (!hip) slope(half, false);
    else for (const i of [-1, 1]) { const quarter = clip(half, (s) => i * s); slope(clip(quarter, (s, t) => q.l - i * s - q.w + j * t), false); slope(clip(quarter, (s, t) => q.w - j * t - q.l + i * s), true); }
  }
  /** Where the height of the roof bends along a line, as fractions of it. */
  const bends = (a: number[], c: number[]) => {
    const k = [0, 1], cross = (u: number, v: number) => { if (u * v < 0) k.push(u / (u - v)); }; cross(a[0], c[0]); cross(a[1], c[1]);
    if (hip) for (const i of [-1, 1]) for (const j of [-1, 1]) cross(q.l - i * a[0] - q.w + j * a[1], q.l - i * c[0] - q.w + j * c[1]);
    return k.sort((u, v) => u - v).filter((v, i) => !i || v - k[i - 1] > 1e-6);
  };
  const run = (a: number[], c: number[], each: (p: number[], q_: number[], k0: number, k1: number) => void) => { const k = bends(a, c), on = (v: number) => [a[0] + (c[0] - a[0]) * v, a[1] + (c[1] - a[1]) * v]; for (let i = 1; i < k.length; i++) each(on(k[i - 1]), on(k[i]), k[i - 1], k[i]); };
  eaves.forEach((a, i) => {
    const c = eaves[(i + 1) % eaves.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]); if (len < 1e-3) return;
    run(a, c, (p, r) => { const y = high(p[0], p[1]), z = high(r[0], r[1]); m.face([at(p[0], p[1], y + 0.02), at(r[0], r[1], z + 0.02), at(r[0], r[1], z - 0.2), at(p[0], p[1], y - 0.2)], trim, edge, false); });
    // A gutter below every level edge, and rails above it that keep the snow from sliding off.
    if (b.u === 'shed' || len < 1.2 || Math.abs(c[1] - a[1]) > 0.02 * len) return;
    const f = m.fine ?? m, t = (a[1] + c[1]) / 2, j = Math.sign(t), mid = (a[0] + c[0]) / 2, y = high(hip ? 0 : mid, t), bar = (d: number, l: number, w: number, y0: number, y1: number, tone: string) => { const [x, , z] = at(mid, t + j * d, 0); box(f, x, z, q.ux, q.uz, l, w, y0, y1, new THREE.Color(tone), seed, STYLE.metal); };
    bar(0.07, len / 2, 0.065, y - 0.10, y - 0.005, '#7c8183');
    if (b.f >= 2 && len > 4) for (const h of [0.10, 0.19]) bar(-0.75, len / 2 - (hip ? 1 : 0.4), 0.016, y + 0.75 * pitch + h - 0.016, y + 0.75 * pitch + h + 0.016, '#3a3d3f');
  });
  ring.forEach((v, i) => {
    const w = ring[(i + 1) % ring.length], len = Math.hypot(w[0] - v[0], w[1] - v[1]); if (len < 0.05) return;
    const n = [(w[1] - v[1]) / len, 0, -(w[0] - v[0]) / len];
    run(local(v), local(w), (p, r, k0, k1) => {
      const y = high(p[0], p[1]) - 0.01, z = high(r[0], r[1]) - 0.01; if (Math.max(y, z) < top + 0.02) return;
      m.quad([at(p[0], p[1], top), at(p[0], p[1], y), at(r[0], r[1], z), at(r[0], r[1], top)], n, colour, [[k0 * len, top], [k0 * len, y], [k1 * len, z], [k1 * len, top]].map(([u, h]) => [u, h - zero, 0, 3]), [STYLE.plain, texture + 128, seed]);
    });
  });
}

/** Paint of the window frames, by the rule of the facade shader below. */
const frameOf = (seed: number, era: number) => { const way = (seed * 53) % 1; return new THREE.Color().setRGB(...(era === 3 ? [0.06, 0.063, 0.068] : way < (era === 2 ? 0.25 : 0.62) ? [0.64, 0.63, 0.60] : way < 0.8 ? [0.21, 0.12, 0.065] : [0.10, 0.075, 0.06]) as [number, number, number]); };

/** A slab with an upright front, a handrail, and sometimes glass up to the ceiling. */
export function balcony(m: Mesher, at: (u: number, o: number, h: number) => number[], u0: number, u1: number, out: number, what: string, front: THREE.Color, wall: THREE.Color, seed: number, closed: boolean, top = false) {
  const body = m, slab = new THREE.Color('#b9b6ad').lerp(wall, 0.35), plain = [STYLE.plain, 0, seed], rail = [STYLE.metal, 0, seed], dark = new THREE.Color('#3a3d3f');
  // Glass is told how long it is and how high it begins: the new renderer shows what stands behind it (`lounge` in homes.wgsl).
  const brick = (a0: number, a1: number, o0: number, o1: number, h0: number, h1: number, c: THREE.Color, s: number[], ends = true) => {
    const L = a1 - a0, H = h1 - h0, t = s[0] === STYLE.balcony && s[1] === 8 ? [L, 0] : [0, 3];
    m.face([at(a0, o1, h1), at(a1, o1, h1), at(a1, o1, h0), at(a0, o1, h0)], c, s, false, [[0, H, ...t], [L, H, ...t], [L, 0, ...t], [0, 0, ...t]]);
    m.face([at(a0, o0, h1), at(a1, o0, h1), at(a1, o1, h1), at(a0, o1, h1)], c, s);
    m.face([at(a0, o0, h0), at(a0, o1, h0), at(a1, o1, h0), at(a1, o0, h0)], c, s, false);
    if (ends) for (const a of [a0, a1]) m.face([at(a, o0, h1), at(a, o1, h1), at(a, o1, h0), at(a, o0, h0)], c, s, false, [[0, H], [o1 - o0, H], [o1 - o0, 0], [0, 0]]);
  };
  brick(u0, u1, 0, out, -0.16, 0, slab, plain);
  const glass = what === 'glass' || what === 'glassy', s = [STYLE.balcony, glass ? 8 : what === 'metal' || what === 'copper' ? 4 : what === 'wood' ? 3 : 2, seed], lift = what === 'metal' ? 0.07 : 0, t = glass ? 0.02 : 0.07;
  brick(u0, u1, out - t, out, lift, 1.02, front, s);
  for (const [a, b] of [[u0, u0 + t], [u1 - t, u1]]) { m.face([at(a, 0, 1.02), at(a, out, 1.02), at(a, out, lift), at(a, 0, lift)], front, s, false, [[0, 1], [out, 1], [out, 0], [0, 0]]); m.face([at(b, 0, 1.02), at(b, out, 1.02), at(b, out, lift), at(b, 0, lift)], front, s, false, [[0, 1], [out, 1], [out, 0], [0, 0]]); }
  brick(u0 - 0.02, u1 + 0.02, out - t - 0.02, out + 0.02, 1.04, 1.09, dark, rail);
  if (!closed) return;
  // Panes without frames hang above the parapet; in one balcony of three some are slid aside and stand in a stack at one end, and one looks straight in. On the highest floor a light roof goes with them.
  const pale = new THREE.Color('#9fb0b3'), pane = [STYLE.balcony, 8, seed], r = (k: number) => (seed * k) % 1, L = u1 - u0, n = Math.max(2, Math.round(L / 0.75)), open = r(37.7) < 0.36 ? 1 + Math.floor(r(43.3) * (n - 1)) : 0, left = r(61.1) < 0.5, a = left ? u0 + (open * L) / n : u0, c = left ? u1 : u1 - (open * L) / n, o = out - 0.03;
  const sheet = (p: number[], q: number[], from: number, long: number, tall = L) => { const t = tall > 1.9 ? [tall, 1.09] : [0, 3]; m.face([[p[0], p[1] + 2.6, p[2]], [q[0], q[1] + 2.6, q[2]], [q[0], q[1] + 1.09, q[2]], [p[0], p[1] + 1.09, p[2]]], pale, pane, false, [[from, 1.51, ...t], [from + long, 1.51, ...t], [from + long, 0, ...t], [from, 0, ...t]]); };
  if (c - a > 0.1) sheet(at(a, o, 0), at(c, o, 0), a - u0, c - a); sheet(at(u0, 0, 0), at(u0, o, 0), 0, o, 0); sheet(at(u1, o, 0), at(u1, 0, 0), 0, o, 0);
  for (let i = 0; i < open; i++) { const u = left ? u0 + 0.05 + 0.045 * i : u1 - 0.05 - 0.045 * i; sheet(at(u, o - 0.72, 0), at(u, o - 0.02, 0), 0, 0.7, 0); }
  const f = m.fine; if (f) { m = f; brick(u0, u1, out - 0.06, out, 2.58, 2.62, new THREE.Color('#9b9d9c'), rail); }
  if (top) { m = body; brick(u0 - 0.05, u1 + 0.05, 0, out + 0.08, 2.62, 2.72, slab, plain); }
}

/** Natural stone cut from the same picture at the same spot shows the same crack in every block: each gets a place of its own in it. Whole numbers of a seed say whether it has its own colour, and stay. */
export const ownStone = (kind: number, tex: number, seed: number, x: number, z: number, y = 0) => {
  if (kind !== STYLE.plain || tex !== TEXTURE.rock) return seed;
  const v = Math.sin(Math.round(x * 50) * 0.1271 + Math.round(z * 50) * 0.3117 + Math.round(y * 50) * 0.0747 + seed * 9) * 43758.5453; return Math.floor(seed) + 0.02 + 0.96 * (v - Math.floor(v));
};

export function box(m: Mesher, x: number, z: number, ux: number, uz: number, l: number, w: number, y0: number, y1: number, c: THREE.Color, seed: number, kind = STYLE.plain, tex = 0, top = [STYLE.roof, 0, seed]) {
  const at = (s: number, t: number, y: number) => [x + ux * s - uz * t, y, z + uz * s + ux * t];
  const p = [[-l, -w], [l, -w], [l, w], [-l, w]];
  const own = ownStone(kind, tex, seed, x, z, y0);
  p.forEach(([s0, t0], i) => {
    const [s1, t1] = p[(i + 1) % 4];
    m.face([at(s0, t0, y0), at(s0, t0, y1), at(s1, t1, y1), at(s1, t1, y0)], c, [kind, tex, own], false);
  });
  m.face(p.map(([s, t]) => at(s, t, y1)), c, top);
}

export function facadeMaterial(noise: THREE.Texture, look: SurfaceUniforms): THREE.MeshStandardMaterial {
  const mat = named(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 'facade', { moves: true }); // its glow is how many windows are lit
  const shaded = SHADED('gLit', 'gOpen');
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, look, { uNoise: { value: noise } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aWall; attribute vec3 aStyle; varying vec4 vWall; flat varying vec3 vStyle; varying vec3 vW, vWn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = aWall; vStyle = aStyle; vW = (modelMatrix * vec4(position, 1.0)).xyz; vWn = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vWall; flat varying vec3 vStyle; varying vec3 vW, vWn; uniform sampler2D uNoise; ${SURFACE_GLSL}
        float gGlass, gRough, gLit = 1.0, gOpen = 1.0, gAge = 1.0, gFlake = 0.0; vec3 gGlow, gNormal, gTint = vec3(0.13, 0.14, 0.15); vec2 gTilt;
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
          float old = (0.22 + 0.58 * pow(fract(seed * 61.0), 1.6)) * gAge, near = 1.0 - smoothstep(5.0, 16.0, away), close = 1.0 - smoothstep(18.0, 60.0, away);
          // Faded and darkened in clouds, from whole storeys down to a hand's width.
          float cloud = a.r * 0.45 + b.r * 0.35 + d.g * 0.20; c *= 1.0 + (cloud - 0.5) * 0.52 * old;
          c = mix(c, c * vec3(0.80, 0.78, 0.72), smoothstep(0.50, 0.68, a.g * 0.5 + b.g * 0.5) * 0.65 * old);
          // Sand in the paint, down to a millimetre.
          vec4 s1 = texture2D(uNoise, o * 3.7), s2 = texture2D(uNoise, o * 11.0); c *= 1.0 + near * ((s1.b - 0.5) * 0.30 + (s2.g - 0.5) * 0.24); n.xy += near * soft * (vec2(s1.b, texture2D(uNoise, o * 3.7 + 0.5).b) - 0.5) * 0.45;
          // Mended places: filled and painted over in nearly the same colour.
          vec2 q = o / vec2(5.3, 3.7), i = floor(q), r = (q - i - 0.25 - 0.5 * vec2(rnd(i + 1.0), rnd(i + 2.0))) * vec2(5.3, 3.7); float edge = max(abs(r.x) - 0.25 - 1.1 * rnd(i + 3.0), abs(r.y) - 0.2 - 0.7 * rnd(i + 4.0)) + 0.16 * (b.g - 0.5) + 0.05 * (d.g - 0.5);
          float mend = smoothstep(0.03, -0.03, edge) * step(0.66, rnd(i + 5.0)) * soft; c *= mix(vec3(1.0), rnd(i + 6.0) > 0.5 ? vec3(1.10, 1.09, 1.07) : vec3(0.86, 0.87, 0.88), mend * 0.8);
          // Hair cracks wander where two noises cross.
          float path = abs(texture2D(uNoise, o * 0.052 + 0.13 + 0.010 * d.rg).r - 0.5) + 0.004 * d.b, crack = smoothstep(0.0060, 0.0030, path) * smoothstep(0.50, 0.60, b.r) * close * soft * old; c *= 1.0 - 0.45 * crack;
          // Paint has come off in flakes and shows the grey render below.
          float flake = smoothstep(0.715, 0.73, b.g * 0.45 + d.g * 0.30 + a.b * 0.25 + 0.10 * smoothstep(1.6, 0.0, p.y) + 0.09 * (old - 0.8)) * soft * close * smoothstep(0.75, 0.9, gAge) * gFlake;
          c = mix(c, vec3(0.34, 0.325, 0.30) * (0.75 + 0.5 * s1.b), flake * 0.85); rough = mix(rough, 0.97, flake);
          // Streaks of soot and lichen from above, worst on the weather side; green on walls that never dry.
          float runs = texture2D(uNoise, vec2(o.x * 0.23, o.y * 0.011)).g * 0.6 + texture2D(uNoise, vec2(o.x * 0.9, o.y * 0.022)).b * 0.4;
          c *= 1.0 - 0.27 * old * smoothstep(0.50, 0.70, runs) * (0.5 + 0.8 * a.g) * (0.30 + 0.45 * soft);
          float north = smoothstep(0.1, -0.8, N.z); c = mix(c, vec3(0.125, 0.125, 0.088) * (0.6 + 0.8 * d.b), (0.03 + 0.15 * old) * smoothstep(0.48, 0.66, b.r * 0.5 + d.g * 0.2 + 0.34 * exp(-max(p.y + 0.4, 0.0) * 0.55) + 0.10 * north));
          // Rain throws earth at the foot of the wall.
          c = mix(c, vec3(0.155, 0.130, 0.098) * (0.6 + 0.8 * d.b), 0.45 * smoothstep(0.75 + 0.5 * b.g, -0.45, p.y + 0.35 * d.g) * smoothstep(0.25, 0.6, d.g * 0.6 + b.r * 0.4 + 0.12));
        }
        /** Does the sun reach a point this deep behind an opening? */
        float sunIn(vec2 g, vec2 mid, vec2 h, vec3 sun, float deep) {
          if (sun.z < 0.01) return 0.0;
          vec2 e = h - abs(g + sun.xy / sun.z * deep - mid), w = vec2(0.006 + deep * 0.06); e = smoothstep(-w, w, e); return e.x * e.y;
        }
        /** What is seen through a pane at q (metres in the bay) along ray d: a simple furnished room. In pool, how much of the lamp over the table reaches that point after dark. */
        vec3 room(vec2 q, vec3 d, vec2 size, float id, out float pool) {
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
            // In some homes a bookcase stands there instead.
            if (fract(id * 43.0) > 0.55 && h.y < 2.05 && abs(h.x - size.x * 0.5) < 0.95) { vec2 b = vec2(h.x / 0.055, h.y / 0.34); float r = rnd(floor(b) + id); c = fract(b.y) < 0.08 || fract((h.x - size.x * 0.5) / 0.95 + 0.5) < 0.03 ? vec3(0.42, 0.31, 0.20) : fract(b.y) > 0.62 + 0.3 * r ? vec3(0.13, 0.10, 0.08) : mix(mix(vec3(0.40, 0.14, 0.10), vec3(0.14, 0.24, 0.32), step(0.4, r)), vec3(0.55, 0.50, 0.40), step(0.7, r)); }
          }
          // Halfway in, a table with a lamp on a cord above it.
          vec3 bulb = vec3(size.x * (0.35 + 0.3 * fract(id * 61.0)), min(1.62, size.y - 0.7), depth * 0.45); pool = 0.30 + 1.25 / (1.0 + 0.9 * dot(h - bulb, h - bulb));
          float reach = bulb.z * inv.z; if (reach < t && d.z > 0.05) {
            vec2 g = q + d.xy * reach - bulb.xy; float w = 0.07 + 0.55 * (0.10 - g.y);
            if (g.y < 0.10 && g.y > -0.12 && abs(g.x) < w) { c = mix(vec3(0.95, 0.90, 0.80), mix(vec3(0.70, 0.28, 0.16), vec3(0.30, 0.38, 0.34), step(0.5, fract(id * 73.0))), step(0.45, fract(id * 87.0)) * 0.75); pool = g.y < -0.085 ? 3.2 : 1.9; h.z = 0.0; }
            else if (abs(g.x) < 0.007 && g.y > 0.0) { c = vec3(0.05); h.z = 0.0; }
            else { float y = q.y + d.y * reach; if (abs(y - 0.73) < 0.022 && abs(g.x) < 0.62) { c = vec3(0.46, 0.33, 0.20); pool = 1.35; h.z = bulb.z; } else if ((y < 0.73 && abs(abs(g.x) - 0.55) < 0.022) || (y > 0.42 && y < 0.92 && abs(abs(g.x) - 0.80) < 0.018)) { c = vec3(0.20, 0.14, 0.09); pool = 0.7; h.z = bulb.z; } }
          }
          return c * (0.25 + 0.75 * exp(-h.z * 0.55));
        }
        /** One large room behind a whole front of glass (kind glazed, texture 1): a bar along the back wall, tables and chairs, lamps on cords. q in metres along the front. In w, how much of it is a lamp. */
        vec4 hall(vec2 q, vec3 d, vec2 size) {
          const float DEPTH = 4.2; vec3 inv = 1.0 / (abs(d) + 1e-4);
          float tx = (d.x > 0.0 ? size.x - q.x : q.x) * inv.x, ty = (d.y > 0.0 ? size.y - q.y : q.y) * inv.y, tz = DEPTH * inv.z, t = min(tx, min(ty, tz)), lamp = 0.0; vec3 h = vec3(q, 0.0) + d * t, c;
          if (t == ty) c = d.y > 0.0 ? vec3(0.66, 0.65, 0.62) : vec3(0.40, 0.30, 0.20) * (0.85 + 0.3 * rnd(vec2(floor(h.z / 0.14), 3.0)));
          else if (t == tx) c = vec3(0.60, 0.58, 0.54);
          else {
            c = vec3(0.24, 0.20, 0.17);
            if (h.y < 1.1) c = vec3(0.36, 0.25, 0.16) * (0.8 + 0.3 * rnd(vec2(floor(h.x / 0.12), 1.0))); else if (h.y < 1.16) c = vec3(0.7, 0.68, 0.62);
            else if (h.y < 1.9 && fract(h.x / 5.8) > 0.33) { vec2 b = vec2(h.x / 0.11, (h.y - 1.16) / 0.31), k = floor(b), f = fract(b); float r = rnd(k + 7.0); if (f.y < 0.08) c = vec3(0.5, 0.38, 0.24); else if (r > 0.62 && fract(h.x / 5.8) > 0.35 && abs(f.x - 0.5) < 0.26 && f.y < 0.35 + 0.5 * r) c = mix(vec3(0.55, 0.60, 0.42), mix(vec3(0.62, 0.30, 0.16), vec3(0.72, 0.70, 0.64), step(0.75, r)), step(0.55, r)); }
          }
          // What stands in the room, as flat rows one behind the other, the nearest first.
          for (int i = 0; i < 3; i++) {
            float z = 0.85 + 1.15 * float(i), l = z * inv.z; if (l > t) break; vec2 g = q + d.xy * l; float k = float(i) * 0.41, n = floor(g.x / 2.05 + k), x = (fract(g.x / 2.05 + k) - 0.5) * 2.05 + 0.3 * (rnd(vec2(n, float(i))) - 0.5), y = g.y, u = abs(abs(x) - 0.66), s = abs(x) - 0.66; vec3 o = vec3(-1.0);
            if ((abs(y - 0.74) < 0.018 && abs(x) < 0.38)) o = vec3(0.62, 0.58, 0.50); else if (abs(x) < 0.024 && y < 0.74) o = vec3(0.05);
            else if (u < 0.21 && (abs(y - 0.44) < 0.022 || (y < 0.44 && u > 0.185))) o = vec3(0.52, 0.37, 0.22); else if (abs(s - 0.20) < 0.018 && y > 0.44 && y < 0.84) o = vec3(0.70, 0.68, 0.62);
            if (i == 1) { float m = (fract(g.x / 1.7) - 0.5) * 1.7; if (length(vec2(m, (y - 1.92) * (y < 1.92 ? 1.6 : 0.9))) < 0.14) { o = vec3(0.75, 0.30, 0.12); lamp = 0.6 + 0.4 * smoothstep(2.05, 1.84, y); } else if (abs(m) < 0.006 && y > 2.0) o = vec3(0.04); }
            if (o.x >= 0.0) { c = o; h.z = z; break; }
          }
          return vec4(c * (0.22 + 0.78 * exp(-h.z * 0.42)), lamp);
        }
        /** Rooms of a museum behind a front of glass (kind glazed, texture 2): white walls hung with pictures, a dark boarded ceiling with small lamps, heads on plinths, and pale curtains drawn aside here and there. */
        vec4 gallery(vec2 q, vec3 d, vec2 size, float id) {
          const float DEPTH = 5.4; vec3 inv = 1.0 / (abs(d) + 1e-4);
          float tx = (d.x > 0.0 ? size.x - q.x : q.x) * inv.x, ty = (d.y > 0.0 ? size.y - q.y : q.y) * inv.y, tz = DEPTH * inv.z, t = min(tx, min(ty, tz)), lamp = 0.0; vec3 h = vec3(q, 0.0) + d * t, c;
          if (t == ty) {
            if (d.y > 0.0) { c = vec3(0.155, 0.085, 0.050) * (0.8 + 0.4 * rnd(vec2(floor(h.x / 0.12), 5.0))); if (length(vec2(fract(h.x / 1.5) - 0.5, fract(h.z / 1.5) - 0.5)) < 0.05) { c = vec3(0.75); lamp = 0.5; } }
            else c = vec3(0.21, 0.195, 0.18);
          } else {
            c = vec3(0.70, 0.69, 0.66); float w = t == tx ? h.z + 3.0 : h.x, n = floor(w / 2.3 + id), x = (fract(w / 2.3 + id) - 0.5) * 2.3; vec2 r = vec2(0.34 + 0.42 * rnd(vec2(n, 2.0 + id)), 0.32 + 0.26 * rnd(vec2(n, 3.0 + id))), a = abs(vec2(x, h.y - 1.55)) - r;
            if (h.y < 0.12) c = vec3(0.20, 0.13, 0.08);
            else if (rnd(vec2(n, 9.0 + id)) > 0.18 && max(a.x, a.y) < 0.045) {
              // A picture: broad patches of a few colours in a narrow frame.
              vec2 k = floor(vec2(x, h.y) * (3.0 + 4.0 * rnd(vec2(n, 4.0))) + 3.0 * sin(vec2(h.y, x) * 4.0 + n)); float g = rnd(k + n);
              c = max(a.x, a.y) > 0.0 ? mix(vec3(0.42, 0.30, 0.13), vec3(0.05), step(0.5, rnd(vec2(n, 6.0)))) : mix(mix(vec3(0.16, 0.27, 0.34), vec3(0.52, 0.40, 0.20), step(0.45, g)), mix(vec3(0.44, 0.15, 0.10), vec3(0.62, 0.60, 0.50), step(0.86, g)), step(0.70, g));
            }
          }
          for (int i = 0; i < 2; i++) {
            float z = 1.5 + 1.7 * float(i), l = z * inv.z; if (l > t) break; vec2 g = q + d.xy * l; float n = floor(g.x / 3.7 + 0.37 * float(i) + id), x = (fract(g.x / 3.7 + 0.37 * float(i) + id) - 0.5) * 3.7 + 0.9 * (rnd(vec2(n, 8.0)) - 0.5); if (rnd(vec2(n, float(i) + id)) < 0.35) continue;
            if (abs(x) < 0.19 && g.y < 1.02) { c = vec3(0.34, 0.345, 0.35); h.z = z; break; }
            if (length(vec2(x * 1.25, g.y - 1.24)) < 0.155 || (abs(x) < 0.06 && g.y > 1.0 && g.y < 1.15)) { c = vec3(0.075, 0.060, 0.045); h.z = z; break; }
          }
          { float l = 0.14 * inv.z; vec2 g = q + d.xy * l; float n = floor(g.x / 4.9 + id * 3.0), x = fract(g.x / 4.9 + id * 3.0) * 4.9; if (l < t && x < 0.55 + 0.75 * rnd(vec2(n, 1.0 + id))) { c = vec3(0.44, 0.47, 0.42) * (0.72 + 0.28 * sin(g.x * 47.0 + 2.0 * sin(g.x * 9.0))); h.z = 0.14; lamp = 0.0; } }
          return vec4(c * (0.40 + 0.75 * exp(-h.z * 0.30)), lamp);
        }
        /** Someone standing, or sitting on a chair, at the foot of g. In w, whether g is on them. */
        vec4 somebody(vec2 g, float id, float sits) {
          float y = g.y + 0.44 * sits, x = g.x; vec3 top = mix(vec3(0.10, 0.12, 0.17), mix(vec3(0.42, 0.40, 0.37), vec3(0.34, 0.12, 0.10), step(0.6, fract(id * 7.7))), step(0.45, fract(id * 3.3)));
          if (length(vec2(x, (y - 1.60) * 0.82)) < 0.098) return vec4(y > 1.63 + 0.03 * sin(id * 40.0) ? mix(vec3(0.05, 0.035, 0.025), vec3(0.30, 0.20, 0.10), step(0.6, fract(id * 5.1))) : vec3(0.46, 0.31, 0.24), 1.0);
          if (y > 0.88 && y < 1.45 && abs(x) < 0.225 - 0.10 * smoothstep(1.32, 1.45, y) - 0.03 * smoothstep(1.2, 0.95, y)) return vec4(top, 1.0);
          if (y > 1.42 && y < 1.54 && abs(x) < 0.045) return vec4(0.40, 0.27, 0.21, 1.0);
          if (sits < 0.5 && y > 0.80 && y < 1.36 && abs(abs(x) - 0.225 - 0.05 * (1.36 - y)) < 0.042) return vec4(y < 0.87 ? vec3(0.44, 0.30, 0.23) : top * 0.82, 1.0);
          if (sits < 0.5 && y < 0.88 && abs(abs(x) - 0.085) < 0.07) return vec4(0.06, 0.07, 0.10, 1.0);
          return vec4(0.0);
        }
        /** Rooms behind glass, by sort: 4 a restaurant, 5 a shop, 6 a gym, 7 a lobby, 9 offices, 10 a reading room. q in metres from the floor and along the front, d the way one looks, size the front and the height. In w, how much of it is a lamp. */
        vec4 venue(vec2 q, vec3 d, vec2 size, float id, int sort, vec3 tint) {
          bool food = sort == 4, shop = sort == 5, gym = sort == 6, lobby = sort == 7, desk = sort == 9;
          float deep = food ? 7.0 : shop ? 8.5 : gym ? 9.5 : lobby ? 6.0 : desk ? 5.2 : 8.5, H = size.y - (desk ? 0.35 : 0.25);
          // Offices are a row of rooms.
          if (desk) { float n = max(1.0, floor(size.x / 6.6)), w = size.x / n, k = min(floor(q.x / w), n - 1.0); q.x -= k * w; size.x = w; id = rnd(vec2(k, id * 37.0)); }
          vec3 inv = 1.0 / (abs(d) + 1e-4); float tx = (d.x > 0.0 ? size.x - q.x : q.x) * inv.x, ty = (d.y > 0.0 ? max(H - q.y, 0.0) : q.y) * inv.y, tz = deep * inv.z, t = min(tx, min(ty, tz)), lamp = 0.0; vec3 h = vec3(q, 0.0) + d * t, c, wall = food ? vec3(0.42, 0.37, 0.31) : gym ? vec3(0.27, 0.28, 0.30) : lobby ? vec3(0.60, 0.58, 0.54) : vec3(0.66, 0.65, 0.62);
          if (t == ty && d.y > 0.0) {
            c = food ? vec3(0.13, 0.125, 0.12) : gym ? vec3(0.08) : vec3(0.60);
            if (food) { if (abs(fract(h.z / 2.6) - 0.5) < 0.07) c = vec3(0.30, 0.31, 0.32); } // ducts
            else { vec2 l = vec2(fract(h.x / (gym ? 2.4 : 3.0)), fract(h.z / (shop ? 1.7 : 2.4))); if (gym ? abs(l.x - 0.5) < 0.022 : abs(l.y - 0.5) < 0.035 && abs(l.x - 0.5) < 0.40) { c = vec3(0.95); lamp = 0.85; } else if (!gym) c *= 1.0 - 0.10 * step(0.96, max(fract(h.x / 0.6), fract(h.z / 0.6))); }
          } else if (t == ty) {
            c = food ? vec3(0.34, 0.25, 0.165) * (0.82 + 0.32 * rnd(vec2(floor(h.z / 0.15), 3.0))) : gym ? vec3(0.07, 0.072, 0.075) : shop ? vec3(0.50, 0.49, 0.47) : lobby ? vec3(0.36, 0.35, 0.335) : vec3(0.27, 0.28, 0.29);
            if (shop || lobby) c *= 1.0 - 0.14 * step(0.975, max(fract(h.x / 0.6), fract(h.z / 0.6)));
          } else if (t == tx) {
            c = wall * 0.88; if (h.y < 0.1) c = vec3(0.12);
            if (gym && abs(h.y - 2.05) < 0.16) c = tint; if (sort == 10 && h.y < 2.2) { vec2 b = vec2(h.z / 0.05, h.y / 0.34); c = fract(b.y) < 0.08 ? vec3(0.45, 0.33, 0.2) : mix(vec3(0.12, 0.10, 0.09), mix(vec3(0.40, 0.14, 0.10), vec3(0.50, 0.46, 0.36), step(0.5, rnd(floor(b) + 3.0))), step(0.25, rnd(floor(b)))); }
          } else if (food) {
            // The counter with a front in the colour of the place, tiles and shelves behind it, and the menu above.
            float x = h.x - size.x * 0.5, w = min(size.x * 0.42, 4.6); c = wall;
            if (abs(x) < w) {
              if (h.y < 1.06) c = tint * (0.85 + 0.15 * step(0.12, fract(h.x / 0.14))); else if (h.y < 1.12) c = vec3(0.62, 0.60, 0.56);
              else if (h.y < 1.95) { vec2 b = h.xy / vec2(0.2, 0.1); b.x += 0.5 * mod(floor(b.y), 2.0); c = vec3(0.62, 0.63, 0.60) * (fract(b.x) < 0.05 || fract(b.y) < 0.09 ? 0.7 : 1.0); if (abs(h.y - 1.62) < 0.015) c = vec3(0.35, 0.24, 0.14); else if (h.y > 1.635 && h.y < 1.80 && rnd(vec2(floor(h.x / 0.13), 4.0)) > 0.45 && abs(fract(h.x / 0.13) - 0.5) < 0.33) c = mix(tint, vec3(0.75, 0.72, 0.64), step(0.6, rnd(vec2(floor(h.x / 0.13), 5.0)))); }
              else if (h.y > 2.05 && h.y < 2.62) { float p = fract(h.x / 1.12); if (p > 0.04 && p < 0.96) { c = vec3(0.035); lamp = 0.10; vec2 l = vec2((p - 0.12) / 0.76, (2.52 - h.y) / 0.075); float r = floor(l.y), k = floor(h.x / 1.12); if (l.x > 0.0 && r >= 0.0 && r < 6.0 && fract(l.y) < 0.42 && l.x < 0.55 + 0.45 * rnd(vec2(r, k)) && !(l.x > 0.62 && l.x < 0.8)) { c = r < 1.0 ? tint * 1.4 : vec3(0.72, 0.70, 0.62); lamp = 0.45; } } }
            } else if (h.y > 1.0 && h.y < 2.1 && abs(fract(h.x / 1.9) - 0.5) < 0.28) c = mix(tint, vec3(0.7, 0.66, 0.55), step(0.5, rnd(floor(h.xy * 3.0) + id)));
          } else if (shop) {
            // Coolers along the back, lit from within.
            float p = fract(h.x / 0.95), k = floor(h.x / 0.95); c = h.y > 2.85 ? wall : h.y > 2.35 ? tint : vec3(0.55); if (h.y > 2.35 && h.y < 2.85) lamp = 0.25;
            if (h.y > 0.18 && h.y < 2.2 && p > 0.05 && p < 0.95) { vec2 b = vec2(h.x / 0.105, h.y / 0.36), f = fract(b); float r = rnd(floor(b) * 1.7 + k); c = f.y < 0.07 ? vec3(0.75) : f.y < 0.8 && abs(f.x - 0.5) < 0.38 ? mix(mix(vec3(0.62, 0.62, 0.58), vec3(0.16, 0.34, 0.50), step(0.45, r)), mix(vec3(0.60, 0.22, 0.10), vec3(0.24, 0.42, 0.18), step(0.85, r)), step(0.7, r)) : vec3(0.30); lamp = 0.18; }
          } else if (gym) {
            // A wall of mirrors with a stripe in the colour of the place over it.
            c = h.y < 0.25 ? vec3(0.06) : h.y < 1.88 ? vec3(0.23, 0.245, 0.26) * (0.8 + 0.4 * rnd(floor(h.xy * vec2(2.3, 1.6)))) * (fract(h.x / 1.5) < 0.012 ? 0.4 : 1.0) : abs(h.y - 2.05) < 0.16 ? tint : wall; if (abs(h.y - 2.28) < 0.018) { c = vec3(0.95); lamp = 0.7; }
          } else if (lobby) {
            // Slats of timber behind a desk; doors to a corridor beside them.
            float x = h.x - size.x * (0.35 + 0.3 * fract(id * 7.0)), w = min(size.x * 0.3, 3.2); c = wall;
            if (abs(x) < w) { c = tint * (0.55 + 0.45 * step(0.35, fract(h.x / 0.09))); if (h.y < 1.08 && abs(x) < w * 0.7) c = vec3(0.58, 0.565, 0.54); if (abs(h.y - 1.1) < 0.03 && abs(x) < w * 0.7) { c = vec3(0.9, 0.85, 0.75); lamp = 0.4; } }
            else if (h.y < 2.1 && abs(fract(h.x / 2.7) - 0.5) < 0.17) c = vec3(0.23, 0.21, 0.19); else if (abs(h.y - 1.6) < 0.4 && abs(fract(h.x / 2.7)) < 0.16) c = mix(tint, vec3(0.2, 0.3, 0.36), rnd(floor(h.xy * 2.5)));
          } else if (desk) {
            // Shelves with files, a white board or a door.
            c = mix(wall, vec3(0.42, 0.47, 0.48), step(0.7, fract(id * 3.7))); float x = h.x - size.x * 0.5, sort_ = fract(id * 11.0);
            if (sort_ < 0.45) { if (h.y < 2.0 && abs(x) < size.x * 0.36) { vec2 b = vec2(h.x / 0.075, h.y / 0.38); c = fract(b.y) < 0.07 || fract(h.x / 0.9) < 0.03 ? vec3(0.62, 0.60, 0.56) : rnd(floor(b)) < 0.7 && fract(b.y) < 0.86 ? mix(vec3(0.16, 0.20, 0.27), vec3(0.62, 0.60, 0.55), rnd(floor(b) + 9.0)) : vec3(0.22); } }
            else if (sort_ < 0.75) { if (abs(h.y - 1.55) < 0.58 && abs(x) < 1.15) { c = vec3(0.80); if (abs(fract(h.y * 6.0 + 0.1 * sin(h.x * 9.0)) - 0.5) < 0.05 && rnd(floor(vec2(h.x * 2.0, h.y * 6.0)) + id) > 0.5) c = vec3(0.12, 0.2, 0.42); } }
            if (h.y < 2.08 && abs(h.x - size.x * 0.88) < 0.44) c = vec3(0.40, 0.31, 0.21);
          } else {
            vec2 b = vec2(h.x / 0.052, h.y / 0.34); float r = rnd(floor(b)); c = h.y > 2.45 ? wall : fract(b.y) < 0.07 || fract(h.x / 0.95) < 0.035 ? vec3(0.50, 0.37, 0.23) : r < 0.18 || fract(b.y) > 0.62 + 0.36 * fract(r * 17.0) ? vec3(0.07, 0.055, 0.045) : mix(mix(vec3(0.34, 0.11, 0.09), vec3(0.13, 0.19, 0.27), step(0.4, r)), vec3(0.52, 0.47, 0.37), step(0.72, r));
          }
          // What stands in the room, as flat rows one behind the other, the nearest first.
          for (int i = 0; i < 4; i++) {
            float fi = float(i), z = food ? 0.9 + 1.35 * fi : shop ? 1.7 + 1.9 * fi : gym ? 1.15 + 2.1 * fi : lobby ? 1.7 + 1.5 * fi : desk ? 1.0 + 1.7 * fi : 1.2 + 1.8 * fi, l = z * inv.z; if (l > t || z > deep - 0.6) break;
            vec2 g = q + d.xy * l; if (g.y > H) continue; float step_ = food ? 2.15 : shop ? 5.4 : gym ? (i == 0 ? 1.35 : 2.6) : lobby ? 3.4 : desk ? 2.2 : 2.8, n = floor(g.x / step_ + 0.41 * fi), r = rnd(vec2(n, fi + id * 13.0)), r2 = rnd(vec2(n + 0.5, fi + id * 29.0)), x = (fract(g.x / step_ + 0.41 * fi) - 0.5) * step_, y = g.y, glow = 0.0; vec3 o = vec3(-1.0);
            if (food) {
              float u = abs(abs(x) - 0.68); vec4 p = r > 0.62 ? somebody(vec2(x + 0.70 + 0.1 * (r2 - 0.5), y + 0.12 * (fract(r * 31.0) - 0.4)), r, 1.0) : vec4(0.0); if (p.w < 0.5 && r2 > 0.66) p = somebody(vec2(x - 0.72 + 0.1 * (r - 0.5), y + 0.12 * (fract(r2 * 31.0) - 0.4)), r2, 1.0); if (p.w > 0.5) o = p.rgb;
              else if (abs(y - 0.74) < 0.02 && abs(x) < 0.40) o = vec3(0.52, 0.39, 0.25); else if (y > 0.76 && y < 0.86 && abs(abs(x) - 0.19) < 0.07 && r > 0.45) o = vec3(0.80, 0.78, 0.74); else if (abs(x) < 0.026 && y < 0.74) o = vec3(0.04);
              else if (u < 0.20 && (abs(y - 0.45) < 0.022 || (y < 0.45 && u > 0.178))) o = vec3(0.10, 0.085, 0.07); else if (abs(abs(x) - 0.88) < 0.016 && y > 0.45 && y < 0.84) o = vec3(0.10, 0.085, 0.07);
              else if (i < 3 && abs(x) < 0.007 && y > 2.05) o = vec3(0.02); else if (i < 3 && length(vec2(x, (y - 1.98) * 1.15)) < 0.17) { o = mix(vec3(1.0, 0.86, 0.62), tint * 1.5, 0.35); glow = 0.75; }
            } else if (shop) {
              if (y < 1.52 && abs(x) < 2.05) { vec2 b = vec2(g.x / 0.13, y / 0.37), f = fract(b); float k = rnd(floor(b) + fi * 5.0); vec3 many = mix(mix(tint, vec3(0.62, 0.52, 0.20), step(0.35, k)), mix(vec3(0.62, 0.60, 0.56), vec3(0.22, 0.38, 0.20), step(0.82, k)), step(0.6, k)); o = f.y < 0.09 ? vec3(0.62) : abs(f.x - 0.5) < 0.42 && f.y < 0.55 + 0.4 * fract(k * 9.0) ? many : vec3(0.20); if (y > 1.44) o = vec3(0.7); }
              else if (abs(x) > 2.2 && r > 0.35) { vec4 p = somebody(vec2(abs(x) - 2.45, y), r, 0.0); if (p.w > 0.5) o = p.rgb; }
            } else if (gym) {
              if (i == 0) { // treadmills, their screens towards the window
                vec4 p = r > 0.62 ? somebody(vec2(x, y - 0.2), r2, 0.0) : vec4(0.0);
                if (abs(x) < 0.29 && y > 1.12 && y < 1.44) { o = vec3(0.05); if (abs(x) < 0.21 && abs(y - 1.29) < 0.10) { o = mix(vec3(0.20, 0.45, 0.60), tint, step(1.29, y)); glow = 0.35; } } else if (abs(abs(x) - 0.33) < 0.035 && y < 1.2) o = vec3(0.32, 0.33, 0.34); else if (y < 0.20 && abs(x) < 0.40) o = vec3(0.045); else if (p.w > 0.5) o = p.rgb;
              } else if (i == 1) { // racks with bars and plates
                if (abs(abs(x) - 0.62) < 0.045 && y < 2.25) o = tint * 0.7; else if (abs(y - 2.2) < 0.045 && abs(x) < 0.62) o = tint * 0.7; else if (abs(y - 1.36) < 0.017 && abs(x) < 1.08) o = vec3(0.55, 0.56, 0.57); else if (abs(abs(x) - 0.88) < 0.085 && abs(y - 1.36) < 0.225) o = r > 0.5 ? vec3(0.04) : tint * 0.6; else if (r2 > 0.5) { vec4 p = somebody(vec2(x, y), r2, 0.0); if (p.w > 0.5) o = p.rgb; }
              } else { // shelves of dumbbells and big balls
                float k = abs(fract(g.x / 0.34) - 0.5) * 0.34; if (abs(y - 0.42) < 0.02 || abs(y - 0.82) < 0.02) o = vec3(0.30); else if ((abs(y - 0.51) < 0.07 || abs(y - 0.91) < 0.07) && k > 0.05 && k < 0.13) o = vec3(0.035); else if (r > 0.7 && length(vec2(x, y - 1.24)) < 0.29) o = mix(tint, vec3(0.2, 0.3, 0.5), r2);
              }
            } else if (lobby) {
              if (i == 0) { float s = abs(x); if (r > 0.45) { if (y < 0.50 && s < 0.23) o = vec3(0.30, 0.295, 0.285); else if (y < 1.95 && y > 0.45) { float turn = atan(x, y - 0.6) * 13.0 + r * 9.0; if (length(vec2(x * 1.35, y - 1.20)) < 0.58 + 0.16 * sin(turn)) { float leaf = turn / 6.2832 + 0.25, rib = abs(fract(leaf) - 0.5); o = vec3(0.055, 0.105, 0.045) * (0.65 + 0.75 * rnd(vec2(floor(leaf), n + 2.0))) * (1.25 - 1.1 * rib) * (rib < 0.05 ? 1.35 : 1.0); } } } }
              else if (i == 1) { if (r > 0.3 && y < 0.78 && y > 0.10 && abs(x) < 1.0) o = mix(tint, vec3(0.16, 0.22, 0.26), step(0.5, r2)) * (y > 0.42 || abs(x) > 0.86 ? 0.85 : 1.15); else if (r > 0.6) { vec4 p = somebody(vec2(x - 0.3, y), r2, 1.0); if (p.w > 0.5) o = p.rgb; } }
              else if (r > 0.4) { vec4 p = somebody(vec2(x, y), r2, 0.0); if (p.w > 0.5) o = p.rgb; }
              if (o.x < 0.0 && i < 2 && H > 2.9) { if (length(vec2(x * 1.0, (y - H + 0.72) * 1.4)) < 0.21) { o = vec3(1.0, 0.90, 0.72); glow = 0.7; } else if (abs(x) < 0.006 && y > H - 0.7) o = vec3(0.03); }
            } else if (desk) {
              vec4 p = r > 0.62 ? somebody(vec2(x + 0.12, y), r2, 1.0) : vec4(0.0);
              if (abs(y - 0.73) < 0.02 && abs(x) < 0.82) o = vec3(0.60, 0.58, 0.54); else if (abs(abs(x) - 0.76) < 0.022 && y < 0.73) o = vec3(0.35); else if (abs(y - 1.04) < 0.19 && abs(x - 0.1) < 0.31) { o = vec3(0.03); if (abs(y - 1.04) < 0.17 && abs(x - 0.1) < 0.29 && r2 > 0.4) { o = mix(vec3(0.30, 0.42, 0.50), vec3(0.62, 0.64, 0.64), rnd(floor(g * 11.0))); glow = 0.22; } } else if (abs(x - 0.1) < 0.03 && y > 0.75 && y < 0.88) o = vec3(0.04);
              else if (p.w > 0.5) o = p.rgb; else if (y > 0.42 && y < 1.02 && abs(x + 0.12) < 0.22) o = vec3(0.09, 0.10, 0.115);
            } else {
              vec4 p = r > 0.4 ? somebody(vec2(x + 0.75, y), r, 1.0) : vec4(0.0); if (p.w < 0.5 && r2 > 0.55) p = somebody(vec2(x - 0.55, y), r2, 1.0);
              if (abs(y - 0.74) < 0.025) o = vec3(0.46, 0.33, 0.20); else if (abs(abs(x) - 1.3) < 0.03 && y < 0.74) o = vec3(0.09); else if (abs(y - 1.17) < 0.05 && abs(x) < 0.26) { o = vec3(1.0, 0.86, 0.58); glow = 0.6; } else if (abs(x) < 0.012 && y > 0.74 && y < 1.17) o = vec3(0.35, 0.28, 0.12); else if (p.w > 0.5) o = p.rgb; else if (abs(y - 0.87) < 0.10 && abs(x + 0.35) < 0.16 && r > 0.4) o = vec3(0.42, 0.44, 0.45);
            }
            if (o.x >= 0.0) { c = o; h.z = z; lamp = glow; break; }
          }
          return vec4(c * (0.42 + 0.62 * exp(-h.z * 0.20)), lamp);
        }
        /** The office behind a pane of a glazed front, several bays wide, so that no wall ends behind every pane; q metres in the bay. In lit, how brightly its lamps burn after dark. */
        vec4 office(vec2 cell, vec2 q, vec3 d, vec3 tint, float fw, out float lit) {
          float n = max(1.0, floor(6.2 / vWall.z + 0.5)), k = floor(cell.x / n), way = rnd(vec2(k, cell.y) + vStyle.z * 57.0); lit = step(0.62, way) * (0.45 + 0.55 * fract(way * 23.0)) + 0.03;
          vec4 r = venue(vec2(q.x + (cell.x - k * n) * vWall.z, q.y), d, vec2(n * vWall.z, vWall.w), way, 9, tint); r.w *= step(0.2, lit); return mix(r, vec4(vec3(0.27, 0.26, 0.24), 0.05 * step(0.2, lit)), smoothstep(0.05, 0.22, fw));
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 c = diffuseColor.rgb;
          int kind = int(vStyle.x + 0.5), code = int(vStyle.y + 0.5), tex = code % 16, era = (code / 16) % 4, part = code / 64; gAge = era == 3 ? 0.35 : era == 2 ? 0.7 : 1.0; gFlake = kind == 1 || kind == 2 || part == 2 ? 1.0 : 0.0; // 2 marks bare walls of ordinary houses; those modelled by hand are kept in better repair
          vec2 p = vWall.xy; vec2 px = dFdx(p), py = dFdy(p); float fw = max(fwidth(p.x), fwidth(p.y));
          vec3 eye = normalize(vW - cameraPosition), N = normalize(vWn); bool under = dot(N, eye) > 0.0 && (kind == 5 || kind == 9); if (dot(N, eye) > 0.0) N = -N;
          float away = length(vW - cameraPosition);
          // Directions along and up the surface, from how the texture lies on it.
          vec3 e1 = dFdx(vW), e2 = dFdy(vW), r1 = cross(e2, N), r2 = cross(N, e1), T = normalize(r1 * px.x + r2 * py.x + vec3(1e-9)), B = normalize(r1 * px.y + r2 * py.y + vec3(1e-9));
          // Worked out from neighbouring points they tremble, and rooms seen aslant get teeth. A wall that stands upright gives them exactly.
          if (abs(N.y) < 0.01 && abs(B.y) > 0.98) { vec3 flat_ = normalize(vec3(-N.z, 0.0, N.x)); T = dot(flat_, T) < 0.0 ? -flat_ : flat_; B = vec3(0.0, sign(B.y), 0.0); }
          vec3 sun = vec3(dot(uSun, T), dot(uSun, B), dot(uSun, N)), e = vec3(dot(eye, T), dot(eye, B), max(-dot(eye, N), 0.02));
          gGlass = 0.0; gGlow = vec3(0.0); gTilt = vec2(0.0);

          // The opening is worked out first: nothing below it needs relief.
          bool windows = vWall.z > 0.0 && kind >= 1 && kind <= 3 && p.y > 0.0;
          int layer = kind == 4 ? ${LAYER.felt} : kind == 5 ? ${LAYER.tiles} : kind == 9 ? ${LAYER.seam} : tex == 1 || tex == 9 ? ${LAYER.brick} : tex == 3 ? ${LAYER.boards} : tex == 4 ? ${LAYER.seam} : tex == 5 ? ${LAYER.render} : tex == 6 ? ${LAYER.pebble} : tex == 7 ? ${LAYER.rock} : ${LAYER.smooth};
          if (under) { layer = ${LAYER.boards}; c = vec3(0.30, 0.215, 0.14); } // roofs are boarded below
          bool plinth = p.y < 0.0 && kind < 4; if (plinth) layer = tex == 5 || tex == 1 || tex == 9 ? ${LAYER.render} : ${LAYER.smooth};
          bool bare = kind == 7 || kind == 8 || kind == 10 || (kind == 6 && tex == 8); vec4 big = texture2D(uNoise, p * 0.021 + vStyle.z), fine = texture2D(uNoise, p * 0.43);
          Surf s; s.lit = 1.0; s.open = 1.0; s.normal = vec3(0.0, 0.0, 1.0); s.rough = 0.45; s.height = 0.5;
          if (!bare) {
            bool laid = layer == ${LAYER.brick} || layer == ${LAYER.tiles} || layer == ${LAYER.boards} || layer == ${LAYER.seam};
            s = readSurface(layer, p + vStyle.z * (laid ? vec2(0.0) : vec2(7.0, 3.0)), px, py, e, sun, away, vec2(laid ? -1.0 : texture2D(uNoise, p * 0.03 + vStyle.z * 3.0).r));
            if (layer == ${LAYER.brick}) {
              // Every brick has its own shade from the kiln, so that the texture never shows where it starts again.
              vec2 b = (p + s.shift) / vec2(0.27, 0.085); b.x += 0.5 * mod(floor(b.y), 2.0); b = floor(b); float k = rnd(mod(b, 733.0) + 11.0), batch = texture2D(uNoise, b * vec2(0.011, 0.0035) + vStyle.z).r - 0.5;
              s.colour *= mix(vec3(1.0), (0.84 + 0.30 * k + 0.35 * batch) * mix(vec3(1.0), k > 0.5 ? vec3(1.06, 0.99, 0.92) : vec3(0.95, 1.0, 1.05), 0.8 * rnd(b.yx + 3.0)), smoothstep(0.34, 0.50, s.height) * (1.0 - smoothstep(0.02, 0.075, fw)));
            }
            // From afar single bricks melt into one tone; without this the pattern shows as blotches that repeat.
            if (layer == ${LAYER.brick}) { float far_ = 0.72 * smoothstep(0.012, 0.060, fw); vec3 mean = textureLod(uColour, vec3(p / 2.1, float(layer)), 7.0).rgb; s.colour = mix(s.colour, mean * mean * 0.94, far_); s.height = mix(s.height, 0.62, far_); s.normal = normalize(mix(s.normal, vec3(0.0, 0.0, 1.0), far_)); }
            if (plinth) c = mix(vec3(0.27, 0.262, 0.25), c, 0.22) * s.colour * 2.0;
            else if (tex == 9) { c *= mix(0.97, 1.0, smoothstep(0.30, 0.50, s.height)) * (0.97 + 0.05 * fine.r); s.open = mix(s.open, 1.0, 0.7); s.normal = normalize(vec3(s.normal.xy * 0.7, s.normal.z)); } // painted over, joints and all: only light from the side shows them
            else if (layer == ${LAYER.brick}) c = mix(s.colour * 0.92, c * s.colour * 2.1, smoothstep(0.34, 0.50, s.height));
            else if (layer == ${LAYER.rock}) c = s.colour * (vStyle.z > 1.0 ? c * 4.0 : vec3(1.05)); // stones with a colour of their own have a seed above 1
            else c *= s.colour * 2.0;
          }
          gRough = s.rough; gLit = s.lit; gOpen = mix(1.0, s.open, 0.85); vec3 n = s.normal;
          if (kind == 4) c *= mix(1.0, 0.84, smoothstep(0.42, 0.72, big.g * 0.55 + fine.g * 0.45)) * (0.86 + 0.28 * big.r);
          else if (kind == 6) { gRough = tex == 4 ? 0.45 : 0.85; if (tex < 8) {
              // Balconies and other parts: water marks from the top edge, rust and grime along the bottom.
              gAge *= 0.5; weather(c, n, gRough, p + vec2(0.0, 3.0), N, fract(vStyle.z * 3.0) * 0.8, away, 0.35); vec4 m = texture2D(uNoise, vW.xz * 0.9 + vStyle.z);
              c *= 1.0 - 0.10 * smoothstep(0.46, 0.70, texture2D(uNoise, vec2(p.x * 0.34 + vStyle.z * 9.0, p.y * 0.05)).g) * smoothstep(0.3, 0.7, m.r + 0.1); if (N.y < -0.5) c = mix(c * 0.8, vec3(0.13, 0.12, 0.10), 0.5 * smoothstep(0.4, 0.65, m.g));
              c = mix(c, vec3(0.20, 0.095, 0.045), 0.16 * smoothstep(0.70, 0.78, texture2D(uNoise, vec2(p.x * 0.6, p.y * 0.05) + vStyle.z).g)); } if (tex == 8) {
              // Glazing in panes, with the pale balcony behind it.
              float joint = smoothstep(0.012 + fw, 0.006, abs(fract(p.x / 0.8) - 0.5) * 0.8) * clamp(1.0 - fw * 8.0, 0.0, 1.0), depth = 0.35 + 0.65 * fract(sin(floor(p.x / 0.8) * 7.1 + vStyle.z * 60.0) * 43.0);
              gGlass = 0.9 * (1.0 - joint); gGlow = c * (1.0 - joint) * mix(0.10, 0.34, depth) * (0.6 + 0.4 * clamp(p.y, 0.0, 1.5)) * vec3(0.95, 1.0, 1.02) * clamp(1.0 - emissive.r, 0.03, 1.0); c *= 0.10; gRough = 0.05;
              // After dark a few have a lamp on, brightest low down where the room behind lights them.
              float lit_ = fract(vStyle.z * 91.7); gGlow += (1.0 - joint) * vec3(1.0, 0.62, 0.30) * emissive.r * step(0.80, lit_) * (0.06 + 0.13 * fract(lit_ * 37.0)) * (0.6 + 0.4 * depth);
            } }
          else if (kind == 7) { c *= 0.88 + 0.16 * fine.r; gRough = 0.42; if (tex == 1) { gGlow = vec3(1.0, 0.72, 0.42) * emissive.r * 2.2; gRough = 0.3; } }
          else if (kind == 10) {
            // Unpainted timber turned grey: long grain, drying cracks, knots, silver where the rain reaches and brown where it does not.
            vec2 o = p + vStyle.z * vec2(37.0, 11.0); float g1 = texture2D(uNoise, o * vec2(7.0, 0.20)).r, g2 = texture2D(uNoise, o * vec2(23.0, 0.55) + 0.3).g, slow = texture2D(uNoise, o * vec2(1.3, 0.16) + 0.7).b;
            float split = 1.0 - smoothstep(0.0, 0.035 + fw * 2.0, abs(texture2D(uNoise, o * vec2(3.1, 0.07) + 0.5).g - 0.5)), some = smoothstep(0.52, 0.62, texture2D(uNoise, o * vec2(1.7, 0.45) + 0.2).r), near = clamp(1.0 - fw * 60.0, 0.0, 1.0);
            vec2 cell = floor(o / vec2(0.16, 0.62)), k = (fract(o / vec2(0.16, 0.62)) - 0.25 - 0.5 * vec2(rnd(cell), rnd(cell + 3.7))) * vec2(0.16, 0.62); float knot = (tex == 1 ? 0.0 : 1.0) * step(0.55, rnd(cell + 8.1)) * smoothstep(0.016, 0.007, length(k * vec2(1.0, 0.6)));
            if (tex == 1) { g1 = mix(0.62, g1, 0.38); g2 = mix(0.62, g2, 0.38); some *= 0.15; } // knot-free boards, laid lately
            c *= 0.62 + 0.46 * g1 + 0.30 * g2; c = mix(c, c * vec3(1.03, 0.97, 0.89), smoothstep(0.45, 0.62, slow)); c *= 1.0 - 0.42 * split * some * mix(0.5, 1.0, near); c = mix(c, vec3(0.085, 0.062, 0.045), 0.7 * knot);
            c = mix(c, c * vec3(0.66, 0.56, 0.44), smoothstep(-0.2, -0.8, N.y)); n.x += near * ((g1 - 0.5) * 0.9 + (g2 - 0.5) * 0.7); gRough = 0.92; gOpen *= 1.0 - 0.4 * split * some;
          }
          else if (kind == 8 && (tex == 1 || tex == 2)) {
            vec4 inside = tex == 1 ? hall(p, e, vWall.zw) : gallery(p, e, vWall.zw, vStyle.z);
            gGlow = inside.rgb * (vec3(0.075, 0.082, 0.086) * (tex == 2 ? 2.0 : 1.0) * clamp(1.18 - emissive.r, 0.05, 1.0) + vec3(1.0, 0.70, 0.42) * emissive.r * (tex == 2 ? 0.30 : 0.42)) + inside.w * vec3(1.0, 0.42, 0.14) * (0.16 + 0.9 * emissive.r);
            c = vec3(0.010); gGlass = 1.0; gRough = 0.6; gTilt = (vec2(rnd(floor(p.xx / 1.1) + 1.7), rnd(floor(p.xx / 1.1) + 9.2)) - 0.5) * 0.012;
          }
          else if (kind == 8 && tex == 3) {
            // Coated glass of an office tower, tinted by the colour of the wall: the edge of each floor behind a dark band, blinds let down here and there, rooms lit a few bays at a time.
            vec2 cell = floor(p / vWall.zw), q = p - cell * vWall.zw, a = min(q, vWall.zw - q); float id = rnd(cell + vStyle.z * 91.0), far = clamp(1.6 - fw * 9.0, 0.0, 1.0), post = (1.0 - smoothstep(0.026, 0.026 + fw, a.x)) * mix(0.35, 1.0, far), rail = 1.0 - smoothstep(0.03, 0.03 + fw, a.y), f = max(post, rail);
            float slab = 1.0 - smoothstep(0.21, 0.21 + fw / vWall.w, abs(q.y / vWall.w - 0.02)) + smoothstep(0.93 - fw / vWall.w, 0.93, q.y / vWall.w); slab = clamp(slab, 0.0, 1.0);
            float drop = step(0.62, fract(id * 31.0)) * (0.25 + 0.75 * fract(id * 71.0)), blind = drop > 0.0 ? smoothstep(-fw, fw, q.y / vWall.w - (1.0 - 0.8 * drop)) : 0.0; float on; vec3 tint = c; vec4 inside = office(cell, q, e, tint, fw, on); inside = mix(inside, vec4(0.52, 0.52, 0.50, 0.0), blind * 0.8);
            float day = clamp(1.18 - emissive.r, 0.05, 1.0);
            gGlow = (1.0 - f) * (mix(inside.rgb * (0.10 + 0.55 * inside.w), vec3(0.030), slab) * (0.35 + 1.3 * tint) * day + (1.0 - slab) * inside.rgb * (vec3(1.0, 0.80, 0.56) * 0.46 * on + 0.9 * inside.w) * emissive.r);
            gTint = 0.05 + 0.40 * tint; c = mix(vec3(0.012), vec3(0.34) * (0.6 + 0.8 * tint), f); gGlass = 1.0 - f; gRough = 0.5; gTilt = (vec2(rnd(cell + 1.7), rnd(cell + 9.2)) - 0.5) * 0.012;
          }
          else if (kind == 8 && tex >= 4) {
            // Clear glass with a furnished room behind it. Lamps are on by day too, so that one sees in; after dark offices are lit here and there, and whatever is open to people all along.
            bool desk = tex == 9; vec3 tint = c; float id = fract(vStyle.z * 7.31), night = emissive.r, on = 1.0, f = 0.0; vec4 inside = venue(p, e, vWall.zw, id, tex, tint); vec2 cell = vec2(floor(p.x / 1.35), 1.0);
            // From afar the furniture melts into one tone.
            inside = mix(inside, vec4(vec3(0.27, 0.26, 0.24), 0.05), smoothstep(0.05, 0.22, fw));
            if (desk) {
              float n = max(1.0, floor(vWall.z / 6.6)), k = min(floor(p.x / (vWall.z / n)), n - 1.0), way = rnd(vec2(k, vStyle.z * 57.0)); on = step(0.62, way) * (0.45 + 0.55 * fract(way * 23.0)) + 0.035;
              float gap = vWall.z / max(1.0, floor(vWall.z / 1.35 + 0.5)), x = p.x - gap * floor(p.x / gap); x = min(x, gap - x); f = 1.0 - smoothstep(0.028, 0.028 + fw, x); cell.x = floor(p.x / gap); float b = rnd(cell + vStyle.z * 91.0), low = vWall.w - 0.55 - 1.5 * fract(b * 71.0);
              if (b > 0.66 && p.y > low) inside = vec4(vec3(0.56, 0.555, 0.53) * (0.82 + 0.18 * smoothstep(0.2, 0.5, fract(p.y * 20.0))), 0.0);
            }
            float day = clamp(1.15 - night, 0.0, 1.0); inside.w *= day > 0.0 ? mix(on > 0.3 ? 1.0 : 0.0, 1.0, desk ? 0.35 * day : 1.0) : 1.0;
            gGlow = (1.0 - f) * (inside.rgb * (vec3(0.300, 0.298, 0.290) * day + vec3(1.0, 0.76, 0.50) * night * 0.34 * on) + inside.w * inside.rgb * (1.1 * day + 0.9 * night));
            gTint = vec3(0.055); c = mix(vec3(0.010), vec3(0.05, 0.052, 0.055), f); gGlass = 1.0 - f; gRough = 0.5; gTilt = (vec2(rnd(cell + 1.7), rnd(cell + 9.2)) - 0.5) * 0.010;
          }
          else if (kind == 8) {
            // A wall of glass between slender posts. Room for one storey behind each row of panes.
            vec2 cell = floor(p / vWall.zw), q = p - cell * vWall.zw, a = min(q, vWall.zw - q); float id = rnd(cell + vStyle.z * 91.0), post = 1.0 - smoothstep(0.045, 0.045 + fw, a.x), rail = 1.0 - smoothstep(0.035, 0.035 + fw, a.y), f = max(post, rail);
            float on; vec4 inside = office(cell, q, e, c, fw, on); // Lamps are switched on room by room; most offices are dark at night, with a little light from the corridor.
            gGlow = (1.0 - f) * inside.rgb * (vec3(0.07, 0.085, 0.10) * (1.0 + 5.0 * inside.w) * clamp(1.18 - emissive.r, 0.05, 1.0) + (vec3(1.0, 0.72, 0.44) * 0.50 * on + 0.9 * inside.w) * emissive.r);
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
            if (tex == 10) {
              // Bare concrete: the boards it was cast in, water that has run down from the edge above, lime washed out in pale runs and patches.
              vec2 o = p + vStyle.z * vec2(37.0, 11.0); float board = floor(o.x / 0.145), at = abs(fract(o.x / 0.145) - 0.5) * 0.145, fade_ = clamp(1.0 - fw * 9.0, 0.0, 1.0), bn = texture2D(uNoise, vec2(board * 0.173, o.y * 0.09)).g;
              c *= mix(1.0, 0.975 + 0.05 * rnd(vec2(board, 5.0)) + 0.05 * (bn - 0.5), fade_); c *= 1.0 - 0.10 * smoothstep(0.066, 0.0715, at) * fade_ * smoothstep(0.35, 0.6, bn);
              float patchy = texture2D(uNoise, o * 0.083 + 0.2).r * 0.6 + texture2D(uNoise, o * 0.31).g * 0.4; c *= mix(vec3(0.86, 0.845, 0.82), vec3(1.09, 1.08, 1.07), smoothstep(0.36, 0.62, patchy));
              if (abs(N.y) < 0.6 && vWall.w > 0.8) {
                float down = max(vWall.w - p.y, 0.0), tall = clamp(vWall.w / 5.0, 0.25, 1.0), wet = drips(o.x * 0.42, down, 0.21 + vStyle.z, 5.0 * tall) * smoothstep(0.47, 0.60, texture2D(uNoise, vec2(o.x * 0.083, 0.3)).g), wide = smoothstep(0.42, 0.62, texture2D(uNoise, vec2(o.x * 0.13, 0.7)).r) * exp(-down * 0.55);
                c = mix(c, c * vec3(0.46, 0.44, 0.41), 0.75 * wet); c = mix(c, c * vec3(0.62, 0.60, 0.57), 0.5 * tall * wide * smoothstep(0.0, 0.05, down));
                c = mix(c, c * 1.22, 0.45 * drips(o.x * 0.5 + 5.3, max(down - 0.8, 0.0), 0.63 + vStyle.z, 2.6) * (1.0 - wet));
              } else if (N.y < -0.4) {
                // Below: damp has come through and spread along the boards.
                float damp = smoothstep(0.50, 0.66, texture2D(uNoise, o * vec2(0.42, 0.10)).g * 0.6 + texture2D(uNoise, o * vec2(1.7, 0.21) + 0.4).b * 0.4); c = mix(c, c * vec3(0.55, 0.47, 0.38), 0.7 * damp);
              }
            }
            // Rain streaks from above, splashed dirt from below, soot under the eaves.
            weather(c, n, gRough, p, N, vStyle.z, away, tex == 1 || tex == 7 ? 0.0 : tex == 3 || tex == 4 ? 0.45 : 1.0);
            if (plinth) {
              c *= mix(vec3(1.0), vec3(0.66, 0.68, 0.56), smoothstep(0.45, 0.7, fine.r * 0.5 + big.g * 0.5) * 0.6);
              if (vWall.z > 0.0) {
                // Low cellar windows, every other bay, behind a grille.
                float bay_ = floor(p.x / vWall.z); vec2 q = vec2(p.x - (bay_ + 0.5) * vWall.z, p.y + 0.42), h = vec2(0.36, 0.17); float some = step(0.5, rnd(vec2(bay_, 3.0) + vStyle.z)), open = some * rect(q, vec2(0.0), h), pane = some * rect(q + e.xy / e.z * 0.10, vec2(0.0), h - 0.035);
                float bars = smoothstep(0.012 + fw, 0.008, abs(fract(q.x / 0.12) - 0.5) * 0.12) * clamp(1.0 - fw * 12.0, 0.0, 1.0);
                c = mix(c, mix(vec3(0.20, 0.195, 0.18), vec3(0.02), pane), open); c = mix(c, vec3(0.07), open * bars); gGlass = open * pane * (1.0 - bars) * 0.8; gOpen *= 1.0 - 0.45 * open; gRough = mix(gRough, 0.6, open); n = mix(n, vec3(0.0, 0.0, 1.0), open);
              }
            }
          }

          if (windows) {
            vec2 cell = floor(p / vWall.zw), q = p - cell * vWall.zw;
            float house = floor(vStyle.z * 97.0), id = rnd(cell + house), way = fract(vStyle.z * 53.0);
            bool out_ = part == 1 && cell.y > 0.5, shop = kind == 2 && cell.y < 0.5;
            // Small panes before the war, wide bands in the sixties, tall single panes today.
            float some = rnd(vec2(cell.x, house)), most = vWall.z * 0.5 - (era == 2 ? 0.25 : 0.42);
            float wide = kind == 2 ? vWall.z * 0.5 - (era < 2 ? 0.45 : way < 0.5 && !shop ? 0.03 : 0.20) : min(most, era == 0 ? (some < 0.3 ? 0.90 : 0.58) : era == 1 ? (some < 0.4 ? 1.05 : 0.72) : era == 2 ? (some < 0.6 ? 1.6 : 0.8) : (some < 0.45 ? 1.15 : 0.62));
            float tall = kind == 2 ? vWall.w * (era == 0 ? 0.31 : 0.27) : era == 0 ? 0.76 : era == 1 ? 0.70 : era == 2 ? 0.66 : 0.92;
            vec2 mid = vec2(vWall.z * 0.5, kind == 2 ? vWall.w * 0.55 : era == 3 ? 0.55 + tall : 0.95 + tall);
            if (shop) { tall = vWall.w * 0.40; mid.y = tall + 0.15; }
            vec2 h = vec2(wide, tall);
            // Behind a balcony the window has a door beside it, down to the floor.
            float ledge = mid.y - tall, leaf = 0.0; if (out_) { float head = mid.y + tall; h = vec2(min(vWall.z * 0.5 - 0.2, wide + 0.45), head * 0.5 - 0.02); mid.y = head * 0.5 + 0.02; leaf = mid.x - h.x + 0.90; }
            vec3 wn = normalize(vWn), along = vec3(-wn.z, 0.0, wn.x), d = vec3(dot(eye, along), eye.y, max(-dot(eye, wn), 0.02)), sd = vec3(dot(uSun, along), uSun.y, dot(uSun, wn));
            float open = rect(q, mid, h) * (out_ ? 1.0 - rect(q, vec2(mid.x + h.x + 5.0 - (mid.x + h.x - leaf), ledge * 0.5 - 2.0), vec2(5.0, ledge * 0.5 + 2.0)) : 1.0), deep = kind == 2 ? 0.12 : tex == 3 ? 0.07 : 0.19;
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
              float bar = kind == 1 ? 0.082 : 0.060, edge = min(h.x - w.x, h.y - w.y), near = 1.0 - rect(g, mid, h - bar), px_ = g.x - mid.x, off, half_ = 0.034;
              if (kind == 1) { off = era == 3 && h.x <= 0.9 ? 9.0 : px_ + (era > 0 ? h.x * 0.42 : 0.0); if (era == 2 && h.x > 1.2 && abs(px_ - h.x * 0.42) < abs(off)) off = px_ - h.x * 0.42; if (out_) { off = g.x - leaf; half_ = 0.075; } }
              else if (era < 2 && !shop) off = (fract(px_ / (h.x * 0.5) + 0.5) - 0.5) * h.x * 0.5; else { off = (fract(px_ / (h.x * 0.6667) + 0.5) - 0.5) * h.x * 0.6667; half_ = 0.026; }
              float post = 1.0 - smoothstep(half_, half_ + fw, abs(off)), up = kind == 1 && era == 0 && !out_ ? g.y - mid.y - tall * 0.42 : kind == 2 && era < 2 && !shop ? (fract((g.y - mid.y) / (h.y * 0.6667)) - 0.5) * h.y * 0.6667 : 9.0, cross_ = 1.0 - smoothstep(0.022, 0.022 + fw, abs(up));
              float frame = max(near, max(post, cross_));
              vec3 frameC = kind == 2 ? vec3(0.055, 0.06, 0.065) : era == 3 ? vec3(0.06, 0.063, 0.068) : way < (era == 2 ? 0.25 : 0.62) ? vec3(0.64, 0.63, 0.60) : way < 0.8 ? vec3(0.21, 0.12, 0.065) : vec3(0.10, 0.075, 0.06);
              // The sash sits inside the frame with a dark gap between them, and its inner edge slopes to the glass.
              float sharp = clamp(1.0 - fw * 45.0, 0.0, 1.0), bevel = 0.016; frameC *= 1.0 - 0.55 * sharp * near * smoothstep(0.0055 + fw * 0.5, 0.002, abs(edge - 0.040));
              vec2 lean = vec2(0.0); if (near > 0.5) lean = smoothstep(bar - bevel, bar - bevel * 0.6, edge) * (h.x - w.x < h.y - w.y ? vec2(-sign(px_), 0.0) : vec2(0.0, -sign(g.y - mid.y))); else if (post > 0.5) lean = vec2(sign(off) * smoothstep(half_ - bevel, half_ - bevel * 0.6, abs(off)), 0.0); else if (cross_ > 0.5) lean = vec2(0.0, sign(up) * smoothstep(0.008, 0.012, abs(up)));
              turned = normalize(wn + (along * lean.x + vec3(0.0, lean.y, 0.0)) * 0.8 * sharp);
              float rim = min(edge - bar, min(abs(off) - half_, abs(up) - 0.022));
              glass = 1.0 - frame; lit = sunIn(g, mid, h, sd, deep);
              vec3 inside; float tube = 0.0, pool = 1.0; if (kind == 2) { vec4 r = venue(g, d, vWall.zw, id, 9, diffuseColor.rgb); r = mix(r, vec4(0.27, 0.26, 0.24, 0.05), smoothstep(0.05, 0.22, fw)); inside = r.rgb; tube = r.w; } else inside = room(g, d, vWall.zw, id, pool);
              // Curtains and blinds hang just behind some panes, and the sun falls on them.
              float drawn = step(0.42, id) * step(abs(1.0 - abs(g.x - mid.x) / h.x), 0.16 + 0.42 * fract(id * 31.0)), blind = step(0.86, id) * step(mid.y + h.y * (1.0 - 2.0 * fract(id * 57.0)), g.y);
              vec3 cloth = mix(vec3(0.66, 0.64, 0.60), vec3(0.50, 0.42, 0.34), step(0.6, fract(id * 41.0))) * (0.62 + 0.38 * sin(g.x * 62.0 + 3.0 * sin(g.y * 1.5)));
              if (kind == 2) { drawn = 0.0; blind = shop ? 0.0 : step(0.50, id) * step(mid.y + h.y * (1.0 - 1.6 * fract(id * 57.0)), g.y); }
              // Thin nets hang in many homes: the room is only a shadow behind them.
              float net = kind == 1 && drawn < 0.5 && fract(id * 67.0) < 0.34 ? 0.62 : 0.0; vec3 thin = vec3(0.60, 0.60, 0.58) * (0.80 + 0.20 * sin(g.x * 88.0 + 2.0 * sin(g.y * 0.9 + id * 9.0)) * sharp);
              float hung = max(max(drawn, 0.0), blind); tube *= 1.0 - blind;
              inside = mix(inside, thin, net); hung = max(hung, net); inside = mix(inside, cloth, max(drawn, 0.0)); inside = mix(inside, vec3(0.62) * (0.70 + 0.30 * smoothstep(0.1, 0.5, fract(g.y * 22.0))), blind);
              // Pot plants on some sills.
              vec2 pot = g - vec2(mid.x + (fract(id * 77.0) - 0.5) * h.x, mid.y - h.y + 0.05); float leafy = step(0.55, fract(id * 91.0)) * float(kind == 1 && !out_);
              // A round bush, a trailing one, or a few tall blades; the outline is ragged, never a star.
              float sort = fract(id * 53.0), ragged = texture2D(uNoise, pot * 1.9 + id * 7.0).g + 0.6 * texture2D(uNoise, pot * 5.3 + id * 3.0).b - 0.8;
              float bushy = length((pot - vec2(0.0, 0.10 + 0.13 * sort)) * vec2(1.0, 0.95 - 0.35 * sort)) - 0.075 - 0.07 * sort + 0.16 * ragged, blades = max(abs(fract(pot.x * 24.0 + pot.y * (1.5 - 3.0 * step(0.0, pot.x)) * abs(pot.x) * 30.0) - 0.5) - 0.34 + pot.y * 0.55, max(abs(pot.x) - 0.075, max(0.08 - pot.y, pot.y - 0.40)));
              float leaves = leafy * step(sort > 0.75 ? blades : bushy, 0.0), clay = leafy * step(abs(pot.x), 0.065 + 0.15 * pot.y) * step(0.0, pot.y) * step(pot.y, 0.12);
              inside = mix(inside, mix(vec3(0.035, 0.060, 0.028), vec3(0.085, 0.115, 0.050), clamp(0.5 + ragged * 2.0, 0.0, 1.0)), leaves); inside = mix(inside, vec3(0.36, 0.18, 0.10), clay); hung = max(hung, max(leaves, clay));
              float lamp = step(0.55, fract(id * 13.7));
              gGlow = glass * open * inside * ((vec3(0.105, 0.12, 0.135) + hung * vec3(0.075, 0.085, 0.095)) * clamp(1.18 - emissive.r, 0.05, 1.0) + hung * lit * max(sd.z, 0.0) * 0.55 * clamp(1.15 - emissive.r, 0.0, 1.0) + (kind == 2 ? vec3(1.0, 0.76, 0.50) * 0.62 + tube : mix(vec3(1.0, 0.60, 0.29), vec3(1.0, 0.75, 0.48), fract(id * 19.0)) * mix(0.55, 1.45, fract(id * 29.0)) * mix(pool, 1.0, hung)) * lamp * emissive.r + (kind == 1 ? step(0.93, fract(id * 83.0)) * (1.0 - lamp) * emissive.r * vec3(0.055, 0.085, 0.145) : vec3(0.0)));
              gGlow *= (1.0 - 0.4 * smoothstep(0.32, 0.0, mid.y + h.y - g.y)) * (0.55 + 0.45 * smoothstep(0.0, 0.05, rim));
              // Glass bends in long waves only: with the noise's finer grain whatever a pane mirrors had torn edges.
              gTilt = (vec2(rnd(cell + 1.7), rnd(cell + 9.2)) - 0.5) * 0.035 + (textureGrad(uNoise, g * 0.12 + id, vec2(0.05, 0.0), vec2(0.0, 0.05)).rg - 0.5) * 0.02;
              seen = mix(vec3(0.012), frameC, frame);
              // Frames are thinner than the opening is deep, so their edges catch the light.
              gOpen = mix(gOpen, 0.72, open);
            }
            // Sheet metal sill sticking out below, with its shadow and the marks of run-off under it.
            float sills = float((kind == 1 || (kind == 2 && !shop)) && !out_), sill = sills * rect(q, vec2(mid.x, mid.y - h.y - 0.025), vec2(h.x + 0.06, 0.028));
            if (sd.z > 0.0) gLit *= 1.0 - sills * rect(q, vec2(mid.x - sd.x / sd.z * 0.05, mid.y - h.y - 0.05 - sd.y / sd.z * 0.03), vec2(h.x + 0.06, sd.y / sd.z * 0.03 + 0.012));
            if (tex == 1 && era < 3) {
              // A course of bricks on end carries the wall over the opening.
              vec2 o = q - vec2(mid.x, mid.y + h.y + 0.135); float k = o.x / 0.085, over = rect(q, vec2(mid.x, mid.y + h.y + 0.135), vec2(h.x, 0.135)) * (1.0 - smoothstep(0.012, 0.045, fw)), gap = smoothstep(0.0355 - fw * 0.5, 0.0375 + fw * 0.5, abs(fract(k) - 0.5) * 0.085) * clamp(1.3 - fw * 50.0, 0.0, 1.0);
              vec3 stood = diffuseColor.rgb * (0.84 + 0.32 * (rnd(vec2(floor(k), cell.x + cell.y * 7.0)) - 0.5) * clamp(1.4 - fw * 35.0, 0.0, 1.0)) * (0.86 + 0.28 * fine.b); c = mix(c, mix(stood, vec3(0.30, 0.29, 0.27), gap), over); n = mix(n, vec3(0.0, 0.0, 1.0), over);
            }
            // Water runs off the ends of the sill most of all, and off the head of the opening.
            float below = mid.y - h.y - 0.05 - q.y, beside = abs(q.x - mid.x) - h.x; if (sills > 0.5 && below > 0.0) c *= mix(vec3(1.0), vec3(0.50, 0.48, 0.44), smoothstep(0.10, 0.02, beside) * min(1.0, drips(p.x, below, vStyle.z + cell.y * 0.13, 0.55) * 0.55 + 0.6 * exp(-abs(beside - 0.02) / 0.035) * drips(p.x * 0.4, below, id, 1.5)) * gAge * (0.25 + 0.75 * fract(id * 19.0)));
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
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = mix(material.specularColor, gTint, gGlass); material.specularColorBlended = mix(material.specularColorBlended, gTint, gGlass);')
      .replace('#include <lights_fragment_begin>', shaded.begin).replace('#include <lights_fragment_end>', shaded.end)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gGlow;')
      // The emissive colour is only a dial for lit windows, so it must not tint the walls.
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vec3(0.0);');
  };
  return mat;
}

/** `own` is what an area adds by hand where the map has no building, and the chimneys of another colour. */
export function* raiseBuildings(world: World, terrain: Terrain, material: THREE.Material, own: { build?: { at: [number, number]; make: (m: Mesher, t: Terrain) => void }[]; chimneys?: [number, number, string][]; toilets?: Toilet[] } = {}, made: (part: THREE.Object3D) => void = () => {}): Parts<{ group: THREE.Group; parts: SmallParts; lived: SmallParts; shops: Front[] }> {
  const group = new THREE.Group();
  const tiles = new Map<string, Mesher>(), near = new Map<string, Mesher>(), later = new Map<string, ((m: Mesher) => void)[]>(), parts = new SmallParts(material), lived = new SmallParts(material), nothing = new Mute(), town = new Town(world.buildings, terrain);
  const mesher = ([x, z]: [number, number]) => {
    const key = `${Math.floor(x / world.tile)},${Math.floor(z / world.tile)}`;
    let m = tiles.get(key);
    if (!m) tiles.set(key, (m = new Mesher()));
    const at = `${Math.floor(x / NEAR)},${Math.floor(z / NEAR)}`; if (!near.has(at)) near.set(at, new Mesher()); m.fine = near.get(at); return m;
  };
  /** Its small parts are left out now and made by the same means when the viewer comes near. */
  const twice = (p: [number, number], make: (m: Mesher) => void) => { const m = mesher(p), at = `${Math.floor(p[0] / NEAR)},${Math.floor(p[1] / NEAR)}`; m.fine = m.lived = nothing; make(m); m.lived = undefined; const l = later.get(at); if (l) l.push(make); else later.set(at, [make]); };
  for (const { at, make } of own.build ?? []) { make(mesher(at), terrain); yield; }
  for (const b of world.buildings) {
    yield;
    const m = mesher(b.p[0]);
    if (landmark(m, b, terrain)) continue;
    const wc = toiletIn(b, own.toilets); if (wc) { addBuilding(m, wc.wall ? { ...b, ...wc.wall } : b, terrain, true, town, true); privy(m, b, terrain, wc); continue; }
    twice(b.p[0], (m) => { if (isVilla(b)) villa(m, b, terrain, town); else addBuilding(m, b, terrain, true, town); });
  }
  for (const c of own.toilets ?? []) if (c.cabins) cabins(mesher(c.at), terrain, c);
  drawSteps(terrain.laid, mesher, ({ a, b }) => terrain.holds((a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
  for (const b of world.barriers) if (isGate(b)) twice(b.p[0], (m) => gates(m, [b], terrain));
  // Chimneys, tanks and towers.
  yield; const m = new Mesher();
  for (const b of terrain.bores) if (terrain.holds(...b.at(b.len / 2, 0))) underpass(m, b, terrain);
  for (const [x, z, r, h, kind] of world.stacks) {
    const y = terrain.ground(x, z), sides = 20, taper = kind === 'chimney' && h > 30 ? 0.7 : 1;
    const c = new THREE.Color(kind === 'chimney' ? own.chimneys?.find(([u, v]) => Math.hypot(u - x, v - z) < 20)?.[2] ?? '#b3a994' : '#c9ccca');
    if (kind === 'tower' && (own.build?.some(({ at }) => Math.hypot(at[0] - x, at[1] - z) < 10) || terrain.perch?.covers(x, z))) continue; // modelled by hand
    const ring = (k: number, t: number) => { const a = (k / sides) * Math.PI * 2; return [x + Math.cos(a) * r * t, z + Math.sin(a) * r * t, Math.cos(a), Math.sin(a)]; };
    for (let k = 0; k < sides; k++) {
      const [x0, z0, n0, l0] = ring(k, 1), [x1, z1, n1, l1] = ring(k + 1, 1), [x2, z2] = ring(k + 1, taper), [x3, z3] = ring(k, taper);
      m.quad([[x0, y - 2, z0], [x3, y + h, z3], [x2, y + h, z2], [x1, y - 2, z1]], [(n0 + n1) / 2, 0, (l0 + l1) / 2], c, [k, k, k + 1, k + 1].map((q, i) => [(q / sides) * Math.PI * 2 * r, i === 1 || i === 2 ? h : -2, 2.4, 3]), [STYLE.plain, 2, 0]);
      m.face([[x, y + h, z], [x3, y + h, z3], [x2, y + h, z2]], c, [STYLE.roof, 0, 0]);
    }
  }
  tiles.set('stacks', m);
  const shops = [...tiles.values()].flatMap((t) => t.shops);
  for (const [key, t] of tiles) {
    tiles.delete(key); if (!t.pos.length) continue; // each list goes as soon as its shape is made
    const mesh = new THREE.Mesh(t.geometry(), material); t.free();
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh); made(mesh); yield;
  }
  // Door frames, handles and gutters in small squares that leave the picture at a distance. What they stand on is drawn with the walls.
  for (const [key, t] of near) {
    near.delete(key); if (!t.pos.length) continue;
    const [i, j] = key.split(',').map(Number), lod = parts.add(i, j, null, t.geometry().translate(-(i + 0.5) * NEAR, 0, -(j + 0.5) * NEAR)); t.free(); made(lod!); yield;
  }
  for (const [key, makes] of later) {
    const [i, j] = key.split(',').map(Number);
    parts.add(i, j, function* () { const body = new Mute(), t = new Mesher(); for (const make of makes) { body.fine = t; body.lived = nothing; make(body); yield; } if (!t.pos.length) return null; const g = t.geometry().translate(-(i + 0.5) * NEAR, 0, -(j + 0.5) * NEAR); t.free(); return g; });
    lived.add(i, j, function* () { const body = new Mute(), t = new Mesher(); for (const make of makes) { body.fine = nothing; body.lived = t; make(body); yield; } if (!t.pos.length) return null; const g = t.geometry().translate(-(i + 0.5) * NEAR, 0, -(j + 0.5) * NEAR); t.free(); return g; });
  }
  group.add(parts.group, lived.group);
  return { group, parts, lived, shops };
}
