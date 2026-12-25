// Someone out for a walk behind the main menu, along a line laid through the map: an even pace, long bends, no hurry.
import { CatmullRomCurve3, Vector3 } from 'three';

/** Where a walk goes, x and z, and where the bike was left meanwhile (x, z, heading). */
export interface Walk { way: readonly (readonly [number, number])[]; bike: readonly [number, number, number] }
export const PACE = 1.25; // m/s

export class Stroll {
  x = 0; y = 0; z = 0; heading = 0; speed = PACE;
  private curve: CatmullRomCurve3; private long: number; private gone = 0;

  constructor(walk: Walk, private floor: (x: number, z: number, y: number) => number) {
    this.curve = new CatmullRomCurve3(walk.way.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal'); this.curve.arcLengthDivisions = 600; this.long = this.curve.getLength();
    this.go(0); this.y = floor(this.x, this.z, 50);
  }

  /** Metres of the way still ahead. */
  get left() { return this.long - this.gone; }

  private spot(d: number) { const u = Math.max(0, Math.min(1, d / this.long)); return { p: this.curve.getPointAt(u), t: this.curve.getTangentAt(u) }; }
  private go(d: number) { this.gone = Math.min(this.long, d); const { p, t } = this.spot(this.gone); this.x = p.x; this.z = p.z; this.heading = Math.atan2(t.x, t.z); }

  update(dt: number) { this.go(this.gone + this.speed * dt); this.y += (this.floor(this.x, this.z, this.y) - this.y) * (1 - Math.exp(-dt * 10)); }
  foresee(t: number) { const { p } = this.spot(this.gone + this.speed * t); return { x: p.x, z: p.z }; }
}
