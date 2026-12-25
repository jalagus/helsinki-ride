import { describe, expect, it } from 'vitest';
import { barrierLines, isGate, leaves } from '../src/world/barriers';
import { Mesher, Town } from '../src/world/buildings';
import { scatterBoulders } from '../src/world/boulders';
import { gates } from '../src/world/gates';
import { embassyLines } from '../src/world/north/kuusisaari';
import { isVilla, villa } from '../src/world/north/villa';
import { SURFACES } from '../src/world/surfaces';
import { Terrain } from '../src/world/terrain';
import { mapOf } from './maps';

const data = mapOf('kuusisaari'), terrain = new Terrain(data), { world } = data;
const across = ([ax, az, bx, bz]: number[], [cx, cz, dx, dz]: number[]) => { const s = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => Math.sign((qx - px) * (rz - pz) - (qz - pz) * (rx - px)); return s(ax, az, bx, bz, cx, cz) !== s(ax, az, bx, bz, dx, dz) && s(cx, cz, dx, dz, ax, az) !== s(cx, cz, dx, dz, bx, bz); };

describe('villas and what stands round their gardens', () => {
  it('no hedge, garden wall or gate leaf stands across a way', () => {
    const stopped: string[] = [];
    for (const b of world.barriers) if (b.k === 'gate' || b.k === 'hedge' || b.m === 'stone') for (const l of barrierLines(b)) for (const e of world.edges) if (!e.t && e.d == null) for (let i = 1; i < e.p.length; i++) if (across(l, [...e.p[i - 1], ...e.p[i]])) stopped.push(`${b.k} at ${l.map(Math.round)} on ${e.n ?? e.k}`);
    expect(stopped).toEqual([]);
  });
  it('nobody is led through the gates of the embassy', () => {
    for (const p of embassyLines()) for (let k = 1; k < p.length; k++) for (const e of world.edges) for (let i = 1; i < e.p.length; i++) expect(across([...p[k - 1], ...p[k]], [...e.p[i - 1], ...e.p[i]]), `${p[k]} ${e.n ?? e.k}`).toBe(false);
  });
  it('gates open into the garden and have posts on both sides', () => {
    const all = world.barriers.filter(isGate); expect(all.length).toBeGreaterThan(30);
    for (const b of all) { const { lines, posts } = leaves(b); expect(posts).toHaveLength(2); for (const [x, z, u, v] of lines) expect(Math.hypot(u - x, v - z)).toBeLessThan(4.6); }
  });
  it('gives every villa walls, a way in and no more triangles than it needs', () => {
    const town = new Town(world.buildings, terrain), all = world.buildings.filter(isVilla); expect(all.length).toBeGreaterThan(80);
    for (const b of all) {
      const m = new Mesher(), at = `villa at ${b.p[0]}`; m.fine = new Mesher(); villa(m, b, terrain, town);
      expect(m.pos.every(Number.isFinite) && m.fine.pos.every(Number.isFinite), at).toBe(true); expect(m.pos.length / 9, at).toBeLessThan(9000); expect(m.fine.pos.length / 9, at).toBeLessThan(26000);
      expect(m.style.length).toBe(m.pos.length); expect(m.wall.length / 4, at).toBe(m.pos.length / 3);
    }
    const g = new Mesher(); gates(g, world.barriers, terrain); expect(g.pos.length > 0 && g.pos.every(Number.isFinite)).toBe(true);
  });
  it('leaves Kaskisaari without kerbs, with stones beside its lanes and none on them', () => {
    const kerb = SURFACES.indexOf('kerb'); let found = 0;
    for (let x = 200; x < 420; x += 1.5) for (let z = 700; z < 1000; z += 1.5) { if (terrain.surface(x, z) === kerb) found++; expect(terrain.sunk(x, z)).toBe(0); }
    expect(found).toBe(0);
    const near = scatterBoulders(world, terrain).filter((b) => world.edges.some((e) => e.k === 'residential' && e.p.some(([x, z]) => z > 700 && Math.hypot(b.x - x, b.z - z) < 8))); expect(near.length).toBeGreaterThan(10);
    for (const b of near) expect([1, 2, 16]).not.toContain(terrain.surface(b.x, b.z));
  });
});
