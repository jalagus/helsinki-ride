// Does the graphics card hold? Stands still where it was reset most often ("The card hangs" in docs/webgpu.md), half an hour with the new graphics and half an hour with the old ones in turns, and adds up seconds and resets. Alone on the computer: close other browsers, films and games, and let nothing else of this project run.
//   node tools/hold.mjs [hours] [folder]     4 hours and /tmp/helsinki-ride-hold, if not told otherwise; starts the dev server itself if none answers (GAME= for another). Ctrl-C ends it, and what was counted by then stays
//   QUALITIES=medium,high (the default) says which, one after the other; MINUTES=30 how long each stands; ONLY=new or ONLY=old leaves the other out
// Leaves hold.log (all that happened, each minute how full the swap is and which other programs keep the card busy) and hold.json (every stand) there. After a reset the next stand begins in a new browser.
// What a quiet run shows: at one reset in an hour, one quiet hour comes about once in three times by luck, three quiet hours once in twenty.
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.ALONE ??= '1'; const { game, inPage, wait } = await import('./page.mjs');
const [, , hours = '4', folder = '/tmp/helsinki-ride-hold'] = process.argv, MINUTES = Number(process.env.MINUTES ?? 30), qualities = (process.env.QUALITIES ?? 'medium,high').split(','), kinds = process.env.ONLY ? [process.env.ONLY] : ['new', 'old'];
if (!(Number(hours) > 0) || !(MINUTES > 0) || kinds.some((k) => k !== 'new' && k !== 'old') || qualities.some((q) => !['low', 'medium', 'high', 'ultra'].includes(q))) { console.error('node tools/hold.mjs [hours] [folder]; QUALITIES=low,medium,high,ultra MINUTES=30 ONLY=new|old'); process.exit(2); }
const PLACE = { eye: [-7324.9, 60, -14207.1], look: [-7224.9, 0, -14107.1], fov: 60 }, HOUR = 13.6, REPORTS = '/Library/Logs/DiagnosticReports', stands = [];
mkdirSync(folder, { recursive: true }); const say = (text) => { const line = `${new Date().toLocaleTimeString('en-GB')} ${text}`; console.log(line); appendFileSync(join(folder, 'hold.log'), `${line}\n`); };
const told = (f, ...a) => { try { return execFileSync(f, a, { encoding: 'utf8', maxBuffer: 1 << 26 }); } catch { return ''; } };

/** What macOS wrote about resets of the card. */
const reports = () => { try { return readdirSync(REPORTS).filter((f) => f.startsWith('gpuEvent')); } catch { return []; } };
const reason = (f) => { try { const a = JSON.parse(readFileSync(join(REPORTS, f), 'utf8').split('\n').slice(1).join('\n')).analysis; return `${a.restart_reason_desc} (${a.restart_reason}, guilty_dm ${a.guilty_dm}, signature ${a.signature})`; } catch { return 'not readable'; } };
/** How full the swap is, and whose graphics processes are busy besides ours. */
function around() {
  const busy = told('ps', '-axo', 'pid=,%cpu=,command=').split('\n').filter((l) => l.includes('--type=gpu-process')).map((l) => /^\s*(\d+)\s+([\d.]+)/.exec(l)?.concat(/user-data-dir=\S*\/(page-\w+)/.exec(l)?.[1] ?? '')).filter((m) => m && Number(m[2]) > 1 && !m[3]);
  return `swap ${/used = (\S+)/.exec(told('sysctl', '-n', 'vm.swapusage'))?.[1] ?? '?'}${busy.length ? `, others on the card: ${busy.map((m) => `${m[1]} (${m[2]} %)`).join(', ')}` : ''}`;
}

const answers = () => fetch(game).then((r) => r.ok, () => false);
if (!(await answers())) {
  if (process.env.GAME) { console.error(`Nothing answers at ${game}.`); process.exit(2); }
  say('starts the dev server'); const s = spawn('npm', ['run', 'dev'], { cwd: join(dirname(fileURLToPath(import.meta.url)), '..'), stdio: 'ignore', detached: true }); process.once('exit', () => { try { process.kill(-s.pid); } catch { /* gone already */ } });
  for (let i = 0; !(await answers()); i++) { if (i > 60) { console.error('The dev server does not start: try `npm run dev`.'); process.exit(2); } await wait(1000); }
}

