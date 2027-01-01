// How much of the sky each place sees: little in a narrow yard or a dense
// wood, all of it out on the ice. Worked out once at start for the whole map
// at several heights, by looking from every point past houses, hills and
// trees. Every material dims its share of sky light by it.
import { begin, type Later, type Parts } from './parts';
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { MapData } from './data';
import { SOLID } from './surfaces';

/** Metres between points, metres in the maps of what stands in the way, and heights above the ground. */
export const STEP = 4, LEVELS = [0.6, 4, 9, 16, 26, 45];
const FINE = 2;
/** Crowns by kind: radius and lowest leaves as shares of the height, and how much light is lost per metre. */
const CROWN = { leaf: [0.30, 0.28, 0.13], birch: [0.20, 0.30, 0.10], pine: [0.19, 0.55, 0.13], spruce: [0.17, 0.06, 0.24], alder: [0.22, 0.22, 0.13], apple: [0.38, 0.26, 0.12], bush: [0.4, 0, 0], log: [0, 0, 0], snag: [0, 0, 0] } as const;

const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** What stands at a spot: `uTop` holds the top of the house there and, where one can go beneath it, the height of its underside. */
export const SHUT = `/** Is a point inside a house? Beneath what hangs (a porch, a passage, a carport) it is not. */
  bool shut(float y, vec2 house) { return y < house.r && y > house.g; }`;
const LOOK = `varying vec2 vUv; uniform sampler2D uTop, uWood, uLand; uniform float uHalf, uSize, uLevel;
  ${SHUT}
  float land(vec2 p) { return textureLod(uLand, ((p + uHalf) / ${STEP.toFixed(1)} + 0.5) / uSize, 0.0).r; }
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  void main() {
    vec2 here = (vUv * 2.0 - 1.0) * uHalf; vec3 at = vec3(here.x, land(here) + uLevel, here.y); vec4 sum = vec4(0.0);
    // Inside a house there is nothing to see; such points are filled from their neighbours afterwards.
    if (shut(at.y + 0.3, textureLod(uTop, vUv, 0.0).rg)) { gl_FragColor = vec4(0.0); return; }
    float turn = hash(gl_FragCoord.xy + uLevel * 7.0);
    for (int a = 0; a < 8; a++) for (int e = 0; e < 4; e++) {
      // Even over the half sphere above.
      float phi = (float(a) + turn + float(e) * 0.37) * 0.7853982, up = (float(e) + 0.5) / 4.0, flat_ = sqrt(1.0 - up * up), seen = 1.0, t = 2.2; vec3 d = vec3(cos(phi) * flat_, up, sin(phi) * flat_);
      for (int k = 0; k < 14; k++) {
        vec3 p = at + d * t; if (p.y > 95.0) break; vec2 uv = p.xz / (2.0 * uHalf) + 0.5;
        if (p.y < land(p.xz) || shut(p.y, textureLod(uTop, uv, 0.0).rg)) { seen = 0.0; break; }
        vec3 w = textureLod(uWood, uv, 0.0).rgb; if (p.y < w.r && p.y > w.g) seen *= exp(-w.b * min(t * 0.32, 7.0));
        t *= 1.32;
      }
      sum += vec4(d, 1.0) * seen;
    }
    sum /= 32.0; gl_FragColor = vec4(sum.w, sum.xyz * 0.5 + 0.5);
  }`;
const FILL = `varying vec2 vUv; uniform highp sampler2DArray uRaw; uniform int uLayer;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy); vec4 sum = vec4(0.0); float all = 0.0, own = texelFetch(uRaw, ivec3(p, uLayer), 0).a;
    // Smooth over the coarse sampling, or reach out of a house for the nearest open air.
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec4 c = texelFetch(uRaw, ivec3(p + ivec2(x, y), uLayer), 0); float w = c.a <= 0.0 ? 0.0 : exp(-float(x * x + y * y) * (own > 0.0 ? 1.1 : 0.5)); sum += c * w; all += w; }
    gl_FragColor = all > 0.0 ? sum / all : vec4(0.35, 0.5, 0.65, 0.5);
  }`;

