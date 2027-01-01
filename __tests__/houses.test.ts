// Ordinary houses on the real map: doors, balconies and roofs that agree with the walls and the neighbours.
import { addBuilding, area, Mesher, Town } from '../src/world/buildings';
import type { Building } from '../src/world/data';
import { byHand, landmark } from '../src/world/landmarks';
import { isVilla } from '../src/world/north/villa';
import { STYLE } from '../src/world/styles';
import { inRing, Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

it('draws a tower of flats as a house, but not a chimney that the register calls one', () => {
  const b = { p: [[0, 0], [24, 0], [24, 20], [0, 20]], h: 73, f: 24, u: 'home', r: 'flat', y: 2017, m: '' } as Building, nowhere = null as unknown as Terrain; // neither needs the ground
  expect(landmark(new Mesher(), b, nowhere)).toBe(false); expect(landmark(new Mesher(), { ...b, h: 150, f: 2, u: 'work' }, nowhere)).toBe(true);
});

describe.each(BUILT.map((a) => a.id))('ordinary houses of %s', (id) => {
const map = mapOf(id), terrain = new Terrain(map), all = map.world.buildings, town = new Town(all, terrain);
const drawn = new Map<Building, Mesher>();
for (const b of all) if (!byHand(b) && b.h < 55 && !isVilla(b)) { const m = new Mesher(); m.fine = new Mesher(); addBuilding(m, b, terrain, true, town); drawn.set(b, m); }
/** Corners of the triangles of one kind. */
const corners = (m: Mesher, kinds: number[]) => { const out: number[][] = []; for (let i = 0; i < m.pos.length / 3; i++) if (kinds.includes(m.style[i * 3])) out.push([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]); return out; };

  it('have no broken triangles', () => {
    let bad = 0;
    for (const m of drawn.values()) for (const g of [m, m.fine!]) for (let i = 0; i < g.pos.length; i += 3) if (!(Math.abs(Math.hypot(g.nor[i], g.nor[i + 1], g.nor[i + 2]) - 1) < 0.01) || !Number.isFinite(g.pos[i] + g.pos[i + 1] + g.pos[i + 2])) bad++;
    expect(bad).toBe(0);
  });

  it('hang no balcony in the wall of a neighbour or another part', () => {
    const bad = new Set<Building>();
    for (const [b, m] of drawn) for (const [x, y, z] of corners(m, [STYLE.balcony])) if ([0, 0.3, -0.3].every((o) => town.filled(x + o, z, y + 0.3, y + 0.5, b) && town.filled(x, z + o, y + 0.3, y + 0.5, b))) bad.add(b);  // parts of one house may overlap by a hand's breadth
    expect([...bad].map((b) => b.p[0])).toEqual([]);
  });

  it('have a door in every home, or in another part of it', () => {
    const has = (b: Building) => { const f = drawn.get(b)?.fine; if (!f) return false; for (let i = 0; i < f.style.length; i += 3) if (f.style[i] === STYLE.metal && f.style[i + 1] === 1) return true; return false; };
    // A tower that rises from the middle of another house has no wall to put one in.
    const shut = (b: Building) => b.p.every(([ax, az], i) => { const [bx, bz] = b.p[(i + 1) % b.p.length], l = Math.hypot(bx - ax, bz - az), y = town.of(b)!.base; return [0.25, 0.5, 0.75].every((t) => [1, -1].some((o) => { const x = ax + (bx - ax) * t + (o * (bz - az)) / l, z = az + (bz - az) * t - (o * (bx - ax)) / l; return !inRing(x, z, b.p) && town.filled(x, z, y + 1, y + 2, b); })); });
    // Below 2.6 m there is no room for one: the build gives homes at least 2.7 m from now on (one of 2.2 m in Otaniemi is left from before).
    const without = [...drawn.keys()].filter((b) => (b.u === 'home' || b.u === 'house' || b.u === 'cabin') && b.h > 2.6 && !(town.of(b)?.parts ?? []).some((s) => has(s.b)) && !shut(b));
    expect(without.map((b) => b.p[0])).toEqual([]);
  });

  it('carry every pitched roof on walls: no hole under it, no corner far out in the air', () => {
    const holes: number[][] = [], far: number[][] = [];
    for (const [b, m] of drawn) {
      if (b.r === 'flat') continue;
      const top = town.of(b)!.top, roof: number[][][] = [], walls = corners(m, [STYLE.plain, STYLE.home, STYLE.work]), tris = corners(m, [STYLE.roof, STYLE.tile, STYLE.sheet]);
      for (let i = 0; i + 2 < tris.length; i += 3) roof.push(tris.slice(i, i + 3));
      const over = (x: number, z: number) => { let y = -Infinity; for (const [p, q, r] of roof) { const d = (q[2] - r[2]) * (p[0] - r[0]) + (r[0] - q[0]) * (p[2] - r[2]); if (Math.abs(d) < 1e-6) continue; const u = ((q[2] - r[2]) * (x - r[0]) + (r[0] - q[0]) * (z - r[2])) / d, v = ((r[2] - p[2]) * (x - r[0]) + (p[0] - r[0]) * (z - r[2])) / d; if (u > -1e-3 && v > -1e-3 && u + v < 1.001) y = Math.max(y, u * p[1] + v * q[1] + (1 - u - v) * r[1]); } return y; };
      // At every corner of the outline the wall must reach the roof above it.
      /** How high the walls reach right at a place, also where one passes it without a corner of its own. */
      const passing = (x: number, z: number) => { let y = -Infinity; for (let i = 0; i + 2 < walls.length; i += 3) for (let k = 0; k < 3; k++) { const p = walls[i + k], q = walls[i + ((k + 1) % 3)], l = Math.hypot(q[0] - p[0], q[2] - p[2]); if (l < 0.05) continue; const t = ((x - p[0]) * (q[0] - p[0]) + (z - p[2]) * (q[2] - p[2])) / l ** 2; if (t >= 0 && t <= 1 && Math.abs((x - p[0]) * (q[2] - p[2]) - (z - p[2]) * (q[0] - p[0])) / l < 0.04) y = Math.max(y, p[1] + (q[1] - p[1]) * t); } return y; };
      // The faces of wings may stand up to 3 cm apart, so the corner counts as covered if any place that near is.
      for (const [x, z] of b.p) { const y = [0, 1, 2, 3, 4].reduce((h, i) => (h > -Infinity ? h : over(x + [0, 0.03, -0.03, 0, 0][i], z + [0, 0, 0, 0.03, -0.03][i])), -Infinity), reach = Math.max(top, passing(x, z), ...walls.filter((v) => Math.hypot(v[0] - x, v[2] - z) < 0.04).map((v) => v[1])); if (!(y > top - 0.3) || y - reach > 0.12) holes.push([x, z, y - reach]); }
      const near = (x: number, z: number) => { if (inRing(x, z, b.p)) return 0; let d = Infinity; b.p.forEach(([ax, az], i) => { const [bx, bz] = b.p[(i + 1) % b.p.length], l = (bx - ax) ** 2 + (bz - az) ** 2, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (l || 1))); d = Math.min(d, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z)); }); return d; };
      for (const t of roof) for (const [x, y, z] of t) if (y < top + 3 && near(x, z) > 1.9) far.push([x, z, near(x, z)]);
    }
    expect(holes).toEqual([]); expect(far).toEqual([]);
  });

  it('close every step between the roofs of two wings with a wall', () => {
    const open: number[][] = [];
    for (const [b, m] of drawn) {
      if (!b.o) continue;
      const thin = b.o.t.map((f) => (2 * Math.abs(area(f.map(([x, z]) => [x, z])))) / f.reduce((l, [x, z], i) => l + Math.hypot(x - f[(i + 1) % f.length][0], z - f[(i + 1) % f.length][1]), 0) < 0.08);
      const slopes = b.o.t.map((f) => { const [p, q, r] = [...f.keys()].flatMap((i) => f.slice(i + 1).flatMap((_, j) => f.slice(i + j + 2).map((v) => [f[i], f[i + j + 1], v]))).sort((s, t) => Math.abs(area(t.map(([x, z]) => [x, z]))) - Math.abs(area(s.map(([x, z]) => [x, z]))))[0], d = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]);
        const gx = ((q[2] - p[2]) * (r[1] - p[1]) - (r[2] - p[2]) * (q[1] - p[1])) / d, gz = ((r[2] - p[2]) * (q[0] - p[0]) - (q[2] - p[2]) * (r[0] - p[0])) / d; return (x: number, z: number) => p[2] + gx * (x - p[0]) + gz * (z - p[1]); });
      const flat = b.o.t.map((f) => f.map(([x, z]) => [x, z] as [number, number])), top = town.of(b)!.top;
      const walls: number[][] = []; for (let i = 0; i < m.pos.length; i += 9) if (m.style[i] === STYLE.plain && Math.abs(m.nor[i + 1]) < 0.01) walls.push([...m.pos.slice(i, i + 9)]);
      flat.forEach((f, k) => !thin[k] && f.forEach(([ax, az], i) => {
        const [cx, cz] = f[(i + 1) % f.length], l = Math.hypot(cx - ax, cz - az); if (l < 0.6) return;
        for (const t of [0.25, 0.5, 0.75]) for (const o of [0.06, -0.06]) {
          const x = ax + (cx - ax) * t, z = az + (cz - az) * t, px = x + ((cz - az) / l) * o, pz = z - ((cx - ax) / l) * o; if (flat[k] && inRing(px, pz, f)) continue;
          const under = flat.map((g, j) => (j !== k && !thin[j] && inRing(px, pz, g) ? slopes[j](x, z) : -Infinity)).reduce((p, q) => Math.max(p, q)), high = slopes[k](x, z); if (under === -Infinity || high - under < 0.2) continue;
          const mid = top + (high + under) / 2;
          // Some upright triangle or its other half must pass through the middle of the step.
          if (!walls.some((w) => { const along = (q: number) => ((w[q] - x) * (cx - ax) + (w[q + 2] - z) * (cz - az)) / l; if ([0, 3, 6].some((q) => Math.abs((w[q] - x) * (cz - az) - (w[q + 2] - z) * (cx - ax)) / l > 0.05)) return false; const T = [0, 3, 6].map((q) => [along(q), w[q + 1] - mid]), s = T.map(([u, v], q) => { const [e, g] = T[(q + 1) % 3]; return u * g - v * e; }); return s.every((v) => v > -0.01) || s.every((v) => v < 0.01); })) open.push([x, z, high - under]);
        }
      }));
    }
    expect(open).toEqual([]);
  });

  it('share height and storeys among the parts of one building', () => {
    const groups = new Map<number, Building[]>(); for (const b of drawn.keys()) if (b.g != null) groups.set(b.g, [...(groups.get(b.g) ?? []), b]);
    if (id === 'lauttasaari') expect(groups.size).toBeGreaterThan(20);
    for (const g of groups.values()) { const s = town.of(g[0])!; if (s.parts.length > 1) for (const b of g) expect(town.of(b)!.base).toBe(s.base); }
    expect(area(all[0].p)).not.toBe(0);
  });
});
