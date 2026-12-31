// Draws padel courts: turf and lines, frames of steel, walls of glass, wire above and along the middle, a net and two lamps each.
import { FLAG, named } from '../draw/kinds';
import * as THREE from 'three';
import { pooled } from './pool';
import type { Scene } from '../areas/area';
import type { World } from './data';
import { DRAWN, LAID, matParts, ribbon, turfMaterial, whiteLines } from './mats';
import type { Parts } from './parts';
import { courtsOf, LAMPS, LONG, onCourt, OPEN, TALL, WIDE } from './padel';
import { DARK, join, plastic, propMaterial, rod, soft, type Stuff, wood, ZINC } from './propKit';
import type { Spot } from './skate';
import type { Terrain } from './terrain';
import { THIN, wireMaterial } from './thin';

/** Welded wire in squares of 5 cm. */
const CAGE = { apart: [0.05, 0.05], thick: [0.0032, 0.0032] };
const STEEL: Stuff = plastic('#22282c', 0.45), NET: Stuff = ['#dfe0da', 0.8, 0, 7], SERVICE = 6.95, T = 0.07;
/** Along each long side from the end wall: from, to, height of the glass and of everything. */
const SIDE: [number, number, number, number][] = [[10, 8, 3, 4], [8, 6, 2, 3], [6, 4, 0, 3], [4, 2, 0, 3], [2, OPEN, 0, 3]];
type Pane = [u0: number, v0: number, u1: number, v1: number, y0: number, y1: number];

/** Glass and wire of a court as upright rectangles. */
function panes(): { glass: Pane[]; wire: Pane[] } {
  const glass: Pane[] = [], wire: Pane[] = [];
  for (const s of [-1, 1]) {
    for (let k = 0; k < 5; k++) { const u = -WIDE + k * 2; glass.push([u + 0.05, s * LONG, u + 1.95, s * LONG, 0.04, 2.98]); wire.push([u, s * LONG, u + 2, s * LONG, 3.03, 4]); }
    for (const e of [-1, 1]) {
      for (const [a, b, g, h] of SIDE) { if (g) glass.push([e * WIDE, s * (a - 0.05), e * WIDE, s * (b + 0.05), 0.04, g - 0.02]); wire.push([e * WIDE, s * a, e * WIDE, s * b, g ? g + 0.03 : 0.05, h]); }
      wire.push([e * WIDE, s * OPEN, e * WIDE, 0, 2.2, 3]); // above the way in
    }
  }
  return { glass, wire };
}

/** Steel, net tape and lamp arms; +z along the court. */
function frame(): THREE.BufferGeometry {
  const out: THREE.BufferGeometry[] = [], post = (u: number, v: number, h: number) => out.push(soft(T, h + 0.02, T, u, h / 2, v, STEEL, 0.006), soft(0.2, 0.014, 0.2, u, 0.007, v, STEEL, 0.004)), across = (v: number, y: number) => out.push(soft(2 * WIDE + T, 0.05, 0.05, 0, y, v, STEEL, 0.006)), along = (u: number, a: number, b: number, y: number) => out.push(soft(0.05, 0.05, Math.abs(b - a) + 0.02, u, y, (a + b) / 2, STEEL, 0.006));
  for (const s of [-1, 1]) {
    for (let k = 0; k < 6; k++) post(-WIDE + k * 2, s * LONG, 4); for (const y of [0.03, 3, 3.98]) across(s * LONG, y);
    for (const e of [-1, 1]) {
      for (const [a, b, g, h] of SIDE) { post(e * WIDE, s * b, h === 4 ? 4 : 3); for (const y of [0.03, ...(g ? [g] : [1.5]), h - 0.02]) along(e * WIDE, s * a, s * b, y); }
      along(e * WIDE, 0, s * OPEN, 2.2); along(e * WIDE, 0, s * OPEN, 2.98);
    }
  }
  for (const e of [-1, 1]) out.push(soft(0.09, 1.05, 0.09, e * (WIDE - 0.02), 0.52, 0, STEEL, 0.008));
  out.push(rod([[-WIDE, 0.92, 0], [0, 0.88, 0], [WIDE, 0.92, 0]], 0.012, NET, 6), ...[-1, 1].map((e) => soft(WIDE, 0.055, 0.02, (e * WIDE) / 2, 0, 0, NET, 0.004).rotateZ(0.008 * e).translate(0, 0.875, 0)), soft(0.05, 0.86, 0.016, 0, 0.43, 0, NET, 0.004));
  for (const [u, v, a] of LAMPS) {
    out.push(soft(0.1, TALL, 0.1, u, TALL / 2, v, STEEL, 0.008), soft(0.05, 0.05, 0.95, u + Math.sin(a) * 0.05, TALL - 0.06, v, STEEL, 0.006));
    for (const e of [-0.28, 0.28]) out.push(soft(0.36, 0.05, 0.4, 0, 0, 0, DARK, 0.01).rotateZ(-Math.sin(a) * 0.32).translate(u + Math.sin(a) * 0.24, TALL + 0.03, v + e));
  }
  return join(out);
}
/** The shining side of the lamps. */
const lights = () => join(LAMPS.flatMap(([u, v, a]) => [-0.28, 0.28].map((e) => soft(0.3, 0.012, 0.34, 0, -0.032, 0, plastic('#f2f1ea', 0.3), 0.002).rotateZ(-Math.sin(a) * 0.32).translate(u + Math.sin(a) * 0.24, TALL + 0.03, v + e))));
const bench = () => join([...[-0.13, 0, 0.13].map((x) => soft(0.115, 0.035, 1.5, x, 0.45, 0, wood('#a58a63', 3), 0.006)), ...[-0.55, 0.55].flatMap((z) => [soft(0.36, 0.05, 0.05, 0, 0.41, z, ZINC, 0.004), ...[-0.15, 0.15].map((x) => soft(0.05, 0.42, 0.05, x, 0.2, z, ZINC, 0.004))])]);

