// The nearest cars by night light the world as real lamps, the rest lay a patch on the road (src/gpu/headlamps.ts): nobody may see one turn into the other.
import { Vector3 } from 'three';
import { CARS, Headlamps } from '../src/gpu/headlamps';
import { Beams } from '../src/world/beams';

const flat = { ride: () => 2 }, eye = new Vector3(0, 3, 0);
/** Cars in a row, each `gap` metres further off, and what becomes of them. */
const row = (many: number, gap: number, low = false, shift = 0) => { const b = new Beams(many), h = new Headlamps(); b.begin(); for (let i = 0; i < many; i++) b.put(0, 5 + i * gap + shift, 0, 2, 1, flat, 4.2); b.end(); h.pick(b.mesh.geometry, eye, low); return h; };

describe('headlamps', () => {
  it('look along the road and lean with it', () => {
    const b = new Beams(1); b.begin(); b.put(10, 20, Math.PI / 2, 5, 0.5, { ride: (x) => 5 + (x - 10) * 0.1 }, 4.2); b.end(); const [l] = b.mesh.geometry.userData.lamps;
    expect(l.x).toBeCloseTo(12.1); expect(l.z).toBeCloseTo(20); expect(l.y).toBeCloseTo(5.87); expect(l.to[1] / l.to[0]).toBeCloseTo(0.1); expect(Math.hypot(...l.to as [number, number, number])).toBeCloseTo(1); b.begin(); expect(b.mesh.geometry.userData.lamps.length).toBe(0);
  });
  it('are real for the nearest, and lamp and patch together always make one', () => {
    const h = row(12, 9); expect(h.numbers[3]).toBe(1); expect(h.left[0]).toBe(0); expect(h.left[11]).toBe(1);
    for (let i = 0; i < CARS; i++) expect(h.numbers[i * 8 + 3] + h.left[i]).toBeCloseTo(1); expect(h.numbers.length).toBe(CARS * 8);
  });
  it('fade when others come nearer', () => {
    let was = row(12, 9); for (let s = 0.25; s < 20; s += 0.25) { const now = row(12, 9, false, -s); for (let i = 0; i < 12; i++) expect(Math.abs(now.left[i] - was.left[i])).toBeLessThan(0.08); was = now; }
  });
  it('are patches only on Low, and none by day', () => {
    const h = row(3, 9, true); expect(Math.max(...h.numbers)).toBe(0); expect([...h.left.slice(0, 3)]).toEqual([1, 1, 1]); h.pick(null, eye, false); expect(Math.max(...h.numbers)).toBe(0);
  });
});
