// Where the ground is: terrain height, bridge decks and surface type at any point.
import { type Laid, layOut } from './steps';
import { areaOf } from './crossings';
import { slabs } from './padel';
import { Perch, TOWER } from './perch';
import { Placed, skateParks } from './skate';
import { UNIT, type Bridge, type Floor, type Level, type MapData, type Stairs, type Underpass } from './data';
import { pads } from './pads';
import { platformParks } from './platforms';
import { rockRise, rockRoom } from './rock';
import type { Cover } from './groundMap';
import { spanOf } from './north/spans';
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

const ROCK = 9, BOARDS = 15;
const FACET = 0.3; // metres
const KNOWN = 1 << 16 /* with a quarter of it rides took up to twice as long to work out */, NOWHERE = -(2 ** 31);
/** Thickness of the walls of an underpass; the same as in tools/map/underpass.py. */
export const SHELL = 0.35;
const APPROACH = 5; // metres at each end where a deck comes down to the ground
const LIP = 0.003; // metres by which the very end of a deck stands above the road: a few centimetres show as a bar across the way
const OUTSIDE = 0.1; // metres beyond the end where that ground is measured, or below the deck itself where it reaches further

/**
 * Deck height at a point, from the nearest spot on the bridge's centre line.
 * Given the ground, the deck's ends settle onto what lies just outside them: below the deck itself the ground has often fallen away already.
 */
export function deckHeight(b: Pick<Bridge, 'p'>, x: number, z: number, ground?: (x: number, z: number) => number): number {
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
  const far = Math.min(along, run - along), near = Math.min(APPROACH, run / 3); if (far >= near) return y;
  const n = b.p.length, [e, i] = along < run / 2 ? [b.p[0], b.p[1]] : [b.p[n - 1], b.p[n - 2]], l = Math.hypot(e[0] - i[0], e[1] - i[1]) || 1, ux = (e[0] - i[0]) / l, uz = (e[1] - i[1]) / l;
  // Straight out from this point. Further in, a bank beside the road does not tilt the deck.
  const side = (z - e[1]) * ux - (x - e[0]) * uz, out = Math.max(OUTSIDE, (x - e[0]) * ux + (z - e[1]) * uz), at = (t: number) => ground(e[0] + ux * out - uz * t, e[1] + uz * out + ux * t), k = far / near, mid = at(0), edge = at(side), flat = Math.max(mid - 0.3, Math.min(mid + 0.3, edge)), end = edge + (flat - edge) * Math.min(1, k * 1.6) + LIP + (0.03 - LIP) * Math.min(1, far / 0.5);
  return end + (y - end) * k * k * (3 - 2 * k);
}

/** Metres from a point on a deck to where the deck ends: the sides of its outline that lie across it, near the ends of its centre line. */
export function fromEnds(b: Pick<Bridge, 'o' | 'p'>, x: number, z: number): number {
  const n = b.p.length, [sx, sz] = b.p[0], [ex, ez] = b.p[n - 1], l = Math.hypot(ex - sx, ez - sz) || 1; let best = Infinity;
  b.o.forEach(([ax, az], i) => {
    const [bx, bz] = b.o[(i + 1) % b.o.length], dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz); if (len < 0.05 || Math.abs((dx * (ex - sx) + dz * (ez - sz)) / l / len) > 0.7) return;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (len * len))); best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  });
  return best < Infinity ? best : Math.min(Math.hypot(x - sx, z - sz), Math.hypot(x - ex, z - ez));
}

/** Ground up to this much higher than a deck, in metres, is an error of the survey: the deck wins. */
const POKES = 0.8;
/** Metres: a deck this much above someone's feet is still the one they are coming onto; beyond, it is a roof over them. */
const REACH_UP = 1.5;
/** How high a bridge's own line lies beside a place, and how far off that is. */
export function onLine(b: Pick<Bridge, 'p'>, x: number, z: number): { y: number; off: number } {
  let off = Infinity, y = 0;
  for (let i = 1; i < b.p.length; i++) {
    const [ax, az, ay] = b.p[i - 1], dx = b.p[i][0] - ax, dz = b.p[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < off) { off = d; y = ay + (b.p[i][2] - ay) * t; }
  }
  return { y, off };
}
/** Of all decks over a place the one closest to that height; null if that bridge does not reach there. */
export function deckNear(t: { deck(x: number, z: number, y?: number): number | null }, x: number, z: number, { y, off }: { y: number; off: number }): number | null {
  if (off > 12) return null; let best: number | null = null;
  for (let top = 1e6, h = t.deck(x, z, top); h != null; h = t.deck(x, z, top)) { if (best == null || Math.abs(h - y) < Math.abs(best - y)) best = h; top = h - REACH_UP - 0.001; }
  return best != null && Math.abs(best - y) < REACH_UP ? best : null;
}

