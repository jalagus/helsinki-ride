// What the game tells of the world's maps, passed on to every part that asked for it.
import type * as THREE from 'three';
import type { Fields, Press } from '../draw/frame';
import type { Around } from '../world/around';
import type { Bore4, Spot } from '../world/lamplight';
import type { Edge } from '../world/data';
import type { Parts } from '../world/parts';
import type { Shelter } from '../world/waves';

export class Told implements Fields {
  private all: Partial<Fields>[] = [];
  /** Hear of some of it, or all. Parts do this when they are made, before there is a world. */
  hear(f: Partial<Fields>) { this.all.push(f); }

  ground(classes: THREE.Object3D, on: boolean) { for (const f of this.all) f.ground?.(classes, on); }
  changed(x: number, z: number, side: number) { for (const f of this.all) f.changed?.(x, z, side); }
  roofs(houses: THREE.Object3D, on: boolean) { for (const f of this.all) f.roofs?.(houses, on); }
  /** Each works out its own bit by bit, one after the other; then all of it is put in place at once. */
  *land(a: Around, height: (x: number, z: number) => number, mid: readonly [number, number]): Parts<() => void> {
    const puts: (() => void)[] = []; for (const f of this.all) if (f.land) puts.push(yield* f.land(a, height, mid)); return () => { for (const put of puts) put(); };
  }
  lamps(spots: readonly Spot[], half: number, mid: readonly [number, number]) { for (const f of this.all) f.lamps?.(spots, half, mid); }
  bores(list: readonly Bore4[]) { for (const f of this.all) f.bores?.(list); }
  shore(s: Shelter) { for (const f of this.all) f.shore?.(s); }
  streets(lists: readonly (readonly Edge[])[]) { for (const f of this.all) f.streets?.(lists); }
  stands(name: string, block: Parameters<Fields['stands']>[1]) { for (const f of this.all) f.stands?.(name, block); }
  /** `p` is good for this call only: whoever needs it later copies it. */
  press(p: Press) { for (const f of this.all) f.press?.(p); }
}
