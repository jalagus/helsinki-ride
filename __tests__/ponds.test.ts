// The ponds of finished maps: water on the ground's own level, a bed below it, and nobody in it. `MAPS=<folder>` looks at maps built elsewhere.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AREAS } from '../src/areas';
import { homes } from '../src/game/waterfowl';
import { parseMap } from '../src/world/data';
import { Ponds } from '../src/world/ponds';
import { reedTufts } from '../src/world/reeds';
import { WATER } from '../src/world/surfaces';
import { inRing, Terrain } from '../src/world/terrain';

const FOLDER = resolve(process.env.MAPS ?? 'public/map');
/** The largest that must be there, so that the test cannot pass on a map without any. */
const KNOWN: Record<string, number> = { munkkiniemi: 5, otaniemi: 1 };
const buffer = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

describe.each(AREAS.filter((a) => a.id !== 'lauttasaari' && existsSync(resolve(FOLDER, a.id, 'world.json.gz'))).map((a) => a.id))('the ponds of %s', (id) => {
  const file = (n: string) => gunzipSync(readFileSync(resolve(FOLDER, id, n)));
  const map = parseMap(buffer(file('world.json.gz')), buffer(file('ground.bin.gz'))), terrain = new Terrain(map), ponds = map.world.ponds ?? [];
  /** Points at least `off` metres inside the water's edge. */
  const inside = (o: [number, number][], holes: [number, number][][], off: number) => {
    const xs = o.map((p) => p[0]), zs = o.map((p) => p[1]), out: [number, number][] = [], step = Math.max(1, (Math.max(...xs) - Math.min(...xs)) / 25), wet = (x: number, z: number) => inRing(x, z, o) && !holes.some((h) => inRing(x, z, h));
    for (let x = Math.min(...xs); x < Math.max(...xs); x += step) for (let z = Math.min(...zs); z < Math.max(...zs); z += step) if (Array.from({ length: 8 }, (_, k) => k * 0.785).every((a) => wet(x + Math.cos(a) * off, z + Math.sin(a) * off))) out.push([x, z]);
    return out;
  };
  it('are in the map', () => expect(ponds.length).toBeGreaterThanOrEqual(KNOWN[id] ?? 0));
  it('have a shoreline that follows their outline, without teeth', () => {
    // The outline runs half a metre outside the water: there it is dry, and as far on the other side it is wet.
    const bad = ponds.filter((p) => p.k !== 'pool').map((p) => {
      let off = 0, all = 0;
      p.o.forEach(([ax, az], i) => {
        const [bx, bz] = p.o[(i + 1) % p.o.length], l = Math.hypot(bx - ax, bz - az), nx = (bz - az) / l, nz = (ax - bx) / l;
        for (let t = 0.6; t < l - 0.6; t += 0.3) {
          const x = ax + (bx - ax) * t / l, z = az + (bz - az) * t / l, s = inRing(x + nx * 0.1, z + nz * 0.1, p.o) ? 1 : -1, at = (d: number) => terrain.ground(x + nx * s * d, z + nz * s * d) - p.y;
          if (terrain.deck(x, z) != null) continue;
          all++; if (at(0.15) < 0 || at(0.85) > 0) off++;
        }
      });
      return [Math.round(p.o[0][0]), Math.round(p.o[0][1]), +(off / Math.max(1, all)).toFixed(2)];
    });
    if (process.env.SHOW) console.log(id, JSON.stringify(bad));
    expect(bad.filter(([, , share]) => share > 0.15)).toEqual([]);
  });
  it('hold their water: the bed lies below it, and nobody rides or walks there', () => {
    const bad = ponds.flatMap((p, k) => inside(p.o, p.i ?? [], 2).filter(([x, z]) => terrain.deck(x, z) == null && (terrain.ground(x, z) > p.y - 0.05 || terrain.surface(x, z) !== WATER || !terrain.wet(x, z, p.y))).slice(0, 1).map((q) => `${p.n ?? p.k} ${k} at ${q.map(Math.round)}`));
    expect(bad).toEqual([]);
  });
  it('do not run over: the bank stands above the water nearly everywhere', () => {
    const bad = ponds.filter((p) => p.k !== 'pool').filter((p) => { const low = p.o.filter(([x, z], i) => { const [bx, bz] = p.o[(i + 1) % p.o.length], [ax, az] = p.o[(i + p.o.length - 1) % p.o.length], l = Math.hypot(bx - ax, bz - az) || 1, s = inRing(x + ((bz - az) / l) * 0.3, z - ((bx - ax) / l) * 0.3, p.o) ? -1 : 1; return terrain.ground(x + ((bz - az) / l) * 0.6 * s, z - ((bx - ax) / l) * 0.6 * s) < p.y - 0.12; }).length; return low > p.o.length * 0.15; });
    expect(bad.map((p) => `${p.n ?? p.k} at ${p.o[0].map(Math.round)}`)).toEqual([]);
  });
  it('have paving round a pool', () => {
    for (const p of ponds.filter((q) => q.k === 'pool')) { expect(p.r!.length).toBeGreaterThan(3); expect(p.r!.every(([x, z]) => !inRing(x, z, p.o))).toBe(true); }
  });
  it('are told from the sea, and no bird or reed of the sea lives in them', () => {
    const shut = ponds.flatMap((p) => inside(p.o, p.i ?? [], 1.5).filter(([x, z]) => terrain.pond(x, z) !== p.y).slice(0, 1)); expect(shut).toEqual([]);
    expect([...homes(map.world, terrain), ...reedTufts(map.world, terrain).map(([x, z]) => ({ x, z }))].filter((h) => terrain.pond(h.x, h.z) != null)).toEqual([]);
  });
  it('keep ways out', () => {
    const bad = map.world.edges.filter((e) => e.d == null && !e.t).flatMap((e) => e.p.filter(([x, z]) => ponds.some((p) => inRing(x, z, p.o) && !(p.i ?? []).some((h) => inRing(x, z, h))) && terrain.surface(x, z) === WATER).slice(0, 1).map(([x, z]) => `${e.n ?? e.k} at ${Math.round(x)}, ${Math.round(z)}`));
    expect(bad).toEqual([]);
  });
  it('are drawn as level faces that look up', () => {
    const g = new Ponds(map.world, { value: 0 }).group, v = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(); let down = 0;
    for (const m of (g.children as THREE.Mesh[]).filter((c) => c.name !== 'rim')) { const p = m.geometry.getAttribute('position'), i = m.geometry.index!; for (let k = 0; k < i.count; k += 3) { v.fromBufferAttribute(p, i.getX(k)); u.fromBufferAttribute(p, i.getX(k + 1)).sub(v); w.fromBufferAttribute(p, i.getX(k + 2)).sub(v); if (u.cross(w).y < 0) down++; } }
    expect(down).toBe(0); expect(g.children.length > 0).toBe(ponds.length > 0);
  });
});
