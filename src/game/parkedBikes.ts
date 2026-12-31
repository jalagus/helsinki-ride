// Racks with bicycles in them (`src/world/racks.ts`). Close by each is the upright bike of `townBike.ts`, or one of its relatives; further off it is made of a few thin bars that never break into dots (`thin.ts`), a square of the map in one piece.
import { FLAG, flagged, named } from '../draw/kinds';
import * as THREE from 'three';
import { pooled } from '../world/pool';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Scene } from '../areas/area';
import type { World } from '../world/data';
import { Pile } from '../world/pile';
import { freshProp, type Stuff } from '../world/propKit';
import { atRack, type Bike, bikesOf, footing, holders, HOOP, MODELS, type Rack } from '../world/racks';
import { likewise, share } from '../world/shared';
import type { Nearby } from '../world/smallParts';
import type { Cover } from '../world/groundMap';
import { SURFACES } from '../world/surfaces';
import type { Terrain } from '../world/terrain';
import { thinMeshes } from '../world/thin';
import { tube } from './bikeModel';
import { CRANK, FRONT, HEAD, LOW, R, REAR, shapes } from './townBike';

type P = [number, number, number];
const SIZE = 60, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** How far off the bars are turned in the models close by; a bicycle takes the nearest. */
const STEER = [-0.34, 0, 0.34];
const BLACK = '#17181b', METAL = '#a9adb1', RUBBER = '#1b1c1e';

