// How loud a passing car is: swelling as it nears, fading to nothing before it is dropped, and never above the ride itself by much.
import { expect, it } from 'vitest';
import { EARSHOT, passing, tramSound } from '../src/game/sound';

it('lets a car swell and fade without a step', () => {
  for (const v of [0, 4, 11, 14]) {
    let last = passing(EARSHOT, v); expect(last.tyres).toBe(0); expect(last.engine).toBe(0);
    for (let d = EARSHOT - 1; d >= 0; d--) {
      const now = passing(d, v); expect(now.tyres).toBeGreaterThanOrEqual(last.tyres); expect(now.engine).toBeGreaterThanOrEqual(last.engine);
      expect(now.tyres - last.tyres).toBeLessThan(0.1); expect(now.tyres).toBeLessThan(0.5); expect(now.tone).toBeLessThan(2500); last = now;
    }
  }
  expect(passing(5, 1).engine).toBeGreaterThan(passing(5, 1).tyres);
  expect(passing(5, 11).tyres).toBeGreaterThan(passing(5, 11).engine);
});

it('lets a tram roll by low and soft, and hum as it starts', () => {
  for (const v of [0, 3, 10.5]) {
    let last = tramSound(EARSHOT * 1.3, v); expect(last.roll).toBe(0); expect(last.hum).toBe(0);
    for (let d = EARSHOT * 1.3 - 1; d >= 0; d--) { const now = tramSound(d, v); expect(now.roll).toBeGreaterThanOrEqual(last.roll); expect(now.roll - last.roll).toBeLessThan(0.1); expect(now.roll).toBeLessThan(0.5); expect(now.hum).toBeLessThan(0.06); expect(now.pitch * 2.98).toBeLessThan(1000); last = now; }
  }
  expect(tramSound(8, 0).roll).toBe(0); expect(tramSound(8, 0).hum).toBeGreaterThan(0); expect(tramSound(8, 10).roll).toBeGreaterThan(tramSound(8, 3).roll);
});
