import { describe, expect, it } from 'vitest';
import { crown } from '../src/game/driver';
import { buildCar, carLinesMap, FINENESS, KINDS, LINES, STYLES, type Bulk } from '../src/world/carBody';
import { CarSet } from '../src/world/cars';
import { lay, Skin } from '../src/world/carSurface';

const list = (b: Bulk, k: string) => (b[k] as { n: number; of: Float32Array }).of;
const box = (parts: Bulk[], most = 1e9) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const b of parts) { const p = list(b, 'position'); for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) < most) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[i + k]); hi[k] = Math.max(hi[k], p[i + k]); } } return { lo, hi }; };

describe('cars', () => {
  for (const kind of KINDS) describe(kind, () => {
    const f = STYLES[kind].form, skin = new Skin(f), models = ([0, 1, 2] as const).map((l) => buildCar(kind, l));
    it('has room for the driver\'s head', () => { const c = crown(kind); expect(skin.roof(c.x, c.z) - c.y).toBeGreaterThan(0.06); expect(c.y).toBeGreaterThan(skin.belt(0) + 0.3); });
    it('has a skin without holes before the openings are cut', () => {
      for (const q of FINENESS) {
        const { net } = lay(skin, q), edges = new Map<string, number>(), at = (i: number) => net.p[i].map((v) => Math.round(v * 2e4)).join();
        for (let i = 0; i < net.t.length; i += 3) for (let k = 0; k < 3; k++) { const a = at(net.t[i + k]), b = at(net.t[i + ((k + 1) % 3)]), id = a < b ? `${a}|${b}` : `${b}|${a}`; edges.set(id, (edges.get(id) ?? 0) + 1); }
        // Open only along the middle, where the other half joins, and along the sill.
        let open = 0; for (const [id, n] of edges) if (n % 2) { const [a, b] = id.split('|').map((s) => s.split(',').map((v) => +v / 2e4)); if (Math.max(a[0], b[0]) > 0.001 && Math.max(a[1], b[1]) > 0.42) open++; }
        expect(open).toBe(0);
      }
    });
    it('is as large as it says, and the same at every distance', () => {
      expect(f.long).toBeGreaterThan(3.4); expect(f.long).toBeLessThan(5.1); expect(f.wide).toBeGreaterThan(1.6); expect(f.wide).toBeLessThan(2);
      expect(f.axles[0] - f.axles[1]).toBeGreaterThan(0.55 * f.long); expect(f.axles[0] - f.axles[1]).toBeLessThan(0.68 * f.long);
      const size = models.map((m) => box([m.paint, m.rest, m.glass], f.wide / 2 + 0.03));
      for (const s of size) { expect(Math.abs(s.hi[2] - f.long / 2)).toBeLessThan(0.05); expect(Math.abs(s.lo[2] + f.long / 2)).toBeLessThan(0.05); expect(s.hi[0]).toBeGreaterThan(f.wide / 2 - 0.05); expect(s.hi[1]).toBeGreaterThan(1.4); expect(s.hi[1]).toBeLessThan(2.05); expect(Math.abs(s.hi[1] - size[0].hi[1])).toBeLessThan(0.08); }
    });
    it('stands on its four wheels, which fill the arches', () => {
      for (const m of models) {
        const p = list(m.rest, 'position'), hub = list(m.rest, 'aHub'), wheels = new Map<string, number[]>();
        for (let i = 0; i < p.length / 3; i++) if (hub[i * 2 + 1] > 0) { const id = `${Math.sign(p[i * 3])},${hub[i * 2]}`, w = wheels.get(id) ?? [1e9, -1e9]; w[0] = Math.min(w[0], p[i * 3 + 1]); w[1] = Math.max(w[1], Math.abs(p[i * 3])); wheels.set(id, w); }
        expect(wheels.size).toBe(4);
        for (const [low, out] of wheels.values()) { expect(Math.abs(low)).toBeLessThan(0.016); expect(out).toBeGreaterThan(f.wide / 2 - 0.07); expect(out).toBeLessThan(f.wide / 2 + 0.01); }
        expect(box([m.paint, m.rest, m.glass]).lo[1]).toBeGreaterThan(-0.016);
      }
    });
    it('has sound numbers, and gets much lighter further away', () => {
      const count = models.map((m) => [m.paint, m.rest, m.glass].reduce((n, b) => n + b.index.length / 3, 0)); expect(count[0]).toBeLessThan(95000); expect(count[1]).toBeLessThan(22000); expect(count[2]).toBeLessThan(5500);
      for (const m of models) for (const b of [m.paint, m.rest, m.glass]) {
        const n = list(b, 'normal'), p = list(b, 'position'); let bad = 0; for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]); if (!(Math.abs(l - 1) < 0.02) || !Number.isFinite(p[i] + p[i + 1] + p[i + 2])) bad++; }
        expect(bad / (n.length / 3 || 1)).toBeLessThan(0.002); for (const i of b.index) if (i >= p.length / 3) throw new Error('a face without a corner');
      }
    });
    it('has gaps round its doors', () => { const map = carLinesMap(kind); expect(map.length).toBe(LINES.w * LINES.h * 16); let near = 0; for (let i = 0; i < LINES.w * LINES.h * 4; i++) if (Math.abs(map[i] - 127) < 20) near++; expect(near).toBeGreaterThan(800); });
  });
  it('are of every kind on the street, with lamps at their ends', () => {
    const seen = new Set(Array.from({ length: 1000 }, (_, i) => CarSet.kind(i))); expect(seen.size).toBe(KINDS.length);
    for (let i = 0; i < 100; i++) { const f = STYLES[CarSet.kind(i)].form, [a, b] = CarSet.lamps(i); expect(a[0]).toBeGreaterThan(f.long / 2 - 0.45); expect(b[0]).toBeLessThan(0.45 - f.long / 2); for (const [, u, y] of [a, b]) { expect(u).toBeGreaterThan(0.4); expect(u).toBeLessThan(f.wide / 2); expect(y).toBeGreaterThan(0.5); expect(y).toBeLessThan(1.15); } }
  });
});
