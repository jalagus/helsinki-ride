// Blades of grass around the camera, on everything that is green. The blades
// are placed on the graphics card: it reads a small map of the ground,
// redrawn as the rider moves, to know what grows where, and the terrain grid
// for height.
import * as THREE from 'three';
import type { MapData } from './data';
import { BORES, BORE_PARS, boreUniforms } from './lamplight';
import type { Terrain } from './terrain';
import { EDGE_GLSL, type GroundMap } from './groundMap';
import { GREEN_GLSL, SURFACE_COLOURS } from './surfaces';

/** The 1 m heights in centimetres, as a texture. */
function finer(data: MapData) {
  const n = data.fine ? Math.sqrt(data.fine.length) : 1, t = new THREE.DataTexture(data.fine ?? new Int16Array(1), n, n, THREE.RedIntegerFormat, THREE.ShortType);
  t.internalFormat = 'R16I'; t.unpackAlignment = 2;
  t.needsUpdate = true;
  return t;
}

export class Grass {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  private uniforms;

  constructor(data: MapData, terrain: Terrain, map: GroundMap['uniforms'], noise: THREE.Texture) {
    const heights = new THREE.DataTexture(data.heights, data.size, data.size, THREE.RedFormat, THREE.FloatType);
    heights.needsUpdate = true;
    this.uniforms = {
      uTime: this.time, uEye: { value: new THREE.Vector3() }, ...map, uHeights: { value: heights }, uNoise: { value: noise },
      ...boreUniforms(terrain), uFine: { value: finer(data) }, uHalf: { value: data.world.half }, uGrid: { value: data.world.grid }, uSize: { value: data.size }, uColours: { value: SURFACE_COLOURS.map((c) => new THREE.Color(c)) },
    };
  }

