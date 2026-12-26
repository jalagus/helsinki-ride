// Trees and bushes where the city's tree register and the forests say.
// Close ones are full models, with finer twigs right beside the viewer. Further
// away each becomes a picture of the very same model, taken at start-up from
// eight sides with its colours and surface directions, so light and shadow stay
// right. One look melts into the next over some metres.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { World } from './data';
import { COLUMN, COLUMNS, foliageTexture, LEAFY, SIZE } from './foliage';
import type { SurfaceUniforms } from './surfaces';
import { LAYER, SURFACE_GLSL } from './textures';
import type { Terrain } from './terrain';
import { shapeOf, treeModel, VARIANTS } from './treeModels';

const MODELS = VARIANTS.flatMap(([kind, n]) => Array.from({ length: n }, (_, variant) => ({ kind, variant })));
/** Width of the square each picture covers, in tree heights. */
const FRAME = 1.12;
const CELL = 448;
/** Sides each model is photographed from, over half a turn; the other half is the same mirrored. */
const VIEWS = 4;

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

/** An even pattern of dots that moves from frame to frame, 0 to 1. */
const DOTS = `float dots(vec2 g) { g += 5.588238 * floor(fract(uTime * 7.0) * 61.0); return fract(52.9829189 * fract(dot(g, vec2(0.06711056, 0.00583715)))); }`;
/** One look melts into the next: the same dots that show the one (`vShare` of them) are left out of the other. */
const MELT = (keep: boolean) => `
  #if defined( GRAIN ) && ! defined( ALPHA_TO_COVERAGE )
    if (${keep ? 'dots(gl_FragCoord.yx + 47.0) >= vShare' : 'dots(gl_FragCoord.yx + 47.0) < vShare'}) discard;
  #else
    if (${keep ? 'vShare < 0.5' : 'vShare >= 0.5'}) discard;
  #endif`;
/** A broad crown takes the sky from its own trunk, the more the nearer to the leaves: lit alike from foot to crown, a birch shone white in the deepest shade and seemed cut off where its leaves began. */
const UNDER = `float under(int kind, float up) { return kind < 3 || up > 8.0 ? 1.0 : mix(0.80, 0.30, smoothstep(0.02, 0.30, up)); }`;
/** The same for shade, whose dots stay where they are: the blur of the shadow evens them out. `model` or else its picture. */
const SHADE = (model: boolean) => `
  { float dot_ = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (${model ? 'dot_ >= vShare' : 'dot_ < 1.0 - vShare'}) discard; }`;
/** Leaves right before the eye dissolve, and the twigs that carry them: a branch low over the way would otherwise hide the rider from the camera behind them.
 *  Trunks never do, nor what grows no higher than a hedge: one would look into it. */
const ROOM = `
  #if defined( GRAIN ) && defined( LEAFY )
    if (vBark.w > 8.0) { float room = vOver > 1.9 ? uRoom : min(uRoom, 0.7), seen = smoothstep(room * 0.55, room, length(vViewPosition));
      #ifdef ALPHA_TO_COVERAGE
        if (seen < 0.5) discard;
      #else
        if (dots(gl_FragCoord.yx + 23.0) >= seen) discard;
      #endif
    }
  #endif`;
const GRAINY = `
  #if defined( USE_ALPHATEST ) && defined( GRAIN ) && ! defined( ALPHA_TO_COVERAGE )
    { float soft = clamp((diffuseColor.a - alphaTest) / max(fwidth(diffuseColor.a), 1e-4) + 0.5, 0.0, 1.0); soft = mix(soft, min(1.0, diffuseColor.a * 1.35), gFeather); if (soft <= dots(gl_FragCoord.xy)) discard; }
  #else
    #include <alphatest_fragment>
  #endif`;

/** Kinds that need not be seen from afar. */
const LOW = ['bush', 'hedge', 'log'];
interface Plant { x: number; z: number; h: number; wide: number; /** 0: as wide. */ deep: number; turn: number; model: number }

/** Plants of one model in one square. Only those within reach of the viewer are handed to the graphics card, nearest ones first. */
class Batch {
  private all: Float32Array; private tints: Float32Array; private held = ''; private cast = 0;

