// The sky, painted into a panorama as the sun moves: light scattered in
// the air plus ray-marched clouds. Ambient light, haze and the sea all read
// the same panorama, so everything agrees on the weather.
import * as THREE from 'three';
import { lookAt, MOONLIT, moonAt, sunAt, type Look, type Place } from './daylight';
import { sunLight } from './sunShadow';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const CLOUDS = 0.33, STRIPS = 32, FADES = 16, DARK = -9.6;

/** Compass bearing to game axes: north is -z, east is +x. */
function direction(p: Place, out: THREE.Vector3) {
  const a = (p.azimuth * Math.PI) / 180, h = (p.height * Math.PI) / 180;
  return out.set(Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h));
}

/** Panorama lookup, shared by everything that needs the sky's colour. Finer towards the horizon. */
export const SKY_LOOKUP = `
  uniform sampler2D uSky;
  vec3 skyAt(vec3 d, float lod) {
    vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, sqrt(clamp(d.y, 0.0, 1.0)));
    return textureLod(uSky, vec2(uv.x, clamp(uv.y, 0.002, 0.998)), lod).rgb;
  }`;

const PANORAMA = `
  varying vec2 vUv; uniform vec3 uSun; uniform float uCover, uGain, uNight;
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

  const float LOW = 1.15, HIGH = 2.7;
  float cloud(vec3 p, int detail) {
    float h = (p.y - LOW) / (HIGH - LOW);
    if (h < 0.0 || h > 1.0) return 0.0;
    float where = fbm(vec3(p.xz * 0.26, 3.7), 3);
    float shape = fbm(p * vec3(1.35, 1.6, 1.35) + 11.0, detail);
    // Flat bases, billowing tops.
    float profile = smoothstep(0.0, 0.09, h) * smoothstep(1.0, 0.25, h);
    float base = smoothstep(0.62 - uCover * 0.42, 0.86 - uCover * 0.42, where + 0.09) * profile;
    return clamp((base - (1.0 - shape) * 0.78) * 3.4, 0.0, 1.0);
  }

  void main() {
    float a = (vUv.x - 0.5) * 6.2831853, y = vUv.y * vUv.y, q = sqrt(max(0.0, 1.0 - y * y));
    vec3 d = vec3(cos(a) * q, y, sin(a) * q), o = vec3(0.0, RE + 0.02, 0.0);
    vec3 sky = air(o, normalize(d + vec3(0.0, 0.004, 0.0)));
    vec3 sunHere = through(opticalDepth(o + vec3(0.0, 2.0, 0.0), uSun)) * 17.0;
    vec3 over = air(o, vec3(0.0, 1.0, 0.0));
    float mu = dot(d, uSun), cover = 0.0;
    // High, thin ice cloud.
    if (d.y > 0.01) {
      float t = 8.0 / (d.y + 0.03); vec2 p = d.xz * t;
      float streak = fbm(vec3(p.x * 0.10 + p.y * 0.05, p.y * 0.42, 1.0) + 2.0 * fbm(vec3(p * 0.07, 4.0), 3), 6);
      float ice = smoothstep(0.50, 0.88, streak) * smoothstep(0.02, 0.2, d.y) * 0.42;
      sky = mix(sky, sunHere * (0.032 + 0.16 * pow(max(mu, 0.0), 10.0)) + over * 0.7, ice);
    }
    // Cumulus.
    if (d.y > 0.012) {
      float t0 = sphere(o, d, RE + LOW).y, t1 = sphere(o, d, RE + HIGH).y;
      t1 = min(t1, t0 + 9.0);
      const int N = 56;
      float dt = (t1 - t0) / float(N), t = t0 + dt * hash(vec3(gl_FragCoord.xy, 1.0)), clear = 1.0;
      vec3 light = vec3(0.0);
      float g1 = 0.72, g2 = -0.18;
      float phase = mix((1.0 - g2 * g2) / pow(1.0 + g2 * g2 - 2.0 * g2 * mu, 1.5), (1.0 - g1 * g1) / pow(1.0 + g1 * g1 - 2.0 * g1 * mu, 1.5), 0.42) * 0.0796;
      for (int i = 0; i < N && clear > 0.02; i++, t += dt) {
        vec3 w = o + d * t, p = vec3(w.x, length(w) - RE, w.z);
        float c = cloud(p, 6);
        if (c <= 0.0) continue;
        float shade = 0.0, s = 0.07;
        for (int k = 0; k < 5; k++) { shade += cloud(p + uSun * s, 4) * s; s *= 1.8; }
        float ext = c * 13.0, h = (p.y - LOW) / (HIGH - LOW);
        // Beer's law plus a softer term for light that bounces inside the cloud.
        float lit = exp(-shade * 9.0) * phase + 0.075 * exp(-shade * 2.2) + 0.034 * exp(-shade * 0.6);
        lit *= 1.0 - 0.55 * exp(-c * 9.0);
        vec3 s0 = sunHere * lit * 1.25 + mix(over * 0.95 + sunHere * 0.030, over * 1.5 + sunHere * 0.02, h) * 0.62;
        float tr = exp(-ext * dt);
        light += clear * s0 * (1.0 - tr);
        clear *= tr;
      }
      // Distant clouds dissolve into the haze.
      float far = 1.0 - exp(-pow(t0 / 26.0, 1.5));
      vec3 with = light + sky * clear;
      sky = mix(with, sky, far);
      cover = (1.0 - clear) * (1.0 - far);
    }
    // At night the air still glows a little, and the city lights the clouds from below.
    // Light that has bounced about high up, long after the sun has left the ground: the blue hour.
    sky += vec3(0.050, 0.098, 0.165) * (0.35 + 0.65 * sqrt(d.y)) * (1.0 - 0.6 * cover) * smoothstep(0.16, -0.03, uSun.y) * smoothstep(-0.17, -0.01, uSun.y);
    vec3 glow = mix(vec3(0.0085, 0.0080, 0.0095), vec3(0.0016, 0.0027, 0.0062), pow(d.y, 0.45));
    sky = max(sky, 0.0) * uGain + uNight * mix(glow, vec3(0.0090, 0.0078, 0.0080), cover);
    gl_FragColor = vec4(sky, 1.0 - cover);
  }`;

