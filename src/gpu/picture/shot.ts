// The numbers of a frame for the passes of the picture: `Shot` in shot.wgsl. Written once a frame, by whichever of them comes first.
import * as THREE from 'three';
import type { Go } from '../part';

const SIZE = 48;
export class Shots {
  readonly buffer: GPUBuffer; private data = new Float32Array(SIZE); private at = -1; private clock = 0; /** Nothing of the frame before can be used, for the eye jumped or there was none. */ cut = true; private eye = new THREE.Vector3();
  constructor(go: Go) { this.buffer = go.device.createBuffer({ label: 'shot', size: SIZE * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); }
  /** For the frame that is being drawn. */
  now(go: Go): GPUBuffer {
    if (this.at === go.count) return this.buffer; const first = this.at < 0; this.at = go.count; const { f, size: [w, h], out: [ow, oh] } = go, { camera: c, look, focus } = f, m = c.matrixWorld.elements, up = Math.tan((c.fov * Math.PI) / 360), side = up * c.aspect, d = this.data, [sx, sy] = go.jitter?.(go.count) ?? [0, 0];
    this.cut = first || f.cut; const dt = Math.min(0.2, Math.abs(f.time - this.clock)); this.clock = f.time; c.getWorldPosition(this.eye);
    d.set([this.eye.x, this.eye.y, this.eye.z, f.time, m[0] * side, m[1] * side, m[2] * side, side, m[4] * up, m[5] * up, m[6] * up, up, -m[8], -m[9], -m[10], 0]);
    d.set([f.sun.x, f.sun.y, f.sun.z, look.exposure, ...look.sun.map((v) => v * look.power), look.haze, w, h, 1 / w, 1 / h, ow, oh, 1 / ow, 1 / oh, sx, sy, (go.count + 1) % 64, this.cut ? 1 : 0], 16);
    // On a cut the meter is right at once; otherwise it follows within a second or two. Neither the sun nor the moon shines while one takes over from the other: no shadows of them then either.
    d.set([focus.at, focus.blur, f.dark, f.weather.mist, f.bank, this.cut ? 1 : 1 - Math.exp(-dt * 1.3), Math.min(1, look.power / 0.12), 0], 36);
    go.device.queue.writeBuffer(this.buffer, 0, d); return this.buffer;
  }
}
const all = new WeakMap<Go, Shots>();
export function shotsOf(go: Go): Shots { let s = all.get(go); if (!s) all.set(go, s = new Shots(go)); return s; }
