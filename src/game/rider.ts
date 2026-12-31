// The rider: pedalling power in, movement over the map out.
import type { Edge } from '../world/data';
import { DRAG, SOLID, WATER } from '../world/surfaces';
import type { Obstacles } from '../world/obstacles';
import type { Terrain } from '../world/terrain';
import { type Lanes, lanesOf } from './lane';
import { ROADS, Route, type RoadGraph } from './roads';

export interface Controls {
  powerW: number;
  /** -1 left to 1 right. */
  steer: number;
  /** 0 to 1. */
  brake: number;
}

const WHEEL = 0.55, WIDE = 0.4; // metres from the middle to each end, and kept clear around them
const RISE = 0.8, STEEP = 0.85, DROP = 1.3; // metres ahead that are looked at, and the rise and fall over them that stop a bike
const LEDGE = 0.9; // metres up or down in a single short step that no bike takes
const HAIRPIN = 2.6; // m/s in the sharpest bends
const GRIP = 5.4, EASE = 1.8, HARD = 3.2; // m/s2: sideways in a corner, when slowing down ahead of one, and at most, when it comes as a surprise
const ACROSS = 14, LEVEL = 0.5; // metres to a way beside a one-way street that one may cross over to when turning round, and up or down on the way there
const SEEK = 150, SEEKING = 4.5; // metres to ride on for such a place, and how fast
const SWING = 2.3, SLOW = 1.3; // seconds and speed of a turn on the road
const ROOM = 6.6; // metres before a dead end where the bike turns, before its rounded line does
const LOW = 2; // metres of room under a deck without which nobody rides there
const CHANGE = 8; // percent of slope that the felt gradient may change in a second
const SIDE = 0.24, VEER = 0.12; // metres to the side for each metre ridden, at most, and the change of that in a metre
const AHEAD = [0, 1.2, 2.4, 3.6, 4.8, 6, 7.5], NEAR = 5, HOLD = 4; // metres at which something in the way is looked for, how many of them also ask for kerbs and steps, and metres for which a line round something is kept
const ROUND_IT = 7.5; // m/s at which one rides round something in the way
const WHIP = 2.7; // radians a second
export const CUT = 26; // metres before a sharp corner at which the bike starts to move to the middle for it
export const LATE = 7; // metres before a corner by which the bike must be where it can take it
const G = 9.81, RHO = 1.225, CDA = 0.32, CRR = 0.004, BIKE_KG = 9;

/** Next speed in m/s after `dt` seconds. */
export function nextSpeed(v: number, powerW: number, gradePct: number, brake: number, dt: number, riderKg = 75, drag = 1): number {
  const m = riderKg + BIKE_KG, slope = Math.atan(gradePct / 100);
  const push = Math.min(320, (powerW * 0.97) / Math.max(v, 0.8));
  const resist = m * G * (Math.sin(slope) + CRR * drag * Math.cos(slope)) + 0.5 * RHO * CDA * v * v + brake * m * 4.5;
  // Never roll backwards: a rider puts a foot down.
  return Math.min(22, Math.max(0, v + ((push - resist) / m) * dt));
}

/** How far right of the middle to ride where no street has been measured (see `lane.ts`): on paths, yards and in tests. */
export const keepRight = (e: Edge) => (e.k === 'cycleway' || e.k === 'path' || e.k === 'footway' || e.k === 'track' || e.k === 'pedestrian' ? Math.min(0.7, e.w * 0.2) : Math.min(2.6, e.w * 0.28));

const INTO = 1.1, SOON = 14; // metres further out than a path is ridden that one may still be when it begins, and how far ahead of it that is looked at
/** The usual place on the road `ahead` metres on, metres right of its middle. Ahead of a path the bike comes in from the kerb of a wide street in good time, or it would ride beside the path at first. */
export function placeOn(route: Route, graph: RoadGraph, lanes: Lanes | undefined, ahead = 0): number {
  const { leg, s } = route.at(ahead), e = graph.edges[leg.edge], usual = lanes?.at(leg, s) ?? keepRight(e); if (!ROADS.has(e.k) || usual < INTO) return usual;
  const next = route.until(ahead, SOON, (q) => !ROADS.has(q.k)); return next ? Math.min(usual, keepRight(next.edge) + INTO + SIDE * next.d) : usual;
}

