// Traffic lights: every junction takes its turns, nobody has green against anybody else, and no mast stands where people go.
import { junctions, Signals } from '../src/world/signals';
import { settle } from '../src/world/props';
import { tracksOf } from '../src/world/rails';
import { lanesNear, waysNear } from '../src/world/signs';
import { SOLID } from '../src/world/surfaces';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

it.skipIf(BUILT.some((a) => mapOf(a.id).world.signals?.length))('has no map with traffic lights to check yet', () => { expect(BUILT.length).toBeGreaterThan(0); });

describe.each(BUILT.filter((a) => mapOf(a.id).world.signals?.length).map((a) => a.id))('traffic lights: %s', (id) => {
  const map = mapOf(id), t = new Terrain(map); settle(map.world, t); const list = junctions(map.world, t), at = (x: number, z: number) => `${x.toFixed(1)}, ${z.toFixed(1)}`;

  it('stand at every junction that has them, out of the way of everyone', () => {
    const way = waysNear(map.world), lane = lanesNear(map.world), tracks = tracksOf(map.world, t), bad: string[] = []; expect(list.length).toBeGreaterThan(0);
    for (const j of list) { expect(j.posts.length, at(j.x, j.z)).toBeGreaterThan(1); for (const p of j.posts) { const c = t.surface(p.x, p.z); if (way(p.x, p.z) || lane(p.x, p.z) || c === 1 || c === 16 || c === 12 || c >= SOLID || tracks.some((q) => q.near(p.x, p.z) < 1.7)) bad.push(at(p.x, p.z)); expect(p.heads.length).toBeGreaterThan(0); } }
    expect(bad).toEqual([]);
    const posts = list.reduce((s, j) => s + j.posts.length, 0), missed = list.reduce((s, j) => s + j.missed, 0); expect(missed).toBeLessThan(posts * 0.12);
  });

  it('never give two directions green at once, and let nobody wait for much longer than a minute', () => {
    const s = new Signals(map.world, t), waits = list.map((j) => j.turns.map(() => ({ red: 0, green: 0 }))), worst: string[] = [];
    for (let k = 0; k < 2400; k++) { s.update(0.1); list.forEach((j, i) => {
      const now = j.turns.map((_, n) => s.show(i, n)); if (now.filter((q) => q !== 'red' && q !== 'ready').length > 1) worst.push(`both ${at(j.x, j.z)}`);
      now.forEach((q, n) => { const w = waits[i][n]; if (j.turns[n].asked) return; if (q === 'red' || q === 'ready') { w.red += 0.1; if (w.red > 66) worst.push(`red ${at(j.x, j.z)} ${n}`); if (w.green > 0 && w.green < 7.8 && k > 900) worst.push(`short ${at(j.x, j.z)}`); w.green = 0; } else { w.red = 0; if (q === 'green') w.green += 0.1; } });
    }); }
    expect([...new Set(worst)]).toEqual([]);
  });

  it('leave time to get across', () => {
    for (const j of list) { const kerbs = j.gates.filter((g) => g.kind === 'walk'); for (let k = 0; k < kerbs.length; k += 2) { const a = kerbs[k], b = kerbs[k + 1], q = j.turns[a.turn]; expect(Math.hypot(a.x - b.x, a.z - b.z) / 1.1, at(a.x, a.z)).toBeLessThan(q.amber + q.clear + 0.6); } }
  });

  it('stop everyone at their own line and nobody who is past it', () => {
    const s = new Signals(map.world, t);
    list.forEach((j, i) => { for (const g of j.gates) {
      const kind = g.kind === 'road' ? 'car' : g.kind === 'walk' ? 'foot' : 'tram', path = (from: number) => (d: number) => ({ x: g.x + g.dx * (d - from), z: g.z + g.dz * (d - from), dx: g.dx, dz: g.dz });
      for (let k = 0; k < 900 && s.show(i, g.turn) !== 'red'; k++) s.update(0.1);
      const d = s.hold(kind, path(9), 12, 3); expect(d, at(g.x, g.z)).toBeLessThan(9.01); if (d === 9) expect(s.hold(kind, path(-0.5), 1, 3)).toBe(Infinity);
      // Whoever is still rolling up to the line has not forgotten it.
      if (d === 9 && kind !== 'tram') expect(s.hold(kind === 'car' ? 'bike' : 'foot', path(kind === 'car' ? 0.4 : 0.08), 6, 1), at(g.x, g.z)).toBeLessThan(0.5);
      let green = false; for (let k = 0; k < 900 && !green; k++) { s.hold(kind, path(9), 12, 3); s.update(0.1); green = s.show(i, g.turn) === 'green'; } expect(green, at(g.x, g.z)).toBe(true);
    } });
  });
});
