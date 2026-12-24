// Ground surfaces: class numbers shared with tools/map/build.py, and the
// material that paints them. Everything is computed; there are no image files.
import * as THREE from 'three';
import { EDGE_GLSL, type GroundMap } from './groundMap';
import { LAYER, LUMP_GLSL, SHADED, SURFACE_GLSL, type Layer, type SurfaceTextures } from './textures';

/** Shared by every material that shows relief. `uDeep` 1 = full depth, 0 = flat. */
export interface SurfaceUniforms { uLumps: THREE.IUniform; uColour: THREE.IUniform; uRelief: THREE.IUniform; uSun: THREE.IUniform; uDeep: THREE.IUniform<number> }
export const surfaceUniforms = (t: SurfaceTextures, sun: THREE.Vector3): SurfaceUniforms => ({ uColour: { value: t.colour }, uRelief: { value: t.relief }, uLumps: { value: t.lumps }, uSun: { value: sun }, uDeep: { value: 1 } });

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
const LOOKS_LIKE: Layer[] = ['turf', 'asphalt', 'asphalt', 'cobble', 'paver', 'gravel', 'turf', 'turf', 'litter', 'rock', 'sand', 'litter', 'granite', 'asphalt', 'turf', 'planks', 'asphalt', 'asphalt'];

