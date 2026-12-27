// Trams keep to their tracks, stop at every stop, never run into each other or anyone, and nothing solid stands where they pass.
import { Obstacles } from '../src/world/obstacles';
import { GAUGE, graded, HALF_WIDE, overhead, tracksOf, WIRE } from '../src/world/rails';
import { Terrain } from '../src/world/terrain';
import { TRAM, Trams } from '../src/world/trams';
import { carLines } from '../src/world/cars';
import { settle } from '../src/world/props';
import { mapOf, TRAMMED } from './maps';

describe.each(TRAMMED.map((a) => a.id))('trams: %s', (id) => {
  // As the game stands it: lamps, bins and shelters are moved off the rails first.
  const map = mapOf(id), terrain = new Terrain(map); settle(map.world, terrain); const tracks = tracksOf(map.world, terrain);

  it('have tracks that bend gently and lie on the ground', () => {
    expect(tracks.length).toBeGreaterThan(1); let sharp = 0, step = 0;
    for (const t of tracks) for (let s = 2; s < t.length - 2; s += 1) { const a = t.pose(s - 2), b = t.pose(s + 2); sharp = Math.max(sharp, Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz)) / 4); step = Math.max(step, Math.abs(t.pose(s).y - t.pose(s + 1).y)); }
    expect(sharp).toBeLessThan(1 / 11); expect(step).toBeLessThan(0.12);
  });

  it('have room: no trees, parked cars, walls or posts of their own wires', () => {
    const things = new Obstacles({ ...map.world, buildings: [], barriers: [...map.world.barriers, ...carLines(map.world).map((p) => ({ k: 'rail' as const, p }))] }), out = { x: 0, z: 0 }; const hits: string[] = [];
    for (const t of tracks) for (let s = 0; s < t.length; s += 1) { const p = t.pose(s); if (things.push(p.x, p.z, HALF_WIDE, out)) hits.push(`${p.x.toFixed()},${p.z.toFixed()}`); }
    expect(hits).toEqual([]);
    const along = tracks.flatMap((t) => Array.from({ length: Math.floor(t.length) }, (_, s) => ({ ...t.pose(s) })));
    for (const h of overhead(map.world, terrain)) for (const [x, z] of h.poles) expect(Math.min(...along.map((p) => Math.hypot(p.x - x, p.z - z))), `${x.toFixed()}, ${z.toFixed()}`).toBeGreaterThan(HALF_WIDE + 0.25);
  });

  it('have no post of their wires in a cycle way or path', () => {
    const bad: string[] = [];
    for (const [x, z] of overhead(map.world, terrain).flatMap((h) => h.poles)) for (const e of map.world.edges) for (let i = 1; i < e.p.length; i++) {
      const [ax, az] = e.p[i - 1], ux = e.p[i][0] - ax, uz = e.p[i][1] - az, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1)));
      if (Math.hypot(x - ax - ux * k, z - az - uz * k) < Math.min(2, e.w / 2) + 0.2) bad.push(`${x.toFixed(1)}, ${z.toFixed(1)} on ${e.k}`);
    }
    expect(bad).toEqual([]);
  });

  it('get their power all along the way', () => {
    const held = overhead(map.world, terrain);
    for (const t of tracks) { let last = 0; for (let s = 0; s < t.length; s += 1) { const p = t.pose(s); if (held.some((h) => Math.hypot(h.x - p.x, h.z - p.z) < 4)) last = s; expect(s - last).toBeLessThan(75); } }
    for (const h of held) for (const [, y] of h.ends) expect(y).toBeGreaterThan(terrain.street(h.x, h.z) + WIRE);
  });

  it('stop at every stop, keep apart, and brake for whoever stands on the rails', () => {
    const trams = new Trams(map.world, terrain), waits = new Map<string, number>(); let least = 1e9, fastest = 0;
    for (let k = 0; k < 20 * 420; k++) {
      trams.update(0.05, []);
      for (const t of trams.list) { fastest = Math.max(fastest, t.v); if (t.wait > 0) waits.set(`${tracks.indexOf(t.track)}:${t.next}`, 1); for (const o of trams.list) if (o !== t && o.track === t.track && o.s > t.s) least = Math.min(least, o.s - t.s - TRAM); }
    }
    expect(fastest).toBeLessThan(11); expect(least).toBeGreaterThan(3);
    const used = new Set(trams.list.map((t) => tracks.indexOf(t.track)));
    for (const k of used) tracks[k].stops.forEach((_, i) => expect(waits.has(`${k}:${i}`)).toBe(true));
    const one = trams.list[0], at = one.track.pose(Math.min(one.track.length - 1, one.s + 40)); let hit = false;
    for (let k = 0; k < 20 * 40; k++) { trams.update(0.05, [{ x: at.x, z: at.z, r: 0.9 }]); const nose = one.track.pose(one.s); if (one.s < one.track.length && Math.hypot(nose.x - at.x, nose.z - at.z) < 1) hit = true; }
    expect(hit).toBe(false);
  });

  it('run on one even line that never goes under the ground', () => {
    let step = 0, bend = 0, under = 0, over = 0, high = 0, all = 0; const worst: string[] = [];
    for (const t of tracks) for (let s = 1; s < t.length - 1; s += 0.5) { if (!t.dry(s - 1, s + 1)) continue; const p = t.pose(s), a = t.pose(s - 1).y, b = t.pose(s + 1).y, y = terrain.deck(p.x, p.z) ?? terrain.street(p.x, p.z);
      // Each rail over the ground just outside it.
      if (terrain.deck(p.x, p.z) == null) for (const o of [-1, 1]) { const g = terrain.street(p.x - p.dz * o * 0.62, p.z + p.dx * o * 0.62), h = p.y + p.lean! * o * (GAUGE / 2) + 0.013 - g; all++; if (h > 0.05) { high++; if (h > 0.14) worst.push(`${h.toFixed(2)} at ${p.x.toFixed()},${p.z.toFixed()}`); } }
      step = Math.max(step, Math.abs(b - p.y)); bend = Math.max(bend, Math.abs(a + b - 2 * p.y)); under = Math.max(under, y - p.y); over = Math.max(over, p.y - y); }
    expect(step).toBeLessThan(0.08); expect(bend).toBeLessThan(0.012); expect(under).toBeLessThan(0.02); expect(over).toBeLessThan(0.14);
    // Rails still stand up to 16 cm above the road in places. The aim is 9 cm and less than 3 in 100 above 5 cm; never raise these.
    expect(worst).toEqual([]); expect(high / all).toBeLessThan(0.03);
  });

  it('have no kerb across their bed', () => {
    const steps: string[] = [], y = (x: number, z: number) => terrain.deck(x, z) ?? terrain.street(x, z);
    for (const t of tracks) for (let s = 0; s < t.length - 0.25; s += 0.25) { const p = t.pose(s), q = t.pose(s + 0.25); if (Math.abs(y(q.x, q.z) - y(p.x, p.z)) > 0.05) steps.push(`${p.x.toFixed()},${p.z.toFixed()}`); }
    expect(steps).toEqual([]);
  });
});

