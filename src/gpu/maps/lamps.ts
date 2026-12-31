// The light of street lamps as a picture from above, the numbers of `lampNumbers` in src/world/lamplight.ts: which way the lamps lie, how bright they are and how high.
import { lampNumbers } from '../../world/lamplight';
import type { Go, Part } from '../part';

/** `map` is another texture after every change, so ask for it anew in each frame; `version` goes up with it. Middle and half width in the world's metres. */
export class LampMap { map!: GPUTexture; half = 1; mid: readonly [number, number] = [0, 0]; version = 0 }
const made = new WeakMap<Go, LampMap>();
/** No lamps until the world is known: one dark point. */
export function lampsOf(go: Go): LampMap { let l = made.get(go); if (!l) { made.set(go, l = new LampMap()); l.map = go.pictures.numbers(new Uint8Array(4), 1, 1, 'rgba8unorm'); } return l; }

export function lamps(go: Go): Part {
  const l = lampsOf(go); let work: ReturnType<typeof lampNumbers> | null = null, next: Pick<LampMap, 'half' | 'mid'> = l;
  go.told.hear({ lamps(spots, half, mid) { work = lampNumbers([...spots], half, mid); next = { half, mid: [mid[0], mid[1]] }; } });
  return {
    name: 'lamps', stage: 'fields',
    run({ f }) {
      if (!work) return; const w = work; let r!: ReturnType<typeof w.next>; go.wait(() => { const until = performance.now() + Math.min(2, go.spare); r = w.next(); while (!r.done && (f.cut || performance.now() < until)) r = w.next(); }); if (!r.done) return;
      // The old map stays until the new one is whole.
      const old = l.map, { out, n } = r.value; l.map = go.pictures.numbers(out, n, n, 'rgba8unorm'); old.destroy(); l.half = next.half; l.mid = next.mid; l.version++; work = null;
    },
    dispose() { l.map.destroy(); made.delete(go); },
  };
}
