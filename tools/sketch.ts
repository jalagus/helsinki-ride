// Draws the whole world roughly, from its blocks: one coarse file of all of it, and fine ones of 1200 m square. Run by tools/sketch.mjs.
import * as THREE from 'three';
import { addBuilding, Mesher, Town } from '../src/world/buildings';
import { DRAFT } from '../src/world/crossings';
import type { Building } from '../src/world/data';
import type { Facts } from '../src/world/facts';
import { FarGround } from '../src/world/farShore';
import { landmark } from '../src/world/landmarks';
import { squareOf } from '../src/world/nearWays';
import { isVilla, villa } from '../src/world/north/villa';
import { BLOCK, type BlockData, type Place } from '../src/world/blocks';
import { BEYOND, hungAs, short, type Sketch, type SketchHead, stepped, TILE, writeSketch } from '../src/world/sketch';
import { boxOf } from '../src/world/squares';
import { STYLE } from '../src/world/styles';
import { SOLID, WATER } from '../src/world/surfaces';
import { inRing, type Terrain } from '../src/world/terrain';
import { bytesOf, type FolderBlocks } from './folder';
import { ring } from './outline';

type P2 = [number, number];
const FINE = 2.5, COARSE = 10, FAR = 20;
/** The same for the whole: metres between classes of ground and between heights, and from which height or ground plan a house is seen from kilometres away. */
const WHOLE = { fine: 20, coarse: 40, tall: 12, large: 900 };
/** Metres to which the land goes on beyond the end of the world where nobody has measured it, and the wood drawn on it. */
const ONWARD = 3000, WOOD = 14;

const middle = (p: readonly P2[]): P2 => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

/** Walls and roof of a house as the game paints them: drawn with its own code, whoever modelled it, and averaged over the faces. Glass counts only where there is little else. */
function looksOf(b: Building, t: Terrain, town: Town): { wall: string; roof: string; hung: NonNullable<Mesher['hung']> } {
  const m = new Mesher(), hung: NonNullable<Mesher['hung']> = (m.hung = []); m.lived = new Mesher(); /* what people keep on balconies is no colour of the wall */ if (!landmark(m, b, t)) { if (isVilla(b)) villa(m, b, t, town); else addBuilding(m, b, t, true, town); }
  const { pos: p, nor, col, style } = m, sums = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
  for (let k = 0; k * 3 < p.length; k += 3) {
    const i = k * 3, up = nor[i + 1]; if (hung.length && style[i] === STYLE.balcony) continue; /* The floors of balconies are pale and together as large as the roof: they are no colour of it. */ const to = up > 0.3 ? (hung.length && style[i] === STYLE.plain ? 3 : 1) : up < -0.3 ? -1 : style[i] === STYLE.glazed ? 2 : 0; if (to < 0) continue;
    const u = [0, 1, 2].map((q) => p[i + 3 + q] - p[i + q]), v = [0, 1, 2].map((q) => p[i + 6 + q] - p[i + q]), size = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]), sum = sums[to];
    for (let q = 0; q < 3; q++) sum[q] += size * col[i + q]; sum[3] += size;
  }
  if (sums[2][3] > 3 * sums[0][3]) sums[2].forEach((v, q) => { sums[0][q] += v; });
  if (sums[3][3] > 3 * sums[1][3]) sums[1] = sums[3];
  // Few shades, so that houses share them.
  const hex = ([r, g, l, n]: number[], other: string) => (n ? `#${new THREE.Color(r / n / 255, g / n / 255, l / n / 255).getHexString().replace(/../g, (h) => Math.min(255, Math.round(parseInt(h, 16) / 6) * 6).toString(16).padStart(2, '0'))}` : other);
  return { wall: hex(sums[0], '#c4b8a6'), roof: hex(sums[1], '#6b655f'), hung };
}

/** A quarter of a block's width, on which every sheet's blocks begin: whose numbers count there, or null where nobody has any. */
interface Cell { p: Place; d: BlockData; x: number; z: number }
const CELL = 50, N = BLOCK / 4;

