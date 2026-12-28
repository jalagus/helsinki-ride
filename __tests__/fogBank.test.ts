// The bank of fog where two areas meet, while the far side is not there yet: nobody gets past the end of the map, and nobody sees being set back.
import { expect, it } from 'vitest';
import { FogBank } from '../src/game/fogBank';
import { Brink } from '../src/world/brink';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';
import type { AreaId } from '../src/world/crossings';
import { crossed, HALF, PAST, SEAMS, toWorld } from '../src/world/plane';

const brinkOf = (id: AreaId) => { const map = mapOf(id); return new Brink(id, new Terrain(map), map.world.edges); };
const all = BUILT.flatMap(({ id }) => { const { gates } = brinkOf(id); return [...new Set(gates.map((g) => g.to))].map((to) => { const own = gates.filter((g) => g.to === to); return [id, to, own[own.length >> 1]] as const; }); });
it('knows which way leads out', () => { for (const { id } of BUILT) for (const g of brinkOf(id).gates.filter(({ at }) => { const [x, z] = toWorld(id, ...at); return !SEAMS.some((s) => s.line.some(([u, v]) => Math.hypot(u - x, v - z) < 12)); })) for (const s of [1, -1]) expect(crossed(id, g.at[0] + g.out[0] * s * (PAST + 0.5), g.at[1] + g.out[1] * s * (PAST + 0.5)) === g.to, `${id} to ${g.to} at ${g.at}`).toBe(s === 1); });
it.each(all)('keeps everyone on the map from %s to %s', (id, _, c) => {
  for (const speed of [1.4, 6, 14, 20]) {
    const bank = new FogBank(), [u, v] = c.out, p = { x: c.at[0] - u * 120, y: 3, z: c.at[1] - v * 120, heading: Math.atan2(u, v), speed }; let backs = 0;
    for (let t = 0; t < 240; t += 1 / 30) {
      p.x += (u * speed) / 30; p.z += (v * speed) / 30; const to = bank.update(1 / 30, p, c), past = (p.x - c.at[0]) * u + (p.z - c.at[1]) * v;
      expect(past).toBeLessThan(6); expect(Math.max(Math.abs(p.x), Math.abs(p.z))).toBeLessThan(HALF[id]);
      if (to) { backs++; expect(bank.wisp).toBe(1); expect(bank.thick).toBe(1); expect(Math.hypot(to.x - p.x, to.z - p.z)).toBeGreaterThan(50); Object.assign(p, to); }
      if (past > -8) expect(bank.thick).toBeGreaterThan(speed > 15 ? 0.6 : 0.8);
    }
    expect(backs).toBeGreaterThan(0);
    // The far side is there: it clears by itself.
    for (let t = 0; t < 5; t += 1 / 30) expect(bank.update(1 / 30, p, null)).toBeNull(); expect(bank.there).toBe(false);
  }
});
it('is not met by those who ride along the shore or away from the bridge', () => {
  const c = all[0][2], [u, v] = c.out, bank = new FogBank();
  for (let d = 0; d < 60; d += 0.3) { bank.update(1 / 30, { x: c.at[0] - u * (5 + d), y: 0, z: c.at[1] - v * (5 + d), heading: Math.atan2(-u, -v), speed: 9 }, c); expect(bank.wisp).toBe(0); expect(bank.thick).toBe(0); }
});
