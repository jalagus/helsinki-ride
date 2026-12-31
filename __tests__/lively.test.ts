// Small things that make the town believable: the dark under wheels, lamps that glow in mist, a hand at the helm, and shorts of one black.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/game/townBike', async (real) => { const all = await real<{ TownBike: unknown }>(); return { ...all, Real: all.TownBike, TownBike: class { group = new THREE.Group(); update() {} distance() {} } }; });
vi.mock('../src/game/pedestrian', async (real) => ({ ...(await real<object>()), Pedestrian: class { group = new THREE.Group(); update() {} distance() {} } }));
import { SHEEN } from '../src/game/bikeModel';
import { Life } from '../src/game/life';
import { sheet, underTyres } from '../src/world/contact';
import { cruiser } from '../src/world/motorboats';
import { Obstacles } from '../src/world/obstacles';
import { settle } from '../src/world/props';
import { Terrain } from '../src/world/terrain';
import { Trams } from '../src/world/trams';
import { mapOf, TRAMMED } from './maps';
import { carStock } from '../src/world/carStock';

carStock(); // three seconds of work, once: before the tests, or the first of them pays for it

describe('what stands on the ground', () => {
  it('has a dark patch under each tyre, which reaches past it on all sides and lies on the road', () => {
    const [front, rear] = underTyres(0.5, -0.5).children as THREE.Mesh[];
    for (const [o, z] of [[front, 0.5], [rear, -0.5]] as const) {
      o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox!; expect((b.min.z + b.max.z) / 2).toBeCloseTo(z); expect(b.max.x).toBeGreaterThan(0.1); expect(b.max.z - z).toBeGreaterThan(0.2); expect(b.max.y).toBeLessThan(0.02); expect(b.min.y).toBeGreaterThan(0);
    }
  });
  it('knows on every sheet how far its edge is', () => { const g = sheet(0.9, 2.2, 0.6), uv = g.attributes.uv, e = g.attributes.aEdge; for (let k = 0; k < 4; k++) { expect(Math.abs(uv.getX(k))).toBeCloseTo(1.5); expect(Math.abs(uv.getY(k))).toBeCloseTo(2.8); expect([e.getX(k), e.getY(k)].map((v) => +v.toFixed(3))).toEqual([0.9, 2.2]); } });
});

describe('the cabin boat', () => {
  it('has someone at the helm on its way, and nobody at its berth', () => {
    const count = (moored: boolean) => { const p = cruiser('#eceeec', { moored, fine: false }).attributes.position; let n = 0; for (let k = 0; k < p.count; k++) if (p.getY(k) > 1.6 && p.getY(k) < 2.2 && p.getZ(k) > -0.4 && p.getZ(k) < 1.1) n++; return n; };
    expect(count(false)).toBeGreaterThan(count(true) + 100);
  });
});

describe('the shorts', () => { it('hardly shine, or sky and grass would dye them', () => { expect(SHEEN.bib).toBeLessThan(0.15); }); });

describe.each(TRAMMED.slice(0, 1).map((a) => [a.id, a] as const))('in %s', (id, area) => {
  const { world, ...rest } = mapOf(id), terrain = new Terrain({ world, ...rest }); settle(world, terrain); const walls = new Obstacles(world, [], terrain.bores, terrain.perch);
  it('the panes of trams use only what their material has: anything else and the shader does not compile, and nothing is drawn', () => {
    let panes = 0; new Trams(world, terrain).group.traverse((o) => {
      const m = (o as THREE.Mesh).material; if (!(m instanceof THREE.MeshPhysicalMaterial) || m.clearcoat) return; const s = { vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} }, before = s.fragmentShader.split('material.clearcoat').length;
      m.onBeforeCompile(s as never, null as never); panes++; expect(s.fragmentShader.split('material.clearcoat').length).toBe(before);
    }); expect(panes).toBeGreaterThan(0);
  });
  it('trams have lamps that glow at night and in mist, seen from ahead and from behind', () => {
    const life = new Life(world, terrain, walls, area.hand), trams = new Trams(world, terrain); life.heavy = trams.list[0].parts; (life as unknown as { movers: unknown[] }).movers.length = 0; trams.update(0.05, [], { x: 0, z: 0 });
    const halos = (night: number, mist: number, part: number, on: number) => {
      life.night = night; life.mist = mist; const p = trams.list[0].parts[part], beams = (life as unknown as { beams: { halo: (...a: unknown[]) => void } }).beams, seen = vi.spyOn(beams, 'halo');
      life.update(0, { x: p.x + Math.sin(p.heading) * on, z: p.z + Math.cos(p.heading) * on, y: 0, heading: 0, speed: 0, half: 0 } as never); const red = seen.mock.calls.map((c) => c[4]); seen.mockRestore(); return red;
    };
    expect(halos(1, 0, 0, 25)).toEqual([false, false]); expect(halos(0, 1, 0, 25)).toEqual([false, false]); expect(halos(1, 0, 2, -25)).toEqual([true, true]); expect(halos(0, 0, 0, 25)).toEqual([]);
  });
});
