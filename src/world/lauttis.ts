// The Lauttis shopping centre and the metro entrance: three white blocks of homes on a dark brick
// base that is dug into a slope, with the square on one level and the metro street four metres below.
// Outlines are from the map, heights and looks from the city survey and photographs. The two ground
// levels and what blocks the way are in tools/map/lauttis.py; walls and stairs here follow them.
import * as THREE from 'three';
import { box, type Mesher } from './buildings';
import { STYLE, TEXTURE } from './styles';
import type { Building } from './data';
import { stretches } from './entrances';
import { metroBlade } from './metro';
import { beam, C, cap, chance, clockwise, FLAT, flight, glass, grow, ledge, lump, METAL, type P2, pane, railing, retain, type Side, side, sidesOf, sign, STEEL, walls } from './shapes';
import { board, shopPane, sortOf } from './shopFront';
import { inRing, type Terrain } from './terrain';

const WHITE = C('#e6e4dd'), BRICK = C('#3a3a3f'), BLACK = C('#26272a'), BAND = C('#37322f'), CONCRETE = C('#a5a39d'), PANE = C('#aebfc3'), EARTH = C('#33261c');
const BLUE = C('#1767ad'), RED = C('#cf1f2b'), PALE = C('#f4f4ef');
const GARDEN = 11.6, SHOPS = 13.1, BAR = 12.5, FLOOR = 3, FOOT = 3;
const LAID = [STYLE.plain, TEXTURE.brick, 0.2];

const middle = (ring: P2[]): P2 => [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];

const text = (m: Mesher, s: Side, words: string, u: number, y: number, size: number, c = PALE, o = 0.05) => { const [x, , z] = s.at(u, o, y); sign(m, words, x, y, z, s.dx, s.dz, size, c); };
/** Windows in dark bands, scattered differently on each floor. */
function windows(m: Mesher, s: Side, y0: number, floors: number, seed: number) {
  if (s.len < 3.4) return;
  for (let f = 0; f < floors; f++) {
    let u = 0.8 + chance(seed, f) * 1.3, k = f * 9;
    while (u < s.len - 2) {
      const wide = Math.min(s.len - 0.8 - u, [1.5, 3.3, 4.4][Math.floor(chance(seed, ++k) * 3)]), y = y0 + f * FLOOR + 0.75, right = chance(seed, k + 50) < 0.5, W = Math.min(1.35, wide - 0.1);
      if (wide < 1.2) break;
      pane(m, s, u, u + wide, y, y + 1.75, 0.012, BAND, FLAT);
      for (const g of wide > 4 ? [u + 0.05, u + wide - W - 0.05] : [right ? u + wide - W - 0.05 : u + 0.05]) glass(m, s, g, g + W, y + 0.05, y + 1.7, 0.024, W, 1.65, chance(seed, k + 9));
      // A thin edge above, so that the band looks set into the wall.
      beam(m, s, u - 0.02, u + wide + 0.02, 0, 0.05, y + 1.75, y + 1.79, C('#8d8b86'), METAL);
      u += wide + 1.1 + chance(seed, k + 20) * 1.7;
    }
  }
}

/** A white block of homes that starts at `y0`: walls, windows, underside and roof edge. */
function homes(m: Mesher, ring: P2[], y0: number, floors: number, seed: number, plain: (s: Side) => boolean = () => false) {
  // A little inside the base below, whose edge covers the foot of these walls.
  const r = grow(clockwise(ring), -0.06), top = y0 + floors * FLOOR + 0.55;
  walls(m, r, y0, top, WHITE, STYLE.plain, TEXTURE.plaster, 0, 3, seed);
  cap(m, r, y0, C('#d5d3cc'), STYLE.plain, false);
  ledge(m, r, 0.05, top - 0.12, top + 0.05, C('#d9d9d5'), STYLE.metal);
  cap(m, r, top - 0.35, C('#4d4e50'));
  sidesOf(r).forEach((s, i) => { if (!plain(s)) windows(m, s, y0, floors, seed + i * 0.37); });
  return top;
}

/** A row of glazed balconies in a white frame, standing out `deep` metres from a wall. */
function loggias(m: Mesher, s: Side, deep: number, y0: number, floors: number, seed: number) {
  const top = y0 + floors * FLOOR + 0.55, frame = [STYLE.plain, TEXTURE.plaster, seed];
  for (let f = 0; f <= floors; f++) beam(m, s, 0, s.len, 0, deep, y0 + f * FLOOR - (f ? 0.2 : 0), f === floors ? top : y0 + f * FLOOR + 0.2, WHITE, frame);
  for (const u of [0, s.len - 0.35]) beam(m, s, u, u + 0.35, 0, deep, y0, top, WHITE, frame);
  for (let f = 0; f < floors; f++) {
    const y = y0 + f * FLOOR + 0.2, h = FLOOR - 0.4;
    glass(m, s, 0.35, s.len - 0.35, y, y + h, 0.02, 1.9, h, seed + f * 0.13);
    // Openings of uneven width, shifted from floor to floor.
    for (let u = 0.35, k = f * 7; u < s.len - 1;) {
      let w = [4.4, 7.6, 5.8][Math.floor(chance(seed, ++k) * 3)];
      if (s.len - 0.35 - u - w < 3.4) w = s.len - 0.35 - u;
      const e = u + w;
      if (e < s.len - 0.5) beam(m, s, e, e + 0.45, 0, deep, y, y + h, WHITE, frame);
      pane(m, s, u, e, y, y + 1, deep - 0.12, PANE, [STYLE.balcony, 8, chance(seed, k)]);
      beam(m, s, u, e, deep - 0.15, deep - 0.09, y + 1, y + 1.06, STEEL, METAL);
      const shut = chance(seed, k + 31);
      if (shut < 0.75) { const a = u + (shut < 0.3 ? w * 0.5 : 0); pane(m, s, a, e, y + 1.06, y + h, deep - 0.12, C('#93a6ab'), [STYLE.balcony, 8, shut]); }
      beam(m, s, u + w / 2 - 0.03, u + w / 2 + 0.03, deep - 0.15, deep - 0.09, y, y + h, STEEL, METAL);
      u = e + 0.45;
    }
  }
}

