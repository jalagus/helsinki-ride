// Blocks of the rough sheet: their outlines come as large triangles, lakes reach over many of them, and finished sheets go before them.
import * as THREE from 'three';
import { BLOCK, type BlockData, Blocks, type Everywhere } from '../src/world/blocks';
import { groundOf } from '../src/world/groundCrew';
import { KNOWN, ownerAt, toWorld } from '../src/world/plane';
import { gridded } from '../src/world/rock';
import { boxOf, clipped, Squares } from '../src/world/squares';

const area = (xz: ArrayLike<number>, idx: ArrayLike<number>) => { let s = 0; for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [idx[t] * 2, idx[t + 1] * 2, idx[t + 2] * 2]; s += Math.abs((xz[b] - xz[a]) * (xz[c + 1] - xz[a + 1]) - (xz[b + 1] - xz[a + 1]) * (xz[c] - xz[a])) / 2; } return s; };
const LAWN = 6, ASPHALT = 1;

/** Two blocks side by side on a slope with waves, a road across both. */
function two() {
  const block = (x0: number): BlockData => {
    // The road runs from z = 90 to 97.3 on the west side and to 110.7 in the east: its corners lie nowhere on the grid.
    const at = (x: number) => 90 + (x / 400) * 7.7, own = [[0, 0], [BLOCK, 0], [BLOCK, at(x0 + BLOCK)], [0, at(x0)], [BLOCK, at(x0 + BLOCK) + 7.3], [0, at(x0) + 7.3], [BLOCK, BLOCK], [0, BLOCK]];
    const parts: BlockData['parts'] = [], bytes: ArrayBuffer[] = []; let from = 0;
    for (const [c, q] of [[LAWN, [0, 1, 2, 0, 2, 3, 5, 4, 6, 5, 6, 7]], [ASPHALT, [3, 2, 4, 3, 4, 5]]] as const) { const b = new ArrayBuffer(own.length * 4 + q.length * 2); new Uint16Array(b, 0, own.length * 2).set(own.flat().map((v) => Math.round((v / BLOCK) * 65535))); new Uint16Array(b, own.length * 4).set(q); parts.push([c, own.length, q.length, from, 0, 0] as never); bytes.push(b); from += b.byteLength; }
    const mesh = new Uint8Array(from); let k = 0; for (const b of bytes) { mesh.set(new Uint8Array(b), k); k += b.byteLength; }
    const surface = new Uint8Array(BLOCK * BLOCK).map((_, i) => { const x = x0 + (i % BLOCK) + 0.5, z = Math.floor(i / BLOCK) + 0.5; return z > at(x) && z < at(x) + 7.3 ? ASPHALT : LAWN; });
    const heights = new Float32Array(51 * 51).map((_, i) => 10 + Math.sin((x0 + (i % 51) * 4) / 17) * 2 + Math.cos(Math.floor(i / 51) / 5)), rough = new Uint8Array(2500), fine = new Int16Array(201 * 201); for (let i = 0; i < 2500; i++) if (i % 50 > 40 && Math.floor(i / 50) > 20 && Math.floor(i / 50) < 30) rough[i] = 1;
    return { loose: true, things: { flush: [[[x0, 0], [x0 + BLOCK, 0], [x0 + BLOCK, BLOCK], [x0, BLOCK]]] }, surface, heights, fine, rough, cuts: { cell: new Uint32Array(0), line: new Uint16Array(0), far: new Int16Array(0) }, parts, mesh: mesh.buffer, far: [], farMesh: new ArrayBuffer(0) };
  };
  const lake = { o: [[-900, 150], [900, 150], [900, 1900], [-900, 1900]] as [number, number][], y: 3, k: 'pond' as const };
  const head = { stamp: '', nodes: [], edges: [], places: [], shore: [], grid: 4, tile: 200, sheets: [{ area: 'espoo', half: 15000, at: [-9600, -8400], blocks: [[0, 0], [200, 0]], bridges: [], ponds: [lake] }] } as unknown as Everywhere;
  const blocks = new Blocks(head); for (const p of [...blocks.all()]) blocks.add(p, block(p.x)); return blocks;
}

