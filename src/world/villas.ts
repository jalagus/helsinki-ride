// Lauttasaari's old villas and pavilions, modelled from photographs of them on their outlines from the map.
import { box, type Mesher } from './buildings';
import type { Building } from './data';
import { chimney, deck, flagpole, front, look, Plan, plinth, roof, row, type Win } from './kit';
import { beam, C, cap, chance, clockwise, FLAT, glass, lump, METAL, type P2, side, walls } from './shapes';
import { STYLE, TEXTURE } from './styles';
import { ALONG, CORNER, HIGH, LEAN, LOWER, Perch, RAIL, REST, TOP, UPPER, WIDTH } from './perch';
import type { Terrain } from './terrain';

const BOARD = [STYLE.plain, TEXTURE.wood, 0.3], FLOWERS = ['#c22026', '#d43a3e', '#b01c2c'];
const lowest = (r: P2[], t: Terrain) => Math.min(...r.map(([x, z]) => t.ground(x, z)));
const highest = (r: P2[], t: Terrain) => Math.max(...r.map(([x, z]) => t.ground(x, z)));

/** Café Mutteri: the eight-sided pavilion of 1927 that sold tickets for the ferry. */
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

/** Villa Salin of 1901: pale render, white boards on the east end with its wide steps, a maroon hipped roof, blue-green trim, a wing towards the sea and a low veranda of small panes. */
export function salin(m: Mesher, b: Building, t: Terrain) {
  const a = new Plan([-585.4, 291.3], [-571, 286.7]), L = 15.1, W = 9.4, low = lowest(b.p as P2[], t) - 1, y = highest(b.p as P2[], t) + 0.35, eave = y + 6.1, blue = C('#4b7d76'), wall = look('#ddd8c6', TEXTURE.render, '#3f6d68', '#4b7d76'), wood = look('#e3dfd0', TEXTURE.wood, '#3f6d68', '#4b7d76'), maroon = '#5e2420';
  const two = (list: number[], w: number): Win[] => list.flatMap((u): Win[] => [[u, w, y + 0.75, y + 2.45, 2, 3], [u, w, y + 3.85, y + 5.35, 2, 3]]), [north, east, south, west] = a.sides(0, L, 0, W), foot = (q: typeof north) => { plinth(m, q, low, y); };
  front(m, north, y, eave, two([2, 5, L - 5, L - 2], 1.05), wall); front(m, west, y, eave, two([2.4, W - 2.4], 1.05), wall);
  // Seen from outside the south wall starts in the west: behind the veranda and the wing it needs no windows below.
  front(m, south, y, eave, [[1.5, 1.05, y + 3.85, y + 5.35, 2, 3], [3.9, 1.05, y + 3.85, y + 5.35, 2, 3], ...two([L - 2.3], 1.05)], wall);
  // The east end from left to right: a tall window, a double door with a window beside it, small ones by the corner; above them a wide window between two small ones.
  const from = m.style.length / 3; front(m, east, y, eave, [[1.9, 1.4, y + 0.7, y + 2.75, 2, 2], [6.05, 1.05, y + 0.75, y + 2.4, 2, 3], [8.2, 0.75, y + 1.75, y + 2.35, 1, 1], [1.9, 1, y + 4.2, y + 5.3, 1, 1], [5.2, 2.5, y + 3.6, y + 5.4, 4, 2], [8.2, 0.75, y + 4.3, y + 5.25, 1, 1]], wood, [[4.75, 1.35, y + 0.03, y + 2.4, 2, 4]], blue);
  // The boards of the wall lie flat; those of the door stand.
  for (let k = from; k < m.style.length / 3; k++) if (m.style[k * 3 + 1] === TEXTURE.wood && m.style[k * 3 + 2] === wood.style[2]) [m.wall[k * 4], m.wall[k * 4 + 1]] = [m.wall[k * 4 + 1], m.wall[k * 4]];
  for (const q of [north, east, south, west]) foot(q); for (const q of [north, south, west]) beam(m, q, 0, q.len, 0, 0.05, y + 3.0, y + 3.12, C('#c9c4b2'), FLAT);
  // Broad wooden steps with rails on both sides.
  const plank = [STYLE.plain, TEXTURE.wood, 0.3], g = east.at(6, 3, 0), ground = t.ground(g[0], g[2]), n = Math.max(2, Math.round((y - ground) / 0.17)), tread = 0.31, oak = C('#8a5d3c');
  beam(m, east, 3.9, 8.4, 0.05, 1.5, low, y - 0.12, C('#5a4433'), plank); for (let k = 0; k < 10; k++) beam(m, east, 3.85, 8.45, 0.05 + k * 0.146, 0.185 + k * 0.146, y - 0.12, y - 0.07, oak, plank);
  for (let k = 1; k < n; k++) { const h = y - 0.07 - ((y - ground) * k) / n, o = 1.5 + (k - 1) * tread; beam(m, east, 3.95, 8.35, o, o + tread - 0.06, low, h - 0.05, C('#4a382b'), plank); beam(m, east, 3.85, 8.45, o, o + tread + 0.03, h - 0.05, h, oak, plank); }
  for (const u of [3.9, 8.4]) {
    const end = 1.5 + (n - 1) * tread, posts: [number, number][] = [[0.1, y], [1.45, y], [end, ground]]; for (const [o, h] of posts) beam(m, east, u - 0.045, u + 0.045, o - 0.045, o + 0.045, h - 0.1, h + 0.95, blue, FLAT);
    for (let k = 1; k < 3; k++) for (const h of [0.5, 0.95]) { const [o0, y0] = posts[k - 1], [o1, y1] = posts[k], q = (e: number, d: number) => [east.at(u + e, o0, y0 + h + d), east.at(u + e, o1, y1 + h + d)]; for (const [e0, d0, e1, d1] of [[-0.04, -0.04, -0.04, 0.04], [-0.04, 0.04, 0.04, 0.04], [0.04, 0.04, 0.04, -0.04], [0.04, -0.04, -0.04, -0.04]]) { const [p0, p1] = q(e0, d0), [r0, r1] = q(e1, d1); m.face([p0, p1, r1, r0], blue, FLAT, false); m.face([r0, r1, p1, p0], blue, FLAT, false); } }
  }
  roof(m, a, 0, L, 0, W, eave, { cover: 'sheet', c: maroon, pitch: 0.55, over: 0.6, hip: [4.4, 4.4], trim: C('#6b2f29') });
  // The wing, its gable to the sea.
  const c = new Plan(a.p(10.5, 4), a.p(10.5, 10.35)), LC = 6.35, WC = 5.2, [side0, end, side1] = c.sides(0, LC, 0, WC), high = eave + 0.35;
  front(m, end, y, high, two([1.5, 3.7], 1), wall); for (const q of [side0, side1]) front(m, q, y, high, [], wall); for (const q of [side0, end, side1]) foot(q);
  roof(m, c, 0, LC, 0, WC, high, { cover: 'sheet', c: maroon, pitch: 0.42, over: 0.55, trim: C('#d8d3c2'), gable: wall });
  chimney(m, a, 5.2, W / 2, 0.8, 0.6, eave + 1.4, eave + 4.0, C('#6b3a34')); chimney(m, a, 11.4, W / 2 - 0.4, 1.1, 0.7, eave + 1.4, eave + 4.1, C('#6b3a34'));
  // The veranda in the corner beside the wing: walls of small panes under a low roof, with a balcony on it.
  const v = new Plan(a.p(-0.75, 5.65), a.p(5.3, 5.65)), LV = 6.05, WV = 4.75, top = y + 2.95, sides = v.sides(0, LV, 0, WV);
  for (const q of [sides[0], sides[2], sides[3]]) { foot(q); const k = Math.max(1, Math.round(q.len / 1.5)); front(m, q, y, top, q === sides[0] ? [] : row(k, 0.12, q.len - 0.12, q.len / k - 0.2, y + 0.85, y + 2.6, 3, 4), wood); }
  const lid = v.ring(-0.25, LV, -0.1, WV + 0.25); cap(m, lid, top + 0.06, C(maroon), STYLE.sheet); walls(m, clockwise(lid), top - 0.1, top + 0.06, C('#6b2f29'), STYLE.plain, 0);
  for (const q of [sides[2], sides[3]]) { for (let u = 0.05; u < q.len; u += 0.14) beam(m, q, u, u + 0.045, -0.14, -0.1, top + 0.06, top + 0.95, C('#d9d3bd'), FLAT); beam(m, q, 0, q.len, -0.17, -0.07, top + 0.95, top + 1.02, blue, FLAT); }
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

/** The bird tower on Myllykallio: four leaning legs of grey round timber with one great cross on each side, a boarded platform, and stairs outside the frame. */
export function birdTower(m: Mesher, b: Building, t: Terrain) {
  const a = new Plan(CORNER, ALONG), W = WIDTH, H = HIGH, y = t.perch?.y ?? highest(b.p as P2[], t), grey = C('#837d73'), pale = C('#968f85'), dark = C('#6b6761'), seeds = { k: 0 }, hole = C('#1c1a17');
  type P = number[];
  const at = (u: number, v: number, h: number): P => a.at(u, v, y + h), ground = (u: number, v: number) => t.ground(...Perch.at(u, v)) - y;
  /** A round timber between two points, its grain running along it. */
  const log = (p: P, q: P, r: number, c = grey, r1 = r) => {
    const d = q.map((v, i) => v - p[i]), l = Math.hypot(...d), n = d.map((v) => v / l), f = Math.hypot(n[0], n[2]), s = f < 1e-3 ? [1, 0, 0] : [-n[2] / f, 0, n[0] / f], w = [n[1] * s[2] - n[2] * s[1], n[2] * s[0] - n[0] * s[2], n[0] * s[1] - n[1] * s[0]], N = 14, shift = (p[0] * 7.3 + p[1] * 3.1 + p[2]) % 5;
    const out = (k: number) => { const g = (k / N) * Math.PI * 2; return s.map((v, i) => v * Math.cos(g) + w[i] * Math.sin(g)); }, end = (o: P, k: number, z: number) => o.map((v, i) => v + out(k)[i] * z), kind = [STYLE.timber, 0, chance(1.7, seeds.k++)];
    for (let k = 0; k < N; k++) {
      const c4: [P, number, number, number][] = [[p, k, r, 0], [p, k + 1, r, 0], [q, k + 1, r1, l], [q, k, r1, l]];
      for (const j of [0, 2, 1, 0, 3, 2]) { const [o, i, z, h] = c4[j]; m.vertex(end(o, i, z), out(i), c, [shift + (i / N) * Math.PI * 2 * r, shift + h, 0, 3], kind); }
    }
    for (const [o, z, up] of [[p, r, -1], [q, r1, 1]] as const) for (let k = 0; k < N; k++) for (const v of up > 0 ? [o, end(o, k + 1, z), end(o, k, z)] : [o, end(o, k, z), end(o, k + 1, z)]) m.vertex(v, n.map((x) => x * up), c === grey ? dark : c, [v[0], v[1], 0, 3], c === grey ? kind : METAL);
  };
  /** A sawn board between two points: `side` is the way of its width. */
  const board = (p: P, q: P, side: P, wide: number, thick: number, c = pale) => {
    const d = q.map((v, i) => v - p[i]), l = Math.hypot(...d), n = d.map((v) => v / l), sl = Math.hypot(...side), s = side.map((v) => v / sl), w = [n[1] * s[2] - n[2] * s[1], n[2] * s[0] - n[0] * s[2], n[0] * s[1] - n[1] * s[0]], g = chance(5.1, seeds.k) * 4, kind = [STYLE.timber, 0, chance(2.9, seeds.k++)];
    const e = (o: P, i: number, j: number) => o.map((v, k) => v + s[k] * i * wide / 2 + w[k] * j * thick / 2), ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    ring.forEach(([i, j], k) => { const [i2, j2] = ring[(k + 1) % 4], z = k % 2 ? thick : wide; m.face([e(p, i, j), e(p, i2, j2), e(q, i2, j2), e(q, i, j)], c, kind, false, [[g, g], [g + z, g], [g + z, g + l], [g, g + l]]); });
    m.face(ring.map(([i, j]) => e(q, i, j)), c, FLAT, false); m.face([...ring].reverse().map(([i, j]) => e(p, i, j)), c, FLAT, false);
  };
  const shade = (k: number) => pale.clone().multiplyScalar(0.76 + 0.40 * chance(3.3, k)), U: P = [a.ux, 0, a.uz], V: P = [-a.uz, 0, a.ux], UP: P = [0, 1, 0];
  /** Where a leg is at a height, moved out (+) or in along both sides. */
  const lean = LEAN / H, leg = (i: number, h: number, o = 0): P2 => { const k = lean * h - o; return [i === 0 || i === 3 ? k : W - k, i < 2 ? -k : k - W]; };
  const L = (i: number, h: number, o = 0) => at(...leg(i, h, o), h), mix = (p: P, q: P, f: number) => p.map((v, i) => v + (q[i] - v) * f);
  const feet = [0, 1, 2, 3].map((i) => ground(...leg(i, 0))), ring = 0.5;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, foot = feet[i] - 0.5; log(L(i, foot), L(i, H + RAIL - 0.04), 0.145, grey, 0.115);
    // A beam near the ground and one under the platform on the outside of the legs, with a great cross between them.
    const out = at(...leg(i, 0), 0).map((v, k) => (v + at(...leg(j, 0), 0)[k]) / 2 - at(W / 2, -W / 2, 0)[k]), ol = Math.hypot(...out), move = (p: P, o: number) => p.map((v, k) => v + (out[k] / ol) * o), past = (p: P, q: P, o: number) => mix(p, q, -o / Math.hypot(...p.map((v, k) => v - q[k])));
    const p0 = move(L(i, ring), 0.13), q0 = move(L(j, ring), 0.13), p1 = move(L(i, H - 0.16), 0.1), q1 = move(L(j, H - 0.16), 0.1);
    log(past(p0, q0, 0.12), past(q0, p0, 0.12), 0.125); log(past(p1, q1, 0.1), past(q1, p1, 0.1), 0.1);
    const lo = ring + 0.3, hi = H - 0.42; log(move(L(i, lo), 0.03), move(L(j, hi), 0.03), 0.115); log(move(L(j, lo), 0.17), move(L(i, hi), 0.17), 0.115);
    // Bolts sunk into the timber.
    for (const [q, h] of [[i, ring + 0.18], [i, H - 0.3], [j, ring + 0.18], [j, H - 0.3]]) log(move(L(q, h), 0.1), move(L(q, h), 0.147), 0.022, hole);
    // Upright boards between the legs round the platform, and a broad plank on top. On the right they leave the way in open.
    const right = i === 1, n = 30, f0 = right ? (-TOP.v0 - LEAN + 0.04) / (W - 2 * LEAN) : 0;
    for (let k = Math.ceil(f0 * n); k < n; k++) { const f = (k + 0.5) / n, b0 = mix(L(i, H - 0.08), L(j, H - 0.08), f), b1 = mix(L(i, H + RAIL - 0.03), L(j, H + RAIL - 0.03), f), wide = (W - 2 * LEAN) / n - 0.012; board(b0, b1, i % 2 ? V : U, wide, 0.026, shade(k + i * 40)); }
    const r0 = L(i, H + RAIL, 0.04), r1 = L(j, H + RAIL, 0.04), inner = (h: number, o: number) => [mix(move(L(i, h), -o), move(L(j, h), -o), f0), move(L(j, h), -o)] as const;
    board(mix(past(r0, r1, 0.1), r1, f0), past(r1, r0, 0.1), out, 0.24, 0.045, pale); for (const h of [H + 0.35, H + RAIL - 0.2]) { const [p, q] = inner(h, 0.05); board(p, q, UP, 0.1, 0.05, grey); }
    if (right) board(at(TOP.u0 + 0.06, TOP.v0 - 0.04, H - 0.1), at(TOP.u0 + 0.02, TOP.v0 - 0.04, H + RAIL - 0.03), U, 0.09, 0.09, grey);
  }
  // The round way mark on the left leg.
  { const [u, v] = leg(0, 0.95), n = a.at(0, 1, 0).map((q, k) => q - a.at(0, 0, 0)[k]), p = at(u - 0.11, v + 0.12, 0.95), move = (o: number) => p.map((q, k) => q + n[k] * o); log(move(-0.03), move(0.03), 0.125, C('#e6e2da')); const half = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => { const g = Math.PI * (1 + k / 8); return move(0.034).map((q, i) => q + (U[i] * Math.cos(g) + UP[i] * Math.sin(g)) * 0.12); }); m.face(half, C('#d9793a'), METAL, false); m.face([...half].reverse(), C('#d9793a'), METAL, false); }
  // Joists along the front, planks across them.
  const inset = LEAN - 0.02; for (let k = 0; k < 7; k++) { const v = -inset - 0.12 - (k * (W - 2 * inset - 0.24)) / 6; board(at(inset, v, H - 0.14), at(W - inset, v, H - 0.14), UP, 0.17, 0.07, dark); }
  const deck = (u0: number, u1: number, v0: number, v1: number, h: number, seed: number) => { const n = Math.round((u1 - u0) / 0.125), w = (u1 - u0) / n; for (let k = 0; k < n; k++) board(at(u0 + (k + 0.5) * w, v0, h - 0.025), at(u0 + (k + 0.5) * w, v1, h - 0.025), U, w - 0.008, 0.05, shade(k + seed)); };
  deck(inset, W - inset, inset - W, -inset, H, 200); deck(W - inset, TOP.u1, TOP.v0, TOP.v1, H, 260); deck(REST.u0, REST.u1, REST.v0, REST.v1, LOWER.h1, 300);
  for (const v of [TOP.v0 + 0.05, TOP.v1 - 0.05]) board(at(W - inset - 0.6, v, H - 0.14), at(TOP.u1, v, H - 0.14), UP, 0.18, 0.07, grey);
  for (const v of [REST.v0 + 0.05, (REST.v0 + REST.v1) / 2, REST.v1 - 0.05]) board(at(REST.u0, v, LOWER.h1 - 0.14), at(REST.u1, v, LOWER.h1 - 0.14), UP, 0.18, 0.07, grey);
  // Railings of upright slats under a flat rail; the heights are those of the floor at both ends.
  const rail = (u0: number, v0: number, h0: number, u1: number, v1: number, h1: number, high = 1.08) => {
    const p = at(u0, v0, h0), q = at(u1, v1, h1), flat = Math.hypot(u1 - u0, v1 - v0), n = Math.max(1, Math.round(flat / 0.155)), lift = (o: P, h: number) => [o[0], o[1] + h, o[2]], along = [q[0] - p[0], 0, q[2] - p[2]], across = [-along[2], 0, along[0]];
    board(lift(p, high), lift(q, high), across, 0.13, 0.045); for (const h of [high - 0.09, -0.02]) board(lift(p, h), lift(q, h), UP, 0.1, 0.045, grey);
    for (let k = 0; k <= n; k++) { const o = mix(p, q, k / n), post = k === 0 || k === n; board(lift(o, post ? -0.2 : -0.09), lift(o, high - 0.02), along, post ? 0.09 : 0.05, post ? 0.09 : 0.032, post ? grey : shade(k * 7)); }
  };
  const R = REST, D = LOWER, E = UPPER, in0 = D.mid + D.half + 0.03, out0 = D.mid - D.half - 0.03;
  for (const v of [in0, out0]) rail(D.from, v, D.h0, D.to, v, D.h1); for (const u of [E.mid - E.half - 0.01, E.mid + E.half + 0.03]) rail(u, E.from, E.h0, u, E.to, E.h1);
  rail(R.u0, R.v0, D.h1, R.u1, R.v0, D.h1); rail(R.u1, R.v0, D.h1, R.u1, R.v1, D.h1); rail(R.u0, in0, D.h1, R.u0, R.v1, D.h1, 1.0);
  rail(TOP.u1, TOP.v0, H, TOP.u1, TOP.v1, H, RAIL - 0.05); rail(TOP.u1, TOP.v1, H, TOP.u0 + 0.1, TOP.v1, H, RAIL - 0.05);
  // Open steps between two strings.
  for (const [s, across] of [[D, true], [E, false]] as const) {
    const n = Math.round((s.h1 - s.h0) / 0.19), q = (o: number, w: number, h: number) => (across ? at(o, w, h) : at(w, o, h));
    for (const o of [-1, 1]) { const w = s.mid + o * (s.half - 0.02), run = (s.h1 - s.h0) / (s.to - s.from), foot = across ? Math.min(0, ground(s.from, w)) - 0.15 : 0, u0 = across ? s.from + foot / run : s.from; board(q(u0, w, s.h0 + foot - 0.1), q(s.to, w, s.h1 - 0.1), UP, 0.24, 0.06, grey); }
    for (let k = across ? 0 : 1; k < n; k++) { const f = k / n, o = s.from + (s.to - s.from) * f, h = s.h0 + (s.h1 - s.h0) * f; board(q(o, s.mid - s.half + 0.03, h - 0.025), q(o, s.mid + s.half - 0.03, h - 0.025), across ? U : V, 0.25, 0.05, shade(k + 400)); }
  }
  // Slanting props under the landing at the corner.
  for (const [u, v, u1, v1] of [[R.u1 - 0.1, R.v0 + 0.1, R.u1 + 0.15, R.v0 - 0.15], [R.u1 - 0.1, R.v1 - 0.15, R.u1 + 0.2, R.v1 - 0.1], [R.u0 + 0.05, R.v0 + 0.1, R.u0, R.v0 - 0.15]]) log(at(u1, v1, ground(u1, v1) - 0.4), at(u, v, D.h1 - 0.2), 0.085);
  log(L(1, 2.2, 0.02), at(TOP.u1 - 0.12, TOP.v1 - 0.12, H - 0.2), 0.07);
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
