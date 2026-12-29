// Doors and rooms behind windows, by rule from the map (tools/map/entries.py, src/world/entrances.ts), on every map that has them.
import { describe, expect, it } from 'vitest';
import { Mesher } from '../src/world/buildings';
import { entrances, frontsOf, stretches } from '../src/world/entrances';
import { MEASURED as KEILA } from '../src/world/keilaniemi/measured';
import { MEASURED as OTA } from '../src/world/otaniemi/measured';
import { readable, side } from '../src/world/shapes';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

describe('the map', () => {
  for (const { id } of BUILT) it(`${id}: knows doors and places, inside the map and each once`, () => {
    const { doors = [], venues = [], half } = mapOf(id).world; expect(doors.length).toBeGreaterThan(50); expect(venues.length).toBeGreaterThan(5);
    for (const [x, z] of [...doors, ...venues]) expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(half);
    expect(new Set(doors.map(([x, z]) => `${x},${z}`)).size).toBe(doors.length);
    for (const [, , room, level, name] of venues) { expect(['food', 'shop', 'gym', 'study']).toContain(room); expect(level).toBeGreaterThanOrEqual(0); expect(name.trim()).not.toBe(''); }
  });
});

if (BUILT.some((a) => a.id === 'otaniemi')) describe('measured buildings', () => {
  const t = new Terrain(mapOf('otaniemi'));
  it('have a way in, each of them that stands on the ground', () => {
    const shut = [...Object.entries(OTA), ...Object.entries(KEILA)].filter(([n]) => !/kansi|metroasema/.test(n)).filter(([, parts]) => { const m = new Mesher(), n = entrances(m, t, frontsOf(parts)); if (n) expect(m.pos.length).toBeGreaterThan(0); return n === 0; }).map(([n]) => n);
    expect(shut).toEqual([]);
  });
  it('have them where the reports asked for them', () => {
    const doors = t.doors; for (const [x, z] of [[-77.7, -432.3], [-91.9, -397.5], [-65.9, -372], [49.8, -352.6], [347.2, -525.8]]) expect(doors.some((d) => Math.hypot(d[0] - x, d[1] - z) < 2), `${x}, ${z}`).toBe(true);
  });
  it('show the restaurants and the gym that are behind the glass', () => {
    const names = (a: [number, number], b: [number, number], level: number) => stretches(side(a, b, [-110, -395]), t.venues, level, level ? 'office' : 'lobby', level === 1).map((s) => s.name);
    expect(names([-85.4, -413.2], [-94.2, -399.3], 0)).toContain('Konnichiwa'); expect(names([-91.8, -396.7], [-75.1, -379], 0)).toContain('Eat Poké'); expect(names([-91.8, -396.7], [-75.1, -379], 1)).toContain('Liikku Kuntokeskus');
  });
});

it('shares a wall out without gaps, whoever is behind it', () => {
  const s = side([0, 0], [30, 0], [15, -5]), of = (x: number[]) => stretches(s, x.map((v, i) => [v, -4, 'food', 0, `P${i}`] as const).map((v) => [...v] as [number, number, 'food', number, string]), 0, 'lobby');
  for (const x of [[], [1], [15], [2, 3, 4], [5, 6, 28], Array.from({ length: 12 }, (_, i) => i * 2.5)]) { const l = of(x); expect(l[0].u0).toBe(0); expect(l[l.length - 1].u1).toBeCloseTo(30); l.forEach((q, i) => { expect(q.u1 - q.u0).toBeGreaterThan(1); if (i) expect(q.u0).toBeCloseTo(l[i - 1].u1); }); }
  expect(readable('Ärrä & Eat Poké 2')).toBe('ÄRRÄ & EAT POKÉ 2');
});
