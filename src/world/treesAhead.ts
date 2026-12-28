// Grows the trees of crowns.ts on other cores while the page makes the rest of the world.
import * as THREE from 'three';
import { GROWN, grow, type Grown, type Parts, type Twig } from './crowns';
import { pack, unpack, type Packed } from './groundTiles';
import type { Kind } from './treeModels';

export type TreeJob = [string, number][];
/** A tree as plain numbers. */
export interface FlatTree { twig: Twig; table: Float32Array; parts: Parts; mid: Packed; wood: Packed }
export interface TreePart { name: string; tree: FlatTree }
const PLAIN = new THREE.MeshBasicMaterial(), PATIENCE = 30_000; // ms
export const flat = (g: Grown): FlatTree => ({ twig: g.twig, table: g.table, parts: g.parts, mid: pack(new THREE.Mesh(g.mid, PLAIN)), wood: pack(new THREE.Mesh(g.wood, PLAIN)) });
const round = (f: FlatTree): Grown => ({ ...f, mid: unpack(f.mid, PLAIN).geometry, wood: unpack(f.wood, PLAIN).geometry });

export class TreesAhead {
  /** No workers to be had, or one failed: `take` grows what is missing. */
  alone = false;
  private grown = new Map<string, Grown>();
  private crew: Worker[] = [];
  private timer?: ReturnType<typeof setTimeout>;
  private go!: () => void;
  /** Settles when all are grown, or when the page has to do it. */
  readonly ready = new Promise<void>((ok) => { this.go = ok; });

  constructor() {
    const jobs = Object.keys(GROWN).map((k): [string, number] => [k.split(' ')[0], Number(k.split(' ')[1])]), step = Math.max(1, Math.min(2, jobs.length, Math.floor((navigator.hardwareConcurrency || 2) / 4)));
    const fail = (why: unknown) => { if (this.crew.length) console.warn('Growing the trees on the page instead:', why); this.alone = true; this.dismiss(); };
    try {
      for (let i = 0; i < step; i++) {
        const c = new Worker(new URL('./trees.worker.ts', import.meta.url), { type: 'module' }); this.crew.push(c);
        c.onmessage = (e: MessageEvent<TreePart>) => { this.grown.set(e.data.name, round(e.data.tree)); if (this.grown.size === jobs.length) { performance.mark('trees grown'); this.dismiss(); } };
        c.onerror = (e) => fail(e.message); c.onmessageerror = () => fail('unreadable answer'); c.postMessage(jobs.filter((_, k) => k % step === i) satisfies TreeJob);
      }
      this.timer = setTimeout(() => fail('no answer'), PATIENCE);
    } catch (e) { fail(e); }
  }
  /** Stop the workers and the timer, and let nobody wait. */
  dismiss() { clearTimeout(this.timer); this.crew.forEach((c) => c.terminate()); this.crew = []; this.go(); }
  /** One of them, grown here and now if no worker has. Nothing of it is kept here. */
  take(kind: Kind, variant: number): Grown { const k = `${kind} ${variant}`, g = this.grown.get(k) ?? grow(kind, variant); this.grown.delete(k); return g; }
}
