// Playgrounds, courts and gyms must not stand empty, and what stands there must be where people expect it.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Walker } from '../src/game/walker';
import { parseMap } from '../src/world/data';
import { LAUTTASAARI } from '../src/areas/lauttasaari';
import { beachThings } from '../src/world/kasinonranta';
import { Obstacles, plant } from '../src/world/obstacles';
import { playthings } from '../src/world/playground';
import { inRing, Terrain } from '../src/world/terrain';
import { furnish } from '../src/world/yards';

const read = (f: string) => { const b = gunzipSync(readFileSync(`public/map/${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz')), { world } = map, terrain = new Terrain(map);
const patches = playthings(terrain, LAUTTASAARI.hand.patches), old = patches.flatMap((k) => k.spots), beach = beachThings(), rest = furnish(world, terrain, old), all = [...patches, ...beach, ...rest];
/** How near someone gets who walks towards each point in turn. */
function walk(points: [number, number][], seconds = 12) {
  plant(world, all.flatMap((k) => k.solid), [...beach, ...rest].flatMap((k) => k.lines)); const w = new Walker(terrain, new Obstacles(world, [], terrain.bores, terrain.perch), world.piers), [x0, z0] = points[0];
  w.place(x0, z0, terrain.ground(x0, z0), 0);
  for (const [x, z] of points.slice(1)) for (let t = 0; t < seconds && Math.hypot(x - w.x, z - w.z) > 0.15; t += 1 / 60) { w.heading = Math.atan2(x - w.x, z - w.z); w.update(1 / 60, { ahead: 0.7, side: 0, run: false, turn: 0, tilt: 0 }); }
  const [x, z] = points[points.length - 1]; return Math.hypot(x - w.x, z - w.z);
}

describe('playgrounds, courts and gyms', () => {
  it('have something on them', () => {
    const spots = all.flatMap((k) => k.spots), empty = world.yards!.filter((y) => !spots.some(([x, z]) => Math.hypot(x - y.x, z - y.z) < y.l && (inRing(x, z, y.o) || Math.hypot(x - y.x, z - y.z) < y.l / 2)) && y.k !== 'skateboard' && y.k !== 'padel'); // those two: places.test.ts
    console.log(`empty: ${empty.map((y) => `${y.k} ${y.x}, ${y.z}`).join('; ')}`); expect(world.yards!.length).toBeGreaterThan(100); expect(empty.length / world.yards!.length).toBeLessThan(0.05);
  });
  it('have no cars parked on them', () => { for (const y of world.yards!) for (const c of world.cars!) expect(inRing(c[0], c[1], y.o), `car at ${c[0]}, ${c[1]} on ${y.k}`).toBe(false); });
  it('keep their things off roads, buildings and water', () => { for (const k of rest) for (const [x, z] of k.spots) { const s = terrain.surface(x, z); expect(s < 128 && s !== 1, `${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(true); } });
});

describe('the beach at Kasinonranta', () => {
  it('has a gym that is entered by its gate and not through its fence', () => {
    expect(walk([[-481, 233], [-478.6, 228.0], [-477.4, 226.2]])).toBeLessThan(0.3);
    expect(walk([[-470, 229], [-474, 221]])).toBeGreaterThan(3);
  });
  it('has a ship that nobody walks through', () => { expect(walk([[-400, 215], [-376, 215.5]])).toBeGreaterThan(8); });
  it('leaves the way along the water free', () => { expect(walk([[-417, 257], [-428, 252], [-440, 246.6], [-452, 243], [-466, 241.4], [-480, 241.2], [-493, 241], [-505, 243]], 30)).toBeLessThan(0.4); });
});
