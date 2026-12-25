// The ground against the city's 1 m elevation model (heights.json, made by tools/map/reference.py) and the spot heights of its base map.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseMap } from '../src/world/data';
import { Terrain } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(new URL(`../public/map/${f}`, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const terrain = new Terrain(parseMap(read('world.json.gz'), read('ground.bin.gz')));
const model = JSON.parse(readFileSync(new URL('./heights.json', import.meta.url), 'utf8')) as [number, number, number][];
/** The surveyed ground, without the shape that bare rock is given on top. */
const survey = (x: number, z: number) => terrain.side(x, z, terrain.level(x, z)) - terrain.rise(x, z);
const inside = (x0: number, z0: number, x1: number, z1: number) => model.filter(([x, z]) => x > x0 && x < x1 && z > z0 && z < z1);
const errors = (points: typeof model) => { const e = points.map(([x, z, cm]) => Math.abs(survey(x, z) - cm / 100)).sort((a, b) => a - b); return (q: number) => e[Math.floor(q * (e.length - 1))]; };

describe('the height of the ground', () => {
  it.each([
    ['the whole island', -1600, -1600, 1000, 1500, 900], ['Takaniemi', -1010, 40, -690, 540, 250], ['Länsiulapanniemi', -1420, 60, -1010, 640, 60], ['Myllykallio and Kotkavuori', -1050, -760, 420, 0, 200], ['Vattuniemi and the south', -430, 250, 820, 1480, 200],
  ] as const)('follows the elevation model: %s', (_, x0, z0, x1, z1, least) => {
    const points = inside(x0, z0, x1, z1), at = errors(points);
    expect(points.length).toBeGreaterThan(least); expect(at(0.5)).toBeLessThan(0.06); expect(at(0.95)).toBeLessThan(0.25); expect(at(0.99)).toBeLessThan(0.7);
  });

  it('agrees with the spot heights of the base map round Takaniemi', () => {
    for (const [x, z, h] of [[-806, 54, 11.0], [-849, 38, 11.6], [-846, 148, 6.9], [-740, 170, 6.3], [-877, 230, 3.0], [-837, 473, 2.4], [-1162, 505, 14.0], [-1150, 317, 11.6], [-1026, 483, 6.6]]) expect(Math.abs(survey(x, z) - h), `${x}, ${z}`).toBeLessThan(0.5);
  });

  it('puts bare rock round the survey, not on top of it', () => {
    let sum = 0, n = 0; for (let x = -900; x < -650; x += 1.7) for (let z = -330; z < -150; z += 1.7) if (terrain.surface(x, z) === 9) { sum += terrain.rise(x, z); n++; }
    expect(n).toBeGreaterThan(1000); expect(Math.abs(sum / n)).toBeLessThan(0.4);
  });
});
