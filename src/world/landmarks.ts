// The buildings people know Lauttasaari by, modelled one by one from how they
// really look, on top of their true outlines from the map.
import * as THREE from 'three';
import { addBuilding, area, box, rectangle, STYLE, TEXTURE, type Mesher } from './buildings';
import type { Building } from './data';
import type { Terrain } from './terrain';

type P2 = [number, number];
const C = (c: string) => new THREE.Color(c);
const COPPER = C('#7f9c8c'), OLD_COPPER = C('#4a675c');

const outward = (b: Building) => (area(b.p) > 0 ? b.p : [...b.p].reverse()) as P2[];
const baseOf = (ring: P2[], t: Terrain) => { const g = ring.map(([x, z]) => t.ground(x, z)); return (Math.min(...g) + g.reduce((s, v) => s + v, 0) / g.length) / 2; };

/** Walls between two heights. `bay` and `floor` set windows or panes; heights inside the pattern count from `y0`. */
function walls(m: Mesher, ring: P2[], y0: number, y1: number | ((x: number, z: number) => number), c: THREE.Color, style: number, tex: number, bay = 0, floor = 3, seed = 0.31, skip?: (w: { nx: number; nz: number; len: number }) => boolean) {
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length], len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05) return;
    const nx = (bz - az) / len, nz = -(bx - ax) / len;
    if (skip?.({ nx, nz, len })) return;
    const b = bay ? len / Math.max(1, Math.round(len / bay)) : 0, steps = typeof y1 === 'number' ? 1 : Math.ceil(len / 1.5);
    const top = (x: number, z: number) => (typeof y1 === 'number' ? y1 : y1(x, z));
    for (let s = 0; s < steps; s++) {
      const u0 = (len * s) / steps, u1 = (len * (s + 1)) / steps, p = (u: number): P2 => [ax + ((bx - ax) * u) / len, az + ((bz - az) * u) / len];
      const [p0, p1] = [p(u0), p(u1)], h0 = top(...p0), h1 = top(...p1);
      m.quad([[p0[0], y0, p0[1]], [p0[0], h0, p0[1]], [p1[0], h1, p1[1]], [p1[0], y0, p1[1]]], [nx, 0, nz], c,
        [[u0, 0.001, b, floor], [u0, h0 - y0, b, floor], [u1, h1 - y0, b, floor], [u1, 0.001, b, floor]], [style, tex, seed]);
    }
  });
}

function cap(m: Mesher, ring: P2[], y: number, c: THREE.Color, style: number = STYLE.roof, up = true) {
  const v = ring.map(([x, z]) => new THREE.Vector2(x, z));
  for (const t of THREE.ShapeUtils.triangulateShape(v, [])) m.face((up ? t : [...t].reverse()).map((i) => [ring[i][0], y, ring[i][1]]), c, [style, 0, 0.2], up);
}

/** The outline moved outwards by `o` metres. */
function grow(ring: P2[], o: number): P2[] {
  return ring.map((p, i) => {
    const a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length];
    const n = ([x0, z0]: P2, [x1, z1]: P2) => { const l = Math.hypot(x1 - x0, z1 - z0) || 1; return [(z1 - z0) / l, -(x1 - x0) / l]; };
    const [n0, n1] = [n(a, p), n(p, b)], sx = n0[0] + n1[0], sz = n0[1] + n1[1], k = Math.max(0.3, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
    return [p[0] + (sx * o) / k, p[1] + (sz * o) / k];
  });
}

/** A ledge running round the building. */
function ledge(m: Mesher, ring: P2[], o: number, y0: number, y1: number, c: THREE.Color, style = STYLE.plain) {
  const out = grow(ring, o);
  walls(m, out, y0, y1, c, style, 0);
  ring.forEach((p, i) => {
    const k = (i + 1) % ring.length;
    m.face([[p[0], y1, p[1]], [ring[k][0], y1, ring[k][1]], [out[k][0], y1, out[k][1]], [out[i][0], y1, out[i][1]]], c, [style, 0, 0.2]);
    m.face([[p[0], y0, p[1]], [out[i][0], y0, out[i][1]], [out[k][0], y0, out[k][1]], [ring[k][0], y0, ring[k][1]]], c, [style, 0, 0.2], false);
  });
}

