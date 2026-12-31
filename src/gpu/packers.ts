// Hands shapes to workers for packing. Where there are none the page does it itself, a shape a frame.
import { pack, type Pack, type Raw } from './cluster';
import type { Answer, Asked } from './pack.worker';

export class Packers {
  private crew: { w: Worker; busy: number }[] = []; private asked = new Map<number, { raw: Raw | null; ok: (p: Pack | null) => void }>(); private n = 0;
  constructor(many = Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 3)))) {
    try {
      for (let k = 0; k < many; k++) {
        const w = new Worker(new URL('./pack.worker.ts', import.meta.url), { type: 'module', name: 'pack' }), c = { w, busy: 0 }; this.crew.push(c);
        w.onmessage = ({ data }: MessageEvent<Answer>) => { c.busy--; if (data.why) console.error(`A shape could not be packed: ${data.why}`); const q = this.asked.get(data.n); this.asked.delete(data.n); q?.ok(data.pack ?? null); };
        // Whatever was with a worker that broke is lost to it: the lists may have moved there.
        w.onerror = (e) => { console.error(`A packing worker broke: ${e.message}`); };
      }
    } catch (e) { console.warn('Packing on the page instead:', e); this.crew = []; }
  }
  /** `give`: lists that nobody on the page needs any more; they move instead of being copied. */
  ask(raw: Raw, give: ArrayBuffer[]): Promise<Pack | null> {
    const n = this.n++; if (!this.crew.length) return new Promise((ok) => { this.asked.set(n, { raw, ok }); });
    const c = this.crew.reduce((a, b) => (b.busy < a.busy ? b : a)); c.busy++; return new Promise((ok) => { this.asked.set(n, { raw: null, ok }); c.w.postMessage({ n, raw } satisfies Asked, give); });
  }
  /** Shapes still on their way. */
  get waiting() { return this.asked.size; }
  work() { if (this.crew.length) return; for (const [n, { raw, ok }] of this.asked) if (raw) { this.asked.delete(n); ok(pack(raw)); return; } }
  dispose() { for (const { w } of this.crew) w.terminate(); this.crew = []; this.asked.clear(); }
}
