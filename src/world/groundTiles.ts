// The ground in tiles of 200 m. Each has a rough shape that is always there, and a fine one only while the viewer is near; workers make both and send them back as plain numbers.
import * as THREE from 'three';
import type { MapData } from './data';
import { tileMeshes } from './ground';
import { TOWER } from './perch';
import { send } from './slim';
import type { Terrain } from './terrain';
import { fetchTile, type Outline } from './tileFile';

export type GroundData = Pick<MapData, 'heights' | 'size' | 'surface' | 'fine' | 'rough' | 'cuts' | 'mesh' | 'source'> & { world: Pick<MapData['world'], 'area' | 'stamp' | 'yards' | 'turf' | 'half' | 'grid' | 'tile' | 'tiles' | 'bridges' | 'edges' | 'rails' | 'platforms' | 'upper' | 'stairs' | 'steps' | 'under' | 'flush' | 'buildings'> };
/** One tile to be made. */
export interface Wish { tile: number; rough: boolean }
/** One mesh as numbers: attributes as [name, values, how many per point, whole numbers that stand for 0 to 1]. */
export interface Packed { at: [string, THREE.TypedArray, number, boolean][]; index: THREE.TypedArray | null; cast: boolean; receive: boolean }
export interface GroundPart extends Wish { meshes: Packed[]; /** Its file did not come. */ failed?: boolean }

export const pack = (m: THREE.Mesh): Packed => ({
  at: Object.entries(m.geometry.attributes).map(([k, a]) => [k, a.array, a.itemSize, a.normalized]), index: m.geometry.index?.array ?? null, cast: m.castShadow, receive: m.receiveShadow,
});
export function unpack(p: Packed, material: THREE.Material): THREE.Mesh {
  const g = new THREE.BufferGeometry(); for (const [k, v, size, norm] of p.at) g.setAttribute(k, new THREE.BufferAttribute(v, size, norm));
  if (p.index) g.setIndex(new THREE.BufferAttribute(p.index, 1));
  const m = new THREE.Mesh(g, material); m.castShadow = p.cast; m.receiveShadow = p.receive; return m;
}

/** Metres from the viewer to a tile: nearer than this it is drawn finely, and it stays so until it is this much further off. */
export const FINE = 500, STAYS = 120;
/** Tiles as near as this must be fine before a picture is shown after a jump. */
const CLOSE = 60;
type Spot = readonly [number, number];
interface Tile { x: number; z: number; rough?: THREE.Mesh[]; fine?: THREE.Mesh[]; asked: number; /** How often its file did not come, and when to ask again. */ tries: number; again: number }
const ROUGHLY = 1, FINELY = 2;

export class GroundTiles {
  readonly group = new THREE.Group();
  /** No workers to be had, or one failed: tiles are made on the page, one with each `update`. */
  alone = false;
  private tiles: Tile[]; private side: number; private crew: { worker: Worker; busy: number }[] = []; private came: GroundPart[] = [];
  private look = 0;
  private at: Spot; private timer?: ReturnType<typeof setTimeout>; private heard = 0; private first = true; private onAdd: (m: THREE.Mesh) => void = () => {};

