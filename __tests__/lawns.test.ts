// What the grass of the new graphics knows of its surroundings: shortcuts, and what each thing on a block does to it.
import { footOf, MARK, pitchesOf, shortcuts } from '../src/gpu/maps/lawns';
import type { Things } from '../src/world/blocks';

const rows = (l: Float32Array) => Array.from({ length: l.length / 6 }, (_, i) => [...l.subarray(i * 6, i * 6 + 6)]);
describe('lawns', () => {
  it('are worn where people cut a corner, never along a straight way or a hairpin, nor at each corner', () => {
    const way = (x: number, z: number, turn: number) => { const d = [Math.cos(turn), Math.sin(turn)]; return [{ a: 1, b: 2, p: [[x - 30, z], [x, z]] as [number, number][], w: 2 }, { a: 2, b: 3, p: [[x, z], [x + d[0] * 30, z + d[1] * 30]] as [number, number][], w: 2 }]; };
    const many = (turn: number) => Array.from({ length: 200 }, (_, i) => shortcuts(way(i * 7.3, i * 3.1, turn)).length).reduce((a, b) => a + b, 0);
    expect(many(0)).toBe(0); expect(many(Math.PI * 0.95)).toBe(0); expect(many(Math.PI / 2)).toBeGreaterThan(50); expect(many(Math.PI / 2)).toBeLessThan(130);
    for (let i = 0; i < 200; i++) for (const l of shortcuts(way(i * 7.3, i * 3.1, Math.PI / 2))) {
      // It lies in the corner, and both its ends on the two ways.
      expect(l[0][1]).toBeCloseTo(i * 3.1); expect(l[l.length - 1][0]).toBeCloseTo(i * 7.3); for (const [x, z] of l.slice(1, -1)) { expect(x).toBeLessThan(i * 7.3); expect(z).toBeGreaterThan(i * 3.1); }
    }
  });
  it('know a house, a lamp, a bench and a tree, in the metres of the world', () => {
    const things = { buildings: [{ p: [[0, 0], [10, 0], [10, 8], [0, 8]], h: 6, y: 1980, u: 'house' }], lamps: [[20, 20, 0]], benches: [[30, 30, 0]], trees: [[40, 40, 'pine', 12, 2], [50, 50, 'bush', 1]] } as unknown as Things, { near, far } = footOf(things, 1000, 500), n = rows(near), of = (k: number) => n.filter((r) => r[4] === k);
    expect(rows(far).map((r) => r[4])).toEqual([6, 6, 6, 6]); expect(of(MARK.gravel).length + of(MARK.earth).length).toBe(4); expect(of(MARK.post).some((r) => r[0] === 1020 && r[1] === 520)).toBe(true);
    // Feet are before the bench, which looks along +z at heading 0.
    expect(of(MARK.worn).find((r) => r[0] < 1032 && r[0] > 1028)![1]).toBeCloseTo(530.5); expect(of(MARK.crown)).toEqual([[1040, 540, 1040, 540, MARK.crown, expect.closeTo(2.8)]]);
  });
  it('have stripes on football pitches alone, along their longer side', () => {
    expect(pitchesOf([{ k: 'soccer', x: 1, z: 2, a: 0, l: 90, w: 60, o: [] }, { k: 'tennis', x: 5, z: 5, a: 0, l: 20, w: 10, o: [] }], 10, 20)).toEqual([[11, 22, 0, 1, 45, 30, 0, 0]]);
  });
});