/** Letters made of strokes on a grid 4 wide and 6 high. */
const STROKES: Record<string, string> = {
  A: '00-26-40 12-32', B: '00-06-36-44-33-03 33-42-30-00', E: '40-00-06-46 03-33', I: '20-26', J: '46-41-30-10-01', K: '00-06 03-46 13-40', L: '06-00-40', M: '00-06-23-46-40', N: '00-06-40-46', O: '10-01-05-16-36-45-41-30-10',
  R: '00-06-36-45-44-33-03 23-40', S: '01-10-30-41-42-33-13-04-05-16-36-45', T: '06-46 26-20', U: '06-01-10-30-41-46',
};
function sign(m: Mesher, text: string, x: number, y: number, z: number, dx: number, dz: number, size: number, c: THREE.Color) {
  const u = size / 6, thick = u * 0.42;
  [...text].forEach((ch, i) => {
    for (const line of (STROKES[ch] ?? '').split(' ').filter(Boolean)) {
      const pts = line.split('-').map(([a, b]) => [Number(a) * u + i * u * 5.6, Number(b) * u]);
      for (let k = 1; k < pts.length; k++) {
        const [[a0, b0], [a1, b1]] = [pts[k - 1], pts[k]], l = Math.hypot(a1 - a0, b1 - b0) || 1, sx = ((a1 - a0) / l) * thick, sy = ((b1 - b0) / l) * thick;
        const q = ([[a0 - sx - sy, b0 - sy + sx], [a1 + sx - sy, b1 + sy + sx], [a1 + sx + sy, b1 + sy - sx], [a0 - sx + sy, b0 - sy - sx]]);
        const at = (o: number) => q.map(([a, b]) => [x + dx * a + dz * o, y + b, z + dz * a - dx * o]);
        m.face(at(0.12), c, [STYLE.metal, 0, 0.2], false);
        const [f, g] = [at(0.12), at(0)];
        for (let e = 0; e < 4; e++) m.face([f[e], f[(e + 1) % 4], g[(e + 1) % 4], g[e]], c, [STYLE.metal, 0, 0.2], false);
      }
    }
  });
}

/** Church of 1958 by Keijo Petäjä: white walls, a hall of glass under a copper edge. */
function church(m: Mesher, b: Building, t: Terrain) {
  const ring = outward(b), base = baseOf(ring, t), low = Math.min(...ring.map(([x, z]) => t.ground(x, z))) - 1.5, white = C('#d9d4c6');
  if (b.h > 12) {
    walls(m, ring, low, base + 4.6, white, STYLE.plain, TEXTURE.concrete, 2.4, 1.2);
    walls(m, ring, base + 4.6, base + 13.6, OLD_COPPER, STYLE.glazed, 0, 1.25, 3.0, 0.42);
    ledge(m, ring, 0.35, base + 4.45, base + 4.65, COPPER, STYLE.metal);
    ledge(m, ring, 0.45, base + 13.6, base + 15.1, COPPER, STYLE.sheet);
    cap(m, grow(ring, 0.45), base + 15.1, COPPER, STYLE.sheet);
    // Slim copper posts in front of the glass.
    ring.forEach(([ax, az], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length], len = Math.hypot(bx - ax, bz - az), n = Math.round(len / 2.5);
      if (len > 5) for (let k = 1; k < n; k++) { const u = k / n, dx = (bx - ax) / len, dz = (bz - az) / len; box(m, ax + (bx - ax) * u + dz * 0.12, az + (bz - az) * u - dx * 0.12, dx, dz, 0.07, 0.12, base + 4.6, base + 13.6, COPPER, 0.2, STYLE.metal); }
    });
    return;
  }
  const h = Math.min(b.h, 5.4);
  walls(m, ring, low, base + 0.9, white, STYLE.plain, TEXTURE.concrete, 2.4, 1.2);
  walls(m, ring, base + 0.9, base + h - 0.7, C('#cfc9ba'), STYLE.work, TEXTURE.pebble, 3, h - 1.6, 0.42);
  ledge(m, ring, 0.5, base + h - 0.7, base + h, COPPER, STYLE.sheet);
  cap(m, grow(ring, 0.5), base + h, COPPER, STYLE.sheet);
}

