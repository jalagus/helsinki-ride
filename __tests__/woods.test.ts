// The woods are as dense as the crowns measured from the air (HSY 2024), and the ways through them stay open.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseMap } from '../src/world/data';
import { SOLID, WATER } from '../src/world/surfaces';
import { Terrain } from '../src/world/terrain';
import { shapeOf } from '../src/world/treeModels';

const SAND = 10; // as in tools/map/build.py
const read = (f: string) => { const b = gunzipSync(readFileSync(new URL(`../public/map/${f}`, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz')), terrain = new Terrain(map), { world } = map;
const trees = world.trees.filter((t) => t[4]), at = (x: number, z: number) => map.surface[Math.floor(z + world.half) * 2 * world.half + Math.floor(x + world.half)];

/** Share of the land in a rectangle that lies under crowns, and trees per hectare of it. */
function canopy([x0, z0, x1, z1]: number[]) {
  const w = x1 - x0, d = z1 - z0, under = new Uint8Array(w * d); let land = 0, covered = 0, stems = 0;
  for (const [x, z, , , r] of trees) {
    if (x > x0 && x < x1 && z > z0 && z < z1) stems++;
    for (let j = Math.max(0, Math.floor(z - r! - z0)); j < Math.min(d, z + r! - z0); j++) for (let i = Math.max(0, Math.floor(x - r! - x0)); i < Math.min(w, x + r! - x0); i++) if ((x0 + i + 0.5 - x) ** 2 + (z0 + j + 0.5 - z) ** 2 < r! * r!) under[j * w + i] = 1;
  }
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) if (at(x0 + i, z0 + j) !== WATER) { land++; covered += under[j * w + i]; }
  return { share: covered / land, perHectare: (stems / land) * 10000 };
}

describe('the woods', () => {
  // The last number is the share measured from the air.
  it.each([
    ['Särkiniemi', [-420, 1130, 130, 1480], 0.56], ['Länsiulapanniemi', [-1480, 100, -1020, 600], 0.51], ['Takaniemi', [-930, 230, -780, 520], 0.54], ['Vaskiniemi', [-1480, -560, -1180, -280], 0.62],
    ['Lemislahti', [-1000, -900, -560, -600], 0.41], ['Myllykallio', [-930, -420, -560, 40], 0.38], ['Kotkavuori', [-80, -900, 330, -560], 0.32], ['Veijarivuori', [330, 1050, 680, 1450], 0.46], ['the west shore', [-1300, -300, -1050, 120], 0.32],
  ] as [string, number[], number][])('cover %s as in reality', (_, box, real) => {
    const { share, perHectare } = canopy(box);
    expect(share).toBeGreaterThan(real - 0.13); expect(share).toBeLessThan(real + 0.06); expect(perHectare).toBeGreaterThan(real * 450);
  });

  it('leave the open rock on Myllykallio open', () => { expect(canopy([-800, -240, -740, -180]).share).toBeLessThan(0.35); });

  it('leave roads and paths clear of trunks', () => {
    const cells = new Map<string, typeof trees>();
    for (const t of world.trees) if (t[4] || t[2] === 'snag') { // those without a crown radius were placed by hand
      const k = `${Math.floor(t[0] / 10)},${Math.floor(t[1] / 10)}`, list = cells.get(k); if (list) list.push(t); else cells.set(k, [t]); }
    let close = 0, length = 0;
    for (const e of world.edges) if (e.d === undefined) for (let i = 1; i < e.p.length; i++) {
      const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], long = Math.hypot(bx - ax, bz - az); length += long;
      for (let s = 0; s < long; s += 1) {
        const x = ax + ((bx - ax) * s) / long, z = az + ((bz - az) * s) / long, i0 = Math.floor(x / 10), j0 = Math.floor(z / 10);
        for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) for (const t of cells.get(`${i0 + p},${j0 + q}`) ?? []) if (Math.hypot(t[0] - x, t[1] - z) - shapeOf(t).trunk < 0.45) close++;
      }
    }
    expect(length).toBeGreaterThan(50000); expect(close).toBe(0);
  });

  it('stand on dry land, not in the sea, on beaches or inside houses', () => {
    const wrong = trees.filter(([x, z]) => { const s = at(x, z); return s === WATER || s === SAND || s >= SOLID; });
    expect(wrong.length).toBeLessThan(trees.length * 0.004); // some trees of the city's register stand in sand or beside mapped walls
    expect(terrain.ground(trees[0][0], trees[0][1])).toBeGreaterThan(-1);
  });
});
