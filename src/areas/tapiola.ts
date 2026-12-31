// Tapiola in Espoo: where rides begin and what is worth stopping at. Positions are in metres from the middle of this sheet.
import type { Area, Sight, Start } from './area';
import { usualCovers, usualScenes } from './usual';

const STARTS: Start[] = [
  { id: 'tapiola', name: 'Tapiola', about: 'By the central tower', path: true, x: 742.6, z: -202.3, heading: 254 },
  { id: 'silkkiniitty', name: 'Silkkiniitty', about: 'Along the great meadow', path: true, x: 743.2, z: -654.2, heading: 260 },
  { id: 'otsolahti', name: 'Otsolahti', about: 'The path by the bay', path: true, x: 1208.9, z: -0.2, heading: 0 },
  { id: 'tapiola-church-path', name: 'Tapiola church', about: 'From the church to the centre', path: true, x: 901.1, z: -246.9, heading: 254 },
];

// Every fact needs the page it was read on beside it; do not add one without. More about each place, for whoever models it: docs/landmarks-espoo.md.
const SIGHTS: Sight[] = [
  { id: 'keskustorni', name: 'Tapiola central tower', x: 657, z: -209, near: 40, fact: 'Aarne Ervi’s tower of 1958–1961 is 49 metres high. The top floor, set back from the others, was once a café with a view.', from: 'https://fi.wikipedia.org/wiki/Tapiolan_keskustorni' },
  { id: 'keskusallas', name: 'The central pool', x: 736, z: -274, near: 60, fact: 'Aarne Ervi drew most of the buildings round this pool.', from: 'https://fi.wikipedia.org/wiki/Tapiola' },
  { id: 'tapiola-church', name: 'Tapiola church', x: 894, z: -272, near: 40, fact: 'Aarno Ruusuvuori’s church of 1965 is in the main a cube of concrete. It has no tower.', from: 'https://fi.wikipedia.org/wiki/Tapiolan_kirkko' },
  { id: 'tapiola-pool', name: 'Tapiola swimming hall', x: 803, z: -379, near: 50, fact: 'Aarne Ervi’s hall of 1965 is protected. It has been shut since 2016, and its renovation and extension began in 2025.', from: 'https://www.espoo.fi/en/news/2025/06/renovation-and-extension-tapiola-swimming-pool-have-started' },
  { id: 'espoo-cultural-centre', name: 'Espoo Cultural Centre', x: 640, z: -309, near: 45, fact: 'By the architect Arto Sipinen, from 1989. Two halls and a library share the house.', from: 'https://finnisharchitecture.fi/espoo-cultural-centre' },
  { id: 'weegee', name: 'WeeGee', x: 91, z: -394, near: 70, fact: 'Aarno Ruusuvuori drew it as a printing works for Weilin+Göös. Now the art museum EMMA and other museums are in it.', from: 'https://www.finnisharchitecture.fi/projects/the-weegee-exhibition-centre' },
  { id: 'futuro', name: 'Futuro', x: 65, z: -446, near: 40, fact: 'A round house of plastic by Matti Suuronen, in the yard of WeeGee.', from: 'https://www.myhelsinki.fi/en/see-and-do/sights/exhibition-centre-weegee' },
  { id: 'tapiola-garden', name: 'Hotel Tapiola Garden', x: 817, z: -240, near: 40, fact: 'Aarne Ervi’s hotel by the pool, from 1974.', from: 'https://fi.wikipedia.org/wiki/Tapiola' },
  { id: 'mantytorni', name: 'Mäntytorni', x: 1052, z: -448, near: 40, fact: 'A white tower of eleven storeys.', from: 'https://fi.wikipedia.org/wiki/Tapiola' },
  { id: 'taskumattitalot', name: 'Taskumattitalot', x: 127, z: -85, near: 50, fact: 'Houses by Viljo Revell on Jousenkaari, built in 1959–1961.', from: 'https://fi.wikipedia.org/wiki/Tapiola' },
  { id: 'ainoa', name: 'Ainoa', x: 560, z: 40, near: 60, fact: 'A shopping centre opened in 2013. Streets run beneath it.', from: 'https://fi.wikipedia.org/wiki/Tapiola' },
  { id: 'silkkiniitty-meadow', name: 'Silkkiniitty', x: 740, z: -642, near: 60, fact: 'The great meadow of Tapiola. Geese graze here.', from: 'https://fi.wikipedia.org/wiki/Tapiola' },
];

export const TAPIOLA: Area = {
  id: 'tapiola', name: 'Tapiola', path: 'tapiola/',
  map: { x: 0, z: 0, across: 3200 },
  starts: STARTS, sights: SIGHTS,
  hand: { scenes: [...usualScenes], covers: usualCovers,
    // Neither end of the line is here: they turn where the tracks leave to the north, so that every tram says where it goes.
    trams: [{ line: '15', turn: [906.5, -1598], to: ['Itäkeskus', 'Keilaniemi'] }] },
};