const ANYWHERE: [number, number] = [-Infinity, Infinity];
/** The next number of metres to the side for each metre ridden, for a bike `off` metres right of the middle that should be at `target`. `room` is where the next corner can be taken, `along` how the line itself moves over. */
export function steer(off: number, veer: number, target: number, [least, most]: [number, number], hurry: Hurry, along: number, speed: number, step: number): number {
  // A turn asked for at the last moment: too far inside the corner the line would fold back in a loop, so over at once.
  const late = off < least - 0.1 || off > most + 0.1, gap = target - off, pull = gap * (late ? 0.9 : [0.15, 0.22, 0.45][hurry]);
  // Never faster to the side than can be straightened up again by the time one is there, or one would end up beyond it.
  const stop = Math.sqrt((late ? 0.8 : Math.min(0.5, 4 / Math.max(1, speed * speed))) * Math.abs(gap)), ask = Math.max(-stop, Math.min(stop, pull)), side = SIDE * (late ? 2.2 : [1, 1, 1.5][hurry]), way = Math.max(-side, Math.min(side, ask + along));
  // Whoever still moves away from where they should be straightens up without delay.
  const v2 = Math.max(1, speed * speed), beyond = veer * gap > 0 && Math.abs(veer) > stop ? Math.min(0.3, 5 / v2, (veer * veer) / (2 * Math.abs(gap) + 0.1)) : 0;
  const turn = (late ? 0.4 : Math.max(beyond, Math.min(VEER * [1, 2, 3][hurry], (veer * gap < 0 ? 2.2 : [1.3, 1.9, 2][hurry]) / v2))) * step; return veer + Math.max(-turn, Math.min(turn, way - veer));
}

/** 0: in one's own time, 1: for a corner, 2: something is in the way, or the way has narrowed. */
export type Hurry = 0 | 1 | 2;
/** Is the bike still beside a path that it has turned into from a wide street? */
export const beside = (e: Edge, off: number, target: number) => !ROADS.has(e.k) && Math.abs(off - target) > 0.5;

export class Rider {
  private readonly lanes: Lanes;
  x = 0; y = 0; z = 0;
  /** Radians; forward is (sin, cos) on x and z. */
  heading = 0;
  speed = 0; lean = 0; grade = 0; steer = 0;
  distance = 0; climb = 0; seconds = 0; joules = 0;
  follow = true;
  /** Metres to swing left of the usual line, to pass someone. */
  dodge = 0;
  riderKg = 75;
  route: Route;
  private pull = { x: 0, z: 0 }; // offset from the riding line, faded out after joining it
  private low = 0; private rising = false; // the lowest point since the last climb, or the highest of the present one
  private offNow = 0;
  private usual = 0;
  /** Metres left of the usual line right now. */
  get swung() { return this.usual - this.offNow; }

  constructor(private terrain: Terrain, private graph: RoadGraph, private obstacles: Pick<Obstacles, 'push'>) {
    this.route = new Route(graph, 0, 0, 0); this.lanes = lanesOf(graph, terrain); graph.clear = (x, z) => this.open(x, z);
  }

  /** Put the rider on the road nearest to a point and start afresh from standstill. */
  place(x: number, z: number, heading = this.heading, accept?: (e: Edge) => boolean) {
    this.route = new Route(this.graph, x, z, heading, accept, undefined, true); this.due = false; this.seek = null; this.veer = 0; this.brakes = 0;
    let p = this.route.sample(0, () => this.lane(), 56);
    this.pull = { x: 0, z: 0 }; this.turning = null; this.spin = 0;
    this.y = this.level(p);
    this.x = p.x; this.z = p.z; this.offNow = this.usual = this.side();
    p = this.route.sample(0, () => this.offNow, 56);
    this.x = p.x; this.z = p.z; this.heading = Math.atan2(p.dx, p.dz);
    this.y = this.level(p);
    this.speed = this.lean = this.tip = this.grade = this.steer = 0;
    this.low = this.y; this.rising = false;
  }

  /** Room beside the way to cut a corner: nothing solid, no water, no bank. */
  private open(x: number, z: number) { const y = this.terrain.street(x, z); return this.terrain.deck(x, z) == null && !this.terrain.wet(x, z, y) && !this.obstacles.push(x, z, 0.6, this.shove, y) && [[1, 0], [0, 1]].every(([u, v]) => Math.abs(this.terrain.street(x + u, z + v) - this.terrain.street(x - u, z - v)) < 0.5); }
  /** The usual place on the road `ahead` metres on, metres right of its middle. */
  private lane(ahead = 0): number { return placeOn(this.route, this.graph, this.lanes, ahead); }
  /** How much further right than here the line lies `ahead` metres on. Where another street begins, the bike moves over in its own time. */
  private drift(ahead: number) { const d = this.lane(ahead) - this.lane(), most = SIDE * Math.abs(ahead); return Math.max(-most, Math.min(most, d)); }

