// Two brick buildings of long ribbons of windows, after photos (Wikimedia Commons) and the city's aerial photo: the library and the big school on Lauttasaari. The register gives their parts; outlines here are those without its slivers.
import * as THREE from 'three';
import type { Mesher } from './buildings';
import type { Building } from './data';
import { look, type Look, plinth } from './kit';
import { pierced } from './manor';
import { baseOf, beam, C, cap, FLAT, glass, ledge, METAL, outward, type P2, pane, type Side, sidesOf, sign } from './shapes';
import { STYLE, TEXTURE } from './styles';
import type { Terrain } from './terrain';

/** From and to along the wall, bottom, top. */
type Band = [number, number, number, number];
const BLIND = C('#d9d3c2'), RIM = C('#8a3a2b'), FELT = C('#4a4b4c'), SHEET = C('#dcdbd5'), PALE = C('#e2e0d8'), CONCRETE = C('#8f8c85');

/** A wall with ribbons of windows: panes about `bay` wide between posts, blinds down behind some of them. */
function ribbons(m: Mesher, s: Side, y0: number, y1: number, bands: Band[], l: Look, bay: number, sill = C('#6d7274')) {
  const deep = l.deep ?? 0.13, f = m.fine ?? m; pierced(m, s, y0, y1, bands.map(([u0, u1, lo, hi]) => ({ u0, u1, y0: lo, y1: hi })), l.c, l.style, deep);
  bands.forEach(([u0, u1, lo, hi], k) => {
    const n = Math.max(1, Math.round((u1 - u0) / bay)), w = (u1 - u0) / n; glass(m, s, u0, u1, lo, hi, -deep, w, hi - lo, 0.15 + ((k * 0.31 + s.len * 0.17) % 0.7));
    for (const y of [lo, hi - 0.08]) beam(m, s, u0, u1, -deep, -deep + 0.07, y, y + 0.08, l.frame, METAL);
    for (let i = 0; i <= n; i++) { const u = Math.min(u1 - 0.09, Math.max(u0, u0 + i * w - 0.045)); beam(m, s, u, u + 0.09, -deep, -deep + 0.07, lo, hi, l.frame, METAL); }
    for (let i = 0; i < n; i++) if ((i * 7 + k * 3 + Math.round(s.len * 5)) % 11 < 3) pane(m, s, u0 + i * w + 0.045, u0 + (i + 1) * w - 0.045, lo + ((i * 5) % 3) * (hi - lo) * 0.2, hi - 0.08, -deep + 0.02, BLIND, FLAT);
    beam(f, s, u0 - 0.04, u1 + 0.04, 0, 0.06, lo - 0.05, lo, sill, METAL);
  });
}
/** The highest ground along a piece of wall. */
const along = (t: Terrain, s: Side, u0: number, u1: number) => { let y = -Infinity; for (let i = 0; i <= 4; i++) { const p = s.at(u0 + ((u1 - u0) * i) / 4, 0.7, 0); y = Math.max(y, t.ground(p[0], p[2])); } return y; };
/** Lines of raised letters, their middle at `u`. */
const letters = (m: Mesher, s: Side, text: string, u: number, y: number, size: number, c: THREE.Color, o = 0.1) => { const w = (text.length * 5.6 - 1.6) * (size / 6), [x, h, z] = s.at(u - w / 2, o, y); sign(m, text, x, h, z, s.dx, s.dz, size, c); };
const lowest = (ring: P2[], t: Terrain) => Math.min(...ring.map(([x, z]) => t.ground(x, z)));

