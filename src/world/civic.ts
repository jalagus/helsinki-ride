// Public buildings and notable blocks of Lauttasaari, after the city museum's survey: each gets its true materials and what people know it by.
import * as THREE from 'three';
import { addBuilding, balcony, box, type Mesher } from './buildings';
import type { Building } from './data';
import { chimney, DARK, flagpole, front, look, Plan, plinth, portal, roof, row, type Win } from './kit';
import { baseOf, beam, C, cap, FLAT, glass, ledge, METAL, outward, type P2, pane, type Side, sidesOf, sign, walls } from './shapes';
import { STYLE, TEXTURE } from './styles';
import type { Terrain } from './terrain';

const middle = (s: Side) => { const [x, , z] = s.at(s.len / 2, 0, 0); return [x, z]; };
/** The wall whose middle is nearest to a point on the map. */
const facing = (ring: P2[], x: number, z: number, min = 3) => sidesOf(ring).filter((s) => s.len > min).sort((p, q) => { const [a, b] = middle(p), [c, d] = middle(q); return Math.hypot(a - x, b - z) - Math.hypot(c - x, d - z); })[0];
const floorOf = (b: Building) => (b.h - (b.u === 'home' ? 1 : 0.4)) / b.f;
const lowest = (r: P2[], t: Terrain) => Math.min(...r.map(([x, z]) => t.ground(x, z)));

/** Letters centred on a wall. */
const letters = (m: Mesher, s: Side, text: string, u: number, y: number, size: number, c: THREE.Color, o = 0.08) => { const w = (text.length * 5.6 - 1.6) * (size / 6), [x, h, z] = s.at(u - w / 2, o, y); sign(m, text, x, h, z, s.dx, s.dz, size, c); };

/** The telephone exchange of 1938: brown render, stone at the foot, white bay windows round the corners upstairs. */
export function exchange(m: Mesher, b: Building, t: Terrain) {
  const a = new Plan([192.9, -247.9], [213, -251.3]), L = 20.4, W = 11.9, ring = b.p as P2[], low = lowest(ring, t) - 1.5, y = baseOf(ring, t) + 0.9, up = y + 3.7, eave = y + 7.6, l = look('#7d6249', TEXTURE.render, '#d9d5c8');
  a.sides(0, L, -W, 0).forEach((s, i) => {
    const long = s.len > 15, upper: Win[] = long ? row(5, 3.4, s.len - 3.4, 1.55, up + 0.75, up + 2.4, 2, 1) : [[s.len / 2, 1.3, up + 0.2, up + 2.4, 2, 1]];
    front(m, s, y, eave, [...upper, ...(long ? row(i === 0 ? 9 : 7, i === 0 ? 4.2 : 1, s.len - 1, 0.62, y + 1, y + 2.5, 1, 2) : row(4, 1.2, s.len - 1.2, 0.62, y + 1, y + 2.5, 1, 2))], l, i === 0 ? [[2.4, 1.3, y + 0.05, y + 2.6, 2, 3]] : []);
    plinth(m, s, low, y, C('#8d8478')); beam(m, s, 0, s.len, 0, 0.05, up - 0.12, up + 0.04, C('#6b533d'), FLAT);
    // Each bay wraps the corner: a box of white frames standing out from both walls.
    beam(m, s, -0.62, 1.9, 0, 0.62, up + 0.55, up + 0.7, C('#d9d5c8'), FLAT); beam(m, s, -0.62, 1.9, 0, 0.62, up + 2.45, up + 2.62, C('#d9d5c8'), METAL);
    beam(m, s, s.len - 1.9, s.len + 0.62, 0, 0.62, up + 0.55, up + 0.7, C('#d9d5c8'), FLAT); beam(m, s, s.len - 1.9, s.len + 0.62, 0, 0.62, up + 2.45, up + 2.62, C('#d9d5c8'), METAL);
    for (const [u0, u1] of [[-0.6, 1.88], [s.len - 1.88, s.len + 0.6]]) { glass(m, s, u0, u1, up + 0.7, up + 2.45, 0.58, 0.82, 1.75, 0.6); for (let k = 0; k <= 3; k++) beam(m, s, u0 + ((u1 - u0 - 0.07) * k) / 3, u0 + ((u1 - u0 - 0.07) * k) / 3 + 0.07, 0.55, 0.62, up + 0.7, up + 2.45, C('#d9d5c8'), FLAT); }
    for (const [u, d] of [[1.86, 1], [s.len - 1.86, -1]]) m.face([s.at(u, 0, up + 0.7), s.at(u, 0.58, up + 0.7), s.at(u, 0.58, up + 2.45), s.at(u, 0, up + 2.45)], C(d > 0 ? '#cfcabd' : '#c9c4b7'), FLAT, false);
    if (!long) { // Balcony with an iron rail in the end wall.
      balcony(m, (u, o, h) => s.at(u, o, up + h), s.len / 2 - 1.3, s.len / 2 + 1.3, 1.1, 'metal', C('#3a3d3f'), C('#7d6249'), 0.3, false);
    }
  });
  const top = roof(m, a, 0, L, -W, 0, eave, { cover: 'sheet', c: '#4a4442', pitch: 0.36, over: 1.05, hip: [5.2, 5.2], trim: C('#cfc6b2') });
  chimney(m, a, L * 0.6, -W / 2, 1.1, 0.7, top - 0.9, top + 1.5, C('#7d6249'), false);
}

