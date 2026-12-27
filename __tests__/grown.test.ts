// Trees made of twigs: as wide as maps, woods and collisions take them to be, and not heavier than planned.
import { cellOf, GROWN, grow, spread, twigMesh, twigOf } from '../src/world/crowns';
import { BUILD, VARIANTS } from '../src/world/treeModels';

const NEW = VARIANTS.flatMap(([kind, n]) => Array.from({ length: n }, (_, v) => [kind, v] as const)).filter(([kind, v]) => twigOf(kind, v)), LARGE = 0.05;

describe('trees made of twigs', () => {
  it('are all that have leaves', () => { expect(NEW.length).toBe(Object.keys(GROWN).length); expect(VARIANTS.filter(([k]) => !twigOf(k, 0)).map(([k]) => k)).toEqual(['log', 'snag']); });
  it('have a place in the picture each', () => { const at = [...new Set(NEW.map(([k, v]) => twigOf(k, v)!))].flatMap((t) => [0, 3].map((c) => cellOf(c, t).slice(0, 2).map((q) => q.toFixed(3)).join())); expect(new Set(at).size).toBe(at.length); });
  it.each(NEW)('%s %i keeps its measures', (kind, v) => {
    const g = grow(kind, v), { light } = GROWN[`${kind} ${v}`]!, n = g.places.length, up = g.places.map((q) => q.p.y), mesh = twigMesh(g.twig, 0, n), half = twigMesh(g.twig, 0, n, true), round = BUILD[kind]?.[v][0];
    const tris = (m: { index: { count: number } | null }) => m.index!.count / 3, drawn = (k: 'full' | 'medium' | 'low') => g.parts[k][1] / 3, small = kind === 'bush' || kind === 'hedge';
    if (round) expect(Math.abs(spread(g.places) / round - 1)).toBeLessThan(LARGE);
    expect(Math.max(...up)).toBeGreaterThan(0.85); expect(Math.max(...up)).toBeLessThan(1.05); expect(Math.min(...up)).toBeGreaterThan(-0.01);
    // For the graphics card: beside the viewer (Ultra, then High), up to 19 m, and the middle distance on each quality.
    expect(tris(mesh) * n + tris(g.wood)).toBeLessThan(small ? 16000 : 150000); expect((mesh.userData.lean / 3) * n + tris(g.wood)).toBeLessThan(small ? 16000 : 111000); expect(tris(half) * n + tris(g.wood)).toBeLessThan(small ? 10000 : 80000);
    expect(drawn('full')).toBeLessThan(10500); expect(drawn('medium')).toBeLessThan(light * 1.5); expect(drawn('low')).toBeLessThan(light * 1.05);
    for (const [from, m] of Object.values(g.parts)) { expect(from % 3 + m % 3).toBe(0); expect(from + m).toBeLessThanOrEqual(g.mid.index!.count); }
    for (const a of [g.mid, g.wood, mesh, half]) for (const k of ['position', 'normal']) if (a.getAttribute(k)) expect((a.getAttribute(k).array as Float32Array).every(Number.isFinite)).toBe(true);
    expect(g.table.every(Number.isFinite)).toBe(true);
  });
});
