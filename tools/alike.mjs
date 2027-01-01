// Is the picture of a tree as bright and as green as the tree it stands for? Needs `npm run dev` and Chrome; takes some ten minutes.
//   node tools/alike.mjs [out.json] [kinds…]      kinds as 'leaf 1'; GAME=… and CHROME=… as in look.mjs, GPU=1 for the renderer of our own
// The same grove at the same place, drawn as leaves, as the middle model and as pictures: in full sun and in the shade of a cloud, with the sun behind the viewer, beside and behind the trees.
//   QUALITY=low AWAY=17 compares them as that quality draws them at the distance where it changes from one to the other (Low 17 m, Medium 27): Low has a thinner tree of fewer, larger cards. Without them it is Ultra, at 60 m
//   With out.json each view of each kind is kept as soon as it is done, with its cut-outs; started again with the same file, it goes on where it stopped. After a change to the trees or the light take a new file
// Crowns and bare trunks are measured apart: a trunk fills so little of the view that nobody would see it in one mean. The trunk, in two halves (`foot`, `top`), is what stands within 0.6 m of a tree of the first row, below its lowest leaves.
//   HOURS=13.6 takes the views of that hour only
// Fails when a kind is off by more than KIND, or all together by more than ALL. The remedy is EVEN in src/world/plants.ts.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { turn } from './turn.mjs';

