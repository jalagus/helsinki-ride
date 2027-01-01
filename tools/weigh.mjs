// How much memory does the game hold, on the page and on the card? One way of weighing for everybody, so that two numbers can be compared. Needs the dev server (GAME= for another) and Chrome.
//   node tools/weigh.mjs [ultra,low] [seconds]     weighs after a ride of 100 s from the first start, and again after 20 jumps to and fro between the densest places of the world
//   JUMPS=0 leaves the jumps out; WEBGL=1 weighs the old graphics; AGAIN=1 loses the card afterwards and weighs the second game in the same page: more than some 30 MB on top is a leak; ALL=1 lists what lies on the card and how full each page of shapes is
// The page's number is what its objects take (`usedSize`) and its lists of numbers (`backingStorageSize`). The heap alone, or what the system says of the process, are other things.
// Lists on their way to a worker or the card count until the next collection of garbage or the one after, up to 100 MB of them, so it collects several times and the least counts.
// The card's number is the sum of all textures and buffers made and not given back, as asked for: what a driver adds is not in it.
import { game, inPage, wait } from './page.mjs';

const [, , qualities = 'ultra,low', seconds = '100'] = process.argv, TIMES = 6, JUMPS = Number(process.env.JUMPS ?? 20);
/** By the size of their blocks' files: Otaniemi, Lauttasaari, Munkkiniemi. */
const DENSE = [[-3000, -2800], [100, -100], [300, -5050], [-2400, -2400], [-700, -100], [-500, -5050]];
/** Runs in the page before the game does. */
const COUNT = () => {
  const { GPUDevice } = window; if (!GPUDevice) return; const BYTES = { r8unorm: 1, r8uint: 1, rg8unorm: 2, r16float: 2, r16uint: 2, r16sint: 2, rgba16float: 8, rgba16sint: 8, rgba16uint: 8, rg32float: 8, rg32uint: 8, rgba32float: 16, rgba32uint: 16 }, card = window.onCard = { textures: 0, buffers: 0, by: new Map() };
  const size = ({ size: s, format, mipLevelCount = 1, dimension, sampleCount = 1 }) => { const w = s.width ?? s[0], h = s.height ?? s[1] ?? 1, z = s.depthOrArrayLayers ?? s[2] ?? 1; let n = 0; for (let m = 0; m < mipLevelCount; m++) n += Math.max(1, w >> m) * Math.max(1, h >> m) * (dimension === '3d' ? Math.max(1, z >> m) : z); return n * (BYTES[format] ?? 4) * sampleCount; };
  for (const [name, bytes, to] of [['createTexture', size, 'textures'], ['createBuffer', (d) => d.size, 'buffers']]) {
    const make = GPUDevice.prototype[name]; GPUDevice.prototype[name] = function (d) {
      const o = make.call(this, d), n = bytes(d), end = o.destroy.bind(o), key = `${d.label || d.format || 'no name'} (${to})`; let gone = false; const add = (k) => { card[to] += k; card.by.set(key, (card.by.get(key) ?? 0) + k); };
      add(n); o.destroy = () => { if (!gone) { gone = true; add(-n); } end(); }; return o;
    };
  }
};
// Each quality gets a browser of its own: in one that has weighed another before, the old page may still lie there and count, 400 to 1,000 MB of it.
let failed = 0; for (const quality of qualities.split(',')) failed += (await inPage(async (send, run) => {
  const there = async () => { for (let i = 0; i < 900; i++) { if (await run(() => !!window.game?.trams && !window.game.making).catch(() => false)) return true; await wait(300); } console.error('the game never stood'); return false; };
  const mb = (n) => Math.round(n / 1e6), weigh = async (name) => {
    let least = null; for (let i = 0; i < TIMES; i++) { await send('HeapProfiler.collectGarbage'); await wait(700); const u = await send('Runtime.getHeapUsage'), all = u.usedSize + u.backingStorageSize; if (!least || all < least.all) least = { all, ...u }; }
    const at = await run(() => { const g = window.game, c = window.onCard, s = g.town.stream; return { quality: g.detail.quality, blocks: s.built.size, shapes: g.drawing ? g.drawing.times().megabytes : 0, card: c && { textures: c.textures, buffers: c.buffers, by: [...c.by].filter(([, n]) => n > 4e6).sort((a, b) => b[1] - a[1]) } }; });
    console.log(`${name}: page ${mb(least.all)} MB (${mb(least.usedSize)} objects + ${mb(least.backingStorageSize)} numbers)${at.shapes ? `, card ${mb(at.card.textures + at.card.buffers)} MB (${mb(at.card.textures)} textures + ${mb(at.card.buffers)} buffers; shapes ${Math.round(at.shapes)})` : ''}; ${at.quality}, ${at.blocks} blocks`);
    if (process.env.ALL && at.shapes) console.log(`  pages for shapes, full of whole: ${await run(() => { const { heap } = window.game.drawing.world.adapter.shapes; return heap.rooms.filter(Boolean).map((r) => `${Math.round(r.used * 4e-6)} of ${Math.round(r.size * 4e-6)} MB (${r.gaps} gaps, the longest ${Math.round(Math.max(0, ...r.free.map(([, n]) => n)) * 4e-6)})`).join('; '); })}`);
    if (process.env.ALL && at.shapes) console.log(`  ${at.card.by.map(([k, n]) => `${k} ${mb(n)}`).join(', ')}`);
  };
  // Riding on along the road from the first start, at noon: the same stretch for everybody.
  const ride = () => run(() => { document.querySelector('.places [aria-current=true]').click(); const g = window.game; g.setHour(13.6); g.keys.cruise = true; });
  /** Everything within reach stands, and nothing is on its way to the card. */
  const whole = () => run(() => { const s = window.game.town.stream; return s.within(s.x, s.z, s.out).filter((p) => s.far(p) < s.out).every((p) => s.built.has(p.name)) && (window.game.drawing?.world.adapter.shapes.waiting ?? 0) < 5; });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${COUNT})()` });
  await send('Page.navigate', { url: `${game}/favicon.svg` }); await wait(500); await run((q) => localStorage.setItem('settings.v3', JSON.stringify({ mode: 'road', quality: q, fitted: true })), quality);
  await send('Page.navigate', { url: `${game}/${process.env.WEBGL ? '?webgl' : '?gpu=1'}` }); await wait(1000); if (!(await there())) return true; await ride(); await wait(Number(seconds) * 1000); await weigh(`${quality}, ride`);
  for (let k = 0; k < JUMPS; k++) { await run(([x, z]) => { window.game.fixed = { eye: [x, 3, z], look: [x + 100, 1, z + 60], fov: 60 }; }, DENSE[k % DENSE.length]); await wait(1500); for (let i = 0; i < 240 && !(await whole()); i++) await wait(250); if (!(await whole())) console.log(`  jump ${k + 1}: blocks within reach are missing after a minute`); await wait(1000); }
  if (JUMPS) await weigh(`${quality}, ${JUMPS} jumps`);
  if (process.env.AGAIN) { await run(() => { const g = window.game; window.game = undefined; g.lost(); }); await wait(1500); if (!(await there())) return true; await wait(Number(seconds) * 1000); await weigh(`${quality}, second game`); }
  return false;
})).failed;
process.exit(failed && 1);
