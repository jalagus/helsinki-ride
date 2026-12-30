/* eslint-disable @typescript-eslint/no-explicit-any -- it looks into what the rider and the graph keep to themselves */
// Rides every way of a finished map both ways, out of every way from which a player can get there, sets the rider down on every way at a bridge, and walks every flight of steps up and down. Started by ride.mjs.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { areaBy, type AreaId } from '../src/areas';
import { lanesOf } from '../src/game/lane';
import { Rider } from '../src/game/rider';
import { RoadGraph } from '../src/game/roads';
import { Walker } from '../src/game/walker';
import { scatterBoulders } from '../src/world/boulders';
import { carLines } from '../src/world/cars';
import { fromWorld, ownerAt, toWorld } from '../src/world/plane';
import { Blocks, type Everywhere, type Place, readBlock } from '../src/world/blocks';
import { parseMap, type Stairs, type World } from '../src/world/data';
import { obstaclesOf } from '../src/world/standing';
import { platformLines, platformPosts } from '../src/world/platforms';
import { rackLines } from '../src/world/racks';
import { Obstacles, Walls } from '../src/world/obstacles';
import { Props } from '../src/world/props';
import { isHook, type Square, strayKerbs, turnings } from './junctions';
import { railLines } from '../src/world/steps';
import { Terrain } from '../src/world/terrain';

// Signs and labels are painted on canvases: here nobody looks at them.
const ctx: any = new Proxy({}, { get: (t: any, k) => k in t ? t[k] : k === 'measureText' ? () => ({ width: 200 }) : k === 'createImageData' || k === 'getImageData' ? (a: number, b: number, c?: number, d?: number) => ({ data: new Uint8ClampedArray(4 * (c ?? a) * (d ?? b)) }) : /Gradient/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {}, set: (t, k, v) => { t[k] = v; return true; } });
(globalThis as any).document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ctx }), createElementNS: () => ({ style: {} }) };

