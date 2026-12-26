// Across the bridge: the Cable Factory of 1941, the Dance House beside it, and the courthouse in the old Alko works.
import * as THREE from 'three';
import { addBuilding, type Mesher } from './buildings';
import type { Building } from './data';
import { DARK, Plan, portal } from './kit';
import { area, box } from './buildings';
import { baseOf, beam, C, cap, clockwise, FLAT, glass, ledge, METAL, outward, type P2, pane, type Side, side, sidesOf, sign, walls } from './shapes';
import { STYLE, TEXTURE } from './styles';
import type { Terrain } from './terrain';

const BEIGE = C('#9a9187'), RED = C('#7d4a3a'), BRICKS = [STYLE.plain, TEXTURE.brick, 0.4];
/** Metres east-south-east along the factory's south front, and north-north-east from it. Both come out of the map outline. */
const FACTORY = new Plan([1308.45, -457.62], [1413.47, -490.41]), at = (u: number, n: number): P2 => FACTORY.p(u, -n);
const block = (u0: number, u1: number, n0: number, n1: number): P2[] => clockwise([at(u0, n0), at(u1, n0), at(u1, n1), at(u0, n1)]);

/** Beige brick, wide windows between narrow ones, a red attic below the eaves, and stair towers above the roof. */
export function cableFactory(m: Mesher, b: Building, t: Terrain) {
  const all = outward(b), base = baseOf(all, t), low = Math.min(...all.map(([x, z]) => t.ground(x, z))) - 1.5, floor = 4.1, attic = base + 0.9 + floor * 5, top = attic + 3.1;
  // The Dance House stands on the north-east corner of the same outline.
  const cut = all.filter(([x, z]) => { const [u, v] = FACTORY.uv(x, z); return !(u > 145 && -v > 30) && !(u > 138 && -v > 60); });
  const from = cut.findIndex(([x, z]) => { const [u, v] = FACTORY.uv(x, z); return Math.hypot(u - 151.6, -v - 25.5) < 2; }), extra = [at(151.5, 36.2), at(139.2, 36.2), at(139.2, 63.8)], next = cut[(from + 1) % cut.length];
  // Which way round the outline runs decides on which side of that corner they go in.
  const after = Math.hypot(next[0] - extra[2][0], next[1] - extra[2][1]) < 40;
  cut.splice(after ? from + 1 : from, 0, ...(after ? extra : [...extra].reverse())); const ring = clockwise(cut);
  const holes = (b.i ?? []) as P2[][];
  for (const r of [ring, ...holes.map((h) => (area(h) < 0 ? h : [...h].reverse()))]) {
    walls(m, r, low, base + 0.9, C('#6f6a63'), STYLE.plain, TEXTURE.concrete);
    walls(m, r, base + 0.9, attic, BEIGE, STYLE.work, TEXTURE.brick, 4.3, floor, 0.3);
    walls(m, r, attic, top, RED, STYLE.work, TEXTURE.brick, 2.15, 3.1, 0.3);
  }
  ledge(m, ring, 0.12, attic - 0.16, attic + 0.02, C('#8f8371')); ledge(m, ring, 0.55, top - 0.16, top + 0.16, C('#54453d'), STYLE.sheet);
  const v2 = (r: P2[]) => r.map(([x, z]) => new THREE.Vector2(x, z)), flat = [ring, ...holes].flat();
  for (const f of THREE.ShapeUtils.triangulateShape(v2(ring), holes.map(v2))) m.face(f.map((i) => [flat[i][0], top + 0.05, flat[i][1]]), C('#4a4c4b'), [STYLE.roof, 0, 0.3]);
  // Stair towers and machine rooms, where the pictures from the air show them.
  for (const [u0, u1, n0, n1, h, dark] of [[27, 38, 41, 61, 5.2, 0], [60, 72, 40, 60, 5.2, 0], [56, 67, 5, 25, 5.2, 0], [116, 127, 2, 24, 5.2, 0], [33, 43, 8, 30, 2.6, 1], [100, 117, 44, 62, 3.4, 1], [8, 20, 6, 20, 3, 1]]) {
    const r = block(u0, u1, n0, n1); if (dark) { walls(m, r, top - 0.2, top + h, C('#4a5357'), STYLE.sheet, 0); cap(m, r, top + h, C('#3f4446'), STYLE.sheet); continue; }
    walls(m, r, top - 0.2, top + h, BEIGE, STYLE.work, TEXTURE.brick, 4, h, 0.3); ledge(m, r, 0.4, top + h - 0.1, top + h + 0.16, C('#54453d'), STYLE.sheet); cap(m, r, top + h + 0.05, C('#4a4c4b'));
  }
  const s = sidesOf(block(-1, 173.3, 0, 25.5)).sort((p, q) => q.at(1, 0, 0)[0] - p.at(1, 0, 0)[0])[0], [, end] = [0, s];
  // The banner on the end wall towards the square.
  pane(m, end, 14, 20.5, base + 9, attic + 1.6, 0.12, C('#2b3a86'), [STYLE.plain, 0, 0.2]); pane(m, end, 14.5, 20, base + 9.6, base + 13, 0.14, C('#3f9a5e'), [STYLE.plain, 0, 0.2]);
  const [x, h, z] = end.at(14.55, 0.15, attic + 0.2); sign(m, 'KAAPELI', x, h, z, end.dx, end.dz, 0.86, C('#e9e6dc'));
  // Ways in from the courts and at both ends.
  const court = holes.flatMap((h) => { const c = clockwise(h); return c.map((p, i) => side(p, c[(i + 1) % c.length], [2 * p[0] - c.reduce((v, q) => v + q[0], 0) / c.length, 2 * p[1] - c.reduce((v, q) => v + q[1], 0) / c.length])); }).filter((w) => w.len > 15);
  for (const w of [...court, ...sidesOf(ring).filter((q) => q.len > 60)]) for (const k of w.len > 60 ? [0.25, 0.75] : [0.5]) { const u = Math.round((w.len * k) / 4.3) * 4.3, p = w.at(u, 1.2, 0); portal(m, w, u, 2.9, t.ground(p[0], p[2]), C('#4a2f26')); }
  danceHouse(m, base);
}