function bellTower(m: Mesher, b: Building, t: Terrain) {
  const [cx, cz] = [-543.95, -170.55], ux = 0.978, uz = 0.21, base = t.ground(cx, cz), white = C('#d9d4c6'), H = 40;
  void b;
  for (const s of [-1, 1]) {
    const x = cx - uz * s * 1.9, z = cz + ux * s * 1.9;
    // Concrete below, copper above; joints every 2.4 m.
    for (let y = -2; y < H - 8; y += 2.4) box(m, x, z, ux, uz, 2.55, 0.48, base + y + 0.03, base + Math.min(H - 8, y + 2.4), white, 0.31, STYLE.plain);
    box(m, x, z, ux, uz, 2.5, 0.42, base - 2, base + H - 8, C('#8d897d'), 0.31, STYLE.plain);
    box(m, x, z, ux, uz, 2.3, 0.40, base + H - 8, base + H, COPPER, 0.2, STYLE.sheet);
  }
  for (let y = 1.4; y < H - 0.6; y += 0.62) box(m, cx + ux * 1.9, cz + uz * 1.9, uz, -ux, 1.45, 0.05, base + y, base + y + (Math.round(y / 0.62) % 4 ? 0.07 : 0.24), y % 3 < 1 ? COPPER : OLD_COPPER, 0.2, STYLE.metal);
  for (const o of [-0.7, 0, 0.7]) box(m, cx + ux * 2 - uz * o, cz + uz * 2 + ux * o, ux, uz, 0.07, 0.06, base, base + H + (o ? 0.4 : 9), COPPER, 0.2, STYLE.metal);
  for (let y = 4; y < H; y += 5.2) box(m, cx, cz, ux, uz, 2.1, 1.45, base + y, base + y + 0.18, C('#a7a295'), 0.2);
  // Bells behind the bars, and the double cross on its mast.
  for (const y of [H - 7, H - 4.2]) box(m, cx, cz, ux, uz, 0.6, 0.6, base + y, base + y + 1.3, C('#6b5a35'), 0.2, STYLE.metal);
  for (const [y, w] of [[H + 6.6, 1.7], [H + 7.7, 1.1]]) box(m, cx + ux * 2, cz + uz * 2, -uz, ux, w, 0.09, base + y, base + y + 0.24, COPPER, 0.2, STYLE.metal);
}