/** The set-back top storey in pale panels. */
function crown(m: Mesher, ring: P2[], y: number, h: number, seed: number) {
  const r = clockwise(ring), panel = C('#c3c8cc');
  walls(m, r, y - 0.4, y + h, panel, STYLE.plain, TEXTURE.concrete, 2.4, 3, seed);
  ledge(m, r, 0.06, y + h - 0.1, y + h + 0.14, C('#dcdddb'), STYLE.metal);
  cap(m, r, y + h, C('#4a4b4d'));
  for (const s of sidesOf(r)) for (let u = 1.4, k = 0; u < s.len - 2.4; u += 2.9 + 1.6 * chance(seed, ++k)) glass(m, s, u, u + 1.5, y + 0.25, y + 2.3, 0.02, 1.5, 2.05, chance(seed, k));
}

function logo(m: Mesher, s: Side, u: number, y: number, size: number) {
  beam(m, s, u, u + size, 0, 0.1, y, y + size * 1.25, BLUE, METAL);
  text(m, s, 'L', u + size * 0.28, y + size * 0.42, size * 0.68, PALE, 0.1);
  text(m, s, 'LAUTTIS', u + size * 0.09, y + size * 0.12, size * 0.135, PALE, 0.1);
}

export function lauttis(m: Mesher, _: Building, t: Terrain) {
  base(m, t); metro(m); northBlock(m); southWest(m); southEast(m); eastBar(m); square(m, t);
}

// Where the base stands at the lower street and is lower than the shops on the square.
const SOUTH: P2[] = [[69.4, -312], [68.5, -307.5], [67.9, -304.2], [53.9, -301.9], [53.3, -301.8], [52.4, -301.6], [53.8, -293.3], [55.26, -284.9], [56.6, -277.2], [59.1, -270.8], [59.8, -267.1], [86.7, -261.5], [96.8, -263.4], [121.8, -267.8], [121.4, -270], [121.1, -271.8], [126.7, -272.7], [124.2, -286.5], [121.8, -299.9], [120.2, -309], [119.4, -314.2], [109.7, -312.6], [85.6, -308.6]];
const NORTH: P2[] = [[69.4, -312], [85.6, -308.6], [109.7, -312.6], [119.4, -314.2], [124, -315.1], [126.7, -321.1], [125.3, -334.35], [107.3, -331.2], [107.5, -330.5], [105.6, -330.2], [102.7, -329.7], [89.6, -332.1], [74.3, -335.3]];
const EAST: P2[] = [[126.7, -321.1], [124, -315.1], [163.6, -321.9], [159.8, -340.4], [125.3, -334.35]];

