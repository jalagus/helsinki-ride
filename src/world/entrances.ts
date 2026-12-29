// Ways into buildings and what is seen behind their windows. Where the doors are and which restaurants, shops and gyms there are comes from the map (tools/map/entries.py: `world.doors`, `world.venues`);
// the rooms themselves are painted by the facade shader (`venue` in buildings.ts), one sort for each number in `ROOMS`.
import type { Mesher } from './buildings';
import type { World } from './data';
import type { Part } from './keilaniemi/measured';
import { litSign } from './metro';
import { portal } from './kit';
import { near } from './north/masses';
import { beam, C, METAL, type P2, readable, type Side, side } from './shapes';
import { STYLE } from './styles';
import type { Terrain } from './terrain';

/** The second number of `aStyle` with `STYLE.glazed`: a room of this sort behind glass. The wall's colour is the colour of the place: counter, signs, stripes. Offices and reading rooms are split into rooms and have posts and blinds of their own. */
export const ROOMS = { food: 4, shop: 5, gym: 6, lobby: 7, office: 9, study: 10 } as const;
export type Room = keyof typeof ROOMS;
export type Venue = NonNullable<World['venues']>[number];

/** Metres that a place on the map may stand behind the wall it looks out of, and how much of a wall it takes at most to each side. */
const DEEP = 22, REACH = 11;
const TINTS: Record<Room, string[]> = { food: ['#b8402c', '#c98a2e', '#3f7d6a', '#8c3b52', '#4d6b8a'], shop: ['#2f6fa8', '#c23a35', '#3c8a4f', '#d0862a'], gym: ['#e2622b', '#d6c12e'], lobby: ['#8a6a48', '#6f7a72', '#a08a5c'], office: ['#7d8a90'], study: ['#6d5a44'] };
const pick = (l: string[], n: number) => l[Math.abs(Math.floor(n)) % l.length];
/** The same name always has the same colour. */
const sum = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);

/** A stretch of a wall and what is behind it. */
export interface Stretch { u0: number; u1: number; room: Room; tint: string; name?: string }
/**
 * Shares a wall out among the places behind it, each up to the middle between it and the next. What is left over is `rest`.
 * `level` counts storeys from the ground; the uppermost with glass (`last`) also shows what the map puts higher up.
 */
export function stretches(s: Side, venues: readonly Venue[], level: number, rest: Room, last = false): Stretch[] {
  const [ax, , az] = s.at(0, 0, 0), seen = venues.filter((v) => v[3] === level || (last && v[3] > level)).map((v) => ({ v, u: (v[0] - ax) * s.dx + (v[1] - az) * s.dz, back: (v[0] - ax) * s.dz - (v[1] - az) * s.dx })).filter((q) => q.back > -1.5 && q.back < DEEP && q.u > -1 && q.u < s.len + 1).sort((a, b) => a.u - b.u);
  const spare = (u0: number, u1: number): Stretch => ({ u0, u1, room: rest, tint: pick(TINTS[rest], ax * 3 + az + u0) }), out: Stretch[] = []; let from = 0;
  seen.forEach((q, i) => {
    // Every place gets 5 m or an equal share, whichever is less, however close the next is.
    const share = Math.min(5, s.len / seen.length) / 2, mid = Math.max(share, Math.min(s.len - share, q.u)), next = seen[i + 1], u0 = Math.max(from, mid - REACH), u1 = Math.min(s.len, mid + REACH, next ? Math.max(u0 + share * 2, (mid + next.u) / 2) : Infinity);
    if (u1 - u0 < 1.2) return;
    if (u0 - from > 2.5) out.push(spare(from, u0));
    const a = u0 - from > 2.5 ? u0 : from; out.push({ u0: a, u1, room: q.v[2] as Room, tint: pick(TINTS[q.v[2] as Room], sum(q.v[4])), name: q.v[4] }); from = u1;
  });
  if (s.len - from > 2.5 || !out.length) out.push(spare(from, s.len)); else out[out.length - 1].u1 = s.len;
  return out;
}
/** A pane from `y0` to `y1` with a room behind it whose floor is at `floor` and which is `high` metres high. */
export function window(m: Mesher, s: Side, { u0, u1, room, tint }: Pick<Stretch, 'u0' | 'u1' | 'room' | 'tint'>, y0: number, y1: number, o: number, floor: number, high: number, seed: number) {
  const w = u1 - u0; m.quad([s.at(u0, o, y0), s.at(u0, o, y1), s.at(u1, o, y1), s.at(u1, o, y0)], [-s.dz, 0, s.dx], C(tint), [[0.001, y0], [0.001, y1], [w, y1], [w, y0]].map(([u, y]) => [u, y - floor, w, high]), [STYLE.glazed, ROOMS[room], seed]);
}
/** The name of a place over its windows, lit after dark, no longer than the wall it has. */
export function nameOf(m: Mesher, s: Side, { u0, u1, name }: Stretch, y: number, o: number, size = 0.5, c = C('#f1efe8')) {
  if (!name) return; const text = readable(name).slice(0, 18).trim(), w = u1 - u0; if (!text) return; const z = Math.min(size, ((w - 0.6) * 6) / (text.length * 5.6)); if (z < 0.2) return;
  const p = s.at(u0 + (w - (text.length * 5.6 * z) / 6) / 2, o, y); litSign(near(m), text, p[0], p[1], p[2], s.dx, s.dz, z, c);
}

