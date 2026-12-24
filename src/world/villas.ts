// Lauttasaari's old villas and pavilions, modelled from photographs of them on their outlines from the map.
import { box, type Mesher } from './buildings';
import type { Building } from './data';
import { chimney, deck, flagpole, front, look, Plan, plinth, roof, row, type Win } from './kit';
import { beam, C, cap, clockwise, FLAT, glass, lump, METAL, type P2, side, walls } from './shapes';
import { STYLE, TEXTURE } from './styles';
import { ALONG, CORNER, HIGH, HOLE, LEAN, LOWER, Perch, REST, UPPER, WIDTH } from './perch';
import type { Terrain } from './terrain';

const BOARD = [STYLE.plain, TEXTURE.wood, 0.3], FLOWERS = ['#c22026', '#d43a3e', '#b01c2c'];
const lowest = (r: P2[], t: Terrain) => Math.min(...r.map(([x, z]) => t.ground(x, z)));
const highest = (r: P2[], t: Terrain) => Math.max(...r.map(([x, z]) => t.ground(x, z)));

/** Café Mutteri: the eight-sided pavilion where people waited for the ferry from 1914 on. */
export function mutteri(m: Mesher, b: Building, t: Terrain) {
  const ring = clockwise(b.p as P2[]), c: P2 = [ring.reduce((s, p) => s + p[0], 0) / 8, ring.reduce((s, p) => s + p[1], 0) / 8];
  const y = highest(ring, t) + 0.22, low = lowest(ring, t) - 0.6, white = C('#dcd8c8'), cream = C('#cfc8ae'), sill = y + 1.02, head = y + 2.62;
  const radius = 3.15, at = (k: number, r: number, h: number) => { const a = Math.atan2(ring[0][1] - c[1], ring[0][0] - c[0]) + (k * Math.PI) / 4; return [c[0] + Math.cos(a) * r, h, c[1] + Math.sin(a) * r]; };
  const flat = (k: number, r: number): P2 => { const p = at(k, r, 0); return [p[0], p[2]]; }, eight = (r: number) => Array.from({ length: 8 }, (_, k) => flat(k, r));
  lump(m, eight(radius - 0.12), low, y, C('#8a857c'), TEXTURE.rock);
  let door = 0, best = -Infinity;
  // The steps go down on the street side, at the end away from the bridge.
  for (let k = 0; k < 8; k++) { const p = flat(k + 0.5, radius); const score = -(p[1] - c[1]) - 1.2 * (p[0] - c[0]); if (score > best) { best = score; door = k; } }
  for (let k = 0; k < 8; k++) {
    const s = side(flat(k, radius), flat(k + 1, radius), c), L = s.len;
    for (const u of [0, L]) beam(m, s, u - 0.08, u + 0.08, -0.16, 0.05, y, head + 0.2, white, BOARD);
    beam(m, s, 0, L, -0.16, 0.07, head + 0.04, head + 0.26, white, BOARD);
    if (k === door) {
      glass(m, s, 0.75, L - 0.75, y + 0.9, y + 2.1, -0.08, 0.5, 1.2, 0.4); beam(m, s, 0.7, L - 0.7, -0.09, -0.03, y, y + 0.9, cream, BOARD);
      for (const u of [0.08, L - 0.75]) { beam(m, s, u, u + 0.67, -0.1, 0, y, sill, white, BOARD); glass(m, s, u, u + 0.67, sill, head, -0.08, 0.7, 1.6, 0.5); }
      for (const u of [0.72, L - 0.78]) beam(m, s, u, u + 0.06, -0.12, 0.02, y, head, white, FLAT);
      for (let i = 0; i < 3; i++) beam(m, s, 0.55, L - 0.55, 0.02, 0.42 + i * 0.3, low, y - 0.02 - i * 0.17, C('#9b8f7c'), BOARD);
      for (const u of [0.5, L - 0.55]) { for (const o of [0.1, 1.05]) beam(m, s, u, u + 0.06, o, o + 0.06, low, y + 0.95 - o * 0.45, white, FLAT); for (const h of [0.45, 0.9]) m.face([s.at(u, 0.08, y + h + 0.03), s.at(u, 1.14, y + h - 0.45), s.at(u, 1.14, y + h - 0.52), s.at(u, 0.08, y + h - 0.04)], white, FLAT, false); }
    } else {
      // Boards below, tall panes above, and a lattice of small ones at the top.
      beam(m, s, 0, L, -0.1, 0.02, y, sill, white, BOARD); beam(m, s, 0, L, -0.12, 0.1, sill, sill + 0.05, white, FLAT);
      glass(m, s, 0.08, L - 0.08, sill + 0.05, head, -0.08, L / 3, 1.55, 0.2 + k * 0.09);
      for (let i = 1; i < 3; i++) beam(m, s, (L * i) / 3 - 0.035, (L * i) / 3 + 0.035, -0.09, -0.01, sill, head, white, FLAT);
      beam(m, s, 0, L, -0.09, -0.01, head - 0.52, head - 0.46, white, FLAT);
      for (let i = 1; i < 12; i++) if (i % 4) beam(m, s, (L * i) / 12 - 0.012, (L * i) / 12 + 0.012, -0.085, -0.035, head - 0.46, head, white, FLAT);
      beam(m, s, 0, L, -0.085, -0.035, head - 0.24, head - 0.216, white, FLAT);
      // Geraniums all the way round.
      beam(m, s, 0.12, L - 0.12, 0.05, 0.26, sill - 0.2, sill + 0.02, C('#5a4a38'), BOARD);
      for (let i = 0; i < 26; i++) { const u = 0.16 + ((L - 0.36) * i) / 25, j = Math.sin(i * 12.7 + k * 5.1), [x, , z] = s.at(u, 0.15 + 0.06 * Math.sin(i * 7.3), 0); box(m, x, z, 1, 0, 0.075, 0.07, sill, sill + 0.17 + 0.06 * j, C(i % 3 ? FLOWERS[i % 3] : '#2f4a22'), 0.3); }
    }
  }
  // A bell-shaped roof of red tiles with a small lantern on top.
  const curve = [[4.05, 2.72], [3.1, 3.12], [2.2, 3.72], [1.35, 4.45], [0.62, 5.25]];
  for (let k = 0; k < 8; k++) {
    let run = 0;
    for (let i = 1; i < curve.length; i++) {
      const [[r0, h0], [r1, h1]] = [curve[i - 1], curve[i]], L = Math.hypot(r1 - r0, h1 - h0), w0 = r0 * 0.38, w1 = r1 * 0.38;
      m.face([at(k, r0, y + h0), at(k + 1, r0, y + h0), at(k + 1, r1, y + h1), at(k, r1, y + h1)], C('#a4583c'), [STYLE.tile, 0, 0.3], true, [[-w0, run], [w0, run], [w1, run + L], [-w1, run + L]]); run += L;
      const a = at(k, r0, y + h0 + 0.05), e = at(k, r1, y + h1 + 0.05), dx = -(e[2] - a[2]), dz = e[0] - a[0], l = Math.hypot(dx, dz) || 1, n = [(dx / l) * 0.08, (dz / l) * 0.08];
      m.face([[a[0] - n[0], a[1], a[2] - n[1]], [a[0] + n[0], a[1], a[2] + n[1]], [e[0] + n[0], e[1], e[2] + n[1]], [e[0] - n[0], e[1], e[2] - n[1]]], C('#7a3a2a'), METAL);
    }
    m.face([at(k, 4.05, y + 2.72), at(k + 1, 4.05, y + 2.72), at(k + 1, radius - 0.1, y + 2.9), at(k, radius - 0.1, y + 2.9)], white, BOARD, false);
    m.face([at(k, 4.05, y + 2.76), at(k + 1, 4.05, y + 2.76), at(k + 1, 4.05, y + 2.62), at(k, 4.05, y + 2.62)], white, FLAT, false);
  }
  lump(m, eight(0.62), y + 5.2, y + 5.75, C('#9a4c36'), 0); lump(m, eight(0.78), y + 5.75, y + 5.85, C('#7a3a2a'), 0); lump(m, eight(0.5), y + 5.85, y + 6.15, C('#9a4c36'), 0); lump(m, eight(0.05), y + 6.15, y + 6.7, C('#dcd8c8'), 0);
}

