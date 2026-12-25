// Birds on the water: swans are rare and always at the same few bays, mallards common, and nobody swims on land or under a pier.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { LAUTTASAARI } from '../src/areas/lauttasaari';
import { SWIMMERS, Waterfowl } from '../src/game/waterfowl';
import { parseMap } from '../src/world/data';
import { Obstacles } from '../src/world/obstacles';
import { Terrain } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(new URL(`../public/map/${f}`, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz')), t = new Terrain(map), WATER = 255, SWAN_HOMES = LAUTTASAARI.hand.swans!;

describe('birds of the shore', () => {
  const fowl = new Waterfowl(map.world, t, new Obstacles(map.world), LAUTTASAARI.hand), of = (k: string) => fowl.homes.filter((h) => h.kind === k);
  type Bird = { x: number; z: number; state: string; look: string }; const birds = () => (fowl as unknown as { flocks: { birds: Bird[] }[] }).flocks.flatMap((f) => f.birds);
  it('has swans at a few bays and mallards along the shores', () => {
    expect(of('swan')).toHaveLength(SWAN_HOMES.length); expect(SWAN_HOMES.length).toBeLessThan(8); expect(of('mallard').length).toBeGreaterThan(30);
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
