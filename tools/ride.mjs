// Rides every street and path of a finished map, through every junction both ways, walks all steps, and lists where something is in the way, where the bike jumps and where it is too steep.
//   AREA=otaniemi node tools/ride.mjs [how many to print of each]      MAP_OUT=… looks at a map built elsewhere
//   AREA=world MAP_OUT=public/world PART=-4900,-2700,-3600,-1400 node tools/ride.mjs      only what lies between two corners (x, z, x, z); EVERY=10 rides every tenth way
// Takes some minutes, on several processors (SHARDS=…, about 1 GB each for the world), and says how far it is. Ends with 1 if the rider is stopped by, or led through, anything solid.
import { fork } from 'node:child_process';
import { cpus } from 'node:os';
import { clearInterval, setInterval } from 'node:timers';
import { createServer } from 'vite';

const id = process.env.AREA ?? 'lauttasaari', most = Number(process.argv[2] ?? 6), maps = process.env.MAP_OUT ?? 'public/map';
const only = { part: process.env.PART?.split(',').map(Number), every: Number(process.env.EVERY) || 1 }; if (only.part && (only.part.length !== 4 || only.part.some(Number.isNaN))) { console.error('PART wants four numbers: x,z,x,z'); process.exit(2); }
if (process.send) {
  const vite = await createServer({ configFile: false, logLevel: 'error', cacheDir: 'node_modules/.vite-tools', server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' });
  const { rideAll } = await vite.ssrLoadModule('/tools/riding.ts'), done = rideAll(id, maps, Number(process.env.SHARD), Number(process.env.SHARDS), only, (...far) => process.send({ far }));
  await new Promise((ok) => process.send(done, ok)); await vite.close(); process.exit(0);
}
// What must never happen, and then what is for the eye.
const FAULTS = ['in house', 'through', 'retaining wall', 'wet', 'low bridge', 'never done', 'stops', 'set down', 'steps blocked', 'trainer', 'ledge', 'hook'], n = Number(process.env.SHARDS) || Math.max(1, Math.min(8, cpus().length - 3));
// One that breaks off costs its own part only, and is told at the end.
let broken = 0; const far = [], t0 = Date.now(), minutes = (ms) => (ms / 60_000).toFixed(ms < 600_000 ? 1 : 0);
const clock = setInterval(() => { const [done, all, km] = [0, 1, 2].map((i) => far.reduce((s, f) => s + f[i], 0)); if (done) console.error(`${Math.floor((100 * done) / all)} % of the ways, ${km.toFixed(0)} km, ${minutes(Date.now() - t0)} min, about ${minutes(((Date.now() - t0) * (all - done)) / done)} to go`); }, 20_000); const lost = (k, c) => { broken++; console.log(`BROKEN rider ${k} of ${n} stopped with ${c}: its ways are not checked`); return { hits: [], km: 0, flights: 0, slopes: [0, 0, 0, 0] }; };
const parts = await Promise.all(Array.from({ length: n }, (_, k) => new Promise((ok) => {
  const child = fork(process.argv[1], { env: { ...process.env, SHARD: String(k), SHARDS: String(n) }, execArgv: ['--max-old-space-size=6000'] }); let got; child.on('message', (m) => { if (m.far) far[k] = m.far; else got = m; }); child.on('exit', (c) => (got ? ok(got) : ok(lost(k, c))));
})));
clearInterval(clock);
// Less than a hand's breadth is brushing past, and so is a kerb.
const all = new Map(); for (const h of parts.flatMap((p) => p.hits)) { if ((h.k.startsWith('through') && h.v < 0.1) || (h.k.startsWith('ledge') && Math.abs(h.v) < 0.25)) continue; const key = `${h.k}|${Math.round(h.x / 6)},${Math.round(h.z / 6)}`, was = all.get(key); if (!was || Math.abs(h.v) > Math.abs(was.v)) all.set(key, h); }
const kinds = Object.groupBy(all.values(), (h) => h.k), bad = (k) => FAULTS.some((f) => k.startsWith(f)); let faults = 0;
console.log(`${id}${only.part ? ` between ${only.part.join(', ')}` : ''}${only.every > 1 ? `, every ${only.every}th way` : ''}: ${parts.reduce((s, p) => s + p.km, 0).toFixed(0)} km ridden, ${parts.reduce((s, p) => s + p.flights, 0)} flights of steps walked, slope of the steepest hundredth ${Math.max(...parts.map((p) => p.slopes[2])).toFixed(1)} %`);
for (const k of Object.keys(kinds).sort((a, b) => bad(b) - bad(a) || a.localeCompare(b))) {
  if (bad(k)) faults += kinds[k].length; console.log(`${bad(k) ? 'FAULT' : 'LOOK'} ${k}: ${kinds[k].length}`);
  for (const h of kinds[k].sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, most)) console.log(`    ${String(h.v).padStart(7)}  ${h.n}  at ${h.x}, ${h.z}`);
}
console.log(`${faults} faults${broken ? `, ${broken} of ${n} parts not checked` : ''}`); process.exit(faults || broken ? 1 : 0);
