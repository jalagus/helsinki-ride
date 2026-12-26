// Which model draws which building of Keilaniemi, by the names given in tools/map/keilaniemi.py.
import type { Mesher } from '../buildings';
import type { Building } from '../data';
import type { Terrain } from '../terrain';
import { DRESS, office } from './offices';
import { hut, keilalampi, substation, villa } from './places';
import { finago, keilasatama, kone, portti, seaside } from './towers';

export const KEILANIEMI: Record<string, (m: Mesher, b: Building, t: Terrain) => void> = {
  'Finago Tower': finago, 'Kone Building': kone, 'Keilasatama 5': keilasatama, 'Keilaniemen Portti': portti, 'Keilaniementori 3': seaside, Keilalampi: keilalampi, 'Keilaniemen sähköasema': substation, 'Karhusaaren huvila': villa, Laguuni: hut,
  ...Object.fromEntries(Object.keys(DRESS).map((n) => [n, office])),
};
