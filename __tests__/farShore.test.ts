// The land across the water: in the right places, off the map, small enough to load, joined to the map's edge, and with the houses our other maps know.
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import * as THREE from 'three';
import { FarGround, FarShore } from '../src/world/farShore';
import type { Plants } from '../src/world/plants';
import { WATER } from '../src/world/surfaces';
import { inRing, Terrain } from '../src/world/terrain';
import { OFFSET } from '../src/world/crossings';
import { BUILT, mapOf } from './maps';

type P2 = [number, number];
const ringOf = ([, , x, z, ...s]: number[]) => { const out: P2[] = [[x, z]]; for (let k = 0; k < s.length; k += 2) { const [a, b] = out[out.length - 1]; out.push([a + s[k], b + s[k + 1]]); } return out; };
const middle = (p: P2[]) => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length] as P2;
const area = (p: P2[]) => Math.abs(p.reduce((s, [x, z], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * z; }, 0)) / 2;

describe.each(BUILT.map((a) => a.id))('the far shore of %s', (id) => {
  const map = mapOf(id), { world } = map, far = world.far!, terrain = new Terrain(map), g = new FarGround(far);
  it('keeps to its share of the download', () => { expect(gzipSync(JSON.stringify(far)).length).toBeLessThan(200_000); });
  it('has a character for every point and square', () => { expect(far.ground.length).toBe((far.w + 1) * (far.h + 1)); expect(far.cover.length).toBe(far.w * far.h); });
  it('leaves the mapped area alone', () => {
    let over = 0; for (let j = 0; j < far.h; j++) for (let i = 0; i < far.w; i++) { const x = far.x + (i + 0.5) * far.step, z = far.z + (j + 0.5) * far.step; if (g.cover(i, j) >= 0 && Math.max(Math.abs(x), Math.abs(z)) < world.half - 2 && terrain.surface(x, z) !== WATER) over++; }
    expect(over).toBeLessThan(40); // where an outline ends between two points of the grid
  });
  it('stands houses on land', () => { let wet = 0; for (const [, , x, z] of far.houses) if (!(g.at(x, z) > -1.5)) wet++; expect(wet / far.houses.length).toBeLessThan(0.03); });

  it('begins at the height of the map all along its edge', () => {
    const m = new THREE.MeshBasicMaterial(), plants = { beyond: () => new THREE.InstancedMesh(new THREE.BufferGeometry(), m, 1) } as unknown as Plants, group = new FarShore(world, terrain, m, plants, new THREE.Texture()).group;
    // Corners of the far land by square metre, highest first.
    const at = new Map<string, number>(); for (const o of group.children) { const p = (o as THREE.Mesh).geometry.getAttribute('position'); if (!p || !((o as THREE.Mesh).material as THREE.Material).customProgramCacheKey().includes('far land')) continue; for (let k = 0; k < p.count; k++) { const key = `${Math.round(p.getX(k))},${Math.round(p.getZ(k))}`; at.set(key, Math.max(at.get(key) ?? -99, p.getY(k))); } }
    const off: string[] = []; let seen = 0;
    const check = (x: number, z: number, u: number, v: number) => { const y = at.get(`${Math.round(x)},${Math.round(z)}`); if (y == null || terrain.surface(u, v) === WATER) return; const own = terrain.ground(u, v); if (own < 1) return; seen++; if (Math.abs(own - y) > 0.8) off.push(`${x}, ${z}: map ${own.toFixed(1)}, beyond ${y.toFixed(1)}`); };
    const e = world.half; for (let s = -e + 20; s < e - 20; s += 4) { check(-e, s, -e + 1.4, s); check(e, s, e - 1.4, s); check(s, -e, s, -e + 1.4); check(s, e, s, e - 1.4); if (id === 'otaniemi') { check(-700, s, -698.6, s); check(900, s, 898.6, s); } }
    expect(seen).toBeGreaterThan(20); expect(off.length / seen, off.slice(0, 5).join('; ')).toBeLessThan(0.06);
  });

  it('has the houses of our other maps, as high as they are there', () => {
    // Buildings with measured roofs stand here in parts, with heights of their own.
    const measured = new Set(readdirSync(new URL('../src/world/', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => { try { return [...readFileSync(new URL(`../src/world/${d.name}/measured.ts`, import.meta.url), 'utf8').matchAll(/^ {2}("(?:[^"\\]|\\.)*"): \[/gm)].map((m) => JSON.parse(m[1]) as string); } catch { return []; } }));
    const mine = far.houses.map((h) => ({ h: h[0], ring: ringOf(h) })), low: string[] = []; let all = 0;
    for (const other of BUILT) if (other.id !== id) {
      const dx = OFFSET[id][0] - OFFSET[other.id][0], dz = OFFSET[id][1] - OFFSET[other.id][1];
      for (const b of mapOf(other.id).world.buildings) {
        if (b.h < 15 || b.g != null || b.n && (measured.has(b.n) || b.n === 'Finago Tower') || area(b.p) < 150) continue;
        const p = b.p.map(([x, z]): P2 => [x + dx, z + dz]), c = middle(p); if (!inRing(c[0], c[1], p) || Math.max(Math.abs(c[0]), Math.abs(c[1])) < world.half + 30) continue;
        const here = mine.filter((q) => { const [x, z] = middle(q.ring); return inRing(x, z, p) || inRing(c[0], c[1], q.ring); }); if (!here.length) continue; // hidden from everywhere on this map
        all++; if (!here.some((q) => Math.abs(q.h - b.h) <= 4)) low.push(`${b.n ?? 'a house'} at ${c.map(Math.round).join(', ')}: ${b.h} there, ${here.map((q) => q.h).join(' and ')} here`);
      }
    }
    if (BUILT.length > 1) expect(all).toBeGreaterThan(10); expect(low.length / Math.max(1, all), low.slice(0, 6).join('; ')).toBeLessThan(0.03);
  });
});

describe('the far shore of Lauttasaari', () => {
  const g = new FarGround(mapOf('lauttasaari').world.far!);
  // Places read from OpenStreetMap: Pihlajasaari is land, the bay of Laajalahti and the sea in the south are water.
  it.each([['Pihlajasaari', 700, 2760, true], ['Laajalahti', -1330, -3900, false], ['the open sea', 0, 2100, false]] as const)('%s', (_, x, z, land) => { let dry = false; for (let a = -160; a <= 160; a += 20) for (let b = -160; b <= 160; b += 20) if (g.at(x + a, z + b) > 0) dry = true; expect(dry).toBe(land); });
});