describe('large triangles', () => {
  it('are cut into pieces that each lie in one half of a cell, and lose nothing', () => {
    const xz = [0, 0, 200, 0, 200, 91.37, 0, 90, 0, 200, 200, 200], { xz: p, idx } = gridded(xz, [0, 1, 2, 0, 2, 3, 3, 2, 5, 3, 5, 4], 15000, 4); expect(area(p, idx)).toBeCloseTo(40000, 1);
    for (let t = 0; t < idx.length; t += 3) for (const f of [(x: number) => x / 4, (_: number, z: number) => z / 4, (x: number, z: number) => (x - z) / 4]) { const v = [0, 1, 2].map((e) => f(p[idx[t + e] * 2], p[idx[t + e] * 2 + 1])); expect(Math.ceil(Math.max(...v) - 1e-4) - Math.floor(Math.min(...v) + 1e-4)).toBeLessThanOrEqual(1); }
    // Every side inside is shared by exactly two pieces, run through in opposite ways.
    const sides = new Map<string, number>(); for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = idx[t + e], b = idx[t + ((e + 1) % 3)], k = a < b ? `${a},${b}` : `${b},${a}`; sides.set(k, (sides.get(k) ?? 0) + 1); }
    for (const [k, n] of sides) { const [a, b] = k.split(',').map(Number), rim = [0, 1].some((q) => [0, 200].some((v) => Math.abs(p[a * 2 + q] - v) < 1e-6 && Math.abs(p[b * 2 + q] - v) < 1e-6)); expect(n).toBe(rim ? 1 : 2); }
  });
});

describe('two blocks of the rough sheet', () => {
  const blocks = two(), list = [...blocks.all()], land = list.map((p) => groundOf(blocks, p, new THREE.MeshBasicMaterial()));
  it('are covered with ground that lies on the survey', () => {
    list.forEach((p, i) => {
      const t = blocks.of(p); let covered = 0;
      for (const m of land[i].slice(-1)) { const q = m.geometry.getAttribute('position'), idx = m.geometry.index?.array ?? Array.from({ length: q.count }, (_, k) => k), xz = Array.from({ length: q.count }, (_, k) => [q.getX(k), q.getZ(k)]).flat(); covered += area(xz, idx); for (let k = 0; k < q.count; k += 7) if (q.getX(k) > 5 && q.getX(k) < 395) expect(Math.abs(q.getY(k) - t.ground(q.getX(k), q.getZ(k)))).toBeLessThan(0.02); }
      expect(Math.abs(covered - 40000)).toBeLessThan(1);
    });
  });
  it('meet without a gap', () => {
    const edge = land.map((ms) => { const at = new Map<number, number>(); for (const m of ms) { const q = m.geometry.getAttribute('position'); for (let k = 0; k < q.count; k++) if (Math.abs(q.getX(k) - 200) < 0.001) at.set(Math.round(q.getZ(k) * 100), q.getY(k)); } return at; });
    expect(edge[0].size).toBeGreaterThan(50); expect([...edge[0].keys()].sort((a, b) => a - b)).toEqual([...edge[1].keys()].sort((a, b) => a - b)); for (const [z, y] of edge[0]) expect(edge[1].get(z)).toBeCloseTo(y, 3);
  });
  it('get the part of a lake that lies near them', () => { const w = blocks.worldOf(list[0]); expect(w.ponds).toHaveLength(1); expect(boxOf(w.ponds![0].o)).toEqual({ x0: -64, z0: 150, x1: 264, z1: 264 }); });
});

describe('who a place belongs to', () => {
  const all = () => true;
  it('is a finished sheet wherever that was made with care, with or without a draft', () => {
    for (const [id, [x0, z0, x1, z1]] of Object.entries(KNOWN) as [keyof typeof KNOWN, readonly number[]][]) for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++) { const at = toWorld(id, x0 + ((x1 - x0) * i) / 20, z0 + ((z1 - z0) * j) / 20); expect(ownerAt(...at, all)).toBe(ownerAt(...at)); }
  });
  it('is the draft beyond, but only where it has a block', () => {
    expect(ownerAt(-9600, -8400, all)).toBe('espoo'); expect(ownerAt(-9600, -8400)).toBe(null);
    const edge = toWorld('otaniemi', -1200, -1200); expect(ownerAt(...edge, all)).toBe('espoo'); expect(ownerAt(...edge, () => false)).toBe('otaniemi');
  });
});

describe('looking up by square', () => {
  it('finds the same as going through all', () => {
    let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, all = Array.from({ length: 300 }, () => { const x0 = -20000 + r() * 25000, z0 = -20000 + r() * 25000; return { x0, z0, x1: x0 + r() * 900, z1: z0 + r() * 900 }; }), q = new Squares(all, (b) => b);
    for (let k = 0; k < 60; k++) { const x0 = -20000 + r() * 25000, z0 = -20000 + r() * 25000, at = { x0, z0, x1: x0 + 1500, z1: z0 + 700 }; expect(q.in(at)).toEqual(all.filter((b) => b.x0 <= at.x1 && b.x1 >= at.x0 && b.z0 <= at.z1 && b.z1 >= at.z0)); }
  });
  it('cuts an outline off at the edges of a rectangle', () => { expect(clipped([[0, 0], [10, 0], [10, 10], [0, 10]], { x0: 20, z0: 0, x1: 30, z1: 10 })).toEqual([]); expect(boxOf(clipped([[0, 0], [10, 0], [10, 10], [0, 10]], { x0: 2, z0: 3, x1: 30, z1: 5 }))).toEqual({ x0: 2, z0: 3, x1: 10, z1: 5 }); });
});
