// Where do the two renderers still differ? Starts each of them once and goes with it through hundreds of places of the whole world (tools/places.ts), then compares their pictures. Needs a running dev server and Chrome.
//   node tools/sweep.mjs folder [places] [webgl] [webgpu] [compare]     all four without a word; what is there already is not taken again, so a run that broke off goes on
// Every place is seen at 13.6 h and by a third of the other hours, no two neighbours at the same. The clock, the wind and everyone who moves stand still, the same in both.
// folder/index.html shows all pairs, the worst first; `result.json` has the numbers. ONLY=bridge,sight-manor takes some kinds or places, FIRST=160 the first so many (both renderers' pictures of a part are there sooner), QUALITY=low another quality, FLOOR=1 what every card has.
// If the card is lost it stops at once, names the place and ends with 2.
// AGAIN=1 draws both with the new one: how much two pictures differ that should not.
// `share` is the part of the picture, in squares of 16 points, whose colour is off by more than 6 %: it finds a wrong thing in the right brightness, which the mean of a field does not.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { game, inPage, wait } from './page.mjs';

const HOURS = [6.3, 9, 20.7, 21.6, 0.6], NOON = 13.6, SIZE = [1000, 570, 1.25];
const [, , folder, ...asked] = process.argv; if (!folder) { console.error('use: node tools/sweep.mjs folder [places] [webgl] [webgpu] [compare]'); process.exit(1); }
const steps = asked.length ? asked : ['places', 'webgl', 'webgpu', 'compare'], list = join(folder, 'places.json'), quality = process.env.QUALITY ?? 'ultra', only = process.env.ONLY?.split(','); mkdirSync(folder, { recursive: true });

