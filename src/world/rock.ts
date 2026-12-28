// The shape of bare rock: swells, ledges and rubble-sized bumps on top of the
// surveyed ground, which only has a height every metre.
import * as THREE from 'three';
import type { AreaId } from './crossings';

const hash = (i: number, j: number, s: number) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const ease = (t: number) => t * t * (3 - 2 * t);
export function noise2(x: number, z: number, s: number): number {
  const i = Math.floor(x), j = Math.floor(z), u = ease(x - i), v = ease(z - j);
  return (hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u) * (1 - v) + (hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u) * v;
}

/** One of the loose cells that the rock is split into: its number, how near its edge the point is, and where the point is in it. */
function cell(x: number, z: number, s: number) {
  const i = Math.floor(x), j = Math.floor(z);
  let d0 = 81, d1 = 81, ci = 0, cj = 0, cx = 0, cz = 0;
  for (let q = j - 1; q <= j + 1; q++) for (let p = i - 1; p <= i + 1; p++) {
    const px = p + 0.12 + 0.76 * hash(p, q, s), pz = q + 0.12 + 0.76 * hash(p, q, s + 1), d = (px - x) * (px - x) + (pz - z) * (pz - z);
    if (d < d0) { d1 = d0; d0 = d; ci = p; cj = q; cx = px; cz = pz; } else if (d < d1) d1 = d;
  }
  return { gap: Math.sqrt(d1) - Math.sqrt(d0), dx: x - cx, dz: z - cz, of: (n: number) => hash(ci, cj, s + n) };
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** From 0 at an edge to 1 inside, rising like the shoulder of a dome. */
const shoulder = (t: number) => 1 - (1 - clamp(t)) ** 3;

/**
 * Height in metres above the survey (or below it, in clefts) at a point `room` metres in from the rock's edge.
 * Whalebacks worn smooth by the ice, split by deep clefts, with a side broken off here and there.
 */
export function rockRise(x: number, z: number, room: number): number {
  if (room <= 0) return 0;
  // Everything leans the same way, as the ice left it.
  const u = x * 0.82 + z * 0.57 + 1.6 * (noise2(x / 5, z / 5, 14) - 0.5), v = z * 0.82 - x * 0.57 + 1.6 * (noise2(x / 5, z / 5, 15) - 0.5);
  const back = cell(u / 8.5, v / 5.5, 20), split = 0.25 + 0.75 * ease(clamp(back.of(5) * 1.6 - 0.2));
  let y = (0.35 + 1.15 * back.of(2)) * shoulder(back.gap / 0.30) * split + (0.75 + 0.5 * back.of(2)) * (1 - split);
  // The far side of some was plucked away along a joint: a straight wall and a shelf below it.
  const way = 0.5 + (back.of(3) - 0.5) * 1.2, over = back.dx * Math.cos(way) + back.dz * Math.sin(way) - 0.12 - 0.2 * back.of(4);
  if (back.of(6) > 0.35) y -= clamp(over / 0.10) * (0.45 + 0.75 * back.of(7)) * Math.min(1, y);
  // Lesser joints: slabs a step above or below each other.
  const slab = cell(u / 3.1, v / 2.1, 30), some = ease(clamp(noise2(u / 11, v / 9, 9) * 2.6 - 0.75));
  y += some * ((slab.of(2) - 0.5) * 0.55 + slab.dx * (slab.of(3) - 0.5) * 0.5 + slab.dz * (slab.of(4) - 0.5) * 0.5 - 0.22 * clamp(1 - slab.gap / 0.09));
  y += 0.16 * (noise2(u / 2.4, v / 1.3, 3) - 0.5) + 0.05 * (noise2(u / 0.8, v / 0.6, 4) - 0.5);
  // The survey has these swells in it already, a little blurred: well inside a rock they go round it, not on top. A small knob still stands proud.
  // A narrow patch has no room for a back: without the last factor its middle rises to a point.
  return 0.9 * Math.max(0.02, y) * shoulder(room / 1.5) * (0.4 + 0.6 * ease(clamp((room - 0.6) / 1.8))) - 0.6 * ease(clamp((room - 1.2) / 3));
}

/** Rock that the ice left quite smooth, by area: x, z, radius. In Lauttasaari it is round the giant's kettle. Here and not in src/areas/, because the workers that make the ground need it. */
const SMOOTH: Partial<Record<AreaId, number[][]>> = { lauttasaari: [[-1319.2, 517.9, 3.4]] };

/** Metres from every rock cell of the surface grid to the nearest other surface, in steps of 0.05 m. */
export function rockRoom(surface: Uint8Array, n: number, rock: number, area: AreaId = 'lauttasaari'): Uint8Array {
  const d = new Uint8Array(surface.length), far = 160; // 8 m
  let any = false;
  for (let k = 0; k < surface.length; k++) if (surface[k] === rock) { d[k] = far; any = true; }
  if (!any) return d;
  for (const [x, z, r] of SMOOTH[area] ?? []) for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const u = Math.floor(x) + i + n / 2, v = Math.floor(z) + j + n / 2; if (Math.hypot(i, j) < r && u >= 0 && v >= 0 && u < n && v < n) d[v * n + u] = 0; }
  const near = (k: number, o: number, c: number) => { const v = d[o] + c; if (v < d[k]) d[k] = v; };
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; if (d[k]) { near(k, k - 1, 20); near(k, k - n, 20); near(k, k - n - 1, 28); near(k, k - n + 1, 28); } }
  for (let j = n - 2; j > 0; j--) for (let i = n - 2; i > 0; i--) { const k = j * n + i; if (d[k]) { near(k, k + 1, 20); near(k, k + n, 20); near(k, k + n + 1, 28); near(k, k + n - 1, 28); } }
  return d;
}

