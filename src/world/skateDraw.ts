// Draws the skate places of `skate.ts`: smooth transitions cut exactly along their lips, pipes on them, ledges with steel edges and round rails. Curves are never built of blocks: those read as stairs.
import { LAYER, named } from '../draw/kinds';
import * as THREE from 'three';
import { pooled } from './pool';
import type { Scene } from '../areas/area';
import type { World } from './data';
import type { Cover } from './groundMap';
import { matParts, ribbon } from './mats';
import { finish, type Parts } from './parts';
import { CHROME, dress, join, NOISE_GLSL, painted, propMaterial, rod, soft, type Stuff, ZINC } from './propKit';
import { heightOf, inside, placeOn, reach, type Park, type Spot } from './skate';
import { SURFACES } from './surfaces';
import type { Terrain } from './terrain';

type P3 = [number, number, number];
const FINE = 0.2, STEEL = painted('#7d8386', 0.35), LIP: Stuff = ['#8d9395', 0.4, 0.8, 0], POURED: Stuff = ['#a7a9a8', 0.85, 0, 0];
/** Metres from the edge of a ring, above 0 inside. */
const depth = (r: Spot[], x: number, z: number) => reach([...r, r[0]], x, z)[0] * (inside(r, x, z) ? 1 : -1);
/** A corner while the squares are cut: place, metres inside the outline, metres inside the lower ground. */
type V = [x: number, z: number, out: number, low: number];

/** The top as triangles, cut along the outline and the lips, and the upright faces round the outside. */
export const parkShape = (p: Park, ground: (x: number, z: number) => number) => finish(parkParts(p, ground));
export function* parkParts(p: Park, ground: (x: number, z: number) => number): Parts<{ pos: number[]; nor: number[]; col: number[] }> {
  const parts = [0, 1].map(() => ({ pos: [] as number[], idx: [] as number[], at: new Map<string, number>() }));
  const cut = (t: V[], f: (v: V) => number, keep: 1 | -1): V[] => { const out: V[] = []; t.forEach((a, i) => { const b = t[(i + 1) % t.length], s = f(a) * keep, e = f(b) * keep; if (s >= 0) out.push(a); if (s >= 0 !== e >= 0) { const k = s / (s - e); out.push(a.map((v, q) => v + (b[q] - v) * k) as V); } }); return out; };
  const add = (t: Spot[], low: boolean) => {
    const part = parts[low ? 0 : 1], id = t.map(([x, z]) => { const k = `${Math.round(x * 2000)},${Math.round(z * 2000)}`; let i = part.at.get(k); if (i == null) { i = part.pos.length / 3; part.at.set(k, i); part.pos.push(x, heightOf(p, x, z, low), z); } return i; });
    for (let i = 2; i < id.length; i++) if (id[0] !== id[i] && id[i] !== id[i - 1] && id[0] !== id[i - 1]) part.idx.push(id[0], id[i], id[i - 1]);
  };
  if (p.flat) for (const f of THREE.ShapeUtils.triangulateShape(p.o.map(([x, z]) => new THREE.Vector2(x, z)), [])) add(f.map((i) => p.o[i]), true);
  else {
    const xs = p.o.map((q) => q[0]), zs = p.o.map((q) => q[1]), x0 = Math.min(...xs) - 0.01, z0 = Math.min(...zs) - 0.01, nx = Math.ceil((Math.max(...xs) - x0) / FINE + 0.01), nz = Math.ceil((Math.max(...zs) - z0) / FINE + 0.01);
    const grid: V[] = []; for (let j = 0; j <= nz; j++) { if (!(j & 3)) yield; for (let i = 0; i <= nx; i++) { const x = x0 + i * FINE, z = z0 + j * FINE; grid.push([x, z, depth(p.o, x, z), Math.max(...p.low.map((r) => depth(r, x, z)))]); } }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      if (!i && !(j & 3)) yield;
      const k = j * (nx + 1) + i, [a, b, c, d] = [grid[k], grid[k + 1], grid[k + nx + 2], grid[k + nx + 1]];
      for (const t of [[a, b, c], [a, c, d]]) { const q = cut(t, (v) => v[2], 1); if (q.length < 3) continue; for (const s of [1, -1] as const) { let l = [cut(q, (v) => v[3], s)];
        // Paint ends in a clean line as well.
        for (const { o } of p.paint ?? []) l = l.flatMap((r) => { const d = r.map(([x, z]): V => [x, z, depth(o, x, z), 0]); return Math.max(...d.map((v) => v[2])) > 0 && Math.min(...d.map((v) => v[2])) < 0 ? [cut(d, (v) => v[2], 1), cut(d, (v) => v[2], -1)] : [r]; });
        for (const r of l) if (r.length > 2) add(r.map(([x, z]): Spot => [x, z]), s > 0);
      } }
    }
  }
  const pos: number[] = [], nor: number[] = [], col: number[] = [], base = new THREE.Color(p.of === 'wood' ? '#a98a63' : '#b9b7ae'), side = base.clone().multiplyScalar(p.of === 'wood' ? 0.55 : 0.86), paints = (p.paint ?? []).map((q) => ({ o: q.o, c: new THREE.Color(q.c) }));
  for (const part of parts) {
    if (!part.idx.length) continue; yield; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(part.pos, 3)); g.setIndex(part.idx); g.computeVertexNormals(); const n = g.attributes.normal;
    for (let t = 0; t < part.idx.length; t += 3) {
      if (t % 6000 === 0) yield;
      const tri = part.idx.slice(t, t + 3), mx = tri.reduce((s, i) => s + part.pos[i * 3], 0) / 3, mz = tri.reduce((s, i) => s + part.pos[i * 3 + 2], 0) / 3, c = paints.find((q) => inside(q.o, mx, mz))?.c ?? base, [p0, p1, p2] = tri.map((i) => [part.pos[i * 3], part.pos[i * 3 + 2]]);
      // Both sides are drawn, but the card takes the way the corners go round for the front: against the normal, light would come from below.
      if ((p1[1] - p0[1]) * (p2[0] - p0[0]) < (p1[0] - p0[0]) * (p2[1] - p0[1])) tri.reverse();
      for (const i of tri) { pos.push(part.pos[i * 3], part.pos[i * 3 + 1], part.pos[i * 3 + 2]); const s = n.getY(i) < 0 ? -1 : 1; nor.push(n.getX(i) * s, n.getY(i) * s, n.getZ(i) * s); col.push(c.r, c.g, c.b); }
    }
  }
  // Round the outside down into the ground, facing out.
  const turn = Math.sign(p.o.reduce((s, [x, z], i) => { const [u, v] = p.o[(i + 1) % p.o.length]; return s + x * v - u * z; }, 0)), top = (x: number, z: number) => heightOf(p, x, z, !!p.flat || p.low.some((r) => inside(r, x, z)));
  p.o.forEach(([ax, az], i) => {
    const [bx, bz] = p.o[(i + 1) % p.o.length], l = Math.hypot(bx - ax, bz - az), n = p.flat ? 1 : Math.max(1, Math.ceil(l / FINE)), ox = ((bz - az) / l) * turn, oz = (-(bx - ax) / l) * turn;
    for (let k = 0; k < n; k++) {
      const [a, b] = [k / n, (k + 1) / n].map((t) => { const x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = top(x - ox * 0.02, z - oz * 0.02); return { x, z, y, f: Math.min(y, ground(x + ox * 0.3, z + oz * 0.3)) - 0.45 }; });
      const [c, d] = turn > 0 ? [b, a] : [a, b]; for (const v of [[c.x, c.f, c.z], [d.x, d.f, d.z], [d.x, d.y, d.z], [c.x, c.f, c.z], [d.x, d.y, d.z], [c.x, c.y, c.z]]) { pos.push(...v); nor.push(ox, 0, oz); col.push(side.r, side.g, side.b); }
    }
  });
  return { pos, nor, col };
}