/** The brick base with its shop fronts, and the garden on its roof. */
function base(m: Mesher, t: Terrain) {
  walls(m, clockwise(SOUTH), FOOT, GARDEN + 0.7, BRICK, STYLE.plain, TEXTURE.brick, 0, 3, 0.2);
  cap(m, clockwise(SOUTH), GARDEN, C('#8f8c86'));
  ledge(m, clockwise(SOUTH), 0.06, GARDEN + 0.62, GARDEN + 0.78, C('#3b3c3e'), STYLE.metal);
  walls(m, clockwise(NORTH), FOOT, SHOPS + 0.3, BRICK, STYLE.plain, TEXTURE.brick, 0, 3, 0.2);
  cap(m, clockwise(NORTH), SHOPS, C('#55565a'));
  ledge(m, clockwise(NORTH), 0.06, SHOPS + 0.2, SHOPS + 0.36, C('#3b3c3e'), STYLE.metal);
  walls(m, clockwise(EAST), FOOT, BAR + 0.2, BRICK, STYLE.plain, TEXTURE.brick, 0, 3, 0.2);
  cap(m, clockwise(EAST), BAR, C('#55565a'));

  const inn = middle(SOUTH), plaza = side([67.9, -304.2], [53.9, -301.9], inn), door = side([69.4, -312], [67.9, -304.2], [80, -306]);
  // Towards the square: a long glass front under a dark band, and the way in at the corner.
  glass(m, plaza, 0.3, plaza.len - 0.3, 8.6, GARDEN - 0.1, 0.03, 1.55, 3.1, 0.52);
  beam(m, plaza, 0, plaza.len, 0, 0.14, GARDEN - 0.1, GARDEN + 0.8, BLACK, METAL);
  glass(m, door, 0.4, door.len - 0.4, 8.7, 11.2, 0.03, 1.25, 2.5, 0.8);
  beam(m, door, 0.2, door.len - 0.2, 0, 0.9, 11.2, 11.38, BLACK, METAL);
  beam(m, door, 1, 6.6, 0, 0.12, 11.5, 13, C('#6d97b8'), METAL); logo(m, { ...door, at: (u, o, y) => door.at(u, o + 0.12, y) }, 1.6, 11.55, 1.1); text(m, door, 'LAUTTIS', 3, 11.9, 0.55, PALE, 0.13);

  // Towards Otavantie: dark panels with lit posters.
  const west = side([52.4, -301.6], [53.8, -293.3], inn);
  beam(m, west, 0, west.len, 0, 0.1, 4, GARDEN + 0.8, BLACK, METAL);
  for (let k = 0; k < 4; k++) beam(m, west, 0.55 + k * 1.5, 1.8 + k * 1.5, 0.1, 0.16, 9.2, 10.9, C(['#3c9a46', '#1d5fa8', '#7a3f98', '#d8dcdc'][k]), METAL);
  glass(m, west, 0.5, 6.3, 4.9, 8, 0.12, 1.45, 3.1, 0.23);

  // Towards Kauppaneuvoksentie: glass by the metro, then brick with doors and air grilles.
  const south = side([59.8, -267.1], [86.7, -261.5], inn), along = side([86.7, -261.5], [96.8, -263.4], inn), under = side([96.8, -263.4], [121.8, -267.8], inn), lane = side([124.2, -286.5], [126.7, -272.7], inn), up = side([121.8, -299.9], [124.2, -286.5], inn);
  const grille = (s: Side, u0: number, u1: number, y0: number, y1: number) => { pane(m, s, u0, u1, y0, y1, 0.02, C('#1c1d1f'), METAL); for (let y = y0; y < y1; y += 0.16) beam(m, s, u0, u1, 0.02, 0.07, y, y + 0.07, C('#55595c'), METAL); };
  const fromWest = (s: Side, u: number, w: number): [number, number] => (s.dx > 0 ? [u, u + w] : [s.len - u - w, s.len - u]);
  glass(m, south, ...fromWest(south, 0.6, 10.5), 4.7, 8.4, 0.03, 1.75, 3.7, 0.61); beam(m, south, ...fromWest(south, 0.3, 11.1), 0, 0.5, 8.4, 8.62, BLACK, METAL);
  for (const u of [13.4, 17.2, 21]) grille(south, ...fromWest(south, u, 2.6), 5.6, 7.9);
  grille(along, ...fromWest(along, 1.2, 3), 5.4, 7.9); pane(m, along, ...fromWest(along, 5.6, 1.1), 4.6, 6.8, 0.02, C('#2d3033'), METAL);
  for (const [u, w] of [[1, 5.2], [7.4, 5.2], [13.8, 5.2]]) glass(m, under, ...fromWest(under, u, w), 5, 8.3, 0.03, 1.75, 3.3, 0.37 + u * 0.01);
  pane(m, under, ...fromWest(under, 20.4, 1.2), 4.5, 6.8, 0.02, C('#2d3033'), METAL); grille(under, ...fromWest(under, 22.2, 1.8), 5.6, 7.9);
  for (const u of [1.6, 6.4]) glass(m, lane, u, u + 3.6, 5.4, 8.2, 0.03, 1.8, 2.8, 0.44 + u * 0.01);
  grille(up, 6, 9.4, 9.3, 10.8);

  // Shop windows up on the square and along Lauttasaarentie, between piers of brick.
  const n = middle(NORTH), shop = (s: Side, y: number, h: number) => {
    const bays = Math.max(1, Math.round(s.len / 4.6)), w = s.len / bays, mids = Array.from({ length: bays }, (_, k) => (k + 0.5) * w), rooms = stretches(s, t.venues, 0, 'shop'), own = mids.map((u) => Math.max(0, rooms.findIndex((r) => u >= r.u0 && u < r.u1)));
    for (let k = 0; k < bays; k++) {
      const u0 = k * w + 0.45, u1 = (k + 1) * w - 0.45, mid = mids[k], q = rooms[own[k]], first = own.indexOf(own[k]), last = own.lastIndexOf(own[k]), seed = chance(s.len, q.u0), sort = sortOf(q.room, q.name);
      shopPane(m, s, u0, u1, y, y + h, 0.03, { from: first * w, wide: (last - first + 1) * w, room: q.room, sort, tint: C(q.tint), floor: y, high: h + 0.35, seed });
      for (const e of [u0 - 0.06, mid - 0.03, u1]) beam(m, s, e, e + 0.06, 0, 0.1, y, y + h, BLACK, METAL);
      beam(m, s, u0, u1, 0, 0.08, y - 0.02, y + 0.1, BLACK, METAL); beam(m, s, k * w + 0.35, (k + 1) * w - 0.35, 0, 0.1, y + h, y + h + 0.22, BLACK, METAL);
      const c = s.at(mid, 0, y); m.shops.push({ x: c[0], z: c[2], nx: -s.dz, nz: s.dx, wide: u1 - u0, y });
      if (k === Math.floor((first + last) / 2)) board(m, s, seed < 0.4 ? u0 + w * 0.42 : u0, u1, y + h + 0.24, Math.min(SHOPS + 0.1, y + h + 0.86), 0, sort, seed);
    }
  };
  shop(side([74.3, -335.3], [69.4, -312], n), 8.75, 3.2); shop(side([89.6, -332.1], [74.3, -335.3], n), 8.75, 3.2); shop(side([102.7, -329.7], [89.6, -332.1], n), 8.75, 3.2);
  shop(side([107.3, -331.2], [125.3, -334.35], n), 8.8, 2.9); shop(side([125.3, -334.35], [159.8, -340.4], middle(EAST)), 8.85, 2.9);
  // The street entrance: tall glass, a glass canopy, and the name in white letters above.
  const gate = side([107.5, -330.5], [102.7, -329.7], n), g0 = gate.len;
  glass(m, gate, 0.1, g0 - 0.1, 8.7, SHOPS, 0.05, 1.2, 2.2, 0.7);
  beam(m, gate, 0, g0, 0, 0.35, SHOPS, SHOPS + 0.45, BLACK, METAL); beam(m, gate, -0.2, g0 + 0.2, 0, 2.2, 11.35, 11.43, C('#8fa5a8'), METAL);
  text(m, gate, 'LAUTTIS', 0.2, 12.05, 0.78, PALE, 0.4);

  // Garden on the roof: lawns, hedges and a railing round the edge.
  for (const [ring, h, c] of [[[[88, -303], [101, -305], [102.6, -295], [89.6, -293]], 0.12, '#5d6b34'], [[[86, -305.5], [112, -309.8], [112.3, -308], [86.3, -303.8]], 0.7, '#31481f'], [[[62, -272.5], [73, -274.4], [74.6, -266.5], [63, -268.5]], 0.12, '#5d6b34'],
    [[[78, -274], [84, -275], [85.6, -264], [79.6, -265]], 0.75, '#31481f'], [[[104, -300], [111, -301.2], [111.8, -296], [104.8, -294.8]], 0.5, '#6b4a33'], [[[90, -291], [96, -292], [96.5, -288.5], [90.5, -287.5]], 0.5, '#6b4a33']] as [P2[], number, string][]) lump(m, ring, GARDEN - 0.1, GARDEN + h, C(c), TEXTURE.render);
  const high = [[58.9, -270.3], [59.8, -267.1], [86.7, -261.5], [96.6, -263.3]].map(([x, z]) => [x, GARDEN + 0.75, z]);
  for (let k = 1; k < high.length; k++) railing(m, high[k - 1], high[k], 0.5);
}