  /** Height of the road the route is on: a bridge, or the floor of an underpass, also just inside its mouth where the map no longer calls the way a tunnel. */
  private level(p: { x: number; z: number }) {
    const e = this.route.edge, d = e.d != null ? this.terrain.ownDeck(p.x, p.z, e.d) ?? this.terrain.deck(p.x, p.z) : null;
    if (e.t || this.graph.joins(e, (o, x, z) => !!o.t && !!this.terrain.bore(x, z, -9))) { const y = this.terrain.ride(p.x, p.z, -9); if (e.t || this.terrain.bore(p.x, p.z, -9)) return y; }
    if (d != null) return d;
    const land = this.terrain.street(p.x, p.z); if (this.terrain.deck(p.x, p.z) == null) return land;
    // The outline of a deck reaches past the way that is called a bridge: whoever is on that road is on the deck, not in the gap below it.
    let next: number | null = null; this.graph.joins(e, (o, x, z) => { if (o.d == null || Math.hypot(x - p.x, z - p.z) >= 5) return false; next = this.terrain.ownDeck(p.x, p.z, o.d); return next != null; });
    if (next != null && next > land) return next;
    // Where a way passes beneath with room to spare it stays below, even if it climbs up to that bridge further on.
    const low = this.terrain.deck(p.x, p.z, land + LOW - 1.5); return low != null && low > land && low - land < LOW ? low : land;
  }

  /** Stand the bike here, off the roads. False if there is no room for it. */
  put(x: number, z: number, y: number, heading: number): boolean {
    const was = { x: this.x, y: this.y, z: this.z, heading: this.heading }, aloft = this.terrain.onDeck(x, z, y);
    Object.assign(this, { x, z, y: this.terrain.ride(x, z, y) });
    for (let k = 0; k < 8; k++) {
      this.x = x; this.z = z; this.heading = heading + Math.ceil(k / 2) * (k % 2 ? 1 : -1) * (Math.PI / 8);
      if (this.settle(6, aloft) > 0.03 || Math.hypot(this.x - x, this.z - z) > 1 || this.terrain.wet(this.x, this.z, this.y)) continue;
      this.follow = false; this.turning = null; this.spin = this.still = this.speed = this.lean = this.tip = this.grade = this.steer = 0;
      this.y = this.low = this.terrain.ride(this.x, this.z, this.y); return true;
    }
    Object.assign(this, was); return false;
  }

  resetTrip() { this.held.until = 0; this.distance = this.climb = this.seconds = this.joules = 0; this.low = this.y; this.rising = false; }

  /** Follow the roads, or not. True if the nearest road was so far off that the rider was moved there. */
  setFollow(on: boolean): boolean {
    if (on === this.follow) return false;
    this.follow = on; this.still = this.spin = 0; this.turning = null;
    if (!on) return false;
    this.route = new Route(this.graph, this.x, this.z, this.heading, undefined, this.route.past, true); this.due = false; this.seek = null; this.veer = 0;
    this.offNow = this.usual = this.side();
    const p = this.route.sample(0, () => this.offNow, 56);
    this.pull = { x: this.x - p.x, z: this.z - p.z };
    // Never glide through what stands between.
    const far = Math.hypot(this.pull.x, this.pull.z), n = Math.ceil(far / 0.5); let blocked = far > 9;
    for (let k = 0; k < n && !blocked; k++) blocked = this.obstacles.push(p.x + (this.pull.x * k) / n, p.z + (this.pull.z * k) / n, 0.2, this.shove, this.y) || this.terrain.wet(p.x + (this.pull.x * k) / n, p.z + (this.pull.z * k) / n, this.y);
    if (blocked) this.place(this.x, this.z);
    // The street is one-way against them: round they go.
    else if (Math.cos(Math.atan2(p.dx, p.dz) - this.heading) < -0.3) this.swingTo();
    return blocked;
  }

