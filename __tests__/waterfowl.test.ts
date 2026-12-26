// Birds on the water: swans are rare and always at the same few bays, mallards common, and nobody swims on land or under a pier.
import { SWIMMERS, Waterfowl } from '../src/game/waterfowl';
import { Obstacles } from '../src/world/obstacles';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

const WATER = 255;

describe.each(BUILT.map((a) => [a.id, a] as const))('birds of the shore: %s', (id, area) => {
  const map = mapOf(id), t = new Terrain(map), SWAN_HOMES = area.hand.swans ?? [], fowl = new Waterfowl(map.world, t, new Obstacles(map.world), area.hand), of = (k: string) => fowl.homes.filter((h) => h.kind === k);
  type Bird = { x: number; z: number; state: string; look: string }; const birds = () => (fowl as unknown as { flocks: { birds: Bird[] }[] }).flocks.flatMap((f) => f.birds);
  it('has swans at a few bays and mallards along the shores', () => {
    expect(of('swan')).toHaveLength(SWAN_HOMES.length); expect(SWAN_HOMES.length).toBeLessThan(8); expect(of('mallard').length).toBeGreaterThan(id === 'lauttasaari' ? 30 : 4);
    for (const h of of('mallard')) { expect(h.count).toBeGreaterThanOrEqual(2); expect(h.count).toBeLessThanOrEqual(8); }
    for (const [x, z] of SWAN_HOMES) for (let k = 0; k < 8; k++) expect(t.surface(x + Math.cos(k * 0.785) * 8, z + Math.sin(k * 0.785) * 8), `bay at ${x}, ${z}`).toBe(WATER);
  });
  it('keeps them on the water, calm, and few', () => {
    for (const h of [...of('swan'), ...of('mallard').slice(0, 8)]) {
      const v = { x: h.x + 30, z: h.z, speed: 0 }; for (let k = 0; k < 20; k++) fowl.update(0.03, v, 1); let was = new Map(birds().map((b) => [b, [b.x, b.z]]));
      for (let k = 0; k < 600; k++) {
        fowl.update(1 / 30, v, 1); expect(fowl.swimmers.length).toBeLessThanOrEqual(SWIMMERS);
        for (const b of birds()) { const p = was.get(b), wet = t.surface(b.x, b.z) === WATER; if (p && b.state !== 'dive') expect(Math.hypot(b.x - p[0], b.z - p[1])).toBeLessThan(0.45); if (b.look === 'swan') expect(wet).toBe(true); if (wet && b.state !== 'fly') expect(t.deck(b.x, b.z) ?? null).toBeNull(); }
        was = new Map(birds().map((b) => [b, [b.x, b.z]]));
      }
      expect(birds().filter((b) => b.look === 'swan').length).toBeLessThanOrEqual(5);
    }
  });
});
