// What still and rippled water mirrors: the scene drawn once more from below its surface, at half size, with trees as pictures only.
// `trace()` in post.ts, which finds only what is on the screen and in full view, stands in for it on Medium and where the water lies at another level.
import { WATER } from './surfaces';
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { Stage } from './stage';

/** What is on this layer is drawn in the mirror. */
export const MIRRORED = 2;
/** Have all of `g` drawn there, but for what only paints light or shade on the ground. */
export const mirrored = (g: THREE.Object3D) => g.traverse((o) => { if (o.layers.mask === 1 && !((o as THREE.Mesh).material instanceof THREE.ShaderMaterial)) o.layers.enable(MIRRORED); });
/** Wider than the view by this much: ripples show what lies a little beside it. */
const WIDER = 1.16;
/** Things are cut off this far below the surface. Less than nothing: the sea bed near shores lies right under it, and would be mirrored as a brown sheet. */
const LOWER = -0.02;

export const inMirror = {
  uStill: { value: null as THREE.Texture | null }, uStillDepth: { value: null as THREE.Texture | null }, uStillView: { value: new THREE.Matrix4() },
  /** The level of the water it is drawn for, how far the eye is above it, what turns its depth into distance, and how much of it counts (0 none). */
  uStillAt: { value: new THREE.Vector4() },
};

/** `stillAt(w, far, r, sigma)`: what lies in direction r from the point w on the water, `far` metres from the eye, and the share of it that is not sky; `sigma` is how strongly the water is roughened by waves too small to see. */
export const STILL = `
  uniform sampler2D uStill, uStillDepth; uniform mat4 uStillView; uniform vec4 uStillAt;
  vec4 stillAt(vec3 w, float far, vec3 r, float sigma) {
    vec4 c = uStillView * vec4(w, 1.0); if (c.w <= 0.0) return vec4(0.0);
    // How far off it is there, or the ripples would shift what stands at the shore as much as what is behind the bay.
    float d = 0.0; vec2 uv = c.xy / c.w * 0.5 + 0.5; for (int i = 0; i < 3; i++) d = max(d, textureLod(uStillDepth, uv + vec2(0.0, (float(i) - 1.0) * (0.004 + sigma * 0.06)), 0.0).r);
    float slope = (uStillAt.y + (${LOWER.toFixed(2)})) / c.w - (1.0 - d) / uStillAt.z, away = d <= 0.0 ? 2000.0 : (uStillAt.y / max(slope, uStillAt.y / 3000.0) / c.w - 1.0) * far;
    away = clamp(away, 0.3, 3000.0);
    // Smeared upright by the small waves, the more the further it stands from the water's edge.
    vec4 sum = vec4(0.0); float all = 0.0, step_ = 0.65 * sigma; vec2 dot_ = 1.0 / vec2(textureSize(uStill, 0));
    for (int i = -2; i <= 2; i++) {
      vec3 q = r; q.y = abs(q.y + float(i) * step_) + 0.0005; vec4 p = uStillView * vec4(w + normalize(q) * away, 1.0); if (p.w <= 0.0) continue; vec2 at = p.xy / p.w * 0.5 + 0.5;
      float smear = step_ * away / p.w * 0.8, k = i == 0 ? 0.38 : abs(i) == 1 ? 0.24 : 0.07;
      all += k; at = clamp(at, 0.002, 0.998);
      // Bent upwards by a ripple, this may point at the near bank, which lies before the water there and cannot be in its mirror image: then it is sky.
      float e = textureLod(uStillDepth, at, 0.0).r, z = uStillAt.y / max((q.y * away / length(q) + w.y - uStillAt.x + uStillAt.y) / p.w - (1.0 - e) / uStillAt.z, 1e-6);
      if (e <= 0.0 || z > c.w * 0.92) sum += textureGrad(uStill, at, vec2(max(dot_.x, smear * 0.15), 0.0), vec2(0.0, max(dot_.y, smear))) * k; // sideways it stays sharp
    }
    return all > 0.0 ? sum / all * uStillAt.w : vec4(0.0);
  }`;