/** The metro entrance on Otavantie and the round glass hall over the escalators. */
function metro(m: Mesher) {
  const [cx, cz, r] = [53.75, -276.75, 8.25], N = 40, p = (k: number, q: number): P2 => { const a = (k / N) * Math.PI * 2; return [cx + Math.cos(a) * q, cz + Math.sin(a) * q]; };
  const round = clockwise(Array.from({ length: N }, (_, k) => p(k, r)));
  const inner = (i: number) => { const [x, z] = round[i % N]; return [cx + ((x - cx) * 5.2) / r, 11.75, cz + ((z - cz) * 5.2) / r]; };
  walls(m, round, FOOT, 4.75, C('#77756f'), STYLE.plain, TEXTURE.concrete);
  round.forEach((a, i) => {
    const s = side(a, round[(i + 1) % N], [cx, cz]);
    glass(m, s, 0, s.len, 4.75, 11.3, 0, s.len, 3.28, 0.15); beam(m, s, 0, s.len, -0.05, 0.12, 11.3, 11.65, C('#3a4a55'), METAL);
    const b = round[(i + 1) % N];
    m.face([[a[0], 11.6, a[1]], [b[0], 11.6, b[1]], inner(i + 1), inner(i)], C('#5d86a3'), METAL);
  });
  cap(m, clockwise(Array.from({ length: N }, (_, k) => p(k, 5.2))), 11.75, C('#b9b4a8'));

  const s = side([53.8, -293.3], [55.26, -284.9], [70, -285]), mid = s.len / 2;
  glass(m, s, 0.2, s.len - 0.1, 4.6, GARDEN, 0.04, 1.35, 3.5, 0.91);
  beam(m, s, 0, 0.35, 0, 0.2, 4, GARDEN, BLACK, METAL);
  // The lit canopy: red above, white below, with the station's name.
  beam(m, s, mid - 3.2, mid + 2.6, 0, 2, 7.72, 8.02, RED, METAL); beam(m, s, mid - 3.2, mid + 2.6, 0, 1.98, 7.42, 7.72, PALE, METAL);
  text(m, s, 'M', mid - 3, 7.77, 0.2, PALE, 2); text(m, s, 'LAUTTASAARI', mid - 2.6, 7.77, 0.2, PALE, 2);
  logo(m, s, mid - 0.7, 8.9, 1.7);
  // Out on the corner of the brick wall, where it is seen from both ways along the street.
  metroBlade(m, side([52.4, -301.6], [53.8, -293.3], [70, -297]), 7.6, 8.1);
  for (const k of [0.8, 2.4, 4]) { const q = s.at(k + 1.4, 2.6, 0); box(m, q[0], q[2], 1, 0, 0.07, 0.07, 4, 5.5, C('#a9adaf'), 0.2, STYLE.metal); }
}

