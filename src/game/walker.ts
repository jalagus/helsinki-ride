// Someone on foot: walks where there is ground, looks wherever they like.
import type { Obstacles } from '../world/obstacles';
import { inRing, type Terrain } from '../world/terrain';

export interface Pace {
  /** -1 to 1: forwards, and to the right. */
  ahead: number; side: number; run: boolean;
  /** -1 to 1, for looking with keys or the controller: right, and up. */
  turn: number; tilt: number;
}

const WALK = 1.7, RUN = 4.8, BODY = 0.38; // m/s, m/s, metres kept from walls
const SCARP = 0.95, DROP = 1.6; // metres up and down within half a metre that stop someone on foot
const LEDGE = 0.9; // and in a single short step
const PIER = 0.75; // height of the planks, as Props draws them
export const EYE = 1.68;

export class Walker {
  x = 0; y = 0; z = 0;
  /** Same sense as the rider's heading: forward is (sin, cos), growing to the left. */
  heading = 0;
  /** Up is positive. */
  tilt = 0;
  vx = 0; vz = 0;
  private piers: { ring: [number, number][]; x0: number; z0: number; x1: number; z1: number }[];

  /** The numbers of piers are world-wide: they are there before the piers are. */
  constructor(private terrain: Pick<Terrain, 'onDeck' | 'wet' | 'ride'> & Partial<Pick<Terrain, 'stand'>>, private obstacles: Pick<Obstacles, 'push'>, piers: [number, number][][] = []) {
    this.piers = piers.map((ring) => { const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]); return { ring, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) }; });
  }

  get speed() { return Math.hypot(this.vx, this.vz); }

  place(x: number, z: number, y: number, heading: number) {
    this.x = x; this.z = z; this.heading = heading;
    this.tilt = this.vx = this.vz = 0;
    this.y = this.floor(x, z, y);
  }

  look(right: number, up: number) {
    this.heading -= right;
    this.tilt = Math.max(-1.45, Math.min(1.45, this.tilt + up));
  }

  update(dt: number, p: Pace) {
    if (dt <= 0) return;
    this.look(p.turn * 1.9 * dt, p.tilt * 1.2 * dt);
    const s = Math.sin(this.heading), c = Math.cos(this.heading), much = Math.max(1, Math.hypot(p.ahead, p.side)), level = (p.run ? RUN : WALK) / much;
    // Steep rock is climbed, not run up.
    const go = this.speed || 1, ahead = this.floor(this.x + (this.vx / go) * 0.35, this.z + (this.vz / go) * 0.35, this.y), steep = Math.abs(ahead - this.floor(this.x, this.z, this.y)) / 0.35, v = level / (1 + 1.6 * Math.max(0, steep - 0.55));
    const ease = 1 - Math.exp(-dt * 9);
    this.vx += ((s * p.ahead - c * p.side) * v - this.vx) * ease;
    this.vz += ((c * p.ahead + s * p.side) * v - this.vz) * ease;
    // Short steps, so that a slow frame never carries anyone through a wall.
    const n = Math.max(1, Math.ceil((this.speed * dt) / 0.2));
    for (let i = 0; i < n; i++) this.step((this.vx * dt) / n, (this.vz * dt) / n);
    this.y += (this.floor(this.x, this.z, this.y) - this.y) * (1 - Math.exp(-dt * 14));
  }

  private step(dx: number, dz: number) {
    const was = { x: this.x, z: this.z };
    const free = (x: number, z: number) => this.dry(x, z) && this.gentle(x - this.x, z - this.z);
    if (free(this.x + dx, this.z + dz)) { this.x += dx; this.z += dz; }
    // Slide along the water's edge.
    else if (free(this.x + dx, this.z)) { this.x += dx; this.vz = 0; }
    else if (free(this.x, this.z + dz)) { this.z += dz; this.vx = 0; }
    else this.vx = this.vz = 0;
    // And along walls and round trunks, by being pushed out of them.
    const p = this.shove, aloft = this.terrain.onDeck(this.x, this.z, this.y);
    for (let i = 0; i < 6 && this.obstacles.push(this.x, this.z, BODY, p, this.y, aloft); i++) { this.x += p.x; this.z += p.z; }
    const high = this.floor(was.x, was.z, this.y);
    if (Math.abs(this.floor(this.x, this.z, high) - high) > LEDGE || (!this.fits(this.x, this.z) && this.fits(was.x, was.z))) { this.x = was.x; this.z = was.z; }
  }

  private shove = { x: 0, z: 0 };

  /** Steep rock can be climbed, a wall cannot, nor can one step off a high one. */
  private gentle(dx: number, dz: number): boolean {
    const l = Math.hypot(dx, dz); if (l < 1e-6) return true;
    const y = this.floor(this.x, this.z, this.y), by = this.floor(this.x + (dx / l) * 0.5, this.z + (dz / l) * 0.5, y) - y;
    return by < SCARP && by > -DROP;
  }

  /** Room for a body here? */
  fits(x: number, z: number): boolean {
    return this.dry(x, z) && !this.obstacles.push(x, z, BODY - 0.03, this.shove, this.y, this.terrain.onDeck(x, z, this.y));
  }

  private dry(x: number, z: number) {
    // Someone already in the water may walk out of it.
    const wet = (u: number, w: number) => this.terrain.wet(u, w, this.y) && !this.onPier(u, w);
    return wet(this.x, this.z) || ![[0, 0], [BODY, 0], [-BODY, 0], [0, BODY], [0, -BODY]].some(([a, b]) => wet(x + a, z + b));
  }

  private onPier(x: number, z: number) { return this.piers.some((p) => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1 && inRing(x, z, p.ring)); }

  private floor(x: number, z: number, y: number) {
    const land = this.terrain.stand?.(x, z, y) ?? this.terrain.ride(x, z, y);
    return land < PIER && this.onPier(x, z) ? PIER : land;
  }
}
