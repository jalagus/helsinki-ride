// Everyone else: traffic, cyclists, people walking and gulls; the birds on the water are in `waterfowl.ts`. Only those around the viewer exist.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CarSet, partsMaterial } from '../world/cars';
import type { Edge, World } from '../world/data';
import { WATER } from '../world/surfaces';
import type { Obstacles } from '../world/obstacles';
import type { Tracks } from '../world/tracks';
import type { Terrain } from '../world/terrain';
import { BikeModel } from './bikeModel';
import { cyclist, passer, townie } from './passers';
import { TownBike } from './townBike';
import { Pedestrian } from './pedestrian';
import { ball, melt, sculpt } from './sculpt';
import { type Bays, Waterfowl } from './waterfowl';
import { EARSHOT } from './sound';
import { Beams } from '../world/beams';
import { type At, Drive, footSide, type Kind, Trip, Ways } from './ways';


interface Mover { kind: Kind; trip: Trip | Drive | null; x: number; y: number; z: number; heading: number; v: number; want: number; aside: number; number: number; still: number; stuck: number; bike?: BikeModel | TownBike; walker?: Pedestrian; lean: number; /** Points every metre of the line ahead, as far as asked for in this frame. */ line: At[] }
export interface Viewer { x: number; z: number; speed: number; heading: number; walking: boolean; /** Where a rider will be, every STEP seconds from now. */ path?: { x: number; z: number }[] }
export const STEP = 0.4;

const COUNT = { car: 16, bike: 5, foot: 9 } as const;
/**
 * The speed to drive at so as not to meet the rider: `top` if that keeps clear, or else a slower or faster one that does.
 * `way` is the driver's own line, `d` metres on; `size` half the vehicle's length and width, `fast` how fast it may go to clear the way.
 * `other` is half the length and width of what comes along `path`, if its points say which way it looks; `need` the metres to keep between.
 */
export function yieldTo(v: number, top: number, way: (d: number) => { x: number; z: number; dx: number; dz: number }, path: { x: number; z: number; dx?: number; dz?: number }[], size: [number, number], fast = 8, other: [number, number] = [0, 0], need = 0.9): number {
  let best = top, most = -1;
  for (const want of [top, top * 0.6, 0, Math.max(top, fast)]) {
    let now = v, d = 0, room = 9;
    for (let k = 0; k < path.length && room > 0; k++) {
      if (k) { const next = want > now ? Math.min(want, now + 2 * STEP) : Math.max(want, now - 6 * STEP); d += ((now + next) / 2) * STEP; now = next; }
      const q = path[k], p = way(d), x = q.x - p.x, z = q.z - p.z, c = q.dx == null ? 0 : Math.abs(q.dx * p.dx + q.dz! * p.dz), s = q.dx == null ? 0 : Math.abs(q.dx * p.dz - q.dz! * p.dx);
      room = Math.min(room, Math.hypot(Math.max(0, Math.abs(x * p.dx + z * p.dz) - size[0] - other[0] * c - other[1] * s), Math.max(0, Math.abs(x * p.dz - z * p.dx) - size[1] - other[0] * s - other[1] * c)));
    }
    if (room > need) return want;
    if (room > most + 0.05) { most = room; best = want; }
  }
  return best;
}

