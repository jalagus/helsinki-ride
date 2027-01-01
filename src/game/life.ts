// Everyone else: traffic, cyclists, people walking and gulls; the birds on the water are in `waterfowl.ts`. Only those around the viewer exist.
import { FLAG, named } from '../draw/kinds';
import { begin, type Later, type Parts } from '../world/parts';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CarSet, partsMaterial } from '../world/cars';
import type { Edge, World } from '../world/data';
import { WATER } from '../world/surfaces';
import type { Obstacles } from '../world/obstacles';
import type { Far } from '../world/farShore';
import { FarGround, knownEdge } from '../world/farShore';
import type { Facts } from '../world/facts';
import type { Signals } from '../world/signals';
import type { Tracks } from '../world/tracks';
import type { Terrain } from '../world/terrain';
import { BikeModel } from './bikeModel';
import { Drivers } from './driver';
import { cyclist, FEW, passer, townie } from './passers';
import { TownBike } from './townBike';
import { Pedestrian } from './pedestrian';
import { ball, melt, sculpt } from './sculpt';
import { type Bays, Waterfowl } from './waterfowl';
import { EARSHOT, type Heard } from './sound';
import { Beams } from '../world/beams';
import { type At, Drive, footSide, type Kind, RIM, Trip, Ways } from './ways';
import type { Heavy } from '../world/trams';

interface Mover { kind: Kind; trip: Trip | Drive | null; x: number; y: number; z: number; heading: number; v: number; want: number; aside: number; number: number; still: number; stuck: number; /** Which way their lane goes, how fast they gain speed, and how fast they move to the right of their lane: the nose points where all of it leads. */ course: number; push: number; slip: number; /** Seconds the player and they have been in each other's way; metres still to back off, and seconds to wait after it. */ jam: number; back: number; rest: number; /** Whether they moved backwards in the last frame, and how many metres of it they have done. */ backing?: boolean; made?: number; /** Seconds for which someone on foot slips sideways through a knot of people. */ slim?: number; /** Are they on their way to a red light? */ red?: boolean; /** For whom, and how far right of their lane that takes them. */ foe: { x: number; z: number; heading: number } | null; off: number; /** The way over the land beyond the map, for a car that has left it in plain view. */ beyond: { x: number; z: number }[] | null; /** Which way a wall pushes someone on foot, and for how long they mind it. */ press?: { x: number; z: number; t: number }; /** How far the nose is turned right of the lane, radians. */ yaw: number; /** Seconds spent letting others go first. */ gave: number; /** Who stands in their way now, if anyone. */ by: unknown; bike?: BikeModel | TownBike; walker?: Pedestrian; lean: number; /** Points every metre of the line ahead, as far as asked for in this frame. */ line: At[] }
export interface Viewer { x: number; z: number; speed: number; heading: number; walking: boolean; /** Where the picture is taken from and which way it looks, if not from just behind. */ eye?: { x: number; y: number; z: number }; look?: number; /** The bike that the player has left standing. */ bike?: { x: number; z: number; heading: number } | null; /** Where a rider will be, every STEP seconds from now. */ path?: { x: number; z: number }[]; }
export const STEP = 0.4;

export const COUNT = { car: 16, bike: 5, foot: 9 } as const;
/**
 * The speed to drive at so as not to meet the rider: `top` if that keeps clear, or else a slower or faster one that does.
 * `way` is the driver's own line, `d` metres on; `size` half the vehicle's length and width, `fast` how fast it may go to clear the way.
 * `other` is half the length and width of what comes along `path`, if its points say which way it looks; `need` the metres to keep between. `held`: somebody ahead sets the speed.
 */
export function yieldTo(v: number, top: number, way: (d: number) => { x: number; z: number; dx: number; dz: number }, path: { x: number; z: number; dx?: number; dz?: number }[], size: [number, number], fast = 8, other: [number, number] = [0, 0], need = 0.9, held = false): number {
  let best = top, most = -1;
  const roomAt = (want: number) => {
    let now = v, d = 0, room = 9;
    for (let k = 0; k < path.length && room > 0; k++) {
      if (k) { const next = want > now ? Math.min(want, now + 2 * STEP) : Math.max(want, now - 4.5 * STEP); d += ((now + next) / 2) * STEP; now = next; }
      const q = path[k], p = way(d), x = q.x - p.x, z = q.z - p.z, c = q.dx == null ? 0 : Math.abs(q.dx * p.dx + q.dz! * p.dz), s = q.dx == null ? 0 : Math.abs(q.dx * p.dz - q.dz! * p.dx);
      room = Math.min(room, Math.hypot(Math.max(0, Math.abs(x * p.dx + z * p.dz) - size[0] - other[0] * c - other[1] * s), Math.max(0, Math.abs(x * p.dz - z * p.dx) - size[1] - other[0] * s - other[1] * c)));
    }
    return room;
  };
  for (const want of [top, top * 0.6, 0, Math.max(top, fast)]) {
    // Behind somebody who slows down one is slower halfway than one thought, and ends up standing across the way: go only if there is room then too.
    const room = held && want > 0 ? Math.min(roomAt(want), roomAt(want * 0.5)) : roomAt(want);
    if (room > need) return want;
    if (room > most + 0.05) { most = room; best = want; }
  }
  return best;
}

/** Metres between two outlines, given by middle, direction and half their length and width; below 0 where they overlap. */
export function apart(p: At, a: readonly [number, number], q: At, b: readonly [number, number]): number {
  const x = q.x - p.x, z = q.z - p.z, c = Math.abs(p.dx * q.dx + p.dz * q.dz), s = Math.abs(p.dx * q.dz - p.dz * q.dx);
  return Math.max(Math.abs(x * p.dx + z * p.dz) - a[0] - b[0] * c - b[1] * s, Math.abs(x * p.dz - z * p.dx) - a[1] - b[0] * s - b[1] * c, Math.abs(x * q.dx + z * q.dz) - b[0] - a[0] * c - a[1] * s, Math.abs(x * q.dz - z * q.dx) - b[1] - a[0] * s - a[1] * c);
}
/**
 * How fast to come up to somewhere a tram is about to pass: Infinity if nothing is in the way, or the tram is far enough off to go first.
 * `way` is the own line, `sweep` where the tram will be, `lap` seconds between; `pace` is how fast one gets across, `keep` the metres to leave.
 */
export function tramAhead(way: (d: number) => At, size: readonly [number, number], sweep: At[], lap: number, half: readonly [number, number], pace: number, keep: number, look = 16): number {
  // Whoever is on the rails already goes on, off them.
  if (sweep.some((q) => apart(way(0), size, q, half) < keep)) return Infinity;
  let from = -1, to = -1, soon = 99;
  for (let d = 1; d <= look; d++) { const k = sweep.findIndex((q) => apart(way(d), size, q, half) < keep); if (k < 0) { if (from >= 0) break; continue; } if (from < 0) from = d; to = d; soon = Math.min(soon, k); }
  return from < 0 || (to < look && (to + 1) / pace < soon * lap - 1.5) ? Infinity : Math.sqrt(2 * 2.5 * Math.max(0, from - 1.6));
}
const place = (o: { x: number; z: number; heading: number }): At => ({ x: o.x, z: o.z, dx: Math.sin(o.heading), dz: Math.cos(o.heading) });

/** How sharply those turn who leave the map, radians a metre. */
const BEND = 0.09;
/** How far behind a cyclist drivers stay until they can pass, metres: the camera rides in between. */
const TAIL = 13;
/** Seconds in one spot among others who do not move until the player turns round. */
const PATIENCE = 20;
/** Streets in which few cars are about. */
const SMALL = new Set(['residential', 'living_street', 'service', 'unclassified']);
/** Metres: out of sight they appear no closer than the first; in plain view only beyond the second, where nobody can tell; up to the third, and they are forgotten beyond the last. Whoever is behind one and out of sight is forgotten from the fourth on. */
const RING = { car: [80, 290, 350, 200, 420], bike: [55, 200, 260, 130, 320], foot: [30, 150, 200, 80, 250] } as const;
const LIMIT: Record<string, number> = { motorway: 20, motorway_link: 13, secondary: 11.5, tertiary: 11, residential: 7.8, living_street: 5 };
/** Half the length and width of each, metres. */
const BODY: Record<Kind, [number, number]> = { car: [2.4, 0.92], bike: [0.9, 0.3], foot: [0.25, 0.25] };
/** A place on a line for someone whose nose points off it by `yaw`: compare where they are with where they will be only like this. */
const nosed = (p: At, yaw: number): At => { const s = Math.sin(yaw), c = Math.cos(yaw); return { ...p, dx: p.dx * c - p.dz * s, dz: p.dz * c + p.dx * s }; };
/** Classes of the ground that cars keep their wheels on: asphalt, setts, asphalt yards and paint. */
const CARRIAGEWAY = new Set([1, 3, 13, 16]);
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Some paths on the map run through houses and fences; nobody is sent there. */
export function blocked(walls: Pick<Obstacles, 'push'>, terrain: Pick<Terrain, 'ground'>) {
  const out = { x: 0, z: 0 };
  return (e: Edge) => { if (e.d != null) return false; for (let i = 1; i < e.p.length; i++) { const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8); for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n; if (walls.push(x, z, 0.3, out, terrain.ground(x, z))) return true; } } return false; };
}
/** What was worked out about the whole world; without `car` the ways that lead cars nowhere are looked for. */
export interface Known { /** Make only those who are about on Low. */ few?: boolean; shut: Partial<Facts['shut']> & Pick<Facts['shut'], 'bike' | 'foot'>; far: Far; rim?: Facts['rim'] }
const AROUND = Array.from({ length: 12 }, (_, k) => [Math.sin((k * Math.PI) / 6), Math.cos((k * Math.PI) / 6)]);
/** What cars need to know of the land beyond the world, on which they drive away. */
export function edgeOf(data: Far, known?: Facts['rim']) {
  const ground = new FarGround(data, known && knownEdge(known)), rim = (x: number, z: number) => { for (let r = 0; r <= RIM + 15; r += 5) if (AROUND.some(([a, b]) => !ground.within(x + a * r, z + b * r))) return r; return Infinity; };
  return { data, ground, rim };
}

export class Life {
  /** Trams: nobody passes them on their own side, and they are solid. */
  heavy: Heavy[] = [];
  /** Traffic lights, if this map has any. */
  signals?: Pick<Signals, 'hold'>;
  readonly group = new THREE.Group();
  private ways!: Record<Kind, Ways>;
  private movers: Mover[] = [];
  private cars!: CarSet;
  private drivers = new Drivers(COUNT.car);
  private birds!: Birds;
  /** Ducks, swans and geese. */
  fowl!: Waterfowl;
  private lamps!: THREE.InstancedMesh;
  private beams = new Beams(COUNT.car + 16);
  /** 0 to 1: how much of everyone there is. */
  amount = 1;
  /** 0 by day to 1 at night. */
  night = 0; /** How thick mist is, 0 to 1: lamps have a glow round them in it also after sunrise. */ mist = 0;
  private get haloed() { return Math.max(this.night, 0.45 * this.mist); }
  /** Where feet and wheels leave their tracks. */
  marks?: Tracks;
  private last = { x: 1e9, z: 1e9 };
  private out = { x: 0, z: 0 };
  /** Seconds that the player has not moved. */
  private stood = 0;

