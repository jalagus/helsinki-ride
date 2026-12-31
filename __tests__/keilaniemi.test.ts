import { describe, expect, it } from 'vitest';
import { HAND, SIGHTS, STARTS } from '../src/areas/keilaniemi';
import { Mesher } from '../src/world/buildings';
import { landmark } from '../src/world/landmarks';
import { MEASURED } from '../src/world/keilaniemi/measured';
import { KEILANIEMI } from '../src/world/keilaniemi/names';
import { DRESS } from '../src/world/keilaniemi/offices';
import { FLIGHTS_AT, FOOTBRIDGE, PINS } from '../src/world/keilaniemi/places';
import { FINAGO, KONE, SATAMA } from '../src/world/keilaniemi/towers';
import { inRing, Terrain } from '../src/world/terrain';
import { isBuilt, isNew, mapOf } from './maps';

it('every measured office has a dress and a name', () => { expect(Object.keys(DRESS).sort()).toEqual(Object.keys(MEASURED).sort()); for (const n of Object.keys(MEASURED)) expect(KEILANIEMI[n], n).toBeTypeOf('function'); });

describe.runIf(isBuilt('otaniemi'))('Keilaniemi', () => {
  const data = mapOf('otaniemi'), { world } = data, terrain = new Terrain(data), named = (n: string) => world.buildings.filter((b) => b.n === n);

  it.runIf(isNew('otaniemi'))('has one building for each model, and six huts by the lagoon', () => { for (const n of Object.keys(KEILANIEMI)) expect(named(n), n).toHaveLength(n === 'Laguuni' ? 6 : 1); });

  it('has nothing else standing inside a tower', () => {
    for (const [n, x, z] of [['Finago Tower', 207, 728], ['Kone Building', 91, 1040], ['Keilasatama 5', 173, 960], ['Keilaniemen Portti', 30, 990], ['Keilaniementori 3', 266, 711]] as const) expect(world.buildings.filter((b) => inRing(x, z, b.p)).map((b) => b.n), n).toEqual([n]);
  });

  it('models the towers on the outlines of the map', () => {
    for (const [n, a, u, v] of [['Finago Tower', FINAGO, 8.6, 60], ['Kone Building', KONE, 17.3, 32.4], ['Keilasatama 5', SATAMA, 22.7, 133.2]] as const) for (const [x, z] of a.ring(0.6, u - 0.6, 0.6, v - 0.6)) expect(inRing(x, z, named(n)[0].p), `${n}: ${x} ${z}`).toBe(true);
  });

  it('draws without broken triangles, and as high as the towers are', () => {
    const tops: Record<string, number> = { 'Finago Tower': 83.6, 'Kone Building': 72.6, 'Keilasatama 5': 43, 'Keilaniemen Portti': 53, 'Keilaniementori 3': 50 };
    for (const n of Object.keys(KEILANIEMI)) {
      if (!named(n).length && !isNew('otaniemi')) continue; const m = new Mesher(); m.fine = new Mesher(); expect(landmark(m, named(n)[0], terrain), n).toBe(true); expect(m.pos.length, n).toBeGreaterThan(300);
      let bad = 0, high = -Infinity; for (const { pos, nor } of [m, m.fine]) for (let i = 0; i < pos.length; i += 3) { if (!(Math.abs(Math.hypot(nor[i], nor[i + 1], nor[i + 2]) - 1) < 0.01) || !Number.isFinite(pos[i] + pos[i + 1] + pos[i + 2])) bad++; high = Math.max(high, pos[i + 1]); }
      expect(bad, n).toBe(0); if (tops[n]) { const [x, z] = named(n)[0].p[0]; expect(Math.abs(high - terrain.ground(x, z) - tops[n]), `${n} is ${high - terrain.ground(x, z)} m`).toBeLessThan(6); }
    }
    const m = new Mesher(); m.fine = new Mesher(); for (const b of HAND.build ?? []) b.make(m, terrain); for (const { pos, nor } of [m, m.fine]) for (let i = 0; i < pos.length; i += 3) if (!(Math.abs(Math.hypot(nor[i], nor[i + 1], nor[i + 2]) - 1) < 0.01) || !Number.isFinite(pos[i] + pos[i + 1] + pos[i + 2])) throw new Error(`broken triangle at ${pos[i]} ${pos[i + 2]}`);
  });

  it('keeps starts, sights and what stands outside clear of houses', () => {
    const at: [string, number, number][] = [...STARTS.map((s): [string, number, number] => [s.id, s.x, s.z]), ...STARTS.flatMap((s) => (s.walk?.way ?? []).map(([x, z]): [string, number, number] => [`walk ${s.id}`, x, z])), ...PINS.map((p): [string, number, number] => ['pin', p[0], p[1]]), ['bridge', ...FOOTBRIDGE.a], ['bridge', ...FOOTBRIDGE.b]];
    for (const [n, x, z] of at) { expect(world.buildings.filter((b) => inRing(x, z, b.p)).map((b) => b.n ?? b.u), `${n} ${x} ${z}`).toEqual([]); expect(terrain.wet(x, z, terrain.ground(x, z)), `${n} ${x} ${z} in the sea`).toBe(false); }
    for (const s of SIGHTS) expect(s.from).toMatch(/^https:/);
  });

  it('lies at the heights the city has measured beside its walls', () => {
    // Street below Keilaniemen Portti and the one above it, the way round Miestentie 9, the terrace of Keilaniementie 10, its street and the cleared site, the decks between the offices on Keilaranta and Miestentie, the filled pits beside the metro.
    const measured: [number, number, number][] = [[93, 935, 3.1], [79, 966, 2.9], [108, 889, 3.6], [71, 1003, 2.9], [80, 942, 8], [61, 983, 6.2], [45, 1026, 5.1], [250, 233, 8.7], [276, 244, 8.1], [100, 555, 13.7], [92, 556, 13.7], [130, 496, 10.1], [139, 550, 6.8], [111, 605, 6.1], [341, 472, 9.6], [318, 415, 9.6], [188, 266, 12.1], [200, 262, 12.1], [210, 244, 9.7], [66, 735, 6], [112, 648, 6.1], [237, 646, 5.5]];
    for (const [x, z, y] of measured) expect(Math.abs(terrain.ground(x, z) - y), `${x} ${z}: ${terrain.ground(x, z).toFixed(1)}, not ${y} m`).toBeLessThan(0.6);
  });

  it.runIf(isNew('otaniemi'))('has its measured stairs, with ground at both ends', () => {
    for (const [x, z] of FLIGHTS_AT) {
      const s = terrain.flights.find((f) => Math.hypot(f.b[0] - x, f.b[1] - z) < 1.6)!; expect(s, `${x} ${z}`).toBeDefined(); const l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), ux = (s.b[0] - s.a[0]) / l, uz = (s.b[1] - s.a[1]) / l;
      for (const [p, k] of [[s.a, -1.2], [s.b, 1.2]] as const) expect(Math.abs(terrain.ground(p[0] + ux * k, p[1] + uz * k) - p[2]), `${x} ${z} ${k < 0 ? 'foot' : 'top'}`).toBeLessThan(0.45);
    }
  });

  it('has no tree, bin or lamp inside a house', () => {
    // The car park at Keilalahdentie 6 has trees on its deck.
    const houses = world.buildings.filter((b) => b.n !== 'Keilalahdentie 6').map(({ p }) => { const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]); return { p, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }; });
    const inside = (x: number, z: number) => z > 180 && houses.some((b) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && inRing(x, z, b.p)); expect(world.trees.filter(([x, z]) => inside(x, z)).map(([x, z]) => [x, z])).toEqual([]);
    expect(world.bins.filter(([x, z]) => inside(x, z))).toEqual([]);
  });
});