/** Points across the block of reflected light. */
export const FLOW = 128;
const ABOVE = `float skyLevel(float h) { return ${LEVELS.slice(1).map((v, i) => `clamp((h - ${LEVELS[i].toFixed(1)}) / ${(v - LEVELS[i]).toFixed(1)}, 0.0, 1.0)`).join(' + ')}; }`;
const PARS = `uniform highp sampler2DArray uSkyView; uniform sampler2D uSkyLand; uniform float uSkySize, uSkyHalf, uSkyOn; uniform highp vec2 uSkyMid;
  uniform highp sampler3D uFlowR, uFlowG, uFlowB; uniform vec2 uFlowAt; uniform float uFlowOn, uFlowGain; uniform vec3 uBelowSky;
  ${ABOVE}
  /** What is seen of the sky at a point: x how much of it, yzw which way the open part lies. */
  vec4 skyView(vec3 p) {
    float h = p.y - texture2D(uSkyLand, ((p.xz - uSkyMid + uSkyHalf) / ${STEP.toFixed(1)} + 0.5) / uSkySize).r, l = skyLevel(h);
    vec2 uv = (p.xz - uSkyMid) / (2.0 * uSkyHalf) + 0.5; float a = floor(l), f = l - a;
    vec4 v = mix(texture(uSkyView, vec3(uv, a)), texture(uSkyView, vec3(uv, min(a + 1.0, ${(LEVELS.length - 1).toFixed(1)}))), f); v.yzw = v.yzw * 2.0 - 1.0;
    float out_ = max(max(abs(uv.x - 0.5), abs(uv.y - 0.5)) * 2.0 - 0.97, 0.0) / 0.03; return mix(v, vec4(1.0, 0.0, 0.5, 0.0), clamp(max(out_, (h - 45.0) / 25.0), 0.0, 1.0));
  }
  /** Sunny grass turns white walls green; eyes make much less of that than a camera does. */
  vec3 lessGreen(vec3 c) { return vec3(c.r, min(c.g, mix(max(c.r, c.b), c.g, 0.35)), c.b); }
  /** Light thrown back by what stands around (see bounce.ts): for each colour its mean and which way it comes from. Returns how far to trust it. */
  float flowAt(vec3 p, out mat3 way, out vec3 mean) {
    way = mat3(0.0); mean = vec3(0.0);
    vec2 uv = (p.xz - uFlowAt) / ${(FLOW * STEP).toFixed(1)} + 0.5; float in_ = uFlowOn * smoothstep(0.49, 0.42, max(abs(uv.x - 0.5), abs(uv.y - 0.5))); if (in_ <= 0.0) return 0.0;
    vec3 q = vec3(uv, (skyLevel(p.y - texture2D(uSkyLand, ((p.xz - uSkyMid + uSkyHalf) / ${STEP.toFixed(1)} + 0.5) / uSkySize).r) + 0.5) / ${LEVELS.length.toFixed(1)});
    vec4 r = texture(uFlowR, q), g = texture(uFlowG, q), b = texture(uFlowB, q); mean = vec3(r.x, g.x, b.x) * uFlowGain; way = mat3(r.yzw, g.yzw, b.yzw) * uFlowGain; return in_;
  }`;
/** What a smooth surface mirrors, looked for in the picture of the frame before. The picture's alpha holds how far away each point was. Water sets its own `MIRROR_MOST`, `MIRROR_STEPS` and `MIRROR_PALE`: it mirrors wide views, and what is in bright sun has a warm
 * tint that film bleaches out, but that shows as pink where only a small part is thrown back. */