/** The pieces of a deck's outline that carry a railing, as [x, y, z] of both ends: its long sides, but not where it has met the ground. */
export function railings(b: Pick<Bridge, 'o' | 'p'> & { gaps?: Bridge['gaps'] }, y: (x: number, z: number) => number, ground: (x: number, z: number) => number): [number[], number[]][] {
  const [sx, sz] = b.p[0], [ex, ez] = b.p[b.p.length - 1], l = Math.hypot(ex - sx, ez - sz), out: [number[], number[]][] = [];
  b.o.forEach(([ax, az], i) => {
    const [bx, bz] = b.o[(i + 1) % b.o.length], len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05 || Math.abs(((bx - ax) * (ex - sx) + (bz - az) * (ez - sz)) / l / len) <= 0.7) return;
    // Between the gaps, if there are any on this side: also on the next piece of it where the deck bends, but not across a narrow deck.
    const open = (b.gaps ?? []).flatMap(([x, z, r]) => { const t = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / len, off = Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / len; return off < 1 && t > -r && t < len + r ? [[t - r, t + r]] : []; }).sort((p, q) => p[0] - q[0]);
    const kept: [number, number][] = []; let from = 0; for (const [s, e] of open) { if (s - from > 0.3) kept.push([from, s]); from = Math.max(from, e); } if (!open.length || len - from > 0.3) kept.push([from, len]);
    for (const [s0, s1] of kept) { const steps = Math.ceil((s1 - s0) / 3), at = (s: number) => { const t = (s0 + ((s1 - s0) * s) / steps) / len, x = ax + (bx - ax) * t, z = az + (bz - az) * t; return [x, y(x, z), z]; };
    for (let s = 0; s < steps; s++) { const p = at(s), r = at(s + 1); if (Math.max(p[1] - ground(p[0], p[2]), r[1] - ground(r[0], r[2])) > 0.4) out.push([p, r]); } }
  });
  return out;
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

/** The straight piece of a retaining wall in one square metre: its ends, the four corners' heights as seen from beyond it (clockwise from the north-west), and whether the map has a wall there. */
export interface Cut { ax: number; az: number; bx: number; bz: number; far: [number, number, number, number]; mapped: boolean; /** Natural stone, not concrete. */ stone: boolean }
/** On which side of the line a point is: above 0 to the left of a to b as the map is seen, which is where (bz - az, ax - bx) points away from. */
export const besides = (c: Cut, x: number, z: number) => (c.bx - c.ax) * (z - c.az) - (c.bz - c.az) * (x - c.ax);
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];

const NONE: Stairs[] = [];

class Plot {
  /** Half the width of the sheet, whose middle is (0, 0). */
  readonly half: number;
  /** What part of the sheet this is: north-west corner and width, all of it if the data do not say. Square metres and nodes are numbered over the whole sheet all the same. */
  readonly x0: number; readonly z0: number; readonly wide: number;
  /** What the map knows of the insides of houses; nothing on the ground depends on it, so the worker that makes the ground does not get it. */
  readonly doors: NonNullable<MapData['world']['doors']>; readonly venues: NonNullable<MapData['world']['venues']>;
  private boxes: { b: Bridge; x0: number; z0: number; x1: number; z1: number }[];

