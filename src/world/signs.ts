// Traffic signs and street names. Nothing here is surveyed: they stand where the map's own junctions, one-way streets and painted crossings ask for them.
import { FLAG, named } from '../draw/kinds';
import * as THREE from 'three';
import type { Edge, World } from './data';
import { fences, hang } from './hung';
import { SOLID, WATER } from './surfaces';
import type { Terrain } from './terrain';

const BIG = new Set(['secondary', 'tertiary']), SMALL = new Set(['residential', 'unclassified', 'living_street']), SOFT = new Set(['cycleway', 'path', 'footway', 'pedestrian', 'track']);
const ROAD = 1, KERB = 12, PAINT = 16, RUBBER = 17;
type Icon = 'crossing' | 'yield' | 'closed' | 'shared';
const ICONS: Icon[] = ['crossing', 'yield', 'closed', 'shared'];
/** A pole and what it carries; `a` is where a plate looks. */
export interface Pole { x: number; z: number; plates: { a: number; y: number; icon?: Icon; name?: string }[] }

/** Metres to keep free either side of the middle of a tram track. */
export const TRAM_ROOM = 1.75;
/** Is somewhere within `r` metres of a line, or of the room `wide` gives each? Kept in squares of 8 m, for up to 8 m in all. */
function lineNear(lines: [number, number][][], wide?: number[]) {
  const all = new Map<string, [number, number, number, number, number][]>(), at = (x: number, z: number) => `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
  lines.forEach((p, own) => { for (let i = 1; i < p.length; i++) { const [ax, az] = p[i - 1], [bx, bz] = p[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4)); for (let k = 0; k < n; k++) { const c = [ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, ax + ((bx - ax) * (k + 1)) / n, az + ((bz - az) * (k + 1)) / n, wide?.[own] ?? 0] as [number, number, number, number, number], key = at(c[0], c[1]); all.set(key, [...(all.get(key) ?? []), c]); } } });
  return (x: number, z: number, r: number) => { for (const i of [-8, 0, 8]) for (const j of [-8, 0, 8]) for (const [ax, az, bx, bz, w] of all.get(at(x + i, z + j)) ?? []) { const ux = bx - ax, uz = bz - az, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))); if (Math.hypot(x - ax - ux * k, z - az - uz * k) < r + w) return true; } return false; };
}
/** Is somewhere within `r` metres of the middle of a tram track? */
export const railsNear = (world: World) => lineNear((world.rails ?? []).map((q) => q.p as [number, number][]));
/** Is somewhere in the room of a rider or a car on any way? The same room as `settle()` in `props.ts` and `riding_room()` in `build.py` keep. */
export function waysNear(world: World) {
  const all = world.edges.filter((e) => e.d == null && !e.t), near = lineNear(all.map((e) => e.p as [number, number][]), all.map((e) => (SOFT.has(e.k) ? Math.min(2, e.w * 0.28) + 0.55 : e.k === 'service' ? 1.7 : 2.6)));
  return (x: number, z: number, more = 0) => near(x, z, more);
}
/** Is somewhere in the way of cars that keep to their lanes, or with `bikes` of cyclists on theirs? */
export function lanesNear(world: World, bikes = false) {
  const lines: [number, number][][] = [];
  for (const e of world.edges) if (e.l && !e.x && !e.t && e.d == null && (BIG.has(e.k) || SMALL.has(e.k))) for (const way of e.o ? [1] : [1, -1]) {
    const m = e.l[(way > 0 ? 0 : 1) + (bikes ? 2 : 0)], at = e.p.reduce<number[]>((s, q, i) => [...s, i ? s[i - 1] + Math.hypot(q[0] - e.p[i - 1][0], q[1] - e.p[i - 1][1]) : 0], []), long = at[at.length - 1] || 1, line: [number, number][] = []; if (!m?.length) continue;
    for (let i = 1; i < e.p.length; i++) { const [ax, az] = e.p[i - 1], [bx, bz] = e.p[i], l = at[i] - at[i - 1] || 1, n = Math.max(1, Math.ceil(l / 2)); for (let k = 0; k <= n; k++) { const u = ((at[i - 1] + (l * k) / n) / long) * (m.length - 1), j = Math.min(m.length - 1, Math.floor(u)), o = ((m[j] + (m[Math.min(m.length - 1, j + 1)] - m[j]) * (u - j)) / 100) * way; line.push([ax + ((bx - ax) * k) / n - ((bz - az) / l) * o, az + ((bz - az) * k) / n + ((bx - ax) / l) * o]); } }
    lines.push(line);
  }
  const near = lineNear(lines); return (x: number, z: number) => near(x, z, bikes ? 0.75 : 1.2);
}

/** `taken` are masts that stand already: x, z. */
const DONE = new WeakMap<object, Pole[]>();
export const polesAs = (world: World, list: Pole[]) => void DONE.set(world, list);
export function poles(world: World, t: Terrain, taken: number[][] = []): Pole[] {
  const known = DONE.get(world); if (known) return known;
  const out: Pole[] = [], cell = (x: number, z: number) => `${Math.floor(x / 20)},${Math.floor(z / 20)}`, things = new Map<string, number[][]>();
  const put = (m: Map<string, number[][]>, k: string, v: number[]) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  const around = (m: Map<string, number[][]>, x: number, z: number) => [-20, 0, 20].flatMap((i) => [-20, 0, 20].flatMap((j) => m.get(cell(x + i, z + j)) ?? []));
  for (const [x, z, k] of world.trees) put(things, cell(x, z), [x, z, k === 'bush' ? 1.1 : 0.7]); for (const [x, z] of world.lamps) put(things, cell(x, z), [x, z, 0.7]); for (const [x, z] of world.shelters) put(things, cell(x, z), [x, z, 3.4]); for (const [x, z] of world.benches) put(things, cell(x, z), [x, z, 1.4]); for (const [x, z] of world.cars ?? []) put(things, cell(x, z), [x, z, 2.6]);
  for (const h of hang(world, t)) for (const [x, z] of h.poles) put(things, cell(x, z), [x, z, 0.8]);
  for (const [x, z] of taken) put(things, cell(x, z), [x, z, 2.2]); // or a plate hides the lamps
  const fence = fences(world), rail = railsNear(world), lane = lanesNear(world), way = waysNear(world);
  const hard = (x: number, z: number) => { const c = t.surface(x, z); return c === ROAD || c === PAINT; };
  const free = (x: number, z: number) => [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].every(([i, j]) => { const c = t.surface(x + i, z + j); return c < SOLID && c !== WATER && c !== ROAD && c !== PAINT && c !== KERB && c !== RUBBER; })
    && !fence(x, z, 0.2) && !rail(x, z, TRAM_ROOM + 0.3) && t.deck(x, z) == null && !t.bores.some((b) => b.covers(x, z)) && !lane(x, z) && !way(x, z, 0.1) && around(things, x, z).every(([u, v, r]) => Math.hypot(u - x, v - z) > r) && out.every((p) => Math.hypot(p.x - x, p.z - z) > 1.5);
  /** From the middle of a road out to its side, to the first free spot behind the kerb. */
  const beside = (x: number, z: number, nx: number, nz: number) => { let w = 1; while (w < 11 && hard(x + nx * w, z + nz * w)) w += 0.25; if (w >= 11 || w < 1.5) return null; for (let o = w + 0.55; o < w + 4; o += 0.2) if (free(x + nx * o, z + nz * o)) return [x + nx * o, z + nz * o]; return null; };
  const seen = (icon: Icon, a: number, x: number, z: number, r: number) => out.some((p) => Math.hypot(p.x - x, p.z - z) < r && p.plates.some((q) => q.icon === icon && Math.cos(q.a - a) > 0.5));
  const add = (spot: number[] | null, icon: Icon, a: number, r: number) => { if (spot && !seen(icon, a, spot[0], spot[1], r)) out.push({ x: spot[0], z: spot[1], plates: [{ a, y: 2.45, icon }] }); };

  interface Leg { e: Edge; at: (s: number) => [number, number, number, number]; len: number; start: boolean }
  const legs: Leg[][] = world.nodes.map(() => []);
  for (const e of world.edges) if (!e.t && e.d == null) for (const start of [true, false]) {
    const p = start ? e.p : [...e.p].reverse(), len = p.reduce((s, q, i) => s + (i ? Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
    legs[start ? e.a : e.b]?.push({ e, len, start, at: (s) => { for (let i = 1; ; i++) { const [ax, az] = p[i - 1], [bx, bz] = p[i], n = Math.hypot(bx - ax, bz - az) || 1e-6; if (s <= n || i === p.length - 1) return [ax + ((bx - ax) / n) * s, az + ((bz - az) / n) * s, (bx - ax) / n, (bz - az) / n]; s -= n; } } });
  }
  legs.forEach((all, node) => {
    const [x, z] = world.nodes[node], big = all.filter((l) => BIG.has(l.e.k)), small = all.filter((l) => SMALL.has(l.e.k)), cars = [...big, ...small], walk = all.filter((l) => SOFT.has(l.e.k));
    // Drivers must see it on their right, so for someone coming down a leg towards the node that is its left side going out.
    const coming = (l: Leg, s: number, icon: Icon, r: number) => { if (l.len < s || (l.e.o && l.start)) return; const [px, pz, dx, dz] = l.at(s); add(beside(px, pz, dz, -dx), icon, Math.atan2(dx, dz), r); };
    if (walk.length && cars.length === 2) {
      let paint = 0; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (t.surface(x + i, z + j) === PAINT) paint++;
      if (paint >= 7) for (const l of cars) coming(l, Math.min(2.8, l.len), 'crossing', 9);
    }
    if (big.length >= 2) for (const l of small) for (const s of [7, 9, 11]) { const n = out.length; coming(l, s, 'yield', 16); if (out.length > n) break; }
    for (const l of small) if (l.e.o && !l.start && cars.length > 1 && l.len > 20) { const [px, pz, dx, dz] = l.at(7); add(beside(px, pz, -dz, dx), 'closed', Math.atan2(-dx, -dz), 20); }
    if (cars.length) for (const l of walk) if (l.e.k === 'cycleway' && l.e.w >= 2 && l.len > 25) { const [px, pz, dx, dz] = l.at(4.5); for (let o = l.e.w / 2 + 0.45; o < l.e.w / 2 + 3.5; o += 0.3) { const q = [px - dz * o, pz + dx * o], c = t.surface(q[0], q[1]); if (c > 0 && c < 6 || !free(q[0], q[1])) continue; add(q, 'shared', Math.atan2(-dx, -dz), 130); break; } }
    // Names of two streets that meet, on one pole at a corner, each along its street.
    const named = cars.filter((l) => l.e.n && l.len > 8);
    find: for (const a of named) for (const b of named) if (a.e.n! < b.e.n! && !out.some((p) => Math.hypot(p.x - x, p.z - z) < 60 && [a, b].every((l) => p.plates.some((q) => q.name === l.e.n)))) {
      const u = a.at(8), v = b.at(8); if (Math.abs(u[2] * v[2] + u[3] * v[3]) > 0.85) continue;
      for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const dx = u[2] * i + v[2] * j, dz = u[3] * i + v[3] * j, l = Math.hypot(dx, dz) || 1; for (let r = 5; r < 17; r += 0.5) { const px = x + (dx / l) * r, pz = z + (dz / l) * r; if (hard(px, pz) || !free(px, pz)) continue; if (![1, 2, 3, 4, 5, 6].some((k) => hard(px - (dx / l) * k, pz - (dz / l) * k))) break; out.push({ x: px, z: pz, plates: [{ a: Math.atan2(-u[3], u[2]), y: 2.72, name: a.e.n }, { a: Math.atan2(-v[3], v[2]), y: 2.94, name: b.e.n }] }); break find; } }
    }
  });
  return out;
}

const ROW = 64, WIDE = 512, PIC = 320;
/** Where names and pictures lie on the sheet of a block: names in columns, pictures below. It is only as large as they need: one large enough for any block weighed 38 MB, and there are over a hundred blocks. */
export function layout(names: number, icons: number) {
  const columns = Math.max(1, Math.min(4, Math.ceil(Math.max(names / 4, (icons * PIC) / WIDE)), names)), first = Math.ceil(names / columns) * ROW;
  return { columns, first, w: Math.max(4, (names ? columns : 0) * WIDE, icons * PIC), h: Math.max(4, first + (icons ? PIC : 0)) };
}
/** All plates painted on one sheet. */
function sheet(names: string[], icons: Icon[]) {
  const { columns, first, w: across, h: down } = layout(names.length, icons.length), c = document.createElement('canvas'); c.width = across; c.height = down; const g = c.getContext('2d')!, width = new Map<string, number>();
  g.textBaseline = 'middle'; g.textAlign = 'center';
  names.forEach((n, i) => {
    const x = (i % columns) * WIDE, y = Math.floor(i / columns) * ROW; g.font = '600 40px "Helvetica Neue", Arial, sans-serif'; const w = Math.min(WIDE, Math.ceil(g.measureText(n).width) + 44); width.set(n, w);
    g.fillStyle = '#f0f1ee'; g.fillRect(x, y, w, ROW); g.fillStyle = '#17408f'; g.beginPath(); g.roundRect(x + 4, y + 4, w - 8, ROW - 8, 6); g.fill(); g.fillStyle = '#f4f5f2'; g.fillText(n, x + w / 2, y + ROW / 2 + 2, w - 24);
  });
  const at = (n: number, draw: () => void) => { const k = icons.indexOf(ICONS[n]); if (k < 0) return; g.save(); g.translate(k * PIC, first); g.scale(PIC / 100, PIC / 100); draw(); g.restore(); };
  const poly = (p: number[][], fill: string) => { g.fillStyle = fill; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); }, round = (x: number, y: number, r: number, fill: string) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const limbs = (p: number[][][], w: number, ink: string) => { g.strokeStyle = ink; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; for (const l of p) { g.beginPath(); l.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); } };
  const BLUE = '#17479e', WHITE = '#f3f4f1', RED = '#c3161c', YELLOW = '#f5c518';
  at(0, () => { // a crossing: someone walking over stripes in a white triangle
    g.fillStyle = WHITE; g.beginPath(); g.roundRect(3, 3, 94, 94, 7); g.fill(); g.fillStyle = BLUE; g.beginPath(); g.roundRect(5.5, 5.5, 89, 89, 5.5); g.fill(); poly([[50, 13], [88, 83], [12, 83]], WHITE);
    for (const [a, b] of [[24, 30], [38, 43], [51, 56], [64, 70]]) poly([[a, 79], [b, 79], [b + 1 - (50 - b) * 0.1, 73], [a + 1 - (50 - a) * 0.1, 73]], '#15171a');
    round(51, 32, 4.4, '#15171a'); limbs([[[50, 40], [48, 55]], [[48, 55], [55, 62], [57, 72]], [[48, 55], [44, 64], [37, 71]]], 5, '#15171a'); limbs([[[50, 41], [42, 47], [40, 54]], [[50, 41], [57, 48], [62, 51]]], 3.2, '#15171a'); });
  at(1, () => { const tri = (o: number, c: string) => poly([[3 + o * 1.73, 10 + o], [97 - o * 1.73, 10 + o], [50, 91.4 - o * 2]], c); g.lineJoin = 'round'; tri(0, RED); tri(8.6, YELLOW); });
  at(2, () => { round(50, 50, 47, RED); g.fillStyle = YELLOW; g.fillRect(14, 41, 72, 18); });
  at(3, () => { // walkers above, a bicycle below
    round(50, 50, 47, WHITE); round(50, 50, 44.6, BLUE); g.fillStyle = WHITE; g.fillRect(8, 49, 84, 2.2); round(44, 17, 3.4, WHITE); round(57, 24, 2.7, WHITE);
    limbs([[[44, 23], [43, 33]], [[43, 33], [48, 44]], [[43, 33], [38, 44]], [[44, 24], [50, 31]], [[44, 24], [38, 31]], [[57, 29], [57, 36]], [[57, 36], [60, 44]], [[57, 36], [54, 44]], [[57, 30], [50, 31]]], 3, WHITE);
    g.lineWidth = 2.4; for (const x of [35, 65]) { g.beginPath(); g.arc(x, 74, 10, 0, 7); g.stroke(); } limbs([[[35, 74], [43, 61], [60, 61], [50, 74], [35, 74]], [[50, 74], [42, 58]], [[38, 58], [46, 58]], [[65, 74], [58, 56], [64, 55]]], 2.4, WHITE); });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping; map.userData.again = () => sheet(names, icons).map; map.onUpdate = () => { c.width = c.height = 0; }; /* once it is on the card, the page needs no copy */ return { map, width, columns, first, across, down };
}

/** About the most light on a plate at night. */
const HELD = '0.12';
/** The plates of each map square, and the material they share. */
export function plates(list: Pole[], y: (x: number, z: number) => number, size: number) {
  const names = [...new Set(list.flatMap((p) => p.plates.flatMap((q) => (q.name ? [q.name] : []))))].sort(), icons = ICONS.filter((k) => list.some((p) => p.plates.some((q) => q.icon === k))), { map, width, columns, first, across, down } = sheet(names, icons), squares = new Map<string, { p: number[]; uv: number[]; n: number[] }>();
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.42, side: THREE.DoubleSide });
  // The backs are bare aluminium.
  const night = { value: 0 }; m.userData.night = night;
  // After dark a plate stands out, but the lamp on the helmet must not burn its colours out: what falls on it straight is held back, the more the stronger it is.
  m.onBeforeCompile = (s) => { s.uniforms.uNight = night; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    { float falls = dot(reflectedLight.directDiffuse, vec3(1.0)) / max(dot(material.diffuseColor, vec3(1.0)), 0.02), held = mix(1.0, 1.0 / (1.0 + falls / ${HELD}), uNight); reflectedLight.directDiffuse *= held; reflectedLight.directSpecular *= held * mix(1.0, 0.3, uNight); }`).replace('#include <color_fragment>', '#include <color_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb = vec3(0.36, 0.37, 0.38);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gl_FrontFacing ? 0.0 : 0.6;'); };
  m.customProgramCacheKey = () => 'sign plate'; named(m, 'sign', { flags: FLAG.sign.plate });
  for (const p of list) {
    const k = `${Math.floor(p.x / size)},${Math.floor(p.z / size)}`; let g = squares.get(k); if (!g) squares.set(k, (g = { p: [], uv: [], n: [] })); const g0 = y(p.x, p.z);
    for (const q of p.plates) for (const flip of q.name ? [0, Math.PI] : [0]) {
      const a = q.a + flip, s = Math.sin(a), c = Math.cos(a), i = q.name ? names.indexOf(q.name) : icons.indexOf(q.icon!), w = q.name ? width.get(q.name)! : 0;
      const [half, tall] = q.name ? [(w / ROW) * 0.095, 0.095] : [0.31, 0.31], u0 = q.name ? (i % columns) * WIDE : i * PIC, v0 = q.name ? Math.floor(i / columns) * ROW : first, u1 = u0 + (q.name ? w : PIC), v1 = v0 + (q.name ? ROW : PIC), off = q.name ? 0.034 : 0.04;
      // Seen from the front, left is towards +x turned by the angle.
      const at = (e: number, h: number) => [p.x + c * e * half + s * off, g0 + q.y + h * tall, p.z - s * e * half + c * off], quad = [[-1, -1, u0, v1], [1, -1, u1, v1], [1, 1, u1, v0], [-1, -1, u0, v1], [1, 1, u1, v0], [-1, 1, u0, v0]];
      for (const [e, h, u, v] of quad) { g.p.push(...at(e, h)); g.uv.push(u / across, 1 - v / down); g.n.push(s, 0, c); }
    }
  }
  return { material: m, squares: [...squares].map(([k, g]) => { const [i, j] = k.split(',').map(Number), o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2)); return { x: (i + 0.5) * size, z: (j + 0.5) * size, geometry: o }; }) };
}