/** The tallest block, on the square: six storeys of homes over the shops and a set-back top. */
function northBlock(m: Mesher) {
  const ring: P2[] = [[69.4, -312], [85.6, -308.6], [109.7, -312.6], [119.4, -314.2], [124, -315.1], [123.1, -320.4], [126.7, -321.1], [125.3, -331.6], [90.9, -325.9], [91.3, -322.9], [87.8, -323.6], [89.6, -332.1], [74.3, -335.3]];
  const west = side([74.3, -335.3], [69.4, -312], [80, -322]), top = homes(m, ring, SHOPS, 6, 0.31, (s) => s.dx * west.dx + s.dz * west.dz > 0.99 && s.len > 20);
  loggias(m, west, 2.35, SHOPS - 0.2, 6, 0.47);
  crown(m, [[76.5, -326.5], [79.5, -312.2], [84.4, -311.2], [121, -317.2], [119.6, -326.6], [92.6, -322.4], [88, -321.9], [87, -326.6]], top, 3.2, 0.3);
  // A roof terrace with wooden boards, and the cooling plant behind screens.
  lump(m, [[73.3, -329], [76.3, -328.3], [79.2, -312.9], [71.3, -313.1]], top - 0.4, top - 0.1, C('#96683f'), TEXTURE.wood);
  const edge = [[72.6, -329.4], [70, -313], [79.3, -311.3]].map(([x, z]) => [x, top - 0.1, z]);
  railing(m, edge[0], edge[1]); railing(m, edge[1], edge[2]);
  const plant = clockwise([[93.5, -325.2], [116, -328.9], [117.2, -319.6], [94.8, -316]].map(([x, z]) => [x, z + 1.6] as P2));
  walls(m, plant, top + 3, top + 5.3, C('#4b4f53'), STYLE.sheet, 0); walls(m, grow(plant, -0.1).reverse(), top + 3, top + 5.3, C('#5c6064'), STYLE.sheet, 0);
  for (let k = 0; k < 4; k++) for (const j of [0, 1]) box(m, 97.5 + k * 5.2 + j * 0.4, -321.6 + k * 0.85 + j * 3.3, 0.985, 0.165, 1.7, 1.3, top + 3.2, top + 4.8, C('#a9adb0'), 0.2, STYLE.metal);
  for (const [x, z] of [[82, -323], [82.5, -319], [85, -315.5]]) box(m, x, z, 0.98, 0.2, 1.6, 0.8, top + 3.2, top + 4.4, C('#8d9295'), 0.2, STYLE.metal);
}

/** The block over the metro entrance: balconies towards Kauppaneuvoksentie, a lift tower on the north side. */
function southWest(m: Mesher) {
  const ring: P2[] = [[85.4, -298.8], [78.7, -297.7], [67.6, -295.7], [65, -295.3], [53.8, -293.3], [52.1, -293], [54.9, -277], [81.5, -281.6], [83.1, -281.9], [81.4, -292.3], [86.3, -293.2]];
  const south = side([54.7, -276.9], [83.2, -281.8], [68, -288]), top = homes(m, ring, GARDEN, 4, 0.53, (s) => s.dx * south.dx + s.dz * south.dz > 0.99 && s.len > 20);
  loggias(m, south, 1.75, GARDEN - 0.15, 4, 0.71);
  crown(m, [[55.6, -291.8], [57.9, -278.9], [80, -282.7], [77.6, -296.2]], top, 3.1, 0.6);
  lump(m, [[65, -296.6], [66.2, -290], [68.8, -290.4], [67.6, -297]], GARDEN - 1, top + 3.2, WHITE, TEXTURE.plaster); lump(m, [[64.9, -296.7], [66.1, -289.9], [68.9, -290.3], [67.7, -297.1]], top + 3.2, top + 5.2, C('#3a3b3d'), TEXTURE.metal);
  for (const [x, z, w] of [[61, -285, 1.7], [70.5, -286.5, 1], [75.5, -288.5, 1.2]]) box(m, x, z, 0.985, 0.17, w, 0.7, top + 3, top + 4, C('#3f4144'), 0.2, STYLE.metal);
}

/** The block along Kauppaneuvoksentie, flush with the base below. */
function southEast(m: Mesher) {
  const ring: P2[] = [[124.2, -286.5], [118.7, -285.5], [106.3, -283.3], [96, -281.5], [93.6, -281.1], [95.2, -272.4], [96.5, -265.3], [121.4, -269.7], [121.1, -271.8], [126.7, -272.7]];
  const south = side([96.5, -265.3], [121.4, -269.7], [110, -276]), top = homes(m, ring, GARDEN, 4, 0.84, (s) => s.dx * south.dx + s.dz * south.dz > 0.99 && s.len > 20);
  loggias(m, south, 1.9, GARDEN - 0.15, 4, 0.93);
  crown(m, [[97.5, -280.2], [99.8, -267.6], [119.6, -271], [117.3, -283.6]], top, 3.1, 0.9);
  lump(m, [[106.2, -284.4], [107.9, -274.6], [110.8, -275.1], [109.1, -284.9]], GARDEN - 1, top + 5.2, WHITE, TEXTURE.plaster);
  for (const [x, z] of [[101.5, -274.5], [113.5, -276.5]]) box(m, x, z, 0.985, 0.17, 2, 0.9, top + 3, top + 4.2, C('#8d9295'), 0.2, STYLE.metal);
}

