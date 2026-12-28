// Terrain mesh, shoreline walls and bridges.
import { finish, type Parts } from './parts';
import * as THREE from 'three';
import type { Bridge, Level, MapData, TilePart } from './data';
import type { Outline } from './tileFile';
import { REACH, spanOf } from './north/spans';
import { joined, Pile } from './pile';
import { cutCoarse, cutFine, noise2, refine } from './rock';
import { QUAY, SeaBed, WALL } from './seabed';
import { SOLID, WATER } from './surfaces';
import { thinMeshes } from './thin';
import { deckHeight, fromEnds, inRing, railings, type Cut, type Terrain } from './terrain';

export const KERB_CLASS = 12;
const ROAD = 1, PATH = 2, YARD_ASPHALT = 13, ROCK = 9, PAVER = 4, GRAVEL = 5, SAND = 10, LAWN = 6, KERB = KERB_CLASS, PAINT = 16, STONE = 18, FOREST = 8;

/** Numbers of points in half the room, where they fit: the ground has tens of millions of them. */
const slender = (idx: ArrayLike<number>, points: number) => (points < 65536 ? Uint16Array.from(idx) : Uint32Array.from(idx));

/** The ground of one tile, so that tiles out of view can be skipped. `rough`: as it is drawn from afar, on the 4 m grid alone, without kerbs, broken rock and retaining walls.
 *  `exact` has the outlines for a fine one, where they come in a file of their own. */
export function tileMeshes(data: Pick<MapData, 'mesh'> & { world: Pick<MapData['world'], 'tile' | 'tiles' | 'half' | 'grid' | 'stamp'> }, terrain: Terrain, material: THREE.Material, index: number, rough = false, exact?: Outline): THREE.Mesh[] {
  const group: THREE.Mesh[] = [], n = { x: 0, y: 0, z: 0 }, { tile } = data.world, [x0, z0, own] = data.world.tiles[index], parts = exact?.parts ?? own;
  if (exact) data = { mesh: exact.mesh, world: data.world }; else if (!rough && data.world.stamp) throw new Error('the exact outlines of this tile are in its own file');
  if (!rough) for (const r of rocks(data, x0, z0, parts, terrain, material)) group.push(r);
  const pieces = parts.filter((p) => rough || p[0] !== ROCK).map((p) => ({ c: p[0], level: p[5], ...finer(data, x0, z0, p, terrain, rough) })); // rock: see rocks()
  // Points of walls and bare faces are their own, as they look different from the ground they are part of.
  const faces = pieces.map(({ c, level, xz, idx: src }) => {
    const own: { t: number; c: number; x: number; z: number }[] = [];
    for (let t = 0; t < src.length; t += 3) {
      const [a, b, d] = [src[t] * 2, src[t + 1] * 2, src[t + 2] * 2], face = tilted(terrain, xz, a, b, d, level) ? steepFace(terrain, c, (xz[a] + xz[b] + xz[d]) / 3, (xz[a + 1] + xz[b + 1] + xz[d + 1]) / 3, level) : null;
      if (face) own.push({ t, ...face });
    }
    return own;
  });
  whole(pieces, faces, terrain);
  const shared = pieces.reduce((s, p) => s + p.xz.length / 2, 0), vertices = shared + faces.reduce((s, f) => s + f.length * 3, 0);
  const pos = new Float32Array(vertices * 3), nor = new Int8Array(vertices * 3), cls = new Uint8Array(vertices), side = new Uint8Array(vertices);
  const idx = new Uint32Array(pieces.reduce((s, p) => s + p.idx.length, 0));
  let v = 0, k = 0, w = shared;
  const ask = new Float64Array(vertices * 2), raised = new Uint8Array(vertices), made = new Uint8Array(vertices); // raised: paint on a pavement; made: what the ground is, even where a steep face looks like something else
  pieces.forEach(({ c, level, xz, at, idx: src }, q) => {
    const from = k, first = v, dry = c === PAINT ? offRoad(pieces, q, x0, z0) : null;
    for (let i = 0; i < src.length; i++) idx[k++] = src[i] + v;
    for (let i = 0; i < xz.length; i += 2, v++) {
      const x = at[i], z = at[i + 1];
      terrain.normal(x, z, n, level);
      pos.set([xz[i], terrain.below(x, z, terrain.side(x, z, level) - (!rough && (c === ROAD || (c === PAINT && !dry![i / 2])) ? terrain.sunk(x, z) : 0)), xz[i + 1]], v * 3); ask[v * 2] = x; ask[v * 2 + 1] = z;
      nor.set([n.x * 127, n.y * 127, n.z * 127], v * 3);
      cls[v] = made[v] = c; side[v] = level; if (dry) raised[v] = dry[i / 2];
    }
    for (const f of faces[q]) for (let e = 0; e < 3; e++, w++) {
      const o = first + src[f.t + e], up = f.c === PAVER ? 0.3 : nor[o * 3 + 1] / 127, out = Math.sqrt(1 - up * up);
      for (let i = 0; i < 3; i++) pos[w * 3 + i] = pos[o * 3 + i];
      nor.set(f.c === PAVER ? [f.x * out * 127, up * 127, f.z * out * 127] : nor.subarray(o * 3, o * 3 + 3), w * 3);
      ask[w * 2] = ask[o * 2]; ask[w * 2 + 1] = ask[o * 2 + 1]; cls[w] = f.c; made[w] = c; raised[w] = raised[o]; side[w] = level; idx[from + f.t + e] = w;
    }
  });
  const edge = rough ? null : kerbFaces(pos, ask, made, cls, side, raised, idx, terrain, x0, z0, tile), walls = rough ? null : wallFaces(terrain, x0, z0, tile);
  if (rough) { const b = skirts(pos, cls, idx, x0, z0, tile); if (!b.empty) { const m = b.mesh(material); m.receiveShadow = true; group.push(m); } }
  if (walls) { const m = walls.mesh(material); m.castShadow = m.receiveShadow = true; group.push(m); }
  for (const e of edge ? [edge.kerbs, edge.hems] : []) if (!e.empty) { const m = e.mesh(material); m.receiveShadow = true; group.push(m); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
  g.setAttribute('aClass', new THREE.BufferAttribute(cls, 1));
  g.setIndex(new THREE.BufferAttribute(slender(idx, vertices), 1));
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  group.push(mesh);
  return group;
}

/** A hem round a rough tile: its neighbour may be a fine one, whose edge lies a little higher or lower. */
function skirts(pos: Float32Array, cls: Uint8Array, idx: Uint32Array, x0: number, z0: number, tile: number): Builder {
  const out = new Builder(), E = 0.02, DEEP = 1.5, on = (i: number) => (Math.abs(pos[i * 3] - x0) < E ? 1 : 0) | (Math.abs(pos[i * 3] - x0 - tile) < E ? 2 : 0) | (Math.abs(pos[i * 3 + 2] - z0) < E ? 4 : 0) | (Math.abs(pos[i * 3 + 2] - z0 - tile) < E ? 8 : 0);
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = idx[t + e], b = idx[t + (e + 1) % 3]; if (!(on(a) & on(b))) continue;
    const p = [pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]], q = [pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]], r = [q[0], q[1] - DEEP, q[2]], s = [p[0], p[1] - DEEP, p[2]];
    out.quad(p, q, r, s, [0, 1, 0], cls[a]); out.quad(s, r, q, p, [0, 1, 0], cls[a]); // seen from both sides
  }
  return out;
}

/** Which points of painted lines lie on a pavement and not on the carriageway: these stay up with the pavement. Each line is judged as a whole, by what it borders. */
function offRoad(pieces: { c: number; xz: number[]; idx: number[] }[], q: number, x0: number, z0: number): Uint8Array {
  const { xz, idx } = pieces[q], count = xz.length / 2, spot = (p: number[], i: number) => Math.round((p[i * 2] - x0 + 1) * 500) * 131072 + Math.round((p[i * 2 + 1] - z0 + 1) * 500);
  const own = new Map<number, number>(), root = Array.from({ length: count }, (_, i) => i), find = (i: number): number => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  for (let i = 0; i < count; i++) { const s = spot(xz, i), o = own.get(s); if (o == null) own.set(s, i); else root[find(i)] = find(o); }
  for (let t = 0; t < idx.length; t += 3) { root[find(idx[t])] = find(idx[t + 1]); root[find(idx[t + 1])] = find(idx[t + 2]); }
  const road = new Float64Array(count), all = new Float64Array(count);
  pieces.forEach(({ c, xz: p, idx: src }, k) => {
    if (k === q) return;
    for (let t = 0; t < src.length; t += 3) for (let e = 0; e < 3; e++) {
      const i = src[t + e], j = src[t + ((e + 1) % 3)], a = own.get(spot(p, i)); if (a == null) continue;
      const b = own.get(spot(p, j)); if (b == null || find(a) !== find(b)) continue;
      const len = Math.hypot(p[i * 2] - p[j * 2], p[i * 2 + 1] - p[j * 2 + 1]), r = find(a); all[r] += len; if (c === ROAD) road[r] += len;
    }
  });
  return Uint8Array.from({ length: count }, (_, i) => { const r = find(i); return all[r] > 0 && road[r] < all[r] * 0.2 ? 1 : 0; });
}

