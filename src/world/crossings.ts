// The sheets in which the world is surveyed, each with its origin in its middle. No names of things here, only geometry: see src/areas/.
import type { World } from './data';

export const AREA_IDS = ['lauttasaari', 'kuusisaari', 'munkkiniemi', 'otaniemi', 'leppavaara', 'tapiola'] as const;
/** The sheet that draws the whole of Espoo roughly, from open data alone. Every other sheet goes before it. */
export const DRAFT = 'espoo';
export type AreaId = (typeof AREA_IDS)[number] | typeof DRAFT;
/** What to add to a point of Lauttasaari to have it in this sheet, metres. */
export const OFFSET: Record<AreaId, readonly [number, number]> = { lauttasaari: [0, 0], kuusisaari: [1300, 2650], munkkiniemi: [200, 4550], otaniemi: [2900, 2700], leppavaara: [2400, 6800], tapiola: [4800, 2000], espoo: [9600, 8400] };
/** Which sheet a map is. The first one says nothing about it. */
export const areaOf = (world: { area?: string }): AreaId => world.area === DRAFT ? DRAFT : AREA_IDS.find((id) => id === world.area) ?? 'lauttasaari';
/** A point of one sheet as a point of another. */
export const carried = (from: AreaId, to: AreaId, x: number, z: number): [number, number] => [x + OFFSET[to][0] - OFFSET[from][0], z + OFFSET[to][1] - OFFSET[from][1]];

/** Bridges between two maps, by their ends in Lauttasaari's metres. Only for laying them back (below): where one goes over is for the seams to say. */
const BRIDGES: { a: [number, number]; b: [number, number]; maps: [AreaId, AreaId] }[] = [
  { a: [-1004.71, -1544.74], b: [-991.88, -1627.86], maps: ['lauttasaari', 'kuusisaari'] }, // Laukkaluodonpolku
  { a: [-2090, -2608.5], b: [-2020, -2626.3], maps: ['otaniemi', 'kuusisaari'] }, // Kuusisaarentie, from Otaniemi
  { a: [-397.2, -3377.6], b: [-316.8, -3404.2], maps: ['kuusisaari', 'munkkiniemi'] }, // Kuusisaarentie, to Munkkiniemi
];
/** The bridges on the edge of a sheet, in its own metres. */
export const bridgesOf = (id: AreaId): [[number, number], [number, number]][] => BRIDGES.filter((q) => q.maps.includes(id)).map((q) => [carried('lauttasaari', id, ...q.a), carried('lauttasaari', id, ...q.b)]);

/** A map leaves out ways that run over its edge, and with them the joining bridge. Lay it back from the way that ends at its foot. */
export function bridged<W extends Pick<World, 'nodes' | 'edges' | 'area'> & Partial<Pick<World, 'bridges'>>>(world: W): W {
  for (const [a, b] of bridgesOf(areaOf(world))) {
    const at = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const near = (e: World['edges'][number]) => e.p.some(([x, z], i) => { if (!i) return false; const [u, v] = e.p[i - 1], dx = x - u, dz = z - v, t = Math.max(0, Math.min(1, ((at[0] - u) * dx + (at[1] - v) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(u + dx * t - at[0], v + dz * t - at[1]) < 4; });
    if (world.edges.some(near)) continue;
    const away = (n: number) => Math.min(...[a, b].map(([x, z]) => Math.hypot(world.nodes[n][0] - x, world.nodes[n][1] - z))), foot = world.edges.flatMap((e) => [e.a, e.b].map((n) => ({ n, e, d: away(n) }))).sort((p, q) => p.d - q.d)[0]; if (!foot || foot.d > 3) continue;
    const p = world.nodes[foot.n], end = Math.hypot(p[0] - a[0], p[1] - a[1]) < 3 ? b : a, d = world.bridges?.findIndex((q) => q.p.some(([x, z]) => Math.hypot(x - at[0], z - at[1]) < 12)) ?? -1;
    world.nodes.push([...end]); world.edges.push({ a: foot.n, b: world.nodes.length - 1, p: [[...p], [...end]], k: foot.e.k, w: foot.e.w, ...(foot.e.n && { n: foot.e.n }), ...(d >= 0 && { d }) });
  }
  return world;
}
