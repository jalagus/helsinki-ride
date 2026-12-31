// The quality a machine is given at its first start, on machines made up of numbers.
import { better, COST, cost, ENOUGH, Fitting, guess, most, type Machine, type Quality, QUALITIES, size } from '../src/game/fit';

/** Draws until the quality is found. `ms` is what medium costs there; screens show 60 pictures a second. */
function start(m: Machine, ms: number, like: Record<Quality, number> = COST) {
  const f = new Fitting(m), tried: Quality[] = [f.at]; let time = 0;
  for (let i = 0; i < 5000 && !f.done; i++) { const own = ms * like[f.at], every = Math.max(1000 / 60, own); time += every; if (f.add({ every, page: own * 0.4, card: own > every - 1 ? own * 2.5 : own })) tried.push(f.at); }
  expect(f.done).toBe(true); return { at: f.at, tried, seconds: time / 1000 };
}
const LAPTOP: Machine = { memory: 16, cores: 8, card: 'intel xe' }, STRONG: Machine = { memory: 32, cores: 16, card: 'nvidia lovelace' };

describe('the quality at the first start', () => {
  it('is the best that keeps 30 pictures a second', () => {
    for (const [ms, want] of [[8, 'ultra'], [18, 'high'], [30, 'medium'], [50, 'low'], [200, 'low']] as const) expect(start(LAPTOP, ms).at, `${ms} ms`).toBe(want);
    expect(start(STRONG, 5).at).toBe('ultra');
  });
  it('is found within ten seconds wherever the game can be played, and always in four steps', () => {
    for (const m of [LAPTOP, STRONG, {}]) for (const ms of [3, 10, 15, 20, 25, 30, 40, 60]) { const { seconds, tried } = start(m, ms); expect(seconds).toBeLessThan(10); expect(tried.length).toBeLessThanOrEqual(5); }
  });
  it('fits by what is measured, also where a card finds one quality far dearer than others do', () => {
    const like = { low: 0.6, medium: 1, high: 4, ultra: 6 }; expect(start(LAPTOP, 12, like)).toMatchObject({ at: 'medium', tried: ['medium', 'ultra', 'medium'] });
    expect(start(LAPTOP, 12, { ...COST, ultra: 3.2 })).toMatchObject({ at: 'high', tried: ['medium', 'ultra', 'high', 'high'] });
    for (const ms of [5, 9, 14, 20, 28]) { const { at } = start(LAPTOP, ms, like); if (at !== 'low') expect(ms * like[at]).toBeLessThanOrEqual(ENOUGH); }
  });
  it('goes by memory as well: a fast card that shares 4 GB does not get what fills them', () => {
    expect(start({ memory: 4, cores: 8, card: 'apple' }, 2).at).toBe('low'); expect(start({ memory: 8, cores: 8, card: 'apple' }, 2).at).toBe('high'); expect(start({ software: true, memory: 32 }, 2).at).toBe('low');
    for (const memory of [undefined, 2, 4, 8, 16, 32]) for (const cores of [undefined, 2, 8]) for (const card of ['', 'intel gen-9', 'apple metal-3']) expect(QUALITIES.indexOf(guess({ memory, cores, card }))).toBeLessThanOrEqual(QUALITIES.indexOf(most({ memory, cores, card })));
  });
  it('counts what a picture costs, not how often the screen shows one, nor what waits in a row', () => {
    const l = (every: number, page: number, card: number | null) => Array.from({ length: 20 }, () => ({ every, page, card }));
    expect(cost(l(16.7, 3, 6))).toBeCloseTo(6); expect(cost(l(16.7, 9, 6))).toBeCloseTo(9); expect(cost(l(50, 10, 120))).toBe(50); expect(cost(l(20, 5, null))).toBeCloseTo(20);
    const turns = l(16.7, 5, 150).map((t, i) => (i % 2 ? { ...t, every: 66.7 } : t)); expect(cost(turns)).toBeGreaterThan(ENOUGH);
    expect(cost([...l(16.7, 3, 6), { every: 200, page: 150, card: 300 }])).toBeCloseTo(6); expect(better(1000, 'low', 'ultra')).toBe('low');
  });
  it('goes down while the place is still being made, but never up, nor ends', () => {
    const run = (ms: number) => { const f = new Fitting(STRONG); for (let i = 0; i < 400; i++) f.add({ every: Math.max(16.7, ms), page: 3, card: ms }, false); return f; };
    expect(run(150).at).toBe('low'); expect(run(150).done).toBe(false); expect(run(60).at).toBe('high'); expect(run(5).at).toBe('high'); expect(run(40).at).toBe('high'); expect(run(5).done).toBe(false);
  });
  it('keeps the better quality where a poorer one is no faster, and forgets how slow it was while the place was being made', () => {
    const f = new Fitting(STRONG), go = (ms: number, ready: boolean) => { for (let i = 0; i < 60; i++) f.add({ every: ms, page: 3, card: null }, ready); };
    go(150, false); expect(f.at).toBe('low'); for (let i = 0; i < 3000 && !f.done; i++) f.add({ every: 16.7, page: 3, card: 4 }); expect(f.at).toBe('ultra');
    expect(start(STRONG, 36, { low: 0.6, medium: 0.98, high: 1, ultra: 1.5 })).toMatchObject({ at: 'high', tried: ['high', 'medium', 'high'] }); expect(start(STRONG, 70, { low: 0.4, medium: 0.98, high: 1, ultra: 1.5 }).at).toBe('low');
    expect(start(STRONG, 55, { low: 1, medium: 1, high: 1, ultra: 1 }).at).toBe('high'); expect(start(STRONG, 80).at).toBe('low');
  });
  it('waits while the page is hidden', () => { const f = new Fitting(LAPTOP); for (let i = 0; i < 500; i++) expect(f.add({ every: 1500, page: 5, card: 5 })).toBe(false); expect(f.done).toBe(false); });
});

describe('the drawn size', () => {
  it('shrinks further on Low than elsewhere, grows back, and rests when nothing is wrong', () => {
    const after = (fps: number, q: Quality, from: number, largest: number) => { let s = from; for (let i = 0; i < 40; i++) s = size(fps, s, q, largest); return s; };
    expect(after(15, 'low', 0.8, 0.8)).toBe(0.5); expect(after(15, 'medium', 1, 1)).toBe(0.75); expect(after(60, 'low', 0.5, 0.8)).toBeGreaterThan(0.77); expect(after(33, 'ultra', 1.5, 1.5)).toBe(1.5); expect(after(50, 'high', 1, 1.2)).toBe(1);
    expect(after(10, 'medium', 0.6, 0.6)).toBe(0.6);
  });
});
