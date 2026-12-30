// What several blocks use at once on the graphics card: it stays when one of them goes (`BlockScene.dispose`).
import * as THREE from 'three';

export const shared = new WeakSet<object>();
/** Mark a shape, with all its lists of numbers. */
export function share(g: THREE.BufferGeometry) { shared.add(g); for (const a of Object.values(g.attributes)) shared.add(a); if (g.index) shared.add(g.index); return g; }
/** Another shape of the same numbers, to which lists of its own can be added. */
export function likewise(g: THREE.BufferGeometry) { const o = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) o.setAttribute(k, a); return o.setIndex(g.index); }
