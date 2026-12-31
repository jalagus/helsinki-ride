// A headless browser for tests that need a graphics card: shaders are only seen to be right where they run.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What an empty page says to an expression. WebGPU is there only for pages from a safe place, which localhost is. `files` are scripts the page may import, by the name it asks for. */
export async function ask(expression: string, files: Readonly<Record<string, string>> = {}): Promise<unknown> {
  const server = createServer((q, a) => { const file = files[q.url ?? '']; a.setHeader('content-type', file ? 'text/javascript' : 'text/html'); a.end(file ? readFileSync(file) : '<!doctype html>'); }); await new Promise<void>((ok) => { server.listen(0, '127.0.0.1', ok); });
  const dir = mkdtempSync(join(tmpdir(), 'shaders-')), b = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--enable-gpu', '--ignore-gpu-blocklist', `http://localhost:${(server.address() as AddressInfo).port}/`], { stdio: 'ignore' });
  try {
    const port = join(dir, 'DevToolsActivePort'); for (let i = 0; i < 150 && !existsSync(port); i++) await wait(100); await wait(500);
    const pages = await (await fetch(`http://127.0.0.1:${readFileSync(port, 'utf8').split('\n')[0]}/json`)).json() as { type: string; webSocketDebuggerUrl: string }[], ws = new WebSocket(pages.find((p) => p.type === 'page')!.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }); const said = new Promise<string>((ok) => { ws.onmessage = (e) => ok(String(e.data)); });
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); const { result } = JSON.parse(await said); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description); return result.result.value;
  } finally { await new Promise<void>((ok) => { b.once('exit', () => ok()); b.kill(); setTimeout(ok, 5000); }); server.close(); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); }
}
