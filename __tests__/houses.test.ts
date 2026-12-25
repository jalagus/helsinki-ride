// Ordinary houses on the real map: doors, balconies and roofs that agree with the walls and the neighbours.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { addBuilding, area, Mesher, Town } from '../src/world/buildings';
import { parseMap, type Building } from '../src/world/data';
import { byHand } from '../src/world/landmarks';
import { STYLE } from '../src/world/styles';
import { inRing, Terrain } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(new URL(`../public/map/${f}`, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz')), terrain = new Terrain(map), all = map.world.buildings, town = new Town(all, terrain);
const drawn = new Map<Building, Mesher>();
for (const b of all) if (!byHand(b) && b.h < 55) { const m = new Mesher(); m.fine = new Mesher(); addBuilding(m, b, terrain, true, town); drawn.set(b, m); }
/** Corners of the triangles of one kind. */
const corners = (m: Mesher, kinds: number[]) => { const out: number[][] = []; for (let i = 0; i < m.pos.length / 3; i++) if (kinds.includes(m.style[i * 3])) out.push([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]); return out; };

describe('ordinary houses', () => {
  it('have no broken triangles', () => {
    let bad = 0;
    for (const m of drawn.values()) for (const g of [m, m.fine!]) for (let i = 0; i < g.pos.length; i += 3) if (!(Math.abs(Math.hypot(g.nor[i], g.nor[i + 1], g.nor[i + 2]) - 1) < 0.01) || !Number.isFinite(g.pos[i] + g.pos[i + 1] + g.pos[i + 2])) bad++;
    expect(bad).toBe(0);
  });

  it('hang no balcony in the wall of a neighbour or another part', () => {
    const bad = new Set<Building>();
    for (const [b, m] of drawn) for (const [x, y, z] of corners(m, [STYLE.balcony])) if (town.filled(x, z, y + 0.3, y + 0.5, b)) bad.add(b);
    expect([...bad].map((b) => b.p[0])).toEqual([]);
  });

  it('have a door in every home, or in another part of it', () => {
    const has = (b: Building) => { const f = drawn.get(b)?.fine; if (!f) return false; for (let i = 0; i < f.style.length; i += 3) if (f.style[i] === STYLE.metal && f.style[i + 1] === 1) return true; return false; };
    // A tower that rises from the middle of another house has no wall to put one in.
    const shut = (b: Building) => b.p.every(([ax, az], i) => { const [bx, bz] = b.p[(i + 1) % b.p.length], l = Math.hypot(bx - ax, bz - az), y = town.of(b)!.base; return [0.25, 0.5, 0.75].every((t) => [1, -1].some((o) => { const x = ax + (bx - ax) * t + (o * (bz - az)) / l, z = az + (bz - az) * t - (o * (bx - ax)) / l; return !inRing(x, z, b.p) && town.filled(x, z, y + 1, y + 2, b); })); });
    const without = [...drawn.keys()].filter((b) => (b.u === 'home' || b.u === 'house' || b.u === 'cabin') && !(town.of(b)?.parts ?? []).some((s) => has(s.b)) && !shut(b));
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
      for (const [x, z] of b.p) { const y = over(x, z), reach = Math.max(top, ...walls.filter((v) => Math.hypot(v[0] - x, v[2] - z) < 0.02).map((v) => v[1])); if (!(y > top - 0.3) || y - reach > 0.12) holes.push([x, z, y - reach]); }
      const near = (x: number, z: number) => { if (inRing(x, z, b.p)) return 0; let d = Infinity; b.p.forEach(([ax, az], i) => { const [bx, bz] = b.p[(i + 1) % b.p.length], l = (bx - ax) ** 2 + (bz - az) ** 2, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (l || 1))); d = Math.min(d, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z)); }); return d; };
      for (const t of roof) for (const [x, y, z] of t) if (y < top + 3 && near(x, z) > 1.9) far.push([x, z, near(x, z)]);
    }
    expect(holes).toEqual([]); expect(far).toEqual([]);
  });

  it('share height and storeys among the parts of one building', () => {
    const groups = new Map<number, Building[]>(); for (const b of drawn.keys()) if (b.g != null) groups.set(b.g, [...(groups.get(b.g) ?? []), b]);
    expect(groups.size).toBeGreaterThan(20);
    for (const g of groups.values()) { const s = town.of(g[0])!; if (s.parts.length > 1) for (const b of g) expect(town.of(b)!.base).toBe(s.base); }
    expect(area(all[0].p)).not.toBe(0);
  });
});