/** Villa Salin of 1901: cream walls, a dark red hipped roof, blue-green trim and a veranda of small panes. */
export function salin(m: Mesher, b: Building, t: Terrain) {
  const a = new Plan([-585.4, 291.3], [-571, 286.7]), L = 15.1, W = 9.4, low = lowest(b.p as P2[], t) - 1, y = highest(b.p as P2[], t) + 0.35, eave = y + 6.1, wall = look('#d9cda9', TEXTURE.render, '#3f6d68', '#4b7d76'), wood = look('#d5c9a4', TEXTURE.wood, '#3f6d68', '#4b7d76');
  const two = (list: number[], w: number): Win[] => list.flatMap((u): Win[] => [[u, w, y + 0.75, y + 2.35, 2, 3], [u, w, y + 3.85, y + 5.35, 2, 3]]);
  const s = a.sides(0, L, 0, W), look2 = [wood, wall, wall, wall];
  s.forEach((q, i) => { front(m, q, y, eave, two(q.len > 12 ? [2, 5, q.len - 5, q.len - 2] : [2.4, q.len - 2.4], 1.05), look2[i], i === 2 ? [[q.len / 2, 1.2, y + 0.05, y + 2.3, 2, 4]] : [], C('#4b7d76')); plinth(m, q, low, y); beam(m, q, 0, q.len, 0, 0.05, y + 3.0, y + 3.16, C('#4b7d76'), FLAT); });
  roof(m, a, 0, L, 0, W, eave, { cover: 'sheet', c: '#5e2420', pitch: 0.62, over: 0.6, hip: [4.4, 4.4], trim: C('#4b7d76') });
  chimney(m, a, 5.2, W / 2, 0.8, 0.6, eave + 1.4, eave + 4.2); chimney(m, a, 10, W / 2 + 0.6, 0.8, 0.6, eave + 1.4, eave + 4.1);
  // The veranda towards the sea, two walls of small panes below a balcony.
  const v = new Plan(a.p(4.4, W), a.p(L, W)), pane = v.sides(0, 6.2, 0, 2.6), top = y + 2.95;
  for (const q of pane.slice(1)) { plinth(m, q, low, y); front(m, q, y, top, row(Math.max(1, Math.round(q.len / 1.5)), 0.12, q.len - 0.12, q.len / Math.max(1, Math.round(q.len / 1.5)) - 0.2, y + 0.85, y + 2.6, 3, 4), wood); }
  cap(m, v.ring(-0.2, 6.4, 0, 2.8), top + 0.06, C('#5e2420'), STYLE.sheet); walls(m, clockwise(v.ring(-0.2, 6.4, 0, 2.8)), top - 0.1, top + 0.06, C('#4b7d76'), STYLE.plain, 0);
  for (const q of v.sides(0.1, 6.1, 0, 2.5).slice(1)) { for (let u = 0.05; u < q.len; u += 0.14) beam(m, q, u, u + 0.045, -0.04, 0, top + 0.06, top + 0.95, C('#d9d3bd'), FLAT); beam(m, q, 0, q.len, -0.07, 0.03, top + 0.95, top + 1.02, C('#4b7d76'), FLAT); }
}

