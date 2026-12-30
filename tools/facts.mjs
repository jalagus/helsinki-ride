// Works out what the game must know of the whole world before it has it: facts.json.gz beside the blocks (src/world/facts.ts). Run it last, after tools/map/merge.py.
//   node tools/facts.mjs      WORLD_OUT=… is the folder of the world, MAP_OUT=… that of the maps
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const world = process.env.WORLD_OUT ?? 'public/world', maps = process.env.MAP_OUT ?? 'public/map', from = performance.now();
const vite = await createServer({ configFile: false, logLevel: 'error', cacheDir: 'node_modules/.vite-tools', server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' });
try {
  const { facts } = await vite.ssrLoadModule('/tools/facts.ts'), f = facts(maps, world), small = gzipSync(JSON.stringify(f), { level: 9 }); writeFileSync(`${world}/facts.json.gz`, small);
  console.log(`${world}/facts.json.gz: ${(small.length / 1024).toFixed(0)} KB, ${((performance.now() - from) / 1000).toFixed(1)} s`, { bike: f.shut.bike.length, foot: f.shut.foot.length, car: f.shut.car.length, homes: f.homes.length, piers: f.piers.length, canopies: f.canopies.length, views: Object.keys(f.views).length, rim: Object.keys(f.rim).length });
} finally { await vite.close(); }