/**
 * Split triangles until no side is longer than `most`. Whether a side is split
 * depends on that side alone, so neighbours always agree and no gaps open.
 * Points are x, z pairs; both lists grow or are replaced. `from` receives the two points that each new one lies between.
 */
export function refine(points: number[], tris: number[], most: number, from: number[] = []): number[] {
  for (let pass = 0; pass < 5; pass++) {
    const mid = new Map<number, number>(), out: number[] = [];
    let split = false;
    const half = (a: number, b: number) => {
      const dx = points[a * 2] - points[b * 2], dz = points[a * 2 + 1] - points[b * 2 + 1];
      if (dx * dx + dz * dz <= most * most) return -1;
      const key = a < b ? a * 4194304 + b : b * 4194304 + a;
      let m = mid.get(key);
      if (m == null) { m = points.length / 2; points.push((points[a * 2] + points[b * 2]) / 2, (points[a * 2 + 1] + points[b * 2 + 1]) / 2); mid.set(key, m); from.push(a, b); }
      split = true;
      return m;
    };
    for (let t = 0; t < tris.length; t += 3) {
      let [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]], ab = half(a, b), bc = half(b, c), ca = half(c, a);
      const n = +(ab >= 0) + +(bc >= 0) + +(ca >= 0);
      if (!n) { out.push(a, b, c); continue; }
      if (n === 3) { out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); continue; }
      // Turn it so that a-b is split, and with two splits so that b-c is too.
      while (ab < 0 || (n === 2 && bc < 0)) { [a, b, c] = [b, c, a]; [ab, bc, ca] = [bc, ca, ab]; }
      if (n === 1) out.push(a, ab, c, ab, b, c); else out.push(ab, b, bc, a, ab, bc, a, bc, c);
    }
    tris = out;
    if (!split) break;
  }
  return tris;
}

type Poly = number[];
/** The part of a convex outline on each side of a line where `f` is 0. */
const cut = (p: Poly, f: (x: number, z: number) => number, low: Poly, high: Poly) => {
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length, a = f(p[i], p[i + 1]), b = f(p[j], p[j + 1]);
    if (a <= 1e-6) low.push(p[i], p[i + 1]);
    if (a >= -1e-6) high.push(p[i], p[i + 1]);
    if ((a < -1e-6 && b > 1e-6) || (a > 1e-6 && b < -1e-6)) { const t = a / (a - b), x = p[i] + (p[j] - p[i]) * t, z = p[i + 1] + (p[j + 1] - p[i + 1]) * t; low.push(x, z); high.push(x, z); }
  }
};
/** Cut outlines wherever `at` is a whole number. */
const split = (list: Poly[], at: (x: number, z: number) => number) => {
  const done: Poly[] = [];
  for (let p of list) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < p.length; i += 2) { const v = at(p[i], p[i + 1]); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let k = Math.floor(lo + 1e-6) + 1; k < hi - 1e-6; k++) { const low: Poly = [], high: Poly = []; cut(p, (x, z) => at(x, z) - k, low, high); if (low.length > 5) done.push(low); p = high; }
    if (p.length > 5) done.push(p);
  }
  return done;
};

