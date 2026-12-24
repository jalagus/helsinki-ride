// The rider: pedalling power in, movement over the map out.
import type { Edge } from '../world/data';
import { DRAG, SOLID, WATER } from '../world/surfaces';
import type { Obstacles } from '../world/obstacles';
import type { Terrain } from '../world/terrain';
import { ROADS, Route, type RoadGraph } from './roads';

export interface Controls {
  powerW: number;
  /** -1 left to 1 right. */
  steer: number;
  /** 0 to 1. */
  brake: number;
}

const WHEEL = 0.55, WIDE = 0.4; // metres from the middle to each end, and kept clear around them
const G = 9.81, RHO = 1.225, CDA = 0.32, CRR = 0.004, BIKE_KG = 9;

/** Next speed in m/s after `dt` seconds. */
export function nextSpeed(v: number, powerW: number, gradePct: number, brake: number, dt: number, riderKg = 75, drag = 1): number {
  const m = riderKg + BIKE_KG, slope = Math.atan(gradePct / 100);
  const push = Math.min(320, (powerW * 0.97) / Math.max(v, 0.8));
  const resist = m * G * (Math.sin(slope) + CRR * drag * Math.cos(slope)) + 0.5 * RHO * CDA * v * v + brake * m * 4.5;
  // Never roll backwards: a rider puts a foot down.
  return Math.min(22, Math.max(0, v + ((push - resist) / m) * dt));
}

/** Asphalt, setts and paint: what lies between the kerbs. */
const CARRIAGEWAY = new Set([1, 3, 16]);
/** How far right of a road's middle to ride. */
export const keepRight = (e: Edge) => (e.k === 'cycleway' || e.k === 'path' || e.k === 'footway' || e.k === 'track' || e.k === 'pedestrian' ? Math.min(0.7, e.w * 0.2) : Math.min(2.6, e.w * 0.28));

export class Rider {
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
  private peak = 0;
  private offNow = 0;
  private usual = 0;
  /** Metres left of the usual line right now. */
  get swung() { return this.usual - this.offNow; }

  constructor(private terrain: Terrain, private graph: RoadGraph, private obstacles: Pick<Obstacles, 'push'>) {
    this.route = new Route(graph, 0, 0, 0);
  }

  /** Put the rider on the road nearest to a point and start afresh from standstill. */
  place(x: number, z: number, heading = this.heading, accept?: (e: Edge) => boolean) {
    this.route = new Route(this.graph, x, z, heading, accept);
    const p = this.route.sample(0, keepRight);
    this.pull = { x: 0, z: 0 };
    this.offNow = keepRight(this.route.edge);
    this.x = p.x; this.z = p.z; this.heading = Math.atan2(p.dx, p.dz);
    const d = this.route.edge.d != null ? this.terrain.deck(p.x, p.z) : null;
    this.y = this.route.edge.t ? this.terrain.ride(p.x, p.z, -9) : d ?? this.terrain.ground(p.x, p.z);
    this.speed = this.lean = this.grade = this.steer = 0;
    this.peak = this.y;
  }

  resetTrip() { this.distance = this.climb = this.seconds = this.joules = 0; this.peak = this.y; }

  setFollow(on: boolean) {
    if (on === this.follow) return;
    this.follow = on;
    if (!on) return;
    this.route = new Route(this.graph, this.x, this.z, this.heading);
    this.offNow = keepRight(this.route.edge);
    const p = this.route.sample(0, () => this.offNow, 56);
    this.pull = { x: this.x - p.x, z: this.z - p.z };
  }

  turnBack() {
    if (!this.follow) { this.heading += Math.PI; this.speed *= 0.2; return; }
    this.route.turnBack();
    this.speed *= 0.3;
    this.offNow = keepRight(this.route.edge);
    const p = this.route.sample(0, () => this.offNow, 56);
    this.pull = { x: this.x - p.x, z: this.z - p.z };
  }

  get street() { return this.follow ? this.route.edge.n : undefined; }

  update(dt: number, c: Controls) {
    if (dt <= 0) return;
    const cls = this.terrain.surface(this.x, this.z);
    const onDeck = !!this.terrain.bore(this.x, this.z, this.y) || Math.abs(this.y - this.terrain.ground(this.x, this.z)) > 0.6;
    const drag = this.follow || onDeck || cls === WATER ? 1 : DRAG[cls & ~SOLID] ?? 1;
    this.speed = nextSpeed(this.speed, c.powerW, this.grade, c.brake, dt, this.riderKg, drag);
    const step = this.speed * dt, before = this.heading;
    this.steer += (c.steer - this.steer) * Math.min(1, dt * 7);

    if (this.follow) this.along(step, dt); else this.freely(step, dt);

    // Lean into the turn as physics asks, within reason.
    let turned = this.heading - before;
    turned = Math.atan2(Math.sin(turned), Math.cos(turned));
    const wanted = Math.atan((this.speed * (turned / dt)) / G);
    this.lean += (Math.max(-0.5, Math.min(0.5, wanted)) - this.lean) * Math.min(1, dt * 5);

    // Height and slope from the surface in front of and behind the wheels.
    const s = Math.sin(this.heading), k = Math.cos(this.heading);
    const at = (d: number) => this.terrain.ride(this.x + s * d, this.z + k * d, this.y);
    const y = at(0);
    this.y += Math.abs(y - this.y) > 2 ? y - this.y : (y - this.y) * Math.min(1, dt * 18);
    const slope = Math.max(-20, Math.min(20, ((at(3.5) - at(-3.5)) / 7) * 100));
    this.grade += (slope - this.grade) * Math.min(1, dt * 2.2);

    this.distance += step;
    this.joules += c.powerW * dt;
    if (this.speed > 0.3) this.seconds += dt;
    // Count climbing in steps, so tiny bumps do not add up to a mountain.
    if (this.y > this.peak + 1) { this.climb += this.y - this.peak; this.peak = this.y; } else if (this.y < this.peak - 1) this.peak = this.y;
  }

