// The blending of frames, see steady.wgsl. What has moved since the frame before is worked out here, in the full numbers of the page and from the eye as it is now.
import * as THREE from 'three';
import type { Roller } from '../../draw/frame';
import type { Go, Part } from '../part';
import { FORM, over } from './over';
import { shotsOf } from './shot';

/** How many cars and tram parts are followed, nearest first. */
const ROLLERS = 12;
const SIZE = 72 + ROLLERS * 16, NOBODY = new THREE.Object3D(); NOBODY.position.y = -1e4; NOBODY.updateMatrixWorld();

const halton = (i: number, b: number) => { let v = 0, k = 1; for (; i > 0; i = Math.floor(i / b)) { k /= b; v += k * (i % b); } return v - 0.5; };
/** Where inside each point frame n looks: the smaller the frames against the screen, the more places. In points to the right and down. */
export const shift = (n: number, places: number): [number, number] => { const f = (n + 1) % 64; return [-halton(f % places + 1, 2), halton(f % places + 1, 3)]; };

/** The picture as it was last blended, for the passes after it. */
const pictures = new WeakMap<Go, () => GPUTexture>();
export const steadied = (go: Go) => pictures.get(go)?.();

export function steady(go: Go): Part {
  const { device } = go, pass = over(go, 'steady', FORM), carry = over(go, 'carry', FORM), usage = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, buffer = device.createBuffer({ label: 'steady', size: SIZE * 4, usage }), sizes = device.createBuffer({ label: 'carry', size: 16, usage }), data = new Float32Array(SIZE);
  let past: GPUTexture[] = [], gone: GPUTexture[] = [], rolled: Roller[] = [], busy = 1, first = true; const was = new THREE.Matrix4(), bikeWas = new THREE.Matrix4(), eyeWas = new THREE.Vector3(), eye = new THREE.Vector3(), m = new THREE.Matrix4();
  const make = (w: number, h: number) => device.createTexture({ label: 'blended', size: [w, h], format: FORM, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  go.blends = true; go.jitter = (n) => shift(n, go.out[0] > go.size[0] * 1.2 ? 32 : 16); pictures.set(go, () => past[1]);

  /** Find each car and tram part in the frame before: the one nearest to where it is now, of the same size. */
  const roll = (rollers: readonly Roller[]) => {
    const away = (r: Roller) => Math.hypot(r.x - eye.x, r.z - eye.z), near = rollers.filter((r) => away(r) < 140).sort((a, b) => away(a) - away(b)).slice(0, ROLLERS); let n = 0;
    for (const r of near) {
      let last: Roller | null = null, best = 2; for (const q of rolled) { const d = Math.hypot(q.x - r.x, q.z - r.z); if (d < best && q.half[0] === r.half[0]) { best = d; last = q; } } if (!last) continue;
      // The road below, and what it mirrors, stays behind.
      data.set([r.x - eye.x, r.z - eye.z, Math.sin(r.heading), Math.cos(r.heading), r.half[1] + 0.12, r.half[0] + 0.1, r.y + 0.12 - eye.y, r.tall, last.x - eye.x, last.z - eye.z, Math.sin(last.heading), Math.cos(last.heading), last.y - r.y, 0, 0, 0], 72 + 16 * n++);
    }
    rolled = near.map((r) => ({ ...r })); return n;
  };
  return {
    name: 'steady', stage: 'blend', ready: Promise.all([pass.ready, carry.ready]),
    run(g) {
      const { f, out: [w, h] } = g, shots = shotsOf(go), shot = shots.now(g), c = f.camera, bike = f.bike ?? NOBODY;
      for (const t of gone) t.destroy(); gone = []; // their last frame is on its way by now
      if (past[0]?.width !== w || past[0].height !== h) { const old = past; past = [make(w, h), make(w, h)]; if (old[1]) { device.queue.writeBuffer(sizes, 0, new Float32Array([1 / w, 1 / h, 0, 0])); carry.run(g, 'carry', g.view(past[1]), [g.view(old[1]), g.smooth, sizes]); gone = old; } }
      c.getWorldPosition(eye); bike.updateWorldMatrix(true, false); const cut = shots.cut || first; if (first) { bikeWas.copy(bike.matrixWorld); eyeWas.copy(eye); }
      const here = new THREE.Matrix4().makeTranslation(eye), back = new THREE.Matrix4().makeTranslation(-eye.x, -eye.y, -eye.z), inBike = bike.matrixWorld.clone().invert();
      data.set(m.multiplyMatrices(was, here).elements, 0); data.set(m.multiplyMatrices(inBike, here).elements, 16); data.set(m.copy(bikeWas).invert().multiply(here).elements, 32); data.set(m.multiplyMatrices(back, bikeWas).multiply(inBike).multiply(here).elements, 48);
      // The legs come to rest a moment after the wheels.
      const e = bike.matrixWorld.elements, o = bikeWas.elements; let step = 0; for (let i = 0; i < 16; i++) step = Math.max(step, Math.abs(e[i] - o[i])); busy = step > 2e-5 ? 1 : busy < 0.02 ? 0 : busy * 0.94;
      data.set([eyeWas.x - eye.x, eyeWas.y - eye.y, eyeWas.z - eye.z, busy, cut ? 0 : 5, roll(f.rollers), 0, 0], 64); device.queue.writeBuffer(buffer, 0, data);
      pass.run(g, 'steady', g.view(past[0]), [shot, buffer, g.view('hazed'), g.view(past[1]), g.view('hazedWas'), g.view('motion'), g.smooth]); past.reverse();
      was.multiplyMatrices(c.projectionMatrix, m.copy(c.matrixWorld).invert()); bikeWas.copy(bike.matrixWorld); eyeWas.copy(eye); first = false;
    },
    dispose() { for (const t of [...past, ...gone]) t.destroy(); buffer.destroy(); sizes.destroy(); },
  };
}
