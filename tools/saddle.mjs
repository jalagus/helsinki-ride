// What a player sees from the saddle, unposed and in motion: rides a while from each start and takes the picture as drawn. This is what we judge by: pictures at rest hide what blending of frames does. Needs a running dev server and Chrome.
//   node tools/saddle.mjs folder                                    24 rides all over the world, by day, at dusk and by night
//   node tools/saddle.mjs folder '[["a","nuuksio",13.6,16]]'        name, start (its id, or [x, z, heading] in the world's metres), hour, seconds of riding
// STILL=1 adds <name>_still.png, the same place with the clock stopped 2.5 s later: put both beside each other (wind and water stand still there too, so grass and leaves look sharper than they ever do in the game).
// ROW=6 keeps the last six pictures in a row (<name>_1.png ... <name>.png): flicker, trails and ghosts show only from one to the next.
// RATE=30 pictures for each second of the game, whatever the card manages: the fewer, the further things move from one to the next. QUALITY=low, FLOOR=1 (what WebGPU has on every machine), GL=1 (WebGL), PIXELS=1 how large the world is drawn (without it as large as the quality allows; the picture itself has 1.5 points to one of the page).
// LIMIT=180 seconds a place may take (360 on WebGL, which needs about 180 for one) before it is given up and the next one's turn comes; two in a row end the run, for then the page itself hangs. It ends with 1 if any was given up.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { game, inPage, wait } from './page.mjs';

const [, , folder, list] = process.argv; if (!folder) { console.error("use: node tools/saddle.mjs folder '[[name, start, hour, seconds]]'"); process.exit(1); } mkdirSync(folder, { recursive: true });
const { QUALITY = 'ultra', RATE = 60, PIXELS = 0, ROW = 1, LIMIT = process.env.GL ? 360 : 180, STILL, FLOOR, GL } = process.env, FAST = 22 / 3.6, REACH = GL ? 900 : { low: 550, medium: 750 }[QUALITY] ?? 900; // a little less than the blocks that quality keeps (`SPREAD` in town.ts): further out none ever comes
const RIDES = list ? JSON.parse(list) : [['metro', 13.6, 14], ['vattuniemi', 20.7, 15], ['katajaharju', 9, 14], ['kotkavuori', 13.6, 16], ['beach', 17, 16], ['sarkiniemi', 13.6, 16], ['kuusisaari', 13.6, 14], ['lehtisaari', 13.6, 15], ['didrichsen', 20.7, 14], ['munkkiniemi', 17, 18], ['tamminiemi', 13.6, 18], ['munkkivuori', 13.6, 16], ['otakaari', 13.6, 16], ['otaranta', 21.6, 14], ['keilaniemi', 13.6, 16],
  ['leppavaara', 13.6, 16], ['tapiola', 13.6, 15], ['fortress-wood', 9, 18], ['matinkyla', 13.6, 18], ['viherlaakso', 13.6, 16], ['espoonlahti', 13.6, 18], ['olari', 21.6, 15], ['kauklahti', 13.6, 18], ['nuuksio', 13.6, 16]].map(([id, hour, seconds], i) => [`${String(i + 1).padStart(2, '0')}-${id}`, id, hour, seconds]);

const { failed } = await inPage(async (send, ask) => {
  const now = () => new Date().toTimeString().slice(0, 8); console.log(now(), 'has a browser');
  // Each question to the page ends with the time of its place, also when the page no longer answers.
  let ends = Infinity, late = 0, missed = 0; const run = (...a) => (ends === Infinity ? ask(...a) : Promise.race([ask(...a), wait(Math.max(0, ends - Date.now())).then(() => { throw new Error('late'); })]));
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 570, deviceScaleFactor: 1.5, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('settings.v3', ${JSON.stringify(JSON.stringify({ mode: 'road', daylight: 'day', quality: QUALITY, fitted: true, life: true }))})` });
  await send('Page.navigate', { url: `${game}/${GL ? '?webgl' : `?gpu=1${FLOOR ? '&floor' : ''}`}` });
  for (let i = 0; !(await run(() => !!document.querySelector('.places button') && !!window.game?.trams).catch(() => false)); i++) { if (i > 1000) throw new Error('The game did not start in five minutes.'); await wait(300); }
  await run((rate, fast) => {
    [...document.querySelectorAll('button')].find((b) => b.matches('.places [aria-current=true]')).click(); const g = window.game, step = Object.getPrototypeOf(g).step; g.measure = () => {};
    const s = window.saddle = { left: 0, still: false, row: 1, shots: [], take: (i = 0) => { g.taker = (c) => c.toBlob((b) => { const r = new window.FileReader(); r.onload = () => { s.shots[i] = r.result.split(',')[1]; }; r.readAsDataURL(b); }, 'image/png'); } };
    // Between rides the world goes on by the real clock until all blocks are there; after the last picture it stands.
    g.step = (dt) => { if (s.left <= 0) return step.call(g, s.still ? 0 : dt); g.keys.cruise = true; g.rider.speed = Math.min(g.rider.speed, fast); if (--s.left < s.row) s.take(s.row - 1 - s.left); if (s.left === 0) s.still = true; return step.call(g, 1 / rate); };
  }, +RATE, FAST);
  const settled = async (name) => { for (let i = 0; !(await run((reach) => { const g = window.game, m = g.rider; return !g.arriving && g.town.settled(m.x, m.z, reach) && g.town.calm && !(g.veil > 0); }, REACH)); i++) { if (i > 200) { console.log(name, 'not all blocks came'); break; } await wait(300); } };
  const taken = async (i = 0) => { for (;;) { const s = await run((i) => window.saddle.shots[i], i); if (s) return Buffer.from(s, 'base64'); await wait(100); } };
  const ride = async (seconds, row) => { await run((n, row) => { Object.assign(window.saddle, { row, shots: [], still: false, left: n }); }, Math.round(seconds * RATE), row); const all = []; for (let i = 0; i < row; i++) all.push(await taken(i)); return all; };
  for (const [name, start, hour, seconds] of RIDES) try {
    ends = Date.now() + LIMIT * 1000; await run((to) => { Object.assign(window.saddle, { left: 0, still: false }); if (Array.isArray(to)) window.game.moveTo(...to); else window.game.start(to); }, start); await wait(1500); await settled(name);
    await run((h, p) => { const g = window.game; g.daylight = 'x'; g.setHour(h); g.pixels = p || g.maxPixels; g.resize(); }, hour, +PIXELS); await wait(1500); // a start sets the hour of the settings
    await ride(seconds, 1); await settled(name); (await ride(3, +ROW)).forEach((b, i) => writeFileSync(join(folder, `${name}${i < ROW - 1 ? `_${i + 1}` : ''}.png`), b)); // the last metres with everything there
    if (STILL) { await wait(2500); await run(() => { window.saddle.shots = []; window.saddle.take(); }); writeFileSync(join(folder, `${name}_still.png`), await taken()); }
    console.log(now(), name, JSON.stringify(await run(() => { const g = window.game, r = g.rider; return { x: Math.round(r.x), z: Math.round(r.z), heading: +r.heading.toFixed(2), hour: +g.hour.toFixed(2), way: r.route.edge?.n, kind: r.route.edge?.k }; }))); late = 0;
  } catch (e) {
    if (e.message !== 'late') throw e;
    missed++; console.error(now(), name, `given up after ${LIMIT} s`); if (++late > 1) { console.error('Two places in a row: the page hangs.'); break; }
  }
  return missed > 0;
}); process.exit(failed);