  private along(step: number, dt: number) {
    this.route.advance(step);
    // Change sides of the road gradually when the road's width changes.
    const usual = this.usual = this.clearSide(keepRight(this.route.edge)), target = this.dodge ? Math.max(usual - this.dodge, -Math.max(0.3, this.route.edge.w / 2 - 0.7)) : usual;
    this.offNow += (target - this.offNow) * Math.min(1, step * 0.15);
    const p = this.route.sample(0, () => this.offNow, 56);
    const fade = Math.exp(-dt * 1.6);
    this.pull.x *= fade; this.pull.z *= fade;
    const x = p.x + this.pull.x, z = p.z + this.pull.z;
    this.x = x; this.z = z;
    const wanted = Math.atan2(p.dx, p.dz);
    let d = wanted - this.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.heading += d * Math.min(1, dt * 9);
  }

  /** Where the rider will be `t` seconds from now at this speed. */
  foresee(t: number): { x: number; z: number } {
    const d = this.speed * t; if (!this.follow) return { x: this.x + Math.sin(this.heading) * d, z: this.z + Math.cos(this.heading) * d };
    const p = this.route.sample(d, () => this.offNow, 56), fade = Math.exp(-t * 1.6); return { x: p.x + this.pull.x * fade, z: p.z + this.pull.z * fade };
  }

  /** The usual side of the road, or closer to the middle where a wall or a trunk is in the way just ahead. */
  private clearSide(usual: number) {
    if (this.terrain.onDeck(this.x, this.z, this.y)) return usual;
    const street = ROADS.has(this.route.edge.k); let free: number | null = null;
    for (let off = usual; off > -usual; off -= 0.3) {
      const line = [0, 2.5, 5].map((d) => this.route.sample(d, () => off));
      if (line.some((p) => this.obstacles.push(p.x, p.z, WIDE, this.shove, this.y))) continue;
      // Some streets are narrower than the map says: stay off the kerb and what is behind it.
      if (!street || line.every((p) => [0, 0.55].every((r) => CARRIAGEWAY.has(this.terrain.surface(p.x - p.dz * r, p.z + p.dx * r))))) return off;
      free ??= off;
    }
    return free ?? usual;
  }

  private shove = { x: 0, z: 0 };

  /** Slide the bike clear of what it touches. Returns how much it still overlaps after that. */
  private settle(tries: number): number {
    const p = this.shove;
    let left = 0;
    for (let i = 0; i <= tries; i++) {
      left = 0;
      for (const at of [WHEEL, -WHEEL]) {
        const s = Math.sin(this.heading), c = Math.cos(this.heading);
        if (!this.obstacles.push(this.x + s * at, this.z + c * at, WIDE, p, this.y)) continue;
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

  private freely(step: number, dt: number) {
    const from = { x: this.x, z: this.z }, solid = !this.terrain.onDeck(this.x, this.z, this.y), tight = solid ? this.settle(0) : 0;
    let was = { x: this.x, z: this.z, heading: this.heading };
    const undo = () => { this.x = was.x; this.z = was.z; this.heading = was.heading; };
    // Tight at walking pace, wide at speed. Turning on the spot helps out of corners.
    // Heading grows towards +x from +z, which is a left turn on the map, so right is negative.
    this.heading -= this.steer * Math.min(1.5, 0.7 + this.speed * 0.4, 5.5 / Math.max(1, this.speed)) * dt;
    // Short steps, so that speed never carries the bike through anything.
    const n = Math.max(1, Math.ceil(step / 0.2));
    for (let i = 0; i < n; i++) {
      const dx = (Math.sin(this.heading) * step) / n, dz = (Math.cos(this.heading) * step) / n;
      // Slide along the shore instead of stopping dead.
      const dry = (x: number, z: number) => !this.terrain.wet(x, z, this.y) && !this.terrain.wet(x + Math.sin(this.heading) * 0.7, z + Math.cos(this.heading) * 0.7, this.y);
      if (dry(this.x + dx, this.z + dz)) { this.x += dx; this.z += dz; } else if (dry(this.x + dx, this.z)) this.x += dx; else if (dry(this.x, this.z + dz)) this.z += dz;
      // Walls do not count on a bridge, but they do from the moment the bike rolls off it.
      // Too narrow, or pushed into the water: stay. But someone who starts out squeezed may wriggle free.
      if ((solid || !this.terrain.onDeck(this.x, this.z, this.y)) && (this.settle(6) > Math.max(0.03, tight) || (this.terrain.wet(this.x, this.z, this.y) && !this.terrain.wet(was.x, was.z, this.y)))) { undo(); break; }
      was = { x: this.x, z: this.z, heading: this.heading };
    }
    const moved = Math.hypot(this.x - from.x, this.z - from.z);
    if (moved < step * 0.95) this.speed = Math.max(moved / dt, this.speed * Math.exp(-dt * 8));
  }
}
