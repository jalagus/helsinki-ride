// The picture on the loading screen: the island at first light, drawn from the map itself. Each layer appears as that part of the world is built.
import { areaHere } from '../areas';
import type { World } from '../world/data';
import { FarGround } from '../world/farShore';
import { alongRim, rimOf } from './edges';

export const LAYERS = ['land', 'streets', 'trees', 'houses', 'lights'] as const;
export type Layer = (typeof LAYERS)[number];
type P2 = [number, number];

const FOV = 40;
const SKYLINE = 0.23; // share of the height, as in the background of `.loading`
const SUN = [0.80, 0.42, -0.42]; // towards the sunrise, up on the right

interface Point { x: number; y: number; z: number }

/** From metres to the picture: across, down, and distance. */
function lens(w: number, h: number, EYE: Point, AIM: Point) {
  const f = [AIM.x - EYE.x, AIM.y - EYE.y, AIM.z - EYE.z], fl = Math.hypot(...f); f.forEach((v, i) => (f[i] = v / fl));
  const rl = Math.hypot(f[0], f[2]), r = [-f[2] / rl, 0, f[0] / rl], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], k = Math.max(h, w * 0.62) / 2 / Math.tan((FOV * Math.PI) / 360);
  return (x: number, y: number, z: number): [number, number, number] => { const a = x - EYE.x, b = y - EYE.y, c = z - EYE.z, d = a * f[0] + b * f[1] + c * f[2]; return [w * 0.56 + (k * (a * r[0] + c * r[2])) / d, h * 0.47 - (k * (a * u[0] + b * u[1] + c * u[2])) / d, d]; };
}