/** Pohjoiskaari 15 of 1938: two yellow wings, a tall strip of glass where they meet, and rounded balconies one above another. */
export function yellowBlock(m: Mesher, b: Building, t: Terrain) {
  addBuilding(m, { ...b, c: '#d8b765', m: 'render', y: 1938, u: 'home', b: ['concrete', '#d8c58f'], k: ['felt', '#4b4a48'] }, t, true);
  const ring = outward(b), base = baseOf(ring, t), y0 = base + 1, y1 = base + b.h - 0.7, floor = floorOf(b), at = (x: number, z: number) => sidesOf(ring).find((s) => { const [p, , q] = s.at(0, 0, 0); return Math.hypot(p - x, q - z) < 0.6; });
  for (const s of sidesOf(ring)) plinth(m, s, lowest(ring, t) - 1.5, y0, C('#8c7a70'));
  // The stairs behind dark glass, on both sides of the inner corner.
  for (const s of sidesOf(ring)) for (const [u, x, z] of [[0, ...middleOf(s.at(0, 0, 0))], [s.len, ...middleOf(s.at(s.len, 0, 0))]]) if (Math.hypot(x - 676.5, z + 589.7) < 0.5) {
    const u0 = u ? s.len - 2.3 : 0.02, u1 = u ? s.len - 0.02 : 2.3; glass(m, s, u0, u1, y0 + 0.2, y1, 0.05, 0.75, floor / 2, 0.71); for (const e of [u0, u1 - 0.09]) beam(m, s, e, e + 0.09, 0, 0.12, y0, y1, DARK, METAL);
    if (!u) beam(m, s, -0.1, 2.9, 0, 1.5, y0 + 2.5, y0 + 2.66, C('#d8c58f'), FLAT);
  }
  // Curved fronts.
  const s = at(669.3, -584.5) ?? sidesOf(ring)[1], half = 1.9, u = s.len / 2, N = 10;
  for (let f = 1; f < b.f; f++) {
    const y = y0 + f * floor - 0.12, p = (k: number, d: number, h: number) => { const v = -1 + (2 * k) / N; return s.at(u + v * half, 0.02 + (1.45 - d) * Math.sqrt(Math.max(0, 1 - v ** 4)) , y + h); };
    for (let k = 0; k < N; k++) for (const [h0, h1, c] of [[-0.16, 0.85, '#d8b765'], [0.95, 1, '#3a3d3f']] as const) { m.face([p(k, 0, h0), p(k + 1, 0, h0), p(k + 1, 0, h1), p(k, 0, h1)], C(c), [STYLE.plain, h1 > 0.9 ? 0 : TEXTURE.render, 0.3], false, [[k * 0.4, h0], [k * 0.4 + 0.4, h0], [k * 0.4 + 0.4, h1], [k * 0.4, h1]]); }
    for (const h of [-0.16, 0]) m.face(Array.from({ length: N + 1 }, (_, k) => p(k, 0, h)), C('#bfb9a8'), FLAT, h === 0);
  }
}
const middleOf = (p: number[]) => [p[0], p[2]];

