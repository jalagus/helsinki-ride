// Villa Gyllenberg on Kuusisaari: the ochre house of 1938 under its roof of red tiles, and the gallery of yellow brick with its lanterns and the wall of glass that bends in round a terrace by the sea.
// After photographs of the place, the city's aerial photo and register. Outlines, paths and terraces must match tools/map/museums.py.
import * as THREE from 'three';
import '../buildings'; // first: it and `kit.ts` need each other
import type { Mesher } from '../buildings';
import type { Building } from '../data';
import type { Thing } from '../kasinonranta';
import { chimney, DARK as COAL, front, look, Plan, plinth, roof } from '../kit';
import { pierced } from '../manor';
import { DARK, disc, dress, join, painted, plastic, rod, soft, type Stuff, turned, wood } from '../propKit';
import { beam, C, cap, chance, clockwise, FLAT, METAL, type P2, type Side, side, sidesOf } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';
import { dryWall } from './drystone';
import { rooms } from './didrichsen';

/** The old house: u to the north-east along its front, v out from it to the south-east. */
export const V = new Plan([-211.27, -323.58], [-200.9, -333.74]);
/** The gallery's lanterns: u to the south-west, v to the north-west. */
const H = new Plan([-187.93, -364.37], [-195.6, -374.26]);
export const VILLA: P2[] = ([[-1, -10.2], [-1, -3.17], [0, -3.17], [0, 0], [10.4, 0], [10.4, 1.9], [14, 1.9], [14, 0], [14.3, 0], [14.3, -10.2], [10.05, -10.2], [9.97, -21.75], [5.2, -21.75],
  [5.3, -13.45], [4.1, -13.2], [3.05, -12.5], [2.4, -11.45], [2.15, -10.2]] as P2[]).map(([u, v]) => V.p(u, v));
const BEND: P2[] = [[-207.56, -364.94], [-207.11, -364.01], [-206.82, -363.02], [-206.71, -362.0], [-206.77, -360.97], [-207.0, -359.96], [-207.4, -359.01], [-207.95, -358.14], [-208.65, -357.38], [-209.46, -356.75], [-210.37, -356.26]];
export const GALLERY: P2[] = [...BEND, [-209.93, -355.78], [-211.69, -354.01], [-212.61, -354.9], [-220.37, -347.1], [-211.27, -337.97], [-208.26, -340.85], [-201.18, -333.74], [-198.42, -335.97], [-195.77, -332.84],
  [-185.87, -341.01], [-190.22, -346.28], [-191.3, -345.74], [-192.55, -345.97], [-193.31, -346.46], [-193.93, -347.82], [-194.08, -348.89], [-189.8, -352.26], [-189.08, -351.33],
  [-184.05, -355.33], [-189.94, -362.81], [-187.93, -364.37], [-195.6, -374.26]];
/** The middle of the circle the wall of glass follows. */
const HUB: P2 = [-212.774, -361.833];
/** Ground before the old house, and its eave; floor and roof of the gallery, and the top of the wall of glass. */
const G = 5.85, EAVE = 12.1, LOW = 5.3, ROOF = 9.3, HIGH = 10.5;

const OCHRE = look('#bd9e72', TEXTURE.render, '#3a2a20'), STONE = C('#6b4d45'), YELLOW = C('#b8a27a'), LAID = [STYLE.plain, TEXTURE.brick, 0.35], BLACK = C('#1f2123'), COPPER = C('#8a5a44'), RIB = C('#7d8486'), GRANITE = C('#775149');
const stretch = (u0: number, v0: number, u1: number, v1: number, pu: number, pv: number) => side(V.p(u0, v0), V.p(u1, v1), V.p(pu, pv));

