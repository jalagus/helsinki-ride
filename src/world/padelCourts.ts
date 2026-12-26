// Padel courts whose places, colour and surroundings are read from the city's aerial photo (5 cm), by area. Elsewhere `padel.ts` takes them from the map.
import type { Courts } from './padel';

const BLUE = '#2a5fb6', GREEN = '#4c7348', A = -0.68;
export const PADEL: Record<string, Courts> = {
  // North of the running track at Lahnalahdentie: three blue courts with green turf between them, mapped as one place with three outlines.
  lauttasaari: {
    courts: [{ x: -752.35, z: -811.6, a: A, c: BLUE }, { x: -741.3, z: -802.75, a: A, c: BLUE }, { x: -730.1, z: -794.1, a: A, c: BLUE }],
    mats: [[[-742.1, -816.3], [-739, -813.8], [-751.6, -798.1], [-754.7, -800.7]], [[-731.1, -807.6], [-727.9, -805.1], [-740.4, -789.4], [-743.6, -791.4]], [[-750.1, -822.7], [-752.9, -825], [-760.3, -816], [-759.7, -811.6], [-758.8, -811.8]], [[-723.6, -794.2], [-722.7, -793.3], [-730.3, -783.8], [-731.4, -784.4]]].map((o) => ({ o: o as [number, number][], c: GREEN })),
    benches: [[-745.1, -812.1, A], [-743.5, -808.3, A], [-751.4, -804.2, A], [-748.5, -802, A], [-734, -803.4, A], [-731.1, -801.1, A], [-740.3, -795.4, A], [-737.3, -793.4, A]],
  },
};
