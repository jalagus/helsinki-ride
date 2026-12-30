// Tram tracks and the wire above them. Where they lie comes from tools/map/rails.py (OpenStreetMap); what holds the wire is not surveyed: house walls or posts, picked as for hung lamps.
import * as THREE from 'three';
import type { Rail, World } from './data';
import { type Hung, spans } from './hung';
import { dress, join, painted, type Stuff, turned, wire } from './propKit';
import type { P2 } from './shapes';
import { WATER } from './surfaces';
import type { Terrain } from './terrain';

/** Metres between the rails, and from the middle of a track to where its trams' sides are. */
export const GAUGE = 1, HALF_WIDE = 1.2;
/** Height of the wire a tram draws its power from. */
export const WIRE = 5.6;
const APART = 32, SIZE = 80;
/** In curves the wire is held more often: after at most this much of a turn, and nowhere further than `ASIDE` from the middle of the track. */
const TURN = 0.3, ASIDE = 0.4;
const bend = (p: Pose, q: Pose) => Math.abs(Math.atan2(p.dx * q.dz - p.dz * q.dx, p.dx * q.dx + p.dz * q.dz));

/** A place on a track: its middle, the way it runs, and how much it rises for each metre to the right. */
export interface Pose { x: number; y: number; z: number; dx: number; dz: number; lean?: number }
/** How far to each side heights are evened out, and how far a lift for ground that stands higher is spread, m. */
const EVEN = 4, NEAR = 4;
/** How far one rail may lie over the other, m. */
const CANT = 0.08;
/** Heights every metre made into a line a tram can follow: bumps and kerbs evened out, then lifted gently where the ground would still hide the rails. It is worked out in one go, so the line can never stand higher over the ground than the ground itself goes up and down there. */
export function graded(raw: number[]): Float32Array {
  const last = raw.length - 1;
  // Beyond the ends the line goes on as it came, so that a slope is not flattened there.
  const at = (l: ArrayLike<number>, k: number) => (k < 0 ? 2 * l[0] - l[Math.min(last, -k)] : k > last ? 2 * l[last] - l[Math.max(0, 2 * last - k)] : l[k]);
  const smooth = (l: ArrayLike<number>, w: number, through: (l: ArrayLike<number>, k: number) => number) => Float32Array.from(raw, (_, k) => { let sum = 0, n = 0; for (let j = -w; j <= w; j++) { const q = (1 + Math.cos((Math.PI * j) / (w + 1))) / 2; sum += through(l, k + j) * q; n += q; } return sum / n; });
  const line = smooth(smooth(raw, EVEN, at), EVEN, at), over = Float32Array.from(raw, (y, k) => Math.max(0, y - line[k])), most = over.map((_, k) => { let m = 0; for (let j = Math.max(0, k - NEAR); j <= Math.min(last, k + NEAR); j++) m = Math.max(m, over[j]); return m; });
  const lift = smooth(most, NEAR, (l, k) => l[Math.max(0, Math.min(last, k))]); return line.map((y, k) => y + lift[k]);
}
/** One track as a line that can be asked for any point along it. */
export class Track {
  readonly length: number; private at: number[]; private ys: Float32Array; private leans: Float32Array; private wet: Uint8Array;
  constructor(readonly p: P2[], readonly stops: [number, string][], terrain: Terrain, known?: Rail) {
    let s = 0; this.at = p.map(([x, z], i) => (s += i ? Math.hypot(x - p[i - 1][0], z - p[i - 1][1]) : 0)); this.length = s;
    // Each rail follows the ground on its own side; across water without a deck the line runs straight from shore to shore.
    const n = Math.ceil(s) + 2, raws: number[][] = [[], []]; this.wet = new Uint8Array(n);
    if (known?.y && known.r) { this.ys = Float32Array.from(known.y, (v) => v / 1000); this.leans = Float32Array.from(known.r, (v) => v / 1e5); for (const k of known.w ?? []) this.wet[k] = 1; return; }
    for (let k = 0; k < n; k++) { const [x, z, dx, dz] = this.flat(k); this.wet[k] = terrain.deck(x, z) == null && terrain.surface(x, z) === WATER ? 1 : 0; [-GAUGE / 2, GAUGE / 2].forEach((o, i) => raws[i].push(floor(terrain, x - dz * o, z + dx * o))); }
    for (const raw of raws) for (let k = 0; k < n; k++) if (this.wet[k]) { let a = k, b = k; while (a >= 0 && this.wet[a]) a--; while (b < n && this.wet[b]) b++; const y0 = a < 0 ? raw[b] : raw[a], y1 = b >= n ? raw[a] : raw[b]; for (let j = Math.max(0, a + 1); j < Math.min(n, b); j++) raw[j] = y0 == null ? 0 : y0 + (((y1 ?? y0) - y0) * (j - a)) / (b - a); k = b; }
    // Paving whose edge runs along a rail is a stair in the map's squares: a single metre that stands up is none of the ground's.
    const [l, r] = raws.map((raw) => graded(raw.map((y, k) => (k && k < n - 1 ? Math.min(y, Math.max(raw[k - 1], raw[k + 1]) + 0.02) : y)))); for (let k = 0; k < n; k++) { l[k] = Math.max(l[k], r[k] - CANT); r[k] = Math.max(r[k], l[k] - CANT); }
    this.ys = l.map((y, k) => (y + r[k]) / 2); this.leans = l.map((y, k) => (r[k] - y) / GAUGE);
  }
  /** Whether there is land or a deck to carry the rails between two points: none are drawn over open water. */
  dry(from: number, to = from): boolean { for (let k = Math.max(0, Math.floor(from)); k <= Math.min(this.wet.length - 1, Math.ceil(to)); k++) if (this.wet[k]) return false; return true; }
  private flat(s: number): [number, number, number, number] {
    const d = Math.max(0, Math.min(this.length, s)); let lo = 1, hi = this.at.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (this.at[m] < d) lo = m + 1; else hi = m; }
    const [ax, az] = this.p[lo - 1], [bx, bz] = this.p[lo], l = this.at[lo] - this.at[lo - 1] || 1, t = (d - this.at[lo - 1]) / l; return [ax + (bx - ax) * t, az + (bz - az) * t, (bx - ax) / l, (bz - az) / l];
  }
  /** Metres from a point to the track; `nearest` is then where along it that is. */
  near(x: number, z: number): number {
    let best = 1e9; for (let i = 1; i < this.p.length; i++) { const [ax, az] = this.p[i - 1], ux = this.p[i][0] - ax, uz = this.p[i][1] - az, l = ux * ux + uz * uz || 1, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l)), d = Math.hypot(x - ax - ux * k, z - az - uz * k); if (d < best) { best = d; this.nearest = this.at[i - 1] + Math.sqrt(l) * k; } }
    return best;
  }
  nearest = 0;
  /** What the map keeps of it. */
  kept(): Pick<Rail, 'y' | 'r' | 'w'> { return { y: Array.from(this.ys, (v) => Math.round(v * 1000)), r: Array.from(this.leans, (v) => Math.round(v * 1e5)), w: [...this.wet.keys()].filter((k) => this.wet[k]) }; }
  pose(s: number, out: Pose = { x: 0, y: 0, z: 0, dx: 0, dz: 0 }): Pose {
    const [x, z, dx, dz] = this.flat(s), d = Math.max(0, Math.min(this.length, s)), k = Math.floor(d); out.x = x; out.z = z; out.dx = dx; out.dz = dz; out.y = this.ys[k] + (this.ys[k + 1] - this.ys[k]) * (d - k); out.lean = this.leans[k] + (this.leans[k + 1] - this.leans[k]) * (d - k); return out;
  }
}
/** What rails lie on: a deck, or the ground as drawn. */
const floor = (t: Terrain, x: number, z: number) => t.deck(x, z) ?? t.street(x, z);
const TRACKS = new WeakMap<object, Track[]>(), SPANS = new WeakMap<object, Hung[]>();
export function tracksOf(world: World, terrain: Terrain): Track[] {
  let l = TRACKS.get(world); if (!l) TRACKS.set(world, (l = (world.rails ?? []).map((r) => new Track(r.p, r.s, terrain, r)))); return l;
}

