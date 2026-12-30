// Draws all finished maps together, roughly, into one small file. Run by tools/sketch.mjs.
import * as THREE from 'three';
import { AREAS } from '../src/areas';
import { addBuilding, Mesher, Town } from '../src/world/buildings';
import { type AreaId, AREA_IDS } from '../src/world/crossings';
import { type Building, parseMap, type MapData } from '../src/world/data';
import { FarGround } from '../src/world/farShore';
import { landmark } from '../src/world/landmarks';
import { isVilla, villa } from '../src/world/north/villa';
import { fromWorld, HALF, ownerAt, toWorld } from '../src/world/plane';
import { BEYOND, short, type Sketch, STEPS, writeSketch } from '../src/world/sketch';
import { STYLE } from '../src/world/styles';
import { SOLID, WATER } from '../src/world/surfaces';
import { Terrain } from '../src/world/terrain';
import { rimOf } from './rim';

type P2 = [number, number];
const FINE = 2.5, COARSE = 10, FAR = 20;
/** Leave out corners that lie within `off` metres of the line without them. */
export function plain(p: readonly P2[], off: number): P2[] {
  if (p.length < 3) return [...p]; const [ax, az] = p[0], [bx, bz] = p[p.length - 1], l = Math.hypot(bx - ax, bz - az); let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = l < 0.01 ? Math.hypot(p[i][0] - ax, p[i][1] - az) : Math.abs((p[i][0] - ax) * (bz - az) - (p[i][1] - az) * (bx - ax)) / l; if (d > far) { far = d; at = i; } }
  return far <= off ? [p[0], p[p.length - 1]] : [...plain(p.slice(0, at + 1), off).slice(0, -1), ...plain(p.slice(at), off)];
}
const ring = (p: readonly P2[], off: number): P2[] => { const [a, b] = [p[0], p[Math.floor(p.length / 2)]], k = p.indexOf(b); const q = [...plain(p.slice(0, k + 1), off).slice(0, -1), ...plain([...p.slice(k), a], off).slice(0, -1)]; return q.length < 3 ? [...p] : q; };
const middle = (p: readonly P2[]): P2 => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

/** Walls and roof of a house as the game paints them: drawn with its own code, whoever modelled it, and averaged over the faces. Glass counts only where there is little else. */
function coloursOf(b: Building, t: Terrain, town: Town): [string, string] {
  const m = new Mesher(); if (!landmark(m, b, t)) { if (isVilla(b)) villa(m, b, t, town); else addBuilding(m, b, t, true, town); }
  const { pos: p, nor, col, style } = m, sums = [0, 1, 2].map(() => [0, 0, 0, 0]);
  for (let k = 0; k * 3 < p.length; k += 3) {
    const i = k * 3, up = nor[i + 1], to = up > 0.3 ? 1 : up < -0.3 ? -1 : style[i] === STYLE.glazed ? 2 : 0; if (to < 0) continue;
    const u = [0, 1, 2].map((q) => p[i + 3 + q] - p[i + q]), v = [0, 1, 2].map((q) => p[i + 6 + q] - p[i + q]), size = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]), sum = sums[to];
    for (let q = 0; q < 3; q++) sum[q] += size * col[i + q]; sum[3] += size;
  }
  if (sums[2][3] > 3 * sums[0][3]) sums[2].forEach((v, q) => { sums[0][q] += v; });
  // Few shades, so that houses share them.
  const hex = ([r, g, l, n]: number[], other: string) => (n ? `#${new THREE.Color(r / n / 255, g / n / 255, l / n / 255).getHexString().replace(/../g, (h) => Math.min(255, Math.round(parseInt(h, 16) / 6) * 6).toString(16).padStart(2, '0'))}` : other);
  return [hex(sums[0], '#c4b8a6'), hex(sums[1], '#6b655f')];
}