/** Poured concrete or plywood: clouds of shade, pores, dark streaks where wheels roll, joints between the pours. */
function surface(of: 'concrete' | 'wood') {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: of === 'wood' ? 0.7 : 0.8, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSlab, vUpright;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSlab = position; vUpright = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSlab, vUpright;\n${NOISE_GLSL}`).replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 p = vSlab; float px = length(fwidth(p)), close = smoothstep(0.02, 0.003, px), mid = smoothstep(0.12, 0.02, px), up = normalize(vUpright).y; vec3 c = diffuseColor.rgb;
        ${of === 'wood' ? 'float grain = mix(0.5, cloud(vec3(p.x * 60.0, p.y * 8.0, p.z * 9.0)), close), wide = cloud(p * 1.4); c *= 0.74 + 0.30 * wide + 0.22 * (grain - 0.5) + 0.10 * cloud(p * 9.0);'
    : `float wide = cloud(p * 0.55), some = cloud(p * 3.1), fine = mix(0.5, cloud(p * 34.0), mid), pore = close * smoothstep(0.80, 0.90, cloud(p * 120.0)); c *= 0.80 + 0.20 * wide + 0.12 * some + 0.10 * (fine - 0.5) - 0.18 * pore;
        vec2 j = abs(fract(p.xz * mat2(0.9239, 0.3827, -0.3827, 0.9239) / 4.5) - 0.5) * 4.5; if (up > 0.985) c *= 1.0 - 0.32 * smoothstep(2.240 - px, 2.246, max(j.x, j.y)) * smoothstep(0.05, 0.01, px);`}
        c *= 1.0 - 0.16 * smoothstep(0.99, 0.80, up) * (0.4 + 0.6 * cloud(vec3(p.x * 5.0, p.y * 1.2, p.z * 5.0))); // rolled and rubbed
        diffuseColor.rgb = c; }`);
  };
  m.customProgramCacheKey = () => `skate ${of}`; return named(m, 'platform', { layer: LAYER.platform[of] });
}
const shape = (pos: number[], nor: number[] | null, col: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); else g.computeVertexNormals(); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g; };

