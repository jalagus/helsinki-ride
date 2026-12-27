// Every start ridden for a minute in road mode, on every finished map: on the right side, with the one-way streets, clear of tram rails and islands, and never braking at a stroke.
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { firstMinutes, habitsOf } from '../tools/habits';
import { game } from '../tools/riding';
import { Rider } from '../src/game/rider';
import { ROADS } from '../src/game/roads';
import { BUILT } from './maps';

const MAPS = process.env.MAPS ?? fileURLToPath(new URL('../public/map', import.meta.url));
describe.each(BUILT.map((a) => [a.id, a] as const))('riding in %s', (id, area) => {
  const g = game(id, MAPS), say = (h: { at: Record<string, string> }, k: string) => `${k} at ${h.at[k]}`;
  it('keeps to the right side of the road for the first minute from every start', () => {
    for (const h of firstMinutes(area, g)) {
      expect(h.metres > 200 || h.left, `${h.id}: only ${h.metres.toFixed(0)} m`).toBe(true); expect(h.turned, `${h.id} sets off another way than it says`).toBeLessThan(1.4);
      for (const [k, most] of [['against one-way', 0], ['on a rail', 6], ['on an island', 9], ['left of middle', 20]] as const) expect(h[k], `${h.id}: ${say(h, k)}`).toBeLessThanOrEqual(most);
      expect(h.braking, `${h.id}: ${say(h, 'braking')}`).toBeLessThan(4.2); expect(h.sideways, `${h.id}: ${say(h, 'sideways')}`).toBeLessThan(2);
    }
  });
  it('and wherever one is set down on a street and asks for turns', () => {
    let seed = 11; const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, watch = habitsOf(g), sum = { metres: 0, against: 0, rail: 0, island: 0, left: 0 };
    for (let n = 0; n < 12; n++) {
      let i: number; do i = Math.floor(random() * g.graph.edges.length); while (!ROADS.has(g.graph.edges[i].k) || g.graph.length[i] < 15 || Math.max(...g.graph.edges[i].p.flat().map(Math.abs)) > g.world.half - 200);
      const p = g.graph.pose({ edge: i, dir: 1 }, 5), r = new Rider(g.terrain, g.graph, g.obstacles); r.place(p.x, p.z, Math.atan2(p.dx, p.dz), (e) => ROADS.has(e.k)); r.speed = 5;
      const h = watch(r, 90, () => (random() < 0.002 ? (random() < 0.5 ? 'left' : 'right') : null)); sum.metres += h.metres; sum.against += h['against one-way']; sum.rail += h['on a rail']; sum.island += h['on an island']; sum.left += h['left of middle'];
      expect(h.braking, say(h, 'braking')).toBeLessThan(4.2);
    }
    expect(sum.against).toBe(0); for (const k of ['rail', 'island', 'left'] as const) expect(sum[k] / sum.metres, k).toBeLessThan(0.015);
  });
  it('and turns round on a one-way street where there is a way back beside it', () => {
    const { graph } = g, inside = g.world.half - 200, streets = graph.edges.flatMap((e, i) => { const p = graph.pose({ edge: i, dir: 1 }, graph.length[i] / 2); return ROADS.has(e.k) && e.o && !e.c && graph.length[i] >= 14 && Math.max(Math.abs(p.x), Math.abs(p.z)) < inside ? [{ e, p }] : []; }); let against = 0, tried = 0;
    for (const { e, p } of streets.filter((_, i) => i % 4 === 0)) {
      const r = new Rider(g.terrain, graph, g.obstacles), inner = r as unknown as { turning: unknown }; r.place(p.x, p.z, Math.atan2(p.dx, p.dz), (q) => q === e); r.speed = 6; r.turnBack(); let m = 0, turned = false; tried++;
      for (let k = 0, d = 0; k < 2100 && d < 40; k++) { r.update(1 / 30, { powerW: 130, steer: 0, brake: 0 }); if (inner.turning) turned = true; else if (turned) { d += r.speed / 30; if (r.route.against) m += r.speed / 30; } }
      expect(turned, `${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBe(true); if (m > 3) against++;
    }
    // Some ramps and streets at the edge of the map have nothing beside them for 150 m.
    expect(against).toBeLessThanOrEqual(tried * 0.12);
  });
});