/** How far the bank beside an underpass's mouth reaches, m. */
const MOUTH = 12;
/**
 * What a very steep piece of ground shows instead of its own surface, and which way it faces: concrete where people have built, bare rock elsewhere.
 * The survey has retaining walls and cuts only as steep ground; asphalt, gravel and lawn never hang on them.
 */
function steepFace(terrain: Terrain, c: number, x: number, z: number, level: Level): { c: number; x: number; z: number } | null {
  if (!terrain.isRough(x, z)) return null;
  // Beside the mouth of an underpass its own short walls hold the bank (underpass.ts): what is left there is a bank, and concrete on it came out as shards.
  if (terrain.bores.some((b) => { const [s, o] = b.local(x, z); return Math.abs(o) < b.u.w / 2 + MOUTH && Math.min(Math.abs(s), Math.abs(s - b.len)) < MOUTH; })) return null;
  const [dx, dz] = terrain.slope(x, z, level, 1.5), steep = Math.hypot(dx, dz), hard = isHard(c);
  if (steep < (hard ? 0.85 : 1.25)) return null;
  // One of 24 directions for all of a face, or the pattern on a wall would turn from triangle to triangle.
  const way = (Math.round((Math.atan2(-dz, -dx) * 12) / Math.PI) * Math.PI) / 12, face = (k: number) => ({ c: k, x: Math.cos(way), z: Math.sin(way) });
  let built = false, near = false;
  for (let k = 0; k < 8; k++) for (const r of [1.5, 3]) { const s = terrain.surface(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r); near ||= s === ROCK; built ||= r < 2.5 && s !== WATER && (s >= SOLID || isHard(s)); }
  // Beside bare rock it is the rock that was cut, and a bank of gravel is only that.
  return near ? (steep > 1 ? face(ROCK) : null) : hard || built ? face(PAVER) : steep > 1.5 ? face(ROCK) : null;
}

/** How much longer the outline of a patch of triangles is than that of the narrowest box round it: a built wall is near 1, shards and zigzags far above it. */
export function ragged(patch: number[][][]): number {
  const once = new Map<string, number[][]>(), name = (p: number[]) => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
  for (const t of patch) for (let e = 0; e < 3; e++) { const [p, q] = [t[e], t[(e + 1) % 3]], k = [name(p), name(q)].sort().join(' '); if (once.has(k)) once.set(k, []); else once.set(k, [p, q]); }
  let rim = 0, box = Infinity; for (const e of once.values()) if (e.length) rim += Math.hypot(e[0][0] - e[1][0], e[0][1] - e[1][1]);
  for (let k = 0; k < 12; k++) { const c = Math.cos((k * Math.PI) / 24), s = Math.sin((k * Math.PI) / 24), u = patch.flat().map(([x, z]) => x * c + z * s), v = patch.flat().map(([x, z]) => z * c - x * s), long = (l: number[]) => l.reduce((m, n) => Math.max(m, n), -Infinity) - l.reduce((m, n) => Math.min(m, n), Infinity); box = Math.min(box, 2 * (long(u) + long(v))); }
  return rim / (box || 1);
}
/** Above this a small face of concrete is not drawn: its outline would only be that of the triangles of the ground. Large ones have corners of their own. */
const RAGGED = 1.25;

/** Bare faces come in whole patches: small ones and low ones go back to what lies round them, and the rest show what most of them would. */
function whole(pieces: { level: Level; xz: number[]; idx: number[] }[], faces: Face[][], terrain: Terrain) {
  const all = faces.flatMap((l, q) => l.map((f) => { const { xz, idx } = pieces[q], p = [0, 1, 2].map((e) => idx[f.t + e] * 2); return { f, p: p.map((i) => [xz[i], xz[i + 1]]), y: p.map((i) => terrain.side(xz[i], xz[i + 1], pieces[q].level)) }; }));
  const root = all.map((_, i) => i), find = (i: number): number => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; }, at = new Map<string, number>();
  all.forEach((t, i) => { for (const [x, z] of t.p) { const k = `${Math.round(x * 100)},${Math.round(z * 100)}`, o = at.get(k); if (o == null) at.set(k, i); else root[find(i)] = find(o); } });
  const sum = new Map<number, { area: number; stone: number; lo: number; hi: number }>();
  all.forEach((t, i) => {
    const r = find(i), [a, b, c] = t.p, area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2, s = sum.get(r) ?? { area: 0, stone: 0, lo: Infinity, hi: -Infinity };
    s.area += area; if (t.f.c === ROCK) s.stone += area; s.lo = Math.min(s.lo, ...t.y); s.hi = Math.max(s.hi, ...t.y); sum.set(r, s);
  });
  const parts = new Map<number, number[][][]>(); all.forEach((t, i) => { const r = find(i), l = parts.get(r); if (l) l.push(t.p); else parts.set(r, [t.p]); });
  const torn = new Set<number>(); for (const [r, l] of parts) if (sum.get(r)!.area < 40 && ragged(l) > RAGGED) torn.add(r);
  const gone = new Set<Face>();
  all.forEach((t, i) => { const s = sum.get(find(i))!; if (s.area < 3 || s.hi - s.lo < 0.9 || (torn.has(find(i)) && s.stone <= s.area * 0.35)) gone.add(t.f); else t.f.c = s.stone > s.area * 0.35 ? ROCK : PAVER; });
  faces.forEach((l, q) => { faces[q] = l.filter((f) => !gone.has(f)); });
}
interface Face { t: number; c: number; x: number; z: number }

/** Upright faces where retaining walls hold up the ground, each with a coping on top. */
function wallFaces(terrain: Terrain, x0: number, z0: number, tile: number): Builder | null {
  const out = new Builder(true), E = 0.002;
  const normal = (c: Cut) => { const l = Math.hypot(c.bx - c.ax, c.bz - c.az) || 1; return [-(c.bz - c.az) / l, (c.bx - c.ax) / l]; }; // towards where besides() is above 0
  for (const c of terrain.cuts.values()) {
    const mx = (c.ax + c.bx) / 2, mz = (c.az + c.bz) / 2; if (mx < x0 || mz < z0 || mx >= x0 + tile || mz >= z0 + tile) continue;
    const [nx, nz] = normal(c), i = Math.floor(mx), j = Math.floor(mz), y = (x: number, z: number, s: number) => terrain.side(x + nx * E * s, z + nz * E * s, 0);
    // Where the wall goes on, the two pieces share a mitred corner.
    const meet = (x: number, z: number, way: number) => { const o = terrain.cut(x + (c.bx - c.ax) * 0.01 * way, z + (c.bz - c.az) * 0.01 * way) ?? null, edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([p, q]) => terrain.cut(i + 0.5 + p, j + 0.5 + q)), next = [o, ...edge].find((d) => d && d !== c && Math.hypot(way > 0 ? d.ax - x : d.bx - x, way > 0 ? d.az - z : d.bz - z) < 0.002); if (!next) return [nx, nz]; const [px, pz] = normal(next), k = Math.max(0.4, 1 + nx * px + nz * pz); return [(nx + px) / k, (nz + pz) / k]; };
    // The ground on both sides bends at the diagonal of the square metre.
    const da = c.ax - i - (c.az - j), db = c.bx - i - (c.bz - j), cuts = [0, ...(da * db < -1e-9 ? [da / (da - db)] : []), 1], ma = meet(c.ax, c.az, -1), mb = meet(c.bx, c.bz, 1);
    const p = cuts.map((t) => { const x = c.ax + (c.bx - c.ax) * t, z = c.az + (c.bz - c.az) * t; return { x, z, up: y(x, z, 1), down: y(x, z, -1), m: [ma[0] + (mb[0] - ma[0]) * t, ma[1] + (mb[1] - ma[1]) * t] }; });
    for (let k = 1; k < p.length; k++) {
      const a = p[k - 1], b = p[k], high = a.up + b.up > a.down + b.down ? 1 : -1, tall = (v: typeof a) => high * (v.up - v.down), top = (v: typeof a) => Math.max(v.up, v.down), foot = (v: typeof a) => Math.min(v.up, v.down) - 0.13, face = [-nx * high, 0, -nz * high];
      if (Math.max(Math.abs(tall(a)), Math.abs(tall(b))) < 0.03) continue;
      const coping = KERB;
      // A wall of natural stone stands before this one (north/stonework.ts); where it has ended, a bank of earth is left.
      out.quad([a.x, top(a), a.z], [b.x, top(b), b.z], [b.x, foot(b), b.z], [a.x, foot(a), a.z], face, !c.stone ? PAVER : Math.max(Math.abs(tall(a)), Math.abs(tall(b))) < 0.35 ? FOREST : STONE);
      if (c.mapped || c.stone || terrain.stepped(mx, mz)) continue;
      // A coping, 25 cm wide, that comes up out of the ground where the wall gets high enough to need one.
      const rise = (v: typeof a) => top(v) - 0.05 + 0.17 * Math.min(1, Math.max(0, (Math.abs(tall(v)) - 0.2) / 0.3)), at = (v: typeof a, o: number, h: number) => [v.x + v.m[0] * high * o, h, v.z + v.m[1] * high * o], ra = rise(a), rb = rise(b);
      out.quad(at(a, -0.05, ra), at(b, -0.05, rb), at(b, 0.22, rb), at(a, 0.22, ra), [0, 1, 0], coping);
      out.quad(at(a, -0.05, ra), at(b, -0.05, rb), at(b, -0.05, rb - 0.17), at(a, -0.05, ra - 0.17), face, coping);
      out.quad(at(a, -0.05, ra - 0.17), at(b, -0.05, rb - 0.17), at(b, 0, rb - 0.17), at(a, 0, ra - 0.17), [0, -1, 0], coping);
      out.quad(at(a, 0.22, ra), at(b, 0.22, rb), at(b, 0.22, rb - 0.22), at(a, 0.22, ra - 0.22), [-face[0], 0, -face[2]], coping);
    }
  }
  return out.empty ? null : out;
}
/** Does this triangle itself rise more than one in two? */
function tilted(terrain: Terrain, xz: number[], a: number, b: number, c: number, level: Level): boolean {
  if (!terrain.isRough((xz[a] + xz[b] + xz[c]) / 3, (xz[a + 1] + xz[b + 1] + xz[c + 1]) / 3)) return false;
  if (terrain.cut((xz[a] + xz[b] + xz[c]) / 3, (xz[a + 1] + xz[b + 1] + xz[c + 1]) / 3)) return false; // the wall has a face of its own
  const y = terrain.side(xz[a], xz[a + 1], level), p = xz[b] - xz[a], q = xz[b + 1] - xz[a + 1], h = terrain.side(xz[b], xz[b + 1], level) - y, r = xz[c] - xz[a], s = xz[c + 1] - xz[a + 1], g = terrain.side(xz[c], xz[c + 1], level) - y, area = p * s - q * r;
  return Math.hypot(h * s - g * q, g * p - h * r) > 0.5 * Math.abs(area);
}
/** Asphalt, stone and concrete; loose gravel is not. */
const isHard = (c: number) => (c > 0 && c < GRAVEL) || c === KERB || c === YARD_ASPHALT || c === PAINT;

