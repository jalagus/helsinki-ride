// The yard of Lauttasaari church: stairs of grey granite, ramps beside them, low walls and a pool with a boulder in it.
// Places and heights come with the map from tools/map/church.py.
import { box, type Mesher } from './buildings';
import { beam, C, cap, clockwise, type P2, side, walls } from './shapes';
import { STYLE, TEXTURE } from './styles';
import type { Terrain } from './terrain';

const GRANITE = C('#a9a7a1'), RISER = C('#5d5c59'), SMOOTH = C('#94938e'), STONE = [STYLE.plain, TEXTURE.concrete, 0.3];
/** The first of its stairs in the map's list. */
export const FIRST = 11;
const POOL: P2[] = [[-564.9, -182.5], [-555.1, -180.7], [-557.2, -170.7], [-566.9, -172.7]], WALLS: [P2, P2][] = [[[-562.4, -187.9], [-529.05, -181.05]], [[-555.25, -167.0], [-552.1, -180.0]]];

export function churchyard(m: Mesher, t: Terrain) {
  for (const { a, b, w, n } of t.flights.slice(FIRST)) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    if (!n) {
      // A ramp: one smooth slab with a kerb along both sides.
      const at = (s: number, o: number, y: number) => [a[0] + ux * s - uz * o, a[2] + ((b[2] - a[2]) * s) / l + y, a[1] + uz * s + ux * o], h = w / 2;
      m.face([at(0, -h, 0.03), at(l, -h, 0.03), at(l, h, 0.03), at(0, h, 0.03)], SMOOTH, STONE, true, [[0, 0], [l, 0], [l, w], [0, w]]);
      for (const e of [-1, 1]) { const o = e * (h - 0.06), p = [at(0, o - 0.06, 0.09), at(l, o - 0.06, 0.09), at(l, o + 0.06, 0.09), at(0, o + 0.06, 0.09)]; m.face(p, GRANITE, STONE); for (const f of [-1, 1]) { const q = [at(0, o + f * 0.06, -0.3), at(l, o + f * 0.06, -0.3), at(l, o + f * 0.06, 0.09), at(0, o + f * 0.06, 0.09)]; m.face(f > 0 ? q : q.reverse(), GRANITE, STONE, false); } }
      continue;
    }
    // Each step is a row of long blocks with a dark joint under its nose.
    const rise = (b[2] - a[2]) / n, run = l / n;
    for (let i = 0; i < n; i++) {
      const y = a[2] + rise * (i + 1), last = i === n - 1 ? 0.35 : 0, s0 = i * run, s1 = (i + 1) * run + last, mid = (s0 + s1) / 2, k = 0.93 + 0.12 * Math.abs(Math.sin(i * 5.7 + a[0]));
      box(m, a[0] + ux * (mid + 0.02), a[1] + uz * (mid + 0.02), ux, uz, (s1 - s0) / 2, w / 2 - 0.01, a[2] - 0.6, y - 0.05, RISER, 0.2, STYLE.plain);
      const s = side([a[0] - uz * (w / 2), a[1] + ux * (w / 2)], [a[0] + uz * (w / 2), a[1] - ux * (w / 2)], [a[0] + ux, a[1] + uz]), blocks = Math.max(1, Math.round(w / 1.7));
      for (let q = 0; q < blocks; q++) beam(m, s, (q * w) / blocks + 0.004, ((q + 1) * w) / blocks - 0.004, -s1, -s0 + 0.015, y - 0.05, y + (last ? 0.006 : 0), C('#a9a7a1').multiplyScalar(k * (0.96 + 0.08 * Math.abs(Math.sin(q * 3.1 + i)))), STONE);
    }
  }
  for (const [a, b] of WALLS) {
    const s = side(a, b, [a[0], a[1] - 9]), n = Math.round(s.len / 2.4);
    for (let k = 0; k < n; k++) { const u0 = (s.len * k) / n, u1 = (s.len * (k + 1)) / n, p = s.at((u0 + u1) / 2, 0, 0), y = t.ground(p[0], p[2]); beam(m, s, u0, u1 - 0.006, -0.25, 0.25, y - 0.5, y + 0.55, SMOOTH, STONE); beam(m, s, u0, u1 - 0.006, -0.29, 0.29, y + 0.55, y + 0.63, GRANITE, STONE); }
  }
  // The pool: a rim of slabs, dark water, and a boulder rising from the corner.
  const ring = clockwise(POOL), y = Math.max(...ring.map(([x, z]) => t.ground(x, z))), cx = ring.reduce((v, p) => v + p[0], 0) / 4, cz = ring.reduce((v, p) => v + p[1], 0) / 4;
  const inner = ring.map(([x, z]) => [cx + (x - cx) * 0.84, cz + (z - cz) * 0.84] as P2);
  walls(m, ring, y - 0.6, y + 0.32, SMOOTH, STYLE.plain, TEXTURE.concrete);
  ring.forEach((p, i) => { const q = ring[(i + 1) % 4], u = inner[i], v = inner[(i + 1) % 4]; m.face([[p[0], y + 0.32, p[1]], [q[0], y + 0.32, q[1]], [v[0], y + 0.32, v[1]], [u[0], y + 0.32, u[1]]], GRANITE, STONE); m.face([[u[0], y + 0.32, u[1]], [v[0], y + 0.32, v[1]], [v[0], y, v[1]], [u[0], y, u[1]]], SMOOTH, STONE); });
  cap(m, inner, y + 0.16, C('#182325'), STYLE.metal);
  const rock = (a: number, h: number): number[] => { const e = Math.sqrt(Math.max(0, 1 - (h / 1.25) ** 2)), r = e * (2.0 + 0.28 * Math.sin(a * 3 + 1) + 0.2 * Math.sin(a * 5 + h * 2) + 0.12 * Math.sin(a * 9 + h * 7)); return [-562.9 + Math.cos(a) * r, y + 0.05 + h + 0.08 * Math.sin(a * 4) * e, -179.3 + Math.sin(a) * r * 0.86]; };
  const heights = [0, 0.4, 0.75, 1.0, 1.17, 1.25], N = 22;
  for (let j = 1; j < heights.length; j++) for (let i = 0; i < N; i++) { const p = (i / N) * Math.PI * 2, q = ((i + 1) / N) * Math.PI * 2; m.face([rock(p, heights[j - 1]), rock(p, heights[j]), rock(q, heights[j]), rock(q, heights[j - 1])], C('#8d8378'), [STYLE.plain, TEXTURE.rock, 0.4]); }
}
