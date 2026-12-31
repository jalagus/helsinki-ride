// Lauttasaari: where rides begin, what is worth stopping at, and everything that is modelled by hand at a place of its own. Positions are in metres from the middle of its map.
import { cafeGlow, cafeThings } from '../world/cafe';
import { bellTower } from '../world/church';
import { Garden } from '../world/flowers';
import { beachThings } from '../world/kasinonranta';
import { LINES, Monuments, SOLID } from '../world/monuments';
import type { Later } from '../world/parts';
import { exerciseStairs, FLOODS, pyrkkaGlow, pyrkkaThings, stairLines } from '../world/pyrkka';
import { Bridges } from '../world/north/bridges';
import { panelLines } from '../world/north/spans';
import type { Loop } from '../world/sailing';
import type { Area, Sight, Start } from './area';

const STARTS: Start[] = [
  { id: 'metro', name: 'Lauttasaari metro', about: 'Streets and shops', x: 32, z: -247, heading: 191 },
  { id: 'bridge', name: 'Lauttasaaren silta', about: 'The bridge to the city', x: 782.5, z: -473.4, heading: 75 },
  { id: 'katajaharju', name: 'Katajaharju', about: 'Quiet north-west', x: -1170, z: -950, heading: 0 },
  { id: 'kotkavuori', name: 'Kotkavuori', about: 'Up to the bare rock', x: 330, z: -613, heading: 134 },
  { id: 'beach', name: 'Kasinonranta', about: 'Beach and sea views', path: true, x: -420, z: 290, heading: 270,
    walk: { way: [[-417, 257], [-428, 252], [-440, 246.6], [-452, 243], [-466, 241.4], [-480, 241.2], [-493, 241], [-505, 243]], bike: [-446, 236, -1.9] } },
  { id: 'vattuniemi', name: 'Vattuniemi', about: 'Southern city blocks', x: 340, z: 620, heading: 180 },
  { id: 'sarkiniemi', name: 'Särkiniemi', about: 'The southern tip', x: 171, z: 1066, heading: 348 },
  { id: 'marina', name: 'Heikkilänaukio', about: 'Boats and harbour', x: 346, z: 98, heading: 192 },
];