/** The porch: a bay that stands out a little, with a round arch cut into it and the door deep inside. */
function porch(m: Mesher) {
  const small = m.fine ?? m, s = stretch(0, 0, 3.4, 0, 2, -4), mid = 2.0, r = 0.9, top = G + 2.95, spring = top - r, O = 0.32, ledge = G + 3.75, c = OCHRE.c, st = OCHRE.style;
  pierced(m, s, G - 1.4, EAVE, [{ u0: mid - r, u1: mid + r, y0: G + 0.02, y1: top, deep: 1.35 }, { u0: 0.85, u1: 2.95, y0: G + 4.4, y1: G + 5.9 }], c, st, 0.14);
  // The skin in front, from the ground to the ledge, with the arch.
  const face = (u0: number, u1: number, y0: number, y1: number, y2 = y0) => m.quad([s.at(u0, O, y0), s.at(u0, O, y1), s.at(u1, O, y1), s.at(u1, O, y2)], [-s.dz, 0, s.dx], c, [[u0, y0, 0, 3], [u0, y1, 0, 3], [u1, y1, 0, 3], [u1, y2, 0, 3]], st);
  face(0.05, mid - r, G - 1.4, ledge); face(mid + r, 3.4, G - 1.4, ledge); const N = 20, arc = (k: number) => { const a = Math.PI - (k / N) * Math.PI; return [mid + Math.cos(a) * r, spring + Math.sin(a) * r]; };
  for (let k = 0; k < N; k++) { const [a, ya] = arc(k), [b, yb] = arc(k + 1); face(a, b, ya, ledge, yb); m.face([s.at(a, O, ya), s.at(b, O, yb), s.at(b, -0.02, yb), s.at(a, -0.02, ya)], c, FLAT, false); m.quad([s.at(a, 0.004, ya), s.at(a, 0.004, top), s.at(b, 0.004, top), s.at(b, 0.004, yb)], [-s.dz, 0, s.dx], c, [[a, ya, 0, 3], [a, top, 0, 3], [b, top, 0, 3], [b, yb, 0, 3]], FLAT); }
  for (const u of [mid - r, mid + r]) m.face([s.at(u, O, G - 1.4), s.at(u, O, spring), s.at(u, -0.02, spring), s.at(u, -0.02, G - 1.4)], c, FLAT, false);
  for (const u of [0.05, 3.4]) m.face([s.at(u, O, G - 1.4), s.at(u, O, ledge), s.at(u, -0.05, ledge), s.at(u, -0.05, G - 1.4)], c, st, false);
  beam(m, s, 0, 3.46, -0.02, O + 0.1, ledge, ledge + 0.09, C('#b8b2a4')); for (const [a, b] of [[0.03, mid - r], [mid + r, 3.42]]) beam(m, s, a, b, O - 0.05, O + 0.05, G - 1.4, G + 0.32, STONE, [STYLE.plain, TEXTURE.pebble, 0.4]);
  beam(m, s, mid - r, mid + r, -1.35, O + 0.35, G - 1.2, G + 0.12, C('#8f8a82'), [STYLE.plain, TEXTURE.concrete, 0.4]);
  // Door of dark wood with a small window, and its wall.
  beam(m, s, mid - r - 0.02, mid + r + 0.02, -1.42, -1.34, G, top, c); beam(m, s, mid - 0.62, mid + 0.62, -1.36, -1.28, G + 0.12, G + 2.4, C('#2c1c14'), [STYLE.plain, TEXTURE.wood, 0.4]); beam(m, s, mid - 0.5, mid + 0.5, -1.3, -1.25, G + 0.14, G + 2.25, C('#5b3422'), [STYLE.plain, TEXTURE.wood, 0.2]);
  beam(small, s, mid - 0.18, mid + 0.18, -1.27, -1.235, G + 1.5, G + 1.95, BLACK, METAL); beam(small, s, mid + 0.36, mid + 0.42, -1.27, -1.18, G + 1.05, G + 1.25, C('#b8974a'), METAL);
  // The lantern beside the arch, and the picture window upstairs.
  beam(small, s, mid + r + 0.1, mid + r + 0.28, O, O + 0.2, G + 2.2, G + 2.55, C('#ffe2ae'), [STYLE.metal, 1, 0.2]); beam(small, s, mid + r + 0.07, mid + r + 0.31, O, O + 0.24, G + 2.55, G + 2.62, BLACK, METAL);
  rooms(m, s, [0.85, 2.95], G + 4.4, G + 5.9, OCHRE.frame, 0.42, 0, -0.1); beam(m, s, 0.78, 3.02, 0, 0.08, G + 4.34, G + 4.4, C('#6d7274'), METAL);
}