/** The library and youth house of 1986: one floor of dark red brick under a white edge, windows in white frames, the way in at a corner cut out of the north end. */
export function library(m: Mesher, b: Building, t: Terrain) {
  const ring = outward(b), base = baseOf(ring, t), top = base + b.h, l = look('#77493f', TEXTURE.brick, '#dedcd4'), low = lowest(ring, t) - 1.2, f = m.fine ?? m, white = C('#dedcd4');
  for (const s of sidesOf(ring)) {
    if (s.len < 0.3) continue;
    const mid = s.at(s.len / 2, 0, 0), entry = Math.hypot(mid[0] - 204.2, mid[2] + 170.5) < 1.5, bands: Band[] = [], g = along(t, s, 0, s.len);
    if (entry) {
      // Two leaves of dark red under a pane, with a yellow panel beside them.
      const u = s.len / 2, y = Math.max(base, g) + 0.05; bands.push([u - 1.45, u + 1.45, y, y + 2.75]); ribbons(m, s, base - 0.1, top, bands, l, 0.95);
      for (const k of [-1, 0]) { beam(m, s, u - 0.45 + k * 0.95, u + 0.4 + k * 0.95, -0.12, -0.05, y + 0.06, y + 2.05, C('#5a2320'), [STYLE.plain, TEXTURE.wood, 0.3]); beam(f, s, u - 0.35 + k * 0.95, u + 0.3 + k * 0.95, -0.06, -0.02, y + 0.95, y + 1.0, C('#c9ccce'), METAL); }
      beam(m, s, u + 0.55, u + 1.38, -0.12, -0.05, y + 0.06, y + 2.05, C('#d9a92e'), FLAT); beam(m, s, u - 1.5, u + 1.5, -0.13, 0.02, y + 2.05, y + 2.15, white, METAL);
      letters(f, s, 'KIRJASTO', s.len / 2, y + 3.55, 0.34, white); letters(f, s, 'BIBLIOTEK', s.len / 2, y + 3.05, 0.34, white);
    } else {
      // Pieces of six metres with brick between them; now and then one reaches down to the floor, at the ends a narrow one sits high up.
      const n = Math.max(1, Math.round((s.len - 1.2) / 7.4)), step = (s.len - 1.2) / n;
      if (s.len > 3.5) for (let k = 0; k < n; k++) { const u0 = 0.6 + k * step + 0.6, u1 = 0.6 + (k + 1) * step - 0.6, tall = k % 4 === 2, small = n > 2 && k === n - 1, lo = Math.max(base + (small ? 2.1 : tall ? 0.35 : 1.05), along(t, s, u0, u1) + 0.3), hi = base + 2.85; if (hi - lo > 0.4) bands.push([u0, u1, lo, hi]); }
      ribbons(m, s, base - 0.1, top, bands, l, 1.5, white);
    }
    plinth(m, s, low, base - 0.08, C('#6b625a'), TEXTURE.concrete);
  }
  // The name also at the end of the wall round the corner, beside the way in.
  { const s = sidesOf(ring).filter((q) => q.len > 15).sort((p, q) => { const far = (r: Side) => { const e = r.at(r.len / 2, 0, 0); return Math.hypot(e[0] - 215.4, e[2] + 175.1); }; return far(p) - far(q); })[0], [x, , z] = s.at(0, 0, 0), u = Math.hypot(x - 203.8, z + 172.8) < 3 ? 2.4 : s.len - 2.4; letters(f, s, 'KIRJASTO', u, base + 3.75, 0.34, white); letters(f, s, 'BIBLIOTEK', u, base + 3.25, 0.34, white); }
  ledge(m, ring, 0.06, top - 0.32, top + 0.06, PALE, STYLE.metal); cap(m, ring, top, FELT, STYLE.roof);
  // The machine room and the boxes of white roof lights stand on the flat roof.
  const plant: P2[] = [[223.6, -142.6], [232.8, -144.6], [236, -129], [226.6, -127]], dark = outward({ ...b, p: plant }); for (const s of sidesOf(dark)) pane(m, s, 0, s.len, top - 0.1, top + 2.1, 0, l.c, l.style); ledge(m, dark, 0.06, top + 1.85, top + 2.16, PALE, STYLE.metal); cap(m, dark, top + 2.1, FELT, STYLE.roof);
  const box = (x: number, z: number, w: number, d: number) => { const u: P2 = [0.207, 0.978], p = (a: number, c: number): P2 => [x + u[0] * a - u[1] * c, z + u[1] * a + u[0] * c], r = outward({ ...b, p: [p(-d, -w), p(d, -w), p(d, w), p(-d, w)] }); for (const s of sidesOf(r)) pane(m, s, 0, s.len, top - 0.05, top + 0.85, 0, PALE, [STYLE.metal, 0, 0.3]); cap(m, r, top + 0.85, PALE, STYLE.metal); };
  for (const k of [0, 0.31, 0.5, 0.81, 1]) for (const side of [0, 1]) box(211 + 3.6 * k + 3.8 * side, -168 + 17 * k - 0.8 * side, 1.4, 1.6);
  box(221.2, -134.7, 1.2, 3); box(222.7, -127, 1.2, 3);
}

