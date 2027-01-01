// The ways that traffic, cyclists and walkers may use, and their lines along them.
import type { Edge } from '../world/data';
import { nearWays, squareOf } from '../world/nearWays';

export type Kind = 'car' | 'bike' | 'foot';
export const WAYS: Record<Kind, Set<string>> = {
  car: new Set(['motorway', 'motorway_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street']),
  bike: new Set(['cycleway', 'tertiary', 'residential', 'unclassified', 'living_street', 'pedestrian']),
  foot: new Set(['path', 'footway', 'cycleway', 'pedestrian', 'track']),
};
export interface Leg { e: number; dir: 1 | -1 }
export interface At { x: number; z: number; dx: number; dz: number }

/** How far to the right of the line each keeps where the map has not measured the lane. */
const SIDE: Record<Kind, (e: Edge) => number> = { car: (e) => (e.o ? 0 : e.k === 'residential' || e.k === 'unclassified' ? Math.min(1.3, e.w * 0.22) : Math.min(3.2, e.w * 0.25)), bike: (e) => (WAYS.car.has(e.k) ? Math.min(2.8, e.w * 0.3) : e.w * 0.22), foot: (e) => e.w * 0.5 + 0.1 };
export const footSide = SIDE.foot;
/** The line cars drive along one way of a street, as `Ways.lane` has it: with a point every few metres, for where the lane was measured it may drift. */
export function laneOf(e: Edge, dir: 1 | -1): [number, number][] {
  const m = e.l?.[dir > 0 ? 0 : 1], p = e.p, far = [0]; for (let i = 1; i < p.length; i++) far.push(far[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); const long = far[far.length - 1] || 1, out: [number, number][] = [];
  const side = (s: number) => { if (!m) return SIDE.car(e); const u = Math.max(0, Math.min(1, s / long)) * (m.length - 1), i = Math.floor(u), j = Math.min(m.length - 1, i + 1); return (m[i] + (m[j] - m[i]) * (u - i)) / 100; };
  for (let i = 1; i < p.length; i++) {
    const [ax, az] = p[i - 1], dx = p[i][0] - ax, dz = p[i][1] - az, l = Math.hypot(dx, dz); if (l < 1e-6) continue;
    for (let k = 0, n = Math.ceil(l / 6); k <= n; k++) { const o = side(far[i - 1] + (l * k) / n) * dir; out.push([ax + (dx * k) / n - (dz / l) * o, az + (dz * k) / n + (dx / l) * o]); }
  }
  return out;
}
/** Ways that link two of one's own, and the most metres one goes along them: across a street to the next path, or down a main road to the next quiet one. */
const LINKS: Record<Kind, Record<string, number>> = { car: {}, foot: { residential: 80, living_street: 120, unclassified: 80, tertiary: 40, service: 90 }, bike: { secondary: 400, service: 110, track: 110, footway: 60, path: 60 } };
/** Cars that come this near the edge of the map, metres, drive on out of it. */
export const RIM = 60;

const SQUARE = 60, WIDEST = 20; // metres of the squares in which places are counted, and that a lane may lie off the line of its way at most
const put = <T>(m: Map<number, T[]>, k: number, v: T) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };

