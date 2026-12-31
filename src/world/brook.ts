// The stream at Kasinonranta: its water, and the wooden footbridge over it (after the owner's photo). tools/map/brook.py has the course, the bed and the deck.
import { LAYER, named } from '../draw/kinds';
import * as THREE from 'three';
import type { World } from './data';
import type { Boulder } from './boulders';
import { dress, join, NOISE_GLSL, propMaterial, soft, wood, type Stuff } from './propKit';
import type { Terrain } from './terrain';

const PALE = '#c4a77c', FRESH = '#cdb084', WORN = '#8d7a62', DARK = '#7a6448', PIPE: Stuff = ['#8a877f', 0.95, 0, 0];

/** Every half metre along the stream: place, level of the water, and the way it runs. */
function course(world: Pick<World, 'brook'>) {
  const pts = world.brook ?? []; if (pts.length < 2) return [];
  const c = new THREE.CatmullRomCurve3(pts.map(([x, z, y]) => new THREE.Vector3(x, y, z)), false, 'centripetal'), n = Math.ceil(c.getLength() / 0.5);
  return Array.from({ length: n + 1 }, (_, i) => { const p = c.getPointAt(i / n), t = c.getTangentAt(i / n), l = Math.hypot(t.x, t.z) || 1; return { x: p.x, y: p.y, z: p.z, dx: t.x / l, dz: t.z / l, s: (i / n) * c.getLength() }; });
}

/** Stones the water has washed bare: strewn along the banks, the large ones where the stream leaves the bridge for the beach. */
export function brookStones(world: Pick<World, 'brook' | 'bridges'>): Boulder[] {
  let seed = 4021; const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const own = world.bridges.find((b) => b.own), line = course(world), out: Boulder[] = []; if (!own) return out;
  const mid = own.p[4], at = line.reduce((best, q, i) => (Math.hypot(q.x - mid[0], q.z - mid[1]) < Math.hypot(line[best].x - mid[0], line[best].z - mid[1]) ? i : best), 0);
  line.forEach((q, i) => {
    const past = (i - at) * 0.5, beach = past > 1.3; if (Math.abs(past) <= 1.3 || q.y < 0.1) return;
    for (let k = beach ? 3 : 2; k--;) {
      if (rand() > (beach ? 0.85 : 0.5)) continue;
      const big = beach && past < 7 && rand() < 0.3, r = big ? 0.22 + 0.2 * rand() : 0.05 + 0.13 * rand() ** 2, off = (rand() < 0.5 ? -1 : 1) * (0.42 + r * 0.8 + 0.6 * rand() ** 2);
      out.push({ x: q.x - q.dz * off, z: q.z + q.dx * off, r, turn: rand() * 6.283, shape: Math.floor(rand() * 6) });
    }
  });
  return out;
}

/** Clear shallow water over sand and stones: it mirrors the sky at a low angle and shows its bed from above. Ripples run downstream. */
function waterMaterial(time: { value: number }) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#2c2a1c', roughness: 0.07, metalness: 0, transparent: true, clearcoat: 1, clearcoatRoughness: 0.04, vertexColors: false });
  m.onBeforeCompile = (s) => {
    s.uniforms.uFlow = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aRun; varying vec2 vRun;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRun = aRun;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uFlow; varying vec2 vRun;\n${NOISE_GLSL}
      float ripple(vec2 p) { return cloud(vec3(p.x * 5.0, p.y * 2.6 - uFlow * 1.9, uFlow * 0.7)) * 0.6 + cloud(vec3(p.x * 13.0 + 3.0, p.y * 7.0 - uFlow * 3.4, uFlow * 1.3)) * 0.3 + cloud(vec3(p.x * 31.0, p.y * 17.0 - uFlow * 5.0, uFlow * 2.0)) * 0.1; }`)
      .replace('#include <opaque_fragment>', 'diffuseColor.a = mix(0.50, 0.80, smoothstep(0.55, 0.1, abs(vRun.x))) + 0.4 * pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 4.0);\n// It thins out over the sand along an uneven line.\ndiffuseColor.a *= smoothstep(0.94, 0.62, abs(vRun.x) + 0.30 * (cloud(vec3(vRun * 2.7, 1.0)) - 0.5));\n#include <opaque_fragment>')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float e = 0.02, h = ripple(vRun), near = smoothstep(40.0, 4.0, length(vViewPosition)); vec2 g = vec2(ripple(vRun + vec2(e, 0.0)) - h, ripple(vRun + vec2(0.0, e)) - h) / e * 0.045 * near;
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); vec2 ux = dFdx(vRun), uy = dFdy(vRun); float det = ux.x * uy.y - uy.x * ux.y;
          if (abs(det) > 1e-9) { vec3 across = normalize(px * uy.y - py * ux.y) * sign(det), along = normalize(py * ux.x - px * uy.x) * sign(det); normal = normalize(normal - across * g.x - along * g.y); } }`)
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;');
  };
  m.customProgramCacheKey = () => 'brook';
  return named(m, 'water', { layer: LAYER.water.brook });
}

