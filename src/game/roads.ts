// The road network, and the route a rider follows along it.
import type { Edge, World } from '../world/data';

export type Turn = 'left' | 'right' | null;
interface Leg { edge: number; dir: 1 | -1 }
/** A turn the rider could take: where it leads, and how far off it is in metres. */
export interface Offer { to: string; towards: string | null; distance: number }
export interface Pose { x: number; z: number; dx: number; dz: number }

export const ROADS = new Set(['secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street']);
const KINDS: Record<string, string> = { cycleway: 'Cycle path', path: 'Path', footway: 'Path', track: 'Path', pedestrian: 'Walkway' };
const deg = (a: number) => (a * 180) / Math.PI;

export class RoadGraph {
  readonly edges: Edge[];
  readonly length: number[];
  private at: number[][]; // distance to each point of each edge
  private near: Leg[][]; // legs leaving each node
  /** Edges on some loop; the rest are dead ends. */
  private loops: boolean[];

  constructor(world: Pick<World, 'nodes' | 'edges'>) {
    this.edges = world.edges;
    this.at = this.edges.map((e) => {
      let s = 0;
      return e.p.map(([x, z], i) => (s += i ? Math.hypot(x - e.p[i - 1][0], z - e.p[i - 1][1]) : 0));
    });
    this.length = this.at.map((a) => a[a.length - 1]);
    this.near = world.nodes.map(() => []);
    this.edges.forEach((e, i) => {
      this.near[e.a].push({ edge: i, dir: 1 });
      this.near[e.b].push({ edge: i, dir: -1 });
    });
    this.loops = this.edges.map(() => true);
    const degree = this.near.map((l) => l.length);
    const queue = degree.flatMap((d, n) => (d === 1 ? [n] : []));
    while (queue.length) {
      const n = queue.pop()!;
      const leg = this.near[n].find((l) => this.loops[l.edge]);
      if (!leg || degree[n] !== 1) continue;
      this.loops[leg.edge] = false;
      const other = this.end(leg);
      degree[n]--; degree[other]--;
      if (degree[other] === 1) queue.push(other);
    }
  }

  end(l: Leg) { return l.dir === 1 ? this.edges[l.edge].b : this.edges[l.edge].a; }

