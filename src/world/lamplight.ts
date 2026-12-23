// Street lamps lighting what is around them. There are thousands, far too
// many for real light sources, so their light is worked out once into a map
// seen from above, and every material adds what the map says where it stands.
import * as THREE from 'three';
import type { World } from './data';
import type { Terrain } from './terrain';

const STEP = 2, REACH = 26, HEIGHT = 5.6; // metres
const PARS = 'uniform sampler2D uLampMap; uniform float uLampOn, uLampHalf;';
const LIGHT = `
  if (uLampOn > 0.001) {
    // Out of view space: a vector times a rotation is the same as its inverse times the vector.
    vec3 lampW = cameraPosition - vViewPosition * mat3(viewMatrix), lampN = normalize(normal * mat3(viewMatrix));
    vec4 lampM = texture2D(uLampMap, lampW.xz / (2.0 * uLampHalf) + 0.5);
    vec3 lampL = vec3((lampM.r - 0.5) * ${(2 * REACH).toFixed(1)}, max(lampM.a * 64.0 - lampW.y, -3.0), (lampM.g - 0.5) * ${(2 * REACH).toFixed(1)});
    float lampE = lampM.b * lampM.b * (0.12 + 0.88 * max(dot(lampN, normalize(lampL + vec3(0.0, 0.01, 0.0))), 0.0)) * smoothstep(-2.5, 0.5, lampL.y);
    reflectedLight.directDiffuse += material.diffuseColor * vec3(1.0, 0.66, 0.36) * lampE * uLampOn;
  }
  #include <lights_fragment_end>`;

export class Lamplight {
  private uniforms;
  private done = new WeakSet<THREE.Material>();

  constructor(world: World, terrain: Terrain) {
    const n = (2 * world.half) / STEP, sum = new Float32Array(n * n * 4), out = new Uint8Array(n * n * 4), r = Math.ceil(REACH / STEP);
    for (const [lx, lz, a] of world.lamps) {
      const x = lx + Math.sin(a) * 0.9, z = lz + Math.cos(a) * 0.9, y = (terrain.deck(x, z) ?? terrain.ground(x, z)) + HEIGHT;
      const ci = Math.floor((x + world.half) / STEP), cj = Math.floor((z + world.half) / STEP);
      for (let j = Math.max(0, cj - r); j <= Math.min(n - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(n - 1, ci + r); i++) {
        const dx = x - ((i + 0.5) * STEP - world.half), dz = z - ((j + 0.5) * STEP - world.half), d = Math.hypot(dx, dz);
        if (d > REACH) continue;
        const w = (1 - (d / REACH) ** 2) ** 2 / (1 + (d / HEIGHT) ** 2), k = (j * n + i) * 4;
        sum[k] += dx * w; sum[k + 1] += dz * w; sum[k + 2] += w; sum[k + 3] += y * w;
      }
    }
    for (let k = 0; k < sum.length; k += 4) {
      const w = sum[k + 2] || 1;
      out[k] = 255 * (0.5 + sum[k] / w / (2 * REACH)); out[k + 1] = 255 * (0.5 + sum[k + 1] / w / (2 * REACH));
      out[k + 2] = 255 * Math.sqrt(Math.min(1, sum[k + 2])); out[k + 3] = Math.min(255, (255 * sum[k + 3]) / w / 64);
    }
    const map = new THREE.DataTexture(out, n, n, THREE.RGBAFormat);
    map.minFilter = map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    this.uniforms = { uLampMap: { value: map }, uLampOn: { value: 0 }, uLampHalf: { value: world.half } };
  }

  set power(on: number) { this.uniforms.uLampOn.value = on; }

  /** Let every material below `root` be lit. Safe to call again when new things have been added. */
  reach(root: THREE.Object3D) {
    root.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      for (const material of Array.isArray(m) ? m : m ? [m] : []) if (material instanceof THREE.MeshStandardMaterial && !this.done.has(material)) this.patch(material);
    });
  }

  private patch(m: THREE.MeshStandardMaterial) {
    this.done.add(m);
    // Three tells shaders apart by this key, so it must still tell the originals apart.
    const make = m.onBeforeCompile, key = `lamps ${m.customProgramCacheKey()}`;
    m.onBeforeCompile = (s, r) => {
      make.call(m, s, r);
      Object.assign(s.uniforms, this.uniforms);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}`).replace('#include <lights_fragment_end>', LIGHT);
    };
    m.customProgramCacheKey = () => key;
    m.needsUpdate = true;
  }
}