  private far?: { data: Far; ground: FarGround; /** Metres to the edge of the world, up to RIM and a bit. */ rim(x: number, z: number): number };

  /** Gulls are seen from afar and fly anywhere. */
  get gulls() { return this.birds.group; }
  constructor(world: World, private terrain: Terrain, private walls: Pick<Obstacles, 'push'> & Partial<Pick<Obstacles, 'hides' | 'indoors'>>, bays?: Bays, later?: Later, known?: Known) { begin(this.raise(world, terrain, walls, bays, known), later); }
  private *raise(world: World, terrain: Terrain, walls: Life['walls'], bays?: Bays, known?: Known): Parts {
    if (known?.far) this.far = edgeOf(known.far, known.rim);
    const barred = known ? { bike: new Set(known.shut.bike.map((i) => world.edges[i])), foot: new Set(known.shut.foot.map((i) => world.edges[i])) } : null, shut = blocked(walls, terrain);
    this.ways = { car: new Ways([...world.edges, ...(world.drives ?? [])], 'car', undefined, { rim: this.far?.rim, closed: known?.shut.car }), bike: new Ways(world.edges, 'bike', barred ? (e) => barred.bike.has(e) : shut), foot: new Ways(world.edges, 'foot', barred ? (e) => barred.foot.has(e) : shut) }; this.checked = !!known?.shut.car;
    this.cars = new CarSet(terrain, COUNT.car, COUNT.car); this.birds = new Birds(terrain); yield; { const later: Later = {}; this.fowl = new Waterfowl(world, terrain, walls, bays, later); yield* later.rest!; }
    this.lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6), named(new THREE.MeshBasicMaterial({ toneMapped: false }), 'plain', { flags: FLAG.plain.light }), COUNT.car * 4); this.lamps.frustumCulled = false; this.lamps.count = 0; this.lamps.userData.who = new Int32Array(COUNT.car * 4); this.lamps.setColorAt(0, new THREE.Color());
    this.group.add(this.cars.group, this.drivers.mesh, this.birds.group, this.fowl.group, this.lamps, this.beams.mesh, this.beams.halos);
    for (let k = 0; k < COUNT.car; k++) this.join('car', k);
    this.few = !!known?.few; yield* this.folk(0, this.few ? FEW : 1);
  }
  /** Are those missing who are about only on Medium and above? */
  few = false; private first?: BikeModel;
  /** Make them now. Their shapes have to be ready (`redress`). */
  *fill(): Parts { yield* this.folk(FEW, 1); this.few = false; }
  /** The other way: those who are not about on Low go. Returns what was drawn of them; their shapes are the caller's to give back, for some of those who stay may wear the same. */
  thin(): THREE.Object3D[] {
    const gone: THREE.Object3D[] = [], stays = (m: Mover) => { const own = m.bike?.group ?? m.walker?.group; if (!own || (m.number - 13) / 97 < COUNT[m.kind] * FEW) return true; this.quit(m); own.removeFromParent(); gone.push(own); return false; };
    this.movers = this.movers.filter(stays); this.few = true; return gone;
  }
  private join = (kind: Kind, k: number, extra: Partial<Mover> = {}) => this.movers.push({ kind, trip: null, x: 0, y: 0, z: 0, heading: 0, v: 0, want: 0, aside: 0, number: k * 97 + 13, still: 0, stuck: 0, course: 0, push: 0, slip: 0, jam: 0, back: 0, rest: 0, foe: null, off: 0, beyond: null, yaw: 0, gave: 0, by: null, lean: 0, line: [], ...extra });
  /** Those on bikes and on foot, from one share of them to another. */
  private *folk(from: number, to: number): Parts {
    const add = this.join, ours = (k: number, n: number) => k >= n * from && k < n * to, shirts = ['#c0392b', '#e0e0da', '#2d6a4f', '#33415c', '#d08a2e', '#5c6f82', '#8c2f53', '#23272d', '#7f9b6b'];
    for (let k = 0, n = 0; k < COUNT.bike; k++) { if (townie(k)) continue; const who = cyclist(n++); if (!ours(k, COUNT.bike)) continue; const bike = new BikeModel(this.first, 2, who); this.first ??= bike; bike.setJersey(shirts[(k * 2 + 1) % shirts.length]); bike.group.visible = false; this.group.add(bike.group); add('bike', k, { bike }); yield; }
    for (let k = 0; k < COUNT.foot; k++) { if (!ours(k, COUNT.foot)) continue; yield; const walker = new Pedestrian(...passer(k)); walker.onStep = (x, z, h, side, v) => this.marks?.foot(x, z, h, side, v); walker.group.visible = false; this.group.add(walker.group); add('foot', k, { walker }); }
    // After the walkers, whose clothes they share.
    for (let k = 0; k < COUNT.bike; k++) { const who = townie(k); if (!who || !ours(k, COUNT.bike)) continue; yield; const bike = new TownBike(who, this.first!.straps); bike.group.visible = false; this.group.add(bike.group); add('bike', k, { bike }); }
  }

  /** The lamps of a car whose middle stands at height `y`, the soft light round them and what they throw on the road; the glowing pieces go in from number `lamps`, and the next free one comes back. */
  shine(m: Pick<Mover, 'x' | 'y' | 'z' | 'heading' | 'number'>, y: number, v: Viewer, d: number, lamps: number): number {
    const s = Math.sin(m.heading), c = Math.cos(m.heading), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), size = new THREE.Vector3(0.09, 0.05, 0.06), broad = new THREE.Vector3(), c0 = new THREE.Color();
    if (this.haloed > 0.05) for (const [u, w, h, red] of CarSet.lamps(m.number).flatMap(([l, o, t], i) => [[l, o, t, i], [l, -o, t, i]])) { const id = m.number * 4 + (red ? 2 : 0) + (w < 0 ? 1 : 0), glare = this.glare(m, v, d, red), wide = Math.max(1, d * 0.012), lx = m.x + s * u + c * w, ly = y + h, lz = m.z + c * u - s * w, facing = (glare - (red ? 3 : 9)) / (red ? 4 : 60);
      if (facing > 0.02) this.beams.halo(lx, ly, lz, (red ? 0.3 : 0.55) + d * 0.008, !!red, this.haloed * facing * (red ? 0.5 : 2.2));
      if (this.night <= 0.05) continue; (this.lamps.userData.who as Int32Array)[lamps] = id; this.lamps.setMatrixAt(lamps, m4.compose(new THREE.Vector3(lx, ly, lz), q.setFromAxisAngle(UP, m.heading), broad.copy(size).multiplyScalar(wide))); this.lamps.setColorAt(lamps++, (red ? c0.set('#ff1408') : c0.set('#fff1d8')).multiplyScalar(this.night * glare)); }
    if (this.night > 0.05 && d < 130) this.beams.put(m.x, m.z, m.heading, m.y, this.night * Math.min(1, (130 - d) / 30), this.terrain, 4.2);
    return lamps;
  }

  /** Could the player see someone there? Whoever is too far off to notice, behind the picture or behind houses and hills could come or go. */
  private seen(v: Viewer, x: number, z: number, y: number, kind: Kind): boolean {
    const s = Math.sin(v.heading), c = Math.cos(v.heading), back = v.walking ? 0 : 4.6, eye = v.eye ?? { x: v.x - s * back, y: this.terrain.ride(v.x, v.z, 60) + (v.walking ? 1.68 : 2.3), z: v.z - c * back }, dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz), look = v.look ?? v.heading;
    if (d > RING[kind][1]) return false; if (d > 45 && (dx * Math.sin(look) + dz * Math.cos(look)) / d < 0.3) return false; if (!this.walls.hides || d < 3) return true;
    // Not the middle alone: an arm or a bonnet must not stick out from behind the corner either.
    const half = kind === 'car' ? 3 : 1.3, floor = (u: number, w: number) => this.terrain.ground(u, w); for (const k of [0, half, -half]) if (!this.walls.hides(eye, { x: x - (dz / d) * k, y: y + 1.75, z: z + (dx / d) * k }, floor)) return true;
    return false;
  }

  /** Put someone on a way at a suitable distance; false if none was found this time. */
  private spawn(m: Mover, v: Viewer, close: boolean): boolean {
    const w = this.ways[m.kind], [lo, , hi] = RING[m.kind];
    for (let k = 0; k < 60; k++) {
      // Near ones first, as long as there is somewhere out of sight; more of them ahead than behind.
      const to = k < 36 ? RING[m.kind][3] : hi, a = (Math.random() + Math.random() - 1) * Math.PI * (v.walking ? 1.5 : 1) + v.heading, r = Math.sqrt(Math.random()) * to, at = w.some(v.x + Math.sin(a) * r, v.z + Math.cos(a) * r); if (!at) continue;
      const { e } = at, dir = Math.random() < 0.5 === w.may({ e, dir: 1 }) ? 1 : -1, s = dir > 0 ? at.s : w.length[e] - at.s, p = w.pose({ e, dir }, s), d = Math.hypot(p.x - v.x, p.z - v.z);
      if (d > hi || d < (close ? 22 : lo) || w.length[e] < 6 || !w.may({ e, dir })) continue;
      if (this.movers.some((o) => o !== m && o.trip && Math.hypot(o.x - p.x, o.z - p.z) < (m.kind === 'car' || o.kind === 'car' ? Math.max(22, o.v * 3.5) : 7))) continue;
      // A few cars fill a small street, where two can hardly pass each other: more of them only stand in each other's way.
      if (m.kind === 'car' && SMALL.has(w.edges[e].k) && this.movers.filter((o) => o !== m && o.kind === 'car' && o.trip && Math.hypot(o.x - p.x, o.z - p.z) < 90).length > 2) continue;
      if (this.heavy.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < o.half[0] + (m.kind === 'foot' ? 4 : 24))) continue;
      const trip = m.kind === 'foot' ? new Trip(w, { e, dir }, s) : new Drive(w, { e, dir }, s), q = trip instanceof Drive ? trip.at(0) : trip.at(0, footSide, 2), y = this.terrain.ride(q.x, q.z, w.edges[e].d != null ? 60 : this.terrain.ground(q.x, q.z));
      if ((m.kind !== 'car' && w.edges[e].d == null && this.walls.push(q.x, q.z, 0.35, this.out, this.terrain.ground(q.x, q.z))) || (!close && this.seen(v, q.x, q.z, y, m.kind))) continue;
      // Not where a red light is too near to stop at: they start at full speed. (Asked as a bike, since cars no longer count the line they stand on.)
      if (trip instanceof Drive && this.signals && this.signals.hold('bike', (t) => trip.at(t), 16, 0) < 15) continue;
      m.trip = trip; m.line = []; m.want = m.kind === 'car' ? 0.85 + Math.random() * 0.25 : m.kind === 'bike' ? 4.4 + Math.random() * 3 : 1.15 + Math.random() * 0.45; m.v = m.kind === 'car' ? 6 : m.want; m.aside = m.still = m.stuck = m.gave = m.lean = m.push = m.slip = m.jam = m.back = m.rest = m.yaw = 0; m.by = m.beyond = null;
      m.x = q.x; m.z = q.z; m.heading = m.course = Math.atan2(q.dx, q.dz); m.y = y; return true;
    }
    return false;
  }

  /** Does a circle touch a car on the move? If so, `out` is the shortest way clear of it. */
  bump(x: number, z: number, r: number, out: { x: number; z: number }): boolean {
    const cars = this.movers.filter((m) => m.kind === 'car' && m.trip).map((m) => ({ x: m.x, z: m.z, heading: m.heading, half: BODY.car }));
    for (const m of [...cars, ...this.heavy]) if (Math.abs(m.x - x) < m.half[0] + 1.6 && Math.abs(m.z - z) < m.half[0] + 1.6) {
      const s = Math.sin(m.heading), c = Math.cos(m.heading), on = (x - m.x) * s + (z - m.z) * c, side = (x - m.x) * c - (z - m.z) * s, a = m.half[0] + r - Math.abs(on), b = m.half[1] + r - Math.abs(side);
      if (a <= 0 || b <= 0) continue;
      const u = a < b ? a * (on < 0 ? -1 : 1) : 0, w = a < b ? 0 : b * (side < 0 ? -1 : 1); out.x = s * u + c * w; out.z = c * u - s * w; return true;
    }
    return false;
  }

  update(dt: number, v: Viewer) {
    this.check();
    // While time stands still nobody new appears; a jump made then is noticed when it goes on.
    const jumped = dt > 0 && Math.hypot(v.x - this.last.x, v.z - this.last.z) > 60; if (dt > 0) this.last = { x: v.x, z: v.z };
    this.cars.begin(); this.drivers.begin(); this.beams.begin(); let lamps = 0;
    for (const m of this.movers) m.line.length = 0;
    this.stood = v.speed > 0.3 || jumped ? 0 : this.stood + dt; this.free += dt; if (jumped || v.walking || Math.hypot(v.x - this.pin.x, v.z - this.pin.z) > 3) this.pin = { x: v.x, z: v.z, t: 0 }; else if (this.wall) this.pin.t += dt; if (jumped) { this.held = null; this.bend = 0; }
    // Who has the player stuck in front of them for a while drives on or backs off; while they do, or wait after it, that is not counted.
    for (const m of this.movers) if (m.back <= 0 && m.rest <= 0) m.jam = this.wall === m && v.speed < 0.6 && !v.walking ? m.jam + dt : Math.max(0, m.jam - dt);
    for (const [i, m] of this.movers.entries()) {
      const [, , , near, far] = RING[m.kind], own = m.bike?.group ?? m.walker?.group, wanted = (m.number - 13) / 97 < COUNT[m.kind] * this.amount;
      if (m.trip && (Math.hypot(m.x - v.x, m.z - v.z) > far || jumped || !wanted)) this.quit(m);
      // Those left behind make room for others ahead, once nobody can see it.
      if (m.trip && dt > 0 && Math.random() < 0.02 && Math.hypot(m.x - v.x, m.z - v.z) > near && (m.x - v.x) * Math.sin(v.heading) + (m.z - v.z) * Math.cos(v.heading) < 0 && !this.seen(v, m.x, m.z, m.y, m.kind)) m.trip = null;
      // So does a car that stands in a jam round the corner, wherever that is: the jam in view gets shorter from its end.
      if (m.trip && m.kind === 'car' && dt > 0 && m.stuck > 8 && Math.random() < 0.02 && !this.seen(v, m.x, m.z, m.y, m.kind)) m.trip = null;
      // Not all at once: each looks for a place now and then.
      if (!m.trip && wanted && dt > 0 && (jumped || Math.random() < 0.04 + (i % 3) * 0.01)) this.spawn(m, v, jumped);
      if (own) own.visible = !!m.trip; if (!m.trip) continue;
      if (dt > 0 && !this.move(m, Math.min(dt, 0.1), v)) { this.quit(m); if (own) own.visible = false; continue; }
      const d = Math.hypot(m.x - v.x, m.z - v.z); m.walker?.distance(d); if (m.bike instanceof TownBike) m.bike.distance(d);
      if (m.kind === 'car') {
        const s = Math.sin(m.heading), c = Math.cos(m.heading); let f = this.terrain.ride(m.x + s * 1.35, m.z + c * 1.35, m.y), b = this.terrain.ride(m.x - s * 1.35, m.z - c * 1.35, m.y); if (m.beyond) f = b = m.y;
        this.cars.put(m.x, m.z, m.heading, m.number, d, (f + b) / 2, [-Math.atan((f - b) / 2.7), 0]); if (d < 70) this.drivers.put(m.x, (f + b) / 2, m.z, m.heading, -Math.atan((f - b) / 2.7), m.number);
        lamps = this.shine(m, (f + b) / 2, v, d, lamps);
      }
    }
    // The lamps of trams: two on the nose, two red ones at the other end.
    if (this.haloed > 0.05) for (const h of this.heavy) {
      const first = h.lead, d = Math.hypot(h.x - v.x, h.z - v.z); if (d > 260 || (!first && this.heavy[this.heavy.indexOf(h) + 1]?.lead === false)) continue; const s = Math.sin(h.heading), c = Math.cos(h.heading), u = (first ? 1 : -1) * (h.half[0] - 0.02), y = this.terrain.ride(h.x + s * u, h.z + c * u, this.terrain.street(h.x, h.z) + 1);
      const facing = Math.max(0, (((v.x - h.x) * s + (v.z - h.z) * c) / Math.max(d, 1)) * (first ? 1 : -1)); if (facing > 0.05) for (const w of [-0.58, 0.58]) this.beams.halo(h.x + s * u + c * w, y + 0.80, h.z + c * u - s * w, (first ? 0.6 : 0.35) + d * 0.008, !first, this.haloed * (first ? 2.0 * facing ** 6 : 0.5 * facing ** 4));
      if (first && this.night > 0.05 && d < 130) this.beams.put(h.x + s * (h.half[0] - 2.1), h.z + c * (h.half[0] - 2.1), h.heading, y, this.night * Math.min(1, (130 - d) / 30), this.terrain);
    }
    this.cars.end(); this.drivers.end(); this.beams.end(); this.lamps.count = lamps; this.lamps.instanceMatrix.needsUpdate = true; this.lamps.instanceColor!.needsUpdate = true;
    this.birds.update(dt, v, 1 - this.night); this.fowl.update(dt, v, 1 - this.night);
  }

  /** Everyone about, for the film behind the menu. */
  about() { return [...this.movers.filter((m) => m.trip).map((m) => ({ x: m.x, z: m.z, heading: m.heading, v: m.v, r: m.kind === 'car' ? 2.2 : m.kind === 'bike' ? 0.9 : 0.4 })), ...this.heavy.map((m) => ({ x: m.x, z: m.z, heading: m.heading, v: m.v, r: m.half[0] }))]; }

  /** The cars nearest to a place that can be heard there, closest first, and the nearest part of a tram. */
  heard(x: number, z: number): NonNullable<Heard['cars']> {
    const near = this.heavy.map((m, k) => ({ m, k, d: Math.hypot(m.x - x, m.z - z) })).filter((q) => q.d < EARSHOT * 1.3).sort((a, b) => a.d - b.d)[0], tram = near ? [{ id: -10 - Math.floor(near.k / 3), x: near.m.x, z: near.m.z, v: near.m.v, heading: near.m.heading, tram: this.heavy[near.k - (near.k % 3)].rings }] : [];
    if (!this.amount) return tram;
    return [...tram, ...this.movers.filter((m) => m.kind === 'car' && m.trip && Math.hypot(m.x - x, m.z - z) < EARSHOT).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, 3).map((m) => ({ id: m.number, x: m.x, z: m.z, v: m.v, heading: m.heading }))];
  }

  /** Where everyone is, for those who cannot swerve. */
  bodies(): { x: number; z: number; r: number; heading: number; half: readonly [number, number] }[] { return this.movers.filter((m) => m.trip).map((m) => ({ x: m.x, z: m.z, r: BODY[m.kind][0], heading: m.heading, half: BODY[m.kind] })); }

  /** How strong a lamp looks: headlamps throw most of their light straight ahead, so they dazzle when a car comes towards you. */
  private glare(m: Pick<Mover, 'x' | 'z' | 'heading'>, v: Viewer, d: number, red: number): number {
    const facing = (((v.x - m.x) * Math.sin(m.heading) + (v.z - m.z) * Math.cos(m.heading)) / Math.max(d, 1)) * (red ? -1 : 1);
    return red ? 3 + 4 * Math.max(0, facing) ** 4 : 9 + 60 * Math.max(0, facing) ** 10;
  }

  /** Whom the player is swinging round: a swing that has begun goes on. */
  private passed = new Set<Mover>();
  /** How far left of their usual line someone riding should swing to pass a slower vehicle in front, metres; `swung` is how far they are now. */
  dodge(v: Viewer, swung: number): number {
    const s = Math.sin(v.heading), c = Math.cos(v.heading); let out = 0;
    for (const m of this.heavy) {
      if (Math.cos(m.heading - v.heading) < 0.6) continue;
      const dx = m.x - v.x, dz = m.z - v.z, ahead = dx * s + dz * c, left = dx * c - dz * s, long = m.half[0] + 1.2, wide = m.half[1] + 0.8;
      if (ahead > -long && ahead < long + 6 + (v.speed - m.v) * 3 && v.speed > m.v && Math.abs(left) < wide + 1 && left + swung < wide * 0.9) out = Math.max(out, wide + left + swung);
    }
    // Who has swung out comes back in when the other is behind them, not beside them.
    for (const m of this.movers) {
      if (!m.trip || (m.kind !== 'foot' && Math.cos(m.heading - v.heading) < 0.6)) continue;
      const dx = m.x - v.x, dz = m.z - v.z, ahead = dx * s + dz * c, left = dx * c - dz * s, long = m.kind === 'car' ? 3.4 : 1.8, wide = m.kind === 'car' ? 2.1 : m.kind === 'bike' ? 1.35 : 0.95;
      // No swing begins towards somebody whom one passes on their right with room to spare, nor right behind a car, where it can only end in its side: there one brakes or rides on.
      const passing = this.passed.delete(m);
      if (!passing && swung < 0.5 && (left + swung > BODY[m.kind][1] + 0.55 || (m.kind === 'car' && v.speed > 2 && ahead > 0 && ahead - 3.3 < v.speed * 0.7))) continue;
      if (ahead > -long && ahead < long + 5 + (v.speed - m.v) * 3 && (v.speed + 0.01 > m.v || Math.abs(ahead) < long) && Math.abs(left) < wide + 1 && left + swung < wide * (swung > 0.5 ? 1.3 : 0.9)) { this.passed.add(m); out = Math.max(out, wide + left + swung); }
    }
    return out;
  }

  /** The speed at which someone riding can still stop behind whoever is in their way and cannot be passed, m/s; Infinity if the way is clear. At a standstill it is 0 as long as somebody stands right in front. */
  hold(v: Viewer): number {
    let most = Infinity; this.wall = null; const { path } = v; if (!path?.length) return most;
    // Someone who stands or creeps has hardly any way ahead of them: look at the next metres all the same.
    // From a standstill they squeeze past closer than they would ride by.
    const slow = v.speed < 0.6, line = [...path]; let far = 0; for (let k = 1; k < path.length; k++) far += Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z);
    if (far < 3) { const e = line[line.length - 1], b = line.length > 1 && far > 0.5 ? line[0] : null, to = b ? Math.atan2(e.x - b.x, e.z - b.z) : v.heading + this.bend, dx = Math.sin(to), dz = Math.cos(to); line.length = 0;
      // At a standstill the way leads where it led while they still rolled: along the handlebars it may look free, and the bike would twitch between the two.
      if (b) this.bend = turn(to - v.heading); line.push({ x: v.x, z: v.z }, ...(b ? [{ x: e.x, z: e.z }] : []), { x: (b ? e.x : v.x) + dx * 3, z: (b ? e.z : v.z) + dz * 3 }); }
    for (const [who, o] of [...this.heavy.map((m) => [m, m] as const), ...this.movers.filter((m) => m.trip).map((m) => [m, { x: m.x, z: m.z, heading: m.heading, v: m.v, half: BODY[m.kind] }] as const)]) {
      if (Math.abs(o.x - v.x) > 40 || Math.abs(o.z - v.z) > 40) continue; const q = place(o), goes = Math.max(0, o.v * Math.cos(o.heading - v.heading) - 0.3), foot = (who as Mover).kind === 'foot' && o.v > 0.3;
      // A car that is being passed may turn off to that side: what counts is where it will be by then.
      const turns = (who as Mover).kind === 'car' && !(who as Mover).beyond && o.v > 0.5 && v.speed > 1 && Math.abs(o.x - v.x) < 16 && Math.abs(o.z - v.z) < 16 && q.dx * Math.sin(v.heading) + q.dz * Math.cos(v.heading) > 0.3;
      // The bike itself points where it has got to in a bend, not where the line leads: nor may its own nose or side be pushed into anyone the line meets.
      // After a few seconds in such a corner the rider squeezes out all the same, or they would stand there for good.
      const me = place(v), now = apart(me, [0.9, 0.25], q, o.half), pushed = !foot && now < 0.5 && apart({ ...me, x: me.x + me.dx * 0.3, z: me.z + me.dz * 0.3 }, [0.9, 0.25], q, o.half) < Math.min(0.02, now - 0.02) && !this.squeezed.has(who); if (now > 0.5) this.squeezed.delete(who); else if (pushed && this.stood > 3) this.squeezed.add(who);
      for (let k = 0, gone = 0; k + 1 < line.length; k++) {
        const a = line[k], b = line[k + 1], l = Math.hypot(b.x - a.x, b.z - a.z); if (l < 0.02) continue; const n = Math.ceil(l / 0.8), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l; let met = false;
        for (let i = 0; i < n && !met; i++) {
          const d = gone + (l * i) / n, here = { x: a.x + (dx * l * i) / n, z: a.z + (dz * l * i) / n, dx, dz };
          // The further on, the less sure it is where exactly the bike will be: whoever is passed by a hand's breadth is scraped as often as not.
          // People on foot are met where they will be by then, or a moment later.
          const hit = foot ? [0, 0.5, 1].some((late) => { const at = (Math.min(4, d / Math.max(1, v.speed)) + late) * o.v; return apart(here, [0.9, 0.3], { ...q, x: q.x + q.dx * at, z: q.z + q.dz * at }, [0.3, 0.3]) < 0.1; }) : turns && d < 14 && apart(here, [0.9, 0.3], this.way(who as Mover, (o.v * d) / Math.max(1, v.speed)), o.half) < 0.05 ? true : apart(here, [0.9, slow ? 0.23 : 0.3 + Math.min(0.2, 0.05 * d)], q, o.half) < (slow ? 0.01 : 0.05);
          if (!hit) continue; met = true;
          // A gap that is narrow but wide enough is ridden through at walking pace, all the way: stopping and starting again in it would be a jerk at every step.
          const tight = !slow && !foot && !turns && this.fits(line, k, (l * i) / n, q, o.half); if (d < 0.1 && (o.x - v.x) * dx + (o.z - v.z) * dz < 0) break; 
          // As fast as they go only with a gap between the two: at their bumper one waits for it to open, or a car that turns off is ridden into.
          const pace = goes * Math.min(1, d / 1.2), can = pushed && d < 3 ? 0 : Math.sqrt(pace * pace + 2 * 2.5 * Math.max(0, d - 1.2) + (tight ? 1 : 0)); if (can < most) { most = can; this.wall = can < 0.5 ? who : null; }
        }
        if (met) break; gone += l;
      }
    }
    // Nobody sets off at the first glimpse of a gap: it has to stay open for a moment.
    if (most < 0.1) { this.held = this.wall; this.free = 0; } else if (v.speed < 0.3 && this.free < 0.4 && this.held) { this.wall = this.held; return 0; } else this.held = null;
    return most;
  }
  /** Does the bike get past `q` on the rest of a line, from `on` metres after its point `k`, if only by a hand's breadth? Round a bend its ends reach further than its middle. */
  private fits(line: { x: number; z: number }[], k: number, on: number, q: At, half: readonly [number, number]): boolean {
    for (let from = on; k + 1 < line.length; k++, from = 0) {
      const a = line[k], b = line[k + 1], l = Math.hypot(b.x - a.x, b.z - a.z); if (l < 0.02) continue; const dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
      for (let u = from; u <= l; u += 0.4) if (apart({ x: a.x + dx * u, z: a.z + dz * u, dx, dz }, [0.9, 0.23], q, half) < 0.06) return false;
    }
    return true;
  }
  /** Where the player has been held up since when, seconds. */
  private pin = { x: 0, z: 0, t: 0 };
  /** Have others kept the player in one spot for so long that anyone would turn round, and is there room for it? Not in a queue at a red light, which will move on. */
  jammed(v: Viewer): boolean {
    if (this.pin.t < PATIENCE || !this.wall) return false;
    for (let o = this.wall as Mover | null, k = 0; o && k < 8; k++) { if (o.red) return false; o = this.movers.includes(o) ? (o.by as Mover | null) : null; }
    const me = place(v); if ([...this.movers.filter((m) => m.trip).map((m) => ({ ...m, half: BODY[m.kind] })), ...this.heavy].some((m) => apart(me, [0.95, 0.95], place(m), m.half) < 0)) return false;
    this.pin.t = 0; return true;
  }
  /** Whom the player squeezes past, having stood in a corner beside them. */
  private squeezed = new Set<unknown>();
  /** Which way the player's line led off from the handlebars last; who held them, and for how many seconds that has been over. */
  private bend = 0; private held: unknown = null; private free = 0;
  /** Who keeps the player from riding on at all, if anyone. */
  private wall: unknown = null;

  /** The line of someone `d` metres on, worked out once a frame for each metre. */
  private way(m: Mover, d: number): At { const k = Math.min(110, Math.round(d)), t = m.trip!; return (m.line[k] ??= t instanceof Drive ? t.at(k, m.aside) : t.at(k, (e) => footSide(e) + m.aside, 1.6)); }

  /** The way someone on foot will really go: from where they stand straight to the point of their line that they walk to, then along it. At corners they are up to two metres off the line itself, and stepped into the road on red. */
  private onFoot(m: Mover, d: number): At {
    const aim = 1.3 + m.v * 0.6, to = m.trip instanceof Drive ? this.way(m, aim) : m.trip!.at(aim, (e) => footSide(e) + m.aside, 1.6), x = to.x - m.x, z = to.z - m.z, far = Math.hypot(x, z);
    if (d >= far && far > 0) { const on = aim + d - far; return this.way(m, on); }
    return far > 0.05 ? { ...to, x: m.x + (x / far) * d, z: m.z + (z / far) * d, dx: x / far, dz: z / far } : { ...to };
  }

  private checked = false;
  /** Ways and directions that lead cars nowhere. Asked with the whole world at hand (tools/facts.ts). */
  get closedToCars() { this.check(); return this.ways.car.closed; }
  /** Cars stay out of streets that end where there is no way off the map. Asked late, since posts and shelters find their places after the start. */
  private check() {
    if (this.checked || !this.far) return; this.checked = true; const w = this.ways.car;
    w.prune((l) => { const p = w.pose(l, 1e9), o = w.lane(l, 1e9), x = p.x - p.dz * o, z = p.z + p.dx * o; return !!this.onward({ x, z, y: this.terrain.ride(x, z, w.edges[l.e].d != null ? 60 : this.terrain.ground(x, z)), course: Math.atan2(p.dx, p.dz) }); });
  }

  /**
   * The rest of the street beyond the edge of the map, on their side of it; where none is drawn, straight on or as nearly so as nothing stands in the way.
   * Null in the middle of the map, or where they are shut in: then they wait until nobody sees them.
   */
  private onward(m: Pick<Mover, 'x' | 'y' | 'z' | 'course'>): { x: number; z: number }[] | null {
    const s = Math.sin(m.course), c = Math.cos(m.course), { ground } = this.far!, rim = this.far!.rim(m.x, m.z); if (rim > RIM + 10) return null;
    // Room for the car all the way to the edge of the map, along the line that it will really drive.
    const clear = (way: { x: number; z: number }[]) => {
      let u = m.x, w = m.z, a = m.course, k = 0;
      for (let d = 0; d < 160; d++) {
        while (k < way.length - 1 && Math.hypot(way[k].x - u, way[k].z - w) < 5) k++; const by = turn(Math.atan2(way[k].x - u, way[k].z - w) - a); a += Math.max(-BEND, Math.min(BEND, by)); u += Math.sin(a); w += Math.cos(a);
        if (!ground.within(u, w)) return true; if (this.shut(u, w, m.y)) return false;
      }
      return false;
    };
    let best: { x: number; z: number }[] | null = null, near = rim + 25;
    for (const [, , ...q] of this.far?.data.spans ?? []) for (const back of [false, true]) {
      const p = Array.from({ length: q.length / 2 }, (_, k) => ({ x: q[k * 2], z: q[k * 2 + 1] })); if (back) p.reverse(); const [a, b] = p, l = Math.hypot(b.x - a.x, b.z - a.z), dx = a.x - m.x, dz = a.z - m.z, off = Math.hypot(dx, dz); if (off > near || l < 1 || ((b.x - a.x) * s + (b.z - a.z) * c) / l < 0.8 || (off > 14 && (dx * s + dz * c) / off < 0.55)) continue;
      const lane = Math.max(0.8, Math.min(3, off > 14 ? 1.7 : dz * -s + dx * c)), way = p.slice(1).map((u, k) => { const w = p[k], d = Math.hypot(u.x - w.x, u.z - w.z) || 1; return { x: u.x - ((u.z - w.z) / d) * lane, z: u.z + ((u.x - w.x) / d) * lane }; }); // to the right of the middle
      if (off > 14) way.unshift({ x: a.x - ((b.z - a.z) / l) * lane, z: a.z + ((b.x - a.x) / l) * lane }); if (clear(way)) { best = way; near = off; }
    }
    if (best) return best;
    // No street is drawn there: feel the way out, a dozen metres at a time, straight on first.
    let tries = 400; const feel = (x: number, z: number, a: number): { x: number; z: number }[] | null => {
      for (const by of [0, 0.15, -0.15, 0.35, -0.35, 0.6, -0.6]) {
        const b = a + by; if (Math.abs(turn(b - m.course)) > 1.2 || --tries < 0) continue; let free = true;
        for (let d = 1; d <= 12 && free; d++) { const u = x + Math.sin(b) * d, w = z + Math.cos(b) * d; if (!ground.within(u, w)) return [{ x: x + Math.sin(b) * 400, z: z + Math.cos(b) * 400 }]; free = !this.shut(u, w, m.y); }
        const to = { x: x + Math.sin(b) * 12, z: z + Math.cos(b) * 12 }, on = free && feel(to.x, to.z, b); if (on) return [to, ...on];
      }
      return null;
    };
    const way = feel(m.x, m.z, m.course); if (way && clear(way)) return way;
    return null;
  }
  /** No room for a car here: water, a house, or something solid. */
  private shut(x: number, z: number, y: number): boolean { const h = this.terrain.ride(x, z, y); return (this.terrain.surface(x, z) === WATER && h < 1) || !!this.walls.indoors?.(x, z) || this.walls.push(x, z, 1.1, this.out, h); }
  /** Drive on over the far land until nobody can see it any more. */
  private leave(m: Mover, dt: number, v: Viewer): boolean {
    const way = m.beyond!; while (way.length && Math.hypot(way[0].x - m.x, way[0].z - m.z) < 5) way.shift(); if (!way.length || !this.seen(v, m.x, m.z, m.y, 'car')) return false;
    const bend = turn(Math.atan2(way[0].x - m.x, way[0].z - m.z) - m.course);
    const next = this.movers.find((o) => o !== m && o.beyond && Math.hypot(o.x - m.x, o.z - m.z) < 16 && (o.x - m.x) * Math.sin(m.course) + (o.z - m.z) * Math.cos(m.course) > 0); const s = Math.sin(m.course), c = Math.cos(m.course), shut = [1, 3, 6].some((d) => { const p = { x: m.x + s * d, z: m.z + c * d, dx: s, dz: c }; return [...this.heavy.map((o) => [o, o.half] as const), ...this.movers.filter((o) => o !== m && o.trip && !o.beyond).map((o) => [o, BODY[o.kind]] as const)].some(([o, half]) => Math.abs(o.x - m.x) < 20 && Math.abs(o.z - m.z) < 20 && apart(p, BODY.car, place(o), half) < 0.3); });
    m.v = Math.max(0, m.v + Math.max(shut ? -7 : -2.5, Math.min(1, (shut ? 0 : Math.min(next ? next.v - 0.5 : 11, 11 - 12 * Math.min(0.5, Math.abs(bend)))) - m.v)) * dt);
    m.course += Math.max(-BEND * m.v * dt, Math.min(BEND * m.v * dt, bend)); m.heading = m.course; m.x += Math.sin(m.course) * m.v * dt; m.z += Math.cos(m.course) * m.v * dt;
    // The far land takes over the height at the edge of the map, over one square of its net.
    const { ground, data } = this.far!; let back = 0; while (back < data.step && !ground.within(m.x - s * back, m.z - c * back)) back++; const u = m.x - s * (back + 1), w = m.z - c * (back + 1), out = back / data.step, near = out < 1 ? this.terrain.ride(u, w, m.y) : 0, far = Math.max(0.6, ground.top(m.x, m.z) || 0.6) + 0.12;
    m.y += (near + (far - near) * out - m.y) * Math.min(1, dt * 14); return true;
  }

  /** Would a driver's wheels stay on the carriageway `aside` metres to the right of the lane? */
  private keeps(m: Mover, trip: Drive, aside: number): boolean {
    const w = BODY[m.kind][1]; return trip.edge.d != null || [1, 5, 9].every((d) => { const p = trip.at(d, aside), s = aside < 0 ? -w : w; return CARRIAGEWAY.has(this.terrain.surface(p.x - p.dz * s, p.z + p.dx * s)); });
  }

  /** Who stands right behind someone who wants to back off, whether anything there cannot give way, and which way to steer so as to miss a post or a wall. */
  private tail(m: Mover, v: Viewer): { next: Mover[]; shut: boolean; by: number } {
    const drive = m.trip as Drive, size = BODY[m.kind], here = place(m); let first: { next: Mover[]; shut: boolean; by: number } | null = null;
    for (const by of [0, m.aside > 0 ? -0.4 : 0.4, m.aside > 0 ? 0.4 : -0.4]) {
      const p = drive.at(-1.2, m.aside + by), near = (q: At, half: readonly [number, number]) => { const then = apart(p, size, q, half); return then < 0.25 && then < apart(here, size, q, half); };
      const next = this.movers.filter((o) => o !== m && o.trip && Math.abs(o.x - m.x) < 9 && Math.abs(o.z - m.z) < 9 && Math.abs(o.y - m.y) < 2.5 && near(place(o), BODY[o.kind]));
      const shut = drive.room < 1 || next.some((o) => !(o.trip instanceof Drive) || !!o.beyond) || this.heavy.some((o) => Math.abs(o.x - m.x) < 16 && Math.abs(o.z - m.z) < 16 && near(place(o), o.half)) || near(place(v), v.walking ? [0.3, 0.3] : [0.9, 0.35]) || (!!v.bike && near(place(v.bike), [0.9, 0.35])) || (drive.edge.d == null && this.walls.push(p.x - Math.sin(m.course) * size[0] * 0.6, p.z - Math.cos(m.course) * size[0] * 0.6, size[1], this.out, m.y));
      if (!shut) return { next, shut, by }; first ??= { next, shut, by };
    }
    return first!;
  }
  /** Everyone who has to back off with `m`, or null if one of them cannot. */
  private row(m: Mover, v: Viewer, had = new Set<Mover>([m])): Mover[] | null {
    const { next, shut } = this.tail(m, v); if (shut) return null;
    for (const o of next) if (!had.has(o)) { had.add(o); if (!this.row(o, v, had)) return null; }
    return [...had];
  }

  /** How far right of their lane, from behind where they are now, someone would be out of the way of who comes along `q`: onto the verge if need be. */
  private clearOf(m: Mover, drive: Drive, q: At, wide: number): number {
    const need = BODY[m.kind][1] + wide + 0.15, on = drive.at(-4, 0); if (Math.abs(on.dx * q.dx + on.dz * q.dz) < 0.5) return m.aside; // across their way: backing off is enough
    let best = m.aside, most = -1;
    for (const by of [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, -0.3, -0.6, -0.9, -1.2, -1.5, -1.8, -2.1]) {
      const a = m.aside + by, pts = [-4, -2, 0].map((d) => drive.at(d, a)); if (by && pts.some((p) => this.walls.push(p.x, p.z, BODY[m.kind][1] + 0.05, this.out, m.y) || this.terrain.surface(p.x, p.z) === WATER)) continue;
      const gap = Math.min(...pts.map((p) => Math.abs((p.x - q.x) * q.dz - (p.z - q.z) * q.dx))); if (gap > need) return a; if (gap > most + 0.02) { most = gap; best = a; }
    }
    return best;
  }

  /** Do they wait for each other, two or more in a ring, so that nobody can begin? True for the one whose turn it is to back off: the lowest number first, the next ones if that has not helped. */
  private ring(m: Mover, first: Mover): boolean {
    let lower = 0, o: unknown = first;
    for (let k = 0; k < 8 && o !== m; k++) { const q = o as Mover | null; if (!q?.trip || !this.movers.includes(q) || q.v >= 0.25) return false; if (q.number < m.number) lower++; o = q.by; }
    return o === m && m.stuck > 5 + 3 * lower;
  }
  /** Does the way ahead of `m` lead into the player, where they stand now? */
  private meets(m: Mover, size: readonly [number, number], v: Viewer): boolean { for (let d = 0; d <= 9; d++) if (apart(this.way(m, d), size, place(v), [0.9, 0.35]) < 0.12) return true; return false; }

  /** Does `m` have to let `o` go first where their ways meet? */
  private after(m: Mover, o: Mover): boolean {
    if (m.kind !== o.kind) return m.kind === 'car' || o.kind === 'foot';
    const front = (a: Mover, b: Mover) => (b.x - a.x) * Math.sin(a.heading) + (b.z - a.z) * Math.cos(a.heading), mine = front(m, o) > 0.5, theirs = front(o, m) > 0.5;
    return mine === theirs ? m.number < o.number : mine;
  }

  private move(m: Mover, dt: number, v: Viewer): boolean {
    if (m.beyond) return this.leave(m, dt, v);
    const s = Math.sin(m.course), c = Math.cos(m.course), trip = m.trip!, drive = trip instanceof Drive ? trip : null; let top = m.kind === 'car' ? (LIMIT[trip.edge.k] ?? 7) * m.want : m.want, aside = 0;
    // Slow enough for every bend in sight, braking gently before it.
    if (drive) for (let d = 0; d < 26; d += 2) top = Math.min(top, Math.sqrt((m.kind === 'car' ? 2.3 : 2.8) / (drive.bend(d) + 0.004) + 3 * Math.max(0, d - 2)), m.kind === 'bike' ? Math.max(0.8, 1.5 / (drive.bend(d) + 0.004)) + Math.max(0, d - 2) : 99);
    // Keep behind whoever is in front, and pass a slow rider with room to spare.
    let by: unknown = null, gives = false;
    const mind = (who: unknown, x: number, z: number, speed: number, heading: number, rider: boolean, big: boolean) => {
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
      const room = (big ? 6.4 : m.kind === 'car' ? (rider && same ? TAIL : 4) : 2.2); if (ahead > 0 && Math.abs(left) < (m.kind === 'car' ? 1.9 : 0.8) && ahead < room + 4 + m.v * 1.6) { const most = Math.max(0, (same ? speed : 0) + (ahead - room) * 0.7); if (most < top) { top = most; by = who; } }
    };
    // A rider who stands beside the back of a car is no reason for it to wait: they wait for the car.
    const rear = m.kind === 'car' && !v.walking && v.speed < 0.6 && (v.x - m.x) * s + (v.z - m.z) * c < -0.3;
    // The player who has stood for a moment, on foot or not, and the bike they left are driven round. Everyone else is on their way somewhere.
    const stands: { at: At; half: readonly [number, number] }[] = m.kind === 'foot' ? [] : [...(v.walking ? [{ at: place(v), half: [0.35, 0.35] as const }] : this.stood > 1.5 ? [{ at: place(v), half: [0.95, 0.35] as const }] : []), ...(v.bike ? [{ at: place(v.bike), half: [0.95, 0.4] as const }] : [])].filter((q) => Math.abs(q.at.x - m.x) < 34 && Math.abs(q.at.z - m.z) < 34 && !(rear && q.at.x === v.x && q.at.z === v.z));
    if (m.kind === 'foot' || (!v.walking && this.stood <= 1.5)) mind(v, v.x, v.z, v.speed, v.heading, !v.walking, false);
    if (m.kind === 'foot' && v.bike) mind(v, v.bike.x, v.bike.z, 0, m.heading, false, false);
    const alone = top;
    // Drivers who block each other for good are taken away once nobody sees it.
    if (drive && m.stuck > 5 && !this.seen(v, m.x, m.z, m.y, m.kind)) return false;
    let brake = 2.8; // m/s2, as long as nothing asks for more
    const size = BODY[m.kind], here = place(m), reach = m.kind === 'foot' ? 2 : 5 + m.v + (m.v * m.v) / 5;
    /** Nobody ever drives into where someone is at this moment, however long they have waited. `goes` is how fast that one moves away. */
    const behind = (who: unknown, q: At, half: readonly [number, number], goes: number, keep: number, stand: number, line: (d: number) => At = (d) => this.way(m, d)) => {
      // Alongside, or across the way: following would lead into its side, so whoever is behind lets it go by.
      const on = (q.x - m.x) * s + (q.z - m.z) * c; if (q.dx * s + q.dz * c < 0.85 || (on > 0 && on < half[0] + size[0] - 0.3)) goes = 0;
      const now = apart(here, size, q, half); if (now > reach + 1 || (now < keep && apart(line(2), size, q, half) >= now + (goes > 0.5 || (who as Mover).v > 0.5 ? 0.06 : 0))) return;
      for (let d = 0; d <= reach; d++) if (apart(line(d), size, q, half) < keep) { const most = Math.sqrt(goes * goes + 2 * 2.5 * Math.max(0, d - stand)) * (d <= stand && goes < 0.5 ? 0 : 1); if (most < top) { top = most; by = who; } if (m.v > goes) brake = Math.max(brake, Math.min(7, (1.1 * (m.v * m.v - goes * goes)) / (2 * Math.max(0.4, d - stand * 0.6)))); return; }
    };
    let meets = false, over = 0;
    /** Where the lanes of two who meet are too close, move over to the right, onto the verge if need be: `share` is the part of it that is this one's to do. */
    const makeRoom = (on: number, half: number, goes: number, at: (d: number) => At, share: number) => {
      const mine = goes < 0.5 ? on : m.v < 0.5 ? 0 : on * m.v / (m.v + goes), p = this.way(m, Math.max(0, mine)), q = at(Math.max(0, on - mine)), left = (q.x - p.x) * p.dz - (q.z - p.z) * p.dx, lacks = size[1] + half + 0.3 - left;
      if (left < -1.5 || lacks <= 0) return; over = Math.max(over, Math.min(m.kind === 'bike' ? 1 : 2, m.aside + lacks * share)); if (on < 32) top = Math.min(top, lacks > 0.4 ? 2.5 + Math.max(0, on - 8) * 0.25 : 5.5);
    };
    for (const o of this.movers) if (o !== m && o.trip && Math.abs(o.x - m.x) < 46 && Math.abs(o.z - m.z) < 46) {
      const same = Math.cos(o.heading - m.heading), dx = o.x - m.x, dz = o.z - m.z, on = dx * s + dz * c, left = dx * c - dz * s, q = place(o);
      if (m.kind === 'foot' || same > 0.8 || (same < -0.8 && o.kind !== 'car')) mind(o, o.x, o.z, o.v, o.heading, false, o.kind === 'car');
      if (m.kind === 'foot') { if (o.kind !== 'foot') behind(o, q, BODY[o.kind], 0, 0.25, 1); continue; }
      behind(o, q, BODY[o.kind], Math.max(0, o.v * same), o.kind === 'foot' ? 0.35 : 0.12, o.kind === 'foot' ? 1.5 : 1);
      if (same > 0.8 && Math.abs(left) < 1.7 && on > 0) continue; // behind them
      if (o.kind === 'car' && same < -0.5 && on > -4 && on < 40 && Math.abs(left) < 6) meets = true;
      if (o.kind === 'car' && same < -0.6 && on > -4 && on < 46 && Math.abs(left) < 12) makeRoom(on, BODY.car[1], o.v, (d) => this.way(o, d), m.kind === 'car' ? 0.6 : 1);
      // Where two ways cross or join, one lets the other go first; that one only minds someone who stands in its way or is about to hit it. Nobody waits for one who waits for them.
      // Nor does anyone keep the player waiting for the sake of somebody who only stands there.
      if (m.gave > 14 || (o.by === m && o.v < 0.3) || (m.jam > 1 && o.v < 0.3) || Math.abs(dx) > 32 || Math.abs(dz) > 32) continue;
      const wait = this.after(m, o); if (!wait && same < -0.8) continue; const goes = wait || o.v > 0.5 ? o.v : 0;
      const want = yieldTo(m.v, top, (d) => this.way(m, d), Array.from({ length: wait || !goes ? 9 : 4 }, (_, k) => this.way(o, goes * k * STEP)), size, 0, BODY[o.kind], o.kind === 'foot' ? 0.6 : same < -0.8 ? 0.2 : 0.4);
      if (want < top) { top = want; gives = true; brake = Math.max(brake, 4.5); }
    }
    // Meeting the player where the way is too narrow for both.
    if (m.kind !== 'foot' && !v.walking) { const on = (v.x - m.x) * s + (v.z - m.z) * c, away = (v.x - m.x) * c - (v.z - m.z) * s; if (Math.cos(v.heading - m.heading) < -0.6 && on > -2 && on < 32 && Math.abs(away) < 8) makeRoom(on, 0.45, v.speed, (d) => { const p = v.path?.[Math.min(10, Math.round(d / Math.max(0.5, v.speed) / STEP))] ?? v; return { x: p.x, z: p.z, dx: Math.sin(v.heading), dz: Math.cos(v.heading) }; }, 1); }
    // Trams go first: nobody comes onto the rails in front of one, and whoever follows one waits behind it.
    for (const o of this.heavy) if (Math.abs(o.x - m.x) < 75 && Math.abs(o.z - m.z) < 75) {
      const same = Math.cos(o.heading - m.heading), q = place(o), on = (o.x - m.x) * s + (o.z - m.z) * c;
      behind(o, q, o.half, Math.max(0, o.v * same), m.kind === 'foot' ? 0.4 : 0.15, m.kind === 'foot' ? 1 : 3);
      if (!o.lead) continue;
      if (m.kind !== 'foot' && same < -0.6 && on > -6 && on < 50) makeRoom(on, o.half[1], o.v, (d) => o.ahead(o.v > 0.5 ? d / o.v : 0), 1);
      const sweep = Array.from({ length: 10 }, (_, k) => o.ahead(k * 0.8)), most = tramAhead((d) => this.way(m, d), size, sweep, 0.8, o.half, m.kind === 'foot' ? 1.2 : 3.5, (o.v < 0.1 ? 0.1 : o.room) + (m.kind === 'foot' ? 0.35 : 0.02), Math.max(16, 9 + (m.v * m.v) / 5));
      if (most < top) { top = most; by = o; brake = Math.max(brake, 4); } else if (m.kind === 'foot' && sweep.some((p) => apart(here, size, p, o.half) < 0.3)) top = Math.max(top, 1.9);
    }
    // At a red light they stop short of the line; waiting there is no jam.
    const red = this.signals?.hold(m.kind, (d) => (m.kind === 'foot' ? this.onFoot(m, d) : this.way(m, d)), Math.min(60, 8 + m.v + (m.v * m.v) / 4), m.v) ?? Infinity, waits = red < 12;
    if (red < Infinity) top = Math.min(top, Math.sqrt(2 * 2.2 * Math.max(0, red - size[0] - 0.3)));
    // Round whoever stands: on the side with less to go, if that is road, is free, and nobody comes the other way. Until then they wait far enough off to be able to steer.
    let round: number | null = null;
    if (drive && stands.length) {
      const line = (a: number) => (d: number) => drive.at(d, m.aside + Math.max(-1, Math.min(1, (a - m.aside) / (0.25 * Math.max(0.01, d - 0.5)))) * 0.25 * Math.max(0.01, d - 0.5)), clear = (a: number) => { const w = line(a); for (let d = 0; d <= 26; d += 1) { const p = w(d); if (stands.some((q) => apart(p, size, q.at, q.half) < 0.4)) return false; } return true; };
      if (!clear(0)) {
        const tries = stands.flatMap((q) => { const on = Math.max(0, Math.min(30, (q.at.x - m.x) * s + (q.at.z - m.z) * c)), p = drive.at(on, 0), lat = -(q.at.x - p.x) * p.dz + (q.at.z - p.z) * p.dx, cross = Math.abs(p.dx * q.at.dz - p.dz * q.at.dx), wide = size[1] + q.half[0] * cross + q.half[1] * Math.sqrt(Math.max(0, 1 - cross * cross)); return [0.5, 0.9].flatMap((by) => [lat - wide - by, lat + wide + by]); }).filter((a) => a > -5 && a < 2.4).sort((a, b) => Math.abs(a) - Math.abs(b));
        const road = (a: number) => { const w = line(a); for (let d = 1; d <= 22; d += 1.5) { const p = w(d); if (this.walls.push(p.x, p.z, size[1] + 0.1, this.out, m.y)) return false; if (trip.edge.d == null) for (const e of [-1, 1]) { const f = this.terrain.surface(p.x - p.dz * e * size[1] * 0.9, p.z + p.dx * e * size[1] * 0.9); if (m.kind === 'car' ? !CARRIAGEWAY.has(f) : f === 12 || f === WATER) return false; } } return true; };
        const meets_ = (a: number) => a < -0.6 && [...this.movers.filter((o) => o !== m && o.trip && o.kind !== 'foot'), ...this.heavy].some((o) => { const on = (o.x - m.x) * s + (o.z - m.z) * c, w = drive.at(Math.max(0, Math.min(40, on)), a), h = 'half' in o ? o.half : BODY[o.kind]; return on > 1 && on < 16 + o.v * 3.5 && Math.cos(o.heading - m.course) < 0.3 && Math.abs((o.x - w.x) * w.dz - (o.z - w.z) * w.dx) < size[1] + h[1] + 0.5; });
        round = tries.find((a) => clear(a) && road(a) && !meets_(a)) ?? null;
      }
      for (const q of stands) behind(v, q.at, q.half, 0, 0.3, round == null ? (m.kind === 'car' ? 6 : 3.5) : 1.5, round == null ? undefined : line(round));
      if (round != null) top = Math.min(top, m.kind === 'car' ? 4.5 : 3.5);
    }
    if (m.kind === 'foot') { for (const q of v.bike ? [v.bike] : []) behind(v, place(q), [0.9, 0.35], 0, 0.1, 0.3); behind(v, place(v), v.walking ? [0.3, 0.3] : [0.9, 0.35], Math.max(0, v.speed * Math.cos(v.heading - m.heading)), 0.1, 0.5); } else if (!rear && (!stands.length || (!v.walking && this.stood <= 1.5))) behind(v, place(v), v.walking ? [0.3, 0.3] : [0.9, 0.35], Math.max(0, v.speed * Math.cos(v.heading - m.heading)), 0.4, 2);
    // People on foot let a rider pass before they step into the way.
    if (m.kind === 'foot' && !v.walking && v.path && v.speed > 1 && Math.hypot(v.x - m.x, v.z - m.z) < 45) {
      const path = v.path, sweep = path.map((p, k): At => { const q = path[Math.min(path.length - 1, k + 1)], l = Math.hypot(q.x - p.x, q.z - p.z); return { x: p.x, z: p.z, dx: l > 0.05 ? (q.x - p.x) / l : Math.sin(v.heading), dz: l > 0.05 ? (q.z - p.z) / l : Math.cos(v.heading) }; });
      top = Math.min(top, tramAhead((d) => this.way(m, d), size, sweep, STEP, [Math.max(0.9, v.speed * STEP * 0.6), 0.35], 1.2, 0.45, 7));
    }
    if (m.kind !== 'foot' && !v.walking && v.speed > 0.5 && Math.hypot(v.x - m.x, v.z - m.z) < 60) {
      const path = v.path ?? Array.from({ length: 11 }, (_, k) => ({ x: v.x + Math.sin(v.heading) * v.speed * k * STEP, z: v.z + Math.cos(v.heading) * v.speed * k * STEP }));
      const want = yieldTo(m.v, top, (d) => this.way(m, d), path, m.kind === 'car' ? [3, 1.2] : [1.6, 0.5], top < alone ? 0 : 8, [0, 0], 0.9, top < alone); if (want < top) brake = Math.max(brake, 4.5); top = want;
    }
    // Two who stand in each other's way for good: one backs off to the side and waits until the other is past, whoever is behind them first of all.
    if (drive) {
      const other = by && by !== v && !('lead' in (by as object)) ? (by as Mover) : null, held = m.v < 0.25 && other && m.stuck > 5 && this.ring(m, other), close = m.v < 0.25 && by === v && round == null && stands.some((q) => apart(here, size, q.at, q.half) < 5);
      m.still = close ? m.still + dt : 0;
      // Whoever rides behind them the same way only has to wait: backing off would not help.
      const chased = m.jam > 2 && (v.x - m.x) * s + (v.z - m.z) * c < 0 && Math.cos(v.heading - m.heading) > 0.3; if (chased) m.jam = 0;
      // Who crosses in front of the player and can get past goes on: backing off is for those who cannot, or who have tried for a while.
      const past = m.jam > 2 && m.jam < 7 && !this.meets(m, size, v);
      const why = m.back <= 0 && m.rest <= 0 && ((m.jam > 2 && !past) || held || m.still > 4);
      // Everybody behind who is in the way backs off with them, at the same time. Who cannot leaves it to the other.
      if (why && Math.random() < dt * 4) {
        const row = this.row(m, v); if (row) {
          m.foe = held ? other : m.jam > 2 ? v : null; m.off = m.aside; if (m.foe) m.off = this.clearOf(m, drive, place(m.foe), m.foe === v ? 0.35 : BODY[(m.foe as Mover).kind][1]);
          for (const o of row) { o.back = Math.max(o.back, m.kind === 'car' ? 6 : 3); o.jam = o.still = o.made = 0; if (o !== m) { o.foe = null; o.off = o.aside; o.rest = 0; } }
        }
      }
      if (m.back > 0) {
        const { next, shut, by: miss } = this.tail(m, v), stop = shut || next.some((o) => !(o.back > 0 && o.backing) || apart(here, size, place(o), BODY[o.kind]) < 0.15);
        const pace = m.kind === 'car' ? 1.4 : 0.8; if (!stop && dt > 0) { drive.reverse(pace * dt); m.made = (m.made ?? 0) + pace * dt; const by = Math.max(-0.36 * pace * dt, Math.min(0.36 * pace * dt, miss || m.off - m.aside)); m.aside += by; m.yaw += (-Math.sign(by) * (Math.abs(by) > 1e-5 ? 0.34 : 0) - m.yaw) * Math.min(1, dt * 1.5); m.line.length = 0; }
        // Who could not make room has nothing to wait for afterwards.
        m.backing = !stop; m.back -= dt * (stop ? 0.6 : pace); if (m.back <= 0) { m.rest = m.foe && (m.made ?? 0) > 2 ? 9 : 1; m.backing = false; } top = 0; m.v = m.push = m.slip = 0;
      } else if (m.rest > 0) {
        // Until the other is past.
        m.rest -= dt; top = 0; const f = m.foe; if (f && (f.x - m.x) * s + (f.z - m.z) * c < -size[0]) m.rest = 0;
      }
    }
    const near = Math.hypot(m.x - v.x, m.z - v.z);
    // Someone on foot whom the player cannot get past turns round and walks off: at once if they stand face to face or across the way, later if both go the same way.
    if (m.kind === 'foot') { if (m.rest > 0) m.rest -= dt; else if (m.jam > (Math.cos(v.heading - m.heading) > 0.5 ? 5 : 1.5) && trip instanceof Trip) { trip.back(false); m.jam = m.aside = 0; m.rest = 4; }
      // Where several stand round the player all of them make room, or those behind pin the one in front.
      if (m.rest <= 0 && !v.walking && this.stood > 3 && m.v < 0.25 && near < 2.3 && (this.wall as Mover | null)?.kind === 'foot') m.rest = 3; }
    // Past a parked car, a trunk or a post they swing towards the middle.
    if (drive && m.rest > 0) aside = m.off; else if (round != null) aside = round; else if (over > 0 && drive && trip.edge.d == null) {
      const free = (a: number) => [1, 4, 7].every((d) => { const p = drive.at(d, a), y = this.terrain.ride(p.x, p.z, m.y); return !this.walls.push(p.x, p.z, size[1] + 0.08, this.out, m.y) && this.terrain.surface(p.x, p.z) !== WATER && Math.abs(y - m.y) < 0.15 + d * 0.12; });
      while (over > 0.1 && !free(over)) over -= 0.2; aside = over > 0.1 ? over : 0;
    } else if (drive && trip.edge.d == null && aside >= 0) { while (aside > 0 && !this.keeps(m, drive, aside)) aside = Math.max(0, aside - 0.2); const wide = BODY[m.kind][1] + 0.12; aside = (meets ? [aside, 0, -0.3] : [aside, 0, -0.5, -1, -1.6]).find((a) => [2, 5, 8].every((d) => { const p = drive.at(d, a); return !this.walls.push(p.x, p.z, wide, this.out, m.y); })) ?? 0; }
    // Past a wall, a trunk, a post or the kerb of a street people take the side of the path that is free.
    if (!drive) { const w = trip.edge.w, free = [aside, 0, -w * 0.25 - 0.1, -w * 0.5 - 0.1, -w * 0.75, -w - 0.2].find((a) => [0.8, 2.2].every((d) => { const p = (trip as Trip).at(d, (e) => footSide(e) + a, 1), road = (q: At) => trip.edge.d == null && [1, 16].includes(this.terrain.surface(q.x, q.z)); return !this.walls.push(p.x, p.z, 0.36, this.out, m.y) && (!road(p) || road((trip as Trip).at(d, () => 0, 1))); })); aside = free ?? -w * 0.5 - 0.1; }
    m.red = waits; m.by = by; m.gave = m.v < 0.3 && gives ? m.gave + dt : m.v > 2 ? 0 : m.gave;
    m.stuck = waits ? 0 : m.v < 0.3 && m.kind !== 'foot' ? m.stuck + dt : m.v > 2 ? 0 : m.stuck;
    // Brakes and engine build up: nobody changes speed at once, unless someone steps out right in front.
    if (dt > 0) { const want = Math.max(-brake, Math.min(m.kind === 'car' ? 2 : 1.2, (top - m.v) / 0.35)), most = (want > m.push ? 14 : brake > 4.6 ? 45 : 10) * dt; m.push += Math.max(-most, Math.min(most, want - m.push)); m.v = Math.max(0, m.v + m.push * dt); if (!m.v || (top < 0.05 && m.v < 0.25)) m.v = m.push = 0; }
    // Sideways only as far as wheels roll that way, with a gentle start and end, and never onto whoever is alongside.
    if (drive) {
      const most = Math.min(1.5, 0.28 * m.v), want = Math.max(-most, Math.min(most, (aside - m.aside) * 1.2)); m.slip = Math.max(-most, Math.min(most, m.slip + Math.max(-3 * dt, Math.min(3 * dt, want - m.slip))));
      if (Math.abs(m.slip) > 1e-4) {
        const p = nosed(drive.at(0, m.aside + m.slip * dt + 0.3 * Math.sign(m.slip)), m.yaw), near = (q: At, half: readonly [number, number]) => { const then = apart(p, size, q, half); return then < 0.15 && then < apart(here, size, q, half); };
        if (this.movers.some((o) => o !== m && o.trip && Math.abs(o.x - m.x) < 8 && Math.abs(o.z - m.z) < 8 && near(place(o), BODY[o.kind])) || this.heavy.some((o) => Math.abs(o.x - m.x) < 14 && Math.abs(o.z - m.z) < 14 && near(place(o), o.half)) || (Math.abs(v.x - m.x) < 8 && Math.abs(v.z - m.z) < 8 && near(place(v), v.walking ? [0.3, 0.3] : [0.9, 0.35])) || (v.bike && Math.abs(v.bike.x - m.x) < 8 && Math.abs(v.bike.z - m.z) < 8 && near(place(v.bike), [0.9, 0.35]))) m.slip = 0;
      }
      m.aside += m.slip * dt; m.yaw += (Math.atan(m.slip / Math.max(0.6, m.v)) - m.yaw) * Math.min(1, m.v * dt * 1.6);
    } else m.aside += (aside - m.aside) * Math.min(1, dt * 1.3);
    if (!drive) {
      // People walk the way they face: they turn towards their line instead of being moved onto it.
      const path = trip as Trip, side = (e: Edge) => footSide(e) + m.aside, to = path.at(1.3 + m.v * 0.6, side, 1.6), press = m.press, room = m.rest > 0 && !v.walking && near < 2.5; let tx = to.x - m.x, tz = to.z - m.z;
      // Who makes room for the player turns away and takes a step or two, wherever their own way leads.
      if (room) { tx = m.x - v.x; tz = m.z - v.z; }
      // Along a wall they brush against, not against it.
      if (press && (press.t -= dt) > 0) { const into = tx * press.x + tz * press.z; if (into < 0) { tx -= into * press.x; tz -= into * press.z; if (m.rest > 0 && Math.hypot(tx, tz) < 0.5) { const e = tx * press.z - tz * press.x < 0 ? -1 : 1; tx += e * press.z; tz -= e * press.x; } } }
      const off = turn(Math.atan2(tx, tz) - m.heading);
      m.heading = m.course = m.heading + Math.max(-1.8 * dt, Math.min(1.8 * dt, off * Math.min(1, dt * 3.5)));
      let v_ = (room ? Math.max(0.8, m.v) : m.v) * Math.max(room ? 0 : 0.35, Math.cos(off)), shut = false;
      // Where several meet at one spot each would wait for the others for good: they turn their shoulders and slip through.
      m.slim = m.stuck > 0.6 || m.rest > 0 ? 3 : Math.max(0, (m.slim ?? 0) - dt);
      // Nor does anyone walk into somebody: they stop short, turning on the spot until the way they face is free.
      if (v_ > 0) {
        const mine = place(m), next = { ...mine, x: m.x + mine.dx * (v_ * dt + 0.05), z: m.z + mine.dz * (v_ * dt + 0.05) }, hits = (o: { x: number; z: number; heading: number }, half: readonly [number, number], keep = 0.06) => { if (Math.abs(o.x - m.x) > 9 || Math.abs(o.z - m.z) > 9) return false; const q = place(o), then = apart(next, size, q, half), nearer = apart(mine, size, q, half) - then; return then < keep && nearer > (then < keep - 0.11 ? 0 : 0.3 * (v_ * dt + 0.05)); }; // sideways past somebody is no step into them
        if (hits(v, v.walking ? [0.3, 0.3] : [0.9, 0.35]) || (v.bike && hits(v.bike, [0.9, 0.35])) || this.movers.some((o) => o !== m && o.trip && Math.abs(o.y - m.y) < 2.5 && hits(o, BODY[o.kind], o.kind === 'foot' && (m.slim ?? 0) > 0 ? -0.14 : 0.06)) || this.heavy.some((o) => hits(o, o.half))) { v_ = m.v = m.push = 0; shut = true; }
      }
      const vx = Math.sin(m.heading) * v_, vz = Math.cos(m.heading) * v_; m.x += vx * dt; m.z += vz * dt;
      if (trip.edge.d == null) for (let k = 0; k < 3 && this.walls.push(m.x, m.z, 0.24, this.out, m.y); k++) { m.x += this.out.x; m.z += this.out.z; const l = Math.hypot(this.out.x, this.out.z); if (l > 1e-4) m.press = { x: this.out.x / l, z: this.out.z / l, t: 0.5 }; }
      const line = path.at(0, side, 1.6), far = (m.x - line.x) * line.dx + (m.z - line.z) * line.dz; m.stuck = shut || (far < v_ * dt * 0.2 && v_ > 0.3) || (m.v < 0.2 && by && by !== v && !waits) ? m.stuck + dt * (v_ > 0.3 ? 1 : 0.4) : Math.max(0, m.stuck - dt * 2);
      path.go(Math.max(0, Math.min(v_ * dt * 2, far)));
      // Who cannot get on turns round, as anyone would who finds the way shut.
      const wet = this.terrain.surface(m.x, m.z) === WATER && trip.edge.d == null; if (wet || m.stuck > 1.6) { if (wet && !this.seen(v, m.x, m.z, m.y, m.kind)) return false; if (m.stuck > 1.6) { path.back(); m.stuck = m.aside = 0; } }
      m.y += (this.terrain.ride(m.x, m.z, m.y) - m.y) * Math.min(1, dt * 14);
      this.moves(m, dt, v_, m.course);
      return true;
    }
    // Who drives off from somebody beside their rear wheel goes on, though the first metre may bring the two a finger's breadth closer: held there, both would stand for good.
    // Whatever they misjudged, nobody takes a step into someone else: they brake as hard as they can just before, and stop at the very last.
    if (drive && dt > 0 && m.v > 0) {
      const soon = nosed(drive.at(0.25 + m.v * 0.12, m.aside), m.yaw), next = nosed(drive.at(m.v * dt + 0.02, m.aside), m.yaw), others = [...this.movers.filter((o) => o !== m && o.trip).map((o) => [o, BODY[o.kind]] as const), ...this.heavy.map((o) => [o, o.half] as const), ...(v.walking ? [] : [[v, [0.9, 0.35]] as const]), ...(v.bike ? [[v.bike, [0.9, 0.35]] as const] : [])];
      for (const [o, half] of others) if (Math.abs(o.x - m.x) < 13 && Math.abs(o.z - m.z) < 13 && !('y' in o && Math.abs((o as Mover).y - m.y) > 2.5)) { const q = place(o), now = apart(here, size, q, half); if (now > 2.5) continue; const then = apart(next, size, q, half); if ((o === v || then > -0.04) && now < 0.3 && now - then < 0.4 * (m.v * dt + 0.02) && (o.x - m.x) * here.dx + (o.z - m.z) * here.dz < 0) continue; if (then < 0.01 && then < now) m.v = m.push = 0; else { const later = apart(soon, size, q, half); if (later < 0.04 && later < now) m.v = Math.max(0, m.v - 9 * dt); } }
    }
    if (!trip.go(m.v * dt)) { if (m.kind !== 'car' || !this.far || !this.seen(v, m.x, m.z, m.y, m.kind)) return false; m.beyond = this.onward(m); if (!m.beyond) { drive.reverse(m.v * dt); m.v = 0; } return true; }
    const p = drive.at(0, m.aside), was = m.course; if (this.terrain.surface(p.x, p.z) === WATER && trip.edge.d == null) return false;
    m.x = p.x; m.z = p.z; m.course = Math.atan2(p.dx, p.dz); m.heading = m.course - m.yaw;
    m.y += (this.terrain.ride(m.x, m.z, m.y) - m.y) * Math.min(1, dt * 14);
    this.moves(m, dt, top, was);
    return true;
  }
  /** Legs, wheels and tracks of someone who has just gone a step on. `top` is how fast they walk, or how fast they could ride. */
  private moves(m: Mover, dt: number, top: number, was: number) {
    const s = Math.sin(m.course), c = Math.cos(m.course);
    m.walker?.update(dt, { x: m.x, y: m.y, z: m.z, heading: m.heading, tilt: 0, speed: top, vx: Math.sin(m.heading) * top, vz: Math.cos(m.heading) * top }, (x, z) => this.terrain.foot(x, z, m.y));
    if (m.bike) {
      const climb = (this.terrain.ride(m.x + s, m.z + c, m.y) - this.terrain.ride(m.x - s, m.z - c, m.y)) / 2; m.lean += (Math.max(-0.35, Math.min(0.35, (m.v * turn(m.course - was)) / dt / 9.8)) - m.lean) * Math.min(1, dt * 5);
      this.marks?.wheel(m, m.x - s * 0.5, m.z - c * 0.5); m.bike.group.position.set(m.x, m.y, m.z); m.bike.group.rotation.y = m.heading; m.bike.update(dt, { speed: m.v, rest: true, ground: (left, on) => this.terrain.ride(m.x + c * left + s * on, m.z - s * left + c * on, m.y) - m.y, cadence: climb < -0.02 || (m.v < 0.4 && top < 0.4) ? 0 : 62 + (m.number % 20), lean: m.lean, pitch: Math.atan(climb), steer: 0, hard: Math.max(0, climb * 8), stand: false });
    }
  }
  /** They are gone, and with them whoever does as they do. */
  private quit(m: Mover) { m.trip = null; }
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
    const rib = (u: number) => { const x = 0.04 + u * 0.62, lead = 0.07 + 0.09 * Math.sin(Math.min(1, u * 2.2) * Math.PI * 0.5) - 0.24 * Math.max(0, u - 0.42) ** 1.2 * 1.6, wide = (0.17 * (1 - u ** 2.6) + 0.012) * (u > 0.5 && Math.round(u * 24) % 2 ? 0.8 : 1); return [[x, 0.03, lead], [x, 0.03, lead - wide]]; };
    for (const e of [-1, 1]) for (let i = 0; i < 24; i++) { const [a, b] = rib(i / 24), [c, d] = rib((i + 1) / 24), f = (v: number[]) => [v[0] * e, v[1], v[2]]; p.push(...(e > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c]).flatMap(f)); }
    const wings = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); wings.computeVertexNormals();
    const gull = named(partsMaterial('gull'), 'bird', { flags: FLAG.bird.gull }), make = gull.onBeforeCompile; gull.side = THREE.DoubleSide;
    gull.onBeforeCompile = (s, r) => { make.call(gull, s, r); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFlap;').replace('vLook = aLook;', 'vLook = aLook; { float out_ = max(0.0, abs(position.x) - 0.04), far = max(0.0, out_ - 0.26); transformed.y += out_ * 0.95 * aFlap - far * (0.55 + 0.75 * aFlap); }');
      // White below, lit by what comes through the thin feathers from above.
      s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb = vec3(0.34, 0.35, 0.36) + 0.2 * diffuseColor.rgb;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (!gl_FrontFacing) normal = -normal;'); };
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
