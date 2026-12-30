// Outdoor steps mapped as lines (tools/map/steps.py): `layOut` fits flights and landings to the slope of the ground, `drawSteps` draws them. Those modelled by hand are in `world.stairs`.
import { box, type Mesher } from './buildings';
import type { Stairs, World } from './data';
import { C, STEEL, type P2 } from './shapes';
import { STYLE, TEXTURE } from './styles';

type Rail = [number, number, number];
export type Laid = Stairs & { m: 'wood' | 'stone' | 'concrete'; /** With a rail. */ r: boolean; /** Pieces of its rails: metres from the middle, from and to along the flight. Worked out when first asked, as the workers never do. */ rails: () => Rail[]; /** How far below the treads the ground may lie. */ deep: number };
/** Metres a tread may lie off the slope as surveyed, the least slope that needs steps, the least rise worth a flight, and the usual height of a step. */
const OFF = 0.11, FLAT_ = 0.09, LEAST = 0.26, RISE = 0.155, RUN = 0.29;
/** Steps that the map counts but the survey has smoothed away: metres the flight may reach past each end of its line to find its rise, and the least slope it then needs. */
const REACH = 1.5, SMOOTHED = 0.07;

/** `housed` tells whether a point is in a house: flights end at its wall, and without it none reaches past the ends of its line. `edges` are the ways that no rail may cross. */
export function layOut(steps: NonNullable<World['steps']>, y: (x: number, z: number) => number, housed?: (x: number, z: number) => boolean, edges: World['edges'] = []): Laid[] {
  const out: Laid[] = [];
  // Ways by the square of 32 m their points and the middles between them lie in.
  let known: Map<number, Set<World['edges'][number]>> | undefined; const square = (x: number, z: number) => Math.floor(x / 32) * 4096 + Math.floor(z / 32), ways = () => {
    if (known) return known; known = new Map();
    for (const e of edges) if (e.d == null && !e.t) for (let i = 1; i < e.p.length; i++) { const [a, b] = [e.p[i - 1], e.p[i]], k = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / 24) || 1; for (let q = 0; q <= k; q++) { const c = square(a[0] + ((b[0] - a[0]) * q) / k, a[1] + ((b[1] - a[1]) * q) / k), l = known.get(c); if (l) l.add(e); else known.set(c, new Set([e])); } }
    return known;
  };
  const near = (f: Stairs) => { const l = new Set<World['edges'][number]>(), r = f.w / 2 + 3; for (let x = Math.floor((Math.min(f.a[0], f.b[0]) - r) / 32); x <= Math.floor((Math.max(f.a[0], f.b[0]) + r) / 32); x++) for (let z = Math.floor((Math.min(f.a[1], f.b[1]) - r) / 32); z <= Math.floor((Math.max(f.a[1], f.b[1]) + r) / 32); z++) for (const e of ways().get(x * 4096 + z) ?? []) l.add(e); return [...l]; };
  const later = (f: () => Laid) => { let l: Rail[] | undefined; return () => (l ??= f().r ? railsOf(f(), near(f()), out) : []); };
  for (const { p: mapped, w, m, n, r } of steps) {
    const p = housed ? outside(mapped, housed) : mapped; if (p.length < 2) continue;
    // Heights along the middle; the highest across the width, so that no ground shows on the treads.
    const s: { x: number; z: number; y: number; bend: boolean; sharp?: boolean }[] = [], turns = (i: number) => { const a = p[i - 1], b = p[i], c = p[i + 1]; if (!a || !c) return 9; const d = Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
    p.forEach((a, i) => {
      const b = p[i + 1] ?? a, c = p[i + 1] ? a : p[i - 1], e = p[i + 1] ?? a, l = Math.hypot(e[0] - c[0], e[1] - c[1]) || 1, ox = (-(e[1] - c[1]) / l) * w * 0.35, oz = ((e[0] - c[0]) / l) * w * 0.35, k = p[i + 1] ? Math.max(1, Math.round(l / 0.4)) : 1;
      for (let q = 0; q < k; q++) { const x = a[0] + ((b[0] - a[0]) * q) / k, z = a[1] + ((b[1] - a[1]) * q) / k; s.push({ x, z, y: Math.max(y(x, z), y(x + ox, z + oz) - 0.05, y(x - ox, z - oz) - 0.05), bend: q === 0, sharp: q === 0 && turns(i) > 0.6 }); }
    });
    const pieces: [number, number][] = [], split = (i: number, j: number) => {
      let far = 0, at = -1; const l = Math.hypot(s[j].x - s[i].x, s[j].z - s[i].z) || 1;
      for (let k = i + 1; k < j; k++) { const t = Math.hypot(s[k].x - s[i].x, s[k].z - s[i].z) / l, d = Math.abs(s[k].y - s[i].y - (s[j].y - s[i].y) * t); if (d > far) { far = d; at = k; } }
      if (far > OFF && j - i > 3) { at = Math.max(i + 2, Math.min(j - 2, at)); split(i, at); split(at, j); } else pieces.push([i, j]);
    };
    const bends = s.flatMap((q, i) => (q.bend ? [i] : [])); for (let i = 1; i < bends.length; i++) split(bends[i - 1], bends[i]);
    // The survey jumps at a wall, where real steps reach out from its foot: take what the flight needs from the lower side, beyond the end of the line if it must be.
    for (let k = 0; k < pieces.length; k++) {
      const [i, j] = pieces[k], down = s[j].y < s[i].y, hi = down ? i : j, h = Math.abs(s[j].y - s[i].y), step = down ? 1 : -1, far = (q: number) => Math.hypot(s[q].x - s[hi].x, s[q].z - s[hi].z);
      let lo = down ? j : i; if (h < 0.3 || h / (far(lo) || 1) < 0.7) continue;
      const need = (h / RISE) * RUN; while (far(lo) < need && s[lo + step] && !s[lo].sharp) lo += step;
      if (far(lo) < need && !s[lo + step]) { const a = s[hi], b = s[lo], l = far(lo) || 1, x = a.x + ((b.x - a.x) / l) * need, z = a.z + ((b.z - a.z) / l) * need; if (down) s.push({ x, z, y: y(x, z), bend: true }); else { s.unshift({ x, z, y: y(x, z), bend: true }); for (const q of pieces) { q[0]++; q[1]++; } } lo = down ? s.length - 1 : 0; }
      if (down) { pieces[k][1] = lo; while (pieces[k + 1] && pieces[k + 1][1] <= lo) pieces.splice(k + 1, 1); if (pieces[k + 1]) pieces[k + 1][0] = lo; }
      else { pieces[k][0] = lo; while (k && pieces[k - 1][0] >= lo) { pieces.splice(k - 1, 1); k--; } if (k) pieces[k - 1][1] = lo; }
    }
    const rises = pieces.map(([i, j]) => { const up = Math.abs(s[j].y - s[i].y), l = Math.hypot(s[j].x - s[i].x, s[j].z - s[i].z); return up / l < FLAT_ || up < 0.1 ? 0 : up; }), total = rises.reduce((a, b) => a + b, 0);
    if (total < LEAST) { const f = n && n > 1 ? smoothed(p, w, y, housed) : undefined; const at = out.length; if (f) out.push({ ...f, w, m, r: !!r, rails: later(() => out[at]) }); continue; }
    const each = n && total / n > 0.09 && total / n < 0.23 ? total / n : RISE;
    pieces.forEach(([i, j], k) => {
      if (!rises[k]) return;
      let [a, b] = [s[i], s[j]]; if (b.y < a.y) [a, b] = [b, a];
      // The blocks go down to the lowest ground beneath, which beside a wall is that at the edge.
      const high = rises[k] + 0.05, run = Math.hypot(b.x - a.x, b.z - a.z) || 1, ex = (-(b.z - a.z) / run) * w * 0.48, ez = ((b.x - a.x) / run) * w * 0.48; let deep = 0;
      for (let q = Math.min(i, j); q <= Math.max(i, j); q++) { const c = s[q], t = Math.hypot(c.x - a.x, c.z - a.z) / run; deep = Math.max(deep, a.y + (b.y - a.y) * t - Math.min(c.y, y(c.x + ex, c.z + ez), y(c.x - ex, c.z - ez))); }
      // Up to where no ground shows on the treads, whose tops lie half a step above the slope on average.
      let over = 0; for (let q = Math.min(i, j) + 1; q < Math.max(i, j); q++) { const c = s[q], t = Math.hypot(c.x - a.x, c.z - a.z) / (Math.hypot(b.x - a.x, b.z - a.z) || 1); over = Math.max(over, c.y - a.y - (b.y - a.y) * t); } over = Math.min(0.09, over);
      const at = out.length; out.push({ a: [a.x, a.z, a.y - 0.02 + over], b: [b.x, b.z, b.y + 0.03 + over * 0.7], w, n: Math.max(1, Math.round(high / each), Math.ceil(high / 0.21)), m, r: !!r || total > 1.3, rails: later(() => out[at]), deep });
    });
  }
  return out;
}

