// Pieces for modern houses with flat roofs: brick boxes with windows given by where they are, roofs with courts in them, and the edge round a roof.
import * as THREE from 'three';
import { box, type Mesher } from '../buildings';
import { front, type Look, type Plan, type Win } from '../kit';
import { beam, C, clockwise, FLAT, grow, ledge, METAL, type P2, type Side, side, sidesOf } from '../shapes';
import { STYLE } from '../styles';

/** Everything small, drawn near by only. */
export const near = (m: Mesher) => m.fine ?? m;
/** The wall nearest to a point of the map, and how far along it the point is. */
export function wallAt(sides: Side[], x: number, z: number): [number, number] {
  let best = 0, gap = Infinity, along = 0;
  sides.forEach((s, i) => { const [ax, , az] = s.at(0, 0, 0), u = (x - ax) * s.dx + (z - az) * s.dz, o = Math.abs((x - ax) * s.dz - (z - az) * s.dx) + Math.max(0, -u, u - s.len) * 3; if (o < gap) { gap = o; best = i; along = u; } });
  return [best, along];
}
/** The outward direction of a wall on the map. */
export const facing = (s: Side): P2 => [-s.dz, s.dx];

/** A flat roof with openings in it. */
export function roofOver(m: Mesher, ring: P2[], y: number, holes: P2[][] = [], c = C('#4b4a48')) {
  const v = (r: P2[]) => r.map(([x, z]) => new THREE.Vector2(x, z)), all = [ring, ...holes].flat();
  for (const t of THREE.ShapeUtils.triangulateShape(v(ring), holes.map(v))) m.face(t.map((i) => [all[i][0], y, all[i][1]]), c, [STYLE.roof, 0, 0.2]);
}

/** Thin joints between panels: upright ones about `wide` metres apart, level ones at the heights given. */
export function joints(m: Mesher, s: Side, y0: number, y1: number, wide: number, levels: number[], c: THREE.Color) {
  const f = near(m), n = wide ? Math.max(1, Math.round(s.len / wide)) : 0;
  for (let k = 1; k < n; k++) beam(f, s, (s.len * k) / n - 0.012, (s.len * k) / n + 0.012, -0.02, 0.004, y0, y1, c, FLAT);
  for (const y of levels) if (y > y0 && y < y1) beam(f, s, 0, s.len, -0.02, 0.004, y - 0.012, y + 0.012, c, FLAT);
}

/** An opening: x and z near the wall it belongs to, then width, bottom, top, panes across and up. */
export type Opening = [number, number, number, number, number, number?, number?];
export interface Mass { look: Look; edge?: THREE.Color; /** Upstand of the edge above the roof. */ rim?: number; windows?: Opening[]; doors?: Opening[]; holes?: P2[][]; roof?: THREE.Color; joint?: [number, number, THREE.Color] }
/** A box on any outline with a flat roof, a metal edge and framed openings. */
export function mass(m: Mesher, ring: P2[], y0: number, y1: number, o: Mass) {
  const r = clockwise(ring), sides = sidesOf(r), sort = (list: Opening[] = []) => { const by: Win[][] = sides.map(() => []); for (const [x, z, ...rest] of list) { const [i, u] = wallAt(sides, x, z); by[i].push([u, ...rest] as Win); } return by; }, w = sort(o.windows), d = sort(o.doors);
  sides.forEach((s, i) => {
    if (s.len < 0.05) return;
    front(m, s, y0, y1, w[i], o.look, d[i]);
    if (o.joint && s.len > 2) { const [wide, high, c] = o.joint, clear = !w[i].length && !d[i].length; joints(m, s, y0, y1, clear ? wide : 0, clear ? Array.from({ length: Math.ceil((y1 - y0) / high) }, (_, k) => y1 - (k + 1) * high) : [], c); }
  });
  roofOver(m, r, y1 - (o.rim ?? 0.12), o.holes, o.roof);
  for (const h of o.holes ?? []) { const c = clockwise(h), mid = c.reduce(([a, b], [x, z]) => [a + x / c.length, b + z / c.length], [0, 0]) as P2; c.forEach((p, i) => { const q = c[(i + 1) % c.length], back: P2 = [p[0] * 2 - mid[0] + (q[0] - p[0]) / 2, p[1] * 2 - mid[1] + (q[1] - p[1]) / 2]; front(m, side(p, q, back), y0, y1, [], o.look); }); }
  // The metal behind the edge reaches below it, so it keeps a centimetre behind the wall: in the wall's own plane the two flicker.
  if (o.edge) { ledge(m, grow(r, -0.01), 0.08, y1 - 0.2, y1 + 0.05, o.edge, STYLE.metal); for (const s of sides) beam(m, s, 0.01, s.len - 0.01, -0.22, -0.01, y1 - 0.3, y1 + 0.05, o.edge, METAL); for (const h of o.holes ?? []) for (const s of sidesOf(h)) beam(m, s, -0.05, s.len + 0.05, -0.05, 0.22, y1 - 0.18, y1 + 0.05, o.edge, METAL); }
}

/** Pipes and hatches on a flat roof, at places in the plan of the house: u, v, half length, half width, height. */
export const plant = (m: Mesher, a: Plan, y: number, list: [number, number, number, number, number, string?][]) => { for (const [u, v, l, w, h, c] of list) a.box(m, u, v, l, w, y - 0.2, y + h, C(c ?? '#8d9193'), STYLE.metal); };
/** Panels for the sun, in rows, lying a little up from the roof. */
export function solar(m: Mesher, a: Plan, u0: number, u1: number, v0: number, v1: number, y: number) {
  const f = near(m), c = C('#1b2433'), rim = C('#a9aeb2');
  for (let v = v0; v + 1 <= v1; v += 1.45) for (let u = u0; u + 1.7 <= u1 + 0.01; u += 1.76) {
    m.face([a.at(u, v, y + 0.14), a.at(u + 1.7, v, y + 0.14), a.at(u + 1.7, v + 1, y + 0.32), a.at(u, v + 1, y + 0.32)], c, [STYLE.metal, 0, 0.2]);
    for (const [q, h] of [[v, 0.145], [v + 0.97, 0.32]]) f.face([a.at(u, q, y + h + 0.005), a.at(u + 1.7, q, y + h + 0.005), a.at(u + 1.7, q + 0.03, y + h + 0.012), a.at(u, q + 0.03, y + h + 0.012)], rim, METAL);
  }
}
/** Upright bars in front of a tall window, with a rail on top. */
export function bars(m: Mesher, s: Side, u0: number, u1: number, y0: number, y1: number, o: number, c: THREE.Color, gap = 0.11) {
  const f = near(m), n = Math.max(1, Math.round((u1 - u0) / gap));
  for (const y of [y0, y1 - 0.04]) beam(f, s, u0, u1, o, o + 0.03, y, y + 0.04, c, METAL);
  for (let k = 0; k <= n; k++) { const u = u0 + ((u1 - u0) * k) / n; beam(f, s, u - 0.008, u + 0.008, o + 0.006, o + 0.022, y0, y1, c, METAL); }
}
/** A post of steel or timber, or anything square that stands. */
export const post = (m: Mesher, x: number, z: number, r: number, y0: number, y1: number, c: THREE.Color, kind: number = STYLE.metal) => box(m, x, z, 1, 0, r, r, y0, y1, c, 0.3, kind);
