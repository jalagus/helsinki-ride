// Draws the grounds of pitches.ts: lanes of miniature golf in frames of steel pipe, mats, lines, rings of concrete and timber edging. Nothing here is higher than a kerb, so it stops nobody.
import * as THREE from 'three';
import type { Scene } from '../areas/area';
import type { World } from './data';
import type { Cover } from './groundMap';
import { DRAWN, geometry, LAID, looseMaterial, matParts, ribbon, turfMaterial, whiteLines } from './mats';
import { outline, pitchesOf } from './pitches';
import { disc, dress, join, painted, plastic, propMaterial, rod, soft, type Stuff, wood, ZINC } from './propKit';
import type { Parts } from './parts';
import type { P2 } from './shapes';
import type { Terrain } from './terrain';

const FELT: Stuff = ['#3a7565', 0.95, 0, 0], PIPE = painted('#b9bdb6', 0.5), BED: Stuff = ['#8f8d86', 0.9, 0, 0], CONCRETE: Stuff = ['#b3afa5', 0.9, 0, 0], HOLE = plastic('#15181a', 0.9), WHITE = plastic('#e4e3dc', 0.5);
const triangles = (o: P2[]) => THREE.ShapeUtils.triangulateShape(o.map(([x, z]) => new THREE.Vector2(x, z)), []).map((t) => t.map((i) => o[i]));
const round = (x: number, z: number, r: number, n = 24): P2[] => Array.from({ length: n }, (_, i) => [x + r * Math.cos((i / n) * Math.PI * 2), z + r * Math.sin((i / n) * Math.PI * 2)]);

/** Nothing grows on or through any of it. */
export function pitchCovers(world: World): Cover[] {
  const { lanes = [], mats = [], rings = [] } = pitchesOf(world);
  return [...lanes.map(outline), ...mats.map((m) => m.o), ...rings.map(([x, z]) => round(x, z, 1.1))].map((o) => ({ p: triangles(o).flat(2) }));
}

