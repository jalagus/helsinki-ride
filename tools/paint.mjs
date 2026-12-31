// The pictures painted at start, by WebGL and by the renderer of our own: every layer compared by numbers, and sheets to look at. Needs a running dev server and Chrome.
//   node tools/paint.mjs name [layer …]     name-surfaces.png and so on: a row for each layer: colour WebGL, WebGPU, four times the difference; the same for relief
// Prints only what differs too much, and the whole at the end; ALL=1 prints every layer. `trees` among the layers: only the pictures of far trees.
// GAME=http://localhost:5191 takes another server. Numbers are of 255 (larger relief: of its own spread). Fails where a layer differs by more than BOUNDS;
// which way leaves face may differ a little more, for WebGL leaves some of them to chance (see `leaf` in trees.wgsl).
import { writeFileSync } from 'node:fs';
import { game, wait, withPage } from './page.mjs';

const [, , name, ...only] = process.argv; if (!name) { console.error('use: node tools/paint.mjs name [layer …]'); process.exit(1); }
const BOUNDS = { mean: 0.5, spread: 0.5 }, LOOSE = { mean: 1, spread: 1 };

await withPage(async (send, run) => {
  // A plain page of the same server: the game itself is not wanted here.
  await send('Page.navigate', { url: `${game}/package.json` }); await wait(1500); let failed = false;
  const { rows, sheets, times, card } = await run((l) => import('/tools/paint.ts').then((m) => m.compare(l)), only), f = (x) => x.toFixed(2).padStart(6); console.log(`${card}; painted in ${times.surfaces.toFixed(0)} ms and ${times.clouds.toFixed(0)} ms`);
  for (const { name: n, by } of rows) { const { mean, spread } = n.endsWith('facing') ? LOOSE : BOUNDS, bad = by.some((c) => Math.abs(c.meanBy) > mean || Math.abs(c.spreadBy) > spread); if (bad) failed = true; else if (!process.env.ALL) continue; console.log(`${n.padEnd(34)} mean ${by.map((c) => f(c.mean)).join('')}  by ${by.map((c) => f(c.meanBy)).join('')}  spread ${by.map((c) => f(c.spread)).join('')}  by ${by.map((c) => f(c.spreadBy)).join('')}  largest ${Math.max(...by.map((c) => c.far)).toFixed(0)}  points off ${(100 * Math.max(...by.map((c) => c.off))).toFixed(2)}%${bad ? ' (!)' : ''}`); }
  console.log(`${rows.length} compared; largest difference of a mean ${Math.max(...rows.flatMap((r) => r.by.map((c) => Math.abs(c.meanBy)))).toFixed(3)}, of a spread ${Math.max(...rows.flatMap((r) => r.by.map((c) => Math.abs(c.spreadBy)))).toFixed(3)}, most points off ${(100 * Math.max(...rows.flatMap((r) => r.by.map((c) => c.off)))).toFixed(2)}%`);
  for (const [k, png] of Object.entries(sheets)) { writeFileSync(`${name}-${k}.png`, Buffer.from(png, 'base64')); console.log(`${name}-${k}.png`); }
  return failed;
});
