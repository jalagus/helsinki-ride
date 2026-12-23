// The shopping centre stands on two levels; this checks the real map files and the model against each other.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Walker } from '../src/game/walker';
import { Mesher } from '../src/world/buildings';
import { parseMap } from '../src/world/data';
import { landmark } from '../src/world/landmarks';
import { Obstacles } from '../src/world/obstacles';
import { Terrain } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(new URL(`../public/map/${f}`, import.meta.url))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz'));
const terrain = new Terrain(map), obstacles = new Obstacles(map.world);

/** Walk straight from one point towards another. */
function walk(from: [number, number], to: [number, number], seconds = 20) {
  const w = new Walker(terrain, obstacles, map.world.piers);
  w.place(from[0], from[1], terrain.ground(...from), Math.atan2(to[0] - from[0], to[1] - from[1]));
  let step = 0;
  for (let t = 0; t < seconds && Math.hypot(w.x - to[0], w.z - to[1]) > 0.4; t += 0.05) { const y = w.y; w.update(0.05, { ahead: 1, side: 0, run: false, turn: 0, tilt: 0 }); step = Math.max(step, Math.abs(w.y - y)); }
  return { left: Math.hypot(w.x - to[0], w.z - to[1]), y: w.y, step };
}

describe('Lauttis', () => {
  it('has the square four metres above the metro street', () => {
    expect(terrain.ground(62, -312)).toBeGreaterThan(8.4);
    for (const [x, z] of [[49, -290], [50, -305], [80, -257], [128, -280]]) { expect(terrain.ground(x, z)).toBeGreaterThan(3.8); expect(terrain.ground(x, z)).toBeLessThan(5.6); }
    // The wall is a sheer drop, not a slope.
    expect(terrain.ground(54.6, -311) - terrain.ground(52.6, -311)).toBeGreaterThan(2.5);
  });

  it('has no step where the two levels run into each other', () => {
    const far = (x: number, z: number) => (map.world.block ?? []).every((l) => l.every((p, i) => { if (!i) return true; const [ax, az] = l[i - 1], ux = p[0] - ax, uz = p[1] - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(x - ax - ux * t, z - az - uz * t) > 1; }));
    const gaps: string[] = [];
    for (const o of map.world.upper!.o) o.forEach(([ax, az], i) => { const [bx, bz] = o[(i + 1) % o.length], n = Math.ceil(Math.hypot(bx - ax, bz - az)); for (let k = 0; k < n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, d = Math.abs(terrain.side(x, z, 1) - terrain.side(x, z, 0)); if (d > 0.3 && far(x, z) && !obstacles.indoors(x, z) && !map.world.stairs!.some((s) => Math.hypot(s.b[0] - x, s.b[1] - z) < s.w / 2 + 0.6)) gaps.push(`${x.toFixed(1)}, ${z.toFixed(1)}: ${d.toFixed(2)}`); } });
    expect(gaps).toEqual([]);
  });

  it('can be climbed by its stairs, and only by them', () => {
    for (const { a, b } of map.world.stairs!) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
      const up = walk([a[0] - ux * 1.2, a[1] - uz * 1.2], [b[0] + ux, b[1] + uz], 30);
      expect(up.left).toBeLessThan(0.6); expect(up.y).toBeCloseTo(b[2], 0); expect(up.step).toBeLessThan(0.45);
    }
    expect(walk([50, -310], [60, -311]).y).toBeLessThan(6.5);
    expect(walk([60, -311], [50, -310]).y).toBeGreaterThan(8);
  });

  it('is drawn without broken triangles, to its full height, with its metro sign outdoors', () => {
    const m = new Mesher();
    for (const b of map.world.buildings) if (b.n?.startsWith('Lauttis')) landmark(m, b, terrain);
    let top = 0, flat = 0, red = 0, hidden = 0;
    for (let i = 0; i < m.pos.length; i += 3) {
      top = Math.max(top, m.pos[i + 1]);
      if (!(Math.abs(Math.hypot(m.nor[i], m.nor[i + 1], m.nor[i + 2]) - 1) < 0.01) || !Number.isFinite(m.pos[i] + m.pos[i + 1] + m.pos[i + 2])) flat++;
      if (m.col[i] > 150 && m.col[i + 1] < 10 && m.pos[i + 1] < 11) { red++; if (obstacles.indoors(m.pos[i], m.pos[i + 2])) hidden++; }
    }
    expect(m.wall.every(Number.isFinite)).toBe(true);
    expect(flat).toBe(0);
    expect(top).toBeGreaterThan(33);
    expect(red).toBeGreaterThan(20);
    expect(hidden).toBeLessThan(red / 3);
  });
});
