// Which cars and trams light the world as real lamps (`headlamps` in lib/lamps.wgsl), and how much of each is left to the patch that passes/beams.ts lays on the road.
import type { BufferGeometry, Vector3 } from 'three';
import type { Lamp } from '../world/beams';
import type { Go } from './part';

/** As many as light.wgsl goes through for every point of the picture, with eight numbers each. */
export const CARS = 8;
/** The square round a car that its lamps reach has its middle this far ahead of it, metres. */
const AHEAD = 12;

export class Headlamps {
  /** Two lines each: the middle between the lamps, power; the way they look, metres back to the tail lamps (0: none). */ readonly numbers = new Float32Array(CARS * 8);
  /** Share of each patch that is still drawn, in the order of the patches. */ left = new Float32Array(0);
  /** The nearest become lamps. Each hands over to its patch on the way to where the first one without a lamp is, so that nothing switches when cars overtake each other. */
  pick(cone: BufferGeometry | null, eye: Vector3, patches: boolean) {
    const { numbers } = this, all: readonly Lamp[] = (cone?.userData.lamps as Lamp[] | undefined) ?? []; numbers.fill(0); if (this.left.length < all.length) this.left = new Float32Array(all.length + 16); this.left.fill(1); if (patches) return;
    const near = all.map((l, i) => ({ l, i, d: Math.hypot(l.x + l.to[0] * AHEAD - eye.x, l.z + l.to[2] * AHEAD - eye.z) })).sort((a, b) => a.d - b.d), end = Math.min(near[CARS]?.d ?? Infinity, 110);
    for (const [k, { l, i, d }] of near.slice(0, CARS).entries()) { const t = Math.min(1, Math.max(0, (end - d) / (0.3 * end))), much = t * t * (3 - 2 * t); this.left[i] = 1 - much; numbers.set([l.x, l.y, l.z, l.power * much, ...l.to, l.back], k * 8); }
  }
}
const made = new WeakMap<Go, Headlamps>();
export function headlampsOf(go: Go): Headlamps { let h = made.get(go); if (!h) made.set(go, h = new Headlamps()); return h; }
