// Rides every junction of a finished map as a player would, and lists where the bike swings one way and straight back, goes round in a loop, or is told nothing useful by the signs.
//   AREA=otaniemi node tools/turns.mjs [how many to print of each]      THIRD=3 takes every third way      MAP_OUT=… looks at a map built elsewhere
//   AT='[[178,-326]]' SAVE=file.json rides only the junctions near these places and saves the lines ridden
// Slower than ride.mjs, and independent of the rules in `roads.ts`: run it after a change of how turns are chosen, and compare with the counts before.
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { createServer } from 'vite';

const id = process.env.AREA ?? 'lauttasaari', most = Number(process.argv[2] ?? 8), n = Number(process.env.SHARDS) || Math.max(1, Math.min(6, Math.floor(cpus().length / 2)));
if (process.send) {
  const vite = await createServer({ configFile: false, logLevel: 'error', cacheDir: 'node_modules/.vite-tools', server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' });
  const { passes } = await vite.ssrLoadModule('/tools/turns.ts'), done = passes(id, process.env.MAP_OUT ?? 'public/map', Number(process.env.SHARD), n, Number(process.env.THIRD ?? 1), process.env.AT && JSON.parse(process.env.AT));
  await new Promise((ok) => process.send(done, ok)); await vite.close(); process.exit(0);
}
const all = (await Promise.all(Array.from({ length: n }, (_, k) => new Promise((ok, no) => {
  const child = fork(process.argv[1], { env: { ...process.env, SHARD: String(k), SHARDS: String(n) }, execArgv: ['--max-old-space-size=6000'] }); let got; child.on('message', (m) => { got = m; }); child.on('exit', (c) => (got ? ok(got) : no(new Error(`a rider stopped with ${c}`))));
})))).flat().filter((p) => !p.rare);
const show = (what, list, value, where = (p) => p.at) => {
  const places = new Map(); for (const p of list) { const [x, z] = where(p), k = `${Math.round(x / 10)},${Math.round(z / 10)}`, was = places.get(k); if (!was || value(was) < value(p)) places.set(k, p); }
  console.log(`${what}: ${places.size} places`); for (const p of [...places.values()].sort((a, b) => value(b) - value(a)).slice(0, most)) { const [x, z] = where(p); console.log(`    ${value(p).toFixed(0).padStart(5)}  ${p.ask ?? 'nothing asked'}${p.late ? ', late' : ''}${p.sign ? `, "${p.sign}"` : ''}  at ${x.toFixed(1)}, ${z.toFixed(1)}`); }
};
if (process.env.SAVE) writeFileSync(process.env.SAVE, JSON.stringify(all));
// Places in `REAL` (junctions.ts) are as drawn there.
const on = all.filter((p) => !p.back && !p.known), asked = all.filter((p) => p.ask), told = asked.filter((p) => p.sign), to = (p) => p.sign.split('|')[0], spot = (p) => [p.x, p.z];
console.log(`${id}: ${all.length} passes`);
show('swings 70 degrees and straight back, nothing asked', on.filter((p) => !p.ask && p.sway >= 70), (p) => p.sway); show('swings 70 degrees and straight back, asked', on.filter((p) => p.ask && p.sway >= 70), (p) => p.sway);
show('turns over 200 degrees, nothing asked', on.filter((p) => !p.ask && p.about > 200), (p) => p.about); show('turns over 200 degrees, asked', on.filter((p) => p.ask && p.about > 200), (p) => p.about);
show('metres against the traffic', all.filter((p) => p.against > 3), (p) => p.against); show('centimetres into something solid', all.filter((p) => p.solid > 0.1), (p) => p.solid * 100); show('heading turns faster than 150 degrees a second', on.filter((p) => p.rate > 150), (p) => p.rate);
show('sign without a destination', told.filter((p) => /^(Side road|Path|Cycle path|Walkway)$/.test(to(p))), () => 1, spot); show('sign names the street one is on', told.filter((p) => p.here && !p.sign.split('|')[1] && (to(p) === p.here || to(p).endsWith(` to ${p.here}`))), () => 1, spot); show('sign says dead end', told.filter((p) => /dead end/.test(p.sign)), () => 1, spot);
