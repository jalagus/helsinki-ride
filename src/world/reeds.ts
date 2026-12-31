// Reeds that stand in the shallows off a reed bed on land. Those on the land itself are drawn by grass.ts; these carry the bed on over the water.
import { named } from '../draw/kinds';
import * as THREE from 'three';
import { pooled } from './pool';
import type { World } from './data';
import { noise2 } from './rock';
import { SeaBed } from './seabed';
import { SURFACES, WATER } from './surfaces';
import { inRing, type Terrain } from './terrain';

const REED = SURFACES.indexOf('reed'), CHUNK = 60, STEMS = 11;

/** Where a tuft stands: x, z, height of the bed, height of the reeds. */
export function reedTufts(world: Pick<World, 'half' | 'shore'>, terrain: Terrain): [number, number, number, number][] {
  const bed = SeaBed.of(terrain, world)!, out: [number, number, number, number][] = [], taken = new Set<string>();
  for (const ring of world.shore) for (let i = 1; i < ring.length; i++) {
    const [ax, az] = ring[i - 1], [bx, bz] = ring[i], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 0.45)); if (len < 0.05) continue;
    let nx = (bz - az) / len, nz = -(bx - ax) / len; const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (terrain.surface(mx + nx * 0.8, mz + nz * 0.8) !== WATER) { nx = -nx; nz = -nz; }
    for (let s = 0; s < n; s++) {
      const x = ax + ((bx - ax) * (s + 0.5)) / n, z = az + ((bz - az) * (s + 0.5)) / n;
      if ((terrain.surface(x - nx * 1.2, z - nz * 1.2) & 127) !== REED) continue;
      // The bed reaches out in tongues, and thins towards the open water.
      const reach = 1.5 + 9 * Math.max(0, noise2(x / 9, z / 9, 71) - 0.22);
      for (let d = 0.15; d < reach; d += 0.42) {
        const u = x + nx * d + (noise2(x * 3.1, d * 5 + z, 72) - 0.5) * 0.7, w = z + nz * d + (noise2(z * 3.3, d * 5 + x, 73) - 0.5) * 0.7, key = `${Math.round(u / 0.34)},${Math.round(w / 0.34)}`;
        if (taken.has(key) || terrain.surface(u, w) !== WATER || noise2(u * 1.9, w * 1.9, 74) < 0.15 + 0.5 * (d / reach) ** 2) continue;
        const y = bed.at(u, w)?.y ?? -9; if (y < -0.95) continue;
        taken.add(key); out.push([u, w, y, (1.75 + 0.7 * noise2(u / 3, w / 3, 75)) * (1 - 0.25 * d / reach)]);
      }
    }
  }
  return out;
}

/** Reeds in ponds, which stand in the beds that the photo shows (`w`): place, bed, and a height that makes up for a level above the sea's. */
export function pondReeds(world: Pick<World, 'ponds'>, terrain: Terrain): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const p of world.ponds ?? []) for (const [ring, ...gaps] of p.w ?? []) {
    const xs = ring.map((q) => q[0]), zs = ring.map((q) => q[1]);
    for (let i = Math.floor(Math.min(...xs) / 0.5); i * 0.5 < Math.max(...xs); i++) for (let j = Math.floor(Math.min(...zs) / 0.5); j * 0.5 < Math.max(...zs); j++) {
      const x = (i + 0.1 + 0.8 * noise2(i * 3.7, j * 5.3, 76)) * 0.5, z = (j + 0.1 + 0.8 * noise2(i * 5.9, j * 3.1, 77)) * 0.5;
      if (noise2(x * 0.9, z * 0.9, 74) < 0.2 || terrain.pond(x, z) == null || !inRing(x, z, ring) || gaps.some((g) => inRing(x, z, g))) continue;
      out.push([x, z, terrain.ground(x, z), 1.7 + 0.7 * noise2(x / 3, z / 3, 75) + 0.8 * p.y]);
    }
  }
  return out;
}

export class Reeds {
  readonly group = new THREE.Group();
  readonly time = pooled('time of reeds', () => ({ value: 0 }));
  /** How far away they are drawn; 0 where the grass on land is left out too. */
  reach = 260;
  private chunks: { x: number; z: number; mesh: THREE.InstancedMesh }[] = [];