/** Pajalahti school, 1930: pale walls on red granite, tall windows, and little eyebrows in a dark roof. */
export function pajalahti(m: Mesher, b: Building, t: Terrain) {
  if (b.h < 6) return addBuilding(m, b, t);
  addBuilding(m, { ...b, c: '#d6cdb6', m: 'render', y: 1930, u: 'work', r: 'flat' }, t, true);
  const a = new Plan([-111, -45.6], [-81.5, -40.4]), ring = outward(b), base = baseOf(ring, t), eave = base + b.h - 0.05, L = 29.6, W = 17;
  for (const s of sidesOf(ring)) plinth(m, s, lowest(ring, t) - 1.5, base + 0.75, C('#8a5a4c'));
  roof(m, a, 0, L, 0, W, eave, { cover: 'sheet', c: '#3f4346', pitch: 0.5, over: 0.75, hip: [8, 8], trim: C('#d6cdb6') });
  for (const [v, k] of [[0, -1], [W, 1]]) for (const u of [9.6, L / 2, L - 9.6]) {
    // Half a barrel lying in the slope, glazed at the front.
    const y = eave + 1.15, front_ = v - k * 2.3, back = v - k * 5, N = 8, p = (i: number, w: number, r: number) => { const q = Math.PI - (i * Math.PI) / N; return a.at(u + Math.cos(q) * r, w, y + Math.sin(q) * r * 0.72); };
    for (let i = 0; i < N; i++) { m.face([p(i, front_ + k * 0.15, 1.15), p(i + 1, front_ + k * 0.15, 1.15), p(i + 1, back, 1.15), p(i, back, 1.15)], C('#3f4346'), [STYLE.sheet, 0, 0.3]); m.face([a.at(u, front_, y), p(i, front_, 1.0), p(i + 1, front_, 1.0)], C('#1d2326'), [STYLE.metal, 0, 0.3], false); m.face([p(i, front_ + k * 0.04, 1.15), p(i + 1, front_ + k * 0.04, 1.15), p(i + 1, front_ + k * 0.04, 0.98), p(i, front_ + k * 0.04, 0.98)], C('#d6cdb6'), FLAT, false); }
  }
}

/** The volunteer fire brigade's house of 1965: four garage doors of small panes under a wide blank wall. */
export function fireStation(m: Mesher, b: Building, t: Terrain) {
  const a = new Plan([-66, -24.4], [-28.2, -16.7]), L = 38.6, W = 12.6, ring = b.p as P2[], low = lowest(ring, t) - 1.5, y = baseOf(ring, t) + 0.1, eave = y + b.h - 0.6, l = look('#d9c78f', TEXTURE.pebble, '#3b2f28');
  a.sides(0, L, -W, 0).forEach((s) => {
    const long = s.len > 20, yard = long && s.dx > 0;
    const w: Win[] = yard ? [...row(5, 20.5, 38, 2.2, y + 1, y + 2.5, 3), ...row(5, 20.5, 38, 2.2, y + 4.4, y + 5.9, 3), ...row(5, 20.5, 38, 2.2, y + 7.8, y + 9.3, 3)] : long ? [1, 4.4, 7.8].flatMap((h) => row(10, 1, 37.6, 2.2, y + h, y + h + 1.5, 3)) : [4.4, 7.8].map((h): Win => [s.len / 2, 1.5, y + h, y + h + 1.5, 2]);
    front(m, s, y, eave, w, l); plinth(m, s, low, y + 0.02, C('#7f7d78'), TEXTURE.concrete);
    if (yard) for (let k = 0; k < 4; k++) {
      const u = 0.9 + k * 4.7, h = 4.1; beam(m, s, u - 0.12, u + 4.12, 0, 0.1, y, y + h + 0.14, C('#8d887d'), FLAT); beam(m, s, u, u + 4, 0.08, 0.13, y + 0.05, y + h, C('#7a2b22'), [STYLE.plain, TEXTURE.wood, 0.3]);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) pane(m, s, u + 0.14 + i * 0.63, u + 0.68 + i * 0.63, y + 1.75 + j * 0.72, y + 2.36 + j * 0.72, 0.145, C('#2b2e31'), [STYLE.glazed, 0, 0.2 + i * 0.1], 0.54, 0.61);
    }
  });
  { const s = a.sides(0, L, -W, 0)[1], p = s.at(s.len / 2, 1, 0); portal(m, s, s.len / 2, 1.9, t.ground(p[0], p[2]), C('#7a2b22')); }
  roof(m, a, 0, L, -W, 0, eave, { cover: 'sheet', c: '#5b5f60', pitch: 0.14, over: 0.45, trim: C('#4c4f50'), gable: l });
  const [x, z] = a.p(-3.5, 2.5); flagpole(m, x, z, t.ground(x, z), 10);
}