// Every fact has the page it was read on beside it; do not add one without.
const BROCHURE = 'https://www.hel.fi/static/ymk/esitteet/lauttasaari-en.pdf', SURVEY = 'https://www.hel.fi/hel2/kaumuseo/rakennusinventoinnit/laru/jakelu/rakennukset/', WIKI = 'https://en.wikipedia.org/wiki/', HAM = 'https://www.hamhelsinki.fi/en/sculptures/';
const SIGHTS: Sight[] = [
  { id: 'church', name: 'Lauttasaari church', x: -550, z: -178, near: 75, fact: 'A church of pale concrete, copper and glass, consecrated in 1958. Its bell tower stands apart from it.', from: 'https://www.finnisharchitecture.fi/lauttasaari-church' },
  { id: 'manor', name: 'Lauttasaari manor', x: -16, z: -196, near: 60, fact: 'The main house dates from 1837, long before the island had a bridge.', from: BROCHURE },
  { id: 'red-villa', name: 'Red villa', x: -7, z: -255, near: 35, fact: 'The oldest building on the island, from the 1790s.', from: 'https://koneensaatio.fi/en/about-us/lauttasaari-manor/' },
  { id: 'lauttis', name: 'Lauttis', x: 82, z: -293, near: 60, fact: 'The shopping centre opened in 2016. The metro runs below it.', from: WIKI + 'Lauttis' },
  { id: 'exchange', name: 'Old telephone exchange', x: 201, z: -259, near: 40, fact: 'Finished in 1938 and designed by Lars Sonck.', from: SURVEY + '09103100320007001.htm' },
  { id: 'haitari', name: 'Haitaritalo', x: 486, z: -257, near: 50, fact: 'The Accordion House was designed in 1938 by Niilo Kokko and Arvo Aalto. The first people moved in in 1940.', from: SURVEY + '09103100030006001.htm' },
  { id: 'mutteri', name: 'Mutteri', x: 733, z: -443, near: 45, fact: 'This tiny café is left over from the days of the ferry.', from: BROCHURE },
  { id: 'bridge', name: 'Lauttasaaren silta', x: 960, z: -512, near: 60, fact: 'The first bridge opened in 1935. Before that, people came by ferry.', from: WIKI + 'Lauttasaari_bridge' },
  { id: 'bjerges', name: 'Villa Bjerges', x: 391, z: -597, near: 40, fact: 'A house of 1937 in a rock garden of walls and terraces.', from: SURVEY + '09103100140001001.htm' },
  { id: 'kotkavuori', name: 'Kotkavuori', x: 440, z: -640, near: 55, fact: 'A water tower 34 metres tall stood on this rock from 1958 until it was taken down in 2015.', from: WIKI + 'Lauttasaari_water_tower' },
  { id: 'myllykallio', name: 'Myllykallio', x: -763, z: -259, near: 50, fact: 'The highest place in Lauttasaari. The anti-aircraft gun is a memorial unveiled in 1980 to those who defended Helsinki.', from: 'https://hamhelsinki.fi/en/sculptures/ilmatorjuntatykki-antiaircraft-gun' },
  { id: 'bird-tower', name: 'Bird tower', x: -807, z: -203, near: 30, fact: 'Look for gulls, cormorants, terns, tufted ducks and goosanders. Get off the bike to climb up.', from: BROCHURE },
  { id: 'graves', name: 'Life cut short', x: -384, z: -128, near: 45, fact: 'The memorial at the soldiers’ graves, from 1973: trees whose branches and roots have been cut off.', from: HAM + 'katkaistu-elama-sankarihauta-life-cut-short-soldiers-grave/' },
  { id: 'fence', name: 'Old stone fence', x: -393, z: -112, near: 30, fact: 'The stone fence on Myllykalliontie is thought to go back as far as the 1500s.', from: 'https://www.myhelsinki.fi/?p=55917' },
  { id: 'bear', name: 'Sitting bear', x: -683, z: 52, near: 30, fact: 'A concrete bear. Nobody knows who made it.', from: HAM + 'istuva-karhu-sitting-bear/' },
  { id: 'apples', name: 'Crab apples of Isokaari', x: -1068, z: -383, near: 60, fact: 'Helsinki’s only road lined with crab apple trees. They flower white and red around Whitsun.', from: BROCHURE },
  { id: 'salin', name: 'Villa Salin', x: -577, z: 296, near: 55, fact: 'A villa by the shore, built in 1901.', from: SURVEY + '09103101020001001.htm' },
  { id: 'kasino', name: 'Kasinonranta', x: -380, z: 178, near: 70, fact: 'The villa community founded after 1912 had its beach here, with a casino.', from: BROCHURE },
  { id: 'chair', name: 'Lookout chair', x: -343, z: 271, near: 25, fact: 'A chair of red granite by Bjarne Lönnroos, set here in 2013 for looking at the sea.', from: 'https://www.hamhelsinki.fi/veistos/nakoalatuoli/' },
  { id: 'police', name: 'Police summer home', x: -1201, z: 506, near: 60, fact: 'The policemen’s own summer place, built in 1954.', from: SURVEY + '09141400010001002.htm' },
  { id: 'kettle', name: 'Giant’s kettle', x: -1319, z: 518, near: 40, fact: 'A small, round hole in the ice-smoothed rock, among the roots of a little fir tree.', from: BROCHURE },
  { id: 'sauna', name: 'Finnish Sauna Society', x: -1438, z: -399, near: 60, fact: 'The society’s own house has stood on Vaskiniemi since 1952.', from: SURVEY + '09141400010001005.htm' },
  { id: 'koivusaari', name: 'Koivusaari metro station', x: -1312, z: -667, near: 60, fact: 'The first metro station in the world under the sea, opened in 2017. Its escalators are 76 metres long.', from: WIKI + 'Koivusaari_metro_station' },
  { id: 'beach', name: 'Veijarivuori beach', x: 175, z: 1228, near: 50, fact: 'A shallow beach of sand and rocks at the southern end of the island.', from: 'https://www.hel.fi/fi/kulttuuri-ja-vapaa-aika/ulkoilu-puistot-ja-luontokohteet/uimarannat/helsingin-uimarannat/veijarivuoren-uimaranta' },
  { id: 'rampart', name: 'Crimean War rampart', x: 418, z: 1284, near: 55, fact: 'A rampart of earth and stone winds through this wood. It was built at the time of the Crimean War.', from: BROCHURE },
  { id: 'gun88', name: 'Veijarivuori gun', x: 573, z: 1220, near: 40, fact: 'An 88 mm anti-aircraft gun like those that stood here in the last war, unveiled in 1994.', from: 'http://www.sotamuistomerkit.fi/sivu.php?id=426' },
  { id: 'rumba', name: 'Rumba', x: 1413, z: -654, near: 55, fact: 'Martti Aiha’s sculpture of black aluminium from 1992 is 15 metres tall.', from: HAM + 'rumba/' },
  { id: 'courthouse', name: 'Courthouse', x: 1251, z: -742, near: 80, fact: 'Built in 1937–40 for the state alcohol company Alko. Gunnar Finne’s relief in clay on the west front, Nectar of Life, is from 1938.', from: WIKI + 'Helsinki_Court_House' },
  { id: 'cable', name: 'Cable Factory', x: 1389, z: -521, near: 70, fact: 'Built between 1939 and 1954 to make cables. Now it is a home for culture, with the Dance House next to it.', from: WIKI + 'Kaapelitehdas' },
];

