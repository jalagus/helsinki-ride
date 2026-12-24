// Everyone else: traffic, cyclists, people walking, gulls and swans. Only those around the viewer exist.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CarSet, partsMaterial } from '../world/cars';
import type { Edge, World } from '../world/data';
import { WATER } from '../world/surfaces';
import type { Obstacles } from '../world/obstacles';
import type { Terrain } from '../world/terrain';
import { BikeModel, cloth } from './bikeModel';
import type { Part } from './body';
import { Pedestrian } from './pedestrian';
import { ball, melt, rod, sculpt } from './sculpt';

export type Kind = 'car' | 'bike' | 'foot';
const WAYS: Record<Kind, Set<string>> = {
  car: new Set(['secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street']),
  bike: new Set(['cycleway', 'tertiary', 'residential', 'unclassified', 'living_street', 'pedestrian']),
  foot: new Set(['path', 'footway', 'cycleway', 'pedestrian', 'track']),
};
interface Leg { e: number; dir: 1 | -1 }
export interface At { x: number; z: number; dx: number; dz: number }

/** The ways one kind of traveller may use. */
export class Ways {
  readonly list: number[];
  private near = new Map<number, Leg[]>();
  readonly length: number[];
  constructor(readonly edges: Edge[], readonly kind: Kind) {
    this.length = edges.map((e) => e.p.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - e.p[i - 1][0], p[1] - e.p[i - 1][1]) : 0), 0));
    this.list = edges.flatMap((e, i) => (WAYS[kind].has(e.k) && !e.t ? [i] : []));
    for (const i of this.list) for (const [n, dir] of [[edges[i].a, 1], [edges[i].b, -1]] as const) if (!(kind === 'car' && edges[i].o && dir < 0)) this.near.set(n, [...(this.near.get(n) ?? []), { e: i, dir }]);
  }
  pose(l: Leg, s: number): At {
    const p = this.edges[l.e].p; let d = Math.max(0, Math.min(this.length[l.e], l.dir > 0 ? s : this.length[l.e] - s));
    for (let i = 1; ; i++) { const [ax, az] = p[i - 1], [bx, bz] = p[i], n = Math.hypot(bx - ax, bz - az) || 1e-6; if (d <= n || i === p.length - 1) { const t = Math.min(1, d / n); return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: ((bx - ax) / n) * l.dir, dz: ((bz - az) / n) * l.dir }; } d -= n; }
  }
  /** Where to go at the end of a leg: any way that is not back, straight on more often than not. */
  next(l: Leg, random: () => number): Leg | null {
    const e = this.edges[l.e], end = this.pose(l, 1e9), ways = (this.near.get(l.dir > 0 ? e.b : e.a) ?? []).filter((q) => q.e !== l.e).map((q) => { const p = this.pose(q, 0), c = p.dx * end.dx + p.dz * end.dz; return { q, w: c < -0.6 ? 0 : (0.25 + Math.max(0, c)) ** 2 * (this.edges[q.e].k === e.k ? 2 : 1) }; });
    let r = random() * ways.reduce((s, w) => s + w.w, 0); for (const w of ways) if (w.w && (r -= w.w) <= 0) return w.q;
    return null;
  }
}