/** The library and youth house of 1986: one floor of dark red brick with its name on the wall. */
export function library(m: Mesher, b: Building, t: Terrain) {
  addBuilding(m, { ...b, c: '#74402f', m: 'brick', y: 1986, k: ['felt', '#56534f'] }, t, true);
  const ring = outward(b), y = baseOf(ring, t) + b.h;
  ledge(m, ring, 0.12, y - 0.55, y + 0.05, C('#59443a'), STYLE.sheet);
  for (const [x, z] of [[228, -146], [207, -171]]) { const s = facing(ring, x, z, 5); letters(m, s, 'KIRJASTO', s.len / 2, y - 1.12, 0.5, C('#e6e3da')); }
  // Lanterns of glass on the flat roof.
  for (const [x, z] of [[216, -158], [224, -132], [228, -104]]) { box(m, x, z, 0.98, 0.2, 3.2, 1.6, y, y + 0.5, C('#59443a'), 0.3, STYLE.metal); for (const k of [-1, 1]) { const p = (u: number, v: number, h: number) => [x + 0.98 * u - 0.2 * v, y + h, z + 0.2 * u + 0.98 * v]; m.face([p(-3.2, k * 1.6, 0.5), p(3.2, k * 1.6, 0.5), p(3.2, 0, 1.6), p(-3.2, 0, 1.6)], C('#8fa3a6'), [STYLE.balcony, 8, 0.3]); } }
}

/** The big school of 1968: brick between ribbons of glass in reddish frames, and beside it the swimming hall. */
export function yhteiskoulu(m: Mesher, b: Building, t: Terrain) {
  const hall = b.h < 10;
  addBuilding(m, { ...b, c: hall ? '#8a4e3a' : '#935540', m: 'brick', y: 1968, k: ['felt', '#4d4b49'] }, t, true);
  const ring = outward(b), y = baseOf(ring, t);
  for (const s of sidesOf(ring)) if (s.len > 6) {
    beam(m, s, 0, s.len, 0, 0.06, y + b.h - 0.55, y + b.h - 0.12, C('#4a3029'), METAL);
    if (!hall) for (let f = 0; f < b.f; f++) beam(m, s, 0.05, s.len - 0.05, 0, 0.05, y + 0.4 + (f + 0.86) * floorOf(b), y + 0.4 + (f + 0.92) * floorOf(b), C('#6e3425'), FLAT);
  }
}