/** What of the ground is not in the tiles: rims of an upper level, and the floors of underpasses. */
export function buildGround(data: MapData, terrain: Terrain, material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  // Where the upper level ends without a wall, a face closes the small gap down to the lower one: of what lies on top, or stone beside paving.
  const cut = new Builder();
  for (const rim of data.world.upper?.o ?? []) rim.forEach(([ax, az], i) => {
    const [bx, bz] = rim[(i + 1) % rim.length], len = Math.hypot(bx - ax, bz - az), k = Math.ceil(len / 1.5), at = (s: number, level: Level) => { const x = ax + ((bx - ax) * s) / k, z = az + ((bz - az) * s) / k; return [x, terrain.side(x, z, level), z]; };
    for (let s = 0; s < k; s++) {
      const [x, y1, z] = at(s + 0.5, 1), step = y1 - at(s + 0.5, 0)[1]; if (step > 1.2 || Math.abs(step) < 0.004) continue;
      const beside = [-0.6, 0.6].map((o) => terrain.surface(x + ((bz - az) / len) * o, z - ((bx - ax) / len) * o) & ~SOLID);
      cut.quad(at(s, 1), at(s + 1, 1), at(s + 1, 0), at(s, 0), [(bz - az) / len, 0.2, -(bx - ax) / len], beside.some((c) => (c > 0 && c < 6) || c === 13) ? KERB : LAWN);
    }
  });
  if (!cut.empty) group.add(cut.mesh(material));
  group.add(bores(terrain, material));
  return group;
}

/** Floors of the underpasses: a strip per way, side by side. */
function bores(terrain: Terrain, material: THREE.Material): THREE.Mesh {
  const b = new Builder(), HARD = 2, APRON = 0.9;
  for (const bore of terrain.bores) {
    const { w, s: strips, a, b: end } = bore.u, h = w / 2, cuts = [...new Set([-h, h, ...strips.flatMap(([, lo, hi]) => [lo, hi])])].sort((p, q) => p - q);
    for (let i = 1; i < cuts.length; i++) {
      const mid = (cuts[i - 1] + cuts[i]) / 2, c = strips.find(([, lo, hi]) => mid > lo && mid < hi)?.[0] ?? HARD, n = Math.ceil(bore.len / 2);
      const at = (k: number, t: number) => { const s = (bore.len * k) / n, [x, z] = bore.at(s, t); return [x, a[2] + ((end[2] - a[2]) * k) / n, z]; };
      for (let k = 0; k < n; k++) b.quad(at(k, cuts[i - 1]), at(k, cuts[i]), at(k + 1, cuts[i]), at(k + 1, cuts[i - 1]), [0, 1, 0], c);
      // The street outside is not quite as high as the floor: a short ramp instead of an open edge.
      for (const [s0, s1, y] of [[0, -APRON, a[2]], [bore.len, bore.len + APRON, end[2]]]) {
        const m = Math.max(1, Math.ceil(cuts[i] - cuts[i - 1])), edge = (s: number, j: number) => { const t = cuts[i - 1] + ((cuts[i] - cuts[i - 1]) * j) / m, [x, z] = bore.at(s, t); return [x, s === s0 ? y : Math.min(y, terrain.street(x, z)) - 0.015, z]; };
        const [p, q] = s0 < s1 ? [s0, s1] : [s1, s0]; for (let j = 0; j < m; j++) b.quad(edge(p, j), edge(p, j + 1), edge(q, j + 1), edge(q, j), [0, 1, 0], c);
      }
    }
  }
  const m = b.mesh(material);
  m.receiveShadow = true;
  return m;
}

/** Points and triangles of one surface in a tile, cut along the fine grid where that matters. */
function finer(data: Pick<MapData, 'mesh'> & { world: Pick<MapData['world'], 'tile' | 'half' | 'grid' | 'stamp'> }, x0: number, z0: number, [, nv, ni, at, big]: TilePart, terrain: Terrain, rough = false) {
  const { tile, half, grid } = data.world;
  // Corners on the grid come back exactly on it.
  const snap = (v: number) => (Math.abs(v - Math.round(v)) < 0.003 ? Math.round(v) : v);
  const xz = Array.from(new Uint16Array(data.mesh, at, nv * 2), (v, i) => snap((i % 2 ? z0 : x0) + (v / 65535) * tile));
  const idx = Array.from(big ? new Uint32Array(data.mesh, at + nv * 4, ni) : new Uint16Array(data.mesh, at + nv * 4, ni));
  if (rough) return data.world.stamp ? cutCoarse(xz, idx, half, grid) : { xz, idx, at: xz };
  return cutFine(xz, idx, (x, z) => terrain.isRough(x, z), half, grid, (x, z) => terrain.cut(x, z));
}

/** Bare rock as a finer mesh, bent to its real shape. */
function rocks(data: Pick<MapData, 'mesh'> & { world: Pick<MapData['world'], 'tile' | 'half' | 'grid'> }, x0: number, z0: number, parts: TilePart[], terrain: Terrain, material: THREE.Material): THREE.Mesh[] {
  const n = { x: 0, y: 0, z: 0 };
  return parts.filter((p) => p[0] === ROCK).flatMap((part) => {
    const level = part[5], { xz, idx: whole, at } = finer(data, x0, z0, part, terrain), first = xz.length / 2, from: number[] = [], idx = refine(xz, whole, 0.38, from), count = xz.length / 2;
    const pos = new Float32Array(count * 3), nor = new Int8Array(count * 3);
    for (let i = first; i < count; i++) { const a = from[(i - first) * 2] * 2, b = from[(i - first) * 2 + 1] * 2; at.push((at[a] + at[b]) / 2, (at[a + 1] + at[b + 1]) / 2); }
    for (let i = 0; i < count; i++) { pos[i * 3] = xz[i * 2]; pos[i * 3 + 1] = terrain.below(at[i * 2], at[i * 2 + 1], terrain.side(at[i * 2], at[i * 2 + 1], level)); pos[i * 3 + 2] = xz[i * 2 + 1]; }
    // What lies beside rock keeps its long straight sides, so new points along the edge stay on them, or one could see through between the two.
    const edge = new Map<number, number>(); for (let t = 0; t < whole.length; t += 3) for (let e = 0; e < 3; e++) { const p = whole[t + e], q = whole[t + ((e + 1) % 3)], key = p < q ? p * 4194304 + q : q * 4194304 + p; edge.set(key, (edge.get(key) ?? 0) + 1); }
    for (let i = first; i < count; i++) {
      const p = from[(i - first) * 2], q = from[(i - first) * 2 + 1], key = p < q ? p * 4194304 + q : q * 4194304 + p; if (edge.get(key) !== 1) continue;
      pos[i * 3 + 1] = (pos[p * 3 + 1] + pos[q * 3 + 1]) / 2; for (const o of [p, q]) edge.set(o < i ? o * 4194304 + i : i * 4194304 + o, 1);
    }
    // Inside, the triangles tell which way the rock faces. Along the edge it is worked out from the ground, to agree with the neighbours.
    const sum = new Float32Array(count * 3), uses = new Map<number, number>();
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]], A = a * 3, B = b * 3, C = c * 3, ux = pos[B] - pos[A], uy = pos[B + 1] - pos[A + 1], uz = pos[B + 2] - pos[A + 2], vx = pos[C] - pos[A], vy = pos[C + 1] - pos[A + 1], vz = pos[C + 2] - pos[A + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      for (const k of [A, B, C]) { sum[k] += nx; sum[k + 1] += ny; sum[k + 2] += nz; }
      for (const [p, q] of [[a, b], [b, c], [c, a]]) { const key = p < q ? p * count + q : q * count + p; uses.set(key, (uses.get(key) ?? 0) + 1); }
    }
    const rim = new Uint8Array(count); for (const [key, k] of uses) if (k === 1) { rim[Math.floor(key / count)] = 1; rim[key % count] = 1; }
    for (let i = 0; i < count; i++) {
      const k = i * 3, l = Math.sqrt(sum[k] ** 2 + sum[k + 1] ** 2 + sum[k + 2] ** 2);
      if (rim[i] || l < 1e-9) terrain.normal(at[i * 2], at[i * 2 + 1], n, level); else { n.x = sum[k] / l; n.y = sum[k + 1] / l; n.z = sum[k + 2] / l; }
      nor[k] = n.x * 127; nor[k + 1] = n.y * 127; nor[k + 2] = n.z * 127;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
    g.setAttribute('aClass', new THREE.BufferAttribute(new Uint8Array(count).fill(ROCK), 1));
    g.setIndex(new THREE.BufferAttribute(slender(idx, count), 1));
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = true;
    // Its edge may stand a few centimetres above what lies beside it: rock goes on downwards there, or one sees the sky between the two.
    const hem = new Builder();
    for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = idx[t + e], b = idx[t + ((e + 1) % 3)], c = idx[t + ((e + 2) % 3)]; if (uses.get(a < b ? a * count + b : b * count + a) !== 1) continue;
      const [p, q, o] = [a, b, c].map((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), len = Math.hypot(q[0] - p[0], q[2] - p[2]); if (len < 0.001) continue;
      let nx = (q[2] - p[2]) / len, nz = -(q[0] - p[0]) / len; if (nx * (o[0] - p[0]) + nz * (o[2] - p[2]) > 0) { nx = -nx; nz = -nz; }
      hem.quad(p, q, [q[0], q[1] - 0.15, q[2]], [p[0], p[1] - 0.15, p[2]], [nx, 0.12, nz], ROCK);
    }
    if (hem.empty) return [mesh];
    const skirt = hem.mesh(material); skirt.receiveShadow = true; return [mesh, skirt];
  });
}

