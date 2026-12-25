// The road network, and the route a rider follows along it.
import { areaOf, CROSSINGS } from '../world/crossings';
import type { Edge, World } from '../world/data';

export type Turn = 'left' | 'right' | null;
interface Leg { edge: number; dir: 1 | -1 }
/** A turn the rider could take: where it leads, and how far off it is in metres. */
export interface Offer { to: string; towards: string | null; distance: number }
export interface Pose { x: number; z: number; dx: number; dz: number }

export const ROADS = new Set(['secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street']);
const KINDS: Record<string, string> = { cycleway: 'Cycle path', path: 'Path', footway: 'Path', track: 'Path', pedestrian: 'Walkway' };
const RIM = 60; // metres from the edge of the map where ways are cut: they lead nowhere
const SHORE = 45; // metres from the water that make a path a shore path
const STALE = 15000, WORN = 2000; // metres ridden since, after which a way may be ridden again, and the detour that a wholly new one is worth instead
/** Where someone has been: when each edge was last ridden, by the metres ridden until then, and how often of late; and how far each node is from the nearest way worth riding that is still new. */
export interface Past { ridden: Map<number, { at: number; often: number }>; odometer: number; far: Float64Array | null }
const deg = (a: number) => (a * 180) / Math.PI;

export class RoadGraph {
  readonly edges: Edge[];
  readonly length: number[];
  private at: number[][]; // distance to each point of each edge
  private near: Leg[][]; // legs leaving each node
  /** Edges on some loop; the rest are dead ends. */
  private loops: boolean[];
  /** Paths along the water. */
  private shore: boolean[];
  /** Ways that lead to another area and nowhere else: by edge, the direction that goes there, and the name on the signs. */
  private exits = new Map<number, { dir: 1 | -1; name: string }>();

