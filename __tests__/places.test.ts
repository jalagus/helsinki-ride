// Skate places, padel courts and toilets: the right shape in the right place, solid where they are solid and open where one goes in.
import { AREAS } from '../src/areas';
import { Walker } from '../src/game/walker';
import { Obstacles } from '../src/world/obstacles';
import { courtsOf, onCourt, padelLines } from '../src/world/padel';
import { curve, isLow, placeOn, skateLines, type Placed } from '../src/world/skate';
import { parkShape } from '../src/world/skateDraw';
import { inRing, Terrain } from '../src/world/terrain';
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
    for (const p of t.parks) { hole(p); const { pos, nor } = parkShape(p.park, (x, z) => t.side(x, z, 0)); expect(pos.every(Number.isFinite) && nor.every(Number.isFinite)).toBe(true); expect(pos.length).toBeGreaterThan(50); }
  });
  it('has padel courts that are entered beside the net only', () => {
    const { courts } = courtsOf(world), want = { lauttasaari: 3, otaniemi: 4 }[id as string] ?? 0; expect(courts).toHaveLength(want);
    for (const c of courts) { const at = (u: number, v: number) => onCourt(c, u, v); for (const s of [-1, 1]) expect(walk([at(s * 6.3, 0.75 * s), at(s * 3, 0.75 * s)]), `way in ${c.x}, ${c.z}`).toBeLessThan(0.3); expect(walk([at(3, 7), at(7, 7)])).toBeGreaterThan(1.5); expect(walk([at(0, 8), at(0, 12)])).toBeGreaterThan(1.5); expect(walk([at(1, 3), at(1, -3)])).toBeGreaterThan(2.5); }
  });
  it('has its toilets where the map has a hut, or room for cabins', () => {
    for (const w of hand.toilets ?? []) if (w.cabins) expect(world.buildings.some((b) => inRing(...w.at, b.p))).toBe(false); else expect(world.buildings.filter((b) => inRing(...w.at, b.p)), `${w.at}`).toHaveLength(1);
  });
  if (id === 'lauttasaari') {
    it('has a bowl one rolls into from the path and does not climb out of', () => { expect(walk([[-746, -612.5], [-745.5, -606], [-746.5, -600]])).toBeLessThan(0.3); expect(walk([[-746.5, -600], [-746.5, -594.5]])).toBeGreaterThan(1.2); });
    it('has a level quay at the coal pier', () => { const h = [[1406, -304], [1412, -304], [1420, -308], [1436, -318], [1452, -326]].map(([x, z]) => t.ground(x, z)); expect(Math.max(...h) - Math.min(...h)).toBeLessThan(0.01); });
    it('has two entrances to the toilet on the beach that can be reached', () => { expect(walk([[-370.5, 163.6], [-364.6, 161.5]])).toBeLessThan(0.6); });
  }
});
