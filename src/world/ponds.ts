// Ponds, pools and slow streams above the sea (`world.ponds`, see tools/map/ponds.py): their water. The beds are part of the ground. The sea itself is drawn in `post.ts`.
import { LAYER, named } from '../draw/kinds';
import * as THREE from 'three';
import type { World } from './data';
import { NOISE_GLSL } from './propKit';
import { inMirror, STILL } from './waterMirror';

/** Still water: it mirrors the sky at a low angle, shows its bed near the bank from above, and shivers a little in the wind. */
function stillWater(time: { value: number }, pool: boolean) {
  const m = new THREE.MeshPhysicalMaterial({ color: pool ? '#3f8f9c' : '#1c2016', roughness: 0.06, metalness: 0, transparent: true, opacity: pool ? 0.55 : 0.86, clearcoat: 1, clearcoatRoughness: 0.03 });
  // As the sea in post.ts: see `MIRROR` in skyView.ts.
  m.defines = { ...m.defines, STILL_WATER: '', MIRROR_MOST: '4.0', MIRROR_STEPS: '24', MIRROR_PALE: '0.9' };
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = time; Object.assign(s.uniforms, inMirror);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPond;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPond = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uTime; varying vec2 vPond;\n${NOISE_GLSL}\n${STILL}
      float shiver(vec2 p) { float calm = smoothstep(0.35, 0.7, cloud(vec3(p * 0.06, uTime * 0.05))); return calm * (cloud(vec3(p.x * 1.7 + uTime * 0.5, p.y * 2.3, uTime * 0.35)) * 0.6 + cloud(vec3(p.x * 4.3 + uTime * 0.9, p.y * 5.7, uTime * 0.6)) * 0.3); }`)
      .replace('#include <opaque_fragment>', 'diffuseColor.a += (1.0 - diffuseColor.a) * pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 4.0);\n#include <opaque_fragment>')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float e = 0.06, h = shiver(vPond), near = smoothstep(90.0, 6.0, length(vViewPosition)); vec2 g = vec2(shiver(vPond + vec2(e, 0.0)) - h, shiver(vPond + vec2(0.0, e)) - h) / e * 0.05 * near;
          normal = normalize(normal - (viewMatrix * vec4(g.x, 0.0, g.y, 0.0)).xyz); }`)
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;');
  };
  m.customProgramCacheKey = () => 'pond';
  return named(m, 'water', { layer: pool ? LAYER.water.pool : LAYER.water.pond });
}

/** Light slabs round a pool, 60 cm each, wet and darker at the water. */
function slabs() {
  const m = new THREE.MeshStandardMaterial({ color: '#b3aea2', roughness: 0.82, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSlab;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSlab = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSlab;\n${NOISE_GLSL}`).replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 q = vSlab.xz / 0.6, f = abs(fract(q) - 0.5), w = fwidth(q); float joint = max(smoothstep(0.488 - w.x, 0.494 + w.x, f.x) * min(1.0, 0.02 / max(w.x, 1e-4)), smoothstep(0.488 - w.y, 0.494 + w.y, f.y) * min(1.0, 0.02 / max(w.y, 1e-4)));
        diffuseColor.rgb *= (0.86 + 0.18 * cloud(vec3(floor(q) * 3.7, 2.0)) + 0.14 * (cloud(vec3(vSlab.xz * 2.1, 5.0)) - 0.5)) * (1.0 - 0.45 * joint); }`);
  };
  m.customProgramCacheKey = () => 'poolside';
  return named(m, 'platform', { layer: LAYER.platform.poolside });
}
/** The paving round pools: level, a hand above the water, with its edges going down into water and ground. */
function rims(world: Pick<World, 'ponds'>): THREE.BufferGeometry | null {
  const pos: number[] = [], up = (q: THREE.Vector2, y: number) => [q.x, y, q.y];
  for (const p of world.ponds ?? []) {
    if (!p.r) continue;
    const y = p.y + 0.12, rings = [p.r, p.o].map((r) => r.map(([x, z]) => new THREE.Vector2(x, z))), all = rings.flat();
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(rings[0], [rings[1]])) { const q = [a, b, c].map((k) => all[k]), right = (q[1].x - q[0].x) * (q[2].y - q[0].y) - (q[2].x - q[0].x) * (q[1].y - q[0].y) < 0; for (const v of right ? q : [q[0], q[2], q[1]]) pos.push(...up(v, y)); }
    for (const r of rings) r.forEach((a, i) => { const b = r[(i + 1) % r.length], low = y - 0.5; pos.push(...up(a, y), ...up(b, y), ...up(b, low), ...up(a, y), ...up(b, low), ...up(a, low)); });
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}

export class Ponds {
  readonly group = new THREE.Group();
  constructor(world: Pick<World, 'ponds'>, time: { value: number }) {
    const round = rims(world); if (round) { const m = new THREE.Mesh(round, slabs()); m.receiveShadow = true; m.name = 'rim'; this.group.add(m); }
    for (const pool of [false, true]) {
      const pos: number[] = [], idx: number[] = [];
      for (const p of world.ponds ?? []) {
        if ((p.k === 'pool') !== pool) continue;
        const rings = [p.o, ...(p.i ?? [])].map((r) => r.map(([x, z]) => new THREE.Vector2(x, z))), from = pos.length / 3;
        // Triangles wind the other way seen from above, since z points south.
        for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) {
          const q = [a, b, c].map((k) => rings.flat()[k]), up = (q[1].x - q[0].x) * (q[2].y - q[0].y) - (q[2].x - q[0].x) * (q[1].y - q[0].y) < 0; idx.push(...(up ? [a, b, c] : [a, c, b]).map((k) => k + from));
        }
        for (const v of rings.flat()) pos.push(v.x, p.y, v.y);
      }
      if (!idx.length) continue;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
      const water = new THREE.Mesh(g, stillWater(time, pool)); water.receiveShadow = true; water.userData.pond = true; this.group.add(water);
    }
  }
}
