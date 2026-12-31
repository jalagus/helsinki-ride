// What street furniture is made of: shapes that carry colour, shine and kind of stuff, and one material that ages them.
import { FLAG, named } from '../draw/kinds';
import * as THREE from 'three';
import { pooled } from './pool';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Colour, roughness, metal, and stuff: 0 plastic and the like, 1 to 3 wood with its grain along x, y or z, 4 zinc, 5 paint on steel, 6 a boat's hull, 7 rope and cloth. */
export type Stuff = [colour: string, rough: number, metal: number, kind: number];
export const ZINC: Stuff = ['#8d9395', 0.48, 0.75, 4], DARK: Stuff = ['#2b2f31', 0.45, 0.3, 5], RUBBER: Stuff = ['#141516', 0.85, 0, 0], BOLT: Stuff = ['#a3a8aa', 0.3, 0.9, 0], CHROME: Stuff = ['#c9cdcf', 0.16, 0.95, 0];
export const painted = (c: string, rough = 0.42): Stuff => [c, rough, 0.15, 5], plastic = (c: string, rough = 0.5): Stuff => [c, rough, 0, 0], wood = (c: string, along: 1 | 2 | 3 = 1): Stuff => [c, 0.78, 0, along];

export function dress(g: THREE.BufferGeometry, [colour, rough, metal, kind]: Stuff) {
  const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, c = new THREE.Color(colour), a = new Float32Array(n * 3), s = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c.toArray(a, i * 3); s[i * 3] = rough; s[i * 3 + 1] = metal; s[i * 3 + 2] = kind; }
  for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k);
  q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.setAttribute('aStuff', new THREE.BufferAttribute(s, 3));
  return q;
}
export const join = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;
/** A box with softened edges, given by its middle. */
export const soft = (w: number, h: number, d: number, x: number, y: number, z: number, s: Stuff, r = 0.012) => dress(rounded(w, h, d, Math.min(r, w * 0.45, h * 0.45, d * 0.45)).translate(x, y, z), s);
/** The same few sizes are asked for again and again, and a copy costs a tenth of a new one. */
const boxes = new Map<string, THREE.BufferGeometry>();
function rounded(w: number, h: number, d: number, r: number) { const k = `${w} ${h} ${d} ${r}`; let g = boxes.get(k); if (!g) { if (boxes.size > 3000) boxes.clear(); g = new THREE.BufferGeometry().copy(new RoundedBoxGeometry(w, h, d, 1, r)); g.deleteAttribute('uv'); boxes.set(k, g); } return g.clone(); }
export const rod = (points: number[][], r: number, s: Stuff, sides = 8, tight = 0.2) =>
  dress(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, 'catmullrom', tight), points.length === 2 ? 1 : points.length * 5, r, sides), s);