/** The ways one kind of traveller may use. */
export class Ways {
  list: number[];
  private near = new Map<number, Leg[]>();
  readonly length: number[];
  /** Legs from which one can go on. Nobody drives a car into a street that they could only vanish in. */
  private open: Set<number> | null = null;
  private links = new Set<number>();
  /** Legs on which someone got stuck: nobody is sent there again. */
  private bad = new Set<number>();
  /** Which ways are in the list; and places along those, 12 m apart, by squares of 60 m that were asked about. */
  private listed = new Uint8Array(0); private places = new Map<number, [number, number][]>();
  /** `closed` leaves out ways that nobody could really get through. */
  constructor(readonly edges: Edge[], readonly kind: Kind, closed: (e: Edge) => boolean = () => false, known: { /** Metres from a place to the edge of the world. */ rim?: (x: number, z: number) => number; /** Legs already known to lead nowhere, as `closed` gives them. */ closed?: number[] } = {}) {
    this.length = edges.map((e) => e.p.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - e.p[i - 1][0], p[1] - e.p[i - 1][1]) : 0), 0));
    this.list = edges.flatMap((e, i) => ((WAYS[kind].has(e.k) || (kind === 'foot' && e.x)) && !(kind === 'car' && e.x) && !e.t && !closed(e) ? [i] : []));
    for (const i of this.list) for (const [n, dir] of [[edges[i].a, 1], [edges[i].b, -1]] as const) if (!(kind === 'car' && edges[i].o && dir < 0)) put(this.near, n, { e: i, dir });
    if (kind !== 'car') { this.link(closed); this.mark(); return; }
    if (known.closed) { const no = new Set(known.closed); this.open = new Set([...this.near.values()].flat().map((l) => this.key(l)).filter((k) => !no.has(k))); this.list = this.list.filter((e) => this.open!.has(2 * e) || this.open!.has(2 * e + 1)); this.mark(); return; }
    if (known.rim) { const { rim } = known; this.open = new Set([...this.near.values()].flat().map((l) => this.key(l))); this.prune((l) => { const p = this.pose(l, 1e9); return rim(p.x, p.z) <= RIM; }); return; }
    const rim = Math.max(...this.list.flatMap((i) => edges[i].p.map(([x, z]) => Math.max(Math.abs(x), Math.abs(z))))) - RIM;
    this.open = new Set([...this.near.values()].flat().map((l) => this.key(l))); this.prune((l) => { const p = this.pose(l, 1e9); return Math.max(Math.abs(p.x), Math.abs(p.z)) >= rim; });
  }
  /** Close the legs that end where nobody gets `out`, and those that lead to nothing else. */
  prune(out: (l: Leg) => boolean) {
    const open = this.open!, legs = [...this.near.values()].flat(), known = new Map<number, boolean>(), free = (l: Leg) => { const k = this.key(l); let f = known.get(k); if (f === undefined) known.set(k, (f = out(l))); return f; };
    for (let gone = 1; gone;) { gone = 0; for (const l of legs) if (open.has(this.key(l)) && !this.onwards(l).length && !free(l)) { open.delete(this.key(l)); gone++; } }
    this.list = this.list.filter((e) => open.has(2 * e) || open.has(2 * e + 1)); this.mark();
  }
  /** Finds the stretches of other ways, up to three long, that lead from one of their own to another. */
  private link(closed: (e: Edge) => boolean) {
    const most = LINKS[this.kind], at = new Map<number, Leg[]>();
    this.edges.forEach((e, i) => { if (most[e.k] && this.length[i] <= most[e.k] && !e.t && !(this.kind === 'foot' && e.x) && !WAYS[this.kind].has(e.k)) for (const [n, dir] of [[e.a, 1], [e.b, -1]] as const) if (!(this.kind === 'bike' && e.o && dir < 0)) put(at, n, { e: i, dir }); });
    const go = (from: number, n: number, gone: Leg[], long: number): void => { for (const l of at.get(n) ?? []) {
      const e = this.edges[l.e], to = l.dir > 0 ? e.b : e.a, far = long + this.length[l.e]; if (far > most[e.k] || gone.some((q) => q.e === l.e) || to === from) continue; const all = [...gone, l];
      if (this.near.has(to)) for (const q of all) this.links.add(this.key(q)); else if (all.length < 3) go(from, to, all, far);
    } };
    for (const n of [...this.near.keys()]) if (at.has(n)) go(n, n, [], 0);
    for (const k of this.links) { const e = k >> 1; if (closed(this.edges[e])) this.links.delete(k); }
    for (const [n, legs] of at) for (const l of legs) if (this.links.has(this.key(l))) put(this.near, n, l);
  }
  private mark() { this.listed = new Uint8Array(this.edges.length); for (const e of this.list) this.listed[e] = 1; this.places.clear(); }
  private placesIn(i: number, j: number): [number, number][] {
    const k = squareOf(i, j), was = this.places.get(k); if (was) return was; const out: [number, number][] = [], x0 = i * SQUARE, z0 = j * SQUARE;
    for (const e of nearWays(this.edges).in(x0, z0, x0 + SQUARE, z0 + SQUARE)) if (this.listed[e]) for (let s = 3; s < this.length[e] - 2; s += 12) { const p = this.pose({ e, dir: 1 }, s); if (p.x >= x0 && p.z >= z0 && p.x < x0 + SQUARE && p.z < z0 + SQUARE) out.push([e, s]); }
    if (this.places.size > 4000) this.places.clear(); this.places.set(k, out); return out;
  }
  /** Some place on the ways near x, z, if there is one; `s` counts from the start of the way. */
  some(x: number, z: number): { e: number; s: number } | null { const l = this.placesIn(Math.floor(x / SQUARE), Math.floor(z / SQUARE)); if (!l.length) return null; const [e, s] = l[Math.floor(Math.random() * l.length)]; return { e, s: Math.min(this.length[e], s + Math.random() * 12) }; }
  /** The leg nearest to a place that leads the given way, and how far along it that is; none further off than `most` metres. */
  nearest(x: number, z: number, dx: number, dz: number, most: number): { leg: Leg; s: number } | null {
    let best: { leg: Leg; s: number } | null = null, least = most;
    for (const e of nearWays(this.edges).in(x - most - WIDEST, z - most - WIDEST, x + most + WIDEST, z + most + WIDEST)) { if (!this.listed[e]) continue; const p = this.edges[e].p; let gone = 0; for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1], ux = p[i][0] - ax, uz = p[i][1] - az, l = Math.hypot(ux, uz) || 1e-6, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (l * l))), on = (ux * dx + uz * dz) / l, leg: Leg = { e, dir: on > 0 ? 1 : -1 };
      // From where they would be on that way, not from its middle.
      if (Math.abs(on) > 0.7) { const s = gone + t * l, along = leg.dir > 0 ? s : this.length[e] - s, o = this.kind === 'foot' ? SIDE.foot(this.edges[e]) : this.lane(leg, along), qx = ax + ux * t - (uz / l) * leg.dir * o, qz = az + uz * t + (ux / l) * leg.dir * o, d = Math.hypot(qx - x, qz - z); if (d < least && this.may(leg)) { least = d; best = { leg, s: along }; } }
      gone += l;
    } }
    return best;
  }
  /** Legs that lead nowhere. */
  get closed(): number[] { return [...this.near.values()].flat().map((l) => this.key(l)).filter((k) => !this.open?.has(k)); }
  /** Nobody gets through here. */
  shut(l: Leg) { this.bad.add(this.key(l)); }
  private key(l: Leg) { return 2 * l.e + (l.dir > 0 ? 0 : 1); }
  /** May this way be used in this direction? */
  may(l: Leg) { return !this.bad.has(this.key(l)) && (this.open ? this.open.has(this.key(l)) : true); }
  pose(l: Leg, s: number): At {
    const p = this.edges[l.e].p; let d = Math.max(0, Math.min(this.length[l.e], l.dir > 0 ? s : this.length[l.e] - s));
    for (let i = 1; ; i++) { const [ax, az] = p[i - 1], [bx, bz] = p[i], n = Math.hypot(bx - ax, bz - az) || 1e-6; if (d <= n || i === p.length - 1) { const t = Math.min(1, d / n); return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: ((bx - ax) / n) * l.dir, dz: ((bz - az) / n) * l.dir }; } d -= n; }
  }
  /** Metres that the lane lies to the right of the line, `s` metres into a leg: as measured on the carriageway, where it has been. */
  lane(l: Leg, s: number): number {
    const e = this.edges[l.e], m = e.l?.[(this.kind === 'bike' ? 2 : 0) + (l.dir > 0 ? 0 : 1)]; if (!m) return SIDE[this.kind](e);
    const u = Math.max(0, Math.min(1, (l.dir > 0 ? s : this.length[l.e] - s) / (this.length[l.e] || 1))) * (m.length - 1), i = Math.min(m.length - 1, Math.floor(u)), j = Math.min(m.length - 1, i + 1); return (m[i] + (m[j] - m[i]) * (u - i)) / 100;
  }
  private onwards(l: Leg): { q: Leg; w: number }[] {
    const e = this.edges[l.e], end = this.pose(l, 1e9);
    return (this.near.get(l.dir > 0 ? e.b : e.a) ?? []).filter((q) => q.e !== l.e && this.may(q)).map((q) => { const p = this.pose(q, 0), c = p.dx * end.dx + p.dz * end.dz; return { q, w: c < -0.6 ? 0 : (0.25 + Math.max(0, c)) ** 2 * (this.edges[q.e].k === e.k ? 2 : 1) * (this.links.has(this.key(q)) && !this.links.has(this.key(l)) ? 0.15 : 1) }; }).filter((q) => q.w > 0);
  }
  /** Where to go at the end of a leg: any way that is not back, straight on more often than not. Where the way ends people turn round, and only cars have nowhere to go: off the map. */
  next(l: Leg, random: () => number): Leg | null {
    const ways = this.onwards(l); let r = random() * ways.reduce((s, w) => s + w.w, 0); for (const w of ways) if ((r -= w.w) <= 0) return w.q;
    if (ways[0]) return ways[0].q; if (this.kind === 'car') return null;
    const sharp = (this.near.get(l.dir > 0 ? this.edges[l.e].b : this.edges[l.e].a) ?? []).filter((q) => q.e !== l.e && this.may(q)); return sharp[Math.floor(random() * sharp.length)] ?? { e: l.e, dir: l.dir > 0 ? -1 : 1 };
  }
}

