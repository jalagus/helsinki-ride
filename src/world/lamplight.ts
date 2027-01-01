// Street lamps lighting what is around them. There are thousands, far too
// many for real light sources, so their light is worked out once into a map
// seen from above, and every material adds what the map says where it stands.
import * as THREE from 'three';
import { areaOf } from './crossings';
import type { World } from './data';
import { finish, type Parts } from './parts';
import { toWorld } from './plane';
import type { Terrain } from './terrain';
import { type SkyView } from './skyView';
import { hang } from './hung';
import { LAMPS } from './underpass';

const STEP = 2, REACH = 26, HEIGHT = 5.6; // metres
/** How many underpasses the shaders look through. */
export const BORES = 16;
const PARS = `uniform sampler2D uLampMap; uniform float uLampOn, uLampHalf; uniform highp vec2 uLampMid; uniform vec4 uBoreAt[${BORES}], uBoreSize[${BORES}];`;
const LIGHT = `
  float inBore = 1.0;
  if (uLampOn > 0.001) {
    // Out of view space: a vector times a rotation is the same as its inverse times the vector.
    vec3 lampW = cameraPosition - vViewPosition * mat3(viewMatrix), lampN = normalize(normal * mat3(viewMatrix));
    vec4 lampM = texture2D(uLampMap, (lampW.xz - uLampMid) / (2.0 * uLampHalf) + 0.5);
    vec3 lampL = vec3((lampM.r - 0.5) * ${(2 * REACH).toFixed(1)}, max(lampM.a * 64.0 - lampW.y, -3.0), (lampM.g - 0.5) * ${(2 * REACH).toFixed(1)});
    float lampE = lampM.b * lampM.b * (0.12 + 0.88 * max(dot(lampN, normalize(lampL + vec3(0.0, 0.01, 0.0))), 0.0)) * smoothstep(-2.5, 0.5, lampL.y);
    vec3 lampC = material.diffuseColor * vec3(1.0, 0.66, 0.36) * lampE * uLampOn; reflectedLight.directDiffuse += lampC; notSun += lampC;
  }
  #include <lights_fragment_end>
  {
    // Inside an underpass little of the sky is left, and lamps on the ceiling burn all day.
    vec3 w = cameraPosition - vViewPosition * mat3(viewMatrix), n = normalize(normal * mat3(viewMatrix));
    for (int i = 0; i < ${BORES}; i++) {
      vec4 a = uBoreAt[i], b = uBoreSize[i]; vec2 d = w.xz - a.xy; vec2 q = vec2(dot(d, a.zw), dot(d, vec2(-a.w, a.z)));
      if (b.x < 0.5) break; if (w.y > b.z + 0.03 || w.y < b.w - 0.2 || abs(q.y) > b.y + 0.05 || q.x < -0.5 || q.x > b.x + 0.5) continue;
      float in_ = max(min(q.x, b.x - q.x), 0.0);
      // Light comes in by both mouths, each filling less of the view the further in one is: what looks towards one gets more of it than what looks away. Concrete hands some of it on, so it reaches a third further than the plain view.
      float r_ = 1.3 * sqrt(2.0 * b.y * max(b.z - b.w, 1.0) / 3.1416), out_ = dot(n.xz, a.zw); vec2 m_ = max(vec2(q.x, b.x - q.x), 0.0), view_ = 1.0 - m_ / sqrt(m_ * m_ + r_ * r_);
      float sky = mix(1.0, 0.02 + view_.x * (0.5 - 0.5 * out_) + view_.y * (0.5 + 0.5 * out_), smoothstep(-0.5, 0.8, min(q.x, b.x - q.x)));
      inBore = sky; reflectedLight.indirectDiffuse *= sky; reflectedLight.indirectSpecular *= sky;
      float s = mod(q.x, ${LAMPS.toFixed(1)}) - ${(LAMPS / 2).toFixed(1)}; vec3 along = vec3(a.z, 0.0, a.w), to = along * -s + vec3(-a.w, 0.0, a.z) * -q.y + vec3(0.0, b.z - 0.12 - w.y, 0.0);
      float near = dot(to, to), e = (0.14 + 0.86 * max(dot(n, to / sqrt(near)), 0.0)) * 9.0 / (near + 0.9) * smoothstep(-0.5, 0.6, in_) * mix(1.0, 0.34, uLampOn);
      vec3 lampC = material.diffuseColor * vec3(1.0, 0.86, 0.66) * e;
      if (abs(q.y) < 0.10 && abs(s) < 0.62 && w.y > b.z - 0.10) lampC += vec3(1.0, 0.88, 0.70) * 5.0 * mix(1.0, 0.3, uLampOn);
      reflectedLight.directDiffuse += lampC; notSun += lampC;
      break;
    }
  }`;

