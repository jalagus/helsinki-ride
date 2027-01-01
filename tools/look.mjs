// Pictures of the running game from any place, to compare with photos of the real one. Needs `npm run dev` and Chrome.
//   node tools/look.mjs name '[[x, z, height, towards x, towards z, towards height, hour, field of view], …]' [ultra|high|medium|low] [area]
// Places are in the world's metres. `area` is the id of a map in src/areas/index.ts: with it (or AREA=…) they are in the metres of that map. GAME=http://localhost:5191 takes another server, CHROME=… another browser.
// GPU=1 draws with the renderer of our own on WebGPU, otherwise it is WebGL; the last line says which.
// A ninth number of 1 puts a tram there, where there are tracks. BARE=1 leaves out the trees, to judge buildings.
// Heights are above the ground. Saves name0.png, name1.png, …
// Every run also fails when a material in the world has not said what it is (`named` in src/draw/kinds.ts); KINDS=1 lists all kinds there with their numbers and lists of corners.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { turn } from './turn.mjs';

const [, , name, list, quality = 'ultra', area = process.env.AREA ?? ''] = process.argv; if (!list) { console.error("use: node tools/look.mjs name '[[x,z,h,tx,tz,th,hour,fov]]' [quality] [area]"); process.exit(1); }
const OFF = { kuusisaari: [1300, 2650], munkkiniemi: [200, 4550], otaniemi: [2900, 2700], leppavaara: [2400, 6800], tapiola: [4800, 2000], espoo: [9600, 8400] }[area] ?? [0, 0]; // as in src/world/crossings.ts
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', url = (process.env.GAME ?? 'http://localhost:5173') + (process.env.GPU ? '/?gpu=1' : '/?webgl'), // which renderer is never left to chance: a picture of the wrong one proves nothing
  dir = mkdtempSync(join(tmpdir(), 'look-')), wait = (ms) => new Promise((r) => setTimeout(r, ms));
await turn();
const browser = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1000,570', 'about:blank'], { stdio: 'ignore' });
process.once('exit', () => browser.kill()); // never leave a browser behind
let failed = 1, bad = false; // a shader that does not compile leaves things out of the picture without a word: such a run fails
try {
  const port = join(dir, 'DevToolsActivePort'); for (let i = 0; i < 100 && !existsSync(port); i++) await wait(100);
  await wait(200); const page = (await (await fetch(`http://127.0.0.1:${readFileSync(port, 'utf8').split('\n')[0]}/json`)).json()).find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map(); let id = 0; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') { const said = m.params.args.map((q) => q.value ?? q.description).join(' '); bad ||= said.includes('Shader Error'); console.error('page:', said.slice(0, 1500)); } else if (m.method === 'Runtime.exceptionThrown') console.error('page:', m.params.exceptionDetails.exception?.description?.slice(0, 500) ?? m.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, (m) => (m.error ? no(new Error(m.error.message)) : ok(m.result))); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (f, ...a) => { const r = await send('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 570, deviceScaleFactor: 1.5, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('settings.v3', ${JSON.stringify(JSON.stringify({ mode: 'road', quality, life: false }))})` }); await send('Page.navigate', { url });
  // Also after a reload: the page starts again by itself when a source file changes.
  const start = async () => {
    for (let i = 0; ; i++) { if (await run(() => !!document.querySelector('.places button') && !!window.game?.trams).catch(() => false)) break; if (i > 400) throw new Error('The game did not start in two minutes.'); await wait(300); }
    await run((bare) => {
      [...document.querySelectorAll('button')].find((b) => b.matches('.places [aria-current=true]')).click();
      const st = document.createElement('style'); st.textContent = '#root > * > *:not(canvas) { visibility: hidden !important }'; document.head.append(st);
      const g = window.game; g.daylight = 'x'; g.measure = () => {}; g.pixels = 1.5; g.resize(); if (bare) Object.defineProperty(g.town.plants.group, 'visible', { get: () => false, set: () => {} }); g.looked = true;
    }, !!process.env.BARE);
  };
  const ready = () => run(() => window.game?.looked === true).catch(() => false);
  for (const [i, [x, z, up, tx, tz, ...more]] of JSON.parse(list).entries()) {
    const v = [x - OFF[0], z - OFF[1], up, tx - OFF[0], tz - OFF[1], ...more];
    for (let tries = 0; ; tries++) {
      try {
        if (!(await ready())) await start();
        await run((v) => { const g = window.game; g.fixed = { eye: [v[0], v[2], v[1]], look: [v[3], v[5], v[4]], fov: v[7] ?? 55 }; g.setHour(v[6] ?? 13.6);
          const t = g.trams; if (v[8]) { let best = 1e9; const one = t.list[0]; for (const o of t.list) for (let s = 40; s < o.track.length; s++) { const p = o.track.pose(s), d = Math.hypot(p.x - v[3], p.z - v[4]); if (d < best) { best = d; one.track = o.track; one.s = s + 14; } } one.v = 0; g.life.amount = 1; t.update(0, []); t.update = () => {}; t.group.traverse((q) => { q.visible = true; }); } }, v);
        // What is seen from there comes block by block, the nearest first. Far ones may still be missing when the picture is taken.
        await wait(1500); for (let k = 0; k < 600 && !(await run((v) => window.game.town.settled(v[0], v[1], 600) && window.game.town.calm && !(window.game.veil > 0), v)); k++) await wait(100); await wait(1200);
        const png = (await send('Page.captureScreenshot', { format: 'png' })).data;
        if (!(await ready())) throw new Error('the page was reloaded');
        // Whoever draws the world knows a material by its kind alone.
        const kinds = await run(() => {
          const g = window.game, all = new Map(), bare = new Set(); for (const root of [g.town.scene, g.sky.backdrop]) root.traverse((o) => { if (o.geometry && o.material) for (const m of [o.material].flat()) {
            const { kind, row } = m.userData; if (!kind) { bare.add(`${m.type} ${m.customProgramCacheKey().slice(0, 60)} on ${o.name || o.parent?.name || o.type}`); continue; }
            const k = `${kind} ${row.layer ?? '-'} ${row.flags ?? 0}`, l = all.get(k) ?? { of: new Set(), meshes: 0, reads: new Set() }; all.set(k, l); l.of.add(m.uuid); l.meshes++; for (const [n, a] of Object.entries(o.geometry.attributes)) l.reads.add(`${n}${a.isInstancedBufferAttribute ? '*' : ''}:${a.itemSize}`); if (o.isInstancedMesh) l.reads.add(o.instanceColor ? 'instance+colour' : 'instance'); if (o.isSkinnedMesh) l.reads.add('bones');
          } }); return { bare: [...bare], all: [...all].map(([k, l]) => [k, l.of.size, l.meshes, [...l.reads].sort().join(' ')]).sort() };
        });
        for (const k of kinds.bare) { bad = true; console.error(`a material without a kind: ${k}`); } if (process.env.KINDS) for (const l of kinds.all) console.log(l.join(' | '));
        writeFileSync(`${name}${i}.png`, Buffer.from(png, 'base64')); console.log(`${name}${i}.png`); break;
      } catch (e) { if (tries > 3) throw e; await wait(1500); }
    }
  }
  console.log('drawn by', await run(() => (window.game.drawing ? 'WebGPU' : 'WebGL'))); failed = bad ? 1 : 0;
} catch (e) { console.error(e.message ?? e); } finally {
  // Its profile takes some 100 MB: wait until Chrome has let go of it, then remove it.
  await new Promise((ok) => { browser.once('exit', ok); browser.kill(); setTimeout(ok, 5000); }); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
process.exit(failed);