/** Someone on their way: a place on the ways and what comes next. */
export class Trip {
  private legs: Leg[]; private i = 0; s: number;
  constructor(private ways: Ways, leg: Leg, s: number, private random: () => number = Math.random) { this.legs = [leg]; this.s = s; }
  get edge() { return this.ways.edges[this.legs[this.i].e]; }
  /** False when the way has come to an end. */
  go(d: number): boolean {
    this.s += d;
    while (this.s > this.ways.length[this.legs[this.i].e]) { if (!this.plan(this.i + 1)) return false; this.s -= this.ways.length[this.legs[this.i].e]; this.i++; if (this.i > 3) { this.legs.shift(); this.i--; } }
    return true;
  }
  private plan(i: number) { while (this.legs.length <= i) { const n = this.ways.next(this.legs[this.legs.length - 1], this.random); if (!n) return false; this.legs.push(n); } return true; }
  private raw(ahead: number, side: (e: Edge) => number): At {
    let i = this.i, s = this.s + ahead; while (s < 0 && i > 0) s += this.ways.length[this.legs[--i].e]; while (s > this.ways.length[this.legs[i].e] && this.plan(i + 1)) s -= this.ways.length[this.legs[i++].e];
    const p = this.ways.pose(this.legs[i], s), o = side(this.ways.edges[this.legs[i].e]); return { ...p, x: p.x - p.dz * o, z: p.z + p.dx * o };
  }
  /** The line `ahead` metres on, `side` metres right of the middle, with corners rounded over `round` metres. */
  at(ahead: number, side: (e: Edge) => number, round: number): At {
    let x = 0, z = 0; const p = [-1, -0.5, 0, 0.5, 1].map((k) => this.raw(ahead + k * round, side)); for (const q of p) { x += q.x / 5; z += q.z / 5; }
    const dx = p[4].x - p[0].x, dz = p[4].z - p[0].z, l = Math.hypot(dx, dz); return l < 0.2 ? { ...p[2], x, z } : { x, z, dx: dx / l, dz: dz / l };
  }
}

interface Mover { kind: Kind; trip: Trip | null; x: number; y: number; z: number; heading: number; v: number; want: number; aside: number; number: number; still: number; stuck: number; bike?: BikeModel; walker?: Pedestrian; lean: number }
export interface Viewer { x: number; z: number; speed: number; heading: number; walking: boolean; /** Where a rider will be, every STEP seconds from now. */ path?: { x: number; z: number }[] }
export const STEP = 0.4;

const COUNT = { car: 16, bike: 5, foot: 9 } as const;
/**
 * The speed to drive at so as not to meet the rider: `top` if that keeps clear, or else a slower or faster one that does.
 * `way` is the driver's own line, `d` metres on; `size` half the vehicle's length and width, `fast` how fast it may go to clear the way.
 */
export function yieldTo(v: number, top: number, way: (d: number) => { x: number; z: number; dx: number; dz: number }, path: { x: number; z: number }[], size: [number, number], fast = 8): number {
  let best = top, most = -1;
  for (const want of [top, top * 0.6, 0, Math.max(top, fast)]) {
    let now = v, d = 0, room = 9;
    for (let k = 0; k < path.length && room > 0; k++) {
      if (k) { const next = want > now ? Math.min(want, now + 2 * STEP) : Math.max(want, now - 6 * STEP); d += ((now + next) / 2) * STEP; now = next; }
      const p = way(d), x = path[k].x - p.x, z = path[k].z - p.z;
      room = Math.min(room, Math.hypot(Math.max(0, Math.abs(x * p.dx + z * p.dz) - size[0]), Math.max(0, Math.abs(x * p.dz - z * p.dx) - size[1])));
    }
    if (room > 0.9) return want;
    if (room > most + 0.05) { most = room; best = want; }
  }
  return best;
}

