import { AREA_IDS, type AreaId } from '../src/world/crossings';
import { covers, fromWorld, HALF, Lands, ownerAt, PAST, SEAMS, sideOf, toWorld } from '../src/world/plane';
import { WATER } from '../src/world/surfaces';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';
import { waysOut } from './ways';

describe('one world', () => {
  it('knows left from right along a line', () => {
    const line = [[0, 0], [0, -10], [10, -10]] as const; // north, then east
    expect(sideOf(line, -5, -5)).toBeGreaterThan(0); expect(sideOf(line, 5, -5)).toBeLessThan(0); expect(sideOf(line, -1, -12)).toBeGreaterThan(0); expect(sideOf(line, 5, -15)).toBeGreaterThan(0); expect(sideOf(line, 50, -9)).toBeLessThan(0);
  });
  it('gives every place one owner whose map reaches it', () => {
    for (let x = -4600; x < 1700; x += 23) for (let z = -5800; z < 1700; z += 23) {
      const id = ownerAt(x, z), any = AREA_IDS.some((q) => covers(q, x, z)); expect(id !== null).toBe(any); if (id && !covers(id, x, z)) throw new Error(`${id} does not reach ${x}, ${z}`);
    }
  });
  it('goes there and back', () => { for (const id of AREA_IDS) expect(toWorld(id, ...fromWorld(id, 12, -34))).toEqual([12, -34]); });
});

const all = BUILT.length === AREA_IDS.length;
describe.runIf(all)('the seams between the maps', () => {
  const maps = new Map(BUILT.map(({ id }) => { const data = mapOf(id); return [id, { data, terrain: new Terrain(data) }] as const; })), lands = new Lands(); for (const [id, m] of maps) lands.add(id, m.terrain);
  const seen = (id: AreaId, x: number, z: number) => { const [u, v] = fromWorld(id, x, z), t = maps.get(id)!.terrain; return { wet: t.surface(u, v) === WATER, y: t.ground(u, v) }; };
  it('knows how large the maps are', () => { for (const [id, m] of maps) expect(m.data.world.half).toBe(HALF[id]); });
  it('loses no land to a neighbour that has only sea there', () => {
    const lost: string[] = [];
    for (let x = -4500; x < 1600; x += 4) for (let z = -5750; z < 1600; z += 4) { const own = ownerAt(x, z); if (!own || !seen(own, x, z).wet) continue; for (const id of AREA_IDS) if (id !== own && covers(id, x, z, 8) && !seen(id, x, z).wet) lost.push(`${id} ${x},${z}`); }
    expect(lost.length * 16, lost.join('; ')).toBeLessThan(400);
  }, 120_000);
  it('has no step where a seam crosses land', () => {
    const steps: string[] = [];
    for (const { left, right, line } of SEAMS) for (let i = 1; i < line.length; i++) { const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 0; s < l; s++) {
      const x = a[0] + (b[0] - a[0]) * s / l, z = a[1] + (b[1] - a[1]) * s / l; if (!covers(left, x, z, 8) || !covers(right, x, z, 8)) continue; const p = seen(left, x, z), q = seen(right, x, z); if (p.wet && q.wet) continue;
      if (p.wet !== q.wet || Math.abs(p.y - q.y) > 0.15) steps.push(`${left}/${right} ${x.toFixed(0)},${z.toFixed(0)}: ${p.wet ? 'sea' : p.y.toFixed(2)} ${q.wet ? 'sea' : q.y.toFixed(2)}`);
    } }
    expect(steps.length, steps.join('; ')).toBeLessThan(40);
  });
  it('is where every road goes over, so that nothing happens in the middle of a map', () => {
    for (const id of AREA_IDS) for (const c of waysOut(id, maps.get(id)!.data.world)) { const s = SEAMS.find((q) => (q.left === id && q.right === c.to) || (q.right === id && q.left === c.to))!; expect(Math.abs(sideOf(s.line, ...toWorld(id, ...c.at))), `${id} to ${c.to} at ${c.at}`).toBeLessThan(PAST + 1); expect(covers(c.to, ...toWorld(id, ...c.at), 12) && covers(id, ...toWorld(id, ...c.at), 12), `${c.at} has room on both maps`).toBe(true); }
  });
  it('carries whoever crosses a bridge on at the same height', () => {
    for (const id of AREA_IDS) for (const c of waysOut(id, maps.get(id)!.data.world)) { const [x, z] = toWorld(id, ...c.at), here = maps.get(id)!.terrain, there = maps.get(c.to)!.terrain, y0 = here.ride(...c.at, 20), y1 = there.ride(...fromWorld(c.to, x, z), 20); expect(Math.abs(y0 - y1)).toBeLessThan(0.15); expect(lands.ride(x, z, 20)).not.toBeNull(); }
  });
});
