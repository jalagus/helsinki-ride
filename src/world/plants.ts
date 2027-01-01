// Trees and bushes where the city's tree register and the forests say.
// Close ones are full models, with finer twigs right beside the viewer. Further
// away each becomes a picture of the very same model, taken at start-up from
// eight sides with its colours and surface directions, so light and shadow stay
// right. One look melts into the next over some metres.
import { FLAG, named } from '../draw/kinds';
import { begin, type Later, type Parts as Slices } from './parts';
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { World } from './data';
import { grow, placeTable, ROW, twigMesh, twigOf, type Parts } from './crowns';
import { COLUMN, COLUMNS, foliageTexture, LEAFY, SIZE } from './foliage';
import { sending } from './slim';
import { Nearby } from './smallParts';
import { THROUGH_LEAVES } from './sunShadow';
import type { SurfaceUniforms } from './surfaces';
import { LAYER, SURFACE_GLSL } from './textures';
import type { Terrain } from './terrain';
import { mirrored } from './waterMirror';
import { shapeOf, treeModel, VARIANTS } from './treeModels';
import type { TreesAhead } from './treesAhead';

export const MODELS = VARIANTS.flatMap(([kind, n]) => Array.from({ length: n }, (_, variant) => ({ kind, variant })));
/** Width of the square each picture covers, in tree heights. */
export const FRAME = 1.12;
export const CELL = 448;
/** Sides each model is photographed from, over half a turn; the other half is the same mirrored. */
export const VIEWS = 4;
/** Depth in the pictures, in tree heights before and behind the trunk. */
export const DEEP = 0.6;

/** Sun on leaves: they are thin, and what shines through one side of a leaf adds to what the other gives back. Measured against photos of wood edges in summer, whose sunlit leaves are as bright as dry asphalt. */
const SUNLIT = 'vec3(2.08, 1.92, 1.66)';
/** Light lost per metre of crown, red, green and blue: leaves let green and yellow through and keep the blue. */
const DIM = 'vec3(0.62, 0.46, 1.25)';
/** Sunlight glowing through leaves, and light wrapping around soft crowns. `lit` is the share of sun that reaches the surface.
 *  `deep` is the light that has come through the leaves in front, if known: else the shadow answers for it, which puts the glow out wherever another leaf is in the way. */
