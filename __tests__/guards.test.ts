// Nobody can drive or walk off paving that a wall holds up: a rail, a fence, a hedge or the wall's own top stands along the edge.
import { areaBy } from '../src/areas';
import { platformLines } from '../src/world/platforms';
import { Terrain } from '../src/world/terrain';
import { SURFACES } from '../src/world/surfaces';
import { BUILT, isNew, mapOf } from './maps';

type P2 = [number, number];
const PAVED = new Set((['road', 'path', 'cobble', 'paver', 'yardAsphalt'] as const).map((n) => SURFACES.indexOf(n)));
/** How far a wall that no rail tops stands above the paving behind it, as `masonry` in props.ts builds it. */
const parapet = (h = 0.7) => Math.min(h, 0.35 + 0.35 * h);

describe.each(BUILT.map((a) => a.id))('edges of %s', (id) => {
  it.runIf(isNew(id))('have something to hold on to above a drop', () => {
    const map = mapOf(id), { world } = map, terrain = new Terrain(map), open: string[] = []; let bare = 0;
    const seg = (l: P2[]) => l.slice(1).map((q, i) => [l[i], q] as const), off = (x: number, z: number, [a, b]: readonly [P2, P2]) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
    const holds = world.barriers.filter((b) => b.k !== 'wall' && b.k !== 'gate' || b.k === 'wall' && parapet(b.h) > 0.85).flatMap((b) => seg(b.p));
    // Places modelled by hand bring their own rails and walls.
    const { hand } = areaBy(id); holds.push(...[...(hand.lines ?? []), ...(hand.rails?.(terrain) ?? []), ...(world.block ?? []), ...platformLines(world)].flatMap(seg));
    for (const line of [...world.barriers.filter((b) => b.k === 'wall').map((b) => b.p), ...(world.drops ?? [])]) {
      let run = 0, from: P2 = line[0];
      for (const [a, b] of seg(line)) {
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; if (l < 0.3) continue;
        for (let s = 0.25; s < l; s += 0.5) {
          const x = a[0] + ((b[0] - a[0]) * s) / l, z = a[1] + ((b[1] - a[1]) * s) / l, side = terrain.ground(x + nx * 1.3, z + nz * 1.3) > terrain.ground(x - nx * 1.3, z - nz * 1.3) ? 1 : -1;
          const drop = terrain.ground(x + nx * 0.7 * side, z + nz * 0.7 * side) - terrain.ground(x - nx * 0.7 * side, z - nz * 0.7 * side), hard = [0.8, 1.6].every((o) => PAVED.has(terrain.surface(x + nx * o * side, z + nz * o * side))) && terrain.surface(x - nx * 0.9 * side, z - nz * 0.9 * side) < 128; // not where a house stands right below
          if (hard && drop > 1 && !holds.some((h) => off(x, z, h) < 1.2)) { if (!run) from = [x, z]; run += 0.5; } else { if (run >= 2) { bare += run; open.push(`${from.map((v) => v.toFixed(0))} ${run} m`); } run = 0; }
        }
      }
      if (run >= 2) { bare += run; open.push(`${from.map((v) => v.toFixed(0))} ${run} m`); }
    }
    expect(bare, open.join('; ')).toBeLessThan(10);
  }, 240_000);
});
