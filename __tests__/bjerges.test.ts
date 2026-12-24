// The rock garden of Villa Bjerges: the real map files, the house, the stones and the planting against each other.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PATHS, POND, stonework, waterLevel } from '../src/world/bjerges';
import { Mesher } from '../src/world/buildings';
import { parseMap } from '../src/world/data';
import { planting } from '../src/world/flowers';
import { landmark } from '../src/world/landmarks';
import { Obstacles } from '../src/world/obstacles';
import { Terrain } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(new URL(`../public/map/${f}`, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz')), terrain = new Terrain(map);

describe('Villa Bjerges', () => {
  it('draws the house and its garden without broken triangles', () => {
    const found = map.world.buildings.filter((b) => b.n === 'Villa Bjerges'), m = new Mesher();
    expect(found).toHaveLength(1);
    landmark(m, found[0], terrain);
    let bad = 0, top = 0;
    for (let i = 0; i < m.pos.length; i += 3) { top = Math.max(top, m.pos[i + 1]); if (!(Math.abs(Math.hypot(m.nor[i], m.nor[i + 1], m.nor[i + 2]) - 1) < 0.01) || !Number.isFinite(m.pos[i] + m.pos[i + 1] + m.pos[i + 2])) bad++; }
    expect(bad).toBe(0); expect(top).toBeGreaterThan(34);
  });

  it('can be walked from the street through the gate to the terrace and up to the yard', () => {
    const o = new Obstacles(map.world);
    for (const p of PATHS) for (let i = 1; i < p.length; i++) for (let k = 0; k <= 10; k++) {
      const x = p[i - 1][0] + ((p[i][0] - p[i - 1][0]) * k) / 10, z = p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * k) / 10;
      expect(o.push(x, z, 0.3, { x: 0, z: 0 }, terrain.ground(x, z)), `${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(false);
    }
    // The steep steps rise about two metres without a jump.
    const f = terrain.flights[8];
    expect(f.b[2] - f.a[2]).toBeGreaterThan(1.4);
    expect(terrain.ground(393, -582)).toBeCloseTo(24.05, 1);
  });

  it('keeps flowers off the paths and the pond full', () => {
    const plants = planting(terrain);
    expect(plants.length).toBeGreaterThan(900);
    expect(plants.every((p) => Number.isFinite(p.x + p.y + p.z))).toBe(true);
    const inWay = plants.filter((p) => !['chain', 'rose', 'creeper', 'honeysuckle', 'clematis'].includes(p.kind) && PATHS.some((l) => l.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 0.5)));
    expect(inWay).toHaveLength(0);
    expect(waterLevel(terrain)).toBeGreaterThan(terrain.ground(...POND));
    expect(stonework(terrain).every((s) => Number.isFinite(s.x + s.y + s.z) && s.sx > 0)).toBe(true);
  });
});
