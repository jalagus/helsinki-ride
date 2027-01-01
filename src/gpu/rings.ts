// Where the three rings of the sun's shadow lie, as `RingShadow` in src/world/sunShadow.ts places them for WebGL: the near one is drawn every frame, the others less often, a little wider than the view needs.
import * as THREE from 'three';
import type { Frame } from '../draw/frame';

export const RINGS = 3;
/** Points across a ring's map, and how far from the eye there is shade. */
const FINE: Record<Frame['quality'], readonly [pixels: number, reach: number]> = { low: [1024, 160], medium: [2048, 260], high: [3072, 420], ultra: [4096, 420] };
/** How soft the edges of each ring are, metres; its share of the bias; how much wider than the view it is drawn, and every how many frames. */
const SOFT = [0.022, 0.060, 0.22], BIAS = [0.18, 0.45, 1], SPARE = [1, 1.10, 1.14], EVERY = [1, 2, 4], FADE = 0.12, BLUR = 0.0085, DEEP = 0.00012;

/** What a view sees: planes looking inwards (four numbers each, in the world's metres), and the same for whoever asks with a box. */
export interface Sight { sides: Float64Array; box: THREE.Frustum }
export interface Ring extends Sight {
  /** Drawn anew in this frame. */ now: boolean; /** From the world to the light: x across, y up, z towards the sun. */ turn: THREE.Matrix4; /** Its middle in those, half its width, and the lowest and highest z it holds. */ mid: THREE.Vector3; r: number; low: number; high: number;
  /** Metres ahead of the eye: begins, ends, begins to fade. */ ends: [number, number, number];
}

export class Rings {
  readonly all: Ring[] = Array.from({ length: RINGS }, () => ({ now: false, turn: new THREE.Matrix4(), mid: new THREE.Vector3(1e9, 0, 0), r: 0, low: 0, high: 1, ends: [0, 0, 0], sides: new Float64Array(24), box: new THREE.Frustum() }));
  /** Where the first two rings end, metres: tools/alike.mjs moves them. */ readonly near = [14, 70];
  pixels = 0; private turns = 0; private eye = new THREE.Vector3();
  /** For the shaders: `Rings` in lib/sun.wgsl. */ readonly numbers = new Float32Array(RINGS * 24 + 4);

  /** Before each frame. */
  place(f: Frame) {
    const [pixels, reach] = FINE[f.quality], view = f.camera, anew = pixels !== this.pixels || f.cut, t = this.turns++, far = Math.min(reach, view.far); this.pixels = pixels; view.getWorldPosition(this.eye);
    const turn = new THREE.Matrix4().lookAt(f.sun, new THREE.Vector3(), Math.abs(f.sun.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0)), back = turn.clone().transpose(), seen = back.clone().multiply(view.matrixWorld), ty = Math.tan((view.fov * Math.PI) / 360) / view.zoom, tx = ty * view.aspect;
    const corners = (d: number) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => new THREE.Vector3(x * tx * d, y * ty * d, -d).applyMatrix4(seen)), high = Math.max(...[...corners(view.near), ...corners(far)].map((c) => c.z)) + far;
    this.all.forEach((q, i) => {
      const start = i ? this.all[i - 1].ends[2] : view.near, end = i < RINGS - 1 ? Math.min(this.near[i], far) : far, from = i ? Math.min(this.near[i - 1], far) : view.near, all = [...corners(start), ...corners(end)], mid = all.reduce((a, c) => a.add(c), new THREE.Vector3()).divideScalar(8), need = Math.max(...all.map((c) => c.distanceTo(mid)));
      const r = Math.ceil(((need * SPARE[i]) / (1 - 1 / pixels)) * 16) / 16, point = (2 * r) / pixels, was = q.mid.clone().applyMatrix4(q.turn).applyMatrix4(back); q.ends = [i ? start : -1e10, end, end - FADE * (end - from)];
      // Still wide enough for where we look now?
      const late = anew || q.r !== r || Math.hypot(was.x - mid.x, was.y - mid.y) > r - need - 2 * point; q.now = late || t % EVERY[i] === (i === 2 ? 1 : 0); if (!q.now) return;
      q.low = mid.z - r - 0.5; q.high = high; q.r = r; q.turn.copy(turn);
      // Whole points only, or edges would crawl as the eye moves.
      q.mid.set(Math.round(mid.x / point) * point, Math.round(mid.y / point) * point, mid.z); const e = turn.elements;
      for (let k = 0; k < 6; k++) { const a = k >> 1, s = k & 1 ? -1 : 1, n = [e[a * 4], e[a * 4 + 1], e[a * 4 + 2]].map((v) => v * s), w = a === 0 ? r - s * q.mid.x : a === 1 ? r - s * q.mid.y : s > 0 ? -q.low : q.high; q.sides.set([...n, w], k * 4); q.box.planes[k].normal.fromArray(n); q.box.planes[k].constant = w; }
    });
    const { numbers: d } = this; this.all.forEach((q, i) => {
      const o = i * 24, a = 0.5 / q.r, deep = 1 / (q.high - q.low), m = this.rows(q), soft = Math.min(8 / pixels, Math.max(1 / pixels, SOFT[i] * a)), wide = soft / a;
      // The map's rows run downwards.
      for (let c = 0; c < 4; c++) { d[o + c * 4] = m[c] * 0.5 + (c === 3 ? 0.5 : 0); d[o + c * 4 + 1] = m[4 + c] * -0.5 + (c === 3 ? 0.5 : 0); d[o + c * 4 + 2] = m[8 + c]; d[o + c * 4 + 3] = c === 3 ? 1 : 0; }
      // A coarse map blurs over a wider ring than the edge asks for, and the ground would shade itself in stripes: step off it by as much as that is too wide.
      d.set([...q.ends, soft, a, deep, i === 2 ? 0 : Math.min(0.45, Math.max(0, 1.6 * (wide - SOFT[i]))), DEEP * BIAS[i]], o + 16);
    }); d.set([BLUR, pixels, t % 64, 0], RINGS * 24);
  }
  /** From metres round the eye to -1 to 1 across and up, and depth: three rows. Worked out anew in every frame, for the eye goes on while a ring stays. */
  private rows(q: Ring) {
    const e = q.turn.elements, { eye } = this, at = (a: number) => e[a * 4] * eye.x + e[a * 4 + 1] * eye.y + e[a * 4 + 2] * eye.z, deep = 1 / (q.high - q.low);
    return [e[0] / q.r, e[1] / q.r, e[2] / q.r, (at(0) - q.mid.x) / q.r, e[4] / q.r, e[5] / q.r, e[6] / q.r, (at(1) - q.mid.y) / q.r, e[8] * deep, e[9] * deep, e[10] * deep, (at(2) - q.low) * deep];
  }
  /** Turn the numbers of the picture's `Frame` into those of a ring: another view, all else the same. */
  frame(q: Ring, d: Float32Array) {
    const m = this.rows(q), { eye } = this; for (let c = 0; c < 4; c++) { for (let r = 0; r < 3; r++) d[c * 4 + r] = m[r * 4 + c]; d[c * 4 + 3] = c === 3 ? 1 : 0; }
    for (let k = 0; k < 4; k++) { const s = q.sides, o = k * 4; d.set([s[o], s[o + 1], s[o + 2], s[o] * eye.x + s[o + 1] * eye.y + s[o + 2] * eye.z + s[o + 3]], 52 + o); }
  }
}