/** The navy's headquarters of 1952: yellow roughcast on slate, two roofs of tile meeting at an angle, anchors at the door. */
export function navy(m: Mesher, b: Building, t: Terrain) {
  const ring = outward(b), base = baseOf(ring, t) + 0.7, low = lowest(ring, t) - 1.5, eave = base + 6.6, l = look('#d3b872', TEXTURE.pebble, '#e0dccf');
  // Windows start above the ground outside, which climbs up the walls on the hill side; those left without light are not built.
  const clear = (s: Side, list: Win[]) => list.flatMap(([u, w, lo, hi, ...panes]): Win[] => { const y = Math.max(...[-0.8, 0, 0.8].map((d) => { const p = s.at(u + d, 0.7, 0); return t.ground(p[0], p[2]); })) + 0.35; return hi - Math.max(lo, y) < 0.7 ? [] : [[u, w, Math.max(lo, y), hi, ...panes]]; });
  const A = new Plan([387.3, -712.1], [354.8, -734.6]), LA = 39.5, WA = 11.8; A.sides(0, LA, 0, WA).forEach((s) => { const long = s.len > 15, n = long ? 10 : 2; front(m, s, base, eave, clear(s, [0.9, 4].flatMap((h) => row(n, 0.8, s.len - 0.8, 1.35, base + h, base + h + 1.5, 2, 1))), l); plinth(m, s, low, base, C('#4d5154')); });
  // The second wing runs along the last part of the outline.
  const B = new Plan([395.8, -711.4], [409.9, -731.7]), LB = 24.7, WB = -11.6; B.sides(0, LB, WB, 0).forEach((s) => { const long = s.len > 15, n = long ? 6 : 2; front(m, s, base, eave, clear(s, [0.9, 4].flatMap((h) => row(n, 0.8, s.len - 0.8, 1.35, base + h, base + h + 1.5, 2, 1))), l); plinth(m, s, low, base, C('#4d5154')); });
  const cover = { cover: 'tile' as const, c: '#7c4132', pitch: 0.62, over: 0.55, trim: C('#dcd6c4') };
  const ridge = roof(m, A, 0, LA, 0, WA, eave, { ...cover, hip: [4.4, 4.4] }); roof(m, B, 0, LB, WB, 0, eave, { ...cover, hip: [4.4, 4.4] });
  chimney(m, A, 12, WA / 2 - 0.6, 1.2, 0.8, ridge - 1, ridge + 1.1); chimney(m, A, 28, WA / 2 + 0.6, 1.2, 0.8, ridge - 1, ridge + 1.1); chimney(m, B, 13, WB / 2, 1.2, 0.8, ridge - 1, ridge + 1.1);
  // Glazed entrance with a balcony above, the blue emblem, two anchors.
  const s = B.sides(0, LB, WB, 0)[2], u = s.len * 0.55, y = base; glass(m, s, u - 1.7, u + 1.7, y + 0.05, y + 2.7, 0.05, 0.85, 2.65, 0.4); for (let k = 0; k <= 4; k++) beam(m, s, u - 1.74 + k * 0.85, u - 1.66 + k * 0.85, 0, 0.09, y, y + 2.7, C('#5b3a26'), FLAT);
  beam(m, s, u - 2.4, u + 2.4, 0, 1.5, low, y, C('#77736c'), [STYLE.plain, TEXTURE.rock, 0.4]); balcony(m, (p, o, h) => s.at(p, o, y + 3.05 + h), u - 2.2, u + 2.2, 1.3, 'metal', C('#3a3d3f'), C('#d3b872'), 0.3, false);
  disc(m, s, u, y + 5.6, 0.46, 0.05, '#1f3f74'); disc(m, s, u, y + 5.6, 0.36, 0.07, '#e4e1d6'); disc(m, s, u, y + 5.6, 0.3, 0.09, '#1f3f74');
  for (const d of [-3.4, 3.4]) anchor(m, s, u + d, 1.6, t);
}
const disc = (m: Mesher, s: Side, u: number, y: number, r: number, o: number, c: string) => { m.face(Array.from({ length: 20 }, (_, k) => { const a = (k / 20) * Math.PI * 2; return s.at(u + Math.cos(a) * r, o, y + Math.sin(a) * r); }), C(c), METAL, false); };
function anchor(m: Mesher, s: Side, u: number, o: number, t: Terrain) {
  const [x, , z] = s.at(u, o, 0), y = t.ground(x, z), c = C('#22262a');
  beam(m, s, u - 0.5, u + 0.5, o - 0.3, o + 0.3, y - 0.4, y + 0.18, C('#8b8882'), [STYLE.plain, TEXTURE.rock, 0.4]); beam(m, s, u - 0.06, u + 0.06, o - 0.05, o + 0.05, y + 0.18, y + 1.75, c, METAL); beam(m, s, u - 0.5, u + 0.5, o - 0.05, o + 0.05, y + 1.35, y + 1.45, c, METAL);
  for (const k of [-1, 1]) for (let i = 0; i < 5; i++) { const a0 = (i / 5) * 1.25, a1 = ((i + 1) / 5) * 1.25, p = (a: number, r: number) => s.at(u + k * Math.sin(a) * r, o, y + 0.95 - Math.cos(a) * r); m.face([p(a0, 0.66), p(a1, 0.66), p(a1, 0.8 - i * 0.012), p(a0, 0.8 - i * 0.01)], c, METAL, false); }
  for (const k of [-1, 1]) m.face([s.at(u + k * 0.78, o, y + 0.95), s.at(u + k * 0.5, o, y + 0.72), s.at(u + k * 0.8, o, y + 0.6)], c, METAL, false);
}

