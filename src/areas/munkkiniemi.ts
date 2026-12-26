// Munkkiniemi: where rides begin, what is worth stopping at, and everything that is modelled by hand at a place of its own. Positions are in metres from the middle of this map.
import { munkkiThings } from '../world/munkki/things';
import type { Loop } from '../world/sailing';
import type { Area, Sight, Start } from './area';
import { usualCovers, usualScenes } from './usual';

const STARTS: Start[] = [
  { id: 'munkkiniemi', name: 'Munkkiniemen puistotie', about: 'Beside the trams', path: true, x: 350, z: 128.6, heading: 248 },
  { id: 'saunalahti', name: 'Saunalahti', about: 'A quiet path round the bay', path: true, x: 103, z: 808, heading: 13,
    walk: { way: [[97, 836], [101, 820], [105, 802], [109, 784], [113, 766], [117, 748]], bike: [110.5, 790, 0.2] } },
  { id: 'tamminiemi', name: 'Tamminiemi', about: 'Where a president lived', path: true, x: 392.5, z: 941.6, heading: 95,
    walk: { way: [[399.6, 948], [399.2, 953.5], [400, 959.5], [401.7, 965], [405.3, 970.3], [411, 974.2], [417.5, 976.9], [424, 977.7]], bike: [396.6, 957, 0.2] } },
  { id: 'laajalahti', name: 'Saunalahdentie', about: 'Where the tram turns', x: -149, z: 405, heading: 288 },
  { id: 'munkkivuori', name: 'Munkkivuori', about: 'By the church on the hill', x: -45, z: -854, heading: 122 },
];

// Every fact needs the page it was read on beside it; do not add one without.
const SIGHTS: Sight[] = [
  { id: 'munkkiniemi-manor', name: 'Munkkiniemi manor', x: 322, z: 432, near: 40, fact: 'The middle part dates from 1815. Carl Ludvig Engel drew the wings and the balustrades, finished in 1839.', from: 'https://fi.wikipedia.org/wiki/Munkkiniemen_kartano' },
  { id: 'aalto-house', name: 'The Aalto House', x: 48, z: 132, near: 30, fact: 'Aino and Alvar Aalto finished this home and office for themselves in August 1936.', from: 'https://www.alvaraalto.fi/en/architecture/the-aalto-house/' },
  { id: 'studio-aalto', name: 'Studio Aalto', x: -318, z: -14, near: 32, fact: 'Behind the white wall is a garden shaped like an amphitheatre, where the staff could watch slides shown on the wall.', from: 'https://www.alvaraalto.fi/en/architecture/studio-aalto/' },
  { id: 'tamminiemi-villa', name: 'Tamminiemi', x: 402, z: 945, near: 40, fact: 'A villa from 1904 that was given to the state in 1940 as a home for the president. It is now a museum.', from: 'https://www.kansallismuseo.fi/en/tamminiemi/tamminiemen-historiaa' },
  { id: 'kalastajatorppa', name: 'Kalastajatorppa', x: -165, z: 698, near: 40, fact: 'A café opened in a real fisherman’s cottage here in 1915. After it was enlarged in 1939 the restaurant was the largest in Finland.', from: 'https://fi.wikipedia.org/wiki/Kalastajatorppa' },
  { id: 'pensionaatti', name: 'Munkkiniemi Pension', x: -90, z: 290, near: 45, fact: 'Eliel Saarinen drew it and the terraced houses across the street. Nothing else of his great plan of 1915 for the district was built.', from: 'https://en.wikipedia.org/wiki/Munkkiniemi_Pension' },
  { id: 'munkkiniemi-church', name: 'Munkkiniemi church', x: -103, z: 66, near: 28, fact: 'A church by the architect Pauli Salomaa, completed in 1954.', from: 'https://helsinginseurakunnat.fi/en/munkkiniemenkirkko/artikkelit/dicxkrjn1' },
  { id: 'munkkivuori-church', name: 'Munkkivuori church', x: -12, z: -852, near: 35, fact: 'The church, its bell tower and the parish hall were drawn by the architect Olavi Kantele and finished in 1963.', from: 'https://www.sttinfo.fi/tiedote/72355558/munkkivuoren-kirkon-tontille-suunnitellaan-uutta-asuinrakentamista?lang=fi' },
  { id: 'maaemo', name: 'Maaemo', x: 74, z: 655, near: 55, fact: 'Wäinö Aaltonen’s bronze of a mother sheltering her son was unveiled at the war graves on 5 June 1960.', from: 'https://www.hamhelsinki.fi/veistos/maaemo-suojelee-poikaansa/' },
  { id: 'matti-jaakko', name: 'Matti and Jaakko', x: 470, z: 170, near: 32, fact: 'Two bronze boys wave from the towers where the avenue begins. They were modelled on the builder’s own sons.', from: 'https://www.hamhelsinki.fi/veistos/matti/' },
  { id: 'vapaaheitto', name: 'Vapaaheitto', x: 104, z: -205, near: 28, fact: 'The flight of a ball in steel. Its tip is at 3.05 metres, the height of a basketball ring.', from: 'https://www.hamhelsinki.fi/veistos/vapaaheitto/' },
  { id: 'helsinki-arch', name: 'Helsinki Arch', x: 387, z: 835, near: 25, fact: 'A triumphal arch turned on its back, made by Bernard Kirschenbaum in 1983.', from: 'https://www.hamhelsinki.fi/veistos/helsinki-arch/' },
  { id: 'lyhyt-saari', name: 'Lyhyt saari', x: 805, z: 51, near: 85, fact: 'Kari Cavén planted dwarf pines in a red steel bowl on the footing of an old power pylon. As he wished, nobody tends them.', from: 'https://www.hamhelsinki.fi/veistos/lyhyt-saari/' },
  { id: 'teeta-kahdelle', name: 'Teetä kahdelle', x: 435, z: 761, near: 48, fact: 'Water runs from the samovar over the edge of the table and looks like a lace tablecloth.', from: 'https://www.hamhelsinki.fi/veistos/teeta-kahdelle/' },
  { id: 'lumiukko', name: 'Sulamaton musta', x: 1059, z: -378, near: 40, fact: 'Gediminas Urbonas made this snowman of black granite in 1995. During an exhibition that year it stood before the Ateneum.', from: 'https://www.hamhelsinki.fi/veistos/sulamaton-musta-lumiukko/' },
  { id: 'olen-ita-olen-lansi', name: 'Olen itä olen länsi', x: -1138, z: -914, near: 40, fact: 'Pekka Jylhä’s bird of gilded bronze is fixed by its wing to a red post. The whole is about 5.5 metres high.', from: 'https://www.hamhelsinki.fi/veistos/olen-ita-olen-lansi/' },
  { id: 'kohtaaminen', name: 'Kohtaaminen', x: 703.5, z: 496.2, near: 40, fact: 'Three pieces of red granite by Ukri Merikanto. They stood in the courtyard of Forum until they were moved here in 2007.', from: 'https://www.hamhelsinki.fi/veistos/kohtaaminen-2/' },
];

