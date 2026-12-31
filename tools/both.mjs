// The same places drawn by WebGL and by the renderer of our own, side by side. Needs a running dev server and Chrome.
//   node tools/both.mjs name ['[[x, z, height, towards x, towards z, towards height, hour, field of view], …]'] [ultra|high|medium|low] [floor]
// Places as in tools/look.mjs, in the world's metres; without a list the fixed ones below. Saves name0.png …: WebGL, WebGPU, and four times the difference round grey.
// For each it prints mean brightness and colour of both, and the largest differences in a grid of 8 × 6 fields: leaves and grain never match, so points are not compared.
// CAST='{"foot":[0,1,2],"turn":180}' puts people, riders or cars before the camera, the same for both (tools/stage.ts); a list of such has one for each place.
// GAME=http://localhost:5191 takes another server, LIFE=1 lets people and cars be about, AGAIN=1 draws both with the new one, the second with the floor.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { turn } from './turn.mjs';

const PLACES = [
  [32, -247, 1.8, 24, -205, 4, 13.6, 60], [330, -613, 1.7, 350, -635, 3, 13.6, 60], [346, 98, 2, 330, 40, 4, 13.6, 60], // shops at Lauttis, wood and rock on Kotkavuori, houses and boats
  [-420, 290, 2, -470, 285, 2, 13.6, 60], [300, -300, 90, 100, -100, 0, 13.6, 60], [340, 620, 1.8, 340, 680, 4, 20.7, 60], // beach, from the air, a street in the evening
];
const [, , name, list, quality = 'ultra', floor] = process.argv; if (!name) { console.error("use: node tools/both.mjs name ['[[x,z,h,tx,tz,th,hour,fov]]'] [quality] [floor]"); process.exit(1); }
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', game = process.env.GAME ?? 'http://localhost:5173', wait = (ms) => new Promise((r) => setTimeout(r, ms)), places = list ? JSON.parse(list) : PLACES;
const CAST = JSON.parse(process.env.CAST ?? 'null'), cast = (i) => (Array.isArray(CAST) ? CAST[i % CAST.length] : CAST);
const BOUNDS = { all: 0.04, field: 0.08 }; let failed = 0;

