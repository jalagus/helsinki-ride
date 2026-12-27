// The air before the camera as one body: mist on low ground and water, dust that shows sunbeams, and the glow round street lamps.
// It is worked out in a block of cells (`WIDE` × `HIGH` × `DEEP`), wide apart far away, and laid out as tiles of one picture, since WebGL has nothing that writes into a volume.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CLOUD_SHADE, placeAt, type RingShadow } from './sunShadow';
import { SKY_LOOKUP, type Sky } from './sky';

const WIDE = 160, HIGH = 90, ACROSS = 8, DOWN = 8, DEEP = ACROSS * DOWN;
/** Metres of depth that the block reaches, and how much closer together its cells lie near the eye. Beyond it mist is reckoned in one step (`COMPOSE` in post.ts). */
export const REACH = 340;
const BEND = 2.2;

const CELLS = `
  const vec2 SIDE = vec2(${WIDE}.0, ${HIGH}.0); const float DEEP = ${DEEP}.0, REACH = ${REACH}.0;
  float depthOf(float k) { return REACH * pow(k / DEEP, ${BEND.toFixed(1)}); }
  float cellOf(float z) { return DEEP * pow(clamp(z / REACH, 0.0, 1.0), ${(1 / BEND).toFixed(5)}); }
  vec2 tile(float k) { return vec2(mod(k, ${ACROSS}.0), floor(k / ${ACROSS}.0)); }
  /** One layer of the block at a place in the picture. */
  vec4 layer(sampler2D block, vec2 uv, float k) { return textureLod(block, (tile(k) + clamp(uv, 0.5 / SIDE, 1.0 - 0.5 / SIDE)) / vec2(${ACROSS}.0, ${DOWN}.0), 0.0); }`;

/** How thick mist is at a place, per metre: it lies low, in patches that drift, torn at its upper edge. \`uMist\` and \`uNoise\` must be there. */
export const MIST = `
  const float LOW = 4.5;
  float patches(vec2 p, float time) { return 0.35 + 1.3 * smoothstep(0.30, 0.70, textureLod(uNoise, p * 0.0021 + time * 0.0006, 0.0).r); }
  float mistAt(vec3 p, float time) {
    float y = max(p.y, 0.0), torn = textureLod(uNoise, (p.xz + uPlaceAt) * 0.011 + vec2(time * 0.0022, y * 0.021), 0.0).b * 0.65 + textureLod(uNoise, (p.zx + uPlaceAt.yx) * 0.037 + vec2(y * 0.06, -time * 0.004), 0.0).g * 0.35;
    return uMist * patches(p.xz + uPlaceAt, time) * 0.0075 * exp(-y / LOW) * mix(1.0, smoothstep(0.24, 0.70, torn) * 2.0, smoothstep(0.3, 5.0, y) * 0.75 + 0.15);
  }`;

