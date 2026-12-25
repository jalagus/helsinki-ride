// Outdoor steps mapped as lines (tools/map/steps.py): `layOut` fits flights and landings to the slope of the ground, `drawSteps` draws them. Those modelled by hand are in `world.stairs`.
import { box, type Mesher } from './buildings';
import type { Stairs, World } from './data';
import { C, FLAT, STEEL, type P2 } from './shapes';
import { STYLE, TEXTURE } from './styles';

export type Laid = Stairs & { m: 'wood' | 'stone' | 'concrete'; /** With a rail. */ r: boolean; /** How far below the treads the ground may lie. */ deep: number };
/** Metres a tread may lie off the slope as surveyed, the least slope that needs steps, the least rise worth a flight, and the usual height of a step. */
const OFF = 0.11, FLAT_ = 0.09, LEAST = 0.26, RISE = 0.155, RUN = 0.29;

export function layOut(steps: NonNullable<World['steps']>, y: (x: number, z: number) => number): Laid[] {
  const out: Laid[] = [];
  for (const { p, w, m, n, r } of steps) {
    // Heights along the middle; the highest across the width, so that no ground shows on the treads.
    const s: { x: number; z: number; y: number; bend: boolean }[] = [];
    p.forEach((a, i) => {
      const b = p[i + 1] ?? a, c = p[i + 1] ? a : p[i - 1], e = p[i + 1] ?? a, l = Math.hypot(e[0] - c[0], e[1] - c[1]) || 1, ox = (-(e[1] - c[1]) / l) * w * 0.35, oz = ((e[0] - c[0]) / l) * w * 0.35, k = p[i + 1] ? Math.max(1, Math.round(l / 0.4)) : 1;
      for (let q = 0; q < k; q++) { const x = a[0] + ((b[0] - a[0]) * q) / k, z = a[1] + ((b[1] - a[1]) * q) / k; s.push({ x, z, y: Math.max(y(x, z), y(x + ox, z + oz) - 0.05, y(x - ox, z - oz) - 0.05), bend: q === 0 }); }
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
      const need = (h / RISE) * RUN; while (far(lo) < need && s[lo + step] && !s[lo].bend) lo += step;
      if (far(lo) < need && !s[lo + step]) { const a = s[hi], b = s[lo], l = far(lo) || 1, x = a.x + ((b.x - a.x) / l) * need, z = a.z + ((b.z - a.z) / l) * need; if (down) s.push({ x, z, y: y(x, z), bend: true }); else { s.unshift({ x, z, y: y(x, z), bend: true }); for (const q of pieces) { q[0]++; q[1]++; } } lo = down ? s.length - 1 : 0; }
      if (down) { pieces[k][1] = lo; while (pieces[k + 1] && pieces[k + 1][1] <= lo) pieces.splice(k + 1, 1); if (pieces[k + 1]) pieces[k + 1][0] = lo; }
      else { pieces[k][0] = lo; while (k && pieces[k - 1][0] >= lo) { pieces.splice(k - 1, 1); k--; } if (k) pieces[k - 1][1] = lo; }
    }
    const rises = pieces.map(([i, j]) => { const up = Math.abs(s[j].y - s[i].y), l = Math.hypot(s[j].x - s[i].x, s[j].z - s[i].z); return up / l < FLAT_ || up < 0.1 ? 0 : up; }), total = rises.reduce((a, b) => a + b, 0);
    if (total < LEAST) continue;
    const each = n && total / n > 0.09 && total / n < 0.23 ? total / n : RISE;
    pieces.forEach(([i, j], k) => {
      if (!rises[k]) return;
      let [a, b] = [s[i], s[j]]; if (b.y < a.y) [a, b] = [b, a];
      const high = rises[k] + 0.05; let deep = 0; for (let q = Math.min(i, j); q <= Math.max(i, j); q++) { const c = s[q], t = Math.hypot(c.x - a.x, c.z - a.z) / (Math.hypot(b.x - a.x, b.z - a.z) || 1); deep = Math.max(deep, a.y + (b.y - a.y) * t - c.y); }
      // Up to where no ground shows on the treads, whose tops lie half a step above the slope on average.
      let over = 0; for (let q = Math.min(i, j) + 1; q < Math.max(i, j); q++) { const c = s[q], t = Math.hypot(c.x - a.x, c.z - a.z) / (Math.hypot(b.x - a.x, b.z - a.z) || 1); over = Math.max(over, c.y - a.y - (b.y - a.y) * t); } over = Math.min(0.09, over);
      out.push({ a: [a.x, a.z, a.y - 0.02 + over], b: [b.x, b.z, b.y + 0.03 + over * 0.7], w, n: Math.max(1, Math.round(high / each), Math.ceil(high / 0.21)), m, r: !!r || total > 1.3, deep });
    });
  }
  return out;
}

const COLOUR = { stone: ['#8d8a84', '#97948d', '#85837f'].map(C), concrete: ['#a09d95', '#a6a39b', '#9a978f'].map(C), wood: ['#85765f', '#7a6c57', '#8f8069'].map(C) }, NOSE = C('#6b6965');

/** Each flight in the piece of the town that `at` gives for its place. */
export function drawSteps(flights: Laid[], at: (p: P2) => Mesher) {
  flights.forEach(({ a, b, w, n, m, r, deep }, f) => {
    const g = at([a[0], a[1]]), to = g.fine ?? g, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, rise = (b[2] - a[2]) / n, run = l / n;
    for (let i = 0; i < n; i++) {
      const y = a[2] + rise * (i + 1), t = (i + 0.5) * run, c = COLOUR[m][(i * 7 + f) % 3], x = a[0] + ux * t, z = a[1] + uz * t;
      if (m === 'wood') { for (const s of [-0.25, 0.25]) box(to, x + ux * run * s, z + uz * run * s, ux, uz, Math.min(0.15, run * 0.235), w / 2, y - 0.045, y, c, 0.3, STYLE.timber); continue; }
      // A block to each step, its front edge in shadow; long blocks of stone have joints.
      const blocks = m === 'stone' ? Math.max(1, Math.round(w / 1.4)) : 1;
      box(to, x + ux * 0.02, z + uz * 0.02, ux, uz, run / 2, w / 2 - 0.012, y - Math.max(0.45, rise + 0.25) - deep, y - 0.035, c.clone().multiplyScalar(0.86), 0.2, STYLE.plain);
      for (let q = 0; q < blocks; q++) { const o = ((q + 0.5) / blocks - 0.5) * w; box(to, x - uz * o + ux * 0.004, z + ux * o + uz * 0.004, ux, uz, run / 2 + 0.012, w / blocks / 2 - 0.004, y - 0.045, y, c.clone().multiplyScalar(0.95 + 0.1 * Math.abs(Math.sin(q * 3.1 + i * 1.7))), 0.2, STYLE.plain); }
      box(to, a[0] + ux * (i * run + 0.012), a[1] + uz * (i * run + 0.012), ux, uz, 0.012, w / 2 - 0.02, y - 0.062, y - 0.044, NOSE, 0.2, FLAT[0]);
    }
    if (m === 'wood') for (const o of [-w / 2 + 0.12, w / 2 - 0.12]) bar(to, [a[0] - uz * o, a[2] + rise - 0.13, a[1] + ux * o], [b[0] - uz * o, b[2] - 0.13, b[1] + ux * o], 0.04, 0.08, COLOUR.wood[1], STYLE.timber);
    if (r) for (const o of sidesOf(w)) {
      const p = (t: number, y: number) => [a[0] + ux * l * t - uz * o, a[2] + rise * 0.5 + (b[2] - a[2]) * t + y, a[1] + uz * l * t + ux * o], posts = Math.max(1, Math.round(l / 1.8));
      bar(to, p(0, 0.92), p(1, 0.92), 0.021, 0.021, STEEL, STYLE.metal);
      for (let k = 0; k <= posts; k++) { const q = p(k / posts, 0); box(to, q[0], q[2], ux, uz, 0.018, 0.018, q[1] - 0.25, q[1] + 0.92, STEEL, 0.2, STYLE.metal); }
    }
  });
}
/** Where the rails run, metres from the middle: on one side, on wide steps on both. */
const sidesOf = (w: number) => (w > 2.6 ? [-w / 2 + 0.07, w / 2 - 0.07] : [w / 2 - 0.07]);
/** Rails stop people. */
export const railLines = (flights: Laid[]): P2[][] => flights.filter((f) => f.r).flatMap(({ a, b, w }) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; return sidesOf(w).map((o): P2[] => [[a[0] + nx * o, a[1] + nz * o], [b[0] + nx * o, b[1] + nz * o]]); });

/** A bar with four sides between two points at any slope: half its thickness across and upright. */
function bar(m: Mesher, a: number[], b: number[], across: number, up: number, c: ReturnType<typeof C>, style: number) {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, ox = (-(b[2] - a[2]) / l) * across, oz = ((b[0] - a[0]) / l) * across, at = (p: number[], s: number, h: number) => [p[0] + ox * s, p[1] + up * h, p[2] + oz * s], s = [style, TEXTURE.plaster, 0.3];
  for (const [s0, h0, s1, h1] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) m.face([at(a, s0, h0), at(b, s0, h0), at(b, s1, h1), at(a, s1, h1)], c, s, false);
}
