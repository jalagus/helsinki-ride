// The campus: Aalto's red brick and copper, and the houses of others round them, on the masses the city has measured (`measured.ts`). Storeys, ribbons of windows and colours were read from
// the facade pictures of Espoo's city model and from photographs named beside the sights in `areas/otaniemi.ts`.
import type { Mesher } from '../buildings';
import type { Building } from '../data';
import type { Part } from '../keilaniemi/measured';
import { entrances, frontsOf, nameOf, stretches, window } from '../entrances';
import { type Dress, dressed } from '../keilaniemi/offices';
import { strut } from '../keilaniemi/parts';
import { metroBlade, metroDoor } from '../metro';
import { near } from '../north/masses';
import { beam, C, cap, clockwise, FLAT, METAL, type P2, pane, side, sidesOf } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import type { Terrain } from '../terrain';
import { dipoli, roofs } from './dipoli';
import { chapelYard, lacking, manor, otahalli, servin } from './houses';
import { MEASURED } from './measured';
import { raised } from './raised';

/** The brick of the campus: the texture and the sun make it redder than the hex says, so it is given browner than it looks. */
export const burnt = (c: string) => { const q = C(c), h = { h: 0, s: 0, l: 0 }; q.getHSL(h); return `#${q.setHSL(h.h + 0.012, h.s * 0.62, h.l * 1.02).getHexString()}`; };
const COPPER = '#a5b8ac', RED = burnt('#7d4635');
/** Aalto's university: dark red brick, ribbons of windows with dark frames at every storey, edges and roofs of copper that has gone green. */
const aalto: Dress = { rooms: 'office', wall: RED, tex: TEXTURE.brick, glass: '#56666b', floor: 3.45, sill: 1.05, head: 0.8, bay: 1.35, rim: COPPER, roof: '#8d887f', slope: 'metal', sloped: COPPER };
const plain = (wall: string, more: Partial<Dress> = {}): Dress => ({ rooms: 'office', wall: more.tex == null || more.tex === TEXTURE.brick ? burnt(wall) : wall, tex: TEXTURE.brick, glass: '#53646b', floor: 3.5, sill: 1.05, head: 0.75, bay: 1.4, rim: '#8d8f8c', roof: '#76736c', slope: 'metal', sloped: '#858985', ...more });
const pale = (wall: string, more: Partial<Dress> = {}): Dress => plain(wall, { tex: TEXTURE.concrete, ...more });

/** Upright bands of the wall's own brick before its windows, on every wall that has any: metres apart, how far out, how broad. */
const PIERS: Record<string, [number, number, number]> = { 'Geologian tutkimuskeskus': [2.95, 0.02, 1.5], 'Jämeräntaival 1': [2.95, 0.02, 1.55], 'Jämeräntaival 3': [2.95, 0.02, 1.55], 'Tietotekniikan talo': [1.65, 0.03, 0.95], Kide: [2.55, 0.06, 0.62] };
const piers = (name: string, [gap, out, wide]: [number, number, number]) => (m: Mesher, t: Terrain) => {
  const c = C(DRESS[name].wall);
  for (const p of MEASURED[name]) for (const [x0, z0, a, x1, z1, b, on] of p.w) {
    const len = Math.hypot(x1 - x0, z1 - z0), top = Math.min(a, b), mid: P2 = [(x0 + x1) / 2, (z0 + z1) / 2], y0 = on ?? Math.min(t.ground(x0, z0), t.ground(x1, z1)) - 0.5; if (len < 3 || top - y0 < 2.4 || pick(name, on == null ? [x0, z0, a, x1, z1, b] : [x0, z0, a, x1, z1, b, on]) >= 0) continue;
    const s = side([x0, z0], [x1, z1], [mid[0] - (z1 - z0) / len, mid[1] + (x1 - x0) / len]), n = Math.max(1, Math.round(s.len / gap));
    for (let k = 0; k <= n; k++) { const u = Math.max(wide / 2, Math.min(s.len - wide / 2, (s.len * k) / n)); beam(m, s, u - wide / 2, u + wide / 2, -0.12, out, y0, top, c, [STYLE.plain, TEXTURE.brick, 0.3]); }
  }
};

