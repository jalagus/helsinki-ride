// The world is surveyed in sheets that overlap. A place in the world is given in the metres of the first one; each sheet keeps its own metres and is only set off (`OFFSET` in crossings.ts).
// A seam says which of two sheets a place is taken from when they are joined into one world (tools/map/merge.py), so that every house, tree and square metre of ground is there once. The game itself knows nothing of seams.
import { AREA_IDS, type AreaId, DRAFT, OFFSET } from './crossings';

type Spot = readonly [number, number];
/** Half the width of each sheet; `plane.test.ts` compares it with the files. */
export const HALF: Record<AreaId, number> = { lauttasaari: 1600, kuusisaari: 1200, munkkiniemi: 1200, otaniemi: 1600, leppavaara: 1600, tapiola: 1600, espoo: 15000 };
/** The part of each sheet that was made with care, from x, z to x, z in its own metres. Beyond it the draft knows better, where it has a block. Read by merge.py: one line each. */
export const KNOWN: Record<Exclude<AreaId, typeof DRAFT>, readonly [number, number, number, number]> = {
  lauttasaari: [-1600, -1600, 1600, 1600],
  kuusisaari: [-790, -1200, 1200, 1200],
  munkkiniemi: [-1200, -1200, 1200, 1200],
  otaniemi: [-700, -1600, 900, 1600],
  leppavaara: [-1600, -1600, 1600, 1600],
  tapiola: [-1600, -1600, 1600, 1600],
};
/**
 * Where two sheets are joined, in the world's metres. Who looks along the line has `left` on the left.
 * A line may lie anywhere, on land too, where both sheets have the same and at least 12 m more. Lay it along streets, water and open ground, not through houses.
 */
export const SEAMS: { left: AreaId; right: AreaId; line: Spot[] }[] = [
  { left: 'kuusisaari', right: 'lauttasaari', line: [[-1700, -1580], [0, -1580]] },
  { left: 'kuusisaari', right: 'otaniemi', line: [[-1892, -3900], [-1892, -3082], [-2028, -2722], [-2051, -2618], [-2092, -2322], [-2092, -1922], [-2002, -1862], [-2002, -1400]] },
  { left: 'munkkiniemi', right: 'kuusisaari', line: [[-496, -3900], [-496, -3412], [-414, -3378], [-414, -3200]] },
  { left: 'munkkiniemi', right: 'otaniemi', line: [[-1350, -4400], [-1350, -3200]] },
  { left: 'otaniemi', right: 'lauttasaari', line: [[-1420, -1000], [-1420, -1700]] },
  { left: 'otaniemi', right: 'tapiola', line: [[-3449, -3600], [-3449, -3257], [-3560, -3083], [-3497, -2929], [-3461, -2828], [-3386, -2686], [-3386, -2500], [-3413, -2421], [-3371, -2314], [-3364, -2157], [-3264, -1457], [-3264, -1100]] },
  { left: 'munkkiniemi', right: 'leppavaara', line: [[-938, -5750], [-938, -5200]] },
];

export const toWorld = (id: AreaId, x: number, z: number): [number, number] => [x - OFFSET[id][0], z - OFFSET[id][1]];
export const fromWorld = (id: AreaId, x: number, z: number): [number, number] => [x + OFFSET[id][0], z + OFFSET[id][1]];
/** Whether a sheet reaches a place in the world, `rim` metres inside its edge. */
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

type Finished = (typeof AREA_IDS)[number];
const knows = (id: Finished, x: number, z: number) => { const [u, v] = fromWorld(id, x, z), [x0, z0, x1, z1] = KNOWN[id]; return u >= x0 && u < x1 && v >= z0 && v < z1; };

/** The sheet a place in the world is taken from, or null beyond all of them. `draft` tells whether the draft has a block there, `among` which finished sheets there are: a world may lack some that are still being made. */
export function ownerAt(x: number, z: number, draft?: (x: number, z: number) => boolean, among: readonly Finished[] = AREA_IDS): AreaId | null {
  if (draft?.(x, z) && !among.some((id) => knows(id, x, z))) return DRAFT;
  const here = among.filter((id) => covers(id, x, z)); if (here.length < 2) return here[0] ?? null;
  const loses = (id: (typeof here)[number]) => SEAMS.some((s) => { if (s.left !== id && s.right !== id) return false; const other = s.left === id ? s.right : s.left; return (here as AreaId[]).includes(other) && sideOf(s.line, x, z) > 0 !== (s.left === id); });
  return here.find((id) => !loses(id)) ?? here[0];
}
