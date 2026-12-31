// The areas one can ride in. Only the game and the menus ask here: what builds the world is handed what it needs, so that nothing of one area shows up in another.
import type { Loop } from '../world/sailing';
import type { TramLine } from '../world/trams';
import type { AreaId } from '../world/crossings';
import { toWorld } from '../world/plane';
import type { Area, Sight, Start } from './area';
import { ESPOO } from './espoo';
import { KUUSISAARI } from './kuusisaari';
import { LAUTTASAARI } from './lauttasaari';
import { LEPPAVAARA } from './leppavaara';
import { MUNKKINIEMI } from './munkkiniemi';
import { OTANIEMI } from './otaniemi';
import { TAPIOLA } from './tapiola';

export type { Area, Hand, Scene, Sight, Site, Start } from './area';
export type { AreaId } from '../world/crossings';

/** The sheets made by `tools/map/build.py`. */
export const AREAS: Area[] = [LAUTTASAARI, KUUSISAARI, MUNKKINIEMI, OTANIEMI, LEPPAVAARA, TAPIOLA];
const ALL = [...AREAS, ESPOO];
export const areaBy = (id: AreaId): Area => ALL.find((a) => a.id === id)!;

// The same for the one world, in its own metres. What belongs together there does not ask on which of the maps it was drawn.
const every = <T, U>(pick: (a: Area) => readonly T[] | undefined, put: (t: T, at: (x: number, z: number) => [number, number]) => U): U[] => ALL.flatMap((a) => (pick(a) ?? []).map((t) => put(t, (x, z) => toWorld(a.id, x, z))));
const moved = <T extends { x: number; z: number }>(t: T, at: (x: number, z: number) => [number, number]): T => { const [x, z] = at(t.x, t.z); return { ...t, x, z }; };
/** All places to start from. */
export const STARTS: Start[] = every((a) => a.starts, (s, at) => ({ ...moved(s, at), ...(s.walk && { walk: { way: s.walk.way.map(([x, z]) => at(x, z)), bike: [...at(s.walk.bike[0], s.walk.bike[1]), s.walk.bike[2]] as [number, number, number] } }) }));
export const SIGHTS: Sight[] = every((a) => a.sights, moved);
export const LOOPS: Loop[] = every((a) => a.hand.loops, (l, at) => ({ ...l, p: l.p.map(([x, z]) => at(x, z)) }));
export const SWANS: [number, number, number][] = every((a) => a.hand.swans, ([x, z, n], at) => [...at(x, z), n]);
export const TRAMS: TramLine[] = every((a) => a.hand.trams, (t, at) => ({ ...t, turn: at(t.turn[0], t.turn[1]) }));
export const BELLS: [number, number][] = every((a) => (a.hand.bells ? [a.hand.bells] : []), ([x, z], at) => at(x, z));
/** The start with this id, or else the first one. */
export const startBy = (id: string): Start => STARTS.find((s) => s.id === id) ?? STARTS[0];