/** Someone on foot on their way: a place on the ways and what comes next. */
export class Trip {
  private legs: Leg[]; private i = 0; s: number;
  constructor(private ways: Ways, leg: Leg, s: number, private random: () => number = Math.random) { this.legs = [leg]; this.s = s; }
  get edge() { return this.ways.edges[this.legs[this.i].e]; }
  /** Turns round: because nobody gets through here, or, with `shut` false, only this time. */
  back(shut = true) { const l = this.legs[this.i]; if (shut) this.ways.shut(l); this.legs = [{ e: l.e, dir: l.dir > 0 ? -1 : 1 }]; this.i = 0; this.s = this.ways.length[l.e] - this.s; }
  /** False when the way has come to an end. */
  go(d: number): boolean {
    this.s += d;
    while (this.s > this.ways.length[this.legs[this.i].e]) { if (!this.plan(this.i + 1)) return false; this.s -= this.ways.length[this.legs[this.i].e]; this.i++; if (this.i > 3) { this.legs.shift(); this.i--; } }
    return true;
  }
  private plan(i: number) { while (this.legs.length <= i) { const n = this.ways.next(this.legs[this.legs.length - 1], this.random); if (!n) return false; this.legs.push(n); } return true; }
  private raw(ahead: number, side: (e: Edge) => number): At {
    let i = this.i, s = this.s + ahead; while (s < 0 && i > 0) s += this.ways.length[this.legs[--i].e]; while (s > this.ways.length[this.legs[i].e] && this.plan(i + 1)) s -= this.ways.length[this.legs[i++].e];
    const p = this.ways.pose(this.legs[i], s), o = side(this.ways.edges[this.legs[i].e]); return { ...p, x: p.x - p.dz * o, z: p.z + p.dx * o };
  }
  /** The line `ahead` metres on, `side` metres right of the middle, with corners rounded over `round` metres. */
  at(ahead: number, side: (e: Edge) => number, round: number): At {
    let x = 0, z = 0; const p = [-1, -0.5, 0, 0.5, 1].map((k) => this.raw(ahead + k * round, side)); for (const q of p) { x += q.x / 5; z += q.z / 5; }
    const dx = p[4].x - p[0].x, dz = p[4].z - p[0].z, l = Math.hypot(dx, dz); return l < 0.2 ? { ...p[2], x, z } : { x, z, dx: dx / l, dz: dz / l };
  }
}