/** The line without its ends that lie in a house; all of it where it runs through one from end to end. */
function outside(p: P2[], housed: (x: number, z: number) => boolean): P2[] {
  const cut = (q: P2[]): P2[] => {
    if (!housed(...q[0])) return q;
    for (let i = 1; i < q.length; i++) { const [a, b] = [q[i - 1], q[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(l / 0.25)); for (let j = 1; j <= k; j++) { const c: P2 = [a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]; if (!housed(...c)) return j < k ? [c, ...q.slice(i)] : q.slice(i); } }
    return q;
  };
  return cut(cut(p).slice().reverse()).slice().reverse();
}

/** Is a point in the room of someone on a flight, or stepping on or off it? Its own rails and those of a flight in the same line stand outside. */
export function treads({ a, b, w }: Stairs, x: number, z: number): boolean {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, s = (x - a[0]) * ux + (z - a[1]) * uz;
  return s > -0.9 && s < l + 0.9 && Math.abs((z - a[1]) * ux - (x - a[0]) * uz) < w / 2 - 0.2;
}
/** The rails of a flight, open where a way or another flight crosses it. A way that only ends at the foot or the top does not count. */
function railsOf(own: Stairs, edges: World['edges'], flights: Stairs[]): Rail[] {
  const { a, b, w } = own, others = flights.filter((f) => f !== own && Math.min(Math.hypot(f.a[0] - a[0], f.a[1] - a[1]), Math.hypot(f.b[0] - b[0], f.b[1] - b[1]), Math.hypot(f.a[0] - b[0], f.a[1] - b[1]), Math.hypot(f.b[0] - a[0], f.b[1] - a[1])) < 30);
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, n = Math.max(1, Math.round(l / 0.1)), out: Rail[] = [];
  for (const o of sidesOf(w)) {
    const crossed = (s: number) => { const x = a[0] + ux * s - uz * o, z = a[1] + uz * s + ux * o; return others.some((f) => treads(f, x, z)) || edges.some((e) => e.p.some((q, i) => { const c = e.p[i + 1]; if (!c) return false; const dx = c[0] - q[0], dz = c[1] - q[1], d = dx * dx + dz * dz, t = d ? ((x - q[0]) * dx + (z - q[1]) * dz) / d : -1; return t >= 0 && t <= 1 && Math.hypot(x - q[0] - dx * t, z - q[1] - dz * t) < Math.min(e.w * 0.28, 2) + 0.45; })); };
    let from = -1; for (let k = 0; k <= n + 1; k++) { const open = k > n || crossed((l * k) / n); if (!open && from < 0) from = k; if (open && from >= 0) { if (((k - 1 - from) * l) / n > 0.6) out.push([o, (l * from) / n, (l * (k - 1)) / n]); from = -1; } }
  }
  return out;
}

/** One flight on a slope the survey shows too smooth for steps: only as far as the ground rises by itself, so that it never stands clear of it. */
function smoothed(p: P2[], w: number, y: (x: number, z: number) => number, housed?: (x: number, z: number) => boolean): Pick<Laid, 'a' | 'b' | 'n' | 'deep'> | undefined {
  const [p0, p1] = [p[0], p[p.length - 1]], l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]); if (l < 0.6 || l > 9 || p.some((q) => Math.abs((q[0] - p0[0]) * (p1[1] - p0[1]) - (q[1] - p0[1]) * (p1[0] - p0[0])) / l > 0.4)) return;
  const turn = y(...p1) < y(...p0), [a, b] = turn ? [p1, p0] : [p0, p1], ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, at = (s: number, o = 0) => y(a[0] + ux * s - uz * o, a[1] + uz * s + ux * o), low = (s: number) => Math.max(at(s), at(s, w * 0.35) - 0.05, at(s, -w * 0.35) - 0.05);
  for (let e = 0; e <= (housed ? REACH : 0) + 0.01; e += 0.25) {
    if (e && [-e, l + e].some((s) => [0, w / 2, -w / 2].some((o) => housed!(a[0] + ux * s - uz * o, a[1] + uz * s + ux * o)))) return;
    const [s0, s1] = [-e, l + e], [y0, y1] = [low(s0), low(s1)], rise = y1 - y0, long = s1 - s0; if (rise < LEAST || rise / long < SMOOTHED) continue;
    let deep = 0, over = 0; for (let s = s0; s <= s1; s += 0.3) for (const o of [0, w * 0.45, -w * 0.45]) { const d = y0 + (rise * (s - s0)) / long - at(s, o); deep = Math.max(deep, d); over = Math.max(over, -d); }
    if (deep > 0.2 || over > 0.2) return;
    const up = Math.min(0.09, over); return { a: [a[0] + ux * s0, a[1] + uz * s0, y0 - 0.02 + up], b: [a[0] + ux * s1, a[1] + uz * s1, y1 + 0.03 + up * 0.7], n: Math.max(2, Math.round(rise / RISE)), deep };
  }
}

