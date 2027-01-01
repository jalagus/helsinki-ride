// Shapes as the new graphics keep them: clusters of packed corners, and the room they take.
import * as THREE from 'three';
import { CORNERS, HEAD, half, type List, pack, type Raw, TRIANGLES } from '../src/gpu/cluster';
import { Heap, Room } from '../src/gpu/core/heap';

const f = new Float32Array(1), u = new Uint32Array(f.buffer), real = (w: number) => { u[0] = w; return f[0]; };
const raw = (g: THREE.BufferGeometry, more: Partial<Raw> = {}): Raw => { const list = (a: THREE.BufferAttribute): List => ({ a: a.array, step: a.itemSize, from: 0, k: 1 }); return { family: 'still', count: g.attributes.position.count, lists: Object.fromEntries(Object.entries(g.attributes).map(([k, a]) => [k, list(a as THREE.BufferAttribute)])), index: g.index?.array ?? null, from: 0, many: g.index?.count ?? g.attributes.position.count, ...more }; };
/** The triangles of a packed shape, read back as the shader does. */
function unpacked(words: Uint32Array, clusters: number) {
  const out: number[][] = []; for (let k = 0; k < clusters; k++) {
    const h = k * HEAD, step = real(words[h + 3]), info = words[h + 10], tris = info & 255, stride = (info >> 8) & 255;
    const corner = (i: number) => { const w = words[h + 8] + i * stride; return [words[w] & 0xffff, words[w] >>> 16, words[w + 1] & 0xffff].map((v, j) => real(words[h + j]) + v * step); };
    for (let t = 0; t < tris; t++) out.push([0, 1, 2].flatMap((j) => corner((words[words[h + 9] + ((t * 3 + j) >> 2)] >>> (8 * ((t * 3 + j) & 3))) & 255)));
  } return out;
}
const area = (t: number[]) => { const a = new THREE.Vector3(...t.slice(0, 3)), b = new THREE.Vector3(...t.slice(3, 6)), c = new THREE.Vector3(...t.slice(6, 9)); return b.sub(a).cross(c.sub(a)).length() / 2; };

describe('clusters', () => {
  it('hold every triangle once, in its place', () => {
    const g = new THREE.TorusKnotGeometry(8, 2, 200, 24), p = pack(raw(g)), all = unpacked(p.words, p.clusters), was = g.index!.count / 3; expect(all.length).toBe(p.triangles); expect(was - all.length).toBeLessThan(5);
    const sum = all.reduce((s, t) => s + area(t), 0), before = Array.from({ length: was }, (_, t) => [0, 1, 2].flatMap((j) => { const i = g.index!.getX(t * 3 + j), a = g.attributes.position; return [a.getX(i), a.getY(i), a.getZ(i)]; })).reduce((s, t) => s + area(t), 0); expect(sum / before).toBeCloseTo(1, 3);
    expect(p.most).toBeLessThanOrEqual(TRIANGLES); expect(p.clusters).toBeLessThan((was / TRIANGLES) * 1.3); for (let k = 0; k < p.clusters; k++) expect((p.words[k * HEAD + 9] - p.words[k * HEAD + 8]) / ((p.words[k * HEAD + 10] >> 8) & 255)).toBeLessThanOrEqual(CORNERS);
  });
  it('make one corner of equal ones, and meet without a gap', () => {
    const g = new THREE.PlaneGeometry(200, 200, 60, 60).toNonIndexed(), p = pack(raw(g)), at = new Set(unpacked(p.words, p.clusters).flatMap((t) => [0, 3, 6].map((i) => t.slice(i, i + 3).join()))); expect(at.size).toBe(61 * 61);
    expect(p.words.byteLength).toBeLessThan((60 * 60 * 6 * 32) / 4);
  });
  it('keep their triangles within their ball', () => {
    const p = pack(raw(new THREE.SphereGeometry(3, 80, 60))), all = unpacked(p.words, p.clusters); let t = 0;
    for (let k = 0; k < p.clusters; k++) { const h = k * HEAD, [x, y, z, r] = [4, 5, 6, 7].map((j) => real(p.words[h + j])); for (let n = p.words[h + 10] & 255; n > 0; n--, t++) for (const i of [0, 3, 6]) expect(Math.hypot(all[t][i] - x, all[t][i + 1] - y, all[t][i + 2] - z)).toBeLessThanOrEqual(r + 1e-4); }
  });
  it('take only the part that is drawn', () => { const g = new THREE.BoxGeometry(1, 1, 1, 8, 8, 8); expect(pack(raw(g, { from: 30, many: 60 })).triangles).toBe(20); expect(pack(raw(g, { many: 0 })).clusters).toBe(0); });
  it('keep what wood is made of, and how far a stalk is from its stem', () => {
    const g = new THREE.BufferGeometry(), put = (k: string, a: number[], n: number) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); put('position', [0, 0, 0, 1, 0, 0, 0, 1, 0], 3); put('aSoft', [0, 0, 1], 1); put('aBark', [0.25, 0.5, 4, -0.03, 1, 0.75, 1, 0.01, 0, 0, 0, 0], 4);
    let p = pack(raw(g)), at = p.words[8]; expect(p.words[10] >> 16).toBe(16); expect((p.words[10] >> 8) & 255).toBe(6); const word = p.words[at + 3];
    expect((word & 0xffff) / 65535).toBeCloseTo(0.25, 4); expect((word >> 16) & 7).toBe(4); expect((word >> 19) & 3).toBe(1); expect(real(p.words[at + 4])).toBe(0.5); expect(real(p.words[at + 5])).toBeCloseTo(0.03); expect((p.words[at + 12 + 3] >> 19) & 3).toBe(2); expect((p.words[at + 6 + 3] >> 16) & 15).toBe(1);
    g.deleteAttribute('aSoft'); g.deleteAttribute('aBark'); put('aSide', [0.004, -0.008, 0, 0, 0, 0], 2); p = pack(raw(g)); at = p.words[8]; expect(p.words[10] >> 16).toBe(32); expect(THREE.DataUtils.fromHalfFloat(p.words[at + 3] >>> 16)).toBeCloseTo(-0.008, 5);
  });
  it('write half floats', () => { for (const v of [0, 1, -2.5, 0.1, 1234, 6.1e-5, 1e-6]) expect(Math.abs(THREE.DataUtils.fromHalfFloat(half(v)) - v)).toBeLessThan(Math.max(1e-7, Math.abs(v) * 1e-3)); });
});