/** Koivusaari metro station: glass hall under a roof like an upturned boat. */
function koivusaari(m: Mesher, b: Building, t: Terrain) {
  const ring = outward(b), base = baseOf(ring, t), low = base - 2.5, q = rectangle(ring), hl = q.l + 3, hw = q.w + 3;
  const roofAt = (s: number, k: number) => { const a = (s / hl + 0.12) / 1.12; return base + 3.6 + 5.6 * Math.max(0, 1 - a * a) - 1.5 * (k / hw) ** 2; };
  const roofOver = (x: number, z: number) => { const dx = x - q.cx, dz = z - q.cz; return roofAt(dx * q.ux + dz * q.uz, -dx * q.uz + dz * q.ux); };
  walls(m, ring, low, base + 0.5, C('#77736c'), STYLE.plain, TEXTURE.rock);
  walls(m, ring, base + 0.5, (x, z) => roofOver(x, z) - 0.3, C('#50585b'), STYLE.glazed, 0, 1.8, 2.6, 0.12);
  const at = (s: number, k: number, d = 0) => [q.cx + q.ux * s - q.uz * k, roofAt(s, k) + d, q.cz + q.uz * s + q.ux * k];
  const N = 26, M = 10, zinc = C('#8d9698'), slat = C('#7a5c40');
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const s0 = -hl + (2 * hl * i) / N, s1 = -hl + (2 * hl * (i + 1)) / N, k0 = -hw + (2 * hw * j) / M, k1 = -hw + (2 * hw * (j + 1)) / M, uv = [[s0, k0], [s1, k0], [s1, k1], [s0, k1]];
    m.face([at(s0, k0), at(s1, k0), at(s1, k1), at(s0, k1)], zinc, [STYLE.sheet, 0, 0.2], true, uv);
    m.face([at(s0, k0, -0.3), at(s0, k1, -0.3), at(s1, k1, -0.3), at(s1, k0, -0.3)], slat, [STYLE.plain, TEXTURE.wood, 0.2], false, [[k0, s0], [k1, s0], [k1, s1], [k0, s1]]);
  }
  const edge = (p: number[][]) => { for (let i = 1; i < p.length; i++) { const [a, c] = [p[i - 1], p[i]]; m.face([a, c, [c[0], c[1] - 0.32, c[2]], [a[0], a[1] - 0.32, a[2]]], zinc, [STYLE.metal, 0, 0.2], false); } };
  for (const k of [-hw, hw]) edge(Array.from({ length: N + 1 }, (_, i) => at(-hl + (2 * hl * i) / N, k)));
  for (const s of [-hl, hl]) edge(Array.from({ length: M + 1 }, (_, j) => at(s, -hw + (2 * hw * j) / M)));
  // Ribs over the roof and leaning steel props at the eaves.
  for (let i = 1; i < 12; i++) for (let j = 0; j < M; j++) {
    const s = -hl + (2 * hl * i) / 12, a = at(s, -hw + (2 * hw * j) / M, 0.22), c = at(s, -hw + (2 * hw * (j + 1)) / M, 0.22);
    m.face([a, c, [c[0], c[1] - 0.3, c[2]], [a[0], a[1] - 0.3, a[2]]], C('#6d7577'), [STYLE.metal, 0, 0.2], false);
  }
  for (const k of [-1, 1]) for (let i = 0; i < 6; i++) { const p = at(-hl * 0.8 + (hl * 1.6 * i) / 5, k * (hw - 0.6)); box(m, p[0], p[2], q.ux, q.uz, 0.09, 0.09, base - 2, p[1] - 0.2, C('#5b6366'), 0.2, STYLE.metal); }
  metroSign(m, q.cx + q.ux * (hl + 1), base, q.cz + q.uz * (hl + 1), -q.uz, q.ux);
}

function metroSign(m: Mesher, x: number, y: number, z: number, dx: number, dz: number) {
  box(m, x, z, dx, dz, 0.07, 0.07, y - 0.5, y + 4.4, C('#53585b'), 0.2, STYLE.metal);
  box(m, x, z, dx, dz, 0.55, 0.09, y + 3.3, y + 4.4, C('#d9541e'), 0.2, STYLE.metal);
  for (const s of [1, -1]) sign(m, 'M', x - dx * s * 0.27 + dz * s * 0.06, y + 3.45, z - dz * s * 0.27 - dx * s * 0.06, dx * s, dz * s, 0.8, C('#f2f2ee'));
}