/** The footbridge in its own axes: across in x, along in z. */
function footbridge(half: number, wide: number, rise: (z: number) => number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], shade = (k: number, c = PALE) => { const v = Math.sin(k * 47.3) * 43758.5; return '#' + new THREE.Color(c).multiplyScalar(0.86 + 0.24 * (v - Math.floor(v))).getHexString(); };
  /** A length of timber between two points, `w` across and `h` high. */
  const stick = (p: number[], q: number[], w: number, h: number, c: string) => {
    const a = new THREE.Vector3(...p), b = new THREE.Vector3(...q), d = b.clone().sub(a), l = d.length(), big = [Math.abs(d.x), Math.abs(d.y), Math.abs(d.z)], along = (big.indexOf(Math.max(...big)) + 1) as 1 | 2 | 3, s: Stuff = wood(c, along);
    const g = soft(w, h, l, 0, 0, 0, s, 0.006), m = new THREE.Matrix4().lookAt(b, a, Math.abs(d.y) > l * 0.98 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0)).setPosition(a.add(b).multiplyScalar(0.5));
    parts.push(g.applyMatrix4(m));
  };
  // Planks across, with narrow gaps, on two bearers that follow the arch.
  const n = Math.round((2 * half) / 0.142);
  for (let k = 0; k < n; k++) { const z = -half + ((k + 0.5) * 2 * half) / n, y = rise(z) - 0.024, over = 0.012 * Math.sin(k * 12.9); parts.push(soft(2 * wide + over, 0.046, (2 * half) / n - 0.008, over, 0, 0, wood(shade(k, k % 7 === 3 ? WORN : PALE), 1), 0.005).rotateX(-Math.atan((rise(z + 0.1) - rise(z - 0.1)) / 0.2)).translate(0, y, z)); }
  for (const x of [-0.72, 0, 0.72]) for (let k = 0; k < 8; k++) { const z0 = -half + (k * half) / 4, z1 = z0 + half / 4; stick([x, rise(z0) - 0.15, z0], [x, rise(z1) - 0.15, z1], 0.1, 0.2, DARK); }
  for (const z of [-half + 0.06, half - 0.06]) stick([-wide - 0.1, rise(z) - 0.2, z], [wide + 0.1, rise(z) - 0.2, z], 0.16, 0.24, DARK);
  // Five posts a side, held up from outside by struts on beams that reach out under the deck.
  const posts = [0, 1, 2, 3, 4].map((i) => (i / 2 - 1) * (half - 0.16)), high = (z: number) => rise(z) + 0.98 + 0.13 * (1 - (z / half) ** 2);
  posts.forEach((z, i) => {
    stick([-wide - 0.52, rise(z) - 0.1, z], [wide + 0.52, rise(z) - 0.1, z], 0.095, 0.095, shade(i + 60, FRESH));
    for (const e of [-1, 1]) { stick([e * (wide + 0.05), rise(z) - 0.16, z], [e * (wide + 0.05), high(z) - 0.02, z], 0.095, 0.095, shade(i * 3 + e, FRESH)); stick([e * (wide + 0.47), rise(z) - 0.08, z], [e * (wide + 0.09), rise(z) + 0.58, z], 0.045, 0.095, shade(i * 5 + e, FRESH)); }
  });
  for (const e of [-1, 1]) {
    // Braces lean from the outer and the middle posts down to the ones between.
    for (let i = 0; i < 4; i++) { const [top, foot] = i % 2 ? [posts[i + 1], posts[i]] : [posts[i], posts[i + 1]], x = e * (wide + 0.0), s = Math.sign(foot - top); stick([x, high(top) - 0.10, top + s * 0.07], [x, rise(foot) + 0.07, foot - s * 0.05], 0.045, 0.095, shade(i * 11 + e, FRESH)); }
    // The handrail bends over the posts in one long curve.
    const m = 12; for (let k = 0; k < m; k++) { const z0 = -half - 0.02 + (k * (2 * half + 0.04)) / m, z1 = z0 + (2 * half + 0.04) / m; stick([e * (wide + 0.05), high(z0), z0], [e * (wide + 0.05), high(z1), z1 + 0.004], 0.15, 0.045, WORN); }
  }
  return join(parts);
}

