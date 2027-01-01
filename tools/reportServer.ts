// Part of the dev server: keeps the spots reported in the game in `reports/`, one .json and one .jpg each. `tools/reports.mjs` reads them.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { ID, type Spot } from '../src/report/spot.ts';

const MOST = 12e6; // bytes of a report
const PICTURE = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/;

export function listed(dir: string): Spot[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json') && ID.test(f.slice(0, -5))).sort().reverse().flatMap((f) => { try { return [JSON.parse(readFileSync(join(dir, f), 'utf8')) as Spot]; } catch { return []; } });
}
const body = (q: IncomingMessage) => new Promise<string>((ok, no) => { const l: Buffer[] = []; let n = 0; q.on('data', (b: Buffer) => { n += b.length; if (n > MOST) { no(new Error('too large')); q.destroy(); } else l.push(b); }); q.on('end', () => ok(Buffer.concat(l).toString('utf8'))); q.on('error', no); });

/** Answers what is asked under `/reports`. */
export async function answer(dir: string, q: IncomingMessage, r: ServerResponse) {
  const end = (code: number, what?: unknown) => { r.statusCode = code; r.setHeader('cache-control', 'no-store'); if (what !== undefined) r.setHeader('content-type', 'application/json'); r.end(what === undefined ? undefined : JSON.stringify(what)); };
  // Other pages open in the same browser can send requests here too; they have no business with it.
  const from = q.headers['sec-fetch-site']; if (from && from !== 'same-origin' && from !== 'none') { end(403); return; }
  const name = (q.url ?? '/').split('?')[0].slice(1), id = name.replace(/\.jpg$/, '');
  if (!name) { if (q.method === 'GET') end(200, listed(dir)); else end(405); return; }
  // A lost card, with the last orders it was given (`src/gpu/core/recorder.ts`): all go into one file.
  if (name === 'hang' && q.method === 'POST') { try { const said = await body(q); mkdirSync(dir, { recursive: true }); appendFileSync(join(dir, 'hangs.log'), `== ${new Date().toISOString()} ${said}\n`); end(204); } catch { end(400); } return; }
  if (!ID.test(id)) { end(404); return; }
  const text = join(dir, `${id}.json`), picture = join(dir, `${id}.jpg`);
  if (q.method === 'GET') { if (name === id || !existsSync(picture)) { end(404); return; } r.setHeader('content-type', 'image/jpeg'); r.setHeader('cache-control', 'no-store'); r.end(readFileSync(picture)); return; }
  if (q.method === 'DELETE') { rmSync(text, { force: true }); rmSync(picture, { force: true }); end(204); return; }
  if (q.method !== 'PUT' || !q.headers['content-type']?.startsWith('application/json')) { end(405); return; }
  try {
    const { spot, picture: p } = JSON.parse(await body(q)) as { spot: Spot; picture?: string }, data = p === undefined ? null : PICTURE.exec(p)?.[1];
    if (spot?.id !== id || data === undefined) { end(400); return; }
    // What came of a report is decided in the project, so a page that was open meanwhile does not undo it.
    const was = existsSync(text) ? JSON.parse(readFileSync(text, 'utf8')) as Spot : null, now = { ...spot, outcome: was?.outcome, answer: was?.answer };
    mkdirSync(dir, { recursive: true }); if (data) writeFileSync(picture, Buffer.from(data, 'base64')); writeFileSync(text, `${JSON.stringify(now, null, 1)}\n`); end(204);
  } catch { end(400); }
}

export const reportServer = (): Plugin => ({ name: 'reports', apply: 'serve', configureServer(s) { const dir = join(s.config.root, 'reports'); s.watcher.unwatch(dir); s.middlewares.use('/reports', (q, r) => { void answer(dir, q, r); }); } });