function villa(m: Mesher) {
  const small = m.fine ?? m, s = stretch(3.4, 0, 14.3, 0, 8, -4), at = (u: number) => u - 3.4;
  porch(m);
  front(m, s, G - 1.4, EAVE, [[at(5.3), 1.45, G + 4.5, G + 5.55, 2, 1], [at(5.3), 1.45, G + 0.8, G + 2.35, 2, 1], [at(8.17), 1.0, G + 2.95, G + 5.55, 2, 4], [at(8.17), 1.0, G + 1.7, G + 2.15, 2, 1], [at(12), 1.15, G + 4.5, G + 5.5, 2, 1]], OCHRE);
  // A relief under the tall window of the stairs.
  for (let k = 0; k < 7; k++) beam(small, s, at(7.72) + k * 0.13, at(7.72) + 0.1 + k * 0.13, 0, 0.05 + 0.02 * (k % 2), G + 2.42 + 0.05 * Math.abs(3 - k), G + 2.72 - 0.02 * Math.abs(3 - k), C('#6a5a3a'));
  // The bay of glass in the corner, one storey high.
  const bay = [stretch(10.4, 0, 10.4, 1.9, 12, 1), stretch(10.4, 1.9, 14, 1.9, 12, 1), stretch(14, 0, 14, 1.9, 12, 1)], green = C('#26342c');
  bay.forEach((q, k) => { beam(m, q, 0, q.len, -0.1, 0.02, G - 1.4, G + 0.55, green, METAL); rooms(m, q, Array.from({ length: k === 1 ? 5 : 3 }, (_, i) => (q.len * i) / (k === 1 ? 4 : 2)), G + 0.55, G + 2.2, green, 0.3 + k * 0.1); beam(m, q, -0.12, q.len + 0.12, -0.2, 0.12, G + 2.2, G + 2.48, green, METAL); });
  cap(m, V.ring(10.35, 14.05, 0, 1.95), G + 2.46, C('#4b5250'), STYLE.sheet);
  // The other sides.
  const west = stretch(-1, -10.2, -1, -3.17, 4, -6), step = stretch(-1, -3.17, 0, -3.17, 0, -6), nook = stretch(0, -3.17, 0, 0, 4, -2), east = stretch(14.3, -10.2, 14.3, 0, 8, -5), back = stretch(-1, -10.2, 14.3, -10.2, 6, -4);
  front(m, west, 3.6, EAVE, [[1.8, 1.5, G + 0.7, G + 2.3, 2, 1], [5.0, 1.5, G + 0.7, G + 2.3, 2, 1], [1.8, 1.5, G + 3.9, G + 5.4, 2, 1], [5.0, 1.5, G + 3.9, G + 5.4, 2, 1]], OCHRE); front(m, step, 3.6, EAVE, [], OCHRE); front(m, nook, 3.6, EAVE, [[1.6, 0.9, G + 4.2, G + 5.4, 1, 1]], OCHRE);
  front(m, east, 3.6, EAVE, [[2.4, 1.2, G + 4.0, G + 5.4, 2, 1], [7.6, 1.2, G + 4.0, G + 5.4, 2, 1], [7.6, 1.2, G + 0.8, G + 2.3, 2, 1]], OCHRE);
  front(m, back, 3.6, EAVE, [[1.6, 1.3, G + 3.9, G + 5.4, 2, 1], [5.2, 1.8, G + 3.6, G + 5.5, 3, 1], [9.2, 1.3, G + 3.9, G + 5.4, 2, 1], [13.2, 1.3, G + 3.9, G + 5.4, 2, 1], [1.8, 1.4, G + 0.7, G + 2.3, 2, 1], [13.6, 1.8, G + 0.7, G + 2.3, 3, 1]], OCHRE);
  for (const q of [s, west, step, nook, east, back]) plinth(m, q, 3.6, G + 0.32, STONE, TEXTURE.pebble);
  // Tiles over the back, hipped; over the front three metres a flatter roof of grey sheet, so that from the lawn the tiles are seen behind the gutter.
  roof(m, V, -0.6, 14.3, -10.2, -2.05, EAVE, { cover: 'tile', c: '#a4553a', pitch: 0.38, over: 0.42, hip: [4.1, 4.1], trim: C('#5a4a3e') });
  const flat = (u0: number, u1: number, v0: number, v1: number, y0: number, y1: number) => m.face([V.at(u0, v1, y1), V.at(u1, v1, y1), V.at(u1, v0, y0), V.at(u0, v0, y0)], C('#8d9598'), [STYLE.sheet, 0, 0.3], true, [[u0, 3.6], [u1, 3.6], [u1, 0], [u0, 0]]);
  flat(-0.45, 14.75, 0.45, -3.2, EAVE + 0.12, EAVE + 0.62); m.face([V.at(-0.45, 0.45, EAVE - 0.02), V.at(14.75, 0.45, EAVE - 0.02), V.at(14.75, -3.2, EAVE - 0.02), V.at(-0.45, -3.2, EAVE - 0.02)].reverse(), C('#5a4a3e'), [STYLE.plain, TEXTURE.wood, 0.3], false);
  for (const u of [-0.45, 14.75]) m.face([V.at(u, 0.45, EAVE - 0.02), V.at(u, 0.45, EAVE + 0.12), V.at(u, -3.2, EAVE + 0.62), V.at(u, -3.2, EAVE - 0.02)], C('#6d7679'), METAL, false);
  V.box(m, 7.15, 0.5, 7.65, 0.07, EAVE, EAVE + 0.13, C('#77838a'), STYLE.metal);
  for (const [u, v] of [[8.6, -7.0], [11.35, -5.9]]) chimney(m, V, u, v, 1.0, 0.75, EAVE + 0.5, EAVE + 3.0, C('#3a3432'));
  // Pipes down from the gutter.
  for (const u of [0.08, 10.72]) beam(small, u < 3.4 ? stretch(0, 0, 3.4, 0, 2, -4) : s, u < 3.4 ? u : at(u) - 0.05, u < 3.4 ? u + 0.1 : at(u) + 0.05, 0.02, 0.13, u < 3.4 ? G + 3.8 : G - 0.1, EAVE, C('#b9a277'), METAL);
  wing(m);
}