export class Brook {
  readonly group = new THREE.Group();

  constructor(world: World, terrain: Terrain, time: { value: number }) {
    const line = course(world), own = world.bridges.find((b) => b.own); if (!own || !line.length) return;
    // A ribbon wider than the bed: the banks cut it off where they rise out of the water.
    const pos: number[] = [], run: number[] = [], nor: number[] = [], idx: number[] = [], across = [-0.95, -0.5, 0, 0.5, 0.95];
    line.forEach((q, i) => { for (const o of across) { pos.push(q.x - q.dz * o, q.y, q.z + q.dx * o); run.push(o, q.s); nor.push(0, 1, 0); } if (i) for (let k = 0; k < 4; k++) { const a = (i - 1) * 5 + k, b = i * 5 + k; idx.push(a, a + 1, b, a + 1, b + 1, b); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aRun', new THREE.Float32BufferAttribute(run, 2)); g.setIndex(idx);
    const water = new THREE.Mesh(g, waterMaterial(time)); water.receiveShadow = true;

    const a = own.p[0], b = own.p[own.p.length - 1], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    const wide = Math.hypot(own.o[1][0] - own.o[2][0], own.o[1][1] - own.o[2][1]) / 2, y = (z: number) => { const s = Math.max(-l / 2 + 0.02, Math.min(l / 2 - 0.02, z)); return terrain.deck(mx + ux * s, mz + uz * s) ?? a[2]; };
    const bridge = new THREE.Mesh(footbridge(l / 2, Math.min(wide, l / 4), y), propMaterial(true)); bridge.position.set(mx, 0, mz); bridge.rotation.y = Math.atan2(ux, uz); bridge.castShadow = bridge.receiveShadow = true;
    // It comes out of a concrete pipe under the path.
    const from = line[0], pipe = new THREE.Mesh(join([dress(new THREE.CylinderGeometry(0.42, 0.42, 1.6, 20, 1, true), PIPE), dress(new THREE.CylinderGeometry(0.34, 0.34, 1.6, 20, 1, true), PIPE), dress(new THREE.RingGeometry(0.34, 0.42, 20).rotateX(-Math.PI / 2).translate(0, 0.8, 0), PIPE)]), bridge.material);
    pipe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(from.dx, 0, from.dz)); pipe.position.set(from.x - from.dx * 0.55, from.y + 0.16, from.z - from.dz * 0.55); pipe.castShadow = pipe.receiveShadow = true;
    this.group.add(water, bridge, pipe);
  }
}