export function* pitches(world: World, t: Terrain): Parts<Scene | null> {
  const { lanes = [], mats = [], lines = [], rings = [], edging = [] } = pitchesOf(world), group = new THREE.Group(), near = new THREE.Group(), y = (x: number, z: number) => t.ground(x, z), parts: THREE.BufferGeometry[] = [], at: P2[] = [];
  const flat = (pos: number[], s: Stuff) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return dress(g, s); };
  for (const lane of lanes) {
    yield;
    const o = outline(lane), box = (i: 0 | 1) => [Math.min(...o.map((p) => p[i])), Math.max(...o.map((p) => p[i]))], [x0, x1] = box(0), [z0, z1] = box(1), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; at.push([mx, mz]);
    // A lane is stiff: it lies in one plane, that of the ground beneath, just clear of it everywhere.
    const rim = o.flatMap((a, i) => { const b = o[(i + 1) % o.length]; return [0, 0.25, 0.5, 0.75].map((f): P2 => [a[0] + (b[0] - a[0]) * f - mx, a[1] + (b[1] - a[1]) * f - mz]); }), sum = (f: (u: number, v: number, h: number) => number) => rim.reduce((q, [u, v]) => q + f(u, v, y(mx + u, mz + v)), 0) / rim.length;
    const mu = sum((u) => u), mv = sum((_, v) => v), mh = sum((_, __, h) => h), uu = sum((u) => (u - mu) ** 2), vv = sum((_, v) => (v - mv) ** 2), uv = sum((u, v) => (u - mu) * (v - mv)), uh = sum((u, _, h) => (u - mu) * (h - mh)), vh = sum((_, v, h) => (v - mv) * (h - mh)), det = uu * vv - uv * uv;
    const sx = det > 0.01 ? (uh * vv - vh * uv) / det : 0, sz = det > 0.01 ? (vh * uu - uh * uv) / det : 0, tilt = (x: number, z: number) => sx * (x - mx) + sz * (z - mz), up = Math.max(...rim.map(([u, v]) => y(mx + u, mz + v) - sx * u - sz * v));
    const top = (x: number, z: number) => up + 0.02 + tilt(x, z), pos: number[] = [], side: number[] = [];
    for (const tri of triangles(o)) { const [a, b, c] = tri, turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); for (const [x, z] of turn > 0 ? [a, c, b] : tri) pos.push(x, top(x, z), z); }
    o.forEach((a, i) => {
      const b = o[(i + 1) % o.length], p = [a[0], top(...a) - 0.004, a[1]], q = [b[0], top(...b) - 0.004, b[1]], u = [b[0], q[1] - 0.5, b[1]], v = [a[0], p[1] - 0.5, a[1]]; side.push(...p, ...q, ...u, ...p, ...u, ...v);
      parts.push(rod([[p[0], p[1] + 0.035, p[2]], [q[0], q[1] + 0.035, q[2]]], 0.026, PIPE, 8), disc(0.026, 0.05, p[0], p[1] + 0.035, p[2], 'y', PIPE, 8));
    });
    parts.push(flat(pos, FELT), flat(side, BED));
    if (Array.isArray(lane)) continue;
    const m = lane.from, s = m[0], e = m[m.length - 1], q = m[m.length - 2], r = m[1], unit = (a: P2, b: P2): P2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, d = unit(q, e), f = unit(s, r), back = lane.round ? 0 : 0.35, hx = e[0] - d[0] * back, hz = e[1] - d[1] * back;
    parts.push(disc(0.055, 0.004, hx, top(hx, hz) + 0.003, hz, 'y', HOLE, 16));
    const bx = s[0] + f[0] * 0.55, bz = s[1] + f[1] * 0.55; parts.push(disc(0.16, 0.003, bx, top(bx, bz) + 0.002, bz, 'y', WHITE, 20)); // the mark one plays from
    if (lane.with === 'cone') { const x = e[0] - d[0] * 1.3, z = e[1] - d[1] * 1.3; parts.push(dress(new THREE.CylinderGeometry(0.05, 0.36, 0.24, 20).translate(x, top(x, z) + 0.12, z), WHITE)); }
    if (lane.with === 'loop') { const x = (s[0] + e[0]) / 2, z = (s[1] + e[1]) / 2; parts.push(rod(Array.from({ length: 15 }, (_, k) => { const a = (k / 14) * Math.PI * 1.9 - Math.PI / 2, c = Math.cos(a) * 0.36, w = (k / 14 - 0.5) * 0.24; return [x + d[0] * c - d[1] * w, top(x, z) + 0.4 + Math.sin(a) * 0.36, z + d[1] * c + d[0] * w]; }), 0.045, WHITE, 10)); }
  }
  yield; for (const [x, z, a] of rings) { // 2.135 m across, in a rim of steel, with the board that stops the foot
    const h = y(x, z), n = (r: number, k: number): P2 => [x + Math.sin(a + k) * r, z + Math.cos(a + k) * r]; at.push([x, z]);
    parts.push(disc(1.0675, 0.3, x, h - 0.12, z, 'y', CONCRETE, 40), rod(Array.from({ length: 41 }, (_, i) => { const [u, v] = n(1.075, (i / 40) * Math.PI * 2); return [u, h + 0.034, v]; }), 0.008, ZINC, 6));
    for (let k = -3; k <= 3; k++) { const [u, v] = n(1.14, k * 0.085); parts.push(soft(0.102, 0.1, 0.114, 0, 0, 0, WHITE, 0.01).rotateY(a + k * 0.085).translate(u, h + 0.08, v)); }
  }
  for (const line of edging) { yield; for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 2.4)), on = (s: number): P2 => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]; at.push(a);
    for (let k = 0; k < n; k++) { const p = on(k / n), q = on((k + 1) / n), h = Math.max(y(...p), y(...q)); parts.push(soft(0.1, 0.22, l / n - 0.008, 0, 0, 0, wood('#6f6353', 3), 0.012).rotateY(Math.atan2(b[0] - a[0], b[1] - a[1])).translate((p[0] + q[0]) / 2, h + 0.02, (p[1] + q[1]) / 2)); }
  } }
  yield; if (parts.length) { const mesh = new THREE.Mesh(join(parts), propMaterial(true)); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.small = true; near.add(mesh); }
  const none = { at: [], h: 1 }, lay = (pos: number[], m: THREE.Material) => { const o = new THREE.Mesh(geometry(pos, y), m); o.receiveShadow = true; group.add(o); };
  for (const m of mats) lay(yield* matParts(m.o, y), m.loose ? looseMaterial(m.c) : turfMaterial(m.c, none, true));
  if (lines.length) lay(lines.flatMap((l) => ribbon(l, 0.08, (x, z) => y(x, z) + LAID + DRAWN)), whiteLines(none));
  if (!near.children.length && !group.children.length) return null;
  group.add(near); return { group, small: true, update(x, z) { near.visible = at.some(([u, v]) => Math.hypot(u - x, v - z) < 220); } };
}
