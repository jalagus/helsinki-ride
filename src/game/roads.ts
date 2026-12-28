// The road network, and the route a rider follows along it.
import { AREA_IDS, type AreaId, areaOf } from '../world/crossings';
import { crossed, HALF, leadsTo, PAST, toWorld } from '../world/plane';
import type { Edge, World } from '../world/data';
import { about, bearings, swing, wrapDeg } from './swing';

export type Turn = 'left' | 'right' | null;
export interface Leg { edge: number; dir: 1 | -1 }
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
const REACH = 28, LEAD = 26; // metres past a junction by which a turn is judged as a whole, and before it that count with it
const SWAY = 50, ROUND_ABOUT = 175; // degrees one way and then back, or in all, that no way through a junction may turn within a few metres (see `swing.ts`)
const BACK = 150, WRONG = 35; // degrees from which a turn leads back, and that it may swing the wrong way first
const SNAG = 2000; // metres of detour worth making to avoid a way at whose end there is no other
const SMALL = 160, CLOSE = 30; // metres of a way that only leads back to where it began, and from there to where it comes out
const LEFT = 500; // metres of detour that going round a turning circle clockwise counts for
const POCKET = 250; // metres of ways at the end of a single way in, below which it is a dead end although one can go round there and come back: a fork with a small triangle
const STUB = 12; // metres of a dead end too short to be offered as a turn
const FOLLY = 5000, DEAD = 10000; // metres of detour that such a way counts for, and more by its degrees; and a way at whose end one has to turn round: a small hook is better than that, a large one is not
/** A way through a junction, which may be drawn as several nodes and short links: every leg of it, to REACH metres on. */
interface Through { legs: Leg[]; /** Degrees to the right from the heading before the junction to the one at the end. */ net: number; /** The furthest it swings to the left and to the right on the way. */ low: number; high: number; /** All turning, both ways. */ bends: number; /** How much worse than sane its line is; 0 for a good one. */ folly: number; /** It goes round and back to where one was: never offered as a turn. */ round: boolean; /** All that goes on from it soon comes back to the junction. */ idle?: boolean }
const deg = (a: number) => (a * 180) / Math.PI;
const FULL = 180, ALREADY = 40, WITHIN = 32, WIDELY = 40, BENT = 88, LOOP = 12000, SHORT = 40; // degrees from which a way goes round and back rather than on, those of them at least that must come after the junction, and the metres they are turned in, more of them where the way there was not BENT itself; its metres of detour, more than a dead end, wherever another way can be ridden for SHORT metres
const ACROSS = 15; // metres of a link that would have saved the way round over two sides of a triangle
const AGAINST = 100000; // metres of detour that a one-way street the wrong way counts for: nobody takes it who has another way, whatever else speaks against that one
const SIGNED = 1500, POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']; // metres within which a sign names the next street, and what it says otherwise
const ABROAD = 1e5; // metres of detour that the way into another area counts for with someone who has not asked for it: they turn round first
const WORLD = 800; // metres of ways that must lead on from a turn, round and round without turning back, for it to be more than a dead end
const ASIDE = 12; // metres further off that the right carriageway may be than the wrong one

export class RoadGraph {
  readonly edges: Edge[];
  readonly length: number[];
  private at: number[][]; // distance to each point of each edge
  private near: Leg[][]; // legs leaving each node
  /** Edges on some loop; the rest are dead ends. */
  private loops: boolean[];
  /** By way and direction: does it lead on, with the traffic, to where one can ride for ever without turning back? */
  private onward: boolean[];
  /** Is there room to ride at a point that lies off the ways? Set by whoever knows the ground. */
  clear: ((x: number, z: number) => boolean) | null = null;
  /** Tram tracks and parked cars, which the riding line keeps clear of. */
  readonly rails: NonNullable<World['rails']>; readonly cars: World['cars'];
  /** Paths along the water. */
  private shore: boolean[];
  /** Ways that lead to another area and nowhere else: by edge, the direction that goes there (0: both), and the name on the signs. */
  private exits = new Map<number, { dir: 1 | -1 | 0; name: string; to: AreaId }>();
  /** How many metres of detour the way into another area is worth avoiding for someone who only pedals; null if they should turn round before it, because it is not there yet. */
  beyond: ((to: AreaId) => number | null) | null = null;

