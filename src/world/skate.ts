// Skate places as they are ridden: floors, decks, curved transitions and the lines that stop people. No Three here, as `Terrain` asks for the heights in workers too; `skateDraw.ts` draws the same shapes.
// Places read from the city's photo are in `skateParks.ts`. Any other mapped `skateboard` yard gets two quarter pipes, a ledge and a rail on its longer axis.
import type { World } from './data';
import { SKATE } from './skateParks';

export type Spot = [x: number, z: number];
/** The lip of a transition: a line with the curve below it. `y` is given where the lip stands higher than the deck behind it. `bank` is a flat slope that long instead of a curve. */
export interface Rim { p: Spot[]; r: number; bank?: number; y?: number; /** Low enough to ride over. */ open?: true; }
export type Spot3 = [x: number, z: number, y: number];
export interface Park {
  /** What it is made of. */
  of: 'concrete' | 'wood';
  /** Outline of everything poured or built, and inside it the lower ground that the rims run round. */
  o: Spot[]; low: Spot[][];
  /** Height of the lower ground without its transitions, and of the decks. */
  floor: (x: number, z: number) => number; deck: (x: number, z: number) => number;
  rims: Rim[];
  /** Long blocks with a steel edge: width, and the line of the top. */
  ledges?: { p: Spot3[]; w: number }[];
  /** Round rails: the line of the top. */
  rails?: { p: Spot3[] }[];
  /** Painted parts. */
  paint?: { o: Spot[]; c: string }[];
  /** A guard rail along the back of a deck. */
  guard?: Spot[][];
  drains?: Spot[];
  /** Everything at one height: no curves to cut finely. */
  flat?: true;
  /** Drawn by a module of its own. */
  own?: true;
}
/** Painted ground without anything poured on it: outline, colour and the lines on it. */
export interface Painted { o: Spot[]; c: string; line?: string; rings?: Spot[][] }
export interface SkatePlace { at: Spot; park?: Park; paint?: Painted; ledges?: Park['ledges'] }

