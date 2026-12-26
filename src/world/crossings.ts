// The mapped areas as places on one plane, and the bridges that lead from one to the next. Each area is a map of its own with its origin in its middle;
// whoever rides over the line drawn across a joining bridge goes on at the same spot in the other map. No names of things here, only geometry: see src/areas/.
import type { World } from './data';

export const AREA_IDS = ['lauttasaari', 'kuusisaari', 'munkkiniemi', 'otaniemi'] as const;
export type AreaId = (typeof AREA_IDS)[number];
/** What to add to a point of Lauttasaari to have it in this area, metres. */
export const OFFSET: Record<AreaId, readonly [number, number]> = { lauttasaari: [0, 0], kuusisaari: [1300, 2650], munkkiniemi: [200, 4550], otaniemi: [2900, 2700] };
/** Which area a map is of. The first one says nothing about it. */
export const areaOf = (world: { area?: string }): AreaId => AREA_IDS.find((id) => id === world.area) ?? 'lauttasaari';
/** A point of one area as a point of another. */
export const carried = (from: AreaId, to: AreaId, x: number, z: number): [number, number] => [x + OFFSET[to][0] - OFFSET[from][0], z + OFFSET[to][1] - OFFSET[from][1]];

export interface Crossing {
  to: AreaId;
  /** Where it leads, as the signs say. */
  name: string;
  /** Middle of the line that is crossed, and the way out over it. */
  at: [number, number]; out: [number, number];
  /** Metres to each side that still count: enough for the carriageway and the paths beside it. */
  beside: number;
  /** The bridge itself. */
  way: [[number, number], [number, number]];
}
/** Bridges by their ends in Lauttasaari's metres. `line` is how far from the first end the map changes, going out and coming back: the two are apart, so that nobody who has just arrived is sent back. */
const BRIDGES = [
  { name: 'Laukkaluodonpolku', a: [-1004.71, -1544.74], b: [-991.88, -1627.86], from: 'lauttasaari', to: 'kuusisaari', line: [40, 20], beside: 6, leads: ['Kaskisaari and Lehtisaari', 'Lauttasaari'] },
  { name: 'Kuusisaarentie, Otaniemi', a: [-2090, -2608.5], b: [-2020, -2626.3], from: 'otaniemi', to: 'kuusisaari', line: [54, 27], beside: 11, leads: ['Lehtisaari and Kuusisaari', 'Otaniemi and Keilaniemi'] },
  { name: 'Kuusisaarentie', a: [-397.2, -3377.6], b: [-316.8, -3404.2], from: 'kuusisaari', to: 'munkkiniemi', line: [55, 30], beside: 11, leads: ['Munkkiniemi', 'Kuusisaari'] },
] as const;

export const CROSSINGS = Object.fromEntries(AREA_IDS.map((id) => [id, BRIDGES.flatMap((q): Crossing[] => {
  if (q.from !== id && q.to !== id) return [];
  const back = q.to === id, l = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]), u = [(q.b[0] - q.a[0]) / l, (q.b[1] - q.a[1]) / l], s = q.line[back ? 1 : 0], k = back ? -1 : 1, here = (x: number, z: number) => carried('lauttasaari', id, x, z);
  return [{ to: back ? q.from : q.to, name: q.leads[back ? 1 : 0], beside: q.beside, at: here(q.a[0] + u[0] * s, q.a[1] + u[1] * s), out: [u[0] * k, u[1] * k], way: [here(q.a[0], q.a[1]), here(q.b[0], q.b[1])] }];
})])) as Record<AreaId, Crossing[]>;

const PAST = 80; // metres beyond the line that still count
/** The crossing whose line someone at this point is over, if any. */
export const crossed = (area: AreaId, x: number, z: number) => CROSSINGS[area].find(({ at, out, beside }) => { const dx = x - at[0], dz = z - at[1], on = dx * out[0] + dz * out[1]; return on > 0 && on < PAST && Math.abs(dx * out[1] - dz * out[0]) < beside; });
/** The nearest crossing within `reach` metres. */
export const nearing = (area: AreaId, x: number, z: number, reach = 400) => CROSSINGS[area].map((c) => ({ c, d: Math.hypot(c.at[0] - x, c.at[1] - z) })).filter((q) => q.d < reach).sort((a, b) => a.d - b.d)[0]?.c;

/** A map leaves out ways that run over its edge, and with them the joining bridge. Lay it back from the way that ends at its foot. */
export function bridged<W extends Pick<World, 'nodes' | 'edges' | 'area'> & Partial<Pick<World, 'bridges'>>>(world: W): W {
  for (const { way: [a, b], at } of CROSSINGS[areaOf(world)]) {
    const near = (e: World['edges'][number]) => e.p.some(([x, z], i) => { if (!i) return false; const [u, v] = e.p[i - 1], dx = x - u, dz = z - v, t = Math.max(0, Math.min(1, ((at[0] - u) * dx + (at[1] - v) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(u + dx * t - at[0], v + dz * t - at[1]) < 4; });
    if (world.edges.some(near)) continue;
    const away = (n: number) => Math.min(...[a, b].map(([x, z]) => Math.hypot(world.nodes[n][0] - x, world.nodes[n][1] - z))), foot = world.edges.flatMap((e) => [e.a, e.b].map((n) => ({ n, e, d: away(n) }))).sort((p, q) => p.d - q.d)[0]; if (!foot || foot.d > 3) continue;
    const p = world.nodes[foot.n], end = Math.hypot(p[0] - a[0], p[1] - a[1]) < 3 ? b : a, d = world.bridges?.findIndex((q) => q.p.some(([x, z]) => Math.hypot(x - at[0], z - at[1]) < 12)) ?? -1;
    world.nodes.push([...end]); world.edges.push({ a: foot.n, b: world.nodes.length - 1, p: [[...p], [...end]], k: foot.e.k, w: foot.e.w, ...(foot.e.n && { n: foot.e.n }), ...(d >= 0 && { d }) });
  }
  return world;
}
