// Bicycle parking (`world.racks`, from tools/map/racks.py): where each bicycle stands and what kind it is, the same every time, and the lines that stop people. `src/game/parkedBikes.ts` draws it.
import type { World } from './data';

export type Rack = NonNullable<World['racks']>[number];
/** A bicycle in its place: which rack, heading, tilt to its left, how far the bars are turned, model and colours. */
export interface Bike { x: number; z: number; a: number; lean: number; steer: number; model: number; paint: string; saddle: string }
/** Models: one steps through the first two; the second has a basket, the fourth has straight bars and no mudguards. */
export const MODELS = 4;

const PAINT = ['#17181a', '#1c1d20', '#202327', '#121416', '#2b2f35', '#1f3a5f', '#27507e', '#5d6670', '#8c9296', '#c9c6bb', '#e2dfd4', '#8a1f22', '#a8322a', '#23513f', '#3f6f62', '#7ba7b8', '#c96a2a', '#6b2f45', '#b7a77e'];
const SADDLE = ['#161617', '#1a1a1c', '#1f1d1c', '#5b3a22', '#7a5230'];
/** From 0 to 1, always the same for the same place. */
const chance = (x: number, z: number, k: number) => { const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };
/** Metres from the middle of a row of hoops to the wheels' middle, and from a hoop to the frames on both its sides. */
export const HOOP = { long: 0.78, high: 0.8, beside: 0.17 };

/** Metres along the row (seen towards its front, to the right) and forwards, to metres of the map. */
export const atRack = (r: Pick<Rack, 'x' | 'z' | 'a'>, u: number, v: number): [number, number] => { const s = Math.sin(r.a), c = Math.cos(r.a); return [r.x + c * u + s * v, r.z - s * u + c * v]; };
/** Where hoops, or slots for a front wheel, stand along the row. */
export const holders = (r: Rack) => { const two = r.k === 0, n = two ? Math.ceil(r.n / 2) : r.n, d = two ? r.d * 2 : r.d; return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * d); };

/** The bicycles in a rack. Some places are empty: more in some racks than in others. */
export function bikesOf(r: Rack): Bike[] {
  const full = 0.45 + 0.45 * chance(r.x, r.z, 1), out: Bike[] = [];
  holders(r).forEach((u, i) => {
    for (const e of r.k === 0 ? [-1, 1] : [0]) {
      const k = 10 + i * 40 + (e + 1) * 13, luck = (j: number) => chance(r.x, r.z, k + j); if (luck(0) > full) continue;
      // At a hoop one may come in from either end, and leans on it; in a slot all face the same way.
      const turned = r.k === 0 && luck(1) < 0.35, by = e * (HOOP.beside + 0.05 * luck(2)), [x, z] = atRack(r, u + by, (luck(3) - 0.5) * (r.k === 0 ? 0.3 : 0.06));
      const rests = r.k === 0 ? e * (0.03 + 0.06 * luck(4)) * (turned ? -1 : 1) : (luck(4) - 0.35) * 0.09, m = luck(5);
      out.push({ x, z, a: r.a + (turned ? Math.PI : 0) + (luck(6) - 0.5) * (r.k === 0 ? 0.09 : 0.05), lean: rests, steer: r.k === 0 ? (luck(7) - 0.5) * 0.9 : (luck(7) - 0.5) * 0.08, model: m < 0.28 ? 0 : m < 0.46 ? 1 : m < 0.74 ? 2 : 3, paint: PAINT[Math.floor(luck(8) * PAINT.length)], saddle: SADDLE[Math.floor(luck(9) * SADDLE.length)] });
    }
  });
  return out;
}

/** The outline of each row, a little inside the ends of its wheels. */
export function rackLines(world: Pick<World, 'racks'>): [number, number][][] {
  return (world.racks ?? []).map((r) => { const u = ((r.n - 1) * r.d) / 2 + 0.15, v = 0.62; return [atRack(r, -u, -v), atRack(r, u, -v), atRack(r, u, v), atRack(r, -u, v), atRack(r, -u, -v)]; });
}
/** What a rack takes of the ground: half its length and half its depth. */
export const footing = (r: Rack): [number, number] => [((r.n - 1) * r.d) / 2 + 0.55, 1.02];
