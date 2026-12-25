// The skin of a car as a surface that can be asked about: how far a point is from it, and which way it faces. It is what is left
// between a side, a top, a nose and a tail, each a smooth sweep of its own, joined with tight radii as sheet metal is. Meshes of any
// fineness are laid on the same surface, and openings are cut out of them along exact lines.

/** A bend of a curve: where, what value, and how far to each side the corner is rounded. */
export type Knot = [at: number, value: number, round?: number];
export type P3 = [number, number, number];
export type Fun = (x: number, y: number, z: number) => number;

const hinge = (u: number, r: number) => (u <= -r ? 0 : u >= r ? u : u < 0 ? (u + r) ** 3 / (6 * r * r) : u + (r - u) ** 3 / (6 * r * r));
/** A line through the knots with rounded corners, its bends and curvature without jumps; straight on beyond the ends. */
export function bent(k: Knot[]): (t: number) => number {
  const n = k.length, [t0, v0] = k[0], m = k.slice(1).map((q, i) => (q[1] - k[i][1]) / (q[0] - k[i][0])), at = k.map((q) => q[0]), r = k.map((q) => Math.max(1e-4, q[2] ?? 0.02)), d = m.map((v, i) => (i ? v - m[i - 1] : 0));
  return (t) => { let v = v0 + m[0] * (t - t0); for (let i = 1; i < n - 1; i++) { const u = t - at[i]; if (u > -r[i]) v += d[i] * hinge(u, r[i]); } return v; };
}
export const smax = (a: number, b: number, r: number) => { const h = r - Math.abs(a - b); return (a > b ? a : b) + (h > 0 ? (h * h * h) / (6 * r * r) : 0); };
export const smin = (a: number, b: number, r: number) => -smax(-a, -b, r);
export const ease = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Signed distance to a closed outline, below nought inside. */
export function sdf(poly: [number, number][], x: number, y: number) {
  let d = 1e9, s = 1;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[j], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay, t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1))), u = wx - ex * t, v = wy - ey * t;
    d = Math.min(d, u * u + v * v); const a = y >= ay, b = y < by, c = ex * wy > ey * wx; if ((a && b && c) || (!a && !b && !c)) s = -s;
  }
  return s * Math.sqrt(d);
}

export interface Form {
  long: number; wide: number; axles: [number, number]; wheel: number; tyre: number;
  /** Lower edge by z, roof line by z, lower edge of the windows and the fold in the side by z. */
  low: Knot[]; top: Knot[]; belt: Knot[]; fold: Knot[];
  /** How far nose and tail stand back from the very end, by height, and by distance from the middle. */
  nose: Knot[]; tail: Knot[]; noseIn: Knot[]; tailIn: Knot[];
  /** How far in the side stands from the full width: by z, by height, by height over the fold, by height over the windows' lower edge. */
  taper: Knot[]; flank: Knot[]; press: Knot[]; lean: Knot[];
  /** Rounding where the side meets the top, by z; at the corners seen from above, front and back; how much the top bulges across. */
  edge: Knot[]; corner: [number, number]; crown: number;
  /** How far the arches stand out, and how much larger than the wheel they are; raised middle of the bonnet: height, half width at the screen and at the nose. */
  flare: number; gap: number; dome: [number, number, number];
}

