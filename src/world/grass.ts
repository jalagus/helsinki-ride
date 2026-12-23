// Blades of grass around the camera, on everything that is green. The blades
// are placed on the graphics card: it reads a small map of the ground,
// redrawn as the rider moves, to know what grows where, and the terrain grid
// for height.
import * as THREE from 'three';
import type { MapData } from './data';
import { GREEN_GLSL, SURFACE_COLOURS } from './surfaces';

const SPAN = 128, PIXELS = 1536; // metres and pixels of the small ground map

export class Grass {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  private map = new THREE.WebGLRenderTarget(PIXELS, PIXELS, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, format: THREE.RedFormat, depthBuffer: true });
  private camera = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 1, 400);
  private classes = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: 'attribute float aClass; flat varying float vK; void main() { vK = aClass; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'flat varying float vK; void main() { gl_FragColor = vec4((vK + 1.0) / 255.0, 0.0, 0.0, 1.0); }',
  });
  private scene = new THREE.Scene();
  private uniforms;
  private at = new THREE.Vector2(1e9, 1e9);

  constructor(data: MapData, private ground: THREE.Group, noise: THREE.Texture) {
    const heights = new THREE.DataTexture(data.heights, data.size, data.size, THREE.RedFormat, THREE.FloatType);
    heights.needsUpdate = true;
    this.camera.up.set(0, 0, -1);
    this.uniforms = {
      uTime: this.time, uEye: { value: new THREE.Vector3() }, uMapAt: { value: new THREE.Vector2() }, uMap: { value: this.map.texture }, uHeights: { value: heights }, uNoise: { value: noise },
      uHalf: { value: data.world.half }, uGrid: { value: data.world.grid }, uSize: { value: data.size }, uColours: { value: SURFACE_COLOURS.map((c) => new THREE.Color(c)) },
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
          uniform sampler2D uMap, uHeights, uNoise; uniform vec2 uMapAt; uniform vec3 uEye; uniform float uTime, uHalf, uGrid, uSize, uStep, uFrom, uTo;
          varying vec3 vTint; varying float vUp;
          ${GREEN_GLSL}
          float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
          float groundAt(vec2 p) {
            vec2 u = clamp((p + uHalf) / uGrid, 0.0, uSize - 1.001), f = fract(u); ivec2 i = ivec2(u);
            float a = texelFetch(uHeights, i, 0).r, b = texelFetch(uHeights, i + ivec2(1, 0), 0).r, c = texelFetch(uHeights, i + ivec2(0, 1), 0).r, d = texelFetch(uHeights, i + ivec2(1, 1), 0).r;
            return f.x > f.y ? a + f.x * (b - a) + f.y * (d - b) : a + f.y * (c - a) + f.x * (d - c);
          }`)
        .replace('#include <begin_vertex>', `
          vec2 cell = vec2(float(gl_InstanceID % ${n}), float(gl_InstanceID / ${n})) - ${(n / 2).toFixed(1)} + floor(uEye.xz / uStep);
          vec2 root = (cell + vec2(h1(cell + position.z * 13.7), h1(cell.yx + 71.3 + position.z * 5.1))) * uStep;
          float away = distance(root, uEye.xz);
          vec2 mapUv = (root - uMapAt) / ${SPAN.toFixed(1)} + 0.5; mapUv.y = 1.0 - mapUv.y;
          int kind = int(texture2D(uMap, mapUv).r * 255.0 + 0.5) - 1;
          float r0 = h1(cell * 1.7 + position.z * 3.3), r1 = h1(cell.yx * 2.3 + position.z * 7.7);
          vec4 big = texture2D(uNoise, root * 0.006), mid = texture2D(uNoise, root * 0.045 + 0.37), fine = texture2D(uNoise, root * 0.31);
          float tall = 0.0, thin = 0.0045;
          if (kind == 6) tall = 0.055 + 0.05 * r0;
          else if (kind == 0) tall = (0.05 + 0.09 * r0) * step(0.35, mid.r + 0.3 * r1);
          else if (kind == 7) { tall = 0.20 + 0.34 * r0 * (0.4 + mid.r); thin = 0.005; }
          else if (kind == 8) { tall = (0.10 + 0.20 * r0) * step(0.62, fine.r * 0.6 + mid.g * 0.5 + 0.12 * r1); thin = 0.008; }
          else if (kind == 11) { tall = 0.16 + 0.26 * r0; thin = 0.013; }
          else if (kind == 14) { tall = 1.2 + 0.9 * r0; thin = 0.011; }
          float fade = smoothstep(uTo, uTo * 0.72, away) * step(uFrom, away);
          tall *= fade;
          // Blades cover more ground each where there are fewer of them.
          thin *= (0.8 + 0.6 * r1) * (uStep / 0.09) * (0.75 + 0.02 * away);
          float turn = r1 * 6.2832, y = position.y; vec2 facing = vec2(cos(turn), sin(turn));
          vec2 wind = vec2(sin(uTime * 1.3 + root.x * 0.35 + root.y * 0.2), cos(uTime * 1.1 + root.y * 0.3)) * 0.16 + (texture2D(uNoise, root * 0.012 - uTime * 0.03).rg - 0.5) * 0.9;
          vec2 bend = (vec2(-facing.y, facing.x) * (0.25 + 0.55 * r0) + wind) * tall * y * y;
          vec3 transformed = tall < 0.01 ? vec3(0.0, -100.0, 0.0) : vec3(root.x + facing.x * position.x * thin + bend.x, groundAt(root) + y * tall * 0.95 - 0.005, root.y + facing.y * position.x * thin + bend.y);
          vec3 c = greenColour(max(kind, 0), big, mid, fine, texture2D(uNoise, root * 1.7));
          vTint = c * (0.75 + 0.6 * r0) * mix(vec3(1.0), vec3(1.35, 1.12, 0.6), step(0.86, r1) * 0.7);
          vUp = y;`)
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed, 1.0);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; varying float vUp;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint * mix(0.55, 1.3, vUp);')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;');
    };
    // Each ring has its own numbers written into the shader.
    m.customProgramCacheKey = () => `grass${n}`;
    return m;
  }

  update(eye: THREE.Vector3, renderer: THREE.WebGLRenderer) {
    this.uniforms.uEye.value.copy(eye);
    if (!this.group.children.length || Math.hypot(eye.x - this.at.x, eye.z - this.at.y) < 12) return;
    this.at.set(eye.x, eye.z);
    this.uniforms.uMapAt.value.copy(this.at);
    this.camera.position.set(eye.x, 300, eye.z);
    this.camera.lookAt(eye.x, 0, eye.z);
    // Borrow the ground for a moment; it belongs to the main scene.
    const home = this.ground.parent;
    this.scene.add(this.ground);
    this.scene.overrideMaterial = this.classes;
    renderer.setRenderTarget(this.map);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
    home?.add(this.ground);
  }
}

