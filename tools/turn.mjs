// A place for a browser: at most `PLACES` at a time on this computer. Each holds 6 to 12 GB, and three beside a full test run filled memory and disk.
import { execFileSync } from 'node:child_process'; import { linkSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const PLACES = 2, alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Ends browsers of ours whose program was killed: launchd is their parent then, and each goes on drawing for nobody, with its gigabytes. */
function orphans() {
  try {
    for (const l of execFileSync('ps', ['-Axo', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n')) {
      const m = /^\s*(\d+)\s+1\s.*--headless=new.*--user-data-dir=(\S+)/.exec(l);
      if (m && !l.includes('--type=') && m[2].startsWith(tmpdir()) && /\/(both|page|look|alike|mem)-\w{6}$/.test(m[2])) { process.kill(Number(m[1])); setTimeout(() => rmSync(m[2], { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }), 3000); }
    }
  } catch { /* Only tidying up: never a reason to fail. */ }
}

let asked = null;
/** Waits for a free place, which this program then keeps to its end, however many browsers it opens one after another. The place of a program that was killed is taken over. */
export const turn = () => (asked ??= take());
async function take() {
  orphans(); for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.once(s, () => process.exit(1)); // so that what is done at the end is done then too
  // `ALONE=1`: for whoever measures times. It waits its turn like anyone, then takes every place; whoever comes later waits until it is done.
  const alone = !!process.env.ALONE, mine = join(tmpdir(), `helsinki-ride-browser-${process.pid}${alone ? '-alone' : ''}`), held = []; writeFileSync(mine, String(process.pid)); const since = statSync(mine).mtimeMs;
  process.once('exit', () => { for (const f of [mine, ...held]) rmSync(f, { force: true }); });
  for (let told = false; ; told = true) {
    // First come, first served: whoever has waited longer goes first, as many as there are places.
    let before = 0;
    for (const f of readdirSync(tmpdir())) {
      const m = /^helsinki-ride-browser-(\d+)(-alone)?$/.exec(f), pid = Number(m?.[1]); if (!pid || pid === process.pid) continue;
      if (!alive(pid)) { rmSync(join(tmpdir(), f), { force: true }); continue; }
      try { if (statSync(join(tmpdir(), f)).mtimeMs < since) before += m[2] ? PLACES : 1; } catch { /* Just taken away. */ }
    }
    for (let i = 0; i < PLACES && before < (alone ? 1 : PLACES); i++) {
      const place = join(tmpdir(), `helsinki-ride-browser.${i}`); if (held.includes(place)) continue;
      try { if (!alive(Number(readFileSync(place, 'utf8')))) rmSync(place, { force: true }); } catch { /* Free, or just being freed. */ }
      // A link comes with its content: nobody can read a place that is taken but still empty.
      try { linkSync(mine, place); } catch { continue; }
      held.push(place); if (alone && held.length < PLACES) continue;
      rmSync(mine, { force: true }); return;
    }
    if (!told) console.error(alone ? 'waits to have the computer alone' : 'waits for a browser to be free');
    await new Promise((ok) => setTimeout(ok, 1500));
  }
}