/** Pipes on the lips, ledges, rails, guards and drains, relative to `at`. */
function fittings(p: Pick<Park, 'ledges'> & Partial<Park>, at: Spot, foot: (x: number, z: number) => number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [], P = (x: number, y: number, z: number): P3 => [x - at[0], y, z - at[1]];
  const ball = (q: P3, r: number, s: Stuff) => out.push(dress(new THREE.SphereGeometry(r, 10, 8).translate(...q), s)), pipe = (a: P3, b: P3, r: number, s: Stuff, sides = 8) => { out.push(rod([a, b], r, s, sides)); ball(b, r, s); };
  /** A straight bar between two points. */
  const bar = (a: P3, b: P3, w: number, h: number, s: Stuff) => { const l = Math.hypot(b[0] - a[0], b[2] - a[2]); out.push(soft(w, h, Math.hypot(l, b[1] - a[1]) + 0.002, 0, 0, 0, s, 0.008).rotateX(-Math.atan2(b[1] - a[1], l)).rotateY(Math.atan2(b[0] - a[0], b[2] - a[2])).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)); };
  for (const r of p.rims ?? []) {
    const y = ([x, z]: Spot) => (r.y ?? p.deck!(x, z)) + 0.004, keep = r.p.filter(([x, z]) => depth(p.o!, x, z) > -0.03);
    for (let i = 1; i < keep.length; i++) {
      const [a, b] = [keep[i - 1], keep[i]]; if (!r.bank) pipe(P(a[0], y(a), a[1]), P(b[0], y(b), b[1]), 0.028, LIP);
      // A lip higher than its deck is the front of a wall that stands on it.
      if (r.y == null) continue; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, m: Spot = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let ox = (b[1] - a[1]) / l, oz = -(b[0] - a[0]) / l; if (p.low!.some((q) => inside(q, m[0] + ox * 0.1, m[1] + oz * 0.1))) { ox = -ox; oz = -oz; }
      const x = m[0] + ox * 0.11, z = m[1] + oz * 0.11, y0 = Math.min(p.deck!(x, z), foot(x, z)) - 0.2; out.push(soft(0.22, r.y - y0, l + 0.05, 0, 0, 0, POURED, 0.006).rotateY(Math.atan2(b[0] - a[0], b[1] - a[1])).translate(...P(x, (r.y + y0) / 2 - 0.004, z)));
    }
  }
  for (const { p: top, w } of p.ledges ?? []) for (let i = 1; i < top.length; i++) {
    const [ax, az, ay] = top[i - 1], [bx, bz, by] = top[i], l = Math.hypot(bx - ax, bz - az), nx = (bz - az) / l, nz = -(bx - ax) / l, pos: number[] = [], low = Math.min(foot(ax, az), foot(bx, bz), foot((ax + bx) / 2, (az + bz) / 2)) - 0.15, q = (x: number, z: number, y: number, s: number) => P(x + (nx * w * s) / 2, y, z + (nz * w * s) / 2);
    const face = (...c: P3[]) => { for (const k of [0, 1, 2, 0, 2, 3]) pos.push(...c[k]); };
    face(q(ax, az, ay, 1), q(ax, az, ay, -1), q(bx, bz, by, -1), q(bx, bz, by, 1));
    face(q(ax, az, low, 1), q(ax, az, ay, 1), q(bx, bz, by, 1), q(bx, bz, low, 1)); face(q(bx, bz, low, -1), q(bx, bz, by, -1), q(ax, az, ay, -1), q(ax, az, low, -1));
    if (i === 1) face(q(ax, az, low, -1), q(ax, az, ay, -1), q(ax, az, ay, 1), q(ax, az, low, 1)); if (i === top.length - 1) face(q(bx, bz, low, 1), q(bx, bz, by, 1), q(bx, bz, by, -1), q(bx, bz, low, -1));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); out.push(dress(g, POURED));
    for (const s of [1, -1]) { const o = (w / 2 - 0.022) * s; bar(P(ax + nx * o, ay - 0.02, az + nz * o), P(bx + nx * o, by - 0.02, bz + nz * o), 0.05, 0.05, STEEL); }
  }
  for (const { p: top } of p.rails ?? []) {
    const R = 0.026; ball(P(top[0][0], top[0][2], top[0][1]), R, ZINC);
    top.forEach(([x, z, y], i) => { if (i) { const [u, w, v] = top[i - 1]; pipe(P(u, v, w), P(x, y, z), R, ZINC, 12); } out.push(rod([P(x, y, z), P(x, foot(x, z) - 0.05, z)], R, ZINC, 10), soft(0.14, 0.012, 0.14, ...P(x, foot(x, z) + 0.006, z), ZINC, 0.003)); });
  }
  for (const line of p.guard ?? []) for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], y0 = p.deck!(...a), n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.4)); for (const h of [0.55, 1.05]) out.push(rod([P(a[0], y0 + h, a[1]), P(b[0], y0 + h, b[1])], 0.021, ZINC, 8)); for (let k = 0; k <= n; k++) { const x = a[0] + ((b[0] - a[0]) * k) / n, z = a[1] + ((b[1] - a[1]) * k) / n; out.push(rod([P(x, y0 - 0.1, z), P(x, y0 + 1.05, z)], 0.021, ZINC, 8)); }
  }
  for (const [x, z] of p.drains ?? []) for (const [r, s] of [[0.2, CHROME], [0.13, ['#26292a', 0.8, 0.2, 0]]] as [number, Stuff][]) out.push(dress(new THREE.CylinderGeometry(r, r, 0.012, 20).translate(...P(x, foot(x, z) + 0.013 - r * 0.03, z)), s));
  return out;
}