  constructor(world: Pick<World, 'nodes' | 'edges'> & Partial<Pick<World, 'half' | 'shore' | 'area' | 'rails' | 'cars'>>) {
    this.edges = world.edges; this.rails = world.rails ?? []; this.cars = world.cars ?? [];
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
    // So is everything that crosses the line to another area: a road with a path on each side would otherwise be a loop, and the route would run out over it.
    const outward = world.half ? this.over(areaOf(world)) : [];
    for (const { edge } of outward) if (this.loops[edge]) { this.loops[edge] = false; degree[this.edges[edge].a]--; degree[this.edges[edge].b]--; }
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
    this.pockets();
    this.onward = this.circuits(outward.length > 0 || !!world.half ? WORLD : 0);
    this.lead(outward, areaOf(world));
    for (const i of this.ring) this.loops[i] = false; // no place to look for new ways
    const cell = (x: number, z: number) => Math.round(x / SHORE) * 4096 + Math.round(z / SHORE), wet = new Set<number>();
    for (const line of world.shore ?? []) line.forEach(([x, z], i) => {
      const [u, w] = line[Math.max(0, i - 1)], n = Math.ceil(Math.hypot(x - u, z - w) / 20) || 1;
      for (let k = 1; k <= n; k++) { const px = u + ((x - u) * k) / n, pz = w + ((z - w) * k) / n; if (Math.max(Math.abs(px), Math.abs(pz)) < cut) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) wet.add(cell(px + a * SHORE, pz + b * SHORE)); }
    });
    this.shore = this.edges.map((e) => !ROADS.has(e.k) && e.k !== 'service' && e.p.filter(([x, z]) => wet.has(cell(x, z))).length > e.p.length * 0.6);
  }

  /** Is this the wrong way along a one-way street? */
  against(l: Leg) { const e = this.edges[l.edge]; return !!e.o && !e.c && l.dir === -1; }
  /** The ways that go on from the end of a leg, other than back. */
  after(l: Leg): Leg[] { return this.near[this.end(l)].filter((n) => n.edge !== l.edge); }
  private into = new Set<string>();
  private ring = new Set<number>();
  /** Finds the pockets: small rings with one way in, where the only way on is round and back out. `into` are the legs that lead in, `ring` all that lies there. */
  private pockets() {
    const N = this.near.length, seen = new Int32Array(N).fill(-1), low = new Int32Array(N), below = new Float64Array(N), up: (Leg | null)[] = new Array<Leg | null>(N).fill(null); let count = 0;
    const fill = (entry: Leg) => { this.into.add(`${entry.edge},${entry.dir}`); this.ring.add(entry.edge); const todo = [this.end(entry)]; for (let n = todo.pop(); n !== undefined; n = todo.pop()) for (const l of this.near[n]) if (this.loops[l.edge] && !this.ring.has(l.edge)) { this.ring.add(l.edge); todo.push(this.end(l)); } };
    for (let s = 0; s < N; s++) {
      if (seen[s] >= 0) continue; const order: number[] = [], work: [number, number][] = [[s, 0]]; seen[s] = low[s] = count++;
      while (work.length) {
        const top = work[work.length - 1], [n] = top;
        if (top[1] < this.near[n].length) {
          const l = this.near[n][top[1]++], m = this.end(l); if (!this.loops[l.edge] || l.edge === up[n]?.edge) continue;
          if (seen[m] >= 0) { low[n] = Math.min(low[n], seen[m]); if (seen[m] < seen[n]) below[n] += this.length[l.edge]; } else { seen[m] = low[m] = count++; up[m] = l; work.push([m, 0]); }
          continue;
        }
        work.pop(); order.push(n); const l = up[n]; if (l) { const p = this.start(l); low[p] = Math.min(low[p], low[n]); below[p] += below[n] + this.length[l.edge]; }
      }
      // A way that nothing goes round is the only one between its two sides.
      for (const n of order) { const l = up[n]; if (!l || low[n] <= seen[this.start(l)]) continue; if (below[n] < POCKET) fill(l); else if (below[s] - below[n] - this.length[l.edge] < POCKET) fill({ edge: l.edge, dir: l.dir === 1 ? -1 : 1 }); }
    }
  }
  /** Finds the parts of the network that one can ride round in without turning back and never against the traffic, and which ways lead there. */
  private circuits(least: number): boolean[] {
    const n = this.edges.length * 2, leg = (k: number): Leg => ({ edge: k >> 1, dir: k & 1 ? -1 : 1 }), key = (l: Leg) => 2 * l.edge + (l.dir === 1 ? 0 : 1), ok = (l: Leg) => this.loops[l.edge] && !this.ring.has(l.edge) && !this.against(l);
    const next = Array.from({ length: n }, (_, k) => (ok(leg(k)) ? this.after(leg(k)).filter(ok).map(key) : [])), at = new Int32Array(n).fill(-1), low = new Int32Array(n), on = new Uint8Array(n), good = new Array<boolean>(n).fill(false), stack: number[] = []; let count = 0;
    // Tarjan's way of finding them, without recursion. Each group is finished after all that it leads to.
    for (let s = 0; s < n; s++) {
      if (at[s] >= 0 || !ok(leg(s))) continue; const work: [number, number][] = [[s, 0]]; at[s] = low[s] = count++; stack.push(s); on[s] = 1;
      while (work.length) {
        const top = work[work.length - 1], [v] = top;
        if (top[1] < next[v].length) { const w = next[v][top[1]++]; if (at[w] < 0) { at[w] = low[w] = count++; stack.push(w); on[w] = 1; work.push([w, 0]); } else if (on[w]) low[v] = Math.min(low[v], at[w]); continue; }
        work.pop(); if (work.length) { const u = work[work.length - 1][0]; low[u] = Math.min(low[u], low[v]); } if (low[v] !== at[v]) continue;
        const group: number[] = []; for (let w = -1; w !== v;) { w = stack.pop()!; on[w] = 0; group.push(w); }
        const round = group.length > 1 && new Set(group.map((k) => k >> 1)).size > 1, long = round && group.reduce((m, k) => m + this.length[k >> 1], 0) >= least;
        if (long || group.some((k) => next[k].some((w) => good[w]))) for (const k of group) good[k] = true;
      }
    }
    // Out of a dead end, too, one gets back to where it goes on.
    const back: number[] = []; for (let k = 0; k < n; k++) if (good[k]) back.push(k);
    for (let k = back.pop(); k !== undefined; k = back.pop()) { const l = leg(k), node = l.dir === 1 ? this.edges[l.edge].a : this.edges[l.edge].b; for (const f of this.near[node]) { const to: Leg = { edge: f.edge, dir: f.dir === 1 ? -1 : 1 }; if (f.edge !== l.edge && !good[key(to)] && !this.into.has(`${to.edge},${to.dir}`) && !this.against(to)) { good[key(to)] = true; back.push(key(to)); } } }
    return good;
  }
  /** Does this way lead on, or only to a place where one has to turn round? */
  private goes(l: Leg) { return this.onward[2 * l.edge + (l.dir === 1 ? 0 : 1)]; }

  /** The ways that run over a seam, in the direction that goes out, and those that lie beyond it altogether. */
  private over(id: AreaId): (Leg & { to: AreaId })[] {
    const near = AREA_IDS.filter((q) => q !== id).map((q) => { const [a, b] = toWorld(q, 0, 0), [c, d] = toWorld(id, 0, 0); return { x: a - c, z: b - d, half: HALF[q] }; });
    return this.edges.flatMap((e, edge): (Leg & { to: AreaId })[] => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const [x, z] of e.p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      if (!near.some((q) => x1 > q.x - q.half && x0 < q.x + q.half && z1 > q.z - q.half && z0 < q.z + q.half)) return [];
      const out: (Leg & { to: AreaId })[] = []; let was = crossed(id, ...(e.p[0] as [number, number])), any = was;
      for (let i = 1; i < e.p.length; i++) {
        const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / (PAST / 2)) || 1;
        for (let k = 1; k <= n; k++) { const now = crossed(id, ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n); if (!was !== !now) out.push({ edge, dir: now ? 1 : -1, to: (now ?? was)! }); any ??= now; was = now; }
      }
      return out.length || !any ? out : [{ edge, dir: 1, to: any }, { edge, dir: -1, to: any }];
    });
  }
  /** Mark the ways out into other areas, back to where there is a choice between that and staying. */
  private lead(over: (Leg & { to: AreaId })[], id: AreaId) {
    const queue = [...over]; for (const l of over) { const e = this.exits.get(l.edge); if (e) { if (e.dir !== l.dir) e.dir = 0; } else this.exits.set(l.edge, { dir: l.dir, name: leadsTo(id, l.to), to: l.to }); }
    for (let from = queue.pop(); from; from = queue.pop()) {
      const node = from.dir === 1 ? this.edges[from.edge].a : this.edges[from.edge].b, { to: area } = from; if (this.near[node].some((l) => this.loops[l.edge])) continue;
      for (const l of this.near[node]) if (!this.exits.has(l.edge)) { const to: Leg & { to: AreaId } = { edge: l.edge, dir: l.dir === 1 ? -1 : 1, to: area }; this.exits.set(l.edge, { dir: to.dir, name: leadsTo(id, area), to: area }); queue.push(to); }
    }
  }
  /** Where a leg leads if it is on the way out to another area. */
  out(l: Leg): string | null { const e = this.exits.get(l.edge); return e && (e.dir === l.dir || !e.dir) ? e.name : null; }

  /** What going there costs those who have not asked for it; null if they do not go. */
  private toll(legs: Leg[]): number | null { for (const l of legs) { const e = this.exits.get(l.edge); if (e && (e.dir === l.dir || !e.dir)) return this.beyond?.(e.to) ?? null; } return null; }
  /** The same for a way of several legs. */
  outOf(legs: Leg[]): string | null { for (const l of legs) { const o = this.out(l); if (o) return o; } return null; }

  end(l: Leg) { return l.dir === 1 ? this.edges[l.edge].b : this.edges[l.edge].a; }
  private start(l: Leg) { return l.dir === 1 ? this.edges[l.edge].a : this.edges[l.edge].b; }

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

  /** The ways through the junction at the end of `from`, each judged by the line that would be ridden: with rounded corners, and with what was ridden just before. */
  private through(from: Leg, before: Leg[]): Through[] {
    const past = [from]; let lead = this.length[from.edge]; for (let i = before.length - 1; i >= 0 && lead < LEAD + 6; i--) { const l = before[i]; if (this.end(l) !== this.start(past[0])) break; past.unshift(l); lead += this.length[l.edge]; }
    const key = past.map((l) => l.edge * l.dir + (l.dir < 0 ? -0.5 : 0)).join(), known = this.junctions.get(key); if (known) return known;
    const found: Leg[][] = [], seen = new Set<number>(past.map((l) => this.start(l))), wrongWay = this.against(from);
    // Not through a place where one has just been, unless there is no other way.
    const on = (path: Leg[], left: number, strict: boolean) => {
      const last = path[path.length - 1] ?? from, node = this.end(last); if (found.length > 160) return;
      let next = left > 0 && path.length < 10 ? this.after(last).filter((l) => !(strict && seen.has(this.end(l)))) : [];
      const lawful = next.filter((l) => !this.against(l)); if (lawful.length || !(wrongWay || path.length)) next = lawful;
      if (!next.length) { if (path.length) found.push([...path]); return; }
      seen.add(node); for (const l of next.sort((a, b) => Math.abs(this.angle(last, a)) - Math.abs(this.angle(last, b)))) { path.push(l); on(path, left - Math.max(0.5, this.length[l.edge]), strict); path.pop(); } seen.delete(node);
    };
    on([], REACH, true); if (!found.length) on([], REACH, false);
    const start = -Math.min(LEAD + 6, Math.floor(lead)), behind: [number, number][] = []; { let i = past.length - 1, s = this.length[from.edge]; for (let d = 0; d >= start; d--) { while (s < 0 && i > 0) s += this.length[past[--i].edge]; behind.unshift(this.beside(past[i], s)); s--; } }
    const out = found.map((legs) => { const t = this.judged(legs, behind); return { ...t, round: t.round || this.closes(from, legs[0]), idle: this.returns(from, legs) }; }); if (this.junctions.size > 6000) this.junctions.clear(); this.junctions.set(key, out); return out;
  }
  /** Two sides of a triangle of short links, whose third side leads straight to the same place. */
  private closes(from: Leg, to: Leg) { const a = this.start(from), b = this.end(to); return this.length[from.edge] < REACH && this.length[to.edge] < REACH && (a === b || this.near[a].some((l) => l.edge !== from.edge && l.edge !== to.edge && this.end(l) === b && this.length[l.edge] < ACROSS && !this.against(l))); }
  /** Does everything that goes on from here come back to the junction, or to where one was just before or could have gone at once, within SMALL metres? */
  private returns(from: Leg, legs: Leg[]): boolean {
    const node = this.end(from), first = legs[0], direct = new Map<number, number>([[node, 0]]), near = [node];
    for (let n = near.shift(); n !== undefined; n = near.shift()) for (const l of this.near[n]) { const m = this.end(l), d = direct.get(n)! + this.length[l.edge]; if (l.edge === first.edge || (l.edge !== from.edge && this.against(l)) || d > CLOSE || d >= (direct.get(m) ?? Infinity)) continue; direct.set(m, d); near.push(m); }
    const seen = new Set<string>(), todo: { l: Leg; d: number }[] = [{ l: first, d: this.length[first.edge] }]; let back = false;
    while (todo.length) {
      const { l, d } = todo.pop()!, k = `${l.edge},${l.dir}`, m = this.end(l), short = direct.get(m); if (seen.has(k)) continue; seen.add(k);
      if (this.out(l) || d > SMALL) return false; if (short !== undefined && short * 2 < d) { back = true; continue; }
      for (const n of this.after(l)) if (!this.against(n) && this.goes(n) && !this.into.has(`${n.edge},${n.dir}`)) todo.push({ l: n, d: d + this.length[n.edge] });
    }
    return back;
  }
  /** Can one ride on for SHORT metres from the start of a leg before one has to turn round? */
  private lasts(l: Leg, left = SHORT, deep = 0): boolean { const rest = left - this.length[l.edge]; return rest <= 0 || (deep < 8 && this.after(l).some((n) => !this.against(n) && this.lasts(n, rest, deep + 1))); }
  private ends(legs: Leg[]) { const last = legs[legs.length - 1]; return !this.goes(last) && !this.outOf(legs) && !this.lasts(last); }
  private junctions = new Map<string, Through[]>();
  /** About where someone rides on a leg: a little right of its middle. */
  private beside(l: Leg, s: number): [number, number] { const p = this.pose(l, s), o = ROADS.has(this.edges[l.edge].k) ? 1.4 : 0.6; return [p.x - p.dz * o, p.z + p.dx * o]; }
  private judged(legs: Leg[], behind: [number, number][]): Through {
    const pts = behind.slice(), node = behind.length - 1; let i = 0, s = 1; while (pts.length < node + REACH + 7) { while (i < legs.length && s > this.length[legs[i].edge]) s -= this.length[legs[i++].edge]; if (i >= legs.length) break; pts.push(this.beside(legs[i], s)); s++; }
    const n = pts.length, h: number[] = [], at: number[] = []; let px = 0, pz = 0, was = 0;
    for (let k = 0; k < n; k++) { const w = Math.min(6, k, n - 1 - k); let x = 0, z = 0, all = 0; for (let j = -w; j <= w; j++) { const v = 1 - Math.abs(j) / (w + 1); x += pts[k + j][0] * v; z += pts[k + j][1] * v; all += v; } x /= all; z /= all;
      if (k) { const dx = x - px, dz = z - pz; if (Math.hypot(dx, dz) > 0.08) was = h.length ? was + wrapDeg(deg(Math.atan2(dz, dx)) - was) : deg(Math.atan2(dz, dx)); h.push(was); at.push(k); } px = x; pz = z; }
    const from = Math.max(0, node - 10), base = h[from] ?? 0, end = Math.min(h.length - 1, node + REACH); let low = 0, high = 0, bends = 0; for (let k = from; k <= end; k++) { low = Math.min(low, h[k] - base); high = Math.max(high, h[k] - base); if (k > from) bends += Math.abs(h[k] - h[k - 1]); }
    const sway = swing(h, at, undefined, node + 1).least, turn = about(h, at, undefined, node + 1).most;
    // What was turned before the junction is no fault of the ways that go on from it. (Smoothing begins six points ahead of a corner.)
    const whole = Math.abs((h[end] ?? 0) - base), most = (span: number) => Math.max(whole, about(h, at, span, node + 1).most), had = (span: number) => about(h.slice(0, node - 6), at.slice(0, node - 6), span).most;
    const all = most(WITHIN), round = (all > FULL && all > had(WITHIN) + ALREADY) || (most(WIDELY) > FULL && had(WIDELY) < BENT && most(WIDELY) > had(WIDELY) + ALREADY);
    return { legs: legs.slice(), net: (h[end] ?? 0) - base, low, high, bends, folly: Math.max(0, sway - SWAY) + Math.max(0, turn - ROUND_ABOUT), round };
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
    this.edges.forEach((e, i) => { const d = this.loops[i] && e.k !== 'service' && this.length[i] > 30 ? this.worn(i, past) : Infinity; for (const n of e.o && !e.c ? [e.a] : [e.a, e.b]) if (d < far[n]) { far[n] = d; push(d, n); } });
    while (queue.length) {
      const [d, n] = pop(); if (d > far[n]) continue;
      // Backwards: from where the new way is to those who would ride to it.
      for (const l of this.near[n]) { const m = this.end(l), e = this.edges[l.edge]; if (!this.loops[l.edge] || (e.o && !e.c && l.dir === 1)) continue; const to = d + this.length[l.edge] * (e.k === 'service' ? 1.5 : 1); if (to < far[m]) { far[m] = to; push(to, m); } }
    }
    return far;
  }

  /** Does this edge meet another at a place where `test` holds for both? */
  joins(e: Edge, test: (e: Edge, x: number, z: number) => boolean): boolean {
    return [[e.a, e.p[0]], [e.b, e.p[e.p.length - 1]]].some(([n, p]) => this.near[n as number].some((l) => { const [x, z] = p as [number, number]; return test(this.edges[l.edge], x, z); }));
  }

  /** Where to go at the end of a leg: straight on along the main road unless a turn is asked for. `before`: the legs ridden until then. A junction is judged as a whole, from the heading before it to where one is REACH metres on:
   *  whoever asks for the left ends up on the left, and nobody is led round in a loop or out and straight back. `way`: the legs through the junction, for a turn that is asked for. */
  choose(from: Leg, turn: Turn, past?: Past, before: Leg[] = []): { leg: Leg; turned: boolean; way: Leg[] } {
    // Whoever is already going against the traffic may have no other way out of it; everybody else turns round rather than into it.
    const all = this.after(from), one = (leg: Leg) => ({ leg, turned: false, way: [leg] });
    if (!all.length || !(this.against(from) || all.some((l) => !this.against(l)))) return one({ edge: from.edge, dir: from.dir === 1 ? -1 : 1 });
    const ways = this.through(from, before), here = this.edges[from.edge], leaving = this.out(from);
    // Is there a way on, if only into a dead end that is not over at once? Then nobody goes round and back by themselves.
    const open = ways.some((t) => !t.round && !this.ends(t.legs)), better = ways.some((t) => !t.round && !t.idle && (this.goes(t.legs[t.legs.length - 1]) || !!this.outOf(t.legs)));
    // Round a turning circle with its middle on the left, as traffic goes.
    const wrongSide = this.into.has(`${from.edge},${from.dir}`) && all.length === 2 && all.every((l) => this.ring.has(l.edge)) ? all.reduce((a, b) => (this.angle(from, b) < this.angle(from, a) ? b : a)).edge : -1;
    const cost = (t: Through, asked = turn) => {
      // Once on the way to another area, on to it.
      const out = this.outOf(t.legs), last = t.legs[t.legs.length - 1]; if (leaving && this.out(t.legs[0]) === leaving) return Math.abs(t.net) - 1e6;
      let c = Math.abs(t.net) + (t.bends - Math.abs(t.net)) * 0.5 + (t.round && open ? LOOP + t.folly * 35 : t.folly || t.round ? FOLLY + t.folly * 100 + t.bends * 6 : 0), left = REACH, main = last; if (!asked && t.legs[0].edge === wrongSide) c += LEFT; if (!asked && t.idle && better) c += FOLLY;
      for (const l of t.legs) {
        const e = this.edges[l.edge], share = Math.min(left, this.length[l.edge]) / REACH; left -= share * REACH; if (this.length[l.edge] > this.length[main.edge]) main = l; if (this.against(l)) c += AGAINST;
        c += share * ((e.k === 'service' && here.k !== 'service' ? 45 : 0) + (ROADS.has(here.k) !== ROADS.has(e.k) ? 25 : 0) + (e.n && e.n === here.n ? -25 : 0) - (this.shore[l.edge] ? 30 : 0));
      }
      if (out && !asked) c += this.toll(t.legs) ?? ABROAD; else if (!out && (!this.goes(last) || t.legs.some((l) => this.into.has(`${l.edge},${l.dir}`)))) c += asked ? 80 : t.round && this.lasts(last) ? 0 : DEAD;
      // Where one has been, on towards the nearest place that is new.
      if (past && this.worn(main.edge, past)) c += 60 + Math.min(6000, this.length[main.edge] + (past.far ??= this.frontier(past))[this.end(last)]) * 0.5 + (past.ridden.get(main.edge)?.often ?? 0) * 70;
      return c;
    };
    // Whatever looks good from here must not end where nothing but folly is left.
    const snag = (t: Through) => { const last = t.legs[t.legs.length - 1]; if (!this.after(last).length || this.out(last)) return 0; const on = this.through(last, [...before, from, ...t.legs.slice(0, -1)]); return on.every((q) => q.round) || (!turn && on.some((q) => q.round) && on.every((q) => q.round || this.ends(q.legs))) ? (open ? LOOP : SNAG) : on.every((q) => q.folly || q.round) ? SNAG : 0; };
    const cheapest = (l: Through[], asked = turn): Through | null => {
      const by = l.map((t) => ({ t, c: cost(t, asked) })).sort((a, b) => a.c - b.c); if (asked) return by.find(({ t }) => !snag(t))?.t ?? null;
      let best = by[0], least = Infinity; for (const q of by) { if (q.c >= least) break; const c = q.c + snag(q.t); if (c < least) { least = c; best = q; } } return best.t;
    };
    const usual = cheapest(ways, null)!; const home = !leaving && this.out(usual.legs[0]) && this.toll(usual.legs) == null ? { edge: from.edge, dir: from.dir === 1 ? -1 : 1 } as Leg : usual.legs[0]; if (!turn) return one(home);
    // Where the way to another area goes straight on and who only pedals turns off or back, going on is what is asked for.
    const ahead = leaving ? usual : ways.reduce((a, b) => (cost(b) < cost(a) ? b : a)), best = this.outOf(ahead.legs) ? ahead : usual;
    const sign = turn === 'right' ? 1 : -1, same = (a: Leg, b: Leg) => a.edge === b.edge && a.dir === b.dir;
    // A turn is any way out clearly further to that side than carrying on, which does not first swing the other way.
    const side = ways.filter((t) => { const a = t.net * sign, off = sign > 0 ? -t.low : t.high; return !t.folly && !t.round && !this.stub(t.legs) && a > 20 && a < BACK && off < WRONG && a > best.net * sign + 20 && !t.legs.some((l) => this.against(l)) && !best.legs.some((l) => same(l, t.legs[t.legs.length - 1])); });
    if (!side.length) return !leaving && this.outOf(best.legs) ? { leg: best.legs[0], turned: true, way: best.legs } : one(home);
    // Where the two part only further on, the turn is taken there.
    const to = cheapest(side); return !to || same(to.legs[0], best.legs[0]) ? one(home) : { leg: to.legs[0], turned: true, way: to.legs };
  }

  /** Nothing to turn into: a few metres that end at once, or a one-way street out of which one could only ride against the traffic. */
  private stub(legs: Leg[]) {
    const last = legs[legs.length - 1]; if (this.goes(last) || this.outOf(legs)) return false;
    return legs.some((l) => this.edges[l.edge].o && !this.edges[l.edge].c && !this.goes(l)) || (!this.after(last).length && legs.reduce((m, l) => m + this.length[l.edge], 0) < STUB);
  }

  /** Where a way leads: its own name, or its kind and the nearest street with a name other than `here`, the present one. */
  leadsTo(leg: Leg, here?: string): string {
    const first = this.edges[leg.edge], kind = KINDS[first.k] ?? 'Side road', out = this.out(leg); if (out) return out;
    if (first.n && first.n !== here) return first.n;
    if (!this.goes(leg)) return `${first.n ?? kind}, dead end`;
    if (first.n) return first.n;
    const key = `${2 * leg.edge + (leg.dir === 1 ? 0 : 1)}|${here ?? ''}`, known = this.named.get(key); if (known) return known;
    const name = this.nextStreet(leg, here), said = name ? `${kind} to ${name}` : `${kind} ${this.compass(leg)}`; this.named.set(key, said); return said;
  }
  private named = new Map<string, string>();
  /** The nearest street with another name that one comes to on this way, riding with the traffic and not straight back. */
  private nextStreet(leg: Leg, here?: string): string | null {
    const far = new Map<number, number>([[leg.edge, 0]]), queue: { d: number; l: Leg }[] = [{ d: this.length[leg.edge], l: leg }];
    while (queue.length) {
      let k = 0; for (let i = 1; i < queue.length; i++) if (queue[i].d < queue[k].d) k = i;
      const { d, l } = queue.splice(k, 1)[0], e = this.edges[l.edge]; if (l !== leg && e.n && e.n !== here) return e.n; if (d > SIGNED) return null;
      for (const n of this.after(l)) { if (this.against(n) || this.out(n)) continue; const to = d + this.length[n.edge] * (this.loops[n.edge] ? 1 : 3); if (to < (far.get(n.edge) ?? Infinity)) { far.set(n.edge, to); queue.push({ d: to, l: n }); } }
    }
    return null;
  }
  /** Which way a leg goes, over its first stretch. */
  compass(leg: Leg): string { let at = leg, d = 0; const a = this.pose(leg, 0); while (d + this.length[at.edge] < 80) { const n = this.after(at).filter((l) => !this.against(l)).sort((p, q) => Math.abs(this.angle(at, p)) - Math.abs(this.angle(at, q)))[0]; if (!n || d > 200) break; d += Math.max(1, this.length[at.edge]); at = n; }
    const b = this.pose(at, Math.min(80, Math.max(0, 80 - d))); return POINTS[(Math.round(Math.atan2(b.x - a.x, a.z - b.z) / (Math.PI / 4)) + 8) % 8]; }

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

  /** The way nearest to a point. With a `heading`, a street that is one-way against it counts as ASIDE metres further off, so that the other carriageway or a cycle path beside it is taken. */
  nearest(x: number, z: number, accept: (e: Edge) => boolean = () => true, heading?: number): { edge: number; s: number; distance: number } {
    let best = { edge: 0, s: 0, distance: Infinity }, least = Infinity; const hx = heading == null ? 0 : Math.sin(heading), hz = heading == null ? 0 : Math.cos(heading);
    this.edges.forEach((e, i) => {
      if (!accept(e)) return;
      for (let k = 1; k < e.p.length; k++) {
        const [ax, az] = e.p[k - 1], [bx, bz] = e.p[k], dx = bx - ax, dz = bz - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
        const cost = d + (e.o && !e.c && dx * hx + dz * hz < 0 ? ASIDE : 0); if (cost < least) { least = cost; best = { edge: i, s: this.at[i][k - 1] + t * Math.hypot(dx, dz), distance: d }; }
      }
    });
    return best;
  }
}