/** An outer wall that may get doors: where its foot and its top are, and how far parts of it stand out. */
export interface Front { s: Side; top: number; out?: number }
/** The outer walls of masses the city has measured that reach the ground. */
export const frontsOf = (parts: readonly Part[], out: number | ((w: number[]) => number) = 0): Front[] => parts.flatMap((p) => p.w).filter((w) => w[6] == null && Math.hypot(w[3] - w[0], w[4] - w[1]) > 1.7).map((w) => {
  const [x0, z0, a, x1, z1, b] = w, len = Math.hypot(x1 - x0, z1 - z0), mid: P2 = [(x0 + x1) / 2, (z0 + z1) / 2]; return { s: side([x0, z0], [x1, z1], [mid[0] + (z0 - z1) / len, mid[1] + (x1 - x0) / len]), top: Math.min(a, b), out: typeof out === 'number' ? out : out(w) };
});
/** Dark steel, bronze, aluminium, oak, green. */
const FRAMES = ['#2b2e30', '#4a3b2d', '#7f8487', '#5d3f28', '#2f3f39', '#2b2e30'];
const SOLID = 128, PAVED = new Set([1, 2, 3, 4, 5, 12, 13, 16]);
/** Height of the ground before a door, or null where nobody could stand there. The outline on the map may lie up to two metres outside the measured wall. */
function ahead(t: Terrain, s: Side, u: number, o: number) {
  const at = (d: number) => { const [x, , z] = s.at(u, o + d, 0); return t.surface(x, z) >= SOLID ? null : t.ground(x, z); };
  for (let d = 0.6; d < 2.3; d += 0.4) { const g = at(d); if (g == null) continue; const far = [at(d + 0.6), at(d + 1.3)]; return far.some((v) => v == null || Math.abs(v - g) > 1) ? null : g; }
  return null;
}
/** A wide door that rolls up, where a drive ends at a wall. */
function shutter(m: Mesher, s: Side, u: number, w: number, y: number, o: number, high: number) {
  const f = near(m), a = u - w / 2, steel = C('#8d9496'), edge = C('#3a3f41'); beam(m, s, a, a + w, o, o + 0.05, y - 0.3, y + high, steel, METAL);
  for (let h = 0.3; h < high - 0.1; h += 0.42) beam(f, s, a, a + w, o + 0.04, o + 0.065, y + h, y + h + 0.035, C('#767d7f'), METAL);
  for (const v of [a - 0.1, a + w]) beam(m, s, v, v + 0.1, o, o + 0.12, y - 0.3, y + high + 0.1, edge, METAL); beam(m, s, a, a + w, o, o + 0.2, y + high, y + high + 0.28, edge, METAL); beam(f, s, a + 0.05, a + w - 0.05, o + 0.04, o + 0.08, y - 0.02, y + 0.1, C('#2a2c2d'), METAL);
  beam(f, s, u - 0.18, u + 0.18, o + 0.1, o + 0.3, y + high + 0.32, y + high + 0.42, C('#d9d4c4'), [STYLE.metal, 1, 0.2]);
}

