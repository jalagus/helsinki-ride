/* eslint-disable @typescript-eslint/no-explicit-any -- it looks into what the rider keeps to themselves */
// Rides every junction of a finished map with the real rider, out of every way, asking for nothing, left and right, early and late, and judges only the line that the bike left behind. Started by turns.mjs.
// `junctions.ts` works out the same turns from the graph and is quick; this one is slow and knows nothing of how the graph decides, so that a rule cannot hide its own mistakes.
import { realAt } from './junctions';
import type { AreaId } from '../src/areas';
import { Rider } from '../src/game/rider';
import type { Leg } from '../src/game/roads';
import { about, swing } from '../src/game/swing';
import { beyond, game, share } from './riding';

const KMH = 25, BEFORE = 40, AFTER = 30, DT = 1 / 30; // speed, and the metres ridden before and after each junction
/** One pass: where, what was asked and shown, how far it swung one way and back and turned about, and what happened on the way. `rare`: more than one turn on the way there that nobody makes without asking. */
export interface Pass { x: number; z: number; ask: 'left' | 'right' | null; late: boolean; sway: number; about: number; at: [number, number]; rate: number; solid: number; against: number; sign: string | null; here: string; back: boolean; rare: boolean; legs: number[]; /** Looked at from above and found to be like that (`REAL`). */ known: boolean; /** The line ridden, if only some places were asked for. */ line?: number[][] }

export function passes(id: AreaId | 'world', maps: string, shard = 0, of = 1, third = 1, places?: number[][]): Pass[] {
  const { terrain, obstacles, graph, world } = game(id, maps), G = graph as any, excused = realAt(id), near = G.near as Leg[][], out: Pass[] = [], seen = new Set<string>(), shove = { x: 0, z: 0 };
  const other = (l: Leg): Leg => ({ edge: l.edge, dir: l.dir === 1 ? -1 : 1 }), from = (l: Leg) => (l.dir === 1 ? graph.edges[l.edge].a : graph.edges[l.edge].b), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  /** The straightest way to come to a leg. */
  const lead = (l: Leg) => { const c = [l]; let d = graph.length[l.edge]; while (d < BEFORE && c.length < 12) { const p = near[from(c[0])].filter((q) => q.edge !== c[0].edge).map(other).filter((q) => !graph.against(q)).sort((a, b) => Math.abs(graph.angle(a, c[0])) - Math.abs(graph.angle(b, c[0])))[0]; if (!p || Math.abs(graph.angle(p, c[0])) > 100) break; c.unshift(p); d += graph.length[p.edge]; } return c; };
  const ride = (l: Leg, ask: 'left' | 'right' | null, late: boolean) => {
    const legs = lead(l), total = legs.reduce((q, k) => q + graph.length[k.edge], 0), begin = Math.max(0, total - BEFORE); let i0 = 0, s = begin; while (s > graph.length[legs[i0].edge]) s -= graph.length[legs[i0++].edge];
    const r = new Rider(terrain, graph, obstacles) as any, p = graph.pose(legs[i0], s); r.place(p.x, p.z, Math.atan2(p.dx, p.dz), (e: unknown) => e === graph.edges[legs[i0].edge]);
    const route = r.route; Object.assign(route, { legs: legs.map((k) => ({ ...k })), index: i0, s, pendingAt: -1 }); route.plan(); r.offNow = r.usual = r.side(); r.speed = KMH / 3.6; { const q = route.sample(0, () => r.offNow, 56); r.x = q.x; r.z = q.z; r.heading = Math.atan2(q.dx, q.dz); r.y = r.level(q); }
    const xs: number[] = [], zs: number[] = [], h: number[] = [], at: number[] = [], path: number[] = []; let left = total - begin, asked = !ask, sign: string | null = null, turned = r.heading, was = r.heading, d = 0, done = -1, solid = 0, against = 0, back = false;
    for (let k = 0; k < 1500 && d < 260; k++) {
      if (!asked && left < (late ? 8 : 38)) { const o = route.offer(ask); sign = o && `${o.to}|${o.towards ?? ''}`; route.ask(ask); asked = true; }
      const { x, z } = r; r.update(DT, { powerW: r.speed < KMH / 3.6 ? 420 : 0, steer: 0, brake: r.speed > KMH / 3.6 + 0.3 ? 0.3 : 0 }); back ||= !!r.turning;
      const step = Math.hypot(r.x - x, r.z - z); d += step; left -= r.speed * DT; turned += wrap(r.heading - was); was = r.heading; xs.push(r.x); zs.push(r.z); h.push((turned * 180) / Math.PI); at.push(d);
      const leg = route.legs[route.index] as Leg, code = leg.edge * leg.dir + (leg.dir < 0 ? -0.5 : 0); if (path[path.length - 1] !== code) path.push(code); if (graph.against(leg)) against += step;
      if (obstacles.push(r.x, r.z, 0.22, shove, r.y, terrain.onDeck(r.x, r.z, r.y))) solid = Math.max(solid, Math.hypot(shove.x, shove.z));
      if (left <= 0 && !(ask && route.turn)) { if (done < 0) done = d; if (d - done > AFTER) break; } if (back && !r.turning && left < -6) break;
    }
    const key = `${path.join()}|${back}`; if (seen.has(key)) return; seen.add(key);
    const way = path.map((c): Leg => ({ edge: Math.floor(Math.abs(c)), dir: c < 0 ? -1 : 1 })); let odd = 0; for (let i = 1; i < way.length; i++) { const c = graph.choose(way[i - 1], null, undefined, way.slice(Math.max(0, i - 9), i - 1)).leg; if (c.edge !== way[i].edge) odd++; }
    const w = swing(h, at), a = about(h, at), i = w.least >= 70 ? w.at[1] : a.at, [nx, nz] = world.nodes[graph.end(l)]; if (beyond(id, nx, nz)) return; let rate = 0; for (let k = 8; k < h.length; k++) rate = Math.max(rate, Math.abs(h[k] - h[k - 7]) / (7 * DT));
    out.push({ x: nx, z: nz, ask, late, sway: w.least, about: a.most, at: [xs[i], zs[i]], rate, solid, against, sign, here: graph.edges[l.edge].n ?? '', back, rare: odd > (ask ? 1 : 0), legs: path, known: excused.some(([x, z, r]) => Math.hypot(x - xs[i], z - zs[i]) < r), line: places && xs.map((x, k) => [+x.toFixed(2), +zs[k].toFixed(2)]) });
  };
  const mine = id === 'world' ? share(id, graph.edges.map((e) => e.p[e.p.length >> 1]), shard, of).filter((i) => i % third === 0) : graph.edges.map((_, i) => i).filter((i) => Math.floor(i / third) % of === shard && i % third === 0);
  mine.forEach((i) => { for (const dir of [1, -1] as const) { const l = { edge: i, dir }, n = near[graph.end(l)].length; if (graph.against(l) || n < 2 || (places && !places.some(([x, z]) => Math.hypot(x - world.nodes[graph.end(l)][0], z - world.nodes[graph.end(l)][1]) < 25))) continue; ride(l, null, false); if (n > 2) for (const q of ['left', 'right'] as const) { ride(l, q, false); ride(l, q, true); } } });
  return out;
}
