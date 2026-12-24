// The rider's line over the map: no jerks where roads meet.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { Rider } from '../src/game/rider';
import { RoadGraph } from '../src/game/roads';
import { parseMap } from '../src/world/data';
import { Obstacles } from '../src/world/obstacles';
import { Terrain } from '../src/world/terrain';

const read = (f: string) => { const b = gunzipSync(readFileSync(`public/map/${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz'));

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
