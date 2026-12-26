// Painted lines lie on one level each: the carriageway, or what is beside it. One that did both would be a trench in the pavement, as the game sets the height of a whole line at once.
// `MAPS=<folder>` looks at maps built elsewhere.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { AREAS } from '../src/areas';
import { SURFACES } from '../src/world/surfaces';

const FOLDER = resolve(process.env.MAPS ?? 'public/map'), [ROAD, PAINT, ...RAISED] = ['road', 'paint', 'path', 'cobble', 'paver', 'kerb'].map((n) => SURFACES.indexOf(n as (typeof SURFACES)[number]));
type Tile = [number, number, [number, number, number, number, 0 | 1, number][]];

describe.each(AREAS.filter((a) => existsSync(resolve(FOLDER, a.path, 'ground.bin.gz'))).map((a) => [a.name, a.path] as const))('%s: paint', (_, path) => {
  it('does not run on from the road over the pavement', () => {
    const read = (n: string) => gunzipSync(readFileSync(resolve(FOLDER, path, n))), world = JSON.parse(read('world.json.gz').toString()) as { half: number; grid: number; tile: number; tiles: Tile[] };
    const b = read('ground.bin.gz'), bin = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    // The mesh is the end of the file, as long as its list says.
    const size = Math.max(...world.tiles.flatMap(([, , parts]) => parts.map(([, nv, ni, at, big]) => { const n = nv * 4 + ni * (big ? 4 : 2); return at + n + (-n & 3); }))), mesh = bin.slice(bin.byteLength - size), bad: string[] = [];
    let lines = 0;
    for (const [x0, z0, parts] of world.tiles) {
      // Every edge of the paint, and which line it belongs to; then who else has that edge.
      const load = ([, nv, ni, at, big]: Tile[2][number]) => ({ xz: new Uint16Array(mesh, at, nv * 2), idx: big ? new Uint32Array(mesh, at + nv * 4, ni) : new Uint16Array(mesh, at + nv * 4, ni) });
      const spot = (xz: Uint16Array, i: number) => xz[i * 2] * 65536 + xz[i * 2 + 1], root = new Map<number, number>(), find = (s: number): number => { let r = s; while (root.get(r) !== r) r = root.get(r)!; root.set(s, r); return r; };
      const paint = parts.filter((p) => p[0] === PAINT && p[5] === 0).map(load);
      for (const { xz, idx } of paint) for (let t = 0; t < idx.length; t += 3) { const s = [0, 1, 2].map((e) => spot(xz, idx[t + e])); for (const q of s) if (!root.has(q)) root.set(q, q); root.set(find(s[0]), find(s[1])); root.set(find(s[1]), find(s[2])); }
      const beside = new Map<number, [number, number, number, number]>();
      for (const p of parts) {
        if (p[0] !== ROAD && !RAISED.includes(p[0]) || p[5] !== 0) continue; const { xz, idx } = load(p), k = p[0] === ROAD ? 0 : 1;
        for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
          const i = idx[t + e], j = idx[t + ((e + 1) % 3)], a = spot(xz, i), c = spot(xz, j); if (!root.has(a) || !root.has(c) || find(a) !== find(c)) continue;
          const f = find(a), q = beside.get(f) ?? [0, 0, 0, 0]; q[k] += (Math.hypot(xz[i * 2] - xz[j * 2], xz[i * 2 + 1] - xz[j * 2 + 1]) / 65535) * world.tile; q[2] = x0 + (xz[i * 2] / 65535) * world.tile; q[3] = z0 + (xz[i * 2 + 1] / 65535) * world.tile; beside.set(f, q);
        }
      }
      // One that only brushes the kerb is a sliver: nobody sees it.
      lines += beside.size; for (const [r, w, x, z] of beside.values()) if (Math.min(r, w) > 0.6 && Math.min(r, w) > 0.12 * (r + w)) bad.push(`${x.toFixed(1)}, ${z.toFixed(1)}: ${r.toFixed(1)} m by the road, ${w.toFixed(1)} m by the pavement`);
    }
    if (process.env.MAPS) console.log(path || 'lauttasaari', lines, bad.length);
    expect(lines).toBeGreaterThan(100); expect(bad.slice(0, 20)).toEqual([]);
  });
});