  turnBack(dead = false) {
    if (!this.follow) { this.spin = this.spin ? 0 : Math.PI; return; }
    if (this.turning) return;
    // Slow down first.
    if (!dead && this.speed > HAIRPIN) { this.due = true; return; }
    // Where there is no way over to the other carriageway, on to the next place where there is one, if it comes soon.
    const oneWay = this.route.edge.o && !this.route.edge.c, aside = oneWay ? this.beside() : null; if (oneWay && !aside && !dead && (this.seek ?? SEEK) > 0) { this.seek ??= SEEK; this.due = false; return; }
    this.due = false; this.seek = null;
    // On a one-way street over to the other carriageway or the cycle path, if there is one within reach. Else back to the last corner, where the route leaves the street.
    if (aside) this.route = aside; else this.route.turnBack(dead);
    this.swingTo();
  }
  /** Turn round on the spot, as someone does who lifts the bike round where the street is full. False where that would lead against the traffic. */
  turnHere(): boolean {
    if (!this.follow || this.turning || (this.route.edge.o && !this.route.edge.c)) return false;
    const off = this.offNow; this.due = false; this.seek = null; this.route.turnBack(); this.swingTo(); this.offNow = -off;
    const p = this.route.sample(0, () => this.offNow, 56); Object.assign(this.turning!, { x: this.x - p.x, z: this.z - p.z, wide: 0, long: 3.2 }); return true;
  }
  /** A way back beside a one-way street that can be reached from here. */
  private beside(): Route | null {
    const h = this.heading + Math.PI, here = this.route.edge, sx = Math.sin(h), sz = Math.cos(h);
    const fits = (e: Edge) => { if (e === here || e.t || (e.d == null) !== (here.d == null) || e.k === 'service') return false; return e.p.some(([x, z], i) => { if (!i) return false; const [u, w] = e.p[i - 1], l = Math.hypot(x - u, z - w) || 1, c = ((x - u) * sx + (z - w) * sz) / l; return e.o && !e.c ? c > 0.8 : Math.abs(c) > 0.8; }); };
    const n = this.graph.nearest(this.x, this.z, fits); if (n.distance > ACROSS) return null; const to = new Route(this.graph, this.x, this.z, h, fits, this.route.past, true), p = to.sample(0, () => 0.6), dx = p.x - this.x, dz = p.z - this.z, m = Math.ceil(Math.hypot(dx, dz) / 0.4); if (p.dx * sx + p.dz * sz < 0.7) return null;
    let y = this.y; for (let k = 1; k <= m; k++) { const x = this.x + (dx * k) / m, z = this.z + (dz * k) / m, on = this.terrain.ride(x, z, y); if (Math.abs(on - y) > 0.25 || Math.abs(on - this.y) > LEVEL || this.obstacles.push(x, z, WIDE, this.shove, on) || this.terrain.wet(x, z, on)) return null; y = on; }
    return to;
  }
  /** Turn round, from where the bike is, onto the route as it is now. */
  private swingTo() {
    this.veer = 0; this.offNow = this.usual = this.side();
    const p = this.route.sample(0, () => this.offNow, 56);
    this.pull = { x: 0, z: 0 };
    const x = this.x - p.x, z = this.z - p.z, s = Math.sin(this.heading), c = Math.cos(this.heading), left = -(x * c - z * s);
    this.turning = { t: 0, x, z, from: this.heading, way: left < -0.05 ? -1 : 1, wide: Math.max(0.5, Math.min(2.6, Math.abs(left) / 2)), long: Math.max(SWING, Math.hypot(x, z) / 2.2) };
  }
  /** Asked to turn round, but still too fast for it. */
  private due = false;
  /** Metres left in which to look for a place to cross over to the other carriageway. */
  private seek: number | null = null;
  /** Turning round on the road: seconds since it began, where from (seen from the new line), and which way and how wide. */
  private turning: { t: number; x: number; z: number; from: number; way: number; wide: number; long: number } | null = null;
  private spin = 0; // radians still to turn when riding freely
  /** Half a circle over to the other side of the road. */
  private swingRound(dt: number) {
    const w = this.turning!, p = this.route.sample(0, () => this.offNow, 56);
    w.t += dt / w.long;
    const u = Math.min(1, w.t), e = u * u * (3 - 2 * u), a = Math.PI * e, back = (1 + Math.cos(a)) / 2, out = w.wide * Math.sin(a);
    this.x = p.x + w.x * back + Math.sin(w.from) * out; this.z = p.z + w.z * back + Math.cos(w.from) * out;
    const end = Math.atan2(p.dx, p.dz), whole = Math.PI + w.way * Math.atan2(Math.sin(end - w.from - Math.PI), Math.cos(end - w.from - Math.PI));
    this.heading = w.from + w.way * whole * e;
    if (u === 1) this.turning = null;
  }

  /** How fast the wheels turn: backwards when the bike is walked back. */
  get pace() { return this.still > 0.4 ? -0.9 : this.speed; }
  get street() { return this.follow ? this.route.edge.n : undefined; }

