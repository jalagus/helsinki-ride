// Ends a browser of ours so that the graphics card is done with it first. Killed in the midst of drawing, one in some 250 hung the whole card ("The card hangs" in docs/webgpu.md).
import type { ChildProcess } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** One order to a page or to the browser itself; whatever goes wrong, two seconds are enough. */
const tell = (url: string, method: string, params = {}) => Promise.race([wait(2000), new Promise<void>((ok) => { const ws = new WebSocket(url); ws.onopen = () => ws.send(JSON.stringify({ id: 1, method, params })); ws.onmessage = ws.onerror = ws.onclose = () => { ok(); try { ws.close(); } catch { /* gone already */ } }; })]);

/** `dir` is the browser's profile, where it wrote its port; it is removed. */
export async function end(b: ChildProcess, dir: string) {
  const gone = b.exitCode !== null || b.signalCode !== null ? Promise.resolve() : new Promise<void>((ok) => { b.once('exit', () => ok()); });
  try {
    const [port, path] = readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n'), pages = (await (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(2000) })).json() as { type: string; webSocketDebuggerUrl: string }[]).filter((p) => p.type === 'page');
    // No new frames, then time for those under way. Another page would be cleaner, but its errors would count as the game's.
    await Promise.all(pages.map((p) => tell(p.webSocketDebuggerUrl, 'Runtime.evaluate', { expression: 'window.requestAnimationFrame = window.setTimeout = () => 0; 1' }))); await wait(500);
    await tell(`ws://127.0.0.1:${port}${path}`, 'Browser.close');
  } catch { /* It never came up, or is gone already. */ }
  await Promise.race([gone, wait(5000)]); if (b.exitCode === null && b.signalCode === null) { b.kill(); await Promise.race([gone, wait(5000)]); }
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

/** Tells `gone` when a page of this browser has crashed, mostly for want of memory: it answers nothing more, and whoever asks would wait for good. */
export async function mind(dir: string, gone: (why: string) => void = (why) => { console.error(why); process.exit(1); }) {
  const [port, path] = readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n'), ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  ws.onmessage = ({ data }) => { const m = JSON.parse(String(data)); if (m.method === 'Target.targetCrashed') gone(`The page has crashed: ${m.params.status} ${m.params.errorCode}`); };
  await new Promise<void>((ok) => { ws.onopen = () => { ws.send(JSON.stringify({ id: 1, method: 'Target.setDiscoverTargets', params: { discover: true } })); ok(); }; ws.onerror = () => ok(); });
}