/** The policemen's summer home of 1954: yellow boards under long roofs of tile, open porches towards the sea. */
export function police(m: Mesher, b: Building, t: Terrain) {
  const a = new Plan([-1200.8, 484], [-1201.1, 517.3]), L = 33.2, W = 15, ring = b.p as P2[], low = lowest(ring, t) - 1, y = highest(ring, t) + 0.35, eave = y + 2.85;
  const wall = look('#c9a95c', TEXTURE.wood, '#24282a', '#d8d3c2'), s = a.sides(0, L, -W, 0);
  // Sea side with its porch, the two gables, and the side with the wing.
  s.forEach((q) => { front(m, q, y, eave, q.len > 20 ? row(8, 0.8, q.len - 0.8, 1.7, y + 0.85, y + 2.2, 3) : row(3, 1.4, q.len - 1.4, 1.8, y + 0.85, y + 2.2, 3), wall, q.len > 20 ? [[q.len / 2, 1, y + 0.05, y + 2.15, 1]] : []); plinth(m, q, low, y, C('#8b8882')); });
  roof(m, a, 0, L, -W, 0, eave, { cover: 'tile', c: '#7c4536', pitch: 0.42, over: 0.9, trim: C('#d8d3c2'), gable: wall });
  for (const q of [s[1], s[3]]) {
    // A fan of glass in the gable, under the ridge.
    const mid = q.len / 2, r = 1.15, base = eave + 0.55, p = (k: number, d = 0.03) => { const v = Math.PI - (k * Math.PI) / 12; return q.at(mid + Math.cos(v) * r, d, base + Math.sin(v) * r); };
    for (let k = 0; k < 12; k++) { m.face([q.at(mid, 0.03, base), p(k), p(k + 1)], C('#2b3336'), [STYLE.metal, 0, 0.2], false); if (k % 2 === 0) { const v = Math.PI - (k * Math.PI) / 12, n = [-Math.sin(v) * 0.03, Math.cos(v) * 0.03]; m.face([q.at(mid - n[0], 0.05, base - n[1]), q.at(mid + Math.cos(v) * r - n[0], 0.05, base + Math.sin(v) * r - n[1]), q.at(mid + Math.cos(v) * r + n[0], 0.05, base + Math.sin(v) * r + n[1]), q.at(mid + n[0], 0.05, base + n[1])], C('#d8d3c2'), FLAT, false); } }
    beam(m, q, mid - r - 0.1, mid + r + 0.1, 0, 0.07, base - 0.1, base, C('#d8d3c2'), FLAT);
  }
  // The wing on the west side, a porch around its end.
  const w = new Plan([-1201, 506.4], [-1214.3, 506.4]), ws = w.sides(0, 9.6, -9.9, 0);
  ws.forEach((q, i) => { if (i === 3) return; front(m, q, y, eave - 0.1, row(Math.round(q.len / 3.2), 0.4, q.len - 0.4, 2.1, y + 0.75, y + 2.2, 3), wall); plinth(m, q, low, y, C('#8b8882')); });
  roof(m, w, -5, 13, -9.9, 0, eave - 0.1, { cover: 'tile', c: '#7c4536', pitch: 0.4, over: 0.7, trim: C('#d8d3c2') });
  const sea = ws[1]; deck(m, sea, -0.2, sea.len + 0.2, 3.5, y, eave + 0.2, 5, C('#4a3d31'), true, low + 1);
  for (let k = 0; k < 3; k++) box(m, w.p(11.4, -2 - k * 2.9)[0], w.p(11.4, -2 - k * 2.9)[1], 1, 0, 0.38, 0.8, y + 0.68, y + 0.74, C('#6d5a45'), 0.3);
  // Brick pillars at the main door, a round window beside it, and the flag.
  const yard = s[0]; for (const u of [L / 2 - 1.6, L / 2 + 1.6]) beam(m, yard, u - 0.22, u + 0.22, 1.4, 1.84, low, eave - 0.35, C('#8a5847'), [STYLE.plain, TEXTURE.brick, 0.4]);
  beam(m, yard, L / 2 - 2.1, L / 2 + 2.1, 0, 2.1, eave - 0.4, eave - 0.2, C('#d8d3c2'), FLAT); beam(m, yard, L / 2 - 2, L / 2 + 2, 0, 2, low, y - 0.05, C('#8b8882'), [STYLE.plain, TEXTURE.rock, 0.4]);
  chimney(m, a, 9, -W / 2 + 0.7, 1, 0.7, eave + 2.4, eave + 4.5); chimney(m, a, 24, -W / 2 - 0.7, 1, 0.7, eave + 2.4, eave + 4.5);
  const [fx, fz] = a.p(L + 7, -W / 2); flagpole(m, fx, fz, t.ground(fx, fz), 10);
}

