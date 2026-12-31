// Draws the world roughly, from its blocks: sketch.bin.gz has all of it, which the map screen shows and which is seen from kilometres away, and sketch/ has squares of 1200 m, seen until the blocks there have been built.
//   node tools/sketch.mjs      after tools/facts.mjs; WORLD_OUT=… is the folder of the world
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createServer } from 'vite';

const world = process.env.WORLD_OUT ?? 'public/world', from = performance.now(), kb = (n) => `${(n / 1024).toFixed(0)} KB`;
const vite = await createServer({ configFile: false, logLevel: 'error', cacheDir: 'node_modules/.vite-tools', server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' });
try {
  const { tileOf, Whole, writeSketch } = await vite.ssrLoadModule('/tools/sketch.ts'), { FolderBlocks } = await vite.ssrLoadModule('/tools/folder.ts'), { tileName } = await vite.ssrLoadModule('/src/world/sketch.ts');
  const blocks = new FolderBlocks(world), whole = new Whole(blocks, JSON.parse(gunzipSync(readFileSync(`${world}/facts.json.gz`)).toString())); let all = 0, most = 0, n = 0;
  rmSync(`${world}/sketch`, { recursive: true, force: true }); mkdirSync(`${world}/sketch`);
  for (const [i, j] of whole.wanted()) { const t = tileOf(blocks, i, j); if (!t) continue; whole.add(i, j, t); const small = gzipSync(writeSketch(t.sketch), { level: 9 }); writeFileSync(`${world}/sketch/${tileName(i, j)}.bin.gz`, small); all += small.length; most = Math.max(most, small.length); n++; }
  const file = writeSketch(whole.done()), small = gzipSync(file, { level: 9 }); writeFileSync(`${world}/sketch.bin.gz`, small);
  console.log(`${world}/sketch.bin.gz: ${kb(small.length)}, ${kb(file.length)} unpacked; ${n} squares, ${kb(all)}, ${kb(most)} at most; ${((performance.now() - from) / 1000).toFixed(0)} s, ${(process.resourceUsage().maxRSS / 1048576).toFixed(1)} GB`);
} finally { await vite.close(); }