/**
 * Cut triangles of any size along the coarse grid and its diagonals, so that they can be laid on the ground: shapes seen from afar come uncut.
 * What falls into one half of a cell is joined again, or long thin triangles would leave a heap of splinters in each.
 */
export function cutCoarse(xz: number[], idx: number[], half: number, grid: number): { xz: number[]; idx: number[]; at: number[] } {
  const out: number[] = [], at: number[] = [], known = new Map<number, number>(), cells = new Map<number, number[][]>(), wide = Math.ceil((2 * half) / grid) + 1;
  const key = (x: number, z: number) => Math.round((x + half) * 1000) * 4194304 + Math.round((z + half) * 1000), spot = new Map<number, [number, number]>();
  const point = (k: number) => { let n = known.get(k); if (n == null) { n = at.length / 2; at.push(...spot.get(k)!); known.set(k, n); } return n; };
  const corners = new Set<number>(); for (const i of idx) corners.add(key(xz[i * 2], xz[i * 2 + 1]));
  for (let t = 0; t < idx.length; t += 3) {
    const tri = [0, 1, 2].flatMap((e) => [xz[idx[t + e] * 2], xz[idx[t + e] * 2 + 1]]);
    for (const p of split(split(split([tri], (x) => (x + half) / grid), (_, z) => (z + half) / grid), (x, z) => (x - z) / grid)) {
      const ring: number[] = []; let mx = 0, mz = 0;
      for (let i = 0; i < p.length; i += 2) { const k = key(p[i], p[i + 1]); mx += p[i]; mz += p[i + 1]; if (ring.includes(k)) continue; ring.push(k); if (!spot.has(k)) spot.set(k, [p[i], p[i + 1]]); }
      if (ring.length < 3) continue;
      const u = ((mx * 2) / p.length + half) / grid, v = ((mz * 2) / p.length + half) / grid, cell = (Math.floor(v) * wide + Math.floor(u)) * 2 + (u - Math.floor(u) > v - Math.floor(v) ? 1 : 0), l = cells.get(cell); if (l) l.push(ring); else cells.set(cell, [ring]);
    }
  }
  const turn = (a: number, b: number, c: number) => { const [p, q, r] = [spot.get(a)!, spot.get(b)!, spot.get(c)!]; return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); };
  /** Sine of the bend at b: 0 on a straight line. */
  const bend = (a: number, b: number, c: number) => { const [p, q, r] = [spot.get(a)!, spot.get(b)!, spot.get(c)!]; return turn(a, b, c) / (Math.hypot(q[0] - p[0], q[1] - p[1]) * Math.hypot(r[0] - q[0], r[1] - q[1]) || 1); };
  const fan = (rings: number[][]) => { for (const r of rings) for (let i = 2; i < r.length; i++) out.push(point(r[0]), point(r[i - 1]), point(r[i])); };
  for (const rings of cells.values()) {
    // A side that two pieces have in common runs once each way: without those the outline is left.
    const next = new Map<number, number[]>(), sides = new Set<string>(), loops: number[][] = [];
    for (const r of rings) r.forEach((a, i) => { sides.add(`${a} ${r[(i + 1) % r.length]}`); });
    for (const s of sides) { const [a, b] = s.split(' '); if (sides.has(`${b} ${a}`)) continue; const l = next.get(+a); if (l) l.push(+b); else next.set(+a, [+b]); }
    for (const from of next.keys()) while (next.get(from)!.length) {
      // An outline may touch itself in a point: what lies between two visits is one of its own.
      const path = [from]; let k = next.get(from)!.pop();
      while (k !== undefined) { const seen = path.indexOf(k); if (seen >= 0) { loops.push(path.splice(seen)); if (!seen) break; } path.push(k); k = next.get(k)?.pop(); }
    }
    // Where nothing but a joined side met the edge of the cell there is no corner any more; the cell next to it finds the same.
    const kept = loops.map((l) => l.filter((k, i) => corners.has(k) || Math.abs(bend(l[(i + l.length - 1) % l.length], k, l[(i + 1) % l.length])) > 1e-4)).filter((l) => l.length > 2);
    if (kept.length === 1 && kept[0].length === 3) { fan(kept); continue; }
    const area = (l: number[]) => l.reduce((s, k, i) => { const [x, z] = spot.get(k)!, [u, v] = spot.get(l[(i + 1) % l.length])!; return s + (x * v - u * z) / 2; }, 0), outer = kept.filter((l) => area(l) < 0), holes = kept.filter((l) => area(l) >= 0);
    const within = ([h]: number[], o: number[]) => { const [x, z] = spot.get(h)!; let odd = false; o.forEach((k, i) => { const [a, b] = spot.get(k)!, [c, d] = spot.get(o[(i + 1) % o.length])!; if (b > z !== d > z && x < a + ((z - b) / (d - b)) * (c - a)) odd = !odd; }); return odd; };
    for (const o of outer) {
      const mine = outer.length === 1 ? holes : holes.filter((h) => within(h, o)), v = (l: number[]) => l.map((k) => new THREE.Vector2(...spot.get(k)!)), all = [o, ...mine].flat();
const tris = THREE.ShapeUtils.triangulateShape(v(o), mine.map(v)).map((q) => q.map((n) => all[n]));
      // It leaves out corners on a straight side, but a neighbour may bend there: split the triangle they lie on.
      const used = new Set(tris.flat());
      for (const k of all) {
        if (used.has(k)) continue; const [x, z] = spot.get(k)!;
        const side = tris.flatMap((q, n) => [0, 1, 2].map((e) => ({ n, a: q[e], b: q[(e + 1) % 3], c: q[(e + 2) % 3] }))).find(({ a, b }) => { const [p, q] = [spot.get(a)!, spot.get(b)!], u = q[0] - p[0], w = q[1] - p[1], l = u * u + w * w, s = ((x - p[0]) * u + (z - p[1]) * w) / l; return s > 0 && s < 1 && Math.abs((x - p[0]) * w - (z - p[1]) * u) < 1e-4 * Math.sqrt(l); });
        if (side) { tris.splice(side.n, 1, [side.a, k, side.c], [k, side.b, side.c]); used.add(k); }
      }
      for (const [a, b, c] of tris) { const d = turn(a, b, c); if (d < 0) out.push(point(a), point(b), point(c)); else if (d > 0) out.push(point(a), point(c), point(b)); }
    }
  }
  return { xz: at, idx: out, at };
}