/** Three faces: brushed steel to the south, rust to the east, and to the north a dark wall hung with round discs. */
function danceHouse(m: Mesher, base: number) {
  const H = base + 25.5, foot = base + 2.6, U0 = 171.5, U1 = 201.4, N0 = 36.4, N1 = 74.2, big = block(U0, U1, N0, N1), low = block(139.6, 181.4, 60, 87.2), LOW = base + 9.4, foyer = block(140, U0, 36.6, 60);
  walls(m, big, base - 1.5, foot, C('#1b1d1e'), STYLE.plain, TEXTURE.metal); walls(m, big, foot, H, C('#1e2122'), STYLE.plain, TEXTURE.metal); cap(m, big, H, C('#45494a'));
  const faces = sidesOf(big), dir = (dx: number, dz: number) => faces.map((s) => ({ s, k: -s.dz * dx + s.dx * dz })).sort((p, q) => q.k - p.k)[0].s;
  const south = dir(-FACTORY.uz * 1, FACTORY.ux), east = dir(FACTORY.ux, FACTORY.uz), north = dir(FACTORY.uz, -FACTORY.ux), west = dir(-FACTORY.ux, -FACTORY.uz);
  // Steel in long courses, no two quite alike.
  for (const s of [south, west]) for (let y = foot, k = 0; y < H - 0.05; y += 1.27, k++) for (let u = s === west ? 0 : -0.2 + ((k * 2.7) % 6) - 6; u < s.len + 0.2; u += 6) {
    const a = Math.max(-0.2, u), e = Math.min(s.len + 0.2, u + 5.985); if (e - a < 0.1) continue; const g = 0.60 + 0.07 * Math.sin(k * 12.9 + u * 3.7); beam(m, s, a, e, 0, 0.16, y + 0.012, Math.min(H + 0.3, y + 1.26), new THREE.Color(g, g * 1.01, g * 1.02), METAL);
  }
  // The screen of rust runs on past the corner and above the roof.
  for (let u = -1.6, k = 0; u < east.len + 0.4; u += 1.5, k++) { const g = 0.86 + 0.24 * Math.abs(Math.sin(k * 7.13)), top = H + 1.1 + (1 - Math.max(0, u) / east.len) * 1.6; for (const [y0, y1] of [[foot, foot + 7.4], [foot + 7.42, foot + 14.9], [foot + 14.92, top]]) beam(m, east, u, u + 1.485, 0.25, 0.42, y0, y1, C('#7a3f22').multiplyScalar(g * (0.95 + 0.1 * Math.sin(y0 + k))), [STYLE.plain, TEXTURE.concrete, 0.3 + (k % 5) * 0.13]); }
  beam(m, east, -0.2, east.len + 0.2, 0, 0.3, foot - 0.2, foot, DARK, METAL);
  // Discs on black.
  const discs = (s: typeof north, y0: number, y1: number) => {
    const step = 1.36, r = 0.56, black = C('#141617'); beam(m, s, 0, s.len, 0, 0.06, y0, y1, black, FLAT);
    for (let j = 0, y = y0 + 0.75; y < y1 - 0.5; y += step * 0.87, j++) for (let u = 0.8 + (j % 2) * step * 0.5; u < s.len - 0.5; u += step) {
      const g = 0.62 + 0.13 * Math.sin(u * 5.1 + y * 3.3), c = new THREE.Color(g, g, g * 0.985), tip = 0.05 * Math.sin(u * 2.3 + y * 1.7), p = (k: number, d = 0) => { const a = (k / 14) * Math.PI * 2, v = Math.sin(a) * r; return s.at(u + Math.cos(a) * r, 0.24 + tip * (v / r) - d, y + v); };
      m.face(Array.from({ length: 14 }, (_, k) => p(k)), c, METAL, false);
    }
  };
  discs(north, foot, H);
  walls(m, low, base - 1.5, LOW, C('#1b1d1e'), STYLE.plain, TEXTURE.metal); cap(m, low, LOW, C('#5c6440')); for (const s of sidesOf(low)) { const out = -s.dz * FACTORY.uz * 1 + s.dx * -FACTORY.ux; if (out > 0.9 || (s.dz * FACTORY.ux - s.dx * FACTORY.uz) > 0.9) { discs(s, base + 2.4, LOW - 0.1); glass(m, s, 0.4, s.len - 0.4, base, base + 2.3, 0.05, 1.6, 2.3, 0.6); } }
  walls(m, foyer, base - 1.5, LOW - 0.6, C('#33393b'), STYLE.glazed, 0, 2.1, 4.2, 0.6); cap(m, foyer, LOW - 0.6, C('#5c6440')); ledge(m, foyer, 0.12, LOW - 1, LOW - 0.55, DARK, STYLE.metal);
}

