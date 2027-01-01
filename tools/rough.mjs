// The same views with real blocks and with the rough world in their place: does the changeover show? Only with WebGPU. Needs a running dev server and Chrome.
//   node tools/rough.mjs folder [place …]       folder/<place>_<hour>_real.jpg and _rough.jpg, and how much brighter the rough one is, in the whole and in the worst of 8 × 6 fields
// HOURS=13.6,20.7,0.6; QUALITY=ultra; FLOOR=1 what every card has.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { game, wait, withPage } from './page.mjs';

/** Where the eye is (x, z, metres up) and a point it looks at, in the world's metres. */
const VIEWS = {
  matinkyla: [-7647, -141, 45, -7300, -490, 0], tapiola: [-4057, -2202, 45, -3700, -2560, 0], lauttasaari: [32, -247, 45, 392, -607, 0], munkkivuori: [-245, -5404, 45, 115, -5764, 0], kuusisaari: [-996, -3287, 40, -640, -3640, 0],
  keilaniemi: [-2750, -1470, 60, -2390, -1100, 10], otaniemi: [-2880, -3302, 45, -2520, -3662, 0], centre: [-12365, -5322, 45, -12005, -5680, 0], street: [-7647, -141, 3, -7300, -490, 6], shore: [1567, -1174, 2, 700, -1174, 8], leppavaara: [-3592, -6347, 45, -3230, -6700, 0],
};
const [, , folder, ...asked] = process.argv; if (!folder) { console.error('use: node tools/rough.mjs folder [place …]'); process.exit(1); } mkdirSync(folder, { recursive: true });
const hours = (process.env.HOURS ?? '13.6,20.7,0.6').split(',').map(Number), quality = process.env.QUALITY ?? 'ultra', SIZE = [1000, 570, 1.25];

await withPage(async (send, run) => {
  await send('Emulation.setDeviceMetricsOverride', { width: SIZE[0], height: SIZE[1], deviceScaleFactor: SIZE[2], mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('settings.v3', ${JSON.stringify(JSON.stringify({ mode: 'road', quality, fitted: true, life: false }))})` }); await send('Page.navigate', { url: `${game}/?gpu=1${process.env.FLOOR ? '&floor' : ''}` });
  for (let i = 0; !(await run(() => !!document.querySelector('.places button') && !!window.game?.trams).catch(() => false)); i++) { if (i > 600) throw new Error('The game did not start in three minutes.'); await wait(300); }
  await run((sharp) => {
    [...document.querySelectorAll('button')].find((b) => b.matches('.places [aria-current=true]')).click(); const st = document.createElement('style'); st.textContent = '#root > * > *:not(canvas) { visibility: hidden !important }'; document.head.append(st);
    const g = window.game; g.daylight = 'x'; g.measure = () => {}; g.pixels = sharp; g.resize(); g.life.amount = 0; window.reach_ = g.town.stream.out; window.pass = (ms) => new Promise((r) => setTimeout(r, ms));
  }, SIZE[2]);
  const reach = await run(() => window.reach_); // as far as this quality goes: more would never come to rest
  for (const name of asked.length ? asked : Object.keys(VIEWS)) {
    const [x, z, y, a, b, c] = VIEWS[name], taken = {};
    for (const kind of ['real', 'rough']) {
      // The block underfoot stays, or the eye would have no ground to stand on.
      await run((x, y, z, a, b, c, out) => { const g = window.game; delete g.step; g.town.stream.spread(out, 0); g.town.stream.gone = out + 1; /* else some 400 m stay real */ g.fixed = { eye: [x, y, z], look: [a, c, b], fov: 40 }; g.setHour(13.6); return window.pass(1500); }, x, y, z, a, b, c, kind === 'real' ? reach : 60);
      const from = Date.now(); while (!(await run((x, z, out) => { const g = window.game, s = g.town.stream; return g.town.settled(x, z, out) && g.town.calm && !(g.veil > 0) && [...s.built.values()].every(({ p }) => s.far(p) <= s.gone); }, x, z, kind === 'real' ? reach : 60))) { if (Date.now() - from > 150_000) { console.log(`${name}: never came to rest`); break; } await wait(200); } taken[kind] = await run(() => window.game.town.stream.built.size); await wait(2500);
      for (const hour of hours) {
        await run((hour) => { const g = window.game, step = Object.getPrototypeOf(g).step; g.clock = 1000; g.step = () => step.call(g, 0); g.setHour(hour); return window.pass(1200); }, hour);
        const jpg = (await send('Page.captureScreenshot', { format: 'jpeg', quality: 93 })).data; (taken[hour] ??= {})[kind] = jpg; writeFileSync(join(folder, `${name}_${hour}_${kind}.jpg`), Buffer.from(jpg, 'base64'));
      }
    }
    for (const hour of hours) { const r = await run(compare, taken[hour].real, taken[hour].rough, beyond(VIEWS[name])), pc = (v) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)} %`; console.log(`${name.padEnd(12)} ${String(hour).padStart(4)} h  whole ${pc(r.mean)},${r.far === null ? '' : ` beyond 300 m ${pc(r.far)},`} worst field ${pc(r.field)} at ${r.at}, contrast ${r.rough.toFixed(3)} for ${r.real.toFixed(3)}`); } console.log(`${name}: ${taken.real} blocks, then ${taken.rough}`);
  }
});

/** Which rows of the picture, as shares of its height, show level ground from 300 m off to the horizon: there the rough world has to pass for the real one. Nearer to the eye it never stands beside it, and houses are cut where the kept blocks begin. Null for eyes too low to tell. */
function beyond([x, z, y, a, b, c]) {
  if (y < 30) return null; const f = 0.5 / Math.tan((20 * Math.PI) / 180), pitch = Math.atan((y - c) / Math.hypot(a - x, b - z)), row = (down) => 0.5 + f * Math.tan(down - pitch); return [row(0), row(Math.atan((y - 5) / 300))];
}

/** In the page: how much brighter the second picture is, of 1, and how strongly neighbouring points differ in each. */
async function compare(a, b, rows) {
  const all = [], [y0, y1] = rows ?? [0, 0]; for (const s of [a, b]) {
    const i = document.createElement('img'); i.src = `data:image/jpeg;base64,${s}`; await i.decode(); const c = document.createElement('canvas'), w = (c.width = i.width), h = (c.height = i.height), f = c.getContext('2d', { willReadFrequently: true }); f.drawImage(i, 0, 0); const { data } = f.getImageData(0, 0, w, h), field = new Float64Array(48), at = (x, y) => { const k = (y * w + x) * 4; return (data[k] * 0.3 + data[k + 1] * 0.59 + data[k + 2] * 0.11) / 255; }; let step = 0, far = 0;
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) { const v = at(x, y); field[Math.floor((y / h) * 6) * 8 + Math.floor((x / w) * 8)] += v / ((w / 8) * (h / 6)); step += Math.abs(v - at(x + 1, y)) + Math.abs(v - at(x, y + 1)); if (y >= y0 * h && y < y1 * h) far += v; } all.push({ field, step: step / w / h, far: far / w / h / (y1 - y0) });
  }
  const off = [...all[1].field].map((v, i) => v - all[0].field[i]), worst = off.reduce((m, v, i) => (Math.abs(v) > Math.abs(off[m]) ? i : m), 0); return { far: rows && all[1].far - all[0].far, mean: off.reduce((s, v) => s + v, 0) / 48, field: off[worst], at: `${(worst % 8) + 1}/${Math.floor(worst / 8) + 1}`, real: all[0].step, rough: all[1].step };
}
