// Kuusisaari, Lehtisaari and Kaskisaari: where rides begin, what is worth stopping at, and everything that is modelled by hand at a place of its own.
// Positions are in metres from the middle of this map; a point of Lauttasaari's map is at x + 1300, z + 2650 here. This is the place to register things: see `Hand` in area.ts.
import { Bridges } from '../world/north/bridges';
import { Jetties } from '../world/north/jetties';
import { panelLines } from '../world/north/spans';
import { court, didrichsenGlow, DRY, didrichsenLines, didrichsenThings, Pool } from '../world/north/didrichsen';
import { gyllenbergGlow, gyllenbergGround, gyllenbergLines, gyllenbergThings } from '../world/north/gyllenberg';
import { cairn, cairnSign, cairnSolid, mound } from '../world/north/cairn';
import { kenttaGlow, kenttaThings, sportsGround } from '../world/north/kentta';
import { atriumLines } from '../world/north/atrium';
import { bellTower, chapelLines, chapelSteps, yardFence } from '../world/north/lehtisaari';
import { embassyFront, embassyLines } from '../world/north/kuusisaari';
import { lot, NET } from '../world/north/lot';
import { sculptures } from '../world/north/sculptures';
import { stonework } from '../world/north/stonework';
import { boatCovers, capeSteps, shoreLines, Shores } from '../world/north/shores';
import { stoneStrips } from '../world/north/villa';
import type { Loop } from '../world/sailing';
import type { Area, Sight, Start } from './area';

const STARTS: Start[] = [
  { id: 'lehtisaari', name: 'Lehtisaari', about: 'Homes among pines', x: -250, z: -60, heading: 180 },
  { id: 'kuusisaari', name: 'Kuusisaari', about: 'Villas and embassies', x: 300, z: -640, heading: 270 },
  { id: 'kaskisaari', name: 'Kaskisaari', about: 'By the cycle bridge', x: 215, z: 900, heading: 180 },
  { id: 'cape', name: 'Lehtisaari shore', about: 'A quiet walk by the sea', path: true, x: 33, z: 743, heading: 200,
    walk: { way: [[3, 766], [8, 773], [13, 778], [20, 780.6], [28, 782.6], [36, 784], [44, 785.1], [53, 786]], bike: [29, 780.4, -1.75] } },
  { id: 'didrichsen', name: 'Didrichsen', about: 'Art among tall pines', x: 51, z: -413, heading: 326 },
  { id: 'otaniemensilta', name: 'Otaniemi bridge', about: 'Out over the water', x: -700, z: 22, heading: 280 },
];

