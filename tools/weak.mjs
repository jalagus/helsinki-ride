// Does the game run on weaker cards than this one? Starts it once for each thing a card may lack, and in each goes through all four qualities: a picture, eight seconds of riding, a jump, a picture.
// The pictures are compared with those of the full card at the same quality. Needs a running dev server and Chrome.
//   node tools/weak.mjs folder [case,case,…]      the cases are below; `none` is always taken, for the others are measured against it
// Fails on any error on the page, on a rider who does not get away, and where a picture differs by more than `BOUND` in a field of 8 × 6.
import { mkdirSync, writeFileSync } from 'node:fs';
import { game, inPage, wait } from './page.mjs';

const FEATURES = ['rg11b10ufloat-renderable', 'float32-filterable', 'timestamp-query', 'indirect-first-instance', 'shader-f16', 'subgroups'], LIMITS = ['maxBufferSize', 'maxStorageBufferBindingSize', 'maxColorAttachmentBytesPerSample', 'maxSampledTexturesPerShaderStage', 'maxStorageBuffersPerShaderStage'];
/** What goes behind `?gpu=1`, and how many times slower the processor is made. */
const CASES = { none: ['', 1], floor: ['&floor', 1], ...Object.fromEntries([...FEATURES, ...LIMITS].map((l) => [l, [`&without=${l}`, 1]])), memory: ['&budget=300', 1], slow: ['', 6], worst: ['&floor&budget=300', 6], compatibility: ['&floor&without=core-features-and-limits', 1] };
const QUALITIES = ['low', 'medium', 'high', 'ultra'], PLACES = [[32, -247, 1.8, 24, -205, 4], [330, -613, 1.7, 350, -635, 3]], BOUND = 0.08; // shops, then wood and rock
const [, , folder, some] = process.argv; if (!folder) { console.error('use: node tools/weak.mjs folder [case,case]'); process.exit(1); } mkdirSync(folder, { recursive: true });
const names = ['none', ...(some ? some.split(',') : Object.keys(CASES).filter((n) => n !== 'compatibility'))].filter((n, i, l) => l.indexOf(n) === i); for (const n of names) if (!CASES[n]) { console.error(`no case ${n}: ${Object.keys(CASES).join(' ')}`); process.exit(1); }

