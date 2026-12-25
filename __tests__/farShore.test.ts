// The land across the water: in the right places, off the map, and small enough to load.
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { World } from '../src/world/data';
import { FarGround } from '../src/world/farShore';

const world = JSON.parse(gunzipSync(readFileSync(new URL('../public/map/world.json.gz', import.meta.url))).toString()) as World, far = world.far!, g = new FarGround(far);

describe('the far shore', () => {
  it('keeps to its share of the download', () => { expect(gzipSync(JSON.stringify(far)).length).toBeLessThan(150_000); });
  it('has a character for every point and square', () => { expect(far.ground.length).toBe((far.w + 1) * (far.h + 1)); expect(far.cover.length).toBe(far.w * far.h); });
  // Places read from OpenStreetMap: Pihlajasaari is land, the bay of Laajalahti and the sea in the south are water.
  it.each([['Pihlajasaari', 700, 2760, true], ['Laajalahti', -1330, -3900, false], ['the open sea', 0, 2100, false]] as const)('%s', (_, x, z, land) => { let dry = false; for (let a = -160; a <= 160; a += 20) for (let b = -160; b <= 160; b += 20) if (g.at(x + a, z + b) > 0) dry = true; expect(dry).toBe(land); });
  it('leaves the mapped area alone', () => { for (let j = 0; j < far.h; j++) for (let i = 0; i < far.w; i++) if (g.cover(i, j) >= 0) expect(Math.max(Math.abs(far.x + (i + 0.5) * far.step), Math.abs(far.z + (j + 0.5) * far.step))).toBeGreaterThan(world.half); });
  it('stands houses on land', () => { let wet = 0; for (const [, , x, z] of far.houses) if (!(g.at(x, z) > -1.5)) wet++; expect(wet / far.houses.length).toBeLessThan(0.02); });
});