/** The Finnish Sauna Society's house of 1952: white render, dark boards and steep red roofs among the pines. */
export function sauna(m: Mesher, b: Building, t: Terrain) {
  const ring = b.p as P2[], low = lowest(ring, t) - 1, y = (highest(ring, t) + lowest(ring, t)) / 2 + 0.45, white = look('#d8d4c8', TEXTURE.render, '#2b2522'), dark = look('#3e2d22', TEXTURE.wood, '#24282a'), TILE = '#8c4330';
  const wing = (a: Plan, L: number, v0: number, v1: number, eave: number, pitch: number, l: typeof white, gable = dark, skip: number[] = []) => {
    a.sides(0, L, v0, v1).forEach((q, i) => { if (skip.includes(i)) return; const n = Math.max(1, Math.round(q.len / 3.6)); front(m, q, y, eave, row(n, 0.6, q.len - 0.6, 1.5, y + 0.9, y + 2.05, 2, 1), l, q.len > 14 ? [[q.len / 2 + q.len / n / 2, 0.95, y + 0.05, y + 2.1, 1]] : []); plinth(m, q, low, y, C('#4c4f52')); });
    return roof(m, a, 0, L, v0, v1, eave, { cover: 'tile', c: TILE, pitch, over: 0.6, trim: C('#2f2620'), gable });
  };
  // The long house, the wing towards the yard and the hall with the fireplace at the south end.

  const long = new Plan([-1449.3, -411.8], [-1440.2, -381.3]), ridge = wing(long, 31.8, -9.4, 0, y + 2.7, 0.78, white);
  const yard = new Plan([-1444, -413.6], [-1427.5, -419.2]); wing(yard, 17.6, 0, 7.6, y + 2.5, 0.72, dark, dark, [3]);

  chimney(m, long, 8, -4.7, 1.3, 0.9, ridge - 1.2, ridge + 1.7, C('#d0ccc0'), false); chimney(m, long, 22, -4.7, 1.3, 0.9, ridge - 1.2, ridge + 1.7, C('#d0ccc0'), false); chimney(m, yard, 11, 3.8, 0.9, 0.7, y + 4, y + 7, C('#d0ccc0'), false);
  // Terrace on the sea side with its long bench.
  const sea = long.sides(0, 31.8, -9.4, 0)[2]; deck(m, sea, 8, 24, 3, y - 0.05, y + 0.95, 9, C('#4a3b2f'), true, low + 1);
}