interface House { p: P2[]; foot: number; top: number; wall: string; roof: string; pitched: boolean; /** Sides with balconies: which, the colour of the parapets, and `hungAs`. */ hung: [side: number, paint: string, as: number][] }
type Tree = [x: number, z: number, tall: number, conifer: number];
/** A fine square with what the whole takes from it. */
interface Tile { sketch: Sketch; houses: House[]; /** Share of each 40 m square under crowns, times their height. */ wood: Float32Array }
const area = (p: readonly P2[]) => Math.abs(p.reduce((s, [a, b], i) => { const [u, v] = p[(i + 1) % p.length]; return s + a * v - u * b; }, 0)) / 2;

/** Which sides of the simpler outline carry the balconies of the real house, and how. */
function sidesOf(p: readonly P2[], all: NonNullable<Mesher['hung']>, rows: number): House['hung'] {
  const by = new Map<number, typeof all>(); for (const q of all) {
    let best = -1, off = 8; p.forEach(([ax, az], i) => { const [bx, bz] = p[(i + 1) % p.length], l = Math.hypot(bx - ax, bz - az); if (l < 4) return; const dx = (bx - ax) / l, dz = (bz - az) / l, u = (q.x - ax) * dx + (q.z - az) * dz, d = Math.abs((q.x - ax) * dz - (q.z - az) * dx); if (Math.abs(dx * q.dx + dz * q.dz) > 0.9 && u > -1 && u < l + 1 && d < off) { off = d; best = i; } }); // the outline may run metres beside a wall with many corners
    if (best >= 0) by.set(best, [...(by.get(best) ?? []), q]);
  }
  return [...by].map(([i, q]) => {
    const [a, b] = [p[i], p[(i + 1) % p.length]], { every, wide, front, glass } = q[0], from = Math.max(1, Math.min(...q.map((v) => v.f))), bays = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / ROUGH_BAY), places = Math.ceil((bays - 1.5) / every) * Math.max(1, rows - from);
    return [i, step6(front), hungAs(every, from, wide, q.length / Math.max(1, places), q.filter((v) => v.shut).length / q.length, glass)];
  });
}
/** Width of a window bay in the drawing, as in `storeysOf`. */
const ROUGH_BAY = 3.3;
const step6 = (c: THREE.Color) => `#${c.getHexString().replace(/../g, (h) => Math.min(255, Math.round(parseInt(h, 16) / 6) * 6).toString(16).padStart(2, '0'))}`;

/** Puts houses into numbers. */
function listed(at: Pick<Sketch, 'x' | 'z' | 'steps'>, list: readonly House[]) {
  const houses: number[] = [], hung: number[] = [], corners: number[] = [], paints: string[] = [], known = new Map<string, number>(), paintOf = (c: string) => { let k = known.get(c); if (k === undefined) known.set(c, (k = paints.push(c) - 1)); return k; };
  for (const h of list) { for (const [i, c, as] of h.hung) hung.push(houses.length / 6, i, paintOf(c), as); houses.push(Math.max(0, Math.round(h.foot * 10)), Math.max(0, Math.round(h.top * 10)), paintOf(h.wall), (h.pitched ? 1 : 0) + 2 * paintOf(h.roof), corners.length / 2, h.p.length); for (const [x, z] of h.p) corners.push(...stepped(at, x, z)); }
  return { hung: short(hung), houses: Uint32Array.from(houses), corners: short(corners), paints };
}
const NOWHERE = { x: 0, z: 0, step: FAR, w: 0, h: 0 };