export const THROUGH = (amount: string, lit = '1.0', deep = '') => {
  const chunk = THREE.ShaderChunk.lights_fragment_begin, at = chunk.indexOf('#if ( NUM_SUN_LIGHTS > 0 )'), call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const start = chunk.indexOf(call, at), from = start + call.length;
  return `${chunk.slice(0, start)}vec3 whole = directLight.color; directLight.color *= ${lit};
    ${call}
    { float away = saturate(-dot(geometryNormal, directLight.direction) * 0.8 + 0.25), glow = pow(saturate(-dot(geometryViewDir, directLight.direction)), 3.0);
      ${deep ? '#if defined( GRAIN ) && ! defined( ALPHA_TO_COVERAGE )' : '#if 0'}
        // Inside a crown light comes from all sides, a little of it even on to the shaded side of leaves that look away.
        if (${amount} > 0.0) reflectedLight.directDiffuse += ${deep} * material.diffuseColor * vec3(1.15, 1.25, 0.45) * RECIPROCAL_PI * (0.10 + away * 0.46 + glow * 1.05) * ${amount};
      #else
        reflectedLight.directDiffuse += directLight.color * material.diffuseColor * vec3(1.15, 1.25, 0.45) * RECIPROCAL_PI * (away * 0.42 + glow * 0.75) * ${amount};
      #endif
    }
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
/** As in gpu/paint/trees.wgsl, which says why: bark of far trees in the mean colours of the `bark*` layers, and how much of `under` goes into a trunk. `WOOD_FAR`: how much sun bark takes there, as in gpu/lib/light.wgsl. */
/** How much darker the leaves of a picture are seen steeply from below, as in treePicture.wgsl. */
const BELOW = 0.30;
/** Sprays of spruce, as `sprayAt` in leaf.wgsl, and how much their alpha is lifted in each smaller copy, in their shade as well: they are open, and would let the sun through the crown. */
const DENSE = 0.12, SPRAY = `(vMapUv.y < 0.5 && vMapUv.x * ${COLUMNS}.0 < ${COLUMN.bark}.0 && mod(vMapUv.x * ${COLUMNS}.0, ${COLUMN.unit}.0) >= 0.5 && mod(vMapUv.x * ${COLUMNS}.0, ${COLUMN.unit}.0) < 1.0)`;
const SKY = 0.90, WOOD_FAR = 0.90, BARKS = `vec3 barkOf(int kind, float up, vec3 t) {
  const vec3 BARE[5] = vec3[5](vec3(0.202, 0.161, 0.132), vec3(0.280, 0.170, 0.125), vec3(0.133, 0.109, 0.088), vec3(0.142, 0.130, 0.111), vec3(0.575, 0.550, 0.507));
  vec3 c = BARE[kind]; if (kind == 0) c = mix(c, BARE[1], smoothstep(0.28, 0.62, up)); if (kind == 4) c = mix(BARE[3] * 0.6, c, smoothstep(0.0, 0.05, up)) * mix(vec3(0.83), vec3(0.66, 0.65, 0.60), smoothstep(0.05, 0.40, up)); if (up > 8.0) c *= kind == 0 ? 0.36 : 0.58;
  return c * mix(vec3(1.0), vec3(0.90, 0.96, 0.84), smoothstep(0.10, 0.0, up)) * mix(vec3(1.0), t / (kind == 4 && up < 8.0 ? 0.58 : 0.34), 0.6);
}`;
const UNDER = `float under(int kind, float up) { return kind < 3 || up > 8.0 ? 1.0 : mix(0.80, 0.30, smoothstep(0.02, 0.30, up)); }`;
/** The same for the trunk of a spruce, in pictures only: close by the shade of every spray does it. */
const BOUGHS = `float boughs(float up) { return mix(0.80, 0.25, smoothstep(0.02, 0.14, up)); }`;
/** The same for shade, whose dots stay where they are: the blur of the shadow evens them out. `model` or else its picture. */
const SHADE = (model: boolean) => `
  { float dot_ = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (${model ? 'dot_ >= vShare' : 'dot_ < 1.0 - vShare'}) discard; }`;
/** Leaves right before the eye dissolve, and the twigs that carry them: a branch low over the way would otherwise hide the rider from the camera behind them.
 *  Trunks never do, nor what grows no higher than a hedge: one would look into it. */
const ROOM = `
  #if defined( GRAIN ) && defined( LEAFY )
    if (vBark.w > 8.0) { float room = mix(min(uRoom, 0.7), uRoom, smoothstep(1.4, 2.8, vOver)), seen = smoothstep(room * 0.55, room, length(vViewPosition));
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

/** Between these shares of the reach of close models half of the leaves shrink away and the others grow: on High between 4 and 6 m, on Ultra, where looks come first, between 15 and 19 m. */
const HALF = { high: [0.29, 0.43], ultra: [0.62, 0.80] };
/** Most plants of one model in one square that are shown with real leaves: the nearest ones. */
const ROOMY = 240;
/** Kinds that need not be seen from afar. */
const LOW = ['bush', 'hedge', 'log'];
interface Near { x: number; z: number; mesh: Batch; close: Batch; leaves?: Batch; half?: Batch; parts?: Parts }
interface Plant { x: number; z: number; h: number; wide: number; /** 0: as wide. */ deep: number; turn: number; model: number }

/** Plants of one model in one square. Only those within reach of the viewer are handed to the graphics card, nearest ones first. */
class Batch {
  private all: Float32Array; private tints: Float32Array; private held = ''; private cast = 0;

  constructor(readonly mesh: THREE.InstancedMesh, private list: Plant[], /** how many times it is drawn for each plant */ private per = 1, /** the same plants in another batch, whose numbers serve for both */ like?: Batch) {
    this.all = like?.all ?? (mesh.instanceMatrix.array.slice() as Float32Array); this.tints = like?.tints ?? (mesh.instanceColor!.array.slice() as Float32Array);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; mesh.visible = false;
    // Shade further off comes from the pictures.
    let seen = 0; mesh.onBeforeShadow = () => { seen = mesh.count; mesh.count = this.cast; }; mesh.onAfterShadow = () => { mesh.count = seen; };
  }

  /** Keep what is within `reach` of the eye and not nearer than `from`; the first of them, within `shade`, cast shadows. */
  hold(eye: THREE.Vector3, reach: number, shade: number, from = 0) {
    const far = this.list.map((p) => Math.hypot(p.x - eye.x, p.z - eye.z)), near = far.flatMap((d, i) => (d < Math.max(reach, shade) && d >= from ? [i] : [])).sort((a, b) => far[a] - far[b]).slice(0, this.mesh.instanceMatrix.count);
    this.cast = near.filter((i) => far[i] < shade).length;
    const { mesh } = this, key = near.join(); mesh.count = near.length * this.per; mesh.visible = near.length > 0;
    if (key === this.held || !near.length) return;
    this.held = key;
    near.forEach((from, to) => { mesh.instanceMatrix.array.set(this.all.subarray(from * 16, from * 16 + 16), to * 16); mesh.instanceColor!.array.set(this.tints.subarray(from * 3, from * 3 + 3), to * 3); });
    for (const [a, n] of [[mesh.instanceMatrix, 16], [mesh.instanceColor!, 3]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, near.length * n); a.needsUpdate = true; }
  }
}

/** See `Plants.flora`. */
export type Flora = ReturnType<typeof Plants.flora> extends Generator<undefined | true, infer T, void> ? T : never;

export class Plants {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  private eye = { value: new THREE.Vector3() };
  private swap = { value: 80 };
  private close = { value: 27 }; private half = { value: new THREE.Vector2() };
  /** Leaves nearer to the eye than this dissolve: metres. */
  readonly room = { value: 1 };
  /** Up to where models give shade; beyond it their pictures do, and between the two both, in shares. */
  private shade = { value: 80 };
  /** Where the twigs of the trees grown in crowns.ts sit. */
  private table = { value: null as THREE.Texture | null };
  private near: Near[] = [];
  /** Models and leaves, square by square, only round the viewer: further off a tree is a picture. The shapes stay, so only the lists of places go. */
  readonly woods = new Nearby(130, 200, 270, (o) => { const gone = new Set(o.children); this.near = this.near.filter((t) => !gone.has(t.mesh.mesh)); for (const m of o.children) (m as THREE.InstancedMesh).dispose(); });
  /** Where the eye was when the plants within reach were last chosen. */
  private chosen = new THREE.Vector3(1e9, 0, 0);
  private far: { x: number; z: number; mesh: THREE.InstancedMesh; small: boolean; of: string }[] = [];
  /** Bushes are drawn within a fifth of this. Trees are drawn wherever their block stands: the rough ones have gone from there, and a wood would be bare ground. */
  farDistance = 1500;
  /** Woods are dense, so pictures take over before this distance: at that size they look the same. */
  /** Looks into the depth of a pictured crown towards the sun: fewer on Medium and Low. */
  private readonly steps = { value: 6 };
  set nearDistance(d: number) { this.steps.value = d < 50 ? 3 : d < 70 ? 4 : 6; this.swap.value = d * 0.5; this.shade.value = Math.min(d * 0.5, 40); const lush = d > 100; this.close.value = d < 70 ? 0 : d * (lush ? 0.22 : 0.17); this.half.value.fromArray(lush ? HALF.ultra : HALF.high); this.chosen.x = 1e9; for (const { leaves } of this.near) if (leaves) { const g = leaves.mesh.geometry; g.setDrawRange(0, lush ? Infinity : (g.userData.lean as number)); } for (const t of this.near) if (t.parts) t.mesh.mesh.geometry.setDrawRange(...t.parts[d < 40 ? 'low' : d < 70 ? 'medium' : 'full']); }

  /** Models, leaves and pictures of all kinds of trees. They are the same everywhere and made once. */
  static *flora(renderer: THREE.WebGLRenderer, ahead?: TreesAhead) {
    const { colour: texture, facing } = foliageTexture(); yield;
    const grown = MODELS.map((m) => (twigOf(m.kind, m.variant) ? (ahead?.take(m.kind, m.variant) ?? grow(m.kind, m.variant)) : null)), models = MODELS.map((m, i) => grown[i]?.mid ?? treeModel(m.kind as 'log' | 'snag')), fine = MODELS.map((m, i) => grown[i]?.wood ?? treeModel(m.kind as 'log' | 'snag', true));
    const own = grown.filter((g) => g !== null), table = placeTable(own), twigs = (half: boolean) => grown.map((g) => g && twigMesh(g.twig, table.from[own.indexOf(g)], g.table.length / 16, half)), leaves = twigs(false), halves = twigs(true);
    for (const g of own) g.mid.setDrawRange(...g.parts.full);
    const all = new THREE.Group(); for (const g of [...models, ...fine, ...leaves, ...halves]) if (g) all.add(new THREE.Mesh(g)); yield* sending(renderer, all);
    return { texture, facing, grown, models, fine, leaves, halves, table: table.texture, pictures: Plants.photograph(renderer, models, texture) };
  }

  /** Without a world it begins empty, and `add` brings the trees of one block after another. */
  constructor(world: World | null, terrain: Terrain, surfaces: SurfaceUniforms, private flora: Flora, later?: Later) {
    this.table.value = flora.table; this.mats = { near: this.nearMaterials(flora.texture, flora.facing, surfaces), far: this.farMaterials(flora.pictures, surfaces.uSun) };
    const { near, far } = this.mats; this.looks = [near.look, near.close, near.leaves, far.look]; for (const m of this.looks) m.defines = { ...m.defines, GRAIN: '' };
    if (world) begin(this.add('', world, terrain), later);
  }
  private mats: { near: ReturnType<Plants['nearMaterials']>; far: ReturnType<Plants['farMaterials']> };
  /** The trees and hedges of a block go again. */
  remove(name: string) { this.woods.forget(name); this.far = this.far.filter((t) => { if (t.of !== name) return true; t.mesh.removeFromParent(); t.mesh.geometry.dispose(); t.mesh.dispose(); return false; }); }
  /** Trees and hedges in the world's metres; `terrain` too. */
  *add(name: string, world: Pick<World, 'trees' | 'barriers'>, terrain: Pick<Terrain, 'ground'>): Slices {
    const { grown, models, fine, leaves, halves } = this.flora, { near, far } = this.mats;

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
    const plant = (geometry: THREE.BufferGeometry, look: THREE.Material, all: Plant[], into: THREE.Object3D, most = all.length) => {
      const list = all.slice(0, most);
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
      mesh.computeBoundingSphere(); mesh.receiveShadow = true; into.add(mesh);
      return mesh;
    };
    for (const [key, all] of cells) {
      yield;
      const [i, j] = key.split(',').map(Number), x = (i + 0.5) * size, z = (j + 0.5) * size;
      const { woods } = this, done = (made: Near[]) => { this.near.push(...made); this.chosen.x = 1e9; };
      woods.square(x, z, this.group, function* () {
        const wood = new THREE.Group(), made: Near[] = [];
        for (const k of new Set(all.map((p) => p.model))) {
          yield;
          const list = all.filter((p) => p.model === k), mesh = plant(models[k], near.look, list, wood), close = plant(fine[k], near.close, list, wood, ROOMY), from = new Batch(mesh, list); close.boundingSphere = mesh.boundingSphere!.clone();
          // The plainer model also gives the shade of the finer one.
          mesh.castShadow = true; mesh.customDepthMaterial = near.shadow;
          // One twig many times over: its places come from the table, and each tree's own numbers hold for all of them.
          const [whole, half] = [leaves[k], halves[k]].map((leaf) => {
            if (!leaf) return undefined;
            const n = grown[k]!.table.length / 16, m = plant(leaf, near.leaves, list, wood, ROOMY); m.boundingSphere = mesh.boundingSphere!.clone(); m.instanceMatrix.meshPerAttribute = n; m.instanceColor!.meshPerAttribute = n; return new Batch(m, list, n, from);
          });
          made.push({ x, z, mesh: from, close: new Batch(close, list, 1, from), leaves: whole, half, parts: grown[k]?.parts });
        }
        done(made); return wood;
      }, name);
      for (const small of [false, true]) {
        const list = all.filter((p) => LOW.includes(MODELS[p.model].kind) === small); if (!list.length) continue;
        const g = new THREE.BufferGeometry(); g.setIndex(quad.index); for (const n of ['position', 'normal', 'uv']) g.setAttribute(n, quad.attributes[n]);
        g.setAttribute('aModel', new THREE.InstancedBufferAttribute(Float32Array.from(list, (p) => p.model), 1));
        const mesh = plant(g, far.look, list, this.group); mesh.castShadow = true; mesh.customDepthMaterial = far.shadow; mirrored(mesh); // water shows every tree by its picture, however near (`onlyPictures`)
        this.far.push({ x, z, mesh, small, of: name });
      }
    }
  }

  /** Shared by the look and the shadow of each kind of model, so shadows match what is seen. */
  private hook(material: THREE.Material, begin: string, melt = '', extra: (s: THREE.WebGLProgramParametersWithUniforms) => void = () => {}) {
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: this.time, uEye: this.eye, uSwap: this.swap, uClose: this.close, uHalf: this.half, uShade: this.shade, uRoom: this.room });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          uniform float uTime, uSwap, uClose, uShade; uniform vec2 uHalf; uniform vec3 uEye; varying float vShare;
          // Each plant changes at its own distance, so a whole row never switches at once.
          float ownWay(vec3 at) { return 0.85 + 0.3 * fract(at.x * 7.31 + at.z * 3.17); }
          /** Share of the shade that the model gives; its picture gives the rest. */
          float shades(vec3 at) { float s = uShade * ownWay(at); return smoothstep(s, s * 0.82, distance(at.xz, uEye.xz)); }
          /** Shares of the picture and of the fine model in what is seen. Over a long way: within a few metres one saw a whole crown change as one rode towards it. */
          float asPicture(vec3 at) { float s = uSwap * ownWay(at); return smoothstep(s * 0.82, s * 1.04, distance(at.xz, uEye.xz)); }
          float asFine(vec3 at) { float s = uClose * ownWay(at) + 0.001; return smoothstep(s, s * 0.50, distance(at.xz, uEye.xz)); }`)
        .replace('#include <begin_vertex>', begin);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uTime, uRoom; varying float vShare; float gFeather = 0.0; ${DOTS}`).replace('#include <alphatest_fragment>', melt + ROOM + GRAINY);
      extra(s);
    };
    material.customProgramCacheKey = () => begin + melt + (material.defines && 'REAL' in material.defines ? 'real' : '');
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
    const sharpen = `bool spray = ${SPRAY}; diffuseColor *= texture2D(map, vMapUv, spray ? -1.5 : -0.8); // sharper copies: frames are blended
      // Small copies of the texture average the gaps away; lift alpha so crowns do not thin out.
      // Pine needles stay loose, or their tufts would close up into leaves.
      bool brush = vMapUv.y < 0.5 && mod(vMapUv.x * ${COLUMNS}.0, ${COLUMN.unit}.0) < 1.0 && vMapUv.x * ${COLUMNS}.0 < ${COLUMN.bark}.0; // needles
      float loose = 1.0 + (spray ? ${DENSE} : brush ? 0.16 : 0.20) * max(0.0, log2(max(fwidth(vMapUv.y) * ${SIZE}.0, 1.0)) - 0.8);
      // Brushes of needles too small to see one by one have no edge: they thin out into the air.
      gFeather = brush && !spray ? 0.85 * smoothstep(0.8, 2.2, log2(max(fwidth(vMapUv.y) * ${SIZE}.0, 1.0))) : 0.0;
      diffuseColor.a *= mix(loose, 1.0, gFeather);`;
    const make = (fine: boolean, real = false) => {
    const look = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.72, envMapIntensity: 0.85 }); look.defines = { ...look.defines, LEAFY: '', ...(real ? { REAL: '' } : {}) }; named(look, 'leaf', { flags: (fine ? FLAG.leaf.fine : 0) | (real ? FLAG.leaf.twigs : 0) });
    this.hook(look, (real ? begin.replace(/\bposition\b/g, 'twig') : begin).replace('SOFT', 'aSoft').replace('GONE', fine ? 'vShare = asFine(at); if (vShare <= 0.0) transformed = vec3(0.0);' : 'vShare = max(asPicture(at), asFine(at)); if (vShare >= 1.0) transformed = vec3(0.0);'), MELT(fine), (s) => {
      Object.assign(s.uniforms, surfaces, { uFacing: { value: facing } });
      if (real) {
        // `twig` is this corner of the twig where it sits in the tree, `gFaces` the way its leaf looks, turned to the outside of the crown.
        s.uniforms.uTable = this.table;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aRows; attribute vec4 aFoot; uniform highp sampler2D uTable;')
          .replace('#include <uv_vertex>', `int row = int(aRows.x + 0.5) + gl_InstanceID % int(aRows.y + 0.5); ivec2 cell = ivec2((row % ${ROW}) * 4, row / ${ROW});
            vec4 foot = texelFetch(uTable, cell, 0); vec4 t1 = texelFetch(uTable, cell + ivec2(1, 0), 0), t2 = texelFetch(uTable, cell + ivec2(2, 0), 0), t3 = texelFetch(uTable, cell + ivec2(3, 0), 0); vec3 ty = t1.xyz, tz = t2.xyz, tint = t3.rgb, tx = cross(ty, tz), outer = vec3(t1.w, t2.w, t3.w);
            float gone = smoothstep(uClose * uHalf.x, uClose * uHalf.y, distance(instanceMatrix[3].xz, uEye.xz)); vec3 shape = aFoot.xyz + (position - aFoot.xyz) * mix(1.0, aFoot.w, gone);
            vec3 twig = foot.xyz + (tx * shape.x + ty * shape.y + tz * shape.z) * foot.w;
            #include <uv_vertex>`)
          .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = aBark.x > 0.5 ? color : vColor.rgb * tint;')
          .replace('#include <beginnormal_vertex>', 'vec3 face = tx * normal.x + ty * normal.y + tz * normal.z; if (dot(face, outer) < 0.0) face = -face; vec3 objectNormal = normalize(outer * 0.45 + face * 0.85);');
      }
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
          #ifndef REAL
          if (vSoft > 0.5) { float clear_ = (vBark.z > 3.2 ? smoothstep(1.0, 3.6, length(vViewPosition)) : smoothstep(0.3, 1.1, length(vViewPosition))) * smoothstep(0.04, 0.30, abs(dot(normalize(cross(dFdx(vW), dFdy(vW))), normalize(vW - cameraPosition))));
            #if defined( GRAIN ) && ! defined( ALPHA_TO_COVERAGE )
              if (clear_ <= dots(gl_FragCoord.yx + 31.7)) discard;
            #else
              diffuseColor.a *= clear_;
            #endif
          }
          #endif`).replace('#include <color_fragment>', `#include <color_fragment>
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
        .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${THROUGH_LEAVES}`)
        // Leaves inside a crown see mostly other leaves, not the bright sky.
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.18; material.specularColorBlended *= 0.18; material.specularF90 = mix(1.0, 0.30, vSoft); /* seen at a slant against the sun leaves shone white, as if with frost */')
        .replace('#include <lights_fragment_begin>', THROUGH('vSoft', `mix(vec3(gLit), ${SUNLIT}, vSoft)`, `sunLight.color * sunThrough((vec4(directLight.direction, 0.0) * viewMatrix).xyz, ${DIM})`))
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= gOpen; reflectedLight.indirectSpecular *= gOpen;');
    });
    return look;
    };
    const shadow = this.hook(new THREE.MeshDepthMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide }), begin.replace('SOFT', '0.0').replace('GONE', 'vShare = shades(at); if (vShare <= 0.0) transformed = vec3(0.0);'), SHADE(true), (s) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n      if (${SPRAY}) diffuseColor.a *= 1.0 + ${DENSE} * max(0.0, log2(max(fwidth(vMapUv.y) * ${SIZE}.0, 1.0)) - 0.8);`); });
    return { look: make(false), close: make(true), leaves: make(true, true), shadow };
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
    const look = named(new THREE.MeshStandardMaterial({ map: colour, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.75 }), 'treePicture');
    this.hook(look, begin.replace('SHARE', 'asPicture(at)'), MELT(true), (s) => {
      s.uniforms.uDirection = { value: direction }; s.uniforms.uSteps = this.steps; s.uniforms.uSunward = sun;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform vec3 uSunward; varying vec3 vSide; flat varying vec2 vLarge; ${pars}`).replace('#include <project_vertex>', `${project} vSide = side; vLarge = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));`)
        .replace('#include <worldpos_vertex>', `vec4 worldPosition = vec4(at + transformed, 1.0);
          // The picture that casts the shadow faces the sun and cuts through this one: half the crown would lie in its own shade, with a straight edge down the middle.
          // So shade is asked for just before that picture, further up the same ray.
          { float level = max(length(uSunward.xz), 0.2); worldPosition.xyz += uSunward * max(0.0, 0.6 - dot(transformed.xz, uSunward.xz) / level) / level; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vSide; flat varying vec2 vLarge; uniform vec3 uSunward; uniform sampler2D uDirection; uniform float uSteps; float gCrossed = 0.0, gLeafy = 1.0, gSunk = 0.0, gFilled = 1.0; ${spot}`)
        .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${THROUGH_LEAVES}`)
        .replace('#include <map_fragment>', `float view = dots(gl_FragCoord.xy + 23.0) < vPick.z ? vPick.y : vPick.x; bool back = view > ${VIEWS}.0 - 0.5; vec2 at = spot(back, view), px = dFdx(vSpot) * vec2(${(0.57 / MODELS.length).toFixed(5)}, ${(0.57 / VIEWS).toFixed(5)}), py = dFdy(vSpot) * vec2(${(0.57 / MODELS.length).toFixed(5)}, ${(0.57 / VIEWS).toFixed(5)});
          { vec4 t = textureGrad(map, at, px, py); gFilled = pow(max(t.a, 0.15), -clamp(log2(max(fwidth(vSpot.y) * ${CELL}.0, 1.0) * 0.57), 0.0, 1.0)); t.rgb = min(t.rgb * t.rgb * pow(gFilled, 1.2), vec3(1.0)); gLeafy = smoothstep(1.0, 1.25, t.g / max(t.r, 1e-3)); float under = 1.0 - ${BELOW.toFixed(2)} * smoothstep(0.10, 0.36, dot(viewMatrix[1].xyz, normalize(-vViewPosition))); diffuseColor *= vec4(t.rgb * mix(vec3(1.0), vec3(0.94, 1.04, 0.66) * under, gLeafy), t.a); } // light sent on from leaf to leaf grows greener; wood has neither that nor the colour a tree's leaves have of their own
          diffuseColor.a *= 1.0 + 0.22 * max(0.0, log2(max(fwidth(vSpot.y) * ${CELL}.0, 1.0)) - 0.8);`)
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, gLeafy);')
        .replace('#include <normal_fragment_begin>', `vec4 nd = clamp((textureGrad(uDirection, at, px, py) - 0.5) * gFilled + 0.5, 0.0, 1.0); /* see treePicture.wgsl */ vec3 nl = vec3(nd.xy * 2.0 - 1.0, 0.0); nl.z = sqrt(max(0.0, 1.0 - dot(nl.xy, nl.xy))); if (back) nl.x = -nl.x;
          vec3 toward = cross(vSide, vec3(0.0, 1.0, 0.0));
          // The picture knows how deep the crown is at every point, before and behind: from the leaf one sees the light is followed towards the sun, and the metres of leaves it has crossed are added up.
          { vec3 way = vec3(dot(uSunward, vSide), uSunward.y, dot(uSunward, toward)) / vLarge.xyx, from = vec3(vSpot, (nd.b * 2.0 - 1.0) * ${DEEP}); float turn_ = dots(gl_FragCoord.xy + 61.0), last = 0.0;
            // How far behind the leaves around it this one lies: there the sky does not reach.
            gSunk = max(0.0, textureGrad(uDirection, at, vec2(0.10 / ${MODELS.length}.0, 0.0), vec2(0.0, 0.10 / ${VIEWS}.0)).b - nd.b) * ${(2 * DEEP).toFixed(1)} * vLarge.x;
            for (int k = 0; k < 6 && float(k) < uSteps; k++) {
              float s = 7.0 * pow((float(k) + turn_) / uSteps, 1.6); vec3 q = from + way * s * vec3(${(1 / FRAME).toFixed(4)}, ${(1 / FRAME).toFixed(4)}, 1.0); if (q.x < 0.01 || q.x > 0.99 || q.y > 0.99) break;
              vec2 d = (textureGrad(uDirection, vec2((vModel + (back ? 1.0 - q.x : q.x)) / ${MODELS.length}.0, (mod(view, ${VIEWS}.0) + q.y) / ${VIEWS}.0), px * 2.0, py * 2.0).ba * 2.0 - 1.0) * ${DEEP};
              vec2 in_ = clamp(vec2(d.x - q.z, q.z - d.y) * vLarge.x / 0.35, 0.0, 1.0); gCrossed += in_.x * in_.y * step(0.02, d.x - d.y) * (s - last); last = s;
            } }
          vec3 normal = normalize((viewMatrix * vec4(vSide * nl.x + vec3(0.0, nl.y, 0.0) + toward * nl.z, 0.0)).xyz), nonPerturbedNormal = normal; float faceDirection = 1.0;`)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.18; material.specularColorBlended *= 0.18; material.specularF90 = 0.30;')
        .replace('#include <lights_fragment_begin>', THROUGH('(0.7 * gLeafy)', `(mix(vec3(${WOOD_FAR.toFixed(2)}), 0.62 * ${SUNLIT}, gLeafy) * exp(-mix(0.7, 1.75, gLeafy) * gCrossed))`, `sunLight.color * sunThrough(uSunward, ${DIM}) * exp(-${DIM} * gCrossed)`))
        // As in treePicture.wgsl. Three steps are Low, which has no small shadows.
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= (uSteps < 3.5 ? 0.70 : 1.0) * exp(-0.75 * gSunk);');
    });
    const shadow = this.hook(new THREE.MeshDepthMaterial({ map: colour, alphaTest: 0.4, side: THREE.DoubleSide }), begin.replace('SHARE', '1.0 - shades(at)'), SHADE(false), (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${pars}`).replace('#include <project_vertex>', project);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${spot}`).replace('#include <map_fragment>', `float view = vPick.z > 0.5 ? vPick.y : vPick.x; diffuseColor.a *= texture2D(map, spot(view > ${VIEWS}.0 - 0.5, view)).a;`);
    });
    return { look, shadow };
  }

  /** Take pictures of every model from its sides: one of its colours (square roots, so that few bits do), one of its surface directions (across and up) with the nearest and the farthest leaf. */
  /** What a picture's leaves are multiplied by so that it is as bright as the tree it stands for. Measured by tools/alike.mjs, which fails when the two drift apart. */
  private static readonly EVEN: Record<string, number> = { 'pine 0': 1.21, 'pine 1': 1.20, 'pine 2': 1.14, 'pine 3': 1.00, 'pine 4': 0.87, 'spruce 0': 1.12, 'spruce 1': 1.12, 'spruce 2': 1.12, 'birch 0': 0.98, 'birch 1': 0.98, 'birch 2': 0.97, 'birch 3': 0.96, 'birch 4': 0.94, 'alder 0': 0.78, 'alder 1': 0.79, 'leaf 0': 0.75, 'leaf 1': 0.77, 'leaf 2': 0.82, 'leaf 3': 0.81, 'leaf 4': 0.76, 'leaf 5': 0.69, 'apple 0': 0.87, 'apple 1': 0.85 };

  /** That number for the i-th of `MODELS`. */
  static even(i: number) { return Plants.EVEN[`${MODELS[i].kind} ${i - MODELS.findIndex((q) => q.kind === MODELS[i].kind)}`] ?? 1; }

  private static photograph(renderer: THREE.WebGLRenderer, models: THREE.BufferGeometry[], map: THREE.Texture) {
    const camera = new THREE.OrthographicCamera(-FRAME / 2, FRAME / 2, FRAME - 0.04, -0.04, 0.1, 20);
    camera.position.set(0, 0, 10);
    const scene = new THREE.Scene(), before = renderer.getClearColor(new THREE.Color()).clone(), alpha = renderer.getClearAlpha();
    // Each is drawn twice as large first and then halved. Beside a trunk its colour goes on, as `halved` in gpu/paint/trees.wgsl says.
    const large = new THREE.WebGLRenderTarget(CELL * 2, CELL * 2, { samples: 4 }), plain = new THREE.WebGLRenderTarget(CELL * 2, CELL * 2, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), behind = new THREE.WebGLRenderTarget(CELL * 2, CELL * 2, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    const quad = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader, depthTest: false, depthWrite: false }));
    const copy = quad({ map: { value: large.texture } }, `uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = texture2D(map, vUv); if (gl_FragColor.a > 0.99) return; vec4 bark = vec4(0.0);
      for (int k = 1; k <= 8; k++) for (int s = 0; s < 2; s++) { vec4 t = texture2D(map, vUv + vec2(float(k * (2 * s - 1)) / ${CELL}.0, 0.0)); if (t.a > 0.0 && t.g > t.r) return; if (t.a > 0.99 && bark.a == 0.0) bark = t; }
      if (bark.a > 0.0) gl_FragColor.rgb = bark.rgb; }`);
    // Only leaves count where some are found; where there are none it is as if a leaf without thickness hung at the trunk.
    const join = quad({ map: { value: plain.texture }, uBack: { value: behind.texture } }, `uniform sampler2D map, uBack; varying vec2 vUv;
      void main() { ivec2 i = ivec2(vUv * ${CELL}.0) * 2; vec4 s = vec4(0.0); float n = 0.0; for (int k = 0; k < 4; k++) { ivec2 p = i + ivec2(k & 1, k >> 1); vec4 t = texelFetch(map, p, 0); if (t.a > 0.5) { s += vec4(t.rgb, texelFetch(uBack, p, 0).r); n += 1.0; } } gl_FragColor = n > 0.0 ? s / n : vec4(0.5); }`);
    const out = [0, 1].map((k) => {
      const t = new THREE.WebGLRenderTarget(CELL * models.length, CELL * VIEWS, { minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
      const look = (colour: string, more: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({
        uniforms: { map: { value: map }, uEven: { value: 1 }, uSpruce: { value: 0 } }, side: THREE.DoubleSide, ...more,
        vertexShader: `attribute vec3 color; attribute float aSoft; attribute vec4 aBark; uniform float uSpruce; varying float vUnder, vUp; flat varying int vKind; ${UNDER} ${BOUGHS} varying vec2 vUv; varying vec3 vC, vN, vP; varying float vSoft; void main() { vKind = clamp(int(aBark.z + 0.5), 0, 4); vUp = aBark.w < 0.0 ? aBark.y : 9.0; vUv = uv; vC = color; vSoft = aSoft; vUnder = aSoft < 0.5 && aBark.w < 0.0 ? mix(1.0, uSpruce > 0.5 ? boughs(vUp) : under(vKind, aBark.y), ${SKY}) : 1.0; vN = mat3(modelViewMatrix) * normal; vec4 p = modelViewMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * p; }`,
        fragmentShader: `uniform sampler2D map; uniform float uEven; varying float vUnder, vUp; flat varying int vKind; ${BARKS} varying vec2 vUv; varying vec3 vC, vN, vP; varying float vSoft;
          void main() { vec4 t = texture2D(map, vUv); t.a *= 1.0 + 0.20 * max(0.0, log2(max(fwidth(vUv.y) * ${SIZE}.0, 1.0))); if (t.a < 0.42 || vSoft > 0.5 && abs(normalize(cross(dFdx(vP), dFdy(vP))).z) < 0.15) discard; float deep = clamp((vP.z + 10.0) / ${2 * DEEP} + 0.5, 0.0, 1.0); gl_FragColor = vec4(${colour}, 1.0); }`,
      });
      const m = look(k ? 'normalize(vN).xy * 0.5 + 0.5, deep' : 'sqrt(min(vec3(1.0), vSoft > 0.5 ? t.rgb * vC * uEven : barkOf(vKind, vUp, t.rgb) * vUnder))'), rear = k ? look('vec3(deep)', { depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }) : null;
      models.forEach((g, i) => {
        const mesh = new THREE.Mesh(g, m), c = new THREE.Color(0, 0, 0);
        if (!k) { const a = g.attributes.color; c.fromBufferAttribute(a, a.count - 1).multiplyScalar(0.35); c.setRGB(Math.sqrt(c.r), Math.sqrt(c.g), Math.sqrt(c.b)); }
        m.uniforms.uEven.value = Plants.even(i); m.uniforms.uSpruce.value = MODELS[i].kind === 'spruce' ? 1 : 0;
        scene.add(mesh);
        for (let j = 0; j < VIEWS; j++) {
          mesh.rotation.y = -j * Math.PI / VIEWS;
          mesh.material = m; renderer.setRenderTarget(k ? plain : large); renderer.setClearColor(c, 0); renderer.clear(); renderer.render(scene, camera);
          if (rear) { mesh.material = rear; renderer.setRenderTarget(behind); renderer.setClearColor(0xffffff, 1); renderer.clear(); renderer.render(scene, camera); }
          t.viewport.set(CELL * i, CELL * j, CELL, CELL); t.scissor.copy(t.viewport); t.scissorTest = true;
          // Smaller copies once, when all are there.
          t.texture.generateMipmaps = i === models.length - 1 && j === VIEWS - 1;
          renderer.setRenderTarget(t); (k ? join : copy).render(renderer);
        }
        scene.remove(mesh);
      });
      m.dispose(); rear?.dispose();
      return t.texture;
    });
    for (const q of [plain, behind]) q.dispose(); join.material.dispose(); join.dispose();
    renderer.setRenderTarget(null); renderer.setClearColor(before, alpha); large.dispose(); copy.material.dispose(); copy.dispose();
    return out;
  }

  /** Pictures of trees beyond where one can ride, as in the map but with the height of the ground at the end. */
  beyond(list: [number, number, World['trees'][number][2], number, number][]) {
    const quad = new THREE.PlaneGeometry(FRAME, FRAME).translate(0, FRAME / 2 - 0.04, 0), m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), tint = new THREE.Color(), kinds: number[] = [];
    const mesh = new THREE.InstancedMesh(quad, this.looks[3], list.length);
    list.forEach(([x, z, kind, h, y], n) => {
      const { variant, wide } = shapeOf([x, z, kind, h]), s = Math.abs(Math.sin(x * 91.7 + z * 47.3)); kinds.push(MODELS.findIndex((v) => v.kind === kind) + variant);
      mesh.setMatrixAt(n, m.compose(new THREE.Vector3(x, y - 0.1, z), q.setFromAxisAngle(up, s * 6.283), new THREE.Vector3(wide, h, wide)));
      mesh.setColorAt(n, tint.setHSL(0.10 + ((s * 100) % 1) * 0.18, 0.26, 0.70 + ((s * 1000) % 1) * 0.20));
    });
    quad.setAttribute('aModel', new THREE.InstancedBufferAttribute(Float32Array.from(kinds), 1)); mesh.computeBoundingSphere(); mesh.receiveShadow = true; mesh.renderOrder = 1.2;
    return mesh;
  }

  private kept = 80;
  /** Show pictures however near the trees are, or go back to models close by. */
  onlyPictures(on: boolean) { if (on) { this.kept = this.swap.value; this.swap.value = 0.5; } else this.swap.value = this.kept; }

  update(eye: THREE.Vector3) {
    this.eye.value.copy(eye);
    const swap = this.swap.value, close = this.close.value, shade = this.shade.value;
    if (this.chosen.distanceTo(eye) > 2) {
      // A few metres to spare until the next choice.
      this.chosen.copy(eye);
      for (const t of this.near) { const d = Math.hypot(t.x - eye.x, t.z - eye.z); t.mesh.hold(eye, d < swap * 1.2 + 60 ? swap * 1.2 + 2.5 : 0, d < shade * 1.15 + 60 ? shade * 1.15 + 2.5 : 0); t.close.hold(eye, close > 0 && d < close * 1.15 + 60 ? close * 1.15 + 2.5 : 0, 0); const whole = close * this.half.value.y + 2.5; t.leaves?.hold(eye, close > 0 && d < whole + 60 ? whole : 0, 0); t.half?.hold(eye, close > 0 && d < close * 1.15 + 60 ? close * 1.15 + 2.5 : 0, 0, whole); for (const b of [t.leaves, t.half]) if (b) b.mesh.renderOrder = 1.005; t.mesh.mesh.renderOrder = t.close.mesh.renderOrder = 1 + d / 1e4; }
      // Drawn after everything solid and from near to far, so that leaves behind other leaves cost little.
      for (const t of this.far) t.mesh.renderOrder = 1.01 + Math.hypot(t.x - eye.x, t.z - eye.z) / 1e4;
    }
    for (const t of this.far) { const d = Math.hypot(t.x - eye.x, t.z - eye.z); t.mesh.visible = d > Math.min(swap * 0.82, shade * 0.82) * 0.85 - 57 && (!t.small || d < this.farDistance * 0.2); }
  }
}
