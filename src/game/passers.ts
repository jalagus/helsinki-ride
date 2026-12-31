// Who is out for a walk: made-up people, no two alike.
import type { Rides } from './bikeModel';
import type { Look } from './person';
import type { Manner } from './pedestrian';

const PEOPLE: [Look, Partial<Manner>][] = [
  [{ f: 0, top: 'tee', bottom: 'jeans', style: 'swept', skin: '#d3a07f', hair: '#4a3120', eyes: '#54708a', topColour: '#8f3b33', second: '#d9d3c4', bottomColour: '#2c3d59', shoe: '#d6d4cd', pattern: 3, beard: 0.35, tall: 1.01, face: { jaw: 3, chin: 2.5, nose: 1, long: 2, bones: 1.5 } }, { swing: 1.05 }],
  [{ f: 1, top: 'coat', bottom: 'slim', style: 'long', extra: 'tote', skin: '#e2b496', hair: '#8a5a33', eyes: '#5b6f4a', topColour: '#a98a63', second: '#3a3733', bottomColour: '#1b1d24', shoe: '#2b2624', soleColour: '#4a433c', bag: '#3f342b', face: { jaw: -4, chin: -3, nose: -3, cheek: 2.5, long: -4, bones: -1, lips: 1.5 } }, { sway: 1.15, swing: 0.8, quiet: 'left' }],
  [{ f: 0, top: 'shirt', bottom: 'chinos', style: 'crop', skin: '#7b4d33', hair: '#120d0a', eyes: '#33211a', topColour: '#c9d3dc', second: '#3f5f86', bottomColour: '#7d6b50', shoe: '#5a3a26', soleColour: '#2a2320', pattern: 2, beard: 0.7, tall: 1.04, limb: 1.02, face: { jaw: 3.5, wings: 4, lips: 3, nose: -1.5, long: -1.5, bones: 3, hook: -1.5 } }, { bounce: 1.05 }],
  [{ f: 1, top: 'blouse', bottom: 'skirt', style: 'bob', skin: '#dba888', hair: '#241812', eyes: '#4a3424', topColour: '#e4ded0', second: '#6a7f94', bottomColour: '#35506b', shoe: '#e2dfd8', pattern: 1, tall: 0.98, face: { jaw: -2, chin: -4, nose: -2.5, cheek: 5, long: -5, bones: 3 } }, { sway: 1.2 }],
  [{ f: 0, top: 'jacket', bottom: 'chinos', style: 'fringe', cap: false, skin: '#d9a78b', hair: '#9a9791', eyes: '#66798a', topColour: '#4a5a4c', second: '#20262b', bottomColour: '#4b4a47', shoe: '#33302d', soleColour: '#1f1d1b', age: 1, beard: 0.55, stout: 1.13, tall: 0.97, face: { jaw: 1, chin: 2, nose: 6, wings: 3, cheek: -5, brow: 3, long: 4.5, hook: 3, jowl: 5 } }, { swing: 0.7, bounce: 0.8, lean: 0.05, toes: 0.20, sway: 0.8 }],
  [{ f: 1, top: 'hoodie', bottom: 'slim', style: 'tail', extra: 'pack', skin: '#c98f6b', hair: '#1c1410', eyes: '#3a2719', topColour: '#6f8f7d', second: '#e8e4da', bottomColour: '#23262e', shoe: '#c8543c', bag: '#c79a3a', tall: 1.0, hold: 'right', face: { jaw: -3, chin: -1, wings: 2, lips: 3, cheek: 2, long: -2.5, hook: -2, bones: 2 } }, { bounce: 1.1 }],
  [{ f: 0, top: 'tee', bottom: 'shorts', style: 'curls', cap: false, skin: '#a56f4b', hair: '#1d1410', eyes: '#3b271a', topColour: '#e3e1da', second: '#27496d', bottomColour: '#4e5a4b', shoe: '#2d3a4d', pattern: 1, beard: 0.15, tall: 0.99, limb: 0.97, face: { jaw: -4, chin: 4, nose: 4, cheek: -4, jut: 2.5, long: 3.5, hook: 3.5, bones: -2 } }, { swing: 1.1, toes: 0.14 }],
  [{ f: 1, top: 'jacket', bottom: 'jeans', style: 'bun', skin: '#e6bda2', hair: '#a9a49b', eyes: '#5d7f93', topColour: '#8d2f3a', second: '#20262b', bottomColour: '#3a4a63', shoe: '#75706a', age: 0.8, stout: 1.09, tall: 0.96, face: { jaw: 2, chin: -1, nose: 3, wings: 2, cheek: -3, long: -1, jowl: 6, hook: 1.5 } }, { sway: 0.9, swing: 0.75, bounce: 0.85, lean: 0.03 }],
  [{ f: 0, top: 'hoodie', bottom: 'jeans', style: 'crop', cap: true, extra: 'pack', skin: '#e0b192', hair: '#a07a48', eyes: '#5f86a0', topColour: '#39424f', second: '#e8e4da', bottomColour: '#1f2836', shoe: '#e6e3dc', bag: '#23272e', capColour: '#26364f', beard: 0.1, tall: 1.03, stout: 0.97, face: { jaw: -3, chin: -3, nose: -1.5, wings: 1, cheek: 4.5, long: -4, brow: -1.5 } }, { swing: 0.9, lean: 0.02 }],
];