/**
 * Upright kerb faces wherever a road's edge lies below what it borders. `cls` is what the ground is, `look` what it is drawn as: a road under a steep face still lies a kerb low.
 * Judged by its look, it was left open towards the pavement and got a kerb towards its own other half.
 */
function kerbFaces(pos: Float32Array, ask: Float64Array, cls: Uint8Array, look: Uint8Array, side: Uint8Array, raised: Uint8Array, idx: Uint32Array, terrain: Terrain, x0: number, z0: number, tile: number): { kerbs: Builder; hems: Builder } | null {
  const near = (a: number, b: number) => Math.abs(a - b) < 0.02, road = (t: number) => cls[idx[t]] === ROAD || (cls[idx[t]] === PAINT && !(raised[idx[t]] && raised[idx[t + 1]] && raised[idx[t + 2]])); // a line that is level at one end only slopes down: its sides are open too
  // Road and paint triangles by square, to ask whether a point is still on the road.
  const S = 4, n = Math.ceil(tile / S) + 1, bins: number[][] = Array.from({ length: n * n }, () => []);
  const X = (i: number) => pos[idx[i] * 3], Z = (i: number) => pos[idx[i] * 3 + 2];
  const cell = (v: number) => Math.max(0, Math.min(n - 1, Math.floor(v / S)));
  const edges = new Map<number, number[]>(); // numbers for keys: words by the million would fill each worker's memory
  for (let t = 0; t < idx.length; t += 3) {
    // Crumbs left over from cutting are no road: a point near one would count as inside it, and the kerb face there would be missing.
    if (!road(t) || Math.abs((X(t + 1) - X(t)) * (Z(t + 2) - Z(t)) - (Z(t + 1) - Z(t)) * (X(t + 2) - X(t))) < 2e-5) continue;
    const xs = [X(t), X(t + 1), X(t + 2)], zs = [Z(t), Z(t + 1), Z(t + 2)];
    for (let j = cell(Math.min(...zs) - z0); j <= cell(Math.max(...zs) - z0); j++) for (let i = cell(Math.min(...xs) - x0); i <= cell(Math.max(...xs) - x0); i++) bins[j * n + i].push(t);
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + ((k + 1) % 3)], key = a < b ? a * 4194304 + b : b * 4194304 + a;
      if (edges.has(key)) edges.set(key, []); else edges.set(key, [a, b, idx[t + ((k + 2) % 3)]]);
    }
  }
  if (!edges.size) return null;
  const within = (x: number, z: number) => (t: number) => {
    const s = (i: number, j: number) => (X(j) - X(i)) * (z - Z(i)) - (Z(j) - Z(i)) * (x - X(i));
    const a = s(t, t + 1), b = s(t + 1, t + 2), c = s(t + 2, t);
    return (a >= -1e-4 && b >= -1e-4 && c >= -1e-4) || (a <= 1e-4 && b <= 1e-4 && c <= 1e-4);
  };
  const onRoad = (x: number, z: number) => bins[cell(z - z0) * n + cell(x - x0)].some(within(x, z)), roadAt = (x: number, z: number) => bins[cell(z - z0) * n + cell(x - x0)].find(within(x, z));
  // Corners of others that lie on the side from a to b, as shares of its length: there one neighbour ends and the next begins.
  const G = 0.5, ends = new Map<number, number[]>(), square = (x: number, z: number) => Math.floor((x - x0) / G) * 4096 + Math.floor((z - z0) / G);
  for (const e of edges.values()) for (let k = 0; k < 2 && e.length; k++) { const key = square(pos[e[k] * 3], pos[e[k] * 3 + 2]), l = ends.get(key); if (l) l.push(e[k]); else ends.set(key, [e[k]]); }
  const between = (a: number[], b: number[], len: number) => {
    const ux = (b[0] - a[0]) / len, uz = (b[2] - a[2]) / len, seen = new Set<number>(), out = [0, 1];
    for (let s = 0; s <= len + G; s += G) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) seen.add(square(a[0] + ux * s + i * G, a[2] + uz * s + j * G));
    for (const q of seen) for (const v of ends.get(q) ?? []) { const dx = pos[v * 3] - a[0], dz = pos[v * 3 + 2] - a[2], on = dx * ux + dz * uz; if (Math.abs(dx * uz - dz * ux) < 0.004 && on > 0.02 && on < len - 0.02) out.push(on / len); }
    return out.sort((p, q) => p - q).filter((t, i, l) => !i || (t - l[i - 1]) * len > 0.004);
  };
  // Slivers of pavement that run out into the road, where two rounded kerbs meet, sink to the road instead of standing up like a blade.
  const spot = (x: number, z: number) => Math.round(x * 500) * 8388608 + Math.round(z * 500), rim = new Set<number>(), flat = new Map<number, boolean>(), R = 0.5;
  for (const e of edges.values()) for (let k = 0; k < 2 && e.length; k++) rim.add(spot(pos[e[k] * 3], pos[e[k] * 3 + 2]));
  const tip = (x: number, z: number) => {
    const key = spot(x, z); let is = flat.get(key);
    if (is == null) {
      is = false;
      if (Math.min(x - x0, z - z0, x0 + tile - x, z0 + tile - z) > R) { let k = 0; for (let q = 0; q < 8; q++) if (onRoad(x + Math.cos(q * 0.7854 + 0.2) * R, z + Math.sin(q * 0.7854 + 0.2) * R)) k++; is = k >= 7; }
      flat.set(key, is);
    }
    return is;
  };
  for (let i = 0; i < cls.length; i++) { const x = pos[i * 3], z = pos[i * 3 + 2]; if (cls[i] !== ROAD && (cls[i] !== PAINT || raised[i]) && rim.has(spot(x, z)) && tip(x, z)) pos[i * 3 + 1] -= terrain.sunk(x, z); }
  // A road that ends within a hand's breadth is a crumb: nothing is built round it but what the face round it is made of.
  const steep = new Map<number, number>(); for (let i = 0; i < cls.length; i++) if (look[i] !== cls[i]) steep.set(spot(pos[i * 3], pos[i * 3 + 2]), look[i]);
  const crumb = (e: number[]) => steep.get(corner(e[0])) ?? steep.get(corner(e[1])) ?? KERB;
  const out = new Builder(), corner = (i: number) => spot(pos[i * 3], pos[i * 3 + 2]);
  // Rounded kerbs have pieces of a few millimetres, whose own direction says nothing: they face as their longer neighbours do. Left out, each would be a slit one sees the sky through.
  const SHORT = 0.06, facing = new Map<number, [number, number]>();
  for (const e of edges.values()) if (e.length) {
    const [ax, az, bx, bz, cx, cz] = e.flatMap((i) => [pos[i * 3], pos[i * 3 + 2]]), s = (bz - az) * (cx - ax) - (bx - ax) * (cz - az) < 0 ? -1 : 1; if (Math.hypot(bx - ax, bz - az) < SHORT) continue;
    for (const i of [e[0], e[1]]) { const k = corner(i), f = facing.get(k) ?? [0, 0]; facing.set(k, [f[0] + (bz - az) * s, f[1] - (bx - ax) * s]); }
  }
  for (const e of edges.values()) {
    if (!e.length) continue;
    const [a, b, c] = e.map((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (len < 0.001 || (near(a[0], b[0]) && (near(a[0], x0) || near(a[0], x0 + tile))) || (near(a[2], b[2]) && (near(a[2], z0) || near(a[2], z0 + tile)))) continue;
    let nx = (b[2] - a[2]) / len, nz = -(b[0] - a[0]) / len;
    if (nx * (c[0] - a[0]) + nz * (c[2] - a[2]) < 0) { nx = -nx; nz = -nz; } // towards the road
    if (len < SHORT) { const [f, g] = [facing.get(corner(e[0])), facing.get(corner(e[1]))], u = (f?.[0] ?? 0) + (g?.[0] ?? 0), v = (f?.[1] ?? 0) + (g?.[1] ?? 0), l = Math.hypot(u, v); if (l > 0.01) { nx = u / l; nz = v / l; } }
    const level = side[e[0]] as Level;
    // A long side of a painted line may run along the road first and along the pavement then: take it apart where that changes.
    const cuts = len > 0.1 ? between(a, b, len) : [0, 1], runs: [number, number][] = [];
    for (let k = 1; k < cuts.length; k++) {
      const m = (cuts[k - 1] + cuts[k]) / 2; if (onRoad(a[0] + (b[0] - a[0]) * m - nx * 0.03, a[2] + (b[2] - a[2]) * m - nz * 0.03)) continue;
      const last = runs[runs.length - 1]; if (last && last[1] === cuts[k - 1]) last[1] = cuts[k]; else runs.push([cuts[k - 1], cuts[k]]);
    }
    // On a steep face that is drawn as rock or concrete there is no kerbstone: the step is of the same stuff.
    // Asked for a little way in, as crumbs of road right at the edge keep their own look; where the road is no wider than that, what lies beyond tells.
    const mx = (a[0] + b[0]) / 2 + nx * 0.12, mz = (a[2] + b[2]) / 2 + nz * 0.12, inner = roadAt(mx, mz), i0 = inner == null ? -1 : idx[inner], thin = [0.012, 0.04, 0.08].some((o) => roadAt((a[0] + b[0]) / 2 + nx * o, (a[2] + b[2]) / 2 + nz * o) == null), as = look[e[0]] !== cls[e[0]] ? look[e[0]] : i0 < 0 || thin ? crumb(e) : look[i0] === cls[i0] ? KERB : look[i0];
    for (const [t0, t1] of runs) {
      const point = (t: number) => {
        const i = t < 1e-6 ? 0 : t > 1 - 1e-6 ? 1 : -1, p = i < 0 ? a.map((v, k) => v + (b[k] - v) * t) : i ? b : a;
        if (i >= 0) return { p, h: tip(p[0], p[2]) ? p[1] : terrain.side(ask[e[i] * 2], ask[e[i] * 2 + 1], level) };
        const [x, z] = [0, 1].map((k) => ask[e[0] * 2 + k] + (ask[e[1] * 2 + k] - ask[e[0] * 2 + k]) * t); return { p, h: rim.has(spot(p[0], p[2])) && tip(p[0], p[2]) ? p[1] : terrain.side(x, z, level) };
      };
      const { p, h: ha } = point(t0), { p: q, h: hb } = point(t1);
      if (ha - p[1] < 0.004 && hb - q[1] < 0.004) continue;
      if (terrain.surface((p[0] + q[0]) / 2 - nx * 0.4, (p[2] + q[2]) / 2 - nz * 0.4) === WATER) continue; // a road that ends at the water borders nothing
      // A worn, rounded top edge, then the face.
      const at = (v: number[], y: number, o: number) => [v[0] + nx * o, y, v[2] + nz * o], up = 0.018, ya = Math.max(p[1], ha - up), yb = Math.max(q[1], hb - up);
      out.quad(at(p, ha, 0), at(q, hb, 0), at(q, yb, 0.014), at(p, ya, 0.014), [nx * 0.7, 0.7, nz * 0.7], as);
      out.quad(at(p, ya, 0.014), at(q, yb, 0.014), at(q, q[1] - 0.03, 0.022), at(p, p[1] - 0.03, 0.022), [nx, 0.12, nz], as);
    }
  }
  // Where the pavement has corners of its own along the line, its side and the kerb's top differ by a hair, and one sees through between them: hang a hem from it.
  const hems = new Builder(), kerbed = new Set<string>(), loose = new Map<string, number[]>();
  for (const e of edges.values()) if (e.length) { const [a, b] = [corner(e[0]), corner(e[1])]; kerbed.add(a < b ? `${a}|${b}` : `${b}|${a}`); }
  for (let t = 0; t < idx.length; t += 3) {
    if (road(t)) continue;
    for (let k = 0; k < 3; k++) { const i = idx[t + k], j = idx[t + ((k + 1) % 3)], a = corner(i), b = corner(j), key = a < b ? `${a}|${b}` : `${b}|${a}`; if (kerbed.has(key)) continue; if (loose.has(key)) loose.set(key, []); else loose.set(key, [i, j, idx[t + ((k + 2) % 3)]]); }
  }
  for (const e of loose.values()) {
    if (!e.length) continue;
    const [a, b, c] = e.map((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), len = Math.hypot(b[0] - a[0], b[2] - a[2]); if (len < 0.001) continue;
    let nx = (b[2] - a[2]) / len, nz = -(b[0] - a[0]) / len; if (nx * (c[0] - a[0]) + nz * (c[2] - a[2]) > 0) { nx = -nx; nz = -nz; }
    if (![0.02, 0.25, 0.5, 0.75, 0.98].some((t) => onRoad(a[0] + (b[0] - a[0]) * t + nx * 0.03, a[2] + (b[2] - a[2]) * t + nz * 0.03))) continue;
    hems.quad(a, b, [b[0], b[1] - 0.2, b[2]], [a[0], a[1] - 0.2, a[2]], [nx, 0.12, nz], look[e[0]]);
  }
  // Faces drawn as rock meet the rock's own mesh, whose shape differs by a few centimetres: they go on downwards as it does (see rocks()).
  for (const m of [edges, loose]) for (const e of m.values()) if (e.length && look[e[0]] === ROCK) {
    const [a, b, c] = e.map((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), len = Math.hypot(b[0] - a[0], b[2] - a[2]); if (len < 0.001) continue;
    let nx = (b[2] - a[2]) / len, nz = -(b[0] - a[0]) / len; if (nx * (c[0] - a[0]) + nz * (c[2] - a[2]) > 0) { nx = -nx; nz = -nz; }
    hems.quad(a, b, [b[0], b[1] - 0.15, b[2]], [a[0], a[1] - 0.15, a[2]], [nx, 0.12, nz], ROCK);
  }
  // The long sides of painted lines on the road meet the corners of the asphalt in the same way.
  for (const e of edges.values()) if (e.length && cls[e[0]] === PAINT) {
    const [a, b] = e.map((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), len = Math.hypot(b[0] - a[0], b[2] - a[2]); if (len < 0.4) continue;
    hems.quad(a, b, [b[0], b[1] - 0.05, b[2]], [a[0], a[1] - 0.05, a[2]], [0, 1, 0], PAINT);
  }
  return { kerbs: out, hems };
}

/** Collects triangles with a surface class; used for shores and decks. `outward`: turn them so that they are seen from where their normals point. */
class Builder {
  private pos: number[] = []; private nor: number[] = []; private cls: number[] = [];
  private packed: { pos: Float32Array; nor: Int8Array; cls: Uint8Array }[] = [];
  /** How many corners there are. */
  count = 0;
  constructor(private outward = false) {}
  get empty() { return !this.count; }
  tri(a: number[], b: number[], c: number[], n: number[], k: number) {
    this.pos.push(...a, ...b, ...c);
    this.nor.push(...n, ...n, ...n);
    this.cls.push(k, k, k); this.count += 3; if (this.cls.length > 3000) this.pack();
  }
  /** One corner of a triangle that has a direction of its own at each. */
  corner(p: number[], n: number[], k: number) { this.pos.push(...p); this.nor.push(...n); this.cls.push(k); if (!(++this.count % 3) && this.cls.length > 3000) this.pack(); }
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], k: number) {
    this.tri(a, b, c, n, k);
    this.tri(a, c, d, n, k);
  }
  /** Keep what there is in as little room as it will take in the end. */
  private pack() {
    const { pos: p, nor: n } = this;
    if (this.outward) for (let i = 0; i < p.length; i += 9) {
      const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
      if ((uy * vz - uz * vy) * n[i] + (uz * vx - ux * vz) * n[i + 1] + (ux * vy - uy * vx) * n[i + 2] < 0) for (let k = 0; k < 3; k++) { const s = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = s; }
    }
    this.packed.push({ pos: Float32Array.from(p), nor: Int8Array.from(n, (v) => Math.max(-1, Math.min(1, v)) * 127), cls: Uint8Array.from(this.cls) }); this.pos = []; this.nor = []; this.cls = [];
  }
  mesh(material: THREE.Material) {
    this.pack(); const g = new THREE.BufferGeometry(), { packed, count } = this;
    g.setAttribute('position', new THREE.BufferAttribute(joined(packed.map((p) => p.pos), new Float32Array(count * 3)), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(joined(packed.map((p) => p.nor), new Int8Array(count * 3)), 3, true));
    g.setAttribute('aClass', new THREE.BufferAttribute(joined(packed.map((p) => p.cls), new Uint8Array(count)), 1));
    return new THREE.Mesh(g, material);
  }
}

/** Tongues of gravel and stone that reach out into the water, and small inlets between them, so that no shore is a ruled line. */
const shoal = (x: number, z: number, d: number) => (0.24 * noise2(x / 2.1, z / 2.1, 61) + 0.16 * noise2(x / 0.8, z / 0.8, 62) - 0.13) * Math.max(0, 1 - Math.abs(d - 0.7) / 1.6);

/** The line of the ground between two points of the shore, with a point wherever it crosses from one triangle of the ground into the next. */
function edgeOf(terrain: Terrain, p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number }): number[][] {
  const cuts = [0, 1], on = (t: number) => { const x = p.x + (q.x - p.x) * t, z = p.z + (q.z - p.z) * t; return [x, terrain.ground(x, z), z]; };
  for (const [a, b] of [[p.x, q.x], [p.z, q.z], [p.x - p.z, q.x - q.z]]) if (Math.abs(b - a) > 1e-6) for (let k = Math.ceil(Math.min(a, b)); k < Math.max(a, b); k++) cuts.push((k - a) / (b - a));
  if ((terrain.surface(p.x, p.z) & 127) === ROCK || (terrain.surface(q.x, q.z) & 127) === ROCK) cuts.push(0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875);
  const line = [...new Set(cuts)].sort((a, b) => a - b).map(on), kept = [line[0]];
  // Leave out points that lie on the straight line anyway.
  for (let k = 1; k < line.length - 1; k++) { const a = kept[kept.length - 1], b = line[k], c = line[k + 1], l = Math.hypot(c[0] - a[0], c[2] - a[2]) || 1, t = Math.hypot(b[0] - a[0], b[2] - a[2]) / l; if (Math.abs(a[1] + (c[1] - a[1]) * t - b[1]) > 0.006) kept.push(b); }
  return [...kept, line[line.length - 1]];
}

/** Coping along the edge of a quay: a hand's breadth out over the wall and a little proud of the paving. */
function coping(b: Builder, p: number[], q: number[], nx: number, nz: number) {
  const at = (v: number[], o: number, y: number) => [v[0] + nx * o, v[1] + y, v[2] + nz * o], up: [number, number, number] = [0, 1, 0];
  b.quad(at(p, -0.5, 0.05), at(q, -0.5, 0.05), at(q, 0.06, 0.05), at(p, 0.06, 0.05), up, KERB);
  b.quad(at(p, 0.06, 0.05), at(q, 0.06, 0.05), at(q, 0.06, -0.3), at(p, 0.06, -0.3), [nx, 0, nz], KERB);
  b.quad(at(q, -0.5, 0.05), at(p, -0.5, 0.05), at(p, -0.5, -0.2), at(q, -0.5, -0.2), [-nx, 0, -nz], KERB);
}

/** The land's edge down below the water: a sloping bed where the shore is natural, a wall where it is built. */
export const buildShore = (...all: Parameters<typeof raiseShore>) => finish(raiseShore(...all));
export function* raiseShore(data: MapData, terrain: Terrain, material: THREE.Material): Parts<THREE.Mesh> {
  yield* SeaBed.make(terrain, data.world); const bed = SeaBed.of(terrain)!, b = new Builder(), shares = new Pile(), level = () => { const l = shares.open(); for (let n = b.count * 3 - shares.length; n > 0; n--) l.push(0); return l; }, ROWS = [-0.6, 0, 0.45, 0.9, 1.5, 2.4, 3.6, 5.5], hard = (x: number, z: number) => { const c = terrain.surface(x, z); return c !== WATER && isHard(c & 127); };
  // A main road that ends at the water goes on over a bridge outside the map: that edge is no quay.
  const met = new Map<string, number>(), id = (p: number[]) => `${p[0]},${p[1]}`, ends = data.world.edges.map((e) => ({ e, at: [e.p[0], e.p[e.p.length - 1]] })); for (const { at } of ends) for (const p of at) met.set(id(p), (met.get(id(p)) ?? 0) + 1);
  const cut = ends.filter(({ e }) => ['primary', 'secondary', 'tertiary'].includes(e.k)).flatMap(({ at }) => at).filter((p) => met.get(id(p)) === 1 && [0, 1, 2, 3, 4, 5, 6, 7].some((k) => terrain.surface(p[0] + 2.5 * Math.cos(k * 0.785), p[1] + 2.5 * Math.sin(k * 0.785)) === WATER));
  for (const ring of data.world.shore) {
    // The outline in short steps, with a direction out to sea at every point.
    const line: { x: number; z: number; y: number; nx: number; nz: number }[] = [];
    for (let i = 1; i < ring.length; i++) {
      const [ax, az] = ring[i - 1], [bx, bz] = ring[i], len = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(len / 1.2)); if (len < 0.01) continue;
      for (let s = 0; s < steps; s++) { const x = ax + ((bx - ax) * s) / steps, z = az + ((bz - az) * s) / steps; line.push({ x, z, y: terrain.ground(x, z), nx: (bz - az) / len, nz: -(bx - ax) / len }); }
    }
    const n = line.length; if (n < 3) continue;
    // Which side the sea is on depends on the way the outline runs.
    let side = 0; for (const p of line) side += (terrain.surface(p.x + p.nx, p.z + p.nz) === WATER ? 1 : 0) - (terrain.surface(p.x - p.nx, p.z - p.nz) === WATER ? 1 : 0);
    // Each point holds the direction of the piece that starts there, which after turning round is the piece that ended there.
    if (side < 0) { line.reverse(); const was = line.map((p) => [p.nx, p.nz]); line.forEach((p, i) => { [p.nx, p.nz] = was[(i + 1) % n].map((v) => -v); }); }
    const out = line.map((p, i) => { let nx = 0, nz = 0; for (let k = -2; k <= 1; k++) { const q = line[(i + k + n) % n]; nx += q.nx; nz += q.nz; } const l = Math.hypot(nx, nz); return l < 0.2 ? [p.nx, p.nz] : [nx / l, nz / l]; });
    // The first metres follow the outline; from there on the grid of the bed takes over.
    const rowsAt = (p: (typeof line)[number], i: number) => {
      // Where the opposite shore of a narrow bay is nearer than this one, the two strips meet instead of crossing.
      let most = 0; const on = (d: number) => [p.x + out[i][0] * d, p.z + out[i][1] * d] as const;
      for (let d = 0.5; d <= 5.5; d += 0.5) { const [x, z] = on(d); if (terrain.surface(x, z) !== WATER && d > 0.5 || p.y <= QUAY && (bed.at(x, z)?.d ?? 0) < d * 0.72 - 0.35) break; most = d; }
      return ROWS.map((d) => {
        const [x, z] = on(Math.min(d, most)), low = p.y > WALL ? -0.35 : Math.min(p.y, 0.02);
        // The last row dives under the grid, which starts there.
        return [x, d <= 0 ? low + (d < 0 ? -0.05 : bed.at(x, z)?.k === SAND ? -0.006 : -0.03) : (bed.at(x, z)?.y ?? -3) + (p.y <= WALL ? shoal(x, z, d) * (bed.at(x, z)?.k === SAND ? 0.2 : 1) : 0) - (d > 5 && most > 5 ? 0.15 : 0), z];
      });
    }, rows: ReturnType<typeof rowsAt>[] = []; for (const [i, p] of line.entries()) { if (!(i & 63)) yield; rows.push(rowsAt(p, i)); }
    // Paving behind the edge. A gap of a few steps, as in the corner of a basin, is bridged.
    const under = (v: { x: number; z: number; y: number }) => { const d = terrain.deck(v.x, v.z); return d != null && d - v.y < 1; }; // a coping would come up through a deck that lies on the shore
    const laid = line.map((v) => !under(v) && !cut.some(([x, z]) => Math.hypot(v.x - x, v.z - z) < 11) && (hard(v.x - v.nx * 0.7, v.z - v.nz * 0.7) || hard(v.x - v.nx * 0.3, v.z - v.nz * 0.3))), near = (i: number, way: number) => { for (let k = i, c = 0; c < 9; c++, k = (k + way + n) % n) { if (Math.hypot(line[k].x - line[i].x, line[k].z - line[i].z) > 4) return false; if (laid[k]) return true; } return false; };
    const paved = line.map((v, i) => v.y > WALL - 0.1 && v.y < 5 && near(i, 1) && near(i, -1));
    for (let i = 0; i < n; i++) {
      if (!(i & 31)) yield;
      const p = line[i], j = (i + 1) % n, q = line[j], up: [number, number, number] = [p.nx, 0.2, p.nz];
      const high = Math.max(p.y, q.y);
      const k = bed.at(p.x, p.z)?.k ?? GRAVEL, inland = paved[i] && paved[j];
      if (high > 0.03) {
        // The top follows every bend of the ground it holds up.
        const tops = edgeOf(terrain, p, q); if (cut.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 11)) for (const v of tops) v[1] = terrain.street(v[0], v[2]) - 0.02;
        for (let s = 1; s < tops.length; s++) { const [a, c] = [tops[s - 1], tops[s]], foot = high > WALL ? -7 : -0.6; b.quad(a, c, [c[0], foot, c[2]], [a[0], foot, a[2]], up, high > QUAY || inland ? PAVER : high > WALL ? ROCK : k); }
        // Paving ends in a row of dressed stone.
        if (inland) for (let s = 1; s < tops.length; s++) coping(b, tops[s - 1], tops[s], p.nx, p.nz);
      }
      if (high > QUAY) continue;
      for (let r = 1; r < ROWS.length; r++) {
        const c = [rows[i][r - 1], rows[j][r - 1], rows[j][r], rows[i][r]];
        // Triangles must face up to be seen; in a tight bay the strips cross and would turn over.
        for (const t of [[c[0], c[1], c[2]], [c[0], c[2], c[3]]]) { const up_ = (t[1][2] - t[0][2]) * (t[2][0] - t[0][0]) - (t[1][0] - t[0][0]) * (t[2][2] - t[0][2]); for (const v of up_ > 0 ? t : [t[0], t[2], t[1]]) { level().push(...bed.blend(v[0], v[2])); b.corner(v, bed.normal(v[0], v[2]), k); } }
      }
    }
  }
  level(); yield;
  const m = b.mesh(material); yield; const { pos, nor, cls, mix, idx } = yield* bed.grid(), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aClass', new THREE.BufferAttribute(cls, 1)); g.setAttribute('aBed', new THREE.BufferAttribute(mix, 3)); m.geometry.setAttribute('aBed', new THREE.BufferAttribute(shares.all(), 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const deep = new THREE.Mesh(g, material); m.receiveShadow = deep.receiveShadow = true; m.add(deep);
  return m;
}