const COLOUR = { stone: ['#8d8a84', '#97948d', '#85837f'].map(C), concrete: ['#a09d95', '#a6a39b', '#9a978f'].map(C), wood: ['#85765f', '#7a6c57', '#8f8069'].map(C) };

/** Each flight in the piece of the town that `at` gives for its place. */
export function drawSteps(flights: Laid[], at: (p: P2) => Mesher, mine: (f: Laid) => boolean = () => true) {
  flights.forEach((flight, f) => { if (!mine(flight)) return; const { a, b, w, n, m, rails, deep } = flight;
    const g = at([a[0], a[1]]), to = g.fine ?? g, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, rise = (b[2] - a[2]) / n, run = l / n;
    for (let i = 0; i < n; i++) {
      const y = a[2] + rise * (i + 1), t = (i + 0.5) * run, c = COLOUR[m][(i * 7 + f) % 3], x = a[0] + ux * t, z = a[1] + uz * t;
      if (m === 'wood') { for (const s of [-0.25, 0.25]) box(to, x + ux * run * s, z + uz * run * s, ux, uz, Math.min(0.15, run * 0.235), w / 2, y - 0.045, y, c, 0.3, STYLE.timber); continue; }
      // Each step is a block of its full height, or a flight looks like loose planks; long blocks of stone have joints, with the body showing dark in them.
      const blocks = m === 'stone' ? Math.max(1, Math.round(w / 1.4)) : 1;
      box(to, x + ux * 0.02, z + uz * 0.02, ux, uz, run / 2, w / 2 - 0.012, y - Math.max(0.45, rise + 0.25) - deep, y - 0.012, c.clone().multiplyScalar(0.7), 0.2, STYLE.plain);
      for (let q = 0; q < blocks; q++) { const o = ((q + 0.5) / blocks - 0.5) * w; box(to, x - uz * o + ux * 0.004, z + ux * o + uz * 0.004, ux, uz, run / 2 + 0.012, w / blocks / 2 - 0.003, y - Math.max(0.45, rise + 0.25) - deep, y, c.clone().multiplyScalar(0.95 + 0.1 * Math.abs(Math.sin(q * 3.1 + i * 1.7))), 0.2, STYLE.plain); }
    }
    if (m === 'wood') for (const o of [-w / 2 + 0.12, w / 2 - 0.12]) bar(to, [a[0] - uz * o, a[2] + rise - 0.13, a[1] + ux * o], [b[0] - uz * o, b[2] - 0.13, b[1] + ux * o], 0.04, 0.08, COLOUR.wood[1], STYLE.timber);
    for (const [o, s0, s1] of rails()) {
      const p = (s: number, y: number) => [a[0] + ux * s - uz * o, a[2] + rise * 0.5 + ((b[2] - a[2]) * s) / l + y, a[1] + uz * s + ux * o], posts = Math.max(1, Math.round((s1 - s0) / 1.8));
      bar(to, p(s0, 0.92), p(s1, 0.92), 0.021, 0.021, STEEL, STYLE.metal);
      for (let k = 0; k <= posts; k++) { const q = p(s0 + ((s1 - s0) * k) / posts, 0); box(to, q[0], q[2], ux, uz, 0.018, 0.018, q[1] - 0.25, q[1] + 0.92, STEEL, 0.2, STYLE.metal); }
    }
  });
}
/** Where the rails run, metres from the middle: on one side, on wide steps on both. */
const sidesOf = (w: number) => (w > 2.6 ? [-w / 2 + 0.07, w / 2 - 0.07] : [w / 2 - 0.07]);
/** Rails stop people. */
export const railLines = (flights: Laid[]): P2[][] => flights.flatMap(({ a, b, rails }) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l; return rails().map(([o, s0, s1]): P2[] => [s0, s1].map((s): P2 => [a[0] + ux * s - uz * o, a[1] + uz * s + ux * o])); });

/** A bar with four sides between two points at any slope: half its thickness across and upright. */
function bar(m: Mesher, a: number[], b: number[], across: number, up: number, c: ReturnType<typeof C>, style: number) {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, ox = (-(b[2] - a[2]) / l) * across, oz = ((b[0] - a[0]) / l) * across, at = (p: number[], s: number, h: number) => [p[0] + ox * s, p[1] + up * h, p[2] + oz * s], s = [style, TEXTURE.plaster, 0.3];
  for (const [s0, h0, s1, h1] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) m.face([at(a, s0, h0), at(b, s0, h0), at(b, s1, h1), at(a, s1, h1)], c, s, false);
}