/** The wing of 1955 towards the sea: one storey with a terrace on its roof, rounded where it meets the house. */
function wing(m: Mesher) {
  const ring = ([[10.05, -10.2], [9.97, -21.75], [5.2, -21.75], [5.3, -13.45], [4.1, -13.2], [3.05, -12.5], [2.4, -11.45], [2.15, -10.2]] as P2[]).map(([u, v]) => V.p(u, v)), r = clockwise(ring), top = LOW + 3.7;
  for (const q of sidesOf(r)) {
    const [x, , z] = q.at(q.len / 2, 0.3, 0), [, v] = V.uv(x, z); if (v > -10.3 && q.len > 6) continue;
    front(m, q, 3.4, top, q.len > 7 ? [[1.9, 1.7, LOW + 0.5, LOW + 2.4, 3, 1], [5.2, 1.7, LOW + 0.5, LOW + 2.4, 3, 1]] : q.len > 4 ? [[q.len / 2, 2.6, LOW + 0.2, LOW + 2.4, 4, 1]] : [[q.len / 2, q.len * 0.7, LOW + 0.5, LOW + 2.4, 1, 1]], OCHRE);
    plinth(m, q, 3.4, LOW + 0.3, STONE, TEXTURE.pebble); beam(m, q, -0.05, q.len + 0.05, -0.28, 0.06, top, top + 0.08, C('#7b8083'), METAL);
    for (const y of [0.45, 0.85]) beam(m.fine ?? m, q, 0, q.len, -0.16, -0.12, top + y, top + y + 0.03, BLACK, METAL); for (let u = 0.1; u < q.len; u += 1.2) beam(m.fine ?? m, q, u, u + 0.04, -0.16, -0.12, top, top + 0.88, BLACK, METAL);
  }
  cap(m, r, top - 0.05, C('#b9a98a'), STYLE.plain);
}

export function gyllenberg(m: Mesher) { villa(m); }

/** A lantern on the roof: upright panes along one long side, a ribbed roof that falls away from them, and a glazed end. */
function lantern(m: Mesher, u0: number, u1: number, v0: number, v1: number, glassAt: 'v1' | 'v0' | 'u0', seed: number) {
  const y = ROOF - 0.05, high = ROOF + 1.65, low = ROOF + 0.35, along = glassAt !== 'u0', [a, b] = along ? [u0, u1] : [v0, v1], [near, far] = glassAt === 'v1' ? [v1, v0] : glassAt === 'v0' ? [v0, v1] : [u0, u1];
  const p = (l: number, w: number): P2 => (along ? H.p(l, w) : H.p(w, l)), mid = p((a + b) / 2, (near + far) / 2), s = side(p(a, near), p(b, near), mid), back = side(p(a, far), p(b, far), mid), n = Math.max(2, Math.round(s.len / 1.05));
  rooms(m, s, Array.from({ length: n + 1 }, (_, k) => (s.len * k) / n), y + 0.35, high - 0.12, BLACK, seed); beam(m, s, 0, s.len, -0.1, 0.03, y, y + 0.35, BLACK, METAL); beam(m, s, -0.1, s.len + 0.1, -0.25, 0.14, high - 0.12, high + 0.05, RIB, METAL); beam(m, back, 0, back.len, -0.1, 0, y, low, BLACK, METAL);
  const q = (l: number, w: number, h: number) => { const [x, z] = p(l, w); return [x, h, z]; }, run = Math.hypot(far - near, high - low);
  m.face([q(a - 0.08, near, high), q(b + 0.08, near, high), q(b + 0.08, far, low), q(a - 0.08, far, low)], RIB, [STYLE.sheet, 0, 0.3], true, [[a, 0], [b, 0], [b, run], [a, run]]);
  for (const l of [a, b]) m.face([q(l, near, y), q(l, near, high - 0.05), q(l, far, low), q(l, far, y)], C('#3c4244'), [STYLE.glazed, 0, seed], false);
}

