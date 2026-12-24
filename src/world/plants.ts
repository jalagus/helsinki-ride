// Trees and bushes where the city's tree register and the forests say.
// Close ones are full models. Further away each becomes a picture of the very
// same model, taken at start-up with its colours and surface directions, so
// light and shadow stay right and the switch is hard to see.
import * as THREE from 'three';
import type { World } from './data';
import { COLUMN, COLUMNS, foliageTexture, LEAFY, SIZE } from './foliage';
import type { SurfaceUniforms } from './surfaces';
import { LAYER, SURFACE_GLSL } from './textures';
import type { Terrain } from './terrain';
import { treeModel, type Kind } from './treeModels';

const KINDS: [Kind, number][] = [['pine', 2], ['spruce', 2], ['birch', 2], ['leaf', 2], ['bush', 1]];
const MODELS = KINDS.flatMap(([kind, n]) => Array.from({ length: n }, (_, variant) => ({ kind, variant })));
/** Width of the square each picture covers, in tree heights. */
const FRAME = 1.12;
const CELL = 512;

/** Sunlight glowing through leaves, and light wrapping around soft crowns. `lit` is the share of sun that reaches the surface. */
export const THROUGH = (amount: string, lit = '1.0') => {
  const chunk = THREE.ShaderChunk.lights_fragment_begin, at = chunk.indexOf('#if ( NUM_SUN_LIGHTS > 0 )'), call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const start = chunk.indexOf(call, at), from = start + call.length;
  return `${chunk.slice(0, start)}directLight.color *= ${lit};
    ${call}
    { float away = saturate(-dot(geometryNormal, directLight.direction) * 0.8 + 0.25), glow = pow(saturate(-dot(geometryViewDir, directLight.direction)), 3.0);
      reflectedLight.directDiffuse += directLight.color * material.diffuseColor * vec3(1.15, 1.25, 0.45) * RECIPROCAL_PI * (away * 0.42 + glow * 0.75) * ${amount}; }
    ${chunk.slice(from)}`;
};

export class Plants {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  private eye = { value: new THREE.Vector3() };
  private swap = { value: 80 };
  private tiles: { x: number; z: number; near: THREE.InstancedMesh; far: THREE.InstancedMesh; small: boolean }[] = [];
  farDistance = 1500;
  set nearDistance(d: number) { this.swap.value = d; }

