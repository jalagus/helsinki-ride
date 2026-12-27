// What a finished map may never have, whatever the area.
import { describe, expect, it } from 'vitest';
import { Terrain } from '../src/world/terrain';
import { BUILT, isNew, mapOf } from './maps';

type P = [number, number];
const inside = ([x, z]: P, r: P[]) => { let on = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [ax, az] = r[i], [bx, bz] = r[j]; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) on = !on; } return on; };
/** Points along a line, `step` metres apart, each with its direction. */
function along(p: P[], step: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = []; let left = 0;
  for (let i = 1; i < p.length; i++) { const [ax, az] = p[i - 1], dx = p[i][0] - ax, dz = p[i][1] - az, l = Math.hypot(dx, dz); if (!l) continue; for (; left <= l; left += step) out.push([ax + (dx * left) / l, az + (dz * left) / l, dx / l, dz / l]); left -= l; } return out;
}
const box = (r: P[]) => [Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1]))];

describe.each(BUILT.map((a) => a.id))('the map of %s', (id) => {
  const map = mapOf(id), terrain = new Terrain(map), w = map.world;
  it('offers no way that runs into a house', () => {
    const houses = w.buildings.filter((b) => !b.lo).map((b) => ({ b, at: box(b.p) })), bad: string[] = [];
    for (const e of w.edges) if (e.d == null && !e.t) { const hits = new Map<object, number>(), [x0, z0, x1, z1] = box(e.p), near = houses.filter(({ at }) => at[0] < x1 && at[2] > x0 && at[1] < z1 && at[3] > z0); if (!near.length) continue;
      for (const [x, z] of along(e.p, 0.25)) for (const { b } of near) if (inside([x, z], b.p) && !b.i?.some((r) => inside([x, z], r)) && !b.t?.some(([ax, az, bx, bz, wide]) => { const l = Math.hypot(bx - ax, bz - az), s = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l, o = ((z - az) * (bx - ax) - (x - ax) * (bz - az)) / l; return s > -wide && s < l + wide && Math.abs(o) < wide / 2; })) hits.set(b, (hits.get(b) ?? 0) + 0.25);
      for (const m of hits.values()) if (m > 1.3) bad.push(`${m} m at ${e.p[0].map(Math.round)}`); }
    expect(bad).toEqual([]);
  });
  it.runIf(isNew(id))('has nothing growing on courts and pitches', () => {
    const laid = (w.yards ?? []).filter((y) => !['play', 'fitness', 'parkour'].includes(y.k)).map((y) => ({ y, at: box(y.o) })), bad: string[] = [];
    // The edge may have a hedge: what counts is what stands a metre in.
    const deep = ([x, z]: P, r: P[]) => inside([x, z], r) && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => inside([x + a, z + b], r));
    for (const [x, z, k] of w.trees) for (const { y, at } of laid) if (x > at[0] && x < at[2] && z > at[1] && z < at[3] && deep([x, z], y.o)) bad.push(`${k} on ${y.k} ${Math.round(x)},${Math.round(z)}`);
    expect(bad.slice(0, 8)).toEqual([]);
  });
  it.runIf(isNew(id))('keeps streets as wide just before a bridge as on it', () => {
    const bad: string[] = [], ends = new Map<number, number>(); for (const e of w.edges) if (e.d != null && ['secondary', 'tertiary', 'residential', 'unclassified'].includes(e.k)) { ends.set(e.a, e.w); ends.set(e.b, e.w); }
    for (const e of w.edges) if (e.d == null && !e.t && ['secondary', 'tertiary', 'residential', 'unclassified'].includes(e.k)) for (const [n, p] of [[e.a, e.p], [e.b, [...e.p].reverse()]] as [number, P[]][]) if (ends.has(n))
      for (const [x, z, dx, dz] of along(p, 1).slice(2, 24)) {
        // How much carriageway lies to both sides of the line, up to 9 m each way.
        let free = 0; for (const side of [1, -1]) for (let r = 0.25; r < 9 && ([1, 16].includes(terrain.surface(x - dz * r * side, z + dx * r * side)) || terrain.deck(x - dz * r * side, z + dx * r * side) != null); r += 0.5) free += 0.5;
        const wide = Math.min(e.w, ends.get(n)!); // a narrow bridge narrows the road before it, too: Lehtisaarentie counts as 8 m, but is 5 m wide where Kaskisaari's bridge begins
        if (free > 0 && free < 0.6 * wide) { bad.push(`${e.n} ${Math.round(x)},${Math.round(z)}: ${free} m of ${wide}`); break; }
      }
    expect(bad).toEqual([]);
  });
});
