// Raised platforms of trams and light rail (`world.platforms`, from tools/map/stops.py) as ground to walk on, and what on them stops people. No Three here, as `Terrain` asks for the heights in workers too; `platformDraw.ts` draws them.
import type { World } from './data';
import type { Park, Spot } from './skate';

export type Platform = NonNullable<World['platforms']>[number];
/** How high they stand above the rails, how long the ramps at their ends are, and from its middle to the edge of the platform a track is this far. */
export const RAISED = 0.27, RAMP = 4, ROOM = 1.34;
/** Depth of a shelter: glass behind, posts in front, seen from its middle; and how far the glass stands from the back of the platform. */
export const BACK = -0.72, FRONT = 0.5, SHY = 0.36;

/** Metres along it and to its right, to metres of the map. */
export const onPlatform = (p: Pick<Platform, 'x' | 'z' | 'a'>, v: number, u: number): Spot => { const s = Math.sin(p.a), c = Math.cos(p.a); return [p.x + s * v + c * u, p.z + c * v - s * u]; };
/** The other way round. */
export const along = (p: Pick<Platform, 'x' | 'z' | 'a'>, x: number, z: number): [v: number, u: number] => { const s = Math.sin(p.a), c = Math.cos(p.a); return [s * (x - p.x) + c * (z - p.z), c * (x - p.x) - s * (z - p.z)]; };
/** One between two tracks has its shelters in the middle, open to both. */
export const island = (p: Platform) => p.t.length > 1;
/** Where the middle line of its shelters runs, metres to the right, and which way they open. */
export const shelterLine = (p: Platform) => (island(p) ? 0 : -p.t[0] * (p.w / 2 - SHY + BACK));

export function platformParks(world: Partial<Pick<World, 'platforms'>>, street: (x: number, z: number) => number): Park[] {
  return (world.platforms ?? []).map((p): Park => {
    // Level across, and as even along as the rails beside it.
    const n = Math.ceil(p.l), at = (k: number) => -p.l / 2 + (p.l * k) / n, raw = Array.from({ length: n + 1 }, (_, k) => p.t.reduce((s, side) => s + street(...onPlatform(p, at(k), side * (p.w / 2 + ROOM))), 0) / p.t.length);
    const even = raw.map((_, k) => { let s = 0, w = 0; for (let j = Math.max(0, k - 9); j <= Math.min(n, k + 9); j++) { const g = Math.exp(-(((j - k) / 4) ** 2)); s += raw[j] * g; w += g; } return s / w + RAISED; });
    // At its ends it meets the ground across its whole width, which may slope.
    const foot = [-1, 1].map((e) => [-1, 1].map((s) => street(...onPlatform(p, e * (p.l / 2 + 0.25), (s * p.w) / 2)) + 0.012));
    const y = (x: number, z: number) => {
      const [v_, u_] = along(p, x, z), v = Math.max(-p.l / 2, Math.min(p.l / 2, v_)), k = Math.min(n - 1, Math.floor(((v + p.l / 2) / p.l) * n)), t = ((v + p.l / 2) / p.l) * n - k, top = even[k] + (even[k + 1] - even[k]) * t, end = p.l / 2 - Math.abs(v);
      if (end >= RAMP) return top;
      const [a, b] = foot[v < 0 ? 0 : 1], side = Math.max(0, Math.min(1, u_ / p.w + 0.5)); return top + (a + (b - a) * side - top) * (1 - end / RAMP);
    };
    const o = ([[-1, -1], [-1, 1], [1, 1], [1, -1]] as const).map(([e, s]) => onPlatform(p, (e * p.l) / 2, (s * p.w) / 2));
    return { of: 'concrete', own: true, o, low: [], floor: y, deck: y, rims: [] };
  });
}

/** Lines that stop people: the glass and boards of shelters, and railings. */
export function platformLines(world: Pick<World, 'platforms'>): Spot[][] {
  return (world.platforms ?? []).flatMap((p) => {
    const mid = shelterLine(p), side = island(p) ? 1 : p.t[0], back = island(p) ? 0 : mid + side * BACK, rail = -side * (p.w / 2 - 0.12);
    return [
      ...p.s.flatMap(([v, l]) => [[onPlatform(p, v - l / 2, back), onPlatform(p, v + l / 2, back)], ...(island(p) ? [] : [-1, 1].map((e) => [onPlatform(p, v + (e * l) / 2, back), onPlatform(p, v + (e * l) / 2, back + side * 0.75)]))]),
      ...(p.r ?? []).map(([a, b]) => [onPlatform(p, a, rail), onPlatform(p, b, rail)]),
    ];
  });
}
/** Metres beyond the end of a shelter where its bin stands. */
export const BIN = 0.55;
/** Bins and the posts that shelters stand on: place and radius. */
export function platformPosts(world: Pick<World, 'platforms'>): { x: number; z: number; r: number }[] {
  return (world.platforms ?? []).flatMap((p) => { const mid = shelterLine(p), side = island(p) ? 1 : p.t[0], at = (v: number, u: number, r: number) => { const [x, z] = onPlatform(p, v, u); return { x, z, r }; };
    return [...p.s.flatMap(([v, l]) => [at(v + l / 2 + BIN, island(p) ? 0 : mid - side * 0.35, 0.24), ...(island(p) ? [] : bays(l).map((b) => at(v + b, mid + side * FRONT, 0.05)))])]; });
}
/** Where the posts of a shelter of this length stand, from its middle. */
export const bays = (l: number) => { const n = Math.max(2, Math.round(l / 2.1)); return Array.from({ length: n + 1 }, (_, k) => -l / 2 + (l * k) / n); };

/** May a post for the wires stand here? Undefined off the platforms; on them only along the back, clear of the shelters. */
export function standsOn(world: Pick<World, 'platforms'>, x: number, z: number): boolean | undefined {
  for (const p of world.platforms ?? []) {
    const [v, u] = along(p, x, z); if (Math.abs(v) > p.l / 2 + 0.3 || Math.abs(u) > p.w / 2 + 0.3) continue;
    const clear = p.s.every(([m, l]) => Math.abs(v - m) > l / 2 + 1.1), back = island(p) ? Math.abs(u) < 0.45 : u * -p.t[0] > p.w / 2 - 0.62 && u * -p.t[0] < p.w / 2 - 0.2;
    return clear && back && Math.abs(v) < p.l / 2 - 0.5;
  }
  return undefined;
}
/** The strip lights under the roofs as lamps on the ground: x, z, height above the sea, height above the ground, strength. */
export function platformGlow(world: Pick<World, 'platforms'>, y: (x: number, z: number) => number): [number, number, number, number, number][] {
  return (world.platforms ?? []).flatMap((p) => p.s.flatMap(([v, l]) => { const n = Math.max(1, Math.round(l / 4)); return Array.from({ length: n }, (_, k): [number, number, number, number, number] => { const [x, z] = onPlatform(p, v - l / 2 + (l * (k + 0.5)) / n, shelterLine(p)); return [x, z, y(x, z) + 2.4, 2.4, 0.7]; }); }));
}
