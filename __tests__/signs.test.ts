// Signs stand where they are read, and out of everyone's way.
import { describe, expect, it } from 'vitest';
import { settle } from '../src/world/props';
import { lanesNear, poles, railsNear, TRAM_ROOM } from '../src/world/signs';
import { Terrain } from '../src/world/terrain';
import { BUILT, mapOf } from './maps';

const SOFT = ['cycleway', 'path', 'footway', 'pedestrian', 'track'];
/** Fewest posts each map should keep, so that a stricter rule cannot quietly empty the streets. */
const LEAST: Record<string, number> = { lauttasaari: 215, kuusisaari: 42, munkkiniemi: 230, otaniemi: 138 };

describe.each(BUILT.map((a) => a.id))('signs in %s', (id) => {
  const data = mapOf(id), { world } = data, t = new Terrain(data); settle(world, t); const list = poles(world, t);
  it('stand outside the room of riders and cars on every way', () => {
    const ways = world.edges.filter((e) => e.d == null && !e.t).map((e) => ({ p: e.p, r: SOFT.includes(e.k) ? Math.min(2, e.w * 0.28) + 0.55 : e.k === 'service' ? 1.7 : 2.6 }));
    const inWay = list.filter(({ x, z }) => ways.some(({ p, r }) => p.some(([bx, bz], i) => { if (!i) return false; const [ax, az] = p[i - 1], ux = bx - ax, uz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(x - ax - ux * k, z - az - uz * k) < r; })));
    expect(inWay.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`)).toEqual([]);
  });
  it('stand clear of car lanes and trams', () => {
    const rail = railsNear(world), lane = lanesNear(world);
    expect(list.filter((p) => rail(p.x, p.z, TRAM_ROOM) || lane(p.x, p.z)).map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`)).toEqual([]);
  });
  it('are still there', () => expect(list.length).toBeGreaterThanOrEqual(LEAST[id] ?? 1));
});
