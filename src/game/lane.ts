// Where on a street a careful cyclist rides: about a metre from the kerb or from parked cars, clear of tram rails. Worked out once from the ground as it is drawn, since widths in the map are guesses.
import { carLines } from '../world/cars';
import type { Edge } from '../world/data';
import type { Terrain } from '../world/terrain';
import { type Leg, type RoadGraph, ROADS } from './roads';


const STEP = 2; // metres between the places that are measured
const OFF = 1; // metres kept from a kerb and from the doors of parked cars
const BAY = 12; // metres: a mouth of a side street or a gap between parked cars shorter than twice this is ridden past, not into
const DRIFT = 0.12; // metres to the side for each metre ridden, when the street widens or narrows
const GAUGE = 0.5, CLEAR = 0.36; // metres from the middle of a track to its rails, and kept between a rail and the wheels
const BESIDE = 0.55; // metres from the kerb that will do where there are rails
const SWERVE = 0.3; // metres to the side for each metre ridden, at most, to get over a rail
const FINE = 0.1; // metres between the lines that are weighed against each other beside rails
const SETTS = 3;

/** Asphalt and paint: laid a kerb lower than what is beside them. */
const isRoad = (s: number) => s === 1 || s === 16;

/** The same as numbers to keep: which streets are laid with setts, and for each leg centimetres to the right, each told from the one before. */
export interface KnownLanes { setts: number[]; keys: number[]; lines: number[][] }

export class Lanes {
  private lines = new Map<number, Float32Array>();
  /** Streets laid with setts all along. Elsewhere setts lie on islands and strips, a kerb higher than the road. */
  private setts = new Set<number>();
  constructor(private graph: RoadGraph, private terrain: Pick<Terrain, 'surface' | 'deck'>, known?: KnownLanes, /** Which streets to measure; the others are ridden by rule. */ which: (e: Edge) => boolean = () => true) {
    if (known) { for (const s of known.setts) this.setts.add(s); known.keys.forEach((k, i) => { let v = 0; this.lines.set(k, Float32Array.from(known.lines[i], (d) => (v += d) / 100)); }); return; }
    const parked = this.parked(), tracks = this.tracks();
    for (const chain of this.chains()) if (chain.some((l) => which(graph.edges[l.edge]))) this.measure(chain, parked, tracks);
  }
  get known(): KnownLanes { const keys = [...this.lines.keys()].sort((a, b) => a - b); return { setts: [...this.setts], keys, lines: keys.map((k) => { let was = 0; return [...this.lines.get(k)!].map((v) => { const cm = Math.round(v * 100), d = cm - was; was = cm; return d; }); }) }; }
  private key(l: Leg) { return 2 * l.edge + (l.dir > 0 ? 0 : 1); }

  /** Metres to the right of the middle of the way, `s` metres into a leg; null where the way is no street. */
  at(l: Leg, s: number): number | null {
    const m = this.lines.get(this.key(l)); if (!m) return this.byRule(l);
    const u = Math.max(0, Math.min(m.length - 1, (s / (this.graph.length[l.edge] || 1)) * m.length - 0.5)), i = Math.floor(u), j = Math.min(m.length - 1, i + 1); return m[i] + (m[j] - m[i]) * (u - i);
  }
  /** The same line on a street that nobody has measured, from its width alone. */
  private byRule(l: Leg): number | null { const e = this.graph.edges[l.edge], k = e.w / 2, lo = e.o ? -k : 0; return !ROADS.has(e.k) ? null : k - OFF < lo + (e.o ? OFF : 0.35) ? Math.max((lo + k) / 2, Math.min(k - OFF, lo + 0.35)) : k - OFF; }
  /** Is this what the street itself is laid with, and not something raised in it? */
  laid(edge: number, surface: number) { return isRoad(surface) || (surface === SETTS && this.setts.has(edge)); }

  /** Streets joined to the one that goes straight on, so that a line can move over in time for what comes. */
  private chains(): Leg[][] {
    const g = this.graph, legs = g.edges.flatMap((e, edge): Leg[] => (ROADS.has(e.k) ? [{ edge, dir: 1 }, { edge, dir: -1 }] : [])), next = new Map<number, Leg>(), before = new Set<number>();
    const pairs = legs.flatMap((l) => g.after(l).filter((n) => ROADS.has(g.edges[n.edge].k)).map((n) => ({ l, n, a: Math.abs(g.angle(l, n)) + (g.edges[l.edge].n === g.edges[n.edge].n ? 0 : 15) + (!!g.edges[l.edge].o === !!g.edges[n.edge].o ? 0 : 10) }))).filter((p) => p.a < 60).sort((p, q) => p.a - q.a);
    for (const { l, n } of pairs) if (!next.has(this.key(l)) && !before.has(this.key(n))) { next.set(this.key(l), n); before.add(this.key(n)); }
    const seen = new Set<number>(), out: Leg[][] = [];
    for (const first of [...legs.filter((l) => !before.has(this.key(l))), ...legs]) { const chain: Leg[] = []; for (let l: Leg | undefined = first; l && !seen.has(this.key(l)); l = next.get(this.key(l))) { seen.add(this.key(l)); chain.push(l); } if (chain.length) out.push(chain); }
    return out;
  }