export const DRESS: Record<string, Dress> = {
  Kandidaattikeskus: aalto,
  'Harald Herlin -oppimiskeskus': { ...aalto, floor: 3.6, sill: 1.3, head: 0.9 },
  'Väre ja A Bloc': { wall: burnt('#8b4634'), tex: TEXTURE.brick, glass: '#4f6067', blind: true, rim: '#6d4a3e', roof: '#c9c8c2', slope: 'metal', sloped: '#c4c5c1', more: vare },
  // Dipoli's walls are in `dipoli.ts`; this is for the high windows and edges on its roofs.
  Dipoli: { wall: '#2c3130', tex: TEXTURE.metal, glass: '#5b6b6c', blind: true, rim: '#4a5551', up: 0.3, roof: '#7b7e7c', slope: 'metal', sloped: '#7f8482' },
  Otahalli: { wall: '#cfcdc5', tex: TEXTURE.render, glass: '#6f7c7e', blind: true, rim: '#a7a9a5', roof: '#8b8d89', slope: 'metal', sloped: '#8b8d89', more: otahalli },
  'Tietotekniikan talo': plain('#a3614a', { floor: 3.95, sill: 0.45, head: 0.8 }), 'TUAS-talo': plain('#a86c52', { floor: 3.9, sill: 1.35, head: 1.15 }),
  MIKES: plain('#8a5642', { blind: true }), Paikkatietokeskus: plain('#8e5641', { floor: 3.5, sill: 1.1, head: 0.8 }), Viima: plain('#94705f', { floor: 4.3, sill: 0.7, head: 1.2 }),
  Ydinturvallisuustalo: plain('#8b5039', { floor: 4.0, sill: 1.1, head: 1.0, bay: 1.7 }),
  'Tietotien pysäköintitalo': { ...plain('#c4c1b8', {}), tex: TEXTURE.concrete, blind: true, roof: '#a9a69e', rim: '#8f8d87', more: carPark },
  Kide: plain('#8f4c38', { floor: 4.1, sill: 0.45, head: 0.55, bay: 2.5 }), Marsio: plain('#94503b', { floor: 11.6, sill: 0.35, head: 1.3, bay: 1.05, more: marsio }),
  Nanotalo: plain('#8d4d39', { sill: 1.5, head: 0.5 }), Micronova: plain('#96543d', { floor: 3.8 }), Tietokylä: plain('#8d5540', { floor: 3.55, sill: 1.15, head: 0.85, bay: 1.15, posts: [7.2, 0.35, 0.6, '#7a3b2a'] }),
  'Kemian tekniikka': { ...aalto, sloped: '#8b8f8b', rim: '#8b9a92' }, Materiaalitekniikka: { ...aalto, sloped: '#8b8f8b', rim: '#8b9a92' }, Puunjalostustekniikka: { ...aalto, sloped: '#8b8f8b', rim: '#8b9a92' },
  Rakennustekniikka: aalto, 'Konetekniikka 1': aalto, 'Konetekniikan talo': aalto,
  'Geologian tutkimuskeskus': plain('#8f5542', { floor: 2.98, sill: 1.0, head: 0.6 }), 'VTT Tietotie 3': plain('#90553f'), 'VTT Tietotie 4': plain('#90553f'), 'VTT Maarintie': plain('#925640', { floor: 3.5, sill: 1.1, head: 0.9 }),
  'Tekniikantie 1': plain('#8d4a36', { floor: 3.25, sill: 1.15, head: 0.8, bay: 1.3, rim: '#6f7577', roof: '#b9b8b2' }), 'Radisson Otaniemi': { wall: '#c3c5be', tex: TEXTURE.metal, glass: '#3f4b50', floor: 3.1, sill: 0.85, head: 0.55, bay: 1.7, posts: [3.15, 0.03, 1.45, '#c3c5be'], foot: [3.3, '#5a5d5b', '#5b6c72'], rim: '#b9bbb5', roof: '#7f807d', slope: 'metal', sloped: '#8f918e' }, 'A Blanc': pale('#d9d8d2', { floor: 3.9, sill: 0.7, head: 0.9, sloped: '#b4c2b7', rim: '#c9cdc6' }), 'Open Innovation House': plain('#90543f', { floor: 3.85, sill: 1.35, head: 0.9, foot: [4.6, '#3d4144', '#5b6b71'], rim: '#6f7577' }),
  'Jämeräntaival 1': plain('#9a553e', { floor: 2.9, sill: 0.9, head: 0.6, bay: 1.5 }), 'Jämeräntaival 3': plain('#9a553e', { floor: 2.9, sill: 0.9, head: 0.6, bay: 1.5 }),
  // The students' hall: low walls of brick, and glass towards the wood under one leaning roof.
  'Servin mökki': plain('#9a5f48', { blind: true, sloped: '#7d7f7d', rim: '#4a4a47', more: servin }),
  'Otaniemen kappeli': { wall: burnt('#8f4a35'), tex: TEXTURE.brick, glass: '#5a6a6e', blind: true, rim: '#d5d6d2', slope: 'metal', sloped: '#cfd1cd', more: chapel },
  'Hagalundin kartano': { wall: '#6b2a24', tex: TEXTURE.wood, glass: '#56646a', slope: 'metal', sloped: '#b7b8b3' }, // drawn by `manor`
};

