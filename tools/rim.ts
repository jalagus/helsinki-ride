// Where a map stops in the middle of land. Its shoreline then runs dead straight along that side, which must never be seen as a coast.
import type { World } from '../src/world/data';

/** Metres of straight shore along a side that show it is a cut and not a cape. */
const STRAIGHT = 100, NEAR = 0.6;
export interface Rim { x0: number; x1: number; z0: number; z1: number }

/** The lines at which the map ends: the sides of its square, or nearer where the data stops before that. */
export function rimOf(world: Pick<World, 'shore' | 'half'>): Rim {
  const { half, shore } = world, rim = { x0: -half, x1: half, z0: -half, z1: half };
  for (const [side, axis, sign] of [['x0', 0, -1], ['x1', 0, 1], ['z0', 1, -1], ['z1', 1, 1]] as const) {
    let end = -Infinity, run = 0;
    for (const r of shore) for (const p of r) end = Math.max(end, p[axis] * sign);
    for (const r of shore) r.forEach((p, i) => { const q = r[(i + 1) % r.length]; if (p[axis] * sign > end - NEAR && q[axis] * sign > end - NEAR) run += Math.abs(p[1 - axis] - q[1 - axis]); });
    if (run > STRAIGHT) rim[side] = end * sign;
  }
  return rim;
}
