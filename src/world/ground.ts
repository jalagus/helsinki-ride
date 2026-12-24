// Terrain mesh, shoreline walls and bridges.
import * as THREE from 'three';
import type { Bridge, Level, MapData } from './data';
import { cutFine, refine } from './rock';
import { SOLID, WATER } from './surfaces';
import { deckHeight, inRing, type Terrain } from './terrain';

const ROAD = 1, ROCK = 9, PAVER = 4, GRAVEL = 5, LAWN = 6, SAND = 10, KERB = 12, PAINT = 16;

/** One mesh per tile, so the ones out of view are skipped. */
export function buildGround(data: MapData, terrain: Terrain, material: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const { tile } = data.world;
  const n = { x: 0, y: 0, z: 0 };
  for (const [x0, z0, parts] of data.world.tiles) {
    for (const r of rocks(data, x0, z0, parts, terrain, material)) group.add(r);
    const pieces = parts.filter((p) => p[0] !== ROCK).map((p) => ({ c: p[0], level: p[5], ...finer(data, x0, z0, p, terrain) })); // rock: see rocks()
    const vertices = pieces.reduce((s, p) => s + p.xz.length / 2, 0);
    const pos = new Float32Array(vertices * 3), nor = new Int8Array(vertices * 3), cls = new Uint8Array(vertices), side = new Uint8Array(vertices);
    const idx = new Uint32Array(pieces.reduce((s, p) => s + p.idx.length, 0));
    let v = 0, k = 0;
    for (const { c, level, xz, idx: src } of pieces) {
      for (let i = 0; i < src.length; i++) idx[k++] = src[i] + v;
      for (let i = 0; i < xz.length; i += 2, v++) {
        const x = xz[i], z = xz[i + 1];
        terrain.normal(x, z, n, level);
        pos.set([x, terrain.side(x, z, level) - (c === ROAD || c === PAINT ? terrain.sunk(x, z) : 0), z], v * 3);
        nor.set([n.x * 127, n.y * 127, n.z * 127], v * 3);
        cls[v] = c; side[v] = level;
      }
    }
    const steps = kerbFaces(pos, cls, side, idx, terrain, x0, z0, tile);
    if (steps) { const m = steps.mesh(material); m.receiveShadow = true; group.add(m); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
    g.setAttribute('aClass', new THREE.BufferAttribute(cls, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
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
  const b = new Builder(), HARD = 2;
  for (const bore of terrain.bores) {
    const { w, s: strips, a, b: end } = bore.u, h = w / 2, cuts = [...new Set([-h, h, ...strips.flatMap(([, lo, hi]) => [lo, hi])])].sort((p, q) => p - q);
    for (let i = 1; i < cuts.length; i++) {
      const mid = (cuts[i - 1] + cuts[i]) / 2, c = strips.find(([, lo, hi]) => mid > lo && mid < hi)?.[0] ?? HARD, n = Math.ceil(bore.len / 2);
      const at = (k: number, t: number) => { const s = (bore.len * k) / n, [x, z] = bore.at(s, t); return [x, a[2] + ((end[2] - a[2]) * k) / n, z]; };
      for (let k = 0; k < n; k++) b.quad(at(k, cuts[i - 1]), at(k, cuts[i]), at(k + 1, cuts[i]), at(k + 1, cuts[i - 1]), [0, 1, 0], c);
    }
  }
  const m = b.mesh(material);
  m.receiveShadow = true;
  return m;
}

/** Points and triangles of one surface in a tile, cut along the fine grid where that matters. */
function finer(data: MapData, x0: number, z0: number, [, nv, ni, at, big]: MapData['world']['tiles'][number][2][number], terrain: Terrain) {
  const { tile, half, grid } = data.world;
  // Corners on the grid come back exactly on it.
  const snap = (v: number) => (Math.abs(v - Math.round(v)) < 0.003 ? Math.round(v) : v);
  const xz = Array.from(new Uint16Array(data.mesh, at, nv * 2), (v, i) => snap((i % 2 ? z0 : x0) + (v / 65535) * tile));
  const idx = Array.from(big ? new Uint32Array(data.mesh, at + nv * 4, ni) : new Uint16Array(data.mesh, at + nv * 4, ni));
  return cutFine(xz, idx, (x, z) => terrain.isRough(x, z), half, grid);
}

/** Bare rock as a finer mesh, bent to its real shape. */
function rocks(data: MapData, x0: number, z0: number, parts: MapData['world']['tiles'][number][2], terrain: Terrain, material: THREE.Material): THREE.Mesh[] {
  const n = { x: 0, y: 0, z: 0 };
  return parts.filter((p) => p[0] === ROCK).map((part) => {
    const level = part[5], { xz, idx: whole } = finer(data, x0, z0, part, terrain), idx = refine(xz, whole, 0.38), count = xz.length / 2;
    const pos = new Float32Array(count * 3), nor = new Int8Array(count * 3);
    for (let i = 0; i < count; i++) { const x = xz[i * 2], z = xz[i * 2 + 1]; pos[i * 3] = x; pos[i * 3 + 1] = terrain.side(x, z, level); pos[i * 3 + 2] = z; }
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
      if (rim[i] || l < 1e-9) terrain.normal(pos[k], pos[k + 2], n, level); else { n.x = sum[k] / l; n.y = sum[k + 1] / l; n.z = sum[k + 2] / l; }
      nor[k] = n.x * 127; nor[k + 1] = n.y * 127; nor[k + 2] = n.z * 127;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
    g.setAttribute('aClass', new THREE.BufferAttribute(new Uint8Array(count).fill(ROCK), 1));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
}

/** Upright kerb faces wherever a road's edge lies below what it borders. */
function kerbFaces(pos: Float32Array, cls: Uint8Array, side: Uint8Array, idx: Uint32Array, terrain: Terrain, x0: number, z0: number, tile: number): Builder | null {
  const near = (a: number, b: number) => Math.abs(a - b) < 0.02, road = (i: number) => cls[idx[i]] === ROAD || cls[idx[i]] === PAINT;
  // Road and paint triangles by square, to ask whether a point is still on the road.
  const S = 4, n = Math.ceil(tile / S) + 1, bins: number[][] = Array.from({ length: n * n }, () => []);
  const X = (i: number) => pos[idx[i] * 3], Z = (i: number) => pos[idx[i] * 3 + 2];
  const cell = (v: number) => Math.max(0, Math.min(n - 1, Math.floor(v / S)));
  const edges = new Map<string, number[]>();
  for (let t = 0; t < idx.length; t += 3) {
    if (!road(t)) continue;
    const xs = [X(t), X(t + 1), X(t + 2)], zs = [Z(t), Z(t + 1), Z(t + 2)];
    for (let j = cell(Math.min(...zs) - z0); j <= cell(Math.max(...zs) - z0); j++) for (let i = cell(Math.min(...xs) - x0); i <= cell(Math.max(...xs) - x0); i++) bins[j * n + i].push(t);
    if (cls[idx[t]] === ROAD) for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + ((k + 1) % 3)], key = a < b ? `${a},${b}` : `${b},${a}`;
      if (edges.has(key)) edges.set(key, []); else edges.set(key, [a, b, idx[t + ((k + 2) % 3)]]);
    }
  }
  if (!edges.size) return null;
  const onRoad = (x: number, z: number) => bins[cell(z - z0) * n + cell(x - x0)].some((t) => {
    const s = (i: number, j: number) => (X(j) - X(i)) * (z - Z(i)) - (Z(j) - Z(i)) * (x - X(i));
    const a = s(t, t + 1), b = s(t + 1, t + 2), c = s(t + 2, t);
    return (a >= -1e-4 && b >= -1e-4 && c >= -1e-4) || (a <= 1e-4 && b <= 1e-4 && c <= 1e-4);
  });
  const out = new Builder();
  for (const e of edges.values()) {
    if (!e.length) continue;
    const [a, b, c] = e.map((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (len < 0.02 || (near(a[0], b[0]) && (near(a[0], x0) || near(a[0], x0 + tile))) || (near(a[2], b[2]) && (near(a[2], z0) || near(a[2], z0 + tile)))) continue;
    let nx = (b[2] - a[2]) / len, nz = -(b[0] - a[0]) / len;
    if (nx * (c[0] - a[0]) + nz * (c[2] - a[2]) < 0) { nx = -nx; nz = -nz; } // towards the road
    if (onRoad((a[0] + b[0]) / 2 - nx * 0.03, (a[2] + b[2]) / 2 - nz * 0.03)) continue;
    const level = side[e[0]] as Level, ha = terrain.side(a[0], a[2], level), hb = terrain.side(b[0], b[2], level);
    if (ha - a[1] < 0.004 && hb - b[1] < 0.004) continue;
    // A worn, rounded top edge, then the face.
    const at = (p: number[], y: number, o: number) => [p[0] + nx * o, y, p[2] + nz * o], up = 0.018;
    const ya = Math.max(a[1], ha - up), yb = Math.max(b[1], hb - up);
    out.quad(at(a, ha, 0), at(b, hb, 0), at(b, yb, 0.014), at(a, ya, 0.014), [nx * 0.7, 0.7, nz * 0.7], KERB);
    out.quad(at(a, ya, 0.014), at(b, yb, 0.014), at(b, b[1] - 0.03, 0.022), at(a, a[1] - 0.03, 0.022), [nx, 0.12, nz], KERB);
  }
  return out.empty ? null : out;
}

/** Collects triangles with a surface class; used for shores and decks. */
class Builder {
  pos: number[] = []; nor: number[] = []; cls: number[] = [];
  get empty() { return !this.pos.length; }
  tri(a: number[], b: number[], c: number[], n: number[], k: number) {
    this.pos.push(...a, ...b, ...c);
    this.nor.push(...n, ...n, ...n);
    this.cls.push(k, k, k);
  }
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], k: number) {
    this.tri(a, b, c, n, k);
    this.tri(a, c, d, n, k);
  }
  mesh(material: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aClass', new THREE.Float32BufferAttribute(this.cls, 1));
    return new THREE.Mesh(g, material);
  }
}

/** The land's edge down below the water: a sloping bed where the shore is natural, a wall where it is built. */
export function buildShore(data: MapData, terrain: Terrain, material: THREE.Material): THREE.Mesh {
  const b = new Builder(), BED = [[-0.6, -0.05], [0, -0.03], [2.5, -0.42], [6, -1.0], [9, -3]];
  for (const ring of data.world.shore) {
    // The outline in short steps, with a direction out to sea at every point.
    const line: { x: number; z: number; y: number; nx: number; nz: number }[] = [];
    for (let i = 1; i < ring.length; i++) {
      const [ax, az] = ring[i - 1], [bx, bz] = ring[i], len = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(len / 2)); if (len < 0.01) continue;
      for (let s = 0; s < steps; s++) { const x = ax + ((bx - ax) * s) / steps, z = az + ((bz - az) * s) / steps; line.push({ x, z, y: terrain.ground(x, z), nx: (bz - az) / len, nz: -(bx - ax) / len }); }
    }
    const n = line.length; if (n < 3) continue;
    // Which side the sea is on depends on the way the outline runs.
    let side = 0; for (const p of line) side += (terrain.surface(p.x + p.nx, p.z + p.nz) === WATER ? 1 : 0) - (terrain.surface(p.x - p.nx, p.z - p.nz) === WATER ? 1 : 0);
    if (side < 0) { line.reverse(); for (const p of line) { p.nx = -p.nx; p.nz = -p.nz; } }
    const out = line.map((p, i) => { let nx = 0, nz = 0; for (let k = -2; k <= 1; k++) { const q = line[(i + k + n) % n]; nx += q.nx; nz += q.nz; } const l = Math.hypot(nx, nz); return l < 0.2 ? [p.nx, p.nz] : [nx / l, nz / l]; });
    for (let i = 0; i < n; i++) {
      const p = line[i], j = (i + 1) % n, q = line[j], up: [number, number, number] = [p.nx, 0.2, p.nz];
      const high = Math.max(p.y, q.y), foot = high > 0.4 ? -0.35 : null; // a low wall stands on the bed
      if (high > 0.4) { b.quad([p.x, p.y, p.z], [q.x, q.y, q.z], [q.x, -3, q.z], [p.x, -3, p.z], up, high > 1.3 ? PAVER : ROCK); if (high > 1.3) continue; }
      const under = terrain.surface(p.x - p.nx * 1.2, p.z - p.nz * 1.2) & 127, k = under === SAND || under === ROCK ? under : GRAVEL;
      for (let r = 1; r < BED.length; r++) {
        const at = (e: typeof p, o: number[], [d, y]: number[]) => [e.x + o[0] * d, (foot ?? Math.min(e.y, 0.02)) + y, e.z + o[1] * d];
        const c = [at(p, out[i], BED[r - 1]), at(q, out[j], BED[r - 1]), at(q, out[j], BED[r]), at(p, out[i], BED[r])], n3 = [p.nx * 0.17, 0.98, p.nz * 0.17];
        // Triangles must face up to be seen; in a tight bay the strips cross and would turn over.
        for (const t of [[c[0], c[1], c[2]], [c[0], c[2], c[3]]]) { const up_ = (t[1][2] - t[0][2]) * (t[2][0] - t[0][0]) - (t[1][0] - t[0][0]) * (t[2][2] - t[0][2]); b.tri(t[0], up_ > 0 ? t[1] : t[2], up_ > 0 ? t[2] : t[1], n3, k); }
      }
    }
  }
  const m = b.mesh(material);
  m.receiveShadow = true;
  return m;
}

export function buildBridges(data: MapData, terrain: Terrain, material: THREE.Material, metal: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const b = new Builder();
  const rails: number[] = [];
  for (const br of data.world.bridges) {
    const y = (x: number, z: number) => deckHeight(br, x, z, terrain.ground(x, z));
    for (const [k, m] of Object.entries(br.m)) for (let i = 0; i < m.length; i += 6) {
      const p = [0, 2, 4].map((o) => [m[i + o], y(m[i + o], m[i + o + 1]) + (k === '16' ? 0.004 : k === '12' ? 0.13 : 0), m[i + o + 1]]);
      b.tri(p[0], p[1], p[2], [0, 1, 0], Number(k));
    }
    // Upright sides for the kerbs: along sides that belong to one triangle only.
    const kerb = br.m['12'], once = new Map<string, number[] | null>();
    for (let i = 0; kerb && i < kerb.length; i += 6) for (const [p, q, r] of [[0, 2, 4], [2, 4, 0], [4, 0, 2]]) {
      const a = kerb.slice(i + p, i + p + 2), c = kerb.slice(i + q, i + q + 2), key = [a.join(), c.join()].sort().join(' '); once.set(key, once.has(key) ? null : [...a, ...c, kerb[i + r], kerb[i + r + 1]]);
    }
    for (const e of once.values()) if (e) {
      const [ax, az, cx, cz, ox, oz] = e, l = Math.hypot(cx - ax, cz - az) || 1; let nx = (cz - az) / l, nz = -(cx - ax) / l; if (nx * (ox - ax) + nz * (oz - az) > 0) { nx = -nx; nz = -nz; }
      const ya = y(ax, az), yc = y(cx, cz); b.quad([ax, ya + 0.13, az], [cx, yc + 0.13, cz], [cx, yc, cz], [ax, ya, az], [nx, 0, nz], KERB);
    }
    const depth = br.big ? 0.42 : 0.6; // big ones rest on steel girders
    const [sx, sz] = br.p[0], [ex, ez] = br.p[br.p.length - 1];
    const along = [ex - sx, ez - sz].map((v) => v / Math.hypot(ex - sx, ez - sz));
    for (let i = 0; i < br.o.length; i++) {
      const [ax, az] = br.o[i], [bx, bz] = br.o[(i + 1) % br.o.length];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) continue;
      const steps = Math.ceil(len / 3);
      const side = Math.abs(((bx - ax) * along[0] + (bz - az) * along[1]) / len) > 0.7;
      for (let s = 0; s < steps; s++) {
        const q = (t: number) => { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; return [x, y(x, z), z]; };
        const p = q(s / steps), r = q((s + 1) / steps);
        b.quad(p, r, [r[0], r[1] - depth, r[2]], [p[0], p[1] - depth, p[2]], [(bz - az) / len, 0, -(bx - ax) / len], PAVER);
        // Railings on the long sides, but not where the deck has met the ground.
        if (side && Math.max(p[1] - terrain.ground(p[0], p[2]), r[1] - terrain.ground(r[0], r[2])) > 0.4) {
          bar(rails, p, r, 1.1, 0.035); bar(rails, p, r, 0.75, 0.015); bar(rails, p, r, br.big ? 0.12 : 0.4, 0.015); post(rails, p, 1.1);
          if (br.big) for (let k = 1, n = Math.round(len / steps / 0.25); k < n; k++) stave(rails, q((s + k / n) / steps), 0.12, 1.08, 0.009);
        }
      }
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
  g.computeVertexNormals();
  const rail = new THREE.Mesh(g, metal);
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
  let run = 0;
  const xs = br.o;
  for (let i = 1; i < br.p.length - 1; i++) {
    const [ax, az] = br.p[i - 1], [x, z, y] = br.p[i], [nx, nz] = br.p[i + 1];
    run += Math.hypot(x - ax, z - az);
    if (run < (br.big ? 48 : 34) || i > br.p.length - 4) continue;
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
    out.push(...p, ...u, ...q, ...p, ...v, ...u);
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