if (steps.includes('places')) {
  const vite = await createServer({ configFile: false, logLevel: 'error', cacheDir: 'node_modules/.vite-tools', server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom' });
  try { const { places } = await vite.ssrLoadModule('/tools/places.ts'), l = places('public/world'); writeFileSync(list, JSON.stringify(l.map((v, i) => ({ ...v, hours: [NOON, HOURS[i % 5], HOURS[(i + 2) % 5]].slice(0, i % 3 === 2 ? 2 : 3) })), null, 1)); console.log(`${l.length} places`); } finally { await vite.close(); }
}
const views = JSON.parse(readFileSync(list, 'utf8')).slice(0, Number(process.env.FIRST ?? Infinity)).filter((v) => !only || only.includes(v.kind) || only.includes(v.id)), shots = views.flatMap((v) => v.hours.map((hour) => ({ v, hour, file: `${v.id}_${hour}.jpg` })));

/** Pictures of all places from one renderer. */
async function take(name, address) {
  const to = join(folder, name), log = join(folder, `${name}.json`), notes = existsSync(log) ? JSON.parse(readFileSync(log, 'utf8')) : {}, lost = join(folder, `${name}-faults.json`), faults = existsSync(lost) ? JSON.parse(readFileSync(lost, 'utf8')) : {}; mkdirSync(to, { recursive: true });
  for (let tries = 0; tries < 6; tries++) {
    const left = views.filter((v) => v.hours.some((h) => !existsSync(join(to, `${v.id}_${h}.jpg`)))); if (!left.length) return; let now = 'start', done = 0, hung = false; const from = Date.now(); console.log(`${name}: ${left.length} places to go to`);
    const { said } = await inPage(async (send, run) => {
      await send('Emulation.setDeviceMetricsOverride', { width: SIZE[0], height: SIZE[1], deviceScaleFactor: SIZE[2], mobile: false });
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('settings.v3', ${JSON.stringify(JSON.stringify({ mode: 'road', quality, fitted: true, life: false }))})` }); await send('Page.navigate', { url: `${game}/${address}` });
      for (let i = 0; !(await run(() => !!document.querySelector('.places button') && !!window.game?.trams).catch(() => false)); i++) { if (i > 1000) throw new Error('The game did not start in five minutes.'); await wait(300); }
      const by = await run((sharp) => {
        [...document.querySelectorAll('button')].find((b) => b.matches('.places [aria-current=true]')).click(); const st = document.createElement('style'); st.textContent = '#root > * > *:not(canvas) { visibility: hidden !important }'; document.head.append(st);
        const g = window.game; window.faults_ = {}; g.drawing?.card?.device?.lost.then((l) => window.console.error(`The graphics card is lost: ${l.reason} ${l.message}`)); g.drawing?.card?.device?.addEventListener('uncapturederror', (e) => { const m = e.error.message; window.faults_[m] = (window.faults_[m] ?? 0) + 1; }); g.daylight = 'x'; g.measure = () => {}; g.pixels = sharp; g.resize(); g.life.amount = 0;
        window.frames_ = 0; const count = () => { window.frames_++; window.requestAnimationFrame(count); }; count(); window.pass = async (n, ms) => { const a = window.frames_, t = window.performance.now(); while (window.frames_ < a + n || window.performance.now() < t + ms) await new Promise((r) => setTimeout(r, 30)); };
        return g.drawing ? 'webgpu' : 'webgl';
      }, SIZE[2]);
      if (by !== (address ? 'webgpu' : 'webgl')) throw new Error(`${by} draws, not what was asked for`);
      // What the card refuses throws a whole frame away, and the next good one leaves no trace of it in the picture. The game tells each message once; here they are counted for every place and hour.
      if (by === 'webgpu' && !(await run(() => !!window.game.drawing.card?.device))) throw new Error('Nobody would count what the card refuses: `Drawing.card` is gone.');
      const count = async (id, when) => { const f = await run(() => { const f = window.faults_; window.faults_ = {}; return f; }); if (Object.keys(f).length) { ((faults[id] ??= {})[when] = f); writeFileSync(lost, JSON.stringify(faults, null, 1)); } };
      for (const v of left) {
        now = v.id; const at = Date.now();
        await run((v) => { const g = window.game; delete g.step; const [x, z, y] = v.eye, [a, b, c] = v.look; g.fixed = { eye: [x, y, z], look: [a, c, b], fov: v.fov }; g.setHour(13.6); return window.pass(6, 500); }, v);
        // From high up one sees all that is kept; on the ground what lies beyond 350 m is judged by the rough world anyway, which is there.
        while (!(await run((x, z, r) => { const g = window.game; return g.town.settled(x, z, r) && g.town.calm && !(g.veil > 0); }, v.eye[0], v.eye[1], v.eye[2] > 30 ? 900 : 350))) { if (Date.now() - at > 180_000) { (notes[v.id] ??= []).push('The place never came to rest.'); break; } await wait(150); }
        await run(() => window.game.water?.level === null ? null : window.pass(6, 2000)); // a pond that came late gets its mirror after 0.6 s and by and by
        await count(v.id, 'on the way'); for (const hour of v.hours) {
          await run((hour) => { const g = window.game, step = Object.getPrototypeOf(g).step; g.clock = 1000; g.step = () => step.call(g, 0); g.setHour(hour); return window.pass(14, 400); }, hour); // after 12 pictures nothing is off by more than 0.3 % any longer, in either
          const png = (await send('Page.captureScreenshot', { format: 'jpeg', quality: 93 })).data, file = join(to, `${v.id}_${hour}.jpg`); writeFileSync(`${file}.part`, Buffer.from(png, 'base64')); renameSync(`${file}.part`, file); /* never half a picture under its name */ await count(v.id, hour);
        }
        if (++done % 20 === 0) console.log(`${name}: ${done} of ${left.length}, ${((Date.now() - from) / 1000 / done).toFixed(1)} s a place`); writeFileSync(log, JSON.stringify(notes, null, 1));
      }
    }, [], (text) => {
      (notes[now] ??= []).push(text.slice(0, 600)); writeFileSync(log, JSON.stringify(notes, null, 1));
      // A card that hangs takes the whole computer's picture with it: never try again by itself. Two seconds, for the reason comes after the first complaints.
      if (!hung && /device\W+is lost|graphics card is lost/i.test(text)) { hung = true; setTimeout(() => { console.error(`${name}: the graphics card was lost at ${now}, or on the way there, after ${done} places in this browser. Stopped. The same command goes on from there.`); process.exit(2); }, 2000); }
    });
    if (said.length) console.log(`${name}: ${new Set(said).size} different complaints`);
  }
}
if (steps.includes('webgl')) await take('webgl', process.env.AGAIN ? '?gpu=1' : '');
if (steps.includes('webgpu')) await take('webgpu', `?gpu=1${process.env.FLOOR ? '&floor' : ''}`);

if (steps.includes('compare')) {
  const there = shots.filter(({ file }) => ['webgl', 'webgpu'].every((n) => existsSync(join(folder, n, file)))), rows = [], notes = Object.fromEntries(['webgl', 'webgpu'].map((n) => [n, existsSync(join(folder, `${n}.json`)) ? JSON.parse(readFileSync(join(folder, `${n}.json`), 'utf8')) : {}]));
  await inPage(async (_send, run) => { for (const { v, hour, file } of there) rows.push({ id: v.id, kind: v.kind, hour, rough: v.rough, file, eye: v.eye, look: v.look, ...(await run(compare, ...['webgl', 'webgpu'].map((n) => readFileSync(join(folder, n, file)).toString('base64')))) }); });
  const faults = Object.fromEntries(['webgpu'].map((n) => [n, existsSync(join(folder, `${n}-faults.json`)) ? JSON.parse(readFileSync(join(folder, `${n}-faults.json`), 'utf8')) : {}])), sum = (f) => Object.values(f ?? {}).reduce((a, b) => a + b, 0);
  for (const r of rows) r.refused = sum(faults.webgpu[r.id]?.[r.hour]);
  // A field that is a tenth too dark weighs as much as a quarter of the picture in the wrong colours.
  for (const r of rows) r.score = Math.max(Math.abs(r.mean) / 0.04, Math.abs(r.field) / 0.1, r.share / 0.25); rows.sort((a, b) => !!b.refused - !!a.refused || b.score - a.score); writeFileSync(join(folder, 'result.json'), JSON.stringify(rows, null, 1));
  const pc = (x) => `${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}`, kinds = [...new Set(rows.map((r) => r.kind))].map((k) => { const l = rows.filter((r) => r.kind === k); return [k, l.length, l.reduce((s, r) => s + r.score, 0) / l.length]; }).sort((a, b) => b[2] - a[2]), clean = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  writeFileSync(join(folder, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Both renderers, place by place</title><style>body{font:14px system-ui;margin:20px;background:#15181b;color:#ddd}section{margin:0 0 26px}h2{font-size:15px;margin:0 0 6px;font-weight:600}.r{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}img{width:100%;display:block}.d{position:relative;filter:brightness(4)}.d img+img{position:absolute;inset:0;mix-blend-mode:difference}pre{color:#f99;white-space:pre-wrap}td{padding:0 14px 0 0}</style>
<h1>${rows.length} pairs: WebGL, WebGPU, and four times the difference</h1><p>Mean, largest field (of 8 × 6) and share of squares in another colour, in per cent. The worst first.</p>${[['webgpu', faults.webgpu]].map(([n, f]) => { const l = Object.entries(f).flatMap(([id, by]) => Object.entries(by).map(([when, what]) => [sum(what), id, when, what])).sort((a, b) => b[0] - a[0]); return `<h2>${n}: ${l.length ? 'what the card refused, frame by frame' : 'the card refused nothing'}</h2>${l.length ? `<pre>${clean(l.map(([k, id, when, what]) => `${id}, ${when === 'on the way' ? when : `${when} h`}: ${k}\n${Object.entries(what).map(([m, c]) => `   ${c} × ${m.split('\n')[0]}`).join('\n')}`).join('\n'))}</pre>` : ''}`; }).join('')}<table>${kinds.map(([k, n, s]) => `<tr><td>${k}<td>${n}<td>${s.toFixed(2)}`).join('')}</table>
${['webgl', 'webgpu'].map((n) => { const e = Object.entries(notes[n]); return e.length ? `<h2>Complaints of ${n}</h2><pre>${clean(e.map(([k, l]) => `${k}: ${[...new Set(l)].join('\n   ')}`).join('\n'))}</pre>` : ''; }).join('')}
${rows.map((r, i) => `<section><h2>${i + 1}. ${r.id}, ${r.hour} h: mean ${pc(r.mean)}, field ${pc(r.field)} at ${r.at}, share ${(r.share * 100).toFixed(0)}${r.refused ? `, <b>${r.refused} refused by the card</b>` : ''} · eye ${r.eye} towards ${r.look}</h2><div class="r"><img loading="lazy" src="webgl/${r.file}"><img loading="lazy" src="webgpu/${r.file}"><div class="d"><img loading="lazy" src="webgl/${r.file}"><img loading="lazy" src="webgpu/${r.file}"></div></div></section>`).join('\n')}`);
  console.log(`refused by the card at ${Object.keys(faults.webgpu).length} places: ${Object.keys(faults.webgpu).slice(0, 12).join(', ')}`); console.log(`${rows.length} pairs of ${shots.length}. The kinds that differ most: ${kinds.slice(0, 8).map(([k, , s]) => `${k} ${s.toFixed(2)}`).join(', ')}`); for (const r of rows.slice(0, 25)) console.log(`${r.score.toFixed(2)}  ${r.file.padEnd(44)} mean ${pc(r.mean)}  field ${pc(r.field)} at ${r.at}  share ${(r.share * 100).toFixed(0)}`);
}
process.exit(0);

/** In the page: how two pictures differ in brightness (0 to 1), as a whole and in the worst of 8 × 6 fields, and in how many squares the colour is another. */
async function compare(a, b) {
  const [p, q] = await Promise.all([a, b].map(async (s) => { const i = document.createElement('img'); i.src = `data:image/jpeg;base64,${s}`; await i.decode(); return i; })), w = p.width, h = p.height, SQUARE = 16, nx = Math.floor(w / SQUARE), nz = Math.floor(h / SQUARE), sum = [];
  for (const i of [p, q]) { const whole = document.createElement('canvas'); whole.width = w; whole.height = h; const f = whole.getContext('2d', { willReadFrequently: true }); f.drawImage(i, 0, 0); const { data } = f.getImageData(0, 0, w, h), out = new Float64Array(nx * nz * 3);
    for (let y = 0; y < nz * SQUARE; y++) for (let x = 0; x < nx * SQUARE; x++) { const k = (y * w + x) * 4, n = (Math.floor(y / SQUARE) * nx + Math.floor(x / SQUARE)) * 3; out[n] += data[k]; out[n + 1] += data[k + 1]; out[n + 2] += data[k + 2]; } sum.push(out.map((v) => v / SQUARE / SQUARE / 255)); }
  const [l, m] = sum, fields = new Float64Array(48), many = new Float64Array(48); let mean = 0, off = 0; for (let n = 0; n < nx * nz; n++) { const d = [0, 1, 2].map((k) => m[n * 3 + k] - l[n * 3 + k]), light = 0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2], f = Math.floor((Math.floor(n / nx) * 6) / nz) * 8 + Math.floor(((n % nx) * 8) / nx); mean += light; fields[f] += light; many[f]++; if (Math.max(...d.map(Math.abs)) > 0.06) off++; }
  let at = 0; fields.forEach((v, f) => { fields[f] = v / many[f]; if (Math.abs(fields[f]) > Math.abs(fields[at])) at = f; }); return { mean: mean / nx / nz, field: fields[at], at: `${at % 8},${Math.floor(at / 8)}`, share: off / nx / nz };
}