/** Two storeys along Lauttasaarentie: shops below, a white box standing out above them. */
function eastBar(m: Mesher) {
  const ring = clockwise([[107.3, -331.2], [159.8, -340.4], [162.4, -327.6], [126.7, -321.4], [125.3, -331.6], [107.8, -328.7]]), y1 = BAR + 4, inn: P2 = [140, -330];
  walls(m, ring, BAR, y1, WHITE, STYLE.plain, TEXTURE.plaster, 0, 3, 0.4); cap(m, ring, y1 - 0.2, C('#4d4e50')); ledge(m, ring, 0.05, y1 - 0.1, y1 + 0.1, C('#d9d9d5'), STYLE.metal);
  const s = side([107.3, -331.2], [159.8, -340.4], inn), out = 1.3, white = [STYLE.plain, TEXTURE.plaster, 0.4];
  beam(m, s, 0, s.len, 0, out, BAR - 0.35, BAR + 0.45, WHITE, white); beam(m, s, 0, s.len, 0, out, y1 - 0.75, y1 + 0.1, WHITE, white);
  for (const u of [0, s.len - 0.45]) beam(m, s, u, u + 0.45, 0, out, BAR - 0.35, y1 + 0.1, WHITE, white);
  pane(m, s, 0.45, s.len - 0.45, BAR + 0.45, y1 - 0.75, 0.05, BAND, FLAT);
  for (let u = 2, k = 0; u < s.len - 2; u += 2.2 + 2.6 * chance(0.4, ++k)) glass(m, s, u, u + 1, BAR + 0.5, y1 - 0.8, 0.07, 1, 2.7, chance(0.7, k));
  const back = side([126.7, -321.4], [162.4, -327.6], inn);
  for (let u = 1.5, k = 0; u < back.len - 3; u += 4.1) glass(m, back, u, u + 2.1, BAR + 0.7, BAR + 2.8, 0.03, 1.05, 2.1, chance(0.2, ++k));
  for (const u of [14, 30, 44]) { const p = s.at(u, -6, 0); box(m, p[0], p[2], s.dx, s.dz, 1.1, 0.8, y1 - 0.2, y1 + 1, C('#8d9295'), 0.2, STYLE.metal); }
}

