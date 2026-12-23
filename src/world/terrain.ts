// Where the ground is: terrain height, bridge decks and surface type at any point.
import type { Bridge, MapData } from './data';
import { SOLID, WATER } from './surfaces';

/** Is [x, z] inside the ring? */
export function inRing(x: number, z: number, ring: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

const APPROACH = 5; // metres at each end where a deck lies on the ground

/**
 * Deck height at a point, from the nearest spot on the bridge's centre line.
 * Given the ground there, the deck's ends settle onto it, whatever its slope.
 */
export function deckHeight(b: Pick<Bridge, 'p'>, x: number, z: number, ground?: number): number {
  let best = Infinity, y = 0, run = 0, along = 0;
  for (let i = 1; i < b.p.length; i++) {
    const [ax, az, ay] = b.p[i - 1], [bx, bz, by] = b.p[i];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const d = (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2, len = Math.hypot(dx, dz);
    if (d < best) { best = d; y = ay + (by - ay) * t; along = run + len * t; }
    run += len;
  }
  if (ground == null) return y;
  const k = Math.min(1, Math.min(along, run - along) / APPROACH);
  return ground + 0.03 + (y - ground - 0.03) * k * k * (3 - 2 * k);
}

export class Terrain {
  readonly half: number;
  private boxes: { b: Bridge; x0: number; z0: number; x1: number; z1: number }[];

  constructor(private data: Pick<MapData, 'heights' | 'size' | 'surface'> & { world: Pick<MapData['world'], 'half' | 'grid' | 'bridges'> }) {
    this.half = data.world.half;
    this.boxes = data.world.bridges.map((b) => {
      const xs = b.o.map((p) => p[0]), zs = b.o.map((p) => p[1]);
      return { b, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
    });
  }

  /** Terrain height. Uses the same triangles as the ground mesh, so wheels touch it exactly. */
  ground(x: number, z: number): number {
    const { heights: h, size: n, world: { grid } } = this.data;
    const u = Math.max(0, Math.min(n - 1.001, (x + this.half) / grid));
    const v = Math.max(0, Math.min(n - 1.001, (z + this.half) / grid));
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const a = h[j * n + i], b = h[j * n + i + 1], c = h[(j + 1) * n + i], d = h[(j + 1) * n + i + 1];
    return fu > fv ? a + fu * (b - a) + fv * (d - b) : a + fv * (c - a) + fu * (d - c);
  }

  /** Smooth surface normal, written to `out` as x, y, z. */
  normal(x: number, z: number, out: { x: number; y: number; z: number }) {
    const dx = (this.ground(x + 3, z) - this.ground(x - 3, z)) / 6;
    const dz = (this.ground(x, z + 3) - this.ground(x, z - 3)) / 6;
    const l = Math.hypot(dx, 1, dz);
    out.x = -dx / l; out.y = 1 / l; out.z = -dz / l;
  }

  /** The bridge deck over a point, if any. */
  deck(x: number, z: number): number | null {
    for (const { b, x0, z0, x1, z1 } of this.boxes) {
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && inRing(x, z, b.o)) return deckHeight(b, x, z, this.ground(x, z));
    }
    return null;
  }

  /** What a rider at height `y` stands on: the deck if they are on it, or the ground below it. */
  ride(x: number, z: number, y: number): number {
    const deck = this.deck(x, z);
    const ground = this.ground(x, z);
    return deck != null && deck <= y + 1.5 && (deck > ground || this.surface(x, z) === WATER) ? deck : ground;
  }

  surface(x: number, z: number): number {
    const n = 2 * this.half;
    const i = Math.floor(x + this.half), j = Math.floor(z + this.half);
    return i < 0 || j < 0 || i >= n || j >= n ? WATER : this.data.surface[j * n + i];
  }

  /** Water, a building or the edge of the map. */
  blocked(x: number, z: number, y: number): boolean {
    if (Math.abs(x) > this.half - 6 || Math.abs(z) > this.half - 6) return true;
    const s = this.surface(x, z);
    if (s !== WATER && !(s & SOLID)) return false;
    const deck = this.deck(x, z);
    return deck == null || deck > y + 1.5;
  }
}
