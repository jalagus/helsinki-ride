// Rides the real map files, so a bad map build is caught before anyone rides it.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Rider } from '../src/game/rider';
import { RoadGraph } from '../src/game/roads';
import { STARTS } from '../src/game/starts';
import { parseMap } from '../src/world/data';
import { WATER } from '../src/world/surfaces';
import { Terrain } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(new URL(`../public/map/${f}`, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz'));
const terrain = new Terrain(map), graph = new RoadGraph(map.world);

let seed = 5;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

describe('the Lauttasaari map', () => {
  it('has what the island has', () => {
    expect(map.world.buildings.length).toBeGreaterThan(1500);
    expect(map.world.edges.length).toBeGreaterThan(3000);
    const names = new Set(map.world.edges.map((e) => e.n));
    for (const n of ['Lauttasaarentie', 'Lauttasaaren silta', 'Vattuniemenkatu', 'Isokaari', 'Otavantie', 'Katajaharjuntie']) expect(names).toContain(n);
  });

  it.each(STARTS.map((s) => [s.name, s] as const))('starts on solid ground at %s', (_, s) => {
    const r = new Rider(terrain, graph);
    r.place(s.x, s.z);
    expect(Math.hypot(r.x - s.x, r.z - s.z)).toBeLessThan(60);
    expect(terrain.surface(r.x, r.z)).not.toBe(WATER);
  });

  it('can be ridden for 60 km with random turns, without jumps or swimming', () => {
    const streets = new Set<string>();
    const problems: string[] = [];
    for (const s of STARTS) {
      const r = new Rider(terrain, graph);
      r.place(s.x, s.z);
      let at = [r.x, r.y, r.z];
      while (r.distance < 7500) {
        if (random() < 0.01) r.route.ask(random() < 0.5 ? 'left' : 'right');
        if (random() < 0.0005) r.turnBack();
        r.update(0.05, { powerW: 250, steer: 0, brake: 0 });
        const flat = Math.hypot(r.x - at[0], r.z - at[2]), up = Math.abs(r.y - at[1]);
        const where = `${r.route.edge.n ?? r.route.edge.k} at ${r.x.toFixed(0)}, ${r.z.toFixed(0)}`;
        if (flat > 2.5) problems.push(`jumped ${flat.toFixed(1)} m: ${where}`);
        if (up > 0.45) problems.push(`height step ${up.toFixed(2)} m: ${where}`);
        if (terrain.surface(r.x, r.z) === WATER && terrain.deck(r.x, r.z) == null) problems.push(`in the water: ${where}`);
        at = [r.x, r.y, r.z];
        if (r.route.edge.n) streets.add(r.route.edge.n);
      }
    }
    expect([...new Set(problems)].slice(0, 12)).toEqual([]);
    expect(streets.size).toBeGreaterThan(40);
  });

  it('lets a free rider wander without entering water or buildings', () => {
    const r = new Rider(terrain, graph);
    for (const s of STARTS) {
      r.place(s.x, s.z); r.setFollow(false);
      let steer = 0, wasIn = terrain.blocked(r.x, r.z, r.y);
      for (let i = 0; i < 6000; i++) {
        if (random() < 0.03) steer = random() * 2 - 1;
        r.update(0.05, { powerW: 200, steer, brake: 0 });
        const isIn = terrain.blocked(r.x, r.z, r.y);
        if (isIn && !wasIn) throw new Error(`entered water or a building at ${r.x}, ${r.z}`);
        wasIn = isIn;
      }
      r.setFollow(true);
    }
  });
});
