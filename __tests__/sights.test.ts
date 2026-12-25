// Landmarks, sights, parked cars and traffic on the real map files.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Drive, Trip, Ways } from '../src/game/ways';
import { LAUTTASAARI } from '../src/areas/lauttasaari';
import { clicks, groundSound, strokes } from '../src/game/sound';
import { addBuilding, Mesher } from '../src/world/buildings';
import { carLines } from '../src/world/cars';
import { parseMap } from '../src/world/data';
import { landmark } from '../src/world/landmarks';
import { Obstacles } from '../src/world/obstacles';
import { SOLID as BUILT, WATER } from '../src/world/surfaces';
import { Terrain } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(new URL(`../public/map/${f}`, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz')), terrain = new Terrain(map);
const { sights: SIGHTS, hand: { build, lines: LINES = [], solid: SOLID } } = LAUTTASAARI;
const HAND_MADE = [
  'Mutteri', 'Villa Salin', 'Poliisien kesäkoti', 'Suomen Saunaseura', 'Tiirala', 'Kahvila Kasinonranta', 'Myllykallion lintutorni', 'Särkiniemen kota', 'vanha puhelinkeskus', 'Pohjoiskaari 15',
  'Pajalahden koulu', 'VPK:n paloasema', 'Lauttasaaren kirjasto', 'Lauttasaaren yhteiskoulu', 'Merivoimien talo', 'Radiaattoritalo', 'Partiotalo', 'Marian sairaalan talo', 'Blue Peter', 'Kaapelitehdas', 'Oikeustalo',
];

describe('landmarks', () => {
  it.each(HAND_MADE)('%s is on the map and draws without broken triangles', (name) => {
    const found = map.world.buildings.filter((b) => b.n === name);
    expect(found.length).toBeGreaterThan(0);
    for (const b of found) {
      const m = new Mesher(); let bad = 0;
      expect(landmark(m, b, terrain)).toBe(true);
      for (let i = 0; i < m.pos.length; i += 3) if (!(Math.abs(Math.hypot(m.nor[i], m.nor[i + 1], m.nor[i + 2]) - 1) < 0.01) || !Number.isFinite(m.pos[i] + m.pos[i + 1] + m.pos[i + 2])) bad++;
      expect(bad).toBe(0);
    }
  });

  it('has the bell tower of the church where the map has a tower and no more', () => {
    for (const { at, make } of build!) {
      const m = new Mesher(); make(m, terrain); expect(m.pos.length).toBeGreaterThan(300); expect(map.world.buildings.some((b) => b.h > 55 && Math.hypot(b.p[0][0] - at[0], b.p[0][1] - at[1]) < 8)).toBe(true);
      for (let i = 0; i < m.pos.length; i += 3) if (Math.hypot(m.pos[i] - at[0], m.pos[i + 2] - at[1]) > 25) throw new Error(`stands at ${m.pos[i]}, ${m.pos[i + 2]}`);
    }
  });

  it('gives nearly every ordinary house a door, and draws them all without broken triangles', () => {
    let bad = 0, with_ = 0; const list = map.world.buildings.filter((b) => !b.n && !b.lo && b.u !== 'shed' && b.h < 55);
    for (const b of list) {
      const m = new Mesher(); m.fine = new Mesher(); addBuilding(m, b, terrain, true);
      for (const g of [m, m.fine]) for (let i = 0; i < g.pos.length; i += 3) if (!(Math.abs(Math.hypot(g.nor[i], g.nor[i + 1], g.nor[i + 2]) - 1) < 0.01) || !Number.isFinite(g.pos[i] + g.pos[i + 1] + g.pos[i + 2])) bad++;
      for (let i = 0; i < m.fine.style.length; i += 3) if (m.fine.style[i] === 7 && m.fine.style[i + 1] === 1) { with_++; break; }
    }
    expect(bad).toBe(0); expect(with_ / list.length).toBeGreaterThan(0.85);
  });

  it('has a street or a path near every sight, and no two sights with one id', () => {
    expect(new Set(SIGHTS.map((s) => s.id)).size).toBe(SIGHTS.length);
    for (const s of SIGHTS) expect(s.from, s.name).toMatch(/^https?:/);
    for (const s of SIGHTS) expect(Math.min(...map.world.edges.filter((e) => e.k !== 'service').flatMap((e) => e.p.map(([x, z]) => Math.hypot(x - s.x, z - s.z)))), s.name).toBeLessThan(80);
  });
});

describe('parked cars', () => {
  const cars = map.world.cars ?? [], walls = new Obstacles(map.world), out = { x: 0, z: 0 };
  it('stand on dry ground, clear of buildings and of each other', () => {
    expect(cars.length).toBeGreaterThan(420);
    const cells = new Set<string>();
    for (const [x, z] of cars) {
      const s = terrain.surface(x, z); expect(s === WATER || (s & BUILT) !== 0).toBe(false); expect(walls.indoors(x, z)).toBe(false);
      const key = `${Math.round(x)},${Math.round(z)}`; expect(cells.has(key)).toBe(false); cells.add(key);
    }
  });
  it('leave every street open to a rider in the middle of it', () => {
    const o = new Obstacles({ ...map.world, buildings: [], trees: [], lamps: [], stacks: [], block: [...carLines(map.world), ...LINES] }, SOLID);
    let shut = 0;
    for (const e of map.world.edges) if (['residential', 'unclassified', 'tertiary', 'secondary', 'living_street'].includes(e.k)) for (const [x, z] of e.p) if (o.push(x, z, 0.4, out)) shut++;
    expect(shut).toBe(0);
  });
});

describe('traffic', () => {
  it('keeps to its ways, moves smoothly and never drives against a one-way street', () => {
    let seed = 1; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const kind of ['car', 'bike', 'foot'] as const) {
      const ways = new Ways(map.world.edges, kind);
      for (let n = 0; n < 40; n++) {
        const e = ways.list[Math.floor(random() * ways.list.length)], dir = ways.may({ e, dir: 1 }) ? 1 : -1 as const, trip = kind === 'foot' ? new Trip(ways, { e, dir }, 0, random) : new Drive(ways, { e, dir }, 0, random), here = () => (trip instanceof Drive ? trip.at(0) : trip.at(0, () => 1, 3)); let was = here();
        for (let k = 0; k < 400; k++) {
          if (!trip.go(0.5)) break;
          const p = here(); expect(Number.isFinite(p.x + p.z + p.dx + p.dz)).toBe(true); expect(Math.hypot(p.x - was.x, p.z - was.z)).toBeLessThan(2.5); was = p;
          if (kind === 'car' && trip.edge.o && k % 10 === 0) { const [a, b] = [trip.edge.p[0], trip.edge.p[trip.edge.p.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 20 && trip.edge.p.length === 2 && Math.hypot(p.x - a[0], p.z - a[1]) > 9 && Math.hypot(p.x - b[0], p.z - b[1]) > 9) expect(((b[0] - a[0]) * p.dx + (b[1] - a[1]) * p.dz) / l).toBeGreaterThan(-0.5); }
        }
      }
    }
  });
});

describe('sound', () => {
  it('knows the ground, the freewheel and the hours', () => {
    expect(groundSound(3)).toBe('setts'); expect(groundSound(5)).toBe('gravel'); expect(groundSound(1)).toBe('hard'); expect(groundSound(6 | 128)).toBe('grass');
    expect(clicks(2.1)).toBeCloseTo(36);
    expect(strokes(11.99, 12.01)).toBe(12); expect(strokes(12.99, 13.01)).toBe(1); expect(strokes(9.2, 9.4)).toBe(0); expect(strokes(2.99, 3.01)).toBe(0); expect(strokes(9, 15)).toBe(0);
  });
});
