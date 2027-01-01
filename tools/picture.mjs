// From the lit scene to the screen, by WebGL's src/world/post.ts and by src/gpu/picture: the same small scene through both for ten frames, each pass compared by numbers. Needs a running dev server and Chrome.
//   node tools/picture.mjs name [floor]     name-day.png and so on: WebGL, WebGPU, four times the difference round grey
// Fails where the mean of a channel differs by more than BOUNDS. The alpha of `steady`, how much has been gathered for a point, may differ more: it does at 2 to 29 % of points, in part because only WebGPU blends the rider by its own movement, while the colours agree within 0.3 %.
import { writeFileSync } from 'node:fs';
import { game, withPage } from './page.mjs';

const [, , name, floor] = process.argv; if (!name) { console.error('use: node tools/picture.mjs name [floor]'); process.exit(1); }
const CASES = [{ name: 'still', hour: 13.6, still: true }, { name: 'day', hour: 13.6 }, { name: 'morning', hour: 6.3, mist: 0.8 }, { name: 'evening', hour: 20.7, blur: 1, dark: 0.3 }, { name: 'night', hour: 0.6 }, { name: 'fog', hour: 9, bank: 0.02 }, { name: 'medium', hour: 9, quality: 'medium' }, { name: 'low', hour: 9, quality: 'low' },
  { name: 'beach', hour: 13.6, sea: { back: 5, high: 2.4 } }, { name: 'open', hour: 9, sea: { back: 5, high: 2.4, open: true } }, { name: 'above', hour: 13.6, sea: { back: 30, high: 40, open: true } }, { name: 'dusk', hour: 20.7, sea: { back: 3, high: 1.7 } }, { name: 'dark', hour: 0.6, sea: { back: 3, high: 1.7, open: true } }, { name: 'plain', hour: 13.6, quality: 'low', sea: { back: 5, high: 2.4, open: true } }];
const BOUNDS = 0.01, pc = (x) => `${(x * 100).toFixed(2)}%`; let failed = 0;
await withPage(async (send, run) => {
  // A plain page of the same server: the game itself is not wanted here.
  await send('Page.navigate', { url: `${game}/package.json` }); await new Promise((r) => setTimeout(r, 1500));
  const { card, rows, sheets, times } = await run(async (...a) => (await import('/tools/picture.ts')).compare(...a), CASES, floor === 'floor'); console.log(card);
  for (const { name: n, passes } of rows) { console.log(n); for (const [what, by] of Object.entries(passes)) { const bad = by.some((c, i) => Math.abs(c.by) > (what === 'steady' && i === 3 ? 0.03 : BOUNDS) || c.bad); if (bad) failed = 1; console.log(`  ${what.padEnd(8)} mean ${by.map((c) => c.a.toPrecision(3)).join(' ')}  by ${by.map((c) => pc(c.by)).join(' ')}  point by point ${by.map((c) => pc(c.mean)).join(' ')}  off by a tenth ${pc(Math.max(...by.map((c) => c.off)))}${bad ? ' (!)' : ''}`); } }
  console.log('ms', JSON.stringify(times, (_k, v) => (typeof v === 'number' ? +v.toFixed(3) : v))); for (const [k, png] of Object.entries(sheets)) { writeFileSync(`${name}-${k}.png`, Buffer.from(png, 'base64')); console.log(`${name}-${k}.png`); }
  return failed;
});