const AHEAD = 45; // metres of route kept planned
const SEARCH = 160; // metres ahead that an asked turn is looked for
const LOCKED = 7; // no change of plan this close, or the path would jump
const ROUND = 6.4; // corners are smoothed over this many metres each way
const WIDER = [8.5, 11, 14], SOFT = 50; // the same where the way swings one way and straight back, and the degrees of swing that need no more
const GROW = 0.7; // metres that this may change in a metre
const NARROW = 1.4; // metres: the tightest circle to ride at a corner
/** How far inside the middle of the road a corner can be ridden, by its angle, for a line rounded over ROUND: at its middle such a line moves on by cos - offset * sin / (ROUND / 2) for each metre and turns by sin / (ROUND / 2). */
export const roomInside = (angle: number) => { const s = Math.sin(angle / 2), c = Math.cos(angle / 2), h = ROUND / 2; return (h * (c - Math.sqrt((NARROW * s) / h))) / s; };
const SOFT_BACK = 20; // metres before what is newly planned that are looked at with it
const BEND = 3.2; // metres before and after a point between which a corner counts as one: four steps of 0.8

/** A position on the network that moves along it and takes the turns the rider asks for. `lawful`: never put it on a one-way street the wrong way. */
export class Route {
  private legs: Leg[];
  private index = 0;
  private s: number;
  /** Metres advanced since the start, and stretches by those metres in which corners are rounded more widely. */
  private gone = 0; private soft: { a: number; b: number; round: number }[] = []; private checked = 0;
  turn: Turn = null;

