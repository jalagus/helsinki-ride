import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseMap } from '../src/world/data';
import { fences, hang } from '../src/world/hung';
import { SOLID } from '../src/world/surfaces';
import { inRing, Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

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

describe.each(BUILT.filter((a) => (mapOf(a.id).world.hung ?? []).length).map((a) => a.id))('lamps on wires: %s', (id) => {
  const { world } = mapOf(id), ground = new Terrain(mapOf(id)), drawn = hang(world, ground);
  it('all hang that are in the map', () => {
    expect(world.hung!.filter(([x, z]) => !drawn.some((h) => h.x === x && h.z === z)).map(([x, z]) => `${x}, ${z}`)).toEqual([]); expect(drawn).toHaveLength(world.hung!.length);
  });
  it('have no post in the road of a bridge', () => {
    // Beneath a deck the map's class is that of the ground below, which once let a post stand between the lanes.
    const on = drawn.flatMap((h) => h.poles).filter(([x, z]) => ground.deck(x, z) != null && Array.from({ length: 16 }, (_, k) => (k * Math.PI) / 8).every((a) => ground.deck(x + Math.cos(a) * 1, z + Math.sin(a) * 1) != null));
    expect(on.map(([x, z]) => `${x.toFixed(1)}, ${z.toFixed(1)}`)).toEqual([]);
  });
  it('have wires that reach both sides and go through no house', () => {
    const bad: string[] = [];
    for (const h of drawn) for (const [x, y, z] of h.ends) {
      const l = Math.hypot(x - h.x, z - h.z); if (l > 34) bad.push(`${h.x}, ${h.z}: ${l.toFixed()} m`);
      for (let d = 0.5; d < l - 0.6; d += 0.5) { const u = h.x + ((x - h.x) * d) / l, v = h.z + ((z - h.z) * d) / l; const b = world.buildings.find((q) => Math.abs(q.p[0][0] - u) < 120 && Math.abs(q.p[0][1] - v) < 120 && inRing(u, v, q.p)); if (b && Math.min(...b.p.map(([i, j]) => ground.ground(i, j))) + b.h > Math.min(y, h.y)) { bad.push(`${h.x}, ${h.z}: house at ${u.toFixed()}, ${v.toFixed()}`); break; } }
    }
    expect(bad).toEqual([]);
  });
  it('have no post in the road or in the bed of a tram', () => {
    const rails = (world.rails ?? []).flatMap((r) => r.p.slice(1).map((b, i) => [...r.p[i], ...b])), bad = drawn.flatMap((h) => h.poles).filter(([x, z]) => { const c = ground.surface(x, z); return c >= SOLID || c === 1 || c === 16 || rails.some(([ax, az, bx, bz]) => { const ux = bx - ax, uz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(x - ax - ux * k, z - az - uz * k) < 1.85; }); });
    expect(bad).toEqual([]);
  });
});