/** Haze between the water and what it mirrors; the light is multiplied by the share that is not sky, so that smaller copies blend rightly with the sky. */
const RESOLVE = (sky: string) => `varying vec2 vUv; uniform sampler2D uImage, uDepth; uniform vec2 uTan; uniform mat3 uToWorld; uniform vec2 uHow; uniform float uHaze; ${sky}
  void main() {
    float d = texture2D(uDepth, vUv).r; if (d <= 0.0) { gl_FragColor = vec4(0.0); return; }
    vec3 ray = uToWorld * vec3((vUv * 2.0 - 1.0) * uTan, -1.0); float len = length(ray), z = uHow.x / max(ray.y - (1.0 - d) / uHow.y, uHow.x / 9000.0), dist = max(z - uHow.x / max(ray.y, 1e-4), 0.0) * len; ray /= len;
    float top = max(ray.y, 0.0) * dist, k = top < 0.5 ? 1.0 : (1.0 - exp(-top / 160.0)) * 160.0 / top;
    vec3 c = mix(min(texture2D(uImage, vUv).rgb, vec3(12.0)), skyAt(normalize(vec3(ray.x, max(ray.y, 0.0) + 0.045, ray.z)), 6.0), 1.0 - exp(-pow(uHaze * dist * k, 1.15)));
    gl_FragColor = vec4(c, 1.0);
  }`;

/** The level of the water at a place, null on land. Ponds are asked for first: the map of waves (`wet`) knows the sea alone and takes lakes for land (worldShore.ts), and asked first it left every pond without a mirror of its own. */
export const levelAt = (ground: { surface: (x: number, z: number) => number; pond: (x: number, z: number) => number | null }, wet: (x: number, z: number) => boolean) => (x: number, z: number): number | null =>
  (ground.surface(x, z) === WATER ? ground.pond(x, z) ?? (wet(x, z) ? 0.02 : null) : null);

/** The level of the nearest water that can be in view, or null. `at` tells the level of the water at a place, null on land. */
export function waterInView(eye: THREE.Vector3, look: THREE.Vector3, half: number, at: (x: number, z: number) => number | null): number | null {
  const way = Math.atan2(look.x, look.z);
  for (let r = 2; r < 2600; r *= 1.22) for (let i = -6; i <= 6; i++) { const a = way + (i / 6) * half, y = at(eye.x + Math.sin(a) * r, eye.z + Math.cos(a) * r); if (y !== null && eye.y > y + 0.15) return y; }
  return null;
}

/** Seconds that another water has to be the nearest before the mirror turns to it, and how fast the mirror comes and goes (shares a second). */
const PATIENCE = 0.6, FADE = 2.5;
/** Which water the mirror is drawn for. It serves one level at a time, and where two waters lie in view the nearest one changes to and fro as one rides past: so it stays with one until another has been nearest for a while, and fades between them. */
export class ChosenWater {
  level: number | null = null; /** How much of the mirror counts, 0 to 1. */ share = 0; private waited = 0;
  /** `near` is the level of the nearest water in view, null without any, `eye` the height of the eye; after a `cut` all changes at once. */
  see(near: number | null, eye: number, dt: number, cut: boolean) {
    const s = Math.max(dt, 1 / 120); // pictures taken with the clock stopped settle too
    if (cut || this.level === null) { if (cut || near !== null) { this.level = near; this.share = cut && near !== null ? 1 : 0; } this.waited = 0; return this; }
    if (eye < this.level + 0.12) { this.level = near; this.share = this.waited = 0; return this; } // gone down below that water: from there it has no view
    this.waited = near === this.level ? 0 : this.waited + s; const stays = this.waited <= PATIENCE; this.share = Math.max(0, Math.min(1, this.share + (stays ? s : -s) * FADE));
    if (!stays && this.share <= 0) { this.level = near; this.waited = 0; } return this;
  }
}

/** Cut a view with reversed depth (1 near, 0 far) at a plane given in the camera's own space: what lies behind it is behind the near plane. Returns the factor that turns depth back into distance. */
export function cutAt(m: THREE.Matrix4, plane: THREE.Vector4, tan: THREE.Vector2): number {
  let most = 0; for (const x of [-1, 1]) for (const y of [-1, 1]) most = Math.max(most, plane.x * x * tan.x + plane.y * y * tan.y - plane.z);
  if (most <= 1e-4) return 0;
  // Depth is 1 - s · height / distance: s is chosen so that nothing in view falls below 0.
  const s = 1 / (most * 1.0001), e = m.elements; e[2] = -s * plane.x; e[6] = -s * plane.y; e[10] = -1 - s * plane.z; e[14] = -s * plane.w; return s;
}

