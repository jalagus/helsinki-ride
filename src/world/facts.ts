// What can only be worked out with the whole world at hand, of which the game never has more than the part round the player. `tools/facts.mjs` does it once, after the world has been put together.
import type { Home } from '../game/waterfowl';
import type { KnownLanes } from '../game/lane';
import type { Far } from './farShore';
import type { P2 } from './shapes';
import { BASE } from './base';
import { unpacked } from './tileFile';

export interface Facts {
  /** Ways, by number in the world's list, where cyclists or walkers would run into something; and for cars the ways and directions that lead nowhere, as twice the number, and one more against the line. */
  shut: { bike: number[]; foot: number[]; car: number[] };
  /** What `RoadGraph` found out about each way (`known` there). */
  ways: string;
  /** Where on each street a cyclist rides, for the streets that were measured. */
  lanes: KnownLanes;
  /** Where the birds on the water live. */
  homes: Home[];
  piers: P2[][];
  /** Roofs that a camera behind the rider could end up in: from and to which height. */
  canopies: { low: number; high: number; p: P2[] }[];
  /** From where each sight looks its best: a place to ride from, and which way. */
  views: Record<string, [x: number, z: number, heading: number]>;
  /** The land beyond the world, and by `spot` the places where it begins: height of ground and street, and whether the ground is green (1) or paved (-1). */
  far: Far; rim: Record<string, [ground: number | null, street: number | null, kind?: number]>;
}
/** The name of a place in `rim`. */
export const spot = (x: number, z: number) => `${Math.round(x * 10)},${Math.round(z * 10)}`;

export async function loadFacts(stamp: string): Promise<Facts> {
  const res = await fetch(`${BASE}world/facts.json.gz?v=${stamp}`); if (!res.ok) throw new Error(`Could not load the world's facts (${res.status})`);
  return JSON.parse(new TextDecoder().decode(await unpacked(await res.blob()))) as Facts;
}
