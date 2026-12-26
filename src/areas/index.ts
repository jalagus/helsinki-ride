// The areas one can ride in. Only the game and the menus ask here: what builds the world is handed what it needs, so that nothing of one area shows up in another.
import { type AreaId, areaOf } from '../world/crossings';
import type { Area, Start } from './area';
import { KUUSISAARI } from './kuusisaari';
import { LAUTTASAARI } from './lauttasaari';
import { MUNKKINIEMI } from './munkkiniemi';
import { OTANIEMI } from './otaniemi';

export type { Area, Hand, Scene, Sight, Site, Start } from './area';
export type { AreaId } from '../world/crossings';

export const AREAS: Area[] = [LAUTTASAARI, KUUSISAARI, MUNKKINIEMI, OTANIEMI];
export const areaBy = (id: AreaId): Area => AREAS.find((a) => a.id === id)!;
/** The area a loaded map belongs to. */
export const areaHere = (world: { area?: string }): Area => areaBy(areaOf(world));
/** The start with this id in an area, or else its first one. */
export const startIn = (a: Area, id: string): Start => a.starts.find((s) => s.id === id) ?? a.starts[0];