  update(dt: number, c: Controls) {
    if (dt <= 0) return;
    const cls = this.terrain.surface(this.x, this.z);
    const onDeck = !!this.terrain.bore(this.x, this.z, this.y) || Math.abs(this.y - this.terrain.ground(this.x, this.z)) > 0.6;
    const drag = this.follow || onDeck || cls === WATER ? 1 : DRAG[cls & ~SOLID] ?? 1;
    this.speed = nextSpeed(this.speed, c.powerW, this.grade, c.brake, dt, this.riderKg, drag);
    // Someone who keeps braking at a standstill walks the bike backwards, out of a corner.
    this.still = !this.follow && c.brake > 0.5 && c.powerW < 30 && this.speed < 0.05 ? this.still + dt : 0;
    const step = this.still > 0.4 ? -0.9 * dt : this.speed * dt, before = this.heading;
    // Handlebars turn in gently at speed and straighten quickly.
    const easing = c.steer * this.steer > 0 || !this.steer ? 7 - 3.6 * Math.min(1, this.speed / 9) : 8;
    this.steer += (c.steer - this.steer) * Math.min(1, dt * easing);

    if (this.follow) this.along(step, dt); else this.freely(step, dt);

    // Lean into the turn as physics asks, within reason.
    let turned = this.heading - before;
    turned = Math.atan2(Math.sin(turned), Math.cos(turned));
    const wanted = Math.atan((this.speed * (turned / dt)) / G);
    // A bike tips in and comes up again over most of a second: the lean has weight of its own.
    this.tip += ((Math.max(-0.5, Math.min(0.5, wanted)) - this.lean) * 30 - this.tip * 11) * Math.min(dt, 0.05); this.tip = Math.max(-1.1, Math.min(1.1, this.tip));
    this.lean += this.tip * dt;

    // Height and slope from the surface in front of and behind the wheels.
    const s = Math.sin(this.heading), k = Math.cos(this.heading);
    const line = this.follow && !this.turning;
    // On a road along the road, not over the bank where it bends.
    const at = (d: number) => { if (line && d) { const p = this.route.sample(d, () => this.offNow, 14); return this.terrain.ride(p.x + this.pull.x, p.z + this.pull.z, this.y); } return this.terrain.ride(this.x + s * d, this.z + k * d, this.y); };
    const y = at(0);
    this.y += Math.abs(y - this.y) > 2 ? y - this.y : (y - this.y) * Math.min(1, dt * 18);
    // The trainer gets this slope: the middle of four short pieces, so that a single step in the ground counts for nothing, and never a sudden change.
    const h = [-7, -3.5, 0, 3.5, 7].map((d) => (d ? at(d) : y)), pieces = [1, 2, 3, 4].map((i) => (h[i] - h[i - 1]) / 3.5).sort((a, b) => a - b);
    const slope = Math.max(-20, Math.min(20, (pieces[1] + pieces[2]) * 50)), by = (slope - this.grade) * Math.min(1, dt * 2.2);
    this.grade += Math.max(-CHANGE * dt, Math.min(CHANGE * dt, by));

    this.distance += Math.max(0, step);
    this.joules += c.powerW * dt;
    if (this.speed > 0.3) this.seconds += dt;
    // A rise counts in full once it is half a metre, and ends at a fall of as much, so tiny bumps do not add up to a mountain.
    if (this.rising ? this.y > this.low : this.y > this.low + 0.5) { this.climb += this.y - this.low; this.low = this.y; this.rising = true; }
    else if (this.rising ? this.y < this.low - 0.5 : this.y < this.low) { this.low = this.y; this.rising = false; }
  }

  private along(step: number, dt: number) {
    if (!this.turning) {
      // Slow down towards a dead end and turn a little before it.
      const f = this.route.fold;
      if (f != null) { if (f < ROOM) this.turnBack(true); }
    }
    // Slow down ahead of corners as a rider does, and never at a stroke.
    const most = this.turning ? Infinity : this.due ? 0 : this.seek !== null ? Math.min(SEEKING, this.manageable()) : this.manageable(); this.brakes = this.speed > most ? Math.min(HARD, this.brakes + 9 * dt) : 0;
    if (this.speed > most) this.speed = Math.max(most, this.speed - this.brakes * dt);
    if (this.seek !== null && !this.due) { const was = this.seek; this.seek -= step; if (this.seek <= 0 || !this.route.edge.o || this.route.edge.c || (Math.floor(was / 3) !== Math.floor(this.seek / 3) && this.beside())) this.due = true; }
    if (this.due && this.speed <= HAIRPIN) this.turnBack();
    if (this.turning) { this.speed = Math.min(this.speed, Math.max(SLOW, this.speed - HARD * dt)); this.swingRound(dt); return; }
    // On the outside of a bend the line is longer than the way itself, and on the inside shorter.
    const back = this.route.sample(-0.4, () => this.offNow, 28), on = this.route.sample(0.4, () => this.offNow, 28), stretch = Math.max(0.5, Math.min(2, Math.hypot(on.x - back.x, on.z - back.z) / 0.8));
    const lane = this.lane(); this.route.advance(step / stretch); const slope = step > 1e-4 ? (this.lane() - lane) / step : 0;
    // Change sides of the road gradually when the road's width changes.
    const usual = this.usual = this.side(), target = this.aim(usual);
    // Along the line as it moves over, and towards it: never more sideways than a rider would steer, nor with a jerk of the bars.
    const room = this.swinging ? this.route.corner(LATE) : ANYWHERE; this.veer = steer(this.offNow, this.veer, target, room, (this.around && !this.swinging) || beside(this.route.edge, this.offNow, target) ? 2 : this.swinging || this.byWater ? 1 : 0, Math.abs(slope) > 0.4 || this.dodge ? 0 : slope, this.speed, step); this.offNow += this.veer * step;
    const p = this.route.sample(0, () => this.offNow, 56);
    const fade = Math.exp(-dt * 1.6);
    this.pull.x *= fade; this.pull.z *= fade;
    const x = p.x + this.pull.x, z = p.z + this.pull.z;
    this.x = x; this.z = z;
    const wanted = Math.atan2(p.dx, p.dz) - Math.atan(this.veer);
    let d = wanted - this.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    // Where the way itself doubles back within a few metres, no faster than a bike can be swung round.
    this.heading += Math.max(-WHIP * dt, Math.min(WHIP * dt, d * Math.min(1, dt * 9)));
  }

