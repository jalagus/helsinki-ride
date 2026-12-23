// From the lit scene to the picture: ambient occlusion, sun shafts, the sea
// with reflections, haze, bloom, and film-like tone and colour.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SKY_LOOKUP, type Sky } from './sky';

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH = `
  varying vec2 vUv; uniform sampler2D uDepth; uniform vec2 uClip, uTan;
  float linear(float d) { return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); }
  float depthAt(vec2 uv) { return linear(textureLod(uDepth, uv, 0.0).r); }
  vec3 viewAt(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * uTan * z, -z); }
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

/** Half size. Red: how open each point is to the sky. Green: sunlight in the air. Blue: depth, for the blur. */
const OCCLUSION = `${DEPTH}
  uniform vec2 uTexel; uniform vec3 uSunScreen; uniform float uShafts;
  void main() {
    float z = depthAt(vUv), open = 1.0;
    float turn = ign(gl_FragCoord.xy), jitter = ign(gl_FragCoord.xy + 17.3);
    if (z < 420.0) {
      vec3 p = viewAt(vUv, z);
      vec2 dx = vec2(uTexel.x, 0.0), dy = vec2(0.0, uTexel.y);
      float l = depthAt(vUv - dx), r = depthAt(vUv + dx), b = depthAt(vUv - dy), t = depthAt(vUv + dy);
      vec3 ex = abs(l - z) < abs(r - z) ? p - viewAt(vUv - dx, l) : viewAt(vUv + dx, r) - p;
      vec3 ey = abs(b - z) < abs(t - z) ? p - viewAt(vUv - dy, b) : viewAt(vUv + dy, t) - p;
      vec3 n = normalize(cross(ex, ey)), v = normalize(-p);
      p += n * z * 0.0015;
      // A wider search further away, where small creases are below a pixel anyway.
      float radius = 1.1 + z * 0.035, vis = 0.0;
      vec2 span = min(radius / (z * uTan * 2.0), vec2(0.16));
      for (int s = 0; s < 3; s++) {
        float a = (float(s) + turn) * 1.0471976; vec2 w = vec2(cos(a), sin(a));
        vec3 dir = vec3(w, 0.0), ortho = dir - dot(dir, v) * v, axis = normalize(cross(dir, v)), pn = n - axis * dot(n, axis);
        float pl = max(length(pn), 1e-4), nn = sign(dot(ortho, pn)) * acos(clamp(dot(pn, v) / pl, 0.0, 1.0));
        vec2 h = vec2(cos(nn + 1.5708), cos(nn - 1.5708));
        for (int k = 0; k < 5; k++) {
          float q = (float(k) + jitter) / 5.0; q = q * q + 0.012;
          for (int e = 0; e < 2; e++) {
            vec2 uv = vUv + (e == 0 ? -1.0 : 1.0) * w * span * q;
            vec3 o = viewAt(uv, depthAt(uv)) - p; float len = length(o);
            float c = dot(o / len, v);
            c = mix(c, e == 0 ? h.x : h.y, smoothstep(radius * 0.5, radius * 1.3, len));
            if (e == 0) h.x = max(h.x, c); else h.y = max(h.y, c);
          }
        }
        float h0 = nn + max(-acos(clamp(h.x, -1.0, 1.0)) - nn, -1.5708), h1 = nn + min(acos(clamp(h.y, -1.0, 1.0)) - nn, 1.5708);
        vis += pl * 0.25 * ((-cos(2.0 * h0 - nn) + cos(nn) + 2.0 * h0 * sin(nn)) + (-cos(2.0 * h1 - nn) + cos(nn) + 2.0 * h1 * sin(nn)));
      }
      open = mix(clamp(vis / 3.0, 0.0, 1.0), 1.0, smoothstep(260.0, 420.0, z));
    }
    float shaft = 0.0;
    if (uShafts > 0.0 && uSunScreen.z > 0.0) {
      vec2 step_ = (uSunScreen.xy - vUv) / 20.0, uv = vUv + step_ * jitter;
      for (int i = 0; i < 20; i++, uv += step_) shaft += (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? 0.35 : step(0.99999, textureLod(uDepth, uv, 0.0).r);
      shaft /= 20.0;
    }
    gl_FragColor = vec4(open, shaft, z, 1.0);
  }`;

const BLUR = `varying vec2 vUv; uniform sampler2D uImage; uniform vec2 uStep;
  void main() {
    vec4 m = texture2D(uImage, vUv); vec2 sum = m.rg; float w = 1.0, ws = 1.0;
    for (int i = -3; i <= 3; i++) {
      if (i == 0) continue;
      vec4 s = texture2D(uImage, vUv + uStep * float(i));
      float k = exp(-float(i * i) * 0.14), e = k * exp(-abs(s.b - m.b) / (0.02 * m.b + 0.03) * 1.2);
      sum += vec2(s.r * e, s.g * k); w += e; ws += k;
    }
    gl_FragColor = vec4(sum.r / w, sum.g / ws, m.b, 1.0);
  }`;

const COMPOSE = `${DEPTH} ${SKY_LOOKUP}
  uniform sampler2D uColour, uOpen, uNoise, uShore;
  uniform mat4 uView, uProjection; uniform mat3 uToWorld; uniform vec3 uEye, uSun, uSunColour;
  uniform float uTime, uHaze, uShafts, uReflect, uHalf; uniform vec2 uTexel;

  /** Slopes of the water surface: long swell, wind waves and ripples, calmer near the shore. */
  vec2 waves(vec2 p, float calm, float dist) {
    vec2 a = (texture2D(uNoise, p * 0.0061 + uTime * vec2(0.0021, 0.0013)).rg - 0.5) * 0.9
           + (texture2D(uNoise, p.yx * 0.019 + uTime * vec2(-0.0042, 0.0058)).rg - 0.5) * 1.1;
    vec2 b = (texture2D(uNoise, p * vec2(0.034, 0.047) + uTime * vec2(0.011, 0.007)).gb - 0.5) * 1.1
           + (texture2D(uNoise, p.yx * vec2(0.071, 0.058) + uTime * vec2(-0.017, 0.012)).gb - 0.5) * 0.9;
    vec2 c = (texture2D(uNoise, p * 0.23 + uTime * vec2(0.045, -0.032)).gb - 0.5) * 0.7 + (texture2D(uNoise, p.yx * 0.41 + uTime * vec2(-0.05, 0.06)).gb - 0.5) * 0.5;
    return (a * 0.10 + b * 0.16 * (1.0 / (1.0 + dist * 0.004)) + c * 0.13 / (1.0 + dist * 0.03)) * calm;
  }

  /** Follow a reflected ray across the picture. Returns uv and how much to trust it. */
  vec3 trace(vec3 p, vec3 d) {
    float t = 0.4 + 0.02 * -p.z, last = 0.0, jit = 0.75 + 0.5 * ign(gl_FragCoord.xy);
    for (int i = 0; i < 26; i++) {
      vec3 q = p + d * t * jit; vec4 c = uProjection * vec4(q, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
      if (c.w <= 0.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0 || uv.y < 0.0) break;
      float z = depthAt(uv), gap = -q.z - z;
      if (gap > 0.0 && gap < max(2.5, (t - last) * 2.2)) {
        float lo = last, hi = t;
        for (int k = 0; k < 5; k++) {
          float m = (lo + hi) * 0.5; q = p + d * m * jit; c = uProjection * vec4(q, 1.0); uv = c.xy / c.w * 0.5 + 0.5;
          if (-q.z > depthAt(uv)) hi = m; else lo = m;
        }
        vec2 e = smoothstep(vec2(0.0), vec2(0.08), uv) * smoothstep(vec2(1.0), vec2(0.92), uv);
        return vec3(uv, e.x * smoothstep(1.0, 0.94, uv.y));
      }
      last = t; t *= 1.32;
    }
    return vec3(0.0);
  }

  void main() {
    float raw = textureLod(uDepth, vUv, 0.0).r, z = linear(raw);
    vec3 view = viewAt(vUv, 1.0), ray = uToWorld * view; float len = length(ray); ray /= len;
    float dist = z * len;
    vec4 open = texture2D(uOpen, vUv);
    vec3 c = texture2D(uColour, vUv).rgb;
    bool sky = raw > 0.99999;
    if (!sky) {
      // Direct sunlight fills creases that sky light does not reach, so bright pixels darken less.
      float bright = clamp(dot(c, vec3(0.3, 0.5, 0.2)) * 0.8, 0.0, 1.0), ao = open.r;
      vec3 tint = clamp(c / (max(c.r, max(c.g, c.b)) + 0.01), 0.0, 1.0);
      ao = mix(pow(ao, 1.2), ao, bright);
      c *= mix(vec3(ao), vec3(1.0), 0.22 * tint * (1.0 - ao));
    }

    float hit = ray.y < -0.0002 ? (0.02 - uEye.y) / ray.y : 1e9;
    if (hit < (sky ? 90000.0 : dist)) {
      vec3 w = uEye + ray * hit;
      vec2 m = w.xz / (2.0 * uHalf) + 0.5;
      float shore = (m.x < 0.0 || m.y < 0.0 || m.x > 1.0 || m.y > 1.0) ? 1.0 : texture2D(uShore, m).r;
      float calm = mix(0.35, 1.0, smoothstep(0.02, 0.6, shore));
      vec2 s = waves(w.xz, calm, hit);
      vec3 n = normalize(vec3(-s.x, 1.0, -s.y)), v = -ray;
      // At grazing angles only the wave faces turned towards us are seen.
      n = normalize(n + v * max(0.0, 0.02 - dot(n, v)));
      float facing = max(dot(n, v), 0.0), rough = 0.05 + 0.13 * smoothstep(20.0, 900.0, hit) * calm;
      float f = 0.02 + 0.98 * pow(1.0 - facing, 5.0) / (1.0 + rough * 5.0);
      vec3 r = reflect(-v, n); r.y = abs(r.y) + 0.004; r = normalize(r);
      vec3 mirror = skyAt(r, 1.5 + rough * 16.0);
      if (uReflect > 0.0) {
        vec3 p = viewAt(vUv, hit / len), flatN = normalize(vec3(-s.x * 0.45, 1.0, -s.y * 0.45));
        vec3 q = reflect(-v, flatN); q.y = abs(q.y);
        vec3 found = trace(p, normalize(q * uToWorld));
        if (found.z > 0.0) mirror = mix(mirror, min(textureLod(uColour, found.xy, 0.0).rgb, vec3(4.0)), found.z);
      }
      // Baltic water: dark, a little green, clear only for a metre or so.
      float deep = sky ? 60.0 : max(0.0, dist - hit);
      vec2 bend = vUv + s * 0.05 * min(1.0, deep) / (1.0 + hit * 0.1);
      if (depthAt(bend) * len < hit) bend = vUv;
      vec3 clear = exp(-deep * vec3(0.95, 0.5, 0.62)), up = skyAt(vec3(0.0, 1.0, 0.0), 6.0);
      vec3 body = vec3(0.030, 0.062, 0.055) * (up * 0.9 + uSunColour * max(uSun.y, 0.0) * 0.30);
      body *= 1.0 + 0.5 * smoothstep(0.35, 0.0, shore);
      vec3 water = mix(body, texture2D(uColour, bend).rgb * 0.75, clear);
      vec3 half_ = normalize(uSun + v); float nh = max(dot(n, half_), 0.0), a2 = pow(rough * 0.9 + 0.02, 2.0) * 0.5;
      float glint = min(a2 / pow(nh * nh * (a2 - 1.0) + 1.0, 2.0) * 0.08, 60.0) * (0.02 + 0.98 * pow(1.0 - max(dot(half_, v), 0.0), 5.0));
      water = mix(water, mirror, clamp(f, 0.0, 1.0)) + uSunColour * glint * smoothstep(0.0, 0.05, uSun.y);
      // A thin broken line of foam where the water meets the land.
      float foam = smoothstep(0.55, 0.05, deep) * smoothstep(0.42, 0.62, texture2D(uNoise, w.xz * 0.35 + s * 0.4 + uTime * 0.01).b + 0.10 * sin(uTime * 0.9 + w.x * 0.3 + w.z * 0.2));
      water = mix(water, (up + uSunColour * 0.25) * 0.55, foam * 0.55);
      c = mix(c, water, smoothstep(0.0, 0.05, deep));
      dist = hit; sky = false;
    }

    // Haze thins out with height and takes its colour from the sky behind it.
    if (!sky) {
      float top = uEye.y + ray.y * dist, k = abs(top - uEye.y) < 0.5 ? exp(-uEye.y / 160.0) : (exp(-uEye.y / 160.0) - exp(-top / 160.0)) * 160.0 / (top - uEye.y);
      float haze = 1.0 - exp(-pow(uHaze * dist * k, 1.15));
      vec3 far = skyAt(normalize(vec3(ray.x, max(ray.y, 0.0) + 0.045, ray.z)), 6.0);
      c = mix(c, far, haze);
    }
    float toSun = pow(max(dot(ray, uSun), 0.0), 5.0);
    c += uSunColour * open.g * open.g * uShafts * 0.12 * toSun;
    gl_FragColor = vec4(min(c, vec3(80.0)), 1.0);
  }`;

const DOWN = `varying vec2 vUv; uniform sampler2D uImage; uniform vec2 uTexel; uniform float uFirst;
  vec3 s(float x, float y) { vec3 c = texture2D(uImage, vUv + vec2(x, y) * uTexel).rgb; return uFirst > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.12) : c; }
  void main() {
    vec3 c = s(0., 0.) * 0.125 + (s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.)) * 0.125
      + (s(-2., 0.) + s(2., 0.) + s(0., -2.) + s(0., 2.)) * 0.0625 + (s(-2., -2.) + s(2., -2.) + s(-2., 2.) + s(2., 2.)) * 0.03125;
    gl_FragColor = vec4(c, 1.0);
  }`;
const UP = `varying vec2 vUv; uniform sampler2D uImage; uniform vec2 uTexel;
  void main() {
    vec3 c = vec3(0.0);
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture2D(uImage, vUv + vec2(x, y) * uTexel).rgb * float((2 - abs(x)) * (2 - abs(y)));
    gl_FragColor = vec4(c / 16.0, 1.0);
  }`;

const FINISH = `varying vec2 vUv; uniform sampler2D uImage, uBloom; uniform vec2 uTexel; uniform float uTime, uExposure;
  #include <tonemapping_pars_fragment>
  vec3 film(vec3 c) {
    c = AgXToneMapping(c);
    // Richer colour and a firmer curve than plain AgX.
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = max(mix(vec3(l), c, 1.12), 0.0);
    c *= 1.05 * pow(l + 1e-4, 0.09);
    vec3 g = pow(c, vec3(0.4545));
    g = mix(g, g * g * (3.0 - 2.0 * g), 0.34);
    // Cool shadows, warm highlights.
    float k = dot(g, vec3(0.333));
    return g * mix(vec3(0.965, 0.997, 1.045), vec3(1.004, 1.0, 0.992), smoothstep(0.1, 0.8, k));
  }
  void main() {
    vec3 c = texture2D(uImage, vUv).rgb;
    // Sharpen, but never past the neighbours' own range.
    vec3 a = texture2D(uImage, vUv + vec2(uTexel.x, 0.0)).rgb, b = texture2D(uImage, vUv - vec2(uTexel.x, 0.0)).rgb, d = texture2D(uImage, vUv + vec2(0.0, uTexel.y)).rgb, e = texture2D(uImage, vUv - vec2(0.0, uTexel.y)).rgb;
    c = clamp(c + (c * 4.0 - a - b - d - e) * 0.10, min(c, min(min(a, b), min(d, e))), max(c, max(max(a, b), max(d, e))));
    c = mix(c, texture2D(uBloom, vUv).rgb, 0.035);
    vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.42;
    c = film(c * uExposure);
    float n = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    gl_FragColor = vec4(c + n * 0.013, 1.0);
  }`;

type Uniforms = Record<string, THREE.IUniform>;
const pass = (fragmentShader: string, uniforms: Uniforms) => {
  const m = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  return { quad: new FullScreenQuad(m), u: uniforms, m };
};
const target = (options: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...options });

export interface PostQuality { samples: number; occlusion: boolean; reflections: boolean }

export class Post {
  private scene = target({ depthBuffer: true, samples: 4 });
  private open = [target({ type: THREE.HalfFloatType }), target({ type: THREE.HalfFloatType })];
  private lit = target();
  private bloom = Array.from({ length: 6 }, () => target());
  private white = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
  private lens = { uDepth: { value: null as THREE.Texture | null }, uClip: { value: new THREE.Vector2() }, uTan: { value: new THREE.Vector2() } };
  private occlusion = pass(OCCLUSION, { ...this.lens, uTexel: { value: new THREE.Vector2() }, uSunScreen: { value: new THREE.Vector3() }, uShafts: { value: 0 } });
  private blur = pass(BLUR, { uImage: { value: null }, uStep: { value: new THREE.Vector2() } });
  private compose;
  private down = pass(DOWN, { uImage: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  private up = pass(UP, { uImage: { value: null }, uTexel: { value: new THREE.Vector2() } });
  private finish = pass(FINISH, { uImage: { value: null }, uBloom: { value: null }, uTexel: { value: new THREE.Vector2() }, uTime: { value: 0 }, uExposure: { value: 1 }, toneMappingExposure: { value: 1 } });
  private quality: PostQuality = { samples: 4, occlusion: true, reflections: true };
  private size = new THREE.Vector2();

  constructor(private renderer: THREE.WebGLRenderer, private sky: Sky, noise: THREE.Texture, shore: THREE.Texture, half: number) {
    this.white.needsUpdate = true;
    this.up.m.blending = THREE.CustomBlending;
    this.up.m.blendSrc = THREE.OneFactor; this.up.m.blendDst = THREE.OneFactor;
    this.compose = pass(COMPOSE, {
      ...this.lens, uSky: { value: sky.panorama.texture }, uColour: { value: null }, uOpen: { value: null }, uNoise: { value: noise }, uShore: { value: shore }, uHalf: { value: half },
      uView: { value: new THREE.Matrix4() }, uProjection: { value: new THREE.Matrix4() }, uToWorld: { value: new THREE.Matrix3() }, uEye: { value: new THREE.Vector3() },
      uSun: { value: sky.dir }, uSunColour: { value: new THREE.Color() }, uTime: { value: 0 }, uHaze: { value: 0 }, uShafts: { value: 0 }, uReflect: { value: 1 }, uTexel: { value: new THREE.Vector2() },
    });
    this.attachDepth();
  }

  private attachDepth() {
    this.scene.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.lens.uDepth.value = this.scene.depthTexture;
  }

  setQuality(q: PostQuality) {
    if (q.samples !== this.quality.samples) {
      this.scene.dispose();
      this.scene = target({ depthBuffer: true, samples: q.samples });
      this.attachDepth();
      this.scene.setSize(Math.max(4, this.size.x), Math.max(4, this.size.y));
    }
    this.quality = q;
  }

  /** In real pixels. */
  setSize(w: number, h: number) {
    if (this.size.x === w && this.size.y === h) return;
    this.size.set(w, h);
    this.scene.setSize(w, h); this.lit.setSize(w, h);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    this.open.forEach((t) => t.setSize(hw, hh));
    this.bloom.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }

  private run(p: ReturnType<typeof pass>, to: THREE.WebGLRenderTarget | null) {
    this.renderer.setRenderTarget(to);
    p.quad.render(this.renderer);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number) {
    const { renderer: r, sky, size, quality: q } = this, { look } = sky;
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    // Each pass covers its whole target, so clearing between them would be wasted work.
    const auto = r.autoClear;
    r.autoClear = false;

    const tan = Math.tan((camera.fov * Math.PI) / 360);
    this.lens.uClip.value.set(camera.near, camera.far);
    this.lens.uTan.value.set(tan * camera.aspect, tan);
    const sun = new THREE.Vector3().copy(sky.dir).multiplyScalar(1000).add(camera.position).project(camera);
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).dot(sky.dir);
    const shafts = q.occlusion && ahead > 0.1 ? look.shafts : 0;

    if (q.occlusion) {
      const u = this.occlusion.u, [a, b] = this.open;
      u.uTexel.value.set(1 / size.x, 1 / size.y);
      u.uSunScreen.value.set(sun.x * 0.5 + 0.5, sun.y * 0.5 + 0.5, ahead);
      u.uShafts.value = shafts;
      this.run(this.occlusion, a);
      this.blur.u.uImage.value = a.texture; this.blur.u.uStep.value.set(1 / a.width, 0); this.run(this.blur, b);
      this.blur.u.uImage.value = b.texture; this.blur.u.uStep.value.set(0, 1 / a.height); this.run(this.blur, a);
    }

    const c = this.compose.u;
    c.uColour.value = this.scene.texture;
    c.uOpen.value = q.occlusion ? this.open[0].texture : this.white;
    c.uProjection.value.copy(camera.projectionMatrix);
    c.uToWorld.value.setFromMatrix4(camera.matrixWorld);
    c.uEye.value.copy(camera.position);
    c.uSunColour.value.copy(sky.sun.color).multiplyScalar(look.power);
    c.uTime.value = time; c.uHaze.value = look.haze; c.uShafts.value = shafts; c.uReflect.value = q.reflections ? 1 : 0;
    this.run(this.compose, this.lit);

    let from: THREE.WebGLRenderTarget = this.lit;
    this.bloom.forEach((t, i) => {
      this.down.u.uImage.value = from.texture; this.down.u.uTexel.value.set(1 / from.width, 1 / from.height); this.down.u.uFirst.value = i === 0 ? 1 : 0;
      this.run(this.down, t);
      from = t;
    });
    for (let i = this.bloom.length - 1; i > 0; i--) {
      const s = this.bloom[i];
      this.up.u.uImage.value = s.texture; this.up.u.uTexel.value.set(1 / s.width, 1 / s.height);
      this.run(this.up, this.bloom[i - 1]);
    }

    const f = this.finish.u;
    f.uImage.value = this.lit.texture; f.uBloom.value = this.bloom[0].texture; f.uTexel.value.set(1 / size.x, 1 / size.y);
    f.uTime.value = time; f.uExposure.value = look.exposure;
    this.run(this.finish, null);
    r.autoClear = auto;
  }

  dispose() { [this.scene, this.lit, ...this.open, ...this.bloom].forEach((t) => t.dispose()); }
}

/** Distance to land in metres, 0 to 60, as 0 to 1, for shallow and sheltered water. */
export function shoreTexture(surface: Uint8Array, half: number, water: number): THREE.DataTexture {
  const step = 4, n = (2 * half) / step, d = new Float32Array(n * n).fill(1e6);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (surface[j * step * 2 * half + i * step] !== water) d[j * n + i] = 0;
  const near = (k: number, o: number, c: number) => { if (d[o] + c < d[k]) d[k] = d[o] + c; };
  for (let j = 1; j < n; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; near(k, k - 1, 4); near(k, k - n, 4); near(k, k - n - 1, 5.66); near(k, k - n + 1, 5.66); }
  for (let j = n - 2; j >= 0; j--) for (let i = n - 2; i > 0; i--) { const k = j * n + i; near(k, k + 1, 4); near(k, k + n, 4); near(k, k + n + 1, 5.66); near(k, k + n - 1, 5.66); }
  const t = new THREE.DataTexture(Uint8Array.from(d, (v) => Math.min(255, (v / 60) * 255)), n, n, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
