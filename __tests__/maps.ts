// The map files of each area for the tests that ride and check them.
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { areaBy, AREAS, type AreaId } from '../src/areas';
import { parseMap } from '../src/world/data';

const at = (id: AreaId, f: string) => new URL(`../public/map/${areaBy(id).path}${f}`, import.meta.url);
/** Areas whose map has been built. A test for one that has not is left out. */
export const BUILT = AREAS.filter((a) => existsSync(at(a.id, 'world.json.gz')) && existsSync(at(a.id, 'ground.bin.gz')));
export const isBuilt = (id: AreaId) => BUILT.some((a) => a.id === id);
export function mapOf(id: AreaId) {
  const read = (f: string) => { const b = gunzipSync(readFileSync(at(id, f))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const map = parseMap(read('world.json.gz'), read('ground.bin.gz')); map.world.area = id; return map;
}