export class WaterMirror {
  /** Called around the drawing, to show trees as pictures at any distance. */
  around: (on: boolean) => void = () => {};
  private raw = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true });
  private seen = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 8 });
  private camera = new THREE.PerspectiveCamera(); private quad: FullScreenQuad; private u; private level = 0;

  constructor(sky: { panorama: THREE.WebGLRenderTarget; aurora: { uniforms: Record<string, THREE.IUniform> } }, lookup: string) {
    this.raw.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType);
    this.u = { ...sky.aurora.uniforms, uSky: { value: sky.panorama.texture }, uImage: { value: this.raw.texture }, uDepth: { value: this.raw.depthTexture }, uTan: { value: new THREE.Vector2() }, uToWorld: { value: new THREE.Matrix3() }, uHow: { value: new THREE.Vector2() }, uHaze: { value: 0 } };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: RESOLVE(lookup), uniforms: this.u, depthTest: false, depthWrite: false, toneMapped: false }));
    this.camera.matrixAutoUpdate = this.camera.matrixWorldAutoUpdate = false; this.camera.layers.set(MIRRORED);
  }

  /** Draw it for this view. `level` is the height of the water, or null where none can be seen, `share` how much of it counts (`ChosenWater`). */
  render(r: THREE.WebGLRenderer, stage: Pick<Stage, 'draw'>, view: THREE.PerspectiveCamera, level: number | null, share: number, haze: number, size: THREE.Vector2) {
    inMirror.uStillAt.value.w = 0; if (!r.capabilities.reversedDepthBuffer || level === null || share <= 0) return; this.level = level;
    const w = Math.max(4, Math.ceil(size.x / 2)), h = Math.max(4, Math.ceil(size.y / 2)), c = this.camera, high = view.position.y - this.level; if (high < 0.1) return;
    if (this.raw.width !== w || this.raw.height !== h) { this.raw.setSize(w, h); this.seen.setSize(w, h); }

    // The eye below the surface, looking up as steeply as it looks down. One axis is turned round, or left and right of every triangle would be swapped.
    const m = c.matrixWorld.copy(view.matrixWorld), e = m.elements; for (const i of [1, 5, 9]) e[i] = -e[i]; e[13] = 2 * this.level - e[13]; e[0] = -e[0]; e[1] = -e[1]; e[2] = -e[2];
    c.matrixWorldInverse.copy(m).invert(); c.position.setFromMatrixPosition(m); c.near = view.near; c.far = view.far; c.fov = view.fov; c.aspect = view.aspect; (c as unknown as { _reversedDepth: boolean })._reversedDepth = true;
    c.projectionMatrix.copy(view.projectionMatrix); c.projectionMatrix.elements[0] /= WIDER; c.projectionMatrix.elements[5] /= WIDER;
    const t = Math.tan((view.fov * Math.PI) / 360) * WIDER, tan = this.u.uTan.value.set(t * view.aspect, t), inv = c.matrixWorldInverse.elements;
    const s = cutAt(c.projectionMatrix, new THREE.Vector4(inv[4], inv[5], inv[6], LOWER - high), tan); if (!s) return;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();

    const shade = r.shadowMap.autoUpdate, auto = r.autoClear;
    r.shadowMap.autoUpdate = false; this.around(true);
    r.setRenderTarget(this.raw); stage.draw(r, c, true);
    this.around(false); r.shadowMap.autoUpdate = shade;
    this.u.uToWorld.value.setFromMatrix4(m); this.u.uHow.value.set(high - LOWER, s); this.u.uHaze.value = haze;
    r.setRenderTarget(this.seen); this.quad.render(r); r.autoClear = auto;
    inMirror.uStill.value = this.seen.texture; inMirror.uStillDepth.value = this.raw.depthTexture; inMirror.uStillView.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); inMirror.uStillAt.value.set(this.level, high - LOWER, s, share);
  }

  dispose() { this.raw.depthTexture?.dispose(); this.raw.dispose(); this.seen.dispose(); (this.quad.material as THREE.Material).dispose(); this.quad.dispose(); inMirror.uStill.value = inMirror.uStillDepth.value = null; inMirror.uStillAt.value.w = 0; }
}