  constructor(world: Pick<World, 'nodes' | 'edges'> & Partial<Pick<World, 'half' | 'shore' | 'area'>>) {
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
    const degree = this.near.map((l) => l.length), cut = (world.half ?? Infinity) - RIM;
    // A way that the edge of the map cuts is a dead end, even where two of them meet there.
    world.nodes.forEach(([x, z], n) => { if (Math.max(Math.abs(x), Math.abs(z)) > cut) for (const l of this.near[n]) if (this.loops[l.edge]) { this.loops[l.edge] = false; degree[n]--; degree[this.end(l)]--; } });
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
    if (world.half) for (const c of CROSSINGS[areaOf(world)]) this.lead(c);
    const cell = (x: number, z: number) => Math.round(x / SHORE) * 4096 + Math.round(z / SHORE), wet = new Set<number>();
    for (const line of world.shore ?? []) line.forEach(([x, z], i) => {
      const [u, w] = line[Math.max(0, i - 1)], n = Math.ceil(Math.hypot(x - u, z - w) / 20) || 1;
      for (let k = 1; k <= n; k++) { const px = u + ((x - u) * k) / n, pz = w + ((z - w) * k) / n; if (Math.max(Math.abs(px), Math.abs(pz)) < cut) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) wet.add(cell(px + a * SHORE, pz + b * SHORE)); }
    });
    this.shore = this.edges.map((e) => !ROADS.has(e.k) && e.k !== 'service' && e.p.filter(([x, z]) => wet.has(cell(x, z))).length > e.p.length * 0.6);
  }

  /** Mark the ways out over a crossing, back to where there is a choice between that and staying. */
  private lead({ at, out, name }: { at: [number, number]; out: [number, number]; name: string }) {
    const n = this.nearest(at[0], at[1]), p = this.pose({ edge: n.edge, dir: 1 }, n.s); if (n.distance > 8) return;
    const last: Leg = { edge: n.edge, dir: p.dx * out[0] + p.dz * out[1] > 0 ? 1 : -1 }, queue = [last]; this.exits.set(last.edge, { dir: last.dir, name });
    for (let from = queue.pop(); from; from = queue.pop()) {
      const node = from.dir === 1 ? this.edges[from.edge].a : this.edges[from.edge].b; if (this.near[node].some((l) => this.loops[l.edge])) continue;
      for (const l of this.near[node]) if (!this.exits.has(l.edge)) { const to: Leg = { edge: l.edge, dir: l.dir === 1 ? -1 : 1 }; this.exits.set(l.edge, { dir: to.dir, name }); queue.push(to); }
    }
  }
  /** Where a leg leads if it is on the way out to another area. */
  out(l: Leg): string | null { const e = this.exits.get(l.edge); return e && e.dir === l.dir ? e.name : null; }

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

  /** How worn a way is, in metres of detour: 0 for a new one, less than infinite for one ridden long ago. */
  private worn(edge: number, past: Past) { const r = past.ridden.get(edge); return !r ? 0 : past.odometer - r.at > STALE ? WORN : Infinity; }

  /** Metres from every node to the nearest way worth a visit that is still new. */
  frontier(past: Past): Float64Array {
    const far = new Float64Array(this.near.length).fill(Infinity), queue: [number, number][] = [];
    const push = (d: number, n: number) => { let i = queue.push([d, n]) - 1; while (i) { const up = (i - 1) >> 1; if (queue[up][0] <= d) break; queue[i] = queue[up]; i = up; } queue[i] = [d, n]; };
    const pop = () => {
      const top = queue[0], last = queue.pop()!; if (!queue.length) return top;
      let i = 0; for (;;) { let k = 2 * i + 1; if (k >= queue.length) break; if (k + 1 < queue.length && queue[k + 1][0] < queue[k][0]) k++; if (queue[k][0] >= last[0]) break; queue[i] = queue[k]; i = k; }
      queue[i] = last; return top;
    };
    this.edges.forEach((e, i) => { const d = this.loops[i] && e.k !== 'service' && this.length[i] > 30 ? this.worn(i, past) : Infinity; for (const n of e.o ? [e.a] : [e.a, e.b]) if (d < far[n]) { far[n] = d; push(d, n); } });
    while (queue.length) {
      const [d, n] = pop(); if (d > far[n]) continue;
      // Backwards: from where the new way is to those who would ride to it.
      for (const l of this.near[n]) { if (!this.loops[l.edge]) continue; const m = this.end(l), e = this.edges[l.edge], to = d + this.length[l.edge] * (e.o && l.dir === 1 ? 4 : e.k === 'service' ? 1.5 : 1); if (to < far[m]) { far[m] = to; push(to, m); } }
    }
    return far;
  }

  /** Does this edge meet another at a place where `test` holds for both? */
  joins(e: Edge, test: (e: Edge, x: number, z: number) => boolean): boolean {
    return [[e.a, e.p[0]], [e.b, e.p[e.p.length - 1]]].some(([n, p]) => this.near[n as number].some((l) => { const [x, z] = p as [number, number]; return test(this.edges[l.edge], x, z); }));
  }

  /** Where to go at the end of a leg. Straight on along the main road unless a turn is asked for. */
  choose(from: Leg, turn: Turn, past?: Past): { leg: Leg; turned: boolean } {
    const options = this.near[this.end(from)].filter((l) => l.edge !== from.edge);
    if (!options.length) return { leg: { edge: from.edge, dir: from.dir === 1 ? -1 : 1 }, turned: false };
    const here = this.edges[from.edge], leaving = this.out(from);
    const cost = (l: Leg) => {
      const e = this.edges[l.edge], out = this.out(l);
      // Once on the way to another area, on to it.
      if (out && out === leaving) return Math.abs(this.angle(from, l)) - 200;
      return Math.abs(this.angle(from, l))
        + (e.k === 'service' && here.k !== 'service' ? 45 : 0)
        + (ROADS.has(here.k) !== ROADS.has(e.k) ? 25 : 0)
        + (e.n && e.n === here.n ? -25 : 0)
        + (this.loops[l.edge] || (out && turn) ? 0 : turn ? 80 : 5000)
        + (e.o && l.dir === -1 ? 150 : 0)
        - (this.shore[l.edge] ? 30 : 0)
        // Where one has been, on towards the nearest place that is new.
        + (!past || !this.worn(l.edge, past) ? 0 : 60 + Math.min(6000, this.length[l.edge] + (past.far ??= this.frontier(past))[this.end(l)]) * 0.5 + (past.ridden.get(l.edge)?.often ?? 0) * 70);
    };
    const best = options.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    if (!turn) return { leg: best, turned: false };
    const sign = turn === 'right' ? 1 : -1, straight = this.angle(from, best) * sign;
    // A turn is any way out clearly further to that side than carrying on.
    const side = options.filter((l) => { if (this.edges[l.edge].o && l.dir === -1 && l !== best) return false; const a = this.angle(from, l) * sign; return a > 25 && a < 165 && (l === best || a > straight + 15); });
    if (!side.length) return { leg: best, turned: false };
    return { leg: side.reduce((a, b) => (cost(b) < cost(a) ? b : a)), turned: true };
  }

  /** Where a way leads: its own name, or its kind and the first named street it comes to other than `here`, the present one. */
  leadsTo(leg: Leg, here?: string): string {
    const first = this.edges[leg.edge], kind = KINDS[first.k] ?? 'Side road';
    const out = this.out(leg); if (out) return out;
    if (first.n) return first.n;
    if (!this.loops[leg.edge]) return `${kind}, dead end`;
    let at = leg;
    for (let d = this.length[leg.edge], n = 0; d < 600 && n < 60; n++) {
      at = this.choose(at, null).leg;
      const e = this.edges[at.edge];
      if (e.n && e.n !== here) return `${kind} to ${e.n}`;
      d += this.length[at.edge];
    }
    return kind;
  }

  /** The next other street along a named one, which tells its two directions apart. */
  towards(leg: Leg, here?: string): string | null {
    const name = this.edges[leg.edge].n;
    if (!name || this.out(leg)) return null;
    let at = leg;
    for (let d = 0, n = 0; d < 1500 && n < 120; n++) {
      d += this.length[at.edge];
      const next = this.choose(at, null).leg;
      if (next.edge === at.edge) return 'dead end';
      const e = this.edges[next.edge];
      if (e.n && e.n !== name && e.n !== here) return `towards ${e.n}`;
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
const ROUND = 6.4; // corners are smoothed over this many metres each way

/** A position on the network that moves along it and takes the turns the rider asks for. */
export class Route {
  private legs: Leg[];
  private index = 0;
  private s: number;
  turn: Turn = null;

  constructor(private graph: RoadGraph, x: number, z: number, heading: number, accept?: (e: Edge) => boolean, readonly past: Past = { ridden: new Map(), odometer: 0, far: null }) {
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
      this.been(this.legs[this.index].edge);
      this.index++;
      if (this.index > 30) { this.legs.splice(0, 20); this.index -= 20; }
      this.plan();
    }
    this.plan();
  }

  private saw(edge: number) { const p = this.past, was = p.ridden.get(edge); p.ridden.set(edge, { at: p.odometer, often: was && p.odometer - was.at < STALE ? Math.min(20, was.often + 1) : 1 }); }
  private been(edge: number) { this.past.odometer += this.graph.length[edge]; this.saw(edge); this.past.far = null; }

  /** Metres to where the planned way turns round at a dead end, if it does. Where it goes on in another area it does not. */
  get fold(): number | null {
    let d = -this.s;
    for (let i = this.index; i < this.legs.length; i++) { const l = this.legs[i], n = this.legs[i + 1]; d += this.graph.length[l.edge]; if (n && n.edge === l.edge && n.dir !== l.dir) return this.graph.out(l) ? null : d; }
    return null;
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
      const { leg, turned } = this.graph.choose(last, side, this.past);
      if (turned) return { ...this.names(leg), distance: Math.max(0, d) };
      last = leg;
      d += Math.max(0.5, this.graph.length[leg.edge]);
    }
    return null;
  }

  /** Where the asked turn leads, once a place for it is found. */
  get turnTo(): Omit<Offer, 'distance'> | null {
    const leg = this.legs[this.pendingAt];
    return leg ? this.names(leg) : null;
  }
  private names(leg: Leg) { const here = this.edge.n; return { to: this.graph.leadsTo(leg, here), towards: this.graph.towards(leg, here) }; }

  /** `dead`: at a dead end. Otherwise someone wants to see again what they have just passed, so that counts as new. */
  turnBack(dead = false) {
    const l = this.legs[this.index];
    // What lies between here and the dead end counts as seen.
    const f = dead ? this.fold : null; if (f != null) for (let i = this.index, d = -this.s; i < this.legs.length && d < f; i++) { d += this.graph.length[this.legs[i].edge]; if (i > this.index) this.saw(this.legs[i].edge); }
    this.been(l.edge);
    if (!dead) for (const [e, r] of this.past.ridden) if (this.past.odometer - r.at < 1500) this.past.ridden.delete(e);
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
      const { leg, turned } = this.graph.choose(this.legs[this.legs.length - 1], this.pendingAt < 0 ? this.turn : null, this.past);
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
    // Points count less the further off they are. With equal weights the direction would jump whenever an end of the stretch passes a corner.
    let x = 0, z = 0, dx = 0, dz = 0, all = 0;
    for (let k = -n; k <= n; k++) {
      const p = this.raw(ahead + (k / n) * ROUND, side), w = 1 - Math.abs(k) / (n + 1);
      x += p.x * w; z += p.z * w; all += w; dx += p.x * Math.sign(k); dz += p.z * Math.sign(k);
    }
    const l = Math.hypot(dx, dz);
    if (l < 0.3 * n) ({ dx, dz } = this.raw(ahead, side)); else { dx /= l; dz /= l; }
    return { x: x / all, z: z / all, dx, dz };
  }
}
