// Northern lights: three folded curtains north of Helsinki, 100 to 300 km up, drawn into a picture of the northern half of the sky.
// `skyAt()` in sky.ts lays it behind the clouds, so the sky, the sea, the haze and the light on the ground all get it.
// Whether they are out is decided by the game (`Sky.wantAurora`); how visible they are follows from how dark it is.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const WIDE = 1536, TALL = 768;
/** The picture is drawn in upright strips, one a frame, so that no frame takes longer than the next; it moves slowly enough for that. Their edges were measured: due east and west a ray runs along the curtains and costs ten times what it does in the middle. The last also makes the smaller sizes. */
const CUTS = [0, 46, 92, 143, 213, 312, 677, 1085, 1252, 1331, 1394, 1442, 1486, 1529, 1536]; export const STRIPS = CUTS.length - 1;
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
  /** The light where a ray goes through the sheet between two heights, one on each side of it. Seen along the sheet there is more of it, which draws its folds. */
  vec3 sheet(float h0, float g0, float h1_, float g1, vec2 go, float flat_, float away, float f) {
    float at = mix(h0, h1_, g0 / (g0 - g1));
    for (int n = 0; n < 8; n++) { float gm = off(go * at, away, f); if (gm * g0 > 0.0) { h0 = at; g0 = gm; } else h1_ = at; at = 0.5 * (h0 + h1_); }
    vec2 q = go * at; float x = q.x;
    // How steeply it goes through, measured close by.
    float lean = abs(off(go * (at + 0.4), away, f) - off(go * (at - 0.4), away, f)) / (0.8 * length(vec2(flat_, 1.0)));
    float edge = smoothstep(0.02, 0.22, lean) / sqrt(0.10 + lean * lean);
    // Bundles of rays, and single rays in the nearer curtains; far off they run together.
    float near = smoothstep(420.0, 130.0, length(q)), broad = n1(x * 0.075 + f * 13.0 + uTime * 0.035), ray = 0.42 * broad + 0.36 * n1(x * 0.24 + f * 3.0 + uTime * 0.10) + 0.22 * mix(0.5, n1(x * 0.72 - uTime * 0.17 + f * 19.0), near); ray = smoothstep(0.18, 0.86, ray);
    float foot = 97.0 + 9.0 * n1(x / 22.0 + f * 4.0), up = at - foot;
    float body = smoothstep(-5.0, 9.0, up) * exp(-max(up, 0.0) / (17.0 + 58.0 * ray)) * (0.22 + 1.05 * ray * ray);
    float here = smoothstep(0.30, 0.78, n1(x / 170.0 + f * 11.0 + uTime * 0.016)) * (0.55 + 0.45 * n1(uTime * 0.05 + f * 9.0));
    vec3 c = mix(vec3(0.20, 1.0, 0.36), vec3(0.50, 0.24, 0.62), smoothstep(30.0, 130.0, up)); c = mix(c, vec3(0.95, 0.34, 0.52), 0.45 * smoothstep(7.0, -1.0, up) * here);
    return c * body * here * edge * (f < 0.5 ? 0.135 : f < 1.5 ? 0.115 : 0.085);
  }
  void main() {
    float a = (vUv.x - 1.0) * 3.14159265, y = vUv.y * vUv.y; vec3 sum = vec3(0.0);
    if (y > 0.02 && y < 0.995) {
      // x east, y north, both per km of height.
      float flat_ = sqrt(1.0 - y * y) / y; vec2 go = vec2(cos(a), -sin(a)) * flat_;
      const int STEPS = 84; const float LOW = 92.0, HIGH = 330.0, FOLD = 100.0;
      for (int k = 0; k < 3; k++) {
        float f = float(k), away = k == 0 ? 118.0 : k == 1 ? 215.0 : 350.0, before = 0.0, hBefore = LOW, first = 0.0, hFirst = LOW;
        // Only where the curtain can hang, or the steps are wider than its folds and rays break into teeth.
        float from = clamp((away - FOLD) / max(go.y, 1e-3), LOW, HIGH), to = clamp((away + FOLD) / max(go.y, 1e-3), LOW, HIGH); if (to - from < 0.01) continue;
        for (int i = 0; i <= STEPS; i++) {
          float s = float(i) / float(STEPS), h = from + (to - from) * s * (0.45 + 0.55 * s); vec2 p = go * h; float g = off(p, away, f);
          if (i > 0) {
            float dh = h - hBefore;
            // A faint veil round the curtain.
            float veil = exp(-g * g / 500.0) * smoothstep(94.0, 112.0, h) * exp(-(h - 98.0) / 42.0) * dh * 0.0021;
            float act = smoothstep(0.30, 0.78, n1(p.x / 170.0 + f * 11.0 + uTime * 0.016)) * (0.55 + 0.45 * n1(uTime * 0.05 + f * 9.0));
            sum += veil * act * vec3(0.16, 1.0, 0.46);
            if (g * before < 0.0) sum += sheet(hBefore, before, h, g, go, flat_, away, f);
            else if (i > 1 && first * before > 0.0 && abs(before) < abs(first) && abs(before) <= abs(g)) {
              // It came close and turned away: seen along a fold it may have gone in and out between two looks. Left out, such places came and went from row to row, and the rays had teeth.
              float a0 = hFirst, a1 = h, way = sign(before);
              for (int n = 0; n < 9; n++) { float p0 = mix(a0, a1, 0.38), p1 = mix(a0, a1, 0.62); if (off(go * p0, away, f) * way < off(go * p1, away, f) * way) a1 = p1; else a0 = p0; }
              float turn = 0.5 * (a0 + a1), low = off(go * turn, away, f);
              if (low * way < 0.0) sum += sheet(hFirst, first, turn, low, go, flat_, away, f) + sheet(turn, low, h, g, go, flat_, away, f);
            }
          }
          first = before; hFirst = hBefore; before = g; hBefore = h;
        }
      }
      // Thick air near the horizon, and nothing at the seams: due east and west, and straight up.
      sum *= smoothstep(0.03, 0.20, y) * smoothstep(0.0, 0.30, -sin(a)) * smoothstep(0.985, 0.90, y);
    }
    gl_FragColor = vec4(sum, 1.0);
  }`;

export class Aurora {
  private images = [0, 1].map(() => new THREE.WebGLRenderTarget(WIDE, TALL, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false }));
  private m = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: CURTAINS });
  private quad = new FullScreenQuad(this.m);
  /** For every shader that has `skyAt()`. */
  readonly uniforms = { uAurora: { value: this.images[0].texture }, uAuroraOn: { value: 0 } };
  /** Are they out tonight? */
  on = false;
  private risen = 0; private time = 40; private strip = 0; private shown = false;

  /** `dark` is 0 to 1. Costs nothing while there is nothing to see. Without a renderer they rise and fade as ever, painted by somebody else. */
  update(renderer: THREE.WebGLRenderer | null, dt: number, dark: number) {
    this.risen = Math.min(1, Math.max(0, this.risen + (this.on ? dt : -dt) / RISE));
    if (!this.shown && this.on) this.risen = Math.min(this.risen, 0.02); // the first whole picture takes a few frames; until then nothing is seen, and it must not jump in afterwards
    const s = this.risen * this.risen * (3 - 2 * this.risen) * dark; this.uniforms.uAuroraOn.value = this.shown ? s : 0;
    if (!s) { this.strip = 0; this.shown = false; return; }
    if (!renderer) { this.shown = true; return; }
    this.time += dt; if (!this.strip) this.m.uniforms.uTime.value = this.time; // one moment for the whole picture
    const [, next] = this.images, was = renderer.getRenderTarget(), auto = renderer.autoClear, k = this.strip++, last = this.strip === STRIPS;
    next.scissorTest = true; next.scissor.set(CUTS[k], 0, CUTS[k + 1] - CUTS[k], TALL); next.texture.generateMipmaps = true; renderer.initRenderTarget(next); next.texture.generateMipmaps = last; // room for the smaller sizes is made once, they are filled when all is drawn
    renderer.autoClear = false; renderer.setRenderTarget(next); this.quad.render(renderer); renderer.setRenderTarget(was); renderer.autoClear = auto;
    if (last) { this.images.reverse(); this.uniforms.uAurora.value = next.texture; this.strip = 0; this.shown = true; }
  }
  dispose() { this.images.forEach((t) => t.dispose()); this.m.dispose(); this.quad.dispose(); }
}
