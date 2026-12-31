// Footprints and tyre tracks in the sand around the viewer: a map of dents seen from above, pressed in as people
// pass and slowly smoothed by the wind. The map wraps round, so it moves along with the viewer without being redrawn.
import * as THREE from 'three';
import type { Press } from '../draw/frame';
import { SOLID } from './surfaces';
import type { Terrain } from './terrain';

const SAND = 10, STRIPES = 16;
/** Metres the map covers, its points across, and the most to press in at a time. */
export const SPAN = 32, PIXELS = 4096, MOST = 256;
/** Seconds until a track has lost two thirds of its depth. */
const LASTS = 110;
const FOOT = 0, WHEEL = 1, CLEAR = 2;

/** Needs `vW`. Changes the normal, light and colour of loose ground at `w`, seen from `away` metres. */
export const TRACKS_GLSL = `
  uniform sampler2D uTracks; uniform vec2 uTracksAt;
  float dentAt(vec2 w) { return texture2D(uTracks, w / ${SPAN.toFixed(1)}).r; }
  /** Slope across x and z, how far the sun gets, and how freshly pressed; all 0 where nobody went. */
  vec4 tracks(vec2 w, vec3 sun, float away, out float dent) {
    dent = 0.0; vec2 off = abs(w - uTracksAt); float seen = (1.0 - smoothstep(11.0, 15.0, away)) * step(max(off.x, off.y), ${(SPAN / 2 - 1).toFixed(1)}); if (seen <= 0.0) return vec4(0.0);
    vec2 here = texture2D(uTracks, w / ${SPAN.toFixed(1)}).rg; if (here.g < 0.004) return vec4(0.0);
    float d = max(0.008, away * 0.0016), block = 0.0; dent = here.r * seen;
    vec2 slope = vec2(dentAt(w + vec2(d, 0.0)) - dentAt(w - vec2(d, 0.0)), dentAt(w + vec2(0.0, d)) - dentAt(w - vec2(0.0, d))) / (2.0 * d);
    if (sun.z > 0.02) for (int i = 1; i <= 5; i++) { float t = float(i) * 0.012; block = max(block, (dentAt(w + normalize(sun.xy) * t) - here.r - t * sun.z / max(length(sun.xy), 0.05)) * 160.0); }
    return vec4(slope * seen, clamp(block, 0.0, 1.0) * seen, min(here.g, 1.0) * seen);
  }`;

