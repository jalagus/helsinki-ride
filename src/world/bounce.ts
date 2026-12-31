// Light thrown back by whatever it falls on: a sunlit yellow wall warms the
// street in its shade, grass greens the lowest leaves, and at night a lit
// pavement lights the houses beside it. The light passing through each point
// of a block around the viewer is found by looking from it in many directions
// at houses, trees and ground, and asking how brightly each is lit there. What
// was found before counts too, so light goes on from wall to wall.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { MapData } from './data';
import { EVENED, type Sky } from './sky';
import { FLOW as WIDE, LEVELS, SHUT, STEP, type SkyView } from './skyView';
import { areaOf } from './crossings';
import { toWorld } from './plane';
import { CLOUD_SHADE } from './sunShadow';
import { SURFACE_COLOURS } from './surfaces';

/** Points across the block, STEP metres apart; how many of them the block moves by at a time; and parts each height is worked out in. */
const HOP = 8, PARTS = 4, FADES = 10;

const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const OUT = 'layout(location = 0) out vec4 oR; layout(location = 1) out vec4 oG; layout(location = 2) out vec4 oB;';
/** Light held as its mean from all round (x) and which way it comes from (yzw), for red, green and blue apart. */
const STORE = `uniform highp sampler3D uFlowR, uFlowG, uFlowB; uniform vec2 uFlowAt;
  vec3 flowUv(vec3 p, float h) { float l = ${LEVELS.slice(1).map((v, i) => `clamp((h - ${LEVELS[i].toFixed(1)}) / ${(v - LEVELS[i]).toFixed(1)}, 0.0, 1.0)`).join(' + ')};
    return vec3((p.xz - uFlowAt) / ${(WIDE * STEP).toFixed(1)} + 0.5, (l + 0.5) / ${LEVELS.length.toFixed(1)}); }`;

