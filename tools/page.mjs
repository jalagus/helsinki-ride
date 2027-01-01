// A Chrome of its own with one page, for tools that look at what the graphics card has made.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { end, mind } from './gently.ts';
import { turn } from './turn.mjs';

const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const game = process.env.GAME ?? 'http://localhost:5173', wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** A browser with one page for `work(send, run)`: whether it threw or the page complained, and what was said. `run(f, ...a)` calls a function in the page and gives its answer; `flags` go to the browser, `hear` gets each complaint at once. */
export async function inPage(work, flags = [], hear = () => {}) {
  await turn();
  const dir = mkdtempSync(join(tmpdir(), 'page-')), b = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', ...flags], { stdio: 'ignore' }), said = []; let failed = 0;
  const complain = (text) => { failed = 1; said.push(text.slice(0, 1500)); hear(text); console.error('page:', text.slice(0, 1500)); };
  process.once('exit', () => b.kill()); // never leave a browser behind
  try {
    const port = join(dir, 'DevToolsActivePort'); for (let i = 0; i < 100 && !existsSync(port); i++) await wait(100); await wait(200);
    const page = (await (await fetch(`http://127.0.0.1:${readFileSync(port, 'utf8').split('\n')[0]}/json`)).json()).find((t) => t.type === 'page'), ws = new WebSocket(page.webSocketDebuggerUrl), open = new Map(); let id = 0, dead = ''; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    await mind(dir, (why) => { dead = why; complain(why); for (const f of [...open.values()]) f({ error: { message: why } }); open.clear(); });
    ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { open.get(m.id)?.(m); open.delete(m.id); } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') complain(m.params.args.map((a) => a.value ?? a.description).join(' '));
      else if (m.method === 'Runtime.exceptionThrown') { const e = m.params.exceptionDetails; complain(`Nobody caught: ${e.exception?.description ?? e.text}`); } }; // a game loop that breaks off says nothing on the console
    const send = (method, params = {}) => new Promise((ok, no) => { if (dead) { no(new Error(dead)); return; } open.set(++id, (m) => (m.error ? no(new Error(m.error.message)) : ok(m.result))); ws.send(JSON.stringify({ id, method, params })); });
    const run = async (f, ...a) => { const r = await send('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
    await send('Runtime.enable'); await send('Page.enable'); if (await work(send, run)) failed = 1;
  } catch (e) { console.error(e.message ?? e); said.push(String(e.message ?? e)); failed = 1; }
  await end(b, dir); return { failed, said };
}
/** The same, and ends the program: with 1 if anything was wrong. */
export async function withPage(work) { process.exit((await inPage(work)).failed); }
