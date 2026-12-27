/* eslint-disable @typescript-eslint/no-explicit-any -- it looks into what the rider keeps to themselves */
// How a rider in road mode keeps to the road: the right side, one-way streets, tram rails, raised islands, and how gently they slow down. Used by riding.ts and by the tests.
import type { Area } from '../src/areas';
import { Rider } from '../src/game/rider';
import { ROADS } from '../src/game/roads';
import { crossed } from '../src/world/crossings';
import type { game } from './riding';

/** Metres ridden in a way that nobody should, by kind, and where the most of each was. `braking` and `sideways` are the worst seen, in m/s2 and m/s. */
export interface Habits { /** Rode out into the next area. */ left?: boolean; metres: number; 'against one-way': number; 'on a rail': number; 'on an island': number; 'left of middle': number; braking: number; sideways: number; at: Record<string, string> }
const FEW = 0.29; // metres from a rail that a wheel may not come nearer to while riding along it

export function habitsOf({ id, terrain: t, world, graph }: Pick<ReturnType<typeof game>, 'id' | 'terrain' | 'world' | 'graph'>) {
  const key = (x: number, z: number) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`, cells = new Map<string, number[][]>(), road = (x: number, z: number) => { const c = t.surface(x, z); return c === 1 || c === 16; };
  for (const { p } of world.rails ?? []) for (let i = 1; i < p.length; i++) { const [ax, az] = p[i - 1], l = Math.hypot(p[i][0] - ax, p[i][1] - az) || 1, dx = (p[i][0] - ax) / l, dz = (p[i][1] - az) / l; for (let s = 0; s < l; s++) { const x = ax + dx * s, z = az + dz * s, k = key(x, z); (cells.get(k) ?? cells.set(k, []).get(k)!).push([x, z, dx, dz]); } }
  /** Metres to the nearest rail that runs within 20 degrees of the heading. */
  const rail = (x: number, z: number, h: number) => { let d = Infinity; for (const i of [-8, 0, 8]) for (const j of [-8, 0, 8]) for (const p of cells.get(key(x + i, z + j)) ?? []) { const u = x - p[0], v = z - p[1]; if (Math.abs(u * p[2] + v * p[3]) > 1 || Math.abs(p[2] * Math.sin(h) + p[3] * Math.cos(h)) < 0.94) continue; const l = u * p[3] - v * p[2]; d = Math.min(d, Math.abs(l - 0.5), Math.abs(l + 0.5)); } return d; };
  /** Raised, with carriageway on both sides of it. */
  const island = (x: number, z: number, h: number) => { if (road(x, z) || t.surface(x, z) >= 128 || t.deck(x, z) != null) return false; const s = Math.sin(h), c = Math.cos(h), beside = (g: number) => { for (let w = 0.6; w < 6; w += 0.4) if (road(x + c * g * w, z - s * g * w) && road(x + c * g * (w + 1), z - s * g * (w + 1))) return true; return false; }; return beside(1) && beside(-1); };
  return (rider: Rider, seconds: number, ask?: () => 'left' | 'right' | null): Habits => {
    const r = rider as any, dt = 1 / 30, speeds = [r.speed], out: Habits = { metres: 0, 'against one-way': 0, 'on a rail': 0, 'on an island': 0, 'left of middle': 0, braking: 0, sideways: 0, at: {} };
    const add = (k: 'against one-way' | 'on a rail' | 'on an island' | 'left of middle', by: number) => { out[k] += by; out.at[k] ??= `${r.x.toFixed(1)}, ${r.z.toFixed(1)}`; }, worst = (k: 'braking' | 'sideways', v: number) => { if (v > out[k]) { out[k] = v; out.at[k] = `${r.x.toFixed(1)}, ${r.z.toFixed(1)}`; } };
    for (let i = 0; i < seconds / dt; i++) {
      const q = ask?.(); if (q) r.route.ask(q); const { x, z } = r; r.update(dt, { powerW: 200, steer: 0, brake: 0 }); if (crossed(id, r.x, r.z)) { out.left = true; break; } const s = Math.hypot(r.x - x, r.z - z); out.metres += s;
      speeds.push(r.speed); if (speeds.length > 7) worst('braking', (speeds.shift() - r.speed) / (6 * dt));
      const e = r.route.edge, { leg, s: at } = r.route.at(0); if (r.turning || i < 20) continue;
      worst('sideways', Math.abs((r.x - x) * Math.cos(r.heading) - (r.z - z) * Math.sin(r.heading)) / dt);
      if (!ROADS.has(e.k)) continue; const c = graph.pose(leg, at);
      if (graph.against(leg)) add('against one-way', s); if (!e.o && (r.z - c.z) * c.dx - (r.x - c.x) * c.dz < -0.3 && [0.3, 0.8, 1.3].every((o) => road(c.x - c.dz * o, c.z + c.dx * o))) add('left of middle', s); // not where kerbs take up the right side
      if (rail(r.x, r.z, r.heading) < FEW) add('on a rail', s); if (!e.t && island(r.x, r.z, r.heading)) add('on an island', s);
    }
    return out;
  };
}

/** The first minute from every start of an area, set off as the game does it. */
export function firstMinutes(area: Area, g: ReturnType<typeof game>) {
  const watch = habitsOf(g); return area.starts.map((s) => {
    const r = new Rider(g.terrain, g.graph, g.obstacles), way = Math.PI - (s.heading * Math.PI) / 180; r.place(s.x, s.z, way, s.path ? () => true : (e) => !['service', 'path', 'footway', 'track'].includes(e.k));
    const turned = Math.abs(Math.atan2(Math.sin(r.heading - way), Math.cos(r.heading - way))); r.speed = Math.min(6.5, r.calm); return { id: s.id, turned, ...watch(r, 60) };
  });
}
