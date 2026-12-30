// Whole blocks are left out where nobody sees them: Three would look at each of their hundred parts for every picture and every ring of shadow.
import * as THREE from 'three';

/** What the picture being made now can show; none: everything. */
export const gate: { sees: THREE.Frustum | null } = { sees: null };

/** From here on the group counts as invisible to any camera that sees nothing of `box()`. */
export function gated(group: THREE.Object3D, box: () => THREE.Box3) {
  let on = true; Object.defineProperty(group, 'visible', { get: () => on && (!gate.sees || gate.sees.intersectsBox(box())), set: (v: boolean) => { on = v; }, configurable: true });
}