/** One model with its bars turned, in one piece. `aLook`: roughness, metal, and 1 where the paint goes, 2 for the saddle. */
let made: THREE.BufferGeometry[] | null = null;
export function models(): THREE.BufferGeometry[] {
  if (made) return made; const s = shapes(), front = FRONT.clone().sub(HEAD);
  const wear = (g: THREE.BufferGeometry, colour: string, rough: number, metal: number, own = 0) => { const q = g.clone(), n = q.attributes.position.count, c = new THREE.Color(colour), col = new Float32Array(n * 3), look = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c.toArray(col, i * 3); look.set([rough, metal, own], i * 3); } for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); q.setAttribute('color', new THREE.BufferAttribute(col, 3)); q.setAttribute('aLook', new THREE.BufferAttribute(look, 3)); return q; };
  const both = [-1, 1], seat = V(0, 0.60, -0.16), top = V(0, 0.70, -0.185), stays = both.flatMap((e) => [tube(CRANK.clone().setX(e * 0.035), REAR.clone().setX(e * 0.062), 0.010), tube(seat.clone().setX(e * 0.014), REAR.clone().setX(e * 0.062), 0.008)]);
  const arc = (at: THREE.Vector3, from: number, to: number) => new THREE.TorusGeometry(R + 0.025, 0.02, 4, 18, to - from).rotateZ(from).rotateY(-Math.PI / 2).translate(at.x, at.y, at.z);
  // A frame with a level top tube, for two of the four.
  const level = [tube(HEAD.clone().add(V(0, -0.05, 0.02)), top.clone().add(V(0, -0.02, 0)), 0.0155), tube(LOW, CRANK, 0.0185), tube(CRANK, top, 0.0165), tube(LOW, HEAD, 0.021), ...stays], prop = tube(V(0.05, 0.27, -0.16), V(0.16, 0.0, -0.21), 0.008);
  const flat = mergeGeometries([tube(V(0, -0.02, 0), V(0, 0.10, 0.02), 0.0135), tube(V(0, 0.10, 0.02), V(0, 0.115, 0.075), 0.013), tube(V(-0.3, 0.125, 0.055), V(0.3, 0.125, 0.055), 0.0115)])!, held = mergeGeometries(both.map((e) => tube(V(e * 0.3, 0.125, 0.055), V(e * 0.19, 0.125, 0.055), 0.0165)))!, legs = mergeGeometries([...both.map((e) => tube(V(e * 0.045, LOW.y - HEAD.y - 0.01, LOW.z - HEAD.z + 0.01), front.clone().setX(e * 0.052), 0.0125)), tube(V(-0.05, LOW.y - HEAD.y, LOW.z - HEAD.z + 0.01), V(0.05, LOW.y - HEAD.y, LOW.z - HEAD.z + 0.01), 0.014)])!;
  const wheel = (at: THREE.Vector3) => [wear(s.tyre, RUBBER, 0.88, 0).translate(at.x, at.y, at.z), wear(s.rim, METAL, 0.32, 0.9).translate(at.x, at.y, at.z)];
  made = [];
  for (let m = 0; m < MODELS; m++) for (const turn of STEER) {
    const still = [m < 2 ? wear(s.frame, '#ffffff', 0.35, 0.2, 1) : wear(mergeGeometries(m === 2 ? [...level, arc(REAR, -0.15, 2.75)] : level)!, '#ffffff', 0.35, 0.2, 1), wear(s.metal, METAL, 0.3, 0.9), wear(s.saddle, '#ffffff', 0.62, 0, 2), wear(s.crank, METAL, 0.3, 0.9).translate(CRANK.x, CRANK.y, CRANK.z), wear(prop, BLACK, 0.5, 0.4), ...wheel(REAR), ...both.map((e) => wear(s.pedal, BLACK, 0.7, 0).translate(e < 0 ? -0.176 : 0.086, CRANK.y, CRANK.z + e * 0.165))];
    if (m < 3) still.push(wear(s.dark, BLACK, 0.5, 0.2), wear(new THREE.BoxGeometry(0.06, 0.03, 0.015).translate(0, 0.70, -0.715), '#7a1512', 0.3, 0)); else still.push(wear(new THREE.CylinderGeometry(0.085, 0.085, 0.006, 20).rotateZ(Math.PI / 2).translate(0.055, CRANK.y, CRANK.z), METAL, 0.35, 0.8));
    const fork = [...(m < 3 ? [wear(s.fork, '#ffffff', 0.35, 0.2, 1), wear(s.bars, METAL, 0.3, 0.9), wear(s.grips, BLACK, 0.8, 0), wear(s.light, METAL, 0.3, 0.6)] : [wear(legs, '#ffffff', 0.35, 0.2, 1), wear(flat, BLACK, 0.45, 0.3), wear(held, BLACK, 0.85, 0)]), ...(m === 1 ? [wear(s.basket, BLACK, 0.5, 0.3)] : []), ...wheel(front)];
    made.push(share(mergeGeometries([...still, mergeGeometries(fork)!.rotateY(turn).translate(HEAD.x, HEAD.y, HEAD.z)])!));
  }
  return made;
}
/** Takes the paint of each bicycle from its instance. */
function bikeMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aLook, aPaint, aSeat; varying vec2 vLook;').replace('#include <color_vertex>', '#include <color_vertex>\nif (aLook.z > 1.5) vColor.rgb = aSeat; else if (aLook.z > 0.5) vColor.rgb = aPaint;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = aLook.xy;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLook;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vLook.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vLook.y;');
  };
  m.customProgramCacheKey = () => 'parked bike'; return named(m, 'carPart', { flags: FLAG.carPart.painted });
}