  private parked() {
    const at = new Map<string, [number, number][][]>();
    for (const c of carLines({ cars: this.graph.cars })) { const x = (c[0][0] + c[2][0]) / 2, z = (c[0][1] + c[2][1]) / 2, k = `${Math.floor(x / 10)},${Math.floor(z / 10)}`; (at.get(k) ?? at.set(k, []).get(k)!).push(c); }
    return at;
  }
  private tracks() {
    const at = new Map<string, [number, number, number, number][]>();
    for (const { p } of this.graph.rails) for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1], [bx, bz] = p[i], l = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / l, dz = (bz - az) / l;
      for (let s = 0; s < l; s += 1) { const x = ax + dx * s, z = az + dz * s, k = `${Math.floor(x / 10)},${Math.floor(z / 10)}`; (at.get(k) ?? at.set(k, []).get(k)!).push([x, z, dx, dz]); }
    }
    return at;
  }

  private measure(chain: Leg[], parked: Map<string, [number, number][][]>, tracks: Map<string, [number, number, number, number][]>) {
    const g = this.graph, t = this.terrain, want: number[] = [], right: number[] = [], least: number[] = [], rails: number[][] = [], gap: number[] = [], spans: { l: Leg; from: number; n: number }[] = [];
    for (const l of chain) {
      const e = g.edges[l.edge], L = g.length[l.edge], n = Math.max(1, Math.round(L / STEP)), ds = Math.max(0.2, L / n), half = e.w / 2, reach = half + 3; spans.push({ l, from: want.length, n });
      const ps = Array.from({ length: n }, (_, k) => g.pose(l, (k + 0.5) * (L / n))); if (!e.t && ps.filter((p) => t.surface(p.x, p.z) === SETTS && t.deck(p.x, p.z) == null).length > n * 0.6) this.setts.add(l.edge);
      for (const p of ps) {
        let hi = Infinity, lo = e.o ? -half : 0; const near = <T>(m: Map<string, T[]>) => { const out: T[] = [], i = Math.floor(p.x / 10), j = Math.floor(p.z / 10); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const v of m.get(`${i + a},${j + b}`) ?? []) out.push(v); return out; };
        if (e.t || t.deck(p.x, p.z) != null) { hi = half; }
        else {
          // What is paved for wheels, from left to right.
          const paved: [number, number][] = []; let from: number | null = null;
          for (let o = -reach; o <= reach + 1e-6; o += 0.25) { const on = this.laid(l.edge, t.surface(p.x - p.dz * o, p.z + p.dx * o)); if (on && from == null) from = o; if (from != null && (!on || o + 0.25 > reach)) { if (o - from >= 1.2) paved.push([from, on ? Infinity : o - 0.12]); from = null; } }
          // The part that the middle lies in or is nearest to. Where an island takes up this side of it, the part beyond.
          const far = ([a, b]: [number, number]) => (a <= 0.1 && b >= 0.1 ? 0 : a > 0 ? a : -b + 0.5), mine = paved.reduce<[number, number] | null>((q, r) => (!q || far(r) < far(q) ? r : q), null), on = mine && !e.o && mine[1] < 1.3 ? paved.find((r) => r[0] >= mine[1] && r[0] - mine[1] < 3.5 && r[1] - r[0] > 1.8) ?? mine : mine;
          if (on) { hi = on[1]; if (e.o) lo = on[0]; else lo = Math.max(0, on[0]); }
          for (const c of near(parked)) {
            const u = c.map(([x, z]) => (x - p.x) * p.dx + (z - p.z) * p.dz), v = c.map(([x, z]) => -(x - p.x) * p.dz + (z - p.z) * p.dx); if (Math.min(...u) > 1.5 || Math.max(...u) < -1.5) continue;
            const a = Math.min(...v), b = Math.max(...v); if (a > 0.2 && a < hi && b < reach + 1) hi = a; else if (e.o && b < -0.2 && b > lo) lo = b;
          }
        }
        right.push(hi); least.push(lo); gap.push(ds);
        const by: number[] = []; for (const [x, z, dx, dz] of near(tracks)) { if (Math.abs((x - p.x) * p.dx + (z - p.z) * p.dz) > 0.6 || Math.abs(dx * p.dx + dz * p.dz) < 0.94) continue; const o = -(x - p.x) * p.dz + (z - p.z) * p.dx; if (Math.abs(o) < reach + 1 && by.every((q) => Math.abs(q - o) > 0.25)) by.push(o); }
        rails.push(by.flatMap((o) => [o - GAUGE, o + GAUGE])); want.push(0);
      }
    }
    // Past mouths and bays: first the nearest kerb within some metres each way, then the furthest of those.
    const over = (m: number[], pick: (a: number, b: number) => number) => m.map((v, i) => { let r = v; for (const d of [-1, 1]) for (let j = i, s = 0; s < BAY && m[j + d] !== undefined; j += d) { s += gap[j]; if (s < BAY) r = pick(r, m[j + d]); } return r; });
    const kerb = over(over(right, Math.min), Math.max);
    for (const { l, from, n } of spans) { const e = g.edges[l.edge]; for (let i = from; i < from + n; i++) { const k = Number.isFinite(kerb[i]) ? kerb[i] : e.w / 2, lo = least[i]; right[i] = k; want[i] = k - OFF < lo + (e.o ? OFF : 0.35) ? Math.max((lo + k) / 2, Math.min(k - OFF, lo + 0.35)) : k - OFF; } }
    // Narrower places are made for in good time; towards the middle there is always room.
    for (let i = 1; i < want.length; i++) want[i] = Math.min(want[i], want[i - 1] + DRIFT * gap[i]);
    for (let i = want.length - 2; i >= 0; i--) want[i] = Math.min(want[i], want[i + 1] + DRIFT * gap[i]);
    const line = rails.some((r) => r.length) ? this.clear(want, right, least, rails, gap) : want;
    // Evened out over some metres, or the bike would nod at every change.
    const even = line.map((_, i) => { let sum = 0, all = 0; const w = Math.min(2, i, line.length - 1 - i); for (let j = -w; j <= w; j++) { const v = 1 - Math.abs(j) / (w + 1); sum += line[i + j] * v; all += v; } return sum / all; });
    for (const { l, from, n } of spans) this.lines.set(this.key(l), Float32Array.from(even.slice(from, from + n)));
  }

  /** The best line beside tram rails: between the kerb and the track where there is room, else between the rails, and over a rail as seldom and as steeply as may be. */
  private clear(want: number[], right: number[], least: number[], rails: number[][], gap: number[]): number[] {
    const lowest = Math.floor(least.reduce((a, b) => Math.min(a, b), 0) / FINE), highest = Math.ceil(right.reduce((a, b) => Math.max(a, b), 1) / FINE), n = highest - lowest + 1, from: Int16Array[] = [];
    let cost = new Float64Array(n);
    const here = (i: number, o: number) => { const hi = right[i] - BESIDE, lo = least[i] + (least[i] < 0 ? BESIDE : 0.15); let c = 0.35 * Math.abs(o - want[i]) + (o > hi ? 20 * (o - hi) : o < lo ? 6 * (lo - o) : 0); for (const r of rails[i]) { const d = Math.abs(o - r); if (d < CLEAR) c += 5 + 3 * (CLEAR - d); } return c * gap[i]; };
    for (let i = 0; i < want.length; i++) {
      const most = Math.max(1, Math.round((SWERVE * gap[i]) / FINE)), now = new Float64Array(n).fill(Infinity), back = new Int16Array(n);
      for (let k = 0; k < n; k++) { if (i) for (let j = Math.max(0, k - most); j <= Math.min(n - 1, k + most); j++) { const turn = ((k - j) * FINE) / gap[i], c = cost[j] + 6 * turn * turn * gap[i]; if (c < now[k]) { now[k] = c; back[k] = j; } } else now[k] = 0; now[k] += here(i, (k + lowest) * FINE); }
      cost = now; from.push(back);
    }
    let k = cost.reduce((b, c, i) => (c < cost[b] ? i : b), 0); const out = new Array<number>(want.length); for (let i = want.length - 1; i >= 0; i--) { out[i] = (k + lowest) * FINE; k = from[i][k]; }
    return out;
  }
}

const KNOWN = new WeakMap<RoadGraph, Lanes>();
/** Measured before, with the whole world at hand. */
export const lanesAs = (graph: RoadGraph, terrain: Terrain, known: KnownLanes) => void KNOWN.set(graph, new Lanes(graph, terrain, known));
export function lanesOf(graph: RoadGraph, terrain: Terrain): Lanes { let l = KNOWN.get(graph); if (!l) KNOWN.set(graph, (l = new Lanes(graph, terrain))); return l; }