  /** Rings of blades: spacing in metres and reach. Closer rings are denser. */
  setRings(rings: { step: number; from: number; to: number; blades: number }[]) {
    for (const m of [...this.group.children] as THREE.InstancedMesh[]) { this.group.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    for (const r of rings) {
      const n = Math.ceil((r.to * 2) / r.step), g = new THREE.InstancedBufferGeometry(), pos: number[] = [], idx: number[] = [];
      // Each blade: x is the side, y the height along it, z which blade in the tuft.
      for (let b = 0; b < r.blades; b++) {
        const o = pos.length / 3;
        pos.push(-1, 0, b, 1, 0, b, -0.75, 0.5, b, 0.75, 0.5, b, 0, 1, b);
        idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3, o + 2, o + 3, o + 4);
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.setIndex(idx);
      g.instanceCount = n * n;
      const mesh = new THREE.Mesh(g, this.material(n, r));
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  private material(n: number, ring: { step: number; from: number; to: number }) {
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms, { uStep: { value: ring.step }, uFrom: { value: ring.from }, uTo: { value: ring.to } });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          uniform sampler2D uHeights, uNoise; uniform vec3 uEye; uniform float uTime, uHalf, uGrid, uSize, uStep, uFrom, uTo;
          varying vec3 vTint; varying float vUp; varying vec4 vHead;
          ${GREEN_GLSL} ${EDGE_GLSL}
          float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
          uniform highp isampler2D uFine; ${BORE_PARS}
          float fineAt(vec2 p) {
            vec2 u = p + uHalf, f = fract(u); ivec2 i = ivec2(u);
            float a = float(texelFetch(uFine, i, 0).r), b = float(texelFetch(uFine, i + ivec2(1, 0), 0).r), c = float(texelFetch(uFine, i + ivec2(0, 1), 0).r), d = float(texelFetch(uFine, i + ivec2(1, 1), 0).r);
            return 0.01 * (f.x > f.y ? a + f.x * (b - a) + f.y * (d - b) : a + f.y * (c - a) + f.x * (d - c));
          }
          /** Close to the mouth of an underpass, where the ground is cut away? */
          bool byMouth(vec2 p) {
            for (int i = 0; i < ${BORES}; i++) {
              vec4 a = uBoreAt[i], b = uBoreSize[i]; vec2 d = p - a.xy, q = vec2(dot(d, a.zw), abs(dot(d, vec2(-a.w, a.z)))); float s = min(q.x, b.x - q.x);
              if (b.x > 0.5 && s > -2.7 && ((s < 2.6 && q.y < b.y + 0.42) || (s < 0.4 && s > -0.2 && q.y < b.y + 1.6))) return true;
            }
            return false;
          }
          float groundAt(vec2 p) {
            vec2 u = clamp((p + uHalf) / uGrid, 0.0, uSize - 1.001), f = fract(u); ivec2 i = ivec2(u);
            float a = texelFetch(uHeights, i, 0).r, b = texelFetch(uHeights, i + ivec2(1, 0), 0).r, c = texelFetch(uHeights, i + ivec2(0, 1), 0).r, d = texelFetch(uHeights, i + ivec2(1, 1), 0).r;
            return fineAt(p) + (f.x > f.y ? a + f.x * (b - a) + f.y * (d - b) : a + f.y * (c - a) + f.x * (d - c));
          }`)
        .replace('#include <begin_vertex>', `
          vec2 cell = vec2(float(gl_InstanceID % ${n}), float(gl_InstanceID / ${n})) - ${(n / 2).toFixed(1)} + floor(uEye.xz / uStep);
          vec2 root = (cell + vec2(h1(cell + position.z * 13.7), h1(cell.yx + 71.3 + position.z * 5.1))) * uStep;
          float away = distance(root, uEye.xz);
          vec4 m = around(root); float edge = border(m, root, 0.0); int kind = int(edge < 0.0 ? m.y : m.x);
          float r0 = h1(cell * 1.7 + position.z * 3.3), r1 = h1(cell.yx * 2.3 + position.z * 7.7);
          vec4 big = texture2D(uNoise, root * 0.006), mid = texture2D(uNoise, root * 0.045 + 0.37), fine = texture2D(uNoise, root * 0.31);
          float tall = 0.0, thin = 0.0045;
          if (kind == 6) tall = 0.055 + 0.05 * r0;
          else if (kind == 0) tall = (0.05 + 0.09 * r0) * step(0.35, mid.r + 0.3 * r1);
          else if (kind == 7) { tall = (0.12 + 0.46 * r0 * r0 + 0.10 * r1) * (0.35 + 1.25 * smoothstep(0.30, 0.72, mid.r * 0.55 + fine.g * 0.45)); thin = 0.0045; }
          else if (kind == 8) { tall = (0.10 + 0.20 * r0) * step(0.62, fine.r * 0.6 + mid.g * 0.5 + 0.12 * r1); thin = 0.008; }
          else if (kind == 11) { tall = 0.16 + 0.26 * r0; thin = 0.013; }
          else if (kind == 14) { tall = 1.2 + 0.9 * r0; thin = 0.011; }
          // Trodden and cut short beside anything that is not green.
          int beside = int(edge < 0.0 ? m.x : m.y); if (m.w > 0.5 && beside >= 0 && beside != 0 && beside != 6 && beside != 7 && beside != 8 && beside != 11 && beside != 14) tall *= mix(0.30, 1.0, smoothstep(0.0, kind == 6 ? 0.35 : 1.1, m.z * (0.6 + 0.8 * r1)));
          float fade = smoothstep(uTo, uTo * 0.72, away) * step(uFrom, away);
          tall *= fade;
          // Blades cover more ground each where there are fewer of them.
          thin *= (0.8 + 0.6 * r1) * (uStep / 0.09) * (0.75 + 0.02 * away);
          float turn = r1 * 6.2832, y = position.y; vec2 facing = vec2(cos(turn), sin(turn));
          vec2 wind = vec2(sin(uTime * 1.3 + root.x * 0.35 + root.y * 0.2), cos(uTime * 1.1 + root.y * 0.3)) * 0.16 + (texture2D(uNoise, root * 0.012 - uTime * 0.03).rg - 0.5) * 0.9;
          vec2 bend = (vec2(-facing.y, facing.x) * (0.25 + 0.55 * r0) + wind) * tall * y * y;
          vec3 transformed = tall < 0.01 || byMouth(root) || groundAt(root) < 0.05 + 0.10 * r1 ? vec3(0.0, -100.0, 0.0) : vec3(root.x + facing.x * position.x * thin + bend.x, groundAt(root) + y * tall * 0.95 - 0.005, root.y + facing.y * position.x * thin + bend.y);
          vec3 c = greenColour(max(kind, 0), big, mid, fine, texture2D(uNoise, root * 1.7));
          vTint = c * (0.75 + 0.6 * r0) * mix(vec3(1.0), vec3(1.35, 1.12, 0.6), step(0.86, r1) * 0.7);
          // Ears of grass bleach first; here and there something flowers.
          vHead = vec4(0.0); if (kind == 7) { vHead = vec4(c * vec3(1.9, 1.6, 1.25), step(0.55, r0)); float f = h1(cell + 5.5 + position.z); if (f > 0.978 && mid.g > 0.46) { vHead = vec4(f > 0.992 ? vec3(0.50, 0.50, 0.46) : f > 0.985 ? vec3(0.42, 0.30, 0.02) : vec3(0.20, 0.09, 0.26), 1.0); } }
          vUp = y;`)
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed, 1.0);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying float vUp; varying vec4 vHead;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vTint * mix(0.34, 1.25, vUp), vHead.rgb, vHead.a * smoothstep(0.66, 0.86, vUp));')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;');
    };
    // Each ring has its own numbers written into the shader.
    m.customProgramCacheKey = () => `grass${n}`;
    return m;
  }

  update(eye: THREE.Vector3) { this.uniforms.uEye.value.copy(eye); }
}
