// General models that a new area takes as they are: what the map lists of these kinds is drawn by nobody else. Lauttasaari has older ones of its own in `Props`.
import { Bridges } from '../world/north/bridges';
import { Jetties } from '../world/north/jetties';
import { stonework } from '../world/north/stonework';
import { stoneStrips } from '../world/north/villa';
import { Ponds } from '../world/ponds';
import type { Hand } from './area';

/** Walls of natural stone, jetties, bridges with a model of their own (`north/spans.ts`, which knows them in every map) and the water of ponds: put these first among the area's `scenes`. */
export const usualScenes: NonNullable<Hand['scenes']> = [stonework, (site) => new Jetties(site), (site) => new Bridges(site), ({ world, time }) => new Ponds(world, time)];
/** Crushed stone along the foot of houses: part of the area's `covers`. */
export const usualCovers: NonNullable<Hand['covers']> = stoneStrips;