export class Skin {
  readonly end: number; readonly half: number;
  readonly top; readonly belt; readonly fold; readonly low;
  private nose; private tail; private noseIn; private tailIn; private taper; private flank; private press; private lean; private edge;
  private cowl: number;
  constructor(readonly f: Form) {
    this.end = f.long / 2; this.half = f.wide / 2; this.top = bent(f.top); this.belt = bent(f.belt); this.fold = bent(f.fold); this.low = bent(f.low); this.nose = bent(f.nose); this.tail = bent(f.tail); this.noseIn = bent(f.noseIn); this.tailIn = bent(f.tailIn);
    this.taper = bent(f.taper); this.flank = bent(f.flank); this.press = bent(f.press); this.lean = bent(f.lean); this.edge = bent(f.edge); this.cowl = f.top[f.top.length - 3][0];
  }
  /** Half the width at a height, the wheel arches included. */
  side(y: number, z: number) {
    const { f } = this; let x = this.half - this.taper(z) - this.flank(y) - this.press(y - this.fold(z)) - this.lean(y - this.belt(z));
    if (f.flare) for (const a of f.axles) { const r = Math.hypot(z - a, Math.max(0, y - f.wheel)) - f.wheel - f.gap; if (r < 0.34) x += f.flare * (r < 0.02 ? 1 : (1 - (r - 0.02) / 0.32) ** 3); }
    return x;
  }
  roof(x: number, z: number) {
    const { f } = this, q = z + 0.17 * x * x * (2 * ease(-1.1, 0.1, z) - 1); let y = this.top(q) - f.crown * x * x;
    if (f.dome[0] && z > this.cowl - 0.1) { const t = (z - this.cowl) / (this.end - this.cowl), w = f.dome[1] + (f.dome[2] - f.dome[1]) * t; y += f.dome[0] * (1 - ease(w - 0.07, w + 0.09, x)) * ease(-0.1, 0.5, t) * ease(1, 0.72, t); }
    return y;
  }
  front(x: number, y: number) { return this.end - this.noseIn(x) - this.nose(y); }
  back(x: number, y: number) { return -this.end + this.tailIn(x) + this.tail(y); }
  /** Side, nose and tail together: below nought inside. */
  wall(x: number, y: number, z: number) {
    const { f, end } = this; let d = (x - this.side(y, z)) * (y > this.belt(z) ? 0.93 : 1);
    if (z > end - 1) { const e = this.front(x, y), s = (this.noseIn(x + 0.01) - this.noseIn(x - 0.01)) / 0.02, t = (this.nose(y + 0.01) - this.nose(y - 0.01)) / 0.02; d = smax(d, (z - e) / Math.sqrt(1 + s * s + t * t), f.corner[0]); }
    else if (z < 1.3 - end) { const e = this.back(x, y), s = (this.tailIn(x + 0.01) - this.tailIn(x - 0.01)) / 0.02, t = (this.tail(y + 0.01) - this.tail(y - 0.01)) / 0.02; d = smax(d, (e - z) / Math.sqrt(1 + s * s + t * t), f.corner[1]); }
    return d;
  }
  lid(x: number, y: number, z: number) { const e = this.roof(x, z), s = (this.roof(x, z + 0.01) - this.roof(x, z - 0.01)) / 0.02; return (y - e) / Math.sqrt(1 + s * s); }
  at(x: number, y: number, z: number) { x = Math.abs(x); return smax(this.wall(x, y, z), this.lid(x, y, z), this.edge(z)); }
  normal(x: number, y: number, z: number, e = 0.0012): P3 {
    const a = this.at(x + e, y, z) - this.at(x - e, y, z), b = this.at(x, y + e, z) - this.at(x, y - e, z), c = this.at(x, y, z + e) - this.at(x, y, z - e), l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l];
  }
  /** The nearest place on the surface, roughly. */
  settle(p: P3, turns = 3): P3 {
    let [x, y, z] = p; const e = 0.002;
    for (let i = 0; i < turns; i++) { const d = this.at(x, y, z); if (Math.abs(d) < 2e-5) break; const a = (this.at(x + e, y, z) - this.at(x - e, y, z)) / (2 * e), b = (this.at(x, y + e, z) - this.at(x, y - e, z)) / (2 * e), c = (this.at(x, y, z + e) - this.at(x, y, z - e)) / (2 * e), k = Math.max(-0.06, Math.min(0.06, d)) / Math.max(0.3, a * a + b * b + c * c); x -= a * k; y -= b * k; z -= c * k; }
    return [p[0] === 0 ? 0 : Math.max(0, x), y, z];
  }
  /** Where a line from inside leaves the car. */
  cast(o: P3, d: P3, most = 1.8, f: Fun = (x, y, z) => this.at(x, y, z)): P3 {
    let a = 0, b = most, fa = f(...o), fb = f(o[0] + d[0] * b, o[1] + d[1] * b, o[2] + d[2] * b), t = b; if (fa > 0) return o;
    for (let i = 0, side = 0; i < 24; i++) { t = (a * fb - b * fa) / (fb - fa); const v = f(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (Math.abs(v) < 1e-5) break; if (v > 0) { b = t; fb = v; if (side === 1) fa /= 2; side = 1; } else { a = t; fa = v; if (side === -1) fb /= 2; side = -1; } }
    return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
  }
}

/** Corners and triangles of half a car, x from nought up. */
export interface Net { p: P3[]; t: number[] }
/** An edge that a cut has left, seen from the part inside it. */
export type Rim = [P3, P3][];

/** `n` steps through a list of heights, each of them met; shares of the steps from `like`. */
function ladder(f: number[], count: number[]) { const out = [f[0]]; for (let i = 1; i < f.length; i++) for (let k = 1; k <= count[i - 1]; k++) out.push(f[i - 1] + ((f[i] - f[i - 1]) * k) / count[i - 1]); return out; }
const shares = (f: number[], n: number) => { const l = f[f.length - 1] - f[0]; return f.slice(1).map((v, i) => Math.max(1, Math.round((n * (v - f[i])) / l))); };