export const inside = (r: Spot[], x: number, z: number) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
/** Metres to a line, and how far along its points the nearest place is. */
export function reach(p: Spot[], x: number, z: number): [number, number] {
  let best = Infinity, at = 0;
  for (let i = 1; i < p.length; i++) { const [ax, az] = p[i - 1], dx = p[i][0] - ax, dz = p[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(ax + dx * t - x, az + dz * t - z); if (d < best) { best = d; at = i - 1 + t; } }
  return [best, at];
}
/** How high a transition of height `h` stands `d` metres from its lip. */
export function curve(d: number, h: number, r: number, bank?: number): number {
  if (h <= 0) return 0;
  if (bank) { const t = 1 - d / bank; return t <= 0 ? 0 : h * t; }
  const q = Math.max(r, h * 1.02), l = Math.sqrt(q * q - (q - h) * (q - h)), e = l - d; return e <= 0 ? 0 : q - Math.sqrt(q * q - Math.min(e, l) ** 2);
}
/** Height on the lower side or on the deck. Asked for one side only, so that both may be drawn right up to the lip. */
export function heightOf(p: Park, x: number, z: number, low: boolean): number {
  if (!low) return p.deck(x, z);
  const f = p.floor(x, z); let y = f;
  for (const r of p.rims) { const [d, at] = reach(r.p, x, z); if (d > 3.2) continue; const i = Math.min(r.p.length - 2, Math.floor(at)), t = at - i, [ax, az] = r.p[i], [bx, bz] = r.p[i + 1], lip = r.y ?? p.deck(ax + (bx - ax) * t, az + (bz - az) * t); y = Math.max(y, f + curve(d, lip - f, r.r, r.bank)); }
  return y;
}
export const isLow = (p: Park, x: number, z: number) => p.low.some((r) => inside(r, x, z));

/** A park with what is needed to find it fast. */
export class Placed {
  readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number;
  constructor(readonly park: Park) { const xs = park.o.map((q) => q[0]), zs = park.o.map((q) => q[1]); this.x0 = Math.min(...xs); this.x1 = Math.max(...xs); this.z0 = Math.min(...zs); this.z1 = Math.max(...zs); }
  covers(x: number, z: number) { return x >= this.x0 && x <= this.x1 && z >= this.z0 && z <= this.z1 && inside(this.park.o, x, z); }
  height(x: number, z: number) { return heightOf(this.park, x, z, isLow(this.park, x, z)); }
  /** How high the ground beneath may come at most: below everything within a metre. */
  under(x: number, z: number) { let y = Infinity; for (const [a, b] of [[0, 0], [1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1], [0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]]) if (this.covers(x + a, z + b)) y = Math.min(y, this.height(x + a, z + b)); return y - 0.12; }
}

const turn = (x: number, z: number, a: number) => (u: number, v: number): Spot => { const s = Math.sin(a), c = Math.cos(a); return [x + c * u + s * v, z - s * u + c * v]; };
type Yard = NonNullable<World['yards']>[number];

/** For a yard nobody has looked at: quarter pipes at both ends of its longer axis. A small one is a ramp of plywood, a larger one a slab with a ledge and a rail. */
export function usual(y: Pick<Yard, 'x' | 'z' | 'a' | 'l' | 'w'>, ground: (x: number, z: number) => number): Park {
  const small = y.l * y.w < 130, l = Math.min(y.l - 0.2, small ? 9 : 26) / 2, w = Math.min(y.w - 0.2, small ? 7 : 12) / 2, at = turn(y.x, y.z, y.a), h = small ? 1.1 : 0.9, back = small ? 1.1 : 1.3, r = small ? 2 : 1.9;
  // The slab lies on the slope of the ground, level across.
  const mean = (v: number) => { let s = 0; for (const u of [-w, 0, w]) s += ground(...at(u, v)); return s / 3; }, y0 = mean(-l), y1 = mean(l), up = small ? 0.16 : 0.07, s = Math.sin(y.a), c = Math.cos(y.a);
  const floor = (x: number, z: number) => { const v = (x - y.x) * s + (z - y.z) * c; return y0 + (y1 - y0) * Math.max(0, Math.min(1, (v + l) / (2 * l))) + up; };
  const rect = (a: number, b: number): Spot[] => [at(-a, -b), at(a, -b), at(a, b), at(-a, b)], rims: Rim[] = [-1, 1].map((e) => ({ p: [at(-w, e * (l - back)), at(w, e * (l - back))], r })), top = (u: number, v: number, o: number): Spot3 => { const [x, z] = at(u, v); return [x, z, floor(x, z) + o]; };
  return {
    of: small ? 'wood' : 'concrete', o: rect(w, l), low: [rect(w + 1, l - back)], floor, deck: (x, z) => floor(x, z) + h, rims, guard: small ? [-1, 1].map((e) => [at(-w, e * (l - 0.06)), at(w, e * (l - 0.06))]) : undefined,
    ...(small || l < 7 ? {} : { ledges: [{ p: [top(-w * 0.45, -2, 0.42), top(-w * 0.45, 2, 0.42)], w: 0.5 }], rails: [{ p: [top(w * 0.45, -1.8, 0.34), top(w * 0.45, 1.8, 0.34)] }] }),
  };
}

/** The hand-made place on a yard, if there is one. */
export const placeOn = (world: Pick<World, 'area'>, y: Yard): SkatePlace | undefined => SKATE[world.area ?? 'lauttasaari']?.find((s) => Math.hypot(s.at[0] - y.x, s.at[1] - y.z) < 8);
export function skateParks(world: Pick<World, 'area' | 'yards'>, ground: (x: number, z: number) => number): Placed[] {
  return (world.yards ?? []).filter((y) => y.k === 'skateboard').flatMap((y) => { const own = placeOn(world, y); if (own) return own.park ? [new Placed(own.park)] : []; return [new Placed(usual(y, ground))]; });
}

/** What stops people and wheels: lips too high to ride over, ledges, rails and guards. */
export function skateLines(world: Pick<World, 'area' | 'yards'>, parks: Placed[]): Spot[][] {
  const flat = (l: { p: Spot3[] }[] = []) => l.map((q) => q.p.map(([x, z]): Spot => [x, z])), left = (world.yards ?? []).filter((y) => y.k === 'skateboard').flatMap((y) => { const s = placeOn(world, y); return s && !s.park ? flat(s.ledges) : []; });
  return [...parks.flatMap(({ park: p }) => [...p.rims.filter((r) => !r.open).map((r) => r.p), ...flat(p.ledges), ...flat(p.rails), ...(p.guard ?? [])]), ...left];
}
