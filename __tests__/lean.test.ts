import { describe, expect, it } from 'vitest';
import { Leaning } from '../src/gpu/lean';

describe('how large the largest pictures are', () => {
  const full = new Leaning(false, 'ultra').now;
  it('leaves High and Ultra as they are', () => { expect(new Leaning(false, 'high').now).toBe(full); expect(full).toMatchObject({ sky: 6144, surfaces: false, trees: false, leaves: false, bars: false, lists: Infinity }); });
  it('makes them smaller only once a quality has held, for the game tries several at its first start', () => {
    const l = new Leaning(false, 'high'); l.follow('low', 100); l.follow('low', 109); expect(l.now).toBe(full); l.follow('medium', 109.5); l.follow('low', 110); l.follow('low', 119); expect(l.now).toBe(full); l.follow('low', 121); expect(l.now.sky).toBe(3072);
  });
  it('makes them larger at once', () => { const l = new Leaning(false, 'low'); l.follow('ultra', 1); expect(l.now).toBe(full); });
  it('keeps everything large when asked to, for comparing', () => { const l = new Leaning(true, 'low'); l.follow('low', 1); l.follow('low', 100); expect(l.now).toBe(full); });
});