// Every fact needs the page it was read on beside it; do not add one without.
const SIGHTS: Sight[] = [
  { id: 'didrichsen', name: 'Didrichsen Art Museum', x: 35, z: -473, near: 40, fact: 'A family home from 1957 with a museum wing from 1964. Its first Henry Moore was also the first in Finland.', from: 'https://www.didrichsenmuseum.fi/en/arkkitehtuuri' },
  { id: 'atom-piece', name: 'Atom Piece', x: 27, z: -457, near: 16, fact: 'Henry Moore made this in 1964 as a study for Nuclear Energy, his large sculpture at the University of Chicago.', from: 'https://www.hamhelsinki.fi/veistos/atom-piece-tyoskentelymalli-ydinvoima-teosta-varten/' },
  { id: 'crescendo', name: 'Crescendo', x: 56, z: -417, near: 18, fact: 'A plant of steel by Eila Hiltunen, who also made the Sibelius Monument.', from: 'https://www.hamhelsinki.fi/veistos/crescendo/' },
  { id: 'turbulenssi', name: 'Turbulenssi', x: 80, z: -443, near: 45, fact: 'This sculpture stood by the artist’s studio in Munkkiniemi until it was moved here in 2005.', from: 'https://www.hamhelsinki.fi/veistos/turbulenssi/' },
  { id: 'gyllenberg', name: 'Villa Gyllenberg', x: -203, z: -349, near: 40, fact: 'A home drawn by the architect Matti Finell in 1938, open as a museum since 1980. Its collection has more than 350 works.', from: 'https://fi.wikipedia.org/wiki/Villa_Gyllenberg' },
  { id: 'german-embassy', name: 'German embassy', x: 588, z: -563, near: 35, fact: 'During the Winter War, President Kyösti Kallio lived in a villa that stood here.', from: 'https://fi.wikipedia.org/wiki/Kuusisaari' },
  { id: 'lehtisaari-island', name: 'Lehtisaari', x: -287, z: -30, near: 25, fact: 'For centuries the island was part of the pay of the vicar of Helsinge. Parishes still own most of it.', from: 'https://fi.wikipedia.org/wiki/Lehtisaari' },
  { id: 'cannon-road', name: 'Cannon road', x: -206, z: -262, near: 25, fact: 'In the Crimean War a road for cannons ran over these islands from Munkkiniemi to Lauttasaari. Bats nest in what is left of its stone bridge.', from: 'https://www.hel.fi/static/hkr/julkaisut/2013/LehtiKuusisaari_alsu_netti_2013.pdf' },
  { id: 'neptune', name: 'Neptune', x: -660, z: -33, near: 20, fact: 'Here Neptune is 5 cm wide. The Sun of the same model stands almost 4.5 km away.', from: 'https://www.ursa.fi/aurinkokuntamalli/neptunus.html' },
  { id: 'strait-wreck', name: 'Wreck in the strait', x: 102, z: 780, near: 25, fact: 'The scattered wreck of a wooden ship lies in this strait. Nobody knows how old it is.', from: 'https://www.hel.fi/static/hkr/julkaisut/2013/LehtiKuusisaari_alsu_netti_2013.pdf' },
  { id: 'kylanlahti', name: 'Kylänlahti', x: -110, z: 452, near: 35, fact: 'The oldest settlement in the area, a farm, stood at the head of this bay.', from: 'https://www.hel.fi/static/hkr/julkaisut/2013/LehtiKuusisaari_alsu_netti_2013.pdf' },
  { id: 'mustasaari', name: 'View to Mustasaari', x: 350, z: 936, near: 25, fact: 'The island in the east belongs to the parishes of Helsinki. People go there to swim and to spend the day outdoors.', from: 'https://www.hel.fi/fi/kulttuuri-ja-vapaa-aika/ulkoilu-puistot-ja-luontokohteet/uimarannat/helsingin-uimarannat/mustasaaren-uimaranta' },
  { id: 'lehtisaari-chapel', name: 'Lehtisaari chapel', x: -204, z: 0, near: 24, fact: 'A chapel by the architect Olli Kivinen, finished in 1983. The parish left in 2018, and it is now a day nursery.', from: 'https://commons.wikimedia.org/wiki/File:Lehtisaari_chapel_Helsinki_a.jpg' },
  { id: 'lehtisaari-shops', name: 'Site of the shopping centre', x: -297, z: 10, near: 22, fact: 'A shopping centre from 1967 stood here until it was pulled down in 2025.', from: 'https://en.wikipedia.org/wiki/Lehtisaari_shopping_centre' },
  { id: 'lehtisaari-grave', name: 'Bronze Age grave', x: -304, z: 183, near: 20, fact: 'One of two protected Bronze Age graves on the rocks of Lehtisaari.', from: 'https://www.hel.fi/static/hkr/julkaisut/2013/LehtiKuusisaari_alsu_netti_2013.pdf' },
];

