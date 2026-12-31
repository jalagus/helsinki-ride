// Garden and retaining walls of natural stone, laid stone by stone: squared granite in courses, rubble set in mortar, or dry-stone. Tops are level and step down a slope by
// whole courses, ends are upright, and most walls carry a coping. Which kind it is hangs on where the wall stands; walls and gate posts close to each other share it.
// Near the viewer every stone has a broken face of its own; further off the same stones are flat, and beyond that only the wall behind them is drawn.
import type { Parts } from '../parts';
import * as THREE from 'three';
import type { Scene, Site } from '../../areas/area';
import { isGate, leaves, POST } from '../barriers';
import type { World } from '../data';
import type { P2 } from '../shapes';
import type { Terrain } from '../terrain';
import { mirrored } from '../waterMirror';

export type Kind = 'courses' | 'rubble' | 'dry';
const FIELDSTONE = 18, CELL = 24, FAR = 260;
/** What the third number of `aBed` says to the shader: a stone, mortar, or the dark between stones laid dry. */
const STONE = 64, MORTAR = 90, GAP = 115;
/** Sizes of rubble in units of 10 cm, and how much a stone sticks out, how wide its joints are and how far its corners are off. */
const SIZES = [[6, 4], [5, 3], [4, 3], [7, 3], [3, 2], [5, 2], [4, 2], [3, 3], [2, 2], [4, 2], [3, 2], [8, 4], [2, 1], [3, 1]];
const LOOK = { courses: { joint: 0.009, off: 0.008, out: 0.026, lean: 0.10, half: 0.20 }, rubble: { joint: 0.013, off: 0.034, out: 0.030, lean: 0.16, half: 0.22 }, dry: { joint: 0.012, off: 0.040, out: 0.030, lean: 0.24, half: 0.27 } };

const dice = (seed: number) => { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** One wall: its line, how far it reaches to the right and to the left of it, and its height above the ground. `holds` is the side (1 or -1) that is held up, if any. */
export interface Wall { line: P2[]; reach: [number, number]; height: number; kind: Kind; seed: number; holds?: 1 | -1; pier?: boolean }

/** A place on a face: metres along it, height, and how far out. */
type At = (u: number, y: number, d: number) => number[];
interface Stone { at: At; p: P2[]; tone: number; light: number; kind: Kind; seed: number }

/** Levels of a stepped top: for each sample the number of the line it reaches, counted from the top. `need` is what each sample has to clear, `lines` go downwards. */
export function steps(need: number[], along: number[], lines: number[], least: number): number[] {
  const n = need.length, l = need.map((y) => { let k = 0; while (k + 1 < lines.length && lines[k + 1] >= y - 0.02) k++; return k; });
  for (let tries = 0; tries < 4 * n; tries++) {
    let worst: [number, number] | null = null, short = least;
    for (let a = 0; a < n;) { let b = a; while (b + 1 < n && l[b + 1] === l[a]) b++; const from = a ? (along[a - 1] + along[a]) / 2 : along[0], to = b + 1 < n ? (along[b] + along[b + 1]) / 2 : along[n - 1]; if (to - from < short - 1e-6 && !(a === 0 && b === n - 1)) { short = to - from; worst = [a, b]; } a = b + 1; }
    if (!worst) break;
    // A short step is taken up to its neighbour; the highest one grows sideways instead.
    const [a, b] = worst, beside = [a ? l[a - 1] : -1, b + 1 < n ? l[b + 1] : -1].filter((k) => k >= 0), over = beside.filter((k) => k < l[a]);
    if (over.length) l.fill(Math.max(...over), a, b + 1); else { if (a) l[a - 1] = l[a]; if (b + 1 < n) l[b + 1] = l[a]; }
  }
  return l;
}

/** Triangles with the numbers the ground shader wants. */
class Heap {
  pos: number[] = []; nor: number[] = []; bed: number[] = [];
  tri(a: number[], b: number[], c: number[], n: number[], bed: number[]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    if ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0) [b, c] = [c, b];
    this.pos.push(...a, ...b, ...c); for (let k = 0; k < 3; k++) { this.nor.push(n[0] * 127, n[1] * 127, n[2] * 127); this.bed.push(...bed); }
  }
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], bed: number[]) { this.tri(a, b, c, n, bed); this.tri(a, c, d, n, bed); }
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.nor), 3, true));
    g.setAttribute('aClass', new THREE.BufferAttribute(new Uint8Array(n).fill(FIELDSTONE), 1)); g.setAttribute('aBed', new THREE.BufferAttribute(Uint8Array.from(this.bed), 3, true)); g.computeBoundingSphere(); return g;
  }
}
const normalOf = (a: number[], b: number[], c: number[]) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; return n.map((q) => q / l); };
const mixed = (a: number[], b: number[], t: number) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < 0 ? -1 : 1, n = a.map((v, k) => v * s * (1 - t) + b[k] * t), l = Math.hypot(...n) || 1; return n.map((v) => v / l); };

