// The areas next door: fetched and built in the background as the player nears a bridge, and let go when they are far behind.
import { areaBy } from '../areas';
import { type AreaId, CROSSINGS } from '../world/crossings';
import { loadMap } from '../world/data';
import { toWorld } from '../world/plane';
import * as THREE from 'three';
import { type Kit, Land, type Stop } from './land';

/** Metres from a crossing at which the area behind it is asked for, and at which it is let go again. */
export const WANT = 900, GONE = 1400;
/** Neighbours in memory at a time. */
const MOST = 2, AGAIN = 8000; // ms to wait after a failure

/** The first picture of a thing costs time for its material and its shape. So a new area is hidden at first, its materials are made ready beside the ride, and then it is shown a few things a frame. */
export function* unveil(scene: THREE.Scene, renderer: THREE.WebGLRenderer): Generator<Promise<unknown> | undefined, void> {
  const hidden: [THREE.Mesh, number][] = [], known = new Set<unknown>(); let n = 0;
  scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry && m.layers.mask) { hidden.push([m, m.layers.mask]); m.layers.mask = 0; } }); yield;
  // Compiled as for a picture that is worked on further, not for the screen, and with the lights of this area.
  const eye = new THREE.PerspectiveCamera(), to = new THREE.WebGLRenderTarget(1, 1), made = new Set<unknown>(), ready: Promise<unknown>[] = []; eye.layers.enableAll();
  try {
    let from = performance.now(); for (const [m] of hidden) {
      if ([m.material].flat().every((k) => made.has(k))) continue; for (const k of [m.material].flat()) made.add(k);
      const was = renderer.getRenderTarget(); renderer.setRenderTarget(to); try { ready.push(renderer.compileAsync(m, eye, scene)); } finally { renderer.setRenderTarget(was); } if (performance.now() - from > 4) { yield; from = performance.now(); }
    }
    yield Promise.all(ready);
  } finally { to.dispose(); }
  for (const [m, mask] of hidden) {
    m.layers.mask = mask; let cost = 1; for (const k of [m.material, m.customDepthMaterial].flat()) if (k && !known.has(k)) { known.add(k); cost = m.visible ? FEW : cost; }
    if ((n += cost) >= FEW) { n = 0; yield; }
  }
}
/** Things a frame, if their materials have been seen already. */
const FEW = 400;

export class NextDoor {
  /** Built and ready to be seen. */
  readonly ready: Land[] = [];
  private making: { id: AreaId; land?: Land; steps?: Generator<Stop, void>; waiting: boolean } | null = null; private rest = 0;
  /** The newest one comes into the picture bit by bit. */
  private fresh: { land: Land; steps: Generator<unknown, void>; waiting?: boolean } | null = null;
  /** `onChange` is called when an area has become ready, with it, and before one is let go. */
  constructor(private kit: Kit, private onChange: (come: Land | null, go: Land | null) => void) {}

  /** The player is in this area at this place: who should be there? */
  mind(here: AreaId, x: number, z: number) {
    this.here = toWorld(here, 0, 0); this.here = [this.here[0] + x, this.here[1] + z];
    const far = new Map<AreaId, number>(); for (const c of CROSSINGS[here]) far.set(c.to, Math.min(far.get(c.to) ?? Infinity, Math.hypot(c.at[0] - x, c.at[1] - z)));
    const away = (id: AreaId) => far.get(id) ?? Infinity;
    for (const l of [...this.ready]) if (away(l.area.id) > GONE) this.leave(l);
    if (this.making && away(this.making.id) > GONE) this.stop();
    if (this.making || performance.now() < this.rest) return;
    const next = [...far].filter(([id, d]) => d < WANT && !this.ready.some((l) => l.area.id === id)).sort((a, b) => a[1] - b[1])[0]; if (!next) return;
    // No room: whoever is further off than the new one goes.
    if (this.ready.length >= MOST) { const last = [...this.ready].sort((a, b) => away(b.area.id) - away(a.area.id))[0]; if (away(last.area.id) < next[1]) return; this.leave(last); }
    this.fetch(next[0]);
  }

  /** Where the player is, in the world's metres. */
  private here: readonly [number, number] = [0, 0];
  private fetch(id: AreaId) {
    const m: NonNullable<NextDoor['making']> = this.making = { id, waiting: true };
    loadMap(areaBy(id), () => {}).then((data) => { if (this.making !== m) return; m.land = new Land(data); m.steps = m.land.build(this.kit, [this.here[0] - m.land.at[0], this.here[1] - m.land.at[1]]); m.waiting = false; }).catch((e) => this.failed(m, e));
  }
  /** How often in a row an area could not be fetched or built. */
  failures = 0;
  private failed(m: NextDoor['making'], e: unknown) { console.warn('The next area could not be loaded', e); if (this.making !== m) return; this.failures++; this.stop(); this.rest = performance.now() + AGAIN; }

  /** Go on building for about `ms` milliseconds. */
  work(ms: number) {
    if (this.fresh) { this.show(this.fresh); return; }
    const m = this.making; if (!m?.steps || m.waiting) return; const end = performance.now() + ms;
    try {
      do {
        const at = m.steps.next();
        if (at.done) { this.making = null; this.failures = 0; this.ready.push(m.land!); this.onChange(m.land!, null); this.fresh = { land: m.land!, steps: unveil(m.land!.scene, this.kit.renderer) }; this.show(this.fresh); return; }
        if (at.value instanceof Promise) { m.waiting = true; at.value.then(() => { m.waiting = false; }, (e) => this.failed(m, e)); return; }
      } while (performance.now() < end);
    } catch (e) { this.failed(m, e); }
  }
  private show(f: NonNullable<NextDoor['fresh']>) {
    if (f.waiting) return; const at = f.steps.next(); if (at.done) { this.fresh = null; return; }
    if (at.value instanceof Promise) { f.waiting = true; at.value.finally(() => { f.waiting = false; }); }
  }
  /** Is this one being fetched or built? */
  coming(id: AreaId) { return this.making?.id === id; }

  /** The player has gone over into `to` and `from` lies next door now. */
  swap(from: Land, to: Land) { if (this.fresh?.land === to) { while (!this.fresh.steps.next().done); this.fresh = null; } this.ready.splice(this.ready.indexOf(to), 1, from); }
  private leave(l: Land) { if (this.fresh?.land === l) this.fresh = null; this.ready.splice(this.ready.indexOf(l), 1); this.onChange(null, l); l.dispose(); }
  private stop() { const l = this.making?.land; this.making = null; l?.dispose(); }
  dispose() { this.stop(); this.fresh = null; for (const l of [...this.ready]) l.dispose(); this.ready.length = 0; }
}
