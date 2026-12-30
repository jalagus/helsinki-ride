// The sky, painted into a panorama as the sun moves: light scattered in
// the air plus ray-marched clouds. Ambient light, haze and the sea all read
// the same panorama, so everything agrees on the weather.
import * as THREE from 'three';
import { lookAt, MOONLIT, moonAt, sunAt, weatherAt, type Look, type Place } from './daylight';
import { Aurora } from './aurora';
import { sunLight } from './sunShadow';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const STRIPS = 96, WIDE = 6144, TALL = 2048, FADES = 16, DARK = -9.6, RELIGHT = 3;

/** Compass bearing to game axes: north is -z, east is +x. */
function direction(p: Place, out: THREE.Vector3) {
  const a = (p.azimuth * Math.PI) / 180, h = (p.height * Math.PI) / 180;
  return out.set(Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h));
}

/** Panorama lookup, shared by everything that needs the sky's colour. Finer towards the horizon. */
export const SKY_LOOKUP = `
  uniform sampler2D uSky, uAurora; uniform float uAuroraOn;
  vec3 skyAt(vec3 d, float lod) {
    vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, sqrt(clamp(d.y, 0.0, 1.0)));
    vec4 s = textureLod(uSky, vec2(uv.x, clamp(uv.y, 0.002, 0.998)), lod); vec3 c = s.rgb;
    // Straight up all columns of the painting meet in one point: go over to the mean of what lies round it.
    if (d.y > 0.9975) { vec3 m = vec3(0.0); for (int i = 0; i < 8; i++) m += textureLod(uSky, vec2((float(i) + 0.5) / 8.0, 0.9988), lod).rgb; c = mix(c, m / 8.0, smoothstep(0.9975, 0.9994, d.y)); }
    // Northern lights shine behind the clouds (aurora.ts; only in the northern half).
    if (uAuroraOn > 0.0 && d.z < 0.0) c += textureLod(uAurora, vec2(uv.x * 2.0, uv.y), max(lod - 2.0, 0.0)).rgb * uAuroraOn * s.a * sqrt(s.a);
    return c;
  }
  /** For haze and mist: between a yellow and a blue sky the mean is green, which air never is, and mist before a low sun is peach, not yellow. */
  vec3 notGreen(vec3 c) { return vec3(c.r, min(c.g, 0.515 * (c.r + c.b)), c.b); }`;
/** What to multiply the sky's light by. A camera is set for the light of the day, so shade looks only a little cool: most of the cast of the whole sky's
 * light on level ground is taken out, the same share of every colour, so that no colour can come out on top that was not there. */
export const EVENED = `
  vec3 evened(vec3 light, vec2 much) {
    float l = dot(light, vec3(0.2126, 0.7152, 0.0722)); vec3 k = pow(vec3(l) * mix(vec3(1.0, 0.97, 1.06), vec3(0.84, 0.97, 1.17), much.y) / max(light, vec3(1e-6)), vec3(much.x));
    return k * l / max(dot(light * k, vec3(0.2126, 0.7152, 0.0722)), 1e-6);
  }`;

/** Billows for the clouds in a block that repeats: soft shapes in red, ever smaller round cells in the others. */
const BILLOWS = `varying vec2 vUv; uniform float uDeep;
  vec3 h33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  float grad(vec3 p, float n) {
    vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); float s = 0.0;
    for (int k = 0; k < 8; k++) { vec3 o = vec3(k & 1, (k >> 1) & 1, k >> 2), g = h33(mod(i + o, n) + 3.0) * 2.0 - 1.0, w = mix(1.0 - u, u, o); s += dot(g, f - o) * w.x * w.y * w.z; }
    return s;
  }
  float cells(vec3 p, float n) {
    vec3 i = floor(p), f = fract(p); float d = 9.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 o = vec3(x, y, z), r = o + h33(mod(i + o, n) + 17.0) - f; d = min(d, dot(r, r)); }
    return 1.0 - min(sqrt(d), 1.0);
  }
  float round_(vec3 p, float n) { return cells(p * n, n) * 0.625 + cells(p * n * 2.0, n * 2.0) * 0.25 + cells(p * n * 4.0, n * 4.0) * 0.125; }
  void main() {
    vec3 p = vec3(vUv, uDeep); float a = 0.0, k = 1.0, n = 4.0; for (int i = 0; i < 5; i++) { a += k * grad(p * n, n); k *= 0.55; n *= 2.0; }
    float r4 = round_(p, 4.0); a = clamp(0.5 + a * 0.62, 0.0, 1.0);
    gl_FragColor = vec4(clamp((a - (r4 - 1.0) * 0.55) / 1.55 * 1.25, 0.0, 1.0), round_(p, 6.0), round_(p, 12.0), round_(p, 24.0));
  }`;