const MIRROR = `#ifndef MIRROR_MOST
  #define MIRROR_MOST 12.0
  #define MIRROR_STEPS 18
  #define MIRROR_PALE 0.0
  #endif
  uniform sampler2D uLast; uniform mat4 uLastView; uniform vec3 uLastEye; uniform float uLastOn;
  vec3 bleached(vec3 c) { c = min(c, vec3(MIRROR_MOST)); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return mix(c, vec3(l), MIRROR_PALE * smoothstep(0.15, 0.8, l)); }
  /** From p along d: the colour found there, and how far to trust it. */
  vec4 mirrored(vec3 p, vec3 d) {
    float jit = 0.8 + 0.4 * fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uLastOn, vec2(0.06711056, 0.00583715)))), t = 0.35 * jit, was = 0.0;
    for (int i = 0; i < MIRROR_STEPS; i++) {
      vec3 q = p + d * t; vec4 c = uLastView * vec4(q, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5; if (c.w <= 0.1 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0.0);
      // The distance is kept in 16 bits, half a metre a step from 512 m on: less than a step is no hit, or far water finds itself and mirrors no cloud. As seek() in src/gpu/lib/past.wgsl.
      float far = distance(q, uLastEye), gap = far - textureLod(uLast, uv, 0.0).a;
      if (gap > max(0.02, far / 1024.0) && gap < max(0.6, (t - was) * 1.6)) {
        float lo = was, hi = t;
        for (int k = 0; k < 5; k++) { float m = (lo + hi) * 0.5; q = p + d * m; c = uLastView * vec4(q, 1.0); uv = c.xy / c.w * 0.5 + 0.5; if (distance(q, uLastEye) > textureLod(uLast, uv, 0.0).a) hi = m; else lo = m; }
        vec2 e = smoothstep(vec2(0.0), vec2(0.10), uv) * smoothstep(vec2(1.0), vec2(0.90), uv); vec4 s = textureLod(uLast, uv, 0.0); float met = 1.0;
        #ifndef STILL_WATER
          met -= smoothstep(1.0, 2.0, (distance(q, uLastEye) - s.a) / ((t - was) * 0.06 + 0.05 + far / 512.0)); // what goes by behind something may not take that one's colour
        #endif
        return vec4(bleached(s.rgb), e.x * e.y * met);
      }
      was = t; t *= 1.36;
    }
    // Nothing in the way: the sky, if that part of it is in the picture.
    vec4 c = uLastView * vec4(d, 0.0); vec2 uv = c.xy / c.w * 0.5 + 0.5; if (c.w <= 0.0 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0.0);
    vec4 s = textureLod(uLast, uv, 0.0);
    #ifndef STILL_WATER
      // Or something further off than the steps went, as in past.wgsl: left out, panes showed a bright stand-in for the sky there, torn along the outline of far houses and trees.
      if (s.a <= 29000.0) {
        for (int k = 0; k < 2; k++) { c = uLastView * vec4(p + d * min(s.a, 30000.0), 1.0); uv = c.xy / c.w * 0.5 + 0.5; if (c.w <= 0.1 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0.0); s = textureLod(uLast, uv, 0.0); }
        vec2 o = smoothstep(vec2(0.0), vec2(0.10), uv) * smoothstep(vec2(1.0), vec2(0.90), uv); return vec4(bleached(s.rgb), o.x * o.y * smoothstep(50.0, 75.0, s.a));
      }
    #endif
    vec2 e = smoothstep(vec2(0.0), vec2(0.10), uv) * smoothstep(vec2(1.0), vec2(0.90), uv); float sky = e.x * e.y;
    #ifdef STILL_WATER
      sky = -sky; // whether something stands in front of it is not known here
    #endif
    return s.a > 29000.0 ? vec4(bleached(s.rgb), sky) : vec4(0.0);
  }`;