export interface Fineness { front: number; corner: number; side: number; rows: number; lid: number; rim: number[] }
/** Lays a net on half the car: a wall round it from the sill to the edge of the top, and a lid from there to the middle. `edge` is where they meet, by z along the side. */
export function lay(s: Skin, q: Fineness): { net: Net; edge: Knot[] } {
  const { f, end, half } = s, xc = half - 0.42, zf = end - 0.62, zb = 0.62 - end, cols: { o: [number, number]; d: [number, number]; turn: number }[] = [];
  for (let i = 0; i < q.front; i++) cols.push({ o: [(xc * i) / q.front, zf], d: [0, 1], turn: 1 });
  for (let i = 0; i < q.corner; i++) { const a = (i / q.corner) * Math.PI * 0.5; cols.push({ o: [xc, zf], d: [Math.sin(a), Math.cos(a)], turn: 1 - i / q.corner }); }
  const marks = [zb, ...f.axles.flatMap((a) => [a - f.wheel - f.gap, a, a + f.wheel + f.gap]), ...f.top.map((k) => k[0]), zf].filter((z) => z >= zb && z <= zf).sort((a, b) => a - b).filter((z, i, l) => !i || z - l[i - 1] > 0.05);
  const along = ladder(marks, shares(marks, q.side)).reverse(); for (const z of along) cols.push({ o: [0.2, z], d: [1, 0], turn: 0 });
  for (let i = 1; i <= q.corner; i++) { const a = (i / q.corner) * Math.PI * 0.5; cols.push({ o: [xc, zb], d: [Math.cos(a), -Math.sin(a)], turn: i / q.corner }); }
  for (let i = 1; i <= q.front; i++) cols.push({ o: [xc * (1 - i / q.front), zb], d: [0, -1], turn: 1 });
  const wall: Fun = (x, y, z) => s.wall(x, y, z), hit = (c: (typeof cols)[number], y: number) => s.cast([c.o[0], y, c.o[1]], [c.d[0], 0, c.d[1]], 1.8, wall);
  const down = q.rim, fold0 = s.fold(0), belt0 = s.belt(0), sideCount = shares([0.2, 0.25, fold0 - 0.012, fold0 - 0.004, fold0 + 0.004, fold0 + 0.016, belt0 - 0.008, belt0 + 0.016, belt0 + 0.35], q.rows), total = sideCount.reduce((a, b) => a + b, 0);
  const endLadder = (k: Knot[], l: number, cap: number) => { const f0 = [l, l + 0.03, ...k.map((v) => v[0]).filter((v) => v > l + 0.05 && v < cap - 0.03), cap]; return Array.from({ length: total + 1 }, (_, j) => { // evenly, then drawn to the bends
    const y = l + ((cap - l) * j) / total; let best = y, d = (cap - l) / total * 0.5; for (const v of f0) if (Math.abs(v - y) < d) { d = Math.abs(v - y); best = v; } return best; }); };
  const p: P3[] = [], t: number[] = [], edge: Knot[] = [], tall = total + 1 + down.length, wide = down.length + q.lid, corners: P3[] = [];
  cols.forEach((c) => {
    let a = 0.5, b = 2.3; for (let i = 0; i < 22; i++) { const y = (a + b) / 2, h = hit(c, y); if (h[1] - s.roof(h[0], h[2]) > 0) b = y; else a = y; }
    const e = hit(c, a), l = s.low(e[2]), cap = a - down[0], fo = s.fold(e[2]), be = s.belt(e[2]), most = (v: number) => Math.min(v, cap);
    const side = ladder([l, l + 0.05, most(fo - 0.012), most(fo - 0.004), most(fo + 0.004), most(fo + 0.016), most(be - 0.008), most(be + 0.016), cap].map((v, i, all) => (i ? Math.max(v, all[i - 1]) : v)), sideCount), ends = c.turn ? endLadder(e[2] > 0 ? f.nose : f.tail, l, cap) : side, w = ease(0.4, 1, c.turn);
    for (let j = 0; j <= total; j++) p.push(s.settle(hit(c, side[j] + (ends[j] - side[j]) * w)));
    for (let j = 1; j < down.length; j++) p.push(s.settle(hit(c, a - down[j])));
    corners.push(e); if (!c.turn) edge.push([e[2], a, 0.01]);
    p.push(s.settle(e));
  });
  const nFront = q.front + q.corner, last = cols.length - 1, first = corners[0], tailEnd = corners[last], zSide = corners[nFront][2], zSideB = corners[last - nFront][2];
  cols.forEach((_, i) => {
    const e = corners[i], z = i < nFront ? first[2] + (zSide - first[2]) * (i / nFront) : i > last - nFront ? tailEnd[2] + (zSideB - tailEnd[2]) * ((last - i) / nFront) : e[2], dx = -e[0], dz = z - e[2], l = Math.hypot(dx, dz) || 1e-6;
    const near = Math.min(down[0], l * 0.3), k0 = near / down[0];
    for (let j = 1; j <= wide; j++) { const g = j < down.length ? (down[down.length - 1 - j] * k0) / l : near / l + (1 - near / l) * ((j - down.length + 1) / (wide - down.length + 1)), x = j === wide ? 0 : e[0] + dx * g, w = e[2] + dz * g; p.push(s.settle([x, s.roof(x, w), w])); }
  });
  // Wall: columns of `tall` corners. Lid: columns of `wide`, going on from the wall's last.
  const id = (i: number, j: number) => (j < tall ? i * tall + j : cols.length * tall + i * wide + j - tall), tri = (a: number, b: number, c: number) => { const [A, B, C] = [p[a], p[b], p[c]], u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]; if (Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) > 2e-8) t.push(a, b, c); };
  for (let i = 1; i < cols.length; i++) for (let j = 1; j < tall + wide; j++) {
    const a = id(i - 1, j - 1), b = id(i, j - 1), c = id(i, j), d = id(i - 1, j), far = (m: number, n: number) => (p[m][0] - p[n][0]) ** 2 + (p[m][1] - p[n][1]) ** 2 + (p[m][2] - p[n][2]) ** 2;
    if (far(a, c) <= far(b, d)) { tri(a, b, c); tri(a, c, d); } else { tri(a, b, d); tri(b, c, d); }
  }
  // Faces look outwards.
  for (let i = 0; i < t.length; i += 3) { const [A, B, C] = [p[t[i]], p[t[i + 1]], p[t[i + 2]]], u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], n = s.normal((A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, (A[2] + B[2] + C[2]) / 3); if ((u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2] < 0) { const k = t[i + 1]; t[i + 1] = t[i + 2]; t[i + 2] = k; } }
  return { net: { p, t }, edge: edge.sort((a, b) => a[0] - b[0]) };
}