/** The school of 1968. Outlines of its parts: the lower floors of the classrooms with the hall's, the two upper floors that step back towards the yard, the big hall, the sports hall across the yard, and what links them. */
const SCHOOL = {
  low: [[-949.2, -88.3], [-927.6, -102.7], [-948.9, -134.5], [-921, -153.2], [-891, -108.5], [-872.6, -120.8], [-877.3, -127.8], [-874.4, -129.8], [-877.3, -134.2], [-880, -132.4], [-888.6, -145.2], [-885.8, -147.1], [-890.2, -153.6], [-893, -151.8], [-901.9, -165.3], [-899.2, -167.1], [-902.6, -172.2], [-905.4, -170.4], [-910.1, -177.4], [-976.6, -133], [-968.4, -120.8], [-969.9, -119.3]],
  third: [[-888.5, -110.2], [-872.6, -120.8], [-877.3, -127.8], [-874.4, -129.8], [-877.3, -134.2], [-880, -132.4], [-888.6, -145.2], [-885.8, -147.1], [-890.2, -153.6], [-893, -151.8], [-901.9, -165.3], [-899.2, -167.1], [-902.6, -172.2], [-905.4, -170.4], [-910.1, -177.4], [-926.5, -166.6]],
  fourth: [[-885.6, -112.1], [-872.6, -120.8], [-877.3, -127.8], [-874.4, -129.8], [-877.3, -134.2], [-880, -132.4], [-888.6, -145.2], [-885.8, -147.1], [-890.2, -153.6], [-893, -151.8], [-901.9, -165.3], [-899.2, -167.1], [-902.6, -172.2], [-905.4, -170.4], [-910.1, -177.4], [-923.6, -168.5]],
  hall: [[-969.9, -119.3], [-949.2, -88.3], [-927.6, -102.7], [-948.5, -134.1]],
  sport: [[-945.9, -78.4], [-917.7, -35.9], [-888.3, -55.5], [-916.6, -97.9]],
  link: [[-942.5, -81.2], [-946.3, -87], [-928.2, -99.1], [-924.4, -93.2]],
  kitchen: [[-880, -132.4], [-875.7, -131.8], [-869.7, -135.6], [-872.1, -137.6], [-880, -139.5], [-883.8, -145.5], [-881.9, -152.9], [-889.6, -152.8], [-885.8, -147.1], [-888.6, -145.2]],
} satisfies Record<string, P2[]>;

/** Long brick walls with a ribbon of windows in red-brown frames to each floor, blank at the ends. One level serves for every part, so that floors and roofs meet. */
export function yhteiskoulu(m: Mesher, b: Building, t: Terrain) {
  const base = baseOf(SCHOOL.low as P2[], t), l = look('#80523f', TEXTURE.brick, '#5e2f27'), f = m.fine ?? m;
  /** `rows` are the windows of each floor from the roof down: bottom and top, metres below it. */
  const part = (p: P2[], y0: number, top: number, rows: [number, number][], long: number, roof: THREE.Color, foot = false, bay = 1.45, /** Nothing on the short ends of the classrooms. */ blank = false) => {
    const ring = outward({ ...b, p }), low = lowest(ring, t) - 1.2;
    for (const s of sidesOf(ring)) {
      if (s.len < 0.05) continue;
      const end = blank && Math.abs(s.dx * 0.559 + s.dz * 0.829) < 0.5, bands = s.len > long && !end ? rows.flatMap(([a, c]): Band[] => { const n = Math.max(1, Math.round((s.len - 1.4) / 22)), w = (s.len - 1.4) / n; return Array.from({ length: n }, (_, k): Band => { const u0 = 0.7 + k * w + (k ? 0.25 : 0), u1 = 0.7 + (k + 1) * w - (k < n - 1 ? 0.25 : 0); return [u0, u1, Math.max(top - a, along(t, s, u0, u1) + 0.35), top - c]; }).filter(([, , lo, hi]) => hi - lo > 0.6); }) : [];
      ribbons(m, s, y0, top, bands, l, bay); if (foot) plinth(m, s, low, y0 + 0.02, CONCRETE, TEXTURE.concrete);
    }
    ledge(m, ring, 0.07, top - 0.22, top + 0.1, roof === SHEET ? C('#cfcdc6') : RIM, STYLE.metal); cap(m, ring, top, roof, roof === SHEET ? STYLE.sheet : STYLE.roof);
  };
  if (b.h > 15) return part(SCHOOL.fourth, base + 11.7, base + 15.4, [[2.45, 0.85]], 15.3, FELT, false, 1.45, true);
  if (b.lo && b.f === 3 && b.p.length > 12) {
    part(SCHOOL.third, base + 8, base + 11.7, [[2.45, 0.85]], 15.3, FELT, false, 1.45, true);
    // The name stands on the parapet towards the yard, near its south end.
    const s = sidesOf(outward({ ...b, p: SCHOOL.third })).filter((q) => q.len > 60)[0], [x, , z] = s.at(0, 0, 0); return letters(f, s, 'LAUTTASAAREN YHTEISKOULU', Math.hypot(x + 888.5, z + 110.2) < 3 ? 14 : s.len - 14, base + 11.02, 0.44, C('#d8d0c0'));
  }
  if (b.lo) return part(SCHOOL.hall, base + 8, base + 11.7, [[2.6, 0.7]], 30, SHEET, false, 2.4);
  if (b.h > 10) { part(SCHOOL.sport, base, base + 11.9, [[3.3, 0.6]], 40, FELT, true, 3.2); return part(SCHOOL.link, base, base + 5, [[2.6, 0.5]], 12, FELT, true); }
  part(SCHOOL.low, base, base + 8, [[2.75, 0.75], [6.5, 4.9]], 15.5, FELT, true); part(SCHOOL.kitchen, base, base + 7.5, [[2.2, 0.8]], 7, SHEET, true);
}