/** How far behind a cyclist drivers stay until they can pass, metres: the camera rides in between. */
const TAIL = 13;
/** Metres: appear no closer than this, up to this far, and are forgotten beyond. */
const RING = { car: [150, 280, 340], bike: [90, 170, 220], foot: [55, 120, 160] } as const;
const SIDE: Record<Kind, (e: Edge) => number> = { car: (e) => (e.o ? 0 : e.k === 'residential' || e.k === 'unclassified' ? Math.min(1.3, e.w * 0.22) : Math.min(3.2, e.w * 0.25)), bike: (e) => (WAYS.car.has(e.k) ? Math.min(2.8, e.w * 0.3) : e.w * 0.22), foot: (e) => e.w * 0.5 + 0.1 };
const LIMIT: Record<string, number> = { secondary: 11.5, tertiary: 11, residential: 7.8, living_street: 5 };
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Life {
  readonly group = new THREE.Group();
  private ways: Record<Kind, Ways>;
  private movers: Mover[] = [];
  private cars: CarSet;
  private birds: Birds;
  private lamps: THREE.InstancedMesh;
  /** 0 to 1: how much of everyone there is. */
  amount = 1;
  /** 0 by day to 1 at night. */
  night = 0;
  private last = { x: 1e9, z: 1e9 };
  private out = { x: 0, z: 0 };

  constructor(world: World, private terrain: Terrain, private walls: Pick<Obstacles, 'push'>) {
    this.ways = { car: new Ways(world.edges, 'car'), bike: new Ways(world.edges, 'bike'), foot: new Ways(world.edges, 'foot') };
    this.cars = new CarSet(terrain, COUNT.car, COUNT.car); this.birds = new Birds(terrain);
    this.lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), COUNT.car * 4); this.lamps.frustumCulled = false; this.lamps.count = 0; this.lamps.setColorAt(0, new THREE.Color());
    this.group.add(this.cars.group, this.birds.group, this.lamps);
    const add = (kind: Kind, k: number, extra: Partial<Mover> = {}) => this.movers.push({ kind, trip: null, x: 0, y: 0, z: 0, heading: 0, v: 0, want: 0, aside: 0, number: k * 97 + 13, still: 0, stuck: 0, lean: 0, ...extra });
    for (let k = 0; k < COUNT.car; k++) add('car', k);
    let first: BikeModel | undefined; const shirts = ['#c0392b', '#e0e0da', '#2d6a4f', '#33415c', '#d08a2e', '#5c6f82', '#8c2f53', '#23272d', '#7f9b6b'];
    for (let k = 0; k < COUNT.bike; k++) { const bike = new BikeModel(first, 2); first ??= bike; bike.setJersey(shirts[(k * 2 + 1) % shirts.length]); bike.group.visible = false; this.group.add(bike.group); add('bike', k, { bike }); }
    // People out for a walk in shirts and shorts or trousers, some in caps.
    const skins = ['#cf9873', '#e0b08e', '#8d5a3b', '#d9a582'], legs = ['#2b3648', '#55524a', '#1d2024', '#6d7480', '#8a7a62']; let one: Pedestrian | undefined;
    for (let k = 0; k < COUNT.foot; k++) {
      const looks = { ...first!.looks } as Record<Part, THREE.Material>, skin = (looks.skin as THREE.MeshPhysicalMaterial).clone(); skin.onBeforeCompile = looks.skin.onBeforeCompile; skin.customProgramCacheKey = looks.skin.customProgramCacheKey; skin.color.set(skins[k % skins.length]);
      looks.jersey = cloth(shirts[(k * 5) % shirts.length], 'bib'); looks.bib = cloth(legs[k % legs.length], 'bib'); looks.skin = skin; looks.glove = skin; looks.sock = k % 3 ? looks.sock : looks.bib;
      const walker = new Pedestrian(first!.body, looks, hair(k), one, k % 5 < 2 ? undefined : looks.bib); one ??= walker; walker.showHead(true); walker.group.visible = false; this.group.add(walker.group); add('foot', k, { walker });
    }
  }

  /** Put someone on a way at a suitable distance; false if none was found this time. */
  private spawn(m: Mover, v: Viewer, close: boolean): boolean {
    const w = this.ways[m.kind], [lo, hi] = RING[m.kind];
    for (let k = 0; k < 60; k++) {
      const e = w.list[Math.floor(Math.random() * w.list.length)], s = Math.random() * w.length[e], dir = m.kind === 'car' && w.edges[e].o ? 1 : Math.random() < 0.5 ? 1 : -1, p = w.pose({ e, dir }, s), d = Math.hypot(p.x - v.x, p.z - v.z);
      if (d > hi || d < (close ? 22 : lo) || w.length[e] < 6) continue;
      if (this.movers.some((o) => o !== m && o.trip && Math.hypot(o.x - p.x, o.z - p.z) < (m.kind === 'car' ? 22 : 7))) continue;
      m.trip = new Trip(w, { e, dir }, s); m.want = m.kind === 'car' ? 0.85 + Math.random() * 0.25 : m.kind === 'bike' ? 4.4 + Math.random() * 3 : 1.15 + Math.random() * 0.45; m.v = m.kind === 'car' ? 6 : m.want; m.aside = m.still = m.stuck = m.lean = 0;
      const q = m.trip.at(0, SIDE[m.kind], 2); m.x = q.x; m.z = q.z; m.heading = Math.atan2(q.dx, q.dz); m.y = this.terrain.ride(m.x, m.z, w.edges[e].d != null ? 60 : this.terrain.ground(m.x, m.z)); return true;
    }
    return false;
  }

  update(dt: number, v: Viewer) {
    const jumped = Math.hypot(v.x - this.last.x, v.z - this.last.z) > 60; this.last = { x: v.x, z: v.z };
    this.cars.begin(); let lamps = 0; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), size = new THREE.Vector3(0.09, 0.05, 0.06), c0 = new THREE.Color();
    for (const [i, m] of this.movers.entries()) {
      const [, , far] = RING[m.kind], own = m.bike?.group ?? m.walker?.group, wanted = m.number % 100 < this.amount * 100;
      if (m.trip && (Math.hypot(m.x - v.x, m.z - v.z) > far || jumped || !wanted)) m.trip = null;
      // Not all at once: each looks for a place now and then.
      if (!m.trip && wanted && (jumped || Math.random() < 0.04 + (i % 3) * 0.01)) this.spawn(m, v, jumped);
      if (own) own.visible = !!m.trip; if (!m.trip) continue;
      if (dt > 0 && !this.move(m, Math.min(dt, 0.1), v)) { m.trip = null; if (own) own.visible = false; continue; }
      const d = Math.hypot(m.x - v.x, m.z - v.z);
      if (m.kind === 'car') {
        const s = Math.sin(m.heading), c = Math.cos(m.heading), f = this.terrain.ride(m.x + s * 1.35, m.z + c * 1.35, m.y), b = this.terrain.ride(m.x - s * 1.35, m.z - c * 1.35, m.y);
        this.cars.put(m.x, m.z, m.heading, m.number, d, (f + b) / 2, [-Math.atan((f - b) / 2.7), 0]);
        if (this.night > 0.05) for (const [u, w, h, red] of CarSet.lamps(m.number).flatMap(([l, o, t], i) => [[l, o, t, i], [l, -o, t, i]])) { this.lamps.setMatrixAt(lamps, m4.compose(new THREE.Vector3(m.x + s * u + c * w, (f + b) / 2 + h, m.z + c * u - s * w), q.setFromAxisAngle(UP, m.heading), size)); this.lamps.setColorAt(lamps++, (red ? c0.set('#ff1408') : c0.set('#fff1d8')).multiplyScalar(this.night * (red ? 3 : 9))); }
      }
    }
    this.cars.end(); this.lamps.count = lamps; this.lamps.instanceMatrix.needsUpdate = true; this.lamps.instanceColor!.needsUpdate = true;
    this.birds.update(dt, v, 1 - this.night);
  }

  /** How far left of their usual line someone riding should swing to pass a slower vehicle in front, metres; `swung` is how far they are now. */
  dodge(v: Viewer, swung: number): number {
    const s = Math.sin(v.heading), c = Math.cos(v.heading); let out = 0;
    for (const m of this.movers) {
      if (!m.trip || m.kind === 'foot' || Math.cos(m.heading - v.heading) < 0.6) continue;
      const dx = m.x - v.x, dz = m.z - v.z, ahead = dx * s + dz * c, left = dx * c - dz * s, long = m.kind === 'car' ? 3.4 : 1.8, wide = m.kind === 'car' ? 2.1 : 1.35;
      if (ahead > -long && ahead < long + 5 + (v.speed - m.v) * 3 && (v.speed > m.v || Math.abs(ahead) < long) && Math.abs(left) < wide + 1 && left + swung < wide * 0.9) out = Math.max(out, wide + left + swung);
    }
    return out;
  }

  private move(m: Mover, dt: number, v: Viewer): boolean {
    const s = Math.sin(m.heading), c = Math.cos(m.heading), trip = m.trip!; let top = m.kind === 'car' ? (LIMIT[trip.edge.k] ?? 7) * m.want : m.want, aside = 0;
    if (m.kind === 'car') { const a = trip.at(9, SIDE.car, 3), bend = Math.abs(turn(Math.atan2(a.dx, a.dz) - m.heading)); top = Math.min(top, 11.5 - 7.5 * Math.min(1, bend / 1.0)); }
    // Keep behind whoever is in front, and pass a slow rider with room to spare.
    const mind = (x: number, z: number, speed: number, heading: number, rider: boolean, big: boolean) => {
      const dx = x - m.x, dz = z - m.z, ahead = dx * s + dz * c, left = dx * c - dz * s, same = Math.cos(heading - m.heading) > 0.3;
      if (m.kind === 'foot') { if (Math.abs(ahead) < 5 && Math.abs(left) < 1.3) aside = left > 0 ? 0.7 : -0.5; return; }
      if (ahead < -6 || ahead > 30) return;
      // Once beside a cyclist, finish passing whatever comes: swerving back would hit them.
      if (m.kind === 'car' && rider && same && ahead < 7 && left < -1.3 && left > -4) { aside = Math.max(-3.4, Math.min(-2.4, m.aside - 2.8 - left)); return; }
      if (m.kind === 'car' && rider && same && (ahead < 0 || (left > 0.9 && ahead < 14))) { aside = Math.max(aside, 0.4); if (ahead > 0) top = Math.min(top, speed + (ahead - TAIL) * 0.3); return; } // being passed
      if (m.kind === 'car' && rider && same && Math.abs(left) < 3 && !this.movers.some((o) => o !== m && o.trip && o.kind === 'car' && Math.abs((o.x - m.x) * s + (o.z - m.z) * c - 25) < 35 && Math.cos(o.heading - m.heading) < -0.3)) { if (ahead < 24) aside = -2.4; if (ahead > 0 && ahead < 18 && Math.abs(left) < 2.4) top = Math.min(top, speed + (ahead - TAIL) * 0.5); return; }
      // Meeting a cyclist on a narrow street: move over to the right and slow down.
      if (m.kind === 'car' && rider && !same && Math.cos(heading - m.heading) < -0.3 && ahead < 26 && left > -0.6 && left - m.aside < 2.5) { aside = Math.max(aside, Math.min(1.2, 2.5 - (left - m.aside))); if (ahead > 0) top = Math.min(top, 5); if (left > 1.2) return; }
      if (m.kind === 'bike' && rider && same && ahead < 2.5 && left < -0.5 && left > -3) { aside = -1.6; return; }
      if (m.kind === 'bike' && rider && same && Math.abs(left) < 1.6 && ahead < 12) { aside = ahead < 0 ? 0.6 : left > 0.3 ? 1 : -1.6; if (ahead > 0 && ahead < 5 && Math.abs(left) < 0.9) top = Math.min(top, speed + (ahead - 2.6)); return; }
      const room = (big ? 5.4 : m.kind === 'car' ? (rider && same ? TAIL : 4) : 2.2); if (ahead > 0 && Math.abs(left) < (m.kind === 'car' ? 1.9 : 0.8) && ahead < room + 4 + m.v * 1.6) top = Math.min(top, Math.max(0, (same ? speed : 0) + (ahead - room) * 0.7));
    };
    mind(v.x, v.z, v.speed, v.heading, !v.walking, false); 
    const alone = top;
    // Drivers who block each other for good are taken away once nobody sees it.
    if (m.kind === 'car' && m.stuck > 5) { const dx = m.x - v.x, dz = m.z - v.z, d = Math.hypot(dx, dz); if (d > 80 || (d > 12 && dx * Math.sin(v.heading) + dz * Math.cos(v.heading) < 0 && !v.walking)) return false; }
    if (m.stuck < 14) for (const o of this.movers) if (o !== m && o.trip && Math.abs(o.x - m.x) < 32 && Math.abs(o.z - m.z) < 32) {
      if (m.kind !== 'car' || o.kind !== 'car' || Math.abs(Math.cos(o.heading - m.heading)) >= 0.8) { mind(o.x, o.z, o.v, o.heading, false, o.kind === 'car'); continue; }
      // Where two cars cross, one lets the other go first; the other only minds one that stands in its way.
      const goes = m.number < o.number ? o.v : 0; if (!goes && o.v > 0.5) continue;
      top = yieldTo(m.v, top, (d) => trip.at(d, (e) => SIDE.car(e) + m.aside, 4), Array.from({ length: 8 }, (_, k) => o.trip!.at(goes * k * STEP, (e) => SIDE.car(e) + o.aside, 4)), [3.4, 3.0], 0);
    }
    if (m.kind !== 'foot' && !v.walking && v.speed > 0.5 && Math.hypot(v.x - m.x, v.z - m.z) < 60) {
      const path = v.path ?? Array.from({ length: 11 }, (_, k) => ({ x: v.x + Math.sin(v.heading) * v.speed * k * STEP, z: v.z + Math.cos(v.heading) * v.speed * k * STEP }));
      top = yieldTo(m.v, top, (d) => trip.at(d, (e) => SIDE[m.kind](e) + m.aside, m.kind === 'car' ? 4 : 1.6), path, m.kind === 'car' ? [3, 1.2] : [1.6, 0.5], top < alone ? 0 : 8);
    }
    // Close to a wall people keep to the middle of the path.
    if (m.kind === 'foot') { const p = trip.at(1.2, SIDE.foot, 1); if (this.walls.push(p.x, p.z, 0.4, this.out, m.y)) aside = -trip.edge.w * 0.45; }
    m.stuck = m.v < 0.3 && m.kind !== 'foot' ? m.stuck + dt : m.v > 2 ? 0 : m.stuck;
    m.v += Math.max(-6 * dt, Math.min((m.kind === 'car' ? 2 : 1.2) * dt, top - m.v)); m.v = Math.max(0, m.v); m.aside += (aside - m.aside) * Math.min(1, dt * 1.3);
    if (!trip.go(m.v * dt)) return false;
    const p = trip.at(0, (e) => SIDE[m.kind](e) + m.aside, m.kind === 'car' ? 4 : 1.6), was = m.heading; if (this.terrain.surface(p.x, p.z) === WATER && trip.edge.d == null) return false;
    m.x += (p.x - m.x) * Math.min(1, dt * 12); m.z += (p.z - m.z) * Math.min(1, dt * 12); m.heading += turn(Math.atan2(p.dx, p.dz) - m.heading) * Math.min(1, dt * 7);
    m.y += (this.terrain.ride(m.x, m.z, m.y) - m.y) * Math.min(1, dt * 14);
    if (m.bike) {
      const climb = (this.terrain.ride(m.x + s, m.z + c, m.y) - this.terrain.ride(m.x - s, m.z - c, m.y)) / 2; m.lean += (Math.max(-0.35, Math.min(0.35, (m.v * turn(m.heading - was)) / dt / 9.8)) - m.lean) * Math.min(1, dt * 5);
      m.bike.group.position.set(m.x, m.y, m.z); m.bike.group.rotation.y = m.heading; m.bike.update(dt, { speed: m.v, cadence: climb < -0.02 ? 0 : 62 + (m.number % 20), lean: m.lean, pitch: Math.atan(climb), steer: 0, hard: Math.max(0, climb * 8), stand: false });
    }
    m.walker?.update(dt, { x: m.x, y: m.y, z: m.z, heading: m.heading, tilt: 0, speed: m.v, vx: Math.sin(m.heading) * m.v, vz: Math.cos(m.heading) * m.v }, (x, z) => this.terrain.ride(x, z, m.y));
    return true;
  }
}

