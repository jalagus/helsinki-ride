// Going to a sight must not cost a rider their ride.
import { AREAS, SIGHTS } from '../src/areas';
import { toWorld } from '../src/world/plane';
import { viewOf } from '../src/game/views';
import { Game } from '../src/game/Game';
import { Rider } from '../src/game/rider';
import { RoadGraph } from '../src/game/roads';
import { Obstacles } from '../src/world/obstacles';
import { Terrain } from '../src/world/terrain';
import { mapOf } from './maps';

it('keeps distance, time, climb and work when a sight is chosen during a ride, and starts afresh from the menu', () => {
  // One sheet of the survey stands in for the world, moved to where it lies in it.
  const area = AREAS[1], [dx, dz] = toWorld(area.id, 0, 0), data = mapOf(area.id), terrain = new Terrain(data), graph = new RoadGraph(data.world), obstacles = new Obstacles(data.world, [], terrain.bores, terrain.perch, terrain.rails()), rider = new Rider(terrain, graph, obstacles);
  const sights = SIGHTS.filter((s) => area.sights.some((q) => q.id === s.id)), views = Object.fromEntries(sights.map((s) => [s.id, viewOf({ x: s.x - dx, z: s.z - dz }, graph, data.world.trees, obstacles)]));
  const game = Object.assign(Object.create(Game.prototype) as { visit: (id: string) => void }, { files: { facts: { views } }, rider, roads: false, onBike: () => {}, cutTo: () => {}, go: (_x: number, _z: number, put: () => void) => put() }), trip = { distance: 12_340, seconds: 1800, climb: 95, joules: 400_000 };
  expect(sights.length).toBeGreaterThan(3);
  for (const s of sights) {
    Object.assign(rider, trip); Object.assign(game, { mode: 'paused' }); game.visit(s.id);
    expect(rider, s.id).toMatchObject(trip); expect(Math.hypot(rider.x + dx - s.x, rider.z + dz - s.z), s.id).toBeLessThan(120);
  }
  Object.assign(game, { mode: 'menu' }); game.visit(sights[0].id); expect(rider).toMatchObject({ distance: 0, seconds: 0, climb: 0, joules: 0 });
});