/** A timber house of 1951 under a gable roof of light red tiles. */
export function tiirala(m: Mesher, b: Building, t: Terrain) {
  const a = new Plan([-963.4, 142.2], [-950.9, 150.6]), L = 15, W = 9.4, ring = b.p as P2[], low = lowest(ring, t) - 1, y = highest(ring, t) + 0.3, eave = y + 4.3, l = look('#d6ccb0', TEXTURE.wood, '#e2ded2', '#e2ded2');
  a.sides(0, L, 0, W).forEach((q, i) => { const long = q.len > 12; front(m, q, y, eave, [...row(long ? 4 : 2, 0.7, q.len - 0.7, 1.5, y + 0.85, y + 2.2, 2, 1), ...(long ? row(4, 0.7, q.len - 0.7, 1.1, y + 3.05, y + 3.85, 2, 1) : row(2, 1.6, q.len - 1.6, 1.3, y + 3, y + 4.1, 2, 1))], l, i === 0 ? [[q.len / 2, 1, y + 0.05, y + 2.15, 1]] : []); plinth(m, q, low, y, C('#8b8882'), TEXTURE.render); });
  const top = roof(m, a, 0, L, 0, W, eave, { cover: 'tile', c: '#b06a48', pitch: 0.55, over: 0.6, trim: C('#e2ded2'), gable: l });
  chimney(m, a, 7.4, W / 2 + 0.6, 0.9, 0.7, top - 1.4, top + 0.9, C('#b8b2a4'), false);
}