  constructor(private graph: RoadGraph, x: number, z: number, heading: number, accept?: (e: Edge) => boolean, readonly past: Past = { ridden: new Map(), odometer: 0, far: null }, lawful = false) {
    const n = graph.nearest(x, z, accept, lawful ? heading : undefined), e = graph.edges[n.edge];
    const p = graph.pose({ edge: n.edge, dir: 1 }, n.s);
    const dir = (lawful && e.o && !e.c) || p.dx * Math.sin(heading) + p.dz * Math.cos(heading) >= 0 ? 1 : -1;
    this.legs = [{ edge: n.edge, dir }];
    this.s = dir === 1 ? n.s : graph.length[n.edge] - n.s;
    this.plan();
  }

  get edge(): Edge { return this.graph.edges[this.legs[this.index].edge]; }
  /** The way and the metres along it, `ahead` metres on. */
  at(ahead: number): { leg: Leg; s: number } {
    let i = this.index, s = this.s + ahead; while (s < 0 && i > 0) s += this.graph.length[this.legs[--i].edge];
    while (i < this.legs.length - 1 && s > this.graph.length[this.legs[i].edge]) s -= this.graph.length[this.legs[i++].edge]; return { leg: this.legs[i], s };
  }
  /** Metres from `ahead` to where a way of another kind begins, and that way; null if it is further than `most`. */
  until(ahead: number, most: number, test: (e: Edge) => boolean): { d: number; edge: Edge } | null {
    let d = -this.s - ahead; for (let i = this.index; i < this.legs.length; i++) { const edge = this.graph.edges[this.legs[i].edge]; if (d > most) return null; d += this.graph.length[this.legs[i].edge]; const was = d - this.graph.length[this.legs[i].edge]; if (d > 0 && test(edge)) return { d: Math.max(0, was), edge }; }
    return null;
  }
  get against() { return this.graph.against(this.legs[this.index]); }

