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
  const mine = join(tmpdir(), `helsinki-ride-browser-${process.pid}`); writeFileSync(mine, String(process.pid)); const since = statSync(mine).mtimeMs;
  for (let told = false; ; told = true) {
    // First come, first served: whoever has waited longer goes first, as many as there are places.
    const before = readdirSync(tmpdir()).filter((f) => {
      const pid = Number(/^helsinki-ride-browser-(\d+)$/.exec(f)?.[1]); if (!pid || pid === process.pid) return false;
      if (!alive(pid)) { rmSync(join(tmpdir(), f), { force: true }); return false; }
      try { return statSync(join(tmpdir(), f)).mtimeMs < since; } catch { return false; }
    }).length;
    for (let i = 0; i < PLACES && before < PLACES; i++) {
      const place = join(tmpdir(), `helsinki-ride-browser.${i}`);
      try { if (!alive(Number(readFileSync(place, 'utf8')))) rmSync(place, { force: true }); } catch { /* Free, or just being freed. */ }
      // A link comes with its content: nobody can read a place that is taken but still empty.
      try { linkSync(mine, place); } catch { continue; }
      rmSync(mine, { force: true }); process.once('exit', () => rmSync(place, { force: true })); return;
    }
    if (!told) console.error('waits for a browser to be free');
    await new Promise((ok) => setTimeout(ok, 1500));
  }
}
