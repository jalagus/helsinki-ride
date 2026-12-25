// Walls of natural stone, gates and front doors on the northern islands.
import { leaves } from '../src/world/barriers';
import { Mesher, Town } from '../src/world/buildings';
import { lay, rough, Square, steps, wallsOf } from '../src/world/north/stonework';
import { isVilla, villa } from '../src/world/north/villa';
import { Terrain } from '../src/world/terrain';
import { isBuilt, mapOf } from './maps';

it('steps a top down by whole courses, never below the ground it has to clear, and with no short steps', () => {
  const along = Array.from({ length: 41 }, (_, i) => i / 2), need = along.map((u) => 5 - 0.08 * u + (u === 9 ? 0.15 : 0)), lines = Array.from({ length: 20 }, (_, i) => 5.2 - 0.2 * i), l = steps(need, along, lines, 2);
  need.forEach((y, i) => expect(lines[l[i]]).toBeGreaterThanOrEqual(y - 0.021));
  let from = 0; for (let i = 1; i <= l.length; i++) if (i === l.length || l[i] !== l[from]) { expect(i - from).toBeGreaterThanOrEqual(3); from = i; }
  expect(new Set(l).size).toBeGreaterThan(3);
});

it('leaves Lauttasaari as it is: no wall there is of natural stone', () => {
  const d = mapOf('lauttasaari'); expect(wallsOf(d.world, new Terrain(d))).toHaveLength(0);
});

describe.skipIf(!isBuilt('kuusisaari'))('on the islands', () => {
  const d = mapOf('kuusisaari'), t = new Terrain(d);
  it('lays walls of all three kinds with a sensible number of triangles', () => {
    const walls = wallsOf(d.world, t), all = new Map<string, Square>(); for (const w of walls) lay(all, w, t);
    expect(new Set(walls.map((w) => w.kind)).size).toBe(3);
    const flat = [...all.values()].map((q) => (q.flat.pos.length + q.body.pos.length) / 9); expect(flat.reduce((s, n) => s + n, 0)).toBeLessThan(700_000);
    for (const q of all.values()) for (const h of [q.flat, q.body]) expect(h.pos.every(Number.isFinite)).toBe(true);
    // The most relief that is ever drawn at once, on ultra and on medium; low has none.
    const near = [...all].map(([k, q]) => { const [i, j] = k.split(',').map(Number), one = new Square().flat; q.stones.slice(0, 20).forEach((s) => rough(one, s)); return { i, j, n: q.stones.length ? (one.pos.length / 9 / Math.min(20, q.stones.length)) * q.stones.length : 0 }; });
    const most = (r: number) => Math.max(...near.map((a) => near.reduce((s, b) => (24 * Math.hypot(Math.max(0, Math.abs(a.i - b.i) - 0.5), Math.max(0, Math.abs(a.j - b.j) - 0.5)) < r ? s + b.n : s), 0)));
    expect(most(30)).toBeLessThan(140_000); expect(most(10)).toBeLessThan(60_000);
  });
  it('has no gate in front of a wall, and no leaf through one', () => {
    const lines = [...d.world.barriers.filter((b) => b.k !== 'gate').map((b) => b.p), ...d.world.drops!], turn = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]), meets = (a: number[], b: number[]) => lines.some((p) => p.some((e, i) => i > 0 && turn(a, b, p[i - 1]) * turn(a, b, e) < 0 && turn(p[i - 1], e, a) * turn(p[i - 1], e, b) < 0));
    for (const g of d.world.barriers) if (g.k === 'gate') {
      const [a, b] = [g.p[0], g.p[g.p.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      for (const s of [0.25, 0.5, 0.75]) { const m = [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]; expect(meets([m[0] + n[0] * 2.6, m[1] + n[1] * 2.6], [m[0] - n[0] * 2.6, m[1] - n[1] * 2.6]), `gate at ${a}`).toBe(false); }
      for (const [x, z, u, v] of leaves(g).lines) expect(meets([x + (u - x) * 0.12, z + (v - z) * 0.12], [u, v]), `leaf at ${a}`).toBe(false);
    }
  });
  it('has its front doors where the paths lead', () => {
    const town = new Town(d.world.buildings, t); let met = 0, all = 0;
    for (const b of d.world.buildings) if (isVilla(b) && b.w) { const doors = villa(new Mesher(), b, t, town); for (const [x, z] of b.w) { all++; if (doors.some(([u, v]) => Math.hypot(u - x, v - z) < 0.7)) met++; } }
    expect(all).toBeGreaterThan(300); expect(met / all).toBeGreaterThan(0.95);
  });
});