/** The chapel in the wood: a high window over the porch lets the light in from the south behind the people, and the whole wall behind the altar is glass towards the trees, where the white cross stands. */
function chapel(m: Mesher, t: Terrain) {
  chapelYard(m, t);
  const hall: P2 = [571, -885], south = side([561.75, -881.31], [576.88, -876.62], hall), altar = side([565.95, -893.27], [577.23, -889.83], hall), wood = C('#8a6a48'), f = near(m), g = t.ground(571, -893);
  pane(m, south, 0.5, south.len - 0.5, 23.1, 29.2, 0.06, C('#6a7f86'), [STYLE.glazed, 3, 0.4], 1.25, 3.1);
  for (let u = 0.5; u < south.len; u += (south.len - 1) / 12) beam(f, south, u - 0.05, u + 0.05, 0.04, 0.2, 23.1, 29.2, wood, FLAT);
  pane(m, altar, 0.3, altar.len - 0.3, g + 0.3, 23, 0.06, C('#7d9298'), [STYLE.glazed, 3, 0.5], 2.8, 9);
  for (let k = 0; k <= 4; k++) { const u = 0.3 + ((altar.len - 0.6) * k) / 4; beam(f, altar, u - 0.06, u + 0.06, 0.04, 0.18, g + 0.2, 23.1, wood, FLAT); }
  // The trusses of the roof show at its high end.
  for (let k = 0; k <= 5; k++) { const u = (south.len * k) / 5, a = south.at(u, 0.3, 29.45), b = south.at(u, -0.3, 29.5); strut(f, a, b, 0.07, wood, FLAT); }
  const x = 568.2, z = -905.5, y = t.ground(x, z), white = C('#eceae2'); // the cross
  beam(m, side([x - 0.09, z], [x + 0.09, z], [x, z - 1]), 0, 0.18, -0.09, 0.09, y - 0.4, y + 5.2, white, METAL); beam(m, side([x - 1.1, z], [x + 1.1, z], [x, z - 1]), 0, 2.2, -0.09, 0.09, y + 3.6, y + 3.78, white, METAL);
}