/** One fine square, or null where there is nothing but sea. */
export function tileOf(blocks: FolderBlocks, i: number, j: number): Tile | null {
  const x = i * TILE, z = j * TILE, cells = new Map<number, Cell | null | 'mixed'>(), at = { x, z, steps: 10 };
  const place = (u: number, v: number): Cell | null => { const p = blocks.placeOf(u, v); return p && { p, d: blocks.data(p), x: p.x + p.sheet.head.at[0], z: p.z + p.sheet.head.at[1] }; };
  const cell = (u: number, v: number): Cell | null => {
    const a = Math.floor(u / CELL), b = Math.floor(v / CELL), k = squareOf(a, b); let c = cells.get(k);
    if (c === undefined) { const own = new Set([[1, 1], [49, 1], [1, 49], [49, 49], [25, 25]].map(([p, q]) => blocks.sheetAt(a * CELL + p, b * CELL + q))); c = own.size > 1 ? 'mixed' : place(a * CELL + 25, b * CELL + 25); cells.set(k, c); }
    return c === 'mixed' ? place(u, v) : c;
  };
  const classOf = (u: number, v: number) => { const c = cell(u, v); if (!c) return blocks.sheetAt(u, v) ? WATER : BEYOND; const s = c.d.surface[Math.floor(v - c.z) * BLOCK + Math.floor(u - c.x)]; return s !== WATER && s & SOLID ? SOLID : s; };
  const heightOf = (u: number, v: number) => { const c = cell(u, v); if (!c) return 0; const a = Math.min(N - 1e-6, (u - c.x) / 4), b = Math.min(N - 1e-6, (v - c.z) / 4), p = Math.floor(a), q = Math.floor(b), f = a - p, g = b - q, h = c.d.heights, n = N + 1; return (h[q * n + p] * (1 - f) + h[q * n + p + 1] * f) * (1 - g) + (h[(q + 1) * n + p] * (1 - f) + h[(q + 1) * n + p + 1] * f) * g; };
  const gw = TILE / FINE, ground = new Uint8Array(gw * gw); let land = 0;
  for (let b = 0, k = 0; b < gw; b++) for (let a = 0; a < gw; a++, k++) { const c = (ground[k] = classOf(x + (a + 0.5) * FINE, z + (b + 0.5) * FINE)); if (c !== WATER && c !== BEYOND) land++; }
  if (!land) return null;
  // Lakes lie above the sea.
  const lakes = blocks.head.sheets.flatMap((s) => (s.ponds ?? []).map((q) => ({ q, b: boxOf(q.o), dx: s.at[0], dz: s.at[1] })).filter(({ b, dx, dz }) => b.x1 + dx > x && b.x0 + dx < x + TILE && b.z1 + dz > z && b.z0 + dz < z + TILE));
  const lake = (u: number, v: number) => { for (const { q, b, dx, dz } of lakes) { const a = u - dx, c = v - dz; if (a > b.x0 && a < b.x1 && c > b.z0 && c < b.z1 && inRing(a, c, q.o) && !(q.i ?? []).some((g) => inRing(a, c, g))) return q.y; } return null; };
  const hw = TILE / COARSE + 1, heights = new Int16Array(hw * hw);
  for (let b = 0; b < hw; b++) for (let a = 0; a < hw; a++) {
    // A hair inside the square, so that no block beyond it is read for its last row.
    const u = Math.min(x + a * COARSE, x + TILE - 0.01), v = Math.min(z + b * COARSE, z + TILE - 0.01); let dry = 0;
    // A point counts as land where any ground lies round it, or narrow capes and islets would go under.
    for (const [p, q] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) { const c = classOf(u + p, v + q); if (c !== WATER && c !== BEYOND) dry++; }
    const y = dry >= 2 ? Math.max(0.4, heightOf(u, v)) : lake(u, v); heights[b * hw + a] = y == null ? -20 : Math.round(y * 10);
  }

  const houses: House[] = [], list: Tree[] = [], wood = new Float32Array((TILE / WHOLE.coarse) ** 2), here = (u: number, v: number) => u >= x && v >= z && u < x + TILE && v < z + TILE, seen = new Set<string>();
  for (let a = 25; a < TILE; a += CELL) for (let b = 25; b < TILE; b += CELL) for (const [p, q] of [[0, 0], [-24, -24], [24, -24], [-24, 24], [24, 24]]) {
    const c = cell(x + a + p, z + b + q); if (!c) continue; const { p: own, d } = c, name = `${own.sheet.head.area}_${own.key}`; if (seen.has(name)) continue; seen.add(name);
    const [ox, oz] = own.sheet.head.at, rough = own.sheet.head.area === DRAFT, mine = (d.things.buildings ?? []).map((o) => ({ o, mid: middle(o.p) })).filter(({ mid }) => here(mid[0] + ox, mid[1] + oz) && blocks.sheetAt(mid[0] + ox, mid[1] + oz) === own.sheet);
    if (mine.length) {
      const t = rough ? LEVEL(blocks) : blocks.of(own), town = new Town(d.things.buildings!, t);
      for (const { o } of mine) {
        const ring_ = ring(o.p, rough ? 1.2 : 0.8).map(([m, n]): P2 => [m + ox, n + oz]); if (ring_.length > 200) continue; const foot = Math.min(...ring_.map(([m, n]) => cell(m, n) ? heightOf(m, n) : Infinity)); if (!Number.isFinite(foot)) continue;
        const { wall, roof, hung } = looksOf(o, t, town); houses.push({ p: ring_, foot: foot + (o.lo ?? 0), top: foot + o.h, wall, roof, pitched: o.r !== 'flat', hung: sidesOf(ring_, hung.map((q) => ({ ...q, x: q.x + ox, z: q.z + oz })), o.f) });
      }
    }
    for (const [m, n, kind, tall, r] of d.things.trees ?? []) {
      const u = m + ox, v = n + oz; if (tall < 6 || kind === 'bush' || kind === 'log' || !here(u, v)) continue; list.push([u, v, tall, kind === 'pine' || kind === 'spruce' ? 1 : 0]);
      wood[Math.floor((v - z) / WHOLE.coarse) * (TILE / WHOLE.coarse) + Math.floor((u - x) / WHOLE.coarse)] += Math.PI * (r || tall * 0.18) ** 2 * tall;
    }
  }
  // The larger ones, and none that stands right beside a larger one: from a few hundred metres off they are one crown.
  const taken = new Set<number>(), spots = list.sort((a, b) => b[2] - a[2]).filter(([a, b]) => { const k = squareOf(Math.floor(a / 5), Math.floor(b / 5)); if (taken.has(k)) return false; taken.add(k); return true; });
  // Neighbours one after another, in strips of 40 m, so that the differences are small.
  spots.sort((a, b) => Math.floor((a[1] - z) / 40) - Math.floor((b[1] - z) / 40) || a[0] - b[0]);
  const bridges: SketchHead['bridges'] = blocks.head.sheets.flatMap((s) => s.bridges.filter((b) => { const [u, v] = middle(b.o); return here(u + s.at[0], v + s.at[1]) && blocks.sheetAt(u + s.at[0], v + s.at[1])?.head === s; }).map((b) => ({ o: b.o.map(([a, c]): P2 => [+(a + s.at[0]).toFixed(1), +(c + s.at[1]).toFixed(1)]), p: b.p.map(([a, c, y]): [number, number, number] => [+(a + s.at[0]).toFixed(1), +(c + s.at[1]).toFixed(1), +y.toFixed(1)]) })));
  const sketch: Sketch = { ...at, wide: TILE, high: TILE, fine: FINE, coarse: COARSE, far: NOWHERE, bridges, near: new Map(), ground, gw, gh: gw, heights, hw, hh: hw, canopy: new Uint8Array(0), farHeights: new Uint8Array(0), cover: new Uint8Array(0), ...listed(at, houses), trees: short(spots.flatMap(([a, b, t, c]) => [...stepped(at, a, b), Math.round(t * 10), c])) };
  return { sketch, houses, wood };
}
/** Colours do not ask for the lie of the land: a level lawn will do. */
const LEVEL = (blocks: FolderBlocks) => (flat ??= { ...blocks.faint.t, surface: () => 6, ground: () => 0, holds: () => true, doors: [], venues: [], laid: [], flights: [], parks: [], floors: [], cuts: new Map(), bores: [], rails: () => [] } as unknown as Terrain); let flat: Terrain | null = null;

