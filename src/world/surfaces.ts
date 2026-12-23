// Ground surfaces: class numbers shared with tools/map/build.py, and the
// material that paints them. Everything is computed; there are no image files.
import * as THREE from 'three';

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

export function groundMaterial(noise: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: noise };
    s.uniforms.uColours = { value: SURFACE_COLOURS.map((c) => new THREE.Color(c)) };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aClass; flat varying int vClass; varying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvClass = int(aClass + 0.5); vW = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        flat varying int vClass; varying vec3 vW;
        uniform sampler2D uNoise; ${GREEN_GLSL}
        // Joints between stones of size s, softened as they shrink on screen.
        float joints(vec2 p, vec2 s, float w, out vec2 id) {
          p.x += step(1.0, mod(p.y / s.y, 2.0)) * s.x * 0.5;
          id = floor(p / s);
          vec2 f = abs(fract(p / s) - 0.5) * s, fw = fwidth(vW.xz) + 0.0005;
          vec2 e = smoothstep(s * 0.5 - w - fw, s * 0.5 - w * 0.3 + fw, f);
          return max(e.x, e.y) * clamp(1.0 - max(fw.x, fw.y) * 2.5 / min(s.x, s.y), 0.0, 1.0);
        }
        /** Thin wandering lines where a noise field crosses its middle. */
        float cracks(vec2 p, float w) {
          vec2 q = p + (texture2D(uNoise, p * 0.09).rg - 0.5) * 2.2;
          float n = texture2D(uNoise, q * 0.021).g - 0.5, l = abs(n) / (fwidth(n) + 1e-5);
          return smoothstep(w, 0.0, abs(n)) * smoothstep(0.52, 0.66, texture2D(uNoise, p * 0.0091 + 0.21).g) * smoothstep(60.0, 12.0, length(vViewPosition)) * step(0.0, l);
        }
        float gRough, gHeight;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 p = vW.xz, id;
          vec4 big = texture2D(uNoise, p * 0.006), mid = texture2D(uNoise, p * 0.045 + 0.37), fine = texture2D(uNoise, p * 0.31), grain = texture2D(uNoise, p * 1.7), grit = texture2D(uNoise, p * 6.3 + 0.13);
          vec3 c = uColours[vClass];
          gRough = 0.95; gHeight = 0.0;   // height in metres; only its slope matters
          bool green = vClass == 0 || vClass == 6 || vClass == 7 || vClass == 8 || vClass == 11 || vClass == 14;
          if (vClass == 1 || vClass == 2 || vClass == 13) {
            // Asphalt: stone chips in worn binder, stains, patches and cracks.
            float chip = smoothstep(0.55, 0.8, grit.a * 0.5 + grit.b * 0.5);
            c *= 0.84 + 0.20 * mid.r + 0.16 * (big.r - 0.5) + 0.12 * (fine.g - 0.5) + 0.20 * (grain.b - 0.5) + 0.16 * (grit.b - 0.5);
            c = mix(c, vec3(0.36, 0.35, 0.33), chip * 0.30);
            float patchy = smoothstep(0.58, 0.60, texture2D(uNoise, p * 0.013 + 0.7).g), stain = smoothstep(0.60, 0.78, texture2D(uNoise, p * 0.052 + 0.11).g);
            c *= (1.0 - 0.10 * patchy) * (1.0 - 0.16 * stain);
            float crack = cracks(p, 0.0042);
            c *= 1.0 - 0.60 * crack;
            gRough = 0.86 - 0.16 * patchy - 0.10 * stain; gHeight = 0.0016 * grit.b + 0.0012 * grain.b - 0.004 * crack;
          } else if (vClass == 3) {
            float j = joints(p, vec2(0.13, 0.11), 0.014, id); float tone = texture2D(uNoise, id * 0.0371).a;
            c *= (0.72 + 0.55 * tone) * (0.88 + 0.24 * mid.r) * (0.92 + 0.2 * (grain.b - 0.5));
            c = mix(c, vec3(0.10, 0.095, 0.08), j * 0.75);
            gRough = 0.8; gHeight = -0.010 * j + 0.004 * tone + 0.002 * grain.b;
          } else if (vClass == 4) {
            float j = joints(p, vec2(0.42, 0.28), 0.008, id); float tone = texture2D(uNoise, id * 0.0371).a;
            c *= (0.86 + 0.22 * tone) * (0.84 + 0.28 * mid.r) * (0.95 + 0.2 * (grain.b - 0.5));
            c = mix(c, vec3(0.13, 0.125, 0.11), j * 0.65);
            gRough = 0.85; gHeight = -0.005 * j + 0.002 * tone + 0.0008 * grit.b;
          } else if (vClass == 5) {
            c *= 0.72 + 0.28 * mid.r + 0.30 * (grain.a - 0.5) + 0.35 * (grit.b - 0.5) + 0.3 * (grit.a - 0.5) + 0.15 * big.r;
            gHeight = 0.004 * grit.b + 0.004 * grain.b + 0.002 * grit.a;
          } else if (green) {
            c = greenColour(vClass, big, mid, fine, grain) * 0.92;
            if (vClass == 8) c = mix(c, vec3(0.105, 0.075, 0.045) * (0.7 + 0.8 * grain.b + 0.4 * grit.a), smoothstep(0.40, 0.62, fine.r));
            if (vClass == 0) c = mix(c, vec3(0.30, 0.25, 0.18) * (0.75 + 0.5 * grain.b), smoothstep(0.54, 0.66, mid.r) * 0.6);
            gRough = 1.0; gHeight = 0.016 * grain.b + 0.012 * grit.b;
          } else if (vClass == 9) {
            // Bedrock: broad smooth swells, darker seams, lichen and moss.
            float strata = texture2D(uNoise, p * vec2(0.03, 0.12)).g, seam = smoothstep(0.035, 0.0, abs(texture2D(uNoise, p * vec2(0.055, 0.02) + 0.3).g - 0.5));
            c *= 0.66 + 0.42 * strata + 0.25 * mid.r + 0.2 * (fine.b - 0.5) + 0.22 * (grain.b - 0.5);
            c = mix(c, c * vec3(1.12, 0.96, 0.88), smoothstep(0.5, 0.7, big.g));
            c *= 1.0 - 0.45 * seam;
            c = mix(c, vec3(0.42, 0.43, 0.34), smoothstep(0.62, 0.72, grain.g * 0.5 + fine.g * 0.5) * 0.5);
            c = mix(c, vec3(0.085, 0.12, 0.035) * (0.7 + 0.7 * grain.b), smoothstep(0.52, 0.66, mid.g * 0.5 + big.r * 0.5) * 0.85);
            gRough = 0.85; gHeight = 0.09 * mid.r + 0.035 * fine.b + 0.006 * grain.b - 0.02 * seam;
          } else if (vClass == 10) {
            c *= 0.86 + 0.16 * mid.r + 0.12 * (grain.b - 0.5) + 0.12 * (grit.a - 0.5);
            gHeight = 0.05 * fine.b + 0.016 * texture2D(uNoise, p * vec2(0.9, 0.5)).g + 0.0015 * grit.b;
          } else if (vClass == 15) {
            float j = joints(p, vec2(3.0, 0.14), 0.007, id); float grainy = texture2D(uNoise, vec2(p.x * 0.35, p.y * 5.0)).b;
            c *= (0.72 + 0.4 * texture2D(uNoise, id * 0.0371).a) * (0.75 + 0.5 * grainy) * (1.0 - 0.75 * j);
            gRough = 0.8; gHeight = -0.012 * j + 0.0015 * grainy;
          } else if (vClass == 16) {
            // Road paint, worn through to the asphalt in places.
            float worn = smoothstep(0.40, 0.62, fine.b * 0.5 + grit.b * 0.35 + mid.g * 0.25);
            c = mix(vec3(0.22), c, 0.35 + 0.65 * worn) * (0.9 + 0.12 * grain.b); gRough = 0.6; gHeight = 0.001 * grit.b;
          } else if (vClass == 12) {
            // Granite kerb stones, one metre each, lengthways whichever way they run.
            vec2 dir = abs(dFdx(vW.xz)); c *= 0.80 + 0.25 * mid.r + 0.30 * (grit.a - 0.5) + 0.2 * (grit.b - 0.5) + 0.0 * dir.x;
            gRough = 0.75; gHeight = 0.001 * grit.b;
          } else {
            c *= 0.85 + 0.25 * mid.r + 0.15 * (grain.b - 0.5) + 0.12 * (grit.b - 0.5); gHeight = 0.0015 * grit.b;
          }
          diffuseColor.rgb = max(c, 0.0);
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', BUMP('gHeight', '14.0', '70.0'));
  };
  return m;
}