export function gyllenbergGallery(m: Mesher, _b: Building, t: Terrain) {
  const small = m.fine ?? m, ring = clockwise(GALLERY), curved = new Set(BEND.map(([x, z]) => `${x} ${z}`)), on = (p: number[]) => curved.has(`${p[0]} ${p[1]}`);
  const near = (s: Side, x: number, z: number, d: number) => { const p = s.at(s.len / 2, 0, 0); return Math.hypot(p[0] - x, p[2] - z) < d; };
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]; if (on(a) && on(b)) return;
    const s = sidesOf(ring)[i], y = Math.min(...[0, 0.5, 1].map((k) => { const p = s.at(s.len * k, 0.6, 0); return t.ground(p[0], p[2]); })) - 0.8, entrance = near(s, -190.8, -336.9, 1), hall = near(s, -204.7, -337.3, 2) || near(s, -199.8, -334.9, 1), slats = near(s, -210.8, -354.9, 1) || near(s, -212.2, -354.5, 0.8);
    if (entrance || hall) {
      // The new way in: black metal and glass, with a roof that reaches out over the doors.
      const n = Math.max(2, Math.round(s.len / 1.5)); beam(m, s, 0, s.len, -0.2, 0.02, y, LOW + 0.1, BLACK, METAL); rooms(m, s, Array.from({ length: n + 1 }, (_, k) => (s.len * k) / n), LOW + 0.1, LOW + 3.1, BLACK, 0.4 + 0.2 * (i % 3), 1.05); beam(m, s, 0, s.len, -0.2, 0.05, LOW + 3.1, ROOF, BLACK, METAL);
      if (entrance) beam(m, s, -0.2, s.len + 0.1, -0.1, 0.9, LOW + 3.05, LOW + 3.3, BLACK, METAL);
    } else {
      const wide = s.len > 9 && !near(s, -191.8, -369.3, 3);
      pierced(m, s, y, ROOF, slats ? [{ u0: 0.15, u1: s.len - 0.15, y0: LOW, y1: ROOF - 0.7 }] : wide ? [{ u0: s.len * 0.3, u1: s.len * 0.7, y0: LOW + 0.7, y1: LOW + 2.7 }] : [], YELLOW, LAID, 0.16);
      if (slats) { rooms(m, s, [0.15, s.len - 0.15], LOW, ROOF - 0.7, BLACK, 0.6, 0, -0.11); for (let u = 0.25; u < s.len - 0.2; u += 0.27) beam(m, s, u, u + 0.07, -0.1, 0.09, LOW, ROOF - 0.7, BLACK, METAL); }
      else if (wide) rooms(m, s, [0.3, 0.4, 0.5, 0.6, 0.7].map((k) => k * s.len), LOW + 0.7, LOW + 2.7, BLACK, 0.25, 0, -0.11);
    }
    beam(m, s, -0.06, s.len + 0.06, -0.3, 0.07, ROOF - 0.38, ROOF + 0.1, BLACK, METAL);
  });
  cap(m, ring, ROOF, C('#5f6365'));

  // The wall of glass: ten tall bays along the bend, low panes over a high one, under a coping of copper that climbs to the north.
  const out = (p: P2, d: number): P2 => { const l = Math.hypot(p[0] - HUB[0], p[1] - HUB[1]); return [p[0] + ((p[0] - HUB[0]) / l) * d, p[1] + ((p[1] - HUB[1]) / l) * d]; }, N = BEND.length - 1, top = (k: number) => HIGH + (0.9 * k) / N, up = (p: P2, y: number) => [p[0], y, p[1]];
  for (let k = 0; k < N; k++) {
    const [a, b] = [BEND[k], BEND[k + 1]], s = side(a, b, out(a, 2)), flip = Math.hypot(s.at(0, 0, 0)[0] - a[0], s.at(0, 0, 0)[2] - a[1]) > 0.1, [h0, h1] = flip ? [top(k + 1), top(k)] : [top(k), top(k + 1)], h = Math.min(h0, h1), sill = LOW - 0.35, y = t.ground(...a) - 0.8;
    beam(m, s, 0, s.len, -0.2, 0.02, y, sill, STONE, [STYLE.plain, TEXTURE.pebble, 0.4]);
    const q = (u: number, v: number) => [u + k * s.len, v - sill, s.len * N, h - sill]; m.quad([s.at(0, -0.05, sill), s.at(0, -0.05, h), s.at(s.len, -0.05, h), s.at(s.len, -0.05, sill)], [-s.dz, 0, s.dx], C('#2b2e31'), [q(0, sill), q(0, h), q(s.len, h), q(s.len, sill)], [STYLE.glazed, 2, 0.52]);
    for (const u of [0, s.len]) beam(m, s, u - 0.045, u + 0.045, -0.12, 0.07, sill, h + 0.05, BLACK, METAL); beam(m, s, 0, s.len, -0.1, 0.03, sill, sill + 0.09, BLACK, METAL);
    for (let j = 0; j < 5; j++) beam(j ? small : m, s, 0, s.len, -0.09, 0.025, h - 0.06 - j * 0.46, h - j * 0.46, BLACK, METAL);
    const [c, d] = [out(a, 0.38), out(b, 0.38)], [e, f] = [out(a, -0.09), out(b, -0.09)], ya = top(k) + 0.12, yb = top(k + 1) + 0.12;
    m.face([up(e, ya), up(f, yb), up(d, yb), up(c, ya)], COPPER, METAL); m.face([up(e, ya), up(f, yb), up(f, yb - 0.2), up(e, ya - 0.2)], COPPER, METAL, false); m.face([up(e, ya - 0.2), up(f, yb - 0.2), up(d, yb - 0.2), up(c, ya - 0.2)], COPPER, METAL, false);
    // Behind it the roof falls to that of the rooms.
    const [g, w] = [out(a, 4.6), out(b, 4.6)]; m.face([up(c, ya - 0.05), up(d, yb - 0.05), up(w, ROOF + 0.02), up(g, ROOF + 0.02)], RIB, [STYLE.sheet, 0, 0.4], true, [[k, 0], [k + 1, 0], [k + 1, 4.5], [k, 4.5]]);
  }
  // Brick at both ends of the bend, up to the coping and back along the roof.
  for (const [k, d] of [[0, -1], [N, 1]]) {
    const p = BEND[k], l = Math.hypot(p[0] - HUB[0], p[1] - HUB[1]), r: P2 = [(p[0] - HUB[0]) / l, (p[1] - HUB[1]) / l], w: P2 = [-r[1] * d, r[0] * d], g = (o: number, e: number): P2 => [p[0] + r[0] * o + w[0] * e, p[1] + r[1] * o + w[1] * e], y = top(k) + 0.1;
    const e = d * ((BEND[1][0] - BEND[0][0]) * -r[1] + (BEND[1][1] - BEND[0][1]) * r[0]) > 0 ? 1 : -1; // away from the glass
    const thick = 0.42 * (k ? e : -e) * d;
    for (const o of [0, thick]) m.face([up(g(-0.05, o), 3.8), up(g(-0.05, o), y), up(g(0.7, o), y), up(g(4.6, o), ROOF), up(g(4.6, o), 3.8)], YELLOW, LAID, false, [[0, 0], [0, y - 3.8], [0.75, y - 3.8], [4.65, ROOF - 3.8], [4.65, 0]]);
    m.face([up(g(-0.05, 0), 3.8), up(g(-0.05, 0), y), up(g(-0.05, thick), y), up(g(-0.05, thick), 3.8)], YELLOW, LAID, false); m.face([up(g(-0.1, -0.03), y), up(g(0.7, -0.03), y), up(g(0.7, thick * 1.08), y), up(g(-0.1, thick * 1.08), y)], COPPER, METAL); m.face([up(g(0.7, 0), y), up(g(0.7, thick), y), up(g(4.6, thick), ROOF), up(g(4.6, 0), ROOF)], COPPER, METAL);
  }

  lantern(m, -9.6, 8.6, -7, -2.75, 'v1', 0.2); lantern(m, 4.5, 8.6, -14, -7.05, 'v0', 0.45); lantern(m, -8, 1.7, -13.7, -9, 'v1', 0.7); lantern(m, -6.5, -1, -17.3, -14.1, 'v1', 0.9);
  // Two white banners beside the old house.
  const s = side([-208.26, -340.85], [-201.18, -333.74], [-203, -342]); for (const u of [s.len - 1.9, s.len - 0.95]) { beam(m, s, u, u + 0.6, 0.06, 0.1, LOW + 0.7, ROOF - 0.5, C('#ecebe4')); for (let k = 0; k < 9; k++) beam(small, s, u + 0.22, u + 0.38, 0.1, 0.104, LOW + 1.1 + k * 0.23, LOW + 1.1 + k * 0.23 + 0.09 + 0.05 * chance(6, k), COAL); }
}