/** The café on the beach, with parasols on its terrace. */
export function kasino(m: Mesher, b: Building, t: Terrain) {
  const a = new Plan([-385.8, 171.1], [-377.6, 186.3]), L = 17.3, W = 4.4, ring = b.p as P2[], low = lowest(ring, t) - 0.8, y = highest(ring, t) + 0.15, eave = y + 2.7, l = look('#b9a276', TEXTURE.wood, '#e2ded2', '#e2ded2');
  const s = a.sides(0, L, -W, 0); s.forEach((q) => { front(m, q, y, eave, q.len > 8 ? row(6, 0.5, q.len - 0.5, 1.9, y + 0.95, y + 2.25, 2, 1) : [[q.len / 2, 1.4, y + 0.95, y + 2.2, 2]], l, []); plinth(m, q, low, y, C('#8b8882'), TEXTURE.render); });
  roof(m, a, 0, L, -W, 0, eave, { cover: 'sheet', c: '#4d5b4a', pitch: 0.5, over: 0.8, trim: C('#e2ded2'), gable: l });
  parasols(m, t, a, [[2, 3.4], [5.5, 3], [9, 3.6], [12.6, 3.1], [3.6, 7], [7.4, 7.2], [11, 6.8]], '#d9d4c4');
}

/** Tables with benches under parasols, in the axes of a house. */
export function parasols(m: Mesher, t: Terrain, a: Plan, spots: P2[], c: string) {
  const wood = C('#7d6246');
  for (const [u, v] of spots) {
    const [x, z] = a.p(u, v), y = t.ground(x, z), eight = (k: number, r: number, h: number) => [x + Math.cos((k * Math.PI) / 4) * r, y + h, z + Math.sin((k * Math.PI) / 4) * r];
    box(m, x, z, a.ux, a.uz, 0.8, 0.38, y + 0.7, y + 0.75, wood, 0.3); for (const o of [-0.62, 0.62]) { const [p, q] = a.p(u, v + o); box(m, p, q, a.ux, a.uz, 0.8, 0.13, y + 0.42, y + 0.46, wood, 0.3); }
    for (const e of [-0.6, 0.6]) { const [p, q] = a.p(u + e, v); box(m, p, q, a.ux, a.uz, 0.03, 0.7, y + 0.34, y + 0.42, wood, 0.3); box(m, p, q, a.ux, a.uz, 0.04, 0.05, y, y + 0.7, wood, 0.3); }
    box(m, x, z, 1, 0, 0.022, 0.022, y, y + 2.55, C('#8b9092'), 0.3, STYLE.metal);
    for (let k = 0; k < 8; k++) { m.face([eight(k, 1.45, 2.15), eight(k + 1, 1.45, 2.15), [x, y + 2.6, z]], C(c), FLAT); m.face([eight(k, 1.45, 2.15), eight(k + 1, 1.45, 2.15), eight(k + 1, 1.45, 1.98), eight(k, 1.45, 1.98)], C(c).multiplyScalar(0.9), FLAT, false); m.face([eight(k + 1, 1.45, 2.14), eight(k, 1.45, 2.14), [x, y + 2.58, z]], C(c).multiplyScalar(0.75), FLAT, false); }
  }
}

