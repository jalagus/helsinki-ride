// Prints, as JSON, every point where the game puts something made for that place: playground and beach equipment, monuments, sights. Used by empty.py.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, logLevel: 'error', cacheDir: 'node_modules/.vite-tools', server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' });
const load = (f) => vite.ssrLoadModule(`/src/${f}.ts`), read = (f) => { const b = gunzipSync(readFileSync(`public/map/${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const [{ parseMap }, { Terrain }, { playthings }, { beachThings }, { furnish }, { byHand }, monuments, { SIGHTS }] = await Promise.all(['world/data', 'world/terrain', 'world/playground', 'world/kasinonranta', 'world/yards', 'world/landmarks', 'world/monuments', 'game/sights'].map(load));
const map = parseMap(read('world.json.gz'), read('ground.bin.gz')), terrain = new Terrain(map);
const patches = playthings(terrain), things = [...patches, ...beachThings(), ...furnish(map.world, terrain, patches.flatMap((k) => k.spots))];
const points = things.flatMap((k) => k.spots.map(([x, z]) => [x, z])).concat(map.world.buildings.filter(byHand).flatMap((b) => b.o ?? b.p ?? []), map.world.stacks.map((s) => [s[0], s[1]]), map.world.shelters.map((s) => [s[0], s[1]]), monuments.SOLID.map((s) => [s.x, s.z]), monuments.LINES.flat(), SIGHTS.map((s) => [s.x, s.z]));
console.log(JSON.stringify(points.map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10])));
await vite.close(); process.exit(0);
