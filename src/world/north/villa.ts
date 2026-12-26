// Flat-roofed houses in gardens, from the 1950s to now: closed towards the street, with the door, a garage and a few narrow windows; open towards the garden, with
// large panes, a terrace and balconies. A rule for all of them: the map tells the outline, year, material and `v`, the way to the street. The rest is a guess.
import * as THREE from 'three';
import { area, box, type Mesher, type Town } from '../buildings';
import type { Building, World } from '../data';
import type { Cover } from '../groundMap';
import { type Hole, pierced } from '../manor';
import { beam, C, cap, FLAT, glass, grow, METAL, type P2, railing, type Side, sidesOf } from '../shapes';
import { STYLE, TEXTURE } from '../styles';
import { SOLID, SURFACES } from '../surfaces';
import { inRing, type Terrain } from '../terrain';

type Age = 'old' | 'middle' | 'new';
const RENDER = { old: ['#e6e1d4', '#d9d1bf', '#ece9e0', '#cbbfa8', '#b9b3a4'], middle: ['#e9e6dd', '#dcd2c0', '#e8dfcd', '#cfc8ba'], new: ['#f0efea', '#e6e4dd', '#d2d0c9', '#8f8f8c', '#efece2', '#5d5f60'] };
const BRICK = { old: ['#865648', '#71483d', '#d6cbb4', '#8f6857', '#594540'], middle: ['#825446', '#6e473d', '#b39377', '#e6e1d6', '#8d6354'], new: ['#4c4845', '#e3dfd6', '#7c5449', '#6b6058'] };
const FRAME = { old: ['#4a2f1e', '#e8e5dc', '#6b4329', '#2f3436'], middle: ['#5b3b27', '#e8e6de', '#3b3f41', '#7b8386'], new: ['#1f2224', '#2b2f31', '#3a3d3f', '#1f2224'] };
const EDGE = { old: ['#e3e0d7', '#3c3a37', '#4b5a52', '#2e2f30'], middle: ['#e7e5dd', '#8b9092', '#5a4a3c', '#3a3d3f'], new: ['#2b2e30', '#e9e7e1', '#4a4d4f', '#2b2e30'] };
const TIMBER = ['#6b4a31', '#8a6442', '#4a3a2e', '#9b8f80', '#2f2b28'], LEAF = ['#5b3a26', '#7a4e2e', '#2f3f39', '#3a3d40', '#8a5f3a', '#6e2f26'];
const WOOD = [STYLE.plain, TEXTURE.wood, 0.3], CONCRETE = C('#a39f96'), POURED = [STYLE.plain, TEXTURE.concrete, 0.4], LAMP = [STYLE.metal, 1, 0.2];

/** Is this a house the rule below draws? */
export const isVilla = (b: Building) => b.v != null && b.r === 'flat' && !b.i && !b.t && !b.lo && b.g == null && (b.u === 'house' || b.u === 'home') && b.f <= 3 && b.h > 2.6;

type Bay = Hole & { across: number; up: number; kind?: 'door' | 'garage' };

