import { expect, it } from 'vitest';
import { shares } from '../src/gpu/frame';

const ns = (...ms: number[]) => ms.map((x) => BigInt(Math.round(x * 1e6)));
it('counts time that passes share only once', () => {
  // Three small passes wait for the first one: each spans it, but together they add 1 ms.
  const r = shares(['light', 'bloom', 'bloom', 'bloom'], ns(10, 20, 11, 20.5, 11, 20.8, 11, 21));
  expect(r.times.light).toBeCloseTo(10); expect(r.times.bloom).toBeCloseTo(1); expect(r.times.card).toBeCloseTo(11);
  expect(shares(['a', 'b'], ns(1, 2, 5, 6)).times.card).toBeCloseTo(2); // waiting between them is no work
});
it('believes no stamps left from an earlier frame', () => {
  // One began long ago, one ends before it begins, one has nothing: only `a` is counted.
  expect(shares(['a', 'b', 'c', 'd'], ns(100, 101, 40, 102, 100, 60, 0, 0), BigInt(90e6))).toEqual({ times: { a: 1, card: 1 }, last: BigInt(101e6) });
  expect(shares(['a'], ns(0, 0), 7n)).toEqual({ times: { card: 0 }, last: 7n });
});