/** A wire: a thin rod that notes how far it is from its own middle, for `thinMeshes`. */
export const wire = (points: number[][], r: number, s: Stuff) => { const g = rod(points, r, s, 4), n = g.getAttribute('normal'); return g.setAttribute('aThin', new THREE.Float32BufferAttribute(Float32Array.from(n.array, (v) => v * r), 3)); };
export const turned = (profile: number[][], s: Stuff, x = 0, z = 0, sides = 20) => dress(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides).translate(x, 0, z), s);
/** A disc or a bolt's head facing along an axis. */
export const disc = (r: number, thick: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z', s: Stuff, sides = 8) => { const g = new THREE.CylinderGeometry(r, r, thick, sides); if (axis === 'x') g.rotateZ(Math.PI / 2); if (axis === 'z') g.rotateX(Math.PI / 2); return dress(g.translate(x, y, z), s); };

export const NOISE_GLSL = `
  float grit(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float cloud(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(grit(i), grit(i + vec3(1, 0, 0)), f.x), mix(grit(i + vec3(0, 1, 0)), grit(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(grit(i + vec3(0, 0, 1)), grit(i + vec3(1, 0, 1)), f.x), mix(grit(i + vec3(0, 1, 1)), grit(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`;

/** The one below, the same for all who ask. */
export const propMaterial = (world = false, afloat?: { value: number }) => pooled(`prop ${world} ${!!afloat}`, () => freshProp(world, afloat));

/** Ages what it covers: grain and grey in wood, bloom on zinc, chipped paint and rust, grime from the ground up. Heights are the model's own unless `world`. */
export function freshProp(world = false, afloat?: { value: number }) {
  const m = named(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'prop', { flags: (world ? FLAG.prop.world : 0) | (afloat ? FLAG.prop.afloat : 0) });
  m.onBeforeCompile = (s) => {
    if (afloat) s.uniforms.uAfloat = afloat;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uAfloat; attribute vec3 aStuff; varying vec3 vStuff, vOwn; varying float vSeed;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vStuff = aStuff; vOwn = position; vSeed = 0.0;
        #ifdef USE_INSTANCING
          vSeed = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.311) * 40.0;
        #endif
        ${afloat ? `{ // Moored boats rise, nod and roll a little, each in its own time; masts swing the furthest.
          float roll = 0.017 * sin(uAfloat * 1.35 + vSeed) + 0.009 * sin(uAfloat * 2.1 + vSeed * 1.7), nod = 0.006 * sin(uAfloat * 1.7 + vSeed * 2.3);
          transformed += vec3(-position.y * roll, position.x * roll + position.z * nod + 0.022 * sin(uAfloat * 1.1 + vSeed * 0.6), -position.y * nod);
        }` : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vStuff, vOwn; varying float vSeed; float propRough, propMetal, propRelief;\n${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        int kind = int(vStuff.z + 0.5); vec3 p = vOwn + vSeed; propRough = vStuff.x; propMetal = vStuff.y; propRelief = 0.0;
        float px = length(fwidth(vOwn)), close = smoothstep(0.02, 0.003, px), near = smoothstep(0.12, 0.02, px); vec3 c = diffuseColor.rgb;
        float broad = cloud(p * 2.3), mid = mix(0.5, cloud(p * 11.0), near), fine = mix(0.5, cloud(p * 70.0), close);
        if (kind >= 1 && kind <= 3) {
          vec3 g = kind == 1 ? p.zyx : kind == 3 ? p.xyz : p.xzy; // the grain runs along the last one
          float ring = cloud(vec3(g.xy * 34.0, g.z * 1.6)), hair = mix(0.5, cloud(vec3(g.xy * 210.0, g.z * 5.0)), close), crack = close * smoothstep(0.80, 0.90, cloud(vec3(g.xy * 95.0, g.z * 2.2)));
          c *= 0.72 + 0.34 * ring + 0.24 * hair; c = mix(c, vec3(dot(c, vec3(0.34))) * vec3(1.12, 1.08, 1.0), 0.18 + 0.45 * smoothstep(0.35, 0.8, broad)); c *= 1.0 - 0.6 * crack;
          propRough = clamp(0.86 - 0.22 * ring, 0.4, 1.0); propRelief = (0.55 * hair + 0.45 * ring - crack) * 0.0012;
        } else if (kind == 4) {
          c *= 0.80 + 0.22 * mid + 0.14 * fine + 0.10 * broad; propRough = clamp(vStuff.x + 0.35 * (mid - 0.45), 0.2, 0.9);
        } else if (kind == 5) {
          float chip = near * smoothstep(0.74, 0.79, 0.62 * cloud(p * 24.0) + 0.38 * broad + 0.05 * fine); c *= 0.90 + 0.12 * broad + 0.08 * mid;
          c = mix(c, vec3(0.115, 0.052, 0.026) * (0.6 + 0.8 * fine), chip * 0.85); propRough = mix(clamp(vStuff.x + 0.22 * (mid - 0.4), 0.12, 1.0), 0.95, chip); propMetal *= 1.0 - chip; propRelief = -chip * 0.0006;
        } else if (kind == 6) {
          // Weed and scum at the waterline, chalky higher up.
          float foul = smoothstep(0.13, 0.0, vOwn.y + 0.07 * (cloud(vOwn * vec3(3.0, 9.0, 3.0)) - 0.5)); c *= 0.93 + 0.1 * broad; c = mix(c, vec3(0.045, 0.055, 0.022), foul * 0.85); propRough = mix(vStuff.x + 0.12 * (broad - 0.4), 0.9, foul);
        } else if (kind == 7) { float weave = mix(0.5, 0.5 + 0.5 * sin(vOwn.x * 900.0) * sin((vOwn.y + vOwn.z) * 900.0), smoothstep(0.004, 0.001, px)); c *= 0.78 + 0.2 * broad + 0.2 * weave; }
        else { c *= 0.94 + 0.09 * broad; propRough = clamp(vStuff.x + 0.16 * (mid - 0.45), 0.05, 1.0); }
        ${world ? '' : `// Splashes and dust off the ground.
        if (kind != 6 && kind != 7) { float dirt = smoothstep(0.42, 0.0, vOwn.y + 0.25 * (mid - 0.5)) * 0.55; c = mix(c, vec3(0.13, 0.115, 0.095), dirt * (0.55 + 0.45 * mid)); propRough = mix(propRough, 0.95, dirt); propMetal *= 1.0 - dirt; }`}
        diffuseColor.rgb = c;
      }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = propRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = propMetal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { // Relief from how the height changes across the screen.
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
        vec3 bent = abs(det) * normal - sign(det) * (dFdx(propRelief) * r1 + dFdy(propRelief) * r2); if (abs(det) > 1e-12) normal = normalize(bent);
      }`);
  };
  m.customProgramCacheKey = () => `prop ${world} ${!!afloat}`;
  return m;
}