/** How high a kerb stands on a deck, and over how many metres it comes down to the road where none goes on ashore. */
const KERB_UP = 0.13, KERB_RAMP = 2;
/** The height of the kerbs of a deck at each point. Without a kerb on land to join, one cut off square would stand up in the way like a beam. */
export function kerbTops(br: Bridge, terrain: Pick<Terrain, 'surface'>): (x: number, z: number) => number {
  const m = br.m['12'] ?? [], bare: [number, number][] = [], [a, b] = [br.p[0], br.p[br.p.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  for (let i = 0; i < m.length; i += 2) {
    const [x, z] = [m[i], m[i + 1]]; if (fromEnds(br, x, z) > 0.12 || bare.some((q) => q[0] === x && q[1] === z)) continue;
    const s = Math.hypot(x - b[0], z - b[1]) < Math.hypot(x - a[0], z - a[1]) ? 1 : -1, ux = (s * (b[0] - a[0])) / l, uz = (s * (b[1] - a[1])) / l; let on = false;
    for (let d = 0.3; d < 1.6 && !on; d += 0.2) for (let o = -0.5; o < 0.6; o += 0.25) if (terrain.surface(x + ux * d - uz * o, z + uz * d + ux * o) === KERB) on = true;
    if (!on) bare.push([x, z]);
  }
  return (x, z) => bare.reduce((h, q) => Math.min(h, 0.004 + (KERB_UP / KERB_RAMP) * Math.hypot(x - q[0], z - q[1])), KERB_UP);
}

export function buildBridges(data: MapData, terrain: Terrain, material: THREE.Material, metal: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const b = new Builder();
  const rails: number[] = [], thin: number[] = [];
  const axis = (from: number, p: number[], q: number[]) => axes(rails, thin, from, p, q);
  for (const br of data.world.bridges) {
    if (br.own) continue;
    const y = (x: number, z: number) => deckHeight(br, x, z, (u, v) => terrain.street(u, v)), span = spanOf(br, data.world), ends = [br.p[0], br.p[br.p.length - 1]];
    // A bridge with a model of its own (north/bridges.ts) only gets its ends on land from here, or its surface.
    const onLand = (m: number[], i: number) => ends.some(([ex, ez], k) => { if (Math.max(Math.abs(ex), Math.abs(ez)) > data.world.half) return false; const [ux, uz] = k ? [br.p[0][0] - ex, br.p[0][1] - ez] : [ends[1][0] - ex, ends[1][1] - ez], l = Math.hypot(ux, uz); return (((m[i] + m[i + 2] + m[i + 4]) / 3 - ex) * ux + ((m[i + 1] + m[i + 3] + m[i + 5]) / 3 - ez) * uz) / l < REACH; });
    const kerbTop = kerbTops(br, terrain);
    for (const [k, m] of Object.entries(br.m)) for (let i = 0; i < m.length; i += 6) {
      if (span && (span.whole || k === '15') && !onLand(m, i)) continue; // boards are laid along the bridge there
      const up = ([x, z]: number[]) => [x, y(x, z) + (k === '16' ? 0.004 : k === '12' ? kerbTop(x, z) : 0), z];
      // The ends bend down to the road: finer there, or the ground comes through between the corners.
      const cut = (p: number[], q: number[], r: number[]) => {
        const [pq, qr, rp] = [[p, q], [q, r], [r, p]].map(([a, c]) => { const l = Math.hypot(a[0] - c[0], a[1] - c[1]); return l > 1.2 && l > Math.min(...[br.p[0], br.p[br.p.length - 1]].map((e) => Math.hypot((a[0] + c[0]) / 2 - e[0], (a[1] + c[1]) / 2 - e[1]))) / 4 ? l : 0; });
        if (!pq && !qr && !rp) { b.tri(up(p), up(q), up(r), [0, 1, 0], span?.whole && k === '15' ? PATH : Number(k)); return; }
        if (qr >= pq && qr >= rp) { cut(q, r, p); return; }
        if (rp > pq) { cut(r, p, q); return; }
        const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; cut(p, mid, r); cut(mid, q, r);
      };
      cut([m[i], m[i + 1]], [m[i + 2], m[i + 3]], [m[i + 4], m[i + 5]]);
    }
    // Upright sides for the kerbs: along sides that belong to one triangle only.
    const kerb = br.m['12'], once = new Map<string, number[] | null>();
    for (let i = 0; kerb && i < kerb.length; i += 6) for (const [p, q, r] of [[0, 2, 4], [2, 4, 0], [4, 0, 2]]) {
      const a = kerb.slice(i + p, i + p + 2), c = kerb.slice(i + q, i + q + 2), key = [a.join(), c.join()].sort().join(' '); once.set(key, once.has(key) ? null : [...a, ...c, kerb[i + r], kerb[i + r + 1]]);
    }
    for (const e of once.values()) if (e) {
      const [ax, az, cx, cz, ox, oz] = e, l = Math.hypot(cx - ax, cz - az) || 1; let nx = (cz - az) / l, nz = -(cx - ax) / l; if (nx * (ox - ax) + nz * (oz - az) > 0) { nx = -nx; nz = -nz; }
      const n = Math.min(kerbTop(ax, az), kerbTop(cx, cz)) < KERB_UP ? Math.ceil(l / 0.6) : 1;
      for (let s = 0; s < n; s++) {
        const [px, pz, qx, qz] = [ax + ((cx - ax) * s) / n, az + ((cz - az) * s) / n, ax + ((cx - ax) * (s + 1)) / n, az + ((cz - az) * (s + 1)) / n], yp = y(px, pz), yq = y(qx, qz);
        b.quad([px, yp + kerbTop(px, pz), pz], [qx, yq + kerbTop(qx, qz), qz], [qx, yq, qz], [px, yp, pz], [nx, 0, nz], KERB);
      }
    }
    if (span?.whole) continue;
    const depth = br.big ? 0.42 : 0.6; // big ones rest on steel girders
    for (let i = 0; i < br.o.length; i++) {
      const [ax, az] = br.o[i], [bx, bz] = br.o[(i + 1) % br.o.length];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) continue;
      const steps = Math.ceil(len / 3), out = [(bz - az) / len, -(bx - ax) / len];
      // Where the deck runs on into the road there is no side to be seen: drawn there, it is a bar across the way.
      const meets = ([x, h, z]: number[]) => h - terrain.street(x + out[0] * 0.1, z + out[1] * 0.1) < 0.05;
      for (let s = 0; s < steps; s++) {
        const q = (t: number) => { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; return [x, y(x, z), z]; };
        const p = q(s / steps), r = q((s + 1) / steps); if (meets(p) && meets(r)) continue;
        b.quad(p, r, [r[0], r[1] - depth, r[2]], [p[0], p[1] - depth, p[2]], [(bz - az) / len, 0, -(bx - ax) / len], PAVER);
      }
    }
    // Past the edge of the map a deck is a stub over land drawn from afar: nobody gets there, so it needs no rails.
    const pieces = span ? [] : railings(br, y, (x, z) => terrain.drop(x, z)).filter((q) => q.every(([x, , z]) => Math.max(Math.abs(x), Math.abs(z)) < data.world.half));
    for (const [p, r] of pieces) {
      for (const [h, w] of [[1.1, 0.035], [0.75, 0.015], [br.big ? 0.12 : 0.4, 0.015]]) { const from = rails.length; bar(rails, p, r, h, w); axis(from, [p[0], p[1] + h, p[2]], [r[0], r[1] + h, r[2]]); }
      // One at the start of each piece, and at the end where no other goes on.
      for (const q of pieces.some(([s]) => Math.hypot(s[0] - r[0], s[2] - r[2]) < 0.1) ? [p] : [p, r]) { const from = rails.length; post(rails, q, 1.1); axis(from, q, [q[0], q[1] + 1.1, q[2]]); }
      if (br.big) for (let k = 1, n = Math.round(Math.hypot(r[0] - p[0], r[2] - p[2]) / 0.25); k < n; k++) { const x = p[0] + ((r[0] - p[0]) * k) / n, z = p[2] + ((r[2] - p[2]) * k) / n; const h = y(x, z), from = rails.length; stave(rails, [x, h, z], 0.12, 1.08, 0.009); axis(from, [x, h, z], [x, h + 1.08, z]); }
    }
    // Underside, then piers under the longer spans.
    const top = Object.values(br.m).flat();
    for (let i = 0; i < top.length; i += 6) {
      const p = [4, 2, 0].map((o) => [top[i + o], y(top[i + o], top[i + o + 1]) - depth, top[i + o + 1]]);
      b.tri(p[0], p[1], p[2], [0, -1, 0], PAVER);
    }
    const piers = addPiers(b, br, terrain, br.big ? depth + 2.1 : depth);
    if (br.big) girders(rails, br, y, piers, depth, terrain);
  }
  const deck = b.mesh(material);
  deck.castShadow = deck.receiveShadow = true;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(rails, 3));
  while (thin.length < rails.length) thin.push(0);
  g.setAttribute('aThin', new THREE.Float32BufferAttribute(thin, 3));
  g.computeVertexNormals();
  const rail = thinMeshes(() => metal.clone())(g);
  rail.castShadow = true;
  group.add(deck, rail);
  return group;
}