/** Väre: every front has two halves, a grid of upright brick fins and a skin of milky glass. Towards the east the bricks are above, towards the north and the south the glass is; the wide ends take turns. */
function vare(m: Mesher, t: Terrain) {
  const f = near(m), brick = C(burnt('#8b4634')), frame = C('#9da7a7'), B = [STYLE.plain, TEXTURE.brick, 0.4], F = 4.05;
  for (const p of MEASURED['Väre ja A Bloc']) for (const w of p.w) {
    if (!fronted(w, t)) continue;
    const [x0, z0, a, x1, z1, c, on] = w, len = Math.hypot(x1 - x0, z1 - z0), top = Math.min(a, c), out: P2 = [(z1 - z0) / len, (x0 - x1) / len], mid: P2 = [(x0 + x1) / 2, (z0 + z1) / 2], s = side([x0, z0], [x1, z1], [mid[0] - out[0], mid[1] - out[1]]);
    const foot = footOf(w, t), y0 = foot + 0.15, end = top - 0.35, seed = Math.abs(Math.sin(mid[0] * 3.1 + mid[1])), glassUp = Math.abs(out[1]) > 0.72 || (out[0] < 0 && mid[0] > -150), low = Math.min(end - 0.5, y0 + F * Math.max(1, Math.round(((end - y0) * 0.45) / F)));
    // What leans above the lower corner, and the foot in the ground.
    if (Math.abs(a - c) > 0.05) { const [ha, hb] = Math.hypot(s.at(0, 0, 0)[0] - x0, s.at(0, 0, 0)[2] - z0) > 0.01 ? [c, a] : [a, c]; m.quad([s.at(0, 0, top), s.at(0, 0, ha), s.at(s.len, 0, hb), s.at(s.len, 0, top)], [-s.dz, 0, s.dx], brick, [[0, 0, 0, 3], [0, ha - top, 0, 3], [s.len, hb - top, 0, 3], [s.len, 0, 0, 3]], B); }
    pane(m, s, 0, s.len, foot - (on == null ? 1.5 : 0.6), y0, 0, C('#5f625f'), [STYLE.plain, TEXTURE.concrete, 0.4]); beam(m, s, 0, s.len, -0.3, 0.12, end, top + 0.05, C('#5b4238'), METAL);
    const [b0, b1, g0, g1] = on != null ? (glassUp ? [0, 0, y0, end] : [y0, end, 0, 0]) : glassUp ? [y0, low, low, end] : [low, end, y0, low];
    const storeys = Math.max(0, ...[[b0, b1], [g0, g1]].map(([a, e]) => (e > a ? Math.round((a - y0) / F) + Math.max(1, Math.round((e - a) / F)) - 1 : 0)));
    if (g1 > g0) {
      const n = Math.max(1, Math.round((g1 - g0) / F)), h = (g1 - g0) / n; pane(m, s, 0, s.len, g0, g1, 0, C('#a9b4b3'), [STYLE.plain, TEXTURE.metal, 0.3]);
      for (let k = 0; k < n; k++) { const level = Math.round((g0 + h * k - y0) / F), at = g0 + h * k; for (const q of on == null ? stretches(s, t.venues, level, level ? 'office' : 'lobby', level === storeys) : [{ u0: 0, u1: s.len, room: 'office' as const, tint: '#7d8a90' }]) { window(m, s, q, at + (level ? 0.55 : 0.2), at + h - 0.45, 0.06, at, h, (seed + k * 0.17 + q.u0 * 0.07) % 1); nameOf(m, s, q, at + h - 0.44, 0.1, 0.46, C(q.tint).multiplyScalar(0.35)); } beam(m, s, 0, s.len, 0, 0.09, g0 + h * k - 0.05, g0 + h * k + 0.08, frame, METAL); }
      for (let u = 0; u < s.len + 0.01; u += s.len / Math.max(1, Math.round(s.len / 1.35))) beam(f, s, Math.max(0, u - 0.03), Math.min(s.len, u + 0.03), 0, 0.13, g0, g1, frame, METAL);
    }
    if (b1 > b0) {
      const n = Math.max(1, Math.round((b1 - b0) / F)), h = (b1 - b0) / n, wide = Math.max(1, Math.round((s.len - 0.36) / 1.18)), gap = (s.len - 0.36) / wide;
      for (let k = 0; k < n; k++) {
        const y = b0 + h * k, y1 = y + h, closed = !glassUp && on == null && n > 1 && k === n - 1; // the top storey has its machines behind closed brick
        if (closed) pane(m, s, 0, s.len, y, y1, 0, brick, B); else { const level = Math.round((y - y0) / F); for (const q of on == null ? stretches(s, t.venues, level, level ? 'office' : 'lobby', level === storeys) : [{ u0: 0, u1: s.len, room: 'office' as const, tint: '#7d8a90' }]) { window(m, s, q, y, y1, 0, y, h, (seed + k * 0.21 + q.u0 * 0.07) % 1); nameOf(m, s, q, y1 - 0.62, 0.47, 0.36); } }
        for (let i = 0; i <= wide; i++) beam(m, s, 0.02 + gap * i, 0.34 + gap * i, 0, closed ? 0.2 : 0.42, y, y1, brick, B); beam(m, s, 0, s.len, 0, 0.46, y1 - 0.24, y1 + 0.06, brick, B);
      }
    }
  }
}