const full = {}; let bad = 0;
for (const name of names) {
  const [asked, slower] = CASES[name], began = Date.now(), rows = [];
  const { failed, said } = await inPage(async (send, run) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 570, deviceScaleFactor: 1.5, mobile: false }); if (slower > 1) await send('Emulation.setCPUThrottlingRate', { rate: slower });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('settings.v3', ${JSON.stringify(JSON.stringify({ mode: 'road', quality: 'low', life: true }))})` }); await send('Page.navigate', { url: `${game}/?gpu=1${asked}` });
    for (let i = 0; !(await run(() => !!document.querySelector('.places button') && !!window.game?.trams).catch(() => false)); i++) { if (i > 1000) throw new Error('The game did not start in five minutes.'); await wait(300); }
    const start = (Date.now() - began) / 1000, card = await run(() => { const { card } = window.game.drawing, l = card.device.limits; return { has: [...card.device.features].length, core: card.device.features.has('core-features-and-limits'), glow: card.glow, wide: card.wide, buffer: l.maxBufferSize / 2 ** 20, binding: Math.round(l.maxStorageBufferBindingSize / 2 ** 20), sample: l.maxColorAttachmentBytesPerSample, pictures: l.maxSampledTexturesPerShaderStage, buffers: l.maxStorageBuffersPerShaderStage }; });
    console.log(`${name}: started in ${start.toFixed(0)} s  ${JSON.stringify(card)}`);
    await run(() => { [...document.querySelectorAll('button')].find((b) => b.matches('.places [aria-current=true]')).click(); const st = document.createElement('style'); st.textContent = '#root > * > *:not(canvas) { visibility: hidden !important }'; document.head.append(st); const g = window.game; g.measure = () => {}; });
    const settled = async (x, z) => { const from = Date.now(); while (!(await run((x, z) => { const g = window.game; return !g.arriving && !(g.veil > 0) && g.town.settled(x, z, 300) && g.town.calm; }, x, z))) { if (Date.now() - from > 240_000) throw new Error('The place never came.'); await wait(200); } return (Date.now() - from) / 1000; };
    for (const quality of QUALITIES) {
      await run((quality) => { const g = window.game; g.daylight = 'x'; /* the clock stands */ g.apply({ ...g.settings, quality, daylight: 'x' }); g.pixels = quality === 'low' ? 0.8 : 1; g.resize(); }, quality); const row = { quality, off: [] };
      for (const [k, v] of PLACES.entries()) {
        await run((v) => { const g = window.game; delete g.step; delete g.fixed; g.life.amount = 1; g.moveTo(v[0], v[1]); }, v); row.came = await settled(v[0], v[1]);
        if (k === 0) {
          const at = await run(() => { const { x, z } = window.game.rider; window.dispatchEvent(new window.KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true })); return [x, z]; }), count = await run(() => window.game.drawing.go.count); await wait(8000);
          const [far, frames] = await run((x, z, count) => { window.dispatchEvent(new window.KeyboardEvent('keyup', { code: 'KeyW', key: 'w', bubbles: true })); return [Math.hypot(window.game.rider.x - x, window.game.rider.z - z), window.game.drawing.go.count - count]; }, ...at, count); row.rode = far; row.fps = frames / 8;
        }
        await run((v) => { const g = window.game; g.life.amount = 0; g.fixed = { eye: [v[0], v[2], v[1]], look: [v[3], v[5], v[4]], fov: 60 }; g.setHour(13.6); }, v); await wait(1000); await settled(v[0], v[1]);
        await run(async () => { const g = window.game, step = Object.getPrototypeOf(g).step; g.clock = 1000; g.step = () => step.call(g, 0); g.setHour(13.6); const { go } = g.drawing, from = go.count; while (go.count < from + 60) await new Promise((r) => setTimeout(r, 50)); });
        const png = (await send('Page.captureScreenshot', { format: 'png' })).data; writeFileSync(`${folder}/${name}-${quality}${k}.png`, Buffer.from(png, 'base64')); const id = `${quality}${k}`; if (name === 'none') full[id] = png; else row.off.push(await run(off, full[id], png));
      }
      row.megabytes = await run(() => window.game.drawing.times().megabytes); rows.push(row); const worst = row.off.length ? row.off.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a)) : 0, wrong = row.rode < 5 || Math.abs(worst) > BOUND; if (wrong) bad = 1;
      console.log(`  ${quality.padEnd(6)} rode ${row.rode.toFixed(0).padStart(3)} m at ${row.fps.toFixed(0)} frames a second, came in ${row.came.toFixed(1)} s, ${row.megabytes.toFixed(0)} MB; largest field ${(worst * 100).toFixed(1)} %${wrong ? ' (!)' : ''}`);
    }
  });
  if (failed) { bad = 1; console.log(`  (!) ${new Set(said).size} complaints`); }
}
process.exit(bad);

/** In the page: the largest difference in brightness of two pictures in 8 × 6 fields. */
async function off(a, b) {
  const load = async (s) => { const q = document.createElement('img'); q.src = `data:image/png;base64,${s}`; await q.decode(); return q; }, all = [];
  for (const q of [await load(a), await load(b)]) { const c = document.createElement('canvas'); c.width = q.width; c.height = q.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(q, 0, 0); const { data } = g.getImageData(0, 0, c.width, c.height), f = new Float64Array(48); for (let i = 0, n = 0; i < data.length; i += 4, n++) f[Math.floor((Math.floor(n / c.width) * 6) / c.height) * 8 + Math.floor(((n % c.width) * 8) / c.width)] += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]; all.push(f.map((v) => (v * 48) / (data.length / 4) / 255)); }
  return [...all[0]].map((v, i) => all[1][i] - v).reduce((m, d) => (Math.abs(d) > Math.abs(m) ? d : m), 0);
}
