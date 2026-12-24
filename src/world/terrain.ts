// Where the ground is: terrain height, bridge decks and surface type at any point.
import { Perch, TOWER } from './perch';
import type { Bridge, Level, MapData, Stairs, Underpass } from './data';
import { rockRise, rockRoom } from './rock';
import { WATER } from './surfaces';

/** Is [x, z] inside the ring? */
export function inRing(x: number, z: number, ring: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Roads lie this far below the pavements beside them. */
const KERB = 0.11;
const CELL = 2; // metres in the grid of kerb heights
const isRoad = (s: number) => s === 1 || s === 16;

const ROCK = 9;
/** Thickness of the walls of an underpass; the same as in tools/map/underpass.py. */
export const SHELL = 0.35;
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

/** A straight passage below an embankment. */
export class Bore {
  readonly len: number;
  /** Direction from mouth a to mouth b. */
  readonly dx: number; readonly dz: number;
  constructor(readonly u: Underpass) {
    const [ax, az] = u.a, [bx, bz] = u.b;
    this.len = Math.hypot(bx - ax, bz - az); this.dx = (bx - ax) / this.len; this.dz = (bz - az) / this.len;
  }
  /** Metres in from mouth a, and to the side of the middle. */
  local(x: number, z: number): [number, number] {
    const p = x - this.u.a[0], q = z - this.u.a[1];
    return [p * this.dx + q * this.dz, -p * this.dz + q * this.dx];
  }
  at(s: number, t: number): [number, number] { return [this.u.a[0] + this.dx * s - this.dz * t, this.u.a[1] + this.dz * s + this.dx * t]; }
  covers(x: number, z: number): boolean {
    const [s, t] = this.local(x, z);
    return s >= 0 && s <= this.len && Math.abs(t) <= this.u.w / 2 + SHELL;
  }
  floor(x: number, z: number): number { return this.u.a[2] + (this.u.b[2] - this.u.a[2]) * Math.max(0, Math.min(1, this.local(x, z)[0] / this.len)); }
}

export class Terrain {
  readonly half: number;
  private boxes: { b: Bridge; x0: number; z0: number; x1: number; z1: number }[];

  constructor(private data: Pick<MapData, 'heights' | 'size' | 'surface' | 'fine' | 'rough'> & { world: Pick<MapData['world'], 'half' | 'grid' | 'bridges'> & Partial<Pick<MapData['world'], 'edges' | 'upper' | 'stairs' | 'under' | 'buildings'>> }) {
    this.half = data.world.half;
    this.room = rockRoom(data.surface, 2 * this.half, ROCK);
    this.boxes = data.world.bridges.map((b) => {
      const xs = b.o.map((p) => p[0]), zs = b.o.map((p) => p[1]);
      return { b, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
    });
    const { upper, stairs = [] } = data.world;
    this.raised = new Map(upper?.h);
    this.upper = (upper?.o ?? []).map((o) => { const xs = o.map((p) => p[0]), zs = o.map((p) => p[1]); return { o, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) }; });
    this.flights = stairs;
    this.bores = (data.world.under ?? []).map((u) => new Bore(u));
    this.kerbs = this.lowerKerbs();
    const tower = data.world.buildings?.find((b) => b.n === TOWER);
    this.perch = tower && new Perch(tower, this);
  }
  private upper: { o: [number, number][]; x0: number; z0: number; x1: number; z1: number }[];
  private raised: Map<number, number>;
  /** Passages below embankments. */
  readonly bores: Bore[];
  /** Outdoor stairs. */
  readonly flights: Stairs[];
  /** The bird tower. */
  readonly perch?: Perch;
  private kerbs: Float32Array;
  private room: Uint8Array;

  /** How far bare rock stands above the survey here. */
  rise(x: number, z: number): number {
    const n = 2 * this.half, u = x + this.half - 0.5, v = z + this.half - 0.5, i = Math.floor(u), j = Math.floor(v), r = this.room;
    if (i < 0 || j < 0 || i > n - 2 || j > n - 2) return 0;
    const k = j * n + i, a = r[k], b = r[k + 1], c = r[k + n], d = r[k + n + 1];
    // Only well inside: every cell around must be rock, so that the edges stay where the neighbours are.
    if (!a || !b || !c || !d) return 0;
    const fu = u - i, fv = v - j;
    return rockRise(x, z, ((a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv) * 0.05 - 1);
  }

  /** Kerbs sink to nothing where paths and driveways meet the road, and at bridges. */
  private lowerKerbs() {
    const { world: { edges = [], bridges } } = this.data, n = (2 * this.half) / CELL, near = new Float32Array(n * n).fill(99);
    const drop = (x: number, z: number, wide: number) => {
      const i0 = Math.floor((x + this.half) / CELL), j0 = Math.floor((z + this.half) / CELL);
      for (let j = Math.max(0, j0 - 6); j <= Math.min(n - 1, j0 + 6); j++) for (let i = Math.max(0, i0 - 6); i <= Math.min(n - 1, i0 + 6); i++) {
        const d = Math.hypot((i + 0.5) * CELL - this.half - x, (j + 0.5) * CELL - this.half - z) - wide;
        if (d < near[j * n + i]) near[j * n + i] = d;
      }
    };
    const walk = (p: readonly (readonly number[])[], step: number, visit: (x: number, z: number) => void) => {
      for (let i = 1; i < p.length; i++) {
        const [ax, az] = p[i - 1], [bx, bz] = p[i], k = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
        for (let q = 0; q < k; q++) visit(ax + ((bx - ax) * q) / k, az + ((bz - az) * q) / k);
      }
    };
    for (const e of edges) {
      if (e.t) continue;
      let was = -1;
      walk(e.p, 0.5, (x, z) => { const now = isRoad(this.surface(x, z)) ? 1 : 0; if (was >= 0 && now !== was) drop(x, z, e.w * 0.4); was = now; });
    }
    for (const b of bridges) walk([...b.o, b.o[0]], 2, (x, z) => drop(x, z, 2));
    return near.map((d) => { const t = Math.max(0, Math.min(1, (d - 0.5) / 6.5)); return KERB * t * t * (3 - 2 * t); });
  }

  /** How far a road at this point lies below the ground around it. */
  sunk(x: number, z: number): number {
    const n = (2 * this.half) / CELL, u = Math.max(0, Math.min(n - 1.001, (x + this.half) / CELL - 0.5)), v = Math.max(0, Math.min(n - 1.001, (z + this.half) / CELL - 0.5));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = this.kerbs;
    return (k[j * n + i] * (1 - a) + k[j * n + i + 1] * a) * (1 - b) + (k[(j + 1) * n + i] * (1 - a) + k[(j + 1) * n + i + 1] * a) * b;
  }

  /** Is this point on ground that ends at a drop, or on what covers an underpass? */
  level(x: number, z: number): Level {
    if (this.bores.some((b) => b.covers(x, z))) return 2;
    return this.upper.some((u) => x >= u.x0 && x <= u.x1 && z >= u.z0 && z <= u.z1 && inRing(x, z, u.o)) ? 1 : 0;
  }

  /** Height of the slope along stairs at this point, if there are any. */
  private stair(x: number, z: number): number {
    for (const { a, b, w } of this.flights) {
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), t = ((x - a[0]) * dx + (z - a[1]) * dz) / (l * l);
      if (t >= 0 && t <= 1.03 && Math.abs((x - a[0]) * dz - (z - a[1]) * dx) / l <= w / 2) return a[2] + (b[2] - a[2]) * Math.min(1, t);
    }
    return -Infinity;
  }

  /** Terrain height, with the shape of bare rock and the slope of stairs. */
  ground(x: number, z: number): number { return Math.max(this.survey(x, z, this.level(x, z)) + this.rise(x, z), this.stair(x, z)); }

  /** Height of what wheels touch: roads lie a kerb lower than the ground around them. */
  street(x: number, z: number): number { return this.ground(x, z) - (isRoad(this.surface(x, z)) ? this.sunk(x, z) : 0); }

  /** Height of the bare ground, taken from the upper or the lower side at a drop. */
  side(x: number, z: number, level: Level): number { return this.survey(x, z, level) + this.rise(x, z); }

  /** The surveyed height. Uses the same triangles as the ground mesh, so wheels touch it exactly. */
  private survey(x: number, z: number, level: Level): number {
    const { heights, size: n, fine, rough, world: { grid } } = this.data;
    const u = Math.max(0, Math.min(n - 1.001, (x + this.half) / grid));
    const v = Math.max(0, Math.min(n - 1.001, (z + this.half) / grid));
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const k = j * n + i, up = level ? this.raised : undefined, h = (q: number) => up?.get(q) ?? heights[q];
    const a = h(k), b = h(k + 1), c = h(k + n), d = h(k + n + 1);
    const y = fu > fv ? a + fu * (b - a) + fv * (d - b) : a + fv * (c - a) + fu * (d - c);
    if (level === 1 || !fine || !rough?.[j * (n - 1) + i]) return y;
    // Triangles of one metre within those of four.
    const s = Math.min(3, Math.floor(fu * grid)), t = Math.min(3, Math.floor(fv * grid)), p = fu * grid - s, q = fv * grid - t, m = (n - 1) * grid + 1, o = (j * grid + t) * m + i * grid + s;
    const add = level === 2 ? (r: number) => this.lid(r) ?? fine[r] / 100 : (r: number) => fine[r] / 100;
    const e = add(o), f = add(o + 1), g = add(o + m), l = add(o + m + 1);
    return y + (p > q ? e + p * (f - e) + q * (l - f) : e + q * (g - e) + p * (l - g));
  }

  /** How far the cover of an underpass lies above the coarse grid at a node of the fine one. */
  private lid(node: number): number | undefined {
    if (!this.lids) {
      const m = (this.data.size - 1) * this.data.world.grid + 1;
      this.lids = new Map();
      for (const b of this.bores) for (const [k, y] of b.u.h) this.lids.set(k, y - this.survey((k % m) - this.half, Math.floor(k / m) - this.half, 1));
    }
    return this.lids.get(node);
  }
  private lids?: Map<number, number>;

  /** Does the ground have a shape finer than the coarse grid in the cell around this point? */
  isRough(x: number, z: number): boolean {
    const { rough, size: n, world: { grid } } = this.data, i = Math.floor((x + this.half) / grid), j = Math.floor((z + this.half) / grid);
    return !!rough && i >= 0 && j >= 0 && i < n - 1 && j < n - 1 && rough[j * (n - 1) + i] === 1;
  }

  /** The underpass someone at height `y` is in, if any. */
  bore(x: number, z: number, y: number): Bore | undefined {
    return this.bores.find((b) => b.covers(x, z) && y < b.u.c - 0.6);
  }

  /** Smooth surface normal, written to `out` as x, y, z. */
  normal(x: number, z: number, out: { x: number; y: number; z: number }, level = this.level(x, z)) {
    const w = this.isRough(x, z) ? 1.1 : 3;
    let dx = (this.survey(x + w, z, level) - this.survey(x - w, z, level)) / (2 * w);
    let dz = (this.survey(x, z + w, level) - this.survey(x, z - w, level)) / (2 * w);
    if (this.surface(x, z) === ROCK) { dx += (this.rise(x + 0.2, z) - this.rise(x - 0.2, z)) / 0.4; dz += (this.rise(x, z + 0.2) - this.rise(x, z - 0.2)) / 0.4; }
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
    const bore = this.bore(x, z, y);
    if (bore) return bore.floor(x, z);
    const deck = this.deck(x, z);
    const here = this.surface(x, z), ground = this.street(x, z);
    return deck != null && deck <= y + 1.5 && (deck > ground || here === WATER) ? deck : ground;
  }

  /** What someone on foot stands on: also the stairs and platform of the bird tower. */
  stand(x: number, z: number, y: number): number { return Math.max(this.ride(x, z, y), this.perch?.floor(x, z, y) ?? -Infinity); }

  /** On a bridge, out of reach of what stands below it? */
  onDeck(x: number, z: number, y: number): boolean {
    const deck = this.deck(x, z);
    return deck != null && Math.abs(deck - y) < 1.5 && deck - this.ground(x, z) > 0.5;
  }

  surface(x: number, z: number): number {
    const n = 2 * this.half;
    const i = Math.floor(x + this.half), j = Math.floor(z + this.half);
    return i < 0 || j < 0 || i >= n || j >= n ? WATER : this.data.surface[j * n + i];
  }

  /** Open water or the edge of the map. What stands on land is in Obstacles. */
  wet(x: number, z: number, y: number): boolean {
    if (Math.abs(x) > this.half - 6 || Math.abs(z) > this.half - 6) return true;
    if (this.surface(x, z) !== WATER) return false;
    const deck = this.deck(x, z);
    return deck == null || deck > y + 1.5;
  }
}