/** The Radiator house of 1948: grey-pink brick on granite, red chimneys and orange doors. */
export function radiator(m: Mesher, b: Building, t: Terrain) {
  addBuilding(m, { ...b, c: '#b39e92', m: 'brick', y: 1948, b: ['metal', '#5c6a5e'], k: ['felt', '#4a4846'] }, t);
  const ring = outward(b), y = baseOf(ring, t);
  for (const s of sidesOf(ring)) {
    if (s.len > 1) plinth(m, s, lowest(ring, t) - 1.5, y + 0.95, C('#7f7772'));
    if (s.len > 14) for (const u of [s.len * 0.28, s.len * 0.74]) { beam(m, s, u - 0.85, u + 0.85, 0, 0.09, y - 0.1, y + 3.1, C('#8a827b'), [STYLE.plain, TEXTURE.rock, 0.4]); beam(m, s, u - 0.62, u + 0.62, 0.08, 0.13, y, y + 2.2, C('#b4622c'), [STYLE.plain, TEXTURE.wood, 0.3]); glass(m, s, u - 0.6, u + 0.6, y + 2.25, y + 2.9, 0.11, 0.6, 0.65, 0.4); beam(m, s, u - 1.3, u + 1.3, 0, 1.0, y + 3.1, y + 3.2, C('#7c4132'), METAL); }
  }
  for (const [x, z] of [[-381, -419], [-393, -421], [-404, -409], [-406, -394]]) { box(m, x, z, 0.98, 0.19, 0.75, 0.5, y + b.h - 0.1, y + b.h + 1.9, C('#8f4a38'), 0.3); box(m, x, z, 0.98, 0.19, 0.85, 0.6, y + b.h + 1.9, y + b.h + 2.02, C('#5d5c59'), 0.3); }
}

/** The scouts' house of 1972: bands of yellow brick and dark-framed glass over a ground floor of dark metal. */
export function scouts(m: Mesher, b: Building, t: Terrain) {
  const ring = outward(b), base = baseOf(ring, t), low = lowest(ring, t) - 1.5, brick = C('#c0a26a'), H = b.h - 0.4, f = H / 3;
  walls(m, ring, low, base + 0.3, C('#5e5c59'), STYLE.plain, TEXTURE.concrete);
  for (const s of sidesOf(ring)) {
    beam(m, s, 0, s.len, -0.4, -0.16, base + 0.3, base + f, C('#33383a'), [STYLE.plain, TEXTURE.metal, 0.3]); for (let u = 1; u + 2.6 < s.len; u += 3.4) glass(m, s, u, u + 2.6, base + 0.6, base + f - 0.45, -0.14, 0.87, 2.4, 0.3 + (u % 3) * 0.2);
    for (const k of [1, 2]) { const y = base + k * f; beam(m, s, 0, s.len, -0.4, 0.02, y, y + 1.15, brick, [STYLE.plain, TEXTURE.brick, 0.4]); glass(m, s, 0, s.len, y + 1.15, y + 2.85, -0.1, 1.2, 1.7, 0.2 * k); for (let u = 0; u <= s.len + 0.01; u += s.len / Math.round(s.len / 1.2)) beam(m, s, u - 0.04, u + 0.04, -0.12, -0.03, y + 1.15, y + 2.85, C('#2a2320'), METAL); beam(m, s, 0, s.len, -0.4, 0.02, y + 2.85, y + f + 0.01, brick, [STYLE.plain, TEXTURE.brick, 0.4]); }
    beam(m, s, -0.03, s.len + 0.03, -0.3, 0.07, base + H, base + H + 0.32, C('#3a3f41'), METAL);
  }
  cap(m, ring, base + H + 0.05, C('#4f4d4a'));
  const s = facing(ring, 176, 192), step = s.at(s.len / 2, 1, 0); portal(m, s, s.len / 2, 2, t.ground(step[0], step[2]), C('#5b3a26'), -0.14); for (let k = 0; k < 3; k++) { const [x, , z] = s.at(s.len / 2 - 3 + k * 3, 5, 0); flagpole(m, x, z, t.ground(x, z), 9); }
}

