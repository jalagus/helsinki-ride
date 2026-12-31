// A short ride over a fortieth of the ways of every map, by the same means as tools/ride.mjs, which rides them all and also lists what is wrong with the map itself.
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { rideAll } from '../tools/riding';
import { BUILT } from './maps';

const MAPS = process.env.MAPS ?? fileURLToPath(new URL('../public/map', import.meta.url));
describe.each(BUILT.map((a) => a.id))('riding in %s', (id) => {
  it('is smooth, and what the trainer feels never jumps', () => {
    const { hits, km } = rideAll(id, MAPS, 1, 40), of = (k: string) => hits.filter((h) => h.k === k).map((h) => `${h.x}, ${h.z}: ${h.v} on ${h.n}`);
    expect(km).toBeGreaterThan(1);
    // Steps in the ground may be there; the gradient sent to the trainer must not show them.
    expect(of('trainer')).toEqual([]); expect(of('jerk')).toEqual([]); expect(of('whip')).toEqual([]);
    for (const k of ['wet', 'never done', 'stops', 'in house', 'set down under a deck']) expect(of(k), k).toEqual([]);
  }, 120_000); // some 10 s when the machine has nothing else to do
});
