// The picture on the loading screen: the island at first light, drawn from the map itself. Each layer appears as that part of the world is built.
import type { World } from '../world/data';

export const LAYERS = ['land', 'streets', 'trees', 'houses', 'lights'] as const;
export type Layer = (typeof LAYERS)[number];
type P2 = [number, number];

const EYE = { x: -560, y: 1010, z: 2060 }, AIM = { x: 250, y: 0, z: -330 }, FOV = 40;
const SUN = [0.80, 0.42, -0.42]; // towards the sunrise, up on the right

/** From metres to the picture: across, down, and distance. */
function lens(w: number, h: number) {
  const f = [AIM.x - EYE.x, AIM.y - EYE.y, AIM.z - EYE.z], fl = Math.hypot(...f); f.forEach((v, i) => (f[i] = v / fl));
  const rl = Math.hypot(f[0], f[2]), r = [-f[2] / rl, 0, f[0] / rl], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], k = Math.max(h, w * 0.62) / 2 / Math.tan((FOV * Math.PI) / 360);
  return (x: number, y: number, z: number): [number, number, number] => { const a = x - EYE.x, b = y - EYE.y, c = z - EYE.z, d = a * f[0] + b * f[1] + c * f[2]; return [w * 0.56 + (k * (a * r[0] + c * r[2])) / d, h * 0.47 - (k * (a * u[0] + b * u[1] + c * u[2])) / d, d]; };
}

/** Ground on the island is a few metres up; the exact height does not show from here. */
export function paint(layer: Layer, canvas: HTMLCanvasElement, world: World) {
  const w = canvas.width, h = canvas.height, g = canvas.getContext('2d')!, to = lens(w, h), scale = h / 1000;
  const ring = (p: P2[], y = 0) => { p.forEach(([x, z], i) => { const [a, b] = to(x, y, z); if (i) g.lineTo(a, b); else g.moveTo(a, b); }); };
  const haze = (d: number) => Math.max(0, Math.min(1, (d - 1900) / 2300)); // far things sink into the morning air
  g.lineJoin = g.lineCap = 'round';
  if (layer === 'land') {
    // Shallows glow round the shores, then the land itself with light along its edge.
    for (let wide = 64; wide > 2; wide *= 0.86) { const alpha = 0.022; g.beginPath(); for (const r of world.shore) { ring(r); g.closePath(); } g.lineWidth = wide * scale; g.strokeStyle = `rgba(96, 178, 214, ${alpha})`; g.stroke(); }
    g.beginPath(); for (const r of world.shore) { ring(r, 1); g.closePath(); }
    const [, far] = to(200, 0, -1500), [, near] = to(0, 0, 1300), land = g.createLinearGradient(0, far, 0, near);
    land.addColorStop(0, '#49506a'); land.addColorStop(0.35, '#26354c'); land.addColorStop(1, '#14233a'); g.fillStyle = land; g.fill('evenodd');
    g.lineWidth = 1.3 * scale; g.strokeStyle = 'rgba(255, 200, 140, .55)'; g.stroke();
  }
  if (layer === 'streets') {
    const wide: Record<string, number> = { secondary: 3.2, secondary_link: 2.4, tertiary: 2.4, tertiary_link: 2, residential: 1.6, unclassified: 1.6, living_street: 1.4 };
    for (const [grow, alpha] of [[4.5, 0.07], [1, 0.62]]) for (const e of world.edges) {
      const k = wide[e.k] ?? 0.7, [, , d] = to(...([e.p[0][0], 2, e.p[0][1]] as const)); g.beginPath(); ring(e.p, 2); g.lineWidth = (k * grow * scale * 2300) / d;
      g.strokeStyle = `rgba(255, ${k > 1 ? 196 : 170}, ${k > 1 ? 128 : 120}, ${alpha * (k > 1 ? 1 : 0.4) * (1 - haze(d) * 0.5)})`; g.stroke();
    }
  }
  if (layer === 'trees') for (const [x, z, kind, size] of [...world.trees].sort((a, b) => a[1] - b[1])) {
    if (kind === 'bush' || kind === 'log' || size < 7) continue; const tall = Math.max(5, size), [a, b, d] = to(x, tall * 0.55, z), r = (tall * 0.36 * 2.72 * h) / d / 2; if (a < -9 || a > w + 9) continue;
    const t = haze(d); g.fillStyle = `rgb(${24 + 60 * t}, ${52 + 34 * t}, ${58 + 44 * t})`; g.beginPath(); g.ellipse(a, b, r, r * 1.15, 0, 0, 7); g.fill();
    g.fillStyle = `rgba(255, 190, 130, ${0.20 + 0.1 * t})`; g.beginPath(); g.ellipse(a + r * 0.35, b - r * 0.4, r * 0.5, r * 0.5, 0, 0, 7); g.fill();
  }
  if (layer === 'houses') {
    const list = world.buildings.map((b) => { let x = 0, z = 0; for (const p of b.p) { x += p[0]; z += p[1]; } return { b, d: to(x / b.p.length, 0, z / b.p.length)[2] }; }).sort((a, b) => b.d - a.d);
    const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join()})`, AIR = [148, 132, 142];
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
          const u = c / l, up = (f + 0.55) / b.f, lx = ax + (bx - ax) * u, ly = ay + (by - ay) * u, tx = ex + (cx - ex) * u, ty = ey + (cy - ey) * u, s = (2.6 * scale * 1900) / d;
          g.fillStyle = 'rgba(255, 206, 128, .85)'; g.fillRect(lx + (tx - lx) * up - s / 2, ly + (ty - ly) * up - s / 2, s, s);
        }
      }
      g.beginPath(); ring(b.p, hi); g.closePath(); for (const o of b.i ?? []) { ring(o, hi); g.closePath(); }
      g.fillStyle = mix([112, 104, 118], AIR, t); g.fill('evenodd'); g.lineWidth = 0.7 * scale; g.strokeStyle = 'rgba(255, 208, 160, .35)'; g.stroke();
    }
  }
  if (layer === 'lights') {
    g.globalCompositeOperation = 'lighter';
    for (const [x, z] of [...world.lamps, ...(world.hung ?? [])]) { const [a, b, d] = to(x, 6, z), r = (15 * scale * 1900) / d; if (a < -r || a > w + r) continue; const s = g.createRadialGradient(a, b, 0, a, b, r); s.addColorStop(0, 'rgba(255, 214, 150, .75)'); s.addColorStop(0.12, 'rgba(255, 180, 100, .22)'); s.addColorStop(1, 'rgba(255, 160, 80, 0)'); g.fillStyle = s; g.fillRect(a - r, b - r, 2 * r, 2 * r); }
  }
}