export function groundMaterial(noise: THREE.Texture, look: SurfaceUniforms, map: GroundMap['uniforms']): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  const shaded = SHADED('gLit', 'gOpen');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, look, map, { uNoise: { value: noise }, uColours: { value: SURFACE_COLOURS.map((c) => new THREE.Color(c)) } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aClass; flat varying int vClass; varying vec3 vW, vWn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvClass = int(aClass + 0.5); 
#ifdef USE_INSTANCING
  vW = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; mat3 turnW = mat3(instanceMatrix); vWn = normalize(turnW * (normal / vec3(dot(turnW[0], turnW[0]), dot(turnW[1], turnW[1]), dot(turnW[2], turnW[2]))));
#else
  vW = (modelMatrix * vec4(position, 1.0)).xyz; vWn = normal;
#endif
`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        flat varying int vClass; varying vec3 vW, vWn;
        uniform sampler2D uNoise; ${GREEN_GLSL} ${SURFACE_GLSL} ${LUMP_GLSL} ${EDGE_GLSL}
        const int LOOK[${SURFACES.length}] = int[${SURFACES.length}](${LOOKS_LIKE.map((l) => LAYER[l]).join(', ')});
        float lot(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        /** Repairs: squares of newer asphalt with a sealed edge. Slope of the edge, how much of it is new, and the tar. */
        vec4 repairs(vec2 p) {
          vec2 q = mat2(0.94, 0.34, -0.34, 0.94) * p / 9.0, i = floor(q); if (lot(i) < 0.72) return vec4(0.0);
          vec2 size = vec2(0.5 + 1.3 * lot(i + 3.0), 0.4 + 0.7 * lot(i + 5.0)), d = (q - i - 0.3 - 0.4 * vec2(lot(i + 7.0), lot(i + 9.0))) * 9.0, a = abs(d) - size;
          float e = max(a.x, a.y) + 0.05 * (texture2D(uNoise, p * 0.9).g - 0.5), lip = smoothstep(0.05, 0.0, abs(e)); vec2 out_ = a.x > a.y ? vec2(sign(d.x), 0.0) : vec2(0.0, sign(d.y));
          return vec4((out_ * mat2(0.94, 0.34, -0.34, 0.94)) * lip * -0.22, smoothstep(0.02, -0.02, e), lip);
        }
        float gRough, gLit = 1.0, gOpen = 1.0; vec3 gNormal;
        struct Skin { vec3 colour, normal; float rough, height, open, lit; };
        /** Everything about surface 'k' at 'p' metres across it. */
        Skin skin(int k, vec3 N, vec2 p, vec2 px, vec2 py, vec3 e, vec3 sun, float away) {
          int layer = LOOK[k]; bool laid = k == 3 || k == 4 || k == 15;
          vec4 roam = texture2D(uNoise, p * 0.017 + 0.63);
          Surf s = readSurface(layer, p, px, py, e, sun, away, vec2(laid ? -1.0 : roam.r));
          p += s.shift;
          vec4 big = texture2D(uNoise, p * 0.006), mid = texture2D(uNoise, p * 0.045 + 0.37), fine = texture2D(uNoise, p * 0.31), grain = texture2D(uNoise, p * 1.7);
          vec3 c = s.colour; float rough = s.rough;
          // Relief larger than single stones: dents and wear, clods, split rock.
          int kind = layer == ${LAYER.asphalt} ? 0 : k == 9 ? 3 : 2;
          float much = kind != 2 ? 1.0 : k == 3 ? 0.22 : k == 4 || k == 12 ? 0.10 : k == 15 || k == 17 ? 0.0 : k == 6 ? 0.55 : k == 10 ? 0.40 : 0.85;
          vec4 bumps = lump(kind, p, px, py) * much;
          if (layer == ${LAYER.asphalt} && k != 17) {
            c *= k == 1 ? vec3(1.20, 1.22, 1.23) : vec3(1.40, 1.42, 1.42);
            c *= 0.78 + 0.26 * mid.r + 0.30 * (big.r - 0.5) + 0.16 * (fine.g - 0.5);
            // Old oil and water marks, a little new asphalt, and cracks, some of them sealed with tar.
            float stain = smoothstep(0.55, 0.85, texture2D(uNoise, p * 0.052 + 0.11).g), fresh = smoothstep(0.62, 0.66, texture2D(uNoise, p * 0.0075 + 0.7).g);
            // How worn the street is changes from block to block.
            float worn_ = smoothstep(0.40, 0.62, texture2D(uNoise, p * 0.0052 + 0.4).r) * (1.0 - fresh); vec4 split = lump(1, p, px, py), fix = k == 1 ? repairs(p) * smoothstep(60.0, 30.0, away) : vec4(0.0);
            split *= worn_ * (1.0 - fix.z); bumps.xy += split.xy * 1.2 - fix.xy; bumps.w = max(bumps.w * (0.5 + 0.5 * worn_) * (1.0 - fix.z), split.w);
            c *= (1.0 - 0.50 * split.w) * (1.0 - 0.26 * bumps.w) * (1.0 + 5.0 * bumps.z); c = mix(c, vec3(0.050, 0.050, 0.053) + 0.35 * c, fix.z * 0.55) * (1.0 - 0.55 * fix.w); rough = mix(rough, 0.55, fix.w * 0.7);
            c *= (1.0 - 0.16 * stain) * (1.0 - 0.12 * fresh); rough -= 0.10 * stain;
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
            float flat_ = smoothstep(0.55, 0.92, N.y), lum = dot(c, vec3(0.3, 0.6, 0.1));
            c = mix(lum * vec3(1.02, 0.80, 0.62), lum * vec3(0.74, 0.73, 0.70), clamp(flat_ * 0.8 + 0.5 * (mid.b - 0.5), 0.0, 1.0)) * (0.34 + 0.72 * mid.r);
            // Crystals, down to a millimetre or two.
            { float n_ = 1.0 - smoothstep(4.0, 14.0, away); vec4 g1 = texture2D(uNoise, p * 2.9), g2 = texture2D(uNoise, p * 7.7); c *= 1.0 + n_ * ((g1.b - 0.5) * 0.7 + (g2.g - 0.5) * 0.5); s.normal.xy += n_ * (vec2(g1.b, g2.b) - 0.5) * 0.5; }
            // Black streaks where water runs down.
            vec4 run = texture2D(uNoise, vec2(p.x * 0.42, p.y * 0.035) + 0.2); c *= 1.0 - (1.0 - flat_) * 0.55 * smoothstep(0.52, 0.72, run.g * 0.7 + run.b * 0.3);
            // Lichen: black crusts, and pale ones that spread in rings with a sharp edge.
            float crust = smoothstep(0.47, 0.60, fine.g * 0.55 + mid.b * 0.45), pale = smoothstep(0.55, 0.585, fine.r * 0.45 + grain.r * 0.25 + mid.g * 0.30);
            c *= mix(1.0, 0.46, crust * (0.35 + 0.65 * flat_)); c = mix(c, vec3(0.285, 0.280, 0.245) * (0.75 + 0.5 * grain.b), 0.62 * pale); rough = 0.92;
            // Moss in cushions: thick, bright where it is dry, and only where it can hold on.
            vec4 tuft = texture2D(uNoise, p * 5.3); float moss = smoothstep(0.50, 0.545, mid.g * 0.42 + big.r * 0.22 + fine.g * 0.24 + 0.16 * (1.0 - s.height) - 0.10 * (1.0 - flat_));
            c = mix(c, mix(vec3(0.050, 0.066, 0.012), vec3(0.205, 0.215, 0.026), clamp(0.55 * fine.b + 0.9 * (tuft.g - 0.25), 0.0, 1.0)) * (0.55 + 0.75 * tuft.b), moss * smoothstep(0.34, 0.62, N.y));
            s.normal.xy += moss * (vec2(tuft.g, tuft.b) - 0.5) * 0.9;
          } else if (k == 12) {
            c *= 0.75 + 0.4 * mid.r;
            // Upright faces: rain has drawn dark streaks down them, and algae hold on in patches.
            if (N.y < 0.5) { vec4 run = texture2D(uNoise, vec2(p.x * 0.11, p.y * 0.022) + 0.4); c *= 0.80 * (1.0 - 0.30 * smoothstep(0.42, 0.78, run.g * 0.6 + run.b * 0.4)); c = mix(c, vec3(0.090, 0.105, 0.052) * (0.6 + 0.8 * grain.b), 0.30 * smoothstep(0.50, 0.72, mid.g * 0.6 + fine.r * 0.4)); }
          }
          else if (k == 10) {
            // Dry sand is pale, trodden and damp sand a little darker and browner; needles and grit gather here and there.
            c *= 0.62 + 0.14 * mid.r + 0.10 * (big.r - 0.5) + 0.10 * (fine.g - 0.5); c *= mix(vec3(1.0), vec3(0.80, 0.77, 0.72), smoothstep(0.42, 0.70, big.g * 0.5 + mid.g * 0.5));
            c = mix(c, vec3(0.16, 0.125, 0.085), 0.35 * smoothstep(0.60, 0.74, fine.r * 0.6 + grain.g * 0.4));
          }
          else { c *= 0.76 + 0.44 * mid.r + 0.2 * (big.r - 0.5); }
          if (kind == 3) c *= (1.0 - 0.55 * bumps.w) * (0.85 + 2.2 * bumps.z);
          else if (kind == 2) c *= clamp(1.0 + 3.5 * bumps.z, 0.55, 1.35) * (1.0 - 0.25 * bumps.w);
          s.normal = normalize(vec3(s.normal.xy - bumps.xy * s.normal.z, s.normal.z)); s.open *= 1.0 - 0.55 * bumps.w;
          Skin o; o.colour = max(c, 0.0); o.normal = s.normal; o.rough = clamp(rough, 0.05, 1.0); o.height = s.height; o.open = s.open; o.lit = s.lit;
          return o;
        }
        bool green(int k) { return k == 0 || k == 6 || k == 7 || k == 8 || k == 11 || k == 14; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 N = normalize(vWn), T = vec3(1.0, 0.0, 0.0), B = vec3(0.0, 0.0, 1.0);
          // Rock shows its broken faces. Laid walls are straight, so their courses follow them; on uneven ground that would swing the pattern about.
          if (vClass == 9) { vec3 flat_ = normalize(cross(dFdx(vW), dFdy(vW))); flat_ *= sign(dot(flat_, N)); N = normalize(mix(N, flat_, 0.28)); }
          if (abs(N.y) < (vClass == 9 ? 0.74 : 0.6)) { T = vClass == 4 || vClass == 12 || vClass == 3 || vClass == 15 ? normalize(vec3(N.z, 0.0, -N.x)) : abs(N.x) > abs(N.z) ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0); B = vec3(0.0, 1.0, 0.0); }
          vec2 p = vec2(dot(vW, T), dot(vW, B)); vec2 px = dFdx(p), py = dFdy(p);
          vec3 eye = normalize(vW - cameraPosition), e = vec3(dot(eye, T), dot(eye, B), abs(dot(eye, N))), sun = vec3(dot(uSun, T), dot(uSun, B), dot(uSun, N));
          float away = length(vW - cameraPosition);
          Skin s = skin(vClass, N, p, px, py, e, sun, away);
          #ifndef USE_INSTANCING
          if (SOFT[vClass] > 0.0) {
            vec4 m = around(vW.xz); int other = int(m.y);
            // Bridges lie over other ground than their own.
            if (int(m.x) == vClass && other >= 0 && border(m, vW.xz, 0.0) < 0.75) {
              Skin o = skin(other, N, p, px, py, e, sun, away);
              float f = smoothstep(0.16, -0.16, border(m, vW.xz, 0.55 * (s.height - o.height)));
              s.colour = mix(s.colour, o.colour, f); s.normal = normalize(mix(s.normal, o.normal, f)); s.rough = mix(s.rough, o.rough, f); s.open = mix(s.open, o.open, f); s.lit = mix(s.lit, o.lit, f);
            }
            if (m.w > 0.5 && int(m.x) == vClass && other >= 0) {
              // Earth and dust gather on hard ground beside green, moss and shade where rock goes into the soil, and grass is worn thin at its edge.
              bool g0 = green(vClass), g1 = green(other); vec4 q = texture2D(uNoise, vW.xz * 0.23);
              if (!g0 && g1 && vClass != 9) s.colour = mix(s.colour, vec3(0.120, 0.098, 0.068) * (0.6 + 0.8 * q.b), 0.62 * exp(-m.z / 0.22) * smoothstep(0.30, 0.65, q.g));
              if (vClass == 9 && g1) { s.colour = mix(s.colour, vec3(0.060, 0.082, 0.026) * (0.6 + q.b), 0.75 * smoothstep(1.7, 0.1, m.z + 1.6 * (q.r - 0.5)) * smoothstep(0.35, 0.6, q.g + 0.2 * (0.5 - s.height)) * smoothstep(0.55, 0.9, N.y)); s.open *= 1.0 - 0.30 * exp(-m.z / 0.35); }
              if (g0 && !g1 && other != 12) s.colour = mix(s.colour, vec3(0.135, 0.108, 0.070) * (0.5 + s.height), 0.60 * exp(-m.z / 0.20) * smoothstep(0.35, 0.62, q.g));
            }
          }
          #endif
          vec3 c = s.colour;
          #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
            c *= vColor.rgb; // boulders, each its own shade
          #endif
          diffuseColor.rgb = c; gRough = s.rough; gLit = s.lit; gOpen = mix(1.0, s.open, 0.9);
          gNormal = normalize(N * s.normal.z + T * s.normal.x + B * s.normal.y);
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gNormal, 0.0)).xyz);')
      .replace('#include <lights_fragment_begin>', shaded.begin).replace('#include <lights_fragment_end>', shaded.end);
  };
  return m;
}
