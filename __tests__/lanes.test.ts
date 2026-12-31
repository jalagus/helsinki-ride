// Cars must keep to the carriageway on the shipped map: nobody drives on pavements, paths or in parks, and nobody parks there.
import { Drive, Ways } from '../src/game/ways';
import { carLines } from '../src/world/cars';
import { Obstacles } from '../src/world/obstacles';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

const ASPHALT = new Set([1, 3, 13, 16]), OFF = new Set([0, 2, 5, 6, 7, 8, 9, 10, 11, 14]); // carriageway; yard, path, gravel, lawn, meadow, forest, rock, sand, plants, reed
let seed = 9; const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

describe.each(BUILT.map((a) => a.id))('cars: %s', (id) => {
  const map = mapOf(id), terrain = new Terrain(map), all = [...map.world.edges, ...(map.world.drives ?? [])], edges = all, ways = new Ways(all, 'car');
  /** The grid is a metre coarse, so a wheel is off the road only where the road is not within half a metre either. */
  const off = (x: number, z: number) => OFF.has(terrain.surface(x, z) & 127) && ![[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([i, j]) => ASPHALT.has(terrain.surface(x + i, z + j)));
  const parked = new Obstacles({ ...map.world, buildings: [], trees: [], lamps: [], stacks: [], block: [], barriers: carLines(map.world).map((p) => ({ k: 'rail' as const, p })) }), out = { x: 0, z: 0 };
  const seen = { wheels: 0, off: 0, longest: 0, where: '', hits: 0, jumps: 0 };
  for (const e of ways.list) for (const dir of [1, -1] as const) {
    if (!ways.may({ e, dir }) || (edges[e].o && dir < 0)) continue;
    const d = new Drive(ways, { e, dir }, 0, random); let run = 0, was = d.at(0);
    for (let k = 0; k < 70 && d.go(1); k++) {
      const p = d.at(0); if (Math.hypot(p.x - was.x, p.z - was.z) > 1.3) seen.jumps++; was = p; if (d.edge.d != null) continue;
      const gravel = terrain.surface(p.x, p.z) === 5; // some streets of Espoo are gravel, by the city's register: there the road is what is gravel under the whole car
      let any = false; for (const u of [1.35, -1.35]) for (const o of [0.78, -0.78]) { seen.wheels++; if (!(gravel && terrain.surface(p.x + p.dx * u - p.dz * o, p.z + p.dz * u + p.dx * o) === 5) && off(p.x + p.dx * u - p.dz * o, p.z + p.dz * u + p.dx * o)) { seen.off++; any = true; } }
      run = any ? run + 1 : 0; if (run > seen.longest) { seen.longest = run; seen.where = `${d.edge.n ?? d.edge.k} at ${p.x.toFixed()}, ${p.z.toFixed()}`; }
      for (const u of [1.7, 0, -1.7]) if (parked.push(p.x + p.dx * u, p.z + p.dz * u, 0.8, out)) seen.hits++;
    }
  }
  it('keep their wheels on the carriageway; at most they cross a pavement that a side street runs over', () => { expect(seen.wheels).toBeGreaterThan(id === 'kuusisaari' ? 50_000 : 200_000); expect(seen.off / seen.wheels).toBeLessThan(0.004); expect(seen.longest, seen.where).toBeLessThan(26); });
  it('drive clear of parked cars, along unbroken lines', () => { expect(seen.hits).toBe(0); expect(seen.jumps).toBe(0); });
  if (id === 'lauttasaari') it('stay out of streets that are walkways or closed to traffic, and still have the island to drive in', () => {
    for (const e of ways.list) expect(['Haahkapolku', 'Kotkavuori']).not.toContain(edges[e].n);
    expect(edges.filter((e, i) => e.n === 'Otavantie' && e.p.every(([x, z]) => x > 25 && x < 60 && z > -345 && z < -262) && ways.list.includes(i))).toHaveLength(0);
    expect(ways.list.reduce((s, e) => s + ways.length[e], 0)).toBeGreaterThan(25_000); for (const n of ['Lauttasaarentie', 'Isokaari', 'Vattuniemenkatu', 'Katajaharjuntie']) expect(ways.list.some((e) => edges[e].n === n), n).toBe(true);
  });
  it('are parked on paved ground', () => {
    const bad = map.world.cars!.filter(([x, z, a]) => { const s = Math.sin(a), c = Math.cos(a); return [[0, 0], [1.8, 0.7], [1.8, -0.7], [-1.8, 0.7], [-1.8, -0.7]].filter(([u, v]) => { const q = terrain.surface(x + s * u + c * v, z + c * u - s * v); return q >= 128 || [0, 2, 6, 7, 8, 9, 10, 11, 14].includes(q); }).length > 1; });
    expect(bad.map(([x, z]) => `${x}, ${z}`)).toEqual([]);
  });
});