async function stand(quality, kind) {
  const before = new Set(reports()), one = { quality, kind, from: new Date().toISOString(), seconds: 0, frames: 0, lost: null, reports: [] }; let began = 0;
  const { said } = await inPage(async (send, run) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 570, deviceScaleFactor: 1.25, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('settings.v3', ${JSON.stringify(JSON.stringify({ mode: 'road', quality, fitted: true, life: false }))}); window.frames_ = 0; window.lost_ = null;
      const ask = window.GPUAdapter?.prototype.requestDevice; if (ask) GPUAdapter.prototype.requestDevice = async function (...a) { const d = await ask.apply(this, a); void d.lost.then((w) => { if (w.reason !== 'destroyed') window.lost_ ??= w.message; }); return d; };
      window.addEventListener('webglcontextlost', () => { window.lost_ ??= 'the WebGL context was lost'; }, true);` });
    await send('Page.navigate', { url: `${game}/?${kind === 'new' ? 'gpu=1&floor' : 'webgl'}` });
    for (let i = 0; !(await run(() => !!document.querySelector('.places button') && !!window.game?.trams).catch(() => false)); i++) { if (i > 1000) throw new Error('the game does not start'); await wait(300); }
    await run((place, hour) => {
      [...document.querySelectorAll('button')].find((b) => b.matches('.places [aria-current=true]')).click(); const g = window.game; g.daylight = 'x'; g.measure = () => {}; g.pixels = 1.25; g.resize(); g.life.amount = 0; g.fixed = place; g.setHour(hour);
      const count = () => { window.frames_++; window.requestAnimationFrame(count); }; window.requestAnimationFrame(count);
    }, PLACE, HOUR);
    const is = await run(() => window.game.drawing?.name ?? 'webgl'); if (is !== (kind === 'new' ? 'webgpu' : 'webgl')) throw new Error(`${is} draws instead of the ${kind} graphics`);
    began = Date.now(); say(`${quality}, ${kind} graphics: stands. ${around()}`);
    for (let i = 1; !one.lost && Date.now() - began < MINUTES * 60_000; i++) { await wait(1000); const now = await Promise.race([run(() => [window.lost_, window.frames_]), wait(20_000)]); if (!now) { one.lost = 'the page stopped answering'; break; } [one.lost, one.frames] = now; one.seconds = Math.round((Date.now() - began) / 1000); if (i % 60 === 0) appendFileSync(join(folder, 'hold.log'), `  ${one.seconds} s, ${one.frames} frames, ${around()}\n`); }
    if (one.lost) await wait(5000); // until the report is written
    return false;
  }).catch((e) => ({ said: [String(e.message ?? e)] }));
  // The browser itself may be gone with the card.
  if (began && !one.lost && one.seconds < MINUTES * 60 - 5) one.lost = said.at(-1) ?? 'the page stopped answering'; if (!began) one.failed = said.at(-1) ?? 'did not start';
  one.reports = reports().filter((f) => !before.has(f)).map((f) => ({ file: f, reason: reason(f) })); stands.push(one); writeFileSync(join(folder, 'hold.json'), JSON.stringify(stands, null, 1));
  if (one.failed) say(`${quality}, ${kind} graphics: did not start: ${one.failed}`); else say(`${quality}, ${kind} graphics: ${one.seconds} s, ${one.frames} frames, ${one.lost ? `LOST: ${one.lost.split('\n')[0]}` : 'held'}`); for (const r of one.reports) say(`  ${r.file}: ${r.reason}`);
  return !one.failed;
}
function sums() {
  say('graphics, quality: seconds, resets'); for (const k of kinds) for (const q of qualities) { const of = stands.filter((s) => s.kind === k && s.quality === q && !s.failed); if (of.length) say(`  ${k}, ${q}: ${of.reduce((n, s) => n + s.seconds, 0)} s, ${of.filter((s) => s.lost).length} lost, ${of.reduce((n, s) => n + s.reports.length, 0)} reports of the system`); }
}
process.once('SIGINT', () => { sums(); process.exit(130); });

say(`${hours} h into ${folder}; up${told('uptime').split(' up')[1]?.split(', load')[0]?.replace(/,\s+\d+ users?/, '') ?? ' ?'}; ${told('sw_vers', '-productVersion').trim()}; ${around()}`);
let wrong = 0; const stood = () => stands.reduce((n, s) => n + s.seconds, 0);
for (let i = 0; stood() < Number(hours) * 3600 - 5 && wrong < 3; i++) { const kind = kinds[i % kinds.length], quality = qualities[Math.floor(i / kinds.length) % qualities.length]; if (await stand(quality, kind)) wrong = 0; else wrong++; }
sums(); process.exit(stands.some((s) => s.lost) || wrong ? 1 : 0);