/**
 * Doors on the walls of a building, where the map says that ways lead in. A building the map knows none of gets one, on its longest wall with paving before it.
 * Returns how many there are.
 */
export function entrances(m: Mesher, t: Terrain, fronts: Front[], frame?: string): number {
  const taken: { f: Front; u: number }[] = [];
  const put = (f: Front, at: number, kind: number) => {
    const { s, top, out = 0 } = f, wide = kind === 1 ? 4.2 : kind === 3 ? 3.2 : s.len > 14 ? 3 : 2, w = Math.min(wide, s.len - 0.7); if (w < 0.95) return false;
    const u = Math.max(w / 2 + 0.3, Math.min(s.len - w / 2 - 0.3, at)), y = ahead(t, s, u, out); if (y == null || top - y < 2.7 || Math.abs(u - at) > 3) return false;
    const p = s.at(u, 0, 0); if (taken.some((q) => { const r = q.f.s.at(q.u, 0, 0); return Math.hypot(p[0] - r[0], p[2] - r[2]) < 4; })) return false;
    if (kind === 3) shutter(m, s, u, w, y, out, Math.min(3, top - y - 0.5)); else portal(m, s, u, w, y, dark, out, Math.min(2.45, top - y - 0.4));
    taken.push({ f, u }); return true;
  };
  if (!fronts.length) return 0;
  // One building has one kind of door.
  const dark = C(frame ?? pick(FRAMES, fronts[0].s.at(0, 0, 0)[0] * 1.7 + fronts[0].s.at(0, 0, 0)[2] * 0.9));
  const xs = fronts.flatMap(({ s }) => [s.at(0, 0, 0)[0], s.at(s.len, 0, 0)[0]]), zs = fronts.flatMap(({ s }) => [s.at(0, 0, 0)[2], s.at(s.len, 0, 0)[2]]), box = [Math.min(...xs) - 3, Math.max(...xs) + 3, Math.min(...zs) - 3, Math.max(...zs) + 3];
  for (const [x, z, kind] of t.doors) {
    if (x < box[0] || x > box[1] || z < box[2] || z > box[3]) continue;
    const near_ = fronts.map((f) => { const [ax, , az] = f.s.at(0, 0, 0), u = (x - ax) * f.s.dx + (z - az) * f.s.dz, v = Math.max(0, Math.min(f.s.len, u)), q = f.s.at(v, 0, 0); return { f, u: v, d: Math.hypot(q[0] - x, q[2] - z) }; }).filter((q) => q.d < 2.6).sort((a, b) => a.d - b.d);
    for (const q of near_) if (put(q.f, q.u, kind)) break;
  }
  if (!taken.length) {
    // Asphalt, slabs and gravel before a wall say more than its length.
    const paved = (f: Front) => [0.25, 0.5, 0.75].filter((k) => { const [x, , z] = f.s.at(f.s.len * k, 2, 0); return PAVED.has(t.surface(x, z)); }).length;
    for (const { f } of fronts.filter((f) => f.s.len > 3).map((f) => ({ f, v: f.s.len * (0.25 + paved(f)) })).sort((a, b) => b.v - a.v)) if ([5, 4, 6, 3, 7, 2, 8, 1, 9].some((k) => put(f, (f.s.len * k) / 10, 1))) break;
  }
  return taken.length;
}