/** The wires that carry the contact wire: one across all tracks every 30 m or so. */
export const overheadAs = (world: World, list: Hung[]) => void SPANS.set(world, list);
export function overhead(world: World, terrain: Terrain): Hung[] {
  const known = SPANS.get(world); if (known) return known;
  const spots: [number, number, number][] = [], q = tracksOf(world, terrain), lines = q.map((t) => Array.from({ length: Math.ceil(t.length) + 1 }, (_, s) => t.pose(s)));
  // Every 4 m, halfway to the track beside it if there is one: what a span could be hung from is found first, then as few are kept as will do.
  lines.forEach((line) => { for (let s = 4; s < line.length - 2; s += 4) {
    const p = line[s]; if (!q[lines.indexOf(line)].dry(s) || Math.max(Math.abs(p.x), Math.abs(p.z)) > world.half - 12) continue; let x = p.x, z = p.z;
    for (const o of lines) if (o !== line) for (let u = 0; u < o.length; u += 3) { const r = o[u], dx = r.x - p.x, dz = r.z - p.z; if (Math.abs(dx) < 6 && Math.abs(dz) < 6 && Math.abs(dx * p.dx + dz * p.dz) < 1.6 && Math.hypot(dx, dz) > 2) { x = p.x + dx / 2; z = p.z + dz / 2; } }
    if (!spots.some(([a, b]) => Math.abs(a - x) < 2 && Math.abs(b - z) < 2)) spots.push([x, z, Math.atan2(-p.dz, p.dx)]);
  } });
  const could = spans(world, terrain, spots, WIRE + 0.55, WIRE + 1.1, lines.flat().map((p) => [p.x, p.z])), list: Hung[] = [];
  for (const line of lines) {
    const at = could.flatMap((h) => { let best = 5, s = -1; line.forEach((p, k) => { const d = Math.hypot(p.x - h.x, p.z - h.z); if (d < best) { best = d; s = k; } }); return s < 0 ? [] : [{ h, s }]; }).sort((a, b) => a.s - b.s);
    let last = -APART / 2; for (let k = 0; k < at.length; k++) {
      if (list.includes(at[k].h)) { last = at[k].s; continue; }
      const next = at[k + 1], from = line[Math.max(0, last)]; if (next && next.s - last <= APART && next.s - at[k].s < APART && bend(from, line[next.s]) < TURN) continue;
      const least = bend(from, line[at[k].s]) > TURN / 2 ? 5 : APART * 0.4;
      if (at[k].s - last > least && !list.some((o) => Math.hypot(o.x - at[k].h.x, o.z - at[k].h.z) < least)) { list.push(at[k].h); last = at[k].s; }
    }
  }
  SPANS.set(world, list); return list;
}

