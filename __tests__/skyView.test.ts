// Light passes beneath what hangs over ground one can walk on, and stops at houses that stand.
import { expect, it } from 'vitest';
import { passable } from '../src/world/skyView';
import { SOLID } from '../src/world/surfaces';

it('is open beneath a porch, not inside a house', () => {
  const half = 4, wide = 8, ground = new Uint8Array(wide * wide).fill(1), at = (x: number, z: number) => Math.floor(z / 2) * half + Math.floor(x / 2);
  for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++) ground[z * wide + x] = SOLID; // a house in one corner
  ground[4 * wide + 4] = SOLID; ground[6 * wide + 0] = ground[6 * wide + 1] = SOLID; // one post, and half a square of wall
  const open = passable(ground, half, half);
  expect([open[at(0, 0)], open[at(2, 2)]]).toEqual([0, 0]); expect(open[at(6, 0)]).toBe(255);
  expect(open[at(4, 4)]).toBe(255); expect(open[at(0, 6)]).toBe(0);
});