  constructor(readonly mesh: THREE.InstancedMesh, private list: Plant[]) {
    this.all = mesh.instanceMatrix.array.slice() as Float32Array; this.tints = mesh.instanceColor!.array.slice() as Float32Array;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; mesh.visible = false;
    // Shade further off comes from the pictures.
    let seen = 0; mesh.onBeforeShadow = () => { seen = mesh.count; mesh.count = this.cast; }; mesh.onAfterShadow = () => { mesh.count = seen; };
  }

  /** Keep what is within `reach` of the eye; the first of them, within `shade`, cast shadows. */
  hold(eye: THREE.Vector3, reach: number, shade: number) {
    const far = this.list.map((p) => Math.hypot(p.x - eye.x, p.z - eye.z)), near = far.flatMap((d, i) => (d < Math.max(reach, shade) ? [i] : [])).sort((a, b) => far[a] - far[b]);
    this.cast = near.filter((i) => far[i] < shade).length;
    const { mesh } = this, key = near.join(); mesh.count = near.length; mesh.visible = near.length > 0;
    if (key === this.held || !near.length) return;
    this.held = key;
    near.forEach((from, to) => { mesh.instanceMatrix.array.set(this.all.subarray(from * 16, from * 16 + 16), to * 16); mesh.instanceColor!.array.set(this.tints.subarray(from * 3, from * 3 + 3), to * 3); });
    for (const [a, n] of [[mesh.instanceMatrix, 16], [mesh.instanceColor!, 3]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, near.length * n); a.needsUpdate = true; }
  }
}

export class Plants {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  private eye = { value: new THREE.Vector3() };
  private swap = { value: 80 };
  private close = { value: 27 };
  /** Leaves nearer to the eye than this dissolve: metres. */
  readonly room = { value: 1 };
  /** Up to where models give shade; beyond it their pictures do, and between the two both, in shares. */
  private shade = { value: 80 };
  private near: { x: number; z: number; mesh: Batch; close: Batch }[] = [];
  /** Where the eye was when the plants within reach were last chosen. */
  private chosen = new THREE.Vector3(1e9, 0, 0);
  private far: { x: number; z: number; mesh: THREE.InstancedMesh; small: boolean }[] = [];
  farDistance = 1500;
  /** Woods are dense, so pictures take over before this distance: at that size they look the same. */
  set nearDistance(d: number) { this.swap.value = d * 0.5; this.shade.value = Math.min(d * 0.5, 40); this.close.value = d < 40 ? 0 : d * 0.13; this.chosen.x = 1e9; }

