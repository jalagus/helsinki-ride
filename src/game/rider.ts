// The rider: pedalling power in, movement over the map out.
import type { Edge } from '../world/data';
import { DRAG, SOLID, WATER } from '../world/surfaces';
import type { Terrain } from '../world/terrain';
import { Route, type RoadGraph } from './roads';

export interface Controls {
  powerW: number;
  /** -1 left to 1 right. */
  steer: number;
  /** 0 to 1. */
  brake: number;
}

const G = 9.81, RHO = 1.225, CDA = 0.32, CRR = 0.004, BIKE_KG = 9;

/** Next speed in m/s after `dt` seconds. */
export function nextSpeed(v: number, powerW: number, gradePct: number, brake: number, dt: number, riderKg = 75, drag = 1): number {
  const m = riderKg + BIKE_KG, slope = Math.atan(gradePct / 100);
  const push = Math.min(320, (powerW * 0.97) / Math.max(v, 0.8));
  const resist = m * G * (Math.sin(slope) + CRR * drag * Math.cos(slope)) + 0.5 * RHO * CDA * v * v + brake * m * 4.5;
  // Never roll backwards: a rider puts a foot down.
  return Math.min(22, Math.max(0, v + ((push - resist) / m) * dt));
}

/** How far right of a road's middle to ride. */
export const keepRight = (e: Edge) => (e.k === 'cycleway' || e.k === 'path' || e.k === 'footway' || e.k === 'track' || e.k === 'pedestrian' ? Math.min(0.7, e.w * 0.2) : Math.min(2.6, e.w * 0.28));

export class Rider {
  x = 0; y = 0; z = 0;
  /** Radians; forward is (sin, cos) on x and z. */
  heading = 0;
  speed = 0; lean = 0; grade = 0; steer = 0;
  distance = 0; climb = 0; seconds = 0; joules = 0;
  follow = true;
  riderKg = 75;
  route: Route;
  private pull = { x: 0, z: 0 }; // offset from the riding line, faded out after joining it
  private peak = 0;
  private offNow = 0;

  constructor(private terrain: Terrain, private graph: RoadGraph) {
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
    this.y = d ?? this.terrain.ground(p.x, p.z);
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
    const p = this.route.sample(0, () => this.offNow);
    this.pull = { x: this.x - p.x, z: this.z - p.z };
  }

  turnBack() {
    if (!this.follow) { this.heading += Math.PI; this.speed *= 0.2; return; }
    this.route.turnBack();
    this.speed *= 0.3;
    this.offNow = keepRight(this.route.edge);
    const p = this.route.sample(0, () => this.offNow);
    this.pull = { x: this.x - p.x, z: this.z - p.z };
  }

  get street() { return this.follow ? this.route.edge.n : undefined; }

  update(dt: number, c: Controls) {
    if (dt <= 0) return;
    const cls = this.terrain.surface(this.x, this.z);
    const onDeck = Math.abs(this.y - this.terrain.ground(this.x, this.z)) > 0.6;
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
    const target = keepRight(this.route.edge);
    this.offNow += (target - this.offNow) * Math.min(1, step * 0.15);
    const p = this.route.sample(0, () => this.offNow);
    const fade = Math.exp(-dt * 1.6);
    this.pull.x *= fade; this.pull.z *= fade;
    const x = p.x + this.pull.x, z = p.z + this.pull.z;
    this.x = x; this.z = z;
    const wanted = Math.atan2(p.dx, p.dz);
    let d = wanted - this.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.heading += d * Math.min(1, dt * 9);
  }

  private freely(step: number, dt: number) {
    // Tight at walking pace, wide at speed. Turning on the spot helps out of corners.
    // Heading grows towards +x from +z, which is a left turn on the map, so right is negative.
    this.heading -= this.steer * Math.min(1.5, 0.7 + this.speed * 0.4, 5.5 / Math.max(1, this.speed)) * dt;
    const dx = Math.sin(this.heading) * step, dz = Math.cos(this.heading) * step;
    // Some roads run under buildings. A rider who is already inside one may ride out.
    const inside = this.terrain.blocked(this.x, this.z, this.y);
    const free = (x: number, z: number) => inside || !this.terrain.blocked(x, z, this.y);
    // Both the front wheel and the body must fit.
    const nx = Math.sin(this.heading) * 0.7, nz = Math.cos(this.heading) * 0.7;
    const fits = (mx: number, mz: number) => free(this.x + mx, this.z + mz) && free(this.x + mx + nx, this.z + mz + nz);
    if (fits(dx, dz)) { this.x += dx; this.z += dz; return; }
    // Slide along the wall instead of stopping dead.
    this.speed *= Math.exp(-dt * 4);
    if (fits(dx, 0)) this.x += dx;
    else if (fits(0, dz)) this.z += dz;
    else this.speed = 0;
  }
}