/** An underpass as the shaders have it: mouth and direction, then length, half width, ceiling and floor. */
export type Bore4 = readonly [at: THREE.Vector4, size: THREE.Vector4];
export const boreOf = (b: Terrain['bores'][number]): Bore4 => [new THREE.Vector4(b.u.a[0], b.u.a[1], b.dx, b.dz), new THREE.Vector4(b.len, b.u.w / 2, b.u.c, Math.min(b.u.a[2], b.u.b[2]))];
/** The first underpasses of a sheet, for the shaders; `aimBores` puts the nearest in their place. */
export const boreUniforms = (terrain: Terrain) => {
  const list = Array.from({ length: BORES }, (_, i) => (terrain.bores[i] ? boreOf(terrain.bores[i]) : [new THREE.Vector4(), new THREE.Vector4()]));
  return { uBoreAt: { value: list.map((b) => b[0]) }, uBoreSize: { value: list.map((b) => b[1]) } };
};
/** Other underpasses, the nearest first. */
export function aimBores(u: ReturnType<typeof boreUniforms>, list: readonly Bore4[]) { for (let i = 0; i < BORES; i++) { const b = list[i]; if (b) { u.uBoreAt.value[i].copy(b[0]); u.uBoreSize.value[i].copy(b[1]); } else { u.uBoreAt.value[i].set(0, 0, 0, 0); u.uBoreSize.value[i].set(0, 0, 0, 0); } } }
export const BORE_PARS = `uniform vec4 uBoreAt[${BORES}], uBoreSize[${BORES}];`;