  advance(d: number) {
    this.s += d; this.gone += d;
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
    let d = -this.s, gone = false;
    for (let i = this.index; i < this.legs.length; i++) { const l = this.legs[i], n = this.legs[i + 1]; d += this.graph.length[l.edge]; gone ||= !!this.graph.out(l); if (n && n.edge === l.edge && n.dir !== l.dir) return gone ? null : d; }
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
    { const found = this.turn && this.find(this.turn), said = found && this.offer(this.turn!); this.told = found && said ? { edge: found.way[0].edge, to: said.to, towards: said.towards } : null; }
    // Forget the plan beyond what can no longer change.
    this.legs.length = this.locked().count; { const from = this.gone + this.locked().d; this.checked = Math.min(this.checked, from); this.soft = this.soft.filter((q) => q.b < from + ROUND); }
    this.pendingAt = -1;
    this.plan();
  }

  /** The turn that asking for this side would take now, found the same way as `plan` finds it. Where left and right would say the same, it also says which way each goes. */
  offer(side: 'left' | 'right'): Offer | null {
    const found = this.find(side); if (!found) return null;
    const said = this.names(found.way, found.before), other = this.find(side === 'left' ? 'right' : 'left'), others = other && this.names(other.way, other.before);
    if (others && others.to === said.to && others.towards === said.towards && !said.towards?.startsWith('going')) said.towards = `${said.towards ? `${said.towards}, ` : ''}going ${this.graph.compass(found.way[0])}`;
    return { ...said, distance: Math.max(0, found.d) };
  }
  private find(side: 'left' | 'right'): { way: Leg[]; before: Leg; d: number } | null {
    const start = this.locked();
    let d = start.d, last = this.legs[start.count - 1]; const before = this.legs.slice(0, start.count - 1);
    for (let n = 0; d < SEARCH && n < 200; n++) {
      const { leg, turned, way } = this.graph.choose(last, side, this.past, before); if (turned) return { way, before: last, d };
      before.push(last); last = leg;
      d += Math.max(0.5, this.graph.length[leg.edge]);
    }
    return null;
  }

