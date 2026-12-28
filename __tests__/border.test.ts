// Traffic over the seam between two areas: everybody who comes to it goes on as their twin on the other side, and nobody is there twice or cut in half.
import { afterEach, expect, it, vi } from 'vitest';
import { settle } from '../src/world/props';
import { areaBy } from '../src/areas';
import { Life } from '../src/game/life';
import { type AreaId, OFFSET } from '../src/world/crossings';
import { waysOut } from './ways';
import { Obstacles } from '../src/world/obstacles';
import { SEAMS } from '../src/world/plane';
import { draws } from '../src/world/seams';
import { Terrain } from '../src/world/terrain';
import { mapOf } from './maps';

type Body = { kind: string; number: number; trip: object | null; twin?: object; heir?: object; x: number; y: number; z: number; heading: number; v: number };
const lifeOf = (id: AreaId) => { const { world, ...rest } = mapOf(id), terrain = new Terrain({ world, ...rest }); settle(world, terrain); return new Life(world, terrain, new Obstacles(world, [], terrain.bores, terrain.perch), areaBy(id).hand); };

const seam = SEAMS.find((s) => s.left === 'munkkiniemi' && s.right === 'kuusisaari')!, usual = seam.line; afterEach(() => { seam.line = usual; });
it.each([['otaniemi', 'kuusisaari', 'the bridge'], ['kuusisaari', 'munkkiniemi', 'the bridge'], ['munkkiniemi', 'kuusisaari', 'a street, with the seam laid on land,']] as [AreaId, AreaId, string][])('goes on from %s to %s over %s', (from, to, way) => {
  if (way !== 'the bridge') seam.line = [[-250, -3900], [-250, -3200]];
  let seed = 5; const chance = vi.spyOn(Math, 'random').mockImplementation(() => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; });
  const ids = [from, to] as const, lives = ids.map(lifeOf), at = ids.map((id) => OFFSET[id]), by = (a: number, b: number) => ({ dx: at[b][0] - at[a][0], dz: at[b][1] - at[a][1] });
  lives.forEach((life, i) => { const o = 1 - i; life.join({ mine: (x, z) => draws(ids[i], [ids[o]], x - at[i][0], z - at[i][1]), others: [{ life: lives[o], ...by(i, o) }] }); });
  // Someone stands on the pavement of the bridge and watches.
  const c = waysOut(from, mapOf(from).world).find((q) => q.to === to)!, x = c.at[0] - c.out[1] * 7, z = c.at[1] + c.out[0] * 7, DT = 1 / 30, cast = lives.map((l) => (l as unknown as { movers: Body[] }).movers), was = new Map<string, { x: number; z: number; v: number; trip: object | null }>(); let over = 0; const odd: string[] = [], before = new Set<string>();
  for (let k = 0; k < 150 / DT; k++) {
    lives.forEach((life, i) => { const d = by(0, i); life.update(DT, { x: x + d.dx, z: z + d.dz, speed: 0, heading: Math.atan2(c.out[0], c.out[1]) + (k * DT < 75 ? 0 : Math.PI), walking: true, frame: k }); });
    for (const n of cast[0].keys()) {
      const there = cast.map((l, i) => ({ m: l[n], i })).filter(({ m }) => m.trip), who = `${cast[0][n].kind} ${n}`; if (!there.length) { was.delete(who); continue; }
      if (there.length === 2 && !there.some(({ m }) => m.twin)) odd.push(`${who} is there twice`);
      const world = there.map(({ m, i }) => ({ x: m.x - at[i][0], z: m.z - at[i][1], v: m.v, y: m.y }));
      if (world.length === 2) { if (Math.hypot(world[0].x - world[1].x, world[0].z - world[1].z) > 0.12) odd.push(`${who} comes apart by ${Math.hypot(world[0].x - world[1].x, world[0].z - world[1].z).toFixed(2)} m`); if (Math.abs(world[0].y - world[1].y) > 0.15) odd.push(`${who} has a step of ${(world[0].y - world[1].y).toFixed(2)} m`); before.add(who); }
      const now = (there.find(({ m }) => !m.twin) ?? there[0]), p = { x: now.m.x - at[now.i][0], z: now.m.z - at[now.i][1], v: now.m.v, trip: now.m.trip }, last = was.get(who);
      // With another trip and no twin it is somebody else who has just set out.
      if (last && (last.trip === p.trip || before.has(who)) && Math.hypot(p.x - last.x, p.z - last.z) > Math.max(last.v, p.v) * DT + 0.12) odd.push(`${who} jumps ${Math.hypot(p.x - last.x, p.z - last.z).toFixed(2)} m`);
      was.set(who, p); if (there.length === 1 && before.delete(who)) over++;
    }
  }
  chance.mockRestore(); expect([...new Set(odd)].slice(0, 12)).toEqual([]); expect(over).toBeGreaterThan(2);
});
