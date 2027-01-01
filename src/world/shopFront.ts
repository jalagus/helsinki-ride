// Shop fronts: glass between slender posts, a door, a board over it all. What sort of shop it is comes from its name on the map (`world.venues`); the goods, film and posters behind the glass are painted by
// `display()` in src/gpu/kinds/facade.wgsl. Nobody's name or mark is on them: a board shows a picture of what is sold.
import * as THREE from 'three';
import type { Mesher } from './buildings';
import { ROOMS, type Room, type Venue } from './entrances';
import { near } from './north/masses';
import type { Building, World } from './data';
import type { Cover } from './groundMap';
import type { Spot } from './lamplight';
import { beam, C, chance, METAL, type Side } from './shapes';
import { STYLE } from './styles';
import { SOLID } from './surfaces';
import type { Terrain } from './terrain';

/** What is sold. The place in this list goes to the shader, before the point of the third number of `aStyle`. */
export const SORTS = ['goods', 'grocery', 'clothes', 'flowers', 'care', 'food'] as const;
export type Sort = (typeof SORTS)[number];
const WORDS: [Sort, RegExp][] = [
  ['flowers', /kukka|flor|puutarha|lilium/i], ['care', /parturi|kampaa|hair|hius|salon|kauneu|kosmet|nail|lash|beauty|cuts|cutters|groom|bellezza|hieron|terapi|shortcut|hyvä olo/i],
  ['grocery', /market|lidl|alepa|kiosk|alko|herkku|leipomo|gateau|luontokauppa|siwa/i], ['clothes', /fashion|style|shop|pesula|ompel|lindex|marimekko|halti|verhoomo|desiree|darina|nixi|stadium|joy|lifestyle|mamma/i]];
