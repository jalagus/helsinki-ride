// Ways through houses: open to whoever rides through, shut beside them, and cut out of the walls that are drawn.
import { addBuilding, Mesher } from '../src/world/buildings';
import type { Building, Passage } from '../src/world/data';
import { byHand } from '../src/world/landmarks';
import { Obstacles } from '../src/world/obstacles';
import { ceilingOf } from '../src/world/passages';
import { STYLE } from '../src/world/styles';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

/** Does an upright face cross the line from a to b at height y? */
function blocked(m: Mesher, [ax, az]: number[], [bx, bz]: number[], y: number) {
  for (let i = 0; i < m.pos.length; i += 9) {
    if (Math.abs(m.nor[i + 1]) > 0.1) continue;
    const n = [m.nor[i], m.nor[i + 2]], u = (ax - m.pos[i]) * n[0] + (az - m.pos[i + 2]) * n[1], v = (bx - m.pos[i]) * n[0] + (bz - m.pos[i + 2]) * n[1]; if (u * v >= 0) continue;
    const k = u / (u - v), x = ax + (bx - ax) * k, z = az + (bz - az) * k, along = (q: number) => (m.pos[i + q] - x) * n[1] - (m.pos[i + q + 2] - z) * n[0], T = [0, 3, 6].map((q) => [along(q), m.pos[i + q + 1] - y]);
    const s = T.map(([p, h], q) => { const [e, g] = T[(q + 1) % 3]; return p * g - h * e; }); if (s.every((w) => w > 1e-6) || s.every((w) => w < -1e-6)) return true;
  }
  return false;
}

describe('a way through a house', () => {
  const b: Building = { p: [[0, 0], [30, 0], [30, 12], [0, 12]], h: 16, f: 5, u: 'home', r: 'gabled', y: 1930, m: 'plaster', t: [[14, 0, 17, 12, 3, 3]] }, flat = { ground: () => 0, surface: () => 0, doors: [], venues: [] } as unknown as Terrain, m = new Mesher(); m.fine = new Mesher(); addBuilding(m, b, flat, true);
  const o = new Obstacles({ buildings: [b], trees: [], lamps: [], stacks: [] }), out = { x: 0, z: 0 };

  it('lets a rider through along its middle, but not beside it', () => {
    for (let k = -0.2; k <= 1.2; k += 0.02) expect(o.push(14 + 3 * k, 12 * k, 0.5, out, 0), `${k}`).toBe(false);
    expect(o.indoors(8, 6)).toBe(true); expect(o.push(17.2, 6, 0.5, out, 0)).toBe(true); expect(o.push(14 + 1.45, 6 + 0.1, 0.5, out, 0)).toBe(false);
  });

  it('is open in both walls and closed above and beside', () => {
    expect(blocked(m, [13.5, -2], [17.5, 14], 1.5)).toBe(false); expect(blocked(m, [13.5, -2], [17.5, 14], 5)).toBe(true); expect(blocked(m, [8, -2], [8, 6], 1.5)).toBe(true);
    // From inside one sees its walls and a ceiling.
    expect(blocked(m, [15.5, 6], [5, 6], 1.5)).toBe(true); expect(blocked(m, [15.5, 6], [25, 6], 1.5)).toBe(true);
    let lid = false; for (let i = 0; i < m.pos.length; i += 3) if (m.style[i] === STYLE.plain && m.nor[i + 1] < -0.9 && Math.abs(m.pos[i + 1] - 3) < 0.01) lid = true; expect(lid).toBe(true);
  });

  it('leaves no window cut in half beside it', () => {
    // Bare wall round the opening: no pane of the lowest storey within a hand's breadth.
    for (let i = 0; i < m.pos.length; i += 3) if (m.style[i] === STYLE.home && m.pos[i + 1] < 2.9 && m.pos[i + 2] < 0.01) expect(Math.abs(m.pos[i] - 14) > 1.6).toBe(true);
  });
});

describe('a way that bends inside a house', () => {
  const b: Building = { p: [[0, 0], [30, 0], [30, 20], [0, 20]], h: 16, f: 5, u: 'home', r: 'flat', y: 1930, m: 'plaster', t: [[10, 0, 10, 9, 3, 3], [10, 9, 17, 20, 3, 3]] }, flat = { ground: () => 0, surface: () => 0, doors: [], venues: [] } as unknown as Terrain, m = new Mesher(); m.fine = new Mesher(); addBuilding(m, b, flat, true);
  const o = new Obstacles({ buildings: [b], trees: [], lamps: [], stacks: [] }), out = { x: 0, z: 0 };
  it('is open all along, and its walls meet in the corner', () => {
    for (const [ax, az, bx, bz] of b.t!) for (let k = 0; k <= 1; k += 0.02) expect(o.push(ax + (bx - ax) * k, az + (bz - az) * k, 0.5, out, 0), `${ax} ${k}`).toBe(false);
    expect(blocked(m, [10, -1], [10, 9], 1.5)).toBe(false); expect(blocked(m, [10, 9], [17.6, 21], 1.5)).toBe(false);
    // All round from the bend one looks at a wall, but for the two ways out.
    let open = 0; for (let a = 0; a < 360; a += 2) { const r = (a * Math.PI) / 180; if (!blocked(m, [10, 9], [10 + 40 * Math.sin(r), 9 + 40 * Math.cos(r)], 1.5)) open++; } expect(open).toBeGreaterThan(8); expect(open).toBeLessThan(24);
  });
});

describe.each(BUILT.map((a) => a.id))('ways through the houses of %s', (id) => {
  const data = mapOf(id), terrain = new Terrain(data), through = data.world.buildings.filter((b) => b.t);
  it('are only in houses whose model has the opening', () => { expect(through.filter((b) => byHand(b)).map((b) => b.n)).toEqual([]); });
  it('are open from end to end', () => {
    const shut: string[] = [], ground = (x: number, z: number) => terrain.ground(x, z);
    for (const b of through) {
      const o = new Obstacles({ buildings: [b], trees: [], lamps: [], stacks: [] }), out = { x: 0, z: 0 }, m = new Mesher(); m.fine = new Mesher(); addBuilding(m, b, terrain, true);
      const near = (x: number, z: number, u: number, v: number) => Math.hypot(x - u, z - v) < 0.02, starts = (t: Passage) => !b.t!.some((q) => near(q[2], q[3], t[0], t[1])), ends = (t: Passage) => !b.t!.some((q) => near(q[0], q[1], t[2], t[3]));
      for (const t of b.t!) {
        const [ax, az, bx, bz] = t, l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l, lid = ceilingOf(t, b.t!, ground, Infinity);
        for (let s = 0; s <= l; s += 0.4) if (o.push(ax + ux * s, az + uz * s, 0.5, out, ground(ax, az))) { shut.push(`${ax}, ${az}: stopped at ${s.toFixed(1)} of ${l.toFixed(1)} m`); break; }
        if (blocked(m, [ax - ux * (starts(t) ? 0.6 : 0), az - uz * (starts(t) ? 0.6 : 0)], [bx + ux * (ends(t) ? 0.6 : 0), bz + uz * (ends(t) ? 0.6 : 0)], lid - 0.3)) shut.push(`${ax}, ${az}: a wall is drawn across`);
      }
    }
    expect(shut).toEqual([]);
  });
});