/** Lauttis: homes in white blocks on top of a dark brick shopping centre. */
function lauttis(m: Mesher, b: Building, t: Terrain) {
  const ring = outward(b), base = baseOf(ring, t), low = base - 2.5, dark = C('#454346'), P = 5.4;
  walls(m, ring, low, base, dark, STYLE.plain, TEXTURE.brick);
  walls(m, ring, base, base + P, dark, STYLE.work, TEXTURE.brick + 16 * 3, 3.8, P + 0.4, 0.77);
  if (b.p.length > 100) { ledge(m, ring, 0.08, base + P, base + P + 0.9, dark, STYLE.metal); cap(m, ring, base + P + 0.6, C('#55565a')); return; }
  addBuilding(m, { ...b, lo: P, y: 2016, m: 'plaster', c: '#e9e7e1', b: ['glass', '#a9bcc0'] }, t);
  if (b.h > 18) {
    // The name over the side facing the main street.
    const long = ring.map((p, i) => { const e = ring[(i + 1) % ring.length], len = Math.hypot(e[0] - p[0], e[1] - p[1]); return { p, len, dx: (e[0] - p[0]) / len, dz: (e[1] - p[1]) / len }; }).sort((a, c) => c.dx * c.len - a.dx * a.len);
    const w = long[0];
    if (w.len > 9) { sign(m, 'LAUTTIS', w.p[0] + w.dx * (w.len / 2 - 3) + w.dz * 0.1, base + P - 1.15, w.p[1] + w.dz * (w.len / 2 - 3) - w.dx * 0.1, w.dx, w.dz, 0.95, C('#f2f1ec')); metroSign(m, w.p[0] + w.dz * 3, base, w.p[1] - w.dx * 3, w.dx, w.dz); }
  }
}

/** A low hipped roof that follows the outline in and out: eaves, slopes, and a flat top where they meet. */
function hipped(m: Mesher, ring: P2[], y: number, c: THREE.Color, deep = 4.2, rise = 2.1) {
  const eave = grow(ring, 0.55), top = grow(ring, -deep), slope = Math.hypot(deep + 0.55, rise);
  ledge(m, ring, 0.55, y - 0.16, y, C('#d9d2bd'));
  eave.forEach(([ax, az], i) => {
    const k = (i + 1) % eave.length, [bx, bz] = eave[k], [cx, cz] = top[k], [dx, dz] = top[i], len = Math.hypot(bx - ax, bz - az);
    m.face([[ax, y, az], [bx, y, bz], [cx, y + rise, cz], [dx, y + rise, dz]], c, [STYLE.sheet, 0, 0.2], true, [[0, 0], [len, 0], [len - deep, slope], [deep, slope]]);
  });
  cap(m, top, y + rise, c, STYLE.sheet);
}