const GAP = 0.5; // metres between the points of a line
/** Half the length over which the line is evened out in a bend and at a corner, and half of what is between the axles, metres. */
const EVEN = { car: [3.5, 8, 1.35], bike: [2, 3.5, 0.5] } as const;
const CUT = 48; // points at the end of a line that a corner may still take back

/**
 * Someone driving: their line along the lanes, drawn once as they go. Where they turn towards the side that they keep to, the lanes of the two
 * streets cross and the line goes from one to the other there; where they turn the other way it runs over the middle of the crossing.
 */
export class Drive {
  private raw: { x: number; z: number; e: number }[] = [];
  private fine: { x: number; z: number }[] = [];
  private leg: Leg; private ended = false; private from: number;
  /** Metres from the first point to where they are. */
  private s: number;

  constructor(private ways: Ways, leg: Leg, s: number, private random: () => number = Math.random) {
    this.leg = leg; const back = Math.min(s, 12); this.from = s - back; this.s = 0; this.lay(leg, this.from); this.s = Math.min(back, Math.max(0, this.raw.length - 2) * GAP); this.grow(60);
  }
  get edge() { return this.ways.edges[this.raw[Math.max(0, Math.min(this.raw.length - 1, Math.round(this.s / GAP)))].e]; }
  /** False when the way has come to an end. */
  go(d: number): boolean {
    this.s += d; this.grow(20); const cut = Math.floor(this.s / GAP) - 60; if (cut > 40) { this.raw.splice(0, cut); this.fine.splice(0, cut); this.s -= cut * GAP; }
    return !this.ended || this.s < (this.raw.length - 3) * GAP;
  }