  /** Where the asked turn leads, once a place for it is found: in the words that were offered. */
  get turnTo(): Omit<Offer, 'distance'> | null {
    const way = this.pendingAt < 0 ? [] : this.legs.slice(this.pendingAt, this.pendingAt + this.asked); if (!way.length) return null;
    return this.told && this.told.edge === way[0].edge ? { to: this.told.to, towards: this.told.towards } : this.names(way, this.legs[Math.max(0, this.pendingAt - 1)]);
  }
  private told: { edge: number; to: string; towards: string | null } | null = null;
  /** `before` is the way one is on when the turn comes, which may be another than now. */
  private names(way: Leg[], before: Leg) { const here = this.graph.edges[before.edge].n, leg = way.find((l) => this.graph.out(l)) ?? way[0]; const to = this.graph.leadsTo(leg, here), towards = this.graph.towards(leg, here);
    // The street goes on round the corner: its name alone would say nothing.
    return { to, towards: towards ?? ([here, this.edge.n].some((n) => n && (to === n || to.endsWith(` to ${n}`))) ? `going ${this.graph.compass(way[0])}` : null) }; }

  /** `dead`: at a dead end. Otherwise someone wants to see again what they have just passed, so that counts as new. */
  turnBack(dead = false) {
    const l = this.legs[this.index];
    // What lies between here and the dead end counts as seen.
    const f = dead ? this.fold : null; if (f != null) for (let i = this.index, d = -this.s; i < this.legs.length && d < f; i++) { d += this.graph.length[this.legs[i].edge]; if (i > this.index) this.saw(this.legs[i].edge); }
    this.been(l.edge);
    if (!dead) for (const [e, r] of this.past.ridden) if (this.past.odometer - r.at < 1500) this.past.ridden.delete(e);
    this.legs = [{ edge: l.edge, dir: l.dir === 1 ? -1 : 1 }]; this.soft = []; this.checked = this.gone;
    this.s = this.graph.length[l.edge] - this.s;
    this.index = 0;
    this.turn = null;
    this.pendingAt = -1;
    this.plan();
  }

