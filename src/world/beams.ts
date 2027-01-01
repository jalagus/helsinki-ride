// The light that cars throw on the road ahead of them at night. No real lights: a patch laid over the ground in front of each car
// adds what two dipped headlamps would, and follows slopes, kerbs and bridges.
import { named } from '../draw/kinds';
import * as THREE from 'three';
import type { Terrain } from './terrain';

const WIDE = 5, LONG = 8, NEAR = 1.6, FAR = 27; // points across and along; metres from the middle of the car
export const POINTS = WIDE * LONG;

/** Two lamps side by side: the middle between them, the way they look, metres back to the red ones (0: none are near), and how bright they are, 0 to 1. */
export interface Lamp { x: number; y: number; z: number; to: [number, number, number]; back: number; power: number }

export class Beams {
  /** What the patches stand for: the renderer on WebGPU makes lamps of the nearest. */ private lamps: Lamp[] = [];
  readonly mesh: THREE.Mesh;
  private at: THREE.BufferAttribute;
  private power: THREE.BufferAttribute;
  private n = 0;
  /** Soft light round the lamps themselves. */
  readonly halos: THREE.Mesh;
  private spots: THREE.InstancedBufferAttribute;
  private tints: THREE.InstancedBufferAttribute;
  private count = 0;

  constructor(most: number) {
    const g = new THREE.BufferGeometry(), uv = new Float32Array(most * POINTS * 2), index: number[] = [];
    for (let c = 0; c < most; c++) for (let j = 0; j < LONG; j++) for (let i = 0; i < WIDE; i++) {
      const k = c * POINTS + j * WIDE + i; uv[k * 2] = (i / (WIDE - 1)) * 2 - 1; uv[k * 2 + 1] = j / (LONG - 1);
      if (i && j) index.push(k, k - 1, k - WIDE, k - 1, k - WIDE - 1, k - WIDE);
    }
    this.at = new THREE.BufferAttribute(new Float32Array(most * POINTS * 3), 3).setUsage(THREE.DynamicDrawUsage); this.power = new THREE.BufferAttribute(new Float32Array(most * POINTS), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.at); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aPower', this.power); g.setIndex(index);
    this.mesh = new THREE.Mesh(g, named(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'attribute float aPower; varying vec3 vP; void main() { vP = vec3(uv, aPower); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      // Two lobes that widen with distance, brightest a few metres ahead, with the soft edge of a dipped beam.
      fragmentShader: `varying vec3 vP; void main() { 
        float d = ${NEAR.toFixed(1)} + vP.y * ${(FAR - NEAR).toFixed(1)} - 2.1, x = vP.x * (1.3 + 3.4 * vP.y), w = 0.55 + 0.13 * d;
        float l = (x - 0.62) / w, r = (x + 0.62) / w, lobes = exp(-l * l) + exp(-r * r), along = smoothstep(0.0, 1.6, d) / (1.0 + pow(d / 7.5, 2.0)) * (1.0 - smoothstep(0.55, 1.0, vP.y)), side = 1.0 - smoothstep(0.6, 1.0, abs(vP.x));
        gl_FragColor = vec4(vec3(1.0, 0.93, 0.80) * 0.085 * lobes * along * side * vP.z, 0.0); }` }), 'cone'));
    g.userData.lamps = this.lamps; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = -1;
    const h = new THREE.InstancedBufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); h.setIndex([0, 1, 2, 0, 2, 3]);
    this.spots = new THREE.InstancedBufferAttribute(new Float32Array(most * 16), 4).setUsage(THREE.DynamicDrawUsage); this.tints = new THREE.InstancedBufferAttribute(new Float32Array(most * 12), 3).setUsage(THREE.DynamicDrawUsage); h.setAttribute('aSpot', this.spots); h.setAttribute('aTint', this.tints);
    this.halos = new THREE.Mesh(h, named(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      // Drawn a little nearer than the lamp, so that the car's own nose does not cut it.
      vertexShader: 'attribute vec4 aSpot; attribute vec3 aTint; varying vec2 vP; varying vec3 vTint; void main() { vP = position.xy; vTint = aTint; vec4 m = viewMatrix * vec4(aSpot.xyz, 1.0); m.xyz -= normalize(m.xyz) * min(0.6, -0.3 * m.z); m.xy += position.xy * aSpot.w; gl_Position = projectionMatrix * m; }',
      fragmentShader: `varying vec2 vP; varying vec3 vTint; void main() { float r = length(vP), f = max(1.0 - r, 0.0); gl_FragColor = vec4(vTint * f * f * (0.10 + 0.9 * exp(-22.0 * r * r)), 0.0); }` }), 'halo'));
    this.halos.frustumCulled = false; this.halos.visible = false;
  }
  begin() { this.n = this.count = this.lamps.length = 0; }
  /** A halo at a lamp; `size` in metres, `glow` how bright. */
  halo(x: number, y: number, z: number, size: number, red: boolean, glow: number) {
    this.spots.setXYZW(this.count, x, y, z, size); this.tints.setXYZ(this.count++, glow, glow * (red ? 0.07 : 0.92), glow * (red ? 0.03 : 0.76));
  }
  put(x: number, z: number, heading: number, y: number, power: number, t: Pick<Terrain, 'ride'>, back = 0) {
    const s = Math.sin(heading), c = Math.cos(heading), p = this.at.array as Float32Array, w = this.power.array as Float32Array;
    for (let j = 0; j < LONG; j++) { const v = j / (LONG - 1), d = NEAR + v * (FAR - NEAR), half = 1.3 + 3.4 * v; for (let i = 0; i < WIDE; i++) {
      const u = ((i / (WIDE - 1)) * 2 - 1) * half, k = this.n * POINTS + j * WIDE + i, px = x + s * d + c * u, pz = z + c * d - s * u; p[k * 3] = px; p[k * 3 + 1] = t.ride(px, pz, y) + 0.04; p[k * 3 + 2] = pz; w[k] = power;
    } }
    // The lamps lean with the car, by the road from under its middle to a few metres ahead.
    const mid = (WIDE - 1) / 2, rise = (p[(this.n * POINTS + WIDE + mid) * 3 + 1] - 0.04 - y) / (NEAR + (FAR - NEAR) / (LONG - 1)), l = Math.hypot(1, rise); this.lamps.push({ x: x + s * 2.1, y: y + 2.1 * rise + 0.66, z: z + c * 2.1, to: [s / l, rise / l, c / l], back, power }); this.n++;
  }
  end() { (this.halos.geometry as THREE.InstancedBufferGeometry).instanceCount = this.count; this.halos.visible = this.count > 0; this.spots.needsUpdate = this.tints.needsUpdate = true; this.mesh.visible = this.n > 0; if (!this.n) return; this.mesh.geometry.setDrawRange(0, this.n * (WIDE - 1) * (LONG - 1) * 6); this.at.needsUpdate = this.power.needsUpdate = true; }
}
