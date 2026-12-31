// What was stored on an earlier visit must never keep the game from starting.
import { expect, it } from 'vitest';
import { checked, DEFAULTS } from '../src/game/settings';

it('keeps good settings and drops what it does not know', () => {
  expect(checked({ quality: 'low', riderKg: 82, jersey: '#2f9e58', extra: 1 })).toEqual({ ...DEFAULTS, quality: 'low', fitted: true, riderKg: 82, jersey: '#2f9e58' });
  expect(checked({ quality: 'low', fitted: false })).toMatchObject({ quality: 'low', fitted: false }); expect(checked({ riderKg: 82 }).fitted).toBe(false);
  expect(checked({ quality: 'best', daylight: 'sunset', start: 'moon', mode: 3, camera: null, riderKg: NaN, sound: 7, life: 'yes', aurora: 1, jersey: 'red' })).toEqual(DEFAULTS);
  for (const bad of [null, 3, 'x', []]) expect(checked(bad)).toEqual(DEFAULTS);
});
