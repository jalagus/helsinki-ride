// The map files of each area for the tests that ride and check them.
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { areaBy, AREAS, type AreaId } from '../src/areas';
import { type MapData, parseMap } from '../src/world/data';
import { type Outline, readTile } from '../src/world/tileFile';

/** `MAPS` names another folder than public/map, for a map that is still to be checked. */
const at = (id: AreaId, f: string) => process.env.MAPS ? `${process.env.MAPS}/${areaBy(id).path}${f}` : new URL(`../public/map/${areaBy(id).path}${f}`, import.meta.url);
/** Areas whose map has been built. A test for one that has not is left out. */
export const BUILT = AREAS.filter((a) => existsSync(at(a.id, 'world.json.gz')) && existsSync(at(a.id, 'ground.bin.gz')));
export const isBuilt = (id: AreaId) => BUILT.some((a) => a.id === id);
const read = (id: AreaId, f: string) => { const b = gunzipSync(readFileSync(at(id, f))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
/** A map as the game gets it at first: the exact outlines of its tiles are in files of their own. */
export function startOf(id: AreaId) { const map = parseMap(read(id, 'world.json.gz'), read(id, 'ground.bin.gz')); map.world.area = id; return map; }
export const tileOf = (id: AreaId, x: number, z: number): Outline => readTile(read(id, `tiles/${x}_${z}.bin.gz`));
/** The same with all exact outlines put back into it, so that `tileMeshes` can make any fine tile at once. */
export function mapOf(id: AreaId): MapData {
  const map = startOf(id); if (!map.world.stamp) return map;
  const all = map.world.tiles.map(([x, z]) => ({ x, z, ...tileOf(id, x, z) })), mesh = new Uint8Array(all.reduce((n, t) => n + t.mesh.byteLength, 0)); let from = 0;
  const tiles = all.map((t): MapData['world']['tiles'][number] => { const here = from; mesh.set(new Uint8Array(t.mesh), here); from += t.mesh.byteLength; return [t.x, t.z, t.parts.map(([c, v, i, o, big, level]) => [c, v, i, o + here, big, level])]; });
  return { ...map, mesh: mesh.buffer, world: { ...map.world, tiles, stamp: undefined } };
}
/**
 * Whether a map was built with the rules of the second inspection (it then has an entry `signals`, even an empty one). What only such a map can pass is left
 * out for older ones: `MAPS=<folder>` checks a new map before it is installed, and these tests start by themselves once it is.
 */
export const isNew = (id: AreaId) => isBuilt(id) && mapOf(id).world.signals !== undefined;
/** Whether a map was built with the rules of `tidy.py`: nothing grows on steps, rails guard something, terraces can be walked on. */
export const isTidy = (id: AreaId) => isBuilt(id) && (mapOf(id).world.rules ?? 0) >= 1;
/** Areas with a tram track long enough for trams to run on. */
export const TRAMMED = BUILT.filter((a) => (mapOf(a.id).world.rails ?? []).some((r) => r.p.reduce((s, [x, z], i) => s + (i ? Math.hypot(x - r.p[i - 1][0], z - r.p[i - 1][1]) : 0), 0) >= 400));