/** Ground on the island is a few metres up; the exact height does not show from here. */
export function paint(layer: Layer, canvas: HTMLCanvasElement, world: World) {
  const w = canvas.width, h = canvas.height, g = canvas.getContext('2d')!, { eye: EYE, aim: AIM } = areaHere(world).picture, to = lens(w, h, EYE, AIM), scale = h / 1000; if (!w || !h) return;
  // Lengths that were found by eye on Lauttasaari, seen from 2.3 km away; elsewhere they go by how far off the picture is taken.
  const span = Math.hypot(AIM.x - EYE.x, AIM.y - EYE.y, AIM.z - EYE.z) / 2719;
  const ring = (p: P2[], y = 0) => { p.forEach(([x, z], i) => { const [a, b] = to(x, y, z); if (i) g.lineTo(a, b); else g.moveTo(a, b); }); };
  const haze = (d: number) => Math.max(0, Math.min(1, (d - 1900 * span) / (2300 * span))); // far things sink into the morning air
  g.lineJoin = g.lineCap = 'round';
  const fx = AIM.x - EYE.x, fz = AIM.z - EYE.z, fl = Math.hypot(fx, fz), ahead = (x: number, z: number) => ((x - EYE.x) * fx + (z - EYE.z) * fz) / fl;
  /** The paint of the land: dark in front, paler with distance, gone where the sky of the loading screen meets the sea. */
  const soil = () => {
    const sky = (SKYLINE + 0.008) * h, top = Math.max(sky + 0.05 * h, to(200 * span, 0, -1500 * span)[1]), foot = Math.max(top + 1, to(0, 0, 1300 * span)[1]), land = g.createLinearGradient(0, sky, 0, foot), at = (y: number) => (y - sky) / (foot - sky);
    for (const [y, c] of [[sky, 'rgba(110, 98, 118, 0)'], [sky + (top - sky) * 0.45, 'rgba(92, 90, 114, .8)'], [top, '#49506a'], [top + (foot - top) * 0.35, '#26354c'], [foot, '#14233a']] as const) land.addColorStop(at(y), c);
    return land;
  };
  if (layer === 'land') {
    farLand();
    // Only the coast is outlined, not the lines at which the map is cut off.
    const rim = rimOf(world), coast = (y = 0) => { for (const r of world.shore) { let on = false; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; if (alongRim(rim, p, q)) { on = false; return; } if (!on) g.moveTo(...flat(p, y)); g.lineTo(...flat(q, y)); on = true; }); } }, flat = ([x, z]: P2, y: number): P2 => { const [a, b] = to(x, y, z); return [a, b]; };
    // Shallows glow round the shores, then the land itself with light along its edge.
    for (let wide = 64; wide > 2; wide *= 0.86) { const alpha = 0.007; g.beginPath(); coast(); g.lineWidth = wide * scale; g.strokeStyle = `rgba(120, 170, 190, ${alpha})`; g.stroke(); }
    g.beginPath(); for (const r of world.shore) { ring(r, 1); g.closePath(); }
    g.fillStyle = soil(); g.fill('evenodd');
    g.beginPath(); coast(1); g.lineWidth = 1.3 * scale; g.strokeStyle = 'rgba(214, 190, 172, .28)'; g.stroke();
  }
  if (layer === 'streets') {
    const wide: Record<string, number> = { secondary: 3.2, secondary_link: 2.4, tertiary: 2.4, tertiary_link: 2, residential: 1.6, unclassified: 1.6, living_street: 1.4 };
    for (const e of world.edges) {
      const k = wide[e.k] ?? 0.7, [, , d] = to(e.p[0][0], 2, e.p[0][1]); g.beginPath(); ring(e.p, 2); g.lineWidth = (k * 1.5 * scale * 2300 * span) / d;
      g.strokeStyle = `rgba(136, 140, 158, ${(k > 1 ? 0.30 : 0.16) * (1 - haze(d) * 0.4)})`; g.stroke();
    }
  }
  /** Fill the outline of a house as seen from here. */
  const outline = (b: World['buildings'][number]) => {
    const lo = b.lo ? 2 + b.lo : 0, hi = 2 + b.h, n = b.p.length; g.beginPath(); ring(b.p, hi); g.closePath(); g.fill(); g.beginPath();
    for (let i = 0; i < n; i++) { const p = b.p[i], q = b.p[(i + 1) % n], c = [to(p[0], lo, p[1]), to(q[0], lo, q[1]), to(q[0], hi, q[1]), to(p[0], hi, p[1])]; let turn = 0; for (let j = 0; j < 4; j++) { const e = c[j], f = c[(j + 1) % 4]; turn += e[0] * f[1] - f[0] * e[1]; } if (turn < 0) c.reverse(); c.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
    g.fill();
  };
  const houses = () => world.buildings.map((b) => { let x = 0, z = 0; for (const p of b.p) { x += p[0]; z += p[1]; } return { b, d: to(x / b.p.length, 0, z / b.p.length)[2] }; }).sort((a, b) => b.d - a.d);
  const trees = () => world.trees.filter(([, , kind, size]) => kind !== 'bush' && kind !== 'log' && size >= 7).map(([x, z, , size]) => { const tall = Math.max(5, size), [a, b, d] = to(x, tall * 0.55, z); return { a, b, d, r: (tall * 0.36 * 2.72 * h) / d / 2 }; }).filter(({ a, r }) => a > -r && a < w + r).sort((a, b) => b.d - a.d);
  /** The land, with its bridges if asked, as a shape to cut others with. */
  const ground = (bridges: boolean) => {
    const mask = document.createElement('canvas'); mask.width = w; mask.height = h; const c = mask.getContext('2d')!; c.lineCap = 'round';
    const trace = (p: P2[]) => p.forEach(([x, z], i) => { const [a, b] = to(x, 1, z); if (i) c.lineTo(a, b); else c.moveTo(a, b); });
    c.beginPath(); for (const r of world.shore) { trace(r); c.closePath(); } c.fill('evenodd'); if (bridges) { c.beginPath(); for (const e of world.edges) trace(e.p); c.lineWidth = 5 * scale; c.stroke(); } return mask;
  };
  if (layer === 'trees') {
    const list = houses(); let i = 0;
    const hide = (d: number) => { g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; for (; i < list.length && list[i].d > d; i++) outline(list[i].b); g.globalCompositeOperation = 'source-over'; };
    for (const { a, b, d, r } of trees()) {
      if (list[i]?.d > d) hide(d);
      const t = haze(d); g.fillStyle = `rgb(${24 + 60 * t}, ${46 + 38 * t}, ${52 + 48 * t})`; g.beginPath(); g.ellipse(a, b, r, r * 1.15, 0, 0, 7); g.fill();
      g.fillStyle = `rgba(255, 190, 130, ${0.20 + 0.1 * t})`; g.beginPath(); g.ellipse(a + r * 0.35, b - r * 0.4, r * 0.5, r * 0.5, 0, 0, 7); g.fill();
    }
    hide(-1);
  }
  if (layer === 'houses') {
    // The low sun throws long shadows, drawn in full and then thinned, so that they do not add up where they cross.
    const list = houses(), sx = -SUN[0] / SUN[1], sz = -SUN[2] / SUN[1]; g.fillStyle = 'rgb(9, 14, 24)';
    for (const { b } of list) { const t = Math.min(b.h, 45); g.beginPath(); for (let i = 0; i < b.p.length; i++) { const p = b.p[i], q = b.p[(i + 1) % b.p.length], c: P2[] = [p, q, [q[0] + sx * t, q[1] + sz * t], [p[0] + sx * t, p[1] + sz * t]]; if ((q[0] - p[0]) * sz - (q[1] - p[1]) * sx < 0) c.reverse(); ring(c, 1); g.closePath(); } g.fill(); }
    g.globalCompositeOperation = 'destination-in'; g.globalAlpha = 0.42; g.drawImage(ground(false), 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join()})`, AIR = [148, 132, 142];
    // Beyond the map only the shape of each house shows, paler with distance.
    for (const { p, h: tall } of (world.far?.houses ?? []).map(([h, , x, z, ...steps]) => { const p: P2[] = [[x, z]]; for (let i = 0; i < steps.length; i += 2) { const [a, b] = p[p.length - 1]; p.push([a + steps[i], b + steps[i + 1]]); } return { p, h, d: ahead(x, z) }; }).filter(({ d }) => d > 900 * span).sort((a, b) => b.d - a.d)) {
      const y = to(p[0][0], 1, p[0][1])[1] / h, solid = Math.min(1, (y - SKYLINE - 0.015) / 0.07); if (solid <= 0) continue;
      const roof = p.map(([x, z]) => to(x, 2 + tall, z)), foot = p.map(([x, z]) => to(x, 1, z)); g.globalAlpha = solid * 0.85;
      g.fillStyle = 'rgb(84, 82, 104)'; g.beginPath(); p.forEach((_, i) => { const n = (i + 1) % p.length, c = [foot[i], foot[n], roof[n], roof[i]]; if ((c[1][0] - c[0][0]) * (c[3][1] - c[0][1]) - (c[1][1] - c[0][1]) * (c[3][0] - c[0][0]) < 0) c.reverse(); c.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }); g.fill();
      g.fillStyle = 'rgb(122, 112, 126)'; g.beginPath(); roof.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
    }
    g.globalAlpha = 1;
    for (const { b, d } of list) {
      const lo = 2 + (b.lo ?? 0), hi = 2 + b.h, t = haze(d) * 0.75, n = b.p.length; let area = 0; for (let i = 0; i < n; i++) { const p = b.p[i], q = b.p[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
      for (let i = 0; i < n; i++) {
        const p = b.p[i], q = b.p[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 0.3) continue;
        const nx = ((q[1] - p[1]) / l) * Math.sign(area), nz = (-(q[0] - p[0]) / l) * Math.sign(area); if (nx * (p[0] - EYE.x) + nz * (p[1] - EYE.z) > 0) continue; // turned away
        const lit = Math.max(0, nx * SUN[0] + nz * SUN[2]), [ax, ay] = to(p[0], lo, p[1]), [bx, by] = to(q[0], lo, q[1]), [cx, cy] = to(q[0], hi, q[1]), [ex, ey] = to(p[0], hi, p[1]);
        g.fillStyle = mix([34 + lit * 215, 48 + lit * 118, 76 + lit * 52], AIR, t); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(cx, cy); g.lineTo(ex, ey); g.closePath(); g.fill();
        // Someone is up already behind a few of the windows.
        for (let f = 0; f < Math.min(b.f, 9); f++) for (let c = 2; c < l - 1; c += 3.4) {
          const v = Math.sin(p[0] * 12.9 + p[1] * 78.2 + f * 37.7 + c * 9.1) * 43758.5; if (v - Math.floor(v) > 0.17) continue;
          const at = (u: number, v: number): P2 => { const x = ax + (bx - ax) * u, y = ay + (by - ay) * u; return [x + (ex + (cx - ex) * u - x) * v, y + (ey + (cy - ey) * u - y) * v]; }, half = 0.75 / l, v0 = (f + 0.3) / b.f, v1 = (f + 0.75) / b.f, warm = (v * 7) % 1;
          g.fillStyle = `rgba(255, ${Math.round(196 + 34 * Math.abs(warm))}, ${Math.round(120 + 70 * Math.abs(warm))}, ${0.45 + 0.4 * Math.abs((v * 13) % 1)})`; g.beginPath(); [at(c / l - half, v0), at(c / l + half, v0), at(c / l + half, v1), at(c / l - half, v1)].forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
        }
      }
      g.beginPath(); ring(b.p, hi); g.closePath(); for (const o of b.i ?? []) { ring(o, hi); g.closePath(); }
      g.fillStyle = mix([112, 104, 118], AIR, t); g.fill('evenodd'); g.lineWidth = 0.7 * scale; g.strokeStyle = 'rgba(255, 208, 160, .35)'; g.stroke();
    }
  }
  if (layer === 'lights') lamplight();

  /** Land goes on beyond the map, in the same paint, so that the map's own edge does not show. */
  function farLand() {
    if (!world.far) return;
    const { far } = world, ground = new FarGround(far), rim = rimOf(world), has = (i: number, j: number) => i >= 0 && j >= 0 && i < far.w && j < far.h && ground.cover(i, j) >= 0, R = far.step;
    const shape = (p: P2[]) => { if (Math.min(...p.map(([x, z]) => ahead(x, z))) > 500 * span) { ring(p, 1); g.closePath(); } };
    g.beginPath();
    for (let j = -1; j < far.h; j++) for (let i = -1; i < far.w; i++) {
      // Between the middles of four squares, with the corners cut, or the shore would be a staircase.
      const x = far.x + (i + 0.5) * R, z = far.z + (j + 0.5) * R, q = [has(i, j), has(i + 1, j), has(i + 1, j + 1), has(i, j + 1)], c: P2[] = [[x, z], [x + R, z], [x + R, z + R], [x, z + R]];
      if (q.every(Boolean)) { const from = i; while (has(i + 2, j) && has(i + 2, j + 1)) i++; const x1 = x + (i - from + 1) * R; shape([[x - 2, z - 2], [x1 + 2, z - 2], [x1 + 2, z + R + 2], [x - 2, z + R + 2]]); continue; }
      const cut: P2[] = []; q.forEach((on, k) => { const n = (k + 1) % 4; if (on) cut.push(c[k]); if (on !== q[n]) cut.push([(c[k][0] + c[n][0]) / 2, (c[k][1] + c[n][1]) / 2]); });
      if (cut.length) shape(cut);
      // Along the map's edge the squares stay whole, so that they meet it.
      if (q[0] && [rim.x0, rim.x1].some((e) => Math.abs(x - e) < 30) || q[0] && [rim.z0, rim.z1].some((e) => Math.abs(z - e) < 30)) shape([[x - R * 0.65, z - R * 0.65], [x + R * 0.65, z - R * 0.65], [x + R * 0.65, z + R * 0.65], [x - R * 0.65, z + R * 0.65]]);
    }
    g.fillStyle = soil(); g.fill('nonzero');
  }

  /** Light of the street lamps where it falls: on the ground until a wall stops it, and on the walls that face it. The page lays this layer over the others as a gain, so what is lit keeps its own colours. */
  function lamplight() {
    const REACH = 24, CELL = 30, RAYS = 48, all: { x: number; z: number; d: number }[] = [...world.lamps, ...(world.hung ?? [])].map(([x, z]) => ({ x, z, d: to(x, 6, z)[2] })), key = (i: number, j: number) => i * 10007 + j;
    const walls = new Map<number, [P2, P2][]>(), near = new Map<number, typeof all>();
    for (const b of world.buildings) if (!((b.lo ?? 0) > 3)) b.p.forEach((p, i) => { const q = b.p[(i + 1) % b.p.length]; for (let c = Math.floor(Math.min(p[0], q[0]) / CELL); c <= Math.floor(Math.max(p[0], q[0]) / CELL); c++) for (let e = Math.floor(Math.min(p[1], q[1]) / CELL); e <= Math.floor(Math.max(p[1], q[1]) / CELL); e++) { const k = key(c, e), l = walls.get(k); if (l) l.push([p, q]); else walls.set(k, [[p, q]]); } });
    for (const l of all) { const k = key(Math.floor(l.x / CELL), Math.floor(l.z / CELL)), v = near.get(k); if (v) v.push(l); else near.set(k, [l]); }
    const round = <T,>(m: Map<number, T[]>, x: number, z: number) => { const out: T[] = [], i = Math.floor(x / CELL), j = Math.floor(z / CELL); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) out.push(...(m.get(key(i + a, j + b)) ?? [])); return out; };
    /** Share of the way from a point along (dx, dz) that is clear of walls. */
    const clear = (list: [P2, P2][], x: number, z: number, dx: number, dz: number) => { let t = 1; for (const [p, q] of list) { const ex = q[0] - p[0], ez = q[1] - p[1], c = dx * ez - dz * ex; if (Math.abs(c) < 1e-6) continue; const s = ((p[0] - x) * ez - (p[1] - z) * ex) / c, u = ((p[0] - x) * dz - (p[1] - z) * dx) / c; if (s > 0 && s < t && u >= 0 && u <= 1) t = s; } return t; };
    const GLOW = '214, 180, 116', fall = (s: CanvasGradient, k: number) => { for (const [at, v] of [[0, 1], [0.15, 0.86], [0.35, 0.47], [0.6, 0.15], [0.8, 0.04], [1, 0]]) s.addColorStop(at, `rgba(${GLOW}, ${k * v})`); return s; };
    const plane = ([ax, ay]: number[], [bx, by]: number[], [cx, cy]: number[]) => g.setTransform(bx - ax, by - ay, cx - ax, cy - ay, ax, ay);
    // Pools on the ground, each cut to what the lamp sees.
    for (const l of all) {
      const o = to(l.x, 1, l.z); if (o[0] < -60 || o[0] > w + 60) continue; const list = round(walls, l.x, l.z);
      g.save(); plane(o, to(l.x + 1, 1, l.z), to(l.x, 1, l.z + 1)); g.beginPath();
      for (let i = 0; i < RAYS; i++) { const a = (i / RAYS) * 2 * Math.PI, dx = Math.cos(a) * REACH, dz = Math.sin(a) * REACH, t = clear(list, l.x, l.z, dx, dz); g.lineTo(dx * t, dz * t); }
      g.closePath(); g.fillStyle = fall(g.createRadialGradient(0, 0, 0, 0, 0, REACH), 0.68); g.fill(); g.restore();
    }
    // Water takes none of it: keep to the land, bridges and streets.
    g.globalCompositeOperation = 'destination-in'; g.drawImage(ground(true), 0, 0);
    // From far to near: whatever stands in front hides the light behind it, then takes its own.
    const things = [...houses().map(({ b, d }) => ({ d, b, t: null, l: null })), ...trees().map((t) => ({ d: t.d, b: null, t, l: null })), ...all.map((l) => ({ d: l.d, b: null, t: null, l }))].sort((a, b) => b.d - a.d);
    for (const { b, t, l, d } of things) {
      if (t) { g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0, 0, 0, .72)'; g.beginPath(); g.ellipse(t.a, t.b, t.r, t.r * 1.15, 0, 0, 7); g.fill(); continue; }
      if (l) { g.globalCompositeOperation = 'source-over'; const [x, y] = to(l.x, 6, l.z), r = Math.max(0.7, (0.75 * scale * 1900 * span) / d); g.fillStyle = `rgba(${GLOW}, .28)`; g.beginPath(); g.arc(x, y, r * 2.2, 0, 7); g.fill(); g.fillStyle = 'rgba(255, 232, 190, .95)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); continue; }
      if (!b) continue;
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; outline(b); g.globalCompositeOperation = 'source-over';
      const n = b.p.length, lo = 2 + (b.lo ?? 0), hi = 2 + b.h; let area = 0; for (let i = 0; i < n; i++) { const p = b.p[i], q = b.p[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
      for (let i = 0; i < n; i++) {
        const p = b.p[i], q = b.p[(i + 1) % n], len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < 1) continue;
        const ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len, nx = uz * Math.sign(area), nz = -ux * Math.sign(area); if (nx * (p[0] - EYE.x) + nz * (p[1] - EYE.z) > 0) continue;
        const seen = new Set<(typeof all)[number]>(); for (let s = 0; s <= len; s += CELL) for (const l of round(near, p[0] + ux * s, p[1] + uz * s)) seen.add(l);
        for (const l of seen) {
          const off = (l.x - p[0]) * nx + (l.z - p[1]) * nz, along = Math.max(0, Math.min(len, (l.x - p[0]) * ux + (l.z - p[1]) * uz)); if (off < 0.5 || off > REACH * 0.8) continue;
          const wx = p[0] + ux * along + nx * 0.3, wz = p[1] + uz * along + nz * 0.3; if (Math.hypot(wx - l.x, wz - l.z) > REACH || clear(round(walls, l.x, l.z), l.x, l.z, wx - l.x, wz - l.z) < 1) continue;
          const o = to(p[0], lo, p[1]), size = 5 + off * 1.1; g.save(); plane(o, to(p[0] + ux, lo, p[1] + uz), to(p[0], lo + 1, p[1])); g.beginPath(); g.rect(0, 0, len, hi - lo); g.clip();
          g.fillStyle = fall(g.createRadialGradient(along, 4, 0, along, 4, size), 0.75 / (1 + (off / 9) ** 2)); g.fillRect(along - size, 4 - size, 2 * size, 2 * size); g.restore();
        }
      }
    }
  }
}
