// The rider's line over the map: no jerks where roads meet.
import { expect, it } from 'vitest';
import { Cinema, crowns, LASTS } from '../src/game/cinema';
import { Rider } from '../src/game/rider';
import { Stroll } from '../src/game/stroll';
import { RoadGraph } from '../src/game/roads';
import { LAUTTASAARI } from '../src/areas/lauttasaari';
import { BUILT, mapOf } from './maps';
import { Obstacles } from '../src/world/obstacles';
import { Terrain } from '../src/world/terrain';

const map = mapOf('lauttasaari');
const STARTS = LAUTTASAARI.starts;

it('rides across junctions without a jerk', () => {
  const terrain = new Terrain(map), rider = new Rider(terrain, new RoadGraph(map.world), new Obstacles(map.world, [], terrain.bores, terrain.perch)), rough: string[] = [];
  let worst = 0;
  for (const [x, z] of [[70, -290], [-500, -170], [480, -230], [-760, -160], [900, -500], [100, 400]]) {
    rider.place(x, z, 0);
    for (let i = 0; i < 60 * 90; i++) {
      const ax = rider.x, az = rider.z;
      rider.update(1 / 60, { powerW: 180, steer: 0, brake: 0 });
      const extra = Math.hypot(rider.x - ax, rider.z - az) - rider.speed / 60;
      if (extra > worst) worst = extra;
      if (extra > 0.1) rough.push(`${rider.x.toFixed(0)},${rider.z.toFixed(0)} ${extra.toFixed(2)}`);
    }
  }
  expect(rough).toEqual([]);
  expect(worst).toBeLessThan(0.1);
});

it.each(BUILT.map((a) => [a.id, a] as const))('rides calmly behind the menu, and in sight: %s', (id, area) => {
  const data = mapOf(id), terrain = new Terrain(data), walls = new Obstacles(data.world, [], terrain.bores, terrain.perch), rider = new Rider(terrain, new RoadGraph(data.world), walls), film = new Cinema(terrain, walls, crowns(data.world, terrain)), wild: string[] = [], out = { x: 0, z: 0 }; rider.setFollow(true);
  for (const s of area.starts) {
    if (s.walk) continue; let turn = 0, lean = 0, hidden = 0, inside = 0, n = 0;
    for (let shot = 0; shot < 5; shot++) {
      rider.place(s.x, s.z, Math.PI - (s.heading * Math.PI) / 180, (e) => !!s.path || !['service', 'path', 'footway', 'track'].includes(e.k)); rider.speed = Math.min(6.5, rider.calm); film.cut(rider, { x: 0.3, z: 0.8 }, !shot);
      for (let i = 0; i < 30 * LASTS; i++) {
        const h = rider.heading, l = rider.lean; rider.update(1 / 30, { powerW: 165, steer: 0, brake: rider.speed > 7.5 ? 0.15 : rider.speed > rider.calm ? 0.4 : 0 });
        if (i > 3) { turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(rider.heading - h), Math.cos(rider.heading - h))) * 30); lean = Math.max(lean, Math.abs(rider.lean - l) * 30); }
        const { eye } = film.shot(1 / 30, rider); n++; if (walls.sight(rider.x, rider.z, eye[0], eye[2], 0.1) < 1 && eye[1] < rider.y + 12) hidden++; if (eye[1] < rider.y + 12 && walls.push(eye[0], eye[2], 0.15, out, eye[1])) inside++;
      }
    }
    if (turn > 1.6 || lean > 0.6 || hidden > n * 0.02 || inside > n * 0.01) wild.push(`${s.id}: turns ${turn.toFixed(2)}, leans ${lean.toFixed(2)}, hidden ${hidden}, in a wall ${inside} of ${n}`);
  }
  expect(wild).toEqual([]);
});

it('strolls along dry sand', () => {
  const terrain = new Terrain(map), s = STARTS.find((q) => q.walk)!; if (!s.walk) throw new Error('no walk');
  const stroll = new Stroll(s.walk, (x, z) => terrain.ground(x, z)); let turn = 0;
  while (stroll.left > 0.1) { const h = stroll.heading; stroll.update(1 / 30); turn = Math.max(turn, Math.abs(stroll.heading - h) * 30); expect(terrain.surface(stroll.x, stroll.z) & 127, `${stroll.x.toFixed(0)}, ${stroll.z.toFixed(0)}`).toBe(10); expect(stroll.y).toBeGreaterThan(0.1); }
  expect(turn).toBeLessThan(0.3);
});

it('has room for every street name on the sheet of signs', () => {
  expect(new Set(map.world.edges.map((e) => e.n).filter(Boolean)).size).toBeLessThanOrEqual(104);
});
