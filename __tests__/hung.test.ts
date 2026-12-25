import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseMap } from '../src/world/data';
import { fences, hang } from '../src/world/hung';
import { SOLID } from '../src/world/surfaces';
import { Terrain } from '../src/world/terrain';

const load = (f: string) => { const b = gunzipSync(readFileSync(`public/map/${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(load('world.json.gz'), load('ground.bin.gz')), t = new Terrain(map), list = hang(map.world, t);

describe('lamps on wires', () => {
  it('light Isokaari from end to end', () => {
    const lamps = [...map.world.lamps, ...list.map((h) => [h.x, h.z])];
    for (const e of map.world.edges) if (e.n === 'Isokaari') for (const [x, z] of e.p) expect(Math.min(...lamps.map((l) => Math.hypot(l[0] - x, l[1] - z))), `${x}, ${z}`).toBeLessThan(45);
  });
  it('hang high above the street, from posts beside it or from walls', () => {
    expect(list.length).toBeGreaterThan(100);
    for (const h of list) {
      expect(h.y - t.street(h.x, h.z)).toBeGreaterThan(6);
      for (const [x, , z] of h.ends) expect(Math.hypot(x - h.x, z - h.z)).toBeGreaterThan(1);
      for (const [x, z] of h.poles) { const c = t.surface(x, z); expect(c < SOLID && c !== 1 && c !== 16, `${x}, ${z}`).toBe(true); }
    }
  });
  it('have no post on a line that is ridden or walked', () => {
    for (const [x, z] of list.flatMap((h) => h.poles)) for (const e of map.world.edges) for (let i = 1; i < e.p.length; i++) {
      const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], ux = bx - ax, uz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1)));
      if (Math.hypot(x - ax - ux * k, z - az - uz * k) < 1) throw new Error(`${x}, ${z} on ${e.k}`);
    }
  });
});

it('fences() leads out of a hedge by the shorter way', () => {
  const f = fences({ barriers: [{ k: 'hedge', p: [[0, 0], [10, 0]] }] })(5, 0.1, 0.2)!;
  expect([f.x, f.z]).toEqual([0, 1]); expect(f.need).toBeCloseTo(0.65);
});
