// From the finished sheets in public/map to the one world in public/world: everything that comes after tools/map/build.py. Takes about two minutes.
//   node tools/join.mjs [sheets that changed…]      without names all of them
// The world is made aside and copied in whole at the end, so that a step that fails leaves the old one as it was.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SHEETS = ['lauttasaari', 'kuusisaari', 'munkkiniemi', 'otaniemi', 'leppavaara', 'tapiola'], named = process.argv.slice(2), /* Those that have been built. */ sheets = named.length ? named : SHEETS.filter((s) => existsSync(`public/map/${s === 'lauttasaari' ? '' : `${s}/`}world.json.gz`)), wrong = named.filter((n) => !SHEETS.includes(n)); if (wrong.length) { console.error(`No such sheet: ${wrong.join(', ')}`); process.exit(1); }
const made = mkdtempSync(join(tmpdir(), 'world-')), env = { ...process.env, WORLD_OUT: made }, t0 = Date.now();
const run = (what, command, ...args) => new Promise((ok, no) => {
  const p = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'] }); let said = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { said += d; });
  p.on('error', no); p.on('exit', (code) => (code ? no(new Error(`${what} stopped with ${code}:\n${said.slice(-3000)}`)) : (console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)} s  ${what}`), ok())));
});
try {
  await Promise.all(sheets.map((s) => run(`posts, lamps, signs and lights of ${s}`, 'node', 'tools/settle.mjs', s)));
  await run('sheets joined and cut into blocks', 'uv', 'run', '-q', 'tools/map/merge.py');
  await run('facts about the whole', 'node', '--max-old-space-size=8000', 'tools/facts.mjs');
  await run('the rough world', 'node', '--max-old-space-size=8000', 'tools/sketch.mjs');
  const to = 'public/world', count = (d) => (existsSync(`${d}/blocks`) ? readdirSync(`${d}/blocks`).length : 0); if (!count(made)) throw new Error('No blocks were made.');
  console.log(`${count(to)} blocks before, ${count(made)} now`); rmSync(to, { recursive: true, force: true }); cpSync(made, to, { recursive: true });
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { rmSync(made, { recursive: true, force: true }); }