/** Steel beams under the deck, deeper towards the piers. */
function girders(out: number[], br: Bridge, y: (x: number, z: number) => number, piers: number[][], depth: number, terrain: Terrain) {
  const path: number[][] = [];
  for (let i = 1; i < br.p.length; i++) { const [ax, az] = br.p[i - 1], [bx, bz] = br.p[i], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 2.5)); if (l < 0.01) continue; for (let k = i > 1 ? 1 : 0; k <= n; k++) path.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, (bx - ax) / l, (bz - az) / l]); }
  const wide = br.o.reduce((s, [ax, az], i) => { const [bx, bz] = br.o[(i + 1) % br.o.length]; return s + ax * bz - bx * az; }, 0), half = Math.abs(wide) / 2 / Math.max(1, 2.5 * path.length) / 2, n = Math.max(2, Math.round(half / 1.9));
  for (let g = 0; g <= n; g++) {
    const o = -half * 0.86 + (half * 1.72 * g) / n, at = path.map(([x, z, dx, dz]) => {
      const px = x - dz * o, pz = z + dx * o, near = Math.min(99, ...piers.map(([a, b]) => Math.hypot(a - x, b - z))), top = y(px, pz) - depth, low = top - 1.15 - 0.95 * Math.max(0, 1 - near / 13) ** 2;
      return { x: px, z: pz, nx: -dz, nz: dx, top, low, on: inRing(px, pz, br.o) && (terrain.surface(px, pz) === WATER || low - terrain.ground(px, pz) > 0.3) };
    });
    for (let i = 1; i < at.length; i++) {
      const p = at[i - 1], q = at[i]; if (!p.on || !q.on) continue;
      const c = (v: typeof p, s: number, h: number) => [v.x + v.nx * s, h, v.z + v.nz * s], face = (a: number[], b: number[], d: number[], e: number[]) => out.push(...a, ...b, ...d, ...a, ...d, ...e);
      for (const s of [-1, 1]) { const w = s * 0.03, e = s * 0.24, f = [c(p, w, p.top), c(q, w, q.top), c(q, w, q.low), c(p, w, p.low)], l = [c(p, w, p.low + 0.02), c(q, w, q.low + 0.02), c(q, e, q.low), c(p, e, p.low)]; if (s < 0) { f.reverse(); l.reverse(); } face(f[0], f[1], f[2], f[3]); face(l[0], l[1], l[2], l[3]); }
      face(c(p, -0.24, p.low), c(p, 0.24, p.low), c(q, 0.24, q.low), c(q, -0.24, q.low));
    }
  }
}

