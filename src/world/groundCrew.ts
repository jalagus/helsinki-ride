// The exact ground of a block takes longer to make than all the rest of it, so workers make it. They read the files of the block themselves, and send back plain numbers.
import * as THREE from 'three';
import { BLOCK, type Blocks, type Place } from './blocks';
import { tileMeshes } from './ground';
import { type Packed, unpack } from './packed';

/** The ground of one block, on the page or in a worker. Its outlines are counted from the block's corner. */
export function groundOf(blocks: Blocks, p: Place, material: THREE.Material): THREE.Mesh[] {
  const { parts, mesh, loose } = p.sheet.blocks.get(p.key)!, world = { ...blocks.worldOf(p), loose, tile: BLOCK, tiles: [[p.x, p.z, parts]] };
  return tileMeshes({ mesh, world } as never, blocks.of(p), material, 0, { parts, mesh });
}
export interface Wanted { n: number; area: string; key: string }
export interface Made { n: number; meshes?: Packed[]; why?: string }
const SILENT = 30_000; // milliseconds after which a worker that says nothing is given up

export class GroundCrew {
  private crew: { w: Worker; busy: number }[] = []; private asked = new Map<number, { ok: (m: Packed[] | null) => void; to: ReturnType<typeof setTimeout> }>(); private n = 0;
  constructor(many = Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2)))) {
    try {
      for (let k = 0; k < many; k++) {
        const w = new Worker(new URL('./block.worker.ts', import.meta.url), { type: 'module', name: 'ground' }), c = { w, busy: 0 }; this.crew.push(c);
        w.onmessage = ({ data }: MessageEvent<Made>) => { c.busy--; if (data.why) console.warn('A worker could not make the ground of a block:', data.why); this.answer(data.n, data.meshes ?? null); };
        w.onerror = (e) => this.fail(e.message); w.onmessageerror = () => this.fail('unreadable answer');
      }
    } catch (e) { this.fail(e); }
  }
  private answer(n: number, m: Packed[] | null) { const q = this.asked.get(n); if (!q) return; clearTimeout(q.to); this.asked.delete(n); q.ok(m); }
  private fail(why: unknown) { console.warn('Making the ground on the page instead:', why); this.dispose(); }
  /** The meshes of a block, or null if the page has to make them itself. */
  ask(p: Place): Promise<Packed[] | null> {
    if (!this.crew.length) return Promise.resolve(null); const c = this.crew.reduce((a, b) => (b.busy < a.busy ? b : a)), n = this.n++; c.busy++;
    return new Promise((ok) => { this.asked.set(n, { ok, to: setTimeout(() => this.fail('no answer'), SILENT) }); c.w.postMessage({ n, area: p.sheet.head.area, key: p.key } satisfies Wanted); });
  }
  dispose() { for (const c of this.crew) c.w.terminate(); this.crew = []; for (const n of [...this.asked.keys()]) this.answer(n, null); }
}
export const unpackAll = (list: Packed[], material: THREE.Material) => list.map((p) => unpack(p, material));