  /** Point and direction `s` metres into a leg. */
  pose(l: Leg, s: number): Pose {
    const e = this.edges[l.edge], at = this.at[l.edge];
    const d = Math.max(0, Math.min(this.length[l.edge], l.dir === 1 ? s : this.length[l.edge] - s));
    let i = 1;
    while (i < at.length - 1 && at[i] < d) i++;
    const span = at[i] - at[i - 1] || 1, t = (d - at[i - 1]) / span;
    const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i];
    return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: ((bx - ax) / span) * l.dir, dz: ((bz - az) / span) * l.dir };
  }

  /** Signed angle in degrees from one leg into the next; positive is to the right. */
  angle(from: Leg, to: Leg): number {
    const a = this.pose(from, Math.max(0, this.length[from.edge] - 4)), b = this.pose(to, Math.min(4, this.length[to.edge]));
    return deg(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz));
  }

  /** Where to go at the end of a leg. Straight on along the main road unless a turn is asked for. */
  choose(from: Leg, turn: Turn, visits?: Map<number, number>): { leg: Leg; turned: boolean } {
    const options = this.near[this.end(from)].filter((l) => l.edge !== from.edge);
    if (!options.length) return { leg: { edge: from.edge, dir: from.dir === 1 ? -1 : 1 }, turned: false };
    const here = this.edges[from.edge];
    const cost = (l: Leg) => {
      const e = this.edges[l.edge];
      return Math.abs(this.angle(from, l))
        + (e.k === 'service' && here.k !== 'service' ? 45 : 0)
        + (ROADS.has(here.k) !== ROADS.has(e.k) ? 25 : 0)
        + (e.n && e.n === here.n ? -25 : 0)
        + (this.loops[l.edge] ? 0 : 80)
        + (e.o && l.dir === -1 ? 60 : 0)
        + Math.min(3, visits?.get(l.edge) ?? 0) * 14;
    };
    const best = options.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    if (!turn) return { leg: best, turned: false };
    const sign = turn === 'right' ? 1 : -1, straight = this.angle(from, best) * sign;
    // A turn is any way out clearly further to that side than carrying on.
    const side = options.filter((l) => { const a = this.angle(from, l) * sign; return a > 25 && a < 165 && (l === best || a > straight + 15); });
    if (!side.length) return { leg: best, turned: false };
    return { leg: side.reduce((a, b) => (cost(b) < cost(a) ? b : a)), turned: true };
  }

  /** Where a way leads: its own name, or its kind and the first named street it comes to. */
  leadsTo(leg: Leg): string {
    const first = this.edges[leg.edge], kind = KINDS[first.k] ?? 'Side road';
    if (first.n) return first.n;
    if (!this.loops[leg.edge]) return `${kind}, dead end`;
    let at = leg;
    for (let d = this.length[leg.edge], n = 0; d < 600 && n < 60; n++) {
      at = this.choose(at, null).leg;
      const e = this.edges[at.edge];
      if (e.n) return `${kind} to ${e.n}`;
      d += this.length[at.edge];
    }
    return kind;
  }

  /** The next other street along a named one, which tells its two directions apart. */
  towards(leg: Leg): string | null {
    const name = this.edges[leg.edge].n;
    if (!name) return null;
    let at = leg;
    for (let d = 0, n = 0; d < 1500 && n < 120; n++) {
      d += this.length[at.edge];
      const next = this.choose(at, null).leg;
      if (next.edge === at.edge) return 'dead end';
      const e = this.edges[next.edge];
      if (e.n && e.n !== name) return `towards ${e.n}`;
      at = next;
    }
    return null;
  }

  nearest(x: number, z: number, accept: (e: Edge) => boolean = () => true): { edge: number; s: number; distance: number } {
    let best = { edge: 0, s: 0, distance: Infinity };
    this.edges.forEach((e, i) => {
      if (!accept(e)) return;
      for (let k = 1; k < e.p.length; k++) {
        const [ax, az] = e.p[k - 1], [bx, bz] = e.p[k], dx = bx - ax, dz = bz - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
        if (d < best.distance) best = { edge: i, s: this.at[i][k - 1] + t * Math.hypot(dx, dz), distance: d };
      }
    });
    return best;
  }
}

const AHEAD = 45; // metres of route kept planned
const SEARCH = 160; // metres ahead that an asked turn is looked for
const LOCKED = 7; // no change of plan this close, or the path would jump
const ROUND = 3.2; // corners are smoothed over this many metres each way

/** A position on the network that moves along it and takes the turns the rider asks for. */
export class Route {
  private legs: Leg[];
  private index = 0;
  private s: number;
  private visits = new Map<number, number>();
  turn: Turn = null;

  constructor(private graph: RoadGraph, x: number, z: number, heading: number, accept?: (e: Edge) => boolean) {
    const n = graph.nearest(x, z, accept);
    const p = graph.pose({ edge: n.edge, dir: 1 }, n.s);
    const dir = p.dx * Math.sin(heading) + p.dz * Math.cos(heading) >= 0 ? 1 : -1;
    this.legs = [{ edge: n.edge, dir }];
    this.s = dir === 1 ? n.s : graph.length[n.edge] - n.s;
    this.plan();
  }

  get edge(): Edge { return this.graph.edges[this.legs[this.index].edge]; }

  advance(d: number) {
    this.s += d;
    while (this.s > this.graph.length[this.legs[this.index].edge]) {
      this.s -= this.graph.length[this.legs[this.index].edge];
      const e = this.legs[this.index].edge;
      this.visits.set(e, (this.visits.get(e) ?? 0) + 1);
      this.index++;
      if (this.index > 30) { this.legs.splice(0, 20); this.index -= 20; }
      this.plan();
    }
    this.plan();
  }

  /** How many legs can no longer change, and the metres to the end of them. */
  private locked() {
    let d = -this.s, i = this.index;
    while (i < this.legs.length && d < LOCKED) d += this.graph.length[this.legs[i++].edge];
    return { count: i, d };
  }