  constructor(world: World, terrain: Terrain) {
    const cells = new Map<string, [number, number, number, number][]>();
    for (const t of [...reedTufts(world, terrain), ...pondReeds(world, terrain)]) { const k = `${Math.floor(t[0] / CHUNK)},${Math.floor(t[1] / CHUNK)}`, l = cells.get(k); if (l) l.push(t); else cells.set(k, [t]); }
    const shape = tuft(), look = pooled('reeds', () => this.material()), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (const [k, list] of cells) {
      const mesh = new THREE.InstancedMesh(shape, look, list.length), [i, j] = k.split(',').map(Number);
      list.forEach(([x, z, y, h], n) => mesh.setMatrixAt(n, m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, (x * 7.7 + z * 3.1) % 6.283), new THREE.Vector3(1, h - y * 0.8, 1))));
      mesh.computeBoundingSphere(); mesh.receiveShadow = true; mesh.userData.small = true;
      this.chunks.push({ x: (i + 0.5) * CHUNK, z: (j + 0.5) * CHUNK, mesh }); this.group.add(mesh);
    }
  }

  update(x: number, z: number) { for (const c of this.chunks) c.mesh.visible = Math.hypot(c.x - x, c.z - z) < this.reach; }

  private material() {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
    m.customProgramCacheKey = () => 'reeds in the water'; named(m, 'reed');
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time;
      // `aSide` is how far a point lies to the side of its stem; stems grow wider with distance, or they would flicker and vanish.
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSide; uniform float uTime;').replace('#include <begin_vertex>', `
        vec3 root = (modelMatrix * instanceMatrix[3]).xyz; float away = distance(root.xz, cameraPosition.xz), y = position.y;
        vec3 transformed = position; transformed.xz += aSide * (0.8 + 0.05 * away);
        vec2 wind = vec2(sin(uTime * 1.3 + root.x * 0.35 + root.z * 0.2), cos(uTime * 1.1 + root.z * 0.3)) * 0.05 + vec2(0.05, -0.02) * sin(uTime * 0.31 + root.x * 0.05);`)
        .replace('#include <project_vertex>', 'transformed = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; transformed.xz += wind * y * y * 2.0;\nvec4 mvPosition = viewMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;')
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed, 1.0);');
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;');
    };
    return m;
  }
}

/** One tuft, a metre high: stems with a plume, long leaves standing out from them, and some of last year's straw. */
function tuft() {
  let seed = 77; const r = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const pos: number[] = [], side: number[] = [], col: number[] = [], nor: number[] = [], c = new THREE.Color();
  const add = (p: number[], o: number[], tone: THREE.Color, light: number) => { pos.push(...p); side.push(...o); col.push(tone.r * light, tone.g * light, tone.b * light); nor.push(0, 1, 0); };
  /** A narrow leaf from `a` to `b`, widest a little above its foot. */
  const blade = (a: number[], b: number[], wide: number, tone: THREE.Color, foot = wide * 0.7) => {
    const t = r() * 6.283, u = [Math.cos(t), Math.sin(t)], mid = a.map((v, i) => v + (b[i] - v) * 0.45 + (i === 1 ? 0.02 : 0)), l = (y: number) => 0.42 + 0.75 * Math.min(1, y), s = (w: number) => u.map((v) => v * w);
    const [A, B, C, D] = [[a, s(-foot)], [a, s(foot)], [mid, s(-wide)], [mid, s(wide)]];
    for (const [p, o] of [A, B, C, C, B, D, C, D, [b, [0, 0]]]) add(p, o, tone, l(p[1]));
  };
  for (let i = 0; i < STEMS; i++) {
    const x = (r() - 0.5) * 0.46, z = (r() - 0.5) * 0.46, h = 0.72 + 0.28 * r(), lean = [(r() - 0.5) * 0.12, (r() - 0.5) * 0.12], old = r() < 0.22, at = (t: number) => [x + lean[0] * t * t, h * t, z + lean[1] * t * t];
    c.set(old ? '#a8935c' : '#66753a').multiplyScalar(0.85 + 0.35 * r()); blade(at(0), at(1), 0.0042, c.clone(), 0.0042);
    if (r() < 0.45) { const p = at(0.9), q = at(1); blade([p[0], p[1], p[2]], [q[0] + 0.03, q[1] + 0.045, q[2]], 0.009, new THREE.Color(old ? '#8d7a58' : '#6a5c3e'), 0.003); }
    if (!old) for (let k = 0; k < 3; k++) { const p = at(0.28 + 0.2 * k + 0.1 * r()), t = r() * 6.283, l = 0.14 + 0.12 * r(); blade(p, [p[0] + Math.cos(t) * l, p[1] + 0.10 + 0.05 * r(), p[2] + Math.sin(t) * l], 0.0085, c.clone().multiplyScalar(1.1), 0.004); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 2));
  return g;
}
