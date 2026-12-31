import { describe, expect, it } from 'vitest';
import { STEP, yieldTo } from '../src/game/life';

const north = (d: number) => ({ x: 0, z: d, dx: 0, dz: 1 }), size: [number, number] = [3, 1.2];
const rider = (x: number, z: number, vx: number, vz: number) => Array.from({ length: 11 }, (_, k) => ({ x: x + vx * k * STEP, z: z + vz * k * STEP }));

describe('a driver', () => {
  it('slows down for a rider about to cross', () => { expect(yieldTo(8, 8, north, rider(-16, 16, 8, 0), size)).toBeLessThan(8); expect(yieldTo(2, 8, north, rider(-6, 6, 6, 0), size)).toBeLessThan(8); });
  it('does not set out across the way behind somebody who may slow down', () => { // or the car ends up standing across it
    const near = rider(-16, 12, 6, 0); expect(yieldTo(8, 8, north, near, size)).toBe(8); expect(yieldTo(8, 8, north, near, size, 0, [0, 0], 0.9, true)).toBeLessThan(5);
  });
  it('clears the way when the rider comes up fast from behind on its line', () => { expect(yieldTo(4, 4, north, rider(0, -14, 0, 7), size)).toBe(8); });
  it('drives on when the rider keeps ahead, is past, or comes much later', () => {
    expect(yieldTo(8, 8, north, rider(-2, 20, 0, 8), size)).toBe(8); expect(yieldTo(8, 8, north, rider(6, 16, 8, 0), size)).toBe(8); expect(yieldTo(8, 8, north, rider(-60, 16, 8, 0), size)).toBe(8);
  });
});