const TRACE = `${OUT} in vec2 vUv; flat in vec3 vAbove;
  uniform sampler2D uTop, uWood, uLand, uGround, uWalls, uLampMap; uniform float uHalf, uSize, uLevel, uPower, uWindows, uLampOn, uFar; uniform vec2 uAt; uniform highp vec2 uSkyMid; uniform vec3 uSun, uSunColour; uniform highp sampler2DArray uSkyView; uniform int uLayer;
  ${STORE} ${CLOUD_SHADE}
  vec2 mapUv(vec2 p) { return (p - uSkyMid) / (2.0 * uHalf) + 0.5; }
  float land(vec2 p) { return textureLod(uLand, ((p - uSkyMid + uHalf) / ${STEP.toFixed(1)} + 0.5) / uSize, 0.0).r; }
  ${SHUT}
  vec2 house(vec2 p) { return textureLod(uTop, mapUv(p), 0.0).rg; }
  float top(vec2 p) { return house(p).r; }
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  /** How much of the sun gets to a point. */
  float sunAt(vec3 p) {
    if (uPower <= 0.0) return 0.0;
    float seen = cloudShade(p.xz), t = 1.6;
    for (int k = 0; k < 11; k++) {
      vec3 q = p + uSun * t; if (q.y > 95.0) break;
      if (q.y < land(q.xz) || shut(q.y, house(q.xz))) return 0.0;
      vec3 w = textureLod(uWood, mapUv(q.xz), 0.0).rgb; if (q.y < w.r && q.y > w.g) seen *= exp(-w.b * min(t * 0.40, 7.0));
      t *= 1.44;
    }
    return seen;
  }
  /** The light on a surface at p facing n, all but its own colour. */
  vec3 lit(vec3 p, vec3 n) {
    float h = p.y - land(p.xz), level = clamp(h / 45.0, 0.0, 1.0); vec4 v = textureLod(uSkyView, vec3(mapUv(p.xz), level < 0.05 ? 0.0 : level < 0.28 ? 2.0 : 4.0), 0.0); v.yzw = v.yzw * 2.0 - 1.0;
    vec3 sum = uSunColour * uPower * 0.31831 * max(dot(n, uSun), 0.0) * (dot(n, uSun) > 0.0 ? sunAt(p) : 0.0);
    sum += vAbove * clamp(v.x * 0.5 + dot(v.yzw, n), 0.0, 1.0);
    if (uLampOn > 0.001) { vec4 m = textureLod(uLampMap, mapUv(p.xz), 0.0); sum += vec3(1.0, 0.66, 0.36) * m.b * m.b * uLampOn * (n.y > 0.5 ? 0.8 : 0.4) * smoothstep(m.a * 64.0 - p.y + 2.0, m.a * 64.0 - p.y - 1.0, 0.0); }
    vec3 uv = flowUv(p, h); if (all(lessThan(abs(uv.xy - 0.5), vec2(0.49)))) {
      vec4 d = vec4(1.0, 2.0 * n); sum += max(vec3(dot(textureLod(uFlowR, uv, 0.0), d), dot(textureLod(uFlowG, uv, 0.0), d), dot(textureLod(uFlowB, uv, 0.0), d)), 0.0);
    }
    return sum;
  }
  void main() {
    vec2 here = uAt + (vUv - 0.5) * ${(WIDE * STEP).toFixed(1)}; vec3 at = vec3(here.x, land(here) + uLevel, here.y); oR = oG = oB = vec4(0.0);
    // Nothing to see inside a house; marked so, and filled from the neighbours.
    if (shut(at.y + 0.3, house(here)) || max(abs(here.x - uSkyMid.x), abs(here.y - uSkyMid.y)) > uHalf - 4.0) { oR.x = -1.0; return; }
    float turn = hash(here * 0.37 + uLevel * 7.0);
    for (int i = 0; i < 40; i++) {
      // Even all round.
      float up = 1.0 - (float(i) + 0.5) / 20.0, phi = float(i) * 2.3999632 + turn * 6.2831853, flat_ = sqrt(1.0 - up * up), t = 0.9, open = 1.0; vec3 d = vec3(cos(phi) * flat_, up, sin(phi) * flat_), got = vec3(0.0), last = at;
      for (int k = 0; k < 15; k++) {
        vec3 p = at + d * t; if (p.y > 95.0 && up > 0.0) break;
        vec2 h = house(p.xz); float g = land(p.xz), roof = h.r;
        if (shut(p.y, h)) {
          if (last.y > roof) got += open * vec3(0.12, 0.11, 0.10) * lit(vec3(last.x, roof + 0.2, last.z), vec3(0.0, 1.0, 0.0));
          // Up against what hangs overhead.
          else if (last.y <= h.g) got += open * vec3(0.30, 0.28, 0.25) * lit(vec3(last.x, h.g - 0.3, last.z), vec3(0.0, -1.0, 0.0));
          else {
            vec2 e = vec2(top(p.xz - vec2(3.0, 0.0)) - top(p.xz + vec2(3.0, 0.0)), top(p.xz - vec2(0.0, 3.0)) - top(p.xz + vec2(0.0, 3.0))) * -1.0, away = dot(e, d.xz) > 0.0 ? -e : e; away = length(away) > 0.5 ? normalize(away) : -normalize(d.xz + 1e-4);
            vec4 wall = textureLod(uWalls, mapUv(p.xz + normalize(d.xz + 1e-4) * 1.2), 0.0); vec3 paint = wall.a > 0.1 ? wall.rgb / wall.a : vec3(0.42, 0.36, 0.29);
            // About a quarter of a wall is glass.
            got += open * (paint * 0.72 * lit(last + vec3(away.x, 0.0, away.y) * 0.5, vec3(away.x, 0.0, away.y)) + vec3(1.0, 0.62, 0.30) * uWindows);
          }
          open = 0.0; break;
        }
        if (p.y < g) {
          float a = max(last.y - land(last.xz), 0.0), b = g - p.y; vec3 q = mix(last, p, a / (a + b + 1e-3)); q.y = land(q.xz);
          got += open * textureLod(uGround, mapUv(q.xz), 1.0).rgb * lit(q + vec3(0.0, 0.25, 0.0), vec3(0.0, 1.0, 0.0)); open = 0.0; break;
        }
        vec3 w = textureLod(uWood, mapUv(p.xz), 0.0).rgb;
        if (p.y < w.r && p.y > w.g) {
          float keep = exp(-w.b * min(t * 0.32, 7.0)), deep = exp(-w.b * (w.r - p.y) * 0.9);
          got += open * (1.0 - keep) * vec3(0.105, 0.135, 0.045) * (uSunColour * uPower * 0.31831 * 0.55 * deep * cloudShade(p.xz) + vAbove * (0.25 + 0.5 * deep)); open *= keep;
        }
        last = p; t *= 1.36;
      }
      got = min(got, vec3(20.0)); oR += vec4(1.0, d) * got.r; oG += vec4(1.0, d) * got.g; oB += vec4(1.0, d) * got.b;
    }
    oR /= 40.0; oG /= 40.0; oB /= 40.0;
  }`;
