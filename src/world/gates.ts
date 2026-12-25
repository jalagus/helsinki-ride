// Gates where a drive or a path passes a garden wall, hedge or fence: a post on each side and leaves of steel bars or timber, open or shut.
import { isGate, leaves, lot, POST } from './barriers';
import { box, type Mesher } from './buildings';
import type { World } from './data';
import { C } from './shapes';
import { STYLE, TEXTURE } from './styles';
import type { Terrain } from './terrain';

const STEEL = ['#1c1f21', '#2b2f31', '#e4e4de', '#3b4043'], TIMBER = ['#7c5a3d', '#5e4632', '#8d8577', '#2f2c29'], RENDER = ['#dedad0', '#cfc8b8', '#b9b6ae'];

export function gates(m: Mesher, barriers: World['barriers'], terrain: Terrain) {
  const f = m.fine ?? m;
  for (const b of barriers) {
    if (!isGate(b)) continue;
    const { lines, posts } = leaves(b), h = b.h ?? 1.3, y0 = Math.max(...b.p.map(([x, z]) => terrain.street(x, z))), slats = (b.y ?? 0) >= 1985 && lot(b, 1) < 0.55, steel = C(STEEL[Math.floor(lot(b, 2) * STEEL.length)]), wood = C(TIMBER[Math.floor(lot(b, 3) * TIMBER.length)]);
    const [ax, az] = b.p[0], [bx, bz] = b.p[b.p.length - 1], l = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / l, uz = (bz - az) / l;
    const pillar = b.m === 'render' ? { c: C(RENDER[Math.floor(lot(b, 5) * 3)]), t: TEXTURE.render } : b.m === 'brick' ? { c: C('#8a5140'), t: TEXTURE.brick } : null;
    if (b.m !== 'stone') for (const [x, z] of posts) { // those of stone: see north/stonework.ts
      const y = terrain.ground(x, z), top = Math.max(y0, y) + h + 0.16;
      if (!pillar) { box(m, x, z, ux, uz, 0.06, 0.06, y - 0.4, top - 0.06, steel, 0.3, STYLE.metal); continue; }
      box(m, x, z, ux, uz, POST, POST, y - 0.4, top, pillar.c, lot(b, 8), STYLE.plain, pillar.t); box(m, x, z, ux, uz, POST + 0.04, POST + 0.04, top, top + 0.07, C('#9b978e'), 0.3, STYLE.plain, TEXTURE.concrete);
    }
    for (const [x, z, u, v] of lines) {
      const w = Math.hypot(u - x, v - z), dx = (u - x) / w, dz = (v - z) / w, lift = Math.max(...[0, 0.5, 1].map((t) => terrain.street(x + (u - x) * t, z + (v - z) * t)), y0 - 0.1) + 0.07;
      const piece = (o: Mesher, s0: number, s1: number, half: number, lo: number, hi: number, c = steel, kind: number = STYLE.metal, tex = 0) => box(o, x + dx * (s0 + s1) / 2, z + dz * (s0 + s1) / 2, dx, dz, (s1 - s0) / 2, half, lift + lo, lift + hi, c, 0.3, kind, tex);
      piece(m, 0.03, 0.09, 0.03, 0, h); piece(m, w - 0.08, w - 0.02, 0.03, 0, h);
      for (const [lo, hi] of [[0.02, 0.08], [h - 0.06, h]]) piece(m, 0.09, w - 0.08, 0.025, lo, hi);
      if (slats) for (let y = 0.1, n = Math.round((h - 0.2) / 0.115), k = 0; k < n; k++, y += (h - 0.18) / n) piece(k % 3 ? f : m, 0.09, w - 0.08, 0.014, y, y + 0.092, wood, STYLE.plain, TEXTURE.wood);
      else for (let n = Math.max(3, Math.round((w - 0.17) / 0.125)), k = 1; k < n; k++) { const s = 0.09 + ((w - 0.17) * k) / n; piece(f, s - 0.009, s + 0.009, 0.009, 0.08, h - 0.06); }
      piece(f, w - 0.13, w - 0.02, 0.05, h * 0.5, h * 0.5 + 0.14);
    }
  }
}