/** Boats under way. With this wind, legs under sail can go anywhere but between south and west. */
const LOOPS: Loop[] = [
  // Off the beach, and further out.
  { p: [[-690, 640], [-690, 410], [-380, 410], [-385, 545], [-520, 560], [-514, 628]], pace: 1.7, boats: [{ kind: 'dinghy', hull: '#e9ebe8', sail: '#f3f2ec' }, { kind: 'dinghy', hull: '#c8402f', sail: '#f0eee6' }] },
  { p: [[-1160, 1400], [-1130, 760], [-680, 770], [-660, 1120], [-860, 1140], [-855, 1390]], pace: 3.1, boats: [{ kind: 'yacht', hull: '#e9ebe9', night: true, k: 1.2 }, { kind: 'yacht', hull: '#6e3b1f', wooden: true, sail: '#e8dcc0', k: 0.85 }] },
  // South of Särkiniemi.
  { p: [[-420, 2050], [-380, 1590], [330, 1600], [340, 1820], [60, 1840], [68, 2060]], pace: 3.3, boats: [{ kind: 'yacht', hull: '#eceeec', k: 0.8 }, { kind: 'yacht', hull: '#7a1f22', night: true, sail: '#a8583c', k: 0.95 }, { kind: 'yacht', hull: '#1c2024', sail: '#5d646b', k: 1.25 }] },
  // East of Vattuniemi, and the fairway to the city.
  { p: [[790, 1430], [800, 960], [1185, 970], [1200, 1200], [1020, 1210], [1030, 1440]], pace: 3.0, boats: [{ kind: 'yacht', hull: '#eceeec', night: true }, { kind: 'yacht', hull: '#23455c', k: 0.78 }] },
  { p: [[935, 850], [935, 330], [925, -190], [1130, -210], [1190, 180], [1195, 850]], pace: 4.6, boats: [{ kind: 'ferry', hull: '#eef0ee', night: true }] },
  { p: [[1000, 760], [1000, -60], [1080, -80], [1115, 250], [1120, 770]], pace: 7.2, boats: [{ kind: 'cruiser', hull: '#e9ebe9', night: true }, { kind: 'motor', hull: '#7d2a2a' }] },
  // Seurasaarenselkä in the north, and the basin between the bridges.
  { p: [[-790, -990], [-770, -1270], [-160, -1280], [-150, -1140], [-420, -1130], [-414, -985]], pace: 2.7, boats: [{ kind: 'yacht', hull: '#e9ebe9' }, { kind: 'yacht', hull: '#2b4a3a' }] },
  { p: [[150, -1180], [150, -1400], [900, -1400], [900, -1210]], pace: 7.5, boats: [{ kind: 'rib', hull: '#3a3f43' }, { kind: 'cruiser', hull: '#26384a' }] },
  { p: [[850, -665], [825, -865], [960, -880], [975, -660]], pace: 4.2, boats: [{ kind: 'skiff', hull: '#ece8dc' }] },
  // The open sea in the west and the south.
  { p: [[-1895, 1000], [-1880, 262], [-1650, 270], [-1635, 760], [-1775, 765], [-1767, 1000]], pace: 3.2, boats: [{ kind: 'yacht', hull: '#e4d9b8', sail: '#efe6cf', k: 0.82 }, { kind: 'yacht', hull: '#31363a', night: true, k: 1.15 }] },
  { p: [[-1500, 2680], [-1500, 2370], [180, 2370], [180, 2680]], pace: 9, boats: [{ kind: 'grand', hull: '#eef0ee', night: true }, { kind: 'motor', hull: '#1f2d3a' }] },
  { p: [[-1700, 3680], [-1650, 2860], [0, 2880], [20, 3270], [-720, 3290], [-700, 3690]], pace: 3.4, boats: [{ kind: 'yacht', hull: '#eceeec', night: true }, { kind: 'yacht', hull: '#b9c4c8', k: 0.8 }, { kind: 'yacht', hull: '#1d3350', k: 1.2 }, { kind: 'yacht', hull: '#5d2f1a', wooden: true, sail: '#e8dcc0' }] },
  // Big yachts passing the beach and east of the island; people out fishing in small boats.
  { p: [[-1530, 640], [-1250, 760], [-1230, 1450], [-1400, 1450], [-1400, 1000], [-1550, 860]], pace: 5.5, boats: [{ kind: 'grand', hull: '#23303d', night: true }] },
  { p: [[1330, 1080], [1560, 1120], [1650, 1500], [1640, 1950], [1330, 1950]], pace: 7, boats: [{ kind: 'cruiser', hull: '#eceeec' }, { kind: 'grand', hull: '#eef0ee', night: true }] },
  { p: [[-1000, 610], [-800, 610], [-790, 700], [-1010, 700]], pace: 3.2, boats: [{ kind: 'skiff', hull: '#5f7f5a' }] },
  { p: [[980, -400], [1160, -420], [1170, -290], [1000, -290]], pace: 3.4, boats: [{ kind: 'skiff', hull: '#e8e6de' }] },
];