/** All that belongs to a shared material is done where it is made: a second block that set its shader again would take the light out of it. */
const lampFaces = () => pooled('padel lamp', () => { const lit = new THREE.MeshStandardMaterial({ color: '#d8d7cf', roughness: 0.4 }); lit.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.95, 0.86) * 9.0 * uLampOn;'); }; lit.customProgramCacheKey = () => 'padel lamp'; return named(lit, 'plain', { flags: FLAG.plain.night, own: [9, 0.95 * 9, 0.86 * 9] }); });

export function* padelCourts(world: World, t: Terrain): Parts<Scene | null> {
  const { courts, mats = [], benches = [] } = courtsOf(world); if (!courts.length) return null;
  const group = new THREE.Group(), near = new THREE.Group(), y = (x: number, z: number) => t.ground(x, z), floods = { at: courts.flatMap((c) => LAMPS.map(([u, v]) => onCourt(c, u * 0.9, v))), h: TALL, power: 17 };
  const { glass, wire } = panes(), clear: number[] = [], mesh: number[] = [], uv: number[] = [], white: number[] = [], turf = new Map<string, number[]>();
  const spread = (out: number[], more: number[]) => { for (const v of more) out.push(v); }, put = (out: number[], c: (typeof courts)[number], [u0, v0, u1, v1, a, b]: Pane, base: number, own?: number[]) => { const p = onCourt(c, u0, v0), q = onCourt(c, u1, v1), l = Math.hypot(q[0] - p[0], q[1] - p[1]); for (const [r, h, s] of [[p, a, 0], [q, a, l], [q, b, l], [p, a, 0], [q, b, l], [p, b, 0]] as [Spot, number, number][]) { out.push(r[0], base + h, r[1]); own?.push(s, h); } };
  const body = propMaterial(), steel = new THREE.InstancedMesh(frame(), body, courts.length), lit = lampFaces(), lamps = new THREE.InstancedMesh(lights(), lit, courts.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  for (const [i, c] of courts.entries()) {
    const base = y(c.x, c.z), at = (u: number, v: number) => onCourt(c, u, v), l = turf.get(c.c) ?? []; turf.set(c.c, l);
    m.compose(new THREE.Vector3(c.x, base, c.z), q.setFromAxisAngle(up, c.a), one); steel.setMatrixAt(i, m); lamps.setMatrixAt(i, m);
    spread(l, yield* matParts([at(-WIDE, -LONG), at(WIDE, -LONG), at(WIDE, LONG), at(-WIDE, LONG)], y));
    for (const line of [[at(-WIDE, -SERVICE), at(WIDE, -SERVICE)], [at(-WIDE, SERVICE), at(WIDE, SERVICE)], [at(0, -SERVICE - 0.2), at(0, SERVICE + 0.2)]]) spread(white, ribbon(line, 0.05, (x, z) => y(x, z) + LAID + DRAWN));
    for (const p of glass) put(clear, c, p, base); for (const p of [...wire, [-WIDE, 0, 0, 0, 0.03, 0.87], [0, 0, WIDE, 0, 0.03, 0.87]] as Pane[]) put(mesh, c, p, base, uv);
  }
  for (const o of mats) { const l = turf.get(o.c) ?? []; turf.set(o.c, l); spread(l, yield* matParts(o.o, y)); }
  const shape = (pos: number[], own?: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (own) g.setAttribute('uv', new THREE.Float32BufferAttribute(own, 2)); g.computeVertexNormals(); return g; };
  for (const [c, pos] of turf) { yield; const o = new THREE.Mesh(shape(pos), turfMaterial(c, floods, true)); o.receiveShadow = true; group.add(o); }
  const lines = new THREE.Mesh(shape(white), whiteLines(floods)); lines.receiveShadow = true; group.add(lines);
  yield; const net = wireMaterial(CAGE, '#23292c'); const fence = new THREE.Mesh(shape(mesh, uv), net); fence.layers.set(THIN); fence.receiveShadow = true; near.add(fence);
  // One sheet for all panes, as thin as those of the bus shelters. In shade it must not shine, or it lies over the court as a yellow veil after dark.
  const windows = new THREE.Mesh(shape(clear), pooled('padel glass', () => named(new THREE.MeshPhysicalMaterial({ color: '#a8c4c4', roughness: 0.04, transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide }), 'glass'))); windows.userData.small = windows.receiveShadow = true; near.add(windows);
  steel.castShadow = steel.receiveShadow = true; group.add(steel, lamps, near);
  if (benches.length) { const seat = new THREE.InstancedMesh(bench(), body, benches.length); benches.forEach(([x, z, a], i) => { seat.setMatrixAt(i, m.compose(new THREE.Vector3(x, y(x, z), z), q.setFromAxisAngle(up, a), one)); }); seat.castShadow = seat.receiveShadow = true; near.add(seat); }
  const [mx, mz] = [courts.reduce((s, c) => s + c.x, 0) / courts.length, courts.reduce((s, c) => s + c.z, 0) / courts.length];
  return { group, update(x, z) { const d = Math.hypot(x - mx, z - mz); near.visible = d < 320; steel.visible = d < 700; } };
}