const STEEL: Stuff = ['#8f9496', 0.24, 0.9, 0], GROOVE: Stuff = ['#17181a', 0.9, 0, 0], BED: Stuff = ['#6d6a64', 0.92, 0, 0], COPPER: Stuff = ['#2c2a28', 0.5, 0.6, 0], POST = painted('#3c4447', 0.5);
const drawn = (pos: number[], s: Stuff) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return dress(g, s); };

/** A strip along a track between two distances from its middle, each at its own height above the rails' line. */
function band(at: Pose[], a: number, b: number, up: (p: Pose) => number, to: (p: Pose) => number): number[] {
  const out: number[] = [], v = (p: Pose, o: number, h: (p: Pose) => number) => [p.x - p.dz * o, p.y + (p.lean ?? 0) * o + h(p), p.z + p.dx * o];
  for (let k = 1; k < at.length; k++) { const p = at[k - 1], q = at[k]; out.push(...v(p, a, up), ...v(p, b, to), ...v(q, a, up), ...v(p, b, to), ...v(q, b, to), ...v(q, a, up)); } return out;
}
export interface Piece { x: number; z: number; geometry: THREE.BufferGeometry; range: number; /** To be drawn with `thinMeshes`. */ thin: boolean }
/** Rails, wires and posts, in squares that can be left out when far. */
export const heldAt = (t: Track, held: readonly Hung[]) => held.flatMap((h) => { let best = 9, at = 0; for (let s = 0; s <= t.length; s += 1) { const p = t.pose(s), d = Math.hypot(p.x - h.x, p.z - h.z); if (d < best) { best = d; at = s; } } return best < 5 ? [at] : []; }).sort((p, q) => p - q);
export function railPieces(world: World, terrain: Terrain): Piece[] {
  const squares = new Map<string, { x: number; z: number; low: THREE.BufferGeometry[]; high: THREE.BufferGeometry[]; wires: THREE.BufferGeometry[] }>();
  const square = (x: number, z: number) => { const i = Math.floor(x / SIZE), j = Math.floor(z / SIZE), k = `${i},${j}`; let l = squares.get(k); if (!l) squares.set(k, (l = { x: (i + 0.5) * SIZE, z: (j + 0.5) * SIZE, low: [], high: [], wires: [] })); return l; };
  const held = overhead(world, terrain);
  for (const [nth, t] of tracksOf(world, terrain).entries()) {
    for (let a = 0; a < t.length - 0.5; a += 20) {
      const b = Math.min(t.length, a + 20), n = Math.max(2, Math.ceil(b - a)), m = t.pose((a + b) / 2), l = square(m.x, m.z); if (!t.dry(a, b) || !terrain.holds(m.x, m.z)) continue;
      const at = Array.from({ length: n + 1 }, (_, k) => t.pose(a + ((b - a) * k) / n)), strip = (o: number, w: number, up: number) => band(at, o - w / 2, o + w / 2, () => up, () => up);
      for (const side of [-1, 1]) {
        l.low.push(drawn(strip(side * (GAUGE / 2 + 0.028), 0.056, 0.013), STEEL), drawn(strip(side * (GAUGE / 2 - 0.022), 0.044, 0.011), GROOVE));
        // Where the ground lies lower than the rail, its side is seen down to the ground.
        const o = side * (GAUGE / 2 + 0.056), i = side * (GAUGE / 2 - 0.044), low = (e: number) => (p: Pose) => Math.min(0, floor(terrain, p.x - p.dz * e, p.z + p.dx * e) - p.y - (p.lean ?? 0) * e) - 0.03;
        if (at.some((p) => low(o)(p) < -0.045 || low(i)(p) < -0.045)) for (const [e, f] of [[o, side], [i, -side]]) l.low.push(drawn(f > 0 ? band(at, e, e, () => 0.013, low(e)) : band(at, e, e, low(e), () => 0.013), BED));
      }
    }
    // The wire runs a little from side to side, so that it wears the trams' collectors evenly.
    const fixed = world.rails![nth].h ?? heldAt(t, held);
    const ends = [0, ...fixed, t.length];
    for (let i = 1; i < ends.length; i++) {
      const a = ends[i - 1], b = ends[i], n = Math.max(1, Math.round((b - a) / 4)); if (b - a < 0.5 || !t.dry(a, b)) continue; { const m = t.pose((a + b) / 2); if (!terrain.holds(m.x, m.z)) continue; }
      // Between two holds it runs straight, as a tight wire does.
      const p0 = t.pose(a), p1 = t.pose(b), zig = 0.18 * (i % 2 ? 1 : -1), from = [p0.x - p0.dz * zig, p0.z + p0.dx * zig], to = [p1.x + p1.dz * zig, p1.z - p1.dx * zig];
      const pts = Array.from({ length: n + 1 }, (_, k) => { const f = k / n, p = t.pose(a + (b - a) * f), o = Math.max(-ASIDE, Math.min(ASIDE, (from[0] + (to[0] - from[0]) * f - p.x) * -p.dz + (from[1] + (to[1] - from[1]) * f - p.z) * p.dx)); return [p.x - p.dz * o, p.y + WIRE - Math.min(0.12, (b - a) * 0.004) * 4 * f * (1 - f), p.z + p.dx * o]; }), m = t.pose((a + b) / 2);
      square(m.x, m.z).wires.push(wire(pts, 0.008, COPPER));
    }
  }
  for (const h of held) {
    const l = square(h.x, h.z), sx = Math.sin(h.a), sz = Math.cos(h.a);
    for (const [ex, ey, ez] of h.ends) l.wires.push(wire([[h.x, h.y, h.z], [(h.x + ex) / 2, (h.y + ey) / 2 - 0.1, (h.z + ez) / 2], [ex, ey, ez]], 0.007, COPPER));
    // Hangers from the span down to each wire.
    for (const t of tracksOf(world, terrain)) { let best = 5, o = 0; for (let s = 0; s <= t.length; s += 0.5) { const p = t.pose(s), on = (p.x - h.x) * sx + (p.z - h.z) * sz, d = Math.abs((p.x - h.x) * sz - (p.z - h.z) * sx); if (Math.abs(on) < 5 && d < best) { best = d; o = on; } } if (best < 0.6) l.wires.push(wire([[h.x + sx * o, h.y - 0.01, h.z + sz * o], [h.x + sx * o, h.y - 0.54, h.z + sz * o]], 0.012, COPPER)); }
    for (const [x, z] of h.poles) { const at = terrain.deck(x, z) ?? terrain.ground(x, z), eye = h.ends.find((e) => e[0] === x && e[2] === z)![1] - at; l.high.push(turned([[0, -0.4], [0.13, -0.4], [0.13, 0.9], [0.1, 0.95], [0.075, eye + 0.25], [0, eye + 0.3]], POST, x, z, 10).translate(0, at, 0)); }
  }
  return [...squares.values()].flatMap((q) => ([[q.low, 260, false], [q.high, 420, false], [q.wires, 420, true]] as const).flatMap(([l, range, thin]) => (l.length ? [{ x: q.x, z: q.z, geometry: join([...l]).translate(-q.x, 0, -q.z), range, thin }] : [])));
}