/** An outline without the smallest jogs of the survey, clockwise as seen on the map. */
function tidy(b: Building): P2[] {
  let r = (area(b.p) > 0 ? b.p : [...b.p].reverse()) as P2[];
  for (let again = true; again && r.length > 4;) {
    again = false;
    for (let i = 0; i < r.length; i++) {
      const a = r[(i + r.length - 1) % r.length], p = r[i], c = r[(i + 1) % r.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, off = Math.abs((p[0] - a[0]) * (c[1] - a[1]) - (p[1] - a[1]) * (c[0] - a[0])) / l;
      if (off < 0.12 || Math.hypot(p[0] - a[0], p[1] - a[1]) < 0.15) { r = r.filter((_, k) => k !== i); again = true; break; }
    }
  }
  return r;
}

/** Crushed stone along the foot of every such house and of Lehtisaari's flats, where grass or beds would otherwise touch the wall. */
export function stoneStrips(world: World, t: Terrain): Cover[] {
  const soft = new Set(['yard', 'lawn', 'meadow', 'forest', 'plants'].map((n) => SURFACES.indexOf(n as (typeof SURFACES)[number]))), k = SURFACES.indexOf('gravel'), out: Cover[] = [], WIDE = 0.62;
  for (const b of world.buildings) if (isVilla(b) || /^Lehtisaaren (nauha|parveke|torni|terassi|kauppa)/.test(b.n ?? '')) for (const s of sidesOf(tidy(b))) {
    const n = Math.max(1, Math.round((s.len + 2 * WIDE) / 1.3)), at = (i: number, o: number) => { const [x, , z] = s.at(-WIDE + ((s.len + 2 * WIDE) * i) / n, o, 0); return [x, z]; };
    for (let i = 0; i < n; i++) { const [x, , z] = s.at(-WIDE + ((s.len + 2 * WIDE) * (i + 0.5)) / n, 0.35, 0), c = t.surface(x, z); if (!soft.has(c as number)) continue; const [p, q, r, v] = [at(i, -0.2), at(i + 1, -0.2), at(i + 1, WIDE), at(i, WIDE)]; out.push({ k, p: [...p, ...q, ...r, ...p, ...r, ...v] }); }
  }
  return out;
}

/** Draws the house and returns where its front doors are. */
export function villa(m: Mesher, b: Building, t: Terrain, town?: Town): P2[] {
  const f = m.fine ?? m, ring = tidy(b), [sx, sz] = b.p[0], roll = (x: number, z: number, k: number) => { const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); }, lot = (k: number) => roll(sx, sz, k), taste = (k: number) => (b.s == null ? lot(k) : roll(b.s, b.y, k)), pick = <T,>(l: readonly T[], k: number) => l[Math.floor(taste(k) * l.length)];
  const age: Age = b.y && b.y < 1975 ? 'old' : b.y && b.y < 2000 ? 'middle' : b.y ? 'new' : 'middle', brick = b.m === 'brick' || (!b.m && taste(1) < 0.45), timber = b.m === 'wood', stone = b.m === 'stone';
  const wall = b.c ? new THREE.Color(b.c) : C(brick ? pick(BRICK[age], 2) : timber ? pick(TIMBER, 2) : stone ? '#c6bfb1' : pick(RENDER[age], 2)), skin = [STYLE.plain, brick ? TEXTURE.brick : timber ? TEXTURE.wood : stone ? TEXTURE.rock : TEXTURE.render, lot(3)];
  const frame = C(pick(FRAME[age], 4)), edge = C(pick(EDGE[age], 5)), panel = C(pick(TIMBER, 6)), leaf = C(pick(LEAF, 7)), deep = age === 'new' ? 0.2 : 0.13;
  // The floor lies a hand above the ground on the side of the street, where the door is; where the plot falls away behind, the plinth shows.
  const ground = ring.map(([x, z]) => t.ground(x, z)), low = Math.min(...ground), high = Math.max(...ground), mean = ground.reduce((s, y) => s + y, 0) / ground.length;
  const way: P2 = [Math.sin(b.v!), Math.cos(b.v!)], sides = sidesOf(ring), out = (s: Side): P2 => [-s.dz, s.dx], facing = (s: Side) => out(s)[0] * way[0] + out(s)[1] * way[1], south = (s: Side) => out(s)[1];
  const step = sides.filter((s) => facing(s) > 0.55).flatMap((s) => [0.25, 0.5, 0.75].map((v) => { const [x, , z] = s.at(s.len * v, 0.9, 0); return { y: t.ground(x, z), w: s.len }; })), door = step.length ? step.reduce((v, q) => v + q.y * q.w, 0) / step.reduce((v, q) => v + q.w, 0) : (mean + high) / 2;
  const y0 = Math.max(mean - 0.3, Math.min(door + 0.1, low + 2.1));
  const storey = Math.max(2.65, Math.min(3.15, (b.h - 0.5) / b.f)), roofline = y0 + b.f * storey, eaves = age === 'old', top = roofline + (eaves ? 0.12 : 0.38);
  const units = b.u === 'house' ? 1 : Math.max(1, Math.min(9, Math.round(area(ring) / 125)));
  const clear = (s: Side, u: number, o: number, lo: number, hi: number) => { const [x, , z] = s.at(u, o, 0); return !inRing(x, z, ring) && !town?.filled(x, z, lo, hi, b); };
  const groundAt = (s: Side, u: number, o: number) => { const [x, , z] = s.at(u, o, 0); return t.ground(x, z); };
  const holes: Bay[][] = sides.map(() => []), fits = (k: number, h: { u0: number; u1: number; y0: number; y1: number }, gap = 0.35) => h.u0 > 0.3 && h.u1 < sides[k].len - 0.3 && holes[k].every((q) => h.u0 > q.u1 + gap || h.u1 < q.u0 - gap || h.y0 > q.y1 + 0.2 || h.y1 < q.y0 - 0.2);

  // Ways in: one for each home, spread along the walls that look to the street.
  const fronts = sides.map((s, k) => ({ s, k })).filter(({ s }) => facing(s) > 0.55 && s.len > 1.9), entries: { s: Side; u: number }[] = [];
  const doorOn = (k: number, u: number) => {
    const s = sides[k], w = age === 'new' ? 1.5 : 1.35, h = { u0: u - w / 2, u1: u + w / 2, y0, y1: y0 + 2.2 }, g = groundAt(s, u, 0.8);
    if (!fits(k, h, 0.3) || g > y0 + 0.5 || g < y0 - 1.7 || Math.abs(groundAt(s, u, 1.6 + (y0 - g) * 2) - g) > 0.55 || !clear(s, u, 0.7, y0, y0 + 2) || !clear(s, u, 1.6, y0, y0 + 2)) return false;
    holes[k].push({ ...h, across: 2, up: 1, kind: 'door' }); entries.push({ s, u }); return true;
  };
  // Where the map has laid a path to a door, the door is there.
  for (const [x, z] of b.w ?? []) for (const { s, k } of fronts) {
    const [ax, , az] = s.at(0, 0, 0), u = (x - ax) * s.dx + (z - az) * s.dz, o = (z - az) * s.dx - (x - ax) * s.dz;
    if (Math.abs(o) < 0.5 && u > 0 && u < s.len) { for (const d of [0, 0.25, -0.25, 0.5, -0.5]) if (doorOn(k, Math.max(1.0, Math.min(s.len - 1.0, u)) + d)) break; break; }
  }
  const along = fronts.reduce((l, { s }) => l + s.len, 0);
  if (!entries.length) for (let i = 0; i < units; i++) {
    let at = along * (i + (units > 1 ? 0.5 : 0.36 + 0.3 * lot(8))) / units;
    for (const { s, k } of fronts) { if (at <= s.len) { for (const d of [0, 0.8, -0.8, 1.8, -1.8, 3, -3]) if (doorOn(k, Math.max(1.1, Math.min(s.len - 1.1, at)) + d)) break; break; } at -= s.len; }
  }
  if (!entries.length) for (const { s, k } of sides.map((s, k) => ({ s, k })).sort((p, q) => facing(q.s) - facing(p.s))) if ([0.5, 0.3, 0.7].some((v) => doorOn(k, s.len * v))) break;
  // Some have their upper floor in boards; in others a tall window lights the stairs beside the door, or the short walls between the jogs are of boards.
  const boarded = b.f > 1 && !timber && taste(40) < 0.24, clad = !boarded && !timber && taste(42) < 0.5;
  if (b.f > 1 && !boarded && taste(41) < 0.6) for (const { s, u } of entries.slice(0, 4)) {
    const k = sides.indexOf(s), w = age === 'new' ? 0.7 : 0.95; for (const at of [u + 2.6, u - 2.3]) { const h = { u0: at - w / 2, u1: at + w / 2, y0: y0 + 0.55, y1: roofline - 0.42 }; if (h.y0 > groundAt(s, at, 0.5) + 0.25 && fits(k, h) && clear(s, at, 0.4, h.y0, h.y1)) { holes[k].push({ ...h, across: 1, up: Math.max(2, Math.round((h.y1 - h.y0) / 1.15)) }); break; } }
  }
  // A garage in the front of single houses, where a car can drive in on the level.
  if (units === 1 && (!b.y || b.y >= 1958) && lot(9) < 0.6) for (const { s, k } of [...fronts].sort((p, q) => q.s.len - p.s.len)) {
    const w = s.len > 12 && age !== 'old' ? 4.8 : 2.6, spot = [w / 2 + 0.5, s.len - w / 2 - 0.5].find((u) => fits(k, { u0: u - w / 2, u1: u + w / 2, y0, y1: y0 + 2.2 }, 0.6) && Math.abs(groundAt(s, u, 1) - y0) < 0.4 && clear(s, u, 3, y0, y0 + 2));
    if (spot != null) { holes[k].push({ u0: spot - w / 2, u1: spot + w / 2, y0: y0 - 0.02, y1: y0 + 2.15, across: 1, up: 1, kind: 'garage' }); break; }
  }

  const balconies: { s: Side; u0: number; u1: number; y: number }[] = [], bands: { s: Side; u0: number; u1: number; y0: number; y1: number }[] = [], ribbon = eaves && taste(10) < 0.6;
  sides.forEach((s, k) => {
    if (s.len < 1.3) return;
    const front = facing(s) > 0.55, garden = !front && (facing(s) < -0.45 || south(s) > 0.6);
    for (let i = 0; i < b.f; i++) {
      const y = y0 + i * storey, n = Math.max(1, Math.round(s.len / (garden ? (age === 'new' ? 4.4 : 3.7) : front ? 3.1 : 4.6))), bay = s.len / n;
      if (front && ribbon && i === b.f - 1 && s.len > 6) {
        // A band of windows right under the roof, with boards between them.
        const m_ = Math.max(2, Math.round((s.len - 1.4) / 2.1)), w = (s.len - 1.4) / m_, lo = b.f > 1 ? y + 1.05 : y + 1.45, hi = y + storey - 0.28; let first = -1;
        for (let j = 0; j <= m_; j++) {
          const h = { u0: 0.7 + w * j + 0.12, u1: 0.7 + w * (j + 1) - 0.12, y0: lo, y1: hi }, ok = j < m_ && fits(k, h, 0.1) && clear(s, (h.u0 + h.u1) / 2, 0.4, lo, hi);
          if (ok) { holes[k].push({ ...h, across: j % 2 ? 1 : 2, up: 1 }); if (first < 0) first = j; } else if (first >= 0) { bands.push({ s, u0: 0.7 + w * first, u1: 0.7 + w * j, y0: lo, y1: hi }); first = -1; }
        }
        continue;
      }
      for (let j = 0; j < n; j++) {
        const mid = bay * (j + 0.5), r = lot(20 + k * 7 + i * 31 + j); let h: Bay;
        if (garden) {
          const w = Math.min(bay - 0.7, age === 'new' ? 3.6 : 2.7), full = i === 0 || (units > 1 ? j % 2 === 0 : r < 0.45); if (w < 0.6) continue;
          const drop = y - groundAt(s, mid, 0.9), door = full && (i > 0 || drop < 1.1);
          h = { u0: mid - w / 2, u1: mid + w / 2, y0: door ? y + 0.04 : y + 0.5, y1: y + (age === 'new' ? storey - 0.38 : 2.28), across: w > 2.9 ? 3 : w > 1.3 ? 2 : 1, up: 1 };
          if (i > 0 && door && w > 1.6 && balconies.length < 2 * units + 1) balconies.push({ s, u0: Math.max(0.1, h.u0 - 0.35), u1: Math.min(s.len - 0.1, h.u1 + 0.35), y });
        } else if (front) {
          // Narrow upright slits or small squares, not the same in every bay.
          if (r < 0.22) continue; const slit = age !== 'old' && r < 0.62, w = slit ? 0.55 : Math.min(bay - 0.8, r > 0.85 ? 1.9 : 1.15); if (w < 0.4) continue;
          h = { u0: mid - w / 2, u1: mid + w / 2, y0: y + (slit ? 0.35 : i ? 0.95 : 1.15), y1: y + 2.28, across: w > 1.2 ? 2 : 1, up: 1 };
        } else {
          if (r < 0.4 || s.len < 2.4) continue; const w = Math.min(bay - 0.8, r > 0.8 ? 1.5 : 0.8); if (w < 0.4) continue;
          h = { u0: mid - w / 2, u1: mid + w / 2, y0: y + 0.95, y1: y + 2.28, across: w > 1.1 ? 2 : 1, up: 1 };
        }
        if (h.y0 < groundAt(s, mid, 0.5) + 0.12) h.y0 = groundAt(s, mid, 0.5) + 0.3;
        if (h.y1 - h.y0 > 0.5 && fits(k, h) && clear(s, h.u0, 0.4, h.y0, h.y1) && clear(s, h.u1, 0.4, h.y0, h.y1)) holes[k].push(h);
      }
    }
  });

  // No long blank walls: the widest gap in a row gets one more window until every gap is what people live with.
  sides.forEach((s, k) => {
    if (s.len < 3.4) return;
    const front = facing(s) > 0.55, garden = !front && (facing(s) < -0.45 || south(s) > 0.6), most = garden ? 3.4 : front ? 4.3 : 5.4;
    for (let i = 0; i < b.f; i++) {
      const y = y0 + i * storey, no: [number, number][] = [];
      for (let n = 0; n < 14; n++) {
        const row = [...holes[k].filter((h) => h.y1 > y + 0.5 && h.y0 < y + storey - 0.3).map((h): [number, number] => [h.u0, h.u1]), ...no, [s.len, s.len] as [number, number]].sort((p, q) => p[0] - q[0]); let a = 0, c = 0, from = 0;
        for (const [u0, u1] of row) { if (u0 - from > c - a) { a = from; c = u0; } from = Math.max(from, u1); }
        if (c - a <= most) break;
        const r = lot(60 + k * 11 + i * 37 + n), w = garden ? 1.9 : r < 0.3 && age !== 'old' ? 0.55 : r < 0.75 ? 1.15 : 1.8, u = c - a > 2 * most ? a + most * (0.75 + 0.2 * r) : (a + c) / 2, slit = w < 0.6, g = groundAt(s, u, 0.5);
        const h: Bay = { u0: u - w / 2, u1: u + w / 2, y0: Math.max(y + (slit ? 0.35 : i || garden ? 0.95 : 1.15), g + 0.3), y1: y + 2.28, across: w > 1.2 ? 2 : 1, up: 1 };
        if (h.y1 - h.y0 > 0.45 && fits(k, h) && clear(s, h.u0, 0.4, h.y0, h.y1) && clear(s, h.u1, 0.4, h.y0, h.y1)) holes[k].push(h); else no.push([u - 0.4, u + 0.4]);
      }
    }
  });

  sides.forEach((s, k) => {
    if (s.len < 0.05) return;
    const split = y0 + storey - 0.12, lay = (lo: number, hi: number, boards: boolean) => pierced(m, s, lo, hi, holes[k].filter((h) => h.y0 >= lo - 0.05 && h.y1 <= hi + 0.05), boards ? panel : wall, boards ? [STYLE.plain, TEXTURE.wood, lot(3)] : skin, deep);
    if (boarded) { lay(y0 - 0.02, split, false); lay(split, top, true); beam(f, s, 0, s.len, 0, 0.03, split - 0.05, split + 0.03, edge, METAL); } else lay(y0 - 0.02, top, clad && s.len > 1 && s.len < 4.6 && !holes[k].some((h) => h.kind));
    // Rainwater comes down at one end of the longer walls, and halfway along the longest.
    if (s.len > 5) for (const u of s.len > 17 ? [0.22, s.len / 2] : [0.22]) if (holes[k].every((h) => u < h.u0 - 0.08 || u > h.u1 + 0.08) && clear(s, u, 0.3, y0, top)) { const g = groundAt(s, u, 0.15); beam(f, s, u - 0.045, u + 0.045, 0.02, 0.11, g + 0.12, top - 0.1, edge, METAL); beam(f, s, u - 0.045, u + 0.045, 0.02, 0.26, g + 0.08, g + 0.16, edge, METAL); for (let y = g + 1; y < top - 0.4; y += 1.7) beam(f, s, u - 0.06, u + 0.06, 0, 0.12, y, y + 0.03, C('#6d7274'), METAL); }
    // Plinth, set back a little as the wall stands over it.
    if (low < y0 - 0.02) m.quad([s.at(0, -0.025, low - 0.7), s.at(0, -0.025, y0), s.at(s.len, -0.025, y0), s.at(s.len, -0.025, low - 0.7)], [-s.dz, 0, s.dx], C('#8f8c85'), [[0, 0, 0, 3], [0, y0 - low + 0.7, 0, 3], [s.len, y0 - low + 0.7, 0, 3], [s.len, 0, 0, 3]], POURED);
    holes[k].forEach((h, i) => opening(m, f, s, h, i));
  });
  function opening(m: Mesher, f: Mesher, s: Side, h: Bay, i: number) {
    const w = h.u1 - h.u0, tall = h.y1 - h.y0, d = -deep;
    if (h.kind === 'garage') {
      beam(m, s, h.u0, h.u1, d, d + 0.05, h.y0, h.y1, age === 'old' || taste(11) < 0.4 ? panel : frame, age === 'old' || taste(11) < 0.4 ? WOOD : METAL);
      for (let y = h.y0 + 0.5; y < h.y1 - 0.2; y += 0.5) beam(f, s, h.u0, h.u1, d + 0.04, d + 0.055, y, y + 0.018, C('#1f2123'), METAL);
      return;
    }
    if (h.kind === 'door') {
      const u = h.u0 + 0.98; glass(m, s, h.u0, h.u1, h.y0, h.y1, d, w, tall, 0.4);
      beam(m, s, h.u0 + 0.05, u, d, d + 0.06, h.y0 + 0.02, h.y1 - 0.05, leaf, WOOD); if (lot(12) < 0.5) glass(f, s, h.u0 + 0.7, h.u0 + 0.82, h.y0 + 0.35, h.y1 - 0.3, d + 0.066, 0.12, 1.5, 0.5);
      for (const [p, q] of [[h.u0, h.u0 + 0.05], [u, u + 0.06], [h.u1 - 0.05, h.u1]]) beam(f, s, p, q, d, d + 0.08, h.y0, h.y1, frame, METAL); beam(f, s, h.u0, h.u1, d, d + 0.08, h.y1 - 0.05, h.y1, frame, METAL);
      beam(f, s, u - 0.12, u - 0.095, d + 0.06, d + 0.12, h.y0 + 0.85, h.y0 + 1.35, C('#b4b8ba'), METAL);
      return;
    }
    glass(m, s, h.u0, h.u1, h.y0, h.y1, d, w / h.across, tall, 0.12 + ((i * 0.37 + s.len * 0.21 + lot(13)) % 0.8));
    const e = 0.055; for (const u of [h.u0, h.u1 - e]) beam(f, s, u, u + e, d, d + 0.07, h.y0, h.y1, frame, METAL); for (const y of [h.y0, h.y1 - e]) beam(f, s, h.u0, h.u1, d, d + 0.07, y, y + e, frame, METAL);
    for (let j = 1; j < h.across; j++) { const u = h.across === 2 && w < 2 ? h.u0 + w * 0.36 : h.u0 + (w * j) / h.across; beam(f, s, u - 0.03, u + 0.03, d, d + 0.065, h.y0, h.y1, frame, METAL); }
    for (let j = 1; j < h.up; j++) { const y = h.y0 + (tall * j) / h.up; beam(f, s, h.u0, h.u1, d, d + 0.065, y - 0.025, y + 0.025, frame, METAL); }
    if (h.y0 > y0 + 0.2) beam(f, s, h.u0 - 0.03, h.u1 + 0.03, d + 0.05, 0.05, h.y0 - 0.035, h.y0, edge, METAL);
  }
  // Boards that tie the windows of a band together.
  for (const q of bands) {
    const mine = holes[sides.indexOf(q.s)].filter((h) => h.y0 === q.y0 && h.u0 >= q.u0 && h.u1 <= q.u1).sort((p, r) => p.u0 - r.u0); let u = q.u0;
    for (const h of [...mine.map((h) => [h.u0, h.u1]), [q.u1, q.u1]]) { if (h[0] - u > 0.03) beam(m, q.s, u, h[0], 0, 0.02, q.y0, q.y1, panel, WOOD); u = h[1]; }
  }

  for (const { s, u } of entries) {
    // Steps, a mat, a slab overhead that reaches past the door, and a lamp beside it.
    const g = groundAt(s, u, 1.6), rise = y0 - 0.03 - g, n = Math.max(1, Math.min(9, Math.round(rise / 0.16)));
    beam(m, s, u - 1.0, u + 1.0, 0, 1.25, Math.min(g, y0) - 0.5, y0 - 0.03, CONCRETE, POURED);
    for (let k = 1; k < n; k++) beam(m, s, u - 0.8, u + 0.8, 1.25 + (k - 1) * 0.31, 1.25 + k * 0.31, g - 0.5, y0 - 0.03 - (rise * k) / n, CONCRETE, POURED);
    beam(f, s, u - 0.55, u + 0.35, 0.12, 0.7, y0 - 0.04, y0 - 0.015, C('#2b2d2e'), METAL);
    const y = y0 + 2.42; if (y < roofline - 0.1 || !eaves) { beam(m, s, u - 1.15, u + 1.35, 0, 1.45, y, y + (age === 'new' ? 0.1 : 0.16), edge, METAL); beam(f, s, u - 1.1, u + 1.3, 0.02, 1.4, y - 0.02, y, panel, WOOD); }
    if (age !== 'middle') beam(m, s, u + 0.76, Math.min(s.len, u + 2.0), 0, 0.035, y0, y, panel, WOOD);
    beam(f, s, u - 1.0, u - 0.88, 0, 0.1, y0 + 1.75, y0 + 2.0, C('#d9d4c4'), LAMP);
  }

  for (const { s, u0, u1, y } of balconies) {
    if (![0.4, 1.5].every((o) => [u0, u1].every((u) => clear(s, u, o, y, y + 2)))) continue;
    beam(m, s, u0, u1, 0, 1.45, y - 0.2, y - 0.02, age === 'new' ? edge : C('#c9c6bd'), age === 'new' ? METAL : POURED);
    const rail: [number, number, number, number][] = [[u0 + 0.04, 0, u0 + 0.04, 1.4], [u0 + 0.04, 1.4, u1 - 0.04, 1.4], [u1 - 0.04, 1.4, u1 - 0.04, 0]];
    for (const [a, o, c, p] of rail) if (taste(14) < 0.5) railing(f, s.at(a, o, y), s.at(c, p, y)); else if (o === p) beam(m, s, a, c, o - 0.02, o, y - 0.02, y + 1.0, age === 'new' ? C('#8ea1a6') : panel, age === 'new' ? METAL : WOOD); else beam(m, s, a - 0.02, a + 0.02, 0, 1.4, y - 0.02, y + 1.0, age === 'new' ? C('#8ea1a6') : panel, age === 'new' ? METAL : WOOD);
  }

  // Terraces in front of the largest panes, laid on the ground.
  const wide = sides.map((s, k) => ({ s, h: holes[k].filter((h) => !h.kind && h.y0 < y0 + 0.1) })).filter(({ s, h }) => h.length && facing(s) < 0.55 && s.len > 2.5).sort((p, q) => q.s.len * (1.3 + south(q.s)) - p.s.len * (1.3 + south(p.s)));
  for (const { s, h } of units > 1 ? wide : wide.slice(0, 2)) {
    const u0 = Math.max(0, h[0].u0 - 0.5), u1 = Math.min(s.len, h[h.length - 1].u1 + 0.5), o = 2.9, spots = [u0, (u0 + u1) / 2, u1].flatMap((u) => [0.4, o].map((v) => [u, v]));
    if (!spots.every(([u, v]) => { const [x, , z] = s.at(u, v, 0), c = t.surface(x, z); return clear(s, u, v, y0, y0 + 2) && !(c & SOLID) && c !== 1 && c !== 2 && t.ground(x, z) > y0 - 1.3 && t.ground(x, z) < y0 + 0.15; })) continue;
    const floor = Math.min(...spots.map(([u, v]) => groundAt(s, u, v))), boards = lot(15) < 0.5, tone = C(boards ? pick(['#8f7a62', '#7a6550', '#9a9186'], 16) : '#a8a49b');
    beam(m, s, u0, u1, 0, o, floor - 0.4, y0 - 0.05, tone, boards ? WOOD : POURED);
    if (y0 - floor > 0.75) for (const [a, p, c, q] of [[u0, 0, u0, o], [u0, o, u1, o], [u1, o, u1, 0]]) railing(f, s.at(a, p, y0 - 0.05), s.at(c, q, y0 - 0.05), 0.95);
    if (age !== 'old' && taste(17) < 0.45 && b.f * storey > 2.6) {
      // A pergola: posts and open rafters.
      const y = y0 + 2.45, c = C(lot(18) < 0.5 ? '#e6e3da' : '#5a4636'); for (const u of [u0 + 0.1, (u0 + u1) / 2, u1 - 0.1]) beam(m, s, u - 0.05, u + 0.05, o - 0.15, o - 0.05, y0 - 0.1, y, c, WOOD);
      beam(m, s, u0, u1, o - 0.17, o - 0.03, y, y + 0.14, c, WOOD); for (let u = u0 + 0.1; u < u1; u += 0.55) beam(f, s, u - 0.025, u + 0.025, 0, o + 0.15, y + 0.14, y + 0.26, c, WOOD);
    }
    if (units === 1) {
      // Somewhere to sit.
      const u = (u0 + u1) / 2, [x, , z] = s.at(u, 1.7, 0), y = y0 - 0.05, c = C('#4a4d4f'); box(f, x, z, s.dx, s.dz, 0.8, 0.42, y + 0.70, y + 0.73, C('#8a7256'), 0.3, STYLE.plain, TEXTURE.wood);
      for (const [p, q] of [[-0.7, -0.34], [0.7, -0.34], [-0.7, 0.34], [0.7, 0.34]]) { const [i, , j] = s.at(u + p, 1.7 + q, 0); box(f, i, j, s.dx, s.dz, 0.02, 0.02, y, y + 0.70, c, 0.3, STYLE.metal); }
      for (const [p, q] of [[-0.4, -0.75], [0.4, -0.75], [-0.4, 0.75], [0.4, 0.75]]) { const [i, , j] = s.at(u + p, 1.7 + q, 0), [bx, , bz] = s.at(u + p, 1.7 + q * 1.28, 0); box(f, i, j, s.dx, s.dz, 0.22, 0.21, y + 0.42, y + 0.45, c, 0.3, STYLE.metal); box(f, bx, bz, s.dx, s.dz, 0.22, 0.012, y + 0.45, y + 0.84, c, 0.3, STYLE.metal); for (const e of [-0.2, 0.2]) { const [v, , w] = s.at(u + p + e, 1.7 + q, 0); box(f, v, w, s.dx, s.dz, 0.012, 0.19, y, y + 0.42, c, 0.3, STYLE.metal); } }
    }
  }

  // Roof: a thin slab that reaches out over the walls, or a low parapet under a metal cap.
  const felt = C(b.k?.[1] ?? '#55575a'), cover = b.k?.[0] === 'copper' ? STYLE.sheet : STYLE.roof;
  if (eaves) {
    const over = grow(ring, 0.25 + 0.35 * taste(19)), r = sidesOf(over);
    cap(m, over, top + 0.1, felt, cover); cap(m, over, top - 0.12, C('#d8d4c9'), STYLE.plain, false); for (const s of r) pane(m, s, top - 0.12, top + 0.14, edge);
  } else {
    const inner = grow(ring, -0.26), out_ = grow(ring, 0.035); cap(m, ring, top - 0.32, felt, cover);
    ring.forEach((_, i) => { const j = (i + 1) % ring.length, at = (r: P2[], k: number, y: number) => [r[k][0], y, r[k][1]]; m.face([at(inner, i, top - 0.33), at(inner, i, top), at(inner, j, top), at(inner, j, top - 0.33)], wall, FLAT, false); m.face([at(out_, i, top + 0.03), at(out_, j, top + 0.03), at(inner, j, top + 0.03), at(inner, i, top + 0.03)], edge, METAL); });
    for (const s of sidesOf(out_)) pane(m, s, top - 0.07, top + 0.03, edge);
  }
  function pane(m: Mesher, s: Side, lo: number, hi: number, c: THREE.Color) { m.quad([s.at(0, 0, lo), s.at(0, 0, hi), s.at(s.len, 0, hi), s.at(s.len, 0, lo)], [-s.dz, 0, s.dx], c, [[0, 0, 0, 3], [0, hi - lo, 0, 3], [s.len, hi - lo, 0, 3], [s.len, 0, 0, 3]], METAL); }

  // Chimneys, rooflights and vents, well in from the edge.
  const inside: P2[] = [], safe = grow(ring, -1.1), xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), up = eaves ? top + 0.1 : top - 0.32;
  for (let x = Math.min(...xs) + 1.2; x < Math.max(...xs); x += 1.3) for (let z = Math.min(...zs) + 1.2; z < Math.max(...zs); z += 1.3) if (inRing(x, z, safe) && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([i, j]) => inRing(x + i, z + j, ring))) inside.push([x, z]);
  const d = sides.reduce((p, q) => (q.len > p.len ? q : p)), put = (k: number, share: number) => { if (!inside.length) return null; return inside.splice(Math.floor(((share + lot(30 + k) * 0.12) % 1) * inside.length), 1)[0]; };
  for (let k = 0; k < Math.min(6, units); k++) { const p = put(k, (k + 0.5) / Math.min(6, units)); if (!p) break; const h = up + 0.95; box(m, ...p, d.dx, d.dz, 0.42, 0.3, up - 0.2, h, brick ? wall : C(taste(31) < 0.5 ? '#e0dcd2' : '#8a5140'), 0.4, STYLE.plain, brick || taste(31) >= 0.5 ? TEXTURE.brick : TEXTURE.render); box(m, ...p, d.dx, d.dz, 0.47, 0.35, h, h + 0.08, C('#4a4c4d'), 0.3, STYLE.metal); }
  for (let k = 0; k < Math.min(8, units + 1); k++) { const p = put(k + 10, (k + 0.2) / (units + 1)); if (!p) break; box(m, ...p, d.dx, d.dz, 0.55, 0.45, up - 0.1, up + 0.26, C('#d7d8d4'), 0.3, STYLE.metal); box(f, ...p, d.dx, d.dz, 0.48, 0.38, up + 0.26, up + 0.31, C('#9fb4bd'), 0.3, STYLE.metal); }
  for (let k = 0; k < Math.min(8, units + 2); k++) { const p = put(k + 20, k / (units + 2) + 0.05); if (!p) break; box(f, ...p, d.dx, d.dz, 0.06, 0.06, up - 0.1, up + 0.42, C('#6d7274'), 0.3, STYLE.metal); box(f, ...p, d.dx, d.dz, 0.1, 0.1, up + 0.42, up + 0.48, C('#4a4c4d'), 0.3, STYLE.metal); }
  return entries.map(({ s, u }) => { const [x, , z] = s.at(u, 0, 0); return [x, z]; });
}
