import { describe, expect, it } from 'vitest';
import { cutFine } from '../src/world/rock';

/** Sides that belong to one triangle only, as pairs of corners. */
function rim(xz: number[], idx: number[]) {
  const seen = new Map<string, [number[], number[]] | null>();
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const [p, q] = [idx[t + e], idx[t + ((e + 1) % 3)]].map((i) => [xz[i * 2], xz[i * 2 + 1]]), key = [p.join(), q.join()].sort().join(' ');
    seen.set(key, seen.has(key) ? null : [p, q]);
  }
  return [...seen.values()].filter((v) => v != null);
}

describe('ground cut finely beside ground that is not', () => {
  // Three cells of 4 m by three; only the middle one is rough.
  const corners: number[] = [], tris: number[] = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) corners.push(i * 4 - 8, j * 4 - 8);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const a = j * 4 + i; tris.push(a, a + 5, a + 1, a, a + 4, a + 5); }
  const rough = (x: number, z: number) => x > -4 && x < 0 && z > -4 && z < 0;
  const { xz, idx } = cutFine([...corners], tris, rough, 8, 4);

  it('leaves no side open inside, where one could see through', () => {
    for (const [p, q] of rim(xz, idx)) expect([0, 1].some((k) => p[k] === q[k] && (p[k] === -8 || p[k] === 4))).toBe(true);
  });

  it('covers the same area, with no flat pieces and none turned over', () => {
    let sum = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t] * 2, idx[t + 1] * 2, idx[t + 2] * 2], area = ((xz[b] - xz[a]) * (xz[c + 1] - xz[a + 1]) - (xz[b + 1] - xz[a + 1]) * (xz[c] - xz[a])) / 2;
      expect(Math.abs(area)).toBeGreaterThan(0.01); expect(Math.sign(area)).toBe(-1); sum -= area;
    }
    expect(sum).toBeCloseTo(144, 5);
  });
});
