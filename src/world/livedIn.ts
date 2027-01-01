// What people keep on their balconies, and the pipes that bring the rain down from the roof. All by chance from a number of the place, the same every time; small parts only (`Mesher.fine`), so nobody far away pays for them.
import * as THREE from 'three';
import { type Mesher } from './buildings';
import { STYLE } from './styles';

type At = (u: number, o: number, h: number) => number[];
const C = (c: string) => new THREE.Color(c), part = (v: number, k: number) => { const q = v * k; return q - Math.floor(q); };
const pick = (r: number, ...of: string[]) => C(of[Math.min(of.length - 1, Math.floor(r * of.length))]);

/** A block along the wall: from u0 to u1, o0 to o1 outwards, h0 to h1 up. */
function block(m: Mesher, at: At, u0: number, u1: number, o0: number, o1: number, h0: number, h1: number, c: THREE.Color, s: number[]) {
  m.face([at(u0, o1, h1), at(u1, o1, h1), at(u1, o1, h0), at(u0, o1, h0)], c, s, false); m.face([at(u1, o0, h1), at(u0, o0, h1), at(u0, o0, h0), at(u1, o0, h0)], c, s, false);
  m.face([at(u0, o0, h1), at(u1, o0, h1), at(u1, o1, h1), at(u0, o1, h1)], c, s); m.face([at(u0, o0, h0), at(u0, o1, h0), at(u1, o1, h0), at(u1, o0, h0)], c, s, false);
  m.face([at(u0, o0, h1), at(u0, o1, h1), at(u0, o1, h0), at(u0, o0, h0)], c, s, false); m.face([at(u1, o1, h1), at(u1, o0, h1), at(u1, o0, h0), at(u1, o1, h0)], c, s, false);
}
/** A rod between two points of the balcony, square, `r` thick to each side. */
function rod(m: Mesher, at: At, a: number[], b: number[], r: number, c: THREE.Color, s: number[]) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, [x, y, z] = d.map((v) => v / l), up = Math.abs(z) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  let p = [y * up[2] - z * up[1], z * up[0] - x * up[2], x * up[1] - y * up[0]]; const k = Math.hypot(...p); p = p.map((v) => (v / k) * r); const q = [y * p[2] - z * p[1], z * p[0] - x * p[2], x * p[1] - y * p[0]];
  const on = (e: number[], i: number, j: number) => at(e[0] + i * p[0] + j * q[0], e[1] + i * p[1] + j * q[1], e[2] + i * p[2] + j * q[2]);
  for (const [i, j, v, w] of [[1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1]]) m.face([on(a, i, j), on(b, i, j), on(b, v, w), on(a, v, w)], c, s, false);
}
/** A tuft of leaves: small sheets that stand every way, `w` wide and `h` high. */
function tuft(m: Mesher, at: At, u: number, o: number, y: number, w: number, h: number, seed: number, many: number, bloom?: THREE.Color) {
  const greens = ['#3f5a2a', '#4f6d34', '#5f7c3f', '#38502c'].map(C);
  for (let i = 0; i < many; i++) {
    const r = (k: number) => part(Math.sin(seed * 91.7 + i * 12.9 + k * 78.2) * 0.5 + 0.5, 437.58), a = r(1) * Math.PI * 2, e = r(2), up = y + h * (0.12 + 0.88 * e), out = w * Math.sqrt(r(3)) * (1 - 0.55 * Math.abs(e - 0.45)), x = u + Math.cos(a) * out, z = o + Math.sin(a) * out * 0.8, l = (0.020 + 0.022 * r(4)) * (h > 0.5 ? 1.9 : 1), t = a + r(5) * 2, lift = l * (0.2 + 0.8 * r(6)), cu = Math.cos(t) * l, co = Math.sin(t) * l;
    m.face([at(x - cu, z - co, up - lift), at(x + co * 0.6, z - cu * 0.6, up), at(x + cu, z + co, up + lift), at(x - co * 0.6, z + cu * 0.6, up)], bloom && r(7) < 0.38 && e > 0.35 ? bloom : greens[i % 4], [STYLE.plain, 0, 0.3], true);
  }
}