/** The `k`th of them, with their way of walking. */
export function passer(k: number): [Look, Manner] {
  const [look, manner] = PEOPLE[k % PEOPLE.length];
  return [look, { sway: 1, swing: 1, bounce: 1, lean: 0, toes: 0.10, from: k * 7.3 + 1, ...manner }];
}

/** The rider off the bike, still in their kit. */
export const kit = (jersey: string): Look => ({ f: 0, top: 'kit', bottom: 'bibs', style: null, gloves: true, skin: '#c29c8a', hair: '#3a281b', eyes: '#4a3424', topColour: jersey, second: '#ffffff', bottomColour: '#17191d', sock: '#e9e9e6', shoe: '#dcdcd8', soleColour: '#1a1c20', pattern: 4, beard: 0.45, limb: 1.02 });
/** And without the helmet, out for a stroll. */
export const strolling: Look = { ...kit('#1f6feb'), style: 'crop', gloves: false };

const RIDERS: Rides[] = [
  { helmet: '#23272d', hair: '#4a3120', beard: 0.2, bike: '#7d1f22' }, { skin: '#d9a98a', hair: '#8a5a33', helmet: '#c94f3d', tail: true, beard: 0, bike: '#e4e2da', socks: '#23262b' },
];
export const cyclist = (k: number): Rides => RIDERS[k % RIDERS.length];

/** Someone cycling in their everyday clothes. They wear pieces that the walkers wear too, so no shapes are made for them. */
export interface Townie { look: Look; bike: string; saddle?: string; basket?: boolean; helmet?: string }
const TOWN: Townie[] = [
  { bike: '#2f5d50', basket: true, look: { f: 1, top: 'blouse', bottom: 'jeans', style: 'bob', skin: '#e0b094', hair: '#6b4326', eyes: '#54708a', topColour: '#b9553f', second: '#e8dfcf', bottomColour: '#33445e', shoe: '#e2dfd8', tall: 1.02, face: { nose: 1.5, cheek: 1, jaw: -1 } } },
  { bike: '#1c1e22', helmet: '#d8d5cb', saddle: '#1b1c1e', look: { f: 0, top: 'jacket', bottom: 'chinos', style: 'crop', helmet: true, skin: '#cf9f80', hair: '#3a2a1e', eyes: '#5a4632', topColour: '#2f4a66', second: '#20262b', bottomColour: '#6e604c', shoe: '#4a3426', beard: 0.6, face: { nose: 3, chin: 1, wings: 1 } } },
  { bike: '#8a9aa3', look: { f: 0, top: 'hoodie', bottom: 'jeans', style: 'swept', skin: '#dcae90', hair: '#8b6a42', eyes: '#66798a', topColour: '#8a7f6c', second: '#e8e4da', bottomColour: '#23314a', shoe: '#d6d4cd', beard: 0.15, tall: 1.02, face: { jaw: -2, nose: -1, lips: 2, chin: 2 } } },
];
/** Those who cycle in turn: 0 and 3 race, the rest just go somewhere. */
export const townie = (k: number): Townie | null => [null, TOWN[0], TOWN[1], null, TOWN[2]][k % 5];
export const TOWNIES = TOWN.map((t) => t.look);
/** The share of everybody who is about on Low. The rest are not even made there, until the quality is raised. */
export const FEW = 0.5;
export const some = (n: number, few: boolean) => (few ? Math.ceil(n * FEW) : n);
