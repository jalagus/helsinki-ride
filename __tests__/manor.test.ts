// The manor stands on a walled terrace above Otavantie; this checks the real map files and the model against each other.
import { finer, walls } from '../src/world/grass';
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

describe('grass at the edge of the upper level', () => {
  it('stands on the ground of its own side, not on the face of the wall', () => {
    const fine = finer(map, terrain).image.data as Int16Array, wall = walls(map, terrain), at = wall.at.image.data as Uint16Array, cuts = wall.cuts.image.data as Int16Array, { half, grid } = map.world, M = 2 * half + 1, n = map.size - 1;
    /** As `fineAt` in grow.wgsl and grass.ts. */
    const height = (x: number, z: number) => {
      const u = x + half, v = z + half, i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, h = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => fine[(j + b) * M + i + a]), ci = Math.floor(i / grid), cj = Math.floor(j / grid), block = at[cj * n + ci];
      if (block) {
        const o = (((block - 1) * grid * grid + (j % grid) * grid + (i % grid)) * 2) * 4, l = [...cuts.subarray(o, o + 4)].map((c) => c / 1024), far = cuts.subarray(o + 4, o + 8), side = (a: number, b: number) => (l[2] - l[0]) * (b - l[1]) - (l[3] - l[1]) * (a - l[0]) > 0, a = i % grid, b = j % grid;
        if (l.some((c) => c)) [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([s, t], k) => { if (side(a + s, b + t) !== side(a + p, b + q)) h[k] = far[k]; });
      }
      const f = (x + half) / grid, g = (z + half) / grid, ki = Math.floor(f), kj = Math.floor(g), fu = f - ki, fv = g - kj, c = map.heights, k = kj * map.size + ki, coarse = fu > fv ? c[k] + fu * (c[k + 1] - c[k]) + fv * (c[k + map.size + 1] - c[k + 1]) : c[k] + fv * (c[k + map.size] - c[k]) + fu * (c[k + map.size + 1] - c[k + map.size]);
      return coarse + (p > q ? h[0] + p * (h[1] - h[0]) + q * (h[2] - h[1]) : h[0] + q * (h[3] - h[0]) + p * (h[2] - h[3])) / 100;
    };
    let all = 0, off = 0;
    for (const o of map.world.upper!.o) o.forEach(([ax, az], k) => {
      const [bx, bz] = o[(k + 1) % o.length], l = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / l, nz = (bx - ax) / l;
      for (let s = 0.3; s < l - 0.3; s += 0.23) for (const d of [-0.6, -0.3, -0.1, 0.1, 0.3, 0.6]) { const x = ax + ((bx - ax) * s) / l + nx * d, z = az + ((bz - az) * s) / l + nz * d; all++; if (Math.abs(height(x, z) - terrain.side(x, z, terrain.level(x, z))) > 0.15) off++; }
    });
    expect(all).toBeGreaterThan(2000); expect(off / all).toBeLessThan(0.02);
  });
});