/** A lamp: x, z, height above the sea and above the ground, share of a street lamp's light. */
export type Spot = [x: number, z: number, y: number, up: number, share?: number];
/** All lamps of a map or a block that light what is around them. */
export function spotsOf(world: World, terrain: Terrain, own: readonly Spot[] = []): Spot[] {
  const spots: Spot[] = world.lamps.map(([lx, lz, a, kind]) => { const out = kind ? 0 : 0.9, up = kind === 1 ? 8.6 : kind === 2 ? 0.85 : HEIGHT, x = lx + Math.sin(a) * out, z = lz + Math.cos(a) * out; return [x, z, (terrain.deck(x, z) ?? terrain.ground(x, z)) + up, kind === 2 ? 1.5 : up, kind === 1 ? 1.5 : kind === 2 ? 0.3 : 1]; });
  for (const h of hang(world, terrain)) spots.push([h.x, h.z, h.y - 0.4, h.y - 0.4 - terrain.street(h.x, h.z)]);
  spots.push(...own);
  return spots;
}
/** The light of lamps as a picture from above: which way the lamps lie, how bright and how high. */
export function* lampNumbers(spots: readonly Spot[], half: number, mid: readonly [number, number] = [0, 0]): Parts<{ out: Uint8Array<ArrayBuffer>; n: number }> {
  let turn = 0; const n = (2 * half) / STEP, sum = new Float32Array(n * n * 4), out = new Uint8Array(n * n * 4), r = Math.ceil(REACH / STEP);
  for (const [x, z, y, up, share = 1] of spots) {
    if (++turn % 32 === 0) yield; const ci = Math.floor((x - mid[0] + half) / STEP), cj = Math.floor((z - mid[1] + half) / STEP);
    for (let j = Math.max(0, cj - r); j <= Math.min(n - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(n - 1, ci + r); i++) {
      const dx = x - mid[0] - ((i + 0.5) * STEP - half), dz = z - mid[1] - ((j + 0.5) * STEP - half), d = Math.hypot(dx, dz);
      if (d > REACH) continue;
      const w = (share * (1 - (d / REACH) ** 2) ** 2) / (1 + (d / up) ** 2), k = (j * n + i) * 4;
      sum[k] += dx * w; sum[k + 1] += dz * w; sum[k + 2] += w; sum[k + 3] += y * w;
    }
  }
  for (let k = 0; k < sum.length; k += 4) {
    if (k % 131072 === 0) yield; const w = sum[k + 2] || 1;
    out[k] = 255 * (0.5 + sum[k] / w / (2 * REACH)); out[k + 1] = 255 * (0.5 + sum[k + 1] / w / (2 * REACH));
    out[k + 2] = 255 * Math.sqrt(Math.min(1, sum[k + 2])); out[k + 3] = Math.min(255, (255 * sum[k + 3]) / w / 64);
  }
  return { out, n };
}
function lampMap(spots: readonly Spot[], half: number, mid: readonly [number, number] = [0, 0]) {
  const { out, n } = finish(lampNumbers(spots, half, mid)), map = new THREE.DataTexture(out, n, n, THREE.RGBAFormat);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export class Lamplight {
  readonly uniforms;

  /** `own` are lamps an area has besides those of the streets, as in `spots` below. */
  constructor(world: World, terrain: Terrain, private sky: SkyView, own: [number, number, number, number, number][] = []) {
    const spots = spotsOf(world, terrain, own);
    const map = lampMap(spots, world.half);
    this.uniforms = { ...sky.uniforms, uLampMap: { value: map }, uLampOn: { value: 0 }, uLampHalf: { value: world.half }, uLampMid: { value: new THREE.Vector2() }, uPlaceAt: { value: new THREE.Vector2(...toWorld(areaOf(world), 0, 0)) },
      ...boreUniforms(terrain) };
  }

  /** Another square, or more lamps in it. */
  renew(spots: readonly Spot[], half: number, mid: readonly [number, number]) { const u = this.uniforms; u.uLampMap.value.dispose(); u.uLampMap.value = lampMap(spots, half, mid); u.uLampHalf.value = half; u.uLampMid.value.set(...mid); }
  get map() { return this.uniforms.uLampMap.value; }
  get power() { return this.uniforms.uLampOn.value; }
  set power(on: number) { this.uniforms.uLampOn.value = on; }

  /** The underpasses near the player. */
  bores(list: readonly Bore4[]) { aimBores(this.uniforms, list); }
  /** Let every material below `root` be lit. Safe to call again when new things have been added. */
  reach(root: THREE.Object3D) { light(root, this.uniforms, this.sky); }
}

/** Materials that are lit already. */
const lit = new WeakSet<THREE.Material>();
function light(root: THREE.Object3D, uniforms: Record<string, THREE.IUniform>, sky: Pick<SkyView, 'pars' | 'light'>) {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    for (const material of Array.isArray(m) ? m : m ? [m] : []) if (material instanceof THREE.MeshStandardMaterial && !lit.has(material)) patch(material, uniforms, sky);
  });
}

function patch(m: THREE.MeshStandardMaterial, uniforms: Record<string, THREE.IUniform>, sky: Pick<SkyView, 'pars' | 'light'>) {
  lit.add(m);
  // Three tells shaders apart by this key, so it must still tell the originals apart.
  const make = m.onBeforeCompile, key = `lamps ${m.customProgramCacheKey()}`;
  m.onBeforeCompile = (s, r) => {
    make.call(m, s, r);
    Object.assign(s.uniforms, uniforms);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARS}\n${sky.pars}`).replace('#include <lights_fragment_end>', LIGHT + sky.light);
  };
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
}
