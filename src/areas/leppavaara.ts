// Leppävaara in Espoo: where rides begin and what is worth stopping at. Positions are in metres from the middle of this sheet.
import type { Area, Sight, Start } from './area';
import { usualCovers, usualScenes } from './usual';

const STARTS: Start[] = [
  { id: 'leppavaara', name: 'Leppävaara', about: 'By the station', path: true, x: -1211.3, z: -52.4, heading: 182 },
  { id: 'alberga', name: 'Alberga manor', about: 'Through the manor park', path: true, x: -1192.2, z: 452.9, heading: 80 },
  { id: 'kersantinpolku', name: 'Kersantinpolku', about: 'A cycle path to the south', path: true, x: -969.2, z: 521, heading: 181 },
  { id: 'fortress-wood', name: 'Fortress wood', about: 'Old earthworks among the trees', path: true, x: 279.6, z: -867.3, heading: 265 },
];

// Every fact needs the page it was read on beside it; do not add one without. More about each place, for whoever models it: docs/landmarks-espoo.md.
const SIGHTS: Sight[] = [
  { id: 'sello', name: 'Sello', x: -1291, z: 30, near: 60, fact: 'A shopping centre by Helin & Co, opened in parts in 2003, 2005 and 2008. It has five floors.', from: 'https://fi.wikipedia.org/wiki/Sello_(kauppakeskus)' },
  { id: 'ratsutori', name: 'Ratsutori', x: -1323, z: 94, near: 40, fact: 'The square before the main entrance of Sello. The library and the concert hall Sellosali stand beside it.', from: 'https://fi.wikipedia.org/wiki/Sello_(kauppakeskus)' },
  { id: 'leppavaara-station', name: 'Leppävaara station', x: -1237, z: -127, near: 50, fact: 'Trains stop here, and light rail line 15 beside Sello.', from: 'https://fi.wikipedia.org/wiki/Lepp%C3%A4vaara' },
  { id: 'panorama-tower', name: 'Panorama Tower', x: -1194, z: -3, near: 45, fact: 'An office tower of 17 floors, finished in 2008.', from: 'https://fi.wikipedia.org/wiki/Lepp%C3%A4vaara' },
  { id: 'leppavaaran-torni', name: 'Leppävaaran Torni', x: -1223, z: -272, near: 45, fact: 'A tower of flats from 2010, 68 metres high, with 21 floors.', from: 'https://fi.wikipedia.org/wiki/Lepp%C3%A4vaara' },
  { id: 'sellonhuippu', name: 'Sellonhuippu', x: -1522, z: -80, near: 45, fact: 'A tower of 17 floors, finished in 2011.', from: 'https://fi.wikipedia.org/wiki/Lepp%C3%A4vaara' },
  { id: 'albergan-kartano', name: 'Alberga manor', x: -1216, z: 447, near: 45, fact: 'Built in 1874–1876 for the sugar manufacturer Feodor Kiseleff, and known as Sokerilinna, the sugar castle.', from: 'https://fi.wikipedia.org/wiki/Albergan_kartano' },
  { id: 'leppavaara-church', name: 'Leppävaara church', x: -1398, z: -878, near: 45, fact: 'A brick church by the architect Olli Kuusi, from 1979.', from: 'https://fi.wikipedia.org/wiki/Lepp%C3%A4vaara' },
  { id: 'vermo', name: 'Vermo', x: 374, z: 352, near: 80, fact: 'A trotting track from 1977, on the border of Espoo and Helsinki.', from: 'https://fi.wikipedia.org/wiki/Lepp%C3%A4vaara' },
  { id: 'krepost-sveaborg', name: 'Krepost Sveaborg', x: 280, z: -862, near: 40, fact: 'Remains of the sea fortress of Helsinki lie in these woods. They were dug in round the First World War.', from: 'https://fi.wikipedia.org/wiki/Lepp%C3%A4vaara' },
];

export const LEPPAVAARA: Area = {
  id: 'leppavaara', name: 'Leppävaara', path: 'leppavaara/',
  map: { x: 0, z: 0, across: 3200 },
  starts: STARTS, sights: SIGHTS,
  hand: { scenes: [...usualScenes], covers: usualCovers,
    // Neither end of the line is here: they turn where the tracks leave to the south, so that every tram says where it goes.
    trams: [{ line: '15', turn: [-1191.5, 1598], to: ['Keilaniemi', 'Itäkeskus'] }] },
};