const QUALITY = process.env.QUALITY ?? 'ultra', AWAY = Number(process.env.AWAY ?? 60), DPR = QUALITY === 'low' ? 1 : 1.5, KIND = 0.08, WOOD = 0.10, HOURS = (process.env.HOURS ?? '').split(',').filter(Boolean).map(Number), SEEN = 0.04 * Math.min(1, 60 / AWAY) ** 2 /* share of the view that has to be trees: with less a house stands before them, or the camera in one */, ALL = 0.04, URL_ = (process.env.GAME ?? 'http://localhost:5173') + (process.env.GPU ? '/?gpu=1' : '/?webgl'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(quality = 'ultra', { w = 1000, h = 570, dpr = 1.5, extra = {} } = {}) {
  await turn();
  const dir = mkdtempSync(join(tmpdir(), 'alike-'));
  const b = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' });
 process.on('exit', () => b.kill()); // never leave a browser behind, whatever goes wrong
  const port = join(dir, 'DevToolsActivePort'); for (let i = 0; i < 200 && !existsSync(port); i++) await wait(100); await wait(200);
  const page = (await (await fetch(`http://127.0.0.1:${readFileSync(port, 'utf8').split('\n')[0]}/json`)).json()).find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map(), log = []; let id = 0; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type !== 'debug') log.push(`${m.params.type}: ${m.params.args.map((q) => q.value ?? q.description).join(' ').slice(0, 900)}`); else if (m.method === 'Runtime.exceptionThrown') log.push(`EXC: ${m.params.exceptionDetails.exception?.description?.slice(0, 800) ?? m.params.exceptionDetails.text}`); else if (m.method === 'Log.entryAdded') log.push(`LOG ${m.params.entry.level}: ${m.params.entry.text.slice(0, 500)}`); };
  const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, (m) => (m.error ? no(new Error(m.error.message)) : ok(m.result))); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (f, ...a) => { const r = await send('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable'); await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('settings.v3', ${JSON.stringify(JSON.stringify({ mode: 'road', quality, ...extra }))})}` });
  const t0 = Date.now(); await send('Page.navigate', { url: URL_ });
  const started = async (max = 600000) => { const a = Date.now(); while (Date.now() - a < max) { if (await run(() => !!document.querySelector('.places button') && !!window.game?.sky && !!window.game.frame).catch(() => false)) return Date.now() - t0; await wait(150); } throw new Error('no start: ' + JSON.stringify(log)); };
  const took = await started();
  const play = () => run(() => { [...document.querySelectorAll('button')].find((b) => b.matches('.places [aria-current=true]')).click(); const st = document.createElement('style'); st.textContent = '#root > * > *:not(canvas) { visibility: hidden !important }'; document.head.append(st); });
  const shot = async (f) => writeFileSync(f, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const close = async () => { await new Promise((ok) => { b.once('exit', ok); b.kill(); setTimeout(ok, 5000); }); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); };
  return { run, send, shot, close, log, took, started, play };
}

const [, , out, ...only] = process.argv, p = await open(QUALITY, { w: 1000, h: 570, dpr: DPR, extra: { fitted: true } });
const had = out && existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : [];
let failed = 0, asking = true;
try { await p.play(); await wait(1500);
  // People, plants and traffic come bit by bit after the start.
  for (let i = 0; i < 300 && !(await p.run(() => { const g = window.game, P = g?.town?.plants; return !!(g?.life && P?.near?.length && P.flora?.models?.length && g.town.settled(g.rider.x, g.rider.z)); })); i++) await wait(500);
  await p.run((dpr) => { const g = window.game, step = g.step.bind(g), h = (x, z) => g.terrain.ground(x, z); window.cancelAnimationFrame(g.frame); g.daylight = 'x'; g.measure = () => {}; g.pixels = dpr; g.resize(); g.life.amount = 0; g.life.group.visible = false; window.plain = step; window.h = h; g.town.plants.group.visible = false;
    g.step = (dt) => { step(dt); g.town.plants.group.visible = false; const v = window.view; if (!v) return; const c = g.camera; c.position.set(v[0], h(v[0], v[1]) + v[2], v[1]); c.up.set(0, 1, 0); c.fov = v[6]; c.updateProjectionMatrix(); c.lookAt(v[3], h(v[3], v[4]) + v[5], v[4]); c.updateMatrixWorld(); g.sky.update(c.position); g.town.follow(c.position, g.clock, dt, 0); g.bike.group.visible = false; g.town.plants.eye.value.copy(c.position); }; }, DPR);
  const keyOf = (r) => `${r.light} ${r.hour} ${r.name} ${r.id}`, res = [...had], take = async () => { const l = await p.run(() => window.made?.splice(0) ?? []); if (!l.length) return; res.push(...l); if (out) writeFileSync(out, JSON.stringify(res)); };
  (async () => { while (asking) { await wait(5000); if (asking) await take().catch(() => {}); } })();
  await p.run(async (only, AWAY, part, SEEN, had, HOURS) => {
    const g = window.game, P = g.town.plants, T = await import('/src/world/treeModels.ts'), ends = (g.modern ? g.drawing.world.rings : g.sky.sun.shadow).near, given = [...ends];
    const { InstancedMesh, Matrix4 } = { InstancedMesh: P.near[0].mesh.mesh.constructor, Matrix4: g.camera.matrix.constructor }, MODELS = T.VARIANTS.flatMap(([k, n]) => Array.from({ length: n }, (_, v) => [k, v]));
    const up = (x, z) => window.h(x, z) - 0.05, tint = [0.78, 0.74, 0.62], sunOf = () => { const d = g.sky.dir; return [d.x, d.z]; };
    const frames = async (n) => { for (let i = 0; i < n; i++) { g.step(0.033); g.draw(); if (i % 5 === 0) await new Promise((ok) => setTimeout(ok, 4)); } };
    const grab = () => { const c = document.createElement('canvas'), s = g.canvas; c.width = s.width; c.height = s.height; const x = c.getContext('2d', { willReadFrequently: true }); g.step(0.033); g.draw(); x.drawImage(s, 0, 0); return x.getImageData(0, 0, c.width, c.height); };
    const cut = (d, box) => { const c = document.createElement('canvas'); c.width = box[2] - box[0]; c.height = box[3] - box[1]; const f = document.createElement('canvas'); f.width = d.width; f.height = d.height; f.getContext('2d').putImageData(d, 0, 0); c.getContext('2d').drawImage(f, -box[0], -box[1]); return c.toDataURL('image/jpeg', 0.92); };
    // Models stand only round the viewer; their shapes are kept in one stock.
    const F = P.flora, by = P.near.find((t) => t.half) ?? P.near[0], as = (geometry, like, per = 1) => geometry && { mesh: { geometry, material: like.mesh.material, customDepthMaterial: like.mesh.customDepthMaterial, instanceColor: like.mesh.instanceColor, instanceMatrix: { meshPerAttribute: per } } };
    const find = (i) => ({ mesh: as(F.models[i], by.mesh), close: as(F.fine[i], by.close), half: F.halves[i] && by.half && as(F.halves[i], by.half, F.grown[i].table.length / 16) }), rows = window.made = [];
    const keep = [P.swap.value, P.shade.value, P.close.value];
    /** Trees at the given places, as one of three looks. Trees of leaves cast their own shade, in a ring as fine as close by: in the widest, leaves fall between the points of the map, and under the shade of their picture the front half of a crown has none. Both look 10 to 15 % too bright. A picture is seen with the rings of the game. */
    const put = (i, at, look) => { const t = find(i); if (!t) return null; const [kind] = MODELS[i], H = 12, wide = H, made = [], m = new Matrix4();
      const fill = (mesh) => { at.forEach(([x, z], n) => { const a = n * 1.7 + 0.4, c = Math.cos(a) * wide, s = Math.sin(a) * wide; m.set(c, 0, s, x, 0, H, 0, up(x, z), -s, 0, c, z, 0, 0, 0, 1); mesh.setMatrixAt(n, m); mesh.instanceColor.array.set(tint, n * 3); }); mesh.count = at.length; mesh.frustumCulled = false; mesh.receiveShadow = true; g.town.scene.add(mesh); made.push(mesh); return mesh; };
      const make = (geometry, material, shadow, per = 1) => { const mesh = new InstancedMesh(geometry, material, at.length); mesh.instanceColor = new t.mesh.mesh.instanceColor.constructor(new Float32Array(at.length * 3), 3); if (per > 1) mesh.instanceMatrix.meshPerAttribute = mesh.instanceColor.meshPerAttribute = per; fill(mesh); mesh.count = at.length * per; if (shadow) { mesh.castShadow = true; mesh.customDepthMaterial = shadow; } return mesh; };
      ends.splice(0, 2, ...(look === 'picture' || AWAY < 50 ? given : [AWAY * 0.75, AWAY + 45]));
      if (look === 'picture') { const list = at.map(([x, z]) => [x, z, kind, H, up(x, z)]), mesh = P.beyond(list), k = mesh.geometry.attributes.aModel; k.array.fill(i); k.needsUpdate = true; mesh.renderOrder = 1; fill(mesh); mesh.castShadow = true; mesh.customDepthMaterial = P.far[0].mesh.customDepthMaterial; P.swap.value = 0.01; P.shade.value = 0.01; P.close.value = 0; }
      else { P.swap.value = 1e4; P.shade.value = 1e4; P.close.value = look === 'leaves' ? 1e4 : 0; if (F.grown[i]) F.models[i].setDrawRange(...F.grown[i].parts[part]); make(t.mesh.mesh.geometry, t.mesh.mesh.material, t.mesh.mesh.customDepthMaterial);
        if (look === 'leaves') { make(t.close.mesh.geometry, t.close.mesh.material); if (t.half) { const n = t.half.mesh.instanceMatrix.meshPerAttribute; make(t.half.mesh.geometry, t.half.mesh.material, null, n); } } }
      return () => { for (const q of made) { g.town.scene.remove(q); q.dispose(); } }; };
    /** Where on the picture a place in the world lies, in points. */
    const onto = (x, y, z, W, Hh) => { const p = [x, y, z, 1], by = ({ elements: e }, v) => [0, 1, 2, 3].map((i) => e[i] * v[0] + e[i + 4] * v[1] + e[i + 8] * v[2] + e[i + 12] * v[3]), q = by(g.camera.projectionMatrix, by(g.camera.matrixWorldInverse, p)); return [(q[0] / q[3] * 0.5 + 0.5) * W, (0.5 - q[1] / q[3] * 0.5) * Hh]; };
    /** Points of bare trunks: 1 the lower half, 2 the upper one. */
    const trunks = (i, at, W, Hh) => { const m = new Uint8Array(W * Hh), t = F.grown[i]?.table; if (!t) return m; const ends = []; for (let k = 0; k < t.length; k += 16) ends.push(t[k + 1] - t[k + 3]); ends.sort((a, b) => a - b); const low = ends[ends.length >> 6] * 12; if (low < 1.6) return m;
      for (const [x, z] of at.slice(0, 5)) { const y = up(x, z), [u0, v0] = onto(x, y + 0.5, z, W, Hh), [u1, v1] = onto(x, y + low, z, W, Hh), wide = 0.6 * Math.abs(v0 - v1) / (low - 0.5); for (let v = Math.ceil(v1); v < v0; v++) { const k = (v0 - v) / (v0 - v1), u = u0 + (u1 - u0) * k; for (let q = Math.ceil(u - wide); q <= u + wide; q++) if (q >= 0 && q < W && v >= 0 && v < Hh) m[v * W + q] = k < 0.5 ? 1 : 2; } } return m; };
    // The second place, a sports field, lies wholly under a cloud: `cloudShade` in src/gpu/lib/clouds.wgsl is 0.20 there, and depends on the place alone.
    for (const [X, Z, light, hours] of [[-2785, -3035, 'sun', [13.6, 18.8, 20.7]], [-226, -154, 'cloud', [13.6]]]) for (const hour of hours) { if (HOURS.length && !HOURS.includes(hour)) continue; window.view = null; g.setHour(hour); g.moveTo(X, Z + 60, 0);
      // The game shows a jump from the air first and then fades in from black: neither is to be measured. New blocks go to the card with the frames, so it has to draw.
      for (let k = 0, from = Date.now(); Date.now() - from < 300000 && (k < 10 || g.arriving || g.veil > 0 || !g.town.settled(X, Z, 300)); k++) { window.plain(0.05); g.draw(); await new Promise((ok) => setTimeout(ok, 10)); }
      if (g.arriving || g.veil > 0) throw new Error(`The place never came: ${JSON.stringify({ arriving: !!g.arriving, veil: g.veil, plants: !!g.town.plants, there: g.town.arrived(X, Z + 60, 20), calm: g.town.calm, stuck: g.town.stream.stuck })}`);
      const [sx, sz] = sunOf(), l = Math.hypot(sx, sz);
      for (const [name, turn] of [['front', 0], ['side', Math.PI / 2], ['back', Math.PI]]) { if ((hour > 14 || light === 'cloud') && name === 'side') continue; const a = Math.atan2(sx / l, sz / l) + turn, D = AWAY, cx = X + Math.sin(a) * D, cz = Z + Math.cos(a) * D; window.view = [cx, cz, /* houses and rises stand before trees further off */ D < 90 ? 1.7 : D * 0.12, X, Z, 6, D < 40 ? 60 : 40];
        const fx = Math.cos(a), fz = -Math.sin(a), bx = -Math.sin(a), bz = -Math.cos(a), grove = []; for (let r = 0; r < 3; r++) for (let q = -2; q <= 2; q++) grove.push([X + fx * (q * 5.2 + (r % 2) * 2.6) + bx * r * 5, Z + fz * (q * 5.2 + (r % 2) * 2.6) + bz * r * 5]);
        await frames(50); const empty = grab();
        for (let i = 0; i < MODELS.length; i++) { const id = MODELS[i].join(' '); if (['log', 'snag', 'hedge', 'bush'].includes(MODELS[i][0]) || only.length && !only.includes(id) || had.includes(`${light} ${hour} ${name} ${id}`)) continue;
          for (const [many, at] of [['grove', grove]]) { const seen = {}; for (const look of part === 'full' ? ['leaves', 'model', 'picture'] : ['model', 'picture']) { const away = put(i, at, look); if (!away) continue; await frames(36); seen[look] = grab(); away(); }
            if (!seen.model) continue; const W = empty.width, Hh = empty.height, E = empty.data, box = [Math.round(W * 0.2), 0, Math.round(W * 0.8), Math.round(Hh * 0.66)], differs = (d, o) => Math.abs(d[o] - E[o]) + Math.abs(d[o + 1] - E[o + 1]) + Math.abs(d[o + 2] - E[o + 2]) > 36;
            const bare = trunks(i, at, W, Hh), row = { light, hour, name, id, many, seen: 0 }; for (const [look, img] of Object.entries(seen)) { const d = img.data; const wood = [1, 2].map(() => [0, 0, 0, 0]); let n = 0, r = 0, gr = 0, b = 0, sq = 0, own = 0; const all = Object.values(seen); for (let y = box[1]; y < box[3]; y++) for (let x = box[0]; x < box[2]; x++) { const o = (y * W + x) * 4; if (differs(d, o)) own++; if (!all.every((q) => differs(q.data, o))) continue; const w = bare[y * W + x]; if (w) { if (AWAY < 90 && !all.every((q) => differs(q.data, o - 4) && differs(q.data, o + 4))) continue; /* its rim is half background; far off it is all rim */ const t = wood[w - 1]; t[0]++; for (let k = 0; k < 3; k++) t[k + 1] += d[o + k]; continue; } n++; r += d[o]; gr += d[o + 1]; b += d[o + 2]; const L = 0.3 * d[o] + 0.6 * d[o + 1] + 0.1 * d[o + 2]; sq += L * L; }
              const L = (0.3 * r + 0.6 * gr + 0.1 * b) / n; row.seen = n / ((box[2] - box[0]) * (box[3] - box[1])); row[look] = { rgb: [r / n, gr / n, b / n].map((q) => +q.toFixed(1)), spread: +Math.sqrt(Math.max(0, sq / n - L * L)).toFixed(1), cover: own, wood: wood.map(([n, ...c]) => n > 30 ? { n, rgb: c.map((q) => +(q / n).toFixed(1)) } : null) }; row[look].jpg = cut(img, many === 'one' ? [Math.round(W * 0.38), Math.round(Hh * 0.08), Math.round(W * 0.62), Math.round(Hh * 0.66)] : [box[0], Math.round(Hh * 0.08), box[2], box[3]]); }
            // A house stands before this view: it will for the other kinds as well.
            rows.push(row); if (row.seen < SEEN / 4) i = MODELS.length; } } } }
    [P.swap.value, P.shade.value, P.close.value] = keep; ends.splice(0, 2, ...given);
  }, only, AWAY, { low: 'low', medium: 'medium' }[QUALITY] ?? 'full', SEEN, had.map(keyOf), HOURS);
  asking = false; await wait(500); await take();
  const mean = (a) => a.reduce((s, q) => s + q, 0) / a.length, off = {}, all = [], blind = new Set();
  for (const r of res) { if (r.many !== 'grove' || !r.model || !r.picture) continue; if (r.seen < SEEN) { blind.add(`${r.light} ${r.hour} h ${r.name}`); continue; } const by = r.picture.rgb.map((q, k) => q / (r.leaves ?? r.model).rgb[k]); ((off[r.light] ??= {})[r.id] ??= []).push(mean(by)); all.push(mean(by)); }
  for (const [light, kinds] of Object.entries(off)) for (const [id, a] of Object.entries(kinds)) { const by = mean(a), bad = Math.abs(by - 1) > KIND; if (bad) failed = 1; console.log(`${light.padEnd(6)} ${id.padEnd(9)} ${by.toFixed(2)}  (${a.map((q) => q.toFixed(2)).join(' ')})${bad ? '  <- off' : ''}`); }
  // Trunks beside the middle model, which the picture takes over from, colour by colour.
  const trunks = {}; for (const r of res) if (r.picture && r.model && r.seen >= SEEN) for (const k of [0, 1]) { const a = r.picture.wood?.[k], b = r.model.wood?.[k]; if (a && b) ((trunks[r.light] ??= {})[`${r.id} ${k ? 'top' : 'foot'}`] ??= []).push([a, b].map((t) => t.rgb)); }
  for (const [light, parts] of Object.entries(trunks)) for (const [id, l] of Object.entries(parts)) { const c = [0, 1].map((w) => [0, 1, 2].map((k) => mean(l.map((q) => q[w][k])))), by = c[0].map((q, k) => q / c[1][k]), bad = by.some((q) => Math.abs(q - 1) > WOOD); if (bad) failed = 1; console.log(`${light.padEnd(6)} ${id.padEnd(13)} trunk ${by.map((q) => q.toFixed(2)).join(' ')}  (${c.map((q) => q.map((v) => v.toFixed(0)).join(',')).join(' / ')})${bad ? '  <- off' : ''}`); }
  if (blind.size) console.log(`Not counted, hardly a tree in view: ${[...blind].join(', ')}`);
  const by = mean(all); if (!(Math.abs(by - 1) <= ALL)) failed = 1; console.log(`all together ${by.toFixed(3)}`);
  const said = [...new Set(p.log)].filter((l) => !/DevTools|non-indexed/.test(l)); if (said.length) console.log(said.slice(0, 5));
} catch (e) { failed = 1; console.error(e.message ?? e); } finally { asking = false; await p.close(); }
process.exit(failed);
