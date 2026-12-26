// Padel courts: where they lie, their level slabs and what stops people. No Three here, as `Terrain` asks for the slabs in workers too; `padelDraw.ts` draws them. All measure 10 x 20 m, as the rules of the game say.
import { PADEL } from './padelCourts';
import type { Park, Spot } from './skate';
import type { World } from './data';

export interface Court { x: number; z: number; /** Turns +z along the court. */ a: number; /** Colour of the turf. */ c: string }
/** What an area knows better than the map: its courts, turf round them, and benches beside them. */
export interface Courts { courts: Court[]; mats?: { o: Spot[]; c: string }[]; benches?: Spot3[] }
type Spot3 = [x: number, z: number, a: number];
/** Half the court, and metres from the net to the far side of the openings beside it. */
export const WIDE = 5, LONG = 10, OPEN = 1.25;
const GREEN = '#5d7f52', EDGE = 0.16;

export const onCourt = (c: Pick<Court, 'x' | 'z' | 'a'>, u: number, v: number): Spot => { const s = Math.sin(c.a), k = Math.cos(c.a); return [c.x + k * u + s * v, c.z - s * u + k * v]; };
/** Where the map has a court: yards, and turf of that size near one, as several may be mapped as one. */
export function courtsOf(world: Pick<World, 'area' | 'yards' | 'turf'>): Courts {
  const own = PADEL[world.area ?? 'lauttasaari']; if (own) return own;
  const out: Court[] = (world.yards ?? []).filter((y) => y.k === 'padel').map((y) => ({ x: y.x, z: y.z, a: y.a, c: GREEN })), first = out.length;
  for (const r of world.turf ?? []) {
    if (r.length !== 4) continue; const s = r.map(([x, z], i) => [r[(i + 1) % 4][0] - x, r[(i + 1) % 4][1] - z]), l = s.map(([x, z]) => Math.hypot(x, z)), k = l[0] > l[1] ? 0 : 1, x = r.reduce((q, p) => q + p[0], 0) / 4, z = r.reduce((q, p) => q + p[1], 0) / 4;
    if (Math.abs(l[k] - 20.3) > 1.5 || Math.abs(l[1 - k] - 10.6) > 1 || out.some((c) => Math.hypot(c.x - x, c.z - z) < 5) || !out.slice(0, first).some((c) => Math.hypot(c.x - x, c.z - z) < 60)) continue;
    out.push({ x, z, a: Math.atan2(...(s[k] as [number, number])), c: GREEN });
  }
  return { courts: out };
}
/** The slab below a court, level at the mean height of the ground. */
export function slabs(world: Pick<World, 'area' | 'yards' | 'turf'>, ground: (x: number, z: number) => number): Park[] {
  return courtsOf(world).courts.map((c) => {
    let sum = 0; for (const u of [-5, 0, 5]) for (const v of [-10, -5, 0, 5, 10]) sum += ground(...onCourt(c, u, v)); const y = sum / 15 + 0.04, w = WIDE + EDGE, l = LONG + EDGE;
    return { of: 'concrete', flat: true, o: [onCourt(c, -w, -l), onCourt(c, w, -l), onCourt(c, w, l), onCourt(c, -w, l)], low: [], floor: () => y, deck: () => y, rims: [] };
  });
}
/** Walls and nets as lines; the ways in on both sides of the net stay open. */
export const padelLines = (world: Pick<World, 'area' | 'yards' | 'turf'>): Spot[][] => courtsOf(world).courts.flatMap((c) => [...[-1, 1].map((s): Spot[] => [[-WIDE, s * OPEN], [-WIDE, s * LONG], [WIDE, s * LONG], [WIDE, s * OPEN]].map(([u, v]) => onCourt(c, u, v))), [onCourt(c, -WIDE, 0), onCourt(c, WIDE, 0)]]);
/** The lamps, on two opposite sides, 6 m up: across and along the court, and which way they look. */
export const LAMPS: [number, number, number][] = [[-WIDE - 0.1, -6, Math.PI / 2], [WIDE + 0.1, 6, -Math.PI / 2]], TALL = 6;
export const padelGlow = (world: Pick<World, 'area' | 'yards' | 'turf'>, ground: (x: number, z: number) => number): [number, number, number, number, number][] => courtsOf(world).courts.flatMap((c) => LAMPS.map(([u, v]): [number, number, number, number, number] => { const [x, z] = onCourt(c, u * 0.8, v); return [x, z, ground(x, z) + TALL, TALL, 0.4]; }));
