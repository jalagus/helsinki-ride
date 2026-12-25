import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { parseMap } from '../src/world/data';
import { SURFACES, WATER } from '../src/world/surfaces';
import { Terrain } from '../src/world/terrain';

const load = (f: string) => { const b = gunzipSync(readFileSync(`public/map/${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const data = parseMap(load('world.json.gz'), load('ground.bin.gz')), terrain = new Terrain(data), SAND = SURFACES.indexOf('sand');
/** The big beach at Kasinonranta: pieces of its shoreline with the way inland. */
const pieces = data.world.shore.flatMap((r) => r.slice(1).map((b, i) => { const a = r[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a, b, l, x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, nx: (b[1] - a[1]) / l, nz: (a[0] - b[0]) / l }; }))
  .filter((p) => p.x > -500 && p.x < -400 && p.z > 235 && p.z < 275 && p.l > 0.05)
  .map((p) => (terrain.surface(p.x + p.nx * 2, p.z + p.nz * 2) === WATER ? { ...p, nx: -p.nx, nz: -p.nz } : p)).filter((p) => (terrain.surface(p.x + p.nx * 2, p.z + p.nz * 2) & 127) === SAND);

it('runs down to the water in a gentle slope, without a step', () => {
  expect(pieces.length).toBeGreaterThan(20);
  const h = (p: (typeof pieces)[number], d: number) => terrain.ground(p.x + p.nx * d, p.z + p.nz * d), share = (ok: (p: (typeof pieces)[number]) => boolean) => pieces.filter(ok).length / pieces.length;
  expect(share((p) => Math.abs(h(p, 0) - 0.02) < 0.05)).toBeGreaterThan(0.9);
  for (const d of [0, 1, 2, 3]) expect(share((p) => { const up = h(p, d + 1) - h(p, d); return up > 0 && up < 0.17; }), `from ${d} m`).toBeGreaterThan(0.9);
});

it('has a waterline that bends instead of breaking', () => {
  for (let i = 1; i < pieces.length; i++) {
    const [p, q] = [pieces[i - 1], pieces[i]]; if (p.b[0] !== q.a[0] || p.b[1] !== q.a[1]) continue;
    const t = Math.abs(Math.asin(Math.max(-1, Math.min(1, p.nx * q.nz - p.nz * q.nx)))) * 180 / Math.PI; expect(t, `at ${p.b}`).toBeLessThan(12);
  }
});