/** How far behind a cyclist drivers stay until they can pass, metres: the camera rides in between. */
const TAIL = 13;
/** Metres: appear no closer than this, up to this far, and are forgotten beyond. */
const RING = { car: [150, 280, 340], bike: [90, 170, 220], foot: [55, 120, 160] } as const;
const LIMIT: Record<string, number> = { secondary: 11.5, tertiary: 11, residential: 7.8, living_street: 5 };
/** Half the length and width of each, metres. */
const BODY: Record<Kind, [number, number]> = { car: [2.4, 0.92], bike: [0.9, 0.3], foot: [0.25, 0.25] };
/** Classes of the ground that cars keep their wheels on: asphalt, setts, asphalt yards and paint. */
const CARRIAGEWAY = new Set([1, 3, 13, 16]);
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Life {
  readonly group = new THREE.Group();
  private ways: Record<Kind, Ways>;
  private movers: Mover[] = [];
  private cars: CarSet;
  private birds: Birds;
  /** Ducks, swans and geese. */
  readonly fowl: Waterfowl;
  private lamps: THREE.InstancedMesh;
  private beams = new Beams(COUNT.car);
  /** 0 to 1: how much of everyone there is. */
  amount = 1;
  /** 0 by day to 1 at night. */
  night = 0;
  /** Where feet and wheels leave their tracks. */
  marks?: Tracks;
  private last = { x: 1e9, z: 1e9 };
  private out = { x: 0, z: 0 };

  constructor(world: World, private terrain: Terrain, private walls: Pick<Obstacles, 'push'>, bays?: Bays) {
    // Some paths on the map run through houses and fences; nobody is sent there.
    const shut = (e: Edge) => { if (e.d != null) return false; for (let i = 1; i < e.p.length; i++) { const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8); for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n; if (walls.push(x, z, 0.3, this.out, terrain.ground(x, z))) return true; } } return false; };
    this.ways = { car: new Ways(world.edges, 'car'), bike: new Ways(world.edges, 'bike', shut), foot: new Ways(world.edges, 'foot', shut) };
    this.cars = new CarSet(terrain, COUNT.car, COUNT.car); this.birds = new Birds(terrain); this.fowl = new Waterfowl(world, terrain, walls, bays);
    this.lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), COUNT.car * 4); this.lamps.frustumCulled = false; this.lamps.count = 0; this.lamps.setColorAt(0, new THREE.Color());
    this.group.add(this.cars.group, this.birds.group, this.fowl.group, this.lamps, this.beams.mesh, this.beams.halos);
    const add = (kind: Kind, k: number, extra: Partial<Mover> = {}) => this.movers.push({ kind, trip: null, x: 0, y: 0, z: 0, heading: 0, v: 0, want: 0, aside: 0, number: k * 97 + 13, still: 0, stuck: 0, lean: 0, line: [], ...extra });
    for (let k = 0; k < COUNT.car; k++) add('car', k);
    let first: BikeModel | undefined; const shirts = ['#c0392b', '#e0e0da', '#2d6a4f', '#33415c', '#d08a2e', '#5c6f82', '#8c2f53', '#23272d', '#7f9b6b'];
    for (let k = 0, n = 0; k < COUNT.bike; k++) { if (townie(k)) continue; const bike = new BikeModel(first, 2, cyclist(n++)); first ??= bike; bike.setJersey(shirts[(k * 2 + 1) % shirts.length]); bike.group.visible = false; this.group.add(bike.group); add('bike', k, { bike }); }
    for (let k = 0; k < COUNT.foot; k++) { const walker = new Pedestrian(...passer(k)); walker.onStep = (x, z, h, side, v) => this.marks?.foot(x, z, h, side, v); this.group.add(walker.group); add('foot', k, { walker }); }
    // After the walkers, whose clothes they share.
    for (let k = 0; k < COUNT.bike; k++) { const who = townie(k); if (!who) continue; const bike = new TownBike(who, first!.straps); bike.group.visible = false; this.group.add(bike.group); add('bike', k, { bike }); }
  }

  /** Put someone on a way at a suitable distance; false if none was found this time. */
  private spawn(m: Mover, v: Viewer, close: boolean): boolean {
    const w = this.ways[m.kind], [lo, hi] = RING[m.kind];
    for (let k = 0; k < 60; k++) {
      const e = w.list[Math.floor(Math.random() * w.list.length)], s = Math.random() * w.length[e], dir = Math.random() < 0.5 === w.may({ e, dir: 1 }) ? 1 : -1, p = w.pose({ e, dir }, s), d = Math.hypot(p.x - v.x, p.z - v.z);
      if (d > hi || d < (close ? 22 : lo) || w.length[e] < 6 || !w.may({ e, dir })) continue;
      if (this.movers.some((o) => o !== m && o.trip && Math.hypot(o.x - p.x, o.z - p.z) < (m.kind === 'car' || (o.kind === 'car' && m.kind === 'bike') ? 22 : 7))) continue;
      m.trip = m.kind === 'foot' ? new Trip(w, { e, dir }, s) : new Drive(w, { e, dir }, s); m.line = []; m.want = m.kind === 'car' ? 0.85 + Math.random() * 0.25 : m.kind === 'bike' ? 4.4 + Math.random() * 3 : 1.15 + Math.random() * 0.45; m.v = m.kind === 'car' ? 6 : m.want; m.aside = m.still = m.stuck = m.lean = 0;
      const q = m.trip instanceof Drive ? m.trip.at(0) : m.trip.at(0, footSide, 2); if (m.kind !== 'car' && w.edges[e].d == null && this.walls.push(q.x, q.z, 0.35, this.out, this.terrain.ground(q.x, q.z))) { m.trip = null; continue; } m.x = q.x; m.z = q.z; m.heading = Math.atan2(q.dx, q.dz); m.y = this.terrain.ride(m.x, m.z, w.edges[e].d != null ? 60 : this.terrain.ground(m.x, m.z)); return true;
    }
    return false;
  }

  /** Does a circle touch a car on the move? If so, `out` is the shortest way clear of it. */
  bump(x: number, z: number, r: number, out: { x: number; z: number }): boolean {
    for (const m of this.movers) if (m.kind === 'car' && m.trip && Math.abs(m.x - x) < 4 && Math.abs(m.z - z) < 4) {
      const s = Math.sin(m.heading), c = Math.cos(m.heading), on = (x - m.x) * s + (z - m.z) * c, side = (x - m.x) * c - (z - m.z) * s, a = BODY.car[0] + r - Math.abs(on), b = BODY.car[1] + r - Math.abs(side);
      if (a <= 0 || b <= 0) continue;
      const u = a < b ? a * (on < 0 ? -1 : 1) : 0, w = a < b ? 0 : b * (side < 0 ? -1 : 1); out.x = s * u + c * w; out.z = c * u - s * w; return true;
    }
    return false;
  }

  update(dt: number, v: Viewer) {
    // While time stands still nobody new appears; a jump made then is noticed when it goes on.
    const jumped = dt > 0 && Math.hypot(v.x - this.last.x, v.z - this.last.z) > 60; if (dt > 0) this.last = { x: v.x, z: v.z };
    this.cars.begin(); this.beams.begin(); let lamps = 0; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), size = new THREE.Vector3(0.09, 0.05, 0.06), broad = new THREE.Vector3(), c0 = new THREE.Color();
    for (const m of this.movers) m.line.length = 0;
    for (const [i, m] of this.movers.entries()) {
      const [, , far] = RING[m.kind], own = m.bike?.group ?? m.walker?.group, wanted = (m.number - 13) / 97 < COUNT[m.kind] * this.amount;
      if (m.trip && (Math.hypot(m.x - v.x, m.z - v.z) > far || jumped || !wanted)) m.trip = null;
      // Not all at once: each looks for a place now and then.
      if (!m.trip && wanted && dt > 0 && (jumped || Math.random() < 0.04 + (i % 3) * 0.01)) this.spawn(m, v, jumped);
      if (own) own.visible = !!m.trip; if (!m.trip) continue;
      if (dt > 0 && !this.move(m, Math.min(dt, 0.1), v)) { m.trip = null; if (own) own.visible = false; continue; }
      const d = Math.hypot(m.x - v.x, m.z - v.z); m.walker?.distance(d); if (m.bike instanceof TownBike) m.bike.distance(d);
      if (m.kind === 'car') {
        const s = Math.sin(m.heading), c = Math.cos(m.heading), f = this.terrain.ride(m.x + s * 1.35, m.z + c * 1.35, m.y), b = this.terrain.ride(m.x - s * 1.35, m.z - c * 1.35, m.y);
        this.cars.put(m.x, m.z, m.heading, m.number, d, (f + b) / 2, [-Math.atan((f - b) / 2.7), 0]);
        if (this.night > 0.05) for (const [u, w, h, red] of CarSet.lamps(m.number).flatMap(([l, o, t], i) => [[l, o, t, i], [l, -o, t, i]])) { const glare = this.glare(m, v, d, red), wide = Math.max(1, d * 0.012), lx = m.x + s * u + c * w, ly = (f + b) / 2 + h, lz = m.z + c * u - s * w, facing = (glare - (red ? 3 : 9)) / (red ? 4 : 60);
          if (facing > 0.02) this.beams.halo(lx, ly, lz, (red ? 0.3 : 0.55) + d * 0.008, !!red, this.night * facing * (red ? 0.5 : 2.2));
          this.lamps.setMatrixAt(lamps, m4.compose(new THREE.Vector3(lx, ly, lz), q.setFromAxisAngle(UP, m.heading), broad.copy(size).multiplyScalar(wide))); this.lamps.setColorAt(lamps++, (red ? c0.set('#ff1408') : c0.set('#fff1d8')).multiplyScalar(this.night * glare)); }
        if (this.night > 0.05 && d < 130) this.beams.put(m.x, m.z, m.heading, m.y, this.night * Math.min(1, (130 - d) / 30), this.terrain);
      }
    }
    this.cars.end(); this.beams.end(); this.lamps.count = lamps; this.lamps.instanceMatrix.needsUpdate = true; this.lamps.instanceColor!.needsUpdate = true;
    this.birds.update(dt, v, 1 - this.night); this.fowl.update(dt, v, 1 - this.night);
  }

  /** The cars nearest to a place that can be heard there, closest first. */
  heard(x: number, z: number): { id: number; x: number; z: number; v: number; heading: number }[] {
    if (!this.amount) return [];
    return this.movers.filter((m) => m.kind === 'car' && m.trip && Math.hypot(m.x - x, m.z - z) < EARSHOT).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, 3).map((m) => ({ id: m.number, x: m.x, z: m.z, v: m.v, heading: m.heading }));
  }

  /** How strong a lamp looks: headlamps throw most of their light straight ahead, so they dazzle when a car comes towards you. */
  private glare(m: Mover, v: Viewer, d: number, red: number): number {
    const facing = (((v.x - m.x) * Math.sin(m.heading) + (v.z - m.z) * Math.cos(m.heading)) / Math.max(d, 1)) * (red ? -1 : 1);
    return red ? 3 + 4 * Math.max(0, facing) ** 4 : 9 + 60 * Math.max(0, facing) ** 10;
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

  /** The line of someone `d` metres on, worked out once a frame for each metre. */
  private way(m: Mover, d: number): At { const k = Math.min(60, Math.round(d)), t = m.trip!; return (m.line[k] ??= t instanceof Drive ? t.at(k, m.aside) : t.at(k, (e) => footSide(e) + m.aside, 1.6)); }

  /** Would a driver's wheels stay on the carriageway `aside` metres to the right of the lane? */
  private keeps(m: Mover, trip: Drive, aside: number): boolean {
    const w = BODY[m.kind][1]; return trip.edge.d != null || [1, 5, 9].every((d) => { const p = trip.at(d, aside), s = aside < 0 ? -w : w; return CARRIAGEWAY.has(this.terrain.surface(p.x - p.dz * s, p.z + p.dx * s)); });
  }

  /** Does `m` have to let `o` go first where their ways meet? */
  private after(m: Mover, o: Mover): boolean {
    if (m.kind !== o.kind) return m.kind === 'car' || o.kind === 'foot';
    const front = (a: Mover, b: Mover) => (b.x - a.x) * Math.sin(a.heading) + (b.z - a.z) * Math.cos(a.heading), mine = front(m, o) > 0.5, theirs = front(o, m) > 0.5;
    return mine === theirs ? m.number < o.number : mine;
  }

  private move(m: Mover, dt: number, v: Viewer): boolean {
    const s = Math.sin(m.heading), c = Math.cos(m.heading), trip = m.trip!, drive = trip instanceof Drive ? trip : null; let top = m.kind === 'car' ? (LIMIT[trip.edge.k] ?? 7) * m.want : m.want, aside = 0;
    // Slow enough for every bend in sight, braking gently before it.
    if (drive) for (let d = 0; d < 26; d += 2) top = Math.min(top, Math.sqrt((m.kind === 'car' ? 2.3 : 2.8) / (drive.bend(d) + 0.004) + 3 * Math.max(0, d - 2)));
    // Keep behind whoever is in front, and pass a slow rider with room to spare.
    const mind = (x: number, z: number, speed: number, heading: number, rider: boolean, big: boolean) => {
      const dx = x - m.x, dz = z - m.z, ahead = dx * s + dz * c, left = dx * c - dz * s, same = Math.cos(heading - m.heading) > 0.3;
      if (m.kind === 'foot') { if (ahead > -4 - (same ? speed * 1.6 : 0) && ahead < 5 + (same ? 0 : speed * 1.6) && Math.abs(left) < 1.3) { aside = left > 0 || !same ? 0.7 : -0.5; if (ahead > 0 && ahead < 1.3 && Math.abs(left) < 0.5) top *= 0.45; } return; }
      if (ahead < -6 || ahead > 30) return;
      // Once beside a cyclist, finish passing whatever comes: swerving back would hit them.
      if (m.kind === 'car' && rider && same && ahead < 7 && left < -1.3 && left > -4) { aside = Math.max(-3.4, Math.min(-2.4, m.aside - 2.8 - left)); return; }
      if (m.kind === 'car' && rider && same && (ahead < 0 || (left > 0.9 && ahead < 14))) { aside = Math.max(aside, 0.4); if (ahead > 0) top = Math.min(top, speed + (ahead - TAIL) * 0.3); return; } // being passed
      if (m.kind === 'car' && rider && same && Math.abs(left) < 3 && !this.movers.some((o) => o !== m && o.trip && o.kind === 'car' && Math.abs((o.x - m.x) * s + (o.z - m.z) * c - 25) < 35 && Math.cos(o.heading - m.heading) < -0.3)) { if (ahead < 24) aside = [-2.4, -2.1].find((a) => this.keeps(m, drive!, a)) ?? 0; if (ahead > 0 && ahead < 18 && Math.abs(left) < 2.4) top = Math.min(top, speed + (ahead - TAIL) * 0.5); return; }
      // Meeting a cyclist on a narrow street: move over to the right and slow down.
      if (m.kind === 'car' && rider && !same && Math.cos(heading - m.heading) < -0.3 && ahead < 26 && left > -0.6 && left - m.aside < 2.5) { aside = Math.max(aside, Math.min(1.2, 2.5 - (left - m.aside))); if (ahead > 0) top = Math.min(top, 5); if (left > 1.2) return; }
      if (m.kind === 'bike' && rider && same && ahead < 2.5 && left < -0.5 && left > -3) { aside = -1.6; return; }
      if (m.kind === 'bike' && rider && same && Math.abs(left) < 1.6 && ahead < 12) { aside = ahead < 0 ? 0.6 : left > 0.3 ? 1 : -1.6; if (ahead > 0 && ahead < 5 && Math.abs(left) < 0.9) top = Math.min(top, speed + (ahead - 2.6)); return; }
      const room = (big ? 6.4 : m.kind === 'car' ? (rider && same ? TAIL : 4) : 2.2); if (ahead > 0 && Math.abs(left) < (m.kind === 'car' ? 1.9 : 0.8) && ahead < room + 4 + m.v * 1.6) top = Math.min(top, Math.max(0, (same ? speed : 0) + (ahead - room) * 0.7));
    };
    mind(v.x, v.z, v.speed, v.heading, !v.walking, false); 
    const alone = top;
    // Drivers who block each other for good are taken away once nobody sees it.
    if (m.kind === 'car' && m.stuck > 5) { const dx = m.x - v.x, dz = m.z - v.z, d = Math.hypot(dx, dz); if (d > 80 || (d > 12 && dx * Math.sin(v.heading) + dz * Math.cos(v.heading) < 0 && !v.walking)) return false; }
    let meets = false;
    if (m.stuck < (m.kind === 'bike' ? 4 : 14)) for (const o of this.movers) if (o !== m && o.trip && Math.abs(o.x - m.x) < 32 && Math.abs(o.z - m.z) < 32) {
      const same = Math.cos(o.heading - m.heading), dx = o.x - m.x, dz = o.z - m.z, on = dx * s + dz * c, left = dx * c - dz * s;
      if (m.kind === 'foot' || same > 0.8 || (same < -0.8 && o.kind !== 'car')) mind(o.x, o.z, o.v, o.heading, false, o.kind === 'car'); if (m.kind === 'foot') continue;
      if (same > 0.8 && Math.abs(left) < 1.7 && on > 0) continue; // behind them
      if (o.kind === 'car' && same < -0.5 && on > -4 && on < 40 && Math.abs(left) < 6) meets = true;
      // Two cars that meet in a narrow street both keep well to the right.
      if (m.kind === 'car' && o.kind === 'car' && same < -0.8 && on > -4 && on < 26 && left > 0 && left - m.aside < 2.5) { aside = Math.max(aside, Math.min(0.7, (2.5 - left + m.aside + o.aside) / 2)); top = Math.min(top, 5.5); }
      // Where two ways cross or join, one lets the other go first; that one only minds someone who stands in its way or is about to hit it.
      const wait = this.after(m, o); if (!wait && same < -0.8) continue; const goes = wait || o.v > 0.5 ? o.v : 0;
      top = yieldTo(m.v, top, (d) => this.way(m, d), Array.from({ length: wait || !goes ? 9 : 4 }, (_, k) => this.way(o, goes * k * STEP)), BODY[m.kind], 0, BODY[o.kind], o.kind === 'foot' ? 0.6 : same < -0.8 ? 0.2 : 0.4);
    }
    if (m.kind !== 'foot' && !v.walking && v.speed > 0.5 && Math.hypot(v.x - m.x, v.z - m.z) < 60) {
      const path = v.path ?? Array.from({ length: 11 }, (_, k) => ({ x: v.x + Math.sin(v.heading) * v.speed * k * STEP, z: v.z + Math.cos(v.heading) * v.speed * k * STEP }));
      top = yieldTo(m.v, top, (d) => this.way(m, d), path, m.kind === 'car' ? [3, 1.2] : [1.6, 0.5], top < alone ? 0 : 8);
    }
    // Past a parked car, a trunk or a post they swing towards the middle.
    if (drive && trip.edge.d == null && aside >= 0) { while (aside > 0 && !this.keeps(m, drive, aside)) aside = Math.max(0, aside - 0.2); const wide = BODY[m.kind][1] + 0.12; aside = (meets ? [aside, 0, -0.3] : [aside, 0, -0.5, -1, -1.6]).find((a) => [2, 5, 8].every((d) => { const p = drive.at(d, a); return !this.walls.push(p.x, p.z, wide, this.out, m.y); })) ?? 0; }
    // Past a wall, a trunk, a post or the kerb of a street people take the side of the path that is free.
    if (!drive) { const w = trip.edge.w, free = [aside, 0, -w * 0.25 - 0.1, -w * 0.5 - 0.1, -w * 0.75, -w - 0.2].find((a) => [0.8, 2.2].every((d) => { const p = (trip as Trip).at(d, (e) => footSide(e) + a, 1), road = (q: At) => trip.edge.d == null && [1, 16].includes(this.terrain.surface(q.x, q.z)); return !this.walls.push(p.x, p.z, 0.36, this.out, m.y) && (!road(p) || road((trip as Trip).at(d, () => 0, 1))); })); aside = free ?? -w * 0.5 - 0.1; }
    m.stuck = m.v < 0.3 && m.kind !== 'foot' ? m.stuck + dt : m.v > 2 ? 0 : m.stuck;
    m.v += Math.max(-6 * dt, Math.min((m.kind === 'car' ? 2 : 1.2) * dt, top - m.v)); m.v = Math.max(0, m.v); m.aside += (aside - m.aside) * Math.min(1, dt * 1.3);
    if (!drive) {
      // People walk the way they face: they turn towards their line instead of being moved onto it.
      const path = trip as Trip, side = (e: Edge) => footSide(e) + m.aside, to = path.at(1.3 + m.v * 0.6, side, 1.6), off = turn(Math.atan2(to.x - m.x, to.z - m.z) - m.heading);
      m.heading += Math.max(-1.8 * dt, Math.min(1.8 * dt, off * Math.min(1, dt * 3.5)));
      const v_ = m.v * Math.max(0.35, Math.cos(off)), vx = Math.sin(m.heading) * v_, vz = Math.cos(m.heading) * v_; m.x += vx * dt; m.z += vz * dt;
      if (trip.edge.d == null) for (let k = 0; k < 3 && this.walls.push(m.x, m.z, 0.24, this.out, m.y); k++) { m.x += this.out.x; m.z += this.out.z; }
      const by = path.at(0, side, 1.6), far = (m.x - by.x) * by.dx + (m.z - by.z) * by.dz; m.stuck = far < v_ * dt * 0.2 ? m.stuck + dt : Math.max(0, m.stuck - dt * 2);
      // Who cannot get on for good is taken away once nobody sees it.
      if (m.stuck > 3 && (Math.hypot(m.x - v.x, m.z - v.z) > 70 || (m.x - v.x) * Math.sin(v.heading) + (m.z - v.z) * Math.cos(v.heading) < -4)) return false;
      if (!trip.go(Math.max(0, Math.min(v_ * dt * 2, far)))) return false;
      if (this.terrain.surface(m.x, m.z) === WATER && trip.edge.d == null) return false;
      m.y += (this.terrain.ride(m.x, m.z, m.y) - m.y) * Math.min(1, dt * 14);
      m.walker!.update(dt, { x: m.x, y: m.y, z: m.z, heading: m.heading, tilt: 0, speed: v_, vx, vz }, (x, z) => this.terrain.foot(x, z, m.y));
      return true;
    }
    if (!trip.go(m.v * dt)) return false;
    const p = drive.at(0, m.aside), was = m.heading; if (this.terrain.surface(p.x, p.z) === WATER && trip.edge.d == null) return false;
    m.x = p.x; m.z = p.z; m.heading = Math.atan2(p.dx, p.dz);
    m.y += (this.terrain.ride(m.x, m.z, m.y) - m.y) * Math.min(1, dt * 14);
    if (m.bike) {
      const climb = (this.terrain.ride(m.x + s, m.z + c, m.y) - this.terrain.ride(m.x - s, m.z - c, m.y)) / 2; m.lean += (Math.max(-0.35, Math.min(0.35, (m.v * turn(m.heading - was)) / dt / 9.8)) - m.lean) * Math.min(1, dt * 5);
      this.marks?.wheel(m, m.x - s * 0.5, m.z - c * 0.5); m.bike.group.position.set(m.x, m.y, m.z); m.bike.group.rotation.y = m.heading; m.bike.update(dt, { speed: m.v, rest: true, ground: (left, on) => this.terrain.ride(m.x + c * left + s * on, m.z - s * left + c * on, m.y) - m.y, cadence: climb < -0.02 || (m.v < 0.4 && top < 0.4) ? 0 : 62 + (m.number % 20), lean: m.lean, pitch: Math.atan(climb), steer: 0, hard: Math.max(0, climb * 8), stand: false });
    }
    return true;
  }
}

const BIRDS = 14;
class Birds {
  readonly group = new THREE.Group();
  private gulls: THREE.InstancedMesh; private flap: THREE.InstancedBufferAttribute;
  private fly = Array.from({ length: BIRDS }, (_, k) => ({ x: 1e9, z: 1e9, on: false, r: 12 + (k * 7) % 26, h: 9 + (k * 11) % 24, a: k, dir: k % 2 ? 1 : -1, beat: k * 1.7 }));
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
    for (const o of [this.gulls]) { o.frustumCulled = false; o.castShadow = true; o.count = 0; this.group.add(o); }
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
    this.gulls.count = n; this.gulls.instanceMatrix.needsUpdate = true; this.flap.needsUpdate = true;
  }
}
