// All that stops people, wheels and cameras on one block, put together from what the map has there, what was placed by rule and what is modelled by hand.
import type { Hand } from '../areas/area';
import { carLines } from './cars';
import type { World } from './data';
import type { Things } from './blocks';
import { Obstacles } from './obstacles';
import { padelLines } from './padel';
import { platformLines, platformPosts } from './platforms';
import { rackLines } from './racks';
import { skateLines } from './skate';
import { railLines } from './steps';
import type { Terrain } from './terrain';
import { cabinLines } from './toilets';

type Line = readonly (readonly number[])[];
const middle = (p: Line): [number, number] => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
/** Posts as x, z, radius and low walls as ax, az, bx, bz, for what is drawn from a list of places. */
export interface Solid { posts: number[][]; lines: number[][] }

/** Bins, benches and shelters, and the posts of signs, lights, wires and roofs. */
export function streetSolids(world: World, t: Things): Solid {
  const line = ([x, z, a]: number[], u0: number, v0: number, u1: number, v1: number) => { const s = Math.sin(a), c = Math.cos(a); return [x + c * u0 + s * v0, z - s * u0 + c * v0, x + c * u1 + s * v1, z - s * u1 + c * v1]; };
  return {
    posts: [
      ...(t.masts ?? []).flatMap((h) => h.poles.map((p) => [...p, 0.14])), ...(t.signs ?? []).map((p) => [p.x, p.z, 0.05]), ...(t.lights ?? []).flatMap((j) => j.posts.map((p) => [p.x, p.z, p.arm ? 0.1 : 0.06])), ...(t.hung ?? []).flatMap((h) => h.poles.map((p) => [...p, 0.1])),
      ...(world.roofs ?? []).flatMap((r) => r.s.map(([x, z]) => [x, z, r.h > 3.6 ? 0.2 : 0.1])), ...world.bins.map(([x, z]) => [x, z, 0.2]),
    ],
    lines: [...world.benches.map((b) => line(b, -0.9, -0.1, 0.9, -0.1)), ...world.shelters.flatMap((b) => [line(b, -1.95, -0.72, 1.95, -0.72), line(b, -1.95, -0.72, -1.95, 0.55), line(b, 1.95, -0.72, 1.95, 0.55)])],
  };
}

/** `terrain` is the block's own (`Blocks.of`): what it does not hold is left to the block that does. */
export function obstaclesOf(world: World, things: Things, terrain: Terrain, hand: Hand): Obstacles {
  const mine = <T extends Line>(l: readonly T[]) => l.filter((p) => p.length > 0 && terrain.holds(...middle(p))), here = <T extends { x: number; z: number }>(l: readonly T[]) => l.filter((q) => terrain.holds(q.x, q.z)), street = streetSolids(world, things);
  const lines = mine([...(hand.lines ?? []), ...cabinLines(hand.toilets), ...(hand.rails?.(terrain) ?? []), ...railLines(terrain.laid), ...skateLines(world, terrain.parks), ...padelLines(world)] as [number, number][][]);
  const low = [...street.lines, ...(things.walls ?? [])].filter(([ax, az, bx, bz]) => terrain.holds((ax + bx) / 2, (az + bz) / 2)), posts = [...street.posts, ...(things.posts ?? [])].filter(([x, z]) => terrain.holds(x, z));
  return new Obstacles(
    { ...world, edges: undefined, block: [...(world.block ?? []), ...lines, ...platformLines(world), ...rackLines(world), ...carLines(world)], barriers: world.barriers, drops: world.drops },
    [...(things.stones ?? []).map(([x, z, r]) => ({ x, z, r })), ...here([...platformPosts(world), ...(hand.solid ?? [])])], terrain.bores, terrain.perch, [...terrain.rails().filter(([ax, az, bx, bz]) => terrain.holds((ax + bx) / 2, (az + bz) / 2)), ...low.map(([a, b, c, d]): [number, number, number, number, number, number] => [a, b, c, d, -99, 99])],
    [...terrain.laid, ...terrain.flights], posts,
  );
}