/** Low walls of red granite round the terrace and the seat, and the steps of timber beside it. */
export function gyllenbergGround(m: Mesher, t: Terrain) {
  const wall = (line: P2[], h: number) => { for (let i = 1; i < line.length; i++) { const s = side(line[i - 1], line[i], HUB), n = Math.max(1, Math.round(s.len / 1.5)), g = [...Array(n + 1).keys()].map((k) => { const p = s.at((s.len * k) / n, 0, 0); return t.ground(p[0], p[2]); }), y = Math.max(...g) + h; beam(m, s, -0.1, s.len + 0.1, -0.15, 0.15, Math.min(...g) - 0.5, y, GRANITE, [STYLE.plain, TEXTURE.render, 0.45]); beam(m, s, -0.13, s.len + 0.13, -0.18, 0.18, y, y + 0.06, GRANITE); } };
  wall(LOW_WALL, 0.42); dryWall(m, t, SEAT, 0.42, 0.5);
  for (let k = 0; k < 7; k++) { const x = -212.5 + k * 0.33, z = -367.2 - k * 0.25; beam(m, side([x - 0.45, z + 0.6], [x + 0.45, z - 0.6], [x + 1, z - 1]), 0, 1.5, -0.32, 0.05, t.ground(x, z) - 0.3, t.ground(x, z) + 0.05, C('#7a6750'), [STYLE.plain, TEXTURE.wood, 0.4]); }
}
const LOW_WALL: P2[] = [[-211.9, -356.2], [-213.6, -357.7], [-214.6, -359.7]];
/** Loose stones round the bench in the garden. */
const SEAT: P2[] = [[-234.8, -325.4], [-229.9, -320.6], [-225.2, -325.4]];
export const gyllenbergLines = (): P2[][] => [LOW_WALL, SEAT];

/** Light that falls out through the glass after dark, and the lantern by the door. */
export const gyllenbergGlow = (): [number, number, number, number, number][] => [
  ...[1, 3, 5, 7, 9].map((k): [number, number, number, number, number] => { const [x, z] = BEND[k], l = Math.hypot(x - HUB[0], z - HUB[1]); return [x + ((HUB[0] - x) / l) * 0.9, z + ((HUB[1] - z) / l) * 0.9, LOW + 2.4, 2.3, 0.3]; }),
  ...[0.2, 0.5, 0.8].map((k): [number, number, number, number, number] => [-195.2 + 9.9 * k, -332.2 - 8.2 * k, LOW + 2.4, 2.2, 0.28]), (() => { const [x, z] = V.p(3, 0.6); return [x, z, G + 2.3, 2.3, 0.35] as [number, number, number, number, number]; })(),
];

