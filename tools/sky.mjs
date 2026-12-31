// The sky at some hours, by WebGL and by the renderer of our own: the painting, the light it gives and four looks at it, compared by numbers, and a sheet for each hour. Needs a running dev server and Chrome.
//   node tools/sky.mjs name [hour …] [floor] [aurora]     name-13.6.png and so on: towards the light of the hour, away from it, north, up; WebGL, WebGPU, four times the difference
// GAME=http://localhost:5191 takes another server. Fails where the mean light of a colour differs by more than BOUNDS.
import { writeFileSync } from 'node:fs';
import { game, withPage } from './page.mjs';

const [, , name, ...rest] = process.argv; if (!name) { console.error('use: node tools/sky.mjs name [hour …] [floor] [aurora]'); process.exit(1); }
const hours = rest.map(Number).filter((h) => h >= 0), only = rest.includes('aurora') ? [0.6] : [0.6, 6.3, 6.75, 9, 13.6, 20.35, 20.7, 21.6];
const BOUNDS = 0.01; let failed = 0;
await withPage(async (send, run) => {
  // A plain page of the same server: the game itself is not wanted here.
  await send('Page.navigate', { url: `${game}/package.json` }); await new Promise((r) => setTimeout(r, 1500));
  const { rows, sheets, card } = await run(async (...a) => (await import('/tools/sky.ts')).compare(...a), hours.length ? hours : only, rest.includes('floor'), rest.includes('aurora')), pc = (x) => `${(x * 100).toFixed(2)}%`, line = (what, by) => { const bad = by.some((c) => Math.abs(c.by) > BOUNDS || c.bad); if (bad) failed = 1; console.log(`  ${what.padEnd(9)} mean ${by.map((c) => c.a.toPrecision(3)).join(' ')}  by ${by.map((c) => pc(c.by)).join(' ')}  point by point ${by.map((c) => pc(c.mean)).join(' ')}  largest ${pc(Math.max(...by.map((c) => c.far)))}  off by a tenth ${pc(Math.max(...by.map((c) => c.off)))}${bad ? ' (!)' : ''}`); }; console.log(card);
  for (const r of rows) { console.log(`${r.hour} h, painted at once in ${r.ms.toFixed(0)} ms (WebGL ${r.oldMs.toFixed(0)})`); line('painting', r.painting); line('light', r.light); line('gloss', r.gloss); r.views.forEach((v, i) => line(['to light', 'away', 'north', 'up'][i], v)); }
  for (const [k, png] of Object.entries(sheets)) { writeFileSync(`${name}-${k}.png`, Buffer.from(png, 'base64')); console.log(`${name}-${k}.png`); }
  return failed;
});
