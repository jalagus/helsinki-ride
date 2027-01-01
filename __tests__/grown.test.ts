// Trees made of twigs: as wide as maps, woods and collisions take them to be.
import { readFileSync } from 'node:fs';
import { cellOf, GROWN, grow, spread, twigMesh, twigOf } from '../src/world/crowns';
import { BUILD, VARIANTS } from '../src/world/treeModels';

const NEW = VARIANTS.flatMap(([kind, n]) => Array.from({ length: n }, (_, v) => [kind, v] as const)).filter(([kind, v]) => twigOf(kind, v)), LARGE = 0.05;

describe('trees made of twigs', () => {
  it('are all that have leaves', () => { expect(NEW.length).toBe(Object.keys(GROWN).length); expect(VARIANTS.filter(([k]) => !twigOf(k, 0)).map(([k]) => k)).toEqual(['log', 'snag']); });
  it('are as tall with few cards as with all', () => { for (const [kind, variant] of NEW) { if (kind === 'bush' || kind === 'hedge') continue; const { mid, parts } = grow(kind, variant), y = mid.attributes.position, top = ([from, n]: [number, number]) => { let t = 0; for (let k = from; k < from + n; k++) t = Math.max(t, y.getY(mid.index!.getX(k))); return t; }, whole = top(parts.full); for (const q of [parts.medium, parts.low]) expect(Math.abs(top(q) - whole), `${kind} ${variant}`).toBeLessThan(0.012); } });
  it('are known to the far pictures where they are spruces', () => { const [, from, to] = readFileSync('src/gpu/kinds/treePicture.wgsl', 'utf8').match(/SPRUCE = vec2i\((\d+), (\d+)\)/)!, kinds = VARIANTS.flatMap(([k, n]) => Array.from({ length: n }, () => k)); expect([kinds.indexOf('spruce'), kinds.lastIndexOf('spruce')]).toEqual([+from, +to]); });
  it('have a place in the picture each', () => { const at = [...new Set(NEW.map(([k, v]) => twigOf(k, v)!))].flatMap((t) => [0, 3].map((c) => cellOf(c, t).slice(0, 2).map((q) => q.toFixed(3)).join())); expect(new Set(at).size).toBe(at.length); });
  it.each(NEW)('%s %i keeps its measures', (kind, v) => {
    const g = grow(kind, v), { light } = GROWN[`${kind} ${v}`]!, n = g.places.length, up = g.places.map((q) => q.p.y), mesh = twigMesh(g.twig, 0, n), half = twigMesh(g.twig, 0, n, true), round = BUILD[kind]?.[v][0];
    const tris = (m: { index: { count: number } | null }) => m.index!.count / 3, drawn = (k: 'full' | 'medium' | 'low') => g.parts[k][1] / 3;
    if (round) expect(Math.abs(spread(g.places) / round - 1)).toBeLessThan(LARGE);
    expect(Math.max(...up)).toBeGreaterThan(0.85); expect(Math.max(...up)).toBeLessThan(1.05); expect(Math.min(...up)).toBeGreaterThan(-0.01);
    // Close by, and on High and Ultra anywhere, a tree may have as many triangles as it looks best with. Only Medium and Low are held light, and what is drawn close by is never coarser than what stands further off.
    expect(tris(mesh)).toBeGreaterThanOrEqual(tris(half)); expect(drawn('medium')).toBeLessThan(light * 1.5); expect(drawn('low')).toBeLessThan(light * 1.05);
    for (const [from, m] of Object.values(g.parts)) { expect(from % 3 + m % 3).toBe(0); expect(from + m).toBeLessThanOrEqual(g.mid.index!.count); }
    for (const a of [g.mid, g.wood, mesh, half]) for (const k of ['position', 'normal']) if (a.getAttribute(k)) expect((a.getAttribute(k).array as Float32Array).every(Number.isFinite)).toBe(true);
    expect(g.table.every(Number.isFinite)).toBe(true);
  });
});