const onFront = (s: Side) => { const [x, , z] = s.at(NECTAR, 0, 0), [u, , v] = s.at(s.len - NECTAR, 0, 0); return Math.min(Math.hypot(x - 1165, z + 656), Math.hypot(u - 1165, v + 656)) < 3; };
const NECTAR = 65.3;
/** Nectar of Life by Gunnar Finne, 1938: five panels of dark clay in a row on bare brick, above four round windows and between two flagpoles (after the photo at hamhelsinki.fi). An impression, not a copy. */
function nectar(m: Mesher, s: Side, y: number) {
  const back = Math.hypot(s.at(NECTAR, 0, 0)[0] - 1165, s.at(NECTAR, 0, 0)[2] + 656) < 3, mid = back ? NECTAR : s.len - NECTAR, clay = C('#5d4a42'), dark = C('#4b3b35'), k = 1.05, foot = y + 7.3;
  beam(m, s, mid - 5.6, mid + 6.75, 0, 0.12, y + 4.05, y + 11.55, C('#ab7f70'), BRICKS);
  const disc = (u: number, v: number, r: number, o0: number, o1: number, c: THREE.Color, style = FLAT, wide = 1) => {
    const p = (i: number, o: number, q = r) => { const a = (i / 16) * Math.PI * 2; return s.at(u + Math.cos(a) * q * wide, o, v + Math.sin(a) * q); };
    m.face(Array.from({ length: 16 }, (_, i) => p(i, o1)), c, style, false); for (let i = 0; i < 16; i++) m.face([p(i, o0), p(i + 1, o0), p(i + 1, o1), p(i, o1)], c, style, false);
  };
  // A figure: legs or a long skirt, a leaning trunk, a head and two arms reaching to one side.
  const figure = (u: number, h: number, way: number, skirt: boolean) => {
    const body = (pts: [number, number][], o: number, c = clay) => { const at = pts.map(([a, b]) => s.at(u + a * way * h, 0.12 + o, foot + b * h)); m.face(way > 0 ? at : [...at].reverse(), c, FLAT, false); pts.forEach((q, i) => { const n = pts[(i + 1) % pts.length], e = (r: [number, number], d: number) => s.at(u + r[0] * way * h, 0.12 + d, foot + r[1] * h), side4 = [e(q, 0), e(n, 0), e(n, o), e(q, o)]; m.face(way > 0 ? side4 : side4.reverse(), dark, FLAT, false); }); };
    body(skirt ? [[-0.16, 0], [0.17, 0], [0.1, 0.52], [-0.1, 0.52]] : [[-0.13, 0], [0.13, 0], [0.09, 0.5], [-0.1, 0.5]], 0.1); body([[-0.1, 0.48], [0.1, 0.48], [0.14, 0.8], [0.02, 0.86], [-0.12, 0.8]], 0.13);
    body([[0.05, 0.7], [0.36, 0.56], [0.38, 0.62], [0.08, 0.79]], 0.17); body([[-0.02, 0.62], [0.32, 0.44], [0.34, 0.5], [0.02, 0.7]], 0.15, dark); disc(u + 0.05 * way * h, foot + 0.93 * h, 0.065 * h, 0.12, 0.27, clay);
  };
  const slab = (u0: number, u1: number, h0: number, h1: number, o: number, c = dark) => beam(m, s, mid + u0 * k, mid + u1 * k, 0.12, 0.12 + o, foot + h0, foot + h1, c, FLAT), at = (u: number) => mid + u * k;
  // One with a globe, two at a press, two at a vat, two under a vine, two with baskets.
  figure(at(-4.75), 1.75, 1, false); disc(at(-4.1), foot + 0.32, 0.32, 0.12, 0.28, dark);
  slab(-3.25, -1.45, 0, 1.55, 0.05); for (const u of [-3.1, -2.75, -2.4]) disc(at(u), foot + 0.75, 0.15, 0.17, 0.27, clay, FLAT, 0.7); figure(at(-2.0), 1.7, -1, false); figure(at(-1.6), 1.6, -1, false);
  slab(-0.9, 0.95, 0, 0.42, 0.14); figure(at(-0.5), 1.8, 1, true); figure(at(0.45), 1.8, -1, true); for (let i = 0; i < 4; i++) slab(0.7, 1.15, 0.05 + i * 0.12, 0.12 + i * 0.12, 0.18, clay);
  slab(1.6, 2.7, 0, 1.8, 0.05); figure(at(1.95), 1.75, 1, true); figure(at(2.45), 1.7, -1, true); for (let i = 0; i < 6; i++) disc(at(1.75 + 0.16 * i), foot + 1.72 - 0.06 * (i % 2), 0.08, 0.12, 0.26, clay);
  figure(at(3.65), 1.75, 1, true); figure(at(4.6), 1.75, -1, false); slab(3.85, 4.4, 0, 0.5, 0.2); disc(at(4.12), foot + 0.55, 0.25, 0.12, 0.3, clay, FLAT, 1.1);
  for (const u of [-3.9, -1.3, 1.3, 3.9]) { disc(at(u), y + 5.4, 0.42, 0.12, 0.16, C('#c9c4b6')); disc(at(u), y + 5.4, 0.33, 0.16, 0.165, C('#23292c'), [STYLE.metal, 0, 0.1]); }
  for (const u of [-3.0, 2.9]) { beam(m, s, at(u) - 0.04, at(u) + 0.04, 0.55, 0.63, y + 4.9, y + 11.4, C('#e6e4dd'), METAL); for (const v of [5.1, 7.6]) beam(m, s, at(u) - 0.03, at(u) + 0.03, 0.12, 0.6, y + v, y + v + 0.06, DARK, METAL); }
}