/** Outlines for the ground map, as nothing grows under slabs. Grass beside them comes from the map (`GROUND` in the area's Python module). */
export function parkCovers(t: Terrain): Cover[] {
  return t.parks.map(({ park: { o } }) => ({ k: SURFACES.indexOf('paver'), p: THREE.ShapeUtils.triangulateShape(o.map((p) => new THREE.Vector2(...p)), []).flatMap((f) => f.flatMap((i) => o[i])) }));
}

/** Every skate place of the area, and the slabs of whatever else is a `Park`, such as padel courts. */
export function* skatePlaces(world: World, t: Terrain): Parts<Scene | null> {
  const yards = (world.yards ?? []).filter((y) => y.k === 'skateboard'); if (t.parks.every((p) => p.park.own) && !yards.length) return null;
  const group = new THREE.Group(), slab: Partial<Record<Park['of'], THREE.Material>> = {}, iron = propMaterial(false), far: { x: number; z: number; o: THREE.Object3D }[] = [], g = (x: number, z: number) => t.ground(x, z);
  const small = (parts: THREE.BufferGeometry[], at: Spot) => { if (!parts.length) return; const m = new THREE.Mesh(join(parts), iron); m.position.set(at[0], 0, at[1]); m.castShadow = m.receiveShadow = true; group.add(m); far.push({ x: at[0], z: at[1], o: m }); };
  const lay = (geometry: THREE.BufferGeometry, of: Park['of'], casts: boolean) => { const m = new THREE.Mesh(geometry, (slab[of] ??= pooled(`skate ${of}`, () => surface(of)))); m.castShadow = casts; m.receiveShadow = true; group.add(m); };
  for (const q of t.parks) if (!q.park.own) {
    const s = yield* parkParts(q.park, (x, z) => t.side(x, z, 0)), at: Spot = [(q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2]; lay(shape(s.pos, s.nor, s.col), q.park.of, true); yield; small(fittings(q.park, at, g), at);
  }
  for (const y of yards) {
    const s = placeOn(world, y); if (!s || s.park) continue; yield;
    if (s.ledges) small(fittings({ ledges: s.ledges.map((l) => ({ w: l.w, p: l.p.map(([x, z, h]): P3 => [x, z, g(x, z) + h]) })) }, s.at, g), s.at);
    if (!s.paint) continue;
    const coat = (pos: number[], colour: string) => { const c = new THREE.Color(colour); lay(shape(pos, null, pos.map((_, i) => [c.r, c.g, c.b][i % 3])), 'concrete', false); };
    coat(yield* matParts(s.paint.o, g, 0.012), s.paint.c); if (s.paint.rings) coat(s.paint.rings.flatMap((r) => { const l = curved(r); return ribbon([...l, l[0]], 0.11, (x, z) => g(x, z) + 0.022); }), s.paint.line ?? '#d8d8d2');
  }
  return { group, update(x, z) { for (const f of far) f.o.visible = Math.hypot(f.x - x, f.z - z) < 260; } };
}
/** A closed line through its points without corners. */
const curved = (r: Spot[]): Spot[] => new THREE.CatmullRomCurve3(r.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal').getPoints(r.length * 5).slice(0, -1).map((v): Spot => [v.x, v.z]);
