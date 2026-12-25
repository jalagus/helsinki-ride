// Pictures of the running game from any place, to compare with photos of the real one. Needs `npm run dev` and Chrome.
//   node tools/look.mjs name '[[x, z, height, towards x, towards z, towards height, hour, field of view], …]' [ultra|high|medium|low]
// Heights are above the ground. Saves name0.png, name1.png, …
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [, , name, list, quality = 'ultra'] = process.argv; if (!list) { console.error("use: node tools/look.mjs name '[[x,z,h,tx,tz,th,hour,fov]]' [quality]"); process.exit(1); }
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', url = process.env.GAME ?? 'http://localhost:5173', dir = mkdtempSync(join(tmpdir(), 'look-')), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1000,570', 'about:blank'], { stdio: 'ignore' });
let failed = 1;
try {
  const port = join(dir, 'DevToolsActivePort'); for (let i = 0; i < 100 && !existsSync(port); i++) await wait(100);
  await wait(200); const page = (await (await fetch(`http://127.0.0.1:${readFileSync(port, 'utf8').split('\n')[0]}/json`)).json()).find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map(); let id = 0; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') console.error('page:', m.params.exceptionDetails.exception?.description?.slice(0, 500) ?? m.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, (m) => (m.error ? no(new Error(m.error.message)) : ok(m.result))); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (f, ...a) => { const r = await send('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 570, deviceScaleFactor: 1.5, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('settings.v3', ${JSON.stringify(JSON.stringify({ mode: 'road', quality }))})` }); await send('Page.navigate', { url });
  for (let i = 0; ; i++) { if (await run(() => !!document.querySelector('.places button, .starts button')).catch(() => false)) break; if (i > 300) throw new Error('The game did not start in a minute and a half.'); await wait(300); }
  await run(() => {
    [...document.querySelectorAll('button')].find((b) => b.closest('.places, .starts')).click();
    const st = document.createElement('style'); st.textContent = '#root > * > *:not(canvas) { visibility: hidden !important }'; document.head.append(st);
    const g = window.game, step = g.step.bind(g), h = (x, z) => g.terrain.ground(x, z); g.daylight = 'x'; g.measure = () => {}; g.pixels = 1.5; g.resize(); g.life.amount = 0; g.life.group.visible = false; window.plain = step; window.view = null;
    g.step = (dt) => { step(dt); if (!window.view) return; const [x, z, up, tx, tz, tup, , fov = 55] = window.view, c = g.camera; c.position.set(x, h(x, z) + up, z); c.up.set(0, 1, 0); c.fov = fov; c.updateProjectionMatrix(); c.lookAt(tx, h(tx, tz) + tup, tz); c.updateMatrixWorld(); g.plants.update(c.position); g.grass.update(c.position); g.sky.update(c.position); g.bike.group.visible = false; };
  });
  for (const [i, v] of JSON.parse(list).entries()) {
    await run((v) => { window.view = null; window.game.setHour(v[6] ?? 13.6); window.game.moveTo(v[0], v[1], Math.atan2(v[3] - v[0], v[4] - v[1])); for (let k = 0; k < 10; k++) window.plain(0.05); window.view = v; }, v);
    await wait(2000); writeFileSync(`${name}${i}.png`, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')); console.log(`${name}${i}.png`);
  }
  failed = 0;
} catch (e) { console.error(e.message ?? e); } finally { browser.kill(); }
process.exit(failed);
