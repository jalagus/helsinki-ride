// Someone on foot: walks where there is ground, looks wherever they like.
import { inRing, type Terrain } from '../world/terrain';
import { WATER } from '../world/surfaces';

export interface Pace {
  /** -1 to 1: forwards, and to the right. */
  ahead: number; side: number; run: boolean;
  /** -1 to 1, for looking with keys or the controller: right, and up. */
  turn: number; tilt: number;
}

const WALK = 1.7, RUN = 4.8, BODY = 0.38; // m/s, m/s, metres kept from walls
const PIER = 0.75; // height of the planks, as Props draws them
export const EYE = 1.68;

export class Walker {
  x = 0; y = 0; z = 0;
  /** Same sense as the rider's heading: forward is (sin, cos), growing to the left. */
  heading = 0;
  /** Up is positive. */
  tilt = 0;
  private vx = 0; private vz = 0;
  private piers: { ring: [number, number][]; x0: number; z0: number; x1: number; z1: number }[];

  constructor(private terrain: Terrain, piers: [number, number][][] = []) {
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
    const s = Math.sin(this.heading), c = Math.cos(this.heading), much = Math.max(1, Math.hypot(p.ahead, p.side)), v = (p.run ? RUN : WALK) / much;
    const ease = 1 - Math.exp(-dt * 9);
    this.vx += ((s * p.ahead - c * p.side) * v - this.vx) * ease;
    this.vz += ((c * p.ahead + s * p.side) * v - this.vz) * ease;
    // Short steps, so that a slow frame never carries anyone through a wall.
    const n = Math.max(1, Math.ceil((this.speed * dt) / 0.2));
    for (let i = 0; i < n; i++) this.step((this.vx * dt) / n, (this.vz * dt) / n);
    this.y += (this.floor(this.x, this.z, this.y) - this.y) * (1 - Math.exp(-dt * 14));
  }

  private step(dx: number, dz: number) {
    if (this.fits(this.x + dx, this.z + dz)) { this.x += dx; this.z += dz; }
    // Slide along what is in the way.
    else if (this.fits(this.x + dx, this.z)) { this.x += dx; this.vz = 0; }
    else if (this.fits(this.x, this.z + dz)) { this.z += dz; this.vx = 0; }
    else this.vx = this.vz = 0;
  }

  /** Room for a body here. Anyone who is already somewhere too tight may walk out of it. */
  fits(x: number, z: number): boolean {
    const room = (u: number, w: number) => [[0, 0], [BODY, 0], [-BODY, 0], [0, BODY], [0, -BODY]].filter(([a, b]) => this.shut(u + a, w + b)).length;
    const there = room(x, z);
    return there === 0 || (this.shut(this.x, this.z) && there <= room(this.x, this.z));
  }

  private shut(x: number, z: number) { return this.terrain.blocked(x, z, this.y) && !(this.terrain.surface(x, z) === WATER && this.onPier(x, z)); }

  private onPier(x: number, z: number) { return this.piers.some((p) => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1 && inRing(x, z, p.ring)); }

  private floor(x: number, z: number, y: number) {
    const land = this.terrain.ride(x, z, y);
    return land < PIER && this.onPier(x, z) ? PIER : land;
  }
}