/** What stands between the two levels: retaining walls, stairs, planting and the way into the parking hall. */
function square(m: Mesher, t: Terrain) {
  const grey = [STYLE.plain, TEXTURE.concrete, 0.2], onSquare: P2 = [64, -312];
  retain(m, t, [[59.31, -324.35], [58.3, -319.2], [57.3, -314.9]], onSquare, CONCRETE, grey, 0.12, true);
  retain(m, t, [[57.3, -314.9], [53.2, -314.2]], [56, -311], BRICK, LAID, 1.05, false);
  retain(m, t, [[125.3, -300.5], [130.4, -301.2], [130.8, -303.1]], [128, -306], CONCRETE, grey, 0.12, true);
  retain(m, t, [[172.9, -308.8], [224.5, -318], [224.5, -323]], [195, -330], CONCRETE, grey, 0.12, true);
  // The corner beside the entrance to the parking hall.
  const corner = clockwise([[54.2, -308], [52.3, -307.7], [53.3, -301.8], [54.8, -302]]);
  walls(m, corner, 4, 10.6, BRICK, STYLE.plain, TEXTURE.brick, 0, 3, 0.2); cap(m, corner, 10.6, C('#3b3c3e')); ledge(m, corner, 0.05, 10.5, 10.68, BLACK, STYLE.metal);
  const face = side([52.3, -307.7], [53.3, -301.8], [56, -305]);
  beam(m, face, 0.35, 1.75, 0, 0.1, 6.6, 8.6, BLUE, METAL); text(m, face, 'P', 0.72, 7.1, 1, PALE, 0.1);
  text(m, face, 'LAUTTIS', 2.2, 9.3, 0.52, PALE, 0.02);
  for (let k = 0; k < 2; k++) beam(m, face, 2.3 + k * 1.7, 3.7 + k * 1.7, 0, 0.07, 6.3, 8.3, C(['#3c9a46', '#d8dcdc'][k]), METAL);

  // Down into the parking hall.
  const s = side([53.2, -314.2], [54.2, -308], [58, -311]), u0 = 0.45, u1 = s.len - 0.5, y0 = t.side(52.6, -311, 0), roof = 8.2, deep = 13, dark = C('#2a2a2c');
  beam(m, s, 0, u0, -0.5, 0.05, 4, 9.8, BRICK, LAID); beam(m, s, u1, s.len, -0.5, 0.05, 4, 9.8, BRICK, LAID); beam(m, s, -0.02, s.len + 0.02, -0.52, 0.08, roof, 9.9, BLACK, grey);
  const y9 = y0 - 1.3;
  m.face([s.at(u0, 0.4, y0 + 0.02), s.at(u1, 0.4, y0 + 0.02), s.at(u1, -deep, y9), s.at(u0, -deep, y9)], C('#4a4a4b'), FLAT);
  m.face([s.at(u0, 0, roof), s.at(u0, -deep, roof - 0.4), s.at(u1, -deep, roof - 0.4), s.at(u1, 0, roof)], C('#55534f'), FLAT, false);
  for (const u of [u0, u1]) {
    m.face([s.at(u, -0.5, y9), s.at(u, -0.5, roof), s.at(u, -deep, roof), s.at(u, -deep, y9)], C('#6b6965'), grey, false, [[0, 0], [0, 4], [deep, 4], [deep, 0]]);
    const d = u === u0 ? 0.03 : -0.03; m.face([s.at(u + d, 0, y0), s.at(u + d, 0, y0 + 0.5), s.at(u + d, -deep, y9 + 0.5), s.at(u + d, -deep, y9)], C('#c9a520'), FLAT, false);
  }
  pane(m, s, u0, u1, y9, roof, -deep, dark, FLAT);
  // Tubes of light under the roof, seen as lit glass after dark.
  for (let k = 1; k < 5; k++) for (const u of [u0 + 1.4, u1 - 1.4]) beam(m, s, u - 0.07, u + 0.07, -k * 2.8 - 1.3, -k * 2.8, roof - 0.55, roof - 0.46, PALE, METAL);
  beam(m, s, u0 + 0.3, u1 - 0.3, 0.1, 0.16, roof - 0.32, roof - 0.12, C('#e2b91f'), METAL);
  beam(m, s, s.len / 2 - 0.55, s.len / 2 + 0.55, 0.08, 0.15, roof + 0.35, roof + 1.45, BLUE, METAL); text(m, s, 'P', s.len / 2 - 0.27, roof + 0.55, 0.75, PALE, 0.15);
  // A black shelter on the square, over the entrance.
  for (const [a, b] of [[1, -1.2], [5, -1.2], [1, -4.2], [5, -4.2]]) { const p = s.at(a, b, 0); box(m, p[0], p[2], s.dx, s.dz, 0.07, 0.07, 8.4, 11.6, BLACK, 0.2, STYLE.metal); }
  beam(m, s, 0.6, 5.4, -4.6, -0.8, 11.6, 11.85, BLACK, METAL);

  // Planting in two steps beside the wide stairs, and round the sign.
  const plant = (ring: P2[], y0_: number, y: number, beside?: P2[]) => {
    const r = grow(clockwise(ring), 0.04), bed = grow(r, -0.3), xs = bed.map((p) => p[0]), zs = bed.map((p) => p[1]);
    walls(m, r, y0_, y, CONCRETE, STYLE.plain, TEXTURE.concrete);
    // The rim, and earth a little below it.
    r.forEach((p, i) => { const k = (i + 1) % r.length; m.face([[p[0], y, p[1]], [r[k][0], y, r[k][1]], [bed[k][0], y, bed[k][1]], [bed[i][0], y, bed[i][1]]], CONCRETE, [STYLE.roof, 0, 0.2]); });
    walls(m, [...bed].reverse(), y - 0.12, y, CONCRETE, STYLE.plain, TEXTURE.concrete);
    cap(m, bed, y - 0.1, EARTH, STYLE.roof);
    const inner = grow(bed, -0.16), out = beside && grow(clockwise(beside), 0.25);
    for (let x = Math.min(...xs), i = 0; x < Math.max(...xs); x += 0.58) for (let z = Math.min(...zs); z < Math.max(...zs); z += 0.58, i++) {
      const px = x + chance(x, i) * 0.4, pz = z + chance(z, i) * 0.4;
      if (chance(px, i + 7) > 0.12 && inRing(px, pz, inner) && !(out && inRing(px, pz, out))) shrub(m, px, y - 0.12, pz, 0.24 + 0.16 * chance(pz, i), i);
    }
  };
  plant([[59.2, -324.3], [54.9, -323.9], [53.2, -314.2], [57.2, -314.9], [58.2, -319.2]], 4.8, 7.35, [[59.25, -324.3], [57, -324.1], [55.2, -314.6], [57.25, -314.95], [58.25, -319.2]]); plant([[59.25, -324.3], [57, -324.1], [55.2, -314.6], [57.25, -314.95], [58.25, -319.2]], 6, 8.15);
  plant([[58.5, -338.4], [57.5, -332.2], [61.9, -331.3], [63.1, -336.6]], 6.2, 8.75);

  const [wide, long, short] = t.flights;
  if (short) { flight(m, wide, [-1.2, 1.2]); flight(m, long, [-1.1, 1.1]); flight(m, short, [-0.85, 0.85]); }
  // The wall on the outer side of the long stairs follows them down.
  const by = side([127.2, -287.7], [125.2, -300.5], [122, -294]);
  for (let k = 0; k < 9; k++) { const a = (by.len * k) / 9, b = (by.len * (k + 1)) / 9, p = by.at((a + b) / 2, 0, 0), h = THREE.MathUtils.clamp((-287.4 - p[2]) / 12.85, 0, 1); beam(m, by, a, b, -0.3, 0, 4.4, 5.4 + h * 3.1 + 0.5, CONCRETE, grey); }

  // Boxes with small pines, and racks for bicycles, along Otavantie.
  for (const [x, z] of [[53, -341.5], [57.4, -340.4], [52.2, -337.5], [50.9, -331.5], [49.6, -324.3], [47.5, -314.5], [45, -302.7], [43.2, -293.9], [40.4, -280.2], [38.8, -272.4]]) planter(m, x, z, t);
  for (const [x, z] of [[48.9, -321.8], [44.4, -300.2], [42.6, -291.6], [40, -278.2]]) for (let k = 0; k < 5; k++) {
    const px = x - k * 0.17, pz = z + k * 0.8, y = t.ground(px, pz);
    for (const o of [-0.4, 0.4]) box(m, px + o, pz, 1, 0, 0.025, 0.025, y - 0.1, y + 0.8, STEEL, 0.2, STYLE.metal);
    box(m, px, pz, 1, 0, 0.42, 0.025, y + 0.76, y + 0.81, STEEL, 0.2, STYLE.metal);
  }
}