/** Uprights under a bridge. Returns where they stand. */
function addPiers(b: Builder, br: Bridge, terrain: Terrain, depth: number): number[][] {
  const stand: number[][] = [];
  let run = 0, left = 0;
  for (let i = 1; i < br.p.length; i++) left += Math.hypot(br.p[i][0] - br.p[i - 1][0], br.p[i][1] - br.p[i - 1][1]);
  const xs = br.o;
  for (let i = 1; i < br.p.length - 1; i++) {
    const [ax, az] = br.p[i - 1], [x, z, y] = br.p[i], [nx, nz] = br.p[i + 1];
    run += Math.hypot(x - ax, z - az); left -= Math.hypot(x - ax, z - az);
    if (run < (br.big ? 48 : 34) || left < 5) continue;
    run = 0;
    stand.push([x, z]);
    const l = Math.hypot(nx - ax, nz - az), dx = (nx - ax) / l, dz = (nz - az) / l;
    // Width of the deck here, measured from its outline near this point.
    const off = xs.filter(([px, pz]) => Math.abs((px - x) * dx + (pz - z) * dz) < 60).map(([px, pz]) => (px - x) * -dz + (pz - z) * dx);
    // Where the deck widens far away, the pier does not: it stays under the deck above it.
    const under = (s: number) => inRing(x - dz * s, z + dx * s, br.o), fit = (s: number) => { while (Math.abs(s) > 1 && !under(s * 1.12)) s *= 0.94; return s; };
    const lo = fit(Math.min(-1, ...off) * 0.8), hi = fit(Math.max(1, ...off) * 0.8);
    const base = Math.min(terrain.ground(x, z), -3);
    const c = (s: number, t: number, h: number) => [x - dz * s + dx * t, h, z + dx * s + dz * t];
    const top = y - depth;
    const p = [[lo, -0.6], [hi, -0.6], [hi, 0.6], [lo, 0.6]];
    for (let k = 0; k < 4; k++) {
      const [s0, t0] = p[k], [s1, t1] = p[(k + 1) % 4];
      const a = c(s0, t0, top), d = c(s1, t1, top);
      const nl = Math.hypot(d[0] - a[0], d[2] - a[2]);
      b.quad(a, d, c(s1, t1, base), c(s0, t0, base), [(d[2] - a[2]) / nl, 0, -(d[0] - a[0]) / nl], PAVER);
    }
  }
  return stand;
}

