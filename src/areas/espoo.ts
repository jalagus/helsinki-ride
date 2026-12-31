// Espoo as a whole, drawn roughly from open data: where rides begin there. Positions are in metres from the middle of this sheet. Places that were made with care have a sheet, and a module, of their own.
import { DRAFT } from '../world/crossings';
import type { Area, Start } from './area';
import { usualCovers, usualScenes } from './usual';

const STARTS: Start[] = [
  { id: 'haukilahti', name: 'Haukilahti', about: 'Down to the sea and along it', x: 3698, z: 8500, heading: 355 },
  { id: 'olari', name: 'Olari', about: 'Paths between blocks of flats', path: true, x: 1256, z: 6938, heading: 299 },
  { id: 'matinkyla', name: 'Matinkylä', about: 'Straight through the middle', x: 1953, z: 8259, heading: 292 },
  { id: 'matinkyla-shore', name: 'Matinkylä shore', about: 'A park path near the sea', path: true, x: 1998, z: 9307, heading: 255 },
  { id: 'soukka', name: 'Soukka', about: 'Up and down among tall houses', x: -2099, z: 10286, heading: 268 },
  { id: 'kivenlahti', name: 'Kivenlahti', about: 'Above the bay', x: -4014, z: 8913, heading: 223 },
  { id: 'espoonlahti', name: 'Espoonlahti', about: 'A main street with cycle paths', x: -2816, z: 9191, heading: 43 },
  { id: 'kauklahti', name: 'Kauklahti', about: 'A road under a wooded hill', x: -5953, z: 4653, heading: 228 },
  { id: 'espoon-keskus', name: 'Espoon keskus', about: 'The square by the railway', path: true, x: -2765, z: 3078, heading: 111 },
  { id: 'kauniainen', name: 'Kauniainen', about: 'The path through the town', path: true, x: 1312, z: 2313, heading: 282 },
  { id: 'viherlaakso', name: 'Viherlaakso', about: 'Up a quiet street', x: 1644, z: 395, heading: 325 },
  { id: 'oittaa', name: 'Oittaa', about: 'The south end of Lake Bodom', x: -2622, z: -821, heading: 134 },
  { id: 'bodom', name: 'Bodom', about: 'Fields and woods north of the lake', x: -538, z: -3697, heading: 105 },
  { id: 'kalajarvi', name: 'Kalajärvi', about: 'The quiet north', x: 1948, z: -8049, heading: 80 },
  { id: 'nuuksio', name: 'Nuuksio', about: 'Forest hills and long climbs', x: -8184, z: -7031, heading: 351 },
];

export const ESPOO: Area = { id: DRAFT, name: 'Espoo', path: 'espoo/', map: { x: 0, z: 0, across: 6000 }, starts: STARTS, sights: [], hand: { scenes: [...usualScenes], covers: usualCovers } };