/** Bars and boards for a square of the map, with corners shared within each bar. */
class Bars {
  private pos = new Pile(); private nor = new Pile(); private col = new Pile(); private stuff = new Pile(); private thin = new Pile(); private home = new Pile(); private idx: number[] = []; private n = 0;
  /** Whose bicycle this is: it is left out where the fine one stands. */
  at: [number, number] = [1e6, 1e6];
  private tone = new Map<string, THREE.Color>();
  private corner(p: ArrayLike<number>, n: ArrayLike<number>, r: number, [colour, rough, metal, kind]: Stuff) { let c = this.tone.get(colour); if (!c) this.tone.set(colour, (c = new THREE.Color(colour))); this.pos.open().push(p[0], p[1], p[2]); this.nor.open().push(n[0], n[1], n[2]); this.col.open().push(c.r, c.g, c.b); this.stuff.open().push(rough, metal, kind); this.thin.open().push(n[0] * r, n[1] * r, n[2] * r); this.home.open().push(...this.at); return this.n++; }
  /** A bar through points, `r` thick; `round` joins the ends. */
  bar(p: P[], r: number, s: Stuff, sides = 3, round = false) {
    const first = this.n, m = p.length, t = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
    p.forEach((q, i) => {
      const a = p[round ? (i + m - 1) % m : Math.max(0, i - 1)], b = p[round ? (i + 1) % m : Math.min(m - 1, i + 1)]; t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      if (!i) { side.set(t.y, -t.x, 0); if (side.lengthSq() < 0.05) side.set(0, t.z, -t.y); } else side.addScaledVector(t, -side.dot(t)); if (side.lengthSq() < 1e-6) side.set(t.y, -t.x, 0); side.normalize(); up.crossVectors(t, side);
      for (let k = 0; k < sides; k++) { const e = (k / sides) * Math.PI * 2, c = Math.cos(e), d = Math.sin(e), n = [side.x * c + up.x * d, side.y * c + up.y * d, side.z * c + up.z * d]; this.corner([q[0] + n[0] * r, q[1] + n[1] * r, q[2] + n[2] * r], n, r, s); }
    });
    for (let i = 0; i < (round ? m : m - 1); i++) for (let k = 0; k < sides; k++) { const a = first + i * sides + k, b = first + i * sides + ((k + 1) % sides), c = first + ((i + 1) % m) * sides + k, d = first + ((i + 1) % m) * sides + ((k + 1) % sides); this.idx.push(a, b, d, a, d, c); }
  }
  /** A flat face round its corners, thick enough to be drawn as it is. */
  face(p: P[], n: P, s: Stuff) { const f = this.n; for (const q of p) this.corner(q, n, 0, s); for (let i = 2; i < p.length; i++) this.idx.push(f, f + i - 1, f + i); }
  /** A box between two heights, over an outline of four corners that runs so that its sides face out. */
  slab(o: [number, number][], y: (x: number, z: number) => [number, number], s: Stuff) {
    const at = o.map(([x, z]) => y(x, z)), cx = o.reduce((v, q) => v + q[0], 0) / 4, cz = o.reduce((v, q) => v + q[1], 0) / 4; this.face([3, 2, 1, 0].map((i): P => [o[i][0], at[i][1], o[i][1]]), [0, 1, 0], s); this.face(o.map((q, i): P => [q[0], at[i][0], q[1]]), [0, -1, 0], s);
    o.forEach((a, i) => { const j = (i + 1) % 4, b = o[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]); let nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l; if ((a[0] - cx) * nx + (a[1] - cz) * nz < 0) { nx = -nx; nz = -nz; } this.face([[a[0], at[i][0], a[1]], [b[0], at[j][0], b[1]], [b[0], at[j][1], b[1]], [a[0], at[i][1], a[1]]], [nx, 0, nz], s); });
  }
  shape() { if (!this.n) return null; const g = new THREE.BufferGeometry(), set = (k: string, p: Pile, n: number) => g.setAttribute(k, new THREE.BufferAttribute(p.all(), n)); set('position', this.pos, 3); set('normal', this.nor, 3); set('color', this.col, 3); set('aStuff', this.stuff, 3); set('aThin', this.thin, 3); set('aHome', this.home, 2); g.setIndex(this.idx); return g; }
}
const CHAIN: Stuff = ['#1c1d20', 0.6, 0.2, 0], TYRE: Stuff = [RUBBER, 0.88, 0, 0], BRIGHT: Stuff = [METAL, 0.4, 0.7, 0], ZINCED: Stuff = ['#9aa0a3', 0.42, 0.8, 4], ROOF: Stuff = ['#3b4144', 0.5, 0.25, 5], EDGE: Stuff = ['#565d60', 0.5, 0.2, 5];