/** Cuts a net along the line where `g` is nought: what lies inside (`g` below nought), what outside, and the edge between. */
export function cut(s: Skin, n: Net, g: Fun): { in: Net; out: Net; rim: Rim } {
  const v = n.p.map((q) => { const d = g(...q); return Math.abs(d) < 6e-4 ? 0 : d; }), made = new Map<number, number>(), p = n.p.slice(), a: number[] = [], b: number[] = [], rim: Rim = [];
  const between = (i: number, j: number) => { // the same new corner for both faces along an edge
    const lo = Math.min(i, j), hi = Math.max(i, j), key = lo * 1048576 + hi, old = made.get(key); if (old != null) return old;
    const A = p[lo], B = p[hi]; let t0 = 0, t1 = 1, f0 = v[lo], f1 = v[hi], q: P3 = A;
    for (let k = 0; k < 7; k++) { const t = k < 5 ? (t0 * f1 - t1 * f0) / (f1 - f0) : (t0 + t1) / 2; q = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]; const f = g(...q); if (Math.abs(f) < 1e-5) break; if (f > 0 === f1 > 0) { t1 = t; f1 = f; } else { t0 = t; f0 = f; } }
    p.push(s.settle(q, 2)); made.set(key, p.length - 1); return p.length - 1;
  };
  for (let i = 0; i < n.t.length; i += 3) {
    const c = [n.t[i], n.t[i + 1], n.t[i + 2]], pos = c.filter((k) => v[k] > 0).length, neg = c.filter((k) => v[k] < 0).length;
    if (!neg) { b.push(...c); if (pos === 1) { const k = c.findIndex((m) => v[m] > 0); rim.push([p[c[(k + 2) % 3]], p[c[(k + 1) % 3]]]); } continue; }
    if (!pos) { a.push(...c); continue; }
    const ins: number[] = [], outs: number[] = [], line: number[] = [];
    for (let k = 0; k < 3; k++) { const m = c[k], o = c[(k + 1) % 3]; if (v[m] <= 0) ins.push(m); if (v[m] >= 0) outs.push(m); if (v[m] === 0) line.push(m); if (v[m] * v[o] < 0) { const e = between(m, o); ins.push(e); outs.push(e); line.push(e); } }
    for (let k = 2; k < ins.length; k++) a.push(ins[0], ins[k - 1], ins[k]); for (let k = 2; k < outs.length; k++) b.push(outs[0], outs[k - 1], outs[k]);
    if (line.length === 2) { const k = ins.indexOf(line[0]), l = ins.indexOf(line[1]); rim.push((k + 1) % ins.length === l ? [p[line[0]], p[line[1]]] : [p[line[1]], p[line[0]]]); }
  }
  return { in: tidy({ p, t: a }), out: tidy({ p, t: b }), rim: rim.filter(([q, r]) => Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]) > 1e-6) };
}
/** Only the corners that are used. */
function tidy(n: Net): Net { const to = new Map<number, number>(), p: P3[] = []; return { t: n.t.map((i) => { let k = to.get(i); if (k == null) { k = p.push(n.p[i]) - 1; to.set(i, k); } return k; }), p }; }
