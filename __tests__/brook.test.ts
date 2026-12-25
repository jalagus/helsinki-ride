import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseMap } from '../src/world/data';
import { Terrain } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(`public/map/${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz')), terrain = new Terrain(map), brook = map.world.brook!, bridge = map.world.bridges.find((b) => b.own)!;

describe('the stream at Kasinonranta', () => {
  it('runs downhill all the way to the sea', () => {
    for (let i = 1; i < brook.length; i++) expect(brook[i][2]).toBeLessThanOrEqual(brook[i - 1][2]);
    expect(brook.at(-1)![2]).toBeLessThan(0);
  });
  it('lies in a bed below its water', () => {
    for (const [x, z, y] of brook.slice(1, -2)) expect(terrain.ground(x, z)).toBeLessThan(y - 0.05);
  });
  it('passes beneath a deck that joins the path at both ends', () => {
    const [mx, mz, top] = bridge.p[4]; expect(top - terrain.ground(mx, mz)).toBeGreaterThan(0.7);
    const [a, b] = [bridge.p[0], bridge.p.at(-1)!], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    let last = terrain.ride(a[0] - ux * 3, a[1] - uz * 3, 2);
    for (let s = -2.8; s < l + 3; s += 0.2) { const y = terrain.ride(a[0] + ux * s, a[1] + uz * s, 2); expect(Math.abs(y - last)).toBeLessThan(0.08); last = y; }
  });
});
