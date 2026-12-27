// The sea between two areas: it must be the same whichever of them the player is in.
import { expect, it } from 'vitest';
import { OFFSET, type AreaId } from '../src/world/crossings';
import { SEAMS } from '../src/world/plane';
import { WATER } from '../src/world/surfaces';
import { nearer, shelter, shoreIn, type Shelter } from '../src/world/waves';
import { mapOf } from './maps';

const known = new Map<AreaId, Shelter>();
const of = (id: AreaId) => { if (!known.has(id)) { const m = mapOf(id); known.set(id, shelter(m.surface, m.world.half, WATER)); } return known.get(id)!; };

it.each(SEAMS.map((s) => [s.left, s.right, s.line] as const))('is one sea between %s and %s', (left, right, line) => {
  const at = (id: AreaId, x: number, z: number) => shoreIn(of(id), x + OFFSET[id][0], z + OFFSET[id][1]); let jump = 0;
  for (let i = 1; i < line.length; i++) for (let t = 0; t <= 1; t += 0.02) for (const off of [-300, -40, 0, 40, 300]) {
    const x = line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t + off, z = line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t + off, a = at(left, x, z), b = at(right, x, z), ab = nearer(a, b), ba = nearer(b, a), on = nearer(at(left, x + 2, z), at(right, x + 2, z));
    for (const k of [0, 1] as const) expect(ab[k]).toBeCloseTo(ba[k], 6);
    expect(ab[0]).toBeLessThanOrEqual(Math.max(a[0], b[0]) + 1e-6); expect(ab.every(Number.isFinite)).toBe(true); jump = Math.max(jump, Math.abs(on[0] - ab[0]));
  }
  expect(jump).toBeLessThan(12);
});
