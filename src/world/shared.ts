// What several blocks use at once on the graphics card: it stays when one of them goes (`BlockScene.dispose`).
import * as THREE from 'three';

export const shared = new WeakSet<object>();
/** Mark a shape, with all its lists of numbers. */
export function share(g: THREE.BufferGeometry) { shared.add(g); for (const a of Object.values(g.attributes)) shared.add(a); if (g.index) shared.add(g.index); return g; }
const origins = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** The shape whose numbers another one shares, or itself: one copy on the card does for both. */
export const originOf = (g: THREE.BufferGeometry) => origins.get(g) ?? g;
/** Another shape of the same numbers, to which lists of its own can be added. */
export function likewise(g: THREE.BufferGeometry) { const o = new THREE.BufferGeometry(); origins.set(o, originOf(g)); o.boundingSphere = g.boundingSphere; o.boundingBox = g.boundingBox; /* its numbers may be gone by the time somebody asks */ for (const [k, a] of Object.entries(g.attributes)) o.setAttribute(k, a); return o.setIndex(g.index); }
