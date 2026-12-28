// All areas as one world. A place in the world is given in Lauttasaari's metres; each area keeps its own metres and is only set off (`OFFSET` in crossings.ts).
// Neighbouring maps overlap. There a seam says which of the two a place belongs to, so that every house, tree and square metre of ground is there once.
import { AREA_IDS, type AreaId, OFFSET } from './crossings';
import type { Terrain } from './terrain';

type Spot = readonly [number, number];
/** Half the width of each area's map; `plane.test.ts` compares it with the files. */
export const HALF: Record<AreaId, number> = { lauttasaari: 1600, kuusisaari: 1200, munkkiniemi: 1200, otaniemi: 1600 };
/**
 * Where two maps meet, in the world's metres. Who looks along the line has `left` on the left, and `leads` is what the signs call each side for those who come from the other.
 * A line may lie anywhere, on land too, where both maps have the same and at least 12 m more; it is crossed wherever there is something to stand on (`brink.ts`). Lay it along streets, water and open ground, not through houses.
 */
export const SEAMS: { left: AreaId; right: AreaId; leads: [string, string]; line: Spot[] }[] = [
  { left: 'kuusisaari', right: 'lauttasaari', leads: ['Kaskisaari and Lehtisaari', 'Lauttasaari'], line: [[-1700, -1580], [0, -1580]] },
  { left: 'kuusisaari', right: 'otaniemi', leads: ['Lehtisaari and Kuusisaari', 'Otaniemi and Keilaniemi'], line: [[-1892, -3900], [-1892, -3082], [-2028, -2722], [-2051, -2618], [-2092, -2322], [-2092, -1922], [-2002, -1862], [-2002, -1400]] },
  { left: 'munkkiniemi', right: 'kuusisaari', leads: ['Munkkiniemi', 'Kuusisaari'], line: [[-496, -3900], [-496, -3412], [-414, -3378], [-414, -3200]] },
  { left: 'munkkiniemi', right: 'otaniemi', leads: ['Munkkiniemi', 'Otaniemi and Keilaniemi'], line: [[-1350, -4400], [-1350, -3200]] },
  { left: 'otaniemi', right: 'lauttasaari', leads: ['Otaniemi and Keilaniemi', 'Lauttasaari'], line: [[-1420, -1000], [-1420, -1700]] },
];

export const toWorld = (id: AreaId, x: number, z: number): [number, number] => [x - OFFSET[id][0], z - OFFSET[id][1]];
export const fromWorld = (id: AreaId, x: number, z: number): [number, number] => [x + OFFSET[id][0], z + OFFSET[id][1]];
/** Whether an area's map reaches a place in the world, `rim` metres inside its edge. */
export const covers = (id: AreaId, x: number, z: number, rim = 0) => { const [u, v] = fromWorld(id, x, z); return Math.max(Math.abs(u), Math.abs(v)) < HALF[id] - rim; };

/** Which side of a line a point is on: above 0 on the left (x east, z south). The ends of the line go on for ever. */
export function sideOf(line: readonly Spot[], x: number, z: number): number {
  let best = Infinity, side = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, raw = ((x - ax) * dx + (z - az) * dz) / l;
    const t = Math.max(i === 1 ? -Infinity : 0, Math.min(i === line.length - 1 ? Infinity : 1, raw)), d = Math.hypot(ax + dx * t - x, az + dz * t - z), s = dx * (az - z) + dz * (x - ax);
    // At a corner two pieces are equally near: the one that sees the point more from the side knows better.
    if (d < best - 1e-6 || (d < best + 1e-6 && Math.abs(s) / Math.sqrt(l) > Math.abs(side))) { best = Math.min(best, d); side = s / Math.sqrt(l); }
  }
  return side;
}

/** The area a place in the world belongs to, or null beyond all maps. */
export function ownerAt(x: number, z: number): AreaId | null {
  const here = AREA_IDS.filter((id) => covers(id, x, z)); if (here.length < 2) return here[0] ?? null;
  const loses = (id: AreaId) => SEAMS.some((s) => { if (s.left !== id && s.right !== id) return false; const other = s.left === id ? s.right : s.left; return here.includes(other) && sideOf(s.line, x, z) > 0 !== (s.left === id); });
  return here.find((id) => !loses(id)) ?? here[0];
}

/** Metres beyond a seam at which someone counts as gone over. Coming back it is as far on the other side, so nobody is sent to and fro. */
export const PAST = 5;
/** The area someone at this place of an area's map has gone over into, if any. */
export function crossed(id: AreaId, x: number, z: number): AreaId | null {
  const [u, v] = toWorld(id, x, z); if (!AREA_IDS.some((q) => q !== id && covers(q, u, v))) return null;
  const own = ownerAt(u, v); if (!own || own === id) return null; const s = SEAMS.find((q) => (q.left === id && q.right === own) || (q.right === id && q.left === own));
  return s && Math.abs(sideOf(s.line, u, v)) >= PAST ? own : null;
}
/** What the signs in one area call the way into another. */
export const leadsTo = (id: AreaId, to: AreaId): string => { const s = SEAMS.find((q) => (q.left === id && q.right === to) || (q.right === id && q.left === to))!; return s.leads[s.left === to ? 0 : 1]; };

/** The ground of all areas that are loaded, asked for in the world's metres. */
export class Lands {
  private readonly lands = new Map<AreaId, Terrain>();
  add(id: AreaId, terrain: Terrain) { this.lands.set(id, terrain); }
  remove(id: AreaId) { this.lands.delete(id); }
  has(id: AreaId) { return this.lands.has(id); }
  /** The ground at a place and its area's own metres there; null where nothing is loaded. While its owner is missing, a neighbour that reaches there stands in. */
  at(x: number, z: number): { id: AreaId; terrain: Terrain; x: number; z: number } | null {
    const own = ownerAt(x, z), id = own && this.lands.has(own) ? own : AREA_IDS.find((q) => this.lands.has(q) && covers(q, x, z)); if (!id) return null;
    const [u, v] = fromWorld(id, x, z); return { id, terrain: this.lands.get(id)!, x: u, z: v };
  }
  ground(x: number, z: number): number | null { const p = this.at(x, z); return p && p.terrain.ground(p.x, p.z); }
  surface(x: number, z: number): number | null { const p = this.at(x, z); return p && p.terrain.surface(p.x, p.z); }
  /** What wheels stand on, bridges included, for someone at height `y`. */
  ride(x: number, z: number, y: number): number | null { const p = this.at(x, z); return p && p.terrain.ride(p.x, p.z, y); }
}
