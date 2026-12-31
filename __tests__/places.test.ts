// Skate places, padel courts and toilets: the right shape in the right place, solid where they are solid and open where one goes in.
import { AREAS } from '../src/areas';
import { Walker } from '../src/game/walker';
import { homes } from '../src/game/waterfowl';
import { outline, pitchesOf } from '../src/world/pitches';
import { Obstacles } from '../src/world/obstacles';
import { courtsOf, onCourt, padelLines } from '../src/world/padel';
import { settle } from '../src/world/props';
import { furnish } from '../src/world/yards';
import { lanesNear, waysNear } from '../src/world/signs';
import { curve, isLow, placeOn, skateLines, type Placed } from '../src/world/skate';
import { parkShape } from '../src/world/skateDraw';
import { inRing, Terrain } from '../src/world/terrain';
import { railLines, treads } from '../src/world/steps';
import { cabinLines } from '../src/world/toilets';
import { BUILT, mapOf } from './maps';

describe('a transition', () => {
  it('is a curve and not a flight of steps', () => {
    let was = curve(0, 0.8, 1.6), slope = Infinity; expect(was).toBeCloseTo(0.8, 2);
    for (let d = 0.05; d < 1.6; d += 0.05) { const h = curve(d, 0.8, 1.6); expect(h).toBeLessThanOrEqual(was); expect(was - h).toBeLessThanOrEqual(slope + 1e-9); slope = was - h; was = h; }
    expect(was).toBe(0);
  });
});

