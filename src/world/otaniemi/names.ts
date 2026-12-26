// Which model draws which building of the campus, by the names given in tools/map/otaniemi.py.
import type { Mesher } from '../buildings';
import type { Building } from '../data';
import type { Terrain } from '../terrain';
import { agrid, seven } from './agrid';
import { campus, DRESS } from './campus';
import { metroHall } from './houses';
import { stand } from './stand';
import { student } from './student';
import { taffa } from './taffa';
import { waterTower } from './tower';

export const OTANIEMI: Record<string, (m: Mesher, b: Building, t: Terrain) => void> = { 'Otaniemen vesitorni': waterTower, 'Urheilukentän katsomo': stand, 'Aalto-yliopiston metroasema': metroHall,
  'Otakaari 5': agrid, 'Otakaari 7': seven, 'Otakaari 15': student, Urdsgjallar: taffa,
  Kulkuaukko: () => {}, // a part over a way that its house draws (`PASSAGES` with `hand` in tools/map/otaniemi.py)
  ...Object.fromEntries(Object.keys(DRESS).map((n) => [n, campus])) };