/** The car park by Tietotie: its open roof with marked bays, reached by a ramp that winds round the stair tower at its north end (city's photo). */
function carPark(m: Mesher, t: Terrain) {
  const f = near(m), Y = 11.63, white = C('#d9d8d1'), cast = C('#a9a59b'), CAST = [STYLE.plain, TEXTURE.concrete, 0.4], a: P2 = [0.317, 0.948], e: P2 = [0.948, -0.317];
  const at = (u: number, v: number): P2 => [-587.1 - a[0] * v + e[0] * u, -247.78 - a[1] * v + e[1] * u];
  const bays = (u0: number, u1: number, v0: number, v1: number) => { for (let v = v0; v <= v1; v += 2.5) cap(f, clockwise([at(u0, v - 0.05), at(u1, v - 0.05), at(u1, v + 0.05), at(u0, v + 0.05)]), Y + 0.03, white); };
  bays(0.6, 5.2, 2, 37); bays(12.5, 22.5, 4, 36.5); bays(29.6, 34.2, 4, 41.5);
  const c: P2 = [-585.2, -296.2], IN = 6.7, OUT = 10.6, N = 60, on = (r: number, k: number): P2 => { const h = -0.47 - (3.04 * k) / N; return [c[0] + r * Math.cos(h), c[1] + r * Math.sin(h)]; };
  const low = t.ground(...on(8.6, 0)), y = (k: number) => low + 0.05 + (Y + 0.1 - low) * Math.min(1, Math.max(0, k / N));
  for (let k = 0; k < N; k++) {
    const p = [on(IN, k), on(OUT, k), on(OUT, k + 1), on(IN, k + 1)], h = [y(k), y(k), y(k + 1), y(k + 1)], v = p.map(([x, z], i) => [x, h[i], z] as [number, number, number]);
    m.quad([v[3], v[2], v[1], v[0]], [0, 1, 0], C('#8f8b83'), [[0, 0, 0, 3], [3.9, 0, 0, 3], [3.9, 1, 0, 3], [0, 1, 0, 3]], CAST);
    for (const [i, j, away] of [[1, 2, IN], [0, 3, OUT]]) { const s = side(p[i], p[j], on(away, k + 0.5)); beam(m, s, 0, s.len, -0.2, 0, Math.min(t.ground(...p[i]), t.ground(...p[j])) - 0.4, y(k + 1) + 0.95, cast, CAST); }
  }
}

/** The eastern way down to the metro, in the front of the hall at the end of A Bloc that faces the small square. Its place is mapped; no photograph of its outside was found, so the doors are those of the line. */
function eastEntrance(m: Mesher, t: Terrain) {
  const s = side([-97.89, -356.44], [-80.76, -338.24], [-80, -355]), u = s.len / 2, p = s.at(u, 1.5, 0);
  metroDoor(m, s, u, 7, t.ground(p[0], p[2]), 'AALTO  LIOPISTO'); lacking(near(m), s, u - 3, 0.3, t.ground(p[0], p[2]) + 2.94, 0.23); metroBlade(m, s, u + 5.5, t.ground(p[0], p[2]) + 5);
}

/** Marsio's top storey: black slats all round. */
function marsio(m: Mesher, t: Terrain) {
  const f = near(m), black = C('#33332f');
  for (const p of MEASURED.Marsio) for (const [x0, z0, a, x1, z1, c, on] of p.w) {
    const len = Math.hypot(x1 - x0, z1 - z0), top = Math.min(a, c); if (len < 1 || top < 19) continue; const mid: P2 = [(x0 + x1) / 2, (z0 + z1) / 2], s = side([x0, z0], [x1, z1], [mid[0] - (z1 - z0) / len, mid[1] + (x1 - x0) / len]), y0 = Math.max(on ?? 0, t.ground(...mid) + 11.6);
    if (top - y0 < 0.6) continue; pane(m, s, 0, s.len, y0, top + 0.1, 0.2, black, METAL); for (let u = 0.3; u < s.len; u += 0.6) beam(f, s, u - 0.06, u + 0.06, 0.18, 0.38, y0, top + 0.1, C('#4b4840'), METAL);
  }
}