  /** `at` is where the viewer will be first. */
  constructor(private data: MapData, private terrain: () => Terrain, at: Spot) {
    const { world: w } = data; this.at = at; this.side = w.tile; this.tiles = w.tiles.map(([x, z]) => ({ x, z, asked: 0, tries: 0, again: 0 }));
    // Only what the ground needs.
    const lean: GroundData = {
      heights: data.heights, size: data.size, surface: data.surface, fine: data.fine, rough: data.rough, cuts: data.cuts, mesh: data.mesh, source: data.source,
      world: { area: w.area, stamp: w.stamp, half: w.half, grid: w.grid, tile: w.tile, tiles: w.tiles, bridges: w.bridges, edges: w.edges, rails: w.rails, platforms: w.platforms, upper: w.upper, stairs: w.stairs, steps: w.steps, under: w.under, flush: w.flush, yards: w.yards, turf: w.turf, buildings: w.buildings.filter((b) => b.n === TOWER) },
    };
    const many = Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2) - 1));
    try {
      for (let k = 0; k < many; k++) {
        const worker = new Worker(new URL('./ground.worker.ts', import.meta.url), { type: 'module' }), c = { worker, busy: 0 }; this.crew.push(c);
        worker.onmessage = (e: MessageEvent<GroundPart>) => { c.busy--; this.heard = performance.now(); this.take(e.data); this.ask(); };
        worker.onerror = (e) => this.fail(e.message); worker.onmessageerror = () => this.fail('unreadable answer');
        worker.postMessage(lean);
      }
      this.heard = performance.now(); this.ask();
      // A worker that never answers must not keep anyone waiting.
      const look = () => { if (this.alone || !this.crew.length) return; if (this.crew.some((c) => c.busy) && performance.now() - this.heard > PATIENCE) { this.fail('no answer'); return; } this.timer = setTimeout(look, PATIENCE); }; this.timer = setTimeout(look, PATIENCE);
    } catch (e) { this.fail(e); }
  }
  private fail(why: unknown) { if (this.alone) return; console.warn('Making the ground on the page instead:', why); this.stop(); this.alone = true; for (const t of this.tiles) t.asked = 0; for (const p of this.came) this.tiles[p.tile].asked |= p.rough ? ROUGHLY : FINELY; }
  /** Stop the workers, and the timer: it would keep a game that is over in memory. */
  dismiss() { this.over = true; this.stop(); }
  private over = false;
  private stop() { clearTimeout(this.timer); this.crew.forEach((c) => c.worker.terminate()); this.crew = []; }

  /** A tile has come, or word that its file could not be had: then the rough one stays for now. */
  private take(p: GroundPart) {
    if (!p.failed) { this.tiles[p.tile].tries = 0; this.came.push(p); return; }
    const t = this.tiles[p.tile]; t.asked &= ~FINELY; t.again = performance.now() + Math.min(30_000, 1000 * 2 ** t.tries++);
  }
  /** Metres from a place to the nearest edge of a tile; 0 on it. */
  private far(t: Tile, [x, z]: Spot) { return Math.hypot(Math.max(t.x - x, 0, x - t.x - this.side), Math.max(t.z - z, 0, z - t.z - this.side)); }
  /** What is missing most: first the nearest tiles in full, then all roughly, then the rest of the fine ones. */
  private next(): Wish | null {
    let best: Wish | null = null, least = Infinity; const now = performance.now();
    this.tiles.forEach((t, tile) => {
      const far = this.far(t, this.at);
      if (far < FINE && !t.fine && !(t.asked & FINELY) && now >= t.again) { const v = far < CLOSE ? far : 1e5 + far; if (v < least) { least = v; best = { tile, rough: false }; } }
      if (!t.rough && !(t.asked & ROUGHLY) && 1e4 + far < least) { least = 1e4 + far; best = { tile, rough: true }; }
    });
    return best;
  }
  private ask() {
    // Two each, so that none waits for the page.
    for (const c of this.crew) while (c.busy < 2) { const w = this.next(); if (!w) return; this.tiles[w.tile].asked |= w.rough ? ROUGHLY : FINELY; c.busy++; c.worker.postMessage(w); }
  }
  /** Share of what is needed for a first picture that has been made, 0 to 1. */
  done() {
    let need = 0, have = this.came.filter((p) => p.rough || this.far(this.tiles[p.tile], this.at) < FINE).length;
    for (const t of this.tiles) { need++; if (t.rough) have++; if (this.far(t, this.at) < FINE && t.tries < ENOUGH) { need++; if (t.fine) have++; } }
    return have >= need ? 1 : have / need;
  }
  /** Is the ground round here as it should be seen from close by? */
  settled(x: number, z: number) { return this.tiles.every((t) => t.fine || this.far(t, [x, z]) > CLOSE); }

  private fetching = 0;
  /** Make one missing tile here and now, or send for its file. False if there is nothing to do just now. */
  make(): boolean {
    const w = this.next(); if (!w) return false; if (!w.rough && this.data.source && this.fetching >= 4) return false; this.tiles[w.tile].asked |= w.rough ? ROUGHLY : FINELY;
    const made = (exact?: Outline) => this.take({ ...w, meshes: tileMeshes(this.data, this.terrain(), PLAIN, w.tile, w.rough, exact).map(pack) });
    if (w.rough || !this.data.source) { made(); return true; }
    this.fetching++; fetchTile(this.data.source, this.tiles[w.tile].x, this.tiles[w.tile].z).then((o) => { if (!this.over) made(o); }).catch(() => this.take({ ...w, meshes: [], failed: true })).finally(() => { this.fetching--; }); return true;
  }
  /** Put one tile that has come into the picture. False if there is none. */
  put(material: THREE.Material, renderer?: THREE.WebGLRenderer): boolean {
    const p = this.came.shift(); if (!p) return false;
    const t = this.tiles[p.tile], bit = p.rough ? ROUGHLY : FINELY; t.asked &= ~bit;
    if (!p.rough && this.far(t, this.at) >= FINE + STAYS) return true; // the viewer has gone on meanwhile
    const made = p.meshes.map((m) => unpack(m, material)); if (renderer) send(renderer, ...made); made.forEach((m) => { this.onAdd(m); this.group.add(m); });
    if (p.rough) t.rough = made; else t.fine = made; for (const m of t.rough ?? []) m.visible = !t.fine; if (!p.rough) this.onFine(t.x, t.z, this.side); return true;
  }
  /** Called when a tile has got its exact shape. */
  onFine: (x: number, z: number, side: number) => void = () => {};
  /** From now on tiles are seen: `onAdd` gets each new shape. */
  shown(onAdd: (m: THREE.Mesh) => void) { this.onAdd = onAdd; this.group.children.forEach((m) => onAdd(m as THREE.Mesh)); }

  /** The viewer is here now. */
  update(x: number, z: number, material: THREE.Material, renderer?: THREE.WebGLRenderer) {
    const moved = Math.hypot(x - this.at[0], z - this.at[1]) > 8;
    if (moved) {
      this.at = [x, z];
      for (const t of this.tiles) if (t.fine && t.rough && this.far(t, this.at) > FINE + STAYS) { for (const m of t.fine) { this.group.remove(m); m.geometry.dispose(); } t.fine = undefined; for (const m of t.rough) m.visible = true; }
    }
    if (this.alone && !this.came.length) this.make();
    // Files that did not come are asked for again, wherever the viewer is.
    this.put(material, renderer); if (moved || performance.now() > this.look) { this.look = performance.now() + 1000; this.ask(); }
    // Once all is there, one worker is enough for what comes up on the way: each keeps a map of its own in memory.
    if (this.first && this.crew.length && !this.came.length && !this.crew.some((c) => c.busy)) { this.first = false; for (const c of this.crew.splice(1)) c.worker.terminate(); }
  }
}
/** After so many failures nobody waits for a tile any more; it is still asked for. */
const ENOUGH = 3;
const PATIENCE = 30_000; // ms without a single new tile
const PLAIN = new THREE.MeshBasicMaterial();