/** What stands on a balcony from u0 to u1, `out` deep: nothing on some. Behind glass the facade shader of the new renderer draws the same things by the same numbers (`lounge` in homes.wgsl): change both together. */
export function belongings(m: Mesher, at0: At, u0: number, u1: number, out: number, seed: number, glass: boolean, closed: boolean) {
  const f = m.lived ?? m.fine ?? m, s = [STYLE.plain, 0, seed], iron = [STYLE.metal, 0, seed], L = u1 - u0, mid = (u0 + u1) / 2, way = part(seed, 31.7) < 0.5 ? 1 : -1, r = (k: number) => part(seed, k), face = way > 0;
  // Turned the other way round, a block must still face outwards.
  const put = (a: number, b: number, o0: number, o1: number, h0: number, h1: number, c: THREE.Color, st = s) => block(f, at0, mid + (face ? a : -b), mid + (face ? b : -a), o0, o1, h0, h1, c, st), bar = (a: number[], b: number[], t: number, c: THREE.Color) => rod(f, at0, [mid + way * a[0], a[1], a[2]], [mid + way * b[0], b[1], b[2]], t, c, iron);
  // Some keep a garden there, many nothing at all.
  const much = r(91.3) < 0.38 ? 0 : r(91.3) < 0.66 ? 1 : 1.9; if (L < 1.5 || out < 0.8 || !much) return;
  const sits = r(7.3) < 0.55 * much, rides = !sits && r(13.7) < 0.36 * much, middle = out * 0.5;
  if (sits) {
    const c = pick(r(67), '#45464a', '#8c6a48', '#cbc9c2', '#64766c');
    for (const u of [-0.28 * L, 0.24 * L]) {
      const o0 = middle - 0.2, o1 = middle + 0.2; put(u - 0.21, u + 0.21, o0, o1, 0.42, 0.45, c); put(u - 0.21, u + 0.21, o0 - 0.03, o0, 0.55, 0.88, c);
      for (const x of [u - 0.2, u + 0.2]) { bar([x, o0 - 0.015, 0], [x, o0 - 0.015, 0.88], 0.012, c); bar([x, o1, 0], [x, o1, 0.42], 0.012, c); }
    }
    put(-0.02 * L - 0.27, -0.02 * L + 0.27, middle - 0.22, middle + 0.22, 0.67, 0.69, c); bar([-0.02 * L, middle, 0], [-0.02 * L, middle, 0.67], 0.02, c);
    if (r(47) < 0.14 * much && !closed) { const p = [0.06 * L, out - 0.3], cloth = pick(r(83), '#d8d2c2', '#8f3b30', '#3f5f55', '#c79a4a'); bar([p[0], p[1], 0], [p[0], p[1], 2.15], 0.018, C('#d9d7d0')); for (let i = 0; i < 6; i++) { const a = (i / 6) * 2 * Math.PI, b = ((i + 1) / 6) * 2 * Math.PI, on = (t: number, w: number, h: number) => at0(mid + way * p[0] + Math.cos(t) * w, p[1] + Math.sin(t) * w, h); f.face([on(a, 0.10, 1.25), on(b, 0.10, 1.25), on(b, 0.025, 2.12), on(a, 0.025, 2.12)], cloth, s, false); } } // a parasol, folded
  }
  if (rides && L > 2.1) {
    // A bicycle along the wall.
    const o = 0.3, c = pick(r(73), '#9c3b34', '#3c5f85', '#3a3b3d', '#bdbcb6'), black = C('#2a2b2d'), hub = (x: number) => [x, o, 0.34];
    for (const x of [-0.52, 0.52]) for (let i = 0; i < 14; i++) { const a = (i / 14) * 2 * Math.PI, b = ((i + 1) / 14) * 2 * Math.PI; bar([x + Math.cos(a) * 0.32, o, 0.34 + Math.sin(a) * 0.32], [x + Math.cos(b) * 0.32, o, 0.34 + Math.sin(b) * 0.32], 0.014, black); }
    bar(hub(-0.52), [-0.08, o, 0.32], 0.011, c); bar([-0.08, o, 0.32], [-0.24, o, 0.86], 0.014, c); bar([-0.08, o, 0.32], [0.33, o, 0.74], 0.015, c); bar([-0.22, o, 0.78], [0.32, o, 0.84], 0.014, c); bar(hub(-0.52), [-0.22, o, 0.78], 0.010, c); bar([0.30, o, 0.92], hub(0.52), 0.013, c);
    put(-0.36, -0.12, o - 0.07, o + 0.07, 0.88, 0.94, black); bar([0.30, o, 0.92], [0.27, o, 1.06], 0.011, black); bar([0.27, o - 0.24, 1.07], [0.27, o + 0.24, 1.07], 0.011, black);
  }
  if (r(23.1) < 0.45 * much) for (let u = u0 + 0.35; u < u1 - 0.3; u += 0.55) { const v = part(Math.sin(u * 37 + seed * 61) * 0.5 + 0.5, 97); if (v > 0.5) continue; const h = 0.35 + 0.9 * v; block(f, at0, u - 0.11, u + 0.11, out - 0.42, out - 0.20, 0, 0.24, pick(part(v, 17), '#a66a48', '#c6c4bd', '#4a4b4d', '#8d8a82'), s); tuft(f, at0, u, out - 0.31, 0.22, 0.2, h, seed + u, 110); }
  // Over the rail: boxes of flowers, or a rug hung out to air.
  const rail = out + (glass ? 0.0 : -0.02);
  if (!closed && r(41.3) < 0.30 * much) { const bloom = pick(r(59), '#c2423f', '#d98aa0', '#e4e0d2', '#8d62a8', '#e0a83c'), from = -L * 0.42, to = L * (r(29) < 0.5 ? 0.42 : 0.02); for (let u = from; u + 0.55 < to; u += 0.62) { put(u, u + 0.56, rail + 0.03, rail + 0.20, 0.84, 1.00, pick(r(37), '#6b5a48', '#c9c7c0', '#4c5a50')); tuft(f, at0, mid + way * (u + 0.28), rail + 0.12, 0.96, 0.27, 0.24, seed + u, 120, bloom); } }
  else if (!closed && r(19.9) < 0.06 * much) {
    const wide = 0.75 + 0.5 * r(43), u = L * (r(61) - 0.5) * 0.4, low = 0.15 + 0.25 * r(71), tones = [pick(r(89), '#7d443b', '#5b6a74', '#94836a', '#6c7062', '#a39a88'), pick(r(97), '#b5ab97', '#4b4c4e', '#8f7a60')], o = out + 0.045, n = 17, sort = r(79);
    for (let i = 0; i < n; i++) { const a = low + ((1.11 - low) * i) / n, b = low + ((1.11 - low) * (i + 1)) / n; f.sheet([at0(mid + u - wide / 2, o, a), at0(mid + u + wide / 2, o, a), at0(mid + u + wide / 2, o, b), at0(mid + u - wide / 2, o, b)], tones[sort < 0.4 ? (i === 1 || i === 3 || i === n - 2 ? 1 : 0) : sort < 0.7 ? 0 : part(Math.floor(i / 2) * 0.37 + seed, 7) < 0.4 ? 1 : 0], s); }
    f.sheet([at0(mid + u - wide / 2, o, 1.115), at0(mid + u + wide / 2, o, 1.115), at0(mid + u + wide / 2, out - 0.13, 1.115), at0(mid + u - wide / 2, out - 0.13, 1.115)], tones[0], s);
  }
  // Washing on a rack.
  if (!sits && !rides && r(53.9) < 0.30 * much) { const c = C('#d6d6d2'); for (const o of [middle - 0.25, middle, middle + 0.25]) bar([-0.5, o, 1.0], [0.5, o, 1.0], 0.006, c); for (const u of [-0.5, 0.5]) { bar([u, middle - 0.28, 0], [u, middle + 0.28, 1.0], 0.009, c); bar([u, middle + 0.28, 0], [u, middle - 0.28, 1.0], 0.009, c); } for (let i = 0; i < 5; i++) { const u = -0.42 + 0.19 * i, o = middle + 0.25 * ((i % 3) - 1), l = 0.28 + 0.4 * part(seed, 11 + i); f.sheet([at0(mid + u - 0.08, o, 1.0), at0(mid + u + 0.08, o, 1.0), at0(mid + u + 0.08, o, 1.0 - l), at0(mid + u - 0.08, o, 1.0 - l)], pick(part(seed, 5 + 3 * i), '#dcdad4', '#7f97a8', '#c7a7a0', '#4c5560', '#d2c69c'), s); } }
}

