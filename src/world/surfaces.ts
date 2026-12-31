// Ground surfaces: class numbers shared with tools/map/build.py, and the
// material that paints them. Everything is computed; there are no image files.
import { named } from '../draw/kinds';
import * as THREE from 'three';
import { EDGE_GLSL, type GroundMap } from './groundMap';
import { TRACKS_GLSL, type Tracks } from './tracks';
import { LAYER, LUMP_GLSL, SHADED, SURFACE_GLSL, type Layer, type SurfaceTextures } from './textures';

/** Shared by every material that shows relief. `uDeep` 1 = full depth, 0 = flat. `uFine` below 1 reads sharper copies of the textures, for a picture built from several smaller ones. */
export interface SurfaceUniforms { uLumps: THREE.IUniform; uColour: THREE.IUniform; uRelief: THREE.IUniform; uSun: THREE.IUniform; uDeep: THREE.IUniform<number>; uFine: THREE.IUniform<number> }
export const surfaceUniforms = (t: SurfaceTextures, sun: THREE.Vector3): SurfaceUniforms => ({ uColour: { value: t.colour }, uRelief: { value: t.relief }, uLumps: { value: t.lumps }, uSun: { value: sun }, uDeep: { value: 1 }, uFine: { value: 1 } });

export const SURFACES = [
  'yard', 'road', 'path', 'cobble', 'paver', 'gravel', 'lawn', 'meadow', 'forest', 'rock', 'sand', 'plants',
  'kerb', 'yardAsphalt', 'reed', 'wood', 'paint', 'rubber',
  // Only on walls, never on the map: natural stone, render and brick.
  'fieldstone', 'rendered', 'brickwork',
] as const;
export const WATER = 255;
export const SOLID = 128;

/** Map colours, also the base colour of each surface in 3D. */
export const SURFACE_COLOURS = [
  '#8b9767', '#7b7b7c', '#949392', '#8f877f', '#b0a99f', '#b5a488', '#78994f', '#939e5c', '#657a49', '#9a948e', '#d6c8a3', '#5f7f47',
  '#a5a29c', '#858585', '#a0a067', '#a08262', '#e4e4df', '#a0604e',
  '#8f8a82', '#d3cdc0', '#8a5140',
];
export const WATER_COLOUR = '#4d7ea3';
export const SOLID_COLOUR = '#c9a98c';

/** Rolling resistance compared with asphalt. */
export const DRAG = [2.6, 1, 1.05, 1.5, 1.15, 1.5, 2.6, 3.2, 3.6, 2.2, 5, 4, 1.1, 1.05, 5, 1.2, 1, 1.4, 1, 1, 1];

