// What is seen from close by only is kept in squares, and a square is made when the viewer comes near and given back when they have gone on:
// door frames, handles and gutters, which are half of all that houses are made of, fences, and the models of trees.
import * as THREE from 'three';
import type { Parts } from './parts';
import { send } from './slim';

/** Milliseconds of work on a square in one frame: a full one takes up to 60. */
const SPELL = 5;
/** Makes what stands in a square, pausing now and then. */
type Make<T> = () => Parts<T | null>;
interface Square { x: number; z: number; into: THREE.Object3D; make: Make<THREE.Object3D>; shape?: THREE.Object3D | null; of: string }

/** Squares that are made within `made` metres of their middle, are seen within `seen` and go beyond `gone`. */
export class Nearby {
  private squares: Square[] = []; private going: { q: Square; work: Parts<THREE.Object3D | null> } | null = null;
  /** `drop` frees what a square had on the graphics card. */
  constructor(protected seen: number, private made: number, private gone: number, private drop: (o: THREE.Object3D) => void = (s) => s.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); })) {}
  /** Called for each new thing. */
  onAdd: (o: THREE.Object3D) => void = () => {};

  /** (x, z) is the middle; what is made is hung into `into`, which stands still. */
  square(x: number, z: number, into: THREE.Object3D, make: Make<THREE.Object3D>, of = '') { this.squares.push({ x, z, into, make, of }); }
  /** All squares of one name go. */
  forget(of: string) { if (this.going?.q.of === of) this.going = null; this.squares = this.squares.filter((q) => { if (q.of !== of) return true; if (q.shape) { q.into.remove(q.shape); this.drop(q.shape); } return false; }); }
  private far(q: Square, x: number, z: number) { return Math.hypot(q.x - x, q.z - z); }
  /** Work on the nearest missing square and let go of those left behind. False if none was missing. Its place in the world is worked out once it hangs in its block: nobody does so later. */
  update(x: number, z: number, renderer?: THREE.WebGLRenderer): boolean {
    let next: Square | null = null, least = this.made; if (this.going && this.far(this.going.q, x, z) > this.gone) this.going = null;
    for (const q of this.squares) {
      const far = this.far(q, x, z);
      if (q.shape !== undefined && far > this.gone) { if (q.shape) { q.into.remove(q.shape); this.drop(q.shape); } q.shape = undefined; }
      if (q.shape === undefined && far < least) { least = far; next = q; }
    }
    if (!this.going) { if (!next) return false; const q: Square = next; this.going = { q, work: q.make() }; }
    const { q, work } = this.going, until = performance.now() + SPELL;
    do { const s = work.next(); if (s.done) { this.going = null; q.shape = s.value; if (q.shape) { q.into.add(q.shape); q.shape.updateWorldMatrix(true, true); this.onAdd(q.shape); if (renderer) send(renderer, q.shape); } break; } } while (performance.now() < until);
    return true;
  }
  /** How far they are seen from now on; 0 for not at all. What was made for another distance goes. */
  spread(seen: number) { if (seen === this.seen) return; this.seen = seen; this.made = seen ? seen + 70 : 0; this.gone = seen ? seen + 170 : 0; this.going = null; for (const q of this.squares) { if (q.shape) { q.into.remove(q.shape); this.drop(q.shape); } q.shape = undefined; } }
  /** Is all there that can be seen from here? */
  settled(x: number, z: number) { return this.squares.every((q) => q.shape !== undefined || this.far(q, x, z) > this.seen); }
}

/** Side of a square of a house's small parts; how far they are drawn; how far off a square is made, and at which distance it goes again. */
export const NEAR = 90, SEEN = 260, MADE = 330, GONE = 430;

export class SmallParts extends Nearby {
  readonly group = new THREE.Group();
  constructor(private material: THREE.Material) { super(SEEN, MADE, GONE); }
  /** A square whose parts are made on demand, in metres from its middle, or, without `make`, those of `ready`, which stay. */
  add(i: number, j: number, make: Make<THREE.BufferGeometry> | null, ready?: THREE.BufferGeometry): THREE.LOD | null {
    const x = (i + 0.5) * NEAR, z = (j + 0.5) * NEAR, hang = (g: THREE.BufferGeometry) => {
      const mesh = new THREE.Mesh(g, this.material), lod = new THREE.LOD(); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.small = true;
      lod.addLevel(mesh, 0); lod.addLevel(new THREE.Object3D(), this.seen); lod.position.set(x, 0, z); return lod;
    };
    if (make) this.square(x, z, this.group, function* () { const g = yield* make(); return g && hang(g); });
    if (!ready) return null; const lod = hang(ready); lod.updateMatrixWorld(true); this.group.add(lod); return lod;
  }
}
