// Ground surfaces: class numbers shared with tools/map/build.py, and the
// material that paints them. Everything is computed; there are no image files.
import * as THREE from 'three';
import { LAYER, SHADED, SURFACE_GLSL, type Layer, type SurfaceTextures } from './textures';

/** Shared by every material that shows relief. `uDeep` 1 = full depth, 0 = flat. */
export interface SurfaceUniforms { uColour: THREE.IUniform; uRelief: THREE.IUniform; uSun: THREE.IUniform; uDeep: THREE.IUniform<number> }
export const surfaceUniforms = (t: SurfaceTextures, sun: THREE.Vector3): SurfaceUniforms => ({ uColour: { value: t.colour }, uRelief: { value: t.relief }, uSun: { value: sun }, uDeep: { value: 1 } });

export const SURFACES = [
  'yard', 'road', 'path', 'cobble', 'paver', 'gravel', 'lawn', 'meadow', 'forest', 'rock', 'sand', 'plants',
  'kerb', 'yardAsphalt', 'reed', 'wood', 'paint', 'rubber',
] as const;
export const WATER = 255;
export const SOLID = 128;

/** Map colours, also the base colour of each surface in 3D. */
export const SURFACE_COLOURS = [
  '#8b9767', '#7b7b7c', '#949392', '#8f877f', '#b0a99f', '#b5a488', '#78994f', '#939e5c', '#657a49', '#9a948e', '#d6c8a3', '#5f7f47',
  '#a5a29c', '#858585', '#a0a067', '#a08262', '#e4e4df', '#a0604e',
];
export const WATER_COLOUR = '#4d7ea3';
export const SOLID_COLOUR = '#c9a98c';