export class Tracks {
  readonly uniforms = { uTracks: { value: null as THREE.Texture | null }, uTracksAt: { value: new THREE.Vector2(1e6, 1e6) } };
  private map = new THREE.WebGLRenderTarget(PIXELS, PIXELS, { format: THREE.RGFormat, type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  private at = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private how = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private shape = new THREE.InstancedBufferGeometry();
  private scene = new THREE.Scene(); private camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  private wind = new THREE.Scene(); private fade: THREE.ShaderMaterial;
  private count = 0; private stripe = 0; private since = new Float32Array(STRIPES); private clock = 0;
  private wheels = new Map<unknown, { x: number; z: number }>();
  private blank = true;

  constructor(private terrain: Pick<Terrain, 'surface'>) {
    this.uniforms.uTracks.value = this.map.texture;
    const g = this.shape; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aAt', this.at); g.setAttribute('aHow', this.how);
    this.at.setUsage(THREE.DynamicDrawUsage); this.how.setUsage(THREE.DynamicDrawUsage);
    // aAt: place and forward direction; aHow: half length, half width, kind, and depth in metres (negative for a left foot).
    const press = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aAt, aHow; varying vec2 vQ; flat varying vec4 vHow;
        void main() { vQ = position.xy * aHow.yx; vHow = aHow; vec2 f = aAt.zw, w = aAt.xy + f * vQ.y + vec2(f.y, -f.x) * vQ.x; gl_Position = vec4(w / ${SPAN.toFixed(1)} * 2.0 - 1.0, 0.0, 1.0); }`,
      fragmentShader: `varying vec2 vQ; flat varying vec4 vHow;
        float rod(vec2 p, vec2 a, vec2 b, float ra, float rb) { vec2 v = b - a; float t = clamp(dot(p - a, v) / dot(v, v), 0.0, 1.0); return length(p - a - v * t) - mix(ra, rb, t); }
        void main() {
          int kind = int(vHow.z + 0.5); if (kind == ${CLEAR}) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
          float deep = abs(vHow.w), d, h;
          if (kind == ${FOOT}) {
            // Heel, waist and ball of a shoe; the heel and the toes go deepest and push up a rim.
            vec2 q = vec2(vQ.x * sign(vHow.w), vQ.y); d = min(rod(q, vec2(0.0, -0.095), vec2(0.004, -0.02), 0.033, 0.028), rod(q, vec2(0.004, -0.02), vec2(-0.002, 0.075), 0.030, 0.045)); d = min(d, rod(q, vec2(-0.004, 0.07), vec2(-0.012, 0.105), 0.043, 0.030));
            float tread = 0.16 * smoothstep(0.2, 0.8, abs(fract(q.y / 0.026) - 0.5) * 2.0) * smoothstep(-0.004, -0.014, d);
            h = -deep * smoothstep(0.013, -0.024, d) * (0.72 + 0.28 * smoothstep(0.02, 0.10, abs(q.y)) - tread) + deep * 0.30 * exp(-(d - 0.024) * (d - 0.024) / 0.000225) * (1.0 + 0.8 * smoothstep(0.0, 0.1, -q.y));
          } else { d = abs(vQ.x) - 0.026; h = -deep * smoothstep(0.012, -0.018, d) * (0.88 + 0.12 * cos(vQ.x * 420.0)) + deep * 0.42 * exp(-(d - 0.024) * (d - 0.024) / 0.000256); }
          gl_FragColor = vec4(h, 1.0, 0.0, smoothstep(0.065, 0.030, d));
        }`,
    });
    const mesh = new THREE.Mesh(g, press); mesh.frustumCulled = false; this.scene.add(mesh);
    this.fade = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uFrom: { value: 0 }, uLess: { value: 0 } },
      vertexShader: `uniform float uFrom; void main() { gl_Position = vec4(position.x, (uFrom + (position.y * 0.5 + 0.5) / ${STRIPES.toFixed(1)}) * 2.0 - 1.0, 0.0, 1.0); }`, fragmentShader: 'uniform float uLess; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, uLess); }' });
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.fade); sheet.frustumCulled = false; this.wind.add(sheet);
  }

  /** The map repeats, so what lies across its edge is pressed in on the other side too. */
  private put(x: number, z: number, dx: number, dz: number, long: number, wide: number, kind: number, deep: number) {
    const u = x - Math.floor(x / SPAN) * SPAN, v = z - Math.floor(z / SPAN) * SPAN, r = Math.hypot(long, wide);
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
      const a = u + i * SPAN, b = v + j * SPAN; if (a < -r || b < -r || a > SPAN + r || b > SPAN + r || this.count >= MOST) continue;
      this.at.setXYZW(this.count, a, b, dx, dz); this.how.setXYZW(this.count++, long, wide, kind, deep);
    }
  }
  private takes(x: number, z: number) { const c = this.uniforms.uTracksAt.value; return Math.max(Math.abs(x - c.x), Math.abs(z - c.y)) < SPAN / 2 - 1 && (this.terrain.surface(x, z) & ~SOLID) === SAND; }

  /** A shoe comes down; side is 1 for the left one. Runners dig deeper. */
  foot(x: number, z: number, heading: number, side: number, speed = 1.3) {
    if (!this.takes(x, z)) return;
    const a = heading + side * 0.12; this.put(x, z, Math.sin(a), Math.cos(a), 0.22, 0.13, FOOT, side * -Math.min(0.034, 0.020 + speed * 0.0028));
  }
  /** A wheel has rolled to a place; `who` tells one wheel from another. */
  wheel(who: unknown, x: number, z: number) {
    const was = this.wheels.get(who), dx = was ? x - was.x : 0, dz = was ? z - was.z : 0, d = Math.hypot(dx, dz);
    if (was && d < 0.05) return;
    this.wheels.set(who, { x, z });
    if (was && d < 1.2 && this.takes(x, z)) this.put(x - dx / 2, z - dz / 2, dx / d, dz / d, d / 2 + 0.004, 0.105, WHEEL, 0.026);
  }

  /** What is to be done to the map this time. Good until the next call. */
  update(dt: number, eye: { x: number; z: number }): Press {
    this.clock += dt;
    const c = this.uniforms.uTracksAt.value, x = Math.round(eye.x), z = Math.round(eye.z); let fresh = false;
    if (Math.max(Math.abs(x - c.x), Math.abs(z - c.y)) > SPAN / 2) {
      fresh = true; c.set(x, z); this.count = 0; this.blank = true; this.wheels.clear();
    } else if (!this.blank && (x !== c.x || z !== c.y)) {
      // What comes into the map on one side still holds what left it on the other.
      const kept = this.count, at = this.at.array.slice(0, kept * 4), how = this.how.array.slice(0, kept * 4); this.count = 0;
      const mx = x - c.x, mz = z - c.y;
      if (mx) this.put(c.x + mx / 2 + Math.sign(mx) * SPAN / 2, z, 0, 1, SPAN / 2, Math.abs(mx) / 2, CLEAR, 0);
      if (mz) this.put(x, c.y + mz / 2 + Math.sign(mz) * SPAN / 2, 1, 0, SPAN / 2, Math.abs(mz) / 2, CLEAR, 0);
      const room = Math.min(kept, MOST - this.count); (this.at.array as Float32Array).set(at.subarray(0, room * 4), this.count * 4); (this.how.array as Float32Array).set(how.subarray(0, room * 4), this.count * 4); this.count += room; c.set(x, z);
    } else c.set(x, z);
    const { count } = this; if (count) this.blank = false; this.count = 0; let wind: Press['wind'] = null;
    if (!this.blank && dt > 0) {
      // Wind and trickling grains: a strip of the map at a time.
      const i = (this.stripe = (this.stripe + 1) % STRIPES), gone = this.clock - this.since[i]; this.since[i] = this.clock;
      wind = { from: i / STRIPES, less: 1 - Math.exp(-Math.min(gone, 5) / LASTS) };
    }
    return { mid: c, fresh, at: this.at.array as Float32Array, how: this.how.array as Float32Array, count, wind };
  }

  /** Do it with WebGL. */
  draw({ fresh, count, wind }: Press, r: THREE.WebGLRenderer) {
    const before = r.getRenderTarget(), auto = r.autoClear; r.autoClear = false;
    if (fresh) { const colour = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(); r.setRenderTarget(this.map); r.setClearColor(0, 0); r.clear(true, false, false); r.setClearColor(colour, alpha); }
    if (count) { this.shape.instanceCount = count; this.at.needsUpdate = this.how.needsUpdate = true; r.setRenderTarget(this.map); r.render(this.scene, this.camera); }
    if (wind) { this.fade.uniforms.uFrom.value = wind.from; this.fade.uniforms.uLess.value = wind.less; r.setRenderTarget(this.map); r.render(this.wind, this.camera); }
    r.setRenderTarget(before); r.autoClear = auto;
  }
}