/** Walls of a building that are made otherwise than the rest: chosen by the middle of the wall and the way it faces, and what is different. Read from the facade pictures. */
const SQUARE: Partial<Dress> = { wall: '#dcdad3', tex: TEXTURE.render, floor: 3.7, sill: 1.15, head: 1.0, bay: 1.2, posts: [2.4, 0.02, 1.0, '#dcdad3'] };
const GROUPS: Record<string, [(x: number, z: number, nx: number, nz: number, len: number, on?: number) => boolean, Partial<Dress>][]> = {
  // Lecture halls in ribbed sheet beside the brick, and an end of glass.
  'Tietotekniikan talo': [[(x, z) => (z > -588 && x > -292) || z < -650 || (x > -270 && x < -252 && z > -606 && z < -590), { wall: '#828b8c', tex: TEXTURE.metal, blind: true }], [(x, z, nx) => nx < -0.8 && x < -350 && z < -622, { wall: '#3f4648', tex: TEXTURE.metal, sill: 0.3, head: 0.3, bay: 1.2 }], [(_x, _z, nx, _nz, len) => Math.abs(nx) > 0.7 && len > 5 && len < 14, { blind: true }]],
  // Brick without windows, but for two rows at the east end; between the wings grilles that shade the glass.
  'TUAS-talo': [[(x, _z, _nx, nz, len) => x < -432 && Math.abs(nz) > 0.7 && len > 9 && len < 12, { wall: '#b4babb', tex: TEXTURE.metal, floor: 1.1, sill: 0.45, head: 0.1, bay: 1.1, blade: [0.3, '#c3c8c8'] }], [(x, z, nx) => !(nx > 0.7 && x > -390 && z < -630), { blind: true }]],
  // Laboratories shut in brick, with one dark band towards the street and a narrower one round the corner.
  MIKES: [[(x, _z, nx, _nz, len) => nx < -0.7 && x < -90 && len > 30, { blind: false, floor: 9.9, sill: 5.2, head: 1.4, bay: 1.3 }], [(_x, z, _nx, nz, len) => nz < -0.7 && z < 100 && len > 25, { blind: false, floor: 10, sill: 4.4, head: 3.9, bay: 1.3 }]],
  Viima: [[(x, z, nx) => nx < -0.7 && x > -141 && z < -742, { blind: true }]],
  // Offices behind upright slats of baked clay over a dark ground floor; the laboratories beside them are shut.
  Ydinturvallisuustalo: [[(x, _z, nx, nz) => x < 113 && nx < 0.7 && (nx < -0.7 || Math.abs(nz) > 0.7), { floor: 4.7, sill: 0.35, head: 0.4, bay: 1.0, posts: [0.95, 0.4, 0.22, '#885a47'], foot: [5.2, '#3f4243', '#4a575b'] }], [(x) => x > 124, { blind: true }]],
  'Tietotien pysäköintitalo': [[(x, z, nx) => nx < -0.7 || z > -262 && x > -558 || z < -297 && x > -570, { wall: '#94523c', tex: TEXTURE.brick }]],
  Nanotalo: [[(x, z) => x < -152 && x > -190 && z < -580 && z > -618, { blind: true }]],
  // The clean rooms behind green glass, blank gables, and the offices with white screens towards the sun.
  Micronova: [[(x, z, nx, nz, _len, on) => on != null && x < -570 && ((nz < -0.7 && z < -370 && z > -385) || (nx < -0.7 && z < -385)), { wall: '#3a4a44', tex: TEXTURE.metal, glass: '#3d5a50', floor: 3.6, sill: 0.12, head: 0.1, bay: 1.2 }], [(x, z, nx, nz) => (z < -400 && x < -530) || (nx < -0.7 && x < -570) || (nz < -0.7 && x < -570) || (nx > 0.7 && x < -530), { blind: true }], [(x, _z, nx, nz) => x > -570 && (nx > 0.7 || nz > 0.7), { wall: '#dddeda', tex: TEXTURE.metal, floor: 3.95, sill: 2.6, head: 0.25, bay: 1.3 }]],
  'Tekniikantie 1': [
    [(x, z) => x > -216 && x < -166 && z < 48, { wall: '#c9cbc8', tex: TEXTURE.metal, blind: true }],
    [(x, z, nx, nz) => z < 82 && (nz < -0.5 || nx < -0.5) && x < -216, { floor: 7.4, sill: 5.2, head: 0.9 }], // the hall: one row of windows high up
    [(x, z) => (x > -202 && x < -140 && z > 48 && z < 116) || x > -160, SQUARE]],
  // Closed halls among the ribbons: an auditorium, workshops with a row of glass doors at the foot, gables.
  'Otakaari 5': [[(_x, z, _nx, nz) => nz < -0.7 && z < -930, { blind: true, posts: [4.6, 0.3, 0.5, '#8f8b82'] }]],
  Rakennustekniikka: [[(x, z) => x > 256 && z < -650, { blind: true }]],
  'Konetekniikka 1': [[(x, z, nx, nz) => (nx < -0.7 && x < -92) || (nz > 0.7 && x < -68), { floor: 8, sill: 0.35, head: 4.6, bay: 1.3, posts: [4.4, 0.4, 0.45, '#8f8b82'] }], [(x, _z, nx) => nx > 0.7 && x < -70, { blind: true }]],
  'Kemian tekniikka': [[(x, _z, _nx, nz) => nz > 0.7 && x < -188, { floor: 14, sill: 0.4, head: 9.6, bay: 1.5 }], [(x, _z, nx) => nx < -0.7 && x < -212, { blind: true }]],
  Tietokylä: [[(_x, _z, _nx, _nz, len) => len > 8 && len < 14, { blind: true, posts: undefined }], [(x, z, _nx, nz) => nz > 0.7 && x < -470 && z > -246, { posts: undefined, blade: [0.7, '#d9d9d4'] }]],
  'Harald Herlin -oppimiskeskus': [[(x, z, nx, _nz, len) => nx < -0.7 && len > 13 && (x < 20 && z > -380 || x < 45 && z > -355), { blind: true }]],
  // The long side towards the street: the copper of the roof comes down over the shop windows.
  'A Blanc': [[(_x, _z, nx, _nz, len) => nx < -0.7 && len > 10, { wall: '#a8bbae', tex: TEXTURE.metal, floor: 6, sill: 0.35, head: 3.1, bay: 1.8 }]],
  'VTT Maarintie': [[(_x, _z, _nx, nz) => nz < 0.7, { blind: true, posts: [5, 0.02, 0.08, '#5d3a2d'] }]], // brick with joints; windows only towards the south
  'VTT Tietotie 4': [[(_x, z, _nx, nz) => nz < -0.7 && z < -398, { blind: true }]],
  Otahalli: [[(x, z) => x > 455 && x < 483.5 && z < -340, { blind: false, floor: 3.4, sill: 1.2, head: 0.85, bay: 1.0, posts: [3.2, 0.02, 0.5, '#cfcdc5'] }]],
};