/** Chairs and tables on the terrace, the seat in the garden, the old well and the flagpole. */
export function gyllenbergThings(): Thing[] {
  const white = painted('#ecebe5', 0.5), one = (geometry: THREE.BufferGeometry, spots: number[][], solid: number[][] = [], range = 140): Thing => ({ geometry, spots, solid, lines: [], range }), T = [[-210.3, -361.6], [-209.6, -363.9], [-210.6, -358.9]], stone: Stuff = ['#775149', 0.85, 0, 0];
  const table = join([turned([[0.24, 0.0], [0.24, 0.03], [0.05, 0.05], [0.035, 0.7]], white), disc(0.36, 0.028, 0, 0.72, 0, 'y', white, 28)]);
  const chair = join([soft(0.44, 0.03, 0.43, 0, 0.45, 0, white), ...[-0.2, 0.2].flatMap((x) => [rod([[x, 0, 0.2], [x, 0.45, 0.19]], 0.013, white), rod([[x, 0, -0.22], [x, 0.45, -0.19], [x, 0.85, -0.25]], 0.013, white)]), ...Array.from({ length: 6 }, (_, k) => soft(0.4, 0.035, 0.012, 0, 0.52 + k * 0.058, -0.2 - k * 0.0085, white))]);
  const bench = join([...[-0.15, 0, 0.15].map((z) => soft(1.4, 0.04, 0.13, 0, 0.44, z, wood('#a98c66', 1))), ...[0.6, 0.76].map((y) => soft(1.4, 0.1, 0.03, 0, y, -0.25, wood('#a98c66', 1))), ...[-0.55, 0.55].flatMap((x) => [soft(0.06, 0.6, 0.06, x, 0.13, 0.17, wood('#8d7a62', 2)), soft(0.06, 1, 0.06, x, 0.33, -0.22, wood('#8d7a62', 2))])]);
  const well = join([dress(new THREE.CylinderGeometry(0.62, 0.66, 0.9, 24, 1, true).translate(0, 0.35, 0), stone), dress(new THREE.CylinderGeometry(0.48, 0.48, 0.6, 24, 1, true).scale(-1, 1, 1).translate(0, 0.5, 0), DARK), dress(new THREE.RingGeometry(0.48, 0.62, 24).rotateX(-Math.PI / 2).translate(0, 0.8, 0), stone), dress(new THREE.CircleGeometry(0.48, 24).rotateX(-Math.PI / 2).translate(0, 0.45, 0), plastic('#1f2a2c', 0.1))]);
  const pole = join([rod([[0, -0.3, 0], [0, 10, 0]], 0.05, white, 10), disc(0.08, 0.12, 0, 10.05, 0, 'y', painted('#c9a13c'), 12), turned([[0.2, 0], [0.2, 0.25], [0.06, 0.3]], stone)]), notice = join([soft(0.62, 0.9, 0.03, 0, 0.62, 0, plastic('#e9e7df')).rotateX(-0.22), soft(0.62, 0.9, 0.03, 0, 0.62, -0.28, plastic('#e9e7df')).rotateX(0.2), soft(0.4, 0.3, 0.034, 0, 0.75, 0, plastic('#8a6a3a')).rotateX(-0.22)]);
  const seats = T.flatMap(([x, z], k) => Array.from({ length: k ? 2 : 3 }, (_, i) => { const a = 0.6 + k * 1.3 + i * (k ? Math.PI : 2.1); return [x + Math.sin(a) * 0.72, z + Math.cos(a) * 0.72, a + Math.PI + 0.25 * (chance(8, k * 3 + i) - 0.5)]; }));
  // Roses and hydrangeas in the bed before the house and along its foot.
  const flowers = (c: string, r: number, seed: number) => join(Array.from({ length: 13 }, (_, k) => { const a = k * 2.4, d = 0.62 * Math.sqrt((k + 0.5) / 13), x = Math.cos(a) * d, z = Math.sin(a) * d, y = 0.44 - 0.28 * d + 0.12 * chance(seed, k), q = r * (0.8 + 0.4 * chance(seed + 1, k)); return join([...Array.from({ length: 16 }, (_, i) => { const h = 1 - (i + 0.5) / 9, w = Math.sqrt(Math.max(0, 1 - h * h)), b = i * 2.4; return dress(new THREE.IcosahedronGeometry(q * 0.42, 0).rotateY(i).scale(1, 0.7, 1).translate(x + Math.cos(b) * w * q * 0.75, y + h * q * 0.6, z + Math.sin(b) * w * q * 0.75), plastic('#' + new THREE.Color(c).multiplyScalar(0.78 + 0.3 * chance(seed + 2, k * 16 + i)).getHexString(), 0.9)); }), rod([[x * 0.5, 0, z * 0.5], [x, y, z]], 0.006, plastic('#3f5a2c', 0.9), 4), ...[0, 1, 2].map((i) => dress(new THREE.SphereGeometry(0.075, 6, 4).scale(1, 0.18, 0.6).rotateY(a + i * 2.1).translate(x + 0.08 * Math.cos(a + i * 2.1), y - 0.09 - 0.07 * i, z + 0.08 * Math.sin(a + i * 2.1)), plastic('#38562a', 0.8)))]); }));
  const n = V.p(0.9, 1.4), bed = (from: number, count: number): number[][] => Array.from({ length: count }, (_, k) => [-201 + 5.2 * (chance(11, from + k) - 0.5), -322.6 + 3.0 * (chance(12, from + k) - 0.5), k * 1.3]);
  // Slim conifers against the wall of the house: sprays that point up and lie close, darker within.
  const slim = (h: number, r: number, seed: number) => {
    const by: number[][] = [[], [], [], [], []], way = new THREE.Vector3(), out = new THREE.Vector3(), over = new THREE.Vector3();
    for (let k = 0; k < 2600; k++) {
      const v = 1 - Math.sqrt(1 - 0.995 * chance(seed, k)), a = k * 2.39996 + chance(seed + 1, k), lobe = 1 + 0.13 * Math.sin(a * 3 + v * 9 + seed) + 0.08 * Math.sin(a * 7 - v * 17), d = r * lobe * Math.min(1, v * 9 + 0.55) * (1 - v) ** 0.72 * (0.86 + 0.17 * chance(seed + 2, k)), y = 0.06 + v * (h - 0.14), l = 0.10 + 0.09 * chance(seed + 3, k), w = 0.016 + 0.014 * chance(seed + 4, k);
      out.set(Math.cos(a), 0, Math.sin(a)); way.set(out.x * 0.5, 1, out.z * 0.5).addScaledVector(over.set(-out.z, 0, out.x), 1.0 * (chance(seed + 5, k) - 0.5)).normalize(); const b = chance(seed + 6, k) * Math.PI; over.set(-out.z * Math.cos(b), 0.25 * Math.sin(b), out.x * Math.cos(b)).addScaledVector(out, Math.sin(b) * 0.8).normalize();
      const p = (e: number, side: number) => [out.x * d + way.x * l * e + over.x * w * side, y + way.y * l * e + over.y * w * side, out.z * d + way.z * l * e + over.z * w * side], [q0, q1, q2, q3] = [p(0, 0), p(0.55, 1), p(1, 0), p(0.55, -1)], to = by[Math.floor(chance(seed + 7, k) * 5)]; to.push(...q0, ...q1, ...q2, ...q0, ...q2, ...q3, ...q0, ...q2, ...q1, ...q0, ...q3, ...q2);
    }
    const parts = by.map((l, i) => {
      const g = new THREE.BufferGeometry(), n: number[] = [], uv: number[] = []; for (let k = 0; k < l.length; k += 3) { out.set(l[k], 0, l[k + 2]).normalize(); out.y = 0.45; out.normalize(); n.push(out.x, out.y, out.z); uv.push(0, 0); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(l, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return dress(g, [['#2c4726', '#355230', '#243c22', '#41603a', '#2f4a2c'][i], 0.9, 0, 0]);
    });
    return join([...parts, turned([[r * 0.45, 0], [r * 0.82, h * 0.1], [r * 0.62, h * 0.4], [r * 0.3, h * 0.75], [0.01, h * 0.93]], ['#16240f', 1, 0, 0])]);
  }, firs = [[6.5, 1.9, 0.42, 3], [7.55, 2.35, 0.46, 9], [9.95, 2.1, 0.40, 15]].map(([u, h, r, k]) => one(slim(h, r, k), [[...V.p(u, 0.95), k]], [[...V.p(u, 0.95), r * 0.8]], 420));
  return [...firs, one(table, T.map(([x, z]) => [x, z, 0]), T.map(([x, z]) => [x, z, 0.38])), one(chair, seats, seats.map(([x, z]) => [x, z, 0.22])), one(bench, [[-232.0, -325.4, Math.PI / 2], [-229.9, -327.6, 0]], [[-232.0, -325.4, 0.4], [-229.9, -327.6, 0.4]]), one(well, [[-228.7, -338.3, 0]], [[-228.7, -338.3, 0.7]]), one(flowers('#b3202c', 0.045, 5), bed(0, 7), [], 90), one(flowers('#dcdccb', 0.062, 7), [...bed(20, 4), [...V.p(5.0, 0.7), 1], [...V.p(9, 0.7), 2], [...V.p(-1.8, -1.6), 0], [...V.p(-2.2, -3), 2]], [], 90),
    one(pole, [[-216.3, -320.4, 0]], [[-216.3, -320.4, 0.2]], 400), one(notice, [[...n, 0.8]], [[...n, 0.35]])];
}
