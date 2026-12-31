// Films a ride, a walk and jumps with both renderers, to find what no still shows: popping, flicker, smearing, holes while blocks come. Needs a running dev server and Chrome.
//   node tools/film.mjs folder [ride] [wood] [walk] [jump] [webgl] [webgpu]     everything without a word
// START=, SECONDS= and HOUR=21.6 change the ride and the hour, QUALITY=low the quality, EMPTY=1 leaves out all who move about (then both films can be compared picture by picture), FLOOR=1 holds WebGPU to what every machine has.
// Game time goes in steps of 1/20 s (RATE=60 for as many frames as a good card shows: blending of frames is softer the further things move from one to the next) whatever the card manages, so both ride the same metres; five pictures for each second of it, taken from the canvas as drawn: a picture from outside would add frames that steady it.
// Blocks come in real time, so on a slow card they come sooner, by the game's clock, than they would for a player. A jump is filmed by the real clock.
// folder/<scene>-<renderer>/0001.jpg ... and folder/<scene>-<renderer>.json: time, place, and whether all blocks near were there, for each picture.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { game, inPage, wait } from './page.mjs';

const [, , folder, ...asked] = process.argv; if (!folder) { console.error('use: node tools/film.mjs folder [ride] [wood] [walk] [jump] [webgl] [webgpu]'); process.exit(1); }
const SCENES = { ride: { start: process.env.START ?? 'lehtisaari', seconds: +(process.env.SECONDS ?? 120) }, wood: { start: 'tamminiemi', seconds: 60 }, walk: { start: 'beach', seconds: 60, walk: true }, jump: { start: 'metro', jumps: ['otaniemi', 'espoon-keskus', 'metro'], seconds: 12 } };
const RATE = +(process.env.RATE ?? 20); const pick = (all) => { const l = all.filter((k) => asked.includes(k)); return l.length ? l : all; }, all = {};
for (const name of pick(['webgl', 'webgpu'])) await inPage(async (send, run) => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 570, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('settings.v3', ${JSON.stringify(JSON.stringify({ mode: 'road', daylight: 'day', quality: process.env.QUALITY ?? 'ultra', fitted: true, life: !process.env.EMPTY }))})` }); await send('Page.navigate', { url: `${game}/${name === 'webgpu' ? `?gpu=1${process.env.FLOOR ? '&floor' : ''}` : ''}` });
  for (let i = 0; !(await run(() => !!document.querySelector('.places button') && !!window.game?.trams).catch(() => false)); i++) { if (i > 1000) throw new Error('The game did not start in five minutes.'); await wait(300); }
  await run((rate) => {
    [...document.querySelectorAll('button')].find((b) => b.matches('.places [aria-current=true]')).click(); const g = window.game, step = Object.getPrototypeOf(g).step; g.daylight = 'x'; g.measure = () => {}; window.film = { shots: [], left: 0, every: rate / 5, n: 0, real: false, busy: 0 };
    const f = window.film, now = () => window.performance.now(), keep = (canvas) => { f.busy++; const at = f.real ? (now() - f.from) / 1000 : f.n / rate, m = g.walking ? g.walker : g.rider, note = { t: at, x: m.x, z: m.z, calm: g.town.calm && g.town.settled(m.x, m.z, 350) }; f.shots.push(note); canvas.toBlob((b) => { const r = new window.FileReader(); r.onload = () => { note.jpg = r.result.split(',')[1]; f.busy--; }; r.readAsDataURL(b); }, 'image/jpeg', 0.88); };
    g.step = (dt) => {
      if (f.left <= 0) return step.call(g, f.wait ? dt : 0); f.left--; f.n++;
      if (!f.real) { if (g.walking) g.pace.ahead = 1; else { g.keys.cruise = true; g.rider.speed = Math.min(g.rider.speed, 25 / 3.6); } if (f.n % f.every === 0) g.taker = keep; return step.call(g, 1 / rate); }
      if (now() - f.from > f.next * 200) { f.next++; g.taker = keep; } if (now() - f.from > f.span * 1000) f.left = 0; return step.call(g, dt);
    };
  }, RATE);
  /** What was filmed goes to disk now and then: the page would not hold minutes of it. In the order it was taken: a later picture is sometimes packed first. */
  const drain = async (to, notes) => { for (const s of await run(() => { const { shots } = window.film, n = shots.findIndex((q) => !q.jpg); return shots.splice(0, n < 0 ? shots.length : n); })) { const { jpg, ...note } = s; notes.push(note); writeFileSync(join(to, `${String(notes.length).padStart(4, '0')}.jpg`), Buffer.from(jpg, 'base64')); } };
  const go = (id) => run((id) => { window.film.wait = true; window.game.start(id); }, id), rest = async () => { for (let i = 0; i < 800 && !(await run(() => { const g = window.game, m = g.rider; return !g.arriving && g.town.settled(m.x, m.z, 350) && g.town.calm && !(g.veil > 0); })); i++) await wait(200); await wait(1500); };
  for (const scene of pick(Object.keys(SCENES))) {
    const { start, seconds, walk, jumps } = SCENES[scene], to = join(folder, `${scene}-${name}`), notes = []; mkdirSync(to, { recursive: true }); await go(start); await run((h) => { const g = window.game; g.daylight = 'day'; g.setHour(h); g.pixels = g.maxPixels; if (g.quality === 'low' && !g.drawing) g.renderer.setPixelRatio(g.pixels); g.resize(); }, +(process.env.HOUR ?? 13.6)); await rest(); // a start sets the hour of the settings; a busy machine has the game draw smaller
    if (walk) { await run(() => window.game.hop()); await wait(2500); }
    for (const id of jumps ?? [null]) {
      if (id) await go(id); await run((s, real, rate) => { Object.assign(window.film, { wait: false, real, n: 0, next: 0, span: s, from: window.performance.now(), left: real ? 1e9 : s * rate }); }, seconds, !!id, RATE);
      while (await run(() => window.film.left > 0 || window.film.busy > 0)) { await wait(400); await drain(to, notes); } await drain(to, notes); if (id) await rest();
    }
    all[`${scene}-${name}`] = notes; console.log(`${scene} with ${name}: ${notes.length} pictures`, JSON.stringify(await run(() => { const g = window.game; return { hour: g.hour, pixels: g.pixels, size: g.drawing?.go?.size, out: g.drawing?.go?.out, daylight: g.daylight }; })));
  }
});
for (const [key, notes] of Object.entries(all)) writeFileSync(join(folder, `${key}.json`), JSON.stringify(notes)); process.exit(0);