/** Metres above the sea beyond the world's edge, 0 for the sea and null where nobody knows (tools/map/beyond.py). */
const beyond = (() => {
  const file = new URL('map/beyond.bin.gz', import.meta.url); let all: { n: Int32Array; b: Uint8Array } | null = null;
  return (x: number, z: number): number | null => { if (!all) { const b = bytesOf(file.pathname); all = { n: new Int32Array(b, 0, 5), b: new Uint8Array(b, 20) }; } const [x0, z0, step, w, h] = all.n, i = Math.floor((x - x0) / step), j = Math.floor((z - z0) / step), v = i < 0 || j < 0 || i >= w || j >= h ? 255 : all.b[j * w + i]; return v === 255 ? null : v; };
})();
/** Squares that the whole goes on beyond the rough sheet. */
const ROUND = 3;

/** The whole, put together from the fine squares as they are made. */
export class Whole {
  private x: number; private z: number; private wide: number; private high: number; private gw: number; private gh: number; private hw: number; private hh: number;
  private ground: Uint8Array; private heights: Int16Array; private wood: Float32Array; private houses: House[] = []; private bridges: SketchHead['bridges'] = []; private tiles: P2[] = [];
  constructor(private blocks: FolderBlocks, private facts: Pick<Facts, 'far'>) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const p of blocks.all()) { x0 = Math.min(x0, p.mx - BLOCK / 2); z0 = Math.min(z0, p.mz - BLOCK / 2); x1 = Math.max(x1, p.mx + BLOCK / 2); z1 = Math.max(z1, p.mz + BLOCK / 2); }
    // Round the rough sheet it goes on over the land beyond, which nobody else draws there.
    const more = blocks.head.sheets.some((s) => s.area === DRAFT) ? ROUND * TILE : 0; this.x = Math.floor(x0 / TILE) * TILE - more; this.z = Math.floor(z0 / TILE) * TILE - more; this.wide = Math.ceil((x1 + more - this.x) / TILE) * TILE; this.high = Math.ceil((z1 + more - this.z) / TILE) * TILE;
    this.gw = this.wide / WHOLE.fine; this.gh = this.high / WHOLE.fine; this.hw = this.wide / WHOLE.coarse + 1; this.hh = this.high / WHOLE.coarse + 1;
    this.ground = new Uint8Array(this.gw * this.gh).fill(BEYOND); this.heights = new Int16Array(this.hw * this.hh).fill(-20); this.wood = new Float32Array(this.hw * this.hh);
    for (let b = 0; b < this.gh; b++) for (let a = 0; a < this.gw; a++) { const u = this.x + (a + 0.5) * WHOLE.fine, v = this.z + (b + 0.5) * WHOLE.fine; if (blocks.sheetAt(u, v) && (blocks.placeOf(u, v) || !beyond(u, v))) this.ground[b * this.gw + a] = WATER; } // where a sheet has no block and there is land, the world has ended
  }
  /** Numbers of all fine squares that may have something on them. */
  *wanted(): Generator<P2> { for (let j = 0; j < this.high / TILE; j++) for (let i = 0; i < this.wide / TILE; i++) yield [this.x / TILE + i, this.z / TILE + j]; }
  add(i: number, j: number, t: Tile) {
    this.tiles.push([i, j]); const { sketch: s } = t, by = WHOLE.fine / FINE, n = TILE / WHOLE.fine, a0 = (s.x - this.x) / WHOLE.fine, b0 = (s.z - this.z) / WHOLE.fine, count = new Uint16Array(256);
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { count.fill(0); let best = 0; for (let v = 0; v < by; v++) for (let u = 0; u < by; u++) { const c = s.ground[(b * by + v) * s.gw + a * by + u]; if (++count[c] > count[best]) best = c; } this.ground[(b0 + b) * this.gw + a0 + a] = best; }
    const step = WHOLE.coarse / COARSE, m = TILE / WHOLE.coarse, c0 = (s.x - this.x) / WHOLE.coarse, d0 = (s.z - this.z) / WHOLE.coarse;
    for (let b = 0; b <= m; b++) for (let a = 0; a <= m; a++) { const k = (d0 + b) * this.hw + c0 + a; this.heights[k] = Math.max(this.heights[k], s.heights[b * step * s.hw + a * step]); }
    // Wood stands on the points round the squares it was counted in.
    for (let b = 0; b < m; b++) for (let a = 0; a < m; a++) { const w = t.wood[b * m + a] / WHOLE.coarse ** 2 / 4; if (w) for (const [p, q] of [[0, 0], [1, 0], [0, 1], [1, 1]]) this.wood[(d0 + b + q) * this.hw + c0 + a + p] += w; }
    this.houses.push(...t.houses.filter((h) => h.top - h.foot >= WHOLE.tall || area(h.p) >= WHOLE.large)); this.bridges.push(...s.bridges.filter((b) => area(b.o) > 600));
  }
  /** Beyond the edge lies what the national model tells; where that ends too, the land goes on as it was at the end of the world, a little evener with each step, and wooded. */
  private onward(far: FarGround) {
    const { hw, hh, heights: h, wood, x, z } = this, step = WHOLE.coarse, from = new Int32Array(hw * hh).fill(-1), queue: number[] = [], f = far.far, known = (u: number, v: number) => u >= f.x && v >= f.z && u < f.x + f.w * f.step && v < f.z + f.h * f.step;
    const inside = (k: number) => { const a = Math.min(this.gw - 1, ((k % hw) * step) / WHOLE.fine), b = Math.min(this.gh - 1, (Math.floor(k / hw) * step) / WHOLE.fine); return [[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([p, q]) => a + p >= 0 && b + q >= 0 && this.ground[(b + q) * this.gw + a + p] !== BEYOND); };
    for (let k = 0; k < hw * hh; k++) if (inside(k)) { from[k] = k; queue.push(k); } const own = queue.length;
    for (let n = 0; n < queue.length; n++) { const k = queue[n], a = k % hw, b = (k - a) / hw; for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = a + p, v = b + q, m = v * hw + u; if (u < 0 || v < 0 || u >= hw || v >= hh || from[m] >= 0) continue; const o = from[k]; if (Math.hypot(u - (o % hw), v - Math.floor(o / hw)) * step > ONWARD) continue; from[m] = o; queue.push(m); } }
    const told = new Uint8Array(hw * hh), guessed = queue.slice(own);
    for (let k = 0; k < hw * hh; k++) { if (from[k] === k) continue; const u = x + (k % hw) * step, v = z + Math.floor(k / hw) * step, y = known(u, v) ? null : beyond(u, v); if (y == null) continue; told[k] = 1; h[k] = y ? y * 10 : -20; wood[k] = y ? WOOD : 0; }
    for (const k of guessed) { const u = x + (k % hw) * step, v = z + Math.floor(k / hw) * step; if (told[k] || known(u, v) || h[from[k]] < 0) continue; h[k] = Math.max(4, h[from[k]]); wood[k] = WOOD; }
    for (let turn = 0; turn < 12; turn++) { const was = h.slice(); for (const k of guessed) { if (h[k] < 0 || told[k]) continue; let sum = 0, n = 0; for (const m of [k - 1, k + 1, k - hw, k + hw]) if (was[m] >= 0) { sum += was[m]; n++; } if (n) h[k] = Math.round(sum / n); } }
  }
  /** The land round about as the game draws it later, more finely (`FarShore`). */
  private round(g: FarGround) {
    const f = g.far, w = f.w + 1, h = f.h + 1, farHeights = new Uint8Array(w * h), cover = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const y = g.at(f.x + i * f.step + 0.01, f.z + j * f.step + 0.01); if (y > 0) { farHeights[j * w + i] = Math.max(1, Math.min(255, Math.round(y))); cover[j * w + i] = Math.max(0, g.cover(i, j)) + 1; }
      // Land that nobody draws there, for it cannot be seen from the world: only the map shows it.
      else if (beyond(f.x + i * f.step, f.z + j * f.step)) cover[j * w + i] = 1; }
    return { far: { x: f.x, z: f.z, step: f.step, w, h }, farHeights, cover };
  }
  done(): Sketch {
    const at = { x: this.x, z: this.z, steps: this.wide > 30_000 || this.high > 30_000 ? 1 : 2 }, far = new FarGround(this.facts.far); this.onward(far);
    return { ...at, stamp: this.blocks.head.stamp, tiles: this.tiles, near: new Map(), wide: this.wide, high: this.high, fine: WHOLE.fine, coarse: WHOLE.coarse, bridges: this.bridges, ground: this.ground, gw: this.gw, gh: this.gh, heights: this.heights, hw: this.hw, hh: this.hh, canopy: Uint8Array.from(this.wood, (v) => Math.min(20, Math.round(v * 0.75))), ...this.round(far), ...listed(at, this.houses), trees: new Uint16Array(0) };
  }
}
export { writeSketch };