/** The bird tower on Myllykallio: four leaning legs of heavy timber, braces, ladders and a railed platform. */
export function birdTower(m: Mesher, b: Building, t: Terrain) {
  const a = new Plan(CORNER, ALONG), W = WIDTH, y = t.perch?.y ?? highest(b.p as P2[], t), low = lowest(b.p as P2[], t) - 0.6, H = HIGH, wood = C('#6f5b45'), pale = C('#86705a'), lean = LEAN;
  const leg = (i: number, h: number): P2 => { const k = lean * Math.min(1, h / H), u = i === 0 || i === 3 ? k : W - k, v = i < 2 ? -k : -(W - k); return [u, v]; };
  const spar = (p: number[], q: number[], r: number, c = wood) => {
    // A squared timber between two points.
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d), n = d.map((v) => v / l), side1 = Math.abs(n[1]) > 0.9 ? [a.ux, 0, a.uz] : (() => { const f = Math.hypot(n[0], n[2]); return [-n[2] / f, 0, n[0] / f]; })(), up = [n[1] * side1[2] - n[2] * side1[1], n[2] * side1[0] - n[0] * side1[2], n[0] * side1[1] - n[1] * side1[0]];
    const e = (o: number[], s: number, w: number) => o.map((v, i) => v + side1[i] * s * r + up[i] * w * r), c4 = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    c4.forEach(([s, w], i) => { const [s2, w2] = c4[(i + 1) % 4]; m.face([e(p, s, w), e(q, s, w), e(q, s2, w2), e(p, s2, w2)], c, BOARD, false, [[0, 0], [0, l], [r * 2, l], [r * 2, 0]]); }); m.face(c4.map(([s, w]) => e(q, s, w)), c, FLAT);
  };
  const P = (uv: P2, h: number) => a.at(uv[0], uv[1], h);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4; spar(P(leg(i, 0), low), P(leg(i, H), y + H + 1.05), 0.13);
    for (const h of [2.1, 4.2]) spar(P(leg(i, h), y + h), P(leg(j, h), y + h), 0.075);
    for (const h of i === 0 ? [2.1, 4.2] : [0.1, 2.1, 4.2]) { const h1 = h < 1 ? 2.1 : h + 2; spar(P(leg(i, h), y + h), P(leg(j, h1), y + h1), 0.055, pale); spar(P(leg(j, h), y + h), P(leg(i, h1), y + h1), 0.055, pale); }
    // Railing of boards round the platform.
    for (const h of [0.35, 0.65, 0.98]) spar(P(leg(i, H), y + H + h), P(leg(j, H), y + H + h), 0.055, pale);
  }
  // The platform, open where the stairs come up.
  const d = lean - 0.15; for (let u = d; u < W - d; u += 0.2) {
    const m0 = u + 0.09, open = m0 > HOLE.u0 && m0 < HOLE.u1, part = (v0: number, v1: number) => a.box(m, m0, (v0 + v1) / 2, 0.085, (v0 - v1) / 2, y + H - 0.06, y + H, pale);
    if (open) { part(-d, HOLE.v1); part(HOLE.v0, d - W); } else part(-d, d - W);
  }
  for (const v of [HOLE.v1 + 0.05, HOLE.v0 - 0.05, -W + d + 0.1, -d - 0.1]) a.box(m, W / 2, v, W / 2 - d, 0.05, y + H - 0.26, y + H - 0.06, wood);
  for (const u of [HOLE.u0 - 0.05, HOLE.u1 + 0.05]) a.box(m, u, -W / 2, 0.05, W / 2 - d, y + H - 0.24, y + H - 0.06, wood);
  // A rail round the opening, except where one steps out of it.
  const rail = (u0: number, v0: number, u1: number, v1: number, h: number) => { for (const [u, v] of [[u0, v0], [u1, v1]]) a.box(m, u, v, 0.04, 0.04, y + h - 0.05, y + h + 1.02, wood); for (const k of [0.35, 0.65, 0.98]) spar(a.at(u0, v0, y + h + k), a.at(u1, v1, y + h + k), 0.035, pale); };
  for (const v of [HOLE.v0, HOLE.v1]) rail(HOLE.u0 + 0.1, v, HOLE.u1, v, H); rail(HOLE.u1, HOLE.v0, HOLE.u1, HOLE.v1, H);
  // Two flights with a landing between them, inside the frame.
  for (const s of [LOWER, UPPER]) {
    const n = Math.round((s.h1 - s.h0) / 0.22), foot = s === LOWER ? t.ground(...Perch.at(s.u0, s.v)) - y - 0.1 : s.h0;
    for (const o of [-0.56, 0.56]) { spar(a.at(s.u0, s.v + o, y + foot), a.at(s.u1, s.v + o, y + s.h1 - 0.04), 0.06); spar(a.at(s.u0, s.v + o, y + s.h0 + 0.95), a.at(s.u1, s.v + o, y + s.h1 + 0.95), 0.035, pale); a.box(m, s.u0, s.v + o, 0.04, 0.04, y + foot, y + s.h0 + 0.98, wood); }
    for (let k = 1; k < n; k++) { const f = k / n; a.box(m, s.u0 + (s.u1 - s.u0) * f, s.v, 0.13, 0.54, y + s.h0 + (s.h1 - s.h0) * f - 0.045, y + s.h0 + (s.h1 - s.h0) * f, pale); }
  }
  const rest = LOWER.h1; a.box(m, (REST.u0 + REST.u1) / 2, (REST.v0 + REST.v1) / 2, (REST.u1 - REST.u0) / 2, (REST.v1 - REST.v0) / 2, y + rest - 0.06, y + rest, pale);
  rail(REST.u1, REST.v0, REST.u1, REST.v1, rest); rail(REST.u0, REST.v1, REST.u1, REST.v1, rest); rail(REST.u0, REST.v0, REST.u1, REST.v0, rest);
  for (const [u, v] of [[REST.u0, REST.v0], [REST.u0, REST.v1], [REST.u1, REST.v0], [REST.u1, REST.v1]]) a.box(m, u, v, 0.05, 0.05, low, y + rest, wood);
}

