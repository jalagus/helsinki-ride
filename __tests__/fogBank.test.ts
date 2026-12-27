// The bank of fog where two areas meet, while the far side is not there yet: nobody gets past the end of the map, and nobody sees being set back.
import { expect, it } from 'vitest';
import { FogBank } from '../src/game/fogBank';
import { AREA_IDS, CROSSINGS } from '../src/world/crossings';
import { HALF } from '../src/world/plane';

const all = AREA_IDS.flatMap((id) => CROSSINGS[id].map((c) => [id, c.to, c] as const));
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