/** Boats under way. With this wind, legs under sail can go anywhere but between south and west. */
const LOOPS: Loop[] = [
  { p: [[-740, 700], [-740, 80], [-1000, -60], [-1085, 40], [-1070, 690]], pace: 3, boats: [{ kind: 'yacht', hull: '#e9ebe9', night: true }, { kind: 'yacht', hull: '#5b2a20', wooden: true, sail: '#e8dcc0', k: 0.9 }] },
  { p: [[-590, 285], [-500, 350], [-470, 560], [-500, 750], [-580, 790], [-640, 690], [-640, 400]], pace: 4.5, boats: [{ kind: 'motor', hull: '#26384a', night: true }] },
  { p: [[-1400, 200], [-1400, -260], [-1210, -260], [-1200, 200]], pace: 2.2, boats: [{ kind: 'dinghy', hull: '#e9ebe8', sail: '#f3f2ec' }, { kind: 'dinghy', hull: '#c8402f', sail: '#f0eee6' }] },
  { p: [[90, 1240], [200, 1250], [240, 1370], [170, 1510], [50, 1500], [20, 1370]], pace: 4, boats: [{ kind: 'cruiser', hull: '#eceeec', night: true }] },
];
/** Mute swans in bays out of the wind. */
const SWANS: [number, number, number][] = [[255, 880, 2], [-300, 540, 2]];

export const MUNKKINIEMI: Area = {
  id: 'munkkiniemi', name: 'Munkkiniemi', path: 'munkkiniemi/',
  map: { x: 0, z: 0, across: 2400 },
  picture: { eye: { x: -420, y: 760, z: 1560 }, aim: { x: 100, y: 0, z: -250 } },
  starts: STARTS, sights: SIGHTS,
  hand: {
    toilets: [{ at: [597.6, 1069.4], to: [596.6, 1072.8], wall: { m: 'metal', c: '#3d5a45', r: 'flat', k: ['sheet', '#8f9694'] } }],
    things: munkkiThings, covers: (world, t) => usualCovers(world, t), scenes: [...usualScenes], loops: LOOPS, swans: SWANS,
    trams: [{ line: '4', turn: [-120, 412], to: ['Munkkiniemi', 'Katajanokka'] }, { line: '10', turn: [945, -1108], to: ['Pikku Huopalahti', 'Kirurgi'] }],
  },
};
