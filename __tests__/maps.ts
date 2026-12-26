// The map files of each area for the tests that ride and check them.
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { areaBy, AREAS, type AreaId } from '../src/areas';
import { parseMap } from '../src/world/data';

/** `MAPS` names another folder than public/map, for a map that is still to be checked. */
const at = (id: AreaId, f: string) => process.env.MAPS ? `${process.env.MAPS}/${areaBy(id).path}${f}` : new URL(`../public/map/${areaBy(id).path}${f}`, import.meta.url);
/** Areas whose map has been built. A test for one that has not is left out. */
export const BUILT = AREAS.filter((a) => existsSync(at(a.id, 'world.json.gz')) && existsSync(at(a.id, 'ground.bin.gz')));
export const isBuilt = (id: AreaId) => BUILT.some((a) => a.id === id);
export function mapOf(id: AreaId) {
  const read = (f: string) => { const b = gunzipSync(readFileSync(at(id, f))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
  const map = parseMap(read('world.json.gz'), read('ground.bin.gz')); map.world.area = id; return map;
}
/**
 * Whether a map was built with the rules of the second inspection (it then has an entry `signals`, even an empty one). What only such a map can pass is left
 * out for older ones: `MAPS=<folder>` checks a new map before it is installed, and these tests start by themselves once it is.
 */
export const isNew = (id: AreaId) => isBuilt(id) && mapOf(id).world.signals !== undefined;
/** Areas with a tram track long enough for trams to run on. */
export const TRAMMED = BUILT.filter((a) => (mapOf(a.id).world.rails ?? []).some((r) => r.p.reduce((s, [x, z], i) => s + (i ? Math.hypot(x - r.p[i - 1][0], z - r.p[i - 1][1]) : 0), 0) >= 400));