/** The same bicycle in a few bars. */
function outline(b: Bike, y: number, x0: number, z0: number, out: Bars) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, b.a, -b.lean, 'YXZ')).setPosition(b.x - x0, y, b.z - z0), v = new THREE.Vector3(), put = (x: number, h: number, z: number): P => { v.set(x, h, z).applyMatrix4(m); return [v.x, v.y, v.z]; }, s = Math.sin(b.steer), c = Math.cos(b.steer);
  /** On the fork: metres from the head tube. */
  const front = (x: number, h: number, z: number) => put(HEAD.x + c * x + s * z, HEAD.y + h, HEAD.z - s * x + c * z), paint: Stuff = [b.paint, 0.4, 0.2, 0], low = b.model < 2, dy = FRONT.y - HEAD.y, dz = FRONT.z - HEAD.z;
  out.at = [b.x, b.z]; const ring = (f: (h: number, z: number) => P) => out.bar(Array.from({ length: 14 }, (_, k) => { const e = (k / 14) * Math.PI * 2; return f(Math.sin(e) * (R - 0.02), Math.cos(e) * (R - 0.02)); }), 0.02, TYRE, 4, true);
  ring((h, z) => put(0, REAR.y + h, REAR.z + z)); ring((h, z) => front(0, dy + h, dz + z));
  // Spokes read as a grey haze: a few stand for all.
  for (const e of [0.3, 1.35, 2.4]) { const h = Math.sin(e) * (R - 0.05), z = Math.cos(e) * (R - 0.05); out.bar([put(0, REAR.y - h, REAR.z - z), put(0, REAR.y + h, REAR.z + z)], 0.004, BRIGHT); out.bar([front(0, dy - h, dz - z), front(0, dy + h, dz + z)], 0.004, BRIGHT); }
  if (low) { out.bar([put(0, 0.79, 0.33), put(0, 0.52, 0.22), put(0, 0.36, 0.08), put(0, CRANK.y, CRANK.z)], 0.020, paint); out.bar([put(0, LOW.y, LOW.z), put(0, 0.42, 0.20), put(0, CRANK.y, CRANK.z)], 0.018, paint); } else { out.bar([put(0, 0.79, 0.33), put(0, 0.68, -0.185)], 0.016, paint); out.bar([put(0, LOW.y, LOW.z), put(0, CRANK.y, CRANK.z)], 0.018, paint); }
  out.bar([put(0, CRANK.y, CRANK.z), put(0, 0.70, -0.185), put(0, 0.835, -0.23)], 0.016, paint); out.bar([put(0, LOW.y, LOW.z), front(0, 0.17, -0.02)], 0.019, paint); out.bar([put(0, CRANK.y, CRANK.z), put(0, REAR.y, REAR.z), put(0, 0.60, -0.16)], 0.013, paint); out.bar([front(0, LOW.y - HEAD.y, LOW.z - HEAD.z), front(0, dy, dz)], 0.016, paint);
  out.bar(low || b.model === 2 ? [front(-0.265, 0.215, -0.13), front(-0.2, 0.2, 0.02), front(0.2, 0.2, 0.02), front(0.265, 0.215, -0.13)] : [front(-0.3, 0.125, 0.055), front(0.3, 0.125, 0.055)], 0.014, CHAIN); out.bar([put(0, 0.853, -0.40), put(0, 0.853, -0.30), put(0, 0.85, -0.12)], 0.035, [b.saddle, 0.7, 0, 0], 4);
  if (b.model < 3) { out.bar([put(0.055, 0.315, -0.53), put(0.055, 0.30, -0.02)], 0.03, CHAIN); for (const e of [-0.055, 0.055]) out.bar([put(e, 0.735, -0.24), put(e, 0.735, -0.70), put(e, REAR.y, REAR.z)], 0.006, CHAIN); out.bar([-0.1, 0.5, 1.1, 1.7, 2.3, 2.7].map((e) => put(0, REAR.y + Math.sin(e) * (R + 0.025), REAR.z - Math.cos(e) * (R + 0.025))), 0.018, paint); }
  if (b.model === 1) { for (const h of [0.02, 0.12, 0.235]) out.bar([front(-0.16, h, 0.115), front(0.16, h, 0.115), front(0.16, h, 0.365), front(-0.16, h, 0.365)], 0.006, CHAIN, 3, true); for (const [x, z] of [[-0.16, 0.115], [0, 0.115], [0.16, 0.115], [-0.16, 0.24], [0.16, 0.24], [-0.16, 0.365], [0, 0.365], [0.16, 0.365]]) out.bar([front(x, 0.015, z), front(x, 0.235, z)], 0.005, CHAIN); }
  out.at = [1e6, 1e6];
}
/** Hoops or slots, slabs under them where there is grass, and a light roof if there is one. */
function stand(r: Rack, y: (x: number, z: number) => number, x0: number, z0: number, out: Bars) {
  const [half, deep] = footing(r), P_ = (u: number, v: number, h: number, base?: number): P => { const [x, z] = atRack(r, u, v); return [x - x0, (base ?? y(x, z)) + h, z - z0]; }, at = holders(r);
  if (r.g) { const n = Math.max(1, Math.round((half * 2) / 2)); for (let k = 0; k < n; k++) { const a = -half + (2 * half * k) / n, b = -half + (2 * half * (k + 1)) / n; for (const [f, t] of [[-deep, 0], [0, deep]]) out.slab(([[a + 0.004, f + 0.004], [b - 0.004, f + 0.004], [b - 0.004, t - 0.004], [a + 0.004, t - 0.004]] as const).map(([u, v]): [number, number] => { const [x, z] = atRack(r, u, v); return [x - x0, z - z0]; }), (x, z) => { const h = y(x + x0, z + z0); return [h - 0.2, h + 0.022]; }, [['#8f8c86', '#878480', '#96928b'][(k + (f ? 0 : 1)) % 3], 0.92, 0, 0]); } }
  if (r.k === 0) for (const u of at) { const h = HOOP.high, l = HOOP.long / 2, c = 0.12; out.bar([P_(u, -l, -0.1), P_(u, -l, h - c), P_(u, -l + 0.035, h - 0.035), P_(u, -l + c, h), P_(u, l - c, h), P_(u, l - 0.035, h - 0.035), P_(u, l, h - c), P_(u, l, -0.1)], 0.024, ZINCED, 6); }
  else {
    // A rail on short feet, with a bow for each front wheel.
    const e = at.length ? at[at.length - 1] + 0.2 : 0, w = 0.055; for (const v of [0.42, 0.74]) out.bar([P_(-e, v, 0.05), P_(e, v, 0.05)], 0.016, ZINCED, 5);
    for (const u of at) for (const s of [-w, w]) out.bar([P_(u + s, 0.40, 0.05), P_(u + s, 0.42, 0.34), P_(u + s, 0.50, 0.42), P_(u + s, 0.66, 0.42), P_(u + s, 0.74, 0.34), P_(u + s, 0.76, 0.05)], 0.0075, ZINCED, 5);
  }
  if (r.c) {
    // Posts stand along the back, or along both sides where rows meet beneath; clear of the wheels.
    const [u0, u1, v0, v1] = r.c, a = u0 + 0.12, b = u1 - 0.12, wide = v1 - v0, base = Math.max(...[a, (a + b) / 2, b].flatMap((u) => [v0, v1].map((v) => y(...atRack(r, u, v))))), n = Math.max(1, Math.round((b - a) / 2.6)), top = (v: number) => base + 2.28 - (0.12 * (v - v0)) / wide, posts = wide > 2.6 ? [v0 + 0.1, v1 - 0.14] : [v1 - 0.14];
    out.slab(([[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as const).map(([u, v]): [number, number] => { const [x, z] = atRack(r, u, v); return [x - x0, z - z0]; }), (x, z) => { const v = Math.sin(r.a) * (x + x0 - r.x) + Math.cos(r.a) * (z + z0 - r.z); return [top(v), top(v) + 0.07]; }, ROOF);
    for (let k = 0; k <= n; k++) { const u = a + ((b - a) * k) / n; for (const v of posts) out.bar([P_(u, v, -0.1), P_(u, v, top(v), 0)], 0.04, EDGE, 6); out.bar([P_(u, v1 - 0.14, top(v1) - 0.05, 0), P_(u, v0 + 0.1, top(v0) - 0.05, 0)], 0.03, EDGE, 6); }
    for (const v of [v0 + 0.15, v1 - 0.14]) out.bar([P_(a, v, top(v) - 0.04, 0), P_(b, v, top(v) - 0.04, 0)], 0.028, EDGE, 6);
  }
}

/** Slabs that nothing grows through. */
export const rackCovers = (world: World): Cover[] => (world.racks ?? []).filter((r) => r.g).map((r) => { const [u, v] = footing(r), [a, b, c, d] = [atRack(r, -u, -v), atRack(r, u, -v), atRack(r, u, v), atRack(r, -u, v)]; return { k: SURFACES.indexOf('paver'), p: [...a, ...b, ...c, ...a, ...c, ...d] }; });

/** `near` makes the squares as the viewer comes near. */
export function parkedBikes(world: World, t: Terrain, near: Nearby): Scene | null {
  const racks = world.racks ?? []; if (!racks.length) return null;
  const group = new THREE.Group(), y = (x: number, z: number) => t.deck(x, z) ?? t.street(x, z), eye = { value: new THREE.Vector3(1e7, 1e7, 0) }, squares = new Map<string, { x: number; z: number; racks: Rack[]; bikes: (Bike & { y: number })[] }>();
  for (const r of racks) { const i = Math.floor(r.x / SIZE), j = Math.floor(r.z / SIZE), k = `${i},${j}`; let q = squares.get(k); if (!q) squares.set(k, (q = { x: (i + 0.5) * SIZE, z: (j + 0.5) * SIZE, racks: [], bikes: [] })); q.racks.push(r); const up = r.g ? 0.022 : 0; for (const b of bikesOf(r)) q.bikes.push({ ...b, y: y(b.x, b.z) + up }); }
  // The bars of a bicycle vanish where its fine model stands.
  const bars = thinMeshes(() => { const m = freshProp(true), make = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { make.call(m, s, r); s.uniforms.uEye = eye; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aHome; uniform vec3 uEye;').replace('#include <project_vertex>', 'if (distance(aHome, uEye.xy) < uEye.z) transformed = vec3(0.0, -1000.0, 0.0);\n#include <project_vertex>'); }; m.customProgramCacheKey = () => 'parked bars'; return flagged(m, FLAG.prop.home, { uEye: eye }); });
  const empty = bars(new THREE.BufferGeometry()); empty.visible = false; group.add(empty); // so that the lamps find the material before the first square is made
  for (const q of squares.values()) near.square(q.x, q.z, group, function* () {
    const out = new Bars(); for (const r of q.racks) stand(r, y, q.x, q.z, out); yield; for (const [k, b] of q.bikes.entries()) { outline(b, b.y, q.x, q.z, out); if (k % 12 === 11) yield; }
    const g = out.shape(); if (!g) return null; const mesh = bars(g); mesh.position.set(q.x, 0, q.z); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.small = true; return mesh;
  });
  const MOST = 90, stuff = pooled('parked bikes', bikeMaterial), fine = models().map((g) => {
    const own = likewise(g);
    for (const k of ['aPaint', 'aSeat']) own.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.InstancedMesh(own, stuff, MOST); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.userData.small = true; group.add(m); return m;
  });
  const m4 = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), c = new THREE.Color(); let lx = 1e9, lz = 1e9, last = 0;
  return {
    group, reach: 110, small: true,
    update(x, z) {
      const far = Math.max(9, Math.min(18, this.reach! / 6)); if (Math.hypot(x - lx, z - lz) < 0.4 && far === last) return; lx = x; lz = z; last = far;
      const close: { b: Bike & { y: number }; d: number }[] = []; for (const q of squares.values()) if (Math.abs(q.x - x) < SIZE / 2 + far + 12 && Math.abs(q.z - z) < SIZE / 2 + far + 12) for (const b of q.bikes) { const d = Math.hypot(b.x - x, b.z - z); if (d < far) close.push({ b, d }); }
      const n = fine.map(() => 0); let shown = far; close.sort((a, b) => a.d - b.d);
      for (const { b, d } of close) {
        const k = b.model * STEER.length + STEER.reduce((s, v, i) => (Math.abs(v - b.steer) < Math.abs(STEER[s] - b.steer) ? i : s), 0), mesh = fine[k]; if (n[k] >= MOST) { shown = d; break; } // whatever is beyond keeps its bars
        mesh.setMatrixAt(n[k], m4.makeRotationFromEuler(e.set(0, b.a, -b.lean)).setPosition(b.x, b.y, b.z)); c.set(b.paint).toArray(mesh.geometry.attributes.aPaint.array, n[k] * 3); c.set(b.saddle).toArray(mesh.geometry.attributes.aSeat.array, n[k] * 3); n[k]++;
      }
      eye.value.set(x, z, shown); fine.forEach((mesh, k) => { mesh.count = n[k]; mesh.visible = n[k] > 0; mesh.instanceMatrix.needsUpdate = mesh.geometry.attributes.aPaint.needsUpdate = mesh.geometry.attributes.aSeat.needsUpdate = true; });
    },
  };
}