/** The colour of light from the whole sky on level ground. */
const TRACE_VERTEX = `out vec2 vUv; flat out vec3 vAbove; uniform sampler2D uSky; uniform vec2 uMuch; uniform float uAmbient; ${EVENED}
  void main() {
    vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); vAbove = vec3(0.0);
    for (int i = 0; i < 24; i++) { float y = sqrt((float(i) + 0.5) / 24.0), a = float(i) * 0.3819660; vAbove += textureLod(uSky, vec2(fract(a), sqrt(y)), 7.0).rgb; }
    vAbove /= 24.0; vAbove *= evened(vAbove, uMuch) * uAmbient;
  }`;

/** Move what is shown a step towards the newest, evening out what neighbours disagree about. */
const BLEND = `${OUT} in vec2 vUv; uniform highp sampler3D uNewR, uNewG, uNewB, uOldR, uOldG, uOldB; uniform ivec2 uShift; uniform int uLayer; uniform float uShare;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy); vec4 r = vec4(0.0), g = r, b = r; float all_ = 0.0, own = texelFetch(uNewR, ivec3(p, uLayer), 0).x;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
      ivec3 q = ivec3(clamp(p + ivec2(x, y), ivec2(0), ivec2(${WIDE - 1})), uLayer); vec4 c = texelFetch(uNewR, q, 0); if (c.x < 0.0) continue;
      float w = exp(-float(x * x + y * y) * (own >= 0.0 ? 0.8 : 0.5)); r += c * w; g += texelFetch(uNewG, q, 0) * w; b += texelFetch(uNewB, q, 0) * w; all_ += w;
    }
    if (all_ > 0.0) { r /= all_; g /= all_; b /= all_; }
    ivec2 o = p + uShift; float share = any(lessThan(o, ivec2(0))) || any(greaterThanEqual(o, ivec2(${WIDE}))) ? 1.0 : uShare; ivec3 q = ivec3(clamp(o, ivec2(0), ivec2(${WIDE - 1})), uLayer);
    oR = mix(texelFetch(uOldR, q, 0), r, share); oG = mix(texelFetch(uOldG, q, 0), g, share); oB = mix(texelFetch(uOldB, q, 0), b, share);
  }`;

const block = () => {
  const make = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const, t = new THREE.WebGL3DRenderTarget(WIDE, WIDE, LEVELS.length, { ...make, depthBuffer: false, count: 3 });
  // Three makes only the first of several a block.
  for (let i = 1; i < 3; i++) { const c = new THREE.Data3DTexture(null, WIDE, WIDE, LEVELS.length); Object.assign(c, make, { isRenderTargetTexture: true, generateMipmaps: false }); t.textures[i] = c; }
  return t;
};