/** Mute swans: a pair at some, a family at others. Bays round the island that are out of the wind. */
const SWAN_HOMES: [number, number, number][] = [[-1020, 325, 2], [-255, -770, 5], [-480, 265, 2], [435, -860, 4], [60, 1270, 2]];
/** A point on each patch large enough for something to play on. */
const PATCHES: [number, number][] = [[-260, -53], [-163, -351], [-176, -251], [-170, -274], [395, 492], [1470, -603], [-532, -102], [425, 543], [1405, -597], [1387, -8], [557, 558], [419, 487], [278, -113], [512, -149], [-1240, -1219], [269, -84], [-1251, -1220], [-173, 225], [-140, 231], [-162, -297], [314, 1299], [-728, -87], [-729, -76], [413, 523]];

export const LAUTTASAARI: Area = {
  id: 'lauttasaari', name: 'Lauttasaari', path: '',
  map: { x: 30, z: -60, across: 3200 },
  starts: STARTS, sights: SIGHTS,
  hand: {
    things: function* () { yield* beachThings(); yield* cafeThings(); yield* pyrkkaThings(); }, glow: (t) => [...cafeGlow(t), ...pyrkkaGlow(t)], rails: stairLines, floods: FLOODS, bells: [-544, -170.5], lines: [...LINES, ...panelLines('lauttasaari')], solid: SOLID, loops: LOOPS, swans: SWAN_HOMES, patches: PATCHES,
    build: [{ at: [-543.95, -170.55], make: bellTower }], chimneys: [[1320, -785, '#8a5d4b'], [212, 364, '#9c6a52']], // both of brown brick
    toilets: [ // `amenity=toilets` in the map; the temporary one at Särkiniemi stands there in summer only
      { at: [-365.4, 158.9], to: [-363.5, 163], doors: 2, roof: 1.4, wall: { r: 'flat' } },
      { at: [145.5, 1144.3], to: [145, 1149], doors: 2 }, { at: [501.8, 1196.5], to: [500.1, 1202], doors: 2 }, { at: [-168.2, 1326.6], to: [-166.1, 1312.6], own: true }, { at: [-1386.5, 265], to: [-1391, 264.4], own: true }, { at: [-1231.9, 576.4], to: [-1236, 576], own: true },
      { at: [167.4, 1202.4], to: [164.6, 1202], cabins: 1 },
    ],
    scenes: [function* ({ terrain, facade, ground }) { const later: Later = {}, m = new Monuments(terrain, facade, ground, later); yield* later.rest!; return m; }, ({ terrain, ground, time }) => new Garden(terrain, ground, time), (site) => new Bridges(site), exerciseStairs],
  },
};