/** What each cell sends on per metre, and how much it takes away per metre. */
const FILL = `varying vec2 vUv; ${CLOUD_SHADE} ${SKY_LOOKUP}
  uniform highp sampler2DShadow uShadow; uniform mat4 uRing[3]; uniform vec4 uRingAt[3]; uniform sampler2D uLampMap, uNoise, uBefore;
  uniform float uLampOn, uHalf, uSunOn, uShafts, uMist, uTime, uKeep, uTurn; uniform vec2 uTan; uniform mat3 uToWorld; uniform vec3 uEye, uSun, uSunColour, uEyeWas; uniform mat4 uWas; uniform vec3 uWasAhead;
  ${CELLS} ${MIST}
  float sunAt(vec3 p, float deep) {
    for (int i = 0; i < 3; i++) if (deep < uRingAt[i].y) { vec4 c = uRing[i] * vec4(p, 1.0); return texture(uShadow, c.xyz / c.w); }
    return 1.0;
  }
  void main() {
    vec2 at = floor(gl_FragCoord.xy), t = floor(at / SIDE), cell = at - t * SIDE; float k = t.y * ${ACROSS}.0 + t.x;
    // Another point of the cell each time: what is kept of earlier frames makes their mean of it.
    float dither = fract(52.9829189 * fract(dot(cell, vec2(0.06711056, 0.00583715)))); vec3 j = fract(vec3(uTurn * 0.7549 + dither, uTurn * 0.5698 + dither * 7.0, uTurn * 0.6180 + dither));
    vec3 ray = uToWorld * vec3(((cell + j.xy) / SIDE * 2.0 - 1.0) * uTan, -1.0); float len = length(ray), z = depthOf(k + j.z); vec3 p = uEye + ray * z, way = ray / len;
    float toSun = dot(way, uSun), sun = 0.0; if (uSunOn > 0.0) sun = sunAt(p, z) * cloudShade(p.xz);
    float mist = uMist > 0.0 ? mistAt(p, uTime) : 0.0; vec3 sum = vec3(0.0);
    // Fine drops and dust send most light onwards, some to all sides. More than this towards a low sun, and the whole street lies in milk.
    float phase = 0.46 / pow(1.42 - toSun, 1.3) * 0.36 + 0.06;
    sum += uSunColour * phase * uShafts * 0.0025 * exp(-max(p.y, 0.0) / 45.0 - z * len / 55.0) * sun;
    if (mist > 0.0) {
      // Mist has the colour of the low sky behind it; the sun reaches its top first, and whoever looks towards the sun sees it glow.
      vec3 sky = notGreen(skyAt(normalize(vec3(way.x, max(way.y, 0.0) + 0.045, way.z)), 6.0) * 0.85 + skyAt(vec3(0.0, 1.0, 0.0), 6.0) * 0.14);
      float down = exp(-uMist * 0.0075 * LOW * exp(-max(p.y, 0.0) / LOW) / max(uSun.y, 0.04)), glow = 0.04 + 0.30 / pow(1.30 - toSun, 1.6) * 0.16;
      sum += mist * notGreen(sky + uSunColour * glow * sun * down);
    }
    if (uLampOn > 0.001) {
      // The bright part hangs round each lamp, not as a sheet between them.
      vec4 m = textureLod(uLampMap, p.xz / (2.0 * uHalf) + 0.5, 0.0); float up = m.a * 64.0 - p.y;
      sum += vec3(1.0, 0.66, 0.36) * m.b * m.b * mix(smoothstep(0.0, 6.5, up), smoothstep(-0.6, 0.4, up), m.b * m.b * m.b) * uLampOn * 0.0004 * (1.0 + 7.0 * m.b * m.b * exp(-max(up, 0.0) * 0.8)) * (1.0 + mist * 160.0);
    }
    vec4 now = vec4(sum, mist);
    // The same place in the frame before.
    ray = uToWorld * vec3(((cell + 0.5) / SIDE * 2.0 - 1.0) * uTan, -1.0); p = uEye + ray * depthOf(k + 0.5); vec4 c = uWas * vec4(p, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5; float was = cellOf(dot(p - uEyeWas, uWasAhead)) - 0.5;
    if (uKeep > 0.0 && c.w > 0.0 && uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0 && was < DEEP - 1.0) { was = max(was, 0.0); now = mix(now, mix(layer(uBefore, uv, floor(was)), layer(uBefore, uv, min(floor(was) + 1.0, DEEP - 1.0)), fract(was)), uKeep); }
    gl_FragColor = now;
  }`;

/** From the eye to the far side of each cell: all the light on that way, and the share of what lies behind that comes through. */
const SUM = `varying vec2 vUv; uniform sampler2D uBlock; uniform vec2 uTan; ${CELLS}
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy), side = ivec2(${WIDE}, ${HIGH}), t = at / side, cell = at - t * side; int k = t.y * ${ACROSS} + t.x; float len = length(vec3(((vec2(cell) + 0.5) / SIDE * 2.0 - 1.0) * uTan, 1.0)), left = 1.0, was = 0.0; vec3 sum = vec3(0.0);
    for (int i = 0; i <= k; i++) {
      vec4 s = texelFetch(uBlock, ivec2(i % ${ACROSS}, i / ${ACROSS}) * side + cell, 0); float to = depthOf(float(i) + 1.0), wide = (to - was) * len, through = exp(-s.a * wide); was = to;
      sum += s.rgb * left * (s.a > 1e-6 ? (1.0 - through) / s.a : wide); left *= through;
    }
    gl_FragColor = vec4(sum, left);
  }`;

/** \`airTo(uv, z)\`: light from the air up to depth z (rgb), and what share of the light from there arrives (alpha). */
export const AIR_LOOKUP = `uniform sampler2D uAir; uniform float uAirOn; ${CELLS}
  vec4 airTo(vec2 uv, float z) {
    float k = cellOf(z) - 1.0, a = floor(k), f = k - a; vec4 none = vec4(0.0, 0.0, 0.0, 1.0);
    return mix(a < 0.0 ? none : layer(uAir, uv, a), layer(uAir, uv, clamp(a + 1.0, 0.0, DEEP - 1.0)), f);
  }`;