  constructor(world: World, terrain: Terrain, renderer: THREE.WebGLRenderer, surfaces: SurfaceUniforms) {
    const { colour: texture, facing } = foliageTexture();
    const models = MODELS.map((m) => treeModel(m.kind, m.variant)), fine = MODELS.map((m) => treeModel(m.kind, m.variant, true));
    const pictures = this.photograph(renderer, models, texture);
    const near = this.nearMaterials(texture, facing, surfaces), far = this.farMaterials(pictures, surfaces.uSun);
    this.looks = [near.look, near.close, far.look];
    for (const m of this.looks) m.defines = { ...m.defines, GRAIN: '' };

    const size = 80, cells = new Map<string, Plant[]>(), first = Object.fromEntries(VARIANTS.map(([kind]) => [kind, MODELS.findIndex((m) => m.kind === kind)]));
    const add = (p: Plant) => { const key = `${Math.floor(p.x / size)},${Math.floor(p.z / size)}`, list = cells.get(key); if (list) list.push(p); else cells.set(key, [p]); };
    for (const t of world.trees) {
      const [x, z, kind, h] = t, { variant, wide } = shapeOf(t);
      add({ x, z, h, wide, deep: 0, turn: Math.abs(Math.sin(x * 91.7 + z * 47.3)) * 6.283, model: first[kind] + variant });
    }
    // Hedges are clipped pieces set end to end.
    for (const b of world.barriers) if (b.k === 'hedge') for (let i = 1; i < b.p.length; i++) {
      const [ax, az] = b.p[i - 1], [bx, bz] = b.p[i], h = Math.min(2, b.h ?? 1.1), long = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(long / Math.max(0.6, h * 0.8)));
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; add({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, h: h * (1 + 0.025 * Math.sin(k * 7.7)), wide: (long / n) * 1.04, deep: Math.min(0.9, h * 0.85 + 0.1), turn: Math.atan2(az - bz, bx - ax) + (k % 2 ? Math.PI : 0), model: first.hedge }); }
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), lean = new THREE.Quaternion(), along = new THREE.Vector3(0, 0, 1), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color(), quad = new THREE.PlaneGeometry(FRAME, FRAME).translate(0, FRAME / 2 - 0.04, 0);
    const plant = (geometry: THREE.BufferGeometry, look: THREE.Material, list: Plant[]) => {
      const mesh = new THREE.InstancedMesh(geometry, look, list.length);
      list.forEach(({ x, z, h, wide, deep, turn, model }, n) => {
        const s = Math.abs(Math.sin(x * 91.7 + z * 47.3)); q.setFromAxisAngle(up, turn);
        let y = terrain.ground(x, z) - 0.05;
        if (model === first.log) {
          // Both ends rest on the ground.
          const u = Math.cos(turn) * h * 0.4, v = -Math.sin(turn) * h * 0.4, a = terrain.ground(x - u, z - v), b = terrain.ground(x + u, z + v); y = (a + b) / 2 - 0.03;
          q.multiply(lean.setFromAxisAngle(along, Math.atan2(b - a, h * 0.8)));
        }
        mesh.setMatrixAt(n, m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(wide, h, deep || wide)));
        mesh.setColorAt(n, tint.setHSL(0.10 + ((s * 100) % 1) * 0.18, 0.26, 0.70 + ((s * 1000) % 1) * 0.20));
      });
      mesh.computeBoundingSphere(); mesh.receiveShadow = true; this.group.add(mesh);
      return mesh;
    };
    for (const [key, all] of cells) {
      const [i, j] = key.split(',').map(Number), x = (i + 0.5) * size, z = (j + 0.5) * size;
      for (const k of new Set(all.map((p) => p.model))) {
        const list = all.filter((p) => p.model === k), mesh = plant(models[k], near.look, list), close = plant(fine[k], near.close, list);
        // The plainer model also gives the shade of the finer one.
        mesh.castShadow = true; mesh.customDepthMaterial = near.shadow;
        this.near.push({ x, z, mesh: new Batch(mesh, list), close: new Batch(close, list) });
      }
      for (const small of [false, true]) {
        const list = all.filter((p) => LOW.includes(MODELS[p.model].kind) === small); if (!list.length) continue;
        const g = new THREE.BufferGeometry(); g.setIndex(quad.index); for (const n of ['position', 'normal', 'uv']) g.setAttribute(n, quad.attributes[n]);
        g.setAttribute('aModel', new THREE.InstancedBufferAttribute(Float32Array.from(list, (p) => p.model), 1));
        const mesh = plant(g, far.look, list); mesh.castShadow = true; mesh.customDepthMaterial = far.shadow;
        this.far.push({ x, z, mesh, small });
      }
    }
  }

  /** Shared by the look and the shadow of each kind of model, so shadows match what is seen. */
  private hook(material: THREE.Material, begin: string, melt = '', extra: (s: THREE.WebGLProgramParametersWithUniforms) => void = () => {}) {
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: this.time, uEye: this.eye, uSwap: this.swap, uClose: this.close, uShade: this.shade, uRoom: this.room });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          uniform float uTime, uSwap, uClose, uShade; uniform vec3 uEye; varying float vShare;
          // Each plant changes at its own distance, so a whole row never switches at once.
          float ownWay(vec3 at) { return 0.85 + 0.3 * fract(at.x * 7.31 + at.z * 3.17); }
          /** Share of the shade that the model gives; its picture gives the rest. */
          float shades(vec3 at) { float s = uShade * ownWay(at); return smoothstep(s, s * 0.82, distance(at.xz, uEye.xz)); }
          /** Shares of the picture and of the fine model in what is seen. */
          float asPicture(vec3 at) { float s = uSwap * ownWay(at); return smoothstep(s * 0.94, s * 1.04, distance(at.xz, uEye.xz)); }
          float asFine(vec3 at) { float s = uClose * ownWay(at) + 0.001; return smoothstep(s, s * 0.82, distance(at.xz, uEye.xz)); }`)
        .replace('#include <begin_vertex>', begin);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uTime, uRoom; varying float vShare; float gFeather = 0.0; ${DOTS}`).replace('#include <alphatest_fragment>', melt + ROOM + GRAINY);
      extra(s);
    };
    material.customProgramCacheKey = () => begin + melt;
    return material;
  }

  /** Smooth the edges of leaves in the graphics card's own samples, or, without those, by grain that the blending of frames averages out. */
  set grain(on: boolean) { for (const m of this.looks) if (m.alphaToCoverage === on) { m.alphaToCoverage = !on; m.needsUpdate = true; } }
  private looks: THREE.Material[] = [];

  private nearMaterials(map: THREE.Texture, facing: THREE.Texture, surfaces: SurfaceUniforms) {
    const begin = `vec3 transformed = position;
      vec3 at = instanceMatrix[3].xyz; float ph = at.x * 0.13 + at.z * 0.17, tall = length(instanceMatrix[1].xyz);
      float gust = 0.6 + 0.4 * sin(uTime * 0.35 + ph * 0.4);
      transformed.xz += vec2(sin(uTime * 1.1 + ph), cos(uTime * 0.9 + ph)) * 0.006 * gust * position.y * position.y;
      transformed += vec3(sin(uTime * 2.9 + position.y * 40.0 + ph), sin(uTime * 3.7 + position.x * 50.0 + ph), cos(uTime * 3.1 + position.z * 45.0)) * SOFT * gust * 0.022 / tall;
      GONE`;
    const sharpen = `diffuseColor *= texture2D(map, vMapUv, -0.8); // sharper copies: frames are blended
      // Small copies of the texture average the gaps away; lift alpha so crowns do not thin out.
      // Pine needles stay loose, or their tufts would close up into leaves.
      float loose = 1.0 + (abs(vMapUv.x * ${COLUMNS}.0 - ${COLUMN.pine}.5) < 0.5 ? 0.20 : 0.28) * max(0.0, log2(max(fwidth(vMapUv.y) * ${SIZE}.0, 1.0)) - 0.8);
      // Brushes of needles too small to see one by one have no edge: they thin out into the air.
      gFeather = vMapUv.x * ${COLUMNS}.0 > ${COLUMN.spruce}.0 && vMapUv.x * ${COLUMNS}.0 < ${COLUMN.pine + 1}.0 ? 0.85 * smoothstep(0.8, 2.2, log2(max(fwidth(vMapUv.y) * ${SIZE}.0, 1.0))) : 0.0;
      diffuseColor.a *= mix(loose, 1.0, gFeather);`;
    const make = (fine: boolean) => {
    const look = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.72, envMapIntensity: 0.85 }); look.defines = { ...look.defines, LEAFY: '' };
    this.hook(look, begin.replace('SOFT', 'aSoft').replace('GONE', fine ? 'vShare = asFine(at); if (vShare <= 0.0) transformed = vec3(0.0);' : 'vShare = max(asPicture(at), asFine(at)); if (vShare >= 1.0) transformed = vec3(0.0);'), MELT(fine), (s) => {
      Object.assign(s.uniforms, surfaces, { uFacing: { value: facing } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSoft; attribute vec4 aBark; varying float vSoft; varying vec4 vBark; varying vec2 vRound; varying vec3 vW; flat varying float vOwn; varying float vOver;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvSoft = aSoft;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vW = (instanceMatrix * vec4(transformed, 1.0)).xyz; vOver = vW.y - at.y; vOwn = fract(sin(dot(at.xz, vec2(12.99, 78.23))) * 4375.5);
          // Metres round and up the wood. On a trunk vRound has the way round it, and the width of the pattern, which has to go round a whole number of times.
          { float wide = length(instanceMatrix[0].xyz), round_ = 6.2832 * abs(aBark.w) * wide; vRound = vec2(round_, aBark.w < 0.0 ? (aBark.z > 2.5 ? 0.8 : aBark.z > 1.5 ? 0.6 : 0.9) : 0.0);
            vBark = vec4(aBark.w < 0.0 ? aBark.x : aBark.x * round_, aBark.y * tall + vOwn * 7.0, aBark.z, aBark.w < 0.0 ? aBark.y : 9.0); if (aSoft > 0.5) vBark.z = tall; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vSoft; varying vec4 vBark; varying vec2 vRound; varying vec3 vW; flat varying float vOwn; varying float vOver; uniform sampler2D uFacing; ${SURFACE_GLSL}
          float gLit = 1.0, gOpen = 1.0, gRough = 0.95; vec3 gFace; ${UNDER}`)
        // After the tint, which is meant for leaves: bark brings its own colours.
        .replace('#include <map_fragment>', `${sharpen}
          // Leaves right before the camera melt away, or a branch would hide the rider.
          // So do sprays seen from the edge, which would show that they are flat.
          if (vSoft > 0.5) { float clear_ = (vBark.z > 3.2 ? smoothstep(1.0, 3.6, length(vViewPosition)) : smoothstep(0.3, 1.1, length(vViewPosition))) * smoothstep(0.04, 0.30, abs(dot(normalize(cross(dFdx(vW), dFdy(vW))), normalize(vW - cameraPosition))));
            #if defined( GRAIN ) && ! defined( ALPHA_TO_COVERAGE )
              if (clear_ <= dots(gl_FragCoord.yx + 31.7)) discard;
            #else
              diffuseColor.a *= clear_;
            #endif
          }`).replace('#include <color_fragment>', `#include <color_fragment>
          {
            // Directions across and up the surface, from how the picture lies on it.
            bool wood = vSoft < 0.5; vec3 N = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz), e1 = dFdx(vW), e2 = dFdy(vW), r1 = cross(e2, N), r2 = cross(N, e1);
            vec2 p = wood ? vBark.xy : vMapUv, px = dFdx(p), py = dFdy(p);
            // The number of times is chosen here: chosen at the corners, it would shear the bark wherever two rings of a tapering trunk differ. One number melts into the next.
            if (wood && vRound.y > 0.0) {
              float times = vRound.x / vRound.y, melt_ = 0.5;
              #ifdef GRAIN
                melt_ = 0.5 + 0.16 * (dots(gl_FragCoord.xy + 11.3) - 0.5);
              #endif
              px.x *= vRound.x; py.x *= vRound.x; p.x *= max(1.0, floor(times + melt_)) * vRound.y;
            } vec3 T = normalize(r1 * px.x + r2 * py.x + vec3(1e-9)), B = normalize(r1 * px.y + r2 * py.y + vec3(1e-9)); float away = length(vW - cameraPosition);
            vec4 leaf = texture2D(uFacing, vec2(vMapUv.x * ${(COLUMNS / LEAFY).toFixed(3)}, vMapUv.y));
            if (wood) {
              vec3 eye = (vW - cameraPosition) / away, e = vec3(dot(eye, T), dot(eye, B), max(-dot(eye, N), 0.02)), sun = vec3(dot(uSun, T), dot(uSun, B), dot(uSun, N));
              int kind = int(vBark.z + 0.5); vec2 still = vec2(-1.0); float up = vBark.w;
              int skin = kind == 0 ? ${LAYER.barkPine} : kind == 1 ? ${LAYER.barkFlake} : kind == 2 ? ${LAYER.barkScale} : kind == 3 ? ${LAYER.barkRidge} : ${LAYER.barkBirch};
              Surf s = readSurface(skin, p, px, py, e, sun, away, still);
              // Pines turn orange and thin-skinned higher up, plate by plate. Old birches are black and furrowed at the foot.
              if (kind == 0 && up > 0.26 || kind == 4 && up < 0.12) {
                Surf t = readSurface(kind == 0 ? ${LAYER.barkFlake} : ${LAYER.barkRidge}, p, px, py, e, sun, away, still); if (kind == 4) t.colour *= vec3(0.62, 0.60, 0.58);
                float k = kind == 0 ? smoothstep(-0.05, 0.05, (up - 0.44) * 2.6 + 0.45 - s.height) : smoothstep(-0.06, 0.06, 0.62 - up * 11.0 - 0.55 * t.colour.r - 0.5 * s.colour.r + 0.12 * sin(p.x * 15.7 + vOwn * 9.0));
                s.colour = mix(s.colour, t.colour, k); s.normal = mix(s.normal, t.normal, k); s.lit = mix(s.lit, t.lit, k); s.open = mix(s.open, t.open, k); s.rough = mix(s.rough, t.rough, k);
              }
              // With the nose to the trunk: the same bark again, six times smaller, as its grain.
              float nose = smoothstep(2.2, 0.5, away);
              if (nose > 0.0) {
                vec2 k = 6.0 / SPAN[skin].xy; vec3 at = vec3((p + s.shift) * k, float(skin)); vec4 g = textureGrad(uColour, at, px * k, py * k); vec2 n = textureGrad(uRelief, at, px * k, py * k).xy * 2.0 - 1.0;
                s.colour *= mix(1.0, 0.62 + 0.70 * g.a, nose); s.normal = normalize(s.normal + vec3(n * 0.55 * nose, 0.0));
              }
              // Grown birches are greyer than their bark seen by itself: lichen and dust, and less of the white the higher up it is hidden.
              vec3 c = s.colour * (0.86 + 0.28 * vOwn) * (up > 8.0 ? 0.70 : kind == 4 ? mix(0.80, 0.62, smoothstep(0.05, 0.40, up)) : 1.0);
              // Green algae low down, mostly on the shaded side, and thin twigs darker than the trunk.
              c = mix(c, c * vec3(0.66, 0.86, 0.42), smoothstep(0.10, 0.0, up) * smoothstep(0.75, 0.25, s.height) * (0.35 + 0.45 * smoothstep(0.3, -0.6, -N.z)));
              diffuseColor.rgb = c; gRough = s.rough; gLit = s.lit; gOpen = mix(1.0, s.open, 0.9) * under(kind, up); gFace = normalize(N * s.normal.z + T * s.normal.x * 1.2 + B * s.normal.y * 1.2);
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
    return look;
    };
    const shadow = this.hook(new THREE.MeshDepthMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide }), begin.replace('SOFT', '0.0').replace('GONE', 'vShare = shades(at); if (vShare <= 0.0) transformed = vec3(0.0);'), SHADE(true));
    return { look: make(false), close: make(true), shadow };
  }

  private farMaterials([colour, direction]: THREE.Texture[], sun: { value: THREE.Vector3 }) {
    // Turned to face whoever is looking, which is the sun when shadows are drawn, and shown from the side it is seen from.
    const begin = `vec3 at = instanceMatrix[3].xyz;
      vec3 toward = projectionMatrix[2][3] == 0.0 ? vec3(viewMatrix[0][2], 0.0, viewMatrix[2][2]) : vec3(uEye.x - at.x, 0.0, uEye.z - at.z); toward = normalize(toward + vec3(0.0, 0.0, 1e-4)); vec3 side = vec3(toward.z, 0.0, -toward.x);
      vec3 local = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), 1.0);
      vShare = SHARE;
      vec3 transformed = vShare <= 0.0 ? vec3(0.0) : side * local.x + vec3(0.0, local.y, 0.0);
      // Two sides, and how far it has turned from the one to the other.
      float turn = atan(dot(toward, normalize(instanceMatrix[0].xyz)), dot(toward, normalize(instanceMatrix[2].xyz))) * ${(VIEWS / Math.PI).toFixed(5)} + ${(VIEWS * 2).toFixed(1)}, part = fract(turn);
      vPick = vec3(mod(floor(turn), ${(VIEWS * 2).toFixed(1)}), mod(floor(turn) + 1.0, ${(VIEWS * 2).toFixed(1)}), smoothstep(0.38, 0.62, part)); vModel = aModel; vSpot = uv;`;
    const pars = 'attribute float aModel; flat varying float vModel; flat varying vec3 vPick; varying vec2 vSpot;';
    const spot = `flat varying float vModel; flat varying vec3 vPick; varying vec2 vSpot;
      vec2 spot(bool back, float view) { return vec2((vModel + (back ? 1.0 - vSpot.x : vSpot.x)) / ${MODELS.length}.0, (mod(view, ${VIEWS}.0) + vSpot.y) / ${VIEWS}.0); }`;
    const project = `vec4 mvPosition = viewMatrix * vec4(at + transformed, 1.0); gl_Position = projectionMatrix * mvPosition;`;
    const look = new THREE.MeshStandardMaterial({ map: colour, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.75 });
    this.hook(look, begin.replace('SHARE', 'asPicture(at)'), MELT(true), (s) => {
      s.uniforms.uDirection = { value: direction }; s.uniforms.uSunward = sun;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform vec3 uSunward; varying vec3 vSide; ${pars}`).replace('#include <project_vertex>', `${project} vSide = side;`)
        .replace('#include <worldpos_vertex>', `vec4 worldPosition = vec4(at + transformed, 1.0);
          // The picture that casts the shadow faces the sun and cuts through this one: half the crown would lie in its own shade, with a straight edge down the middle.
          // So shade is asked for just before that picture, further up the same ray.
          { float level = max(length(uSunward.xz), 0.2); worldPosition.xyz += uSunward * max(0.0, 0.6 - dot(transformed.xz, uSunward.xz) / level) / level; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSide; uniform sampler2D uDirection; ${spot}`)
        .replace('#include <map_fragment>', `float view = dots(gl_FragCoord.xy + 23.0) < vPick.z ? vPick.y : vPick.x; bool back = view > ${VIEWS}.0 - 0.5; vec2 at = spot(back, view), px = dFdx(vSpot) * vec2(${(0.57 / MODELS.length).toFixed(5)}, ${(0.57 / VIEWS).toFixed(5)}), py = dFdy(vSpot) * vec2(${(0.57 / MODELS.length).toFixed(5)}, ${(0.57 / VIEWS).toFixed(5)});
          { vec4 t = textureGrad(map, at, px, py); t.rgb *= t.rgb; diffuseColor *= vec4(t.rgb * mix(vec3(1.0), vec3(0.94, 1.04, 0.66), smoothstep(1.0, 1.25, t.g / max(t.r, 1e-3))), t.a); } // light sent on from leaf to leaf grows greener
          diffuseColor.a *= 1.0 + 0.22 * max(0.0, log2(max(fwidth(vSpot.y) * ${CELL}.0, 1.0)) - 0.8);`)
        .replace('#include <normal_fragment_begin>', `vec4 nd = textureGrad(uDirection, at, px, py); vec3 nl = nd.xyz * 2.0 - 1.0; if (back) nl.x = -nl.x;
          vec3 toward = cross(vSide, vec3(0.0, 1.0, 0.0));
          vec3 normal = normalize((viewMatrix * vec4(vSide * nl.x + vec3(0.0, nl.y, 0.0) + toward * nl.z, 0.0)).xyz), nonPerturbedNormal = normal; float faceDirection = 1.0;`)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.18; material.specularColorBlended *= 0.18;')
        // A flat picture casts no shade on itself, so the shade of leaves on leaves is put in here, to match the model.
        .replace('#include <lights_fragment_begin>', THROUGH('0.7', '(0.24 + 0.40 * smoothstep(0.1, 0.95, dot(geometryNormal, directLight.direction)))'))
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= 0.64;');
    });
    const shadow = this.hook(new THREE.MeshDepthMaterial({ map: colour, alphaTest: 0.4, side: THREE.DoubleSide }), begin.replace('SHARE', '1.0 - shades(at)'), SHADE(false), (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${pars}`).replace('#include <project_vertex>', project);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${spot}`).replace('#include <map_fragment>', `float view = vPick.z > 0.5 ? vPick.y : vPick.x; diffuseColor.a *= texture2D(map, spot(view > ${VIEWS}.0 - 0.5, view)).a;`);
    });
    return { look, shadow };
  }

  /** Take pictures of every model from its sides: one of its colours (square roots, so that few bits do), one of its surface directions. */
  private photograph(renderer: THREE.WebGLRenderer, models: THREE.BufferGeometry[], map: THREE.Texture) {
    const camera = new THREE.OrthographicCamera(-FRAME / 2, FRAME / 2, FRAME - 0.04, -0.04, 0.1, 20);
    camera.position.set(0, 0, 10);
    const scene = new THREE.Scene(), before = renderer.getClearColor(new THREE.Color()).clone(), alpha = renderer.getClearAlpha();
    // Each is drawn twice as large first and then halved.
    const large = new THREE.WebGLRenderTarget(CELL * 2, CELL * 2, { samples: 4 });
    const copy = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { map: { value: large.texture } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = texture2D(map, vUv); }', depthTest: false, depthWrite: false }));
    const out = [0, 1].map((k) => {
      const t = new THREE.WebGLRenderTarget(CELL * models.length, CELL * VIEWS, { minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
      const m = new THREE.ShaderMaterial({
        uniforms: { map: { value: map } }, side: THREE.DoubleSide,
        vertexShader: `attribute vec3 color; attribute float aSoft; attribute vec4 aBark; varying float vUnder; ${UNDER} varying vec2 vUv; varying vec3 vC, vN, vP; varying float vSoft; void main() { vUv = uv; vC = color; vSoft = aSoft; vUnder = aSoft < 0.5 && aBark.w < 0.0 ? under(int(aBark.z + 0.5), aBark.y) * (aBark.z > 3.5 ? 0.85 : 1.0) : 1.0; vN = mat3(modelViewMatrix) * normal; vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * p; }`,
        fragmentShader: `uniform sampler2D map; varying float vUnder; varying vec2 vUv; varying vec3 vC, vN, vP; varying float vSoft;
          void main() { vec4 t = texture2D(map, vUv); t.a *= 1.0 + (abs(vUv.x * ${COLUMNS}.0 - ${COLUMN.pine}.5) < 0.5 ? 0.20 : 0.28) * max(0.0, log2(max(fwidth(vUv.y) * ${SIZE}.0, 1.0))); if (t.a < 0.42 || vSoft > 0.5 && abs(normalize(cross(dFdx(vP), dFdy(vP))).z) < 0.15) discard; gl_FragColor = vec4(${k ? 'normalize(vN) * 0.5 + 0.5' : 'sqrt(t.rgb * vC * vUnder)'}, 1.0); }`,
      });
      models.forEach((g, i) => {
        const mesh = new THREE.Mesh(g, m), c = new THREE.Color(0.5, 0.75, 0.5);
        if (!k) { const a = g.attributes.color; c.fromBufferAttribute(a, a.count - 1).multiplyScalar(0.35); c.setRGB(Math.sqrt(c.r), Math.sqrt(c.g), Math.sqrt(c.b)); }
        scene.add(mesh);
        for (let j = 0; j < VIEWS; j++) {
          mesh.rotation.y = -j * Math.PI / VIEWS;
          renderer.setRenderTarget(large); renderer.setClearColor(c, 0); renderer.clear(); renderer.render(scene, camera);
          t.viewport.set(CELL * i, CELL * j, CELL, CELL); t.scissor.copy(t.viewport); t.scissorTest = true;
          // Smaller copies once, when all are there.
          t.texture.generateMipmaps = i === models.length - 1 && j === VIEWS - 1;
          renderer.setRenderTarget(t); copy.render(renderer);
        }
        scene.remove(mesh);
      });
      m.dispose();
      return t.texture;
    });
    renderer.setRenderTarget(null); renderer.setClearColor(before, alpha); large.dispose(); copy.material.dispose(); copy.dispose();
    return out;
  }

  /** Pictures of trees outside the mapped area, as in the map but with the height of the ground at the end. */
  beyond(list: [number, number, World['trees'][number][2], number, number][]) {
    const quad = new THREE.PlaneGeometry(FRAME, FRAME).translate(0, FRAME / 2 - 0.04, 0), m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), tint = new THREE.Color(), kinds: number[] = [];
    const mesh = new THREE.InstancedMesh(quad, this.looks[2], list.length);
    list.forEach(([x, z, kind, h, y], n) => {
      const { variant, wide } = shapeOf([x, z, kind, h]), s = Math.abs(Math.sin(x * 91.7 + z * 47.3)); kinds.push(MODELS.findIndex((v) => v.kind === kind) + variant);
      mesh.setMatrixAt(n, m.compose(new THREE.Vector3(x, y - 0.1, z), q.setFromAxisAngle(up, s * 6.283), new THREE.Vector3(wide, h, wide)));
      mesh.setColorAt(n, tint.setHSL(0.10 + ((s * 100) % 1) * 0.18, 0.26, 0.70 + ((s * 1000) % 1) * 0.20));
    });
    quad.setAttribute('aModel', new THREE.InstancedBufferAttribute(Float32Array.from(kinds), 1)); mesh.computeBoundingSphere(); mesh.receiveShadow = true; mesh.renderOrder = 1.2;
    return mesh;
  }

  update(eye: THREE.Vector3) {
    this.eye.value.copy(eye);
    const swap = this.swap.value, close = this.close.value, shade = this.shade.value;
    if (this.chosen.distanceTo(eye) > 2) {
      // A few metres to spare until the next choice.
      this.chosen.copy(eye);
      for (const t of this.near) { const d = Math.hypot(t.x - eye.x, t.z - eye.z); t.mesh.hold(eye, d < swap * 1.2 + 60 ? swap * 1.2 + 2.5 : 0, d < shade * 1.15 + 60 ? shade * 1.15 + 2.5 : 0); t.close.hold(eye, close > 0 && d < close * 1.15 + 60 ? close * 1.15 + 2.5 : 0, 0); t.mesh.mesh.renderOrder = t.close.mesh.renderOrder = 1 + d / 1e4; }
      // Drawn after everything solid and from near to far, so that leaves behind other leaves cost little.
      for (const t of this.far) t.mesh.renderOrder = 1.01 + Math.hypot(t.x - eye.x, t.z - eye.z) / 1e4;
    }
    for (const t of this.far) { const d = Math.hypot(t.x - eye.x, t.z - eye.z); t.mesh.visible = d > Math.min(swap * 0.94, shade * 0.82) * 0.85 - 57 && d < this.farDistance * (t.small ? 0.2 : 1); }
  }
}
