// Otaniemi and Keilaniemi: where rides begin, what is worth stopping at, and everything that is modelled by hand at a place of its own. Positions are in metres from the middle of this map.
// Keilaniemi, south of z = 180, is in `keilaniemi.ts` and joined to the rest here.
import { otaniemiThings } from '../world/otaniemi/things';
import type { Loop } from '../world/sailing';
import type { Area, Hand, Sight, Start } from './area';
import * as keilaniemi from './keilaniemi';
import { usualCovers, usualScenes } from './usual';

export const STARTS: Start[] = [
  { id: 'otaniemi', name: 'Alvar Aalto park', about: 'Red brick round a green field', path: true, x: 96, z: -440, heading: 0 },
  { id: 'otaniemi-shore', name: 'Otaniemi shore', about: 'A quiet path along Laajalahti', path: true, x: 594, z: -603, heading: 42,
    walk: { way: [[737.2, -780.3], [742.5, -786.2], [746.6, -795.6], [750.0, -810.5], [753.2, -825.6], [752.4, -836]], bike: [750.4, -801, 0.2] } },
  { id: 'otakaari', name: 'Otakaari', about: 'The road round the campus', x: 20, z: -602, heading: 42 },
  { id: 'otaranta', name: 'Otaranta', about: 'Beside the light rail', x: 383, z: 60, heading: 350 },
];

const GROWTH = 'https://www.aalto.fi/en/campus/how-otaniemi-grew-into-a-centre-of-technology-business-and-art', PLAN = 'https://www.aalto.fi/en/campus/alvar-aalto-and-otaniemi-campus';
// Every fact needs the page it was read on beside it; do not add one without.
export const SIGHTS: Sight[] = [
  { id: 'aalto-main', name: 'The old main building', x: 80, z: -450, near: 45, fact: 'Alvar Aalto’s university was completed in 1964. Its red brick recalls the old factories of Finland.', from: PLAN },
  { id: 'harald-herlin', name: 'Harald Herlin Learning Centre', x: 88, z: -375, near: 40, fact: 'The library by Alvar and Elissa Aalto opened its doors in 1969. It took its present name after the renovation of 2016.', from: PLAN },
  { id: 'dipoli', name: 'Dipoli', x: 318, z: -362, near: 45, fact: 'Reima and Raili Pietilä built it of pine, copper and rock in 1966. Only two of its windows are alike.', from: 'https://www.aalto.fi/en/news/did-you-know-these-10-things-about-dipoli' },
  { id: 'kapy', name: 'Käpy', x: 284, z: -380, near: 22, fact: 'A pine cone seven metres tall, made to move. It was unveiled in 1968.', from: 'https://www.aalto.fi/en/news/did-you-know-these-10-things-about-dipoli' },
  { id: 'vare', name: 'Väre and A Bloc', x: -70, z: -430, near: 50, fact: 'The home of the arts and of business, with a shopping centre over the metro station. By Verstas Architects, 2018.', from: GROWTH },
  { id: 'otaniemi-chapel', name: 'Otaniemi chapel', x: 566, z: -862, near: 35, fact: 'The wall behind the altar is glass, and the cross stands outside among the trees. It was rebuilt in 1978 after a fire.', from: 'https://en.wikipedia.org/wiki/Otaniemi_Chapel' },
  { id: 'otaniemi-tower', name: 'Otaniemi water tower', x: -385, z: 45, near: 35, fact: 'Alvar Aalto’s office drew it, and it was built in 1971 and 1972. Twelve pillars carry 6,000 cubic metres of water.', from: 'https://www.senaatti.fi/app/uploads/2018/07/2017_ark-byroo_Espoo_Otaniemen-vesitorni_RHS.pdf' },
  { id: 'otahalli', name: 'Otahalli', x: 405, z: -330, near: 45, fact: 'A sports hall by Alvar Aalto, built for the Olympic Games of 1952.', from: GROWTH },
  { id: 'taffa', name: 'Täffä', x: 297, z: -497, near: 35, fact: 'The house of Teknologföreningen, drawn by Kurt Moberg, was completed in 1966. There is not one right angle in it.', from: 'https://www.aalto.fi/sv/platser/urdsgjallar-teknologforeningen-tf' },
  { id: 'a-grid', name: 'A Grid', x: 165, z: -822, near: 40, fact: 'The old main building of electrical engineering, by Olli Vikstedt, was completed in 1969.', from: 'https://espoo-sv.oncloudos.com/kokous/20261705-4.PDF' },
  { id: 'servin-mokki', name: 'Servin Mökki', x: 545, z: -765, near: 35, fact: 'The students’ hall in the wood is from 1952, by Heikki and Kaija Siren.', from: GROWTH },
  { id: 'teekkari-village', name: 'Teekkari village', x: 470, z: -715, near: 35, fact: 'As soon as the first houses of the student village were ready, athletes of the 1952 Olympics moved in.', from: 'https://en.wikipedia.org/wiki/Otaniemi' },
  { id: 'otaniemi-cairn', name: 'Bronze Age cairn', x: 488, z: -675, near: 25, fact: 'A pile of rocks some 3,000 years old is among the oldest signs of people here.', from: 'https://en.wikipedia.org/wiki/Otaniemi' },
];

/** Boats under way on Laajalahti. */
const LOOPS: Loop[] = [
  { p: [[950, -450], [950, -1100], [1250, -1100], [1300, -450]], pace: 3, boats: [{ kind: 'yacht', hull: '#eceeec', night: true }, { kind: 'yacht', hull: '#5b2a20', wooden: true, sail: '#e8dcc0', k: 0.9 }] },
  { p: [[1440, -1370], [1030, -1380], [1000, -1440], [1030, -1500], [1440, -1500]], pace: 4.5, boats: [{ kind: 'cruiser', hull: '#eceeec', night: true }, { kind: 'motor', hull: '#26384a' }] },
];

const HAND: Hand = {
  toilets: [{ at: [314.7, 1405.6], to: [313.6, 1408.7] }],
  things: otaniemiThings, chimneys: [[28, -772, '#8f9594']],
  covers: (world, t) => usualCovers(world, t), scenes: [...usualScenes], loops: LOOPS, swans: [[-260, -930, 2]],
  trams: [{ line: '15', turn: [216, 509], to: ['Keilaniemi', 'Itäkeskus'] }],
};

/** Two parts of one map as one: lists one after the other, and of what there can only be one, the first. */
function joined(a: Hand, b: Hand): Hand {
  const out: Record<string, unknown> = { ...b, ...a };
  for (const k of Object.keys(b) as (keyof Hand)[]) {
    const p = a[k] as unknown, q = b[k] as unknown;
    if (Array.isArray(p) && Array.isArray(q) && k !== 'bells') out[k] = [...p, ...q];
    else if (typeof p === 'function' && typeof q === 'function') out[k] = (...r: unknown[]) => [...p(...r), ...q(...r)];
  }
  return out as Hand;
}

export const OTANIEMI: Area = {
  id: 'otaniemi', name: 'Otaniemi and Keilaniemi', path: 'otaniemi/',
  map: { x: 0, z: 0, across: 2400 },
  picture: { eye: { x: 1100, y: 1150, z: 2150 }, aim: { x: 120, y: 0, z: -100 } },
  starts: [...STARTS, ...keilaniemi.STARTS], sights: [...SIGHTS, ...keilaniemi.SIGHTS],
  hand: joined(HAND, keilaniemi.HAND),
};
