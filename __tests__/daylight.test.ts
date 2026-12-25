import { describe, expect, it } from 'vitest';
import { clockText, lookAt, MOONLIT, moonAt, pace, sunAt } from '../src/world/daylight';
import { refine, rockRise, rockRoom } from '../src/world/rock';

describe('the clock', () => {
  it('puts the sun in the east in the morning, south at noon and west in the evening', () => {
    expect(sunAt(7.35).azimuth).toBeGreaterThan(70); expect(sunAt(7.35).azimuth).toBeLessThan(110);
    expect(sunAt(13.35).azimuth).toBeCloseTo(180, 0); expect(sunAt(13.35).height).toBeCloseTo(41.8, 0);
    expect(sunAt(19.35).azimuth).toBeGreaterThan(250); expect(sunAt(1.35).height).toBeLessThan(-15);
  });
  it('changes the light without jumps, and shows neither sun nor moon at the change', () => {
    for (let h = -20; h < 45; h += 0.1) {
      const a = lookAt(h), b = lookAt(h + 0.1);
      expect(Math.abs(a.power - b.power)).toBeLessThan(0.3); expect(Math.abs(a.exposure - b.exposure)).toBeLessThan(0.1);
    }
    expect(lookAt(MOONLIT).power).toBe(0);
  });
  it('has the moon up whenever it gives the light', () => {
    for (let h = 0; h < 24; h += 0.05) if (sunAt(h).height < -7) expect(moonAt(h).height).toBeGreaterThan(0);
  });
  it('takes 20 to 35 minutes for a day', () => {
    let hour = 0, s = 0; while (hour < 24) { hour += pace(hour); s++; }
    expect(s / 60).toBeGreaterThan(20); expect(s / 60).toBeLessThan(35);
  });
  it('writes the time', () => { expect(clockText(9.5)).toBe('9:30'); expect(clockText(24.1)).toBe('0:06'); });
});

describe('rock', () => {
  it('meets its neighbours at the survey height and goes round it inside', () => {
    let sum = 0;
    for (let i = 0; i < 400; i++) { const x = i * 1.37, z = i * -0.71; expect(rockRise(x, z, 0)).toBe(0); const h = rockRise(x, z, 6); expect(h).toBeGreaterThan(-0.65); expect(h).toBeLessThan(1.7); sum += h; }
    expect(Math.abs(sum / 400)).toBeLessThan(0.25);
  });
  it('has smooth backs, and walls where it broke', () => {
    let gentle = 0, steep = 0, n = 0;
    for (let i = 0; i < 4000; i++) { const x = (i % 63) * 1.31, z = Math.floor(i / 63) * 1.31, s = Math.hypot(rockRise(x + 0.2, z, 8) - rockRise(x - 0.2, z, 8), rockRise(x, z + 0.2, 8) - rockRise(x, z - 0.2, 8)) / 0.4; n++; if (s < 0.4) gentle++; if (s > 1.2) steep++; }
    expect(gentle / n).toBeGreaterThan(0.4); expect(steep / n).toBeGreaterThan(0.01); expect(steep / n).toBeLessThan(0.25);
  });
  it('measures the way to the edge', () => {
    const n = 21, s = new Uint8Array(n * n); for (let j = 5; j < 16; j++) for (let i = 5; i < 16; i++) s[j * n + i] = 9;
    const d = rockRoom(s, n, 9); expect(d[10 * n + 10]).toBe(120); expect(d[10 * n + 5]).toBe(20); expect(d[10 * n + 4]).toBe(0);
  });
  it('splits triangles without gaps', () => {
    const p = [0, 0, 4, 0, 4, 3, 0, 3], t = refine(p, [0, 1, 2, 0, 2, 3], 0.9), sides = new Map<string, number>();
    let area = 0;
    for (let k = 0; k < t.length; k += 3) {
      const q = [t[k], t[k + 1], t[k + 2]];
      area += ((p[q[1] * 2] - p[q[0] * 2]) * (p[q[2] * 2 + 1] - p[q[0] * 2 + 1]) - (p[q[2] * 2] - p[q[0] * 2]) * (p[q[1] * 2 + 1] - p[q[0] * 2 + 1])) / 2;
      q.forEach((a, i) => { const b = q[(i + 1) % 3], key = [a, b].sort((x, y) => x - y).join(); sides.set(key, (sides.get(key) ?? 0) + 1); expect(Math.hypot(p[a * 2] - p[b * 2], p[a * 2 + 1] - p[b * 2 + 1])).toBeLessThanOrEqual(0.9001); });
    }
    expect(area).toBeCloseTo(12);
    // A side used once must lie on the outline.
    for (const [key, uses] of sides) if (uses === 1) { const [a, b] = key.split(',').map(Number); expect([p[a * 2] === p[b * 2] && [0, 4].includes(p[a * 2]), p[a * 2 + 1] === p[b * 2 + 1] && [0, 3].includes(p[a * 2 + 1])]).toContain(true); }
  });
});
