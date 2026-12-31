// Things thinner than a point of the picture: wires, the bars of fences and railings, woven wire.
import { FLAG, flagged, LAYER, named } from '../draw/kinds';
import * as THREE from 'three';
import { pooled } from './pool';

/** What is seen on this layer is laid over the picture once sea, sky and haze are in it, so it can be truly transparent. See `Post.veils`. */
export const THIN = 1;

/** What the veils need to know of the picture they are laid over. Set by `Post`, for each picture anew. */
export const over = {
  /** The width of a point at one metre. 0: nothing is drawn wider than it is. */
  uFine: { value: 0 }, uSeen: { value: null as THREE.Texture | null }, uClip: { value: new THREE.Vector3() }, uThick: { value: new THREE.Vector3() },
};

const HIDDEN = `
  { // Nothing here is tested against depth by the hardware: the picture beneath has none left.
    float there = uClip.x / (uClip.y + texelFetch(uSeen, ivec2(gl_FragCoord.xy), 0).r * uClip.z); if (vDeep > there * 1.0005 + 0.02) discard;
    diffuseColor.a *= exp(-pow(uThick.x * vDeep, 1.15) - uThick.y * 0.003 * vDeep - min(uThick.z * vDeep * uThick.z * vDeep, 60.0));
  }`;

function laid(m: THREE.Material) {
  m.transparent = true; m.depthTest = m.depthWrite = false; m.forceSinglePass = true;
  // The picture keeps how far away each point is where others keep their opacity.
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
}

/** Share of a point that a bar `wide` metres across covers at distance `z`, where a point is `fine` wide at one metre. */
export const coverOf = (wide: number, z: number, fine: number) => (wide > 0 && fine * z > wide ? wide / (fine * z) : 1);

function widened(m: THREE.Material, veil: boolean) {
  const make = m.onBeforeCompile, key = `thin ${veil} ${m.customProgramCacheKey()}`;
  m.onBeforeCompile = (s, r) => {
    make.call(m, s, r); Object.assign(s.uniforms, over);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aThin; uniform float uFine; varying float vCover, vDeep;').replace('#include <begin_vertex>', `#include <begin_vertex>
      { float wide = 1.4 * length(aThin), need = uFine * (vDeep = -(modelViewMatrix * vec4(position, 1.0)).z); vCover = wide > 0.0 && need > wide ? wide / need : 1.0; ${veil ? 'transformed += aThin * (1.0 / vCover - 1.0);' : ''} }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCover, vDeep; uniform highp sampler2D uSeen; uniform vec3 uClip; uniform vec3 uThick;')
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n  if (vCover ${veil ? '>=' : '<'} 0.999) discard;${veil ? `\n  diffuseColor.a *= vCover;${HIDDEN}` : ''}`);
  };
  m.customProgramCacheKey = () => key;
  if (veil) { laid(m); m.side = THREE.FrontSide; } // both sides would count each bar twice
  return flagged(m, veil ? FLAG.prop.veil : FLAG.prop.bars); // the same bits for props and rails
}

/**
 * Meshes of bars that note how far each corner is from the middle of its bar (`aThin`, see `axes` in ground.ts); 0 stands for whatever is thick enough.
 * As long as a bar is wider than a point it is drawn like everything else. Further away it is drawn one point wide and as transparent as it is too wide,
 * so that it neither breaks into dots nor flickers. Faces must look outwards.
 */
/* `key`: those with the same one get the same materials. */
export function thinMeshes(make: () => THREE.Material, key?: string): (g: THREE.BufferGeometry) => THREE.Mesh {
  const all = () => [widened(make(), false), widened(make(), true)] as const, [near, far] = key ? pooled(`thin ${key}`, all) : all();
  return (g) => { const m = new THREE.Mesh(g, near), veil = new THREE.Mesh(g, far); veil.layers.set(THIN); veil.receiveShadow = true; m.add(veil); return m; };
}

/** Welded wire on plain sheets, with metres along and up as `uv`: upright wires close together, level ones further apart. It covers its share of each point at any distance. */
export const WIRE = { apart: [0.05, 0.20], thick: [0.0028, 0.0034] } as const;
export const wireMaterial = (w: { readonly apart: readonly number[]; readonly thick: readonly number[] } = WIRE, colour = '#4c5a52'): THREE.Material => pooled(`wire ${w.apart} ${w.thick} ${colour}`, () => woven(w, colour));
function woven({ apart, thick }: { readonly apart: readonly number[]; readonly thick: readonly number[] }, color: string): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide }), v = (p: readonly number[]) => `vec2(${p.map((n) => n.toFixed(4)).join(', ')})`;
  m.defines = { USE_UV: '' }; laid(m);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, over);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vDeep;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vDeep = -(modelViewMatrix * vec4(position, 1.0)).z;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDeep; uniform highp sampler2D uSeen; uniform vec3 uClip; uniform vec3 uThick;')
      .replace('#include <alphatest_fragment>', `
      { // Wires are round: seen along the fence they stand closer together, but are as thick as ever.
        vec2 apart = ${v(apart)}, w = max(fwidth(vUv), vec2(1e-5)), thick = ${v(thick)}; thick.x /= max(0.15, abs(dot(normalize(vNormal), normalize(vViewPosition))));
        vec2 d = apart * 0.5 - abs(fract(vUv / apart) - 0.5) * apart, share = 2.0 * thick / apart;
        vec2 c = clamp((thick - d) / w + 0.5, 0.0, 1.0) * min(vec2(1.0), 2.0 * thick / w); c = mix(c, share, smoothstep(0.3, 0.8, w / apart));
        diffuseColor.a *= 1.0 - (1.0 - c.x) * (1.0 - c.y); if (diffuseColor.a < 0.003) discard;
      }${HIDDEN}`);
  };
  m.customProgramCacheKey = () => `wire fence ${apart} ${thick}`; return named(m, 'wire', { layer: LAYER.wire.welded, own: [...apart, ...thick] });
}