describe('rails', () => {
  it('get a line that stays near the ground, whatever that is like', () => {
    let seed = 7; const any = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let turn = 0; turn < 200; turn++) {
      const rough = [0.01, 0.1, 1, 5][turn % 4], n = 2 + Math.floor(any() * 300); let y = any() * 20; const raw = Array.from({ length: n }, () => (y += (any() - 0.5) * rough * (any() < 0.1 ? 6 : 1))), most = Math.max(...raw) - Math.min(...raw), line = graded(raw);
      expect(line.length).toBe(n); line.forEach((v, k) => { expect(v).toBeGreaterThan(raw[k] - 1e-3); expect(v).toBeLessThan(Math.max(...raw) + 2 * most + 1e-3); });
    }
  });

  it('get rails that a kerb or bump is evened out of, and a slope is not', () => {
    const kerb = graded(Array.from({ length: 80 }, (_, k) => (k > 38 && k < 42 ? 0.11 : 0))), hill = graded(Array.from({ length: 80 }, (_, k) => k * 0.05));
    expect(kerb[40]).toBeGreaterThanOrEqual(0.11); kerb.slice(1).forEach((v, k) => expect(Math.abs(v - kerb[k])).toBeLessThan(0.022)); hill.forEach((v, k) => expect(v).toBeCloseTo(k * 0.05, 3));
  });
});
