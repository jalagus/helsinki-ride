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
  const data = mapOf(id), terrain = new Terrain(data), walls = new Obstacles(data.world, [], terrain.bores, terrain.perch), rider = new Rider(terrain, new RoadGraph(data.world), walls), heads = crowns(data.world, terrain), film = new Cinema(terrain, walls, () => heads), wild: string[] = [], out = { x: 0, z: 0 }; rider.setFollow(true);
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

it('fades the film out before a car reaches the camera, without a jump in the light', () => {
  const open = { ground: () => 0, ride: () => 0, wet: () => false } as unknown as Terrain, free = { sight: () => 1, push: () => false, indoors: () => false } as unknown as Obstacles, film = new Cinema(open, free);
  const star = { x: 0, y: 0, z: 0, heading: 0, speed: 0, foresee: () => ({ x: 0, z: 0 }) }; film.cut(star, { x: 0, z: 1 }, true);
  let dark = film.dark; const [ex, , ez] = film.shot(1 / 60, star).eye, car = { x: ex, z: ez + 40, heading: Math.PI, v: 10, r: 2.2 };
  for (let i = 0; i < 600 && !film.over; i++) { car.z -= car.v / 60; film.mind([car]); film.shot(1 / 60, star); expect(Math.abs(film.dark - dark)).toBeLessThan(0.05); dark = film.dark; if (!film.over) expect(Math.hypot(car.x - ex, car.z - ez)).toBeGreaterThan(car.r); }
  expect(film.over).toBe(true); expect(film.t).toBeLessThan(LASTS - 1);
});

it('looks down on the rider from where no house stands in between', () => {
  // Houses all round but for one street to the east.
  const open = { ground: () => 0, ride: () => 0, wet: () => false } as unknown as Terrain, town = { sight: () => 0, push: () => true, indoors: (x: number, z: number) => Math.hypot(x, z) > 6 && !(x > 0 && Math.abs(z) < 8) } as unknown as Obstacles, film = new Cinema(open, town);
  const star = { x: 0, y: 0, z: 0, heading: 0, speed: 0, foresee: () => ({ x: 0, z: 0 }) }; film.cut(star, { x: -1, z: 0 }, true);
  const { eye } = film.shot(1 / 60, star); expect(eye[1]).toBeGreaterThan(20); for (let f = 0.05; f < 0.7; f += 0.05) expect(town.indoors(eye[0] * f, eye[2] * f)).toBe(false);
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
