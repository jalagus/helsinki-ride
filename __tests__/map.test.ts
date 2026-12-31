// Rides the real map files, so a bad map build is caught before anyone rides it.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Rider } from '../src/game/rider';
import { RoadGraph } from '../src/game/roads';
import { Walker } from '../src/game/walker';
import { LAUTTASAARI } from '../src/areas/lauttasaari';
import { parseMap } from '../src/world/data';
import { Obstacles } from '../src/world/obstacles';
import { WATER } from '../src/world/surfaces';
import { inRing, Terrain } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(new URL(`../public/map/${f}`, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz'));
const STARTS = LAUTTASAARI.starts;
const terrain = new Terrain(map), graph = new RoadGraph(map.world), obstacles = new Obstacles(map.world);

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
    const r = new Rider(terrain, graph, obstacles);
    r.place(s.x, s.z);
    expect(Math.hypot(r.x - s.x, r.z - s.z)).toBeLessThan(60);
    expect(terrain.surface(r.x, r.z)).not.toBe(WATER);
  });

  it('takes the turn it offered', () => {
    let offers = 0;
    for (const s of STARTS) for (let d = 0; d < 1500; d += 50) for (const side of ['left', 'right'] as const) {
      const r = new Rider(terrain, graph, obstacles);
      r.place(s.x, s.z);
      r.route.advance(d);
      const offer = r.route.offer(side);
      r.route.ask(side);
      expect(r.route.turnTo).toEqual(offer && { to: offer.to, towards: offer.towards });
      if (!offer) continue;
      offers++;
      expect(r.route.turnIn).toBeCloseTo(offer.distance);
      r.route.advance(offer.distance + 0.1);
      const plain = (s: string) => s.replace(/( to .*|, dead end| (north|south|east|west)[a-z-]*)$/, '');
      expect(plain(graph.leadsTo({ edge: graph.edges.indexOf(r.route.edge), dir: 1 }))).toBe(plain(offer.to));
    }
    expect(offers).toBeGreaterThan(200);
  });

  let walked = 0;
  it.each(STARTS.map((s) => [s.id, s] as const))('can be walked from %s without passing through walls, into the sea or off a step', (_, s) => {
    const w = new Walker(terrain, obstacles, map.world.piers);
    const r = new Rider(terrain, graph, obstacles);
    r.place(s.x, s.z);
    w.place(r.x, r.z, r.y, 0);
    for (let i = 0; i < 6000; i++) {
      if (random() < 0.01) w.look((random() - 0.5) * 4, 0);
      const { x, y, z } = w;
      w.update(0.05, { ahead: 1, side: 0, run: true, turn: 0, tilt: 0 });
      expect(Math.hypot(w.x - x, w.z - z)).toBeLessThan(0.3);
      expect(Math.abs(w.y - y)).toBeLessThan(0.6);
      const on = terrain.surface(w.x, w.z), dry = terrain.deck(w.x, w.z) != null || map.world.piers.some((p) => inRing(w.x, w.z, p));
      if (on === WATER) expect(dry).toBe(true);
      expect(!terrain.onDeck(w.x, w.z, w.y) && obstacles.indoors(w.x, w.z)).toBe(false);
      walked = Math.max(walked, Math.hypot(w.x - s.x, w.z - s.z));
    }
  });
  it('lets a walker get away from the start', () => { expect(walked).toBeGreaterThan(200); });

  it('can be crossed under and over at every underpass', () => {
    expect(terrain.bores.length).toBeGreaterThan(3);
    for (const b of terrain.bores) {
      const heading = Math.atan2(b.dx, b.dz), w = new Walker(terrain, new Obstacles(map.world, [], terrain.bores), map.world.piers), [x, z] = b.at(0.5, 0);
      w.place(x, z, b.floor(x, z), heading);
      let s = 0;
      for (let i = 0; i < 4000 && s < b.len - 0.5; i++) { w.update(0.05, { ahead: 1, side: 0, run: false, turn: 0, tilt: 0 }); [s] = b.local(w.x, w.z); expect(Math.abs(w.y - b.floor(w.x, w.z))).toBeLessThan(0.3); }
      expect(s).toBeGreaterThan(b.len - 0.6);
      const [mx, mz] = b.at(b.len / 2, 0);
      expect(terrain.ground(mx, mz) - b.floor(mx, mz)).toBeGreaterThan(2);
      expect(Math.abs(terrain.ride(mx, mz, terrain.ground(mx, mz)) - (terrain.deck(mx, mz) ?? terrain.ground(mx, mz)))).toBeLessThan(0.2); // a lowered kerb
    }
    expect(map.world.edges.some((e) => e.t)).toBe(true);
  });

  it('has the real shape of Kotkavuori, and no sharp corners on its roads', () => {
    let rough = 0;
    for (let x = 180; x < 360; x += 4) for (let z = -720; z < -580; z += 4) if (terrain.isRough(x, z)) rough++;
    expect(rough).toBeGreaterThan(100);
    // Few turns of more than 50 degrees at a single point within a street.
    let sharp = 0, all = 0;
    for (const e of map.world.edges) for (let i = 1; i < e.p.length - 1; i++) { const [a, b, c] = [e.p[i - 1], e.p[i], e.p[i + 1]], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]]; all++; if ((u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]) || 1) < 0.64) sharp++; }
    expect(sharp / all).toBeLessThan(0.02);
  });

  it('lets a walker out onto the piers', () => {
    const reached = map.world.piers.filter((ring) => {
      // From some shore point next to the pier, one step onto it must be free.
      for (let i = 0; i < ring.length; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
        for (let t = 0.1; t < 1; t += 0.2) {
          const x = ax + (bx - ax) * t, z = az + (bz - az) * t, l = Math.hypot(cx - x, cz - z) || 1, w = new Walker(terrain, obstacles, map.world.piers);
          if (terrain.surface(x - (cx - x) / l, z - (cz - z) / l) === WATER || obstacles.indoors(x, z)) continue;
          w.place(x - ((cx - x) / l) * 0.6, z - ((cz - z) / l) * 0.6, 1, Math.atan2(cx - x, cz - z));
          for (let k = 0; k < 80; k++) w.update(0.05, { ahead: 1, side: 0, run: false, turn: 0, tilt: 0 });
          if (terrain.surface(w.x, w.z) === WATER && inRing(w.x, w.z, ring)) return true;
        }
      }
      return false;
    });
    console.log(`piers reached from land: ${reached.length} of ${map.world.piers.length}`);
    expect(reached.length).toBeGreaterThan(10);
  });

  // Some 60 km in all, 7.5 from each start.
  const streets = new Set<string>();
  it.each(STARTS.map((s) => [s.id, s] as const))('can be ridden from %s with random turns, without jumps or swimming', (_, s) => {
    const problems: string[] = [];
    const r = new Rider(terrain, graph, obstacles);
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
    expect([...new Set(problems)].slice(0, 12)).toEqual([]);
  });
  it('leads those rides over many streets', () => {
    // Depends on luck: 24 random seeds gave 35 to 59. Far fewer would mean the network has come apart.
    expect(streets.size).toBeGreaterThan(30);
  });

  it('lets a free rider wander without entering water, buildings or trunks', () => {
    const r = new Rider(terrain, graph, obstacles), push = { x: 0, z: 0 };
    let far = 0;
    for (const s of STARTS) {
      r.place(s.x, s.z); r.setFollow(false);
      r.update(0.05, { powerW: 0, steer: 0, brake: 1 });
      const from = [r.x, r.z];
      let steer = 0;
      for (let i = 0; i < 6000; i++) {
        if (random() < 0.03) steer = random() * 2 - 1;
        r.update(0.05, { powerW: 200, steer, brake: 0 });
        far = Math.max(far, Math.hypot(r.x - from[0], r.z - from[1]));
        if (terrain.wet(r.x, r.z, r.y)) throw new Error(`entered water at ${r.x}, ${r.z}`);
        if (terrain.onDeck(r.x, r.z, r.y)) continue;
        for (const d of [0.55, -0.55]) if (obstacles.push(r.x + Math.sin(r.heading) * d, r.z + Math.cos(r.heading) * d, 0.3, push)) throw new Error(`inside something at ${r.x}, ${r.z}`);
      }
      r.setFollow(true);
    }
    expect(far).toBeGreaterThan(150);
  });

  it('never leads through a house, and paves every road it follows', () => {
    const through: string[] = [], bare: string[] = [];
    const soft = new Set([0, 6, 7, 8, 9, 11, 14]);
    for (const e of map.world.edges) {
      if (e.d != null) continue;
      let indoors = 0, grass = 0, worst = 0;
      for (let i = 1; i < e.p.length; i++) {
        const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 0.5));
        for (let k = 0; k < n; k++) {
          const x = ax + ((bx - ax) * (k + 0.5)) / n, z = az + ((bz - az) * (k + 0.5)) / n;
          if (obstacles.indoors(x, z)) indoors++;
          grass = soft.has(terrain.surface(x, z)) ? grass + 1 : 0; worst = Math.max(worst, grass);
        }
      }
      if (indoors > 4) through.push(`${e.k} at ${e.p[0]}`);
      if (worst > 5 && (e.k === 'service' || e.k === 'residential')) bare.push(`${e.k} at ${e.p[0]}`);
    }
    expect(through).toEqual([]);
    expect(bare).toEqual([]);
  });
});