/** Boats under way. With this wind, legs under sail can go anywhere but between south and west. */
const LOOPS: Loop[] = [
  // Laajalahti in the north: yachts in its middle, motorboats east of them.
  { p: [[-560, -960], [-560, -1560], [60, -1560], [70, -1130], [-190, -1120], [-184, -950]], pace: 3, boats: [{ kind: 'yacht', hull: '#e9ebe9', night: true }, { kind: 'yacht', hull: '#2b4a3a', k: 0.85 }] },
  { p: [[180, -960], [150, -1500], [300, -1650], [560, -1450], [640, -1150], [420, -1020]], pace: 5.5, boats: [{ kind: 'cruiser', hull: '#eceeec', night: true }, { kind: 'motor', hull: '#7d2a2a' }] },
  // Between Lehtisaari and Seurasaari.
  { p: [[430, 560], [430, 20], [800, 20], [810, 200], [660, 206], [668, 560]], pace: 2.8, boats: [{ kind: 'yacht', hull: '#eceeec', k: 1.1 }, { kind: 'yacht', hull: '#6e3b1f', wooden: true, sail: '#e8dcc0', k: 0.85 }] },
  { p: [[960, 900], [960, 420], [1130, 425], [1140, 900]], pace: 3, boats: [{ kind: 'yacht', hull: '#23455c', night: true }] },
  { p: [[880, 120], [955, 140], [955, -150], [1060, -480], [880, -440]], pace: 4.5, boats: [{ kind: 'motor', hull: '#1f2d3a', night: true }] },
  { p: [[430, -220], [680, -330], [780, -370], [800, -290], [720, -210], [450, -120]], pace: 5.5, boats: [{ kind: 'rib', hull: '#3a3f43' }] },
  { p: [[80, 520], [170, 470], [230, 500], [160, 580]], pace: 2.4, boats: [{ kind: 'skiff', hull: '#5f7f5a' }] },
  // West and south of Lehtisaari.
  { p: [[-745, 560], [-745, 250], [-610, 250], [-604, 372], [-640, 376], [-634, 560]], pace: 1.8, boats: [{ kind: 'dinghy', hull: '#e9ebe8', sail: '#f3f2ec' }, { kind: 'dinghy', hull: '#c8402f', sail: '#f0eee6' }] },
  { p: [[-470, 960], [-250, 920], [-120, 960], [-130, 1500], [-330, 1560], [-440, 1350]], pace: 5, boats: [{ kind: 'cruiser', hull: '#26384a' }] },
  { p: [[-950, 1010], [-950, 770], [-835, 770], [-830, 1010]], pace: 2.8, boats: [{ kind: 'yacht', hull: '#e4d9b8', sail: '#efe6cf', k: 0.82 }] },
];
/** Mute swans in bays out of the wind. */
const SWANS: [number, number, number][] = [[-60, 470, 4], [-618, 138, 2], [330, 1060, 2]];

export const KUUSISAARI: Area = {
  id: 'kuusisaari', name: 'Kuusisaari and Lehtisaari', path: 'kuusisaari/',
  map: { x: 0, z: 0, across: 2400 },
  picture: { eye: { x: -420, y: 760, z: 1560 }, aim: { x: 190, y: 0, z: -250 } },
  starts: STARTS, sights: SIGHTS,
  hand: {
    things: () => [...didrichsenThings(), ...gyllenbergThings(), ...sculptures(), ...kenttaThings(), cairnSign()],
    build: [{ at: [588, -563], make: embassyFront }, { at: [37, -466], make: court }, { at: [-211, -361], make: gyllenbergGround }, { at: [-206, -7], make: bellTower }, { at: [-215, -6], make: yardFence }, { at: [-210, -14], make: chapelSteps }, { at: [32, 745], make: capeSteps }],
    lines: [...embassyLines(), ...didrichsenLines(), DRY, ...gyllenbergLines(), ...chapelLines(), ...atriumLines(), ...NET.slice(1).map((q, i): [number, number][] => [NET[i], q]), ...panelLines('kuusisaari'), ...shoreLines()],
    loops: LOOPS, swans: SWANS, covers: (world, t) => [...boatCovers(), ...stoneStrips(world, t)],
    solid: cairnSolid(),
    glow: (t) => [...didrichsenGlow(), ...gyllenbergGlow(), ...kenttaGlow(t)],
    scenes: [stonework, ({ terrain, time }) => new Pool(terrain, time), sportsGround, lot, cairn, mound, (site) => new Bridges(site), (site) => new Jetties(site), ({ terrain }) => new Shores(terrain)],
  },
};
