// Draws all finished maps together into public/map/sketch.bin.gz: what the map screen shows, and what one sees of a place until it has been built.
//   node tools/sketch.mjs      after every change to a map file; MAP_OUT=… takes the maps from elsewhere and writes there
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createServer } from 'vite';

const maps = process.env.MAP_OUT ?? 'public/map', to = `${maps}/sketch.bin.gz`;
const vite = await createServer({ configFile: false, logLevel: 'error', cacheDir: 'node_modules/.vite-tools', server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' });
try {
  const { make } = await vite.ssrLoadModule('/tools/sketch.ts'), file = make((f) => { const b = gunzipSync(readFileSync(`${maps}/${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }), small = gzipSync(file, { level: 9 });
  if (existsSync(to)) chmodSync(to, 0o644); writeFileSync(to, small); console.log(`${to}: ${(small.length / 1024).toFixed(0)} KB, ${(file.length / 1024).toFixed(0)} KB unpacked`);
} finally { await vite.close(); }
