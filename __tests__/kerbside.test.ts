// What stands beside ways keeps out of them (tools/map/kerbside.py), and the coal pier and the carved log stand clear of what the map puts there.
import { describe, expect, it } from 'vitest';
import { PLACES } from '../src/world/monuments'; // first: the pier alone would load shapes.ts before buildings.ts, and they need each other
import { PIER_LINES } from '../src/world/coalPier';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

type P = [number, number];
const cross = (a: P, b: P, c: P, d: P) => {
  const s = (p: P, q: P, r: P) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
};

describe.each(BUILT.map((a) => a.id))('barriers: %s', (id) => {
  const { world } = mapOf(id), ways = world.edges.filter((e) => !e.t && e.d == null);
  it('do not stand across a way', () => {
    // Pieces of ways by square of 20 m.
    const at = new Map<string, [P, P][]>(), squares = (a: P, b: P) => { const out: string[] = []; for (let i = Math.floor(Math.min(a[0], b[0]) / 20); i <= Math.floor(Math.max(a[0], b[0]) / 20); i++) for (let j = Math.floor(Math.min(a[1], b[1]) / 20); j <= Math.floor(Math.max(a[1], b[1]) / 20); j++) out.push(`${i} ${j}`); return out; };
    for (const e of ways) e.p.slice(1).forEach((b, i) => { const a = e.p[i] as P; for (const k of squares(a, b as P)) at.set(k, [...(at.get(k) ?? []), [a, b as P]]); });
    const across = new Set<string>();
    for (const w of world.barriers) if (w.k !== 'gate') w.p.slice(1).forEach((b, i) => { const a = w.p[i] as P; for (const k of squares(a, b as P)) if (at.get(k)?.some(([c, d]) => cross(a, b as P, c, d))) across.add(`${w.k} ${a.map(Math.round)}`); });
    expect([...across]).toEqual([]);
  });
});

it('the coal pier stands on the quay, and the carved log on free ground', () => {
  const map = mapOf('lauttasaari'), terrain = new Terrain(map);
  for (const line of PIER_LINES) { const h = line.map(([x, z]) => terrain.ground(x, z)); expect(Math.min(...h)).toBeGreaterThan(0.5); expect(Math.max(...h) - Math.min(...h)).toBeLessThan(0.8); }
  const [x, z] = PLACES.love; expect(map.world.trees.filter((t) => t[2] !== 'bush' && Math.abs(t[0] - x) < 1.8 && Math.abs(t[1] - z) < 0.8)).toEqual([]);
});