  constructor(world: World, terrain: Terrain, renderer: THREE.WebGLRenderer, surfaces: SurfaceUniforms) {
    const { colour: texture, facing } = foliageTexture();
    const models = MODELS.map((m) => treeModel(m.kind, m.variant));
    const pictures = this.photograph(renderer, models, texture);
    const near = this.nearMaterials(texture, facing, surfaces), far = this.farMaterials(pictures);

    const size = 80, cells = new Map<string, World['trees']>();
    // Hedges are rows of small bushes.
    const hedges: World['trees'] = [];
    for (const b of world.barriers) if (b.k === 'hedge') for (let i = 1; i < b.p.length; i++) {
      const [ax, az] = b.p[i - 1], [bx, bz] = b.p[i], h = Math.min(2, b.h ?? 1.1), n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / (0.42 * h)));
      for (let k = 0; k < n; k++) hedges.push([ax + ((bx - ax) * (k + 0.5)) / n, az + ((bz - az) * (k + 0.5)) / n, 'bush', h * (1.28 + 0.14 * Math.sin(k * 7.7))]);
    }
    for (const t of [...world.trees, ...hedges]) {
      const s = Math.abs(Math.sin(t[0] * 12.7 + t[1] * 31.1)), options = MODELS.flatMap((m, i) => (m.kind === t[2] ? [i] : []));
      const key = `${Math.floor(t[0] / size)},${Math.floor(t[1] / size)},${options[Math.floor(s * 0.999 * options.length)]}`;
      const list = cells.get(key);
      if (list) list.push(t); else cells.set(key, [t]);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
    const quads = MODELS.map((_, i) => {
      const g = new THREE.PlaneGeometry(FRAME, FRAME).translate(0, FRAME / 2 - 0.04, 0), uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) + i) / MODELS.length);
      return g;
    });
    for (const [key, list] of cells) {
      const [i, j, k] = key.split(',').map(Number), small = MODELS[k].kind === 'bush';
      const full = new THREE.InstancedMesh(models[k], near.look, list.length);
      list.forEach(([x, z, , h], n) => {
        const s = Math.abs(Math.sin(x * 91.7 + z * 47.3));
        q.setFromAxisAngle(up, s * 6.283);
        const wide = h * (0.9 + 0.28 * ((s * 10) % 1));
        m.compose(new THREE.Vector3(x, terrain.ground(x, z) - 0.05, z), q, new THREE.Vector3(wide, h, wide));
        full.setMatrixAt(n, m);
        full.setColorAt(n, tint.setHSL(0.13 + ((s * 100) % 1) * 0.16, 0.2, 0.74 + ((s * 1000) % 1) * 0.18));
      });
      full.computeBoundingSphere();
      full.customDepthMaterial = near.shadow;
      const flat = new THREE.InstancedMesh(quads[k], far.look, list.length);
      flat.instanceMatrix = full.instanceMatrix;
      flat.instanceColor = full.instanceColor;
      flat.boundingSphere = full.boundingSphere;
      flat.customDepthMaterial = far.shadow;
      for (const mesh of [full, flat]) mesh.castShadow = mesh.receiveShadow = true;
      this.tiles.push({ x: (i + 0.5) * size, z: (j + 0.5) * size, near: full, far: flat, small });
      this.group.add(full, flat);
    }
  }

  /** Shared by the look and the shadow of each kind of model, so shadows match what is seen. */
  private hook(material: THREE.Material, begin: string, extra: (s: THREE.WebGLProgramParametersWithUniforms) => void = () => {}) {
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: this.time, uEye: this.eye, uSwap: this.swap });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          uniform float uTime, uSwap; uniform vec3 uEye;
          // Each plant changes at its own distance, so a whole row never switches at once.
          bool isNear(vec3 at) { return distance(at.xz, uEye.xz) < uSwap * (0.85 + 0.3 * fract(at.x * 7.31 + at.z * 3.17)); }`)
        .replace('#include <begin_vertex>', begin);
      extra(s);
    };
    return material;
  }

  private nearMaterials(map: THREE.Texture, facing: THREE.Texture, surfaces: SurfaceUniforms) {
    const begin = `vec3 transformed = position;
      vec3 at = instanceMatrix[3].xyz; float ph = at.x * 0.13 + at.z * 0.17, tall = length(instanceMatrix[1].xyz);
      float gust = 0.6 + 0.4 * sin(uTime * 0.35 + ph * 0.4);
      transformed.xz += vec2(sin(uTime * 1.1 + ph), cos(uTime * 0.9 + ph)) * 0.006 * gust * position.y * position.y;
      transformed += vec3(sin(uTime * 2.9 + position.y * 40.0 + ph), sin(uTime * 3.7 + position.x * 50.0 + ph), cos(uTime * 3.1 + position.z * 45.0)) * SOFT * gust * 0.022 / tall;
      if (!isNear(at)) transformed = vec3(0.0);`;
    const sharpen = `#include <map_fragment>
      // Small copies of the texture average the gaps away; lift alpha so crowns do not thin out.
      // Pine needles stay loose, or their tufts would close up into leaves.
      diffuseColor.a *= 1.0 + (abs(vMapUv.x * ${COLUMNS}.0 - ${COLUMN.pine}.5) < 0.5 ? 0.20 : 0.28) * max(0.0, log2(max(fwidth(vMapUv.y) * ${SIZE}.0, 1.0)));`;
    const look = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.72, envMapIntensity: 0.85 });
    this.hook(look, begin.replace('SOFT', 'aSoft'), (s) => {
      Object.assign(s.uniforms, surfaces, { uFacing: { value: facing } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSoft; attribute vec4 aBark; varying float vSoft; varying vec4 vBark; varying vec3 vW; flat varying float vOwn;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvSoft = aSoft;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vW = (instanceMatrix * vec4(transformed, 1.0)).xyz; vOwn = fract(sin(dot(at.xz, vec2(12.99, 78.23))) * 4375.5);
          // Metres round and up the wood. On a trunk the pattern goes round a whole number of times.
          { float wide = length(instanceMatrix[0].xyz), round_ = 6.2832 * abs(aBark.w) * wide; if (aBark.w < 0.0) { float span = aBark.z > 2.5 ? 0.8 : aBark.z > 1.5 ? 0.6 : 0.9; round_ = max(1.0, floor(round_ / span + 0.5)) * span; }
            vBark = vec4(aBark.x * round_, aBark.y * tall + vOwn * 7.0, aBark.z, aBark.w < 0.0 ? aBark.y : 9.0); }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vSoft; varying vec4 vBark; varying vec3 vW; flat varying float vOwn; uniform sampler2D uFacing; ${SURFACE_GLSL}
          float gLit = 1.0, gOpen = 1.0, gRough = 0.95; vec3 gFace;`)
        // After the tint, which is meant for leaves: bark brings its own colours.
        .replace('#include <map_fragment>', sharpen).replace('#include <color_fragment>', `#include <color_fragment>
          {
            // Directions across and up the surface, from how the picture lies on it.
            bool wood = vSoft < 0.5; vec3 N = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz), e1 = dFdx(vW), e2 = dFdy(vW), r1 = cross(e2, N), r2 = cross(N, e1);
            vec2 p = wood ? vBark.xy : vMapUv, px = dFdx(p), py = dFdy(p); vec3 T = normalize(r1 * px.x + r2 * py.x + vec3(1e-9)), B = normalize(r1 * px.y + r2 * py.y + vec3(1e-9)); float away = length(vW - cameraPosition);
            vec4 leaf = texture2D(uFacing, vec2(vMapUv.x * ${(COLUMNS / LEAFY).toFixed(3)}, vMapUv.y));
            if (wood) {
              vec3 eye = (vW - cameraPosition) / away, e = vec3(dot(eye, T), dot(eye, B), max(-dot(eye, N), 0.02)), sun = vec3(dot(uSun, T), dot(uSun, B), dot(uSun, N));
              int kind = int(vBark.z + 0.5); vec2 still = vec2(-1.0); float up = vBark.w;
              Surf s = readSurface(kind == 0 ? ${LAYER.barkPine} : kind == 1 ? ${LAYER.barkFlake} : kind == 2 ? ${LAYER.barkScale} : kind == 3 ? ${LAYER.barkRidge} : ${LAYER.barkBirch}, p, px, py, e, sun, away, still);
              // Pines turn orange and thin-skinned higher up, plate by plate. Old birches are black and furrowed at the foot.
              if (kind == 0 && up > 0.26 || kind == 4 && up < 0.12) {
                Surf t = readSurface(kind == 0 ? ${LAYER.barkFlake} : ${LAYER.barkRidge}, p, px, py, e, sun, away, still); if (kind == 4) t.colour *= vec3(0.62, 0.60, 0.58);
                float k = kind == 0 ? smoothstep(-0.05, 0.05, (up - 0.44) * 2.6 + 0.45 - s.height) : smoothstep(-0.06, 0.06, 0.62 - up * 11.0 - 0.55 * t.colour.r - 0.5 * s.colour.r + 0.12 * sin(p.x * 15.7 + vOwn * 9.0));
                s.colour = mix(s.colour, t.colour, k); s.normal = mix(s.normal, t.normal, k); s.lit = mix(s.lit, t.lit, k); s.open = mix(s.open, t.open, k); s.rough = mix(s.rough, t.rough, k);
              }
              vec3 c = s.colour * (0.86 + 0.28 * vOwn);
              // Green algae low down, mostly on the shaded side, and thin twigs darker than the trunk.
              c = mix(c, c * vec3(0.66, 0.86, 0.42), smoothstep(0.10, 0.0, up) * smoothstep(0.75, 0.25, s.height) * (0.35 + 0.45 * smoothstep(0.3, -0.6, -N.z)));
              diffuseColor.rgb = c; gRough = s.rough; gLit = s.lit; gOpen = mix(1.0, s.open, 0.9); gFace = normalize(N * s.normal.z + T * s.normal.x * 1.2 + B * s.normal.y * 1.2);
            } else {
              vec2 tilt = (leaf.xy * 2.0 - 1.0) * (1.0 - smoothstep(18.0, 60.0, away)); gFace = normalize(N + (T * tilt.x + B * tilt.y) * 0.95);
            }
          }`)
        // The crown's outward direction, on both sides of a leaf.
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(gFace, 0.0)).xyz); nonPerturbedNormal = normalize(vNormal);')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(gRough, roughness, vSoft);')
        // Leaves inside a crown see mostly other leaves, not the bright sky.
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.18; material.specularColorBlended *= 0.18;')
        .replace('#include <lights_fragment_begin>', THROUGH('vSoft', 'gLit'))
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= gOpen; reflectedLight.indirectSpecular *= gOpen;');
    });
    const shadow = this.hook(new THREE.MeshDepthMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide }), begin.replace('SOFT', '0.0'));
    return { look, shadow };
  }

  private farMaterials([colour, direction]: THREE.Texture[]) {
    // Turned to face whoever is looking, which is the sun when shadows are drawn.
    const begin = `vec3 at = instanceMatrix[3].xyz;
      vec3 side = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
      vec3 local = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), 1.0);
      vec3 transformed = isNear(at) ? vec3(0.0) : side * local.x + vec3(0.0, local.y, 0.0);`;
    const project = `vec4 mvPosition = viewMatrix * vec4(at + transformed, 1.0); gl_Position = projectionMatrix * mvPosition;`;
    const look = new THREE.MeshStandardMaterial({ map: colour, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.75 });
    this.hook(look, begin, (s) => {
      s.uniforms.uDirection = { value: direction };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSide;').replace('#include <project_vertex>', `${project} vSide = side;`)
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(at + transformed, 1.0);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSide; uniform sampler2D uDirection;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          diffuseColor.a *= 1.0 + 0.22 * max(0.0, log2(max(fwidth(vMapUv.y) * ${CELL}.0, 1.0)));`)
        .replace('#include <normal_fragment_begin>', `vec4 nd = texture2D(uDirection, vMapUv); vec3 nl = nd.xyz * 2.0 - 1.0;
          vec3 toward = cross(vSide, vec3(0.0, 1.0, 0.0));
          vec3 normal = normalize((viewMatrix * vec4(vSide * nl.x + vec3(0.0, nl.y, 0.0) + toward * nl.z, 0.0)).xyz), nonPerturbedNormal = normal; float faceDirection = 1.0;`)
        .replace('#include <lights_fragment_begin>', THROUGH('0.8'));
    });
    const shadow = this.hook(new THREE.MeshDepthMaterial({ map: colour, alphaTest: 0.4, side: THREE.DoubleSide }), begin, (s) => {
      s.vertexShader = s.vertexShader.replace('#include <project_vertex>', project);
    });
    return { look, shadow };
  }

  /** Take a side-on picture of every model: one of its colours, one of its surface directions. */
  private photograph(renderer: THREE.WebGLRenderer, models: THREE.BufferGeometry[], map: THREE.Texture) {
    const camera = new THREE.OrthographicCamera(-FRAME / 2, FRAME / 2, FRAME - 0.04, -0.04, 0.1, 20);
    camera.position.set(0, 0, 10);
    const scene = new THREE.Scene();
    const before = renderer.getClearColor(new THREE.Color()).clone(), alpha = renderer.getClearAlpha();
    return [0, 1].map((k) => {
      const t = new THREE.WebGLRenderTarget(CELL * models.length, CELL, {
        type: k ? THREE.UnsignedByteType : THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 2, samples: 4,
      });
      const m = new THREE.ShaderMaterial({
        uniforms: { map: { value: map } }, side: THREE.DoubleSide,
        vertexShader: 'attribute vec3 color; varying vec2 vUv; varying vec3 vC, vN; void main() { vUv = uv; vC = color; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec3 vC, vN;
          void main() { vec4 t = texture2D(map, vUv); t.a *= 1.0 + (abs(vUv.x * ${COLUMNS}.0 - ${COLUMN.pine}.5) < 0.5 ? 0.20 : 0.28) * max(0.0, log2(max(fwidth(vUv.y) * ${SIZE}.0, 1.0))); if (t.a < 0.42) discard; gl_FragColor = vec4(${k ? 'normalize(vN) * 0.5 + 0.5' : 't.rgb * vC'}, 1.0); }`,
      });
      renderer.setRenderTarget(t);
      models.forEach((g, i) => {
        const mesh = new THREE.Mesh(g, m), c = new THREE.Color(0.5, 0.75, 0.5);
        if (!k) { const a = g.attributes.color; c.fromBufferAttribute(a, a.count - 1).multiplyScalar(0.35); }
        t.viewport.set(CELL * i, 0, CELL, CELL); t.scissor.set(CELL * i, 0, CELL, CELL); t.scissorTest = true;
        renderer.setRenderTarget(t);
        renderer.setClearColor(c, 0);
        scene.add(mesh);
        renderer.render(scene, camera);
        scene.remove(mesh);
      });
      renderer.setRenderTarget(null);
      renderer.setClearColor(before, alpha);
      m.dispose();
      return t.texture;
    });
  }

  update(eye: THREE.Vector3) {
    this.eye.value.copy(eye);
    const swap = this.swap.value;
    for (const t of this.tiles) {
      const d = Math.hypot(t.x - eye.x, t.z - eye.z), k = t.small ? 0.35 : 1;
      t.near.visible = d < swap * 1.15 + 57;
      t.far.visible = d > swap * 0.85 - 57 && d < this.farDistance * k;
    }
  }
}