/** The old ward of the Maria hospital, 1951: grey-brown roughcast under a hipped roof of dark sheet. */
export function ward(m: Mesher, b: Building, t: Terrain) { addBuilding(m, { ...b, c: '#a08c74', m: 'render', y: 1951, r: 'flat', b: ['metal', '#4c5450'] }, t, true); const a = new Plan([-210.9, 33.4], [-206, 10]), y = baseOf(b.p as P2[], t) + b.h; const r = { cover: 'sheet' as const, c: '#46494b', pitch: 0.4, over: 0.4 }; roof(m, a, 0, 28, 0, 17.2, y + 0.1, { ...r, hip: [7, 6] }); roof(m, a, 17, 56.8, 7.2, 19.4, y + 0.1, { ...r, hip: [5, 5] }); }

/** Restaurant and sailing club at the harbour: long terraces with parasols and signal masts. */
export function bluePeter(m: Mesher, b: Building, t: Terrain) {
  addBuilding(m, { ...b, c: '#d8d6cd', m: 'wood', y: 1995, k: ['felt', '#3b3d3f'] }, t, true);
  const ring = outward(b), y = baseOf(ring, t), s = facing(ring, 679, 646, 8), floor = y + 0.15;
  ledge(m, ring, 0.6, y + b.h - 0.6, y + b.h + 0.02, C('#1f3f63'), STYLE.metal); letters(m, s, 'BLUE PETER', s.len / 2, y + b.h - 0.48, 0.38, C('#e4e4de'), 0.6);
  beam(m, s, 0, s.len, 0, 6, floor - 0.5, floor, C('#9a6a50'), [STYLE.plain, TEXTURE.wood, 0.3]);
  for (let u = 0; u <= s.len; u += s.len / 8) beam(m, s, u - 0.03, u + 0.03, 5.92, 5.98, floor, floor + 1.05, C('#5b6063'), METAL); beam(m, s, 0, s.len, 5.92, 5.98, floor + 1.02, floor + 1.08, C('#5b6063'), METAL);
}
export function signalMast(m: Mesher, x: number, z: number, t: Terrain) {
  const y = t.ground(x, z), white = C('#e4e4de'); box(m, x, z, 1, 0, 0.09, 0.09, y - 0.5, y + 13, white, 0.3, STYLE.metal); box(m, x, z, 0.8, 0.6, 2.4, 0.05, y + 8.4, y + 8.5, white, 0.3, STYLE.metal);
  const flags = ['#1f3f74', '#e4e1d6', '#b3231f', '#d9b52a', '#1f3f74', '#b3231f'];
  flags.forEach((c, k) => { const h = y + 12 - k * 0.62, q = 0.55 + k * 0.33, px = x + 0.8 * q * 0.7, pz = z + 0.6 * q * 0.7; m.face([[px, h, pz], [px + 0.42, h - 0.05, pz + 0.1], [px + 0.42, h - 0.42, pz + 0.1], [px, h - 0.45, pz]], C(c), FLAT, false); });
}