export const sortOf = (room: Room, name = ''): Sort => (room === 'food' ? 'food' : WORDS.find(([, w]) => w.test(name))?.[0] ?? 'goods');
/** Paint of the board, by sort: dark ones and a few that were chosen to be seen. */
const PAINT: Record<Sort, string[]> = { goods: ['#2c3336', '#7d3a2a', '#31506b'], grocery: ['#2f5d3f', '#8d2b26', '#3a4247'], clothes: ['#26282b', '#8a7f72', '#5a3442'], flowers: ['#3f5a41', '#d8d4c6', '#54465c'], care: ['#2b2d31', '#54686b', '#b9a798'], food: ['#6e2f24', '#2f4a40', '#24282c'] };
/** Pictures for the boards, as convex pieces in a square of 1: round ones by middle and radius, the others by their corners. */
type Piece = { round: number[] } | { at: number[][] };
const round = (x: number, y: number, r: number): Piece => ({ round: [x, y, r] }), flat = (...at: number[][]): Piece => ({ at }), bar = (x0: number, y0: number, x1: number, y1: number) => flat([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
const PICTURE: Record<Sort, Piece[]> = {
  goods: [bar(0.1, 0, 0.9, 0.66), bar(0.3, 0.66, 0.37, 0.85), bar(0.63, 0.66, 0.7, 0.85), bar(0.3, 0.85, 0.7, 0.92)], grocery: [flat([0.2, 0], [0.8, 0], [0.95, 0.5], [0.05, 0.5]), bar(0, 0.54, 1, 0.62), flat([0.14, 0.62], [0.22, 0.62], [0.42, 0.95], [0.36, 0.97]), flat([0.78, 0.62], [0.86, 0.62], [0.64, 0.97], [0.58, 0.95])],
  clothes: [bar(0.24, 0, 0.76, 0.72), flat([0.24, 0.72], [0.76, 0.72], [0.64, 0.92], [0.36, 0.92]), flat([0.24, 0.72], [0.36, 0.92], [0, 0.66], [0.1, 0.48]), flat([0.76, 0.72], [0.9, 0.48], [1, 0.66], [0.64, 0.92])],
  flowers: [...[0, 1, 2, 3, 4].map((k) => round(0.5 + 0.2 * Math.sin(k * 1.2566), 0.68 + 0.2 * Math.cos(k * 1.2566), 0.135)), bar(0.475, 0, 0.525, 0.5), flat([0.5, 0.08], [0.72, 0.2], [0.82, 0.36], [0.6, 0.3])],
  care: [bar(0, 0.62, 1, 0.84), ...Array.from({ length: 9 }, (_, k) => bar(0.02 + k * 0.1125, 0.12, 0.08 + k * 0.1125, 0.63))], food: [flat([0.2, 0.16], [0.62, 0.16], [0.74, 0.34], [0.78, 0.7], [0.04, 0.7], [0.08, 0.34]), bar(0.02, 0.02, 0.8, 0.09), bar(0.77, 0.58, 0.95, 0.65), bar(0.9, 0.36, 0.97, 0.65), bar(0.74, 0.34, 0.95, 0.41)],
};
const PALE = C('#ece7d9'), LIT = [STYLE.metal, 1, 0.2];

/** What stands behind a stretch of wall: metres are counted from `from`, so that several panes look into one room. */
export interface Inside { from: number; wide: number; room: Room; sort: Sort; tint: THREE.Color; /** Height of its floor, and from there to the ceiling. */ floor: number; high: number; seed: number; /** At which end of it one comes in: nothing stands behind that pane. */ door?: 'first' | 'last' }
export function shopPane(m: Mesher, s: Side, u0: number, u1: number, y0: number, y1: number, o: number, { from, wide, room, sort, tint, floor, high, seed, door }: Inside) {
  m.quad([s.at(u1, o, y0), s.at(u1, o, y1), s.at(u0, o, y1), s.at(u0, o, y0)], [-s.dz, 0, s.dx], tint, [[u1, y0], [u1, y1], [u0, y1], [u0, y0]].map(([u, y]) => [Math.max(0.001, u - from), y - floor, wide, high]), [STYLE.glazed, ROOMS[room], SORTS.indexOf(sort) + SORTS.length * (door ? (door === 'first' ? 1 : 2) : 0) + Math.min(0.97, seed)]);
}
function picture(f: Mesher, sort: Sort, on: (p: number[]) => number[], c: THREE.Color, style: number[]) {
  for (const q of PICTURE[sort]) {
    if ('at' in q) { for (let k = 2; k < q.at.length; k++) f.sheet([on(q.at[0]), on(q.at[k - 1]), on(q.at[k])], c, style); continue; }
    const [x, y, r] = q.round, e = (k: number) => on([x + r * Math.cos((k / 18) * 2 * Math.PI), y + r * Math.sin((k / 18) * 2 * Math.PI)]); for (let k = 0; k < 18; k++) f.sheet([on([x, y]), e(k), e(k + 1)], c, style);
  }
}
const paintOf = (sort: Sort, seed: number) => { const list = PAINT[sort], paint = C(list[Math.floor(seed * list.length) % list.length]), pale = paint.r + paint.g + paint.b > 1.1; return { paint, c: pale ? C('#2b2d2c') : PALE, style: pale ? METAL : LIT }; };
/** A board without a word: a plain field and a picture of what is sold, lit after dark. */
export function board(m: Mesher, s: Side, u0: number, u1: number, y0: number, y1: number, o: number, sort: Sort, seed: number) {
  const { paint, c, style } = paintOf(sort, seed), h = y1 - y0, size = Math.min(0.56, h - 0.16), f = near(m);
  beam(m, s, u0, u1, o, o + 0.12, y0, y1, paint, METAL); beam(f, s, u0 - 0.03, u1 + 0.03, o, o + 0.17, y1, y1 + 0.035, C('#3a3d3f'), METAL); beam(f, s, u0, u1, o + 0.12, o + 0.15, y0 - 0.02, y0 + 0.015, C('#8b8f90'), METAL);
  const at = u0 + (seed < 0.5 ? 0.35 : (u1 - u0 - size) / 2), base = (y0 + y1 - size) / 2;
  picture(f, sort, ([x, y]) => s.at(at + x * size, o + 0.126, base + y * size), c, style);
}
/** A small sign on an arm, hung out from the wall at `u`, to be read by those who come along it. */
function hungOut(m: Mesher, s: Side, u: number, y: number, o: number, sort: Sort, seed: number) {
  const f = near(m), { paint, c, style } = paintOf(sort, seed), q: Side = { len: 1, dx: -s.dz, dz: s.dx, at: (a, b, h) => s.at(u - b, o + a, h) }, iron = C('#2a2c2d');
  beam(m, q, 0.14, 0.72, -0.045, 0.045, y, y + 0.58, paint, METAL); beam(f, q, -0.03, 0.76, -0.012, 0.012, y + 0.64, y + 0.665, iron, METAL); for (const a of [0.24, 0.6]) beam(f, q, a, a + 0.015, -0.007, 0.007, y + 0.575, y + 0.645, iron, METAL);
  for (const b of [-0.056, 0.056]) picture(f, sort, ([x, h]) => q.at(0.14 + 0.09 + x * 0.4, b, y + 0.09 + h * 0.4), c, style);
}
/** A strip of cloth on arms over the glass. */
function awning(m: Mesher, s: Side, u0: number, u1: number, y: number, o: number, cloth: THREE.Color) {
  const f = near(m), n = Math.max(4, Math.round((u1 - u0) / 0.34)), d = (u1 - u0) / n, far = o + 1.05, low = y - 0.42, style = [STYLE.plain, 0, 0.3];
  for (let i = 0; i < n; i++) { const a = u0 + i * d, b = a + d, c = i % 2 ? PALE : cloth; f.sheet([s.at(b, o, y), s.at(a, o, y), s.at(a, far, low), s.at(b, far, low)], c, style); f.sheet([s.at(b, far, low), s.at(a, far, low), s.at(a, far, low - 0.16), s.at(b, far, low - 0.16)], c, style); }
}
/** A whole front from `y`, the ground before it, to `top`; above it a panel goes on to `hides`. */
export function shopFront(m: Mesher, s: Side, u0: number, u1: number, y: number, top: number, o: number, v: { room: Room; name: string }, tint: THREE.Color, seed: number, hides = top) {
  const f = near(m), sort = sortOf(v.room, v.name), frame = C(['#2b2e30', '#4a3b2d', '#85898a', '#2f3f39'][Math.floor(seed * 4) % 4]), y1 = Math.min(y + 2.7, top - 0.5), floor = y + 0.06, n = Math.max(2, Math.round((u1 - u0 - 1.1) / 1.7));
  const inside: Inside = { from: u0, wide: u1 - u0, room: v.room, sort, tint, floor, high: y1 - floor + 0.3, seed, door: seed * 7 % 1 < 0.5 ? 'first' : 'last' }, first = inside.door === 'first', door = first ? u0 + 0.08 : u1 - 1.13, a = first ? door + 1.05 : u0 + 0.06, b = first ? u1 - 0.06 : door;
  beam(m, s, a, b, o, o + 0.1, y - 0.35, y + 0.34, frame, METAL); shopPane(m, s, a, b, y + 0.34, y1, o + 0.05, inside); shopPane(m, s, door, door + 1.05, floor, y1, o + 0.05, inside);
  for (const u of [u0, u1 - 0.07]) beam(m, s, u, u + 0.07, o, o + 0.14, y - 0.35, y1, frame, METAL); beam(m, s, u0, u1, o, o + 0.14, y1, y1 + 0.09, frame, METAL);
  for (let k = 1; k < n; k++) { const u = a + ((b - a) * k) / n; beam(f, s, u - 0.03, u + 0.03, o + 0.04, o + 0.12, y + 0.34, y1, frame, METAL); }
  // The door: a leaf with a broad foot, a light above it, a bar to pull, and a step of stone.
  for (const u of [door, door + 0.97]) beam(f, s, u, u + 0.08, o + 0.04, o + 0.12, y, y1, frame, METAL);
  for (const [h, t] of [[0.06, 0.2], [2.1, 0.07]]) beam(f, s, door, door + 1.05, o + 0.04, o + 0.11, y + h, y + h + t, frame, METAL);
  const pull = first ? door + 0.86 : door + 0.19; beam(f, s, pull - 0.015, pull + 0.015, o + 0.14, o + 0.17, y + 0.85, y + 1.5, C('#b4b8ba'), METAL); beam(m, s, door - 0.15, door + 1.2, o + 0.012, o + 0.75, y - 0.38, y + 0.05, C('#8f8c86'), [STYLE.plain, 0, 0.4]);
  // A panel up to where the windows end that were here before.
  beam(m, s, u0 + 0.01, u1 - 0.01, o + 0.01, o + 0.035, y1 + 0.08, hides - 0.013, frame, METAL);
  // Every shop has the board it could afford: a tall one, a low one, one over a part of the front, or none but a sign hung out from the wall.
  const kind = (seed * 53) % 1, look = (seed * 13) % 1, base = y1 + 0.09, wide = u1 - u0, short = wide * (0.42 + 0.2 * look), from = look < 0.5 ? u0 + 0.1 : (u0 + u1 - short) / 2;
  if (kind < 0.34) board(m, s, u0, u1, base, Math.min(top, y1 + 0.75), o, sort, look); else if (kind < 0.58) board(m, s, u0, u1, base, Math.min(top, y1 + 0.5), o, sort, look); else if (kind < 0.8) board(m, s, from, from + short, base + 0.06, Math.min(top, y1 + 0.68), o, sort, look);
  if (kind >= 0.8 || (seed * 71) % 1 < 0.25) hungOut(m, s, first ? u1 - 0.1 : u0 + 0.1, Math.max(y + 2.35, y1 - 0.25), o + 0.14, sort, look);
  if ((sort === 'food' || sort === 'flowers' || sort === 'clothes') && (seed * 29) % 1 < 0.45) awning(m, s, a, b, y1 + 0.05, o + 0.14, C(PAINT[sort][1]));
}

/** What this needs to know of a wall of an ordinary house. */
export interface Foot { ax: number; az: number; dx: number; dz: number; len: number; bay: number; ways: Map<number, number>; /** Metres along it taken by shop fronts. */ shops: [number, number][] }
/**
 * Puts a front before each shop that the map has in a house: on the wall it is nearest to, where two bays side by side have no door and level, open ground before them.
 * `top` is the height the front may reach, below the windows of the next storey. What has no such place stays behind its ordinary windows.
 */
export function shopsIn(m: Mesher, walls: Foot[], venues: readonly Venue[], t: Terrain, zero: number, top: number, within: (x: number, z: number) => boolean, blocked: (x: number, z: number, y0: number, y1: number) => boolean) {
  const xs = walls.map((w) => w.ax), zs = walls.map((w) => w.az), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  for (const v of venues) {
    const [x, z, room, level, name] = v; if (level !== 0 || room === 'study' || x < x0 || x > x1 || z < z0 || z > z1 || !within(x, z)) continue;
    let best: { w: Foot; u0: number; u1: number; y: number } | undefined, least = 24;
    for (const w of walls) {
      const n = Math.round(w.len / w.bay), many = w.bay > 3.6 ? 1 : 2, u = (x - w.ax) * w.dx + (z - w.az) * w.dz, deep = Math.abs((x - w.ax) * w.dz - (z - w.az) * w.dx), at = (a: number, o: number): [number, number] => [w.ax + w.dx * a + w.dz * o, w.az + w.dz * a - w.dx * o];
      for (let k = 0; k + many <= n; k++) {
        const u0 = k * w.bay + 0.3, u1 = (k + many) * w.bay - 0.3, hard = [0.25, 0.75].every((q) => PAVED.has(t.surface(...at(u0 + (u1 - u0) * q, 1.6)))), far = deep + 1.5 * Math.max(0, Math.abs(u - (u0 + u1) / 2) - 1.5) + (hard ? 0 : 7); if (far >= least || u1 - u0 < 3) continue;
        if (Array.from({ length: many }, (_, i) => k + i).some((i) => w.ways.has(i)) || w.shops.some(([p, q]) => p < u1 + 0.3 && q > u0 - 0.3)) continue;
        const spots = [0, 0.25, 0.5, 0.75, 1].map((q) => u0 + (u1 - u0) * q), heights = spots.map((a) => t.ground(...at(a, 0.6))), y = Math.max(...heights); if (y - Math.min(...heights) > 0.45 || top - y < 2.75 || y < zero - 2) continue;
        if (spots.some((a) => (t.surface(...at(a, 0.7)) | t.surface(...at(a, 1.8))) & SOLID || Math.abs(t.ground(...at(a, 1.8)) - y) > 0.6 || [0.15, 0.6, 1.2].some((o) => blocked(...at(a, o), y + 0.1, y + 2.6)))) continue;
        best = { w, u0, u1, y }; least = far;
      }
    }
    if (!best) continue;
    const { w, u0, u1, y } = best, seed = chance(x, z); w.shops.push([u0, u1]);
    const s: Side = { len: w.len, dx: -w.dx, dz: -w.dz, at: (a, o, h) => [w.ax + w.dx * (w.len - a) + w.dz * o, h, w.az + w.dz * (w.len - a) - w.dx * o] };
    shopFront(m, s, w.len - u1, w.len - u0, y, Math.min(top, y + 3.6), 0.055, { room, name }, tintOf(room, seed), seed, top); const mid = (u0 + u1) / 2;
    m.shops.push({ x: w.ax + w.dx * mid, z: w.az + w.dz * mid, nx: w.dz, nz: -w.dx, wide: u1 - u0, y, street: true });
  }
}
/** Ground laid for feet and wheels: a shop rather looks out on that than on a lawn. */
const PAVED = new Set([1, 2, 3, 4, 5, 12, 13, 16]);
const TINTS = ['#b8402c', '#c98a2e', '#3f7d6a', '#2f6fa8', '#8c3b52', '#4d6b8a']; export const tintOf = (_: Room, seed: number) => C(TINTS[Math.floor(seed * 97) % TINTS.length]);

/** Where a lit front stands: the middle of its foot, which way is out, its width, the height of the ground. Those of ordinary houses (`street`) may look out on a lawn. */
export interface Front { x: number; z: number; nx: number; nz: number; wide: number; y: number; street?: true }
/** What falls out on to the pavement, as low lamps for the map of lamplight. They lie a little inside, so that the wall itself stays dark. */
export const shopGlow = (fronts: readonly Front[]): Spot[] => fronts.flatMap(({ x, z, nx, nz, wide, y }) => { const n = Math.max(1, Math.round(wide / 2.6)); return Array.from({ length: n }, (_, i): Spot => { const a = ((i + 0.5) / n - 0.5) * wide; return [x - nz * a - nx * 0.35, z + nx * a - nz * 0.35, y + 1.9, 1.9, 1.3]; }); });
/** Slabs before a front that the map has on a lawn, and a way over them to the nearest paving, straight out or along the wall. */
export function shopCovers(fronts: readonly Front[], world: Pick<World, 'trees'> & { buildings?: Building[] }, t: Pick<Terrain, 'surface' | 'ground'>): Cover[] {
  const out: Cover[] = [], DEEP = 1.7, WIDE = 1.5, FAR = 16;
  for (const { x, z, nx, nz, wide, street } of fronts) {
    if (!street) continue; const at = (a: number, o: number): [number, number] => [x - nz * a + nx * o, z + nx * a + nz * o], half = wide / 2 + 0.2, lay = (a0: number, a1: number, o0: number, o1: number) => { const [p, q, r, s] = [at(a0, o0), at(a1, o0), at(a1, o1), at(a0, o1)]; out.push({ p: [...p, ...q, ...r, ...p, ...r, ...s] }); };
    const hard = (a: number, o: number) => PAVED.has(t.surface(...at(a, o))); if ([-0.8, -0.3, 0.3, 0.8].every((k) => hard(k * half, 0.8) && hard(k * half, 1.6))) continue;
    lay(-half, half, -0.1, DEEP); if ([-0.9, 0, 0.9].some((k) => hard(k * half, DEEP + 0.4))) continue;
    const trees = world.trees.filter((q) => Math.hypot(q[0] - x, q[1] - z) < FAR + half + 2); let best: (() => void) | undefined, least = FAR;
    const go = (step: (d: number) => [number, number], make: (d: number) => void) => {
      let h = t.ground(...at(...step(0)));
      for (let d = 0.5; d < least; d += 0.5) { const p = at(...step(d)), g = t.ground(...p); if (Math.abs(g - h) > 0.35 || t.surface(...p) & SOLID || trees.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < WIDE / 2 + 0.4)) return; h = g; if (hard(...step(d))) { least = d; best = () => make(d + 0.3); return; } }
    };
    for (const a of [0, -half + WIDE / 2, half - WIDE / 2]) go((d) => [a, DEEP + d], (d) => lay(a - WIDE / 2, a + WIDE / 2, DEEP - 0.05, DEEP + d));
    for (const e of [-1, 1]) go((d) => [e * (half + d), 0.95], (d) => lay(Math.min(e * half, e * (half + d)), Math.max(e * half, e * (half + d)), 0.2, DEEP));
    best?.();
  }
  return out;
}