  /** How fast the bike may go here, so that it can still slow down without haste for every bend ahead. */
  private manageable(): number {
    const v = this.speed; if (v <= HAIRPIN) return Infinity;
    const f = this.route.fold; let most = f == null ? this.around ? ROUND_IT : Infinity : Math.sqrt(SLOW * SLOW + 2 * EASE * Math.max(0, f - ROOM)), was = this.route.sample(0, () => this.offNow, 8);
    for (let d = 2, far = (v * v - HAIRPIN * HAIRPIN) / (2 * EASE) + 4; d < far; d += 2) {
      const p = this.route.sample(d, () => this.offNow, 8), bend = Math.abs(Math.atan2(p.dx * was.dz - p.dz * was.dx, p.dx * was.dx + p.dz * was.dz)) / 2; was = p;
      const through = Math.max(HAIRPIN, Math.min(Math.sqrt(GRIP / Math.max(bend, 1e-3)), 2.2 / Math.max(bend, 1e-3))); if (through < v) most = Math.min(most, Math.sqrt(through * through + 2 * EASE * Math.max(0, d - 3)));
    }
    return most;
  }
  private brakes = 0; // m/s2 right now
  private veer = 0; // metres to the right for each metre ridden

  private tip = 0; // radians a second
  /** How sharply the way bends within the next metres, in radians a metre. */
  get bend() {
    let most = 0, was = this.route.sample(0, () => this.offNow, 8); for (let d = 1.5; d < 4 + this.speed * 3; d += 1.5) { const p = this.route.sample(d, () => this.offNow, 8); most = Math.max(most, Math.abs(Math.atan2(p.dx * was.dz - p.dz * was.dx, p.dx * was.dx + p.dz * was.dz)) / 1.5); was = p; }
    return most;
  }
  /** A comfortable speed for what lies ahead. */
  get calm() { const b = Math.max(0.01, this.bend); return Math.max(1.5, Math.min(Math.sqrt(1.4 / b), 1.3 / b)); }
  private still = 0; // seconds of braking at a standstill
  /** Radians a second that the bars turn the bike at full lock: tight at walking pace, wide at speed. */
  private get swing() { return Math.min(1.5, 0.7 + this.speed * 0.4, 4.6 / Math.max(1, this.speed)); }

  /** Where the rider will be `t` seconds from now at this speed. */
  foresee(t: number): { x: number; z: number } {
    const d = this.speed * t;
    if (!this.follow) {
      const turn = -this.steer * this.swing * Math.min(t, 1.5); if (Math.abs(turn) < 0.02) return { x: this.x + Math.sin(this.heading) * d, z: this.z + Math.cos(this.heading) * d };
      // Round the bend for as long as the bars are likely to be held, then straight on.
      const bend = this.speed * Math.min(t, 1.5), h = this.heading + turn, on = d - bend;
      return { x: this.x + (bend * (Math.cos(this.heading) - Math.cos(h))) / turn + Math.sin(h) * on, z: this.z + (bend * (Math.sin(h) - Math.sin(this.heading))) / turn + Math.cos(h) * on };
    }
    const off = this.over(d) + this.drift(d), p = this.route.sample(d, () => off, 56), fade = Math.exp(-t * 1.6); return { x: p.x + this.pull.x * fade, z: p.z + this.pull.z * fade };
  }

  /** Where to ride instead of the usual line while someone is being passed: to their left, but on the road. */
  private aim(usual: number) { return this.dodge ? Math.max(usual - this.dodge, -Math.max(0.3, this.route.edge.w / 2 - 0.7)) : usual; }
  /** How far right of the middle the bike will be `d` metres on. Swinging out takes its metres: whoever looks ahead for a free way must see the line that is really ridden, or it leads into the one being passed. */
  private over(d: number) {
    let off = this.offNow; if (!this.dodge) return off; const to = this.aim(this.usual), hurry = beside(this.route.edge, off, to) ? 2 : 0;
    for (let gone = 0, veer = this.veer; gone < d; gone += 0.5) { const l = Math.min(0.5, d - gone); veer = steer(off, veer, to, ANYWHERE, hurry, 0, this.speed, l); off += veer * l; }
    return off;
  }