/** Which of these a wall of a building belongs to, -1 for none. */
function pick(n: string, w: number[]) { const l = Math.hypot(w[3] - w[0], w[4] - w[1]) || 1; return (GROUPS[n] ?? []).findIndex(([f]) => f((w[0] + w[3]) / 2, (w[1] + w[4]) / 2, (w[4] - w[1]) / l, (w[0] - w[3]) / l, l, w[6])); }

/** Houses whose wings end in walls of nothing but brick, as Aalto drew them. */
const ENDS = new Set(['Paikkatietokeskus', 'Kandidaattikeskus', 'Harald Herlin -oppimiskeskus', 'Rakennustekniikka', 'Konetekniikka 1', 'Konetekniikan talo', 'Kemian tekniikka', 'Materiaalitekniikka', 'Puunjalostustekniikka', 'Geologian tutkimuskeskus', 'Jämeräntaival 1', 'Jämeräntaival 3', 'Tietotekniikan talo']);

export function campus(m: Mesher, b: Building, t: Terrain) {
  const n = b.n!, own = DRESS[n], d: Dress = { ...own, ...(PIERS[n] ? { more: piers(n, PIERS[n]) } : {}), doors: true };
  // Two houses may share a name: each draws only what stands on its own ground.
  const all = n !== 'VTT Tietotie 4' ? raised(m, t, n, MEASURED[n]) : MEASURED[n].filter((p) => { const r = p.r[0], c = r.reduce((a, q) => [a[0] + q[0] / r.length, a[1] + q[1] / r.length], [0, 0]); return hugs(b.p, c[0], c[1]); });
  // Its doors are placed on all its walls together. Dipoli and the manor have their own; Väre's stand out as far as its fins.
  if (n !== 'Hagalundin kartano' && n !== 'Dipoli') entrances(m, t, frontsOf(all, n === 'Väre ja A Bloc' ? 0.47 : PIERS[n] ? 0.08 : 0.02), own.rim === COPPER ? '#4a3527' : undefined);
  // Walls of another make are dressed by themselves; the rest, the roofs and what is added by hand go with the building's own dress.
  const bare = (p: Part, w: Part['w']): Part => ({ ...p, r: [[p.r[0][0], p.r[0][0], p.r[0][0]]], w });
  (GROUPS[n] ?? []).forEach(([, other], k) => { const own = all.map((p) => bare(p, p.w.filter((w) => pick(n, w) === k))); if (own.some((p) => p.w.length)) dressed(m, t, own, { ...d, ...other, more: undefined }); });
  const parts = all.map((p) => ({ ...p, w: p.w.filter((w) => pick(n, w) < 0) }));
  // Väre's fronts are drawn whole by `vare`; only its low edges are plain wall.
  if (n === 'Väre ja A Bloc') { eastEntrance(m, t); return dressed(m, t, parts.map((p) => ({ ...p, w: p.w.filter((w) => !fronted(w, t)) })), d, n); }
  if (n === 'Hagalundin kartano') return manor(m, b, t);
  if (n === 'Dipoli') { dressed(m, t, roofs(b, parts), d, n); dipoli(m, b, t, parts); entrances(m, t, sidesOf(b.p).map((s) => ({ s, top: 100, out: 0.02 })), '#5a3a26'); return; }
  if (!ENDS.has(n)) return dressed(m, t, parts, d, n);
  // A straight run of wall 5 to 15 m long between two corners is such an end; the many short pieces of a curve are not.
  const turn = (a: number[], q: number[]) => Math.abs(Math.atan2((a[3] - a[0]) * (q[4] - q[1]) - (a[4] - a[1]) * (q[3] - q[0]), (a[3] - a[0]) * (q[3] - q[0]) + (a[4] - a[1]) * (q[4] - q[1])));
  const meet = (a: number[], q: number[]) => [[0, 0], [0, 3], [3, 0], [3, 3]].some(([i, j]) => Math.hypot(a[i] - q[j], a[i + 1] - q[j + 1]) < 0.05);
  const shut = parts.map((p) => p.w.map((w) => { const l = Math.hypot(w[3] - w[0], w[4] - w[1]); if (l < 5 || l > 15) return false; return !p.w.some((q) => { if (q === w || !meet(w, q)) return false; const a = turn(w, q); return Math.min(a, Math.PI - a) < 0.6; }); }));
  dressed(m, t, parts.map((p, i) => ({ ...p, w: p.w.filter((_, k) => !shut[i][k]) })), d, n);
  if (shut.some((s) => s.includes(true))) dressed(m, t, parts.map((p, i) => ({ ...p, r: [[]], w: p.w.filter((_, k) => shut[i][k]) })), { ...d, blind: true, more: undefined });
}
/** Is a point inside an outline, or within 2 m of its middle's reach? */
function hugs(ring: [number, number][], x: number, z: number) { let on = false; ring.forEach(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) on = !on; }); return on; }
/** Where a wall of Väre begins, and whether it is high and long enough for fins and glass. */
const footOf = ([x0, z0, , x1, z1, , on]: number[], t: Terrain) => { const l = Math.hypot(x1 - x0, z1 - z0) || 1, o = [(z1 - z0) / l, (x0 - x1) / l]; return on ?? Math.min(t.ground(x0 + o[0], z0 + o[1]), t.ground(x1 + o[0], z1 + o[1])); };
const fronted = (w: number[], t: Terrain) => Math.hypot(w[3] - w[0], w[4] - w[1]) >= 3 && Math.min(w[2], w[5]) - footOf(w, t) >= 3.05;
