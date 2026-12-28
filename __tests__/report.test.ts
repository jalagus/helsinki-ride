// Reporting a spot from the game: what is written down, and how the dev server keeps it.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { ID, idOf, issueOf, type Spot, timeOf, viewOf } from '../src/report/spot';
import { folder } from '../src/report/store';
import { answer } from '../tools/reportServer';

const view = viewOf({ x: 10, y: 7, z: 20 }, { x: 0, y: -0.6, z: 0.8 }, 55, 13.6, () => 1);
const spot: Spot = { id: idOf(new Date('2026-12-27T22:15:03.042Z')), area: 'munkkiniemi', street: 'Laajalahdentie', walking: true, x: 10, y: 1, z: 20, heading: 0, hour: 13.6, quality: 'ultra', screen: [1800, 1000], version: 'abc', ...view };
const JPG = 'data:image/jpeg;base64,/9j/4AAQ';

it('writes down where the camera is, where it looks, and the same view for look.mjs', () => {
  expect(spot.id).toBe('20261227-221503-042'); expect(spot.id).toMatch(ID); expect(timeOf(spot.id).toISOString()).toBe('2026-12-27T22:15:03.042Z');
  expect(view.camera).toEqual({ x: 10, y: 7, z: 20, turn: 0, tilt: expect.closeTo(-0.6435, 3), fov: 55 });
  expect(view.ground![0]).toBeCloseTo(10, 1); expect(Math.abs(view.ground![1] - 28)).toBeLessThan(0.5);
  // x, z, height above the ground, then a point 20 m ahead with its own, hour and field of view.
  expect(view.look).toEqual([10, 20, 6, 10, 36, -6, 13.6, 55]);
  expect(viewOf({ x: 0, y: 2, z: 0 }, { x: 0, y: 0.6, z: 0.8 }, 55, 12, () => 0).ground).toBeNull();
});

it('makes an issue that says everything, whatever is in the note', () => {
  const u = new URL(issueOf({ ...spot, note: 'A & B # <c>' })); expect(u.host).toBe('github.com'); expect(u.searchParams.get('body')).toMatch(/^A & B # <c>\n/); expect(u.searchParams.get('body')).toContain(`"id": "${spot.id}"`);
});

describe('the dev server', () => {
  let dir = ''; beforeEach(() => { dir = join(mkdtempSync(join(tmpdir(), 'reports-')), 'reports'); }); afterEach(() => rmSync(join(dir, '..'), { recursive: true }));
  const ask = async (path: string, init: RequestInit = {}) => {
    const q = Object.assign(Readable.from(init.body ? [Buffer.from(init.body as string)] : []), { url: path.replace(/^\/reports/, '') || '/', method: init.method ?? 'GET', headers: (init.headers ?? {}) as Record<string, string> });
    const got = { code: 200, body: undefined as unknown, type: '' }; await answer(dir, q as unknown as IncomingMessage, { set statusCode(c: number) { got.code = c; }, setHeader: (k: string, v: string) => { if (k === 'content-type') got.type = v; }, end: (b?: unknown) => { got.body = b; } } as unknown as ServerResponse);
    return { ok: got.code < 300, status: got.code, type: got.type, json: async () => JSON.parse(got.body as string) as unknown, body: got.body };
  };
  const put = (id: string, body: unknown, headers: Record<string, string> = { 'content-type': 'application/json' }) => ask(`/reports/${id}`, { method: 'PUT', headers, body: JSON.stringify(body) });

  it('keeps a spot and its picture, takes notes, and forgets it', async () => {
    const s = folder(ask as unknown as typeof fetch); expect(await s.list()).toEqual([]);
    expect((await put(spot.id, { spot, picture: JPG })).status).toBe(204); expect(readFileSync(join(dir, `${spot.id}.jpg`))).toEqual(Buffer.from('/9j/4AAQ', 'base64')); expect((await ask(`/reports/${spot.id}.jpg`)).type).toBe('image/jpeg');
    await s.save({ ...spot, note: 'The kerb floats' }); expect((await s.list())[0].note).toBe('The kerb floats'); expect(existsSync(join(dir, `${spot.id}.jpg`))).toBe(true);
    const later = { ...spot, id: '20261228-000000-000' }; await s.save(later); expect((await s.list()).map((q) => q.id)).toEqual([later.id, spot.id]);
    await s.remove(spot.id); expect((await s.list()).map((q) => q.id)).toEqual([later.id]); expect(existsSync(join(dir, `${spot.id}.jpg`))).toBe(false);
  });

  it('does not let an open page undo what was decided in the project', async () => {
    await put(spot.id, { spot }); const file = join(dir, `${spot.id}.json`); writeFileSync(file, JSON.stringify({ ...spot, outcome: 'fixed', answer: 'Lowered the kerb.' }));
    await put(spot.id, { spot: { ...spot, note: 'more' } }); expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ note: 'more', outcome: 'fixed', answer: 'Lowered the kerb.' });
  });

  it('writes nothing for other pages, other names or things that are no pictures', async () => {
    expect((await put(spot.id, { spot }, { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    expect((await put('..%2Fx', { spot })).status).toBe(404); expect((await put('../../x', { spot })).status).toBe(404); expect((await put(spot.id, { spot }, { 'content-type': 'text/plain' })).status).toBe(405);
    expect((await put(spot.id, { spot, picture: 'data:text/html;base64,AAAA' })).status).toBe(400); expect((await put('20261228-000000-000', { spot })).status).toBe(400); expect(existsSync(dir)).toBe(false);
  });
});