/** The one world, with all its blocks here at once. */
export function whole(folder: string) {
  const read = (f: string) => { const b = gunzipSync(readFileSync(`${folder}/${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const head = JSON.parse(new TextDecoder().decode(read('world.json.gz'))) as Everywhere, blocks = new Blocks(head), walls = new Walls(), all = [...blocks.all()];
  for (const p of all) blocks.add(p, readBlock(read(`blocks/${p.sheet.head.area}_${p.key}.bin.gz`)));
  for (const p of all) blocks.plot(p);
  for (const p of all) walls.add(`${p.sheet.head.area}_${p.key}`, obstaclesOf(blocks.worldOf(p), p.sheet.blocks.get(p.key)!.things, blocks.of(p), areaBy(p.sheet.head.area).hand), ...p.sheet.head.at);
  const at = (p: Place, [x, z]: readonly number[]): [number, number] => [x + p.sheet.head.at[0], z + p.sheet.head.at[1]], bridges = head.sheets.flatMap((s) => s.bridges),
    trees = all.flatMap((p) => (p.sheet.blocks.get(p.key)!.things.trees ?? []).map((t) => [...at(p, t as unknown as number[]), ...t.slice(2)] as unknown as World['trees'][number])),
    roofs = all.flatMap((p) => (p.sheet.blocks.get(p.key)!.things.roofs ?? []).map((r) => ({ ...r, p: r.p.map((q) => at(p, q)), s: r.s.map((q) => at(p, q)) }))), piers = all.flatMap((p) => (p.sheet.blocks.get(p.key)!.things.piers ?? []).map((o) => o.map(([x, z]): [number, number] => [x + p.sheet.head.at[0], z + p.sheet.head.at[1]])));
  // All flights of steps, each from the block it stands on.
  const steps = (pick: (t: Terrain) => readonly Stairs[]) => all.flatMap((p) => { const t = blocks.of(p), [dx, dz] = p.sheet.head.at; return pick(t).filter(({ a, b }) => t.holds((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)).map((f) => ({ ...f, a: [f.a[0] + dx, f.a[1] + dz, f.a[2]], b: [f.b[0] + dx, f.b[1] + dz, f.b[2]] }) as Stairs); });
  const terrain = Object.assign(Object.create(blocks.ground) as Terrain, { laid: steps((t) => t.laid), flights: steps((t) => t.flights) });
  return { id: 'world' as const, terrain, obstacles: walls as Obstacles, graph: new RoadGraph(head), world: { ...head, half: Infinity, bridges, piers, trees, roofs } as unknown as World };
}
/** Whether the world takes this place from another sheet than the one that is ridden. */
export const beyond = (id: AreaId | 'world', x: number, z: number) => id !== 'world' && ownerAt(...toWorld(id, x, z)) !== id;

/** The world as `Game.build` sets it up: one sheet of it, or with `world` all of it from the folder of its blocks. */
export function game(id: AreaId | 'world', maps: string) {
  if (id === 'world') return whole(maps);
  const area = areaBy(id), hand = area.hand, read = (f: string) => { const b = gunzipSync(readFileSync(`${maps}/${area.path}${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const data = parseMap(read('world.json.gz'), read('ground.bin.gz')); data.world.area = id;
  const terrain = new Terrain(data), stones = scatterBoulders(data.world, terrain);
  const obstacles = new Obstacles({ ...data.world, block: [...(data.world.block ?? []), ...(hand.lines ?? []), ...(hand.rails?.(terrain) ?? []), ...railLines(terrain.laid), ...platformLines(data.world), ...rackLines(data.world), ...carLines(data.world)] }, [...stones, ...platformPosts(data.world), ...(hand.solid ?? [])], terrain.bores, terrain.perch, terrain.rails(), [...terrain.laid, ...terrain.flights]);
  const graph = new RoadGraph(data.world); new Props(data.world, terrain, new THREE.Texture(), new THREE.MeshStandardMaterial(), hand);
  return { id, terrain, obstacles, graph, world: data.world };
}

export function rideAll(id: AreaId | 'world', maps: string, shard = 0, of = 1) {
const { terrain: t, obstacles: o, graph, world } = game(id, maps), G = graph as any;
interface Hit { k: string; x: number; z: number; v: number; e: number; dir: number; n: string; far: number }
const best = new Map<string, Hit & { times: number }>();
let bendy = 0; const hit = (k: string, x: number, z: number, v: number, e: number, dir: number) => { if (beyond(id, x, z)) return; if (bendy > 140) k += ' (hairpin)';
  const key = `${k}|${Math.round(x / 6)},${Math.round(z / 6)}`, was = best.get(key), E = graph.edges[e];
  if (!was || Math.abs(v) > Math.abs(was.v)) best.set(key, { k, x: +x.toFixed(1), z: +z.toFixed(1), v: +v.toFixed(2), e, dir, n: `${E.k}:${E.n ?? ''}${E.d != null ? ' deck' + E.d : ''}${E.t ? ' tunnel' : ''}`, far: 0, times: (was?.times ?? 0) + 1 }); else was.times++;
};
const out = { x: 0, z: 0 }; let km = 0, steps = 0; const slopes: number[] = [];
function ride(legs: { edge: number; dir: 1 | -1 }[], s0: number, upto: number) {
  const r = new Rider(t, graph, o), first = legs[0], e0 = graph.edges[first.edge], p = graph.pose(first, s0);
  r.place(p.x, p.z, Math.atan2(p.dx, p.dz), (e) => e === e0);
  const rt = r.route as any; rt.legs = legs.map((l) => ({ ...l })); rt.index = 0; rt.s = s0; rt.pendingAt = -1; rt.asked = 0; rt.soft = []; rt.gone = 0; rt.checked = -s0; rt.plan();
  // Settle on the line as placed.
  (r as any).offNow = (r as any).usual = (r as any).side(); r.speed = 4.5; const felt: number[] = [];
  let gone = 0, px = r.x, pz = r.z, py = t.ride(r.x, r.z, r.y), slow = 0, lastRaw = NaN, i = 0;
  const DT = 0.05;
  while (gone < upto && i++ < 6000) {
    { bendy = 0; let d = -rt.s; for (let q = Math.max(0, rt.index - 1); q < rt.legs.length - 1 && d < 16; q++) { if (q >= rt.index) d += graph.length[rt.legs[q].edge]; const u = rt.legs[q], w = rt.legs[q + 1]; if (u.edge !== w.edge) bendy = Math.max(bendy, Math.abs(graph.angle(u, w))); } } const h0 = r.heading; r.update(DT, { powerW: r.speed > 6 ? 80 : 230, steer: 0, brake: r.speed > 7 ? 0.2 : 0 }); steps++;
    const { x, z } = r, d = Math.hypot(x - px, z - pz), leg = rt.legs[rt.index], e = leg.edge, dir = leg.dir, turning = !!(r as any).turning;
    gone += r.speed * DT;
    const y = t.ride(x, z, r.y), aloft = t.onDeck(x, z, r.y);
    if (i > 4) {
      if (!turning && d > r.speed * DT + 0.12) hit('jerk', x, z, d - r.speed * DT, e, dir);
      const dy = y - py; if (Math.abs(dy) > 0.16 + d * 0.35) hit('ledge', x, z, dy, e, dir);
      const turned = Math.abs(Math.atan2(Math.sin(r.heading - h0), Math.cos(r.heading - h0))) / DT; if (!turning && turned > 2.8) hit('whip', x, z, turned, e, dir);
      if (t.walled(px, pz, x, z)) hit('retaining wall', x, z, dy, e, dir);
    }
    if (i > 4 && !aloft && !t.bore(x, z, r.y) && !t.bore(px, pz, r.y) && Math.abs(t.street(x, z) - t.street(px, pz)) > 0.05 + d * 0.3) hit('kerb ridden over', x, z, t.street(x, z) - t.street(px, pz), e, dir);
    if (Math.abs(r.y - y) > 0.35) hit('float', x, z, r.y - y, e, dir);
    if (o.push(x, z, 0.22, out, r.y, aloft)) hit(o.indoors(x, z) ? 'in house' : 'through', x, z, Math.hypot(out.x, out.z), e, dir);
    if (t.wet(x, z, r.y)) { if (!beyond(id, x, z)) hit('wet', x, z, 1, e, dir); }
    const deck = t.deck(x, z); if (deck != null && deck > r.y + 1 && deck - r.y < 2.35) hit('low bridge', x, z, deck - r.y, e, dir);
    if (!turning) { const at = (q: number) => { const p = r.route.sample(q, () => (r as any).offNow, 14); return t.ride(p.x + (r as any).pull.x, p.z + (r as any).pull.z, r.y); }; const raw = ((at(3.5) - at(-3.5)) / 7) * 100; slopes.push(Math.abs(raw)); const road = !['path','track','footway','service'].includes(graph.edges[e].k); if (Math.abs(raw) > (road ? 9 : 18) && i > 14) hit(road ? 'steep street' : 'steep path', x, z, raw, e, dir); if (i > 14 && Math.abs(raw - lastRaw) > 7) hit(road ? 'grade jump street' : 'grade jump path', x, z, raw - lastRaw, e, dir); lastRaw = raw; }
    // What the trainer gets, twice a second.
    felt.push(r.grade); const jump = r.grade - (felt[felt.length - 11] ?? felt[0]); if (Math.abs(jump) > 4.1) hit('trainer', x, z, jump, e, dir);
    if (r.speed < 1 && !turning) { if (++slow === 40) hit('stops', x, z, r.speed, e, dir); } else slow = 0;
    px = x; pz = z; py = y;
  }
  if (i >= 6000) hit('never done', r.x, r.z, gone, first.edge, first.dir);
  km += gone / 1000;
}
/** The leg that leads into this one going straight on, so that the graph chooses as it does under a rider. */
const prior = (f: { edge: number; dir: 1 | -1 }) => { const n = f.dir === 1 ? graph.edges[f.edge].a : graph.edges[f.edge].b, p = (G.near[n] as { edge: number; dir: 1 | -1 }[]).filter((l) => l.edge !== f.edge).map((l) => ({ edge: l.edge, dir: (l.dir === 1 ? -1 : 1) as 1 | -1 })).sort((a, b) => Math.abs(graph.angle(a, f)) - Math.abs(graph.angle(b, f)))[0]; return p ? [p] : []; };
const near = G.near as { edge: number; dir: 1 | -1 }[][];
graph.edges.forEach((e, i) => { if (i % of !== shard) return; for (const dir of [1, -1] as const) {
  const to = { edge: i, dir }; if (graph.against(to)) continue; const start = dir === 1 ? e.a : e.b, into = near[start].filter((l) => l.edge !== i).map((l) => ({ edge: l.edge, dir: (l.dir === 1 ? -1 : 1) as 1 | -1 }));
  const L = graph.length[i]; if (!into.length) { ride([to], 0, L + 2); continue; }
  // Only turns that someone can take, by pedalling or by asking.
  into.flatMap((f) => { for (const q of [null, 'left', 'right'] as const) { const { leg, way } = graph.choose(f, q, undefined, prior(f)); if (leg.edge === i && leg.dir === dir) return [{ f, way }]; } return []; })
    .forEach(({ f, way }, k) => { const back = Math.min(14, graph.length[f.edge]); ride([f, ...way], graph.length[f.edge] - back, back + (k ? Math.min(L, 16) : L) + 2); });
} });
// Set down on the map, or brought back to the road: at a bridge on it, not below it.
graph.edges.forEach((e, i) => { if (i % of !== shard || e.t) return; for (let s = 0.5; s < graph.length[i]; s += 2) {
  const p = graph.pose({ edge: i, dir: 1 }, s); if (t.deck(p.x, p.z) == null) continue;
  const r = new Rider(t, graph, o); r.place(p.x, p.z, Math.atan2(p.dx, p.dz), (q) => q === e); const d = t.deck(r.x, r.z); if (d != null && d - r.y > 0.3 && (d - r.y < 2 || graph.joins(e, (o, x, z) => o.d != null && Math.hypot(x - p.x, z - p.z) < 3))) hit('set down under a deck', r.x, r.z, d - r.y, i, 1);
} });
// On foot over every flight of steps, from just before it to just beyond.
let flights = 0; [...t.laid, ...t.flights].forEach((f, i) => { if (i % of !== shard) return; flights++; for (const up of [true, false]) {
  const [a, b] = up ? [f.a, f.b] : [f.b, f.a], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
  // Some way in from the edge, if something stands at the middle.
  const left = Math.min(...[0, 0.25, -0.25].map((side) => {
    const ox = -uz * side * f.w, oz = ux * side * f.w, w = new Walker(t, o, world.piers), tx = b[0] + ox - ux * 0.1, tz = b[1] + oz - uz * 0.1; w.place(a[0] + ox + ux * 0.1, a[1] + oz + uz * 0.1, a[2], Math.atan2(ux, uz)); let near = l;
    for (let q = 0; q < 30 * (l / 0.8 + 4) && near > 0.4; q++) { w.heading = Math.atan2(tx - w.x, tz - w.z); w.update(1 / 30, { ahead: 1, side: 0, run: false, turn: 0, tilt: 0 }); near = Math.min(near, Math.hypot(tx - w.x, tz - w.z)); }
    return near;
  })); if (left > 0.6) { const key = `steps|${i}`; if (!best.has(key)) best.set(key, { k: 'steps blocked', x: +((a[0] + b[0]) / 2).toFixed(1), z: +((a[1] + b[1]) / 2).toFixed(1), v: +left.toFixed(1), e: -1, dir: up ? 1 : -1, n: `${up ? 'up' : 'down'}, metres left of ${l.toFixed(1)}`, far: 0, times: 1 }); }
} });
const squares: Square[] = id === 'world' ? (world as unknown as Everywhere).sheets.map((s) => ({ x: s.at[0], z: s.at[1], half: s.half, mine: (x, z) => ownerAt(x, z) === s.area })) : [{ x: 0, z: 0, half: t.half }];
// From the lines alone: turns that swing the wrong way first, and kerbs in the way.
{
  const turns = turnings(graph, world, lanesOf(graph, t), of, shard), plain = (e: number) => `${graph.edges[e].k}:${graph.edges[e].n ?? ''}`;
  turns.filter((q) => { const own = id === 'world' ? ownerAt(q.x, q.z) ?? 'lauttasaari' : id, at = id === 'world' ? fromWorld(own, q.at[0], q.at[1]) : q.at; return isHook({ ...q, at }, own); }).forEach((t, i) => best.set(`hook|${i}`, { k: 'hook', x: t.x, z: t.z, v: +Math.max(t.sway, t.about / 2).toFixed(0), e: t.to, dir: 1, n: `${plain(t.from)} into ${plain(t.to)}`, far: 0, times: 1 }));
  strayKerbs(graph, t, turns, (x, z) => !!beyond(id, x, z), of, shard, squares.filter((_, i) => i % of === shard)).forEach((q, i) => best.set(`kerb|${i}`, { k: `kerb ${q.kind}`, x: q.x, z: q.z, v: q.h, e: q.e, dir: 1, n: plain(q.e), far: 0, times: 1 }));
}
slopes.sort((a, b) => a - b);
return { hits: [...best.values()], km, steps, flights, slopes: [0.5, 0.9, 0.99, 1].map((q) => slopes[Math.min(slopes.length - 1, Math.floor(q * slopes.length))] ?? 0) };
}