/** Courthouse, built 1937-40 for Alko: dark red brick in long rows of windows, a tower with a ladder of glass, copper lanterns on the roofs. */
export function courthouse(m: Mesher, b: Building, t: Terrain) {
  addBuilding(m, { ...b, m: 'brick', c: '#6d4c40', y: 1940, k: ['felt', b.h < 25 ? '#8f8674' : '#5b5954'] }, t, true);
  const ring = outward(b), y = baseOf(ring, t);
  for (const s of sidesOf(ring)) if (s.len > 3) beam(m, s, 0, s.len, 0, 0.09, y + b.h - 0.35, y + b.h + 0.3, C('#6b4a3d'), BRICKS);
  if (b.h > 40) for (const s of sidesOf(ring)) if (s.len > 8) {
    // The stairs behind panes of glass block, right up the tower.
    const u0 = s.len / 2 - 1.5; glass(m, s, u0, u0 + 3, y + 14, y + b.h - 4, 0.06, 0.6, 0.9, 0.35); for (const e of [u0 - 0.14, u0 + 3]) beam(m, s, e, e + 0.14, 0, 0.14, y + 14, y + b.h - 4, C('#c9c4b6'), FLAT);
    for (let k = 0; k <= 7; k++) { const h = y + 14 + ((b.h - 18) * k) / 7; beam(m, s, u0, u0 + 3, 0, 0.12, h - 0.06, h + 0.06, C('#c9c4b6'), FLAT); }
  }
  for (const s of sidesOf(ring)) if (s.len > 60 && onFront(s)) nectar(m, s, y);
  const lantern = (ax: number, az: number, bx: number, bz: number, w: number) => {
    const p = new Plan([ax, az], [bx, bz]), L = Math.hypot(bx - ax, bz - az), h = y + b.h, c = C('#6f9a88'), g = (u: number, v: number, q: number) => p.at(u, v, h + q);
    for (const s of p.sides(0, L, -w, w)) glass(m, s, 0, s.len, h, h + 1.1, 0, 1.2, 1.1, 0.5);
    for (const k of [-1, 1]) { m.face([g(-0.2, k * (w + 0.2), 1.1), g(L + 0.2, k * (w + 0.2), 1.1), g(L - w, 0, 2.7), g(w, 0, 2.7)], c, [STYLE.sheet, 0, 0.3], true, [[0, 0], [L, 0], [L - w, w], [w, w]]); m.face([g(k < 0 ? -0.2 : L + 0.2, -w - 0.2, 1.1), g(k < 0 ? -0.2 : L + 0.2, w + 0.2, 1.1), g(k < 0 ? w : L - w, 0, 2.7)], c, [STYLE.sheet, 0, 0.3]); }
  };
  const inside = (x: number, z: number) => { let n = 0; ring.forEach(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) n++; }); return n % 2 === 1; };
  if (inside(1200, -640)) { lantern(1189.5, -657, 1212, -626, 3.6); lantern(1210.5, -672, 1233, -641.5, 3.6); lantern(1260.5, -640, 1272.5, -650, 3); }
  // The round pavilion over the ramp in the yard.
  if (inside(1252, -726) && b.h < 9) { const N = 24, q = (k: number, r: number, h: number) => { const a = (k / N) * Math.PI * 2; return [1252 + Math.cos(a) * r, y + b.h + h, -726.6 + Math.sin(a) * r]; }; for (let k = 0; k < N; k++) m.face([q(k, 9.4, 0.1), q(k + 1, 9.4, 0.1), q(k + 1, 1.2, 1.7), q(k, 1.2, 1.7)], C('#4e5354'), [STYLE.sheet, 0, 0.3]); box(m, 1252, -726.6, 1, 0, 0.9, 0.9, y + b.h + 1.6, y + b.h + 2.5, C('#4e5354'), 0.3, STYLE.metal); }
}