const PANORAMA = `
  varying vec2 vUv; uniform vec3 uSun; uniform float uCover, uIce, uGain, uNight; uniform vec2 uDrift; uniform highp sampler3D uBillows;
  const float RE = 6360.0, RA = 6420.0;
  const vec3 BR = vec3(5.8e-3, 13.5e-3, 33.1e-3), BO = vec3(0.65e-3, 1.88e-3, 0.085e-3);
  const float BM = 3.2e-3;
  float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p, int n) { float s = 0.0, a = 0.5; for (int i = 0; i < n; i++) { s += a * noise(p); p = p.yzx * 2.03 + 7.1; a *= 0.5; } return s; }
  vec2 sphere(vec3 o, vec3 d, float r) { float b = dot(o, d), c = dot(o, o) - r * r, h = b * b - c; if (h < 0.0) return vec2(-1.0); h = sqrt(h); return vec2(-b - h, -b + h); }

  vec3 opticalDepth(vec3 p, vec3 d) {
    float t = sphere(p, d, RA).y, dt = t / 8.0; vec3 s = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float h = max(length(p + d * (float(i) + 0.5) * dt) - RE, 0.0);
      s += vec3(exp(-h / 8.0), exp(-h / 1.2), max(0.0, 1.0 - abs(h - 25.0) / 15.0)) * dt;
    }
    return s;
  }
  vec3 through(vec3 od) { return exp(-(BR * od.x + BM * 1.1 * od.y + BO * od.z)); }

  vec3 air(vec3 o, vec3 d) {
    float t = sphere(o, d, RA).y; vec3 sum = vec3(0.0), od = vec3(0.0);
    float mu = dot(d, uSun), pr = 0.0597 * (1.0 + mu * mu), g = 0.78, pm = 0.1194 * (1.0 - g * g) * (1.0 + mu * mu) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
    float last = 0.0;
    for (int i = 0; i < 28; i++) {
      float x = (float(i) + 1.0) / 28.0, next = t * x * x, dt = next - last, h;
      vec3 p = o + d * (last + dt * 0.5); last = next; h = max(length(p) - RE, 0.0);
      vec3 dens = vec3(exp(-h / 8.0), exp(-h / 1.2), max(0.0, 1.0 - abs(h - 25.0) / 15.0)) * dt;
      vec3 a = through(od + dens * 0.5), sun = through(opticalDepth(p, uSun));
      sum += a * (sun * (BR * pr * dens.x + BM * pm * dens.y)
        // Light scattered more than once, roughly even in all directions.
        + (BR * dens.x + BM * dens.y) * 0.022 * (0.35 + 0.65 * sun) * smoothstep(-0.1, 0.3, uSun.y + 0.1) );
      od += dens;
    }
    return sum * 17.0;
  }

  const float LOW = 1.1, HIGH = 3.0, THICK = 42.0; // km, km, and how much light a km of the densest cloud takes away
  float remap(float v, float a, float b) { return clamp((v - a) / (b - a), 0.0, 1.0); }
  /** The heap a place belongs to: how far inside it is, above 0 within. About as steep everywhere as a distance in km, so that the march can take long steps outside. */
  float heap(vec3 p, float gap) {
    float h = p.y - LOW; vec2 q = p.xz + uDrift + vec2(0.35, 0.2) * h;
    // Weather some twenty km across, and in it columns of rising air a km or two wide.
    float wide = textureLod(uBillows, vec3(q / 31.0, 0.31), 0.0).r, cells = textureLod(uBillows, vec3(q / 14.5 + 0.4, 0.77), 0.0).g;
    float much = remap(cells * 0.62 + wide * 0.62, 1.02 - 0.70 * uCover - gap, 1.42 - 0.70 * uCover - gap);
    // Air rises to one level before it turns to cloud, so the undersides are flat; above, the heap narrows like a dome, high where the column is strong.
    float tall = 0.10 + 1.15 * much, dome = h / tall;
    return min(much * 1.22 - 0.17 - 0.34 * dome * dome * dome, (h - 0.05 * wide) * 2.4);
  }
  /** How thick the cloud is, 0 to 1. Lumps on lumps: each size is rounded outwards, as a cauliflower is. */
  float cloud(vec3 p, float base, int fine, out float f) {
    f = base + 0.30; if (base < -0.34) return 0.0;
    float h = p.y - LOW; vec3 q = p + vec3(uDrift.x, 0.0, uDrift.y);
    vec4 n = textureLod(uBillows, q / 4.1 + 0.13, 0.0); f = base + (n.g - 0.60) * 0.62 + (n.b - 0.58) * 0.22;
    if (fine > 0) { vec4 d = textureLod(uBillows, q / 1.13 + 0.3, 0.0); f += (d.g - 0.58) * 0.17 + (d.b - 0.58) * 0.07; if (fine > 1) f += (d.a - 0.58) * 0.05 + (textureLod(uBillows, q / 0.31, 0.0).g - 0.58) * 0.028; }
    // Firm at the top, where it still grows, and frayed where it thins out below.
    float firm = mix(0.16, 0.05, clamp(h * 2.2, 0.0, 1.0)); return smoothstep(0.0, firm, f) * smoothstep(0.0, 0.09, h) * (0.45 + 0.55 * clamp(h * 1.6, 0.0, 1.0));
  }
  float hg(float mu, float g) { return 0.0796 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5); }

  void main() {
    float a = (vUv.x - 0.5) * 6.2831853, y = vUv.y * vUv.y, q = sqrt(max(0.0, 1.0 - y * y));
    vec3 d = vec3(cos(a) * q, y, sin(a) * q), o = vec3(0.0, RE + 0.02, 0.0);
    vec3 sky = air(o, normalize(d + vec3(0.0, 0.004, 0.0)));
    vec3 sunHere = through(opticalDepth(o + vec3(0.0, 2.0, 0.0), uSun)) * 17.0;
    vec3 over = air(o, vec3(0.0, 1.0, 0.0));
    float mu = dot(d, uSun), cover = 0.0;
    // High, thin ice cloud: fibres drawn out by the wind, bent and tangled, in patches with clear sky between.
    if (d.y > 0.01) {
      float t = 8.5 / (d.y + 0.035); vec2 p = d.xz * t + uDrift * 1.7;
      vec2 bend = vec2(fbm(vec3(p * 0.040, 4.0), 4), fbm(vec3(p * 0.040, 9.0), 4)) - 0.47, along = vec2(0.864, 0.503);
      float u = dot(p, along) + bend.y * 6.0, v = dot(p, vec2(-along.y, along.x)) + bend.x * 13.0 + 0.8 * fbm(vec3(p * 0.23, 3.0), 3);
      float patch_ = smoothstep(0.52 - 0.20 * uIce, 0.80 - 0.14 * uIce, fbm(vec3(p * 0.052 + bend * 1.2, 2.0), 6));
      // Long locks, then threads within them, each combed the same way but fraying apart.
      float veil = fbm(vec3(u * 0.10, v * 0.30, 1.0), 6), locks = fbm(vec3(u * 0.17, v * 1.1, 6.0), 6), threads = fbm(vec3(u * 0.55 + locks, v * 5.5, 8.0), 5);
      float ice = patch_ * (0.22 * veil + 1.25 * remap(veil * 0.42 + locks * 0.42 + threads * 0.24, 0.44, 0.86)) * smoothstep(0.02, 0.2, d.y) * (0.26 + 0.44 * uIce);
      // (57 was looked for: no bank near the sun at the hours in the menu, some in view at noon.) Here and there the fibres gather into a white body, curdled inside and torn along its edges, and between such banks the sky is empty.
      float bank = smoothstep(0.47, 0.60, fbm(vec3(p * 0.036 + bend * 0.8, 57.0), 5) + 0.03 * uIce) * (1.0 - 0.8 * smoothstep(0.980, 0.997, mu)), side = dot(p, vec2(-along.y, along.x)) + bend.x * 4.5 + 0.9 * fbm(vec3(p * 0.31, 27.0), 4), shred = fbm(vec3((dot(p, along) + bend.y * 3.0) * 0.30, side * 1.1, 23.0), 6); vec4 curd = textureLod(uBillows, vec3((p + bend * 3.0) / 7.5, 0.15), 0.0), curl = textureLod(uBillows, vec3((p + bend * 3.0) / 2.1, 0.52), 0.0);
      ice = ice * mix(0.45, 1.0, bank) + (0.38 + 0.30 * uIce) * smoothstep(0.05, 0.30, d.y) * bank * remap(shred * 0.95 + (curd.b - 0.5) * 0.55 + (curl.b - 0.5) * 0.28 + 0.22 * bank, 0.50, 0.98);
      // Rows of small puffs at a middle height, mostly in the morning and the evening.
      float t2 = 4.6 / (d.y + 0.02); vec2 m = d.xz * t2 + uDrift * 1.3; float field = smoothstep(0.50, 0.68, fbm(vec3(m * 0.085, 12.0), 4)) * smoothstep(0.45, 0.9, uIce) * smoothstep(0.05, 0.22, d.y);
      // They come in shoals with open sky between, here fine as ripples, there broad as floes, and torn at their edges.
      field *= smoothstep(0.40, 0.56, fbm(vec3(m * 0.031, 21.0), 4));
      if (field > 0.0) { vec4 k = textureLod(uBillows, vec3((m + bend * 2.0) / 4.4, 0.6), 0.0), l = textureLod(uBillows, vec3(m / 1.3, 0.2), 0.0); float broad = smoothstep(0.38, 0.60, fbm(vec3(m * 0.055, 31.0), 3)), torn = (fbm(vec3(m * 2.1 + bend * 3.0, 5.0), 4) - 0.47) * 0.34; vec4 k2 = textureLod(uBillows, vec3((m + bend * 2.6) / 10.5, 0.35), 0.0);
        ice = max(ice, mix(0.40, 0.70, broad) * field * smoothstep(0.52, 0.88, mix(k.b * 0.75 + l.g * 0.28, k2.b * 0.62 + k.g * 0.28 + l.g * 0.13, broad) + 0.10 * field + torn)); }
      ice = clamp(ice, 0.0, 0.8);
      sky = mix(sky, sunHere * (0.030 + 0.030 * pow(max(mu, 0.0), 2.0) + (0.14 * pow(max(mu, 0.0), 12.0) + 0.20 * pow(max(mu, 0.0), 70.0)) * (1.35 - ice)) + over * 0.85, ice); // the thinner it is, the more of the sun comes through
    }
    // Heaps of cloud.
    if (d.y > 0.012) {
      float t0 = sphere(o, d, RE + LOW).y, t1 = min(sphere(o, d, RE + HIGH).y, t0 + 16.0), clear = 1.0, deep = 0.0;
      // The sun and the moon shine on the ground here, so nothing thick hangs in front of them.
      float gap = -0.42 * smoothstep(0.955, 0.998, mu) - 0.10 * smoothstep(0.75, 0.97, mu), jitter = hash(vec3(gl_FragCoord.xy, 1.0)), t = t0, least = 0.010 + t0 * 0.0016;
      t += least * jitter; vec3 light = vec3(0.0), sunC = sunHere * 1.12;
      // Light goes on and on inside a cloud: each round is weaker, less aimed and less held back than the one before.
      vec4 aim = vec4(mix(hg(mu, 0.80), hg(mu, -0.20), 0.45), mix(hg(mu, 0.5), hg(mu, -0.1), 0.5), hg(mu, 0.2), 0.0796);
      for (int i = 0; i < 520 && clear > 0.012 && t < t1; i++) {
        vec3 w = o + d * t, p = vec3(w.x, length(w) - RE, w.z); float base = heap(p, gap);
        if (base < -0.34) { t += max(least, min((-0.30 - base) * 0.45, 0.07 + t * 0.004)); continue; }
        float f, c = cloud(p, base, 2, f); if (c <= 0.0) { t += max(least, -f * 0.30); continue; }
        float g, shade = 0.0, s = 0.022, at = 0.0;
        for (int k = 0; k < 7; k++) { vec3 q = p + uSun * (at + s * (0.32 + 0.36 * jitter)); shade += cloud(q, heap(q, gap), k < 2 ? 1 : 0, g) * s; at += s; s *= 1.75; }
        shade *= THICK; float h = clamp((p.y - LOW) / 1.1, 0.0, 1.0);
        float lit = dot(aim * vec4(1.0, 0.62, 0.42, 0.30), exp(-shade * vec4(1.0, 0.36, 0.12, 0.035)));
        // What the sky and the ground send in: a lot at the top, little under a heavy base.
        vec3 s0 = sunC * lit * (1.0 - 0.45 * exp(-c * 6.0) * smoothstep(0.9, -0.3, mu)) + over * mix(0.46, 1.25, h) + sunHere * 0.0085 * max(uSun.y, 0.0) * (1.0 - 0.6 * h);
        float tr = exp(-c * THICK * least); light += clear * s0 * (1.0 - tr); deep += clear * (1.0 - tr) * t; clear *= tr; t += least;
      }
      // Distant clouds dissolve into the haze.
      if (clear < 0.02) { light /= 1.0 - clear; deep /= 1.0 - clear; clear = 0.0; } float far = 1.0 - exp(-pow((clear < 1.0 ? deep / (1.0 - clear) : t0) / 34.0, 1.4));
      sky = mix(light + sky * clear, sky, far);
      cover = (1.0 - clear) * (1.0 - far);
    }
    // Between a yellow and a blue sky the mean is green: hold it back, or it leads in the band above a low sun.
    sky.g = mix(sky.g, min(sky.g, 0.500 * (sky.r + sky.b)), 0.8 * (1.0 - cover));
    // At night the air still glows a little, and the city lights the clouds from below.
    // Light that has bounced about high up, long after the sun has left the ground: the blue hour.
    sky += vec3(0.050, 0.098, 0.165) * (0.35 + 0.65 * sqrt(d.y)) * (1.0 - 0.6 * cover) * smoothstep(0.16, -0.03, uSun.y) * smoothstep(-0.17, -0.01, uSun.y);
    vec3 glow = mix(vec3(0.0070, 0.0082, 0.0125), vec3(0.0014, 0.0030, 0.0080), pow(d.y, 0.45));
    sky = max(sky, 0.0) * uGain + uNight * mix(glow, vec3(0.0042, 0.0046, 0.0062), cover);
    gl_FragColor = vec4(sky, 1.0 - cover);
  }`;