describe.each(BUILT.map((a) => a.id))('%s', (id) => {
  const map = mapOf(id), { world } = map, t = new Terrain(map), hand = AREAS.find((a) => a.id === id)!.hand, solid = new Obstacles({ ...world, block: [...(world.block ?? []), ...skateLines(world, t.parks), ...padelLines(world), ...cabinLines(hand.toilets)] }, [], t.bores, t.perch), skate = t.parks.filter((p) => !p.park.flat);
  /** How near someone gets who walks towards each point in turn. */
  const walk = (points: [number, number][]) => {
    const w = new Walker(t, solid, world.piers), [x0, z0] = points[0]; w.place(x0, z0, t.ground(x0, z0), 0);
    for (const [x, z] of points.slice(1)) for (let s = 0; s < 14 && Math.hypot(x - w.x, z - w.z) > 0.15; s += 1 / 60) { w.heading = Math.atan2(x - w.x, z - w.z); w.update(1 / 60, { ahead: 0.7, side: 0, run: false, turn: 0, tilt: 0 }); }
    const [x, z] = points[points.length - 1]; return Math.hypot(x - w.x, z - w.z);
  };
  it('has a surface without steps on every skate place', () => {
    for (const y of world.yards!.filter((q) => q.k === 'skateboard')) expect(t.parks.some((p) => p.covers(y.x, y.z)) || placeOn(world, y), `${y.x}, ${y.z}`).toBeTruthy();
    for (const p of skate) for (let x = p.x0; x < p.x1; x += 0.37) for (let z = p.z0; z < p.z1; z += 0.37) {
      if (![[0, 0], [0.05, 0], [0, 0.05]].every(([a, b]) => p.covers(x + a, z + b) && isLow(p.park, x + a, z + b))) continue;
      const h = t.ground(x, z); expect(Math.max(Math.abs(t.ground(x + 0.05, z) - h), Math.abs(t.ground(x, z + 0.05) - h)), `${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(0.2);
    }
  });
  it('draws them as they are ridden, with nothing of the ground above', () => {
    const hole = (p: Placed) => { for (let x = p.x0; x < p.x1; x += 0.5) for (let z = p.z0; z < p.z1; z += 0.5) if (p.covers(x, z)) { const y = t.side(x, z, 0); expect(t.below(x, z, y)).toBeLessThan(t.ground(x, z) - 0.05); } };
    for (const p of t.parks.filter((q) => !q.park.own)) { hole(p); const { pos, nor } = parkShape(p.park, (x, z) => t.side(x, z, 0)); expect(pos.every(Number.isFinite) && nor.every(Number.isFinite)).toBe(true); expect(pos.length).toBeGreaterThan(50); }
  });
  it('has padel courts that are entered beside the net only', () => {
    const { courts } = courtsOf(world), want = { lauttasaari: 3, otaniemi: 4, tapiola: 1 }[id as string] ?? 0; expect(courts).toHaveLength(want);
    for (const c of courts) { const at = (u: number, v: number) => onCourt(c, u, v); for (const s of [-1, 1]) expect(walk([at(s * 6.3, 0.75 * s), at(s * 3, 0.75 * s)]), `way in ${c.x}, ${c.z}`).toBeLessThan(0.3); expect(walk([at(3, 7), at(7, 7)])).toBeGreaterThan(1.5); expect(walk([at(0, 8), at(0, 12)])).toBeGreaterThan(1.5); expect(walk([at(1, 3), at(1, -3)])).toBeGreaterThan(2.5); }
  });
  it('has its toilets where the map has a hut, or room for cabins', () => {
    for (const w of hand.toilets ?? []) if (w.cabins) expect(world.buildings.some((b) => inRing(...w.at, b.p))).toBe(false); else expect(world.buildings.filter((b) => inRing(...w.at, b.p)), `${w.at}`).toHaveLength(1);
  });
  it('has no lamps, bins, benches or shelters where cars and cyclists drive', () => {
    // On asphalt in the way of anybody, or on whatever ground right in the line of a car or a cyclist. Posts on islands and pavements beside the line may stay, though the map's width of a street says otherwise.
    const w = structuredClone(world); settle(w, t);
    const car = lanesNear(w), bike = lanesNear(w, true), way = waysNear(w), bad: string[] = [];
    for (const [k, list] of Object.entries({ lamps: w.lamps, bins: w.bins, benches: w.benches, shelters: w.shelters })) for (const [x, z] of list as number[][]) if (t.deck(x, z) == null && (car(x, z) || bike(x, z) || ([1, 16].includes(t.surface(x, z)) && way(x, z)))) bad.push(`${k} ${x.toFixed(1)}, ${z.toFixed(1)}`);
    expect(bad).toEqual([]);
  });
  it('has no bench or bin on steps or across their ends', () => {
    const w = structuredClone(world); settle(w, t); const bad: string[] = [];
    for (const [k, list, r] of [['bench', w.benches, 0.5], ['bin', w.bins, 0.15]] as const) for (const [x, z] of list as number[][]) for (const { a, b, w: wide } of [...t.laid, ...t.flights]) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, s = (x - a[0]) * ux + (z - a[1]) * uz; if (s > -r && s < l + r && Math.abs((z - a[1]) * ux - (x - a[0]) * uz) < wide / 2 + r) bad.push(`${k} ${x.toFixed(1)}, ${z.toFixed(1)}`); }
    expect(bad).toEqual([]);
  });
  it('leaves the railing of a bridge open where a way comes onto it from the side', () => {
    for (const b of world.bridges) for (const [x, z, r] of b.gaps ?? []) expect(t.rails().filter(([ax, az, bx, bz]) => { const dx = bx - ax, dz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * k - x, az + dz * k - z) < r - 0.05 && Math.abs((x - ax) * dz - (z - az) * dx) / Math.hypot(dx, dz) < 1 /* on this side: a narrow deck has its other rail within reach */; }), `${x.toFixed(1)}, ${z.toFixed(1)}`).toEqual([]);
  });
  it('has nothing of a playground on a path', () => {
    const onWay = (x: number, z: number) => world.edges.some((e) => !e.t && e.d == null && e.p.some(([bx, bz], i) => { if (!i) return false; const [ax, az] = e.p[i - 1], dx = bx - ax, dz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * k - x, az + dz * k - z) < e.w / 2; }));
    const bad = furnish(world, t, []).flatMap((k) => k.solid).filter(([x, z]) => world.yards?.some((y) => y.k === 'play' && inRing(x, z, y.o)) && onWay(x, z)); expect(bad.map(([x, z]) => `${x.toFixed(1)}, ${z.toFixed(1)}`)).toEqual([]);
  });
  it('has no lamp just behind the wall of a house', () => {
    const w = structuredClone(world); settle(w, t); const solid = (x: number, z: number) => t.surface(x, z) >= 128 && t.surface(x, z) < 255;
    const bad = w.lamps.filter(([x, z]) => t.deck(x, z) == null && solid(x, z) && [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([u, v]) => !solid(x + u, z + v)) && world.buildings.some((b) => b.h > 6 && inRing(x, z, b.p)));
    expect(bad.map(([x, z]) => `${x}, ${z}`)).toEqual([]);
  });
  it('has no geese on courts and skate places', () => {
    const { swans, loops } = hand; for (const h of homes(world, t, { swans, loops })) if (h.kind === 'goose') expect(t.parks.some((p) => p.covers(h.x, h.z)), `${h.x}, ${h.z}`).toBe(false);
  });
  it('lies its lanes, mats and rings clear of every way', () => {
    const { lanes = [], mats = [], rings = [] } = pitchesOf(world), all = [...lanes.map(outline), ...mats.map((m) => m.o), ...rings.map(([x, z]): [number, number][] => [[x - 1, z], [x, z + 1], [x + 1, z], [x, z - 1]])];
    for (const e of world.edges) if (e.d == null) for (const [x, z] of e.p) expect(all.some((o) => inRing(x, z, o)), `${x}, ${z}`).toBe(false);
  });
  it('has no rail of one flight of steps across another', () => {
    const bad: string[] = [];
    for (const f of t.laid) for (const [[ax, az], [bx, bz]] of railLines([f])) { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2); for (const g of t.laid) if (g !== f && Array.from({ length: n + 1 }, (_, i) => i / n).some((k) => treads(g, ax + (bx - ax) * k, az + (bz - az) * k))) bad.push(`${ax.toFixed(1)}, ${az.toFixed(1)}`); }
    expect(bad).toEqual([]);
  });
  it('has no slab standing over a way', () => {
    // Platforms of trams are looked at in stops.test.ts.
    // Along every way near one, at its middle and both edges: no step higher than a kerb where a slab begins, nor between the middle and the edges.
    const LEDGE = 0.2, bad: string[] = [], slabs = t.parks.filter((q) => !q.park.own), over = (x: number, z: number) => slabs.find((p) => p.covers(x, z)), near = (x: number, z: number) => slabs.some((p) => x > p.x0 - 3 && x < p.x1 + 3 && z > p.z0 - 3 && z < p.z1 + 3);
    // At bends and junctions the whole width counts all round: a turn cuts across the corner.
    for (const e of [...world.edges, ...(world.drives ?? [])]) if (e.d == null) for (const [x, z] of e.p) if (near(x, z)) for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, u = x + Math.cos(a) * (e.w / 2 + 0.2), v = z + Math.sin(a) * (e.w / 2 + 0.2); if (over(x, z) !== over(u, v) && Math.abs(t.ground(x, z) - t.ground(u, v)) > LEDGE) bad.push(`${u.toFixed(1)},${v.toFixed(1)} round a bend`); }
    for (const e of [...world.edges, ...(world.drives ?? [])]) if (e.d == null) for (let i = 1; i < e.p.length; i++) {
      const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 0.25), ox = -(bz - az) / l, oz = (bx - ax) / l; if (!l) continue;
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n; if (!near(x, z)) continue;
        for (const o of [-e.w / 2, e.w / 2]) { const u = x + ox * o, v = z + oz * o; if (over(x, z) !== over(u, v) && Math.abs(t.ground(x, z) - t.ground(u, v)) > LEDGE) bad.push(`${u.toFixed(1)},${v.toFixed(1)} beside`); }
        if (k) for (const o of [-e.w / 2, 0, e.w / 2]) { const u = x + ox * o, v = z + oz * o, p = u - (bx - ax) / n, q = v - (bz - az) / n; if (over(u, v) !== over(p, q) && Math.abs(t.ground(u, v) - t.ground(p, q)) > LEDGE) bad.push(`${u.toFixed(1)},${v.toFixed(1)} along`); }
      }
    }
    expect(bad).toEqual([]);
  });
  if (id === 'lauttasaari') {
    it('has a bowl one rolls into from the path and does not climb out of', () => { expect(walk([[-746, -612.5], [-745.5, -606], [-746.5, -600]])).toBeLessThan(0.3); expect(walk([[-746.5, -600], [-746.5, -594.5]])).toBeGreaterThan(1.2); });
    it('has a level quay at the coal pier', () => { const h = [[1406, -304], [1412, -304], [1420, -308], [1436, -318], [1452, -326]].map(([x, z]) => t.ground(x, z)); expect(Math.max(...h) - Math.min(...h)).toBeLessThan(0.01); });
    it('has two entrances to the toilet on the beach that can be reached', () => { expect(walk([[-370.5, 163.6], [-364.6, 161.5]])).toBeLessThan(0.6); });
  }
});