/** Everything that belongs to one square of the map. */
export class Square { body = new Heap(); flat = new Heap(); stones: Stone[] = []; }
const squareAt = (all: Map<string, Square>, [x, , z]: number[]) => { const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`; let s = all.get(k); if (!s) all.set(k, (s = new Square())); return s; };

/** The face of a stone as it is seen: leaning its own way, over the joint. */
function face(s: Stone) {
  const r = dice(s.seed), look = LOOK[s.kind], mid: P2 = [s.p.reduce((v, q) => v + q[0], 0) / s.p.length, s.p.reduce((v, q) => v + q[1], 0) / s.p.length], lean = [look.lean * (r() - 0.5), look.lean * 1.3 * (r() - 0.5)], out = look.out * (0.6 + 0.8 * r());
  return { r, mid, d: (u: number, y: number) => Math.max(0.006, out + lean[0] * (u - mid[0]) + lean[1] * (y - mid[1])) };
}
function flat(h: Heap, s: Stone) {
  const { mid, d } = face(s), v = s.p.map(([u, y]) => s.at(u, y, d(u, y))), bed = [s.tone, s.light, STONE], front = mixed(normalOf(v[0], v[1], v[2]), s.at(mid[0], mid[1], 1).map((q, k) => q - s.at(mid[0], mid[1], 0)[k]), 0.3);
  for (let k = 2; k < v.length; k++) h.tri(v[0], v[k - 1], v[k], front, bed);
}
/** Split and dressed with a hammer: worn edges round an uneven face. */
export function rough(h: Heap, s: Stone) {
  const { r, mid, d } = face(s), look = LOOK[s.kind], bed = [s.tone, s.light, STONE], o = s.at(mid[0], mid[1], 0), front = s.at(mid[0], mid[1], 1).map((q, k) => q - o[k]);
  const reach = Math.min(...s.p.map((q, k) => { const n = s.p[(k + 1) % s.p.length], l = Math.hypot(n[0] - q[0], n[1] - q[1]) || 1; return Math.abs((n[0] - q[0]) * (mid[1] - q[1]) - (n[1] - q[1]) * (mid[0] - q[0])) / l; })), worn = Math.min(0.32, (s.kind === 'courses' ? 0.014 : 0.024) / Math.max(0.03, reach));
  const back = s.p.map(([u, y]) => s.at(u, y, s.kind === 'dry' ? -0.09 : -0.02)), rim = s.p.map(([u, y]) => { const a = u + (mid[0] - u) * worn, b = y + (mid[1] - y) * worn; return s.at(a, b, d(a, b) + 0.010 * (r() - 0.5)); });
  const edge = s.p.map(([u, y]) => s.at(u, y, Math.max(0.001, d(u, y) - (s.kind === 'courses' ? 0.010 : 0.018) - 0.008 * r()))), peak = s.at(mid[0] + reach * 0.7 * (r() - 0.5), mid[1] + reach * 0.7 * (r() - 0.5), d(...mid) + look.out * 0.35 * (r() - 0.25));
  s.p.forEach((_, i) => {
    const j = (i + 1) % s.p.length, side = normalOf(back[i], back[j], edge[j]), away = (n: number[]) => { const m = edge[i].map((q, k) => (q + edge[j][k]) / 2 - (o[k] + front[k] * d(...mid))); return n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0 ? n.map((q) => -q) : n; };
    h.quad(back[i], back[j], edge[j], edge[i], away(side), bed); h.quad(edge[i], edge[j], rim[j], rim[i], mixed(normalOf(edge[i], edge[j], rim[j]), front, 0.35), bed); h.tri(rim[i], rim[j], peak, mixed(normalOf(rim[i], rim[j], peak), front, 0.35), bed);
  });
}

/** Lay one wall. */
export function lay(all: Map<string, Square>, w: Wall, t: Terrain) {
  const line = w.line.filter((p, i, l) => !i || Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) > 0.06); if (line.length < 2) return;
  const r = dice(w.seed), { kind } = w, look = LOOK[kind], n = line.length, s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const len = s[n - 1], dir = line.slice(1).map((p, i): P2 => [(p[0] - line[i][0]) / (s[i + 1] - s[i]), (p[1] - line[i][1]) / (s[i + 1] - s[i])]);
  // To the left of the way the line runs, longer at bends so that both sides stay parallel.
  const left = line.map((_, i): P2 => { const a = dir[Math.max(0, i - 1)], b = dir[Math.min(n - 2, i)], k = Math.max(0.4, 1 + a[0] * b[0] + a[1] * b[1]); return [-(a[1] + b[1]) / k, (a[0] + b[0]) / k]; });
  const corner = line.map((_, i) => i > 0 && i < n - 1 && dir[i - 1][0] * dir[i][0] + dir[i - 1][1] * dir[i][1] < 0.93), breaks = [0, ...s.filter((_, i) => corner[i]), len];
  const segment = (u: number) => { let i = 1; while (i < n - 1 && s[i] < u) i++; return i - 1; };
  const place = (u: number, o: number, near = segment(u)): P2 => { const i = near, l = s[i + 1] - s[i], k = (u - s[i]) / l, c = Math.max(0, Math.min(1, k)), m = [left[i][0] + (left[i + 1][0] - left[i][0]) * c, left[i][1] + (left[i + 1][1] - left[i][1]) * c]; return [line[i][0] + dir[i][0] * l * k + m[0] * o, line[i][1] + dir[i][1] * l * k + m[1] * o]; };
  const [right, over_] = w.reach, sideAt = (g: number) => (g > 0 ? over_ : -right);
  // The ground on both sides, and what the top has to clear.
  const many = Math.max(2, Math.ceil(len / 0.5)), along = Array.from({ length: many + 1 }, (_, i) => (len * i) / many), high: number[] = [], foot: [number, number][] = [];
  for (const u of along) {
    const g = (o: number) => t.ground(...place(u, o)), b = [g(-right - 0.1), g(over_ + 0.1)] as [number, number], c = [g(-right - 0.4), g(over_ + 0.4)]; foot.push(b);
    if (w.holds) { const h = w.holds > 0 ? 1 : 0; high.push(Math.max(b[h], c[h]) + 0.10); } else { const top = Math.max(...b, ...c), low = Math.min(...b, ...c); high.push(Math.max(low + w.height, top + Math.min(w.height, 0.35 + 0.35 * w.height))); }
  }
  const need = high.map((_, i) => Math.max(...high.slice(Math.max(0, i - 1), i + 2))), most = Math.max(...need), least = Math.min(...foot.flat()) - 0.35;
  const rows: number[] = [most]; while (rows[rows.length - 1] > least) rows.push(rows[rows.length - 1] - (kind === 'courses' ? [0.20, 0.25, 0.30, 0.24][Math.floor(r() * 4)] : 0.2));
  const level = steps(need, along, rows, Math.min(len, w.pier ? len : kind === 'courses' ? 2.6 : 2.1)), spans: { a: number; b: number; k: number }[] = [];
  for (let i = 0; i <= many; i++) { const a = i ? (along[i - 1] + along[i]) / 2 : 0, b = i < many ? (along[i] + along[i + 1]) / 2 : len, was = spans[spans.length - 1]; if (was && was.k === level[i]) was.b = b; else spans.push({ a, b, k: level[i] }); }
  const lineAt = (u: number) => spans.find((q) => u <= q.b)?.k ?? spans[spans.length - 1].k, groundAt = (u: number, g: number) => { const f = Math.max(0, Math.min(many - 1e-6, (u / len) * many)), i = Math.floor(f), k = g > 0 ? 1 : 0; return foot[i][k] + (foot[i + 1][k] - foot[i][k]) * (f - i); };
  // Its stones come from one quarry where they are squared, and from the fields around otherwise.
  const quarry = [0, 0, 1, 2, 5, 3][Math.floor(r() * 6)], tone = () => Math.round(((kind === 'courses' ? (r() < 0.86 ? quarry : (quarry + 1) % 5) : [0, 0, 0, 1, 1, 2, 3, 3, 4, 5][Math.floor(r() * 10)]) + 0.5) * 40), bright = kind === 'courses' ? 0.22 : 0.42;
  const stone = (at: At, u0: number, u1: number, y0: number, y1: number, ground: number) => {
    const off = () => look.joint / 2 + look.off * r() * r(), low = Math.min(u1 - u0, y1 - y0); if (low < 0.05) return;
    const box: P2[] = [[u0 + off(), y0 + off()], [u1 - off(), y0 + off()], [u1 - off(), y1 - off()], [u0 + off(), y1 - off()]], p: P2[] = [];
    // Rubble has lost some of its corners.
    box.forEach((q, i) => { const a = box[(i + 3) % 4], b = box[(i + 1) % 4], cut = kind === 'courses' || r() > 0.55 ? 0 : 0.10 + 0.24 * r(); if (!cut) { p.push(q); return; } const c = (e: P2, k: number): P2 => { const l = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1, m = Math.min(k * l, 0.12); return [q[0] + ((e[0] - q[0]) * m) / l, q[1] + ((e[1] - q[1]) * m) / l]; }; p.push(c(a, cut), c(b, cut * (0.6 + 0.8 * r()))); });
    const mid = at((u0 + u1) / 2, (y0 + y1) / 2, 0), damp = 0.80 + 0.20 * Math.min(1, Math.max(0, (y0 + y1) / 2 - ground) / 0.45), q = squareAt(all, mid), one: Stone = { at, p, tone: tone(), light: Math.round(Math.max(20, Math.min(250, 128 * damp * (1 - bright / 2 + bright * r())))), kind, seed: Math.floor(r() * 2 ** 31) };
    q.stones.push(one); flat(q.flat, one);
  };
  /** Fills a part of a face from its top line down, between u0 and u1, with whatever this wall is made of. `top` gives the line it reaches at each place. */
  const fill = (at: At, u0: number, u1: number, top: (u: number) => number, ground: (u: number) => number) => {
    if (kind === 'courses') {
      let joints: number[] = [];
      for (let k = 0; k + 1 < rows.length; k++) {
        const now: number[] = [], y1 = rows[k], y0 = rows[k + 1];
        for (let a = u0; a < u1 - 0.02;) {
          if (top(a + 0.01) > k) { const next = spans.find((q) => q.a > a + 0.01 && q.k <= k); if (!next || top !== lineAt) break; a = next.a; if (a >= u1) break; }
          let end = u1; if (top === lineAt) for (const q of spans) if (q.a > a + 0.01 && q.k > k) { end = Math.min(end, q.a); break; }
          if (end - a <= 0.02) { a = end; continue; } // no stone is that short, and without this the row would never get any further
          while (a < end - 0.02) {
            let b = a; for (let tries = 0; tries < 5; tries++) { b = a + 0.30 + 0.55 * r(); if (!joints.some((j) => Math.abs(j - b) < 0.09)) break; } if (end - b < 0.24) b = end - a > 1.0 ? (a + end) / 2 : end;
            if (y1 > Math.min(ground(a), ground(b)) - 0.02) stone(at, a, b, y0, y1, (ground(a) + ground(b)) / 2); now.push(b); a = b;
          }
        }
        joints = now;
      }
      return;
    }
    const cols = Math.max(1, Math.round((u1 - u0) / 0.1)), unit = (u1 - u0) / cols, deep = (rows.length - 1) * 2, y = (k: number) => rows[0] - k * 0.1, taken = new Uint8Array(cols * deep);
    for (let i = 0; i < cols; i++) { const u = u0 + (i + 0.5) * unit, a = top(u) * 2, g = ground(u) - 0.02; for (let k = 0; k < deep; k++) if (k < a || y(k) < g) taken[k * cols + i] = 1; }
    const free = (i: number, k: number, a: number, b: number) => { if (i + a > cols || k + b > deep) return false; for (let q = k; q < k + b; q++) for (let p = i; p < i + a; p++) if (taken[q * cols + p]) return false; return true; };
    for (let k = 0; k < deep; k++) for (let i = 0; i < cols; i++) {
      if (taken[k * cols + i]) continue; let a = 1, b = 1;
      for (let tries = 0; tries < 7; tries++) { const [p, q] = SIZES[Math.floor(r() * SIZES.length)]; if (p * q > a * b && free(i, k, p, q)) { a = p; b = q; if (tries > 1) break; } }
      if (a === 1) { while (a < 4 && free(i, k, a + 1, 1)) a++; if (a < 3 && free(i, k, a, 2)) b = 2; }
      // No thin slivers next to a neighbour or at the end.
      if (a > 1 && !free(i, k, a + 2, b) && free(i, k, a + 1, b)) a++;
      for (let q = k; q < k + b; q++) taken.fill(1, q * cols + i, q * cols + i + a);
      const g = ground(u0 + (i + a / 2) * unit); stone(at, u0 + i * unit, u0 + (i + a) * unit, y(k + b), y(k), g);
    }
  };
  for (const g of [1, -1]) for (let i = 1; i < breaks.length; i++) {
    const a = breaks[i - 1], b = breaks[i], from = segment(a + 0.01), to = segment(b - 0.01), at: At = (u, y, d) => { const [x, z] = place(u, sideAt(g) + g * d, Math.max(from, Math.min(to, segment(u)))); return [x, y, z]; };
    fill(at, a, b, lineAt, (u) => groundAt(u, g));
  }
  // Ends and the risers of steps are faces too.
  const across = (u: number, way: number): At => (o, y, d) => { const [x, z] = place(u + way * d, o); return [x, y, z]; };
  const wide = right + over_;
  for (const [u, way] of [[0, -1], [len, 1]] as const) { const k = lineAt(u), g = Math.min(groundAt(u, 1), groundAt(u, -1)); fill(across(u, way), -right, over_, () => k, () => g); }
  for (let i = 1; i < spans.length; i++) { const p = spans[i - 1], q = spans[i], way = p.k < q.k ? 1 : -1, hi = Math.min(p.k, q.k), lo = Math.max(p.k, q.k), at = across(p.b, way); for (let k = hi; k < lo; k++) for (const [a, b] of wide > 0.5 ? [[-right, -right + wide * 0.55], [-right + wide * 0.55, over_]] : [[-right, over_]]) stone(at, a, b, rows[k + 1], rows[k], rows[k + 1] - 1); }

  // The wall behind the stones, set back by the depth of the joints.
  const back = kind === 'dry' ? 0.08 : 0.004, cuts = [...new Set([0, len, ...s, ...spans.flatMap((q) => [q.a, q.b])])].sort((a, b) => a - b).flatMap((u, i, l) => { const k = i ? Math.ceil((u - l[i - 1]) / 4) : 1; return Array.from({ length: k }, (_, q) => (i ? l[i - 1] + ((u - l[i - 1]) * (q + 1)) / k : u)); }), fillBed = [80, 128, kind === 'dry' ? GAP : MORTAR];
  const flush = (u: number) => (u < 1e-6 ? back : u > len - 1e-6 ? len - back : u);
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1], b = cuts[i]; if (b - a < 1e-4) continue; const mid = (a + b) / 2, k = segment(mid), top = rows[lineAt(mid)] - (kind === 'dry' ? 0.05 : 0.002), h = squareAt(all, [place(mid, 0)[0], 0, place(mid, 0)[1]]).body, c = (u: number, g: number, y: number) => { const [x, z] = place(flush(u), sideAt(g) - g * back, k); return [x, y, z]; };
    const low = (u: number) => Math.min(groundAt(u, 1), groundAt(u, -1)) - 0.35, m: P2 = [-dir[k][1], dir[k][0]];
    for (const g of [1, -1]) h.quad(c(a, g, low(a)), c(b, g, low(b)), c(b, g, top), c(a, g, top), [m[0] * g, 0, m[1] * g], fillBed);
    h.quad(c(a, 1, top), c(b, 1, top), c(b, -1, top), c(a, -1, top), [0, 1, 0], fillBed);
    for (const [u, way] of [[a, -1], [b, 1]] as const) { const beyond = u + way * 0.01, there = beyond < 0 || beyond > len ? low(u) : rows[lineAt(beyond)] - 0.05; if (there < top - 0.01) h.quad(c(u, 1, there), c(u, -1, there), c(u, -1, top), c(u, 1, top), [dir[k][0] * way, 0, dir[k][1] * way], fillBed); }
  }

  // The coping: sawn slabs on squared stone, broad rough ones on the others.
  for (const q of spans) for (let i = 1; i < breaks.length; i++) {
    const a = Math.max(q.a, breaks[i - 1]), b = Math.min(q.b, breaks[i]); if (b - a < 0.03) continue;
    const from = segment(a + 0.01), to = segment(b - 0.01), sawn = kind === 'courses', y = rows[q.k], end = (u: number) => (u < 1e-6 || u > len - 1e-6 || (Math.abs(u - q.a) < 1e-6 || Math.abs(u - q.b) < 1e-6) && lineAt(u + (u === q.a ? -0.01 : 0.01)) > q.k ? 0.03 : 0), lo = a - end(a), hi = b + end(b), size = w.pier ? 9 : sawn ? 1.2 : kind === 'dry' ? 0.55 : 0.8, count = Math.max(1, Math.round((hi - lo) / size));
    const at = (u: number, o: number, h: number) => { const [x, z] = place(u, o, Math.max(from, Math.min(to, segment(u)))); return [x, h, z]; }, joints = Array.from({ length: count + 1 }, (_, k) => lo + ((hi - lo) * k) / count + (k && k < count && !sawn ? (0.36 * size) * (r() - 0.5) : 0));
    for (let k = 1; k <= count; k++) {
      const j = sawn ? 0.004 : 0.010, u0 = joints[k - 1] + (k > 1 ? j : 0), u1 = joints[k] - (k < count ? j : 0), thick = sawn ? 0.09 : kind === 'dry' ? 0.12 : 0.08, w0 = () => (sawn ? 0.045 : 0.05 - (kind === 'dry' ? 0.08 : 0.05) * r()), up = () => (sawn ? 0 : (kind === 'dry' ? 0.045 : 0.024) * (r() - 0.5)), bed = [tone(), Math.round(118 * (0.9 + 0.2 * r())), STONE];
      const o = [-right - w0(), over_ + w0(), over_ + w0(), -right - w0()], us = [u0, u0, u1, u1], h = [0, 1, 2, 3].map(() => y + thick + up()), c = 0.012, top = [0, 1, 2, 3].map((e) => at(us[e] + (e < 2 ? c : -c), o[e] + (e === 1 || e === 2 ? -c : c), h[e])), rim = [0, 1, 2, 3].map((e) => at(us[e], o[e], h[e] - c)), under = [0, 1, 2, 3].map((e) => at(us[e], o[e], y - (kind === 'dry' ? 0.04 : 0.001)));
      const sq = squareAt(all, at((u0 + u1) / 2, 0, 0)).body, mid = at((u0 + u1) / 2, 0, y), upwards = mixed(normalOf(top[0], top[1], top[2]), [0, 1, 0], 0.4);
      sq.quad(top[0], top[1], top[2], top[3], upwards, bed);
      for (let e = 0; e < 4; e++) { const f = (e + 1) % 4, out = [(rim[e][0] + rim[f][0]) / 2 - mid[0], 0, (rim[e][2] + rim[f][2]) / 2 - mid[2]], n0 = normalOf(under[e], under[f], rim[f]), n1 = n0[0] * out[0] + n0[2] * out[2] < 0 ? n0.map((v) => -v) : n0; sq.quad(under[e], under[f], rim[f], rim[e], n1, bed); sq.quad(rim[e], rim[f], top[f], top[e], mixed(n1, [0, 1, 0], 0.5), bed); }
      sq.quad(under[0], under[1], under[2], under[3], [0, -1, 0], bed);
    }
  }
}

/** Lines of the retaining walls of stone that the map does not draw as walls, with the side that is held up. */
export function heldUp(t: Terrain): { line: P2[]; holds: 1 | -1; tall: number }[] {
  const HIGH = 0.35, E = 0.004, list = [...t.cuts.values()].filter((c) => c.stone && !c.mapped).map((c) => {
    const l = Math.hypot(c.bx - c.ax, c.bz - c.az) || 1, nx = -(c.bz - c.az) / l, nz = (c.bx - c.ax) / l, at = (u: number, s: number) => t.side(c.ax + (c.bx - c.ax) * u + nx * E * s, c.az + (c.bz - c.az) * u + nz * E * s, 0), d = (at(0.5, 1) - at(0.5, -1)); return { c, d };
  });
  const near = new Map<string, number[]>(), key = (x: number, z: number) => `${Math.round(x * 20)},${Math.round(z * 20)}`;
  list.forEach(({ c }, i) => { for (const [x, z] of [[c.ax, c.az], [c.bx, c.bz]]) { const k = key(x, z); near.set(k, [...(near.get(k) ?? []), i]); } });
  const find = (x: number, z: number, not: number) => { for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) for (const i of near.get(`${Math.round(x * 20) + p},${Math.round(z * 20) + q}`) ?? []) if (i !== not && !seen.has(i)) { const c = list[i].c; for (const e of [0, 1]) if (Math.hypot((e ? c.bx : c.ax) - x, (e ? c.bz : c.az) - z) < 0.03) return { i, e }; } return null; };
  const seen = new Set<number>(), out: { line: P2[]; holds: 1 | -1; tall: number }[] = [];
  list.forEach((_, start) => {
    if (seen.has(start)) return; seen.add(start);
    interface Link { a: P2; b: P2; d: number } const ends = (i: number, turned: boolean): Link => { const { c, d } = list[i]; return turned ? { a: [c.bx, c.bz], b: [c.ax, c.az], d: -d } : { a: [c.ax, c.az], b: [c.bx, c.bz], d }; };
    const chain = [ends(start, false)];
    for (let q = find(...chain[chain.length - 1].b, start); q; q = find(...chain[chain.length - 1].b, q.i)) { seen.add(q.i); chain.push(ends(q.i, q.e === 1)); }
    for (let q = find(...chain[0].a, start); q; q = find(...chain[0].a, q.i)) { seen.add(q.i); chain.unshift(ends(q.i, q.e === 0)); }
    // High enough over a stretch, and held up on the same side.
    const mean = chain.map((_, k) => { const p = chain.slice(Math.max(0, k - 1), k + 2); return p.reduce((v, q) => v + q.d, 0) / p.length; });
    for (let a = 0; a < chain.length; a++) {
      if (Math.abs(mean[a]) < HIGH) continue; let b = a; while (b + 1 < chain.length && mean[b + 1] * mean[a] > 0 && Math.abs(mean[b + 1]) >= HIGH) b++;
      const line = straight([chain[a].a, ...chain.slice(a, b + 1).map((q) => q.b)], 0.06), long = line.slice(1).reduce((v, p, i) => v + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0);
      if (long > 1.2) out.push({ line, holds: mean[a] > 0 ? 1 : -1, tall: Math.max(...mean.slice(a, b + 1).map(Math.abs)) }); a = b;
    }
  });
  return out;
}
/** A line without points that lie on it anyway. */
function straight(p: P2[], most: number): P2[] {
  if (p.length < 3) return p; const [a, b] = [p[0], p[p.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = l < 0.01 ? Math.hypot(p[i][0] - a[0], p[i][1] - a[1]) : Math.abs((p[i][0] - a[0]) * (b[1] - a[1]) - (p[i][1] - a[1]) * (b[0] - a[0])) / l; if (d > far) { far = d; at = i; } }
  return far < most ? [a, b] : [...straight(p.slice(0, at + 1), most).slice(0, -1), ...straight(p.slice(at), most)];
}

/** All walls of stone in an area: garden walls, gate posts and what holds up the ground, each with its kind. */
export function wallsOf(world: Pick<World, 'barriers'>, t: Terrain): Wall[] {
  interface Raw { line: P2[]; height: number; holds?: 1 | -1; pier?: boolean; tall: number }
  const raw: Raw[] = world.barriers.filter((b) => b.k === 'wall' && b.m === 'stone').map((b) => ({ line: straight(b.p, 0.04), height: Math.min(2.5, b.h ?? 0.7), tall: 0 }));
  for (const b of world.barriers) if (isGate(b) && b.m === 'stone') {
    const [ax, az] = b.p[0], [bx, bz] = b.p[b.p.length - 1], l = Math.hypot(bx - ax, bz - az) || 1, ux = ((bx - ax) / l) * POST, uz = ((bz - az) / l) * POST;
    for (const [x, z] of leaves(b).posts) raw.push({ line: [[x - ux, z - uz], [x + ux, z + uz]], height: (b.h ?? 1.3) + 0.12, pier: true, tall: 0 });
  }
  raw.push(...heldUp(t).map((h) => ({ line: h.line, height: h.tall, holds: h.holds, tall: h.tall })));
  // Those with ends within a few metres of each other are of one make.
  const root = raw.map((_, i) => i), find = (i: number): number => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; }, ends = raw.flatMap((q, i) => [q.line[0], q.line[q.line.length - 1]].map((p) => ({ p, i })));
  for (const a of ends) for (const b of ends) if (b.i > a.i && Math.abs(a.p[0] - b.p[0]) < 9 && Math.abs(a.p[1] - b.p[1]) < 9 && Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) < 9) { const [p, q] = [find(a.i), find(b.i)].sort((u, v) => u - v); root[q] = p; }
  const group = new Map<number, { x: number; tall: number }>(); raw.forEach((q, i) => { const k = find(i), g = group.get(k) ?? { x: Infinity, tall: 0 }; group.set(k, { x: Math.min(g.x, ...q.line.map((p) => p[0] * 7.31 + p[1] * 3.17)), tall: Math.max(g.tall, q.tall) }); });
  return raw.map((q, i) => {
    const { x, tall } = group.get(find(i))!, c = dice(Math.round(x * 100))(), kind: Kind = c < 0.36 ? 'courses' : c < 0.74 || tall > 1.3 ? 'rubble' : 'dry', { half } = LOOK[kind];
    const made: Kind = q.pier && kind === 'dry' ? 'rubble' : kind; // a gate needs posts that stand
    return { line: q.line, height: q.height, kind: made, seed: Math.round(q.line[0][0] * 131 + q.line[0][1] * 977), reach: q.pier ? [POST, POST] : q.holds ? (q.holds > 0 ? [0.12, 0.26] : [0.26, 0.12]) : [half, half], holds: q.holds, pier: q.pier };
  });
}

export function* stonework({ world, terrain, ground }: Site): Parts<Scene> {
  const all = new Map<string, Square>(); for (const w of wallsOf(world, terrain)) { lay(all, w, terrain); yield; }
  const group = new THREE.Group(), add = (h: Heap, shadow: boolean) => { const m = new THREE.Mesh(h.geometry(), ground); m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; mirrored(m); group.add(m); return m; };
  const squareOf = ([k, q]: [string, Square]) => { const [i, j] = k.split(',').map(Number), body = q.body.pos.length ? add(q.body, true) : null, flat_ = q.flat.pos.length ? add(q.flat, false) : null; return { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, body, flat: flat_, near: null as THREE.Mesh | null, stones: q.stones }; }, squares: ReturnType<typeof squareOf>[] = []; for (const q of all) { squares.push(squareOf(q)); yield; }
  const scene: Scene & { reach: number } = {
    group, reach: 150,
    update(x, z) {
      // From how far single stones show, and from how far their relief: on Low (a reach under 60) there is none.
      const far = Math.min(FAR, scene.reach * 1.8), close = scene.reach < 60 ? -1 : scene.reach < 100 ? 10 : scene.reach * 0.2; let made = 0;
      for (const q of squares) {
        const dx = Math.max(0, Math.abs(q.x - x) - CELL / 2), dz = Math.max(0, Math.abs(q.z - z) - CELL / 2), d = Math.hypot(dx, dz), want = d < close;
        if (want && !q.near && q.stones.length && made < 2) { made++; const h = new Heap(); for (const s of q.stones) rough(h, s); q.near = add(h, false); }
        if (q.near && d > close + 30) { group.remove(q.near); q.near.geometry.dispose(); q.near = null; }
        if (q.near) q.near.visible = want; if (q.flat) q.flat.visible = d < far && !(want && q.near); if (q.body) q.body.visible = d < 700;
      }
    },
  };
  return scene;
}
