// The sky, computed once per time of day into a panorama: light scattered in
// the air plus ray-marched clouds. Ambient light, haze and the sea all read
// the same panorama, so everything agrees on the weather.
import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export type TimeOfDay = 'morning' | 'day' | 'evening';
export interface Look {
  /** Compass bearing and height of the sun, degrees. */
  azimuth: number; height: number;
  sun: string; power: number;
  /** Ambient light, camera exposure, haze per metre, lit windows, cloud cover, strength of sun shafts. */
  ambient: number; exposure: number; haze: number; windows: number; clouds: number; shafts: number;
}
export const LOOKS: Record<TimeOfDay, Look> = {
  morning: { azimuth: 100, height: 20, sun: '#ffecd6', power: 9.0, ambient: 1.25, exposure: 1.2, haze: 0.00042, windows: 0.25, clouds: 0.32, shafts: 0.5 },
  day: { azimuth: 205, height: 44, sun: '#fff1dc', power: 9.0, ambient: 1.05, exposure: 0.94, haze: 0.00016, windows: 0, clouds: 0.33, shafts: 0.15 },
  evening: { azimuth: 292, height: 8, sun: '#ffd3ac', power: 8.0, ambient: 1.4, exposure: 1.3, haze: 0.00034, windows: 1.6, clouds: 0.36, shafts: 0.7 },
};

/** Panorama lookup, shared by everything that needs the sky's colour. Finer towards the horizon. */
export const SKY_LOOKUP = `
  uniform sampler2D uSky;
  vec3 skyAt(vec3 d, float lod) {
    vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, sqrt(clamp(d.y, 0.0, 1.0)));
    return textureLod(uSky, vec2(uv.x, clamp(uv.y, 0.002, 0.998)), lod).rgb;
  }`;

const PANORAMA = `
  varying vec2 vUv; uniform vec3 uSun; uniform float uCover;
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
    float mu = dot(d, uSun);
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
    }
    gl_FragColor = vec4(max(sky, 0.0), 1.0);
  }`;

export class Sky {
  readonly group = new THREE.Group();
  readonly sun = new SunLight();
  readonly panorama: THREE.WebGLRenderTarget;
  readonly dir = new THREE.Vector3();
  look: Look = LOOKS.day;
  private paint: FullScreenQuad;
  private paintUniforms = { uSun: { value: this.dir }, uCover: { value: 0.5 } };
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
    this.domeUniforms = { uSky: { value: this.panorama.texture }, uSun: { value: this.dir }, uDisc: { value: new THREE.Color() }, uBelow: { value: new THREE.Color() }, uTint: { value: new THREE.Color(1, 1, 1) } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(6000, 32, 20), new THREE.ShaderMaterial({
      uniforms: this.domeUniforms, side: THREE.BackSide, depthWrite: false,
      // Drawn at the far plane, so its depth reads as "nothing here".
      vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.9999999; }',
      fragmentShader: `${SKY_LOOKUP} varying vec3 vD; uniform vec3 uSun, uDisc, uBelow, uTint;
        void main() {
          vec3 d = normalize(vD), c = skyAt(d, 0.0) * uTint;
          c += uDisc * smoothstep(0.99992, 0.99997, dot(d, uSun));
          gl_FragColor = vec4(mix(c, uBelow, smoothstep(0.0, -0.02, d.y)), 1.0);
        }`,
    }));
    this.dome.renderOrder = -1;
    this.dome.frustumCulled = false;
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.00012;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 2.2;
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

  set(time: TimeOfDay, facade: THREE.MeshStandardMaterial) {
    const l = this.look = LOOKS[time], a = (l.azimuth * Math.PI) / 180, h = (l.height * Math.PI) / 180;
    // Compass bearing to game axes: north is -z, east is +x.
    this.dir.set(Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h));
    this.sun.position.copy(this.dir);
    this.sun.color.set(l.sun); this.sun.intensity = l.power;
    this.paintUniforms.uCover.value = l.clouds;
    facade.emissive.setScalar(l.windows);
    this.paintPanorama();

    // Ambient light and reflections: the panorama above, sunlit ground below.
    const day = new THREE.Color(l.sun).multiplyScalar(l.power * Math.sin(h) * 0.055);
    this.domeUniforms.uDisc.value.setRGB(0, 0, 0);
    this.domeUniforms.uBelow.value.set('#8d8f7c').multiply(day).multiplyScalar(4).addScalar(0.03);
    // A camera set for warm light sees the shade as cool, so ambient light leans blue when the sun is low.
    const warm = 1 - Math.min(1, l.height / 40);
    this.domeUniforms.uTint.value.setRGB(1 - 0.20 * warm, 1, 1 + 0.26 * warm);
    const pm = new THREE.PMREMGenerator(this.renderer), s = new THREE.Scene();
    s.add(this.dome);
    this.env?.dispose();
    this.dome.position.set(0, 0, 0);
    this.env = pm.fromScene(s, 0, 1, 9000);
    pm.dispose();
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = l.ambient;
    this.domeUniforms.uTint.value.setRGB(1, 1, 1);
    this.domeUniforms.uDisc.value.set(l.sun).multiplyScalar(60);
    this.domeUniforms.uBelow.value.setRGB(0.02, 0.045, 0.05);
    this.group.add(this.dome);
  }

  /** In strips, so no single draw is long enough to stall a slower computer. */
  private paintPanorama() {
    const { width, height } = this.panorama, r = this.renderer, strips = 16;
    this.panorama.scissorTest = true;
    this.panorama.texture.generateMipmaps = false;
    for (let i = 0; i < strips; i++) {
      this.panorama.scissor.set((width / strips) * i, 0, width / strips, height);
      // The last strip also makes the smaller, blurrier copies that haze and rough water read.
      if (i === strips - 1) this.panorama.texture.generateMipmaps = true;
      r.setRenderTarget(this.panorama);
      this.paint.render(r);
    }
    r.setRenderTarget(null);
  }

  update(camera: THREE.Vector3) { this.dome.position.copy(camera); }
}
