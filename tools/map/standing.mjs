// Prints, as JSON, every point where the game puts something made for that place: playground and beach equipment, monuments, sights, models. Used by empty.py; the area is in AREA, and MAP_OUT is the folder of maps if it is another than public/map.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, logLevel: 'error', cacheDir: 'node_modules/.vite-tools', server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' });
const load = (f) => vite.ssrLoadModule(`/src/${f}.ts`);
const [{ parseMap }, { Terrain }, { playthings }, { furnish }, { byHand }, { AREAS }] = await Promise.all(['world/data', 'world/terrain', 'world/playground', 'world/yards', 'world/landmarks', 'areas/index'].map(load));
const area = AREAS.find((a) => a.id === (process.env.AREA ?? 'lauttasaari')); if (!area) throw new Error(`${process.env.AREA} is not registered in src/areas/index.ts`);
const read = (f) => { const b = gunzipSync(readFileSync(`${process.env.MAP_OUT ?? "public/map"}/${area.path}${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const map = parseMap(read('world.json.gz'), read('ground.bin.gz')), { world } = map; world.area = area.id;
const terrain = new Terrain(map), { hand } = area, patches = playthings(terrain, hand.patches), things = [...patches, ...(hand.things?.() ?? []), ...furnish(world, terrain, patches.flatMap((k) => k.spots))];
const spot = (s) => [s.x, s.z], points = [
  ...things.flatMap((k) => k.spots.map(([x, z]) => [x, z])), ...world.buildings.filter(byHand).flatMap((b) => b.o ?? b.p ?? []), ...world.stacks, ...world.shelters, ...(hand.build ?? []).map((b) => b.at),
  ...(hand.solid ?? []).map(spot), ...(hand.lines ?? []).flat(), ...(hand.rails?.(terrain) ?? []).flat(), ...(world.ponds ?? []).flatMap((p) => p.o), ...(world.turf ?? []).flat(), ...(world.lines ?? []).flat(), ...area.sights.map(spot)];
// All of it has to be through before the end: a pipe takes 64 kB at a time.
await new Promise((ok) => process.stdout.write(`${JSON.stringify(points.map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]))}\n`, ok));
await vite.close(); process.exit(0);
