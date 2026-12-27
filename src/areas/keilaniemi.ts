// Keilaniemi and Karhusaari: the part of Otaniemi's map south of z = 180. `otaniemi.ts` adds what is here to its own. Positions are in metres from the middle of that map.
import { court, COURT_LINES, flights, FOOTBRIDGE, footbridge, lagoon, MOUTH_LINES, mouths, cellar, pins, raft, sail, TERRACE, terrace } from '../world/keilaniemi/places';
import type { Loop } from '../world/sailing';
import type { Hand, Sight, Start } from './area';

export const STARTS: Start[] = [
  { id: 'keilaniemi', name: 'Keilaniemi', about: 'Glass towers by the bay', x: 150, z: 668, heading: 8 },
  { id: 'keilalahti', name: 'Keilalahti shore', about: 'A quiet walk by the water', path: true, x: 150, z: 1230, heading: 340, walk: { way: [[153, 1250], [150, 1238], [146, 1226], [141.5, 1214], [137, 1202], [132.5, 1190]], bike: [146, 1238, 0.4] } },
  { id: 'karhusaari', name: 'Karhusaari', about: 'An old villa among oaks', path: true, x: 417, z: 1552, heading: 355 },
];

// Every fact needs the page it was read on beside it; do not add one without.
export const SIGHTS: Sight[] = [
  { id: 'finago-tower', name: 'Finago Tower', x: 190, z: 722, near: 55, fact: 'Built in 1976 as the head office of the oil company Neste. At 84 metres it was the tallest building in Finland for 30 years.', from: 'https://en.wikipedia.org/wiki/Accountor_Tower' },
  { id: 'keilaniementori', name: 'Keilaniementori', x: 148, z: 745, near: 30, fact: 'This square from 2020 took the place of the top floor of the tower’s car park.', from: 'https://www.finnisharchitecture.fi/projects/keilaniemi-square-and-pavilions' },
  { id: 'keilaniemi-metro', name: 'Keilaniemi metro station', x: 128, z: 645, near: 30, fact: 'Open since November 2017. Above the platform hangs Light Weave, a work of 280 tubes of light by Tommi Grönlund and Petteri Nisunen.', from: 'https://tinoselic.github.io/groenlund-nisunen/projects/2016/light_weave' },
  { id: 'keilaniemi-tram', name: 'End of line 15', x: 207, z: 478, near: 30, fact: 'The light rail line that runs across the city from the east has ended here since October 2023.', from: 'https://fi.wikipedia.org/wiki/Keilaniemi' },
  { id: 'nokia-house', name: 'Nokia House', x: 108, z: 1262, near: 70, fact: 'Nokia’s head office from 1997, by the architects Helin & Siitonen.', from: 'https://www.finnisharchitecture.fi/projects/nokia-house' },
  { id: 'keilaniemen-portti', name: 'Keilaniemen Portti', x: 30, z: 1020, near: 60, fact: 'An office finished in September 2026, clad in wood. Its roof falls from 16 storeys to one.', from: 'https://www.sttinfo.fi/tiedote/72293458' },
  { id: 'ervi-village', name: 'Holiday village', x: 505, z: 600, near: 45, fact: 'Aarne Ervi drew a holiday village for the staff of a bank here, with 50 cabins and two saunas. The restaurant is from 1951.', from: 'https://fi.wikipedia.org/wiki/Keilaniemi' },
  { id: 'karhusaari-villa', name: 'Villa Karhusaari', x: 470, z: 1587, near: 65, fact: 'A villa for Nicolas Sinebrychoff, by Karl August Wrede, who had just come back from Italy. In 1943 it played a Roman villa in a film.', from: 'https://en.wikipedia.org/wiki/Karhusaari_Art_Centre' },
];

/** Boats under way on Keilalahti and south of it. */
const LOOPS: Loop[] = [
  { p: [[470, 802], [500, 940], [600, 880], [740, 880], [860, 640], [750, 650], [690, 802]], pace: 5, boats: [{ kind: 'cruiser', hull: '#eceeec', night: true }, { kind: 'motor', hull: '#23455c' }] },
  { p: [[620, 1290], [620, 965], [735, 965], [745, 1290]], pace: 2.8, boats: [{ kind: 'yacht', hull: '#eceeec', night: true }, { kind: 'yacht', hull: '#2f4d63', k: 0.85 }] },
];

/** Without `usualScenes` and `usualCovers`, which are given once for the whole map. */
export const HAND: Hand = {
  build: [
    { at: FOOTBRIDGE.a, make: footbridge }, { at: [148, 754], make: pins }, { at: [170, 699], make: cellar }, { at: [161, 748], make: court }, { at: [-157, 1274], make: (m, t) => sail(m, t, -157, 1274, 0.5) }, { at: [350, 1380], make: lagoon }, { at: [565, 320], make: raft }, { at: [20, 700], make: mouths }, { at: [104, 556], make: terrace }, { at: [130, 740], make: flights },
  ],
  lines: [...COURT_LINES, ...MOUTH_LINES, TERRACE],
  loops: LOOPS, swans: [[215, 1345, 2]],
};
