// Long rides through a town full of life, without a picture: like `Game.pedal`, on the road with power on all the time.
import { vi } from 'vitest';
import { areaBy, type AreaId } from '../src/areas';
import { apart, Life, STEP } from '../src/game/life';
import type { At } from '../src/game/ways';
import { Rider } from '../src/game/rider';
import { RoadGraph } from '../src/game/roads';
import { Obstacles } from '../src/world/obstacles';
import { settle } from '../src/world/props';
import { Signals } from '../src/world/signals';
import { Terrain } from '../src/world/terrain';
import { Trams } from '../src/world/trams';
import { mapOf } from './maps';

const DT = 0.05;
export interface Body { kind: 'car' | 'bike' | 'foot'; trip: object | null; x: number; y: number; z: number; heading: number; v: number; by: unknown; stuck: number; jam: number; gave: number; back: number; rest: number; still: number; number: number }
export interface Stop { /** Seconds of it behind someone who is on their way to a red light, 60 m off at most. */ red: number; start: string; seed: number; from: number; long: number; x: number; z: number; by: string; near: string[] }
export function seeded(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const towns = new Map<AreaId, ReturnType<typeof make>>();
function make(id: AreaId) {
  const { world, ...rest } = mapOf(id), terrain = new Terrain({ world, ...rest }); settle(world, terrain);
  const walls = new Obstacles(world, [], terrain.bores, terrain.perch, terrain.rails()); return { world, terrain, walls, area: areaBy(id) };
}
/** One ride of so many seconds. `each` sees every step. */
export function ride(id: AreaId, start: { id: string; x: number; z: number; heading: number }, seed: number, seconds: number, /** Seconds to stand at the start first: the others gather meanwhile. */ rest = 0, each?: (t: number, life: Life, movers: Body[], rider: Rider) => void): { stops: Stop[]; metres: number; /** How often the rider turned round in a jam. */ turned: number; /** Seconds with the rider more than a hand's breadth inside someone, and the deepest, metres. */ inside: number; deepest: number } {
  if (!towns.has(id)) { const dice = vi.spyOn(Math, 'random').mockImplementation(seeded(1)); towns.set(id, make(id)); dice.mockRestore(); ride(id, start, 1, 0); /* shapes and materials made once draw from the dice too */ } const chance = vi.spyOn(Math, 'random').mockImplementation(seeded(seed)); const { world, terrain, walls, area } = towns.get(id)!;
  const life = new Life(world, terrain, walls, area.hand), lights = new Signals(world, terrain), trams = world.rails?.length ? new Trams(world, terrain) : null, rider = new Rider(terrain, new RoadGraph(world), walls); life.signals = lights; if (trams) { trams.signals = lights; life.heavy = trams.list.flatMap((t) => t.parts); }
  const inner = life as unknown as { movers: Body[]; wall: unknown; way(m: Body, d: number): At; onFoot(m: Body, d: number): At }, inRow = (w: unknown): boolean => { const m = w as Body | null; return !!m && inner.movers.includes(m) && lights.hold(m.kind, (d) => (m.kind === 'foot' ? inner.onFoot.call(life, m, d) : inner.way.call(life, m, d)), 60, m.v) < 60; }, name = (w: unknown) => { const i = inner.movers.indexOf(w as Body); return i >= 0 ? `${inner.movers[i].kind} ${inner.movers[i].number}` : w && typeof w === 'object' ? ('lead' in w ? 'tram' : 'rider') : '-'; };
  rider.place(start.x, start.z, Math.PI - (start.heading * Math.PI) / 180); rider.setFollow(true); lights.update(seeded(seed + 1)() * 90, start.x, start.z);
  const stops: Stop[] = []; let inside = 0, turned = 0, deepest = 0, still = 0, red = 0, power = 0, stop: Stop | null = null, waits: Record<string, number> = {};
  for (let k = -rest / DT; k < seconds / DT; k++) {
    if (k < 0) { rider.speed = 0; const at = { x: rider.x, z: rider.z, speed: 0, heading: rider.heading, walking: false }; life.hold({ ...at, path: Array.from({ length: 11 }, () => ({ x: rider.x, z: rider.z })) }); lights.update(DT, rider.x, rider.z); life.update(DT, { ...at, path: Array.from({ length: 11 }, () => ({ x: rider.x, z: rider.z })) }); trams?.update(DT, [...life.bodies(), { x: rider.x, z: rider.z, r: 0.9 }]); continue; }
    power += (190 - power) * Math.min(1, DT * 2.5); const look = { x: rider.x, z: rider.z, speed: rider.speed, heading: rider.heading, walking: false }; rider.dodge = life.dodge(look, rider.swung);
    const path = Array.from({ length: 11 }, (_, q) => rider.foresee(q * STEP)), most = life.hold({ ...look, path }), over = rider.speed - most; if (most < 0.1 && rider.speed < 1) rider.speed = Math.max(0, rider.speed - 2 * DT);
    if (most < 0.1 && rider.speed < 0.3 && life.jammed(look) && rider.turnHere()) turned++;
    rider.update(DT, { powerW: over > 0 || most < 0.1 ? 0 : power, steer: 0, brake: over > 0 ? Math.min(1, 0.3 + 0.5 * over) : 0 });
    lights.update(DT, rider.x, rider.z); life.update(DT, { ...look, x: rider.x, z: rider.z, speed: rider.speed, heading: rider.heading, path }); trams?.update(DT, [...life.bodies(), { x: rider.x, z: rider.z, r: 0.9 }]); each?.(k * DT, life, inner.movers, rider);
    { const at = { x: rider.x, z: rider.z, dx: Math.sin(rider.heading), dz: Math.cos(rider.heading) }; let deep = 0; for (const m of inner.movers) if (m.trip && Math.abs(m.x - at.x) < 5 && Math.abs(m.z - at.z) < 5 && Math.abs(m.y - rider.y) < 2) deep = Math.max(deep, -apart(at, [0.85, 0.21], { x: m.x, z: m.z, dx: Math.sin(m.heading), dz: Math.cos(m.heading) }, m.kind === 'car' ? [2.3, 0.9] : m.kind === 'bike' ? [0.85, 0.21] : [0.15, 0.2])); if (deep > 0.1) inside += DT; deepest = Math.max(deepest, deep); }
    if (rider.speed < 0.3) { still += DT; if (most < 0.5 && inRow(inner.wall)) red += DT; const w = most < 0.5 ? name(inner.wall) : 'itself'; waits[w] = (waits[w] ?? 0) + DT; } else { if (stop) { stop.long = still; stop.red = red; } still = red = 0; stop = null; waits = {}; }
    if (still > 15 && !stop) {
      const s = Math.sin(rider.heading), c = Math.cos(rider.heading); stop = { red: 0, start: start.id, seed, from: k * DT - 15, long: 0, x: +rider.x.toFixed(1), z: +rider.z.toFixed(1), by: Object.entries(waits).sort((a, b) => b[1] - a[1]).map(([w, t]) => `${w} ${t.toFixed(0)} s`).join(', '),
        near: inner.movers.filter((m) => m.trip && Math.hypot(m.x - rider.x, m.z - rider.z) < 12).map((m) => { const dx = m.x - rider.x, dz = m.z - rider.z, l = { x: m.x, z: m.z, dx: Math.sin(m.heading), dz: Math.cos(m.heading) }, red = lights.hold(m.kind, (d) => ({ ...l, x: l.x + l.dx * d, z: l.z + l.dz * d }), 12, 0); return `${m.kind} ${m.number}: ahead ${(dx * s + dz * c).toFixed(1)} left ${(dx * c - dz * s).toFixed(1)} turned ${(((m.heading - rider.heading) * 180) / Math.PI % 360).toFixed()} v ${m.v.toFixed(2)} by ${name(m.by)} stuck ${m.stuck.toFixed(1)} jam ${m.jam.toFixed(1)} gave ${m.gave.toFixed(1)} back ${m.back.toFixed(1)} rest ${m.rest.toFixed(1)} still ${m.still.toFixed(1)}${red < 12 ? ` red in ${red.toFixed(1)}` : ''}`; }) }; stops.push(stop);
    }
  }
  if (stop) { stop.long = still; stop.red = red; } chance.mockRestore(); return { stops, metres: rider.distance, inside, deepest, turned };
}