/** Hut with a cone of shingles, in the woods at Särkiniemi. */
export function hut(m: Mesher, b: Building, t: Terrain) {
  const ring = b.p as P2[], x = ring.reduce((s, p) => s + p[0], 0) / ring.length, z = ring.reduce((s, p) => s + p[1], 0) / ring.length, y = t.ground(-61, 1243.2), cx = -61.1, cz = 1242.6; void x; void z;
  const N = 16, p = (k: number, r: number, h: number) => { const a = (k / N) * Math.PI * 2; return [cx + Math.cos(a) * r, y + h, cz + Math.sin(a) * r]; };
  for (let k = 0; k < N; k++) {
    const w = 0.39; m.face([p(k, 3.3, -0.5), p(k + 1, 3.3, -0.5), p(k + 1, 3.3, 1.35), p(k, 3.3, 1.35)], C('#5b4a3a'), BOARD, false, [[0, 0], [1.3, 0], [1.3, 1.85], [0, 1.85]]);
    let run = 0; for (const [r0, h0, r1, h1] of [[3.95, 1.05, 2.3, 2.1], [2.3, 2.1, 0.55, 3.35]]) { const L = Math.hypot(r1 - r0, h1 - h0); m.face([p(k, r0, h0), p(k + 1, r0, h0), p(k + 1, r1, h1), p(k, r1, h1)], C('#8d877c'), [STYLE.tile, 0, 0.3], true, [[-r0 * w / 2, run], [r0 * w / 2, run], [r1 * w / 2, run + L], [-r1 * w / 2, run + L]]); run += L; }
    m.face([p(k, 0.8, 3.7), p(k + 1, 0.8, 3.7), p(0, 0, 4.1)], C('#4a4d4e'), METAL);
  }
}