/** The manor of 1837: yellow render, white bands, a small portico. */
function manor(m: Mesher, b: Building, t: Terrain) {
  const ring = outward(b), base = baseOf(ring, t), trim = C('#e6dfca'), top = base + 8.6;
  addBuilding(m, { ...b, h: 8.6, f: 2, m: 'plaster', c: '#dcc287', k: ['felt', '#3f4244'], r: 'flat', u: 'home', b: undefined, y: 1837 }, t);
  hipped(m, ring, top + 0.08, C('#3f4346'));
  ledge(m, ring, 0.10, base + 4.55, base + 4.85, trim); ledge(m, ring, 0.07, base + 5.3, base + 5.42, trim); ledge(m, ring, 0.22, top - 0.45, top - 0.12, trim); ledge(m, ring, 0.12, top - 0.8, top - 0.6, trim);
  const w = ring.map((p, i) => { const e = ring[(i + 1) % ring.length], len = Math.hypot(e[0] - p[0], e[1] - p[1]); return { p, len, dx: (e[0] - p[0]) / len, dz: (e[1] - p[1]) / len }; }).sort((a, c) => c.len - a.len)[0];
  const at = (u: number, o: number): P2 => [w.p[0] + w.dx * u + w.dz * o, w.p[1] + w.dz * u - w.dx * o], mid = w.len / 2;
  for (const u of [mid - 1.6, mid + 1.6]) { const [x, z] = at(u, 1.7); box(m, x, z, w.dx, w.dz, 0.17, 0.17, base - 0.5, base + 3.5, trim, 0.2); box(m, x, z, w.dx, w.dz, 0.25, 0.25, base + 3.3, base + 3.5, trim, 0.2); }
  { const [x, z] = at(mid, 0.95); box(m, x, z, w.dx, w.dz, 2.05, 1.0, base + 3.5, base + 3.95, trim, 0.2); for (let k = -6; k <= 6; k++) { const [a, c] = at(mid + k * 0.3, 1.85); box(m, a, c, w.dx, w.dz, 0.04, 0.04, base + 3.95, base + 4.75, C('#3c3f40'), 0.2, STYLE.metal); } const [a, c] = at(mid, 1.85); box(m, a, c, w.dx, w.dz, 2.0, 0.05, base + 4.75, base + 4.82, C('#3c3f40'), 0.2, STYLE.metal); }
  // Small gables over the upper windows.
  for (const v of ring.map((p, i) => { const e = ring[(i + 1) % ring.length], len = Math.hypot(e[0] - p[0], e[1] - p[1]); return { p, len, dx: (e[0] - p[0]) / len, dz: (e[1] - p[1]) / len }; })) {
    const n = Math.max(1, Math.round(v.len / 3.3)), bay = v.len / n;
    if (v.len > 8) for (let k = 0; k < n; k++) {
      const q = (u: number, h: number, o: number) => [v.p[0] + v.dx * u + v.dz * o, base + h, v.p[1] + v.dz * u - v.dx * o], u = (k + 0.5) * bay, o = 0.16;
      m.face([q(u - 0.95, 7.55, o), q(u, 7.95, o), q(u + 0.95, 7.55, o)], trim, [STYLE.plain, 0, 0.2], false);
      m.face([q(u - 0.95, 7.55, 0), q(u, 7.95, 0), q(u, 7.95, o), q(u - 0.95, 7.55, o)], trim, [STYLE.plain, 0, 0.2]); m.face([q(u, 7.95, 0), q(u + 0.95, 7.55, 0), q(u + 0.95, 7.55, o), q(u, 7.95, o)], trim, [STYLE.plain, 0, 0.2]);
    }
  }
}

/** Bay windows up the corners, as on the first blocks of flats by the bridge. */
function bays(m: Mesher, b: Building, t: Terrain, c: string) {
  const f = Math.max(b.f, 6), h = f * 3 + 1;
  addBuilding(m, { ...b, h, f, c, m: 'render', y: 1939 }, t);
  const ring = outward(b), base = baseOf(ring, t), floor = (h - 1) / f;
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length], len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
    if (len < 9) return;
    for (const u of len > 20 ? [2.6, len - 2.6] : [len / 2]) {
      const at = (s: number, o: number): P2 => [ax + dx * (u + s) + dz * o, az + dz * (u + s) - dx * o], r: P2[] = [at(-1.6, -0.1), at(-1.6, 0.75), at(1.6, 0.75), at(1.6, -0.1)].reverse(), y0 = base + 1 + floor;
      const face = area(r) > 0 ? r : [...r].reverse();
      walls(m, face, y0, base + h - 0.6, C(c), STYLE.home, TEXTURE.render + 16, 3.2, floor, 0.52);
      cap(m, face, y0, C(c), STYLE.plain, false); cap(m, face, base + h - 0.6, C('#54585a'), STYLE.sheet);
    }
  });
}

/** The Accordion House: every flat steps back from the next, each with a green balcony. */
function accordion(m: Mesher, b: Building, t: Terrain) {
  addBuilding(m, { ...b, m: 'plaster', c: '#d9d1bd', y: 1940, b: ['metal', '#43604c'] }, t);
  const ring = outward(b), base = baseOf(ring, t), green = C('#43604c'), floor = (b.h - 1) / b.f;
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length], len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
    if (len < 3.2 || len > 5.2) return;
    for (let f = 1; f < b.f; f++) { const u = len * 0.5, x = ax + dx * u + dz * 0.42, z = az + dz * u - dx * 0.42, y = base + 1 + f * floor; box(m, x, z, dx, dz, 0.95, 0.42, y - 0.14, y, C('#c4bfb1'), 0.2); box(m, x + dz * 0.40, z - dx * 0.40, dx, dz, 0.95, 0.03, y, y + 0.95, green, 0.2, STYLE.metal); for (const e of [-0.92, 0.92]) box(m, x + dx * e, z + dz * e, dx, dz, 0.03, 0.42, y, y + 0.95, green, 0.2, STYLE.metal); }
  });
}

