// Carports, canopies and shelters are roofs on posts: high enough to walk under, held up, and with nothing in the way of riders.
import { eavesOf, openRoofs } from '../src/world/roofs';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

describe.each(BUILT.filter((a) => mapOf(a.id).world.roofs?.length).map((a) => [a.name, a.id] as const))('%s: open roofs', (_, id) => {
  const { world } = mapOf(id), t = new Terrain(mapOf(id));

  it('have sound shapes, room beneath and posts on the ground', () => {
    const { pieces, solid } = openRoofs(world, t);
    for (const q of pieces) expect(q.geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
    expect(solid.length).toBeGreaterThan(world.roofs!.length);
    for (const r of world.roofs!) { const y = eavesOf(r, t); for (const [x, z] of r.s) { expect(y - t.ground(x, z)).toBeGreaterThan(2.1); expect(t.surface(x, z)).toBeLessThan(128); } }
  });

  it('do not stand twice, as a roof and as a house', () => {
    for (const r of world.roofs!) { const x = r.p.reduce((s, p) => s + p[0], 0) / r.p.length, z = r.p.reduce((s, p) => s + p[1], 0) / r.p.length; expect(world.roofs!.filter((q) => Math.hypot(q.p[0][0] - r.p[0][0], q.p[0][1] - r.p[0][1]) < 0.5).length, `${x.toFixed()}, ${z.toFixed()}`).toBe(1); }
  });
});