export class Sky {
  readonly group = new THREE.Group();
  readonly sun = sunLight();
  readonly panorama: THREE.WebGLRenderTarget;
  readonly dir = new THREE.Vector3();
  look: Look = lookAt(40);
  weather = weatherAt(12);
  readonly aurora = new Aurora();
  private sunDir = new THREE.Vector3();
  private moonlit = false;
  /** What lights the painted sky, and how strongly. */
  private above = new THREE.Vector3(); private gain = 1;
  private painted = new THREE.Vector3();
  private strip = STRIPS;
  private next: THREE.WebGLRenderTarget;
  private newest: THREE.WebGLRenderTarget;
  private copy: FullScreenQuad;
  private blurred: THREE.PMREMGenerator;
  private paint: FullScreenQuad;
  private paintUniforms = { uBillows: { value: null as THREE.Texture | null }, uSun: { value: new THREE.Vector3() }, uCover: { value: 0.4 }, uIce: { value: 0 }, uDrift: { value: new THREE.Vector2() }, uGain: { value: 1 }, uNight: { value: 0 } };
  private dome: THREE.Mesh;
  private domeUniforms;
  private env?: THREE.WebGLRenderTarget;

  /** The dome alone: it is drawn first, behind everything. */
  readonly backdrop = new THREE.Scene();
  /** Hang the sun in the scene of the world, which takes its light from this sky. */
  live(scene: THREE.Scene) { scene.environment = this.scene.environment; scene.environmentIntensity = this.scene.environmentIntensity; this.scene = scene; scene.add(this.group); }

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer) {
    this.panorama = new THREE.WebGLRenderTarget(WIDE, TALL, {
      type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false,
    });
    this.paintUniforms.uBillows.value = this.billows();
    this.paint = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: this.paintUniforms, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: PANORAMA,
    }));
    this.next = new THREE.WebGLRenderTarget(WIDE, TALL, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.newest = this.next.clone();
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { uImage: { value: this.next.texture } }, depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 vUv; uniform sampler2D uImage; void main() { gl_FragColor = texture2D(uImage, vUv); }',
    }));
    this.blurred = new THREE.PMREMGenerator(renderer);
    this.domeUniforms = { ...this.aurora.uniforms, uMoon: { value: new THREE.Vector3(0, -1, 0) }, uStars: { value: 0 }, uSky: { value: this.panorama.texture }, uSun: { value: this.dir }, uDisc: { value: new THREE.Color() }, uBelow: { value: new THREE.Color() }, uMuch: { value: new THREE.Vector2() } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(6000, 32, 20), new THREE.ShaderMaterial({
      uniforms: this.domeUniforms, side: THREE.BackSide, depthWrite: false,
      // Drawn at the far plane, so its depth reads as "nothing here".
      vertexShader: `varying vec3 vD; flat varying vec3 vEven; uniform sampler2D uSky; uniform vec2 uMuch; ${EVENED}
        #ifdef USE_REVERSED_DEPTH_BUFFER
          const float FAR = 0.0000001;
        #else
          const float FAR = 0.9999999;
        #endif
        void main() { vD = position; vEven = vec3(1.0);
          if (uMuch.x > 0.0) { vec3 sum = vec3(0.0); for (int i = 0; i < 128; i++) sum += textureLod(uSky, vec2(fract(float(i) * 0.3819660), pow((float(i) + 0.5) / 128.0, 0.25)), 0.0).rgb; vEven = evened(sum / 128.0, uMuch); }
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * FAR; }`,
      fragmentShader: `${SKY_LOOKUP} varying vec3 vD; flat varying vec3 vEven; uniform vec3 uSun, uDisc, uBelow, uMoon; uniform float uStars;
        float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.0), f.x), f.y); }
        void main() {
          vec3 d = normalize(vD), c = skyAt(d, 0.0) * vEven;
          float sunny = smoothstep(0.99992, 0.99997, dot(d, uSun));
          // Cloud in front hides the disc.
          if (sunny > 0.0) c += uDisc * sunny * pow(textureLod(uSky, vec2(atan(d.z, d.x) * 0.15915494 + 0.5, sqrt(clamp(d.y, 0.0, 1.0))), 0.0).a, 3.0);
          // Round the sun the air itself is bright: a narrow glow from thin haze, and a wide one that fades out over some twenty degrees. Clouds in front dim it.
          float off = sqrt(max(2.0 - 2.0 * dot(d, uSun), 0.0));
          if (off < 2.0 && uDisc.r > 0.0) c += uDisc * (0.011 * exp(-off / 0.026) + 0.0024 * exp(-off / 0.085) + 0.0009 * exp(-off / 0.26) + 0.0004 * exp(-off / 0.60)) * textureLod(uSky, vec2(atan(d.z, d.x) * 0.15915494 + 0.5, sqrt(clamp(d.y, 0.0, 1.0))), 2.0).a;
          if (uStars > 0.0 && d.y > 0.0) {
            float clear = pow(textureLod(uSky, vec2(atan(d.z, d.x) * 0.15915494 + 0.5, sqrt(clamp(d.y, 0.0, 1.0))), 0.0).a, 2.0) * uStars;
            // Stars on the faces of a cube around us, one in a few hundred squares.
            vec3 a = abs(d); vec2 f = a.y > a.x && a.y > a.z ? d.xz / a.y : a.x > a.z ? d.zy / d.x + 7.0 : d.xy / d.z + 13.0; f *= 130.0;
            vec2 i = floor(f), at = f - i - 0.25 - 0.5 * vec2(h2(i + 3.1), h2(i + 8.7)); float r = h2(i);
            float star = step(0.955, r) * pow((r - 0.955) / 0.045, 5.0) + 0.05 * step(0.93, r), twinkle = exp(-dot(at, at) * 190.0);
            c += clear * star * twinkle * 0.9 * mix(vec3(1.0, 0.80, 0.62), vec3(0.72, 0.85, 1.0), h2(i + 5.0)) * smoothstep(0.0, 0.25, d.y);
            // The moon, a little larger than life, with its dark seas.
            float m = dot(d, uMoon); if (m > 0.86) {
              vec3 u = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0))), v = cross(u, uMoon); vec2 q = vec2(dot(d, u), dot(d, v)) / 0.0125; float l = length(q), sea = 0.6 * soft(q * 2.1 + 4.0) + 0.4 * soft(q * 5.0 + 9.0);
              c = mix(c, vec3(0.62, 0.60, 0.54) * (1.0 - 0.50 * smoothstep(0.45, 0.68, sea)) * (1.0 - 0.18 * l * l), smoothstep(1.0, 0.94, l) * clear);
              c += (vec3(0.020, 0.024, 0.032) * exp(-l * 0.55) + vec3(0.0045, 0.0055, 0.0080) * exp(-l * 0.10)) * clear;
            }
          }
          gl_FragColor = vec4(mix(c, uBelow, smoothstep(0.0, -0.02, d.y)), 1.0);
        }`,
    }));
    this.dome.renderOrder = -1;
    this.dome.frustumCulled = false;
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.00012;
    this.sun.shadow.normalBias = 0.022;
    this.backdrop.add(this.dome); this.group.add(this.sun);
    scene.add(this.group);
  }

  private billows() {
    const n = 128, t = new THREE.WebGL3DRenderTarget(n, n, n, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }), r = this.renderer;
    t.texture.wrapR = THREE.RepeatWrapping;
    const m = new THREE.ShaderMaterial({ uniforms: { uDeep: { value: 0 } }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: BILLOWS }), q = new FullScreenQuad(m);
    for (let i = 0; i < n; i++) { m.uniforms.uDeep.value = (i + 0.5) / n; r.setRenderTarget(t, i); q.render(r); }
    r.setRenderTarget(null); m.dispose(); q.dispose();
    return t.texture;
  }

  /** Shadow map size per cascade and how far from the camera shadows reach. */
  shadows(size: number, reach: number) {
    const s = this.sun.shadow;
    s.camera.far = reach;
    if (s.mapSize.x === size) return;
    s.mapSize.set(size, size);
    s.map?.dispose();
    s.map = null;
  }

  /** Place the sun and the moon for a clock time. The painted sky follows in `follow`. */
  aim(hour: number) {
    const sun = sunAt(hour), moon = moonAt(hour), l = this.look = lookAt(sun.height); this.weather = weatherAt(hour);
    direction(sun, this.sunDir); direction(moon, this.domeUniforms.uMoon.value);
    // One light does for both, as they never shine together.
    this.moonlit = sun.height < MOONLIT;
    this.dir.copy(this.moonlit ? this.domeUniforms.uMoon.value : this.sunDir);
    // The painted sky keeps the last glow of the sun until it has gone out by itself, and only then takes the faint light of the moon:
    // the moon's sky is as bright as day until it is turned down, so it must never show at the sun's strength.
    const dusk = sun.height > DARK; this.above.copy(dusk ? this.sunDir : this.domeUniforms.uMoon.value); this.gain = dusk ? 1 : 0.009 * Math.min(1, (DARK - sun.height) / 3.5);
    this.sun.position.copy(this.dir);
    this.sun.color.setRGB(...l.sun); this.sun.intensity = l.power;
    this.scene.environmentIntensity = l.ambient;
    this.domeUniforms.uDisc.value.setRGB(...l.sun).multiplyScalar(this.moonlit ? 0 : 60 * Math.min(1, l.power / 3));
    this.domeUniforms.uStars.value = l.stars;
    this.domeUniforms.uBelow.value.setRGB(0.02, 0.045, 0.05).multiplyScalar(Math.min(1, l.sky + 0.05));
  }

  /** Repaint everything at once. */
  repaint() {
    this.begin();
    while (this.strip < STRIPS) this.paintStrip();
    this.ready(); this.fade = FADES - 1; this.blend(1);
  }

  /** Keep the painted sky up with the sun, a strip at a time so that no frame has to wait. Each new sky fades in: swapped at once, dusk would come in jerks. */
  follow() {
    this.followed = true;
    if (this.fade < FADES && this.beat++ % 2) this.blend(1 / (FADES - this.fade));
    if (this.strip < STRIPS) this.paintStrip();
    else if (this.fade >= FADES) { if (this.waiting) this.ready(); if (this.painted.angleTo(this.above) > 0.004) this.begin(); }
  }
  private mix = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { uCube: { value: null }, uFace: { value: 0 }, uLevel: { value: 0 } }, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform samplerCube uCube; uniform int uFace; uniform float uLevel;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        vec3 d = uFace == 0 ? vec3(1.0, -p.y, -p.x) : uFace == 1 ? vec3(-1.0, -p.y, p.x) : uFace == 2 ? vec3(p.x, 1.0, p.y) : uFace == 3 ? vec3(p.x, -1.0, -p.y) : uFace == 4 ? vec3(p.x, -p.y, 1.0) : vec3(-p.x, -p.y, -1.0);
        gl_FragColor = textureLod(uCube, d, uLevel);
      }`,
  }));
  private beat = 0;
  private fade = FADES;
  private waiting = false;

  private begin() {
    this.strip = 0; this.waiting = true;
    this.painted.copy(this.above);
    const u = this.paintUniforms, l = this.look;
    u.uSun.value.copy(this.above); u.uGain.value = this.gain; u.uCover.value = this.weather.cover; u.uIce.value = this.weather.ice; u.uDrift.value.set(...this.weather.drift); u.uNight.value = Math.max(0, Math.min(1, (l.exposure - 2.2) / 1.3));
  }

  private paintStrip() {
    const { width, height } = this.panorama, r = this.renderer, t = this.next;
    t.scissorTest = true;
    t.scissor.set((width / STRIPS) * this.strip++, 0, width / STRIPS, height);
    r.setRenderTarget(t);
    this.paint.render(r);
    r.setRenderTarget(null);
  }

  /** Move the sky and the light it gives a step towards the newest one. */
  private blend(share: number) {
    const r = this.renderer, auto = r.autoClear, m = this.copy.material as THREE.ShaderMaterial;
    this.fade++; r.autoClear = false; m.blendAlpha = share;
    // Copying also makes the smaller, blurrier versions that haze and rough water read.
    m.uniforms.uImage.value = this.newest.texture; r.setRenderTarget(this.panorama); this.copy.render(r);
    // Three keeps the light it gives as a cube, with a smaller one for each step of roughness.
    const to = this.shine!, c = this.mix.material as THREE.ShaderMaterial; c.blendAlpha = share; c.uniforms.uCube.value = this.env!.texture;
    (to.texture.mipmaps as { width: number }[]).forEach(({ width }, level) => {
      for (let face = 0; face < 6; face++) { c.uniforms.uFace.value = face; c.uniforms.uLevel.value = level; to.viewport.set(0, 0, width, width); r.setRenderTarget(to, face, level); this.mix.render(r); }
    });
    to.viewport.set(0, 0, to.width, to.height);
    r.setRenderTarget(null); r.autoClear = auto;
  }

  /** A sky is painted: work out the light it gives, and let it fade in. */
  private ready() {
    this.waiting = false; this.fade = 0;
    [this.next, this.newest] = [this.newest, this.next];

    // Ambient light and reflections: the panorama above, lit ground below.
    const u = this.domeUniforms, l = this.look, disc = u.uDisc.value.clone(), stars = u.uStars.value, below = u.uBelow.value.clone();
    const ground = new THREE.Color().setRGB(...l.sun).multiplyScalar(l.power * Math.max(0, this.dir.y) * 0.055);
    u.uDisc.value.setRGB(0, 0, 0); u.uStars.value = 0; u.uSky.value = this.newest.texture;
    u.uBelow.value.set('#8e8b7f').multiply(ground).multiplyScalar(4).addScalar(0.03 * Math.min(1, l.sky + 0.06) * Math.min(1, 1.3 / l.exposure));
    // While the sun is low and red, more of it, and towards blue: beside warm sun shade is seen as cool. Less at night, which is blue.
    const high = (Math.asin(this.sunDir.y) * 180) / Math.PI, low = Math.min(1, Math.max(0, high > 0 ? (14 - high) / 10 : (high + 6) / 5)), dark = Math.min(1, Math.max(0, (-high - 5) / 5));
    this.even.set(0.62 + 0.16 * low - 0.20 * dark, low);
    u.uMuch.value.copy(this.even); this.fromBelow.copy(u.uBelow.value);
    const s = new THREE.Scene(), was = this.dome.position.clone(), old = this.env;
    s.add(this.dome);
    this.dome.position.set(0, 0, 0);
    this.env = this.blurred.fromScene(s, 0, 1, 9000);
    old?.dispose();
    if (!this.shine) { this.shine = this.blurred.fromScene(s, 0, 1, 9000); this.scene.environment = this.shine.texture; }
    this.dome.position.copy(was);
    u.uMuch.value.set(0, 0); u.uDisc.value.copy(disc); u.uStars.value = stars; u.uBelow.value.copy(below); u.uSky.value = this.panorama.texture;
    this.group.add(this.dome);
  }
  private shine?: THREE.WebGLRenderTarget;
  /** How much of the sky's cast is taken out of the light it gives (`EVENED`) and how blue it is left, and what the ground below was taken to send back. */
  readonly even = new THREE.Vector2(0.6, 0); readonly fromBelow = new THREE.Color();

  /** Northern lights on or off; they rise and fade by themselves, and show only when it is dark. */
  wantAurora(on: boolean) { this.aurora.on = on; }

  update(camera: THREE.Vector3, dt = 0) {
    this.dome.position.copy(camera);
    this.aurora.update(this.renderer, dt, this.look.stars);
    // The light they give changes with them: work it out anew now and then, also once after they have gone.
    const out = this.aurora.uniforms.uAuroraOn.value; this.since += dt;
    if ((out || this.aglow) && this.since > RELIGHT && this.strip >= STRIPS && !this.waiting && this.fade >= FADES) { this.since = 0; this.aglow = out > 0; [this.next, this.newest] = [this.newest, this.next]; this.ready(); }
    // By a clock that stands still nobody else fades the new light in.
    if (!this.followed && this.fade < FADES) this.follow();
    this.followed = false;
  }
  private since = 0; private aglow = false; private followed = false;
}
