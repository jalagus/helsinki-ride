// Level slabs of concrete by area, where the survey has only lumps: it caught what stood on them, not the slab. They stand in for the ground (`Terrain.parks`), as skate places do.
import type { World } from './data';
import type { Park, Spot } from './skate';

const PADS: Record<string, { o: Spot[]; y: number }[]> = {
  // The quay of the coal harbour's unloading pier (`coalPier.ts`), after the city's aerial photo: it is level and pale, and 13 m wide.
  lauttasaari: [{ y: 2.85, o: [[1400.9, -308.1], [1407.9, -296], [1462.9, -323.2], [1456.8, -336.2], [1416.6, -316.4]] }],
};
export const pads = (world: Pick<World, 'area'>): Park[] => (PADS[world.area ?? 'lauttasaari'] ?? []).map(({ o, y }) => ({ of: 'concrete', flat: true, o, low: [], floor: () => y, deck: () => y, rims: [] }));