/** A low, round bush of small leaves. */
function shrub(m: Mesher, x: number, y: number, z: number, r: number, seed: number) {
  const green = C(['#33491f', '#3f5526', '#2c4022', '#4d5a2a'][seed % 4]);
  for (let k = 0; k < 130; k++) {
    // Spread evenly over a dome, some of them further in.
    const up = (k + 0.5) / 130, a = k * 2.39996 + seed, flat = Math.sqrt(1 - up * up), deep = r * (0.72 + 0.38 * chance(seed + k, 1)), n = new THREE.Vector3(Math.cos(a) * flat, up, Math.sin(a) * flat);
    const c = n.clone().multiplyScalar(deep), u = new THREE.Vector3(chance(k, seed) - 0.5, chance(k, seed + 1) - 0.2, chance(k, seed + 2) - 0.5).normalize(), v = u.clone().cross(n).normalize(), l = 0.045 + 0.025 * chance(k, 5);
    const at = (s: number, t: number) => [x + c.x + u.x * l * s + v.x * l * t, y + 0.02 + c.y * 0.95 + u.y * l * s + v.y * l * t, z + c.z + u.z * l * s + v.z * l * t];
    const leaf = [at(-1, 0), at(0, 0.5), at(1, 0), at(0, -0.5)], shade = green.clone().multiplyScalar((0.45 + 0.75 * up) * (deep / r) * (0.8 + 0.5 * chance(k, 9)));
    m.sheet(leaf, shade, METAL);
  }
}

/** A box of stained boards with a rim, earth a little below it, and grasses round the foot of the pine. */
function planter(m: Mesher, x: number, z: number, t: Terrain) {
  const R = 0.75, y = t.ground(x, z), top = y + 0.56, stain = C('#6b3226'), dark = C('#1f1b19');
  const low = Math.min(...[[-R, -R], [R, -R], [R, R], [-R, R]].map(([a, b]) => t.ground(x + a, z + b))) - 0.1;
  const ring = (r: number): P2[] => clockwise([[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]]);
  // A dark foot set back, so that the box stands on the paving with a shadow under it.
  walls(m, ring(R - 0.07), low, top - 0.05, dark, STYLE.plain, 0);
  for (const [ux, uz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const at = (o: number): P2 => [x - uz * o, z + ux * o];
    for (let k = 0; k < 3; k++) box(m, ...at(R - 0.035), ux, uz, R - 0.075, 0.025, y + 0.07 + k * 0.155, y + 0.212 + k * 0.155, stain.clone().multiplyScalar(0.82 + 0.36 * chance(x + ux * 3 + uz * 5, k)), 0.2);
    box(m, x + (ux - uz) * (R - 0.045), z + (uz + ux) * (R - 0.045), ux, uz, 0.045, 0.045, y + 0.03, top - 0.03, stain.clone().multiplyScalar(0.8), 0.2);
    box(m, ...at(R - 0.055), ux, uz, R + 0.015, 0.07, top - 0.035, top, C('#857a67'), 0.2);
  }
  cap(m, ring(R - 0.1), top - 0.1, EARTH, STYLE.roof);
  // Tufts of grass: blades that lean out from the middle of each tuft.
  for (let k = 0; k < 26; k++) {
    const a = chance(x, k) * 6.283, d = 0.16 + 0.42 * Math.sqrt(chance(z, k)), cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d, tall = 0.16 + 0.2 * chance(x + z, k), leaf = C(['#4c6130', '#5f7038', '#3c5230', '#7a7a45'][k % 4]);
    for (let q = 0; q < 14; q++) {
      const b = q * 2.4 + a, out = tall * (0.2 + 0.7 * chance(cx, q)), high = tall * (0.7 + 0.5 * chance(cz, q)), wx = -Math.sin(b) * 0.007, wz = Math.cos(b) * 0.007, g = top - 0.11;
      const foot = [cx + Math.cos(b) * 0.025, cz + Math.sin(b) * 0.025], tip = [foot[0] + Math.cos(b) * out, g + high, foot[1] + Math.sin(b) * out], mid = [foot[0] + Math.cos(b) * out * 0.35, g + high * 0.68, foot[1] + Math.sin(b) * out * 0.35];
      const blade = [[foot[0] - wx, g, foot[1] - wz], [mid[0] - wx, mid[1], mid[2] - wz], tip, [mid[0] + wx, mid[1], mid[2] + wz], [foot[0] + wx, g, foot[1] + wz]];
      for (const f of [[0, 1, 3, 4], [1, 2, 3]]) { m.face(f.map((n) => blade[n]), leaf, METAL); m.face([...f].reverse().map((n) => blade[n]), leaf, METAL); }
    }
  }
}

/** The black sign tower by the main street. */
export function lauttisSign(m: Mesher, b: Building) {
  const ring = clockwise(b.p), y0 = 7.4, y1 = 16.4;
  walls(m, ring, y0, y1, BLACK, STYLE.metal, 0); cap(m, ring, y1, C('#3a3b3e'));
  for (const s of sidesOf(ring)) {
    const wide = s.len > 3.5;
    if (wide) [['#d9b52a', 2.9], ['#d8dcdc', 3.6], ['#3c9a46', 3.2], ['#e7e7e2', 3.7], ['#7a3f98', 2.7]].forEach(([c, w], k) => beam(m, s, 0.45, 0.45 + (w as number), 0, 0.06, y1 - 2.2 - k * 1.05, y1 - 1.55 - k * 1.05, C(c as string), METAL));
    else { logo(m, s, 0.35, y1 - 3, 1.8); beam(m, s, 0.75, 1.75, 0, 0.08, y1 - 4.6, y1 - 3.6, RED, METAL); text(m, s, 'M', 0.98, y1 - 4.4, 0.62, PALE, 0.08); }
  }
}