/**
 * Cut the triangles in cells of the coarse grid for which `rough` holds along the triangles of the 1 m grid,
 * so that corners lie on every bend of the fine ground. Every triangle lies within one coarse cell.
 * They are cut along walls too. Points on a wall come once for each side, and `at` says where to ask for their height: a little way in on their own side.
 */
export function cutFine(xz: number[], idx: number[], rough: (x: number, z: number) => boolean, half: number, grid: number, wall: (x: number, z: number) => Line | undefined = () => undefined): { xz: number[]; idx: number[]; at: number[] } {
  const out: number[] = [], sides = [new Map<number, number>(), new Map<number, number>(), new Map<number, number>()], at = [...xz];
  const point = (x: number, z: number, cut?: Line, s = 0) => {
    const key = Math.round((x + half) * 1000) * 4194304 + Math.round((z + half) * 1000);
    let nx = 0, nz = 0; if (cut && s) { const l = Math.hypot(cut.bx - cut.ax, cut.bz - cut.az) || 1; nx = -(cut.bz - cut.az) / l; nz = (cut.bx - cut.ax) / l; if (Math.abs((x - cut.ax) * nx + (z - cut.az) * nz) > 1e-4) s = 0; } else s = 0;
    const known = sides[s + 1]; let k = known.get(key);
    if (k == null) { k = xz.length / 2; xz.push(x, z); at.push(x + nx * s * ASIDE, z + nz * s * ASIDE); known.set(key, k); }
    return k;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 2, idx[t + 1] * 2, idx[t + 2] * 2], mx = (xz[a] + xz[b] + xz[c]) / 3, mz = (xz[a + 1] + xz[b + 1] + xz[c + 1]) / 3;
    if (!rough(mx, mz)) {
      // Sides shared with a cell that is cut get the same points as over there, or the two come apart.
      const ring: number[] = [];
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        ring.push(p / 2);
        for (const [u, v] of [[0, 1], [1, 0]]) {
          const line = xz[p + u] + half, along = xz[q + v] - xz[p + v];
          if (Math.abs(xz[q + u] - xz[p + u]) > 1e-4 || Math.abs(line / grid - Math.round(line / grid)) > 1e-4 || Math.abs(along) < 1e-3) continue;
          const over = 2 * xz[p + u] - (u ? mz : mx), on = (xz[p + v] + xz[q + v]) / 2, aside = xz[p + u] + Math.sign(over - xz[p + u]) * 0.01;
          if (!(u ? rough(on, aside) : rough(aside, on))) continue;
          const from = xz[p + v] + half, to = xz[q + v] + half, s = Math.sign(along);
          for (let k = s > 0 ? Math.floor(from + 1e-3) + 1 : Math.ceil(from - 1e-3) - 1; s > 0 ? k < to - 1e-3 : k > to + 1e-3; k += s) { ring.push(u ? point(k - half, xz[p + 1]) : point(xz[p], k - half)); }
        }
      }
      if (ring.length === 3) { out.push(idx[t], idx[t + 1], idx[t + 2]); continue; }
      // Cut off ears from the sides that got points, so that no piece is flat.
      while (ring.length > 3) {
        let best = 0, most = -1;
        for (let i = 0; i < ring.length; i++) {
          const [p, q, r] = [ring[(i + ring.length - 1) % ring.length] * 2, ring[i] * 2, ring[(i + 1) % ring.length] * 2], ux = xz[q] - xz[p], uz = xz[q + 1] - xz[p + 1], vx = xz[r] - xz[q], vz = xz[r + 1] - xz[q + 1], wx = xz[p] - xz[r], wz = xz[p + 1] - xz[r + 1];
          const good = Math.abs(ux * vz - uz * vx) / (ux * ux + uz * uz + vx * vx + vz * vz + wx * wx + wz * wz);
          // What is left must not be flat either.
          const rest = ring.filter((_, j) => j !== i), flat = rest.every((o) => { const [m, n] = [rest[0] * 2, rest[1] * 2]; return Math.abs((xz[n] - xz[m]) * (xz[o * 2 + 1] - xz[m + 1]) - (xz[n + 1] - xz[m + 1]) * (xz[o * 2] - xz[m])) < 1e-5; });
          if (!flat && good > most) { most = good; best = i; }
        }
        out.push(ring[(best + ring.length - 1) % ring.length], ring[best], ring[(best + 1) % ring.length]); ring.splice(best, 1);
      }
      out.push(ring[0], ring[1], ring[2]);
      continue;
    }
    const size = Math.abs((xz[b] - xz[a]) * (xz[c + 1] - xz[a + 1]) - (xz[b + 1] - xz[a + 1]) * (xz[c] - xz[a]));
    // Is any square metre of this cell cut by a wall?
    let walled = false; const cx = Math.floor((mx + half) / grid) * grid - half + 0.5, cz = Math.floor((mz + half) / grid) * grid - half + 0.5;
    for (let j = 0; j < grid && !walled; j++) for (let i = 0; i < grid && !walled; i++) walled = !!wall(cx + i, cz + j);
    if (size > grid * grid - 1e-6 && !walled) {
      // A whole half of a cell: the same sixteen pieces every time.
      const at = (i: number, j: number) => point(xz[a] + ((xz[b] - xz[a]) * i + (xz[c] - xz[a]) * j) / grid, xz[a + 1] + ((xz[b + 1] - xz[a + 1]) * i + (xz[c + 1] - xz[a + 1]) * j) / grid);
      for (let j = 0; j < grid; j++) for (let i = 0; i + j < grid; i++) { out.push(at(i, j), at(i + 1, j), at(i, j + 1)); if (i + j < grid - 1) out.push(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)); }
      continue;
    }
    let list: Poly[] = [[xz[a], xz[a + 1], xz[b], xz[b + 1], xz[c], xz[c + 1]]];
    list = split(split(split(list, (x) => x + half), (_, z) => z + half), (x, z) => x - z);
    const fan = (p: Poly, cut?: Line, s = 0) => { const f = point(p[0], p[1], cut, s); for (let i = 2; i + 3 < p.length; i += 2) { const g = point(p[i], p[i + 1], cut, s), h = point(p[i + 2], p[i + 3], cut, s); if (f !== g && g !== h && f !== h) out.push(f, g, h); } };
    for (const p of list) {
      let x = 0, z = 0; if (walled) for (let i = 0; i < p.length; i += 2) { x += p[i] / (p.length / 2); z += p[i + 1] / (p.length / 2); }
      const line = walled ? wall(x, z) : undefined; if (!line) { fan(p); continue; }
      const { ax, az, bx, bz } = line, l = Math.hypot(bx - ax, bz - az), low: Poly = [], high: Poly = []; cut(p, (x, z) => ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / l, low, high);
      if (low.length > 5) fan(low, line, -1); if (high.length > 5) fan(high, line, 1);
    }
  }
  return { xz, idx: out, at };
}
/** A straight cut through a square metre. */
interface Line { ax: number; az: number; bx: number; bz: number }
const ASIDE = 0.002; // metres