export function sketchOf(maps: Record<AreaId, MapData>): Sketch {
  const ids = AREA_IDS.filter((id) => maps[id]), at = Object.fromEntries(ids.map((id) => [id, toWorld(id, 0, 0)])) as Record<AreaId, P2>, rims = Object.fromEntries(ids.map((id) => [id, rimOf(maps[id].world)])) as Record<AreaId, ReturnType<typeof rimOf>>;
  // On whole steps of all three grids.
  const grid = 60, x = Math.floor(Math.min(...ids.map((id) => at[id][0] - HALF[id])) / grid) * grid, z = Math.floor(Math.min(...ids.map((id) => at[id][1] - HALF[id])) / grid) * grid;
  const wide = Math.ceil((Math.max(...ids.map((id) => at[id][0] + HALF[id])) - x) / grid) * grid, high = Math.ceil((Math.max(...ids.map((id) => at[id][1] + HALF[id])) - z) / grid) * grid;
  /** Whose ground is it, if anyone's: beyond the line at which a map is cut off it is nobody's. */
  const owner = (u: number, v: number): AreaId | null => { const id = ownerAt(u, v); if (!id) return null; const [a, b] = fromWorld(id, u, v), r = rims[id]; return a > r.x0 && a < r.x1 && b > r.z0 && b < r.z1 ? id : null; };
  const classOf = (id: AreaId, u: number, v: number) => { const [a, b] = fromWorld(id, u, v), h = HALF[id]; return maps[id].surface[Math.floor(b + h) * 2 * h + Math.floor(a + h)]; };
  const heightOf = (id: AreaId, u: number, v: number) => { const m = maps[id], [a, b] = fromWorld(id, u, v), g = m.world.grid, i = Math.max(0, Math.min(m.size - 1.001, (a + HALF[id]) / g)), j = Math.max(0, Math.min(m.size - 1.001, (b + HALF[id]) / g)), p = Math.floor(i), q = Math.floor(j), f = i - p, k = j - q, n = m.size, h = m.heights; return (h[q * n + p] * (1 - f) + h[q * n + p + 1] * f) * (1 - k) + (h[(q + 1) * n + p] * (1 - f) + h[(q + 1) * n + p + 1] * f) * k; };

  const gw = wide / FINE, gh = high / FINE, ground = new Uint8Array(gw * gh);
  for (let j = 0, k = 0; j < gh; j++) for (let i = 0; i < gw; i++, k++) { const u = x + (i + 0.5) * FINE, v = z + (j + 0.5) * FINE, id = owner(u, v), c = id ? classOf(id, u, v) : BEYOND; ground[k] = c !== WATER && c !== BEYOND && c & SOLID ? SOLID : c; }

  // The land round about, from whichever map knows it.
  const fars = ids.filter((id) => maps[id].world.far).map((id) => ({ id, g: new FarGround(maps[id].world.far!) })), box = fars.map(({ id, g: { far: f } }) => [f.x + at[id][0], f.z + at[id][1], f.x + at[id][0] + f.w * f.step, f.z + at[id][1] + f.h * f.step]);
  const fx = Math.min(...box.map((b) => b[0])), fz = Math.min(...box.map((b) => b[1])), w = Math.round((Math.max(...box.map((b) => b[2])) - fx) / FAR) + 1, h = Math.round((Math.max(...box.map((b) => b[3])) - fz) / FAR) + 1, farHeights = new Uint8Array(w * h), cover = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const u = fx + i * FAR, v = fz + j * FAR, own = owner(u, v); if (own) { if (classOf(own, u, v) !== WATER) { farHeights[j * w + i] = Math.max(1, Math.min(255, Math.round(heightOf(own, u, v)))); cover[j * w + i] = 1; } continue; }
    // The nearest sheet has measured the place, the others guess.
    const away = (id: AreaId) => Math.max(Math.abs(u - at[id][0]), Math.abs(v - at[id][1])) - maps[id].world.half;
    for (const { id, g } of [...fars].sort((a, b) => away(a.id) - away(b.id))) { const { far: f } = g, p = Math.floor((u - at[id][0] - f.x) / f.step), q = Math.floor((v - at[id][1] - f.z) / f.step), c = g.cover(p, q); if (c < 0) continue; const y = g.at(u - at[id][0] + 0.01, v - at[id][1] + 0.01); if (y > 0) { farHeights[j * w + i] = Math.max(1, Math.min(255, Math.round(y))); cover[j * w + i] = c + 1; } break; }
  }

  const hw = wide / COARSE + 1, hh = high / COARSE + 1, heights = new Int16Array(hw * hh);
  for (let j = 0; j < hh; j++) for (let i = 0; i < hw; i++) {
    const u = x + i * COARSE, v = z + j * COARSE, id = owner(u, v); if (!id) { heights[j * hw + i] = -20; continue; }
    // A point counts as land where any ground lies round it, or narrow capes and islets would go under.
    let land = 0; for (const [a, b] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) if (owner(u + a, v + b) === id && classOf(id, u + a, v + b) !== WATER) land++;
    heights[j * hw + i] = land >= 2 ? Math.round(Math.max(0.4, heightOf(id, u, v)) * 10) : -20;
  }

  const houses: number[] = [], corners: number[] = [], paints: string[] = [], far = { x: fx, z: fz, step: FAR, w, h }, own = (id: AreaId, [a, b]: P2) => owner(a + at[id][0], b + at[id][1]) === id, step = (v: number, from: number) => Math.round((v - from) * STEPS);
  const known = new Map<string, number>(), paintOf = (c: string) => { let k = known.get(c); if (k === undefined) known.set(c, (k = paints.push(c) - 1)); return k; };
  for (const id of ids) {
    const { buildings } = maps[id].world, t = new Terrain(maps[id]), all = new Town(buildings, t);
    for (const b of buildings) {
    const mid = middle(b.p); if (!own(id, mid)) continue; const p = ring(b.p, 0.8), [ox, oz] = at[id]; if (p.length > 200) continue;
    const foot = Math.min(...p.map(([a, c]) => heightOf(id, a + ox, c + oz))), [wall, roof] = coloursOf(b, t, all).map(paintOf);
    houses.push(Math.max(0, Math.round((foot + (b.lo ?? 0)) * 10)), Math.max(0, Math.round((foot + b.h) * 10)), wall, (b.r === 'flat' ? 0 : 1) + 2 * roof, corners.length / 2, p.length); for (const [a, c] of p) corners.push(step(a + ox, x), step(c + oz, z));
  }
  }

  // The larger ones, and none that stands right beside a larger one: from a few hundred metres off they are one crown.
  const cell = 5, taken = new Set<number>(), list: [number, number, number, number][] = [];
  for (const id of ids) for (const [a, b, kind, tall] of maps[id].world.trees) if (tall >= 6 && kind !== 'bush' && kind !== 'log' && own(id, [a, b])) list.push([a + at[id][0], b + at[id][1], tall, kind === 'pine' || kind === 'spruce' ? 1 : 0]);
  const spots = list.sort((a, b) => b[2] - a[2]).filter(([a, b]) => { const k = Math.floor((a - x) / cell) * 4096 + Math.floor((b - z) / cell); if (taken.has(k)) return false; taken.add(k); return true; });
  // Neighbours one after another, in strips of 40 m, so that the differences are small.
  spots.sort((a, b) => Math.floor((a[1] - z) / 40) - Math.floor((b[1] - z) / 40) || a[0] - b[0]); const trees = spots.flatMap(([a, b, t, c]) => [step(a, x), step(b, z), Math.round(t * 10), c]);

  const inWorld = (id: AreaId, p: readonly P2[], off: number): P2[] => plain(p, off).map(([a, b]) => [Math.round(a + at[id][0]), Math.round(b + at[id][1])]);
  const bridges = ids.flatMap((id) => maps[id].world.bridges.filter((b) => own(id, middle(b.o))).map((b) => ({ o: b.o.map(([a, c]): P2 => [+(a + at[id][0]).toFixed(1), +(c + at[id][1]).toFixed(1)]), p: b.p.map(([a, c, y]): [number, number, number] => [+(a + at[id][0]).toFixed(1), +(c + at[id][1]).toFixed(1), +y.toFixed(1)]) })));
  const BIG = new Set(['primary', 'secondary', 'tertiary']), streets = ids.flatMap((id) => maps[id].world.edges.filter((e) => e.n && e.p.length > 1 && own(id, e.p[Math.floor(e.p.length / 2)])).map((e) => ({ n: e.n!, big: BIG.has(e.k) ? 1 as const : 0 as const, p: inWorld(id, e.p, 3) })));
  const seen = new Set<string>(), places = ids.flatMap((id) => maps[id].world.places.filter((p) => own(id, [p.x, p.z])).map((p) => ({ n: p.n, k: p.k, x: Math.round(p.x + at[id][0]), z: Math.round(p.z + at[id][1]) }))).filter((p) => { const k = `${p.n} ${Math.round(p.x / 400)} ${Math.round(p.z / 400)}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return { x, z, wide, high, fine: FINE, coarse: COARSE, far, bridges, streets, places, paints, ground, gw, gh, heights, hw, hh, farHeights, cover, houses: Uint32Array.from(houses), corners: short(corners), trees: short(trees) };
}

/** `read` gives an unpacked file of the maps. */
export function make(read: (path: string) => ArrayBuffer): Uint8Array {
  return writeSketch(sketchOf(Object.fromEntries(AREAS.map((a) => { const m = parseMap(read(`${a.path}world.json.gz`), read(`${a.path}ground.bin.gz`)); m.world.area = a.id; return [a.id, m]; })) as Record<AreaId, MapData>));
}