  constructor(private data: Pick<MapData, 'heights' | 'size' | 'surface' | 'fine' | 'rough' | 'cuts' | 'window'> & { world: Pick<MapData['world'], 'half' | 'grid' | 'bridges'> & Partial<Pick<MapData['world'], 'platforms' | 'doors' | 'venues' | 'ponds' | 'area' | 'edges' | 'rails' | 'upper' | 'stairs' | 'floors' | 'steps' | 'under' | 'flush' | 'buildings' | 'yards' | 'turf'>> }) {
    this.half = data.world.half; this.doors = data.world.doors ?? []; this.venues = data.world.venues ?? [];
    this.x0 = data.window?.x ?? -this.half; this.z0 = data.window?.z ?? -this.half; this.wide = data.window?.wide ?? 2 * this.half;
    this.room = rockRoom(data.surface, this.wide, ROCK, areaOf(data.world), this.x0, this.z0);
    this.boxes = data.world.bridges.map((b) => {
      const xs = b.o.map((p) => p[0]), zs = b.o.map((p) => p[1]);
      return { b, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
    });
    const { upper, stairs = [] } = data.world;
    this.raised = new Map(upper?.h);
    this.upper = (upper?.o ?? []).map((o) => { const xs = o.map((p) => p[0]), zs = o.map((p) => p[1]); return { o, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) }; });
    this.flights = stairs;
    this.laid = []; for (const s of stairs) this.keep(s);
    this.floors = (data.world.floors ?? []).map((f) => { const xs = f.o.map((p) => p[0]), zs = f.o.map((p) => p[1]); return { f, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) }; });
    this.bores = (data.world.under ?? []).map((u) => new Bore(u));
    const { cuts } = data, wide = 2 * this.half + 1;
    cuts?.cell.forEach((k, i) => {
      const x = (k % wide) - this.half, z = Math.floor(k / wide) - this.half, at = (v: number) => { const s = v / UNIT, e = Math.floor(s) % 4, f = s - Math.floor(s), [p, q] = CORNERS[e], [r, t] = CORNERS[(e + 1) % 4]; return [x + p + (r - p) * f, z + q + (t - q) * f]; };
      const [ax, az] = at(cuts.line[i * 2] & 32767), [bx, bz] = at(cuts.line[i * 2 + 1] & 32767), f = i * 4;
      this.cuts.set(k, { ax, az, bx, bz, far: [cuts.far[f], cuts.far[f + 1], cuts.far[f + 2], cuts.far[f + 3]], mapped: cuts.line[i * 2] > 32767, stone: cuts.line[i * 2 + 1] > 32767 });
    });
    this.parks = [...skateParks(data.world, (x, z) => this.ground(x, z)), ...[...slabs(data.world, (x, z) => this.ground(x, z)), ...pads(data.world)].map((p) => new Placed(p))];
    // Once the ground is complete, and all at once: what lies on it already must not lift the next.
    this.laid = layOut(data.world.steps ?? [], (x, z) => this.ground(x, z), (x, z) => { const s = this.surface(x, z); return s >= 128 && s < WATER; }, data.world.edges); for (const s of this.laid) this.keep(s);
    this.kerbs = this.lowerKerbs();
    this.parks.push(...platformParks(data.world, (x, z) => this.street(x, z)).map((p) => new Placed(p)));
    const tower = data.world.buildings?.find((b) => b.n === TOWER);
    this.perch = tower && new Perch(tower, this);
    this.openings();
  }
  private pools?: { p: NonNullable<MapData['world']['ponds']>[number]; x0: number; z0: number; x1: number; z1: number }[];
  /** The height of the water where a pond is, or null: ponds have the same surface as the sea, but lie above it. */
  pond(x: number, z: number): number | null {
    this.pools ??= (this.data.world.ponds ?? []).map((p) => { const xs = p.o.map((q) => q[0]), zs = p.o.map((q) => q[1]); return { p, x0: Math.min(...xs) - 1, z0: Math.min(...zs) - 1, x1: Math.max(...xs) + 1, z1: Math.max(...zs) + 1 }; });
    if (!this.pools.length || this.surface(x, z) !== WATER) return null;
    for (const { p, x0, z0, x1, z1 } of this.pools) if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && p.o.some(([ax, az], i) => { const [bx, bz] = p.o[(i + 1) % p.o.length], dx = bx - ax, dz = bz - az, q = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * q - x, az + dz * q - z) < 0.8; }) || x >= x0 && x <= x1 && z >= z0 && z <= z1 && inRing(x, z, p.o)) return p.y;
    return null;
  }
  /** Retaining walls, by the number of the square metre. */
  readonly cuts = new Map<number, Cut>();
  private upper: { o: [number, number][]; x0: number; z0: number; x1: number; z1: number }[];
  private raised: Map<number, number>;
  /** Passages below embankments. */
  readonly bores: Bore[];
  /** Outdoor stairs modelled by hand. */
  readonly flights: Stairs[];
  /** Steps laid by rule along the slope. */
  readonly laid: Laid[];
  /** All of them by the square of eight metres they reach into. */
  private stepsAt = new Map<number, Stairs[]>();
  /** Skate places and other slabs that stand in for the ground (`skate.ts`, `padel.ts`). */
  readonly parks: Placed[] = [];
  /** Boarded terraces. */
  readonly floors: { f: Floor; x0: number; z0: number; x1: number; z1: number }[];
  /** The bird tower. */
  readonly perch?: Perch;
  private kerbs: Float32Array;
  private room: Uint8Array;

  /** How far bare rock stands above the survey here, or below it. Taken from points FACET apart, as fine as rock is drawn, so that wheels climb a broken edge instead of jumping it. */
  rise(x: number, z: number): number {
    const n = this.wide, p = Math.floor(x - this.x0), q = Math.floor(z - this.z0);
    if (p < 0 || q < 0 || p >= n || q >= n || !this.room[q * n + p]) return 0;
    const u = x / FACET, v = z / FACET, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    return (this.facet(i, j) * (1 - a) + this.facet(i + 1, j) * a) * (1 - b) + (this.facet(i, j + 1) * (1 - a) + this.facet(i + 1, j + 1) * a) * b;
  }
  private facet(i: number, j: number): number {
    const known = this.known ??= { at: new Int32Array(KNOWN).fill(NOWHERE), high: new Float32Array(KNOWN) }, key = (i << 16) | (j & 65535), at = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & (KNOWN - 1);
    if (known.at[at] !== key) { known.at[at] = key; known.high[at] = this.shape(i * FACET, j * FACET); }
    return known.high[at];
  }
  /** Lately asked points of the rock, once somebody asks: every block has its own. */
  private known: { at: Int32Array; high: Float32Array } | null = null;
  /** The block stands: hardly anybody asks from now on, and whoever does has the points worked out again. */
  forget() { this.known = null; }

  private shape(x: number, z: number): number {
    const n = this.wide, u = x - this.x0 - 0.5, v = z - this.z0 - 0.5, i = Math.floor(u), j = Math.floor(v), r = this.room;
    if (i < 0 || j < 0 || i > n - 2 || j > n - 2) return 0;
    const k = j * n + i, a = r[k], b = r[k + 1], c = r[k + n], d = r[k + n + 1];
    // Only well inside: every cell around must be rock, so that the edges stay where the neighbours are.
    if (!a || !b || !c || !d) return 0;
    const fu = u - i, fv = v - j;
    return rockRise(x, z, ((a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv) * 0.05 - 1);
  }

  /** Kerbs sink to nothing where paths and driveways meet the road, and at bridges. */
  private lowerKerbs() {
    const { world: { edges = [], rails = [], bridges } } = this.data, n = this.wide / CELL, near = new Float32Array(n * n).fill(99);
    const drop = (x: number, z: number, wide: number) => {
      const i0 = Math.floor((x - this.x0) / CELL), j0 = Math.floor((z - this.z0) / CELL);
      for (let j = Math.max(0, j0 - 6); j <= Math.min(n - 1, j0 + 6); j++) for (let i = Math.max(0, i0 - 6); i <= Math.min(n - 1, i0 + 6); i++) {
        const d = Math.hypot((i + 0.5) * CELL + this.x0 - x, (j + 0.5) * CELL + this.z0 - z) - wide;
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
      walk(e.p, 0.5, (x, z) => { const now = isRoad(this.surface(x, z)) ? 1 : 0; if (was >= 0 && now !== was) drop(x, z, e.w * 0.5 + 0.6); was = now; });
    }
    // Nor does the bed of a tram track step where it leaves the asphalt.
    for (const r of rails) { let was = -1; walk(r.p, 0.5, (x, z) => { const now = isRoad(this.surface(x, z)) ? 1 : 0; if (was >= 0 && now !== was) drop(x, z, 1.6); was = now; }); }
    for (const b of bridges) walk([...b.o, b.o[0]], 2, (x, z) => drop(x, z, 2));
    // Where streets have no kerbs, asphalt and grass are level.
    for (const o of this.data.world.flush ?? []) {
      const at = (v: number, from: number) => Math.max(0, Math.min(n - 1, Math.floor((v - from) / CELL))), xs = o.map((p) => p[0]), zs = o.map((p) => p[1]);
      for (let j = at(Math.min(...zs), this.z0); j <= at(Math.max(...zs), this.z0); j++) for (let i = at(Math.min(...xs), this.x0); i <= at(Math.max(...xs), this.x0); i++) if (inRing((i + 0.5) * CELL + this.x0, (j + 0.5) * CELL + this.z0, o)) near[j * n + i] = 0;
    }
    return near.map((d) => { const t = Math.max(0, Math.min(1, (d - 0.5) / 6.5)); return KERB * t * t * (3 - 2 * t); });
  }

  /** How far a road at this point lies below the ground around it. */
  sunk(x: number, z: number): number {
    const n = this.wide / CELL, u = Math.max(0, Math.min(n - 1.001, (x - this.x0) / CELL - 0.5)), v = Math.max(0, Math.min(n - 1.001, (z - this.z0) / CELL - 0.5));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = this.kerbs;
    return (k[j * n + i] * (1 - a) + k[j * n + i + 1] * a) * (1 - b) + (k[(j + 1) * n + i] * (1 - a) + k[(j + 1) * n + i + 1] * a) * b;
  }

  /** Is this point on ground that ends at a drop, or on what covers an underpass? */
  level(x: number, z: number): Level {
    if (this.bores.some((b) => b.covers(x, z))) return 2;
    return this.upper.some((u) => x >= u.x0 && x <= u.x1 && z >= u.z0 && z <= u.z1 && inRing(x, z, u.o)) ? 1 : 0;
  }

  private keep(s: Stairs) {
    const { a, b, w } = s, r = w / 2 + 0.6, f = (v: number) => Math.floor(v / 8);
    for (let i = f(Math.min(a[0], b[0]) - r); i <= f(Math.max(a[0], b[0]) + r); i++) for (let j = f(Math.min(a[1], b[1]) - r); j <= f(Math.max(a[1], b[1]) + r); j++) { const k = i * 4096 + j, l = this.stepsAt.get(k); if (l) l.push(s); else this.stepsAt.set(k, [s]); }
  }
  private near(x: number, z: number): Stairs[] { return this.stepsAt.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8)) ?? NONE; }

  /** Is there a flight of steps here, laid by rule? */
  stepped(x: number, z: number): boolean {
    return this.laid.length > 0 && this.near(x, z).some((s) => { if (!('deep' in s)) return false; const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l = Math.hypot(dx, dz), u = ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / l, v = ((z - s.a[1]) * dx - (x - s.a[0]) * dz) / l; return u > -0.3 && u < l + 0.3 && Math.abs(v) < s.w / 2 + 0.15; });
  }
  /** Outlines of those flights, on which nothing grows. */
  stepCovers(): Cover[] {
    return this.laid.map(({ a, b, w }) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, at = (s: number, o: number) => [a[0] + ux * s - uz * o, a[1] + uz * s + ux * o], o = w / 2 + 0.12, p = at(-0.1, -o), q = at(l + 0.1, -o), r = at(l + 0.1, o), t = at(-0.1, o); return { p: [...p, ...r, ...q, ...p, ...t, ...r] }; });
  }

  /** Height of the slope along stairs at this point, if there are any. */
  private stair(x: number, z: number): number {
    for (const { a, b, w } of this.near(x, z)) {
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), t = ((x - a[0]) * dx + (z - a[1]) * dz) / (l * l);
      if (t >= 0 && t <= 1.03 && Math.abs((x - a[0]) * dz - (z - a[1]) * dx) / l <= w / 2) return a[2] + (b[2] - a[2]) * Math.min(1, t);
    }
    return -Infinity;
  }

  /** Height of a boarded terrace at this point, if there is one. */
  private boards(x: number, z: number): number {
    for (const { f, x0, z0, x1, z1 } of this.floors) if (x >= x0 && x <= x1 && z >= z0 && z <= z1 && inRing(x, z, f.o) && !f.holes.some(([u, v, r]) => Math.hypot(x - u, z - v) < r)) return f.y;
    return -Infinity;
  }

  /** Terrain height, with the shape of bare rock and the slope of stairs. */
  ground(x: number, z: number): number { for (const p of this.parks) if (p.covers(x, z)) return p.height(x, z); return Math.max(this.survey(x, z, this.level(x, z)) + this.rise(x, z), this.stair(x, z), this.boards(x, z)); }

  /** Height of what wheels touch: roads lie a kerb lower than the ground around them. */
  street(x: number, z: number): number { for (const p of this.parks) if (p.park.own && p.covers(x, z)) return p.height(x, z); return this.ground(x, z) - (isRoad(this.surface(x, z)) ? this.sunk(x, z) : 0); }

  /** Height of the bare ground, taken from the upper or the lower side at a drop. */
  side(x: number, z: number, level: Level): number { return this.survey(x, z, level) + this.rise(x, z); }

  /** The surveyed height. Uses the same triangles as the ground mesh, so wheels touch it exactly. */
  private survey(x: number, z: number, level: Level): number {
    const { heights, size: n, fine, rough, world: { grid } } = this.data;
    const u = Math.max(0, Math.min(n - 1.001, (x - this.x0) / grid));
    const v = Math.max(0, Math.min(n - 1.001, (z - this.z0) / grid));
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const k = j * n + i, up = level && this.raised.size ? this.raised : undefined, all = (2 * this.half) / grid + 1, of = (j + (this.z0 + this.half) / grid) * all + i + (this.x0 + this.half) / grid;
    const a = up?.get(of) ?? heights[k], b = up?.get(of + 1) ?? heights[k + 1], c = up?.get(of + all) ?? heights[k + n], d = up?.get(of + all + 1) ?? heights[k + n + 1];
    const y = fu > fv ? a + fu * (b - a) + fv * (d - b) : a + fv * (c - a) + fu * (d - c);
    if (level === 1 || !fine || !rough?.[j * (n - 1) + i]) return y;
    // Triangles of one metre within those of four.
    const s = Math.min(3, Math.floor(fu * grid)), t = Math.min(3, Math.floor(fv * grid)), p = fu * grid - s, q = fv * grid - t, m = (n - 1) * grid + 1, o = (j * grid + t) * m + i * grid + s;
    // The same square metre in the numbers of the sheet.
    const M = 2 * this.half + 1, O = (j * grid + t + this.z0 + this.half) * M + i * grid + s + this.x0 + this.half;
    let e = fine[o] / 100, f = fine[o + 1] / 100, g = fine[o + m] / 100, l = fine[o + m + 1] / 100;
    if (level === 2) { e = this.lid(O) ?? e; f = this.lid(O + 1) ?? f; g = this.lid(O + M) ?? g; l = this.lid(O + M + 1) ?? l; }
    const cut = this.cuts.size ? this.cuts.get(O) : undefined;
    if (cut) {
      // Each side of a wall has its own ground, right up to the line.
      const x0 = i * grid + s + this.x0, z0 = j * grid + t + this.z0, here = besides(cut, x, z) > 0, over = (a: number, b: number) => besides(cut, x0 + a, z0 + b) > 0 !== here;
      if (over(0, 0)) e = cut.far[0] / 100; if (over(1, 0)) f = cut.far[1] / 100; if (over(1, 1)) l = cut.far[2] / 100; if (over(0, 1)) g = cut.far[3] / 100;
    }
    return y + (p > q ? e + p * (f - e) + q * (l - f) : e + q * (g - e) + p * (l - g));
  }

  /** How far the cover of an underpass lies above the coarse grid at a node of the fine one. */
  private lid(node: number): number | undefined {
    if (!this.lids) {
      const m = 2 * this.half + 1;
      this.lids = new Map();
      for (const b of this.bores) for (const [k, y] of b.u.h) this.lids.set(k, y - this.survey((k % m) - this.half, Math.floor(k / m) - this.half, 1));
    }
    return this.lids.get(node);
  }
  private lids?: Map<number, number>;

  /** The piece of wall in the square metre at this point, if any. */
  cut(x: number, z: number): Cut | undefined {
    const m = 2 * this.half + 1;
    return this.cuts.get(Math.floor(z + this.half) * m + Math.floor(x + this.half));
  }

  /** Is there a retaining wall between two points no more than two metres apart? */
  walled(ax: number, az: number, bx: number, bz: number): boolean {
    if (!this.cuts.size) return false;
    const m = 2 * this.half + 1, i1 = Math.floor(Math.max(ax, bx) + this.half), j1 = Math.floor(Math.max(az, bz) + this.half);
    for (let j = Math.floor(Math.min(az, bz) + this.half); j <= j1; j++) for (let i = Math.floor(Math.min(ax, bx) + this.half); i <= i1; i++) {
      const c = this.cuts.get(j * m + i); if (!c || besides(c, ax, az) > 0 === besides(c, bx, bz) > 0) continue;
      const s = (x: number, z: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax); if (s(c.ax, c.az) * s(c.bx, c.bz) <= 0) return true;
    }
    return false;
  }

  /** How the surveyed ground rises towards x and z, measured over `w` metres each way but never across a wall. */
  slope(x: number, z: number, level: Level, w: number): [number, number] {
    const here = this.survey(x, z, level), along = (dx: number, dz: number) => {
      const p = this.walled(x, z, x + dx, z + dz), q = this.walled(x, z, x - dx, z - dz); if (p && q) return 0;
      return ((p ? here : this.survey(x + dx, z + dz, level)) - (q ? here : this.survey(x - dx, z - dz, level))) / (p || q ? w : 2 * w);
    };
    return [along(w, 0), along(0, w)];
  }

  /** Does the ground have a shape finer than the coarse grid in the cell around this point? */
  isRough(x: number, z: number): boolean {
    const { rough, size: n, world: { grid } } = this.data, i = Math.floor((x - this.x0) / grid), j = Math.floor((z - this.z0) / grid);
    return !!rough && i >= 0 && j >= 0 && i < n - 1 && j < n - 1 && rough[j * (n - 1) + i] === 1;
  }

  /** The underpass someone at height `y` is in, if any. */
  bore(x: number, z: number, y: number): Bore | undefined {
    // Someone on the bank beside a mouth is above it, however low the bank: they must not drop in through its side.
    return this.bores.find((b) => b.covers(x, z) && y < Math.min(b.u.c - 0.6, b.floor(x, z) + (Math.abs(b.local(x, z)[1]) > b.u.w / 2 ? 0.4 : 1.3)));
  }

  /** Smooth surface normal, written to `out` as x, y, z. */
  normal(x: number, z: number, out: { x: number; y: number; z: number }, level = this.level(x, z)) {
    const w = this.isRough(x, z) ? 1.1 : 3;
    let [dx, dz] = this.slope(x, z, level, w);
    if (this.surface(x, z) === ROCK) { dx += (this.rise(x + 0.2, z) - this.rise(x - 0.2, z)) / 0.4; dz += (this.rise(x, z + 0.2) - this.rise(x, z - 0.2)) / 0.4; }
    const l = Math.hypot(dx, 1, dz);
    out.x = -dx / l; out.y = 1 / l; out.z = -dz / l;
  }

  /** The bridge deck over a point, if any. Where bridges cross or a ramp winds over itself there are several: with `y`, the height of whoever asks, it is the highest they can be on, and none if all are above them. */
  deck(x: number, z: number, y?: number): number | null {
    let best: number | null = null;
    for (const { b, x0, z0, x1, z1 } of this.boxes) {
      if (x < x0 || x > x1 || z < z0 || z > z1 || !inRing(x, z, b.o)) continue;
      const h = deckHeight(b, x, z, this.beside); if (y == null) return h;
      if (h <= y + REACH_UP && (best == null || h > best)) best = h;
    }
    return best;
  }
  /** The deck of bridge number `d`, on which a way lies (`Edge.d`): where several cross, the one at that bridge's own height. */
  ownDeck(x: number, z: number, d: number): number | null { const b = this.data.world.bridges[d]; return b ? deckNear(this, x, z, onLine(b, x, z)) : null; }
  private beside = (x: number, z: number) => this.street(x, z);
  /** What a railing keeps people from falling to: over water that is the sea, where the survey may have taken the bridge itself for ground. */
  drop(x: number, z: number): number { return this.surface(x, z) === WATER ? Math.min(0, this.ground(x, z)) : this.ground(x, z); }

  /** How high ground is drawn: where it would come up through a bridge it is kept a little below the deck. */
  below(x: number, z: number, y: number): number {
    for (const p of this.parks) if (p.covers(x, z)) return Math.min(y, p.under(x, z));
    for (const { b, x0, z0, x1, z1 } of this.boxes) {
      if (x < x0 || x > x1 || z < z0 || z > z1 || !inRing(x, z, b.o)) continue;
      const deck = deckHeight(b, x, z, this.beside), end = fromEnds(b, x, z);
      if (y < deck + POKES) y = Math.min(y, deck - 0.006 - 0.244 * Math.min(1, end / 2)); // and on to the next: the lowest of several counts
    }
    return y;
  }

  /** Where a way comes onto a deck from the side: there the railing is open. A way beneath the bridge crosses its outline too, but has no point on the deck's own height. */
  private openings() {
    for (const { b, x0, z0, x1, z1 } of this.boxes) {
      const [sx, sz] = b.p[0], [ex, ez] = b.p[b.p.length - 1], l = Math.hypot(ex - sx, ez - sz) || 1, gaps: [number, number, number][] = [];
      for (const e of this.data.world.edges ?? []) {
        if (e.t || e.k === 'steps' || !e.p.some(([x, z]) => x > x0 - 1 && x < x1 + 1 && z > z0 - 1 && z < z1 + 1)) continue;
        for (let i = 1; i < e.p.length; i++) {
          const [px, pz] = e.p[i - 1], [qx, qz] = e.p[i], one = inRing(px, pz, b.o); if (one === inRing(qx, qz, b.o)) continue;
          b.o.forEach(([ax, az], k) => {
            const [bx, bz] = b.o[(k + 1) % b.o.length], ux = bx - ax, uz = bz - az, len = Math.hypot(ux, uz); if (len < 0.05 || Math.abs((ux * (ex - sx) + uz * (ez - sz)) / l / len) <= 0.7) return;
            const vx = qx - px, vz = qz - pz, det = ux * vz - uz * vx; if (Math.abs(det) < 1e-9) return; const t = ((px - ax) * vz - (pz - az) * vx) / det, s = ((px - ax) * uz - (pz - az) * ux) / det; if (t < 0 || t > 1 || s < 0 || s > 1) return;
            const x = ax + ux * t, z = az + uz * t; if (Math.abs(deckHeight(b, x, z, this.beside) - this.ground(x, z)) > 1.2) return;
            gaps.push([x, z, Math.min(4, (e.w / 2 + 0.5) / Math.max(0.35, Math.abs(det) / (len * Math.hypot(vx, vz))))]);
          });
        }
      }
      b.gaps = gaps.length ? gaps : undefined;
    }
  }

  /** The railings of the bridges, as walls: ends, and the heights of the feet between which they count. The same rule draws them. */
  rails(): [number, number, number, number, number, number][] {
    return this.boxes.flatMap(({ b }) => railings(b, (x, z) => deckHeight(b, x, z, this.beside), b.own ? () => -Infinity : (x, z) => (this.surface(x, z) === WATER ? 0 : this.beside(x, z))).map(([p, r]) => [p[0], p[2], r[0], r[2], Math.min(p[1], r[1]) - 0.6, Math.max(p[1], r[1]) + 3] as [number, number, number, number, number, number]));
  }

  /** The decks as they lie in the ground map: whole ones, or a false edge would run across them where they rise from the ground. Nothing grows below. */
  deckCovers(): Cover[] {
    return this.boxes.flatMap(({ b }) => {
      // A bridge made by hand has boards only over the span: its ends on land are a path.
      const land = !!spanOf(b, this.data.world)?.whole;
      return Object.entries(b.m ?? {}).map(([k, p]) => ({ k: Number(k) !== BOARDS ? Number(k) : land ? 2 : undefined, p }));
    });
  }

  /** What a rider at height `y` stands on: the deck if they are on it, or the ground below it. */
  ride(x: number, z: number, y: number): number {
    const bore = this.bore(x, z, y);
    if (bore) return bore.floor(x, z);
    const deck = this.deck(x, z, y);
    const here = this.surface(x, z), ground = this.street(x, z);
    return deck != null && (deck > ground - POKES || here === WATER) ? deck : ground;
  }

  /** What someone on foot stands on: also the stairs and platform of the bird tower. */
  stand(x: number, z: number, y: number): number { return Math.max(this.ride(x, z, y), this.perch?.floor(x, z, y) ?? -Infinity); }

  /** What a foot stands on: as `stand`, but on stairs the tread under it instead of the slope along them. */
  foot(x: number, z: number, y: number): number {
    const h = Math.max(this.ride(x, z, y), this.perch?.floor(x, z, y, true) ?? -Infinity);
    for (const { a, b, w, n } of this.near(x, z)) {
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), t = ((x - a[0]) * dx + (z - a[1]) * dz) / (l * l);
      if (t < 0 || t > 1.03 || Math.abs((x - a[0]) * dz - (z - a[1]) * dx) / l > w / 2) continue;
      if (Math.abs(a[2] + (b[2] - a[2]) * Math.min(1, t) - h) < 0.12) return n ? a[2] + ((b[2] - a[2]) / n) * Math.min(n, Math.floor(t * n) + 1) : h + 0.03;
    }
    return h;
  }

  /** On a bridge, out of reach of what stands below it? */
  onDeck(x: number, z: number, y: number): boolean {
    const deck = this.deck(x, z, y);
    return deck != null && Math.abs(deck - y) < 1.5 && deck - this.ground(x, z) > 0.5;
  }

  /** Whether what stands here is drawn with this ground: all of a sheet, but only its own block in the world (`blocks.ts`). */
  readonly holds: (x: number, z: number) => boolean = () => true;
  surface(x: number, z: number): number {
    const n = this.wide, i = Math.floor(x - this.x0), j = Math.floor(z - this.z0);
    return i < 0 || j < 0 || i >= n || j >= n ? WATER : this.data.surface[j * n + i];
  }

  /** Open water or the edge of the map. What stands on land is in Obstacles. */
  wet(x: number, z: number, y: number): boolean {
    if (Math.abs(x) > this.half - 6 || Math.abs(z) > this.half - 6) return true;
    if (this.surface(x, z) !== WATER) return false;
    return this.deck(x, z, y) == null;
  }
}

/** The ground as everyone asks for it: a sheet or a window onto one (`Plot`), or what `blocks.ts` puts together from many. */
export type Terrain = Pick<Plot, keyof Plot>;
export const Terrain = Plot;