/** A pipe from the gutter to the ground, eight-sided, held by a clamp at each storey, with a shoe that throws the water off the wall. */
export function downpipe(m: Mesher, at: At, u: number, top: number, foot: number, storey: number, c: THREE.Color, seed: number) {
  const f = m.lived ?? m.fine ?? m, s = [STYLE.metal, 0, seed], ring = (r: number, o: number, h: number, lean = 0) => Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * 2 * Math.PI; return at(u + Math.cos(a) * r, o + Math.sin(a) * r, h + lean * Math.sin(a) * r); });
  const tube = (a: number[][], b: number[][]) => { for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; f.face([b[i], b[j], a[j], a[i]], c, s, false); } };
  const o = 0.10, r = 0.05; tube(ring(r, o + 0.45, top, 0), ring(r, o + 0.45, top + 0.04, 0)); tube(ring(r, o, top - 0.5), ring(r, o + 0.45, top)); tube(ring(r, o, foot + 0.30), ring(r, o, top - 0.5)); tube(ring(r, o + 0.14, foot + 0.14, 0.9), ring(r, o, foot + 0.30));
  for (let h = foot + 0.9; h < top - 0.7; h += storey) { tube(ring(r + 0.012, o, h), ring(r + 0.012, o, h + 0.05)); block(f, at, u - 0.012, u + 0.012, 0, o - r, h + 0.01, h + 0.04, c, s); }
}