  /** Is the bike moving over for a sharp corner? */
  private swinging = false;
  /** Where on the road to ride: the usual side, if it is free, but wide enough for the next sharp corner. */
  private side(): number {
    const [least, most] = this.route.corner(CUT), usual = this.lane(), edge = Math.max(0.3, usual, this.route.edge.w / 2 - 0.3);
    // Two sharp corners close together leave no room for either side: the middle is the best there is.
    const off = Math.max(-edge, Math.min(edge, least > most ? (least + most) / 2 : Math.max(least, Math.min(most, usual)))); this.swinging = Math.abs(off - usual) > 0.05; return this.clearSide(usual, this.swinging ? off : usual);
  }

  private byWater = false;
  /** Is something being ridden round, on which line, and how far that line still holds? Without it the bike would turn back as soon as nothing is right ahead. */
  private around = false; private held = { off: 0, until: 0 };
  /** The usual side of the road, or closer to the middle where a wall or a trunk is in the way just ahead. `wide` is where a sharp corner asks to ride, if there is room. */
  private clearSide(usual: number, wide = usual) {
    // On a bridge, and just before it, between its railings.
    const e = this.route.edge; if (e.d != null || this.graph.joins(e, (o) => o.d != null)) {
      const within = (off: number) => [0, 2.5, 5].every((d) => { const c = this.route.sample(d, () => 0); if (this.terrain.deck(c.x, c.z) == null) return true; const p = this.route.sample(d, () => off + 0.55); return this.terrain.deck(p.x, p.z) != null; });
      while (usual > 0 && !within(usual)) usual -= 0.15;
    }
    if (this.terrain.onDeck(this.x, this.z, this.y)) return Math.min(usual, wide);
    const middle = AHEAD.map((d) => this.route.sample(d, () => 0));
    const street = ROADS.has(this.route.edge.k), over = AHEAD.map((d) => this.drift(d)); let free: number | null = null, shore = false;
    // First between the usual side and the same on the left, and only then further out.
    const tries: number[] = [], first = wide; if (this.distance < this.held.until && Math.abs(this.held.off - usual) < 1.6) tries.push(this.held.off); if (wide !== usual) for (let k = 0, n = Math.ceil(Math.abs(wide - usual) / 0.3); k < n; k++) tries.push(wide + ((usual - wide) * k) / n);
    tries.push(usual); for (let off = usual - 0.3; off > Math.min(-usual, usual - 1.5); off -= 0.3) tries.push(off);
    const inner = tries.length; for (let d = 0.3; d < 3.4; d += 0.3) tries.push(usual + d, -usual - d);
    for (const [i, off] of tries.entries()) {
      if (i >= inner && free != null) break;
      const line = AHEAD.map((d, k) => this.route.sample(d, () => off + over[k]));
      if (line.some((p) => this.obstacles.push(p.x, p.z, WIDE, this.shove, this.y))) continue;
      // Nor up or down a step that runs along the road.
      if (line.slice(0, NEAR).some((p, k) => { const m = middle[k]; return Math.abs(this.terrain.ride(p.x, p.z, this.y) - this.terrain.ride(m.x, m.z, this.y)) > 0.12 + Math.abs(off) * 0.22; })) continue;
      // Beside water the middle of a path may be all there is: look further ahead, since the line is changed slowly.
      if (!street && [0, 2.5, 5, 9, 14].some((d) => { const p = this.route.sample(d, () => off); return [-0.3, 0, 0.3].some((r) => this.terrain.wet(p.x - p.dz * r, p.z + p.dx * r, this.y)); })) { shore = true; continue; }
      // Some streets are narrower than the map says: stay off the kerb and what is behind it.
      if (!street || line.slice(0, NEAR).every((p) => [0, 0.5].every((r) => this.lanes.laid(this.route.at(0).leg.edge, this.terrain.surface(p.x - p.dz * r, p.z + p.dx * r))))) { this.byWater = shore; return this.keep(off, first); }
      free ??= off;
    }
    this.byWater = false; return this.keep(free ?? usual, first);
  }
  private keep(off: number, first: number) { this.around = Math.abs(off - first) > 0.05; if (this.around && !(this.distance < this.held.until && off === this.held.off)) this.held = { off, until: this.distance + HOLD }; return off; }

  private shove = { x: 0, z: 0 };