/** Salmisaari power station: A of brown brick from the fifties, B banded brick with a dark boiler house. */
function power(m: Mesher, b: Building, t: Terrain) {
  const ring = outward(b), base = baseOf(ring, t), low = base - 2;
  if (b.n === 'Salmisaari B') {
    const brick = C('#9a5a42'), H = 27;
    walls(m, ring, low, base + H, brick, STYLE.plain, TEXTURE.brick);
    cap(m, ring, base + H, C('#55524f'));
    for (let y = 3; y < H; y += 3.4) ledge(m, ring, 0.05, base + y, base + y + 0.42, C('#cdbfa9'));
    const q = rectangle(ring);
    for (const [s, k, l, w, h] of [[-0.1, 0.05, 0.42, 0.36, 16], [0.3, -0.1, 0.18, 0.3, 11]]) {
      const x = q.cx + q.ux * q.l * s - q.uz * q.w * k, z = q.cz + q.uz * q.l * s + q.ux * q.w * k;
      for (let j = 0; j < 4; j++) box(m, x, z, q.ux, q.uz, q.l * l - (j % 2) * 0.25, q.w * w - (j % 2) * 0.25, base + H - 0.2 + (h * j) / 4, base + H + (h * (j + 1)) / 4, C('#4b2f2a'), 0.2, STYLE.metal);
    }
    return;
  }
  const c = b.h > 30 ? '#7b513e' : '#855643';
  if (b.h > 30) {
    walls(m, ring, low, base + b.h - 7, C(c), STYLE.plain, TEXTURE.brick); walls(m, ring, base + b.h - 7, base + b.h, C(c), STYLE.work, TEXTURE.brick, 4.2, 3.5, 0.66);
    ledge(m, ring, 0.25, base + b.h - 0.3, base + b.h + 0.2, C('#6d6862'), STYLE.metal); cap(m, ring, base + b.h, C('#55524f'));
  } else addBuilding(m, { ...b, m: 'brick', c, y: 1940, f: Math.max(1, Math.round(b.h / 6.5)) }, t);
}

const BY_NAME: Record<string, (m: Mesher, b: Building, t: Terrain) => void> = {
  'Lauttasaaren kirkko': church, 'Koivusaaren metroasema': koivusaari, Lauttis: lauttis, 'Lauttasaaren kartano': manor, Haitaritalo: accordion,
  Urhonlinna: (m, b, t) => (b.h > 8 ? bays(m, b, t, '#8d7a66') : addBuilding(m, b, t)),
  'Punainen huvila': (m, b, t) => addBuilding(m, { ...b, m: 'wood', c: '#7d2a22', k: ['felt', '#3c3b3b'], y: 1920 }, t),
  Kaapelitehdas: (m, b, t) => addBuilding(m, { ...b, m: 'brick', c: '#9c6349', y: 1941 }, t),
  'Salmisaari B': power, 'Salmisaari A (Salmisaaren höyryvoima-asema)': power,
};

/** Chimneys: the older one is brown brick, the tall one bare concrete. */
export const stackLook = (x: number, z: number) => (Math.hypot(x - 1320, z + 785) < 20 ? '#8a5d4b' : Math.hypot(x - 212, z - 364) < 20 ? '#9c6a52' : '#b3a994');

/** Build it by hand if it is a landmark. Chimneys mapped as buildings are drawn with the other stacks. */
export function landmark(m: Mesher, b: Building, t: Terrain): boolean {
  if (b.h > 55) { if (Math.hypot(b.p[0][0] + 545, b.p[0][1] + 170) < 8) bellTower(m, b, t); return true; }
  const make = b.n ? BY_NAME[b.n] : undefined;
  make?.(m, b, t);
  return !!make;
}
