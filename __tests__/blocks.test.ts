// The world in blocks must have the same ground as the sheets it was cut from.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Blocks, type Place, readBlock } from '../src/world/blocks';
import { DRAFT } from '../src/world/crossings';
import { raiseShore } from '../src/world/ground';
import { finish } from '../src/world/parts';
import { SeaBed } from '../src/world/seabed';
import { WATER } from '../src/world/surfaces';
import { Obstacles, Walls } from '../src/world/obstacles';
import { settle } from '../src/world/props';
import { Terrain } from '../src/world/terrain';
import { readEverywhere } from '../src/world/waysFile';
import { startOf } from './maps';

const folder = process.env.WORLD ?? new URL('../public/world', import.meta.url).pathname;
const read = (f: string) => { const b = gunzipSync(readFileSync(`${folder}/${f}`)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const fetchHere = (w: Blocks, p: Place) => { for (const q of w.needs(p)) if (!w.isHere(q)) w.add(q, readBlock(read(`blocks/${q.sheet.head.area}_${q.key}.bin.gz`))); };

const made = existsSync(`${folder}/world.json.gz`);
describe.runIf(made)('the world in blocks', () => {
  if (!made) return; // it is read even when it is left out
  const head = readEverywhere(read('world.json.gz'), read('ways.bin.gz')), w = new Blocks(head), ownerAt = (x: number, z: number) => w.ownerAt(x, z);
  /** The rough one has no sheet of its own to be compared with. */
  const sheets = head.sheets.map((s, i) => [s.area, i] as const).filter(([area]) => area !== DRAFT);
  it.each(sheets)('has the ground of %s', (area, i) => {
    const map = startOf(area), old = new Terrain(map), sheet = w.sheets[i], [ox, oz] = sheet.head.at, off: Record<string, number> = {}, worst: Record<string, [number, number, number]> = {}; let asked = 0;
    const note = (k: string, d: number, x: number, z: number) => { if (d > 0.012) { off[k] = (off[k] ?? 0) + 1; if (d > (worst[k]?.[0] ?? 0)) worst[k] = [d, x, z]; } };
    const a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 }; let seed = 1; const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (const [x0, z0] of sheet.head.blocks) {
      const p: Place = { sheet, x: x0, z: z0, key: `${x0}_${z0}` }; fetchHere(w, p); w.plot(p);
      for (let k = 0; k < 220; k++) {
        const x = x0 + random() * 200, z = z0 + random() * 200, u = x + ox, v = z + oz;
        // Along a seam the heights of both sheets flow into each other.
        if ([[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]].some(([i, j]) => ownerAt(u + i, v + j) !== area)) continue;
        asked++; const g = w.ground, y = old.street(x, z), nan = (q: number | null) => q ?? -99;
        note('surface', Math.abs(old.surface(x, z) - g.surface(u, v)), x, z); if (old.surface(x, z) === 255 && old.deck(x, z) === null) continue;
        note('ground', Math.abs(old.ground(x, z) - g.ground(u, v)), x, z); note('street', Math.abs(y - g.street(u, v)), x, z); note('deck', Math.abs(nan(old.deck(x, z)) - nan(g.deck(u, v))), x, z);
        note('ride', Math.abs(old.ride(x, z, y) - g.ride(u, v, y)), x, z); note('foot', Math.abs(old.foot(x, z, y) - g.foot(u, v, y)), x, z); note('level', Math.abs(old.level(x, z) - g.level(u, v)), x, z);
        old.normal(x, z, a); g.normal(u, v, b); note('normal', Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), x, z);
      }
    }
    if (process.env.SAVE) writeFileSync(`${process.env.SAVE}-${area}.json`, JSON.stringify({ asked, off, worst }));
    expect({ off, worst }).toEqual({ off: {}, worst: {} });
  }, 120_000);
  it.each(sheets)('has the sea bed and the shore of %s', (area, i) => {
    const map = startOf(area), old = new Terrain(map), bed = SeaBed.of(old, map.world)!, sheet = w.sheets[i], [ox, oz] = sheet.head.at, off: number[][] = [], paint = new THREE.MeshBasicMaterial(); let asked = 0, made = 0, seed = 5;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, size = (o: THREE.Object3D) => { let n = 0; o.traverse((q) => { const g = (q as THREE.Mesh).geometry; if (g) { g.computeBoundingBox(); expect(g.boundingBox!.isEmpty() || Number.isFinite(g.boundingBox!.min.x)).toBe(true); n += (g.index?.count ?? g.attributes.position.count) / 3; } }); return n; };
    for (const [x0, z0] of sheet.head.blocks) {
      const p: Place = { sheet, x: x0, z: z0, key: `${x0}_${z0}` }; fetchHere(w, p); const world = w.worldOf(p); if (!world.shore.length) continue;
      const t = w.of(p); made += size(finish(raiseShore({ ...w.window(p), world }, t, paint))); const own = SeaBed.of(t)!;
      for (let k = 0; k < 120; k++) {
        const x = x0 + random() * 200, z = z0 + random() * 200; if (old.surface(x, z) !== WATER || [[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]].some(([a, b]) => ownerAt(x + ox + a, z + oz + b) !== area)) continue;
        const a = bed.at(x, z); if (!a || a.d > 40) continue; asked++; const b = own.at(x, z); if (!b || Math.abs(a.y - b.y) > Math.max(0.5, -0.15 * a.y)) off.push([x, z, a.y, b?.y ?? NaN, a.k, b?.k ?? -1, a.d]);
      }
    }
    const whole = size(finish(raiseShore(map, old, paint))); if (process.env.SAVE) writeFileSync(`${process.env.SAVE}-shore-${area}.json`, JSON.stringify({ asked, whole, made, off }));
    expect(asked).toBeGreaterThan(300); expect(off.length / asked).toBeLessThan(0.006); expect(made / whole).toBeGreaterThan(0.6);
  }, 120_000);
  // Lines may stop some centimetres short of their junction: whoever goes by places tears it in two.
  it.each(sheets)('has as many ways at every junction as %s', (area, i) => {
    const { world } = startOf(area), [ox, oz] = head.sheets[i].at, meet = (l: { a: number; b: number }[]) => { const m = new Map<number, number>(); for (const e of l) for (const n of [e.a, e.b]) m.set(n, (m.get(n) ?? 0) + 1); return m; };
    const now = meet(head.edges), was = meet(world.edges), at = new Map<string, number>(), torn: number[][] = [], place = (x: number, z: number) => `${Math.round(x * 100)},${Math.round(z * 100)}`; head.nodes.forEach(([x, z], n) => at.set(place(x, z), now.get(n) ?? 0));
    world.nodes.forEach(([x, z], n) => { const u = x + ox, v = z + oz; if (!was.has(n) || [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]].some(([a, b]) => ownerAt(u + a, v + b) !== area)) return; const m = at.get(place(u, v)); if ((m ?? 0) < was.get(n)!) torn.push([x, z, was.get(n)!, m ?? 0]); });
    expect(torn).toEqual([]);
  });
  it.each(sheets)('lets nobody through what stands in %s', (area, i) => {
    const map = startOf(area); settle(map.world, new Terrain(map)); // as tools/settle.mjs has done for the blocks
    const all = new Obstacles({ ...map.world, bridges: [], edges: undefined }), walls = new Walls(), sheet = w.sheets[i], [ox, oz] = sheet.head.at; let hits = 0; const wrong: unknown[] = [];
    for (const [x, z] of sheet.head.blocks) { const p: Place = { sheet, x, z, key: `${x}_${z}` }; fetchHere(w, p); const t = sheet.blocks.get(p.key)!.things; walls.add(p.key, new Obstacles({ buildings: [], trees: [], lamps: [], stacks: [], ...t }), ox, oz); }
    let seed = 7; const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, a = { x: 0, z: 0 }, b = { x: 0, z: 0 };
    for (const [x0, z0] of sheet.head.blocks) for (let k = 0; k < 150; k++) {
      const x = x0 + random() * 200, z = z0 + random() * 200, u = x + ox, v = z + oz; if ([[0, 0], [70, 0], [-70, 0], [0, 70], [0, -70]].some(([p, q]) => ownerAt(u + p, v + q) !== area)) continue;
      const passes = (o: number) => Math.abs(all.round(x + o, z, 0.6, 0.8, 0.5, 4) - walls.round(u + o, v, 0.6, 0.8, 0.5, 4)) < 3e-3;
      const p = all.push(x, z, 0.4, a), q = walls.push(u, v, 0.4, b); if (p) hits++; const same = all.indoors(x, z) === walls.indoors(u, v) && Math.abs(all.sight(x, z, x + 9, z + 7, 0.3) - walls.sight(u, v, u + 9, v + 7, 0.3)) < 1e-9 && (passes(0) || passes(-0.02) && passes(0.02)); // left and right of a trunk may be equally far: there rounding decides, but not two centimetres to either side
      if (p !== q || !same || (!all.indoors(x, z) && Math.abs(Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)) > 2e-3)) wrong.push([x, z, p, q, a.x, a.z, b.x, b.z, all.indoors(x, z), walls.indoors(u, v), all.sight(x, z, x + 9, z + 7, 0.3), walls.sight(u, v, u + 9, v + 7, 0.3), all.round(x, z, 0.6, 0.8, 0.5, 4), walls.round(u, v, 0.6, 0.8, 0.5, 4)].join(' '));
    }
    expect(hits).toBeGreaterThan(100); expect(wrong.slice(0, 5)).toEqual([]);
  }, 120_000);
});