/** Four octave-separated tiling noises in one texture. */
export function noiseTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  let seed = 1234567;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const layer = (cells: number) => {
    const g = Float32Array.from({ length: cells * cells }, rand);
    return (x: number, y: number) => {
      const u = (x / size) * cells, v = (y / size) * cells;
      const i = Math.floor(u), j = Math.floor(v);
      const f = (t: number) => t * t * (3 - 2 * t);
      const a = f(u - i), b = f(v - j);
      const at = (p: number, q: number) => g[(q % cells) * cells + (p % cells)];
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  };
  const [l8, l16, l32, l64, l128] = [8, 16, 32, 64, 128].map(layer);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = (y * size + x) * 4;
    data[o] = 255 * (l8(x, y) * 0.5 + l16(x, y) * 0.3 + l32(x, y) * 0.2);
    data[o + 1] = 255 * (l32(x, y) * 0.5 + l64(x, y) * 0.5);
    data[o + 2] = 255 * (l64(x, y) * 0.4 + l128(x, y) * 0.6);
    data[o + 3] = 255 * rand();
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Tilt the surface by the slope of a height computed per pixel, fading out with distance. */
export const BUMP = (height: string, from: string, to: string) => `{
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); float hx = dFdx(${height}), hy = dFdy(${height});
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
    vec3 grad = sign(det) * (hx * r1 + hy * r2) * (1.0 - smoothstep(${from}, ${to}, length(vViewPosition)));
    // Keep edges between surfaces from producing a wild spike.
    float most = abs(det) * 1.4, size = length(grad); if (size > most) grad *= most / size;
    normal = normalize(abs(det) * normal - grad);
  }`;

/** Colour of green ground, shared by the ground and the grass blades that stand on it. */
export const GREEN_GLSL = `
  uniform vec3 uColours[${SURFACES.length}];
  vec3 greenColour(int k, vec4 big, vec4 mid, vec4 fine, vec4 grain) {
    vec3 c = uColours[k] * (0.60 + 0.55 * (big.r * 0.6 + mid.r * 0.4) + 0.28 * (fine.b - 0.5) + 0.2 * (grain.b - 0.5));
    if (k == 7) {
      // A meadow is many plants: straw, sorrel gone red, green clover in the hollows, bent grass bleached by the sun.
      float a = big.g * 0.5 + mid.r * 0.5, b = mid.g * 0.6 + fine.r * 0.4;
      c = mix(c * vec3(0.62, 0.80, 0.52), c * vec3(1.06, 0.95, 0.76), smoothstep(0.36, 0.60, a));
      c = mix(c, vec3(0.150, 0.082, 0.045) * (0.7 + 0.6 * grain.b), 0.55 * smoothstep(0.56, 0.70, b));
      return c * 0.86;
    }
    // Drier, yellower patches.
    c = mix(c, c * vec3(1.32, 1.08, 0.72), smoothstep(0.48, 0.72, mid.g * 0.6 + big.g * 0.4));
    return c;
  }`;

/** Which texture each surface class shows. */
export const LOOKS_LIKE: Layer[] = ['turf', 'asphalt', 'asphalt', 'cobble', 'paver', 'gravel', 'turf', 'turf', 'litter', 'rock', 'sand', 'litter', 'granite', 'asphalt', 'turf', 'planks', 'asphalt', 'asphalt', 'granite', 'render', 'brick'];

export function groundMaterial(noise: THREE.Texture, look: SurfaceUniforms, map: GroundMap['uniforms'], tracks: Tracks['uniforms']): THREE.MeshStandardMaterial {
  const m = named(new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide }), 'ground');
  const shaded = SHADED('gLit', 'gOpen');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, look, map, tracks, { uNoise: { value: noise }, uColours: { value: SURFACE_COLOURS.map((c) => new THREE.Color(c)) } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aClass; attribute vec3 aBed; varying vec3 vBed; flat varying int vClass; flat varying float vLoose; varying vec3 vW, vWn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvClass = int(aClass + 0.5); vBed = aBed; vLoose = 0.0;
#ifdef USE_INSTANCING
  vLoose = 1.0;
  vW = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; mat3 turnW = mat3(instanceMatrix); vWn = normalize(turnW * (normal / vec3(dot(turnW[0], turnW[0]), dot(turnW[1], turnW[1]), dot(turnW[2], turnW[2]))));
#else
  vW = (modelMatrix * vec4(position, 1.0)).xyz; vWn = normal;
#endif
`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        flat varying int vClass; flat varying float vLoose; varying vec3 vW, vWn, vBed;
        // Patterns count from the middle of the world, so that they run on from block to block.
        uniform highp vec2 uMiddle;
        #define pW (vW + vec3(uMiddle.x, 0.0, uMiddle.y))
        uniform sampler2D uNoise; ${GREEN_GLSL} ${SURFACE_GLSL} ${LUMP_GLSL} ${EDGE_GLSL} ${TRACKS_GLSL}
        const int LOOK[${SURFACES.length}] = int[${SURFACES.length}](${LOOKS_LIKE.map((l) => LAYER[l]).join(', ')});
        float lot(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        /** Repairs: squares of newer asphalt with a sealed edge. Slope of the edge, how much of it is new, and the tar. */
        vec4 repairs(vec2 p) {
          vec2 q = mat2(0.94, 0.34, -0.34, 0.94) * p / 9.0, i = floor(q); if (lot(i) < 0.56) return vec4(0.0);
          // Some are trenches, long and narrow.
          vec2 size = lot(i + 2.0) > 0.6 ? vec2(4.4, 0.30 + 0.35 * lot(i + 5.0)) : vec2(0.5 + 1.3 * lot(i + 3.0), 0.4 + 0.7 * lot(i + 5.0)), d = (q - i - 0.3 - 0.4 * vec2(lot(i + 7.0), lot(i + 9.0))) * 9.0, a = abs(d) - size;
          float e = max(a.x, a.y) + 0.05 * (texture2D(uNoise, p * 0.9).g - 0.5), lip = smoothstep(0.05, 0.0, abs(e)); vec2 out_ = a.x > a.y ? vec2(sign(d.x), 0.0) : vec2(0.0, sign(d.y));
          return vec4((out_ * mat2(0.94, 0.34, -0.34, 0.94)) * lip * -0.22, smoothstep(0.02, -0.02, e), lip);
        }
        vec3 lots(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
        /** Rock breaks along three sets of joints into blocks. For a place in the world: where the block's face leans, how far off its nearest neighbour is (0 in the crack), and in side which way that one lies and how much further out it stands. */
        const mat3 JOINTS = mat3(0.804, 0.139, -0.578, -0.215, 0.974, -0.064, 0.554, 0.176, 0.814);
        vec4 blocks(vec3 p, vec3 n, vec3 size, out vec4 side, out float open_) {
          vec3 q = (p * JOINTS) / size, base = floor(q - 0.5), o0 = vec3(0.0), o1 = vec3(0.0), c0 = vec3(0.0), c1 = vec3(0.0); float d0 = 9.0, d1 = 9.0;
          for (int k = 0; k < 8; k++) {
            vec3 c = base + vec3(k & 1, (k >> 1) & 1, k >> 2), o = c + 0.5 + 0.62 * (lots(c + 41.0) - 0.5), a = abs(q - o); float d = 0.78 * max(a.x, max(a.y, a.z)) + 0.22 * length(a);
            if (d < d0) { d1 = d0; o1 = o0; c1 = c0; d0 = d; o0 = o; c0 = c; } else if (d < d1) { d1 = d; o1 = o; c1 = c; }
          }
          open_ = lots(c0 + c1).y; // the same from both sides
          side = vec4(normalize(JOINTS * ((o1 - o0) * size)), lots(c1 + 7.0).x - lots(c0 + 7.0).x);
          // Measured along the face, not into it: a joint that runs nearly level with the face would open into a black smear.
          float across = length(cross(side.xyz, n)); open_ *= smoothstep(0.35, 0.60, across);
          return vec4(JOINTS * (lots(c0 + 19.0) - 0.5), (d1 - d0) * min(size.x, min(size.y, size.z)) / max(across, 0.3));
        }
        float gRough, gLit = 1.0, gOpen = 1.0; vec3 gNormal;
        struct Skin { vec3 colour, normal; float rough, height, open, lit; };
        /** Everything about surface 'k' at 'p' metres across it. */
        Skin skin(int k, vec3 N, vec2 p, vec2 px, vec2 py, vec3 e, vec3 sun, float away) {
          bool wall = k == 4 && N.y < 0.5; int layer = wall ? ${LAYER.granite} : LOOK[k]; bool laid = k == 3 || (k == 4 && !wall) || k == 15;
          if (k == 18) p += vBed.xy * vec2(61.0, 47.0); // no stain or crack runs on from one stone into the next
          vec4 roam = texture2D(uNoise, p * 0.017 + 0.63);
          Surf s = readSurface(layer, p, px, py, e, sun, away, vec2(laid ? -1.0 : roam.r));
          p += s.shift;
          vec4 big = texture2D(uNoise, p * 0.006), mid = texture2D(uNoise, p * 0.045 + 0.37), fine = texture2D(uNoise, p * 0.31), grain = texture2D(uNoise, p * 1.7);
          vec3 c = s.colour; float rough = s.rough, press = 0.0;
          // Relief larger than single stones: dents and wear, clods, split rock.
          int kind = layer == ${LAYER.asphalt} ? 0 : k == 9 || k == 18 ? 3 : 2;
          float much = kind == 0 ? 0.42 : kind == 3 ? 1.0 : k == 3 ? 0.22 : k == 4 || k == 12 ? 0.10 : k == 18 ? 0.22 : k > 17 ? 0.0 : k == 15 || k == 17 ? 0.0 : k == 6 ? 0.55 : k == 10 ? 0.22 : k == 5 ? 0.45 : 0.85;
          vec4 bumps = lump(kind, p, px, py) * much; if (k == 18) bumps.w = 0.0;
          if (layer == ${LAYER.asphalt} && k != 17) {
            // Seen from the saddle single stones hardly show: the sharp ones are worn off and the pores are full of dust.
            { vec3 even = textureLod(uColour, vec3(p / SPAN[layer].xy, float(layer)), 6.0).rgb; c = mix(c, even * even, k == 13 ? 0.35 : 0.45); s.normal.xy *= 0.80; }
            c *= k == 1 ? vec3(1.62, 1.62, 1.60) : k == 2 ? vec3(2.35, 2.30, 2.22) : vec3(1.75, 1.75, 1.72);
            c *= 0.84 + 0.18 * mid.r + 0.26 * (big.r - 0.5) + 0.12 * (fine.g - 0.5);
            // Old oil and water marks, a little new asphalt, and cracks, some of them sealed with tar.
            float stain = smoothstep(0.55, 0.85, texture2D(uNoise, p * 0.052 + 0.11).g), fresh = smoothstep(0.62, 0.66, texture2D(uNoise, p * 0.0075 + 0.7).g);
            // How worn the street is changes from block to block.
            float worn_ = smoothstep(0.46, 0.66, texture2D(uNoise, p * 0.0052 + 0.4).r) * (1.0 - fresh); vec4 split = lump(1, p, px, py), fix = k == 1 ? repairs(p) * smoothstep(60.0, 30.0, away) : vec4(0.0);
            split *= worn_ * (1.0 - fix.z); bumps.xy += split.xy * 1.2 - fix.xy; bumps.w = max(bumps.w * (0.5 + 0.5 * worn_) * (1.0 - fix.z), split.w);
            c *= (1.0 - 0.36 * split.w) * (1.0 - 0.26 * bumps.w) * (1.0 + 5.0 * bumps.z); c = mix(c, vec3(0.050, 0.050, 0.053) + 0.35 * c, fix.z * 0.55) * (1.0 - 0.55 * fix.w); rough = mix(rough, 0.55, fix.w * 0.7);
            c *= (1.0 - 0.11 * stain) * (1.0 - 0.18 * fresh); rough -= 0.10 * stain;
            if (k == 16) {
              // Paint sits on the stones and has worn off their neighbours.
              float worn = smoothstep(0.30, 0.52, s.height * 0.55 + fine.b * 0.35 + mid.g * 0.22 - 0.10);
              c = mix(c, vec3(0.66, 0.66, 0.64) * (0.80 + 0.20 * grain.b), worn * 0.95); rough = mix(rough, 0.62, worn); s.normal.xy *= 0.7;
            }
          } else if (k == 17) { c = uColours[17] * (0.55 + 0.9 * s.height) * (0.85 + 0.25 * mid.r); }
          else if (layer == ${LAYER.turf} || k == 11) {
            // The texture gives the blades, the shared colour gives the lawn its overall tone.
            vec3 tone = greenColour(k, big, mid, fine, grain), own = c / max(dot(c, vec3(0.3, 0.6, 0.1)), 0.02);
            float light = clamp(dot(c, vec3(0.3, 0.6, 0.1)) / 0.115, 0.0, 2.2);
            c = mix(tone, own * dot(tone, vec3(0.3, 0.6, 0.1)), 0.35) * mix(1.0, light, 0.9 - 0.5 * smoothstep(6.0, 40.0, away)) * 0.92;
            if (k == 0) c = mix(c, vec3(0.20, 0.155, 0.105) * (0.5 + s.height), smoothstep(0.54, 0.66, mid.r) * 0.7);
            rough = 1.0;
          } else if (k == 8) {
            c *= 0.85 + 0.5 * mid.r; c = mix(c, uColours[8] * (0.4 + s.height), smoothstep(0.45, 0.65, mid.g) * 0.55);
          } else if (k == 9) {
            // Brown-pink granite where it is steep and rain keeps it clean; grey with lichen on top.
            float up = N.y + 0.22 * (mid.b - 0.5) + 0.16 * (fine.g - 0.5), flat_ = smoothstep(0.50, 0.94, up), lum = dot(c, vec3(0.3, 0.6, 0.1));
            c = mix(lum * vec3(1.02, 0.84, 0.71), lum * vec3(0.74, 0.73, 0.70), clamp(flat_ * 0.8 + 0.5 * (mid.b - 0.5), 0.0, 1.0)) * (0.34 + 0.72 * mid.r);
            // Crystals, down to a millimetre or two.
            { float n_ = 1.0 - smoothstep(4.0, 14.0, away); vec4 g1 = texture2D(uNoise, p * 2.9), g2 = texture2D(uNoise, p * 7.7); c *= 1.0 + n_ * ((g1.b - 0.5) * 0.7 + (g2.g - 0.5) * 0.5); s.normal.xy += n_ * (vec2(g1.b, g2.b) - 0.5) * 0.5;
              // The grain of the granite itself, from the same texture as cut stone.
              float n2 = 1.0 - smoothstep(3.0, 11.0, away); if (n2 > 0.0) { vec3 at = vec3(p / 1.1, ${LAYER.granite}.0), g = textureGrad(uColour, at, px / 1.1, py / 1.1).rgb; g *= g; c *= mix(vec3(1.0), clamp(g / 0.36, 0.25, 1.7), 0.75 * n2); s.normal.xy += n2 * (textureGrad(uRelief, at, px / 1.1, py / 1.1).xy * 2.0 - 1.0) * 1.2; } }
            // Black streaks where water runs down.
            vec4 run = texture2D(uNoise, vec2(p.x * 0.10 + 0.05 * mid.r, p.y * 0.030) + 0.2); c *= 1.0 - (1.0 - flat_) * 0.38 * smoothstep(0.50, 0.74, run.g * 0.75 + fine.g * 0.25);
            if (N.y < 0.72) {
              // Algae follow the water: black curtains that hang from the upper edge, thin and ragged below.
              vec4 thin_ = texture2D(uNoise, vec2(p.x * 0.42 + 0.10 * fine.r, p.y * 0.022 + 0.6)); float hang = smoothstep(0.49, 0.62, run.r * 0.55 + thin_.g * 0.36 + 0.10 * grain.g) * smoothstep(0.72, 0.52, N.y);
              c = mix(c, vec3(0.034, 0.035, 0.031) * (0.6 + 0.9 * grain.b), 0.80 * hang);
            }
            // Lichen: black crusts, and pale ones that spread in rings with a sharp edge.
            float crust = smoothstep(0.47, 0.60, fine.g * 0.55 + mid.b * 0.45), pale = smoothstep(0.55, 0.585, fine.r * 0.45 + grain.r * 0.25 + mid.g * 0.30);
            c *= mix(1.0, 0.46, crust * (0.35 + 0.65 * flat_)); c = mix(c, vec3(0.285, 0.280, 0.245) * (0.75 + 0.5 * grain.b), 0.62 * pale); rough = 0.92;
            // Moss in cushions: thick, bright where it is dry, and only where it can hold on.
            vec4 tuft = texture2D(uNoise, p * 5.3); float moss = smoothstep(0.50, 0.545, mid.g * 0.42 + big.r * 0.22 + fine.g * 0.24 + 0.16 * (1.0 - s.height) - 0.10 * (1.0 - flat_));
            c = mix(c, mix(mix(vec3(0.024, 0.034, 0.010), vec3(0.086, 0.100, 0.026), clamp(0.55 * fine.b + 1.1 * (tuft.g - 0.25), 0.0, 1.0)), vec3(0.135, 0.120, 0.050), 0.55 * smoothstep(0.50, 0.72, big.g * 0.4 + fine.r * 0.6)) * (0.55 + 0.75 * tuft.b), moss * smoothstep(0.42, 0.66, up));
            s.normal.xy += moss * smoothstep(0.42, 0.66, up) * (vec2(tuft.g, tuft.b) - 0.5) * 0.9;
          } else if (k == 12) {
            c *= 0.75 + 0.4 * mid.r;
            // Upright faces: rain has drawn dark streaks down them, and algae hold on in patches.
            if (N.y < 0.5) { vec4 run = texture2D(uNoise, vec2(p.x * 0.11, p.y * 0.022) + 0.4); c *= 0.80 * (1.0 - 0.30 * smoothstep(0.42, 0.78, run.g * 0.6 + run.b * 0.4)); c = mix(c, vec3(0.090, 0.105, 0.052) * (0.6 + 0.8 * grain.b), 0.30 * smoothstep(0.50, 0.72, mid.g * 0.6 + fine.r * 0.4)); }
          }
          else if (wall) {
            // Upright: coursed granite blocks where it stands in the sea, cast concrete higher up.
            // Below a deck 'p' is a place on the map, not a height: always cast concrete there, and nothing runs down it.
            float side = step(-0.5, N.y), sea = side * step(p.y, 2.6), lum = dot(c, vec3(0.3, 0.6, 0.1)); vec4 run = texture2D(uNoise, vec2(p.x * 0.13, p.y * 0.025) + 0.4);
            vec2 q = vec2(p.x / 1.45, p.y / 0.52); q.x += 0.5 * mod(floor(q.y), 2.0) + 0.35 * lot(vec2(floor(q.y), 2.0)); vec2 id = floor(q), f = abs(fract(q) - 0.5), gap = (0.5 - f) * vec2(1.45, 0.52); float joint = smoothstep(0.016, 0.005, min(gap.x, gap.y) + 0.010 * (fine.g - 0.5)), one = lot(id + 3.0);
            vec3 poured = mix(vec3(lum), vec3(0.31, 0.305, 0.29), 0.72) * (0.80 + 0.30 * mid.r);
            c = mix(poured, mix(c * (0.66 + 0.40 * one), vec3(0.085, 0.080, 0.070) * (0.6 + grain.b), joint), sea); s.open *= 1.0 - 0.6 * joint * sea;
            vec2 lean = sign(fract(q) - 0.5) * smoothstep(0.045, 0.012, gap) * 0.35; s.normal.xy += sea * (lean + 0.10 * vec2(one - 0.5, lot(id + 8.0) - 0.5));
            c *= 1.0 - side * 0.32 * smoothstep(0.42, 0.78, run.g * 0.6 + run.b * 0.4);
          }
          else if (k == 18) {
            // Walls of natural stone, laid stone by stone (north/stonework.ts): 'vBed' tells the kind of stone and its shade, or that this is mortar or the dark behind a dry wall.
            float lum = dot(c, vec3(0.3, 0.6, 0.1)); vec3 mean = vec3(0.205, 0.198, 0.185);
            if (vBed.z > 0.3) {
              vec3 fill = vBed.z > 0.4 ? vec3(0.026, 0.024, 0.020) * (0.6 + grain.b) : vec3(0.178, 0.172, 0.158) * (0.72 + 0.35 * fine.g + 0.25 * grain.b);
              c = mix(fill, mean, vBed.z > 0.29 ? smoothstep(90.0, 230.0, away) : 0.0);
            } else {
              int q = int(vBed.x * 255.0 / 40.0); vec3 tone = q == 0 ? vec3(0.94, 0.95, 0.94) : q == 1 ? vec3(1.04, 0.97, 0.86) : q == 2 ? vec3(1.08, 0.92, 0.81) : q == 3 ? vec3(0.70, 0.71, 0.73) : q == 4 ? vec3(1.20, 1.16, 1.07) : vec3(1.02, 0.76, 0.64);
              c = mix(vec3(0.33), vec3(lum), 0.85) * tone * (vBed.y * 2.0) * (0.50 + 0.22 * mid.r) * (0.84 + 0.32 * fine.r);
              // Lichen in pale spots, dirt that rain has left, and moss low down where the stone is dark with damp.
              float pale = smoothstep(0.60, 0.66, fine.r * 0.5 + grain.r * 0.3 + mid.g * 0.2), moss = smoothstep(0.54, 0.68, mid.g * 0.5 + fine.g * 0.35 + 0.35 * (0.46 - vBed.y));
              c = mix(c, vec3(0.30, 0.295, 0.265) * (0.8 + 0.4 * grain.b), 0.35 * pale); c = mix(c, vec3(0.062, 0.076, 0.028) * (0.6 + 0.8 * grain.b), 0.50 * moss);
            }
            rough = 0.93;
          }
          else if (k > 18) { vec4 run = texture2D(uNoise, vec2(p.x * 0.13, p.y * 0.025) + 0.4); c *= uColours[k] * (k == 19 ? 1.75 : 1.9) * (0.86 + 0.24 * mid.r) * (1.0 - 0.20 * smoothstep(0.45, 0.78, run.g * 0.6 + run.b * 0.4)); }
          else if (k == 3) { c *= (1.18 + 0.44 * mid.r + 0.2 * (big.r - 0.5)); rough -= 0.10 * smoothstep(0.4, 0.8, s.height); }
          else if (k == 5) { float slid = smoothstep(0.986, 0.955, N.y), lum = dot(c, vec3(0.3, 0.6, 0.1)); // a bank is crushed grey stone, not stone dust
            c *= vec3(1.38, 1.32, 1.23) * (0.72 + 0.44 * mid.r + 0.25 * (big.r - 0.5)); c = mix(c, lum * vec3(1.02, 1.0, 0.97) * (0.62 + 0.40 * mid.r + 0.5 * grain.g), slid);
            // On the shore the waves have washed the sand out and left pebbles as large as fists.
            float washed = smoothstep(1.3, 0.7, vW.y + 0.5 * (mid.g - 0.5));
            if (washed > 0.0) {
              vec3 at = vec3(p / 4.6 + 0.05 * (mid.gb - 0.5), ${LAYER.pebble}.0); vec4 stones = textureGrad(uColour, at, px / 4.6, py / 4.6); vec3 r2 = textureGrad(uRelief, at, px / 4.6, py / 4.6).xyw;
              washed *= smoothstep(0.44, 0.62, mid.b * 0.4 + big.g * 0.3 + fine.r * 0.3 + 0.20 * stones.a);
              c = mix(c, stones.rgb * stones.rgb * (0.70 + 0.35 * mid.r) * (0.75 + 0.4 * grain.b), washed); s.normal = normalize(mix(s.normal, vec3((r2.xy * 2.0 - 1.0) * 1.1, 0.75), washed)); s.open = mix(s.open, r2.z, washed);
            } }
          else if (k == 10) {
            // Dry sand is pale, trodden and damp sand a little darker and browner; needles and grit gather here and there.
            c *= 0.66 + 0.16 * mid.r + 0.12 * (big.r - 0.5) + 0.08 * (fine.g - 0.5); c *= mix(vec3(1.0), vec3(0.86, 0.83, 0.78), smoothstep(0.45, 0.72, big.g * 0.5 + mid.g * 0.5));
            c = mix(c, vec3(0.16, 0.125, 0.085), 0.30 * smoothstep(0.62, 0.76, fine.r * 0.6 + grain.g * 0.4));
            // Grains of quartz and dark mica, seen close by.
            { float n_ = 1.0 - smoothstep(2.0, 9.0, away); vec4 g1 = texture2D(uNoise, p * 4.1), g2 = texture2D(uNoise, p * 11.3); c *= 1.0 + n_ * ((g1.b - 0.5) * 0.35 + (g2.a - 0.5) * 0.30); s.normal.xy += n_ * (vec2(g2.a, g1.a) - 0.5) * 0.22; }
            // By the water it is dark, smooth and firm; the highest waves leave a line of weed and twigs.
            float up = vW.y + 0.16 * (mid.g - 0.5) + 0.05 * (fine.r - 0.5), damp = smoothstep(0.34, 0.12, up), weed = smoothstep(0.035, 0.0, abs(up - 0.40)) * smoothstep(0.50, 0.66, fine.g * 0.5 + grain.b * 0.5);
            c *= mix(vec3(1.0), vec3(0.56, 0.52, 0.47), damp); rough = mix(rough, 0.50, damp); s.normal.xy *= 1.0 - 0.85 * damp; s.lit = mix(s.lit, 1.0, 0.7 * damp); c = mix(c, vec3(0.045, 0.038, 0.022) * (0.5 + grain.b), 0.75 * weed); press = 1.0;
          }
          else { c *= 0.76 + 0.44 * mid.r + 0.2 * (big.r - 0.5); }
          if (kind == 3) c *= (1.0 - 0.55 * bumps.w) * (0.85 + 2.2 * bumps.z);
          else if (kind == 2) c *= clamp(1.0 + 3.5 * bumps.z, 0.55, 1.35) * (1.0 - 0.25 * bumps.w);
          if (press > 0.0) {
            // Fresh prints and tyre tracks: pressed smooth, darker where damper sand shows, with crumbs along the edge.
            float dent; vec2 w_ = vW.xz + 0.007 * (vec2(texture2D(uNoise, pW.xz * 1.6).g, texture2D(uNoise, pW.zx * 1.6).b) - 0.5); vec4 t = tracks(w_, sun, away, dent);
            if (t.w > 0.0) { float in_ = smoothstep(0.0, -0.008, dent); s.normal.xy *= 1.0 - 0.6 * in_ * t.w; s.normal = normalize(vec3(s.normal.xy - t.xy * 1.5, s.normal.z)); bumps *= 1.0 - in_ * t.w; s.lit = mix(s.lit, 1.0, in_ * t.w * 0.8) * (1.0 - 0.75 * t.z); s.open *= 1.0 - 0.30 * smoothstep(0.0, -0.022, dent); c *= 1.0 - 0.13 * in_ + 5.0 * max(dent, 0.0); }
          }
          s.normal = normalize(vec3(s.normal.xy - bumps.xy * s.normal.z, s.normal.z)); s.open *= 1.0 - 0.55 * bumps.w;
          Skin o; o.colour = max(c, 0.0); o.normal = s.normal; o.rough = clamp(rough, 0.05, 1.0); o.height = s.height; o.open = s.open; o.lit = s.lit;
          return o;
        }
        bool green(int k) { return k == 0 || k == 6 || k == 7 || k == 8 || k == 11 || k == 14; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 N = normalize(vWn), T = vec3(1.0, 0.0, 0.0), B = vec3(0.0, 0.0, 1.0), smooth_ = N, look_ = N;
          // Rock shows its broken faces. Laid walls are straight, so their courses follow them; on uneven ground that would swing the pattern about.
          if (vClass == 9) { vec3 flat_ = normalize(cross(dFdx(vW), dFdy(vW))); flat_ *= sign(dot(flat_, N)); look_ = normalize(mix(N, flat_, smoothstep(0.88, 0.62, dot(N, flat_)))); N = normalize(mix(N, flat_, 0.28)); }
          vec3 wx = dFdx(vW), wy = dFdy(vW), eye = normalize(vW - cameraPosition); float away = length(vW - cameraPosition), second = 0.0; bool laid = vClass == 4 || vClass == 12 || vClass == 3 || vClass == 15 || vClass > 18;
          vec3 T2 = T, B2 = B;
          if (laid) { if (abs(N.y) < 0.6) { T = normalize(vec3(N.z, 0.0, -N.x)); B = vec3(0.0, 1.0, 0.0); } }
          else {
            // Seen from above, from the east or from the south, whichever fits best, with the next best blended in where they meet.
            vec3 w = pow(abs(look_), vec3(5.0)) * vec3(1.0, vClass == 9 ? 0.85 : 1.5, 1.0); w = max(w - min(w.x, min(w.y, w.z)), 0.0); w /= w.x + w.y + w.z;
            int a = w.y >= w.x && w.y >= w.z ? 1 : w.x > w.z ? 0 : 2, b = a == 1 ? (w.x > w.z ? 0 : 2) : a == 0 ? (w.y > w.z ? 1 : 2) : (w.y > w.x ? 1 : 0);
            T = a == 0 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0); B = a == 1 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
            T2 = b == 0 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0); B2 = b == 1 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0); second = w[b];
          }
          vec2 p = vec2(dot(pW, T), dot(pW, B)), px = vec2(dot(wx, T), dot(wx, B)), py = vec2(dot(wy, T), dot(wy, B));
          vec3 e = vec3(dot(eye, T), dot(eye, B), abs(dot(eye, N))), sun = vec3(dot(uSun, T), dot(uSun, B), dot(uSun, N));
          // The sea bed: the two commonest of sand, rock and gravel at this place, with a ragged border between them.
          int base = vClass, next = -1; float gain = 0.0;
          if (vBed.z > 0.99) {
            vec4 q = texture2D(uNoise, pW.xz * 0.09), r = texture2D(uNoise, pW.xz * 0.6); vec3 share = vec3(vBed.xy, 1.0 - vBed.x - vBed.y) + 0.35 * (q.rgb - 0.5) + 0.18 * (r.rgb - 0.5); share *= step(0.01, vec3(vBed.xy, 1.0 - vBed.x - vBed.y));
            base = share.x > share.y && share.x > share.z ? 10 : share.y > share.z ? 9 : 5; float most = max(share.x, max(share.y, share.z));
            vec3 rest = vec3(base == 10 ? -9.0 : share.x, base == 9 ? -9.0 : share.y, base == 5 ? -9.0 : share.z); float then = max(rest.x, max(rest.y, rest.z));
            gain = 0.5 * smoothstep(0.22, 0.0, most - then); if (gain > 0.0) next = rest.x == then ? 10 : rest.y == then ? 9 : 5;
          }
          Skin s = skin(base, smooth_, p, px, py, e, sun, away);
          if (next >= 0) { Skin o = skin(next, N, p, px, py, e, sun, away); s.colour = mix(s.colour, o.colour, gain); s.rough = mix(s.rough, o.rough, gain); s.normal = normalize(mix(s.normal, o.normal, gain)); s.open = mix(s.open, o.open, gain); s.lit = mix(s.lit, o.lit, gain); }
          if (vBed.z > 0.99) {
            // No moss below the water, but mud and sand that fill the gaps between the stones, thickest where it is calm.
            s.colour.g = min(s.colour.g, max(s.colour.r, s.colour.b)); vec4 q = texture2D(uNoise, pW.xz * 0.13 + 0.2), r = texture2D(uNoise, pW.xz * 0.71);
            float mud = smoothstep(0.34, 0.62, q.r * 0.6 + r.g * 0.4 - 0.22 * (s.height - 0.5)) * mix(0.45, 0.92, smoothstep(0.05, -0.45, vW.y));
            s.colour = mix(s.colour * (0.7 + 0.6 * r.b), vec3(0.155, 0.130, 0.088) * (0.75 + 0.5 * r.r), mud); s.normal = normalize(vec3(s.normal.xy * (1.0 - 0.8 * mud), s.normal.z)); s.open = mix(s.open, 1.0, 0.8 * mud); s.lit = mix(s.lit, 1.0, 0.8 * mud);
          }
          // Loose stones lie on the ground: what grows there stops at them. (Three defines USE_INSTANCING in vertex shaders only.)
          if (vLoose < 0.5 && vBed.z < 0.5 && (vWn.y > 0.5 || (vClass != 4 && vClass != 12 && vClass < 18))) { // nor does it climb the face of a quay
          if (SOFT[vClass] > 0.0) {
            vec4 m = around(vW.xz); if (int(m.x) != vClass && int(m.y) == vClass) m = vec4(m.y, m.x, 0.0, m.w); // right on the edge, the map may be a pixel off
            int other = int(m.y);
            // Bridges lie over other ground than their own.
            if (int(m.x) == vClass && other >= 0 && border(m, vW.xz, 0.0) < 0.75) {
              Skin o = skin(other, N, p, px, py, e, sun, away);
              float soft_ = frayed(vClass, other) ? 0.34 : 0.16, f = smoothstep(soft_, -soft_, border(m, vW.xz, 0.55 * (s.height - o.height)));
              s.colour = mix(s.colour, o.colour, f); s.normal = normalize(mix(s.normal, o.normal, f)); s.rough = mix(s.rough, o.rough, f); s.open = mix(s.open, o.open, f); s.lit = mix(s.lit, o.lit, f);
            }
            if (m.w > 0.5 && int(m.x) == vClass && other >= 0) {
              // Earth and dust gather on hard ground beside green, moss and shade where rock goes into the soil, and grass is worn thin at its edge.
              bool g0 = green(vClass), g1 = green(other); vec4 q = texture2D(uNoise, pW.xz * 0.23);
              if (!g0 && g1 && vClass != 9) s.colour = mix(s.colour, vec3(0.120, 0.098, 0.068) * (0.6 + 0.8 * q.b), 0.62 * exp(-m.z / 0.22) * smoothstep(0.30, 0.65, q.g));
              if (vClass == 9 && g1) { s.colour = mix(s.colour, vec3(0.060, 0.082, 0.026) * (0.6 + q.b), 0.75 * smoothstep(1.7, 0.1, m.z + 1.6 * (q.r - 0.5)) * smoothstep(0.35, 0.6, q.g + 0.2 * (0.5 - s.height)) * smoothstep(0.55, 0.9, N.y)); s.open *= 1.0 - 0.30 * exp(-m.z / 0.35); }
              // Sand and grit washed to the kerb, and a damp line right in the corner.
              if (vClass == 1 && other == 12) { float dusty = exp(-m.z / 0.30) * smoothstep(0.22, 0.62, q.g + 0.3 * (q.b - 0.5)); s.colour = mix(s.colour, vec3(0.30, 0.265, 0.215) * (0.6 + 0.8 * q.b), 0.55 * dusty); s.colour *= 1.0 - 0.45 * exp(-m.z / 0.035); }
              // Grit and crumbs from the path lie in the worn edge, on both sides of it.
              if (away < 16.0 && m.z < 0.6 && frayed(vClass, other)) for (int k = 0; k < 2; k++) {
                vec2 c_ = pW.xz / (k == 0 ? 0.030 : 0.052) + 17.0 * float(k), i = floor(c_), f = fract(c_) - 0.5 - 0.35 * (vec2(lot(i + 1.7), lot(i + 5.3)) - 0.5); float one = lot(i + 9.1), size = 0.16 + 0.20 * lot(i + 3.9);
                float stone = step(one, (g0 ? 0.42 : 0.30) * exp(-m.z / (g0 ? 0.13 : 0.20)) * smoothstep(0.30, 0.55, q.b)) * smoothstep(size, size - 0.10, length(f * vec2(1.0, 0.8 + 0.6 * lot(i + 4.4)))) * smoothstep(16.0, 8.0, away);
                s.colour = mix(s.colour, vec3(0.190, 0.178, 0.160) * (0.55 + 0.9 * lot(i + 2.2)), stone); s.normal = normalize(vec3(mix(s.normal.xy, f * 1.6, stone), s.normal.z)); s.lit = mix(s.lit, 1.0, stone);
              }
              if (vClass == 1) {
                // Wheels keep to the same two bands of every lane and polish them; oil drips between them. The strip along the kerb keeps its grit.
                vec4 w1 = texture2D(uNoise, pW.xz * 0.011 + 0.4), w2 = texture2D(uNoise, pW.xz * 0.05); float d = broad(vW.xz) + 0.35 * (w1.r - 0.5) + 0.10 * (w2.g - 0.5), lane = mod(d, 3.4), use = smoothstep(7.8, 6.6, d) * smoothstep(0.30, 0.55, w1.g * 0.5 + w1.b * 0.2 + 0.18) * smoothstep(140.0, 60.0, away);
                float track = use * (exp(-pow((lane - 0.98) / 0.27, 2.0)) + exp(-pow((lane - 2.48) / 0.27, 2.0))), oil = use * exp(-pow((lane - 1.73) / 0.22, 2.0)) * smoothstep(0.35, 0.65, w2.r);
                s.colour *= (1.0 - 0.23 * track) * (1.0 - 0.20 * oil); s.colour = mix(s.colour, vec3(dot(s.colour, vec3(0.33))) * vec3(0.98, 1.0, 1.03), 0.5 * track); s.rough -= 0.20 * track + 0.08 * oil; s.normal.xy *= 1.0 - 0.60 * track;
                // Hollows near the kerb that dry last.
                float damp = smoothstep(0.57, 0.68, w2.r * 0.55 + w1.b * 0.45) * smoothstep(2.6, 0.6, d); s.colour *= 1.0 - 0.42 * damp; s.rough = mix(s.rough, 0.42, 0.8 * damp); s.normal.xy *= 1.0 - 0.6 * damp;
              }
              // Fallen leaves, seeds and catkins: a few anywhere, more where the wind drops them against a kerb.
              if (!g0 && away < 26.0 && vClass != 9 && vClass != 10) {
                float drift = (other == 12 ? 0.60 * exp(-m.z / 0.13) : g1 ? 0.14 * exp(-m.z / 0.30) : 0.0) * smoothstep(0.40, 0.62, q.r) + 0.008 * smoothstep(0.5, 0.7, q.g);
                for (int k = 0; k < 2; k++) {
                  vec2 c_ = pW.xz / 0.060 + 31.0 * float(k), i = floor(c_); if (lot(i + 6.6) > drift) continue; vec2 f = fract(c_) - 0.5 - 0.4 * (vec2(lot(i + 1.3), lot(i + 8.2)) - 0.5); float a = 6.28 * lot(i + 2.9); f = mat2(cos(a), sin(a), -sin(a), cos(a)) * f;
                  float half_ = (0.15 + 0.08 * lot(i + 4.1)) * (1.0 - pow(abs(f.y) / 0.40, 1.6)), leaf = smoothstep(0.0, -0.03 - fwidth(f.x), abs(f.x) - half_) * step(abs(f.y), 0.40) * smoothstep(26.0, 14.0, away), sort = lot(i + 5.5);
                  s.colour = mix(s.colour, (sort < 0.35 ? vec3(0.17, 0.13, 0.05) : sort < 0.75 ? vec3(0.105, 0.075, 0.045) : vec3(0.085, 0.11, 0.035)) * (0.7 + 0.6 * lot(i + 7.7)) * (1.0 - 0.25 * smoothstep(0.03, 0.0, abs(f.x))), leaf); s.normal = normalize(vec3(mix(s.normal.xy, vec2(sign(f.x) * 0.25, 0.1), leaf), s.normal.z)); s.rough = mix(s.rough, 0.7, leaf); s.lit = mix(s.lit, 1.0, leaf);
                }
              }
              // Feet and wheels press the middle of a gravel way hard and pale, and push the loose stones to its sides.
              if (vClass == 5) { float trod = smoothstep(0.25, 1.3, m.z + 0.9 * (q.g - 0.5)) * smoothstep(0.93, 0.975, N.y); s.colour = mix(s.colour, vec3(0.275, 0.245, 0.200) * (0.72 + 0.35 * s.height + 0.30 * q.b), 0.55 * trod); s.normal = normalize(vec3(s.normal.xy * (1.0 - 0.45 * trod), s.normal.z)); }
              if (g0 && !g1 && other != 12) s.colour = mix(s.colour, vec3(0.135, 0.108, 0.070) * (0.5 + s.height), 0.70 * exp(-m.z / 0.26) * smoothstep(0.30, 0.58, q.g));
            }
          }
          }
          gNormal = N * s.normal.z + T * s.normal.x + B * s.normal.y;
          if (second > 0.12) {
            vec2 p2 = vec2(dot(pW, T2), dot(pW, B2));
            Skin o = skin(vClass, smooth_, p2, vec2(dot(wx, T2), dot(wx, B2)), vec2(dot(wy, T2), dot(wy, B2)), vec3(dot(eye, T2), dot(eye, B2), e.z), vec3(dot(uSun, T2), dot(uSun, B2), sun.z), away);
            // The higher of the two shows, so that grains stay whole instead of turning into a blur of both.
            float f = smoothstep(0.32, 0.68, second + 0.55 * (o.height - s.height)) * smoothstep(0.12, 0.24, second);
            s.colour = mix(s.colour, o.colour, f); s.rough = mix(s.rough, o.rough, f); s.open = mix(s.open, o.open, f); s.lit = mix(s.lit, o.lit, f); gNormal = mix(gNormal, N * o.normal.z + T2 * o.normal.x + B2 * o.normal.y, f);
          }
          // Where the rock is steep it is broken, not worn round: faces that lean each their own way, cracks between them, and a shadow wherever the next block stands out towards the sun.
          if (vClass == 9 && vLoose < 0.5 && vBed.z < 0.5 && uDeep > 0.0) {
            vec4 q = texture2D(uNoise, p * 0.11 + 0.21), q2 = texture2D(uNoise, p * 0.83); float steep_ = smoothstep(0.86, 0.60, look_.y + 0.24 * (q.r - 0.5)) * smoothstep(70.0, 40.0, away);
            if (steep_ > 0.01) {
              vec3 at = pW + 0.22 * (texture2D(uNoise, pW.xz * 0.05 + vW.y * 0.04).gbr - 0.5) + 0.012 * (q2.gbr - 0.5); vec4 n1, n2; float o1, o2; vec4 b1 = blocks(at, look_, vec3(3.3, 1.25, 2.3), n1, o1), b2 = blocks(at + 3.7, look_, vec3(0.95, 0.40, 0.70), n2, o2);
              // Smaller pieces only where the rock is shattered, and not from afar. Most joints are closed and show as a change of face alone.
              float small_ = smoothstep(0.50, 0.62, q.g * 0.7 + q.b * 0.3) * smoothstep(34.0, 16.0, away), blur = 0.0010 * away, w1 = 0.003 + 0.024 * smoothstep(0.35, 0.70, q.b) * o1, split = max(smoothstep(0.50, 0.62, o1) * smoothstep(w1 + 0.003 + blur, w1 - 0.002, b1.w), small_ * 0.85 * smoothstep(0.52, 0.60, o2) * smoothstep(0.007 + blur, 0.001, b2.w));
              vec3 lean = b1.xyz * 0.80 + b2.xyz * 0.62 * small_; gNormal = normalize(gNormal + steep_ * (lean - gNormal * dot(lean, gNormal)));
              float thrown = smoothstep(0.02, 0.40, n1.w) * smoothstep(0.05, 0.45, dot(uSun, n1.xyz)) * smoothstep(0.09 * n1.w + 0.006 + blur, 0.09 * n1.w - 0.006 - blur, b1.w) * smoothstep(0.35, 0.60, o1), thrown2 = small_ * smoothstep(0.02, 0.40, n2.w) * smoothstep(0.05, 0.45, dot(uSun, n2.xyz)) * smoothstep(0.05 * n2.w + 0.004 + blur, 0.05 * n2.w - 0.004 - blur, b2.w);
              s.lit *= 1.0 - steep_ * max(0.85 * split, 0.72 * max(thrown, thrown2)); s.open *= 1.0 - steep_ * max(0.45 * split, 0.30 * smoothstep(0.16, 0.0, b1.w) * smoothstep(0.0, 0.3, n1.w));
              // Each face has weathered for its own time; edges that stand out are knocked pale.
              s.colour *= 1.0 + steep_ * (0.30 * b1.x + 0.24 * small_ * b2.y + 0.14 * smoothstep(0.030, 0.010, abs(b1.w - 0.028)) * smoothstep(0.0, -0.3, n1.w)); s.colour = mix(s.colour, vec3(0.075, 0.062, 0.047) * (0.5 + q2.b), 0.80 * split * steep_); // earth and needles at the bottom
              // Moss and soil hold on in the cracks and on what lies flat enough.
              float moss = steep_ * smoothstep(0.50, 0.66, q.b * 0.6 + q2.g * 0.4) * max(smoothstep(0.12, 0.02, b1.w) * smoothstep(0.5, 0.7, o1) * 0.85, smoothstep(0.62, 0.80, gNormal.y));
              s.colour = mix(s.colour, vec3(0.050, 0.068, 0.018) * (0.5 + 1.3 * q2.b), moss); s.rough = mix(s.rough, 1.0, moss);
            }
          }
          // The waterline: black lichen and weed on stone and walls, damp ground above the reach of the waves.
          if (vW.y < 0.75 && vW.y > -0.7) {
            vec4 q = texture2D(uNoise, (pW.xz + vW.y * 0.7) * 0.19), q2 = texture2D(uNoise, (pW.xz + vW.y) * 1.3); float h = vW.y + 0.34 * (q.g - 0.5) + 0.16 * (q2.g - 0.5);
            bool stone_ = vClass == 9 || abs(N.y) < 0.5; float damp = smoothstep(0.30, 0.05, h);
            if (stone_) {
              s.colour *= mix(vec3(1.0), vec3(0.40, 0.40, 0.38), smoothstep(0.40, 0.22, h) * 0.85);
              s.colour = mix(s.colour, vec3(0.050, 0.062, 0.020) * (0.5 + q2.b), 0.75 * smoothstep(0.12, -0.02, h) * smoothstep(0.30, 0.55, q.r * 0.5 + q2.r * 0.5));
              s.rough = mix(s.rough, 0.34, smoothstep(0.26, 0.05, h));
            } else if (vClass != 10) { s.colour *= mix(1.0, 0.74, damp); s.rough = mix(s.rough, 0.45, smoothstep(0.22, 0.05, h)); }
          }
          vec3 c = s.colour;
          #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
            c *= vColor.rgb; // boulders, each its own shade
          #endif
          diffuseColor.rgb = c; gRough = s.rough; gLit = s.lit; gOpen = mix(1.0, s.open, 0.9);
          gNormal = normalize(gNormal);
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gNormal, 0.0)).xyz);')
      .replace('#include <lights_fragment_begin>', shaded.begin).replace('#include <lights_fragment_end>', shaded.end);
  };
  return m;
}