/** What a few flats of the sixties and seventies have hung out: an awning below the balcony above, a dish, the outer box of an air pump. `cloth`: the house has agreed on one. */
export function hungOut(m: Mesher, at: At, u0: number, u1: number, out: number, seed: number, cloth: THREE.Color, closed: boolean) {
  const f = m.lived ?? m.fine ?? m, s = [STYLE.plain, 0, seed], iron = [STYLE.metal, 0, seed], r = (k: number) => part(seed, k), pale = C('#d9d4c6');
  if (!closed && r(103.7) < 0.10) {
    const n = Math.max(4, Math.round((u1 - u0) / 0.28)), d = (u1 - u0) / n, far = out + 0.15 + 0.3 * r(7), low = 2.0 + 0.2 * r(9);
    for (let i = 0; i < n; i++) { const a = u0 + i * d, b = a + d, c = i % 2 ? pale : cloth; f.sheet([at(a, 0.5, 2.5), at(b, 0.5, 2.5), at(b, far, low), at(a, far, low)], c, s); f.sheet([at(a, far, low), at(b, far, low), at(b, far, low - 0.17), at(a, far, low - 0.17)], c, s); }
  }
  if (r(109.3) < 0.025) { // a dish on the rail, looking south to where the satellites are as far as the wall lets it
    const u = r(3) < 0.5 ? u0 + 0.3 : u1 - 0.3, c = C('#c9cac8'), on = (a: number, w: number, d: number) => at(u + Math.cos(a) * w, out + 0.22 + d, 1.25 + Math.sin(a) * w);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * Math.PI, b = ((i + 1) / 12) * 2 * Math.PI; f.sheet([on(a, 0.33, 0.09), on(b, 0.33, 0.09), on(b, 0.16, 0.025), on(a, 0.16, 0.025)], c, iron); f.sheet([on(a, 0.16, 0.025), on(b, 0.16, 0.025), at(u, out + 0.22, 1.25)], c, iron); }
    rod(f, at, [u, out + 0.02, 1.0], [u, out + 0.22, 1.25], 0.014, C('#8b8d8e'), iron); rod(f, at, [u, out + 0.25, 0.95], [u, out + 0.55, 1.2], 0.008, C('#8b8d8e'), iron); block(f, at, u - 0.03, u + 0.03, out + 0.52, out + 0.60, 1.17, 1.23, C('#5b5d5f'), iron);
  }
  if (r(127.1) < 0.03) { const u = u0 + 0.5, c = C('#d5d5d0'); block(f, at, u - 0.4, u + 0.4, 0.06, 0.34, 1.75, 2.30, c, iron); block(f, at, u - 0.28, u + 0.16, 0.34, 0.352, 1.81, 2.24, C('#3b3d3f'), iron); } // high on the wall of the balcony
}
