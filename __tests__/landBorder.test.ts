// A seam may lie on land. No area has one yet, so here the one between Kuusisaari and Munkkiniemi is laid along the west shore of Munkkiniemi, which both maps have.
import { expect, it } from 'vitest';
import { Rider } from '../src/game/rider';
import { RoadGraph } from '../src/game/roads';
import { Walker } from '../src/game/walker';
import { Brink } from '../src/world/brink';
import { type AreaId, carried } from '../src/world/crossings';
import { Obstacles } from '../src/world/obstacles';
import { covers, crossed, SEAMS, toWorld } from '../src/world/plane';
import { WATER } from '../src/world/surfaces';
import { Terrain } from '../src/world/terrain';
import { isBuilt, mapOf } from './maps';
import { waysOut } from './ways';

const seam = SEAMS.find((s) => s.left === 'munkkiniemi' && s.right === 'kuusisaari')!;
it.runIf(isBuilt('kuusisaari') && isBuilt('munkkiniemi'))('can be crossed on land, on every street and in the open', () => {
  const was = seam.line; seam.line = [[-250, -3900], [-250, -3200]];
  try {
    const ids: AreaId[] = ['kuusisaari', 'munkkiniemi'], [k, m] = ids.map((id) => { const map = mapOf(id), terrain = new Terrain(map); return { id, map, terrain, graph: new RoadGraph(map.world), obstacles: new Obstacles(map.world, [], terrain.bores, terrain.perch, terrain.rails()), brink: new Brink(id, terrain, map.world.edges), ways: waysOut(id, map.world) }; });
    expect(k.ways.filter((w) => w.to === 'munkkiniemi').length).toBeGreaterThan(1); expect(m.brink.gates.filter((g) => g.to === 'kuusisaari').length).toBeGreaterThan(100);
    const steps: string[] = [];
    for (const [from, to] of [[k, m], [m, k]] as const) {
      for (const g of from.brink.gates.filter((q) => q.to === to.id)) { const y = from.terrain.ground(...g.at), z = to.terrain.ground(...carried(from.id, to.id, ...g.at)); if (from.terrain.surface(...g.at) !== WATER && Math.abs(y - z) > 0.2) steps.push(`${from.id} ${g.at.map((v) => v.toFixed(0))}: ${y.toFixed(2)} ${z.toFixed(2)}`); }
      for (const w of from.ways.filter((q) => q.to === to.id && q.k !== 'steps' && ids.every((id) => covers(id, ...toWorld(from.id, ...q.at), 15)))) {
        const back = [w.at[0] - w.out[0] * 12, w.at[1] - w.out[1] * 12] as const, dir = Math.atan2(w.out[0], w.out[1]), r = new Rider(from.terrain, from.graph, from.obstacles); r.place(...back, dir, () => true); for (let i = 0; i < 60 * 20 && !crossed(from.id, r.x, r.z); i++) r.update(1 / 60, { powerW: 150, steer: 0, brake: 0 });
        expect(crossed(from.id, r.x, r.z), `${from.id} ${w.k} ${w.at}`).toBe(to.id);
        // On the other side the same road is there, and the ride goes on along it.
        const [x, z] = carried(from.id, to.id, r.x, r.z), on = new Rider(to.terrain, to.graph, to.obstacles); on.place(x, z, r.heading); expect(Math.hypot(on.x - x, on.z - z), `${from.id} ${w.k} ${w.at}`).toBeLessThan(4); expect(Math.abs(on.y - r.y)).toBeLessThan(0.2); expect(crossed(to.id, on.x, on.z)).toBeNull();
      }
    }
    expect(steps.length, steps.slice(0, 20).join('; ')).toBeLessThan(20);
    // On foot, away from any road.
    const g = m.brink.gates.filter((q) => q.to === 'kuusisaari' && m.terrain.deck(...q.at) == null); let over = 0;
    for (let i = 0; i < g.length; i += 15) { const w = new Walker(m.terrain, m.obstacles, m.map.world.piers), s = [g[i].at[0] - g[i].out[0] * 8, g[i].at[1] - g[i].out[1] * 8] as const; w.place(s[0], s[1], m.terrain.ground(...s), Math.atan2(...(g[i].out as [number, number]))); for (let k2 = 0; k2 < 60 * 15 && !crossed('munkkiniemi', w.x, w.z); k2++) w.update(1 / 60, { ahead: 1, side: 0, run: false, turn: 0, tilt: 0 }); if (crossed('munkkiniemi', w.x, w.z)) over++; }
    expect(over).toBeGreaterThan(3);
  } finally { seam.line = was; }
}, 60_000);
