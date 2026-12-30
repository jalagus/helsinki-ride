// Spots reported in the game (B while riding or walking), kept in reports/.
//   node tools/reports.mjs                         lists those nobody has looked into yet; `all` lists every one
//   node tools/reports.mjs look <id>               takes the same picture in the game as it is now: reports/<id>-now0.png (needs `npm run dev` and Chrome)
//   node tools/reports.mjs close <id> fixed "…"    notes what came of it; the game shows it to whoever reported it
//   node tools/reports.mjs close <id> no-fault "…"
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), dir = process.env.REPORTS ?? join(here, '..', 'reports'), [what = 'open', id, outcome, answer] = process.argv.slice(2);
const ID = /^\d{8}-\d{6}-\d{3}$/, file = (i) => join(dir, `${i}.json`), read = (i) => JSON.parse(readFileSync(file(i), 'utf8'));
const stop = (text) => { console.error(text); process.exit(1); }, one = () => { if (!ID.test(id ?? '') || !existsSync(file(id))) stop(`No report ${id ?? ''}. Without anything after it, this tool lists them.`); return read(id); };

if (what === 'open' || what === 'all') {
  const all = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json') && ID.test(f.slice(0, -5))).sort().map((f) => read(f.slice(0, -5))) : [], l = what === 'all' ? all : all.filter((s) => !s.outcome);
  if (!l.length) console.log(what === 'all' ? 'No reports.' : 'No open reports.');
  for (const s of l) {
    console.log(`${s.id}  ${s.area === 'world' ? '' : `${s.area}'s own metres, `}${s.street ?? 'off the road'}, ${s.walking ? 'on foot' : 'riding'} at [${s.x}, ${s.z}]${s.outcome ? `  (${s.outcome}: ${s.answer})` : ''}`);
    console.log(`  says: ${JSON.stringify(s.note ?? '')}`);
    console.log(`  looks from [${s.camera.x}, ${s.camera.y}, ${s.camera.z}]${s.ground ? ` at the ground at [${s.ground}]` : ', not at the ground'}; ${s.hour.toFixed(1)} h, ${s.quality}, version ${s.version}`);
    console.log(`  picture: ${relative(process.cwd(), join(dir, `${s.id}.jpg`))}`);
  }
} else if (what === 'look') {
  const s = one(); process.exit(spawnSync(process.execPath, [join(here, 'look.mjs'), join(dir, `${s.id}-now`), JSON.stringify([s.look]), s.quality, s.area], { stdio: 'inherit' }).status ?? 1);
} else if (what === 'close') {
  const s = one(), as = { fixed: 'fixed', 'no-fault': 'no fault' }[outcome]; if (!as || !answer) stop('Say `fixed` or `no-fault`, and in a sentence what was done or why nothing is wrong.');
  writeFileSync(file(id), `${JSON.stringify({ ...s, outcome: as, answer }, null, 1)}\n`); console.log(`${id}: ${as}`);
} else stop('Say `open`, `all`, `look <id>` or `close <id> fixed|no-fault "…"`.');
