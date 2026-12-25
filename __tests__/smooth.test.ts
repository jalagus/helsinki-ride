// The rider's line over the map: no jerks where roads meet.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { Rider } from '../src/game/rider';
import { Stroll } from '../src/game/stroll';
import { RoadGraph } from '../src/game/roads';
import { LAUTTASAARI } from '../src/areas/lauttasaari';
import { parseMap } from '../src/world/data';
import { Obstacles } from '../src/world/obstacles';
import { Terrain } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(`public/map/${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz'));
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

it('rides calmly behind the menu: no sharp swings or sudden leaning', () => {
  const terrain = new Terrain(map), rider = new Rider(terrain, new RoadGraph(map.world), new Obstacles(map.world, [], terrain.bores, terrain.perch)); rider.setFollow(true);
  for (const s of STARTS) {
    if (s.walk) continue;
    rider.place(s.x, s.z, Math.PI - (s.heading * Math.PI) / 180, (e) => e.k !== 'service'); rider.speed = Math.min(6.5, rider.calm);
    for (let i = 0; i < 60 * 40; i++) {
      const h = rider.heading, l = rider.lean; rider.update(1 / 60, { powerW: 165, steer: 0, brake: rider.speed > 7.5 ? 0.15 : rider.speed > rider.calm ? 0.4 : 0 });
      const turned = Math.abs(Math.atan2(Math.sin(rider.heading - h), Math.cos(rider.heading - h))) * 60;
      if (i > 5) { expect(turned, `${s.id} turning`).toBeLessThan(1.6); expect(Math.abs(rider.lean - l) * 60, `${s.id} leaning`).toBeLessThan(0.6); }
    }
  }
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