/** Notes for the corners of `out` since number `from` how far each is from the middle of its bar, which runs from p to q, so that a far one can be drawn wider. */
export function axes(out: number[], thin: number[], from: number, p: number[], q: number[]) {
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1; while (thin.length < from) thin.push(0);
  for (let i = from; i < out.length; i += 3) { const t = ((out[i] - p[0]) * d[0] + (out[i + 1] - p[1]) * d[1] + (out[i + 2] - p[2]) * d[2]) / l; for (let k = 0; k < 3; k++) thin.push(out[i + k] - p[k] - d[k] * t); }
}

/** One thin upright of a railing. */
function stave(out: number[], [x, y, z]: number[], h0: number, h1: number, r: number) {
  const c = [[-r, -r], [r, -r], [r, r], [-r, r]];
  c.forEach(([ax, az], i) => { const [bx, bz] = c[(i + 1) % 4], a = [x + ax, y + h0, z + az], b = [x + bx, y + h0, z + bz], d = [x + bx, y + h1, z + bz], e = [x + ax, y + h1, z + az]; out.push(...a, ...d, ...b, ...a, ...e, ...d); });
}

/** A thin square bar between two points, `h` above them. */
export function bar(out: number[], a: number[], b: number[], h: number, r: number) {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
  const nx = (-dz / l) * r, nz = (dx / l) * r;
  const corner = (p: number[], s: number, t: number) => [p[0] + nx * s, p[1] + h + r * t, p[2] + nz * s];
  const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let k = 0; k < 4; k++) {
    const [s0, t0] = ring[k], [s1, t1] = ring[(k + 1) % 4];
    const p = corner(a, s0, t0), q = corner(b, s0, t0), u = corner(b, s1, t1), v = corner(a, s1, t1);
    out.push(...p, ...q, ...u, ...p, ...u, ...v);
  }
}

export function post(out: number[], p: number[], h: number, r = 0.03) {
  const ring = [[-r, -r], [r, -r], [r, r], [-r, r]];
  for (let k = 0; k < 4; k++) {
    const [x0, z0] = ring[k], [x1, z1] = ring[(k + 1) % 4];
    const a = [p[0] + x0, p[1], p[2] + z0], b = [p[0] + x1, p[1], p[2] + z1];
    out.push(...a, b[0], b[1] + h, b[2], ...b, ...a, a[0], a[1] + h, a[2], b[0], b[1] + h, b[2]);
  }
}