async function browser(work) {
  await turn();
  const dir = mkdtempSync(join(tmpdir(), 'both-')), b = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1000,570', 'about:blank'], { stdio: 'ignore' });
  process.once('exit', () => b.kill()); // never leave a browser behind
  try {
    const port = join(dir, 'DevToolsActivePort'); for (let i = 0; i < 100 && !existsSync(port); i++) await wait(100); await wait(200);
    const page = (await (await fetch(`http://127.0.0.1:${readFileSync(port, 'utf8').split('\n')[0]}/json`)).json()).find((t) => t.type === 'page'), ws = new WebSocket(page.webSocketDebuggerUrl), open = new Map(); let id = 0; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { open.get(m.id)?.(m); open.delete(m.id); } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') { const said = m.params.args.map((q) => q.value ?? q.description).join(' '); if (said.includes('Shader Error')) failed = 1; console.error('page:', said.slice(0, 1500)); } else if (m.method === 'Runtime.exceptionThrown') { failed = 1; console.error('page:', m.params.exceptionDetails.exception?.description?.slice(0, 500) ?? m.params.exceptionDetails.text); } };
    const send = (method, params = {}) => new Promise((ok, no) => { open.set(++id, (m) => (m.error ? no(new Error(m.error.message)) : ok(m.result))); ws.send(JSON.stringify({ id, method, params })); });
    const run = async (f, ...a) => { const r = await send('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
    await send('Runtime.enable'); await send('Page.enable'); return await work(send, run);
  } finally { await new Promise((ok) => { b.once('exit', ok); b.kill(); setTimeout(ok, 5000); }); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); }
}

/** Pictures of all places from one address. */
const take = (url) => browser(async (send, run) => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 570, deviceScaleFactor: 1.5, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('settings.v3', ${JSON.stringify(JSON.stringify({ mode: 'road', quality, life: !!process.env.LIFE }))})` }); await send('Page.navigate', { url });
  for (let i = 0; !(await run(() => !!document.querySelector('.places button') && !!window.game?.trams).catch(() => false)); i++) { if (i > 400) throw new Error('The game did not start in two minutes.'); await wait(300); }
  await run(() => { [...document.querySelectorAll('button')].find((b) => b.matches('.places [aria-current=true]')).click(); const st = document.createElement('style'); st.textContent = '#root > * > *:not(canvas) { visibility: hidden !important }'; document.head.append(st); const g = window.game; g.daylight = 'x'; g.measure = () => {}; g.pixels = 1.5; g.resize(); });
  const out = []; for (const [i, v] of places.entries()) {
    await run((v) => { const g = window.game; delete g.step; g.fixed = { eye: [v[0], v[2], v[1]], look: [v[3], v[5], v[4]], fov: v[7] ?? 55 }; g.setHour(v[6] ?? 13.6); }, v); await wait(1500);
    for (let k = 0; k < 900 && !(await run((v) => window.game.town.settled(v[0], v[1], 600) && window.game.town.calm && !(window.game.veil > 0), v)); k++) await wait(100);
    if (process.env.CAST) await run((c, v) => import('/tools/stage.ts').then((m) => { window.game.setHour(v[6] ?? 13.6); /* it has run on meanwhile, and lamps go by it */ m.stage(c, v); }), cast(i), v);
    // The clock stands still for the picture, at the same second in both. The hour has run on while the ground came, further in one than in the other: set it again.
    await run((hour) => { const g = window.game, step = Object.getPrototypeOf(g).step; g.clock = 1000; g.step = () => step.call(g, 0); g.setHour(hour); }, v[6] ?? 13.6); await wait(2500);
    out.push({ png: (await send('Page.captureScreenshot', { format: 'png' })).data, times: await run(() => window.game.drawing?.times() ?? null) });
  } return out;
});

try {
  const own = `${game}/?gpu=1&times`, old = await take(process.env.AGAIN ? own : game), now = await take(process.env.AGAIN || floor ? `${own}&floor` : own);
  await browser(async (_send, run) => { for (const [i, v] of places.entries()) {
    const r = await run(async (a, b) => {
      const load = async (s) => { const q = document.createElement('img'); q.src = `data:image/png;base64,${s}`; await q.decode(); return q; }, [p, q] = [await load(a), await load(b)], w = p.width, h = p.height, c = document.createElement('canvas'); c.width = w * 3; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(p, 0, 0); g.drawImage(q, w, 0); const l = g.getImageData(0, 0, w, h).data, m = g.getImageData(w, 0, w, h).data, d = g.createImageData(w, h), sum = [0, 0, 0, 0, 0, 0], one = new Float64Array(48), two = new Float64Array(48), light = (e, k) => 0.2126 * e[k] + 0.7152 * e[k + 1] + 0.0722 * e[k + 2];
      for (let k = 0, n = 0; k < l.length; k += 4, n++) { const f = Math.floor((Math.floor(n / w) * 6) / h) * 8 + Math.floor(((n % w) * 8) / w); one[f] += light(l, k); two[f] += light(m, k); for (let j = 0; j < 3; j++) { sum[j] += l[k + j]; sum[j + 3] += m[k + j]; d.data[k + j] = 128 + (m[k + j] - l[k + j]) * 4; } d.data[k + 3] = 255; }
      g.putImageData(d, w * 2, 0); const size = w * h, fields = [...one].map((s, f) => [((two[f] - s) * 48) / size / 255, f % 8, Math.floor(f / 8)]);
      return { png: c.toDataURL('image/png').split(',')[1], mean: sum.map((s) => s / size), fields };
    }, old[i].png, now[i].png);
    writeFileSync(`${name}${i}.png`, Buffer.from(r.png, 'base64')); const light = (m) => (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255, by = light(r.mean.slice(3)) - light(r.mean.slice(0, 3)), far = r.fields.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])), out = far.filter((f) => Math.abs(f[0]) > BOUNDS.field), pc = (x) => `${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}%`;
    console.log(`${name}${i}.png  [${v}]  colour ${r.mean.slice(0, 3).map(Math.round)} / ${r.mean.slice(3).map(Math.round)}  brightness ${pc(by)}${Math.abs(by) > BOUNDS.all ? ' (!)' : ''}  fields beyond ${BOUNDS.field * 100}%: ${out.length} of 48; largest ${far.slice(0, 4).map(([x, a, b]) => `${pc(x)} at ${a},${b}`).join(', ')}`);
    if (now[i].times) console.log('  ', JSON.stringify(now[i].times, (_k, x) => (typeof x === 'number' ? +x.toFixed(2) : x)));
  } });
} catch (e) { console.error(e.message ?? e); failed = 1; }
process.exit(failed);