export class Bounce {
  private raw = block();
  private shown = [block(), block()];
  private at = new THREE.Vector2(1e9, 0); private newAt = new THREE.Vector2(1e9, 0);
  private part = -1; private fade = FADES; private again = 0;
  private sunWas = new THREE.Vector3(); private powerWas = -1; private skyWas = -1; private lampsWas = -1;
  private trace: FullScreenQuad; private blend: FullScreenQuad;
  private t: Record<string, THREE.IUniform>; private b: Record<string, THREE.IUniform>;
  private uniforms;
  on = true;

  constructor(private renderer: THREE.WebGLRenderer, data: MapData, private sky: Sky, view: SkyView) {
    const u = this.uniforms = view.uniforms;
    this.t = {
      ...view.maps, uGround: { value: null }, uLampMap: { value: null }, uSkyView: u.uSkyView, uPlaceAt: { value: new THREE.Vector2(...toWorld(areaOf(data.world), 0, 0)) }, uHalf: { value: 1 }, uSkyMid: u.uSkyMid, uLevel: { value: 0 }, uLayer: { value: 0 }, uAt: { value: this.newAt }, uFar: { value: 0 },
      uFlowR: u.uFlowR, uFlowG: u.uFlowG, uFlowB: u.uFlowB, uFlowAt: { value: this.at }, uSky: { value: sky.panorama.texture }, uMuch: { value: sky.even }, uAmbient: { value: 1 },
      uSun: { value: sky.dir }, uSunColour: { value: sky.sun.color }, uPower: { value: 0 }, uWindows: { value: 0 }, uLampOn: { value: 0 },
    };
    this.b = { uNewR: { value: this.raw.textures[0] }, uNewG: { value: this.raw.textures[1] }, uNewB: { value: this.raw.textures[2] }, uOldR: { value: null }, uOldG: { value: null }, uOldB: { value: null }, uShift: { value: new THREE.Vector2() }, uLayer: { value: 0 }, uShare: { value: 1 } };
    const make = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new FullScreenQuad(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false }));
    this.renew(data); this.trace = make(TRACE_VERTEX, TRACE, this.t); this.blend = make(QUAD.replace('varying', 'out'), BLEND, this.b);
  }

  /** The square that is known has become another one, or more of it is known: `SkyView.renew` goes with it. */
  renew(data: Pick<MapData, 'surface'> & { world: Pick<MapData['world'], 'half'> }) {
    // The colour of the ground from above, as light: a pixel per 2 m.
    const half = data.world.half, wide = 2 * half, n = half, paint = SURFACE_COLOURS.map((c) => { const q = new THREE.Color(c); return [q.r * 0.8, q.g * 0.8, q.b * 0.8].map((v) => Math.sqrt(v) * 255); }), px = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = paint[data.surface[j * 2 * wide + i * 2]] ?? [36, 46, 44], o = (j * n + i) * 4; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255; }
    for (let o = 0; o < px.length; o++) if (o % 4 !== 3) px[o] = (px[o] / 255) ** 2 * 255;
    const ground = new THREE.DataTexture(px, n, n, THREE.RGBAFormat); ground.minFilter = THREE.LinearMipmapLinearFilter; ground.magFilter = THREE.LinearFilter; ground.generateMipmaps = true; ground.needsUpdate = true;
    (this.t.uGround.value as THREE.Texture | null)?.dispose(); this.t.uGround.value = ground; this.t.uHalf.value = half; this.again = 2;
  }

  /** Let go of the numbers: nobody draws with them. */
  empty() { const q = this.t.uGround.value as THREE.DataTexture; q.image = { ...q.image, data: null! }; }

  set lamps(map: THREE.Texture) { this.t.uLampMap.value = map; }

  /** Follow the viewer and the light, a little each frame; after a jump, all at once. */
  update(eye: THREE.Vector3, lampOn: number) {
    const u = this.uniforms, { look } = this.sky; u.uFlowOn.value = this.on ? 1 : 0;
    // The light the painted sky gives from below the horizon is only a stand-in for what is worked out here.
    u.uBelowSky.value.copy(this.sky.fromBelow).multiplyScalar(look.ambient);
    if (!this.on) return;
    const hop = HOP * STEP, x = Math.round(eye.x / hop) * hop, z = Math.round(eye.z / hop) * hop, far = Math.max(Math.abs(x - this.at.x), Math.abs(z - this.at.y));
    const moved = Math.max(Math.abs(eye.x - this.newAt.x), Math.abs(eye.z - this.newAt.y)) > hop * 0.7, jump = far > WIDE * STEP * 0.3;
    const lights = this.sunWas.angleTo(this.sky.dir) > 0.012 || Math.abs(look.power - this.powerWas) > 0.04 * (this.powerWas + 0.3) || Math.abs(look.ambient * look.sky - this.skyWas) > 0.04 * (this.skyWas + 0.01) || Math.abs(lampOn - this.lampsWas) > 0.06;
    const snap = jump || (lights && this.sunWas.angleTo(this.sky.dir) > 0.2), r = this.renderer, auto = r.autoClear, was = r.getRenderTarget();
    r.autoClear = false;
    if (snap) {
      this.aim(x, z, lampOn);
      for (let k = 0; k < 3; k++) { for (let i = 0; i < LEVELS.length; i++) this.look(i); this.show(1); }
      this.part = -1; this.fade = FADES; this.again = 0;
    } else {
      if (this.part < 0 && this.fade >= FADES && (moved || lights || this.again > 0)) { this.again = moved || lights ? 2 : this.again - 1; this.aim(x, z, lampOn); this.part = 0; }
      if (this.part >= 0) { this.look(Math.floor(this.part / PARTS), this.part % PARTS); if (++this.part >= LEVELS.length * PARTS) { this.part = -1; this.fade = 0; } }
      else if (this.fade < FADES) { this.show(1 / (FADES - this.fade)); this.fade++; }
    }
    r.setRenderTarget(was); r.autoClear = auto;
  }

  private aim(x: number, z: number, lampOn: number) {
    const { look, dir } = this.sky, t = this.t;
    this.newAt.set(x, z); this.sunWas.copy(dir); this.powerWas = look.power; this.skyWas = look.ambient * look.sky; this.lampsWas = lampOn;
    t.uPower.value = look.power; t.uLampOn.value = lampOn; t.uWindows.value = 0.05 * look.windows * look.lamps; t.uAmbient.value = look.ambient;
  }

  private look(layer: number, part = -1) {
    const t = this.raw, h = WIDE / PARTS; this.t.uLevel.value = LEVELS[layer]; this.t.uLayer.value = layer;
    t.scissorTest = part >= 0; t.scissor.set(0, Math.max(0, part) * h, WIDE, h);
    this.renderer.setRenderTarget(t, layer); this.trace.render(this.renderer);
  }

  private show(share: number) {
    const [to, from] = this.shown, b = this.b, u = this.uniforms;
    b.uOldR.value = from.textures[0]; b.uOldG.value = from.textures[1]; b.uOldB.value = from.textures[2]; b.uShare.value = share;
    b.uShift.value.set(Math.round((this.newAt.x - this.at.x) / STEP), Math.round((this.newAt.y - this.at.y) / STEP)).clampScalar(-9999, 9999);
    for (let i = 0; i < LEVELS.length; i++) { b.uLayer.value = i; this.renderer.setRenderTarget(to, i); this.blend.render(this.renderer); }
    this.shown.reverse(); this.at.copy(this.newAt);
    u.uFlowR.value = to.textures[0]; u.uFlowG.value = to.textures[1]; u.uFlowB.value = to.textures[2]; u.uFlowAt.value.copy(this.at);
  }
}
