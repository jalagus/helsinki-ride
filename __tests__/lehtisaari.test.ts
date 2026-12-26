// The built part of Lehtisaari: names in the map must find their models, and what is placed by hand must stand clear of houses and streets.
import { KUUSISAARI } from '../src/areas/kuusisaari';
import { Mesher } from '../src/world/buildings';
import { byHand, landmark } from '../src/world/landmarks';
import { CAIRN, heap } from '../src/world/north/cairn';
import { FIELD, kenttaThings, LONG, nets, WIDE } from '../src/world/north/kentta';
import { squareThings, GRIDS } from '../src/world/north/square';
import { neptune } from '../src/world/north/planet';
import { chapelSteps, chapelFloor, TOWER, CHAPEL } from '../src/world/north/lehtisaari';
import { inRing, Terrain } from '../src/world/terrain';
import { isBuilt, isNew, mapOf } from './maps';

const NAMES: Record<string, number> = { 'Pilke Playschool Lehtisaari': 1, 'Mainiokoti Lehtisaari': 1, 'Lehtisaaren kauppatalo': 1, 'Lehtisaaren terassi': 4, 'Lehtisaaren torni': 2, 'Lehtisaaren nauhaikkunatalo': 8, 'Lehtisaaren parveketalo': 3, 'Lehtisaaren atriumtalo': 12 };

describe.skipIf(!isBuilt('kuusisaari'))('Lehtisaari', () => {
  const map = mapOf('kuusisaari'), { world } = map, terrain = new Terrain(map), RUBBER = 17, ROAD = 1;
  it('has every house that is built by a model of its own', () => {
    for (const [n, count] of Object.entries(NAMES)) { const found = world.buildings.filter((b) => b.n === n); expect(found.length, n).toBe(count); expect(found.every(byHand), n).toBe(true); }
  });
  it('draws them without holes in the numbers, standing in the ground and no higher than they are', () => {
    for (const b of world.buildings.filter((q) => q.n && q.n in NAMES)) {
      const m = new Mesher(); m.fine = new Mesher(); landmark(m, b, terrain); const y = m.pos.filter((_, i) => i % 3 === 1), low = Math.min(...b.p.map((p) => terrain.ground(...p)));
      if (!y.length) { expect(b.n).toBe('Lehtisaaren torni'); continue; }
      let lo = Infinity, hi = -Infinity; for (const v of y) { if (!Number.isFinite(v)) throw new Error(`${b.n}: a height that is no number`); lo = Math.min(lo, v); hi = Math.max(hi, v); }
      expect(lo, b.n).toBeLessThan(low); expect(hi - low, b.n).toBeLessThan(b.n === 'Lehtisaaren torni' ? 31 : 22); expect(m.wall.every(Number.isFinite)).toBe(true);
    }
  });
  it('has turf on ground where no grass grows, level enough to play on', () => {
    const y: number[] = []; for (let u = 1.5; u < LONG - 1.5; u += 4) for (let v = 1.5; v < WIDE - 1.5; v += 4) { const [x, z] = FIELD.p(u, v); expect(terrain.surface(x, z), `${x}, ${z}`).toBe(RUBBER); y.push(terrain.ground(x, z)); }
    expect(Math.max(...y) - Math.min(...y)).toBeLessThan(0.7);
  });
  it('leaves two ways in through the nets', () => {
    const l = nets().reduce((s, { a, b }) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0); expect(2 * (LONG + WIDE + 1.4) - l).toBeCloseTo(6, 0);
  });
  it('puts nothing on streets or in houses', () => {
    for (const k of kenttaThings()) for (const [x, z] of k.spots) { const s = terrain.surface(x, z); expect(s < 128 && s !== ROAD, `${x}, ${z}`).toBe(true); }
    const tower = CHAPEL.p(TOWER.u, TOWER.v); expect(world.buildings.some((b) => inRing(...tower, b.p))).toBe(false);
  });
  it('has steps from the street up to the chapel', () => {
    const s = world.stairs!.find((q) => Math.hypot(q.b[0] - CHAPEL.p(17, 22.3)[0], q.b[1] - CHAPEL.p(17, 22.3)[1]) < 1)!; expect(s).toBeDefined(); expect(Math.abs(chapelFloor(terrain) - s.b[2])).toBeLessThan(0.3); expect((s.b[2] - s.a[2]) / s.n).toBeGreaterThan(0.1);
    // The map only records a flight: it must be drawn as well, and the floor above it must carry whoever comes up.
    const drawn: number[] = []; chapelSteps({ face: (p: number[][]) => { drawn.push(...p.map((q) => q[1])); }, tri: () => {}, fine: null } as never, terrain); expect(drawn.length).toBeGreaterThan(s.n * 8); expect(Math.max(...drawn)).toBeGreaterThan(s.b[2] - 0.05);
    for (let v = 19; v < 22.3; v += 0.4) expect(Math.abs(terrain.ground(...CHAPEL.p(17, v)) - chapelFloor(terrain)), `${v}`).toBeLessThan(0.08);
  });
  it('has a heap of stones ten metres across with no tree in it', () => {
    const d = heap().slice(0, -46).map((s) => Math.hypot(s.x - CAIRN.x, s.z - CAIRN.z)); expect(Math.max(...d)).toBeGreaterThan(4.6); expect(Math.max(...d)).toBeLessThan(5.6);
    expect(world.trees.filter((t) => Math.hypot(t[0] - CAIRN.x, t[1] - CAIRN.z) < 5)).toEqual([]);
  });
  it('has a board where its sight says Neptune is, on open ground beside the path', () => {
    const at = KUUSISAARI.sights.find((q) => q.id === 'neptune')!, [x, z] = neptune().spots[0]; expect(Math.hypot(at.x - x, at.z - z)).toBeLessThan(2); expect(terrain.surface(x, z)).toBeLessThan(128);
    const path = Math.min(...world.edges.flatMap((e) => e.p.map((q) => Math.hypot(q[0] - x, q[1] - z)))); expect(path).toBeLessThan(at.near);
  });
  it.runIf(isNew('kuusisaari'))('has car parks on asphalt with cars in the bays: by the chapel, on the deck and at Didrichsen', () => {
    for (const [name, x0, z0, x1, z1, bays] of [['chapel', -202, -42, -180, -11, 24], ['deck', -258, 105, -200, 136, 23], ['Didrichsen', 56, -448, 90, -409, 27]] as const) {
      const cars = (world.cars ?? []).filter(([x, z]) => x > x0 && x < x1 && z > z0 && z < z1); expect(cars.length, name).toBeGreaterThan(bays * 0.3); expect(cars.length, name).toBeLessThanOrEqual(bays);
      for (const [x, z] of cars) expect([1, 4, 13], `${name}: ${x} ${z}`).toContain(terrain.surface(x, z));
    }
  });
  it.runIf(isNew('kuusisaari'))('has the square before the chapel furnished on its setts, clear of the street', () => {
    for (const [x, z] of GRIDS) expect(Math.min(...world.trees.map((t) => Math.hypot(t[0] - x, t[1] - z)))).toBeLessThan(0.1);
    for (const k of squareThings()) for (const [x, z] of k.spots) { expect(terrain.surface(x, z), `${x} ${z}`).toBeLessThan(128); expect(terrain.surface(x, z), `${x} ${z}`).not.toBe(ROAD); }
  });
  it('gives every sight a source', () => { for (const s of KUUSISAARI.sights) expect(s.from).toMatch(/^https:\/\//); });
});
