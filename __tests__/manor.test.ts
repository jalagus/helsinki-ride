// The manor stands on a walled terrace above Otavantie; this checks the real map files and the model against each other.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Mesher } from '../src/world/buildings';
import { parseMap } from '../src/world/data';
import { landmark } from '../src/world/landmarks';
import { Terrain } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(new URL(`../public/map/${f}`, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz')), terrain = new Terrain(map);

describe('Lauttasaari manor', () => {
  it('stands on a terrace three metres above the street, with its garden level beside it', () => {
    const street = terrain.ground(24, -200), terrace = terrain.ground(-4, -194), garden = terrain.ground(-28, -211);
    expect(terrace - street).toBeGreaterThan(2.7);
    expect(Math.abs(garden - terrace)).toBeLessThan(0.5);
    // The garden wall is a sheer drop to the drive.
    expect(terrain.ground(-39, -214) - terrain.ground(-42.5, -214)).toBeGreaterThan(1.8);
  });

  it('draws the manor and the villa without broken triangles, to their full height', () => {
    for (const [name, height] of [['Lauttasaaren kartano', 19], ['Punainen huvila', 14], ['Länsimetron pystykuilu', 7]] as const) {
      const m = new Mesher(), found = map.world.buildings.filter((b) => b.n === name);
      expect(found.length).toBeGreaterThan(0);
      for (const b of found) landmark(m, b, terrain);
      let top = 0, bad = 0;
      for (let i = 0; i < m.pos.length; i += 3) {
        top = Math.max(top, m.pos[i + 1]);
        if (!(Math.abs(Math.hypot(m.nor[i], m.nor[i + 1], m.nor[i + 2]) - 1) < 0.01) || !Number.isFinite(m.pos[i] + m.pos[i + 1] + m.pos[i + 2])) bad++;
      }
      expect(bad).toBe(0); expect(m.wall.every(Number.isFinite)).toBe(true); expect(top).toBeGreaterThan(height);
    }
  });
});