  ask(turn: Turn) {
    // The other direction cancels a waiting turn.
    this.turn = this.turn && turn && turn !== this.turn ? null : turn;
    // Forget the plan beyond what can no longer change.
    this.legs.length = this.locked().count;
    this.pendingAt = -1;
    this.plan();
  }

  /** The turn that asking for this side would take now, found the same way as `plan` finds it. */
  offer(side: 'left' | 'right'): Offer | null {
    const start = this.locked();
    let d = start.d, last = this.legs[start.count - 1];
    for (let n = 0; d < SEARCH && n < 200; n++) {
      const { leg, turned } = this.graph.choose(last, side, this.visits);
      if (turned) return { to: this.graph.leadsTo(leg), towards: this.graph.towards(leg), distance: Math.max(0, d) };
      last = leg;
      d += Math.max(0.5, this.graph.length[leg.edge]);
    }
    return null;
  }

  /** Where the asked turn leads, once a place for it is found. */
  get turnTo(): Omit<Offer, 'distance'> | null {
    const leg = this.legs[this.pendingAt];
    return leg ? { to: this.graph.leadsTo(leg), towards: this.graph.towards(leg) } : null;
  }

  turnBack() {
    const l = this.legs[this.index];
    this.legs = [{ edge: l.edge, dir: l.dir === 1 ? -1 : 1 }];
    this.s = this.graph.length[l.edge] - this.s;
    this.index = 0;
    this.turn = null;
    this.pendingAt = -1;
    this.plan();
  }

  /** Leg index where the asked turn starts, or -1. */
  private pendingAt = -1;

  /** Metres to the asked turn, once a place for it is found. */
  get turnIn(): number | null {
    if (this.pendingAt < 0) return null;
    let d = -this.s;
    for (let i = this.index; i < this.pendingAt; i++) d += this.graph.length[this.legs[i].edge];
    return Math.max(0, d);
  }

  private plan() {
    if (this.pendingAt >= 0 && this.index >= this.pendingAt) { this.turn = null; this.pendingAt = -1; }
    let d = -this.s;
    for (let i = this.index; i < this.legs.length; i++) d += this.graph.length[this.legs[i].edge];
    // Look further for a turn that has been asked for, so the sign can show it early.
    while (d < AHEAD || (this.turn && this.pendingAt < 0 && d < SEARCH)) {
      const { leg, turned } = this.graph.choose(this.legs[this.legs.length - 1], this.pendingAt < 0 ? this.turn : null, this.visits);
      if (turned) this.pendingAt = this.legs.length;
      this.legs.push(leg);
      d += Math.max(0.5, this.graph.length[leg.edge]);
      if (this.legs.length - this.index > 200) break;
    }
  }

  private raw(ahead: number, side: (e: Edge) => number): Pose {
    let i = this.index, s = this.s + ahead;
    while (s < 0 && i > 0) s += this.graph.length[this.legs[--i].edge];
    while (i < this.legs.length - 1 && s > this.graph.length[this.legs[i].edge]) s -= this.graph.length[this.legs[i++].edge];
    const p = this.graph.pose(this.legs[i], s), o = side(this.graph.edges[this.legs[i].edge]);
    return { x: p.x - p.dz * o, z: p.z + p.dx * o, dx: p.dx, dz: p.dz };
  }

  /** The riding line `ahead` metres on, kept to the right by `side` metres, with rounded corners: the mean of `n` points before and after, and many of them where a jerk would show. */
  sample(ahead: number, side: (e: Edge) => number, n = 4): Pose {
    let x = 0, z = 0;
    let first: Pose | null = null, last: Pose | null = null;
    for (let k = -n; k <= n; k++) {
      const p = this.raw(ahead + (k / n) * ROUND, side);
      x += p.x; z += p.z;
      first ??= p; last = p;
    }
    let dx = last!.x - first!.x, dz = last!.z - first!.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.3) ({ dx, dz } = this.raw(ahead, side)); else { dx /= l; dz /= l; }
    return { x: x / (2 * n + 1), z: z / (2 * n + 1), dx, dz };
  }
}
