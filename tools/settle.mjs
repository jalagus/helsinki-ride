// Places street furniture, signs and traffic lights of the finished sheets: public/map/…/settled.json.gz, which tools/map/merge.py puts on the blocks.
//   node tools/settle.mjs [area …]      after every change to a map file, before merge.py; MAP_OUT=… takes the maps from elsewhere and writes there
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const maps = process.env.MAP_OUT ?? 'public/map', open = (f) => { const b = gunzipSync(readFileSync(f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const vite = await createServer({ configFile: false, logLevel: 'error', cacheDir: 'node_modules/.vite-tools', server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' });
try {
  const { settled, short } = await vite.ssrLoadModule('/tools/settle.ts'), { AREAS } = await vite.ssrLoadModule('/src/areas/index.ts'), wanted = process.argv.slice(2);
  for (const { id, path } of AREAS) {
    if (wanted.length ? !wanted.includes(id) : !existsSync(`${maps}/${path}world.json.gz`)) continue; const from = performance.now(), s = settled(id, open(`${maps}/${path}world.json.gz`), open(`${maps}/${path}ground.bin.gz`)), to = `${maps}/${path}settled.json.gz`, small = gzipSync(JSON.stringify(s, short), { level: 9 });
    if (existsSync(to)) chmodSync(to, 0o644); writeFileSync(to, small); console.log(`${to}: ${(small.length / 1024).toFixed(0)} KB, ${((performance.now() - from) / 1000).toFixed(1)} s`, Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.length])));
  }
} finally { await vite.close(); }
