// The world seen from below the water, for whatever mirrors in it: the same view with its eye as far below the surface as it is above. src/world/waterMirror.ts does so for WebGL; the picture is not turned over here, so left and right of every triangle change places.
import * as THREE from 'three';
import type { Frame } from '../draw/frame';
import type { Sight } from './rings';

/** How much more it shows than the view itself, for ripples mirror what lies a little beside it; and how far below the surface things are cut off, metres. */
const WIDER = 1.16, LOWER = -0.02; // less than nothing, as in src/world/waterMirror.ts: the bed near the shore lies right under the water

export class Mirrored implements Sight {
  readonly sides = new Float64Array(24); readonly box = new THREE.Frustum(); on = false; private level = 0; private eye = new THREE.Vector3(); private a = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const; private n = new THREE.Vector3();
  /** Is there water to see, and what of the world does it mirror? */
  place(f: Frame) {
    const { camera: c, waterLevel } = f, { eye, sides, box, n, a: [x, y, z] } = this; c.getWorldPosition(eye); this.on = waterLevel !== null && eye.y - waterLevel >= 0.1; if (!this.on) return; const level = this.level = waterLevel!, up = Math.tan((c.fov * Math.PI) / 360) * WIDER, side = up * c.aspect;
    c.matrixWorld.extractBasis(x, y, z); z.negate(); for (const v of [x, y, z]) v.y = -v.y; const low = 2 * level - eye.y; let k = 0;
    const put = (d: number) => { sides.set([n.x, n.y, n.z, d], k * 4); box.planes[k].normal.copy(n); box.planes[k++].constant = d; };
    for (const [v, s] of [[x, side], [x, -side], [y, up], [y, -up]] as const) { n.copy(z).multiplyScalar(Math.abs(s)).addScaledVector(v, -Math.sign(s)).normalize(); put(-(n.x * eye.x + n.y * low + n.z * eye.z)); }
    // Nothing below the surface, and nothing beyond where the view itself ends.
    n.set(0, 1, 0); put(LOWER - level); n.copy(z).negate(); put(z.x * eye.x + z.y * low + z.z * eye.z + c.far);
  }
  /** Turn the numbers of the picture's `Frame` (lib/world.wgsl) into those of this view, `w` × `h` points large. */
  frame(d: Float32Array, w: number, h: number) {
    const [sx, sy] = [d[92], d[93]], { sides } = this; for (let c = 0; c < 4; c++) { const o = c * 4, back = c === 1 ? -1 : 1, deep = d[o + 3]; d[o] = ((d[o] - sx * deep) / WIDER) * back; d[o + 1] = ((d[o + 1] - sy * deep) / WIDER) * back; d[o + 2] *= back; d[o + 3] = deep * back; }
    const high = d[17] - this.level; d[17] = this.level - high; for (const o of [40, 44]) { d[o] *= WIDER; d[o + 1] *= -WIDER; d[o + 2] *= WIDER; } d[49] = -d[49];
    // Trees as pictures at any distance.
    d[35] = 0.5; d[36] = 0; for (let k = 0; k < 4; k++) d.set([sides[k * 4], sides[k * 4 + 1], sides[k * 4 + 2], 0], 52 + k * 4);
    d.set([w, h, 1 / w, 1 / h, 0, 0, 1], 88); // the picture before is another view's
    d.set([0, -2 * high, 0, this.level - LOWER], 96);
  }
}