  /** Leg index where the asked turn starts, or -1. */
  private pendingAt = -1; private asked = 0; // and how many legs belong to it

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
      const { turned, way } = this.graph.choose(this.legs[this.legs.length - 1], this.pendingAt < 0 ? this.turn : null, this.past, this.legs.slice(-12, -1));
      if (turned) { this.pendingAt = this.legs.length; this.asked = way.length; }
      for (const leg of way) { this.legs.push(leg); d += Math.max(0.5, this.graph.length[leg.edge]); }
      if (this.legs.length - this.index > 200) break;
    }
    this.soften(d);
  }

  /** How far each way the line is rounded at a place. */
  private round(ahead: number) { let r = ROUND; const s = this.gone + ahead; for (const q of this.soft) if (s > q.a && s < q.b) r = Math.max(r, Math.min(q.round, ROUND + GROW * Math.min(s - q.a, q.b - s))); return r; }
  /** Where the way swings far to one side and straight back, as over a street from a drive to a path, whoever rides there goes across at a slant if there is room. Looks at what of the plan has not been looked at. */
  private soften(planned: number) {
    if (this.gone + planned - this.checked < 12) return; const from = Math.max(-this.s, this.checked - this.gone - SOFT_BACK), upto = planned - ROUND, line = () => { const l: Pose[] = []; for (let d = from; d < upto; d += 1) l.push(this.sample(d, () => 0)); return l; };
    this.checked = this.gone + upto;
    for (let k = 0; k < 4; k++) {
      const l = line(), { h, s } = bearings(l.map((p) => [p.x, p.z])), w = swing(h, s); if (w.least < SOFT) return;
      const a = Math.max(0, from + s[w.at[0]] - 9), b = from + s[w.at[2]] + 9; if (b - a < 8 || this.soft.some((q) => q.a < b - 4 && q.b > a + 4)) return;
      let best: { a: number; b: number; round: number } | null = null, least = w.least; const others = this.soft;
      for (const round of WIDER) {
        const q = { a: this.gone + a, b: this.gone + b, round }; this.soft = [...others, q]; const m = line(); if (this.graph.clear && !m.every((p, i) => Math.hypot(p.x - l[i].x, p.z - l[i].z) < 0.3 || this.graph.clear!(p.x, p.z))) break;
        const e = bearings(m.map((p) => [p.x, p.z])), v = swing(e.h, e.s).least; if (v < least - 2) { best = q; least = v; } if (v < SOFT) break;
      }
      this.soft = best ? [...others.filter((q) => q.b > this.gone - 40), best] : others; if (!best) return;
    }
  }

  private raw(ahead: number, side: (e: Edge) => number): Pose {
    let i = this.index, s = this.s + ahead;
    while (s < 0 && i > 0) s += this.graph.length[this.legs[--i].edge];
    while (i < this.legs.length - 1 && s > this.graph.length[this.legs[i].edge]) s -= this.graph.length[this.legs[i++].edge];
    const p = this.graph.pose(this.legs[i], s), o = side(this.graph.edges[this.legs[i].edge]);
    return { x: p.x - p.dz * o, z: p.z + p.dx * o, dx: p.dx, dz: p.dz };
  }

  /** Between which offsets to the right of the middle every corner can be ridden, from the one the bike is in to `ahead` metres on: too far inside a sharp one, the rounded line would turn on the spot or fold back. */
  corner(ahead: number): [number, number] {
    let least = -Infinity, most = Infinity; const way: Pose[] = [];
    for (let s = -ROUND - BEND; s <= ahead + BEND; s += 0.8) way.push(this.raw(s, () => 0));
    for (let i = 0; i + 8 < way.length; i++) {
      const a = way[i], b = way[i + 8], turn = Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz); if (Math.abs(turn) < 0.9) continue;
      const room = roomInside(Math.abs(turn)); if (turn > 0) most = Math.min(most, room); else least = Math.max(least, -room);
    }
    return [least, most];
  }

  /** The riding line `ahead` metres on, kept to the right by `side` metres, with rounded corners: the mean of `n` points before and after, and many of them where a jerk would show. */
  sample(ahead: number, side: (e: Edge) => number, n = 4): Pose {
    // Points count less the further off they are. With equal weights the direction would jump whenever an end of the stretch passes a corner.
    let x = 0, z = 0, dx = 0, dz = 0, all = 0; const round = this.soft.length ? this.round(ahead) : ROUND;
    for (let k = -n; k <= n; k++) {
      const p = this.raw(ahead + (k / n) * round, side), w = 1 - Math.abs(k) / (n + 1);
      x += p.x * w; z += p.z * w; all += w; dx += p.x * Math.sign(k); dz += p.z * Math.sign(k);
    }
    const l = Math.hypot(dx, dz);
    if (l < 0.3 * n) ({ dx, dz } = this.raw(ahead, side)); else { dx /= l; dz /= l; }
    return { x: x / all, z: z / all, dx, dz };
  }
}
