// Northern lights: three folded curtains north of Helsinki, 100 to 300 km up, drawn into a picture of the northern half of the sky.
// `skyAt()` in sky.ts lays it behind the clouds, so the sky, the sea, the haze and the light on the ground all get it.
// Whether they are out is decided by the game (`Sky.wantAurora`); how visible they are follows from how dark it is.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const WIDE = 1024, TALL = 512;
/** Seconds they take to come and go. */
const RISE = 6;

const CURTAINS = `varying vec2 vUv; uniform float uTime;
  float h1(float n) { n = fract(n * 0.1031); n *= n + 33.33; n *= n + n; return fract(n); }
  float n1(float x) { float i = floor(x), f = x - i; f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(h1(i), h1(i + 1.0), f); }
  // How far a point (km) is in front of or behind a curtain. It hangs in large slow waves with smaller folds in them.
  float off(vec2 p, float away, float k) {
    float x = p.x + 16.0 * (n1(p.y / 24.0 + k * 7.0 + uTime * 0.020) - 0.5);
    return p.y - away - 74.0 * (n1(x / 96.0 + k * 31.7 + uTime * 0.012) - 0.5) - 30.0 * (n1(x / 31.0 - k * 17.3 - uTime * 0.022) - 0.5) - 9.0 * (n1(x / 9.0 + k * 5.1 + uTime * 0.045) - 0.5);
  }
  void main() {
    float a = (vUv.x - 1.0) * 3.14159265, y = vUv.y * vUv.y; vec3 sum = vec3(0.0);
    if (y > 0.02 && y < 0.995) {
      // x east, y north, both per km of height.
      float flat_ = sqrt(1.0 - y * y) / y; vec2 go = vec2(cos(a), -sin(a)) * flat_;
      const int STEPS = 84; const float LOW = 92.0, HIGH = 330.0;
      for (int k = 0; k < 3; k++) {
        float f = float(k), away = k == 0 ? 118.0 : k == 1 ? 215.0 : 350.0, before = 0.0, hBefore = LOW;
        for (int i = 0; i <= STEPS; i++) {
          float s = float(i) / float(STEPS), h = LOW + (HIGH - LOW) * s * (0.45 + 0.55 * s); vec2 p = go * h; float g = off(p, away, f);
          if (i > 0) {
            float dh = h - hBefore;
            // A faint veil round the curtain.
            float veil = exp(-g * g / 500.0) * smoothstep(94.0, 112.0, h) * exp(-(h - 98.0) / 42.0) * dh * 0.0021;
            float act = smoothstep(0.30, 0.78, n1(p.x / 170.0 + f * 11.0 + uTime * 0.016)) * (0.55 + 0.45 * n1(uTime * 0.05 + f * 9.0));
            sum += veil * act * vec3(0.16, 1.0, 0.46);
            if (g * before < 0.0) {
              // The ray goes through the sheet here. Seen along the sheet there is more of it, which draws its folds.
              float h0 = hBefore, h1_ = h, g0 = before, at = mix(h0, h1_, before / (before - g));
              for (int n = 0; n < 3; n++) { float gm = off(go * at, away, f); if (gm * g0 > 0.0) { h0 = at; g0 = gm; } else h1_ = at; at = 0.5 * (h0 + h1_); }
              vec2 q = go * at; float x = q.x;
              // How steeply it goes through, measured close by.
              float lean = abs(off(go * (at + 0.4), away, f) - off(go * (at - 0.4), away, f)) / (0.8 * length(vec2(flat_, 1.0)));
              float edge = smoothstep(0.02, 0.22, lean) / sqrt(0.10 + lean * lean);
              // Bundles of rays, and single rays in the nearer curtains; far off they run together.
              float near = smoothstep(420.0, 130.0, length(q)), broad = n1(x * 0.075 + f * 13.0 + uTime * 0.035), ray = 0.42 * broad + 0.36 * n1(x * 0.24 + f * 3.0 + uTime * 0.10) + 0.22 * mix(0.5, n1(x * 0.72 - uTime * 0.17 + f * 19.0), near); ray = smoothstep(0.18, 0.86, ray);
              float foot = 97.0 + 9.0 * n1(x / 22.0 + f * 4.0), up = at - foot;
              float body = smoothstep(-5.0, 9.0, up) * exp(-max(up, 0.0) / (17.0 + 58.0 * ray)) * (0.22 + 1.05 * ray * ray);
              vec3 c = mix(vec3(0.20, 1.0, 0.36), vec3(0.50, 0.24, 0.62), smoothstep(30.0, 130.0, up)); c = mix(c, vec3(0.95, 0.34, 0.52), 0.45 * smoothstep(7.0, -1.0, up) * act);
              float here = smoothstep(0.30, 0.78, n1(x / 170.0 + f * 11.0 + uTime * 0.016)) * (0.55 + 0.45 * n1(uTime * 0.05 + f * 9.0));
              sum += c * body * here * edge * (k == 0 ? 0.135 : k == 1 ? 0.115 : 0.085);
            }
          }
          before = g; hBefore = h;
        }
      }
      // Thick air near the horizon, and nothing at the seams: due east and west, and straight up.
      sum *= smoothstep(0.03, 0.20, y) * smoothstep(0.0, 0.30, -sin(a)) * smoothstep(0.985, 0.90, y);
    }
    gl_FragColor = vec4(sum, 1.0);
  }`;

export class Aurora {
  private image = new THREE.WebGLRenderTarget(WIDE, TALL, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false });
  private m = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: CURTAINS });
  private quad = new FullScreenQuad(this.m);
  /** For every shader that has `skyAt()`. */
  readonly uniforms = { uAurora: { value: this.image.texture }, uAuroraOn: { value: 0 } };
  /** Are they out tonight? */
  on = false;
  private risen = 0; private time = 40; private beat = 0;

  /** `dark` is 0 to 1. Costs nothing while there is nothing to see. */
  update(renderer: THREE.WebGLRenderer, dt: number, dark: number) {
    this.risen = Math.min(1, Math.max(0, this.risen + (this.on ? dt : -dt) / RISE));
    const s = this.risen * this.risen * (3 - 2 * this.risen) * dark; this.uniforms.uAuroraOn.value = s;
    if (!s) { this.beat = 0; return; }
    this.time += dt; if (this.beat++ % 2) return;
    this.m.uniforms.uTime.value = this.time;
    const was = renderer.getRenderTarget(); renderer.setRenderTarget(this.image); this.quad.render(renderer); renderer.setRenderTarget(was);
  }
  dispose() { this.image.dispose(); this.m.dispose(); this.quad.dispose(); }
}