export interface AirNow { camera: THREE.PerspectiveCamera; tan: THREE.Vector2; time: number; cut: boolean; sunColour: THREE.Color; lamps: { map: THREE.Texture | null; power: number }; half: number }

export class Air {
  private make = () => new THREE.WebGLRenderTarget(WIDE * ACROSS, HIGH * DOWN, { type: THREE.HalfFloatType, depthBuffer: false });
  private blocks = [this.make(), this.make()]; private sum = this.make(); private fill; private add; private turn = 0; private kept = 0;

  constructor(private sky: Sky, noise: THREE.Texture) {
    const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => ({ u: uniforms, quad: new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false })) });
    this.fill = pass(FILL, {
      ...sky.aurora.uniforms, ...placeAt, uSky: { value: sky.panorama.texture }, uShadow: { value: null }, uRing: { value: [] }, uRingAt: { value: [] }, uLampMap: { value: null }, uNoise: { value: noise }, uBefore: { value: null }, uLampOn: { value: 0 }, uHalf: { value: 1 }, uSunOn: { value: 0 }, uShafts: { value: 0 }, uMist: { value: 0 }, uTime: { value: 0 }, uKeep: { value: 0 }, uTurn: { value: 0 },
      uTan: { value: new THREE.Vector2() }, uToWorld: { value: new THREE.Matrix3() }, uEye: { value: new THREE.Vector3() }, uSun: { value: sky.dir }, uSunColour: { value: new THREE.Color() }, uEyeWas: { value: new THREE.Vector3() }, uWas: { value: new THREE.Matrix4() }, uWasAhead: { value: new THREE.Vector3() },
    });
    this.add = pass(SUM, { uBlock: { value: null }, uTan: this.fill.u.uTan });
  }

  /** The player has gone over into another area, whose metres are counted from elsewhere. */
  shift(by: THREE.Vector3) { const u = this.fill.u; u.uEyeWas.value.add(by); u.uWas.value.multiply(new THREE.Matrix4().makeTranslation(-by.x, 0, -by.z)); }
  /** Forget the frames before: the light has changed all at once. */
  restart() { this.kept = 0; }

  /** Work it out for this view. Null: the air is clear. */
  update(r: THREE.WebGLRenderer, { camera, tan, time, cut, sunColour, lamps, half }: AirNow): THREE.Texture | null {
    const { look, weather, sun } = this.sky, u = this.fill.u, shadow = sun.shadow as RingShadow, map = shadow.map?.depthTexture;
    if (look.shafts <= 0 && lamps.power <= 0.001 && weather.mist <= 0) { this.kept = 0; return null; }
    u.uShadow.value = map; u.uRing.value = shadow.rings.matrices; u.uRingAt.value = shadow.rings.ends; u.uSunOn.value = map && look.power > 0 ? 1 : 0; u.uShafts.value = look.shafts; u.uSunColour.value.copy(sunColour);
    u.uLampMap.value = lamps.map; u.uLampOn.value = lamps.map ? lamps.power : 0; u.uHalf.value = half; u.uMist.value = weather.mist; u.uTime.value = time; u.uTurn.value = this.turn = (this.turn + 1) % 1024;
    u.uTan.value.copy(tan); u.uToWorld.value.setFromMatrix4(camera.matrixWorld); u.uEye.value.copy(camera.position); if (cut) this.kept = 0; u.uKeep.value = Math.min(0.92, this.kept / (this.kept + 1)); u.uBefore.value = this.blocks[1].texture;
    r.setRenderTarget(this.blocks[0]); this.fill.quad.render(r);
    this.add.u.uBlock.value = this.blocks[0].texture; r.setRenderTarget(this.sum); this.add.quad.render(r);
    this.blocks.reverse(); this.kept++;
    u.uWas.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); u.uEyeWas.value.copy(camera.position); camera.getWorldDirection(u.uWasAhead.value);
    return this.sum.texture;
  }

  dispose() { for (const t of [...this.blocks, this.sum]) t.dispose(); for (const p of [this.fill, this.add]) { (p.quad.material as THREE.Material).dispose(); p.quad.dispose(); } }
}