/** After Three has added up its light. \`w\` is the place and \`n\` the direction of the surface; \`inBore\` (lamplight.ts) is how much gets into an underpass. */
const LIGHT = `
  if (uSkyOn > 0.0) {
    vec3 w = cameraPosition - vViewPosition * mat3(viewMatrix), n = normalize(normal * mat3(viewMatrix)), eye = normalize(w - cameraPosition), r = reflect(eye, n);
    // A little out from walls, whose own house would otherwise be in the way.
    vec3 out_ = w + n * 2.6 * (1.0 - abs(n.y)); vec4 v = skyView(out_); mat3 way; vec3 mean; float real = flowAt(out_, way, mean); mean *= inBore; way *= inBore; vec3 toward = vec3(v.y, v.z, v.w);
    float open = clamp((v.x * 0.5 + dot(toward, n) + 0.04) / (0.5 + 0.5 * n.y + 0.04), 0.0, 1.0), mirror = clamp((v.x * 0.5 + dot(toward, r) + 0.06) / (0.5 + 0.5 * max(r.y, 0.0) + 0.06), 0.0, 1.0);
    open = mix(open, v.x, smoothstep(0.0, -0.8, n.y)); mirror = mirror * mirror;
    // Among houses and trees a level look meets them, not the bright rim of the sky.
    mirror *= mix(smoothstep(-0.10, 0.50, r.y), 1.0, smoothstep(0.55, 0.92, v.x));
    #ifdef STILL_WATER
      // Without a view of its own (Low, Medium, or water at another level) a pond would show bare sky down to its rim: what stands on the banks is dark. \`lone\` is how much that view is missing.
      float lone = uStillAt.w > 0.0 && abs(uStillAt.x - w.y) < 0.05 ? 1.0 - uStillAt.w : 1.0, bank = mix(1.0, mix(0.10, 1.0, smoothstep(0.10, 0.50, r.y)), lone);
    #endif
    // What hides the sky throws back some light of its own, warmer than the sky's.
    // Further off than is worked out, a fixed guess.
    // Ceilings of porches and undersides of bridges get more than was worked out: chosen by eye after photographs, in which they are never near black.
    vec3 thrown = lessGreen(mean + 2.0 * (n * way)) * mix(1.0, 1.6, smoothstep(-0.5, -0.8, n.y)), old = reflectedLight.indirectDiffuse * (vec3(0.235, 0.215, 0.185) + 0.79 * open);
    vec3 fresh = max(reflectedLight.indirectDiffuse - material.diffuseColor * uBelowSky * inBore * (0.5 - 0.5 * n.y), 0.0) * open + material.diffuseColor * max(thrown, mean * 0.25);
    reflectedLight.indirectDiffuse = mix(old, fresh, real);
    reflectedLight.indirectSpecular *= mix(0.16, 0.0, real) + mix(0.84, 1.0, real) * mirror;
    vec3 seen = lessGreen(max(mean + 3.0 * (r * way), mean * 0.25)) * real * (1.0 - mirror);
    #ifdef STILL_WATER
      seen *= mix(1.0, 0.3, lone); // the mean of all around counts sunlit walls and ground; at the water's edge it is mostly the shady side of trees
    #endif
    reflectedLight.indirectSpecular += seen * EnvironmentBRDF(geometryNormal, geometryViewDir, material.specularColorBlended, material.specularF90, material.roughness);
    #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect *= mix(0.10, 0.0, real) + mix(0.90, 1.0, real) * mirror;
      clearcoatSpecularIndirect += seen * EnvironmentBRDF(geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness);
    #endif
    if (MIRROR_PALE > 0.0) {  // the painted sky too, where the picture does not reach
      vec3 f = max(EnvironmentBRDF(geometryNormal, geometryViewDir, material.specularColorBlended, material.specularF90, material.roughness), vec3(1e-4)); reflectedLight.indirectSpecular = bleached(reflectedLight.indirectSpecular / f) * f;
      #ifdef USE_CLEARCOAT
        f = max(EnvironmentBRDF(geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness), vec3(1e-4)); clearcoatSpecularIndirect = bleached(clearcoatSpecularIndirect / f) * f;
      #endif
    }
    #ifdef STILL_WATER
      // Water has one surface. The layer under the clear coat would mirror the open sky a second time, also where trees stand, and wash them out.
      reflectedLight.indirectSpecular = vec3(0.0); clearcoatSpecularIndirect *= bank;
    #endif
    if (uLastOn > 0.0) {
      #ifdef USE_CLEARCOAT
        if (material.clearcoat > 0.3 && material.clearcoatRoughness < 0.25) {
          vec3 cn = normalize(geometryClearcoatNormal * mat3(viewMatrix)); vec4 m = mirrored(w + cn * 0.06, reflect(eye, cn));
          #ifdef STILL_WATER
            if (m.a < 0.0) m.rgb *= bank; // sky, as far as is known: the bank's trees may be out of the picture
          #endif
          #ifdef STILL_WATER
            // Ponds: first the sky, before it what stands round the water (waterMirror.ts), and before that what is near.
            vec4 s = uStillAt.w > 0.0 && abs(uStillAt.x - w.y) < 0.05 ? stillAt(w, distance(w, cameraPosition), reflect(eye, cn), 0.012) : vec4(0.0); s.rgb = bleached(s.rgb);
            if (m.a <= 0.0) { float a = -m.a * (1.0 - s.a), all = a + s.a; m = vec4((m.rgb * a + s.rgb) / max(all, 1e-4), all); } else { float a = s.a * (1.0 - m.a), all = m.a + a; m = vec4((m.rgb * m.a + s.rgb * (1.0 - m.a)) / max(all, 1e-4), all); }
          #endif
          clearcoatSpecularIndirect = mix(clearcoatSpecularIndirect, m.rgb * EnvironmentBRDF(geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness), m.a);
        }
      #else
        if (material.roughness < 0.2) { vec4 m = mirrored(w + n * 0.06, r); reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, m.rgb * EnvironmentBRDF(geometryNormal, geometryViewDir, material.specularColorBlended, material.specularF90, material.roughness), m.a); }
      #endif
    }
  }`;

