// Spreads the making of the ground over other cores: each worker takes every n-th tile and sends it back as plain numbers.
import * as THREE from 'three';
import type { MapData } from './data';
import { tileMeshes } from './ground';
import { TOWER } from './perch';
import type { Terrain } from './terrain';

export type GroundData = Pick<MapData, 'heights' | 'size' | 'surface' | 'fine' | 'rough' | 'cuts' | 'mesh'> & { world: Pick<MapData['world'], 'area' | 'yards' | 'turf' | 'half' | 'grid' | 'tile' | 'tiles' | 'bridges' | 'edges' | 'rails' | 'upper' | 'stairs' | 'steps' | 'under' | 'flush' | 'buildings'> };
export interface GroundJob { data: GroundData; from: number; step: number }
/** One mesh as numbers: attributes as [name, values, how many per point, whole numbers that stand for 0 to 1]. */
export interface Packed { at: [string, THREE.TypedArray, number, boolean][]; index: THREE.TypedArray | null; cast: boolean; receive: boolean }
export interface GroundPart { tile: number; meshes: Packed[] }

export const pack = (m: THREE.Mesh): Packed => ({
  at: Object.entries(m.geometry.attributes).map(([k, a]) => [k, a.array, a.itemSize, a.normalized]), index: m.geometry.index?.array ?? null, cast: m.castShadow, receive: m.receiveShadow,
});
export function unpack(p: Packed, material: THREE.Material): THREE.Mesh {
  const g = new THREE.BufferGeometry(); for (const [k, v, size, norm] of p.at) g.setAttribute(k, new THREE.BufferAttribute(v, size, norm));
  if (p.index) g.setIndex(new THREE.BufferAttribute(p.index, 1));
  const m = new THREE.Mesh(g, material); m.castShadow = p.cast; m.receiveShadow = p.receive; return m;
}

export class GroundAhead {
  /** No workers to be had, or one failed: call `make` until all is done. */
  alone = false;
  private parts: (Packed[] | undefined)[];
  private left: number;
  private crew: Worker[] = [];
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private data: MapData, private terrain: () => Terrain) {
    const { world: w } = data, count = w.tiles.length; this.parts = Array(count).fill(undefined); this.left = count;
    // Only what the ground needs.
    const lean: GroundData = {
      heights: data.heights, size: data.size, surface: data.surface, fine: data.fine, rough: data.rough, cuts: data.cuts, mesh: data.mesh,
      world: { area: w.area, half: w.half, grid: w.grid, tile: w.tile, tiles: w.tiles, bridges: w.bridges, edges: w.edges, rails: w.rails, upper: w.upper, stairs: w.stairs, steps: w.steps, under: w.under, flush: w.flush, yards: w.yards, turf: w.turf, buildings: w.buildings.filter((b) => b.n === TOWER) },
    };
    const step = Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2) - 1));
    const fail = (why: unknown) => { if (this.alone) return; console.warn('Making the ground on the page instead:', why); this.alone = true; this.dismiss(); };
    try {
      for (let from = 0; from < step; from++) {
        const c = new Worker(new URL('./ground.worker.ts', import.meta.url), { type: 'module' }); this.crew.push(c);
        c.onmessage = (e: MessageEvent<GroundPart>) => { if (!this.parts[e.data.tile]) { this.parts[e.data.tile] = e.data.meshes; if (!--this.left) this.dismiss(); } };
        c.onerror = (e) => fail(e.message); c.onmessageerror = () => fail('unreadable answer');
        c.postMessage({ data: lean, from, step } satisfies GroundJob);
      }
      // A worker that never answers must not keep the loading screen up.
      let was = count; const look = () => { if (!this.left || this.alone || !this.crew.length) return; if (this.left === was) { fail('no answer'); return; } was = this.left; this.timer = setTimeout(look, PATIENCE); }; this.timer = setTimeout(look, PATIENCE);
    } catch (e) { fail(e); }
  }
  /** Stop the workers, and the timer: it would keep a game that is over in memory. */
  dismiss() { clearTimeout(this.timer); this.crew.forEach((c) => c.terminate()); this.crew = []; }
  /** Share of tiles that are ready, 0 to 1. */
  done() { return 1 - this.left / Math.max(1, this.parts.length); }
  /** Make one missing tile here and now. */
  make() {
    const i = this.parts.indexOf(undefined); if (i < 0) return;
    this.parts[i] = tileMeshes(this.data, this.terrain(), PLAIN, i).map(pack); this.left--;
  }
  /** All tiles, once: nothing of them is kept here, so that their numbers can go when the graphics card has them. */
  meshes(material: THREE.Material): THREE.Mesh[] { const all = this.parts.flatMap((p) => p!.map((m) => unpack(m, material))); this.parts = []; return all; }
}
const PATIENCE = 30_000; // ms without a single new tile
const PLAIN = new THREE.MeshBasicMaterial();