  /** Metres that they could go backwards along their line. */
  get room() { return Math.max(0, this.s - 3); }
  /** Backwards, for someone who gives way. */
  reverse(d: number) { this.s = Math.max(3, this.s - d); }

  private put(x: number, z: number, e: number) {
    const last = this.raw[this.raw.length - 1]; if (!last) { this.raw.push({ x, z, e }); return; }
    const d = Math.hypot(x - last.x, z - last.z), n = Math.floor(d / GAP); for (let k = 1; k <= n; k++) this.raw.push({ x: last.x + ((x - last.x) * k * GAP) / d, z: last.z + ((z - last.z) * k * GAP) / d, e });
  }
  /** Add the lane of a leg to the line. */
  private lay(leg: Leg, from = 0) {
    const long = this.ways.length[leg.e], n = Math.max(1, Math.ceil((long - from) / GAP)), pts = Array.from({ length: n + 1 }, (_, k) => { const s = from + ((long - from) * k) / n, p = this.ways.pose(leg, s), o = this.ways.lane(leg, s); return { x: p.x - p.dz * o, z: p.z + p.dx * o }; });
    const r = this.raw, lo = Math.max(this.fine.length + EVEN.car[1] / GAP + 2, r.length - CUT); let head = 0;
    if (r.length > 1) {
      // Where the end of the line so far crosses the new lane, leave out what lies beyond on both.
      let best = 1e9, cut = -1;
      for (let i = r.length - 2; i >= lo; i--) for (let j = 0; j < Math.min(CUT, n) && r.length - i + j < best; j++) {
        const a = r[i], b = r[i + 1], c = pts[j], d = pts[j + 1], ux = b.x - a.x, uz = b.z - a.z, vx = d.x - c.x, vz = d.z - c.z, q = ux * vz - uz * vx; if (Math.abs(q) < 1e-9) continue;
        const t = ((c.x - a.x) * vz - (c.z - a.z) * vx) / q, u = ((c.x - a.x) * uz - (c.z - a.z) * ux) / q; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) { best = r.length - i + j; cut = i; head = j + 1; }
      }
      if (cut >= 0) r.length = cut + 1;
      else { // Straight on, but the new lane may start a little behind the end of the old one.
        const a = r[r.length - 2], b = r[r.length - 1]; while (head < Math.min(8, n) && (pts[head].x - b.x) * (b.x - a.x) + (pts[head].z - b.z) * (b.z - a.z) < 0) head++; if (head === 8) head = 0;
      }
    }
    for (let k = head; k <= n; k++) this.put(pts[k].x, pts[k].z, leg.e);
  }
  /** Turn where the way ends: swing out to the right and round in half a circle, before the end. False if there is no room. */
  private round(n: Leg): boolean {
    const long = this.ways.length[n.e], r = this.raw, OUT = 8, wide = 1.25, s = wide + 0.3, p = this.ways.pose(n, s), o = this.ways.lane(n, s), more = Math.max(0, wide - o), tail = Math.round(s / GAP); if (long < 9 || r.length - this.fine.length < OUT + tail + 6) return false;
    r.length -= tail; const move = (i: number, by: number) => { const a = r[i - 1], b = r[i], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: b.x - ((b.z - a.z) / l) * by, z: b.z + ((b.x - a.x) / l) * by, e: b.e }; }, S = (u: number) => u * u * (3 - 2 * u);
    const from = r.length - OUT, shifted = r.slice(from).map((_, k) => move(from + k, more * S((k + 1) / OUT))); r.splice(from, OUT, ...shifted);
    // `p` looks back along the way: the circle goes from its left side round the far side to its right.
    for (let k = 1; k < 8; k++) { const a = (k / 8) * Math.PI, side = -Math.cos(a) * (o + more), on = -Math.sin(a) * (o + more); this.put(p.x - p.dz * side + p.dx * on, p.z + p.dx * side + p.dz * on, n.e); }
    const m = Math.ceil((long - s) / GAP); for (let k = 0; k <= m; k++) { const w = s + ((long - s) * k) / m, q = this.ways.pose(n, w), l = this.ways.lane(n, w) + more * (1 - S(Math.min(1, k / OUT))); this.put(q.x - q.dz * l, q.z + q.dx * l, n.e); }
    return true;
  }
  /** Have the line ready to `ahead` metres from here. */
  private grow(ahead: number) {
    const [bend, corner] = EVEN[this.ways.kind === 'bike' ? 'bike' : 'car'], want = Math.ceil((this.s + ahead) / GAP) + 4, more = Math.ceil(corner / GAP) + 26;
    for (let k = 0; !this.ended && this.raw.length < want + more + CUT && k < 60; k++) { const n = this.ways.next(this.leg, this.random); if (!n) { this.ended = true; break; } const back = n.e === this.leg.e && n.dir !== this.leg.dir; if (!back || !this.round(n)) this.lay(n); this.leg = n; }
    const r = this.raw, at = (i: number) => r[Math.max(0, Math.min(r.length - 1, i))], end = Math.min(want, r.length);
    for (let i = this.fine.length; i < end; i++) {
      // Evened out over a longer stretch near a sharp corner than in a gentle bend, which it would cut.
      let sharp = 0; for (let k = -20; k <= 20; k += 2) { const a = at(i + k - 5), b = at(i + k), c = at(i + k + 5), q = Math.hypot(b.x - a.x, b.z - a.z) * Math.hypot(c.x - b.x, c.z - b.z) || 1; sharp = Math.max(sharp, Math.max(0, Math.min(1, (Math.acos(Math.max(-1, Math.min(1, ((b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z)) / q))) - 0.2) / 0.7)) * (1 - Math.abs(k) / 26)); }
      // Near the ends of the line there is less to go by; the same on both sides, or it would slip along.
      const h = Math.max(1, Math.min((bend + (corner - bend) * Math.min(1, sharp * 1.3)) / GAP, i + 1, r.length - i)); let x = 0, z = 0, w = 0; for (let k = -Math.floor(h); k <= h; k++) { const u = 1 - Math.abs(k) / (h + 1), p = at(i + k); x += p.x * u; z += p.z * u; w += u; }
      this.fine.push({ x: x / w, z: z / w });
    }
  }
  private point(s: number) { const u = Math.max(0, Math.min(this.fine.length - 1.001, s / GAP)), i = Math.floor(u), t = u - i, a = this.fine[i], b = this.fine[Math.min(i + 1, this.fine.length - 1)]; return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }; }
  /** Where they will be `ahead` metres on, `aside` metres to the right of their lane: both axles stand on the line. */
  at(ahead: number, aside = 0): At {
    if (ahead > 0) this.grow(ahead + 3); const half = EVEN[this.ways.kind === 'bike' ? 'bike' : 'car'][2], s = this.s + ahead, mid = this.point(s); let a = this.point(s - half), b = this.point(s + half), l = Math.hypot(b.x - a.x, b.z - a.z);
    // Where the line folds back on itself, they turn from where they came to where they go.
    if (l < 0.3) { const c = this.point(s - half - 1.5), k = 1 - l / 0.3, dx = (mid.x - c.x) || 1e-3, dz = mid.z - c.z, q = (k * 0.3) / Math.hypot(dx, dz); a = { x: a.x - dx * q, z: a.z - dz * q }; b = { x: b.x + dx * q, z: b.z + dz * q }; l = Math.hypot(b.x - a.x, b.z - a.z) || 1; }
    const dx = (b.x - a.x) / l, dz = (b.z - a.z) / l; return { x: (a.x + b.x) / 2 - dz * aside, z: (a.z + b.z) / 2 + dx * aside, dx, dz };
  }
  /** How sharply the line turns `ahead` metres on, radians a metre. */
  bend(ahead: number) { const a = this.at(ahead - 1.5), b = this.at(ahead + 1.5); return Math.acos(Math.max(-1, Math.min(1, a.dx * b.dx + a.dz * b.dz))) / 3; }
}