/** Which squares of FINE metres one can walk over: at least three of their four square metres are no ground of a house. */
export function passable(surface: ArrayLike<number>, half: number, m: number): Uint8Array {
  const wide = 2 * half, out = new Uint8Array(m * m);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const k = j * 2 * wide + i * 2, n = (surface[k] < SOLID ? 1 : 0) + (surface[k + 1] < SOLID ? 1 : 0) + (surface[k + wide] < SOLID ? 1 : 0) + (surface[k + wide + 1] < SOLID ? 1 : 0); out[j * m + i] = n > 2 ? 255 : 0; }
  return out;
}

/** The picture of the frame before, which all shiny things look into, wherever they are; the way it was seen goes with it. */
export const lastFrame = { uLast: { value: null as THREE.Texture | null }, uLastOn: { value: 0 } };

export class SkyView {
  readonly pars = `${PARS}\n${MIRROR}`;
  readonly light = LIGHT;
  readonly uniforms = { uSkyView: { value: null as THREE.Texture | null }, uSkyLand: { value: null as THREE.Texture | null }, uSkySize: { value: 1 }, uSkyHalf: { value: 1 }, /** The middle of the square that is known. */ uSkyMid: { value: new THREE.Vector2() }, uSkyOn: { value: 1 },
    uFlowR: { value: null as THREE.Texture | null }, uFlowG: { value: null as THREE.Texture | null }, uFlowB: { value: null as THREE.Texture | null }, uFlowAt: { value: new THREE.Vector2() }, uFlowOn: { value: 0 }, uFlowGain: { value: 1 }, uBelowSky: { value: new THREE.Color() },
    ...lastFrame, uLastView: { value: new THREE.Matrix4() }, uLastEye: { value: new THREE.Vector3() },  };
  /** Kept for bounce.ts: roofs, crowns and land from above, and the colour of walls. */
  /** Pictures to let go of when the square is worked out anew. */
  readonly drawn: THREE.WebGLRenderTarget[] = [];
  readonly maps: Record<'uTop' | 'uWood' | 'uLand' | 'uSize' | 'uWalls', THREE.IUniform> = { uTop: { value: null }, uWood: { value: null }, uLand: { value: null }, uSize: { value: 1 }, uWalls: { value: null } };