/** Hair or a cap, for a head shaped to wear a helmet. */
function hair(k: number): THREE.Object3D {
  const g = new THREE.Group(), cap = k % 4 === 1, m = new THREE.MeshStandardMaterial({ color: cap ? ['#26364f', '#8a2a2a', '#d9d6cc'][k % 3] : ['#2a1c12', '#6e4d2c', '#a98a55', '#1a1513', '#8b8a86'][k % 5], roughness: 0.85 }), long = !cap && k % 3 === 0;
  const shape = sculpt((x, y, z) => {
    let d = Math.max(ball(x, y, z, [0, 1.612, 0.222], [0.086, 0.100, 0.112]), 1.60 + (z > 0.235 ? (z - 0.235) * 0.62 : (z - 0.235) * 0.75) - y);
    if (cap) d = Math.min(d, Math.max(ball(x, y, z, [0, 1.622, 0.345], [0.072, 0.012, 0.07]), 0.3 - z)); if (long) d = melt(d, rod(x, y, z, [0, 1.60, 0.150], [0, 1.45, 0.120], 0.062, 0.034), 0.03); return d;
  }, [-0.11, 1.40, 0.05], [0.11, 1.74, 0.43], 0.007);
  const mesh = new THREE.Mesh(shape, m); mesh.castShadow = true; g.add(mesh); return g;
}

