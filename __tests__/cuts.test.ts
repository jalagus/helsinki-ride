// What years have left in the streets is placed by rule (src/gpu/maps/cuts.ts): the same each time, on the street, and the lines the wheels follow are those the cars drive.
import { laneOf, Ways } from '../src/game/ways';
import { ageOf, cutsOf, SEAM } from '../src/gpu/maps/cuts';
import type { Edge } from '../src/world/data';

const street = (i: number, more: Partial<Edge> = {}): Edge => ({ a: 2 * i, b: 2 * i + 1, k: 'residential', w: 7, n: `Katu ${i}`, p: [[i * 700, 0], [i * 700 + 60, 80], [i * 700 + 60, 300]], ...more });
const streets = Array.from({ length: 400 }, (_, i) => street(i)), lines = (l: number[]) => Array.from({ length: l.length / 8 }, (_, i) => l.slice(i * 8, i * 8 + 8));
/** Metres from a place to the middle of a way. */
const off = (e: Edge, x: number, z: number) => Math.min(...e.p.slice(1).map(([u, v], i) => { const [a, b] = e.p[i], dx = u - a, dz = v - b, t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a - dx * t, z - b - dz * t); }));

describe('what years have left in a street', () => {
  it('is the same each time, and few streets are quite new or quite old', () => {
    expect(cutsOf(street(3))).toEqual(cutsOf(street(3))); const ages = streets.map(ageOf).sort((a, b) => a - b);
    expect(ages[0]).toBeGreaterThanOrEqual(0); expect(ages.at(-1)).toBeLessThanOrEqual(1); expect(ages[200]).toBeCloseTo(0.5, 1); expect(ages.filter((a) => a < 0.15 || a > 0.85).length).toBeLessThan(40);
    const paths = streets.map((e) => ageOf({ ...e, k: 'cycleway' })); expect(Math.min(...paths)).toBeGreaterThan(0.25); expect(Math.max(...paths)).toBeLessThan(0.75);
  });
  it('lies within the street', () => {
    for (const e of streets) {
      const c = cutsOf(e); for (const [a, b, u, v, half] of lines(c.cuts)) expect(off(e, (a + u) / 2, (b + v) / 2) + (Math.hypot(a - u, b - v) > 8 ? 0 : half)).toBeLessThan(e.w / 2 + 0.3);
      for (const [x, z] of lines(c.covers)) expect(off(e, x, z)).toBeLessThan(e.w / 2 - 0.3); for (const [a, b, u, v] of lines(c.drains)) expect(Math.hypot(a - u, b - v)).toBeCloseTo(e.w + 3, 3);
    }
  });
  it('is more of it where the surface is older, and none on a bridge but its seam', () => {
    const many = (l: Edge[]) => l.reduce((s, e) => s + lines(cutsOf(e).seams).filter((q) => q[4] > SEAM.crack).length, 0) / l.length, old = streets.filter((e) => ageOf(e) > 0.65), fresh = streets.filter((e) => ageOf(e) < 0.4);
    expect(many(fresh)).toBe(0); expect(many(old)).toBeGreaterThan(2); const c = cutsOf(street(5, { d: 1 })); expect([c.cuts, c.covers, c.drains].map((l) => l.length)).toEqual([0, 0, 0]);
    expect(cutsOf(street(6, { t: 1 })).seams).toEqual([]);
  });
});

describe('lines of the lanes', () => {
  it('are those the cars keep to', () => {
    const e = street(1, { l: [[150, 180, 220], [140, 160, 260], [], []] }), w = new Ways([e], 'car', undefined, { closed: [] });
    for (const [q, dir] of [[e, 1], [e, -1], [street(1), 1], [street(1), -1]] as const) {
      const ways = q === e ? w : new Ways([q], 'car', undefined, { closed: [] }), l = { e: 0, dir }, long = ways.length[0], p = ways.pose(l, 40), o = ways.lane(l, 40), x = p.x - p.dz * o, z = p.z + p.dx * o;
      expect(long).toBeGreaterThan(300); expect(off({ ...q, p: laneOf(q, dir) }, x, z)).toBeLessThan(0.05);
    }
  });
});