  constructor(renderer: THREE.WebGLRenderer, data: MapData, houses: THREE.Object3D, ground: (x: number, z: number) => number, later?: Later) { begin(this.raise(renderer, data, houses, ground), later); }
  private *raise(renderer: THREE.WebGLRenderer, data: MapData, houses: THREE.Object3D, ground: (x: number, z: number) => number): Parts { (yield* this.renew(renderer, data, houses, ground))(); }
  private made = new Map<string, THREE.ShaderMaterial>();
  /** The same material each time: the browser takes more than 100 ms to put a new one together, and this is done over and over during a ride. */
  private lasting(name: string, q: THREE.ShaderMaterialParameters) { const m = this.made.get(name); if (!m) { const n = new THREE.ShaderMaterial(q); this.made.set(name, n); return n; } for (const [k, u] of Object.entries(q.uniforms ?? {})) m.uniforms[k].value = u.value; return m; }
  /** Work all out for a square round `mid`; what is returned puts it in the place of what was there. `data` counts from that middle, but trees, houses and `ground` are where they are. */
  *renew(renderer: THREE.WebGLRenderer, data: MapData, houses: THREE.Object3D, ground: (x: number, z: number) => number, mid: readonly [number, number] = [0, 0]): Parts<() => void> {
    const half = data.world.half, n = (2 * half) / STEP, m = (2 * half) / FINE, r = renderer, auto = r.autoClear;
    const land = new THREE.DataTexture(Uint16Array.from(data.heights, THREE.DataUtils.toHalfFloat), data.size, data.size, THREE.RedFormat, THREE.HalfFloatType);
    land.minFilter = land.magFilter = THREE.LinearFilter; land.needsUpdate = true;

    // Houses from above, as heights.
    const heights = () => new THREE.WebGLRenderTarget(m, m, { type: THREE.FloatType, format: THREE.RGFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }), roofs = heights(), under = heights(), top = heights();
    const above = new THREE.OrthographicCamera(half, -half, half, -half, 1, 600), scene = new THREE.Scene(), home = houses.parent;
    above.up.set(0, 0, 1); above.position.set(mid[0], 400, mid[1]); above.lookAt(mid[0], 0, mid[1]);
    // Seen from above with south up, so that rows run the way z does. That would mirror x, so left and right are swapped above.
    scene.add(houses);
    scene.overrideMaterial = this.lasting('roofs', { side: THREE.DoubleSide, vertexShader: 'varying float vY; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }' });
    const colour = r.getClearColor(new THREE.Color()).clone(), alpha = r.getClearAlpha();
    r.setClearColor('#000000', 1); r.setRenderTarget(roofs); r.render(scene, above);
    // And from below: the lowest side that faces down, higher than a door. Only what is no ground of a house itself is open beneath it.
    const below = new THREE.OrthographicCamera(-half, half, half, -half, 1, 900); below.up.set(0, 0, 1); below.position.set(mid[0], -200, mid[1]); below.lookAt(mid[0], 0, mid[1]);
    scene.overrideMaterial = this.lasting('under', { side: THREE.DoubleSide, uniforms: { uLand: { value: land }, uHalf: { value: half }, uSize: { value: data.size }, uMid: { value: new THREE.Vector2(...mid) } }, vertexShader: 'varying vec3 vP; varying float vN; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal).y; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vP; varying float vN; uniform sampler2D uLand; uniform float uHalf, uSize; uniform highp vec2 uMid; void main() { if (vN > -0.5 || vP.y < textureLod(uLand, ((vP.xz - uMid + uHalf) / ${STEP.toFixed(1)} + 0.5) / uSize, 0.0).r + 1.9) discard; gl_FragColor = vec4(vP.y, 0.0, 0.0, 1.0); }` });
    r.setRenderTarget(under); r.render(scene, below);
    const free = new THREE.DataTexture(passable(data.surface, half, m), m, m, THREE.RedFormat); free.needsUpdate = true;
    const both = new FullScreenQuad(this.lasting('both', { vertexShader: QUAD, depthTest: false, depthWrite: false, uniforms: { uRoofs: { value: roofs.texture }, uUnder: { value: under.texture }, uFree: { value: free } },
      fragmentShader: 'varying vec2 vUv; uniform sampler2D uRoofs, uUnder, uFree; void main() { float a = texture2D(uRoofs, vUv).r, b = texture2D(uUnder, vUv).r; gl_FragColor = vec4(a, texture2D(uFree, vUv).r > 0.5 && a > 0.0 ? (b > 0.0 ? b : a - 0.4) : -1000.0, 0.0, 1.0); }' }));
    r.setRenderTarget(top); both.render(r); both.dispose(); free.dispose(); roofs.dispose(); under.dispose();
    // The colours of the walls, folded inwards so that they can be seen from above.
    const walls = new THREE.WebGLRenderTarget(m, m, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    scene.overrideMaterial = this.lasting('walls', { side: THREE.DoubleSide, vertexShader: 'attribute vec3 color; attribute vec4 aWall; varying vec4 vC; void main() { vec3 n = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); w.xz -= normalize(n.xz + 1e-5) * clamp(aWall.y, -0.5, 5.0); vC = vec4(color, abs(n.y)); gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'varying vec4 vC; void main() { if (vC.a > 0.3) discard; gl_FragColor = vec4(vC.rgb, 1.0); }' });
    r.setClearColor('#000000', 0); r.setRenderTarget(walls); r.render(scene, above); r.setClearColor(colour, alpha);
    home?.add(houses);

    // Crowns: highest and lowest leaves, and how thick they are.
    yield; const wood = new Float32Array(m * m * 4); let nth = 0;
    for (const [x, z, kind, h, r] of data.world.trees) {
      if (!(++nth & 255)) yield;
      const [wide, low, loss] = CROWN[kind]; if (!loss || h < 3) continue;
      const g = ground(x, z), rad = r ?? wide * h, i0 = (x - mid[0] + half) / FINE, j0 = (z - mid[1] + half) / FINE, k = Math.ceil(rad / FINE);
      for (let j = Math.max(0, Math.floor(j0 - k)); j <= Math.min(m - 1, j0 + k); j++) for (let i = Math.max(0, Math.floor(i0 - k)); i <= Math.min(m - 1, i0 + k); i++) {
        const d = Math.hypot(i + 0.5 - i0, j + 0.5 - j0) * FINE; if (d > rad + 0.8) continue;
        const o = (j * m + i) * 4, up = g + h * (kind === 'spruce' ? 1 - 0.85 * Math.min(1, d / rad) : 1 - 0.22 * Math.min(1, d / rad) ** 2), from = g + h * low;
        if (up > wood[o]) wood[o] = up; wood[o + 1] = wood[o + 2] ? Math.min(wood[o + 1], from) : from; wood[o + 2] = Math.max(wood[o + 2], loss);
      }
    }
    const short = new Uint16Array(wood.length); for (let k = 0; k < short.length; k++) { if (!(k & 262143)) yield; short[k] = THREE.DataUtils.toHalfFloat(wood[k]); }
    const trees = new THREE.DataTexture(short, m, m, THREE.RGBAFormat, THREE.HalfFloatType); trees.needsUpdate = true;

    const layers = () => new THREE.WebGLArrayRenderTarget(n, n, LEVELS.length, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    yield; const raw = layers(), done = layers();
    const look = new FullScreenQuad(this.lasting('look', { vertexShader: QUAD, fragmentShader: LOOK, depthTest: false, depthWrite: false, uniforms: { uTop: { value: top.texture }, uWood: { value: trees }, uLand: { value: land }, uHalf: { value: half }, uSize: { value: data.size }, uLevel: { value: 0 } } }));
    const fill = new FullScreenQuad(this.lasting('fill', { vertexShader: QUAD, fragmentShader: FILL, depthTest: false, depthWrite: false, uniforms: { uRaw: { value: raw.texture }, uLayer: { value: 0 } } }));
    r.autoClear = false;
    LEVELS.forEach((h, i) => { (look.material as THREE.ShaderMaterial).uniforms.uLevel.value = h; r.setRenderTarget(raw, i); look.render(r); });
    LEVELS.forEach((_, i) => { (fill.material as THREE.ShaderMaterial).uniforms.uLayer.value = i; r.setRenderTarget(done, i); fill.render(r); });
    r.setRenderTarget(null); r.autoClear = auto;
    for (const q of [look, fill]) q.dispose(); for (const m of this.made.values()) for (const u of Object.values(m.uniforms)) u.value = null;
    raw.dispose(); return () => {
      for (const t of this.drawn.splice(0)) t.dispose(); (this.maps.uWood.value as THREE.Texture | null)?.dispose(); (this.maps.uLand.value as THREE.Texture | null)?.dispose(); this.drawn.push(top, walls, done);
      const m = this.maps, u = this.uniforms; m.uTop.value = top.texture; m.uWood.value = trees; m.uLand.value = land; m.uSize.value = data.size; m.uWalls.value = walls.texture;
      u.uSkyView.value = done.texture; u.uSkyLand.value = land; u.uSkySize.value = data.size; u.uSkyHalf.value = half; u.uSkyMid.value.set(...mid);
    };
  }
}