  /** Slide the bike clear of what it touches. Returns how much it still overlaps after that. */
  private settle(tries: number, aloft = false): number {
    const p = this.shove;
    let left = 0;
    for (let i = 0; i <= tries; i++) {
      left = 0;
      for (const at of [WHEEL, -WHEEL]) {
        const s = Math.sin(this.heading), c = Math.cos(this.heading);
        if (!this.obstacles.push(this.x + s * at, this.z + c * at, WIDE, p, this.y, aloft)) continue;
        left = Math.max(left, Math.hypot(p.x, p.z));
        if (i === tries) continue;
        this.x += p.x; this.z += p.z;
        // A push on one end from the side also turns the bike along the wall.
        this.heading += Math.max(-0.05, Math.min(0.05, (p.x * c - p.z * s) * Math.sign(at) * 0.6));
      }
      if (!left) return 0;
    }
    return left;
  }

  /** Can the bike roll this way? Hills, rock and kerbs yes, walls and sheer drops no. */
  private gentle(dx: number, dz: number): boolean {
    const l = Math.hypot(dx, dz); if (l < 1e-6) return true;
    const y = this.terrain.ride(this.x, this.z, this.y), ahead = this.terrain.ride(this.x + (dx / l) * RISE, this.z + (dz / l) * RISE, y) - y;
    return ahead < STEEP && ahead > -DROP;
  }

  private trail: { x: number; z: number; heading: number }[] = []; // where the bike came from, riding freely
  private freely(step: number, dt: number) {
    const from = { x: this.x, z: this.z }, aloft = this.terrain.onDeck(this.x, this.z, this.y), tight = this.settle(0, aloft);
    let was = { x: this.x, z: this.z, heading: this.heading };
    const undo = () => { this.x = was.x; this.z = was.z; this.heading = was.heading; };
    // Tight at walking pace, wide at speed. Turning on the spot helps out of corners.
    // Heading grows towards +x from +z, which is a left turn on the map, so right is negative.
    this.heading -= this.steer * this.swing * dt * (step < 0 ? -0.6 : 1);
    if (this.spin) { const by = Math.min(this.spin, dt * Math.min(1.9, 0.5 + (Math.PI - this.spin) * 2, 0.35 + this.spin * 2)); this.heading += by; this.spin -= by; this.speed = Math.min(this.speed, Math.max(SLOW, this.speed * Math.exp(-dt * 6))); }
    // Short steps, so that speed never carries the bike through anything.
    const n = Math.max(1, Math.ceil(Math.abs(step) / 0.2)), end = step < 0 ? -0.7 : 0.7;
    for (let i = 0; i < n; i++) {
      const dx = (Math.sin(this.heading) * step) / n, dz = (Math.cos(this.heading) * step) / n;
      // Slide along the shore instead of stopping dead.
      const dry = (x: number, z: number) => this.gentle(x - this.x, z - this.z) && !this.terrain.wet(x, z, this.y) && !this.terrain.wet(x + Math.sin(this.heading) * end, z + Math.cos(this.heading) * end, this.y);
      if (dry(this.x + dx, this.z + dz)) { this.x += dx; this.z += dz; } else if (dry(this.x + dx, this.z)) this.x += dx; else if (dry(this.x, this.z + dz)) this.z += dz;
      // On a bridge only its railings count, but walls do from the moment the bike rolls off it.
      // Too narrow, or pushed into the water: stay. But someone who starts out squeezed may wriggle free.
      const over = aloft && this.terrain.onDeck(this.x, this.z, this.y);
      const high = this.terrain.ride(was.x, was.z, this.y);
      if ((this.settle(6, over) > Math.max(0.03, tight) || Math.abs(this.terrain.ride(this.x, this.z, high) - high) > LEDGE || (this.terrain.wet(this.x, this.z, this.y) && !this.terrain.wet(was.x, was.z, this.y)))) { undo(); break; }
      was = { x: this.x, z: this.z, heading: this.heading };
    }
    // Whoever walks the bike back and is held fast goes out the way they came in.
    let last: { x: number; z: number; heading: number } | undefined = this.trail[this.trail.length - 1]; if (last && Math.hypot(last.x - from.x, last.z - from.z) > 3) { this.trail.length = 0; last = undefined; }
    if (step >= 0) { if (!last || Math.hypot(last.x - this.x, last.z - this.z) > 0.4) { this.trail.push({ x: this.x, z: this.z, heading: this.heading }); if (this.trail.length > 12) this.trail.shift(); } }
    else if (last && Math.hypot(this.x - from.x, this.z - from.z) < -step * 0.3) {
      const dx = last.x - this.x, dz = last.z - this.z, d = Math.hypot(dx, dz), by = Math.min(1, -step / (d || 1)), a = last.heading - this.heading;
      this.x += dx * by; this.z += dz * by; this.heading += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 3); if (d < 0.1) this.trail.pop();
    }
    const moved = Math.hypot(this.x - from.x, this.z - from.z);
    if (step >= 0 && moved < step * 0.95) this.speed = Math.max(moved / dt, this.speed * Math.exp(-dt * 8));
  }
}
