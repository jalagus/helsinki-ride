// One kind of surface by both renderers, point by point and without light: colour, direction, roughness, and what its own relief leaves of sun and sky. Needs a running dev server and Chrome.
//   node tools/kinds.mjs name [kind] ['[[x, z, height, towards x, towards z, towards height, hour, field of view], …]']
// Saves name0.png …: colour by WebGL, by WebGPU, four times the difference; below it the same of the directions and, for facades, of the light they give (rooms, lamps). Prints a line for each class, style or model in view, in 255ths; fails where a mean is off by more than BOUND.
// Both are drawn in one page (?gpu=1&floor) with one camera, so whatever differs is the shader's doing. GAME=http://localhost:5191 takes another server.
// CAST as for tools/both.mjs puts people, riders or cars before the camera.
// QUALITY=low for facades: above it homes look different from WebGL's on purpose (src/gpu/kinds/homes.wgsl).
// TRACKS=1 first walks and rolls from under the eye towards what is looked at, to see tracks in sand.
import { writeFileSync } from 'node:fs';
import { game, wait, withPage } from './page.mjs';

const [, , name, kind = 'ground', list] = process.argv; if (!name) { console.error("use: node tools/kinds.mjs name [kind] ['[[x,z,h,tx,tz,th,hour,fov]]']"); process.exit(1); }
const kinds = kind.split(',');
const PLACES = [[32, -247, 1.8, 24, -205, 0.5], [330, -613, 1.7, 350, -635, 1], [-420, 290, 2, -470, 285, 1], [346, 98, 2, 330, 40, 2], [300, -300, 90, 100, -100, 0]], BOUND = 2.5, FEW = 2000;

const CAST = JSON.parse(process.env.CAST ?? 'null'), cast = (i) => (Array.isArray(CAST) ? CAST[i % CAST.length] : CAST);
await withPage(async (send, run) => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 570, deviceScaleFactor: 1.5, mobile: false }); let failed = false;
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('settings.v3', ${JSON.stringify(JSON.stringify({ mode: 'road', quality: process.env.QUALITY ?? 'ultra', life: false }))})` }); await send('Page.navigate', { url: `${game}/?gpu=1&webgl&floor` });
  for (let i = 0; !(await run(() => !!document.querySelector('.places button') && !!window.game?.trams).catch(() => false)); i++) { if (i > 400) throw new Error('The game did not start in two minutes.'); await wait(300); }
  await run(() => { document.querySelector('.places [aria-current=true]').click(); const g = window.game; g.daylight = 'x'; g.measure = () => {}; g.pixels = 1.5; g.resize(); });
  for (const [i, v] of (list ? JSON.parse(list) : PLACES).entries()) {
    await run((v) => { const g = window.game; delete g.step; g.fixed = { eye: [v[0], v[2], v[1]], look: [v[3], v[5], v[4]], fov: v[7] ?? 60 }; g.setHour(v[6] ?? 13.6); }, v); await wait(1500);
    for (let k = 0; k < 900 && !(await run((v) => window.game.town.settled(v[0], v[1], 600) && window.game.town.calm && !(window.game.veil > 0), v)); k++) await wait(100);
    if (process.env.TRACKS) {
      // The map of tracks goes along with the rider, who is somewhere else.
      await run((v) => { const { tracks } = window.game, update = Object.getPrototypeOf(tracks).update; tracks.update = (dt) => update.call(tracks, dt, { x: v[0], z: v[1] }); }, v); await wait(500);
      await run((v) => { const { tracks } = window.game, h = Math.atan2(v[3] - v[0], v[4] - v[1]), at = (d, off) => [v[0] + Math.sin(h) * d + Math.cos(h) * off, v[1] + Math.cos(h) * d - Math.sin(h) * off]; for (let d = 1, k = 0; d < 12; d += 0.7, k++) tracks.foot(...at(d, k % 2 ? 0.1 : -0.1), h, k % 2 ? 1 : -1); for (let d = 1; d < 12; d += 0.1) tracks.wheel('looked at', ...at(d, 0.8)); }, v); await wait(500);
    }
    if (process.env.CAST) await run((c, v) => import('/tools/stage.ts').then((m) => { window.game.setHour(v[6] ?? 13.6); /* it has run on meanwhile, and lamps go by it */ m.stage(c, v); }), cast(i), v);
    await run(() => { const g = window.game, step = Object.getPrototypeOf(g).step; g.clock = 1000; g.step = () => step.call(g, 0); });
    // On a busy machine a frame may take seconds: count them, and do not go by the clock.
    await run(async () => { const { go } = window.game.drawing, from = go.count; while (go.count < from + 20) await new Promise((r) => setTimeout(r, 100)); await go.device.queue.onSubmittedWorkDone(); }); await wait(500);
    for (const kind of kinds) { const { rows, png } = await run((kind) => import('/tools/kinds.ts').then((m) => m.compare(kind)), kind), f = (x) => x.toFixed(1).padStart(6); const at = kinds.length > 1 ? `${name}${i}-${kind}.png` : `${name}${i}.png`; writeFileSync(at, Buffer.from(png, 'base64')); console.log(`${at}  [${v}]`);
    for (const { of, n, by } of rows) { const bad = n > FEW && by.some((c) => Math.abs(c.by) > BOUND); if (bad) failed = true; console.log(`  ${of.padEnd(14)} ${String(n).padStart(7)} points  ${by.map((c) => `${c.name} ${f(c.mean)} ${c.by > 0 ? '+' : ''}${c.by.toFixed(1)} (${(100 * c.off).toFixed(0)}% off)`).join('  ')}${bad ? ' (!)' : ''}`); } }
  } return failed;
});