const BIRDS = 14, SWANS = 9;
class Birds {
  readonly group = new THREE.Group();
  private gulls: THREE.InstancedMesh; private swans: THREE.InstancedMesh; private flap: THREE.InstancedBufferAttribute;
  private fly = Array.from({ length: BIRDS }, (_, k) => ({ x: 1e9, z: 1e9, on: false, r: 12 + (k * 7) % 26, h: 9 + (k * 11) % 24, a: k, dir: k % 2 ? 1 : -1, beat: k * 1.7 }));
  private swim = Array.from({ length: SWANS }, (_, k) => ({ x: 1e9, z: 1e9, on: false, a: k * 1.9 }));
  private clock = 0;

  constructor(private t: Terrain) {
    const tint = (g: THREE.BufferGeometry, colour: (x: number, y: number, z: number) => string) => { const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, c = new THREE.Color(), out: number[] = [], look: number[] = []; for (let i = 0; i < p.count; i++) { c.set(colour(p.getX(i), p.getY(i), p.getZ(i))); out.push(c.r, c.g, c.b); look.push(0.75, 0); } for (const a of Object.keys(q.attributes)) if (a !== 'position' && a !== 'normal') q.deleteAttribute(a); q.setAttribute('color', new THREE.Float32BufferAttribute(out, 3)); q.setAttribute('aLook', new THREE.Float32BufferAttribute(look, 2)); return q; };
    const body = tint(sculpt((x, y, z) => melt(melt(ball(x, y, z, [0, 0, 0], [0.062, 0.06, 0.17]), ball(x, y, z, [0, 0.022, 0.18], [0.04, 0.042, 0.05]), 0.05), ball(x, y, z, [0, 0.01, -0.21], [0.05, 0.012, 0.09]), 0.05), [-0.1, -0.1, -0.33], [0.1, 0.1, 0.26], 0.014), () => '#f1f1ec');
    const beak = tint(new THREE.ConeGeometry(0.012, 0.06, 6).rotateX(Math.PI / 2).translate(0, 0.015, 0.25), () => '#d9a429'), p: number[] = [];
    // Each wing: a swept strip that tapers to the tip.
    const rib = (u: number) => { const x = 0.04 + u * 0.62, lead = 0.07 + 0.09 * Math.sin(Math.min(1, u * 2.2) * Math.PI * 0.5) - 0.24 * Math.max(0, u - 0.42) ** 1.2 * 1.6, wide = 0.17 * (1 - u ** 2.6) + 0.012; return [[x, 0.03, lead], [x, 0.03, lead - wide]]; };
    for (const e of [-1, 1]) for (let i = 0; i < 9; i++) { const [a, b] = rib(i / 9), [c, d] = rib((i + 1) / 9), f = (v: number[]) => [v[0] * e, v[1], v[2]]; p.push(...(e > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c]).flatMap(f)); }
    const wings = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); wings.computeVertexNormals();
    const gull = partsMaterial('gull'), make = gull.onBeforeCompile; gull.side = THREE.DoubleSide;
    gull.onBeforeCompile = (s, r) => { make.call(gull, s, r); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFlap;').replace('vLook = aLook;', 'vLook = aLook; { float out_ = max(0.0, abs(position.x) - 0.04), far = max(0.0, out_ - 0.26); transformed.y += out_ * 0.95 * aFlap - far * (0.55 + 0.75 * aFlap); }'); };
    this.gulls = new THREE.InstancedMesh(mergeGeometries([body, beak, tint(wings, (x) => (Math.abs(x) > 0.56 ? '#26282a' : '#b9bfc4'))])!, gull, BIRDS); this.flap = new THREE.InstancedBufferAttribute(new Float32Array(BIRDS), 1); this.gulls.geometry.setAttribute('aFlap', this.flap);
    const swan = tint(sculpt((x, y, z) => {
      let d = melt(ball(x, y, z, [0, 0.12, -0.05], [0.24, 0.20, 0.46]), ball(x, y, z, [0, 0.24, -0.42], [0.10, 0.07, 0.22]), 0.12); const n = [[0, 0.2, 0.32], [0, 0.42, 0.47], [0, 0.66, 0.42], [0, 0.82, 0.44]] as [number, number, number][];
      for (let i = 1; i < n.length; i++) d = melt(d, rod(x, y, z, n[i - 1], n[i], 0.062 - i * 0.008, 0.056 - i * 0.008), 0.05); return melt(d, rod(x, y, z, [0, 0.82, 0.45], [0, 0.785, 0.62], 0.05, 0.018), 0.02);
    }, [-0.32, -0.12, -0.7], [0.32, 0.95, 0.7], 0.026), (_x, y, z) => (z > 0.555 && y > 0.7 ? '#d8741f' : z > 0.525 && y > 0.7 ? '#1b1b1b' : '#f3f3ee'));
    this.swans = new THREE.InstancedMesh(swan, partsMaterial('car'), SWANS);
    for (const o of [this.gulls, this.swans]) { o.frustumCulled = false; o.castShadow = true; o.count = 0; this.group.add(o); }
  }

  private water(v: Viewer, near: number, far: number, space: number) {
    for (let k = 0; k < 12; k++) { const a = Math.random() * 7, d = near + Math.random() * (far - near), x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d; if ([[0, 0], [space, 0], [-space, 0], [0, space], [0, -space]].every(([i, j]) => this.t.surface(x + i, z + j) === WATER)) return { x, z }; }
    return null;
  }

  update(dt: number, v: Viewer, day: number) {
    this.clock += dt; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), one = new THREE.Vector3(1, 1, 1); let n = 0;
    for (const b of this.fly) {
      if (b.on && Math.hypot(b.x - v.x, b.z - v.z) > 260) b.on = false; if (!b.on && Math.random() < 0.05) { const w = this.water(v, 10, 190, 3); if (w) Object.assign(b, w, { on: true }); } if (!b.on || day < 0.3) continue;
      b.a += (b.dir * 7.5 * dt) / b.r; b.beat += dt * 9; const glide = Math.max(0, Math.sin(this.clock * 0.35 + b.r)) > 0.35 ? 0 : 1, x = b.x + Math.cos(b.a) * b.r, z = b.z + Math.sin(b.a) * b.r, dx = -Math.sin(b.a) * b.dir, dz = Math.cos(b.a) * b.dir, up = this.t.surface(x, z) === WATER ? 0 : Math.max(0, this.t.ground(x, z)) + 8;
      this.gulls.setMatrixAt(n, m.compose(new THREE.Vector3(x, Math.max(b.h, up) + 2.2 * Math.sin(b.a * 1.7 + b.r), z), q.setFromEuler(e.set(0, Math.atan2(dx, dz), b.dir * 0.5)), one)); this.flap.setX(n++, 0.22 + glide * 0.62 * Math.sin(b.beat));
    }
    this.gulls.count = n; this.gulls.instanceMatrix.needsUpdate = true; this.flap.needsUpdate = true; n = 0;
    for (const b of this.swim) {
      if (b.on && Math.hypot(b.x - v.x, b.z - v.z) > 200) b.on = false; if (!b.on && Math.random() < 0.05) { const w = this.water(v, 25, 150, 5); if (w) Object.assign(b, w, { on: true }); } if (!b.on) continue;
      const x = b.x + Math.sin(b.a) * 0.35 * dt, z = b.z + Math.cos(b.a) * 0.35 * dt, wet = this.t.surface(b.x + Math.sin(b.a) * 4, b.z + Math.cos(b.a) * 4) === WATER; if (wet) { b.x = x; b.z = z; b.a += 0.1 * Math.sin(this.clock * 0.2 + b.x) * dt; } else b.a += dt * 0.6;
      this.swans.setMatrixAt(n++, m.compose(new THREE.Vector3(b.x, -0.02 + 0.02 * Math.sin(this.clock * 1.3 + b.x), b.z), q.setFromEuler(e.set(0, b.a, 0)), one));
    }
    this.swans.count = n; this.swans.instanceMatrix.needsUpdate = true;
  }
}