describe('room for shapes', () => {
  it('comes back whole after a long to and fro', () => {
    const r = new Room(10_000), held: [number, number][] = []; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 4000; i++) { if (rnd() < 0.55) { const n = 1 + Math.floor(rnd() * 300), at = r.take(n); if (at !== null) { for (const [a, m] of held) expect(at + n <= a || a + m <= at).toBe(true); held.push([at, n]); } } else if (held.length) r.give(...held.splice(Math.floor(rnd() * held.length), 1)[0]); }
    for (const h of held) r.give(...h); expect(r.used).toBe(0); expect(r.gaps).toBe(1); expect(r.take(10_000)).toBe(0); expect(r.take(1)).toBeNull();
  });
  it('opens one heap after the other, up to its budget, and gives empty ones back', () => {
    vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2 }); const wrote: unknown[] = [], gone: string[] = [], told = vi.spyOn(console, 'error').mockImplementation(() => {});
    const device = { createBuffer: ({ label }: { label: string }) => ({ destroy: () => gone.push(label) }), queue: { writeBuffer: (_b: unknown, to: number, w: Uint32Array, from: number, n: number) => wrote.push([to, [...w.subarray(from, from + n)]]) } };
    const h = new Heap(device as never, 1024, 2048, () => {}), spots = Array.from({ length: 8 }, () => h.take(100)); expect(spots.map((s) => s?.heap)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]); expect(h.take(100)).toBeNull(); expect(told).toHaveBeenCalledOnce();
    h.write(spots[1]!, new Uint32Array([1, 2, 3, 4]), 1, 2); expect(wrote).toEqual([[128 * 4, [2, 3]]]);
    h.give(spots[2]!, 100); h.give(spots[4]!, 100); h.give(spots[5]!, 100); expect(gone).toEqual(['heap 2']); expect(h.held).toBe(3 * 1024); expect(h.take(100)).toEqual({ heap: 1, at: 0 }); expect(h.take(100)?.heap).toBe(2); expect(h.used).toBe(7 * 512); told.mockRestore(); vi.unstubAllGlobals();
  });
  it('adds small heaps to large ones, so that a few MB more do not cost a whole page', () => {
    const sizes: number[] = [], device = { createBuffer: ({ size }: { size: number }) => { sizes.push(size / 2 ** 20); return { destroy() {} }; }, queue: {} }, MB = 2 ** 18; vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2 });
    const h = new Heap(device as never, 256 * 2 ** 20, 1600 * 2 ** 20, () => {}); for (let i = 0; i < 90; i++) expect(h.take(10 * MB)).not.toBeNull(); expect(sizes).toEqual([256, 256, 64, 72, 81, 91.125, 102.515625]); expect(h.take(200 * MB)).not.toBeNull(); expect(h.held - h.used).toBeLessThan(0.2 * h.held); vi.unstubAllGlobals();
  });
});