export class Sky {
  readonly group = new THREE.Group();
  readonly sun = sunLight();
  readonly panorama: THREE.WebGLRenderTarget;
  readonly dir = new THREE.Vector3();
  look: Look = lookAt(40);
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
  private paintUniforms = { uSun: { value: new THREE.Vector3() }, uCover: { value: CLOUDS }, uGain: { value: 1 }, uNight: { value: 0 } };
  private dome: THREE.Mesh;
  private domeUniforms;
  private env?: THREE.WebGLRenderTarget;

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer) {
    this.panorama = new THREE.WebGLRenderTarget(4096, 1024, {
      type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false,
    });
    this.paint = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: this.paintUniforms, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: PANORAMA,
    }));
    this.next = new THREE.WebGLRenderTarget(4096, 1024, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.newest = this.next.clone();
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { uImage: { value: this.next.texture } }, depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 vUv; uniform sampler2D uImage; void main() { gl_FragColor = texture2D(uImage, vUv); }',
    }));
    this.blurred = new THREE.PMREMGenerator(renderer);
    this.domeUniforms = { uMoon: { value: new THREE.Vector3(0, -1, 0) }, uStars: { value: 0 }, uSky: { value: this.panorama.texture }, uSun: { value: this.dir }, uDisc: { value: new THREE.Color() }, uBelow: { value: new THREE.Color() }, uTint: { value: new THREE.Color(1, 1, 1) } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(6000, 32, 20), new THREE.ShaderMaterial({
      uniforms: this.domeUniforms, side: THREE.BackSide, depthWrite: false,
      // Drawn at the far plane, so its depth reads as "nothing here".
      vertexShader: `varying vec3 vD;
        #ifdef USE_REVERSED_DEPTH_BUFFER
          const float FAR = 0.0000001;
        #else
          const float FAR = 0.9999999;
        #endif
        void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * FAR; }`,
      fragmentShader: `${SKY_LOOKUP} varying vec3 vD; uniform vec3 uSun, uDisc, uBelow, uTint, uMoon; uniform float uStars;
        float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.0), f.x), f.y); }
        void main() {
          vec3 d = normalize(vD), c = skyAt(d, 0.0) * uTint;
          c += uDisc * smoothstep(0.99992, 0.99997, dot(d, uSun));
          if (uStars > 0.0 && d.y > 0.0) {
            float clear = pow(textureLod(uSky, vec2(atan(d.z, d.x) * 0.15915494 + 0.5, sqrt(clamp(d.y, 0.0, 1.0))), 0.0).a, 2.0) * uStars;
            // Stars on the faces of a cube around us, one in a few hundred squares.
            vec3 a = abs(d); vec2 f = a.y > a.x && a.y > a.z ? d.xz / a.y : a.x > a.z ? d.zy / d.x + 7.0 : d.xy / d.z + 13.0; f *= 130.0;
            vec2 i = floor(f), at = f - i - 0.25 - 0.5 * vec2(h2(i + 3.1), h2(i + 8.7)); float r = h2(i);
            float star = step(0.955, r) * pow((r - 0.955) / 0.045, 5.0) + 0.05 * step(0.93, r), twinkle = exp(-dot(at, at) * 190.0);
            c += clear * star * twinkle * 0.9 * mix(vec3(1.0, 0.80, 0.62), vec3(0.72, 0.85, 1.0), h2(i + 5.0)) * smoothstep(0.0, 0.25, d.y);
            // The moon, a little larger than life, with its dark seas.
            float m = dot(d, uMoon); if (m > 0.99) {
              vec3 u = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0))), v = cross(u, uMoon); vec2 q = vec2(dot(d, u), dot(d, v)) / 0.0105; float l = length(q), sea = 0.6 * soft(q * 2.1 + 4.0) + 0.4 * soft(q * 5.0 + 9.0);
              c = mix(c, vec3(0.62, 0.60, 0.54) * (1.0 - 0.50 * smoothstep(0.45, 0.68, sea)) * (1.0 - 0.18 * l * l), smoothstep(1.0, 0.94, l) * clear);
              c += vec3(0.010, 0.013, 0.020) * exp(-l * 0.35) * clear;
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
    this.group.add(this.dome, this.sun);
    scene.add(this.group);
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
  aim(hour: number, facade: THREE.MeshStandardMaterial) {
    const sun = sunAt(hour), moon = moonAt(hour), l = this.look = lookAt(sun.height);
    direction(sun, this.sunDir); direction(moon, this.domeUniforms.uMoon.value);
    // One light does for both, as they never shine together.
    this.moonlit = sun.height < MOONLIT;
    this.dir.copy(this.moonlit ? this.domeUniforms.uMoon.value : this.sunDir);
    // The painted sky keeps the last glow of the sun until it has gone out by itself, and only then takes the faint light of the moon:
    // the moon's sky is as bright as day until it is turned down, so it must never show at the sun's strength.
    const dusk = sun.height > DARK; this.above.copy(dusk ? this.sunDir : this.domeUniforms.uMoon.value); this.gain = dusk ? 1 : 0.016 * Math.min(1, (DARK - sun.height) / 3.5);
    this.sun.position.copy(this.dir);
    this.sun.color.setRGB(...l.sun); this.sun.intensity = l.power;
    this.scene.environmentIntensity = l.ambient;
    facade.emissive.setScalar(l.windows);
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
    u.uSun.value.copy(this.above); u.uGain.value = this.gain; u.uNight.value = Math.max(0, Math.min(1, (l.exposure - 2.2) / 2.2));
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
    u.uBelow.value.set('#8d8f7c').multiply(ground).multiplyScalar(4).addScalar(0.03 * Math.min(1, l.sky + 0.06) * Math.min(1, 1.3 / l.exposure));
    // A camera set for warm light sees the shade as cool, so ambient light leans blue when the sun is low.
    const warm = 1 - Math.min(1, Math.max(0, Math.asin(this.dir.y)) / 0.7);
    // Around sunrise and sunset the lit clouds alone would dye all shade red, so most of that is taken out, as eyes do.
    const high = (Math.asin(this.dir.y) * 180) / Math.PI, low = high < -3 ? 0 : 1 - Math.min(1, Math.max(0, (high - 1.5) / 11));
    u.uTint.value.setRGB((1 - 0.10 * warm) * (1 - 0.36 * low), 1 - 0.10 * low + 0.18 * low ** 4, (1 + 0.12 * warm) * (1 + 0.16 * low - 0.22 * low ** 4));
    const s = new THREE.Scene(), was = this.dome.position.clone(), old = this.env;
    s.add(this.dome);
    this.dome.position.set(0, 0, 0);
    this.env = this.blurred.fromScene(s, 0, 1, 9000);
    old?.dispose();
    if (!this.shine) { this.shine = this.blurred.fromScene(s, 0, 1, 9000); this.scene.environment = this.shine.texture; }
    this.dome.position.copy(was);
    u.uTint.value.setRGB(1, 1, 1); u.uDisc.value.copy(disc); u.uStars.value = stars; u.uBelow.value.copy(below); u.uSky.value = this.panorama.texture;
    this.group.add(this.dome);
  }
  private shine?: THREE.WebGLRenderTarget;

  update(camera: THREE.Vector3) { this.dome.position.copy(camera); }
}