/** Rolling resistance compared with asphalt. */
export const DRAG = [2.6, 1, 1.05, 1.5, 1.15, 1.5, 2.6, 3.2, 3.6, 2.2, 5, 4, 1.1, 1.05, 5, 1.2, 1, 1.4];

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
    // Drier, yellower patches.
    c = mix(c, c * vec3(1.32, 1.08, 0.72), smoothstep(0.48, 0.72, mid.g * 0.6 + big.g * 0.4));
    return c;
  }`;

/** Which texture each surface class shows. */
const LOOKS_LIKE: Layer[] = ['turf', 'asphalt', 'asphalt', 'cobble', 'paver', 'gravel', 'turf', 'turf', 'litter', 'rock', 'sand', 'litter', 'granite', 'asphalt', 'turf', 'planks', 'asphalt', 'asphalt'];

export function groundMaterial(noise: THREE.Texture, look: SurfaceUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  const shaded = SHADED('gLit', 'gOpen');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, look, { uNoise: { value: noise }, uColours: { value: SURFACE_COLOURS.map((c) => new THREE.Color(c)) } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aClass; flat varying int vClass; varying vec3 vW, vWn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvClass = int(aClass + 0.5); vW = (modelMatrix * vec4(position, 1.0)).xyz; vWn = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        flat varying int vClass; varying vec3 vW, vWn;
        uniform sampler2D uNoise; ${GREEN_GLSL} ${SURFACE_GLSL}
        const int LOOK[${SURFACES.length}] = int[${SURFACES.length}](${LOOKS_LIKE.map((l) => LAYER[l]).join(', ')});
        /** Thin wandering lines where a noise field crosses its middle. */
        float cracks(vec2 p, float w) {
          vec2 q = p + (texture2D(uNoise, p * 0.09).rg - 0.5) * 0.9 + (texture2D(uNoise, p * 0.7).rg - 0.5) * 0.07;
          float n = texture2D(uNoise, q * 0.0085).g - 0.5;
          return smoothstep(w, w * 0.3, abs(n)) * smoothstep(0.60, 0.70, texture2D(uNoise, p * 0.0091 + 0.21).g) * smoothstep(45.0, 8.0, length(vViewPosition));
        }
        float gRough, gLit = 1.0, gOpen = 1.0; vec3 gNormal;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 N = normalize(vWn), T = vec3(1.0, 0.0, 0.0), B = vec3(0.0, 0.0, 1.0);
          if (abs(N.y) < 0.6) { T = normalize(vec3(N.z, 0.0, -N.x)); B = vec3(0.0, 1.0, 0.0); }
          vec2 p = vec2(dot(vW, T), dot(vW, B)); vec2 px = dFdx(p), py = dFdy(p);
          vec3 eye = normalize(vW - cameraPosition), e = vec3(dot(eye, T), dot(eye, B), abs(dot(eye, N))), sun = vec3(dot(uSun, T), dot(uSun, B), dot(uSun, N));
          float away = length(vW - cameraPosition);
          int layer = LOOK[vClass]; bool laid = vClass == 3 || vClass == 4 || vClass == 15;
          vec4 roam = texture2D(uNoise, p * 0.017 + 0.63);
          Surf s = readSurface(layer, p, px, py, e, sun, away, vec2(laid ? -1.0 : roam.r));
          p += s.shift;
          vec4 big = texture2D(uNoise, p * 0.006), mid = texture2D(uNoise, p * 0.045 + 0.37), fine = texture2D(uNoise, p * 0.31), grain = texture2D(uNoise, p * 1.7);
          vec3 c = s.colour; float rough = s.rough;
          if (layer == ${LAYER.asphalt} && vClass != 17) {
            c *= vClass == 1 ? vec3(0.98, 1.03, 1.08) : vec3(1.26, 1.30, 1.32);
            c *= 0.78 + 0.26 * mid.r + 0.30 * (big.r - 0.5) + 0.16 * (fine.g - 0.5);
            // Old oil and water marks, a little new asphalt, and cracks, some of them sealed with tar.
            float stain = smoothstep(0.55, 0.85, texture2D(uNoise, p * 0.052 + 0.11).g), fresh = smoothstep(0.62, 0.66, texture2D(uNoise, p * 0.0075 + 0.7).g);
            c *= (1.0 - 0.16 * stain) * (1.0 - 0.12 * fresh); rough -= 0.10 * stain;
            float crack = cracks(p, 0.0022); c *= 1.0 - 0.55 * crack;
            if (vClass == 16) {
              // Paint sits on the stones and has worn off their neighbours.
              float worn = smoothstep(0.30, 0.52, s.height * 0.55 + fine.b * 0.35 + mid.g * 0.22 - 0.10);
              c = mix(c, vec3(0.66, 0.66, 0.64) * (0.80 + 0.20 * grain.b), worn * 0.95); rough = mix(rough, 0.62, worn); s.normal.xy *= 0.7;
            }
          } else if (vClass == 17) { c = uColours[17] * (0.55 + 0.9 * s.height) * (0.85 + 0.25 * mid.r); }
          else if (layer == ${LAYER.turf} || vClass == 11) {
            // The texture gives the blades, the shared colour gives the lawn its overall tone.
            vec3 tone = greenColour(vClass, big, mid, fine, grain), own = c / max(dot(c, vec3(0.3, 0.6, 0.1)), 0.02);
            float light = clamp(dot(c, vec3(0.3, 0.6, 0.1)) / 0.115, 0.0, 2.2);
            c = mix(tone, own * dot(tone, vec3(0.3, 0.6, 0.1)), 0.35) * mix(1.0, light, 0.9 - 0.5 * smoothstep(6.0, 40.0, away)) * 0.92;
            if (vClass == 0) c = mix(c, vec3(0.20, 0.155, 0.105) * (0.5 + s.height), smoothstep(0.54, 0.66, mid.r) * 0.7);
            rough = 1.0;
          } else if (vClass == 8) {
            c *= 0.85 + 0.5 * mid.r; c = mix(c, uColours[8] * (0.4 + s.height), smoothstep(0.45, 0.65, mid.g) * 0.55);
          } else if (vClass == 9) {
            c *= 0.72 + 0.55 * mid.r; c = mix(c, vec3(0.075, 0.105, 0.030) * (0.5 + 1.1 * grain.b), smoothstep(0.52, 0.64, mid.g * 0.55 + big.r * 0.45 + 0.10 * (0.5 - s.height)) * 0.9 * smoothstep(0.5, 0.8, N.y));
          } else if (vClass == 12) { c *= 0.75 + 0.4 * mid.r; }
          else { c *= 0.76 + 0.44 * mid.r + 0.2 * (big.r - 0.5); }
          diffuseColor.rgb = max(c, 0.0); gRough = clamp(rough, 0.05, 1.0); gLit = s.lit; gOpen = mix(1.0, s.open, 0.9);
          gNormal = normalize(N * s.normal.z + T * s.normal.x + B * s.normal.y);
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gNormal, 0.0)).xyz);')
      .replace('#include <lights_fragment_begin>', shaded.begin).replace('#include <lights_fragment_end>', shaded.end);
  };
  return m;
}
